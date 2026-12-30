/** Offline bake of the driver: `node src/player/body/bake.ts [--fast] [part ...]` writes public/baked/body.bin. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { clamp, fbm, perlin, smoothstep } from '../../core/noise.ts';
import type { F } from '../arms/sdf.ts';
import { compact, gradient, largest, project, surfaceNets } from '../arms/mesher.ts';
import { add, cross, dot, len, lerp, mul, norm, sub, type RV, type V } from '../arms/vec.ts';
import { ANKLE, BOOT, KNEE } from './anatomy.ts';
import { beardAt, BELT_Y, boot, denim, EYE, head, scalpAt, shirt, shirtBody, waistBase } from './field.ts';

const fast = process.argv.includes('--fast'); await MeshoptSimplifier.ready;
export interface Mesh { pos: number[]; nor: number[]; idx: number[]; uv: number[]; a: number[]; b: number[]; c: number[]; w: number[] }
const empty = (): Mesh => ({ pos: [], nor: [], idx: [], uv: [], a: [], b: [], c: [], w: [] });
const all: F = (x, y, z) => { let d = 1e9; if (y > 700) d = shirt(x, y, z); if (y < 790) d = Math.min(d, denim(x, y, z)); if (y < 540) d = Math.min(d, boot(x, y, z)); if (y > 1120) d = Math.min(d, head(x, y, z)); return d; };
const DIRS: V[] = []; for (let i = 0; i < 14; i++) { const z = Math.sqrt((i + 0.5) / 14), r = Math.sqrt(1 - z * z), a = i * 2.39996; DIRS.push([r * Math.cos(a), r * Math.sin(a), z]); }
function frame(g: RV): [V, V] { const t = norm(Math.abs(g[0]) < 0.8 ? cross(g, [1, 0, 0]) : cross(g, [0, 1, 0])); return [t, cross(g, t)]; }
function ambient(p: RV, g: RV, hs: readonly number[]) { const [t, u] = frame(g); let ao = 0; for (const d of DIRS) { const q = add(add(mul(g, d[2]), t, d[0]), u, d[1]); let v = 1; for (const h of hs) v = Math.min(v, clamp(all(p[0] + q[0] * h, p[1] + q[1] * h, p[2] + q[2] * h) / (h * 0.6))); ao += v; } return ao / DIRS.length; }
/** > 0 in a valley, < 0 on a crest (mm of offset at radius r) */
function curvature(f: F, p: RV, g: RV, r: number) { const [t, u] = frame(g); let m = 0; for (let q = 0; q < 6; q++) { const a = q * 1.047, k = add(mul(t, Math.cos(a) * r), u, Math.sin(a) * r); m += f(p[0] + k[0], p[1] + k[1], p[2] + k[2]); } return -m / 6; }

function build(name: string, f: F, lo: V, hi: V, h: number, target: number, shade: (p: V, g: V) => { uv: [number, number]; a: number[]; b?: number[]; c?: number[]; w: number[] }, pieces = 1): Mesh {
  const t0 = performance.now(), H = fast ? h * 1.6 : h; let { pos, idx } = surfaceNets(f, lo, hi, H); project(f, pos);
  if (pieces === 1) idx = largest(idx, pos.length / 3); ({ pos, idx } = compact(pos, idx));
  const nor = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) nor.set(gradient(f, pos[i]!, pos[i + 1]!, pos[i + 2]!, H * 0.4), i);
  const dense = idx.length / 3, s = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, nor, 3, [0.4, 0.4, 0.4], null, target * 3, 1, []); ({ pos, idx } = compact(pos, s[0]));
  const m = empty(); m.idx = [...idx];
  for (let i = 0; i < pos.length; i += 3) { const p: V = [pos[i]!, pos[i + 1]!, pos[i + 2]!], g = gradient(f, ...p, H * 0.35), q = shade(p, g); m.pos.push(...p); m.nor.push(...g); m.uv.push(...q.uv); m.a.push(...q.a); m.b.push(...(q.b ?? [0, 0, 0, 0])); m.c.push(...(q.c ?? [0, 0, 0, 0])); m.w.push(...q.w); }
  console.log(name, 'dense', dense, '->', idx.length / 3, 'tris', pos.length / 3, 'verts', ((performance.now() - t0) / 1000).toFixed(1) + 's'); return m;
}
function append(m: Mesh, o: Mesh) { const b = m.pos.length / 3; for (const k of ['pos', 'nor', 'uv', 'a', 'b', 'c', 'w'] as const) for (const v of o[k]) m[k].push(v); for (const i of o.idx) m.idx.push(i + b); }

