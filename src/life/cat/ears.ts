/** Ears: rolled, tapering sheets with a real rim, rooted inside the skull. Appended to the skin so they grow fur too. */
import { cross, dot, norm, type V3 } from '../../core/sphere.ts';
import { HEAD, add, dirWorld, toWorld } from './sculpt.ts';

export interface EarVert { p: V3; n: V3; inner: number; v: number }
const H = 0.056;
export const EAR_ROOT: V3 = [0.0245, 0.0205, 0.004];
const frame = (side: number) => {
  const up = norm([0.46 * side, 0.88, 0.02]), open = norm([0.42 * side, 0.10, -0.9]);
  const f = norm(add(open, up, -dot(open, up))), r = cross(f, up);
  return { up, f, r };
};
export const earPivot = (side: number) => toWorld(HEAD, [EAR_ROOT[0] * side, EAR_ROOT[1] + 0.006, EAR_ROOT[2]]);
export const earAxis = (side: number) => dirWorld(HEAD, frame(side).up);

export const earOpen = (side: number) => dirWorld(HEAD, frame(side).f);
/** Point on the ear sheet: u -1..1 across, v 0..1 up, `off` metres into the cup. */
export const earRim = (side: number, u: number, v: number) => earPoint(side, u, v, 0.001);
function earPoint(side: number, u: number, v: number, off: number): V3 {
    const { up, f, r } = frame(side);
    const w = 0.0268 * Math.pow(1 - Math.pow(v, 1.6), 0.8) + 0.0007, wrap = 1.25 - 0.60 * v, a = u * wrap; // half-width, how far it cups round
    const y = v * H * (1 - 0.10 * u * u * (1 - v)), R = w / Math.sin(wrap);
    const lean = -0.007 * v * v; // tips curl back
    const s = Math.sin(a) * (R - off) + side * 0.004 * v * v, d = -Math.cos(a) * (R - off) * 0.72 + R * 0.35 + lean;
    return toWorld(HEAD, add(add(add([EAR_ROOT[0] * side, EAR_ROOT[1], EAR_ROOT[2]], up, y - 0.008), r, s), f, d));
}

export function buildEar(side: number, rows = 9, half = 7): { verts: EarVert[]; idx: number[] } {
  const { f } = frame(side), verts: EarVert[] = [], idx: number[] = [], ring = half * 2, P = (u: number, v: number, off: number) => earPoint(side, u, v, off);
  for (let j = 0; j <= rows; j++) {
    const v = Math.pow(j / rows, 0.85), th = 0.0022 * (1 - 0.65 * v);
    for (let i = 0; i < ring; i++) {
      const out = i <= half, u = out ? -1 + (2 * i) / half : 1 - (2 * (i - half)) / half, uu = u * (out ? 1 : 0.93);
      verts.push({ p: P(uu, v, out ? 0 : th), n: [0, 0, 0], inner: out ? 0 : 1 - Math.pow(Math.abs(uu), 5) * 0.9, v });
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < ring; i++) { const a = j * ring + i, b = j * ring + ((i + 1) % ring); idx.push(a, a + ring, b, b, a + ring, b + ring); }
  // orientation: outer surface must face away from the opening
  const mid = (half / 2) | 0, a = verts[ring * 3 + mid]!.p, b = verts[ring * 3 + mid + 1]!.p, c = verts[ring * 4 + mid]!.p;
  if (dot(cross(add(c, a, -1), add(b, a, -1)), dirWorld(HEAD, f)) > 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; }
  for (let i = 0; i < idx.length; i += 3) {
    const [x, y, z] = [verts[idx[i]!]!, verts[idx[i + 1]!]!, verts[idx[i + 2]!]!], n = cross(add(y.p, x.p, -1), add(z.p, x.p, -1));
    for (const q of [x, y, z]) q.n = add(q.n, n);
  }
  for (const q of verts) q.n = norm(q.n);
  return { verts, idx };
}
