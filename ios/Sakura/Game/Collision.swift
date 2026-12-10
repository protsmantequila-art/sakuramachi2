import Foundation
import simd

/// Baked collision: terrain heights (1 m grid), walkable surfaces (bridges, stairs, platforms) and blockers.
final class Collision {
    struct Box { var t: Int; var x0, x1, z0, z1, y0, y1: Float; var cx, cz, r: Float }
    struct Surf { var x0, x1, z0, z1: Float; var nx, nz: Int; var h: [Float] }
    private var boxes: [Box] = []
    private var surfs: [Surf] = []
    private var grid: [Int: [Int32]] = [:]
    private let cell: Float = 8
    private var tx0: Float = 0, tz0: Float = 0, tnx = 0, tnz = 0, tscale: Float = 0.02, toff: Float = -100, tstep: Float = 1
    private var terrain: [UInt16] = []

    init(world: World) {
        let J = world.json
        for c in J["coll"] as? [[NSNumber]] ?? [] {
            let v = c.map { $0.floatValue }
            if v[0] == 0 { boxes.append(Box(t: 0, x0: v[1], x1: v[2], z0: v[3], z1: v[4], y0: v[5], y1: v[6], cx: 0, cz: 0, r: 0)) }
            else { boxes.append(Box(t: 1, x0: v[1] - v[3], x1: v[1] + v[3], z0: v[2] - v[3], z1: v[2] + v[3], y0: v[4], y1: v[5], cx: v[1], cz: v[2], r: v[3])) }
        }
        for (i, b) in boxes.enumerated() where b.x1 - b.x0 < 3000 {
            for gx in Int(floorf(b.x0 / cell))...Int(floorf(b.x1 / cell)) { for gz in Int(floorf(b.z0 / cell))...Int(floorf(b.z1 / cell)) { grid[gx * 4096 + gz, default: []].append(Int32(i)) } }
        }
        for s in J["surf"] as? [[String: Any]] ?? [] {
            let at = s["at"] as? [Int] ?? [0, 0], nx = s["nx"] as? Int ?? 2, nz = s["nz"] as? Int ?? 2
            surfs.append(Surf(x0: (s["x0"] as? NSNumber)?.floatValue ?? 0, x1: (s["x1"] as? NSNumber)?.floatValue ?? 0, z0: (s["z0"] as? NSNumber)?.floatValue ?? 0, z1: (s["z1"] as? NSNumber)?.floatValue ?? 0, nx: nx, nz: nz, h: Array(world.floats(at[0], nx * nz))))
        }
        if let t = J["terrain"] as? [String: Any], let at = t["at"] as? [Int] {
            tx0 = (t["x0"] as? NSNumber)?.floatValue ?? 0; tz0 = (t["z0"] as? NSNumber)?.floatValue ?? 0
            tnx = t["nx"] as? Int ?? 0; tnz = t["nz"] as? Int ?? 0
            tscale = (t["scale"] as? NSNumber)?.floatValue ?? 0.02; toff = (t["offset"] as? NSNumber)?.floatValue ?? -100
            tstep = max(0.01, (t["step"] as? NSNumber)?.floatValue ?? 1)
            terrain = Array(world.u16(at[0], tnx * tnz))
        }
    }
    /// Terrain height (bilinear on the baked 1 m grid).
    func H(_ x: Float, _ z: Float) -> Float {
        guard tnx > 1 else { return 4 }
        let fx = clampf((x - tx0) / tstep, 0, Float(tnx - 1) - 0.001), fz = clampf((z - tz0) / tstep, 0, Float(tnz - 1) - 0.001)
        let ix = Int(fx), iz = Int(fz), ux = fx - Float(ix), uz = fz - Float(iz)
        func h(_ i: Int, _ j: Int) -> Float { Float(terrain[j * tnx + i]) * tscale + toff }
        return lerpf(lerpf(h(ix, iz), h(ix + 1, iz), ux), lerpf(h(ix, iz + 1), h(ix + 1, iz + 1), ux), uz)
    }
    private func surfH(_ s: Surf, _ x: Float, _ z: Float) -> Float {
        let fx = clampf((x - s.x0) / max(1e-4, s.x1 - s.x0), 0, 1) * Float(s.nx - 1), fz = clampf((z - s.z0) / max(1e-4, s.z1 - s.z0), 0, 1) * Float(s.nz - 1)
        let ix = min(s.nx - 2, Int(fx)), iz = min(s.nz - 2, Int(fz)), ux = fx - Float(ix), uz = fz - Float(iz)
        func h(_ i: Int, _ j: Int) -> Float { s.h[j * s.nx + i] }
        return lerpf(lerpf(h(ix, iz), h(ix + 1, iz), ux), lerpf(h(ix, iz + 1), h(ix + 1, iz + 1), ux), uz)
    }
    func groundAt(_ x: Float, _ z: Float, _ y: Float) -> Float {
        var g = H(x, z)
        for s in surfs where x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 { let h = surfH(s, x, z); if h > g && h < y + 1.3 { g = h } }
        return g
    }
    func onSurface(_ x: Float, _ z: Float) -> Bool { surfs.contains { x >= $0.x0 && x <= $0.x1 && z >= $0.z0 && z <= $0.z1 } }
    func resolve(_ x0: Float, _ z0: Float, _ y: Float, _ r: Float) -> (Float, Float) {
        var x = x0, z = z0
        for _ in 0..<3 {
            var seen = Set<Int32>()
            for gx in Int(floorf((x - r) / cell))...Int(floorf((x + r) / cell)) {
                for gz in Int(floorf((z - r) / cell))...Int(floorf((z + r) / cell)) {
                    guard let a = grid[gx * 4096 + gz] else { continue }
                    for i in a where !seen.contains(i) {
                        seen.insert(i)
                        let c = boxes[Int(i)]
                        if c.y1 < y + 0.4 || c.y0 > y + 1.7 { continue }
                        if c.t == 0 {
                            let cx = clampf(x, c.x0, c.x1), cz = clampf(z, c.z0, c.z1), dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz
                            if d2 >= r * r { continue }
                            if d2 > 1e-10 { let d = sqrtf(d2), k = (r - d) / d; x += dx * k; z += dz * k }
                            else { let l = x - c.x0, rr = c.x1 - x, b = z - c.z0, t = c.z1 - z, m = min(l, rr, b, t); if m == l { x = c.x0 - r } else if m == rr { x = c.x1 + r } else if m == b { z = c.z0 - r } else { z = c.z1 + r } }
                        } else {
                            let dx = x - c.cx, dz = z - c.cz, d2 = dx * dx + dz * dz, R = r + c.r
                            if d2 >= R * R { continue }
                            let d = max(sqrtf(d2), 1e-4); x = c.cx + dx / d * R; z = c.cz + dz / d * R
                        }
                    }
                }
            }
        }
        return (x, z)
    }
}
