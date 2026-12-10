// ============================================================ audio: synthesized ambience, sound effects, generative koto music
const AUD = { ctx: null, master: null, music: null, sfxBus: null, rev: null, noise: null, loops: {}, ks: { yo: [], in: [], bass: [] }, next: 0, beat: 0, phrase: 0, rest: 0, deg: 4, padNodes: null, padAt: 0, birdT: 3, clack: 0, xbellT: 0, xbellK: 0, hornDone: false, lastHour: -1 };
function makeNoise(ctx, sec) { const b = ctx.createBuffer(2, ctx.sampleRate * sec, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = c === 0 ? w * 0.6 + last * 2 : w; } } return b; }
function makeIR(ctx, sec, decay) { const n = ctx.sampleRate * sec, b = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); } return b; }
function ksBuffer(ctx, f, dur, bright) {
  const sr = ctx.sampleRate, N = Math.floor(sr * dur), b = ctx.createBuffer(1, N, sr), d = b.getChannelData(0);
  const P = Math.max(2, Math.round(sr / f)), ring = new Float32Array(P);
  for (let i = 0; i < P; i++) ring[i] = (Math.random() * 2 - 1) * (1 - bright) + Math.sin(i / P * TAU) * bright;
  let idx = 0; const loss = Math.pow(0.0015, 1 / (dur * f));
  for (let i = 0; i < N; i++) { const a = ring[idx], nb = ring[(idx + 1) % P]; ring[idx] = (a * 0.55 + nb * 0.45) * loss; d[i] = a; idx = (idx + 1) % P; }
  let mx = 0; for (let i = 0; i < N; i++) mx = Math.max(mx, Math.abs(d[i])); for (let i = 0; i < N; i++) d[i] /= mx || 1;
  return b;
}
function audioInit() {
  if (AUD.ctx) { if (AUD.ctx.state === 'suspended') AUD.ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  let ctx; try { ctx = new AC(); } catch (e) { return; }
  AUD.ctx = ctx;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3; comp.connect(ctx.destination);
  AUD.master = ctx.createGain(); AUD.master.gain.value = 0.9; AUD.master.connect(comp);
  AUD.music = ctx.createGain(); AUD.music.gain.value = SETTINGS.music ? SETTINGS.musVol * 0.55 : 0; AUD.music.connect(AUD.master);
  AUD.sfxBus = ctx.createGain(); AUD.sfxBus.gain.value = SETTINGS.sfxVol; AUD.sfxBus.connect(AUD.master);
  AUD.rev = ctx.createConvolver(); AUD.rev.buffer = makeIR(ctx, 3.4, 2.4); const rg = ctx.createGain(); rg.gain.value = 0.5; AUD.rev.connect(rg); rg.connect(AUD.master);
  AUD.noise = makeNoise(ctx, 4);
  const loop = (type, f, q, bus = AUD.sfxBus) => { const s = ctx.createBufferSource(); s.buffer = AUD.noise; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; const p = ctx.createStereoPanner(); s.connect(fl).connect(g).connect(p).connect(bus); s.start(ctx.currentTime + Math.random()); return { s, fl, g, p }; };
  AUD.loops.wind = loop('bandpass', 380, 0.5); AUD.loops.river = loop('bandpass', 900, 0.6); AUD.loops.sea = loop('lowpass', 520, 0.7); AUD.loops.train = loop('lowpass', 170, 1.0);
  AUD.loops.leaves = loop('highpass', 3800, 0.4);
  const yo = [293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 880.0, 987.77], ino = [293.66, 311.13, 392.0, 440.0, 466.16, 587.33, 622.25, 783.99, 880.0, 932.33];
  AUD.ks.yo = yo.map(f => ksBuffer(ctx, f, 3.2, 0.35)); AUD.ks.in = ino.map(f => ksBuffer(ctx, f, 3.2, 0.35));
  AUD.ks.bass = [146.83, 110.0, 196.0, 220.0].map(f => ksBuffer(ctx, f, 4.0, 0.2));
  AUD.crowd = babbleLoop(ctx, makeBabble(ctx, 7, [105, 245], 9, 1)); AUD.kids = babbleLoop(ctx, makeBabble(ctx, 6, [270, 380], 6, 1.35));
  AUD.next = ctx.currentTime + 1.5;
}
// a few seconds of many people talking at once: pulse-train voices through moving vowel formants
function makeBabble(ctx, secs, f0r, voices, rate) {
  const sr = ctx.sampleRate, n = Math.floor(sr * secs), L = new Float32Array(n), R = new Float32Array(n);
  const V = [[800, 1250], [320, 2250], [360, 1350], [520, 1850], [520, 920]];
  for (let vi = 0; vi < voices; vi++) {
    const f0b = rnd(f0r[0], f0r[1]), pan = rnd(-0.8, 0.8), gl = Math.sqrt(0.5 * (1 - pan)), gr = Math.sqrt(0.5 * (1 + pan)), amp = rnd(0.5, 1);
    let i = Math.floor(rnd(0, sr * 0.5)), ph = 0;
    // two-pole resonators (state per voice)
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0;
    while (i < n) {
      const syl = Math.floor(sr * rnd(0.07, 0.16) / rate), gap = Math.floor(sr * (chance(0.15) ? rnd(0.25, 0.7) : rnd(0.01, 0.05)) / rate), vw = pick(V), f0 = f0b * rnd(0.85, 1.2);
      const r1 = Math.exp(-Math.PI * 160 / sr), r2 = Math.exp(-Math.PI * 220 / sr), c1 = 2 * r1 * Math.cos(TAU * vw[0] / sr), c2 = 2 * r2 * Math.cos(TAU * vw[1] / sr);
      for (let k = 0; k < syl && i < n; k++, i++) {
        const e = Math.sin(Math.PI * k / syl), f = f0 * (1 + 0.08 * Math.sin(k / syl * 3));
        ph += f / sr; if (ph > 1) ph -= 1;
        const src = (ph < 0.12 ? 1 : 0) - 0.12;
        const y1 = src + c1 * a1 - r1 * r1 * a2; a2 = a1; a1 = y1;
        const y2 = src + c2 * b1 - r2 * r2 * b2; b2 = b1; b1 = y2;
        const s = (y1 * 0.6 + y2 * 0.4) * e * amp * 0.02;
        L[i] += s * gl; R[i] += s * gr;
      }
      i += gap;
    }
  }
  // seamless loop: cross-fade the tail into the head
  const xf = Math.floor(sr * 0.4);
  for (let k = 0; k < xf; k++) { const u = k / xf; L[k] = L[k] * u + L[n - xf + k] * (1 - u); R[k] = R[k] * u + R[n - xf + k] * (1 - u); }
  const buf = ctx.createBuffer(2, n - xf, sr); buf.copyToChannel(L.subarray(0, n - xf), 0); buf.copyToChannel(R.subarray(0, n - xf), 1);
  return buf;
}
function babbleLoop(ctx, buf) {
  const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf; s.loop = true; lp.type = 'lowpass'; lp.frequency.value = 2600; g.gain.value = 0;
  s.connect(lp).connect(g).connect(AUD.sfxBus); s.start(ctx.currentTime + Math.random());
  return { s, lp, g };
}
function env(g, t, a, peak, dcy) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy); }
function tone(f, type, t, a, peak, dcy, dest, pan = 0, f2) {
  const c = AUD.ctx, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + dcy);
  p.pan.value = clamp(pan, -1, 1); o.connect(g).connect(p).connect(dest || AUD.sfxBus); env(g, t, a, peak, dcy); o.start(t); o.stop(t + a + dcy + 0.05); return o;
}
function burst(t, type, f, q, peak, dcy, dest, pan = 0, rate = 1) {
  const c = AUD.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
  s.buffer = AUD.noise; s.playbackRate.value = rate; fl.type = type; fl.frequency.value = f; fl.Q.value = q; p.pan.value = clamp(pan, -1, 1);
  s.connect(fl).connect(g).connect(p).connect(dest || AUD.sfxBus); env(g, t, 0.004, peak, dcy); s.start(t, Math.random() * 3); s.stop(t + dcy + 0.06);
}
function posAudio(x, y, z, ref = 12) {
  const dx = x - camera.position.x, dy = y - camera.position.y, dz = z - camera.position.z, d = Math.hypot(dx, dy, dz);
  camera.getWorldDirection(_fw); const rx = -_fw.z, rz = _fw.x, rl = Math.hypot(rx, rz) || 1;
  return { gain: 1 / (1 + (d / ref) * (d / ref)), pan: clamp((dx * rx + dz * rz) / rl / (d + 1), -0.9, 0.9) };
}
const sfx = {
  ok() { return !!AUD.ctx; },
  step(kind, run) {
    if (!sfx.ok()) return; const t = AUD.ctx.currentTime, v = run ? 1.25 : 1;
    if (kind === 'asphalt') burst(t, 'bandpass', 1700, 0.9, 0.18 * v, 0.06);
    else if (kind === 'stone') { burst(t, 'bandpass', 2500, 1.3, 0.16 * v, 0.05); tone(1150, 'sine', t, 0.002, 0.02, 0.04); }
    else if (kind === 'gravel') { for (let i = 0; i < 3; i++) burst(t + i * 0.018, 'highpass', 2400 + i * 400, 0.7, 0.13 * v, 0.03); }
    else if (kind === 'grass') burst(t, 'lowpass', 900, 0.8, 0.12 * v, 0.09);
    else if (kind === 'sand') burst(t, 'lowpass', 1300, 0.6, 0.14 * v, 0.08);
    else if (kind === 'wood') { tone(170, 'sine', t, 0.003, 0.25 * v, 0.12); burst(t, 'bandpass', 800, 1.5, 0.1, 0.05); }
    else if (kind === 'jump' || kind === 'land') { tone(110, 'sine', t, 0.004, 0.3, 0.12, null, 0, 60); burst(t, 'lowpass', 600, 0.8, 0.12, 0.08); }
  },
  ui() { if (sfx.ok()) tone(880, 'sine', AUD.ctx.currentTime, 0.005, 0.06, 0.12); },
  coin() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; tone(2400, 'sine', t, 0.002, 0.12, 0.35, AUD.rev); tone(3900, 'sine', t, 0.002, 0.06, 0.25); tone(2600, 'sine', t + 0.16, 0.002, 0.08, 0.3, AUD.rev); },
  suzu() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; for (let i = 0; i < 26; i++) { const tt = t + 0.25 + i * 0.045 + Math.random() * 0.03; tone(rnd(3200, 6800), 'sine', tt, 0.002, 0.05 * (1 - i / 30), rnd(0.15, 0.4), i % 2 ? AUD.rev : null, rnd(-0.3, 0.3)); } },
  clap() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime + 1.9; for (const k of [0, 0.5]) { burst(t + k, 'bandpass', 1300, 0.7, 0.6, 0.08); burst(t + k, 'bandpass', 1300, 0.7, 0.4, 0.12, AUD.rev); } },
  beep() { if (sfx.ok()) tone(1150, 'square', AUD.ctx.currentTime, 0.003, 0.05, 0.07); },
  can() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime + 0.35; tone(95, 'sine', t, 0.003, 0.5, 0.2, null, 0, 55); burst(t, 'bandpass', 420, 1.2, 0.35, 0.25); for (let i = 1; i < 4; i++) burst(t + 0.1 * i, 'bandpass', 2200, 3, 0.08 / i, 0.05); },
  meow(x, y, z) {
    if (!sfx.ok()) return; const c = AUD.ctx, t = c.currentTime, pa = posAudio(x, y, z, 6), o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    o.type = 'sawtooth'; const b = rnd(0.9, 1.15); o.frequency.setValueAtTime(480 * b, t); o.frequency.linearRampToValueAtTime(760 * b, t + 0.22); o.frequency.linearRampToValueAtTime(520 * b, t + 0.62);
    f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(1900, t + 0.25); f.frequency.linearRampToValueAtTime(1100, t + 0.6);
    p.pan.value = pa.pan; o.connect(f).connect(g).connect(p).connect(AUD.sfxBus); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5 * pa.gain, t + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.68); o.start(t); o.stop(t + 0.72);
  },
  // a mob character's few syllables: a buzzy voice through two vowel formants (cute rather than realistic)
  hello(x, y, z, kind) {
    if (!sfx.ok()) return;
    const c = AUD.ctx, t0 = c.currentTime + 0.04, pa = posAudio(x, y, z, 7); if (pa.gain < 0.02) return;
    const f0 = { kid: 330, schoolgirl: 285, woman: 248, woman2: 236, miko: 262, clerk: 168, man: 132, schoolboy: 158, elder: 176 }[kind] || 200;
    const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), lp = c.createBiquadFilter();
    o.type = 'sawtooth'; f1.type = f2.type = 'bandpass'; f1.Q.value = 5; f2.Q.value = 8; lp.type = 'lowpass'; lp.frequency.value = 3600;
    o.connect(f1); o.connect(f2); f1.connect(lp); f2.connect(lp); lp.connect(g).connect(p); p.connect(AUD.sfxBus); p.pan.value = pa.pan;
    const V = [[800, 1250], [320, 2250], [360, 1350], [520, 1850], [520, 920]];
    const n = rint(3, 5); let t = t0; g.gain.setValueAtTime(0.0001, t0);
    for (let i = 0; i < n; i++) {
      const d = rnd(0.075, 0.12), v = pick(V), fr = f0 * (1 + 0.16 * Math.sin(i * 1.9 + f0) + (i === n - 1 ? 0.14 : 0));
      o.frequency.setValueAtTime(fr, t); o.frequency.linearRampToValueAtTime(fr * rnd(0.9, 1.1), t + d);
      f1.frequency.setValueAtTime(v[0], t); f2.frequency.setValueAtTime(v[1], t);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.42 * pa.gain, t + 0.014); g.gain.linearRampToValueAtTime(0.0001, t + d);
      t += d + rnd(0.012, 0.035);
    }
    o.start(t0); o.stop(t + 0.05);
  },
  honk(x, y, z, type) {
    if (!sfx.ok()) return; const t = AUD.ctx.currentTime, pa = posAudio(x, y, z, 14), f = type === 'bus' ? 330 : type === 'truck' ? 392 : 466;
    for (const [k, d] of [[1, 0], [1.26, 0]]) { tone(f * k, 'square', t + d, 0.01, 0.05 * pa.gain, 0.16, null, pa.pan); tone(f * k, 'sawtooth', t + d, 0.01, 0.03 * pa.gain, 0.15, AUD.rev, pa.pan); }
  },
  carPass(x, y, z, v) {
    if (!sfx.ok()) return; const c = AUD.ctx, t = c.currentTime, pa = posAudio(x, y, z, 8), s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = AUD.noise; fl.type = 'bandpass'; fl.Q.value = 0.7; fl.frequency.setValueAtTime(900 + v * 60, t); fl.frequency.exponentialRampToValueAtTime(380 + v * 20, t + 1.6);
    p.pan.setValueAtTime(clamp(pa.pan * 1.4, -1, 1), t); p.pan.linearRampToValueAtTime(-clamp(pa.pan * 1.4, -1, 1), t + 1.6);
    s.connect(fl).connect(g).connect(p).connect(AUD.sfxBus); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.42 * Math.min(1, v / 9), t + 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
    s.start(t, Math.random() * 2); s.stop(t + 2);
    tone(70 + v * 3, 'sawtooth', t, 0.4, 0.035, 1.3, null, pa.pan, 52 + v * 2);
  },
  tonbi(x, y, z) {   // the black kite's whistle: piii — hyorororo
    if (!sfx.ok()) return; const c = AUD.ctx, t = c.currentTime, pa = posAudio(x, y, z, 70), o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), lfo = c.createOscillator(), lg = c.createGain();
    const v = 0.11 * Math.max(0.25, pa.gain);
    o.type = 'sine'; o.frequency.setValueAtTime(2550, t); o.frequency.linearRampToValueAtTime(2380, t + 0.55); o.frequency.setValueAtTime(2050, t + 0.66); o.frequency.linearRampToValueAtTime(1780, t + 1.55);
    lfo.frequency.setValueAtTime(0.1, t); lfo.frequency.setValueAtTime(11, t + 0.66); lg.gain.setValueAtTime(0, t); lg.gain.setValueAtTime(180, t + 0.66); lg.gain.linearRampToValueAtTime(90, t + 1.55); lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.08); g.gain.setValueAtTime(v, t + 0.5); g.gain.linearRampToValueAtTime(0.0001, t + 0.6);
    g.gain.linearRampToValueAtTime(v * 0.85, t + 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    p.pan.value = pa.pan; o.connect(g).connect(p); p.connect(AUD.sfxBus); p.connect(AUD.rev); o.start(t); lfo.start(t); o.stop(t + 1.7); lfo.stop(t + 1.7);
  },
  gull(x, y, z) {
    if (!sfx.ok()) return; const c = AUD.ctx, t0 = c.currentTime, pa = posAudio(x, y, z, 30);
    for (let i = 0; i < rint(2, 4); i++) { const t = t0 + i * rnd(0.22, 0.3), o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); o.type = 'sawtooth'; o.frequency.setValueAtTime(1150, t); o.frequency.linearRampToValueAtTime(1500, t + 0.06); o.frequency.linearRampToValueAtTime(1050, t + 0.18); f.type = 'bandpass'; f.frequency.value = 2100; f.Q.value = 3; p.pan.value = pa.pan; o.connect(f).connect(g).connect(p); p.connect(AUD.sfxBus); p.connect(AUD.rev); env(g, t, 0.02, 0.09 * Math.max(0.3, pa.gain), 0.17); o.start(t); o.stop(t + 0.22); }
  },
  flutter(x, z) { if (!sfx.ok()) return; const t = AUD.ctx.currentTime, pa = posAudio(x, TOWN_Y, z, 5); for (let i = 0; i < 10; i++) burst(t + i * 0.035, 'bandpass', rnd(900, 1500), 1.2, 0.12 * pa.gain, 0.03, null, pa.pan); },
  // distant school chime (Westminster quarters, as Japanese schools play it), echoing over the roofs
  school() {
    if (!sfx.ok()) return; const t0 = AUD.ctx.currentTime + 0.1, N = { E: 659.3, C: 523.3, D: 587.3, G: 392.0 };
    'ECDG GDEC'.replace(/ /g, '').split('').forEach((n, i) => { const t = t0 + i * 0.95 + (i >= 4 ? 0.6 : 0); for (const [k, a] of [[1, 0.05], [2.76, 0.012], [5.4, 0.006]]) tone(N[n] * k, 'sine', t, 0.01, a, 2.4, AUD.rev, -0.5); tone(N[n], 'triangle', t, 0.01, 0.015, 1.4, null, -0.5); });
  },
  // the 5 pm town chime through the public address speakers (an original little tune)
  townChime() {
    if (!sfx.ok()) return; const c = AUD.ctx, t0 = c.currentTime + 0.2;
    const bp = c.createBiquadFilter(), dl = c.createDelay(1.0), fb = c.createGain(), out = c.createGain();
    bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.5; dl.delayTime.value = 0.21; fb.gain.value = 0.38; out.gain.value = 0.9;
    bp.connect(out); bp.connect(dl); dl.connect(fb).connect(dl); dl.connect(out); out.connect(AUD.sfxBus); out.connect(AUD.rev);
    const mel = [0, 2, 4, 7, 9, 7, 4, -1, 4, 7, 9, 12, 9, 7, -1, -1, 7, 9, 7, 4, 2, 4, 2, -1, 2, 4, 7, 4, 2, 0, -1, -1];
    mel.forEach((s, i) => { if (s < 0) return; const f = 392 * Math.pow(2, s / 12), t = t0 + i * 0.52; tone(f, 'sine', t, 0.05, 0.11, 0.62, bp); tone(f * 2, 'sine', t, 0.05, 0.03, 0.4, bp); tone(f, 'triangle', t, 0.06, 0.04, 0.55, bp); });
  },
  stationChime(arrive) {
    if (!sfx.ok()) return; const t = AUD.ctx.currentTime + 0.1, pa = posAudio(36, TOWN_Y + 4, 81, 22);
    const seq = arrive ? [[659.3, 0], [523.3, 0.42]] : [[523.3, 0], [659.3, 0.22], [784, 0.44], [1046.5, 0.66], [784, 0.98], [880, 1.2], [1046.5, 1.42]];
    for (const [f, d] of seq) { tone(f, 'sine', t + d, 0.008, 0.12 * pa.gain, 0.9, AUD.rev, pa.pan); tone(f * 2, 'sine', t + d, 0.008, 0.025 * pa.gain, 0.5, null, pa.pan); }
  },
  bikeBell(x, y, z) {
    if (!sfx.ok()) return; const t = AUD.ctx.currentTime, pa = posAudio(x, y, z, 10);
    for (const d of [0, 0.16]) for (const [f, a] of [[2950, 0.16], [4420, 0.07], [6100, 0.03]]) tone(f, 'sine', t + d, 0.002, a * pa.gain, 0.5, AUD.rev, pa.pan);
  },
  stamp() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; tone(130, 'sine', t, 0.003, 0.45, 0.16, null, 0, 60); burst(t, 'lowpass', 1500, 0.7, 0.2, 0.08); },
  shutter() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; burst(t, 'highpass', 3000, 0.7, 0.4, 0.03); burst(t + 0.07, 'bandpass', 1800, 1, 0.3, 0.04); },
  paper() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; for (let i = 0; i < 8; i++) burst(t + i * 0.05 + Math.random() * 0.03, 'highpass', 2500, 0.5, 0.1, 0.04); },
  water() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; for (let i = 0; i < 6; i++) tone(rnd(500, 1100), 'sine', t + i * 0.09, 0.01, 0.05, 0.12, AUD.rev, 0, rnd(800, 1600)); burst(t, 'lowpass', 900, 0.6, 0.2, 0.6); },
  bell() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; for (const [f, a, d] of [[98, 0.25, 7], [196, 0.12, 5], [247, 0.08, 4], [370, 0.05, 3], [523, 0.03, 2]]) tone(f, 'sine', t, 0.02, a, d, AUD.rev); },
  uguisu(pan, v) {
    if (!sfx.ok()) return; const c = AUD.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), lfo = c.createOscillator(), lg = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(1150, t); o.frequency.linearRampToValueAtTime(1290, t + 0.95);
    o.frequency.setValueAtTime(1720, t + 1.12); o.frequency.setValueAtTime(2480, t + 1.28); o.frequency.exponentialRampToValueAtTime(1850, t + 1.65);
    lfo.frequency.value = 7; lg.gain.value = 14; lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.18); g.gain.setValueAtTime(v, t + 0.9); g.gain.linearRampToValueAtTime(0.0001, t + 1.02);
    g.gain.linearRampToValueAtTime(v * 0.9, t + 1.14); g.gain.linearRampToValueAtTime(0.0001, t + 1.24); g.gain.linearRampToValueAtTime(v, t + 1.3); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.72);
    p.pan.value = pan; o.connect(g).connect(p); p.connect(AUD.sfxBus); p.connect(AUD.rev); o.start(t); lfo.start(t); o.stop(t + 1.8); lfo.stop(t + 1.8);
  },
  sparrow(pan, v) { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; for (let i = 0; i < rint(2, 5); i++) tone(rnd(4200, 5200), 'sine', t + i * rnd(0.1, 0.16), 0.006, v, 0.06, null, pan, rnd(3300, 3900)); },
  crow(pan, v) { if (!sfx.ok()) return; const c = AUD.ctx, t0 = c.currentTime; for (let i = 0; i < rint(2, 3); i++) { const t = t0 + i * 0.55, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); o.type = 'sawtooth'; o.frequency.setValueAtTime(700, t); o.frequency.linearRampToValueAtTime(560, t + 0.35); f.type = 'bandpass'; f.frequency.value = 1150; f.Q.value = 2.5; p.pan.value = pan; o.connect(f).connect(g).connect(p); p.connect(AUD.sfxBus); p.connect(AUD.rev); env(g, t, 0.03, v, 0.34); o.start(t); o.stop(t + 0.42); } },
  xbell(k, pa) { if (!sfx.ok()) return; const t = AUD.ctx.currentTime, fs = k ? [760, 1810, 3010] : [700, 1690, 2860]; fs.forEach((f, i) => tone(f, i ? 'sine' : 'triangle', t, 0.002, [0.22, 0.1, 0.05][i] * pa.gain, [0.32, 0.22, 0.12][i], null, pa.pan)); },
  clackPair(pa) { if (!sfx.ok() || pa.gain < 0.01) return; const t = AUD.ctx.currentTime; for (const d of [0, 0.11]) { tone(85, 'sine', t + d, 0.003, 0.55 * pa.gain, 0.09, null, pa.pan, 50); burst(t + d, 'bandpass', 700, 1.5, 0.25 * pa.gain, 0.05, null, pa.pan); } },
  horn(pa) { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; for (const f of [660, 830]) tone(f, 'triangle', t, 0.05, 0.12 * pa.gain, 1.0, AUD.rev, pa.pan); },
  musicOn(on) { if (!AUD.ctx) return; AUD.music.gain.setTargetAtTime(on ? SETTINGS.musVol * 0.55 : 0, AUD.ctx.currentTime, 0.5); },
};
function playKoto(buf, t, v, pan, dest) {
  const c = AUD.ctx, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
  s.buffer = buf; s.playbackRate.setValueAtTime(1.012, t); s.playbackRate.linearRampToValueAtTime(1.0, t + 0.09);
  g.gain.value = v; p.pan.value = pan; s.connect(g).connect(p); p.connect(dest || AUD.music); p.connect(AUD.rev); s.start(t); s.stop(t + 3.5);
}
function musicTick() {
  const c = AUD.ctx; if (!c || !SETTINGS.music) return;
  const night = TOD.night > 0.5, bank = night ? AUD.ks.in : AUD.ks.yo, beatLen = night ? 0.98 : 0.86;
  while (AUD.next < c.currentTime + 0.25) {
    const t = AUD.next; AUD.next += beatLen; AUD.beat++;
    if (AUD.rest > 0) { AUD.rest--; }
    else {
      if (chance(0.72)) {
        AUD.deg = clamp(AUD.deg + pick([-2, -1, -1, 0, 1, 1, 2]), 0, bank.length - 1);
        playKoto(bank[AUD.deg], t, rnd(0.22, 0.32), rnd(-0.35, 0.35));
        if (chance(0.22)) { const d2 = clamp(AUD.deg + pick([-1, 1, 2]), 0, bank.length - 1); playKoto(bank[d2], t + beatLen * 0.5, 0.18, rnd(-0.3, 0.3)); }
        if (chance(0.08)) playKoto(bank[clamp(AUD.deg + 5, 0, bank.length - 1)], t + 0.06, 0.1, 0.4);
      }
      if (++AUD.phrase > rint(7, 12)) { AUD.phrase = 0; AUD.rest = rint(2, 4); }
    }
    if (AUD.beat % 4 === 0) playKoto(AUD.ks.bass[pick([0, 0, 1, 2, 3])], t, 0.2, -0.1);
    if (AUD.beat % 16 === 0) padChord(t, night);
  }
}
function padChord(t, night) {
  const c = AUD.ctx, roots = night ? [[146.8, 220, 311.1], [130.8, 196, 293.7], [155.6, 233.1, 349.2]] : [[146.8, 220, 329.6], [130.8, 196, 293.7], [164.8, 246.9, 392]];
  const ch = pick(roots), out = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; out.connect(lp); lp.connect(AUD.music); lp.connect(AUD.rev);
  out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(0.05, t + 3.5); out.gain.linearRampToValueAtTime(0.0001, t + 14);
  for (const f of ch) for (const det of [-4, 4]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = det; o.connect(out); o.start(t); o.stop(t + 14.2); }
}
function audioUpdate(dt) {
  const c = AUD.ctx; if (!c) return;
  const now = c.currentTime, L = AUD.loops, cx = camera.position.x, cz = camera.position.z, w = U.wind.value.z;
  L.wind.g.gain.setTargetAtTime(0.035 + 0.09 * w, now, 0.4);
  L.leaves.g.gain.setTargetAtTime((0.01 + 0.03 * w) * (1 - TOD.night * 0.5), now, 0.4);
  const dr = Math.max(0, Math.abs(cx - RIVER_X) - 7), inR = cz > RIVER_Z0 - 10 && cz < RIVER_Z1 + 5;
  L.river.g.gain.setTargetAtTime(inR ? 0.13 / (1 + dr / 7) : 0, now, 0.3);
  L.river.p.pan.setTargetAtTime(posAudio(RIVER_X, WATER_Y, cz).pan, now, 0.3);
  const ds = Math.max(0, shoreZ(cx) - cz), swell = 0.6 + 0.4 * Math.sin(U.time.value * 0.45);
  L.sea.g.gain.setTargetAtTime(0.28 * swell / (1 + ds / 25), now, 0.3);
  // train rumble
  if (TRAIN.g) { const pa = posAudio(TRAIN.x, RAIL_TOP + 1, RAIL_Z, 25), sp = Math.abs(TRAIN.v); L.train.g.gain.setTargetAtTime(pa.gain * (0.05 + 0.5 * sp / 12.5), now, 0.15); L.train.p.pan.setTargetAtTime(pa.pan, now, 0.15); }
  // crossing bells
  if (XING.active) { AUD.xbellT -= dt; if (AUD.xbellT <= 0) { AUD.xbellT += 0.42; AUD.xbellK ^= 1; sfx.xbell(AUD.xbellK, posAudio(0, TOWN_Y + 2.5, RAIL_Z, 18)); } } else AUD.xbellT = 0;
  // birds and crows by time of day
  AUD.birdT -= dt;
  if (AUD.birdT <= 0) {
    AUD.birdT = rnd(5, 13); const pan = rnd(-0.8, 0.8);
    if (TOD.elev > 3) { if (chance(0.55)) sfx.uguisu(pan, rnd(0.04, 0.08)); else sfx.sparrow(pan, rnd(0.03, 0.06)); }
    else if (TOD.elev > -4) sfx.crow(pan, 0.06);
  }
  // people around you make the murmur; kids in the park by day
  if (AUD.crowd) {
    let lvl = 0;
    for (const p of PEOPLE) { if (!p.vis || p.bike) continue; const d = Math.hypot(p.x - cx, p.z - cz); if (d < 20) lvl += (1 - d / 20) * (1 - d / 20) * (p.sit ? 1.8 : p.clerk ? 0.6 : 1); }
    AUD.crowd.g.gain.setTargetAtTime(Math.min(0.3, lvl * 0.045), now, 0.6);
    const dk = Math.hypot(cx + 108, cz - 40), kids = TOD.hour > 9 && TOD.hour < 17.5 ? Math.max(0, 1 - dk / 45) : 0;
    AUD.kids.g.gain.setTargetAtTime(kids * kids * 0.16, now, 0.8);
  }
  const mn = Math.floor(TOD.hour * 60);
  if (AUD.lastMin !== undefined && mn !== AUD.lastMin && Math.abs(mn - AUD.lastMin) < 5) {
    if (mn === 8 * 60 + 30 || mn === 12 * 60 + 20 || mn === 15 * 60 + 40) sfx.school();
    if (mn === 17 * 60) { sfx.townChime(); toast('傍晚五点的广播铃声响了：孩子们该回家啦', 3800); }
  }
  AUD.lastMin = mn;
  if (TRAIN.state !== AUD.trainState) { if (TRAIN.state === 'dwell') sfx.stationChime(true); else if (AUD.trainState === 'dwell') sfx.stationChime(false); AUD.trainState = TRAIN.state; }
  // temple-style evening and morning bell
  const hr = Math.floor(TOD.hour);
  if (AUD.lastHour !== -1 && hr !== AUD.lastHour && (hr === 6 || hr === 18)) sfx.bell();
  AUD.lastHour = hr;
  musicTick();
}
