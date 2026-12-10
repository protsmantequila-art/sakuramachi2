import Foundation
import simd

/// A room you can walk into. Rooms are baked far from the town (300 m up); the door outside fades you in and out.
struct Room {
    let id: String
    let name: String
    let c: SIMD3<Float>            // centre of the floor
    let half: SIMD2<Float>         // half size (x, z)
    let spawn: SIMD3<Float>        // just inside the door, facing into the room
    var door = SIMD4<Float>(0, 0, 0, 1)   // outside: x, z and the outward normal (x, z)
    var doorY: Float = 0
    struct Spot { let role: String; let p: SIMD3<Float>; let yaw: Float; let sit: Bool }
    var spots: [Spot] = []
    /// Where the room is, seen from the town: in front of its door.
    var outside: SIMD3<Float> { SIMD3(door.x, doorY, door.y) }
    func contains(_ p: SIMD3<Float>) -> Bool { p.y > 250 && abs(p.x - c.x) < half.x + 1 && abs(p.z - c.z) < half.y + 1 }
}

extension GameModel {
    /// Rooms from the bake, each matched with a door in the town near grandpa's shop.
    func loadRooms() {
        let J = world.json
        let shopDoors = J["shopdoors"] as? [[String: Any]] ?? []
        let houseDoors = J["doors"] as? [[String: Any]] ?? []
        let shop = SIMD2<Float>(-66.9, 16.4)    // grandpa's soba shop on the shotengai
        func f(_ d: [String: Any], _ k: String) -> Float { (d[k] as? NSNumber)?.floatValue ?? 0 }
        func door(_ d: [String: Any]) -> SIMD4<Float> { SIMD4(f(d, "x"), f(d, "z"), f(d, "nx"), f(d, "nz")) }
        func nearest(_ list: [[String: Any]], _ ok: ([String: Any]) -> Bool) -> SIMD4<Float>? {
            var best: SIMD4<Float>?, bd: Float = 1e9
            for d in list where ok(d) {
                let p = door(d), dd = hypotf(p.x - shop.x, p.y - shop.y)
                if dd < bd { bd = dd; best = p }
            }
            return best
        }
        func shopKind(_ kinds: [String]) -> ([String: Any]) -> Bool { { d in kinds.contains(d["kind"] as? String ?? "") && (d["open"] as? Bool ?? false) } }
        for r in J["interiors"] as? [[String: Any]] ?? [] {
            let id = r["id"] as? String ?? "", name = r["name"] as? String ?? ""
            let x = f(r, "x"), y = f(r, "y"), z = f(r, "z")
            let sp = (r["spawn"] as? [NSNumber])?.map { $0.floatValue } ?? [x, y, z]
            var room = Room(id: id, name: name, c: SIMD3(x, y, z), half: SIMD2(f(r, "w") / 2, f(r, "d") / 2), spawn: SIMD3(sp[0], sp[1], sp[2]))
            var d: SIMD4<Float>?
            switch id {
            case "soba": d = nearest(shopDoors, shopKind(["soba"]))
            case "amami": d = nearest(shopDoors, shopKind(["amami"])) ?? nearest(shopDoors, shopKind(["dango", "tea", "wagashi"]))
            case "konbini": if let k = J["konbini"] as? [String: Any] { d = door(k) }
            case "home": d = nearest(houseDoors) { _ in true }
            default: break
            }
            guard let dd = d else { continue }
            room.door = dd
            room.doorY = coll.groundAt(dd.x, dd.y, townY + 1)
            for n in r["npcs"] as? [[String: Any]] ?? [] {
                room.spots.append(Room.Spot(role: n["role"] as? String ?? "", p: SIMD3(f(n, "x"), f(n, "y"), f(n, "z")), yaw: f(n, "yaw"), sit: n["sit"] as? Bool ?? false))
            }
            let ri = rooms.count
            rooms.append(room)
            inters.append(Inter(x: dd.x, y: room.doorY + 1.25, z: dd.y, r: 1.7, label: "进入「\(name)」", kind: "door", id: ri))
            for it in r["inter"] as? [[String: Any]] ?? [] {
                inters.append(Inter(x: f(it, "x"), y: f(it, "y"), z: f(it, "z"), r: f(it, "r"), label: it["label"] as? String ?? "", kind: it["kind"] as? String ?? "info", id: ri))
            }
        }
    }
    /// The people who work or sit in the rooms (grandpa is moved in by the story director).
    func addRoomPeople() {
        var r = Rng(31)
        for room in rooms {
            for s in room.spots where s.role != "genzo" {
                let kind: String
                switch s.role {
                case "clerk", "clerkF": kind = "clerk"
                default: kind = r.pick(["woman", "woman2", "schoolgirl", "elder", "man"])
                }
                let lines: [(String, String)] = s.role == "guest"
                    ? [("このお団子、おいしいですね。", "这里的团子真好吃。"), ("春はやっぱり桜餅ですね。", "春天果然还是要吃樱饼。"), ("ゆっくりしていってね。", "慢慢坐哦。")]
                    : People.clerkLines
                let p = people.addExtra(kind: kind, x: s.p.x, y: s.sit ? s.p.y - 0.42 : s.p.y, z: s.p.z, yaw: s.yaw, mode: s.sit ? 7 : 0, clerk: kind == "clerk", lines: lines)
                p.room = room.id
            }
        }
    }
    var seenRooms: Set<String> {
        get { Set(UserDefaults.standard.stringArray(forKey: "sakura.rooms") ?? []) }
        set { UserDefaults.standard.set(Array(newValue), forKey: "sakura.rooms") }
    }
    func roomOf(_ p: SIMD3<Float>) -> Int? { p.y > 250 ? rooms.firstIndex { $0.contains(p) } : nil }
    /// A position as seen from the town: things in a room count as standing at its door.
    func townPos(_ p: SIMD3<Float>) -> SIMD3<Float> { roomOf(p).map { rooms[$0].outside } ?? p }
    /// Walking distance between the player and something, through doors if needed.
    func walkDist(to q: SIMD3<Float>) -> Float {
        let a = player.pos, ra = roomIdx, rb = roomOf(q)
        if ra == rb { return hypotf(q.x - a.x, q.z - a.z) }
        let pa = ra.map { rooms[$0].outside } ?? a, pb = rb.map { rooms[$0].outside } ?? q
        var d = hypotf(pb.x - pa.x, pb.z - pa.z)
        if let i = ra { d += hypotf(a.x - rooms[i].spawn.x, a.z - rooms[i].spawn.z) }
        if let i = rb { d += hypotf(q.x - rooms[i].spawn.x, q.z - rooms[i].spawn.z) }
        return d
    }

