import Foundation
import AVFoundation
import simd
import os

/// Synthesized soundscape (port of 12_audio.js): wind, river, sea, crowd murmur, footsteps, bells, birds and the
/// generative koto music. One AVAudioSourceNode renders every voice; a second one feeds the hall reverb.
final class AudioEngine {
    // ---------------------------------------------------------------- voices (fixed pool, rendered on the audio thread)
    enum Wave: Int32 { case sine, triangle, square, saw }
    enum FType: Int32 { case none, lowpass, highpass, bandpass }
    struct Biquad {
        var b0: Float = 1, b1: Float = 0, b2: Float = 0, a1: Float = 0, a2: Float = 0, z1: Float = 0, z2: Float = 0
        mutating func set(_ type: FType, _ f: Float, _ q: Float, _ sr: Float) {
            let w = 2 * Float.pi * min(f, sr * 0.45) / sr, cw = cosf(w), sw = sinf(w), alpha = sw / (2 * max(q, 0.05))
            var nb0: Float = 1, nb1: Float = 0, nb2: Float = 0
            let a0 = 1 + alpha
            switch type {
            case .lowpass: nb0 = (1 - cw) / 2; nb1 = 1 - cw; nb2 = (1 - cw) / 2
            case .highpass: nb0 = (1 + cw) / 2; nb1 = -(1 + cw); nb2 = (1 + cw) / 2
            case .bandpass: nb0 = alpha; nb1 = 0; nb2 = -alpha
            case .none: b0 = 1; b1 = 0; b2 = 0; a1 = 0; a2 = 0; return
            }
            b0 = nb0 / a0; b1 = nb1 / a0; b2 = nb2 / a0; a1 = -2 * cw / a0; a2 = (1 - alpha) / a0
        }
        @inline(__always) mutating func run(_ x: Float) -> Float {
            let y = b0 * x + z1; z1 = b1 * x - a1 * y + z2; z2 = b2 * x - a2 * y; return y
        }
    }
    /// A breakpoint envelope: up to 8 (time, value, mode) points; mode 0 linear, 1 exponential, 2 step.
    struct Env {
        var n: Int = 0
        var t = SIMD8<Float>(repeating: 0), v = SIMD8<Float>(repeating: 0), m = SIMD8<Int32>(repeating: 0)
        init() {}
        init(_ pts: [(Float, Float, Int32)]) {
            n = min(8, pts.count)
            for i in 0..<n { t[i] = pts[i].0; v[i] = pts[i].1; m[i] = pts[i].2 }
        }
        @inline(__always) func at(_ time: Float) -> Float {
            if n == 0 { return 0 }
            if time <= t[0] { return v[0] }
            var i = 0
            while i < n - 1 && time > t[i + 1] { i += 1 }
            if i >= n - 1 { return v[n - 1] }
            let u = (time - t[i]) / max(1e-5, t[i + 1] - t[i])
            switch m[i + 1] {
            case 1: let a = max(v[i], 1e-4), b = max(v[i + 1], 1e-4); return a * powf(b / a, u)
            case 2: return v[i]
            default: return v[i] + (v[i + 1] - v[i]) * u
            }
        }
    }
    struct Voice {
        var active = false
        var kind: Int32 = 0              // 0 osc, 1 noise, 2 sample
        var start: Int64 = 0             // sample time
        var len: Float = 0               // seconds
        var wave = Wave.sine
        var freq = Env(), gain = Env()
        var vibF: Float = 0, vibD: Float = 0, vibAt: Float = 0
        var phase: Float = 0, vphase: Float = 0
        var f1 = Biquad(), f2 = Biquad(), f3 = Biquad()
        var useF2 = false, useF3 = false
        var panL: Float = 0.707, panR: Float = 0.707, send: Float = 0
        var noisePos: Int = 0
        var sample: Int32 = -1; var rate: Float = 1; var spos: Float = 0; var rateEnv = Env()
        var panEnd: Float = -2           // if > -2, pan glides to this by the end
        var pan0: Float = 0
    }
    // shared state written by the game thread, read by the audio thread (benign races on aligned floats)
    struct Loops { var wind: Float = 0, leaves: Float = 0, river: Float = 0, riverPan: Float = 0, sea: Float = 0, train: Float = 0, trainPan: Float = 0, crowd: Float = 0, kids: Float = 0, master: Float = 0.9, music: Float = 0.3 }
    private let engine = AVAudioEngine()
    private var dry: AVAudioSourceNode!
    private var wet: AVAudioSourceNode!
    private let reverb = AVAudioUnitReverb()
    private(set) var sr: Float = 48000
    private let cap = 192
    private var voices: UnsafeMutablePointer<Voice>
    private let pending = OSAllocatedUnfairLock(initialState: [Voice]())
    private var noise: UnsafeMutablePointer<Float> = UnsafeMutablePointer<Float>.allocate(capacity: 1)
    private var noiseN = 1
    private var samples: [(p: UnsafeMutablePointer<Float>, n: Int)] = []
    private var babble: [[Float]] = []      // crowd L, R, kids L, R
    private var wetBuf: UnsafeMutablePointer<Float>
    private let wetCap = 8192
    var loops = Loops()
    private var loopState = (Array(repeating: Biquad(), count: 10), Array(repeating: Float(0), count: 10))
    private var lp = [Float](repeating: 0, count: 10)
    private var sampleTime: Int64 = 0
    private var noiseIdx = [Int](repeating: 0, count: 8)
    private var babIdx = [0, 0]
    var running = false
    // ---------------------------------------------------------------- music state (game thread)
    private var ksYo: [Int32] = [], ksIn: [Int32] = [], ksBass: [Int32] = []
    private var next: Double = 0, beat = 0, phrase = 0, rest = 0, deg = 4
    var musicOn = true
    /// 0 = town, 1 = duel, 2 = final duel
    var musicMode = 0
    private var rng = Rng(2718)
    // listener (game thread)
    var camPos = SIMD3<Float>(0, 0, 0), camFwd = SIMD3<Float>(0, 0, -1)
    private var birdT: Float = 3, xbellT: Float = 0, xbellK = 0, lastMin = -1, lastHour = -1
    private var trainDwell = false

