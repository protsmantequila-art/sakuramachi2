import Foundation
import Metal
import MetalKit
import simd
import UIKit

/// User-adjustable render settings (persisted).
struct RenderSettings: Codable {
    var scale: Float = 0.75         // render resolution relative to the display when MetalFX upscales
    var metalFX = true
    var rtShadows = true
    var rtAO = true
    var grass: Float = 1
    var showStats = false
    var music = true
    var fpsMode = 0                 // 0 automatic, 1 steady 60, 2 always 120
    var look: Float = 1             // look sensitivity
    var sharpen: Float = 0.5
    init() {}
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: CodingKeys.self)
        scale = try c.decodeIfPresent(Float.self, forKey: .scale) ?? 0.75
        metalFX = try c.decodeIfPresent(Bool.self, forKey: .metalFX) ?? true
        rtShadows = try c.decodeIfPresent(Bool.self, forKey: .rtShadows) ?? true
        rtAO = try c.decodeIfPresent(Bool.self, forKey: .rtAO) ?? true
        grass = try c.decodeIfPresent(Float.self, forKey: .grass) ?? 1
        showStats = try c.decodeIfPresent(Bool.self, forKey: .showStats) ?? false
        music = try c.decodeIfPresent(Bool.self, forKey: .music) ?? true
        fpsMode = try c.decodeIfPresent(Int.self, forKey: .fpsMode) ?? 0
        look = try c.decodeIfPresent(Float.self, forKey: .look) ?? 1
        sharpen = try c.decodeIfPresent(Float.self, forKey: .sharpen) ?? 0.5
    }
    static func load() -> RenderSettings {
        if let d = UserDefaults.standard.data(forKey: "sakura.render"), let s = try? JSONDecoder().decode(RenderSettings.self, from: d) { return s }
        return RenderSettings()
    }
    func store() { if let d = try? JSONEncoder().encode(self) { UserDefaults.standard.set(d, forKey: "sakura.render") } }
}

final class Renderer: NSObject, MTKViewDelegate {
    static let inFlight = 3
    let device: MTLDevice
    let queue: MTLCommandQueue
    let game: GameModel
    let world: World
    let hud: HUD
    var settings = RenderSettings.load()
    private(set) var rt: RTScene?
    let rtFromRender: Bool
    private var blasResources: [MTLResource]
    private let lib: MTLLibrary
    private var ps: [String: MTLRenderPipelineState] = [:]
    private var dsOpaque: MTLDepthStencilState!, dsNoWrite: MTLDepthStencilState!, dsSky: MTLDepthStencilState!, dsShadow: MTLDepthStencilState!
    private let sem = DispatchSemaphore(value: Renderer.inFlight)
    private var fi = 0
    private var frameNo: UInt64 = 0
    private var lastTime = CACurrentMediaTime()
    // per-frame buffers
    private var charBufs: [MTLBuffer] = []
    private var frameBufs: [MTLBuffer] = [], lightBufs: [MTLBuffer] = [], personBufs: [MTLBuffer] = [], birdBufs: [MTLBuffer] = [], flapBufs: [MTLBuffer] = [], koiBufs: [MTLBuffer] = [], bikeBufs: [MTLBuffer] = []
    private let maxLights = 48, maxPeople = 400, maxBirds = 128, maxBikes = 64
    // static GPU data
    private var grassVB: MTLBuffer!, grassUV: MTLBuffer!, grassIB: MTLBuffer!, grassOff: MTLBuffer!, petalSeed: MTLBuffer!, seaVB: MTLBuffer!, dummy: MTLBuffer!
    private let grassMax = 120_000, petalMax = 8000
    private var white: MTLTexture!, dummyDepth: MTLTexture!, heightTex: MTLTexture?
    // targets
    private var renderSize = (w: 0, h: 0), outSize = (w: 0, h: 0)
    private var colorTex: MTLTexture?, motionTex: MTLTexture?, depthTex: MTLTexture?, sceneCopy: MTLTexture?, depthCopy: MTLTexture?, upTex: MTLTexture?
    private var bloomTex: [MTLTexture] = [], raysTex: MTLTexture?, sunVisTex: MTLTexture?, shadowTex: MTLTexture?
    private var scaler: Upscaler?
    private var resetHistory = true
    // draw lists
    struct Item { let mesh: World.Mesh; let key: String; let lo: SIMD3<Float>; let hi: SIMD3<Float> }
    private var opaque: [Item] = [], foliage: [Item] = [], ground: [Item] = [], decals: [Item] = [], transparent: [Item] = [], lines: [Item] = [], instItems: [Item] = []
    private var people: [World.Mesh?] = []
    private var cars: [String: [String: World.Mesh]] = [:]
    private var bikeMesh: World.Mesh?, birdMesh: World.Mesh?, koiMesh: World.Mesh?, noboriMesh: World.Mesh?, beamMesh: World.Mesh?
    private var noboriN = 0, noboriInst = 0, noboriKinds: Float = 8
    private var trainParts: [(mesh: World.Mesh, mat: String, m: float4x4)] = []
    private var armPivots: [float4x4] = [], armParts: [[(mesh: World.Mesh, mat: String, m: float4x4)]] = []
    private var catParts: [[(mesh: World.Mesh, pos: SIMD3<Float>)]] = []
    private var lightsAll: [(p: SIMD3<Float>, c: SIMD3<Float>, I: Float, r: Float, xing: Bool, indoor: Bool)] = []
    private var lightSel: [PointLightGPU] = []
    private var fujiInfo = SIMD4<Float>(0, 0, 0, 0)
    private var beamAngle: Float = 0, beamPos = SIMD3<Float>(0, 0, 0)
    // camera state
    private var prevVP = matrix_identity_float4x4
    private var prevVPValid = false
    var titleT: Float = 0
    var fadeT: Float = 1
    private var wasIndoor = false
    /// A camera cut (through a door): no motion blur or temporal history from the old view.
    func cut() { prevVPValid = false; resetHistory = true; lightSel.removeAll() }
    // capture / autotest
    var captureNext = false
    var onCapture: ((UIImage) -> Void)?
    var autotest: AutoTest?
    private var statT: Double = 0, statFrames = 0
    private var gpuMS: Double = 0

    init?(device dev: MTLDevice, game: GameModel, hud: HUD) {
        guard let q = dev.makeCommandQueue() else { return nil }
        device = dev; queue = q; self.game = game; world = game.world; self.hud = hud
        guard let l = dev.makeDefaultLibrary() else { return nil }
        lib = l
        #if targetEnvironment(simulator)
        let canRT = false
        #else
        let canRT = dev.supportsRaytracing && dev.supportsRaytracingFromRender
        #endif
        rtFromRender = canRT
        let st = RenderSettings.load()
        settings = st
        let scene = canRT && (st.rtShadows || st.rtAO) ? RTScene(device: dev, queue: q, world: game.world, chars: game.chars, frames: Renderer.inFlight) : nil
        rt = scene
        blasResources = scene?.blas.map { $0 as MTLResource } ?? []
        super.init()
        buildPipelines()
        buildStatic()
        buildDrawLists()
        for _ in 0..<Renderer.inFlight {
            frameBufs.append(dev.makeBuffer(length: MemoryLayout<FrameU>.stride, options: .storageModeShared)!)
            lightBufs.append(dev.makeBuffer(length: MemoryLayout<PointLightGPU>.stride * maxLights, options: .storageModeShared)!)
            personBufs.append(dev.makeBuffer(length: MemoryLayout<PersonInst>.stride * maxPeople, options: .storageModeShared)!)
            charBufs.append(dev.makeBuffer(length: MemoryLayout<CharInst>.stride * maxPeople, options: .storageModeShared)!)
            birdBufs.append(dev.makeBuffer(length: MemoryLayout<BirdGPU>.stride * maxBirds, options: .storageModeShared)!)
            flapBufs.append(dev.makeBuffer(length: 8 * maxBirds, options: .storageModeShared)!)
            koiBufs.append(dev.makeBuffer(length: MemoryLayout<KoiGPU>.stride * 64, options: .storageModeShared)!)
            bikeBufs.append(dev.makeBuffer(length: 64 * maxBikes, options: .storageModeShared)!)
        }
    }

