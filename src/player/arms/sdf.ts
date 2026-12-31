/** Signed-distance model of the gripping left hand and forearm (millimetres, hand space). Used only by bake.ts. */
import { perlin, smoothstep } from '../../core/noise.ts';
import { B, fingers, nailHeight, nailOutline, nails, onWheel, rest, solid, thumb, TWIST_T, type Finger } from './hand.ts';
import { add, cross, dot, len, lerp, mul, norm, perp, sub, type RV, type V } from './vec.ts';

export type F = (x: number, y: number, z: number) => number;
export const smin = (a: number, b: number, k: number) => { const h = k - Math.abs(a - b); return (a < b ? a : b) - (h > 0 ? (h * h) / (4 * k) : 0); };
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

/** Capsule with two radii (exact round cone). */
export function cone(a: RV, b: RV, r1: number, r2: number): F {
  const [ax, ay, az] = a, bx = b[0] - ax, by = b[1] - ay, bz = b[2] - az, l2 = bx * bx + by * by + bz * bz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  return (x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az, yy = px * bx + py * by + pz * bz, zz = yy - l2;
    const cx = px * l2 - bx * yy, cy = py * l2 - by * yy, cz = pz * l2 - bz * yy, x2 = cx * cx + cy * cy + cz * cz, y2 = yy * yy * l2, z2 = zz * zz * l2, k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
  };
}
export const ball = (c: RV, r: number): F => (x, y, z) => Math.sqrt((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) - r;
/** Ellipsoid with orthonormal axes u, v, (u x v). */
export function egg(c: RV, u: RV, v: RV, ru: number, rv: number, rw: number): F {
  const w = cross(u, v);
  return (x, y, z) => {
    const px = x - c[0], py = y - c[1], pz = z - c[2], a = px * u[0] + py * u[1] + pz * u[2], b = px * v[0] + py * v[1] + pz * v[2], d = px * w[0] + py * w[1] + pz * w[2];
    const k0 = Math.sqrt((a / ru) ** 2 + (b / rv) ** 2 + (d / rw) ** 2), k1 = Math.sqrt((a / (ru * ru)) ** 2 + (b / (rv * rv)) ** 2 + (d / (rw * rw)) ** 2);
    return k1 < 1e-9 ? -Math.min(ru, rv, rw) : (k0 * (k0 - 1)) / k1;
  };
}
export const chain = (pts: readonly (readonly [RV, number])[], k: number): F => {
  const c = pts.slice(1).map((p, i) => cone(pts[i]![0], p[0], pts[i]![1], p[1]));
  return (x, y, z) => { let d = c[0]!(x, y, z); for (let i = 1; i < c.length; i++) d = smin(d, c[i]!(x, y, z), k); return d; };
};
export const union = (fs: F[], k: number): F => (x, y, z) => { let d = fs[0]!(x, y, z); for (let i = 1; i < fs.length; i++) d = smin(d, fs[i]!(x, y, z), k); return d; };

// ---- forearm frame ------------------------------------------------------------------------------
export const axis = norm(rest.elbow), foreLen = len(rest.elbow), radial = perp([0, 0, 1], axis), dorsal = ((): V => { const c = cross(axis, radial); return c[1] > 0 ? c : mul(c, -1); })();
/** Point on the forearm: t mm from the wrist, angle 0 = thumb side, 90 deg = back of the wrist, r mm from the bone line. */
export const armPt = (t: number, deg: number, r: number): V => { const a = (deg * Math.PI) / 180; return add(add(mul(axis, t), radial, r * Math.cos(a)), dorsal, r * Math.sin(a)); };
export const armCoord = (p: RV): [number, number, number] => { const t = dot(p, axis), a = dot(p, radial), b = dot(p, dorsal); return [t, Math.atan2(b, a), Math.hypot(a, b)]; };
const angOf = (v: RV) => (Math.atan2(dot(v, dorsal), dot(v, radial)) * 180) / Math.PI;
export const latDeg = angOf(rest.hinge), upDeg = angOf(perp(sub(rest.shoulder, rest.elbow), axis));

export interface HandField {
  f: F; /** field without the rim cut and veins */ base: F; fingerD: F[]; fingerP: F[]; fingerQ: F[]; thumbD: F; palm: F;
  /** 0..1 how much a point belongs to a vein */ vein: F;
}

export function buildField(seed: number, watchT = 0): HandField {
  const X: RV = [1, 0, 0], Y: RV = [0, 1, 0], [I, M, R, L] = fingers as [Finger, Finger, Finger, Finger];
  // ---- palm slab ----
  const base: RV[] = [[13, 3, 17], [13, 5.5, 6], [12, 4.5, -5.5], [12, 1.5, -16]];
  const meta = fingers.map((f, i) => cone(base[i]!, add(f.j[0], [-1.5, 0.2, 0]), 9.4, [9.4, 9.6, 9.1, 8.5][i]!));
  const pads = [cone([24, -9, 9], [80, -8, 14], 10.5, 9), cone([24, -9, -13], [72, -9, -20], 11, 9)];
  const thDir = norm(sub(thumb.j[1], thumb.j[0])), thN = perp([-0.35, -0.75, 0.2], thDir);
  const thenar = egg(add(lerp(thumb.j[0], thumb.j[1], 0.42), thN, 5), thDir, thN, 28, 12, 13.5);
  const hypo = egg([36, -11, -19], X, Y, 30, 13, 13);
  const carpal = egg([2, -1, 0], perp(add(X, axis, -1), Y), Y, 27, 18.5, 28.5);
  const thMeta = cone(thumb.j[0], thumb.j[1], 12.5, onWheel ? 10.4 : 9.3);
  const inter = egg([58, -4, 33], norm(sub(add(thumb.j[1], [22, 6, -8]), [30, -2, 22])), perp(Y, norm(sub(add(thumb.j[1], [22, 6, -8]), [30, -2, 22]))), 25, 8.2, 11);
  const wa = add(lerp(I.j[0], I.j[1], 0.16), [0, -5.5, 3.2]), wb = add(lerp(thumb.j[1], thumb.j[2], 0.12), mul(norm(sub(wa, thumb.j[1])), 4.5)), edge = (t: number, sag: number): V => add(lerp(wa, wb, t), norm(sub([24, -4, 16], lerp(wa, wb, 0.5))), sag * 4 * t * (1 - t));
  /** the fold between thumb and forefinger: a sheet of muscle that hangs from the wrist to a hollow free edge */
  const fan = union([0.08, 0.3, 0.52, 0.74, 0.94].map((t) => cone(lerp([27, 0, 14], [24, -7, 20], t), edge(t, 11), 9.4, 4.9 + 1.1 * Math.abs(t - 0.5))), 7);
  const web1 = chain([[[84, -7, 33], 5], [[67, -8.5, 40], 4.6], [add(thumb.j[1], [4, 2, -5]), 6]], 5);
  const heads = fingers.map((f, i) => ball(add(f.j[0], [0.4, 1.4, 0]), [9.6, 10.1, 9.5, 8.7][i]!));
  const webs = [0, 1, 2].map((i) => { const a = fingers[i]!, b = fingers[i + 1]!, p = lerp(a.j[0], a.j[1], 0.36), q = lerp(b.j[0], b.j[1], 0.36), c = lerp(p, q, 0.5); return cone(add(lerp(a.j[0], b.j[0], 0.5), [0, -5, 0]), add(c, [-1.5, -2.5, 0]), 7, 5.2); });
  // extensor tendons: low ridges fanning from the wrist to each knuckle
  const tendons = fingers.map((f, i) => chain([[[4, 14.4, [4, 2, -1, -6][i]!], 1.6], [add(lerp(base[i]!, f.j[0], 0.45), [0, 8.4, [-2, 0, 0.5, 1.5][i]!]), 1.9], [add(f.j[0], [-7, 8.4, 0]), 2.5], [add(f.j[0], [2, 9.6, 0]), 2.4]], 3));
  const extPoll = chain([[[2, 9, 17], 2.2], [add(thumb.j[0], [6, 11, 6]), 2.3], [add(thumb.j[1], mul(perp(thumb.nail, norm(sub(thumb.j[1], thumb.j[0]))), onWheel ? 9.4 : 7.6)), 2.2], ...(onWheel ? [] : [[add(lerp(thumb.j[1], thumb.j[2], 0.55), mul(perp(thumb.nail, norm(sub(thumb.j[2], thumb.j[1]))), 6.4)), 2] as [V, number]])], 3);
  const slab = union(meta, 11), palmPads = union([...pads, hypo], 12), headU = union(heads, 3.5);
  const valleys = [0, 1, 2].map((i) => chain([[add(lerp(fingers[i]!.j[0], fingers[i + 1]!.j[0], 0.5), [5, 14.6, 0]), 4.6], [add(lerp(fingers[i]!.j[0], fingers[i + 1]!.j[0], 0.5), [-9, 14.4, 0]), 4], [add(lerp(fingers[i]!.j[0], fingers[i + 1]!.j[0], 0.5), [-27, 14.8, 0]), 2.6]], 3));
  const handCore: F = (x, y, z) => {
    let d = smin(slab(x, y, z), palmPads(x, y, z), 10);
    d = smin(d, carpal(x, y, z), 14);
    d = smin(d, headU(x, y, z), 4);
    d = smin(d, smin(thMeta(x, y, z), thenar(x, y, z), 8), 11);
    if (onWheel) { d = smin(d, inter(x, y, z), 8); d = smin(d, web1(x, y, z), 9); } else d = smin(d, fan(x, y, z), 8);
    for (const w of webs) d = smin(d, w(x, y, z), 5);
    if (!onWheel && y > 0) for (const v of valleys) d = smax(d, -v(x, y, z), 4.5);
    for (const t of tendons) d = smin(d, t(x, y, z), 3.4);
    return smin(d, extPoll(x, y, z), 3.4);
  };
  // ---- forearm muscles ----
  const el = foreLen, muscles = [
    chain([[armPt(-4, 0, 3), 14.5], [armPt(34, 0, 1), 16], [armPt(75, 30, 2), 20.5], [armPt(120, 60, 2), 26.5], [armPt(170, 60, 2), 32.5], [armPt(215, 60, 2), 36], [armPt(el + 12, 60, 0), 34]], 16),
    // brachioradialis and radial extensors
    chain([[armPt(-2, 2, 18), 10], [armPt(45, 12, 16), 10], [armPt(75, 22, 16.5), 11.6], [armPt(105, 34, 17), 14.5], [armPt(138, 48, 19), 18], [armPt(172, 62, 21), 21], [armPt(215, 78, 23), 22], [armPt(el + 14, 84, 20), 17]], 18),
    // finger extensors
    chain([[armPt(2, 84, 7), 11.5], [armPt(60, 96, 8.5), 12.5], [armPt(95, 110, 11), 14.5], [armPt(130, 124, 15), 17], [armPt(200, latDeg, 20), 20], [armPt(el + 8, latDeg, 22), 14]], 18),
    // flexor mass
    chain([[armPt(4, 268, 7), 12], [armPt(70, 276, 8), 16], [armPt(100, 286, 11.5), 18.5], [armPt(130, 296, 15), 21], [armPt(165, 304, 18), 24], [armPt(200, latDeg + 172, 20), 26], [armPt(el + 6, latDeg + 180, 20), 19]], 18),
    // ulna and FCU
    chain([[armPt(2, 170, 19), 9], [armPt(50, 184, 16), 10.5], [armPt(85, 192, 16), 13], [armPt(120, 200, 17), 16], [armPt(200, upDeg + 180, 19), 20], [armPt(el + 10, upDeg + 180, 22), 15]], 18),
  ];
  const armU = union(muscles, 20);
  const styloid = ball(armPt(15, 146, 20.5), 7.2), radStyl = ball(armPt(8, 12, 22), 7.5);
  const volarT = [chain([[armPt(-2, 276, 14), 2.4], [armPt(60, 280, 17), 2.4]], 2), chain([[armPt(-2, 292, 14), 2.2], [armPt(70, 292, 18), 2.2]], 2)];
  const arm: F = (x, y, z) => {
    let d = armU(x, y, z);
    if (x > -110) { d = smin(d, styloid(x, y, z), 6); d = smin(d, radStyl(x, y, z), 8); for (const t of volarT) d = smin(d, t(x, y, z), 4); }
    return d;
  };
  const palm: F = (x, y, z) => (x < -70 ? arm(x, y, z) : x > 45 ? handCore(x, y, z) : smin(handCore(x, y, z), arm(x, y, z), 13));

  // ---- fingers ----
  /** proximal part (blends with the hand) and the rest */
  const parts = fingers.map((f, i) => {
    const [a, b, c, t] = f.j, [r0, r1, r2, r3] = f.r, ax = f.axis, d1 = norm(sub(b, a)), d2 = norm(sub(c, b)), d3 = norm(sub(t, c));
    const n1 = cross(d1, ax), n2 = cross(d2, ax), n3 = cross(d3, ax); // dorsal normals
    const L1 = len(sub(b, a)), L2 = len(sub(c, b)), out1 = norm(add(n1, n2)), out2 = norm(add(n2, n3));
    void i;
    const wheel = onWheel, W = (k: number, v: number) => (wheel ? k : v);
    const prox = smin2(wheel ? cone(add(a, n1, -0.6), add(b, n1, 0), r0 * 0.99, r1 * 0.95) : chain([[add(a, n1, -0.4), r0 * 0.98], [add(lerp(a, b, 0.56), n1, 0.3), r1 * 0.95], [add(b, n1, -0.2), r1 * 0.9]], 3), egg(add(lerp(a, b, 0.46), n1, -2.7), d1, n1, L1 * 0.42, r0 * 0.8, r0 * W(0.98, 0.93)), 4);
    const pip = [-1, 1].map((s) => ball(add(add(b, ax, s * r1 * W(0.3, 0.33)), out1, r1 * W(0.06, 0.05)), r1 * W(0.74, 0.68)));
    const pipTop = ball(add(b, out1, r1 * W(0.05, -0.02)), r1 * W(0.9, 0.87));
    const mid = union([wheel ? cone(add(b, n2, 0.2), c, r1 * 0.93, r2 * 0.97) : chain([[add(b, n2, 0.1), r1 * 0.89], [add(lerp(b, c, 0.55), n2, 0.3), r2 * 1.0], [c, r2 * 0.9]], 3), egg(add(lerp(b, c, 0.5), n2, -2), d2, n2, L2 * 0.46, r2 * 0.9, r1 * W(1, 0.9)), ...pip, pipTop], 5);
    const dip = [-1, 1].map((s) => ball(add(add(c, ax, s * r2 * W(0.24, 0.27)), out2, W(0, 0.1)), r2 * W(0.78, 0.7)));
    const dist = union([cone(c, t, r2 * 0.88, r3 * 0.9), egg(add(lerp(c, t, W(0.74, 0.62)), n3, W(-1.1, -1.5)), d3, n3, W(13.2, 12.6), r3 * W(0.93, 0.88), r3 * W(1.1, 1.04)), ...dip], 4.5);
    const proxF: F = (x, y, z) => smin(prox(x, y, z), pipTop(x, y, z), 4), rest2: F = (x, y, z) => smin(mid(x, y, z), dist(x, y, z), 3);
    return { proxF, rest2, all: ((x, y, z) => smin(proxF(x, y, z), rest2(x, y, z), 2.6)) as F, c: lerp(a, c, 0.5), rad: L1 + 26 };
  });
  const th = (() => {
    const [a, b, c, t] = thumb.j, [, r1, r2, r3] = thumb.r, d2 = norm(sub(c, b)), d3 = norm(sub(t, c)), n = thumb.nail, n2 = perp(n, d2), n3 = perp(n, d3), w2 = cross(d2, n2), w3 = cross(d3, n3);
    const mcpB = [-1, 1].map((s) => ball(add(add(b, w2, s * 3.4), n2, onWheel ? 0.6 : -1.3), onWheel ? 8.6 : 7.1));
    const prox = union([cone(b, c, r1 * 0.92, r2 * 0.84), egg(add(lerp(b, c, 0.5), n2, -2.6), d2, n2, 17, 7.8, 10), ...mcpB], 5);
    const ipB = [-1, 1].map((s) => ball(add(add(c, w3, s * (onWheel ? 3.5 : 3.7)), n3, onWheel ? 0.7 : 0.2), onWheel ? 7.4 : 6.6));
    const dist = union([cone(c, t, 8.6, r3 * 0.86), egg(add(lerp(c, t, 0.62), n3, -1.6), d3, n3, 17.5, 7.6, 10.6), egg(add(lerp(c, t, 0.9), n3, -0.5), d3, n3, 11.5, 7, 9.4), ...ipB], 3.6);
    void a; void r3;
    return { prox, dist, all: ((x, y, z) => smin(prox(x, y, z), dist(x, y, z), 4)) as F };
  })();
  const GAP = 0.8;
  const nailF = nails.map((n) => {
    const reach = n.length + 9, c = add(n.o, n.u, -n.length * 0.5);
    return (x: number, y: number, z: number, d: number) => {
      const qx = x - c[0], qy = y - c[1], qz = z - c[2]; if (qx * qx + qy * qy + qz * qz > reach * reach) return d;
      const px = x - n.o[0], py = y - n.o[1], pz = z - n.o[2], a = -(px * n.u[0] + py * n.u[1] + pz * n.u[2]), v = px * n.v[0] + py * n.v[1] + pz * n.v[2], w = px * n.w[0] + py * n.w[1] + pz * n.w[2];
      const o = nailOutline(n, a, w); if (o > 4.5) return d;
      const back = smoothstep(n.length * 0.6, n.length * 1.05, a), inside = smoothstep(0.5, -0.45, o);
      const fold = (0.75 - 0.2 * back) * smoothstep(-0.5, n.length * 0.45, a) * Math.exp(-(((o - 0.9) / 1.35) ** 2));
      const target = v - (nailHeight(n, a, w) - 0.4 * inside + fold * (1 - inside));
      const m = smoothstep(4.2, 0.9, o) * smoothstep(-6.5, -3.2, v) * smoothstep(-1.4, 2.6, a);
      return d + (target * 0.85 - d) * m;
    };
  });
  /** knuckle creases: shallow transverse grooves over a joint */
  const jointGroove = (c: RV, dir: RV, n: RV, offs: readonly number[], depth: number, half: number) => (x: number, y: number, z: number) => {
    const px = x - c[0], py = y - c[1], pz = z - c[2], v = px * n[0] + py * n[1] + pz * n[2]; if (v < 1 || px * px + py * py + pz * pz > 400) return 0;
    const w = cross(dir, n), l = px * w[0] + py * w[1] + pz * w[2], u = px * dir[0] + py * dir[1] + pz * dir[2];
    let g = 0; for (let i = 0; i < offs.length; i++) { const o = offs[i]!, bow = o * (1 - (l / half) ** 2 * 0.5), wob = perlin(l * 0.32, i * 7.7 + seed, 3.1) * 0.5; g += Math.exp(-(((u - bow - wob) / 0.55) ** 2)) * (0.65 + 0.35 * Math.sin(i * 2.4 + 1)); }
    return depth * g * smoothstep(half, half * 0.45, Math.abs(l)) * smoothstep(1, 5, v);
  };
  const thD = norm(sub(thumb.j[3], thumb.j[2])), thP = norm(sub(thumb.j[2], thumb.j[1])), thMid = norm(add(thD, thP));
  const grooves = [
    jointGroove(thumb.j[2], thMid, perp(thumb.nail, thMid), [-5.2, -3.1, -1.2, 0.7, 2.7, 4.9], 0.42, 10),
    jointGroove(thumb.j[1], norm(add(thP, thDir)), perp(thumb.nail, thP), [-3.6, 2.2], 0.1, 10),
    ...fingers.flatMap((f) => { const d1 = norm(sub(f.j[1], f.j[0])), d2 = norm(sub(f.j[2], f.j[1])), d3 = norm(sub(f.j[3], f.j[2])), a = norm(add(d1, d2)), b = norm(add(d2, d3)); return [jointGroove(f.j[1], a, cross(a, f.axis), [-5.5, -2.6, 0, 2.6, 5.4], 0.2, 9), jointGroove(f.j[2], b, cross(b, f.axis), [-2.6, -0.6, 1.5], 0.24, 7)]; }),
  ];

  if (!onWheel) for (const f of fingers) { const d1 = norm(sub(f.j[1], f.j[0])), d2 = norm(sub(f.j[2], f.j[1])), d3 = norm(sub(f.j[3], f.j[2])), a = norm(add(d1, d2)), b = norm(add(d2, d3)); grooves.push(jointGroove(lerp(f.j[0], f.j[1], 0.4), d1, cross(f.axis, d1), [-1.2, 1.6], 0.6, 9), jointGroove(f.j[1], a, cross(f.axis, a), [-1.6, 1.4], 0.75, 9), jointGroove(f.j[2], b, cross(f.axis, b), [0], 0.7, 8)); }
  if (!onWheel) grooves.push(jointGroove(thumb.j[2], thMid, mul(perp(thumb.nail, thMid), -1), [-1.4, 1.3], 0.7, 10));
  const fingerCut = (i: number, d: number, D: number[], thAll: number) => { let o = i === 0 ? thAll : 1e9; for (let j = 0; j < 4; j++) if (j !== i && D[j]! < o) o = D[j]!; return smax(d, (d - o) * 0.5 + GAP, 1.1); };
  const D = [0, 0, 0, 0], P = [0, 0, 0, 0], Q = [0, 0, 0, 0];
  const bareHand: F = (x, y, z) => {
    const pa = palm(x, y, z); if (x < -25) return pa;
    let near = false;
    for (let i = 0; i < 4; i++) { const p = parts[i]!, q = (x - p.c[0]) ** 2 + (y - p.c[1]) ** 2 + (z - p.c[2]) ** 2; if (q > p.rad * p.rad) { P[i] = Q[i] = D[i] = 60; } else { near = true; P[i] = p.proxF(x, y, z); Q[i] = p.rest2(x, y, z); D[i] = smin(P[i]!, Q[i]!, 2.6); } }
    const tp = th.prox(x, y, z), td = th.dist(x, y, z), ta = smin(tp, td, 4);
    let d = smin(pa, tp, 7);
    if (near) for (let i = 0; i < 4; i++) d = Math.min(d, smin(pa, fingerCut(i, P[i]!, D, ta), 6.5));
    // free finger parts: kept a hair apart from palm and thumb
    const other = smin(pa, tp, 7);
    let e = 1e9;
    if (near) for (let i = 0; i < 4; i++) { const c = fingerCut(i, D[i]!, D, ta), awayFromPalm = Q[i]! < P[i]! + 6 ? smax(c, (Q[i]! - other) * 0.5 + GAP, 1.1) : c; e = Math.min(e, Math.min(P[i]!, 1e9) < Q[i]! ? c : awayFromPalm); }
    let idx = 1e9; for (let j = 0; j < 4; j++) if (D[j]! < idx) idx = D[j]!;
    const tCut = smax(ta, (td - idx) * 0.5 + GAP, 1.1);
    return Math.min(d, e, tCut);
  };

  // ---- veins, projected onto the bare surface ----
  const cast = (o: RV, dir: RV): V => { let t = 0; for (let i = 0; i < 90; i++) { const d = bareHand(o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t); if (Math.abs(d) < 0.02) break; t += d * 0.9; } return add(o, dir, t); };
  const dn = (x: number, z: number): V => cast([x, 45, z], [0, -1, 0]), onArm = (t: number, a: number): V => cast(armPt(t, a, 70), mul(sub(armPt(t, a, 1), armPt(t, a, 0)), -1));
  const paths: { p: V[]; w: number; a: number }[] = [
    { p: ([[82, 20], [71, 20], [60, 16], [48, 16], [36, 21], [22, 25], [8, 26]] as const).map(([x, z]) => dn(x, z)), w: 1.7, a: 0.85 },
    { p: ([[80, -1], [70, 0], [59, 5], [52, 12], [48, 16]] as const).map(([x, z]) => dn(x, z)), w: 1.5, a: 0.75 },
    { p: ([[70, 0], [60, -5], [50, -9], [41, -11]] as const).map(([x, z]) => dn(x, z)), w: 1.3, a: 0.6 },
    { p: ([[73, -21], [62, -18], [51, -13], [41, -11], [28, -14], [14, -18], [2, -20]] as const).map(([x, z]) => dn(x, z)), w: 1.6, a: 0.85 },
    { p: [dn(8, 26), onArm(14, 38), onArm(34, 44), onArm(58, 50), onArm(84, 47), onArm(112, 56), onArm(140, 62), onArm(172, 60), onArm(210, 66)], w: 2.0, a: 0.8 },
    { p: [dn(2, -20), onArm(16, 124), onArm(36, 118), onArm(60, 108), onArm(82, 96), onArm(104, 88), onArm(126, 92), onArm(152, 100), onArm(186, 104)], w: 1.8, a: 0.62 },
    { p: [onArm(84, 47), onArm(96, 62), onArm(108, 78), onArm(126, 92)], w: 1.5, a: 0.5 },
  ];
  const segs: { a: V; b: V; w: number; k: number; t0: number; t1: number }[] = [];
  for (const q of paths) for (let i = 0; i + 1 < q.p.length; i++) segs.push({ a: q.p[i]!, b: q.p[i + 1]!, w: q.w, k: q.a, t0: i / (q.p.length - 1), t1: (i + 1) / (q.p.length - 1) });
  const vein: F = (x, y, z) => {
    const n1 = perlin(x * 0.07, y * 0.07, z * 0.07 + seed) * 2.6, n2 = perlin(x * 0.07 + 9, y * 0.07, z * 0.07 + seed) * 2.6;
    let m = 0;
    for (const s of segs) {
      const px = x + n1 - s.a[0], py = y - s.a[1], pz = z + n2 - s.a[2]; if (px * px + py * py + pz * pz > 2500) continue;
      const bx = s.b[0] - s.a[0], by = s.b[1] - s.a[1], bz = s.b[2] - s.a[2], h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
      const q = (px - bx * h) ** 2 + ((py - by * h) * 0.6) ** 2 + (pz - bz * h) ** 2, v = s.k * Math.exp(-q / (s.w * s.w)); if (v > m) m = v;
    }
    return m;
  };
  const f: F = (x, y, z) => {
    let d = bareHand(x, y, z);
    if (d > 9 || d < -9) return d;
    for (let i = 0; i < nailF.length; i++) d = nailF[i]!(x, y, z, d);
    if (x > 20) for (const g of grooves) d += g(x, y, z);
    // subcutaneous unevenness, so nothing is mathematically smooth
    d -= perlin(x * 0.034 + seed * 3.7, y * 0.034, z * 0.034) * 0.22 + perlin(x * 0.11, y * 0.11 + seed, z * 0.11) * 0.16;
    d -= vein(x, y, z) * 0.78;
    if (watchT > 0 && x < 10) { const q = Math.abs(x * axis[0] + y * axis[1] + z * axis[2] - watchT); d += 0.4 * smoothstep(10.5, 7, q) - 0.12 * Math.exp(-(((q - 11.5) / 2.4) ** 2)); }
    if (onWheel) return x > 40 ? smax(d, -solid([x, y, z]), 1.4) : d;
    // flesh gives way: flat where it presses, swollen in a rim round the pressed spot
    if (x < -30 || d > 6) return d; const o = solid([x, y, z]); if (o > 9) return d; const press = smoothstep(3.2, 0.2, bareHand(x, y, z) + Math.max(0, o) * 0.6); return smax(d - 0.55 * press * Math.exp(-(((o - 1.5) / 1.5) ** 2)), 0.12 - o, 0.9);
  };
  return { f, base: bareHand, fingerD: parts.map((p) => p.all), fingerP: parts.map((p) => p.proxF), fingerQ: parts.map((p) => p.rest2), thumbD: th.all, palm, vein };
}
const smin2 = (a: F, b: F, k: number): F => (x, y, z) => smin(a(x, y, z), b(x, y, z), k);

// ---- skinning --------------------------------------------------------------------------------------
/** Weights over hand.ts BONES for a bind-pose point. */
export function skinWeights(h: HandField, p: RV, out: Float32Array) {
  out.fill(0);
  const [x, y, z] = p, t = dot(p, axis);
  // wrist and forearm twist
  const bis = norm(sub([1, 0, 0], axis)), w = onWheel ? smoothstep(-20, 20, dot(p, bis)) : smoothstep(-40, 26, dot(p, bis));
  if (w < 1) {
    const [tc, tb, ta] = TWIST_T, r = 1 - w;
    if (t <= tc) out[B.foreC]! += r; else if (t <= tb) { const k = (t - tc) / (tb - tc); out[B.foreC]! += r * (1 - k); out[B.foreB]! += r * k; } else { const k = Math.min(1, (t - tb) / (ta - tb)); out[B.foreB]! += r * (1 - k); out[B.foreA]! += r * k; }
  }
  if (w <= 0) return;
  let hand = w;
  if (x > 0) {
    const pa = h.palm(x, y, z), D = h.fingerD.map((f) => f(x, y, z)), ta = h.thumbD(x, y, z);
    // thumb
    const [c, m, ip, tip] = thumb.j, d0 = norm(sub(m, c)), d1 = norm(sub(ip, m)), d2 = norm(sub(tip, ip));
    const minF = Math.min(...D), side = smoothstep(4, -5, distSeg(p, c, m) - 13) , q0 = smoothstep(0, 34, dot(sub(p, c), d0)), isTh = smoothstep(2.5, -2.5, ta - Math.min(minF, pa + 1));
    let wt = Math.max(side * q0, isTh); if (minF < ta - 1.5) wt *= smoothstep(-6, -1.5, minF - ta);
    if (wt > 0) {
      const k1 = smoothstep(-7, 7, dot(sub(p, m), norm(add(d0, d1)))) * Math.max(isTh, smoothstep(6, -2, ta - pa)), k2 = smoothstep(-5, 5, dot(sub(p, ip), norm(add(d1, d2))));
      out[B.thumb]! += hand * wt * (1 - k1); out[B.thumb + 1]! += hand * wt * k1 * (1 - k2); out[B.thumb + 2]! += hand * wt * k1 * k2; hand *= 1 - wt;
    }
    // fingers: soft partition near the webs, hard further out
    const e = D.map((d) => Math.exp(-(d - minF) / 1.6)), s = e.reduce((a, b) => a + b, 0);
    let left = hand;
    for (let i = 0; i < 4; i++) {
      const f = fingers[i]!, [a, b2, c2, tt] = f.j, u0 = norm(sub(b2, a)), u1 = norm(sub(c2, b2)), u2 = norm(sub(tt, c2)), own = e[i]! / s; if (own < 0.01) continue;
      const past = h.fingerP[i]!(x, y, z) - h.fingerQ[i]!(x, y, z); // a curled tip lies behind the knuckle plane but still belongs to its finger
      const g = Math.max(smoothstep(-8, 9, dot(sub(p, a), norm(add([1, 0, 0], u0)))), smoothstep(1, 7, past)) * smoothstep(5, -1.5, D[i]! - pa), wf = hand * own * g; if (wf <= 0) continue;
      const beyond = D[i]! < pa ? 1 : 0, k1 = Math.max(smoothstep(-5.5, 5.5, dot(sub(p, b2), norm(add(u0, u1)))), smoothstep(3, 9, past)) * beyond, k2 = smoothstep(-4, 4, dot(sub(p, c2), norm(add(u1, u2))));
      out[B.finger + i * 3]! += wf * (1 - k1); out[B.finger + i * 3 + 1]! += wf * k1 * (1 - k2); out[B.finger + i * 3 + 2]! += wf * k1 * k2; left -= wf;
    }
    hand = left;
  }
  out[B.hand]! += Math.max(0, hand);
}
export const distSeg = (p: RV, a: RV, b: RV) => { const ab = sub(b, a), t = Math.min(1, Math.max(0, dot(sub(p, a), ab) / dot(ab, ab))); return len(sub(p, add(a, ab, t))); };
