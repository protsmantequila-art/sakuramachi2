// ============================================================ static mesh banking
function finalizeBank() {
  for (const g of BANK.values()) {
    if (!g.i.length) continue;
    const m = MAT[g.mat]; if (!m) { console.warn('[sakura] missing material', g.mat); continue; }
    const mesh = new THREE.Mesh(g.build(), m), f = m.userData.flags || {};
    mesh.castShadow = f.cast !== false; mesh.receiveShadow = g.mat !== 'lamp';
    if (g.mat === 'decalText') mesh.renderOrder = 2;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix(); scene.add(mesh);
  }
  BANK.clear();
}

// ============================================================ progress, stamps, UI helpers
const STAMPS = [
  { id: 'river', jp: '桜川並木', cn: '樱花河畔', x: 66, z: -20, r: 22, seal: '桜川' },
  { id: 'bridge', jp: '朱の太鼓橋', cn: '朱红拱桥', x: 80, z: -50, r: 8, seal: '朱橋' },
  { id: 'dankazura', jp: '段葛', cn: '樱花参道', x: 0, z: -20, r: 9, seal: '段葛' },
  { id: 'torii', jp: '一の鳥居', cn: '大鸟居', x: 0, z: 68, r: 11, seal: '鳥居' },
  { id: 'station', jp: '桜町駅', cn: '樱町站', x: 38, z: 81.5, r: 11, seal: '駅' },
  { id: 'crossing', jp: '海の見える踏切', cn: '看得见海的道口', x: 0, z: 86, r: 8, seal: '踏切' },
  { id: 'beach', jp: 'さくら浜', cn: '樱之滨海岸', x: -20, z: 113, r: 20, seal: '浜' },
  { id: 'shrine', jp: '桜岡八幡宮', cn: '八幡宫神社', x: 0, z: -165, r: 14, seal: '八幡' },
  { id: 'fuji', jp: '富士見台', cn: '五重塔与富士山', x: -51, z: -178, r: 7, seal: '富士' },
  { id: 'weeping', jp: '枝垂れ桜', cn: '垂枝樱', x: 24, z: -160, r: 9, seal: '枝垂' },
  { id: 'shotengai', jp: '春風商店街', cn: '春风商店街', x: -60, z: 20, r: 18, seal: '商店' },
  { id: 'park', jp: '桜町公園', cn: '樱町公园', x: -95, z: 38, r: 18, seal: '公園' },
];
const SAVE = { stamps: {}, cats: {}, drinks: 0, fortunes: 0, wishes: [], photos: [] };
function saveProgress() { try { localStorage.setItem('sakuramachi.save', JSON.stringify({ stamps: SAVE.stamps, cats: SAVE.cats, drinks: SAVE.drinks, fortunes: SAVE.fortunes, wishes: SAVE.wishes })); } catch (e) { } }
function restoreProgress() { try { Object.assign(SAVE, JSON.parse(localStorage.getItem('sakuramachi.save') || '{}')); } catch (e) { } SAVE.photos = []; for (const w of SAVE.wishes || []) hangEma(w, true); updateStampChip(); }
function toast(msg, ms = 4600) {
  const box = $('toasts'), d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; box.appendChild(d);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => { d.style.transition = 'opacity .5s'; d.style.opacity = '0'; setTimeout(() => d.remove(), 600); }, ms);
}
let bannerT = 0;
function showBanner(jp, cn, seal) {
  const b = $('banner'); $('bnJ').textContent = jp; $('bnC').textContent = cn;
  const s = $('bnS'); s.textContent = seal || ''; s.classList.remove('on'); s.style.display = seal ? '' : 'none';
  b.style.opacity = '1'; bannerT = 5.2;
  if (seal) setTimeout(() => { s.classList.add('on'); sfx.stamp(); }, 900);
}
function updateStampChip() { $('scN').textContent = Object.keys(SAVE.stamps).length; }
let stampTick = 0;
function updateStamps(dt) {
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('banner').style.opacity = '0'; }
  if (++stampTick % 10) return;
  for (const s of STAMPS) {
    if (SAVE.stamps[s.id]) continue;
    if (Math.hypot(PL.pos.x - s.x, PL.pos.z - s.z) < s.r) {
      SAVE.stamps[s.id] = Date.now(); saveProgress(); updateStampChip();
      showBanner(s.jp, s.cn, s.seal);
      const n = Object.keys(SAVE.stamps).length;
      toast(n === STAMPS.length ? '🌸 集齐了全部 12 枚印章！谢谢你走遍了桜町。' : `盖上了「${s.jp}」的印章 · ${n}/12`);
      if (n === STAMPS.length) setTimeout(() => showBanner('満開', '印章全部集齐 · 樱花满开', '満開'), 5600);
      break;
    }
  }
}
// ============================================================ interactions
const DRINKS = [['桜ソーダ', 130], ['抹茶ラテ', 150], ['ほうじ茶', 130], ['白桃ジュース', 140], ['缶コーヒー', 130], ['ラムネ', 120], ['いちご牛乳', 140], ['あったかいコーンスープ', 130], ['ゆず湯', 140]];
function buyDrink(V) {
  sfx.beep(); sfx.can(); SAVE.drinks++; saveProgress();
  const d = pick(DRINKS); toast(`ガコン！买到了「${d[0]}」¥${d[1]}`);
}
function prayAtShrine() {
  sfx.coin(); sfx.suzu(); sfx.clap();
  toast('投下五元硬币（ご縁がありますように）… 摇响铃铛 …');
  setTimeout(() => toast('二拜 · 二拍手 · 一拜 —— 你的心愿已经传达给神明了。'), 2600);
}
const FORTUNES = [['大吉', 12, 2], ['中吉', 18, 2], ['小吉', 18, 1], ['吉', 24, 1], ['末吉', 18, 0], ['凶', 10, -1]];
const POEMS = ['春风拂过山樱，前路自有花开。', '花落水面成筏，缓缓也能抵达远方。', '月出于东，夜樱更静，心事可放下。', '一叶知春，不必着急看清全部。', '石阶虽长，回头已是满城花色。', '潮声与铃声相和，好消息正在路上。'];
const OMI = {
  愿望: [['会以意想不到的方式实现', '耐心等待，时机将至', '先放一放，春天还长'], ['专心致志，必能如愿', '贵人相助，可成']],
  恋爱: [['坦率一点，对方也在等你', '一起去看樱花吧', '缘分未到，不必强求'], ['真心相待，水到渠成', '会在花下重逢']],
  学业: [['日积月累，终有回报', '多问多读，进步可见', '静下心来，从基础做起'], ['一鼓作气，名列前茅', '灵感如泉涌']],
  旅行: [['往东走，有好风景', '带上相机，会有惊喜', '天气多变，记得带伞'], ['所到之处皆是好天', '会遇到温暖的人']],
  健康: [['早睡早起，身体安康', '多散步，心情也会变好', '注意保暖，春寒料峭'], ['无病无灾，神清气爽', '精神饱满']],
  失物: [['在意想不到的地方找到', '问问身边的人', '暂时难寻，稍后自现'], ['很快就会出现', '原来一直就在身边']],
};
function drawOmikuji() {
  sfx.paper(); SAVE.fortunes++; saveProgress();
  let r = rnd(0, 100), f = FORTUNES[0]; for (const x of FORTUNES) { if (r < x[1]) { f = x; break; } r -= x[1]; }
  $('omiK').textContent = f[0]; $('omiP').textContent = pick(POEMS);
  const good = f[2] > 0 ? 1 : 0;
  $('omiD').innerHTML = '';
  for (const k of Object.keys(OMI)) { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = pick(f[2] < 0 ? OMI[k][0].slice(1) : OMI[k][good].concat(good ? [] : OMI[k][0])); $('omiD').append(dt, dd); }
  openModal('omi');
  if (f[2] < 0) setTimeout(() => toast('抽到凶也没关系——把签纸系在旁边的绳子上，就能把坏运气留在神社。'), 800);
}
function openEma() { $('emaT').value = ''; openModal('ema'); setTimeout(() => $('emaT').focus(), 60); }
function hangEma(text, silent) {
  const n = EMA_RACK.n++, cv = mkCanvas(256, 192), g = cv.getContext('2d');
  g.fillStyle = '#d9b680'; g.beginPath(); g.moveTo(10, 60); g.lineTo(128, 6); g.lineTo(246, 60); g.lineTo(246, 186); g.lineTo(10, 186); g.closePath(); g.fill();
  g.strokeStyle = '#8a6a40'; g.lineWidth = 5; g.stroke();
  g.fillStyle = '#3a2412'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const chars = [...text.slice(0, 40)], lines = []; for (let i = 0; i < chars.length; i += 10) lines.push(chars.slice(i, i + 10).join(''));
  g.font = `700 21px ${FONT_SANS}`; lines.slice(0, 4).forEach((l, i) => g.fillText(l, 128, 90 + i * 25 - (lines.length - 1) * 8));
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.32), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide }));
  const col = n % 8, row = Math.floor(n / 8) % 3;
  m.position.set(EMA_RACK.x - 1.3 + col * 0.37, 24 + 0.82 + row * 0.45 - 0.17, EMA_RACK.z + 0.09);
  m.rotation.y = rnd(-0.12, 0.12); m.castShadow = true; scene.add(m);
  if (!silent) { sfx.paper(); toast('绘马挂好了。愿你的心愿实现 🌸'); }
}
// cats
const CATS = [];
const CAT_SPOTS = [[93.5, -8, TOWN_Y, 2.4, 'ginger'], [-6.2, -146.5, 24, 0.3, 'calico'], [-96, 49.5, TOWN_Y, 3.6, 'black'], [33.5, 81.2, TOWN_Y + 1.35, 0, 'white'], [-46, 103.6, TOWN_Y + 0.9, 1.2, 'grey']];
function buildCats() {
  const pal = { ginger: [0xe39a4f, 0xf6e3c6], calico: [0xf3efe6, 0xd98a3e, 0x2a2420], black: [0x232022, 0x2c292b], white: [0xf4f2ec, 0xe9e4da], grey: [0x8d8f93, 0xb9bbbf] };
  for (const [x, z, y, rot, kind] of CAT_SPOTS) {
    const cols = pal[kind].map(h => lin(h)), body = new Geo('paint'), head = new Geo('paint'), tail = new Geo('paint');
    const patch = ny => kind === 'calico' ? (hash2(Math.floor(ny * 3 + 5), 7) > 0.5 ? cols[1] : cols[2]) : kind === 'ginger' ? (ny < -0.2 ? cols[1] : cols[0]) : cols[0];
    body.sphere(0, 0.15, 0, 0.17, 0.15, 0.27, 12, 9, cols[0], { colf: ny => kind === 'calico' ? (ny > 0.3 ? patch(ny) : cols[0]) : patch(ny) });
    for (const sx of [-0.08, 0.08]) body.sphere(sx, 0.05, 0.17, 0.05, 0.05, 0.07, 6, 5, kind === 'ginger' ? cols[1] : cols[0]);
    head.sphere(0, 0, 0, 0.12, 0.105, 0.11, 12, 9, cols[0], { colf: ny => kind === 'calico' && ny > 0.4 ? cols[2] : kind === 'ginger' && ny < -0.3 ? cols[1] : cols[0] });
    for (const sx of [-1, 1]) { head.tube([[sx * 0.06, 0.06, -0.01], [sx * 0.085, 0.17, 0.0]], 0.045, 0.004, 5, kind === 'calico' ? cols[2] : cols[0], { capTop: true }); head.sphere(sx * 0.045, 0.02, 0.095, 0.017, 0.02, 0.01, 6, 4, lin(kind === 'black' ? 0xd8c040 : 0x2a2a20)); }
    head.sphere(0, -0.025, 0.107, 0.012, 0.01, 0.008, 5, 4, lin(0xd88a8a));
    const tp = []; for (let i = 0; i <= 8; i++) { const t = i / 8; tp.push([0.12 * Math.sin(t * 2.2), 0.05 + 0.18 * t * t, -0.02 - 0.28 * t]); }
    tail.tube(tp, 0.035, 0.025, 6, kind === 'ginger' ? cols[0] : kind === 'calico' ? cols[2] : cols[0], { capTop: true });
    const grp = new THREE.Group(), mb = new THREE.Mesh(body.build(), MAT.paint), mh = new THREE.Mesh(head.build(), MAT.paint), mt = new THREE.Mesh(tail.build(), MAT.paint);
    mh.position.set(0, 0.32, 0.2); mt.position.set(0, 0.1, -0.22);
    for (const m of [mb, mh, mt]) { m.castShadow = true; grp.add(m); }
    grp.position.set(x, y, z); grp.rotation.y = rot; scene.add(grp);
    const cat = { grp, head: mh, tail: mt, x, y, z, rot, kind, id: kind + Math.round(x), ph: rnd(0, 6) };
    CATS.push(cat);
    INTER.push({ x, y: y + 0.3, z, r: 1.5, label: '摸摸猫咪', act: () => petCat(cat) });
    circColl(x, z, 0.25, y - 1, y + 0.4);
  }
}
function petCat(cat) {
  sfx.meow(cat.x, cat.y + 0.3, cat.z); cat.happy = 2.5;
  if (!SAVE.cats[cat.id]) { SAVE.cats[cat.id] = 1; saveProgress(); toast(`喵～ 认识了一只${{ ginger: '橘猫', calico: '三花猫', black: '黑猫', white: '白猫', grey: '灰猫' }[cat.kind]} · ${Object.keys(SAVE.cats).length}/${CATS.length}`); }
  else toast('喵～（猫咪眯起了眼睛）', 2200);
  const p = new THREE.Vector3(cat.x, cat.y + 0.6, cat.z).project(camera);
  for (let i = 0; i < 4; i++) { const h = document.createElement('b'); h.textContent = '♥'; h.style.left = ((p.x * 0.5 + 0.5) * innerWidth + rnd(-30, 30)) + 'px'; h.style.top = ((-p.y * 0.5 + 0.5) * innerHeight + rnd(-10, 10)) + 'px'; h.style.animationDelay = (i * 0.15) + 's'; $('hearts').appendChild(h); setTimeout(() => h.remove(), 2000); }
}
function updateCats(dt) {
  for (const c of CATS) {
    c.ph += dt * (c.happy > 0 ? 6 : 1.6); if (c.happy > 0) c.happy -= dt;
    c.tail.rotation.y = Math.sin(c.ph) * (c.happy > 0 ? 0.6 : 0.25);
    const dx = camera.position.x - c.x, dz = camera.position.z - c.z, d = Math.hypot(dx, dz);
    let target = 0;
    if (d < 7) { target = Math.atan2(dx, dz) - c.rot; target = Math.atan2(Math.sin(target), Math.cos(target)); target = clamp(target, -1.1, 1.1); }
    c.head.rotation.y += (target - c.head.rotation.y) * (1 - Math.exp(-dt * 4));
    c.head.rotation.z = c.happy > 0 ? Math.sin(c.ph * 0.7) * 0.15 : 0;
  }
}
// ============================================================ train & crossing update
function updateTrain(dt) {
  const R = TRAIN, a = 0.9, vmax = 12.5;
  if (R.state === 'wait') { R.t -= dt; if (R.t <= 0) { R.dir *= -1; R.x = -R.dir * 950; R.v = 0; R.state = 'run'; R.stopped = false; AUD.hornDone = false; } }
  else if (R.state === 'dwell') { R.t -= dt; if (R.t <= 0) R.state = 'run'; }
  else {
    const toStop = (R.stopX - R.x) * R.dir;
    if (!R.stopped && toStop > 0) {
      if (toStop <= R.v * R.v / (2 * a) + 0.4) R.v = Math.max(0.5, R.v - a * dt * 1.1); else R.v = Math.min(vmax, R.v + a * dt);
      if (toStop < 0.3) { R.v = 0; R.stopped = true; R.state = 'dwell'; R.t = 16; }
    } else R.v = Math.min(vmax, R.v + a * dt);
    const dx = R.v * R.dir * dt; R.x += dx; R.clack += Math.abs(dx);
    if (R.clack > 12.5) { R.clack = 0; if (AUD.ctx) sfx.clackPair(posAudio(R.x, RAIL_TOP, RAIL_Z, 30)); }
    const front = R.x + R.dir * R.len / 2;
    if (!AUD.hornDone && AUD.ctx && (0 - front) * R.dir < 230 && (0 - front) * R.dir > 150) { AUD.hornDone = true; sfx.horn(posAudio(front, RAIL_TOP + 2, RAIL_Z, 60)); }
    if (Math.abs(R.x) > 960) { R.state = 'wait'; R.t = rnd(16, 30); }
  }
  R.g.position.x = R.x;
  const fwd = R.dir > 0;
  R.matA.emissive.setHex(fwd ? 0xffffff : 0xff2020); R.matA.emissiveIntensity = fwd ? 3.5 : 2;
  R.matB.emissive.setHex(fwd ? 0xff2020 : 0xffffff); R.matB.emissiveIntensity = fwd ? 2 : 3.5;
  R.light.x = R.x + R.dir * (R.len / 2 + 3); R.light.I = R.state === 'wait' ? 0 : 16 * Math.max(0.15, TOD.lightsOn);
}
function updateCrossing(dt) {
  const R = TRAIN, front = R.x + R.dir * R.len / 2, rear = R.x - R.dir * R.len / 2;
  const ahead = (0 - front) * R.dir, overlap = Math.min(front, rear) < 9 && Math.max(front, rear) > -9;
  XING.active = R.state !== 'wait' && ((ahead > -9 && ahead < 170) || overlap);
  const down = XING.active && (ahead < 150 || overlap) ? 1 : 0;
  XING.armT = clamp(XING.armT + clamp(down - XING.armT, -dt / 4, dt / 4), 0, 1);
  const s = XING.armT * XING.armT * (3 - 2 * XING.armT), ang = lerp(1.45, 0, s);
  for (const arm of XING.arms) arm.rotation.z = ang;
  XING.flash += dt; const ph = Math.floor(XING.flash / 0.42) % 2;
  XING.lampA.emissiveIntensity = XING.active && ph === 0 ? 7 : 0; XING.lampB.emissiveIntensity = XING.active && ph === 1 ? 7 : 0;
  for (const L of LIGHTS) if (L.xing) L.I = XING.active ? 3.5 : 0;
}
// ============================================================ wind
const WIND = { a: 0.7, s: 0.5, gust: 0 };
function updateWind(dt) {
  const t = U.time.value;
  WIND.a = 0.7 + 0.5 * Math.sin(t * 0.013) + 0.2 * Math.sin(t * 0.051);
  const base = 0.28 + 0.22 * (Math.sin(t * 0.09) * 0.5 + 0.5) + 0.1 * Math.sin(t * 0.37);
  if (WIND.gust <= 0 && chance(dt * 0.06)) WIND.gust = rnd(3, 6);
  let g = 0; if (WIND.gust > 0) { WIND.gust -= dt; g = Math.sin(Math.min(1, WIND.gust / 4) * Math.PI) * 0.55; }
  WIND.s += (base + g - WIND.s) * (1 - Math.exp(-dt * 1.5));
  U.wind.value.set(Math.cos(WIND.a), Math.sin(WIND.a), WIND.s, g);
}
// ============================================================ HUD
function buildCompass() {
  const strip = $('cstrip'), names = { 0: '北', 90: '东', 180: '南', 270: '西' };
  let html = '';
  for (let rep = -1; rep <= 1; rep++) for (let a = 0; a < 360; a += 15) {
    const x = (a + rep * 360) * 3, n = names[a];
    html += n ? `<span class="${a === 0 ? 'n' : ''}" style="left:${x}px">${n}</span>` : `<span class="t" style="left:${x}px">${a % 45 ? '·' : '|'}</span>`;
  }
  strip.innerHTML = html;
}
let hudTick = 0;
function updateHUD() {
  const az = ((-PL.yaw / DEG) % 360 + 360) % 360, w = $('compass').clientWidth;
  $('cstrip').style.transform = `translateX(${w / 2 - az * 3}px)`;
  if (++hudTick % 15) return;
  const h = Math.floor(TOD.hour), m = Math.floor((TOD.hour - h) * 60);
  $('clkT').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const phase = TOD.elev > 12 ? '晴' : TOD.elev > 0 ? (TOD.hour < 12 ? '清晨' : '黄昏') : TOD.elev > -8 ? '薄暮' : '夜樱';
  let tag = TOD.mode === 'real' ? (Math.abs(TOD.offset) < 0.01 ? '与现实同步' : '快进 ' + (TOD.offset > 0 ? '+' : '') + TOD.offset.toFixed(1) + 'h') : '自定义时刻';
  if (TOD.sitBoost) tag = '时光流逝中…';
  $('clkS').textContent = phase + ' · ' + tag;
}
// ============================================================ map & stamp book
function drawMap() {
  const cv = $('mapc'), g = cv.getContext('2d'), W = cv.width, S = W / 470, X = x => (x + 235) * S, Z = z => (z + 270) * S;
  g.fillStyle = '#ece3d0'; g.fillRect(0, 0, W, W);
  g.fillStyle = '#c9d6b2'; g.fillRect(0, 0, W, Z(-114)); g.fillRect(0, 0, X(-232), Z(20)); g.fillRect(X(232), 0, W, Z(20));
  g.fillStyle = '#ece3d0'; g.fillRect(X(RIVER_X - 30), Z(-240), 60 * S, 130 * S);
  g.fillStyle = '#e8dcc4'; g.fillRect(X(-55), Z(-218), 95 * S, 76 * S); g.fillRect(X(-98), Z(-200), 43 * S, 45 * S);
  g.fillStyle = '#a9cfe0'; g.beginPath(); g.moveTo(0, Z(122)); for (let x = -235; x <= 235; x += 5) g.lineTo(X(x), Z(shoreZ(x))); g.lineTo(W, W); g.lineTo(0, W); g.fill();
  g.fillStyle = '#efe2c0'; g.beginPath(); g.moveTo(0, Z(104)); g.lineTo(W, Z(104)); for (let x = 235; x >= -235; x -= 5) g.lineTo(X(x), Z(shoreZ(x))); g.fill();
  g.fillStyle = '#fff'; g.strokeStyle = '#fff';
  for (const x of NS) g.fillRect(X(x - 3), Z(-108), 6 * S, 190 * S);
  for (const e of EW) g.fillRect(X(-188), Z(e.z - e.w / 2), 376 * S, e.w * S);
  g.fillRect(X(-11), Z(-108), 22 * S, 200 * S); g.fillRect(0, Z(90), W, 13 * S);
  g.fillStyle = '#e9b9c6'; g.fillRect(X(-3), Z(-100), 6 * S, 152 * S);
  g.fillStyle = '#7fb6cf'; g.fillRect(X(RIVER_X - 8), Z(RIVER_Z0), 16 * S, (RIVER_Z1 - RIVER_Z0) * S);
  g.fillStyle = '#f3c8d4'; for (const t of TREES) if (t.kind === 'sakura' || t.kind === 'weeping') { g.beginPath(); g.arc(X(t.x), Z(t.z), 2.2 * S, 0, TAU); g.fill(); }
  g.strokeStyle = '#333'; g.lineWidth = 3; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(0, Z(RAIL_Z)); g.lineTo(W, Z(RAIL_Z)); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#cf3b27'; g.fillRect(X(-11), Z(-183), 22 * S, 15 * S); g.fillRect(X(-6), Z(-206), 12 * S, 12 * S); g.fillRect(X(-84), Z(-187), 8 * S, 8 * S);
  g.fillStyle = '#ffffff'; g.fillRect(X(-4), Z(-142), 8 * S, 30 * S);
  g.font = `700 ${Math.round(13 * S / 1.5)}px ${FONT_SERIF}`; g.textAlign = 'center'; g.fillStyle = '#5a4a3a';
  for (const [t, x, z] of [['八幡宮', 0, -190], ['五重塔', -80, -170], ['桜川', RIVER_X + 18, -150], ['桜町駅', 38, 76], ['さくら浜', -60, 118], ['相模の海', 120, 150], ['公園', -95, 40], ['商店街', -120, 14]]) g.fillText(t, X(x), Z(z));
  for (const s of STAMPS) {
    const got = SAVE.stamps[s.id]; g.beginPath(); g.arc(X(s.x), Z(s.z), 9, 0, TAU); g.fillStyle = got ? '#cf3b27' : 'rgba(207,59,39,0.25)'; g.fill();
    g.strokeStyle = '#cf3b27'; g.lineWidth = 2; g.stroke(); g.fillStyle = got ? '#fff' : '#cf3b27'; g.font = `900 10px ${FONT_SERIF}`; g.textBaseline = 'middle'; g.fillText(s.seal[0], X(s.x), Z(s.z) + 0.5);
  }
  g.save(); g.translate(X(PL.pos.x), Z(PL.pos.z)); g.rotate(-PL.yaw); g.fillStyle = '#1d1a16'; g.beginPath(); g.moveTo(0, -13); g.lineTo(8, 9); g.lineTo(0, 4); g.lineTo(-8, 9); g.closePath(); g.fill(); g.restore();
}
function openBook() {
  const box = $('stamps'); box.innerHTML = '';
  for (const s of STAMPS) {
    const got = !!SAVE.stamps[s.id], d = document.createElement('div'); d.className = 'stamp' + (got ? ' got' : '');
    const c = document.createElement('div'); c.className = 'c'; c.textContent = got ? s.seal : '?';
    const n = document.createElement('div'); n.className = 'n'; n.textContent = s.jp;
    const z = document.createElement('div'); z.className = 'z'; z.textContent = s.cn;
    d.append(c, n, z); box.appendChild(d);
  }
  const st = $('stats'); st.innerHTML = '';
  for (const [k, v] of [['印章', Object.keys(SAVE.stamps).length + '/12'], ['猫咪', Object.keys(SAVE.cats).length + '/' + CATS.length], ['饮料', SAVE.drinks], ['签', SAVE.fortunes], ['绘马', (SAVE.wishes || []).length], ['照片', SAVE.photos.length], ['打招呼', SAVE.greets || 0]]) { const s = document.createElement('span'); s.textContent = k + ' '; const b = document.createElement('b'); b.textContent = v; s.appendChild(b); st.appendChild(s); }
  const al = $('album'); al.innerHTML = '';
  for (const p of SAVE.photos) { const im = document.createElement('img'); im.src = p; im.alt = '照片'; im.onclick = () => { $('photoI').src = p; closeModal('book', true); openModal('photo'); }; al.appendChild(im); }
  drawMap(); openModal('book');
}
// ============================================================ modal & state management
let STATE = 'loading', OPEN = null;
function openModal(id) {
  if (OPEN && OPEN !== id) $(OPEN).classList.add('hidden');
  OPEN = id; $(id).classList.remove('hidden');
  if (STATE === 'play') STATE = 'modal';
  if (document.pointerLockElement) document.exitPointerLock();
  for (const k in KEYIN) KEYIN[k] = false;
}
function closeModal(id, keep) {
  $(id || OPEN).classList.add('hidden'); OPEN = null;
  if (!keep && (STATE === 'modal' || STATE === 'pause')) { STATE = 'play'; lockPointer(); }
}
function lockPointer() { if (isTouch) return; try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
function openPause() {
  syncSettingsUI(); openModal('pause'); STATE = 'pause';
}
function syncSettingsUI() {
  for (const b of document.querySelectorAll('#qseg2 button, #qseg button')) b.classList.toggle('on', b.dataset.q === SETTINGS.quality);
  for (const b of document.querySelectorAll('#tseg button')) b.classList.toggle('on', b.dataset.t === TOD.mode);
  for (const b of document.querySelectorAll('#sseg button')) b.classList.toggle('on', +b.dataset.s === TOD.speed);
  $('hourR').value = TOD.hour; $('hourV').textContent = fmtHour(TOD.hour);
  $('hourRow').style.opacity = TOD.mode === 'free' ? 1 : 0.45; $('speedRow').style.opacity = TOD.mode === 'free' ? 1 : 0.45;
  $('fovR').value = SETTINGS.fov; $('fovV').textContent = SETTINGS.fov + '°'; $('sensR').value = SETTINGS.sens; $('musR').value = SETTINGS.musVol; $('sfxR').value = SETTINGS.sfxVol; $('dynR').checked = SETTINGS.dyn;
}
const fmtHour = h => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
function setQuality(q, auto) {
  SETTINGS.quality = q; Q = QUALITY[q]; saveSettings(); void auto;
  DYN.max = Math.min(devicePixelRatio, Q.pr); DYN.pr = DYN.max; renderer.setPixelRatio(DYN.pr);
  sun.shadow.mapSize.set(Q.shadow, Q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  const sc = sun.shadow.camera; sc.left = -Q.sdist; sc.right = Q.sdist; sc.top = Q.sdist; sc.bottom = -Q.sdist; sc.updateProjectionMatrix();
  GRASS.mesh.geometry.instanceCount = Q.grass; PETALS.mesh.geometry.instanceCount = Q.petals;
  for (const k of ['blossom', 'pine', 'leaf']) if (MAT[k]) { MAT[k].alphaToCoverage = Q.msaa > 0; MAT[k].needsUpdate = true; }
  setupComposer(); resizeAll(); syncSettingsUI();
}
const TIME_PRESETS = [['real', '与现实同步'], [6.2, '清晨'], [12.5, '正午'], [DIAMOND.hour, '黄昏 · 钻石富士（去富士見台看）'], [20.5, '夜樱']];
let timeIdx = 0;
function cycleTime() {
  timeIdx = (timeIdx + 1) % TIME_PRESETS.length; const [h, name] = TIME_PRESETS[timeIdx];
  const diamond = h === DIAMOND.hour;
  if (h === 'real') { TOD.mode = 'real'; TOD.offset = 0; } else { TOD.mode = 'free'; TOD.hour = h; TOD.speed = diamond ? 0 : 1; }
  updateTOD(0, true); syncSettingsUI();
  toast('时刻：' + name + (h === 'real' ? '' : ' ' + fmtHour(h)) + (diamond ? ' · 时间已静止，慢慢走过去（可在设置里恢复流速）' : ''), diamond ? 4200 : 2500);
}
// photos
function takePhoto() {
  POST.composer.render(0.016);
  let url; try { url = canvas.toDataURL('image/jpeg', 0.92); } catch (e) { toast('拍照失败：浏览器不允许读取画面'); return; }
  sfx.shutter(); const fl = $('flash'); fl.style.transition = 'none'; fl.style.opacity = '0.85'; requestAnimationFrame(() => { fl.style.transition = 'opacity .6s'; fl.style.opacity = '0'; });
  SAVE.photos.unshift(url); if (SAVE.photos.length > 12) SAVE.photos.pop();
  $('photoI').src = url; setTimeout(() => openModal('photo'), 250);
}
function copyPhoto() {
  const src = $('photoI').src;
  const png = (async () => { const img = new Image(); img.src = src; await img.decode(); const c = mkCanvas(img.width, img.height); c.getContext('2d').drawImage(img, 0, 0); return await new Promise(r => c.toBlob(r, 'image/png')); })();
  const fail = () => toast(isTouch ? '无法复制：长按图片，选择「拷贝」或「存储到照片」' : '无法复制：请在图片上右键「图片另存为」', 3200);
  let done = false; const t = setTimeout(() => { if (!done) { done = true; fail(); } }, 5000);
  const fin = ok => { if (done) return; done = true; clearTimeout(t); if (ok) toast('已复制到剪贴板', 2200); else fail(); };
  try { navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]).then(() => fin(true), () => fin(false)); } catch (e) { fin(false); }
}
// ============================================================ title camera
const SHOTS = [
  { a: [67.5, 5.3, -66], b: [68.5, 5.6, -22], la: [84, 4.8, -40], lb: [86, 4.8, 12], dur: 14 },
  { a: [-12, 5.6, 72], b: [-5, 6.0, 79], la: [4, 4.6, 100], lb: [12, 4.6, 130], dur: 13 },
  { a: [0, 6.0, -96], b: [0, 17.5, -125], la: [0, 15, -138], lb: [0, 28, -175], dur: 13 },
  { a: [-44, 27.2, -170], b: [-49, 27.4, -182], la: [-88, 32, -166], lb: [VIEW_EYE.x + Math.sin(FUJI_AZ) * 400, 27 + 400 * Math.tan(8 * DEG), VIEW_EYE.z + Math.cos(FUJI_AZ) * 400], dur: 14 },
  { a: [-2.2, 5.5, 40], b: [-1.6, 5.6, -10], la: [0, 5.5, 10], lb: [0, 8, -60], dur: 13 },
];
const TITLE = { i: 0, t: 0 };
const _ta = new THREE.Vector3(), _tb = new THREE.Vector3();
function titleCam(dt) {
  const s = SHOTS[TITLE.i]; TITLE.t += dt;
  if (TITLE.t > s.dur) { TITLE.t = 0; TITLE.i = (TITLE.i + 1) % SHOTS.length; return titleCam(0); }
  const u = TITLE.t / s.dur, e = u * u * (3 - 2 * u) * 0.6 + u * 0.4;
  camera.position.set(lerp(s.a[0], s.b[0], e), lerp(s.a[1], s.b[1], e), lerp(s.a[2], s.b[2], e));
  _ta.set(lerp(s.la[0], s.lb[0], e), lerp(s.la[1], s.lb[1], e), lerp(s.la[2], s.lb[2], e));
  camera.lookAt(_ta);
  POST.grade.uniforms.uFade.value = 1 - Math.min(smoothstep(0, 1.0, TITLE.t), smoothstep(s.dur, s.dur - 1.0, TITLE.t));
}
// ============================================================ dynamic resolution
const DYN = { pr: 1, max: 1, min: 0.6, acc: 0, n: 0, t: 0, lowered: 0, prevAvg: 0, prevPr: 1, hold: 0 };
// first visit: the title screen times a few seconds of rendering and settles on a quality level by itself
const AQ = { t: 0, acc: 0, n: 0, dir: 0, seen: {}, done: false };
const QORDER = ['low', 'medium', 'high', 'ultra'];
function autoQualityTick(dt) {
  if (AQ.done) return;
  if (!SETTINGS.autoQ) { AQ.done = true; return; }
  AQ.t += dt; if (AQ.t < 1.5) return;
  AQ.acc += dt; AQ.n++; if (AQ.t < 5) return;
  const avg = AQ.acc / AQ.n, q = SETTINGS.quality, i = QORDER.indexOf(q); AQ.t = 0; AQ.acc = 0; AQ.n = 0; AQ.seen[q] = avg;
  if (avg > 0.026 && i > 0 && AQ.dir <= 0) { AQ.dir = -1; setQuality(QORDER[i - 1], true); return; }      // under ~38 fps: one step down
  if (avg < 0.0176 && i < 2 && AQ.dir >= 0 && AQ.seen[QORDER[i + 1]] === undefined) { AQ.dir = 1; setQuality(QORDER[i + 1], true); return; } // smooth: try one step up (never picks 极致 by itself)
  if (AQ.dir > 0 && avg > 0.0215 && i > 0) setQuality(QORDER[i - 1], true);                                  // the step up was too much: back
  AQ.done = true; SETTINGS.autoQ = false; saveSettings();
  const n = $('clockNote'); if (n && STATE === 'title') { const names = { low: '流畅', medium: '标准', high: '高', ultra: '极致' }; n.textContent = `已按这台设备的性能选好画质：${names[SETTINGS.quality]}（随时可以改）。 ` + n.textContent; }
}
function perf(dt) {
  if (!SETTINGS.dyn || STATE === 'loading' || (STATE === 'title' && !AQ.done)) return;
  DYN.acc += dt; DYN.n++; DYN.t += dt;
  if (DYN.t < 2) return;
  const avg = DYN.acc / DYN.n; DYN.acc = 0; DYN.n = 0; DYN.t = 0;
  let pr = DYN.pr;
  DYN.hold = Math.max(0, DYN.hold - 2);
  if (DYN.lowered && avg > DYN.prevAvg * 0.93) {
    // fewer pixels did not help (a 30 fps Low Power Mode cap, or the CPU is the bottleneck): put the sharpness back and wait
    pr = DYN.prevPr; DYN.hold = 30; DYN.lowered = 0;
  } else {
    DYN.lowered = 0;
    if (avg > 0.0235 && pr > DYN.max * 0.55 && !DYN.hold) { DYN.prevAvg = avg; DYN.prevPr = pr; DYN.lowered = 1; pr = Math.max(DYN.max * 0.55, pr - 0.15); }
    else if (avg < 0.0176 && pr < DYN.max) pr = Math.min(DYN.max, pr + 0.08);
  }
  if (Math.abs(pr - DYN.pr) > 0.01) { DYN.pr = pr; renderer.setPixelRatio(pr); resizeAll(); }
}
// ============================================================ input
function bindInput() {
  addEventListener('keydown', e => {
    if (OPEN === 'ema' && e.target === $('emaT')) { if (e.key === 'Enter') { e.preventDefault(); $('emaOk').click(); } if (e.key === 'Escape') closeModal('ema'); return; }
    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (STATE === 'title' && (e.code === 'Enter' || e.code === 'Space')) { startGame(); return; }
    if (e.code === 'Tab') { if (OPEN === 'book') closeModal('book'); else if (STATE === 'play' || STATE === 'modal') { if (OPEN) closeModal(OPEN, true); openBook(); } return; }
    if (OPEN && (e.code === 'Escape' || e.code === 'KeyE') && OPEN !== 'pause') { closeModal(OPEN); return; }
    if (STATE !== 'play') return;
    KEYIN[e.code] = true;
    if (e.repeat) return;
    if (e.code === 'KeyE') doInteract();
    else if (e.code === 'Space') PL.jumpQ = true;
    else if (e.code === 'KeyT') cycleTime();
    else if (e.code === 'KeyP') takePhoto();
    else if (e.code === 'KeyH') $('hud').classList.toggle('hidden');
    else if (e.code === 'KeyM') { SETTINGS.music = !SETTINGS.music; saveSettings(); sfx.musicOn(SETTINGS.music); toast(SETTINGS.music ? '音乐：开' : '音乐：关', 1500); }
    else if (e.code === 'KeyF') toggleFS();
  });
  addEventListener('keyup', e => { KEYIN[e.code] = false; });
  addEventListener('blur', () => { for (const k in KEYIN) KEYIN[k] = false; });
  addEventListener('mousemove', e => {
    if (STATE !== 'play') return;
    if (LOOK.locked || LOOK.drag) {
      const s = LOOK.sens * SETTINGS.sens * (LOOK.locked ? 1 : 1.6);
      PL.yaw -= e.movementX * s; PL.pitch = clamp(PL.pitch - e.movementY * s, -1.45, 1.45);
    }
  });
  canvas.addEventListener('mousedown', e => { if (STATE === 'play' && !LOOK.locked) { LOOK.drag = true; lockPointer(); } });
  addEventListener('mouseup', () => { LOOK.drag = false; });
  document.addEventListener('pointerlockchange', () => {
    LOOK.locked = document.pointerLockElement === canvas;
    if (!LOOK.locked && STATE === 'play' && !OPEN) openPause();
  });
  addEventListener('resize', () => resizeAll());
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => closeModal(b.dataset.close)));
  $('startBtn').addEventListener('click', startGame);
  for (const seg of ['#qseg', '#qseg2']) document.querySelectorAll(seg + ' button').forEach(b => b.addEventListener('click', () => { SETTINGS.autoQ = false; AQ.done = true; setQuality(b.dataset.q); sfx.ui(); }));
  document.querySelectorAll('#tseg button').forEach(b => b.addEventListener('click', () => { TOD.mode = b.dataset.t; if (TOD.mode === 'real') TOD.offset = 0; updateTOD(0, true); syncSettingsUI(); }));
  document.querySelectorAll('#sseg button').forEach(b => b.addEventListener('click', () => { TOD.speed = +b.dataset.s; syncSettingsUI(); }));
  $('hourR').addEventListener('input', () => { TOD.mode = 'free'; TOD.hour = +$('hourR').value; updateTOD(0, true); syncSettingsUI(); });
  $('fovR').addEventListener('input', () => { SETTINGS.fov = +$('fovR').value; applyFov(); $('fovV').textContent = SETTINGS.fov + '°'; saveSettings(); });
  $('sensR').addEventListener('input', () => { SETTINGS.sens = +$('sensR').value; saveSettings(); });
  $('musR').addEventListener('input', () => { SETTINGS.musVol = +$('musR').value; saveSettings(); sfx.musicOn(SETTINGS.music); });
  $('sfxR').addEventListener('input', () => { SETTINGS.sfxVol = +$('sfxR').value; saveSettings(); if (AUD.sfxBus) AUD.sfxBus.gain.value = SETTINGS.sfxVol; });
  $('dynR').addEventListener('change', () => { SETTINGS.dyn = $('dynR').checked; saveSettings(); if (!SETTINGS.dyn) { DYN.pr = DYN.max; renderer.setPixelRatio(DYN.pr); resizeAll(); } });
  $('resumeBtn').addEventListener('click', () => { audioWake(); closeModal('pause'); });
  $('fsBtn').addEventListener('click', toggleFS);
  $('titleBtn').addEventListener('click', () => { closeModal('pause', true); STATE = 'title'; $('hud').classList.add('hidden'); $('title').classList.remove('hidden'); $('title').style.opacity = 1; TITLE.t = 0; });
  $('emaOk').addEventListener('click', () => { const t = $('emaT').value.trim(); if (!t) { $('emaT').focus(); return; } SAVE.wishes = (SAVE.wishes || []).concat([t]).slice(-24); saveProgress(); hangEma(t); closeModal('ema'); });
  $('copyBtn').addEventListener('click', copyPhoto); $('shareBtn').addEventListener('click', sharePhoto);
  $('optReal').addEventListener('change', () => { SETTINGS.real = $('optReal').checked; saveSettings(); TOD.mode = SETTINGS.real ? 'real' : 'free'; if (!SETTINGS.real) TOD.hour = 17.4; updateTOD(0, true); updateClockNote(); });
  $('optMusic').addEventListener('change', () => { SETTINGS.music = $('optMusic').checked; saveSettings(); sfx.musicOn(SETTINGS.music); });
  if (isTouch) bindTouch();
  // leaving the tab/app: pause, and let the audio sleep
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    if (STATE === 'play' && !OPEN) openPause();
    try { if (AUD.ctx && AUD.ctx.state === 'running') AUD.ctx.suspend(); } catch (e) { }
  });
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    const order = ['low', 'medium', 'high', 'ultra'], i = order.indexOf(SETTINGS.quality);
    if (i > 0) { SETTINGS.quality = order[i - 1]; SETTINGS.autoQ = false; saveSettings(); }
    showFatal('画面被系统回收了（通常是设备内存不够）。画质已经自动降了一档，点下面重新载入就好。');
  });
}
function showFatal(msg) {
  if ($('fatal')) return;
  const d = document.createElement('div'); d.id = 'fatal';
  d.style.cssText = 'position:fixed;inset:0;z-index:60;display:grid;place-items:center;background:rgba(11,16,32,.92);color:#f7f2e8;text-align:center;padding:24px';
  const box = document.createElement('div'); box.style.maxWidth = '30em';
  const p = document.createElement('p'); p.textContent = msg; p.style.cssText = 'font-size:16px;line-height:1.8;margin:0 0 20px';
  const b = document.createElement('button'); b.className = 'go'; b.textContent = '重新载入'; b.onclick = () => location.reload();
  box.append(p, b); d.append(box); document.body.append(d);
}
function toggleFS() {
  const d = document, el = d.documentElement, cur = d.fullscreenElement || d.webkitFullscreenElement;
  try {
    if (cur) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
    const f = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!f) { toast(isTouch ? '这里不能全屏：可以在 Safari 里打开，再点分享 →「添加到主屏幕」' : '此环境不允许全屏', 3200); return; }
    const p = f.call(el); if (p && p.catch) p.catch(() => toast('此环境不允许全屏', 2000));
  } catch (e) { toast('此环境不允许全屏', 2000); }
}
function updateClockNote() {
  const h = realHour();
  $('clockNote').textContent = SETTINGS.real ? `现在是你的本地时间 ${fmtHour(h)}，小镇正处于${sunAt(h, _v2) > 6 ? '白天' : sunAt(h, _v2) > -6 ? '黄昏' : '夜晚（灯笼已点亮）'}。` : (isTouch ? '已关闭现实同步：从傍晚开始，可在游戏中点「时刻」切换。' : '已关闭现实同步：从傍晚开始，可在游戏中按 T 切换时刻。');
}
function startGame() {
  if (STATE !== 'title') return;
  audioInit(); sfx.ui();
  STATE = 'play'; $('title').style.opacity = 0; setTimeout(() => $('title').classList.add('hidden'), 800);
  $('hud').classList.remove('hidden'); if (isTouch) { $('touch').classList.remove('hidden'); layoutJoy(); TC.hintT = 12; if (!/iPhone|iPod/.test(UA)) enterFS(); }
  POST.grade.uniforms.uFade.value = 0;
  PL.pos.set(66.4, TOWN_Y, 4); PL.yaw = 0.12; PL.pitch = 0.02; PL.vel.set(0, 0, 0);
  lockPointer(); hudTick = 14; updateHUD();
  setTimeout(() => showBanner('桜町', 'さくらまち · 欢迎来到樱花小镇'), 700);
  setTimeout(() => toast(isTouch ? '沿着河边的樱花走走吧。左上角「地图」里有印章册。' : '沿着河边的樱花走走吧。按 Tab 打开地图与印章册。'), 2600);
}

