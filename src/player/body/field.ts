/** Signed-distance models of the driver's clothes, boots and head (millimetres, chassis space). Bake-time only. */
import { fbm, perlin, smoothstep } from '../../core/noise.ts';
import { ball, chain, cone, egg, smax, smin, union, type F } from '../arms/sdf.ts';
import { add, cross, dot, lerp, norm, sub, type RV, type V } from '../arms/vec.ts';
import { ANKLE, BOOT, bootPt, HIP, KNEE, SHOULDER } from './anatomy.ts';

/** Fold cross-section: narrow rounded crest, wide valley. */
const crest = (x: number) => { const v = Math.sin(x * 0.5); return (1.05 - Math.sqrt(v * v + 0.05)) * 1.15; };
const X: RV = [1, 0, 0], Y: RV = [0, 1, 0];
const S = SHOULDER, bell = (v: number, w: number) => Math.exp(-((v / w) ** 2));
export const BELT_Y = 738;

// ---- shirt -------------------------------------------------------------------------------------------
const torso = (() => {
  const pair = (f: (s: number) => F): F => { const a = f(-1), b = f(1); return (x, y, z) => (x < 0 ? a(x, y, z) : b(x, y, z)); };
  const core = union([
    egg([0, 962, 486], X, Y, 163, 178, 116), egg([0, 1045, 492], X, Y, 158, 88, 98), egg([0, 806, 470], X, Y, 163, 116, 141), egg([0, 722, 503], X, Y, 166, 78, 139),
  ], 62);
  const yoke = cone([-150, 1080, 474], [150, 1080, 474], 60, 60), trap = pair((s) => cone([s * 34, 1152, 512], [s * 166, 1096, 474], 44, 53)), cap = pair((s) => ball([s * (S[0]! - 7), S[1]! - 14, S[2]! + 1], 60)), inner = pair((s) => cone([s * (S[0]! - 8), S[1]! - 6, S[2]!], [s * (S[0]! - 62), S[1]! + 18, S[2]! + 18], 59, 53));
  const deltoid = pair((s) => cone([s * (S[0]! - 4), S[1]! - 8, S[2]!], [s * (S[0]! + 4), S[1]! - 54, S[2]! - 40], 56, 52));
  const scap = pair((s) => egg([s * 84, 1008, 566], X, Y, 58, 84, 38)), pec = pair((s) => egg([s * 78, 1000, 396], X, Y, 72, 58, 34)), lat = pair((s) => cone([s * 128, 1020, 492], [s * 122, 860, 494], 52, 44));
  const nape = union([cone([-34, 1098, 540], [34, 1098, 540], 52, 52), cone([0, 1100, 536], [0, 1166, 524], 66, 66)], 24);
  return { core: ((x, y, z) => { let d = smin(core(x, y, z), yoke(x, y, z), 46); d = smin(d, nape(x, y, z), 30); d = smin(d, trap(x, y, z), 30); d = smin(d, scap(x, y, z), 34); d = smin(d, pec(x, y, z), 36); return smin(d, lat(x, y, z), 40); }) as F, arm: ((x, y, z) => smin(smin(cap(x, y, z), inner(x, y, z), 14), deltoid(x, y, z), 20)) as F };
})();
export const shirtBase: F = (x, y, z) => smin(torso.core(x, y, z), torso.arm(x, y, z), 46);
/** Stand and turned-down fall of an open, soft collar. */
export const collar: F = (x, y, z) => {
  const cz = 508 - (y - 1150) * 0.12, a = Math.atan2(x, -(z - cz)), aa = Math.abs(a), r = Math.hypot(x / 0.97, (z - cz) / 1.03), n = perlin(Math.sin(a) * 2 + 3, Math.cos(a) * 2, y * 0.02) * 3;
  const open = smoothstep(0.95, 0.12, aa), top = 1199 + 5 * Math.cos(a * 0.5) * -1 - 44 * open + n * 0.6, R = 70 + 6 * smoothstep(1.2, 2.6, aa) + 5 * open + n * 0.5, h = top - y; // h: distance below the fold
  const seg = (ax: number, ay: number, bx: number, by: number, t: number) => { const px = r - ax, py = h - ay, qx = bx - ax, qy = by - ay, k = Math.min(1, Math.max(0, (px * qx + py * qy) / (qx * qx + qy * qy))); return Math.hypot(px - qx * k, py - qy * k) - t; };
  const drop = 36 + 26 * bell(aa - 0.42, 0.24) + n, stand = seg(R - 2, 2, R + 3, 50, 3.0), fall = seg(R + 1, 0, R + 13 + drop * 0.24, drop, 3.1), edge = (0.13 - aa) * r; // open at the throat
  return smax(Math.min(stand, fall), edge, 2) * 0.8;
};
const pockets = (x: number, y: number) => { const dx = Math.abs(x) - 78, dy = y - 1000, a = Math.max(Math.abs(dx) - 46, Math.abs(dy) - 54 + Math.max(0, -dy - 40) * 0 + (dy < -40 ? Math.abs(dx) * 0.22 : 0)); return a; };
/** Shirt without its collar: the braces run underneath the fall. */
export const shirtBody: F = (x, y, z) => {
  const b = shirtBase(x, y, z); if (Math.abs(b) > 40) return b;
  const a = Math.atan2(x, -(z - 488)), side = Math.abs(Math.sin(a)), front = Math.max(0, Math.cos(a)), back = Math.max(0, -Math.cos(a)), sx = 2 * smoothstep(-42, 42, x) - 1, q = 3.7 * smoothstep(42, -42, x); // left and right differ, but the cloth is one piece
  const n = fbm(x * 0.0085 + 3.1, y * 0.0085, z * 0.0085 + q, 3), n2 = perlin(x * 0.021 + 8, y * 0.021 + q, z * 0.021);
  let f = 0;
  // blouse over the belt: gathers running down into the waistband
  f += (9 + 6 * n) * bell(y - 772, 26) + crest(a * 13 + n * 7 + n2 * 2) * 8 * bell(y - 757, 36) * (0.55 + 0.45 * Math.sin(a * 2 + 1.3) ** 2);
  // slumped seat: horizontal rolls at the flanks and under the ribs
  f += crest(y * 0.115 + Math.cos(a * 2) * 1.6 + n * 4.5 + q) * 8.5 * bell(y - 842, 52) * (0.18 + 0.82 * side ** 1.4) + crest(y * 0.09 + n * 8 + 2) * 5 * bell(y - 880, 46) * front * smoothstep(20, 70, Math.abs(x));
  // tension folds fanning out of the armpits, front and back
  const px = Math.abs(x) - 146, py = y - 1015, pr = Math.hypot(px, py), pa = Math.atan2(py, -px), arm = smoothstep(10, 45, pr) * Math.exp(-pr / 88);
  f += crest(pa * (6.5 - 0.6 * sx) + n * 6 + q) * 15 * arm * (0.75 * front + back) * smoothstep(1090, 1040, y);
  // long drape down the back between the braces, pulled forward by the arms
  f += crest(x * 0.058 + (y - 900) * 0.009 * sx + n * 4) * 8 * back ** 1.5 * smoothstep(1060, 980, y) * smoothstep(770, 850, y) + crest(y * 0.052 + Math.abs(x) * 0.03 + n * 3.5) * 4.5 * back * bell(y - 1040, 40) * smoothstep(120, 60, Math.abs(x));
  // where the sleeve is set in: gathered on top, a stepped seam
  const sr = Math.hypot(Math.abs(x) - S[0]!, y - S[1]!, z - S[2]!); f += crest(Math.atan2(y - S[1]!, z - S[2]!) * 6 + n * 5) * 3.5 * bell(sr - 66, 16) * smoothstep(150, 185, Math.abs(x));
  const seam = Math.abs(x) - 158 - 10 * smoothstep(1060, 960, y); f += -1.8 * bell(seam, 2.6) + 1.2 * bell(seam + 5, 4);
  f += n * 5 + n2 * 0.6;
  if (front > 0.2) {
    const p = Math.abs(x - 2 + n2 * 2); f += 1.8 * smoothstep(18, 16, p) - 1.0 * bell(p - 18, 1.8) - 2.2 * bell(y - (793 + 88 * Math.round((y - 793) / 88)) - 44, 22) * bell(p, 26) * 0.4; // placket, pulled between the buttons
    const k = pockets(x, y); f += 1.8 * smoothstep(1.2, -1.2, k) - 0.9 * bell(k - 1.5, 1.8) + (y > 1030 && k < 0 ? 1.4 * smoothstep(1032, 1034, y + Math.abs(Math.abs(x) - 78) * 0.28) : 0) + (k < -6 ? 3.5 * bell(y - 1002, 40) * bell(Math.abs(x) - 78, 40) : 0);
  }
  const yokeLine = 1072 - 10 * Math.cos(x * 0.018); f += smoothstep(0.1, 0.5, back) * (1.3 * smoothstep(-4, 4, y - yokeLine) - 0.7 * bell(y - yokeLine, 5));
  let d = b - f * 0.94;
  d = smax(d, y - 1176 - (z - 500) * 0.12, 5); return d;
};
export const shirt: F = (x, y, z) => { let d = shirtBody(x, y, z); if (y < 850 && d < 40) d += 14 * smoothstep(40, 12, Math.abs(denim(x, y, z))) * smoothstep(400, 340, z); /* tucked in where the lap folds up against it */ return y > 1080 ? smin(d, collar(x, y, z), 4) : d; };

