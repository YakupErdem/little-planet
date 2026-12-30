import type { P3 } from '../../geo/builders.ts';
import type { Frame } from './parts.ts';
/** Shared dimensions, metres. Front is -Z. */
export const D = {
  hx: 2.1, zf: -1.05, zb: 2.25, zc: 0.6, half: 1.65,
  /** porch floor, wall plate, roof slope (rise/run) */
  floor: 0.36, plate: 2.74, slope: 0.8, ridge: 2.74 + 1.65 * 0.8,
  porchFront: -2.25, sill: 0.3,
  door: { u: -0.25, w: 0.82, h: 2.0 }, stepW: 1.15,
} as const;
export const FRONT: Frame = { o: [0, 0, D.zf], u: [1, 0, 0], n: [0, 0, -1] };
export const RIGHT: Frame = { o: [D.hx, 0, 0], u: [0, 0, 1], n: [1, 0, 0] };
export const BACK: Frame = { o: [0, 0, D.zb], u: [-1, 0, 0], n: [0, 0, 1] };
export const LEFT: Frame = { o: [-D.hx, 0, 0], u: [0, 0, -1], n: [-1, 0, 0] };
export const UP: P3 = [0, 1, 0];
/** Openings (glass-to-jamb size), wall-local. */
export interface Opening { u: number; y: number; w: number; h: number }
export const WIN = {
  frontL: { u: -1.45, y: 1.12, w: 0.66, h: 1.12 }, frontR: { u: 1.17, y: 1.12, w: 0.8, h: 1.12 },
  right: { u: 0.62, y: 1.3, w: 0.74, h: 1.06 }, attic: { u: 0.6, y: 3.05, w: 0.36, h: 0.42 },
  back: { u: -0.7, y: 1.3, w: 0.74, h: 0.96 }, left: { u: -1.55, y: 1.3, w: 0.52, h: 0.86 },
} satisfies Record<string, Opening>;
/** Pre-computed house movement: a century of settling, applied to everything so joints stay closed. */
export function settle(p: { x: number; y: number; z: number }) {
  const h = Math.max(0, p.y - 0.05), k = Math.min(1, h / 0.6), up = Math.max(0, p.y - 2.2);
  const { x, z } = p;
  p.y -= k * (0.028 * Math.max(0, -x - 0.6) * Math.max(0, -z - 0.6) * 0.45 + 0.006 * Math.sin(x * 1.9 + 0.7) + 0.004 * Math.sin(z * 2.7 + x));
  p.y -= Math.min(1, up / 1.4) * (0.055 * Math.max(0, 1 - ((x - 0.25) / 2.2) ** 2) + 0.012 * Math.sin(x * 4.3 + 1));
  p.x += 0.007 * h + 0.004 * Math.sin(p.y * 2.3) * k; p.z -= 0.004 * h;
}
