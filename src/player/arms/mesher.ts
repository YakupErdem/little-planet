/** Sparse surface nets over a scalar field. Bake-time only. */
import type { V } from './vec.ts';
type F = (x: number, y: number, z: number) => number;

export function gradient(f: F, x: number, y: number, z: number, e = 0.25): V {
  const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
  const gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d, l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}

/** Polygonise f = 0 inside [lo, hi] at spacing h. `keep` limits the region (used to leave the forearm open under the sleeve). */
export function surfaceNets(f: F, lo: V, hi: V, h: number): { pos: Float32Array; idx: Uint32Array } {
  const N = 8, nb = [0, 1, 2].map((i) => Math.ceil((hi[i]! - lo[i]!) / (h * N))) as V, [bx, by, bz] = nb, nx = bx * N + 1, ny = by * N + 1, nz = bz * N + 1;
  const val = new Float32Array(nx * ny * nz).fill(1e3), at = (i: number, j: number, k: number) => (k * ny + j) * nx + i, active: number[] = [], half = (N * h) / 2, R = half * 1.75 + 1.2;
  for (let k = 0; k < bz; k++) for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) {
    const d = f(lo[0] + (i * N) * h + half, lo[1] + (j * N) * h + half, lo[2] + (k * N) * h + half); if (Math.abs(d) > R) continue;
    active.push(i, j, k);
    for (let c = 0; c <= N; c++) for (let b = 0; b <= N; b++) for (let a = 0; a <= N; a++) { const o = at(i * N + a, j * N + b, k * N + c); if (val[o] === 1e3) val[o] = f(lo[0] + (i * N + a) * h, lo[1] + (j * N + b) * h, lo[2] + (k * N + c) * h); }
  }
  const vid = new Int32Array(nx * ny * nz).fill(-1), pos: number[] = [], idx: number[] = [], c8 = new Float64Array(8);
  const cells: number[] = [];
  for (let q = 0; q < active.length; q += 3) for (let c = 0; c < N; c++) for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
    const i = active[q]! * N + a, j = active[q + 1]! * N + b, k = active[q + 2]! * N + c; let neg = 0;
    for (let m = 0; m < 8; m++) { const v = val[at(i + (m & 1), j + ((m >> 1) & 1), k + (m >> 2))]!; c8[m] = v; if (v < 0) neg++; }
    if (neg === 0 || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let m = 0; m < 8; m++) for (const bit of [1, 2, 4]) { if (m & bit) continue; const o = m | bit, u = c8[m]!, w = c8[o]!; if (u < 0 === w < 0) continue; const t = u / (u - w); sx += (m & 1) + (bit === 1 ? t : 0); sy += ((m >> 1) & 1) + (bit === 2 ? t : 0); sz += (m >> 2) + (bit === 4 ? t : 0); n++; }
    vid[at(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + sx / n) * h, lo[1] + (j + sy / n) * h, lo[2] + (k + sz / n) * h); cells.push(i, j, k);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let q = 0; q < cells.length; q += 3) {
    const i = cells[q]!, j = cells[q + 1]!, k = cells[q + 2]!, v0 = val[at(i, j, k)]!;
    if (j > 0 && k > 0) { const v1 = val[at(i + 1, j, k)]!; if (v0 < 0 !== v1 < 0) quad(vid[at(i, j - 1, k - 1)]!, vid[at(i, j, k - 1)]!, vid[at(i, j, k)]!, vid[at(i, j - 1, k)]!, v0 >= 0); }
    if (i > 0 && k > 0) { const v1 = val[at(i, j + 1, k)]!; if (v0 < 0 !== v1 < 0) quad(vid[at(i - 1, j, k - 1)]!, vid[at(i - 1, j, k)]!, vid[at(i, j, k)]!, vid[at(i, j, k - 1)]!, v0 >= 0); }
    if (i > 0 && j > 0) { const v1 = val[at(i, j, k + 1)]!; if (v0 < 0 !== v1 < 0) quad(vid[at(i - 1, j - 1, k)]!, vid[at(i, j - 1, k)]!, vid[at(i, j, k)]!, vid[at(i - 1, j, k)]!, v0 >= 0); }
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}

/** Newton-project vertices onto the surface. */
export function project(f: F, pos: Float32Array, iters = 3, maxStep = 0.8) {
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < iters; k++) {
    const x = pos[i]!, y = pos[i + 1]!, z = pos[i + 2]!, d = f(x, y, z); if (Math.abs(d) < 0.01) break;
    const g = gradient(f, x, y, z, 0.2), s = Math.max(-maxStep, Math.min(maxStep, d * 0.8));
    pos[i] = x - g[0] * s; pos[i + 1] = y - g[1] * s; pos[i + 2] = z - g[2] * s;
  }
}

/** Keep the largest connected component (stray bubbles from the field are dropped). */
export function largest(idx: Uint32Array, nv: number): Uint32Array {
  const p = new Int32Array(nv).map((_, i) => i), find = (a: number) => { while (p[a] !== a) { p[a] = p[p[a]!]!; a = p[a]!; } return a; };
  for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]!), b = find(idx[i + 1]!), c = find(idx[i + 2]!); p[b] = a; p[find(c)] = a; }
  const n = new Map<number, number>(); for (let i = 0; i < idx.length; i += 3) { const r = find(idx[i]!); n.set(r, (n.get(r) ?? 0) + 1); }
  const best = [...n].sort((a, b) => b[1] - a[1]); console.log('   components', best.slice(0, 6).map((b) => b[1]).join(' '));
  return idx.filter((_, i) => find(idx[i - (i % 3)]!) === best[0]![0]);
}
export function compact(pos: Float32Array, idx: Uint32Array): { pos: Float32Array; idx: Uint32Array } {
  const map = new Int32Array(pos.length / 3).fill(-1), out: number[] = [], ni = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) { const v = idx[i]!; if (map[v]! < 0) { map[v] = out.length / 3; out.push(pos[v * 3]!, pos[v * 3 + 1]!, pos[v * 3 + 2]!); } ni[i] = map[v]!; }
  return { pos: new Float32Array(out), idx: ni };
}
