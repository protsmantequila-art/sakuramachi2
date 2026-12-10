// The face atlas (4096×2048, 8×4 cells of 512): row 0 open eyes, row 1 closed eyes (8 styles), row 2 mouths,
// row 3 extras (stubble, moustache, blush…). All layers share the face's planar UV, so they stack in the shader.
// Face layout in a cell: eye line at y 256 (the head's centre), brows ~150, nose tip ~340, mouth ~400.
export const EYE = { soft: 0, bright: 1, male: 2, kid: 3, elder: 4, cool: 5, miko: 6, goddess: 7 };
export const MOUTH = { smile: 0, open: 1, o: 2, grin: 3, flat: 4, gentle: 5, cat: 6, laugh: 7 };
export const EXTRA = { none: 0, stubble: 1, moustache: 2, blush: 3, freckles: 4, mole: 5, wrinkles: 6, bandaid: 7 };

const C = 512;            // cell size
const EX = 92;            // eye centres sit ±EX from the middle
const EY = 262;
const STY = [
  { w: 108, h: 118, top: '#3a1f16', mid: '#7a4a2e', bot: '#d39a5e', lash: '#24120d', wing: 1, crease: 1, brow: '#4a2c20', browW: 7, blush: 0.26, iris: 0.66 },               // soft
  { w: 112, h: 126, top: '#4a200e', mid: '#a0602a', bot: '#f2b866', lash: '#29120b', wing: 1.2, crease: 1, brow: '#5a3020', browW: 6.5, blush: 0.32, iris: 0.7, sparkle: 1 }, // bright
  { w: 104, h: 86, top: '#1f140e', mid: '#4a3022', bot: '#87603f', lash: '#1a100c', wing: 0, crease: 0, brow: '#1e130d', browW: 12, blush: 0, iris: 0.62, sharp: 1 },        // male
  { w: 110, h: 122, top: '#2c1b10', mid: '#6a4424', bot: '#c08446', lash: '#20120b', wing: 0.4, crease: 0, brow: '#3a2416', browW: 7, blush: 0.3, iris: 0.76, round: 1 },    // kid
  { w: 100, h: 64, top: '#2a2420', mid: '#4a3c32', bot: '#7a6656', lash: '#3a2c26', wing: 0, crease: 1, brow: '#a29c94', browW: 10, blush: 0.12, iris: 0.6, gentle: 1 },   // elder
  { w: 110, h: 84, top: '#141e2a', mid: '#34506e', bot: '#86a6c8', lash: '#121216', wing: 0.6, crease: 0, brow: '#141418', browW: 9, blush: 0, iris: 0.62, sharp: 1.5 },     // cool
  { w: 110, h: 100, top: '#2a0a10', mid: '#6a1e28', bot: '#c0505a', lash: '#1c0a0c', wing: 1, crease: 1, brow: '#1c1012', browW: 6, blush: 0.18, iris: 0.64, lid: 0.2 },    // miko
  { w: 114, h: 128, top: '#6e1846', mid: '#c4507e', bot: '#ffc2dc', lash: '#5a1636', wing: 1.4, crease: 1, brow: '#c06890', browW: 5.5, blush: 0.28, iris: 0.7, star: 1 },  // goddess
];

