import Foundation
import Metal
import MetalKit
import simd
import Combine
import UIKit

/// Everything that lives in the town: the baked world, the simulation and the player's progress.
final class GameModel {
    enum State { case title, play, modal }
    let world: World
    let chars: CharLib?
    let coll: Collision
    let tod: TimeOfDay
    let player = Player()
    var routes: [String: Route] = [:]
    let people: People
    let traffic: Traffic
    let train: Train
    let wind = Wind()
    let birds: Birds
    let koi: Koinobori
    let hud: HUD
    var state = State.title
    var time: Float = 0
    var townY: Float, railZ: Float, railTop: Float
    struct Inter { var x, y, z, r: Float; var label: String; var kind: String; var id: Int }
    var inters: [Inter] = []
    struct Stamp { var id, jp, cn, seal: String; var x, z, r: Float }
    var stamps: [Stamp] = []
    struct Cat { var x, y, z, rot: Float; var kind: String; var ph: Float = 0; var happy: Float = 0; var headYaw: Float = 0 }
    var cats: [Cat] = []
    var benches: [(x: Float, y: Float?, z: Float, face: Int)] = []
    // input (written by the touch UI)
    var stick = SIMD2<Float>(0, 0)
    var lookDelta = SIMD2<Float>(0, 0)
    var running = false
    var lookSensitivity: Float = 1
    var currentInter: Inter?
    var currentPerson: Person?
    var rng = Rng(UInt32(truncatingIfNeeded: Int(Date().timeIntervalSince1970)))
    var save = SaveData.load()
    var audio: AudioEngine?
    weak var renderer: Renderer?
    var story: StoryDirector!
    var stampTick = 0
    var lastHUD: Double = 0
    // rooms you can walk into (Rooms.swift)
    var rooms: [Room] = []
    var roomIdx: Int?
    var doorFade: Float = 0
    var doorPhase = 0
    var doorAction: (() -> Void)?
    var doorHold: Float = 0

    static let drinks: [(String, Int)] = [("桜ソーダ", 130), ("抹茶ラテ", 150), ("ほうじ茶", 130), ("白桃ジュース", 140), ("缶コーヒー", 130), ("ラムネ", 120), ("いちご牛乳", 140), ("あったかいコーンスープ", 130), ("ゆず湯", 140)]
    static let fortunes: [(String, Float, Int)] = [("大吉", 12, 2), ("中吉", 18, 2), ("小吉", 18, 1), ("吉", 24, 1), ("末吉", 18, 0), ("凶", 10, -1)]
    static let poems = ["春风拂过山樱，前路自有花开。", "花落水面成筏，缓缓也能抵达远方。", "月出于东，夜樱更静，心事可放下。", "一叶知春，不必着急看清全部。", "石阶虽长，回头已是满城花色。", "潮声与铃声相和，好消息正在路上。"]
    static let omi: [(String, [String], [String])] = [
        ("愿望", ["会以意想不到的方式实现", "耐心等待，时机将至", "先放一放，春天还长"], ["专心致志，必能如愿", "贵人相助，可成"]),
        ("恋爱", ["坦率一点，对方也在等你", "一起去看樱花吧", "缘分未到，不必强求"], ["真心相待，水到渠成", "会在花下重逢"]),
        ("学业", ["日积月累，终有回报", "多问多读，进步可见", "静下心来，从基础做起"], ["一鼓作气，名列前茅", "灵感如泉涌"]),
        ("旅行", ["往东走，有好风景", "带上相机，会有惊喜", "天气多变，记得带伞"], ["所到之处皆是好天", "会遇到温暖的人"]),
        ("健康", ["早睡早起，身体安康", "多散步，心情也会变好", "注意保暖，春寒料峭"], ["无病无灾，神清气爽", "精神饱满"]),
        ("失物", ["在意想不到的地方找到", "问问身边的人", "暂时难寻，稍后自现"], ["很快就会出现", "原来一直就在身边"])]
    static let catNames = ["ginger": "橘猫", "calico": "三花猫", "black": "黑猫", "white": "白猫", "grey": "灰猫"]

