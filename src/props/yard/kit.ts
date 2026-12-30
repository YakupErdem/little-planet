/**
 * Modelling kit for the yard props. Everything is a loft: rings of points joined along a length, so uv is always
 * (girth, length) in metres. `tint` (linear rgb) and `aux` (wear, dirt, random, free) carry the per-part look so a
 * whole prop can be merged into one or two draw calls.
 */
import * as THREE from 'three/webgpu';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { perlin } from '../../core/noise.ts';
import { merge, setAux, toCreasedNormals, type Geo, type P3, type P4 } from '../../geo/builders.ts';

export type RGB = readonly [number, number, number];
export const TAU = Math.PI * 2;
/** sRGB hex to linear rgb, optionally scaled. */
export const rgb = (hex: number, k = 1): RGB => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
export const mixRgb = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Vfn<T> = (p: THREE.Vector3, n: THREE.Vector3, i: number) => T;
/** Set tint and aux in one go. Values may be per-vertex functions. */
export function dress(g: Geo, tint: RGB | Vfn<RGB>, aux: P4 | Vfn<P4> = [0, 0, 0, 0]): Geo {
  const P = g.attributes.position!, Nn = g.attributes.normal, t = new Float32Array(P.count * 3), p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    if (typeof tint === 'function') { p.fromBufferAttribute(P, i); if (Nn) n.fromBufferAttribute(Nn, i); t.set(tint(p, n, i), i * 3); } else t.set(tint, i * 3);
  }
  g.setAttribute('tint', new THREE.BufferAttribute(t, 3));
  return setAux(g, aux);
}

/** Freeze the current positions as solid-texture coordinates (see `timber` and `stone`). `map` converts them to log/stone space. */
export function solid(g: Geo, map: (p: THREE.Vector3) => P3 = (p) => [p.x, p.y, p.z]): Geo {
  const P = g.attributes.position!, a = new Float32Array(P.count * 3), p = new THREE.Vector3(); for (let i = 0; i < P.count; i++) a.set(map(p.fromBufferAttribute(P, i)), i * 3);
  g.setAttribute('grain', new THREE.BufferAttribute(a, 3)); return g;
}
/** Merge parts and wrap them in a shadowed mesh. */
export function mesh(parts: Geo[], mat: THREE.Material, cast = true): THREE.Mesh {
  const m = new THREE.Mesh(merge(parts), mat); m.castShadow = cast; m.receiveShadow = true; return m;
}

export interface LoftOpts { capStart?: boolean; capEnd?: boolean; open?: boolean; crease?: number; orient?: boolean; /** start of uv.y */ v0?: number }
/** Join rings (flat xyz arrays, same point count). Closed round the girth unless `open`. Caps are flat with their own normals. */
export function loft(rings: number[][], o: LoftOpts = {}): Geo {
  const M = rings[0]!.length / 3, W = o.open ? M : M + 1, L = rings.length, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const cen = rings.map((r) => { let x = 0, y = 0, z = 0; for (let i = 0; i < M; i++) { x += r[i * 3]!; y += r[i * 3 + 1]!; z += r[i * 3 + 2]!; } return [x / M, y / M, z / M] as const; });
  // girth coordinate from the fattest ring so the texture does not swim
  let best = 0, us: number[] = [];
  for (const r of rings) {
    const u = [0]; for (let j = 1; j < W; j++) { const a = ((j - 1) % M) * 3, b = (j % M) * 3; u.push(u[j - 1]! + Math.hypot(r[a]! - r[b]!, r[a + 1]! - r[b + 1]!, r[a + 2]! - r[b + 2]!)); }
    if (u[W - 1]! > best) { best = u[W - 1]!; us = u; }
  }
  let v = o.v0 ?? 0;
  for (let i = 0; i < L; i++) {
    if (i) v += Math.hypot(cen[i]![0] - cen[i - 1]![0], cen[i]![1] - cen[i - 1]![1], cen[i]![2] - cen[i - 1]![2]);
    for (let j = 0; j < W; j++) { const k = (j % M) * 3, r = rings[i]!; pos.push(r[k]!, r[k + 1]!, r[k + 2]!); uv.push(us[j] ?? 0, v); }
  }
  for (let i = 0; i + 1 < L; i++) for (let j = 0; j + 1 < W; j++) { const a = i * W + j; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  const cap = (i: number, flip: boolean) => {
    const r = rings[i]!, c = cen[i]!, k = pos.length / 3; pos.push(...c); uv.push(0, i ? v : (o.v0 ?? 0));
    for (let j = 0; j < M; j++) { pos.push(r[j * 3]!, r[j * 3 + 1]!, r[j * 3 + 2]!); uv.push(us[j]! * 0.1, (i ? v : 0) + 0.004); }
    for (let j = 0; j < M; j++) { const a = k + 1 + j, b = k + 1 + ((j + 1) % M); if (flip) idx.push(k, a, b); else idx.push(k, b, a); }
  };
  if (o.capStart && !o.open) cap(0, true);
  if (o.capEnd && !o.open) cap(L - 1, false);
  if (!o.open && o.orient !== false) { // make sure the solid faces outward
    let vol = 0; for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i]! * 3, b = idx[i + 1]! * 3, c = idx[i + 2]! * 3, ox = pos[0]!, oy = pos[1]!, oz = pos[2]!;
      const ax = pos[a]! - ox, ay = pos[a + 1]! - oy, az = pos[a + 2]! - oz, bx = pos[b]! - ox, by = pos[b + 1]! - oy, bz = pos[b + 2]! - oz, cx = pos[c]! - ox, cy = pos[c + 1]! - oy, cz = pos[c + 2]! - oz;
      vol += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    }
    if (vol < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  if (o.crease) return toCreasedNormals(g, o.crease);
  g.computeVertexNormals();
  if (!o.open) { const n = g.attributes.normal!; for (let i = 0; i < L; i++) { const a = i * W, b = a + M, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); } }
  return g;
}

