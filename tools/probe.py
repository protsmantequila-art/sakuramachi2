import sys, time, json
from playwright.sync_api import sync_playwright
url = 'http://127.0.0.1:8123/index.html'
setup, probe = sys.argv[1], sys.argv[2]
shot = sys.argv[3] if len(sys.argv) > 3 else None
logs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--no-proxy-server'])
    pg = b.new_page(viewport={'width': 960, 'height': 540})
    pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning', 'log') and 'GL Driver' not in m.text and 'parallel_shader' not in m.text else None)
    pg.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
    pg.goto(url, wait_until='domcontentloaded')
    for i in range(120):
        time.sleep(1)
        if pg.evaluate('() => !!window.__sakura'): break
    pg.click('#startBtn'); time.sleep(1.5)
    pg.evaluate("() => { document.getElementById('hud').classList.add('hidden'); }")
    pg.evaluate("() => { const s = window.__sakura; " + setup + " }")
    time.sleep(4)
    print(json.dumps(pg.evaluate("() => { const s = window.__sakura; " + probe + " }"), indent=1))
    if shot: pg.screenshot(path=shot)
    print('\n'.join([l for l in logs if 'ERROR' in l or 'Error' in l][:6]) or '\n'.join(logs[-25:]))
    b.close()