// ---- jeans --------------------------------------------------------------------------------------------
const mir = (p: RV, s: number): V => [p[0] * s, p[1], p[2]];
export const HEM = 0.93; // fraction of the shin covered
const HEM_P = lerp(KNEE, ANKLE, HEM);
/** Pelvis without the legs: what the belt is wrapped around. */
export let waistBase: F = () => 1e3;
const denimBase: F = (() => {
  const pelvis = egg([0, 688, 516], X, Y, 171, 96, 146), belly = egg([0, 738, 480], X, Y, 158, 62, 140), waist = cone([-70, 732, 503], [70, 732, 503], 92, 92);
  const leg = (s: number): F => { const h = mir(HIP, s), k = mir(KNEE, s), e = mir(lerp(KNEE, ANKLE, HEM + 0.12), s), dir = norm(sub(k, h)); return union([cone(add(h, [s * 4, -2, 12]), lerp(h, k, 0.55), 95, 84), cone(lerp(h, k, 0.5), add(k, dir, -4), 85, 66), ball(add(k, [0, 5, -6]), 63), cone(k, lerp(k, e, 0.35), 64, 66), cone(lerp(k, e, 0.3), e, 66, 63)], 26); };
  const L = leg(-1), R = leg(1); waistBase = union([pelvis, belly, waist], 40); const pel = union([pelvis, belly, waist], 40);
  return (x, y, z) => smin(pel(x, y, z), x < 0 ? L(x, y, z) : R(x, y, z), 38);
})();
export const denim: F = (x, y, z) => {
  const b = denimBase(x, y, z); if (Math.abs(b) > 40) return b;
  const s = x < 0 ? -1 : 1, q = s < 0 ? 5.3 : 0, p: V = [Math.abs(x), y, z], n = fbm(x * 0.009 + 1.3, y * 0.009 + q, z * 0.009, 3), n2 = perlin(x * 0.024, y * 0.024 + q, z * 0.024 + 4);
  const th = sub(KNEE, HIP), tl = dot(sub(p, HIP), th) / dot(th, th), c = lerp(HIP, KNEE, Math.min(1.1, Math.max(0, tl))), rel = norm(sub(p, c)), top = rel[1], out = rel[0], sh = sub(ANKLE, KNEE), t2 = dot(sub(p, KNEE), sh) / dot(sh, sh), c2 = lerp(KNEE, ANKLE, Math.min(1.1, Math.max(0, t2))), r2 = sub(p, c2), a2 = Math.atan2(r2[0], -r2[2]), behind = smoothstep(-0.2, 0.9, r2[2] / 60), onThigh = smoothstep(0.02, 0.2, tl) * smoothstep(1.0, 0.85, tl) * (t2 > 0.12 ? 0 : 1);
  let f = 0;
  // lap: folds fan out from the crotch and stack in the hip crease
  const dx = Math.abs(x) - 18, dz = 418 - z, cr = Math.hypot(dx, dz), ca = Math.atan2(dx, dz); f += crest(ca * 6.2 + n * 3 + q) * 13 * smoothstep(12, 60, cr) * Math.exp(-cr / 135) * smoothstep(0.0, 0.6, top) * smoothstep(735, 700, y - Math.max(0, tl) * 90);
  f += crest(tl * 34 + n * 3.5 + out * 1.5) * 9 * bell(tl - 0.1, 0.13) * smoothstep(-0.2, 0.5, top);
  // thigh: one or two long diagonal pulls towards the knee, flattened underside
  f += crest(tl * 9 + out * 2.6 * s + n * 3 + q) * 7 * onThigh * (0.4 + 0.6 * Math.max(0, out));
  // knee pocket: tight crescents behind, worn bag in front
  f += crest((tl - t2) * 24 + n * 5) * 10 * behind * bell(t2 - 0.06, 0.13) + 3 * bell(t2, 0.12) * (1 - behind);
  // shin: slack cloth stacking on the boot
  if (t2 > 0.1) f += crest(t2 * 42 + Math.sin(a2 + q) * 2.2 + n * 3.5) * (3 + 9 * smoothstep(0.55, 0.95, t2)) * smoothstep(0.15, 0.5, t2) * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(a2 * 1 + 2 + q))) + crest(a2 * 2 + t2 * 9 + n * 5) * 5 * smoothstep(0.12, 0.4, t2) * smoothstep(0.95, 0.6, t2);
  // seams: outseam and inseam
  const sm = Math.atan2(top, out); if (tl > 0.1 && tl < 0.95 && t2 < 0.05) f += 1.3 * bell(sm + 0.25, 0.07);
  f += n * 4 + n2 * 0.5;
  let d = b - f * 0.9;
  if (z > 262) d = smax(d, 603 + 6 * bell(Math.abs(x) - 0, 40) - y, 16); // sits on the vinyl
  d = smax(d, y - 748 - Math.max(0, 500 - z) * 0.9 * smoothstep(60, 120, Math.abs(x)) - Math.max(0, 362 - z) * 1.3, 5);
  // hem: cut square to the shin and hollow
  if (t2 > 0.5) { const cut = (t2 - HEM) * 405 + 3 * Math.sin(a2 * 2 + q) + 2 * n; d = smax(d, cut, 3); d = smax(d, Math.min(53.5 - Math.hypot(...r2), cut + 34), 2.5); }
  return d;
};
void HEM_P;

