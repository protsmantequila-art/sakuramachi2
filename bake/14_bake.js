
// ============================================================ bake: serialise the generated town for the native app
// Only present in the bake build (dist/bake.html). Driven by tools/bake.py through window.__save(path, base64, append).
const BAKE = { bin: [], off: 0, json: null, tex: new Map(), texList: [] };
function bakeBuf(typed) {
  // append a typed array to world.bin (16-byte aligned); returns [offset, byteLength]
  const pad = (16 - (BAKE.off % 16)) % 16;
  if (pad) { BAKE.bin.push(new Uint8Array(pad)); BAKE.off += pad; }
  const u8 = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength).slice();
  BAKE.bin.push(u8); const o = BAKE.off; BAKE.off += u8.byteLength;
  return [o, u8.byteLength];
}
function b64(u8) { let s = ''; const CH = 0x8000; for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }
async function bakeSave(path, u8) {
  const CH = 6 * 1024 * 1024;
  for (let i = 0; i < Math.max(1, u8.length); i += CH) await window.__save(path, b64(u8.subarray(i, i + CH)), i > 0);
}
function texImageCanvas(t) {
  const im = t.image; if (!im) return null;
  let c;
  if (im instanceof HTMLCanvasElement || (typeof OffscreenCanvas !== 'undefined' && im instanceof OffscreenCanvas)) {
    c = mkCanvas(im.width, im.height); const g = c.getContext('2d');
    if (t.flipY) { g.translate(0, im.height); g.scale(1, -1); }   // store bottom-up so that Metal t == WebGL v
    g.drawImage(im, 0, 0);
  } else if (im.data) {
    c = mkCanvas(im.width, im.height); const g = c.getContext('2d'), id = g.createImageData(im.width, im.height);
    const d = im.data; if (d instanceof Uint8Array || d instanceof Uint8ClampedArray) id.data.set(d.subarray(0, id.data.length)); else return null;
    g.putImageData(id, 0, 0);
  } else if (im instanceof HTMLImageElement || im instanceof ImageBitmap) { c = mkCanvas(im.width, im.height); c.getContext('2d').drawImage(im, 0, 0); }
  return c;
}
function bakeTex(t, hint) {
  if (!t || !t.isTexture) return null;
  if (BAKE.tex.has(t)) return BAKE.tex.get(t);
  const name = (hint || t.name || 'tex' + BAKE.texList.length).replace(/[^\w-]/g, '_') + '_' + BAKE.texList.length;
  const e = { name, file: 'tex/' + name + '.png', w: t.image?.width || 0, h: t.image?.height || 0, srgb: t.colorSpace === THREE.SRGBColorSpace, repeat: t.wrapS === THREE.RepeatWrapping, mip: t.generateMipmaps !== false && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter, nearest: t.magFilter === THREE.NearestFilter, tex: t };
  BAKE.tex.set(t, name); BAKE.texList.push(e); return name;
}
function bakeMat(m) {
  if (!m) return null;
  const o = { name: m.name || '', type: m.type, color: m.color ? m.color.toArray() : null, roughness: m.roughness, metalness: m.metalness, emissive: m.emissive ? m.emissive.toArray() : null, emissiveIntensity: m.emissiveIntensity,
    vertexColors: !!m.vertexColors, alphaTest: m.alphaTest || 0, transparent: !!m.transparent, opacity: m.opacity, side: m.side, depthWrite: m.depthWrite, polygonOffset: !!m.polygonOffset,
    blending: m.blending, cast: m.userData?.flags?.cast !== false, key: m.customProgramCacheKey && m.customProgramCacheKey.toString().length < 200 ? m.customProgramCacheKey() : '' };
  for (const k of ['map', 'normalMap', 'emissiveMap', 'roughnessMap', 'alphaMap']) if (m[k]) o[k] = bakeTex(m[k], (m.name || 'm') + '_' + k);
  if (m.normalScale) o.normalScale = m.normalScale.toArray();
  return o;
}
function bakeGeo(g) {
  const out = { vc: g.attributes.position.count, attrs: {} };
  for (const k in g.attributes) {
    const a = g.attributes[k]; if (a.isInterleavedBufferAttribute) continue;
    const arr = a.array instanceof Float32Array ? a.array : new Float32Array(a.array);
    out.attrs[k] = { size: a.itemSize, at: bakeBuf(arr), inst: !!a.isInstancedBufferAttribute };
  }
  if (g.index) { const ia = g.index.array; out.index = { at: bakeBuf(ia instanceof Uint32Array ? ia : new Uint32Array(ia)), n: g.index.count }; }
  g.computeBoundingBox(); out.bmin = g.boundingBox.min.toArray(); out.bmax = g.boundingBox.max.toArray();
  return out;
}
async function bake() {
  if (typeof buildInteriors === 'function' && !INTERIORS.length) buildInteriors();
  scene.updateMatrixWorld(true);
  const skip = new Set(), J = { version: 1, meshes: [], materials: {}, textures: [], special: {} };
  const skipTree = o => o && o.traverse(c => skip.add(c));
  for (const k in PVARS) skipTree(PVARS[k].mesh);
  for (const c of CARS) skipTree(c.grp);
  for (const m of [BIKES.mesh, FLYERS.mesh, KOI.mesh, NOBORI.mesh, SKY.mesh, SEA.mesh, PETALS.mesh, GRASS.mesh, TRAIN.g, LIGHTHOUSE.beam]) skipTree(m);
  for (const c of CATS) skipTree(c.grp);
  for (const a of XING.arms) skipTree(a);
  // classify the special shader meshes
  scene.traverse(o => {
    if (!o.isMesh || skip.has(o)) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (m.isShaderMaterial || m.isRawShaderMaterial) { const id = m.uniforms?.uH ? 'fuji' : m.uniforms?.uBody ? 'river' : m.uniforms?.uC && m.uniforms?.uNoise && m.transparent ? 'fall' + J.meshes.length + '_' + Math.round(o.position.z) : 'shader' + J.meshes.length; J.special[id] = { geo: bakeGeo(o.geometry), matrix: o.matrixWorld.toArray(), uniforms: Object.keys(m.uniforms || {}) }; skip.add(o); }
  });
  // every remaining static mesh (unnamed materials get a unique key each; a few get meaningful names first)
  if (XING.lampA) { XING.lampA.name = XING.lampA.name || 'xingA'; XING.lampB.name = XING.lampB.name || 'xingB'; }
  if (TRAIN.matA) { TRAIN.matA.name = TRAIN.matA.name || 'trainA'; TRAIN.matB.name = TRAIN.matB.name || 'trainB'; }
  const matKey = new Map(); let unnamed = 0;
  const keyOf = m => {
    if (matKey.has(m)) return matKey.get(m);
    const own = m.customProgramCacheKey && m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? m.customProgramCacheKey() : '';
    let k = m.name || (own && own.length < 40 ? own : '') || ((m.isLineBasicMaterial ? 'line' : 'u') + (unnamed++));
    while ([...matKey.values()].includes(k) && !m.name && !own) k = 'u' + (unnamed++);
    matKey.set(m, k); return k;
  };
  scene.traverse(o => {
    if (skip.has(o) || !(o.isMesh || o.isLineSegments)) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    const mk = keyOf(m);
    if (!J.materials[mk]) J.materials[mk] = bakeMat(m);
    const e = { name: o.name || '', mat: mk, lines: !!o.isLineSegments, castShadow: !!o.castShadow, matrix: o.matrixWorld.toArray(), geo: bakeGeo(o.geometry), renderOrder: o.renderOrder };
    if (o.isInstancedMesh) { e.inst = { n: o.count, at: bakeBuf(o.instanceMatrix.array.slice(0, o.count * 16)) }; if (o.instanceColor) e.inst.color = bakeBuf(o.instanceColor.array.slice(0, o.count * 3)); }
    J.meshes.push(e);
  });
  // textures of the base set (ground splat inputs etc.), whether or not a material above referenced them
  J.tmap = {}; for (const k in T) if (T[k] && T[k].isTexture) J.tmap[k] = bakeTex(T[k], k);
  if (typeof zoneTex !== 'undefined') J.special.zoneTex = bakeTex(zoneTex, 'zone');
  if (typeof detailTex !== 'undefined') J.special.detailTex = bakeTex(detailTex, 'detail');
  if (heightTex && heightTex.image && heightTex.image.data) { const im = heightTex.image; J.special.heightTexRaw = { w: im.width, h: im.height, type: heightTex.type === THREE.HalfFloatType ? 'r16f' : 'r32f', at: bakeBuf(im.data) }; }
  // dynamic models: people (per kind), cars (per type, white paint), bike, bird, koi, train, crossing arm, cat
  J.people = {}; for (const k of Object.keys(WEAR)) J.people[k] = bakeGeo(personGeo(k));
  J.cars = {};
  for (const ty of ['kei', 'hatch', 'taxi', 'truck', 'bus']) { const M = carModel(ty, 0xff00ff); /* magenta marks the body paint, tinted per car in the app */ J.cars[ty] = { L: M.L, W: M.W, wr: M.wr, wb: M.wb, body: bakeGeo(M.body.build()), glass: bakeGeo(M.glass.build()), head: bakeGeo(M.head.build()), tail: bakeGeo(M.tail.build()), axF: bakeGeo(M.axF.build()), axR: bakeGeo(M.axR.build()) }; }
  J.bike = bakeGeo(bikeGeo()); J.bird = bakeGeo(birdGeo()); J.koi = bakeGeo(koiGeo(2));
  if (TRAIN.g) { J.train = { parts: [] }; TRAIN.g.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(TRAIN.g.matrixWorld).invert(); TRAIN.g.traverse(o => { if (!o.isMesh) return; const m = o.material; const mk = (m.name || 'train' + J.train.parts.length); if (!J.materials[mk]) J.materials[mk] = bakeMat(m); J.train.parts.push({ mat: mk, matrix: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld).toArray(), geo: bakeGeo(o.geometry) }); }); }
  J.xingArms = XING.arms.map(a => { a.updateMatrixWorld(true); const parts = []; a.traverse(o => { if (!o.isMesh) return; const m = o.material, mk = m.name || 'xarm'; if (!J.materials[mk]) J.materials[mk] = bakeMat(m); parts.push({ mat: mk, matrix: new THREE.Matrix4().copy(a.matrixWorld).invert().multiply(o.matrixWorld).toArray(), geo: bakeGeo(o.geometry) }); }); return { matrix: a.matrixWorld.toArray(), parts }; });
  J.cats = CATS.map(c => ({ x: c.x, y: c.y, z: c.z, rot: c.rot, kind: c.kind, parts: [c.grp.children[0], c.head, c.tail].map(o => ({ pos: o.position.toArray(), geo: bakeGeo(o.geometry) })) }));
  // collision: boxes/circles, surfaces sampled on a grid, terrain heights (2 cm steps, 1 m grid)
  J.coll = COLL.map(c => c.t ? [1, c.x, c.z, c.r, c.y0, c.y1] : [0, c.x0, c.x1, c.z0, c.z1, c.y0, c.y1]);
  J.surf = SURF.map(s => { const st = 0.25, nx = Math.max(2, Math.ceil((s.x1 - s.x0) / st) + 1), nz = Math.max(2, Math.ceil((s.z1 - s.z0) / st) + 1), h = new Float32Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = s.f(lerp(s.x0, s.x1, i / (nx - 1)), lerp(s.z0, s.z1, j / (nz - 1))); return { x0: s.x0, x1: s.x1, z0: s.z0, z1: s.z1, nx, nz, at: bakeBuf(h) }; });
  { const x0 = -720, z0 = -620, nx = 1441, nz = 941, h = new Uint16Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = clamp(Math.round((H(x0 + i, z0 + j) + 100) * 50), 0, 65535); J.terrain = { x0, z0, nx, nz, step: 1, scale: 0.02, offset: -100, at: bakeBuf(h) }; }
  // gameplay data
  const kindOf = l => /饮料/.test(l) ? 'vend' : /参拜/.test(l) ? 'pray' : /签/.test(l) ? 'omikuji' : /绘马/.test(l) ? 'ema' : /净手/.test(l) ? 'chozuya' : /猫/.test(l) ? 'cat' : /坐/.test(l) ? 'bench' : /五重塔/.test(l) ? 'pagoda' : 'info';
  J.inter = INTER.map(i => ({ x: i.x, y: i.y ?? null, z: i.z, r: i.r, label: i.label, kind: kindOf(i.label) }));
  J.stamps = STAMPS; J.benches = BENCHES; J.lights = LIGHTS.map(L => ({ x: L.x, y: L.y, z: L.z, c: L.c.toArray(), I: L.I, r: L.r, xing: !!L.xing, indoor: !!L.indoor }));
  J.interiors = INTERIORS.map(R => ({ id: R.id, name: R.name, x: R.X, z: R.Z, y: 300, w: R.W, d: R.D, spawn: R.spawn, inter: R.inter, npcs: R.npcs }));
  J.doors = DOORS; J.shopdoors = SHOPDOORS; J.konbini = { x: 46.5, z: 71.7, nx: 0, nz: 1 }; J.lanterns = LANTERN_SPOTS;
  J.routes = {}; for (const k in ROUTES) { const R = ROUTES[k]; J.routes[k] = { pts: R.pts, hw: R.hw, loop: R.loop, step: R.step, yOff: R.yOff, ys: bakeBuf(new Float32Array(R.ys)), stops: R.stops || null, vmax: R.vmax || null, len: R.len }; }
  J.people_spawn = PEOPLE.map(p => ({ kind: p.kind, route: p.route ? p.route.key : null, s: p.s, dir: p.dir, speed: p.speed, off: p.off, hours: p.hours, cols: p.cols, x: p.x, y: p.y, z: p.z, yaw: p.yaw, mode: p.mode, sit: p.sit || 0, clerk: !!p.clerk, waiting: !!p.waiting, bike: !!p.bike, jog: !!p.jog, pause: p.pauseP || 0, scale: p.scale, lines: p.lines, cheer: p.cheer !== undefined, buddy: p.buddy ? PEOPLE.indexOf(p.buddy) : -1 }));
  J.koi = { geo: J.koi, list: KOI.list }; J.nobori_n = NOBORI.mesh ? NOBORI.mesh.count : 0;
  if (NOBORI.mesh) { const m = NOBORI.mesh; J.nobori = { geo: bakeGeo(m.geometry), n: m.count, inst: bakeBuf(m.instanceMatrix.array.slice(0, m.count * 16)), tex: bakeTex(m.material.map, 'nobori'), kinds: 8 }; }
  J.sparrowSpots = SPARROWS.spots;
  J.lighthouse = typeof LIGHTHOUSE !== 'undefined' && LIGHTHOUSE.beam ? { pos: LIGHTHOUSE.pos.toArray(), geo: bakeGeo(LIGHTHOUSE.beam.children[0].geometry) } : null;
  J.const = { TOWN_Y, WATER_Y, BED_Y, RIVER_X, RIVER_IN, RIVER_OUT, RIVER_Z0, RIVER_Z1, RAIL_Z, RAIL_TOP: typeof RAIL_TOP !== 'undefined' ? RAIL_TOP : null, FUJI, DIAMOND, VIEW_EYE, FUJI_AZ, TRAIN: { len: TRAIN.len, stopX: TRAIN.stopX }, KEYS };
  J.textures = BAKE.texList.map(({ tex, ...e }) => e);
  // write textures
  for (const e of BAKE.texList) {
    const c = texImageCanvas(e.tex); if (!c) { e.missing = true; continue; }
    const url = c.toDataURL('image/png'); await window.__save('assets/' + e.file, url.split(',')[1], false);
  }
  J.textures = BAKE.texList.map(({ tex, ...e }) => e);
  // world.bin
  const total = BAKE.off, out = new Uint8Array(total); let o = 0; for (const u of BAKE.bin) { out.set(u, o); o += u.length; }
  await bakeSave('assets/world.bin', out);
  const js = new TextEncoder().encode(JSON.stringify(J));
  await bakeSave('assets/world.json', js);
  return { meshes: J.meshes.length, materials: Object.keys(J.materials).length, textures: J.textures.length, bin: total, json: js.length };
}
window.__bake = bake;
window.__int = { build: () => buildInteriors(), list: () => INTERIORS, LIGHTS, POOL, pool: () => { poolTick = 5; updateLightPool(); } };
