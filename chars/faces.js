// The face atlas (2048×1024, 8×4 cells of 256): row 0 open eyes, row 1 closed eyes (8 styles), row 2 mouths,
// row 3 extras (stubble, moustache, blush…). All layers share the face's planar UV, so they stack in the shader.
export const EYE = { soft: 0, bright: 1, male: 2, kid: 3, elder: 4, cool: 5, miko: 6, goddess: 7 };
export const MOUTH = { smile: 0, open: 1, o: 2, grin: 3, flat: 4, gentle: 5, cat: 6, laugh: 7 };
export const EXTRA = { none: 0, stubble: 1, moustache: 2, blush: 3, freckles: 4, mole: 5, wrinkles: 6, bandaid: 7 };

const STY = [
  { w: 54, h: 64, top: '#3c2218', bot: '#b9814f', lash: '#26140f', wing: 1, crease: 1, brow: '#4a2c20', browW: 3.2, blush: 0.28, iris: 0.62 },     // soft
  { w: 58, h: 70, top: '#4a2210', bot: '#e8a653', lash: '#2a140c', wing: 1.2, crease: 1, brow: '#5a3020', browW: 3, blush: 0.34, iris: 0.66, sparkle: 1 }, // bright
  { w: 52, h: 46, top: '#21160f', bot: '#6c4a34', lash: '#1b120e', wing: 0, crease: 0, brow: '#20140e', browW: 6, blush: 0, iris: 0.6, sharp: 1 },       // male
  { w: 56, h: 66, top: '#2e1d12', bot: '#a47038', lash: '#22140c', wing: 0.4, crease: 0, brow: '#3a2416', browW: 3.4, blush: 0.32, iris: 0.72, round: 1 },  // kid
  { w: 50, h: 34, top: '#2a2420', bot: '#6c5a4a', lash: '#3a2c26', wing: 0, crease: 1, brow: '#9a948c', browW: 4.5, blush: 0.12, iris: 0.6, gentle: 1 }, // elder
  { w: 56, h: 44, top: '#17222e', bot: '#6f8eb4', lash: '#141418', wing: 0.6, crease: 0, brow: '#16161a', browW: 4.6, blush: 0, iris: 0.6, sharp: 1.4 },    // cool
  { w: 56, h: 52, top: '#2e0c12', bot: '#a8424c', lash: '#1e0c0e', wing: 1, crease: 1, brow: '#1e1214', browW: 3, blush: 0.2, iris: 0.62, lid: 0.22 },    // miko
  { w: 58, h: 70, top: '#7a1f4e', bot: '#ffb6d6', lash: '#5a1838', wing: 1.4, crease: 1, brow: '#c06890', browW: 2.6, blush: 0.3, iris: 0.66, star: 1 },   // goddess
];

