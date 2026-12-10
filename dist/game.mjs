import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

// ============================================================ utilities
const $ = id => document.getElementById(id);
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2, DEG = Math.PI / 180;
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
let rand = mulberry32(8402);
const rnd = (a = 0, b = 1) => a + (b - a) * rand();
const rint = (a, b) => Math.floor(rnd(a, b + 0.999999));
const pick = arr => arr[Math.floor(rand() * arr.length) % arr.length];
const chance = p => rand() < p;
function hash2(ix, iy) { let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x, y, oct = 4) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * vnoise(x * f + i * 17.3, y * f - i * 9.1); n += a; f *= 2.03; a *= 0.5; } return s / n; }
// tileable value noise (period L lattice cells)
function pnoise(x, y, Lx, Ly, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % Lx) + Lx) % Lx, y0 = ((iy % Ly) + Ly) % Ly, x1 = (x0 + 1) % Lx, y1 = (y0 + 1) % Ly;
  const s1 = seed * 1013, s2 = seed * 917;
  const a = hash2(x0 + s1, y0 - s2), b = hash2(x1 + s1, y0 - s2), c = hash2(x0 + s1, y1 - s2), d = hash2(x1 + s1, y1 - s2);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function pfbm(u, v, L, oct, seed, Ly) { let s = 0, a = 0.5, n = 0, lx = L, ly = Ly || L; for (let o = 0; o < oct; o++) { s += a * pnoise(u * lx, v * ly, lx, ly, seed + o * 7); n += a; a *= 0.5; lx *= 2; ly *= 2; } return s / n; }
const s2l = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
function lin(hex, k = 1) { return [s2l(((hex >> 16) & 255) / 255) * k, s2l(((hex >> 8) & 255) / 255) * k, s2l((hex & 255) / 255) * k]; }
const mulc = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = a => Math.hypot(a[0], a[1], a[2]);
const norm3 = a => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const BUILD_TABLET = false;   // set to true by the build for the iPad edition
const UA = navigator.userAgent || '';
// iPadOS Safari reports itself as a Mac; the touch points give it away
const IS_IOS = /iPad|iPhone|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const isTouch = BUILD_TABLET || IS_IOS || /[?&]touch=1/.test((globalThis.location && location.search) || '') || matchMedia('(pointer: coarse)').matches;

// ============================================================ geometry builder
function triN(a, b, d) { return norm3(cross3(sub3(b, a), sub3(d, a))); }
class Geo {
  constructor(mat) { this.mat = mat; this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  get vc() { return this.p.length / 3; }
  vert(p, n, u, v, c) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.u.push(u, v); this.c.push(c[0], c[1], c[2]); return this.p.length / 3 - 1; }
  // corners CCW seen from the front: a bottom-left, b bottom-right, c top-right, d top-left. uv=[u0,v0,u1,v1]
  quad(a, b, c, d, uv, col, n) {
    n = n || triN(a, b, d); col = col || [1, 1, 1];
    const C = Array.isArray(col[0]) ? col : null;
    const i = this.vert(a, n, uv[0], uv[1], C ? C[0] : col);
    this.vert(b, n, uv[2], uv[1], C ? C[1] : col);
    this.vert(c, n, uv[2], uv[3], C ? C[2] : col);
    this.vert(d, n, uv[0], uv[3], C ? C[3] : col);
    this.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  tri(a, b, c, ua, ub, uc, col, n) { n = n || triN(a, b, c); col = col || [1, 1, 1]; const i = this.vert(a, n, ua[0], ua[1], col); this.vert(b, n, ub[0], ub[1], col); this.vert(c, n, uc[0], uc[1], col); this.i.push(i, i + 1, i + 2); }
  // box: centre (x,z), base y0, size w (local x) h d (local z), rotated by o.ry about its centre
  box(x, y0, z, w, h, d, col, o = {}) {
    const ry = o.ry || 0, cs = Math.cos(ry), sn = Math.sin(ry), s = o.uv ?? 1, ao = o.ao ?? 1;
    const P = (lx, ly, lz) => [x + lx * cs + lz * sn, y0 + ly, z - lx * sn + lz * cs];
    const N = (nx, nz) => [nx * cs + nz * sn, 0, -nx * sn + nz * cs];
    const hw = w / 2, hd = d / 2, cb = ao === 1 ? col : mulc(col, ao), sc = [cb, cb, col, col];
    const sk = o.skip || '';
    const u0 = o.u0 || 0, v0 = o.v0 || 0;
    if (!sk.includes('f')) this.quad(P(-hw, 0, hd), P(hw, 0, hd), P(hw, h, hd), P(-hw, h, hd), [u0, v0, u0 + w * s, v0 + h * s], sc, N(0, 1));
    if (!sk.includes('k')) this.quad(P(hw, 0, -hd), P(-hw, 0, -hd), P(-hw, h, -hd), P(hw, h, -hd), [u0, v0, u0 + w * s, v0 + h * s], sc, N(0, -1));
    if (!sk.includes('r')) this.quad(P(hw, 0, hd), P(hw, 0, -hd), P(hw, h, -hd), P(hw, h, hd), [u0, v0, u0 + d * s, v0 + h * s], sc, N(1, 0));
    if (!sk.includes('l')) this.quad(P(-hw, 0, -hd), P(-hw, 0, hd), P(-hw, h, hd), P(-hw, h, -hd), [u0, v0, u0 + d * s, v0 + h * s], sc, N(-1, 0));
    if (!sk.includes('t')) this.quad(P(-hw, h, hd), P(hw, h, hd), P(hw, h, -hd), P(-hw, h, -hd), [0, 0, w * s, d * s], o.topCol || col, [0, 1, 0]);
    if (o.bottom) this.quad(P(-hw, 0, -hd), P(hw, 0, -hd), P(hw, 0, hd), P(-hw, 0, hd), [0, 0, w * s, d * s], cb, [0, -1, 0]);
  }
  // generalized tube along points (right-handed frames, outward faces)
  tube(pts, r0, r1, seg, col, o = {}) {
    const n = pts.length, base = this.vc, lens = [0];
    let total = 0;
    for (let k = 1; k < n; k++) { total += len3(sub3(pts[k], pts[k - 1])); lens.push(total); }
    const vs = o.uv ?? 1;
    let N = null; const rings = [];
    for (let k = 0; k < n; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)];
      const T = norm3(sub3(b, a));
      if (!N) { const ref = Math.abs(T[1]) < 0.98 ? [0, 1, 0] : [1, 0, 0]; N = norm3(cross3(T, ref)); }
      else { const dd = dot3(N, T); N = norm3([N[0] - T[0] * dd, N[1] - T[1] * dd, N[2] - T[2] * dd]); }
      const B = cross3(T, N);
      const t = total > 0 ? lens[k] / total : 0;
      const r = lerp(r0, r1, t) * (o.rf ? o.rf(t) : 1);
      const cc = o.colf ? o.colf(t) : col;
      rings.push({ P: pts[k], T, N: N.slice(), B, r });
      for (let j = 0; j <= seg; j++) {
        const th = j / seg * TAU, cs = Math.cos(th), sn = Math.sin(th);
        const nx = N[0] * cs + B[0] * sn, ny = N[1] * cs + B[1] * sn, nz = N[2] * cs + B[2] * sn;
        const P = pts[k];
        this.vert([P[0] + nx * r, P[1] + ny * r, P[2] + nz * r], [nx, ny, nz], j / seg * (o.uRep ?? 1), lens[k] * vs, cc);
      }
    }
    for (let k = 0; k < n - 1; k++) for (let j = 0; j < seg; j++) {
      const a = base + k * (seg + 1) + j, b = a + 1, c = a + seg + 2, d = a + seg + 1;
      this.i.push(a, b, c, a, c, d);
    }
    const cap = (R, up) => {
      const c0 = this.vert(R.P, up ? R.T : scl3(R.T, -1), 0.5, 0.5, o.capCol || col);
      const first = this.vc;
      for (let j = 0; j <= seg; j++) {
        const th = j / seg * TAU, cs = Math.cos(th), sn = Math.sin(th);
        const d = [R.N[0] * cs + R.B[0] * sn, R.N[1] * cs + R.B[1] * sn, R.N[2] * cs + R.B[2] * sn];
        this.vert(add3(R.P, scl3(d, R.r)), up ? R.T : scl3(R.T, -1), 0.5 + cs * 0.5, 0.5 + sn * 0.5, o.capCol || col);
      }
      for (let j = 0; j < seg; j++) up ? this.i.push(c0, first + j, first + j + 1) : this.i.push(c0, first + j + 1, first + j);
    };
    if (o.capTop && rings[n - 1].r > 0.001) cap(rings[n - 1], true);
    if (o.capBot && rings[0].r > 0.001) cap(rings[0], false);
  }
  cyl(x, y0, z, r0, r1, h, seg, col, o = {}) { this.tube([[x, y0, z], [x, y0 + h, z]], r0, r1, seg, col, Object.assign({ capTop: o.top !== false, capBot: !!o.bottom }, o)); }
  sphere(x, y, z, rx, ry, rz, ws, hs, col, o = {}) {
    const base = this.vc, grid = [];
    for (let iy = 0; iy <= hs; iy++) {
      const v = iy / hs, th = v * Math.PI * (o.thetaLen || 1), row = [];
      for (let ix = 0; ix <= ws; ix++) {
        const u = ix / ws, ph = u * TAU;
        const nx = -Math.cos(ph) * Math.sin(th), ny = Math.cos(th), nz = Math.sin(ph) * Math.sin(th);
        const cc = o.colf ? o.colf(ny) : col;
        row.push(this.vert([x + nx * rx, y + ny * ry, z + nz * rz], norm3([nx / rx, ny / ry, nz / rz]), u * (o.uRep ?? 1), 1 - v, cc));
      }
      grid.push(row);
    }
    for (let iy = 0; iy < hs; iy++) for (let ix = 0; ix < ws; ix++) {
      const a = grid[iy][ix + 1], b = grid[iy][ix], c = grid[iy + 1][ix], d = grid[iy + 1][ix + 1];
      if (iy !== 0 || o.thetaLen) this.i.push(a, b, d);
      if (iy !== hs - 1 || o.thetaLen) this.i.push(b, c, d);
    }
    return base;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}
// foliage card builder: extra attributes aC (card centre + phase) and aLit
class CardGeo extends Geo {
  constructor(mat) { super(mat); this.ac = []; this.al = []; }
  card(c, nrm, size, rot, canopyC, col, phase, lit, stretch = 1, up = 0.35) {
    const ref = Math.abs(nrm[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
    let ua = norm3(cross3(ref, nrm)), va = cross3(nrm, ua);
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const u2 = add3(scl3(ua, cr), scl3(va, sr)), v2 = add3(scl3(ua, -sr), scl3(va, cr));
    const hs = size / 2, vs = hs * stretch;
    const pts = [add3(add3(c, scl3(u2, -hs)), scl3(v2, -vs)), add3(add3(c, scl3(u2, hs)), scl3(v2, -vs)), add3(add3(c, scl3(u2, hs)), scl3(v2, vs)), add3(add3(c, scl3(u2, -hs)), scl3(v2, vs))];
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const i0 = this.vc;
    for (let k = 0; k < 4; k++) {
      const dn = norm3(add3(norm3(sub3(pts[k], canopyC)), [0, up, 0]));
      const nn = norm3(add3(scl3(dn, 0.82), scl3(nrm, 0.18)));
      this.vert(pts[k], nn, uvs[k][0], uvs[k][1], col);
      this.ac.push(c[0], c[1], c[2], phase); this.al.push(lit);
    }
    this.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
  build() {
    const g = super.build();
    g.setAttribute('aC', new THREE.Float32BufferAttribute(this.ac, 4));
    g.setAttribute('aLit', new THREE.Float32BufferAttribute(this.al, 1));
    return g;
  }
}
// banked static geometry, chunked so frustum culling still works
const BANK = new Map(), CH = 110;
function G(mat, x = 0, z = 0) { const k = mat + ':' + Math.floor(x / CH) + ':' + Math.floor(z / CH); let g = BANK.get(k); if (!g) { g = new Geo(mat); BANK.set(k, g); } return g; }
// local frame rotated in 90° steps (face 0:+z south, 1:+x east, 2:-z north, 3:-x west) or by any angle
function frame(cx, cy, cz, face, anyAngle) {
  const ry = anyAngle ? face : face * Math.PI / 2;
  const cs = anyAngle ? Math.cos(ry) : Math.round(Math.cos(ry)), sn = anyAngle ? Math.sin(ry) : Math.round(Math.sin(ry));
  return { cx, cy, cz, ry, cs, sn,
    p(lx, ly, lz) { return [cx + lx * cs + lz * sn, cy + ly, cz - lx * sn + lz * cs]; },
    n(nx, ny, nz) { return [nx * cs + nz * sn, ny, -nx * sn + nz * cs]; } };
}

// ============================================================ quality
const QUALITY = {
  low:    { pr: 0.8, shadow: 1024, sdist: 55, msaa: 0, rays: 0, grass: 35000, petals: 2000, reflect: false, fxaa: true, bloom: 0.8 },
  medium: { pr: 1.0, shadow: 2048, sdist: 70, msaa: 0, rays: 14, grass: 70000, petals: 3500, reflect: true, fxaa: true, bloom: 1 },
  high:   { pr: 1.5, shadow: 2048, sdist: 85, msaa: 4, rays: 26, grass: 110000, petals: 5500, reflect: true, fxaa: false, bloom: 1 },
  ultra:  { pr: 2.0, shadow: 4096, sdist: 100, msaa: 4, rays: 40, grass: 150000, petals: 8000, reflect: true, fxaa: false, bloom: 1 },
};
if (IS_IOS || BUILD_TABLET) {
  Object.assign(QUALITY.low, { pr: 0.9, grass: 30000 });
  Object.assign(QUALITY.medium, { pr: 1.25, grass: 60000 });
  Object.assign(QUALITY.high, { pr: 1.4, grass: 90000, petals: 4500 });
  Object.assign(QUALITY.ultra, { pr: 2.0, shadow: 4096, grass: 130000 });
}
// autoQ: nobody picked a quality yet → the title screen measures the frame rate and settles on one
const SETTINGS = { quality: isTouch ? 'medium' : 'high', autoQ: true, real: true, music: true, fov: 72, sens: 1, musVol: 0.55, sfxVol: 0.8, dyn: true };
try { Object.assign(SETTINGS, JSON.parse(localStorage.getItem('sakuramachi.settings') || '{}')); } catch (e) { }
function saveSettings() { try { localStorage.setItem('sakuramachi.settings', JSON.stringify(SETTINGS)); } catch (e) { } }
let Q = QUALITY[SETTINGS.quality] || QUALITY.high;

// ============================================================ renderer
const canvas = $('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
} catch (e) {
  $('ldtext').textContent = '无法创建 WebGL：请在支持 WebGL2 的浏览器中打开。';
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, Q.pr));
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.NeutralToneMapping !== undefined ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
const MAXANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(SETTINGS.fov, innerWidth / innerHeight, 0.15, 6500);
camera.layers.enable(1);
scene.add(camera);

// ---- global shader tweaks: anime-style light terminator and exponential fog
(function patchChunks() {
  const C = THREE.ShaderChunk;
  const a = 'vec3 irradiance = dotNL * directLight.color;';
  const fn = 'float animeNL( float x ) { return mix( smoothstep( 0.0, 0.32, x ), x, 0.38 ); }\n';
  if (C.lights_physical_pars_fragment.includes(a)) C.lights_physical_pars_fragment = fn + C.lights_physical_pars_fragment.replace(a, 'vec3 irradiance = animeNL( dotNL ) * directLight.color;');
  else console.warn('[sakura] anime light patch skipped');
  C.fog_fragment = `#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, clamp( fogFactor, 0.0, 1.0 ) );
#endif`;
})();
const NOFLIP = `float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
vec3 normal = normalize( vNormal );
vec3 nonPerturbedNormal = normal;`;

// shared uniforms
const U = {
  time: { value: 0 },
  wind: { value: new THREE.Vector4(0.8, 0.6, 0.5, 0) },
  sunV: { value: new THREE.Vector3(0, 1, 0) },
  sunW: { value: new THREE.Vector3(0, 1, 0) },
  sunC: { value: new THREE.Color(1, 1, 1) },
  amb: { value: new THREE.Color(0.3, 0.35, 0.45) },
  night: { value: 0 },
  lightUp: { value: 0 },
  player: { value: new THREE.Vector3() },
};
const MAT = {};
function regMat(name, m, flags = {}) { m.name = name; m.userData.flags = flags; MAT[name] = m; return m; }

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

// ============================================================ materials
const WHITE = [1, 1, 1];
function patchEmissiveByColor(m, key) {
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance *= vColor.rgb;\n#endif'); };
  m.customProgramCacheKey = () => key;
}
function makeMaterials() {
  const std = (name, p, flags) => regMat(name, new THREE.MeshStandardMaterial(p), flags);
  std('plaster', { map: T.plaster, vertexColors: true, roughness: 0.92 });
  std('siding', { map: T.siding, vertexColors: true, roughness: 0.78 });
  std('wood', { map: T.wood, vertexColors: true, roughness: 0.85 });
  std('tilewall', { map: T.tilewall, vertexColors: true, roughness: 0.66 });
  std('roof', { map: T.roof, normalMap: T.roofN, normalScale: new THREE.Vector2(1, 1), vertexColors: true, roughness: 0.42, metalness: 0.06 });
  std('paint', { vertexColors: true, roughness: 0.55 });
  std('metal', { vertexColors: true, roughness: 0.36, metalness: 0.7 });
  std('concrete', { map: T.concrete, vertexColors: true, roughness: 0.95 });
  std('stone', { map: T.granite, vertexColors: true, roughness: 0.82 });
  std('stonewall', { map: T.stonewall, normalMap: T.stonewallN, vertexColors: true, roughness: 0.9 });
  std('gravelbox', { map: T.gravel, vertexColors: true, roughness: 1 });
  std('asphaltS', { map: T.asphalt, vertexColors: true, roughness: 0.9 });
  std('paveS', { map: T.pave, vertexColors: true, roughness: 0.8 });
  std('dirtS', { map: T.dirt, vertexColors: true, roughness: 0.95 });
  std('hedge', { map: T.hedge, vertexColors: true, roughness: 0.92 });
  std('bark', { map: T.bark, vertexColors: true, roughness: 0.95 });
  std('window', { map: T.win, emissiveMap: T.winE, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.2, metalness: 0 }, { cast: false });
  std('sign', { map: T.sign, emissiveMap: T.signE, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.6 });
  std('decal', { color: 0xf3f3ef, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }, { cast: false });
  std('decalY', { color: 0xf2c53a, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }, { cast: false });
  std('decalText', { map: T.roadText, transparent: true, depthWrite: false, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }, { cast: false });
  const lamp = std('lamp', { vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.4 }, { cast: false });
  patchEmissiveByColor(lamp, 'lamp');
  MAT.decalText.renderOrder = 1;
}

// ============================================================ shared builders
// textured quad on a facade of a box W x D in frame F. side 0 front(+z) 1 right(+x) 2 back(-z) 3 left(-x); a = offset along facade
function fquad(g, F, side, W, D, a, y, w, h, uv, off = 0.03, col = WHITE) {
  const hw = w / 2; let p0, p1, p2, p3, n;
  if (side === 0) { const z = D / 2 + off; p0 = [a - hw, y, z]; p1 = [a + hw, y, z]; p2 = [a + hw, y + h, z]; p3 = [a - hw, y + h, z]; n = [0, 0, 1]; }
  else if (side === 2) { const z = -D / 2 - off; p0 = [a + hw, y, z]; p1 = [a - hw, y, z]; p2 = [a - hw, y + h, z]; p3 = [a + hw, y + h, z]; n = [0, 0, -1]; }
  else if (side === 1) { const x = W / 2 + off; p0 = [x, y, a + hw]; p1 = [x, y, a - hw]; p2 = [x, y + h, a - hw]; p3 = [x, y + h, a + hw]; n = [1, 0, 0]; }
  else { const x = -W / 2 - off; p0 = [x, y, a - hw]; p1 = [x, y, a + hw]; p2 = [x, y + h, a + hw]; p3 = [x, y + h, a - hw]; n = [-1, 0, 0]; }
  g.quad(F.p(...p0), F.p(...p1), F.p(...p2), F.p(...p3), uv, col, F.n(...n));
}
// box sticking out of a facade
function fbox(g, F, side, W, D, a, y, along, h, depth, col, off = 0) {
  let lx, lz, bw, bd;
  if (side === 0) { lx = a; lz = D / 2 + depth / 2 + off; bw = along; bd = depth; }
  else if (side === 2) { lx = a; lz = -D / 2 - depth / 2 - off; bw = along; bd = depth; }
  else if (side === 1) { lx = W / 2 + depth / 2 + off; lz = a; bw = depth; bd = along; }
  else { lx = -W / 2 - depth / 2 - off; lz = a; bw = depth; bd = along; }
  const p = F.p(lx, y, lz);
  g.box(p[0], p[1], p[2], bw, h, bd, col, { ry: F.ry });
}
// box in a frame's local coordinates (centre lx,lz; base ly)
function lbox(g, F, lx, ly, lz, w, h, d, col, o = {}) { const p = F.p(lx, ly, lz); g.box(p[0], p[1], p[2], w, h, d, col, Object.assign({}, o, { ry: F.ry + (o.ry || 0) })); }

// hip / pyramid roof with optional concave profile and upturned corners (Rx >= Rz)
function hipRoof(gR, gU, cx, ey, cz, Rx, Rz, rise, o = {}) {
  if (Rz > Rx) { const t = Rx; Rx = Rz; Rz = t; o = Object.assign({}, o, { ry: (o.ry || 0) + Math.PI / 2 }); }
  const ry = o.ry || 0, cs = Math.cos(ry), sn = Math.sin(ry);
  const P = (lx, ly, lz) => [cx + lx * cs + lz * sn, ey + ly, cz - lx * sn + lz * cs];
  const curve = o.curve || 0, lift = o.lift || 0, nu = o.nu || 2, ns = o.ns || 1, th = o.thick ?? 0.12, uvs = o.uv ?? 1;
  const col = o.col || WHITE, colU = o.colU || mulc(col, 0.45);
  const prof = s => rise * ((1 - curve) * s + curve * s * s);
  const faces = [
    (u, s) => [u * (Rx - Rz * s), Rz * (1 - s)], (u, s) => [-u * (Rx - Rz * s), -Rz * (1 - s)],
    (u, s) => [Rx - Rz * s, -u * Rz * (1 - s)], (u, s) => [-(Rx - Rz * s), u * Rz * (1 - s)],
  ];
  const slopeLen = Math.hypot(Rz, rise);
  for (let fi = 0; fi < 4; fi++) {
    const f = faces[fi], side = fi >= 2, pts = [];
    for (let j = 0; j <= ns; j++) {
      const s = j / ns, row = [];
      for (let i = 0; i <= nu; i++) { const u = -1 + 2 * i / nu, [lx, lz] = f(u, s); row.push(P(lx, prof(s) + lift * Math.pow(Math.abs(u), 4) * (1 - s) * (1 - s), lz)); }
      pts.push(row);
    }
    const nrm = (j, i) => {
      let n = cross3(sub3(pts[j][Math.min(nu, i + 1)], pts[j][Math.max(0, i - 1)]), sub3(pts[Math.min(ns, j + 1)][i], pts[Math.max(0, j - 1)][i]));
      if (len3(n) < 1e-7) n = [0, 1, 0]; n = norm3(n); return n[1] < 0 ? scl3(n, -1) : n;
    };
    const b0 = gR.vc;
    for (let j = 0; j <= ns; j++) for (let i = 0; i <= nu; i++) {
      const u = -1 + 2 * i / nu, s = j / ns, ut = side ? u * Rz * (1 - s) : u * (Rx - Rz * s);
      gR.vert(pts[j][i], nrm(j, i), ut * uvs, s * slopeLen * uvs, col);
    }
    const b1 = gU.vc;
    for (let j = 0; j <= ns; j++) for (let i = 0; i <= nu; i++) { const p = pts[j][i]; gU.vert([p[0], p[1] - th, p[2]], scl3(nrm(j, i), -1), 0, 0, colU); }
    for (let j = 0; j < ns; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, d = a + nu + 1, c = d + 1;
      const A = pts[j][i], B = pts[j][i + 1], D = pts[j + 1][i];
      const up = cross3(sub3(B, A), sub3(D, A))[1] >= 0;
      if (up) gR.i.push(b0 + a, b0 + b, b0 + c, b0 + a, b0 + c, b0 + d); else gR.i.push(b0 + a, b0 + c, b0 + b, b0 + a, b0 + d, b0 + c);
      if (up) gU.i.push(b1 + a, b1 + c, b1 + b, b1 + a, b1 + d, b1 + c); else gU.i.push(b1 + a, b1 + b, b1 + c, b1 + a, b1 + c, b1 + d);
    }
    // fascia along the eave
    for (let i = 0; i < nu; i++) {
      const A = pts[0][i], B = pts[0][i + 1], Ad = [A[0], A[1] - th, A[2]], Bd = [B[0], B[1] - th, B[2]];
      const mid = scl3(add3(A, B), 0.5), out = [mid[0] - cx, 0, mid[2] - cz];
      const n = triN(Ad, Bd, A);
      if (dot3(n, out) >= 0) gU.quad(Ad, Bd, B, A, [0, 0, 1, 1], o.colF || colU, n); else gU.quad(Bd, Ad, A, B, [0, 0, 1, 1], o.colF || colU, scl3(n, -1));
    }
  }
  if (Rx - Rz > 0.05 && o.ridge !== false) {
    const p = P(0, rise - 0.08, 0);
    gU.box(p[0], p[1], p[2], 2 * (Rx - Rz) + 0.4, 0.26, 0.36, o.colR || mulc(col, 0.7), { ry });
  }
}
// gable roof: ridge along local x (alongX) or local z
function gableRoof(F, W, D, y, rise, oh, alongX, roofCol, wallMat, wallCol, underCol) {
  const gr = G('roof', F.cx, F.cz), gw = G(wallMat, F.cx, F.cz), gu = G('paint', F.cx, F.cz);
  const hx = (alongX ? W : D) / 2, hz = (alongX ? D : W) / 2, ex = hx + oh * 0.75, ez = hz + oh;
  const yE = y - oh * rise / hz, yR = y + rise, th = 0.12;
  const L = (u, v, h) => alongX ? F.p(u, h, v) : F.p(v, h, -u);
  const sl = Math.hypot(ez, rise + (y - yE));
  const uc = underCol || lin(0x5a5048);
  // front slope (+v) and back slope (-v)
  gr.quad(L(-ex, ez, yE), L(ex, ez, yE), L(ex, 0, yR), L(-ex, 0, yR), [-ex, 0, ex, sl], roofCol);
  gr.quad(L(ex, -ez, yE), L(-ex, -ez, yE), L(-ex, 0, yR), L(ex, 0, yR), [-ex, 0, ex, sl], roofCol);
  // undersides
  gu.quad(L(ex, ez, yE - th), L(-ex, ez, yE - th), L(-ex, 0, yR - th), L(ex, 0, yR - th), [0, 0, 1, 1], uc);
  gu.quad(L(-ex, -ez, yE - th), L(ex, -ez, yE - th), L(ex, 0, yR - th), L(-ex, 0, yR - th), [0, 0, 1, 1], uc);
  // fascia boards
  gu.quad(L(-ex, ez, yE - th), L(ex, ez, yE - th), L(ex, ez, yE), L(-ex, ez, yE), [0, 0, 1, 1], uc);
  gu.quad(L(ex, -ez, yE - th), L(-ex, -ez, yE - th), L(-ex, -ez, yE), L(ex, -ez, yE), [0, 0, 1, 1], uc);
  // verge boards on gable ends
  for (const sx of [1, -1]) {
    const a = L(sx * ex, sx * ez, yE), b = L(sx * ex, 0, yR), a2 = L(sx * ex, sx * ez, yE - th), b2 = L(sx * ex, 0, yR - th);
    const c = L(sx * ex, -sx * ez, yE), c2 = L(sx * ex, -sx * ez, yE - th);
    gu.quad(a2, b2, b, a, [0, 0, 1, 1], uc, null); gu.quad(b2, c2, c, b, [0, 0, 1, 1], uc, null);
  }
  // gable wall triangles
  const s = 1;
  gw.tri(L(hx, hz, y), L(hx, -hz, y), L(hx, 0, yR), [hz * s, y * s], [-hz * s, y * s], [0, yR * s], wallCol);
  gw.tri(L(-hx, -hz, y), L(-hx, hz, y), L(-hx, 0, yR), [-hz * s, y * s], [hz * s, y * s], [0, yR * s], wallCol);
  // ridge cap
  const rp = L(0, 0, yR - 0.06);
  gu.box(rp[0], rp[1], rp[2], alongX ? 2 * ex + 0.1 : 0.34, 0.22, alongX ? 0.34 : 2 * ex + 0.1, mulc(roofCol, 0.75), { ry: F.ry });
}
// sweep a rectangular beam along a polyline in a vertical plane (dir = local x), for torii lintels
function bentBeam(g, F, len, h, d, curve, y, col, segs = 10, flare = 0) {
  const P = [], half = len / 2;
  for (let i = 0; i <= segs; i++) { const t = -1 + 2 * i / segs, x = t * half; P.push([x, y + curve * Math.pow(Math.abs(t), 2.2)]); }
  for (let i = 0; i < segs; i++) {
    const [x0, y0] = P[i], [x1, y1] = P[i + 1];
    const t0 = Math.abs(-1 + 2 * i / segs), t1 = Math.abs(-1 + 2 * (i + 1) / segs);
    const h0 = h * (1 + flare * t0), h1 = h * (1 + flare * t1), hd = d / 2;
    const A = (x, yy, z) => F.p(x, yy, z);
    // top
    g.quad(A(x0, y0 + h0, hd), A(x1, y1 + h1, hd), A(x1, y1 + h1, -hd), A(x0, y0 + h0, -hd), [0, 0, 1, 1], col);
    // bottom
    g.quad(A(x0, y0, -hd), A(x1, y1, -hd), A(x1, y1, hd), A(x0, y0, hd), [0, 0, 1, 1], col);
    // front / back
    g.quad(A(x0, y0, hd), A(x1, y1, hd), A(x1, y1 + h1, hd), A(x0, y0 + h0, hd), [0, 0, 1, 1], col);
    g.quad(A(x1, y1, -hd), A(x0, y0, -hd), A(x0, y0 + h0, -hd), A(x1, y1 + h1, -hd), [0, 0, 1, 1], col);
  }
  const [xa, ya] = P[0], [xb, yb] = P[segs], hd = d / 2, he = h * (1 + flare);
  g.quad(F.p(xa, ya, -hd), F.p(xa, ya, hd), F.p(xa, ya + he, hd), F.p(xa, ya + he, -hd), [0, 0, 1, 1], col);
  g.quad(F.p(xb, yb, hd), F.p(xb, yb, -hd), F.p(xb, yb + he, -hd), F.p(xb, yb + he, hd), [0, 0, 1, 1], col);
}
// flat quad on the ground (normal up)
function groundQuad(g, x0, x1, z0, z1, y, uv = [0, 0, 1, 1], col = WHITE) { g.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], uv, col, [0, 1, 0]); }

// ============================================================ registries
const COLL = [], SURF = [], OCCL = [], TREES = [], LIGHTS = [], INTER = [], VENDS = [], BENCHES = [];
function boxColl(x0, x1, z0, z1, y0 = -50, y1 = 200) { COLL.push({ t: 0, x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y0, y1 }); }
function circColl(x, z, r, y0 = -50, y1 = 200) { COLL.push({ t: 1, x, z, r, y0, y1 }); }
function occl(x0, x1, y0, y1, z0, z1) { OCCL.push([Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)]); }
function light(x, y, z, hex, I, r = 16) { LIGHTS.push({ x, y, z, c: new THREE.Color(hex), I, r }); }
function surf(x0, x1, z0, z1, f) { SURF.push({ x0, x1, z0, z1, f }); }
// footprint helper for frames
function frameAABB(F, W, D) { const a = F.p(-W / 2, 0, -D / 2), b = F.p(W / 2, 0, D / 2); return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2])]; }

const ASPH = '#ff0000', GRASSZ = '#00ff00', PAVE = '#0000ff', BARE = '#000000';
const FH = 2.8;
const WALLC = {
  plaster: [0xf3efe6, 0xefe7d6, 0xe6e0d4, 0xf6f1e7, 0xded6c7, 0xece0cd, 0xe5ecee, 0xf2e2d2],
  siding: [0xe1e5e6, 0xcdd3d6, 0xe9e3d6, 0xc4ccc4, 0xdad1c2, 0xb9c3cc, 0xe8d9c8, 0xd6dde6],
  wood: [0x7a5638, 0x5a3f2b, 0x8e6a4a, 0x3e2d22],
  tilewall: [0xd9cbb8, 0xc7b6a2, 0xe2d9cc, 0xb3a491],
};
const ROOFC = [0x3a434f, 0x47505d, 0x525b67, 0x2e343d, 0x5b4a44, 0x3c5a6e, 0x62656b, 0x6e4a3a, 0x2f4f5a, 0x3f4a3c];

