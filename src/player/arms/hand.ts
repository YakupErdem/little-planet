/**
 * Left-hand anatomy and grip solver, shared by the bake script and the runtime rig.
 *
 * Hand space (millimetres, LEFT hand): origin = wrist joint centre, +X distal (towards the middle knuckle), +Y dorsal
 * (back of the hand), +Z radial (thumb side). The right arm is the exact mirror image.
 *
 * The bind pose IS the grip: the rim of the steering wheel is a known torus in hand space, every phalanx is
 * flexed until its flesh touches that torus. So the pose seen 95 % of the time is never the result of skinning.
 */
import { MOWER } from '../../vehicle/spec.ts';
import { add, cross, dot, len, lerp, mul, norm, perp, sub, type RV, type V } from './vec.ts';

const DEG = Math.PI / 180, S = MOWER.steering;
/** Bone lengths of the arm, metres. */
export const UPPER = 0.305, FORE = 0.264;
/** Rest angle of the left grip on the rim (rad, clockwise from 12 o'clock as the driver sees it): about ten o'clock. */
export const REST = -49 * DEG;
/** PHI: how far the palm is rolled over the outside of the rim. BETA: obliqueness of the rim across the palm. */
const PHI = 48 * DEG, BETA = 30 * DEG;
/** Point of the rim axis under the palm at z = 0. */
const A: RV = [80, -26.5, 0];

export const RIM_R = S.radius * 1000, RIM_r = S.rimRadius * 1000;
const Th: V = [Math.sin(BETA), 0, Math.cos(BETA)], Xp: V = [Math.cos(BETA), 0, -Math.sin(BETA)];
/** Wheel frame expressed in hand space: tangent (clockwise), outward radial, rim normal (towards the driver). */
export const RIM = {
  T: Th,
  E: add(mul(Xp, Math.cos(PHI)), [0, 1, 0], Math.sin(PHI)),
  N: add(mul([0, 1, 0], Math.cos(PHI)), Xp, -Math.sin(PHI)),
  C: [0, 0, 0] as V,
};
RIM.C = add(A, RIM.E, -RIM_R);
/** Rim centre line at arc length s (mm) from the grip, positive towards the thumb. */
export const rimAt = (s: number): V => { const a = s / RIM_R; return add(add(RIM.C, RIM.E, RIM_R * Math.cos(a)), RIM.T, RIM_R * Math.sin(a)); };
export const rimTangent = (s: number): V => { const a = s / RIM_R; return add(mul(RIM.E, -Math.sin(a)), RIM.T, Math.cos(a)); };
/** Distance to the rim centre circle. */
export const rimDist = (p: RV): number => {
  const x = p[0] - RIM.C[0], y = p[1] - RIM.C[1], z = p[2] - RIM.C[2], h = x * RIM.N[0] + y * RIM.N[1] + z * RIM.N[2];
  return Math.hypot(Math.sqrt(Math.max(0, x * x + y * y + z * z - h * h)) - RIM_R, h);
};

export interface Finger {
  /** joint centres: MCP, PIP, DIP, centre of the tip sphere */ j: [V, V, V, V];
  /** radii at those joints */ r: [number, number, number, number];
  /** flexion axis (unit), flexion angles (rad) */ axis: V; flex: [number, number, number];
}
const FINGERS = [
  { m: [90, 1, 29.5], l: [45, 26, 17], r: [10.2, 9.5, 8.2, 7.0], dev: 9 },
  { m: [92.5, 3, 9], l: [50, 30, 18], r: [10.4, 9.8, 8.5, 7.2], dev: 10 },
  { m: [86, 1.5, -11], l: [46, 28, 18], r: [9.8, 9.2, 8.0, 6.9], dev: 10 },
  { m: [77, -3, -30], l: [36, 21, 16], r: [8.8, 8.1, 7.1, 6.1], dev: 8 },
] as const;

function curl(m: RV, l: readonly number[], r: readonly number[], dev: number): Finger {
  const u: V = [Math.cos(dev * DEG), 0, -Math.sin(dev * DEG)], axis = norm(cross([0, 1, 0], u)), dir = (f: number): V => add(mul(u, Math.cos(f)), [0, -1, 0], Math.sin(f));
  const near = (a: V, b: V, ra: number, rb: number) => { let d = 1e9; for (let i = 2; i <= 10; i++) { const t = i / 10; d = Math.min(d, rimDist(lerp(a, b, t)) - (ra + (rb - ra) * t) * 0.9); } return d - RIM_r; };
  const j: V[] = [m as V], flex: number[] = [], max = [82, 108, 62];
  let total = 0;
  for (let k = 0; k < 3; k++) {
    let f = k === 0 ? 15 * DEG : 20 * DEG;
    while (f < max[k]! * DEG && near(j[k]!, add(j[k]!, dir(total + f + 0.5 * DEG), l[k]!), r[k]!, r[k + 1]!) > (k === 2 ? 0 : -0.4)) f += 0.5 * DEG;
    flex.push(f); total += f; j.push(add(j[k]!, dir(total), l[k]!));
  }
  return { j: j as Finger['j'], r: r as unknown as Finger['r'], axis, flex: flex as Finger['flex'] };
}

