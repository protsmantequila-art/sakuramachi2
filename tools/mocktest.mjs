// Runs the game bundle in Node against a permissive three.js / DOM mock to catch runtime errors in world generation + a few frames.
import fs from 'fs';
const mk = (name) => {
  const t = function () {}; const st = Object.create(null);
  return new Proxy(t, {
    get(o, p) {
      if (p in st) return st[p];
      if (p === Symbol.toPrimitive) return () => 0;
      if (p === 'then' || p === Symbol.iterator || p === 'toJSON') return undefined;
      if (p === 'prototype') return o.prototype;
      const v = mk(name + '.' + String(p)); st[p] = v; return v;
    },
    set(o, p, v) { st[p] = v; return true; },
    has(o, p) { return p in st; },
    apply() { return mk(name + '()'); },
    construct() { return mk('new ' + name); },
  });
};
const THREE = mk('THREE');
THREE.ShaderChunk.lights_physical_pars_fragment = 'xx vec3 irradiance = dotNL * directLight.color; yy';
globalThis.__THREE = THREE;
const ctx2d = () => new Proxy({}, { get(o, p) {
  if (p in o) return o[p];
  if (p === 'getImageData' || p === 'createImageData') return (a, b, w, h) => { const W = p === 'getImageData' ? w : a, Hh = p === 'getImageData' ? h : b; return { width: W, height: Hh, data: new Uint8ClampedArray(W * Hh * 4) }; };
  if (p === 'measureText') return (t) => ({ width: String(t).length * 30 });
  if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => ({ addColorStop() {} });
  return () => {};
}, set(o, p, v) { o[p] = v; return true; } });
const mkCanvasEl = () => ({ width: 300, height: 150, getContext: () => ctx2d(), style: {}, addEventListener() {}, toDataURL: () => 'data:,', toBlob() {}, requestPointerLock() {} });
const elems = {};
const el = (id) => elems[id] || (elems[id] = Object.assign(mk('#' + id), { style: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, textContent: '', value: '0', checked: true, clientWidth: 380, addEventListener() {}, querySelector: () => el(id + '>q'), appendChild() {}, append() {}, remove() {}, getContext: () => ctx2d(), children: [] }));
globalThis.document = { getElementById: el, createElement: (t) => t === 'canvas' ? mkCanvasEl() : el('new-' + t + Math.random()), querySelectorAll: () => [], fonts: { load: () => Promise.resolve() }, addEventListener() {}, pointerLockElement: null, documentElement: el('html'), exitPointerLock() {} };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.innerWidth = 1280; globalThis.innerHeight = 720; globalThis.devicePixelRatio = 1;
globalThis.matchMedia = () => ({ matches: false });
const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
const rafQ = []; globalThis.requestAnimationFrame = (cb) => { rafQ.push(cb); return rafQ.length; };
globalThis.Image = class { decode() { return Promise.resolve(); } };
let src = fs.readFileSync(process.argv[2], 'utf8');
src = src.replace("import * as THREE from 'three';", 'const THREE = globalThis.__THREE;')
  .replace(/import \{ (\w+) \} from 'three\/addons\/[^']+';/g, (m, n) => `const ${n} = globalThis.__THREE.${n};`);
fs.writeFileSync('/tmp/sakura_mock_run.mjs', src);
const errs = [];
const oe = console.error; console.error = (...a) => { errs.push(a.map(x => x && x.stack ? x.stack : String(x)).join(' ')); oe(...a); };
process.on('unhandledRejection', e => { errs.push('UNHANDLED ' + (e && e.stack || e)); });
const t0 = Date.now();
await import('/tmp/sakura_mock_run.mjs');
for (let i = 0; i < 600 && !globalThis.__sakura; i++) await new Promise(r => setTimeout(r, 50));
console.log('init done:', !!globalThis.__sakura, 'in', Date.now() - t0, 'ms');
let frames = 0;
try {
  for (let f = 0; f < 6; f++) { const q = rafQ.splice(0); for (const cb of q) { cb(16.7 * (f + 2)); frames++; } }
} catch (e) { errs.push('FRAME ' + e.stack); }
console.log('frames run:', frames);
// exercise gameplay paths
try {
  const S = globalThis.__sakura;
  console.log('ok-scene', !!S);
} catch (e) { errs.push(e.stack); }
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n---\n') : 'NO ERRORS');
