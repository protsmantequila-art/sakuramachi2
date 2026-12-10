import re, collections
js = open('/home/claude/sakura/dist/game.mjs').read()
names = collections.Counter()
for line in js.split('\n'):
    m = re.match(r'^(?:const|let|var|function|class|async function)\s+(.*)', line)
    if not m: continue
    rest = m.group(1)
    if line.startswith(('function', 'class', 'async function')):
        n = re.match(r'([A-Za-z_$][\w$]*)', rest); names[n.group(1)] += 1; continue
    depth = 0; cur = ''; decls = []
    for ch in rest:
        if ch in '([{': depth += 1
        elif ch in ')]}': depth -= 1
        if ch == ',' and depth == 0: decls.append(cur); cur = ''
        else: cur += ch
    decls.append(cur)
    for d in decls:
        n = re.match(r'\s*([A-Za-z_$][\w$]*)\s*(=|;|$)', d)
        if n: names[n.group(1)] += 1
d = [k for k, v in names.items() if v > 1]
print('duplicates:', d)
