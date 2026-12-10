// Manga-style people: proportions, clothes, hair and accessories built from the parametric pieces in geo.js.
// Model space: y up, facing +z, feet at y = 0. Parts: 0 body, 1/2 legs (x>0 / x<0), 3/4 arms. Slots: 0 skin 1 hair
// 2 top 3 bottom 4 shoes 5 accent | fixed 6 white 7 ink 8 red 9 gold 10 navy 11 wood 12 grey 13 pink 14 socks.
import { Builder, V3, TAU, clamp, smooth, mix, bez2, bez3 } from './geo.js';
const { add, sub, scl, norm } = V3;

export const SLOT = { skin: 0, hair: 1, top: 2, bottom: 3, shoes: 4, acc: 5, white: 6, ink: 7, red: 8, gold: 9, navy: 10, wood: 11, grey: 12, pink: 13, socks: 14 };

// joint layout for a body type
function skeleton(b) {
  const T = {
    female: { H: 1.58, head: [0.1, 0.112, 0.104], sh: 0.148, hip: 0.072, chest: 0.135, waist: 0.105, hips: 0.135, legR: 0.062, armR: 0.037, bust: 0.3, lean: 0 },
    male: { H: 1.70, head: [0.102, 0.114, 0.106], sh: 0.168, hip: 0.08, chest: 0.155, waist: 0.13, hips: 0.135, legR: 0.07, armR: 0.044, bust: 0, lean: 0 },
    big: { H: 1.72, head: [0.104, 0.116, 0.108], sh: 0.2, hip: 0.09, chest: 0.18, waist: 0.17, hips: 0.155, legR: 0.08, armR: 0.052, bust: 0, belly: 0.55, lean: 0 },
    kid: { H: 1.22, head: [0.098, 0.106, 0.1], sh: 0.11, hip: 0.058, chest: 0.1, waist: 0.092, hips: 0.1, legR: 0.047, armR: 0.03, bust: 0, lean: 0 },
    elderM: { H: 1.6, head: [0.098, 0.11, 0.102], sh: 0.165, hip: 0.078, chest: 0.148, waist: 0.135, hips: 0.135, legR: 0.064, armR: 0.04, bust: 0, lean: 0.035, belly: 0.15 },
    elderF: { H: 1.48, head: [0.096, 0.108, 0.1], sh: 0.14, hip: 0.075, chest: 0.132, waist: 0.12, hips: 0.14, legR: 0.06, armR: 0.036, bust: 0.1, lean: 0.04 },
  }[b];
  const H = T.H, hr = T.head;
  const kid = b === 'kid';
  const s = {
    ...T, kid,
    headC: [0, H - hr[1] * 1.04, 0.0],
    neckY: H - hr[1] * 1.85 + 0.03,
    shY: H - hr[1] * 1.85 - (kid ? 0.045 : 0.07),
    hipY: kid ? 0.6 : H * 0.53,
    waistY: kid ? 0.7 : H * 0.62,
    chestY: kid ? 0.82 : H * 0.72,
    kneeY: kid ? 0.32 : H * 0.29,
    ankleY: 0.075,
  };
  s.headC[2] += T.lean * 1.4;
  return s;
}

// ------------------------------------------------------------------ the parts
function head(g, s, opts) {
  const c = s.headC, r = s.head, rDown = r[1] * 0.84;
  const FW = 0.2 * (r[0] / 0.1);   // width of the face texture square
  const bangs = (opts.hair && opts.hair.style !== 'bald' && (opts.hair.bangs ?? 9) > 0) ? (opts.hair.hairline ?? 0.42) : null;
  g.ellipsoid(c, [1, 1, 1], {
    nu: 44, nv: 32, slot: SLOT.skin, face: 1,
    deform: (p, nx, ny, nz) => {
      let x = nx * r[0], y = ny * (ny > 0 ? r[1] : rDown), z = nz * r[2];
      if (nz < 0) z *= 1.06;                                   // round back of the head
      const low = smooth(0.0, -1, ny);
      x *= 1 - 0.4 * Math.pow(low, 1.25) * (nz > -0.2 ? 1 : 0.6);   // the jaw narrows into a soft V
      if (nz > 0.15 && ny < 0.2 && ny > -0.75) x *= 1 + 0.03 * Math.sin((ny + 0.75) / 0.95 * Math.PI) * smooth(0.15, 0.6, nz);   // cheeks
      if (nz > 0) {
        z *= 1 - 0.075 * smooth(0.45, 1, nz);                   // a flatter face
        z += 0.008 * low * smooth(0.3, 0.9, nz);                // chin
        const ridge = Math.exp(-(x * x) / (0.0062 * 0.0062)) * smooth(0.012, -0.03, y) * (1 - smooth(-0.033, -0.044, y));
        z += 0.0058 * ridge * smooth(0.55, 0.9, nz);            // a small nose
      }
      return [x, y, z];
    },
    uv: p => [0.5 + (p[0] - c[0]) / FW, 0.5 - (p[1] - c[1]) / FW],
    // soft shadow of the bangs on the forehead, a little under the jaw
    occ: (p, n) => {
      const y = p[1] - c[1];
      let o = 1;
      if (bangs !== null && n[2] > 0) o *= 1 - 0.26 * smooth(0.028, 0.05, y);
      o *= 1 - 0.25 * smooth(-0.07, -0.095, y) * (n[1] < 0 ? 1 : 0.4);
      return o;
    },
  });
  // ears
  for (const sx of [1, -1]) g.ellipsoid([sx * r[0] * 0.95, c[1] - 0.012, c[2] - 0.008], [0.013, 0.025, 0.016], { nu: 10, nv: 8, slot: SLOT.skin, occ: 0.82 });
  // neck, in the shadow of the chin
  const top = c[1] - rDown * 0.55, bot = s.shY - 0.01;
  g.tube(t => [0, mix(bot, top, t), mix(-0.01, -0.006, t)], () => [s.kid ? 0.031 : 0.036, s.kid ? 0.03 : 0.034], 5, { nu: 14, slot: SLOT.skin, caps: false,
    occ: p => mix(0.88, 0.58, smooth(bot, top, p[1])) });
  return { c, r, FW };
}

