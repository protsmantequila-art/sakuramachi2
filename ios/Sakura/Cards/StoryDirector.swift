import Foundation
import SwiftUI
import simd

/// Runs the story: places the characters, talks, starts duels, hands out rewards and keeps the progress.
final class StoryDirector: ObservableObject {
    unowned let game: GameModel
    @Published var st: StoryState { didSet { store() } }
    let speech = Speech()
    private(set) var npcs: [String: Person] = [:]
    private var rng = Rng(UInt32(truncatingIfNeeded: Int(Date().timeIntervalSince1970 * 7)))
    private var markT: Float = 0
    private var talking: String?
    private var pendingDuel: (Duelist, Bool)?

    init(game: GameModel) {
        self.game = game
        if let d = UserDefaults.standard.data(forKey: "sakura.story"), let s = try? JSONDecoder().decode(StoryState.self, from: d) { st = s } else { st = StoryState() }
        for d in Story.cast {
            let y = game.coll.groundAt(d.place.x, d.place.y, 999)
            let p = game.people.addStory(id: d.id, kind: d.kind, cols: d.cols, x: d.place.x, y: y, z: d.place.y, yaw: d.yaw, lines: [])
            if d.id == "genzo" { p.scale = 0.95 }
            if d.id == "matsuda" { p.scale = 1.06 }
            if d.id == "ekicho" { p.scale = 1.02 }
            npcs[d.id] = p
        }
        game.people.onSpeak = { [weak self] p, text in
            guard let self = self else { return }
            let v = Speech.townVoice(p.kind)
            self.speech.say(text, pitch: v.pitch, rate: v.rate, isMale: v.male)
        }
        // (the HUD is filled in on the main thread by GameModel.start)
    }
    private func store() { if let d = try? JSONEncoder().encode(st) { UserDefaults.standard.set(d, forKey: "sakura.story") } }
    var hud: HUD { game.hud }
    var night: Bool { let h = game.tod.hour; return h >= 18.8 || h < 4.5 }

    // MARK: per frame
    func update(dt: Float) {
        // the goddess only stands under the old tree at night, once she has something to answer
        if let s = npcs["sakuya"] { s.hidden = !(night && (st.seals.count >= 8 || st.finished)) }
        // the rival turns up once you have four seals
        if let r = npcs["ren"] { r.hidden = st.seals.count < 4 && !st.beaten.contains("ren") }
        markT -= dt
        if markT <= 0 { markT = 0.25; refreshMarkers() }
    }
    private var warmed = false
    func refreshHUD() {
        if !warmed { warmed = true; speech.warmUp() }
        hud.coins = st.coins
        hud.seals = st.seals.count
        hud.storyOn = st.tutorialDone
        let o = Story.objective(st)
        hud.objective = o.text
        hud.objectiveTarget = o.target
    }
    private func refreshMarkers() {
        let pl = game.player.pos
        var src: [HUD.MarkerSource] = []
        let here = game.roomIdx
        for d in Story.cast {
            guard let p = npcs[d.id], p.vis, !p.hidden else { continue }
            // someone in a room shows over its door while you are outside, and not at all from another room
            let q = SIMD3(p.x, p.y, p.z), there = game.roomOf(q)
            var at: SIMD3<Float>?
            if there != here {
                guard here == nil, let r = there else { continue }
                at = game.rooms[r].outside + SIMD3(0, 2.9, 0)
            }
            let dist = at.map { hypotf($0.x - pl.x, $0.z - pl.z) } ?? hypotf(p.x - pl.x, p.z - pl.z)
            let target = hud.objectiveTarget == d.id
            if dist > (target ? 140 : 60) { continue }
            var sym = "⚔"
            if st.beaten.contains(d.id) { sym = "✓" }
            else if d.id == "genzo" { sym = st.tutorialDone ? "🍡" : "❗" }
            else if st.seals.count < d.needSeals || !st.tutorialDone { sym = "🔒" }
            if target { sym = "❗" }
            src.append(HUD.MarkerSource(id: d.id, person: p, label: at != nil ? "\(d.name) · 店里" : d.name, symbol: sym, hot: target, dist: Int(dist), at: at))
        }
        // townspeople who want to play
        if st.tutorialDone {
            for p in game.people.list where p.challenger && p.vis && p.storyID == nil && here == nil {
                let dist = hypotf(p.x - pl.x, p.z - pl.z)
                if dist < 14 { src.append(HUD.MarkerSource(id: "c\(ObjectIdentifier(p).hashValue)", person: p, label: "", symbol: "🃏", hot: false, dist: Int(dist))) }
            }
        }
        hud.markerModel.sources = src
        if let t = hud.objectiveTarget, let p = npcs[t] {
            let d = Int(game.walkDist(to: SIMD3(p.x, p.y, p.z)))
            if hud.objectiveDist != d { hud.objectiveDist = d }
        } else if hud.objectiveDist != nil { hud.objectiveDist = nil }
    }