function cell(ctx, col, row, fn) {
  ctx.save(); ctx.translate(col * 256, row * 256);
  ctx.beginPath(); ctx.rect(0, 0, 256, 256); ctx.clip();
  fn(ctx); ctx.restore();
}
// upper and lower lid curves of one eye (side = 1 right of the face as seen from the front = image right)
function lids(st, cx, cy, side) {
  const w = st.w, h = st.h;
  const inX = cx - side * w * 0.5, outX = cx + side * w * 0.5;
  const tilt = st.sharp ? 4 * st.sharp : (st.round ? -1 : 2);
  const top = cy - h * 0.5;
  return {
    up: [[inX, cy - h * 0.08], [cx - side * w * 0.25, top - 2], [cx + side * w * 0.22, top - tilt], [outX, cy - h * 0.18 - tilt]],
    lo: [[outX, cy - h * 0.12], [cx + side * w * 0.2, cy + h * 0.5], [cx - side * w * 0.2, cy + h * 0.5 + 1], [inX, cy + h * 0.02]],
    inX, outX, top,
  };
}
function bezPath(ctx, pts, move = true) {
  if (move) ctx.moveTo(pts[0][0], pts[0][1]);
  ctx.bezierCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
}
function eyeOpen(ctx, st, cx, cy, side) {
  const L = lids(st, cx, cy, side), w = st.w, h = st.h;
  // white of the eye
  ctx.save();
  ctx.beginPath(); bezPath(ctx, L.up); bezPath(ctx, L.lo, false); ctx.closePath();
  const wg = ctx.createLinearGradient(0, cy - h * 0.5, 0, cy + h * 0.5);
  wg.addColorStop(0, '#d9dce8'); wg.addColorStop(0.35, '#fbfbfd'); wg.addColorStop(1, '#ffffff');
  ctx.fillStyle = wg; ctx.fill();
  ctx.clip();
  // iris
  const iw = w * st.iris * 0.5, ih = h * 0.47, ix = cx + side * w * 0.02, iy = cy + h * 0.04;
  const ig = ctx.createLinearGradient(0, iy - ih, 0, iy + ih);
  ig.addColorStop(0, st.top); ig.addColorStop(0.45, st.top); ig.addColorStop(1, st.bot);
  ctx.beginPath(); ctx.ellipse(ix, iy, iw, ih, 0, 0, Math.PI * 2); ctx.fillStyle = ig; ctx.fill();
  ctx.lineWidth = 2.2; ctx.strokeStyle = st.top; ctx.stroke();
  // inner glow and pupil
  const rg = ctx.createRadialGradient(ix, iy + ih * 0.35, 1, ix, iy + ih * 0.3, ih * 0.9);
  rg.addColorStop(0, 'rgba(255,255,255,0.35)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = rg; ctx.fill();
  ctx.beginPath(); ctx.ellipse(ix, iy - ih * 0.05, iw * 0.45, ih * 0.5, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(15,8,8,0.75)'; ctx.fill();
  // shadow of the upper lid
  const sg = ctx.createLinearGradient(0, L.top - 2, 0, L.top + h * 0.38);
  sg.addColorStop(0, 'rgba(40,20,30,0.55)'); sg.addColorStop(1, 'rgba(40,20,30,0)');
  ctx.fillStyle = sg; ctx.fillRect(cx - w, L.top - 10, w * 2, h);
  if (st.lid) { ctx.fillStyle = 'rgba(50,20,25,0.35)'; ctx.fillRect(cx - w, L.top - 10, w * 2, h * st.lid + 10); }
  // highlights (light from the upper left)
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.ellipse(ix - iw * 0.38, iy - ih * 0.42, iw * 0.34, ih * 0.24, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(ix + iw * 0.42, iy + ih * 0.42, iw * 0.15, ih * 0.1, 0, 0, Math.PI * 2); ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
  if (st.sparkle) { ctx.beginPath(); ctx.arc(ix + iw * 0.1, iy - ih * 0.62, 2.2, 0, Math.PI * 2); ctx.fill(); }
  if (st.star) {
    const sx = ix + iw * 0.05, sy = iy + ih * 0.15, R = iw * 0.32;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, rr = i % 2 ? R * 0.28 : R; ctx.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); }
    ctx.closePath(); ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1;
  }
  ctx.restore();
  // upper lash line: a thick crescent with a flick at the outer corner
  ctx.beginPath();
  bezPath(ctx, L.up);
  const wing = st.wing * 9;
  ctx.lineTo(L.outX + side * wing, L.up[3][1] - wing * 0.5);
  ctx.lineTo(L.outX + side * wing * 0.3, L.up[3][1] + 4);
  const thick = st.sharp ? 4 : 6;
  ctx.bezierCurveTo(L.up[2][0], L.up[2][1] + thick, L.up[1][0], L.up[1][1] + thick, L.inX, L.up[0][1] + 2.5);
  ctx.closePath(); ctx.fillStyle = st.lash; ctx.fill();
  if (st.wing > 0.9) {   // a few lashes
    ctx.strokeStyle = st.lash; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) { const x0 = L.outX - side * (i * 8 + 2), y0 = L.up[3][1] + i * 2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + side * (9 - i * 2), y0 - 8 + i * 2); ctx.stroke(); }
  }
  // lower lash: a short soft line on the outer half
  ctx.strokeStyle = st.lash; ctx.globalAlpha = 0.65; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(L.outX - side * 2, L.lo[0][1] + 6); ctx.quadraticCurveTo(cx + side * w * 0.25, cy + h * 0.47, cx + side * w * 0.02, cy + h * 0.49); ctx.stroke();
  ctx.globalAlpha = 1;
  // double eyelid crease
  if (st.crease) {
    ctx.strokeStyle = st.lash; ctx.globalAlpha = 0.45; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cx - side * w * 0.2, L.top - 7); ctx.quadraticCurveTo(cx + side * w * 0.15, L.top - 11, L.outX - side * 3, L.up[3][1] - 9); ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