/// torso from the waist to the shoulders (top slot) and the hips (bottom slot)
function torso(g, s, o) {
  const fem = s.bust > 0;
  const top = o.topSlot ?? SLOT.top;
  const belly = s.belly || 0;
  const lean = s.lean || 0;
  const shoulderTop = s.shY + (s.kid ? 0.03 : 0.045);
  g.loft(v => {
    // waist → chest → the shoulder line, then a rounded slope up to the neck
    const yA = s.waistY - 0.06, yB = s.shY - 0.02;
    let y, rx, rz, k;
    if (v < 0.72) {
      y = mix(yA, yB, v / 0.72);
      k = (y - s.waistY) / (s.shY - s.waistY);
      rx = mix(s.waist, s.chest, smooth(0, 0.7, k)); rx = mix(rx, s.sh * 0.93, smooth(0.6, 1, k));
      rz = mix(s.waist * 0.72, s.chest * 0.66, smooth(0, 0.7, k)); rz = mix(rz, s.chest * 0.56, smooth(0.75, 1.0, k));
    } else {
      const e = (v - 0.72) / 0.28, a = e * Math.PI / 2;
      y = mix(yB, shoulderTop, Math.sin(a));
      k = 1 + e * 0.1;
      const neck = s.kid ? 0.024 : 0.028;   // closes under the neck tube
      // a gentle trapezius slope rather than a round dome
      const c = Math.pow(Math.cos(a), 1.7);
      rx = neck + (s.sh * 0.93 - neck) * c;
      rz = neck * 0.9 + (s.chest * 0.56 - neck * 0.9) * Math.pow(Math.cos(a), 1.3);
    }
    return { c: [0, y, lean * Math.min(1, k)], rx, rz, front: (fem ? s.bust * smooth(0.35, 0.65, k) * (1 - smooth(0.75, 0.95, k)) : 0) + belly * (1 - smooth(0.0, 0.55, k)) };
  }, 18, { nu: 28, slot: top });
  // shoulder caps
  for (const sx of [1, -1]) g.ellipsoid([sx * (s.sh - 0.03), s.shY - 0.022, lean], [s.armR * 1.13, s.armR * 1.02, s.armR * 1.1], { nu: 14, nv: 10, slot: o.shoulderSlot ?? top });
  // hips
  if (!o.noHips) g.loft(v => {
    const y = mix(s.hipY - 0.05, s.waistY + 0.02, v);
    return { c: [0, y, 0], rx: mix(s.hips, s.waist * 1.02, v), rz: mix(s.hips * 0.72, s.waist * 0.75, v), front: belly * 0.4 * v };
  }, 5, { nu: 24, slot: o.hipSlot ?? SLOT.bottom });
}

/// one leg (built at +x, mirrored later). parts: upper/lower slots and shoe style.
function leg(g, s, o) {
  const x0 = s.hip, pv = [x0, s.hipY, 0];
  const hipP = [x0, s.hipY + 0.02, 0], knee = [x0 + 0.005, s.kneeY, 0.012], ank = [x0 + 0.01, s.ankleY + 0.03, -0.005];
  const R = s.legR, wide = o.wide || 0;
  const up = o.upper ?? SLOT.bottom, low = o.lower ?? up;
  g.tube(t => V3.lerp(hipP, knee, t), t => { const r = mix(R, R * 0.7, t) + wide * t; return [r, r * 0.95]; }, 5, { nu: 12, slot: up, part: 1, pv, caps: false });
  g.ellipsoid(knee, [R * 0.72 + wide, R * 0.6, R * 0.7 + wide * 0.7], { nu: 10, nv: 6, slot: o.kneeSlot ?? low, part: 1, pv });
  g.tube(t => V3.lerp(knee, ank, t), t => { const r = mix(R * 0.72, R * 0.45, t) + (t < 0.4 ? R * 0.1 * Math.sin(t / 0.4 * Math.PI) : 0) + wide * (1 + t * 0.6); return [r, r]; }, 6, { nu: 12, slot: low, part: 1, pv, caps: false });
  if (o.sock) g.tube(t => V3.lerp(V3.lerp(knee, ank, o.sockFrom ?? 0.25), ank, t), t => { const r = mix(R * 0.63, R * 0.47, t) + 0.003; return [r, r]; }, 4, { nu: 12, slot: o.sock, part: 1, pv, caps: false });
  // foot
  const fs = o.shoe || 'shoe';
  const fy = 0.038, fz = 0.03;
  if (fs === 'boots') {
    g.tube(t => [x0 + 0.01, mix(0.03, s.kneeY - 0.02, t), -0.005], t => [R * 0.62 + 0.012 + t * 0.012, R * 0.66 + 0.012 + t * 0.012], 3, { nu: 12, slot: SLOT.shoes, part: 1, pv });
  }
  g.ellipsoid([x0 + 0.012, fy, fz], [0.042, 0.038, fs === 'geta' ? 0.075 : 0.088], {
    nu: 14, nv: 8, slot: fs === 'tabi' || fs === 'geta' ? SLOT.white : SLOT.shoes, part: 1, pv,
    deform: (p, nx, ny) => [p[0], ny < 0 ? p[1] * 0.35 : p[1], p[2] + (p[2] > 0 ? 0.012 : 0)],
  });
  if (fs === 'shoe' || fs === 'sneaker') g.ellipsoid([x0 + 0.012, 0.012, fz], [0.045, 0.012, 0.092], { nu: 14, nv: 4, slot: fs === 'sneaker' ? SLOT.white : SLOT.ink, part: 1, pv });
  if (fs === 'geta') g.ellipsoid([x0 + 0.012, 0.018, fz], [0.046, 0.02, 0.1], { nu: 12, nv: 4, slot: SLOT.wood, part: 1, pv });
}