    // MARK: talking
    func isStory(_ p: Person) -> Bool { p.storyID != nil }
    func promptFor(_ p: Person) -> String {
        if let id = p.storyID, let d = Story.byID[id] { return "和\(d.name)说话" }
        return p.challenger && st.tutorialDone ? "打招呼 · 🃏" : "打招呼"
    }
    func talk(to p: Person) {
        if let id = p.storyID { talkStory(id); return }
        // an ordinary townsperson who plays cards
        game.people.greet(p)
        guard p.challenger, st.tutorialDone else { return }
        game.people.hold(p, 30)
        let foe = casualFoe(p)
        let jp = ["式神札、やる？", "ねえ、一回勝負しよ！", "カード持ってる？ 勝負だ！"][Int(rng.next() * 3) % 3]
        let line = Line(who: "", cn: "「\(jp)」——\(foe.name)想和你来一局式神札。", jp: nil)
        open([line], options: [
            .init(label: "对战（奖金 60 元）") { [weak self] in self?.startDuel(foe, tutorial: false) },
            .init(label: "下次吧") { [weak self] in self?.game.people.hold(p, 0.5) },
        ])
    }
    private func casualFoe(_ p: Person) -> Duelist {
        var r = Rng(UInt32(truncatingIfNeeded: Int(p.x * 131 + p.z * 17) & 0xffffff) &+ UInt32(st.wins))
        let spirits = CardDB.all.filter { $0.kind == .spirit && $0.rarity <= 1 && $0.level <= 6 }
        var deck: [Int] = []
        while deck.count < 14 { let c = r.pick(spirits); if deck.filter({ $0 == c.id }).count < 2 { deck.append(c.id) } }
        deck += [101, 105, 106, r.pick([109, 110, 107])]
        deck += [201, r.pick([202, 203, 205])]
        let name = p.kind == "kid" ? "公园的小朋友" : p.kind == "schoolgirl" ? "放学的女高中生" : "放学的男高中生"
        let icon = p.kind == "kid" ? "🧒" : p.kind == "schoolgirl" ? "👧" : "👦"
        return Duelist(id: "casual", name: name, title: "", icon: icon, kind: p.kind, cols: [], level: p.kind == "kid" ? 0 : 1, deck: deck, seal: nil, reward: [],
                       coins: 60, needSeals: 0, place: .zero, yaw: 0, placeHint: "", voice: (1.3, 0.5))
    }
    func talkStory(_ id: String) {
        guard let d = Story.byID[id] else { return }
        if let p = npcs[id] { game.people.hold(p, 600) }
        talking = id
        if id == "genzo" && !st.metGrandpa { st.metGrandpa = true; refreshHUD() }
        let t = Story.talk(id, st, night: night)
        var opts: [HUD.Dialogue.Option] = []
        if id == "genzo" && st.tutorialDone {
            opts.append(.init(label: "买卡包（100 元）") { [weak self] in self?.buyPack() })
            opts.append(.init(label: "打开札帖") { [weak self] in self?.endTalk(); self?.hud.book = true })
        }
        if t.duel, let label = t.ask {
            let tutorial = id == "genzo" && !st.tutorialDone
            if st.tutorialDone || tutorial {
                opts.insert(.init(label: label) { [weak self] in self?.startDuel(d, tutorial: tutorial) }, at: 0)
            } else {
                // keepers only duel once grandpa has given you a deck
                open(t.lines + [Line(who: id, cn: "咦，你还没有卡组？先去商店街找源三爷爷吧。")], options: []); return
            }
        }
        if !opts.isEmpty { opts.append(.init(label: id == "genzo" ? "再见" : "下次吧") { [weak self] in self?.endTalk() }) }
        open(t.lines, options: opts)
    }
    func open(_ lines: [Line], options: [HUD.Dialogue.Option], onClose: (() -> Void)? = nil) {
        guard !lines.isEmpty else { onClose?(); return }
        game.state = .modal
        hud.setPrompt(nil)
        hud.dialogue = HUD.Dialogue(lines: lines, options: options, onClose: onClose)
        speak(lines[0])
    }
    func speak(_ l: Line) {
        if let p = npcs[l.who] { p.mouthT = min(5, Float(l.cn.count) * 0.055 + 0.3) }
        guard let jp = l.jp else { return }
        if let d = Story.byID[l.who] { speech.say(jp, pitch: d.voice.pitch, rate: d.voice.rate, isMale: Speech.maleIDs.contains(d.id)) }
        else { speech.say(jp, pitch: 1.1, rate: 0.5) }
    }
    /// Advance the dialogue (tap). Returns when the conversation ends.
    func nextLine() {
        guard var d = hud.dialogue else { return }
        if d.i + 1 < d.lines.count {
            d.i += 1; hud.dialogue = d
            speak(d.lines[d.i])
            game.audio?.sfx("select", at: nil, kind: "")
        } else if d.options.isEmpty {
            let cb = d.onClose
            endTalk()
            cb?()
        }
    }
    func choose(_ o: HUD.Dialogue.Option) {
        game.audio?.sfx("ui", at: nil, kind: "")
        hud.dialogue = nil
        o.action()
        if hud.dialogue == nil && hud.duel == nil && hud.pack == nil && !hud.book { endTalk() }
    }
    func endTalk() {
        hud.dialogue = nil
        if let id = talking, let p = npcs[id] { game.people.hold(p, 1.5) }
        talking = nil
        if hud.duel == nil && hud.pack == nil { game.state = .play }
    }

