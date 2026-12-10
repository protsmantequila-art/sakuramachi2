// Builds the cast, draws the face atlas, renders previews/portraits with the same toon shading the app uses,
// and exports the meshes for the native renderer.
import * as THREE from '/three@0.170.0/build/three.module.js';
import { buildChar } from './body.js';
import { drawFaces } from './faces.js';
import { ARCH, STORY_IDS } from './cast.js';

const FIXED = [0xe8e6e2, 0x231a1c, 0xc0262c, 0xd8aa3c, 0x232846, 0x6b4a32, 0x9a9a9e, 0xf3a8c0, 0x2a2d44];   // slots 6..14
const lin = hex => new THREE.Color(hex);   // (colour management already converts sRGB hex to linear)

const faceCanvas = drawFaces(document.createElement('canvas'));
const faceTex = new THREE.CanvasTexture(faceCanvas);
faceTex.flipY = false; faceTex.colorSpace = THREE.SRGBColorSpace; faceTex.anisotropy = 8;
faceTex.generateMipmaps = true; faceTex.minFilter = THREE.LinearMipmapLinearFilter;

const VS = `
attribute vec2 aSP; attribute float aF; attribute float aO;
uniform float uOutline;
varying vec3 vN; varying vec3 vW; varying vec2 vUV; varying float vSlot; varying float vFace; varying vec3 vLN; varying float vO;
void main() {
  vec3 p = position;
  if (uOutline > 0.0 && aF > 1.5) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
  if (uOutline > 0.0) {
    vec4 wc = modelMatrix * vec4(0.0, 1.2, 0.0, 1.0);
    float d = length(cameraPosition - wc.xyz);
    p += normal * uOutline * clamp(d * 0.55, 0.6, 6.0);
  }
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vLN = normal; vUV = uv; vSlot = aSP.x; vFace = aF; vO = aO;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = `
uniform vec3 uCol[15]; uniform sampler2D uFace; uniform vec4 uSel; uniform float uOutline; uniform vec3 uL; uniform vec3 uKey; uniform vec3 uAmb;
varying vec3 vN; varying vec3 vW; varying vec2 vUV; varying float vSlot; varying float vFace; varying vec3 vLN; varying float vO;
vec4 cellTex(float col, float row, vec2 uv) { return texture2D(uFace, vec2((col + uv.x) / 8.0, (row + uv.y) / 4.0)); }
void main() {
  int si = int(floor(vSlot + 0.5));
  vec3 alb = uCol[0];
  for (int i = 0; i < 15; i++) if (i == si) alb = uCol[i];
  if (uOutline > 0.0) { gl_FragColor = vec4(mix(vec3(0.012, 0.007, 0.009), alb * 0.07, 0.45), 1.0); 
  #include <colorspace_fragment>
  return; }
  float fw = 0.0;
  if (vFace > 0.5 && vFace < 1.5 && vUV.x > 0.0 && vUV.x < 1.0 && vUV.y > 0.0 && vUV.y < 1.0) {
    fw = smoothstep(0.25, 0.55, vLN.z);
    vec4 ex = cellTex(uSel.z, 3.0, vUV); alb = mix(alb, ex.rgb, ex.a * fw);
    vec4 mo = cellTex(uSel.y, 2.0, vUV); alb = mix(alb, mo.rgb, mo.a * fw);
    vec4 ey = cellTex(uSel.x, uSel.w, vUV); alb = mix(alb, ey.rgb, ey.a * fw);
  }
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW), L = normalize(uL);
  float nl = dot(N, L);
  float lit = smoothstep(0.0, 0.08, nl);
  float faceLit = 0.62 + 0.38 * smoothstep(-0.45, 0.55, nl);
  lit = mix(lit, faceLit, vFace > 0.5 && vFace < 1.5 ? 1.0 : 0.0);
  vec3 shade = alb * vec3(0.62, 0.58, 0.72);
  vec3 c = mix(shade * uAmb, alb * uKey, lit) * mix(0.62, 1.0, vO);
  if (si == 1) { float b = dot(N, normalize(V + vec3(0.0, 1.4, 0.0))); c += uKey * alb * 0.55 * smoothstep(0.8, 0.86, b) * (1.0 - smoothstep(0.9, 0.97, b)); }
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * smoothstep(-0.3, 0.3, nl + 0.2);
  c += uKey * rim * 0.22;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

function geometryOf(g) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.N, 3));
  geo.setAttribute('aSP', new THREE.Float32BufferAttribute(g.S, 2));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.U, 2));
  geo.setAttribute('aF', new THREE.Float32BufferAttribute(g.F, 1));
  geo.setAttribute('aO', new THREE.Float32BufferAttribute(g.O, 1));
  geo.setIndex(g.I);
  geo.computeBoundingSphere();
  return geo;
}
function material(a, outline, light) {
  const cols = [...a.cols, ...FIXED].map(lin);
  return new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS, side: outline ? THREE.BackSide : THREE.FrontSide,
    uniforms: {
      uCol: { value: cols }, uFace: { value: faceTex }, uSel: { value: new THREE.Vector4(a.face[0], a.face[1], a.face[2], 0) },
      uOutline: { value: outline ? 0.0045 : 0 }, uL: { value: light.dir }, uKey: { value: light.key }, uAmb: { value: light.amb },
    },
  });
}
const built = {};
for (const a of ARCH) built[a.id] = buildChar(a);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const light = { dir: new THREE.Vector3(-0.5, 0.75, 0.6).normalize(), key: new THREE.Vector3(1.05, 1.0, 0.95), amb: new THREE.Vector3(1.0, 1.0, 1.05) };

