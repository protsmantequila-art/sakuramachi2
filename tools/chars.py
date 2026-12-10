# Drives chars/index.html in headless Chrome: previews (lineup, heads, faces) or the full export.
import base64, sys, time, json, os
from playwright.sync_api import sync_playwright
mode = sys.argv[1] if len(sys.argv) > 1 else 'preview'
out = sys.argv[2] if len(sys.argv) > 2 else '/tmp/cv'
os.makedirs(out, exist_ok=True)
def save(name, url):
    with open(os.path.join(out, name), 'wb') as f: f.write(base64.b64decode(url.split(',', 1)[1]))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--no-proxy-server'])
    pg = b.new_page(viewport={'width': 1800, 'height': 700})
    logs = []
    pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}'))
    pg.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
    pg.goto('http://127.0.0.1:8123/chars/index.html', wait_until='domcontentloaded')
    for i in range(60):
        time.sleep(0.5)
        if pg.evaluate('() => !!window.__ready'): break
    if not pg.evaluate('() => !!window.__ready'):
        print('\n'.join(logs)); sys.exit(1)
    print(json.dumps(pg.evaluate('() => window.__stats()')))
    args = sys.argv[3:]
    if mode == 'preview':
        ids = json.dumps(args) if args else 'null'
        save('lineup.png', pg.evaluate(f'() => window.__lineup({ids})'))
        save('lineup_side.png', pg.evaluate(f'() => window.__lineup({ids}, 0.9)'))
        save('heads.png', pg.evaluate(f'() => window.__heads({ids})'))
        save('faces.png', pg.evaluate('() => window.__faces()'))
    elif mode == 'portraits':
        for i in args: save(f'{i}.png', pg.evaluate(f'() => window.__portrait("{i}")'))
    elif mode == 'export':
        r = pg.evaluate('() => window.__export()')
        for name, b64 in r['files'].items():
            if name == 'faces.png': name = 'tex/faces.png'
            path = os.path.join(out, name); os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, 'wb') as f: f.write(base64.b64decode(b64))
        print('exported', list(r['files'].keys())[:5], len(r['files']))
    print('\n'.join(l for l in logs if 'error' in l.lower())[:3000])
    b.close()
