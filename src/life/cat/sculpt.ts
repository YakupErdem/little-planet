/**
 * The cat as a signed distance field: skin surface (fur adds 3..16 mm on top), metres.
 * Curled in a C that opens to the front (-Z): ribcage and shoulder on the right, haunch on the left,
 * chin on the folded forepaws, tail wrapped round the front.
 */
import { clamp, smoothstep } from '../../core/noise.ts';
import { cross, dot, norm, type V3 } from '../../core/sphere.ts';

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** Math.hypot is several times slower than this in V8. */
const hyp = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z), len3 = (v: V3) => hyp(v[0], v[1], v[2]);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * h * k * (1 / 6); };

export interface Basis { o: V3; r: V3; u: V3; b: V3; s: number }
/** Frame looking along `fwd`, rolled by `roll` radians. b = -fwd so local -z is forward. */
function basis(o: V3, fwd: V3, roll = 0, scale = 1): Basis {
  const f = norm(fwd), r0 = norm(cross(f, [0, 1, 0])), u0 = cross(r0, f), c = Math.cos(roll), s = Math.sin(roll);
  return { o, s: scale, r: [r0[0] * c + u0[0] * s, r0[1] * c + u0[1] * s, r0[2] * c + u0[2] * s], u: [u0[0] * c - r0[0] * s, u0[1] * c - r0[1] * s, u0[2] * c - r0[2] * s], b: [-f[0], -f[1], -f[2]] };
}
export const toLocal = (B: Basis, p: V3): V3 => { const d = sub(p, B.o), k = 1 / B.s; return [dot(d, B.r) * k, dot(d, B.u) * k, dot(d, B.b) * k]; };
export const toWorld = (B: Basis, q: V3): V3 => add(add(add(B.o, B.r, q[0] * B.s), B.u, q[1] * B.s), B.b, q[2] * B.s);
export const dirWorld = (B: Basis, q: V3): V3 => add(add(add([0, 0, 0], B.r, q[0]), B.u, q[1]), B.b, q[2]);

function ellipsoid(q: V3, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): number {
  const x = q[0] - cx, y = q[1] - cy, z = q[2] - cz;
  const a = hyp(x / rx, y / ry, z / rz), b = hyp(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return b < 1e-9 ? -Math.min(rx, ry, rz) : (a * (a - 1)) / b;
}

/** Tapered tube through control points [x,y,z,r], resampled with Catmull-Rom. */
export class Tube {
  pts: number[][] = []; len: number[] = [0];
  constructor(ctrl: number[][], per = 4) {
    const n = ctrl.length;
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < per; k++) {
      const t = k / per, a = ctrl[Math.max(0, i - 1)]!, b = ctrl[i]!, c = ctrl[i + 1]!, d = ctrl[Math.min(n - 1, i + 2)]!;
      this.pts.push([0, 1, 2, 3].map((j) => 0.5 * (2 * b[j]! + (c[j]! - a[j]!) * t + (2 * a[j]! - 5 * b[j]! + 4 * c[j]! - d[j]!) * t * t + (3 * b[j]! - a[j]! - 3 * c[j]! + d[j]!) * t * t * t)));
    }
    this.pts.push(ctrl[n - 1]!);
    for (let i = 1; i < this.pts.length; i++) { const a = this.pts[i - 1]!, b = this.pts[i]!; this.len.push(this.len[i - 1]! + hyp(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!)); }
    this.seg = new Float64Array((this.pts.length - 1) * 9);
    for (let i = 0; i < this.pts.length - 1; i++) { const a = this.pts[i]!, b = this.pts[i + 1]!, x = b[0]! - a[0]!, y = b[1]! - a[1]!, z = b[2]! - a[2]!; this.seg.set([a[0]!, a[1]!, a[2]!, x, y, z, 1 / (x * x + y * y + z * z), a[3]!, b[3]! - a[3]!], i * 9); }
    for (const q of this.pts) for (let k = 0; k < 3; k++) { this.lo[k] = Math.min(this.lo[k]!, q[k]! - q[3]!); this.hi[k] = Math.max(this.hi[k]!, q[k]! + q[3]!); }
  }
  private seg: Float64Array; private lo = [1e9, 1e9, 1e9]; private hi = [-1e9, -1e9, -1e9];
  get total() { return this.len[this.len.length - 1]!; }
  // last query
  s = 0; tan: V3 = [0, 0, 1]; c: V3 = [0, 0, 0];
  dist(p: V3): number {
    const far = hyp(Math.max(this.lo[0]! - p[0], 0, p[0] - this.hi[0]!), Math.max(this.lo[1]! - p[1], 0, p[1] - this.hi[1]!), Math.max(this.lo[2]! - p[2], 0, p[2] - this.hi[2]!));
    if (far > 0.035) return far; // a lower bound is enough outside every blend radius
    let best = 1e9, bi = 0, bt = 0;
    const S = this.seg, x = p[0], y = p[1], z = p[2];
    for (let i = 0, o = 0; o < S.length; i++, o += 9) { // ax ay az, dx dy dz, 1/len2, r0, dr
      const ex = x - S[o]!, ey = y - S[o + 1]!, ez = z - S[o + 2]!, dx = S[o + 3]!, dy = S[o + 4]!, dz = S[o + 5]!;
      let t = (ex * dx + ey * dy + ez * dz) * S[o + 6]!; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ex - dx * t, qy = ey - dy * t, qz = ez - dz * t, d = Math.sqrt(qx * qx + qy * qy + qz * qz) - S[o + 7]! - S[o + 8]! * t;
      if (d < best) { best = d; bi = i; bt = t; }
    }
    const a = this.pts[bi]!, b = this.pts[bi + 1]!;
    this.s = lerp(this.len[bi]!, this.len[bi + 1]!, bt);
    this.tan = norm([b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!]);
    this.c = [lerp(a[0]!, b[0]!, bt), lerp(a[1]!, b[1]!, bt), lerp(a[2]!, b[2]!, bt)];
    return best;
  }
}