    init(device: MTLDevice, hud: HUD) throws {
        self.hud = hud
        let loader = MTKTextureLoader(device: device)
        let w = try World(device: device, loader: loader)
        world = w
        chars = try? CharLib(device: device, loader: loader)
        let cl = Collision(world: w)
        coll = cl
        let C = w.consts
        let ty = w.num("TOWN_Y")
        townY = ty; railZ = w.num("RAIL_Z"); railTop = w.num("RAIL_TOP")
        tod = TimeOfDay(keys: C["KEYS"] as? [[Any]] ?? [])
        var rs: [String: Route] = [:]
        for (k, v) in w.json["routes"] as? [String: Any] ?? [:] { if let d = v as? [String: Any] { rs[k] = Route(key: k, d: d, world: w) } }
        routes = rs
        people = People(world: w, routes: rs)
        traffic = Traffic(world: w, allRoutes: rs)
        let T = C["TRAIN"] as? [String: Any] ?? [:]
        train = Train(len: (T["len"] as? NSNumber)?.floatValue ?? 31, stopX: (T["stopX"] as? NSNumber)?.floatValue ?? 38)
        let spots = (w.json["sparrowSpots"] as? [[NSNumber]] ?? []).map { SIMD2($0[0].floatValue, $0[1].floatValue) }
        birds = Birds(spots: spots, coll: cl, townY: ty)
        koi = Koinobori(json: w.json["koi"] as? [String: Any] ?? [:])
        for (i, d) in (world.json["inter"] as? [[String: Any]] ?? []).enumerated() {
            func f(_ k: String) -> Float { (d[k] as? NSNumber)?.floatValue ?? .nan }
            inters.append(Inter(x: f("x"), y: f("y"), z: f("z"), r: f("r"), label: d["label"] as? String ?? "", kind: d["kind"] as? String ?? "info", id: i))
        }
        for d in world.json["stamps"] as? [[String: Any]] ?? [] {
            func f(_ k: String) -> Float { (d[k] as? NSNumber)?.floatValue ?? 0 }
            stamps.append(Stamp(id: d["id"] as? String ?? "", jp: d["jp"] as? String ?? "", cn: d["cn"] as? String ?? "", seal: d["seal"] as? String ?? "", x: f("x"), z: f("z"), r: f("r")))
        }
        for d in world.json["cats"] as? [[String: Any]] ?? [] {
            func f(_ k: String) -> Float { (d[k] as? NSNumber)?.floatValue ?? 0 }
            cats.append(Cat(x: f("x"), y: f("y"), z: f("z"), rot: f("rot"), kind: d["kind"] as? String ?? "grey"))
        }
        for d in world.json["benches"] as? [[String: Any]] ?? [] {
            benches.append(((d["x"] as? NSNumber)?.floatValue ?? 0, (d["y"] as? NSNumber)?.floatValue, (d["z"] as? NSNumber)?.floatValue ?? 0, (d["face"] as? NSNumber)?.intValue ?? 0))
        }
        // start by the river, facing upstream along the sakura
        player.pos = SIMD3(66.4, coll.groundAt(66.4, 4, 999), 4); player.yaw = 0.0; player.pitch = 0.02
        people.onSay = { [weak self] p, line in self?.hud.say(p, line) }
        people.onSfx = { [weak self] k, pos, kind in self?.audio?.sfx(k, at: pos, kind: kind) }
        traffic.onSfx = { [weak self] k, pos, v in self?.audio?.sfx(k, at: pos, kind: "", value: v) }
        train.onSfx = { [weak self] k, x in guard let self = self else { return }; self.audio?.sfx(k, at: SIMD3(x, self.railTop + 1, self.railZ), kind: "") }
        birds.onSfx = { [weak self] k, pos in self?.audio?.sfx(k, at: pos, kind: "") }
        player.onStep = { [weak self] k, run in guard let self = self else { return }; self.audio?.step(k, run: run, surface: self.surface()) }
        tod.update(dt: 0)
        loadRooms()
        story = StoryDirector(game: self)
        addRoomPeople()
        // grandpa works behind the counter of his shop
        if let g = story.npcs["genzo"], let r = rooms.first(where: { $0.id == "soba" }), let s = r.spots.first(where: { $0.role == "genzo" }) {
            g.x = s.p.x; g.y = s.p.y; g.z = s.p.z; g.yaw = s.yaw; g.yaw0 = s.yaw; g.room = r.id
        }
        if let c = chars { people.assign(c) }
    }

