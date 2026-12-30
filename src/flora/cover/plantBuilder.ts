/**
 * Accumulates real plant surfaces (leaves, petals, stems, hairs, seeds) into one indexed geometry with the vertex
 * format of `plantMaterial`:
 *   uv    x across -1..1, y along 0..1, zw = local xz of the stem this vertex hangs on (mowing collapses toward it)
 *   color sqrt(albedo) rgb, a = 0 surface, .5 clover leaflet with chevron, 1 hair (normal holds its tangent)
 *   aux   x bend weight 0 root..1 tip, y ambient access, z per-part random, w radius in metres of thin parts (else 0)
 *   mat   x translucency, y gloss, z pinnate veins/32, w parallel veins/32
 */
import * as THREE from 'three/webgpu';
import type { V3 } from '../../core/sphere.ts';

export type { V3 };
export type RGB = readonly [number, number, number];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const crs = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dt = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const nrm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const rot = (v: V3, k: V3, a: number): V3 => {
  const c = Math.cos(a), s = Math.sin(a), d = dt(k, v) * (1 - c), x = crs(k, v);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
};
/** Horizontal direction at azimuth `a`, raised by `e` radians. */
export const azel = (a: number, e: number): V3 => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const sat = (x: number) => Math.min(1, Math.max(0, x));
export const sst = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mixc = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const sc = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
/** Cheap deterministic hash for detail that must not disturb the layout RNG. */
export const h1 = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** Any unit vector perpendicular to `d`, preferring to face up. */
export const faceUp = (d: V3): V3 => { const s: V3 = Math.abs(d[1]) > 0.999 ? [1, 0, 0] : nrm(crs(d, [0, 1, 0])); return nrm(crs(s, d)); };

export interface Mat { trans?: number; gloss?: number; pin?: number; par?: number; chevron?: boolean; ao?: number }
type Col = RGB | ((u: number, v: number) => RGB);
export interface LeafOpts {
  base: V3; dir: V3; nor?: V3; len: number;
  /** Half width in metres at v. */
  half: (v: number, u: number) => number;
  nu?: number; nv?: number; rows?: readonly number[];
  /** Total bend along the leaf, radians, positive droops away from the normal. */
  curl?: number; curlPow?: number;
  /** V fold: rise of the margins, radians. */
  fold?: number;
  /** Quadratic cupping (margin lift as a fraction of half width). */
  cup?: number;
  twist?: number;
  /** Extra displacement along the normal, metres. */
  bump?: (u: number, v: number) => number;
  /** Fractional shift along the spine for outline points (teeth pointing backwards, notches), in metres. */
  shift?: (u: number, v: number) => number;
  color: Col; mat?: Mat;
}

export class PlantBuilder {
  p: number[] = []; n: number[] = []; uv: number[] = []; c: number[] = []; a: number[] = []; m: number[] = []; ix: number[] = [];
  /** Local xz of the stem currently being built. */
  root: [number, number] = [0, 0];
  lod: number;
  private part = 0;
  /** First vertex and first index of every part, for thinning at the farthest level. */
  private parts: [number, number][] = [];
  begin() { this.part++; this.parts.push([this.p.length / 3, this.ix.length]); }
  constructor(lod: number) { this.lod = lod; }
  /** Pick the value for the current level of detail. */
  q<T>(near: T, far: T): T { return this.lod ? far : near; }
  get tris() { return this.ix.length / 3; }

  vert(p: V3, n: V3, u: number, v: number, c: RGB, kind: number, rad: number, m: Mat) {
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.uv.push(u, v, this.root[0], this.root[1]);
    this.c.push(Math.sqrt(sat(c[0])), Math.sqrt(sat(c[1])), Math.sqrt(sat(c[2])), kind);
    this.a.push(-1, m.ao ?? 1, h1(this.part), rad); this.m.push(m.trans ?? 0, m.gloss ?? 0.4, (m.pin ?? 0) / 32, (m.par ?? 0) / 32);
    return this.p.length / 3 - 1;
  }

