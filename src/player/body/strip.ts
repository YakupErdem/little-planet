/** Straps laid over cloth: belt, braces and the buckle. Bake-time only. */
import { perlin } from '../../core/noise.ts';
import { gradient } from '../arms/mesher.ts';
import type { F } from '../arms/sdf.ts';
import { add, cross, dot, len, mul, norm, sub, type V } from '../arms/vec.ts';
export interface Mesh { pos: number[]; nor: number[]; idx: number[]; uv: number[]; a: number[]; b: number[]; c: number[]; w: number[] }
export const empty = (): Mesh => ({ pos: [], nor: [], idx: [], uv: [], a: [], b: [], c: [], w: [] });
export function strip(path: V[], half: number, thick: number, id: number, weights: (p: V) => number[], f: F, closed = false): Mesh {
  const m = empty(), n = path.length, R = 9, cols: V[][] = [], lifts: number[] = [], nr: V[] = [], side: V[] = [];
  for (let i = 0; i < n; i++) { const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)]!, b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!, t = norm(sub(b, a)); let g = gradient(f, ...path[i]!, 12); g = norm(add(g, t, -dot(g, t))); nr.push(g); side.push(cross(t, g)); }
  for (let i = 0; i < n; i++) { let l = -99; for (let k = -3; k <= 3; k++) { let p = add(path[i]!, side[i]!, (k / 3) * half); p = add(p, nr[i]!, 30); let t = 0; for (let q = 0; q < 40; q++) { const d = f(p[0], p[1], p[2]); if (d < 0.1 || t > 60) break; p = add(p, nr[i]!, -d * 0.8); t += d * 0.8; } l = Math.max(l, 30 - t); } lifts.push(l); }
  const at = (i: number) => (closed ? (i + 2 * n) % n : Math.min(n - 1, Math.max(0, i))), hi = lifts.map((_, i) => Math.max(...[-2, -1, 0, 1, 2].map((k) => lifts[at(i + k)]!))), sm = hi.map((_, i) => [-3, -2, -1, 0, 1, 2, 3].reduce((s, k) => s + hi[at(i + k)]!, 0) / 7);
  const sec: [number, number][] = [[-1, -0.6], [-1, 0.55], [-0.94, 1], [-0.5, 1.12], [0, 1.15], [0.5, 1.12], [0.94, 1], [1, 0.55], [1, -0.6]]; let v = 0;
  for (let i = 0; i < n + (closed ? 1 : 0); i++) { const k = at(i), col: V[] = []; if (i) v += len(sub(path[at(i)]!, path[at(i - 1)]!)); for (const [s, h] of sec) { const p = add(add(path[k]!, side[k]!, s * half), nr[k]!, sm[k]! + 0.4 + h * thick); col.push(p); const e = norm(add(mul(nr[k]!, Math.abs(s) > 0.97 ? 0.35 : 1), side[k]!, Math.abs(s) > 0.9 ? Math.sign(s) * 0.8 : s * 0.12)); m.pos.push(...p); m.nor.push(...e); m.uv.push(s * half * 1e-3, v * 1e-3); m.a.push(0.92, Math.abs(s) > 0.9 ? 0.6 : 0.15 + 0.2 * Math.max(0, perlin(v * 0.03, id * 9, 1)), 0.15, id); m.b.push(0, 0, 0, 0); m.c.push(0, 0, 0, 0); m.w.push(...weights(p)); } cols.push(col); }
  for (let i = 0; i + 1 < cols.length; i++) for (let j = 0; j + 1 < R; j++) { const a = i * R + j, tri = (x: number, y: number, z: number) => { const P = (q: number): V => [m.pos[q * 3]!, m.pos[q * 3 + 1]!, m.pos[q * 3 + 2]!], c = cross(sub(P(y), P(x)), sub(P(z), P(x))); if (c[0] * m.nor[x * 3]! + c[1] * m.nor[x * 3 + 1]! + c[2] * m.nor[x * 3 + 2]! > 0) m.idx.push(x, y, z); else m.idx.push(x, z, y); }; tri(a, a + 1, a + R); tri(a + 1, a + R + 1, a + R); }
  return m;
}
export const cast = (f: F, o: V, d: V): V => { let p = o; for (let i = 0; i < 80; i++) { const v = f(p[0], p[1], p[2]); if (v < 0.1) break; p = add(p, d, v * 0.8); } return p; };
/** Rounded brass frame on the belt front. */
export function buckle(c: V, weights: (p: V) => number[]): Mesh {
  const m = empty(), N = 40, M = 8; for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2, sx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.5 * 25, sy = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.5 * 20.5, q: V = [c[0] + sx, c[1] + sy, c[2] - 7.5 + sx * sx * 0.004], o = norm([Math.cos(a), Math.sin(a), 0]); for (let j = 0; j <= M; j++) { const b = (j / M) * Math.PI * 2, n: V = [o[0] * Math.cos(b), o[1] * Math.cos(b), Math.sin(b)]; m.pos.push(...add(q, n, 2.3)); m.nor.push(...n); m.uv.push(0, 0); m.a.push(1, 0.5, 0.2, 1); m.b.push(0, 0, 0, 0); m.c.push(0, 0, 0, 0); m.w.push(...weights(q)); if (i < N && j < M) { const k = i * (M + 1) + j; m.idx.push(k, k + M + 1, k + 1, k + 1, k + M + 1, k + M + 2); } } }
  return m;
}
