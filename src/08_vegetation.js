// ============================================================ foliage materials (wind, translucency, night light-up)
function windCode(amp, vary) {
  return `vec3 transformed = vec3( position );
{
  float ph = aC.w * 6.2831;
  vec3 c = aC.xyz;
  float sway = sin(uTime * 1.1 + ph + c.x * 0.05) * 0.6 + sin(uTime * 1.9 + ph * 1.3 + c.z * 0.06) * 0.4;
  float gust = uWind.z * (0.55 + 0.45 * sin(uTime * 0.45 + c.x * 0.013 + c.z * 0.021));
  vec3 disp = vec3(uWind.x, 0.0, uWind.y) * (sway * 0.05 + gust * 0.16) * ${amp.toFixed(2)};
  disp.y += sin(uTime * 2.3 + ph * 2.0) * 0.02 * (0.5 + uWind.z) * ${amp.toFixed(2)};
  disp += normal * sin(uTime * 5.0 + ph * 5.0 + position.y * 3.0) * 0.035 * uWind.z * ${amp.toFixed(2)};
  transformed += disp;
  ${vary ? 'vLit = aLit; vH = position.y;' : ''}
}`;
}
function makeFoliageMat(name, tex, { trans = 0.4, amp = 1, glowBase = TOWN_Y } = {}) {
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.82, metalness: 0, vertexColors: true });
  m.alphaToCoverage = Q.msaa > 0;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uTime: U.time, uWind: U.wind, uSunV: U.sunV, uSunC: U.sunC, uLightUp: U.lightUp, uTrans: { value: trans }, uGlowBase: { value: glowBase } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aC; attribute float aLit;\nuniform float uTime; uniform vec4 uWind;\nvarying float vLit; varying float vH;')
      .replace('#include <begin_vertex>', windCode(amp, true));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunV; uniform vec3 uSunC; uniform float uTrans; uniform float uLightUp; uniform float uGlowBase;\nvarying float vLit; varying float vH;')
      .replace('#include <normal_fragment_begin>', NOFLIP)
      .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_MAP
{ vec2 tsz = vec2(textureSize(map, 0)); vec2 ddx = dFdx(vMapUv * tsz), ddy = dFdy(vMapUv * tsz); float lod = max(0.0, 0.5 * log2(max(dot(ddx, ddx), dot(ddy, ddy)))); diffuseColor.a *= 1.0 + lod * 0.3; }
#endif`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uLightUp * vLit * (0.3 + 0.7 * (1.0 - smoothstep(uGlowBase + 1.5, uGlowBase + 7.5, vH)));')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n{ vec3 Vv = normalize(vViewPosition); float tr = pow(clamp(dot(-Vv, uSunV), 0.0, 1.0), 4.0); reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * tr * uTrans; }');
  };
  m.customProgramCacheKey = () => 'fol-' + name;
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  dm.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uTime: U.time, uWind: U.wind });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aC;\nuniform float uTime; uniform vec4 uWind;').replace('#include <begin_vertex>', windCode(amp, false));
  };
  dm.customProgramCacheKey = () => 'fold-' + name;
  m.userData.depth = dm;
  return regMat(name, m);
}