// ============================================================ main loop
let lastT = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.0005, (now - lastT) / 1000)); lastT = now;
  U.time.value += dt;
  updateWind(dt);
  if (TOD.sitBoost) { if (TOD.mode === 'real') TOD.offset += dt * 240 / 3600; else TOD.hour += dt * 240 / 3600; }
  updateTOD(dt);
  if (STATE === 'title') { titleCam(dt); autoQualityTick(dt); }
  else if (STATE === 'play') playerUpdate(dt);
  touchUpdate(dt);
  camera.updateMatrixWorld();
  U.player.value.set(STATE === 'title' ? camera.position.x : PL.pos.x, 0, STATE === 'title' ? camera.position.z : PL.pos.z);
  U.sunV.value.copy(TOD.lightDir).transformDirection(camera.matrixWorldInverse);
  SKY.mesh.position.copy(camera.position);
  SEA.mesh.position.set(Math.round(camera.position.x / 50) * 50, 0, Math.round(camera.position.z / 50) * 50);
  RIVER.mat.uniforms.uTime.value = U.time.value; SEA.mat.uniforms.uTime.value = U.time.value;
  const pu = PETALS.mesh.material.uniforms; pu.uTime.value = U.time.value; pu.uWind.value.copy(U.wind.value); pu.uCam.value.copy(camera.position);
  updateTrain(dt); updateCrossing(dt); updateCats(dt); updatePeople(dt); updateTraffic(dt); updateBikes(); updateDetails(dt); updateBubbles(dt);
  LIGHTHOUSE.beam.rotation.y += dt * 0.55; LIGHTHOUSE.mat.opacity = TOD.lightsOn * 0.16;
  updateLightPool();
  if (STATE === 'play') { updateInteract(); updateStamps(dt); updateHUD(); }
  else if (bannerT > 0) updateStamps(dt);
  if (OPEN === 'book' && (hudTick++ % 10 === 0)) drawMap();
  audioUpdate(dt);
  updateShadowCam(); renderer.shadowMap.needsUpdate = true;
  renderReflection();
  updatePostUniforms(dt);
  POST.composer.render(dt);
  perf(dt);
}

