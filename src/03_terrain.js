// ============================================================ terrain & world layout constants
const TOWN_Y = 4.0, WATER_Y = 1.0, BED_Y = 0.25;
const RIVER_X = 80, RIVER_IN = 8, RIVER_OUT = 9.6, RIVER_Z0 = -238, RIVER_Z1 = 104.2;
const SEAWALL_Z0 = 103.0, SEAWALL_Z1 = 104.2;
const RAIL_Z = 85;
const VIEW_PT = { x: -50, z: -178 };
// eye at the Fuji viewpoint railing; Mt Fuji is placed where the evening sun sets onto its summit ("Diamond Fuji")
const VIEW_EYE = { x: -52, y: 25.6, z: -178 };
const DIAMOND = { hour: 17.5 };
const FUJI_D = 2900, FUJI_E = 12.5 * DEG;
const FUJI = (() => {
  const v = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }, target = FUJI_E / DEG + 0.35;
  let lo = 13, hi = 19.5;
  for (let i = 0; i < 48; i++) { const m = (lo + hi) / 2; if (sunAt(m, v) > target) lo = m; else hi = m; }
  DIAMOND.hour = lo; sunAt(lo, v);
  const l = Math.hypot(v.x, v.z), rim = VIEW_EYE.y + FUJI_D * Math.tan(FUJI_E);
  const h = (rim + 30) / Math.pow(1 - 0.035, 1.55);
  return { x: VIEW_EYE.x + v.x / l * FUJI_D, z: VIEW_EYE.z + v.z / l * FUJI_D, h, r: h / 0.33 };
})();
const FUJI_AZ = Math.atan2(FUJI.x - VIEW_EYE.x, FUJI.z - VIEW_EYE.z);
// height of Fuji's cone at normalised radius t (crater rim at t = 0.035)
function fujiProfile(t) { return (t < 0.035 ? FUJI.h * Math.pow(1 - 0.035, 1.55) - (0.035 - t) * 90 : FUJI.h * Math.pow(1 - t, 1.55)) - 30; }
// elevation of Fuji's silhouette seen from the viewpoint, for azimuth offsets −60°…60° in 0.5° steps
const FUJI_SIL = (() => {
  const out = new Float32Array(241);
  for (let i = 0; i < 241; i++) {
    const a = FUJI_AZ + (i - 120) * 0.5 * DEG, sx = Math.sin(a), sz = Math.cos(a);
    let best = -0.2;
    for (let d = Math.max(60, FUJI_D - FUJI.r); d < FUJI_D + FUJI.r; d += 6) {
      const t = Math.hypot(VIEW_EYE.x + sx * d - FUJI.x, VIEW_EYE.z + sz * d - FUJI.z) / FUJI.r;
      if (t < 1) best = Math.max(best, Math.atan2(fujiProfile(t) - VIEW_EYE.y, d));
    }
    out[i] = best;
  }
  return out;
})();
function fujiSil(a) { const f = clamp(a / (0.5 * DEG) + 120, 0, 240), i = Math.min(239, Math.floor(f)); return lerp(FUJI_SIL[i], FUJI_SIL[i + 1], f - i); }
// how high (as an elevation angle from the viewpoint) the land may rise without hiding Fuji; full height again away from it
function fujiAllow(a) { return Math.max(0, fujiSil(a)) * 0.3 + smoothstep(26 * DEG, 64 * DEG, Math.abs(a)) * 40 * DEG; }
function fujiView(x, z) {   // → [distance, allowed elevation] or null when the point is irrelevant for the view
  const dv = Math.hypot(x - VIEW_EYE.x, z - VIEW_EYE.z);
  if (dv < 40) return null;
  let a = Math.atan2(x - VIEW_EYE.x, z - VIEW_EYE.z) - FUJI_AZ; a = Math.atan2(Math.sin(a), Math.cos(a));
  if (Math.abs(a) > 66 * DEG) return null;
  return [dv, fujiAllow(a)];
}
const PADS = [
  { x0: -55, x1: 40, z0: -218, z1: -142, y: 24, m: 26 },
  { x0: -98, x1: -55, z0: -200, z1: -155, y: 18, m: 14 },
];
const STAIRS = { x: 4.2, z0: -112, z1: -142, y0: TOWN_Y, y1: 24 };
function shoreZ(x) { return 122 + 5 * Math.sin(x * 0.011) + 2.5 * Math.sin(x * 0.037 + 1.3); }
function padDist(p, x, z) { const dx = Math.max(p.x0 - x, 0, x - p.x1), dz = Math.max(p.z0 - z, 0, z - p.z1); return Math.sqrt(dx * dx + dz * dz); }
function hillsH(x, z) {
  const vx = (x - RIVER_X) / 46, valley = 128 * Math.exp(-vx * vx);
  const dxb = Math.max(0, Math.abs(x) - 236), dzb = Math.max(0, -z - 114 - valley);
  const d = Math.sqrt(dxb * dxb + dzb * dzb);
  if (d <= 0) return 0;
  const n1 = fbm(x * 0.0032 + 7.3, z * 0.0032 + 1.7, 5), n2 = fbm(x * 0.013 - 3.1, z * 0.013 + 9.2, 3);
  let h = smoothstep(0, 170, d) * (20 + 150 * n1 * n1) + smoothstep(0, 40, d) * 9 * n2;
  // the foothills sink under Fuji's own slopes
  h *= smoothstep(0.5, 0.95, Math.hypot(x - FUJI.x, z - FUJI.z) / FUJI.r);
  // keep the view from the 富士見台 open: hills in front of Fuji stay below a third of its height
  const fv = fujiView(x, z);
  if (fv) {
    const cap = Math.max(0, VIEW_EYE.y - TOWN_Y + fv[0] * Math.tan(fv[1]) - 4);
    if (h > cap) h = lerp(h, cap + (h - cap) * 0.04, smoothstep(40, 80, fv[0]));
  }
  return h * (1 - smoothstep(10, 70, z));
}
function H(x, z) {
  let h = TOWN_Y + hillsH(x, z);
  for (let i = 0; i < PADS.length; i++) {
    const p = PADS[i], d = padDist(p, x, z);
    if (i > 0 && padDist(PADS[0], x, z) <= 0) continue;   // the upper plateau keeps a crisp edge above the terrace
    if (d < p.m) { const w = 1 - d / p.m; h = lerp(h, p.y, w * w * (3 - 2 * w)); }
  }
  if (Math.abs(x) < 6.6 && z < -112.5 && z > -141.8) {
    const t = clamp((STAIRS.z0 - z) / (STAIRS.z0 - STAIRS.z1), 0, 1), sy = STAIRS.y0 + (STAIRS.y1 - STAIRS.y0) * t - 0.3;
    h = lerp(h, Math.min(h, sy), smoothstep(6.6, 4.8, Math.abs(x)));
  }
  if (z > -175 && z < -165 && x < -55.5 && x > -64.5) {
    const t = clamp((-55 - x) / 9, 0, 1), sy = 24 - 6 * t - 0.3;
    h = lerp(h, Math.min(h, sy), smoothstep(4.4, 2.4, Math.abs(z + 170)));
  }
  const rx = Math.abs(x - RIVER_X);
  if (z > RIVER_Z0 && z < RIVER_Z1 && rx < RIVER_OUT) {
    const bed = BED_Y + 0.15 * vnoise(x * 0.5, z * 0.5);
    return rx <= RIVER_IN ? bed : lerp(bed, h, (rx - RIVER_IN) / (RIVER_OUT - RIVER_IN));
  }
  const dist = shoreZ(x) - z;
  const beachH = dist > 0 ? Math.min(dist * 0.11, 2.0) : Math.max(dist * 0.07, -9);
  if (z >= SEAWALL_Z1) {
    h = Math.min(h, beachH);
    if (rx < 11) { const ch = -0.5 - (z - SEAWALL_Z1) * 0.03; h = lerp(Math.min(h, ch), h, smoothstep(6, 11, rx)); }
  } else if (z > SEAWALL_Z0) {
    h = lerp(h, Math.min(h, beachH), (z - SEAWALL_Z0) / (SEAWALL_Z1 - SEAWALL_Z0));
  }
  return h;
}

