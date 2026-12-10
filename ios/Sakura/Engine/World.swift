import Foundation
import Metal
import MetalKit
import simd

/// The baked town: world.json describes everything, world.bin holds the vertex/index/instance arrays.
final class World {
    let json: [String: Any]
    let bin: MTLBuffer
    let binPtr: UnsafeRawPointer
    var textures: [String: MTLTexture] = [:]
    var meshes: [Mesh] = []
    var materials: [String: Material] = [:]
    var special: [String: Mesh] = [:]
    let consts: [String: Any]

    struct Attr { let off: Int; let len: Int; let size: Int }
    struct Mesh {
        var instColorOff: Int = -1
        var name: String
        var mat: String
        var lines: Bool
        var cast: Bool
        var matrix: float4x4
        var vc: Int
        var attrs: [String: Attr]
        var indexOff: Int
        var indexCount: Int
        var instOff: Int
        var instCount: Int
        var bmin: SIMD3<Float>
        var bmax: SIMD3<Float>
        var renderOrder: Int
    }
    enum Kind { case standard, foliage, ground, window, sign, lamp, lantern, decal, decalText, emissiveConst }
    struct Material {
        var kind: Kind
        var u: MatU
        var map: MTLTexture?
        var nmap: MTLTexture?
        var emap: MTLTexture?
        var baseEmissive: Float
        var foliageAmp: Float
        var doubleSided: Bool
        var transparent: Bool
        var depthWrite: Bool
        var polygonOffset: Bool
    }

    init(device: MTLDevice, loader: MTKTextureLoader) throws {
        guard let jurl = Bundle.main.url(forResource: "world", withExtension: "json"),
              let burl = Bundle.main.url(forResource: "world", withExtension: "bin") else { throw NSError(domain: "Sakura", code: 1, userInfo: [NSLocalizedDescriptionKey: "world assets missing"]) }
        let jd = try Data(contentsOf: jurl)
        json = (try JSONSerialization.jsonObject(with: jd)) as? [String: Any] ?? [:]
        let bd = try Data(contentsOf: burl, options: .alwaysMapped)
        guard let buf = bd.withUnsafeBytes({ device.makeBuffer(bytes: $0.baseAddress!, length: bd.count, options: .storageModeShared) }) else { throw NSError(domain: "Sakura", code: 2) }
        bin = buf; binPtr = UnsafeRawPointer(buf.contents())
        consts = json["const"] as? [String: Any] ?? [:]
        loadTextures(loader: loader)
        loadMaterials()
        for m in json["meshes"] as? [[String: Any]] ?? [] { if let mm = World.parseMesh(m) { meshes.append(mm) } }
        for (k, v) in json["special"] as? [String: Any] ?? [:] { if let d = v as? [String: Any], d["geo"] != nil, let mm = World.parseMesh(d, name: k, mat: k) { special[k] = mm } }
    }

    static func attrs(_ geo: [String: Any]) -> [String: Attr] {
        var out: [String: Attr] = [:]
        for (k, v) in geo["attrs"] as? [String: Any] ?? [:] {
            guard let a = v as? [String: Any], let at = a["at"] as? [Int], at.count == 2 else { continue }
            out[k] = Attr(off: at[0], len: at[1], size: a["size"] as? Int ?? 3)
        }
        return out
    }
    static func parseMesh(_ m: [String: Any], name: String? = nil, mat: String? = nil) -> Mesh? {
        guard let geo = m["geo"] as? [String: Any] else { return nil }
        let at = attrs(geo)
        guard at["position"] != nil else { return nil }
        var io = 0, ic = 0
        if let idx = geo["index"] as? [String: Any], let a = idx["at"] as? [Int] { io = a[0]; ic = idx["n"] as? Int ?? a[1] / 4 }
        var mo = 0, mc = 0
        if let inst = m["inst"] as? [String: Any], let a = inst["at"] as? [Int] { mo = a[0]; mc = inst["n"] as? Int ?? 0 }
        let mat16 = (m["matrix"] as? [NSNumber])?.map { $0.floatValue } ?? []
        let bmin = (geo["bmin"] as? [NSNumber])?.map { $0.floatValue } ?? [0, 0, 0], bmax = (geo["bmax"] as? [NSNumber])?.map { $0.floatValue } ?? [0, 0, 0]
        var icol = -1
        if let inst = m["inst"] as? [String: Any], let c = inst["color"] as? [Int] { icol = c[0] }
        return Mesh(instColorOff: icol, name: name ?? (m["name"] as? String ?? ""), mat: mat ?? (m["mat"] as? String ?? ""), lines: m["lines"] as? Bool ?? false, cast: m["castShadow"] as? Bool ?? true,
                    matrix: mat16.count == 16 ? float4x4(threeElements: mat16) : matrix_identity_float4x4,
                    vc: geo["vc"] as? Int ?? 0, attrs: at, indexOff: io, indexCount: ic, instOff: mo, instCount: mc,
                    bmin: SIMD3(bmin[0], bmin[1], bmin[2]), bmax: SIMD3(bmax[0], bmax[1], bmax[2]), renderOrder: m["renderOrder"] as? Int ?? 0)
    }
    /// A geometry described in a sub-object of the JSON (people, cars, birds…).
    func geometry(_ geo: [String: Any]?) -> Mesh? { guard let g = geo else { return nil }; return World.parseMesh(["geo": g]) }

