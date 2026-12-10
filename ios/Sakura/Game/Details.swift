import Foundation
import simd

/// Wind, kites and gulls, sparrows that scatter, carp streamers (ports of updateWind / updateBirds / updateKoinobori).
final class Wind {
    var a: Float = 0.7, s: Float = 0.5, gust: Float = 0
    var rng = Rng(99)
    private(set) var value = SIMD4<Float>(0.76, 0.64, 0.5, 0)
    func update(dt: Float, t: Float) {
        a = 0.7 + 0.5 * sinf(t * 0.013) + 0.2 * sinf(t * 0.051)
        let base = 0.28 + 0.22 * (sinf(t * 0.09) * 0.5 + 0.5) + 0.1 * sinf(t * 0.37)
        if gust <= 0 && rng.chance(dt * 0.06) { gust = rng.range(3, 6) }
        var g: Float = 0
        if gust > 0 { gust -= dt; g = sinf(min(1, gust / 4) * .pi) * 0.55 }
        s += (base + g - s) * (1 - expf(-dt * 1.5))
        value = SIMD4(cosf(a), sinf(a), s, g)
    }
}

struct BirdGPU { var model: float4x4; var col: SIMD4<Float> }
struct KoiGPU { var model: float4x4; var col: SIMD4<Float> }

final class Birds {
    struct Flyer { var kite: Bool; var cx, cz, r, h, a, w, ph: Float; var scale: Float; var col: SIMD3<Float>; var callT: Float; var flapT: Float = 0; var flapping: Float = 0; var pos = SIMD3<Float>(0, 0, 0) }
    struct Sparrow { var hx, hz, x, z, y, vy, yaw, hopT: Float; var state = 0; var t: Float = 0; var ph: Float; var vx: Float = 0, vz: Float = 0; var gy: Float; var col: SIMD3<Float> }
    var flyers: [Flyer] = []
    var sparrows: [Sparrow] = []
    var rng = Rng(31337)
    var onSfx: ((String, SIMD3<Float>) -> Void)?
    init(spots: [SIMD2<Float>], coll: Collision, townY: Float) {
        for _ in 0..<4 { flyers.append(Flyer(kite: true, cx: rng.range(-200, 200), cz: rng.range(-40, 160), r: rng.range(35, 70), h: rng.range(55, 95), a: rng.range(0, TAU), w: rng.range(0.12, 0.2) * (rng.chance(0.5) ? 1 : -1), ph: 0, scale: 2.1, col: Traffic.lin(0x5a4636), callT: rng.range(10, 40))) }
        for _ in 0..<5 { flyers.append(Flyer(kite: false, cx: rng.range(-250, 250), cz: rng.range(115, 175), r: rng.range(15, 40), h: rng.range(10, 28), a: rng.range(0, TAU), w: rng.range(0.3, 0.5) * (rng.chance(0.5) ? 1 : -1), ph: 0, scale: 1.25, col: Traffic.lin(0xf4f4f2), callT: rng.range(8, 30))) }
        for s in spots {
            let gy = coll.groundAt(s.x, s.y, 999)
            for _ in 0..<6 {
                sparrows.append(Sparrow(hx: s.x, hz: s.y, x: s.x + rng.range(-1.5, 1.5), z: s.y + rng.range(-1.5, 1.5), y: 0, vy: 0, yaw: rng.range(0, TAU), hopT: rng.range(0, 1.5), ph: rng.range(0, TAU), gy: gy, col: Traffic.lin(rng.pick([0x7a5a3c, 0x6e5238, 0x86664a]))))
            }
        }
    }
    var count: Int { flyers.count + sparrows.count }
    func update(dt: Float, t: Float, player: SIMD3<Float>, cam: SIMD3<Float>, playing: Bool, elev: Float, townY: Float,
                inst: UnsafeMutablePointer<BirdGPU>, flap: UnsafeMutablePointer<SIMD2<Float>>) -> Int {
        var n = 0
        for i in flyers.indices {
            var b = flyers[i]
            b.a += b.w * dt * (b.kite ? 0.6 : 1); b.cx += sinf(t * 0.01 + b.r) * dt * 0.8
            let x = b.cx + cosf(b.a) * b.r, z = b.cz + sinf(b.a) * b.r, y = townY + b.h + sinf(t * 0.3 + b.r) * 3
            b.flapT -= dt
            if b.flapT < 0 { b.flapT = b.kite ? rng.range(4, 12) : rng.range(1, 4); b.flapping = b.kite ? rng.range(0.6, 1.4) : rng.range(0.8, 2) }
            if b.flapping > 0 { b.flapping -= dt }
            b.ph += dt * (b.kite ? 6 : 9)
            let amp: Float = b.flapping > 0 ? 0.75 : 0
            let sg: Float = b.w >= 0 ? 1 : -1, vx = -sinf(b.a) * sg, vz = cosf(b.a) * sg
            let m = float4x4.translation(SIMD3(x, y, z)) * float4x4.rotationY(atan2f(vx, vz)) * float4x4.rotationX(0.05) * float4x4.rotationZ(-sg * 0.25) * float4x4.scale(b.scale)
            inst[n] = BirdGPU(model: m, col: SIMD4(b.col, 0)); flap[n] = SIMD2(b.ph, amp); n += 1
            b.pos = SIMD3(x, y, z)
            b.callT -= dt
            if b.callT < 0 { b.callT = b.kite ? rng.range(18, 50) : rng.range(10, 30); if hypotf(x - cam.x, z - cam.z) < 220 && elev > 0 { onSfx?(b.kite ? "tonbi" : "gull", b.pos) } }
            flyers[i] = b
        }
        for i in sparrows.indices {
            var s = sparrows[i]
            let d = hypotf(player.x - s.x, player.z - s.z)
            if s.state == 0 {
                if playing && d < 3.6 {
                    s.state = 1; s.t = 0
                    let a = atan2f(s.x - player.x, s.z - player.z) + rng.range(-0.6, 0.6)
                    s.vx = sinf(a) * rng.range(3.5, 5); s.vz = cosf(a) * rng.range(3.5, 5); s.vy = rng.range(2.5, 4)
                    if rng.chance(0.3) { onSfx?("flutter", SIMD3(s.x, s.gy, s.z)) }
                } else {
                    s.hopT -= dt
                    if s.hopT < 0 {
                        s.hopT = rng.range(0.4, 1.6); s.yaw += rng.range(-1.2, 1.2); s.vy = 1.1
                        let k: Float = hypotf(s.x - s.hx, s.z - s.hz) > 2 ? -0.4 : 0.18
                        s.x += sinf(s.yaw) * k + (s.hx - s.x) * (k < 0 ? 0.25 : 0); s.z += cosf(s.yaw) * k + (s.hz - s.z) * (k < 0 ? 0.25 : 0)
                    }
                    s.y = max(0, s.y + s.vy * dt); s.vy -= 9 * dt
                }
            } else if s.state == 1 {
                s.t += dt; s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt; s.vy = max(0.5, s.vy - dt * 0.8)
                s.yaw = atan2f(s.vx, s.vz); s.ph += dt * 40
                if s.t > 3.5 { s.state = 2; s.t = rng.range(25, 50) }
            } else {
                s.t -= dt
                if s.t < 0 && d > 18 { s.state = 0; s.x = s.hx + rng.range(-1.5, 1.5); s.z = s.hz + rng.range(-1.5, 1.5); s.y = 0 }
            }
            sparrows[i] = s
            let vis = s.state != 2 && elev > -3 && abs(s.x - cam.x) + abs(s.z - cam.z) < 120
            if !vis { continue }
            let m = float4x4.translation(SIMD3(s.x, s.gy + s.y + 0.04, s.z)) * float4x4.rotationY(s.yaw) * float4x4.rotationX(s.state == 1 ? -0.3 : 0.12) * float4x4.scale(0.17)
            inst[n] = BirdGPU(model: m, col: SIMD4(s.col, 0)); flap[n] = SIMD2(s.ph, s.state == 1 ? 1 : 0); n += 1
        }
        return n
    }
}

