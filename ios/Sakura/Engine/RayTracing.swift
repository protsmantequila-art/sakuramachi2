import Metal
import simd

/// Hardware ray tracing scene. Static town: one opaque BLAS (buildings, terrain, props, merged in world space), one
/// non-opaque BLAS for the leaf/blossom cards (alpha-tested in the shader) and instanced BLAS for repeated models
/// (forest trees, rail sleepers, parked bikes). Moving things (people, cars, bikes, the train, crossing arms) get their
/// own BLAS and are re-instanced every frame, so they cast ray-traced shadows too.
final class RTScene {
    static let maskStatic: UInt32 = 0x01, maskFoliage: UInt32 = 0x02, maskPeople: UInt32 = 0x04, maskVehicle: UInt32 = 0x08
    private(set) var blas: [MTLAccelerationStructure] = []
    private var staticDescs: [MTLAccelerationStructureInstanceDescriptor] = []
    private(set) var foliageIdx: MTLBuffer?
    private(set) var foliageUV: MTLBuffer?
    private(set) var foliageTex: MTLBuffer?
    private(set) var foliageTextures: [MTLTexture] = []
    var personBLAS: [Int] = []
    var carBLAS: [String: Int] = [:]
    var bikeBLAS = -1, trainBLAS = -1, armBLAS: [Int] = []
    private var tlas: [MTLAccelerationStructure] = []
    private var instBufs: [MTLBuffer] = []
    private var scratch: MTLBuffer?
    private var keep: [MTLBuffer] = []
    let maxDynamic = 900
    private let device: MTLDevice