/// one arm (+x side). sleeve: 'long' | 'short' | 'none' | 'wide' (kimono) | 'happi'
function arm(g, s, o) {
  const sx = s.sh - 0.012, pv = [sx, s.shY, (s.lean || 0)];
  const sh = [sx - 0.012, s.shY - 0.02, (s.lean || 0)], el = [sx + 0.045, s.shY - (s.kid ? 0.19 : 0.26), (s.lean || 0) - 0.012], wr = [sx + 0.065, s.shY - (s.kid ? 0.36 : 0.49), (s.lean || 0) + 0.028];
  const R = s.armR, sl = o.sleeve || 'long';
  const topS = o.slot ?? SLOT.top;
  const upperSlot = sl === 'none' ? SLOT.skin : topS;
  const lowerSlot = sl === 'long' || sl === 'wide' || sl === 'happi' ? topS : SLOT.skin;
  g.tube(t => V3.lerp(sh, el, t), t => { const r = mix(R * 1.08, R * 0.86, t); return [r, r]; }, 5, { nu: 12, slot: upperSlot, part: 3, pv, caps: true });
  g.ellipsoid(el, [R * 0.86, R * 0.86, R * 0.86], { nu: 10, nv: 6, slot: lowerSlot === SLOT.skin && sl !== 'short' ? SLOT.skin : (sl === 'short' ? SLOT.skin : lowerSlot), part: 3, pv });
  g.tube(t => V3.lerp(el, wr, t), t => { const r = mix(R * 0.84, R * 0.62, t); return [r, r * 0.92]; }, 5, { nu: 12, slot: lowerSlot, part: 3, pv, caps: false });
  if (sl === 'short') {   // sleeve end
    g.tube(t => V3.lerp(sh, V3.lerp(sh, el, 0.62), t), t => { const r = mix(R * 1.25, R * 1.12, t); return [r, r]; }, 3, { nu: 12, slot: topS, part: 3, pv, caps: false });
    g.tube(t => V3.lerp(V3.lerp(sh, el, 0.62), V3.lerp(sh, el, 0.55), t), t => { const r = mix(R * 1.12, R * 0.9, t); return [r, r]; }, 1, { nu: 12, slot: topS, part: 3, pv, caps: false, flip: true });
  }
  if (sl === 'long' && o.cuff !== undefined) g.tube(t => V3.lerp(V3.lerp(el, wr, 0.86), wr, t), () => [R * 0.68, R * 0.64], 1, { nu: 12, slot: o.cuff, part: 3, pv, caps: false });
  if (sl === 'wide' || sl === 'happi') {
    // the hanging bag of a kimono sleeve
    const len = sl === 'wide' ? (o.long ? 0.42 : 0.28) : 0.16;
    const a = V3.lerp(sh, el, 0.35), b = V3.lerp(el, wr, 0.55);
    g.surface((u, v) => {
      const along = V3.lerp(a, b, u);
      const drop = len * v * (0.55 + 0.45 * Math.sin(u * Math.PI * 0.9 + 0.15));
      const out = 0.018 + 0.03 * Math.sin(u * Math.PI);
      return [along[0] + out * (1 - v * 0.3), along[1] - drop, along[2] + 0.0];
    }, 8, 5, { wrap: false, slot: topS, part: 3, pv });
    g.surface((u, v) => {
      const along = V3.lerp(a, b, u);
      const drop = len * v * (0.55 + 0.45 * Math.sin(u * Math.PI * 0.9 + 0.15));
      const out = 0.018 + 0.03 * Math.sin(u * Math.PI);
      return [along[0] + out * (1 - v * 0.3) - 0.004, along[1] - drop, along[2] + 0.0];
    }, 8, 5, { wrap: false, slot: o.lining ?? topS, part: 3, pv, flip: true });
    g.tube(t => V3.lerp(V3.lerp(el, wr, 0.5), V3.lerp(el, wr, 0.82), t), t => { const r = mix(R * 1.5, R * 1.25, t); return [r, r]; }, 2, { nu: 12, slot: topS, part: 3, pv, caps: false });
  }
  // hand
  g.ellipsoid(add(wr, [0.004, -0.045, 0.004]), [R * 0.62, R * 1.12, R * 0.78], { nu: 12, nv: 8, slot: o.glove ?? SLOT.skin, part: 3, pv,
    deform: (p, nx, ny, nz) => [p[0] * (ny < 0 ? 0.85 : 1), p[1], p[2] * (1 + 0.15 * Math.max(0, nz))] });
  g.ellipsoid(add(wr, [-0.012, -0.03, 0.022]), [R * 0.24, R * 0.55, R * 0.26], { nu: 8, nv: 6, slot: o.glove ?? SLOT.skin, part: 3, pv });
}

function skirt(g, s, o) {
  const y0 = s.waistY + 0.01, y1 = o.hem;
  const flare = o.flare ?? 0.1, pleats = o.pleats ?? 0;
  const ring = v => {
    const y = mix(y0, y1, v);
    const rx = mix(s.waist * 1.04, s.hips * 1.05 + flare, Math.pow(v, 0.8));
    const rz = mix(s.waist * 0.78, s.hips * 0.78 + flare * 0.85, Math.pow(v, 0.8));
    return { c: [0, y, 0.005], rx, rz, wave: pleats * smooth(0.05, 0.4, v), waves: o.waves || 18, front: s.belly ? s.belly * 0.3 * (1 - v) : 0 };
  };
  g.loft(ring, 8, { nu: 48, slot: o.slot ?? SLOT.bottom });
  g.loft(v => { const r = ring(1 - v * 0.15); return { ...r, rx: r.rx - 0.004, rz: r.rz - 0.004 }; }, 1, { nu: 48, slot: o.inner ?? o.slot ?? SLOT.bottom, flip: true, occ: 0.45 });
  if (o.hemLine !== undefined) g.loft(v => { const r = ring(0.93 + v * 0.07); return { ...r, rx: r.rx + 0.0015, rz: r.rz + 0.0015 }; }, 1, { nu: 48, slot: o.hemLine });
}

