import time
from playwright.sync_api import sync_playwright
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
logs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--no-proxy-server'])
    ctx = b.new_context(viewport={'width': 1180, 'height': 820}, device_scale_factor=1, has_touch=True, is_mobile=True, user_agent=UA)
    ctx.add_init_script("Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 });")
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
    pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning') and 'Failed to load resource' not in m.text and 'GPU stall' not in m.text and 'parallel_shader' not in m.text else None)
    pg.goto('http://127.0.0.1:8123/ipad.html', wait_until='domcontentloaded')
    for i in range(150):
        time.sleep(1)
        if pg.evaluate('() => !!window.__sakura'): break
    time.sleep(1); pg.tap('#startBtn'); time.sleep(3)
    pg.tap('#tC'); time.sleep(3)
    pg.tap('#shareBtn'); time.sleep(1.5)
    print('toasts:', pg.evaluate("() => [...document.querySelectorAll('.toast')].map(t => t.textContent).slice(-2)"))
    pg.tap('#copyBtn'); time.sleep(2.5)
    print('toasts:', pg.evaluate("() => [...document.querySelectorAll('.toast')].map(t => t.textContent).slice(-2)"))
    pg.screenshot(path='/tmp/ip3_photo.png')
    print('\n'.join(logs[-10:]) or 'no errors')
    b.close()
