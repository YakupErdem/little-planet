/**
 * Mower modelling kit: sheet-metal grids, exact tubes, fasteners, and `Bin`, which collects parts per material and
 * derives the weathering attributes (edge wear and cavities from real curvature, rust runs from fasteners).
 *
 * Vertex contract consumed by ../materials:
 *   aux  x edge wear, y dirt/cavity, z per-part random, w material specific (paint: rust run, metal: rust, matte: polish, print: wear, glass: lens)
 *   tint rgb linear base colour, a material specific (paint: 1 = never rotates so "up" is meaningful, metal/matte: base roughness)
 *   ao   baked ambient visibility
 */
import * as THREE from 'three/webgpu';
import { extrude, lathe, merge, mergeVertices, roundedBox, type Geo, type P3, type P4 } from '../../geo/builders.ts';
import { Rng } from '../../core/rng.ts';

export type { Geo, P3, P4 };
export type MatKey = 'paint' | 'metal' | 'matte' | 'vinyl' | 'print' | 'glass';
export const V = (p: P3) => new THREE.Vector3(p[0], p[1], p[2]);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const range = (n: number, a = 0, b = 1) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
/** Sorted union of sample positions, dropping near duplicates. */
export const lines = (...a: number[][]) => { const s = a.flat().sort((x, y) => x - y), o: number[] = []; for (const v of s) if (!o.length || v - o[o.length - 1]! > 4e-4) o.push(v); return o; };

/** Linear base colours. Paint is darker than its sRGB impression suggests; nothing below 0.02 or above 0.75. */
export const C = {
  red: [0.285, 0.0245, 0.0175], cream: [0.6, 0.52, 0.36], black: [0.022, 0.022, 0.023], enamelBlack: [0.028, 0.027, 0.026], crinkle: [0.026, 0.026, 0.027],
  steel: [0.46, 0.44, 0.41], zinc: [0.5, 0.5, 0.47], alu: [0.62, 0.61, 0.59], iron: [0.2, 0.185, 0.17], chrome: [0.6, 0.6, 0.6], brass: [0.6, 0.42, 0.18], blade: [0.42, 0.4, 0.37],
  rubber: [0.03, 0.029, 0.028], bakelite: [0.022, 0.02, 0.019], wireRed: [0.3, 0.03, 0.02], wireYellow: [0.45, 0.3, 0.05], belt: [0.035, 0.033, 0.031], orange: [0.65, 0.12, 0.02],
} as const;
export const tint = (c: readonly number[], a: number): P4 => [c[0]!, c[1]!, c[2]!, a];

