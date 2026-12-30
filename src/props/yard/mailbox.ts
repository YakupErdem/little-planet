/** Rural wooden mailbox on a leaning post: board sides, gabled roof, door hanging ajar on leather hinges, tin flag, brushed-on number. Door toward -Z. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import { Rng } from '../../core/rng.ts';
import { perlin, smoothstep } from '../../core/noise.ts';
import { at, extrude, setAux, type Geo, type P3, type P4 } from '../../geo/builders.ts';
import { dress, lerp, mesh, pipe, plank, rgb, sheet, span, split, strap, turn, type RGB } from './kit.ts';
import { foliage, matte, steel, woodGrey, woodPainted } from './materials.ts';
import { blade, plant, SHAPES, stalk, tuft, vary } from './plants.ts';

export function createMailbox(): Asset {
  const rng = new Rng(17), post: Geo[] = [], box: Geo[] = [], metal: Geo[] = [], soft: Geo[] = [], leaf: Geo[] = [];
  const PY = 1.03, W = 0.205, D = 0.4, H = 0.17, T = 0.016, APEX = 0.098;
  // ---- post: square-sawn, split at the top, rotted and grass-stained at the foot; two hewn braces ----
  const foot = (y: number) => 0.95 * smoothstep(0.5, 0.14, y) + 0.15;
  const pg = plank(0.094, PY + 0.16, 0.088, { bevel: 0.011, segs: 14, rough: 0.004, twist: 0.05, seed: 3, ragged: 0.004, mid: 2 }), pa = pg.attributes.aux!; for (let i = 0; i < pa.count; i++) pa.setY(i, foot(pg.attributes.position!.getY(i)));
  post.push(at(pg, [0, -0.16, 0.02]));
  for (const s of [-1, 1]) post.push(span(plank(0.05, 0.27, 0.034, { bevel: 0.005, seed: 5 + s, rough: 0.002 }), [0, PY - 0.215, 0.02 + s * 0.04], [0, PY - 0.004, 0.02 + s * 0.176]));
  // ---- box, built around origin of its floor ----
  const B = (g: Geo) => box.push(at(g, [0, PY, 0.02])), bd = (w: number, len: number, d: number, a: P3, b: P3, seed: number, dirt = 0, roll = 0) => span(plank(w, len, d, { bevel: Math.min(0.0032, d * 0.25), seed, dirt, rough: 0.0011, bow: rng.range(-0.0012, 0.0012), ragged: 0.0015 }), a, b, roll);
  B(bd(W + 0.03, D + 0.05, 0.02, [0, 0.01, -D / 2 - 0.035], [0, 0.01, D / 2 + 0.015], 11, 0.25));
  for (const s of [-1, 1]) { // two boards a side with a drying gap
    B(bd(H * 0.52, D, T, [s * (W / 2 - T / 2), 0.02 + H * 0.26, -D / 2], [s * (W / 2 - T / 2), 0.02 + H * 0.26, D / 2], 21 + s, 0.12, Math.PI / 2));
    B(bd(H * 0.455, D - 0.004, T * 0.95, [s * (W / 2 - T / 2) + 0.0008, 0.02 + H * 0.765, -D / 2 + 0.002], [s * (W / 2 - T / 2) - 0.0006, 0.02 + H * 0.765, D / 2 - 0.002], 31 + s, 0.04, Math.PI / 2));
  }
  const gable = (y0: number, z: number, seed: number) => {
    const w = W / 2 - 0.0005, s = new THREE.Shape(); s.moveTo(-w, y0); s.lineTo(w, y0); s.lineTo(w, 0.02 + H); s.lineTo(0, 0.02 + H + APEX); s.lineTo(-w, 0.02 + H); s.closePath();
    const g = extrude(s, T, 0.0022, 2, 4); setAux(g, (_p, n): P4 => [Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)) < 0.95 ? 0.7 : 0, 0.08, seed, 0]); B(at(g, [0, 0, z]));
  };
  gable(0.02, D / 2 - T / 2, 0.37); gable(0.02 + H - 0.012, -D / 2 + T / 2, 0.71);
  const pitch = Math.atan2(APEX, W / 2), rl = 0.158;
  for (const s of [-1, 1]) for (const [k, n] of [[0.24, 0], [0.745, 1]] as const) { // roof boards, lower lapped under upper
    const c = Math.cos(pitch), sn = Math.sin(pitch), up = 0.0085 + (n ? 0 : 0.0075), x = s * (rl * k * c + sn * up * 0.6), y = 0.02 + H + APEX - rl * k * sn + c * up + 0.002, z0 = -D / 2 - 0.05 + rng.range(-0.006, 0.006), z1 = D / 2 + 0.036 + rng.range(-0.006, 0.006);
    const g = span(plank(n ? 0.092 : 0.088, z1 - z0, 0.012, { bevel: 0.003, seed: 41 + s * 3 + n, rough: 0.0012, bow: 0.001, ragged: 0.003 }), [0, 0, z0], [0, 0, z1]); B(at(at(g, [0, 0, 0], [0, 0, -s * pitch]), [x, y, 0]));
  }
  B(span(plank(0.03, D + 0.092, 0.011, { bevel: 0.003, seed: 55 }), [0, 0.02 + H + APEX + 0.0225, -D / 2 - 0.052], [0, 0.02 + H + APEX + 0.0215, D / 2 + 0.04]));
  // ---- door: two boards and a batten, hinged on its left (+X seen from outside is left), sagging open ----
  const dw = W - 0.012, dh = H - 0.018, door: Geo[] = [];
  door.push(at(plank(dw * 0.54, dh, T * 0.85, { bevel: 0.0028, seed: 61, rough: 0.001 }), [-dw * 0.27 - 0.0005, 0, 0]), at(plank(dw * 0.45, dh - 0.003, T * 0.85, { bevel: 0.0028, seed: 67, rough: 0.001 }), [-dw * 0.775, 0.001, 0]));
  door.push(at(span(plank(0.03, dw * 0.86, 0.009, { bevel: 0.0025, seed: 71 }), [-dw * 0.93, dh * 0.5, 0], [-dw * 0.07, dh * 0.5, 0]), [0, 0, 0.0112]));
  const hinge = new THREE.Matrix4().makeTranslation(W / 2 - 0.006, PY + 0.0285, 0.02 - D / 2 + T / 2 - 0.004).multiply(new THREE.Matrix4().makeRotationY(-0.52)).multiply(new THREE.Matrix4().makeRotationZ(-0.022));
  for (const g of door) box.push(g.applyMatrix4(hinge));
  const onDoor = (g: Geo) => g.applyMatrix4(hinge);
  soft.push(dress(onDoor(at(turn([[0, 0], [0.006, 0], [0.0055, 0.008], [0.011, 0.014], [0.0115, 0.02], [0.007, 0.0255], [0, 0.027]], 16), [-dw * 0.88, dh * 0.56, -T * 0.42], [-Math.PI / 2, 0, 0])), rgb(0x5b4630), [0.5, 0.2, 0.2, 0.45]));
  for (const y of [0.028, 0.118]) { soft.push(dress(onDoor(strap([[-0.052, y, -T * 0.46], [-0.02, y, -T * 0.5], [0.004, y, -T * 0.42]], [0, 1, 0], 0.024, 0.0026, 6)), rgb(0x3c2a1d), [0.4, 0.3, 0.6, 0.2])); for (const x of [-0.043, -0.026]) metal.push(dress(onDoor(at(turn([[0.0042, 0], [0.0035, 0.0014], [0, 0.0019]], 8), [x, y + (x > -0.03 ? 0.005 : -0.004), -T * 0.46 - 0.0016], [-Math.PI / 2, 0, 0])), [0.7, 0.7, 0.7], [0.4, 0.3, 0.2, 0])); }
  soft.push(dress(strap([[W / 2 + 0.0022, PY + 0.057, 0.02 - D / 2 + 0.005], [W / 2 + 0.002, PY + 0.057, 0.02 - D / 2 + 0.04]], [0, 1, 0], 0.024, 0.0026, 2), rgb(0x3c2a1d), [0.4, 0.3, 0.6, 0.2]), dress(strap([[W / 2 + 0.0022, PY + 0.147, 0.02 - D / 2 + 0.005], [W / 2 + 0.002, PY + 0.147, 0.02 - D / 2 + 0.04]], [0, 1, 0], 0.024, 0.0026, 2), rgb(0x3c2a1d), [0.4, 0.3, 0.6, 0.2]));
  // letters: one corner leaning out of the gap
  const env = (c: P3, w: number, h: number, r: P3, col: RGB) => soft.push(dress(at(sheet((u, v) => [(u - 0.5) * w, 0.006 * Math.sin(u * 2.6 + 0.4) * (0.4 + v), (v - 0.5) * h], 8, 6, 0.0011, 0.6, true), c, r), col, (p) => [0, 0.06 + 0.1 * Math.max(0, perlin(p.x * 20, p.y * 20, p.z * 20)), 0.3, 0.1]));
  env([-0.018, PY + 0.066, -0.158], 0.15, 0.105, [0.06, 0.5, -0.42], rgb(0xcfc4a8)); env([0.004, PY + 0.034, -0.115], 0.15, 0.105, [0.05, -0.1, -0.08], rgb(0xb9b6aa));
  // ---- tin flag on the right-hand side (+X) ----
  const fx = W / 2 + 0.006, fz = -0.03, fy = PY + 0.115, RED = rgb(0x8e2a1c);
  metal.push(dress(at(turn([[0, 0], [0.0085, 0], [0.008, 0.003], [0.005, 0.0055], [0, 0.0062]], 6, 0.3), [fx + 0.001, fy, fz], [0, 0, -Math.PI / 2]), [0.7, 0.7, 0.7], [0.5, 0.4, 0.2, 0]));
  const lean = 0.2, F = (u: number, v: number): P3 => { const l = v * 0.215 - 0.016, broad = l > 0.138 ? 1 : 0, w = broad ? 0.064 : 0.0135, x0 = -0.007, b = 0.0035 * Math.sin(l * 13 + u) + (broad ? 0.007 * u * u : 0), z = x0 + u * w; return [fx + 0.0035 + b, fy + Math.cos(lean) * l - Math.sin(lean) * z, fz + Math.sin(lean) * l + Math.cos(lean) * z]; };
  for (const [v0, v1, n] of [[0, 0.7155, 6], [0.7165, 1, 6]] as const) metal.push(dress(sheet((u, v) => F(u, lerp(v0, v1, v)), 5, n, 0.0014, 0.8), RED, (_p, no) => [Math.abs(no.x) < 0.6 ? 0.8 : 0.1, 0.05, 0.62, 1]));
  // ---- "17" brushed on by hand, mostly worn off; both sides and door ----
  const INK = rgb(0x26303a), brush = (pts: [number, number][], place: (x: number, y: number) => P3, n: P3, w: number) => {
    const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(...place(x, y))), false, 'catmullrom', 0.15), N = 14;
    const NV = new THREE.Vector3(...n); let run: number[][] = []; const flush = () => { if (run.length > 1) { const pos: number[] = [], idx: number[] = []; run.forEach((r) => pos.push(...r)); for (let i = 0; i + 1 < run.length; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a, a + 1, a + 3, a + 1, a + 4, a + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.setAttribute('normal', new THREE.Float32BufferAttribute(run.flatMap(() => [...n, ...n, ...n]), 3)); soft.push(dress(g, (p) => { const k = 0.7 + 0.9 * Math.max(0, perlin(p.x * 60, p.y * 90, p.z * 60) + 0.25); return [INK[0] * k + 0.02, INK[1] * k + 0.02, INK[2] * k + 0.018]; }, [0, 0.12, 0.1, 0.25])); } run = []; };
    for (let i = 0; i <= N * (pts.length - 1); i++) { const t = i / (N * (pts.length - 1)), p = c.getPointAt(t), S = c.getTangentAt(t).cross(NV).normalize(), wd = w * (0.8 + 0.35 * perlin(t * 6, pts[0]![0] * 9, 2) + 0.2 * Math.sin(t * Math.PI)); if (perlin(p.x * 34 + 3, p.y * 34, p.z * 34) > 0.34) { flush(); continue; } p.addScaledVector(NV, 0.0011); const e1 = 0.4 * perlin(t * 40, 1, n[0] * 5), e2 = 0.4 * perlin(t * 40, 7, n[0] * 5); run.push([...p.clone().addScaledVector(S, -wd * (0.5 + e1 * 0.3)).toArray(), ...p.toArray(), ...p.clone().addScaledVector(S, wd * (0.5 + e2 * 0.3)).toArray()]); } flush();
  };
  const ONE: [number, number][] = [[-0.62, 0.7], [-0.4, 1]], ONE2: [number, number][] = [[-0.4, 1.02], [-0.42, 0]], SEV: [number, number][] = [[0.02, 0.95], [0.66, 0.99]], SEV2: [number, number][] = [[0.66, 1], [0.4, 0.5], [0.27, -0.02]];
  for (const s of [-1, 1]) for (const st of [ONE, ONE2, SEV, SEV2]) brush(st, (x, y) => [s * (W / 2 + 0.0007), PY + 0.055 + y * 0.092, 0.075 - s * x * -0.085 * -1], [s, 0, 0], 0.0135);
  // ---- bindweed climbing the post, grass at its foot ----
  const GREEN: RGB = [0.055, 0.105, 0.022], vine: P3[] = []; for (let i = 0; i <= 26; i++) { const t = i / 26, a = t * 10.5 + 0.6, r = 0.063 + 0.012 * perlin(t * 9, 1, 1) + (1 - t) * 0.012; vine.push([Math.cos(a) * r, t * 0.74 - 0.02, 0.02 + Math.sin(a) * r]); }
  const vc = new THREE.CatmullRomCurve3(vine.map((p) => new THREE.Vector3(...p))); leaf.push(stalk(vine, (t) => lerp(0.0022, 0.0011, t), [0.07, 0.08, 0.03], [0, 0.002], 0.3, 5, 90));
  for (let i = 0; i < 27; i++) {
    const t = (i + rng.range(0.1, 0.7)) / 27, p = vc.getPointAt(t), a = Math.atan2(p.x, p.z - 0.02) + rng.range(-0.7, 0.7), L = lerp(0.052, 0.022, t) * rng.range(0.8, 1.2), pl = rng.range(0.012, 0.03), r = rng.next(), e: P3 = [p.x + Math.sin(a) * pl, p.y + 0.009, p.z + Math.cos(a) * pl];
    leaf.push(stalk([[p.x, p.y, p.z], [lerp(p.x, e[0], 0.5), p.y + 0.008, lerp(p.z, e[2], 0.5)], e], 0.0007, [0.08, 0.11, 0.03], [0, 0.006], r, 4, 3));
    const old = t < 0.25 && rng.next() < 0.5 ? rng.range(0.4, 0.9) : 0; leaf.push(dress(plant(blade({ len: L, width: L * 0.86, shape: SHAPES.heart, curl: rng.range(0.4, 1.1), fold: 0.22, nv: 6, seed: i }), e, a, rng.range(-0.75, 0.1), rng.range(-0.3, 0.3)), vary(GREEN, rng), [old, old * 0.5, r, 0.008]));
  }
  for (const t of [0.52, 0.8]) { const p = vc.getPointAt(t), a = Math.atan2(p.x, p.z - 0.02) + 0.5, g = turn([[0.0015, 0], [0.003, 0.012], [0.008, 0.024], [0.0195, 0.032], [0.0205, 0.0335]], 15, 0, (q, r, y) => [r * (1 + (y > 0.03 ? 0.06 * Math.cos(q * 5) : 0)), y]), u = g.attributes.uv!; for (let i = 0; i < u.count; i++) u.setX(i, 9); leaf.push(dress(span(g, [p.x + Math.sin(a) * 0.012, p.y + 0.005, p.z + Math.cos(a) * 0.012], [p.x + Math.sin(a), p.y + 0.75, p.z + Math.cos(a)]), (q) => (perlin(q.x * 40, q.y * 40, 1) > 2 ? [0.5, 0.3, 0.35] : [0.62, 0.58, 0.58]), [0, 0, 0.4, 0.006])); }
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28 + rng.range(-0.3, 0.3); leaf.push(...tuft(rng, [Math.cos(a) * 0.066, 0, 0.02 + Math.sin(a) * 0.063], 7, rng.range(0.12, 0.27), [0.06, 0.1, 0.022])); }
  const o = new THREE.Group(), lean3 = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.02, 0, 0.052)); o.name = 'mailbox';
  const tag = (gs: Geo[]) => gs.map((g) => g.applyMatrix4(lean3));
  o.add(mesh(tag(post), woodGrey()), mesh(tag(box), woodPainted()), mesh([...tag(metal).map((g) => g)], steel()), mesh(tag(soft), matte()), mesh(tag(leaf), foliage()));
  void split; void pipe;
  return { object: o, colliders: [{ x: 0, z: 0.02, r: 0.12, height: 1.35 }] };
}