function cell(ctx, col, row, fn) {
  ctx.save(); ctx.translate(col * C, row * C);
  ctx.beginPath(); ctx.rect(0, 0, C, C); ctx.clip();
  fn(ctx); ctx.restore();
}
// upper and lower lid curves of one eye (side = +1: right half of the image)
function lids(st, cx, cy, side) {
  const w = st.w, h = st.h, tilt = st.sharp ? 9 * st.sharp : (st.round ? -2 : 5);
  const inX = cx - side * w * 0.5, outX = cx + side * w * 0.52;
  return {
    up: [[inX, cy - h * 0.02], [cx - side * w * 0.3, cy - h * 0.52], [cx + side * w * 0.25, cy - h * 0.56 - tilt], [outX, cy - h * 0.2 - tilt]],
    lo: [[outX, cy - h * 0.12 - tilt * 0.5], [cx + side * w * 0.26, cy + h * 0.46], [cx - side * w * 0.22, cy + h * 0.47], [inX, cy + h * 0.06]],
    inX, outX, top: cy - h * 0.54 - tilt * 0.5,
  };
}
const bez = (ctx, p, move = true) => { if (move) ctx.moveTo(p[0][0], p[0][1]); ctx.bezierCurveTo(p[1][0], p[1][1], p[2][0], p[2][1], p[3][0], p[3][1]); };
const lerpP = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function bezAt(p, t) {
  const a = lerpP(p[0], p[1], t), b = lerpP(p[1], p[2], t), c = lerpP(p[2], p[3], t);
  return lerpP(lerpP(a, b, t), lerpP(b, c, t), t);
}

