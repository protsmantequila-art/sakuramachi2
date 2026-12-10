import Foundation
import UIKit
import SwiftUI
import simd

/// `-autotest`: renders a fixed set of views (used by CI on the simulator), saves them as PNGs, then plays through
/// the story screens and a duel, asking the CI script for real screenshots (with the SwiftUI overlay), and quits.
final class AutoTest {
    struct Shot { let name: String; var eye: SIMD3<Float>; let yaw: Float; let pitch: Float; let hour: Float }
    let fixedDT: Float = 1.0 / 60
    private(set) var shots: [Shot] = []
    private var idx = 0, frame = 0, waiting = false
    private weak var game: GameModel?
    private weak var renderer: Renderer?
    var current: Shot? { idx < shots.count ? shots[idx] : nil }
    static var dir: URL {
        let d = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("autotest", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }
    static func log(_ s: String) {
        let line = "\(Date().timeIntervalSince1970) \(s)\n"
        print("[sakura] " + s)
        let url = dir.appendingPathComponent("log.txt")
        if let h = try? FileHandle(forWritingTo: url) { h.seekToEndOfFile(); h.write(line.data(using: .utf8)!); try? h.close() }
        else { try? line.data(using: .utf8)?.write(to: url) }
    }
    init(game: GameModel, renderer: Renderer) {
        self.game = game; self.renderer = renderer
        func eye(_ x: Float, _ z: Float) -> SIMD3<Float> { SIMD3(x, game.coll.groundAt(x, z, 999) + 1.62, z) }
        let v = game.world.consts["VIEW_EYE"] as? [String: Any] ?? [:]
        let ve = SIMD3((v["x"] as? NSNumber)?.floatValue ?? -52, ((v["y"] as? NSNumber)?.floatValue ?? 25.6) + 1.62, (v["z"] as? NSNumber)?.floatValue ?? -178)
        let fj = game.world.consts["FUJI"] as? [String: Any] ?? [:]
        let fx = (fj["x"] as? NSNumber)?.floatValue ?? -2900, fz = (fj["z"] as? NSNumber)?.floatValue ?? -370
        let fujiYaw = atan2f(-(fx - ve.x), -(fz - ve.z))
        let dia = ((game.world.consts["DIAMOND"] as? [String: Any])?["hour"] as? NSNumber)?.floatValue ?? 17.4
        shots = [
            Shot(name: "01_river_noon", eye: eye(66.4, 4), yaw: 0.05, pitch: 0.03, hour: 12.5),
            Shot(name: "02_fuji_view", eye: ve, yaw: fujiYaw + 0.25, pitch: 0.06, hour: 15.0),
            Shot(name: "03_dankazura_morning", eye: eye(0, 30), yaw: 0, pitch: 0.04, hour: 8.5),
            Shot(name: "04_diamond_fuji", eye: ve, yaw: fujiYaw, pitch: 0.05, hour: dia - 0.05),
            Shot(name: "05_shotengai_evening", eye: eye(-40, 20), yaw: .pi / 2, pitch: 0.02, hour: 18.6),
            Shot(name: "06_river_night", eye: eye(67, -60), yaw: 0.1, pitch: 0.05, hour: 21.0),
            Shot(name: "07_crossing_sea", eye: eye(9, 70), yaw: .pi, pitch: -0.02, hour: 16.8),
            Shot(name: "08_shrine", eye: eye(0, -140), yaw: 0, pitch: 0.12, hour: 10.0),
        ]
        // the rooms you can walk into
        func room(_ id: String) -> Room? { game.rooms.first { $0.id == id } }
        if let r = room("soba") { shots.append(Shot(name: "09_soba_noon", eye: r.spawn + SIMD3(0.9, 1.62, -0.3), yaw: 0.1, pitch: -0.1, hour: 12.5)) }
        if let r = room("home") { shots.append(Shot(name: "10_home_night", eye: r.c + SIMD3(0.6, 1.82, 2.0), yaw: 0.28, pitch: -0.2, hour: 20.5)) }
        if let r = room("amami") { shots.append(Shot(name: "11_amami", eye: r.spawn + SIMD3(0, 1.62, -0.2), yaw: 0, pitch: -0.08, hour: 15.5)) }
        if let r = room("konbini") { shots.append(Shot(name: "12_konbini_evening", eye: r.spawn + SIMD3(1.5, 1.62, -0.4), yaw: -0.35, pitch: -0.08, hour: 19.0)) }
        game.state = .play
        game.hud.showTitle = false
        game.story.refreshHUD()
        renderer.fadeT = 0
        renderer.onCapture = { [weak self] img in self?.save(img) }
        AutoTest.log("autotest start: \(shots.count) shots, rt=\(renderer.rt != nil), people=\(game.people.list.count)")
    }
    func step(game: GameModel, renderer: Renderer) {
        guard let s = current else { return }
        if waiting { return }
        frame += 1
        if frame == 1 {
            game.setTime(s.hour); game.tod.speed = 0
            game.player.pos = SIMD3(s.eye.x, s.eye.y - 1.62, s.eye.z)
        }
        if frame == 50 { renderer.captureNext = true; waiting = true }
    }
    private func save(_ img: UIImage) {
        guard let s = current else { return }
        if let d = img.pngData() { try? d.write(to: AutoTest.dir.appendingPathComponent(s.name + ".png")) }
        AutoTest.log("saved \(s.name)")
        idx += 1; frame = 0; waiting = false
        if idx >= shots.count {
            renderer?.onCapture = nil
            Task { @MainActor in await self.storyTests() }
        }
    }

    // MARK: story and duel screens
    /// Ask the CI script for a simulator screenshot and wait until it has been taken.
    private func screenshot(_ name: String) async {
        let req = AutoTest.dir.appendingPathComponent("req_" + name)
        try? Data().write(to: req)
        for _ in 0..<240 {
            try? await Task.sleep(nanoseconds: 250_000_000)
            if !FileManager.default.fileExists(atPath: req.path) { AutoTest.log("screenshot \(name)"); return }
        }
        try? FileManager.default.removeItem(at: req)
        AutoTest.log("screenshot \(name) timed out")
    }
    private func wait(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }
    private func stand(_ g: GameModel, at x: Float, _ z: Float, facing tx: Float, _ tz: Float) {
        g.player.pos = SIMD3(x, g.coll.groundAt(x, z, 999), z)
        g.player.vel = .zero
        g.player.yaw = atan2f(-(tx - x), -(tz - z)); g.player.pitch = -0.02
    }
    @MainActor private func storyTests() async {
        guard let g = game, let r = renderer else { return }
        DuelSim.run()
        let story = g.story!
        // a fresh story
        story.st = StoryState()
        story.refreshHUD()
        g.setTime(15.5); g.tod.speed = 0
        await screenshot("00_warmup")
        // 1. walking up to grandpa's shop: markers and the objective line
        stand(g, at: -66.9, 22.5, facing: -66.9, 16.4)
        await wait(2.5)
        await screenshot("09_grandpa_shop")
        // 1b. through the door into the shop, grandpa behind the counter
        if let i = g.rooms.firstIndex(where: { $0.id == "soba" }) {
            g.placeInside(i)
            await wait(2.5)
            await screenshot("09b_soba_inside")
            let c = g.rooms[i].c
            stand(g, at: c.x + 0.6, c.z - 1.15, facing: c.x + 0.6, c.z - 2.95)
            AutoTest.log("in the shop: room \(g.roomIdx.map { g.rooms[$0].id } ?? "none"), prompt \(g.hud.prompt ?? "-")")
        } else {
            AutoTest.log("no soba room")
            stand(g, at: -66.9, 19.2, facing: -66.9, 16.4)
        }
        // 2. the first conversation
        story.talkStory("genzo")
        await wait(2.6)
        await screenshot("10_dialogue")
        story.nextLine(); story.nextLine(); story.nextLine()
        await wait(2.4)
        await screenshot("11_dialogue_choice")
        // 3. the tutorial duel
        story.startDuel(Story.byID["genzo"]!, tutorial: true)
        await wait(4.0)
        await screenshot("12_duel_start")
        if let d = g.hud.duel {
            if let i = d.view.side[0].hand.firstIndex(where: { CardDB.card($0.card).kind == .spirit }) { d.tapHand(i) }
            await wait(0.8)
            await screenshot("13_duel_select")
            g.hud.duelLandscape = true
            await wait(1.2)
            await screenshot("13b_duel_landscape")
            g.hud.duelLandscape = false
            d.mode = .none; d.selHand = nil
            d.autoplay = true
            d.advance()
            await wait(22)
            await screenshot("14_duel_mid")
            for _ in 0..<160 { if d.result != nil { break }; await wait(1) }
            await wait(1.2)
            await screenshot("15_duel_result")
            AutoTest.log("tutorial duel: \(d.result.map { $0 ? "won" : "lost" } ?? "unfinished") in \(d.view.turn) turns, LP \(d.view.side[0].lp)/\(d.view.side[1].lp)")
            d.onFinish?(d.result ?? true)
            await wait(1.5)
            await screenshot("16_after_duel")
            for _ in 0..<40 where g.hud.dialogue != nil { story.nextLine(); await wait(0.15) }
        }
        // 4. a pack at the shop
        var s = story.st; s.coins = 500; s.tutorialDone = true; story.st = s
        story.buyPack()
        await wait(1.5)
        await screenshot("17_pack")
        story.closePack()
        for _ in 0..<20 where g.hud.dialogue != nil { story.nextLine(); await wait(0.1) }
        g.hud.dialogue = nil; g.state = .play
        // 4b. grandpa's house: the futon and the desk
        if let i = g.rooms.firstIndex(where: { $0.id == "home" }) {
            g.setTime(19.5); g.tod.speed = 0
            g.placeInside(i)
            let c = g.rooms[i].c
            stand(g, at: c.x - 1.6, c.z + 1.2, facing: c.x - 2.7, c.z + 1.4)
            await wait(2.5)
            await screenshot("17b_home")
            g.setTime(15.5); g.tod.speed = 0
        }
        // 5. a keeper on the bridge, seen from the street
        s = story.st; s.seals = ["春之花印", "虫之花印"]; s.beaten = ["genzo", "kenta", "koharu"]; story.st = s; story.refreshHUD()
        stand(g, at: 80.8, -49.6, facing: 76.5, -50)
        await wait(2.5)
        await screenshot("18_bridge_keeper")
        // 6. the notebook
        BookView.initialTab = 0
        g.hud.book = true
        await wait(2)
        await screenshot("19_book_seals")
        g.hud.book = false
        await wait(1)
        BookView.initialTab = 1
        g.hud.book = true
        await wait(2)
        await screenshot("20_book_deck")
        g.hud.book = false
        await wait(1)
        BookView.initialTab = 3
        g.hud.book = true
        await wait(2)
        await screenshot("20b_book_map")
        g.hud.book = false
        await wait(1)
        // 7. the goddess under the old tree at night
        s = story.st; s.seals = Story.keepers.compactMap { Story.byID[$0]?.seal }; s.beaten = Set(Story.keepers + ["genzo"]); story.st = s; story.refreshHUD()
        g.setTime(21); g.tod.speed = 0
        stand(g, at: 24, -149.5, facing: 24, -154)
        await wait(3)
        await screenshot("21_night_tree")
        _ = r
        try? "done".data(using: .utf8)?.write(to: AutoTest.dir.appendingPathComponent("done"))
        AutoTest.log("autotest done")
        await wait(0.5)
        exit(0)
    }
}

/// Plays AI against AI with every deck in the game to catch stalls and lopsided decks.
enum DuelSim {
    static func run() {
        let decks: [(String, [Int])] = Story.cast.map { ($0.id, $0.deck) } + [("starter", Story.starterDeck)]
        var r = Rng(1)
        var wins = [0, 0], turns = 0, stalls = 0, maxTurns = 0, events = 0
        var deckW: [String: (Int, Int)] = [:]
        let t0 = Date()
        let n = 400
        for i in 0..<n {
            let a = r.pick(decks), b = r.pick(decks)
            let la = Int(r.next() * 4), lb = Int(r.next() * 4)
            let d = Duel(names: ("A", "B"), decks: (a.1, b.1), ai: (DuelAI(level: la, seed: UInt32(i * 3 + 1)), DuelAI(level: lb, seed: UInt32(i * 7 + 2))), first: i % 2, seed: UInt32(i + 100))
            var steps = 0
            while d.s.winner == nil && steps < 4000 { if !d.aiStep() { _ = d.perform(d.s.cur, .endTurn) }; steps += 1 }
            if let w = d.s.winner {
                wins[w] += 1
                let (wn, ln) = w == 0 ? (a.0, b.0) : (b.0, a.0)
                deckW[wn, default: (0, 0)].0 += 1; deckW[ln, default: (0, 0)].1 += 1
            } else { stalls += 1 }
            turns += d.s.turn; maxTurns = max(maxTurns, d.s.turn); events += d.log.count
        }
        AutoTest.log("duel sim: \(n) games in \(String(format: "%.2f", Date().timeIntervalSince(t0)))s, wins A/B \(wins), avg turns \(turns / n), max \(maxTurns), avg events \(events / n), stalls \(stalls)")
        AutoTest.log("deck record (won/lost): " + deckW.sorted { $0.key < $1.key }.map { "\($0.key) \($0.value.0)/\($0.value.1)" }.joined(separator: ", "))
        // levels: a level-3 AI against level 0 with the same deck
        var lv = [0, 0]
        for i in 0..<120 {
            let d = Duel(names: ("A", "B"), decks: (Story.starterDeck, Story.starterDeck), ai: (DuelAI(level: 0, seed: UInt32(i)), DuelAI(level: 3, seed: UInt32(i + 9))), first: i % 2, seed: UInt32(i * 13))
            var steps = 0
            while d.s.winner == nil && steps < 4000 { if !d.aiStep() { _ = d.perform(d.s.cur, .endTurn) }; steps += 1 }
            if let w = d.s.winner { lv[w] += 1 }
        }
        AutoTest.log("level 0 vs level 3 (same deck): \(lv)")
    }
}
