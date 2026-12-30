/** The same man on his feet: legs and boots in a standing bind pose, sharing hips, waist and torso with the seated figure. Millimetres, torso space. */
import { fbm, perlin, smoothstep } from '../../core/noise.ts';
import { ball, cone, egg, smax, smin, union, type F } from '../arms/sdf.ts';
import { cross, dot, lerp, norm, sub, type RV, type V } from '../arms/vec.ts';
import { BOOT } from './anatomy.ts';
import { boot, collar, shirtBody, waistBase } from './field.ts';
import { HIP_S, KNEE_S, ANKLE_S, SOLE_Y, TOE_OUT_S } from './standAnatomy.ts';

const crest = (x: number) => { const v = Math.sin(x * 0.5); return (1.05 - Math.sqrt(v * v + 0.05)) * 1.15; }, bell = (v: number, w: number) => Math.exp(-((v / w) ** 2)), X: RV = [1, 0, 0], Y: RV = [0, 1, 0];
export const FOOT = (() => { const f: V = [Math.sin(TOE_OUT_S), 0, -Math.cos(TOE_OUT_S)], u: V = [0, 1, 0], c = norm(cross(f, u)), s: V = c[0] < 0 ? [-c[0], -c[1], -c[2]] : c; return { f, u, s, o: [ANKLE_S[0], SOLE_Y, ANKLE_S[2]] as V }; })();
/** The seated boot, carried over into the standing foot frame. */
export const bootS: F = (x, y, z) => { const d = sub([Math.abs(x), y, z], FOOT.o), a = dot(d, FOOT.f), b = dot(d, FOOT.u), c = dot(d, FOOT.s), o = BOOT.o, m = x < 0 ? -1 : 1; return boot(m * (o[0] + BOOT.f[0] * a + BOOT.u[0] * b + BOOT.s[0] * c), o[1] + BOOT.f[1] * a + BOOT.u[1] * b + BOOT.s[1] * c, o[2] + BOOT.f[2] * a + BOOT.u[2] * b + BOOT.s[2] * c); };
export const HEM_Y = -112;
const base: F = (() => {
  const seat = [-1, 1].map((s) => egg([s * 60, 640, 566], X, Y, 88, 92, 76)), front = egg([0, 672, 470], X, Y, 128, 92, 88);
  const leg = (s: number): F => { const m = (p: RV): V => [p[0] * s, p[1], p[2]], h = m(HIP_S), k = m(KNEE_S), a = m(ANKLE_S); return union([cone([h[0] - s * 6, 640, 506], lerp(h, k, 0.6), 93, 77), cone(lerp(h, k, 0.5), [k[0], k[1] + 12, k[2]], 80, 63), ball([k[0], k[1], k[2] - 8], 61), cone(k, lerp(k, a, 0.3), 62, 67), ball([a[0], lerp(k, a, 0.28)[1], a[2] + 12], 66), cone(lerp(k, a, 0.3), [a[0], a[1] - 10, a[2] - 4], 67, 64)], 30); };
  const L = leg(-1), Rr = leg(1), pel = union([...seat, front], 46);
  return (x, y, z) => smin(smin(waistBase(x, y, z), pel(x, y, z), 40), x < 0 ? L(x, y, z) : Rr(x, y, z), 30);
})();
export const denimS: F = (x, y, z) => {
  const b = base(x, y, z); if (Math.abs(b) > 40) return b; const s = x < 0 ? -1 : 1, q = s < 0 ? 5.3 : 0, ax = Math.abs(x), n = fbm(x * 0.009 + 1.3, y * 0.009 + q, z * 0.009, 3), n2 = perlin(x * 0.024, y * 0.024 + q, z * 0.024 + 4);
  const c = y > KNEE_S[1] ? lerp(KNEE_S, HIP_S, Math.min(1, (y - KNEE_S[1]) / (HIP_S[1] - KNEE_S[1]))) : lerp(KNEE_S, ANKLE_S, Math.min(1.1, (KNEE_S[1] - y) / (KNEE_S[1] - ANKLE_S[1]))), rx = ax - c[0], rz = z - c[2], a = Math.atan2(rx, -rz), back = smoothstep(-0.1, 0.9, rz / 60), front = smoothstep(-0.1, 0.9, -rz / 60); let f = 0;
  // whiskers across the hip crease, fanning out of the crotch
  const dx = ax - 14, dy = y - 612, cr = Math.hypot(dx, dy), ca = Math.atan2(dy, dx); f += crest(ca * 8.5 + n * 5 + q) * 10 * smoothstep(10, 50, cr) * Math.exp(-cr / 105) * smoothstep(520, 470, z) + crest(ca * 6 + n * 6 + q) * 8 * smoothstep(20, 60, cr) * Math.exp(-cr / 120) * smoothstep(530, 580, z);
  // thigh: long shallow pulls; knees: bagged in front, crescents behind
  f += crest(y * 0.021 + a * 1.3 * s + n * 8 + q) * 5.5 * smoothstep(KNEE_S[1] + 40, KNEE_S[1] + 130, y) * smoothstep(620, 540, y); f += crest(y * 0.085 + Math.abs(a) * 0.9 + n * 6 + q) * 9 * bell(y - KNEE_S[1] + 6, 62) * (0.25 + 0.75 * back) + 4 * bell(y - KNEE_S[1] + 14, 46) * front;
  // slack cloth stacking on the boots
  const low = smoothstep(120, -70, y); f += crest(y * 0.105 + Math.sin(a + q) * 2.4 + n * 7) * (2.5 + 11 * low) * smoothstep(210, 90, y) * (0.5 + 0.5 * (0.5 + 0.5 * Math.sin(a + 2 + q))) + crest(a * 2 + y * 0.022 + n * 5) * 4.5 * smoothstep(225, 150, y) * smoothstep(-60, 40, y);
  // seams down both sides, fly, front pocket mouths, back pockets and yoke
  if (y < 600) f += 1.4 * bell(Math.abs(a) - 1.62, 0.05); if (z < 480 && y > 600) { f += 1.6 * smoothstep(17, 15, Math.abs(x - 6)) * smoothstep(625, 640, y) - 1 * bell(Math.abs(x - 6) - 17, 1.6); const pk = Math.hypot((ax - 148) / 1, (y - 742) / 1.25) - 62; f += -1.8 * bell(pk, 2.2) + 1.3 * bell(pk - 5, 3.5); }
  if (z > 540 && y > 520) { const pk = Math.max(Math.abs(ax - 76) - 46 + Math.max(0, 640 - y) * 0.12, Math.abs(y - 634) - 52 + Math.abs(ax - 76) * 0.12 * (y < 634 ? 1 : 0)); f += 1.9 * smoothstep(1.2, -1.2, pk) - 1 * bell(pk - 1.4, 1.8) + 1.1 * bell(y - 700 + ax * 0.12, 2.5); }
  f += n * 5 + n2 * 1.5; let d = b - f * 0.9; d = smax(d, y - 748, 5);
  const cut = HEM_Y + 4 * Math.sin(a * 2 + q) + 2 * n - y; d = smax(d, cut, 3); if (y < -20) d = smax(d, Math.min(53 - Math.hypot(rx, rz), cut + 40), 2.5); return d;
};
void norm;
/** The shirt without the hollow the lap pushes into it, tucked evenly into the waistband. */
export const shirtS: F = (x, y, z) => { const b = shirtBody(x, y, z), d = y < 815 ? smax(b, waistBase(x, y, z) - 4 - 220 * smoothstep(735, 830, y) ** 2, 8) : b; return y > 1080 ? smin(d, collar(x, y, z), 4) : d; };