const torsoW = (p: RV): number[] => { const s = smoothstep(735, 905, p[1]), br = 0.9 * smoothstep(760, 850, p[1]) * smoothstep(1110, 1000, p[1]) * smoothstep(500, 390, p[2]) * smoothstep(170, 110, Math.abs(p[0])); return [(1 - s) * (1 - br), s * (1 - br), 0, br]; };
const wind = (x: number, z: number, cz: number) => Math.atan2(x, -(z - cz));

const shirtM = build('shirt', shirt, [-270, 712, 300], [270, 1215, 640], 2.8, 18500, (p, g) => {
  const cv = curvature(shirt, p, g, 9), ao = ambient(p, g, [6, 16, 40, 90]), sleeve = smoothstep(150, 200, Math.abs(p[0]));
  return { uv: [wind(p[0], p[2], 488) * 0.145, p[1] * 1e-3], a: [clamp(ao * 1.08), clamp(-cv * 0.16 + 0.35 * smoothstep(0.3, 1, g[1]) * smoothstep(1000, 1100, p[1])), 1, 0], w: torsoW(p), b: [sleeve, 0, 0, 0] };
});
const denimM = build('denim', denim, [-430, 395, -180], [430, 872, 690], 2.8, 17500, (p, g) => {
  const cv = curvature(denim, p, g, 8), ao = ambient(p, g, [6, 16, 40, 90]), q: V = [Math.abs(p[0]), p[1], p[2]], kd = len(sub(q, add(KNEE, [0, 30, -30]))), sh = sub(ANKLE, KNEE), t2 = dot(sub(q, KNEE), sh) / dot(sh, sh);
  const knee = smoothstep(95, 25, kd), lap = smoothstep(0.2, 0.95, g[1]) * smoothstep(640, 700, p[1]) * smoothstep(420, 250, p[2]), hem = smoothstep(0.8, 0.93, t2);
  // u runs round the limb, v along it
  const c = t2 > 0 ? lerp(KNEE, ANKLE, t2) : lerp([92, 692, 500], KNEE, clamp(dot(sub(q, [92, 692, 500]), sub(KNEE, [92, 692, 500])) / dot(sub(KNEE, [92, 692, 500]), sub(KNEE, [92, 692, 500])))), r = sub(q, c), along = t2 > 0 ? 0.42 + t2 * 0.4 : len(sub(c, [92, 692, 500])) * 1e-3;
  return { uv: [(t2 > 0.02 ? Math.atan2(r[0], -r[2]) : Math.atan2(r[0], r[1])) * 0.075, along], a: [clamp(ao * 1.08), clamp(-cv * 0.2 + knee * 0.55 + lap * 0.42), clamp(cv * 0.25), clamp(hem)], w: [1, 0, 0, 0] };
});
const leatherM = build('boots', boot, [-430, 296, -300], [430, 520, 30], 1.9, 10000, (p, g) => {
  const d0 = sub([Math.abs(p[0]), p[1], p[2]], BOOT.o), f = dot(d0, BOOT.f), h = dot(d0, BOOT.u), s = dot(d0, BOOT.s), cv = curvature(boot, p, g, 3.5), ao = ambient(p, g, [3, 9, 24, 55]), toe = smoothstep(95, 165, f), sole = smoothstep(25, 23, h) * smoothstep(0.75, 0.3, g[1]);
  return { uv: [f * 1e-3, s * 1e-3], a: [ao, clamp(-cv * 0.35 + toe * 0.55 * smoothstep(20, 50, h)), clamp(smoothstep(75, 22, h) * 0.75 + cv * 0.4), sole > 0.5 ? 0.25 : 0], w: [1, 0, 0, 0] };
}, 2);

