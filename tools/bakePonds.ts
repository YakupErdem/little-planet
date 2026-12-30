/**
 * Where rain collects: `node tools/bakePonds.ts` reads surfA.bin and writes pond.bin (two half floats per texel).
 * A priority flood over the sphere finds every hollow with the height above the planet's centre as potential, so
 * the water follows radial gravity. R: how full (0..1) the hollow must be before this point is under water, > 1
 * beyond the shore; G: depth of the water at the deepest point when full (m).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { OCT_GUTTER as GU, PLANET_RADIUS as R, SURFACE_SIZE as N } from '../src/core/constants.ts';
import { angleBetween, texelDir } from '../src/core/sphere.ts';
import { SITES } from '../src/world/layout.ts';
import { perlin } from '../src/core/noise.ts';
const dir = resolve(import.meta.dirname, '../public/baked'), raw = readFileSync(`${dir}/surfA.bin`), A = new Float16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
const M = N - 2 * GU, T = M * M, h = new Float32Array(T), CAP = 0.075, MIN = 0.007;
for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) h[j * M + i] = A[((j + GU) * N + i + GU) * 4]!;
/** Index across the folded edges of the octahedral square. */
const at = (i: number, j: number): number => { if (i < 0) { i = -1 - i; j = M - 1 - j; } else if (i >= M) { i = 2 * M - 1 - i; j = M - 1 - j; } if (j < 0) { j = -1 - j; i = M - 1 - i; } else if (j >= M) { j = 2 * M - 1 - j; i = M - 1 - i; } return j * M + i; };
const nb = (o: number, k: number) => at((o % M) + [1, -1, 0, 0, 1, 1, -1, -1][k]!, ((o / M) | 0) + [0, 0, 1, -1, 1, -1, 1, -1][k]!);
// ---- priority flood from the lowest point of the planet ----
const fill = new Float32Array(T).fill(1e9), heap: number[] = [], up = (i: number) => { while (i) { const p = (i - 1) >> 1; if (fill[heap[p]!]! <= fill[heap[i]!]!) break; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; } };
const pop = () => { const r = heap[0]!, l = heap.pop()!; if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && fill[heap[c + 1]!]! < fill[heap[c]!]!) c++; if (fill[heap[c]!]! >= fill[heap[i]!]!) break; [heap[c], heap[i]] = [heap[i]!, heap[c]!]; i = c; } } return r; };
let low = 0; for (let o = 1; o < T; o++) if (h[o]! < h[low]!) low = o; fill[low] = h[low]!; heap.push(low);
while (heap.length) { const o = pop(); for (let k = 0; k < 8; k++) { const q = nb(o, k); if (fill[q]! < 1e8) continue; fill[q] = Math.max(h[q]!, fill[o]!); heap.push(q); up(heap.length - 1); } }
// ---- hollows, one by one ----
const need = new Float32Array(T).fill(9), depth = new Float32Array(T), spill = new Float32Array(T), seen = new Uint8Array(T); let count = 0, area = 0;
for (let s = 0; s < T; s++) {
  if (seen[s] || fill[s]! - h[s]! < 1e-4) continue; const cells = [s]; seen[s] = 1; let deep = 0;
  for (let c = 0; c < cells.length; c++) { const o = cells[c]!; deep = Math.max(deep, fill[o]! - h[o]!); for (let k = 0; k < 8; k++) { const q = nb(o, k); if (!seen[q] && fill[q]! - h[q]! >= 1e-4) { seen[q] = 1; cells.push(q); } } }
  if (deep < MIN || cells.length < 7) continue; const c = Math.min(deep, CAP), sp = fill[s]! - deep + c; let wet = 0;
  for (const o of cells) { need[o] = 1 + (h[o]! - sp) / c; depth[o] = c; spill[o] = sp; if (need[o]! < 1) wet++; } count++; area += wet * 4 * Math.PI * R * R / T;
}
// carry each hollow's level outwards over its banks, so that the shore is a smooth line between texels
let edge: number[] = []; for (let o = 0; o < T; o++) if (depth[o]) edge.push(o);
for (let r = 0; r < 7; r++) { const nx: number[] = []; for (const o of edge) for (let k = 0; k < 8; k++) { const q = nb(o, k); if (depth[q]) continue; depth[q] = depth[o]!; spill[q] = spill[o]!; need[q] = Math.min(9, 1 + Math.max(0.02 * (r + 1), h[q]! - spill[o]!) / depth[o]!); nx.push(q); } edge = nx; }
// no standing water inside the house or in the garden bed
const out = new Float16Array(N * N * 2);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = at(i - GU, j - GU), d = texelDir(i, j, N), dry = angleBetween(d, SITES.house.dir) * R < 3.3 || angleBetween(d, SITES.garden.dir) * R < 1.5; out[(j * N + i) * 2] = dry ? 9 : need[o]!; out[(j * N + i) * 2 + 1] = Math.max(depth[o]!, 0.01); }
// shallow puddles in the wheel ruts and on trodden earth, wherever the track lies level
const rb = readFileSync(`${dir}/surfB.bin`); let ruts = 0;
for (let j = GU; j < N - GU; j++) for (let i = GU; i < N - GU; i++) {
  const o = j * N + i, path = rb[o * 4 + 2]! / 255; if (path < 0.2) continue; const H = (a: number, b: number) => A[((j + b) * N + i + a) * 4]!, slope = Math.hypot(H(3, 0) - H(-3, 0), H(0, 3) - H(0, -3)) / 0.45, d = texelDir(i, j, N);
  if (angleBetween(d, SITES.house.dir) * R < 3.6 || angleBetween(d, SITES.garden.dir) * R < 1.6) continue;
  const n = perlin(d[0] * 31, d[1] * 31, d[2] * 31) + 0.35 * perlin(d[0] * 90, d[1] * 90, d[2] * 90) - (1 - path) * 0.55 - Math.max(0, slope - 0.05) * 2.6, need2 = 1 - (n - 0.02) / 0.42;
  if (need2 < out[o * 2]!) { out[o * 2] = Math.max(0.15, need2); out[o * 2 + 1] = 0.032; if (need2 < 1) ruts++; }
}
console.log('ruts', (ruts * 4 * Math.PI * R * R / T).toFixed(1), 'm2');
writeFileSync(`${dir}/pond.bin`, new Uint8Array(out.buffer)); console.log(count, 'hollows', area.toFixed(1), 'm2 of water when full');
// largest ones, as sun elevation/azimuth sites for tests
import { SUN_DIR, dot, cross, norm, type V3 } from '../src/core/sphere.ts';
const E = norm(cross(SUN_DIR, [0, 0, 1])), No = cross(E, SUN_DIR), list: { a: number; d: V3; c: number }[] = []; seen.fill(0);
for (let s = 0; s < T; s++) { if (seen[s] || need[s]! >= 1) continue; const cells = [s]; seen[s] = 1; let b = s; for (let c = 0; c < cells.length; c++) { const o = cells[c]!; if (need[o]! < need[b]!) b = o; for (let k = 0; k < 8; k++) { const q = nb(o, k); if (!seen[q] && need[q]! < 1) { seen[q] = 1; cells.push(q); } } } list.push({ a: cells.length * 4 * Math.PI * R * R / T, d: texelDir((b % M) + GU, ((b / M) | 0) + GU, N), c: depth[b]! }); }
for (const l of list.sort((a, b) => b.a - a.a).slice(0, 24)) console.log(`${(Math.asin(dot(l.d, SUN_DIR)) * 57.3).toFixed(1)}, ${(Math.atan2(dot(l.d, E), dot(l.d, No)) * 57.3).toFixed(1)}   ${l.a.toFixed(2)} m2  ${(l.c * 100).toFixed(1)} cm`);
