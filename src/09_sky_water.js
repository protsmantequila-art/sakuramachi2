// ============================================================ sky dome (anime sky: gradient, clouds, cumulus bank, sun, moon, stars)
const SKY = { mesh: null, mat: null, envScene: null, envRT: null, pmrem: null, lastE: 999, lastT: -99 };
function buildSky() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, -1, 0) }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uHorS: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uCloudL: { value: new THREE.Color() }, uCloudS: { value: new THREE.Color() }, uGround: { value: new THREE.Color(0.05, 0.05, 0.06) }, uTime: { value: 0 }, uNight: { value: 0 }, uCover: { value: 0.56 }, uCover2: { value: 0.85 }, uEnv: { value: 1 }, uNoise: { value: T.noise } },
    vertexShader: `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
uniform vec3 uSunDir, uMoonDir, uZen, uHor, uHorS, uSunC, uCloudL, uCloudS, uGround;
uniform float uTime, uNight, uCover, uCover2, uEnv;
uniform sampler2D uNoise;
varying vec3 vDir;
float fbmC(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * texture2D(uNoise, p).r; p = p * 2.07 + vec2(0.131, 0.217); a *= 0.5; } return s / 0.97; }
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main() {
  vec3 d = normalize(vDir);
  float y = d.y, yy = max(y, 0.0);
  float sd = max(dot(d, uSunDir), 0.0);
  vec2 dh = normalize(d.xz + vec2(1e-5)), sh = normalize(uSunDir.xz + vec2(1e-5));
  float sideK = pow(clamp(dot(dh, sh) * 0.5 + 0.5, 0.0, 1.0), 2.5);
  vec3 hor = mix(uHor, uHorS, sideK);
  vec3 col = mix(hor, uZen, pow(yy, 0.45));
  col = mix(col, hor * 1.1, exp(-yy * 16.0) * 0.55);
  if (y < 0.0) col = mix(hor, uGround, smoothstep(0.0, -0.25, y));
  float day = 1.0 - uNight;
  col += uSunC * (0.09 * pow(sd, 5.0) + 0.5 * pow(sd, 60.0)) * day;
  col += uSunC * smoothstep(0.99955, 0.9998, sd) * 22.0 * uEnv * step(-0.03, y);
  if (uNight > 0.01 && y > 0.0) {
    vec3 sp = d * 230.0; vec3 cell = floor(sp); float h = hash3(cell);
    float star = smoothstep(0.14, 0.0, length(fract(sp) - 0.5)) * step(0.982, h);
    float tw = 0.6 + 0.4 * sin(uTime * 2.5 + h * 120.0);
    float bd = dot(d, normalize(vec3(0.55, 0.3, -0.78))); float band = exp(-bd * bd * 9.0);
    float mw = smoothstep(0.45, 0.85, texture2D(uNoise, d.xz / (y + 0.5) * 0.7 + 0.3).r) * band;
    col += (vec3(0.9, 0.94, 1.0) * star * tw * 2.4 + vec3(0.16, 0.18, 0.3) * mw * 0.5) * uNight * smoothstep(0.0, 0.2, y);
  }
  float md = max(dot(d, uMoonDir), 0.0);
  float disc = smoothstep(0.99962, 0.99978, md);
  float crater = texture2D(uNoise, (d.xz - uMoonDir.xz) * 34.0).r;
  col += vec3(0.95, 0.95, 0.88) * disc * (3.4 - crater * 1.3) * uNight * uEnv;
  col += vec3(0.55, 0.62, 0.8) * (pow(md, 400.0) * 0.6 + pow(md, 16.0) * 0.06) * uNight;
  if (y > 0.0) {
    vec2 cp = d.xz / (y + 0.12) * 0.3 + uTime * vec2(0.0016, 0.0006);
    vec2 w = vec2(fbmC(cp * 0.6 + 0.13), fbmC(cp * 0.6 + 3.71));
    vec2 q = cp + (w - 0.5) * 0.28;
    float dens = fbmC(q);
    float a = smoothstep(uCover, uCover + 0.12, dens);
    float dens2 = fbmC(q + sh * 0.018);
    float lit = smoothstep(0.3, 0.7, clamp(0.55 + (dens - dens2) * 10.0, 0.0, 1.0));
    vec3 cc = mix(uCloudS, uCloudL, lit);
    float edge = 1.0 - smoothstep(uCover, uCover + 0.28, dens);
    cc += uSunC * pow(sd, 6.0) * edge * 1.3 * day;
    cc = mix(cc, hor, smoothstep(0.25, 0.0, y) * 0.55);
    col = mix(col, cc, a * smoothstep(0.0, 0.1, y));
  }
  {
    float az = atan(d.z, d.x) / 6.28318;
    float hb = fbmC(vec2(az * 3.0, 0.37));
    float top = 0.015 + 0.16 * smoothstep(0.42, 0.82, hb);
    float bumps = fbmC(vec2(az * 15.0, yy * 5.0 + 0.5)) - 0.5;
    float m = smoothstep(0.0, 0.01, top + bumps * 0.06 - yy) * step(-0.05, y);
    float rel = clamp(yy / max(top, 0.01), 0.0, 1.0);
    float l2 = clamp(0.45 + 0.4 * dot(dh, sh) + rel * 0.35 + bumps * 0.8, 0.0, 1.0);
    vec3 bc = mix(uCloudS, uCloudL, smoothstep(0.3, 0.85, l2));
    bc += uSunC * pow(sd, 4.0) * 0.6 * day * (1.0 - rel * 0.5);
    bc = mix(bc, hor, (1.0 - rel) * 0.45);
    col = mix(col, bc, m * uCover2);
  }
  col = max(col, vec3(0.0));
  if (any(isnan(col)) || any(isinf(col))) col = vec3(0.0);
  gl_FragColor = vec4(min(col, vec3(60.0)), 1.0);
}`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), mat);
  mesh.frustumCulled = false; mesh.renderOrder = 1000; scene.add(mesh);
  SKY.mesh = mesh; SKY.mat = mat;
  SKY.envScene = new THREE.Scene();
  SKY.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat));
  SKY.pmrem = new THREE.PMREMGenerator(renderer);
}
function updateEnv() {
  SKY.mat.uniforms.uEnv.value = 0;
  const rt = SKY.pmrem.fromScene(SKY.envScene, 0, 0.1, 1000);
  SKY.mat.uniforms.uEnv.value = 1;
  if (SKY.envRT) SKY.envRT.dispose();
  SKY.envRT = rt; scene.environment = rt.texture;
}