const wheelFingers: Finger[] = FINGERS.map((f) => curl(f.m, f.l, f.r, f.dev));

/** Thumb: CMC, MCP, IP, tip-sphere centre. Pad rests on the driver-side face of the rim, pointing along it. */
const wheelThumb = (() => {
  const cmc: V = [17, -11, 19], l1 = 46, l2 = 33, l3 = 20, r: Finger['r'] = [13, 10.6, 10.2, 8.2];
  const s = 66.5, c = rimAt(s), t = rimTangent(s), up = perp([0, 1, 0], t), back = norm(cross(t, up)); // back = towards the wrist
  const psi = 50 * DEG, side = back[0] < 0 ? back : mul(back, -1), n = add(mul(up, Math.cos(psi)), side, Math.sin(psi)); // rim surface normal under the pad
  const pad = add(c, n, RIM_r + 8.3), d = norm(add(add(t, side, -0.3), n, -0.1)), ip = add(pad, d, -11), tip = add(ip, d, l3);
  const v = sub(ip, cmc), L = Math.min(len(v), l1 + l2 - 0.5), w = norm(v), a = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const pole = perp([-0.2, 0.75, 0.7], w), mcp = add(add(cmc, w, a), pole, h);
  return { j: [cmc, mcp, ip, tip] as [V, V, V, V], r, nail: n, reach: len(v) / (l1 + l2), bend: Math.acos(Math.min(1, dot(norm(sub(mcp, cmc)), norm(sub(ip, mcp))))) / DEG, bend2: Math.acos(Math.min(1, dot(norm(sub(ip, mcp)), d))) / DEG };
})();

// ---- the same hand closed round something else ---------------------------------------------------
type Thumb = typeof wheelThumb; export type M4 = readonly number[];
/** Rotation (quaternion) about a point, as 3x4 rows. */
const about = (q: ArrayLike<number>, i: number, c: RV): number[] => { const x = q[i]!, y = q[i + 1]!, z = q[i + 2]!, w = q[i + 3]!, r = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0, 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0, 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0]; for (let k = 0; k < 3; k++) r[k * 4 + 3] = c[k]! - (r[k * 4]! * c[0] + r[k * 4 + 1]! * c[1] + r[k * 4 + 2]! * c[2]); return r; };
const mulM = (a: M4, b: M4): number[] => { const o: number[] = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o.push(a[r * 4]! * b[c]! + a[r * 4 + 1]! * b[4 + c]! + a[r * 4 + 2]! * b[8 + c]! + (c === 3 ? a[r * 4 + 3]! : 0)); return o; };
const pointM = (m: M4, p: RV): V => [0, 1, 2].map((r) => m[r * 4]! * p[0] + m[r * 4 + 1]! * p[1] + m[r * 4 + 2]! * p[2] + m[r * 4 + 3]!) as V, dirM = (m: M4, p: RV): V => [0, 1, 2].map((r) => m[r * 4]! * p[0] + m[r * 4 + 1]! * p[1] + m[r * 4 + 2]! * p[2]) as V;
/** Fifteen joint rotations (thumb first, as in gripData.ts) applied to the wheel grip: new joints, and where every phalanx went. */
export function posed(q: ArrayLike<number>) {
  const moved: number[][] = [], chain = (j: readonly V[], at: number) => { let M: number[] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; const out: V[] = [j[0]!]; for (let k = 0; k < 3; k++) { M = mulM(M, about(q, (at * 3 + k) * 4, j[k]!)); moved.push(M); out.push(pointM(M, j[k + 1]!)); } return { j: out as [V, V, V, V], M }; };
  const t = chain(wheelThumb.j, 0), th: Thumb = { ...wheelThumb, j: t.j, nail: norm(dirM(t.M, wheelThumb.nail)) };
  return { thumb: th, fingers: wheelFingers.map((f, i): Finger => { const c = chain(f.j, i + 1); return { ...f, j: c.j, axis: norm(dirM(c.M, f.axis)) }; }), moved };
}
/** Set by bakeHands.ts before this module loads: the grip to model the hand in, and what it holds (signed distance in hand space, mm). */
const bind = (globalThis as { __bind?: { q: number[]; solid: (p: RV) => number } }).__bind, own = bind ? posed(bind.q) : null;
/** Index, middle, ring, little. */
export const fingers: Finger[] = own?.fingers ?? wheelFingers, thumb: Thumb = own?.thumb ?? wheelThumb;
/** Distance to what the hand holds. */
export const solid: (p: RV) => number = bind?.solid ?? ((p) => rimDist(p) - RIM_r); export const onWheel = !bind;

