# Runs the bake edition in headless Chrome and writes the native app's assets.
import base64, os, sys, time, json
from playwright.sync_api import sync_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/sakura/ios/Sakura/Resources'
def save(path, b64, append):
    full = os.path.join(OUT, path.replace('assets/', '', 1))
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, 'ab' if append else 'wb') as f: f.write(base64.b64decode(b64))
    return True
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--no-proxy-server'])
    pg = b.new_page(viewport={'width': 800, 'height': 450})
    logs = []
    pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type in ('error',) and 'Failed to load resource' not in m.text else None)
    pg.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
    pg.expose_function('__save', save)
    pg.goto('http://127.0.0.1:8123/bake.html', wait_until='domcontentloaded')
    for i in range(180):
        time.sleep(1)
        if pg.evaluate('() => !!window.__sakura && !!window.__bake'): break
    t0 = time.time()
    r = pg.evaluate('async () => await window.__bake()')
    print('bake', json.dumps(r), f'{time.time() - t0:.1f}s')
    print('\n'.join(logs[-10:]))
    b.close()
