/** Small-plant pieces for the garden, the mailbox vine and weeds. All leaves carry the uv/aux layout of `foliage()`. */
import * as THREE from 'three/webgpu';
import { perlin } from '../../core/noise.ts';
import type { Rng } from '../../core/rng.ts';
import type { Geo, P3 } from '../../geo/builders.ts';
import { dress, lerp, pipe, type RGB } from './kit.ts';

export interface LeafOpts {
  len: number; width: number;
  /** half-width profile 0..1 along the blade */ shape?: (v: number) => number;
  /** droop: total bend toward -Y in rad */ curl?: number; /** V fold in rad */ fold?: number; /** cross curl of the margins */ cup?: number;
  ruffle?: number; ruffleFreq?: number; nu?: number; nv?: number; seed?: number;
}
export const SHAPES = {
  ovate: (v: number) => Math.sin(Math.PI * Math.min(1, v * 0.96 + 0.04) ** 0.62) ** 0.9,
  heart: (v: number) => (v < 0.12 ? 0.62 + v * 3.2 : Math.cos(((v - 0.12) / 0.88) * Math.PI / 2) ** 0.75),
  round: (v: number) => (v < 0.14 ? 0.24 + v * 1.4 : Math.max(0.08, (1 - Math.abs((v - 0.58) / 0.44) ** 2.6) ** 0.5 || 0)) * (v > 0.995 ? 0.6 : 1),
  lance: (v: number) => Math.sin(Math.PI * (v * 0.93 + 0.07) ** 0.8) ** 0.8,
  toothed: (v: number) => Math.sin(Math.PI * Math.min(1, v * 0.95 + 0.05) ** 0.7) * (0.82 + 0.3 * Math.abs(((v * 5.5) % 1) - 0.4)),
};
/** Blade growing from the origin along +Z, upper side +Y. */
export function blade(o: LeafOpts): Geo {
  const nu = o.nu ?? 2, nv = o.nv ?? 6, sh = o.shape ?? SHAPES.ovate, s = (o.seed ?? 0) * 5.13, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let y = 0, z = 0, W = nu * 2 + 1;
  for (let i = 0; i <= nv; i++) {
    const v = i / nv, ang = (o.curl ?? 0) * v ** 1.3; if (i) { y -= Math.sin(ang) * o.len / nv; z += Math.cos(ang) * o.len / nv; }
    const hw = sh(v) * o.width / 2;
    for (let j = -nu; j <= nu; j++) {
      const u = j / nu, a = Math.abs(u), lift = Math.sin(o.fold ?? 0) * a * hw + (o.cup ?? 0) * a * a * hw + (o.ruffle ?? 0) * a * a * perlin(v * (o.ruffleFreq ?? 5) + s, u * 2, s), x = u * hw * Math.cos(o.fold ?? 0) * (1 - 0.15 * a * (o.cup ?? 0));
      pos.push(x, y + lift * Math.cos(ang), z + lift * Math.sin(ang)); uv.push(u, v);
    }
  }
  for (let i = 0; i < nv; i++) for (let j = 0; j < W - 1; j++) { const a = i * W + j; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** Stem or petiole; marked so the shader draws no veins. */
export function stalk(pts: readonly P3[], r: number | ((t: number) => number), tint: RGB, flex: [number, number], rnd: number, radial = 5, segs = 6): Geo {
  const g = pipe(pts, typeof r === 'number' ? r : (t) => r(t), { radial, segs, round: 0 }), uv = g.attributes.uv!, L = uv.getY(uv.count - 1) || 1, n = uv.count, fl: number[] = [];
  let mx = 1e-6; for (let i = 0; i < n; i++) mx = Math.max(mx, uv.getY(i)); void L;
  for (let i = 0; i < n; i++) { fl.push(lerp(flex[0], flex[1], uv.getY(i) / mx)); uv.setXY(i, 9, uv.getY(i) / mx); }
  return dress(g, tint, (_p, _n, i) => [0, 0, rnd, fl[i]!]);
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
/** Place a +Z blade: heading round Y (rad), pitch up (rad), roll. */
export function plant(g: Geo, p: P3, yaw: number, pitch: number, roll = 0): Geo {
  return g.applyMatrix4(M.compose(new THREE.Vector3(...p), Q.setFromEuler(E.set(-pitch, yaw, roll, 'YXZ')), new THREE.Vector3(1, 1, 1)));
}
export const vary = (c: RGB, rng: Rng, v = 0.18): RGB => { const k = 1 + rng.range(-v, v), h = rng.range(-v, v) * 0.35; return [c[0] * k * (1 + h), c[1] * k, c[2] * k * (1 - h)]; };

/** Grass tuft: narrow folded blades arching outward. */
export function tuft(rng: Rng, p: P3, n: number, h: number, c: RGB, spread = 0.03): Geo[] {
  const out: Geo[] = [];
  for (let i = 0; i < n; i++) {
    const yaw = rng.next() * Math.PI * 2, d = rng.next() * spread, L = h * rng.range(0.5, 1.15), r = rng.next(), old = rng.next() < 0.25 ? rng.range(0.5, 1) : 0;
    const g = blade({ len: L, width: rng.range(0.0035, 0.006), nu: 1, nv: 5, shape: (v) => Math.min(1, (1 - v) * 2.2) * (0.6 + 0.4 * Math.min(1, v * 5)), curl: rng.range(0.4, 1.7), fold: 0.45 });
    out.push(dress(plant(g, [p[0] + Math.sin(yaw) * d, p[1] - 0.01, p[2] + Math.cos(yaw) * d], yaw, rng.range(1.15, 1.5)), vary(c, rng), (q) => [old, 0, r, Math.max(0, q.y - p[1]) * 0.25]));
  }
  return out;
}
