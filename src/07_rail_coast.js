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
