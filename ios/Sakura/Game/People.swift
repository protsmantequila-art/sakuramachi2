import Foundation
import simd

/// A walking route: polyline + ground heights sampled every `step` metres (baked).
final class Route {
    let key: String
    let pts: [SIMD2<Float>]
    let hw: Float
    let loop: Bool
    let step: Float
    let yOff: Float
    let ys: [Float]
    let len: Float
    var stops: [(s: Float, kind: String)] = []
    var vmax: Float = 8.3
    private var seg: [(a: SIMD2<Float>, d: SIMD2<Float>, l: Float, s0: Float)] = []

    init(key: String, d: [String: Any], world: World) {
        self.key = key
        let p = (d["pts"] as? [[NSNumber]] ?? []).map { SIMD2($0[0].floatValue, $0[1].floatValue) }
        let lp = d["loop"] as? Bool ?? false
        pts = p; loop = lp
        hw = (d["hw"] as? NSNumber)?.floatValue ?? 0
        step = (d["step"] as? NSNumber)?.floatValue ?? 0.5
        yOff = (d["yOff"] as? NSNumber)?.floatValue ?? 0
        let at = d["ys"] as? [Int] ?? [0, 0]
        ys = Array(world.floats(at[0], at[1] / 4))
        var P = p; if lp, let f = p.first { P.append(f) }
        var L: Float = 0
        var sg: [(a: SIMD2<Float>, d: SIMD2<Float>, l: Float, s0: Float)] = []
        for i in 0..<max(0, P.count - 1) { let a = P[i], b = P[i + 1], l = simd_length(b - a); if l < 1e-6 { continue }; sg.append((a, (b - a) / l, l, L)); L += l }
        len = L
        seg = sg
        if let st = d["stops"] as? [[String: Any]] { stops = st.map { (s: ($0["s"] as? NSNumber)?.floatValue ?? 0, kind: $0["kind"] as? String ?? "stop") } }
        if let v = (d["vmax"] as? NSNumber)?.floatValue { vmax = v }
    }
    /// position and direction at arc length s
    func at(_ s0: Float) -> (p: SIMD2<Float>, d: SIMD2<Float>) {
        guard !seg.isEmpty else { return (pts.first ?? .zero, SIMD2(0, 1)) }
        let s = loop ? fmodf(fmodf(s0, len) + len, len) : clampf(s0, 0, len)
        var lo = 0, hi = seg.count - 1
        while lo < hi { let m = (lo + hi + 1) >> 1; if seg[m].s0 <= s { lo = m } else { hi = m - 1 } }
        let g = seg[lo]
        return (g.a + g.d * (s - g.s0), g.d)
    }
    func y(_ s0: Float) -> Float {
        guard ys.count > 1 else { return 4 }
        let s = loop ? fmodf(fmodf(s0, len) + len, len) : s0
        let f = clampf(s, 0, len) / step, i = min(ys.count - 2, Int(f))
        return lerpf(ys[i], ys[i + 1], f - Float(i)) + yOff
    }
}

