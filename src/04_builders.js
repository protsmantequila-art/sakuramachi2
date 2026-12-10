// ============================================================ materials
const WHITE = [1, 1, 1];
function patchEmissiveByColor(m, key) {
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance *= vColor.rgb;\n#endif'); };
  m.customProgramCacheKey = () => key;
}
function makeMaterials() {
  const std = (name, p, flags) => regMat(name, new THREE.MeshStandardMaterial(p), flags);
  std('plaster', { map: T.plaster, vertexColors: true, roughness: 0.92 });
  std('siding', { map: T.siding, vertexColors: true, roughness: 0.78 });
  std('wood', { map: T.wood, vertexColors: true, roughness: 0.85 });
  std('tilewall', { map: T.tilewall, vertexColors: true, roughness: 0.66 });
  std('roof', { map: T.roof, normalMap: T.roofN, normalScale: new THREE.Vector2(1, 1), vertexColors: true, roughness: 0.42, metalness: 0.06 });
  std('paint', { vertexColors: true, roughness: 0.55 });
  std('metal', { vertexColors: true, roughness: 0.36, metalness: 0.7 });
  std('concrete', { map: T.concrete, vertexColors: true, roughness: 0.95 });
  std('stone', { map: T.granite, vertexColors: true, roughness: 0.82 });
  std('stonewall', { map: T.stonewall, normalMap: T.stonewallN, vertexColors: true, roughness: 0.9 });
  std('gravelbox', { map: T.gravel, vertexColors: true, roughness: 1 });
  std('asphaltS', { map: T.asphalt, vertexColors: true, roughness: 0.9 });
  std('paveS', { map: T.pave, vertexColors: true, roughness: 0.8 });
  std('dirtS', { map: T.dirt, vertexColors: true, roughness: 0.95 });
  std('hedge', { map: T.hedge, vertexColors: true, roughness: 0.92 });
  std('bark', { map: T.bark, vertexColors: true, roughness: 0.95 });
  std('window', { map: T.win, emissiveMap: T.winE, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.2, metalness: 0 }, { cast: false });
  std('sign', { map: T.sign, emissiveMap: T.signE, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.6 });
  std('decal', { color: 0xf3f3ef, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }, { cast: false });
  std('decalY', { color: 0xf2c53a, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }, { cast: false });
  std('decalText', { map: T.roadText, transparent: true, depthWrite: false, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }, { cast: false });
  const lamp = std('lamp', { vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.4 }, { cast: false });
  patchEmissiveByColor(lamp, 'lamp');
  MAT.decalText.renderOrder = 1;
}

// ============================================================ shared builders
// textured quad on a facade of a box W x D in frame F. side 0 front(+z) 1 right(+x) 2 back(-z) 3 left(-x); a = offset along facade
function fquad(g, F, side, W, D, a, y, w, h, uv, off = 0.03, col = WHITE) {
  const hw = w / 2; let p0, p1, p2, p3, n;
  if (side === 0) { const z = D / 2 + off; p0 = [a - hw, y, z]; p1 = [a + hw, y, z]; p2 = [a + hw, y + h, z]; p3 = [a - hw, y + h, z]; n = [0, 0, 1]; }
  else if (side === 2) { const z = -D / 2 - off; p0 = [a + hw, y, z]; p1 = [a - hw, y, z]; p2 = [a - hw, y + h, z]; p3 = [a + hw, y + h, z]; n = [0, 0, -1]; }
  else if (side === 1) { const x = W / 2 + off; p0 = [x, y, a + hw]; p1 = [x, y, a - hw]; p2 = [x, y + h, a - hw]; p3 = [x, y + h, a + hw]; n = [1, 0, 0]; }
  else { const x = -W / 2 - off; p0 = [x, y, a - hw]; p1 = [x, y, a + hw]; p2 = [x, y + h, a + hw]; p3 = [x, y + h, a - hw]; n = [-1, 0, 0]; }
  g.quad(F.p(...p0), F.p(...p1), F.p(...p2), F.p(...p3), uv, col, F.n(...n));
}
// box sticking out of a facade
function fbox(g, F, side, W, D, a, y, along, h, depth, col, off = 0) {
  let lx, lz, bw, bd;
  if (side === 0) { lx = a; lz = D / 2 + depth / 2 + off; bw = along; bd = depth; }
  else if (side === 2) { lx = a; lz = -D / 2 - depth / 2 - off; bw = along; bd = depth; }
  else if (side === 1) { lx = W / 2 + depth / 2 + off; lz = a; bw = depth; bd = along; }
  else { lx = -W / 2 - depth / 2 - off; lz = a; bw = depth; bd = along; }
  const p = F.p(lx, y, lz);
  g.box(p[0], p[1], p[2], bw, h, bd, col, { ry: F.ry });
}
// box in a frame's local coordinates (centre lx,lz; base ly)
function lbox(g, F, lx, ly, lz, w, h, d, col, o = {}) { const p = F.p(lx, ly, lz); g.box(p[0], p[1], p[2], w, h, d, col, Object.assign({}, o, { ry: F.ry + (o.ry || 0) })); }

