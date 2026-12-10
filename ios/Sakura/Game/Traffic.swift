import Foundation
import simd

/// Kei cars, a taxi, a little truck and the community bus on left-hand lanes (port of 12c_traffic.js).
final class Car {
    let type: String
    let R: Route
    let L: Float, W: Float, wr: Float, wb: Float
    let color: SIMD3<Float>
    var s: Float, v: Float = 0, vmax: Float
    var stopI = 0, waitT: Float = 0
    var x: Float = 0, y: Float = 0, z: Float = 0, yaw: Float = 0, pitch: Float = 0, dx: Float = 0, dz: Float = 1
    var honkT: Float = 0, blockT: Float = 0, wheel: Float = 0, passT: Float = 0
    var braking = false, done = false, visible = true
    init(type: String, R: Route, s: Float, spec: (L: Float, W: Float, wr: Float, wb: Float), color: SIMD3<Float>, vmax: Float) {
        self.type = type; self.R = R; self.s = s; self.color = color; self.vmax = vmax
        L = spec.L; W = spec.W; wr = spec.wr; wb = spec.wb
        while stopI < R.stops.count && R.stops[stopI].s < s + 1 { stopI += 1 }
    }
    var model: float4x4 { float4x4.translation(SIMD3(x, y, z)) * float4x4.rotationY(yaw) * float4x4.rotationX(pitch) }
}

final class Traffic {
    static let palette: [String: [UInt32]] = [
        "kei": [0xf4f4f2, 0xf2d7dc, 0xcfe6dc, 0xe8dcc4, 0xb9bec4, 0x26282c, 0x9cc3e0, 0xf3e3a4, 0xd9e3ea],
        "hatch": [0xc93a3a, 0xf4f4f2, 0x3a5a8a, 0xb9bec4, 0x2a2c30, 0x7a8f6a, 0xe5a64a],
        "taxi": [0x222428, 0xf2c94c, 0x2f6a4f], "truck": [0xf4f4f2, 0xe9e9e4], "bus": [0x8fc6e8, 0xf1a7b8]]
    var cars: [Car] = []
    var routes: [String: Route] = [:]
    var specs: [String: (L: Float, W: Float, wr: Float, wb: Float)] = [:]
    var rng = Rng(777)
    var next: [String: Float] = ["east": 8, "west": 14, "loopW": 20, "loopE": 30, "bus": 90]
    var onSfx: ((String, SIMD3<Float>, Float) -> Void)?

