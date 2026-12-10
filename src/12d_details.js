
// ============================================================ little things that make it a town
// koinobori strung across the river, nobori banners at the shops, kites circling over the coast,
// gulls by the sea, sparrows that scatter when you come close, bicycles parked by the station.
const KOI = { mesh: null, list: [] }, NOBORI = { mesh: null }, FLYERS = { mesh: null, list: [] }, SPARROWS = { mesh: null, list: [], spots: [] };
const DETAIL_U = { uTime: { value: 0 }, uWind: { value: 0.5 } };
// ---- carp streamers
function koiGeo(len) {
  const P = [], N = [], C = [], T = [], F = [], I = [], seg = 10, rs = 10, R = len * 0.16;
  const push = (p, n, c, t, f) => { P.push(...p); N.push(...n); C.push(...c); T.push(t); F.push(f); return P.length / 3 - 1; };
  const rad = t => R * (t < 0.08 ? 0.86 + t * 1.75 : 1 - 0.62 * Math.pow((t - 0.08) / 0.92, 1.3));
  // body: a tube from the mouth (t = 0, z = 0) to the tail (t = 1, z = -len), both sides drawn (it is hollow)
  const ring = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, r = rad(t), row = [];
    for (let j = 0; j <= rs; j++) {
      const a = j / rs * TAU, nx = Math.cos(a), ny = Math.sin(a);
      const belly = ny < -0.35 ? 1 : 0, scale = 0.5 + 0.5 * Math.abs(Math.sin(a * 3 + t * 22));
      const c = belly ? [0.95, 0.94, 0.9] : [1, 1, 1].map(v => v * (0.86 + 0.14 * scale));
      row.push(push([nx * r, ny * r, -t * len], [nx, ny, 0], c, t, belly ? 0.85 : 0));
    }
    ring.push(row);
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rs; j++) { const a = ring[i][j], b = ring[i][j + 1], c = ring[i + 1][j + 1], d = ring[i + 1][j]; I.push(a, d, c, a, c, b); }
  // inside (slightly darker), so the open mouth reads
  const base = P.length / 3;
  for (let i = 0; i <= seg; i++) for (let j = 0; j <= rs; j++) { const k = ring[i][j]; push([P[k * 3] * 0.98, P[k * 3 + 1] * 0.98, P[k * 3 + 2]], [-N[k * 3], -N[k * 3 + 1], 0], [0.55, 0.55, 0.55], i / seg, 0); }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rs; j++) { const a = base + i * (rs + 1) + j, b = a + 1, d = a + rs + 1, c = d + 1; I.push(a, b, c, a, c, d); }
  // tail fins (double sided)
  const tz = -len, tr = rad(1);
  for (const s of [1, -1]) {
    const a = push([0, tr * 0.4 * s, tz], [1, 0, 0], [1, 1, 1], 1, 0), b = push([0, tr * 2.6 * s, tz - len * 0.16], [1, 0, 0], [1, 1, 1], 1.1, 0), c = push([0, tr * 0.2 * s, tz - len * 0.1], [1, 0, 0], [1, 1, 1], 1.1, 0);
    I.push(a, b, c, a, c, b);
  }
  // eyes: white disc + black pupil on each side, near the mouth
  for (const s of [1, -1]) {
    const cx = s * rad(0.1) * 1.01, cz = -0.1 * len, er = R * 0.42;
    const c0 = push([cx, R * 0.25, cz], [s, 0, 0], [1, 1, 1], 0.1, 1), c1 = push([cx * 1.004, R * 0.25, cz], [s, 0, 0], [0.02, 0.02, 0.03], 0.1, 1);
    const w0 = P.length / 3;
    for (let k = 0; k <= 12; k++) { const a = k / 12 * TAU; push([cx, R * 0.25 + Math.sin(a) * er, cz + Math.cos(a) * er], [s, 0, 0], [1, 1, 1], 0.1, 1); }
    const p0 = P.length / 3;
    for (let k = 0; k <= 12; k++) { const a = k / 12 * TAU; push([cx * 1.004, R * 0.25 + Math.sin(a) * er * 0.5, cz + Math.cos(a) * er * 0.5], [s, 0, 0], [0.02, 0.02, 0.03], 0.1, 1); }
    for (let k = 0; k < 12; k++) { if (s > 0) { I.push(c0, w0 + k + 1, w0 + k, c1, p0 + k + 1, p0 + k); } else { I.push(c0, w0 + k, w0 + k + 1, c1, p0 + k, p0 + k + 1); } }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(T, 1)); g.setAttribute('aFix', new THREE.Float32BufferAttribute(F, 1));
  g.setIndex(I); g.computeBoundingSphere(); return g;
}
function koiMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, DETAIL_U);
    sh.vertexShader = 'attribute float aT; attribute float aFix; attribute float iPh;\nuniform float uTime; uniform float uWind;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { float w = clamp(uWind, 0.0, 1.0), t = aT, L = 2.0;
          float inflate = mix(0.62, 1.0, smoothstep(0.15, 0.6, w));
          transformed.xy *= mix(1.0, inflate, step(0.02, t));
          transformed.x += sin(uTime * 3.4 + t * 4.2 + iPh) * 0.3 * t * (0.35 + w);
          transformed.y += sin(uTime * 2.2 + t * 3.1 + iPh * 1.7) * 0.1 * t - (1.0 - smoothstep(0.1, 0.7, w)) * 1.3 * t * t; }`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb = mix(instanceColor.rgb * color.rgb, color.rgb, aFix);
        #endif`);
  };
  m.customProgramCacheKey = () => 'koi';
  return m;
}
function buildKoinobori() {
  const lines = [-150, -30, 44], cols = [0x1d1d22, 0xd8342c, 0x2b5fc9, 0x2f9a58, 0xf08a24, 0xe46aa2, 0x7a4fbf, 0x1d1d22, 0xd8342c];
  const gp = G('metal', RIVER_X, 0), list = [];
  for (const z of lines) {
    const x0 = RIVER_X - 10.15, x1 = RIVER_X + 10.15, top = TOWN_Y + 9.2;
    for (const x of [x0, x1]) { gp.cyl(x, TOWN_Y + 0.18, z, 0.09, 0.07, top - TOWN_Y + 0.4, 8, lin(0x8b8f94)); circColl(x, z, 0.14); }
    const pts = []; for (let i = 0; i <= 16; i++) { const u = i / 16; pts.push([lerp(x0, x1, u), top - Math.sin(u * Math.PI) * 1.4, z]); }
    gp.tube(pts, 0.018, 0.018, 4, lin(0x3a3a3a));
    const n = 9;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n, x = lerp(x0, x1, u), y = top - Math.sin(u * Math.PI) * 1.4 - 0.35, size = i % 3 === 0 ? 2.5 : rnd(1.7, 2.1);
      list.push({ x, y, z, size, col: cols[(i + lines.indexOf(z) * 2) % cols.length], ph: rnd(0, TAU), yawJ: rnd(-0.25, 0.25) });
      gp.tube([[x, y + 0.35, z], [x, y + 0.08, z]], 0.008, 0.008, 3, lin(0x333333));
    }
  }
  const geo = koiGeo(2), n = list.length;
  const iPh = new THREE.InstancedBufferAttribute(new Float32Array(list.map(k => k.ph)), 1); geo.setAttribute('iPh', iPh);
  const mesh = new THREE.InstancedMesh(geo, koiMaterial(), n);
  list.forEach((k, i) => mesh.setColorAt(i, new THREE.Color(k.col)));
  mesh.castShadow = true; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh); KOI.mesh = mesh; KOI.list = list;
}
const _km = new THREE.Matrix4(), _kq = new THREE.Quaternion(), _ke = new THREE.Euler(), _ks = new THREE.Vector3(), _kp = new THREE.Vector3();
function updateKoinobori(dt) {
  if (!KOI.mesh) return;
  const w = U.wind.value, yaw = Math.atan2(-w.x, -w.y);   // tails stream downwind
  KOI.yaw = KOI.yaw === undefined ? yaw : KOI.yaw + Math.atan2(Math.sin(yaw - KOI.yaw), Math.cos(yaw - KOI.yaw)) * (1 - Math.exp(-dt * 0.8));
  KOI.list.forEach((k, i) => { _ke.set(0, KOI.yaw + k.yawJ + Math.sin(U.time.value * 0.7 + k.ph) * 0.08, 0); _kq.setFromEuler(_ke); _ks.setScalar(k.size / 2); _kp.set(k.x, k.y, k.z); _km.compose(_kp, _kq, _ks); KOI.mesh.setMatrixAt(i, _km); });
  KOI.mesh.instanceMatrix.needsUpdate = true;
}
// ---- nobori banners
function noboriTexture() {
  const items = [['だんご', '#c8322b', '#fff'], ['甘味処', '#2c3e6b', '#fff'], ['桜まつり', '#f3b7c8', '#7a1d2f'], ['抹茶', '#3c6e3a', '#fff'], ['たい焼き', '#e8a32a', '#3a1c10'], ['桜もち', '#fbe3ea', '#a32a46'], ['営業中', '#c8322b', '#fff'], ['お茶', '#ece0c8', '#2c4a2c']];
  const W = 128, Hh = 512, c = mkCanvas(W * items.length, Hh), g = c.getContext('2d');
  items.forEach(([t, bg, fg], i) => {
    const x = i * W; g.fillStyle = bg; g.fillRect(x, 0, W, Hh);
    g.fillStyle = fg; g.globalAlpha = 0.9; g.fillRect(x + 8, 0, 6, Hh); g.globalAlpha = 1;
    g.font = `900 ${Math.min(96, 400 / t.length)}px ${FONT_SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const step = Math.min(98, 420 / t.length);
    [...t].forEach((ch, k) => g.fillText(ch, x + W / 2 + 4, Hh / 2 + (k - (t.length - 1) / 2) * step));
  });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAXANISO;
  return { tex, n: items.length };
}
function buildNobori() {
  const fronts = SHOPFRONTS.filter(f => Math.abs(f.z - 20) < 6 || Math.abs(Math.abs(f.x) - 11) < 3).sort(() => rand() - 0.5).slice(0, 18);
  if (!fronts.length) return;
  const { tex, n } = noboriTexture(), bw = 0.52, bh = 1.75, gp = G('metal', 0, 20);
  const geo = new THREE.PlaneGeometry(bw, bh, 4, 10); geo.translate(bw / 2, 0, 0);   // the pole edge sits at x = 0
  const list = [];
  for (const f of fronts) {
    const side = chance(0.5) ? 1 : -1, x = f.x + f.nx * 0.5 - f.nz * side * 1.6, z = f.z + f.nz * 0.5 + f.nx * side * 1.6;
    const y = groundAt(x, z, 999);
    const yaw = Math.atan2(f.nx, f.nz) + Math.PI / 2;
    gp.cyl(x, y, z, 0.022, 0.02, 2.65, 6, lin(0xd9d9d9)); gp.tube([[x, y + 2.6, z], [x + Math.cos(yaw) * bw, y + 2.6, z - Math.sin(yaw) * bw]], 0.012, 0.012, 4, lin(0xd9d9d9));
    circColl(x, z, 0.08);
    list.push({ x, y: y + 2.6 - bh / 2, z, yaw, k: rint(0, n - 1), ph: rnd(0, TAU) });
  }
  const iBan = new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(b => [b.k, b.ph])), 2); geo.setAttribute('iBan', iBan);
  const m = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.75 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, DETAIL_U);
    sh.vertexShader = `attribute vec2 iBan; uniform float uTime; uniform float uWind;\n` + sh.vertexShader
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        #ifdef USE_MAP
          vMapUv = vec2((iBan.x + uv.x) / ${n}.0, uv.y);
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { float k = uv.x; transformed.z += sin(uTime * 5.5 + k * 5.0 + uv.y * 2.2 + iBan.y) * 0.07 * k * (0.4 + uWind) + sin(uTime * 2.1 + iBan.y) * 0.05 * k; }`);
  };
  m.customProgramCacheKey = () => 'nobori';
  const mesh = new THREE.InstancedMesh(geo, m, list.length);
  list.forEach((b, i) => { _ke.set(0, b.yaw, 0); _kq.setFromEuler(_ke); _kp.set(b.x, b.y, b.z); _ks.setScalar(1); _km.compose(_kp, _kq, _ks); mesh.setMatrixAt(i, _km); });
  mesh.castShadow = true; mesh.receiveShadow = true;
  scene.add(mesh); NOBORI.mesh = mesh;
}
// ---- birds: one mesh, wings flap in the vertex shader
function birdGeo() {
  // body along +z; wing vertices carry aWing = ±1 (left/right) so they can rotate about the body axis
  const P = [], N = [], C = [], W = [], I = [];
  const v = (p, c, w) => { P.push(...p); N.push(0, 1, 0); C.push(...c); W.push(w); return P.length / 3 - 1; };
  const body = [1, 1, 1], belly = [0.82, 0.82, 0.82];
  // body (a flattened diamond prism)
  const nose = v([0, 0, 0.32], body, 0), tail = v([0, 0.01, -0.42], body, 0), tl = v([-0.09, 0.0, -0.5], body, 0), tr = v([0.09, 0.0, -0.5], body, 0);
  const top = v([0, 0.07, 0.02], body, 0), bot = v([0, -0.06, 0.02], belly, 0), lft = v([-0.08, 0, 0.02], body, 0), rgt = v([0.08, 0, 0.02], body, 0);
  for (const [a, b, c] of [[nose, top, lft], [nose, rgt, top], [nose, lft, bot], [nose, bot, rgt], [tail, lft, top], [tail, top, rgt], [tail, bot, lft], [tail, rgt, bot], [tail, tl, tr], [tail, tr, tl]]) I.push(a, b, c);
  // wings: two quads per side (inner + outer), double sided
  for (const s of [-1, 1]) {
    const r0 = v([s * 0.05, 0.02, 0.12], body, s * 0.2), r1 = v([s * 0.05, 0.02, -0.12], body, s * 0.2), m0 = v([s * 0.45, 0.04, 0.1], body, s * 0.6), m1 = v([s * 0.45, 0.04, -0.14], body, s * 0.6), t0 = v([s * 0.82, 0.06, -0.02], body, s), t1 = v([s * 0.78, 0.06, -0.18], body, s);
    for (const [a, b, c] of [[r0, m0, m1], [r0, m1, r1], [m0, t0, t1], [m0, t1, m1]]) { I.push(a, b, c, a, c, b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aWing', new THREE.Float32BufferAttribute(W, 1));
  g.setIndex(I); g.computeVertexNormals(); return g;
}
function birdMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float aWing; attribute vec2 iFlap;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { float a = iFlap.y * sin(iFlap.x) + 0.18 * (1.0 - iFlap.y); float s = sign(aWing), k = abs(aWing);
        float ang = a * s; float c = cos(ang), sn = sin(ang);
        if (k > 0.0) { vec2 p = vec2(transformed.x, transformed.y); transformed.x = p.x * c - p.y * sn; transformed.y = p.x * sn + p.y * c; transformed.y += a * 0.05 * k; } }`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb = instanceColor.rgb * color.rgb;
        #endif`);
  };
  m.customProgramCacheKey = () => 'bird';
  return m;
}
function buildBirds() {
  // kites (tonbi) soaring high, gulls over the beach, sparrows on the ground in little flocks
  for (let i = 0; i < 4; i++) FLYERS.list.push({ kind: 'kite', cx: rnd(-200, 200), cz: rnd(-40, 160), r: rnd(35, 70), h: rnd(55, 95), a: rnd(0, TAU), w: rnd(0.12, 0.2) * (chance(0.5) ? 1 : -1), flap: 0, ph: 0, scale: 2.1, col: 0x5a4636, callT: rnd(10, 40) });
  for (let i = 0; i < 5; i++) FLYERS.list.push({ kind: 'gull', cx: rnd(-250, 250), cz: rnd(115, 175), r: rnd(15, 40), h: rnd(10, 28), a: rnd(0, TAU), w: rnd(0.3, 0.5) * (chance(0.5) ? 1 : -1), flap: 0, ph: 0, scale: 1.25, col: 0xf4f4f2, callT: rnd(8, 30) });
  SPARROWS.spots = [[-108, 40], [0, -176], [67, -60], [93, 10], [25, 62], [-60, 20.5], [0, 40.5], [-140, 101.6]];
  for (const [x, z] of SPARROWS.spots) for (let i = 0; i < 6; i++) SPARROWS.list.push({ hx: x, hz: z, x: x + rnd(-1.5, 1.5), z: z + rnd(-1.5, 1.5), y: 0, vy: 0, yaw: rnd(0, TAU), hopT: rnd(0, 1.5), state: 'ground', t: 0, ph: rnd(0, TAU), vx: 0, vz: 0, scale: 0.17, col: pick([0x7a5a3c, 0x6e5238, 0x86664a]) });
  const all = FLYERS.list.concat(SPARROWS.list), geo = birdGeo();
  geo.setAttribute('iFlap', new THREE.InstancedBufferAttribute(new Float32Array(all.length * 2), 2).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.InstancedMesh(geo, birdMaterial(), all.length);
  all.forEach((b, i) => { mesh.setColorAt(i, new THREE.Color(b.col)); b.i = i; });
  mesh.castShadow = true; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh); FLYERS.mesh = mesh; FLYERS.all = all;
}
function updateBirds(dt) {
  if (!FLYERS.mesh) return;
  const m = FLYERS.mesh, fl = m.geometry.attributes.iFlap, t = U.time.value, px = PL.pos.x, pz = PL.pos.z;
  for (const b of FLYERS.list) {
    b.a += b.w * dt * (b.kind === 'gull' ? 1 : 0.6); b.cx += Math.sin(t * 0.01 + b.r) * dt * 0.8;
    const x = b.cx + Math.cos(b.a) * b.r, z = b.cz + Math.sin(b.a) * b.r, y = TOWN_Y + b.h + Math.sin(t * 0.3 + b.r) * 3;
    b.flapT = (b.flapT || 0) - dt;
    if (b.flapT < 0) { b.flapT = b.kind === 'gull' ? rnd(1, 4) : rnd(4, 12); b.flapping = b.kind === 'gull' ? rnd(0.8, 2) : rnd(0.6, 1.4); }
    if (b.flapping > 0) b.flapping -= dt;
    b.ph += dt * (b.kind === 'gull' ? 9 : 6); const amp = b.flapping > 0 ? 0.75 : 0;
    const sg = Math.sign(b.w), vx = -Math.sin(b.a) * sg, vz = Math.cos(b.a) * sg;
    _ke.set(0.05, Math.atan2(vx, vz), -sg * 0.25, 'YXZ');
    _kq.setFromEuler(_ke); _ks.setScalar(b.scale); _kp.set(x, y, z); _km.compose(_kp, _kq, _ks); m.setMatrixAt(b.i, _km);
    fl.setXY(b.i, b.ph, amp);
    b.x = x; b.y = y; b.z = z;
    b.callT -= dt;
    if (b.callT < 0) { b.callT = b.kind === 'kite' ? rnd(18, 50) : rnd(10, 30); if (Math.hypot(x - camera.position.x, z - camera.position.z) < 220 && TOD.elev > 0) b.kind === 'kite' ? sfx.tonbi(x, y, z) : sfx.gull(x, y, z); }
  }
  for (const s of SPARROWS.list) {
    const d = Math.hypot(px - s.x, pz - s.z);
    if (s.state === 'ground') {
      if (STATE === 'play' && d < 3.6) { s.state = 'fly'; s.t = 0; const a = Math.atan2(s.x - px, s.z - pz) + rnd(-0.6, 0.6); s.vx = Math.sin(a) * rnd(3.5, 5); s.vz = Math.cos(a) * rnd(3.5, 5); s.vy = rnd(2.5, 4); if (chance(0.3)) sfx.flutter(s.x, s.z); }
      else {
        s.hopT -= dt;
        if (s.hopT < 0) { s.hopT = rnd(0.4, 1.6); s.yaw += rnd(-1.2, 1.2); s.vy = 1.1; const a = s.yaw, k = Math.hypot(s.x - s.hx, s.z - s.hz) > 2 ? -0.4 : 0.18; s.x += Math.sin(a) * k + (s.hx - s.x) * (k < 0 ? 0.25 : 0); s.z += Math.cos(a) * k + (s.hz - s.z) * (k < 0 ? 0.25 : 0); }
        s.y = Math.max(0, s.y + s.vy * dt); s.vy -= 9 * dt;
      }
    } else if (s.state === 'fly') {
      s.t += dt; s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt; s.vy = Math.max(0.5, s.vy - dt * 0.8);
      s.yaw = Math.atan2(s.vx, s.vz); s.ph += dt * 40;
      if (s.t > 3.5) { s.state = 'away'; s.t = rnd(25, 50); }
    } else { s.t -= dt; if (s.t < 0 && d > 18) { s.state = 'ground'; s.x = s.hx + rnd(-1.5, 1.5); s.z = s.hz + rnd(-1.5, 1.5); s.y = 0; } }
    const vis = s.state !== 'away' && TOD.elev > -3 && Math.abs(s.x - camera.position.x) + Math.abs(s.z - camera.position.z) < 120;
    if (!vis) { _km.makeScale(0, 0, 0); m.setMatrixAt(s.i, _km); continue; }
    const g = s.gy === undefined ? (s.gy = groundAt(s.hx, s.hz, 999)) : s.gy;
    _ke.set(s.state === 'fly' ? -0.3 : 0.12, s.yaw, 0, 'YXZ'); _kq.setFromEuler(_ke); _ks.setScalar(s.scale); _kp.set(s.x, g + s.y + 0.04, s.z); _km.compose(_kp, _kq, _ks); m.setMatrixAt(s.i, _km);
    fl.setXY(s.i, s.ph, s.state === 'fly' ? 1.0 : 0);
  }
  m.instanceMatrix.needsUpdate = true; fl.needsUpdate = true;
}
// ---- bicycles parked by the station, the konbini and a few shops
function buildParkedBikes() {
  const spots = [];
  for (let x = 13.5; x < 24; x += 0.62) spots.push([x, 59.4, 0.05 + rnd(-0.06, 0.06)]);
  for (let x = 42.8; x < 47.5; x += 0.62) spots.push([x, 72.2, Math.PI + rnd(-0.08, 0.08)]);
  for (const f of SHOPFRONTS.filter(f => Math.abs(f.z - 20) < 6).sort(() => rand() - 0.5).slice(0, 6)) { const s = chance(0.5) ? 1 : -1; spots.push([f.x - f.nz * s * 2.4 + f.nx * 0.3, f.z + f.nx * s * 2.4 + f.nz * 0.3, Math.atan2(-f.nz, f.nx) + rnd(-0.2, 0.2)]); }
  const mesh = new THREE.InstancedMesh(bikeGeo(), CARMAT ? CARMAT.paint : new THREE.MeshStandardMaterial({ vertexColors: true }), spots.length);
  spots.forEach(([x, z, yaw], i) => { _ke.set(0, yaw, 0.12, 'YXZ'); _kq.setFromEuler(_ke); _kp.set(x, groundAt(x, z, 999), z); _ks.setScalar(1); _km.compose(_kp, _kq, _ks); mesh.setMatrixAt(i, _km); });
  mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);
}
function buildDetails() { if (!CARMAT) makeCarMaterials(); buildKoinobori(); buildNobori(); buildBirds(); buildParkedBikes(); }
function updateDetails(dt) { DETAIL_U.uTime.value = U.time.value; DETAIL_U.uWind.value = U.wind.value.z; updateKoinobori(dt); updateBirds(dt); }
