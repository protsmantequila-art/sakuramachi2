
// ============================================================ traffic: kei cars, a taxi, a little truck, the community bus, bicycles
// Left-hand traffic on lane polylines with rounded corners; everyone stops before the level crossing
// (and waits while the bell rings), queues behind the car in front, and stops for the player.
const CARS = [], CAR_ROUTES = {}, BIKES = { list: [], mesh: null };
let CARMAT = null;
function fillet(pts, r = 5.5) {
  // replace each interior corner by a circular arc (sampled), so cars turn smoothly
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1];
    const d1 = norm3([p[0] - a[0], 0, p[1] - a[1]]), d2 = norm3([b[0] - p[0], 0, b[1] - p[1]]);
    const cosT = clamp(d1[0] * d2[0] + d1[2] * d2[2], -1, 1), th = Math.acos(cosT);
    if (th < 0.05) { out.push(p); continue; }
    const t = Math.min(r * Math.tan(th / 2), Math.hypot(p[0] - a[0], p[1] - a[1]) * 0.45, Math.hypot(b[0] - p[0], b[1] - p[1]) * 0.45);
    const s0 = [p[0] - d1[0] * t, p[1] - d1[2] * t], s1 = [p[0] + d2[0] * t, p[1] + d2[2] * t];
    const n = Math.max(3, Math.ceil(th / 0.15));
    for (let k = 0; k <= n; k++) {   // quadratic Bézier through the corner: close to an arc, always tangent
      const u = k / n, w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u;
      out.push([s0[0] * w0 + p[0] * w1 + s1[0] * w2, s0[1] * w0 + p[1] * w1 + s1[1] * w2]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
function carRoute(key, pts, stops, o = {}) {
  const R = route('car_' + key, fillet(pts, o.r || 5.5), 0);
  // stop points: [x, z, kind] → distance along the route
  R.stops = (stops || []).map(([x, z, kind]) => { let best = 0, bd = 1e9; for (let s = 0; s <= R.len; s += 0.5) { const p = routeAt(R, s), d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = s; } } return { s: best, kind }; });
  R.vmax = o.vmax || 8.3;
  CAR_ROUTES[key] = R; return R;
}
// ---- models
function carModel(type, color) {
  const body = new Geo('car'), glass = new Geo('carGlass'), head = new Geo('carHead'), tail = new Geo('carTail'), axF = new Geo('car'), axR = new Geo('car');
  const C = lin(color), dark = lin(0x34373c), plate = lin(type === 'kei' || type === 'truck' ? 0xf2d34a : 0xf2f2ee), chrome = lin(0xb8bcc2), tire = lin(0x202124), hub = lin(0xa9adb3);
  let L, W, wr, wb, cab;
  if (type === 'kei') {
    L = 3.4; W = 1.47; wr = 0.27; wb = 2.45;
    body.box(0, 0.2, 0, W, 0.78, L, C); body.box(0, 0.98, -0.12, W * 0.98, 0.7, L * 0.84, C); body.box(0, 1.66, -0.14, W * 0.94, 0.07, L * 0.8, mulc(C, 1.04));
    glass.box(0, 1.03, -0.12, W * 0.985 + 0.012, 0.52, L * 0.84 + 0.012, [1, 1, 1]);
    cab = 1.75;
  } else if (type === 'hatch') {
    L = 3.95; W = 1.69; wr = 0.3; wb = 2.5;
    body.box(0, 0.24, 0, W, 0.64, L, C); body.box(0, 0.88, -0.25, W * 0.96, 0.55, L * 0.62, C); body.box(0, 1.43, -0.3, W * 0.88, 0.06, L * 0.5, C);
    glass.box(0, 0.92, -0.25, W * 0.965 + 0.012, 0.46, L * 0.62 + 0.012, [1, 1, 1]);
    cab = 1.5;
  } else if (type === 'taxi') {
    L = 4.55; W = 1.7; wr = 0.3; wb = 2.7;
    body.box(0, 0.25, 0, W, 0.62, L, C); body.box(0, 0.87, -0.15, W * 0.95, 0.52, L * 0.48, C); body.box(0, 1.39, -0.15, W * 0.88, 0.05, L * 0.42, C);
    glass.box(0, 0.9, -0.15, W * 0.955 + 0.012, 0.44, L * 0.48 + 0.012, [1, 1, 1]);
    head.box(0, 1.44, -0.05, 0.42, 0.18, 0.2, [1, 1, 1]);   // roof lamp
    body.box(0, 0.62, 0, W + 0.012, 0.07, L * 0.9, lin(0xf3f3ee));   // side stripe
    cab = 1.62;
  } else if (type === 'truck') {
    L = 3.4; W = 1.47; wr = 0.26; wb = 1.9;
    body.box(0, 0.25, L / 2 - 0.65, W, 1.5, 1.3, C); glass.box(0, 1.05, L / 2 - 0.6, W + 0.012, 0.55, 1.22, [1, 1, 1]);
    body.box(0, 0.62, -0.62, W, 0.08, 2.1, mulc(C, 0.92));
    for (const [x, z, w, d] of [[W / 2 - 0.03, -0.62, 0.06, 2.1], [-W / 2 + 0.03, -0.62, 0.06, 2.1], [0, -1.66, W, 0.06]]) body.box(x, 0.7, z, w, 0.3, d, mulc(C, 0.9));
    body.box(0, 0.25, -0.62, W * 0.9, 0.37, 2.0, dark);
    cab = 1.75;
  } else {   // community bus
    L = 6.99; W = 2.06; wr = 0.38; wb = 4.3;
    body.box(0, 0.3, 0, W, 2.55, L, C); body.box(0, 2.85, 0, W * 0.96, 0.08, L * 0.96, lin(0xf2f2ee));
    glass.box(0, 1.35, 0, W + 0.014, 0.95, L * 0.92, [1, 1, 1]); glass.box(0, 0.9, L / 2 - 0.02, W * 0.9, 1.6, 0.06, [1, 1, 1]);
    body.box(0, 0.3, 0, W + 0.016, 0.42, L * 0.97, lin(0xf2f2ee));
    head.box(0, 2.48, L / 2 + 0.005, W * 0.7, 0.28, 0.04, [1, 0.55, 0.15]);   // destination sign
    cab = 2.9;
  }
  // bumpers, plates, lights, mirrors
  body.box(0, 0.22, L / 2 - 0.08, W * 1.0, 0.26, 0.18, dark); body.box(0, 0.22, -L / 2 + 0.08, W * 1.0, 0.26, 0.18, dark);
  body.box(0, 0.34, L / 2 + 0.01, 0.34, 0.17, 0.02, plate); body.box(0, 0.34, -L / 2 - 0.01, 0.34, 0.17, 0.02, plate);
  const hy = type === 'bus' ? 0.75 : type === 'truck' ? 0.7 : 0.66;
  for (const sx of [-1, 1]) {
    head.box(sx * (W / 2 - 0.2), hy, L / 2 - 0.02, 0.3, 0.13, 0.06, [1, 1, 1]);
    tail.box(sx * (W / 2 - 0.08), hy + (type === 'kei' ? 0.15 : 0), -L / 2 + 0.01, 0.14, type === 'kei' ? 0.34 : 0.16, 0.06, [1, 1, 1]);
    if (type !== 'bus') body.box(sx * (W / 2 + 0.06), cab * 0.62, L * (type === 'truck' ? 0.38 : 0.22), 0.1, 0.12, 0.16, C);
  }
  // wheels on two axles (rotated as a pair)
  for (const [g, z] of [[axF, wb / 2], [axR, -wb / 2]]) for (const sx of [-1, 1]) {
    const x = sx * (W / 2 - 0.12);
    g.tube([[x - 0.1, 0, 0], [x + 0.1, 0, 0]], wr, wr, 12, tire, { capTop: true, capBot: true });
    g.tube([[x + sx * 0.101 - 0.005, 0, 0], [x + sx * 0.101 + 0.005, 0, 0]], wr * 0.55, wr * 0.55, 10, hub, { capTop: true, capBot: true });
    void z;
  }
  return { body, glass, head, tail, axF, axR, L, W, wr, wb };
}
function makeCarMaterials() {
  CARMAT = {
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.12, envMapIntensity: 1.1 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x18222c, roughness: 0.06, metalness: 0.55, envMapIntensity: 1.6 }),
    head: new THREE.MeshStandardMaterial({ color: 0xfff6e2, emissive: 0xfff1d6, emissiveIntensity: 0.4, roughness: 0.3 }),
    pool: null,
  };
  // a soft elliptical spill that fades out on every side
  const c = mkCanvas(128, 256), g = c.getContext('2d');
  g.save(); g.translate(64, 200); g.scale(0.42, 1);
  const gr = g.createRadialGradient(0, 0, 2, 0, 0, 150);
  gr.addColorStop(0, 'rgba(255,240,214,0.9)'); gr.addColorStop(0.3, 'rgba(255,236,204,0.5)'); gr.addColorStop(0.65, 'rgba(255,232,196,0.14)'); gr.addColorStop(1, 'rgba(255,230,190,0)');
  g.fillStyle = gr; g.fillRect(-160, -200, 320, 260); g.restore();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  CARMAT.poolTex = tex;
}
function spawnCar(R, type, s0 = 0) {
  if (!CARMAT) makeCarMaterials();
  const color = pick({ kei: [0xf4f4f2, 0xf2d7dc, 0xcfe6dc, 0xe8dcc4, 0xb9bec4, 0x26282c, 0x9cc3e0, 0xf3e3a4, 0xd9e3ea], hatch: [0xc93a3a, 0xf4f4f2, 0x3a5a8a, 0xb9bec4, 0x2a2c30, 0x7a8f6a, 0xe5a64a], taxi: [0x222428, 0xf2c94c, 0x2f6a4f], truck: [0xf4f4f2, 0xe9e9e4], bus: [0x8fc6e8, 0xf1a7b8] }[type]);
  const M = carModel(type, color), grp = new THREE.Group();
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x8a1010, emissive: 0xff2a1a, emissiveIntensity: 0.25, roughness: 0.4 });
  const mk = (geo, mat, shadow) => { const m = new THREE.Mesh(geo.build(), mat); m.castShadow = !!shadow; m.receiveShadow = true; grp.add(m); return m; };
  mk(M.body, CARMAT.paint, true); mk(M.glass, CARMAT.glass); mk(M.head, CARMAT.head); mk(M.tail, tailMat);
  const af = mk(M.axF, CARMAT.paint, true), ar = mk(M.axR, CARMAT.paint, true);
  af.position.set(0, M.wr, M.wb / 2); ar.position.set(0, M.wr, -M.wb / 2);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(type === 'bus' ? 4 : 3.4, 9), new THREE.MeshBasicMaterial({ map: CARMAT.poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: true }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.06, M.L / 2 + 4.3); pool.renderOrder = 2; grp.add(pool);
  scene.add(grp);
  const car = { R, type, grp, af, ar, tailMat, pool, L: M.L, W: M.W, wr: M.wr, s: s0, v: 0, vmax: type === 'bus' ? 7.5 : type === 'truck' ? 7.8 : rnd(8.2, 10.5), stopI: 0, waitT: 0, x: 0, z: 0, y: 0, yaw: 0, dx: 0, dz: 1, honkT: 0, blockT: 0, wheel: 0, done: false, passT: 0 };
  while (car.stopI < R.stops.length && R.stops[car.stopI].s < s0 + 1) car.stopI++;
  CARS.push(car); placeCar(car, 0); return car;
}
function placeCar(c, dt) {
  const R = c.R, a = routeAt(R, c.s), x = a.x, z = a.z;
  // look a little ahead for a smooth heading through the curves
  const b = routeAt(R, c.s + 2.2), hx = b.x - x, hz = b.z - z, yaw = Math.atan2(hx, hz);
  c.x = x; c.z = z; c.dx = a.dx; c.dz = a.dz;
  c.yaw = dt ? c.yaw + Math.atan2(Math.sin(yaw - c.yaw), Math.cos(yaw - c.yaw)) * (1 - Math.exp(-dt * 8)) : yaw;
  const yF = routeY(R, c.s + c.L * 0.4), yB = routeY(R, c.s - c.L * 0.4);
  c.y = (yF + yB) / 2;
  c.grp.position.set(x, c.y, z); c.grp.rotation.set(-Math.atan2(yF - yB, c.L * 0.8), c.yaw, 0, 'YXZ');
}
function buildTraffic() {
  // lane centre lines (left-hand traffic). x: main street lanes ±2.5 south of the dankazura, ±5.5 beside it.
  const XN = -2.5, XS = 2.5, XNN = -5.5, XSS = 5.5, ZE = 92.6, ZW = 97.4;
  const xingN = [XN, 91.1, 'xing'], xingS = [XS, 79.6, 'xing'];
  carRoute('east', [[-620, ZE], [620, ZE]], [], { vmax: 11 });
  carRoute('west', [[620, ZW], [-620, ZW]], [], { vmax: 11 });
  // west loop: coast → north up the main street → west on the -50 street → south on x = -60 → east on the 55 street → main street south → coast east
  carRoute('loopW', [[620, ZW], [6, ZW], [XN, ZW - 4], [XN, 62], [XNN, 52], [XNN, -46.5], [XNN, -48.5], [-58.5, -48.5], [-58.5, 53.5], [-14, 53.5], [XSS, 53.5], [XSS, 52], [XS, 62], [XS, 90], [XS + 4, ZE], [620, ZE]],
    [xingN, [-58.5, 50, 'stop'], [-13, 53.5, 'stop'], xingS]);
  // east loop over the two road bridges
  carRoute('loopE', [[-620, ZE], [-6, ZE], [XN, ZE - 3], [XN, 62], [XNN, 52], [XNN, -103.5], [XNN + 2, -106.5], [131.5, -106.5], [131.5, 56.5], [XSS + 4, 56.5], [XSS, 56.5], [XSS, 60], [XS, 66], [XS, 90], [XS - 4, ZW], [-620, ZW]],
    [xingN, [127.6, -106.5, 'stop'], [131.5, 52.5, 'stop'], [13.5, 56.5, 'stop'], xingS]);
  // the community bus runs the coast road and turns up to the station
  carRoute('bus', [[-620, ZE], [-6, ZE], [XN, ZE - 3], [XN, 73], [12, 73], [27, 73], [31, 68], [27, 63], [12, 63], [XS, 66], [XS, 90], [XS + 4, ZE], [620, ZE]], [xingN, [22, 73, 'bus'], xingS], { vmax: 7.5, r: 4.2 });
  const spread = (R, n, types) => { for (let i = 0; i < n; i++) spawnCar(R, pick(types), (i + rnd(0.15, 0.85)) / n * (R.len - 40)); };
  spread(CAR_ROUTES.east, 4, ['kei', 'kei', 'hatch', 'truck', 'taxi']); spread(CAR_ROUTES.west, 4, ['kei', 'kei', 'hatch', 'truck', 'taxi']);
  spread(CAR_ROUTES.loopW, 4, ['kei', 'kei', 'hatch', 'taxi', 'truck']); spread(CAR_ROUTES.loopE, 4, ['kei', 'hatch', 'kei', 'truck']);
  spawnCar(CAR_ROUTES.bus, 'bus', rnd(50, 600));
  buildBikes();
}
const TRAFFIC = { nextE: 8, nextW: 14, nextLW: 20, nextLE: 30, nextBus: 90 };
function respawnTraffic(dt) {
  for (const [k, key, types, gap] of [['nextE', 'east', ['kei', 'kei', 'hatch', 'truck', 'taxi', 'hatch'], [7, 22]], ['nextW', 'west', ['kei', 'kei', 'hatch', 'truck', 'taxi', 'hatch'], [7, 22]], ['nextLW', 'loopW', ['kei', 'hatch', 'taxi', 'kei', 'truck'], [18, 45]], ['nextLE', 'loopE', ['kei', 'hatch', 'kei', 'truck'], [18, 45]], ['nextBus', 'bus', ['bus'], [140, 220]]]) {
    TRAFFIC[k] -= dt;
    if (TRAFFIC[k] > 0) continue;
    const R = CAR_ROUTES[key], busy = CARS.filter(c => c.R === R && c.s < 30).length;
    const n = CARS.filter(c => c.R === R).length, cap = key === 'bus' ? 1 : key.startsWith('loop') ? 5 : 5;
    // quieter late at night
    const night = TOD.hour > 23.3 || TOD.hour < 5.5;
    if (!busy && n < cap && !(night && chance(0.7))) spawnCar(R, pick(types), 0);
    TRAFFIC[k] = rnd(gap[0], gap[1]) * (night ? 2.5 : 1);
  }
}
function updateTraffic(dt) {
  if (!CARS.length) return;
  respawnTraffic(dt);
  const lights = TOD.lightsOn, px = PL.pos.x, pz = PL.pos.z, py = PL.pos.y;
  CARMAT.head.emissiveIntensity = 0.35 + lights * 3.2;
  for (const c of CARS) {
    const R = c.R;
    let vT = c.R.vmax === 11 ? Math.min(11, c.vmax * 1.2) : Math.min(c.vmax, R.vmax);
    // stop lines: decelerate to a halt, wait a moment (and for the train at the crossing)
    const st = R.stops[c.stopI];
    if (st) {
      const d = st.s - c.s - c.L / 2;
      if (d < 40) vT = Math.min(vT, Math.sqrt(Math.max(0, 2 * 2.6 * Math.max(0, d - 0.4))));
      if (d < 0.9 && c.v < 0.4) {
        c.waitT += dt;
        const need = st.kind === 'bus' ? 14 : st.kind === 'xing' ? 1.6 : 1.0;
        if (c.waitT > need && !(st.kind === 'xing' && XING.active)) { c.stopI++; c.waitT = 0; }
      }
    }
    // the car (or a person, or the player) in front
    let gapMin = 1e9;
    for (const o of CARS) {
      if (o === c) continue;
      const rx = o.x - c.x, rz = o.z - c.z, along = rx * c.dx + rz * c.dz;
      if (along <= 0 || along > 30) continue;
      const lat = Math.abs(rx * c.dz - rz * c.dx);
      if (lat > 1.7 || o.dx * c.dx + o.dz * c.dz < 0.3) continue;
      gapMin = Math.min(gapMin, along - (c.L + o.L) / 2);
    }
    const prx = px - c.x, prz = pz - c.z, pAlong = prx * c.dx + prz * c.dz, pLat = Math.abs(prx * c.dz - prz * c.dx);
    let blockedByPlayer = false;
    if (STATE === 'play' && pAlong > 0 && pAlong < 16 && pLat < c.W / 2 + 0.9 && Math.abs(py - c.y) < 3) { gapMin = Math.min(gapMin, pAlong - c.L / 2 - 1.2); blockedByPlayer = true; }
    for (const p of PEOPLE) {
      if (!p.vis || p.sit) continue;
      const rx = p.x - c.x, rz = p.z - c.z, al = rx * c.dx + rz * c.dz;
      if (al <= 0 || al > 12) continue;
      if (Math.abs(rx * c.dz - rz * c.dx) < c.W / 2 + 0.25) gapMin = Math.min(gapMin, al - c.L / 2 - 1.5);
    }
    if (gapMin < 1e8) vT = Math.min(vT, Math.max(0, (gapMin - 2.2) * 0.9));
    // a polite tap on the horn if you stand in the road
    if (blockedByPlayer && c.v < 0.3) { c.blockT += dt; if (c.blockT > 3.2 && c.honkT <= 0) { sfx.honk(c.x, c.y + 1, c.z, c.type); c.honkT = 12; } } else c.blockT = 0;
    if (c.honkT > 0) c.honkT -= dt;
    const acc = vT > c.v ? 1.6 : 4.2;
    c.v += clamp(vT - c.v, -acc * dt, acc * dt);
    const braking = vT < c.v - 0.3 || (c.v < 0.2);
    c.s += c.v * dt;
    if (c.s >= R.len - 1) { c.done = true; continue; }
    placeCar(c, dt);
    c.grp.visible = Math.abs(c.x - camera.position.x) + Math.abs(c.z - camera.position.z) < 300;
    c.wheel -= c.v * dt / c.wr; c.af.rotation.x = c.wheel; c.ar.rotation.x = c.wheel;
    c.tailMat.emissiveIntensity = 0.2 + lights * 1.6 + (braking ? 2.6 : 0);
    c.pool.material.opacity = lights * 0.38;
    // a whoosh when it passes close by
    const dP = Math.hypot(c.x - camera.position.x, c.z - camera.position.z);
    if (dP < 7 && c.v > 5 && c.passT <= 0) { sfx.carPass(c.x, c.y + 0.6, c.z, c.v); c.passT = 4; }
    if (c.passT > 0) c.passT -= dt;
  }
  for (let i = CARS.length - 1; i >= 0; i--) if (CARS[i].done) { const c = CARS[i]; scene.remove(c.grp); c.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); }); c.tailMat.dispose(); c.pool.material.dispose(); CARS.splice(i, 1); }
}
// the player cannot walk through a car
function pushFromCars(x, z, y) {
  for (const c of CARS) {
    const rx = x - c.x, rz = z - c.z;
    if (rx * rx + rz * rz > 40 || Math.abs(y - c.y) > 2.5) continue;
    const s = Math.sin(c.yaw), co = Math.cos(c.yaw), lx = rx * co - rz * s, lz = rx * s + rz * co;
    const hx = c.W / 2 + 0.33, hz = c.L / 2 + 0.33;
    if (Math.abs(lx) < hx && Math.abs(lz) < hz) {
      let nx = lx, nz = lz;
      if (hx - Math.abs(lx) < hz - Math.abs(lz)) nx = Math.sign(lx || 1) * hx; else nz = Math.sign(lz || 1) * hz;
      x = c.x + nx * co + nz * s; z = c.z - nx * s + nz * co;
    }
  }
  return [x, z];
}
// ---- bicycles: a mamachari under a pedalling townsperson
function bikeGeo() {
  const g = new Geo('car'), frameC = lin(0xd9dcdf), dark = lin(0x222326), seat = lin(0x3a2e28), basket = lin(0x9aa0a6);
  for (const z of [0.55, -0.52]) { g.tube(ringPts(0, 0.33, z, 0.3, 18), 0.018, 0.018, 5, dark); g.tube([[-0.02, 0.33, z], [0.02, 0.33, z]], 0.05, 0.05, 6, frameC, { capTop: true, capBot: true }); }
  g.tube([[0, 0.33, -0.52], [0, 0.82, -0.18], [0, 0.95, -0.15]], 0.022, 0.022, 5, frameC);      // seat tube
  g.tube([[0, 0.33, -0.52], [0, 0.42, 0.0], [0, 0.35, 0.05]], 0.02, 0.02, 5, frameC);            // chain stay to the crank
  g.tube([[0, 0.42, 0.0], [0, 0.78, 0.42], [0, 0.33, 0.55]], 0.024, 0.024, 5, frameC);           // down tube + fork
  g.tube([[0, 0.78, 0.42], [0, 1.02, 0.36]], 0.02, 0.02, 5, frameC);
  g.tube([[-0.28, 1.04, 0.3], [0, 1.02, 0.36], [0.28, 1.04, 0.3]], 0.014, 0.014, 5, dark);       // handlebar
  g.box(0, 0.96, -0.2, 0.13, 0.05, 0.26, seat);
  g.box(0, 0.8, 0.62, 0.36, 0.24, 0.3, basket);
  g.box(0, 0.62, -0.55, 0.26, 0.03, 0.34, frameC);                                                 // rear carrier
  return g.build();
}
function ringPts(x, y, z, r, n) { const pts = []; for (let i = 0; i <= n; i++) { const a = i / n * TAU; pts.push([x, y + Math.sin(a) * r, z + Math.cos(a) * r]); } return pts; }
function buildBikes() {
  const routes = [ROUTES.riverW, ROUTES.riverE, ROUTES.coast, ROUTES.mainW, ROUTES.mainE, ROUTES.res3, ROUTES.res5, ROUTES.res1, ROUTES.res2];
  const n = Math.round(11 * ({ low: 0.5, medium: 0.8, high: 1, ultra: 1.2 }[SETTINGS.quality] || 1));
  for (let i = 0; i < n; i++) {
    const R = routes[i % routes.length], kind = pick(['man', 'woman', 'woman2', 'schoolgirl', 'schoolboy', 'elder', 'woman']);
    const p = addPerson(kind, { route: R, s: rnd(0, R.len), dir: chance(0.5) ? 1 : -1, speed: kind === 'elder' ? rnd(2.4, 3) : rnd(3.4, 4.6), off: R.hw * 0.6, amp: 1, mode: 5, bike: true, hours: [6, 21.5] });
    BIKES.list.push(p);
  }
  const mesh = new THREE.InstancedMesh(bikeGeo(), CARMAT ? CARMAT.paint : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), Math.max(1, BIKES.list.length));
  mesh.castShadow = true; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh); BIKES.mesh = mesh;
}
const _bm = new THREE.Matrix4(), _bq = new THREE.Quaternion(), _be = new THREE.Euler(), _bs = new THREE.Vector3(1, 1, 1), _bp = new THREE.Vector3();
function updateBikes() {
  const m = BIKES.mesh; if (!m) return;
  BIKES.list.forEach((p, i) => {
    if (!p.vis) { _bm.makeScale(0, 0, 0); m.setMatrixAt(i, _bm); return; }
    _be.set(0, p.yaw, 0); _bq.setFromEuler(_be); _bp.set(p.x, p.y, p.z); _bm.compose(_bp, _bq, _bs); m.setMatrixAt(i, _bm);
  });
  m.instanceMatrix.needsUpdate = true;
}
