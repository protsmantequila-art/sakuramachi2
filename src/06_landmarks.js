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