/** Rump -> neck. */
export const spine = new Tube([
  [-0.142, 0.060, -0.004, 0.056], [-0.128, 0.068, 0.036, 0.068], [-0.084, 0.072, 0.078, 0.072], [-0.014, 0.073, 0.097, 0.073],
  [0.056, 0.074, 0.080, 0.074], [0.104, 0.074, 0.030, 0.070], [0.112, 0.077, -0.022, 0.057], [0.082, 0.080, -0.062, 0.046],
]);
export const tail = new Tube([
  [-0.158, 0.050, 0.030, 0.021], [-0.190, 0.032, 0.004, 0.0170], [-0.200, 0.020, -0.046, 0.0150], [-0.176, 0.017, -0.102, 0.0142],
  [-0.124, 0.016, -0.144, 0.0138], [-0.058, 0.016, -0.166, 0.0135], [0.004, 0.0165, -0.171, 0.0122], [0.044, 0.017, -0.166, 0.0085],
]);
/** Near foreleg, elbow -> paw, lying under the chin; far foreleg peeks out beside it. */
export const foreA = new Tube([[0.128, 0.034, -0.030, 0.027], [0.110, 0.025, -0.084, 0.0195], [0.064, 0.0195, -0.121, 0.0145], [0.006, 0.0175, -0.137, 0.0150], [-0.018, 0.0165, -0.138, 0.0160]]);
export const foreB = new Tube([[0.09, 0.03, -0.04, 0.022], [0.048, 0.021, -0.082, 0.0145], [-0.008, 0.0175, -0.102, 0.0150], [-0.027, 0.0165, -0.104, 0.0155]]);
/** Hind foot: hock -> toes along the ground. */
export const hind = new Tube([[-0.132, 0.024, -0.072, 0.022], [-0.118, 0.018, -0.106, 0.0155], [-0.084, 0.0165, -0.122, 0.0155], [-0.066, 0.0165, -0.124, 0.0160]]);

export const HEAD = basis([0.047, 0.0715, -0.090], [-0.52, -0.17, -0.82], 0.15, 1.1);
export const HAUNCH = basis([-0.122, 0.062, -0.026], [0.42, -0.16, -0.9], 0.0);

