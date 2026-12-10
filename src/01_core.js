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