  /** Curved lamina. Returns the tip position and direction. */
  leaf(o: LeafOpts): { tip: V3; dir: V3; nor: V3 } {
    this.begin();
    const all = o.rows ?? Array.from({ length: (o.nv ?? 6) + 1 }, (_, i) => i / (o.nv ?? 6)), far = this.lod > 1;
    const nu = far ? 1 : o.nu ?? 4, rows = far && all.length > 3 ? [all[0]!, all.slice(1, -1).reduce((x, y) => (o.half(y, 1) > o.half(x, 1) ? y : x)), all[all.length - 1]!] : all, m = o.mat ?? {}, kind = m.chevron ? 0.5 : 0;
    let d = nrm(o.dir), n = o.nor ?? faceUp(d); n = nrm(add(n, d, -dt(n, d)));
    let c: V3 = [...o.base]; const s0 = this.p.length / 3, w = nu + 1, fold = o.fold ?? 0, cw = Math.cos(fold), sw = Math.sin(fold);
    const col = typeof o.color === 'function' ? o.color : () => o.color as RGB;
    let pv = 0, bent = 0;
    for (let i = 0; i < rows.length; i++) {
      const v = rows[i]!;
      const tb = (o.curl ?? 0) * Math.pow(v, o.curlPow ?? 1), da = tb - bent; bent = tb;
      const s = nrm(crs(d, n)), dm = rot(d, s, -da * 0.5);
      c = add(c, dm, (v - pv) * o.len); d = rot(d, s, -da); n = rot(n, s, -da);
      let sd = s, nd = n;
      if (o.twist) { sd = rot(s, d, o.twist * v); nd = rot(n, d, o.twist * v); }
      for (let j = 0; j <= nu; j++) {
        const u = (j / nu) * 2 - 1, a = Math.abs(u), hw = o.half(v, u);
        let q = add(c, sd, u * hw * cw);
        q = add(q, nd, a * hw * sw + (o.cup ?? 0) * hw * u * u + (o.bump ? o.bump(u, v) : 0));
        if (o.shift) q = add(q, d, o.shift(u, v));
        this.vert(q, nd, u, v, col(u, v), kind, 0, m);
      }
      pv = v;
    }
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < nu; j++) {
      const a = s0 + i * w + j, b = a + w;
      if ((i + j) & 1) this.ix.push(a, a + 1, b, a + 1, b + 1, b); else this.ix.push(a, b + 1, b, a, a + 1, b + 1);
    }
    this.smooth(s0, w * rows.length);
    return { tip: c, dir: d, nor: n };
  }

  /** Free-form surface sampled on a grid; (u right) x (v up) faces outward. `closed` welds the normals of the u seam. */
  grid(nu: number, nv: number, f: (u: number, v: number) => V3, color: Col, m: Mat = {}, closed = false) {
    this.begin();
    const s0 = this.p.length / 3, w = nu + 1, col = typeof color === 'function' ? color : () => color;
    for (let i = 0; i <= nv; i++) for (let j = 0; j <= nu; j++) { const u = (j / nu) * 2 - 1, v = i / nv; this.vert(f(u, v), [0, 1, 0], u, v, col(u, v), 0, 0, m); }
    for (let i = 0; i < nv; i++) for (let j = 0; j < nu; j++) { const a = s0 + i * w + j, b = a + w; this.ix.push(a, a + 1, b, a + 1, b + 1, b); }
    this.smooth(s0, w * (nv + 1));
    if (closed) for (let i = 0; i <= nv; i++) {
      const a = (s0 + i * w) * 3, b = a + nu * 3, n = nrm([this.n[a]! + this.n[b]!, this.n[a + 1]! + this.n[b + 1]!, this.n[a + 2]! + this.n[b + 2]!]);
      for (let k = 0; k < 3; k++) this.n[a + k] = this.n[b + k] = n[k]!;
    }
  }

  /** Recompute smooth normals for a freshly added vertex range. */
  private smooth(s0: number, count: number) {
    const N = new Float64Array(count * 3), P = this.p;
    for (let k = this.ix.length - 3; k >= 0; k -= 3) {
      const a = this.ix[k]!, b = this.ix[k + 1]!, c = this.ix[k + 2]!;
      if (a < s0) break;
      const ax = P[a * 3]!, ay = P[a * 3 + 1]!, az = P[a * 3 + 2]!, e1x = P[b * 3]! - ax, e1y = P[b * 3 + 1]! - ay, e1z = P[b * 3 + 2]! - az, e2x = P[c * 3]! - ax, e2y = P[c * 3 + 1]! - ay, e2z = P[c * 3 + 2]! - az;
      const x = e1y * e2z - e1z * e2y, y = e1z * e2x - e1x * e2z, z = e1x * e2y - e1y * e2x;
      for (const i of [a, b, c]) { const o = (i - s0) * 3; N[o]! += x; N[o + 1]! += y; N[o + 2]! += z; }
    }
    for (let i = 0; i < count; i++) {
      const o = i * 3, g = (s0 + i) * 3, l = Math.hypot(N[o]!, N[o + 1]!, N[o + 2]!);
      if (l < 1e-14) continue; // degenerate tip keeps the analytic normal
      this.n[g] = N[o]! / l; this.n[g + 1] = N[o + 1]! / l; this.n[g + 2] = N[o + 2]! / l;
    }
  }

  /** Round stem through points. `rad` metres at t. */
  tube(pts: readonly V3[], rad: (t: number) => number, radial: number, color: Col, m: Mat = {}, cap = false) {
    if (radial < 3 || this.lod > 1) { this.hair(pts, rad, color, m); return; }
    this.begin();
    const s0 = this.p.length / 3, w = radial + 1, L = pts.length - 1, col = typeof color === 'function' ? color : () => color;
    let t0 = nrm(add(pts[1]!, pts[0]!, -1)), n = faceUp(t0);
    for (let i = 0; i <= L; i++) {
      const t = nrm(add(pts[Math.min(L, i + 1)]!, pts[Math.max(0, i - 1)]!, -1)), ax = crs(t0, t), l = Math.hypot(...ax);
      if (l > 1e-6) n = rot(n, mul(ax, 1 / l), Math.asin(Math.min(1, l)));
      t0 = t; n = nrm(add(n, t, -dt(n, t)));
      const b = crs(t, n), v = i / L, r = rad(v);
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2, q: V3 = add(mul(n, Math.cos(a)), b, Math.sin(a));
        this.vert(add(pts[i]!, q, r), q, (j / radial) * 2 - 1, v, col((j / radial) * 2 - 1, v), 0, Math.max(r, 1e-5), m);
      }
    }
    for (let i = 0; i < L; i++) for (let j = 0; j < radial; j++) { const a = s0 + i * w + j, b = a + w; this.ix.push(a, a + 1, b, a + 1, b + 1, b); }
    if (cap) { const k = this.vert(add(pts[L]!, t0, rad(1) * 0.35), t0, 0, 1, col(0, 1), 0, 0, m), e = s0 + L * w; for (let j = 0; j < radial; j++) this.ix.push(k, e + j, e + j + 1); }
  }

  /** Camera-facing strand: two triangles per segment, one for a tapered tip. */
  hair(pts: readonly V3[], rad: (t: number) => number, color: Col, m: Mat = {}, point = false) {
    if (this.lod > 1 && pts.length > 4) { const L = pts.length - 1; pts = [0, 0.4, 0.75, 1].map((t) => pts[Math.round(t * L)]!); }
    this.begin();
    const s0 = this.p.length / 3, L = pts.length - 1, col = typeof color === 'function' ? color : () => color;
    for (let i = 0; i <= L; i++) {
      const t = nrm(add(pts[Math.min(L, i + 1)]!, pts[Math.max(0, i - 1)]!, -1)), v = i / L, r = Math.max(rad(v), 1e-5), c = col(0, v);
      if (point && i === L) { this.vert(pts[i]!, t, 0, v, c, 1, r, m); this.ix.push(s0 + i * 2 - 2, s0 + i * 2 - 1, s0 + i * 2); break; }
      this.vert(pts[i]!, t, -1, v, c, 1, r, m); this.vert(pts[i]!, t, 1, v, c, 1, r, m);
      if (i) { const a = s0 + i * 2 - 2; this.ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  }

  /** Small ellipsoid or teardrop: seeds, florets, anthers, buds. `pinch` > 0 draws the far end out to a point. */
  blob(c: V3, axis: V3, len: number, r: number, around: number, along: number, color: Col, m: Mat = {}, pinch = 0) {
    this.begin();
    const d = nrm(axis), n = faceUp(d), b = crs(d, n), s0 = this.p.length / 3, w = around + 1, col = typeof color === 'function' ? color : () => color;
    for (let i = 0; i <= along; i++) {
      const v = i / along, th = v * Math.PI, rr = r * Math.sin(th) * (1 - pinch * v * v) + (i === 0 || i === along ? r * 0.02 : 0), y = -Math.cos(th) * len * 0.5;
      for (let j = 0; j <= around; j++) {
        const a = (j / around) * Math.PI * 2, q = add(mul(n, Math.cos(a)), b, Math.sin(a));
        this.vert(add(add(c, d, y), q, rr), nrm(add(mul(q, Math.sin(th) / r), d, (-Math.cos(th) * 2) / len)), (j / around) * 2 - 1, v, col((j / around) * 2 - 1, v), 0, 0, m);
      }
    }
    for (let i = 0; i < along; i++) for (let j = 0; j < around; j++) {
      const a = s0 + i * w + j, e = a + w;
      if (i > 0) this.ix.push(a, a + 1, e); if (i < along - 1) this.ix.push(a + 1, e + 1, e);
    }
  }

  /** Farthest level: of every three seed-sized parts keep one, grown to cover the same area. */
  private thin() {
    const out: number[] = []; let small = 0;
    this.parts.forEach(([v0, i0], k) => {
      const v1 = this.parts[k + 1]?.[0] ?? this.p.length / 3, i1 = this.parts[k + 1]?.[1] ?? this.ix.length, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let v = v0; v < v1; v++) for (let j = 0; j < 3; j++) { const x = this.p[v * 3 + j]!; lo[j] = Math.min(lo[j]!, x); hi[j] = Math.max(hi[j]!, x); }
      if (Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) < 0.0115) {
        if (small++ % 3) return;
        for (let v = v0; v < v1; v++) { for (let j = 0; j < 3; j++) { const c = (lo[j]! + hi[j]!) / 2; this.p[v * 3 + j] = c + (this.p[v * 3 + j]! - c) * 1.6; } this.a[v * 4 + 3]! *= 1.6; }
      }
      for (let i = i0; i < i1; i++) out.push(this.ix[i]!);
    });
    this.ix = out;
  }

  /** `flexH` is the height at which the plant bends freely; `aoH` the depth of the shaded base. flexH 0 = rigid litter. */
  build(flexH: number, aoH = 0.05, aoMin = 0.35): THREE.InstancedBufferGeometry {
    if (this.lod > 1) this.thin();
    const g = new THREE.InstancedBufferGeometry(), A = new Float32Array(this.a), nv = A.length / 4;
    for (let i = 0; i < nv; i++) {
      const y = Math.max(0, this.p[i * 3 + 1]!);
      A[i * 4] = flexH > 0 ? Math.pow(Math.min(1.15, y / flexH), 1.25) : 0;
      A[i * 4 + 1]! *= aoH > 0 ? lerp(aoMin, 1, sst(0, aoH, y)) : 1;
    }
    const u8 = (s: number[]) => new THREE.BufferAttribute(Uint8Array.from(s, (v) => Math.round(sat(v) * 255)), 4, true);
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('puv', new THREE.Float32BufferAttribute(this.uv, 4));
    g.setAttribute('pcol', u8(this.c)); g.setAttribute('paux', new THREE.BufferAttribute(A, 4)); g.setAttribute('pmat', u8(this.m));
    g.setIndex(nv > 65535 ? new THREE.Uint32BufferAttribute(this.ix, 1) : new THREE.Uint16BufferAttribute(this.ix, 1));
    g.instanceCount = 0;
    return g;
  }
}