// ============================================================ streets
const NS = [-185, -130, -60, 130, 185];              // north-south residential streets (6 m)
const EW = [{ z: -105, w: 6 }, { z: -50, w: 6 }, { z: 20, w: 8, pave: true }, { z: 55, w: 6 }];
const STREET_Z0 = -108, STREET_Z1 = 82;
function decalRect(x0, x1, z0, z1, mat = 'decal', y = TOWN_Y + 0.012) { groundQuad(G(mat, (x0 + x1) / 2, (z0 + z1) / 2), Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1), y); }
function decalTomare(cx, cz, face) {
  const F = frame(cx, TOWN_Y + 0.014, cz, face), w = 2.4, l = 3.6;
  G('decalText', cx, cz).quad(F.p(-w / 2, 0, l / 2), F.p(w / 2, 0, l / 2), F.p(w / 2, 0, -l / 2), F.p(-w / 2, 0, -l / 2), [0, 0, 1, 1], WHITE, [0, 1, 0]);
}
function lineAlong(x0, x1, z0, z1, gaps, wdt = 0.15) {
  // a line along x (z0==z1) or along z (x0==x1), interrupted by gap intervals
  const alongX = Math.abs(z1 - z0) < 1e-6, a0 = alongX ? x0 : z0, a1 = alongX ? x1 : z1;
  const segs = []; let s = a0;
  for (const [g0, g1] of gaps.sort((p, q) => p[0] - q[0])) { if (g1 <= s || g0 >= a1) continue; if (g0 > s) segs.push([s, g0]); s = Math.max(s, g1); }
  if (s < a1) segs.push([s, a1]);
  for (const [b0, b1] of segs) if (b1 - b0 > 0.5) alongX ? decalRect(b0, b1, z0 - wdt / 2, z0 + wdt / 2) : decalRect(x0 - wdt / 2, x0 + wdt / 2, b0, b1);
}
function paintStreets() {
  // residential north-south streets
  const ewGaps = EW.map(e => [e.z - e.w / 2 - 0.5, e.z + e.w / 2 + 0.5]);
  for (const x of NS) {
    zrect(x - 3, x + 3, STREET_Z0, STREET_Z1, ASPH);
    for (const s of [-1, 1]) lineAlong(x + s * 2.45, x + s * 2.45, STREET_Z0 + 3, STREET_Z1 - 1, ewGaps);
  }
  for (const e of EW) {
    const x0 = -188, x1 = 188;
    zrect(x0, RIVER_X - RIVER_OUT, e.z - e.w / 2, e.z + e.w / 2, e.pave ? PAVE : ASPH);
    zrect(RIVER_X + RIVER_OUT, x1, e.z - e.w / 2, e.z + e.w / 2, e.pave ? PAVE : ASPH);
    if (!e.pave) {
      const nsGaps = NS.map(x => [x - 3.5, x + 3.5]).concat([[-11.5, 11.5], [60, 100]]);
      for (const s of [-1, 1]) lineAlong(x0 + 2, x1 - 2, e.z + s * (e.w / 2 - 0.55), e.z + s * (e.w / 2 - 0.55), nsGaps);
      // stop lines + 止まれ where they meet the main street
      for (const sx of [-1, 1]) {
        const xs = sx * 12.2;
        decalRect(xs - 0.2 * sx, xs + 0.25 * sx, e.z - (sx < 0 ? e.w / 2 - 0.3 : 0), e.z + (sx < 0 ? 0 : e.w / 2 - 0.3));
        decalTomare(sx * 15.5, e.z + (sx < 0 ? -1.5 : 1.5), sx < 0 ? 3 : 1);
      }
    }
  }
  // alleys
  for (const [z, x0, x1] of [[-77.5, -182, 182], [-15.5, -182, 182]]) {
    for (const [a, b] of [[x0, -127], [-127, -63], [-57, -11], [11, 62], [98, 127], [133, x1]]) zrect(a, b, z - 1.5, z + 1.5, ASPH);
  }
  // main street (Wakamiya-oji style) with sidewalks
  zrect(-8, -3, STREET_Z0, 62, ASPH); zrect(3, 8, STREET_Z0, 62, ASPH); zrect(-3, 3, 51.5, 62, ASPH); zrect(-5, 5, 62, 92, ASPH);
  zrect(-11, -8, -102, 62, PAVE); zrect(8, 11, -102, 62, PAVE); zrect(-11, -5, 62, 81, PAVE); zrect(5, 11, 62, 81, PAVE);
  zrect(-16, 16, -112, -108, PAVE);
  for (const sx of [-1, 1]) { lineAlong(sx * 7.7, sx * 7.7, -104, 62, EW.map(e => [e.z - e.w / 2 - 0.3, e.z + e.w / 2 + 0.3])); lineAlong(sx * 3.3, sx * 3.3, -100, 51.5, EW.map(e => [e.z - e.w / 2 - 0.3, e.z + e.w / 2 + 0.3])); lineAlong(sx * 4.7, sx * 4.7, 62.5, 80.5, []); }
  // crosswalks across the main street
  for (const e of EW) for (const side of [-1, 1]) {
    const zc = e.z + side * (e.w / 2 + 2.2);
    for (let x = -7.8; x < 7.8; x += 0.9) { if (Math.abs(x + 0.22) < 3.1) continue; decalRect(x, x + 0.45, zc - 1.5, zc + 1.5); }
  }
  // station plaza, konbini lot, river promenades, shrine approach
  zrect(11, 40, 58, 80.2, PAVE); zrect(40, 62, 71, 80.2, ASPH); zrect(42, 60, 59, 71, PAVE);
  for (let x = 41; x < 61; x += 2.6) decalRect(x, x + 0.12, 74.5, 80);
  zrect(62, 70.4, RIVER_Z0, 82, PAVE); zrect(89.6, 98, RIVER_Z0, 82, PAVE);
  zrect(60, 62.4, RIVER_Z0, 82, GRASSZ); zrect(97.6, 100, RIVER_Z0, 82, GRASSZ);
  zrect(-2.6, 2.6, -172, -142, PAVE); zrect(-14, 14, -186, -166, PAVE); zrect(-8, 8, -206, -186, PAVE);
  zrect(-64, -48, -175, -165, PAVE);
  zrect(-60, -50, -184, -172, PAVE);
  // park
  zrect(-127, -63, 24, 52, GRASSZ);
  zg.strokeStyle = BARE; zg.lineWidth = 2.2 * ZONE.res / ZONE.size; zg.lineCap = 'round';
  const pk = (x, z) => [(x - ZONE.x0) * ZONE.res / ZONE.size, (z - ZONE.z0) * ZONE.res / ZONE.size];
  zg.beginPath(); zg.moveTo(...pk(-127, 38)); zg.bezierCurveTo(...pk(-105, 30), ...pk(-90, 46), ...pk(-63, 38)); zg.stroke();
  zg.beginPath(); zg.moveTo(...pk(-95, 24)); zg.lineTo(...pk(-98, 52)); zg.stroke();
  zcircle(-108, 44, 4.5, BARE); zcircle(-112, 33, 3.5, BARE);
  // coastal road band within the zone
  zrect(-320, 320, 89.5, 100, ASPH); zrect(-320, 320, 100, 103, PAVE);
  // railway trackside weeds
  zrect(-320, 320, 81, 83, 'rgb(0,150,0)'); zrect(-320, 320, 87, 89.5, 'rgb(0,150,0)');
  zrect(-11, 11, 81, 89.5, ASPH);
  // coastal road markings
  for (let x = -1200; x < 1200; x += 10) decalRect(x, x + 5, 94.88, 95.12);
  decalRect(-1200, 1200, 90.25, 90.4); decalRect(-1200, 1200, 99.6, 99.75);
  // main street: stop before the railway crossing
  decalRect(0.2, 4.8, 79.4, 79.8); decalRect(-4.8, -0.2, 90.9, 91.3);
  decalTomare(2.5, 76.2, 2);
}

// ============================================================ buildings
function treeSpot(x, z, kind = 'garden') { TREES.push({ x, z, kind }); }
function shrub(x, z, r, h) {
  const g = G('hedge', x, z);
  g.sphere(x, TOWN_Y + h * 0.5, z, r, h * 0.55, r, 9, 6, lin(pick([0x7fa860, 0x6c9a52, 0x8cb46a])), { uRep: 2 });
}
function potPlants(F, lx, lz) {
  const g = G('paint', F.cx, F.cz), gh = G('hedge', F.cx, F.cz);
  for (let i = 0; i < rint(1, 3); i++) {
    const p = F.p(lx + i * 0.5, 0, lz);
    g.cyl(p[0], TOWN_Y, p[2], 0.16, 0.2, 0.32, 8, lin(pick([0xb0603c, 0x8a6a4c, 0x4a6a8a])), { top: true });
    gh.sphere(p[0], TOWN_Y + 0.5, p[2], 0.24, 0.26, 0.24, 7, 5, lin(pick([0x6f9a4a, 0x88a855, 0xb4527a])));
  }
}
function kcar(x, z, ry) {
  const g = G('paint', x, z), gm = G('metal', x, z), gw = G('window', x, z);
  const col = lin(pick([0xf2efe6, 0xc9d8e6, 0xe8c9a8, 0x9fb7a2, 0xf0d6dc, 0x555a60, 0xc23a32]));
  const F = frame(x, TOWN_Y, z, ry, true);
  lbox(g, F, 0, 0.28, 0, 1.45, 0.75, 3.35, col);
  lbox(g, F, 0, 1.03, -0.25, 1.36, 0.62, 2.3, col);
  for (const [wx, wz] of [[-0.68, 1.1], [0.68, 1.1], [-0.68, -1.15], [0.68, -1.15]]) { const p = F.p(wx, 0, wz); gm.cyl(p[0], TOWN_Y + 0.3, p[2], 0.29, 0.29, 0.01, 10, lin(0x1a1a1a)); lbox(g, F, wx, 0.02, wz, 0.18, 0.56, 0.56, lin(0x1c1c1c)); }
  fquad(gw, F, 0, 1.36, 2.3, 0, 1.08, 1.2, 0.48, WIN[WI.slide], -0.25 + 0.01);
  fquad(gw, F, 2, 1.36, 2.3, 0, 1.08, 1.2, 0.48, WIN[WI.slide], 0.26 + 0.01);
  occl(x - 1.7, x + 1.7, TOWN_Y, TOWN_Y + 1.6, z - 1.7, z + 1.7);
  boxColl(x - (Math.abs(Math.sin(ry)) > 0.5 ? 1.7 : 0.75), x + (Math.abs(Math.sin(ry)) > 0.5 ? 1.7 : 0.75), z - (Math.abs(Math.sin(ry)) > 0.5 ? 0.75 : 1.7), z + (Math.abs(Math.sin(ry)) > 0.5 ? 0.75 : 1.7), -50, TOWN_Y + 1.6);
}
function acUnit(F, side, W, D, a) {
  fbox(G('paint', F.cx, F.cz), F, side, W, D, a, 0.45, 0.8, 0.6, 0.3, lin(0xe6e6e1), 0.05);
  fquad(G('window', F.cx, F.cz), F, side, W + (side % 2 ? 0.7 : 0), D + (side % 2 ? 0 : 0.7), a, 0.48, 0.55, 0.52, WIN[WI.ac], 0.01);
}
// a standard Japanese house / shop / apartment, local frame F at footprint centre (ground level)
const DOORS = [];   // residential front doors (x, z in front of the door; outward normal)
function buildHouse(F, W, D, o) {
  const floors = o.floors, wallH = floors * FH, y0 = 0.45, top = y0 + wallH;
  const wm = o.wallMat, wc = lin(o.wallCol), gW = G('window', F.cx, F.cz), gP = G('paint', F.cx, F.cz);
  lbox(G('concrete', F.cx, F.cz), F, 0, 0, 0, W + 0.08, y0, D + 0.08, lin(0xb9b6ae));
  lbox(G(wm, F.cx, F.cz), F, 0, y0, 0, W, wallH, D, wc, { uv: wm === 'siding' || wm === 'wood' || wm === 'tilewall' ? 0.5 : 0.6, ao: 0.76 });
  const trim = lin(o.trim || pick([0x6b5a4a, 0x8a8f94, 0x3d3a36, 0xe9e6de]));
  if (floors > 1) lbox(gP, F, 0, y0 + FH - 0.06, 0, W + 0.1, 0.14, D + 0.1, trim);
  // ground floor front: door or shop
  const shop = o.shop;
  if (shop) buildShopFront(F, W, D, shop);
  else {
    const da = rnd(-W / 2 + 1.0, -W / 2 + 2.0) * (chance(0.5) ? 1 : -1);
    fquad(gW, F, 0, W, D, da, y0, 0.95, 2.05, WIN[pick([WI.doorWood, WI.doorAlu])]);
    { const dp = F.p(da, 0, D / 2 + 0.75), dn = F.n(0, 0, 1); DOORS.push({ x: dp[0], z: dp[2], nx: dn[0], nz: dn[2] }); }
    fbox(gP, F, 0, W, D, da, y0 + 2.25, 1.5, 0.08, 0.75, lin(0x5d5a55));
    LIGHTS.push(...[]);
    for (let k = 0; k < 2; k++) {
      const a = da > 0 ? da - 2.0 - k * 2.2 : da + 2.0 + k * 2.2;
      if (Math.abs(a) < W / 2 - 0.8) fquad(gW, F, 0, W, D, a, y0 + 0.9, 1.6, 1.15, WIN[pick([WI.slideLit, WI.slide, WI.slide2Lit, WI.slide2])]);
    }
    if (chance(0.6)) potPlants(F, da + (da > 0 ? -1.4 : 0.6), D / 2 + 0.4);
  }
  // windows on all floors and sides
  const sides = [[0, W], [1, D], [2, W], [3, D]];
  for (const [side, len] of sides) {
    const n = Math.max(1, Math.floor((len - 1.2) / 2.5));
    for (let f = shop || side === 0 ? 1 : 0; f < floors; f++) {
      for (let k = 0; k < n; k++) {
        if (chance(side === 0 ? 0.1 : 0.3)) continue;
        const a = -len / 2 + (k + 0.5) * len / n + rnd(-0.15, 0.15);
        const small = side !== 0 && chance(0.4), balcony = side === 0 && f > 0 && o.balcony && k === Math.floor(n / 2);
        const ww = small ? 0.75 : balcony ? 1.8 : rnd(1.3, 1.75), wh = small ? 0.75 : balcony ? 1.95 : 1.15;
        const yb = y0 + f * FH + (small ? 1.4 : balcony ? 0.12 : 0.92);
        const cell = small ? (chance(0.45) ? WI.frostLit : WI.frost) : balcony ? pick([WI.balcLit, WI.balc]) : o.style === 'machiya' && f > 0 ? WI.koshi : pick([WI.slideLit, WI.slide, WI.slide2Lit, WI.slide2, WI.slideLit]);
        fquad(gW, F, side, W, D, a, yb, ww, wh, WIN[cell]);
        if (!balcony) fbox(gP, F, side, W, D, a, yb - 0.06, ww + 0.12, 0.06, 0.1, lin(0x9a9ea3));
        if (!small && !balcony && chance(0.5)) fbox(gP, F, side, W, D, a, yb + wh + 0.1, ww + 0.35, 0.05, 0.42, mulc(lin(o.roofCol), 1.1));
        if (balcony) {
          fbox(G('concrete', F.cx, F.cz), F, side, W, D, a, yb - 0.18, 2.6, 0.16, 1.0, lin(0xcfccc4));
          fbox(gP, F, side, W, D, a, yb - 0.02, 2.6, 1.0, 0.05, lin(0xdedbd2), 0.95);
          if (chance(0.45)) fbox(gP, F, side, W, D, a + rnd(-0.6, 0.6), yb + 0.45, 1.1, 0.75, 0.06, lin(pick([0xf3e3c8, 0xd8e6f2, 0xf2d0da, 0xf7f0d8])), 1.0);
        }
      }
    }
  }
  if (!o.noAC && chance(0.8)) acUnit(F, pick([1, 3]), W, D, rnd(-D / 2 + 1, D / 2 - 1));
  // gutters / downpipes
  for (const sx of [-1, 1]) { const p = F.p(sx * (W / 2 + 0.06), 0, D / 2 + 0.06); gP.box(p[0], TOWN_Y + 0.2, p[2], 0.08, top, 0.08, lin(0x8c8478), { ry: F.ry }); }
  // roof
  const rc = lin(o.roofCol), oh = o.flatRoof ? 0 : rnd(0.5, 0.7);
  if (o.flatRoof) {
    lbox(G('concrete', F.cx, F.cz), F, 0, top, 0, W + 0.1, 0.5, D + 0.1, lin(0xcac6bd));
  } else if (o.roof === 'gable') {
    const alongX = W >= D, half = (alongX ? D : W) / 2, slope = rnd(0.36, 0.48);
    gableRoof(F, W, D, top, half * slope, oh, alongX, rc, wm, wc);
  } else {
    const slope = rnd(0.36, 0.46), Rz = Math.min(W, D) / 2 + oh;
    const p = F.p(0, top - oh * slope, 0);
    hipRoof(G('roof', F.cx, F.cz), gP, p[0], p[1], p[2], W / 2 + oh, D / 2 + oh, Rz * slope, { ry: F.ry, col: rc, colU: lin(0x564c44), nu: 1, ns: 1, thick: 0.12 });
  }
  const bb = frameAABB(F, W + 0.2, D + 0.2);
  boxColl(bb[0], bb[1], bb[2], bb[3]);
  occl(bb[0], bb[1], TOWN_Y, TOWN_Y + top + 2.5, bb[2], bb[3]);
}
const SHOPS = ['cafe', 'wagashi', 'ramen', 'sushi', 'flower', 'books', 'sake', 'yaoya', 'pharm', 'tofu', 'photo', 'cycle', 'barber', 'tea', 'izakaya', 'amami', 'toy', 'stationery', 'souvenir', 'soba', 'bakery', 'fish', 'clinic', 'estate', 'kimono', 'dango'];
const SHOP_V = { cafe: 'coffee', ramen: 'ramen', sake: 'sake', tea: 'tea', dango: 'dango', soba: 'soba', pharm: 'kusuri', souvenir: 'omiyage', sushi: 'sushi', books: 'hon', izakaya: 'sake', amami: 'dango' };
const SHOP_N = { ramen: 'ramen', soba: 'soba', amami: 'amami', izakaya: 'sake', tea: 'tea', sushi: 'sushi', dango: 'dango', wagashi: 'plain', sake: 'sake', souvenir: 'plain' };
let shopIdx = 0;
const SHOPDOORS = [];   // the noren doorway of each shop (x, z just outside; outward normal)
function buildShopFront(F, W, D, kind) {
  const gW = G('window', F.cx, F.cz), gS = G('sign', F.cx, F.cz), gP = G('paint', F.cx, F.cz);
  { // no rnd() here: the town's random sequence must stay as it was
    const fp = F.p((hash2(Math.round(F.cx * 7), Math.round(F.cz * 7)) - 0.5) * W / 2, 0, D / 2 + 0.75), fn = F.n(0, 0, 1); SHOPFRONTS.push({ x: fp[0], z: fp[2], nx: fn[0], nz: fn[2], kind }); }
  const open = SHOP_N[kind];
  // storefront glass or shutter
  const nPanels = Math.max(1, Math.round((W - 1) / 2.4)), pw = (W - 0.6) / nPanels;
  const shut = chance(0.12);
  for (let i = 0; i < nPanels; i++) fquad(gW, F, 0, W, D, -W / 2 + 0.3 + (i + 0.5) * pw, 0.45, pw - 0.05, 2.35, WIN[shut ? WI.shutter : open && i === Math.floor(nPanels / 2) ? WI.koshiLit : pick([WI.shopGlass, WI.shopGlass, WI.doorWood])]);
  // noren in the doorway
  if (open && !shut) { const a = -W / 2 + 0.3 + (Math.floor(nPanels / 2) + 0.5) * pw; fquad(gS, F, 0, W, D, a, 1.55, Math.min(pw - 0.2, 1.8), 1.15, SIGN['n_' + open], 0.12); }
  { const a = -W / 2 + 0.3 + (Math.floor(nPanels / 2) + 0.5) * pw, dp = F.p(a, 0, D / 2 + 0.7), dn = F.n(0, 0, 1); SHOPDOORS.push({ x: dp[0], z: dp[2], nx: dn[0], nz: dn[2], kind, open: !!(open && !shut) }); }
  // awning
  const aw = pick(['aw_red', 'aw_green', 'aw_blue', 'aw_brown']);
  const yA = 2.95, out = 1.1, drop = 0.5, uv = SIGN[aw];
  const A = F.p(-W / 2 + 0.2, yA, D / 2 + 0.02), B = F.p(W / 2 - 0.2, yA, D / 2 + 0.02), C = F.p(W / 2 - 0.2, yA - drop, D / 2 + out), Dd = F.p(-W / 2 + 0.2, yA - drop, D / 2 + out);
  if (chance(0.7)) {
    gS.quad(Dd, C, B, A, uv, WHITE);
    gS.quad(A, B, C, Dd, uv, mulc(WHITE, 0.6));
    const Ed = F.p(-W / 2 + 0.2, yA - drop - 0.25, D / 2 + out), Fd = F.p(W / 2 - 0.2, yA - drop - 0.25, D / 2 + out);
    gS.quad(Ed, Fd, C, Dd, [uv[0], uv[1], uv[2], uv[1] + (uv[3] - uv[1]) * 0.2], WHITE);
  }
  // signboard
  lbox(gP, F, 0, 3.1, D / 2 + 0.12, W * 0.86, 0.78, 0.2, lin(0x2c2622));
  fquad(gS, F, 0, W, D, 0, 3.16, W * 0.82, 0.66, SIGN['s_' + kind], 0.235);
  // projecting vertical sign
  const v = SHOP_V[kind];
  if (v && chance(0.75)) {
    const sx = chance(0.5) ? 1 : -1, p = F.p(sx * (W / 2 - 0.5), 0, D / 2 + 0.45);
    const Fv = frame(p[0], TOWN_Y, p[2], (F.ry / (Math.PI / 2) + 1) % 4);
    lbox(gP, Fv, 0, 3.9, 0, 0.62, 2.0, 0.12, lin(0x333333));
    fquad(gS, Fv, 0, 0.62, 0.12, 0, 3.95, 0.52, 1.9, SIGN['v_' + v], 0.012);
    fquad(gS, Fv, 2, 0.62, 0.12, 0, 3.95, 0.52, 1.9, SIGN['v_' + v], 0.012);
  }
  if (kind === 'izakaya' || kind === 'ramen' || kind === 'soba' || kind === 'dango') { const p = F.p(-W / 2 + 0.6, 0, D / 2 + 0.35), q = F.p(W / 2 - 0.6, 0, D / 2 + 0.35); LANTERN_SPOTS.push([p[0], TOWN_Y + 2.5, p[2], 1], [q[0], TOWN_Y + 2.5, q[2], 1]); }
  const lp = F.p(0, 0, D / 2 + 1.2); light(lp[0], TOWN_Y + 2.6, lp[2], 0xffc58a, 7, 9);
}
const LANTERN_SPOTS = [];   // x, y, z, red(1)/white(0)
function machiyaPent(F, W, D, y, col) {
  // small tiled pent roof (hisashi) along the front between floors
  const g = G('roof', F.cx, F.cz), gu = G('paint', F.cx, F.cz);
  const a = F.p(-W / 2 - 0.1, y + 0.45, D / 2), b = F.p(W / 2 + 0.1, y + 0.45, D / 2), c = F.p(W / 2 + 0.1, y, D / 2 + 0.95), d = F.p(-W / 2 - 0.1, y, D / 2 + 0.95);
  g.quad(d, c, b, a, [-W / 2, 0, W / 2, 1.05], col);
  gu.quad(a, b, [c[0], c[1] - 0.08, c[2]], [d[0], d[1] - 0.08, d[2]], [0, 0, 1, 1], lin(0x3a2a1e));
}
// lot filling
function buildLot(L) {
  const F0 = frame(L.cx, TOWN_Y, L.cz, L.face);
  const kind = L.kind;
  if (kind === 'parking') {
    zrectF(F0, -L.w / 2, L.w / 2, -L.d / 2, L.d / 2, ASPH);
    for (let i = 0; i < 3; i++) if (chance(0.6)) { const p = F0.p(-L.w / 2 + 2.2 + i * 2.6, 0, 0); kcar(p[0], p[2], F0.ry + (chance(0.5) ? 0 : Math.PI)); }
    if (chance(0.5)) { const p = F0.p(L.w / 2 - 0.8, 0, L.d / 2 - 0.7); VENDS.push({ x: p[0], z: p[2], face: L.face, v: rint(0, 2) }); }
    return;
  }
  if (kind === 'garden') {
    zrectF(F0, -L.w / 2, L.w / 2, -L.d / 2, L.d / 2, 'rgb(0,200,0)');
    for (let i = 0; i < 4; i++) { const p = F0.p(rnd(-L.w / 2 + 1, L.w / 2 - 1), 0, rnd(-L.d / 2 + 1, L.d / 2 - 1)); shrub(p[0], p[2], rnd(0.5, 1.1), rnd(0.8, 1.6)); }
    const p = F0.p(0, 0, rnd(-1, 1)); treeSpot(p[0], p[2], chance(0.5) ? 'sakuraS' : 'garden');
    return;
  }
  const shop = kind === 'shop' || kind === 'machiya' ? (L.shopKind || SHOPS[(shopIdx++) % SHOPS.length]) : null;
  const apt = kind === 'apartment';
  const setback = shop ? rnd(0.15, 0.4) : apt ? rnd(2, 3) : rnd(1.6, 3.2);
  const W = Math.min(L.w - (shop ? 0.6 : rnd(1.3, 2.2)), apt ? 15 : 12.5);
  const D = Math.min(L.d - setback - 1.2, apt ? 9 : rnd(7.5, 10.5));
  if (W < 4 || D < 4) return;
  const cz = L.d / 2 - setback - D / 2, cx = shop ? 0 : rnd(-1, 1) * Math.max(0, (L.w - W) / 2 - 0.6);
  const p = F0.p(cx, 0, cz), F = frame(p[0], TOWN_Y, p[2], L.face);
  const machiya = kind === 'machiya';
  const wm = machiya ? (chance(0.6) ? 'wood' : 'plaster') : apt ? pick(['tilewall', 'siding', 'plaster']) : pick(['plaster', 'plaster', 'siding', 'siding', 'tilewall', 'wood']);
  const o = {
    floors: apt ? rint(2, 3) : shop ? 2 : chance(0.72) ? 2 : 1, wallMat: wm, wallCol: pick(WALLC[wm]), roofCol: machiya ? pick([0x3a3f47, 0x2f343c]) : pick(ROOFC),
    roof: apt ? 'hip' : chance(0.55) ? 'gable' : 'hip', shop, style: machiya ? 'machiya' : 'modern', balcony: !shop && chance(0.45), flatRoof: apt && chance(0.4), noAC: machiya,
  };
  if (machiya) { o.roof = 'gable'; o.trim = 0x3a2a1e; }
  // yard paint
  zrectF(F0, -L.w / 2, L.w / 2, -L.d / 2, L.d / 2, chance(0.5) ? 'rgb(0,90,0)' : BARE);
  if (!shop) zrectF(F0, -L.w / 2 + 0.2, L.w / 2 - 0.2, L.d / 2 - setback, L.d / 2, PAVE);
  else zrectF(F0, -L.w / 2, L.w / 2, L.d / 2 - setback - 0.2, L.d / 2, PAVE);
  buildHouse(F, W, D, o);
  if (machiya) machiyaPent(F, W, D, 0.45 + FH - 0.25, lin(o.roofCol));
  if (apt) {
    // external corridor + stairs on the front for apartments
    const gc = G('concrete', F.cx, F.cz), gp = G('paint', F.cx, F.cz), gW = G('window', F.cx, F.cz);
    for (let f = 1; f < o.floors; f++) {
      lbox(gc, F, 0, 0.45 + f * FH - 0.2, D / 2 + 0.7, W, 0.2, 1.4, lin(0xd3d0c8));
      lbox(gp, F, 0, 0.45 + f * FH, D / 2 + 1.38, W, 1.05, 0.06, lin(0xe4e1d8));
      for (let k = 0; k < Math.floor(W / 3); k++) fquad(gW, F, 0, W, D, -W / 2 + 1.5 + k * 3, 0.45 + f * FH, 0.85, 2.0, WIN[WI.aptDoor]);
    }
    for (let k = 0; k < Math.floor(W / 3); k++) fquad(gW, F, 0, W, D, -W / 2 + 1.5 + k * 3, 0.45, 0.85, 2.0, WIN[WI.aptDoor]);
    lbox(gc, F, W / 2 + 0.7, 0, D / 2 - 1.5, 1.2, 0.45 + FH * (o.floors - 1), 3.2, lin(0xcfccc4), { ao: 0.8 });
    const lp = F.p(0, 0, D / 2 + 0.8); light(lp[0], TOWN_Y + FH + 2.6, lp[2], 0xe8f0ff, 5, 8);
  }
  // front wall / hedge with gate
  if (!shop && setback > 1.4) {
    const fz = L.d / 2 - 0.08, gate = rnd(-W / 2 + 0.8, W / 2 - 0.8) + cx, gw = 1.6;
    const hedge = chance(0.35);
    const seg = (a0, a1) => {
      if (a1 - a0 < 0.3) return;
      const mid = (a0 + a1) / 2, q = F0.p(mid, 0, fz);
      if (hedge) { G('hedge', q[0], q[2]).box(q[0], TOWN_Y, q[2], a1 - a0, 1.15, 0.6, lin(0xa9c48a), { ry: F0.ry, uv: 0.7, ao: 0.7 }); }
      else { G('concrete', q[0], q[2]).box(q[0], TOWN_Y, q[2], a1 - a0, 1.2, 0.14, lin(0xc9c3b6), { ry: F0.ry, uv: 1, ao: 0.82 }); }
      const bb = frame(q[0], 0, q[2], L.face), e0 = bb.p(-(a1 - a0) / 2, 0, -0.3), e1 = bb.p((a1 - a0) / 2, 0, 0.3);
      boxColl(Math.min(e0[0], e1[0]), Math.max(e0[0], e1[0]), Math.min(e0[2], e1[2]), Math.max(e0[2], e1[2]), -50, TOWN_Y + 1.2);
    };
    seg(-L.w / 2 + 0.3, gate - gw / 2); seg(gate + gw / 2, L.w / 2 - 0.3);
    if (chance(0.25)) { const q = F0.p(gate + (chance(0.5) ? 2.2 : -2.2), 0, L.d / 2 - setback / 2); if (setback > 2.6 && Math.abs(q[0] - F.cx) < 99) kcar(q[0], q[2], F0.ry + Math.PI / 2); }
  }
  if (!shop && chance(0.4)) { const q = F0.p(rnd(-L.w / 2 + 1, L.w / 2 - 1), 0, -L.d / 2 + 1.2); treeSpot(q[0], q[2], chance(0.3) ? 'sakuraS' : 'garden'); }
}
function zrectF(F, x0, x1, z0, z1, col) { const a = F.p(x0, 0, z0), b = F.p(x1, 0, z1); zrect(a[0], b[0], a[2], b[2], col); }

// blocks between streets
const BLOCK_X = [[-182, -133], [-127, -63], [-57, -11], [11, 62], [98, 127], [133, 182]];
const BLOCK_Z = [[-102, -53], [-47, 16], [24, 52], [58, 82]];
function placeRow(x0, x1, zEdge, depth, face, opts = {}) {
  // lots along x from x0..x1, front edge at zEdge facing `face` (0 south / 2 north)
  let x = x0;
  while (x1 - x > 5) {
    const kindR = opts.kind ? opts.kind() : null;
    let w = kindR === 'shop' || kindR === 'machiya' ? rnd(7, 9.5) : kindR === 'apartment' ? rnd(15, 18) : rnd(9.5, 13);
    if (x1 - x - w < 6) w = x1 - x;
    const cz = face === 2 ? zEdge + depth / 2 : zEdge - depth / 2;
    buildLot({ cx: x + w / 2, cz, w, d: depth, face, kind: kindR || 'house', shopKind: opts.shopKind });
    x += w;
  }
}
function placeCol(z0, z1, xEdge, depth, face, opts = {}) {
  let z = z0;
  while (z1 - z > 5) {
    const kindR = opts.kind ? opts.kind() : null;
    let w = kindR === 'shop' || kindR === 'machiya' ? rnd(7, 9.5) : rnd(9.5, 13);
    if (z1 - z - w < 6) w = z1 - z;
    const cx = face === 1 ? xEdge - depth / 2 : xEdge + depth / 2;
    buildLot({ cx, cz: z + w / 2, w, d: depth, face, kind: kindR || 'house' });
    z += w;
  }
}
const resKind = () => { const r = rand(); return r < 0.07 ? 'parking' : r < 0.11 ? 'garden' : r < 0.22 ? 'apartment' : 'house'; };
const shopKind = () => chance(0.35) ? 'machiya' : 'shop';
function buildTown() {
  for (const [bx0, bx1] of BLOCK_X) for (const [bz0, bz1] of BLOCK_Z) {
    if (bx0 === -127 && bz0 === 24) continue;          // park
    if (bx0 === 11 && bz0 === 58) continue;            // station plaza
    let x0 = bx0, x1 = bx1, z0 = bz0, z1 = bz1;
    const nearMain = bx1 === -11 || bx0 === 11, nearRiver = bx1 === 62 || bx0 === 98;
    // column facing the main street (shops) or the river (houses)
    if (nearMain && bz0 !== 58) {
      if (bx1 === -11) { placeCol(z0, z1, -11, 13, 1, { kind: shopKind }); x1 -= 13; }
      else { placeCol(z0, z1, 11, 13, 3, { kind: shopKind }); x0 += 13; }
    }
    if (nearRiver && bz0 !== 58) {
      if (bx1 === 62) { placeCol(z0, z1, 62, 12, 1, { kind: resKind }); x1 -= 12; }
      else { placeCol(z0, z1, 98, 12, 3, { kind: resKind }); x0 += 12; }
    }
    const depth = z1 - z0;
    const northKind = bz0 === 24 ? shopKind : bz0 === -102 && Math.abs((x0 + x1) / 2) < 70 ? shopKind : resKind;
    const southKind = bz1 === 16 ? shopKind : resKind;
    if (depth >= 45) {
      const m = (z0 + z1) / 2, h = (m - 1.5 - z0) / 2;
      placeRow(x0, x1, z0, h, 2, { kind: northKind }); placeRow(x0, x1, m - 1.5, h, 0, { kind: resKind });
      placeRow(x0, x1, m + 1.5, h, 2, { kind: resKind }); placeRow(x0, x1, z1, h, 0, { kind: southKind });
    } else if (depth >= 26) {
      placeRow(x0, x1, z0, depth / 2, 2, { kind: northKind }); placeRow(x0, x1, z1, depth / 2, 0, { kind: southKind });
    } else {
      placeRow(x0, x1, z0, 13, 2, { kind: northKind });
      for (let x = x0 + 4; x < x1 - 3; x += rnd(6, 11)) treeSpot(x, rnd(z0 + 16, z1 - 3), chance(0.3) ? 'sakuraS' : 'garden');
    }
  }
  // outskirts: scattered houses toward the hills
  for (let i = 0; i < 26; i++) {
    const sx = chance(0.5) ? 1 : -1, x = sx * rnd(196, 232), z = rnd(-95, 70);
    if (H(x, z) > TOWN_Y + 0.6) continue;
    buildLot({ cx: x, cz: z, w: 12, d: 13, face: sx > 0 ? 3 : 1, kind: chance(0.25) ? 'garden' : 'house' });
  }
  buildKonbini(); buildSento();
}
function buildKonbini() {
  const F = frame(51, TOWN_Y, 65, 0), W = 18, D = 12;
  const gc = G('concrete', 51, 65), gp = G('paint', 51, 65), gw = G('window', 51, 65), gs = G('sign', 51, 65);
  lbox(G('plaster', 51, 65), F, 0, 0, 0, W, 4.4, D, lin(0xf2f2ee), { ao: 0.85 });
  lbox(gp, F, 0, 4.4, 0, W + 0.3, 0.5, D + 0.3, lin(0xe9e9e4));
  for (let i = 0; i < 6; i++) fquad(gw, F, 0, W, D, -W / 2 + 1.5 + i * 3, 0.15, 2.9, 2.85, WIN[WI.konbini]);
  lbox(gp, F, 0, 3.05, D / 2 + 0.35, W + 0.2, 1.05, 0.7, lin(0xffffff));
  fquad(gs, F, 0, W + 0.2, D + 0.7, 0, 3.1, W, 0.95, SIGN.konbini, 0.012);
  boxColl(42 - 0.2, 60 + 0.2, 59 - 0.2, 71 + 0.2); occl(42, 60, TOWN_Y, TOWN_Y + 5, 59, 71);
  light(51, TOWN_Y + 3, 72.5, 0xf2f6ff, 18, 14); light(44, TOWN_Y + 3, 72.5, 0xf2f6ff, 10, 12);
  VENDS.push({ x: 41.2, z: 70.4, face: 0, v: 1 });
}
function buildSento() {
  const cx = 112, cz = 33, F = frame(cx, TOWN_Y, cz, 2), W = 16, D = 13;
  zrect(99, 126, 24.5, 48, BARE); zrect(104, 120, 24.5, 26.5, PAVE);
  lbox(G('concrete', cx, cz), F, 0, 0, 0, W + 0.1, 0.6, D + 0.1, lin(0xb9b6ae));
  lbox(G('plaster', cx, cz), F, 0, 0.6, 0, W, 4.6, D, lin(0xf1ece0), { ao: 0.8 });
  lbox(G('wood', cx, cz), F, 0, 0.6, 0, W + 0.04, 1.2, D + 0.04, lin(0x6b4a30), { uv: 0.5 });
  const p = F.p(0, 5.2, 0);
  hipRoof(G('roof', cx, cz), G('paint', cx, cz), p[0], p[1], p[2], W / 2 + 1.3, D / 2 + 1.3, 3.4, { ry: F.ry, col: lin(0x3a414b), colU: lin(0x4a3a2a), curve: 0.55, lift: 0.5, nu: 8, ns: 5, thick: 0.18 });
  const gw = G('window', cx, cz), gs = G('sign', cx, cz);
  fquad(gw, F, 0, W, D, -2.4, 0.6, 2.2, 2.2, WIN[WI.koshiLit]); fquad(gw, F, 0, W, D, 2.4, 0.6, 2.2, 2.2, WIN[WI.koshiLit]);
  fquad(gs, F, 0, W, D, -2.4, 1.55, 1.8, 1.2, SIGN.n_yu, 0.1); fquad(gs, F, 0, W, D, 2.4, 1.55, 1.8, 1.2, SIGN.n_yuw, 0.1);
  lbox(G('paint', cx, cz), F, 0, 3.45, D / 2 + 0.12, 5.2, 1.05, 0.18, lin(0x2a201a));
  fquad(gs, F, 0, W, D, 0, 3.5, 4.8, 0.95, SIGN.sento, 0.22);
  for (let i = 0; i < 4; i++) fquad(gw, F, (i % 2) ? 1 : 3, W, D, -3 + (i >> 1) * 6, 3.2, 1.6, 0.9, WIN[WI.frostLit]);
  // chimney
  const c = F.p(4, 0, -D / 2 - 2.2);
  G('concrete', c[0], c[2]).cyl(c[0], TOWN_Y, c[2], 0.85, 0.6, 22, 14, lin(0xd5cfc4), { uv: 1 });
  G('paint', c[0], c[2]).cyl(c[0], TOWN_Y + 21.2, c[2], 0.66, 0.64, 0.8, 14, lin(0x4a4a4a));
  const s = frame(c[0], TOWN_Y, c[2], 2);
  fquad(G('sign', c[0], c[2]), s, 0, 1.3, 1.3, 0, 12.5, 0.7, 4.2, SIGN.sentoChim, 0.08);
  circColl(c[0], c[2], 1.0);
  boxColl(cx - W / 2 - 0.3, cx + W / 2 + 0.3, cz - D / 2 - 0.3, cz + D / 2 + 0.3); occl(cx - W / 2, cx + W / 2, TOWN_Y, TOWN_Y + 9, cz - D / 2, cz + D / 2);
  light(cx, TOWN_Y + 2.8, cz + D / 2 + 1.5, 0xffc78a, 12, 10);
}