/// One townsperson (port of the web version's person object).
final class Person {
    let kind: String
    let kindIndex: Int
    var route: Route?
    var s: Float, dir: Float, speed: Float, off: Float
    var hours: (Float, Float)
    var cols: [Float]
    var x: Float, y: Float, z: Float, yaw: Float
    var mode: Float, mode0: Float
    var sit: Float
    var clerk: Bool, waiting: Bool, bike: Bool, jog: Bool
    var pauseP: Float
    var scale: Float
    var lines: [(String, String)]
    var cheer: Float?
    weak var buddy: Person?
    var ph: Float = 0, amp: Float = 0
    var vis = true, wait: Float = 0, talk: Float = 0
    var offC: Float?
    var dodge: Float = 0
    var lookYaw: Float?
    var yaw0: Float
    var boarded = false, backAt: Float = 0
    var callT: Float = 0, bellT: Float = 0
    var storyID: String?          // a named character of the story
    var hidden = false            // kept out of town by the story (e.g. the goddess by day)
    var challenger = false        // will play a casual card duel when greeted
    var near = false              // clerk: the player is still at the counter
    var arch = -1                 // manga body type (CharLib)
    var face = SIMD4<Float>(0, 0, 0, 0)   // eye style, mouth, extra, random seed
    var height: Float = 1.95
    var mouthT: Float = 0          // the mouth moves while this runs
    var room: String?              // works or sits in one of the rooms you can walk into
    var extra = false              // added by the game (not from the bake): dressed like its body type
    init(_ d: [String: Any], kindIndex: Int, routes: [String: Route], rng: inout Rng) {
        func f(_ k: String, _ def: Float = 0) -> Float { (d[k] as? NSNumber)?.floatValue ?? def }
        kind = d["kind"] as? String ?? "man"; self.kindIndex = kindIndex
        route = (d["route"] as? String).flatMap { routes[$0] }
        s = f("s"); dir = f("dir", 1); speed = f("speed", 1.2); off = f("off")
        let h = (d["hours"] as? [NSNumber])?.map { $0.floatValue } ?? [6, 22]; hours = (h[0], h[1])
        cols = (d["cols"] as? [NSNumber])?.map { $0.floatValue } ?? [0, 0, 0, 0, 0, 0]
        let yw = f("yaw"), md = f("mode")
        x = f("x"); y = f("y", 4); z = f("z"); yaw = yw; yaw0 = yw
        mode = md; mode0 = md; sit = f("sit")
        clerk = d["clerk"] as? Bool ?? false; waiting = d["waiting"] as? Bool ?? false; bike = d["bike"] as? Bool ?? false; jog = d["jog"] as? Bool ?? false
        pauseP = f("pause"); scale = f("scale", 1)
        lines = (d["lines"] as? [[String]] ?? []).compactMap { $0.count >= 2 ? ($0[0], $0[1]) : nil }
        if d["cheer"] as? Bool ?? false { cheer = rng.range(4, 14) }
        ph = rng.range(0, TAU); amp = d["route"] is String ? 1 : 0
        height = kind == "kid" ? 1.45 : 1.95
    }
}

/// Townspeople: walk their routes, keep their hours, pause, step aside for the player, say hello.
final class People {
    static let kinds = ["man", "woman", "woman2", "schoolgirl", "schoolboy", "kid", "elder", "miko", "clerk"]
    static let clerkLines: [(String, String)] = [("いらっしゃいませ！", "欢迎光临！"), ("どうぞ見ていってください！", "请随便看看！"), ("桜餅、焼きたてですよ！", "樱饼刚做好哦！"), ("ありがとうございました！", "谢谢惠顾！")]
    var list: [Person] = []
    var byKind: [[Person]] = Array(repeating: [], count: People.kinds.count)
    var rng = Rng(20240405)
    var onSay: ((Person, (String, String)) -> Void)?
    var onSfx: ((String, SIMD3<Float>, String) -> Void)?

    var onSpeak: ((Person, String) -> Void)?