// ============================================================ Mount Fuji
function buildFuji() {
  const NR = 56, NA = 140, pos = [], idx = [];
  for (let i = 0; i <= NR; i++) {
    const t = i / NR;
    for (let j = 0; j <= NA; j++) {
      const a = j / NA * TAU, r = t * FUJI.r;
      let h = fujiProfile(t) + 30;
      h *= 1 + 0.035 * Math.sin(a * 29 + Math.sin(a * 7) * 2) * t * (1 - t) * 4;
      pos.push(FUJI.x + Math.cos(a) * r, h - 30, FUJI.z + Math.sin(a) * r);
    }
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + 1, c = a + NA + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uSunDir: SKY.mat.uniforms.uSunDir, uSunC: { value: new THREE.Color() }, uHor: SKY.mat.uniforms.uHor, uHorS: SKY.mat.uniforms.uHorS, uAmb: { value: new THREE.Color() }, uH: { value: FUJI.h }, uNoise: { value: T.noise }, uC: { value: new THREE.Vector2(FUJI.x, FUJI.z) }, uNight: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vP; void main() { vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `
uniform vec3 uSunDir, uSunC, uHor, uHorS, uAmb; uniform float uH, uNight; uniform sampler2D uNoise; uniform vec2 uC;
varying vec3 vN; varying vec3 vP;
void main() {
  float hr = (vP.y + 30.0) / uH;
  vec2 rel = vP.xz - uC; float ang = atan(rel.y, rel.x);
  float streak = texture2D(uNoise, vec2(ang * 2.2, hr * 0.5)).r;
  float line = 0.5 + (streak - 0.5) * 0.42;
  float snow = smoothstep(line - 0.02, line + 0.02, hr);
  vec3 alb = mix(vec3(0.09, 0.11, 0.2), vec3(0.86, 0.89, 0.96), snow);
  float nl = max(dot(normalize(vN), uSunDir), 0.0);
  vec3 c = alb * (uAmb * 0.9 + uSunC * mix(smoothstep(0.0, 0.3, nl), nl, 0.4) * 0.8);
  vec3 vd = normalize(vP - cameraPosition);
  float sideK = pow(clamp(dot(normalize(vd.xz + 1e-5), normalize(uSunDir.xz + 1e-5)) * 0.5 + 0.5, 0.0, 1.0), 2.5);
  c = mix(c, mix(uHor, uHorS, sideK), mix(0.55, 0.25, clamp(hr, 0.0, 1.0)));
  gl_FragColor = vec4(c, 1.0);
}`, fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; scene.add(mesh);
  FUJI.mat = mat;
}

// ============================================================ time of day, sun & moon, palette
const TOD = { hour: 12, offset: 0, mode: 'real', speed: 1, sunDir: new THREE.Vector3(), moonDir: new THREE.Vector3(), elev: 0, night: 0, lightsOn: 0, lightDir: new THREE.Vector3() };
const KEYS = [
  // elev, zenith, horizon, horizon(sun side), sun colour, sun intensity, cloud lit, cloud shade, fog colour, fog density, ambient, exposure, env
  [-18, 0x040917, 0x0e1a33, 0x152242, 0x000000, 0, 0x2a3554, 0x0c1325, 0x0d162a, 0.0015, 0x1c2848, 1.45, 0.55],
  [-8, 0x0b193d, 0x2b3966, 0x5b4e7b, 0x000000, 0, 0x585a80, 0x252a4a, 0x252f4e, 0.0014, 0x30395c, 1.3, 0.6],
  [-2.5, 0x1d3165, 0x96779a, 0xff9868, 0xff6a3a, 0.25, 0xf3a58a, 0x5a4a6e, 0x77687f, 0.0012, 0x5e5878, 1.12, 0.7],
  [2, 0x33579e, 0xeeb08f, 0xffae6e, 0xffa05a, 2.1, 0xffd0a6, 0x8b6b80, 0xd5a78e, 0.001, 0x877887, 1.0, 0.8],
  [9, 0x3a6cc3, 0xc8d5e8, 0xffdab0, 0xffcf98, 3.0, 0xfff0da, 0xa0a8c0, 0xc5d1e2, 0.0009, 0x98a5bd, 1.0, 0.9],
  [25, 0x2d6ad8, 0xb6d6f2, 0xd6ebff, 0xfff1de, 3.6, 0xffffff, 0xb4c2da, 0xbcd3ec, 0.0008, 0xa8bcd6, 1.0, 1.0],
  [65, 0x2763d6, 0xadd1f2, 0xcee5ff, 0xfff6ea, 3.9, 0xffffff, 0xbbc7de, 0xb8d1ec, 0.0007, 0xadc3de, 1.0, 1.0],
].map(k => k.map((v, i) => (i >= 1 && i <= 4) || (i >= 6 && i <= 8) || i === 10 ? lin(v) : v));
function samplePalette(e) {
  let i = 0; while (i < KEYS.length - 2 && e > KEYS[i + 1][0]) i++;
  const A = KEYS[i], B = KEYS[i + 1], t = clamp((e - A[0]) / (B[0] - A[0]), 0, 1);
  return A.map((v, k) => Array.isArray(v) ? mixc(v, B[k], t) : lerp(v, B[k], t));
}
function realHour() { const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; }
function sunAt(hour, out) {
  const lat = 35.3 * DEG, dec = 10.5 * DEG, Hh = (hour - 12) / 24 * TAU;
  const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(Hh));
  const A = Math.atan2(Math.sin(Hh), Math.cos(Hh) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat));
  const az = A + Math.PI;
  out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  return el / DEG;
}
const sun = new THREE.DirectionalLight(0xffffff, 3);
const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a4a3c, 0.3);
function setupLights() {
  sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow); sun.shadow.bias = -0.00025; sun.shadow.normalBias = 0.035;
  const sc = sun.shadow.camera; sc.near = 1; sc.far = 700; sc.left = -Q.sdist; sc.right = Q.sdist; sc.top = Q.sdist; sc.bottom = -Q.sdist; sc.updateProjectionMatrix();
  scene.add(sun, sun.target, hemi);
  scene.fog = new THREE.FogExp2(0xbcd3ec, 0.0008);
}
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
let PAL = null;
function updateTOD(dt, force) {
  if (TOD.mode === 'real') TOD.hour = ((realHour() + TOD.offset) % 24 + 24) % 24;
  else TOD.hour = ((TOD.hour + dt * TOD.speed / 3600) % 24 + 24) % 24;
  const e = sunAt(TOD.hour, TOD.sunDir); TOD.elev = e;
  TOD.moonDir.set(-TOD.sunDir.x, Math.abs(TOD.sunDir.y) * 0.75 + 0.18, -TOD.sunDir.z + 0.25).normalize();
  const P = samplePalette(e); PAL = P;
  const u = SKY.mat.uniforms;
  u.uSunDir.value.copy(TOD.sunDir); u.uMoonDir.value.copy(TOD.moonDir);
  u.uZen.value.setRGB(...P[1]); u.uHor.value.setRGB(...P[2]); u.uHorS.value.setRGB(...P[3]); u.uSunC.value.setRGB(...mulc(P[4], 1.0));
  u.uCloudL.value.setRGB(...P[6]); u.uCloudS.value.setRGB(...P[7]); u.uTime.value = U.time.value;
  const night = smoothstep(1, -9, e); TOD.night = night; u.uNight.value = night; U.night.value = night;
  u.uGround.value.setRGB(...mulc(P[8], 0.35));
  // key light: sun by day, moon by night
  let I, col;
  if (e > -3) { TOD.lightDir.copy(TOD.sunDir); I = P[5] * smoothstep(-3, 1.5, e); col = P[4]; }
  else { TOD.lightDir.copy(TOD.moonDir); I = 0.42 * smoothstep(-3, -9, e); col = lin(0x9fb6ee); }
  sun.color.setRGB(...col); sun.intensity = I;
  U.sunC.value.setRGB(...mulc(col, I * 0.3)); U.sunW.value.copy(TOD.lightDir);
  U.amb.value.setRGB(...P[10]);
  hemi.color.setRGB(...P[1]); hemi.groundColor.setRGB(...mulc(P[8], 0.4)); hemi.intensity = 0.35;
  // fog tinted toward the sun when looking that way
  camera.getWorldDirection(_v1); _v1.y = 0; _v1.normalize();
  const f = Math.pow(Math.max(0, _v1.x * TOD.sunDir.x + _v1.z * TOD.sunDir.z) / Math.max(1e-3, Math.hypot(TOD.sunDir.x, TOD.sunDir.z)), 2) * 0.6;
  scene.fog.color.setRGB(...mixc(P[8], mixc(P[2], P[3], 0.8), f * 0.7));
  scene.fog.density = P[9];
  renderer.toneMappingExposure = P[11];
  if ('environmentIntensity' in scene) scene.environmentIntensity = P[12] * 0.85;
  FUJI.mat.uniforms.uSunC.value.setRGB(...mulc(col, I * 0.35)); FUJI.mat.uniforms.uAmb.value.setRGB(...P[10]);
  // night lighting
  const lo = smoothstep(5, -2.5, e); TOD.lightsOn = lo;
  MAT.window.emissiveIntensity = lo * 1.7; MAT.lamp.emissiveIntensity = 0.15 + lo * 5.5; MAT.sign.emissiveIntensity = 0.3 + lo * 1.4;
  if (LANTERNS.mat) LANTERNS.mat.emissiveIntensity = 0.12 + lo * 2.8;
  U.lightUp.value = lo * 0.32;
  // water & petals
  if (RIVER.mat) { const w = RIVER.mat.uniforms; w.uSunDir.value.copy(TOD.lightDir); w.uSunC.value.setRGB(...mulc(col, I * 0.35)); w.uZen.value.copy(u.uZen.value); w.uHor.value.copy(u.uHor.value); w.uBody.value.setRGB(...mulc(mixc(lin(0x1f5a58), P[10], 0.3), 0.45 + 0.4 * (1 - night))); w.uPetal.value.setRGB(...mulc(lin(0xf7c6d4), 0.25 + 0.75 * (1 - night) + lo * 0.15)); }
  if (SEA.mat) { const w = SEA.mat.uniforms; w.uSunDir.value.copy(TOD.lightDir); w.uSunC.value.setRGB(...mulc(col, I * 0.35)); w.uZen.value.copy(u.uZen.value); w.uHor.value.copy(u.uHor.value); w.uHorS.value.copy(u.uHorS.value); w.uDeep.value.setRGB(...mulc(lin(0x0d4a6e), 0.25 + 0.75 * (1 - night))); w.uShal.value.setRGB(...mulc(lin(0x2fa5a8), 0.2 + 0.8 * (1 - night))); w.uFoam.value.setRGB(...mulc(add3(P[10], mulc(col, I * 0.25)), 0.9)); }
  if (PETALS.mesh) { const w = PETALS.mesh.material.uniforms; w.uSunW.value.copy(TOD.lightDir); w.uSunC.value.setRGB(...mulc(col, I * 0.28)); w.uAmb.value.setRGB(...mulc(P[10], 0.7)); }
  // env map refresh
  if (force || Math.abs(e - SKY.lastE) > 0.7 || (U.time.value - SKY.lastT > 6 && Math.abs(e - SKY.lastE) > 0.05)) { SKY.lastE = e; SKY.lastT = U.time.value; updateEnv(); }
}