// ------------------------------------------------------------------ clothes details
function sailor(g, s) {
  const y = s.shY + 0.03, fz = s.chest * 0.66 * 1.18 + 0.012, bz = -(s.chest * 0.5 + 0.018);
  // the square flap on the back
  g.surface((u, v) => [mix(-0.125, 0.125, u), mix(y, y - 0.15, v), bz - 0.012 * Math.sin(u * Math.PI) * (1 - v)], 8, 4, { wrap: false, slot: SLOT.acc, flip: true });
  g.surface((u, v) => [mix(-0.125, 0.125, u), mix(y, y - 0.15, v), bz - 0.012 * Math.sin(u * Math.PI) * (1 - v) + 0.003], 8, 4, { wrap: false, slot: SLOT.acc });
  for (const sx of [1, -1]) {
    // band over the shoulder to the V, with a white line along it
    const pts = [[sx * 0.115, y + 0.005, bz + 0.01], [sx * 0.13, y + 0.01, 0.03], [sx * 0.085, s.shY - 0.03, fz], [sx * 0.012, s.chestY + 0.005, fz + 0.012]];
    g.lock(pts, 0.05, 0.007, { slot: SLOT.acc, taper: 0.35, centre: [0, s.chestY + 0.02, -0.02], nv: 12 });
    const st = [pts[1], pts[2], pts[3]].map(p => [p[0] * 1.03, p[1] + 0.004, p[2] + 0.005]);
    g.lock(st, 0.006, 0.003, { slot: SLOT.white, taper: 0.1, centre: [0, s.chestY + 0.02, -0.02], nv: 12, noOutline: true });
  }
  // the red scarf
  const k = [0, s.chestY + 0.0, fz + 0.022];
  g.ellipsoid(k, [0.02, 0.017, 0.013], { nu: 10, nv: 6, slot: SLOT.red });
  for (const sx of [1, -1]) {
    g.ellipsoid(add(k, [sx * 0.03, 0.006, -0.004]), [0.03, 0.018, 0.01], { nu: 10, nv: 6, slot: SLOT.red });
    g.lock([add(k, [sx * 0.008, -0.01, 0]), add(k, [sx * 0.03, -0.045, 0.006]), add(k, [sx * 0.022, -0.085, 0.002])], 0.026, 0.006, { slot: SLOT.red, taper: 0.4, centre: [0, k[1], -0.05] });
  }
}
function gakuran(g, s) {
  g.tube(t => [0, mix(s.shY + 0.02, s.shY + 0.065, t), -0.006], () => [0.052, 0.05], 2, { nu: 16, slot: SLOT.top });
  for (let i = 0; i < 5; i++) {
    const y = mix(s.shY - 0.02, s.waistY - 0.03, i / 4);
    const k = (y - s.waistY) / (s.shY - s.waistY);
    const z = mix(s.waist * 0.72, s.chest * 0.66, smooth(0, 0.7, k)) + 0.006;
    g.ellipsoid([0, y, z], [0.009, 0.009, 0.005], { nu: 8, nv: 6, slot: SLOT.gold, noOutline: true });
  }
}
function vNeck(g, s, slot, depth = 0.11, wide = 0.05) {
  // a V-shaped patch of the inner layer (shirt, kimono collar) in front of the chest
  const y0 = s.shY + 0.03, z = s.chest * 0.62;
  g.surface((u, v) => {
    const x = mix(-wide, wide, u) * (1 - v);
    const y = mix(y0, y0 - depth, v) - Math.abs(mix(-1, 1, u)) * 0.012;
    return [x, y, z + 0.022 + 0.01 * (1 - v) - Math.abs(x) * 0.25];
  }, 6, 4, { wrap: false, slot, flip: true });
}
function crossCollar(g, s, slot, w = 0.022) {
  // kimono: two bands crossing left over right down to the obi
  for (const sx of [1, -1]) {
    g.lock([[sx * 0.055, s.shY + 0.05, -0.02], [sx * 0.07, s.shY - 0.01, s.chest * 0.66], [-sx * 0.04, s.waistY + 0.075, s.waist * 0.74 + 0.012]], w, 0.008,
      { slot, taper: 0.15, centre: [0, s.chestY, -0.05], nv: 10 });
  }
}
function obi(g, s, slot, h = 0.11, bow = false) {
  g.loft(v => ({ c: [0, mix(s.waistY - h * 0.45, s.waistY + h * 0.55, v), 0], rx: s.waist * 1.08 + 0.008, rz: s.waist * 0.82 + 0.008, front: s.belly ? s.belly * 0.6 : 0 }), 2, { nu: 28, slot });
  if (bow) {
    const c = [0, s.waistY + 0.01, -(s.waist * 0.82 + 0.03)];
    g.ellipsoid(c, [0.028, 0.03, 0.022], { nu: 10, nv: 8, slot });
    for (const sx of [1, -1]) g.ellipsoid(add(c, [sx * 0.07, 0.01, -0.005]), [0.065, 0.045, 0.02], { nu: 12, nv: 8, slot });
  }
}
function apron(g, s, slot) {
  g.surface((u, v) => {
    const x = mix(-1, 1, u);
    const y = mix(s.chestY + 0.02, s.kneeY + 0.08, v);
    const k = (y - s.waistY) / (s.shY - s.waistY);
    const zb = y > s.waistY ? mix(s.waist * 0.72, s.chest * 0.66, smooth(0, 0.7, k)) : mix(s.hips * 0.75, s.waist * 0.75, clamp((y - s.hipY) / (s.waistY - s.hipY), 0, 1));
    const half = y > s.waistY ? 0.09 : 0.15;
    return [x * half, y, Math.max(zb, 0.06) + 0.016 - x * x * 0.03 + (y < s.hipY ? (s.hipY - y) * 0.12 : 0)];
  }, 6, 10, { wrap: false, slot, flip: true });
  // straps
  for (const sx of [1, -1]) g.lock([[sx * 0.08, s.chestY + 0.02, s.chest * 0.66], [sx * 0.1, s.shY + 0.03, 0.05], [sx * 0.06, s.shY + 0.03, -0.08]], 0.012, 0.004, { slot, taper: 0.01, centre: [0, s.chestY, 0] });
}
function glasses(g, s, slot, round = true) {
  const c = s.headC, r = s.head;
  const ey = c[1] - 0.004, ez = c[2] + r[2] * 0.97 + 0.008;
  for (const sx of [1, -1]) {
    const cc = [sx * 0.042, ey, ez];
    g.tube(t => { const a = t * TAU; return add(cc, [Math.cos(a) * 0.031, Math.sin(a) * (round ? 0.028 : 0.021), -Math.cos(a) * sx * 0.006]); }, () => [0.0019, 0.0019], 24, { nu: 6, slot, caps: false, up: [0, 0, 1], noOutline: true });
    g.tube(t => V3.lerp(add(cc, [sx * 0.031, 0.004, -0.004]), [sx * r[0] * 0.98, ey + 0.004, c[2] - 0.02], t), () => [0.0017, 0.0017], 4, { nu: 5, slot, noOutline: true });
  }
  g.tube(t => { const x = mix(-0.012, 0.012, t); return [x, ey + 0.006 + Math.sin(t * Math.PI) * 0.004, ez - 0.002]; }, () => [0.0016, 0.0016], 4, { nu: 5, slot, noOutline: true });
}
function headband(g, s, slot, knot = true) {
  const c = s.headC, r = s.head;
  const y = c[1] + r[1] * 0.42;
  g.tube(t => { const a = t * TAU; return [Math.sin(a) * r[0] * 1.13, y + Math.cos(a) * 0.012 + 0.008, Math.cos(a) * r[2] * 1.13]; }, () => [0.018, 0.006], 28, { nu: 6, slot, caps: false, upFn: () => [0, 1, 0] });
  if (knot) {
    const k = [0.03, y + 0.01, -r[2] * 1.12];
    g.ellipsoid(k, [0.016, 0.014, 0.012], { nu: 8, nv: 6, slot });
    g.lock([k, add(k, [0.03, -0.03, -0.02]), add(k, [0.045, -0.08, -0.025])], 0.018, 0.005, { slot, taper: 0.2, centre: s.headC });
    g.lock([k, add(k, [0.0, -0.04, -0.02]), add(k, [-0.01, -0.07, -0.03])], 0.018, 0.005, { slot, taper: 0.2, centre: s.headC });
  }
}
function cap(g, s, o) {
  const c = s.headC, r = s.head;
  const back = o.back ? -1 : 1;
  g.ellipsoid(add(c, [0, r[1] * 0.28, -0.004]), [r[0] * 1.12, r[1] * 0.78, r[2] * 1.12], { nu: 24, nv: 12, slot: o.slot, cull: m => m[1] < c[1] + r[1] * 0.28 });
  if (o.station) {
    g.loft(v => ({ c: [0, c[1] + r[1] * (0.3 + v * 0.55), 0.004], rx: r[0] * mix(1.13, 1.3, v), rz: r[2] * mix(1.13, 1.32, v) }), 2, { nu: 28, slot: o.slot });
    g.ellipsoid([0, c[1] + r[1] * 0.86, 0.004], [r[0] * 1.3, 0.008, r[2] * 1.32], { nu: 28, nv: 4, slot: o.slot });
    g.ellipsoid([0, c[1] + r[1] * 0.55, r[2] * 1.25], [0.022, 0.016, 0.006], { nu: 10, nv: 6, slot: SLOT.gold });
    g.loft(v => ({ c: [0, c[1] + r[1] * (0.3 + v * 0.1), 0.004], rx: r[0] * 1.14 + 0.001, rz: r[2] * 1.14 + 0.001 }), 1, { nu: 28, slot: SLOT.ink });
  }
  // visor
  g.surface((u, v) => {
    const a = mix(-1.0, 1.0, u);
    const R = mix(r[2] * 1.1, r[2] * 1.1 + 0.075, v);
    return [Math.sin(a) * R * 0.95, c[1] + r[1] * 0.3 - v * 0.02, back * Math.cos(a) * R];
  }, 10, 3, { wrap: false, slot: o.visor ?? o.slot, flip: back < 0 });
  g.surface((u, v) => {
    const a = mix(-1.0, 1.0, u);
    const R = mix(r[2] * 1.1, r[2] * 1.1 + 0.075, v);
    return [Math.sin(a) * R * 0.95, c[1] + r[1] * 0.3 - v * 0.02 - 0.005, back * Math.cos(a) * R];
  }, 10, 3, { wrap: false, slot: o.visor ?? o.slot, flip: back > 0 });
}

