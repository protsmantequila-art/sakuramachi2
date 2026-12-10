
// ============================================================ touch controls (iPad edition & other tablets)
// left side: a stick that appears under the thumb (hold it at the rim to run); right side: drag to look around.
const TC = { joy: null, jx: 0, jy: 0, push: 0, rimT: 0, look: null, lx: 0, ly: 0, act: false, lbl: '', hintT: 12 };
function joyR() { return Math.round(clamp(Math.min(innerWidth, innerHeight) * 0.085, 50, 80)); }
function audioWake() { try { if (AUD.ctx && AUD.ctx.state !== 'running') { const p = AUD.ctx.resume(); if (p && p.catch) p.catch(() => { }); } } catch (e) { } }
function enterFS() {
  const d = document.documentElement, f = d.requestFullscreen || d.webkitRequestFullscreen;
  if (!f || document.fullscreenElement || document.webkitFullscreenElement) return;
  try { const p = f.call(d); if (p && p.catch) p.catch(() => { }); } catch (e) { }
}
function layoutJoy() {
  const R = joyR(), b = $('joyBase'), h = $('joyHint');
  b.style.width = b.style.height = 2 * R + 'px'; b.style.margin = -R + 'px 0 0 ' + -R + 'px';
  if (TC.joy === null) {
    const sl = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sal')) || 0, sb = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sab')) || 0;
    TC.hx = sl + R + 46; TC.hy = innerHeight - sb - R - 40;
    b.style.left = TC.hx + 'px'; b.style.top = TC.hy + 'px';
    h.style.left = TC.hx + 'px'; h.style.top = TC.hy + R + 10 + 'px';
  }
}
function bindTouch() {
  document.documentElement.classList.add('touch');
  const L = $('touch'), base = $('joyBase'), knob = $('joyK');
  const home = () => { base.classList.remove('on'); knob.style.transform = ''; knob.classList.remove('run'); TC.joy = null; TC.push = 0; TOUCH.mx = TOUCH.mz = 0; TOUCH.sprint = false; layoutJoy(); };
  const press = (id, fn) => {
    const b = $(id);
    b.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); b.classList.add('down'); audioWake(); fn(); }, { passive: false });
    const up = e => { e.stopPropagation(); b.classList.remove('down'); };
    b.addEventListener('touchend', up); b.addEventListener('touchcancel', up);
    b.addEventListener('click', fn);   // mouse / trackpad on an iPad with a keyboard case
  };
  L.addEventListener('touchstart', e => {
    e.preventDefault();
    if (STATE !== 'play') return;
    audioWake();
    for (const t of e.changedTouches) {
      if (t.target.closest && t.target.closest('.tb')) continue;
      if (TC.joy === null && t.clientX < innerWidth * 0.45) {
        TC.joy = t.identifier; TC.jx = t.clientX; TC.jy = t.clientY; TC.rimT = 0; TC.push = 0;   // rimT: when the thumb reached the rim (ms)
        base.classList.add('on'); base.style.left = TC.jx + 'px'; base.style.top = TC.jy + 'px';
        TC.hintT = Math.min(TC.hintT, 0);
      } else if (TC.look === null) { TC.look = t.identifier; TC.lx = t.clientX; TC.ly = t.clientY; }
    }
  }, { passive: false });
  L.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === TC.joy) {
        const R = joyR(); let dx = t.clientX - TC.jx, dy = t.clientY - TC.jy, l = Math.hypot(dx, dy);
        const lim = R * 1.3;
        if (l > lim) {   // a thumb that wandered past the rim drags the stick along
          const k = (l - lim) / l; TC.jx += dx * k; TC.jy += dy * k; dx -= dx * k; dy -= dy * k; l = lim;
          base.style.left = TC.jx + 'px'; base.style.top = TC.jy + 'px';
        }
        const m = Math.min(1, l / R), ux = l > 1e-3 ? dx / l : 0, uy = l > 1e-3 ? dy / l : 0;
        // small dead zone, then a soft curve so slow walking is easy
        const a = smoothstep(0.08, 1, m) * 0.35 + clamp((m - 0.08) / 0.92, 0, 1) * 0.65;
        TOUCH.mx = ux * a; TOUCH.mz = -uy * a; TC.push = l / R;
        knob.style.transform = `translate(calc(-50% + ${(ux * m * R * 0.78).toFixed(1)}px), calc(-50% + ${(uy * m * R * 0.78).toFixed(1)}px))`;
      } else if (t.identifier === TC.look) {
        if (STATE === 'play') {
          const k = 3.1 / Math.max(innerWidth, innerHeight) * SETTINGS.sens;
          PL.yaw -= (t.clientX - TC.lx) * k; PL.pitch = clamp(PL.pitch - (t.clientY - TC.ly) * k * 0.9, -1.4, 1.4);
        }
        TC.lx = t.clientX; TC.ly = t.clientY;
      }
    }
  }, { passive: false });
  const end = e => { for (const t of e.changedTouches) { if (t.identifier === TC.joy) home(); if (t.identifier === TC.look) TC.look = null; } };
  L.addEventListener('touchend', end); L.addEventListener('touchcancel', end);
  // a trackpad or mouse on the touch layer still looks around by dragging
  L.addEventListener('mousedown', e => { if (STATE === 'play' && !(e.target.closest && e.target.closest('.tb'))) LOOK.drag = true; });
  press('tJ', () => { if (STATE === 'play') PL.jumpQ = true; });
  press('tR', () => { TOUCH.run = !TOUCH.run; $('tR').classList.toggle('on', TOUCH.run); });
  press('tE', () => { if (STATE === 'play') doInteract(); });
  press('tM', () => { if (STATE === 'play') openBook(); });
  press('tC', () => { if (STATE === 'play') takePhoto(); });
  press('tT', () => { if (STATE === 'play') cycleTime(); });
  press('tP', () => { if (STATE === 'play') openPause(); });
  // pinch / double-tap zoom and the iOS magnifier must never steal the game
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });
  document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
  document.addEventListener('touchstart', audioWake, { passive: true });
  addEventListener('orientationchange', () => setTimeout(() => { resizeAll(); layoutJoy(); }, 350));
  addEventListener('resize', layoutJoy);
  $('sensL').textContent = '视角灵敏度';
  $('photoNote').textContent = '长按图片可以「存储到照片」或拷贝。照片也会留在地图册的相册里。';
  layoutJoy();
}
function touchUpdate(dt) {
  if (!isTouch) return;
  // hold the stick at the rim for a moment → run (the 跑 button toggles running too)
  const now = performance.now();
  if (TC.joy !== null && TC.push > 0.96) { if (!TC.rimT) TC.rimT = now; } else TC.rimT = 0;
  const sp = !!TC.rimT && now - TC.rimT > 300;
  if (sp !== TOUCH.sprint) { TOUCH.sprint = sp; $('joyK').classList.toggle('run', sp); }
  const can = STATE === 'play' && (!!INTER_CUR || !!PL.sitting);
  if (can !== TC.act) { TC.act = can; $('tE').classList.toggle('on', can); }
  if (can) { const l = PL.sitting ? '起身' : '互动'; if (l !== TC.lbl) { TC.lbl = l; $('tE').textContent = l; } }
  if (TC.hintT > -1 && STATE === 'play') { TC.hintT -= dt; const h = $('joyHint'); const show = STATE === 'play' && TC.hintT > 0; if (h.classList.contains('hidden') === show) h.classList.toggle('hidden', !show); }
}
// photo out of the game: the artifact viewer's save (on iPad it opens the share sheet → 存储图像), else the browser's own share/download
let DL = null;
setTimeout(async () => { try { if (window.claude && window.claude.use) DL = await window.claude.use('downloads'); } catch (e) { DL = null; } }, 0);
function photoBlob(src) {
  const [head, b64] = src.split(','), mime = (head.match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
  const bin = atob(b64), arr = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const d = new Date(), p2 = n => String(n).padStart(2, '0');
  return { blob: new Blob([arr], { type: mime }), name: `sakuramachi-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.${mime === 'image/png' ? 'png' : 'jpg'}` };
}
function sharePhoto() {
  const src = $('photoI').src; if (!src || !src.startsWith('data:')) return;
  let f; try { f = photoBlob(src); } catch (e) { return; }
  const hint = () => toast(isTouch ? '这里不能直接保存：长按图片，选择「存储到照片」' : '这里不能直接保存：请在图片上右键「图片另存为」', 3600);
  if (DL) {
    DL.save({ filename: f.name, data: f.blob }).then(r => { if (r && r.status === 'saved') toast(isTouch ? '已交给系统保存（在分享面板里选「存储图像」）' : '已保存', 2600); }, e => {
      const c = e && e.code;
      if (c === 'declined') return;
      if (c === 'rate_limited') { toast('稍等一下再试', 2000); return; }
      hint();
    });
    return;
  }
  try {
    const file = new File([f.blob], f.name, { type: f.blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: '桜町' }).catch(e => { if (!e || e.name !== 'AbortError') hint(); }); return; }
  } catch (e) { }
  try { const a = document.createElement('a'); a.href = src; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); } catch (e) { }
  hint();
}
