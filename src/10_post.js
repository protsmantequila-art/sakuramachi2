// ============================================================ post-processing: bloom, god rays, lens flare, anime grade
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0.5, 0.5, 0) }, uSunCol: { value: new THREE.Color(1, 0.9, 0.7) }, uRaySteps: { value: 24 }, uRayStr: { value: 0.55 }, uSat: { value: 1.12 }, uCon: { value: 1.05 }, uVig: { value: 0.32 }, uGrain: { value: 0.022 }, uShadowT: { value: new THREE.Color(0.18, 0.2, 0.42) }, uHiT: { value: new THREE.Color(1.0, 0.96, 0.9) }, uAspect: { value: 1.7 }, uFade: { value: 0 }, uFlare: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
uniform sampler2D tDiffuse; uniform float uTime, uRaySteps, uRayStr, uSat, uCon, uVig, uGrain, uAspect, uFade, uFlare;
uniform vec3 uSun, uSunCol, uShadowT, uHiT;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float hexd(vec2 p) { p = abs(p); return max(p.x * 0.866 + p.y * 0.5, p.y); }
void main() {
  vec2 uv = vUv, dc = uv - 0.5;
  float r2 = dot(dc, dc);
  vec2 ca = dc * r2 * 0.014;
  vec3 col = vec3(texture2D(tDiffuse, uv - ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv + ca).b);
  if (any(isnan(col))) col = vec3(0.0);
  float vis = uSun.z;
  vec2 sp = uSun.xy;
  if (vis > 0.001) {
    if (uRaySteps > 0.5) {
      vec2 stepv = (uv - sp) / uRaySteps * 0.9, p = uv;
      float acc = 0.0, w = 1.0;
      for (int i = 0; i < 64; i++) {
        if (float(i) >= uRaySteps) break;
        p -= stepv;
        vec3 s = texture2D(tDiffuse, p).rgb;
        float l = smoothstep(0.78, 1.0, max(max(s.r, s.g), s.b));
        vec2 q = p - sp; q.x *= uAspect;
        acc += l * exp(-dot(q, q) * 5.0) * w; w *= 0.965;
      }
      acc /= uRaySteps;
      vec2 q0 = uv - sp; q0.x *= uAspect;
      col += uSunCol * acc * uRayStr * vis * (0.45 + exp(-length(q0) * 2.0));
    }
    vec2 axis = vec2(0.5) - sp; vec3 fl = vec3(0.0);
    for (int k = 0; k < 5; k++) {
      float c = k == 0 ? 0.55 : k == 1 ? 0.9 : k == 2 ? 1.3 : k == 3 ? 1.62 : 2.05;
      float s = k == 0 ? 0.035 : k == 1 ? 0.06 : k == 2 ? 0.025 : k == 3 ? 0.09 : 0.05;
      vec3 tint = k == 0 ? vec3(1.0, 0.55, 0.35) : k == 1 ? vec3(0.45, 0.85, 0.6) : k == 2 ? vec3(0.6, 0.6, 1.0) : k == 3 ? vec3(1.0, 0.75, 0.5) : vec3(0.5, 0.7, 1.0);
      vec2 g = uv - (sp + axis * c); g.x *= uAspect;
      float dd = k == 3 ? hexd(g) : length(g);
      fl += tint * smoothstep(s, s * 0.6, dd) * 0.05;
    }
    vec2 q = uv - sp; q.x *= uAspect;
    float streak = exp(-abs(q.y) * 140.0) * exp(-abs(q.x) * 2.2) * 0.22;
    float halo = smoothstep(0.03, 0.0, abs(length(q) - 0.32)) * 0.035;
    float leak = exp(-length(q) * 1.6) * 0.08;
    col += (fl + uSunCol * (streak + halo + leak)) * vis * uFlare;
  }
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSat);
  col = (col - 0.5) * uCon + 0.5;
  col += uShadowT * (1.0 - smoothstep(0.0, 0.5, l)) * 0.07;
  col *= mix(vec3(1.0), uHiT, smoothstep(0.45, 1.0, l));
  col *= 1.0 - uVig * smoothstep(0.08, 0.5, r2);
  col += (hash(uv * 961.3 + fract(uTime * 7.3)) - 0.5) * uGrain;
  col = mix(col, vec3(0.0), uFade);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`,
};
const POST = { composer: null, bloom: null, grade: null, fxaa: null, vis: 0, pr: 1 };
function setupComposer() {
  if (POST.composer) { POST.composer.renderTarget1.dispose(); POST.composer.renderTarget2.dispose(); POST.bloom.dispose(); }
  const pr = renderer.getPixelRatio(), w = innerWidth, h = innerHeight;
  const rt = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(w * pr)), Math.max(1, Math.floor(h * pr)), { type: THREE.HalfFloatType, samples: Q.msaa });
  const comp = new EffectComposer(renderer, rt);
  comp.renderTarget2.samples = 0;
  comp.setPixelRatio(pr); comp.setSize(w, h);
  comp.addPass(new RenderPass(scene, camera));
  POST.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42 * Q.bloom, 0.55, 0.92);
  { // a single NaN/Inf pixel would otherwise be smeared over the whole screen by the bloom blur
    const hp = POST.bloom.materialHighPassFilter, k = 'vec4 texel = texture2D( tDiffuse, vUv );';
    if (hp && hp.fragmentShader.includes(k)) { hp.fragmentShader = hp.fragmentShader.replace(k, k + '\n\t\t\tif ( any( isnan( texel ) ) || any( isinf( texel ) ) ) texel = vec4( 0.0 );\n\t\t\ttexel = clamp( texel, vec4( 0.0 ), vec4( 40.0 ) );'); hp.needsUpdate = true; }
  }
  comp.addPass(POST.bloom);
  comp.addPass(new OutputPass());
  POST.grade = new ShaderPass(GradeShader); comp.addPass(POST.grade);
  if (Q.fxaa) { POST.fxaa = new ShaderPass(FXAAShader); POST.fxaa.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr)); comp.addPass(POST.fxaa); } else POST.fxaa = null;
  POST.composer = comp; POST.pr = pr;
}
function applyFov() { camera.fov = camera.aspect < 1 ? Math.min(98, SETTINGS.fov + 14 * (1 - camera.aspect) / 0.25) : SETTINGS.fov; camera.updateProjectionMatrix(); }
function resizeAll() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h; applyFov();
  renderer.setSize(w, h, false);
  if (POST.composer) { POST.composer.setPixelRatio(renderer.getPixelRatio()); POST.composer.setSize(w, h); if (POST.fxaa) POST.fxaa.material.uniforms.resolution.value.set(1 / (w * renderer.getPixelRatio()), 1 / (h * renderer.getPixelRatio())); }
  const pr = renderer.getPixelRatio();
  RIVER.rt.setSize(Math.max(64, Math.floor(w * pr * 0.5)), Math.max(64, Math.floor(h * pr * 0.5)));
  POST.grade.uniforms.uAspect.value = w / h;
}
// sun occlusion by terrain, Fuji, buildings and tree canopies (CPU ray tests)
function fujiH(x, z) { const t = Math.hypot(x - FUJI.x, z - FUJI.z) / FUJI.r; return t < 1 ? fujiProfile(t) : -1e9; }
function rayBox(o, d, b) {
  let tmin = 0, tmax = 1e9;
  for (let a = 0; a < 3; a++) {
    const oa = a === 0 ? o.x : a === 1 ? o.y : o.z, da = a === 0 ? d.x : a === 1 ? d.y : d.z;
    if (Math.abs(da) < 1e-8) { if (oa < b[a] || oa > b[a + 3]) return false; continue; }
    let t1 = (b[a] - oa) / da, t2 = (b[a + 3] - oa) / da; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return false;
  }
  return tmax > 0;
}
function sunVisibility() {
  const o = camera.position, d = TOD.sunDir;
  if (TOD.elev < -1.5) return 0;
  for (let t = 3; t < 3600; t *= 1.13) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y > 520) break; if (y < H(x, z) || y < fujiH(x, z)) return 0; }
  for (let i = 0; i < OCCL.length; i++) if (rayBox(o, d, OCCL[i])) return 0;
  let v = 1;
  for (const s of OCC_TREES) {
    const ox = s[0] - o.x, oy = s[1] - o.y, oz = s[2] - o.z, tc = ox * d.x + oy * d.y + oz * d.z;
    if (tc < 0) continue;
    const d2 = ox * ox + oy * oy + oz * oz - tc * tc;
    if (d2 < s[3] * s[3]) { v *= 0.3; if (v < 0.03) return 0; }
  }
  return v;
}
const _sp = new THREE.Vector3();
function updatePostUniforms(dt) {
  const g = POST.grade.uniforms;
  g.uTime.value = U.time.value;
  _sp.copy(camera.position).addScaledVector(TOD.sunDir, 1000).project(camera);
  const inFront = _sp.z < 1 && camera.getWorldDirection(_v1).dot(TOD.sunDir) > 0;
  const edge = Math.max(Math.abs(_sp.x), Math.abs(_sp.y));
  let target = 0;
  if (inFront && edge < 1.4 && TOD.elev > -1.5) target = sunVisibility() * smoothstep(1.4, 0.95, edge) * smoothstep(-1.5, 3, TOD.elev);
  POST.vis += (target - POST.vis) * (1 - Math.exp(-dt * 9));
  g.uSun.value.set(_sp.x * 0.5 + 0.5, _sp.y * 0.5 + 0.5, POST.vis);
  const P = PAL;
  g.uSunCol.value.setRGB(...mulc(P[4], 0.55 + 0.25 * (1 - smoothstep(5, 25, TOD.elev))));
  g.uRaySteps.value = Q.rays; g.uRayStr.value = 0.5 + 0.4 * (1 - smoothstep(4, 30, TOD.elev));
  g.uSat.value = 1.1 + 0.06 * TOD.night; g.uVig.value = 0.3 + 0.12 * TOD.night;
  g.uShadowT.value.setRGB(0.16, 0.18, 0.42);
  g.uHiT.value.setRGB(...mixc([1, 0.97, 0.92], [1, 0.9, 0.78], 1 - smoothstep(3, 20, TOD.elev)));
  POST.bloom.strength = (0.36 + 0.22 * TOD.night) * Q.bloom;
}