/** Points of a stem that starts at `b` heading `dir`, wandering and leaning by `bend` radians toward azimuth `az`. */
export function stemPath(b: V3, dir: V3, len: number, segs: number, bend: number, az: number, wob = 0, seed = 0): V3[] {
  const out: V3[] = [[...b]]; let d = nrm(dir), p: V3 = [...b]; const k: V3 = nrm(crs([0, 1, 0], azel(az, 0)));
  for (let i = 0; i < segs; i++) {
    const t = (i + 0.5) / segs;
    d = rot(d, k, (bend / segs) * (0.4 + 1.2 * t));
    if (wob) d = nrm([d[0] + (h1(seed + Math.floor(t * 5) * 3.1) - 0.5) * wob, d[1], d[2] + (h1(seed + 9 + Math.floor(t * 5) * 2.3) - 0.5) * wob]);
    p = add(p, d, len / segs); out.push(p);
  }
  return out;
}
/** Position and tangent at parameter t of a polyline with equal segments. */
export function along(pts: readonly V3[], t: number): { p: V3; d: V3 } {
  const L = pts.length - 1, f = Math.min(0.99999, Math.max(0, t)) * L, i = Math.floor(f), a = pts[i]!, b = pts[i + 1]!;
  return { p: [lerp(a[0], b[0], f - i), lerp(a[1], b[1], f - i), lerp(a[2], b[2], f - i)], d: nrm(add(b, a, -1)) };
}
