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