// ============================================================ utility poles & wires
const WIRE = [];  // polylines for the wire mesh
function catenary(a, b, sag, n = 10) { const pts = []; for (let i = 0; i <= n; i++) { const t = i / n; pts.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)]); } return pts; }
function utilityPole(x, z, armDir, lamp) {
  const g = G('concrete', x, z), gp = G('paint', x, z), gm = G('metal', x, z);
  g.cyl(x, TOWN_Y, z, 0.17, 0.12, 11, 10, lin(0xc8c4bb), { uv: 1 });
  const ax = armDir === 'x';
  for (const [h, l] of [[10.2, 1.8], [9.4, 1.4]]) gp.box(x, TOWN_Y + h, z, ax ? l : 0.1, 0.1, ax ? 0.1 : l, lin(0x6b6b66));
  for (const o of [-0.7, 0, 0.7]) gp.cyl(x + (ax ? o : 0), TOWN_Y + 10.3, z + (ax ? 0 : o), 0.05, 0.04, 0.16, 6, lin(0xf0f0ea));
  if (chance(0.35)) { gm.cyl(x + (ax ? 0 : 0.35), TOWN_Y + 7.6, z + (ax ? 0.35 : 0), 0.32, 0.32, 1.1, 10, lin(0x9aa0a4)); }
  gp.box(x + (ax ? 0 : 0.2), TOWN_Y + 2.4, z + (ax ? 0.2 : 0), ax ? 0.07 : 0.03, 0.9, ax ? 0.03 : 0.07, lin(0x1e4f9a));
  if (lamp) {
    const dx = ax ? 0 : 1.1, dz = ax ? 1.1 : 0;
    gp.box(x + dx * 0.5, TOWN_Y + 6.2, z + dz * 0.5, ax ? 0.06 : 1.1, 0.06, ax ? 1.1 : 0.06, lin(0x8a8a86));
    G('lamp', x, z).box(x + dx, TOWN_Y + 6.02, z + dz, 0.22, 0.12, 0.5, lin(0xdfeeff), { ry: ax ? 0 : Math.PI / 2 });
    light(x + dx, TOWN_Y + 5.8, z + dz, 0xdfeaff, 9, 13);
  }
  circColl(x, z, 0.22);
}
function polesAlong(x0, z0, x1, z1, spacing, offset, lampEvery = 2) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / spacing)), ax = Math.abs(x1 - x0) > Math.abs(z1 - z0) ? 'z' : 'x';
  let prev = null, k = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = lerp(x0, x1, t) + (ax === 'z' ? 0 : offset), z = lerp(z0, z1, t) + (ax === 'z' ? offset : 0);
    if (Math.abs(x - RIVER_X) < 11 || Math.abs(x) < 12.5) { prev = null; continue; }
    utilityPole(x, z, ax, (k++ % lampEvery) === 0);
    if (prev) for (let w = 0; w < 6; w++) {
      const o = ax === 'z' ? [0, 0, (w % 3 - 1) * 0.6] : [(w % 3 - 1) * 0.6, 0, 0];
      const h = w < 3 ? 10.25 : w < 5 ? 9.45 : 7.2;
      const A = [prev[0] + o[0], TOWN_Y + h, prev[1] + o[2]], B = [x + o[0], TOWN_Y + h, z + o[2]];
      WIRE.push({ pts: catenary(A, B, w === 5 ? 0.9 : 0.45 + 0.1 * (w % 3)), r: w === 5 ? 0.035 : 0.018 });
    }
    prev = [x, z];
  }
}
function buildPoles() {
  for (const x of NS) polesAlong(x, STREET_Z0 + 4, x, STREET_Z1 - 2, 27, 3.25);
  for (const e of EW) if (!e.pave) { polesAlong(-186, e.z, 58, e.z, 27, -(e.w / 2 + 0.25)); polesAlong(102, e.z, 186, e.z, 27, -(e.w / 2 + 0.25)); }
  polesAlong(-182, -77.5, 58, -77.5, 30, 1.75, 3); polesAlong(-182, -15.5, 58, -15.5, 30, 1.75, 3);
  // coastal road poles (the classic wires-in-front-of-the-sea view)
  polesAlong(-400, 89.2, 400, 89.2, 32, 0, 1);
}
function buildWires() {
  const g = new Geo('wire');
  for (const w of WIRE) g.tube(w.pts, w.r, w.r, 3, lin(0x1d1d1f), { uv: 0 });
  const m = regMat('wire', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }));
  const mesh = new THREE.Mesh(g.build(), m); mesh.castShadow = true; mesh.receiveShadow = false; mesh.matrixAutoUpdate = false; mesh.updateMatrix(); scene.add(mesh);
  // crisp 1-pixel lines on top, so distant wires stay continuous instead of breaking into dashes
  const lp = [];
  for (const w of WIRE) for (let i = 0; i < w.pts.length - 1; i++) lp.push(...w.pts[i], ...w.pts[i + 1]);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x1b1b1e, fog: true }));
  lines.matrixAutoUpdate = false; lines.updateMatrix(); scene.add(lines);
}

// ============================================================ landmark colours
const VERM = lin(0xd8452b), VERM_D = lin(0x8e2a1a), BLACK = lin(0x1c1a18), STONE_C = lin(0xd2cdc2), GOLD = lin(0xc9a24a);

// ============================================================ torii
function torii(cx, baseY, cz, face, s, plaque = true, anyAngle = false) {
  const F = frame(cx, baseY, cz, face, anyAngle), gp = G('paint', cx, cz);
  const span = 4.4 * s, Hh = 6.0 * s, r = 0.3 * s;
  for (const sx of [-1, 1]) {
    const b = F.p(sx * span / 2, 0, 0), t = F.p(sx * (span / 2 - 0.14 * s), Hh, 0);
    gp.tube([b, t], r * 1.06, r, 14, VERM, { capTop: false });
    gp.cyl(b[0], baseY - 0.05, b[2], r * 1.3, r * 1.22, 0.55 * s, 14, BLACK);
    circColl(b[0], b[2], r * 1.3);
  }
  lbox(gp, F, 0, 4.55 * s, 0, span + 1.4 * s, 0.32 * s, 0.24 * s, VERM);
  bentBeam(gp, F, span + 2.4 * s, 0.3 * s, 0.4 * s, 0.16 * s, 5.5 * s, VERM, 12);
  bentBeam(gp, F, span + 3.0 * s, 0.34 * s, 0.52 * s, 0.34 * s, 5.8 * s, BLACK, 12, 0.25);
  lbox(gp, F, 0, 4.85 * s, 0, 0.36 * s, 0.7 * s, 0.26 * s, VERM);
  if (plaque) { const gs = G('sign', cx, cz); fquad(gs, F, 0, 0.6 * s, 0.26 * s, 0, 4.9 * s, 0.5 * s, 0.62 * s, SIGN.plaque, 0.012); fquad(gs, F, 2, 0.6 * s, 0.26 * s, 0, 4.9 * s, 0.5 * s, 0.62 * s, SIGN.plaque, 0.012); }
  const a = F.p(-span / 2 - 1.5 * s, 0, -0.3), b = F.p(span / 2 + 1.5 * s, 0, 0.3);
  occl(Math.min(a[0], b[0]), Math.max(a[0], b[0]), baseY + 4.4 * s, baseY + 6.3 * s, Math.min(a[2], b[2]), Math.max(a[2], b[2]));
}
// stone lantern (toro)
function toro(x, y, z, s = 1, lit = true) {
  const g = G('stone', x, z), gl = G('lamp', x, z), c = mulc(STONE_C, rnd(0.85, 1));
  g.cyl(x, y, z, 0.42 * s, 0.42 * s, 0.2 * s, 6, c);
  g.cyl(x, y + 0.2 * s, z, 0.3 * s, 0.3 * s, 0.14 * s, 6, c);
  g.cyl(x, y + 0.34 * s, z, 0.13 * s, 0.11 * s, 0.85 * s, 8, c);
  g.cyl(x, y + 1.19 * s, z, 0.34 * s, 0.3 * s, 0.14 * s, 6, c);
  g.box(x, y + 1.33 * s, z, 0.44 * s, 0.4 * s, 0.44 * s, c, { skip: 'fk' });
  g.box(x, y + 1.33 * s, z, 0.44 * s, 0.4 * s, 0.2 * s, c, { skip: 'lr' });
  if (lit) gl.box(x, y + 1.36 * s, z, 0.3 * s, 0.32 * s, 0.3 * s, lin(0xffd59a));
  g.cyl(x, y + 1.73 * s, z, 0.62 * s, 0.08 * s, 0.42 * s, 6, c, { bottom: true });
  g.sphere(x, y + 2.2 * s, z, 0.1 * s, 0.13 * s, 0.1 * s, 8, 6, c);
  circColl(x, z, 0.45 * s);
  if (lit) light(x, y + 1.4 * s, z, 0xffc070, 3.5, 7);
}
function stepsAlong(x0, x1, zA, yA, zB, yB, n, mat = 'stone', col = STONE_C) {
  const g = G(mat, (x0 + x1) / 2, (zA + zB) / 2), dz = (zB - zA) / n, dy = (yB - yA) / n;
  for (let k = 0; k < n; k++) {
    const z = zA + dz * (k + 0.5), top = yA + dy * (k + 1);
    g.box((x0 + x1) / 2, top - 0.5, z, x1 - x0, 0.5, Math.abs(dz) + 0.02, mulc(col, 0.92 + 0.08 * hash2(k, 7)), { uv: 0.5 });
  }
}
function stepsAlongX(xA, yA, xB, yB, z0, z1, n, mat = 'stone', col = STONE_C) {
  const g = G(mat, (xA + xB) / 2, (z0 + z1) / 2), dx = (xB - xA) / n, dy = (yB - yA) / n;
  for (let k = 0; k < n; k++) {
    const x = xA + dx * (k + 0.5), top = yA + dy * (k + 1);
    g.box(x, top - 0.5, (z0 + z1) / 2, Math.abs(dx) + 0.02, 0.5, z1 - z0, mulc(col, 0.92 + 0.08 * hash2(k, 9)), { uv: 0.5 });
  }
}

// ============================================================ main street: Dankazura raised sakura path
function buildDankazura() {
  const segs = [[-100, -53.5], [-46.5, 15.5], [24.5, 51.5]];
  for (const [z0, z1] of segs) {
    const cz = (z0 + z1) / 2, L = z1 - z0;
    for (const sx of [-1, 1]) G('stone', sx * 2.8, cz).box(sx * 2.82, TOWN_Y, cz, 0.36, 0.48, L, STONE_C, { uv: 0.6, ao: 0.85 });
    const gd = G('dirtS', 0, cz);
    groundQuad(gd, -2.64, 2.64, z0, z1, TOWN_Y + 0.45, [0, 0, 5.28 * 0.2, L * 0.2], lin(0xe8dcc4));
    for (const ze of [z0, z1]) {
      const zi = ze === z0 ? z0 + 1.6 : z1 - 1.6;
      // ramps at both ends
      const a = [-2.64, TOWN_Y, ze], b = [2.64, TOWN_Y, ze], c = [2.64, TOWN_Y + 0.45, zi], d = [-2.64, TOWN_Y + 0.45, zi];
      if (ze === z1) gd.quad(a, b, c, d, [0, 0, 1, 0.3], lin(0xe8dcc4)); else gd.quad(b, a, d, c, [0, 0, 1, 0.3], lin(0xe8dcc4));
      surf(-2.64, 2.64, Math.min(ze, zi), Math.max(ze, zi), (x, z) => TOWN_Y + 0.45 * clamp(Math.abs(z - ze) / 1.6, 0, 1));
    }
    surf(-2.64, 2.64, z0 + 1.6, z1 - 1.6, () => TOWN_Y + 0.45);
    for (let z = z0 + 4; z < z1 - 3; z += 9) for (const sx of [-1, 1]) TREES.push({ x: sx * 2.0 + rnd(-0.15, 0.15), z: z + rnd(-0.8, 0.8), kind: 'sakura', lit: 1, size: 0.78, y: TOWN_Y + 0.45 });
    for (let z = z0 + 8.5; z < z1 - 4; z += 27) for (const sx of [-1, 1]) toro(sx * 2.55, TOWN_Y + 0.45, z, 0.62);
  }
  // street lamps along the sidewalks
  for (let z = -98; z < 80; z += 22) for (const sx of [-1, 1]) streetLamp(sx * 10.6, z, sx > 0 ? 3 : 1);
  torii(0, TOWN_Y, 68, 0, 2.82); torii(0, TOWN_Y + 0.15, 50.6, 0, 0.78);
  torii(0, TOWN_Y, -109.6, 0, 1.25);
  for (const sx of [-1, 1]) { toro(sx * 7, TOWN_Y, -110.5, 1.1); toro(sx * 13, TOWN_Y, -110.5, 1.1); }
}
function streetLamp(x, z, face) {
  const gm = G('metal', x, z), gl = G('lamp', x, z), F = frame(x, TOWN_Y, z, face);
  gm.cyl(x, TOWN_Y, z, 0.09, 0.07, 5.6, 8, lin(0x3a3f45));
  const t = F.p(0, 5.5, 0.9);
  gm.tube([[x, TOWN_Y + 5.5, z], t], 0.05, 0.05, 6, lin(0x3a3f45));
  gl.box(t[0], TOWN_Y + 5.25, t[2], 0.4, 0.22, 0.4, lin(0xfff0d6));
  light(t[0], TOWN_Y + 5.0, t[2], 0xffe2b8, 10, 14);
  circColl(x, z, 0.14);
}

// ============================================================ river: walls, railings, bridges, lanterns
const BRIDGES = [[-108, -102], [-51.6, -48.4], [16, 24], [52, 58], [81.5, 88.5], [89.5, 104.2]];
function archY(x) { const t = (x - RIVER_X) / 11; return TOWN_Y + 1.55 * Math.max(0, 1 - t * t); }
function buildRiver() {
  for (const side of [-1, 1]) {
    const xi = RIVER_X + side * RIVER_IN, xo = RIVER_X + side * RIVER_OUT, cx = (xi + xo) / 2;
    for (let z = RIVER_Z0 + 2; z < RIVER_Z1; z += 40) {
      const z2 = Math.min(z + 40, RIVER_Z1), cz = (z + z2) / 2;
      G('stonewall', cx, cz).box(cx, BED_Y - 0.4, cz, RIVER_OUT - RIVER_IN, TOWN_Y - BED_Y + 0.38, z2 - z, lin(0xd6d0c4), { uv: 0.32, ao: 0.62, skip: 't' });
    }
    { let z = RIVER_Z0 + 2;
      for (const [b0, b1] of BRIDGES.concat([[RIVER_Z1, RIVER_Z1]])) {
        const z2 = Math.min(b0, RIVER_Z1);
        if (z2 - z > 0.5) { G('concrete', cx, (z + z2) / 2).box(cx, TOWN_Y - 0.02, (z + z2) / 2, RIVER_OUT - RIVER_IN + 0.08, 0.2, z2 - z, lin(0xd2cdc3)); surf(Math.min(xi, xo) - 0.04, Math.max(xi, xo) + 0.04, z, z2, () => TOWN_Y + 0.18); }
        z = b1;
      } }
    // railing on the coping, broken at bridges
    const xr = RIVER_X + side * (RIVER_IN + 0.35);
    let z = RIVER_Z0 + 2.2;
    const segs = [];
    for (const [b0, b1] of BRIDGES) { if (b0 > z) segs.push([z, b0 - 0.3]); z = b1 + 0.3; }
    for (const [z0, z1] of segs) {
      if (z1 - z0 < 1) continue;
      const gm = G('paint', xr, (z0 + z1) / 2), col = lin(0x404a3e);
      for (let zz = z0; zz <= z1 + 0.01; zz += 2) gm.box(xr, TOWN_Y + 0.18, Math.min(zz, z1), 0.07, 1.0, 0.07, col);
      for (const h of [0.55, 1.13]) gm.box(xr, TOWN_Y + 0.18 + h, (z0 + z1) / 2, 0.05, 0.06, z1 - z0, col);
      boxColl(xr - 0.2, xr + 0.2, z0, z1);
    }
    // block the channel end and the gap behind the railway fence
    boxColl(RIVER_X - RIVER_OUT, RIVER_X + RIVER_OUT, RIVER_Z0 - 1, RIVER_Z0 + 2.2);
  }
  // north end: stone wall with a culvert and small waterfall
  G('stonewall', RIVER_X, RIVER_Z0).box(RIVER_X, BED_Y - 0.5, RIVER_Z0 - 0.4, RIVER_OUT * 2 + 0.2, TOWN_Y - BED_Y + 1.6, 3.2, lin(0xd0cabe), { uv: 0.32, ao: 0.6 });
  G('paint', RIVER_X, RIVER_Z0).box(RIVER_X, WATER_Y + 0.4, RIVER_Z0 + 1.21, 3.2, 1.8, 0.02, lin(0x101214));
  // road bridges
  for (const [z0, z1] of [[-108, -102], [16, 24], [52, 58], [89.5, 104.2]]) {
    const cz = (z0 + z1) / 2, L = z1 - z0, pave = z0 === 16;
    G('concrete', RIVER_X, cz).box(RIVER_X, TOWN_Y - 0.62, cz, 20.4, 0.6, L, lin(0xc9c5bb), { uv: 0.5 });
    groundQuad(G(pave ? 'paveS' : 'asphaltS', RIVER_X, cz), 70, 90, z0, z1, TOWN_Y + 0.015, [0, 0, 20 * (pave ? 0.5 : 0.21), L * (pave ? 0.5 : 0.21)]);
    for (const zz of [z0 + 0.15, z1 - 0.15]) {
      G('concrete', RIVER_X, zz).box(RIVER_X, TOWN_Y, zz, 19.2, 0.95, 0.3, lin(0xd8d4ca), { ao: 0.85 });
      G('metal', RIVER_X, zz).box(RIVER_X, TOWN_Y + 0.95, zz, 19.2, 0.08, 0.36, lin(0x8a9095));
      boxColl(70.4, 89.6, zz - 0.25, zz + 0.25);
    }
    surf(70, 90, z0, z1, () => TOWN_Y + 0.015);
    if (pave) for (const sx of [-1, 1]) for (const zz of [z0 + 0.3, z1 - 0.3]) toro(RIVER_X + sx * 10.4, TOWN_Y, zz + (zz < cz ? -0.9 : 0.9), 0.55);
  }
  // red arched bridge (taikobashi style)
  { const z0 = -51.6, z1 = -48.4, gp = G('paint', RIVER_X, -50), gw = G('wood', RIVER_X, -50);
    const N = 22, xs = []; for (let i = 0; i <= N; i++) xs.push(69 + 22 * i / N);
    for (let i = 0; i < N; i++) {
      const xa = xs[i], xb = xs[i + 1], ya = archY(xa), yb = archY(xb);
      gw.quad([xa, ya, z1], [xb, yb, z1], [xb, yb, z0], [xa, ya, z0], [xa * 0.5, z0 * 0.5, xb * 0.5, z1 * 0.5], lin(0xb08a62));
      gp.quad([xa, ya - 0.45, z0], [xb, yb - 0.45, z0], [xb, yb - 0.45, z1], [xa, ya - 0.45, z1], [0, 0, 1, 1], VERM_D);
      gp.quad([xa, ya - 0.45, z1], [xb, yb - 0.45, z1], [xb, yb, z1], [xa, ya, z1], [0, 0, 1, 1], VERM);
      gp.quad([xb, yb - 0.45, z0], [xa, ya - 0.45, z0], [xa, ya, z0], [xb, yb, z0], [0, 0, 1, 1], VERM);
    }
    for (const zz of [z0 + 0.12, z1 - 0.12]) {
      const top = [], mid = [];
      for (let i = 0; i <= N; i += 2) {
        const x = xs[i], y = archY(x);
        gp.box(x, y, zz, 0.16, 1.05, 0.16, VERM);
        top.push([x, y + 1.05, zz]); mid.push([x, y + 0.55, zz]);
      }
      gp.tube(top, 0.07, 0.07, 6, VERM); gp.tube(mid, 0.05, 0.05, 6, VERM);
      for (const x of [69, 91]) { gp.sphere(x, archY(x) + 1.18, zz, 0.12, 0.12, 0.12, 8, 6, GOLD); gp.cyl(x, archY(x) + 1.25, zz, 0.05, 0.0, 0.2, 6, GOLD); }
      boxColl(69, 91, zz - 0.15, zz + 0.15, -50, 30);
    }
    // piers
    for (const x of [74.5, 85.5]) G('stone', x, -50).box(x, BED_Y - 0.2, -50, 0.7, archY(x) - BED_Y - 0.25, 2.6, STONE_C, { uv: 0.6 });
    surf(69, 91, z0, z1, x => archY(x));
    occl(69, 91, TOWN_Y - 0.5, TOWN_Y + 2.8, z0, z1);
  }
  // promenade: trees, lanterns, benches
  const nearBridge = z => BRIDGES.some(([a, b]) => z > a - 5 && z < b + 5);
  for (const side of [-1, 1]) {
    for (let z = RIVER_Z0 + 6; z < 78; z += rnd(9.5, 11.5)) {
      if (nearBridge(z)) continue;
      TREES.push({ x: RIVER_X + side * 10.9 + rnd(-0.2, 0.2), z, kind: 'sakura', lean: -side, lit: 1, size: rnd(0.95, 1.12), y: TOWN_Y });
    }
    // lantern lines
    const xp = RIVER_X + side * 9.95;
    let prev = null, k = 0;
    for (let z = RIVER_Z0 + 4; z < 79; z += 12) {
      if (nearBridge(z)) { prev = null; continue; }
      G('wood', xp, z).box(xp, TOWN_Y + 0.15, z, 0.11, 3.45, 0.11, lin(0x6b5038)); circColl(xp, z, 0.1);
      if (prev !== null) {
        const A = [xp, TOWN_Y + 3.45, prev], B = [xp, TOWN_Y + 3.45, z];
        WIRE.push({ pts: catenary(A, B, 0.28, 8), r: 0.012 });
        for (let i = 1; i < 5; i++) { const t = i / 5; LANTERN_SPOTS.push([xp, TOWN_Y + 3.45 - 0.28 * 4 * t * (1 - t) - 0.42, lerp(prev, z, t), (k++) % 3 === 0 ? 0 : 1]); }
        light(xp, TOWN_Y + 2.7, (prev + z) / 2, 0xffa860, 9, 12);
      }
      prev = z;
    }
    for (let z = RIVER_Z0 + 30; z < 70; z += 44) if (!nearBridge(z)) BENCHES.push({ x: RIVER_X + side * 15.2, z, face: side > 0 ? 3 : 1 });
  }
  // hanami picnic sheets along the river
  for (const [x, z] of [[RIVER_X - 14, -78], [RIVER_X + 14, -2], [RIVER_X - 14, 35], [RIVER_X + 14, -160]]) hanamiSheet(x, z);
}
function hanamiSheet(x, z) {
  const g = G('paint', x, z), w = rnd(2.4, 3.2), d = rnd(1.8, 2.4), rot = rnd(-0.3, 0.3), F = frame(x, TOWN_Y, z, rot, true);
  HANAMI_SHEETS.push({ x, z, w, d, rot });
  g.quad(F.p(-w / 2, 0.02, d / 2), F.p(w / 2, 0.02, d / 2), F.p(w / 2, 0.02, -d / 2), F.p(-w / 2, 0.02, -d / 2), [0, 0, 1, 1], lin(0x2f78c9), [0, 1, 0]);
  for (let i = 0; i < 3; i++) { const p = F.p(rnd(-w / 3, w / 3), 0, rnd(-d / 3, d / 3)); g.box(p[0], TOWN_Y + 0.02, p[2], 0.32, 0.12, 0.22, lin(pick([0x2a2a2a, 0xc23a32, 0xf2e3c4])), { ry: rot }); }
  for (let i = 0; i < 2; i++) { const p = F.p(rnd(-w / 3, w / 3), 0, rnd(-d / 3, d / 3)); g.cyl(p[0], TOWN_Y + 0.02, p[2], 0.04, 0.04, 0.16, 6, lin(0xf3f3f3)); }
}