// ---- belt and braces: strips laid over the cloth ------------------------------------------------------
function strip(path: V[], half: number, thick: number, id: number, weights: (p: V) => number[], f: F, closed = false): Mesh {
  const m = empty(), n = path.length, R = 9, cols: V[][] = [], lifts: number[] = [], nr: V[] = [], side: V[] = [];
  for (let i = 0; i < n; i++) { const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)]!, b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!, t = norm(sub(b, a)); let g = gradient(f, ...path[i]!, 12); g = norm(add(g, t, -dot(g, t))); nr.push(g); side.push(cross(t, g)); }
  for (let i = 0; i < n; i++) { let l = -99; for (let k = -3; k <= 3; k++) { let p = add(path[i]!, side[i]!, (k / 3) * half); p = add(p, nr[i]!, 30); let t = 0; for (let q = 0; q < 40; q++) { const d = f(p[0], p[1], p[2]); if (d < 0.1 || t > 60) break; p = add(p, nr[i]!, -d * 0.8); t += d * 0.8; } l = Math.max(l, 30 - t); } lifts.push(l); }
  const at = (i: number) => (closed ? (i + 2 * n) % n : Math.min(n - 1, Math.max(0, i))), hi = lifts.map((_, i) => Math.max(...[-2, -1, 0, 1, 2].map((k) => lifts[at(i + k)]!))), sm = hi.map((_, i) => [-3, -2, -1, 0, 1, 2, 3].reduce((s, k) => s + hi[at(i + k)]!, 0) / 7);
  const sec: [number, number][] = [[-1, -0.6], [-1, 0.55], [-0.94, 1], [-0.5, 1.12], [0, 1.15], [0.5, 1.12], [0.94, 1], [1, 0.55], [1, -0.6]]; let v = 0;
  for (let i = 0; i < n + (closed ? 1 : 0); i++) { const k = at(i), col: V[] = []; if (i) v += len(sub(path[at(i)]!, path[at(i - 1)]!)); for (const [s, h] of sec) { const p = add(add(path[k]!, side[k]!, s * half), nr[k]!, sm[k]! + 0.4 + h * thick); col.push(p); const e = norm(add(mul(nr[k]!, Math.abs(s) > 0.97 ? 0.35 : 1), side[k]!, Math.abs(s) > 0.9 ? Math.sign(s) * 0.8 : s * 0.12)); m.pos.push(...p); m.nor.push(...e); m.uv.push(s * half * 1e-3, v * 1e-3); m.a.push(0.92, Math.abs(s) > 0.9 ? 0.6 : 0.15 + 0.2 * Math.max(0, perlin(v * 0.03, id * 9, 1)), 0.15, id); m.b.push(0, 0, 0, 0); m.c.push(0, 0, 0, 0); m.w.push(...weights(p)); } cols.push(col); }
  for (let i = 0; i + 1 < cols.length; i++) for (let j = 0; j + 1 < R; j++) { const a = i * R + j, tri = (x: number, y: number, z: number) => { const P = (q: number): V => [m.pos[q * 3]!, m.pos[q * 3 + 1]!, m.pos[q * 3 + 2]!], c = cross(sub(P(y), P(x)), sub(P(z), P(x))); if (c[0] * m.nor[x * 3]! + c[1] * m.nor[x * 3 + 1]! + c[2] * m.nor[x * 3 + 2]! > 0) m.idx.push(x, y, z); else m.idx.push(x, z, y); }; tri(a, a + 1, a + R); tri(a + 1, a + R + 1, a + R); }
  return m;
}
const girdle: F = (x, y, z) => { const j = denim(x, y, z), front = smoothstep(500, 400, z); return Math.min(shirt(x, y, z), waistBase(x, y, z) - 2, j + 40 * front) + clamp(-j * 3, 0, 26) * front; }; // over the jeans behind, sinking out of sight where the lap folds up
const cast = (f: F, o: V, d: V): V => { let p = o; for (let i = 0; i < 80; i++) { const v = f(p[0], p[1], p[2]); if (v < 0.1) break; p = add(p, d, v * 0.8); } return p; };
const belt: V[] = []; for (let i = 0; i < 84; i++) { const a = (i / 84) * Math.PI * 2, d: V = [Math.sin(a), 0, -Math.cos(a)]; belt.push(cast(girdle, [d[0] * 260, BELT_Y - 6 * Math.cos(a), 500 + d[2] * 230], [-d[0], 0, -d[2]])); }
append(leatherM, strip(belt, 16.5, 2.4, 0.5, torsoW, girdle, true));
for (const s of [-1, 1]) {
  const pts: V[] = []; const K: V[] = [[s * 84, 752, 300], [s * 88, 850, 290], [s * 86, 960, 300], [s * 80, 1060, 330], [s * 76, 1130, 400], [s * 74, 1170, 480], [s * 64, 1130, 590], [s * 44, 1050, 650], [s * 14, 955, 670], [s * -18, 870, 670], [s * -46, 800, 670], [s * -62, 750, 670]];
  for (let i = 0; i < 66; i++) { const u = (i / 65) * (K.length - 1), k = Math.min(K.length - 2, u | 0), g = lerp(K[k]!, K[k + 1]!, u - k), c: V = [g[0] * 0.75, Math.min(1040, Math.max(752, g[1])), 488], d = norm(sub(c, g)); pts.push(cast(shirtBody, add(g, d, -40), d)); }
  // relax the kinks out of the projected path
  for (let it = 0; it < 6; it++) for (let i = 1; i < 65; i++) pts[i] = lerp(pts[i]!, lerp(pts[i - 1]!, pts[i + 1]!, 0.5), 0.5);
  append(leatherM, strip(pts, 14.5, 1.1, 0.75, torsoW, shirtBody));
}
{ // buckle: rounded brass frame on the belt front
  const c = belt[0]!, m = empty(), N = 40, M = 8; for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2, sx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.5 * 25, sy = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.5 * 20.5, q: V = [c[0] + sx, c[1] + sy, c[2] - 7.5 + sx * sx * 0.004], o = norm([Math.cos(a), Math.sin(a), 0]); for (let j = 0; j <= M; j++) { const b = (j / M) * Math.PI * 2, n: V = [o[0] * Math.cos(b), o[1] * Math.cos(b), Math.sin(b)]; m.pos.push(...add(q, n, 2.3)); m.nor.push(...n); m.uv.push(0, 0); m.a.push(1, 0.5, 0.2, 1); m.b.push(0, 0, 0, 0); m.c.push(0, 0, 0, 0); m.w.push(...torsoW(q)); if (i < N && j < M) { const k = i * (M + 1) + j; m.idx.push(k, k + M + 1, k + 1, k + 1, k + M + 1, k + M + 2); } } }
  append(leatherM, m);
}

