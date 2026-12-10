// ============================================================ procedural textures
const T = {};
function dataTex(w, h, fn, { srgb = true, repeat = true } = {}) {
  const data = new Uint8Array(w * h * 4), o = [0, 0, 0, 1];
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    o[3] = 1; fn(x, y, o);
    data[i] = (clamp(o[0], 0, 1) * 255 + 0.5) | 0; data[i + 1] = (clamp(o[1], 0, 1) * 255 + 0.5) | 0;
    data[i + 2] = (clamp(o[2], 0, 1) * 255 + 0.5) | 0; data[i + 3] = (clamp(o[3], 0, 1) * 255 + 0.5) | 0;
  }
  return finishData(new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType), srgb, repeat);
}
function finishData(t, srgb, repeat = true) {
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = MAXANISO; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; return t;
}
function normalTex(hA, w, h, k) {
  return dataTex(w, h, (x, y, o) => {
    const xl = (x - 1 + w) % w, xr = (x + 1) % w, yu = (y - 1 + h) % h, yd = (y + 1) % h;
    const dx = (hA[y * w + xr] - hA[y * w + xl]) * k, dy = (hA[yd * w + x] - hA[yu * w + x]) * k;
    const l = Math.hypot(dx, dy, 1); o[0] = -dx / l * 0.5 + 0.5; o[1] = -dy / l * 0.5 + 0.5; o[2] = 1 / l * 0.5 + 0.5;
  }, { srgb: false });
}
let W1 = 0, W2 = 0, WID = 0;
function worley(u, v, Gx, Gy, seed) {
  const x = u * Gx, y = v * Gy, ix = Math.floor(x), iy = Math.floor(y);
  W1 = 9; W2 = 9; WID = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j, wx = ((cx % Gx) + Gx) % Gx, wy = ((cy % Gy) + Gy) % Gy;
    const px = cx + 0.1 + 0.8 * hash2(wx + seed, wy), py = cy + 0.1 + 0.8 * hash2(wx, wy + seed * 3 + 7);
    const d = Math.hypot(px - x, py - y);
    if (d < W1) { W2 = W1; W1 = d; WID = wx + wy * 97; } else if (d < W2) W2 = d;
  }
}
const st = (n, c) => clamp((n - 0.5) * c + 0.5, 0, 1);