export const curveOf = (pts: readonly P3[], closed = false): THREE.Curve<THREE.Vector3> => pts.length === 2 ? new THREE.LineCurve3(new THREE.Vector3(...pts[0]!), new THREE.Vector3(...pts[1]!)) : new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'centripetal');

export interface PipeOpts { segs?: number; radial?: number; caps?: boolean; /** end rounding radius as fraction of r */ round?: number; flat?: number; /** twist about the axis in rad */ twist?: number; phase?: number; closed?: boolean }
/** Tube through points. `r` may vary with (t, angle). `flat` squashes one axis. Ends get a small rounded lip and a cap. */
export function pipe(pts: readonly P3[] | THREE.Curve<THREE.Vector3>, r: number | ((t: number, a: number) => number), o: PipeOpts = {}): Geo {
  const c = Array.isArray(pts) ? curveOf(pts as P3[], o.closed) : pts as THREE.Curve<THREE.Vector3>;
  const straight = c instanceof THREE.LineCurve3, segs = o.segs ?? (straight ? 1 : 24), M = o.radial ?? 10, rf = typeof r === 'number' ? () => r : r, fl = o.flat ?? 1;
  const fr = c.computeFrenetFrames(segs, !!o.closed), rings: number[][] = [], q = new THREE.Vector3();
  const ring = (i: number, k: number, push: number) => {
    const t = i / segs, N = fr.normals[i]!, B = fr.binormals[i]!, T = fr.tangents[i]!, tw = (o.twist ?? 0) * t + (o.phase ?? 0), a: number[] = []; c.getPointAt(t, q);
    for (let j = 0; j < M; j++) { const an = (j / M) * TAU, rr = rf(t, an) * k, x = Math.cos(an) * rr, y = Math.sin(an) * rr * fl, ct = Math.cos(tw), st = Math.sin(tw), u = x * ct - y * st, w = x * st + y * ct; a.push(q.x + N.x * u + B.x * w + T.x * push, q.y + N.y * u + B.y * w + T.y * push, q.z + N.z * u + B.z * w + T.z * push); }
    rings.push(a);
  };
  const cap = o.caps !== false && !o.closed, rd = o.round ?? 0.3, r0 = rf(0, 0), r1 = rf(1, 0);
  if (cap && rd > 0) { ring(0, 1 - rd, -r0 * rd); ring(0, 1 - rd * 0.3, -r0 * rd * 0.7); }
  for (let i = 0; i <= segs; i++) ring(i, 1, 0);
  if (cap && rd > 0) { ring(segs, 1 - rd * 0.3, r1 * rd * 0.7); ring(segs, 1 - rd, r1 * rd); }
  return loft(rings, { capStart: cap, capEnd: cap });
}