// ---- head -----------------------------------------------------------------------------------------------
const headM = build('head', head, [-110, 1108, 350], [110, 1402, 612], 1.35, 12000, (p, g) => {
  const [x, y, z] = p, ax = Math.abs(x), cv = curvature(head, p, g, 2), ao = ambient(p, g, [2.5, 7, 18, 42]), beard = beardAt(p), n = fbm(x * 0.04, y * 0.04, z * 0.04, 3);
  const nose = smoothstep(24, 8, len(sub(p, [0, 1293, 376]))), cheek = smoothstep(30, 10, len(sub([ax, y, z], [47, 1303, 410]))), ear = smoothstep(68, 78, ax) * smoothstep(1285, 1300, y), nape = smoothstep(500, 545, z) * smoothstep(1290, 1220, y), lips = smoothstep(1, -2, Math.abs(y - 1260.5) - 3.2 * Math.sqrt(Math.max(0, 1 - (ax / 19) ** 2))) * smoothstep(404, 396, z);
  const red = clamp(0.12 + nose * 0.6 + cheek * 0.5 + ear * 0.6 + nape * 0.5 + lips * 0.8 + n * 0.3), tan = clamp(0.95 - smoothstep(1185, 1150, y) * 0.5 + n * 0.2), dirt = clamp(cv * 0.5 - 0.1) * 0.55 * (1 - 0.8 * Math.max(beard, scalpAt(p)));
  // hair roots: beard, sides and back of the head under the hat, brows, ear side
  const scalp = scalpAt(p), brow = smoothstep(6, 2.5, Math.abs(y - 1348 + (ax - 30) * 0.05 + (ax > 44 ? (ax - 44) * 0.45 : 0))) * smoothstep(8, 14, ax) * smoothstep(58, 48, ax) * smoothstep(440, 430, z);
  return { uv: [0, 0], a: [ao, red, tan, dirt], b: [0.5, 0, 0, 0], c: [0, clamp(scalp), clamp(brow), clamp(Math.max(beard, scalp * 0.75, brow * 0.55))], w: (() => { const h = smoothstep(1160, 1245, y); return [0, 1 - h, h, 0]; })() };
});
for (const s of [-1, 1]) { // eyeballs behind the lids, gaze a little down the row
  const m = empty(), c: V = [s * EYE[0], EYE[1], EYE[2]], gz = norm([0, -0.16, -1]), gx = norm(cross(gz, [0, 1, 0])), gy = cross(gx, gz), N = 12, M = 18;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const t = (i / N) * 1.35, a = (j / M) * Math.PI * 2, n = add(add(mul(gz, Math.cos(t)), gx, Math.sin(t) * Math.cos(a)), gy, Math.sin(t) * Math.sin(a)); m.pos.push(...add(c, n, 12.9)); m.nor.push(...n); m.uv.push(0, 0); m.a.push(0.55, 0, 0, 0); m.b.push(0.5, 0, 0, 0); m.c.push(0.25, t / 1.35, 0, 0); m.w.push(0, 0, 1, 0); if (i < N && j < M) { const k = i * (M + 1) + j; const tri = (x: number, y: number, z: number) => m.idx.push(x, y, z); tri(k, k + 1, k + M + 1); tri(k + 1, k + M + 2, k + M + 1); } }
  const P = (q: number): V => [m.pos[q * 3]!, m.pos[q * 3 + 1]!, m.pos[q * 3 + 2]!], q = 5 * (M + 1) + 3, n = cross(sub(P(q + 1), P(q)), sub(P(q + M + 1), P(q))); if (dot(n, sub(P(q), c)) < 0) for (let i = 0; i < m.idx.length; i += 3) { const t = m.idx[i + 1]!; m.idx[i + 1] = m.idx[i + 2]!; m.idx[i + 2] = t; }
  append(headM, m);
}