// ============================================================ trees
const FOL = {};
function folGeo(name) { return FOL[name] || (FOL[name] = new CardGeo(name)); }
const BLOSSOM_TINT = [0xffe6ee, 0xffd6e3, 0xfcc6d6, 0xfff2f6, 0xf9bccf].map(h => lin(h));
function branchRec(gb, p0, dir, len, rad, depth, maxD, tips, flat) {
  const segs = 3, pts = [p0]; let p = p0, d = dir;
  for (let s = 0; s < segs; s++) { d = norm3(add3(d, [rnd(-0.22, 0.22), rnd(-0.12, 0.1) - depth * 0.05, rnd(-0.22, 0.22)])); p = add3(p, scl3(d, len / segs)); pts.push(p); }
  gb.tube(pts, rad, rad * 0.6, depth < 1 ? 7 : 5, WHITE, { uv: 0.6 });
  if (depth >= 1) tips.push(pts[2]);
  if (depth < maxD) {
    const n = rint(2, 3);
    for (let k = 0; k < n; k++) {
      const at = pts[k === 0 ? segs : Math.max(1, segs - 1)];
      const ref = Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0], u = norm3(cross3(d, ref)), v = cross3(d, u);
      const a = k / n * TAU + rnd(0, 1.4), tilt = rnd(0.45, 0.85);
      let cd = norm3(add3(scl3(d, Math.cos(tilt)), scl3(add3(scl3(u, Math.cos(a)), scl3(v, Math.sin(a))), Math.sin(tilt))));
      cd = norm3([cd[0], cd[1] * flat + 0.1, cd[2]]);
      branchRec(gb, at, cd, len * rnd(0.55, 0.72), rad * 0.58, depth + 1, maxD, tips, flat);
    }
  } else tips.push(p);
}
function sakuraTree(t) {
  const size = t.size || 1, x = t.x, z = t.z, y = t.y ?? H(x, z), lean = t.lean || 0, lit = t.lit ?? 0.5;
  const gb = G('bark', x, z), tips = [];
  const trunkH = rnd(1.9, 2.6) * size, d0 = norm3(lean ? [lean * 0.42, 1, rnd(-0.1, 0.1)] : [rnd(-0.12, 0.12), 1, rnd(-0.12, 0.12)]);
  const base = [x, y - 0.25, z], mid = add3(base, add3(scl3(d0, trunkH * 0.5), [rnd(-0.15, 0.15), 0, rnd(-0.15, 0.15)])), top = add3(base, scl3(d0, trunkH + 0.25));
  gb.tube([base, mid, top], 0.36 * size, 0.27 * size, 9, WHITE, { uv: 0.6 });
  const nL = rint(3, 5);
  for (let i = 0; i < nL; i++) {
    const az = i / nL * TAU + rnd(-0.35, 0.35);
    let dir = norm3([Math.cos(az), rnd(0.6, 1.05), Math.sin(az)]);
    if (lean) dir = norm3(add3(dir, [lean * 0.55, 0, 0]));
    branchRec(gb, top, dir, rnd(3.0, 4.0) * size, 0.21 * size, 0, 2, tips, 0.62);
  }
  let cc = [0, 0, 0]; for (const p of tips) cc = add3(cc, p); cc = scl3(cc, 1 / tips.length); cc[1] -= 0.6 * size;
  const g = folGeo('blossom');
  for (const p of tips) {
    const n = rint(3, 4);
    for (let k = 0; k < n; k++) {
      const c = add3(p, [rnd(-0.85, 0.85) * size, rnd(-0.45, 0.65) * size, rnd(-0.85, 0.85) * size]);
      const nrm = norm3(add3(norm3(sub3(c, cc)), [rnd(-0.7, 0.7), rnd(-0.4, 0.8), rnd(-0.7, 0.7)]));
      g.card(c, nrm, rnd(1.05, 1.6) * size, rnd(0, TAU), cc, mulc(pick(BLOSSOM_TINT), rnd(0.92, 1.0)), rand(), lit);
    }
  }
  circColl(x, z, 0.38 * size, -50, y + 2.5);
  OCC_TREES.push([cc[0], cc[1] + 0.4, cc[2], 4.2 * size]);
  petalSplat(x + lean * 2, z, 5.5 * size, 0.9);
}
function weepingTree(t) {
  const x = t.x, z = t.z, y = t.y ?? H(x, z), gb = G('bark', x, z), tips = [];
  const top = [x + 0.2, y + 4.2, z - 0.1];
  gb.tube([[x, y - 0.3, z], [x + 0.25, y + 2.2, z + 0.1], top], 0.62, 0.42, 10, WHITE, { uv: 0.6 });
  for (let i = 0; i < 6; i++) { const az = i / 6 * TAU + rnd(-0.3, 0.3); branchRec(gb, top, norm3([Math.cos(az) * 0.8, 1.1, Math.sin(az) * 0.8]), rnd(2.6, 3.4), 0.26, 0, 1, tips, 0.9); }
  const g = folGeo('blossom'), cc = [x, y + 6.5, z], col = lin(0xf8b4c8);
  for (const p of tips) {
    for (let s = 0; s < 3; s++) {
      const out = norm3([p[0] - x + rnd(-0.5, 0.5), 0, p[2] - z + rnd(-0.5, 0.5)]), drop = rnd(4.2, 6.5), push = rnd(0.8, 2.0);
      const st = add3(p, [rnd(-0.5, 0.5), rnd(-0.2, 0.3), rnd(-0.5, 0.5)]);
      const pts = [];
      for (let k = 0; k <= 8; k++) { const tt = k / 8; pts.push(add3(st, [out[0] * push * Math.sqrt(tt), -drop * Math.pow(tt, 1.25), out[2] * push * Math.sqrt(tt)])); }
      gb.tube(pts, 0.025, 0.012, 3, WHITE, { uv: 0.5 });
      for (let k = 1; k <= 8; k++) {
        const c = add3(pts[k], [rnd(-0.12, 0.12), 0, rnd(-0.12, 0.12)]);
        g.card(c, norm3(add3(out, [rnd(-0.4, 0.4), rnd(-0.2, 0.2), rnd(-0.4, 0.4)])), rnd(0.55, 0.8), rnd(-0.3, 0.3), [x, c[1] + 2, z], mulc(col, rnd(0.9, 1.05)), rand(), 1, 1.7, 0.1);
      }
    }
  }
  circColl(x, z, 0.7);
  OCC_TREES.push([x, y + 5, z, 6]);
  petalSplat(x, z, 7, 1);
}
function pineTree(t) {
  const size = t.size || 1, x = t.x, z = t.z, y = t.y ?? H(x, z), gb = G('bark', x, z);
  const lean = [rnd(-0.35, 0.35), 1, rnd(-0.35, 0.35)], Ht = rnd(6.5, 9.5) * size, pts = [];
  for (let i = 0; i <= 5; i++) { const t2 = i / 5; pts.push([x + lean[0] * Ht * t2 * t2 * 0.5 + Math.sin(t2 * 5 + x) * 0.25, y - 0.3 + Ht * t2, z + lean[2] * Ht * t2 * t2 * 0.5 + Math.cos(t2 * 4 + z) * 0.25]); }
  gb.tube(pts, 0.3 * size, 0.1 * size, 8, lin(0x9a8070), { uv: 0.6 });
  const g = folGeo('pine'), nb = rint(5, 7);
  for (let b = 0; b < nb; b++) {
    const p0 = pts[rint(2, 4)], az = rnd(0, TAU), L = rnd(1.5, 3.2) * size;
    const end = add3(p0, [Math.cos(az) * L, rnd(-0.4, 0.6), Math.sin(az) * L]);
    gb.tube([p0, add3(scl3(add3(p0, end), 0.5), [0, 0.3, 0]), end], 0.1 * size, 0.04 * size, 5, lin(0x9a8070), { uv: 0.6 });
    pad(g, end, rnd(1.1, 1.6) * size);
  }
  pad(g, add3(pts[5], [0, 0.2, 0]), 1.5 * size);
  circColl(x, z, 0.32 * size, -50, y + 3);
  OCC_TREES.push([pts[4][0], pts[4][1], pts[4][2], 3.2 * size]);
  function pad(g, c, r) {
    const n = Math.round(10 * r);
    for (let i = 0; i < n; i++) {
      const a = rnd(0, TAU), rr = Math.sqrt(rand()) * r, cp = add3(c, [Math.cos(a) * rr, rnd(-0.25, 0.3) * r, Math.sin(a) * rr]);
      g.card(cp, norm3([rnd(-0.5, 0.5), rnd(1.2, 2.5), rnd(-0.5, 0.5)]), rnd(0.9, 1.4) * r * 0.8, rnd(0, TAU), add3(c, [0, -r, 0]), mulc(lin(0xffffff), rnd(0.8, 1.0)), rand(), 0, 1, 0.8);
    }
  }
}
function broadTree(t, big) {
  const size = (t.size || 1) * (big ? 2.4 : rnd(0.55, 0.8)), x = t.x, z = t.z, y = t.y ?? H(x, z), gb = G('bark', x, z), tips = [];
  const top = [x, y + 2.2 * size, z];
  gb.tube([[x, y - 0.3, z], [x + 0.1 * size, y + 1.2 * size, z], top], 0.32 * size, 0.22 * size, 9, lin(0xb0a090), { uv: 0.6 });
  for (let i = 0; i < 5; i++) { const az = i / 5 * TAU + rnd(-0.3, 0.3); branchRec(gb, top, norm3([Math.cos(az), 1.1, Math.sin(az)]), 2.2 * size, 0.18 * size, 0, 2, tips, 0.8); }
  const g = folGeo('leaf'), cc = [x, y + 4.2 * size, z];
  for (const p of tips) for (let k = 0; k < 4; k++) {
    const c = add3(p, [rnd(-0.8, 0.8) * size, rnd(-0.4, 0.6) * size, rnd(-0.8, 0.8) * size]);
    g.card(c, norm3(add3(norm3(sub3(c, cc)), [rnd(-0.5, 0.5), rnd(-0.3, 0.6), rnd(-0.5, 0.5)])), rnd(1.0, 1.5) * size * (big ? 0.7 : 1), rnd(0, TAU), cc, mulc(lin(pick([0xffffff, 0xe8f2d8, 0xd2e6c0])), rnd(0.85, 1)), rand(), 0);
  }
  circColl(x, z, 0.35 * size, -50, y + 3);
  OCC_TREES.push([cc[0], cc[1], cc[2], 3.2 * size]);
  if (big) {
    const gp = G('paint', x, z), ring = [];
    for (let i = 0; i <= 16; i++) { const a = i / 16 * TAU; ring.push([x + Math.cos(a) * 0.85, y + 2.4 + Math.sin(a * 2) * 0.05, z + Math.sin(a) * 0.85]); }
    gp.tube(ring, 0.12, 0.12, 6, lin(0xc9b27a));
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; gp.box(x + Math.cos(a) * 0.98, y + 1.75, z + Math.sin(a) * 0.98, 0.16, 0.55, 0.02, WHITE, { ry: -a }); }
  }
}
const OCC_TREES = [];
function buildTrees() {
  for (const t of TREES) {
    if (t.kind === 'sakura') sakuraTree(t);
    else if (t.kind === 'sakuraS') sakuraTree(Object.assign({}, t, { size: rnd(0.55, 0.7), lit: 0.2 }));
    else if (t.kind === 'weeping') weepingTree(t);
    else if (t.kind === 'pine') pineTree(t);
    else if (t.kind === 'camphor') broadTree(t, true);
    else broadTree(t, false);
  }
  const mats = { blossom: makeFoliageMat('blossom', T.blossom, { trans: 0.45 }), pine: makeFoliageMat('pine', T.pine, { trans: 0.15, amp: 0.5 }), leaf: makeFoliageMat('leaf', T.leaf, { trans: 0.3, amp: 0.8 }) };
  for (const k in FOL) {
    const mesh = new THREE.Mesh(FOL[k].build(), mats[k]);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.customDepthMaterial = mats[k].userData.depth;
    mesh.frustumCulled = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix(); scene.add(mesh);
    FOL[k].mesh = mesh;
  }
}