    // MARK: per frame
    func update(dt: Float, camPos: SIMD3<Float>, camFwd: SIMD3<Float>) {
        time += dt
        wind.update(dt: dt, t: time)
        tod.update(dt: dt)
        let playing = state == .play
        updateDoor(dt: dt)
        roomIdx = roomOf(player.pos)
        // look and move
        if playing && doorPhase == 0 {
            player.yaw -= lookDelta.x; player.pitch = clampf(player.pitch - lookDelta.y, -1.35, 1.35)
            player.update(dt: dt, mx: stick.x, mz: stick.y, run: running, coll: coll) { [unowned self] x, z, y in
                var (a, b) = self.people.push(x, z, y)
                (a, b) = self.traffic.push(a, b, y)
                // the train is solid too
                if abs(b - self.railZ) < 1.9 && abs(a - self.train.x) < self.train.len / 2 + 0.6 && y < self.railTop + 3.5 { b = self.railZ + (b < self.railZ ? -1.95 : 1.95) }
                return (a, b)
            }
        }
        lookDelta = .zero
        people.update(dt: dt, hour: tod.hour, time: time, player: player.pos, playing: playing, trainDwell: train.state == .dwell)
        traffic.update(dt: dt, hour: tod.hour, player: player.pos, cam: camPos, playing: playing, xingActive: train.xingActive, people: people)
        train.update(dt: dt)
        for i in cats.indices {
            var c = cats[i]
            c.ph += dt * (c.happy > 0 ? 6 : 1.6); if c.happy > 0 { c.happy -= dt }
            let dx = camPos.x - c.x, dz = camPos.z - c.z, d = hypotf(dx, dz)
            var target: Float = 0
            if d < 7 { target = clampf(wrapAngle(atan2f(dx, dz) - c.rot), -1.1, 1.1) }
            c.headYaw += (target - c.headYaw) * (1 - expf(-dt * 4))
            cats[i] = c
        }
        if playing { updateInteract(cam: camPos, fw: camFwd); updateStamps() }
        if state != .title { story.update(dt: dt) }
        hud.tick(dt: dt)
        if let a = audio, a.running {
            a.camPos = camPos; a.camFwd = camFwd
            var lvl: Float = 0
            for p in people.list where p.vis && !p.bike {
                let d = hypotf(p.x - camPos.x, p.z - camPos.z)
                if d < 20 { let k = 1 - d / 20; lvl += k * k * (p.sit > 0 ? 1.8 : p.clerk ? 0.6 : 1) }
            }
            let dk = hypotf(camPos.x + 108, camPos.z - 40), kidsK: Float = tod.hour > 9 && tod.hour < 17.5 ? max(0, 1 - dk / 45) : 0
            let f = AudioEngine.Frame(wind: wind.s, night: tod.night, elev: tod.elev, hour: tod.hour, time: time, trainX: train.x, trainV: train.state == .run ? train.v : 0,
                                      trainDwell: train.state == .dwell, xing: train.xingActive, crowd: lvl, kids: kidsK * kidsK * 0.16, railZ: railZ, railTop: railTop,
                                      riverX: world.num("RIVER_X"), riverZ0: world.num("RIVER_Z0"), riverZ1: world.num("RIVER_Z1"), waterY: world.num("WATER_Y"), townY: townY,
                                      indoor: roomIdx != nil)
            a.update(dt: dt, f: f) { [weak self] s in self?.hud.toast(s, 5) }
        }
    }
    func surface() -> String {
        let p = player.pos
        if let i = roomIdx { return rooms[i].id == "konbini" ? "stone" : "wood" }
        if coll.onSurface(p.x, p.z) && p.y > townY + 0.3 { return "wood" }
        return p.y > 14 ? "gravel" : "stone"
    }

