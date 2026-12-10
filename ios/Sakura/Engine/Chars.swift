import Foundation
import Metal
import MetalKit
import simd

/// The manga-style people (chars/ in the repo builds them): meshes per body type, the face atlas and the story cast.
final class CharLib {
    struct Arch {
        let id: String
        let kind: String
        let face: SIMD3<Float>       // eye style, mouth, extra
        let cols: [Int]              // default colours (story characters keep theirs)
        let height: Float
        let head: SIMD3<Float>
        let vc: Int, ic: Int
        let pos: Int, nrm: Int, sp: Int, pv: Int, uv: Int, fl: Int, idx: Int
    }
    let buf: MTLBuffer
    let arch: [Arch]
    let byID: [String: Int]
    let faces: MTLTexture
    private let ptr: UnsafeRawPointer

    init(device: MTLDevice, loader: MTKTextureLoader) throws {
        guard let ju = Bundle.main.url(forResource: "chars", withExtension: "json"), let bu = Bundle.main.url(forResource: "chars", withExtension: "bin"),
              let fu = Bundle.main.url(forResource: "faces", withExtension: "png", subdirectory: "tex") else { throw NSError(domain: "Sakura", code: 11, userInfo: [NSLocalizedDescriptionKey: "character assets missing"]) }
        let J = (try JSONSerialization.jsonObject(with: Data(contentsOf: ju))) as? [String: Any] ?? [:]
        let bd = try Data(contentsOf: bu, options: .alwaysMapped)
        guard let b = bd.withUnsafeBytes({ device.makeBuffer(bytes: $0.baseAddress!, length: bd.count, options: .storageModeShared) }) else { throw NSError(domain: "Sakura", code: 12) }
        buf = b; ptr = UnsafeRawPointer(b.contents())
        var list: [Arch] = []
        for a in J["arch"] as? [[String: Any]] ?? [] {
            func at(_ k: String) -> Int { (a[k] as? [Int])?.first ?? 0 }
            let f = (a["face"] as? [NSNumber])?.map { $0.floatValue } ?? [0, 0, 0]
            let h = (a["head"] as? [NSNumber])?.map { $0.floatValue } ?? [0, 1.5, 0]
            list.append(Arch(id: a["id"] as? String ?? "", kind: a["kind"] as? String ?? "man", face: SIMD3(f[0], f[1], f[2]),
                             cols: (a["cols"] as? [NSNumber])?.map { $0.intValue } ?? [], height: (a["height"] as? NSNumber)?.floatValue ?? 1.6,
                             head: SIMD3(h[0], h[1], h[2]), vc: a["vc"] as? Int ?? 0, ic: a["ic"] as? Int ?? 0,
                             pos: at("pos"), nrm: at("nrm"), sp: at("sp"), pv: at("pv"), uv: at("uv"), fl: at("f"), idx: at("idx")))
        }
        arch = list
        byID = Dictionary(uniqueKeysWithValues: list.enumerated().map { ($0.element.id, $0.offset) })
        faces = try loader.newTexture(URL: fu, options: [.SRGB: true, .generateMipmaps: true, .allocateMipmaps: true,
                                                         .textureUsage: MTLTextureUsage.shaderRead.rawValue, .textureStorageMode: MTLStorageMode.private.rawValue])
    }
    /// Positions and indices of a body in its rest pose (for the ray-tracing proxy).
    func restPose(_ a: Int) -> ([Float], [UInt32]) {
        let A = arch[a]
        let P = Array(UnsafeBufferPointer(start: (ptr + A.pos).assumingMemoryBound(to: Float.self), count: A.vc * 3))
        let I = Array(UnsafeBufferPointer(start: (ptr + A.idx).assumingMemoryBound(to: UInt32.self), count: A.ic))
        return (P, I)
    }
    /// The body types a townsperson of a kind can have.
    func variants(_ kind: String) -> [Int] {
        let ids: [String]
        switch kind {
        case "man": ids = ["man_a", "man_b", "man_suit"]
        case "woman": ids = ["woman_long", "woman_bob"]
        case "woman2": ids = ["woman_pony", "woman_bob"]
        case "schoolgirl": ids = ["schoolgirl_a", "schoolgirl_b"]
        case "schoolboy": ids = ["schoolboy"]
        case "kid": ids = ["kid_boy", "kid_girl"]
        case "elder": ids = ["elder_m", "elder_f"]
        case "miko": ids = ["miko"]
        case "clerk": ids = ["clerk"]
        default: ids = ["man_a"]
        }
        return ids.compactMap { byID[$0] }
    }
}