function figure(a) {
  const geo = geometryOf(built[a.id].g);
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(geo, material(a, false, light)));
  grp.add(new THREE.Mesh(geo, material(a, true, light)));
  return grp;
}
function shoot(w, h, setup, bg = 0xd8d4cc, alpha = false) {
  renderer.setSize(w, h, false);
  renderer.setClearColor(bg, alpha ? 0 : 1);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, w / h, 0.05, 100);
  setup(scene, cam);
  renderer.render(scene, cam);
  return renderer.domElement.toDataURL('image/png');
}
window.__lineup = (ids, yaw = 0) => shoot(1800, 700, (scene, cam) => {
  const list = (ids || ARCH.map(a => a.id)).map(id => ARCH.find(a => a.id === id));
  list.forEach((a, i) => { const f = figure(a); f.position.x = (i - (list.length - 1) / 2) * 0.62; f.rotation.y = yaw; scene.add(f); });
  const W = list.length * 0.62;
  cam.position.set(0, 1.0, W * 1.1 + 1.2); cam.lookAt(0, 0.85, 0); cam.fov = 30; cam.updateProjectionMatrix();
});
window.__heads = (ids, yaw = 0.35) => shoot(1800, 600, (scene, cam) => {
  const list = (ids || ARCH.map(a => a.id)).map(id => ARCH.find(a => a.id === id));
  list.forEach((a, i) => { const f = figure(a); const c = built[a.id].s.headC; f.position.set((i - (list.length - 1) / 2) * 0.36, -c[1], 0); f.rotation.y = yaw; scene.add(f); });
  cam.position.set(0, 0.0, list.length * 0.36 / 1.6 + 0.35); cam.lookAt(0, -0.02, 0); cam.updateProjectionMatrix();
});
window.__portrait = id => shoot(512, 512, (scene, cam) => {
  const a = ARCH.find(x => x.id === id), f = figure(a), c = built[id].s.headC;
  f.rotation.y = -0.32; scene.add(f);
  cam.fov = 24; cam.position.set(0.1, c[1] + 0.0, 1.12); cam.lookAt(0.0, c[1] - 0.055, 0); cam.updateProjectionMatrix();
}, 0x000000, true);
window.__faces = () => faceCanvas.toDataURL('image/png');
window.__stats = () => ARCH.map(a => ({ id: a.id, verts: built[a.id].g.count, tris: built[a.id].g.I.length / 3 }));
window.__ready = true;

// ---------------------------------------------------------------- export for the app
function b64(buf) {
  const u8 = new Uint8Array(buf.buffer || buf);
  let s = ''; const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}
window.__export = () => {
  const parts = [], arch = [];
  let off = 0;
  const put = (arr, Type) => { const a = new Type(arr); const at = [off, a.byteLength]; parts.push(a); off += a.byteLength; while (off % 16) { parts.push(new Uint8Array(1)); off += 1; } return at; };
  for (const a of ARCH) {
    const { g, s } = built[a.id];
    let top = 0; for (let i = 1; i < g.P.length; i += 3) top = Math.max(top, g.P[i]);
    arch.push({
      id: a.id, kind: a.kind, face: a.face, cols: a.cols, height: +top.toFixed(3), head: s.headC.map(v => +v.toFixed(4)),
      vc: g.count, ic: g.I.length,
      pos: put(g.P, Float32Array), nrm: put(g.N, Float32Array), sp: put(g.S, Float32Array), pv: put(g.V, Float32Array), uv: put(g.U, Float32Array),
      f: put(g.F.flatMap((f, i) => [f, g.O[i]]), Float32Array), idx: put(g.I, Uint32Array),
    });
  }
  const bin = new Uint8Array(off); let o = 0;
  for (const p of parts) { const u = new Uint8Array(p.buffer, p.byteOffset, p.byteLength); bin.set(u, o); o += u.byteLength; }
  const json = { version: 1, arch, fixed: FIXED, story: STORY_IDS };
  const files = {
    'chars.json': btoa(unescape(encodeURIComponent(JSON.stringify(json)))),
    'chars.bin': b64(bin),
    'faces.png': faceCanvas.toDataURL('image/png').split(',')[1],
  };
  for (const id of STORY_IDS) files[`portraits/${id}.png`] = window.__portrait(id).split(',')[1];
  return { files };
};

// a face seen from the player's eyes at conversation distance (72° field of view, 1.62 m eye height)
window.__closeup = (id, dist = 1.6, yaw = 0, fov = 40) => shoot(900, 900, (scene, cam) => {
  const a = ARCH.find(x => x.id === id), f = figure(a), c = built[id].s.headC;
  f.rotation.y = yaw; scene.add(f);
  cam.fov = fov; cam.position.set(0, 1.62, dist); cam.lookAt(0, c[1] - 0.05, 0); cam.updateProjectionMatrix();
});