    // MARK: going in and out
    func goThrough(_ sound: String, _ action: @escaping () -> Void) {
        guard doorPhase == 0 else { return }
        doorPhase = 1; doorAction = action
        audio?.sfx(sound, at: nil, kind: "")
        hud.setPrompt(nil)
    }
    func updateDoor(dt: Float) {
        switch doorPhase {
        case 1:
            doorFade = min(1, doorFade + dt * 4.5)
            if doorFade >= 1 { doorAction?(); doorAction = nil; doorPhase = 2; doorHold = 0.15; renderer?.cut() }
        case 2:
            if doorHold > 0 { doorHold -= dt }
            else { doorFade = max(0, doorFade - dt * 3.2); if doorFade <= 0 { doorPhase = 0 } }
        default: break
        }
    }
    func enter(_ i: Int) {
        guard rooms.indices.contains(i) else { return }
        let r = rooms[i]
        goThrough(r.id == "konbini" ? "chime" : "door") { [unowned self] in self.placeInside(i) }
    }
    /// Puts the player just inside the door (no fade; used by the door and by the CI walkthrough).
    func placeInside(_ i: Int) {
        let r = rooms[i]
        player.sitting = nil; tod.sitBoost = false; hud.sitting = false
        player.pos = r.spawn; player.vel = .zero; player.yaw = 0; player.pitch = -0.03
        roomIdx = i
        // the people inside say hello
        for p in people.list where p.room == r.id && p.clerk {
            p.callT = time + 600; p.near = true; p.talk = 2.4; p.mouthT = 1.0
            let line = People.clerkLines[0]
            hud.say(p, line); people.onSpeak?(p, line.0)
            break
        }
        var seen = seenRooms
        if !seen.contains(r.id) {
            if r.id == "home" { hud.toast("这里是爷爷家。在被褥上可以睡一觉（改变时间），书桌前可以整理札帖。", 6) }
            if r.id == "soba" { hud.toast("「ひなた屋」——爷爷的荞麦面馆。柜台上也卖卡包。", 5) }
            seen.insert(r.id); seenRooms = seen
        }
    }
    func leave() {
        guard let i = roomIdx else { return }
        let r = rooms[i]
        goThrough("door") { [unowned self] in
            let p = SIMD2(r.door.x + r.door.z * 0.9, r.door.y + r.door.w * 0.9)
            self.player.pos = SIMD3(p.x, self.coll.groundAt(p.x, p.y, self.townY + 1), p.y); self.player.vel = .zero
            self.player.yaw = atan2f(-r.door.z, -r.door.w); self.player.pitch = 0
            self.roomIdx = nil
        }
    }