// ------------------------------------------------------------------ hair
/// point on (just outside) the head at angle `a` around y (0 = front) and elevation `e` (0 = eye level)
function onHead(s, a, e, out = 1.06) {
  const c = s.headC, r = s.head;
  const front = Math.cos(a) > 0 ? 0.97 : 1.05, ry = e > 0 ? r[1] : r[1] * 0.84;
  return [c[0] + Math.sin(a) * Math.cos(e) * r[0] * out, c[1] + Math.sin(e) * ry * out, c[2] + Math.cos(a) * Math.cos(e) * r[2] * out * front];
}
function hair(g, s, h) {
  const c = s.headC, r = s.head, slot = SLOT.hair;
  const centre = add(c, [0, -0.01, -0.01]);
  const style = h.style;
  if (style === 'bald') {
    // a horseshoe of short hair around the sides and the back
    g.ellipsoid(add(c, [0, 0.0, -0.004]), [r[0] * 1.035, r[1] * 1.03, r[2] * 1.045], {
      nu: 28, nv: 18, slot, noOutline: true,
      cull: m => { const d = sub(m, c); const nz = d[2] / r[2], ny = d[1] / r[1]; return ny > 0.42 || ny < -0.5 || (nz > -0.15 && ny > 0.05) || nz > 0.3; },
    });
    for (let i = 0; i < 12; i++) {
      const a = mix(1.35, TAU - 1.35, i / 11);
      g.lock([onHead(s, a, 0.36, 1.03), onHead(s, a, 0.08, 1.07), onHead(s, a + 0.06, -0.3, 1.04)], 0.042, 0.012, { slot, centre, taper: 1.2, bulge: 0.15 });
    }
    return;
  }
  // scalp cap, open over the face
  const hairline = h.hairline ?? 0.42;
  g.ellipsoid(add(c, [0, 0.01, -0.006]), [r[0] * 1.075, r[1] * 1.07, r[2] * 1.085], {
    nu: 28, nv: 18, slot, noOutline: true,
    deform: (p, nx, ny, nz) => [p[0], p[1] + (ny > 0.7 ? 0.004 : 0), p[2]],
    cull: m => { const d = sub(m, c); const nz = d[2] / r[2], ny = d[1] / r[1]; return (nz > 0.25 && ny < hairline) || (ny < (h.nape ?? -0.45) && nz > -0.75) || ny < -0.8; },
  });
  // bangs
  const nb = Math.min(h.bangs ?? 8, h.blunt ? 13 : 8);
  if (nb > 0) for (let i = 0; i < nb; i++) {
    const t = nb === 1 ? 0.5 : i / (nb - 1);
    const a = mix(-(h.bangWidth ?? 1.2), h.bangWidth ?? 1.2, t);
    const jag = (h.blunt ? 0 : ((i * 7) % 3 - 1) * 0.07) + (h.part ? Math.max(0, 0.18 - Math.abs(t - h.part)) * -1.2 : 0);
    const tipE = (h.bangLen ?? 0.16) + jag + Math.abs(t - 0.5) * (h.blunt ? 0 : -0.1);
    const root = onHead(s, a * 0.55, 0.95, 1.06), mid = onHead(s, a * 0.85, 0.62, 1.16 + (h.volume ?? 0)), tip = onHead(s, a * 0.95 + (h.sweep ?? 0), tipE, 1.08);
    g.lock([root, mid, tip], (h.bangW ?? 0.042) * (1 - Math.abs(t - 0.5) * 0.35), 0.019, { slot, centre, taper: h.blunt ? 0.35 : 1.2, bulge: 0.3, nu: 10 });
  }
  // side locks framing the face
  const sideLen = h.side ?? 0;
  if (sideLen > 0) for (const sx of [1, -1]) {
    const root = onHead(s, sx * 1.15, 0.7, 1.08), mid = onHead(s, sx * 1.3, 0.0, 1.14), tip = add(onHead(s, sx * 1.22, -0.9, 1.1), [0, -sideLen, 0.0]);
    g.lock([root, mid, tip], 0.036, 0.014, { slot, centre, taper: h.blunt ? 0.3 : 1.1, bulge: 0.2, nv: 10 });
    if (!h.blunt) g.lock([onHead(s, sx * 1.45, 0.6, 1.08), onHead(s, sx * 1.55, -0.1, 1.15), add(onHead(s, sx * 1.5, -0.8, 1.1), [0, -sideLen * 0.6, -0.01])], 0.034, 0.014, { slot, centre, taper: 1.1, bulge: 0.2 });
  }
  // crown volume: locks from the top swirl down the sides and back
  const crown = h.crown ?? 10;
  for (let i = 0; i < crown; i++) {
    const a = mix(1.25, TAU - 1.25, i / Math.max(1, crown - 1));
    const root = onHead(s, a * 0.2, 1.25, 1.04), mid = onHead(s, a, 0.55, 1.13 + (h.volume ?? 0)), tip = onHead(s, a, h.crownEnd ?? -0.35, 1.1 + (h.spiky ? 0.08 : 0));
    g.lock([root, mid, tip], h.spiky ? 0.05 : 0.055, 0.016, { slot, centre, taper: h.spiky ? 1.5 : 1.0, bulge: 0.3 });
  }
  if (h.spiky) for (let i = 0; i < h.spiky; i++) {
    const a = mix(-1.9, 1.9, i / Math.max(1, h.spiky - 1)) + Math.PI;
    const root = onHead(s, a * 0.6 + Math.PI * 0.4, 1.05, 1.03), tip = onHead(s, a, 0.25 + 0.15 * (i % 2), 1.3);
    g.lock([root, onHead(s, (a + root[0]) * 0.5 + 0.0, 0.85, 1.2), tip], 0.05, 0.02, { slot, centre, taper: 1.6, bulge: 0.2 });
  }
  const back = (len, width, opts = {}) => {
    // a curtain of hair down the back, made of strands
    const top = c[1] + r[1] * 0.35, bot = c[1] - len;
    g.loft(v => {
      const y = mix(top, bot, v);
      const k = smooth(0, 0.25, v);
      const rx = mix(r[0] * 1.08, width, k) * (1 - smooth(0.82, 1.0, v) * (opts.point ?? 0.55));
      const rz = mix(r[2] * 1.08, 0.075, k) * (1 - smooth(0.82, 1, v) * 0.5);
      const cz = mix(c[2] - 0.01, -(s.chest * 0.5 + 0.06 + (opts.out ?? 0)), smooth(0.1, 0.4, v));
      return { c: [0, y, cz], rx, rz, wave: 0.07 * smooth(0.3, 0.9, v), waves: opts.waves ?? 22, front: -0.55 * k };
    }, opts.nv ?? 16, { nu: 40, slot });
  };
  if (style === 'long') back(h.len ?? 0.55, h.width ?? 0.16, { out: 0.0 });
  if (style === 'bob') back(h.len ?? 0.14, h.width ?? 0.13, { point: 0.1, nv: 8 });
  if (style === 'mid') back(h.len ?? 0.26, h.width ?? 0.14, { point: 0.35, nv: 10 });
  if (style === 'pony' || style === 'sidepony') {
    const side = style === 'sidepony' ? 1 : 0;
    const rootP = add(c, [side * r[0] * 0.75, r[1] * 0.35, -r[2] * (side ? 0.6 : 0.95)]);
    const p1 = add(rootP, [side * 0.06, -0.02, -0.07]), p2 = add(rootP, [side * 0.09, -0.18, -0.06]), p3 = add(rootP, [side * 0.06, -(h.len ?? 0.32), -0.04]);
    g.tube(t => bez3(rootP, p1, p2, p3, t), t => { const k = Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI) * (1 - t * 0.55); return [0.045 * k + 0.004, 0.04 * k + 0.004]; }, 14, { nu: 14, slot, caps: false });
    for (let i = 0; i < 6; i++) {
      const o = [Math.cos(i * 1.05) * 0.016, 0, Math.sin(i * 1.05) * 0.016];
      g.lock([add(p1, o), add(p2, scl(o, 1.5)), add(p3, add(scl(o, 1.3), [0, -0.04, 0]))], 0.04, 0.02, { slot, centre: add(rootP, [0, -0.15, 0.05]), taper: 1.25, bulge: 0.3 });
    }
    // the tie
    if (h.ribbon) {
      const k = add(rootP, [side * 0.01, 0.005, -0.012]);
      g.ellipsoid(k, [0.016, 0.016, 0.014], { nu: 8, nv: 6, slot: h.ribbon });
      for (const sx of [1, -1]) g.ellipsoid(add(k, side ? [0.012, sx * 0.04, -0.012] : [sx * 0.045, 0.012, -0.01]), side ? [0.012, 0.038, 0.028] : [0.042, 0.026, 0.012], { nu: 10, nv: 8, slot: h.ribbon });
    } else g.tube(t => { const a = t * TAU; return add(rootP, [Math.cos(a) * 0.03, Math.sin(a) * 0.03 * 0.3, Math.sin(a) * 0.028 - 0.01]); }, () => [0.01, 0.01], 12, { nu: 6, slot: h.tie ?? SLOT.acc, caps: false });
  }
  if (style === 'twin') for (const sx of [1, -1]) {
    const rootP = add(c, [sx * r[0] * 0.92, r[1] * 0.45, -r[2] * 0.3]);
    const p3 = add(rootP, [sx * 0.07, -(h.len ?? 0.3), -0.05]);
    g.tube(t => bez3(rootP, add(rootP, [sx * 0.06, 0.01, -0.03]), add(rootP, [sx * 0.08, -0.12, -0.05]), p3, t),
      t => { const k = Math.sin(Math.min(1, t * 1.2 + 0.15) * Math.PI) * (1 - t * 0.5); return [0.038 * k + 0.004, 0.034 * k + 0.004]; }, 12, { nu: 12, slot, caps: false });
    g.ellipsoid(rootP, [0.016, 0.016, 0.016], { nu: 8, nv: 6, slot: h.tie ?? SLOT.acc });
  }
  if (style === 'bun') {
    g.ellipsoid(add(c, [0, r[1] * 0.55, -r[2] * 0.9]), [0.055, 0.05, 0.05], { nu: 16, nv: 10, slot, deform: (p, nx, ny, nz) => [p[0] * (1 + 0.06 * Math.sin(Math.atan2(nz, nx) * 6)), p[1], p[2]] });
    if (h.pin) g.tube(t => add(c, [mix(-0.07, 0.07, t), r[1] * 0.62, -r[2] * 0.92]), () => [0.004, 0.004], 2, { nu: 6, slot: h.pin });
  }
  if (style === 'hime') {
    back(h.len ?? 0.6, h.width ?? 0.15, { out: 0.0, point: 0.2 });
    // the paper tie low on the back
    const y = c[1] - 0.3;
    g.loft(v => ({ c: [0, mix(y - 0.02, y + 0.02, v), -(s.chest * 0.5 + 0.09)], rx: 0.058, rz: 0.04 }), 1, { nu: 16, slot: h.tie ?? SLOT.white });
    g.ellipsoid([0, y + 0.01, -(s.chest * 0.5 + 0.13)], [0.04, 0.03, 0.01], { nu: 10, nv: 6, slot: h.tie ?? SLOT.white });
  }
  if (style === 'flow') {
    back(h.len ?? 0.95, h.width ?? 0.19, { out: 0.03, point: 0.3, waves: 26, nv: 22 });
    for (const sx of [1, -1]) g.lock([onHead(s, sx * 1.6, 0.2, 1.1), add(onHead(s, sx * 1.75, -0.7, 1.25), [sx * 0.04, -0.1, -0.02]), add(onHead(s, sx * 1.7, -1.2, 1.2), [sx * 0.06, -0.55, -0.05])], 0.06, 0.02, { slot, centre, taper: 1.2, nv: 14 });
  }

}