/** Parametric sheet. uv is written in metres along the first row/column. `skip` drops cells (real holes). */
export function grid(f: (u: number, v: number) => P3, us: readonly number[], vs: readonly number[], o: { skip?: (u: number, v: number) => boolean; flip?: boolean } = {}): Geo {
  const nu = us.length, nv = vs.length, pos = new Float32Array(nu * nv * 3), uv = new Float32Array(nu * nv * 2), idx: number[] = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const p = f(us[i]!, vs[j]!), k = j * nu + i; pos.set(p, k * 3); }
  const d = (a: number, b: number) => Math.hypot(pos[a * 3]! - pos[b * 3]!, pos[a * 3 + 1]! - pos[b * 3 + 1]!, pos[a * 3 + 2]! - pos[b * 3 + 2]!);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const k = j * nu + i; uv[k * 2] = i ? uv[(k - 1) * 2]! + d(k, k - 1) : 0; uv[k * 2 + 1] = j ? uv[(k - nu) * 2 + 1]! + d(k, k - nu) : 0;
  }
  for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) {
    if (o.skip?.((us[i]! + us[i + 1]!) / 2, (vs[j]! + vs[j + 1]!) / 2)) continue;
    const a = j * nu + i, b = a + 1, c = a + nu, e = c + 1;
    if (o.flip) idx.push(a, c, b, b, c, e); else idx.push(a, b, c, b, e, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  weldNormals(g);
  return g;
}
const keyOf = (p: THREE.BufferAttribute, i: number, q = 2e4) => `${Math.round(p.getX(i) * q)},${Math.round(p.getY(i) * q)},${Math.round(p.getZ(i) * q)}`;
/** Average normals of coincident vertices whose normals agree within ~60 degrees (closed seams). */
export function weldNormals(g: Geo) {
  const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute, m = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) { const k = keyOf(p, i), a = m.get(k); if (a) a.push(i); else m.set(k, [i]); }
  const s = new THREE.Vector3(), t = new THREE.Vector3(), r = new THREE.Vector3();
  for (const a of m.values()) if (a.length > 1) {
    const out: [number, number, number][] = [];
    for (const i of a) { s.set(0, 0, 0); t.fromBufferAttribute(n, i); for (const j of a) { r.fromBufferAttribute(n, j); if (r.dot(t) > 0.5) s.add(r); } s.normalize(); out.push([s.x, s.y, s.z]); }
    a.forEach((i, k) => n.setXYZ(i, ...out[k]!));
  }
}
/** Give an open sheet real thickness `t` (inwards, against the normals) with closed borders, holes included. */
export function thicken(g: Geo, t: number): Geo {
  const p = g.attributes.position!, n = g.attributes.normal!, uv = g.attributes.uv!, ix = g.index!.array, c = p.count;
  const pos: number[] = [], nor: number[] = [], u: number[] = [], idx: number[] = Array.from(ix), use = new Map<number, [number, number]>();
  for (let s = 0; s < 2; s++) for (let i = 0; i < c; i++) {
    pos.push(p.getX(i) - n.getX(i) * t * s, p.getY(i) - n.getY(i) * t * s, p.getZ(i) - n.getZ(i) * t * s);
    const k = s ? -1 : 1; nor.push(n.getX(i) * k, n.getY(i) * k, n.getZ(i) * k); u.push(uv.getX(i), uv.getY(i));
  }
  for (let i = 0; i < ix.length; i += 3) {
    idx.push(ix[i]! + c, ix[i + 2]! + c, ix[i + 1]! + c);
    for (let e = 0; e < 3; e++) { const a = ix[i + e]!, b = ix[i + ((e + 1) % 3)]!, r = b * c + a; if (use.has(r)) use.delete(r); else use.set(a * c + b, [a, b]); }
  }
  const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3();
  for (const [a, b] of use.values()) {
    A.set(pos[a * 3]!, pos[a * 3 + 1]!, pos[a * 3 + 2]!); B.set(pos[b * 3]!, pos[b * 3 + 1]!, pos[b * 3 + 2]!); D.set(pos[(a + c) * 3]!, pos[(a + c) * 3 + 1]!, pos[(a + c) * 3 + 2]!);
    const N = D.sub(A).cross(B.clone().sub(A)).normalize(), k = pos.length / 3;
    for (const i of [a, b, a + c, b + c]) { pos.push(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!); nor.push(N.x, N.y, N.z); u.push(u[i * 2]!, u[i * 2 + 1]!); }
    idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); o.setIndex(idx);
  return o;
}
/** Tube through the given points exactly (parallel transport, no resampling). */
export function tube(pts: readonly THREE.Vector3[], r: number | ((i: number, a: number) => number), radial = 8, closed = false, caps = true, squash = 1, upHint?: THREE.Vector3): Geo {
  const n = pts.length, T: THREE.Vector3[] = [], pos: number[] = [], uv: number[] = [], idx: number[] = [], rf = typeof r === 'number' ? () => r : r;
  for (let i = 0; i < n; i++) { const a = pts[closed ? (i - 1 + n) % n : Math.max(i - 1, 0)]!, b = pts[closed ? (i + 1) % n : Math.min(i + 1, n - 1)]!; T.push(b.clone().sub(a).normalize()); }
  let N = upHint ? upHint.clone() : Math.abs(T[0]!.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const Ns: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) { if (upHint) N = upHint.clone(); N = N.clone().addScaledVector(T[i]!, -N.dot(T[i]!)).normalize(); Ns.push(N); }
  let len = 0; const rows = closed ? n + 1 : n, w = radial + 1;
  // spread the closing twist
  let tw = 0;
  if (closed && !upHint) { const e = Ns[n - 1]!.clone().addScaledVector(T[0]!, -Ns[n - 1]!.dot(T[0]!)).normalize(); tw = Math.atan2(new THREE.Vector3().crossVectors(e, Ns[0]!).dot(T[0]!), e.dot(Ns[0]!)); }
  for (let i = 0; i < rows; i++) {
    const k = i % n, c = pts[k]!, B = new THREE.Vector3().crossVectors(T[k]!, Ns[k]!); if (i) len += c.distanceTo(pts[(i - 1) % n]!);
    const ph = i === n ? 0 : (tw * i) / n;
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, rr = rf(k, a), x = Math.cos(a + ph) * rr, y = Math.sin(a + ph) * rr * squash;
      pos.push(c.x + Ns[k]!.x * x + B.x * y, c.y + Ns[k]!.y * x + B.y * y, c.z + Ns[k]!.z * x + B.z * y); uv.push((j / radial) * 6.28 * rr, len);
    }
  }
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < radial; j++) { const a = i * w + j; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  const g = new THREE.BufferGeometry();
  if (caps && !closed) for (const e of [0, n - 1]) {
    const c = pts[e]!, k = pos.length / 3; for (let j = 0; j <= radial; j++) { const q = (e * w + j) * 3; pos.push(pos[q]!, pos[q + 1]!, pos[q + 2]!); uv.push(0, 0); }
    pos.push(c.x, c.y, c.z); uv.push(0, 0); const m = k + radial + 1;
    for (let j = 0; j < radial; j++) if (e === 0) idx.push(m, k + j + 1, k + j); else idx.push(m, k + j, k + j + 1);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); weldNormals(g);
  return g;
}
/** Smooth path through control points, sampled evenly, then tubed. */
export const pipe = (p: readonly P3[], r: number | ((t: number, a: number) => number), segs = 24, radial = 10, closed = false, squash = 1, up?: THREE.Vector3) => {
  const c = new THREE.CatmullRomCurve3(p.map(V), closed, 'centripetal'), pts = c.getSpacedPoints(segs); if (closed) pts.pop();
  return tube(pts, typeof r === 'number' ? r : (i, a) => r(i / segs, a), radial, closed, true, squash, up);
};
/** Solid of revolution round Y; the profile may run either way, winding is chosen so the solid has positive volume. `inside` flips it (bowls seen from within). */
export const turned = (profile: readonly (readonly [number, number])[], segs = 24, crease = 0.6, inside = false) => {
  let v = 0; for (let i = 1; i < profile.length; i++) v += ((profile[i]![0] + profile[i - 1]![0]) / 2) ** 2 * (profile[i]![1] - profile[i - 1]![1]);
  return lathe((v < 0) !== inside ? [...profile].reverse() : profile, segs, crease);
};