    static func lin(_ hex: UInt32) -> SIMD3<Float> {
        func c(_ v: UInt32) -> Float { let s = Float(v) / 255; return s <= 0.04045 ? s / 12.92 : powf((s + 0.055) / 1.055, 2.4) }
        return SIMD3(c((hex >> 16) & 255), c((hex >> 8) & 255), c(hex & 255))
    }
    init(world: World, allRoutes: [String: Route]) {
        for k in ["east", "west", "loopW", "loopE", "bus"] { if let r = allRoutes["car_" + k] { routes[k] = r } }
        for (k, v) in world.json["cars"] as? [String: Any] ?? [:] {
            guard let d = v as? [String: Any] else { continue }
            func f(_ n: String) -> Float { (d[n] as? NSNumber)?.floatValue ?? 1 }
            specs[k] = (f("L"), f("W"), f("wr"), f("wb"))
        }
        func spread(_ key: String, _ n: Int, _ types: [String]) {
            guard let R = routes[key] else { return }
            for i in 0..<n { spawn(R, rng.pick(types), (Float(i) + rng.range(0.15, 0.85)) / Float(n) * (R.len - 40)) }
        }
        spread("east", 4, ["kei", "kei", "hatch", "truck", "taxi"]); spread("west", 4, ["kei", "kei", "hatch", "truck", "taxi"])
        spread("loopW", 4, ["kei", "kei", "hatch", "taxi", "truck"]); spread("loopE", 4, ["kei", "hatch", "kei", "truck"])
        if let R = routes["bus"] { spawn(R, "bus", rng.range(50, 600)) }
    }
    @discardableResult func spawn(_ R: Route, _ type: String, _ s0: Float) -> Car? {
        guard let spec = specs[type] else { return nil }
        let col = Traffic.lin(rng.pick(Traffic.palette[type] ?? [0xffffff]))
        let vmax: Float = type == "bus" ? 7.5 : type == "truck" ? 7.8 : rng.range(8.2, 10.5)
        let c = Car(type: type, R: R, s: s0, spec: spec, color: col, vmax: vmax)
        cars.append(c); place(c, 0); return c
    }
    func place(_ c: Car, _ dt: Float) {
        let a = c.R.at(c.s), b = c.R.at(c.s + 2.2)
        let yawT = atan2f(b.p.x - a.p.x, b.p.y - a.p.y)
        c.x = a.p.x; c.z = a.p.y; c.dx = a.d.x; c.dz = a.d.y
        c.yaw = dt > 0 ? c.yaw + wrapAngle(yawT - c.yaw) * (1 - expf(-dt * 8)) : yawT
        let yF = c.R.y(c.s + c.L * 0.4), yB = c.R.y(c.s - c.L * 0.4)
        c.y = (yF + yB) / 2; c.pitch = -atan2f(yF - yB, c.L * 0.8)
    }
    func update(dt: Float, hour: Float, player: SIMD3<Float>, cam: SIMD3<Float>, playing: Bool, xingActive: Bool, people: People) {
        // respawn at the route starts
        let night = hour > 23.3 || hour < 5.5
        let table: [(String, [String], (Float, Float))] = [("east", ["kei", "kei", "hatch", "truck", "taxi", "hatch"], (7, 22)), ("west", ["kei", "kei", "hatch", "truck", "taxi", "hatch"], (7, 22)),
                                                            ("loopW", ["kei", "hatch", "taxi", "kei", "truck"], (18, 45)), ("loopE", ["kei", "hatch", "kei", "truck"], (18, 45)), ("bus", ["bus"], (140, 220))]
        for (key, types, gap) in table {
            next[key, default: 10] -= dt
            if next[key]! > 0 { continue }
            if let R = routes[key] {
                let busy = cars.contains { $0.R === R && $0.s < 30 }, n = cars.filter { $0.R === R }.count, cap = key == "bus" ? 1 : 5
                if !busy && n < cap && !(night && rng.chance(0.7)) { spawn(R, rng.pick(types), 0) }
            }
            next[key] = rng.range(gap.0, gap.1) * (night ? 2.5 : 1)
        }
        for c in cars {
            let R = c.R
            var vT = R.vmax == 11 ? min(11, c.vmax * 1.2) : min(c.vmax, R.vmax)
            if c.stopI < R.stops.count {
                let st = R.stops[c.stopI], d = st.s - c.s - c.L / 2
                if d < 40 { vT = min(vT, sqrtf(max(0, 2 * 2.6 * max(0, d - 0.4)))) }
                if d < 0.9 && c.v < 0.4 {
                    c.waitT += dt
                    let need: Float = st.kind == "bus" ? 14 : st.kind == "xing" ? 1.6 : 1.0
                    if c.waitT > need && !(st.kind == "xing" && xingActive) { c.stopI += 1; c.waitT = 0 }
                }
            }
            var gapMin: Float = 1e9
            for o in cars where o !== c {
                let rx = o.x - c.x, rz = o.z - c.z, along = rx * c.dx + rz * c.dz
                if along <= 0 || along > 30 { continue }
                let lat = abs(rx * c.dz - rz * c.dx)
                if lat > 1.7 || o.dx * c.dx + o.dz * c.dz < 0.3 { continue }
                gapMin = min(gapMin, along - (c.L + o.L) / 2)
            }
            let prx = player.x - c.x, prz = player.z - c.z, pAlong = prx * c.dx + prz * c.dz, pLat = abs(prx * c.dz - prz * c.dx)
            var blocked = false
            if playing && pAlong > 0 && pAlong < 16 && pLat < c.W / 2 + 0.9 && abs(player.y - c.y) < 3 { gapMin = min(gapMin, pAlong - c.L / 2 - 1.2); blocked = true }
            for p in people.list where p.vis && p.sit == 0 {
                let rx = p.x - c.x, rz = p.z - c.z, al = rx * c.dx + rz * c.dz
                if al <= 0 || al > 12 { continue }
                if abs(rx * c.dz - rz * c.dx) < c.W / 2 + 0.25 { gapMin = min(gapMin, al - c.L / 2 - 1.5) }
            }
            if gapMin < 1e8 { vT = min(vT, max(0, (gapMin - 2.2) * 0.9)) }
            if blocked && c.v < 0.3 { c.blockT += dt; if c.blockT > 3.2 && c.honkT <= 0 { onSfx?("honk", SIMD3(c.x, c.y + 1, c.z), 0); c.honkT = 12 } } else { c.blockT = 0 }
            if c.honkT > 0 { c.honkT -= dt }
            let acc: Float = vT > c.v ? 1.6 : 4.2
            c.v += clampf(vT - c.v, -acc * dt, acc * dt)
            c.braking = vT < c.v - 0.3 || c.v < 0.2
            c.s += c.v * dt
            if c.s >= R.len - 1 { c.done = true; continue }
            place(c, dt)
            c.visible = abs(c.x - cam.x) + abs(c.z - cam.z) < 300
            c.wheel -= c.v * dt / c.wr
            let dP = hypotf(c.x - cam.x, c.z - cam.z)
            if dP < 7 && c.v > 5 && c.passT <= 0 { onSfx?("carPass", SIMD3(c.x, c.y + 0.6, c.z), c.v); c.passT = 4 }
            if c.passT > 0 { c.passT -= dt }
        }
        cars.removeAll { $0.done }
    }
    func push(_ x0: Float, _ z0: Float, _ y: Float) -> (Float, Float) {
        var x = x0, z = z0
        for c in cars {
            let rx = x - c.x, rz = z - c.z
            if rx * rx + rz * rz > 40 || abs(y - c.y) > 2.5 { continue }
            let s = sinf(c.yaw), co = cosf(c.yaw), lx = rx * co - rz * s, lz = rx * s + rz * co
            let hx = c.W / 2 + 0.33, hz = c.L / 2 + 0.33
            if abs(lx) < hx && abs(lz) < hz {
                var nx = lx, nz = lz
                if hx - abs(lx) < hz - abs(lz) { nx = (lx >= 0 ? 1 : -1) * hx } else { nz = (lz >= 0 ? 1 : -1) * hz }
                x = c.x + nx * co + nz * s; z = c.z - nx * s + nz * co
            }
        }
        return (x, z)
    }
}

