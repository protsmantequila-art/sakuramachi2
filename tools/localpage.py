import pathlib
root = pathlib.Path('/home/claude/sakura')
for srcp, dst in [('dist/index.html', 'local/index.html'), ('dist/ipad/index.html', 'local/ipad.html'), ('dist/bake.html', 'local/bake.html')]:
    s = (root / srcp).read_text().replace('https://cdn.jsdelivr.net/npm/three@0.170.0/', '/three@0.170.0/')
    (root / dst).write_text(s)
print('local pages ready')
