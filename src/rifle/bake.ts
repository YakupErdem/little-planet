/** Offline bake of the rifle: `node src/rifle/bake.ts` writes public/baked/rifle.bin. Deterministic. */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { compact, gradient, largest, project, surfaceNets } from '../player/arms/mesher.ts';
import { add, cross, norm, type V } from '../player/arms/vec.ts';
import * as S from './shape.ts';
import type { F } from './shape.ts';
import { FINISH, RIFLE_MAGIC, type RiflePart } from './parts.ts';

await MeshoptSimplifier.ready;
type Def = { name: string; group: RiflePart['group']; wood?: boolean; finish: number; f: F; lo: V; hi: V; h: number; tris: number; many?: boolean };
const defs: Def[] = [
  { name: 'stock', group: 'body', wood: true, finish: FINISH.wood, f: S.stock, lo: [-34, -146, -370], hi: [28, 4, 321], h: 0.85, tris: 34000 },
  { name: 'tip', group: 'body', finish: FINISH.horn, f: S.tip, lo: [-20, -42, -402], hi: [20, 0, -367], h: 0.6, tris: 2600 },
  { name: 'spacers', group: 'body', finish: FINISH.brass, f: S.spacers, lo: [-26, -142, -372], hi: [26, 0, 322], h: 0.5, tris: 3000, many: true },
  { name: 'pad', group: 'body', finish: FINISH.rubber, f: S.pad, lo: [-27, -144, 317], hi: [27, -8, 347], h: 0.6, tris: 7000 },
  { name: 'plate', group: 'body', finish: FINISH.brass, f: S.plate, lo: [-32, -86, 248], hi: [-10, -58, 288], h: 0.4, tris: 1600 },
  { name: 'gripCap', group: 'body', finish: FINISH.horn, f: S.gripCap, lo: [-22, -128, 50], hi: [22, -92, 112], h: 0.5, tris: 2200 },
  { name: 'receiver', group: 'body', finish: FINISH.grey, f: S.receiver, lo: [-20, -26, -156], hi: [20, 21, 68], h: 0.5, tris: 15000 },
  { name: 'barrel', group: 'body', finish: FINISH.blued, f: S.barrel, lo: [-18, -18, -644], hi: [18, 21, -140], h: 0.6, tris: 12000 },
  { name: 'bead', group: 'body', finish: FINISH.brass, f: S.bead, lo: [-3, 14, -611], hi: [3, 22, -605], h: 0.25, tris: 300 },
  { name: 'guard', group: 'body', finish: FINISH.blued, f: S.guard, lo: [-17, -70, -124], hi: [17, -33, 60], h: 0.45, tris: 8000, many: true },
  { name: 'furniture', group: 'body', finish: FINISH.steel, f: S.furniture, lo: [-15, -137, -324], hi: [15, 6, 268], h: 0.4, tris: 5000, many: true },
  { name: 'tube', group: 'body', finish: FINISH.scope, f: S.tube, lo: [-26, 21, -217], hi: [26, 73, 108], h: 0.55, tris: 20000 },
  { name: 'turrets', group: 'body', finish: FINISH.scope, f: S.turrets, lo: [-13, 34, -68], hi: [35, 82, -42], h: 0.4, tris: 9000, many: true },
  { name: 'eyecup', group: 'body', finish: FINISH.rubber, f: S.eyecup, lo: [-24, 23, 101], hi: [24, 71, 120], h: 0.5, tris: 15000 },
  { name: 'mounts', group: 'body', finish: FINISH.steel, f: S.mounts, lo: [-24, 11, -122], hi: [24, 67, 8], h: 0.45, tris: 11000, many: true },
  { name: 'screws', group: 'body', finish: FINISH.brass, f: (x, y, z) => { let d = 1e9; for (const s of screws) if (Math.abs(x - s.p[0]) + Math.abs(y - s.p[1]) + Math.abs(z - s.p[2]) < 14) d = Math.min(d, s.f(x, y, z)); return d === 1e9 ? 6 : d; }, lo: [-22, -52, -122], hi: [22, 58, 60], h: 0.22, tris: 9000, many: true },
  { name: 'magazine', group: 'magazine', finish: FINISH.steel, f: S.magazine, lo: [-15, -52, -113], hi: [15, 0, -41], h: 0.5, tris: 5000 },
  { name: 'trigger', group: 'trigger', finish: FINISH.steel, f: S.trigger, lo: [-6, -62, -12], hi: [6, -26, 14], h: 0.3, tris: 1800 },
  { name: 'bolt', group: 'bolt', finish: FINISH.steel, f: S.bolt, lo: [-13, -12, -129], hi: [13, 14, 60], h: 0.45, tris: 9000 },
  { name: 'handle', group: 'bolt', finish: FINISH.steel, f: S.handle, lo: [0, -50, 6], hi: [60, 10, 40], h: 0.4, tris: 5000 },
  { name: 'indicator', group: 'bolt', finish: FINISH.brass, f: S.indicator, lo: [-4, -3, 48], hi: [4, 5, 59], h: 0.25, tris: 400 },
];
const screws = S.SCREWS.map((s) => ({ p: s.p, f: S.screw(s) }));
const only = process.argv[2]?.split(',');
/** The whole piece, for occlusion. */
const all: F = (x, y, z) => { let d = 1e9; for (const p of defs) { const q = Math.max(p.lo[0] - x, x - p.hi[0], p.lo[1] - y, y - p.hi[1], p.lo[2] - z, z - p.hi[2]); if (q < Math.min(d, 24)) d = Math.min(d, p.f(x, y, z)); } return d; };
const dirs: V[] = []; for (let i = 0; i < 22; i++) { const z = Math.sqrt((i + 0.5) / 22), r = Math.sqrt(1 - z * z), a = i * 2.39996; dirs.push([r * Math.cos(a), r * Math.sin(a), z]); }
const chunks: Uint8Array[] = [], head: RiflePart[] = [], push = (a: ArrayBufferView) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), n = new Uint8Array(Math.ceil(b.length / 4) * 4); n.set(b); chunks.push(n); };
for (const p of defs) {
  if (only && !only.includes(p.name)) continue; const t0 = performance.now();
  let { pos, idx } = surfaceNets(p.f, p.lo, p.hi, p.h); if (!p.many) ({ pos, idx } = compact(pos, largest(idx, pos.length / 3))); project(p.f, pos, 4, p.h * 0.7);
  const e = p.h * 0.45, nor = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) nor.set(gradient(p.f, pos[i]!, pos[i + 1]!, pos[i + 2]!, e), i);
  const dense = idx.length / 3, s = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, nor, 3, [1.4, 1.4, 1.4], null, p.tris * 3, 1, []); ({ pos, idx } = compact(pos, s[0] as Uint32Array));
  const n = pos.length / 3, P = new Int16Array(n * 4), N = new Int16Array(n * 4), A = new Uint8Array(n * 4); if (n > 65535) throw new Error('too many vertices');
  for (let i = 0; i < n; i++) {
    const q: V = [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!], g = gradient(p.f, ...q, e), tx = norm(Math.abs(g[0]) < 0.8 ? cross(g, [1, 0, 0]) : cross(g, [0, 1, 0])), ty = cross(g, tx);
    P.set([Math.round(q[0] * 50), Math.round(q[1] * 50), Math.round(q[2] * 50), p.finish], i * 4); N.set([g[0] * 32767, g[1] * 32767, g[2] * 32767, 0], i * 4);
    const ring = (r: number) => { let m = 0; for (let k = 0; k < 8; k++) { const a = k * 0.7854, u = add([tx[0] * Math.cos(a), tx[1] * Math.cos(a), tx[2] * Math.cos(a)], ty, Math.sin(a)); m += p.f(q[0] + u[0] * r, q[1] + u[1] * r, q[2] + u[2] * r); } return m / 8 / r; };
    const near = ring(1), far = ring(2.6), wear = S.clamp((near - 0.06) * 3.2) * 0.75 + S.clamp((far - 0.05) * 1.6) * 0.35, hollow = S.clamp(-near * 4) + S.clamp(-far * 2.6);
    let ao = 0; for (const d of dirs) { const w = add(add([g[0] * d[2], g[1] * d[2], g[2] * d[2]], tx, d[0]), ty, d[1]); let v = 1; for (const h of [1, 3, 8, 19]) { v = Math.min(v, S.clamp(all(q[0] + w[0] * h + g[0] * 0.2, q[1] + w[1] * h + g[1] * 0.2, q[2] + w[2] * h + g[2] * 0.2) / (h * 0.6))); if (v <= 0) break; } ao += v; } ao /= dirs.length;
    A.set([S.clamp(wear) * 255, S.clamp(hollow * 0.7 + (1 - ao) * 0.35) * 255, ao * 255, 0].map(Math.round), i * 4);
  }
  head.push({ name: p.name, group: p.group, wood: !!p.wood, verts: n, index: idx.length }); push(P); push(N); push(A); push(new Uint16Array(idx));
  console.log(p.name.padEnd(10), 'dense', dense, '->', idx.length / 3, 'tris', n, 'verts, err', (s[1] as number).toFixed(5), ((performance.now() - t0) / 1000).toFixed(1) + 's');
}
if (!only) {
  const j = new TextEncoder().encode(JSON.stringify(head)), len = Math.ceil(j.length / 4) * 4, hb = new Uint8Array(8 + len).fill(32); new DataView(hb.buffer).setUint32(0, RIFLE_MAGIC, true); new DataView(hb.buffer).setUint32(4, len, true); hb.set(j, 8);
  const buf = Buffer.concat([hb, ...chunks]); writeFileSync(resolve(import.meta.dirname, '../../public/baked/rifle.bin'), buf); console.log('rifle.bin', (buf.length / 1024) | 0, 'KB', head.reduce((a, h) => a + h.index / 3, 0), 'triangles');
}