function eyeClosed(ctx, st, cx, cy, side) {
  const w = st.w, h = st.h;
  ctx.strokeStyle = st.lash; ctx.lineCap = 'round'; ctx.lineWidth = st.sharp ? 4 : 5;
  ctx.beginPath();
  if (st.gentle || st.round || st.star || st.wing >= 1.2) {   // happy arcs ^ ^
    ctx.moveTo(cx - w * 0.48, cy + h * 0.12); ctx.quadraticCurveTo(cx, cy - h * 0.32, cx + w * 0.48, cy + h * 0.12);
  } else {   // calm, slightly drooping lids
    ctx.moveTo(cx - w * 0.5, cy + h * 0.02); ctx.quadraticCurveTo(cx, cy + h * 0.3, cx + w * 0.5, cy - (st.sharp ? 4 : 0));
  }
  ctx.stroke();
  if (st.wing > 0.9) { ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx + side * w * 0.48, cy + h * 0.02); ctx.lineTo(cx + side * w * 0.62, cy - h * 0.06); ctx.stroke(); }
}
function brows(ctx, st, cy, closed) {
  ctx.strokeStyle = st.brow; ctx.lineCap = 'round';
  for (const side of [1, -1]) {
    const cx = 128 + side * 50, y = cy - st.h * 0.5 - (st.sharp ? 10 : 18) + (closed && st.gentle ? 4 : 0);
    ctx.lineWidth = st.browW;
    ctx.beginPath();
    if (st.sharp) { ctx.moveTo(cx - side * 22, y + 6); ctx.quadraticCurveTo(cx, y - 2, cx + side * 26, y + 2); }
    else if (st.gentle) { ctx.moveTo(cx - side * 20, y + 2); ctx.quadraticCurveTo(cx, y - 6, cx + side * 22, y + 6); }
    else { ctx.moveTo(cx - side * 18, y + 3); ctx.quadraticCurveTo(cx + side * 2, y - 6, cx + side * 24, y + 1); }
    ctx.stroke();
  }
}
function blush(ctx, a, lines = true) {
  if (a <= 0) return;
  for (const side of [1, -1]) {
    const cx = 128 + side * 62, cy = 178;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 26);
    g.addColorStop(0, `rgba(255,120,140,${a})`); g.addColorStop(1, 'rgba(255,120,140,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, 28, 14, 0, 0, Math.PI * 2); ctx.fill();
    if (lines) {
      ctx.strokeStyle = `rgba(230,90,110,${a * 1.4})`; ctx.lineWidth = 1.6;
      for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(cx + i * 7 - 3, cy + 4); ctx.lineTo(cx + i * 7 + 3, cy - 4); ctx.stroke(); }
    }
  }
}
function nose(ctx) {
  ctx.strokeStyle = 'rgba(150,80,70,0.55)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(130, 176); ctx.lineTo(127, 181); ctx.stroke();
}
function mouth(ctx, m) {
  const cx = 128, cy = 206;
  const ink = '#7a2f2a';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = ink; ctx.lineWidth = 2.6;
  const openShape = (w, h, teeth) => {
    ctx.beginPath(); ctx.moveTo(cx - w, cy - 2); ctx.quadraticCurveTo(cx, cy + 2, cx + w, cy - 2); ctx.quadraticCurveTo(cx + w * 0.6, cy + h, cx, cy + h); ctx.quadraticCurveTo(cx - w * 0.6, cy + h, cx - w, cy - 2); ctx.closePath();
    ctx.fillStyle = '#5a1c22'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#e87a86'; ctx.beginPath(); ctx.ellipse(cx, cy + h, w * 0.6, h * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    if (teeth) { ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - w, cy - 3, w * 2, 4); }
    ctx.restore();
    ctx.stroke();
  };
  switch (m) {
    case 0: ctx.beginPath(); ctx.moveTo(cx - 10, cy); ctx.quadraticCurveTo(cx, cy + 6, cx + 10, cy); ctx.stroke(); break;
    case 1: openShape(9, 11, false); break;
    case 2: ctx.beginPath(); ctx.ellipse(cx, cy + 2, 5, 6, 0, 0, Math.PI * 2); ctx.fillStyle = '#5a1c22'; ctx.fill(); ctx.stroke(); break;
    case 3: openShape(15, 12, true); break;
    case 4: ctx.beginPath(); ctx.moveTo(cx - 8, cy + 1); ctx.lineTo(cx + 8, cy); ctx.stroke(); break;
    case 5: ctx.beginPath(); ctx.moveTo(cx - 14, cy - 1); ctx.quadraticCurveTo(cx, cy + 6, cx + 14, cy - 1); ctx.stroke(); break;
    case 6: ctx.beginPath(); ctx.moveTo(cx - 11, cy - 2); ctx.quadraticCurveTo(cx - 6, cy + 6, cx, cy); ctx.quadraticCurveTo(cx + 6, cy + 6, cx + 11, cy - 2); ctx.stroke(); break;
    case 7: openShape(13, 15, true); break;
  }
}
function extra(ctx, e) {
  switch (e) {
    case 1: {   // stubble
      ctx.fillStyle = 'rgba(70,60,60,0.16)';
      ctx.beginPath(); ctx.moveTo(40, 190); ctx.quadraticCurveTo(128, 280, 216, 190); ctx.lineTo(200, 240); ctx.lineTo(56, 240); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(40,30,30,0.35)';
      for (let i = 0; i < 160; i++) { const a = Math.random() * Math.PI, r = 70 + Math.random() * 40; const x = 128 + Math.cos(a) * r * 1.1, y = 175 + Math.sin(a) * r * 0.55; if (Math.abs(x - 128) < 24 && y < 222 && y > 196) continue; ctx.fillRect(x, y, 1.6, 1.6); }
      break;
    }
    case 2: {   // grey moustache
      ctx.fillStyle = '#c9c4bc'; ctx.strokeStyle = '#8a847c'; ctx.lineWidth = 1.5;
      for (const s of [1, -1]) { ctx.beginPath(); ctx.moveTo(128, 190); ctx.quadraticCurveTo(128 + s * 18, 182, 128 + s * 34, 200); ctx.quadraticCurveTo(128 + s * 20, 200, 128, 197); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      break;
    }
    case 3: blush(ctx, 0.5); break;
    case 4: ctx.fillStyle = 'rgba(170,100,70,0.55)'; for (const s of [1, -1]) for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.arc(128 + s * (52 + (i % 3) * 9 + (i > 3 ? 4 : 0)), 172 + Math.floor(i / 3) * 7, 1.6, 0, Math.PI * 2); ctx.fill(); } break;
    case 5: ctx.fillStyle = '#3a2420'; ctx.beginPath(); ctx.arc(128 + 70, 168, 2.4, 0, Math.PI * 2); ctx.fill(); break;
    case 6: ctx.strokeStyle = 'rgba(140,90,80,0.45)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      for (const s of [1, -1]) {
        ctx.beginPath(); ctx.moveTo(128 + s * 30, 186); ctx.quadraticCurveTo(128 + s * 40, 200, 128 + s * 34, 214); ctx.stroke();
        for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.moveTo(128 + s * 84, 124 + i * 9); ctx.lineTo(128 + s * 96, 120 + i * 12); ctx.stroke(); }
      }
      break;
    case 7: {   // a plaster on the cheek
      ctx.save(); ctx.translate(128 - 66, 176); ctx.rotate(-0.4);
      ctx.fillStyle = '#f0c8a0'; ctx.strokeStyle = '#c89a78'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.roundRect(-18, -7, 36, 14, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e2b088'; ctx.fillRect(-6, -5, 12, 10);
      ctx.restore();
      break;
    }
  }
}

export function drawFaces(canvas) {
  canvas.width = 2048; canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 2048, 1024);
  for (let s = 0; s < 8; s++) {
    const st = STY[s], cy = 136;
    cell(ctx, s, 0, c => { brows(c, st, cy, false); for (const side of [1, -1]) eyeOpen(c, st, 128 + side * 50, cy, side); blush(c, st.blush, st.blush > 0.25); nose(c); });
    cell(ctx, s, 1, c => { brows(c, st, cy, true); for (const side of [1, -1]) eyeClosed(c, st, 128 + side * 50, cy, side); blush(c, st.blush, st.blush > 0.25); nose(c); });
  }
  for (let m = 0; m < 8; m++) cell(ctx, m, 2, c => mouth(c, m));
  for (let e = 0; e < 8; e++) cell(ctx, e, 3, c => extra(c, e));
  return canvas;
}