    /// Hook up the view (main thread).
    weak var mtkView: MTKView?
    /// Stops drawing the town (the duel screen covers it).
    var paused = false { didSet { mtkView?.isPaused = paused; if !paused { lastTime = CACurrentMediaTime() } } }
    func attach(_ view: MTKView) {
        mtkView = view
        view.device = device
        view.colorPixelFormat = .bgra8Unorm
        view.depthStencilPixelFormat = .invalid
        view.framebufferOnly = true
        view.preferredFramesPerSecond = settings.fpsMode == 1 ? 60 : 120
        view.autoResizeDrawable = true
        view.isPaused = false
        view.enableSetNeedsDisplay = false
        view.delegate = self
    }
    // MARK: - setup
    private func fn(_ n: String) -> MTLFunction? { lib.makeFunction(name: n) }
    private func pipe(_ key: String, _ vs: String, _ fs: String?, colors: [MTLPixelFormat] = [.rgba16Float, .rg16Float], depth: MTLPixelFormat = .depth32Float,
                      blend: Int = 0, motionWrite: Bool = true, lines: Bool = false) {
        let d = MTLRenderPipelineDescriptor()
        d.label = key
        d.vertexFunction = fn(vs)
        d.fragmentFunction = fs.flatMap { fn($0) }
        for (i, f) in colors.enumerated() { d.colorAttachments[i].pixelFormat = f }
        d.depthAttachmentPixelFormat = depth
        if lines { d.inputPrimitiveTopology = .line }
        if blend > 0 && !colors.isEmpty {
            let c = d.colorAttachments[0]!
            c.isBlendingEnabled = true; c.rgbBlendOperation = .add; c.alphaBlendOperation = .add
            if blend == 1 { c.sourceRGBBlendFactor = .sourceAlpha; c.destinationRGBBlendFactor = .oneMinusSourceAlpha; c.sourceAlphaBlendFactor = .one; c.destinationAlphaBlendFactor = .oneMinusSourceAlpha }
            else { c.sourceRGBBlendFactor = .one; c.destinationRGBBlendFactor = .one; c.sourceAlphaBlendFactor = .one; c.destinationAlphaBlendFactor = .one }
        }
        if colors.count > 1 && !motionWrite { d.colorAttachments[1].writeMask = [] }
        do { ps[key] = try device.makeRenderPipelineState(descriptor: d) } catch { print("pipeline \(key) failed: \(error)") }
    }
    private func buildPipelines() {
        pipe("world", "vs_world", "fs_world")
        pipe("worldBlend", "vs_world", "fs_world", blend: 1, motionWrite: false)
        pipe("ground", "vs_world", "fs_ground")
        pipe("line", "vs_world", "fs_line", lines: true)
        pipe("flat", "vs_world", "fs_flat")
        pipe("person", "vs_person", "fs_flat")
        pipe("char", "vs_char", "fs_char")
        pipe("charLine", "vs_char", "fs_char_line")
        pipe("sky", "vs_fullscreen", "fs_sky")
        pipe("fuji", "vs_fuji", "fs_fuji")
        pipe("river", "vs_water", "fs_river", blend: 1)
        pipe("sea", "vs_water", "fs_sea", blend: 1)
        pipe("fall", "vs_world", "fs_fall", blend: 1, motionWrite: false)
        pipe("beam", "vs_world", "fs_beam", blend: 2, motionWrite: false)
        pipe("grass", "vs_grass", "fs_flat")
        pipe("petal", "vs_petal", "fs_petal")
        pipe("koi", "vs_koi", "fs_flat")
        pipe("bird", "vs_bird", "fs_flat")
        pipe("nobori", "vs_nobori", "fs_world")
        pipe("shadow", "vs_shadow", nil, colors: [])
        pipe("shadowAlpha", "vs_shadow", "fs_shadow_alpha", colors: [])
        pipe("bright", "vs_post", "fs_bright", colors: [.rgba16Float], depth: .invalid)
        pipe("down", "vs_post", "fs_down", colors: [.rgba16Float], depth: .invalid)
        pipe("up", "vs_post", "fs_up", colors: [.rgba16Float], depth: .invalid, blend: 2)
        pipe("rays", "vs_post", "fs_rays", colors: [.rgba16Float], depth: .invalid)
        pipe("sunvis", "vs_post", "fs_sunvis", colors: [.rgba16Float], depth: .invalid, blend: 1)
        pipe("final", "vs_post", "fs_final", colors: [.bgra8Unorm], depth: .invalid)
        pipe("copy", "vs_post", "fs_copy", colors: [.rgba16Float], depth: .invalid)
        func ds(_ cmp: MTLCompareFunction, _ write: Bool) -> MTLDepthStencilState { let d = MTLDepthStencilDescriptor(); d.depthCompareFunction = cmp; d.isDepthWriteEnabled = write; return device.makeDepthStencilState(descriptor: d)! }
        dsOpaque = ds(.greater, true); dsNoWrite = ds(.greater, false); dsSky = ds(.greaterEqual, false); dsShadow = ds(.less, true)
    }
    private func buildStatic() {
        dummy = device.makeBuffer(length: 4096, options: .storageModeShared)
        memset(dummy.contents(), 0, 4096)
        let wd = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: 1, height: 1, mipmapped: false)
        white = device.makeTexture(descriptor: wd); var px: UInt32 = 0xffffffff
        white.replace(region: MTLRegionMake2D(0, 0, 1, 1), mipmapLevel: 0, withBytes: &px, bytesPerRow: 4)
        let dd = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .depth32Float, width: 1, height: 1, mipmapped: false)
        dd.usage = [.shaderRead, .renderTarget]; dd.storageMode = .private
        dummyDepth = device.makeTexture(descriptor: dd)
        // grass blade: 7 vertices, tapering to a tip
        let pts: [SIMD2<Float>] = [SIMD2(-0.03, 0), SIMD2(0.03, 0), SIMD2(-0.024, 0.33), SIMD2(0.024, 0.33), SIMD2(-0.013, 0.68), SIMD2(0.013, 0.68), SIMD2(0, 1)]
        var gp: [Float] = [], gu: [Float] = []
        for p in pts { gp += [p.x, p.y, 0]; gu += [p.x / 0.06 + 0.5, p.y] }
        let gi: [UInt16] = [0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 6]
        grassVB = device.makeBuffer(bytes: gp, length: gp.count * 4, options: .storageModeShared)
        grassUV = device.makeBuffer(bytes: gu, length: gu.count * 4, options: .storageModeShared)
        grassIB = device.makeBuffer(bytes: gi, length: gi.count * 2, options: .storageModeShared)
        var r = Rng(1234)
        var off = [Float](repeating: 0, count: grassMax * 4)
        for i in 0..<grassMax { off[i * 4] = r.next() * 52; off[i * 4 + 1] = r.next() * 52; off[i * 4 + 2] = r.next() * TAU; off[i * 4 + 3] = r.range(0.22, 0.55) }
        grassOff = device.makeBuffer(bytes: off, length: off.count * 4, options: .storageModeShared)
        var seeds = [Float](repeating: 0, count: petalMax * 4)
        for i in 0..<seeds.count { seeds[i] = r.next() }
        petalSeed = device.makeBuffer(bytes: seeds, length: seeds.count * 4, options: .storageModeShared)
        let S: Float = 7000
        let sea: [Float] = [-S, 0, -S, S, 0, -S, -S, 0, S, S, 0, S]
        seaVB = device.makeBuffer(bytes: sea, length: sea.count * 4, options: .storageModeShared)
        // terrain heights for the grass (r16f, 512²)
        if let h = world.json["special"] as? [String: Any], let hr = h["heightTexRaw"] as? [String: Any], let at = hr["at"] as? [Int] {
            let w = hr["w"] as? Int ?? 512, hh = hr["h"] as? Int ?? 512
            let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: (hr["type"] as? String) == "r32f" ? .r32Float : .r16Float, width: w, height: hh, mipmapped: false)
            td.usage = .shaderRead; td.storageMode = .shared
            if let t = device.makeTexture(descriptor: td) {
                let bpp = (hr["type"] as? String) == "r32f" ? 4 : 2
                t.replace(region: MTLRegionMake2D(0, 0, w, hh), mipmapLevel: 0, withBytes: world.binPtr.advanced(by: at[0]), bytesPerRow: w * bpp)
                heightTex = t
            }
        }
        // lights
        for d in world.json["lights"] as? [[String: Any]] ?? [] {
            func f(_ k: String) -> Float { (d[k] as? NSNumber)?.floatValue ?? 0 }
            let c = (d["c"] as? [NSNumber])?.map { $0.floatValue } ?? [1, 0.8, 0.6]
            lightsAll.append((SIMD3(f("x"), f("y"), f("z")), SIMD3(c[0], c[1], c[2]), f("I"), f("r"), d["xing"] as? Bool ?? false, d["indoor"] as? Bool ?? false))
        }
        if let F = world.consts["FUJI"] as? [String: Any] {
            func f(_ k: String) -> Float { (F[k] as? NSNumber)?.floatValue ?? 0 }
            fujiInfo = SIMD4(f("x"), f("z"), f("h"), f("r"))
        }
    }
    private func worldBounds(_ m: World.Mesh) -> (SIMD3<Float>, SIMD3<Float>) {
        var lo = SIMD3<Float>(repeating: .greatestFiniteMagnitude), hi = -lo
        func add(_ M: float4x4) {
            for i in 0..<8 {
                let c = SIMD3<Float>(i & 1 == 0 ? m.bmin.x : m.bmax.x, i & 2 == 0 ? m.bmin.y : m.bmax.y, i & 4 == 0 ? m.bmin.z : m.bmax.z)
                let p = M * SIMD4(c, 1); lo = simd_min(lo, SIMD3(p.x, p.y, p.z)); hi = simd_max(hi, SIMD3(p.x, p.y, p.z))
            }
        }
        if m.instCount > 0 {
            let A = world.floats(m.instOff, m.instCount * 16)
            for k in 0..<m.instCount { add(m.matrix * float4x4(threeElements: Array(A[(k * 16)..<(k * 16 + 16)]))) }
        } else { add(m.matrix) }
        return (lo, hi)
    }
    private func buildDrawLists() {
        for m in world.meshes {
            guard let mat = world.materials[m.mat] else { continue }
            let (lo, hi) = worldBounds(m)
            let it = Item(mesh: m, key: m.mat, lo: lo, hi: hi)
            if m.lines { lines.append(it); continue }
            switch mat.kind {
            case .ground: ground.append(it)
            case .foliage: foliage.append(it)
            case .decal: decals.append(it)
            case .decalText: transparent.append(it)
            default: if mat.transparent { transparent.append(it) } else { opaque.append(it) }
            }
        }
        let pj = world.json["people"] as? [String: Any] ?? [:]
        people = People.kinds.map { world.geometry(pj[$0] as? [String: Any]) }
        for (k, v) in world.json["cars"] as? [String: Any] ?? [:] {
            guard let c = v as? [String: Any] else { continue }
            var parts: [String: World.Mesh] = [:]
            for p in ["body", "glass", "head", "tail", "axF", "axR"] { if let g = world.geometry(c[p] as? [String: Any]) { parts[p] = g } }
            cars[k] = parts
        }
        bikeMesh = world.geometry(world.json["bike"] as? [String: Any])
        birdMesh = world.geometry(world.json["bird"] as? [String: Any])
        koiMesh = world.geometry((world.json["koi"] as? [String: Any])?["geo"] as? [String: Any])
        if let nb = world.json["nobori"] as? [String: Any] {
            noboriMesh = world.geometry(nb["geo"] as? [String: Any]); noboriN = nb["n"] as? Int ?? 0
            noboriInst = (nb["inst"] as? [Int])?.first ?? 0; noboriKinds = (nb["kinds"] as? NSNumber)?.floatValue ?? 8
            if let tn = nb["tex"] as? String, let t = world.textures[tn] { noboriTex = t; noboriKinds = max(1, Float(t.width / 128)) }
        }
        if let lh = world.json["lighthouse"] as? [String: Any] {
            beamMesh = world.geometry(lh["geo"] as? [String: Any])
            let p = (lh["pos"] as? [NSNumber])?.map { $0.floatValue } ?? [0, 0, 0]; beamPos = SIMD3(p[0], p[1], p[2])
        }
        func parts(_ list: [[String: Any]]?) -> [(mesh: World.Mesh, mat: String, m: float4x4)] {
            (list ?? []).compactMap { p in
                guard let g = world.geometry(p["geo"] as? [String: Any]) else { return nil }
                let mm = (p["matrix"] as? [NSNumber])?.map { $0.floatValue } ?? []
                return (g, p["mat"] as? String ?? "paint", mm.count == 16 ? float4x4(threeElements: mm) : matrix_identity_float4x4)
            }
        }
        trainParts = parts((world.json["train"] as? [String: Any])?["parts"] as? [[String: Any]])
        for arm in world.json["xingArms"] as? [[String: Any]] ?? [] {
            let mm = (arm["matrix"] as? [NSNumber])?.map { $0.floatValue } ?? []
            let M = mm.count == 16 ? float4x4(threeElements: mm) : matrix_identity_float4x4
            let a = asinf(clampf(M.columns.0.y, -1, 1))          // the arm's angle when it was baked
            armPivots.append(M * float4x4.rotationZ(-a))
            armParts.append(parts(arm["parts"] as? [[String: Any]]))
        }
        for c in world.json["cats"] as? [[String: Any]] ?? [] {
            var ps: [(mesh: World.Mesh, pos: SIMD3<Float>)] = []
            for p in c["parts"] as? [[String: Any]] ?? [] {
                guard let g = world.geometry(p["geo"] as? [String: Any]) else { continue }
                let q = (p["pos"] as? [NSNumber])?.map { $0.floatValue } ?? [0, 0, 0]
                ps.append((g, SIMD3(q[0], q[1], q[2])))
            }
            catParts.append(ps)
        }
    }
    private var noboriTex: MTLTexture?

    // MARK: - targets
    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) { allocateTargets(Int(size.width), Int(size.height)) }
    private func makeTex(_ f: MTLPixelFormat, _ w: Int, _ h: Int, _ usage: MTLTextureUsage, _ label: String) -> MTLTexture? {
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: f, width: max(1, w), height: max(1, h), mipmapped: false)
        d.usage = usage; d.storageMode = .private
        let t = device.makeTexture(descriptor: d); t?.label = label; return t
    }
    private func allocateTargets(_ W: Int, _ H: Int) {
        guard W > 0 && H > 0 else { return }
        outSize = (W, H)
        let useFX = settings.metalFX && Upscaler.supported(device)
        let s = useFX ? clampf(settings.scale, 0.5, 1.0) : 1
        renderSize = (max(16, Int(Float(W) * s)) & ~1, max(16, Int(Float(H) * s)) & ~1)
        scaler = nil
        var cu: MTLTextureUsage = [.renderTarget, .shaderRead], du: MTLTextureUsage = [.renderTarget, .shaderRead], mu: MTLTextureUsage = [.renderTarget, .shaderRead], ou: MTLTextureUsage = [.renderTarget, .shaderRead, .shaderWrite]
        if useFX {
            if let sc = Upscaler(device: device, inW: renderSize.w, inH: renderSize.h, outW: W, outH: H) {
                scaler = sc
                cu.formUnion(sc.colorUsage); du.formUnion(sc.depthUsage); mu.formUnion(sc.motionUsage); ou.formUnion(sc.outputUsage)
            } else { renderSize = (W, H) }
        }
        colorTex = makeTex(.rgba16Float, renderSize.w, renderSize.h, cu, "color")
        motionTex = makeTex(.rg16Float, renderSize.w, renderSize.h, mu, "motion")
        depthTex = makeTex(.depth32Float, renderSize.w, renderSize.h, du, "depth")
        sceneCopy = makeTex(.rgba16Float, renderSize.w, renderSize.h, [.shaderRead], "sceneCopy")
        depthCopy = makeTex(.depth32Float, renderSize.w, renderSize.h, [.shaderRead], "depthCopy")
        upTex = scaler != nil ? makeTex(.rgba16Float, W, H, ou, "upscaled") : nil
        bloomTex = []
        var bw = W / 2, bh = H / 2
        for i in 0..<5 { if let t = makeTex(.rgba16Float, bw, bh, [.renderTarget, .shaderRead], "bloom\(i)") { bloomTex.append(t) }; bw = max(1, bw / 2); bh = max(1, bh / 2) }
        raysTex = makeTex(.rgba16Float, W / 3, H / 3, [.renderTarget, .shaderRead], "rays")
        if sunVisTex == nil { sunVisTex = makeTex(.rgba16Float, 1, 1, [.renderTarget, .shaderRead], "sunvis") }
        if shadowTex == nil { shadowTex = makeTex(.depth32Float, 4096, 4096, [.renderTarget, .shaderRead], "shadow") }
        resetHistory = true
    }
    func applySettings() {
        settings.store()
        // ray tracing switched on after a launch without it: build the acceleration structures now
        if rt == nil && rtFromRender && (settings.rtShadows || settings.rtAO) {
            rt = RTScene(device: device, queue: queue, world: world, chars: game.chars, frames: Renderer.inFlight)
            blasResources = rt?.blas.map { $0 as MTLResource } ?? []
        }
        allocateTargets(outSize.w, outSize.h); game.audio?.musicOn = settings.music
    }

    // MARK: - frame
    private var cpuMS: Double = 0, slowTicks = 0, fastTicks = 0, rateFailures = 0
    private var cpuT0: CFTimeInterval = 0
    /// Frame pacing: a steady 60 is smoother than a 120 that keeps missing frames.
    private func pace(_ view: MTKView, fps: Double) {
        let want: Int
        switch settings.fpsMode {
        case 1: want = 60
        case 2: want = 120
        default:
            if view.preferredFramesPerSecond >= 120 {
                slowTicks = fps < 108 || gpuMS > 7.6 ? slowTicks + 1 : 0
                if slowTicks >= 4 { slowTicks = 0; rateFailures += 1; view.preferredFramesPerSecond = 60 }
                return
            }
            // at 60: try 120 again only with plenty of headroom, and give up after a few tries
            fastTicks = gpuMS < 5.0 && cpuMS < 4.5 && rateFailures < 3 ? fastTicks + 1 : 0
            if fastTicks >= 24 { fastTicks = 0; view.preferredFramesPerSecond = 120 }
            return
        }
        if view.preferredFramesPerSecond != want { view.preferredFramesPerSecond = want }
    }
    func draw(in view: MTKView) {
        cpuT0 = CACurrentMediaTime()
        guard let drawableSize = Optional(view.drawableSize), drawableSize.width > 0 else { return }
        if outSize.w != Int(drawableSize.width) || outSize.h != Int(drawableSize.height) { allocateTargets(Int(drawableSize.width), Int(drawableSize.height)) }
        guard let colorTex = colorTex, let motionTex = motionTex, let depthTex = depthTex else { return }
        _ = sem.wait(timeout: .distantFuture)
        let now = CACurrentMediaTime()
        var dt = Float(min(0.1, max(1.0 / 240, now - lastTime))); lastTime = now
        if let at = autotest { dt = at.fixedDT }
        frameNo &+= 1; fi = Int(frameNo % UInt64(Renderer.inFlight))
        if frameNo == 240 { UserDefaults.standard.set(false, forKey: "sakura.launching") }   // made it through start-up
        // ---------------- camera
        let aspect = Float(renderSize.w) / Float(renderSize.h)
        let fov = (aspect < 1 ? min(98, 72 + 14 * (1 - aspect) / 0.25) : 72) * Float.pi / 180
        var eye: SIMD3<Float>, yaw: Float, pitch: Float, roll: Float = 0
        if game.state == .title {
            titleT += dt
            let v = world.consts["VIEW_EYE"] as? [String: Any] ?? [:]
            eye = SIMD3((v["x"] as? NSNumber)?.floatValue ?? -52, ((v["y"] as? NSNumber)?.floatValue ?? 25.6) + 1.62, (v["z"] as? NSNumber)?.floatValue ?? -178)
            let toF = SIMD2(fujiInfo.x - eye.x, fujiInfo.y - eye.z)
            yaw = atan2f(-toF.x, -toF.y) + 0.32 + sinf(titleT * 0.05) * 0.12; pitch = 0.07 + sinf(titleT * 0.037) * 0.02
        } else {
            eye = game.player.eyePos; yaw = game.player.sitting?.yaw ?? game.player.yaw; pitch = game.player.pitch; roll = game.player.roll
            if game.player.sitting != nil { yaw = game.player.yaw }
        }
        if let at = autotest, let shot = at.current { eye = shot.eye; yaw = shot.yaw; pitch = shot.pitch; roll = 0 }
        let fwd = SIMD3(-sinf(yaw) * cosf(pitch), sinf(pitch), -cosf(yaw) * cosf(pitch))
        game.update(dt: dt, camPos: eye, camFwd: fwd)
        if let at = autotest { at.step(game: game, renderer: self) }
        let view4 = float4x4.rotationZ(-roll) * float4x4.rotationX(-pitch) * float4x4.rotationY(-yaw) * float4x4.translation(-eye)
        let proj = float4x4.perspectiveReversedZ(fovY: fov, aspect: aspect, near: 0.15)
        let vp = proj * view4
        var jit = SIMD2<Float>(0, 0)
        if scaler != nil { let k = Int(frameNo % 18) + 1; jit = SIMD2(halton(k, 2) - 0.5, halton(k, 3) - 0.5) }
        var J = matrix_identity_float4x4
        J.columns.3 = SIMD4(2 * jit.x / Float(renderSize.w), -2 * jit.y / Float(renderSize.h), 0, 1)
        if !prevVPValid { prevVP = vp; prevVPValid = true }
        // ---------------- uniforms
        let tod = game.tod
        var F = FrameU()
        F.viewProj = J * vp; F.viewProjNJ = vp; F.prevViewProj = prevVP; F.invViewProj = vp.inverse
        F.camPos = SIMD4(eye, game.time)
        tod.fill(&F, camForward: fwd)
        let indoor = game.roomIdx != nil
        if indoor {   // in a room: no sun or sky, a warm ambient that is brighter by day (light through the shoji)
            let day = 1 - tod.lightsOn
            let warm = SIMD3<Float>(0.42, 0.36, 0.29) * (0.55 + 0.45 * day)
            F.lightDir.w = 0; F.lightCol = SIMD4(0, 0, 0, F.lightCol.w)
            F.amb = SIMD4(warm, F.amb.w); F.ground = SIMD4(warm * 0.55, 0); F.zen = SIMD4(warm * 1.15, 0)
            F.sunC.w = 0.06; F.fog.w = 0
        }
        if indoor != wasIndoor { wasIndoor = indoor; lightSel.removeAll() }
        F.wind = game.wind.value
        F.viewport = SIMD4(Float(renderSize.w), Float(renderSize.h), 1 / Float(renderSize.w), 1 / Float(renderSize.h))
        let useRT = rt != nil && settings.rtShadows, useAO = rt != nil && settings.rtAO
        F.flags = SIMD4(useRT ? 1 : 0, useAO ? 1 : 0, useRT ? 0 : 1, Float(frameNo % 1024))
        F.jitter = SIMD4(jit.x, jit.y, 0, 0)
        F.fuji = fujiInfo
        // fallback shadow map, centred ahead of the camera and snapped to texels
        if !useRT {
            let R: Float = 110, L = simd_normalize(tod.lightDir)
            let up = abs(L.y) > 0.99 ? SIMD3<Float>(1, 0, 0) : SIMD3<Float>(0, 1, 0)
            var c = eye + SIMD3(fwd.x, 0, fwd.z) * R * 0.45
            let lv = float4x4.lookAt(eye: c + L * 600, target: c, up: up)
            let texel = 2 * R / 4096
            var cs = lv * SIMD4(c, 1); cs.x = (cs.x / texel).rounded() * texel; cs.y = (cs.y / texel).rounded() * texel
            c = SIMD3((lv.inverse * cs).x, (lv.inverse * cs).y, (lv.inverse * cs).z)
            let lv2 = float4x4.lookAt(eye: c + L * 600, target: c, up: up)
            F.shadowVP = float4x4.ortho(left: -R, right: R, bottom: -R, top: R, near: 1, far: 1400) * lv2
        }
        // lights: nearest lamps at night
        if frameNo % 6 == 0 || lightSel.isEmpty { selectLights(eye: eye, fwd: fwd) }
        let lb = lightBufs[fi].contents().assumingMemoryBound(to: PointLightGPU.self)
        var nl = 0
        for l in lightSel where nl < maxLights { lb[nl] = l; nl += 1 }
        // dynamic lights: crossing lamps and the train's headlight
        let tr = game.train
        if tr.state != .wait && nl < maxLights { lb[nl] = PointLightGPU(posR: SIMD4(tr.x + tr.dir * (tr.len / 2 + 3), game.railTop + 1.4, game.railZ, 22), colI: SIMD4(1, 0.9, 0.82, 16 * max(0.15, tod.lightsOn))); nl += 1 }
        if tr.xingActive { for x: Float in [-5.9, 5.9] where nl < maxLights { lb[nl] = PointLightGPU(posR: SIMD4(x, game.townY + 2.4, game.railZ, 10), colI: SIMD4(1, 0.15, 0.08, 3.5)); nl += 1 } }
        F.lightInfo = SIMD4(Float(nl), 0, 0, fujiInfo.z)
        frameBufs[fi].contents().copyMemory(from: &F, byteCount: MemoryLayout<FrameU>.stride)
        updateMaterials(lightsOn: tod.lightsOn)
        // ---------------- dynamic instances
        let pb = personBufs[fi].contents().assumingMemoryBound(to: PersonInst.self)
        var personRanges: [(Int, Int)] = []
        var off = 0
        var charRanges: [(Int, Int)] = []
        let cb = charBufs[fi].contents().assumingMemoryBound(to: CharInst.self)
        if let lib = game.chars {
            var co = 0
            for a in 0..<lib.arch.count { let n = game.people.writeChars(arch: a, into: cb + co, max: maxPeople - co, cam: eye, time: game.time); charRanges.append((co, n)); co += n }
        } else {
            for k in 0..<People.kinds.count { let n = game.people.writeInstances(kind: k, into: pb + off, max: maxPeople - off, cam: eye, time: game.time); personRanges.append((off, n)); off += n }
        }
        let nBirds = game.birds.update(dt: dt, t: game.time, player: game.player.pos, cam: eye, playing: game.state == .play, elev: tod.elev, townY: game.townY,
                                       inst: birdBufs[fi].contents().assumingMemoryBound(to: BirdGPU.self), flap: flapBufs[fi].contents().assumingMemoryBound(to: SIMD2<Float>.self))
        let nKoi = game.koi.update(dt: dt, t: game.time, wind: game.wind.value, out: koiBufs[fi].contents().assumingMemoryBound(to: KoiGPU.self))
        let bkb = bikeBufs[fi].contents().assumingMemoryBound(to: float4x4.self)
        var nBikes = 0
        for p in game.people.list where p.bike && p.vis && nBikes < maxBikes { bkb[nBikes] = float4x4.translation(SIMD3(p.x, p.y, p.z)) * float4x4.rotationY(p.yaw); nBikes += 1 }
        beamAngle += dt * 0.55
        // ---------------- encode
        guard let cmd = queue.makeCommandBuffer() else { sem.signal(); return }
        cmd.label = "frame"
        let semRef = sem
        cmd.addCompletedHandler { [weak self] cb in
            semRef.signal()
            let ms = (cb.gpuEndTime - cb.gpuStartTime) * 1000
            if ms > 0 { DispatchQueue.main.async { self?.gpuMS = self.map { $0.gpuMS * 0.9 + ms * 0.1 } ?? ms } }
        }
        var tlas: MTLAccelerationStructure?
        if let rt = rt {
            var dyn: [(blas: Int, m: float4x4, mask: UInt32)] = []
            for (a, r) in charRanges.enumerated() where a < rt.charBLAS.count {
                for i in r.0..<(r.0 + r.1) where simd_distance_squared(SIMD3(cb[i].model.columns.3.x, cb[i].model.columns.3.y, cb[i].model.columns.3.z), eye) < 140 * 140 { dyn.append((rt.charBLAS[a], cb[i].model, RTScene.maskPeople)) }
            }
            for k in 0..<personRanges.count { let (o, n) = personRanges[k]; for i in 0..<n where simd_distance_squared(SIMD3(pb[o + i].model.columns.3.x, pb[o + i].model.columns.3.y, pb[o + i].model.columns.3.z), eye) < 140 * 140 { dyn.append((rt.personBLAS[k], pb[o + i].model, RTScene.maskPeople)) } }
            for c in game.traffic.cars where c.visible { dyn.append((rt.carBLAS[c.type] ?? -1, c.model, RTScene.maskVehicle)) }
            for i in 0..<nBikes { dyn.append((rt.bikeBLAS, bkb[i], RTScene.maskVehicle)) }
            if tr.state != .wait { dyn.append((rt.trainBLAS, float4x4.translation(SIMD3(tr.x, game.railTop, game.railZ)), RTScene.maskVehicle)) }
            for (i, piv) in armPivots.enumerated() where i < rt.armBLAS.count { dyn.append((rt.armBLAS[i], piv * float4x4.rotationZ(tr.armAngle), RTScene.maskVehicle)) }
            tlas = rt.update(frame: fi, cmd: cmd, dynamic: dyn)
        }
        if !useRT && !indoor, let sm = shadowTex { encodeShadow(cmd, sm) }
        // main pass
        let rp = MTLRenderPassDescriptor()
        rp.colorAttachments[0].texture = colorTex; rp.colorAttachments[0].loadAction = .clear; rp.colorAttachments[0].clearColor = MTLClearColorMake(0, 0, 0, 1); rp.colorAttachments[0].storeAction = .store
        rp.colorAttachments[1].texture = motionTex; rp.colorAttachments[1].loadAction = .clear; rp.colorAttachments[1].clearColor = MTLClearColorMake(0, 0, 0, 0); rp.colorAttachments[1].storeAction = .store
        rp.depthAttachment.texture = depthTex; rp.depthAttachment.loadAction = .clear; rp.depthAttachment.clearDepth = 0; rp.depthAttachment.storeAction = .store
        if let enc = cmd.makeRenderCommandEncoder(descriptor: rp) {
            enc.label = "scene"
            common(enc, tlas: tlas, useRT: useRT)
            encodeScene(enc, eye: eye, vp: vp, personRanges: personRanges, charRanges: charRanges, nBirds: nBirds, nKoi: nKoi, nBikes: nBikes)
            enc.endEncoding()
        }
        // water & particles over a copy of the scene (screen-space reflections)
        if let bl = cmd.makeBlitCommandEncoder(), let sc = sceneCopy, let dc = depthCopy {
            bl.copy(from: colorTex, to: sc); bl.copy(from: depthTex, to: dc); bl.endEncoding()
        }
        let rp2 = MTLRenderPassDescriptor()
        rp2.colorAttachments[0].texture = colorTex; rp2.colorAttachments[0].loadAction = .load; rp2.colorAttachments[0].storeAction = .store
        rp2.colorAttachments[1].texture = motionTex; rp2.colorAttachments[1].loadAction = .load; rp2.colorAttachments[1].storeAction = .store
        rp2.depthAttachment.texture = depthTex; rp2.depthAttachment.loadAction = .load; rp2.depthAttachment.storeAction = .store
        if let enc = cmd.makeRenderCommandEncoder(descriptor: rp2) {
            enc.label = "water"
            common(enc, tlas: nil, useRT: false)
            encodeWater(enc, eye: eye)
            enc.endEncoding()
        }
        // upscale
        var postSrc: MTLTexture = colorTex
        if let sc = scaler, let up = upTex {
            sc.encode(cmd, color: colorTex, depth: depthTex, motion: motionTex, output: up, inW: renderSize.w, inH: renderSize.h, jitter: jit, reset: resetHistory)
            resetHistory = false
            postSrc = up
        }
        // post
        var P = postUniforms(eye: eye, fwd: fwd, vp: vp, dt: dt)
        encodePost(cmd, src: postSrc, depth: depthTex, P: &P, view: view)
        prevVP = vp
        hud.updateBubbles(dt: dt, viewProj: vp, size: view.bounds.size)
        statFrames += 1
        if now - statT > 0.5 {
            let fps = Double(statFrames) / (now - statT)
            pace(view, fps: fps)
            if settings.showStats { hud.stats.fps = Int(fps + 0.5); hud.stats.gpuMS = gpuMS; hud.stats.cpuMS = cpuMS; hud.stats.hz = view.preferredFramesPerSecond }
            statT = now; statFrames = 0
        }
        cmd.commit()
        cpuMS = cpuMS * 0.9 + (CACurrentMediaTime() - cpuT0) * 1000 * 0.1
    }

    private func selectLights(eye: SIMD3<Float>, fwd: SIMD3<Float>) {
        let lo = game.tod.lightsOn
        lightSel.removeAll(keepingCapacity: true)
        if game.roomIdx != nil {   // in a room its lamps are on whatever the hour
            for l in lightsAll where l.indoor && simd_distance_squared(l.p, eye) < 30 * 30 && lightSel.count < maxLights - 3 {
                lightSel.append(PointLightGPU(posR: SIMD4(l.p, l.r * 1.25), colI: SIMD4(l.c, l.I)))
            }
            return
        }
        if lo < 0.02 { return }
        var best: [(Float, Int)] = []
        for (i, l) in lightsAll.enumerated() where l.I > 0 && !l.xing && !l.indoor {
            let d = l.p - eye, d2 = simd_length_squared(d)
            if d2 > 110 * 110 { continue }
            let ahead = (d.x * fwd.x + d.z * fwd.z) / sqrtf(d2 + 1)
            best.append((d2 * (ahead < -0.2 ? 2.2 : 1), i))
        }
        best.sort { $0.0 < $1.0 }
        for (_, i) in best.prefix(maxLights - 3) { let l = lightsAll[i]; lightSel.append(PointLightGPU(posR: SIMD4(l.p, l.r * 1.25), colI: SIMD4(l.c, l.I * lo))) }
    }
    private func updateMaterials(lightsOn lo: Float) {
        for (k, m) in world.materials {
            var u = m.u
            switch m.kind {
            case .window: u.emissive.w = lo * 1.7
            case .lamp: u.emissive.w = 0.15 + lo * 5.5
            case .sign: u.emissive.w = 0.3 + lo * 1.4
            case .lantern: u.emissive.w = 0.12 + lo * 2.8
            default:
                if k == "shoji" { u.emissive.w = 0.55 * (0.2 + 0.8 * (1 - lo)) }   // paper screens glow with daylight
                else if k == "xingA" { u.emissive.w = game.train.xingActive && game.train.lampPhase == 0 ? 7 : 0 }
                else if k == "xingB" { u.emissive.w = game.train.xingActive && game.train.lampPhase == 1 ? 7 : 0 }
                else { continue }
            }
            world.materials[k]?.u = u
        }
    }

    // MARK: - encoding helpers
    private func common(_ enc: MTLRenderCommandEncoder, tlas: MTLAccelerationStructure?, useRT: Bool) {
        enc.setFrontFacing(.counterClockwise)
        enc.setVertexBuffer(frameBufs[fi], offset: 0, index: 10)
        enc.setFragmentBuffer(frameBufs[fi], offset: 0, index: 10)
        enc.setFragmentBuffer(lightBufs[fi], offset: 0, index: 13)
        enc.setFragmentTexture(useRT ? dummyDepth : (shadowTex ?? dummyDepth), index: 9)
        if let rt = rt {
            if let t = tlas { enc.setFragmentAccelerationStructure(t, bufferIndex: 20); enc.useResources(blasResources, usage: .read, stages: .fragment) }
            enc.setFragmentBuffer(rt.foliageIdx ?? dummy, offset: 0, index: 21)
            enc.setFragmentBuffer(rt.foliageUV ?? dummy, offset: 0, index: 22)
            enc.setFragmentBuffer(rt.foliageTex ?? dummy, offset: 0, index: 23)
            for i in 0..<3 { enc.setFragmentTexture(i < rt.foliageTextures.count ? rt.foliageTextures[i] : white, index: 10 + i) }
        }
    }
    private func bind(_ enc: MTLRenderCommandEncoder, _ m: World.Mesh, inst: MTLBuffer? = nil, instOffset: Int = 0) {
        let b = world.bin
        guard let pos = m.attrs["position"] else { return }
        enc.setVertexBuffer(b, offset: pos.off, index: 0)
        enc.setVertexBuffer(b, offset: m.attrs["normal"]?.off ?? pos.off, index: 1)
        if let a = m.attrs["uv"] ?? m.attrs["aSP"] { enc.setVertexBuffer(b, offset: a.off, index: 2) } else { enc.setVertexBuffer(dummy, offset: 0, index: 2) }
        if let a = m.attrs["color"] ?? m.attrs["aPivot"] { enc.setVertexBuffer(b, offset: a.off, index: 3) } else { enc.setVertexBuffer(dummy, offset: 0, index: 3) }
        if let a = m.attrs["aC"] ?? m.attrs["aT"] ?? m.attrs["aWing"] ?? m.attrs["iBan"] { enc.setVertexBuffer(b, offset: a.off, index: 4) } else { enc.setVertexBuffer(dummy, offset: 0, index: 4) }
        if let a = m.attrs["aLit"] ?? m.attrs["aFix"] { enc.setVertexBuffer(b, offset: a.off, index: 5) } else { enc.setVertexBuffer(dummy, offset: 0, index: 5) }
        if let ib = inst { enc.setVertexBuffer(ib, offset: instOffset, index: 6) }
        else if m.instCount > 0 { enc.setVertexBuffer(b, offset: m.instOff, index: 6) } else { enc.setVertexBuffer(dummy, offset: 0, index: 6) }
        if m.instColorOff >= 0 { enc.setVertexBuffer(b, offset: m.instColorOff, index: 7) } else { enc.setVertexBuffer(dummy, offset: 0, index: 7) }
    }
    private func drawMesh(_ enc: MTLRenderCommandEncoder, _ m: World.Mesh, instances: Int = 1) {
        if m.indexCount > 0 {
            enc.drawIndexedPrimitives(type: .triangle, indexCount: m.indexCount, indexType: .uint32, indexBuffer: world.bin, indexBufferOffset: m.indexOff, instanceCount: max(1, instances))
        } else {
            enc.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: m.vc, instanceCount: max(1, instances))
        }
    }
    private func objU(_ m: World.Mesh, model: float4x4? = nil, amp: Float = 0, instanced: Bool? = nil) -> ObjU {
        var o = ObjU()
        o.model = model ?? m.matrix
        let inst = instanced ?? (m.instCount > 0)
        o.flags = SIMD4(amp, 0, inst ? 1 : 0, m.instColorOff >= 0 ? 1 : 0)
        o.attr = SIMD4(m.attrs["uv"] != nil ? 1 : 0, m.attrs["color"] != nil ? 1 : 0, m.attrs["aC"] != nil ? 1 : 0, m.attrs["aLit"] != nil ? 1 : 0)
        return o
    }
    private func setMat(_ enc: MTLRenderCommandEncoder, _ mat: World.Material, override: ((inout MatU) -> Void)? = nil, mesh: World.Mesh? = nil) {
        var u = mat.u
        if let m = mesh, m.instColorOff >= 0 { u.p1.w = 1 }
        override?(&u)
        enc.setFragmentBytes(&u, length: MemoryLayout<MatU>.stride, index: 12)
        enc.setFragmentTexture(mat.map ?? white, index: 0)
        enc.setFragmentTexture(mat.nmap ?? white, index: 1)
        enc.setFragmentTexture(mat.emap ?? white, index: 2)
    }
    private func setMatU(_ enc: MTLRenderCommandEncoder, _ u0: MatU, map: MTLTexture? = nil) {
        var u = u0
        enc.setFragmentBytes(&u, length: MemoryLayout<MatU>.stride, index: 12)
        enc.setFragmentTexture(map ?? white, index: 0); enc.setFragmentTexture(white, index: 1); enc.setFragmentTexture(white, index: 2)
    }
    private func visible(_ it: Item, _ planes: [SIMD4<Float>]) -> Bool {
        for p in planes {
            let n = SIMD3(p.x, p.y, p.z)
            let v = SIMD3(n.x >= 0 ? it.hi.x : it.lo.x, n.y >= 0 ? it.hi.y : it.lo.y, n.z >= 0 ? it.hi.z : it.lo.z)
            if simd_dot(n, v) + p.w < 0 { return false }
        }
        return true
    }
    private func frustum(_ vp: float4x4) -> [SIMD4<Float>] {
        let r0 = SIMD4(vp.columns.0.x, vp.columns.1.x, vp.columns.2.x, vp.columns.3.x)
        let r1 = SIMD4(vp.columns.0.y, vp.columns.1.y, vp.columns.2.y, vp.columns.3.y)
        let r3 = SIMD4(vp.columns.0.w, vp.columns.1.w, vp.columns.2.w, vp.columns.3.w)
        return [r3 + r0, r3 - r0, r3 + r1, r3 - r1]   // left, right, bottom, top (near/far unbounded with reversed infinite Z)
    }

    // MARK: - scene
    private func encodeScene(_ enc: MTLRenderCommandEncoder, eye: SIMD3<Float>, vp: float4x4, personRanges: [(Int, Int)], charRanges: [(Int, Int)], nBirds: Int, nKoi: Int, nBikes: Int) {
        let planes = frustum(vp)
        enc.setDepthStencilState(dsOpaque)
        // static opaque
        if let p = ps["world"] {
            enc.setRenderPipelineState(p)
            for it in opaque where visible(it, planes) {
                guard let mat = world.materials[it.key] else { continue }
                enc.setCullMode(mat.doubleSided ? .none : .back)
                var o = objU(it.mesh); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
                bind(enc, it.mesh); setMat(enc, mat, mesh: it.mesh)
                drawMesh(enc, it.mesh, instances: it.mesh.instCount)
            }
            // the train
            let tr = game.train
            if tr.state != .wait {
                let T = float4x4.translation(SIMD3(tr.x, game.railTop, game.railZ))
                enc.setCullMode(.back)
                for part in trainParts {
                    guard var mat = world.materials[part.mat] else { continue }
                    if part.mat == "trainA" || part.mat == "trainB" {
                        let headlight = (part.mat == "trainA") == (tr.dir > 0)
                        mat.u.emissive = headlight ? SIMD4(1, 1, 1, 3.5) : SIMD4(1, 0.0144, 0.0144, 2)
                        mat.u.color = headlight ? SIMD4(1, 1, 1, 1) : SIMD4(0.133, 0.005, 0.005, 1)
                    }
                    var o = objU(part.mesh, model: T * part.m, instanced: false); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
                    bind(enc, part.mesh); setMat(enc, mat); drawMesh(enc, part.mesh)
                }
            }
            // crossing arms
            for (i, piv) in armPivots.enumerated() {
                let A = piv * float4x4.rotationZ(tr.armAngle)
                for part in armParts[i] {
                    guard let mat = world.materials[part.mat] else { continue }
                    var o = objU(part.mesh, model: A * part.m, instanced: false); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
                    bind(enc, part.mesh); setMat(enc, mat); drawMesh(enc, part.mesh)
                }
            }
            // cats
            if let paint = world.materials["paint"] {
                for (i, parts) in catParts.enumerated() where i < game.cats.count {
                    let c = game.cats[i], G = float4x4.translation(SIMD3(c.x, c.y, c.z)) * float4x4.rotationY(c.rot)
                    for (k, part) in parts.enumerated() {
                        var M = G * float4x4.translation(part.pos)
                        if k == 1 { M = M * float4x4.rotationY(c.headYaw) * float4x4.rotationZ(c.happy > 0 ? sinf(c.ph * 0.7) * 0.15 : 0) }
                        if k == 2 { M = M * float4x4.rotationY(sinf(c.ph) * (c.happy > 0 ? 0.6 : 0.25)) }
                        var o = objU(part.mesh, model: M, instanced: false); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
                        bind(enc, part.mesh); setMat(enc, paint); drawMesh(enc, part.mesh)
                    }
                }
            }
            // cars
            let lo = game.tod.lightsOn
            for c in game.traffic.cars where c.visible {
                guard let parts = cars[c.type] else { continue }
                let M = c.model
                enc.setCullMode(.back)
                for (name, mesh) in parts {
                    var u = MatU()
                    var model = M
                    switch name {
                    case "body": u.color = SIMD4(c.color, 1); u.p0 = SIMD4(0.3, 0.12, 0, 1); u.p1.w = 1; u.p2.w = 5
                    case "glass": let g = Traffic.lin(0x18222c); u.color = SIMD4(g, 1); u.p0 = SIMD4(0.06, 0.55, 0, 1)
                    case "head": u.color = SIMD4(Traffic.lin(0xfff6e2), 1); u.emissive = SIMD4(Traffic.lin(0xfff1d6), 0.35 + lo * 3.2); u.p0 = SIMD4(0.3, 0, 0, 1)
                    case "tail": u.color = SIMD4(Traffic.lin(0x8a1010), 1); u.emissive = SIMD4(Traffic.lin(0xff2a1a), 0.2 + lo * 1.6 + (c.braking ? 2.6 : 0)); u.p0 = SIMD4(0.4, 0, 0, 1)
                    case "axF": model = M * float4x4.translation(SIMD3(0, c.wr, c.wb / 2)) * float4x4.rotationX(c.wheel); u.p0 = SIMD4(0.5, 0.1, 0, 1); u.p1.w = 1
                    default: model = M * float4x4.translation(SIMD3(0, c.wr, -c.wb / 2)) * float4x4.rotationX(c.wheel); u.p0 = SIMD4(0.5, 0.1, 0, 1); u.p1.w = 1
                    }
                    var o = objU(mesh, model: model, instanced: false); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
                    bind(enc, mesh); setMatU(enc, u); drawMesh(enc, mesh)
                }
            }
            // riders' bicycles
            if nBikes > 0, let bm = bikeMesh {
                var o = objU(bm, model: matrix_identity_float4x4, instanced: true); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
                bind(enc, bm, inst: bikeBufs[fi]); var u = MatU(); u.p0 = SIMD4(0.3, 0.12, 0, 1); u.p1.w = 1; setMatU(enc, u)
                drawMesh(enc, bm, instances: nBikes)
            }
        }
        // shop banners
        if noboriN > 0, let nm = noboriMesh, let p = ps["nobori"] {
            enc.setRenderPipelineState(p); enc.setCullMode(.none)
            bind(enc, nm); enc.setVertexBuffer(world.bin, offset: noboriInst, index: 6)
            var kinds = SIMD4<Float>(noboriKinds, 0, 0, 0); enc.setVertexBytes(&kinds, length: 16, index: 11)
            var u = MatU(); u.p0 = SIMD4(0.75, 0, 0, 1); u.p1.x = 1; u.p2 = SIMD4(0, 0.25, 1, 0)
            setMatU(enc, u, map: noboriTex)
            drawMesh(enc, nm, instances: noboriN)
        }
        // terrain
        if let p = ps["ground"] {
            enc.setRenderPipelineState(p); enc.setCullMode(.back)
            let tm: [MTLTexture?] = [world.textures[(world.json["special"] as? [String: Any])?["zoneTex"] as? String ?? ""], world.textures[(world.json["special"] as? [String: Any])?["detailTex"] as? String ?? ""],
                                     world.tex("noise"), world.tex("asphalt"), world.tex("pave"), world.tex("grass"), world.tex("dirt"), world.tex("sand"), world.tex("gravel")]
            for (i, t) in tm.enumerated() { enc.setFragmentTexture(t ?? white, index: i) }
            for it in ground where visible(it, planes) {
                var o = objU(it.mesh); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
                bind(enc, it.mesh); drawMesh(enc, it.mesh)
            }
        }
        // people
        if let p = ps["person"] {
            enc.setRenderPipelineState(p); enc.setCullMode(.back)
            var u = MatU(); u.p0 = SIMD4(0.82, 0, 0, 1); u.p2.w = 10; setMatU(enc, u)
            for (k, r) in personRanges.enumerated() where r.1 > 0 {
                guard let m = people[k] else { continue }
                bind(enc, m, inst: personBufs[fi], instOffset: r.0 * MemoryLayout<PersonInst>.stride)
                drawMesh(enc, m, instances: r.1)
            }
        }
        // manga people: toon-shaded bodies, then their ink outlines (back faces pushed out along the normals)
        if let lib = game.chars, let pc = ps["char"], let pl = ps["charLine"], charRanges.contains(where: { $0.1 > 0 }) {
            for pass in 0..<2 {
                enc.setRenderPipelineState(pass == 0 ? pc : pl)
                enc.setCullMode(pass == 0 ? .back : .front)
                var co = SIMD4<Float>(pass == 0 ? 0 : 0.0019, 0, 0, 0)
                enc.setVertexBytes(&co, length: 16, index: 11)
                if pass == 0 { enc.setFragmentTexture(lib.faces, index: 0) }
                for (a, r) in charRanges.enumerated() where r.1 > 0 {
                    let A = lib.arch[a]
                    enc.setVertexBuffer(lib.buf, offset: A.pos, index: 0)
                    enc.setVertexBuffer(lib.buf, offset: A.nrm, index: 1)
                    enc.setVertexBuffer(lib.buf, offset: A.sp, index: 2)
                    enc.setVertexBuffer(lib.buf, offset: A.pv, index: 3)
                    enc.setVertexBuffer(lib.buf, offset: A.uv, index: 4)
                    enc.setVertexBuffer(lib.buf, offset: A.fl, index: 5)
                    enc.setVertexBuffer(charBufs[fi], offset: r.0 * MemoryLayout<CharInst>.stride, index: 6)
                    enc.drawIndexedPrimitives(type: .triangle, indexCount: A.ic, indexType: .uint32, indexBuffer: lib.buf, indexBufferOffset: A.idx, instanceCount: r.1)
                }
            }
        }
        // carp streamers & birds
        if nKoi > 0, let km = koiMesh, let p = ps["koi"] {
            enc.setRenderPipelineState(p); enc.setCullMode(.none)
            var u = MatU(); u.p0 = SIMD4(0.55, 0, 0, 1); setMatU(enc, u)
            bind(enc, km, inst: koiBufs[fi]); drawMesh(enc, km, instances: nKoi)
        }
        if nBirds > 0, let bm = birdMesh, let p = ps["bird"] {
            enc.setRenderPipelineState(p); enc.setCullMode(.none)
            var u = MatU(); u.p0 = SIMD4(0.8, 0, 0, 1); setMatU(enc, u)
            bind(enc, bm, inst: birdBufs[fi]); enc.setVertexBuffer(flapBufs[fi], offset: 0, index: 7)
            drawMesh(enc, bm, instances: nBirds)
        }
        // grass around the player
        let nGrass = game.roomIdx != nil ? 0 : Int(Float(grassMax) * clampf(settings.grass, 0, 1))
        if nGrass > 0, let p = ps["grass"], let zt = world.textures[(world.json["special"] as? [String: Any])?["zoneTex"] as? String ?? ""] {
            enc.setRenderPipelineState(p); enc.setCullMode(.none)
            enc.setVertexBuffer(grassVB, offset: 0, index: 0); enc.setVertexBuffer(grassUV, offset: 0, index: 2); enc.setVertexBuffer(grassOff, offset: 0, index: 6)
            var D = DetailU(); D.player = SIMD4(eye.x, eye.y, eye.z, 52)
            enc.setVertexBytes(&D, length: MemoryLayout<DetailU>.stride, index: 11)
            enc.setVertexTexture(zt, index: 0); enc.setVertexTexture(heightTex ?? white, index: 1)
            var u = MatU(); u.p0 = SIMD4(0.9, 0, 0, 1); setMatU(enc, u)
            enc.drawIndexedPrimitives(type: .triangle, indexCount: 15, indexType: .uint16, indexBuffer: grassIB, indexBufferOffset: 0, instanceCount: nGrass)
        }
        // foliage (alpha-tested cards, wind)
        if let p = ps["world"] {
            enc.setRenderPipelineState(p); enc.setCullMode(.none)
            for it in foliage where visible(it, planes) {
                guard let mat = world.materials[it.key] else { continue }
                var o = objU(it.mesh, amp: mat.foliageAmp); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
                bind(enc, it.mesh); setMat(enc, mat); drawMesh(enc, it.mesh)
            }
            // road markings
            enc.setCullMode(.back); enc.setDepthBias(6, slopeScale: 3, clamp: 0)
            for it in decals where visible(it, planes) {
                guard let mat = world.materials[it.key] else { continue }
                var o = objU(it.mesh); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
                bind(enc, it.mesh); setMat(enc, mat); drawMesh(enc, it.mesh)
            }
            enc.setDepthBias(0, slopeScale: 0, clamp: 0)
        }
        // power lines
        if let p = ps["line"], let mat = world.materials[lines.first?.key ?? ""] {
            enc.setRenderPipelineState(p)
            for it in lines {
                var o = objU(it.mesh); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
                bind(enc, it.mesh); setMat(enc, mat)
                enc.drawPrimitives(type: .line, vertexStart: 0, vertexCount: it.mesh.vc)
            }
        }
        // Mount Fuji
        if let fj = world.special["fuji"], let p = ps["fuji"], let pa = fj.attrs["position"] {
            enc.setRenderPipelineState(p); enc.setCullMode(.none)
            enc.setVertexBuffer(world.bin, offset: pa.off, index: 0); enc.setVertexBuffer(world.bin, offset: fj.attrs["normal"]?.off ?? pa.off, index: 1)
            enc.setFragmentTexture(world.tex("noise") ?? white, index: 0)
            drawMesh(enc, fj)
        }
        // sky last: only where nothing was drawn
        if let p = ps["sky"] {
            enc.setRenderPipelineState(p); enc.setDepthStencilState(dsSky); enc.setCullMode(.none)
            enc.setFragmentTexture(world.tex("noise") ?? white, index: 0)
            enc.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        }
        // transparent decals (painted text on the road)
        if let p = ps["worldBlend"] {
            enc.setRenderPipelineState(p); enc.setDepthStencilState(dsNoWrite); enc.setCullMode(.back); enc.setDepthBias(8, slopeScale: 3, clamp: 0)
            for it in transparent where visible(it, planes) {
                guard let mat = world.materials[it.key] else { continue }
                var o = objU(it.mesh); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
                bind(enc, it.mesh); setMat(enc, mat); drawMesh(enc, it.mesh)
            }
            enc.setDepthBias(0, slopeScale: 0, clamp: 0)
        }
    }
    private func encodeWater(_ enc: MTLRenderCommandEncoder, eye: SIMD3<Float>) {
        let tod = game.tod
        enc.setDepthStencilState(dsNoWrite); enc.setCullMode(.none)
        enc.setFragmentTexture(world.tex("waterN") ?? white, index: 0); enc.setFragmentTexture(world.tex("noise") ?? white, index: 1)
        enc.setFragmentTexture(sceneCopy ?? white, index: 2); enc.setFragmentTexture(depthCopy ?? dummyDepth, index: 3)
        // river
        if let rv = world.special["river"], let p = ps["river"], let pa = rv.attrs["position"] {
            enc.setRenderPipelineState(p)
            enc.setVertexBuffer(world.bin, offset: pa.off, index: 0)
            var M = rv.matrix; enc.setVertexBytes(&M, length: 64, index: 11)
            let night = tod.night, body = simd_mix(Traffic.lin(0x1f5a58), tod.c3(10), SIMD3(repeating: 0.3)) * (0.45 + 0.4 * (1 - night))
            var wc = SIMD4(body, 1); enc.setFragmentBytes(&wc, length: 16, index: 12)
            drawMesh(enc, rv)
        }
        // the sea
        if let p = ps["sea"] {
            enc.setRenderPipelineState(p)
            enc.setVertexBuffer(seaVB, offset: 0, index: 0)
            var M = float4x4.translation(SIMD3(50, 0, -50)); enc.setVertexBytes(&M, length: 64, index: 11)
            enc.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
        }
        // the weir and the river mouth
        if let p = ps["fall"] {
            enc.setRenderPipelineState(p)
            enc.setFragmentTexture(world.tex("noise") ?? white, index: 0)
            for (k, m) in world.special where k.hasPrefix("fall") {
                var o = objU(m); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
                bind(enc, m); drawMesh(enc, m)
            }
        }
        // falling petals
        if game.roomIdx == nil, let p = ps["petal"], let dt = world.textures[(world.json["special"] as? [String: Any])?["detailTex"] as? String ?? ""] {
            enc.setRenderPipelineState(p); enc.setDepthStencilState(dsOpaque)
            enc.setVertexBuffer(petalSeed, offset: 0, index: 6)
            var D = DetailU(); D.sunW = SIMD4(tod.lightDir, 0)
            D.sunC = SIMD4(tod.lightCol * tod.lightI * 0.28, 0); D.amb = SIMD4(tod.c3(10) * 0.7, 0)
            enc.setVertexBytes(&D, length: MemoryLayout<DetailU>.stride, index: 11); enc.setFragmentBytes(&D, length: MemoryLayout<DetailU>.stride, index: 11)
            enc.setVertexTexture(dt, index: 0)
            enc.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: game.tod.night > 0.9 ? petalMax / 2 : petalMax)
        }
        // lighthouse beam at night
        if tod.lightsOn > 0.02 && game.roomIdx == nil, let bm = beamMesh, let p = ps["beam"] {
            enc.setRenderPipelineState(p); enc.setDepthStencilState(dsNoWrite)
            var o = objU(bm, model: float4x4.translation(beamPos) * float4x4.rotationY(beamAngle), instanced: false); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
            bind(enc, bm)
            var c = SIMD4(Traffic.lin(0xfff0c8), tod.lightsOn * 0.16); enc.setFragmentBytes(&c, length: 16, index: 12)
            drawMesh(enc, bm)
        }
    }
    private func encodeShadow(_ cmd: MTLCommandBuffer, _ sm: MTLTexture) {
        let rp = MTLRenderPassDescriptor()
        rp.depthAttachment.texture = sm; rp.depthAttachment.loadAction = .clear; rp.depthAttachment.clearDepth = 1; rp.depthAttachment.storeAction = .store
        guard let enc = cmd.makeRenderCommandEncoder(descriptor: rp), let p = ps["shadow"], let pa = ps["shadowAlpha"] else { return }
        enc.label = "shadow"
        enc.setDepthStencilState(dsShadow); enc.setCullMode(.none)
        enc.setDepthBias(1.5, slopeScale: 2.5, clamp: 0.01)
        enc.setVertexBuffer(frameBufs[fi], offset: 0, index: 10)
        enc.setRenderPipelineState(p)
        for it in opaque + ground {
            var o = objU(it.mesh); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
            bind(enc, it.mesh); drawMesh(enc, it.mesh, instances: it.mesh.instCount)
        }
        enc.setRenderPipelineState(pa)
        for it in foliage {
            guard let mat = world.materials[it.key] else { continue }
            var o = objU(it.mesh); enc.setVertexBytes(&o, length: MemoryLayout<ObjU>.stride, index: 11)
            bind(enc, it.mesh); enc.setFragmentTexture(mat.map ?? white, index: 0); drawMesh(enc, it.mesh)
        }
        enc.endEncoding()
    }

    // MARK: - post
    private var sunVisReady = false
    private func postUniforms(eye: SIMD3<Float>, fwd: SIMD3<Float>, vp: float4x4, dt: Float) -> PostU {
        let tod = game.tod
        var P = PostU()
        let sp = vp * SIMD4(eye + tod.sunDir * 1000, 1)
        var onScreen: Float = 0
        if sp.w > 0 && simd_dot(fwd, tod.sunDir) > 0 && tod.elev > -1.5 {
            let n = SIMD2(sp.x / sp.w, sp.y / sp.w), edge = max(abs(n.x), abs(n.y))
            if edge < 1.4 { onScreen = smoothstepf(1.4, 0.95, edge) * smoothstepf(-1.5, 3, tod.elev) }
            P.sun = SIMD4(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5, onScreen, 0.5 + 0.4 * (1 - smoothstepf(4, 30, tod.elev)))
        }
        let exposure = tod.s1(11)
        P.p = SIMD4(exposure > 0 ? exposure : 1, (0.36 + 0.22 * tod.night), 0.92, Float(outSize.w) / Float(max(1, outSize.h)))
        P.grade = SIMD4(1.1 + 0.06 * tod.night, 1.05, 0.3 + 0.12 * tod.night, game.time)
        if game.state == .title { fadeT = max(0, fadeT - dt * 0.8) } else { fadeT = max(0, fadeT - dt * 2) }
        P.texel = SIMD4(0, 0, 0.022, max(fadeT, game.doorFade))
        if game.roomIdx != nil { P.sun.z = 0 }
        P.sunCol = SIMD4(tod.c3(4) * (0.55 + 0.25 * (1 - smoothstepf(5, 25, tod.elev))), 1)
        let hi = simd_mix(SIMD3<Float>(1, 0.97, 0.92), SIMD3<Float>(1, 0.9, 0.78), SIMD3(repeating: 1 - smoothstepf(3, 20, tod.elev)))
        P.tint = SIMD4(hi, tod.night)
        P.fx = SIMD4(settings.sharpen * (scaler != nil ? 1 : 0.6), 0, 0, 0)
        return P
    }
    private func postPass(_ cmd: MTLCommandBuffer, _ target: MTLTexture, _ pipe: String, load: Bool = false, _ setup: (MTLRenderCommandEncoder) -> Void) {
        let rp = MTLRenderPassDescriptor()
        rp.colorAttachments[0].texture = target; rp.colorAttachments[0].loadAction = load ? .load : .clear; rp.colorAttachments[0].clearColor = MTLClearColorMake(0, 0, 0, 0); rp.colorAttachments[0].storeAction = .store
        guard let p = ps[pipe], let enc = cmd.makeRenderCommandEncoder(descriptor: rp) else { return }
        enc.label = pipe
        enc.setRenderPipelineState(p)
        setup(enc)
        enc.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        enc.endEncoding()
    }
    private func encodePost(_ cmd: MTLCommandBuffer, src: MTLTexture, depth: MTLTexture, P: inout PostU, view: MTKView) {
        guard bloomTex.count == 5, let rays = raysTex, let sv = sunVisTex else { return }
        var U = P
        // sun visibility (temporal blend in a 1x1 target)
        let svLoad = sunVisReady; sunVisReady = true
        postPass(cmd, sv, "sunvis", load: svLoad) { e in e.setFragmentTexture(depth, index: 0); e.setFragmentBytes(&U, length: MemoryLayout<PostU>.stride, index: 0) }
        // bloom chain
        U.texel.x = 1 / Float(src.width); U.texel.y = 1 / Float(src.height)
        postPass(cmd, bloomTex[0], "bright") { e in e.setFragmentTexture(src, index: 0); e.setFragmentBytes(&U, length: MemoryLayout<PostU>.stride, index: 0) }
        for i in 0..<4 {
            U.texel.x = 1 / Float(bloomTex[i].width); U.texel.y = 1 / Float(bloomTex[i].height)
            postPass(cmd, bloomTex[i + 1], "down") { e in e.setFragmentTexture(bloomTex[i], index: 0); e.setFragmentBytes(&U, length: MemoryLayout<PostU>.stride, index: 0) }
        }
        for i in stride(from: 3, through: 0, by: -1) {
            U.texel.x = 1 / Float(bloomTex[i + 1].width); U.texel.y = 1 / Float(bloomTex[i + 1].height)
            postPass(cmd, bloomTex[i], "up", load: true) { e in e.setFragmentTexture(bloomTex[i + 1], index: 0); e.setFragmentBytes(&U, length: MemoryLayout<PostU>.stride, index: 0) }
        }
        U = P
        postPass(cmd, rays, "rays") { e in e.setFragmentTexture(depth, index: 0); e.setFragmentTexture(sv, index: 1); e.setFragmentBytes(&U, length: MemoryLayout<PostU>.stride, index: 0) }
        U.texel.x = 1 / Float(src.width); U.texel.y = 1 / Float(src.height)
        // final to the screen (and to a capture texture when a photo is taken)
        let finalSetup: (MTLRenderCommandEncoder) -> Void = { e in
            e.setFragmentTexture(src, index: 0); e.setFragmentTexture(self.bloomTex[0], index: 1); e.setFragmentTexture(rays, index: 2); e.setFragmentTexture(sv, index: 3)
            e.setFragmentBytes(&U, length: MemoryLayout<PostU>.stride, index: 0)
        }
        if captureNext {
            captureNext = false
            let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: outSize.w, height: outSize.h, mipmapped: false)
            d.usage = [.renderTarget, .shaderRead]; d.storageMode = .shared
            if let cap = device.makeTexture(descriptor: d) {
                postPass(cmd, cap, "final", finalSetup)
                let cb = onCapture
                cmd.addCompletedHandler { _ in
                    if let img = Renderer.image(from: cap) { DispatchQueue.main.async { cb?(img) } }
                }
            }
        }
        if let drawable = view.currentDrawable {
            postPass(cmd, drawable.texture, "final", finalSetup)
            cmd.present(drawable)
        }
    }
    static func image(from t: MTLTexture) -> UIImage? {
        let w = t.width, h = t.height, row = w * 4
        var bytes = [UInt8](repeating: 0, count: row * h)
        t.getBytes(&bytes, bytesPerRow: row, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0)
        let cs = CGColorSpaceCreateDeviceRGB()
        let info = CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
        guard let provider = CGDataProvider(data: Data(bytes) as CFData),
              let cg = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: row, space: cs, bitmapInfo: info, provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent) else { return nil }
        return UIImage(cgImage: cg)
    }
}
