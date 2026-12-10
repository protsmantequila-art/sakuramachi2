// ============================================================ interiors (bake only)
// Rooms you can walk into: grandpa's soba shop, his house, a sweets café and the konbini. They are built far
// away from the town, 300 m up (above any terrain), and the app fades between a door outside and the room.
// Uses its own random numbers so the town's sequence is untouched.
const INTERIORS = [];
function buildInteriors() {
  let seed = 917;
  const rr = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rp = a => a[Math.floor(rr() * a.length) % a.length];
  const tex = (w, h, draw, rep = true) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    return t;
  };
  // ---- materials of the rooms
  const tatami = tex(256, 512, (g, w, h) => {
    g.fillStyle = '#b9b36a'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(${90 + (y * 7) % 30},${95 + (y * 13) % 25},40,${0.12 + ((y * 17) % 10) / 80})`; g.fillRect(0, y, w, 1.4); }
    g.fillStyle = 'rgba(255,250,200,0.08)'; for (let i = 0; i < 400; i++) g.fillRect((i * 97) % w, (i * 61) % h, 2, 1);
  });
  const shoji = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#f4efe1'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(200,190,160,0.12)'; for (let i = 0; i < 300; i++) g.fillRect((i * 53) % w, (i * 31) % h, 3, 1);
    g.fillStyle = '#7a5a3a';
    for (let i = 0; i <= 4; i++) g.fillRect(i * w / 4 - 3, 0, 6, h);
    for (let j = 0; j <= 6; j++) g.fillRect(0, j * h / 6 - 3, w, 6);
  });
  const fusuma = tex(256, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#efe4c8'); gr.addColorStop(1, '#e2d2ae'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(160,130,80,0.35)'; g.lineWidth = 3;
    for (let k = 0; k < 6; k++) { g.beginPath(); const y = 120 + k * 60; g.moveTo(0, y); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x / 30 + k) * 10); g.stroke(); }
    g.fillStyle = '#5a3d26'; g.beginPath(); g.arc(w * 0.86, h * 0.5, 9, 0, Math.PI * 2); g.fill();
  }, false);
  const scroll = tex(128, 384, (g, w, h) => {
    g.fillStyle = '#6a5a3a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2ead8'; g.fillRect(12, 30, w - 24, h - 70);
    g.fillStyle = '#1a1412'; g.font = 'bold 74px "Noto Serif CJK JP", serif'; g.textAlign = 'center'; g.fillText('春', w / 2, 140); g.fillText('爛', w / 2, 225); g.fillText('漫', w / 2, 310);
    g.fillStyle = '#b8221c'; g.fillRect(w / 2 + 12, h - 70, 16, 16);
  }, false);
  const menu = tex(512, 256, (g, w, h) => {
    g.fillStyle = '#c9a676'; g.fillRect(0, 0, w, h);
    const items = [['かけそば', '450'], ['もりそば', '450'], ['きつね', '600'], ['たぬき', '550'], ['天ぷら', '800'], ['月見', '550'], ['親子丼', '700']];
    items.forEach(([n, p], i) => {
      const x = w - 20 - i * 70;
      g.fillStyle = '#2a1a10'; g.fillRect(x - 64, 6, 2, h - 12);
      g.font = 'bold 34px "Noto Serif CJK JP", serif'; g.textAlign = 'center';
      [...n].forEach((ch, k) => g.fillText(ch, x - 32, 44 + k * 36));
      g.fillStyle = '#9a1a14'; g.font = 'bold 22px sans-serif'; g.fillText(p, x - 32, h - 14);
    });
  }, false);
  const posters = tex(256, 256, (g, w, h) => {
    const cols = ['#e8423a', '#2a7ad8', '#f2c830', '#3ab86a'];
    for (let i = 0; i < 4; i++) { g.fillStyle = cols[i]; g.fillRect((i % 2) * w / 2, Math.floor(i / 2) * h / 2, w / 2, h / 2); g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.fillText(['新商品', 'おにぎり', 'セール', 'コーヒー'][i], (i % 2) * w / 2 + w / 4, Math.floor(i / 2) * h / 2 + h / 4 + 14); }
  }, false);
  const reg = (name, p) => { if (!MAT[name]) regMat(name, new THREE.MeshStandardMaterial(p)); };
  reg('tatami', { map: tatami, vertexColors: true, roughness: 0.92 });
  reg('shoji', { map: shoji, emissiveMap: shoji, emissive: 0xffffff, emissiveIntensity: 0.55, vertexColors: true, roughness: 0.9 });
  reg('fusuma', { map: fusuma, vertexColors: true, roughness: 0.85 });
  reg('scroll', { map: scroll, roughness: 0.9 });
  reg('menu', { map: menu, roughness: 0.8 });
  reg('posters', { map: posters, roughness: 0.6 });
  reg('glow', { vertexColors: true, emissive: 0xffe2b8, emissiveIntensity: 2.2, roughness: 0.5 });
  reg('glowRed', { vertexColors: true, emissive: 0xff5038, emissiveIntensity: 1.6, roughness: 0.5 });
  reg('glowCool', { vertexColors: true, emissive: 0xeef4ff, emissiveIntensity: 2.6, roughness: 0.4 });
  reg('screen', { color: 0x10161e, emissive: 0x6fa8e8, emissiveIntensity: 0.9, roughness: 0.2 });
  const L = h => lin(h);
  // ---- a room: shell, collision, lights and helpers in room coordinates (x right, z towards the door, y up from the floor)
  const Y = 300;
  function room(slot, o) {
    const X = 5000 + slot * 60, Z = 5000, W = o.W, D = o.D, H = o.H;
    const p = (lx, ly, lz) => [X + lx, Y + ly, Z + lz];
    const box = (mat, lx, ly, lz, w, h, d, col, opt = {}) => G(mat, X, Z).box(X + lx, Y + ly, Z + lz, w, h, d, col, opt);
    const coll = (x0, x1, z0, z1, h = 3) => boxColl(X + x0, X + x1, Z + z0, Z + z1, Y - 1, Y + h);
    const R = { X, Z, W, D, H, p, box, coll, inter: [], npcs: [], id: o.id, name: o.name, doorX: o.doorX ?? 0 };
    R.light = (lx, ly, lz, hex, I, r) => LIGHTS.push({ x: X + lx, y: Y + ly, z: Z + lz, c: new THREE.Color(hex), I, r, indoor: true });
    R.act = (kind, label, lx, lz, r = 1.4, ly = 1) => R.inter.push({ kind, label, x: X + lx, y: Y + ly, z: Z + lz, r });
    R.npc = (role, lx, lz, yaw, extra = {}) => R.npcs.push(Object.assign({ role, x: X + lx, y: Y + (extra.ly || 0), z: Z + lz, yaw }, extra));
    // floor (walkable), ceiling, walls with a door in the south wall
    const fl = o.floor || ['wood', 0x8a6a4a];
    box(fl[0], 0, -0.1, 0, W, 0.1, D, L(fl[1]), { uv: o.floorUV ?? 0.7 });
    surf(X - W / 2, X + W / 2, Z - D / 2, Z + D / 2, o.floorF ? (x, z) => Y + o.floorF(x - X, z - Z) : () => Y);
    box(o.ceil?.[0] || 'wood', 0, H, 0, W, 0.12, D, L(o.ceil?.[1] ?? 0x5a4030), { bottom: true, uv: 0.5 });
    const wm = o.wall || ['plaster', 0xeee3cf], t = 0.14, dw = o.doorW ?? 1.3, dx = R.doorX;
    box(wm[0], 0, 0, -D / 2 - t / 2, W + 2 * t, H, t, L(wm[1]), { uv: 0.6 });
    box(wm[0], -W / 2 - t / 2, 0, 0, t, H, D, L(wm[1]), { uv: 0.6 });
    box(wm[0], W / 2 + t / 2, 0, 0, t, H, D, L(wm[1]), { uv: 0.6 });
    const lw = dx - dw / 2 + W / 2, rw = W / 2 - (dx + dw / 2);
    box(wm[0], -W / 2 + lw / 2, 0, D / 2 + t / 2, lw, H, t, L(wm[1]), { uv: 0.6 });
    box(wm[0], W / 2 - rw / 2, 0, D / 2 + t / 2, rw, H, t, L(wm[1]), { uv: 0.6 });
    box(wm[0], dx, 2.15, D / 2 + t / 2, dw, H - 2.15, t, L(wm[1]), { uv: 0.6 });
    // the door itself (closed behind you; walking up to it takes you outside)
    box('wood', dx, 0, D / 2 + t + 0.02, dw, 2.15, 0.06, L(o.doorCol ?? 0x5a3d26));
    if (o.doorGlass) for (const sx of [-1, 1]) box('paint', dx + sx * dw / 4, 0.3, D / 2 + t - 0.005, dw / 2 - 0.16, 1.6, 0.02, L(o.doorGlass));
    coll(-W / 2 - 1, W / 2 + 1, -D / 2 - 1, -D / 2); coll(-W / 2 - 1, -W / 2, -D / 2, D / 2 + 1); coll(W / 2, W / 2 + 1, -D / 2, D / 2 + 1);
    coll(-W / 2, dx - dw / 2, D / 2, D / 2 + 1); coll(dx + dw / 2, W / 2, D / 2, D / 2 + 1); coll(dx - dw / 2, dx + dw / 2, D / 2 + 0.1, D / 2 + 1);
    // skirting and posts
    if (o.skirt !== false) for (const [x, z, w, d] of [[0, -D / 2 + 0.02, W, 0.04], [-W / 2 + 0.02, 0, 0.04, D], [W / 2 - 0.02, 0, 0.04, D]]) box('wood', x, 0, z, w, 0.12, d, L(0x4a3426));
    if (o.posts !== false) for (const [x, z] of [[-W / 2 + 0.08, -D / 2 + 0.08], [W / 2 - 0.08, -D / 2 + 0.08], [-W / 2 + 0.08, D / 2 - 0.08], [W / 2 - 0.08, D / 2 - 0.08], [0, -D / 2 + 0.08]]) box('wood', x, 0, z, 0.16, H, 0.16, L(0x4a3426));
    R.act('exit', '出门', dx, D / 2 - 0.5, 1.2, 1.2);
    R.spawn = [X + dx, Y + (o.floorF ? o.floorF(dx, D / 2 - (o.spawnIn ?? 1.7)) : 0), Z + D / 2 - (o.spawnIn ?? 1.7), 0];
    INTERIORS.push(R);
    return R;
  }
  const shojiPanel = (R, lx, lz, w, h, y0, face) => {   // face: 'w' west wall, 'e' east wall, 'n' north wall
    const g = G('shoji', R.X, R.Z), x = R.X + lx, z = R.Z + lz, y = Y + y0;
    if (face === 'n') g.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], [0, 0, w / 0.9, h / 0.9], L(0xffffff), [0, 0, 1]);
    else if (face === 'w') g.quad([x, y, z + w / 2], [x, y, z - w / 2], [x, y + h, z - w / 2], [x, y + h, z + w / 2], [0, 0, w / 0.9, h / 0.9], L(0xffffff), [1, 0, 0]);
    else g.quad([x, y, z - w / 2], [x, y, z + w / 2], [x, y + h, z + w / 2], [x, y + h, z - w / 2], [0, 0, w / 0.9, h / 0.9], L(0xffffff), [-1, 0, 0]);
  };
  // a lamp shade with a glowing diffuser underneath; the light sits inside the shade so nothing next to it is lit up hot
  const pendant = (R, lx, lz, hex = 0xffd6a0, I = 9, r = 9, shade = 0x8a5a3a) => {
    const y = R.H;
    G('paint', R.X, R.Z).box(R.X + lx, Y + y - 0.55, R.Z + lz, 0.02, 0.55, 0.02, L(0x2a2420));
    G('paint', R.X, R.Z).cyl(R.X + lx, Y + y - 0.75, R.Z + lz, 0.32, 0.12, 0.22, 16, L(shade));
    G('glow', R.X, R.Z).cyl(R.X + lx, Y + y - 0.745, R.Z + lz, 0.315, 0.315, 0.01, 16, L(0xffffff), { bottom: true, top: false });
    R.light(lx, y - 0.68, lz, hex, I, r);
  };
  const chochin = (R, lx, ly, lz, red = true) => {
    G(red ? 'glowRed' : 'glow', R.X, R.Z).sphere(R.X + lx, Y + ly, R.Z + lz, 0.2, 0.28, 0.2, 14, 10, L(red ? 0xff6050 : 0xfff2d8));
    G('paint', R.X, R.Z).cyl(R.X + lx, Y + ly + 0.24, R.Z + lz, 0.12, 0.12, 0.06, 12, L(0x1a1412));
    G('paint', R.X, R.Z).cyl(R.X + lx, Y + ly - 0.3, R.Z + lz, 0.12, 0.12, 0.06, 12, L(0x1a1412), { bottom: true });
    R.light(lx, ly, lz, red ? 0xff8a6a : 0xffd8a8, 3, 5);
  };
  const stool = (R, lx, lz) => {
    G('wood', R.X, R.Z).cyl(R.X + lx, Y + 0.62, R.Z + lz, 0.2, 0.2, 0.08, 16, L(0x8a5a3a), { bottom: true });
    G('paint', R.X, R.Z).cyl(R.X + lx, Y, R.Z + lz, 0.04, 0.04, 0.62, 8, L(0x2a2420));
  };
  const table = (R, lx, lz, w, d, h, col = 0x7a5232) => {
    R.box('wood', lx, h - 0.05, lz, w, 0.05, d, L(col), { bottom: true });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) R.box('wood', lx + sx * (w / 2 - 0.08), 0, lz + sz * (d / 2 - 0.08), 0.06, h - 0.05, 0.06, L(0x4a3020));
    R.coll(lx - w / 2, lx + w / 2, lz - d / 2, lz + d / 2, h);
  };
  const bench = (R, lx, lz, w, d, col = 0x6a4a30, top = null) => {
    R.box('wood', lx, 0.38, lz, w, 0.06, d, L(col), { bottom: true });
    if (top) R.box('paint', lx, 0.44, lz, w, 0.02, d, L(top));
    for (const sx of [-1, 1]) R.box('wood', lx + sx * (w / 2 - 0.1), 0, lz, 0.07, 0.38, d - 0.06, L(0x4a3020));
    R.coll(lx - w / 2, lx + w / 2, lz - d / 2, lz + d / 2, 0.45);
  };

  // =================================================== 1. ひなた屋 — grandpa's soba restaurant
  {
    const R = room(0, { id: 'soba', name: 'ひなた屋', W: 10, D: 8, H: 3.0, floor: ['wood', 0x7a5a3e], wall: ['plaster', 0xeee2cc], ceil: ['wood', 0x4e3828], doorX: 2.1 });
    // wainscot and beams
    for (const [x, z, w, d] of [[0, -3.95, 10, 0.06], [-4.95, 0, 0.06, 8], [4.95, 0, 0.06, 8]]) R.box('wood', x, 0, z, w, 1.0, d, L(0x6b4a32));
    for (let i = -2; i <= 2; i++) R.box('wood', i * 2.2, 2.78, 0, 0.18, 0.22, 8, L(0x3a2818));
    // counter along the north, the kitchen behind it
    R.box('wood', 0.5, 0, -2.1, 6.4, 1.0, 0.55, L(0x5a3d26));
    R.box('wood', 0.5, 1.0, -2.05, 6.6, 0.07, 0.75, L(0xa47a4c));
    R.coll(-2.8, 3.8, -2.45, -1.75, 1.1);
    for (let i = 0; i < 5; i++) stool(R, -2.0 + i * 1.25, -1.35);
    R.box('wood', 0, 0, -3.65, 9.6, 0.9, 0.55, L(0x6b4a32));         // back counter
    R.box('stone', 0, 0.9, -3.65, 9.6, 0.05, 0.6, L(0x9a9a9a));
    for (const [x, c] of [[-3, 0x3a3a3a], [-2.2, 0x6a6a6a], [-1.2, 0x2a2a2a]]) G('metal', R.X, R.Z).cyl(R.X + x, Y + 0.95, R.Z - 3.65, 0.22, 0.22, 0.32, 16, L(c), { bottom: false });
    R.light(-2.2, 1.8, -3.0, 0xffe2c0, 4, 5);
    for (let s = 0; s < 2; s++) R.box('wood', 1.5, 1.5 + s * 0.55, -3.86, 4.6, 0.04, 0.28, L(0x5a3d26));
    for (let i = 0; i < 12; i++) R.box('paint', -0.6 + i * 0.36, 1.54 + (i % 2) * 0.55, -3.84, 0.22, 0.18 + (i % 3) * 0.06, 0.18, L(rp([0xe8e2d0, 0x2a4a7a, 0x9a2a22, 0xd8c8a0, 0x4a6a3a])));
    // kitchen noren in the back doorway
    G('sign', R.X, R.Z).quad(R.p(-4.3, 1.4, -3.95), R.p(-3.1, 1.4, -3.95), R.p(-3.1, 2.3, -3.95), R.p(-4.3, 2.3, -3.95), SIGN.n_soba, WHITE, [0, 0, 1]);
    // tables in the front half
    for (const x of [-3.2, 0.4]) { table(R, x, 1.2, 1.4, 0.8, 0.72); bench(R, x, 0.45, 1.4, 0.4); bench(R, x, 1.95, 1.4, 0.4); }
    table(R, 3.6, 1.6, 0.9, 0.9, 0.72); stool(R, 3.6, 0.85); stool(R, 3.6, 2.35);
    // menu boards and lanterns
    G('menu', R.X, R.Z).quad(R.p(4.93, 1.6, -1.8), R.p(4.93, 1.6, 2.2), R.p(4.93, 2.6, 2.2), R.p(4.93, 2.6, -1.8), [0, 0, 1, 1], WHITE, [-1, 0, 0]);
    R.box('wood', 4.92, 1.55, 0.2, 0.04, 0.05, 4.1, L(0x3a2818));
    chochin(R, -3.6, 2.35, 3.4); chochin(R, 3.6, 2.35, 3.4);
    // shoji on the west wall, a scroll, a maneki-neko
    for (const z of [-1.2, 0.4, 2.0]) shojiPanel(R, -4.93, z, 1.4, 1.5, 1.0, 'w');
    G('scroll', R.X, R.Z).quad(R.p(-1.3, 1.35, -3.93), R.p(-0.7, 1.35, -3.93), R.p(-0.7, 2.6, -3.93), R.p(-1.3, 2.6, -3.93), [0, 0, 1, 1], WHITE, [0, 0, 1]);
    G('paint', R.X, R.Z).sphere(R.X + 3.4, Y + 1.25, R.Z - 2.05, 0.12, 0.14, 0.11, 12, 8, L(0xf4f2ee));
    G('paint', R.X, R.Z).sphere(R.X + 3.4, Y + 1.42, R.Z - 2.05, 0.1, 0.09, 0.09, 12, 8, L(0xf4f2ee));
    // the card case by the register
    R.box('wood', 2.95, 1.07, -2.05, 0.9, 0.36, 0.45, L(0x3a2818));
    for (let i = 0; i < 8; i++) R.box('paint', 2.6 + (i % 4) * 0.22, 1.1 + Math.floor(i / 4) * 0.16, -2.0, 0.16, 0.13, 0.04, L(rp([0xd83a5a, 0x2a6ad8, 0xf2b830, 0x3a9a5a, 0x8a3ad8])));
    pendant(R, -2.2, 0.6); pendant(R, 2.2, 0.6); pendant(R, 0.5, -2.75, 0xffe0b0, 7, 7);
    R.light(0, 2.2, 2.5, 0xffd8a8, 5, 8);
    R.act('packs', '买卡包（100 元）', 2.95, -1.3, 1.2);
    R.act('menu', '看菜单', 4.3, 0.2, 1.4, 1.6);
    R.npc('genzo', 0.6, -2.95, 0);
  }
  // =================================================== 2. 爷爷家 — grandpa's house
  {
    const R = room(1, { id: 'home', name: '爷爷家', W: 9, D: 8, H: 2.6, floor: ['tatami', 0xffffff], floorUV: 0.55, wall: ['plaster', 0xe9dcc2], ceil: ['wood', 0x8a6a4a],
      floorF: (x, z) => z > 2.6 ? 0 : 0.2, doorCol: 0x4a3426, doorGlass: 0xe8e0c8, spawnIn: 1.8 });
    // genkan: stone floor at the door, a step up to the tatami
    R.box('stone', 0, -0.08, 3.3, 9, 0.1, 1.4, L(0x8a8680), { uv: 0.5 });
    R.box('wood', 0, 0, 2.55, 9, 0.2, 0.12, L(0x6b4a32));
    R.box('tatami', 0, 0.12, -0.65, 9, 0.08, 6.5, L(0xffffff), { uv: 0.55 });
    for (let i = -2; i <= 2; i++) R.box('paint', i * 1.8, 0.205, -0.65, 0.06, 0.005, 6.5, L(0x2a3a28));   // tatami borders
    R.box('paint', 0, 0.205, -0.65, 9, 0.005, 0.06, L(0x2a3a28));
    // the shoe shelf
    R.box('wood', 3.4, 0, 3.4, 1.6, 0.9, 0.4, L(0x6b4a32)); R.coll(2.6, 4.2, 3.2, 3.6, 1);
    // chabudai with cushions and tea
    G('wood', R.X, R.Z).cyl(R.X - 0.6, Y + 0.48, R.Z - 0.4, 0.62, 0.62, 0.05, 28, L(0x6a3e22), { bottom: true });
    G('wood', R.X, R.Z).cyl(R.X - 0.6, Y + 0.2, R.Z - 0.4, 0.06, 0.06, 0.28, 8, L(0x4a2e18));
    R.coll(-1.25, 0.05, -1.05, 0.25, 0.55);
    for (const [x, z] of [[-0.6, 0.55], [-0.6, -1.35], [-1.55, -0.4], [0.35, -0.4]]) R.box('paint', x, 0.2, z, 0.55, 0.08, 0.55, L(0x8a2a3a));
    G('paint', R.X, R.Z).cyl(R.X - 0.75, Y + 0.53, R.Z - 0.35, 0.05, 0.04, 0.08, 10, L(0x3a5a3a));
    G('paint', R.X, R.Z).cyl(R.X - 0.45, Y + 0.53, R.Z - 0.5, 0.05, 0.04, 0.08, 10, L(0x3a5a3a));
    // TV on a low stand
    R.box('wood', 2.9, 0.2, -1.6, 1.4, 0.45, 0.45, L(0x4a3020)); R.coll(2.2, 3.6, -1.85, -1.35, 0.7);
    R.box('paint', 2.9, 0.65, -1.62, 1.2, 0.72, 0.08, L(0x141414));
    G('screen', R.X, R.Z).quad(R.p(2.36, 0.7, -1.575), R.p(3.44, 0.7, -1.575), R.p(3.44, 1.32, -1.575), R.p(2.36, 1.32, -1.575), [0, 0, 1, 1], WHITE, [0, 0, 1]);
    // tokonoma: alcove with a scroll and a sakura branch
    R.box('wood', -3.3, 0.2, -3.62, 2.2, 0.12, 0.7, L(0x5a3a22));
    G('scroll', R.X, R.Z).quad(R.p(-3.65, 0.9, -3.95), R.p(-2.95, 0.9, -3.95), R.p(-2.95, 2.25, -3.95), R.p(-3.65, 2.25, -3.95), [0, 0, 1, 1], WHITE, [0, 0, 1]);
    G('paint', R.X, R.Z).cyl(R.X - 2.5, Y + 0.32, R.Z - 3.55, 0.09, 0.12, 0.32, 14, L(0x2a4a6a));
    for (let i = 0; i < 9; i++) G('paint', R.X, R.Z).sphere(R.X - 2.5 + Math.sin(i * 1.7) * 0.25, Y + 0.75 + i * 0.07, R.Z - 3.55 + Math.cos(i * 2.3) * 0.12, 0.05, 0.05, 0.05, 6, 4, L(0xffb8c8));
    // shoji to the garden (east), fusuma to the next room (west)
    for (const z of [-2.6, -0.9, 0.8]) shojiPanel(R, 4.43, z, 1.6, 1.9, 0.25, 'e');
    for (const z of [-2.6, -0.9, 0.8]) G('fusuma', R.X, R.Z).quad(R.p(-4.43, 0.22, z + 0.8), R.p(-4.43, 0.22, z - 0.8), R.p(-4.43, 2.1, z - 0.8), R.p(-4.43, 2.1, z + 0.8), [0, 0, 1, 1], WHITE, [1, 0, 0]);
    // the futon in the corner
    R.box('paint', -2.7, 0.2, 1.4, 1.1, 0.12, 2.0, L(0xf4f2ee)); R.box('paint', -2.7, 0.32, 1.15, 1.12, 0.1, 1.5, L(0xe89aaa)); R.box('paint', -2.7, 0.32, 2.15, 0.6, 0.12, 0.35, L(0xffffff));
    // a writing desk with card boxes
    R.box('wood', 2.9, 0.2, 1.4, 1.2, 0.32, 0.6, L(0x6a4428)); R.coll(2.3, 3.5, 1.1, 1.7, 0.6);
    for (let i = 0; i < 4; i++) R.box('paint', 2.55 + i * 0.22, 0.52, 1.35, 0.16, 0.08, 0.22, L(rp([0xd83a5a, 0x2a6ad8, 0xf2b830, 0x3a9a5a])));
    // round lamp
    G('paint', R.X, R.Z).box(R.X - 0.6, Y + 2.1, R.Z - 0.4, 0.02, 0.5, 0.02, L(0x2a2420));
    G('glow', R.X, R.Z).cyl(R.X - 0.6, Y + 1.88, R.Z - 0.4, 0.38, 0.38, 0.22, 20, L(0xfff4e0), { bottom: true });
    R.light(-0.6, 1.99, -0.4, 0xffe8c8, 10, 10); R.light(2.5, 1.9, 1.5, 0xffe0c0, 4, 6); R.light(0, 2.0, 3.2, 0xffe8c8, 3, 5);
    R.act('futon', '在被褥上睡一觉', -2.7, 1.4, 1.5, 0.6);
    R.act('desk', '在书桌前整理札帖', 2.9, 1.4, 1.3, 0.8);
    R.act('tv', '看电视', 2.9, -0.9, 1.4, 1.0);
    R.act('tea', '喝口热茶', -0.6, -0.4, 1.4, 0.7);
  }
  // =================================================== 3. 甘味処 — a sweets café
  {
    const R = room(2, { id: 'amami', name: '甘味処 さくら', W: 9, D: 7, H: 2.9, floor: ['wood', 0x6e5038], wall: ['plaster', 0xf2e8d4], ceil: ['wood', 0x5a4030] });
    for (const [x, z, w, d] of [[0, -3.45, 9, 0.06], [-4.45, 0, 0.06, 7], [4.45, 0, 0.06, 7]]) R.box('wood', x, 0, z, w, 0.9, d, L(0x6b4a32));
    // benches with red felt along the walls, small tables
    for (const z of [-1.8, 0.4]) { bench(R, -3.6, z, 0.6, 1.6, 0x6a4a30, 0xc0262c); table(R, -2.7, z, 0.7, 0.9, 0.62, 0x5a3820); }
    for (const z of [-1.8, 0.4]) { bench(R, 3.6, z, 0.6, 1.6, 0x6a4a30, 0xc0262c); table(R, 2.7, z, 0.7, 0.9, 0.62, 0x5a3820); }
    // the display case of sweets
    R.box('wood', 0, 0, -2.6, 3.2, 0.9, 0.6, L(0x5a3d26)); R.coll(-1.6, 1.6, -2.9, -2.3, 1.2);
    R.box('wood', 0, 0.9, -2.6, 3.3, 0.04, 0.65, L(0x9a7048));
    for (let i = 0; i < 18; i++) G('paint', R.X, R.Z).sphere(R.X - 1.35 + (i % 9) * 0.34, Y + 0.98, R.Z - 2.75 + Math.floor(i / 9) * 0.28, 0.07, 0.06, 0.07, 10, 6, L(rp([0xffc0d0, 0x9acb6a, 0xfaf6ee, 0x8a5a3a, 0xf2d27a])));
    // a big red parasol in the corner and a hanging scroll
    G('paint', R.X, R.Z).cyl(R.X - 3.6, Y, R.Z - 2.9, 0.03, 0.03, 2.2, 8, L(0x6a4a30));
    G('paint', R.X, R.Z).cyl(R.X - 3.6, Y + 2.0, R.Z - 2.9, 1.1, 0.02, 0.45, 24, L(0xc0262c), { bottom: true });
    G('scroll', R.X, R.Z).quad(R.p(0.95, 1.2, -3.43), R.p(1.55, 1.2, -3.43), R.p(1.55, 2.45, -3.43), R.p(0.95, 2.45, -3.43), [0, 0, 1, 1], WHITE, [0, 0, 1]);
    for (const x of [-3, 3]) shojiPanel(R, x, -3.43, 1.6, 1.3, 1.0, 'n');
    chochin(R, -1.8, 2.3, 2.9, false); chochin(R, 1.8, 2.3, 2.9, false);
    pendant(R, -2.7, -0.7, 0xffd8a8, 7, 8, 0x3a2a1a); pendant(R, 2.7, -0.7, 0xffd8a8, 7, 8, 0x3a2a1a); pendant(R, 0, -2.0, 0xffe4c0, 6, 6, 0x3a2a1a);
    R.act('sweets', '点一份抹茶和团子（200 元）', 0, -1.9, 1.3);
    R.npc('clerkF', 0.3, -3.1, 0);
    R.npc('guest', -3.6, -1.8, Math.PI / 2, { sit: true }); R.npc('guest', 3.6, 0.4, -Math.PI / 2, { sit: true });
  }
  // =================================================== 4. コンビニ
  {
    const R = room(3, { id: 'konbini', name: 'コンビニ', W: 15, D: 10, H: 3.0, floor: ['concrete', 0xd8d8d4], floorUV: 0.4, wall: ['plaster', 0xf6f6f2], ceil: ['paint', 0xf0f0ec], posts: false, skirt: false, doorW: 2.0, doorX: -3, doorCol: 0x9aa0a6, doorGlass: 0xb8d0dc });
    // light panels
    for (let i = -2; i <= 2; i++) for (const z of [-2.5, 1.5]) G('glowCool', R.X, R.Z).box(R.X + i * 2.8, Y + 2.95, R.Z + z, 1.8, 0.04, 0.3, L(0xffffff), { bottom: true });
    for (const z of [-2.4, 1.6]) for (const x of [-5.25, -1.75, 1.75, 5.25]) R.light(x, 2.35, z, 0xf2f6ff, 4.5, 7.5);
    // the fridge wall
    R.box('paint', 0, 0, -4.7, 14.6, 2.3, 0.6, L(0x8a9098)); R.coll(-7.5, 7.5, -5, -4.35, 2.4);
    for (let i = 0; i < 8; i++) {
      const x = -6.4 + i * 1.83;
      G('glowCool', R.X, R.Z).box(R.X + x, Y + 0.15, R.Z - 4.38, 1.7, 2.05, 0.03, L(0xd8e8ff));
      for (let s = 0; s < 4; s++) for (let k = 0; k < 6; k++) G('paint', R.X, R.Z).cyl(R.X + x - 0.7 + k * 0.28, Y + 0.25 + s * 0.5, R.Z - 4.32, 0.045, 0.045, 0.22, 8, L(rp([0xe8423a, 0x2a7ad8, 0xf2c830, 0x3ab86a, 0xf4f4f4, 0x8a3ad8, 0xf28a30])));
    }
    // gondola shelves
    for (const z of [-2.4, 0.2]) for (const x of [-4.5, 0.5, 5.0]) {
      R.box('paint', x, 0, z, 3.6, 1.5, 0.9, L(0xe4e4e0)); R.coll(x - 1.8, x + 1.8, z - 0.45, z + 0.45, 1.6);
      for (const sd of [-1, 1]) for (let s = 0; s < 3; s++) for (let k = 0; k < 11; k++)
        R.box('paint', x - 1.6 + k * 0.32, 0.18 + s * 0.45, z + sd * 0.47, 0.24, 0.26 + (k % 3) * 0.05, 0.06, L(rp([0xe8423a, 0x2a7ad8, 0xf2c830, 0x3ab86a, 0xf4f4f4, 0xf28a30, 0xd84a8a, 0x5a3a2a])));
    }
    // the register counter by the door, hot snacks, coffee machine
    R.box('paint', 4.6, 0, 3.0, 4.2, 1.0, 0.7, L(0xdedede)); R.coll(2.5, 6.7, 2.65, 3.35, 1.2);
    R.box('paint', 4.6, 1.0, 3.0, 4.3, 0.05, 0.8, L(0xf6f6f6));
    R.box('paint', 3.2, 1.05, 3.0, 0.45, 0.35, 0.35, L(0x2a2a2a)); G('glow', R.X, R.Z).box(R.X + 5.3, Y + 1.05, R.Z + 3.0, 0.9, 0.5, 0.45, L(0xffe0b0));
    R.box('paint', -6.6, 0, 1.6, 0.8, 1.6, 0.6, L(0x2a2a2a)); R.coll(-7, -6.2, 1.3, 1.9, 1.7);
    G('posters', R.X, R.Z).quad(R.p(-7.48, 1.2, 0.2), R.p(-7.48, 1.2, -1.8), R.p(-7.48, 2.4, -1.8), R.p(-7.48, 2.4, 0.2), [0, 0, 1, 1], WHITE, [1, 0, 0]);
    R.act('onigiri', '买饭团（150 元）', 0.5, -1.1, 1.6);
    R.act('fridge', '买饮料（130 元）', 0, -3.7, 2.2);
    R.act('coffee', '买一杯咖啡（110 元）', -6.6, 1.0, 1.2);
    R.npc('clerk', 4.6, 3.9, Math.PI);
  }
  finalizeBank();
}