// ============================================================ instanced forest on the hills and the island
function buildForest() {
  const g = new Geo('forest');
  g.cyl(0, -0.5, 0, 0.22, 0.16, 3.6, 6, lin(0x5a4636), { top: false });
  for (const [ox, oy, oz, r, h] of [[0, 4.2, 0, 2.3, 2.1], [0.9, 5.2, 0.4, 1.7, 1.6], [-0.7, 5.6, -0.5, 1.5, 1.5], [0.1, 6.5, 0.1, 1.2, 1.2]])
    g.sphere(ox, oy, oz, r, h, r, 10, 7, WHITE, { uRep: 3, colf: ny => mixc(lin(0x6a7d62), WHITE, ny * 0.5 + 0.5) });
  const geo = g.build();
  const mat = regMat('forest', new THREE.MeshStandardMaterial({ map: T.hedge, vertexColors: true, roughness: 0.9 }));
  const pts = FOREST_PTS.slice();
  let tries = 0;
  while (pts.length < 2900 && tries < 60000) {
    tries++;
    const x = rnd(-760, 760), z = rnd(-760, 170), h = H(x, z);
    if (h < TOWN_Y + 3.2 || z > 100) continue;
    if (padDist(PADS[0], x, z) < 3 || padDist(PADS[1], x, z) < 3 || (Math.abs(x) < 8 && z > -146 && z < -108)) continue;
    const hx = H(x + 2, z) - H(x - 2, z), hz = H(x, z + 2) - H(x, z - 2);
    if (Math.hypot(hx, hz) / 4 > 1.1) continue;
    const sc = rnd(0.8, 1.35), fv = fujiView(x, z);
    if (fv && h + 10.5 * sc > VIEW_EYE.y + fv[0] * Math.tan(fv[1])) continue;   // keep Fuji in view from the 富士見台
    pts.push([x, h - 0.4, z, sc]);
  }
  const cells = new Map();
  for (const p of pts) { const k = Math.floor(p[0] / 220) + ':' + Math.floor(p[2] / 220); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); }
  const M = new THREE.Matrix4(), Qt = new THREE.Quaternion(), Sv = new THREE.Vector3(), Pv = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
  for (const list of cells.values()) {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => {
      Qt.setFromAxisAngle(Y, rnd(0, TAU)); Sv.set(p[3], p[3] * rnd(0.85, 1.25), p[3]); Pv.set(p[0], p[1], p[2]);
      im.setMatrixAt(i, M.compose(Pv, Qt, Sv));
      const r = rand();
      C.setRGB(...(r < 0.07 ? lin(0xf3c6d2) : r < 0.18 ? lin(0xb7d27e) : mixc(lin(0x4f7a3c), lin(0x2f5a2c), rand())));
      im.setColorAt(i, C);
    });
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
  }
}