    // MARK: interactions
    func updateInteract(cam: SIMD3<Float>, fw: SIMD3<Float>) {
        if doorPhase != 0 { currentInter = nil; currentPerson = nil; hud.setPrompt(nil); return }
        if player.sitting != nil { currentInter = nil; currentPerson = nil; hud.setPrompt("起身"); return }
        var best: Float = 1e9; var cur: Inter?
        for it in inters {
            let iy = it.y.isNaN ? player.pos.y + 1 : it.y
            let d3 = SIMD3(it.x - cam.x, iy - cam.y, it.z - cam.z), d = simd_length(d3)
            if d > it.r + 0.8 { continue }
            let facing = simd_dot(d3, fw) / (d + 1e-4)
            if facing < 0.3 && d > 1.0 { continue }
            let score = d - facing
            if score < best { best = score; cur = it }
        }
        currentPerson = nil
        if let np = people.nearest(cam: cam, fw: fw), np.1 < best - 0.2 { currentPerson = np.0; cur = nil }
        currentInter = cur
        hud.setPrompt(currentPerson.map { story.promptFor($0) } ?? cur?.label)
    }
    func act() {
        if player.sitting != nil { standUp(); return }
        if let p = currentPerson {
            if p.storyID == nil { save.greets += 1; save.store() }
            story.talk(to: p)
            return
        }
        guard let it = currentInter, doorPhase == 0 else { return }
        if roomAction(it) { return }
        switch it.kind {
        case "vend":
            audio?.sfx("beep", at: nil, kind: ""); audio?.sfx("can", at: nil, kind: "")
            save.drinks += 1; save.store()
            let d = rng.pick(GameModel.drinks); hud.toast("ガコン！买到了「\(d.0)」¥\(d.1)")
        case "pray":
            audio?.sfx("coin", at: nil, kind: ""); audio?.sfx("suzu", at: nil, kind: ""); audio?.sfx("clap", at: nil, kind: "")
            hud.toast("投下五元硬币（ご縁がありますように）… 摇响铃铛 …")
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.6) { [weak self] in self?.hud.toast("二拜 · 二拍手 · 一拜 —— 你的心愿已经传达给神明了。") }
        case "omikuji": drawOmikuji()
        case "ema":
            audio?.sfx("paper", at: nil, kind: "")
            hud.toast("你在绘马上写下了心愿，挂在了架子上。愿望会实现的。"); save.wishes += 1; save.store()
        case "chozuya": audio?.sfx("water", at: nil, kind: ""); hud.toast("清凉的山泉水，洗净了双手。")
        case "cat": petCat(near: it)
        case "bench": sit(at: it)
        case "pagoda": hud.toast("五重塔 — 塔身朱红，相轮直指天空。上台阶到富士見台往西看，塔与富士山同框。")
        default: hud.toast(it.label)
        }
    }
    func drawOmikuji() {
        audio?.sfx("paper", at: nil, kind: ""); save.fortunes += 1; save.store()
        var r = rng.range(0, 100), f = GameModel.fortunes[0]
        for x in GameModel.fortunes { if r < x.1 { f = x; break }; r -= x.1 }
        let good = f.2 > 0
        var lines: [(String, String)] = []
        for (k, bad, goodL) in GameModel.omi {
            let pool = f.2 < 0 ? Array(bad.dropFirst()) : (good ? goodL : goodL + bad)
            lines.append((k, rng.pick(pool)))
        }
        hud.omikuji = HUD.Omikuji(rank: f.0, poem: rng.pick(GameModel.poems), lines: lines)
        state = .modal
        if f.2 < 0 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in self?.hud.toast("抽到凶也没关系——把签纸系在旁边的绳子上，就能把坏运气留在神社。") } }
    }
    func closeModal() { hud.omikuji = nil; if state == .modal { state = .play } }
    func petCat(near it: Inter) {
        guard let i = cats.indices.min(by: { hypotf(cats[$0].x - it.x, cats[$0].z - it.z) < hypotf(cats[$1].x - it.x, cats[$1].z - it.z) }) else { return }
        cats[i].happy = 2.5
        audio?.sfx("meow", at: SIMD3(cats[i].x, cats[i].y + 0.3, cats[i].z), kind: "")
        let id = cats[i].kind + String(Int(cats[i].x.rounded()))
        if !save.cats.contains(id) {
            save.cats.insert(id); save.store()
            hud.toast("喵～ 认识了一只\(GameModel.catNames[cats[i].kind] ?? "猫") · \(save.cats.count)/\(cats.count)")
        } else { hud.toast("喵～（猫咪眯起了眼睛）", 2.2) }
    }
    func sit(at it: Inter) {
        guard let b = benches.min(by: { hypotf($0.x - it.x, $0.z - it.z) < hypotf($1.x - it.x, $1.z - it.z) }) else { return }
        let ry = Float(b.face) * .pi / 2, cs = cosf(ry).rounded(), sn = sinf(ry).rounded()
        let by = b.y ?? coll.H(b.x, b.z)
        let eye = SIMD3(b.x + 0.08 * sn, by + 1.18, b.z + 0.08 * cs)
        let d = SIMD2(sn, cs)
        player.sitting = (eye, atan2f(-d.x, -d.y))
        player.yaw = atan2f(-d.x, -d.y); player.pitch = 0.05
        tod.sitBoost = true
        hud.sitting = true
        audio?.sfx("ui", at: nil, kind: "")
    }
    func standUp() {
        guard let s = player.sitting else { return }
        player.sitting = nil; tod.sitBoost = false; hud.sitting = false
        let f = SIMD3(-sinf(s.yaw), 0, -cosf(s.yaw))
        let p = s.eye + f * 0.92
        player.pos = SIMD3(p.x, coll.groundAt(p.x, p.z, s.eye.y - 0.7), p.z); player.vel = .zero
    }
    func updateStamps() {
        stampTick += 1; if stampTick % 10 != 0 { return }
        for s in stamps where !save.stamps.contains(s.id) {
            if hypotf(player.pos.x - s.x, player.pos.z - s.z) < s.r {
                save.stamps.insert(s.id); save.store()
                hud.banner(jp: s.jp, cn: s.cn, seal: s.seal)
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.9) { [weak self] in self?.audio?.sfx("stamp", at: nil, kind: "") }
                let n = save.stamps.count
                hud.toast(n == stamps.count ? "🌸 集齐了全部 \(stamps.count) 枚印章！谢谢你走遍了桜町。" : "盖上了「\(s.jp)」的印章 · \(n)/\(stamps.count)")
                if n == stamps.count { DispatchQueue.main.asyncAfter(deadline: .now() + 5.6) { [weak self] in self?.hud.banner(jp: "満開", cn: "印章全部集齐 · 樱花满开", seal: "満開") } }
                hud.stampCount = n
                break
            }
        }
    }
    func start() {
        state = .play
        hud.showTitle = false
        hud.stampCount = save.stamps.count
        story.refreshHUD()
        if !story.st.metGrandpa {
            story.open(Story.intro(), options: []) { [weak self] in
                self?.hud.toast("左手边拖动来走路，右手边拖动来看。靠近人和东西时，点「互动」。", 6)
            }
        } else {
            hud.toast("欢迎回到桜町。", 3)
        }
    }
    /// Time presets: nil = follow the real clock
    func setTime(_ h: Float?) {
        if let h = h { tod.mode = .free; tod.hour = h; tod.speed = 1 } else { tod.mode = .real; tod.offset = 0 }
    }
}

