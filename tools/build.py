import pathlib
root = pathlib.Path('/home/claude/sakura')
src = root / 'src'
head = (src / 'head.html').read_text()
parts = sorted(p for p in src.glob('*.js'))
js = '\n'.join(p.read_text() for p in parts)
assert js.count('const BUILD_TABLET = false;') == 1
html = head + '\n<script type="module">\n' + js + '\n</script>\n</body>\n</html>\n'
(root / 'dist').mkdir(exist_ok=True)
(root / 'dist' / 'index.html').write_text(html)
(root / 'dist' / 'game.mjs').write_text(js)
# iPad edition: same game, touch-first from the start
js_t = js.replace('const BUILD_TABLET = false;', 'const BUILD_TABLET = true;')
head_t = head.replace('<title>桜町 · 樱花小镇漫步</title>', '<title>桜町 · 樱花小镇漫步（iPad 版）</title>')
import re
head_t = re.sub(r'<meta name="claude:search" content="[^"]*">', '<meta name="claude:search" content="The iPad edition of a first-person 3D exploration game set in a lively anime-style Japanese seaside town during cherry blossom season. Touch controls: a floating thumb stick to walk, drag to look around, big buttons to jump, run, interact and take photos. Greet townspeople, walk the lantern-lit sakura river under carp streamers, watch a small train pass the seaside crossing while cars wait, and see Mount Fuji at a Diamond Fuji sunset.">', head_t, count=1)
assert head_t != head
html_t = head_t + '\n<script type="module">\n' + js_t + '\n</script>\n</body>\n</html>\n'
(root / 'dist' / 'ipad').mkdir(exist_ok=True)
(root / 'dist' / 'ipad' / 'index.html').write_text(html_t)
print('built', len(html), 'bytes;', js.count('\n'), 'js lines; files:', [p.name for p in parts])

# bake edition: the game + the exporter (never shipped)
bake_js = (root / 'bake' / '13_interiors.js').read_text() + '\n' + (root / 'bake' / '14_bake.js').read_text()
html_b = head + '\n<script type="module">\n' + js + '\n' + bake_js + '\n</script>\n</body>\n</html>\n'
(root / 'dist' / 'bake.html').write_text(html_b)