// ============================================================ shrine on the hill
function buildShrine() {
  const S = 24;
  stepsAlong(-4.2, 4.2, STAIRS.z0, STAIRS.y0, STAIRS.z1, STAIRS.y1, 100);
  surf(-4.25, 4.25, STAIRS.z1, STAIRS.z0, (x, z) => STAIRS.y0 + (STAIRS.y1 - STAIRS.y0) * clamp((STAIRS.z0 - z) / (STAIRS.z0 - STAIRS.z1), 0, 1));
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const za = STAIRS.z0 - i * 3, zb = za - 3, ya = STAIRS.y0 + 20 * (i * 3) / 30, yb = ya + 2;
      const g = G('stonewall', sx * 4.6, (za + zb) / 2);
      g.box(sx * 4.6, ya - 1.2, (za + zb) / 2, 0.8, yb - ya + 1.9, 3.05, lin(0xcdc6b8), { uv: 0.4, ao: 0.7 });
    }
    boxColl(sx * 4.25, sx * 5.2, STAIRS.z1, STAIRS.z0);
  }
  torii(0, 14.0, -127, 0, 0.8);
  // approach
  for (let z = -146; z > -165; z -= 5) for (const sx of [-1, 1]) toro(sx * 3.7, S, z, 0.85);
  komainu(-3.9, S, -144.5, 1); komainu(3.9, S, -144.5, -1);
  // chozuya
  { const x = 9.5, z = -152, gp = G('paint', x, z), gs = G('stone', x, z);
    gs.box(x, S, z, 2.2, 0.8, 1.1, STONE_C, { uv: 0.6 }); G('metal', x, z).box(x, S + 0.78, z, 1.9, 0.03, 0.8, lin(0x4f7f92));
    for (const [dx, dz] of [[-1.4, -1.0], [1.4, -1.0], [-1.4, 1.0], [1.4, 1.0]]) gp.box(x + dx, S, z + dz, 0.18, 2.8, 0.18, VERM);
    hipRoof(G('roof', x, z), gp, x, S + 2.75, z, 2.3, 1.7, 1.25, { col: lin(0x4f6f66), colU: VERM_D, curve: 0.5, lift: 0.25, nu: 6, ns: 4, thick: 0.12 });
    boxColl(x - 1.5, x + 1.5, z - 1.1, z + 1.1);
    INTER.push({ x, y: S + 1, z: z + 1.0, r: 2.4, label: '用竹勺净手', act: () => { sfx.water(); toast('清凉的山泉水，洗净了双手。'); } });
  }
  // haiden (worship hall)
  const hx0 = -11, hx1 = 11, hz0 = -183, hz1 = -168;
  G('stone', 0, -175).box(0, S - 0.3, (hz0 + hz1) / 2, hx1 - hx0, 1.3, hz1 - hz0, STONE_C, { uv: 0.6, ao: 0.85 });
  stepsAlong(-3.2, 3.2, -165.0, S, hz1, S + 1.0, 5);
  surf(hx0, hx1, hz0, hz1, () => S + 1.0); surf(-3.2, 3.2, hz1, -165, (x, z) => S + clamp((-165 - z) / 3, 0, 1));
  { const F = frame(0, S + 1, -176.5, 0), W = 17, D = 11, gp = G('paint', 0, -176), gw = G('window', 0, -176), gpl = G('plaster', 0, -176);
    lbox(G('wood', 0, -176), F, 0, 0, 0, W + 1.6, 0.45, D + 1.6, lin(0x6b4a30));
    lbox(gpl, F, 0, 0.45, -0.6, W - 0.4, 3.6, D - 1.6, lin(0xf3eee4), { ao: 0.85 });
    for (let i = 0; i < 6; i++) fquad(gw, F, 0, W - 0.4, D - 1.6, -W / 2 + 1.6 + i * 2.75, 0.45, 2.5, 2.9, WIN[WI.shrineDoor], 0.6 + 0.02);
    for (let i = 0; i <= 6; i++) for (const zz of [D / 2, -D / 2]) { const p = F.p(-W / 2 + i * (W / 6), 0.45, zz); gp.cyl(p[0], p[1], p[2], 0.24, 0.22, 3.75, 12, VERM); }
    for (const xx of [-W / 2, W / 2]) for (let i = 1; i < 3; i++) { const p = F.p(xx, 0.45, -D / 2 + i * D / 3); gp.cyl(p[0], p[1], p[2], 0.24, 0.22, 3.75, 12, VERM); }
    lbox(gp, F, 0, 3.75, 0, W + 0.5, 0.42, D + 0.5, VERM);
    lbox(gp, F, 0, 4.17, 0, W + 1.3, 0.5, D + 1.3, lin(0x3a2a20));
    const p = F.p(0, 4.4, 0);
    hipRoof(G('roof', 0, -176), gp, p[0], p[1], p[2], W / 2 + 2.6, D / 2 + 2.6, 5.4, { col: lin(0x56786c), colU: VERM_D, colF: lin(0xe9e2d0), curve: 0.62, lift: 0.75, nu: 10, ns: 6, thick: 0.25, colR: lin(0x2e3a36) });
    // shimenawa rope with shide paper
    const A = F.p(-4.2, 3.35, D / 2 + 0.35), B = F.p(4.2, 3.35, D / 2 + 0.35);
    gp.tube(catenary(A, B, 0.45, 12), 0.2, 0.2, 10, lin(0xc9b27a), { rf: t => 0.55 + 0.45 * Math.sin(Math.PI * t) });
    for (let i = 1; i < 5; i++) { const q = catenary(A, B, 0.45, 5)[i]; gp.box(q[0], q[1] - 0.85, q[2] + 0.05, 0.18, 0.62, 0.02, lin(0xffffff)); }
    // bell + rope, offering box
    gp.sphere(0, S + 4.0, -170.0, 0.26, 0.26, 0.26, 12, 8, GOLD);
    gp.tube([[0, S + 3.8, -170.0], [0, S + 1.5, -169.9]], 0.06, 0.06, 6, WHITE, { colf: t => [[0.8, 0.1, 0.1], [1, 1, 1], [0.35, 0.15, 0.5]][Math.floor(t * 9) % 3] });
    G('wood', 0, -168).box(0, S + 1.0, -168.6, 1.8, 0.75, 0.8, lin(0x5a3a22), { uv: 0.5 });
    boxColl(-0.9, 0.9, -169.0, -168.2, -50, S + 1.8);
    INTER.push({ x: 0, y: S + 1.6, z: -167.4, r: 2.4, label: '参拜（投币·摇铃·拍手）', act: () => prayAtShrine() });
    boxColl(hx0 + 2, hx1 - 2, hz0 + 0.8, hz1 - 1.2, -50, 60);
    occl(-11.5, 11.5, S, S + 11, hz0 - 2, hz1 + 2);
    for (let i = 0; i < 6; i++) LANTERN_SPOTS.push([-W / 2 + 1.4 + i * (W - 2.8) / 5, S + 4.55, -176.5 + D / 2 + 1.3, 0]);
    light(0, S + 4, -165, 0xffc27a, 16, 16);
  }
  // honden behind
  { const F = frame(0, S + 1.5, -200, 0), W = 9, D = 8, gp = G('paint', 0, -200);
    G('stone', 0, -200).box(0, S - 0.2, -200, 12, 1.7, 11, STONE_C, { uv: 0.6 });
    lbox(G('plaster', 0, -200), F, 0, 0, 0, W, 3.6, D, lin(0xf3eee4), { ao: 0.85 });
    for (let i = 0; i <= 3; i++) for (const zz of [D / 2, -D / 2]) { const p = F.p(-W / 2 + i * W / 3, 0, zz); gp.cyl(p[0], p[1], p[2], 0.2, 0.2, 3.6, 10, VERM); }
    fquad(G('window', 0, -200), F, 0, W, D, 0, 0.3, 2.4, 2.8, WIN[WI.shrineDoor]);
    lbox(gp, F, 0, 3.6, 0, W + 0.6, 0.45, D + 0.6, VERM);
    const p = F.p(0, 3.95, 0);
    hipRoof(G('roof', 0, -200), gp, p[0], p[1], p[2], W / 2 + 2.0, D / 2 + 2.0, 4.6, { col: lin(0x56786c), colU: VERM_D, curve: 0.55, lift: 0.5, nu: 8, ns: 5, thick: 0.22 });
    for (const sx of [-1, 1]) { const q = F.p(sx * 2.4, 3.95 + 4.4, 0); gp.box(q[0], q[1], q[2], 0.12, 1.6, 0.5, GOLD, { ry: 0.6 * sx }); gp.box(q[0], q[1], q[2], 0.12, 1.6, 0.5, GOLD, { ry: -0.6 * sx }); }
    for (let i = -2; i <= 2; i++) { const q = F.p(i * 0.9, 3.95 + 4.45, 0); gp.cyl(q[0], q[1], q[2] - 0.5, 0.14, 0.14, 0.01, 8, GOLD); gp.tube([[q[0], q[1] + 0.1, q[2] - 0.55], [q[0], q[1] + 0.1, q[2] + 0.55]], 0.13, 0.13, 8, GOLD); }
    boxColl(-6, 6, -205.5, -194.5); occl(-6, 6, S, S + 11, -206, -194);
    // tamagaki fence
    for (let x = -7; x <= 7; x += 1) { gp.box(x, S, -191.5, 0.1, 1.2, 0.1, VERM); }
    gp.box(0, S + 1.0, -191.5, 14, 0.1, 0.12, VERM); gp.box(0, S + 0.5, -191.5, 14, 0.08, 0.1, VERM);
    boxColl(-7.2, 7.2, -191.8, -191.2, -50, S + 1.3);
  }
  // omikuji stall + rope rack
  { const x = -14, z = -157, F = frame(x, S, z, 1), gw = G('wood', x, z), gp = G('paint', x, z);
    lbox(gw, F, 0, 0, 0, 3.2, 2.6, 2.2, lin(0x8a6440), { uv: 0.5, ao: 0.8 });
    lbox(gp, F, 0, 2.6, 0, 3.8, 0.18, 2.9, lin(0x3d2d22));
    fquad(G('window', x, z), F, 0, 3.2, 2.2, 0, 0.9, 2.4, 1.2, WIN[WI.shopGlass]);
    fquad(G('sign', x, z), F, 0, 3.2, 2.2, 0, 2.08, 2.2, 0.48, SIGN.omikuji, 0.06);
    boxColl(x - 1.2, x + 1.2, z - 1.7, z + 1.7);
    INTER.push({ x: x + 1.9, y: S + 1.2, z, r: 2.3, label: '抽一支签（おみくじ）', act: () => drawOmikuji() });
    for (const dz of [-1.8, 1.8]) gw.box(x + 0.2, S, z + 4.2 + dz, 0.12, 1.8, 0.12, lin(0x5a3d28));
    for (const h of [1.1, 1.5]) { gp.box(x + 0.2, S + h, z + 4.2, 0.03, 0.03, 3.6, lin(0x9a8a6a)); for (let i = 0; i < 14; i++) gp.box(x + 0.2, S + h - 0.12, z + 2.6 + i * 0.24 + rnd(-0.05, 0.05), 0.06, 0.16, 0.05, lin(0xfaf8f2)); }
  }
  // ema rack (wishes)
  { const x = -11, z = -166.5, gw = G('wood', x, z), gp = G('paint', x, z);
    for (const dx of [-1.6, 1.6]) gw.box(x + dx, S, z, 0.14, 2.2, 0.14, lin(0x5a3d28));
    gw.box(x, S + 2.2, z, 3.6, 0.12, 0.6, lin(0x5a3d28));
    for (const h of [1.0, 1.45, 1.9]) gp.box(x, S + h, z, 3.2, 0.04, 0.04, lin(0x6a4a30));
    for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) { gp.box(x - 1.45 + i * 0.26 + rnd(-0.03, 0.03), S + 0.78 + r * 0.45, z + rnd(-0.06, 0.06), 0.2, 0.16, 0.02, lin(0xd9b783)); }
    boxColl(x - 1.8, x + 1.8, z - 0.3, z + 0.3);
    INTER.push({ x, y: S + 1.2, z: z + 1.1, r: 2.2, label: '写一块绘马', act: () => openEma() });
    EMA_RACK.x = x; EMA_RACK.z = z;
  }
  { const F = frame(5.6, S, -143.6, 0); G('wood', 5.6, -143.6).box(5.6, S, -143.6, 0.12, 1.6, 0.12, lin(0x3d2b1c)); fquad(G('sign', 5.6, -143.6), F, 0, 2.2, 0.1, 0, 1.4, 2.0, 1.25, SIGN.board, 0.07); }
  // fuji viewpoint: railing, bench, sign
  { const gp = G('wood', -54.4, -178);
    for (let z = -199; z <= -156; z += 1.5) if (z < -173 || z > -167) gp.box(-54.4, S, z, 0.1, 1.05, 0.1, lin(0x5d4430));
    for (const [z0, z1] of [[-199, -173], [-167, -156]]) { gp.box(-54.4, S + 1.0, (z0 + z1) / 2, 0.1, 0.08, z1 - z0, lin(0x5d4430)); gp.box(-54.4, S + 0.55, (z0 + z1) / 2, 0.06, 0.06, z1 - z0, lin(0x5d4430)); boxColl(-54.7, -54.1, z0, z1); }
    BENCHES.push({ x: -51.5, z: -178.5, face: 3 });
    const F = frame(-50.5, S, -182.8, 3); G('wood', -50.5, -182.8).box(-50.5, S, -182.8, 0.12, 2.1, 0.12, lin(0x3d2b1c));
    fquad(G('sign', -50.5, -182.8), F, 0, 0.1, 0.1, 0, 1.75, 1.3, 0.46, SIGN.fujimi, 0.06);
    fquad(G('sign', -50.5, -182.8), F, 2, 0.1, 0.1, 0, 1.75, 1.3, 0.46, SIGN.fujimi, 0.06);
  }
  // retaining wall between plateau and pagoda terrace, and the steps down
  for (const [z0, z1] of [[-200, -172.2], [-167.8, -155]]) G('stonewall', -55.4, (z0 + z1) / 2).box(-55.4, 17.4, (z0 + z1) / 2, 1.6, 6.9, z1 - z0, lin(0xd0c9bb), { uv: 0.32, ao: 0.6 });
  stepsAlongX(-55.2, S, -64.2, 18, -172, -168, 30);
  surf(-64.3, -55.0, -172, -168, x => 18 + 6 * clamp((x + 64.3) / 9.3, 0, 1));
  buildPagoda(-88, 18, -166);
  // shrine trees
  for (const [x, z, k, sz] of [[24, -160, 'weeping', 1], [31, -150, 'sakura', 1], [-31, -150, 'sakura', 1], [33, -192, 'sakura', 0.95], [-44, -200, 'sakura', 0.9], [-36, -168, 'sakura', 0.85], [18, -208, 'sakura', 0.9], [-26, -197, 'camphor', 1], [-90, -150, 'sakura', 0.9], [-68, -196, 'sakura', 0.95], [-93, -193, 'sakura', 0.85], [-64, -160, 'sakura', 0.8], [10, -186, 'pine', 0.9], [-20, -150, 'pine', 0.8]])
    TREES.push({ x, z, kind: k, lit: 1, size: sz, y: k === 'sakura' || k === 'weeping' || k === 'camphor' || k === 'pine' ? H(x, z) : 0 });
  for (const [x, z] of [[-8, -150], [8, -150], [-14, -184], [14, -184], [-20, -175], [20, -175]]) toro(x, S, z, 1.0);
  LANTERN_SPOTS.push([-4.6, S + 2.6, -147, 0], [4.6, S + 2.6, -147, 0]);
}
const EMA_RACK = { x: 0, z: 0, n: 0 };
function komainu(x, y, z, side) {
  const g = G('stone', x, z), c = lin(0xb9b4a8);
  g.box(x, y, z, 1.0, 1.1, 1.3, STONE_C, { uv: 0.6 });
  g.sphere(x, y + 1.6, z + 0.05, 0.42, 0.5, 0.55, 10, 8, c);
  g.sphere(x + side * 0.08, y + 2.2, z + 0.32, 0.34, 0.33, 0.3, 10, 8, c);
  g.sphere(x + side * 0.08, y + 2.38, z + 0.2, 0.3, 0.22, 0.25, 8, 6, mulc(c, 0.8));
  for (const ex of [-0.2, 0.2]) g.cyl(x + side * 0.08 + ex, y + 2.45, z + 0.35, 0.09, 0.03, 0.16, 6, c);
  for (const fx of [-0.22, 0.22]) g.cyl(x + fx, y + 1.1, z + 0.4, 0.1, 0.08, 0.6, 8, c);
  g.tube([[x, y + 1.4, z - 0.45], [x, y + 1.9, z - 0.6], [x, y + 2.2, z - 0.45]], 0.14, 0.06, 8, c);
  boxColl(x - 0.6, x + 0.6, z - 0.75, z + 0.75);
}
function buildPagoda(cx, y0, cz) {
  const gs = G('stone', cx, cz), gp = G('paint', cx, cz), gpl = G('plaster', cx, cz), gr = G('roof', cx, cz), gw = G('window', cx, cz);
  gs.box(cx, y0 - 0.5, cz, 10.5, 1.5, 10.5, STONE_C, { uv: 0.5, ao: 0.8 });
  stepsAlong(-1.6 + cx, 1.6 + cx, cz + 7.7, y0, cz + 5.25, y0 + 1.0, 4);
  let y = y0 + 1.0;
  for (let i = 0; i < 5; i++) {
    const b = 6.6 - i * 0.62, h = i === 0 ? 3.3 : 2.55, F = frame(cx, y, cz, 0);
    lbox(gpl, F, 0, 0, 0, b, h, b, lin(0xf2ede2), { ao: 0.9 });
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) {
      gp.box(cx + sx * (b / 2 - 0.12), y, cz + sz * (b / 2 + 0.01), 0.26, h, 0.12, VERM);
      gp.box(cx + sz * (b / 2 + 0.01), y, cz + sx * (b / 2 - 0.12), 0.12, h, 0.26, VERM);
    }
    gp.box(cx, y + h * 0.55, cz, b + 0.1, 0.22, b + 0.1, VERM);
    for (let s = 0; s < 4; s++) fquad(gw, F, s, b, b, 0, 0.1, b * 0.36, h * 0.82, WIN[i === 0 ? WI.shrineDoor : WI.koshi], 0.04);
    gp.box(cx, y + h, cz, b + 0.9, 0.55, b + 0.9, lin(0x6a2618));
    if (i > 0) { // balcony railing
      const r = b / 2 + 0.55;
      for (let k = -4; k <= 4; k++) for (const [px, pz] of [[k * r / 4, r], [k * r / 4, -r], [r, k * r / 4], [-r, k * r / 4]]) gp.box(cx + px, y - 0.1, cz + pz, 0.07, 0.7, 0.07, VERM);
      for (const [w, d, ox, oz] of [[2 * r, 0.07, 0, r], [2 * r, 0.07, 0, -r], [0.07, 2 * r, r, 0], [0.07, 2 * r, -r, 0]]) gp.box(cx + ox, y + 0.55, cz + oz, w, 0.07, d, VERM);
    }
    const R = b / 2 + 2.45 - i * 0.1;
    hipRoof(gr, gp, cx, y + h + 0.45, cz, R, R, 1.35, { col: lin(0x353c47), colU: lin(0x8a3220), colF: lin(0xefe6d2), curve: 0.55, lift: 0.85, nu: 10, ns: 5, thick: 0.28, ridge: false });
    y += h + 0.45 + 0.9;
  }
  const gm = G('metal', cx, cz), bronze = lin(0x6b5532);
  gp.box(cx, y - 0.2, cz, 1.4, 0.9, 1.4, lin(0x2f3540));
  gm.cyl(cx, y + 0.7, cz, 0.14, 0.12, 8.2, 8, bronze);
  for (let k = 0; k < 9; k++) gm.cyl(cx, y + 1.6 + k * 0.55, cz, 0.5 - k * 0.025, 0.5 - k * 0.025, 0.1, 14, bronze, { bottom: true });
  gm.sphere(cx, y + 7.0, cz, 0.38, 0.5, 0.38, 10, 8, bronze);
  gm.sphere(cx, y + 8.3, cz, 0.2, 0.24, 0.2, 8, 6, bronze);
  boxColl(cx - 5.3, cx + 5.3, cz - 5.3, cz + 5.3);
  surf(cx - 5.25, cx + 5.25, cz - 5.25, cz + 5.25, () => y0 + 1.0);
  occl(cx - 6, cx + 6, y0, y + 9, cz - 6, cz + 6);
  light(cx + 6, y0 + 1.5, cz + 6, 0xffb070, 30, 22); light(cx - 6, y0 + 1.5, cz + 6, 0xffb070, 30, 22);
  INTER.push({ x: cx + 6, y: y0 + 1.6, z: cz, r: 3, label: '仰望五重塔', act: () => toast('五重塔 — 塔身朱红，相轮直指天空。上台阶到富士見台往西看，塔与富士山同框。') });
}

// ============================================================ railway, crossing, station, train
const RAIL_TOP = TOWN_Y + 0.345;
const XING = { active: false, armT: 0, flash: 0, arms: [], lampA: null, lampB: null };
function buildRailway() {
  for (let x = -1500; x < 1500; x += 100) {
    let segs = [[x, x + 100]];
    for (const [g0, g1] of [[-6, 6], [69.5, 90.5]]) segs = segs.flatMap(([a, b]) => (g1 <= a || g0 >= b) ? [[a, b]] : [[a, g0], [g1, b]].filter(([p, q]) => q - p > 0.1));
    for (const [a, b] of segs) G('gravelbox', (a + b) / 2, RAIL_Z).box((a + b) / 2, TOWN_Y - 0.12, RAIL_Z, b - a, 0.24, 3.4, lin(0xa39e95), { uv: 0.5 });
  }
  // rails
  for (let x = -1500; x < 1500; x += 100) for (const dz of [-0.533, 0.533]) {
    const g = G('metal', x + 50, RAIL_Z);
    g.box(x + 50, TOWN_Y + 0.2, RAIL_Z + dz, 100, 0.145, 0.07, lin(0x7a7672), { topCol: lin(0xd8d8d8) });
  }
  // sleepers (instanced)
  { const geo = new THREE.BoxGeometry(0.22, 0.1, 2.0); geo.translate(0, 0.05, 0);
    const xs = []; for (let x = -500; x < 500; x += 0.62) if (Math.abs(x) > 6) xs.push(x);
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map: T.concrete, color: 0x9c9a95, roughness: 0.95 }), xs.length);
    const M = new THREE.Matrix4(); xs.forEach((x, i) => { M.makeTranslation(x, TOWN_Y + 0.1, RAIL_Z); m.setMatrixAt(i, M); });
    m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); }
  // crossing deck and ramps
  { const g = G('concrete', 0, RAIL_Z);
    g.box(0, TOWN_Y, RAIL_Z, 11, 0.335, 3.6, lin(0x5d5f62), { uv: 0.5 });
    const ga = G('asphaltS', 0, RAIL_Z);
    ga.quad([-5.5, TOWN_Y + 0.01, 80.6], [5.5, TOWN_Y + 0.01, 80.6], [5.5, RAIL_TOP - 0.01, 83.2], [-5.5, RAIL_TOP - 0.01, 83.2], [0, 0, 2.3, 0.55]);
    ga.quad([5.5, TOWN_Y + 0.01, 89.4], [-5.5, TOWN_Y + 0.01, 89.4], [-5.5, RAIL_TOP - 0.01, 86.8], [5.5, RAIL_TOP - 0.01, 86.8], [0, 0, 2.3, 0.55]);
    surf(-5.5, 5.5, 80.6, 83.2, (x, z) => lerp(TOWN_Y, RAIL_TOP, (z - 80.6) / 2.6));
    surf(-5.5, 5.5, 83.2, 86.8, () => RAIL_TOP);
    surf(-5.5, 5.5, 86.8, 89.4, (x, z) => lerp(RAIL_TOP, TOWN_Y, (z - 86.8) / 2.6)); }
  // railway bridge over the river
  { const gm = G('metal', RIVER_X, RAIL_Z), c = lin(0x4d5a55);
    for (const dz of [-1.25, 1.25]) { gm.box(RIVER_X, TOWN_Y - 1.1, RAIL_Z + dz, 22, 1.2, 0.5, c); gm.box(RIVER_X, TOWN_Y - 1.2, RAIL_Z + dz, 22, 0.1, 0.9, c); }
    for (let x = 71; x <= 89; x += 3) gm.box(x, TOWN_Y - 0.9, RAIL_Z, 0.25, 0.8, 2.5, c);
    for (const x of [70.0, 90.0]) G('concrete', x, RAIL_Z).box(x, BED_Y, RAIL_Z, 1.2, TOWN_Y - BED_Y - 0.1, 3.4, lin(0xbdb9b0)); }
  // overhead catenary
  let prev = null;
  for (let x = -600; x <= 600; x += 50) {
    if (Math.abs(x) < 14 || Math.abs(x - RIVER_X) < 12) { prev = null; continue; }
    const gm = G('metal', x, RAIL_Z + 2.6), c = lin(0x7c8288);
    gm.box(x, TOWN_Y, RAIL_Z + 2.7, 0.22, 7.2, 0.22, c);
    gm.box(x, TOWN_Y + 6.75, RAIL_Z + 1.1, 0.08, 0.08, 3.4, c);
    gm.box(x, TOWN_Y + 6.1, RAIL_Z + 1.3, 0.06, 0.06, 2.9, c);
    circColl(x, RAIL_Z + 2.7, 0.2);
    if (prev !== null) {
      WIRE.push({ pts: catenary([prev, TOWN_Y + 6.7, RAIL_Z], [x, TOWN_Y + 6.7, RAIL_Z], 0.35, 10), r: 0.014 });
      WIRE.push({ pts: catenary([prev, TOWN_Y + 5.75, RAIL_Z], [x, TOWN_Y + 5.75, RAIL_Z], 0.04, 4), r: 0.014 });
    }
    prev = x;
  }
  // fences along the corridor
  const fence = (z, x0, x1) => {
    if (x1 - x0 < 1) return;
    const g = G('paint', (x0 + x1) / 2, z), c = lin(0x6c7768);
    for (let x = x0; x <= x1; x += 2.5) g.box(x, TOWN_Y, z, 0.06, 1.25, 0.06, c);
    for (const h of [0.45, 1.15]) g.box((x0 + x1) / 2, TOWN_Y + h, z, x1 - x0, 0.05, 0.04, c);
    boxColl(x0, x1, z - 0.2, z + 0.2);
  };
  fence(81.8, -420, -6.3); fence(83.65, 6.3, 13.9); fence(81.8, 63, 420); boxColl(62, 62.35, 80.2, 83.7);
  fence(88.3, -420, -6.3); fence(88.3, 6.3, 420);
  boxColl(RIVER_X - RIVER_OUT, RIVER_X + RIVER_OUT, 80.5, 81.6);
  buildStation(); buildCrossing(); buildTrain();
}
function buildStation() {
  const gc = G('concrete', 38, 81.8), PY = TOWN_Y + 0.9;
  gc.box(38, TOWN_Y, 81.8, 48, 0.9, 3.2, lin(0xc8c4ba), { uv: 0.5, ao: 0.8 });
  decalRect(14, 62, 82.6, 82.95, 'decalY', PY + 0.012); decalRect(14, 62, 83.1, 83.22, 'decal', PY + 0.012);
  gc.quad([8.6, TOWN_Y + 0.01, 83.0], [14, PY, 83.0], [14, PY, 80.6], [8.6, TOWN_Y + 0.01, 80.6], [0, 0, 1, 1], lin(0xc8c4ba));
  gc.quad([8.6, TOWN_Y, 83.0], [8.6, TOWN_Y + 0.01, 83.0], [14, PY, 83.0], [14, TOWN_Y, 83.0], [0, 0, 1, 1], lin(0xb8b4aa));
  surf(14, 62, 80.2, 83.4, () => PY);
  surf(8.6, 14, 80.6, 83.0, x => lerp(TOWN_Y, PY, (x - 8.6) / 5.4));
  boxColl(14, 62, 83.45, 83.7, -50, PY + 3); boxColl(14, 62, 80.0, 80.25); boxColl(8.6, 14, 83.0, 83.3, -50, PY + 2); boxColl(8.6, 14, 80.3, 80.6, -50, PY + 2);
  const gm = G('metal', 38, 81), gp = G('paint', 38, 81);
  for (let x = 14; x <= 62; x += 3) gp.box(x, PY, 80.25, 0.06, 1.1, 0.06, lin(0x6c7768));
  gp.box(38, PY + 1.05, 80.25, 48, 0.05, 0.05, lin(0x6c7768));
  for (let x = 28; x <= 44; x += 4) gm.box(x, PY, 80.7, 0.12, 2.95, 0.12, lin(0x9aa0a5));
  gp.box(36, PY + 2.95, 81.75, 17.4, 0.1, 3.3, lin(0x6d7f8c), { topCol: lin(0x8fa0aa) });
  for (const x of [31, 36, 41]) BENCHES.push({ x, y: PY, z: 81.15, face: 0 });
  // name board
  { const F = frame(22, PY, 81.5, 0);
    for (const dx of [-1.25, 1.25]) gm.box(22 + dx, PY, 81.5, 0.08, 2.5, 0.08, lin(0x5a6066));
    lbox(gp, F, 0, 1.55, 0, 2.7, 0.9, 0.08, lin(0xf8f8f4));
    fquad(G('sign', 22, 81.5), F, 0, 2.7, 0.08, 0, 1.6, 2.6, 0.8, SIGN.station, 0.012);
    fquad(G('sign', 22, 81.5), F, 2, 2.7, 0.08, 0, 1.6, 2.6, 0.8, SIGN.station, 0.012); }
  { const F = frame(10.6, TOWN_Y, 81.8, 3);
    for (const dz of [-1.35, 1.35]) gm.box(10.6, TOWN_Y, 81.8 + dz, 0.12, 3.0, 0.12, lin(0x5a6066));
    lbox(gp, F, 0, 2.6, 0, 3.0, 0.62, 0.14, lin(0xf8f8f4));
    fquad(G('sign', 10.6, 81.8), F, 0, 3.0, 0.14, 0, 2.64, 2.4, 0.6, SIGN.stationS, 0.012); }
  for (const x of [20, 38, 56]) { gm.box(x, PY, 80.45, 0.08, 3.4, 0.08, lin(0x5a6066)); G('lamp', x, 81).box(x, PY + 3.3, 80.9, 0.3, 0.12, 0.9, lin(0xeef4ff)); light(x, PY + 3.1, 81.2, 0xe6f0ff, 8, 12); }
  VENDS.push({ x: 56.5, z: 80.75, y: PY, face: 0, v: 0 });
  gp.box(15.2, PY, 81.0, 0.35, 1.1, 0.3, lin(0x2c4c7a)); G('lamp', 15.2, 81).box(15.2, PY + 1.1, 81.0, 0.3, 0.04, 0.26, lin(0x8fd0ff));
  occl(28, 44, PY + 2.9, PY + 3.1, 80.1, 83.4);
}
function buildCrossing() {
  const post = (x, z, armDir, faceZ) => {
    const gp = G('paint', x, z);
    gp.tube([[x, TOWN_Y, z], [x, TOWN_Y + 3.4, z]], 0.08, 0.07, 10, WHITE, { colf: t => (Math.floor(t * 12) % 2 ? lin(0x151515) : lin(0xf3c300)), capTop: true });
    gp.box(x, TOWN_Y, z, 0.55, 0.22, 0.55, lin(0x4a4a48));
    // crossbuck
    const gs = G('sign', x, z), uv = SIGN.xbuck, C = [x, TOWN_Y + 3.15, z], hl = 0.72, hw = 0.1;
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      const u = [Math.cos(a), Math.sin(a), 0], v = [-Math.sin(a), Math.cos(a), 0];
      const P = (su, sv, dz) => [C[0] + u[0] * su * hl + v[0] * sv * hw, C[1] + u[1] * su * hl + v[1] * sv * hw, C[2] + dz];
      gs.quad(P(-1, -1, 0.05), P(1, -1, 0.05), P(1, 1, 0.05), P(-1, 1, 0.05), uv, WHITE, [0, 0, 1]);
      gs.quad(P(1, -1, -0.05), P(-1, -1, -0.05), P(-1, 1, -0.05), P(1, 1, -0.05), uv, WHITE, [0, 0, -1]);
    }
    // lamp housings and bell
    gp.box(x, TOWN_Y + 2.15, z, 0.95, 0.42, 0.18, lin(0x161616));
    gp.sphere(x, TOWN_Y + 3.55, z, 0.16, 0.12, 0.16, 10, 5, lin(0x2a2a2a), { thetaLen: 0.5 });
    for (const [lx, which] of [[-0.27, 'A'], [0.27, 'B']]) for (const dz of [0.1, -0.1]) {
      const geo = which === 'A' ? XING.gA : XING.gB;
      geo.tube([[x + lx, TOWN_Y + 2.36, z + dz * 0.9], [x + lx, TOWN_Y + 2.36, z + dz * 1.4]], 0.13, 0.13, 14, WHITE, { capTop: true, capBot: true });
    }
    circColl(x, z, 0.3);
    // barrier arm (animated)
    const ag = new Geo('paint'), n = 10, L = 5.0;
    for (let i = 0; i < n; i++) ag.box(0.25 + (i + 0.5) * L / n, -0.05, 0, L / n, 0.1, 0.09, i % 2 ? lin(0x151515) : lin(0xf3c300), { skip: 'lr' });
    ag.box(0.1, -0.12, 0, 0.5, 0.24, 0.2, lin(0x2a2a2a));
    const arm = new THREE.Mesh(ag.build(), MAT.paint); arm.castShadow = true;
    const piv = new THREE.Object3D(); piv.position.set(x, TOWN_Y + 1.05, z + (faceZ > 0 ? 0.3 : -0.3)); if (armDir < 0) piv.rotation.y = Math.PI; piv.add(arm); scene.add(piv);
    XING.arms.push(arm);
  };
  XING.gA = new Geo('xA'); XING.gB = new Geo('xB');
  post(-5.9, 81.1, 1, -1); post(5.9, 81.1, -1, -1); post(-5.9, 88.9, 1, 1); post(5.9, 88.9, -1, 1);
  XING.lampA = new THREE.MeshStandardMaterial({ color: 0x5a0a08, emissive: 0xff2a14, emissiveIntensity: 0, roughness: 0.3 });
  XING.lampB = XING.lampA.clone();
  scene.add(new THREE.Mesh(XING.gA.build(), XING.lampA), new THREE.Mesh(XING.gB.build(), XING.lampB));
  for (const x of [-5.9, 5.9]) LIGHTS.push({ x, y: TOWN_Y + 2.4, z: RAIL_Z, c: new THREE.Color(0xff3020), I: 0, r: 10, xing: true });
  // stop sign + speed sign near the crossing
  signPost(-6.6, 79.2, 2, 'stop'); signPost(6.6, 90.8, 0, 'speed30');
}
function signPost(x, z, face, key) {
  const gm = G('metal', x, z); gm.cyl(x, TOWN_Y, z, 0.035, 0.035, 2.6, 6, lin(0x9aa0a5));
  const F = frame(x, TOWN_Y, z, face), uv = SIGN[key], w = key === 'stop' ? 0.85 : 0.6, h = key === 'stop' ? 0.76 : 0.6;
  fquad(G('sign', x, z), F, 0, 0.04, 0.04, 0, 2.6 - h, w, h, uv, 0.03); fquad(G('paint', x, z), F, 2, 0.04, 0.04, 0, 2.6 - h, w, h, [0, 0, 1, 1], 0.03, lin(0x9a9a9a));
  circColl(x, z, 0.08);
}
const TRAIN = { g: null, x: -900, dir: 1, v: 0, state: 'run', t: 0, len: 31, stopX: 38, matA: null, matB: null, light: null, clack: 0 };
function buildTrain() {
  const gP = new Geo('paint'), gW = new Geo('window'), gS = new Geo('sign'), gM = new Geo('metal'), gA = new Geo('tA'), gB = new Geo('tB');
  const cream = lin(0xf1e9d2), green = lin(0x2b6a4a), dark = lin(0x26282a), L = 15.2, Wd = 2.56;
  for (const cx of [-7.75, 7.75]) {
    gP.box(cx, 0.75, 0, L, 1.1, Wd, green, { ao: 0.9 });
    gP.box(cx, 1.85, 0, L, 1.75, Wd, cream);
    gP.box(cx, 3.6, 0, L - 0.25, 0.2, Wd - 0.35, lin(0xc9ccce));
    gP.box(cx, 1.82, 0, L + 0.02, 0.07, Wd + 0.02, lin(0xb8a77a));
    gM.box(cx, 0.28, 0, L - 3, 0.47, 2.1, dark);
    for (const bx of [-5.0, 5.0]) {
      gM.box(cx + bx, 0.1, 0, 2.6, 0.45, 2.0, dark);
      for (const wx of [-0.9, 0.9]) for (const wz of [-0.82, 0.82]) gM.tube([[cx + bx + wx, 0.4, wz - 0.12 * Math.sign(wz)], [cx + bx + wx, 0.4, wz + 0.12 * Math.sign(wz)]], 0.4, 0.4, 12, lin(0x1b1b1b), { capTop: true, capBot: true });
    }
    for (const side of [1, -1]) {
      const z = side * (Wd / 2 + 0.012);
      const Q = (x0, x1, y0, y1, uv) => side > 0 ? gW.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], uv, WHITE, [0, 0, 1]) : gW.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], uv, WHITE, [0, 0, -1]);
      for (let i = 0; i < 5; i++) { const x = cx - L / 2 + 2.6 + i * 2.5; if (Math.abs(x - cx) > 2.4 && Math.abs(x - cx) < 4.6) continue; Q(x - 0.7, x + 0.7, 2.05, 3.05, WIN[WI.trainWin]); }
      for (const dx of [-3.55, 3.55]) Q(cx + dx - 0.6, cx + dx + 0.6, 0.85, 3.1, WIN[WI.trainDoor]);
    }
  }
  for (const ex of [-1, 1]) {
    const x = ex * (7.75 + L / 2 + 0.012), Q = (z0, z1, y0, y1, uv, g) => ex > 0 ? g.quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], uv, WHITE, [1, 0, 0]) : g.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], uv, WHITE, [-1, 0, 0]);
    Q(-1.0, 1.0, 2.0, 3.1, WIN[WI.trainWin], gW);
    Q(-0.55, 0.55, 3.18, 3.52, SIGN.trainDest, gS);
    for (const lz of [-0.85, 0.85]) Q(lz - 0.16, lz + 0.16, 1.25, 1.5, SIGN.white, ex > 0 ? gA : gB);
  }
  // pantograph
  { const px = -7.75, c = lin(0x3a3a3a);
    gM.box(px, 3.8, 0, 1.2, 0.12, 1.0, c);
    gM.tube([[px - 0.5, 3.92, 0], [px, 4.55, 0], [px + 0.5, 3.92, 0]], 0.03, 0.03, 4, c);
    gM.tube([[px - 0.5, 4.9, 0], [px, 4.55, 0], [px + 0.5, 4.9, 0]], 0.03, 0.03, 4, c);
    gM.box(px, 4.9, 0, 0.12, 0.05, 1.6, c); }
  TRAIN.matA = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 3 });
  TRAIN.matB = new THREE.MeshStandardMaterial({ color: 0x661010, emissive: 0xff2020, emissiveIntensity: 2 });
  const grp = new THREE.Group();
  for (const [g, m] of [[gP, MAT.paint], [gW, MAT.window], [gS, MAT.sign], [gM, MAT.metal], [gA, TRAIN.matA], [gB, TRAIN.matB]]) { const mesh = new THREE.Mesh(g.build(), m); mesh.castShadow = m !== MAT.window; mesh.receiveShadow = true; grp.add(mesh); }
  grp.position.set(TRAIN.x, RAIL_TOP, RAIL_Z);
  scene.add(grp); TRAIN.g = grp;
  TRAIN.light = { x: 0, y: RAIL_TOP + 1.4, z: RAIL_Z, c: new THREE.Color(0xfff2dc), I: 0, r: 22, dyn: true };
  LIGHTS.push(TRAIN.light);
}