// ============================================================ shadows follow the camera, snapped to texels
function updateShadowCam() {
  const R = Q.sdist, texel = 2 * R / Q.shadow;
  const f = TOD.lightDir, right = _v1.crossVectors(f, _v3.set(0, 1, 0)).normalize(), up = _v2.crossVectors(right, f).normalize();
  const t = camera.getWorldDirection(_v3).multiplyScalar(R * 0.45).add(camera.position);
  const px = Math.round(t.dot(right) / texel) * texel, py = Math.round(t.dot(up) / texel) * texel, pz = t.dot(f);
  sun.target.position.set(0, 0, 0).addScaledVector(right, px).addScaledVector(up, py).addScaledVector(f, pz);
  sun.position.copy(sun.target.position).addScaledVector(f, 320);
  sun.target.updateMatrixWorld();
}

// ============================================================ light pool (nearest lamps become real point lights at night)
const POOL = [];
function setupLightPool() { for (let i = 0; i < 8; i++) { const L = new THREE.PointLight(0xffaa66, 0, 14, 2); L.position.set(0, -500, 0); scene.add(L); POOL.push(L); } }
let poolTick = 0;
function updateLightPool() {
  if (++poolTick % 6) return;
  const lo = TOD.lightsOn, cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
  if (lo < 0.02) { for (const L of POOL) L.intensity = 0; return; }
  camera.getWorldDirection(_v1);
  const best = [];
  for (const c of LIGHTS) {
    if (c.I <= 0) continue;
    const dx = c.x - cx, dy = c.y - cy, dz = c.z - cz, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > 90 * 90) continue;
    const ahead = (dx * _v1.x + dz * _v1.z) / Math.sqrt(d2 + 1);
    const score = d2 * (ahead < -0.2 ? 2.2 : 1);
    if (best.length < POOL.length) { best.push([score, c]); best.sort((a, b) => a[0] - b[0]); }
    else if (score < best[best.length - 1][0]) { best[best.length - 1] = [score, c]; best.sort((a, b) => a[0] - b[0]); }
  }
  POOL.forEach((L, i) => {
    const b = best[i];
    if (!b) { L.intensity = 0; return; }
    const c = b[1]; L.position.set(c.x, c.y, c.z); L.color.copy(c.c); L.distance = c.r; L.intensity = c.I * (c.xing || c.dyn ? 1 : lo);
  });
}