const UP = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), S1 = new THREE.Vector3(1, 1, 1);
/** Put a +Y-up part at `pos` with its axis along `dir`. */
export function orient(g: Geo, pos: P3, dir: P3, twist = 0, scale = 1): Geo {
  Q.setFromUnitVectors(UP, V(dir).normalize()); Q2.setFromAxisAngle(UP, twist); Q.multiply(Q2);
  return g.applyMatrix4(M.compose(V(pos), Q, S1.set(scale, scale, scale)));
}
/** Rounded rectangle, optionally with extra control over each corner. */
export function rrect(w: number, h: number, r: number, cx = 0, cy = 0): THREE.Shape {
  const s = new THREE.Shape(), x = cx - w / 2, y = cy - h / 2; r = Math.min(r, w / 2.01, h / 2.01);
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
export const poly = (p: readonly (readonly [number, number])[]) => new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)));
/** Bent channel/angle section swept straight along X, from a centre-line polyline of the section. Real sheet thickness and bend radii. */
export function bracket(path: readonly (readonly [number, number])[], width: number, t = 0.003, bend = 0.006): Geo {
  const c: [number, number][] = [], n = path.length;
  path.forEach((p, i) => {
    if (i === 0 || i === n - 1) { c.push([p[0], p[1]]); return; }
    const a = path[i - 1]!, b = path[i + 1]!, la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), k = Math.min(bend, la / 2.1, lb / 2.1);
    for (const q of [0, 0.33, 0.67, 1]) { const x0 = p[0] + ((a[0] - p[0]) / la) * k, y0 = p[1] + ((a[1] - p[1]) / la) * k, x1 = p[0] + ((b[0] - p[0]) / lb) * k, y1 = p[1] + ((b[1] - p[1]) / lb) * k; c.push([(1 - q) ** 2 * x0 + 2 * q * (1 - q) * p[0] + q * q * x1, (1 - q) ** 2 * y0 + 2 * q * (1 - q) * p[1] + q * q * y1]); }
  });
  const L: [number, number][] = [], R: [number, number][] = [];
  c.forEach((p, i) => { const a = c[Math.max(i - 1, 0)]!, b = c[Math.min(i + 1, c.length - 1)]!, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; L.push([p[0] - (dy / l) * t / 2, p[1] + (dx / l) * t / 2]); R.push([p[0] + (dy / l) * t / 2, p[1] - (dx / l) * t / 2]); });
  return extrude(poly([...L, ...R.reverse()]), width, Math.min(0.0008, t / 3), 1).rotateY(-Math.PI / 2);
}

