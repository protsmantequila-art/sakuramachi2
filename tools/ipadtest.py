import sys, time, json
from playwright.sync_api import sync_playwright
URL = 'http://127.0.0.1:8123/' + (sys.argv[1] if len(sys.argv) > 1 else 'ipad.html')
W, Hh = (1194, 834)
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
logs = []
def shot(pg, name): pg.screenshot(path=f'/tmp/ip_{name}.png'); print('shot', name)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--no-proxy-server'])
    ctx = b.new_context(viewport={'width': W, 'height': Hh}, device_scale_factor=1, has_touch=True, is_mobile=True, user_agent=UA)
    ctx.add_init_script("Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 });")
    pg = ctx.new_page()
    pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning') and 'GL Driver' not in m.text and 'GPU stall' not in m.text else None)
    pg.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
    cdp = ctx.new_cdp_session(pg)
    def touch(kind, pts): cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i} for (i, x, y) in pts]})
    pg.goto(URL, wait_until='domcontentloaded')
    for i in range(150):
        time.sleep(1)
        if pg.evaluate('() => !!window.__sakura'): break
    time.sleep(2)
    print('touch class:', pg.evaluate("() => document.documentElement.className"), '| quality:', pg.evaluate("() => JSON.parse(localStorage.getItem('sakuramachi.settings') || '{}').quality || 'default'"))
    shot(pg, 'title')
    # tap start
    bb = pg.locator('#startBtn').bounding_box(); cx, cy = bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2
    touch('touchStart', [(1, cx, cy)]); touch('touchEnd', [])
    time.sleep(0.6)
    # Chrome only synthesises the click from touch when the page is not prevented; tap again via playwright if needed
    st = pg.evaluate("() => document.getElementById('title').style.opacity")
    if st != '0': pg.tap('#startBtn')
    time.sleep(4)
    shot(pg, 'play')
    s0 = pg.evaluate("() => { const s = window.__sakura; return [s.PL.pos.x, s.PL.pos.z, s.PL.yaw]; }")
    # left thumb: push the stick forward and hold
    touch('touchStart', [(1, 200, 640)])
    for k in range(1, 6): touch('touchMove', [(1, 200, 640 - k * 14)]); time.sleep(0.1)
    time.sleep(1.5)
    shot(pg, 'stick')
    # right thumb at the same time: drag to look left
    touch('touchStart', [(1, 200, 570), (2, 900, 420)])
    for k in range(1, 8): touch('touchMove', [(1, 200, 570), (2, 900 - k * 25, 420)]); time.sleep(0.08)
    time.sleep(2.5)
    touch('touchEnd', [(1, 200, 570)]); touch('touchEnd', [])
    time.sleep(0.5)
    s1 = pg.evaluate("() => { const s = window.__sakura; return [s.PL.pos.x, s.PL.pos.z, s.PL.yaw]; }")
    print('moved', round(s1[0] - s0[0], 2), round(s1[1] - s0[1], 2), 'yaw', round(s1[2] - s0[2], 3))
    # hold at the rim → sprint
    touch('touchStart', [(1, 200, 640)]); touch('touchMove', [(1, 200, 560)]); time.sleep(2.0)
    print('sprint:', pg.evaluate("() => document.getElementById('joyK').className"))
    touch('touchEnd', [])
    # buttons
    def tapel(sel):
        bb = pg.locator(sel).bounding_box(); x, y = bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2
        touch('touchStart', [(5, x, y)]); touch('touchEnd', []); time.sleep(1.2)
    tapel('#tM'); shot(pg, 'book'); print('open:', pg.evaluate("() => [...document.querySelectorAll('.modal')].filter(m => !m.classList.contains('hidden')).map(m => m.id)"))
    pg.tap('#book .close'); time.sleep(1)
    tapel('#tC'); time.sleep(2); shot(pg, 'photo'); print('open:', pg.evaluate("() => [...document.querySelectorAll('.modal')].filter(m => !m.classList.contains('hidden')).map(m => m.id)"))
    pg.tap('#photo .close'); time.sleep(1)
    tapel('#tT'); time.sleep(1.5); shot(pg, 'time')
    tapel('#tP'); time.sleep(1); shot(pg, 'pause'); print('open:', pg.evaluate("() => [...document.querySelectorAll('.modal')].filter(m => !m.classList.contains('hidden')).map(m => m.id)"))
    pg.tap('#resumeBtn'); time.sleep(1)
    # walk near the shrine offering box to see the act button
    pg.evaluate("() => { const s = window.__sakura; s.PL.pos.set(0, s.groundAt(0, -160, 999), -160); s.PL.yaw = 0; s.PL.pitch = 0; }")
    time.sleep(4)
    print('act button:', pg.evaluate("() => [document.getElementById('tE').className, document.getElementById('tE').textContent, document.getElementById('promptT').textContent]"))
    shot(pg, 'act')
    # portrait
    pg.set_viewport_size({'width': Hh, 'height': W}); time.sleep(4); shot(pg, 'portrait')
    print('fov portrait', pg.evaluate("() => window.__sakura.camera.fov"))
    print('\n'.join(logs[-20:]))
    b.close()