// ---- boots (right boot in its own frame, mirrored) ------------------------------------------------------
export const boot: F = (() => {
  const P = bootPt, u = BOOT.u, fw = BOOT.f;
  const upper = union([cone(P(-40, 48, -2), P(10, 50, 0), 35, 37), cone(P(20, 50, 0), P(98, 40, -4), 38, 36), cone(P(96, 41, -6), P(158, 36, -10), 40, 35), egg(P(132, 34, -7), fw, u, 60, 31, 45), cone(P(-22, 88, 0), P(-30, 178, 6), 39, 47), cone(P(4, 74, 0), P(-6, 170, 5), 38, 42), ball(P(-44, 40, 0), 33)], 20);
  const tongue = cone(P(58, 82, 0), P(26, 176, 5), 15, 18), laces = [0, 1, 2, 3, 4, 5].map((i) => { const t = i / 5, f = 78 - 42 * t, h = 80 + 78 * t, w = 15 + 4 * t; return [cone(P(f - 4, h - 6, -w), P(f + 6, h + 4, 2), 2, 2.3), cone(P(f + 6, h + 4, 2), P(f - 4, h + 9, w), 2.3, 2)]; }).flat();
  const facing = [-1, 1].map((s) => chain([[P(86, 70, s * 17), 4], [P(60, 98, s * 22), 4], [P(38, 150, s * 26), 4], [P(34, 176, s * 28), 4]], 3)), cuff = P(-14, 176, 5);
  // sole outline as distance to a bent axis in the sole plane
  const sole = (f: number, s: number) => { const t = Math.min(1, Math.max(0, (f + 48) / 210)), hw = 32 + 14 * smoothstep(0.45, 0.8, t) - 5 * bell(t - 0.4, 0.16), cs = -3 - 9 * smoothstep(0.4, 1, t), dx = f < -42 ? f + 42 : f > 140 ? f - 140 : 0; return Math.hypot(dx, s - cs) - hw * (f > 140 ? 1 : 1); };
  return (x, y, z) => {
    const m = x < 0 ? -1 : 1, X1 = Math.abs(x), d0 = [X1 - BOOT.o[0], y - BOOT.o[1], z - BOOT.o[2]] as V, f = dot(d0, BOOT.f), h = dot(d0, BOOT.u), s = dot(d0, BOOT.s); if (Math.hypot(f - 40, h - 80, s) > 220) return 60;
    let d = upper(X1, y, z); const n = fbm(X1 * 0.02 + m * 3, y * 0.02, z * 0.02, 3);
    // cracked creases where the toes bend and slack leather at the ankle
    d -= crest(f * 0.42 + Math.abs(s) * 0.06 + n * 5) * 2.6 * bell(f - 84, 17) * smoothstep(28, 48, h); d -= crest(h * 0.2 + n * 6 + f * 0.05) * 4 * bell(h - 98, 22) * smoothstep(40, 10, f); d -= n * 2.2;
    d += 1.4 * smoothstep(-1.5, 1.5, f - 118 - Math.abs(s) * 0.25) - 1.0 * bell(f - 117 - Math.abs(s) * 0.25, 2) - 1.2; // toe cap seam
    d = smin(d, tongue(X1, y, z), 7); for (const q of facing) d = smin(d, q(X1, y, z), 2.5); for (const q of laces) d = Math.min(d, q(X1, y, z));
    d = smax(d, dot(sub([X1, y, z], cuff), BOOT.u) - 6 - s * 0.06, 4);
    const o = sole(f, s), heel = smoothstep(4, -1, f - 14), arch = 6 * (1 - heel) * smoothstep(120, 40, f), bottom = Math.max(heel ? 0 : 10 - 0 * f, 0) * (1 - heel) - 0 + arch * 0.4 + (f > 120 ? (f - 120) ** 2 * 0.0035 : 0);
    const slab = smax(smax(o + 1 - 1.4 * smoothstep(18, 24, h), h - 24, 1.6), bottom - h, 1.6), lug = h < 8 ? 0 : 0; void lug;
    d = smax(d, 21 - h, 2); return smin(Math.min(d, slab), slab, 1.2);
  };
})();