    init() {
        let v = UnsafeMutablePointer<Voice>.allocate(capacity: 192); v.initialize(repeating: Voice(), count: 192)
        let w = UnsafeMutablePointer<Float>.allocate(capacity: 8192 * 2); w.initialize(repeating: 0, count: 8192 * 2)
        voices = v; wetBuf = w
    }
    func start() {
        guard !running else { return }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.ambient, mode: .default, options: [.mixWithOthers])
            try session.setActive(true)
        } catch { }
        let outFmt = engine.outputNode.inputFormat(forBus: 0)
        sr = Float(outFmt.sampleRate > 0 ? outFmt.sampleRate : 48000)
        build()
        let fmt = AVAudioFormat(standardFormatWithSampleRate: Double(sr), channels: 2)!
        dry = AVAudioSourceNode(format: fmt) { [unowned self] _, _, frames, abl -> OSStatus in self.render(frames: Int(frames), abl: abl, wetOnly: false); return noErr }
        wet = AVAudioSourceNode(format: fmt) { [unowned self] _, _, frames, abl -> OSStatus in self.render(frames: Int(frames), abl: abl, wetOnly: true); return noErr }
        engine.attach(dry); engine.attach(wet); engine.attach(reverb)
        reverb.loadFactoryPreset(.largeHall); reverb.wetDryMix = 100
        engine.connect(dry, to: engine.mainMixerNode, format: fmt)
        engine.connect(wet, to: reverb, format: fmt)
        engine.connect(reverb, to: engine.mainMixerNode, format: fmt)
        do { try engine.start(); running = true } catch { running = false }
        next = Double(sampleTime) / Double(sr) + 1.5
    }
    // ---------------------------------------------------------------- buffers
    private func build() {
        var r = Rng(5)
        // pinkish noise (4 s stereo, interleaved as one long mono table is enough for our filters)
        let n = Int(sr * 4); noise = UnsafeMutablePointer<Float>.allocate(capacity: n); noise.initialize(repeating: 0, count: n); noiseN = n
        var b0: Float = 0, b1: Float = 0, b2: Float = 0
        for i in 0..<n { let w = r.next() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; noise[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22 }
        // koto notes (Karplus-Strong)
        let yo: [Float] = [293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 880.0, 987.77]
        let ino: [Float] = [293.66, 311.13, 392.0, 440.0, 466.16, 587.33, 622.25, 783.99, 880.0, 932.33]
        ksYo = yo.map { addSample(ks($0, 3.2, 0.35, &r)) }; ksIn = ino.map { addSample(ks($0, 3.2, 0.35, &r)) }
        ksBass = [146.83, 110.0, 196.0, 220.0].map { addSample(ks($0, 4.0, 0.2, &r)) }
        babble = makeBabble(7, (105, 245), 9, 1, &r) + makeBabble(6, (270, 380), 6, 1.35, &r)
        // continuous noise filters: wind, river, sea, train, leaves
        let specs: [(FType, Float, Float)] = [(.bandpass, 380, 0.5), (.bandpass, 900, 0.6), (.lowpass, 520, 0.7), (.lowpass, 170, 1.0), (.highpass, 3800, 0.4), (.lowpass, 2600, 0.7), (.lowpass, 2600, 0.7)]
        for (i, s) in specs.enumerated() { loopState.0[i].set(s.0, s.1, s.2, sr) }
        for i in 0..<8 { noiseIdx[i] = Int(r.next() * Float(n - 1)) }
    }
    private func addSample(_ s: [Float]) -> Int32 {
        let p = UnsafeMutablePointer<Float>.allocate(capacity: max(1, s.count))
        s.withUnsafeBufferPointer { b in if let a = b.baseAddress { p.initialize(from: a, count: s.count) } }
        samples.append((p, s.count)); return Int32(samples.count - 1)
    }
    private func ks(_ f: Float, _ dur: Float, _ bright: Float, _ r: inout Rng) -> [Float] {
        let N = Int(sr * dur), P = max(2, Int((sr / f).rounded()))
        var ring = [Float](repeating: 0, count: P)
        for i in 0..<P {
            let nz: Float = r.next() * 2 - 1
            let sv: Float = sinf(Float(i) / Float(P) * TAU)
            ring[i] = nz * (1 - bright) + sv * bright
        }
        var out = [Float](repeating: 0, count: N), idx = 0
        let loss = powf(0.0015, 1 / (dur * f))
        for i in 0..<N { let a = ring[idx], nb = ring[(idx + 1) % P]; ring[idx] = (a * 0.55 + nb * 0.45) * loss; out[i] = a; idx = (idx + 1) % P }
        let mx = out.reduce(0) { max($0, abs($1)) }
        if mx > 0 { for i in 0..<N { out[i] /= mx } }
        return out
    }
    private func makeBabble(_ secs: Float, _ f0r: (Float, Float), _ nv: Int, _ rate: Float, _ r: inout Rng) -> [[Float]] {
        let n = Int(sr * secs); var L = [Float](repeating: 0, count: n), R = [Float](repeating: 0, count: n)
        let V: [(Float, Float)] = [(800, 1250), (320, 2250), (360, 1350), (520, 1850), (520, 920)]
        for _ in 0..<nv {
            let f0b = r.range(f0r.0, f0r.1), pan = r.range(-0.8, 0.8), gl = sqrtf(0.5 * (1 - pan)), gr = sqrtf(0.5 * (1 + pan)), amp = r.range(0.5, 1)
            var i = Int(r.range(0, sr * 0.5)); var ph: Float = 0
            var a1: Float = 0, a2: Float = 0, b1: Float = 0, b2: Float = 0
            while i < n {
                let syl = Int(sr * r.range(0.07, 0.16) / rate), gap = Int(sr * (r.chance(0.15) ? r.range(0.25, 0.7) : r.range(0.01, 0.05)) / rate)
                let vw = r.pick(V), f0 = f0b * r.range(0.85, 1.2)
                let r1 = expf(-Float.pi * 160 / sr), r2 = expf(-Float.pi * 220 / sr), c1 = 2 * r1 * cosf(TAU * vw.0 / sr), c2 = 2 * r2 * cosf(TAU * vw.1 / sr)
                var k = 0
                while k < syl && i < n {
                    let e = sinf(Float.pi * Float(k) / Float(syl)), fr = f0 * (1 + 0.08 * sinf(Float(k) / Float(syl) * 3))
                    ph += fr / sr; if ph > 1 { ph -= 1 }
                    let src: Float = (ph < 0.12 ? 1 : 0) - 0.12
                    let y1 = src + c1 * a1 - r1 * r1 * a2; a2 = a1; a1 = y1
                    let y2 = src + c2 * b1 - r2 * r2 * b2; b2 = b1; b1 = y2
                    let s = (y1 * 0.6 + y2 * 0.4) * e * amp * 0.02
                    L[i] += s * gl; R[i] += s * gr
                    k += 1; i += 1
                }
                i += gap
            }
        }
        let xf = Int(sr * 0.4)
        for k in 0..<xf { let u = Float(k) / Float(xf); L[k] = L[k] * u + L[n - xf + k] * (1 - u); R[k] = R[k] * u + R[n - xf + k] * (1 - u) }
        return [Array(L[0..<(n - xf)]), Array(R[0..<(n - xf)])]
    }
    // ---------------------------------------------------------------- render (audio thread)
    private func render(frames: Int, abl: UnsafeMutablePointer<AudioBufferList>, wetOnly: Bool) {
        let list = UnsafeMutableAudioBufferListPointer(abl)
        guard list.count >= 2, let L = list[0].mData?.assumingMemoryBound(to: Float.self), let R = list[1].mData?.assumingMemoryBound(to: Float.self) else { return }
        if wetOnly {   // the dry pass already filled the wet bus for this block
            let n = min(frames, wetCap)
            for i in 0..<frames { L[i] = i < n ? wetBuf[i * 2] : 0; R[i] = i < n ? wetBuf[i * 2 + 1] : 0 }
            return
        }
        // take new voices
        if let fresh = pending.withLockIfAvailable({ (s: inout [Voice]) -> [Voice] in var out: [Voice] = []; swap(&out, &s); return out }) {
            var j = 0
            for v in fresh { while j < cap && voices[j].active { j += 1 }; if j >= cap { break }; voices[j] = v; voices[j].active = true; j += 1 }
        }
        for i in 0..<frames { L[i] = 0; R[i] = 0 }
        for i in 0..<min(frames, wetCap) { wetBuf[i * 2] = 0; wetBuf[i * 2 + 1] = 0 }
        let isr = 1 / sr, nN = noiseN
        // continuous beds
        bed(0, loops.wind, 0, frames, L, R, nN); bed(1, loops.river, loops.riverPan, frames, L, R, nN); bed(2, loops.sea, 0, frames, L, R, nN)
        bed(3, loops.train, loops.trainPan, frames, L, R, nN); bed(4, loops.leaves, 0, frames, L, R, nN)
        // crowd & kids babble
        for k in 0..<2 {
            var g = lp[5 + k]; let tg = k == 0 ? loops.crowd : loops.kids
            if tg < 1e-4 && g < 1e-4 { continue }
            let bl = babble[k * 2], br = babble[k * 2 + 1], bn = bl.count
            var idx = babIdx[k]
            for i in 0..<frames {
                g += (tg - g) * 0.0002
                L[i] += bl[idx] * g * 2.2; R[i] += br[idx] * g * 2.2
                idx += 1; if idx >= bn { idx = 0 }
            }
            babIdx[k] = idx; lp[5 + k] = g
        }
        // voices
        let t0 = sampleTime
        for vi in 0..<cap where voices[vi].active {
            var v = voices[vi]
            let smp = v.kind == 2 && v.sample >= 0 && Int(v.sample) < samples.count ? samples[Int(v.sample)] : (p: noise, n: 0)
            for i in 0..<frames {
                let st = t0 + Int64(i)
                if st < v.start { continue }
                let t = Float(st - v.start) * isr
                if t > v.len { v.active = false; break }
                var s: Float = 0
                switch v.kind {
                case 0:
                    var f = v.freq.at(t)
                    if v.vibD > 0 && t >= v.vibAt { v.vphase += v.vibF * isr; if v.vphase > 1 { v.vphase -= 1 }; f += sinf(v.vphase * TAU) * v.vibD }
                    v.phase += f * isr; if v.phase >= 1 { v.phase -= floorf(v.phase) }
                    switch v.wave {
                    case .sine: s = sinf(v.phase * TAU)
                    case .triangle: s = 4 * abs(v.phase - 0.5) - 1
                    case .square: s = v.phase < 0.5 ? 0.7 : -0.7
                    case .saw: s = 2 * v.phase - 1
                    }
                case 1:
                    s = noise[v.noisePos]; v.noisePos += 1; if v.noisePos >= nN { v.noisePos = 0 }
                default:
                    let rr = v.rateEnv.n > 0 ? v.rateEnv.at(t) : v.rate
                    let ip = Int(v.spos); if ip + 1 >= smp.n { v.active = false; break }
                    let fr = v.spos - Float(ip); s = smp.p[ip] + (smp.p[ip + 1] - smp.p[ip]) * fr; v.spos += rr
                }
                if !v.active { break }
                var y = v.f1.run(s)
                if v.useF2 { y = y + v.f2.run(s) }
                if v.useF3 { y = v.f3.run(y) }
                let g = v.gain.at(t)
                var gl = v.panL, gr = v.panR
                if v.panEnd > -2 { let p = v.pan0 + (v.panEnd - v.pan0) * min(1, t / max(v.len, 1e-3)); gl = sqrtf(0.5 * (1 - p)); gr = sqrtf(0.5 * (1 + p)) }
                let o = y * g
                L[i] += o * gl; R[i] += o * gr
                if v.send > 0 && i < wetCap { wetBuf[i * 2] += o * gl * v.send; wetBuf[i * 2 + 1] += o * gr * v.send }
            }
            voices[vi] = v
        }
        // master: soft clip
        let m = loops.master
        for i in 0..<frames { L[i] = tanhf(L[i] * m); R[i] = tanhf(R[i] * m) }
        sampleTime += Int64(frames)
    }
    @inline(__always) private func bed(_ k: Int, _ tg: Float, _ p: Float, _ frames: Int, _ L: UnsafeMutablePointer<Float>, _ R: UnsafeMutablePointer<Float>, _ nN: Int) {
        var g = lp[k]
        if tg < 1e-4 && g < 1e-4 { return }
        var bq = loopState.0[k], idx = noiseIdx[k]
        let gl = sqrtf(0.5 * (1 - p)), gr = sqrtf(0.5 * (1 + p))
        for i in 0..<frames {
            g += (tg - g) * 0.0004
            let s = bq.run(noise[idx]) * g
            idx += 1; if idx >= nN { idx = 0 }
            L[i] += s * gl; R[i] += s * gr
        }
        loopState.0[k] = bq; noiseIdx[k] = idx; lp[k] = g
    }
    // ---------------------------------------------------------------- scheduling helpers (game thread)
    private var now: Double { Double(sampleTime) / Double(sr) }
    private func push(_ v: Voice) { pending.withLock { if $0.count < 256 { $0.append(v) } } }
    private func panGains(_ p: Float) -> (Float, Float) { let q = clampf(p, -1, 1); return (sqrtf(0.5 * (1 - q)), sqrtf(0.5 * (1 + q))) }
    /// web `tone(f, type, t, a, peak, dcy, dest, pan, f2)`
    func tone(_ f: Float, _ w: Wave, _ dt: Double, _ a: Float, _ peak: Float, _ dcy: Float, rev: Float = 0, pan: Float = 0, f2: Float? = nil) {
        guard running else { return }
        var v = Voice(); v.kind = 0; v.wave = w; v.start = Int64((now + 0.03 + dt) * Double(sr)); v.len = a + dcy + 0.05
        v.freq = f2 != nil ? Env([(0, f, 0), (a + dcy, f2!, 1)]) : Env([(0, f, 0)])
        v.gain = Env([(0, 0.0001, 0), (a, peak, 0), (a + dcy, 0.0001, 1)])
        (v.panL, v.panR) = panGains(pan); v.send = rev
        push(v)
    }
    func toneEnv(_ w: Wave, _ dt: Double, freq: [(Float, Float, Int32)], gain: [(Float, Float, Int32)], len: Float, pan: Float = 0, rev: Float = 0,
                 filt: (FType, Float, Float)? = nil, filt2: (FType, Float, Float)? = nil, post: (FType, Float, Float)? = nil, vib: (Float, Float, Float)? = nil) {
        guard running else { return }
        var v = Voice(); v.kind = 0; v.wave = w; v.start = Int64((now + 0.03 + dt) * Double(sr)); v.len = len
        v.freq = Env(freq); v.gain = Env(gain); (v.panL, v.panR) = panGains(pan); v.send = rev
        if let f = filt { v.f1.set(f.0, f.1, f.2, sr) }
        if let f = filt2 { v.f2.set(f.0, f.1, f.2, sr); v.useF2 = true }
        if let f = post { v.f3.set(f.0, f.1, f.2, sr); v.useF3 = true }
        if let vb = vib { v.vibF = vb.0; v.vibD = vb.1; v.vibAt = vb.2 }
        push(v)
    }
    /// web `burst(t, type, f, q, peak, dcy, dest, pan)`
    func burst(_ dt: Double, _ type: FType, _ f: Float, _ q: Float, _ peak: Float, _ dcy: Float, rev: Float = 0, pan: Float = 0, sweepTo: Float? = nil, len: Float? = nil, panTo: Float? = nil, gainEnv: [(Float, Float, Int32)]? = nil) {
        guard running else { return }
        var v = Voice(); v.kind = 1; v.start = Int64((now + 0.03 + dt) * Double(sr)); v.len = len ?? (dcy + 0.06)
        v.f1.set(type, f, q, sr); v.noisePos = Int(rng.next() * Float(max(1, noiseN - 1)))
        v.gain = gainEnv.map { Env($0) } ?? Env([(0, 0.0001, 0), (0.004, peak, 0), (0.004 + dcy, 0.0001, 1)])
        (v.panL, v.panR) = panGains(pan); v.send = rev
        if let pt = panTo { v.pan0 = pan; v.panEnd = pt }
        _ = sweepTo
        push(v)
    }
    func sample(_ id: Int32, _ dt: Double, gain g: Float, pan: Float, rev: Float = 0.5, absolute: Double? = nil) {
        guard running, id >= 0 else { return }
        var v = Voice(); v.kind = 2; v.sample = id
        v.start = Int64(((absolute ?? (now + 0.03)) + dt) * Double(sr)); v.len = Float(samples[Int(id)].n) / sr
        v.rateEnv = Env([(0, 1.012, 0), (0.09, 1.0, 0)])
        v.gain = Env([(0, g, 0)]); (v.panL, v.panR) = panGains(pan); v.send = rev
        push(v)
    }
    func posAudio(_ p: SIMD3<Float>, _ ref: Float) -> (gain: Float, pan: Float) {
        let d3 = p - camPos, d = simd_length(d3)
        let rx = -camFwd.z, rz = camFwd.x, rl = max(hypotf(rx, rz), 1e-4)
        return (1 / (1 + (d / ref) * (d / ref)), clampf((d3.x * rx + d3.z * rz) / rl / (d + 1), -0.9, 0.9))
    }
    // ---------------------------------------------------------------- sound effects
    func step(_ kind: String, run: Bool, surface: String) {
        let v: Float = run ? 1.25 : 1
        let k = kind == "step" ? surface : kind
        switch k {
        case "asphalt": burst(0, .bandpass, 1700, 0.9, 0.18 * v, 0.06)
        case "stone": burst(0, .bandpass, 2500, 1.3, 0.16 * v, 0.05); tone(1150, .sine, 0, 0.002, 0.02, 0.04)
        case "gravel": for i in 0..<3 { burst(Double(i) * 0.018, .highpass, 2400 + Float(i) * 400, 0.7, 0.13 * v, 0.03) }
        case "grass": burst(0, .lowpass, 900, 0.8, 0.12 * v, 0.09)
        case "sand": burst(0, .lowpass, 1300, 0.6, 0.14 * v, 0.08)
        case "wood": tone(170, .sine, 0, 0.003, 0.25 * v, 0.12); burst(0, .bandpass, 800, 1.5, 0.1, 0.05)
        default: tone(110, .sine, 0, 0.004, 0.3, 0.12, f2: 60); burst(0, .lowpass, 600, 0.8, 0.12, 0.08)
        }
    }
    func sfx(_ name: String, at p: SIMD3<Float>?, kind: String, value: Float = 0) {
        guard running else { return }
        switch name {
        case "ui": tone(880, .sine, 0, 0.005, 0.06, 0.12)
        case "door":   // a wooden sliding door rattling open and knocking shut
            burst(0, .lowpass, 420, 0.8, 0.32, 0.34); burst(0.03, .bandpass, 1500, 2.2, 0.05, 0.3)
            for i in 0..<5 { burst(0.04 + Double(i) * 0.055, .bandpass, rng.range(700, 1100), 3, 0.05, 0.03) }
            tone(140, .sine, 0.36, 0.003, 0.22, 0.12, f2: 80); burst(0.36, .bandpass, 900, 1.2, 0.16, 0.05)
        case "chime":   // a shop's door chime
            burst(0, .lowpass, 500, 0.8, 0.12, 0.25)
            tone(1318.5, .sine, 0.05, 0.004, 0.1, 1.1, rev: 1); tone(1046.5, .sine, 0.5, 0.004, 0.1, 1.4, rev: 1)
        case "card": burst(0, .highpass, 3200, 0.7, 0.16, 0.05); burst(0.03, .bandpass, 1800, 0.9, 0.08, 0.06)
        case "summon":
            burst(0, .bandpass, 600, 0.8, 0.0, 0, len: 0.5, gainEnv: [(0, 0.0001, 0), (0.35, 0.3, 0), (0.5, 0.0001, 1)])
            tone(90, .sine, 0.3, 0.004, 0.45, 0.45, f2: 45)
            toneEnv(.triangle, 0, freq: [(0, 260, 0), (0.28, 880, 1)], gain: [(0, 0.0001, 0), (0.05, 0.09, 0), (0.32, 0.0001, 1)], len: 0.34, rev: 0.4)
            for (i, f) in [Float(1320), 1760, 2640].enumerated() { tone(f, .sine, 0.22 + Double(i) * 0.05, 0.003, 0.06, 0.9, rev: 1) }
        case "attack":
            toneEnv(.saw, 0, freq: [(0, 180, 0), (0.22, 90, 1)], gain: [(0, 0.0001, 0), (0.03, 0.05, 0), (0.26, 0.0001, 1)], len: 0.28, filt: (.lowpass, 900, 0.8))
            burst(0, .bandpass, 1400, 0.8, 0.0, 0, len: 0.3, gainEnv: [(0, 0.0001, 0), (0.12, 0.32, 0), (0.3, 0.0001, 1)])
        case "hit":
            tone(130, .sine, 0, 0.002, 0.7, 0.32, f2: 42); tone(65, .sine, 0, 0.004, 0.5, 0.4, f2: 35)
            burst(0, .lowpass, 900, 0.8, 0.45, 0.2); burst(0, .bandpass, 2600, 1.2, 0.25, 0.05)
        case "hitBig":
            tone(110, .sine, 0, 0.002, 0.85, 0.55, f2: 32); tone(55, .sine, 0, 0.004, 0.7, 0.7, f2: 28)
            burst(0, .lowpass, 700, 0.8, 0.6, 0.35, rev: 0.6); burst(0, .bandpass, 3000, 1, 0.3, 0.06); burst(0.05, .highpass, 3500, 0.7, 0.18, 0.25, rev: 1)
        case "slash":
            burst(0, .bandpass, 3200, 1.6, 0.0, 0, len: 0.22, gainEnv: [(0, 0.0001, 0), (0.05, 0.5, 0), (0.22, 0.0001, 1)])
            toneEnv(.saw, 0, freq: [(0, 1800, 0), (0.15, 500, 1)], gain: [(0, 0.0001, 0), (0.02, 0.05, 0), (0.17, 0.0001, 1)], len: 0.18, filt: (.bandpass, 2200, 1.5))
        case "shatter":
            for i in 0..<12 { tone(rng.range(1800, 5200), .sine, Double(i) * 0.018, 0.001, 0.06, rng.range(0.1, 0.35), rev: 0.7) }
            burst(0, .highpass, 2400, 0.7, 0.35, 0.2); burst(0.02, .bandpass, 900, 0.8, 0.2, 0.25, rev: 0.5); tone(200, .triangle, 0, 0.004, 0.14, 0.35, f2: 70)
        case "break":
            for i in 0..<7 { tone(rng.range(1800, 4200), .sine, Double(i) * 0.025, 0.001, 0.05, rng.range(0.08, 0.25), rev: 0.6) }
            burst(0, .highpass, 2600, 0.7, 0.25, 0.16); tone(220, .triangle, 0, 0.004, 0.12, 0.3, f2: 90)
        case "spell": for (i, f) in [Float(1047), 1319, 1568, 2093, 2637].enumerated() { tone(f, .sine, Double(i) * 0.06, 0.004, 0.07, 0.7, rev: 1) }
        case "trap":
            for (f, a) in [(Float(98), Float(0.22)), (147, 0.12), (196, 0.08), (293, 0.05)] { tone(f, .sine, 0, 0.01, a, 1.6, rev: 1) }
            burst(0, .lowpass, 500, 0.7, 0.3, 0.25)
        case "heal": for (i, f) in [Float(784), 988, 1175, 1568].enumerated() { tone(f, .sine, Double(i) * 0.09, 0.01, 0.06, 0.8, rev: 1) }
        case "turn": tone(82, .sine, 0, 0.004, 0.5, 0.45, f2: 48); burst(0, .lowpass, 380, 0.7, 0.3, 0.2); tone(82, .sine, 0.22, 0.004, 0.32, 0.4, f2: 50)
        case "win":
            for (i, f) in [Float(587), 659, 784, 880, 1175, 1319].enumerated() { tone(f, .triangle, Double(i) * 0.11, 0.005, 0.09, 0.9, rev: 1) }
            for f in [Float(587), 880, 1175] { tone(f, .sine, 0.75, 0.02, 0.07, 2.4, rev: 1) }
        case "lose": for (i, f) in [Float(523), 466, 415, 349].enumerated() { tone(f, .triangle, Double(i) * 0.22, 0.01, 0.08, 0.9, rev: 1) }
        case "select": tone(1320, .sine, 0, 0.002, 0.05, 0.08); tone(1980, .sine, 0.03, 0.002, 0.03, 0.06)
        case "coin": tone(2400, .sine, 0, 0.002, 0.12, 0.35, rev: 1); tone(3900, .sine, 0, 0.002, 0.06, 0.25); tone(2600, .sine, 0.16, 0.002, 0.08, 0.3, rev: 1)
        case "suzu": for i in 0..<26 { tone(rng.range(3200, 6800), .sine, 0.25 + Double(i) * 0.045 + Double(rng.next()) * 0.03, 0.002, 0.05 * (1 - Float(i) / 30), rng.range(0.15, 0.4), rev: 1) }
        case "clap": for k in [0.0, 0.5] { burst(1.9 + k, .bandpass, 1300, 0.7, 0.6, 0.08); burst(1.9 + k, .bandpass, 1300, 0.7, 0.4, 0.12, rev: 1) }
        case "beep": tone(1150, .square, 0, 0.003, 0.05, 0.07)
        case "can": tone(95, .sine, 0.35, 0.003, 0.5, 0.2, f2: 55); burst(0.35, .bandpass, 420, 1.2, 0.35, 0.25); for i in 1..<4 { burst(0.35 + 0.1 * Double(i), .bandpass, 2600, 2, 0.08 / Float(i), 0.05) }
        case "paper": for i in 0..<8 { burst(Double(i) * 0.05 + Double(rng.next()) * 0.03, .highpass, 2500, 0.5, 0.1, 0.04) }
        case "water": for i in 0..<6 { tone(rng.range(500, 1100), .sine, Double(i) * 0.09, 0.01, 0.05, 0.12, rev: 1, f2: rng.range(800, 1600)) }; burst(0, .lowpass, 900, 0.6, 0.2, 0.6)
        case "stamp": tone(130, .sine, 0, 0.003, 0.45, 0.16, f2: 60); burst(0, .lowpass, 1500, 0.7, 0.2, 0.08)
        case "shutter": burst(0, .highpass, 3000, 0.7, 0.4, 0.03); burst(0.07, .bandpass, 1800, 1, 0.3, 0.04)
        case "bell": for (f, a, d) in [(Float(98), Float(0.25), Float(7)), (196, 0.12, 5), (247, 0.08, 4), (370, 0.05, 3), (523, 0.03, 2)] { tone(f, .sine, 0, 0.02, a, d, rev: 1) }
        case "meow":
            let pa = posAudio(p ?? camPos, 6), b = rng.range(0.9, 1.15)
            toneEnv(.saw, 0, freq: [(0, 480 * b, 0), (0.22, 760 * b, 0), (0.62, 520 * b, 0)], gain: [(0, 0.0001, 0), (0.06, 0.5 * pa.gain, 0), (0.7, 0.0001, 1)], len: 0.72, pan: pa.pan,
                    filt: (.bandpass, 1400, 3))
        case "hello":
            let pa = posAudio(p ?? camPos, 7); if pa.gain < 0.02 { return }
            let f0: Float = ["kid": 330, "schoolgirl": 285, "woman": 248, "woman2": 236, "miko": 262, "clerk": 168, "man": 132, "schoolboy": 158, "elder": 176][kind] ?? 200
            let V: [(Float, Float)] = [(800, 1250), (320, 2250), (360, 1350), (520, 1850), (520, 920)]
            let n = Int(rng.range(3, 5.99)); var t: Double = 0.04
            for i in 0..<n {
                let d = rng.range(0.075, 0.12), vw = rng.pick(V), fr = f0 * (1 + 0.16 * sinf(Float(i) * 1.9 + f0) + (i == n - 1 ? 0.14 : 0))
                toneEnv(.saw, t, freq: [(0, fr, 0), (d, fr * rng.range(0.9, 1.1), 0)], gain: [(0, 0.0001, 0), (0.014, 0.42 * pa.gain, 0), (d, 0.0001, 0)], len: d + 0.01, pan: pa.pan,
                        filt: (.bandpass, vw.0, 5), filt2: (.bandpass, vw.1, 8), post: (.lowpass, 3600, 0.7))
                t += Double(d + rng.range(0.012, 0.035))
            }
        case "honk":
            let pa = posAudio(p ?? camPos, 14), f: Float = kind == "bus" ? 330 : kind == "truck" ? 392 : 466
            for k: Float in [1, 1.26] { tone(f * k, .square, 0, 0.01, 0.05 * pa.gain, 0.16, pan: pa.pan); tone(f * k, .saw, 0, 0.01, 0.03 * pa.gain, 0.15, rev: 1, pan: pa.pan) }
        case "carPass":
            let pa = posAudio(p ?? camPos, 8), v = value
            burst(0, .bandpass, 900 + v * 60, 0.7, 0, 0, pan: clampf(pa.pan * 1.4, -1, 1), len: 2, panTo: -clampf(pa.pan * 1.4, -1, 1),
                  gainEnv: [(0, 0.0001, 0), (0.45, 0.42 * min(1, v / 9) * max(pa.gain, 0.3), 0), (1.9, 0.0001, 1)])
            tone(70 + v * 3, .saw, 0, 0.4, 0.035, 1.3, pan: pa.pan, f2: 52 + v * 2)
        case "tonbi":
            let pa = posAudio(p ?? camPos, 70), v = 0.11 * max(0.25, pa.gain)
            toneEnv(.sine, 0, freq: [(0, 2550, 0), (0.55, 2380, 0), (0.66, 2050, 2), (1.55, 1780, 0)],
                    gain: [(0, 0.0001, 0), (0.08, v, 0), (0.5, v, 0), (0.6, 0.0001, 0), (0.7, v * 0.85, 0), (1.6, 0.0001, 1)], len: 1.7, pan: pa.pan, rev: 1, vib: (11, 150, 0.66))
        case "gull":
            let pa = posAudio(p ?? camPos, 30)
            for i in 0..<Int(rng.range(2, 4.99)) {
                let t = Double(i) * Double(rng.range(0.22, 0.3))
                toneEnv(.saw, t, freq: [(0, 1150, 0), (0.06, 1500, 0), (0.2, 1050, 0)], gain: [(0, 0.0001, 0), (0.02, 0.06 * max(0.3, pa.gain), 0), (0.22, 0.0001, 1)], len: 0.24, pan: pa.pan, rev: 0.6, filt: (.bandpass, 1800, 2))
            }
        case "flutter":
            let pa = posAudio(p ?? camPos, 5)
            for i in 0..<10 { burst(Double(i) * 0.035, .bandpass, rng.range(900, 1500), 1.2, 0.12 * pa.gain, 0.03, pan: pa.pan) }
        case "bikeBell":
            let pa = posAudio(p ?? camPos, 10)
            for d in [0.0, 0.16] { for (f, a) in [(Float(2950), Float(0.16)), (4420, 0.07), (6100, 0.03)] { tone(f, .sine, d, 0.002, a * pa.gain, 0.5, rev: 1, pan: pa.pan) } }
        case "clack":
            let pa = posAudio(p ?? camPos, 30); if pa.gain < 0.01 { return }
            for d in [0.0, 0.11] { tone(85, .sine, d, 0.003, 0.55 * pa.gain, 0.09, pan: pa.pan, f2: 50); burst(d, .bandpass, 700, 1.5, 0.25 * pa.gain, 0.05, pan: pa.pan) }
        case "horn":
            let pa = posAudio(p ?? camPos, 60)
            for f: Float in [660, 830] { tone(f, .triangle, 0, 0.05, 0.12 * pa.gain, 1.0, rev: 1, pan: pa.pan) }
        default: break
        }
    }
    private func xbell(_ k: Int, _ pa: (gain: Float, pan: Float)) {
        let fs: [Float] = k == 1 ? [760, 1810, 3010] : [700, 1690, 2860], amps: [Float] = [0.22, 0.1, 0.05], ds: [Float] = [0.32, 0.22, 0.12]
        for i in 0..<3 { tone(fs[i], i == 0 ? .triangle : .sine, 0, 0.002, amps[i] * pa.gain, ds[i], pan: pa.pan) }
    }
    private func school() {
        let N: [Character: Float] = ["E": 659.3, "C": 523.3, "D": 587.3, "G": 392.0]
        for (i, c) in "ECDGGDEC".enumerated() {
            let t = 0.1 + Double(i) * 0.95 + (i >= 4 ? 0.6 : 0), f = N[c] ?? 440
            for (k, a) in [(Float(1), Float(0.05)), (2.76, 0.012), (5.4, 0.006)] { tone(f * k, .sine, t, 0.01, a, 2.4, rev: 1, pan: -0.5) }
            tone(f, .triangle, t, 0.01, 0.015, 1.4, pan: -0.5)
        }
    }
    private func townChime() {
        let mel = [0, 2, 4, 7, 9, 7, 4, -1, 4, 7, 9, 12, 9, 7, -1, -1, 7, 9, 7, 4, 2, 4, 2, -1, 2, 4, 7, 4, 2, 0, -1, -1]
        for (i, s) in mel.enumerated() where s >= 0 {
            let f = 392 * powf(2, Float(s) / 12), t = 0.2 + Double(i) * 0.52
            // through the public-address speakers: band-limited with a slapback echo
            for (dl, g) in [(0.0, Float(1)), (0.21, 0.38), (0.42, 0.14)] {
                toneEnv(.sine, t + dl, freq: [(0, f, 0)], gain: [(0, 0.0001, 0), (0.05, 0.11 * g, 0), (0.67, 0.0001, 1)], len: 0.7, rev: 0.8, filt: (.bandpass, 1100, 0.5))
                toneEnv(.triangle, t + dl, freq: [(0, f, 0)], gain: [(0, 0.0001, 0), (0.06, 0.05 * g, 0), (0.6, 0.0001, 1)], len: 0.65, rev: 0.8, filt: (.bandpass, 1100, 0.5))
            }
        }
    }
    private func stationChime(_ arrive: Bool) {
        let pa = posAudio(SIMD3(36, 8, 81), 22)
        let seq: [(Float, Double)] = arrive ? [(659.3, 0), (523.3, 0.42)] : [(523.3, 0), (659.3, 0.22), (784, 0.44), (1046.5, 0.66), (784, 0.98), (880, 1.2), (1046.5, 1.42)]
        for (f, d) in seq { tone(f, .sine, 0.1 + d, 0.008, 0.12 * pa.gain, 0.9, rev: 1, pan: pa.pan); tone(f * 2, .sine, 0.1 + d, 0.008, 0.025 * pa.gain, 0.5, pan: pa.pan) }
    }
    private func uguisu(_ pan: Float, _ v: Float) {
        toneEnv(.sine, 0, freq: [(0, 1150, 0), (0.95, 1290, 0), (1.12, 1720, 2), (1.28, 2480, 2), (1.65, 1850, 1)],
                gain: [(0, 0.0001, 0), (0.18, v, 0), (0.9, v, 0), (1.02, 0.0001, 0), (1.14, v * 0.9, 0), (1.24, 0.0001, 0), (1.3, v, 0), (1.72, 0.0001, 1)], len: 1.8, pan: pan, rev: 1, vib: (7, 14, 0))
    }
    private func sparrowCall(_ pan: Float, _ v: Float) { for i in 0..<Int(rng.range(2, 5.99)) { tone(rng.range(4200, 5200), .sine, Double(i) * Double(rng.range(0.1, 0.16)), 0.006, v, 0.06, pan: pan, f2: rng.range(3300, 3900)) } }
    private func crow(_ pan: Float, _ v: Float) {
        for i in 0..<Int(rng.range(2, 3.99)) {
            toneEnv(.saw, Double(i) * 0.55, freq: [(0, 700, 0), (0.08, 560, 0), (0.35, 480, 0)], gain: [(0, 0.0001, 0), (0.04, v, 0), (0.38, 0.0001, 1)], len: 0.4, pan: pan, rev: 0.7, filt: (.bandpass, 1300, 2.5))
        }
    }
    // ---------------------------------------------------------------- per frame (game thread)
    struct Frame { var wind: Float; var night: Float; var elev: Float; var hour: Float; var time: Float; var trainX: Float; var trainV: Float; var trainDwell: Bool; var xing: Bool; var crowd: Float; var kids: Float; var railZ: Float; var railTop: Float; var riverX: Float; var riverZ0: Float; var riverZ1: Float; var waterY: Float; var townY: Float; var indoor = false }
    func update(dt: Float, f: Frame, onToast: (String) -> Void) {
        guard running else { return }
        let cx = camPos.x, cz = camPos.z
        loops.wind = 0.035 + 0.09 * f.wind
        loops.leaves = (0.01 + 0.03 * f.wind) * (1 - f.night * 0.5)
        let dr = max(0, abs(cx - f.riverX) - 7), inR = cz > f.riverZ0 - 10 && cz < f.riverZ1 + 5
        loops.river = inR ? 0.13 / (1 + dr / 7) : 0
        loops.riverPan = posAudio(SIMD3(f.riverX, f.waterY, cz), 12).pan
        let shore: Float = 122 + 5 * sinf(cx * 0.011) + 2.5 * sinf(cx * 0.037 + 1.3)
        let ds = max(0, shore - cz), swell = 0.6 + 0.4 * sinf(f.time * 0.45)
        loops.sea = 0.28 * swell / (1 + ds / 25)
        let pt = posAudio(SIMD3(f.trainX, f.railTop + 1, f.railZ), 25)
        loops.train = pt.gain * (0.05 + 0.5 * abs(f.trainV) / 12.5); loops.trainPan = pt.pan
        loops.crowd = 0; loops.kids = 0
        if f.indoor { loops.wind = 0.006; loops.leaves = 0; loops.river = 0; loops.sea = 0; loops.train *= 0.2 }
        if f.xing && !f.indoor { xbellT -= dt; if xbellT <= 0 { xbellT += 0.42; xbellK ^= 1; xbell(xbellK, posAudio(SIMD3(0, f.townY + 2.5, f.railZ), 18)) } } else { xbellT = 0 }
        birdT -= dt
        if birdT <= 0 && f.indoor { birdT = 4 }
        if birdT <= 0 {
            birdT = rng.range(5, 13); let pan = rng.range(-0.8, 0.8)
            if f.elev > 3 { if rng.chance(0.55) { uguisu(pan, rng.range(0.04, 0.08)) } else { sparrowCall(pan, rng.range(0.03, 0.06)) } }
            else if f.elev > -4 { crow(pan, 0.06) }
        }
        let mn = Int(floorf(f.hour * 60))
        if lastMin >= 0 && mn != lastMin && abs(mn - lastMin) < 5 {
            if mn == 8 * 60 + 30 || mn == 12 * 60 + 20 || mn == 15 * 60 + 40 { school() }
            if mn == 17 * 60 { townChime(); onToast("傍晚五点的广播铃声响了：孩子们该回家啦") }
        }
        lastMin = mn
        if f.trainDwell != trainDwell { stationChime(f.trainDwell); trainDwell = f.trainDwell }
        let hr = Int(floorf(f.hour))
        if lastHour != -1 && hr != lastHour && (hr == 6 || hr == 18) { sfx("bell", at: nil, kind: "") }
        lastHour = hr
        musicTick(night: f.night > 0.5)
    }
    /// Quieter wind/water/train beds while the duel screen is up (the per-frame update that sets them is paused).
    func duck(_ on: Bool) {
        guard on else { return }
        loops.wind *= 0.3; loops.leaves *= 0.3; loops.river *= 0.3; loops.sea *= 0.3; loops.train = 0
    }
    /// Called by the duel screen (the game's per-frame update is paused while a duel is shown).
    func duelTick() { guard running else { return }; musicTick(night: true) }
    private func musicTick(night: Bool) {
        guard musicOn else { return }
        if musicMode > 0 { duelMusic(); return }
        let bank = night ? ksIn : ksYo, beatLen = night ? 0.98 : 0.86, c = now
        if next < c { next = c + 0.1 }
        while next < c + 0.25 {
            let t = next; next += beatLen; beat += 1
            if rest > 0 { rest -= 1 }
            else {
                if rng.chance(0.72) {
                    deg = min(max(deg + rng.pick([-2, -1, -1, 0, 1, 1, 2]), 0), bank.count - 1)
                    sample(bank[deg], 0, gain: rng.range(0.22, 0.32) * loops.music * 3, pan: rng.range(-0.35, 0.35), absolute: t)
                    if rng.chance(0.22) { let d2 = min(max(deg + rng.pick([-1, 1, 2]), 0), bank.count - 1); sample(bank[d2], beatLen * 0.5, gain: 0.18 * loops.music * 3, pan: rng.range(-0.3, 0.3), absolute: t) }
                    if rng.chance(0.08) { sample(bank[min(deg + 5, bank.count - 1)], 0.06, gain: 0.1 * loops.music * 3, pan: 0.4, absolute: t) }
                }
                phrase += 1; if phrase > Int(rng.range(7, 12.99)) { phrase = 0; rest = Int(rng.range(2, 4.99)) }
            }
            if beat % 4 == 0 { sample(ksBass[rng.pick([0, 0, 1, 2, 3])], 0, gain: 0.2 * loops.music * 3, pan: -0.1, absolute: t) }
            if beat % 16 == 0 {
                let roots: [[Float]] = night ? [[146.8, 220, 311.1], [130.8, 196, 293.7], [155.6, 233.1, 349.2]] : [[146.8, 220, 329.6], [130.8, 196, 293.7], [164.8, 246.9, 392]]
                let ch = rng.pick(roots), dt = t - now - 0.03
                for f in ch { for det: Float in [-4, 4] {
                    let fd = f * powf(2, det / 1200)
                    toneEnv(.triangle, max(0, dt), freq: [(0, fd, 0)], gain: [(0, 0.0001, 0), (3.5, 0.05 * loops.music * 3, 0), (14, 0.0001, 0)], len: 14.2, rev: 0.6, filt: (.lowpass, 900, 0.7))
                } }
            }
        }
    }
    private func duelMusic() {
        let c = now, beatLen = musicMode == 2 ? 0.36 : 0.4
        if next < c { next = c + 0.1 }
        while next < c + 0.25 {
            let t = next; next += beatLen; beat += 1
            let b = beat % 16, g = loops.music * 3
            // taiko: don . . don | don . ka . (ka = rim)
            if [0, 3, 8, 10, 11].contains(b) {
                toneEnv(.sine, t - now - 0.03, freq: [(0, 92, 0), (0.25, 46, 1)], gain: [(0, 0.0001, 0), (0.004, 0.42 * g, 0), (0.45, 0.0001, 1)], len: 0.47, rev: 0.25)
            }
            if b == 6 || b == 14 { burst(t - now - 0.03, .bandpass, 1900, 2, 0.12 * g, 0.04) }
            if rng.chance(b % 2 == 0 ? 0.8 : 0.35) {
                deg = min(max(deg + rng.pick([-2, -1, 1, 1, 2, -1]), 0), ksIn.count - 1)
                sample(ksIn[deg], 0, gain: rng.range(0.2, 0.3) * g, pan: rng.range(-0.3, 0.3), absolute: t)
            }
            if b == 0 { sample(ksBass[rng.pick([0, 1, 2])], 0, gain: 0.24 * g, pan: -0.1, absolute: t) }
        }
    }
}
