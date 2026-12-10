import sys, time, json
from playwright.sync_api import sync_playwright
url = 'http://127.0.0.1:8123/index.html'
logs = []
VIEWS = json.loads(sys.argv[1])
W, H = (int(sys.argv[2]), int(sys.argv[3])) if len(sys.argv) > 3 else (960, 540)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--no-proxy-server'])
    pg = b.new_page(viewport={'width': W, 'height': H})
    pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning') and 'GL Driver' not in m.text and 'ERR_NAME' not in m.text and '404' not in m.text and 'parallel_shader' not in m.text else None)
    pg.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
    pg.goto(url, wait_until='domcontentloaded')
    for i in range(120):
        time.sleep(1)
        if pg.evaluate('() => !!window.__sakura'): break
    pg.click('#startBtn'); time.sleep(1.5)
    pg.evaluate("() => { document.getElementById('hud').classList.add('hidden'); }")
    for v in VIEWS:
        name, x, z, yaw, pitch, hour = v[:6]
        y = v[6] if len(v) > 6 else None
        pg.evaluate(f"() => {{ const s = window.__sakura; s.TOD.mode = {'\"real\"' if hour is None else '\"free\"'}; {'' if hour is None else f's.TOD.hour = {hour};'} s.PL.pos.set({x}, {y if y is not None else 'NaN'}, {z}); if (Number.isNaN(s.PL.pos.y)) s.PL.pos.y = s.groundAt({x}, {z}, 999); s.PL.vel.set(0, 0, 0); s.updateTOD(0, true); s.PL.yaw = {yaw}; s.PL.pitch = {pitch}; }}")
        time.sleep(4.0)
        pg.screenshot(path=f'/tmp/v_{name}.png'); print('shot', name, pg.evaluate("() => { const s = window.__sakura; return [s.PL.pos.x.toFixed(1), s.PL.pos.y.toFixed(2), s.PL.pos.z.toFixed(1), s.TOD.elev.toFixed(1)]; }"), flush=True)
    print('\n'.join(logs[-20:]))
    b.close()