// ---- fasteners (cached templates) ------------------------------------------------------------
const cache = new Map<string, Geo>();
const cached = (k: string, f: () => Geo) => { let g = cache.get(k); if (!g) { g = f(); if (!g.index) g = mergeVertices(g, 1e-5); cache.set(k, g); } return g.clone(); };
export type FastenerKind = 'hex' | 'slot' | 'phillips' | 'rivet' | 'carriage';
/** Unit fastener, head across-flats = 1, seated at y=0. */
const fastener = (k: FastenerKind): Geo => cached(k, () => {
  if (k === 'hex') return merge([
    turned([[0, 0.72], [0.4, 0.72], [0.5, 0.66], [0.565, 0.58], [0.565, 0.12]], 6, 0.3), turned([[0.3, 0.13], [0.92, 0.13], [0.98, 0]], 12, 0.5)]);
  if (k === 'rivet') return turned([[0, 0.34], [0.2, 0.32], [0.4, 0.2], [0.5, 0]], 9, 0);
  if (k === 'carriage') return merge([turned([[0, 0.42], [0.25, 0.4], [0.5, 0.29], [0.68, 0.1], [0.7, 0]], 16, 0)]);
  // slotted / cross pan head: dome with modelled slot
  const s = k === 'slot' ? [[0.09, 0.6]] : [[0.075, 0.36], [0.36, 0.075]];
  const us = k === 'slot' ? [-1, -0.72, -0.4, -0.12, -0.085, 0.085, 0.12, 0.4, 0.72, 1] : [-1, -0.8, -0.44, -0.37, -0.1, -0.07, 0.07, 0.1, 0.37, 0.44, 0.8, 1], h = (x: number, z: number) => 0.34 * Math.sqrt(Math.max(0, 1 - 0.72 * (x * x + z * z) * 4)) * 1.02;
  return merge([grid((u, v) => {
    const m = Math.max(Math.abs(u), Math.abs(v)), l = Math.hypot(u, v) || 1, x = ((u * m) / l) * 0.5, z = ((v * m) / l) * 0.5;
    return [x, h(x, z) - (s.some(([a, b]) => Math.abs(x) < a! * 0.52 && Math.abs(z) < b! * 0.52 + 0.02) ? 0.17 : 0), z];
  }, us, us, { flip: true }), turned([[0.5, h(0.5, 0)], [0.52, 0]], 12, 0.4)]);
});

export interface PartOpts { /** multiplies curvature wear */ wear?: number; dirt?: number; w?: number; rand?: number; fn?: (p: THREE.Vector3, n: THREE.Vector3, a: [number, number, number, number]) => void; /** skip curvature analysis */ flat?: boolean }
interface Bleed { x: number; y: number; z: number; s: number; r: number }