function makeBaseTextures() {
  T.noise = dataTex(256, 256, (x, y, o) => { const u = x / 256, v = y / 256; o[0] = st(pfbm(u, v, 4, 5, 1), 1.8); o[1] = st(pfbm(u, v, 8, 4, 2), 1.8); o[2] = st(pfbm(u, v, 4, 4, 5), 1.8); o[3] = st(pfbm(u, v, 16, 3, 4), 1.9); }, { srgb: false });
  { const n = 256, hA = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n; hA[y * n + x] = pfbm(u, v, 6, 4, 11) * 0.7 + pfbm(u, v, 14, 3, 12) * 0.3; }
    T.waterN = normalTex(hA, n, n, 5.5); }
  T.asphalt = dataTex(512, 512, (x, y, o) => {
    const u = x / 512, v = y / 512, h = hash2(x, y);
    let b = 0.43 + (pfbm(u, v, 8, 4, 21) - 0.5) * 0.12 + (h - 0.5) * 0.07 + (pfbm(u, v, 2, 3, 22) - 0.5) * 0.08;
    if (h > 0.992) b += 0.12; else if (h < 0.004) b -= 0.1;
    o[0] = b * 0.97; o[1] = b * 0.985; o[2] = b * 1.03;
  });
  T.pave = dataTex(512, 512, (x, y, o) => {
    const row = Math.floor(y / 64), off = (row % 2) * 64, xx = (x + off) % 512, col = Math.floor(xx / 128);
    const lx = xx % 128, ly = y % 64, edge = Math.min(lx, 127 - lx, ly, 63 - ly);
    let b = 0.64 + hash2(col + 50, row) * 0.13 + (pfbm(x / 512, y / 512, 16, 3, 31) - 0.5) * 0.09 + (hash2(x, y + 999) - 0.5) * 0.04;
    if (edge < 2) b = 0.36; else if (edge < 4) b *= 0.88; else if (lx < 7 || ly < 6) b *= 1.04;
    o[0] = b; o[1] = b * 0.975; o[2] = b * 0.93;
  });
  T.grass = dataTex(512, 512, (x, y, o) => {
    const u = x / 512, v = y / 512, s = pfbm(u, v, 96, 2, 41, 12), m = pfbm(u, v, 4, 4, 42), h = hash2(x, y);
    const k = 0.82 + 0.36 * s;
    o[0] = lerp(0.33, 0.52, m) * k; o[1] = lerp(0.52, 0.68, m) * k; o[2] = lerp(0.17, 0.25, m) * k;
    if (h > 0.9975) { o[0] = 0.98; o[1] = 0.95; o[2] = 0.7; } else if (h > 0.9955) { o[0] = 0.95; o[1] = 0.95; o[2] = 0.95; }
  });
  T.dirt = dataTex(512, 512, (x, y, o) => {
    const u = x / 512, v = y / 512, b = pfbm(u, v, 8, 5, 51), h = hash2(x, y);
    let k = 0.9 + (h - 0.5) * 0.12; if (h > 0.985) k = 1.18; else if (h < 0.01) k = 0.7;
    o[0] = lerp(0.52, 0.64, b) * k; o[1] = lerp(0.45, 0.56, b) * k; o[2] = lerp(0.35, 0.44, b) * k;
  });
  T.sand = dataTex(512, 512, (x, y, o) => {
    const u = x / 512, v = y / 512, h = hash2(x, y);
    const rip = Math.sin((v * 22 + pfbm(u, v, 4, 3, 61) * 3.0) * TAU) * 0.025;
    let b = 0.95 + rip + (h - 0.5) * 0.06 + (pfbm(u, v, 8, 3, 62) - 0.5) * 0.05;
    if (h > 0.998) b = 1.08;
    o[0] = 0.9 * b; o[1] = 0.83 * b; o[2] = 0.68 * b;
  });
  T.gravel = dataTex(512, 512, (x, y, o) => {
    worley(x / 512, y / 512, 26, 26, 5);
    const gap = W2 - W1, tone = 0.74 + hash2(WID, 3) * 0.2, sh = 0.82 + 0.18 * (1 - Math.min(1, W1 * 1.6));
    let b = tone * sh; if (gap < 0.06) b *= 0.55;
    o[0] = b; o[1] = b * 0.98; o[2] = b * 0.94;
  });
  T.plaster = dataTex(512, 512, (x, y, o) => {
    const u = x / 512, v = y / 512;
    const b = 0.95 + (pfbm(u, v, 8, 4, 71) - 0.5) * 0.05 - Math.max(0, pnoise(u * 70, v * 2.5, 70, 3, 72) - 0.62) * 0.1 + (hash2(x, y) - 0.5) * 0.02;
    o[0] = b; o[1] = b * 0.99; o[2] = b * 0.965;
  });
  T.siding = dataTex(512, 512, (x, y, o) => {
    const ly = y % 64; let b = 0.93 - (ly / 64) * 0.06 + (pfbm(x / 512, y / 512, 8, 3, 75) - 0.5) * 0.04;
    if (ly < 3) b = 0.62; else if (ly < 5) b *= 0.9;
    if ((x + Math.floor(y / 64) * 173) % 512 < 2) b *= 0.8;
    o[0] = b; o[1] = b; o[2] = b * 0.985;
  });
  T.wood = dataTex(512, 512, (x, y, o) => {
    const lx = x % 64, board = Math.floor(x / 64);
    const g = Math.sin(x * 0.42 + pfbm(x / 512, y / 512, 4, 3, 81, 32) * 38) * 0.5 + 0.5;
    let b = (0.82 + 0.18 * g) * (0.86 + hash2(board, 9) * 0.22);
    if (lx < 2) b *= 0.45;
    o[0] = 0.62 * b; o[1] = 0.47 * b; o[2] = 0.33 * b;
  });
  T.tilewall = dataTex(512, 512, (x, y, o) => {
    const row = Math.floor(y / 16), off = (row % 2) * 16, xx = (x + off) % 512, col = Math.floor(xx / 32);
    const edge = Math.min(xx % 32, y % 16);
    let b = 0.78 + hash2(col, row + 40) * 0.16;
    if (edge < 2) b = 0.62;
    o[0] = b; o[1] = b * 0.93; o[2] = b * 0.84;
  });
  { const n = 512, hA = new Float32Array(n * n);
    T.roof = dataTex(n, n, (x, y, o) => {
      const ul = (x % 128) / 128, vl = (y % 128) / 128, tx = Math.floor(x / 128), ty = Math.floor(y / 128);
      let h = (0.5 + 0.5 * Math.cos(ul * TAU)) * 0.75 + (1 - vl) * 0.4;
      if (vl > 0.95) h -= (vl - 0.95) * 8;
      hA[y * n + x] = h;
      let b = 0.5 * (0.72 + 0.4 * h) + (hash2(tx, ty + 300) - 0.5) * 0.08 + (pfbm(x / n, y / n, 16, 3, 91) - 0.5) * 0.06;
      if (vl < 0.035) b *= 0.55;
      o[0] = b; o[1] = b * 1.01; o[2] = b * 1.05;
    });
    T.roofN = normalTex(hA, n, n, 3.2); }
  T.concrete = dataTex(512, 512, (x, y, o) => {
    const u = x / 512, v = y / 512, h = hash2(x, y);
    let b = 0.72 + (pfbm(u, v, 8, 5, 95) - 0.5) * 0.12 + (h - 0.5) * 0.03; if (h > 0.994) b -= 0.15;
    o[0] = b; o[1] = b * 0.995; o[2] = b * 0.975;
  });
  { const n = 512, hA = new Float32Array(n * n);
    T.stonewall = dataTex(n, n, (x, y, o) => {
      worley(x / n, y / n, 6, 9, 13);
      const e = W2 - W1, stone = smoothstep(0.02, 0.2, e), nz = pfbm(x / n, y / n, 16, 3, 14);
      hA[y * n + x] = stone * 0.9 + nz * 0.25;
      const t = 0.5 + hash2(WID, 11) * 0.2, warm = hash2(WID, 12) * 0.06;
      let b = (t + (nz - 0.5) * 0.12) * (0.75 + 0.25 * stone);
      if (e < 0.035) b = 0.27;
      o[0] = b + warm; o[1] = b + warm * 0.5; o[2] = b - warm * 0.2;
    });
    T.stonewallN = normalTex(hA, n, n, 4.0); }
  T.granite = dataTex(512, 512, (x, y, o) => {
    const h = hash2(x, y); let b = 0.7 + (pfbm(x / 512, y / 512, 16, 3, 101) - 0.5) * 0.09;
    if (h > 0.9) b -= 0.13; else if (h < 0.05) b += 0.07;
    o[0] = b; o[1] = b * 0.99; o[2] = b * 0.955;
  });
  T.bark = dataTex(512, 512, (x, y, o) => {
    const u = x / 512, v = y / 512;
    const len = pnoise(u * 10, v * 110, 10, 110, 111), fis = pfbm(u, v, 24, 3, 112, 3);
    let b = 0.85 + (fis - 0.5) * 0.4;
    let r = 0.30 * b, g = 0.235 * b, bl = 0.215 * b;
    if (len > 0.7) { r += 0.12; g += 0.1; bl += 0.08; }
    o[0] = r; o[1] = g; o[2] = bl;
  });
}