/// Saved progress (UserDefaults).
struct SaveData: Codable {
    var stamps: Set<String> = []
    var cats: Set<String> = []
    var drinks = 0, fortunes = 0, greets = 0, wishes = 0, photos = 0
    static func load() -> SaveData {
        if let d = UserDefaults.standard.data(forKey: "sakura.save"), let s = try? JSONDecoder().decode(SaveData.self, from: d) { return s }
        return SaveData()
    }
    func store() { if let d = try? JSONEncoder().encode(self) { UserDefaults.standard.set(d, forKey: "sakura.save") } }
}

/// State shown by the SwiftUI overlay. Mutated on the main thread only (the renderer runs its frame on the main thread).
final class HUD: ObservableObject {
    struct Toast: Identifiable { let id = UUID(); let text: String; let expire: Date }
    struct Bubble: Identifiable { let id = UUID(); let jp: String; let cn: String; weak var person: Person?; var t: Float; var pos: CGPoint = .zero; var on = false }
    struct Omikuji { let rank: String; let poem: String; let lines: [(String, String)] }
    @Published var showTitle = true
    @Published var loading = true
    @Published var loadError: String?
    @Published var prompt: String?
    @Published var toasts: [Toast] = []
    @Published var bannerJP = ""
    @Published var bannerCN = ""
    @Published var bannerSeal = ""
    @Published var bannerOn = false
    final class BubbleModel: ObservableObject { @Published var list: [Bubble] = [] }
    final class StatsModel: ObservableObject { @Published var fps = 0; @Published var gpuMS = 0.0; @Published var cpuMS = 0.0; @Published var hz = 120 }
    let bubbleModel = BubbleModel()
    let stats = StatsModel()
    private var markTick = 0
    @Published var stampCount = 0
    @Published var omikuji: Omikuji?
    @Published var sitting = false
    @Published var clock = ""
    @Published var heading: Float = 0
    @Published var fps: Int = 0
    @Published var gpuMS: Double = 0
    @Published var flash = false
    // story
    @Published var coins = 0
    @Published var seals = 0
    @Published var storyOn = false
    @Published var objective: String?
    @Published var objectiveTarget: String?
    @Published var objectiveDist: Int?
    @Published var dialogue: Dialogue?
    @Published var duel: DuelController?
    @Published var pack: [Int]?
    @Published var book = false
    @Published var duelLandscape = false     // CI: lay the duel out as on a landscape iPad
    var packNew: Set<Int> = []
    let markerModel = MarkerModel()
    struct Dialogue {
        let id = UUID()
        var lines: [Line]
        var i = 0
        var options: [Option]
        var onClose: (() -> Void)?
        struct Option: Identifiable { let id = UUID(); let label: String; let action: () -> Void }
    }
    struct MarkerSource { let id: String; weak var person: Person?; let label: String; let symbol: String; let hot: Bool; let dist: Int; var at: SIMD3<Float>? = nil }
    struct Marker: Identifiable { let id: String; let label: String; let symbol: String; let hot: Bool; var pos: CGPoint; var scale: CGFloat }
    final class MarkerModel: ObservableObject { var sources: [MarkerSource] = []; @Published var list: [Marker] = [] }
    var bannerT: Float = 0
    func setPrompt(_ t: String?) { if t != prompt { prompt = t } }
    func toast(_ s: String, _ seconds: Double = 4.6) {
        toasts.append(Toast(text: s, expire: Date().addingTimeInterval(seconds)))
        if toasts.count > 4 { toasts.removeFirst(toasts.count - 4) }
    }
    func banner(jp: String, cn: String, seal: String) { bannerJP = jp; bannerCN = cn; bannerSeal = seal; bannerOn = true; bannerT = 5.2 }
    func say(_ p: Person, _ line: (String, String)) {
        var b = bubbleModel.list
        b.append(Bubble(jp: line.0, cn: line.1, person: p, t: 3.4))
        if b.count > 4 { b.removeFirst(b.count - 4) }
        bubbleModel.list = b
    }
    func tick(dt: Float) {
        if bannerT > 0 { bannerT -= dt; if bannerT <= 0 { bannerOn = false } }
        if let first = toasts.first, first.expire < Date() { let now = Date(); toasts.removeAll { $0.expire < now } }
    }
    /// Project the speakers' heads to the screen (called by the renderer once per frame).
    func updateBubbles(dt: Float, viewProj: float4x4, size: CGSize) {
        let mm = markerModel
        markTick += 1
        if (!mm.sources.isEmpty || !mm.list.isEmpty) && markTick % 2 == 0 {
            var out: [Marker] = []
            for s in mm.sources {
                guard let p = s.person, p.vis else { continue }
                let w = s.at ?? SIMD3(p.x, p.y + p.height + 0.05 - p.sit, p.z)
                let c = viewProj * SIMD4(w.x, w.y, w.z, 1)
                if c.w <= 0.3 { continue }
                let n = SIMD2(c.x / c.w, c.y / c.w)
                if abs(n.x) > 1.05 || abs(n.y) > 1.05 { continue }
                let sc = CGFloat(clampf(14 / max(4, c.w), 0.6, 1.1))
                out.append(Marker(id: s.id, label: c.w < 40 || s.hot ? s.label : "", symbol: s.symbol, hot: s.hot,
                                  pos: CGPoint(x: CGFloat(n.x * 0.5 + 0.5) * size.width, y: CGFloat(-n.y * 0.5 + 0.5) * size.height), scale: sc))
            }
            mm.list = out
        }
        guard !bubbleModel.list.isEmpty else { return }
        var list = bubbleModel.list
        for i in list.indices {
            list[i].t -= dt
            guard let p = list[i].person else { list[i].t = 0; continue }
            let c = viewProj * SIMD4(p.x, p.y + p.height - p.sit, p.z, 1)
            if c.w <= 0.01 { list[i].on = false; continue }
            let n = SIMD2(c.x / c.w, c.y / c.w)
            list[i].on = abs(n.x) < 1.1 && abs(n.y) < 1.1
            list[i].pos = CGPoint(x: CGFloat(n.x * 0.5 + 0.5) * size.width, y: CGFloat(-n.y * 0.5 + 0.5) * size.height)
        }
        list.removeAll { $0.t <= 0 }
        bubbleModel.list = list
    }
}