// ---- placement in the chassis -----------------------------------------------------------------
const ct = Math.cos(S.tilt), st = Math.sin(S.tilt);
export interface Frame { o: V; x: V; y: V; z: V }
/** Chassis-local hand frame (metres) for the left hand holding the rim at angle `th`. */
export function handOnRim(th: number): Frame {
  const s = Math.sin(th), c = Math.cos(th), E: V = [s, st * c, -ct * c], T: V = [c, -st * s, ct * s], N: V = [0, ct, st];
  const map = (p: RV): V => add(add(mul(E, dot(p, RIM.E)), T, dot(p, RIM.T)), N, dot(p, RIM.N));
  const o = add(S.center, map(mul(RIM.C, -0.001)));
  return { o, x: map([1, 0, 0]), y: map([0, 1, 0]), z: map([0, 0, 1]) };
}
/** Two-bone solve. `sw` swings the elbow outwards (left) from hanging straight down. */
export function solveElbow(sh: RV, wr: RV, sw: number): V {
  const d = sub(wr, sh), L = Math.min(len(d), (UPPER + FORE) * 0.999), u = norm(d), a = (UPPER * UPPER - FORE * FORE + L * L) / (2 * L), h = Math.sqrt(Math.max(0, UPPER * UPPER - a * a));
  const down = perp([0, -1, 0], u), c = cross(u, down), out = c[0] > 0 ? mul(c, -1) : c;
  return add(add(sh, u, a), add(mul(down, Math.cos(sw)), out, Math.sin(sw)), h);
}
export const REST_SWIVEL = 10 * DEG;
/** Rest pose of the left arm, which is also the bind pose. All in hand space, millimetres. */
export const rest = (() => {
  const H = handOnRim(REST), sh = MOWER.shoulders[0], el = solveElbow(sh, H.o, REST_SWIVEL);
  const toHand = (p: RV): V => { const q = sub(p, H.o); return [dot(q, H.x) * 1000, dot(q, H.y) * 1000, dot(q, H.z) * 1000]; };
  const elbow = toHand(el), shoulder = toHand(sh), f = norm(mul(elbow, -1));
  /** elbow hinge axis pointing to the outside of the arm */
  let hinge = norm(cross(sub(shoulder, elbow), mul(elbow, -1)));
  const left = sub(toHand(add(el, [-1, 0, 0])), elbow); if (dot(hinge, left) < 0) hinge = mul(hinge, -1);
  return { H, elbow, shoulder, hinge, fore: f, dev: Math.asin(f[2]) / DEG, ext: Math.asin(f[1]) / DEG };
})();

/** Skeleton. Every bone is a direct child of the arm root; parents are resolved by the solver in rig.ts. */
export const BONES = ['upper', 'elbow', 'foreA', 'foreB', 'foreC', 'hand', 'th0', 'th1', 'th2', 'in0', 'in1', 'in2', 'mi0', 'mi1', 'mi2', 'ri0', 'ri1', 'ri2', 'li0', 'li1', 'li2'] as const;
export const B = { upper: 0, elbow: 1, foreA: 2, foreB: 3, foreC: 4, hand: 5, thumb: 6, finger: 9 } as const;
/** Distance from the wrist (mm, along the forearm) where the twist bones C, B, A have full weight. */
export const TWIST_T = [28, 128, 226] as const;
export interface Nail { o: V; u: V; v: V; w: V; width: number; length: number; rw: number; ru: number; bone: number }
/** Nail plate frames: origin on the plate centre line at the free edge, u distal, v outward, w lateral. */
export const nailsOf = (thumb: Thumb, fingers: Finger[]): Nail[] => [thumb, ...fingers].map((f, i) => {
  const u = norm(sub(f.j[3], f.j[2])), v = i === 0 ? perp(thumb.nail, u) : norm(cross(u, fingers[i - 1]!.axis)), w = norm(cross(u, v));
  const width = [13.8, 11, 11.6, 10.7, 9][i]!, length = [14, 11.6, 12.2, 11.4, 9.6][i]!, r = f.r[3], L = len(sub(f.j[3], f.j[2]));
  const vv = dot(v, i === 0 ? thumb.nail : [0, 0, 0]) < 0 ? mul(v, -1) : v;
  return { o: add(add(f.j[2], u, L + r * 0.62), vv, r * (i === 0 ? 0.86 : 0.88)), u, v: vv, w, width, length, rw: width * (i === 0 ? 0.8 : 0.66), ru: i === 0 ? 46 : 30, bone: i === 0 ? B.thumb + 2 : B.finger + (i - 1) * 3 + 2 };
});
export const nails = nailsOf(thumb, fingers);
/** Plate height above the nail frame plane. a = distance back from the free edge, w = lateral offset. */
export const nailHeight = (n: Nail, a: number, w: number) => Math.sqrt(Math.max(0.5, n.rw * n.rw - w * w)) - n.rw - ((a - n.length * 0.55) ** 2 - (n.length * 0.55) ** 2) / (2 * n.ru) ;
/** Signed distance to the plate outline (negative inside). Open at the free edge. */
export const nailOutline = (n: Nail, a: number, w: number) => {
  const c = n.width * 0.42, hx = n.width / 2 - c, qx = Math.abs(w) - hx, qa = a - (n.length - c);
  return Math.hypot(Math.max(qx, 0), Math.max(qa, 0)) + Math.min(Math.max(qx, qa), 0) - c;
};