/// The local train: runs along the coast, stops at the station, and drives the level crossing.
final class Train {
    var x: Float = -900, dir: Float = 1, v: Float = 0, t: Float = 0, clack: Float = 0
    enum State { case run, dwell, wait }
    var state = State.run
    var stopped = false, hornDone = false
    let len: Float, stopX: Float
    var rng = Rng(4242)
    var onSfx: ((String, Float) -> Void)?
    // crossing
    var xingActive = false, armT: Float = 0, flash: Float = 0
    init(len: Float, stopX: Float) { self.len = len; self.stopX = stopX }
    func update(dt: Float) {
        let a: Float = 0.9, vmax: Float = 12.5
        switch state {
        case .wait:
            t -= dt
            if t <= 0 { dir *= -1; x = -dir * 950; v = 0; state = .run; stopped = false; hornDone = false }
        case .dwell:
            t -= dt; if t <= 0 { state = .run }
        case .run:
            let toStop = (stopX - x) * dir
            if !stopped && toStop > 0 {
                if toStop <= v * v / (2 * a) + 0.4 { v = max(0.5, v - a * dt * 1.1) } else { v = min(vmax, v + a * dt) }
                if toStop < 0.3 { v = 0; stopped = true; state = .dwell; t = 16 }
            } else { v = min(vmax, v + a * dt) }
            let dx = v * dir * dt; x += dx; clack += abs(dx)
            if clack > 12.5 { clack = 0; onSfx?("clack", x) }
            let front = x + dir * len / 2
            if !hornDone && (0 - front) * dir < 230 && (0 - front) * dir > 150 { hornDone = true; onSfx?("horn", front) }
            if abs(x) > 960 { state = .wait; t = rng.range(16, 30) }
        }
        // the crossing at x = 0
        let front = x + dir * len / 2, rear = x - dir * len / 2
        let ahead = (0 - front) * dir, overlap = min(front, rear) < 9 && max(front, rear) > -9
        xingActive = state != .wait && ((ahead > -9 && ahead < 170) || overlap)
        let down: Float = xingActive && (ahead < 150 || overlap) ? 1 : 0
        armT = clampf(armT + clampf(down - armT, -dt / 4, dt / 4), 0, 1)
        flash += dt
    }
    var armAngle: Float { let s = armT * armT * (3 - 2 * armT); return lerpf(1.45, 0, s) }
    var lampPhase: Int { Int(floorf(flash / 0.42)) % 2 }
}