// ============================================================ boot
async function init() {
  const prog = (p, t) => { $('ldfill').style.width = (p * 100).toFixed(0) + '%'; $('ldtext').textContent = t; };
  try {
    prog(0.03, '加载字体…');
    try { await Promise.race([Promise.all([document.fonts.load(`900 64px "Noto Serif JP"`, '桜町八幡宮和菓子喫茶'), document.fonts.load(`700 32px "Noto Sans SC"`, 'さくらマート止まれ')]), wait(2500)]); } catch (e) { }
    prog(0.08, '绘制纹理…'); await wait(20);
    makeBaseTextures(); await wait(5);
    makeFoliageTextures(); makeWindowAtlas(); makeSignAtlas(); makeMaterials();
    prog(0.22, '塑造地形…'); await wait(20);
    initZoneCanvases(); forestMask(); makeHeightTex();
    prog(0.3, '铺设街道…'); await wait(20);
    paintStreets();
    prog(0.36, '建造房屋与商店…'); await wait(20);
    buildTown(); buildPoles();
    prog(0.5, '神社、五重塔与河岸…'); await wait(20);
    buildDankazura(); buildRiver(); buildShrine();
    prog(0.6, '铁路、道口与海岸…'); await wait(20);
    buildRailway(); buildCoast(); buildPark(); buildProps();
    prog(0.68, '种下樱花…'); await wait(20);
    buildTrees(); buildForest();
    prog(0.78, '天空与水面…'); await wait(20);
    buildTerrain(); buildWires(); buildLanterns(); buildGrass(); buildPetals();
    PETALS.mesh.material.uniforms.uDetail.value = detailTex;
    buildSky(); buildFuji(); buildWater(); buildSea();
    setupLights(); setupLightPool();
    buildDetails(); finalizeBank(); buildCats(); buildCollGrid(); buildPeople(); buildTraffic(); restoreProgress(); buildCompass();
    prog(0.86, '编译着色器（第一次会稍慢）…'); await wait(20);
    DYN.max = Math.min(devicePixelRatio, Q.pr); DYN.pr = DYN.max; renderer.setPixelRatio(DYN.pr);
    setupComposer(); resizeAll();
    camera.position.set(67.5, 5.3, -66); camera.lookAt(84, 4.8, -40); camera.updateMatrixWorld();
    updateTOD(0, true);
    try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); } catch (e) { console.warn(e); }
    prog(1, '完成');
    bindInput(); updateClockNote(); syncSettingsUI();
    $('optReal').checked = SETTINGS.real; $('optMusic').checked = SETTINGS.music;
    if (!SETTINGS.real) { TOD.mode = 'free'; TOD.hour = 17.4; }
    STATE = 'title';
    $('title').classList.remove('hidden');
    requestAnimationFrame(t => { lastT = t; loop(t); });
    setTimeout(() => { $('loading').style.opacity = 0; setTimeout(() => $('loading').remove(), 900); }, 300);
    window.__sakura = { scene, camera, renderer, TOD, PL, TRAIN, POST, SAVE, Q, H, groundAt, updateTOD, FUJI, DIAMOND, FUJI_AZ, VIEW_EYE, fujiSil, INTER, PEOPLE, PVARS, CARS, CAR_ROUTES, KOI, FLYERS, NOBORI, SHOPFRONTS, canv: () => [zc, dc] };
  } catch (e) {
    console.error(e);
    $('ldtext').textContent = '加载失败：' + (e && e.message ? e.message : e);
    const w = $('ldwarn'); w.style.display = 'block'; w.textContent = '请尝试刷新页面，或在暂停菜单里选择更低的画质。';
  }
}
init();
