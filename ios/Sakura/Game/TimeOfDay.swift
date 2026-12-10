import Foundation
import simd

/// Sun & moon from the real clock (latitude 35.3°, mid-April), and the sky/light palette — ports of sunAt/samplePalette/updateTOD.
final class TimeOfDay {
    enum Mode { case real, free }
    var mode: Mode = .real
    var hour: Float = 12
    var offset: Float = 0
    var speed: Float = 1
    var sitBoost = false
    private(set) var sunDir = SIMD3<Float>(0, 1, 0)
    private(set) var moonDir = SIMD3<Float>(0, -1, 0)
    private(set) var lightDir = SIMD3<Float>(0, 1, 0)
    private(set) var elev: Float = 0
    private(set) var night: Float = 0
    private(set) var lightsOn: Float = 0
    private(set) var lightCol = SIMD3<Float>(1, 1, 1)
    private(set) var lightI: Float = 0
    private(set) var pal: [[Float]] = []
    private var keys: [[Any]] = []

    init(keys: [[Any]]) { self.keys = keys; update(dt: 0) }

    static func realHour() -> Float {
        let c = Calendar.current.dateComponents([.hour, .minute, .second], from: Date())
        return Float(c.hour ?? 12) + Float(c.minute ?? 0) / 60 + Float(c.second ?? 0) / 3600
    }
    static func sunAt(_ hour: Float) -> (SIMD3<Float>, Float) {
        let deg = Float.pi / 180, lat = 35.3 * deg, dec = 10.5 * deg, H = (hour - 12) / 24 * TAU
        let el = asinf(sinf(lat) * sinf(dec) + cosf(lat) * cosf(dec) * cosf(H))
        let A = atan2f(sinf(H), cosf(H) * sinf(lat) - tanf(dec) * cosf(lat)), az = A + .pi
        return (SIMD3(sinf(az) * cosf(el), sinf(el), -cosf(az) * cosf(el)), el / deg)
    }
    /// Each palette entry as a flat [Float] list: scalars are 1 long, colours 3 long.
    private func sample(_ e: Float) -> [[Float]] {
        func row(_ k: [Any]) -> [[Float]] { k.map { v in (v as? [NSNumber])?.map { $0.floatValue } ?? [((v as? NSNumber)?.floatValue ?? 0)] } }
        guard keys.count >= 2 else { return [] }
        var i = 0
        while i < keys.count - 2, e > (row(keys[i + 1])[0][0]) { i += 1 }
        let A = row(keys[i]), B = row(keys[i + 1]), t = clampf((e - A[0][0]) / (B[0][0] - A[0][0]), 0, 1)
        return zip(A, B).map { a, b in zip(a, b).map { lerpf($0, $1, t) } }
    }
    func c3(_ i: Int) -> SIMD3<Float> { guard i < pal.count, pal[i].count >= 3 else { return .zero }; return SIMD3(pal[i][0], pal[i][1], pal[i][2]) }
    func s1(_ i: Int) -> Float { guard i < pal.count, !pal[i].isEmpty else { return 0 }; return pal[i][0] }

    func update(dt: Float) {
        if mode == .real { hour = fmodf(fmodf(TimeOfDay.realHour() + offset, 24) + 24, 24) }
        else { hour = fmodf(fmodf(hour + dt * speed / 3600, 24) + 24, 24) }
        if sitBoost { if mode == .real { offset += dt * 240 / 3600 } else { hour += dt * 240 / 3600 } }
        let (s, e) = TimeOfDay.sunAt(hour); sunDir = s; elev = e
        moonDir = simd_normalize(SIMD3(-s.x, abs(s.y) * 0.75 + 0.18, -s.z + 0.25))
        pal = sample(e)
        night = smoothstepf(1, -9, e)
        if e > -3 { lightDir = sunDir; lightI = s1(5) * smoothstepf(-3, 1.5, e); lightCol = c3(4) }
        else { lightDir = moonDir; lightI = 0.42 * smoothstepf(-3, -9, e); lightCol = SIMD3(0.35, 0.47, 0.85) }
        lightsOn = smoothstepf(5, -2.5, e)
    }
    func fill(_ F: inout FrameU, camForward: SIMD3<Float>) {
        F.lightDir = SIMD4(lightDir, lightI)
        F.lightCol = SIMD4(lightCol * (lightI / Float.pi * 1.15), night)
        F.sunDir = SIMD4(sunDir, lightsOn)
        F.moonDir = SIMD4(moonDir, 0.56)
        F.zen = SIMD4(c3(1), 0); F.hor = SIMD4(c3(2), 0); F.horS = SIMD4(c3(3), 0)
        F.sunC = SIMD4(c3(4), s1(12) * 0.85)
        F.cloudL = SIMD4(c3(6), 0); F.cloudS = SIMD4(c3(7), 0)
        F.ground = SIMD4(c3(8) * 0.35, 0)
        F.amb = SIMD4(c3(10), s1(11))
        // fog tinted toward the sun when looking that way
        var fw = SIMD2(camForward.x, camForward.z); let fl = simd_length(fw); if fl > 1e-4 { fw /= fl }
        let sl = max(1e-3, simd_length(SIMD2(sunDir.x, sunDir.z)))
        let f = powf(max(0, (fw.x * sunDir.x + fw.y * sunDir.z) / sl), 2) * 0.6
        let fogC = simd_mix(c3(8), simd_mix(c3(2), c3(3), SIMD3(repeating: 0.8)), SIMD3(repeating: f * 0.7))
        F.fog = SIMD4(fogC, s1(9))
        F.misc = SIMD4(lightsOn * 0.32, lightsOn, lightsOn * 1.7, 0.15 + lightsOn * 5.5)
    }
}