// ---- alpha textures drawn on canvas, then alpha-bled so mipmaps keep their colour
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function bleedTex(cv, bleed) {
  const g = cv.getContext('2d'), img = g.getImageData(0, 0, cv.width, cv.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; if (a < 0.98) { d[i] = d[i] * a + bleed[0] * (1 - a); d[i + 1] = d[i + 1] * a + bleed[1] * (1 - a); d[i + 2] = d[i + 2] * a + bleed[2] * (1 - a); } }
  return finishData(new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), cv.width, cv.height, THREE.RGBAFormat), true);
}
function makeFoliageTextures() {
  // sakura blossom clusters
  let cv = mkCanvas(512, 512), g = cv.getContext('2d');
  const pals = [['#f2a9c0', '#fff0f5'], ['#f7c5d3', '#fffafb'], ['#ec9ab3', '#fde4ec'], ['#f5b6c9', '#fff4f7']];
  const flower = (x, y, r, rot, p) => {
    g.save(); g.translate(x, y); g.rotate(rot);
    for (let i = 0; i < 5; i++) {
      g.save(); g.rotate(i * TAU / 5);
      const gr = g.createRadialGradient(0, r * 0.1, r * 0.05, 0, r * 0.45, r * 0.8);
      gr.addColorStop(0, p[0]); gr.addColorStop(1, p[1]); g.fillStyle = gr;
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(r * 0.42, r * 0.22, r * 0.5, r * 0.85, r * 0.12, r * 0.98); g.lineTo(0, r * 0.86); g.lineTo(-r * 0.12, r * 0.98); g.bezierCurveTo(-r * 0.5, r * 0.85, -r * 0.42, r * 0.22, 0, 0); g.fill();
      g.restore();
    }
    g.fillStyle = '#d8577f'; g.beginPath(); g.arc(0, 0, r * 0.17, 0, TAU); g.fill();
    g.fillStyle = '#f0c25e'; for (let i = 0; i < 8; i++) { const a = i * TAU / 8; g.beginPath(); g.arc(Math.cos(a) * r * 0.27, Math.sin(a) * r * 0.27, r * 0.05, 0, TAU); g.fill(); }
    g.restore();
  };
  for (let c = 0; c < 11; c++) {
    const a = rnd(0, TAU), rr = c === 0 ? 0 : rnd(60, 175), cx = 256 + Math.cos(a) * rr, cy = 256 + Math.sin(a) * rr;
    const nF = rint(9, 15);
    for (let f = 0; f < nF; f++) {
      const fa = rnd(0, TAU), fr = rnd(0, 52) * Math.sqrt(rand()), fx = cx + Math.cos(fa) * fr, fy = cy + Math.sin(fa) * fr;
      if (Math.hypot(fx - 256, fy - 256) > 222) continue;
      if (chance(0.12)) { g.fillStyle = chance(0.5) ? '#e26b93' : '#ee8fae'; g.beginPath(); g.ellipse(fx, fy, rnd(5, 8), rnd(7, 10), rnd(0, 3), 0, TAU); g.fill(); }
      else flower(fx, fy, rnd(17, 29), rnd(0, TAU), pick(pals));
    }
  }
  T.blossom = bleedTex(cv, [250, 205, 220]);
  // pine needle pads
  cv = mkCanvas(512, 512); g = cv.getContext('2d'); g.lineCap = 'round';
  for (let c = 0; c < 26; c++) {
    const a = rnd(0, TAU), rr = rnd(0, 170), cx = 256 + Math.cos(a) * rr, cy = 256 + Math.sin(a) * rr * 0.8;
    g.fillStyle = 'rgba(32,52,30,0.95)'; g.beginPath(); g.ellipse(cx, cy, 34, 22, rnd(-0.3, 0.3), 0, TAU); g.fill();
    for (let k = 0; k < 70; k++) {
      const na = rnd(0, TAU), l = rnd(16, 44);
      g.strokeStyle = pick(['#2b4529', '#3a5a33', '#4d6e3b', '#5f7f45']); g.lineWidth = rnd(1.6, 2.8);
      g.beginPath(); g.moveTo(cx + Math.cos(na) * 6, cy + Math.sin(na) * 4); g.lineTo(cx + Math.cos(na) * l, cy + Math.sin(na) * l * 0.65); g.stroke();
    }
  }
  T.pine = bleedTex(cv, [50, 75, 45]);
  // broadleaf clusters
  const leafDraw = (gg, n, bigBg) => {
    for (let c = 0; c < n; c++) {
      const a = rnd(0, TAU), rr = bigBg ? rnd(0, 360) : rnd(0, 180), cx = 256 + Math.cos(a) * rr, cy = 256 + Math.sin(a) * rr;
      for (let k = 0; k < 16; k++) {
        const la = rnd(0, TAU), ld = rnd(0, 34), lx = cx + Math.cos(la) * ld, ly = cy + Math.sin(la) * ld;
        gg.save(); gg.translate(((lx % 512) + 512) % 512, ((ly % 512) + 512) % 512); gg.rotate(rnd(0, TAU));
        gg.fillStyle = pick(['#3d6a2e', '#4f7d33', '#5f8f3a', '#6f9e45', '#7fae4f', '#355f2a']);
        gg.beginPath(); gg.ellipse(0, 0, rnd(9, 15), rnd(4.5, 7), 0, 0, TAU); gg.fill();
        gg.strokeStyle = 'rgba(255,255,220,0.25)'; gg.lineWidth = 1; gg.beginPath(); gg.moveTo(-10, 0); gg.lineTo(10, 0); gg.stroke();
        gg.restore();
      }
    }
  };
  cv = mkCanvas(512, 512); g = cv.getContext('2d'); leafDraw(g, 34, false);
  T.leaf = bleedTex(cv, [80, 120, 55]);
  cv = mkCanvas(512, 512); g = cv.getContext('2d'); g.fillStyle = '#2c4a25'; g.fillRect(0, 0, 512, 512); leafDraw(g, 90, true);
  T.hedge = new THREE.CanvasTexture(cv); T.hedge.colorSpace = THREE.SRGBColorSpace; T.hedge.wrapS = T.hedge.wrapT = THREE.RepeatWrapping; T.hedge.anisotropy = MAXANISO;
}

