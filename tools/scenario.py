import sys, time, json
from playwright.sync_api import sync_playwright
url = 'http://127.0.0.1:8123/index.html'
logs = []
def snap(pg, name, wait=2.5):
    time.sleep(wait); pg.screenshot(path=f'/tmp/s_{name}.png'); print('shot', name, flush=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': 960, 'height': 540})
    pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning') and 'GL Driver' not in m.text else None)
    pg.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
    pg.goto(url, wait_until='domcontentloaded')
    for i in range(120):
        time.sleep(1)
        if pg.evaluate('() => !!window.__sakura'): break
    fps = pg.evaluate("() => new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else r(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); })")
    print('fps', round(fps, 2), flush=True)
    for step in sys.argv[1:]:
        kind, _, arg = step.partition(':')
        if kind == 'click': pg.click(arg); 
        elif kind == 'key': pg.keyboard.press(arg)
        elif kind == 'hold':
            k, secs = arg.split('='); pg.keyboard.down(k); time.sleep(float(secs)); pg.keyboard.up(k)
        elif kind == 'js': print('js ->', pg.evaluate(arg), flush=True)
        elif kind == 'wait': time.sleep(float(arg))
        elif kind == 'shot': snap(pg, arg)
    print('\n'.join(logs[-30:]))
    b.close()
