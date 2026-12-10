import json, sys
from playwright.sync_api import sync_playwright
shaders = json.load(open('/tmp/shaders.json'))
JS = r"""
(shaders) => {
  const gl = document.createElement('canvas').getContext('webgl2');
  const VP = `#define attribute in
#define varying out
#define texture2D texture
precision highp float;
precision highp int;
precision highp sampler2D;
uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat3 normalMatrix;
uniform vec3 cameraPosition;
uniform bool isOrthographic;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
#ifdef USE_COLOR
attribute vec3 color;
#endif
`;
  const FP = `#define varying in
layout(location = 0) out highp vec4 pc_fragColor;
#define gl_FragColor pc_fragColor
#define texture2D texture
precision highp float;
precision highp int;
precision highp sampler2D;
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
uniform bool isOrthographic;
`;
  const split = s => { const lines = s.split('\n'); const defs = []; while (lines.length && lines[0].startsWith('#define USE_') || lines.length && lines[0].startsWith('#define FOG_')) defs.push(lines.shift()); return [defs.join('\n'), lines.join('\n')]; };
  const res = [];
  for (const sh of shaders) {
    if (sh.err) { res.push(sh.name + ' :: ' + sh.err); continue; }
    const [vd, vb] = split(sh.vs), [fd, fb] = split(sh.fs);
    const vsrc = '#version 300 es\n' + vd + '\n' + VP + vb, fsrc = '#version 300 es\n' + fd + '\n' + FP + fb;
    const mkS = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return [s, gl.getShaderParameter(s, gl.COMPILE_STATUS), gl.getShaderInfoLog(s), src]; };
    const [v, vok, vlog, vs] = mkS(gl.VERTEX_SHADER, vsrc), [f, fok, flog, fs] = mkS(gl.FRAGMENT_SHADER, fsrc);
    let msg = sh.name + ' :: ';
    const ctx = (log, src) => { const m = /ERROR: \d+:(\d+)/.exec(log || ''); if (!m) return ''; const L = src.split('\n'); const n = +m[1]; return '\n    > ' + L.slice(Math.max(0, n - 3), n + 1).join('\n    > '); };
    if (!vok) msg += 'VS FAIL ' + vlog + ctx(vlog, vs);
    if (!fok) msg += ' FS FAIL ' + flog + ctx(flog, fs);
    if (vok && fok) { const p = gl.createProgram(); gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p); msg += gl.getProgramParameter(p, gl.LINK_STATUS) ? 'OK' : 'LINK FAIL ' + gl.getProgramInfoLog(p); }
    res.push(msg);
  }
  return res;
}
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox'])
    pg = b.new_page(); pg.set_content('<html></html>')
    for r in pg.evaluate(JS, shaders): print(r)
    b.close()