    // MARK: things to do inside
    func roomAction(_ it: Inter) -> Bool {
        switch it.kind {
        case "door": enter(it.id)
        case "exit": leave()
        case "packs":
            if story.st.tutorialDone { story.buyPack() }
            else { hud.toast("柜台的玻璃柜里摆着一排排卡包。先和源三爷爷说说话吧。") }
        case "menu":
            let m = rng.pick([("かけそば", "清汤荞麦面", 450), ("きつねそば", "油豆腐荞麦面", 600), ("天ぷらそば", "天妇罗荞麦面", 800), ("月見そば", "月见荞麦面", 550)])
            audio?.sfx("water", at: nil, kind: "")
            hud.toast("点了一碗「\(m.0)」（\(m.1)）¥\(m.2)。爷爷：「うまいぞ！」——鲣鱼高汤的香味真好闻。", 5)
        case "sweets":
            let m = rng.pick([("抹茶と三色団子", "抹茶配三色团子"), ("桜餅とほうじ茶", "樱饼配焙茶"), ("あんみつ", "馅蜜"), ("みたらし団子", "御手洗团子")])
            audio?.sfx("ui", at: nil, kind: "")
            hud.toast("点了「\(m.0)」——\(m.1)。甜甜的，春天的味道。", 5)
        case "onigiri":
            audio?.sfx("beep", at: nil, kind: ""); audio?.sfx("paper", at: nil, kind: "")
            let m = rng.pick(["鮭おにぎり（三文鱼饭团）", "ツナマヨ（金枪鱼蛋黄酱饭团）", "梅おにぎり（梅子饭团）", "明太子おにぎり（明太子饭团）"])
            hud.toast("买了「\(m)」。撕开包装的方法：1 → 2 → 3。")
        case "fridge":
            audio?.sfx("beep", at: nil, kind: ""); audio?.sfx("can", at: nil, kind: "")
            let d = rng.pick(GameModel.drinks); hud.toast("从冷柜里拿了「\(d.0)」¥\(d.1)")
        case "coffee":
            audio?.sfx("beep", at: nil, kind: ""); audio?.sfx("water", at: nil, kind: "")
            hud.toast("自助咖啡机「ゴゴゴ……」——一杯热咖啡做好了。")
        case "tea":
            audio?.sfx("water", at: nil, kind: "")
            hud.toast("给自己倒了一杯热乎乎的玄米茶。爷爷家的茶总是很香。")
        case "tv":
            audio?.sfx("ui", at: nil, kind: "")
            hud.toast(rng.pick(["电视新闻：「桜町的樱花今天迎来满开，河边的夜樱灯光持续到晚上十点。」",
                                "电视里在播式神札全国大赛的回放——「札王」的称号又换人了。",
                                "天气预报：「明天晴，偶有樱吹雪。」",
                                "电视里在放老动画的重播，爷爷年轻时最爱看这部。"]), 5)
        case "desk":
            if story.st.collection.isEmpty { hud.toast("书桌上放着爷爷年轻时的旧卡盒，还有一张泛黄的「札王」奖状。") }
            else { state = .modal; hud.book = true }
        case "futon": sleepMenu()
        default: return false
        }
        return true
    }
    func sleepMenu() {
        story.open([Line(who: "", cn: "铺好被褥，要睡到什么时候？")], options: [
            .init(label: "睡到早上（7:00）") { [weak self] in self?.sleep(until: 7) },
            .init(label: "睡到傍晚（17:30）") { [weak self] in self?.sleep(until: 17.5) },
            .init(label: "睡到夜里（20:30）") { [weak self] in self?.sleep(until: 20.5) },
            .init(label: "还不困") {},
        ])
    }
    func sleep(until h: Float) {
        doorPhase = 1; doorAction = { [unowned self] in
            self.setTime(h)
            self.hud.toast(h < 12 ? "早上好！睡得真香。" : h < 19 ? "午睡醒来，已经是傍晚了。" : "一觉醒来，外面已经是夜樱的时间了。", 4)
        }
        audio?.sfx("paper", at: nil, kind: "")
    }
}
