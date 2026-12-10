import sys, time, json
from playwright.sync_api import sync_playwright
url = 'http://127.0.0.1:8123/index.html'
shots = sys.argv[1] if len(sys.argv) > 1 else 'title'
logs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': 960, 'height': 540})
    pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}'))
    pg.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
    t0 = time.time()
    pg.goto(url, wait_until='domcontentloaded')
    ok = False
    for i in range(240):
        time.sleep(1)
        st = pg.evaluate("() => ({ s: !!window.__sakura, t: document.getElementById('ldtext') ? document.getElementById('ldtext').textContent : 'removed' })")
        if st['s']: ok = True; break
        if '失败' in st['t'] or '无法' in st['t']: break
    print('ready' if ok else 'NOT READY', round(time.time() - t0, 1), 's')
    time.sleep(6)
    pg.screenshot(path='/tmp/shot_title.png')
    print('\n'.join(logs[-40:]))
    b.close()