// ============================================================ grass (GPU-placed around the player)
const GRASS = { patch: 52, mesh: null, max: 150000 };
function buildGrass() {
  const pts = [[-0.03, 0], [0.03, 0], [-0.024, 0.33], [0.024, 0.33], [-0.013, 0.68], [0.013, 0.68], [0, 1]];
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap(p => [p[0], p[1], 0]), 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pts.flatMap(() => [0, 1, 0]), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(pts.flatMap(p => [p[0] / 0.06 + 0.5, p[1]]), 2));
  geo.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 6]);
  const N = GRASS.max, a = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { a[i * 4] = rand() * GRASS.patch; a[i * 4 + 1] = rand() * GRASS.patch; a[i * 4 + 2] = rand() * TAU; a[i * 4 + 3] = rnd(0.22, 0.55); }
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(a, 4));
  geo.instanceCount = Q.grass;
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uTime: U.time, uWind: U.wind, uPlayer: U.player, uZone: { value: zoneTex }, uHeight: { value: heightTex }, uZMin: { value: new THREE.Vector2(ZONE.x0, ZONE.z0) }, uZSize: { value: new THREE.Vector2(ZONE.size, ZONE.size) }, uPatch: { value: GRASS.patch } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aOff;
uniform float uTime, uPatch; uniform vec4 uWind; uniform vec3 uPlayer;
uniform sampler2D uZone, uHeight; uniform vec2 uZMin, uZSize;
varying vec3 vGCol;`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);').replace('#include <begin_vertex>', `
vec2 base = uPlayer.xz + mod(aOff.xy - uPlayer.xz, uPatch) - 0.5 * uPatch;
vec2 tuv = (base - uZMin) / uZSize;
float g = texture2D(uZone, tuv).g;
float hh = texture2D(uHeight, tuv).r;
float dP = length(base - uPlayer.xz);
float sc = smoothstep(0.3, 0.65, g) * (1.0 - smoothstep(uPatch * 0.3, uPatch * 0.48, dP));
float t = uv.y;
float ca = cos(aOff.z), sa = sin(aOff.z);
vec3 transformed = vec3(position.x * ca, position.y * aOff.w, position.x * sa) * sc;
float wave = sin(dot(base, uWind.xy) * 0.25 - uTime * 2.0 + aOff.z * 0.3) * 0.5 + 0.5;
float bend = (0.1 + (0.3 + 0.35 * wave) * uWind.z) * t * t * aOff.w * sc;
transformed.xz += uWind.xy * bend;
transformed.y -= bend * 0.3;
vec2 away = base - uPlayer.xz; float dd = max(length(away), 0.001);
transformed.xz += (away / dd) * (1.0 - smoothstep(0.2, 1.3, dd)) * 0.3 * t * sc;
transformed += vec3(base.x, hh - 0.02, base.y);
float var = fract(sin(dot(floor(base * 0.3), vec2(12.9898, 78.233))) * 43758.5453);
vec3 c0 = vec3(0.05, 0.12, 0.02), c1 = vec3(0.17, 0.33, 0.05), c2 = vec3(0.33, 0.42, 0.08);
vGCol = mix(c0, mix(c1, c2, var), smoothstep(0.0, 0.9, t));
float fl = step(0.972, fract(aOff.z * 13.7));
vec3 flc = fract(aOff.z * 3.1) > 0.5 ? vec3(1.0, 0.85, 0.2) : vec3(0.95, 0.95, 1.0);
vGCol = mix(vGCol, flc, fl * smoothstep(0.82, 1.0, t));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGCol;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vGCol;').replace('#include <normal_fragment_begin>', NOFLIP);
  };
  m.customProgramCacheKey = () => 'grass';
  const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.layers.set(1);
  scene.add(mesh); GRASS.mesh = mesh;
}

