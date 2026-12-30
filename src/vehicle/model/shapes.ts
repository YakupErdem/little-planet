/** Shared body surfaces: every part that has to follow the hood, cowl or dash samples these functions. */
import { clamp, lerp, range, smooth, type P3 } from './kit.ts';

export const HOOD = { zr: -0.24, zf: -0.98, yb: 0.5 };
/** Side louvres: seven per side, tall pressed slots opening rearwards. */
export const LOUVRE = { n: 8, z0: -0.44, dz: -0.036, w: 0.017, y0: 0.545, y1: 0.655 };
export const louvreZ = (k: number) => LOUVRE.z0 + k * LOUVRE.dz;

export interface Section { w: number; yt: number; rc: number; crown: number; x0: number; a0: number; yc: number; rib: number }
export function section(z: number, grow = 0): Section {
  const t = clamp((z - HOOD.zr) / (HOOD.zf - HOOD.zr)), n = clamp((t - 0.84) / 0.16);
  const nose = 1 - Math.sqrt(Math.max(0, 1 - (n * 0.97) ** 2));
  const w = lerp(0.238, 0.21, smooth(0, 1, t)) - 0.02 * n * n + grow, rib = 0.0065 * (1 - n * 0.55);
  const yt = 0.82 - rib - 0.024 * t ** 1.4 - 0.062 * nose + grow, rc = 0.042 + 0.016 * t + 0.03 * n, crown = 0.013 + 0.006 * t;
  let a0 = 0.15, x0 = 0; for (let i = 0; i < 4; i++) { x0 = w - rc + rc * Math.sin(a0); a0 = Math.atan((2 * crown) / x0); }
  const yc = yt - crown - rc * Math.cos(a0);
  return { w, yt, rc, crown, x0, a0, yc, rib };
}
const RIB_X = [0, 0.005, 0.011, 0.014, 0.017, 0.02, 0.023, 0.028, 0.045, 0.068, 0.092, 0.118, 0.142, 0.163];
const CORNER = 7;
const SIDE = [0.735, 0.7, 0.676, LOUVRE.y1, 0.64, 0.622, 0.6, 0.578, 0.56, LOUVRE.y0, 0.525, 0.511, 0.503];
export const HALF = RIB_X.length + CORNER + SIDE.length;
/** Half outline j=0 (centre) .. HALF-1 (bottom edge); x >= 0. */
export function outline(z: number, j: number, grow = 0): [number, number] {
  const s = section(z, grow);
  if (j < RIB_X.length) { const x = (RIB_X[j]! / 0.163) * s.x0 * (j > 7 ? 1 : 0) + (j <= 7 ? RIB_X[j]! : 0), f = 1 - smooth(0.0115, 0.0225, x); return [x, s.yt - s.crown * (x / s.x0) ** 2 + s.rib * f]; }
  if (j < RIB_X.length + CORNER) { const a = lerp(s.a0, Math.PI / 2, (j - RIB_X.length + 1) / CORNER); return [s.x0 - s.rc * Math.sin(s.a0) + s.rc * Math.sin(a), s.yc + s.rc * Math.cos(a)]; }
  const k = Math.min(1, (s.yc - 0.514) / (0.735 - 0.5)), y = 0.5 + (SIDE[j - RIB_X.length - CORNER]! - 0.5) * k;
  return [sideX(z, y, grow), y];
}
/** Outer x of the hood side at height y (below the corner). */
export const sideX = (z: number, y: number, grow = 0) => { const s = section(z, grow); return s.w + 0.0035 * Math.sin(Math.PI * clamp((y - 0.5) / (s.yc - 0.5))) - 0.004 * smooth(0.53, 0.5, y); };
/** Front lip rake: the bottom of the nose sits further back than the top. */
export const rake = (z: number, y: number) => z + 0.05 * smooth(-0.8, HOOD.zf, z) * clamp((0.76 - y) / 0.26) ** 1.2;
/** Shallow dents from forty years of sheds and low branches: [x, z, radius, depth]. */
const DENTS = [[0.13, -0.66, 0.06, 0.0035], [-0.15, -0.88, 0.035, 0.003], [-0.09, -0.4, 0.05, 0.0018], [0.19, -0.5, 0.04, 0.002]] as const;
export const dent = (x: number, z: number) => { let d = 0; for (const [a, b, r, h] of DENTS) d += h * Math.exp(-((x - a) ** 2 + (z - b) ** 2) / (r * r * 0.5)); return d; };
/** Hood top height at (x, z), for parts and debris resting on it. */
export function hoodTop(x: number, z: number): number { const s = section(z), a = Math.abs(x); return (a < s.x0 ? s.yt - s.crown * (a / s.x0) ** 2 + s.rib * (1 - smooth(0.0115, 0.0225, a)) : s.yc + Math.sqrt(Math.max(0, s.rc ** 2 - (a - s.w + s.rc) ** 2))) - dent(x, z); }

// ---- dash ------------------------------------------------------------------------------------
/** Instrument panel frame: origin at its bottom centre, x right, v up the slope, h towards the driver. */
const D: P3 = [0, 0.839, -0.544], N: P3 = [0, 0.544, 0.839];
export const DASH = { len: 0.2205, dir: D, nor: N, y0: 0.63, z0: -0.085 };
export const dash = (x: number, v: number, h = 0): P3 => [x, DASH.y0 + D[1] * v + N[1] * h, DASH.z0 + D[2] * v + N[2] * h];
/** Rear face of the cowl/pedestal at height y. */
export const dashZ = (y: number) => (y >= DASH.y0 ? DASH.z0 - ((y - DASH.y0) / D[1]) * -D[2] : DASH.z0 - (DASH.y0 - y) * 0.09);
export { range };