// ---- write ------------------------------------------------------------------------------------------------
const chunks: Uint8Array[] = [], push = (a: ArrayBufferView) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), n = new Uint8Array(Math.ceil(b.length / 4) * 4); n.set(b); chunks.push(n); }, header: { name: string; verts: number; index: number }[] = [];
for (const [name, m] of [['shirt', shirtM], ['denim', denimM], ['leather', leatherM], ['head', headM]] as const) {
  const n = m.pos.length / 3, P = new Int16Array(n * 4), N = new Int16Array(n * 4), UV = new Float32Array(m.uv), u8 = (a: number[]) => Uint8Array.from(a, (v) => Math.round(clamp(v) * 255));
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { P[i * 4 + k] = Math.round(m.pos[i * 3 + k]! * 20); N[i * 4 + k] = Math.round(clamp(m.nor[i * 3 + k]!, -1, 1) * 32767); } }
  const W = u8(m.w); for (let i = 0; i < n; i++) { let s = 0, b = 0; for (let k = 0; k < 4; k++) { s += W[i * 4 + k]!; if (W[i * 4 + k]! > W[i * 4 + b]!) b = k; } W[i * 4 + b]! += 255 - s; }
  if (n > 65535) throw new Error('too many vertices'); header.push({ name, verts: n, index: m.idx.length }); push(P); push(N); push(UV); push(u8(m.a)); push(u8(m.b)); push(u8(m.c)); push(W); push(Uint16Array.from(m.idx)); console.log(name, m.idx.length / 3);
}
const h = new TextEncoder().encode(JSON.stringify(header)), pad = Math.ceil(h.length / 4) * 4, hb = new Uint8Array(4 + pad).fill(32); new DataView(hb.buffer).setUint32(0, pad, true); hb.set(h, 4);
const out = resolve(import.meta.dirname, '../../../public/baked'); mkdirSync(out, { recursive: true }); const bin = Buffer.concat([hb, ...chunks]); writeFileSync(`${out}/body.bin`, bin); console.log('body.bin', (bin.length / 1024) | 0, 'KB');