    // MARK: duels
    func startDuel(_ d: Duelist, tutorial: Bool) {
        if st.collection.isEmpty || tutorial && st.deck.isEmpty {
            for c in Story.starterDeck { st.add(c) }
            st.deck = Story.starterDeck
        }
        let deck = st.deckValid ? st.deck : Story.starterDeck
        let seed = UInt32(truncatingIfNeeded: Int(Date().timeIntervalSince1970 * 1000) & 0x7fffffff)
        let first = tutorial ? 0 : (rng.chance(0.5) ? 0 : 1)
        let duel = Duel(names: ("你", d.name), decks: (deck, d.deck), ai: (nil, DuelAI(level: d.level, seed: seed &+ 7)), first: first, seed: seed)
        let ctl = DuelController(duel: duel, foe: d, tutorial: tutorial)
        ctl.audio = game.audio
        ctl.speech = speech
        ctl.onFinish = { [weak self] won in self?.endDuel(d, won: won) }
        game.state = .modal
        hud.dialogue = nil
        hud.setPrompt(nil)
        game.audio?.duck(true)
        game.renderer?.paused = true
        withAnimation(.easeInOut(duration: 0.35)) { hud.duel = ctl }
        ctl.start()
    }
    func endDuel(_ d: Duelist, won: Bool) {
        hud.duel?.stop()
        game.renderer?.paused = false
        game.audio?.duck(false)
        withAnimation(.easeInOut(duration: 0.35)) { hud.duel = nil }
        var s = st
        let first = won && d.id != "casual" && !s.beaten.contains(d.id)
        var lines = d.id == "casual" ? [] : Story.afterDuel(d.id, won: won, first: first)
        var sealGained: String?
        if won {
            s.wins += 1
            let coins = d.id == "casual" ? d.coins : (first ? d.coins : max(80, d.coins / 4))
            s.coins += coins
            var got = ["\(coins) 元"]
            if first {
                s.beaten.insert(d.id)
                for c in d.reward { s.add(c); got.append("「\(CardDB.card(c).jp)」") }
                if let seal = d.seal, !s.seals.contains(seal) { s.seals.append(seal); sealGained = seal }
                if d.id == "genzo" { s.tutorialDone = true }
                if d.id == "sakuya" { s.finished = true }
            } else if d.id != "casual", rng.chance(0.35), let c = d.deck.filter({ CardDB.card($0).rarity <= 1 }).randomElement() {
                s.add(c); got.append("「\(CardDB.card(c).jp)」")
            }
            lines.append(Line(who: "", cn: "获得：" + got.joined(separator: "、")))
        } else {
            s.losses += 1; s.coins += 30
            lines.append(Line(who: "", cn: "获得：30 元（参与奖）"))
        }
        st = s
        refreshHUD()
        let finishedNow = first && d.id == "sakuya"
        open(lines, options: []) { [weak self] in
            guard let self = self else { return }
            if let seal = sealGained {
                self.hud.banner(jp: seal, cn: "花印 \(self.st.seals.count)/8", seal: "花印")
                self.game.audio?.sfx("stamp", at: nil, kind: "")
                if self.st.seals.count == 4 { self.hud.toast("听说一之鸟居那边，来了一个从东京来的少年……", 6) }
                if self.st.seals.count == 8 { self.hud.toast("八枚花印都亮起来了。夜里去神社旁的千年樱吧。", 7) }
            }
            if finishedNow { self.ending() }
        }
    }
    private func ending() {
        hud.banner(jp: "満開", cn: "千年樱 · 满开", seal: "春")
        game.audio?.sfx("win", at: nil, kind: "")
        DispatchQueue.main.asyncAfter(deadline: .now() + 5.5) { [weak self] in
            self?.open([
                Line(who: "", cn: "那一夜，千年樱开满了花。花瓣落在河面上，一直流到了海里。"),
                Line(who: "", cn: "第二天，镇上的人都来到神社看花。小春、健太、大吾、松田会长、驿长、阿留婆婆、澪，还有蓮。"),
                Line(who: "", cn: "爷爷笑着说：「桜町的春天，又回来了。」"),
                Line(who: "", cn: "—— 桜町 · 完 ——  谢谢你玩到这里。小镇的生活还在继续，随时回来散步、对战吧。"),
            ], options: [])
        }
    }

    // MARK: shop
    func buyPack() {
        guard st.coins >= 100 else {
            open([Line(who: "genzo", cn: "钱不够哦。去和镇上的人对战，赚点零花钱再来吧。", jp: "おや、足りないねえ。")], options: [])
            return
        }
        var s = st
        s.coins -= 100; s.packs += 1
        let cards = CardDB.openPack(&rng)
        let fresh = Set(cards.filter { !s.seenCards.contains($0) })
        for c in cards { s.add(c) }
        st = s
        refreshHUD()
        game.state = .modal
        game.audio?.sfx("paper", at: nil, kind: "")
        hud.packNew = fresh
        withAnimation(.spring()) { hud.pack = cards }
    }
    func closePack() {
        withAnimation(.easeIn(duration: 0.2)) { hud.pack = nil }
        if talking == "genzo" { talkStory("genzo") } else { game.state = .play }
    }
    func closeBook() {
        hud.book = false
        if hud.dialogue == nil && hud.duel == nil && hud.pack == nil { game.state = .play }
    }
}