// ============================================================ coast
function buildCoast() {
  const openings = [[70.4, 89.6], [-42, -36], [136, 142]];
  for (let x = -1500; x < 1500; x += 100) {
    let segs = [[x, x + 100]];
    for (const [g0, g1] of openings) segs = segs.flatMap(([a, b]) => (g1 <= a || g0 >= b) ? [[a, b]] : [[a, g0], [g1, b]].filter(([p, q]) => q - p > 0.1));
    for (const [a, b] of segs) {
      const cx = (a + b) / 2;
      G('concrete', cx, 103.6).box(cx, -1.5, 103.6, b - a, TOWN_Y + 0.9 + 1.5, 1.2, lin(0xcfcbc2), { uv: 0.4, ao: 0.55 });
      if (Math.abs(cx) < 420) boxColl(a, b, 103.0, 104.2, -50, TOWN_Y + 0.9);
    }
    for (const [g0, g1] of openings) if (g0 > x && g1 < x + 100 && g0 !== 70.4) G('concrete', (g0 + g1) / 2, 103.6).box((g0 + g1) / 2, -1.5, 103.6, g1 - g0, TOWN_Y + 1.5, 1.2, lin(0xcfcbc2), { uv: 0.4, ao: 0.55 });
  }
  // the coastal road continues beyond the painted town map
  for (const [x0, x1] of [[-1500, -318], [318, 1500]]) {
    const cx = (x0 + x1) / 2;
    groundQuad(G('asphaltS', cx, 95), x0, x1, 89.5, 100, TOWN_Y + 0.006, [x0 * 0.21, 89.5 * 0.21, x1 * 0.21, 100 * 0.21]);
    groundQuad(G('paveS', cx, 101.5), x0, x1, 100, 103, TOWN_Y + 0.006, [x0 * 0.5, 100 * 0.5, x1 * 0.5, 103 * 0.5]);
  }
  for (const [x0, x1] of [[-42, -36], [136, 142]]) {
    const zb = 111, yb = H((x0 + x1) / 2, zb) + 0.05;
    G('concrete', (x0 + x1) / 2, 104.2).box((x0 + x1) / 2, -1, 104.6, x1 - x0, TOWN_Y + 1, 0.8, lin(0xcfcbc2));
    stepsAlong(x0, x1, 105.0, TOWN_Y, zb, yb, 16, 'concrete', lin(0xd5d1c8));
    surf(x0, x1, 103.0, 105.0, () => TOWN_Y);
    surf(x0, x1, 105.0, zb, (x, z) => lerp(TOWN_Y, yb, (z - 105) / (zb - 105)));
    for (const sx of [x0 - 0.25, x1 + 0.25]) { G('concrete', sx, 108).box(sx, yb - 0.5, (105 + zb) / 2, 0.5, TOWN_Y - yb + 1.4, zb - 105, lin(0xc5c1b8)); boxColl(sx - 0.25, sx + 0.25, 104.2, zb); }
    VENDS.push({ x: x0 - 3.2, z: 102.4, face: 2, v: 2 });
  }
  // tetrapods near the river mouth
  const tetra = (x, y, z, s, r) => {
    const g = G('concrete', x, z), dirs = [[0, 1, 0], [0.943, -0.333, 0], [-0.471, -0.333, 0.816], [-0.471, -0.333, -0.816]];
    const cr = Math.cos(r), sr = Math.sin(r);
    for (const d of dirs) { const dd = [d[0] * cr - d[2] * sr, d[1], d[0] * sr + d[2] * cr]; g.tube([[x, y, z], [x + dd[0] * 1.3 * s, y + dd[1] * 1.3 * s, z + dd[2] * 1.3 * s]], 0.42 * s, 0.22 * s, 8, lin(0xbab6ad), { capTop: true }); }
    circColl(x, z, 1.0 * s);
  };
  for (let i = 0; i < 16; i++) { const sx = i < 8 ? -1 : 1, x = RIVER_X + sx * rnd(10.5, 17), z = rnd(105.5, 113); tetra(x, H(x, z) + 0.45, z, rnd(0.8, 1.0), rnd(0, TAU)); }
  for (let x = -300; x <= 300; x += rnd(24, 36)) { if (Math.abs(x - RIVER_X) < 20 || (x > -48 && x < -30) || (x > 130 && x < 148)) continue; TREES.push({ x, z: rnd(106, 108.5), kind: 'pine', size: rnd(0.8, 1.05) }); }
  for (let x = -380; x <= 380; x += 30) if (Math.abs(x) > 14 && Math.abs(x - RIVER_X) > 14) streetLamp(x, 102.6, 2);
  buildIsland();
}
const ISLAND = { x: 330, z: 560, R: 125 };
const FOREST_PTS = [];
function buildIsland() {
  const { x: cx, z: cz, R } = ISLAND, NR = 26, NA = 72, g = new Geo('island');
  const hf = (r, a) => { const t = r / R, n = fbm(Math.cos(a) * 2.3 + 5, Math.sin(a) * 2.3 + 2, 3); const top = 50 * Math.pow(Math.max(0, 1 - t / 0.8), 1.15) * (0.78 + 0.45 * n); return t < 0.8 ? top + 2 * (1 - t) : lerp(2, -7, smoothstep(0.8, 1.15, t)); };
  const P = [];
  for (let i = 0; i <= NR; i++) { const r = R * 1.15 * i / NR, row = []; for (let j = 0; j <= NA; j++) { const a = j / NA * TAU; row.push([cx + Math.cos(a) * r, hf(r, a), cz + Math.sin(a) * r]); } P.push(row); }
  const idx = [];
  for (let i = 0; i <= NR; i++) for (let j = 0; j <= NA; j++) {
    const p = P[i][j], pr = P[Math.min(NR, i + 1)][j], pl = P[Math.max(0, i - 1)][j], pa = P[i][(j + 1) % (NA + 1)], pb = P[i][(j - 1 + NA) % NA];
    let n = i === 0 ? [0, 1, 0] : norm3(cross3(sub3(pa, pb), sub3(pr, pl)));
    if (n[1] < 0) n = scl3(n, -1);
    const slope = 1 - n[1];
    let c = mixc(lin(0x2f4d22), lin(0x55683a), hash2(i, j) * 0.5);
    if (slope > 0.45) c = mixc(c, lin(0x6e6152), smoothstep(0.45, 0.7, slope));
    if (p[1] < 2.2) c = mixc(lin(0xd9c9a4), c, smoothstep(1.2, 2.2, p[1]));
    g.vert(p, n, 0, 0, c);
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + 1, c = a + NA + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
  g.i = idx;
  const m = regMat('island', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  const mesh = new THREE.Mesh(g.build(), m); mesh.receiveShadow = true; scene.add(mesh);
  for (let k = 0; k < 260; k++) { const r = Math.sqrt(rand()) * R * 0.74, a = rnd(0, TAU); FOREST_PTS.push([cx + Math.cos(a) * r, hf(r, a) - 0.5, cz + Math.sin(a) * r, rnd(0.8, 1.3)]); }
  // lighthouse
  const lx = cx + 12, lz = cz - 8, ly = hf(Math.hypot(12, 8), Math.atan2(-8, 12)) - 0.5, gp = G('paint', lx, lz);
  gp.cyl(lx, ly, lz, 2.2, 1.5, 20, 16, lin(0xf6f4ee));
  gp.cyl(lx, ly + 20, lz, 2.3, 2.3, 0.35, 16, lin(0x3a3a3a));
  G('lamp', lx, lz).cyl(lx, ly + 20.35, lz, 1.1, 1.1, 1.7, 12, lin(0xfff3c8));
  gp.cyl(lx, ly + 22.05, lz, 1.4, 0.1, 1.4, 12, lin(0xc8402c), { bottom: true });
  LIGHTHOUSE.pos.set(lx, ly + 21.2, lz);
}
const LIGHTHOUSE = { pos: new THREE.Vector3(), beam: null };

// ============================================================ park and small props
function buildPark() {
  const gm = G('metal', -100, 38), gp = G('paint', -100, 38), c = lin(0x2d6fb2);
  // fence with entrances
  for (const [x0, x1, z0, z1] of [[-127, -100, 24.3, 24.3], [-90, -63, 24.3, 24.3], [-127, -63, 51.7, 51.7], [-126.7, -126.7, 24, 34], [-126.7, -126.7, 42, 52], [-63.3, -63.3, 24, 34], [-63.3, -63.3, 42, 52]]) {
    const L = Math.hypot(x1 - x0, z1 - z0), ax = x1 !== x0;
    gp.box((x0 + x1) / 2, TOWN_Y + 0.5, (z0 + z1) / 2, ax ? L : 0.06, 0.06, ax ? 0.06 : L, lin(0x5d7d4a));
    for (let t = 0; t <= L; t += 2) gp.box(ax ? x0 + t : x0, TOWN_Y, ax ? z0 : z0 + t, 0.07, 0.6, 0.07, lin(0x5d7d4a));
    boxColl(Math.min(x0, x1) - 0.12, Math.max(x0, x1) + 0.12, Math.min(z0, z1) - 0.12, Math.max(z0, z1) + 0.12, -50, TOWN_Y + 0.6);
  }
  // swings
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) gm.tube([[-112 + sx * 2.4, TOWN_Y, 34 + sz * 0.9], [-112 + sx * 2.4, TOWN_Y + 2.5, 34]], 0.06, 0.06, 6, c);
  gm.tube([[-114.5, TOWN_Y + 2.5, 34], [-109.5, TOWN_Y + 2.5, 34]], 0.07, 0.07, 8, c);
  for (const sx of [-1.2, 1.2]) { for (const dz of [-0.22, 0.22]) gm.box(-112 + sx + dz, TOWN_Y + 0.55, 34, 0.015, 1.95, 0.015, lin(0x9a9a9a)); gp.box(-112 + sx, TOWN_Y + 0.5, 34, 0.55, 0.05, 0.25, lin(0xe2b13c)); }
  boxColl(-114.6, -109.4, 33, 35, -50, TOWN_Y + 2.6);
  // slide
  { const x = -101, z = 45; gp.box(x, TOWN_Y, z, 1.2, 1.8, 1.2, lin(0xd94b3c), { ao: 0.8 }); gm.box(x, TOWN_Y + 1.8, z, 1.3, 0.08, 1.3, lin(0xf0c33c));
    gm.quad([x - 0.5, TOWN_Y + 1.85, z + 0.6], [x + 0.5, TOWN_Y + 1.85, z + 0.6], [x + 0.5, TOWN_Y + 0.25, z + 3.4], [x - 0.5, TOWN_Y + 0.25, z + 3.4], [0, 0, 1, 1], lin(0xc9cdd1));
    gm.quad([x + 0.5, TOWN_Y + 1.8, z + 0.6], [x - 0.5, TOWN_Y + 1.8, z + 0.6], [x - 0.5, TOWN_Y + 0.2, z + 3.4], [x + 0.5, TOWN_Y + 0.2, z + 3.4], [0, 0, 1, 1], lin(0x8a8e92));
    boxColl(x - 0.7, x + 0.7, z - 0.7, z + 3.4, -50, TOWN_Y + 1.9); }
  // sandbox
  for (const [w, d, ox, oz] of [[4, 0.25, 0, 1.9], [4, 0.25, 0, -1.9], [0.25, 4, 1.9, 0], [0.25, 4, -1.9, 0]]) G('concrete', -117, 46).box(-117 + ox, TOWN_Y, 46 + oz, w, 0.3, d, lin(0xcfcac0));
  // public toilet
  { const F = frame(-69, TOWN_Y, 47, 3); lbox(G('tilewall', -69, 47), F, 0, 0, 0, 5, 3, 4, lin(0xd8cdbd), { uv: 0.5, ao: 0.8 });
    gableRoof(F, 5, 4, 3, 0.9, 0.4, true, lin(0x4a5462), 'tilewall', lin(0xd8cdbd));
    fquad(G('window', -69, 47), F, 0, 5, 4, -1, 0, 0.9, 2.0, WIN[WI.aptDoor]); fquad(G('window', -69, 47), F, 0, 5, 4, 1, 0, 0.9, 2.0, WIN[WI.aptDoor]);
    boxColl(-71.2, -66.8, 44.3, 49.7); light(-71.8, TOWN_Y + 2.6, 47, 0xe8f0ff, 5, 8); }
  // clock post
  gm.cyl(-95, TOWN_Y, 31, 0.08, 0.08, 3.4, 8, lin(0x3d4a3a)); gp.cyl(-95, TOWN_Y + 3.4, 31, 0.36, 0.36, 0.16, 16, lin(0xf2f2ee)); circColl(-95, 31, 0.15);
  for (const [x, z] of [[-110, 28], [-80, 30], [-78, 46], [-120, 40], [-90, 49], [-104, 32], [-72, 36]]) TREES.push({ x, z, kind: 'sakura', lit: 0.6, size: rnd(0.85, 1.05), y: TOWN_Y });
  for (const [x, z, f] of [[-105, 26.2, 0], [-85, 26.2, 0], [-92, 49.8, 2], [-122, 30, 1], [-66, 32, 3]]) BENCHES.push({ x, z, face: f });
  hanamiSheet(-82, 38); hanamiSheet(-115, 29); hanamiSheet(-88, 46);
  for (const [x, z] of [[-100, 30], [-78, 42], [-118, 46]]) { gm.cyl(x, TOWN_Y, z, 0.07, 0.06, 4.2, 8, lin(0x3d4a3a)); G('lamp', x, z).sphere(x, TOWN_Y + 4.3, z, 0.22, 0.22, 0.22, 10, 8, lin(0xfff1d8)); light(x, TOWN_Y + 4.2, z, 0xffe6c0, 8, 12); circColl(x, z, 0.12); }
}
function buildVending(V) {
  const y = V.y ?? TOWN_Y, F = frame(V.x, y, V.z, V.face), body = [lin(0xd22e2a), lin(0x1f6fb8), lin(0xf2f2f2)][V.v];
  const gp = G('paint', V.x, V.z);
  lbox(gp, F, 0, 0, 0, 1.0, 1.83, 0.72, body, { ao: 0.85 });
  fquad(G('sign', V.x, V.z), F, 0, 1.0, 0.72, 0, 0.08, 0.92, 1.7, SIGN['vend' + V.v], 0.012);
  lbox(gp, F, 0.78, 0, 0.1, 0.45, 0.9, 0.45, lin(0x3a6ea8));
  const fp = F.p(0, 0, 1.2), bb = frameAABB(F, 1.7, 0.8);
  boxColl(bb[0], bb[1], bb[2], bb[3], -50, y + 1.9);
  light(fp[0], y + 1.3, fp[2], 0xe8f4ff, 4.5, 7);
  INTER.push({ x: fp[0], y: y + 1.2, z: fp[2], r: 1.7, label: '买一瓶饮料（¥130）', act: () => buyDrink(V) });
}
function buildBench(B) {
  const y = B.y ?? H(B.x, B.z), F = frame(B.x, y, B.z, B.face), gw = G('wood', B.x, B.z), gm = G('metal', B.x, B.z);
  for (let i = 0; i < 4; i++) lbox(gw, F, 0, 0.42, -0.2 + i * 0.14, 1.7, 0.04, 0.11, lin(0x9a7450));
  for (let i = 0; i < 2; i++) lbox(gw, F, 0, 0.62 + i * 0.16, -0.36, 1.7, 0.1, 0.04, lin(0x9a7450));
  for (const sx of [-0.75, 0.75]) lbox(gm, F, sx, 0, -0.05, 0.06, 0.44, 0.5, lin(0x3a3d40));
  const bb = frameAABB(F, 1.8, 0.7); boxColl(bb[0], bb[1], bb[2], bb[3], -50, y + 0.5);
  const fp = F.p(0, 0, 0.9);
  INTER.push({ x: fp[0], y: y + 0.8, z: fp[2], r: 1.6, label: '坐下来赏花', act: () => sitOn(B, F, y) });
}
function buildProps() {
  for (const V of VENDS) buildVending(V);
  for (const B of BENCHES) buildBench(B);
  // post box
  { const x = 16, z = 73.5, g = G('paint', x, z); g.box(x, TOWN_Y, z, 0.12, 0.7, 0.12, lin(0x333333)); g.box(x, TOWN_Y + 0.7, z, 0.55, 0.85, 0.45, lin(0xd0302a)); g.cyl(x, TOWN_Y + 1.55, z, 0.29, 0.29, 0.1, 12, lin(0xd0302a)); circColl(x, z, 0.35); }
  // bus stop
  { const x = 19, z = 74.5, gm = G('metal', x, z); gm.cyl(x, TOWN_Y, z, 0.05, 0.05, 2.4, 8, lin(0x9aa0a5)); const F = frame(x, TOWN_Y, z, 3); fquad(G('sign', x, z), F, 0, 0.06, 0.06, 0, 2.0, 0.6, 0.6, SIGN.busstop, 0.04); fquad(G('sign', x, z), F, 2, 0.06, 0.06, 0, 2.0, 0.6, 0.6, SIGN.busstop, 0.04); circColl(x, z, 0.1); }
  // festival posters on a board at the plaza
  { const F = frame(26, TOWN_Y, 60.5, 0); lbox(G('wood', 26, 60.5), F, 0, 0, 0, 2.4, 2.2, 0.15, lin(0x6b4a30)); for (let i = 0; i < 3; i++) fquad(G('sign', 26, 60.5), F, 0, 2.4, 0.15, -0.75 + i * 0.75, 1.0, 0.6, 0.8, SIGN.poster, 0.012); boxColl(24.7, 27.3, 60.3, 60.7); }
  // stop signs at side streets meeting the main street
  for (const e of EW) if (!e.pave) { signPost(-12.6, e.z - e.w / 2 - 0.4, 3, 'stop'); signPost(12.6, e.z + e.w / 2 + 0.4, 1, 'stop'); }
  // curve mirrors
  for (const [x, z] of [[-57.3, -53.3], [-132.7, -46.7], [127.3, 16.3], [62.6, -46.6], [-57.3, 51.7]]) {
    const gm = G('metal', x, z); gm.cyl(x, TOWN_Y, z, 0.05, 0.05, 3.0, 8, lin(0xe0702a));
    const geo = new THREE.CircleGeometry(0.42, 24), m = new THREE.Mesh(geo, MIRROR_MAT); m.position.set(x, TOWN_Y + 3.1, z); m.lookAt(x + 1, TOWN_Y + 3.0, z + 1); scene.add(m);
    gm.tube([[x, TOWN_Y + 3.1, z], [x - 0.02, TOWN_Y + 3.1, z - 0.02]], 0.46, 0.46, 20, lin(0xe0702a), { capBot: true });
    circColl(x, z, 0.1);
  }
}
const MIRROR_MAT = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.04 });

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

// ============================================================ collision grid & ground
const CG = { cell: 8, map: new Map() };
function buildCollGrid() {
  COLL.forEach((c, i) => {
    const x0 = c.t ? c.x - c.r : c.x0, x1 = c.t ? c.x + c.r : c.x1, z0 = c.t ? c.z - c.r : c.z0, z1 = c.t ? c.z + c.r : c.z1;
    if (x1 - x0 > 3000) return;
    for (let gx = Math.floor(x0 / CG.cell); gx <= Math.floor(x1 / CG.cell); gx++) for (let gz = Math.floor(z0 / CG.cell); gz <= Math.floor(z1 / CG.cell); gz++) {
      const k = gx * 4096 + gz; let a = CG.map.get(k); if (!a) CG.map.set(k, a = []); a.push(i);
    }
  });
}
function groundAt(x, z, y) {
  let g = H(x, z);
  for (let i = 0; i < SURF.length; i++) { const s = SURF[i]; if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) { const h = s.f(x, z); if (h > g && h < y + 1.3) g = h; } }
  return g;
}
function onSurface(x, z) { for (const s of SURF) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return true; return false; }
let collStamp = 0; const collSeen = new Int32Array(200000);
function resolve(x, z, y, r) {
  for (let it = 0; it < 3; it++) {
    collStamp++;
    const gx0 = Math.floor((x - r) / CG.cell), gx1 = Math.floor((x + r) / CG.cell), gz0 = Math.floor((z - r) / CG.cell), gz1 = Math.floor((z + r) / CG.cell);
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const a = CG.map.get(gx * 4096 + gz); if (!a) continue;
      for (const i of a) {
        if (collSeen[i] === collStamp) continue; collSeen[i] = collStamp;
        const c = COLL[i];
        if (c.y1 < y + 0.4 || c.y0 > y + 1.7) continue;
        if (c.t === 0) {
          const cx = clamp(x, c.x0, c.x1), cz = clamp(z, c.z0, c.z1), dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
          if (d2 >= r * r) continue;
          if (d2 > 1e-10) { const d = Math.sqrt(d2), k = (r - d) / d; x += dx * k; z += dz * k; }
          else { const l = x - c.x0, rr = c.x1 - x, b = z - c.z0, t = c.z1 - z, m = Math.min(l, rr, b, t); if (m === l) x = c.x0 - r; else if (m === rr) x = c.x1 + r; else if (m === b) z = c.z0 - r; else z = c.z1 + r; }
        } else {
          const dx = x - c.x, dz = z - c.z, d2 = dx * dx + dz * dz, R = r + c.r;
          if (d2 >= R * R) continue;
          const d = Math.sqrt(d2) || 1e-4; x = c.x + dx / d * R; z = c.z + dz / d * R;
        }
      }
    }
  }
  return [x, z];
}

// ============================================================ player
const PL = { pos: new THREE.Vector3(66.5, TOWN_Y, -8), vel: new THREE.Vector3(), yaw: 0, pitch: 0, onGround: true, r: 0.32, eye: 1.62, bob: 0, bobAmt: 0, step: 0, sitting: null, jumpQ: false, lastSurf: 'stone' };
const KEYIN = {};
const TOUCH = { mx: 0, mz: 0, run: false, sprint: false, active: false };
const LOOK = { sens: 0.0022, locked: false, drag: false, lx: 0, ly: 0 };
function surfaceType(x, z, y) {
  if (y > TOWN_Y + 10 && (padDist(PADS[0], x, z) < 1 || padDist(PADS[1], x, z) < 1)) return Math.abs(x) < 3 && z > -170 ? 'stone' : 'gravel';
  if (z > 104.5) return 'sand';
  if (Math.abs(x - RIVER_X) < 11 && z > -51.7 && z < -48.3) return 'wood';
  const k = ZONE.res / ZONE.size, px = Math.floor((x - ZONE.x0) * k), pz = Math.floor((z - ZONE.z0) * k);
  if (px < 0 || pz < 0 || px >= ZONE.res || pz >= ZONE.res) return 'grass';
  if (!surfaceType.data) surfaceType.data = zg.getImageData(0, 0, ZONE.res, ZONE.res).data;
  const o = (pz * ZONE.res + px) * 4, d = surfaceType.data;
  if (onSurface(x, z) && Math.abs(x) < 3) return 'gravel';
  if (d[o] > 128) return 'asphalt'; if (d[o + 1] > 128) return 'grass'; if (d[o + 2] > 128) return 'stone';
  return 'gravel';
}
const _fw = new THREE.Vector3();
function playerUpdate(dt) {
  if (PL.sitting) {
    const s = PL.sitting, p = s.F.p(0, 1.18, 0.08);
    camera.position.set(p[0], s.y + 1.18, p[2]);
    camera.rotation.set(PL.pitch, PL.yaw, 0, 'YXZ');
    return;
  }
  let fx = 0, fz = 0;
  if (KEYIN.KeyW || KEYIN.ArrowUp) fz += 1; if (KEYIN.KeyS || KEYIN.ArrowDown) fz -= 1;
  if (KEYIN.KeyD || KEYIN.ArrowRight) fx += 1; if (KEYIN.KeyA || KEYIN.ArrowLeft) fx -= 1;
  fx += TOUCH.mx; fz += TOUCH.mz;
  const len = Math.hypot(fx, fz); if (len > 1) { fx /= len; fz /= len; }
  const run = KEYIN.ShiftLeft || KEYIN.ShiftRight || TOUCH.run || TOUCH.sprint, speed = run ? 7.2 : 3.9;
  const sy = Math.sin(PL.yaw), cy = Math.cos(PL.yaw);
  const wx = (-sy * fz + cy * fx) * speed, wz = (-cy * fz - sy * fx) * speed;
  const k = PL.onGround ? 1 - Math.exp(-dt * 11) : 1 - Math.exp(-dt * 1.5);
  PL.vel.x += (wx - PL.vel.x) * k; PL.vel.z += (wz - PL.vel.z) * k;
  PL.vel.y -= 22 * dt;
  if (PL.jumpQ && PL.onGround) { PL.vel.y = 6.0; PL.onGround = false; sfx.step('jump'); }
  PL.jumpQ = false;
  const ox = PL.pos.x, oz = PL.pos.z, oy = PL.pos.y;
  let [nx, nz] = resolve(ox + PL.vel.x * dt, oz + PL.vel.z * dt, oy, PL.r);
  const blocked = (x, z) => {
    const g = groundAt(x, z, oy), g0 = groundAt(ox, oz, oy);
    if (g - oy > 0.55) return true;
    if (H(x, z) < -0.75 && !onSurface(x, z)) return true;
    if (!onSurface(x, z) && g - g0 > 0.02) { const hx = H(x + 0.5, z) - H(x - 0.5, z), hz = H(x, z + 0.5) - H(x, z - 0.5); if (Math.hypot(hx, hz) > 1.25) return true; }
    if (Math.abs(x) > 700 || z < -600 || z > 300) return true;
    return false;
  };
  if (blocked(nx, nz)) {
    if (!blocked(nx, oz)) nz = oz; else if (!blocked(ox, nz)) nx = ox; else { nx = ox; nz = oz; }
  }
  // the train pushes the player off the tracks
  if (TRAIN.g && Math.abs(nz - RAIL_Z) < 1.9 && Math.abs(nx - TRAIN.x) < TRAIN.len / 2 + 0.6 && oy < RAIL_TOP + 3.5) nz = RAIL_Z + (nz < RAIL_Z ? -1.95 : 1.95);
  [nx, nz] = pushFromPeople(nx, nz, oy); [nx, nz] = pushFromCars(nx, nz, oy);
  PL.pos.x = nx; PL.pos.z = nz;
  PL.pos.y += PL.vel.y * dt;
  const g = groundAt(PL.pos.x, PL.pos.z, PL.pos.y);
  if (PL.pos.y <= g) { if (!PL.onGround && PL.vel.y < -6) sfx.step('land'); PL.pos.y = g; PL.vel.y = 0; PL.onGround = true; }
  else if (PL.onGround && PL.pos.y - g < 0.62 && PL.vel.y <= 0) { PL.pos.y = g; PL.vel.y = 0; }
  else PL.onGround = false;
  // head bob and footsteps
  const hs = Math.hypot(PL.vel.x, PL.vel.z);
  PL.bobAmt += ((PL.onGround && hs > 0.5 ? 1 : 0) - PL.bobAmt) * (1 - Math.exp(-dt * 8));
  PL.bob += dt * hs * 1.75;
  if (PL.onGround && hs > 0.5 && Math.floor(PL.bob / Math.PI) !== PL.step) { PL.step = Math.floor(PL.bob / Math.PI); sfx.step(surfaceType(PL.pos.x, PL.pos.z, PL.pos.y), run); }
  const bobY = Math.abs(Math.sin(PL.bob)) * 0.055 * PL.bobAmt * (run ? 1.4 : 1), bobX = Math.cos(PL.bob) * 0.025 * PL.bobAmt;
  camera.position.set(PL.pos.x + Math.cos(PL.yaw) * bobX, PL.pos.y + PL.eye + bobY, PL.pos.z - Math.sin(PL.yaw) * bobX);
  camera.rotation.set(PL.pitch, PL.yaw, Math.sin(PL.bob) * 0.004 * PL.bobAmt, 'YXZ');
}
// ---- interactions
let INTER_CUR = null;
function updateInteract() {
  INTER_CUR = null;
  if (PL.sitting) { setPrompt('起身'); return; }
  camera.getWorldDirection(_fw);
  let best = 1e9;
  for (const it of INTER) {
    if (it.hidden) continue;
    const dx = it.x - camera.position.x, dy = (it.y ?? PL.pos.y + 1) - camera.position.y, dz = it.z - camera.position.z, d = Math.hypot(dx, dy, dz);
    if (d > it.r + 0.8) continue;
    const facing = (dx * _fw.x + dy * _fw.y + dz * _fw.z) / (d + 1e-4);
    if (facing < 0.3 && d > 1.0) continue;
    const score = d - facing;
    if (score < best) { best = score; INTER_CUR = it; }
  }
  const np = nearestPerson(_fw);
  if (np && np.score < best - 0.2) INTER_CUR = np.p.inter;
  setPrompt(INTER_CUR ? INTER_CUR.label : null);
}
let promptText = null;
function setPrompt(t) { if (t === promptText) return; promptText = t; const el = $('prompt'); if (!t) el.classList.add('hidden'); else { $('promptT').textContent = t; el.classList.remove('hidden'); } }
function doInteract() {
  if (PL.sitting) { standUp(); return; }
  if (INTER_CUR) INTER_CUR.act();
}
function sitOn(B, F, y) {
  PL.sitting = { B, F, y };
  const d = F.n(0, 0, 1); PL.yaw = Math.atan2(-d[0], -d[2]); PL.pitch = 0.05;
  $('sitnote').classList.remove('hidden');
  TOD.sitBoost = true; sfx.ui();
}
function standUp() {
  const s = PL.sitting; PL.sitting = null; $('sitnote').classList.add('hidden'); TOD.sitBoost = false;
  const p = s.F.p(0, 0, 1.0); PL.pos.set(p[0], groundAt(p[0], p[2], s.y + 0.5), p[2]); PL.vel.set(0, 0, 0);
}


// ============================================================ touch controls (iPad edition & other tablets)
// left side: a stick that appears under the thumb (hold it at the rim to run); right side: drag to look around.
const TC = { joy: null, jx: 0, jy: 0, push: 0, rimT: 0, look: null, lx: 0, ly: 0, act: false, lbl: '', hintT: 12 };
function joyR() { return Math.round(clamp(Math.min(innerWidth, innerHeight) * 0.085, 50, 80)); }
function audioWake() { try { if (AUD.ctx && AUD.ctx.state !== 'running') { const p = AUD.ctx.resume(); if (p && p.catch) p.catch(() => { }); } } catch (e) { } }
function enterFS() {
  const d = document.documentElement, f = d.requestFullscreen || d.webkitRequestFullscreen;
  if (!f || document.fullscreenElement || document.webkitFullscreenElement) return;
  try { const p = f.call(d); if (p && p.catch) p.catch(() => { }); } catch (e) { }
}
function layoutJoy() {
  const R = joyR(), b = $('joyBase'), h = $('joyHint');
  b.style.width = b.style.height = 2 * R + 'px'; b.style.margin = -R + 'px 0 0 ' + -R + 'px';
  if (TC.joy === null) {
    const sl = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sal')) || 0, sb = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sab')) || 0;
    TC.hx = sl + R + 46; TC.hy = innerHeight - sb - R - 40;
    b.style.left = TC.hx + 'px'; b.style.top = TC.hy + 'px';
    h.style.left = TC.hx + 'px'; h.style.top = TC.hy + R + 10 + 'px';
  }
}
function bindTouch() {
  document.documentElement.classList.add('touch');
  const L = $('touch'), base = $('joyBase'), knob = $('joyK');
  const home = () => { base.classList.remove('on'); knob.style.transform = ''; knob.classList.remove('run'); TC.joy = null; TC.push = 0; TOUCH.mx = TOUCH.mz = 0; TOUCH.sprint = false; layoutJoy(); };
  const press = (id, fn) => {
    const b = $(id);
    b.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); b.classList.add('down'); audioWake(); fn(); }, { passive: false });
    const up = e => { e.stopPropagation(); b.classList.remove('down'); };
    b.addEventListener('touchend', up); b.addEventListener('touchcancel', up);
    b.addEventListener('click', fn);   // mouse / trackpad on an iPad with a keyboard case
  };
  L.addEventListener('touchstart', e => {
    e.preventDefault();
    if (STATE !== 'play') return;
    audioWake();
    for (const t of e.changedTouches) {
      if (t.target.closest && t.target.closest('.tb')) continue;
      if (TC.joy === null && t.clientX < innerWidth * 0.45) {
        TC.joy = t.identifier; TC.jx = t.clientX; TC.jy = t.clientY; TC.rimT = 0; TC.push = 0;   // rimT: when the thumb reached the rim (ms)
        base.classList.add('on'); base.style.left = TC.jx + 'px'; base.style.top = TC.jy + 'px';
        TC.hintT = Math.min(TC.hintT, 0);
      } else if (TC.look === null) { TC.look = t.identifier; TC.lx = t.clientX; TC.ly = t.clientY; }
    }
  }, { passive: false });
  L.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === TC.joy) {
        const R = joyR(); let dx = t.clientX - TC.jx, dy = t.clientY - TC.jy, l = Math.hypot(dx, dy);
        const lim = R * 1.3;
        if (l > lim) {   // a thumb that wandered past the rim drags the stick along
          const k = (l - lim) / l; TC.jx += dx * k; TC.jy += dy * k; dx -= dx * k; dy -= dy * k; l = lim;
          base.style.left = TC.jx + 'px'; base.style.top = TC.jy + 'px';
        }
        const m = Math.min(1, l / R), ux = l > 1e-3 ? dx / l : 0, uy = l > 1e-3 ? dy / l : 0;
        // small dead zone, then a soft curve so slow walking is easy
        const a = smoothstep(0.08, 1, m) * 0.35 + clamp((m - 0.08) / 0.92, 0, 1) * 0.65;
        TOUCH.mx = ux * a; TOUCH.mz = -uy * a; TC.push = l / R;
        knob.style.transform = `translate(calc(-50% + ${(ux * m * R * 0.78).toFixed(1)}px), calc(-50% + ${(uy * m * R * 0.78).toFixed(1)}px))`;
      } else if (t.identifier === TC.look) {
        if (STATE === 'play') {
          const k = 3.1 / Math.max(innerWidth, innerHeight) * SETTINGS.sens;
          PL.yaw -= (t.clientX - TC.lx) * k; PL.pitch = clamp(PL.pitch - (t.clientY - TC.ly) * k * 0.9, -1.4, 1.4);
        }
        TC.lx = t.clientX; TC.ly = t.clientY;
      }
    }
  }, { passive: false });
  const end = e => { for (const t of e.changedTouches) { if (t.identifier === TC.joy) home(); if (t.identifier === TC.look) TC.look = null; } };
  L.addEventListener('touchend', end); L.addEventListener('touchcancel', end);
  // a trackpad or mouse on the touch layer still looks around by dragging
  L.addEventListener('mousedown', e => { if (STATE === 'play' && !(e.target.closest && e.target.closest('.tb'))) LOOK.drag = true; });
  press('tJ', () => { if (STATE === 'play') PL.jumpQ = true; });
  press('tR', () => { TOUCH.run = !TOUCH.run; $('tR').classList.toggle('on', TOUCH.run); });
  press('tE', () => { if (STATE === 'play') doInteract(); });
  press('tM', () => { if (STATE === 'play') openBook(); });
  press('tC', () => { if (STATE === 'play') takePhoto(); });
  press('tT', () => { if (STATE === 'play') cycleTime(); });
  press('tP', () => { if (STATE === 'play') openPause(); });
  // pinch / double-tap zoom and the iOS magnifier must never steal the game
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });
  document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
  document.addEventListener('touchstart', audioWake, { passive: true });
  addEventListener('orientationchange', () => setTimeout(() => { resizeAll(); layoutJoy(); }, 350));
  addEventListener('resize', layoutJoy);
  $('sensL').textContent = '视角灵敏度';
  $('photoNote').textContent = '长按图片可以「存储到照片」或拷贝。照片也会留在地图册的相册里。';
  layoutJoy();
}
function touchUpdate(dt) {
  if (!isTouch) return;
  // hold the stick at the rim for a moment → run (the 跑 button toggles running too)
  const now = performance.now();
  if (TC.joy !== null && TC.push > 0.96) { if (!TC.rimT) TC.rimT = now; } else TC.rimT = 0;
  const sp = !!TC.rimT && now - TC.rimT > 300;
  if (sp !== TOUCH.sprint) { TOUCH.sprint = sp; $('joyK').classList.toggle('run', sp); }
  const can = STATE === 'play' && (!!INTER_CUR || !!PL.sitting);
  if (can !== TC.act) { TC.act = can; $('tE').classList.toggle('on', can); }
  if (can) { const l = PL.sitting ? '起身' : '互动'; if (l !== TC.lbl) { TC.lbl = l; $('tE').textContent = l; } }
  if (TC.hintT > -1 && STATE === 'play') { TC.hintT -= dt; const h = $('joyHint'); const show = STATE === 'play' && TC.hintT > 0; if (h.classList.contains('hidden') === show) h.classList.toggle('hidden', !show); }
}
// photo out of the game: the artifact viewer's save (on iPad it opens the share sheet → 存储图像), else the browser's own share/download
let DL = null;
setTimeout(async () => { try { if (window.claude && window.claude.use) DL = await window.claude.use('downloads'); } catch (e) { DL = null; } }, 0);
function photoBlob(src) {
  const [head, b64] = src.split(','), mime = (head.match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
  const bin = atob(b64), arr = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const d = new Date(), p2 = n => String(n).padStart(2, '0');
  return { blob: new Blob([arr], { type: mime }), name: `sakuramachi-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.${mime === 'image/png' ? 'png' : 'jpg'}` };
}
function sharePhoto() {
  const src = $('photoI').src; if (!src || !src.startsWith('data:')) return;
  let f; try { f = photoBlob(src); } catch (e) { return; }
  const hint = () => toast(isTouch ? '这里不能直接保存：长按图片，选择「存储到照片」' : '这里不能直接保存：请在图片上右键「图片另存为」', 3600);
  if (DL) {
    DL.save({ filename: f.name, data: f.blob }).then(r => { if (r && r.status === 'saved') toast(isTouch ? '已交给系统保存（在分享面板里选「存储图像」）' : '已保存', 2600); }, e => {
      const c = e && e.code;
      if (c === 'declined') return;
      if (c === 'rate_limited') { toast('稍等一下再试', 2000); return; }
      hint();
    });
    return;
  }
  try {
    const file = new File([f.blob], f.name, { type: f.blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: '桜町' }).catch(e => { if (!e || e.name !== 'AbortError') hint(); }); return; }
  } catch (e) { }
  try { const a = document.createElement('a'); a.href = src; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); } catch (e) { }
  hint();
}

