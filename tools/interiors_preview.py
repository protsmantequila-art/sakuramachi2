# Builds the interiors in the bake page and renders a view of each with the web renderer (a quick look before baking).
import base64, sys, time, json, os
from playwright.sync_api import sync_playwright
out = '/tmp/cv/int'; os.makedirs(out, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--no-proxy-server'])
    pg = b.new_page(viewport={'width': 1000, 'height': 700})
    logs = []
    pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
    pg.goto('http://127.0.0.1:8123/bake.html', wait_until='domcontentloaded')
    for i in range(240):
        time.sleep(1)
        if pg.evaluate('() => !!window.__sakura && !!window.__bake'): break
    r = pg.evaluate('''() => {
      window.__int.build();
      return window.__int.list().map(R => ({ id: R.id, spawn: R.spawn, n: R.inter.length }));
    }''')
    print(json.dumps(r))
    views = json.loads(sys.argv[1]) if len(sys.argv) > 1 else []
    for name, iid, dx, dz, yaw, pitch, hour in views:
        url = pg.evaluate(f'''() => {{
          const S = window.__sakura, R = window.__int.list()[{iid}], LIGHTS = window.__int.LIGHTS, POOL = window.__int.POOL;
          const x = R.X + {dx}, z = R.Z + {dz}, y = 300 + 1.62;
          S.PL.pos.set(x, 300, z); S.camera.position.set(x, y, z);
          S.camera.rotation.order = 'YXZ'; S.camera.rotation.set({pitch}, {yaw}, 0);
          if (S.TOD) {{ S.TOD.mode = 'free'; S.TOD.hour = {hour}; }}
          try {{ S.updateTOD(0, true); }} catch (e) {{}}
          window.__int.pool();
          for (const L of POOL) {{ const c = LIGHTS.find(q => Math.abs(q.x - L.position.x) < 0.01 && Math.abs(q.z - L.position.z) < 0.01); if (c && c.indoor) L.intensity = c.I; }}
          S.camera.updateMatrixWorld(true);
          S.renderer.render(S.scene, S.camera);
          return S.renderer.domElement.toDataURL('image/png');
        }}''')
        open(f'{out}/{name}.png', 'wb').write(base64.b64decode(url.split(',', 1)[1]))
    print('\n'.join(logs[-8:]))
    b.close()