// ---- head ------------------------------------------------------------------------------------------------
export const EYE: V = [32, 1329, 411];
export const headBase: F = (() => {
  const pair = (f: (s: number) => F): F => { const a = f(-1), b = f(1); return (x, y, z) => (x < 0 ? a(x, y, z) : b(x, y, z)); };
  const skull = egg([0, 1372, 496], X, Y, 75, 87, 97), face = egg([0, 1302, 460], X, Y, 64, 82, 65), jaw = pair((s) => chain([[[s * 58, 1292, 486], 17], [[s * 49, 1254, 466], 17], [[s * 14, 1229, 418], 17]], 14)), chin = egg([0, 1233, 412], X, Y, 25, 17, 18);
  const occiput = egg([0, 1346, 513], X, Y, 75, 60, 88), cheek = pair((s) => chain([[[s * 42, 1307, 420], 15], [[s * 57, 1311, 440], 13], [[s * 67, 1318, 474], 11]], 10)), brow = pair((s) => chain([[[s * 10, 1345, 403], 9], [[s * 34, 1351, 407], 9.5], [[s * 56, 1341, 430], 9]], 8)), socket = pair((s) => ball([s * 33, 1327, 398], 13.5));
  const nose = union([cone([0, 1340, 402], [0, 1298, 381], 7.5, 10), ball([0, 1293, 379], 11), egg([-11, 1290, 389], X, Y, 7.5, 7, 10), egg([11, 1290, 389], X, Y, 7.5, 7, 10)], 6), nostril = pair((s) => ball([s * 7, 1282, 382], 3.6));
  const muzzle = egg([0, 1262, 411], X, Y, 29, 25, 22), lipU = cone([-20, 1266, 397], [20, 1266, 397], 4.5, 4.5), lipL = cone([-17, 1256, 398], [17, 1256, 398], 5.5, 5.5);
  const lid = pair((s) => { const e: V = [s * EYE[0], EYE[1], EYE[2]], b = ball(e, 14.6), sl = norm([0, 1, -0.25]); void sl; return b; }), slit = pair((s) => { const e: V = [s * EYE[0], EYE[1], EYE[2]], b = ball(e, 21); return (x, y, z) => { const q = Math.abs(x) - EYE[0], v = y - e[1] + 1.6 + q * 0.1, w = 1 - (q / 13) ** 2; return Math.max(b(x, y, z), (v > 0 ? v / 2.9 : -v / 2.7) * 2.6 - 2.6 * w, z - e[2]); }; }), bag = pair((s) => cone([s * 22, 1315, 404], [s * 44, 1316, 411], 4, 4));
  const neck = union([cone([0, 1105, 526], [0, 1262, 496], 61, 49), cone([-23, 1130, 552], [-22, 1290, 528], 32, 27), cone([23, 1130, 552], [22, 1290, 528], 32, 27)], 24), scm = pair((s) => cone([s * 62, 1284, 512], [s * 14, 1140, 452], 13, 11)), throat = cone([0, 1236, 440], [0, 1140, 466], 20, 22);
  const ear = pair((s) => { const c: V = [s * 80.5, 1318, 507], u = norm([s * 0.16, 0.96, 0.24]), w = norm(cross(u, [s * 0.95, 0, -0.27])), v = cross(w, u); const rim = egg(c, u, v, 32, 7, 18.5), bowl = egg(add(add(c, v, s * (v[0] * s > 0 ? 6 : -6)), u, -2), u, v, 23, 6.5, 12), tr = ball(add(c, w, w[2] < 0 ? 12 : -12), 5), lobe = ball(add(c, u, -29), 7); return (x, y, z) => smin(smin(smax(rim(x, y, z), -bowl(x, y, z), 3), tr(x, y, z), 4), lobe(x, y, z), 6); });
  return (x, y, z) => {
    let d = smin(smin(skull(x, y, z), occiput(x, y, z), 20), face(x, y, z), 26); d = smin(d, jaw(x, y, z), 20); d = smin(d, chin(x, y, z), 12); d = smin(d, cheek(x, y, z), 14); d = smin(d, brow(x, y, z), 9); d = smax(d, -socket(x, y, z), 9);
    d = smin(d, muzzle(x, y, z), 12); d = smin(d, nose(x, y, z), 7); d = smin(d, lid(x, y, z), 3); d = smin(d, bag(x, y, z), 5); d = smax(d, -slit(x, y, z), 0.8); d = smin(d, Math.min(lipU(x, y, z), lipL(x, y, z)), 4); d = smax(d, -nostril(x, y, z), 2);
    d = smin(d, smin(neck(x, y, z), throat(x, y, z), 18), 22); d = smin(d, scm(x, y, z), 9); return smin(d, ear(x, y, z), 4);
  };
})();
/** 0..1 beard cover; short, full, grey. */
export const beardAt = (p: RV, soft = 0): number => {
  const [x, y, z] = p, ax = Math.abs(x), line = 1287 - 22 * smoothstep(8, 34, ax) + 48 * smoothstep(436, 482, z) + perlin(x * 0.12, y * 0.12, z * 0.12) * 5, low = 1204 + 10 * smoothstep(20, 60, ax), back = smoothstep(500 + soft * 0.3, 482 - soft * 0.4, z), lip = y > 1251 && y < 1268 && ax < 23 && z < 412 ? 1 - smoothstep(1.5, -2, Math.abs(y - 1260) - 3 * Math.sqrt(Math.max(0, 1 - (ax / 19) ** 2))) : 1;
  return smoothstep(line + 4 + soft * 0.3, line - 6 - soft, y) * smoothstep(low - 24 - soft * 0.6, low + 16, y) * back * lip * smoothstep(1286, 1278, y - 0.35 * ax) ;
};
/** Hair showing under the hat: temples, behind the ears, cropped to the nape. */
export const scalpAt = (p: RV): number => { const ax = Math.abs(p[0]), y = p[1], z = p[2]; return smoothstep(1258, 1284, y + (z < 520 ? (520 - z) * -0.9 : 0) + 5 * perlin(p[0] * 0.07, 3, z * 0.07)) * smoothstep(456, 470, z) * (ax > 62 ? 1 - smoothstep(1.15, 0.85, Math.hypot((z - 503) / 27, (y - 1322) / 36)) : 1); };
export const head: F = (x, y, z) => {
  let d = headBase(x, y, z); if (Math.abs(d) > 25) return d;
  const ax = Math.abs(x), n = perlin(x * 0.09, y * 0.09, z * 0.09);
  // weather: crow's feet, forehead lines, folds from nose to mouth, creased nape
  if (z < 440 && y > 1360) d += 0.8 * bell(((y + n * 3) % 9) - 4.5, 1.3) * smoothstep(1358, 1366, y);
  if (z < 450) { const lx = ax - 52, a = Math.atan2(y - 1328, lx); if (lx > -4 && lx < 22) d += 0.6 * bell(((a * 6 + n) % 1.6) - 0.8, 0.3) * smoothstep(-2, 4, lx) * smoothstep(22, 10, lx); const nl = ax - 15 - (1292 - y) * 0.42; if (y < 1294 && y > 1250) d += 1.5 * bell(nl, 2.6); }
  if (z > 520) d += 0.9 * bell(((y + n * 6 + ax * 0.06) % 21) - 10, 1.8) * smoothstep(1160, 1180, y) * smoothstep(1262, 1240, y) + 0.7 * bell(((y * 0.8 + ax * 0.7 + n * 5) % 15) - 7, 1.2) * smoothstep(1250, 1230, y);
  d -= n * 0.35 + perlin(x * 0.03, y * 0.03, z * 0.03) * 1.0 + beardAt([x, y, z], 14) * (4.4 + 1.8 * perlin(x * 0.16, y * 0.07, z * 0.16)) + scalpAt([x, y, z]) * (2.6 + 0.7 * perlin(x * 0.2, y * 0.06, z * 0.2));
  return d;
};
void SHOULDER; void sub;