// ============================================================ audio: synthesized ambience, sound effects, generative koto music
const AUD = { ctx: null, master: null, music: null, sfxBus: null, rev: null, noise: null, loops: {}, ks: { yo: [], in: [], bass: [] }, next: 0, beat: 0, phrase: 0, rest: 0, deg: 4, padNodes: null, padAt: 0, birdT: 3, clack: 0, xbellT: 0, xbellK: 0, hornDone: false, lastHour: -1 };
function makeNoise(ctx, sec) { const b = ctx.createBuffer(2, ctx.sampleRate * sec, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = c === 0 ? w * 0.6 + last * 2 : w; } } return b; }
function makeIR(ctx, sec, decay) { const n = ctx.sampleRate * sec, b = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); } return b; }
function ksBuffer(ctx, f, dur, bright) {
  const sr = ctx.sampleRate, N = Math.floor(sr * dur), b = ctx.createBuffer(1, N, sr), d = b.getChannelData(0);
  const P = Math.max(2, Math.round(sr / f)), ring = new Float32Array(P);
  for (let i = 0; i < P; i++) ring[i] = (Math.random() * 2 - 1) * (1 - bright) + Math.sin(i / P * TAU) * bright;
  let idx = 0; const loss = Math.pow(0.0015, 1 / (dur * f));
  for (let i = 0; i < N; i++) { const a = ring[idx], nb = ring[(idx + 1) % P]; ring[idx] = (a * 0.55 + nb * 0.45) * loss; d[i] = a; idx = (idx + 1) % P; }
  let mx = 0; for (let i = 0; i < N; i++) mx = Math.max(mx, Math.abs(d[i])); for (let i = 0; i < N; i++) d[i] /= mx || 1;
  return b;
}
function audioInit() {
  if (AUD.ctx) { if (AUD.ctx.state === 'suspended') AUD.ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  let ctx; try { ctx = new AC(); } catch (e) { return; }
  AUD.ctx = ctx;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3; comp.connect(ctx.destination);
  AUD.master = ctx.createGain(); AUD.master.gain.value = 0.9; AUD.master.connect(comp);
  AUD.music = ctx.createGain(); AUD.music.gain.value = SETTINGS.music ? SETTINGS.musVol * 0.55 : 0; AUD.music.connect(AUD.master);
  AUD.sfxBus = ctx.createGain(); AUD.sfxBus.gain.value = SETTINGS.sfxVol; AUD.sfxBus.connect(AUD.master);
  AUD.rev = ctx.createConvolver(); AUD.rev.buffer = makeIR(ctx, 3.4, 2.4); const rg = ctx.createGain(); rg.gain.value = 0.5; AUD.rev.connect(rg); rg.connect(AUD.master);
  AUD.noise = makeNoise(ctx, 4);
  const loop = (type, f, q, bus = AUD.sfxBus) => { const s = ctx.createBufferSource(); s.buffer = AUD.noise; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; const p = ctx.createStereoPanner(); s.connect(fl).connect(g).connect(p).connect(bus); s.start(ctx.currentTime + Math.random()); return { s, fl, g, p }; };
  AUD.loops.wind = loop('bandpass', 380, 0.5); AUD.loops.river = loop('bandpass', 900, 0.6); AUD.loops.sea = loop('lowpass', 520, 0.7); AUD.loops.train = loop('lowpass', 170, 1.0);
  AUD.loops.leaves = loop('highpass', 3800, 0.4);
  const yo = [293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 880.0, 987.77], ino = [293.66, 311.13, 392.0, 440.0, 466.16, 587.33, 622.25, 783.99, 880.0, 932.33];
  AUD.ks.yo = yo.map(f => ksBuffer(ctx, f, 3.2, 0.35)); AUD.ks.in = ino.map(f => ksBuffer(ctx, f, 3.2, 0.35));
  AUD.ks.bass = [146.83, 110.0, 196.0, 220.0].map(f => ksBuffer(ctx, f, 4.0, 0.2));
  AUD.crowd = babbleLoop(ctx, makeBabble(ctx, 7, [105, 245], 9, 1)); AUD.kids = babbleLoop(ctx, makeBabble(ctx, 6, [270, 380], 6, 1.35));
  AUD.next = ctx.currentTime + 1.5;
}
// a few seconds of many people talking at once: pulse-train voices through moving vowel formants
function makeBabble(ctx, secs, f0r, voices, rate) {
  const sr = ctx.sampleRate, n = Math.floor(sr * secs), L = new Float32Array(n), R = new Float32Array(n);
  const V = [[800, 1250], [320, 2250], [360, 1350], [520, 1850], [520, 920]];
  for (let vi = 0; vi < voices; vi++) {
    const f0b = rnd(f0r[0], f0r[1]), pan = rnd(-0.8, 0.8), gl = Math.sqrt(0.5 * (1 - pan)), gr = Math.sqrt(0.5 * (1 + pan)), amp = rnd(0.5, 1);
    let i = Math.floor(rnd(0, sr * 0.5)), ph = 0;
    // two-pole resonators (state per voice)
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0;
    while (i < n) {
      const syl = Math.floor(sr * rnd(0.07, 0.16) / rate), gap = Math.floor(sr * (chance(0.15) ? rnd(0.25, 0.7) : rnd(0.01, 0.05)) / rate), vw = pick(V), f0 = f0b * rnd(0.85, 1.2);
      const r1 = Math.exp(-Math.PI * 160 / sr), r2 = Math.exp(-Math.PI * 220 / sr), c1 = 2 * r1 * Math.cos(TAU * vw[0] / sr), c2 = 2 * r2 * Math.cos(TAU * vw[1] / sr);
      for (let k = 0; k < syl && i < n; k++, i++) {
        const e = Math.sin(Math.PI * k / syl), f = f0 * (1 + 0.08 * Math.sin(k / syl * 3));
        ph += f / sr; if (ph > 1) ph -= 1;
        const src = (ph < 0.12 ? 1 : 0) - 0.12;
        const y1 = src + c1 * a1 - r1 * r1 * a2; a2 = a1; a1 = y1;
        const y2 = src + c2 * b1 - r2 * r2 * b2; b2 = b1; b1 = y2;
        const s = (y1 * 0.6 + y2 * 0.4) * e * amp * 0.02;
        L[i] += s * gl; R[i] += s * gr;
      }
      i += gap;
    }
  }
  // seamless loop: cross-fade the tail into the head
  const xf = Math.floor(sr * 0.4);
  for (let k = 0; k < xf; k++) { const u = k / xf; L[k] = L[k] * u + L[n - xf + k] * (1 - u); R[k] = R[k] * u + R[n - xf + k] * (1 - u); }
  const buf = ctx.createBuffer(2, n - xf, sr); buf.copyToChannel(L.subarray(0, n - xf), 0); buf.copyToChannel(R.subarray(0, n - xf), 1);
  return buf;
}
function babbleLoop(ctx, buf) {
  const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf; s.loop = true; lp.type = 'lowpass'; lp.frequency.value = 2600; g.gain.value = 0;
  s.connect(lp).connect(g).connect(AUD.sfxBus); s.start(ctx.currentTime + Math.random());
  return { s, lp, g };
}
function env(g, t, a, peak, dcy) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy); }
function tone(f, type, t, a, peak, dcy, dest, pan = 0, f2) {
  const c = AUD.ctx, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + dcy);
  p.pan.value = clamp(pan, -1, 1); o.connect(g).connect(p).connect(dest || AUD.sfxBus); env(g, t, a, peak, dcy); o.start(t); o.stop(t + a + dcy + 0.05); return o;
}
function burst(t, type, f, q, peak, dcy, dest, pan = 0, rate = 1) {
  const c = AUD.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
  s.buffer = AUD.noise; s.playbackRate.value = rate; fl.type = type; fl.frequency.value = f; fl.Q.value = q; p.pan.value = clamp(pan, -1, 1);
  s.connect(fl).connect(g).connect(p).connect(dest || AUD.sfxBus); env(g, t, 0.004, peak, dcy); s.start(t, Math.random() * 3); s.stop(t + dcy + 0.06);
}
function posAudio(x, y, z, ref = 12) {
  const dx = x - camera.position.x, dy = y - camera.position.y, dz = z - camera.position.z, d = Math.hypot(dx, dy, dz);
  camera.getWorldDirection(_fw); const rx = -_fw.z, rz = _fw.x, rl = Math.hypot(rx, rz) || 1;
  return { gain: 1 / (1 + (d / ref) * (d / ref)), pan: clamp((dx * rx + dz * rz) / rl / (d + 1), -0.9, 0.9) };
}
const sfx = {
  ok() { return !!AUD.ctx; },
  step(kind, run) {
    if (!sfx.ok()) return; const t = AUD.ctx.currentTime, v = run ? 1.25 : 1;
    if (kind === 'asphalt') burst(t, 'bandpass', 1700, 0.9, 0.18 * v, 0.06);
    else if (kind === 'stone') { burst(t, 'bandpass', 2500, 1.3, 0.16 * v, 0.05); tone(1150, 'sine', t, 0.002, 0.02, 0.04); }
    else if (kind === 'gravel') { for (let i = 0; i < 3; i++) burst(t + i * 0.018, 'highpass', 2400 + i * 400, 0.7, 0.13 * v, 0.03); }
    else if (kind === 'grass') burst(t, 'lowpass', 900, 0.8, 0.12 * v, 0.09);
    else if (kind === 'sand') burst(t, 'lowpass', 1300, 0.6, 0.14 * v, 0.08);
    else if (kind === 'wood') { tone(170, 'sine', t, 0.003, 0.25 * v, 0.12); burst(t, 'bandpass', 800, 1.5, 0.1, 0.05); }
    else if (kind === 'jump' || kind === 'land') { tone(110, 'sine', t, 0.004, 0.3, 0.12, null, 0, 60); burst(t, 'lowpass', 600, 0.8, 0.12, 0.08); }
  },
  ui() { if (sfx.ok()) tone(880, 'sine', AUD.ctx.currentTime, 0.005, 0.06, 0.12); },
  coin() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; tone(2400, 'sine', t, 0.002, 0.12, 0.35, AUD.rev); tone(3900, 'sine', t, 0.002, 0.06, 0.25); tone(2600, 'sine', t + 0.16, 0.002, 0.08, 0.3, AUD.rev); },
  suzu() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; for (let i = 0; i < 26; i++) { const tt = t + 0.25 + i * 0.045 + Math.random() * 0.03; tone(rnd(3200, 6800), 'sine', tt, 0.002, 0.05 * (1 - i / 30), rnd(0.15, 0.4), i % 2 ? AUD.rev : null, rnd(-0.3, 0.3)); } },
  clap() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime + 1.9; for (const k of [0, 0.5]) { burst(t + k, 'bandpass', 1300, 0.7, 0.6, 0.08); burst(t + k, 'bandpass', 1300, 0.7, 0.4, 0.12, AUD.rev); } },
  beep() { if (sfx.ok()) tone(1150, 'square', AUD.ctx.currentTime, 0.003, 0.05, 0.07); },
  can() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime + 0.35; tone(95, 'sine', t, 0.003, 0.5, 0.2, null, 0, 55); burst(t, 'bandpass', 420, 1.2, 0.35, 0.25); for (let i = 1; i < 4; i++) burst(t + 0.1 * i, 'bandpass', 2200, 3, 0.08 / i, 0.05); },
  meow(x, y, z) {
    if (!sfx.ok()) return; const c = AUD.ctx, t = c.currentTime, pa = posAudio(x, y, z, 6), o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    o.type = 'sawtooth'; const b = rnd(0.9, 1.15); o.frequency.setValueAtTime(480 * b, t); o.frequency.linearRampToValueAtTime(760 * b, t + 0.22); o.frequency.linearRampToValueAtTime(520 * b, t + 0.62);
    f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(1900, t + 0.25); f.frequency.linearRampToValueAtTime(1100, t + 0.6);
    p.pan.value = pa.pan; o.connect(f).connect(g).connect(p).connect(AUD.sfxBus); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5 * pa.gain, t + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.68); o.start(t); o.stop(t + 0.72);
  },
  // a mob character's few syllables: a buzzy voice through two vowel formants (cute rather than realistic)
  hello(x, y, z, kind) {
    if (!sfx.ok()) return;
    const c = AUD.ctx, t0 = c.currentTime + 0.04, pa = posAudio(x, y, z, 7); if (pa.gain < 0.02) return;
    const f0 = { kid: 330, schoolgirl: 285, woman: 248, woman2: 236, miko: 262, clerk: 168, man: 132, schoolboy: 158, elder: 176 }[kind] || 200;
    const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), lp = c.createBiquadFilter();
    o.type = 'sawtooth'; f1.type = f2.type = 'bandpass'; f1.Q.value = 5; f2.Q.value = 8; lp.type = 'lowpass'; lp.frequency.value = 3600;
    o.connect(f1); o.connect(f2); f1.connect(lp); f2.connect(lp); lp.connect(g).connect(p); p.connect(AUD.sfxBus); p.pan.value = pa.pan;
    const V = [[800, 1250], [320, 2250], [360, 1350], [520, 1850], [520, 920]];
    const n = rint(3, 5); let t = t0; g.gain.setValueAtTime(0.0001, t0);
    for (let i = 0; i < n; i++) {
      const d = rnd(0.075, 0.12), v = pick(V), fr = f0 * (1 + 0.16 * Math.sin(i * 1.9 + f0) + (i === n - 1 ? 0.14 : 0));
      o.frequency.setValueAtTime(fr, t); o.frequency.linearRampToValueAtTime(fr * rnd(0.9, 1.1), t + d);
      f1.frequency.setValueAtTime(v[0], t); f2.frequency.setValueAtTime(v[1], t);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.42 * pa.gain, t + 0.014); g.gain.linearRampToValueAtTime(0.0001, t + d);
      t += d + rnd(0.012, 0.035);
    }
    o.start(t0); o.stop(t + 0.05);
  },
  honk(x, y, z, type) {
    if (!sfx.ok()) return; const t = AUD.ctx.currentTime, pa = posAudio(x, y, z, 14), f = type === 'bus' ? 330 : type === 'truck' ? 392 : 466;
    for (const [k, d] of [[1, 0], [1.26, 0]]) { tone(f * k, 'square', t + d, 0.01, 0.05 * pa.gain, 0.16, null, pa.pan); tone(f * k, 'sawtooth', t + d, 0.01, 0.03 * pa.gain, 0.15, AUD.rev, pa.pan); }
  },
  carPass(x, y, z, v) {
    if (!sfx.ok()) return; const c = AUD.ctx, t = c.currentTime, pa = posAudio(x, y, z, 8), s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = AUD.noise; fl.type = 'bandpass'; fl.Q.value = 0.7; fl.frequency.setValueAtTime(900 + v * 60, t); fl.frequency.exponentialRampToValueAtTime(380 + v * 20, t + 1.6);
    p.pan.setValueAtTime(clamp(pa.pan * 1.4, -1, 1), t); p.pan.linearRampToValueAtTime(-clamp(pa.pan * 1.4, -1, 1), t + 1.6);
    s.connect(fl).connect(g).connect(p).connect(AUD.sfxBus); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.42 * Math.min(1, v / 9), t + 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
    s.start(t, Math.random() * 2); s.stop(t + 2);
    tone(70 + v * 3, 'sawtooth', t, 0.4, 0.035, 1.3, null, pa.pan, 52 + v * 2);
  },
  tonbi(x, y, z) {   // the black kite's whistle: piii — hyorororo
    if (!sfx.ok()) return; const c = AUD.ctx, t = c.currentTime, pa = posAudio(x, y, z, 70), o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), lfo = c.createOscillator(), lg = c.createGain();
    const v = 0.11 * Math.max(0.25, pa.gain);
    o.type = 'sine'; o.frequency.setValueAtTime(2550, t); o.frequency.linearRampToValueAtTime(2380, t + 0.55); o.frequency.setValueAtTime(2050, t + 0.66); o.frequency.linearRampToValueAtTime(1780, t + 1.55);
    lfo.frequency.setValueAtTime(0.1, t); lfo.frequency.setValueAtTime(11, t + 0.66); lg.gain.setValueAtTime(0, t); lg.gain.setValueAtTime(180, t + 0.66); lg.gain.linearRampToValueAtTime(90, t + 1.55); lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.08); g.gain.setValueAtTime(v, t + 0.5); g.gain.linearRampToValueAtTime(0.0001, t + 0.6);
    g.gain.linearRampToValueAtTime(v * 0.85, t + 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    p.pan.value = pa.pan; o.connect(g).connect(p); p.connect(AUD.sfxBus); p.connect(AUD.rev); o.start(t); lfo.start(t); o.stop(t + 1.7); lfo.stop(t + 1.7);
  },
  gull(x, y, z) {
    if (!sfx.ok()) return; const c = AUD.ctx, t0 = c.currentTime, pa = posAudio(x, y, z, 30);
    for (let i = 0; i < rint(2, 4); i++) { const t = t0 + i * rnd(0.22, 0.3), o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); o.type = 'sawtooth'; o.frequency.setValueAtTime(1150, t); o.frequency.linearRampToValueAtTime(1500, t + 0.06); o.frequency.linearRampToValueAtTime(1050, t + 0.18); f.type = 'bandpass'; f.frequency.value = 2100; f.Q.value = 3; p.pan.value = pa.pan; o.connect(f).connect(g).connect(p); p.connect(AUD.sfxBus); p.connect(AUD.rev); env(g, t, 0.02, 0.09 * Math.max(0.3, pa.gain), 0.17); o.start(t); o.stop(t + 0.22); }
  },
  flutter(x, z) { if (!sfx.ok()) return; const t = AUD.ctx.currentTime, pa = posAudio(x, TOWN_Y, z, 5); for (let i = 0; i < 10; i++) burst(t + i * 0.035, 'bandpass', rnd(900, 1500), 1.2, 0.12 * pa.gain, 0.03, null, pa.pan); },
  // distant school chime (Westminster quarters, as Japanese schools play it), echoing over the roofs
  school() {
    if (!sfx.ok()) return; const t0 = AUD.ctx.currentTime + 0.1, N = { E: 659.3, C: 523.3, D: 587.3, G: 392.0 };
    'ECDG GDEC'.replace(/ /g, '').split('').forEach((n, i) => { const t = t0 + i * 0.95 + (i >= 4 ? 0.6 : 0); for (const [k, a] of [[1, 0.05], [2.76, 0.012], [5.4, 0.006]]) tone(N[n] * k, 'sine', t, 0.01, a, 2.4, AUD.rev, -0.5); tone(N[n], 'triangle', t, 0.01, 0.015, 1.4, null, -0.5); });
  },
  // the 5 pm town chime through the public address speakers (an original little tune)
  townChime() {
    if (!sfx.ok()) return; const c = AUD.ctx, t0 = c.currentTime + 0.2;
    const bp = c.createBiquadFilter(), dl = c.createDelay(1.0), fb = c.createGain(), out = c.createGain();
    bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.5; dl.delayTime.value = 0.21; fb.gain.value = 0.38; out.gain.value = 0.9;
    bp.connect(out); bp.connect(dl); dl.connect(fb).connect(dl); dl.connect(out); out.connect(AUD.sfxBus); out.connect(AUD.rev);
    const mel = [0, 2, 4, 7, 9, 7, 4, -1, 4, 7, 9, 12, 9, 7, -1, -1, 7, 9, 7, 4, 2, 4, 2, -1, 2, 4, 7, 4, 2, 0, -1, -1];
    mel.forEach((s, i) => { if (s < 0) return; const f = 392 * Math.pow(2, s / 12), t = t0 + i * 0.52; tone(f, 'sine', t, 0.05, 0.11, 0.62, bp); tone(f * 2, 'sine', t, 0.05, 0.03, 0.4, bp); tone(f, 'triangle', t, 0.06, 0.04, 0.55, bp); });
  },
  stationChime(arrive) {
    if (!sfx.ok()) return; const t = AUD.ctx.currentTime + 0.1, pa = posAudio(36, TOWN_Y + 4, 81, 22);
    const seq = arrive ? [[659.3, 0], [523.3, 0.42]] : [[523.3, 0], [659.3, 0.22], [784, 0.44], [1046.5, 0.66], [784, 0.98], [880, 1.2], [1046.5, 1.42]];
    for (const [f, d] of seq) { tone(f, 'sine', t + d, 0.008, 0.12 * pa.gain, 0.9, AUD.rev, pa.pan); tone(f * 2, 'sine', t + d, 0.008, 0.025 * pa.gain, 0.5, null, pa.pan); }
  },
  bikeBell(x, y, z) {
    if (!sfx.ok()) return; const t = AUD.ctx.currentTime, pa = posAudio(x, y, z, 10);
    for (const d of [0, 0.16]) for (const [f, a] of [[2950, 0.16], [4420, 0.07], [6100, 0.03]]) tone(f, 'sine', t + d, 0.002, a * pa.gain, 0.5, AUD.rev, pa.pan);
  },
  stamp() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; tone(130, 'sine', t, 0.003, 0.45, 0.16, null, 0, 60); burst(t, 'lowpass', 1500, 0.7, 0.2, 0.08); },
  shutter() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; burst(t, 'highpass', 3000, 0.7, 0.4, 0.03); burst(t + 0.07, 'bandpass', 1800, 1, 0.3, 0.04); },
  paper() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; for (let i = 0; i < 8; i++) burst(t + i * 0.05 + Math.random() * 0.03, 'highpass', 2500, 0.5, 0.1, 0.04); },
  water() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; for (let i = 0; i < 6; i++) tone(rnd(500, 1100), 'sine', t + i * 0.09, 0.01, 0.05, 0.12, AUD.rev, 0, rnd(800, 1600)); burst(t, 'lowpass', 900, 0.6, 0.2, 0.6); },
  bell() { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; for (const [f, a, d] of [[98, 0.25, 7], [196, 0.12, 5], [247, 0.08, 4], [370, 0.05, 3], [523, 0.03, 2]]) tone(f, 'sine', t, 0.02, a, d, AUD.rev); },
  uguisu(pan, v) {
    if (!sfx.ok()) return; const c = AUD.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), lfo = c.createOscillator(), lg = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(1150, t); o.frequency.linearRampToValueAtTime(1290, t + 0.95);
    o.frequency.setValueAtTime(1720, t + 1.12); o.frequency.setValueAtTime(2480, t + 1.28); o.frequency.exponentialRampToValueAtTime(1850, t + 1.65);
    lfo.frequency.value = 7; lg.gain.value = 14; lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.18); g.gain.setValueAtTime(v, t + 0.9); g.gain.linearRampToValueAtTime(0.0001, t + 1.02);
    g.gain.linearRampToValueAtTime(v * 0.9, t + 1.14); g.gain.linearRampToValueAtTime(0.0001, t + 1.24); g.gain.linearRampToValueAtTime(v, t + 1.3); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.72);
    p.pan.value = pan; o.connect(g).connect(p); p.connect(AUD.sfxBus); p.connect(AUD.rev); o.start(t); lfo.start(t); o.stop(t + 1.8); lfo.stop(t + 1.8);
  },
  sparrow(pan, v) { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; for (let i = 0; i < rint(2, 5); i++) tone(rnd(4200, 5200), 'sine', t + i * rnd(0.1, 0.16), 0.006, v, 0.06, null, pan, rnd(3300, 3900)); },
  crow(pan, v) { if (!sfx.ok()) return; const c = AUD.ctx, t0 = c.currentTime; for (let i = 0; i < rint(2, 3); i++) { const t = t0 + i * 0.55, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); o.type = 'sawtooth'; o.frequency.setValueAtTime(700, t); o.frequency.linearRampToValueAtTime(560, t + 0.35); f.type = 'bandpass'; f.frequency.value = 1150; f.Q.value = 2.5; p.pan.value = pan; o.connect(f).connect(g).connect(p); p.connect(AUD.sfxBus); p.connect(AUD.rev); env(g, t, 0.03, v, 0.34); o.start(t); o.stop(t + 0.42); } },
  xbell(k, pa) { if (!sfx.ok()) return; const t = AUD.ctx.currentTime, fs = k ? [760, 1810, 3010] : [700, 1690, 2860]; fs.forEach((f, i) => tone(f, i ? 'sine' : 'triangle', t, 0.002, [0.22, 0.1, 0.05][i] * pa.gain, [0.32, 0.22, 0.12][i], null, pa.pan)); },
  clackPair(pa) { if (!sfx.ok() || pa.gain < 0.01) return; const t = AUD.ctx.currentTime; for (const d of [0, 0.11]) { tone(85, 'sine', t + d, 0.003, 0.55 * pa.gain, 0.09, null, pa.pan, 50); burst(t + d, 'bandpass', 700, 1.5, 0.25 * pa.gain, 0.05, null, pa.pan); } },
  horn(pa) { if (!sfx.ok()) return; const t = AUD.ctx.currentTime; for (const f of [660, 830]) tone(f, 'triangle', t, 0.05, 0.12 * pa.gain, 1.0, AUD.rev, pa.pan); },
  musicOn(on) { if (!AUD.ctx) return; AUD.music.gain.setTargetAtTime(on ? SETTINGS.musVol * 0.55 : 0, AUD.ctx.currentTime, 0.5); },
};
function playKoto(buf, t, v, pan, dest) {
  const c = AUD.ctx, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
  s.buffer = buf; s.playbackRate.setValueAtTime(1.012, t); s.playbackRate.linearRampToValueAtTime(1.0, t + 0.09);
  g.gain.value = v; p.pan.value = pan; s.connect(g).connect(p); p.connect(dest || AUD.music); p.connect(AUD.rev); s.start(t); s.stop(t + 3.5);
}
function musicTick() {
  const c = AUD.ctx; if (!c || !SETTINGS.music) return;
  const night = TOD.night > 0.5, bank = night ? AUD.ks.in : AUD.ks.yo, beatLen = night ? 0.98 : 0.86;
  while (AUD.next < c.currentTime + 0.25) {
    const t = AUD.next; AUD.next += beatLen; AUD.beat++;
    if (AUD.rest > 0) { AUD.rest--; }
    else {
      if (chance(0.72)) {
        AUD.deg = clamp(AUD.deg + pick([-2, -1, -1, 0, 1, 1, 2]), 0, bank.length - 1);
        playKoto(bank[AUD.deg], t, rnd(0.22, 0.32), rnd(-0.35, 0.35));
        if (chance(0.22)) { const d2 = clamp(AUD.deg + pick([-1, 1, 2]), 0, bank.length - 1); playKoto(bank[d2], t + beatLen * 0.5, 0.18, rnd(-0.3, 0.3)); }
        if (chance(0.08)) playKoto(bank[clamp(AUD.deg + 5, 0, bank.length - 1)], t + 0.06, 0.1, 0.4);
      }
      if (++AUD.phrase > rint(7, 12)) { AUD.phrase = 0; AUD.rest = rint(2, 4); }
    }
    if (AUD.beat % 4 === 0) playKoto(AUD.ks.bass[pick([0, 0, 1, 2, 3])], t, 0.2, -0.1);
    if (AUD.beat % 16 === 0) padChord(t, night);
  }
}
function padChord(t, night) {
  const c = AUD.ctx, roots = night ? [[146.8, 220, 311.1], [130.8, 196, 293.7], [155.6, 233.1, 349.2]] : [[146.8, 220, 329.6], [130.8, 196, 293.7], [164.8, 246.9, 392]];
  const ch = pick(roots), out = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; out.connect(lp); lp.connect(AUD.music); lp.connect(AUD.rev);
  out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(0.05, t + 3.5); out.gain.linearRampToValueAtTime(0.0001, t + 14);
  for (const f of ch) for (const det of [-4, 4]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = det; o.connect(out); o.start(t); o.stop(t + 14.2); }
}
function audioUpdate(dt) {
  const c = AUD.ctx; if (!c) return;
  const now = c.currentTime, L = AUD.loops, cx = camera.position.x, cz = camera.position.z, w = U.wind.value.z;
  L.wind.g.gain.setTargetAtTime(0.035 + 0.09 * w, now, 0.4);
  L.leaves.g.gain.setTargetAtTime((0.01 + 0.03 * w) * (1 - TOD.night * 0.5), now, 0.4);
  const dr = Math.max(0, Math.abs(cx - RIVER_X) - 7), inR = cz > RIVER_Z0 - 10 && cz < RIVER_Z1 + 5;
  L.river.g.gain.setTargetAtTime(inR ? 0.13 / (1 + dr / 7) : 0, now, 0.3);
  L.river.p.pan.setTargetAtTime(posAudio(RIVER_X, WATER_Y, cz).pan, now, 0.3);
  const ds = Math.max(0, shoreZ(cx) - cz), swell = 0.6 + 0.4 * Math.sin(U.time.value * 0.45);
  L.sea.g.gain.setTargetAtTime(0.28 * swell / (1 + ds / 25), now, 0.3);
  // train rumble
  if (TRAIN.g) { const pa = posAudio(TRAIN.x, RAIL_TOP + 1, RAIL_Z, 25), sp = Math.abs(TRAIN.v); L.train.g.gain.setTargetAtTime(pa.gain * (0.05 + 0.5 * sp / 12.5), now, 0.15); L.train.p.pan.setTargetAtTime(pa.pan, now, 0.15); }
  // crossing bells
  if (XING.active) { AUD.xbellT -= dt; if (AUD.xbellT <= 0) { AUD.xbellT += 0.42; AUD.xbellK ^= 1; sfx.xbell(AUD.xbellK, posAudio(0, TOWN_Y + 2.5, RAIL_Z, 18)); } } else AUD.xbellT = 0;
  // birds and crows by time of day
  AUD.birdT -= dt;
  if (AUD.birdT <= 0) {
    AUD.birdT = rnd(5, 13); const pan = rnd(-0.8, 0.8);
    if (TOD.elev > 3) { if (chance(0.55)) sfx.uguisu(pan, rnd(0.04, 0.08)); else sfx.sparrow(pan, rnd(0.03, 0.06)); }
    else if (TOD.elev > -4) sfx.crow(pan, 0.06);
  }
  // people around you make the murmur; kids in the park by day
  if (AUD.crowd) {
    let lvl = 0;
    for (const p of PEOPLE) { if (!p.vis || p.bike) continue; const d = Math.hypot(p.x - cx, p.z - cz); if (d < 20) lvl += (1 - d / 20) * (1 - d / 20) * (p.sit ? 1.8 : p.clerk ? 0.6 : 1); }
    AUD.crowd.g.gain.setTargetAtTime(Math.min(0.3, lvl * 0.045), now, 0.6);
    const dk = Math.hypot(cx + 108, cz - 40), kids = TOD.hour > 9 && TOD.hour < 17.5 ? Math.max(0, 1 - dk / 45) : 0;
    AUD.kids.g.gain.setTargetAtTime(kids * kids * 0.16, now, 0.8);
  }
  const mn = Math.floor(TOD.hour * 60);
  if (AUD.lastMin !== undefined && mn !== AUD.lastMin && Math.abs(mn - AUD.lastMin) < 5) {
    if (mn === 8 * 60 + 30 || mn === 12 * 60 + 20 || mn === 15 * 60 + 40) sfx.school();
    if (mn === 17 * 60) { sfx.townChime(); toast('傍晚五点的广播铃声响了：孩子们该回家啦', 3800); }
  }
  AUD.lastMin = mn;
  if (TRAIN.state !== AUD.trainState) { if (TRAIN.state === 'dwell') sfx.stationChime(true); else if (AUD.trainState === 'dwell') sfx.stationChime(false); AUD.trainState = TRAIN.state; }
  // temple-style evening and morning bell
  const hr = Math.floor(TOD.hour);
  if (AUD.lastHour !== -1 && hr !== AUD.lastHour && (hr === 6 || hr === 18)) sfx.bell();
  AUD.lastHour = hr;
  musicTick();
}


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


