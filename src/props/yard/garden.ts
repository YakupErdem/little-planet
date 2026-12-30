/**
 * Kitchen garden, 2.4 x 2.2 m. Five hand-ridged rows run along X: cabbages in front (-Z), carrots and onions, lettuce,
 * tomatoes on canes, and a bean teepee in the far right corner. Someone was here a minute ago: trowel, twine and basket are still out.
 */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import { Rng } from '../../core/rng.ts';
import { fbm, perlin, smoothstep, worley } from '../../core/noise.ts';
import { at, type Geo, type P3 } from '../../geo/builders.ts';
import { dress, lerp, lump, mesh, mixRgb, pipe, plank, rgb, sheet, span, split, TAU, turn, type RGB } from './kit.ts';
import { foliage, matte, soil, woodGrey } from './materials.ts';
import { blade, plant, SHAPES, stalk, tuft, vary } from './plants.ts';

const W = 2.4, D = 2.2, ROWS = [-0.84, -0.43, 0.0, 0.44, 0.84];

export function createGarden(): Asset {
  const rng = new Rng(2024), dirt: Geo[] = [], leaf: Geo[] = [], soft: Geo[] = [], wood: Geo[] = [];
  // ---- soil ----
  const ridge = (x: number, z: number) => { let h = 0; for (const [i, r] of ROWS.entries()) { const w = r + 0.035 * perlin(x * 1.6, i * 3.1, 2), d = (z - w) / 0.145; h = Math.max(h, Math.exp(-((d * d) ** 1.25)) * (0.1 + 0.022 * perlin(x * 2.4, i * 5.7, 8)) * smoothstep(1.17, 0.98, Math.abs(x))); } return h; };
  const ground = (x: number, z: number) => { const [f] = worley(x * 17, z * 17, 3), [f2] = worley(x * 38, z * 38, 9), edge = Math.min(W / 2 - Math.abs(x), D / 2 - Math.abs(z)); return 0.028 + ridge(x, z) + 0.016 * fbm(x * 5, z * 5, 1, 3) + 0.013 * (0.5 - f) + 0.006 * (0.5 - f2) - 0.085 * smoothstep(0.07, -0.02, edge); };
  {
    const nx = 92, nz = 84, pos: number[] = [], idx: number[] = []; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = (i / nx - 0.5) * W + 0.008 * perlin(i * 1.7, j * 1.7, 1), z = (j / nz - 0.5) * D + 0.008 * perlin(i * 1.7, j * 1.7, 5); pos.push(x, ground(x, z), z); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, c = a + nx + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    dirt.push(dress(g, [1, 1, 1], (p) => { const r = ridge(p.x, p.z) / 0.1; return [smoothstep(0.35, 1, r), smoothstep(0.35, 0, r) * 0.7, 0.3, 0]; }));
  }
  for (let i = 0; i < 60; i++) { // clods rolled off the ridges
    const x = rng.range(-1.14, 1.14), z = rng.range(-1.04, 1.04), r = rng.range(0.007, 0.019) * (rng.next() < 0.1 ? 1.6 : 1); if (ridge(x, z) > 0.085 && rng.next() < 0.6) continue;
    dirt.push(at(dress(lump([r * rng.range(0.9, 1.4), r * 0.8, r], i, 0.45, 2.2, 1, 0.12), [1, 1, 1], [rng.range(0.2, 1), rng.range(0, 0.3), rng.next(), 0]), [x, ground(x, z) + r * 0.25, z], [0, rng.next() * 6, 0]));
  }

  // ---- border: split logs laid end to end, held by stubs ----
  const edgeLog = (a: P3, b: P3, k: number) => { const L = Math.hypot(b[0] - a[0], b[2] - a[2]); wood.push(span(split(L, rng.range(0.085, 0.12), rng.range(0.07, 0.095), 3.3 + k * 1.31, { segs: 9, ragged: 0.012, wild: 1.6, bow: rng.range(-0.012, 0.012), dirt: () => 0.45 }), a, b, rng.next() * 6)); };
  const X = W / 2 + 0.015, Z = D / 2 + 0.015; let k = 0;
  for (const z of [-Z, Z]) { const cut = rng.range(-0.3, 0.3); edgeLog([-X - 0.05, 0.03, z + 0.015], [cut - 0.012, 0.033, z - 0.012], k++); edgeLog([cut + 0.015, 0.028, z + 0.01], [X + 0.03, 0.034, z - 0.01], k++); }
  for (const x of [-X, X]) { const cut = rng.range(-0.25, 0.25); edgeLog([x, 0.03, -Z + 0.07], [x + 0.01, 0.026, cut - 0.02], k++); if (x < 0) edgeLog([x - 0.012, 0.032, cut + 0.02], [x + 0.008, 0.03, Z - 0.07], k++); else edgeLog([x + 0.13, 0.024, cut + 0.09], [x + 0.02, 0.03, Z - 0.09], k++); }
  for (const [x, z] of [[-0.95, -Z - 0.06], [0.75, -Z - 0.06], [-X - 0.06, 0.5], [X + 0.065, -0.55], [0.4, Z + 0.06], [-0.8, Z + 0.06]] as const) wood.push(span(split(0.25, 0.036, 0.03, 20 + x * 3 + z, { segs: 3, ragged: 0.008, dirt: () => 0.4 }), [x, -0.12, z], [x + rng.range(-0.01, 0.01), 0.115, z * 1.004]));

  const flex = (y0: number, k: number) => (p: THREE.Vector3) => Math.max(0, p.y - y0) * k;
  // ---- cabbages: blue-green wrappers round a tight head ----
  const cabbage = (x: number, z: number, s: number) => {
    const y = ground(x, z) - 0.012, OUT: RGB = [0.082, 0.128, 0.078], IN: RGB = [0.165, 0.215, 0.09], a0 = rng.next() * TAU;
    for (let i = 0; i < 15; i++) { // open leaves, lowest first
      const t = i / 14, a = a0 + i * 2.39996, L = lerp(0.2, 0.135, t) * s * rng.range(0.9, 1.1), r = rng.next(), old = i < 2 ? rng.range(0.1, 0.5) : i < 4 ? rng.range(0, 0.18) : 0, base = 0.022 * s * (1 - t * 0.4);
      const g = blade({ len: L, width: L * rng.range(0.98, 1.16), shape: SHAPES.round, curl: lerp(1.05, -0.95, t ** 0.8), fold: 0.14, cup: lerp(0.35, 0.7, t), ruffle: 0.024 * s, ruffleFreq: 7, nu: 3, nv: 7, seed: i + x * 9 });
      leaf.push(dress(plant(g, [x + Math.sin(a) * base, y + 0.02 * s + t * 0.035 * s, z + Math.cos(a) * base], a, lerp(0.42, 1.28, t)), vary(mixRgb(OUT, IN, t * t * 0.7), rng, 0.12), (p) => [old, old * 0.45 + 0.04, r, Math.max(0, p.y - y) * 0.02]));
    }
    const hy = y + 0.088 * s, R = 0.071 * s; // head: overlapping spherical wraps with lifted margins
    for (let i = 0; i < 7; i++) {
      const a = a0 + i * 2.39996 + 1, rr = R * (1.03 - i * 0.018), cen = new THREE.Vector3(0, 0, 0), nu = 4, nv = 6, pos: number[] = [], uv: number[] = [], idx: number[] = []; void cen;
      for (let v = 0; v <= nv; v++) for (let u = -nu; u <= nu; u++) { const q = v / nv, th = lerp(2.5, 0.42 - i * 0.12, q), w = Math.sin(Math.PI * (0.12 + 0.8 * q)) * 1.35, ph = (u / nu) * w, lift = 1 + 0.05 * (Math.abs(u) / nu) ** 3 + 0.05 * q ** 6 + 0.012 * perlin(u * 0.9, v * 0.8, i); pos.push(Math.sin(ph) * Math.sin(th) * rr * lift, Math.cos(th) * rr * 0.92 * lift, Math.cos(ph) * Math.sin(th) * rr * lift); uv.push(u / nu, q); }
      for (let v = 0; v < nv; v++) for (let u = 0; u < nu * 2; u++) { const b = v * (nu * 2 + 1) + u, c = b + nu * 2 + 1; idx.push(b, b + 1, c, b + 1, c + 1, c); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); leaf.push(dress(at(g, [x, hy, z], [0, a, 0]), vary(mixRgb(IN, [0.24, 0.29, 0.13], i / 7), rng, 0.08), [0, 0.02, rng.next(), 0.001]));
    }
  };
  for (const [x, s] of [[-0.97, 1.05], [-0.55, 0.92], [-0.1, 1.12], [0.78, 0.78]] as const) cabbage(x, ROWS[0]! + rng.range(-0.03, 0.03), s); // one was cut: stump left at x=.36
  { const x = 0.35, z = ROWS[0]!, y = ground(x, z); leaf.push(stalk([[x, y - 0.02, z], [x + 0.004, y + 0.035, z]], 0.016, [0.24, 0.25, 0.14], [0, 0], 0.4, 9, 2)); for (let i = 0; i < 5; i++) { const a = i * 1.35, L = 0.16; leaf.push(dress(plant(blade({ len: L, width: L * 0.95, shape: SHAPES.round, curl: 0.9, cup: 0.3, ruffle: 0.02, ruffleFreq: 7, nu: 3, nv: 7, seed: i }), [x, y + 0.012, z], a, 0.35), vary([0.08, 0.12, 0.06], rng), [rng.range(0.1, 0.45), 0.25, rng.next(), 0.001])); } }

  // ---- lettuce: loose, ruffled rosettes; some reddish, one bolted small ----
  const lettuce = (x: number, z: number, s: number, red: number) => {
    const y = ground(x, z) - 0.008, a0 = rng.next() * TAU; for (let i = 0; i < 17; i++) { const t = i / 16, a = a0 + i * 2.39996, L = lerp(0.135, 0.075, t) * s * rng.range(0.88, 1.12), r = rng.next(), c = mixRgb(mixRgb([0.125, 0.205, 0.03], [0.24, 0.32, 0.06], t), [0.12, 0.035, 0.03], red * (1 - t * 0.7)); leaf.push(dress(plant(blade({ len: L, width: L * 0.95, shape: SHAPES.round, curl: lerp(0.95, -0.35, t), fold: 0.1, cup: 0.3, ruffle: 0.038 * s, ruffleFreq: 11, nu: 3, nv: 7, seed: i * 1.7 + x * 5 }), [x + Math.sin(a) * 0.008, y + t * 0.02, z + Math.cos(a) * 0.008], a, lerp(0.3, 1.35, t)), vary(c, rng, 0.12), [i < 2 ? 0.45 : 0, 0.04, r, 0.004])); }
  };
  for (const [x, s, r] of [[-1.0, 1.0, 0], [-0.7, 1.12, 0.75], [-0.4, 0.85, 0], [-0.12, 1.05, 0.7], [0.44, 0.62, 0]] as const) lettuce(x, ROWS[2]! + rng.range(-0.025, 0.025), s, r);

  // ---- carrots (left) and onions (right) ----
  for (let i = 0; i < 9; i++) {
    const x = -1.06 + i * 0.118 + rng.range(-0.02, 0.02), z = ROWS[1]! + rng.range(-0.025, 0.025), y = ground(x, z); if (i === 5) continue; // pulled
    if (i % 3 === 0) soft.push(dress(at(turn([[0.0135, -0.02], [0.0145, 0.0], [0.012, 0.007], [0.004, 0.009], [0, 0.0085]], 12, 0), [x, y, z]), rgb(0xb8561c), [0.1, 0.45, rng.next(), 0.25]));
    for (let f = 0; f < 6; f++) {
      const a = rng.next() * TAU, H = rng.range(0.15, 0.25), out = rng.range(0.035, 0.11), r = rng.next(), old = rng.next() < 0.14 ? 0.7 : 0, P: P3[] = [[x, y, z], [x + Math.sin(a) * out * 0.25, y + H * 0.45, z + Math.cos(a) * out * 0.25], [x + Math.sin(a) * out, y + H * 0.92, z + Math.cos(a) * out]]; leaf.push(stalk(P, (t) => lerp(0.0019, 0.0006, t), [0.1, 0.15, 0.035], [0, 0.035], r, 4, 5));
      const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...P[0]!), new THREE.Vector3(...P[1]!), new THREE.Vector3(...P[2]!));
      for (let q = 0; q < 7; q++) for (const s of [-1, 1]) { const t = 0.36 + (q / 7) * 0.64, p = c.getPoint(t), L = 0.042 * (1.05 - t) + 0.014; leaf.push(dress(plant(blade({ len: L, width: L * 0.62, nu: 1, nv: 3, shape: (v) => 0.25 + 0.75 * Math.abs(((v * 3) % 1) - 0.25) * (1.15 - v), curl: 0.5, fold: 0.25, seed: q }), [p.x, p.y, p.z], a + s * 0.95, 0.75 + rng.range(-0.35, 0.35), s * 0.4), vary([0.07, 0.125, 0.022], rng, 0.22), [old, 0, r, t * 0.035])); }
    }
  }
  for (let i = 0; i < 8; i++) {
    const x = 0.14 + i * 0.128 + rng.range(-0.015, 0.015), z = ROWS[1]! + rng.range(-0.03, 0.03), y = ground(x, z); if (i === 3) continue;
    soft.push(dress(at(turn([[0.02, -0.02], [0.0265, -0.004], [0.024, 0.01], [0.012, 0.022], [0.007, 0.03]], 14, 0), [x, y - 0.002, z]), (p) => mixRgb(rgb(0xa5622a), rgb(0x8a8a4a), smoothstep(y + 0.008, y + 0.028, p.y)), [0.1, 0.25, rng.next(), 0.5]));
    for (let f = 0; f < 6; f++) { const a = rng.next() * TAU, H = rng.range(0.2, 0.34), flop = rng.next() < 0.28, o = flop ? 0.16 : rng.range(0.03, 0.08), r = rng.next(); leaf.push(stalk(flop ? [[x, y + 0.02, z], [x + Math.sin(a) * 0.03, y + H * 0.55, z + Math.cos(a) * 0.03], [x + Math.sin(a) * o * 0.62, y + H * 0.6, z + Math.cos(a) * o * 0.62], [x + Math.sin(a) * o, y + H * 0.24, z + Math.cos(a) * o]] : [[x, y + 0.02, z], [x + Math.sin(a) * o * 0.35, y + H * 0.5, z + Math.cos(a) * o * 0.35], [x + Math.sin(a) * o, y + H, z + Math.cos(a) * o]], (t) => 0.0048 * (1 - 0.86 * t * t), flop ? [0.16, 0.18, 0.045] : vary([0.08, 0.14, 0.055], rng, 0.12), [0, 0.03], r, 5, 7)); }
  }

  // ---- tomatoes tied to canes ----
  const cane = (a: P3, b: P3, r = 0.0068) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.round(L / 0.2), c = rgb(0xa58c58), g = pipe([[0, 0, 0], [0.004 * Math.sin(L * 9), L * 0.5, 0.005], [0, L, 0]], (t) => { const q = Math.abs(((t * n + 0.3) % 1) - 0.5) * L / n; return r * (1 - 0.22 * t) * (1 + 0.2 * smoothstep(0.012, 0.0, q)); }, { radial: 6, segs: n * 5 }); soft.push(span(dress(g, (p) => { const q = Math.abs((((p.y / L) * n + 0.3) % 1) - 0.5) * L / n, k = 0.8 + 0.35 * perlin(p.y * 8, L, 1) - 0.4 * smoothstep(0.014, 0.004, q); return [c[0] * k, c[1] * k, c[2] * k]; }, [0.12, 0.1, rng.next(), 0.4]), a, b)); };
  const TOM = [rgb(0x9f1d0f), rgb(0xb63a12), rgb(0xb8791f), rgb(0x7f8f35), rgb(0x55762c)];
  const tomato = (g: P3, r: number, ripe: number) => { const q = turn([[0.0005, -0.86], [0.42, -0.8], [0.78, -0.56], [0.99, -0.12], [0.97, 0.28], [0.76, 0.6], [0.42, 0.74], [0.16, 0.7], [0.0005, 0.62]].map(([a, b]) => [a! * r, b! * r] as [number, number]), 11, 0, (a, rr, y) => [rr * (1 + 0.035 * Math.cos(a * 5 + ripe * 9) * (y > 0 ? 1.4 : 0.5)), y]), i = Math.min(3.99, ripe * 4), c0 = TOM[Math.floor(i)]!, c1 = TOM[Math.floor(i) + 1]!; soft.push(dress(at(q, g, [rng.range(-0.3, 0.3), rng.next() * 6, rng.range(-0.3, 0.3)]), (p) => mixRgb(mixRgb(c0, c1, i % 1), TOM[3]!, 0.55 * smoothstep(g[1] + r * 0.2, g[1] + r * 0.75, p.y) * (ripe < 0.7 ? 1 : 0)), [0, 0.02, rng.next(), 0.95]));
    for (let s = 0; s < 5; s++) leaf.push(dress(plant(blade({ len: r * 0.78, width: r * 0.26, nu: 1, nv: 2, shape: SHAPES.lance, curl: 0.9 }), [g[0], g[1] + r * 0.66, g[2]], s * 1.257, 0.25), [0.07, 0.12, 0.025], [0, 0, 0.4, 0])); };
  const compound = (p: P3, a: number, L: number, pitch: number, old: number, fx: number) => {
    const r = rng.next(), droop = rng.range(0.6, 1.1), c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...p), new THREE.Vector3(p[0] + Math.sin(a) * L * 0.5, p[1] + Math.sin(pitch) * L * 0.62, p[2] + Math.cos(a) * L * 0.5), new THREE.Vector3(p[0] + Math.sin(a) * L * 0.95, p[1] + Math.sin(pitch) * L * 0.6 - droop * L * 0.42, p[2] + Math.cos(a) * L * 0.95)), G: RGB = [0.058, 0.105, 0.02];
    leaf.push(stalk([0, 0.33, 0.66, 1].map((t): P3 => c.getPoint(t).toArray() as P3), (t) => lerp(0.0023, 0.0009, t), [0.09, 0.14, 0.035], [fx * 0.4, fx], r, 4, 5));
    for (const [t, sides] of [[0.32, 2], [0.56, 2], [0.78, 2], [1, 1]] as const) for (let s = 0; s < sides; s++) { const q = c.getPoint(t), T = c.getTangent(t), l = L * (t === 1 ? 0.44 : t < 0.4 ? 0.3 : 0.38) * rng.range(0.85, 1.15), sd = s ? 1 : -1; leaf.push(dress(plant(blade({ len: l, width: l * 0.56, shape: SHAPES.toothed, curl: rng.range(0.35, 1.0), fold: 0.28, cup: -0.25, ruffle: 0.012, nu: 1, nv: 6, seed: r * 40 + t * 9 + s }), [q.x, q.y, q.z], a + (t === 1 ? 0 : sd * 1.05), Math.atan2(T.y, Math.hypot(T.x, T.z)) * 0.7 + rng.range(-0.15, 0.2), sd * 0.2), vary(G, rng, 0.2), [old, old * 0.55, r, fx * (0.7 + 0.5 * t)])); }
  };
  for (const [x, h] of [[-1.0, 1.22], [-0.56, 1.34], [-0.1, 1.14]] as const) {
    const z = ROWS[3]! + rng.range(-0.02, 0.02), y = ground(x, z), lx = rng.range(-0.05, 0.05), lz = rng.range(-0.04, 0.04), cy = (t: number, o = 0.017): P3 => [x + lx * t + Math.cos(t * 7 + x * 5) * o, y + t * h * 0.92, z + lz * t + Math.sin(t * 7 + x * 5) * o]; cane([x, y - 0.12, z], [x + lx * 1.12, y + h * 1.05, z + lz * 1.12]);
    leaf.push(stalk([0, 0.16, 0.33, 0.5, 0.67, 0.84, 1].map((t) => cy(t)), (t) => lerp(0.0068, 0.0026, t), [0.095, 0.135, 0.04], [0, 0.012], 0.3, 6, 18));
    for (let i = 0; i < 17; i++) { const t = 0.08 + (i / 17) * 0.91, old = i < 3 ? rng.range(0.75, 1.1) : i < 5 ? rng.range(0.15, 0.55) : 0; compound(cy(t, 0.02), i * 2.4 + x * 3, lerp(0.3, 0.15, t * t) * rng.range(0.88, 1.12), i < 3 ? -0.1 : 0.55, old, 0.014 + t * 0.014); }
    for (const [t, ripe] of [[0.24, 0.0], [0.42, 0.28], [0.6, 0.72], [0.76, 1]] as const) { const p = cy(t), a = rng.next() * TAU, o = 0.055, n = t > 0.7 ? 3 : 4, e: P3 = [p[0] + Math.sin(a) * o, p[1] - 0.045, p[2] + Math.cos(a) * o]; leaf.push(stalk([p, [p[0] + Math.sin(a) * o * 0.7, p[1] + 0.006, p[2] + Math.cos(a) * o * 0.7], e], 0.0021, [0.09, 0.135, 0.035], [0, 0.004], 0.2, 5, 6)); for (let q = 0; q < n; q++) { const r = lerp(0.032, 0.015, t) * rng.range(0.82, 1.12), b = a + q * 2.1; tomato([e[0] + Math.sin(b) * r * 0.95, e[1] - 0.012 - q * 0.021, e[2] + Math.cos(b) * r * 0.95], r, Math.min(1, Math.max(0, ripe + rng.range(-0.04, 0.24)))); } }
    for (const t of [0.3, 0.62, 0.88]) { const p = cy(t, 0.008), pts: P3[] = []; for (let q = 0; q < 10; q++) { const b = (q / 10) * TAU; pts.push([p[0] + Math.cos(b) * 0.017, p[1] + 0.004 * Math.sin(b * 2), p[2] + Math.sin(b) * 0.015]); } soft.push(dress(pipe(pts, 0.0018, { closed: true, radial: 5, segs: 18 }), rgb(0xa98f5f), [0, 0, 0.3, 0])); }
  }
  { const x = -0.98, z = ROWS[3]! - 0.2; tomato([x + 0.05, ground(x + 0.05, z) + 0.018, z], 0.024, 0.02); } // a windfall

  // ---- bean teepee ----
  {
    const cx = 0.74, cz = 0.62, H = 1.62, tie: P3 = [cx + 0.015, H - 0.2, cz - 0.01];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.35, R = 0.33, bx = cx + Math.cos(a) * R, bz = cz + Math.sin(a) * R, by = ground(bx, bz), top: P3 = [tie[0] - Math.cos(a) * R * 0.17 + Math.sin(a) * 0.018, H + rng.range(-0.05, 0.05), tie[2] - Math.sin(a) * R * 0.17 - Math.cos(a) * 0.018]; cane([bx, by - 0.1, bz], top, 0.0074); const vt = [1, 0.86, 0.97, 0.7, 0.92][i]!;
      const P = (t: number, o: number): P3 => { const q = t * vt, h = t * 26 + i; return [lerp(bx, top[0], q) + Math.cos(h) * o, lerp(by, top[1], q), lerp(bz, top[2], q) + Math.sin(h) * o]; }; leaf.push(stalk([...Array(34)].map((_, q) => P(q / 33, 0.0095)), (t) => lerp(0.0026, 0.0012, t), [0.085, 0.12, 0.035], [0, 0.004], 0.6, 4, 66));
      const n = Math.round(20 * vt); for (let q = 0; q < n; q++) {
        const t = 0.05 + (q / n) * 0.95, p = P(t, 0.01), b = a + rng.range(-1.7, 1.7), pl = rng.range(0.035, 0.085), S = lerp(0.108, 0.062, t) * rng.range(0.85, 1.15), r = rng.next(), old = t < 0.2 && rng.next() < 0.45 ? rng.range(0.5, 1) : 0, e: P3 = [p[0] + Math.cos(b) * pl, p[1] + 0.022, p[2] + Math.sin(b) * pl], yaw = Math.PI / 2 - b; leaf.push(stalk([p, [lerp(p[0], e[0], 0.5), p[1] + 0.024, lerp(p[2], e[2], 0.5)], e], 0.0011, [0.09, 0.14, 0.035], [0.002, 0.014], r, 3, 2));
        for (const s of [-1, 0, 1]) leaf.push(dress(plant(blade({ len: S * (s ? 0.88 : 1), width: S * 0.72, shape: SHAPES.heart, curl: rng.range(0.5, 1.0), fold: 0.2, nu: 1, nv: 5, seed: q + s }), e, yaw + s * 1.25, rng.range(-0.55, 0.05), s * 0.25), vary([0.055, 0.105, 0.02], rng, 0.2), [old, old * 0.5, r, 0.018]));
        if (q % 4 === 1 && t > 0.15 && t < 0.85) { const L = rng.range(0.08, 0.13), c = b + 1.2, f: P3 = [p[0] + Math.cos(c) * 0.03, p[1] - 0.004, p[2] + Math.sin(c) * 0.03]; leaf.push(stalk([p, f, [f[0] + 0.004, f[1] - L * 0.5, f[2] + 0.006], [f[0] + 0.012, f[1] - L, f[2]]], (u) => (u < 0.2 ? 0.0012 : 0.0042 * Math.sin(Math.PI * Math.min(1, (u - 0.12) / 0.89)) ** 0.5 + 0.0006), [0.105, 0.165, 0.045], [0, 0.012], r, 5, 9)); }
        if (q % 5 === 3) for (let w = 0; w < 4; w++) leaf.push(dress(plant(blade({ len: 0.012, width: 0.013, shape: SHAPES.round, nu: 1, nv: 3, cup: 0.6, curl: -0.4 }), [p[0] + Math.cos(b + 2) * 0.03, p[1] + 0.02 + w * 0.009, p[2] + Math.sin(b + 2) * 0.03], w * 2.2, 0.6), [0.36, 0.035, 0.022], [0, 0, r, 0.016]));
      }
    }
    for (let w = 0; w < 4; w++) { const pts: P3[] = []; for (let q = 0; q < 12; q++) { const b = (q / 12) * TAU; pts.push([tie[0] + Math.cos(b) * 0.036, tie[1] + (w - 1.5) * 0.006 + 0.008 * Math.sin(b * 2 + w), tie[2] + Math.sin(b) * 0.034]); } soft.push(dress(pipe(pts, 0.0026, { closed: true, radial: 5, segs: 24 }), rgb(0xa98f5f), [0, 0.1, 0.3, 0])); }
  }

  // ---- weeds in the gaps and along the logs ----
  for (let i = 0; i < 20; i++) { const e = rng.next() < 0.6, x = e ? rng.sign() * rng.range(1.12, 1.24) : rng.range(-1.05, 1.05), z = e ? rng.range(-1.05, 1.05) : (ROWS[rng.int(0, 3)]! + ROWS[1]! - ROWS[0]!) - 0.2 + rng.range(-0.06, 0.06); leaf.push(...tuft(rng, [x, ground(Math.min(1.15, Math.max(-1.15, x)), z), z], rng.int(4, 9), rng.range(0.06, 0.17), [0.065, 0.11, 0.024], 0.02)); }
  for (const [x, z, s] of [[0.62, -0.02, 1], [-0.3, -0.63, 0.7], [0.2, 0.24, 0.85], [1.04, -0.2, 0.8]] as const) { const y = ground(x, z); for (let i = 0; i < 9; i++) { const L = 0.085 * s * rng.range(0.7, 1.2); leaf.push(dress(plant(blade({ len: L, width: L * 0.28, shape: (v) => (0.3 + 0.8 * v) * (0.55 + 0.6 * Math.abs(((v * 4) % 1) - 0.4)) * (v > 0.9 ? (1 - v) * 9 : 1), curl: 0.7, fold: 0.2, nu: 1, nv: 9, seed: i }), [x, y + 0.002, z], i * 0.72 + s, rng.range(0.15, 0.5)), vary([0.06, 0.115, 0.02], rng), [0, 0.05, rng.next(), 0.004])); } }

  // ---- markers: split stake with a curling seed packet ----
  const PK = [[rgb(0x55762c), rgb(0x9fb06a)], [rgb(0xb8561c), rgb(0x6b8a3a)], [rgb(0x9f1d0f), rgb(0x55762c)]] as const;
  for (const [i, [x, z, a]] of ([[-1.12, ROWS[0]!, 0.15], [-1.13, ROWS[1]!, -0.2], [-1.13, ROWS[3]! - 0.02, 0.1]] as const).entries()) {
    const y = ground(x, z), m = new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.09, a, rng.range(-0.12, 0.12)))), put = (g: Geo) => g.applyMatrix4(m), [c0, c1] = PK[i]!, PAPER = rgb(0xc9bd9c);
    wood.push(put(at(plank(0.021, 0.36, 0.008, { bevel: 0.002, seed: 50 + i, dirt: 0.2, segs: 3 }), [0, -0.09, 0.0055])));
    soft.push(put(dress(sheet((u, v) => [(u - 0.5) * 0.082, 0.128 + v * 0.115, -0.001 - 0.007 * (2 * u - 1) ** 2 * (0.4 + v)], 9, 11, 0.0008, 0.7), (p) => { const u = p.x / 0.041, v = (p.y - 0.128) / 0.115, blob = Math.hypot(u * 0.9, (v - 0.4) * 2.1) + 0.12 * perlin(p.x * 60, p.y * 60, i), top = v > 0.76 && v < 0.93 && Math.abs(u) < 0.8 ? 1 : 0; if (p.z > 0.0005) return PAPER; let c = mixRgb(PAPER, c1, blob < 0.85 ? 0.8 : 0); if (blob < 0.52) c = c0; if (top) c = mixRgb(PAPER, c0, 0.65); const f = 0.35 + 0.3 * perlin(p.x * 30, p.y * 20, 3); return mixRgb(c, PAPER, f); }, [0.1, 0.15, 0.3 + i * 0.2, 0.15])));
  }
  // ---- trowel stabbed into the lettuce gap ----
  {
    const x = 0.17, z = ROWS[2]!, y = ground(x, z), m = new THREE.Matrix4().makeTranslation(x, y - 0.062, z).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.24, 0.5, -0.27))), put = (g: Geo) => soft.push(g.applyMatrix4(m)), STEEL: RGB = [0.12, 0.105, 0.092], RUST = rgb(0x6d3c20);
    put(dress(sheet((u, v) => { const q = u * 2 - 1, w = 0.036 * Math.min(1, Math.sin(Math.min(1, v * 1.5 + 0.08) * Math.PI / 2)) * (v > 0.9 ? 1 - (v - 0.9) * 4 : 1); return [q * w, v * 0.145, 0.013 * (1 - q * q) * (0.35 + 0.65 * v)]; }, 10, 14, 0.0016, 0.7), (p) => { const n = perlin(p.x * 50, p.y * 40, 3) + 0.4 * perlin(p.x * 140, p.y * 140, 1); return mixRgb(STEEL, RUST, smoothstep(0.02, 0.3, n + 0.5 * smoothstep(0.05, 0.13, p.y) - 0.1)); }, (p) => [0.15, 0.6 * smoothstep(0.1, 0.06, p.y), 0.3, 0.6]));
    put(dress(pipe([[0, 0.138, 0.011], [0, 0.158, 0.02], [0, 0.178, 0.006], [0, 0.205, 0.001]], 0.0045, { radial: 8, segs: 12 }), mixRgb(STEEL, RUST, 0.6), [0.1, 0.1, 0.5, 0.45]));
    put(dress(at(turn([[0.0085, 0], [0.0108, 0.001], [0.0108, 0.014], [0.0098, 0.016], [0.0115, 0.03], [0.0142, 0.062], [0.0125, 0.092], [0.0138, 0.112], [0.0115, 0.122], [0, 0.125]], 16), [0, 0.198, 0]), (p) => { const w = rgb(0x8c5a30), k = 0.85 + 0.3 * perlin(p.x * 200, p.y * 9, p.z * 200); return p.y < 0.213 ? [0.3, 0.24, 0.14] : [w[0] * k, w[1] * k, w[2] * k]; }, [0.25, 0.1, 0.7, 0.5]));
  }
  // ---- ball of twine on the front log, tail trailing off ----
  {
    const c: P3 = [0.62, 0.118, -Z - 0.0], R = 0.034, TW = rgb(0xb39763); soft.push(dress(at(lump([R * 0.93, R * 0.86, R * 0.93], 4, 0.03, 2, 2), c), [TW[0] * 0.55, TW[1] * 0.55, TW[2] * 0.55], [0, 0.2, 0.3, 0]));
    for (let w = 0; w < 22; w++) { const ax = new THREE.Vector3(perlin(w * 0.7, 1, 1) * 1.6, 1, perlin(w * 0.7, 5, 9) * 1.6 + 0.25 * Math.sin(w)).normalize(), u = new THREE.Vector3(1, 0, 0).cross(ax).normalize(), v = ax.clone().cross(u), off = ((w % 13) / 12 - 0.5) * R * 1.35, r = Math.sqrt(Math.max(1e-5, R * R - off * off)), pts: P3[] = []; for (let q = 0; q < 12; q++) { const a = (q / 12) * TAU; pts.push([c[0] + ax.x * off + (u.x * Math.cos(a) + v.x * Math.sin(a)) * r, c[1] + (ax.y * off + (u.y * Math.cos(a) + v.y * Math.sin(a)) * r) * 0.93, c[2] + ax.z * off + (u.z * Math.cos(a) + v.z * Math.sin(a)) * r]); } soft.push(dress(pipe(pts, 0.0019, { closed: true, radial: 3, segs: 16 }), vary(TW, rng, 0.14), [0.15, 0.05, rng.next(), 0])); }
    const ex = 0.5; soft.push(dress(pipe([[c[0] - 0.02, c[1] - 0.026, c[2] + 0.02], [0.57, 0.085, -Z + 0.05], [0.53, ground(0.53, -1.0) + 0.004, -1.0], [ex, ground(ex, -0.93) + 0.004, -0.93], [0.43, ground(0.43, -0.95) + 0.004, -0.95]], 0.0016, { radial: 4, segs: 26 }), TW, [0, 0.1, 0.4, 0]));
  }
  // ---- basket with the morning's picking, set on the path side ----
  {
    const bx = 0.93, bz = -0.2, y0 = ground(bx, bz) + 0.012, H = 0.125, N = 22, rows = 11, A = 0.165, B = 0.115, WK = rgb(0x94703f), prof = (h: number) => 0.74 + 0.26 * Math.sin(h * Math.PI * 0.55) ** 0.8, yaw = 0.5, cy = Math.cos(yaw), sy = Math.sin(yaw), w3 = (x: number, y: number, z: number): P3 => [bx + x * cy - z * sy, y0 + y + 0.06 * x * 0.4, bz + x * sy + z * cy];
    const wick = (g: Geo, d = 0) => soft.push(dress(g, ((k) => [WK[0] * k, WK[1] * k, WK[2] * k] as RGB)(rng.range(0.75, 1.25) * (1 - d)), [0.25, 0.12, rng.next(), 0.15]));
    for (let j = 0; j < rows; j++) { const h = (j + 0.5) / rows, k = prof(h); wick(pipe([...Array(N * 2)].map((_, i): P3 => { const a = (i / (N * 2)) * TAU, o = i % 2 ? 0 : ((i / 2 + j) % 2 ? 0.0032 : -0.0032); return w3(Math.cos(a) * (A * k + o), h * H, Math.sin(a) * (B * k + o)); }), 0.0052, { closed: true, segs: N * 2, radial: 4, flat: 0.8, phase: 0.785 })); }
    for (let i = 0; i < N; i++) { const a = (i / N) * TAU; wick(pipe([0, 0.5, 1].map((h): P3 => w3(Math.cos(a) * A * prof(h), h * H, Math.sin(a) * B * prof(h))), 0.0029, { radial: 5, segs: 3, caps: false }), 0.25); }
    for (const ph of [0, Math.PI]) wick(pipe([...Array(100)].map((_, i): P3 => { const a = (i / 100) * TAU, q = a * 20 + ph, k = prof(1); return w3(Math.cos(a) * (A * k + Math.cos(q) * 0.0052), H + 0.002 + Math.sin(q) * 0.0052, Math.sin(a) * (B * k + Math.cos(q) * 0.0052)); }), 0.0058, { closed: true, segs: 100, radial: 4 }));
    for (const o of [-1, 1]) wick(pipe([...Array(15)].map((_, i): P3 => { const a = (i / 14) * Math.PI, q = i * 1.4 + (o > 0 ? Math.PI : 0); return w3(Math.cos(q) * 0.005 + 0.008, H * 0.55 + Math.sin(a) * 0.185, Math.cos(a) * B * 1.0 + Math.sin(q) * 0.004); }), 0.0056, { radial: 6, segs: 46 }));
    soft.push(dress(at(turn([[0, 0], [A * 0.72, 0], [A * 0.72, 0.006], [0, 0.006]], 20, 0.6), [0, 0, 0], [0, 0, 0], [1, 1, B / A]).applyMatrix4(new THREE.Matrix4().makeTranslation(bx, y0, bz).multiply(new THREE.Matrix4().makeRotationY(-yaw))), [0.1, 0.07, 0.035], [0, 0.3, 0.2, 0]));
    for (const [x, y, z, r, k2] of [[-0.085, 0.062, 0.03, 0.036, 0.02], [-0.03, 0.06, -0.045, 0.034, 0.1], [-0.095, 0.058, -0.04, 0.031, 0.0], [-0.055, 0.108, -0.005, 0.034, 0.05], [0.0, 0.066, 0.045, 0.031, 0.3]] as const) tomato(w3(x, y, z), r, k2);
    for (let i = 0; i < 4; i++) { // carrots with their tops hanging over the rim
      const z = -0.05 + i * 0.031, p0 = w3(0.015 + i * 0.006, 0.072 + (i % 2) * 0.022, z), p1 = w3(0.148, 0.128 + (i % 2) * 0.012, z * 1.1), O = rgb(0xb9581b); soft.push(dress(pipe([p1, [lerp(p1[0], p0[0], 0.5), lerp(p1[1], p0[1], 0.5) + 0.004, lerp(p1[2], p0[2], 0.5)], p0], (t) => 0.0145 * (1 - 0.82 * t ** 1.5) * (1 + 0.04 * Math.sin(t * 60)), { radial: 10, segs: 22, round: 0.5 }), vary(O, rng, 0.12), [0.05, 0.3, rng.next(), 0.35]));
      for (let f = 0; f < 5; f++) { const a = -yaw + Math.PI / 2 + rng.range(-0.6, 0.6), L = rng.range(0.1, 0.17), tip: P3 = [p1[0] + Math.sin(a) * L * 0.8, p1[1] - L * 0.35, p1[2] + Math.cos(a) * L * 0.8]; leaf.push(stalk([p1, [p1[0] + Math.sin(a) * L * 0.42, p1[1] + 0.022, p1[2] + Math.cos(a) * L * 0.42], tip], 0.0014, [0.1, 0.15, 0.035], [0, 0.004], 0.3, 4, 4)); for (let q = 0; q < 5; q++) for (const s of [-1, 1]) { const t = 0.4 + q * 0.12; leaf.push(dress(plant(blade({ len: 0.026, width: 0.015, nu: 1, nv: 3, curl: 0.6, fold: 0.25 }), [lerp(p1[0], tip[0], t), lerp(p1[1], tip[1], t * t) + 0.012 * (1 - t), lerp(p1[2], tip[2], t)], a + s * 0.9, 0.1, s * 0.3), vary([0.07, 0.125, 0.024], rng), [0.12, 0, 0.4, 0.003])); } }
    }
  }
  const o = new THREE.Group(); o.name = 'garden'; o.add(mesh(dirt, soil()), mesh(leaf, foliage()), mesh(soft, matte()), mesh(wood, woodGrey()));
  return { object: o, colliders: [{ x: -0.5, z: 0, x2: 0.5, z2: 0, r: 1.12, height: 0.4 }] };

}