// ============================================================ river water with planar reflection
const RIVER = { mesh: null, mat: null, rt: null, cam: new THREE.PerspectiveCamera(), texMat: new THREE.Matrix4(), on: true, box: null };
function buildWater() {
  const L = RIVER_Z1 - RIVER_Z0, geo = new THREE.PlaneGeometry(RIVER_IN * 2 + 0.3, L, 1, 1); geo.rotateX(-Math.PI / 2);
  RIVER.rt = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType });
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { tRefl: { value: null }, uTexMat: { value: new THREE.Matrix4() }, uNormT: { value: null }, uNoise: { value: null }, uTime: { value: 0 }, uReflOn: { value: 1 }, uSunDir: { value: new THREE.Vector3() }, uSunC: { value: new THREE.Color() }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uBody: { value: new THREE.Color() }, uPetal: { value: new THREE.Color() } }]),
    vertexShader: `uniform mat4 uTexMat; varying vec4 vR; varying vec3 vW;
#include <fog_pars_vertex>
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vR = uTexMat * vec4(position, 1.0); vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`,
    fragmentShader: `uniform sampler2D tRefl, uNormT, uNoise; uniform float uTime, uReflOn; uniform vec3 uSunDir, uSunC, uZen, uHor, uBody, uPetal;
varying vec4 vR; varying vec3 vW;
#include <fog_pars_fragment>
void main() {
  vec2 p = vW.xz; float t = uTime;
  vec3 n1 = texture2D(uNormT, p * 0.3 - vec2(-0.02, 0.32) * t).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(uNormT, p * 0.1 - vec2(0.03, 0.12) * t + 0.5).xyz * 2.0 - 1.0;
  vec3 N = normalize(vec3(n1.x * 0.6 + n2.x, 5.0, n1.y * 0.6 + n2.y));
  vec3 V = normalize(cameraPosition - vW);
  float fr = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  vec3 refl = mix(uHor, uZen, pow(max(R.y, 0.0), 0.5));
  if (uReflOn > 0.5) refl = texture2D(tRefl, vR.xy / vR.w + N.xz * 0.035).rgb;
  float spec = pow(max(dot(R, uSunDir), 0.0), 380.0) * 7.0;
  float bank = smoothstep(4.0, 7.6, abs(vW.x - 80.0));
  vec2 pp = p + vec2(0.0, -t * 0.35);
  float dens = smoothstep(0.52, 0.8, texture2D(uNoise, pp * 0.05).r + bank * 0.3);
  float speck = texture2D(uNoise, pp * 0.85).a;
  float pet = smoothstep(0.5, 0.58, speck * 0.55 + dens * 0.6) * dens;
  pet = mix(pet, dens * 0.5, clamp(fwidth(speck * 30.0), 0.0, 1.0));
  vec3 col = mix(uBody, refl, fr);
  col += uSunC * spec * (1.0 - pet);
  col = mix(col, uPetal, pet);
  gl_FragColor = vec4(col, max(mix(0.72, 1.0, fr), pet));
  #include <fog_fragment>
}`,
    fog: true, transparent: true,
  });
  mat.uniforms.tRefl.value = RIVER.rt.texture; mat.uniforms.uNormT.value = T.waterN; mat.uniforms.uNoise.value = T.noise;
  const mesh = new THREE.Mesh(geo, mat); mesh.position.set(RIVER_X, WATER_Y, (RIVER_Z0 + RIVER_Z1) / 2); mesh.updateMatrixWorld();
  scene.add(mesh); RIVER.mesh = mesh; RIVER.mat = mat;
  RIVER.box = new THREE.Box3(new THREE.Vector3(RIVER_X - 10, WATER_Y - 1, RIVER_Z0), new THREE.Vector3(RIVER_X + 10, WATER_Y + 12, RIVER_Z1));
  // waterfalls
  const fallMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uNoise: { value: T.noise }, uC: U.amb },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uTime; uniform sampler2D uNoise; uniform vec3 uC; varying vec2 vUv; void main() { float n = texture2D(uNoise, vec2(vUv.x * 3.0, vUv.y * 0.6 + uTime * 0.9)).a; float a = smoothstep(0.35, 0.75, n) * 0.75 + 0.15; gl_FragColor = vec4(uC * 1.6 + 0.08, a * smoothstep(0.0, 0.15, vUv.y)); }',
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const f1 = new THREE.Mesh(new THREE.PlaneGeometry(16, 1.2), fallMat); f1.position.set(RIVER_X, 0.45, SEAWALL_Z1 + 0.05); scene.add(f1);
  const f2 = new THREE.Mesh(new THREE.PlaneGeometry(3.0, WATER_Y + 1.4 - WATER_Y), fallMat); f2.position.set(RIVER_X, WATER_Y + 0.7, RIVER_Z0 + 1.32); scene.add(f2);
}
const _plane = new THREE.Plane(), _clip = new THREE.Vector4(), _q = new THREE.Vector4(), _rp = new THREE.Vector3(), _cp = new THREE.Vector3(), _rot = new THREE.Matrix4(), _look = new THREE.Vector3(), _tgt = new THREE.Vector3(), _view = new THREE.Vector3(), _n = new THREE.Vector3(0, 1, 0), _frus = new THREE.Frustum(), _pm = new THREE.Matrix4();
function renderReflection() {
  const m = RIVER.mesh;
  if (!Q.reflect || camera.position.y < WATER_Y + 0.1) { RIVER.mat.uniforms.uReflOn.value = 0; return; }
  _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _frus.setFromProjectionMatrix(_pm);
  if (!_frus.intersectsBox(RIVER.box) || camera.position.distanceTo(_v1.set(RIVER_X, WATER_Y, clamp(camera.position.z, RIVER_Z0, RIVER_Z1))) > 260) { RIVER.mat.uniforms.uReflOn.value = 0; return; }
  RIVER.mat.uniforms.uReflOn.value = 1;
  const vc = RIVER.cam;
  _rp.set(RIVER_X, WATER_Y, (RIVER_Z0 + RIVER_Z1) / 2); _cp.setFromMatrixPosition(camera.matrixWorld);
  _rot.extractRotation(camera.matrixWorld);
  _view.subVectors(_rp, _cp); _view.reflect(_n).negate(); _view.add(_rp);
  _look.set(0, 0, -1).applyMatrix4(_rot).add(_cp);
  _tgt.subVectors(_rp, _look); _tgt.reflect(_n).negate(); _tgt.add(_rp);
  vc.position.copy(_view); vc.up.set(0, 1, 0).applyMatrix4(_rot).reflect(_n); vc.lookAt(_tgt);
  vc.far = camera.far; vc.near = camera.near; vc.updateMatrixWorld(); vc.projectionMatrix.copy(camera.projectionMatrix);
  RIVER.texMat.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  RIVER.texMat.multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse).multiply(m.matrixWorld);
  RIVER.mat.uniforms.uTexMat.value.copy(RIVER.texMat);
  _plane.setFromNormalAndCoplanarPoint(_n, _rp); _plane.applyMatrix4(vc.matrixWorldInverse);
  _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
  const pm = vc.projectionMatrix.elements;
  _q.x = (Math.sign(_clip.x) + pm[8]) / pm[0]; _q.y = (Math.sign(_clip.y) + pm[9]) / pm[5]; _q.z = -1.0; _q.w = (1.0 + pm[10]) / pm[14];
  _clip.multiplyScalar(2.0 / _clip.dot(_q));
  pm[2] = _clip.x; pm[6] = _clip.y; pm[10] = _clip.z + 1.0 - 0.003; pm[14] = _clip.w;
  vc.layers.set(0);
  m.visible = false; SEA.mesh.visible = false;
  const old = renderer.getRenderTarget();
  renderer.setRenderTarget(RIVER.rt); renderer.clear(); renderer.render(scene, vc); renderer.setRenderTarget(old);
  m.visible = true; SEA.mesh.visible = true;
}

