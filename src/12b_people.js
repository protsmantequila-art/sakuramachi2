
// ============================================================ townspeople
// Instanced, shader-animated "mob" characters: limbs swing around their joints in the vertex shader,
// clothes come from per-instance packed colours. They walk routes, keep to their hours, sit at hanami,
// mind the shops, wait for the train, step aside for the player and say hello.
const PEOPLE = [], PVARS = {}, SHOPFRONTS = [], HANAMI_SHEETS = [];
const ROUTES = {};
// ---- geometry: one mesh per body type, attributes aSP = (colour slot, limb part) and aPivot = joint
class PersonGeo {
  constructor() { this.p = []; this.n = []; this.sp = []; this.pv = []; this.i = []; }
  v(p, n, slot, part, pv) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.sp.push(slot, part); this.pv.push(pv[0], pv[1], pv[2]); return this.p.length / 3 - 1; }
  ell(cx, cy, cz, rx, ry, rz, slot, part = 0, pv = [0, 0, 0], ws = 10, hs = 7, thetaLen = 1) {
    const grid = [];
    for (let iy = 0; iy <= hs; iy++) {
      const th = iy / hs * Math.PI * thetaLen, row = [];
      for (let ix = 0; ix <= ws; ix++) {
        const ph = ix / ws * TAU, nx = -Math.cos(ph) * Math.sin(th), ny = Math.cos(th), nz = Math.sin(ph) * Math.sin(th);
        row.push(this.v([cx + nx * rx, cy + ny * ry, cz + nz * rz], norm3([nx / rx, ny / ry, nz / rz]), slot, part, pv));
      }
      grid.push(row);
    }
    for (let iy = 0; iy < hs; iy++) for (let ix = 0; ix < ws; ix++) {
      const a = grid[iy][ix + 1], b = grid[iy][ix], c = grid[iy + 1][ix], d = grid[iy + 1][ix + 1];
      if (iy !== 0) this.i.push(a, b, d);
      if (iy !== hs - 1 || thetaLen < 1) this.i.push(b, c, d);
    }
  }
  // tapered elliptic tube from a to b; ru/rv are the radii across (for an upright tube ru ≈ depth (z), rv ≈ width (x))
  tube(a, b, ruA, rvA, ruB, rvB, slot, part = 0, pv = [0, 0, 0], seg = 8, caps = true) {
    const T = norm3(sub3(b, a)), ref = Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const U = norm3(cross3(ref, T)), V = cross3(T, U), base = this.p.length / 3;
    for (const [c, ru, rv] of [[a, ruA, rvA], [b, ruB, rvB]]) for (let j = 0; j <= seg; j++) {
      const t = j / seg * TAU, cs = Math.cos(t), sn = Math.sin(t);
      const p = add3(c, add3(scl3(U, ru * cs), scl3(V, rv * sn))), n = norm3(add3(scl3(U, rv * cs), scl3(V, ru * sn)));
      this.v(p, n, slot, part, pv);
    }
    for (let j = 0; j < seg; j++) { const p0 = base + j, p1 = p0 + 1, p3 = base + seg + 1 + j, p2 = p3 + 1; this.i.push(p0, p1, p2, p0, p2, p3); }
    if (!caps) return;
    for (const [c, ru, rv, end] of [[a, ruA, rvA, 0], [b, ruB, rvB, 1]]) {
      const n = end ? T : scl3(T, -1), c0 = this.v(c, n, slot, part, pv), first = this.p.length / 3;
      for (let j = 0; j <= seg; j++) { const t = j / seg * TAU; this.v(add3(c, add3(scl3(U, ru * Math.cos(t)), scl3(V, rv * Math.sin(t)))), n, slot, part, pv); }
      for (let j = 0; j < seg; j++) end ? this.i.push(c0, first + j, first + j + 1) : this.i.push(c0, first + j + 1, first + j);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aSP', new THREE.Float32BufferAttribute(this.sp, 2));
    g.setAttribute('aPivot', new THREE.Float32BufferAttribute(this.pv, 3));
    g.setIndex(this.i); g.computeBoundingSphere();
    return g;
  }
}
// slots: 0 skin 1 hair 2 top 3 bottom 4 shoes 5 accent | fixed: 6 white 7 eyes 8 red 9 yellow
function personGeo(kind) {
  const g = new PersonGeo(), kid = kind === 'kid', male = kind === 'man' || kind === 'schoolboy' || kind === 'clerk';
  const S = kid ? 0.74 : male ? 1.05 : 1.0, HS = kid ? 0.86 : 1.0;   // body scale, head scale
  const hip = 0.86 * S, waist = 0.97 * S, sh = 1.35 * S, hc = sh + 0.15 * HS + 0.01, hr = 0.108 * HS;
  const shW = (male ? 0.2 : 0.18) * S, hipW = 0.085 * S;
  const skirt = kind === 'woman' || kind === 'schoolgirl' || (kind === 'kid');
  const hakama = kind === 'miko', elder = kind === 'elder';
  const lean = elder ? 0.06 : 0;
  // legs + shoes
  for (const [sx, part] of [[1, 1], [-1, 2]]) {
    const pv = [sx * hipW, hip, 0], legSlot = skirt ? 0 : 3;
    if (!hakama) g.tube([sx * hipW, hip, 0], [sx * hipW * 0.95, 0.09 * S, 0.0], 0.07 * S, 0.075 * S, 0.045 * S, 0.048 * S, legSlot, part, pv, 7);
    g.ell(sx * hipW * 0.95, 0.045 * S, 0.035 * S, 0.048 * S, 0.045 * S, 0.105 * S, 4, part, pv, 7, 4);
  }
  // pelvis / skirt / hakama
  if (hakama) g.tube([0, waist + 0.02, 0], [0, 0.07, 0.01], 0.12, 0.15, 0.2, 0.25, 3, 0, [0, 0, 0], 12);
  else if (skirt) g.tube([0, waist, 0], [0, (kid ? 0.6 : 0.52) * S, 0.0], 0.1 * S, 0.135 * S, 0.19 * S, 0.24 * S, 3, 0, [0, 0, 0], 12);
  else g.tube([0, hip - 0.07 * S, 0], [0, waist, 0], 0.105 * S, 0.15 * S, 0.1 * S, 0.14 * S, 3, 0, [0, 0, 0], 10);
  // torso + shoulders + neck
  g.tube([0, waist - 0.01, 0], [0, sh - 0.02, lean], 0.1 * S, 0.135 * S, 0.11 * S, (male ? 0.17 : 0.155) * S, 2, 0, [0, 0, 0], 10, false);
  g.ell(0, sh - 0.035, lean, shW * 0.96, 0.052 * S, 0.105 * S, 2, 0, [0, 0, 0], 10, 5);
  g.tube([0, sh - 0.02, lean], [0, sh + 0.06 * HS, lean + 0.005], 0.038 * HS, 0.04 * HS, 0.036 * HS, 0.038 * HS, 0, 0, [0, 0, 0], 7, false);
  // head, eyes
  const hz = lean * 1.6 + 0.005;
  g.ell(0, hc, hz, hr * 0.97, hr * 1.1, hr, 0, 0, [0, 0, 0], 14, 10);
  g.ell(0, hc - hr * 0.5, hz + hr * 0.16, hr * 0.64, hr * 0.56, hr * 0.74, 0, 0, [0, 0, 0], 10, 6);     // softer, narrower chin
  for (const sx of [-1, 1]) {
    const ex = sx * 0.038 * HS, ey = hc - 0.012 * HS, ez = hz + hr * 0.9;
    g.ell(ex, ey, ez, 0.0135 * HS, 0.021 * HS, 0.011 * HS, 7, 0, [0, 0, 0], 8, 5);                     // eyes
    g.ell(ex + sx * 0.003 * HS, ey + 0.007 * HS, ez + 0.008 * HS, 0.0045 * HS, 0.0055 * HS, 0.004 * HS, 6, 0, [0, 0, 0], 5, 3);   // catchlight
    g.ell(ex + sx * 0.002, hc + 0.024 * HS, hz + hr * 0.88, 0.016 * HS, 0.0035 * HS, 0.006 * HS, 1, 0, [0, 0, 0], 6, 3);     // brows
  }
  g.ell(0, hc - 0.062 * HS, hz + hr * 0.86, 0.01 * HS, 0.0028 * HS, 0.005 * HS, 7, 0, [0, 0, 0], 6, 3);     // mouth
  // hair
  const H1 = kind === 'kid' ? 9 : 1;
  if (kind === 'kid') {   // yellow school cap with a brim
    g.ell(0, hc + 0.025, hz - 0.004, hr * 1.12, hr * 1.12, hr * 1.12, 9, 0, [0, 0, 0], 12, 6, 0.48);
    g.ell(0, hc + 0.035, hz + hr * 0.95, hr * 0.9, 0.012, hr * 0.62, 9, 0, [0, 0, 0], 10, 3);
    g.ell(0, hc - 0.02, hz - 0.035, hr * 1.04, hr * 0.92, hr * 0.86, 1, 0, [0, 0, 0], 10, 6);
  } else {
    g.ell(0, hc + 0.016, hz - 0.006, hr * 1.1, hr * 1.18, hr * 1.12, H1, 0, [0, 0, 0], 12, 7, 0.4);    // crown + bangs line
    const backLen = male || kind === 'schoolboy' ? 0.92 : 1.05;
    g.ell(0, hc - 0.012, hz - 0.058, hr * 1.07, hr * backLen, hr * 0.9, 1, 0, [0, 0, 0], 12, 7);
    if (kind === 'woman' || kind === 'schoolgirl' || kind === 'miko') g.tube([0, hc - 0.01, hz - 0.05], [0, hc - (kind === 'miko' ? 0.5 : 0.36), hz - 0.07], 0.055, hr * 1.02, 0.035, hr * 1.15, 1, 0, [0, 0, 0], 8);
    if (kind === 'woman2' || kind === 'clerk' && false) g.ell(0, hc - 0.045, hz - 0.055, hr * 1.13, hr * 0.78, hr * 0.86, 1, 0, [0, 0, 0], 12, 6);   // bob
    if (kind === 'elder') g.ell(0, hc + 0.06, hz - 0.08, 0.055, 0.05, 0.05, 1, 0, [0, 0, 0], 8, 5);       // bun
    if (kind === 'miko') g.ell(0, hc - 0.02, hz - 0.11, 0.05, 0.03, 0.03, 6, 0, [0, 0, 0], 8, 4);          // white tie
  }
  // arms + hands
  const armR = hakama ? [0.075, 0.08, 0.09, 0.1] : [0.048 * S, 0.05 * S, 0.037 * S, 0.039 * S];
  for (const [sx, part] of [[1, 3], [-1, 4]]) {
    const top = [sx * (shW - 0.02), sh - 0.04, lean], bot = [sx * (shW + 0.03 * S), hip - 0.02 * S, lean + 0.02], pv = top;
    g.tube(top, bot, armR[0], armR[1], armR[2], armR[3], 2, part, pv, 7);
    g.ell(bot[0] + sx * 0.003, bot[1] - 0.04 * S, bot[2] + 0.01, 0.034 * S, 0.045 * S, 0.03 * S, 0, part, pv, 6, 4);
  }
  // accessories
  if (kind === 'man' || kind === 'schoolboy') g.ell(0, sh - 0.045, lean + 0.098 * S, 0.055 * S, 0.035 * S, 0.02, 6, 0, [0, 0, 0], 8, 4);    // shirt collar
  if (kind === 'schoolgirl') { g.ell(0, sh - 0.05, -0.095, 0.17, 0.085, 0.03, 5, 0, [0, 0, 0], 10, 5); g.ell(0, sh - 0.085, 0.1, 0.035, 0.05, 0.02, 8, 0, [0, 0, 0], 8, 4); }
  if (kind === 'kid') g.tube([0, sh - 0.02, -0.15 * S], [0, hip + 0.04, -0.15 * S], 0.06 * S, 0.11 * S, 0.06 * S, 0.11 * S, 5, 0, [0, 0, 0], 6);   // randoseru
  if (kind === 'woman' || kind === 'woman2') g.ell(-(shW + 0.02), hip + 0.06, 0.02, 0.035, 0.085, 0.1, 5, 0, [0, 0, 0], 8, 5);        // shoulder bag
  if (kind === 'clerk') { g.tube([0, sh - 0.12, 0.13], [0, hip - 0.25, 0.16], 0.012, 0.13, 0.012, 0.16, 5, 0, [0, 0, 0], 6); g.tube([-hr * 1.02, hc + 0.05, hz], [hr * 1.02, hc + 0.05, hz], 0.03, 0.115, 0.03, 0.115, 6, 0, [0, 0, 0], 10, false); }
  return g.build();
}
// ---- material: MeshStandardMaterial + limb animation + per-instance clothes
const PERSON_VS_HEAD = `
attribute vec2 aSP; attribute vec3 aPivot; attribute vec4 iAnim; attribute vec3 iColA; attribute vec3 iColB;
varying vec3 vPCol;
vec3 pUnpack(float v) { v = floor(v + 0.5); return pow(vec3(floor(v / 65536.0), mod(floor(v / 256.0), 256.0), mod(v, 256.0)) / 255.0, vec3(2.2)); }
vec3 pRotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
vec3 pRotZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z); }
// returns (rotation about x, rotation about z) for this vertex's limb
vec2 pLimb() {
  float part = aSP.y, ph = iAnim.x, amp = iAnim.y, mode = iAnim.z, t = iAnim.w;
  if (part < 0.5) return vec2(0.0);
  float s = sin(ph), leg = part < 2.5 ? 1.0 : 0.0, side = (part == 1.0 || part == 3.0) ? 1.0 : -1.0;
  vec2 r = vec2(0.0);
  if (leg > 0.5) r.x = s * side * 0.62 * amp; else r.x = -s * side * 0.48 * amp;
  if (mode > 0.5 && mode < 1.5 && part > 3.5) r = vec2(-0.25 + sin(t * 9.0) * 0.12, -2.45 + sin(t * 11.0) * 0.28);          // wave (right arm)
  else if (mode > 1.5 && mode < 2.5 && leg < 0.5) r = vec2(-2.5 + sin(t * 6.0 + side) * 0.2, side * 0.25);                 // cheers, both arms up
  else if (mode > 2.5 && mode < 3.5 && leg < 0.5) r = vec2(-0.85, side * 0.15 + sin(t * 3.0) * 0.28);                       // sweeping
  else if (mode > 3.5 && mode < 4.5 && leg > 0.5) r = vec2(-1.52, side * 0.12);                                              // sitting on the ground, legs out
  else if (mode > 3.5 && mode < 4.5) r = vec2(-0.55 + side * 0.08, side * 0.12);
  else if (mode > 4.5 && mode < 5.5) r = leg > 0.5 ? vec2(-1.05 + sin(ph + side * 1.5708) * 0.42, side * 0.05) : vec2(-1.0, side * 0.18);   // pedalling
  else if (mode > 5.5 && mode < 6.5 && part > 3.5) r = vec2(-1.35, -0.35);                                                    // phone in hand
  else if (mode > 6.5 && mode < 7.5) r = leg > 0.5 ? vec2(-1.45, side * 0.06) : vec2(-0.45, side * 0.1);                      // sitting on a bench
  return r;
}
`;
function makePersonMaterial(depth) {
  const m = depth ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }) : new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = PERSON_VS_HEAD + sh.vertexShader;
    if (!depth) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      { vec2 lr = pLimb(); objectNormal = pRotZ(pRotX(objectNormal, lr.x), lr.y); }`);
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec2 lr = pLimb(); if (aSP.y > 0.5) transformed = aPivot + pRotZ(pRotX(transformed - aPivot, lr.x), lr.y);
        transformed.y += abs(sin(iAnim.x)) * 0.03 * iAnim.y * step(iAnim.z, 0.5); }`);
    if (!depth) {
      sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
        { float sl = aSP.x;
          vPCol = sl < 0.5 ? pUnpack(iColA.x) : sl < 1.5 ? pUnpack(iColA.y) : sl < 2.5 ? pUnpack(iColA.z) : sl < 3.5 ? pUnpack(iColB.x) : sl < 4.5 ? pUnpack(iColB.y) : sl < 5.5 ? pUnpack(iColB.z)
            : sl < 6.5 ? vec3(0.86) : sl < 7.5 ? vec3(0.025, 0.02, 0.025) : sl < 8.5 ? vec3(0.62, 0.05, 0.06) : vec3(0.95, 0.72, 0.08); }`);
      sh.fragmentShader = 'varying vec3 vPCol;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vPCol;');
    }
  };
  m.customProgramCacheKey = () => depth ? 'person-depth' : 'person';
  return m;
}
const packRGB = hex => hex & 0xffffff;
// ---- routes: polylines with sampled ground heights; walkers keep an offset to the left of their direction
function route(key, pts, hw, o = {}) {
  const seg = [], R = { key, pts, hw, loop: !!o.loop, len: 0, seg, ys: [], step: 0.5, yOff: o.yOff || 0 };
  const P = o.loop ? pts.concat([pts[0]]) : pts;
  for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push({ a, b, l, s0: R.len, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l }); R.len += l; }
  let yPrev = 999;
  for (let s = 0; s <= R.len + R.step; s += R.step) { const p = routeAt(R, s); const y = groundAt(p.x, p.z, yPrev === 999 ? 999 : yPrev + 0.6); R.ys.push(y); yPrev = y; }
  ROUTES[key] = R; return R;
}
const _rtp = { x: 0, z: 0, dx: 0, dz: 1 };
function routeAt(R, s) {
  if (R.loop) s = ((s % R.len) + R.len) % R.len; else s = clamp(s, 0, R.len);
  let lo = 0, hi = R.seg.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (R.seg[m].s0 <= s) lo = m; else hi = m - 1; }
  const g = R.seg[lo], u = s - g.s0;
  _rtp.x = g.a[0] + g.dx * u; _rtp.z = g.a[1] + g.dz * u; _rtp.dx = g.dx; _rtp.dz = g.dz;
  return _rtp;
}
function routeY(R, s) { if (R.loop) s = ((s % R.len) + R.len) % R.len; const f = clamp(s, 0, R.len) / R.step, i = Math.min(R.ys.length - 2, Math.floor(f)); return lerp(R.ys[i], R.ys[i + 1], f - i) + R.yOff; }
// ---- wardrobe
const SKIN = [0xf3d6c2, 0xeccab2, 0xe5bb9f, 0xf6dcc9, 0xdcb093, 0xf0cfb8];
const HAIR = [0x1c1a1e, 0x241d1b, 0x2f241e, 0x3b2a22, 0x4f3627, 0x6b4a32];
const HAIR_OLD = [0xbab7b4, 0xd6d3cf, 0x8f8c8a, 0xa9a39c];
const WEAR = {
  man: { top: [0x2b3346, 0x3c3f45, 0xc9b48e, 0x9fb7d6, 0xe9e7e1, 0x5b6e4f, 0x7d8a99, 0x4a5a73], bot: [0x232a3a, 0x55585e, 0xa38f6c, 0x3e5878, 0x1f2023, 0x6b6e75], shoe: [0x2a2420, 0x1c1c1e, 0x6b4a32, 0xe8e6e0], acc: [0x2a2420] },
  woman: { top: [0xf2c4cf, 0xf1e8d6, 0xbcd4ea, 0xb9c9a8, 0xd2bc94, 0xc9bde0, 0xf4f2ee, 0xe8b9a6], bot: [0x2d3550, 0xd8c7a6, 0xeeeae0, 0x8e9096, 0x7c7a5a, 0xe7b6c3, 0x9db5c9], shoe: [0x2a2420, 0xe9e2d6, 0x8a5a3a, 0x1c1c1e], acc: [0x8a5a3a, 0x2a2420, 0xd8c3a5, 0xc94f5c, 0x34507a] },
  woman2: { top: [0xf4f2ee, 0xd9e6d2, 0xf6dfc6, 0xc8d8ea, 0xe3c8dc, 0x8fa6be, 0xd5c3a5], bot: [0x3e5878, 0x2d3550, 0xd8c7a6, 0x55585e, 0xece6da], shoe: [0xe8e6e0, 0x2a2420, 0x6b4a32], acc: [0x2a2420, 0xb8865c, 0x7c2f3a] },
  schoolgirl: { top: [0xf6f6f2], bot: [0x24294a, 0x2b2f3d], shoe: [0x3a2a22, 0x2a201c], acc: [0x23284a] },
  schoolboy: { top: [0x1d1f26, 0x22252e], bot: [0x1b1d23], shoe: [0x2a2420, 0xe8e6e0], acc: [0x1d1f26] },
  kid: { top: [0xf4a35c, 0x7cc3e8, 0xf6d55c, 0xe56b7c, 0x8fd19e, 0xffffff, 0xb59ce0], bot: [0x2a3550, 0x4a5568, 0xd94f5c, 0x3e5878], shoe: [0xe8e6e0, 0x4f86c6, 0xd94f5c], acc: [0xc23a3a, 0x232323, 0x8a5a3a, 0xd57aa0] },
  elder: { top: [0x8a6f5b, 0x7c8a6e, 0x9a8fb0, 0xb8a58a, 0x6f7f8f, 0xa47f6a], bot: [0x6b6d72, 0x5d4a3c, 0x4a4f5a, 0x8a8578], shoe: [0x3a302a, 0x55504a], acc: [0x6b4a32] },
  miko: { top: [0xf7f6f2], bot: [0xc4302b], shoe: [0xf4f2ee], acc: [0xf7f6f2] },
  clerk: { top: [0xf4f2ee, 0xe9e7e1, 0x55657a, 0x9fb7d6], bot: [0x232a3a, 0x3b3b3e], shoe: [0x2a2420, 0x1c1c1e], acc: [0x2b3a5c, 0x7a2a22, 0x3d5a3d, 0x2a2420] },
};
const LINES = {
  man: [['こんにちは。', '你好。'], ['いい天気ですね。', '天气真好啊。'], ['桜、満開ですね。', '樱花开满了呢。'], ['散歩ですか？ いいですね。', '在散步吗？真不错。'], ['駅はあっちですよ。', '车站在那边哦。']],
  woman: [['こんにちは～', '你好～'], ['桜がきれいですね。', '樱花真美啊。'], ['川沿い、気持ちいいですよ。', '沿着河边走很舒服哦。'], ['夜桜もおすすめです。', '晚上的夜樱也很推荐。'], ['商店街のお団子、おいしいですよ。', '商店街的团子很好吃哦。']],
  woman2: [['こんにちは！', '你好！'], ['写真、撮りましょうか？', '要我帮你拍张照吗？'], ['今日は暖かいですね。', '今天真暖和呢。'], ['神社の上から富士山が見えますよ。', '从神社上面能看到富士山哦。']],
  schoolgirl: [['こんにちは！', '你好！'], ['部活に遅れちゃう～！', '社团活动要迟到啦～！'], ['団子屋さん、行った？', '去过团子店了吗？'], ['桜、きれいだね！', '樱花好漂亮！']],
  schoolboy: [['ちわっす！', '哟！'], ['電車、もうすぐ来ますよ。', '电车马上就来了。'], ['神社の上から富士山見えますよ。', '神社上面能看到富士山哦。']],
  kid: [['こんにちは！', '你好！'], ['ねこ見た？ あっちにいたよ！', '看到猫了吗？在那边哦！'], ['わーい！', '哇——！'], ['またね！', '再见！']],
  elder: [['おや、こんにちは。', '哎呀，你好啊。'], ['今年の桜は見事だねぇ。', '今年的樱花开得真好啊。'], ['ゆっくりしていきなさい。', '慢慢逛吧。'], ['昔はこの川で泳いだもんだ。', '以前我们常在这条河里游泳呢。']],
  miko: [['ようこそお参りくださいました。', '欢迎前来参拜。'], ['おみくじは本殿の横です。', '御神签在本殿旁边。'], ['良いご縁がありますように。', '愿你结下好缘分。']],
  clerk: [['いらっしゃいませ！', '欢迎光临！'], ['どうぞ見ていってください！', '请随便看看！'], ['桜餅、焼きたてですよ！', '樱饼刚做好哦！'], ['ありがとうございました！', '谢谢惠顾！']],
  hanami: [['乾杯！', '干杯！'], ['一緒にどうですか？', '要一起来吗？'], ['お花見日和ですね！', '真是赏花的好天气！']],
  station: [['次の電車は海の方へ行きますよ。', '下一班车往海边开哦。'], ['この駅、景色がいいんです。', '这个车站风景很好。']],
};
const HOURS = { kid: [7.4, 17.6], schoolgirl: [7, 19.5], schoolboy: [7, 19.5], man: [6, 22.5], woman: [6.5, 22.5], woman2: [7, 22], elder: [6, 18.2], miko: [8, 17], clerk: [9, 20.5] };
function personColors(kind) {
  const W = WEAR[kind];
  return [packRGB(pick(SKIN)), packRGB(kind === 'elder' ? pick(HAIR_OLD) : pick(HAIR)), packRGB(pick(W.top)), packRGB(pick(W.bot)), packRGB(pick(W.shoe)), packRGB(pick(W.acc))];
}
// ---- spawning
function addPerson(kind, o) {
  const p = Object.assign({ kind, x: 0, y: TOWN_Y, z: 0, yaw: 0, s: 0, dir: 1, speed: 1.2, off: 0, ph: rnd(0, TAU), amp: 0, mode: 0, t: 0, hours: HOURS[kind] || [6, 22], vis: true, scale: rnd(0.94, 1.05), wait: 0, talk: 0, lines: LINES[kind] }, o);
  p.cols = o.cols || personColors(kind);
  if (p.route) p.y = routeY(p.route, p.s);
  PEOPLE.push(p);
  (PVARS[kind] = PVARS[kind] || { kind, list: [] }).list.push(p);
  return p;
}
function walkers(R, n, kinds, o = {}) {
  n = Math.round(n * ({ low: 0.5, medium: 0.8, high: 1, ultra: 1.2 }[SETTINGS.quality] || 1));
  for (let i = 0; i < n; i++) {
    const kind = pick(kinds), dir = chance(0.5) ? 1 : -1;
    const sp = (o.speed || [1.05, 1.45]), speed = kind === 'elder' ? rnd(0.65, 0.9) : kind === 'kid' ? rnd(1.25, 1.7) : rnd(sp[0], sp[1]);
    const p = addPerson(kind, { route: R, s: rnd(0, R.len), dir, speed, off: rnd(0.15, 1) * R.hw, amp: 1, hours: o.hours ? o.hours.slice() : (HOURS[kind] || [6, 22]).slice() });
    if (o.pause) p.pauseP = o.pause;
    // a friend or partner walking alongside
    if (o.pairs && chance(o.pairs)) {
      const k2 = kind === 'kid' ? pick(['woman', 'woman2', 'man']) : kind === 'schoolgirl' ? 'schoolgirl' : kind === 'schoolboy' ? 'schoolboy' : kind === 'elder' ? 'elder' : pick(['man', 'woman', 'woman2']);
      const q = addPerson(k2, { route: R, s: p.s - 0.15 * dir, dir, speed: p.speed, off: Math.max(0.1, p.off - 0.62), amp: 1, hours: p.hours.slice(), buddy: p });
      p.buddy = q;
    }
  }
}
function buildPeople() {
  // routes
  const rW = route('riverW', [[67, -230], [67, 79]], 0.95), rE = route('riverE', [[93.2, -230], [93.2, 79]], 0.95);
  const rD = route('dank', [[0, -101], [0, 49]], 1.05);
  const rMW = route('mainW', [[-9.35, -100], [-9.35, 60]], 0.3), rME = route('mainE', [[9.35, -100], [9.35, 60]], 0.3);
  const rS = route('shotengai', [[-180, 20], [60, 20]], 2.2);
  const rShr = route('shrine', [[0, -96], [0, -111], [0, -143], [0, -164]], 1.4);
  const rPl = route('plaza', [[-9, -169], [9, -169], [9, -183], [-9, -183]], 0.6, { loop: true });
  const rC = route('coast', [[-300, 101.6], [300, 101.6]], 0.7);
  const rB = route('beach', [[-140, 113], [140, 113]], 2.5);
  const pk = []; for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; pk.push([-108 + Math.cos(a) * 8.5, 44 + Math.sin(a) * 6]); }
  const rP = route('park', pk, 0.5, { loop: true });
  const rR1 = route('res1', [[-180, -52.5], [-14, -52.5]], 0.25), rR2 = route('res2', [[-180, 57.5], [-14, 57.5]], 0.25), rR3 = route('res3', [[-62.6, -100], [-62.6, 78]], 0.25);
  const rR4 = route('res4', [[14, -52.5], [60, -52.5]], 0.25), rR5 = route('res5', [[127.4, -100], [127.4, 78]], 0.25), rR6 = route('res6', [[100, 57.5], [180, 57.5]], 0.25);
  // walkers
  walkers(rW, 24, ['man', 'woman', 'woman', 'woman2', 'elder', 'schoolgirl', 'kid', 'man'], { pairs: 0.45, pause: 0.18 });
  walkers(rE, 18, ['man', 'woman', 'woman2', 'elder', 'schoolboy', 'woman'], { pairs: 0.35, pause: 0.14 });
  walkers(rD, 18, ['man', 'woman', 'woman2', 'elder', 'schoolgirl', 'schoolboy', 'kid', 'woman'], { pairs: 0.4, pause: 0.12 });
  walkers(rMW, 6, ['man', 'woman2', 'elder', 'schoolboy', 'woman']); walkers(rME, 6, ['man', 'woman', 'schoolgirl', 'man', 'woman2']);
  walkers(rS, 24, ['woman', 'woman2', 'man', 'elder', 'schoolgirl', 'kid', 'woman', 'elder'], { pairs: 0.35, pause: 0.35, speed: [0.9, 1.25] });
  walkers(rShr, 5, ['elder', 'woman', 'man', 'woman2', 'elder'], { speed: [0.8, 1.05] });
  walkers(rPl, 2, ['woman', 'elder'], { speed: [0.7, 0.9] });
  walkers(rC, 6, ['man', 'woman2', 'elder', 'woman'], { pairs: 0.3 });
  walkers(rB, 3, ['woman', 'man', 'kid'], { pairs: 0.5, speed: [0.8, 1.1] });
  walkers(rP, 5, ['kid'], { speed: [1.9, 2.6], hours: [9, 17.5] });
  for (const R of [rR1, rR2, rR3, rR4, rR5, rR6]) walkers(R, 2, ['kid', 'schoolgirl', 'schoolboy', 'elder', 'woman', 'man']);
  // night strollers under the lanterns
  for (const R of [rW, rE, rD]) walkers(R, 5, ['man', 'woman', 'woman2'], { pairs: 0.7, hours: [17.5, 23.6], speed: [0.85, 1.1], pause: 0.25 });
  // window shoppers along the shopping street and the main street
  for (const f of SHOPFRONTS.filter(f => Math.abs(f.z - 20) < 6 || Math.abs(Math.abs(f.x) - 11) < 3).sort(() => rand() - 0.5).slice(0, 12)) {
    const x = f.x + f.nx * 1.1 + rnd(-0.8, 0.8), z = f.z + f.nz * 1.1 + rnd(-0.8, 0.8);
    addPerson(pick(['woman', 'woman2', 'elder', 'man', 'schoolgirl']), { x, z, y: groundAt(x, z, 999), yaw: Math.atan2(-f.nx, -f.nz) + rnd(-0.4, 0.4), idle: true, mode: chance(0.25) ? 6 : 0, hours: [9.5, 19.5] });
  }
  // a jogger or two along the sea
  for (let i = 0; i < 2; i++) { const p = addPerson(pick(['man', 'woman2']), { route: rC, s: rnd(0, rC.len), dir: chance(0.5) ? 1 : -1, speed: rnd(2.6, 3.1), off: 0.5, amp: 1.35, hours: i ? [17, 20] : [5.5, 8.5] }); p.jog = true; }
  // miko sweeping, idle people at the shrine
  for (const [x, z, yaw] of [[-6, -176, 0.6], [7, -184, -2.2]]) addPerson('miko', { x, z, y: groundAt(x, z, 999), yaw, mode: 3, idle: true });
  // shopkeepers in their doorways
  const fronts = SHOPFRONTS.slice().sort(() => rand() - 0.5).slice(0, 14);
  for (const f of fronts) { const p = addPerson('clerk', { x: f.x, z: f.z, y: groundAt(f.x, f.z, 999), yaw: Math.atan2(f.nx, f.nz), idle: true, clerk: true, hours: [9, 20.5] }); p.home = { x: f.x, z: f.z, yaw: p.yaw }; }
  // hanami: friends sitting round each sheet, raising cups now and then
  for (const sh of HANAMI_SHEETS) {
    const n = rint(3, 5);
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + rnd(-0.2, 0.2), rx = sh.w * 0.36, rz = sh.d * 0.36, lx = Math.cos(a) * rx, lz = Math.sin(a) * rz;
      const cs = Math.cos(sh.rot), sn = Math.sin(sh.rot), x = sh.x + lx * cs + lz * sn, z = sh.z - lx * sn + lz * cs;
      const p = addPerson(pick(['man', 'woman', 'woman2', 'elder', 'man']), { x, z, y: TOWN_Y + 0.02, yaw: Math.atan2(sh.x - x, sh.z - z), idle: true, mode: 4, sit: 0.83, hours: [10, 21.8], lines: LINES.hanami });
      p.cheer = rnd(4, 14);
    }
  }
  // people waiting on the platform
  for (let i = 0; i < 7; i++) {
    const x = rnd(17, 58), z = rnd(80.9, 82.2), p = addPerson(pick(['man', 'woman', 'woman2', 'schoolgirl', 'schoolboy', 'elder']), { x, z, y: TOWN_Y + 0.9, yaw: Math.PI * (chance(0.7) ? 0 : 1) + rnd(-0.3, 0.3), idle: true, mode: chance(0.4) ? 6 : 0, hours: [5.5, 23.8], lines: LINES.station });
    p.waiting = true;
  }
  // a couple on benches by the river and in the park
  for (const B of BENCHES.slice().sort(() => rand() - 0.5).slice(0, 7)) {
    const F = frame(B.x, B.y ?? H(B.x, B.z), B.z, B.face), q = F.p(0.35 * (chance(0.5) ? 1 : -1), 0, 0.02), d = F.n(0, 0, 1);
    addPerson(pick(['elder', 'woman', 'man', 'woman2']), { x: q[0], z: q[2], y: (B.y ?? H(B.x, B.z)) - 0.43, yaw: Math.atan2(d[0], d[2]), idle: true, mode: 7, sit: 0, hours: [8, 19.5], bench: B });
  }
  // meshes
  const mat = makePersonMaterial(false), dmat = makePersonMaterial(true);
  for (const kind in PVARS) {
    const V = PVARS[kind], n = V.list.length, geo = personGeo(kind);
    const iAnim = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), iA = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), iB = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    iAnim.setUsage(THREE.DynamicDrawUsage);
    V.list.forEach((p, i) => { iA.setXYZ(i, p.cols[0], p.cols[1], p.cols[2]); iB.setXYZ(i, p.cols[3], p.cols[4], p.cols[5]); p.vi = i; });
    geo.setAttribute('iAnim', iAnim); geo.setAttribute('iColA', iA); geo.setAttribute('iColB', iB);
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.customDepthMaterial = dmat;
    scene.add(mesh); V.mesh = mesh; V.iAnim = iAnim;
  }
  for (const p of PEOPLE) p.inter = { label: '打招呼', act: () => greet(p) };
}
// ---- per frame
const _pmx = new THREE.Matrix4(), _pq = new THREE.Quaternion(), _pe = new THREE.Euler(), _ps = new THREE.Vector3(), _pp = new THREE.Vector3(), _hours = { h: -1 };
function inHours(p, h) { const [a, b] = p.hours; return a <= b ? h >= a && h < b : h >= a || h < b; }
function updatePeople(dt) {
  if (!PEOPLE.length) return;
  const h = TOD.hour, px = PL.pos.x, pz = PL.pos.z, t = U.time.value;
  const trainHere = TRAIN.state === 'dwell';
  for (const p of PEOPLE) {
    const vis = inHours(p, h) && !(p.waiting && p.boarded);
    p.vis = vis;
    if (!vis) continue;
    if (p.talk > 0) p.talk -= dt;
    const dxp = px - p.x, dzp = pz - p.z, dp = Math.hypot(dxp, dzp);
    if (p.route) {
      // pauses (shop windows, sakura) and greetings stop the walk
      if (p.wait > 0) { p.wait -= dt; p.amp += (0 - p.amp) * (1 - Math.exp(-dt * 6)); }
      else {
        if (p.pauseP && !p.buddy?.wait && chance(p.pauseP * dt / 8)) { p.wait = rnd(2.5, 6); if (p.buddy) p.buddy.wait = p.wait; p.lookYaw = rnd(-1.3, 1.3); }
        let sp = p.speed;
        // the player in the way: slow down and step to the side
        const R = p.route, a = routeAt(R, p.s), fx = a.dx * p.dir, fz = a.dz * p.dir;
        const ahead = dxp * fx + dzp * fz, side = dxp * -fz + dzp * fx;
        const reach = p.bike ? 7 : 2.4;
        if (STATE === 'play' && ahead > -0.2 && ahead < reach && Math.abs(side) < (p.bike ? 1.3 : 0.9)) {
          sp *= p.bike ? clamp((ahead - 1.5) / 5, 0, 0.6) : ahead < 0.9 ? 0 : 0.45; p.dodge = (side > 0 ? -1 : 1);
          if (p.bike && (p.bellT || 0) < t) { p.bellT = t + 6; sfx.bikeBell(p.x, p.y + 1, p.z); }
        }
        else if (p.dodge && (ahead < -0.6 || Math.abs(side) > 1.4)) p.dodge = 0;
        p.s += sp * p.dir * dt;
        if (R.loop) p.s = ((p.s % R.len) + R.len) % R.len;
        else if (p.s <= 0 || p.s >= R.len) { p.s = clamp(p.s, 0, R.len); p.dir *= -1; p.wait = rnd(0.8, 3); }
        p.amp += ((sp > 0.05 ? (p.jog ? 1.35 : 1) : 0) - p.amp) * (1 - Math.exp(-dt * 5)); if (p.bike) p.amp = 1;
        p.ph += dt * sp * (p.bike ? 1.9 : p.jog ? 2.6 : p.kind === 'kid' ? 3.9 : 3.2) * (p.kind === 'kid' ? 1.15 : 1);
      }
      const R = p.route, a = routeAt(R, p.s), fx = a.dx * p.dir, fz = a.dz * p.dir;
      const offT = clamp((p.buddy && p.buddy.off ? 0 : 0) + p.off + (p.dodge || 0) * 0.9, -R.hw - 0.4, R.hw + 0.9);
      p.offC = p.offC === undefined ? offT : p.offC + (offT - p.offC) * (1 - Math.exp(-dt * 3));
      // keep left: the offset is measured to the left of the walking direction
      const lx = fz * 1, lz = -fx * 1;
      p.x = a.x + lx * p.offC; p.z = a.z + lz * p.offC; p.y = routeY(R, p.s);
      let yawT = Math.atan2(fx, fz);
      if (p.wait > 0 && p.lookYaw !== undefined) yawT += p.lookYaw;
      if (p.talk > 0) yawT = Math.atan2(dxp, dzp);
      p.yaw += Math.atan2(Math.sin(yawT - p.yaw), Math.cos(yawT - p.yaw)) * (1 - Math.exp(-dt * 7));
      p.mode = p.bike ? 5 : p.talk > 1.2 ? 1 : 0;
    } else {
      // idle people: look at the player when close, wave or cheer now and then
      let yawT = p.home ? p.home.yaw : p.yaw0 ?? (p.yaw0 = p.yaw);
      if (p.talk > 0 || (p.clerk && dp < 4.5)) yawT = Math.atan2(dxp, dzp);
      p.yaw += Math.atan2(Math.sin(yawT - p.yaw), Math.cos(yawT - p.yaw)) * (1 - Math.exp(-dt * 4));
      p.amp = 0; p.ph += dt * 1.2;
      const base = p.mode0 ?? (p.mode0 = p.mode);
      if (p.cheer !== undefined) { p.cheer -= dt; if (p.cheer < 0) { p.mode = 2; if (p.cheer < -1.6) { p.cheer = rnd(6, 16); p.mode = base; } } }
      else if (p.talk > 1.2 && base !== 4 && base !== 7) p.mode = 1;
      else p.mode = base;
      // shopkeepers call out once in a while when you pass by
      if (p.clerk && STATE === 'play' && dp < 4 && (p.callT || 0) < t) { p.callT = t + 45; p.talk = 2.4; say(p, LINES.clerk[chance(0.6) ? 0 : rint(1, 2)]); sfx.hello(p.x, p.y + 1.5, p.z, 'clerk'); }
      if (p.waiting && trainHere && !p.boarded && chance(dt * 0.6)) { p.boarded = true; p.backAt = t + rnd(40, 140); }
      if (p.waiting && p.boarded && TRAIN.state !== 'dwell' && t > p.backAt) p.boarded = false;
    }
  }
  // write instances
  for (const kind in PVARS) {
    const V = PVARS[kind], m = V.mesh, an = V.iAnim.array;
    for (const p of V.list) {
      const i = p.vi;
      if (!p.vis || Math.abs(p.x - camera.position.x) + Math.abs(p.z - camera.position.z) > 260) { _pmx.makeScale(0, 0, 0); m.setMatrixAt(i, _pmx); continue; }
      _pe.set(0, p.yaw, 0); _pq.setFromEuler(_pe); _ps.setScalar(p.scale); _pp.set(p.x, p.y + 0.005 - (p.sit || 0) * (p.kind === 'kid' ? 0.74 : 1), p.z);
      _pmx.compose(_pp, _pq, _ps); m.setMatrixAt(i, _pmx);
      an[i * 4] = p.ph; an[i * 4 + 1] = p.amp; an[i * 4 + 2] = p.mode; an[i * 4 + 3] = t + i * 0.37;
    }
    m.instanceMatrix.needsUpdate = true; V.iAnim.needsUpdate = true;
  }
}
// people are solid: the player slides around them
function pushFromPeople(x, z, y) {
  for (const p of PEOPLE) {
    if (!p.vis || Math.abs(p.y - y) > 1.5) continue;
    const dx = x - p.x, dz = z - p.z, d2 = dx * dx + dz * dz, r = p.sit ? 0.45 : 0.62;
    if (d2 < r * r && d2 > 1e-6) { const d = Math.sqrt(d2), k = (r - d) / d; x += dx * k; z += dz * k; }
  }
  return [x, z];
}
// nearest person in front of the camera, for the interact prompt
function nearestPerson(fw) {
  let best = null, bs = 1e9;
  for (const p of PEOPLE) {
    if (!p.vis || p.bike) continue;
    const dx = p.x - camera.position.x, dz = p.z - camera.position.z, dy = (p.y + 1.3 - (p.sit || 0)) - camera.position.y, d = Math.hypot(dx, dy, dz);
    if (d > 2.6) continue;
    const facing = (dx * fw.x + dy * fw.y + dz * fw.z) / (d + 1e-4);
    if (facing < 0.55) continue;
    const sc = d - facing * 0.8;
    if (sc < bs) { bs = sc; best = p; }
  }
  return best ? { p: best, score: bs } : null;
}
function greet(p) {
  p.talk = 3.2; if (p.route) p.wait = Math.max(p.wait, 3.4);
  const L = p.lines || LINES[p.kind] || LINES.man;
  say(p, pick(L));
  sfx.hello(p.x, p.y + 1.5, p.z, p.kind);
  SAVE.greets = (SAVE.greets || 0) + 1;
  if (SAVE.greets === 1) toast('小镇的人都很友善。走近一个人就可以打招呼。', 3200);
}
// speech bubbles that follow the speaker's head
const BUBBLES = [];
function say(p, line) {
  const el = document.createElement('div'); el.className = 'bubble';
  const a = document.createElement('div'); a.className = 'jp'; a.textContent = line[0];
  const b = document.createElement('div'); b.className = 'cn'; b.textContent = line[1];
  el.append(a, b); $('bubbles').appendChild(el);
  BUBBLES.push({ el, p, t: 3.4 });
  while (BUBBLES.length > 4) { const o = BUBBLES.shift(); o.el.remove(); }
}
const _bv = new THREE.Vector3();
function updateBubbles(dt) {
  for (let i = BUBBLES.length - 1; i >= 0; i--) {
    const B = BUBBLES[i]; B.t -= dt;
    if (B.t <= 0 || STATE === 'title') { B.el.remove(); BUBBLES.splice(i, 1); continue; }
    const p = B.p; _bv.set(p.x, p.y + (p.kind === 'kid' ? 1.45 : 1.95) - (p.sit || 0), p.z).project(camera);
    const on = _bv.z < 1 && Math.abs(_bv.x) < 1.1 && Math.abs(_bv.y) < 1.1;
    B.el.style.opacity = on ? Math.min(1, B.t * 2.5) : 0;
    B.el.style.transform = `translate(${((_bv.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((-_bv.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px) translate(-50%, -100%)`;
  }
}
