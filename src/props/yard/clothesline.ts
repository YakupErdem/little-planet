/** Two T-posts, two sagging lines, and a wash drying on them. Line runs along X; cloth is simulated and shares the world's gusts. */
import * as THREE from 'three/webgpu';
import type { Asset, FrameInfo } from '../../core/asset.ts';
import { PLANET_RADIUS } from '../../core/constants.ts';
import { Rng } from '../../core/rng.ts';
import { perlin, smoothstep } from '../../core/noise.ts';
import { U } from '../../core/uniforms.ts';
import { gustAt } from '../../core/wind.ts';
import { type Geo, type P3 } from '../../geo/builders.ts';
import { ClothSolver } from './cloth.ts';
import { dress, helix, lerp, loft, mesh, pipe, plank, rgb, rrect, span, type RGB } from './kit.ts';
import { fabric, foliage, matte, woodGrey } from './materials.ts';
import { tuft } from './plants.ts';

const SPAN = 1.72, ARM = 0.36, STEP = 1 / 60;

export function createClothesline(): Asset {
  const rng = new Rng(8), wood: Geo[] = [], soft: Geo[] = [], leaf: Geo[] = [];
  // ---- posts lean toward each other under the load ----
  const heads: Record<string, P3> = {};
  for (const s of [-1, 1]) {
    const top: P3 = [s * (SPAN - 0.045), 1.98, s * 0.015], g = plank(0.092, 2.45, 0.088, { bevel: 0.011, segs: 16, rough: 0.0045, twist: 0.09 * s, seed: 71 + s, ragged: 0.006, mid: 2, bow: 0.008 }), a = g.attributes.aux!, P = g.attributes.position!;
    for (let i = 0; i < a.count; i++) a.setY(i, 0.9 * smoothstep(0.85, 0.42, P.getY(i))); wood.push(span(g, [s * (SPAN + 0.02), -0.46, 0], top));
    const y = 1.885 + s * 0.012, tilt = s * 0.018;
    wood.push(span(plank(0.075, 0.9, 0.045, { bevel: 0.007, segs: 7, rough: 0.003, seed: 81 + s, ragged: 0.004 }), [s * (SPAN + 0.012), y - tilt, -0.45], [s * (SPAN + 0.012), y + tilt, 0.45]));
    for (const z of [-1, 1]) wood.push(span(plank(0.04, 0.33, 0.026, { bevel: 0.004, seed: 91 + s * 2 + z, rough: 0.0015 }), [s * (SPAN + 0.024), y - 0.265, z * 0.035], [s * (SPAN + 0.024), y - 0.03, z * 0.265]));
    for (const z of [-1, 1]) { heads[`${s}${z}`] = [s * (SPAN - 0.012), y + 0.024 + tilt * z, z * ARM]; const q: P3 = [s * (SPAN + 0.012), y + tilt * z, z * ARM]; for (let k = 0; k < 3; k++) { const o = (k - 1) * 0.0085, pts: P3[] = []; for (const [x, yy] of rrect(0.054, 0.084, 0.012, 3, 0)) pts.push([q[0] + x, q[1] + yy, q[2] + o + yy * 0.05]); soft.push(rope(pipe(pts, 0.0042, { closed: true, radial: 5, segs: 16 }))); } soft.push(rope(pipe([[q[0] + s * 0.02, q[1] - 0.045, q[2] + 0.012], [q[0] + s * 0.03, q[1] - 0.09, q[2] + 0.02], [q[0] + s * 0.024, q[1] - 0.15, q[2] + 0.008]], (t) => 0.0038 * (1 + 0.5 * smoothstep(0.85, 1, t)), { radial: 6, segs: 10 }))); }
    for (let i = 0; i < 4; i++) { const a2 = i * 1.6 + s; leaf.push(...tuft(rng, [s * (SPAN + 0.02) + Math.cos(a2) * 0.065, -0.03, Math.sin(a2) * 0.065], 7, rng.range(0.18, 0.34), [0.055, 0.092, 0.02])); }
  }
  function rope(g: Geo): Geo { const c = rgb(0x9a8a6c); return dress(g, (p) => { const k = 0.8 + 0.4 * Math.sin(p.x * 900 + Math.atan2(p.y, p.z) * 2) * 0.5; return [c[0] * k, c[1] * k, c[2] * k]; }, [0.1, 0.12, 0.4, 0.05]); }

  // ---- lines: catenary-like sag plus a dip at every loaded peg ----
  const loads: { z: number; x: number; d: number }[] = [];
  const lineY = (x: number, z: number) => { const a = heads[`-1${z}`]!, b = heads[`1${z}`]!, t = (x - a[0]) / (b[0] - a[0]); let y = lerp(a[1], b[1], t) - 0.125 * 4 * t * (1 - t); for (const l of loads) if (l.z === z) { const w = Math.abs(x - l.x); y -= l.d * Math.max(0, 1 - w / 0.5) ** 2; } return y; };

  // ---- cloth pieces ----
  const S = new ClothSolver(1600, 6), index: number[] = [], src: number[] = [], off: number[] = [], cl: number[] = [], uvs: number[] = [], pegs: { x: number; z: number; drop: number; tilt: number }[] = [];
  const emit = (i: number, o: number, piece: number, edge: number, u: number, v: number) => { src.push(i); off.push(o); cl.push(S.rest[i * 2]!, S.rest[i * 2 + 1]!, piece, edge); uvs.push(u, v); return src.length - 1; };
  const quads = (id: number[][], flip: boolean) => { for (let r = 1; r < id.length; r++) for (let c = 1; c < id[r]!.length; c++) { const p = id[r - 1]![c - 1]!, q = id[r - 1]![c]!, s = id[r]![c - 1]!, a = id[r]![c]!, t = (r + c) % 2 ? [p, s, q, q, s, a] : [p, s, a, p, a, q]; if (flip) for (let k = 0; k < 6; k += 3) index.push(t[k]!, t[k + 2]!, t[k + 1]!); else index.push(...t); } };
  const flatPiece = (slot: number, kind: number, x0: number, z: number, w: number, h: number, nx: number, ny: number, at: number[], load: number, weight: number, slack: number) => {
    const grid: number[][] = [], cx = x0 + w / 2; for (const c of at) loads.push({ x: cx + (c / nx - 0.5) * w * slack, z, d: load / at.length });
    for (let r = 0; r <= ny; r++) { const row: number[] = []; for (let c = 0; c <= nx; c++) { const u = (c / nx) * w, v = (r / ny) * h; row.push(S.add(cx + (u - w / 2) * slack, 1.8 - v, z + 0.02 * Math.sin(c * 1.3) + 0.01 * r / ny * Math.sin(c * 0.7), u, v, slot)); } grid.push(row); }
    S.weight[slot] = weight; S.patch(grid); later.push(() => { for (const c of at) { const x = cx + (c / nx - 0.5) * w * slack; S.pin(grid[0]![c]!, x, lineY(x, z) - 0.001, z); pegs.push({ x, z, drop: 0.016, tilt: rng.range(-0.16, 0.16) }); } });
    quads(grid.map((row, r) => row.map((i, c) => emit(i, 0, kind, Math.min(c / nx * w, (1 - c / nx) * w, (r / ny) * h, (1 - r / ny) * h), c / nx, r / ny))), false);
  };
  const later: (() => void)[] = [];
  /** Hollow garment: both layers ride on one simulated mid-surface. */
  const shell = (kind: number, grid: number[][], puff: (r: number, c: number) => number, edge: (r: number, c: number) => number, uvf: (r: number, c: number) => [number, number]) => { for (const s of [1, -1]) quads(grid.map((row, r) => row.map((i, c) => { const [u, v] = uvf(r, c); return emit(i, s * puff(r, c), kind, edge(r, c), s > 0 ? u : u + (kind === 3 ? 1.01 : 0), v); })), s < 0); };

  flatPiece(0, 0, -1.5, -1, 1.38, 1.22, 24, 20, [0, 8, 16, 24], 0.075, 1, 0.93);
  flatPiece(1, 1, 0.62, 1, 0.8, 0.78, 16, 14, [0, 8, 16], 0.03, 1, 0.94);
  flatPiece(2, 2, 0.2, -1, 0.46, 0.66, 10, 13, [0, 10], 0.016, 1.15, 0.95);
  { // shirt, pegged at the shoulders so the sleeves hang free; collar leaves are laid over the front layer
    const nx = 10, ny = 13, H = 0.74, cx = 0.13, z = 1, body: number[][] = [], half = (v: number) => lerp(0.222, 0.262, smoothstep(0.0, 0.2, v)) + 0.012 * v;
    const put = (u: number, v: number) => S.add(cx + (u - 0.265) * 0.95, 1.8 - v, z + 0.018 * Math.sin(u * 20), u, v, 3);
    for (let r = 0; r <= ny; r++) { const row: number[] = []; for (let c = 0; c <= nx; c++) { const t = (c / nx) * 2 - 1, a = Math.abs(t), v = (r / ny) * H, k = r / ny; row.push(put(0.265 + t * half(v), v + (1 - k) * (0.055 * smoothstep(0.25, 1, a) + 0.03 * smoothstep(0.35, 0, a)) - k * 0.06 * smoothstep(0.55, 1, a))); } body.push(row); }
    const sleeves = [0, 1].map((k) => { const sx = k ? 1 : -1, g: number[][] = [[0, 1, 2, 3].map((r) => body[r]![k ? nx : 0]!)]; for (let r = 1; r <= 9; r++) { const row: number[] = [], t = r / 9; for (let c = 0; c <= 3; c++) { const w = lerp(0.165, 0.105, t) * (c / 3 - 0.5), ax = 0.72, ay = 0.7, L = t * 0.5; row.push(put(0.265 + sx * (0.245 + ax * L - ay * w), 0.135 + ay * L + ax * w)); } g.push(row); } return g; });
    S.patch(body, 0.08); for (const g of sleeves) S.patch(g, 0.12, 0.6); S.weight[3] = 1.5;
    const at = [2, 8], pos = at.map((c) => cx + ((c / nx) * 2 - 1) * half(0) * 0.95); for (const x of pos) loads.push({ x, z, d: 0.014 });
    later.push(() => at.forEach((c, k) => { const x = pos[k]!; S.pin(body[0]![c]!, x, lineY(x, z) - 0.001, z); pegs.push({ x, z, drop: 0.016, tilt: rng.range(-0.15, 0.15) }); }));
    const arch = (t: number) => Math.sqrt(Math.max(0, 1 - (t * 2 - 1) ** 2));
    shell(3, body, (r, c) => 0.003 + 0.024 * arch(c / nx) * smoothstep(-0.12, 0.3, r / ny), (r) => (1 - r / ny) * H, (r, c) => [c / nx, r / ny]);
    sleeves.forEach((g) => shell(3, g, (r, c) => (r ? 0.003 + 0.028 * arch(c / 3) : 0.004), (r) => (1 - r / 9) * 0.5, (r, c) => [c / 3 * 0.2, 0.9 + r / 90]));
    for (const s of [1, -1]) for (const [a, b, c, d] of [[3, 5, 4, 0.0], [5, 7, 6, 0.0]] as const) { const e = [emit(body[0]![a]!, s * 0.007, 3, 0.012, 0.5, 0), emit(body[1]![c]!, s * 0.026, 3, 0.012, 0.5, 0.05), emit(body[0]![b]!, s * 0.007, 3, 0.012 + d, 0.5, 0)]; if (s > 0) index.push(...e); }
  }
  for (const k of [0, 1]) { // socks, pegged by the cuff, heel and toe turned
    const x0 = 0.92 + k * 0.17, z = -1, g: number[][] = [], n = 10; for (let r = 0; r <= n; r++) { const t = r / n, bend = smoothstep(0.55, 0.85, t), w = lerp(0.084, 0.092, t) * (t > 0.92 ? 0.72 : 1), cx = bend * bend * 0.085, cy = t * 0.36 - bend * 0.035, tilt = bend * 0.75, row: number[] = []; for (let c = 0; c <= 3; c++) { const s = (c / 3 - 0.5) * w; const u = cx + s * Math.cos(tilt) + 0.05, v = cy - s * Math.sin(tilt); row.push(S.add(x0 + u, 1.8 - v, z + 0.004 * Math.sin(c * 2 + r), u, v, 4 + k)); } g.push(row); }
    S.patch(g, 0.7, 0.8); S.weight[4 + k] = 2.1; const x = x0 + 0.05; loads.push({ x, z, d: 0.006 });
    later.push(() => { for (const c of [1, 2]) { const xx = x0 + S.rest[g[0]![c]! * 2]!; S.pin(g[0]![c]!, xx, lineY(xx, z) - 0.001, z); } pegs.push({ x, z, drop: 0.016, tilt: rng.range(-0.2, 0.2) }); });
    shell(4, g, (r, c) => 0.002 + 0.0075 * Math.sqrt(Math.max(0, 1 - (c / 1.5 - 1) ** 2)) * (r === n ? 0.3 : 1), () => 0.2, (r, c) => [c / 3, r / n]);
  }
  // hang each piece from its real peg height before settling
  for (const f of later) f(); { const y0 = new Float32Array(6).fill(-9); for (let i = 0; i < S.n; i++) if (!S.inv[i]) y0[S.piece[i]!] = Math.max(y0[S.piece[i]!]!, S.pos[i * 3 + 1]!); for (let i = 0; i < S.n; i++) { if (!S.inv[i]) continue; const y = y0[S.piece[i]!]! - 0.004 - S.rest[i * 2 + 1]!, z = S.piece[i] === 1 || S.piece[i] === 3 ? ARM : -ARM; S.pos[i * 3 + 1] = S.prev[i * 3 + 1] = y; S.pos[i * 3 + 2] = S.prev[i * 3 + 2] = z + (S.pos[i * 3 + 2]! - Math.sign(z)); } }
  for (let i = 0; i < S.n; i++) if (!S.inv[i]) { S.pos[i * 3 + 2] = S.prev[i * 3 + 2] = Math.sign(S.pos[i * 3 + 2]!) * ARM; }
  S.finish();

  for (const z of [-1, 1]) { const a = heads[`-1${z}`]!, b = heads[`1${z}`]!, pts: P3[] = []; for (let i = 0; i <= 44; i++) { const x = lerp(a[0], b[0], i / 44); pts.push([x, lineY(x, z), lerp(a[2], b[2], i / 44)]); } soft.push(rope(pipe(pts, (t, an) => 0.0037 * (1 + 0.1 * Math.cos(an * 3 + t * 900)), { radial: 5, segs: 60 }))); }
  // ---- sprung wooden pegs straddling line and cloth ----
  const PEG: RGB = rgb(0xa98a5e); for (const p of pegs) { const y = lineY(p.x, p.z), c = Math.cos(p.tilt), s = Math.sin(p.tilt), k = rng.range(0.7, 1.05), r = rng.next(), to = (g: Geo) => g.applyMatrix4(new THREE.Matrix4().makeTranslation(p.x, y, p.z * ARM).multiply(new THREE.Matrix4().makeRotationZ(p.tilt))); void c; void s;
    for (const d of [-1, 1]) { const rings = [[-0.031, 0.0036, 0.0058], [-0.029, 0.0046, 0.0078], [-0.004, 0.0044, 0.0088], [0.004, 0.0062, 0.0084], [0.018, 0.0058, 0.0066], [0.034, 0.0105, 0.0064], [0.043, 0.0122, 0.0052], [0.0445, 0.012, 0.0042]].map(([yy, o, t]) => rrect(0.0098, t!, 0.0016, 2, 0).flatMap(([x, q]) => [x, yy!, d * o! + q])); soft.push(to(dress(loft(rings, { capStart: true, capEnd: true, crease: 0.6 }), [PEG[0] * k, PEG[1] * k, PEG[2] * k * 0.95], (_q, n) => [Math.abs(n.y) > 0.6 ? 0.5 : 0.15, 0.12, r, 0.1]))); }
    soft.push(to(dress(pipe(helix([-0.0075, 0.013, 0], [0.0075, 0.013, 0], 0.0042, 3, 7), 0.0009, { radial: 3, segs: 14 }), [0.16, 0.13, 0.11], [0, 0.2, r, 0.7])));
  }

  // ---- render mesh fed by the solver ----
  const nV = src.length, geo = new THREE.BufferGeometry(), pa = new THREE.BufferAttribute(new Float32Array(nV * 3), 3), na = new THREE.BufferAttribute(new Float32Array(nV * 3), 3), SRC = new Uint16Array(src), OFF = new Float32Array(off);
  pa.setUsage(THREE.DynamicDrawUsage); na.setUsage(THREE.DynamicDrawUsage); const was = new THREE.BufferAttribute(new Float32Array(nV * 3), 3); was.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('was', was); let still = false; // last frame's positions, for motion vectors
  geo.setAttribute('position', pa); geo.setAttribute('normal', na); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geo.setAttribute('cloth', new THREE.Float32BufferAttribute(cl, 4)); geo.setIndex(index);
  const PA = pa.array as Float32Array, NA = na.array as Float32Array, SP = S.pos, SN = S.nor;
  const upload = () => { (was.array as Float32Array).set(PA); was.needsUpdate = true; still = false; S.normals(); for (let i = 0; i < nV; i++) { const o = i * 3, s = SRC[i]! * 3, f = OFF[i]!, sg = f < 0 ? -1 : 1, x = SN[s]!, y = SN[s + 1]!, z = SN[s + 2]!; PA[o] = SP[s]! + x * f; PA[o + 1] = SP[s + 1]! + y * f; PA[o + 2] = SP[s + 2]! + z * f; NA[o] = x * sg; NA[o + 1] = y * sg; NA[o + 2] = z * sg; } pa.needsUpdate = true; na.needsUpdate = true; };
  for (let i = 0; i < 150; i++) { const g = 0.35 + 0.3 * Math.sin(i * 0.05); for (let k = 0; k < 6; k++) { S.wind[k * 3] = g * 0.3; S.wind[k * 3 + 2] = g; } S.step(STEP, i * STEP, 5); if (i % 2) S.normals(); }
  upload(); upload(); geo.boundingBox = new THREE.Box3(new THREE.Vector3(-1.9, 0.2, -1.5), new THREE.Vector3(1.9, 2, 1.5)); geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
  const cloth = new THREE.Mesh(geo, fabric()); cloth.castShadow = cloth.receiveShadow = true; cloth.name = 'washing';
  const o = new THREE.Group(); o.name = 'clothesline'; o.add(mesh(wood, woodGrey()), mesh(soft, matte()), mesh(leaf, foliage(), false), cloth);

  // ---- wind: same flow and gust fronts as the grass, sampled at each piece ----
  const centre = new THREE.Vector3(), up = new THREE.Vector3(), flow = new THREE.Vector3(), q = new THREE.Vector3(), inv = new THREE.Quaternion(), AXIS = new THREE.Vector3(0.35, 0.2, 1).normalize(), PX = [-0.8, 1.02, 0.43, 0.13, 0.97, 1.14], PZ = [-ARM, ARM, -ARM, ARM, -ARM, -ARM], g6 = new Float32Array(6); let acc = 0, posed = false;
  const rest = () => { if (!still) { (was.array as Float32Array).set(PA); was.needsUpdate = still = true; } };
  const update = (f: FrameInfo) => {
    if (!posed) { o.getWorldPosition(centre); posed = centre.length() > PLANET_RADIUS * 0.5; o.getWorldQuaternion(inv).invert(); up.copy(centre).normalize(); flow.crossVectors(AXIS, up).normalize().applyQuaternion(inv); }
    if (f.camera.position.distanceToSquared(centre) > 18 * 18) { acc = 0; rest(); return; }
    acc += Math.min(f.dt, 0.05); if (acc < STEP) { rest(); return; }
    for (let k = 0; k < 6; k++) { q.set(PX[k]!, 1.3, PZ[k]!).applyMatrix4(o.matrixWorld); const g = gustAt(q, f.time); g6[k] = g6[k]! + (g - g6[k]!) * 0.35; const v = (0.22 + 1.85 * g6[k]!) * (U.wind.value as number), side = 0.35 * Math.sin(f.time * 0.83 + k * 1.7) * v; S.wind[k * 3] = flow.x * v - flow.z * side; S.wind[k * 3 + 1] = 0.1 * v; S.wind[k * 3 + 2] = flow.z * v + flow.x * side; }
    let n = 0; while (acc >= STEP && n < 2) { S.step(STEP, f.time + n * STEP, 3); acc -= STEP; n++; } if (n === 2) acc = Math.min(acc, STEP); upload();
  };
  void perlin; return { object: o, update, colliders: [{ x: -SPAN, z: 0, r: 0.12, height: 2 }, { x: SPAN, z: 0, r: 0.12, height: 2 }] };
}