/** Edge wear and cavities from surface curvature: a 3 mm bevel or a rolled lip lights up, a 50 mm crown does not. */
function curvature(g: Geo): { wear: Float32Array; cav: Float32Array } {
  const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute, ix = g.index!.array, c = p.count;
  const id = new Uint32Array(c), m = new Map<string, number>(), N: number[] = [];
  for (let i = 0; i < c; i++) { const k = keyOf(p, i); let j = m.get(k); if (j === undefined) { j = m.size; m.set(k, j); N.push(0, 0, 0); } id[i] = j; N[j * 3]! += n.getX(i); N[j * 3 + 1]! += n.getY(i); N[j * 3 + 2]! += n.getZ(i); }
  for (let j = 0; j < m.size; j++) { const l = Math.hypot(N[j * 3]!, N[j * 3 + 1]!, N[j * 3 + 2]!) || 1; N[j * 3]! /= l; N[j * 3 + 1]! /= l; N[j * 3 + 2]! /= l; }
  const hi = new Float32Array(m.size), lo = new Float32Array(m.size);
  for (let i = 0; i < ix.length; i++) {
    const a = ix[i]!, b = ix[i % 3 === 2 ? i - 2 : i + 1]!, A = id[a]!, B = id[b]!; if (A === B) continue;
    const dx = p.getX(a) - p.getX(b), dy = p.getY(a) - p.getY(b), dz = p.getZ(a) - p.getZ(b), d2 = dx * dx + dy * dy + dz * dz;
    const k = ((N[A * 3]! - N[B * 3]!) * dx + (N[A * 3 + 1]! - N[B * 3 + 1]!) * dy + (N[A * 3 + 2]! - N[B * 3 + 2]!) * dz) / Math.max(d2, 1e-9);
    if (k > hi[A]!) hi[A] = k; if (k > hi[B]!) hi[B] = k; if (k < lo[A]!) lo[A] = k; if (k < lo[B]!) lo[B] = k;
  }
  // a vertex that also spans a wide flat face must not smear its edge wear across it
  const reach = new Float32Array(c), P = (i: number, o: THREE.Vector3) => o.fromBufferAttribute(p, i), A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3();
  for (let i = 0; i < ix.length; i += 3) { P(ix[i]!, A); P(ix[i + 1]!, B); P(ix[i + 2]!, D); const l = Math.max(A.distanceTo(B), B.distanceTo(D), D.distanceTo(A)), h = B.sub(A).cross(D.sub(A)).length() / (l || 1), r = Math.max(h, l > 0.05 && h > 0.003 ? 0.02 : 0); for (let k = 0; k < 3; k++) reach[ix[i + k]!] = Math.max(reach[ix[i + k]!]!, r); }
  const wear = new Float32Array(c), cav = new Float32Array(c);
  for (let i = 0; i < c; i++) { const f = 1 - smooth(0.006, 0.018, reach[i]!) * 0.94; wear[i] = f * smooth(55, 330, hi[id[i]!]!) * (1 - smooth(60, 300, -lo[id[i]!]!) * 0.7); cav[i] = f * smooth(40, 260, -lo[id[i]!]!); }
  return { wear, cav };
}