export const EYE: V3 = [0.0195, 0.0035, -0.0325];

export function headSdf(q: V3): number {
  const p: V3 = [Math.abs(q[0]), q[1], q[2]];
  let d = ellipsoid(p, 0, 0.004, 0.006, 0.0395, 0.0355, 0.041); // cranium
  d = smin(d, ellipsoid(p, 0.0235, -0.0085, -0.0125, 0.0205, 0.0195, 0.022), 0.018); // cheeks
  d = smin(d, ellipsoid(p, 0, -0.001, -0.0255, 0.0165, 0.0175, 0.0205), 0.016); // bridge mass
  d = smin(d, ellipsoid(p, 0, -0.0075, -0.040, 0.0088, 0.0066, 0.0095), 0.008); // nose
  d = smin(d, ellipsoid(p, 0.0090, -0.0160, -0.0392, 0.0122, 0.0098, 0.0128), 0.006); // whisker pads
  d = smin(d, ellipsoid(p, 0, -0.0235, -0.0325, 0.0105, 0.0072, 0.0115), 0.008); // chin
  d = smin(d, ellipsoid(p, 0.0175, 0.0125, -0.0225, 0.0135, 0.0085, 0.0115), 0.012); // brow
  d = smin(d, ellipsoid(p, EYE[0], EYE[1] - 0.001, -0.0228, 0.0108, 0.0088, 0.0098), 0.004); // closed lid over the eyeball
  // tear trough between lid and nose bridge
  const g = hyp(p[0] - 0.0112, (p[1] + 0.001) * 0.6, p[2] + 0.0425) - 0.0052;
  d = -smin(-d, g, 0.007);
  return d;
}
function haunchSdf(q: V3): number {
  let d = ellipsoid(q, 0, 0, 0, 0.049, 0.056, 0.073);
  d = smin(d, ellipsoid(q, 0.008, -0.022, -0.045, 0.031, 0.031, 0.035), 0.03); // knee
  return d;
}
const toes = (p: V3, tip: V3, dir: V3, r: number): number => {
  const side = norm(cross(dir, [0, 1, 0]));
  let d = 1e9;
  for (const k of [-1.5, -0.5, 0.5, 1.5]) {
    const c = add(add(tip, side, k * r * 0.98), dir, r * (0.55 - Math.abs(k) * 0.33)), e = sub(p, c);
    d = smin(d, hyp(e[0], e[1] * 1.05 + 0.002, e[2]) - r * 0.92, 0.0012);
  }
  return d;
};
export const TOES: [V3, V3][] = [[[-0.029, 0.0125, -0.138], [-0.99, 0, 0.02]], [[-0.038, 0.0125, -0.105], [-0.99, 0, -0.08]], [[-0.055, 0.0125, -0.125], [0.99, 0, -0.03]]];

/** Distances to the individual masses, reused by the coat and the groom field. */
export interface Parts { body: number; head: number; haunch: number; tail: number; foreA: number; foreB: number; hind: number }
export function parts(p: V3, o: Parts): Parts {
  o.body = spine.dist(p); o.tail = tail.dist(p); o.foreA = foreA.dist(p); o.foreB = foreB.dist(p); o.hind = hind.dist(p);
  o.head = headSdf(toLocal(HEAD, p)) * HEAD.s; o.haunch = haunchSdf(toLocal(HAUNCH, p));
  if (o.foreA < 0.025) o.foreA = smin(o.foreA, toes(p, ...TOES[0]!, 0.0068), 0.006);
  if (o.foreB < 0.025) o.foreB = smin(o.foreB, toes(p, ...TOES[1]!, 0.0066), 0.006);
  if (o.hind < 0.025) o.hind = smin(o.hind, toes(p, ...TOES[2]!, 0.0068), 0.006);
  return o;
}
const tmp = {} as Parts;
export function sdf(p: V3): number {
  parts(p, tmp);
  let d = smin(tmp.body, tmp.haunch, 0.022);
  // shoulder blade and belly fill the C
  d = smin(d, ellipsoid(p, 0.116, 0.104, 0.004, 0.034, 0.050, 0.036), 0.028);
  d = smin(d, ellipsoid(p, -0.136, 0.112, 0.036, 0.030, 0.030, 0.036), 0.03);
  d = smin(d, ellipsoid(p, 0.066, 0.040, -0.066, 0.032, 0.026, 0.030), 0.015); // throat and chest ruff
  d = smin(d, ellipsoid(p, 0.0, 0.034, 0.010, 0.105, 0.045, 0.080), 0.03);
  d = smin(d, tmp.foreA, 0.012); d = smin(d, tmp.foreB, 0.008); d = smin(d, tmp.hind, 0.012);
  d = smin(d, tmp.head, 0.018);
  d = smin(d, tmp.tail, 0.006);
  return -smin(-d, p[1] + 0.001, 0.006); // rests on the ground
}
export function gradient(p: V3, e = 0.0015): V3 {
  return norm([
    sdf([p[0] + e, p[1], p[2]]) - sdf([p[0] - e, p[1], p[2]]),
    sdf([p[0], p[1] + e, p[2]]) - sdf([p[0], p[1] - e, p[2]]),
    sdf([p[0], p[1], p[2] + e]) - sdf([p[0], p[1], p[2] - e]),
  ]);
}