// ---- zone maps: R asphalt, G grass, B paving; detail: R ground petals, G falling-petal density, B forest
const ZONE = { x0: -320, z0: -340, size: 640, res: 2048, dres: 1024 };
let zc, zg, dc, dg;
function initZoneCanvases() {
  zc = mkCanvas(ZONE.res, ZONE.res); zg = zc.getContext('2d'); zg.fillStyle = '#000'; zg.fillRect(0, 0, ZONE.res, ZONE.res);
  dc = mkCanvas(ZONE.dres, ZONE.dres); dg = dc.getContext('2d'); dg.fillStyle = '#000'; dg.fillRect(0, 0, ZONE.dres, ZONE.dres);
}
function zrect(x0, x1, z0, z1, col) { const k = ZONE.res / ZONE.size; zg.fillStyle = col; zg.fillRect((Math.min(x0, x1) - ZONE.x0) * k, (Math.min(z0, z1) - ZONE.z0) * k, Math.abs(x1 - x0) * k, Math.abs(z1 - z0) * k); }
function zcircle(x, z, r, col) { const k = ZONE.res / ZONE.size; zg.fillStyle = col; zg.beginPath(); zg.arc((x - ZONE.x0) * k, (z - ZONE.z0) * k, r * k, 0, TAU); zg.fill(); }
function petalSplat(x, z, r, k = 1) {
  const s = ZONE.dres / ZONE.size, px = (x - ZONE.x0) * s, pz = (z - ZONE.z0) * s;
  dg.globalCompositeOperation = 'lighter';
  let gr = dg.createRadialGradient(px, pz, 0, px, pz, r * 1.25 * s); gr.addColorStop(0, `rgba(255,0,0,${0.75 * k})`); gr.addColorStop(0.6, `rgba(255,0,0,${0.35 * k})`); gr.addColorStop(1, 'rgba(255,0,0,0)');
  dg.fillStyle = gr; dg.beginPath(); dg.arc(px, pz, r * 1.25 * s, 0, TAU); dg.fill();
  gr = dg.createRadialGradient(px, pz, 0, px, pz, r * 2.6 * s); gr.addColorStop(0, `rgba(0,255,0,${0.8 * k})`); gr.addColorStop(1, 'rgba(0,255,0,0)');
  dg.fillStyle = gr; dg.beginPath(); dg.arc(px, pz, r * 2.6 * s, 0, TAU); dg.fill();
  dg.globalCompositeOperation = 'source-over';
}
function forestMask() {
  const n = 256, tmp = mkCanvas(n, n), tg = tmp.getContext('2d'), img = tg.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ZONE.x0 + (i + 0.5) / n * ZONE.size, z = ZONE.z0 + (j + 0.5) / n * ZONE.size;
    let f = smoothstep(TOWN_Y + 2.2, TOWN_Y + 6, H(x, z));
    if (padDist(PADS[0], x, z) < 1 || padDist(PADS[1], x, z) < 1) f = 0;
    if (Math.abs(x) < 7 && z < -100 && z > -146) f = 0;
    if (z > 100) f = 0;
    const o = (j * n + i) * 4; img.data[o + 2] = f * 255; img.data[o + 3] = 255;
  }
  tg.putImageData(img, 0, 0);
  dg.globalCompositeOperation = 'lighter'; dg.imageSmoothingEnabled = true; dg.drawImage(tmp, 0, 0, ZONE.dres, ZONE.dres); dg.globalCompositeOperation = 'source-over';
}
let heightTex = null;
function makeHeightTex() {
  const n = 512, data = new Uint16Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[j * n + i] = THREE.DataUtils.toHalfFloat(H(ZONE.x0 + (i + 0.5) / n * ZONE.size, ZONE.z0 + (j + 0.5) / n * ZONE.size));
  heightTex = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.HalfFloatType);
  heightTex.magFilter = heightTex.minFilter = THREE.LinearFilter; heightTex.needsUpdate = true;
}

