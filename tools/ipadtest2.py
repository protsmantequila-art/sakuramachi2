import sys, time
from playwright.sync_api import sync_playwright
UA_IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
def run(page_name, ipad):
    logs = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--no-proxy-server'])
        kw = dict(viewport={'width': 1180, 'height': 820}, device_scale_factor=1)
        if ipad: kw.update(has_touch=True, is_mobile=True, user_agent=UA_IPAD)
        ctx = b.new_context(**kw)
        if ipad: ctx.add_init_script("Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 });")
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
        pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        cdp = ctx.new_cdp_session(pg) if ipad else None
        def touch(kind, pts): cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i} for (i, x, y) in pts]})
        pg.goto('http://127.0.0.1:8123/' + page_name, wait_until='domcontentloaded')
        for i in range(150):
            time.sleep(1)
            if pg.evaluate('() => !!window.__sakura'): break
        time.sleep(1)
        print(page_name, 'ipad' if ipad else 'desktop', '| html class:', repr(pg.evaluate("() => document.documentElement.className")))
        if ipad: pg.tap('#startBtn')
        else: pg.click('#startBtn')
        time.sleep(3)
        if ipad:
            print('hint visible:', pg.evaluate("() => !document.getElementById('joyHint').classList.contains('hidden')"), '| touch layer:', pg.evaluate("() => !document.getElementById('touch').classList.contains('hidden')"))
            pg.screenshot(path='/tmp/ip2_start.png')
            touch('touchStart', [(1, 200, 640)]); touch('touchMove', [(1, 200, 550)]); time.sleep(2.5)
            print('sprint class:', repr(pg.evaluate("() => document.getElementById('joyK').className")))
            touch('touchEnd', [])
            # stand in front of an interaction, facing it
            r = pg.evaluate("""() => { const s = window.__sakura; const it = s.INTER.find(i => i.label.includes('饮料')) || s.INTER[0];
              const x = it.x, z = it.z + 1.4; s.PL.pos.set(x, s.groundAt(x, z, 999), z); s.PL.yaw = 0; s.PL.pitch = -0.2; return it.label + ' @ ' + it.x.toFixed(1) + ',' + it.z.toFixed(1); }""")
            time.sleep(3.5)
            print('target', r, '| act:', pg.evaluate("() => [document.getElementById('tE').className, document.getElementById('tE').textContent, document.getElementById('promptT').textContent]"))
            pg.screenshot(path='/tmp/ip2_act.png')
            bb = pg.locator('#tE').bounding_box()
            if bb: touch('touchStart', [(3, bb['x'] + 40, bb['y'] + 40)]); touch('touchEnd', []); time.sleep(2)
            print('after act tap, toasts:', pg.evaluate("() => [...document.querySelectorAll('.toast')].map(t => t.textContent).slice(-2)"))
        else:
            print('touch layer hidden on desktop:', pg.evaluate("() => document.getElementById('touch').classList.contains('hidden')"))
        print('\n'.join(logs[-10:]))
        b.close()
run('ipad.html', True)
run('index.html', True)
run('index.html', False)