/** Evaluate all masses at p; groomAt / furLength / coat read the cached result (tubes keep their closest-point state). */
export const evalParts = (p: V3): Parts => parts(p, tmp);
/** Lie of the coat: nose to tail on head and body, down the limbs, always sagging a little. Call evalParts(p) first. */
export function groomAt(p: V3, n: V3 | null): V3 {
  const m = Math.min(tmp.body, tmp.head, tmp.haunch, tmp.tail, tmp.foreA, tmp.foreB, tmp.hind), w = (d: number) => Math.exp(-(d - m) / 0.007);
  let g: V3 = [0, -0.35, 0];
  g = add(g, spine.tan, -1.2 * w(tmp.body));
  g = add(g, tail.tan, 1.3 * w(tmp.tail));
  g = add(g, foreA.tan, w(tmp.foreA));
  g = add(g, foreB.tan, w(tmp.foreB));
  g = add(g, hind.tan, w(tmp.hind));
  const top = smoothstep(0.012, 0.050, toLocal(HAUNCH, p)[1]); // over the hip, then down the thigh: no whorl facing the viewer
  g = add(g, dirWorld(HAUNCH, [0.05 - 0.25 * top, -0.95 + 0.6 * top, -0.85 * top]), 1.3 * w(tmp.haunch));
  const h = toLocal(HEAD, p), fromNose = norm([h[0] * 0.9, h[1] + 0.006, h[2] + 0.05]);
  g = add(g, dirWorld(HEAD, fromNose), 1.6 * w(tmp.head));
  return n ? norm(add(g, n, -dot(g, n))) : norm(g);
}

/** Fur length in metres. Call evalParts(p) first. */
export function furLength(p: V3): number {
  const m = Math.min(tmp.body, tmp.head, tmp.haunch, tmp.tail, tmp.foreA, tmp.foreB, tmp.hind), w = (d: number) => Math.exp(-(d - m) / 0.005);
  const h = toLocal(HEAD, p), back = smoothstep(-0.045, 0.012, h[2]), cheek = smoothstep(0.018, 0.036, Math.abs(h[0])) * smoothstep(0.012, -0.012, h[1]);
  const paw = smoothstep(0.05, 0.0, foreA.total - foreA.s), pawB = smoothstep(0.05, 0.0, foreB.total - foreB.s), pawH = smoothstep(0.06, 0.0, hind.total - hind.s);
  const L: [number, number][] = [[w(tmp.body), 0.0118], [w(tmp.haunch), 0.0108], [w(tmp.tail), 0.0112], [w(tmp.head), 0.0016 + back * 0.0065 + cheek * 0.0045],
    [w(tmp.foreA), lerp(0.008, 0.0032, paw)], [w(tmp.foreB), lerp(0.008, 0.0032, pawB)], [w(tmp.hind), lerp(0.009, 0.0032, pawH)]];
  let s = 0, t = 0; for (const [a, l] of L) { s += a * l; t += a; }
  return s / t;
}