function axisLines(c0, c1, step, far, extra) {
  const L = [];
  for (let v = c0; v <= c1 + 1e-6; v += step) L.push(+v.toFixed(3));
  let s = step, v = c0; while (v > -far) { s = Math.min(s * 1.075, 95); v -= s; L.push(Math.max(v, -far)); }
  s = step; v = c1; while (v < far) { s = Math.min(s * 1.075, 95); v += s; L.push(Math.min(v, far)); }
  L.push(...extra); L.sort((a, b) => a - b);
  const out = []; for (const x of L) if (!out.length || x - out[out.length - 1] > 0.15) out.push(x);
  return out;
}
let zoneTex, detailTex;
function buildTerrain() {
  const XS = axisLines(-262, 262, 2, 3400, [RIVER_X - RIVER_OUT, RIVER_X + RIVER_OUT]);
  const ZS = axisLines(-262, 160, 2, 3400, [SEAWALL_Z0, SEAWALL_Z1]);
  const nx = XS.length, nz = ZS.length, N = nx * nz;
  const pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), hs = new Float32Array(N);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) hs[j * nx + i] = H(XS[i], ZS[j]);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, il = Math.max(0, i - 1), ir = Math.min(nx - 1, i + 1), jl = Math.max(0, j - 1), jr = Math.min(nz - 1, j + 1);
    const dhx = (hs[j * nx + ir] - hs[j * nx + il]) / (XS[ir] - XS[il]), dhz = (hs[jr * nx + i] - hs[jl * nx + i]) / (ZS[jr] - ZS[jl]);
    const l = Math.hypot(dhx, 1, dhz);
    pos[k * 3] = XS[i]; pos[k * 3 + 1] = hs[k]; pos[k * 3 + 2] = ZS[j];
    nor[k * 3] = -dhx / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = -dhz / l;
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6); let p = 0;
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, d = a + nx, c = d + 1;
    idx[p++] = a; idx[p++] = d; idx[p++] = c; idx[p++] = a; idx[p++] = c; idx[p++] = b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  zoneTex = new THREE.CanvasTexture(zc); zoneTex.flipY = false; zoneTex.colorSpace = THREE.NoColorSpace; zoneTex.anisotropy = MAXANISO; zoneTex.wrapS = zoneTex.wrapT = THREE.ClampToEdgeWrapping;
  detailTex = new THREE.CanvasTexture(dc); detailTex.flipY = false; detailTex.colorSpace = THREE.NoColorSpace; detailTex.wrapS = detailTex.wrapT = THREE.ClampToEdgeWrapping;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uZone: { value: zoneTex }, uDetail: { value: detailTex }, uNoiseT: { value: T.noise }, uAsph: { value: T.asphalt }, uPave: { value: T.pave }, uGrassT: { value: T.grass }, uDirt: { value: T.dirt }, uSand: { value: T.sand }, uGravel: { value: T.gravel }, uZMin: { value: new THREE.Vector2(ZONE.x0, ZONE.z0) }, uZSize: { value: new THREE.Vector2(ZONE.size, ZONE.size) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D uZone, uDetail, uNoiseT, uAsph, uPave, uGrassT, uDirt, uSand, uGravel;
uniform vec2 uZMin, uZSize;
varying vec3 vWPos; varying vec3 vWNrm;
float gRough = 0.9;`).replace('#include <map_fragment>', `{
  vec2 wp = vWPos.xz;
  vec2 zuv = (wp - uZMin) / uZSize;
  float inZ = step(0.0, zuv.x) * step(zuv.x, 1.0) * step(0.0, zuv.y) * step(zuv.y, 1.0);
  vec3 z3 = texture2D(uZone, zuv).rgb * inZ;
  vec4 det = texture2D(uDetail, zuv) * inZ;
  vec3 cA = texture2D(uAsph, wp * 0.21).rgb;
  vec3 cP = texture2D(uPave, wp * 0.5).rgb;
  vec3 cG = texture2D(uGrassT, wp * 0.17).rgb;
  vec3 cD = texture2D(uDirt, wp * 0.19).rgb;
  vec3 cS = texture2D(uSand, wp * 0.13).rgb;
  vec3 cV = texture2D(uGravel, wp * 0.42).rgb;
  float mac = texture2D(uNoiseT, wp * 0.0037).r;
  float mac2 = texture2D(uNoiseT, wp * 0.021).g;
  float beach = smoothstep(103.5, 105.5, vWPos.z);
  float shrine = smoothstep(15.0, 16.5, vWPos.y) * (1.0 - beach);
  vec3 bare = mix(mix(cD, cV, shrine), cS, beach);
  float wet = smoothstep(0.9, -0.2, vWPos.y) * beach;
  bare *= 1.0 - 0.32 * wet;
  float sum = z3.r + z3.g + z3.b;
  vec3 town = bare * max(0.0, 1.0 - sum) + cA * z3.r + cG * z3.g + cP * z3.b;
  float bed = (1.0 - beach) * (1.0 - step(0.9, vWPos.y)) * (1.0 - step(9.0, abs(vWPos.x - 80.0)));
  town = mix(town, cV * vec3(0.5, 0.58, 0.52), bed);
  float slope = 1.0 - clamp(vWNrm.y, 0.0, 1.0);
  float clump = smoothstep(0.35, 0.7, texture2D(uNoiseT, wp * 0.031).r);
  vec3 forest = mix(vec3(0.045, 0.085, 0.035), vec3(0.11, 0.19, 0.06), clump);
  forest = mix(forest, vec3(0.30, 0.42, 0.12), smoothstep(0.62, 0.72, texture2D(uNoiseT, wp * 0.017 + 0.31).g) * 0.7);
  forest = mix(forest, vec3(0.80, 0.52, 0.60), smoothstep(0.70, 0.76, texture2D(uNoiseT, wp * 0.013 + 0.57).b) * 0.85);
  vec3 rock = vec3(0.24, 0.21, 0.18) * (0.75 + 0.5 * mac2);
  vec3 hill = mix(forest, rock, smoothstep(0.5, 0.75, slope));
  float forestM = inZ > 0.5 ? det.b : smoothstep(7.0, 14.0, vWPos.y);
  vec3 col = inZ > 0.5 ? mix(town, hill, forestM) : mix(mix(cG * 0.9, cS, beach), hill, forestM);
  float pet = det.r;
  float sp = texture2D(uNoiseT, wp * 1.9).a;
  float petal = smoothstep(0.62, 0.70, sp + pet * 0.45) * min(pet * 1.6, 1.0) * (1.0 - bed);
  col = mix(col, vec3(0.96, 0.70, 0.78), petal * 0.92);
  col *= 0.86 + 0.28 * mac;
  diffuseColor.rgb *= col;
  gRough = mix(0.93, 0.78, z3.b) - wet * 0.45 - bed * 0.4;
}`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;');
  };
  m.customProgramCacheKey = () => 'ground';
  regMat('ground', m);
  const mesh = new THREE.Mesh(geo, m);
  mesh.receiveShadow = true; mesh.castShadow = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
  scene.add(mesh);
  return mesh;
}