    private func loadTextures(loader: MTKTextureLoader) {
        for t in json["textures"] as? [[String: Any]] ?? [] {
            guard let name = t["name"] as? String, let file = t["file"] as? String, t["missing"] == nil else { continue }
            let base = (file as NSString).deletingPathExtension
            guard let url = Bundle.main.url(forResource: base, withExtension: "png") ?? Bundle.main.url(forResource: (base as NSString).lastPathComponent, withExtension: "png", subdirectory: "tex") else { continue }
            let opts: [MTKTextureLoader.Option: Any] = [.SRGB: t["srgb"] as? Bool ?? true, .generateMipmaps: true, .allocateMipmaps: true, .textureUsage: MTLTextureUsage.shaderRead.rawValue, .textureStorageMode: MTLStorageMode.private.rawValue]
            if let tex = try? loader.newTexture(URL: url, options: opts) { textures[name] = tex }
        }
    }
    func tex(_ tmapKey: String) -> MTLTexture? {
        guard let tm = json["tmap"] as? [String: String], let n = tm[tmapKey] else { return nil }
        return textures[n]
    }
    private func loadMaterials() {
        for (key, v) in json["materials"] as? [String: Any] ?? [:] {
            guard let m = v as? [String: Any] else { continue }
            var u = MatU()
            let col = (m["color"] as? [NSNumber])?.map { $0.floatValue } ?? [1, 1, 1]
            u.color = SIMD4(col[0], col[1], col[2], (m["opacity"] as? NSNumber)?.floatValue ?? 1)
            let em = (m["emissive"] as? [NSNumber])?.map { $0.floatValue } ?? [0, 0, 0]
            let ei = (m["emissiveIntensity"] as? NSNumber)?.floatValue ?? 1
            u.emissive = SIMD4(em[0], em[1], em[2], ei)
            let ns = (m["normalScale"] as? [NSNumber])?.first?.floatValue ?? 1
            u.p0 = SIMD4((m["roughness"] as? NSNumber)?.floatValue ?? 0.8, (m["metalness"] as? NSNumber)?.floatValue ?? 0, (m["alphaTest"] as? NSNumber)?.floatValue ?? 0, ns)
            let map = (m["map"] as? String).flatMap { textures[$0] }, nmap = (m["normalMap"] as? String).flatMap { textures[$0] }, emap = (m["emissiveMap"] as? String).flatMap { textures[$0] }
            u.p1 = SIMD4(map != nil ? 1 : 0, nmap != nil ? 1 : 0, emap != nil ? 1 : 0, (m["vertexColors"] as? Bool ?? false) ? 1 : 0)
            let name = m["name"] as? String ?? key, ck = m["key"] as? String ?? ""
            var kind = Kind.standard, amp: Float = 0
            switch name {
            case "blossom": kind = .foliage; u.p2 = SIMD4(0, 0.45, 1, 0); amp = 1
            case "leaf": kind = .foliage; u.p2 = SIMD4(0, 0.35, 1, 0); amp = 1
            case "pine": kind = .foliage; u.p2 = SIMD4(0, 0.2, 1, 0); amp = 0.5
            case "ground": kind = .ground
            case "window": kind = .window; u.p2.w = 1
            case "sign": kind = .sign; u.p2.w = 2
            case "lamp": kind = .lamp; u.p2 = SIMD4(1, 0, 0, 3)
            case "decal", "decalY": kind = .decal
            case "decalText": kind = .decalText
            default:
                if ck == "lanternI" || key == "lanternI" { kind = .lantern; u.p2 = SIMD4(1, 0, 0, 4); u.p1.w = 1 }
                else if ei > 0 && (em[0] + em[1] + em[2]) > 0 { kind = .emissiveConst }
            }
            materials[key] = Material(kind: kind, u: u, map: map, nmap: nmap, emap: emap, baseEmissive: ei, foliageAmp: amp,
                                      doubleSided: (m["side"] as? Int ?? 0) == 2, transparent: m["transparent"] as? Bool ?? false,
                                      depthWrite: m["depthWrite"] as? Bool ?? true, polygonOffset: m["polygonOffset"] as? Bool ?? false)
        }
    }
    // ---- typed reads from world.bin
    func floats(_ off: Int, _ count: Int) -> UnsafeBufferPointer<Float> { UnsafeBufferPointer(start: binPtr.advanced(by: off).assumingMemoryBound(to: Float.self), count: count) }
    func uints(_ off: Int, _ count: Int) -> UnsafeBufferPointer<UInt32> { UnsafeBufferPointer(start: binPtr.advanced(by: off).assumingMemoryBound(to: UInt32.self), count: count) }
    func u16(_ off: Int, _ count: Int) -> UnsafeBufferPointer<UInt16> { UnsafeBufferPointer(start: binPtr.advanced(by: off).assumingMemoryBound(to: UInt16.self), count: count) }
    func num(_ key: String) -> Float { (consts[key] as? NSNumber)?.floatValue ?? 0 }
}