    init(world: World, routes: [String: Route]) {
        let spawn = world.json["people_spawn"] as? [[String: Any]] ?? []
        let keep = People.selectPopulation(spawn)
        var map: [Int: Int] = [:]
        for i in keep.sorted() {
            let d = spawn[i]
            let k = People.kinds.firstIndex(of: d["kind"] as? String ?? "man") ?? 0
            let p = Person(d, kindIndex: k, routes: routes, rng: &rng)
            map[i] = list.count
            list.append(p); byKind[k].append(p)
        }
        for i in keep { if let b = spawn[i]["buddy"] as? Int, let a = map[i], let j = map[b] { list[a].buddy = list[j] } }
        // some kids and students carry a deck and will play when greeted
        var n = 0
        for p in list where ["kid", "schoolboy", "schoolgirl"].contains(p.kind) && !p.bike { n += 1; if n % 2 == 1 { p.challenger = true } }
    }
    /// A town of this size has far fewer people out than the web version showed: keep a realistic share of every
    /// group (whole picnic groups, walking pairs together), spread evenly along each route.
    static func selectPopulation(_ S: [[String: Any]]) -> Set<Int> {
        func num(_ d: [String: Any], _ k: String) -> Float { (d[k] as? NSNumber)?.floatValue ?? 0 }
        func cat(_ d: [String: Any]) -> String {
            if d["clerk"] as? Bool == true { return "clerk" }
            if d["waiting"] as? Bool == true { return "wait" }
            if d["bike"] as? Bool == true { return "bike" }
            if d["jog"] as? Bool == true { return "jog" }
            if num(d, "sit") > 0 { return "sit" }
            if let r = d["route"] as? String { return r.hasPrefix("res") ? "res" : r }
            return "idle"
        }
        let quota: [String: Int] = ["clerk": 8, "wait": 4, "bike": 4, "jog": 2, "sit": 16, "idle": 6, "riverW": 8, "riverE": 7, "dank": 6,
                                    "shotengai": 11, "coast": 3, "mainW": 2, "mainE": 2, "shrine": 3, "beach": 3, "park": 3, "plaza": 1, "res": 4]
        var groups: [String: [Int]] = [:]
        for (i, d) in S.enumerated() {
            // grandpa's counter belongs to the story
            if cat(d) == "clerk" && abs(num(d, "x") + 66.9) < 1.5 && abs(num(d, "z") - 16.4) < 1.5 { continue }
            groups[cat(d), default: []].append(i)
        }
        var keep = Set<Int>()
        for (k, idx) in groups {
            let q = quota[k] ?? 2
            if idx.count <= q { keep.formUnion(idx); continue }
            if k == "sit" {
                var clusters: [[Int]] = []
                for i in idx {
                    let x = num(S[i], "x"), z = num(S[i], "z")
                    if let c = clusters.firstIndex(where: { hypotf(x - num(S[$0[0]], "x"), z - num(S[$0[0]], "z")) < 4 }) { clusters[c].append(i) } else { clusters.append([i]) }
                }
                var n = 0
                for (ci, c) in clusters.enumerated() where ci % 2 == 0 && n < q { keep.formUnion(c); n += c.count }
                continue
            }
            var n = 0, f = 0.0
            let step = Double(idx.count) / Double(q)
            while n < q && Int(f) < idx.count {
                let i = idx[Int(f)]
                if !keep.contains(i) {
                    keep.insert(i); n += 1
                    if let b = S[i]["buddy"] as? Int, b >= 0, b < S.count, !keep.contains(b) { keep.insert(b); n += 1 }
                }
                f += step
            }
        }
        return keep
    }
    /// Place a named character of the story in the town.
    @discardableResult func addStory(id: String, kind: String, cols: [Int], x: Float, y: Float, z: Float, yaw: Float, lines: [(String, String)]) -> Person {
        let d: [String: Any] = ["kind": kind, "x": x, "y": y, "z": z, "yaw": yaw, "hours": [0, 24], "mode": 0, "scale": kind == "kid" ? 0.98 : 1.0,
                                "cols": cols.map { NSNumber(value: Float($0)) }]
        let k = People.kinds.firstIndex(of: kind) ?? 0
        let p = Person(d, kindIndex: k, routes: [:], rng: &rng)
        p.storyID = id
        p.lines = lines
        list.append(p); byKind[k].append(p)
        return p
    }
    /// Someone who works or sits in a room.
    @discardableResult func addExtra(kind: String, x: Float, y: Float, z: Float, yaw: Float, mode: Float, clerk: Bool, lines: [(String, String)]) -> Person {
        let d: [String: Any] = ["kind": kind, "x": x, "y": y, "z": z, "yaw": yaw, "hours": [0, 24], "mode": mode, "scale": 1.0, "clerk": clerk,
                                "lines": lines.map { [$0.0, $0.1] }, "cols": [0, 0, 0, 0, 0, 0]]
        let k = People.kinds.firstIndex(of: kind) ?? 0
        let p = Person(d, kindIndex: k, routes: [:], rng: &rng)
        p.extra = true
        list.append(p); byKind[k].append(p)
        return p
    }
    static func inHours(_ h: (Float, Float), _ t: Float) -> Bool { h.0 <= h.1 ? (t >= h.0 && t < h.1) : (t >= h.0 || t < h.1) }