/** Remove zero-area triangles (lathe poles, collapsed grid ends). */
function dropSlivers(g: Geo) {
  const p = g.attributes.position as THREE.BufferAttribute, ix = g.index!.array, out: number[] = [], A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3();
  for (let i = 0; i < ix.length; i += 3) { A.fromBufferAttribute(p, ix[i]!); B.fromBufferAttribute(p, ix[i + 1]!).sub(A); D.fromBufferAttribute(p, ix[i + 2]!).sub(A); if (B.cross(D).lengthSq() > 1e-17) out.push(ix[i]!, ix[i + 1]!, ix[i + 2]!); }
  if (out.length < ix.length) g.setIndex(out);
}
export class Bin {
  parts: Record<MatKey, Geo[]> = { paint: [], metal: [], matte: [], vinyl: [], print: [], glass: [] };
  bleeds: Bleed[] = [];
  readonly rng: Rng;
  constructor(seed: number) { this.rng = new Rng(seed); }
  add(m: MatKey, g0: Geo, t: P4, o: PartOpts = {}): Geo {
    const g = g0.index ? g0 : mergeVertices(g0, 1e-5); if (!g.attributes.normal) g.computeVertexNormals(); dropSlivers(g);
    const c = g.attributes.position!.count, aux = new Float32Array(c * 4), tn = new Float32Array(c * 4), z = o.rand ?? this.rng.next();
    const k = o.flat ? null : curvature(g), p = new THREE.Vector3(), n = new THREE.Vector3(), a: [number, number, number, number] = [0, 0, 0, 0];
    for (let i = 0; i < c; i++) {
      a[0] = k ? k.wear[i]! * (o.wear ?? 1) : 0; a[1] = clamp((o.dirt ?? 0) + (k ? k.cav[i]! * 0.6 : 0)); a[2] = z; a[3] = o.w ?? 0;
      if (o.fn) { p.fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, i); n.fromBufferAttribute(g.attributes.normal as THREE.BufferAttribute, i); o.fn(p, n, a); }
      aux.set(a, i * 4); tn.set(t, i * 4);
    }
    g.setAttribute('aux', new THREE.BufferAttribute(aux, 4)); g.setAttribute('tint', new THREE.BufferAttribute(tn, 4)); g.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(c).fill(1), 1));
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'aux', 'tint', 'ao'].includes(name)) g.deleteAttribute(name);
    this.parts[m].push(g); return g;
  }
  /** Bolt, screw or rivet seated on a surface; leaves a rust run in the paint below it. `size` = head across flats. */
  bolt(kind: FastenerKind, pos: P3, dir: P3, size: number, o: { rust?: number; bleed?: number; col?: readonly number[]; rough?: number } = {}) {
    const rust = o.rust ?? this.rng.range(0.25, 0.75);
    this.add('metal', orient(fastener(kind), pos, dir, this.rng.range(0, 6.28), size), tint(o.col ?? C.zinc, o.rough ?? 0.42), { w: rust, dirt: 0.25, wear: 0.8 });
    const b = o.bleed ?? rust; if (b > 0) this.bleeds.push({ x: pos[0], y: pos[1], z: pos[2], s: b, r: size * 0.8 });
  }
  /** Write rust runs (aux.w of painted parts) from every fastener and extra source. */
  applyBleeds() {
    const L = 0.11;
    for (const g of this.parts.paint) {
      const p = g.attributes.position!, a = g.attributes.aux as THREE.BufferAttribute; g.computeBoundingBox(); const bb = g.boundingBox!;
      const near = this.bleeds.filter((b) => b.x > bb.min.x - 0.02 && b.x < bb.max.x + 0.02 && b.z > bb.min.z - 0.02 && b.z < bb.max.z + 0.02 && b.y > bb.min.y - 0.01 && b.y < bb.max.y + L);
      if (!near.length) continue;
      for (let i = 0; i < p.count; i++) {
        let m = a.getW(i); const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        for (const b of near) {
          const dy = b.y - y, h = Math.hypot(b.x - x, b.z - z), r = Math.hypot(h, dy), w = b.r + 0.004;
          const halo = 1 - smooth(w * 0.7, w * 2, r), run = dy > 0 && dy < L ? (1 - smooth(w * 0.5, w * 1.5, h)) * (1 - dy / L) : 0;
          m = Math.max(m, b.s * Math.max(halo, run * 0.9));
        }
        a.setW(i, m);
      }
    }
  }
}
export { roundedBox, extrude, lathe, merge, mergeVertices };
import { regionUv, type Region } from '../materials/atlas.ts';
/** Conforming decal/label patch: `f` maps the unit square to space, uv points into the print atlas. */
export function decal(r: Region, f: (u: number, v: number) => P3, nu = 2, nv = 2): Geo {
  const us = range(nu), vs = range(nv), g = grid(f, us, vs), uv = g.attributes.uv!;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) uv.setXY(j * (nu + 1) + i, ...regionUv(r, us[i]!, vs[j]!));
  return g;
}