// ============================================================ falling petals
const PETALS = { mesh: null, max: 8000, box: 64, h: 16 };
function buildPetals() {
  const base = new THREE.PlaneGeometry(2, 2), geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index; geo.setAttribute('position', base.getAttribute('position')); geo.setAttribute('uv', base.getAttribute('uv'));
  const N = PETALS.max, a = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) a[i] = rand();
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(a, 4)); geo.instanceCount = Q.petals;
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uWind: { value: new THREE.Vector4() }, uCam: { value: new THREE.Vector3() }, uBox: { value: PETALS.box }, uFallH: { value: PETALS.h }, uDetail: { value: null }, uZMin: { value: new THREE.Vector2(ZONE.x0, ZONE.z0) }, uZSize: { value: new THREE.Vector2(ZONE.size, ZONE.size) }, uSunW: { value: new THREE.Vector3() }, uSunC: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() } }]),
    vertexShader: `
attribute vec4 aSeed;
uniform float uTime, uBox, uFallH; uniform vec4 uWind; uniform vec3 uCam, uSunW;
uniform sampler2D uDetail; uniform vec2 uZMin, uZSize;
varying vec2 vUv; varying float vLit;
#include <fog_pars_vertex>
mat3 rotAxis(vec3 a, float ang) { float s = sin(ang), c = cos(ang), oc = 1.0 - c;
  return mat3(oc * a.x * a.x + c, oc * a.x * a.y - a.z * s, oc * a.z * a.x + a.y * s, oc * a.x * a.y + a.z * s, oc * a.y * a.y + c, oc * a.y * a.z - a.x * s, oc * a.z * a.x - a.y * s, oc * a.y * a.z + a.x * s, oc * a.z * a.z + c); }
void main() {
  float t = uTime + aSeed.x * 97.0;
  float spd = 0.55 + aSeed.w * 0.6;
  float y = mod(aSeed.y * uFallH - t * spd, uFallH);
  vec2 drift = uWind.xy * t * (0.8 + uWind.z * 2.2);
  vec2 sw = vec2(sin(t * 1.3 + aSeed.x * 40.0), cos(t * 1.1 + aSeed.z * 40.0)) * 0.7;
  vec2 xz = vec2(aSeed.x, aSeed.z) * uBox + drift + sw;
  xz = uCam.xz + mod(xz - uCam.xz, uBox) - 0.5 * uBox;
  vec2 tuv = (xz - uZMin) / uZSize;
  float inZ = step(0.0, tuv.x) * step(tuv.x, 1.0) * step(0.0, tuv.y) * step(tuv.y, 1.0);
  float dens = texture2D(uDetail, tuv).g * inZ;
  float keep = step(aSeed.w * 0.85 + 0.08, dens + 0.05);
  float dist = length(xz - uCam.xz);
  float sz = 0.032 * keep * (1.0 - smoothstep(uBox * 0.36, uBox * 0.5, dist));
  vec3 axis = normalize(vec3(aSeed.z - 0.5, aSeed.x - 0.5, aSeed.y - 0.5) + 0.001);
  mat3 R = rotAxis(axis, t * (1.5 + aSeed.y * 3.0) + aSeed.x * 6.28);
  vec3 lp = R * vec3(position.x * sz * 0.75, position.y * sz, 0.0);
  vec3 nrm = R * vec3(0.0, 0.0, 1.0);
  vLit = 0.55 + 0.45 * abs(dot(nrm, uSunW));
  vec3 p = vec3(xz.x, uCam.y - 4.0 + y, xz.y) + lp;
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vUv = uv;
  #include <fog_vertex>
}`,
    fragmentShader: `
uniform vec3 uSunC, uAmb;
varying vec2 vUv; varying float vLit;
#include <fog_pars_fragment>
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float w = 0.62 * (1.0 - 0.35 * (1.0 - q.y) * 0.5);
  float e = (q.x * q.x) / (w * w) + (q.y + 0.05) * (q.y + 0.05) / 0.9;
  if (e > 1.0) discard;
  if (q.y > 0.6 && abs(q.x) < (q.y - 0.6) * 0.7) discard;
  vec3 col = mix(vec3(0.93, 0.48, 0.62), vec3(1.0, 0.86, 0.9), smoothstep(-0.9, 0.2, q.y));
  col *= uAmb + uSunC * vLit;
  gl_FragColor = vec4(col, 1.0);
  #include <fog_fragment>
}`,
    fog: true, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.layers.set(1); scene.add(mesh); PETALS.mesh = mesh;
}

