// Mesh building blocks for the manga-style townspeople: smooth parametric surfaces (ellipsoids, lofts, tubes along
// curves, hair locks) with per-vertex colour slot, limb part, joint pivot and face UV.
export const V3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scl: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
const { add, sub, scl, dot, cross, norm } = V3;
export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;

// quadratic / cubic bezier
export const bez2 = (a, b, c, t) => add(add(scl(a, (1 - t) * (1 - t)), scl(b, 2 * (1 - t) * t)), scl(c, t * t));
export const bez3 = (a, b, c, d, t) => { const u = 1 - t; return add(add(scl(a, u * u * u), scl(b, 3 * u * u * t)), add(scl(c, 3 * u * t * t), scl(d, t * t * t))); };

export class Builder {
  constructor() { this.P = []; this.N = []; this.S = []; this.V = []; this.U = []; this.I = []; this.F = []; this.O = []; }
  get count() { return this.P.length / 3; }
  /// A parametric surface: fn(u, v) -> point, u around (wraps if `wrap`), v along. Normals are smoothed over the patch.
  /// opts: slot, part, pv (pivot), uv(u, v, p) -> [s, t] face uv or null, flip, capStart/capEnd (close the ends of a wrapped patch)
  surface(fn, nu, nv, opts = {}) {
    const { slot = 0, part = 0, pv = [0, 0, 0], wrap = true, flip = false } = opts;
    const face = opts.noOutline ? 2 : (opts.face || 0);   // 1 = the head (face texture), 2 = too thin for an outline
    const cols = wrap ? nu : nu + 1, base = this.count;
    const pts = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) pts.push(fn(i / nu, j / nv));
    const nrm = pts.map(() => [0, 0, 0]);
    const tris = [];
    const idx = (i, j) => j * cols + (wrap ? i % nu : i);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = idx(i, j), b = idx(i + 1, j), c = idx(i + 1, j + 1), d = idx(i, j + 1);
      tris.push([a, b, c], [a, c, d]);
    }
    if (opts.cull) for (let k = tris.length - 1; k >= 0; k--) { const t = tris[k]; const m = scl(add(add(pts[t[0]], pts[t[1]]), pts[t[2]]), 1 / 3); if (opts.cull(m)) tris.splice(k, 1); }
    const accumulate = () => {
      for (const n of nrm) { n[0] = 0; n[1] = 0; n[2] = 0; }
      for (const t of tris) {
        const n = cross(sub(pts[t[1]], pts[t[0]]), sub(pts[t[2]], pts[t[0]]));
        for (const k of t) { nrm[k][0] += n[0]; nrm[k][1] += n[1]; nrm[k][2] += n[2]; }
      }
    };
    accumulate();
    // closed loops (lofts, tubes, ellipsoids): make the normals point away from each ring's centre, then apply `flip`
    if (wrap) {
      let score = 0;
      for (let j = 0; j <= nv; j++) {
        let cx = 0, cy = 0, cz = 0;
        for (let i = 0; i < cols; i++) { const p = pts[j * cols + i]; cx += p[0]; cy += p[1]; cz += p[2]; }
        cx /= cols; cy /= cols; cz /= cols;
        for (let i = 0; i < cols; i++) { const k = j * cols + i, p = pts[k]; score += dot(nrm[k], [p[0] - cx, p[1] - cy, p[2] - cz]); }
      }
      const inward = score < 0;
      if (inward !== flip) { for (const t of tris) { const x = t[1]; t[1] = t[2]; t[2] = x; } accumulate(); }
    } else if (flip) { for (const t of tris) { const x = t[1]; t[1] = t[2]; t[2] = x; } accumulate(); }
    pts.forEach((p, k) => {
      let n = norm(nrm[k]);
      if (opts.normalFn) n = opts.normalFn(p, n);
      const uv = opts.uv ? opts.uv(p, n) : [-1, -1];
      const occ = typeof opts.occ === 'function' ? opts.occ(p, n) : (opts.occ ?? 1);
      this.vtx(p, n, slot, part, pv, uv, face, occ);
    });
    for (const t of tris) this.I.push(base + t[0], base + t[1], base + t[2]);
    return this;
  }
  vtx(p, n, slot, part, pv, uv = [-1, -1], face = 0, occ = 1) {
    this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.S.push(slot, part); this.V.push(pv[0], pv[1], pv[2]); this.U.push(uv[0], uv[1]); this.F.push(face); this.O.push(occ);
    return this.count - 1;
  }
  /// Ellipsoid centred at c with radii r; deform(p, nx, ny, nz) may move points (in the ellipsoid's frame).
  ellipsoid(c, r, opts = {}) {
    const { nu = 20, nv = 14, deform, rot } = opts;
    return this.surface((u, v) => {
      const th = v * Math.PI, ph = u * TAU;
      const nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph);
      let p = [nx * r[0], ny * r[1], nz * r[2]];
      if (deform) p = deform(p, nx, ny, nz);
      if (rot) p = rot(p);
      return add(c, p);
    }, nu, nv, opts);
  }
  /// Loft through horizontal ellipses: ring(v) -> {c: [x, y, z], rx, rz, sx?} (sx skews the front).
  loft(ring, nv, opts = {}) {
    const { nu = 20 } = opts;
    return this.surface((u, v) => {
      const r = ring(v), a = u * TAU + (opts.phase || 0);
      const ca = Math.cos(a), sa = Math.sin(a);
      let x = r.rx * ca, z = r.rz * sa;
      if (r.front && sa > 0) z *= 1 + r.front * sa;   // a fuller front (chest, belly)
      if (r.back && sa < 0) z *= 1 + r.back * -sa;
      if (r.wave) { const w = 1 + r.wave * Math.cos(a * (r.waves || 16)); x *= w; z *= w; }
      return [r.c[0] + x, r.c[1], r.c[2] + z];
    }, nu, nv, opts);
  }
  /// Tube along a curve path(t) with an elliptic cross-section rad(t) -> [across, depth]; `up` orients the section.
  tube(path, rad, nv, opts = {}) {
    const { nu = 12, up = [0, 0, 1], caps = true } = opts;
    const eps = 1e-3;
    const frame = t => {
      const T = norm(sub(path(Math.min(1, t + eps)), path(Math.max(0, t - eps))));
      let U = opts.upFn ? opts.upFn(t) : up;
      let B = cross(T, U); if (Math.hypot(...B) < 1e-4) B = cross(T, [1, 0, 0]);
      B = norm(B); U = norm(cross(B, T));
      return { T, B, U };
    };
    this.surface((u, v) => {
      const p = path(v), { B, U } = frame(v), r = rad(v), a = u * TAU;
      return add(p, add(scl(B, Math.cos(a) * r[0]), scl(U, Math.sin(a) * r[1])));
    }, nu, nv, opts);
    if (caps) for (const end of [0, 1]) {
      const r = rad(end); if (r[0] < 1e-4 && r[1] < 1e-4) continue;
      const p = path(end), { T, B, U } = frame(end), n = end ? T : scl(T, -1);
      const fl = opts.noOutline ? 2 : 0, oc = typeof opts.occ === 'number' ? opts.occ : 1;
      const c0 = this.vtx(p, n, opts.slot || 0, opts.part || 0, opts.pv || [0, 0, 0], [-1, -1], fl, oc);
      const first = this.count;
      for (let j = 0; j < nu; j++) { const a = j / nu * TAU; this.vtx(add(p, add(scl(B, Math.cos(a) * r[0]), scl(U, Math.sin(a) * r[1]))), n, opts.slot || 0, opts.part || 0, opts.pv || [0, 0, 0], [-1, -1], fl, oc); }
      for (let j = 0; j < nu; j++) { const a = first + j, b = first + (j + 1) % nu; if (end) this.I.push(c0, a, b); else this.I.push(c0, b, a); }
    }
    return this;
  }
  /// A hair lock lying on the head: from root along a bezier to a pointed tip. `out` is the head centre the lock
  /// curls around (the wide side of the lock faces away from it).
  lock(pts, width, thick, opts = {}) {
    const path = pts.length === 3 ? t => bez2(pts[0], pts[1], pts[2], t) : t => bez3(pts[0], pts[1], pts[2], pts[3], t);
    const centre = opts.centre || [0, 0, 0];
    const taper = opts.taper || 1.3;
    return this.tube(path, t => {
      const k = Math.pow(1 - t, taper) * (opts.bulge ? 1 + opts.bulge * Math.sin(t * Math.PI) : 1);
      return [Math.max(0.0008, width * k), Math.max(0.0006, thick * (0.4 + 0.6 * k))];
    }, opts.nv || 8, { ...opts, nu: opts.nu || 8, caps: false, upFn: t => norm(sub(path(t), centre)) });
  }
  merge(o) {
    const base = this.count;
    this.P.push(...o.P); this.N.push(...o.N); this.S.push(...o.S); this.V.push(...o.V); this.U.push(...o.U); this.F.push(...o.F); this.O.push(...o.O);
    for (const i of o.I) this.I.push(i + base);
    return this;
  }
  /// Mirror everything built since `from` across x = 0 (for symmetric parts); part ids are swapped by `swap`.
  mirrorFrom(from, swap = { 1: 2, 2: 1, 3: 4, 4: 3 }) {
    const n = this.count, iStart = this.I.length;
    const triStart = this._triMark ?? 0;
    for (let k = from; k < n; k++) {
      const p = [-this.P[k * 3], this.P[k * 3 + 1], this.P[k * 3 + 2]], nn = [-this.N[k * 3], this.N[k * 3 + 1], this.N[k * 3 + 2]];
      const part = this.S[k * 2 + 1];
      this.vtx(p, nn, this.S[k * 2], swap[part] ?? part, [-this.V[k * 3], this.V[k * 3 + 1], this.V[k * 3 + 2]], [this.U[k * 2] >= 0 ? 1 - this.U[k * 2] : -1, this.U[k * 2 + 1]], this.F[k], this.O[k]);
    }
    const off = n - from;
    const tris = [];
    for (let i = 0; i < iStart; i += 3) if (this.I[i] >= from && this.I[i + 1] >= from && this.I[i + 2] >= from) tris.push([this.I[i], this.I[i + 1], this.I[i + 2]]);
    for (const t of tris) this.I.push(t[0] + off, t[2] + off, t[1] + off);
    void triStart;
    return this;
  }
}
