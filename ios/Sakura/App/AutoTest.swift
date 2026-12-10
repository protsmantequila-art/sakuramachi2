import Foundation
import UIKit
import simd

/// `-autotest`: renders a fixed set of views (used by CI on the simulator), saves them as PNGs and quits.
final class AutoTest {
    struct Shot { let name: String; var eye: SIMD3<Float>; let yaw: Float; let pitch: Float; let hour: Float }
    let fixedDT: Float = 1.0 / 60
    private(set) var shots: [Shot] = []
    private var idx = 0, frame = 0, waiting = false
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
        game.state = .play
        game.hud.showTitle = false
        renderer.fadeT = 0
        renderer.onCapture = { [weak self] img in self?.save(img) }
        AutoTest.log("autotest start: \(shots.count) shots, rt=\(renderer.rt != nil)")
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
            try? "done".data(using: .utf8)?.write(to: AutoTest.dir.appendingPathComponent("done"))
            AutoTest.log("autotest done")
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { exit(0) }
        }
    }
}
