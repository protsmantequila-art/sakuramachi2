// Run the bundle against mocks, capture every custom shader and every onBeforeCompile patch, expand them into
// compilable GLSL (r170-like skeletons + stub chunks), and write them to /tmp/shaders.json for WebGL2 compilation.
import fs from 'fs';
const REC = { sm: [], obc: [] };
const mk = (name, extra) => {
  const t = function () {}; const st = Object.create(null); if (extra) Object.assign(st, extra);
  return new Proxy(t, {
    get(o, p) { if (p in st) return st[p]; if (p === Symbol.toPrimitive) return () => 0; if (p === 'then' || p === Symbol.iterator || p === 'toJSON') return undefined; if (p === 'prototype') return o.prototype; const v = mk(name + '.' + String(p)); st[p] = v; return v; },
    set(o, p, v) { st[p] = v; if (p === 'onBeforeCompile') REC.obc.push({ kind: st.__kind, params: st.__params || {}, fn: v, key: () => st.customProgramCacheKey }); return true; },
    has(o, p) { return p in st; },
    apply() { return mk(name + '()'); },
    construct(o, args) {
      if (name === 'THREE.ShaderMaterial') { REC.sm.push(args[0]); return mk('ShaderMaterial', { __params: args[0] }); }
      if (name === 'THREE.MeshStandardMaterial' || name === 'THREE.MeshDepthMaterial') return mk('new ' + name, { __kind: name.slice(6), __params: args[0] || {} });
      return mk('new ' + name);
    },
  });
};
const THREE = mk('THREE');
THREE.ShaderChunk.lights_physical_pars_fragment = 'xx vec3 irradiance = dotNL * directLight.color; yy';
globalThis.__THREE = THREE;
const ctx2d = () => new Proxy({}, { get(o, p) { if (p in o) return o[p]; if (p === 'getImageData' || p === 'createImageData') return (a, b, w, h) => { const W = p === 'getImageData' ? w : a, Hh = p === 'getImageData' ? h : b; return { width: W, height: Hh, data: new Uint8ClampedArray(W * Hh * 4) }; }; if (p === 'measureText') return (t) => ({ width: String(t).length * 30 }); if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => ({ addColorStop() {} }); return () => {}; }, set(o, p, v) { o[p] = v; return true; } });
const mkCanvasEl = () => ({ width: 300, height: 150, getContext: () => ctx2d(), style: {}, addEventListener() {}, toDataURL: () => 'data:,', toBlob() {}, requestPointerLock() {} });
const elems = {};
const el = (id) => elems[id] || (elems[id] = Object.assign(mk('#' + id), { style: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, textContent: '', value: '0', checked: true, clientWidth: 380, addEventListener() {}, querySelector: () => el(id + '>q'), appendChild() {}, append() {}, remove() {}, getContext: () => ctx2d(), children: [] }));
globalThis.document = { getElementById: el, createElement: (t) => t === 'canvas' ? mkCanvasEl() : el('new-' + t + Math.random()), querySelectorAll: () => [], fonts: { load: () => Promise.resolve() }, addEventListener() {}, pointerLockElement: null, documentElement: el('html'), exitPointerLock() {} };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.innerWidth = 1280; globalThis.innerHeight = 720; globalThis.devicePixelRatio = 1;
globalThis.matchMedia = () => ({ matches: false });
const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
globalThis.requestAnimationFrame = () => 0; globalThis.Image = class { decode() { return Promise.resolve(); } };
let src = fs.readFileSync('/home/claude/sakura/dist/game.mjs', 'utf8');
src = src.replace("import * as THREE from 'three';", 'const THREE = globalThis.__THREE;').replace(/import \{ (\w+) \} from 'three\/addons\/[^']+';/g, (m, n) => `const ${n} = globalThis.__THREE.${n};`);
src += '\nglobalThis.__GRADE = GradeShader; globalThis.__FOGCHUNK = null;\n';
fs.writeFileSync('/tmp/sakura_sd.mjs', src);
await import('/tmp/sakura_sd.mjs');
for (let i = 0; i < 400 && !globalThis.__sakura; i++) await new Promise(r => setTimeout(r, 25));
// chunk stubs
const FOG_FRAG = THREE.ShaderChunk.fog_fragment;
const C = {
  common: '#define PI 3.141592653589793\n#define saturate( a ) clamp( a, 0.0, 1.0 )\nstruct ReflectedLight { vec3 directDiffuse; vec3 directSpecular; vec3 indirectDiffuse; vec3 indirectSpecular; };\nfloat pow2( const in float x ) { return x*x; }',
  uv_pars_vertex: '#ifdef USE_MAP\nvarying vec2 vMapUv;\n#endif', uv_pars_fragment: '#ifdef USE_MAP\nvarying vec2 vMapUv;\n#endif',
  color_pars_vertex: '#ifdef USE_COLOR\nvarying vec3 vColor;\n#endif', color_pars_fragment: '#ifdef USE_COLOR\nvarying vec3 vColor;\n#endif',
  fog_pars_vertex: '#ifdef USE_FOG\nvarying float vFogDepth;\n#endif', fog_pars_fragment: '#ifdef USE_FOG\nuniform vec3 fogColor;\nvarying float vFogDepth;\nuniform float fogDensity;\nuniform float fogNear;\nuniform float fogFar;\n#endif',
  normal_pars_vertex: 'varying vec3 vNormal;', normal_pars_fragment: 'varying vec3 vNormal;',
  map_pars_fragment: '#ifdef USE_MAP\nuniform sampler2D map;\n#endif', alphatest_pars_fragment: '#ifdef USE_ALPHATEST\nuniform float alphaTest;\n#endif',
  uv_vertex: '#ifdef USE_MAP\nvMapUv = uv;\n#endif', color_vertex: '#ifdef USE_COLOR\nvColor = color;\n#endif',
  beginnormal_vertex: 'vec3 objectNormal = vec3( normal );', defaultnormal_vertex: 'vec3 transformedNormal = normalMatrix * objectNormal;', normal_vertex: 'vNormal = normalize( transformedNormal );',
  begin_vertex: 'vec3 transformed = vec3( position );',
  project_vertex: 'vec4 mvPosition = vec4( transformed, 1.0 );\nmvPosition = modelViewMatrix * mvPosition;\ngl_Position = projectionMatrix * mvPosition;',
  fog_vertex: '#ifdef USE_FOG\nvFogDepth = - mvPosition.z;\n#endif',
  map_fragment: '#ifdef USE_MAP\nvec4 sampledDiffuseColor = texture2D( map, vMapUv );\ndiffuseColor *= sampledDiffuseColor;\n#endif',
  color_fragment: '#ifdef USE_COLOR\ndiffuseColor.rgb *= vColor;\n#endif',
  alphatest_fragment: '#ifdef USE_ALPHATEST\nif ( diffuseColor.a < alphaTest ) discard;\n#endif',
  roughnessmap_fragment: 'float roughnessFactor = roughness;', metalnessmap_fragment: 'float metalnessFactor = metalness;',
  normal_fragment_begin: 'float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;\nvec3 normal = normalize( vNormal );\nnormal *= faceDirection;\nvec3 nonPerturbedNormal = normal;',
  emissivemap_fragment: '', lights_fragment_begin: 'vec3 geometryNormal = normal;\nreflectedLight.directDiffuse += diffuseColor.rgb * max(dot(geometryNormal, vec3(0.0,1.0,0.0)), 0.0);',
  lights_fragment_end: '', fog_fragment: FOG_FRAG,
};
const expand = s => s.replace(/#include <(\w+)>/g, (m, n) => C[n] !== undefined ? C[n] : '');
const STD_VS = `#define STANDARD
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`;
const STD_FS = `#define STANDARD
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float roughness;
uniform float metalness;
uniform float opacity;
varying vec3 vViewPosition;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_physical_pars_fragment>
#include <roughnessmap_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <roughnessmap_fragment>
	#include <metalnessmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_physical_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance + vec3(roughnessFactor + metalnessFactor) * 0.0;
	gl_FragColor = vec4( outgoingLight, diffuseColor.a );
	#include <fog_fragment>
}`;
const DEPTH_VS = `#include <common>
#include <uv_pars_vertex>
varying vec2 vHighPrecisionZW;
void main() {
	#include <uv_vertex>
	#include <begin_vertex>
	#include <project_vertex>
	vHighPrecisionZW = gl_Position.zw;
}`;
const out = [];
for (const p of REC.sm) {
  const defs = (p.fog ? '#define USE_FOG\n#define FOG_EXP2\n' : '');
  out.push({ name: 'SM:' + (p.vertexShader || '').slice(0, 40).replace(/\s+/g, ' '), vs: defs + expand(p.vertexShader), fs: defs + expand(p.fragmentShader), attrs: ['aSeed'] });
}
const g = globalThis.__GRADE; out.push({ name: 'GradeShader', vs: expand(g.vertexShader), fs: expand(g.fragmentShader) });
for (const r of REC.obc) {
  const sh = { vertexShader: r.kind === 'MeshDepthMaterial' ? DEPTH_VS : STD_VS, fragmentShader: STD_FS, uniforms: {} };
  try { r.fn(sh); } catch (e) { out.push({ name: 'OBC-ERR ' + r.kind, err: String(e) }); continue; }
  const P = r.params, defs = (P.map ? '#define USE_MAP\n' : '') + (P.vertexColors ? '#define USE_COLOR\n' : '') + (P.alphaTest ? '#define USE_ALPHATEST\n' : '') + '#define USE_FOG\n#define FOG_EXP2\n';
  const k = typeof r.key() === 'function' ? r.key()() : '?';
  out.push({ name: 'OBC:' + r.kind + ':' + k, vs: defs + expand(sh.vertexShader), fs: defs + expand(r.kind === 'MeshDepthMaterial' ? 'void main(){ gl_FragColor = vec4(1.0); }' : sh.fragmentShader), uniforms: Object.keys(sh.uniforms), color: !!P.vertexColors });
}
fs.writeFileSync('/tmp/shaders.json', JSON.stringify(out));
console.log('captured', out.length, 'shaders:', out.map(o => o.name).join(' | '));