    var charBLAS: [Int] = []
    init?(device: MTLDevice, queue: MTLCommandQueue, world: World, chars: CharLib?, frames: Int) {
        guard device.supportsRaytracing else { return nil }
        self.device = device
        let folOrder = ["leaf", "blossom", "pine"]
        // ---- count, then fill shared buffers directly (millions of vertices)
        var nV = 0, nI = 0, fV = 0, fI = 0
        var instanced: [World.Mesh] = []
        for m in world.meshes where !m.lines {
            guard let mat = world.materials[m.mat], m.attrs["position"] != nil, m.indexCount > 0 else { continue }
            if mat.kind == .decal || mat.kind == .decalText || mat.kind == .lantern { continue }
            if m.instCount > 0 { instanced.append(m); continue }
            if mat.kind == .foliage { fV += m.vc; fI += m.indexCount } else { nV += m.vc; nI += m.indexCount }
        }
        guard let vbO = device.makeBuffer(length: max(16, nV * 12), options: .storageModeShared),
              let ibO = device.makeBuffer(length: max(16, nI * 4), options: .storageModeShared),
              let vbF = device.makeBuffer(length: max(16, fV * 12), options: .storageModeShared),
              let ibF = device.makeBuffer(length: max(16, fI * 4), options: .storageModeShared),
              let uvF = device.makeBuffer(length: max(16, fV * 8), options: .storageModeShared),
              let txF = device.makeBuffer(length: max(16, fI / 3), options: .storageModeShared) else { return nil }
        let pO = vbO.contents().assumingMemoryBound(to: Float.self), iO = ibO.contents().assumingMemoryBound(to: UInt32.self)
        let pF = vbF.contents().assumingMemoryBound(to: Float.self), iF = ibF.contents().assumingMemoryBound(to: UInt32.self)
        let uF = uvF.contents().assumingMemoryBound(to: Float.self), tF = txF.contents().assumingMemoryBound(to: UInt8.self)
        var oV = 0, oI = 0, oFV = 0, oFI = 0
        for m in world.meshes where !m.lines {
            guard let mat = world.materials[m.mat], let pa = m.attrs["position"], m.indexCount > 0, m.instCount == 0 else { continue }
            if mat.kind == .decal || mat.kind == .decalText || mat.kind == .lantern { continue }
            let P = world.floats(pa.off, m.vc * 3), I = world.uints(m.indexOff, m.indexCount), M = m.matrix
            if mat.kind == .foliage {
                let base = UInt32(oFV), tid = UInt8(folOrder.firstIndex(of: m.mat) ?? 0)
                for v in 0..<m.vc { let p = M * SIMD4(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], 1); pF[(oFV + v) * 3] = p.x; pF[(oFV + v) * 3 + 1] = p.y; pF[(oFV + v) * 3 + 2] = p.z }
                if let ua = m.attrs["uv"] { let U = world.floats(ua.off, m.vc * 2); for k in 0..<(m.vc * 2) { uF[oFV * 2 + k] = U[k] } }
                for k in 0..<m.indexCount { iF[oFI + k] = base + I[k] }
                for k in 0..<(m.indexCount / 3) { tF[oFI / 3 + k] = tid }
                oFV += m.vc; oFI += m.indexCount
            } else {
                let base = UInt32(oV)
                for v in 0..<m.vc { let p = M * SIMD4(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], 1); pO[(oV + v) * 3] = p.x; pO[(oV + v) * 3 + 1] = p.y; pO[(oV + v) * 3 + 2] = p.z }
                for k in 0..<m.indexCount { iO[oI + k] = base + I[k] }
                oV += m.vc; oI += m.indexCount
            }
        }
        foliageTextures = folOrder.compactMap { world.materials[$0]?.map }
        guard let cb = queue.makeCommandBuffer(), let enc = cb.makeAccelerationStructureCommandEncoder() else { return nil }
        var scratchList: [MTLBuffer] = []
        func build(_ vb: MTLBuffer, _ ib: MTLBuffer, _ tris: Int, opaque: Bool) -> Int {
            guard tris > 0 else { return -1 }
            let g = MTLAccelerationStructureTriangleGeometryDescriptor()
            g.vertexBuffer = vb; g.vertexStride = 12; g.vertexFormat = .float3
            g.indexBuffer = ib; g.indexType = .uint32; g.triangleCount = tris; g.opaque = opaque
            let d = MTLPrimitiveAccelerationStructureDescriptor(); d.geometryDescriptors = [g]
            let sz = device.accelerationStructureSizes(descriptor: d)
            guard let a = device.makeAccelerationStructure(size: sz.accelerationStructureSize),
                  let sc = device.makeBuffer(length: max(16, sz.buildScratchBufferSize), options: .storageModePrivate) else { return -1 }
            enc.build(accelerationStructure: a, descriptor: d, scratchBuffer: sc, scratchBufferOffset: 0)
            scratchList.append(sc); keep.append(vb); keep.append(ib)
            blas.append(a); return blas.count - 1
        }
        func buildArrays(_ P: [Float], _ I: [UInt32]) -> Int {
            guard !I.isEmpty, let vb = device.makeBuffer(bytes: P, length: P.count * 4, options: .storageModeShared),
                  let ib = device.makeBuffer(bytes: I, length: I.count * 4, options: .storageModeShared) else { return -1 }
            return build(vb, ib, I.count / 3, opaque: true)
        }
        func addStatic(_ idx: Int, _ m: float4x4, _ mask: UInt32, opaque: Bool) {
            guard idx >= 0 else { return }
            var d = MTLAccelerationStructureInstanceDescriptor()
            d.transformationMatrix = RTScene.packed(m); d.options = opaque ? .opaque : []; d.mask = mask
            d.intersectionFunctionTableOffset = 0; d.accelerationStructureIndex = UInt32(idx)
            staticDescs.append(d)
        }
        addStatic(build(vbO, ibO, oI / 3, opaque: true), matrix_identity_float4x4, RTScene.maskStatic, opaque: true)
        let fol = build(vbF, ibF, oFI / 3, opaque: false)
        if fol >= 0 { addStatic(fol, matrix_identity_float4x4, RTScene.maskFoliage, opaque: false); foliageIdx = ibF; foliageUV = uvF; foliageTex = txF }
        for m in instanced {
            guard let pa = m.attrs["position"] else { continue }
            let idx = buildArrays(Array(world.floats(pa.off, m.vc * 3)), Array(world.uints(m.indexOff, m.indexCount)))
            let M = world.floats(m.instOff, m.instCount * 16)
            for k in 0..<m.instCount { addStatic(idx, m.matrix * float4x4(threeElements: Array(M[(k * 16)..<(k * 16 + 16)])), RTScene.maskStatic, opaque: true) }
        }
        // ---- moving things
        func geoArrays(_ g: [String: Any]?, _ T: float4x4, into P: inout [Float], _ I: inout [UInt32]) {
            guard let g = g, let mesh = world.geometry(g), let pa = mesh.attrs["position"], mesh.indexCount > 0 else { return }
            let base = UInt32(P.count / 3), src = world.floats(pa.off, mesh.vc * 3)
            P.reserveCapacity(P.count + mesh.vc * 3)
            for v in 0..<mesh.vc { let p = T * SIMD4(src[v * 3], src[v * 3 + 1], src[v * 3 + 2], 1); P.append(p.x); P.append(p.y); P.append(p.z) }
            for i in world.uints(mesh.indexOff, mesh.indexCount) { I.append(base + i) }
        }
        let ident = matrix_identity_float4x4
        let peopleJ = world.json["people"] as? [String: Any] ?? [:]
        for k in People.kinds { var P: [Float] = [], I: [UInt32] = []; geoArrays(peopleJ[k] as? [String: Any], ident, into: &P, &I); personBLAS.append(buildArrays(P, I)) }
        if let lib = chars { for a in 0..<lib.arch.count { let (P, I) = lib.restPose(a); charBLAS.append(buildArrays(P, I)) } }
        for (k, v) in world.json["cars"] as? [String: Any] ?? [:] {
            guard let c = v as? [String: Any] else { continue }
            let wr = (c["wr"] as? NSNumber)?.floatValue ?? 0.3, wb = (c["wb"] as? NSNumber)?.floatValue ?? 2.5
            var P: [Float] = [], I: [UInt32] = []
            for part in ["body", "glass", "head", "tail"] { geoArrays(c[part] as? [String: Any], ident, into: &P, &I) }
            geoArrays(c["axF"] as? [String: Any], float4x4.translation(SIMD3(0, wr, wb / 2)), into: &P, &I)
            geoArrays(c["axR"] as? [String: Any], float4x4.translation(SIMD3(0, wr, -wb / 2)), into: &P, &I)
            carBLAS[k] = buildArrays(P, I)
        }
        do { var P: [Float] = [], I: [UInt32] = []; geoArrays(world.json["bike"] as? [String: Any], ident, into: &P, &I); bikeBLAS = buildArrays(P, I) }
        if let tr = world.json["train"] as? [String: Any] {
            var P: [Float] = [], I: [UInt32] = []
            for part in tr["parts"] as? [[String: Any]] ?? [] {
                let mm = (part["matrix"] as? [NSNumber])?.map { $0.floatValue } ?? []
                geoArrays(part["geo"] as? [String: Any], mm.count == 16 ? float4x4(threeElements: mm) : ident, into: &P, &I)
            }
            trainBLAS = buildArrays(P, I)
        }
        for arm in world.json["xingArms"] as? [[String: Any]] ?? [] {
            var P: [Float] = [], I: [UInt32] = []
            for part in arm["parts"] as? [[String: Any]] ?? [] {
                let mm = (part["matrix"] as? [NSNumber])?.map { $0.floatValue } ?? []
                geoArrays(part["geo"] as? [String: Any], mm.count == 16 ? float4x4(threeElements: mm) : ident, into: &P, &I)
            }
            armBLAS.append(buildArrays(P, I))
        }
        enc.endEncoding(); cb.commit(); cb.waitUntilCompleted()
        scratchList.removeAll(); keep.removeAll()
        // ---- per-frame TLAS storage
        let maxN = staticDescs.count + maxDynamic
        let stride = MemoryLayout<MTLAccelerationStructureInstanceDescriptor>.stride
        for _ in 0..<frames {
            guard let ib = device.makeBuffer(length: stride * maxN, options: .storageModeShared) else { return nil }
            let td = MTLInstanceAccelerationStructureDescriptor()
            td.instancedAccelerationStructures = blas; td.instanceCount = maxN; td.instanceDescriptorType = .default; td.instanceDescriptorBuffer = ib
            let sz = device.accelerationStructureSizes(descriptor: td)
            guard let t = device.makeAccelerationStructure(size: sz.accelerationStructureSize) else { return nil }
            if scratch == nil || scratch!.length < sz.buildScratchBufferSize { scratch = device.makeBuffer(length: max(16, sz.buildScratchBufferSize), options: .storageModePrivate) }
            tlas.append(t); instBufs.append(ib)
            staticDescs.withUnsafeBytes { src in if let b = src.baseAddress { ib.contents().copyMemory(from: b, byteCount: src.count) } }
        }
    }

    static func packed(_ m: float4x4) -> MTLPackedFloat4x3 {
        func c(_ v: SIMD4<Float>) -> MTLPackedFloat3 { MTLPackedFloat3Make(v.x, v.y, v.z) }
        return MTLPackedFloat4x3(columns: (c(m.columns.0), c(m.columns.1), c(m.columns.2), c(m.columns.3)))
    }
    /// Re-instance the moving things and rebuild this frame's TLAS. Returns the structure to bind.
    func update(frame f: Int, cmd: MTLCommandBuffer, dynamic: [(blas: Int, m: float4x4, mask: UInt32)]) -> MTLAccelerationStructure? {
        guard f < tlas.count, let scratch = scratch else { return nil }
        let ib = instBufs[f]
        let ptr = ib.contents().assumingMemoryBound(to: MTLAccelerationStructureInstanceDescriptor.self)
        var n = staticDescs.count
        for d in dynamic where d.blas >= 0 && n < staticDescs.count + maxDynamic {
            var x = MTLAccelerationStructureInstanceDescriptor()
            x.transformationMatrix = RTScene.packed(d.m); x.options = .opaque; x.mask = d.mask
            x.intersectionFunctionTableOffset = 0; x.accelerationStructureIndex = UInt32(d.blas)
            ptr[n] = x; n += 1
        }
        let td = MTLInstanceAccelerationStructureDescriptor()
        td.instancedAccelerationStructures = blas; td.instanceCount = n; td.instanceDescriptorBuffer = ib; td.instanceDescriptorType = .default
        guard let enc = cmd.makeAccelerationStructureCommandEncoder() else { return nil }
        enc.build(accelerationStructure: tlas[f], descriptor: td, scratchBuffer: scratch, scratchBufferOffset: 0)
        enc.endEncoding()
        return tlas[f]
    }
}
