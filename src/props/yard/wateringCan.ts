/** Two-gallon galvanised watering can: soldered sheet body with a crescent hood, long curved spout and a brass-faced rose. Spout toward -Z. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import { Rng } from '../../core/rng.ts';
import { perlin, smoothstep } from '../../core/noise.ts';
import { at, type Geo, type P3, type P4 } from '../../geo/builders.ts';
import { dress, lerp, mesh, pipe, sheet, span, strap, TAU, turn, type RGB } from './kit.ts';
import { galvanised } from './materials.ts';

export function createWateringCan(): Asset {
  const rng = new Rng(41), parts: Geo[] = [], ZINC: RGB = [1, 1, 1], LEAD: RGB = [0.72, 0.72, 0.74], BRASS: RGB = [1.25, 0.86, 0.42];
  const low = (y: number) => 0.8 * smoothstep(0.07, 0, y);
  const put = (g: Geo, c: RGB = ZINC, wear = 0, dirt = 0) => { const r = rng.next() * 0.3; parts.push(dress(g, c, (p): P4 => [wear, Math.min(1, dirt + low(p.y)), r, 0])); };
  const R0 = 0.106, R1 = 0.1125, H = 0.262, rad = (y: number) => lerp(R0, R1, y / H);
  const DENTS = [[2.3, 0.13, 0.3, 0.045, 0.0125], [0.25, 0.07, 0.22, 0.03, 0.007], [3.9, 0.19, 0.25, 0.03, 0.006], [5.6, 0.12, 0.16, 0.022, 0.005]] as const;
  const dent = (a: number, r: number, y: number) => { let d = 0.0011 * perlin(Math.cos(a) * 2.5, y * 12, Math.sin(a) * 2.5); for (const [da, dy, wa, wy, k] of DENTS) { const q = Math.atan2(Math.sin(a - da), Math.cos(a - da)); d -= k * Math.exp(-((q / wa) ** 2) - (((y - dy) / wy) ** 2)); } return [r + d, y] as const; };
  // body: foot ring, swaged beads, wired rim, then the inside
  const prof: [number, number][] = [[0.02, 0.012], [R0 - 0.006, 0.0105], [R0 - 0.004, 0.001], [R0 - 0.001, 0], [R0 + 0.003, 0.001], [R0 + 0.0038, 0.005], [R0 + 0.0026, 0.0125], [R0 + 0.0002, 0.0145]];
  const bead = (y: number) => { for (const [d, h] of [[-0.0065, 0], [-0.0035, 0.0016], [0, 0.0027], [0.0035, 0.0016], [0.0065, 0]] as const) prof.push([rad(y + d) + h, y + d]); };
  prof.push([rad(0.025), 0.025]); bead(0.046); for (let i = 1; i < 8; i++) prof.push([rad(0.055 + i * 0.0185), 0.055 + i * 0.0185]); bead(0.216); prof.push([rad(0.24), 0.24], [R1, H - 0.006]);
  for (let i = 0; i <= 6; i++) { const a = -0.9 + (i / 6) * 3.6; prof.push([R1 + 0.0012 + Math.cos(a) * 0.0034, H + Math.sin(a) * 0.0034]); }
  prof.push([R1 - 0.002, H - 0.01], [rad(0.15) - 0.0014, 0.15], [R0 - 0.0014, 0.02], [R0 - 0.006, 0.0135], [0.001, 0.0135]);
  const body = turn(prof, 56, 0.7, dent), rr = rng.next() * 0.2;
  parts.push(dress(body, ZINC, (p, n) => { const r = Math.hypot(p.x, p.z), ins = p.y > 0.012 && (n.x * p.x + n.z * p.z < -0.2 * r || r < R0 - 0.01) ? 0.42 : 0, rim = smoothstep(0.012, 0, Math.abs(p.y - H)); return [Math.max(rim, p.y < 0.02 ? 1 : 0), Math.min(1, ins + low(p.y) + rim * 0.12), rr, 0]; }));
  // hood over the front half, folded lip along the chord
  put(sheet((u, v) => { const z = lerp(-R1, 0.004, Math.sin((v * Math.PI) / 2)), w = Math.sqrt(Math.max(0, R1 * R1 - z * z)), q = u * 2 - 1; return [q * w, H + 0.002 + 0.02 * (1 - q * q) * smoothstep(0, 0.75, v) ** 0.8 + 0.001 * perlin(q * 3, v * 3, 2), z]; }, 20, 14, 0.0011, 0.8, true), ZINC, 0, 0.05);
  put(pipe([...Array(13)].map((_, i): P3 => { const q = (i / 12) * 2 - 1; return [q * R1 * 0.998, H + 0.0025 + 0.02 * (1 - q * q), 0.005]; }), 0.0028, { radial: 8, segs: 24 }), ZINC, 0.8);
  // solder: side seam, spout collar, hood joint
  const lump = (t: number, a: number) => 1 + 0.25 * perlin(t * 14, Math.cos(a), 3);
  const sa = 1.15; put(pipe([0.016, 0.06, 0.12, 0.18, 0.25].map((y): P3 => { const [r] = dent(sa, rad(y), y); return [Math.cos(sa) * r, y, Math.sin(sa) * r]; }), (t, a) => 0.0034 * lump(t, a), { radial: 8, segs: 26, flat: 0.42, phase: Math.PI / 2 }), LEAD, 0.05);
  put(pipe([...Array(16)].map((_, i): P3 => { const a = Math.PI + (i / 15) * Math.PI; return [Math.cos(a) * R1, H + 0.0035, Math.sin(a) * R1]; }), (t, a) => 0.0026 * lump(t * 2, a), { radial: 6, segs: 40 }), LEAD, 0.1);
  // spout
  const sp: P3[] = [[0, 0.052, -0.088], [0, 0.07, -0.125], [0, 0.118, -0.185], [0, 0.195, -0.248], [0, 0.288, -0.302], [0, 0.352, -0.349], [0, 0.383, -0.39]], C = new THREE.CatmullRomCurve3(sp.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  put(pipe(C, (t, a) => lerp(0.0245, 0.0118, t ** 0.75) + 0.0085 * Math.exp(-t * 13) + 0.0005 * perlin(t * 9, Math.cos(a), 6), { radial: 16, segs: 32, caps: false }), ZINC, 0.05, 0);
  put(pipe([...Array(18)].map((_, i): P3 => { const a = (i / 18) * TAU, x = Math.cos(a) * 0.0335; return [x, 0.0605 + Math.sin(a) * 0.0385, -Math.sqrt(R0 * R0 - x * x) - 0.004]; }), (t, a) => 0.0036 * lump(t * 2, a), { closed: true, radial: 7, segs: 48 }), LEAD, 0.05, 0.2);
  put(pipe([...Array(16)].map((_, i): P3 => { const t = 0.05 + (i / 15) * 0.92, p = C.getPointAt(t), T = C.getTangentAt(t), r = lerp(0.0245, 0.0118, t ** 0.75) + 0.0085 * Math.exp(-t * 13) - 0.0006; return [p.x, p.y + T.z * r, p.z - T.y * r]; }), 0.0021, { radial: 6, segs: 30 }), LEAD, 0.05);
  const tip = C.getPointAt(1), T = C.getTangentAt(1), tp = (d: number, up = 0): P3 => [0, tip.y + T.y * d + up, tip.z + T.z * d];
  put(span(turn([[0.0128, -0.012], [0.0145, -0.012], [0.015, -0.009], [0.0142, 0.004], [0.0128, 0.004]], 20), tp(0), tp(1)), LEAD, 0.4);
  // brace from hood to spout
  const br = C.getPointAt(0.66); put(strap([[0, H + 0.013, -0.07], [0, H + 0.008, -0.1], [0, H + 0.006, -0.16], [0, br.y + 0.006, br.z + 0.02], [0, br.y + 0.02, br.z + 0.006]], [1, 0, 0], 0.013, 0.0022, 18), ZINC, 0.3);
  // rose, tipped upward, with drilled brass face
  const ro = new THREE.Vector3(0, 0.6, -0.8).normalize(), rb: P3 = tp(-0.006), re: P3 = [0, rb[1] + ro.y, rb[2] + ro.z], tr = (g: Geo) => span(g, rb, re);
  put(tr(turn([[0.0132, 0], [0.0152, 0], [0.0158, 0.012], [0.019, 0.026], [0.027, 0.042], [0.0385, 0.058], [0.0402, 0.0605], [0.0402, 0.0645], [0.0385, 0.0655]], 30, 0.7, (a, r, y) => [r * (1 + 0.03 * Math.exp(-((a - 2) ** 2) * 2) * (y > 0.04 ? -1.6 : 0)), y])), ZINC, 0.15);
  const dome = (r: number) => 0.0652 + 0.0075 * (1 - (r / 0.0385) ** 2);
  put(tr(turn([[0.0388, 0.0652], ...[0.034, 0.026, 0.017, 0.008, 0.0001].map((r): [number, number] => [r, dome(r)])], 30, 0)), BRASS, 0, 0.08);
  for (let i = 0; i < 74; i++) { const r = 0.0355 * Math.sqrt((i + 0.6) / 74), a = i * 2.39996, s = (0.0077 * 2 * r) / 0.0385 ** 2 * 1; put(tr(at(turn([[0, 0.0001], [0.00125, 0.0001], [0.0014, -0.0004]].reverse() as [number, number][], 5, 0), [Math.cos(a) * r, dome(r) + 0.0001, Math.sin(a) * r], [Math.sin(a) * s, 0, -Math.cos(a) * s])), [0.02, 0.018, 0.015], 0, 1); }
  // carrying handle over the top and the pouring handle behind, both flattened tube with riveted feet
  const tube = (t: number) => 0.0066 * (1 + 0.45 * smoothstep(0.08, 0, Math.min(t, 1 - t)));
  put(pipe([[0, H + 0.018, -0.052], [0, H + 0.055, -0.062], [0, H + 0.098, -0.035], [0, H + 0.112, 0.012], [0, H + 0.092, 0.066], [0, H + 0.035, 0.108], [0, H - 0.028, 0.1185]], (t) => tube(t), { radial: 9, segs: 30, flat: 0.8 }), ZINC, 0.25);
  put(pipe([[0, H - 0.012, 0.1185], [0, H - 0.004, 0.142], [0.002, H - 0.022, 0.176], [0.003, H - 0.075, 0.194], [0.002, H - 0.135, 0.175], [0, 0.088, 0.132], [0, 0.066, 0.1115]], (t) => tube(t), { radial: 9, segs: 30, flat: 0.8 }), ZINC, 0.25);
  for (const [y, z] of [[H - 0.026, 0.1262], [0.078, 0.1135]] as const) { put(strap([[0, y - 0.015, z - 0.006], [0, y, z - 0.0045], [0, y + 0.015, z - 0.006]], [1, 0, 0], 0.025, 0.0022, 6), ZINC, 0.4, 0.15); for (const x of [-0.0078, 0.0078]) put(at(turn([[0.004, 0], [0.0034, 0.0018], [0, 0.0025]], 9), [x, y, z - 0.001], [Math.PI / 2, 0, 0]), LEAD, 0.3); }
  const o = new THREE.Group(); o.name = 'wateringCan'; o.add(mesh(parts, galvanised()));
  return { object: o, colliders: [{ x: 0, z: -0.02, r: 0.15, height: 0.35 }] };
}
