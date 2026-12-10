import Foundation
import simd

/// First-person walker: port of playerUpdate (left-hand stick, slopes, surfaces, water, jumping, head bob).
final class Player {
    var pos = SIMD3<Float>(66.4, 4, 4)
    var vel = SIMD3<Float>(repeating: 0)
    var yaw: Float = 0.12
    var pitch: Float = 0.02
    var onGround = true
    var bob: Float = 0
    var bobAmt: Float = 0
    var step = 0
    let r: Float = 0.32
    let eye: Float = 1.62
    var sitting: (eye: SIMD3<Float>, yaw: Float)?
    var jumpQ = false
    var running = false
    var onStep: ((String, Bool) -> Void)?

    var eyePos: SIMD3<Float> {
        if let s = sitting { return s.eye }
        let by = abs(sinf(bob)) * 0.055 * bobAmt * (running ? 1.4 : 1), bx = cosf(bob) * 0.025 * bobAmt
        return SIMD3(pos.x + cosf(yaw) * bx, pos.y + eye + by, pos.z - sinf(yaw) * bx)
    }
    var forward: SIMD3<Float> { SIMD3(-sinf(yaw) * cosf(pitch), sinf(pitch), -cosf(yaw) * cosf(pitch)) }
    var roll: Float { sitting != nil ? 0 : sinf(bob) * 0.004 * bobAmt }

    /// mx/mz: stick (x right, z forward), each in -1…1
    func update(dt: Float, mx: Float, mz: Float, run: Bool, coll: Collision, push: (Float, Float, Float) -> (Float, Float)) {
        if sitting != nil { return }
        var fx = mx, fz = mz
        let len = hypotf(fx, fz); if len > 1 { fx /= len; fz /= len }
        running = run
        let speed: Float = run ? 7.8 : 4.3, sy = sinf(yaw), cy = cosf(yaw)
        let wx = (-sy * fz + cy * fx) * speed, wz = (-cy * fz - sy * fx) * speed
        let k = onGround ? 1 - expf(-dt * 15) : 1 - expf(-dt * 1.5)
        vel.x += (wx - vel.x) * k; vel.z += (wz - vel.z) * k
        vel.y -= 22 * dt
        if jumpQ && onGround { vel.y = 6; onGround = false; onStep?("jump", false) }
        jumpQ = false
        let ox = pos.x, oz = pos.z, oy = pos.y
        var (nx, nz) = coll.resolve(ox + vel.x * dt, oz + vel.z * dt, oy, r)
        func blocked(_ x: Float, _ z: Float) -> Bool {
            let g = coll.groundAt(x, z, oy), g0 = coll.groundAt(ox, oz, oy)
            if g - oy > 0.55 { return true }
            if coll.H(x, z) < -0.75 && !coll.onSurface(x, z) { return true }
            if !coll.onSurface(x, z) && g - g0 > 0.02 { let hx = coll.H(x + 0.5, z) - coll.H(x - 0.5, z), hz = coll.H(x, z + 0.5) - coll.H(x, z - 0.5); if hypotf(hx, hz) > 1.25 { return true } }
            if oy < 250 && (abs(x) > 700 || z < -600 || z > 300) { return true }   // (rooms are baked far away, 300 m up)
            return false
        }
        if blocked(nx, nz) { if !blocked(nx, oz) { nz = oz } else if !blocked(ox, nz) { nx = ox } else { nx = ox; nz = oz } }
        (nx, nz) = push(nx, nz, oy)
        pos.x = nx; pos.z = nz
        pos.y += vel.y * dt
        let g = coll.groundAt(pos.x, pos.z, pos.y)
        if pos.y <= g { if !onGround && vel.y < -6 { onStep?("land", false) }; pos.y = g; vel.y = 0; onGround = true }
        else if onGround && pos.y - g < 0.62 && vel.y <= 0 { pos.y = g; vel.y = 0 }
        else { onGround = false }
        let hs = hypotf(vel.x, vel.z)
        bobAmt += ((onGround && hs > 0.5 ? 1 : 0) - bobAmt) * (1 - expf(-dt * 8))
        bob += dt * hs * 1.75
        let st = Int(floorf(bob / .pi))
        if onGround && hs > 0.5 && st != step { step = st; onStep?("step", run) }
    }
}