// ============================================================ paper lanterns (instanced, glowing at night)
const LANTERNS = { mesh: null, mat: null };
function buildLanterns() {
  const uv = SIGN.lantern, g = new Geo('lantern');
  const b = g.sphere(0, 0, 0, 0.24, 0.34, 0.24, 14, 10, WHITE);
  for (let i = b; i < g.vc; i++) { g.u[i * 2] = uv[0] + g.u[i * 2] * (uv[2] - uv[0]); g.u[i * 2 + 1] = uv[1] + (0.1 + 0.8 * g.u[i * 2 + 1]) * (uv[3] - uv[1]); }
  const cv = [uv[0] + 0.01, uv[3] - 0.005];
  const s0 = g.vc; g.cyl(0, 0.27, 0, 0.13, 0.13, 0.12, 10, WHITE); g.cyl(0, -0.39, 0, 0.13, 0.13, 0.12, 10, WHITE, { bottom: true });
  for (let i = s0; i < g.vc; i++) { g.u[i * 2] = cv[0]; g.u[i * 2 + 1] = cv[1]; }
  const geo = g.build(); geo.deleteAttribute('color');
  const mat = new THREE.MeshStandardMaterial({ map: T.sign, emissiveMap: T.signE, emissive: 0xffffff, emissiveIntensity: 0.15, roughness: 0.75 });
  patchEmissiveByColor(mat, 'lanternI');
  const spots = LANTERN_SPOTS, im = new THREE.InstancedMesh(geo, mat, spots.length), M = new THREE.Matrix4(), C = new THREE.Color();
  spots.forEach((s, i) => { M.makeTranslation(s[0], s[1], s[2]); im.setMatrixAt(i, M); C.setRGB(...(s[3] ? [1.0, 0.16, 0.1] : [1.0, 0.92, 0.78])); im.setColorAt(i, C); });
  im.castShadow = true; im.computeBoundingSphere(); scene.add(im);
  LANTERNS.mesh = im; LANTERNS.mat = mat;
}
