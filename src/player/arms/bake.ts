/** Offline bake of both arms: `node src/player/arms/bake.ts [--fast]` writes public/baked/arms.bin. Deterministic. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { clamp, fbm, perlin, smoothstep } from '../../core/noise.ts';
import { fingers, nailOutline, nails, onWheel, solid, thumb } from './hand.ts';
import { CUFF_T, MAGIC, PROF, WATCH_T, type ArmHeader } from './layout.ts';
import { compact, gradient, largest, project, surfaceNets } from './mesher.ts';
import { armPt, armCoord, axis, buildField, distSeg, dorsal, foreLen, skinWeights } from './sdf.ts';
import { add, cross, dot, len, norm, perp, sub, type V } from './vec.ts';

const fast = process.argv.includes('--fast'), H = fast ? 1.25 : 0.72, TARGET = fast ? 30000 : 33000;
await MeshoptSimplifier.ready;
const chunks: Uint8Array[] = [], headers: ArmHeader[] = [];
const push = (a: ArrayBufferView) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), n = new Uint8Array(Math.ceil(b.length / 4) * 4); n.set(b); chunks.push(n); };

const only = process.argv.indexOf('--side'), name = only > 0 ? process.argv[only + 2]! : 'arms';
for (const side of only > 0 ? [+process.argv[only + 1]!] : [0, 1]) {
  const t0 = performance.now(), log = (s: string) => console.log(`arm ${side} ${((performance.now() - t0) / 1000).toFixed(1)}s ${s}`);
  const field = buildField(side ? 5.3 : 1.7, side ? 0 : WATCH_T), f = field.f;
  const END = CUFF_T + 42; // skin continues a little way under the cuff
  const lo: V = [1e9, 1e9, 1e9], hi: V = [-1e9, -1e9, -1e9], grow = (p: V, r: number) => { for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i]!, p[i]! - r); hi[i] = Math.max(hi[i]!, p[i]! + r); } };
  for (const q of [thumb, ...fingers]) for (const p of q.j) grow(p, 16);
  grow([0, 0, 0], 36); grow(armPt(END, 0, 0), 54);
  let { pos, idx } = surfaceNets((x, y, z) => { const t = x * axis[0] + y * axis[1] + z * axis[2]; return t > END + 6 ? 50 : f(x, y, z); }, lo, hi, H);
  // drop the end cap
  idx = idx.filter((_, i) => { const a = i - (i % 3); for (let k = 0; k < 3; k++) { const v = idx[a + k]! * 3; if (pos[v]! * axis[0] + pos[v + 1]! * axis[1] + pos[v + 2]! * axis[2] > END) return false; } return true; });
  ({ pos, idx } = compact(pos, largest(idx, pos.length / 3)));
  project(f, pos); log(`dense ${idx.length / 3} tris`);
  const nor = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) nor.set(gradient(f, pos[i]!, pos[i + 1]!, pos[i + 2]!, 0.3), i);
  // nails and thumb get a denser mesh: positions are locally inflated for the error metric only
  const simp = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, nor, 3, [0.35, 0.35, 0.35], null, TARGET * 3, 1, []);
  ({ pos, idx } = compact(pos, simp[0] as Uint32Array)); log(`simplified ${idx.length / 3} tris ${pos.length / 3} verts, err ${(simp[1] as number).toFixed(4)}`);
  if (pos.length / 3 > 65535) throw new Error('too many vertices for 16-bit indices');

  const n = pos.length / 3, P = new Int16Array(n * 4), Nn = new Int16Array(n * 4), J = new Uint8Array(n * 4), W = new Uint8Array(n * 4), col = new Uint8Array(n * 4), inf = new Uint8Array(n * 4), w = new Float32Array(21);
  const dirs: V[] = []; for (let i = 0; i < 26; i++) { const z = Math.sqrt((i + 0.5) / 26), r = Math.sqrt(1 - z * z), a = i * 2.39996; dirs.push([r * Math.cos(a), r * Math.sin(a), z]); }
  const occ = (x: number, y: number, z: number) => Math.min(f(x, y, z), x > (onWheel ? 30 : -20) ? solid([x, y, z]) : 1e9);
  const joints = [
    ...fingers.flatMap((q) => [[q, 0], [q, 1], [q, 2]] as const).map(([q, k]) => ({ c: q.j[k]!, d0: k === 0 ? ([1, 0, 0] as V) : norm(sub(q.j[k]!, q.j[k - 1]!)), d1: norm(sub(q.j[k + 1]!, q.j[k]!)), ax: q.axis, r: q.r[k]!, k })),
    ...[1, 2].map((k) => { const d0 = norm(sub(thumb.j[k]!, thumb.j[k - 1]!)), d1 = norm(sub(thumb.j[k + 1]!, thumb.j[k]!)), m = norm(add(d0, d1)); return { c: thumb.j[k]!, d0, d1, ax: cross(perp(thumb.nail, m), m).map((v) => -v) as V, r: thumb.r[k]!, k }; }),
  ].map((j) => { const u = norm(add(j.d0, j.d1)); let v = cross(u, j.ax); if (dot(v, sub(j.d0, j.d1)) < 0) v = v.map((q) => -q) as V; return { ...j, u, v }; });

  for (let i = 0; i < n; i++) {
    const p: V = [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!], g = gradient(f, ...p, 0.28), [t, ang] = armCoord(p);
    P.set([Math.round(p[0] * 100), Math.round(p[1] * 100), Math.round(p[2] * 100), 0], i * 4); Nn.set([g[0] * 32767, g[1] * 32767, g[2] * 32767, 0], i * 4);
    // skin weights: four largest
    skinWeights(field, p, w);
    const o = [...w.keys()].sort((a, b) => w[b]! - w[a]!).slice(0, 4), s = o.reduce((a, k) => a + w[k]!, 0) || 1; let rem = 255;
    o.forEach((k, m) => { J[i * 4 + m] = k; const q = m === 3 ? rem : Math.min(rem, Math.round((w[k]! / s) * 255)); W[i * 4 + m] = q; rem -= q; }); W[i * 4]! += rem > 0 && W[i * 4 + 3] === 0 ? rem : 0;
    // ambient occlusion against hand and rim
    const tx = norm(Math.abs(g[0]) < 0.8 ? cross(g, [1, 0, 0]) : cross(g, [0, 1, 0])), ty = cross(g, tx); let ao = 0;
    for (const d of dirs) { const q = add(add([g[0] * d[2], g[1] * d[2], g[2] * d[2]], tx, d[0]), ty, d[1]); let v = 1; for (const h of [1.4, 3.5, 8, 17]) v = Math.min(v, clamp(occ(p[0] + q[0] * h, p[1] + q[1] * h, p[2] + q[2] * h) / (h * 0.62))); ao += v; }
    ao /= dirs.length;
    // curvature: concave folds collect dirt
    const e = 1.1, curv = f(p[0] + g[0] * e, p[1] + g[1] * e, p[2] + g[2] * e) - e, lap = (() => { let m = 0; for (let q = 0; q < 6; q++) { const a = q * 1.047, u = add([tx[0] * Math.cos(a), tx[1] * Math.cos(a), tx[2] * Math.cos(a)], ty, Math.sin(a)); m += f(p[0] + u[0] * 1.5, p[1] + u[1] * 1.5, p[2] + u[2] * 1.5); } return m / 6; })();
    const concave = clamp(-lap * 2.2) + clamp(-curv * 3) * 0.3;
    // palmar side: fingers by their flexion plane, hand by the normal, forearm by angle
    let red = 0, crease = 0.5, cw = 0, palmar = x0(p, g, t, ang);
    for (const j of joints) {
      const q = sub(p, j.c), d = len(q); if (d > j.r * 2.6) continue;
      const u = dot(q, j.u), v = dot(q, j.v), dorsalK = smoothstep(0.1, 0.8, dot(g, j.v)) * smoothstep(-1, 4, v), k = dorsalK * smoothstep(j.r * 2, j.r * 0.7, d);
      red = Math.max(red, k * (j.ax === joints[12]!.ax ? 0.3 : j.k === 0 ? 0.55 : 0.8));
      const kw = k * (j.ax === joints[12]!.ax ? 0.14 : 1); if (j.k > 0 && kw > cw) { cw = kw; crease = clamp(0.5 + u / 24); }
    }
    for (const m of nails) { const tip = add(m.o, m.v, -5), d = len(sub(p, tip)); red = Math.max(red, 0.8 * smoothstep(15, 5, d)); }
    red = Math.max(red, palmar * 0.45 * smoothstep(70, 30, t));
    red = clamp(red + fbm(p[0] * 0.05, p[1] * 0.05 + side * 9, p[2] * 0.05, 3) * 0.28 + 0.06);
    // tan line: dorsal and outer surfaces have seen the sun, wrist under the watch and skin near the sleeve have not
    let tan = 1 - palmar * 0.85; tan *= smoothstep(CUFF_T + 4 + perlin(ang * 1.5, 3, side) * 7, CUFF_T - 26, t);
    if (side === 0) tan *= 1 - 0.9 * smoothstep(12.5, 9, Math.abs(t - WATCH_T - 1.2));
    // grime: nail folds, creases, fingertips
    let dirt = concave * 0.8 * smoothstep(-0.2, 0.3, fbm(p[0] * 0.09, p[1] * 0.09, p[2] * 0.09 + side * 5, 2) + 0.25);
    for (const m of nails) { const q = sub(p, m.o), a = -dot(q, m.u), l = dot(q, m.w), v = dot(q, m.v); if (Math.abs(v) < 5 && Math.abs(a) < 20) dirt = Math.max(dirt, 0.75 * Math.exp(-(((nailOutline(m, a, l) - 0.2) / 0.9) ** 2)) * smoothstep(-3, 1, a)); }
    if (t > CUFF_T - 14) ao *= 1 - 0.45 * smoothstep(CUFF_T - 14, CUFF_T + 4, t);
    col.set([ao * 255, red * 255, clamp(tan) * 255, clamp(dirt) * 255].map(Math.round), i * 4);
    inf.set([crease * 255, cw * 255, palmar * 255, clamp(field.vein(...p)) * 255].map(Math.round), i * 4);
  }
  function x0(p: V, g: V, t: number, ang: number): number {
    if (t > 12) return smoothstep(0.35, -0.75, Math.sin(ang)) * 0.75;
    let best = 1e9, k = 0; const all = [thumb, ...fingers];
    all.forEach((q, i) => { for (let s = 0; s < 3; s++) { const d = distSeg(p, q.j[s]!, q.j[s + 1]!) - q.r[s]!; if (d < best) { best = d; const u = norm(sub(q.j[s + 1]!, q.j[s]!)), nD = i === 0 ? perp(thumb.nail, u) : cross(u, fingers[i - 1]!.axis); k = smoothstep(0.15, -0.55, dot(g, nD)); } } });
    const h = smoothstep(0.1, -0.5, g[1]), m = smoothstep(-1, 3, best), wr = smoothstep(12, -12, t);
    return (k * (1 - m) + h * m) * wr + (1 - wr) * smoothstep(0.35, -0.75, Math.sin(ang)) * 0.75;
  }
  // forearm silhouette for the watch strap and the sleeve
  const prof: number[] = [];
  for (let i = 0; i < PROF.nt; i++) for (let k = 0; k < PROF.na; k++) { const t = PROF.t0 + i * PROF.dt, a = (k / PROF.na) * 360; let r = 70; for (let s = 0; s < 60; s++) { const d = f(...armPt(t, a, r)); if (d < 0.05) break; r -= d * 0.8; } prof.push(+r.toFixed(2)); }
  headers.push({ verts: n, index: idx.length, profile: prof });
  push(P); push(Nn); push(J); push(W); push(col); push(inf); push(new Uint16Array(idx)); log('done');
  const at = (t: number) => { const r = prof.slice(Math.round((t - PROF.t0) / PROF.dt) * PROF.na).slice(0, PROF.na); return `${(r[0]! + r[32]!).toFixed(0)}x${(r[16]! + r[48]!).toFixed(0)}`; };
  console.log('   section radial x dorsal at t=10,30,60,100,140,180,220:', [10, 30, 60, 100, 140, 180, 220].map(at).join(' '), 'forearm', foreLen.toFixed(0), 'dorsal', dorsal.map((v) => v.toFixed(2)).join(','));
}
const head = new TextEncoder().encode(JSON.stringify(headers)), pad = Math.ceil(head.length / 4) * 4, hb = new Uint8Array(8 + pad).fill(32); new DataView(hb.buffer).setUint32(0, MAGIC, true); new DataView(hb.buffer).setUint32(4, pad, true); hb.set(head, 8);
const out = resolve(import.meta.dirname, '../../../public/baked'); mkdirSync(out, { recursive: true });
const all = Buffer.concat([hb, ...chunks]); writeFileSync(`${out}/${name}.bin`, all); console.log(name, (all.length / 1024) | 0, 'KB');