// hip / pyramid roof with optional concave profile and upturned corners (Rx >= Rz)
function hipRoof(gR, gU, cx, ey, cz, Rx, Rz, rise, o = {}) {
  if (Rz > Rx) { const t = Rx; Rx = Rz; Rz = t; o = Object.assign({}, o, { ry: (o.ry || 0) + Math.PI / 2 }); }
  const ry = o.ry || 0, cs = Math.cos(ry), sn = Math.sin(ry);
  const P = (lx, ly, lz) => [cx + lx * cs + lz * sn, ey + ly, cz - lx * sn + lz * cs];
  const curve = o.curve || 0, lift = o.lift || 0, nu = o.nu || 2, ns = o.ns || 1, th = o.thick ?? 0.12, uvs = o.uv ?? 1;
  const col = o.col || WHITE, colU = o.colU || mulc(col, 0.45);
  const prof = s => rise * ((1 - curve) * s + curve * s * s);
  const faces = [
    (u, s) => [u * (Rx - Rz * s), Rz * (1 - s)], (u, s) => [-u * (Rx - Rz * s), -Rz * (1 - s)],
    (u, s) => [Rx - Rz * s, -u * Rz * (1 - s)], (u, s) => [-(Rx - Rz * s), u * Rz * (1 - s)],
  ];
  const slopeLen = Math.hypot(Rz, rise);
  for (let fi = 0; fi < 4; fi++) {
    const f = faces[fi], side = fi >= 2, pts = [];
    for (let j = 0; j <= ns; j++) {
      const s = j / ns, row = [];
      for (let i = 0; i <= nu; i++) { const u = -1 + 2 * i / nu, [lx, lz] = f(u, s); row.push(P(lx, prof(s) + lift * Math.pow(Math.abs(u), 4) * (1 - s) * (1 - s), lz)); }
      pts.push(row);
    }
    const nrm = (j, i) => {
      let n = cross3(sub3(pts[j][Math.min(nu, i + 1)], pts[j][Math.max(0, i - 1)]), sub3(pts[Math.min(ns, j + 1)][i], pts[Math.max(0, j - 1)][i]));
      if (len3(n) < 1e-7) n = [0, 1, 0]; n = norm3(n); return n[1] < 0 ? scl3(n, -1) : n;
    };
    const b0 = gR.vc;
    for (let j = 0; j <= ns; j++) for (let i = 0; i <= nu; i++) {
      const u = -1 + 2 * i / nu, s = j / ns, ut = side ? u * Rz * (1 - s) : u * (Rx - Rz * s);
      gR.vert(pts[j][i], nrm(j, i), ut * uvs, s * slopeLen * uvs, col);
    }
    const b1 = gU.vc;
    for (let j = 0; j <= ns; j++) for (let i = 0; i <= nu; i++) { const p = pts[j][i]; gU.vert([p[0], p[1] - th, p[2]], scl3(nrm(j, i), -1), 0, 0, colU); }
    for (let j = 0; j < ns; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, d = a + nu + 1, c = d + 1;
      const A = pts[j][i], B = pts[j][i + 1], D = pts[j + 1][i];
      const up = cross3(sub3(B, A), sub3(D, A))[1] >= 0;
      if (up) gR.i.push(b0 + a, b0 + b, b0 + c, b0 + a, b0 + c, b0 + d); else gR.i.push(b0 + a, b0 + c, b0 + b, b0 + a, b0 + d, b0 + c);
      if (up) gU.i.push(b1 + a, b1 + c, b1 + b, b1 + a, b1 + d, b1 + c); else gU.i.push(b1 + a, b1 + b, b1 + c, b1 + a, b1 + c, b1 + d);
    }
    // fascia along the eave
    for (let i = 0; i < nu; i++) {
      const A = pts[0][i], B = pts[0][i + 1], Ad = [A[0], A[1] - th, A[2]], Bd = [B[0], B[1] - th, B[2]];
      const mid = scl3(add3(A, B), 0.5), out = [mid[0] - cx, 0, mid[2] - cz];
      const n = triN(Ad, Bd, A);
      if (dot3(n, out) >= 0) gU.quad(Ad, Bd, B, A, [0, 0, 1, 1], o.colF || colU, n); else gU.quad(Bd, Ad, A, B, [0, 0, 1, 1], o.colF || colU, scl3(n, -1));
    }
  }
  if (Rx - Rz > 0.05 && o.ridge !== false) {
    const p = P(0, rise - 0.08, 0);
    gU.box(p[0], p[1], p[2], 2 * (Rx - Rz) + 0.4, 0.26, 0.36, o.colR || mulc(col, 0.7), { ry });
  }
}
// gable roof: ridge along local x (alongX) or local z
function gableRoof(F, W, D, y, rise, oh, alongX, roofCol, wallMat, wallCol, underCol) {
  const gr = G('roof', F.cx, F.cz), gw = G(wallMat, F.cx, F.cz), gu = G('paint', F.cx, F.cz);
  const hx = (alongX ? W : D) / 2, hz = (alongX ? D : W) / 2, ex = hx + oh * 0.75, ez = hz + oh;
  const yE = y - oh * rise / hz, yR = y + rise, th = 0.12;
  const L = (u, v, h) => alongX ? F.p(u, h, v) : F.p(v, h, -u);
  const sl = Math.hypot(ez, rise + (y - yE));
  const uc = underCol || lin(0x5a5048);
  // front slope (+v) and back slope (-v)
  gr.quad(L(-ex, ez, yE), L(ex, ez, yE), L(ex, 0, yR), L(-ex, 0, yR), [-ex, 0, ex, sl], roofCol);
  gr.quad(L(ex, -ez, yE), L(-ex, -ez, yE), L(-ex, 0, yR), L(ex, 0, yR), [-ex, 0, ex, sl], roofCol);
  // undersides
  gu.quad(L(ex, ez, yE - th), L(-ex, ez, yE - th), L(-ex, 0, yR - th), L(ex, 0, yR - th), [0, 0, 1, 1], uc);
  gu.quad(L(-ex, -ez, yE - th), L(ex, -ez, yE - th), L(ex, 0, yR - th), L(-ex, 0, yR - th), [0, 0, 1, 1], uc);
  // fascia boards
  gu.quad(L(-ex, ez, yE - th), L(ex, ez, yE - th), L(ex, ez, yE), L(-ex, ez, yE), [0, 0, 1, 1], uc);
  gu.quad(L(ex, -ez, yE - th), L(-ex, -ez, yE - th), L(-ex, -ez, yE), L(ex, -ez, yE), [0, 0, 1, 1], uc);
  // verge boards on gable ends
  for (const sx of [1, -1]) {
    const a = L(sx * ex, sx * ez, yE), b = L(sx * ex, 0, yR), a2 = L(sx * ex, sx * ez, yE - th), b2 = L(sx * ex, 0, yR - th);
    const c = L(sx * ex, -sx * ez, yE), c2 = L(sx * ex, -sx * ez, yE - th);
    gu.quad(a2, b2, b, a, [0, 0, 1, 1], uc, null); gu.quad(b2, c2, c, b, [0, 0, 1, 1], uc, null);
  }
  // gable wall triangles
  const s = 1;
  gw.tri(L(hx, hz, y), L(hx, -hz, y), L(hx, 0, yR), [hz * s, y * s], [-hz * s, y * s], [0, yR * s], wallCol);
  gw.tri(L(-hx, -hz, y), L(-hx, hz, y), L(-hx, 0, yR), [-hz * s, y * s], [hz * s, y * s], [0, yR * s], wallCol);
  // ridge cap
  const rp = L(0, 0, yR - 0.06);
  gu.box(rp[0], rp[1], rp[2], alongX ? 2 * ex + 0.1 : 0.34, 0.22, alongX ? 0.34 : 2 * ex + 0.1, mulc(roofCol, 0.75), { ry: F.ry });
}
// sweep a rectangular beam along a polyline in a vertical plane (dir = local x), for torii lintels
function bentBeam(g, F, len, h, d, curve, y, col, segs = 10, flare = 0) {
  const P = [], half = len / 2;
  for (let i = 0; i <= segs; i++) { const t = -1 + 2 * i / segs, x = t * half; P.push([x, y + curve * Math.pow(Math.abs(t), 2.2)]); }
  for (let i = 0; i < segs; i++) {
    const [x0, y0] = P[i], [x1, y1] = P[i + 1];
    const t0 = Math.abs(-1 + 2 * i / segs), t1 = Math.abs(-1 + 2 * (i + 1) / segs);
    const h0 = h * (1 + flare * t0), h1 = h * (1 + flare * t1), hd = d / 2;
    const A = (x, yy, z) => F.p(x, yy, z);
    // top
    g.quad(A(x0, y0 + h0, hd), A(x1, y1 + h1, hd), A(x1, y1 + h1, -hd), A(x0, y0 + h0, -hd), [0, 0, 1, 1], col);
    // bottom
    g.quad(A(x0, y0, -hd), A(x1, y1, -hd), A(x1, y1, hd), A(x0, y0, hd), [0, 0, 1, 1], col);
    // front / back
    g.quad(A(x0, y0, hd), A(x1, y1, hd), A(x1, y1 + h1, hd), A(x0, y0 + h0, hd), [0, 0, 1, 1], col);
    g.quad(A(x1, y1, -hd), A(x0, y0, -hd), A(x0, y0 + h0, -hd), A(x1, y1 + h1, -hd), [0, 0, 1, 1], col);
  }
  const [xa, ya] = P[0], [xb, yb] = P[segs], hd = d / 2, he = h * (1 + flare);
  g.quad(F.p(xa, ya, -hd), F.p(xa, ya, hd), F.p(xa, ya + he, hd), F.p(xa, ya + he, -hd), [0, 0, 1, 1], col);
  g.quad(F.p(xb, yb, hd), F.p(xb, yb, -hd), F.p(xb, yb + he, -hd), F.p(xb, yb + he, hd), [0, 0, 1, 1], col);
}
// flat quad on the ground (normal up)
function groundQuad(g, x0, x1, z0, z1, y, uv = [0, 0, 1, 1], col = WHITE) { g.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], uv, col, [0, 1, 0]); }