final class Koinobori {
    struct Koi { var x, y, z, size: Float; var col: SIMD3<Float>; var ph: Float; var yawJ: Float }
    var list: [Koi] = []
    var yaw: Float?
    init(json: [String: Any]) {
        for k in json["list"] as? [[String: Any]] ?? [] {
            func f(_ n: String) -> Float { (k[n] as? NSNumber)?.floatValue ?? 0 }
            list.append(Koi(x: f("x"), y: f("y"), z: f("z"), size: f("size"), col: Traffic.lin(UInt32((k["col"] as? NSNumber)?.intValue ?? 0xffffff)), ph: f("ph"), yawJ: f("yawJ")))
        }
    }
    func update(dt: Float, t: Float, wind: SIMD4<Float>, out: UnsafeMutablePointer<KoiGPU>) -> Int {
        let target = atan2f(-wind.x, -wind.y)
        if let y = yaw { yaw = y + wrapAngle(target - y) * (1 - expf(-dt * 0.8)) } else { yaw = target }
        for (i, k) in list.enumerated() {
            let m = float4x4.translation(SIMD3(k.x, k.y, k.z)) * float4x4.rotationY(yaw! + k.yawJ + sinf(t * 0.7 + k.ph) * 0.08) * float4x4.scale(k.size / 2)
            out[i] = KoiGPU(model: m, col: SIMD4(k.col, k.ph))
        }
        return list.count
    }
}