// ---- atlases with text: windows, signs
const FONT_SERIF = '"Noto Serif JP","Hiragino Mincho ProN","Yu Mincho","YuMincho","Songti SC","SimSun",serif';
const FONT_SANS = '"Noto Sans SC","Hiragino Kaku Gothic ProN","Hiragino Sans","Yu Gothic","Meiryo","PingFang SC","Microsoft YaHei",sans-serif';
const WIN = [];  // uv rects of window cells
const SIGN = {}; // uv rects by key
function fitText(g, text, maxW, size, weight, family) {
  let s = size; g.font = `${weight} ${s}px ${family}`;
  while (g.measureText(text).width > maxW && s > 8) { s -= 2; g.font = `${weight} ${s}px ${family}`; }
  return s;
}
function vText(g, text, x, y, h, weight, family, color) {
  const n = [...text].length, s = Math.min(h / n * 0.92, 200);
  g.font = `${weight} ${s}px ${family}`; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...text].forEach((ch, i) => g.fillText(ch, x, y + (i + 0.5) * (h / n)));
}
function makeWindowAtlas() {
  const W = 1024, H = 1536, cc = mkCanvas(W, H), ec = mkCanvas(W, H), g = cc.getContext('2d'), e = ec.getContext('2d');
  e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  const S = 256;
  const glass = (x, y, w, h, lit, warm = '#ffd08a') => {
    const gr = g.createLinearGradient(x, y, x + w * 0.4, y + h);
    gr.addColorStop(0, '#8fa7bf'); gr.addColorStop(0.45, '#4e6680'); gr.addColorStop(1, '#2b394b');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.moveTo(x + w * 0.15, y); g.lineTo(x + w * 0.35, y); g.lineTo(x + w * 0.05, y + h); g.lineTo(x, y + h); g.lineTo(x, y + h * 0.7); g.fill();
    if (lit) { const eg = e.createLinearGradient(x, y, x, y + h); eg.addColorStop(0, warm); eg.addColorStop(1, '#c98a4a'); e.fillStyle = eg; e.fillRect(x, y, w, h); }
  };
  const curtain = (x, y, w, h, col, lit) => {
    g.fillStyle = col; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(0,0,0,0.12)'; for (let i = 0; i < w; i += 9) g.fillRect(x + i, y, 3, h);
    if (lit) { e.fillStyle = 'rgba(255,190,120,0.75)'; e.fillRect(x, y, w, h); e.fillStyle = 'rgba(0,0,0,0.2)'; for (let i = 0; i < w; i += 9) e.fillRect(x + i, y, 3, h); }
  };
  const frameRect = (x, y, w, h, col, t) => { g.fillStyle = col; g.fillRect(x, y, w, t); g.fillRect(x, y + h - t, w, t); g.fillRect(x, y, t, h); g.fillRect(x + w - t, y, t, h); };
  const cells = [];
  const cell = (fn) => { const i = cells.length, cx = (i % 4) * S, cy = Math.floor(i / 4) * S; fn(cx, cy); cells.push([cx, cy]); };
  const sliding = (curt, lit) => (x, y) => {
    g.fillStyle = '#b9bec4'; g.fillRect(x, y, S, S);
    const m = 12, pw = (S - m * 3) / 2;
    for (let i = 0; i < 2; i++) { const px = x + m + i * (pw + m); glass(px, y + m, pw, S - 2 * m, lit); if (curt) curtain(i ? px + pw * 0.42 : px, y + m, pw * 0.58, S - 2 * m, curt, lit); }
    frameRect(x, y, S, S, '#9aa0a7', 8);
  };
  cell(sliding('#e9dcc0', true)); cell(sliding('#e9dcc0', false)); cell(sliding('#9fc1c9', true)); cell(sliding('rgba(240,240,235,0.7)', false));
  const frosted = lit => (x, y) => { g.fillStyle = '#c3c7cb'; g.fillRect(x, y, S, S); g.fillStyle = '#dfe6ea'; g.fillRect(x + 16, y + 16, S - 32, S - 32); g.fillStyle = 'rgba(160,175,190,0.5)'; for (let i = 0; i < 40; i++) g.fillRect(x + 16 + rnd(0, S - 40), y + 16 + rnd(0, S - 40), 6, 6);
    if (lit) { e.fillStyle = '#ffe2b0'; e.fillRect(x + 16, y + 16, S - 32, S - 32); } frameRect(x, y, S, S, '#a3a8ad', 10); };
  cell(frosted(true)); cell(frosted(false));
  const koshi = lit => (x, y) => { g.fillStyle = lit ? '#e9c98f' : '#2a2018'; g.fillRect(x, y, S, S); if (lit) { e.fillStyle = '#ffc677'; e.fillRect(x, y, S, S); }
    g.fillStyle = '#4a3322'; e.fillStyle = '#000'; for (let i = 0; i < S; i += 16) { g.fillRect(x + i, y, 9, S); e.fillRect(x + i, y, 9, S); } frameRect(x, y, S, S, '#3a281a', 12); e.fillRect(x, y, S, 12); };
  cell(koshi(true)); cell(koshi(false));
  cell((x, y) => { g.fillStyle = '#6b4a31'; g.fillRect(x, y, S, S); g.fillStyle = '#5a3d28'; for (let i = 0; i < S; i += 21) g.fillRect(x + i, y, 4, S); glass(x + 40, y + 30, 50, 190, true); glass(x + 166, y + 30, 50, 190, true); g.fillStyle = '#c8a86a'; g.fillRect(x + 120, y + 120, 16, 30); });
  cell((x, y) => { g.fillStyle = '#c4c8cc'; g.fillRect(x, y, S, S); glass(x + 18, y + 18, S - 36, S - 36, false); g.fillStyle = '#9aa0a7'; g.fillRect(x + S / 2 - 4, y, 8, S); g.fillStyle = '#d0d4d8'; for (let i = 1; i < 4; i++) g.fillRect(x + 18, y + 18 + i * 55, S - 36, 4); });
  cell((x, y) => { // shop glass front with shelves
    g.fillStyle = '#9da3a9'; g.fillRect(x, y, S, S); glass(x + 8, y + 8, S - 16, S - 16, true, '#fff0d0');
    for (let r = 0; r < 4; r++) for (let k = 0; k < 9; k++) { g.fillStyle = `hsl(${rnd(0, 360)},45%,${rnd(45, 70)}%)`; g.fillRect(x + 18 + k * 25, y + 40 + r * 52, 18, 26); e.fillStyle = `hsl(${rnd(20, 60)},70%,${rnd(55, 75)}%)`; e.fillRect(x + 18 + k * 25, y + 40 + r * 52, 18, 26); }
    frameRect(x, y, S, S, '#80868c', 8); g.fillStyle = '#80868c'; g.fillRect(x + S / 2 - 4, y, 8, S); });
  cell((x, y) => { g.fillStyle = '#b8bcc0'; g.fillRect(x, y, S, S); for (let i = 0; i < S; i += 10) { g.fillStyle = i % 20 ? '#a9adb2' : '#c9cdd1'; g.fillRect(x, y + i, S, 6); } g.fillStyle = '#8e9398'; g.fillRect(x, y + S - 18, S, 18); });
  cell((x, y) => { g.fillStyle = '#efe6cf'; g.fillRect(x, y, S, S); e.fillStyle = '#ffd59a'; e.fillRect(x, y, S, S); g.fillStyle = '#5a412c'; e.fillStyle = '#2a1a10'; for (let i = 0; i <= S; i += 42) { g.fillRect(x + i - 3, y, 6, S); e.fillRect(x + i - 3, y, 6, S); } for (let j = 0; j <= S; j += 64) { g.fillRect(x, y + j - 3, S, 6); e.fillRect(x, y + j - 3, S, 6); } });
  const balc = lit => (x, y) => { g.fillStyle = '#b5bac0'; g.fillRect(x, y, S, S); const m = 10, pw = (S - 3 * m) / 2; for (let i = 0; i < 2; i++) { glass(x + m + i * (pw + m), y + m, pw, S - 2 * m, lit); } curtain(x + m, y + m, pw * 0.6, S - 2 * m, lit ? '#f0e2c4' : '#d8d2c6', lit); frameRect(x, y, S, S, '#959ba2', 8); };
  cell(balc(true)); cell(balc(false));
  cell((x, y) => { g.fillStyle = '#d7dbd8'; g.fillRect(x, y, S, S); g.fillStyle = '#c2c8c5'; g.fillRect(x + 20, y + 20, S - 40, S - 24); g.fillStyle = '#8b9290'; g.fillRect(x + 190, y + 130, 18, 8); g.fillStyle = '#ffffff'; g.fillRect(x + 100, y + 40, 56, 22); g.fillStyle = '#334'; g.font = `700 18px ${FONT_SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(rint(101, 208)), x + 128, y + 51); });
  cell((x, y) => { g.fillStyle = '#e6e6e1'; g.fillRect(x, y, S, S); g.fillStyle = '#c9cac6'; for (let i = 20; i < S - 20; i += 10) g.fillRect(x + 20, y + i, S - 40, 5); g.fillStyle = '#9fa19d'; g.beginPath(); g.arc(x + 128, y + 128, 92, 0, TAU); g.fill(); g.fillStyle = '#5c5e5a'; for (let i = 0; i < 6; i++) { g.save(); g.translate(x + 128, y + 128); g.rotate(i * TAU / 6); g.fillRect(-6, 0, 12, 80); g.restore(); } });
  cell((x, y) => { g.fillStyle = '#f2f2ee'; g.fillRect(x, y, S, S); glass(x + 6, y + 6, S - 12, S - 12, true, '#ffffff'); e.fillStyle = '#fffdf4'; e.fillRect(x + 6, y + 6, S - 12, S - 12);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 10; k++) { const c = `hsl(${rnd(0, 360)},55%,${rnd(50, 70)}%)`; g.fillStyle = c; g.fillRect(x + 14 + k * 23, y + 50 + r * 46, 16, 20); e.fillStyle = c; e.fillRect(x + 14 + k * 23, y + 50 + r * 46, 16, 20); } });
  cell((x, y) => { g.fillStyle = '#e8e2cf'; g.fillRect(x, y, S, S); glass(x + 14, y + 20, S - 28, S - 60, true, '#fff3d6'); frameRect(x + 14, y + 20, S - 28, S - 60, '#3c3c3c', 10); });
  cell((x, y) => { g.fillStyle = '#e8e2cf'; g.fillRect(x, y, S, S); glass(x + 30, y + 16, S - 60, 120, true, '#fff3d6'); g.fillStyle = '#6e6e6e'; g.fillRect(x + 30, y + 140, S - 60, S - 150); g.fillStyle = '#555'; g.fillRect(x + S / 2 - 3, y + 16, 6, S - 20); });
  cell((x, y) => { g.fillStyle = '#a9adb0'; g.fillRect(x, y, S, S); for (let i = 0; i < S; i += 8) { g.fillStyle = (i / 8) % 2 ? '#9a9ea2' : '#b9bdc0'; g.fillRect(x, y + i, S, 5); } });
  cell((x, y) => { g.fillStyle = '#c8402c'; g.fillRect(x, y, S, S); g.fillStyle = '#f5e7c6'; g.fillRect(x + 14, y + 14, S - 28, S - 28); e.fillStyle = '#5a3a18'; e.fillRect(x + 14, y + 14, S - 28, S - 28); g.fillStyle = '#c8402c'; e.fillStyle = '#000'; for (let i = 14; i < S; i += 22) { g.fillRect(x + i, y, 6, S); e.fillRect(x + i, y, 6, S); g.fillRect(x, y + i, S, 6); e.fillRect(x, y + i, S, 6); } });
  cell((x, y) => { g.fillStyle = '#d9d4c7'; g.fillRect(x, y, S, S); glass(x + 20, y + 20, S - 40, S - 40, false); g.fillStyle = '#6a6a6a'; for (let i = 30; i < S - 20; i += 28) g.fillRect(x + i, y + 20, 6, S - 40); });
  for (const [cx, cy] of cells) WIN.push([cx / W, 1 - (cy + S) / H, (cx + S) / W, 1 - cy / H]);
  T.win = new THREE.CanvasTexture(cc); T.winE = new THREE.CanvasTexture(ec);
  for (const t of [T.win, T.winE]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO; }
}
const WI = { slideLit: 0, slide: 1, slide2Lit: 2, slide2: 3, frostLit: 4, frost: 5, koshiLit: 6, koshi: 7, doorWood: 8, doorAlu: 9, shopGlass: 10, shutter: 11, shoji: 12, balcLit: 13, balc: 14, aptDoor: 15, ac: 16, konbini: 17, trainWin: 18, trainDoor: 19, garage: 20, shrineDoor: 21, kitchen: 22 };

function makeSignAtlas() {
  const W = 2048, H = 4096, cc = mkCanvas(W, H), ec = mkCanvas(W, H), g = cc.getContext('2d'), e = ec.getContext('2d');
  e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  g.fillStyle = '#777'; g.fillRect(0, 0, W, H);
  let ax = 0, ay = 0, rowH = 0;
  const alloc = (w, h) => { if (ax + w > W) { ax = 0; ay += rowH + 4; rowH = 0; } const r = { x: ax, y: ay, w, h }; ax += w + 4; rowH = Math.max(rowH, h); return r; };
  const RECTS = {}, reg = (key, r) => { RECTS[key] = r; return r; };
  const both = (fn, lit, k = 1) => { fn(g); if (lit) { e.save(); e.globalAlpha = k; fn(e); e.restore(); } };
  // horizontal shop signs
  const shops = [
    ['cafe', '喫茶 さくら', '#3b2a20', '#f3e3c3', 'serif', 1], ['wagashi', '和菓子 花月', '#f4efe2', '#2b2420', 'serif', 0], ['ramen', 'ラーメン 一番', '#c8321f', '#ffffff', 'sans', 1],
    ['sushi', '寿司 海鮮', '#f2efe7', '#1f3d6b', 'serif', 1], ['flower', '花屋 フローラ', '#e5f0e1', '#2f6b3a', 'sans', 0], ['books', '書店 春風堂', '#1f3550', '#f5f0e0', 'serif', 1],
    ['sake', '酒 やまだ', '#2a2420', '#e8c66a', 'serif', 1], ['yaoya', '八百屋 青果', '#f6d24a', '#2a5a2a', 'sans', 0], ['pharm', 'くすり 薬局', '#ffffff', '#1e5fb4', 'sans', 1],
    ['tofu', '豆腐 とうふ', '#f7f5ee', '#333333', 'serif', 0], ['photo', '写真館 光', '#20323f', '#ffffff', 'serif', 1], ['cycle', '自転車 サイクル', '#1e7bc4', '#ffffff', 'sans', 1],
    ['barber', '理容 ヘアーサロン', '#ffffff', '#c4202a', 'sans', 1], ['tea', '茶舗 お茶', '#2f4a2e', '#e9e2c6', 'serif', 0], ['izakaya', '酒処 はなび', '#2a1a14', '#f1a33b', 'serif', 1],
    ['amami', '甘味処 さくら庵', '#f3e6ea', '#7a2337', 'serif', 1], ['toy', 'おもちゃ', '#ffd23a', '#d6312a', 'sans', 0], ['stationery', '文具 ノート', '#e9eef3', '#22446e', 'sans', 0],
    ['souvenir', 'おみやげ 桜町', '#7a1d14', '#f6e6c8', 'serif', 1], ['soba', '手打ちそば', '#f4efe2', '#1e1a16', 'serif', 1], ['bakery', 'パン工房 こむぎ', '#f2e1c2', '#6b3e1c', 'serif', 1],
    ['fish', '鮮魚 魚よし', '#e4f0f6', '#0f4f8a', 'sans', 0], ['clinic', '内科 クリニック', '#ffffff', '#2a7a5a', 'sans', 1], ['estate', '不動産 はる', '#1f4f8a', '#ffffff', 'sans', 1],
    ['kimono', '呉服 京屋', '#3a2440', '#efe0c8', 'serif', 0], ['dango', '名物 花見だんご', '#f6e9d6', '#8a2a1f', 'serif', 1],
  ];
  for (const [k, txt, bg, fg, fam, lit] of shops) {
    const r = reg('s_' + k, alloc(512, 128));
    both(c => {
      c.fillStyle = bg; c.fillRect(r.x, r.y, r.w, r.h);
      c.strokeStyle = fg; c.globalAlpha *= 0.5; c.lineWidth = 3; c.strokeRect(r.x + 8, r.y + 8, r.w - 16, r.h - 16); c.globalAlpha = c === e ? 1 : 1;
      const fam2 = fam === 'serif' ? FONT_SERIF : FONT_SANS; fitText(c, txt, r.w - 60, 74, 900, fam2);
      c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, r.x + r.w / 2, r.y + r.h / 2 + 4);
    }, lit, 0.9);
  }
  // vertical signs
  for (const [k, txt, bg, fg] of [['coffee', 'コーヒー', '#f7f2e8', '#5a3218'], ['ramen', 'らーめん', '#c8321f', '#fff'], ['sake', '地酒', '#1d1a16', '#f2c45e'], ['tea', '日本茶', '#2f4a2e', '#f1ead0'], ['dango', 'だんご', '#fff', '#c43a52'], ['soba', 'そば', '#f4efe2', '#1d1a16'], ['kusuri', 'くすり', '#1e5fb4', '#fff'], ['yu', 'ゆ', '#1f3c6e', '#fff'], ['omiyage', 'おみやげ', '#7a1d14', '#f6e6c8'], ['tabako', 'たばこ', '#ffffff', '#c4202a'], ['sushi', 'すし', '#1f3d6b', '#fff'], ['hon', '本', '#ffffff', '#1f3550']]) {
    const r = reg('v_' + k, alloc(100, 400));
    both(c => { c.fillStyle = bg; c.fillRect(r.x, r.y, r.w, r.h); c.strokeStyle = fg; c.lineWidth = 3; c.strokeRect(r.x + 6, r.y + 6, r.w - 12, r.h - 12); vText(c, txt, r.x + r.w / 2, r.y + 20, r.h - 40, 900, FONT_SERIF, fg); }, true, 1);
  }
  // noren curtains
  for (const [k, txt, bg, fg] of [['yu', 'ゆ', '#1f3c6e', '#fff'], ['yuw', 'ゆ', '#b8323a', '#fff'], ['ramen', 'らーめん', '#b8282a', '#fff'], ['soba', 'そば', '#22325a', '#fff'], ['amami', '甘味', '#f3efe6', '#7a2337'], ['sake', '酒', '#4a3020', '#f2e2c0'], ['tea', '茶', '#46325a', '#fff'], ['plain', '◯', '#1f3c6e', '#f6f1e6'], ['sushi', '寿司', '#1f3d6b', '#fff'], ['dango', 'だんご', '#c8402c', '#fff']]) {
    const r = reg('n_' + k, alloc(256, 200));
    g.fillStyle = bg; g.fillRect(r.x, r.y, r.w, r.h);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(r.x, r.y, r.w, 22);
    const n = [...txt].length; fitText(g, txt, r.w - 40, n > 2 ? 52 : 96, 900, FONT_SERIF);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, r.x + r.w / 2, r.y + r.h * 0.58);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(r.x + r.w / 3 - 2, r.y + 60, 4, r.h - 60); g.fillRect(r.x + 2 * r.w / 3 - 2, r.y + 60, 4, r.h - 60);
  }
  // vending machine fronts
  for (let v = 0; v < 3; v++) {
    const r = reg('vend' + v, alloc(256, 512));
    const bodyC = ['#d22e2a', '#1f6fb8', '#f2f2f2'][v];
    g.fillStyle = bodyC; g.fillRect(r.x, r.y, r.w, r.h);
    g.fillStyle = '#f8f8f4'; g.fillRect(r.x + 14, r.y + 18, r.w - 28, 300); e.fillStyle = '#e8f2ff'; e.fillRect(r.x + 14, r.y + 18, r.w - 28, 300);
    for (let row = 0; row < 4; row++) for (let k = 0; k < 7; k++) {
      const cx = r.x + 30 + k * 31, cy = r.y + 30 + row * 72, col = `hsl(${(k * 47 + row * 90 + v * 33) % 360},${rnd(45, 80)}%,${rnd(40, 62)}%)`;
      g.fillStyle = col; g.fillRect(cx - 9, cy, 18, 44); g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(cx - 7, cy + 4, 4, 34);
      e.fillStyle = col; e.fillRect(cx - 9, cy, 18, 44);
      g.fillStyle = '#222'; g.fillRect(cx - 10, cy + 50, 20, 9); e.fillStyle = '#ff9b6a'; e.fillRect(cx - 7, cy + 51, 14, 6);
    }
    g.fillStyle = '#333'; g.fillRect(r.x + 150, r.y + 340, 70, 50); g.fillStyle = '#58c06a'; g.fillRect(r.x + 160, r.y + 350, 50, 12); e.fillStyle = '#58ff7a'; e.fillRect(r.x + 160, r.y + 350, 50, 12);
    g.fillStyle = '#1b1b1b'; g.fillRect(r.x + 30, r.y + 420, r.w - 60, 60);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(r.x, r.y, 10, r.h);
  }
  // station name board
  { const r = reg('station', alloc(640, 200));
    both(c => {
      c.fillStyle = '#fbfbf7'; c.fillRect(r.x, r.y, r.w, r.h); c.fillStyle = '#2f8a4e'; c.fillRect(r.x, r.y + r.h - 46, r.w, 14);
      c.fillStyle = '#1d1a16'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `900 78px ${FONT_SANS}`; c.fillText('さくらまち', r.x + r.w / 2, r.y + 64);
      c.font = `700 26px ${FONT_SANS}`; c.fillText('桜町   SAKURAMACHI', r.x + r.w / 2, r.y + 122);
      c.font = `500 22px ${FONT_SANS}`; c.textAlign = 'left'; c.fillText('← うみべ', r.x + 18, r.y + r.h - 16); c.textAlign = 'right'; c.fillText('やまのて →', r.x + r.w - 18, r.y + r.h - 16);
    }, true, 0.85); }
  { const r = reg('stationS', alloc(320, 80)); both(c => { c.fillStyle = '#fbfbf7'; c.fillRect(r.x, r.y, r.w, r.h); c.fillStyle = '#1d1a16'; c.font = `900 44px ${FONT_SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('桜町駅', r.x + r.w / 2, r.y + r.h / 2 + 2); c.fillStyle = '#2f8a4e'; c.fillRect(r.x, r.y + r.h - 8, r.w, 8); }, true, 0.9); }
  // crossing buck
  { const r = reg('xbuck', alloc(256, 48)); g.fillStyle = '#f5c400'; g.fillRect(r.x, r.y, r.w, r.h); g.fillStyle = '#151515'; for (let i = -48; i < r.w; i += 32) { g.beginPath(); g.moveTo(r.x + Math.max(0, i), r.y); g.lineTo(r.x + Math.min(r.w, i + 16), r.y); g.lineTo(r.x + Math.min(r.w, i + 16 - 0), r.y); g.fill(); } for (let i = 0; i < r.w; i += 32) { g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip(); g.beginPath(); g.moveTo(r.x + i, r.y); g.lineTo(r.x + i + 16, r.y); g.lineTo(r.x + i + 16 - r.h, r.y + r.h); g.lineTo(r.x + i - r.h, r.y + r.h); g.fill(); g.restore(); } g.strokeStyle = '#151515'; g.lineWidth = 4; g.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4); }
  { const r = reg('stripes', alloc(256, 32)); g.fillStyle = '#f5c400'; g.fillRect(r.x, r.y, r.w, r.h); g.fillStyle = '#151515'; for (let i = 0; i < r.w; i += 64) g.fillRect(r.x + i, r.y, 32, r.h); }
  // stop sign (inverted triangle)
  { const r = reg('stop', alloc(256, 230)); g.fillStyle = '#ffffff'; g.fillRect(r.x, r.y, r.w, r.h); g.fillStyle = '#d0202a'; g.beginPath(); g.moveTo(r.x + 14, r.y + 12); g.lineTo(r.x + r.w - 14, r.y + 12); g.lineTo(r.x + r.w / 2, r.y + r.h - 10); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 46px ${FONT_SANS}`; g.fillText('止まれ', r.x + r.w / 2, r.y + 72); g.font = `700 22px ${FONT_SANS}`; g.fillText('STOP', r.x + r.w / 2, r.y + 118); }
  { const r = reg('speed30', alloc(128, 128)); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(r.x + 64, r.y + 64, 63, 0, TAU); g.fill(); g.strokeStyle = '#d0202a'; g.lineWidth = 14; g.beginPath(); g.arc(r.x + 64, r.y + 64, 54, 0, TAU); g.stroke(); g.fillStyle = '#1e4fb0'; g.font = `700 52px ${FONT_SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('30', r.x + 64, r.y + 68); }
  // lantern paper (tinted by instance colour)
  { const r = reg('lantern', alloc(256, 256));
    const draw = (c, emit) => { c.fillStyle = emit ? '#fff3dc' : '#f4efe6'; c.fillRect(r.x, r.y, r.w, r.h); c.fillStyle = emit ? 'rgba(120,60,20,0.55)' : 'rgba(0,0,0,0.22)'; for (let y = 28; y < r.h - 24; y += 15) c.fillRect(r.x, r.y + y, r.w, 3);
      c.fillStyle = emit ? '#3a1a0a' : '#141414'; c.fillRect(r.x, r.y, r.w, 24); c.fillRect(r.x, r.y + r.h - 22, r.w, 22);
      c.font = `900 92px ${FONT_SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = emit ? '#4a1a08' : '#151515'; for (const ox of [0.25, 0.75]) c.fillText('桜', r.x + r.w * ox, r.y + r.h / 2); };
    draw(g, false); draw(e, true); }
  // shrine plaques, address plates, etc.
  { const r = reg('plaque', alloc(110, 260)); both(c => { c.fillStyle = '#16120f'; c.fillRect(r.x, r.y, r.w, r.h); c.strokeStyle = '#c9a24a'; c.lineWidth = 6; c.strokeRect(r.x + 6, r.y + 6, r.w - 12, r.h - 12); vText(c, '八幡宮', r.x + r.w / 2, r.y + 22, r.h - 44, 900, FONT_SERIF, '#e2bd62'); }, false); }
  { const r = reg('addr', alloc(64, 256)); g.fillStyle = '#1e4f9a'; g.fillRect(r.x, r.y, r.w, r.h); vText(g, '桜町二丁目', r.x + 32, r.y + 14, r.h - 28, 700, FONT_SANS, '#fff'); }
  { const r = reg('konbini', alloc(1024, 110)); both(c => { c.fillStyle = '#ffffff'; c.fillRect(r.x, r.y, r.w, r.h); c.fillStyle = '#e8508a'; c.fillRect(r.x, r.y + 8, r.w, 14); c.fillStyle = '#7d5bc2'; c.fillRect(r.x, r.y + r.h - 22, r.w, 14); c.fillStyle = '#2b2b4a'; c.font = `900 50px ${FONT_SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('さくらマート  SAKURA MART', r.x + r.w / 2, r.y + r.h / 2 + 2); }, true, 1); }
  { const r = reg('busstop', alloc(128, 128)); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(r.x + 64, r.y + 64, 62, 0, TAU); g.fill(); g.strokeStyle = '#1f6e3a'; g.lineWidth = 10; g.stroke(); g.fillStyle = '#1f6e3a'; g.font = `900 24px ${FONT_SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('桜町駅前', r.x + 64, r.y + 50); g.font = `700 16px ${FONT_SANS}`; g.fillText('バス停', r.x + 64, r.y + 84); }
  { const r = reg('poster', alloc(192, 256)); const gr = g.createLinearGradient(r.x, r.y, r.x, r.y + r.h); gr.addColorStop(0, '#fbd3de'); gr.addColorStop(1, '#f39ab5'); g.fillStyle = gr; g.fillRect(r.x, r.y, r.w, r.h);
    for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.arc(r.x + rnd(10, 182), r.y + rnd(10, 150), rnd(6, 16), 0, TAU); g.fill(); }
    g.fillStyle = '#7a1d3a'; g.font = `900 40px ${FONT_SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('桜まつり', r.x + 96, r.y + 176); g.font = `700 18px ${FONT_SANS}`; g.fillText('4.1 — 4.15', r.x + 96, r.y + 216); }
  { const r = reg('omikuji', alloc(256, 90)); both(c => { c.fillStyle = '#f6efe0'; c.fillRect(r.x, r.y, r.w, r.h); c.fillStyle = '#b8321f'; c.font = `900 54px ${FONT_SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('おみくじ', r.x + r.w / 2, r.y + r.h / 2 + 3); }, true, 0.6); }
  { const r = reg('fujimi', alloc(256, 90)); g.fillStyle = '#5a3d28'; g.fillRect(r.x, r.y, r.w, r.h); g.fillStyle = '#f3e7cf'; g.font = `900 52px ${FONT_SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('富士見台', r.x + r.w / 2, r.y + r.h / 2 + 3); }
  { const r = reg('trainDest', alloc(256, 64)); both(c => { c.fillStyle = '#101010'; c.fillRect(r.x, r.y, r.w, r.h); c.fillStyle = '#ffb347'; c.font = `900 40px ${FONT_SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('桜町', r.x + r.w / 2, r.y + r.h / 2 + 2); }, true, 1); }
  { const r = reg('sentoChim', alloc(64, 330)); g.fillStyle = '#efe9dc'; g.fillRect(r.x, r.y, r.w, r.h); vText(g, 'さくら湯', r.x + 32, r.y + 10, r.h - 20, 900, FONT_SERIF, '#1f3c6e'); }
  { const r = reg('sento', alloc(512, 128)); both(c => { c.fillStyle = '#2a201a'; c.fillRect(r.x, r.y, r.w, r.h); c.fillStyle = '#f2e3c4'; c.font = `900 80px ${FONT_SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('さくら湯', r.x + r.w / 2, r.y + r.h / 2 + 4); }, true, 0.9); }
  for (const [k, a, b] of [['aw_red', '#c8322a', '#f4efe6'], ['aw_green', '#2d7a4a', '#f4efe6'], ['aw_blue', '#2a5ea8', '#f4efe6'], ['aw_brown', '#6b4a31', '#efe3cc']]) {
    const r = reg(k, alloc(256, 128)); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect(r.x + i * 32, r.y, 32, r.h); } g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(r.x, r.y + r.h - 20, r.w, 20);
  }
  { const r = reg('ema', alloc(128, 96)); g.fillStyle = '#d8b47e'; g.fillRect(r.x, r.y, r.w, r.h); g.fillStyle = '#b8935e'; for (let i = 0; i < r.h; i += 7) g.fillRect(r.x, r.y + i, r.w, 2); g.fillStyle = '#7a2a1a'; g.font = `700 20px ${FONT_SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('祈願', r.x + 64, r.y + 50); }
  { const r = reg('board', alloc(256, 160)); g.fillStyle = '#3d2b1c'; g.fillRect(r.x, r.y, r.w, r.h); g.fillStyle = '#efe6d3'; g.fillRect(r.x + 10, r.y + 10, r.w - 20, r.h - 20); g.fillStyle = '#5a3d28'; g.font = `700 26px ${FONT_SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('桜岡八幡宮', r.x + 128, r.y + 50); g.font = `500 16px ${FONT_SANS}`; g.fillText('御由緒 · 創建千年', r.x + 128, r.y + 90); g.fillText('桜の名所として親しまれる', r.x + 128, r.y + 118); }
  { const r = reg('white', alloc(32, 32)); g.fillStyle = '#fff'; g.fillRect(r.x, r.y, r.w, r.h); e.fillStyle = '#fff'; e.fillRect(r.x, r.y, r.w, r.h); }
  if (ay + rowH > H) console.warn('[sakura] sign atlas overflow', ay + rowH);
  // crop to what was used (saves GPU memory, which matters on iPad), emissive at half resolution — the glow is soft anyway
  const Hf = Math.min(H, Math.ceil((ay + rowH + 4) / 64) * 64);
  const fc = mkCanvas(W, Hf), fe = mkCanvas(W >> 1, Hf >> 1);
  fc.getContext('2d').drawImage(cc, 0, 0);
  { const x = fe.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(ec, 0, 0, W, Hf, 0, 0, W >> 1, Hf >> 1); }
  cc.width = cc.height = ec.width = ec.height = 1;
  for (const k in RECTS) { const r = RECTS[k]; SIGN[k] = [r.x / W, 1 - (r.y + r.h) / Hf, (r.x + r.w) / W, 1 - r.y / Hf]; }
  T.sign = new THREE.CanvasTexture(fc); T.signE = new THREE.CanvasTexture(fe);
  for (const t of [T.sign, T.signE]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO; }
  // road marking text, with alpha
  const rc = mkCanvas(512, 256), rg = rc.getContext('2d');
  rg.fillStyle = '#fff'; rg.textAlign = 'center'; rg.textBaseline = 'middle'; rg.save(); rg.translate(256, 128); rg.scale(1, 2.0); rg.font = `900 92px ${FONT_SANS}`; rg.fillText('止まれ', 0, 2); rg.restore();
  T.roadText = new THREE.CanvasTexture(rc); T.roadText.colorSpace = THREE.SRGBColorSpace; T.roadText.anisotropy = MAXANISO;
}
