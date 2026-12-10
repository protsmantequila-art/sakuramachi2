import AVFoundation

/// Short Japanese lines spoken by the town's people with the system voice — only when you talk to them.
final class Speech {
    private let synth = AVSpeechSynthesizer()
    private let female: AVSpeechSynthesisVoice?
    private let male: AVSpeechSynthesisVoice?
    var enabled = true
    init() {
        let ja = AVSpeechSynthesisVoice.speechVoices().filter { $0.language == "ja-JP" }
        let best = { (vs: [AVSpeechSynthesisVoice]) in vs.max { $0.quality.rawValue < $1.quality.rawValue } }
        let f = best(ja.filter { $0.gender != .male }) ?? AVSpeechSynthesisVoice(language: "ja-JP")
        female = f
        male = best(ja.filter { $0.gender == .male })
    }
    /// Load the voice before the first line is needed (the first utterance otherwise stalls a frame or two).
    func warmUp() {
        guard let v = female else { return }
        let u = AVSpeechUtterance(string: "。"); u.voice = v; u.volume = 0
        synth.speak(u)
    }
    /// `pitch` is tuned for the female voice; a real male voice (if installed) is used for men at a natural pitch.
    func say(_ text: String, pitch: Float, rate: Float = 0.5, isMale: Bool = false, volume: Float = 0.85) {
        guard enabled, !text.isEmpty else { return }
        var v = female, p = pitch
        if isMale, let m = male { v = m; p = min(1.25, max(0.8, pitch + 0.25)) }
        guard let voice = v else { return }
        if synth.isSpeaking { synth.stopSpeaking(at: .immediate) }
        let u = AVSpeechUtterance(string: text)
        u.voice = voice
        u.pitchMultiplier = min(2, max(0.5, p))
        u.rate = min(AVSpeechUtteranceMaximumSpeechRate, max(AVSpeechUtteranceMinimumSpeechRate, rate))
        u.volume = volume
        synth.speak(u)
    }
    func stop() { if synth.isSpeaking { synth.stopSpeaking(at: .immediate) } }

    static let maleIDs: Set<String> = ["genzo", "kenta", "daigo", "matsuda", "ekicho", "ren"]
    /// Voice for an ordinary townsperson of a body type.
    static func townVoice(_ kind: String) -> (pitch: Float, rate: Float, male: Bool) {
        switch kind {
        case "kid": return (1.6, 0.52, false)
        case "schoolgirl": return (1.3, 0.52, false)
        case "schoolboy": return (1.0, 0.5, true)
        case "woman", "woman2", "miko": return (1.12, 0.5, false)
        case "elder": return (0.88, 0.44, false)
        case "clerk": return (1.08, 0.53, false)
        default: return (0.75, 0.48, true)
        }
    }
}