// ============================================================ traffic: kei cars, a taxi, a little truck, the community bus, bicycles
// Left-hand traffic on lane polylines with rounded corners; everyone stops before the level crossing
// (and waits while the bell rings), queues behind the car in front, and stops for the player.
const CARS = [], CAR_ROUTES = {}, BIKES = { list: [], mesh: null };
let CARMAT = null;
function fillet(pts, r = 5.5) {
  // replace each interior corner by a circular arc (sampled), so cars turn smoothly
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1];
    const d1 = norm3([p[0] - a[0], 0, p[1] - a[1]]), d2 = norm3([b[0] - p[0], 0, b[1] - p[1]]);
    const cosT = clamp(d1[0] * d2[0] + d1[2] * d2[2], -1, 1), th = Math.acos(cosT);
    if (th < 0.05) { out.push(p); continue; }
    const t = Math.min(r * Math.tan(th / 2), Math.hypot(p[0] - a[0], p[1] - a[1]) * 0.45, Math.hypot(b[0] - p[0], b[1] - p[1]) * 0.45);
    const s0 = [p[0] - d1[0] * t, p[1] - d1[2] * t], s1 = [p[0] + d2[0] * t, p[1] + d2[2] * t];
    const n = Math.max(3, Math.ceil(th / 0.15));
    for (let k = 0; k <= n; k++) {   // quadratic Bézier through the corner: close to an arc, always tangent
      const u = k / n, w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u;
      out.push([s0[0] * w0 + p[0] * w1 + s1[0] * w2, s0[1] * w0 + p[1] * w1 + s1[1] * w2]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
function carRoute(key, pts, stops, o = {}) {
  const R = route('car_' + key, fillet(pts, o.r || 5.5), 0);
  // stop points: [x, z, kind] → distance along the route
  R.stops = (stops || []).map(([x, z, kind]) => { let best = 0, bd = 1e9; for (let s = 0; s <= R.len; s += 0.5) { const p = routeAt(R, s), d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = s; } } return { s: best, kind }; });
  R.vmax = o.vmax || 8.3;
  CAR_ROUTES[key] = R; return R;
}
// ---- models
function carModel(type, color) {
  const body = new Geo('car'), glass = new Geo('carGlass'), head = new Geo('carHead'), tail = new Geo('carTail'), axF = new Geo('car'), axR = new Geo('car');
  const C = lin(color), dark = lin(0x34373c), plate = lin(type === 'kei' || type === 'truck' ? 0xf2d34a : 0xf2f2ee), chrome = lin(0xb8bcc2), tire = lin(0x202124), hub = lin(0xa9adb3);
  let L, W, wr, wb, cab;
  if (type === 'kei') {
    L = 3.4; W = 1.47; wr = 0.27; wb = 2.45;
    body.box(0, 0.2, 0, W, 0.78, L, C); body.box(0, 0.98, -0.12, W * 0.98, 0.7, L * 0.84, C); body.box(0, 1.66, -0.14, W * 0.94, 0.07, L * 0.8, mulc(C, 1.04));
    glass.box(0, 1.03, -0.12, W * 0.985 + 0.012, 0.52, L * 0.84 + 0.012, [1, 1, 1]);
    cab = 1.75;
  } else if (type === 'hatch') {
    L = 3.95; W = 1.69; wr = 0.3; wb = 2.5;
    body.box(0, 0.24, 0, W, 0.64, L, C); body.box(0, 0.88, -0.25, W * 0.96, 0.55, L * 0.62, C); body.box(0, 1.43, -0.3, W * 0.88, 0.06, L * 0.5, C);
    glass.box(0, 0.92, -0.25, W * 0.965 + 0.012, 0.46, L * 0.62 + 0.012, [1, 1, 1]);
    cab = 1.5;
  } else if (type === 'taxi') {
    L = 4.55; W = 1.7; wr = 0.3; wb = 2.7;
    body.box(0, 0.25, 0, W, 0.62, L, C); body.box(0, 0.87, -0.15, W * 0.95, 0.52, L * 0.48, C); body.box(0, 1.39, -0.15, W * 0.88, 0.05, L * 0.42, C);
    glass.box(0, 0.9, -0.15, W * 0.955 + 0.012, 0.44, L * 0.48 + 0.012, [1, 1, 1]);
    head.box(0, 1.44, -0.05, 0.42, 0.18, 0.2, [1, 1, 1]);   // roof lamp
    body.box(0, 0.62, 0, W + 0.012, 0.07, L * 0.9, lin(0xf3f3ee));   // side stripe
    cab = 1.62;
  } else if (type === 'truck') {
    L = 3.4; W = 1.47; wr = 0.26; wb = 1.9;
    body.box(0, 0.25, L / 2 - 0.65, W, 1.5, 1.3, C); glass.box(0, 1.05, L / 2 - 0.6, W + 0.012, 0.55, 1.22, [1, 1, 1]);
    body.box(0, 0.62, -0.62, W, 0.08, 2.1, mulc(C, 0.92));
    for (const [x, z, w, d] of [[W / 2 - 0.03, -0.62, 0.06, 2.1], [-W / 2 + 0.03, -0.62, 0.06, 2.1], [0, -1.66, W, 0.06]]) body.box(x, 0.7, z, w, 0.3, d, mulc(C, 0.9));
    body.box(0, 0.25, -0.62, W * 0.9, 0.37, 2.0, dark);
    cab = 1.75;
  } else {   // community bus
    L = 6.99; W = 2.06; wr = 0.38; wb = 4.3;
    body.box(0, 0.3, 0, W, 2.55, L, C); body.box(0, 2.85, 0, W * 0.96, 0.08, L * 0.96, lin(0xf2f2ee));
    glass.box(0, 1.35, 0, W + 0.014, 0.95, L * 0.92, [1, 1, 1]); glass.box(0, 0.9, L / 2 - 0.02, W * 0.9, 1.6, 0.06, [1, 1, 1]);
    body.box(0, 0.3, 0, W + 0.016, 0.42, L * 0.97, lin(0xf2f2ee));
    head.box(0, 2.48, L / 2 + 0.005, W * 0.7, 0.28, 0.04, [1, 0.55, 0.15]);   // destination sign
    cab = 2.9;
  }
  // bumpers, plates, lights, mirrors
  body.box(0, 0.22, L / 2 - 0.08, W * 1.0, 0.26, 0.18, dark); body.box(0, 0.22, -L / 2 + 0.08, W * 1.0, 0.26, 0.18, dark);
  body.box(0, 0.34, L / 2 + 0.01, 0.34, 0.17, 0.02, plate); body.box(0, 0.34, -L / 2 - 0.01, 0.34, 0.17, 0.02, plate);
  const hy = type === 'bus' ? 0.75 : type === 'truck' ? 0.7 : 0.66;
  for (const sx of [-1, 1]) {
    head.box(sx * (W / 2 - 0.2), hy, L / 2 - 0.02, 0.3, 0.13, 0.06, [1, 1, 1]);
    tail.box(sx * (W / 2 - 0.08), hy + (type === 'kei' ? 0.15 : 0), -L / 2 + 0.01, 0.14, type === 'kei' ? 0.34 : 0.16, 0.06, [1, 1, 1]);
    if (type !== 'bus') body.box(sx * (W / 2 + 0.06), cab * 0.62, L * (type === 'truck' ? 0.38 : 0.22), 0.1, 0.12, 0.16, C);
  }
  // wheels on two axles (rotated as a pair)
  for (const [g, z] of [[axF, wb / 2], [axR, -wb / 2]]) for (const sx of [-1, 1]) {
    const x = sx * (W / 2 - 0.12);
    g.tube([[x - 0.1, 0, 0], [x + 0.1, 0, 0]], wr, wr, 12, tire, { capTop: true, capBot: true });
    g.tube([[x + sx * 0.101 - 0.005, 0, 0], [x + sx * 0.101 + 0.005, 0, 0]], wr * 0.55, wr * 0.55, 10, hub, { capTop: true, capBot: true });
    void z;
  }
  return { body, glass, head, tail, axF, axR, L, W, wr, wb };
}
function makeCarMaterials() {
  CARMAT = {
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.12, envMapIntensity: 1.1 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x18222c, roughness: 0.06, metalness: 0.55, envMapIntensity: 1.6 }),
    head: new THREE.MeshStandardMaterial({ color: 0xfff6e2, emissive: 0xfff1d6, emissiveIntensity: 0.4, roughness: 0.3 }),
    pool: null,
  };
  // a soft elliptical spill that fades out on every side
  const c = mkCanvas(128, 256), g = c.getContext('2d');
  g.save(); g.translate(64, 200); g.scale(0.42, 1);
  const gr = g.createRadialGradient(0, 0, 2, 0, 0, 150);
  gr.addColorStop(0, 'rgba(255,240,214,0.9)'); gr.addColorStop(0.3, 'rgba(255,236,204,0.5)'); gr.addColorStop(0.65, 'rgba(255,232,196,0.14)'); gr.addColorStop(1, 'rgba(255,230,190,0)');
  g.fillStyle = gr; g.fillRect(-160, -200, 320, 260); g.restore();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  CARMAT.poolTex = tex;
}
function spawnCar(R, type, s0 = 0) {
  if (!CARMAT) makeCarMaterials();
  const color = pick({ kei: [0xf4f4f2, 0xf2d7dc, 0xcfe6dc, 0xe8dcc4, 0xb9bec4, 0x26282c, 0x9cc3e0, 0xf3e3a4, 0xd9e3ea], hatch: [0xc93a3a, 0xf4f4f2, 0x3a5a8a, 0xb9bec4, 0x2a2c30, 0x7a8f6a, 0xe5a64a], taxi: [0x222428, 0xf2c94c, 0x2f6a4f], truck: [0xf4f4f2, 0xe9e9e4], bus: [0x8fc6e8, 0xf1a7b8] }[type]);
  const M = carModel(type, color), grp = new THREE.Group();
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x8a1010, emissive: 0xff2a1a, emissiveIntensity: 0.25, roughness: 0.4 });
  const mk = (geo, mat, shadow) => { const m = new THREE.Mesh(geo.build(), mat); m.castShadow = !!shadow; m.receiveShadow = true; grp.add(m); return m; };
  mk(M.body, CARMAT.paint, true); mk(M.glass, CARMAT.glass); mk(M.head, CARMAT.head); mk(M.tail, tailMat);
  const af = mk(M.axF, CARMAT.paint, true), ar = mk(M.axR, CARMAT.paint, true);
  af.position.set(0, M.wr, M.wb / 2); ar.position.set(0, M.wr, -M.wb / 2);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(type === 'bus' ? 4 : 3.4, 9), new THREE.MeshBasicMaterial({ map: CARMAT.poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: true }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.06, M.L / 2 + 4.3); pool.renderOrder = 2; grp.add(pool);
  scene.add(grp);
  const car = { R, type, grp, af, ar, tailMat, pool, L: M.L, W: M.W, wr: M.wr, s: s0, v: 0, vmax: type === 'bus' ? 7.5 : type === 'truck' ? 7.8 : rnd(8.2, 10.5), stopI: 0, waitT: 0, x: 0, z: 0, y: 0, yaw: 0, dx: 0, dz: 1, honkT: 0, blockT: 0, wheel: 0, done: false, passT: 0 };
  while (car.stopI < R.stops.length && R.stops[car.stopI].s < s0 + 1) car.stopI++;
  CARS.push(car); placeCar(car, 0); return car;
}
function placeCar(c, dt) {
  const R = c.R, a = routeAt(R, c.s), x = a.x, z = a.z;
  // look a little ahead for a smooth heading through the curves
  const b = routeAt(R, c.s + 2.2), hx = b.x - x, hz = b.z - z, yaw = Math.atan2(hx, hz);
  c.x = x; c.z = z; c.dx = a.dx; c.dz = a.dz;
  c.yaw = dt ? c.yaw + Math.atan2(Math.sin(yaw - c.yaw), Math.cos(yaw - c.yaw)) * (1 - Math.exp(-dt * 8)) : yaw;
  const yF = routeY(R, c.s + c.L * 0.4), yB = routeY(R, c.s - c.L * 0.4);
  c.y = (yF + yB) / 2;
  c.grp.position.set(x, c.y, z); c.grp.rotation.set(-Math.atan2(yF - yB, c.L * 0.8), c.yaw, 0, 'YXZ');
}
function buildTraffic() {
  // lane centre lines (left-hand traffic). x: main street lanes ±2.5 south of the dankazura, ±5.5 beside it.
  const XN = -2.5, XS = 2.5, XNN = -5.5, XSS = 5.5, ZE = 92.6, ZW = 97.4;
  const xingN = [XN, 91.1, 'xing'], xingS = [XS, 79.6, 'xing'];
  carRoute('east', [[-620, ZE], [620, ZE]], [], { vmax: 11 });
  carRoute('west', [[620, ZW], [-620, ZW]], [], { vmax: 11 });
  // west loop: coast → north up the main street → west on the -50 street → south on x = -60 → east on the 55 street → main street south → coast east
  carRoute('loopW', [[620, ZW], [6, ZW], [XN, ZW - 4], [XN, 62], [XNN, 52], [XNN, -46.5], [XNN, -48.5], [-58.5, -48.5], [-58.5, 53.5], [-14, 53.5], [XSS, 53.5], [XSS, 52], [XS, 62], [XS, 90], [XS + 4, ZE], [620, ZE]],
    [xingN, [-58.5, 50, 'stop'], [-13, 53.5, 'stop'], xingS]);
  // east loop over the two road bridges
  carRoute('loopE', [[-620, ZE], [-6, ZE], [XN, ZE - 3], [XN, 62], [XNN, 52], [XNN, -103.5], [XNN + 2, -106.5], [131.5, -106.5], [131.5, 56.5], [XSS + 4, 56.5], [XSS, 56.5], [XSS, 60], [XS, 66], [XS, 90], [XS - 4, ZW], [-620, ZW]],
    [xingN, [127.6, -106.5, 'stop'], [131.5, 52.5, 'stop'], [13.5, 56.5, 'stop'], xingS]);
  // the community bus runs the coast road and turns up to the station
  carRoute('bus', [[-620, ZE], [-6, ZE], [XN, ZE - 3], [XN, 73], [12, 73], [27, 73], [31, 68], [27, 63], [12, 63], [XS, 66], [XS, 90], [XS + 4, ZE], [620, ZE]], [xingN, [22, 73, 'bus'], xingS], { vmax: 7.5, r: 4.2 });
  const spread = (R, n, types) => { for (let i = 0; i < n; i++) spawnCar(R, pick(types), (i + rnd(0.15, 0.85)) / n * (R.len - 40)); };
  spread(CAR_ROUTES.east, 4, ['kei', 'kei', 'hatch', 'truck', 'taxi']); spread(CAR_ROUTES.west, 4, ['kei', 'kei', 'hatch', 'truck', 'taxi']);
  spread(CAR_ROUTES.loopW, 4, ['kei', 'kei', 'hatch', 'taxi', 'truck']); spread(CAR_ROUTES.loopE, 4, ['kei', 'hatch', 'kei', 'truck']);
  spawnCar(CAR_ROUTES.bus, 'bus', rnd(50, 600));
  buildBikes();
}
const TRAFFIC = { nextE: 8, nextW: 14, nextLW: 20, nextLE: 30, nextBus: 90 };
function respawnTraffic(dt) {
  for (const [k, key, types, gap] of [['nextE', 'east', ['kei', 'kei', 'hatch', 'truck', 'taxi', 'hatch'], [7, 22]], ['nextW', 'west', ['kei', 'kei', 'hatch', 'truck', 'taxi', 'hatch'], [7, 22]], ['nextLW', 'loopW', ['kei', 'hatch', 'taxi', 'kei', 'truck'], [18, 45]], ['nextLE', 'loopE', ['kei', 'hatch', 'kei', 'truck'], [18, 45]], ['nextBus', 'bus', ['bus'], [140, 220]]]) {
    TRAFFIC[k] -= dt;
    if (TRAFFIC[k] > 0) continue;
    const R = CAR_ROUTES[key], busy = CARS.filter(c => c.R === R && c.s < 30).length;
    const n = CARS.filter(c => c.R === R).length, cap = key === 'bus' ? 1 : key.startsWith('loop') ? 5 : 5;
    // quieter late at night
    const night = TOD.hour > 23.3 || TOD.hour < 5.5;
    if (!busy && n < cap && !(night && chance(0.7))) spawnCar(R, pick(types), 0);
    TRAFFIC[k] = rnd(gap[0], gap[1]) * (night ? 2.5 : 1);
  }
}
function updateTraffic(dt) {
  if (!CARS.length) return;
  respawnTraffic(dt);
  const lights = TOD.lightsOn, px = PL.pos.x, pz = PL.pos.z, py = PL.pos.y;
  CARMAT.head.emissiveIntensity = 0.35 + lights * 3.2;
  for (const c of CARS) {
    const R = c.R;
    let vT = c.R.vmax === 11 ? Math.min(11, c.vmax * 1.2) : Math.min(c.vmax, R.vmax);
    // stop lines: decelerate to a halt, wait a moment (and for the train at the crossing)
    const st = R.stops[c.stopI];
    if (st) {
      const d = st.s - c.s - c.L / 2;
      if (d < 40) vT = Math.min(vT, Math.sqrt(Math.max(0, 2 * 2.6 * Math.max(0, d - 0.4))));
      if (d < 0.9 && c.v < 0.4) {
        c.waitT += dt;
        const need = st.kind === 'bus' ? 14 : st.kind === 'xing' ? 1.6 : 1.0;
        if (c.waitT > need && !(st.kind === 'xing' && XING.active)) { c.stopI++; c.waitT = 0; }
      }
    }
    // the car (or a person, or the player) in front
    let gapMin = 1e9;
    for (const o of CARS) {
      if (o === c) continue;
      const rx = o.x - c.x, rz = o.z - c.z, along = rx * c.dx + rz * c.dz;
      if (along <= 0 || along > 30) continue;
      const lat = Math.abs(rx * c.dz - rz * c.dx);
      if (lat > 1.7 || o.dx * c.dx + o.dz * c.dz < 0.3) continue;
      gapMin = Math.min(gapMin, along - (c.L + o.L) / 2);
    }
    const prx = px - c.x, prz = pz - c.z, pAlong = prx * c.dx + prz * c.dz, pLat = Math.abs(prx * c.dz - prz * c.dx);
    let blockedByPlayer = false;
    if (STATE === 'play' && pAlong > 0 && pAlong < 16 && pLat < c.W / 2 + 0.9 && Math.abs(py - c.y) < 3) { gapMin = Math.min(gapMin, pAlong - c.L / 2 - 1.2); blockedByPlayer = true; }
    for (const p of PEOPLE) {
      if (!p.vis || p.sit) continue;
      const rx = p.x - c.x, rz = p.z - c.z, al = rx * c.dx + rz * c.dz;
      if (al <= 0 || al > 12) continue;
      if (Math.abs(rx * c.dz - rz * c.dx) < c.W / 2 + 0.25) gapMin = Math.min(gapMin, al - c.L / 2 - 1.5);
    }
    if (gapMin < 1e8) vT = Math.min(vT, Math.max(0, (gapMin - 2.2) * 0.9));
    // a polite tap on the horn if you stand in the road
    if (blockedByPlayer && c.v < 0.3) { c.blockT += dt; if (c.blockT > 3.2 && c.honkT <= 0) { sfx.honk(c.x, c.y + 1, c.z, c.type); c.honkT = 12; } } else c.blockT = 0;
    if (c.honkT > 0) c.honkT -= dt;
    const acc = vT > c.v ? 1.6 : 4.2;
    c.v += clamp(vT - c.v, -acc * dt, acc * dt);
    const braking = vT < c.v - 0.3 || (c.v < 0.2);
    c.s += c.v * dt;
    if (c.s >= R.len - 1) { c.done = true; continue; }
    placeCar(c, dt);
    c.grp.visible = Math.abs(c.x - camera.position.x) + Math.abs(c.z - camera.position.z) < 300;
    c.wheel -= c.v * dt / c.wr; c.af.rotation.x = c.wheel; c.ar.rotation.x = c.wheel;
    c.tailMat.emissiveIntensity = 0.2 + lights * 1.6 + (braking ? 2.6 : 0);
    c.pool.material.opacity = lights * 0.38;
    // a whoosh when it passes close by
    const dP = Math.hypot(c.x - camera.position.x, c.z - camera.position.z);
    if (dP < 7 && c.v > 5 && c.passT <= 0) { sfx.carPass(c.x, c.y + 0.6, c.z, c.v); c.passT = 4; }
    if (c.passT > 0) c.passT -= dt;
  }
  for (let i = CARS.length - 1; i >= 0; i--) if (CARS[i].done) { const c = CARS[i]; scene.remove(c.grp); c.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); }); c.tailMat.dispose(); c.pool.material.dispose(); CARS.splice(i, 1); }
}
// the player cannot walk through a car
function pushFromCars(x, z, y) {
  for (const c of CARS) {
    const rx = x - c.x, rz = z - c.z;
    if (rx * rx + rz * rz > 40 || Math.abs(y - c.y) > 2.5) continue;
    const s = Math.sin(c.yaw), co = Math.cos(c.yaw), lx = rx * co - rz * s, lz = rx * s + rz * co;
    const hx = c.W / 2 + 0.33, hz = c.L / 2 + 0.33;
    if (Math.abs(lx) < hx && Math.abs(lz) < hz) {
      let nx = lx, nz = lz;
      if (hx - Math.abs(lx) < hz - Math.abs(lz)) nx = Math.sign(lx || 1) * hx; else nz = Math.sign(lz || 1) * hz;
      x = c.x + nx * co + nz * s; z = c.z - nx * s + nz * co;
    }
  }
  return [x, z];
}
// ---- bicycles: a mamachari under a pedalling townsperson
function bikeGeo() {
  const g = new Geo('car'), frameC = lin(0xd9dcdf), dark = lin(0x222326), seat = lin(0x3a2e28), basket = lin(0x9aa0a6);
  for (const z of [0.55, -0.52]) { g.tube(ringPts(0, 0.33, z, 0.3, 18), 0.018, 0.018, 5, dark); g.tube([[-0.02, 0.33, z], [0.02, 0.33, z]], 0.05, 0.05, 6, frameC, { capTop: true, capBot: true }); }
  g.tube([[0, 0.33, -0.52], [0, 0.82, -0.18], [0, 0.95, -0.15]], 0.022, 0.022, 5, frameC);      // seat tube
  g.tube([[0, 0.33, -0.52], [0, 0.42, 0.0], [0, 0.35, 0.05]], 0.02, 0.02, 5, frameC);            // chain stay to the crank
  g.tube([[0, 0.42, 0.0], [0, 0.78, 0.42], [0, 0.33, 0.55]], 0.024, 0.024, 5, frameC);           // down tube + fork
  g.tube([[0, 0.78, 0.42], [0, 1.02, 0.36]], 0.02, 0.02, 5, frameC);
  g.tube([[-0.28, 1.04, 0.3], [0, 1.02, 0.36], [0.28, 1.04, 0.3]], 0.014, 0.014, 5, dark);       // handlebar
  g.box(0, 0.96, -0.2, 0.13, 0.05, 0.26, seat);
  g.box(0, 0.8, 0.62, 0.36, 0.24, 0.3, basket);
  g.box(0, 0.62, -0.55, 0.26, 0.03, 0.34, frameC);                                                 // rear carrier
  return g.build();
}
function ringPts(x, y, z, r, n) { const pts = []; for (let i = 0; i <= n; i++) { const a = i / n * TAU; pts.push([x, y + Math.sin(a) * r, z + Math.cos(a) * r]); } return pts; }
function buildBikes() {
  const routes = [ROUTES.riverW, ROUTES.riverE, ROUTES.coast, ROUTES.mainW, ROUTES.mainE, ROUTES.res3, ROUTES.res5, ROUTES.res1, ROUTES.res2];
  const n = Math.round(11 * ({ low: 0.5, medium: 0.8, high: 1, ultra: 1.2 }[SETTINGS.quality] || 1));
  for (let i = 0; i < n; i++) {
    const R = routes[i % routes.length], kind = pick(['man', 'woman', 'woman2', 'schoolgirl', 'schoolboy', 'elder', 'woman']);
    const p = addPerson(kind, { route: R, s: rnd(0, R.len), dir: chance(0.5) ? 1 : -1, speed: kind === 'elder' ? rnd(2.4, 3) : rnd(3.4, 4.6), off: R.hw * 0.6, amp: 1, mode: 5, bike: true, hours: [6, 21.5] });
    BIKES.list.push(p);
  }
  const mesh = new THREE.InstancedMesh(bikeGeo(), CARMAT ? CARMAT.paint : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), Math.max(1, BIKES.list.length));
  mesh.castShadow = true; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh); BIKES.mesh = mesh;
}
const _bm = new THREE.Matrix4(), _bq = new THREE.Quaternion(), _be = new THREE.Euler(), _bs = new THREE.Vector3(1, 1, 1), _bp = new THREE.Vector3();
function updateBikes() {
  const m = BIKES.mesh; if (!m) return;
  BIKES.list.forEach((p, i) => {
    if (!p.vis) { _bm.makeScale(0, 0, 0); m.setMatrixAt(i, _bm); return; }
    _be.set(0, p.yaw, 0); _bq.setFromEuler(_be); _bp.set(p.x, p.y, p.z); _bm.compose(_bp, _bq, _bs); m.setMatrixAt(i, _bm);
  });
  m.instanceMatrix.needsUpdate = true;
}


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

// ============================================================ static mesh banking
function finalizeBank() {
  for (const g of BANK.values()) {
    if (!g.i.length) continue;
    const m = MAT[g.mat]; if (!m) { console.warn('[sakura] missing material', g.mat); continue; }
    const mesh = new THREE.Mesh(g.build(), m), f = m.userData.flags || {};
    mesh.castShadow = f.cast !== false; mesh.receiveShadow = g.mat !== 'lamp';
    if (g.mat === 'decalText') mesh.renderOrder = 2;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix(); scene.add(mesh);
  }
  BANK.clear();
}