// ============================================================ sea
const SEA = { mesh: null, mat: null };
function buildSea() {
  const geo = new THREE.PlaneGeometry(14000, 14000, 1, 1); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uNormT: { value: null }, uNoise: { value: null }, uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3() }, uSunC: { value: new THREE.Color() }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uHorS: { value: new THREE.Color() }, uDeep: { value: new THREE.Color() }, uShal: { value: new THREE.Color() }, uFoam: { value: new THREE.Color() } }]),
    vertexShader: `varying vec3 vW;
#include <fog_pars_vertex>
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`,
    fragmentShader: `uniform sampler2D uNormT, uNoise; uniform float uTime; uniform vec3 uSunDir, uSunC, uZen, uHor, uHorS, uDeep, uShal, uFoam;
varying vec3 vW;
#include <fog_pars_fragment>
float shoreZ(float x) { return 122.0 + 5.0 * sin(x * 0.011) + 2.5 * sin(x * 0.037 + 1.3); }
void main() {
  vec2 p = vW.xz; float t = uTime;
  vec3 n1 = texture2D(uNormT, p * 0.045 + vec2(0.0, 0.02) * t).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(uNormT, p * 0.13 + vec2(0.015, 0.045) * t + 0.3).xyz * 2.0 - 1.0;
  vec3 n3 = texture2D(uNormT, p * 0.5 + vec2(-0.03, 0.08) * t).xyz * 2.0 - 1.0;
  float dist = length(cameraPosition - vW), far = smoothstep(80.0, 900.0, dist);
  vec2 sl = n1.xy + n2.xy * 0.6 + n3.xy * 0.35 * (1.0 - far);
  vec3 N = normalize(vec3(sl.x, mix(3.2, 9.0, far), sl.y));
  vec3 V = normalize(cameraPosition - vW);
  float fr = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  float sideK = pow(clamp(dot(normalize(R.xz + 1e-5), normalize(uSunDir.xz + 1e-5)) * 0.5 + 0.5, 0.0, 1.0), 2.5);
  vec3 sky = mix(mix(uHor, uHorS, sideK), uZen, pow(max(R.y, 0.0), 0.45));
  float d = vW.z - shoreZ(vW.x);
  vec3 water = mix(uShal, uDeep, smoothstep(4.0, 60.0, d));
  vec3 col = mix(water, sky, fr);
  float sp = max(dot(R, uSunDir), 0.0);
  col += uSunC * (pow(sp, 900.0) * 30.0 + pow(sp, 80.0) * 1.1 * (0.5 + 0.5 * n3.x));
  float wash = 1.2 + 1.6 * sin(t * 0.55 + vW.x * 0.025);
  float edge = smoothstep(wash + 1.8, wash, d) * smoothstep(wash - 3.0, wash - 0.6, d);
  float lines = smoothstep(0.78, 0.96, sin(d * 0.42 + t * 1.25 + texture2D(uNoise, p * 0.02).r * 4.0)) * smoothstep(30.0, 3.0, d) * step(0.0, d);
  float fn = texture2D(uNoise, p * 0.35 + vec2(0.0, t * 0.08)).a;
  float foam = clamp(edge + lines * 0.55, 0.0, 1.0) * smoothstep(0.3, 0.6, fn + 0.25);
  col = mix(col, uFoam, foam * 0.9);
  float alpha = clamp(smoothstep(-0.8, 6.0, d) * 0.85 + fr * 0.3 + foam + far, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
  #include <fog_fragment>
}`,
    fog: true, transparent: true,
  });
  mat.uniforms.uNormT.value = T.waterN; mat.uniforms.uNoise.value = T.noise;
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = -1; scene.add(mesh);
  SEA.mesh = mesh; SEA.mat = mat;
  // lighthouse beam
  const bg = new THREE.ConeGeometry(9, 140, 24, 1, true); bg.translate(0, -70, 0); bg.rotateZ(Math.PI / 2);
  const bm = new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const beam = new THREE.Mesh(bg, bm); const piv = new THREE.Object3D(); piv.position.copy(LIGHTHOUSE.pos); piv.add(beam); scene.add(piv);
  LIGHTHOUSE.beam = piv; LIGHTHOUSE.mat = bm;
}