function eyeOpen(ctx, st, cx, cy, side) {
  const L = lids(st, cx, cy, side), w = st.w, h = st.h;
  // the white of the eye, shaded under the lid
  ctx.save();
  ctx.beginPath(); bez(ctx, L.up); bez(ctx, L.lo, false); ctx.closePath();
  const wg = ctx.createLinearGradient(0, cy - h * 0.55, 0, cy + h * 0.45);
  wg.addColorStop(0, '#c9cbe0'); wg.addColorStop(0.4, '#f7f7fb'); wg.addColorStop(1, '#ffffff');
  ctx.fillStyle = wg; ctx.fill();
  ctx.clip();
  // iris: dark top, light bottom, a ring, streaks, pupil
  const iw = w * st.iris * 0.5, ih = h * 0.49, ix = cx + side * w * 0.03, iy = cy + h * 0.05;
  const ig = ctx.createLinearGradient(0, iy - ih, 0, iy + ih);
  ig.addColorStop(0, st.top); ig.addColorStop(0.42, st.mid); ig.addColorStop(1, st.bot);
  ctx.beginPath(); ctx.ellipse(ix, iy, iw, ih, 0, 0, Math.PI * 2); ctx.fillStyle = ig; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1.4;
  for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(ix + Math.cos(a) * iw * 0.35, iy + Math.sin(a) * ih * 0.35); ctx.lineTo(ix + Math.cos(a) * iw * 0.95, iy + Math.sin(a) * ih * 0.95); ctx.stroke(); }
  const bg = ctx.createRadialGradient(ix, iy + ih * 0.75, 2, ix, iy + ih * 0.6, ih * 0.7);
  bg.addColorStop(0, 'rgba(255,255,255,0.45)'); bg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bg; ctx.fillRect(ix - iw, iy - ih, iw * 2, ih * 2);
  ctx.restore();
  ctx.lineWidth = 3.4; ctx.strokeStyle = st.top; ctx.beginPath(); ctx.ellipse(ix, iy, iw, ih, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(ix, iy - ih * 0.04, iw * 0.42, ih * 0.46, 0, 0, Math.PI * 2);
  const pg = ctx.createRadialGradient(ix, iy, 1, ix, iy, ih * 0.5);
  pg.addColorStop(0, 'rgba(10,4,4,0.95)'); pg.addColorStop(1, 'rgba(10,4,4,0.6)');
  ctx.fillStyle = pg; ctx.fill();
  // the lid's shadow over the iris
  const sg = ctx.createLinearGradient(0, L.top - 4, 0, L.top + h * 0.42);
  sg.addColorStop(0, 'rgba(36,16,28,0.65)'); sg.addColorStop(1, 'rgba(36,16,28,0)');
  ctx.fillStyle = sg; ctx.fillRect(cx - w, L.top - 20, w * 2, h);
  if (st.lid) { ctx.fillStyle = 'rgba(48,18,24,0.3)'; ctx.fillRect(cx - w, L.top - 20, w * 2, h * st.lid + 20); }
  // highlights, lit from the upper left
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.ellipse(ix - iw * 0.36, iy - ih * 0.4, iw * 0.32, ih * 0.23, -0.55, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.ellipse(ix + iw * 0.45, iy + ih * 0.4, iw * 0.13, ih * 0.09, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  if (st.sparkle) { ctx.beginPath(); ctx.arc(ix + iw * 0.18, iy - ih * 0.62, 4, 0, Math.PI * 2); ctx.fill(); }
  if (st.star) {
    const sx = ix + iw * 0.06, sy = iy + ih * 0.18, R = iw * 0.3;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? R * 0.26 : R; ctx.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); }
    ctx.closePath(); ctx.globalAlpha = 0.92; ctx.fill(); ctx.globalAlpha = 1;
  }
  ctx.restore();
  // upper lash line: thin at the inner corner, heavy towards the outer corner, with a small flick
  const N = 24, thick = st.sharp ? 8 : 12;
  const upper = [], lower = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, p = bezAt(L.up, t);
    const th = thick * (0.25 + 0.75 * Math.pow(t, 0.7)) * (t > 0.9 ? 1 - (t - 0.9) * 3 : 1);
    upper.push([p[0], p[1] - th * 0.55]); lower.push([p[0], p[1] + th * 0.45]);
  }
  ctx.beginPath();
  ctx.moveTo(upper[0][0], upper[0][1]);
  for (const q of upper) ctx.lineTo(q[0], q[1]);
  const wing = st.wing * 16;
  if (wing > 0) { const e = upper[N]; ctx.lineTo(e[0] + side * wing, e[1] - wing * 0.45); ctx.lineTo(e[0] + side * wing * 0.35, e[1] + 7); }
  for (let i = N; i >= 0; i--) ctx.lineTo(lower[i][0], lower[i][1]);
  ctx.closePath(); ctx.fillStyle = st.lash; ctx.fill();
  if (st.wing > 0.9) {
    ctx.strokeStyle = st.lash; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const p = bezAt(L.up, 0.72 + i * 0.1);
      ctx.beginPath(); ctx.moveTo(p[0], p[1] - 3); ctx.quadraticCurveTo(p[0] + side * 8, p[1] - 14, p[0] + side * (16 - i * 2), p[1] - 16 + i * 2); ctx.stroke();
    }
  }
  // lower lash: soft, on the outer half
  ctx.strokeStyle = st.lash; ctx.lineCap = 'round';
  for (let i = 0; i < 10; i++) {
    const t = i / 10, a = bezAt(L.lo, t * 0.6), b = bezAt(L.lo, t * 0.6 + 0.06);
    ctx.globalAlpha = 0.75 * (1 - t); ctx.lineWidth = 3.2 * (1 - t * 0.6);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // double eyelid crease
  if (st.crease) {
    ctx.strokeStyle = st.lash; ctx.globalAlpha = 0.4; ctx.lineWidth = 2.6;
    const a = bezAt(L.up, 0.3), b = bezAt(L.up, 0.95);
    ctx.beginPath(); ctx.moveTo(a[0], a[1] - 16); ctx.quadraticCurveTo((a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 26, b[0] - side * 4, b[1] - 15); ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
function eyeClosed(ctx, st, cx, cy, side) {
  const w = st.w, h = st.h;
  ctx.strokeStyle = st.lash; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = st.sharp ? 7 : 9;
  ctx.beginPath();
  if (st.gentle || st.round || st.star || st.wing >= 1.2) {   // happy arcs
    ctx.moveTo(cx - w * 0.46, cy + h * 0.14); ctx.quadraticCurveTo(cx + side * w * 0.03, cy - h * 0.34, cx + w * 0.48, cy + h * 0.12);
  } else {                                                      // calm, lowered lids
    ctx.moveTo(cx - side * w * 0.5, cy + h * 0.04); ctx.quadraticCurveTo(cx, cy + h * 0.32, cx + side * w * 0.5, cy - (st.sharp ? 8 : 2));
  }
  ctx.stroke();
  if (st.wing > 0.9) { ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(cx + side * w * 0.46, cy + h * 0.06); ctx.lineTo(cx + side * w * 0.62, cy - h * 0.06); ctx.stroke(); }
}
function brows(ctx, st, closed) {
  for (const side of [1, -1]) {
    const cx = C / 2 + side * (EX + 4), y = EY - st.h * 0.5 - (st.sharp ? 26 : 40) + (closed && st.gentle ? 6 : 0);
    // a tapered brush stroke
    const a = [cx - side * 40, y + (st.sharp ? 14 : 8)], m = [cx + side * 2, y - (st.gentle ? 6 : 10)], b = [cx + side * 50, y + (st.sharp ? 2 : 6)];
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.quadraticCurveTo(m[0], m[1] - st.browW * 0.5, b[0], b[1]);
    ctx.quadraticCurveTo(m[0], m[1] + st.browW * 0.6, a[0], a[1] + st.browW * 0.9);
    ctx.closePath(); ctx.fillStyle = st.brow; ctx.fill();
  }
}
function blush(ctx, a, lines = true) {
  if (a <= 0) return;
  for (const side of [1, -1]) {
    const cx = C / 2 + side * 118, cy = 352;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 52);
    g.addColorStop(0, `rgba(255,118,140,${a})`); g.addColorStop(1, 'rgba(255,118,140,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, 56, 26, 0, 0, Math.PI * 2); ctx.fill();
    if (lines) {
      ctx.strokeStyle = `rgba(228,86,108,${Math.min(0.8, a * 1.5)})`; ctx.lineWidth = 3; ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(cx + i * 14 - 6, cy + 8); ctx.lineTo(cx + i * 14 + 6, cy - 8); ctx.stroke(); }
    }
  }
}
function nose(ctx) {
  // the tip: a soft shadow under it and a tiny highlight
  const x = C / 2 + 4, y = 340;
  const g = ctx.createRadialGradient(x + 3, y + 5, 1, x + 3, y + 5, 12);
  g.addColorStop(0, 'rgba(170,90,80,0.45)'); g.addColorStop(1, 'rgba(170,90,80,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x + 3, y + 5, 12, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(150,76,66,0.6)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x + 2, y - 6); ctx.lineTo(x - 2, y + 4); ctx.stroke();
}
function mouth(ctx, m) {
  const cx = C / 2, cy = 404, ink = '#7c2e2a';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = ink; ctx.lineWidth = 4.6;
  const open = (w, h, teeth) => {
    ctx.beginPath(); ctx.moveTo(cx - w, cy - 3); ctx.quadraticCurveTo(cx, cy + 3, cx + w, cy - 3); ctx.quadraticCurveTo(cx + w * 0.62, cy + h, cx, cy + h); ctx.quadraticCurveTo(cx - w * 0.62, cy + h, cx - w, cy - 3); ctx.closePath();
    ctx.fillStyle = '#5c1a22'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#e8828e'; ctx.beginPath(); ctx.ellipse(cx, cy + h, w * 0.62, h * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    if (teeth) { ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - w, cy - 6, w * 2, 8); }
    ctx.restore();
    ctx.stroke();
  };
  switch (m) {
    case 0: ctx.beginPath(); ctx.moveTo(cx - 17, cy); ctx.quadraticCurveTo(cx, cy + 10, cx + 17, cy); ctx.stroke(); break;
    case 1: open(15, 19, false); break;
    case 2: ctx.beginPath(); ctx.ellipse(cx, cy + 4, 9, 11, 0, 0, Math.PI * 2); ctx.fillStyle = '#5c1a22'; ctx.fill(); ctx.stroke(); break;
    case 3: open(26, 22, true); break;
    case 4: ctx.beginPath(); ctx.moveTo(cx - 14, cy + 2); ctx.lineTo(cx + 14, cy); ctx.stroke(); break;
    case 5: ctx.beginPath(); ctx.moveTo(cx - 24, cy - 2); ctx.quadraticCurveTo(cx, cy + 10, cx + 24, cy - 2); ctx.stroke(); break;
    case 6: ctx.beginPath(); ctx.moveTo(cx - 19, cy - 3); ctx.quadraticCurveTo(cx - 10, cy + 10, cx, cy + 1); ctx.quadraticCurveTo(cx + 10, cy + 10, cx + 19, cy - 3); ctx.stroke(); break;
    case 7: open(22, 26, true); break;
  }
}
function extra(ctx, e) {
  switch (e) {
    case 1: {   // stubble
      ctx.fillStyle = 'rgba(70,60,60,0.14)';
      ctx.beginPath(); ctx.moveTo(90, 380); ctx.quadraticCurveTo(256, 560, 422, 380); ctx.lineTo(400, 500); ctx.lineTo(112, 500); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(40,30,30,0.3)';
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 420; i++) { const a = rnd() * Math.PI, r = 140 + rnd() * 80; const x = 256 + Math.cos(a) * r * 1.05, y = 350 + Math.sin(a) * r * 0.55; if (Math.abs(x - 256) < 46 && y < 440 && y > 386) continue; ctx.fillRect(x, y, 2.6, 2.6); }
      break;
    }
    case 2: {   // grey moustache
      ctx.fillStyle = '#cdc8c0'; ctx.strokeStyle = '#8a847c'; ctx.lineWidth = 2.6;
      for (const s of [1, -1]) { ctx.beginPath(); ctx.moveTo(256, 372); ctx.quadraticCurveTo(256 + s * 36, 358, 256 + s * 68, 392); ctx.quadraticCurveTo(256 + s * 40, 394, 256, 386); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      break;
    }
    case 3: blush(ctx, 0.5); break;
    case 4: ctx.fillStyle = 'rgba(170,100,70,0.55)'; for (const s of [1, -1]) for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.arc(256 + s * (100 + (i % 3) * 18 + (i > 3 ? 8 : 0)), 340 + Math.floor(i / 3) * 14, 3, 0, Math.PI * 2); ctx.fill(); } break;
    case 5: ctx.fillStyle = '#3a2420'; ctx.beginPath(); ctx.arc(256 + 136, 330, 4.5, 0, Math.PI * 2); ctx.fill(); break;
    case 6: ctx.strokeStyle = 'rgba(140,90,80,0.42)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      for (const s of [1, -1]) {
        ctx.beginPath(); ctx.moveTo(256 + s * 56, 372); ctx.quadraticCurveTo(256 + s * 76, 400, 256 + s * 66, 430); ctx.stroke();
        for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.moveTo(256 + s * 166, 246 + i * 18); ctx.lineTo(256 + s * 190, 238 + i * 24); ctx.stroke(); }
      }
      break;
    case 7: {   // a plaster on the cheek
      ctx.save(); ctx.translate(256 - 126, 350); ctx.rotate(-0.4);
      ctx.fillStyle = '#f0c8a0'; ctx.strokeStyle = '#c89a78'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.roundRect(-36, -14, 72, 28, 12); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e2b088'; ctx.fillRect(-12, -10, 24, 20);
      ctx.restore();
      break;
    }
  }
}

export function drawFaces(canvas) {
  canvas.width = C * 8; canvas.height = C * 4;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let s = 0; s < 8; s++) {
    const st = STY[s];
    cell(ctx, s, 0, c => { brows(c, st, false); for (const side of [1, -1]) eyeOpen(c, st, C / 2 + side * EX, EY, side); blush(c, st.blush, st.blush > 0.25); nose(c); });
    cell(ctx, s, 1, c => { brows(c, st, true); for (const side of [1, -1]) eyeClosed(c, st, C / 2 + side * EX, EY, side); blush(c, st.blush, st.blush > 0.25); nose(c); });
  }
  for (let m = 0; m < 8; m++) cell(ctx, m, 2, c => mouth(c, m));
  for (let e = 0; e < 8; e++) cell(ctx, e, 3, c => extra(c, e));
  return canvas;
}