// ============================================================ progress, stamps, UI helpers
const STAMPS = [
  { id: 'river', jp: '桜川並木', cn: '樱花河畔', x: 66, z: -20, r: 22, seal: '桜川' },
  { id: 'bridge', jp: '朱の太鼓橋', cn: '朱红拱桥', x: 80, z: -50, r: 8, seal: '朱橋' },
  { id: 'dankazura', jp: '段葛', cn: '樱花参道', x: 0, z: -20, r: 9, seal: '段葛' },
  { id: 'torii', jp: '一の鳥居', cn: '大鸟居', x: 0, z: 68, r: 11, seal: '鳥居' },
  { id: 'station', jp: '桜町駅', cn: '樱町站', x: 38, z: 81.5, r: 11, seal: '駅' },
  { id: 'crossing', jp: '海の見える踏切', cn: '看得见海的道口', x: 0, z: 86, r: 8, seal: '踏切' },
  { id: 'beach', jp: 'さくら浜', cn: '樱之滨海岸', x: -20, z: 113, r: 20, seal: '浜' },
  { id: 'shrine', jp: '桜岡八幡宮', cn: '八幡宫神社', x: 0, z: -165, r: 14, seal: '八幡' },
  { id: 'fuji', jp: '富士見台', cn: '五重塔与富士山', x: -51, z: -178, r: 7, seal: '富士' },
  { id: 'weeping', jp: '枝垂れ桜', cn: '垂枝樱', x: 24, z: -160, r: 9, seal: '枝垂' },
  { id: 'shotengai', jp: '春風商店街', cn: '春风商店街', x: -60, z: 20, r: 18, seal: '商店' },
  { id: 'park', jp: '桜町公園', cn: '樱町公园', x: -95, z: 38, r: 18, seal: '公園' },
];
const SAVE = { stamps: {}, cats: {}, drinks: 0, fortunes: 0, wishes: [], photos: [] };
function saveProgress() { try { localStorage.setItem('sakuramachi.save', JSON.stringify({ stamps: SAVE.stamps, cats: SAVE.cats, drinks: SAVE.drinks, fortunes: SAVE.fortunes, wishes: SAVE.wishes })); } catch (e) { } }
function restoreProgress() { try { Object.assign(SAVE, JSON.parse(localStorage.getItem('sakuramachi.save') || '{}')); } catch (e) { } SAVE.photos = []; for (const w of SAVE.wishes || []) hangEma(w, true); updateStampChip(); }
function toast(msg, ms = 4600) {
  const box = $('toasts'), d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; box.appendChild(d);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => { d.style.transition = 'opacity .5s'; d.style.opacity = '0'; setTimeout(() => d.remove(), 600); }, ms);
}
let bannerT = 0;
function showBanner(jp, cn, seal) {
  const b = $('banner'); $('bnJ').textContent = jp; $('bnC').textContent = cn;
  const s = $('bnS'); s.textContent = seal || ''; s.classList.remove('on'); s.style.display = seal ? '' : 'none';
  b.style.opacity = '1'; bannerT = 5.2;
  if (seal) setTimeout(() => { s.classList.add('on'); sfx.stamp(); }, 900);
}
function updateStampChip() { $('scN').textContent = Object.keys(SAVE.stamps).length; }
let stampTick = 0;
function updateStamps(dt) {
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('banner').style.opacity = '0'; }
  if (++stampTick % 10) return;
  for (const s of STAMPS) {
    if (SAVE.stamps[s.id]) continue;
    if (Math.hypot(PL.pos.x - s.x, PL.pos.z - s.z) < s.r) {
      SAVE.stamps[s.id] = Date.now(); saveProgress(); updateStampChip();
      showBanner(s.jp, s.cn, s.seal);
      const n = Object.keys(SAVE.stamps).length;
      toast(n === STAMPS.length ? '🌸 集齐了全部 12 枚印章！谢谢你走遍了桜町。' : `盖上了「${s.jp}」的印章 · ${n}/12`);
      if (n === STAMPS.length) setTimeout(() => showBanner('満開', '印章全部集齐 · 樱花满开', '満開'), 5600);
      break;
    }
  }
}
// ============================================================ interactions
const DRINKS = [['桜ソーダ', 130], ['抹茶ラテ', 150], ['ほうじ茶', 130], ['白桃ジュース', 140], ['缶コーヒー', 130], ['ラムネ', 120], ['いちご牛乳', 140], ['あったかいコーンスープ', 130], ['ゆず湯', 140]];
function buyDrink(V) {
  sfx.beep(); sfx.can(); SAVE.drinks++; saveProgress();
  const d = pick(DRINKS); toast(`ガコン！买到了「${d[0]}」¥${d[1]}`);
}
function prayAtShrine() {
  sfx.coin(); sfx.suzu(); sfx.clap();
  toast('投下五元硬币（ご縁がありますように）… 摇响铃铛 …');
  setTimeout(() => toast('二拜 · 二拍手 · 一拜 —— 你的心愿已经传达给神明了。'), 2600);
}
const FORTUNES = [['大吉', 12, 2], ['中吉', 18, 2], ['小吉', 18, 1], ['吉', 24, 1], ['末吉', 18, 0], ['凶', 10, -1]];
const POEMS = ['春风拂过山樱，前路自有花开。', '花落水面成筏，缓缓也能抵达远方。', '月出于东，夜樱更静，心事可放下。', '一叶知春，不必着急看清全部。', '石阶虽长，回头已是满城花色。', '潮声与铃声相和，好消息正在路上。'];
const OMI = {
  愿望: [['会以意想不到的方式实现', '耐心等待，时机将至', '先放一放，春天还长'], ['专心致志，必能如愿', '贵人相助，可成']],
  恋爱: [['坦率一点，对方也在等你', '一起去看樱花吧', '缘分未到，不必强求'], ['真心相待，水到渠成', '会在花下重逢']],
  学业: [['日积月累，终有回报', '多问多读，进步可见', '静下心来，从基础做起'], ['一鼓作气，名列前茅', '灵感如泉涌']],
  旅行: [['往东走，有好风景', '带上相机，会有惊喜', '天气多变，记得带伞'], ['所到之处皆是好天', '会遇到温暖的人']],
  健康: [['早睡早起，身体安康', '多散步，心情也会变好', '注意保暖，春寒料峭'], ['无病无灾，神清气爽', '精神饱满']],
  失物: [['在意想不到的地方找到', '问问身边的人', '暂时难寻，稍后自现'], ['很快就会出现', '原来一直就在身边']],
};
function drawOmikuji() {
  sfx.paper(); SAVE.fortunes++; saveProgress();
  let r = rnd(0, 100), f = FORTUNES[0]; for (const x of FORTUNES) { if (r < x[1]) { f = x; break; } r -= x[1]; }
  $('omiK').textContent = f[0]; $('omiP').textContent = pick(POEMS);
  const good = f[2] > 0 ? 1 : 0;
  $('omiD').innerHTML = '';
  for (const k of Object.keys(OMI)) { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = pick(f[2] < 0 ? OMI[k][0].slice(1) : OMI[k][good].concat(good ? [] : OMI[k][0])); $('omiD').append(dt, dd); }
  openModal('omi');
  if (f[2] < 0) setTimeout(() => toast('抽到凶也没关系——把签纸系在旁边的绳子上，就能把坏运气留在神社。'), 800);
}
function openEma() { $('emaT').value = ''; openModal('ema'); setTimeout(() => $('emaT').focus(), 60); }
function hangEma(text, silent) {
  const n = EMA_RACK.n++, cv = mkCanvas(256, 192), g = cv.getContext('2d');
  g.fillStyle = '#d9b680'; g.beginPath(); g.moveTo(10, 60); g.lineTo(128, 6); g.lineTo(246, 60); g.lineTo(246, 186); g.lineTo(10, 186); g.closePath(); g.fill();
  g.strokeStyle = '#8a6a40'; g.lineWidth = 5; g.stroke();
  g.fillStyle = '#3a2412'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const chars = [...text.slice(0, 40)], lines = []; for (let i = 0; i < chars.length; i += 10) lines.push(chars.slice(i, i + 10).join(''));
  g.font = `700 21px ${FONT_SANS}`; lines.slice(0, 4).forEach((l, i) => g.fillText(l, 128, 90 + i * 25 - (lines.length - 1) * 8));
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.32), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide }));
  const col = n % 8, row = Math.floor(n / 8) % 3;
  m.position.set(EMA_RACK.x - 1.3 + col * 0.37, 24 + 0.82 + row * 0.45 - 0.17, EMA_RACK.z + 0.09);
  m.rotation.y = rnd(-0.12, 0.12); m.castShadow = true; scene.add(m);
  if (!silent) { sfx.paper(); toast('绘马挂好了。愿你的心愿实现 🌸'); }
}
// cats
const CATS = [];
const CAT_SPOTS = [[93.5, -8, TOWN_Y, 2.4, 'ginger'], [-6.2, -146.5, 24, 0.3, 'calico'], [-96, 49.5, TOWN_Y, 3.6, 'black'], [33.5, 81.2, TOWN_Y + 1.35, 0, 'white'], [-46, 103.6, TOWN_Y + 0.9, 1.2, 'grey']];
function buildCats() {
  const pal = { ginger: [0xe39a4f, 0xf6e3c6], calico: [0xf3efe6, 0xd98a3e, 0x2a2420], black: [0x232022, 0x2c292b], white: [0xf4f2ec, 0xe9e4da], grey: [0x8d8f93, 0xb9bbbf] };
  for (const [x, z, y, rot, kind] of CAT_SPOTS) {
    const cols = pal[kind].map(h => lin(h)), body = new Geo('paint'), head = new Geo('paint'), tail = new Geo('paint');
    const patch = ny => kind === 'calico' ? (hash2(Math.floor(ny * 3 + 5), 7) > 0.5 ? cols[1] : cols[2]) : kind === 'ginger' ? (ny < -0.2 ? cols[1] : cols[0]) : cols[0];
    body.sphere(0, 0.15, 0, 0.17, 0.15, 0.27, 12, 9, cols[0], { colf: ny => kind === 'calico' ? (ny > 0.3 ? patch(ny) : cols[0]) : patch(ny) });
    for (const sx of [-0.08, 0.08]) body.sphere(sx, 0.05, 0.17, 0.05, 0.05, 0.07, 6, 5, kind === 'ginger' ? cols[1] : cols[0]);
    head.sphere(0, 0, 0, 0.12, 0.105, 0.11, 12, 9, cols[0], { colf: ny => kind === 'calico' && ny > 0.4 ? cols[2] : kind === 'ginger' && ny < -0.3 ? cols[1] : cols[0] });
    for (const sx of [-1, 1]) { head.tube([[sx * 0.06, 0.06, -0.01], [sx * 0.085, 0.17, 0.0]], 0.045, 0.004, 5, kind === 'calico' ? cols[2] : cols[0], { capTop: true }); head.sphere(sx * 0.045, 0.02, 0.095, 0.017, 0.02, 0.01, 6, 4, lin(kind === 'black' ? 0xd8c040 : 0x2a2a20)); }
    head.sphere(0, -0.025, 0.107, 0.012, 0.01, 0.008, 5, 4, lin(0xd88a8a));
    const tp = []; for (let i = 0; i <= 8; i++) { const t = i / 8; tp.push([0.12 * Math.sin(t * 2.2), 0.05 + 0.18 * t * t, -0.02 - 0.28 * t]); }
    tail.tube(tp, 0.035, 0.025, 6, kind === 'ginger' ? cols[0] : kind === 'calico' ? cols[2] : cols[0], { capTop: true });
    const grp = new THREE.Group(), mb = new THREE.Mesh(body.build(), MAT.paint), mh = new THREE.Mesh(head.build(), MAT.paint), mt = new THREE.Mesh(tail.build(), MAT.paint);
    mh.position.set(0, 0.32, 0.2); mt.position.set(0, 0.1, -0.22);
    for (const m of [mb, mh, mt]) { m.castShadow = true; grp.add(m); }
    grp.position.set(x, y, z); grp.rotation.y = rot; scene.add(grp);
    const cat = { grp, head: mh, tail: mt, x, y, z, rot, kind, id: kind + Math.round(x), ph: rnd(0, 6) };
    CATS.push(cat);
    INTER.push({ x, y: y + 0.3, z, r: 1.5, label: '摸摸猫咪', act: () => petCat(cat) });
    circColl(x, z, 0.25, y - 1, y + 0.4);
  }
}
function petCat(cat) {
  sfx.meow(cat.x, cat.y + 0.3, cat.z); cat.happy = 2.5;
  if (!SAVE.cats[cat.id]) { SAVE.cats[cat.id] = 1; saveProgress(); toast(`喵～ 认识了一只${{ ginger: '橘猫', calico: '三花猫', black: '黑猫', white: '白猫', grey: '灰猫' }[cat.kind]} · ${Object.keys(SAVE.cats).length}/${CATS.length}`); }
  else toast('喵～（猫咪眯起了眼睛）', 2200);
  const p = new THREE.Vector3(cat.x, cat.y + 0.6, cat.z).project(camera);
  for (let i = 0; i < 4; i++) { const h = document.createElement('b'); h.textContent = '♥'; h.style.left = ((p.x * 0.5 + 0.5) * innerWidth + rnd(-30, 30)) + 'px'; h.style.top = ((-p.y * 0.5 + 0.5) * innerHeight + rnd(-10, 10)) + 'px'; h.style.animationDelay = (i * 0.15) + 's'; $('hearts').appendChild(h); setTimeout(() => h.remove(), 2000); }
}
function updateCats(dt) {
  for (const c of CATS) {
    c.ph += dt * (c.happy > 0 ? 6 : 1.6); if (c.happy > 0) c.happy -= dt;
    c.tail.rotation.y = Math.sin(c.ph) * (c.happy > 0 ? 0.6 : 0.25);
    const dx = camera.position.x - c.x, dz = camera.position.z - c.z, d = Math.hypot(dx, dz);
    let target = 0;
    if (d < 7) { target = Math.atan2(dx, dz) - c.rot; target = Math.atan2(Math.sin(target), Math.cos(target)); target = clamp(target, -1.1, 1.1); }
    c.head.rotation.y += (target - c.head.rotation.y) * (1 - Math.exp(-dt * 4));
    c.head.rotation.z = c.happy > 0 ? Math.sin(c.ph * 0.7) * 0.15 : 0;
  }
}
// ============================================================ train & crossing update
function updateTrain(dt) {
  const R = TRAIN, a = 0.9, vmax = 12.5;
  if (R.state === 'wait') { R.t -= dt; if (R.t <= 0) { R.dir *= -1; R.x = -R.dir * 950; R.v = 0; R.state = 'run'; R.stopped = false; AUD.hornDone = false; } }
  else if (R.state === 'dwell') { R.t -= dt; if (R.t <= 0) R.state = 'run'; }
  else {
    const toStop = (R.stopX - R.x) * R.dir;
    if (!R.stopped && toStop > 0) {
      if (toStop <= R.v * R.v / (2 * a) + 0.4) R.v = Math.max(0.5, R.v - a * dt * 1.1); else R.v = Math.min(vmax, R.v + a * dt);
      if (toStop < 0.3) { R.v = 0; R.stopped = true; R.state = 'dwell'; R.t = 16; }
    } else R.v = Math.min(vmax, R.v + a * dt);
    const dx = R.v * R.dir * dt; R.x += dx; R.clack += Math.abs(dx);
    if (R.clack > 12.5) { R.clack = 0; if (AUD.ctx) sfx.clackPair(posAudio(R.x, RAIL_TOP, RAIL_Z, 30)); }
    const front = R.x + R.dir * R.len / 2;
    if (!AUD.hornDone && AUD.ctx && (0 - front) * R.dir < 230 && (0 - front) * R.dir > 150) { AUD.hornDone = true; sfx.horn(posAudio(front, RAIL_TOP + 2, RAIL_Z, 60)); }
    if (Math.abs(R.x) > 960) { R.state = 'wait'; R.t = rnd(16, 30); }
  }
  R.g.position.x = R.x;
  const fwd = R.dir > 0;
  R.matA.emissive.setHex(fwd ? 0xffffff : 0xff2020); R.matA.emissiveIntensity = fwd ? 3.5 : 2;
  R.matB.emissive.setHex(fwd ? 0xff2020 : 0xffffff); R.matB.emissiveIntensity = fwd ? 2 : 3.5;
  R.light.x = R.x + R.dir * (R.len / 2 + 3); R.light.I = R.state === 'wait' ? 0 : 16 * Math.max(0.15, TOD.lightsOn);
}
function updateCrossing(dt) {
  const R = TRAIN, front = R.x + R.dir * R.len / 2, rear = R.x - R.dir * R.len / 2;
  const ahead = (0 - front) * R.dir, overlap = Math.min(front, rear) < 9 && Math.max(front, rear) > -9;
  XING.active = R.state !== 'wait' && ((ahead > -9 && ahead < 170) || overlap);
  const down = XING.active && (ahead < 150 || overlap) ? 1 : 0;
  XING.armT = clamp(XING.armT + clamp(down - XING.armT, -dt / 4, dt / 4), 0, 1);
  const s = XING.armT * XING.armT * (3 - 2 * XING.armT), ang = lerp(1.45, 0, s);
  for (const arm of XING.arms) arm.rotation.z = ang;
  XING.flash += dt; const ph = Math.floor(XING.flash / 0.42) % 2;
  XING.lampA.emissiveIntensity = XING.active && ph === 0 ? 7 : 0; XING.lampB.emissiveIntensity = XING.active && ph === 1 ? 7 : 0;
  for (const L of LIGHTS) if (L.xing) L.I = XING.active ? 3.5 : 0;
}
// ============================================================ wind
const WIND = { a: 0.7, s: 0.5, gust: 0 };
function updateWind(dt) {
  const t = U.time.value;
  WIND.a = 0.7 + 0.5 * Math.sin(t * 0.013) + 0.2 * Math.sin(t * 0.051);
  const base = 0.28 + 0.22 * (Math.sin(t * 0.09) * 0.5 + 0.5) + 0.1 * Math.sin(t * 0.37);
  if (WIND.gust <= 0 && chance(dt * 0.06)) WIND.gust = rnd(3, 6);
  let g = 0; if (WIND.gust > 0) { WIND.gust -= dt; g = Math.sin(Math.min(1, WIND.gust / 4) * Math.PI) * 0.55; }
  WIND.s += (base + g - WIND.s) * (1 - Math.exp(-dt * 1.5));
  U.wind.value.set(Math.cos(WIND.a), Math.sin(WIND.a), WIND.s, g);
}
// ============================================================ HUD
function buildCompass() {
  const strip = $('cstrip'), names = { 0: '北', 90: '东', 180: '南', 270: '西' };
  let html = '';
  for (let rep = -1; rep <= 1; rep++) for (let a = 0; a < 360; a += 15) {
    const x = (a + rep * 360) * 3, n = names[a];
    html += n ? `<span class="${a === 0 ? 'n' : ''}" style="left:${x}px">${n}</span>` : `<span class="t" style="left:${x}px">${a % 45 ? '·' : '|'}</span>`;
  }
  strip.innerHTML = html;
}
let hudTick = 0;
function updateHUD() {
  const az = ((-PL.yaw / DEG) % 360 + 360) % 360, w = $('compass').clientWidth;
  $('cstrip').style.transform = `translateX(${w / 2 - az * 3}px)`;
  if (++hudTick % 15) return;
  const h = Math.floor(TOD.hour), m = Math.floor((TOD.hour - h) * 60);
  $('clkT').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const phase = TOD.elev > 12 ? '晴' : TOD.elev > 0 ? (TOD.hour < 12 ? '清晨' : '黄昏') : TOD.elev > -8 ? '薄暮' : '夜樱';
  let tag = TOD.mode === 'real' ? (Math.abs(TOD.offset) < 0.01 ? '与现实同步' : '快进 ' + (TOD.offset > 0 ? '+' : '') + TOD.offset.toFixed(1) + 'h') : '自定义时刻';
  if (TOD.sitBoost) tag = '时光流逝中…';
  $('clkS').textContent = phase + ' · ' + tag;
}
// ============================================================ map & stamp book
function drawMap() {
  const cv = $('mapc'), g = cv.getContext('2d'), W = cv.width, S = W / 470, X = x => (x + 235) * S, Z = z => (z + 270) * S;
  g.fillStyle = '#ece3d0'; g.fillRect(0, 0, W, W);
  g.fillStyle = '#c9d6b2'; g.fillRect(0, 0, W, Z(-114)); g.fillRect(0, 0, X(-232), Z(20)); g.fillRect(X(232), 0, W, Z(20));
  g.fillStyle = '#ece3d0'; g.fillRect(X(RIVER_X - 30), Z(-240), 60 * S, 130 * S);
  g.fillStyle = '#e8dcc4'; g.fillRect(X(-55), Z(-218), 95 * S, 76 * S); g.fillRect(X(-98), Z(-200), 43 * S, 45 * S);
  g.fillStyle = '#a9cfe0'; g.beginPath(); g.moveTo(0, Z(122)); for (let x = -235; x <= 235; x += 5) g.lineTo(X(x), Z(shoreZ(x))); g.lineTo(W, W); g.lineTo(0, W); g.fill();
  g.fillStyle = '#efe2c0'; g.beginPath(); g.moveTo(0, Z(104)); g.lineTo(W, Z(104)); for (let x = 235; x >= -235; x -= 5) g.lineTo(X(x), Z(shoreZ(x))); g.fill();
  g.fillStyle = '#fff'; g.strokeStyle = '#fff';
  for (const x of NS) g.fillRect(X(x - 3), Z(-108), 6 * S, 190 * S);
  for (const e of EW) g.fillRect(X(-188), Z(e.z - e.w / 2), 376 * S, e.w * S);
  g.fillRect(X(-11), Z(-108), 22 * S, 200 * S); g.fillRect(0, Z(90), W, 13 * S);
  g.fillStyle = '#e9b9c6'; g.fillRect(X(-3), Z(-100), 6 * S, 152 * S);
  g.fillStyle = '#7fb6cf'; g.fillRect(X(RIVER_X - 8), Z(RIVER_Z0), 16 * S, (RIVER_Z1 - RIVER_Z0) * S);
  g.fillStyle = '#f3c8d4'; for (const t of TREES) if (t.kind === 'sakura' || t.kind === 'weeping') { g.beginPath(); g.arc(X(t.x), Z(t.z), 2.2 * S, 0, TAU); g.fill(); }
  g.strokeStyle = '#333'; g.lineWidth = 3; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(0, Z(RAIL_Z)); g.lineTo(W, Z(RAIL_Z)); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#cf3b27'; g.fillRect(X(-11), Z(-183), 22 * S, 15 * S); g.fillRect(X(-6), Z(-206), 12 * S, 12 * S); g.fillRect(X(-84), Z(-187), 8 * S, 8 * S);
  g.fillStyle = '#ffffff'; g.fillRect(X(-4), Z(-142), 8 * S, 30 * S);
  g.font = `700 ${Math.round(13 * S / 1.5)}px ${FONT_SERIF}`; g.textAlign = 'center'; g.fillStyle = '#5a4a3a';
  for (const [t, x, z] of [['八幡宮', 0, -190], ['五重塔', -80, -170], ['桜川', RIVER_X + 18, -150], ['桜町駅', 38, 76], ['さくら浜', -60, 118], ['相模の海', 120, 150], ['公園', -95, 40], ['商店街', -120, 14]]) g.fillText(t, X(x), Z(z));
  for (const s of STAMPS) {
    const got = SAVE.stamps[s.id]; g.beginPath(); g.arc(X(s.x), Z(s.z), 9, 0, TAU); g.fillStyle = got ? '#cf3b27' : 'rgba(207,59,39,0.25)'; g.fill();
    g.strokeStyle = '#cf3b27'; g.lineWidth = 2; g.stroke(); g.fillStyle = got ? '#fff' : '#cf3b27'; g.font = `900 10px ${FONT_SERIF}`; g.textBaseline = 'middle'; g.fillText(s.seal[0], X(s.x), Z(s.z) + 0.5);
  }
  g.save(); g.translate(X(PL.pos.x), Z(PL.pos.z)); g.rotate(-PL.yaw); g.fillStyle = '#1d1a16'; g.beginPath(); g.moveTo(0, -13); g.lineTo(8, 9); g.lineTo(0, 4); g.lineTo(-8, 9); g.closePath(); g.fill(); g.restore();
}
function openBook() {
  const box = $('stamps'); box.innerHTML = '';
  for (const s of STAMPS) {
    const got = !!SAVE.stamps[s.id], d = document.createElement('div'); d.className = 'stamp' + (got ? ' got' : '');
    const c = document.createElement('div'); c.className = 'c'; c.textContent = got ? s.seal : '?';
    const n = document.createElement('div'); n.className = 'n'; n.textContent = s.jp;
    const z = document.createElement('div'); z.className = 'z'; z.textContent = s.cn;
    d.append(c, n, z); box.appendChild(d);
  }
  const st = $('stats'); st.innerHTML = '';
  for (const [k, v] of [['印章', Object.keys(SAVE.stamps).length + '/12'], ['猫咪', Object.keys(SAVE.cats).length + '/' + CATS.length], ['饮料', SAVE.drinks], ['签', SAVE.fortunes], ['绘马', (SAVE.wishes || []).length], ['照片', SAVE.photos.length], ['打招呼', SAVE.greets || 0]]) { const s = document.createElement('span'); s.textContent = k + ' '; const b = document.createElement('b'); b.textContent = v; s.appendChild(b); st.appendChild(s); }
  const al = $('album'); al.innerHTML = '';
  for (const p of SAVE.photos) { const im = document.createElement('img'); im.src = p; im.alt = '照片'; im.onclick = () => { $('photoI').src = p; closeModal('book', true); openModal('photo'); }; al.appendChild(im); }
  drawMap(); openModal('book');
}
// ============================================================ modal & state management
let STATE = 'loading', OPEN = null;
function openModal(id) {
  if (OPEN && OPEN !== id) $(OPEN).classList.add('hidden');
  OPEN = id; $(id).classList.remove('hidden');
  if (STATE === 'play') STATE = 'modal';
  if (document.pointerLockElement) document.exitPointerLock();
  for (const k in KEYIN) KEYIN[k] = false;
}
function closeModal(id, keep) {
  $(id || OPEN).classList.add('hidden'); OPEN = null;
  if (!keep && (STATE === 'modal' || STATE === 'pause')) { STATE = 'play'; lockPointer(); }
}
function lockPointer() { if (isTouch) return; try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
function openPause() {
  syncSettingsUI(); openModal('pause'); STATE = 'pause';
}
function syncSettingsUI() {
  for (const b of document.querySelectorAll('#qseg2 button, #qseg button')) b.classList.toggle('on', b.dataset.q === SETTINGS.quality);
  for (const b of document.querySelectorAll('#tseg button')) b.classList.toggle('on', b.dataset.t === TOD.mode);
  for (const b of document.querySelectorAll('#sseg button')) b.classList.toggle('on', +b.dataset.s === TOD.speed);
  $('hourR').value = TOD.hour; $('hourV').textContent = fmtHour(TOD.hour);
  $('hourRow').style.opacity = TOD.mode === 'free' ? 1 : 0.45; $('speedRow').style.opacity = TOD.mode === 'free' ? 1 : 0.45;
  $('fovR').value = SETTINGS.fov; $('fovV').textContent = SETTINGS.fov + '°'; $('sensR').value = SETTINGS.sens; $('musR').value = SETTINGS.musVol; $('sfxR').value = SETTINGS.sfxVol; $('dynR').checked = SETTINGS.dyn;
}
const fmtHour = h => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
function setQuality(q, auto) {
  SETTINGS.quality = q; Q = QUALITY[q]; saveSettings(); void auto;
  DYN.max = Math.min(devicePixelRatio, Q.pr); DYN.pr = DYN.max; renderer.setPixelRatio(DYN.pr);
  sun.shadow.mapSize.set(Q.shadow, Q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  const sc = sun.shadow.camera; sc.left = -Q.sdist; sc.right = Q.sdist; sc.top = Q.sdist; sc.bottom = -Q.sdist; sc.updateProjectionMatrix();
  GRASS.mesh.geometry.instanceCount = Q.grass; PETALS.mesh.geometry.instanceCount = Q.petals;
  for (const k of ['blossom', 'pine', 'leaf']) if (MAT[k]) { MAT[k].alphaToCoverage = Q.msaa > 0; MAT[k].needsUpdate = true; }
  setupComposer(); resizeAll(); syncSettingsUI();
}
const TIME_PRESETS = [['real', '与现实同步'], [6.2, '清晨'], [12.5, '正午'], [DIAMOND.hour, '黄昏 · 钻石富士（去富士見台看）'], [20.5, '夜樱']];
let timeIdx = 0;
function cycleTime() {
  timeIdx = (timeIdx + 1) % TIME_PRESETS.length; const [h, name] = TIME_PRESETS[timeIdx];
  const diamond = h === DIAMOND.hour;
  if (h === 'real') { TOD.mode = 'real'; TOD.offset = 0; } else { TOD.mode = 'free'; TOD.hour = h; TOD.speed = diamond ? 0 : 1; }
  updateTOD(0, true); syncSettingsUI();
  toast('时刻：' + name + (h === 'real' ? '' : ' ' + fmtHour(h)) + (diamond ? ' · 时间已静止，慢慢走过去（可在设置里恢复流速）' : ''), diamond ? 4200 : 2500);
}
// photos
function takePhoto() {
  POST.composer.render(0.016);
  let url; try { url = canvas.toDataURL('image/jpeg', 0.92); } catch (e) { toast('拍照失败：浏览器不允许读取画面'); return; }
  sfx.shutter(); const fl = $('flash'); fl.style.transition = 'none'; fl.style.opacity = '0.85'; requestAnimationFrame(() => { fl.style.transition = 'opacity .6s'; fl.style.opacity = '0'; });
  SAVE.photos.unshift(url); if (SAVE.photos.length > 12) SAVE.photos.pop();
  $('photoI').src = url; setTimeout(() => openModal('photo'), 250);
}
function copyPhoto() {
  const src = $('photoI').src;
  const png = (async () => { const img = new Image(); img.src = src; await img.decode(); const c = mkCanvas(img.width, img.height); c.getContext('2d').drawImage(img, 0, 0); return await new Promise(r => c.toBlob(r, 'image/png')); })();
  const fail = () => toast(isTouch ? '无法复制：长按图片，选择「拷贝」或「存储到照片」' : '无法复制：请在图片上右键「图片另存为」', 3200);
  let done = false; const t = setTimeout(() => { if (!done) { done = true; fail(); } }, 5000);
  const fin = ok => { if (done) return; done = true; clearTimeout(t); if (ok) toast('已复制到剪贴板', 2200); else fail(); };
  try { navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]).then(() => fin(true), () => fin(false)); } catch (e) { fin(false); }
}
// ============================================================ title camera
const SHOTS = [
  { a: [67.5, 5.3, -66], b: [68.5, 5.6, -22], la: [84, 4.8, -40], lb: [86, 4.8, 12], dur: 14 },
  { a: [-12, 5.6, 72], b: [-5, 6.0, 79], la: [4, 4.6, 100], lb: [12, 4.6, 130], dur: 13 },
  { a: [0, 6.0, -96], b: [0, 17.5, -125], la: [0, 15, -138], lb: [0, 28, -175], dur: 13 },
  { a: [-44, 27.2, -170], b: [-49, 27.4, -182], la: [-88, 32, -166], lb: [VIEW_EYE.x + Math.sin(FUJI_AZ) * 400, 27 + 400 * Math.tan(8 * DEG), VIEW_EYE.z + Math.cos(FUJI_AZ) * 400], dur: 14 },
  { a: [-2.2, 5.5, 40], b: [-1.6, 5.6, -10], la: [0, 5.5, 10], lb: [0, 8, -60], dur: 13 },
];
const TITLE = { i: 0, t: 0 };
const _ta = new THREE.Vector3(), _tb = new THREE.Vector3();
function titleCam(dt) {
  const s = SHOTS[TITLE.i]; TITLE.t += dt;
  if (TITLE.t > s.dur) { TITLE.t = 0; TITLE.i = (TITLE.i + 1) % SHOTS.length; return titleCam(0); }
  const u = TITLE.t / s.dur, e = u * u * (3 - 2 * u) * 0.6 + u * 0.4;
  camera.position.set(lerp(s.a[0], s.b[0], e), lerp(s.a[1], s.b[1], e), lerp(s.a[2], s.b[2], e));
  _ta.set(lerp(s.la[0], s.lb[0], e), lerp(s.la[1], s.lb[1], e), lerp(s.la[2], s.lb[2], e));
  camera.lookAt(_ta);
  POST.grade.uniforms.uFade.value = 1 - Math.min(smoothstep(0, 1.0, TITLE.t), smoothstep(s.dur, s.dur - 1.0, TITLE.t));
}
// ============================================================ dynamic resolution
const DYN = { pr: 1, max: 1, min: 0.6, acc: 0, n: 0, t: 0, lowered: 0, prevAvg: 0, prevPr: 1, hold: 0 };
// first visit: the title screen times a few seconds of rendering and settles on a quality level by itself
const AQ = { t: 0, acc: 0, n: 0, dir: 0, seen: {}, done: false };
const QORDER = ['low', 'medium', 'high', 'ultra'];
function autoQualityTick(dt) {
  if (AQ.done) return;
  if (!SETTINGS.autoQ) { AQ.done = true; return; }
  AQ.t += dt; if (AQ.t < 1.5) return;
  AQ.acc += dt; AQ.n++; if (AQ.t < 5) return;
  const avg = AQ.acc / AQ.n, q = SETTINGS.quality, i = QORDER.indexOf(q); AQ.t = 0; AQ.acc = 0; AQ.n = 0; AQ.seen[q] = avg;
  if (avg > 0.026 && i > 0 && AQ.dir <= 0) { AQ.dir = -1; setQuality(QORDER[i - 1], true); return; }      // under ~38 fps: one step down
  if (avg < 0.0176 && i < 2 && AQ.dir >= 0 && AQ.seen[QORDER[i + 1]] === undefined) { AQ.dir = 1; setQuality(QORDER[i + 1], true); return; } // smooth: try one step up (never picks 极致 by itself)
  if (AQ.dir > 0 && avg > 0.0215 && i > 0) setQuality(QORDER[i - 1], true);                                  // the step up was too much: back
  AQ.done = true; SETTINGS.autoQ = false; saveSettings();
  const n = $('clockNote'); if (n && STATE === 'title') { const names = { low: '流畅', medium: '标准', high: '高', ultra: '极致' }; n.textContent = `已按这台设备的性能选好画质：${names[SETTINGS.quality]}（随时可以改）。 ` + n.textContent; }
}
function perf(dt) {
  if (!SETTINGS.dyn || STATE === 'loading' || (STATE === 'title' && !AQ.done)) return;
  DYN.acc += dt; DYN.n++; DYN.t += dt;
  if (DYN.t < 2) return;
  const avg = DYN.acc / DYN.n; DYN.acc = 0; DYN.n = 0; DYN.t = 0;
  let pr = DYN.pr;
  DYN.hold = Math.max(0, DYN.hold - 2);
  if (DYN.lowered && avg > DYN.prevAvg * 0.93) {
    // fewer pixels did not help (a 30 fps Low Power Mode cap, or the CPU is the bottleneck): put the sharpness back and wait
    pr = DYN.prevPr; DYN.hold = 30; DYN.lowered = 0;
  } else {
    DYN.lowered = 0;
    if (avg > 0.0235 && pr > DYN.max * 0.55 && !DYN.hold) { DYN.prevAvg = avg; DYN.prevPr = pr; DYN.lowered = 1; pr = Math.max(DYN.max * 0.55, pr - 0.15); }
    else if (avg < 0.0176 && pr < DYN.max) pr = Math.min(DYN.max, pr + 0.08);
  }
  if (Math.abs(pr - DYN.pr) > 0.01) { DYN.pr = pr; renderer.setPixelRatio(pr); resizeAll(); }
}
// ============================================================ input
function bindInput() {
  addEventListener('keydown', e => {
    if (OPEN === 'ema' && e.target === $('emaT')) { if (e.key === 'Enter') { e.preventDefault(); $('emaOk').click(); } if (e.key === 'Escape') closeModal('ema'); return; }
    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (STATE === 'title' && (e.code === 'Enter' || e.code === 'Space')) { startGame(); return; }
    if (e.code === 'Tab') { if (OPEN === 'book') closeModal('book'); else if (STATE === 'play' || STATE === 'modal') { if (OPEN) closeModal(OPEN, true); openBook(); } return; }
    if (OPEN && (e.code === 'Escape' || e.code === 'KeyE') && OPEN !== 'pause') { closeModal(OPEN); return; }
    if (STATE !== 'play') return;
    KEYIN[e.code] = true;
    if (e.repeat) return;
    if (e.code === 'KeyE') doInteract();
    else if (e.code === 'Space') PL.jumpQ = true;
    else if (e.code === 'KeyT') cycleTime();
    else if (e.code === 'KeyP') takePhoto();
    else if (e.code === 'KeyH') $('hud').classList.toggle('hidden');
    else if (e.code === 'KeyM') { SETTINGS.music = !SETTINGS.music; saveSettings(); sfx.musicOn(SETTINGS.music); toast(SETTINGS.music ? '音乐：开' : '音乐：关', 1500); }
    else if (e.code === 'KeyF') toggleFS();
  });
  addEventListener('keyup', e => { KEYIN[e.code] = false; });
  addEventListener('blur', () => { for (const k in KEYIN) KEYIN[k] = false; });
  addEventListener('mousemove', e => {
    if (STATE !== 'play') return;
    if (LOOK.locked || LOOK.drag) {
      const s = LOOK.sens * SETTINGS.sens * (LOOK.locked ? 1 : 1.6);
      PL.yaw -= e.movementX * s; PL.pitch = clamp(PL.pitch - e.movementY * s, -1.45, 1.45);
    }
  });
  canvas.addEventListener('mousedown', e => { if (STATE === 'play' && !LOOK.locked) { LOOK.drag = true; lockPointer(); } });
  addEventListener('mouseup', () => { LOOK.drag = false; });
  document.addEventListener('pointerlockchange', () => {
    LOOK.locked = document.pointerLockElement === canvas;
    if (!LOOK.locked && STATE === 'play' && !OPEN) openPause();
  });
  addEventListener('resize', () => resizeAll());
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => closeModal(b.dataset.close)));
  $('startBtn').addEventListener('click', startGame);
  for (const seg of ['#qseg', '#qseg2']) document.querySelectorAll(seg + ' button').forEach(b => b.addEventListener('click', () => { SETTINGS.autoQ = false; AQ.done = true; setQuality(b.dataset.q); sfx.ui(); }));
  document.querySelectorAll('#tseg button').forEach(b => b.addEventListener('click', () => { TOD.mode = b.dataset.t; if (TOD.mode === 'real') TOD.offset = 0; updateTOD(0, true); syncSettingsUI(); }));
  document.querySelectorAll('#sseg button').forEach(b => b.addEventListener('click', () => { TOD.speed = +b.dataset.s; syncSettingsUI(); }));
  $('hourR').addEventListener('input', () => { TOD.mode = 'free'; TOD.hour = +$('hourR').value; updateTOD(0, true); syncSettingsUI(); });
  $('fovR').addEventListener('input', () => { SETTINGS.fov = +$('fovR').value; applyFov(); $('fovV').textContent = SETTINGS.fov + '°'; saveSettings(); });
  $('sensR').addEventListener('input', () => { SETTINGS.sens = +$('sensR').value; saveSettings(); });
  $('musR').addEventListener('input', () => { SETTINGS.musVol = +$('musR').value; saveSettings(); sfx.musicOn(SETTINGS.music); });
  $('sfxR').addEventListener('input', () => { SETTINGS.sfxVol = +$('sfxR').value; saveSettings(); if (AUD.sfxBus) AUD.sfxBus.gain.value = SETTINGS.sfxVol; });
  $('dynR').addEventListener('change', () => { SETTINGS.dyn = $('dynR').checked; saveSettings(); if (!SETTINGS.dyn) { DYN.pr = DYN.max; renderer.setPixelRatio(DYN.pr); resizeAll(); } });
  $('resumeBtn').addEventListener('click', () => { audioWake(); closeModal('pause'); });
  $('fsBtn').addEventListener('click', toggleFS);
  $('titleBtn').addEventListener('click', () => { closeModal('pause', true); STATE = 'title'; $('hud').classList.add('hidden'); $('title').classList.remove('hidden'); $('title').style.opacity = 1; TITLE.t = 0; });
  $('emaOk').addEventListener('click', () => { const t = $('emaT').value.trim(); if (!t) { $('emaT').focus(); return; } SAVE.wishes = (SAVE.wishes || []).concat([t]).slice(-24); saveProgress(); hangEma(t); closeModal('ema'); });
  $('copyBtn').addEventListener('click', copyPhoto); $('shareBtn').addEventListener('click', sharePhoto);
  $('optReal').addEventListener('change', () => { SETTINGS.real = $('optReal').checked; saveSettings(); TOD.mode = SETTINGS.real ? 'real' : 'free'; if (!SETTINGS.real) TOD.hour = 17.4; updateTOD(0, true); updateClockNote(); });
  $('optMusic').addEventListener('change', () => { SETTINGS.music = $('optMusic').checked; saveSettings(); sfx.musicOn(SETTINGS.music); });
  if (isTouch) bindTouch();
  // leaving the tab/app: pause, and let the audio sleep
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    if (STATE === 'play' && !OPEN) openPause();
    try { if (AUD.ctx && AUD.ctx.state === 'running') AUD.ctx.suspend(); } catch (e) { }
  });
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    const order = ['low', 'medium', 'high', 'ultra'], i = order.indexOf(SETTINGS.quality);
    if (i > 0) { SETTINGS.quality = order[i - 1]; SETTINGS.autoQ = false; saveSettings(); }
    showFatal('画面被系统回收了（通常是设备内存不够）。画质已经自动降了一档，点下面重新载入就好。');
  });
}
function showFatal(msg) {
  if ($('fatal')) return;
  const d = document.createElement('div'); d.id = 'fatal';
  d.style.cssText = 'position:fixed;inset:0;z-index:60;display:grid;place-items:center;background:rgba(11,16,32,.92);color:#f7f2e8;text-align:center;padding:24px';
  const box = document.createElement('div'); box.style.maxWidth = '30em';
  const p = document.createElement('p'); p.textContent = msg; p.style.cssText = 'font-size:16px;line-height:1.8;margin:0 0 20px';
  const b = document.createElement('button'); b.className = 'go'; b.textContent = '重新载入'; b.onclick = () => location.reload();
  box.append(p, b); d.append(box); document.body.append(d);
}
function toggleFS() {
  const d = document, el = d.documentElement, cur = d.fullscreenElement || d.webkitFullscreenElement;
  try {
    if (cur) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
    const f = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!f) { toast(isTouch ? '这里不能全屏：可以在 Safari 里打开，再点分享 →「添加到主屏幕」' : '此环境不允许全屏', 3200); return; }
    const p = f.call(el); if (p && p.catch) p.catch(() => toast('此环境不允许全屏', 2000));
  } catch (e) { toast('此环境不允许全屏', 2000); }
}
function updateClockNote() {
  const h = realHour();
  $('clockNote').textContent = SETTINGS.real ? `现在是你的本地时间 ${fmtHour(h)}，小镇正处于${sunAt(h, _v2) > 6 ? '白天' : sunAt(h, _v2) > -6 ? '黄昏' : '夜晚（灯笼已点亮）'}。` : (isTouch ? '已关闭现实同步：从傍晚开始，可在游戏中点「时刻」切换。' : '已关闭现实同步：从傍晚开始，可在游戏中按 T 切换时刻。');
}
function startGame() {
  if (STATE !== 'title') return;
  audioInit(); sfx.ui();
  STATE = 'play'; $('title').style.opacity = 0; setTimeout(() => $('title').classList.add('hidden'), 800);
  $('hud').classList.remove('hidden'); if (isTouch) { $('touch').classList.remove('hidden'); layoutJoy(); TC.hintT = 12; if (!/iPhone|iPod/.test(UA)) enterFS(); }
  POST.grade.uniforms.uFade.value = 0;
  PL.pos.set(66.4, TOWN_Y, 4); PL.yaw = 0.12; PL.pitch = 0.02; PL.vel.set(0, 0, 0);
  lockPointer(); hudTick = 14; updateHUD();
  setTimeout(() => showBanner('桜町', 'さくらまち · 欢迎来到樱花小镇'), 700);
  setTimeout(() => toast(isTouch ? '沿着河边的樱花走走吧。左上角「地图」里有印章册。' : '沿着河边的樱花走走吧。按 Tab 打开地图与印章册。'), 2600);
}

// ============================================================ main loop
let lastT = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.0005, (now - lastT) / 1000)); lastT = now;
  U.time.value += dt;
  updateWind(dt);
  if (TOD.sitBoost) { if (TOD.mode === 'real') TOD.offset += dt * 240 / 3600; else TOD.hour += dt * 240 / 3600; }
  updateTOD(dt);
  if (STATE === 'title') { titleCam(dt); autoQualityTick(dt); }
  else if (STATE === 'play') playerUpdate(dt);
  touchUpdate(dt);
  camera.updateMatrixWorld();
  U.player.value.set(STATE === 'title' ? camera.position.x : PL.pos.x, 0, STATE === 'title' ? camera.position.z : PL.pos.z);
  U.sunV.value.copy(TOD.lightDir).transformDirection(camera.matrixWorldInverse);
  SKY.mesh.position.copy(camera.position);
  SEA.mesh.position.set(Math.round(camera.position.x / 50) * 50, 0, Math.round(camera.position.z / 50) * 50);
  RIVER.mat.uniforms.uTime.value = U.time.value; SEA.mat.uniforms.uTime.value = U.time.value;
  const pu = PETALS.mesh.material.uniforms; pu.uTime.value = U.time.value; pu.uWind.value.copy(U.wind.value); pu.uCam.value.copy(camera.position);
  updateTrain(dt); updateCrossing(dt); updateCats(dt); updatePeople(dt); updateTraffic(dt); updateBikes(); updateDetails(dt); updateBubbles(dt);
  LIGHTHOUSE.beam.rotation.y += dt * 0.55; LIGHTHOUSE.mat.opacity = TOD.lightsOn * 0.16;
  updateLightPool();
  if (STATE === 'play') { updateInteract(); updateStamps(dt); updateHUD(); }
  else if (bannerT > 0) updateStamps(dt);
  if (OPEN === 'book' && (hudTick++ % 10 === 0)) drawMap();
  audioUpdate(dt);
  updateShadowCam(); renderer.shadowMap.needsUpdate = true;
  renderReflection();
  updatePostUniforms(dt);
  POST.composer.render(dt);
  perf(dt);
}

// ============================================================ boot
async function init() {
  const prog = (p, t) => { $('ldfill').style.width = (p * 100).toFixed(0) + '%'; $('ldtext').textContent = t; };
  try {
    prog(0.03, '加载字体…');
    try { await Promise.race([Promise.all([document.fonts.load(`900 64px "Noto Serif JP"`, '桜町八幡宮和菓子喫茶'), document.fonts.load(`700 32px "Noto Sans SC"`, 'さくらマート止まれ')]), wait(2500)]); } catch (e) { }
    prog(0.08, '绘制纹理…'); await wait(20);
    makeBaseTextures(); await wait(5);
    makeFoliageTextures(); makeWindowAtlas(); makeSignAtlas(); makeMaterials();
    prog(0.22, '塑造地形…'); await wait(20);
    initZoneCanvases(); forestMask(); makeHeightTex();
    prog(0.3, '铺设街道…'); await wait(20);
    paintStreets();
    prog(0.36, '建造房屋与商店…'); await wait(20);
    buildTown(); buildPoles();
    prog(0.5, '神社、五重塔与河岸…'); await wait(20);
    buildDankazura(); buildRiver(); buildShrine();
    prog(0.6, '铁路、道口与海岸…'); await wait(20);
    buildRailway(); buildCoast(); buildPark(); buildProps();
    prog(0.68, '种下樱花…'); await wait(20);
    buildTrees(); buildForest();
    prog(0.78, '天空与水面…'); await wait(20);
    buildTerrain(); buildWires(); buildLanterns(); buildGrass(); buildPetals();
    PETALS.mesh.material.uniforms.uDetail.value = detailTex;
    buildSky(); buildFuji(); buildWater(); buildSea();
    setupLights(); setupLightPool();
    buildDetails(); finalizeBank(); buildCats(); buildCollGrid(); buildPeople(); buildTraffic(); restoreProgress(); buildCompass();
    prog(0.86, '编译着色器（第一次会稍慢）…'); await wait(20);
    DYN.max = Math.min(devicePixelRatio, Q.pr); DYN.pr = DYN.max; renderer.setPixelRatio(DYN.pr);
    setupComposer(); resizeAll();
    camera.position.set(67.5, 5.3, -66); camera.lookAt(84, 4.8, -40); camera.updateMatrixWorld();
    updateTOD(0, true);
    try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); } catch (e) { console.warn(e); }
    prog(1, '完成');
    bindInput(); updateClockNote(); syncSettingsUI();
    $('optReal').checked = SETTINGS.real; $('optMusic').checked = SETTINGS.music;
    if (!SETTINGS.real) { TOD.mode = 'free'; TOD.hour = 17.4; }
    STATE = 'title';
    $('title').classList.remove('hidden');
    requestAnimationFrame(t => { lastT = t; loop(t); });
    setTimeout(() => { $('loading').style.opacity = 0; setTimeout(() => $('loading').remove(), 900); }, 300);
    window.__sakura = { scene, camera, renderer, TOD, PL, TRAIN, POST, SAVE, Q, H, groundAt, updateTOD, FUJI, DIAMOND, FUJI_AZ, VIEW_EYE, fujiSil, INTER, PEOPLE, PVARS, CARS, CAR_ROUTES, KOI, FLYERS, NOBORI, SHOPFRONTS, canv: () => [zc, dc] };
  } catch (e) {
    console.error(e);
    $('ldtext').textContent = '加载失败：' + (e && e.message ? e.message : e);
    const w = $('ldwarn'); w.style.display = 'block'; w.textContent = '请尝试刷新页面，或在暂停菜单里选择更低的画质。';
  }
}
init();