// ------------------------------------------------------------------ assemble
export function buildChar(spec) {
  const s = skeleton(spec.build);
  const o = spec.outfit || {};
  const g = new Builder();
  const legStart = g.count;
  leg(g, s, { upper: o.legUpper ?? (o.bottom === 'pants' ? SLOT.bottom : SLOT.skin), lower: o.legLower ?? (o.bottom === 'pants' ? SLOT.bottom : SLOT.skin),
    kneeSlot: o.kneeSlot ?? (o.bottom === 'pants' ? SLOT.bottom : (o.legLower ?? SLOT.skin)), sock: o.sock, sockFrom: o.sockFrom, shoe: o.shoe, wide: o.legWide || 0 });
  g.mirrorFrom(legStart);
  const armStart = g.count;
  arm(g, s, { sleeve: o.sleeve, slot: o.armSlot, cuff: o.cuff, long: o.longSleeve, lining: o.lining, glove: o.glove });
  g.mirrorFrom(armStart);
  torso(g, s, { topSlot: o.topSlot, hipSlot: o.hipSlot, noHips: o.noHips });
  if (o.skirt) skirt(g, s, o.skirt);
  const H = head(g, s, spec);
  if (o.detail === 'sailor') sailor(g, s);
  if (o.detail === 'gakuran') gakuran(g, s);
  if (o.vneck !== undefined) vNeck(g, s, o.vneck, o.vneckDepth, o.vneckWide);
  if (o.cross !== undefined) crossCollar(g, s, o.cross, o.crossW);
  if (o.obi !== undefined) obi(g, s, o.obi, o.obiH, o.obiBow);
  if (o.apron !== undefined) apron(g, s, o.apron);
  if (o.towel !== undefined) g.tube(t => { const a = mix(-2.2, 2.2, t); return [Math.sin(a) * 0.07, s.shY + 0.04 - Math.abs(Math.sin(a)) * 0.02, Math.cos(a) * 0.065 - 0.01]; }, () => [0.02, 0.012], 14, { nu: 8, slot: o.towel });
  if (o.buttons) for (let i = 0; i < o.buttons; i++) {
    const y = mix(s.shY - 0.03, s.waistY - 0.02, i / Math.max(1, o.buttons - 1));
    const k = (y - s.waistY) / (s.shY - s.waistY);
    const z = mix(s.waist * 0.72, s.chest * 0.66, smooth(0, 0.7, k)) * (1 + (s.belly || 0) * (1 - smooth(0, 0.55, k)) * 0.9) + 0.006;
    g.ellipsoid([0.018, y, z], [0.008, 0.008, 0.004], { nu: 8, nv: 6, slot: o.buttonSlot ?? SLOT.gold, noOutline: true });
  }
  if (o.collarBand !== undefined) crossCollar(g, s, o.collarBand, 0.03);
  if (o.tie !== undefined) g.lock([[0, s.shY + 0.02, s.chest * 0.6 + 0.02], [0, s.chestY, s.chest * 0.66 + 0.035], [0, s.waistY + 0.02, s.waist * 0.72 + 0.03]], 0.026, 0.006, { slot: o.tie, taper: 0.25, centre: [0, s.chestY, -0.1] });
  if (o.hood !== undefined) g.tube(t => { const a = mix(-2.0, 2.0, t); return [Math.sin(a) * 0.1, s.shY + 0.04 - Math.cos(a) * 0.02, -Math.cos(a) * 0.09 - 0.03]; }, t => [0.035, 0.022 + 0.01 * Math.sin(t * Math.PI)], 14, { nu: 10, slot: o.hood });
  if (o.shawl !== undefined) g.loft(v => ({ c: [0, mix(s.shY + 0.05, s.chestY - 0.03, v), (s.lean || 0) * 0.5], rx: mix(0.09, s.sh + 0.035, smooth(0, 0.5, v)), rz: mix(0.08, s.chest * 0.66 + 0.03, smooth(0, 0.5, v)), wave: 0.02 * v, waves: 10 }), 5, { nu: 32, slot: o.shawl });
  if (spec.hair) hair(g, s, spec.hair);
  for (const a of spec.acc || []) {
    if (a.glasses !== undefined) glasses(g, s, a.glasses, a.round !== false);
    if (a.headband !== undefined) headband(g, s, a.headband, a.knot !== false);
    if (a.cap !== undefined) cap(g, s, { slot: a.cap, back: a.back, station: a.station, visor: a.visor });
    if (a.flower) {   // sakura hair ornaments
      for (const [k, e, sc] of [[0.9, 0.7, 1], [1.15, 0.45, 0.75], [0.7, 0.95, 0.65]]) {
        const p = onHead(s, k, e, 1.14);
        for (let i = 0; i < 5; i++) { const an = i / 5 * TAU; g.ellipsoid(add(p, [Math.cos(an) * 0.014 * sc, Math.sin(an) * 0.014 * sc, 0.004]), [0.011 * sc, 0.011 * sc, 0.004], { nu: 8, nv: 5, slot: SLOT.pink }); }
        g.ellipsoid(add(p, [0, 0, 0.007]), [0.005 * sc, 0.005 * sc, 0.003], { nu: 6, nv: 4, slot: SLOT.gold });
      }
      for (const sx of [1, -1]) {   // golden pins with a dangling bead
        const p = onHead(s, sx * 1.35, 0.95, 1.12);
        g.tube(t => add(p, [sx * mix(-0.01, 0.03, t), mix(0.0, 0.012, t), mix(0.01, -0.02, t)]), () => [0.003, 0.003], 2, { nu: 6, slot: SLOT.gold, noOutline: true });
        g.tube(t => add(p, [sx * 0.03, mix(0.0, -0.05, t), -0.02]), () => [0.0012, 0.0012], 2, { nu: 4, slot: SLOT.gold, noOutline: true });
        g.ellipsoid(add(p, [sx * 0.03, -0.056, -0.02]), [0.006, 0.008, 0.006], { nu: 8, nv: 6, slot: SLOT.pink, noOutline: true });
      }
    }
  }
  return { g, s, H };
}
