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
