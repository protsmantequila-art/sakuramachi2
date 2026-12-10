import fs from 'fs';
const base = fs.readFileSync('/home/claude/sakura/tools/mocktest.mjs', 'utf8');
// reuse mock prelude, but append hooks into the module copy
let pre = base.slice(0, base.indexOf('let src = fs.readFileSync'));
fs.writeFileSync('/tmp/prelude.mjs', pre.replace("import fs from 'fs';", ''));