/** Revolve [radius, y] round Y, profile climbing on the outside (counter-clockwise); optional angular modulation. Sharp profile corners are creased. */
export function turn(profile: readonly (readonly [number, number])[], segs = 32, crease = 0.6, mod?: (a: number, r: number, y: number) => readonly [number, number]): Geo {
  const rings = profile.map(([r, y]) => { const a: number[] = []; for (let j = 0; j < segs; j++) { const an = (j / segs) * TAU, [rr, yy] = mod ? mod(an, r, y) : [r, y]; a.push(Math.cos(an) * Math.max(rr, 1e-5), yy, Math.sin(an) * Math.max(rr, 1e-5)); } return a; });
  const g = loft(rings, { orient: false });
  return crease > 0 ? toCreasedNormals(g, crease) : g;
}

/** Rounded rectangle outline, `n` points per corner, centred. Returns [x, z, cornerness][]. */
export function rrect(w: number, d: number, r: number, n = 3, mid = 1): [number, number, number][] {
  const o: [number, number, number][] = [], cs = [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const, rr = Math.min(r, w / 2.02, d / 2.02);
  for (let c = 0; c < 4; c++) {
    const [sx, sz, k] = cs[c]!;
    for (let i = 0; i < n; i++) { const a = (k + i / (n - 1)) * Math.PI / 2; o.push([sx * (w / 2 - rr) + Math.cos(a) * rr, sz * (d / 2 - rr) + Math.sin(a) * rr, 1]); }
    const [nx, nz, nk] = cs[(c + 1) % 4]!, a = (nk) * Math.PI / 2, p = o[o.length - 1]!, q = [nx * (w / 2 - rr) + Math.cos(a) * rr, nz * (d / 2 - rr) + Math.sin(a) * rr];
    for (let i = 1; i <= mid; i++) { const t = i / (mid + 1); o.push([lerp(p[0], q[0]!, t), lerp(p[1], q[1]!, t), 0]); }
  }
  return o;
}

export interface PlankOpts { segs?: number; bevel?: number; seed?: number; /** surface undulation, m */ rough?: number; /** long bend, m */ bow?: number; /** twist, rad */ twist?: number; /** taper at the +Y end */ taper?: number; dirt?: number; rand?: number; mid?: number; /** raggedness of the ends, m */ ragged?: number }
/** Sawn or hewn timber along +Y, centred in x/z, base at y=0. aux.x marks worn arrises, uv.y runs along the grain. */
export function plank(w: number, len: number, d: number, o: PlankOpts = {}): Geo {
  const segs = o.segs ?? Math.max(2, Math.round(len / 0.12)), s = (o.seed ?? 1) * 7.31, rough = o.rough ?? 0.0012, b = o.bevel ?? Math.min(w, d) * 0.12, out = rrect(w, d, b, 3, o.mid ?? 1), rings: number[][] = [], rag = o.ragged ?? 0;
  const ring = (y: number, k: number, pull: number) => {
    const t = y / len, tp = 1 - (o.taper ?? 0) * t, a: number[] = [], bx = (o.bow ?? 0) * Math.sin(t * Math.PI) + rough * 2 * perlin(s, y * 2.2, 3.3), bz = (o.bow ?? 0) * 0.6 * Math.sin(t * Math.PI * 1.3 + s), tw = (o.twist ?? 0) * (t - 0.5), c = Math.cos(tw), sn = Math.sin(tw);
    for (const [x, z] of out) {
      const n = 1 + (rough / Math.min(w, d)) * 2.4 * (perlin(x * 26 + s, y * 5, z * 26) + 0.5 * perlin(x * 60, y * 14 + s, z * 60)), X = x * tp * n - Math.sign(x) * Math.min(pull, w * 0.3), Z = z * tp * n - Math.sign(z) * Math.min(pull, d * 0.3);
      a.push(X * c - Z * sn + bx, y + k * rag * perlin(x * 40 + s * k, z * 40, 7.7), X * sn + Z * c + bz);
    } rings.push(a);
  };
  const e = Math.min(b * 0.7, len * 0.1); ring(0, 1, e); ring(e * 0.4, 1, e * 0.3); 
  for (let i = 0; i <= segs; i++) ring(lerp(e, len - e, i / segs), i === 0 || i === segs ? 0.6 : 0, 0);
  ring(len - e * 0.4, 1, e * 0.3); ring(len, 1, e);
  const g = loft(rings, { capStart: true, capEnd: true }), W = out.length + 1, L = rings.length, count = g.attributes.position!.count;
  const col = (i: number) => (i < W * L ? out[(i % W) % out.length]![2] : 0), row = (i: number) => (i < W * L ? Math.floor(i / W) : -1);
  return setAux(g, (_p, _n, i) => { const r = row(i); return [Math.max(col(i) * 0.75, r >= 0 && (r < 2 || r > L - 3) ? 1 : 0, r < 0 ? 0.35 : 0), o.dirt ?? 0, o.rand ?? ((o.seed ?? 1) * 0.618) % 1, count ? 0 : 0]; });
}

/** Hand-split timber along +Y from y=0: irregular facets, wandering girth, torn ends. aux.y (dirt) comes from `dirt(y)`. */
export function split(len: number, w: number, d: number, seed: number, o: { bow?: number; segs?: number; twist?: number; dirt?: (y: number) => number; ragged?: number; taper?: number; n?: number; splinter?: boolean; /** girth and line irregularity */ wild?: number } = {}): Geo {
  const s = seed * 5.37, K = o.n ?? 12, wl = o.wild ?? 1, segs = o.segs ?? Math.max(5, Math.round(len / 0.13)), rad: number[] = [], sharp: number[] = [], facets: [number, number][] = [], F = 5 + (Math.abs(Math.floor(seed * 13)) % 2);
  for (let i = 0; i < F; i++) facets.push([(i / F) * TAU + 0.55 * perlin(i * 3.7, s, 1.1), 0.84 + 0.26 * perlin(i * 2.3 + 9, s, 4.4)]);
  for (let j = 0; j < K; j++) { const a = (j / K) * TAU; let r = 1.22, r2 = 1.22; for (const [fa, fd] of facets) { const c = Math.cos(a - fa); if (c > 0.05) { const q = fd / c; if (q < r) { r2 = r; r = q; } else if (q < r2) r2 = q; } } rad.push(r); sharp.push(Math.max(0, 1 - (r2 - r) * 4)); }
  const rings: number[][] = [], rg = o.ragged ?? 0.012;
  const ring = (y: number, k: number, e: number) => {
    const t = y / len, a: number[] = [], tp = 1 - (o.taper ?? 0.08) * t, tw = (o.twist ?? 0.25) * (t - 0.5) + s, bx = (o.bow ?? 0) * 4 * t * (1 - t) + 0.09 * wl * w * perlin(y * 1.7, s, 2), bz = 0.12 * wl * d * perlin(y * 1.9, s, 8), girth = 1 + 0.13 * wl * perlin(y * 2.3, s, 5) + 0.05 * wl * perlin(y * 7, s, 9);
    for (let j = 0; j < K; j++) { const an = (j / K) * TAU, n = girth + 0.11 * wl * perlin(Math.cos(an) * 1.6 + s, y * 2.6, Math.sin(an) * 1.6) + 0.05 * perlin(Math.cos(an) * 5, y * 7, Math.sin(an) * 5 + s), r = rad[j]! * n * tp * k, x = Math.cos(an + tw) * r * w / 2, z = Math.sin(an + tw) * r * d / 2; a.push(x + bx, y + e * rg * ((o.splinter ? perlin(x * 45 + s, z * 45, e) * 2 : perlin(x * 16 + s, z * 16, e) * 0.5) + (x * Math.cos(s * 3) + z * Math.sin(s * 3)) / w), z + bz); }
    rings.push(a);
  };
  ring(0, 0.86, 1); ring(0.006, 0.97, 0.8); for (let i = 1; i < segs; i++) ring((i / segs) * len, 1, 0); ring(len - 0.006, 0.97, 0.8); ring(len, 0.86, 1);
  const g = loft(rings, { capStart: true, capEnd: true, crease: 0.75 }), rnd = (seed * 0.61803 + 10) % 1, P = g.attributes.position!;
  void P; return setAux(g, (p) => { const an = Math.atan2(p.z / d, p.x / w) - s, j = ((Math.round((an / TAU) * K) % K) + K) % K; return [sharp[j]! * 0.8, o.dirt ? o.dirt(p.y) : 0, rnd, 0]; });
}

/** Orient a +Y-built geometry so it runs from a to b. `roll` spins it about its own axis first. */
export function span(g: Geo, a: P3, b: P3, roll = 0): Geo {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), roll));
  return g.applyMatrix4(new THREE.Matrix4().compose(A, q, new THREE.Vector3(1, 1, 1)));
}
/** Helix points round the segment a..b. */
export function helix(a: P3, b: P3, r: number | ((t: number) => number), turns: number, per = 10): P3[] {
  const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), T = D.clone().normalize(), N = new THREE.Vector3(Math.abs(T.y) < 0.9 ? 0 : 1, Math.abs(T.y) < 0.9 ? 1 : 0, 0).cross(T).normalize(), B = T.clone().cross(N), out: P3[] = [], n = Math.ceil(turns * per);
  for (let i = 0; i <= n; i++) { const t = i / n, an = t * turns * TAU, R = typeof r === 'number' ? r : r(t), c = Math.cos(an) * R, s = Math.sin(an) * R; out.push([A.x + D.x * t + N.x * c + B.x * s, A.y + D.y * t + N.y * c + B.y * s, A.z + D.z * t + N.z * c + B.z * s]); }
  return out;
}
/** Lump with perlin displacement: stones, clods, fruit. Icosphere based so there is no pole pinch. */
export function lump(r: P3, seed: number, amp = 0.25, freq = 1.6, detail = 2, facet = 0): Geo {
  const g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const P = g.attributes.position!, v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).normalize(); const s = seed * 3.17;
    let k = 1 + amp * perlin(v.x * freq + s, v.y * freq, v.z * freq) + amp * 0.45 * perlin(v.x * freq * 2.3, v.y * freq * 2.3 + s, v.z * freq * 2.3);
    if (facet) for (let f = 0; f < 5; f++) { const a = Math.sin(s + f * 2.4), b = Math.cos(s * 1.7 + f * 1.9), c = Math.sin(s * 0.7 + f * 4.1), l = Math.hypot(a, b, c); const dd = (v.x * a + v.y * b + v.z * c) / l; if (dd * k > 1 - facet) k = lerp(k, (1 - facet) / dd, 0.8); }
    P.setXYZ(i, v.x * k * r[0], v.y * k * r[1], v.z * k * r[2]);
  }
  const m = new THREE.BufferGeometry(); m.setAttribute('position', P);
  const w = mergeV(m); w.computeVertexNormals(); return w;
}
const mergeV = (g: Geo) => mergeVertices(g, 1e-4);
/** Thin sheet from a surface function f(u, v), u and v in 0..1. `th` is the thickness, added on the back side. Edges are closed. */
export function sheet(f: (u: number, v: number) => P3, nu: number, nv: number, th: number, crease = 0.9, flip = false): Geo {
  const rings: number[][] = [], e = 1e-3, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), s = flip ? 1 : -1;
  for (let i = 0; i <= nv; i++) {
    const v = i / nv, top: number[] = [], bot: number[][] = [];
    for (let j = 0; j <= nu; j++) {
      const u = j / nu, p = f(u, v); a.set(...f(Math.min(1, u + e), v)); b.set(...f(Math.max(0, u - e), v)); c.set(...f(u, Math.min(1, v + e))); d.set(...f(u, Math.max(0, v - e)));
      a.sub(b); c.sub(d); a.cross(c).normalize(); top.push(...p); bot.push([p[0] + a.x * th * s, p[1] + a.y * th * s, p[2] + a.z * th * s]);
    }
    rings.push([...top, ...bot.reverse().flat()]);
  }
  return loft(rings, { capStart: true, capEnd: true, crease });
}
/** Flat strap following points in a plane whose normal is `n`; the strap is `w` wide along n and `t` thick. */
export function strap(pts: readonly P3[], n: P3, w: number, t: number, segs = 24, closed = false): Geo {
  const c = curveOf(pts, closed), Nn = new THREE.Vector3(...n).normalize(), rings: number[][] = [], q = new THREE.Vector3(), T = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    c.getPointAt(i / segs, q); c.getTangentAt(i / segs, T); const S = T.cross(Nn).normalize(), a: number[] = [];
    for (const [x, y] of rrect(w, t, t * 0.45, 2, 1)) a.push(q.x + Nn.x * x + S.x * y, q.y + Nn.y * x + S.y * y, q.z + Nn.z * x + S.z * y);
    rings.push(a);
  }
  return loft(rings, { capStart: !closed, capEnd: !closed, crease: 0.9 });
}
export const tris = (o: THREE.Object3D) => { let n = 0; o.traverse((c) => { const g = (c as THREE.Mesh).geometry; if (g) n += (g.index ? g.index.count : g.attributes.position!.count) / 3; }); return n; };
