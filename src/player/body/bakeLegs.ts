/** Offline bake of the standing legs: `node src/player/body/bakeLegs.ts [--fast]` writes public/baked/legs.bin (same layout as body.bin). */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { clamp, smoothstep } from '../../core/noise.ts';
import { compact, gradient, largest, project, surfaceNets } from '../arms/mesher.ts';
import type { F } from '../arms/sdf.ts';
import { add, cross, dot, len, mul, norm, sub, type RV, type V } from '../arms/vec.ts';
import { BELT_Y, waistBase } from './field.ts';
import { buckle, cast, strip } from './strip.ts';
import { bootS, denimS, FOOT, HEM_Y, shirtS } from './stand.ts';
import { ANKLE_S, HIP_S, KNEE_S } from './standAnatomy.ts';
const fast = process.argv.includes('--fast'); await MeshoptSimplifier.ready;
const all: F = (x, y, z) => { let d = denimS(x, y, z); if (y < 60) d = Math.min(d, bootS(x, y, z)); if (y > 690) d = Math.min(d, shirtS(x, y, z)); return d; };
const DIRS: V[] = []; for (let i = 0; i < 14; i++) { const z = Math.sqrt((i + 0.5) / 14), r = Math.sqrt(1 - z * z), a = i * 2.39996; DIRS.push([r * Math.cos(a), r * Math.sin(a), z]); }
const frame = (g: RV): [V, V] => { const t = norm(Math.abs(g[0]) < 0.8 ? cross(g, [1, 0, 0]) : cross(g, [0, 1, 0])); return [t, cross(g, t)]; };
const ambient = (p: RV, g: RV, hs: number[]) => { const [t, u] = frame(g); let ao = 0; for (const d of DIRS) { const q = add(add(mul(g, d[2]), t, d[0]), u, d[1]); let v = 1; for (const h of hs) v = Math.min(v, clamp(all(p[0] + q[0] * h, p[1] + q[1] * h, p[2] + q[2] * h) / (h * 0.6))); ao += v; } return ao / DIRS.length; };
const curvature = (f: F, p: RV, g: RV, r: number) => { const [t, u] = frame(g); let m = 0; for (let q = 0; q < 6; q++) { const a = q * 1.047, k = add(mul(t, Math.cos(a) * r), u, Math.sin(a) * r); m += f(p[0] + k[0], p[1] + k[1], p[2] + k[2]); } return -m / 6; };
/** pelvis, thigh, shin, foot of the vertex's own side */
const weights = (p: V): number[] => {
  const ax = Math.abs(p[0]), y = p[1], z = p[2], hip = smoothstep(735, 560, y + (z > 520 ? (z - 520) * 0.5 : (z - 520) * -0.25)) * smoothstep(0, 46, ax + Math.max(0, 600 - y) * 0.6), knee = smoothstep(KNEE_S[1] + 62, KNEE_S[1] - 62, y);
  return [1 - hip, hip * (1 - knee), hip * knee, 0];
};
function build(name: string, f: F, lo: V, hi: V, h: number, target: number, whole: boolean, shade: (p: V, g: V) => { uv: [number, number]; a: number[]; w: number[]; b?: number[] }) {
  const t0 = performance.now(), H = fast ? h * 1.7 : h; let { pos, idx } = surfaceNets(f, lo, hi, H); project(f, pos); if (whole) idx = largest(idx, pos.length / 3); ({ pos, idx } = compact(pos, idx));
  const nor = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) nor.set(gradient(f, pos[i]!, pos[i + 1]!, pos[i + 2]!, H * 0.4), i);
  const s = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, nor, 3, [0.4, 0.4, 0.4], null, target * 3, 1, []); ({ pos, idx } = compact(pos, s[0])); const m = { name, pos: [...pos], nor: [] as number[], uv: [] as number[], a: [] as number[], w: [] as number[], b: [] as number[], idx: [...idx] };
  for (let i = 0; i < pos.length; i += 3) { const p: V = [pos[i]!, pos[i + 1]!, pos[i + 2]!], g = gradient(f, ...p, H * 0.35), q = shade(p, g); m.nor.push(...g); m.uv.push(...q.uv); m.a.push(...q.a); m.w.push(...q.w); m.b.push(...(q.b ?? [0, 0, 0, 0])); }
  console.log(name, idx.length / 3, 'tris', pos.length / 3, 'verts', ((performance.now() - t0) / 1000).toFixed(1) + 's'); return m;
}
const denim = build('denim', denimS, [-230, HEM_Y - 14, 330], [230, 772, 700], 2.8, 19000, true, (p, g) => {
  const cv = curvature(denimS, p, g, 8), ao = ambient(p, g, [6, 16, 40, 90]), c: V = [Math.sign(p[0] || 1) * 96, 0, 495], knee = smoothstep(95, 25, len(sub([Math.abs(p[0]), p[1], p[2]], [KNEE_S[0], KNEE_S[1] - 10, KNEE_S[2] - 60]))), seat = smoothstep(0.2, 0.9, g[2]) * smoothstep(540, 600, p[1]) * smoothstep(720, 680, p[1]), thigh = smoothstep(0.3, 1, -g[2]) * smoothstep(330, 420, p[1]) * smoothstep(620, 540, p[1]);
  return { uv: [(p[1] > 600 ? Math.atan2(p[0], -(p[2] - 505)) * 0.15 : Math.atan2(p[0] - c[0], -(p[2] - c[2])) * 0.075), (HIP_S[1] - p[1]) * 1e-3], a: [clamp(ao * 1.08), clamp(-cv * 0.1 + knee * 0.5 + seat * 0.35 + thigh * 0.3), clamp(cv * 0.25), clamp(smoothstep(-20, HEM_Y + 6, p[1]))], w: weights(p) };
});
const boots = build('leather', bootS, [-190, -252, 270], [190, -40, 590], 1.9, 10500, false, (p, g) => {
  const d0 = sub([Math.abs(p[0]), p[1], p[2]], FOOT.o), f = dot(d0, FOOT.f), h = d0[1], s = dot(d0, FOOT.s), cv = curvature(bootS, p, g, 3.5), ao = ambient(p, g, [3, 9, 24, 55]), toe = smoothstep(95, 165, f), sole = smoothstep(25, 23, h) * smoothstep(0.75, 0.3, g[1]), k = smoothstep(ANKLE_S[1] + 45, ANKLE_S[1] - 25, p[1]);
  return { uv: [f * 1e-3, s * 1e-3], a: [ao, clamp(-cv * 0.35 + toe * 0.55 * smoothstep(20, 50, h)), clamp(smoothstep(75, 22, h) * 0.75 + cv * 0.4), sole > 0.5 ? 0.25 : 0], w: [0, 0, 1 - k, k] };
});
const torsoW = (p: RV): number[] => { const s = smoothstep(735, 905, p[1]), br = 0.9 * smoothstep(760, 850, p[1]) * smoothstep(1110, 1000, p[1]) * smoothstep(500, 390, p[2]) * smoothstep(170, 110, Math.abs(p[0])); return [(1 - s) * (1 - br), s * (1 - br), 0, br]; };
const shirtM = build('shirt', shirtS, [-270, 712, 300], [270, 1215, 640], 2.8, 18500, true, (p, g) => {
  const cv = curvature(shirtS, p, g, 9), ao = ambient(p, g, [6, 16, 40, 90]); return { uv: [Math.atan2(p[0], -(p[2] - 488)) * 0.145, p[1] * 1e-3], a: [clamp(ao * 1.08), clamp(-cv * 0.16 + 0.35 * smoothstep(0.3, 1, g[1]) * smoothstep(1000, 1100, p[1])), 1, 0], w: torsoW(p), b: [smoothstep(150, 200, Math.abs(p[0])), 0, 0, 0] };
});
// a belt that goes all the way round; the seated one disappears into the lap
{
  const girdle: F = (x, y, z) => Math.min(shirtS(x, y, z), waistBase(x, y, z) - 2, denimS(x, y, z)), hips = () => [1, 0, 0, 0], path: V[] = [];
  for (let i = 0; i < 84; i++) { const a = (i / 84) * Math.PI * 2, d: V = [Math.sin(a), 0, -Math.cos(a)]; path.push(cast(girdle, [d[0] * 260, BELT_Y - 6 * Math.cos(a), 500 + d[2] * 230], [-d[0], 0, -d[2]])); }
  for (let it = 0; it < 4; it++) for (let i = 0; i < 84; i++) { const p = path[i]!, a = path[(i + 83) % 84]!, b = path[(i + 1) % 84]!; p[0] = p[0] * 0.5 + (a[0] + b[0]) * 0.25; p[2] = p[2] * 0.5 + (a[2] + b[2]) * 0.25; }
  for (const o of [strip(path, 16.5, 2.4, 0.5, hips, girdle, true), buckle(add(path[0]!, [0, 0, -3]), hips)]) { const base = boots.pos.length / 3; for (const k of ['pos', 'nor', 'uv', 'a', 'w', 'b'] as const) for (const v of o[k]) boots[k].push(v); for (const i of o.idx) boots.idx.push(i + base); }
}
const chunks: Uint8Array[] = [], push = (a: ArrayBufferView) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), n = new Uint8Array(Math.ceil(b.length / 4) * 4); n.set(b); chunks.push(n); }, header: { name: string; verts: number; index: number }[] = [];
for (const m of [denim, boots, shirtM]) {
  const n = m.pos.length / 3, P = new Int16Array(n * 4), Nr = new Int16Array(n * 4), u8 = (a: number[]) => Uint8Array.from(a, (v) => Math.round(clamp(v) * 255)), zero = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { P[i * 4 + k] = Math.round(m.pos[i * 3 + k]! * 20); Nr[i * 4 + k] = Math.round(clamp(m.nor[i * 3 + k]!, -1, 1) * 32767); }
  const W = u8(m.w); for (let i = 0; i < n; i++) { let s = 0, b = 0; for (let k = 0; k < 4; k++) { s += W[i * 4 + k]!; if (W[i * 4 + k]! > W[i * 4 + b]!) b = k; } W[i * 4 + b]! += 255 - s; }
  if (n > 65535) throw new Error('too many vertices'); header.push({ name: m.name, verts: n, index: m.idx.length }); push(P); push(Nr); push(new Float32Array(m.uv)); push(u8(m.a)); push(u8(m.b)); push(zero); push(W); push(Uint16Array.from(m.idx));
}
const h = new TextEncoder().encode(JSON.stringify(header)), pad = Math.ceil(h.length / 4) * 4, hb = new Uint8Array(4 + pad).fill(32); new DataView(hb.buffer).setUint32(0, pad, true); hb.set(h, 4);
const bin = Buffer.concat([hb, ...chunks]); writeFileSync(resolve(import.meta.dirname, '../../../public/baked/legs.bin'), bin); console.log('legs.bin', (bin.length / 1024) | 0, 'KB');