    func update(dt: Float, hour: Float, time t: Float, player: SIMD3<Float>, playing: Bool, trainDwell: Bool) {
        let px = player.x, pz = player.z
        for p in list {
            let vis = !p.hidden && People.inHours(p.hours, hour) && !(p.waiting && p.boarded)
            p.vis = vis
            if !vis { continue }
            if p.talk > 0 { p.talk -= dt }
            if p.mouthT > 0 { p.mouthT -= dt }
            let dxp = px - p.x, dzp = pz - p.z, dp = hypotf(dxp, dzp)
            if let R = p.route {
                if p.wait > 0 { p.wait -= dt; p.amp += (0 - p.amp) * (1 - expf(-dt * 6)) }
                else {
                    if p.pauseP > 0 && !((p.buddy?.wait ?? 0) > 0) && rng.chance(p.pauseP * dt / 8) { p.wait = rng.range(2.5, 6); p.buddy?.wait = p.wait; p.lookYaw = rng.range(-1.3, 1.3) }
                    var sp = p.speed
                    let a = R.at(p.s), fx = a.d.x * p.dir, fz = a.d.y * p.dir
                    let ahead = dxp * fx + dzp * fz, side = dxp * -fz + dzp * fx
                    let reach: Float = p.bike ? 7 : 2.4
                    if playing && ahead > -0.2 && ahead < reach && abs(side) < (p.bike ? 1.3 : 0.9) {
                        sp *= p.bike ? clampf((ahead - 1.5) / 5, 0, 0.6) : (ahead < 0.9 ? 0 : 0.45)
                        p.dodge = side > 0 ? -1 : 1
                        if p.bike && p.bellT < t { p.bellT = t + 6; onSfx?("bikeBell", SIMD3(p.x, p.y + 1, p.z), p.kind) }
                    } else if p.dodge != 0 && (ahead < -0.6 || abs(side) > 1.4) { p.dodge = 0 }
                    p.s += sp * p.dir * dt
                    if R.loop { p.s = fmodf(fmodf(p.s, R.len) + R.len, R.len) }
                    else if p.s <= 0 || p.s >= R.len { p.s = clampf(p.s, 0, R.len); p.dir *= -1; p.wait = rng.range(0.8, 3) }
                    p.amp += ((sp > 0.05 ? (p.jog ? 1.35 : 1) : 0) - p.amp) * (1 - expf(-dt * 5)); if p.bike { p.amp = 1 }
                    p.ph += dt * sp * (p.bike ? 1.9 : p.jog ? 2.6 : p.kind == "kid" ? 3.9 : 3.2) * (p.kind == "kid" ? 1.15 : 1)
                }
                let a = R.at(p.s), fx = a.d.x * p.dir, fz = a.d.y * p.dir
                let offT = clampf(p.off + p.dodge * 0.9, -R.hw - 0.4, R.hw + 0.9)
                p.offC = p.offC == nil ? offT : p.offC! + (offT - p.offC!) * (1 - expf(-dt * 3))
                let lx = fz, lz = -fx
                p.x = a.p.x + lx * p.offC!; p.z = a.p.y + lz * p.offC!; p.y = R.y(p.s)
                var yawT = atan2f(fx, fz)
                if p.wait > 0, let ly = p.lookYaw { yawT += ly }
                if p.talk > 0 { yawT = atan2f(dxp, dzp) }
                p.yaw += wrapAngle(yawT - p.yaw) * (1 - expf(-dt * 7))
                p.mode = p.bike ? 5 : (p.talk > 1.2 ? 1 : 0)
            } else {
                var yawT = p.yaw0
                if p.talk > 0 || (p.clerk && dp < 4.5) || (p.storyID != nil && dp < 5) { yawT = atan2f(dxp, dzp) }
                p.yaw += wrapAngle(yawT - p.yaw) * (1 - expf(-dt * 4))
                p.amp = 0; p.ph += dt * 1.2
                let base = p.mode0
                if var c = p.cheer { c -= dt; if c < 0 { p.mode = 2; if c < -1.6 { c = rng.range(6, 16); p.mode = base } }; p.cheer = c }
                else if p.talk > 1.2 && base != 4 && base != 7 { p.mode = 1 }
                else { p.mode = base }
                // a clerk greets you once when you walk up to the counter, not again until you have left for a while
                if p.clerk {
                    if dp > 9 { p.near = false }
                    if playing && dp < 3.6 && !p.near {
                        p.near = true
                        if p.callT < t {
                            p.callT = t + 600; p.talk = 2.4
                            let line = People.clerkLines[rng.chance(0.6) ? 0 : Int(rng.range(1, 2.999))]
                            p.mouthT = 1.0
                            onSay?(p, line); onSpeak?(p, line.0)
                        }
                    }
                }
                if p.waiting && trainDwell && !p.boarded && rng.chance(dt * 0.6) { p.boarded = true; p.backAt = t + rng.range(40, 140) }
                if p.waiting && p.boarded && !trainDwell && t > p.backAt { p.boarded = false }
            }
        }
    }
    var byArch: [[Person]] = []
    /// Give everyone a manga body: story characters their own, townspeople one of their kind's variants.
    func assign(_ lib: CharLib) {
        byArch = Array(repeating: [], count: lib.arch.count)
        var r = Rng(77)
        for (i, p) in list.enumerated() {
            var a = 0
            if let id = p.storyID, let k = lib.byID[id] { a = k }
            else {
                let v = lib.variants(p.kind)
                if !v.isEmpty { a = v[(i * 7 + Int(r.next() * 97)) % v.count] }
            }
            let A = lib.arch[a]
            p.arch = a
            p.face = SIMD4(A.face.x, A.face.y, A.face.z, r.next())
            // a little variety in the townspeople's expressions
            if p.storyID == nil && r.chance(0.35) { p.face.y = r.pick([0, 5, 6, 4]) }
            p.height = A.height * p.scale + 0.22
            if (p.storyID != nil || p.extra) && A.cols.count >= 6 { p.cols = A.cols.prefix(6).map { Float($0) } }
            byArch[a].append(p)
        }
    }
    func writeChars(arch a: Int, into ptr: UnsafeMutablePointer<CharInst>, max: Int, cam: SIMD3<Float>, time t: Float) -> Int {
        var n = 0
        for p in byArch[a] where n < max {
            if !p.vis || abs(p.x - cam.x) + abs(p.z - cam.z) > 260 { continue }
            let yOff = p.y + 0.005 - p.sit * (p.kind == "kid" ? 0.74 : 1)
            let m = float4x4.translation(SIMD3(p.x, yOff, p.z)) * float4x4.rotationY(p.yaw) * float4x4.scale(p.scale)
            let talking: Float = p.mouthT > 0 ? 2 : 0
            ptr[n] = CharInst(model: m, anim: SIMD4(p.ph, p.amp, p.mode, t + p.face.w * 17), colA: SIMD4(p.cols[0], p.cols[1], p.cols[2], 0),
                              colB: SIMD4(p.cols[3], p.cols[4], p.cols[5], 0), face: SIMD4(p.face.x, p.face.y, p.face.z, p.face.w + talking))
            n += 1
        }
        return n
    }
    /// Fill the per-instance data of one body type; returns the number written.
    func writeInstances(kind k: Int, into ptr: UnsafeMutablePointer<PersonInst>, max: Int, cam: SIMD3<Float>, time t: Float) -> Int {
        var n = 0
        for (i, p) in byKind[k].enumerated() where n < max {
            if !p.vis || abs(p.x - cam.x) + abs(p.z - cam.z) > 260 { continue }
            let yOff = p.y + 0.005 - p.sit * (p.kind == "kid" ? 0.74 : 1)
            let m = float4x4.translation(SIMD3(p.x, yOff, p.z)) * float4x4.rotationY(p.yaw) * float4x4.scale(p.scale)
            ptr[n] = PersonInst(model: m, anim: SIMD4(p.ph, p.amp, p.mode, t + Float(i) * 0.37), colA: SIMD4(p.cols[0], p.cols[1], p.cols[2], 0), colB: SIMD4(p.cols[3], p.cols[4], p.cols[5], 0))
            n += 1
        }
        return n
    }
    func push(_ x0: Float, _ z0: Float, _ y: Float) -> (Float, Float) {
        var x = x0, z = z0
        for p in list where p.vis && abs(p.y - y) <= 1.5 {
            let dx = x - p.x, dz = z - p.z, d2 = dx * dx + dz * dz, r: Float = p.sit > 0 ? 0.45 : 0.62
            if d2 < r * r && d2 > 1e-6 { let d = sqrtf(d2), k = (r - d) / d; x += dx * k; z += dz * k }
        }
        return (x, z)
    }
    func nearest(cam: SIMD3<Float>, fw: SIMD3<Float>) -> (Person, Float)? {
        var best: Person?, bs: Float = 1e9
        for p in list where p.vis && !p.bike {
            let d3 = SIMD3(p.x - cam.x, p.y + 1.3 - p.sit - cam.y, p.z - cam.z), d = simd_length(d3)
            if d > 2.6 { continue }
            let facing = simd_dot(d3, fw) / (d + 1e-4)
            if facing < 0.55 { continue }
            let sc = d - facing * 0.8
            if sc < bs { bs = sc; best = p }
        }
        return best.map { ($0, bs) }
    }
    func greet(_ p: Person) {
        p.talk = 3.2; if p.route != nil { p.wait = max(p.wait, 3.4) }
        let L = p.lines.isEmpty ? [("こんにちは。", "你好。")] : p.lines
        let line = rng.pick(L)
        p.mouthT = 1.1
        onSay?(p, line)
        onSpeak?(p, line.0)
    }
    /// Stop and face the player for a conversation.
    func hold(_ p: Person, _ seconds: Float) { p.talk = seconds; if p.route != nil { p.wait = max(p.wait, seconds) } }
}