/** Surface nets in a space that is magnified round the face, so facial features get 3-4x finer triangles than the back. */
export function polygonise(cell: number, headScale: number): { pos: V3[]; idx: number[] } {
  const C = toWorld(HEAD, [0, -0.003, -0.026]), R0 = 0.052, R1 = 0.15;
  const radial = (r: number) => { // integral of slope lerp(headScale, 1, smoothstep)
    if (r < R0) return r * headScale;
    const t = Math.min(1, (r - R0) / (R1 - R0));
    return R0 * headScale + (R1 - R0) * (headScale * t + (1 - headScale) * (t * t * t - 0.5 * t * t * t * t)) + Math.max(0, r - R1);
  };
  const warp = (q: V3): V3 => { const r = hyp(q[0], q[1], q[2]), k = r < 1e-9 ? headScale : radial(r) / r; return [C[0] + q[0] * k, C[1] + q[1] * k, C[2] + q[2] * k]; };
  const lo: V3 = [-0.42, -0.22, -0.26], hi: V3 = [0.3, 0.24, 0.42], n = [0, 1, 2].map((a) => Math.ceil((hi[a]! - lo[a]!) / cell) + 1) as V3;
  const Q = (i: number, j: number, k: number): V3 => [lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell];
  const F = new Float32Array(n[0] * n[1] * n[2]), id = (i: number, j: number, k: number) => i + n[0] * (j + n[1] * k);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) F[id(i, j, k)] = sdf(warp(Q(i, j, k)));
  const vid = new Int32Array(F.length).fill(-1), pos: V3[] = [], idx: number[] = [];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0;
    const v = (a: number, b: number, d: number) => F[id(i + a, j + b, k + d)]!;
    const edge = (a: V3, b: V3) => { const x = v(...a), y = v(...b); if (x < 0 === y < 0) return; const t = x / (x - y); sx += a[0] + (b[0] - a[0]) * t; sy += a[1] + (b[1] - a[1]) * t; sz += a[2] + (b[2] - a[2]) * t; c++; };
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { edge([0, a, b], [1, a, b]); edge([a, 0, b], [a, 1, b]); edge([a, b, 0], [a, b, 1]); }
    if (!c) continue;
    let p = warp([lo[0] + (i + sx / c) * cell, lo[1] + (j + sy / c) * cell, lo[2] + (k + sz / c) * cell]);
    for (let it = 0; it < 4; it++) p = add(p, gradient(p), -sdf(p) * 0.9);
    vid[id(i, j, k)] = pos.length; pos.push(p);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    const P = [a, b, c, d].map((x) => pos[x]!) as [V3, V3, V3, V3];
    if (Math.max(P[0][1], P[1][1], P[2][1], P[3][1]) < 0.0025) return; // underside lies on the ground
    const d1 = len3(sub(P[0], P[2])), d2 = len3(sub(P[1], P[3]));
    const t = d1 < d2 ? [a, b, c, a, c, d] : [a, b, d, b, c, d];
    for (let i = 0; i < 6; i += 3) idx.push(t[i]!, t[i + (flip ? 2 : 1)]!, t[i + (flip ? 1 : 2)]!);
  };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const a = F[id(i, j, k)]! < 0;
    if (a !== F[id(i + 1, j, k)]! < 0) quad(vid[id(i, j - 1, k - 1)]!, vid[id(i, j, k - 1)]!, vid[id(i, j, k)]!, vid[id(i, j - 1, k)]!, !a);
    if (a !== F[id(i, j + 1, k)]! < 0) quad(vid[id(i - 1, j, k - 1)]!, vid[id(i - 1, j, k)]!, vid[id(i, j, k)]!, vid[id(i, j, k - 1)]!, !a);
    if (a !== F[id(i, j, k + 1)]! < 0) quad(vid[id(i - 1, j - 1, k)]!, vid[id(i, j - 1, k)]!, vid[id(i, j, k)]!, vid[id(i - 1, j, k)]!, !a);
  }
  return { pos, idx };
}
