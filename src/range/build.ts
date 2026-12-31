/** Everything that stands on the old shooting range, as one skinned mesh: bone 0 is the world, every target and every shard is a bone of its own. */
import * as THREE from 'three/webgpu';
import { PLANET_RADIUS as R } from '../core/constants.ts';
import { terrainHeight } from '../core/baked.ts';
import { fbm, perlin, smoothstep } from '../core/noise.ts';
import { Rng } from '../core/rng.ts';
import type { WorldCollider } from '../core/asset.ts';
import type { V3 } from '../core/sphere.ts';
import { at, extrude, lathe, merge, mergeVertices, roundedBox, type Geo, type P3 } from '../geo/builders.ts';
import { pipe, plank, rgb, span, type PlankOpts, type RGB } from '../props/yard/kit.ts';
import { rangeDir } from '../world/layout.ts';
import { ATLAS, FIN } from './material.ts';

export type Stuff = 'wood' | 'steel' | 'hay' | 'paper' | 'clay' | 'glass' | 'cloth' | 'soil' | 'stone' | 'leaf' | 'water';
export type Shape = { k: 'disc'; r: number; y: number } | { k: 'poly'; p: [number, number][] } | { k: 'cyl'; r: number; h: number } | { k: 'box'; x: number; y: number; z: number };
export type Kind = 'metal' | 'paper' | 'moving' | 'popup' | 'breakable';
export interface TargetDef { kind: Kind; bone: number; /** shards of a breakable are the bones after `bone` */ shards: { c: THREE.Vector3; r: number }[]; base: THREE.Matrix4; shape: Shape; stuff: Stuff; /** half length of the track */ track: number; points: number; pulley: number[]; hang: number }
export interface Solid { inv: THREE.Matrix4; m: THREE.Matrix4; lo: THREE.Vector3; hi: THREE.Vector3; stuff: Stuff }
export interface RangeParts { geometry: THREE.BufferGeometry; offsets: THREE.Vector3[]; targets: TargetDef[]; solids: Solid[]; colliders: WorldCollider[]; centre: THREE.Vector3; board: THREE.Vector3; print: { board: readonly number[] } }

const up = new THREE.Vector3(0, 1, 0), PI = Math.PI;
/** Upright frame on the ground, x metres right and s metres down range. -Z looks down range. */
export function frameAt(x: number, s: number, yaw = 0, y = 0): THREE.Matrix4 {
  const d = rangeDir(x, s), e = rangeDir(x, s + 0.02), u = new THREE.Vector3(...d), f = new THREE.Vector3(...e).sub(u).normalize(), r = f.clone().cross(u).normalize(), b = r.clone().cross(u).normalize(), m = new THREE.Matrix4().makeBasis(r, u, b);
  return m.setPosition(u.multiplyScalar(R + terrainHeight(d[0], d[1], d[2]) + y)).multiply(new THREE.Matrix4().makeRotationY(yaw));
}
const T = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

/** Places in the lettering atlas: x, y, w, h in pixels. */
export const PRINT = { board: [0, 0, 1024, 560], sign: [0, 570, 1024, 200], m0: [0, 780, 240, 240], m1: [256, 780, 240, 240], m2: [512, 780, 240, 240], m3: [768, 780, 240, 110], crate: [768, 900, 250, 110] } as const;

export function buildRange(): RangeParts {
  const rng = new Rng(712), parts: Geo[] = [], offsets: THREE.Vector3[] = [new THREE.Vector3()], targets: TargetDef[] = [], solids: Solid[] = [], colliders: WorldCollider[] = [], bb = new THREE.Box3();
  const bone = () => { const i = offsets.length; offsets.push(new THREE.Vector3((i % 13) * 1.7 - 9, Math.floor(i / 13) * 1.9 - 7, (i % 5) * 1.3)); return i; };
  /** Take a part in: `b` = bone, `m` = placement within that bone. Static timber and steel also stops shots. */
  const add = (g: Geo, fin: number, tint: RGB | ((p: THREE.Vector3) => RGB), b = 0, m: THREE.Matrix4 | null = null, o: { rnd?: number; dirt?: number | ((p: THREE.Vector3) => number); stuff?: Stuff; edge?: number } = {}) => {
    const P = g.attributes.position!, n = P.count, old = g.attributes.aux, t = new Float32Array(n * 3), aux = new Float32Array(n * 4), si = new Uint8Array(n * 4), sw = new Float32Array(n * 4), p = new THREE.Vector3(), rnd = o.rnd ?? rng.next();
    for (let i = 0; i < n; i++) { p.fromBufferAttribute(P, i); t.set(typeof tint === 'function' ? tint(p) : tint, i * 3); aux.set([o.edge ?? (old ? old.getX(i) : 0), Math.max(old ? old.getY(i) : 0, typeof o.dirt === 'function' ? o.dirt(p) : o.dirt ?? 0), rnd, fin], i * 4); si[i * 4] = b; sw[i * 4] = 1; }
    if (!g.attributes.uv) { const u = new Float32Array(n * 2); for (let i = 0; i < n; i++) { u[i * 2] = P.getX(i) + P.getZ(i) * 0.7; u[i * 2 + 1] = P.getY(i); } g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); }
    if (b === 0 && m && o.stuff) { bb.setFromBufferAttribute(P as THREE.BufferAttribute); solids.push({ inv: m.clone().invert(), m: m.clone(), lo: bb.min.clone(), hi: bb.max.clone(), stuff: o.stuff }); }
    if (m) g.applyMatrix4(m); if (b) g.translate(offsets[b]!.x, offsets[b]!.y, offsets[b]!.z);
    g.setAttribute('tint', new THREE.BufferAttribute(t, 3)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 4)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); parts.push(g);
  };
  const none: RGB = [1, 1, 1]; let seed = 100;
  const low = (p: THREE.Vector3) => 0.8 * smoothstep(0.28, 0.02, p.y);
  /** Board from a to b in frame f. */
  const board = (f: THREE.Matrix4, w: number, d: number, a: P3, b: P3, roll = 0, o: PlankOpts = {}, fin: number = FIN.wood, tint: RGB = none, bn = 0) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = plank(w, len, d, { bevel: Math.min(w, d) * 0.14, seed: seed++, rough: 0.0022, bow: 0.003, ragged: 0.006, segs: Math.max(2, Math.round(len / 0.28)), ...o }), A = new THREE.Vector3(...a), q = new THREE.Quaternion().setFromUnitVectors(up, new THREE.Vector3(...b).sub(A).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(up, roll));
    const local = new THREE.Matrix4().compose(A, q, new THREE.Vector3(1, 1, 1)); add(g, fin, tint, bn, f.clone().multiply(local), { stuff: 'wood', dirt: (p) => low(p.clone().applyMatrix4(local)) * (bn ? 0 : 1) });
  };
  const post = (f: THREE.Matrix4, x: number, z: number, h: number, t = 0.085, y0 = -0.22) => board(f, t, t, [x, y0, z], [x + rng.gauss() * 0.008, h, z + rng.gauss() * 0.008], rng.range(-0.06, 0.06), { bevel: t * 0.13 });
  const screw = (f: THREE.Matrix4, p: P3) => add(at(lathe([[0, 0.004], [0.006, 0.0035], [0.0085, 0.0012], [0.009, -0.002]], 8), [0, 0, 0], [PI / 2, 0, 0]), FIN.steel, none, 0, f.clone().multiply(T(...p)), { edge: 0.3 });
  const wall = (f: THREE.Matrix4, ax: number, az: number, bx: number, bz: number, r = 0.1, low = r > 0.13) => { const w = (x: number, z: number): V3 => new THREE.Vector3(x, 0, z).applyMatrix4(f).normalize().toArray() as V3; colliders.push({ a: w(ax, az), b: w(bx, bz), r, low }); };
  const print = (f: THREE.Matrix4, k: keyof typeof PRINT, w: number, h: number, bn = 0) => { const [x, y, pw, ph] = PRINT[k], g = new THREE.PlaneGeometry(w, h, 8, 4), u = g.attributes.uv!; for (let i = 0; i < u.count; i++) u.setXY(i, (x + u.getX(i) * pw) / ATLAS, 1 - (y + (1 - u.getY(i)) * ph) / ATLAS); add(g, FIN.print, none, bn, f, { stuff: 'wood', rnd: rng.next() }); };

  // ================================ shelter ================================
  {
    const f = frameAt(0, -0.95), W = 1.85, D = 0.92, HF = 2.32, HB = 1.98; for (const x of [-W, W]) { post(f, x, -D, HF); post(f, x, D, HB); wall(f, x, -D, x, -D, 0.09); wall(f, x, D, x, D, 0.09); } post(f, 0, D, HB); wall(f, -W, D, W, D, 0.08);
    board(f, 0.09, 0.07, [-W - 0.28, HF + 0.02, -D], [W + 0.28, HF + 0.03, -D], 0); board(f, 0.09, 0.07, [-W - 0.28, HB + 0.02, D], [W + 0.28, HB + 0.02, D], 0);
    for (const s of [-1, 1]) { board(f, 0.055, 0.03, [s * W, HF - 0.42, -D], [s * (W - 0.42), HF - 0.01, -D], PI / 2); board(f, 0.055, 0.03, [s * W, HF - 0.42, -D], [s * W, HF - 0.05, -D + 0.38], 0); }
    const slope = (z: number) => HF + 0.075 + ((HB - HF) * (z + D)) / (2 * D); for (let i = 0; i < 5; i++) { const x = -W + (i * W) / 2; board(f, 0.05, 0.075, [x, slope(-D - 0.42) , -D - 0.42], [x, slope(D + 0.3), D + 0.3]); }
    // roof: overlapping boards running across, silvered and a bit out of line
    for (let i = 0; i < 15; i++) { const z = -D - 0.44 + i * 0.178, y = slope(z) + 0.052; board(f, 0.205, 0.018, [-W - 0.4 + rng.range(-0.03, 0.03), y + 0.012, z], [W + 0.4 + rng.range(-0.03, 0.03), y + 0.012 + rng.range(-0.006, 0.006), z + rng.range(-0.006, 0.006)], PI / 2 + 0.26, { segs: 9, bow: 0.006, ragged: 0.012, mid: 2 }); }
    for (let i = 0; i < 8; i++) { const y = 0.1 + i * 0.137; if (i === 5) continue; board(f, 0.128, 0.02, [-W - 0.03, y + rng.range(-0.004, 0.004), D + 0.05], [W + 0.03, y + rng.range(-0.012, 0.012), D + 0.05], 0, { segs: 9, mid: 2 }); }
    for (let i = 0; i < 6; i++) { const y = 0.1 + i * 0.137; board(f, 0.128, 0.02, [-W - 0.05, y, D + 0.03], [-W - 0.05, y + rng.range(-0.01, 0.01), -D * 0.35], PI / 2, { segs: 5 }); } wall(f, -W, D, -W, -D * 0.3, 0.08);
    board(f, 0.3, 0.032, [-1.2, 0.46, D - 0.2], [1.25, 0.46, D - 0.2], PI / 2, { segs: 8, mid: 3 }); for (const x of [-1.0, 1.05]) board(f, 0.26, 0.032, [x, -0.1, D - 0.2], [x, 0.445, D - 0.2], PI / 2); wall(f, -1.2, D - 0.2, 1.25, D - 0.2, 0.15);
    // a coil of rope and a tin lantern hook on the posts
    for (let i = 0; i < 4; i++) add(pipe(Array.from({ length: 18 }, (_, k) => { const a = (k / 18) * PI * 2; return [Math.sin(a) * (0.085 + i * 0.004), -0.13 + Math.cos(a) * 0.14 - i * 0.004, i * 0.009] as P3; }), 0.0055, { closed: true, segs: 36, radial: 6 }), FIN.canvas, rgb(0xa58a5c), 0, f.clone().multiply(T(W - 0.075, 1.62, -D + 0.02, 0, -PI / 2, 0.1 * i)));
  }
  // ================================ tables ================================
  const bag = (f: THREE.Matrix4, s: P3, sd: number) => { // a sewn cushion of sand: square corners, slack in the middle, a seam all round
    const g = new THREE.IcosahedronGeometry(1, 14); g.deleteAttribute('uv'); g.deleteAttribute('normal'); const P = g.attributes.position!, v = new THREE.Vector3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).normalize(); const xz = (Math.abs(v.x) ** 6 + Math.abs(v.z) ** 6) ** (1 / 6), k = (xz ** 2.3 + Math.abs(v.y) ** 2.3) ** (-1 / 2.3); v.multiplyScalar(k); const c = (Math.abs(v.x) * Math.abs(v.z)) ** 3, edge = Math.exp(-((v.y / 0.09) ** 2)) * 0.035, w = 0.09 * fbm(v.x * 2.2 + sd, v.y * 2, v.z * 2.6, 3) + 0.05 * Math.sin(v.x * 9 + sd) * smoothstep(0.3, 0.95, Math.abs(v.z)); const y = v.y * (1 - 0.72 * c) * (1 + w) * (v.y > 0 ? 1 - 0.22 * Math.exp(-(v.x * v.x + v.z * v.z) * 5) : 0.9); P.setXYZ(i, v.x * (1 + edge + w * 0.12) * s[0], y * s[1], v.z * (1 + edge * 1.4 + w * 0.12) * s[2]); }
    const m = mergeVertices(g, 1e-5); m.computeVertexNormals(); add(m, FIN.canvas, rgb(0x8d7c5a, 0.8), 0, f, { stuff: 'cloth' }); }
  for (const [x, sd] of [[-1.02, 0], [1.02, 1]] as const) {
    const f = frameAt(x, 0.42, sd ? -0.02 : 0.03), H = 0.93; for (let i = 0; i < 4; i++) board(f, 0.142, 0.034, [-0.68 + rng.range(-0.012, 0.012), H - 0.017, -0.22 + i * 0.147], [0.68 + rng.range(-0.012, 0.012), H - 0.017, -0.22 + i * 0.147], PI / 2, { segs: 6, mid: 3 });
    for (const lx of [-0.56, 0.56]) { board(f, 0.07, 0.06, [lx * 1.08, -0.16, -0.25], [lx, H - 0.035, -0.17]); board(f, 0.07, 0.06, [lx * 1.08, -0.16, 0.25], [lx, H - 0.035, 0.17]); board(f, 0.07, 0.028, [lx, H - 0.075, -0.24], [lx, H - 0.075, 0.24], 0); board(f, 0.06, 0.024, [lx * 1.05, 0.26, -0.24], [lx * 1.05, 0.26, 0.24], 0); }
    board(f, 0.075, 0.026, [-0.56, 0.3, 0], [0.56, 0.3, 0], 0); for (const lx of [-0.56, 0.56]) for (let i = 0; i < 4; i++) screw(f.clone().multiply(T(lx + 0.02, H + 0.0005, -0.22 + i * 0.147, -PI / 2)), [0, 0, 0]); wall(f, -0.6, 0, 0.6, 0, 0.24);
    if (!sd) { bag(f.clone().multiply(T(0.1, H + 0.042, -0.16, 0, 0.15)), [0.15, 0.05, 0.075], 3); bag(f.clone().multiply(T(0.13, H + 0.12, -0.155, 0, -0.1)), [0.12, 0.04, 0.066], 5);
      // cartridge box with its lid ajar
      const b = f.clone().multiply(T(-0.36, H, 0.02, 0, 0.35)); for (const [w, h, d, px, py, pz] of [[0.17, 0.012, 0.11, 0, 0.006, 0], [0.17, 0.06, 0.009, 0, 0.036, 0.05], [0.17, 0.06, 0.009, 0, 0.036, -0.05], [0.009, 0.06, 0.1, 0.08, 0.036, 0], [0.009, 0.06, 0.1, -0.08, 0.036, 0]] as const) add(roundedBox(w, h, d, 0.0015, 1), FIN.paint, rgb(0x54614a), 0, b.clone().multiply(T(px, py, pz)));
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) if (rng.next() < 0.8) add(lathe([[0, 0.052], [0.0016, 0.05], [0.0034, 0.041], [0.0036, 0.036], [0.0052, 0.033], [0.0054, 0.01]], 10), FIN.steel, [1.75, 1.12, 0.42], 0, b.clone().multiply(T(-0.06 + i * 0.024, 0.012, -0.028 + j * 0.028)), { edge: 0 }); }
    else { bag(f.clone().multiply(T(-0.12, H + 0.04, -0.15, 0, -0.2)), [0.155, 0.048, 0.08], 8); const c = f.clone().multiply(T(0.36, H, 0.06)); // enamel mug
      add(lathe([[0, 0.004], [0.034, 0.003], [0.037, 0.008], [0.0385, 0.075], [0.0405, 0.079], [0.0385, 0.08], [0.0365, 0.074], [0.035, 0.01], [0, 0.008]], 26), FIN.glaze, rgb(0x27466b), 0, c); add(pipe([[0.037, 0.062, 0], [0.06, 0.06, 0], [0.064, 0.036, 0], [0.038, 0.02, 0]], 0.0035, { segs: 14, radial: 7 }), FIN.glaze, rgb(0x27466b), 0, c); }
  }
  // ================================ crates ================================
  const crate = (f: THREE.Matrix4, W: number, H: number, D: number, mark: boolean, open: boolean) => {
    for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) { const h = H / 3 - 0.008, y = (i + 0.5) * (H / 3); board(f, h, 0.013, [-W / 2, y, s * (D / 2)], [W / 2, y, s * (D / 2)], 0, { segs: 4, rough: 0.0015 }); board(f, h, 0.013, [s * (W / 2 - 0.01), y, -D / 2 + 0.008], [s * (W / 2 - 0.01), y, D / 2 - 0.008], PI / 2, { segs: 3 }); } for (const x of [-W / 2 + 0.03, W / 2 - 0.03]) board(f, 0.045, 0.014, [x, 0, s * (D / 2 + 0.013)], [x, H, s * (D / 2 + 0.013)], 0, { segs: 3 }); }
    if (!open) for (let i = 0; i < 4; i++) board(f, D / 4 - 0.004, 0.013, [-W / 2 - 0.01, H + 0.007, -D / 2 + (i + 0.5) * (D / 4)], [W / 2 + 0.01, H + 0.007, -D / 2 + (i + 0.5) * (D / 4)], PI / 2, { segs: 3 }); else board(f, D, 0.012, [-W / 2, 0.03, 0], [W / 2, 0.03, 0], PI / 2);
    if (mark) print(f.clone().multiply(T(0, H * 0.5, D / 2 + 0.0078)), 'crate', W * 0.62, W * 0.62 * 0.44);
  };
  crate(frameAt(-2.55, -0.55, 0.3), 0.62, 0.4, 0.42, true, false); crate(frameAt(-2.53, -0.57, 0.12, 0.415), 0.5, 0.32, 0.36, true, false); crate(frameAt(-2.72, 0.12, -0.35), 0.52, 0.34, 0.38, false, true); { const f = frameAt(-2.6, -0.25); wall(f, 0, -0.35, 0, 0.3, 0.34); }
  // ================================ hay ================================
  const bale = (f: THREE.Matrix4, L = 0.94, H = 0.4, D = 0.46) => {
    const g = new THREE.BoxGeometry(L, H, D, 22, 11, 12); g.deleteAttribute('uv'); const P = g.attributes.position!, s = rng.next() * 40, v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const e = 0.05, rr = (h: number, c: number) => Math.sign(c) * Math.min(Math.abs(c), h), cx = rr(L / 2 - e, v.x), cy = rr(H / 2 - e, v.y), cz = rr(D / 2 - e, v.z), d = new THREE.Vector3(v.x - cx, v.y - cy, v.z - cz), l = d.length() || 1; d.multiplyScalar(1 / l); const cord = Math.exp(-(((Math.abs(v.x) - L * 0.2) / 0.03) ** 2)) * 0.016, k = Math.min(l, e) + 0.014 * fbm(v.x * 9 + s, v.y * 13, v.z * 9, 3) + 0.006 * perlin(v.x * 40, v.y * 60 + s, v.z * 40) - cord; P.setXYZ(i, cx + d.x * k, cy + d.y * k, cz + d.z * k); }
    g.computeVertexNormals(); g.translate(0, H / 2 - 0.012, 0); add(g, FIN.hay, none, 0, f, { stuff: 'hay', dirt: (p) => 0.5 * smoothstep(0.1, 0, p.y) });
    for (const x of [-L * 0.2, L * 0.2]) add(pipe([[x, 0.02, D / 2 - 0.012], [x, H * 0.5, D / 2 + 0.002], [x, H - 0.03, D / 2 - 0.012], [x, H - 0.006, D / 2 - 0.06], [x, H - 0.005, -D / 2 + 0.06], [x, H - 0.03, -D / 2 + 0.012], [x, 0.02, -D / 2 + 0.012]], 0.0028, { segs: 34, radial: 5 }), FIN.canvas, rgb(0xb08a4a), 0, f);
    // loose stalks: crossed slivers sticking out of the bale
    const n = 230, pos: number[] = [], nor: number[] = [], a = new THREE.Vector3(), d = new THREE.Vector3(), w = new THREE.Vector3(); for (let i = 0; i < n; i++) { const F = rng.next(), side = F < 0.42 ? 1 : F < 0.6 ? 2 : 0; a.set(rng.range(-0.5, 0.5) * L, rng.range(0.03, 0.97) * H, rng.range(-0.5, 0.5) * D); if (side === 0) a.y = H - 0.022; else if (side === 1) a.z = (D / 2 - 0.004) * (rng.next() < 0.8 ? 1 : -1); else a.x = (L / 2 - 0.006) * (rng.next() < 0.5 ? 1 : -1);
      const o = side === 0 ? d.set(0, 1, 0) : side === 1 ? d.set(0, 0, Math.sign(a.z)) : d.set(Math.sign(a.x), 0, 0), nn = o.clone(); d.multiplyScalar(rng.range(0.05, 0.55)).add(w.set(rng.gauss(), rng.gauss() * 0.6 - 0.2, rng.gauss())).normalize(); const len = rng.range(0.03, 0.11), e = a.clone().addScaledVector(d, len); w.crossVectors(d, nn).normalize().multiplyScalar(0.0014); for (const q of [a.clone().sub(w), a.clone().add(w), e]) { pos.push(q.x, q.y, q.z); nor.push(nn.x, nn.y, nn.z); } }
    const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); h.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); add(h, FIN.hay, none, 0, f);
  };
  bale(frameAt(-2.75, 0.95, 0.5)); for (const [x, s, y] of [[2.05, 9.75, 0], [3.0, 9.8, 0], [2.52, 9.78, 0.385], [-0.4, 14.35, 0], [0.55, 14.4, 0], [0.08, 14.38, 0.385], [0.06, 14.42, 0.77], [-3.05, 6.6, 0], [-3.0, 6.62, 0.385]] as const) bale(frameAt(x, s, rng.range(-0.07, 0.07), y)); { const f = frameAt(2.52, 9.8); wall(f, -0.6, 0, 0.6, 0, 0.3); const g = frameAt(0.08, 14.4); wall(g, -0.6, 0, 0.6, 0, 0.3); const h = frameAt(-3.02, 6.6); wall(h, -0.3, 0, 0.3, 0, 0.28); const i = frameAt(-2.75, 0.95); wall(i, -0.25, 0, 0.25, 0, 0.28); }
  // ================================ scoreboard, signs, distance stakes ================================
  const sb = frameAt(2.75, 1.35, -0.62); {
    const f = sb, W = 1.36, H = 0.745, Y = 1.5; for (const x of [-W / 2 - 0.02, W / 2 + 0.02]) { board(f, 0.075, 0.07, [x, -0.22, -0.02], [x, 2.02, -0.02]); add(lathe([[0, 0.1], [0.012, 0.095], [0.026, 0.07], [0.022, 0.045], [0.03, 0.032], [0.046, 0.026], [0.046, 0]], 16), FIN.wood, none, 0, f.clone().multiply(T(x, 2.02, -0.02))); }
    for (let i = 0; i < 6; i++) board(f, H / 6 - 0.003, 0.02, [-W / 2, Y - H / 2 + (i + 0.5) * (H / 6), 0], [W / 2, Y - H / 2 + (i + 0.5) * (H / 6), 0], 0, { segs: 4 }); print(f.clone().multiply(T(0, Y, 0.0115)), 'board', W, H);
    for (const s of [-1, 1]) { board(f, 0.05, 0.034, [-W / 2 - 0.05, Y + s * (H / 2 + 0.02), 0.016], [W / 2 + 0.05, Y + s * (H / 2 + 0.02), 0.016], 0, {}, FIN.paint, rgb(0x5b2119)); board(f, 0.05, 0.034, [s * (W / 2 + 0.018), Y - H / 2, 0.014], [s * (W / 2 + 0.018), Y + H / 2, 0.014], 0, {}, FIN.paint, rgb(0x5b2119)); }
    for (const s of [-1, 1]) board(f, 0.2, 0.018, [-W / 2 - 0.17, 2.0, -0.02 + s * 0.085], [W / 2 + 0.17, 2.0, -0.02 + s * 0.085], PI / 2 + s * 0.5, { segs: 6 }); board(f, 0.1, 0.028, [-W / 2 + 0.05, Y - H / 2 - 0.075, 0.03], [W / 2 - 0.05, Y - H / 2 - 0.075, 0.03], PI / 2); for (let i = 0; i < 3; i++) add(roundedBox(0.05, 0.009, 0.009, 0.002, 1), FIN.clay, rgb([0xe8e3d2, 0xd9a441, 0xb9553c][i]!), 0, f.clone().multiply(T(-0.2 + i * 0.12, Y - H / 2 - 0.056, 0.035, 0, i * 0.8, 0))); wall(f, -W / 2, 0, W / 2, 0, 0.09);
  }
  { const f = frameAt(-1.9, -2.85, 0.4); board(f, 0.085, 0.085, [0.62, -0.25, 0], [0.62, 1.86, 0]); board(f, 0.06, 0.06, [0.7, 1.7, 0], [-0.62, 1.72, 0], 0); board(f, 0.05, 0.03, [0.6, 1.36, 0], [0.26, 1.69, 0], 0); const Y = 1.38; board(f, 0.24, 0.026, [-0.58, Y, 0], [0.5, Y, 0], 0, { segs: 6, mid: 3 }); print(f.clone().multiply(T(-0.04, Y, 0.0145)), 'sign', 1.05, 0.205); for (const x of [-0.45, 0.36]) for (let i = 0; i < 4; i++) add(new THREE.TorusGeometry(0.018, 0.0032, 6, 14), FIN.steel, none, 0, f.clone().multiply(T(x, 1.525 + i * 0.05, 0, 0, i % 2 ? PI / 2 : 0, 0, ).multiply(new THREE.Matrix4().makeScale(0.7, 1.75, 1)))); wall(f, 0.62, 0, 0.62, 0, 0.08); }
  (['m0', 'm1', 'm2'] as const).forEach((k, i) => { const f = frameAt(-3.35 + i * 0.2, [4, 8, 12][i]!, 0.25); board(f, 0.05, 0.035, [0, -0.2, 0], [0, 0.72 + i * 0.22, 0]); board(f, 0.2, 0.018, [-0.1, 0.7 + i * 0.22, 0.027], [0.1, 0.7 + i * 0.22, 0.027], 0, {}, FIN.paint, rgb(0xd9ceb0)); print(f.clone().multiply(T(0, 0.7 + i * 0.22, 0.038)), k, 0.18, 0.18); });

  // ================================ targets ================================
  const target = (d: Partial<TargetDef> & Pick<TargetDef, 'kind' | 'bone' | 'base' | 'shape' | 'stuff' | 'points'>) => targets.push({ shards: [], track: 0, pulley: [], hang: 0, ...d });
  const disc = (r: number, d: number, bev = 0.003) => { const g = lathe([[0, d / 2], [r - bev, d / 2], [r, d / 2 - bev], [r, -d / 2 + bev], [r - bev, -d / 2], [0, -d / 2]], 44); g.rotateX(PI / 2); const P = g.attributes.position!, u = g.attributes.uv!; for (let i = 0; i < P.count; i++) u.setXY(i, P.getX(i) / r, P.getY(i) / r); return g; };
  const shapeOf = (p: readonly (readonly [number, number])[], curve = false) => { const s = new THREE.Shape(); if (curve) { const v = p.map((q) => new THREE.Vector2(...q)); s.moveTo(v[0]!.x, v[0]!.y); s.splineThru([...v.slice(1), v[0]!]); } else p.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); return s; };
  const ellipse = (cx: number, cy: number, a: number, b: number, n = 30, wob = 0) => Array.from({ length: n }, (_, i) => { const t = (i / n) * PI * 2, k = 1 + wob * Math.sin(t * 5 + 1); return [cx + Math.cos(t) * a * k, cy + Math.sin(t) * b * k] as [number, number]; });
  const star = (cx: number, cy: number, R1: number, R2: number, n = 5) => Array.from({ length: n * 2 }, (_, i) => { const t = PI / 2 + (i / (n * 2)) * PI * 2, r = i % 2 ? R2 : R1; return [cx + Math.cos(t) * r, cy + Math.sin(t) * r] as [number, number]; });
  const cut = (p: [number, number][], d: number, z: number, c: RGB, b: number, fin: number = FIN.paint) => { const g = extrude(shapeOf(p), d, 0.002, 1, 1); add(g, fin, c, b, T(0, 0, z), { edge: undefined }); };
  const WHITE = rgb(0xd8cfb6), RED = rgb(0x8e2a1c), BLUE = rgb(0x34566f), GREEN = rgb(0x47603a), YELL = rgb(0xc49a35), DARK = rgb(0x2e2a26);

  // hanging steel: plates on chains under a timber frame
  const rack = (x: number, s: number, W: number, H: number, list: { x: number; r: number; hang: number; poly?: [number, number][]; c: RGB; pts: number }[], yaw = 0) => {
    const f = frameAt(x, s, yaw); for (const k of [-1, 1]) { board(f, 0.07, 0.07, [k * (W / 2 + 0.16), -0.2, 0.3], [k * W / 2, H, 0]); board(f, 0.07, 0.07, [k * (W / 2 + 0.16), -0.2, -0.3], [k * W / 2, H, 0]); board(f, 0.05, 0.025, [k * (W / 2 + 0.1), H * 0.36, 0.2], [k * (W / 2 + 0.1), H * 0.36, -0.2], 0); wall(f, k * (W / 2 + 0.1), -0.2, k * (W / 2 + 0.1), 0.2, 0.08); } board(f, 0.085, 0.075, [-W / 2 - 0.12, H + 0.02, 0], [W / 2 + 0.12, H + 0.03, 0]);
    for (const g of list) { const b = bone(), base = f.clone().multiply(T(g.x, H - 0.03, 0)), y = -g.hang; if (g.poly) { const G = extrude(shapeOf(g.poly.map(([a, c]) => [a, c + y] as [number, number])), 0.013, 0.003, 1, 1); add(G, FIN.steelPaint, g.c, b); } else { add(disc(g.r, 0.013), FIN.steelPaint, g.c, b, T(0, y, 0)); add(disc(g.r * 0.36, 0.0016, 0.0005), FIN.steelPaint, RED, b, T(0, y, 0.0073)); }
      for (const k of [-1, 1]) { const x0 = k * g.r * 0.5, y1 = y + g.r * 0.82, n = Math.max(3, Math.round(-y1 / 0.034)); for (let i = 0; i < n; i++) add(new THREE.TorusGeometry(0.0115, 0.0024, 5, 10), FIN.steel, none, b, T(x0, ((i + 0.5) / n) * y1, 0, 0, i % 2 ? PI / 2 : 0.2, 0).multiply(new THREE.Matrix4().makeScale(0.72, 1.75, 1)), { edge: 0.1 }); }
      target({ kind: 'metal', bone: b, base, shape: g.poly ? { k: 'poly', p: g.poly.map(([a, c]) => [a, c + y]) } : { k: 'disc', r: g.r, y }, stuff: 'steel', points: g.pts, hang: g.hang }); }
  };
  rack(-1.75, 6.9, 1.5, 1.52, [{ x: -0.46, r: 0.17, hang: 0.5, c: WHITE, pts: 10 }, { x: 0.04, r: 0.125, hang: 0.42, c: WHITE, pts: 15 }, { x: 0.45, r: 0.085, hang: 0.36, c: WHITE, pts: 25 }], 0.08);
  rack(2.55, 12.0, 1.1, 1.9, [{ x: -0.26, r: 0.16, hang: 0.46, poly: [[-0.1, 0.16], [0.1, 0.16], [0.125, 0.0], [0.19, -0.13], [0.19, -0.17], [-0.19, -0.17], [-0.19, -0.13], [-0.125, 0]], c: YELL, pts: 25 }, { x: 0.27, r: 0.13, hang: 0.44, poly: star(0, 0, 0.19, 0.085), c: WHITE, pts: 30 }], -0.14);

  // paper on painted boards
  const paper = (x: number, s: number, y: number, S: number, yaw = 0) => {
    const f = frameAt(x, s, yaw); for (const k of [-1, 1]) board(f, 0.06, 0.045, [k * S * 0.36, -0.22, -0.035], [k * S * 0.36, y + S * 0.62, -0.035]); board(f, 0.05, 0.03, [-S * 0.4, y - S * 0.7, -0.02], [S * 0.4, y - S * 0.66, -0.02]);
    for (let i = 0; i < 5; i++) board(f, S * 1.24 / 5 - 0.003, 0.018, [-S * 0.62, y - S * 0.62 + (i + 0.5) * S * 0.248, 0], [S * 0.62, y - S * 0.62 + (i + 0.5) * S * 0.248, 0], 0, { segs: 4 }, FIN.paint, WHITE);
    const b = bone(), g = new THREE.PlaneGeometry(S, S, 14, 14), P = g.attributes.position!, u = g.attributes.uv!, sd = rng.next() * 9; for (let i = 0; i < P.count; i++) { const X = P.getX(i) / S, Y = P.getY(i) / S; u.setXY(i, X / 0.47, Y / 0.47); P.setZ(i, 0.004 + 0.012 * Math.max(0, fbm(X * 3 + sd, Y * 3, 2, 2)) * (1 - smoothstep(0.42, 0.5, Math.max(Math.abs(X), Math.abs(Y))) * 0.4) + 0.03 * Math.max(0, X + Y - 0.86)); } g.computeVertexNormals();
    const aux = new Float32Array(P.count * 4); for (let i = 0; i < P.count; i++) { const X = Math.abs(P.getX(i) / S), Y = Math.abs(P.getY(i) / S); aux[i * 4] = Math.min(1, Math.hypot(0.5 - X, 0.5 - Y) * 3.2) * (0.25 + 1.5 * Math.max(X, Y)) ; } g.setAttribute('aux', new THREE.BufferAttribute(aux, 4)); add(g, FIN.paper, none, b);
    for (const a of [-1, 1]) for (const c of [-1, 1]) add(at(lathe([[0, 0.004], [0.004, 0.0032], [0.0062, 0.0004], [0.006, -0.001]], 9), [0, 0, 0], [PI / 2, 0, 0]), FIN.steelPaint, RED, b, T(a * S * 0.47, c * S * 0.47, 0.005)); wall(f, -S * 0.36, -0.03, S * 0.36, -0.03, 0.07);
    target({ kind: 'paper', bone: b, base: f.clone().multiply(T(0, y, 0.0095)), shape: { k: 'box', x: S / 2, y: S / 2, z: 0.004 }, stuff: 'paper', points: 10 });
  };
  paper(1.15, 5.0, 1.12, 0.52, -0.1); paper(2.52, 9.35, 1.5, 0.6, -0.16); paper(0.08, 13.8, 1.82, 0.66);

  // cut-outs that stand up behind low boxes
  const popup = (x: number, s: number, y: number, draw: (b: number) => [number, number][], pts: number) => {
    const f = frameAt(x, s), b = bone(); board(f, 0.26, 0.022, [-0.36, y - 0.1, 0.09], [0.36, y - 0.1, 0.09], 0, { segs: 4, mid: 2 }); board(f, 0.07, 0.024, [-0.36, y + 0.06, 0.09], [0.36, y + 0.065, 0.09], 0); for (const k of [-1, 1]) { board(f, 0.05, 0.05, [k * 0.33, -0.2, 0.055], [k * 0.33, y + 0.05, 0.055]); board(f, 0.05, 0.05, [k * 0.33, -0.2, -0.4], [k * 0.33, y - 0.04, -0.4]); board(f, 0.05, 0.022, [k * 0.33, y - 0.03, 0.05], [k * 0.33, y - 0.03, -0.42], 0); }
    add(pipe([[-0.33, 0, 0], [0.33, 0, 0]], 0.009, { radial: 9 }), FIN.steel, none, 0, f.clone().multiply(T(0, y, 0))); board(new THREE.Matrix4(), 0.045, 0.02, [0, -0.02, -0.012], [0, 0.32, -0.012], 0, {}, FIN.wood, none, b);
    const p = draw(b); target({ kind: 'popup', bone: b, base: f.clone().multiply(T(0, y, 0)), shape: { k: 'poly', p }, stuff: 'wood', points: pts }); wall(f, -0.33, -0.15, 0.33, -0.15, 0.24);
  };
  const tree = (b: number) => { cut([[-0.035, 0.1], [0.035, 0.1], [0.03, 0.26], [-0.03, 0.26]], 0.02, 0, rgb(0x5a3c25), b); const p = ellipse(0, 0.44, 0.19, 0.21, 34, 0.06); cut(p, 0.02, 0.001, GREEN, b); for (const [x, y] of [[-0.08, 0.4], [0.07, 0.5], [0.02, 0.33], [-0.04, 0.55], [0.11, 0.39]] as const) cut(ellipse(x, y, 0.024, 0.024, 14), 0.004, 0.012, RED, b); return p; };
  const moon = (b: number) => { const p: [number, number][] = [...Array.from({ length: 22 }, (_, i) => { const t = -PI * 0.62 + (i / 21) * PI * 1.24 + PI; return [0.05 + Math.cos(t) * 0.2, 0.42 + Math.sin(t) * 0.2] as [number, number]; }), ...Array.from({ length: 18 }, (_, i) => { const t = PI + PI * 0.5 - (i / 17) * PI; return [0.075 + Math.cos(t) * 0.125, 0.42 + Math.sin(t) * 0.165] as [number, number]; })]; cut(p, 0.02, 0, YELL, b); return p; };
  const pot = (b: number) => { const p: [number, number][] = [[-0.12, 0.2], [0.12, 0.2], [0.17, 0.27], [0.18, 0.35], [0.28, 0.46], [0.24, 0.48], [0.15, 0.42], [0.1, 0.48], [0.03, 0.5], [0.025, 0.53], [-0.025, 0.53], [-0.03, 0.5], [-0.1, 0.48], [-0.16, 0.42], [-0.26, 0.44], [-0.29, 0.36], [-0.25, 0.28], [-0.17, 0.26]]; cut(p, 0.02, 0, BLUE, b); cut(ellipse(0, 0.35, 0.06, 0.06, 20), 0.004, 0.012, WHITE, b); cut([[-0.24, 0.32], [-0.185, 0.3], [-0.175, 0.39], [-0.235, 0.41]], 0.003, 0.0115, DARK, b); return p; };
  const flower = (b: number) => { cut([[-0.012, 0.05], [0.012, 0.05], [0.012, 0.32], [-0.012, 0.32]], 0.02, 0, GREEN, b); const p = Array.from({ length: 48 }, (_, i) => { const t = (i / 48) * PI * 2, r = 0.135 + 0.055 * Math.abs(Math.cos(t * 3)); return [Math.cos(t) * r, 0.44 + Math.sin(t) * r] as [number, number]; }); cut(p, 0.02, 0.001, WHITE, b); cut(ellipse(0, 0.44, 0.06, 0.06, 20), 0.005, 0.0125, YELL, b); return p; };
  popup(-2.45, 4.3, 0.34, tree, 10); popup(0.15, 7.4, 0.36, pot, 15); popup(2.7, 7.0, 0.4, flower, 15); popup(-1.5, 11.6, 0.72, moon, 20);

  // two mechanical tracks: rails on trestles, an endless cable over spoked pulleys, a cut-out on a trolley
  const track = (x: number, s: number, y: number, L: number, draw: (b: number) => [number, number][], pts: number) => {
    const f = frameAt(x, s), drop = (u: number) => (Math.sqrt(R * R + u * u) - R); const n = Math.round((L * 2) / 0.9);
    for (let i = 0; i <= n; i++) { const u = -L + (i / n) * 2 * L; for (const k of [-1, 1]) board(f, 0.05, 0.04, [u, -0.24 - drop(u), k * 0.16], [u, y - 0.035, k * 0.075], PI / 2); board(f, 0.05, 0.03, [u, y - 0.03, -0.14], [u, y - 0.03, 0.14], PI / 2); wall(f, u, 0, u, 0, 0.1); }
    for (const k of [-1, 1]) add(pipe([[-L - 0.15, y, k * 0.07], [L + 0.15, y, k * 0.07]], 0.009, { segs: 3, radial: 8 }), FIN.steel, none, 0, f, { stuff: 'steel' }); board(f, 0.13, 0.02, [-L - 0.2, y - 0.1, 0.175], [L + 0.2, y - 0.1, 0.175], 0, { segs: 14 }, FIN.paint, RED);
    const pulley: number[] = []; for (const k of [-1, 1]) { const b = bone(), Rr = 0.095; pulley.push(b); add(new THREE.TorusGeometry(Rr, 0.009, 7, 30), FIN.steelPaint, BLUE, b); for (let i = 0; i < 5; i++) add(pipe([[0, 0, 0], [Math.cos(i * 1.2566) * Rr, Math.sin(i * 1.2566) * Rr, 0]], 0.0045, { radial: 6 }), FIN.steelPaint, BLUE, b); add(at(lathe([[0, 0.02], [0.015, 0.018], [0.017, -0.018], [0, -0.02]], 12), [0, 0, 0], [PI / 2, 0, 0]), FIN.steel, none, b); offsets[b]!.addScalar(0); pulley.push(k * (L + 0.24)); }
    for (const k of [-1, 1]) add(pipe([[-L - 0.24, y - 0.03 + k * 0.095, 0], [L + 0.24, y - 0.03 + k * 0.095, 0]], 0.0028, { segs: 2, radial: 5 }), FIN.steel, none, 0, f); for (const k of [-1, 1]) board(f, 0.06, 0.05, [k * (L + 0.24), -0.28 - drop(L), -0.03], [k * (L + 0.24), y + 0.08, -0.03]);
    const b = bone(); add(roundedBox(0.2, 0.03, 0.17, 0.004, 1), FIN.wood, none, b, T(0, 0.028, 0)); for (const a of [-1, 1]) for (const c of [-1, 1]) add(at(lathe([[0, 0.006], [0.017, 0.006], [0.02, 0.003], [0.02, -0.006], [0, -0.006]], 14), [0, 0, 0], [PI / 2, 0, 0]), FIN.steel, none, b, T(a * 0.07, 0.016, c * 0.07));
    const c = bone(); board(new THREE.Matrix4(), 0.045, 0.02, [0, 0, -0.012], [0, 0.3, -0.012], 0, {}, FIN.wood, none, c); const p = draw(c); target({ kind: 'moving', bone: c, base: f.clone().multiply(T(0, y, 0)), shape: { k: 'poly', p }, stuff: 'wood', points: pts, track: L, pulley: [b, ...pulley] });
  };
  const balloon = (b: number) => { const p = Array.from({ length: 34 }, (_, i) => { const t = (i / 34) * PI * 2, y = Math.sin(t), k = y < 0 ? 1 - 0.42 * y * y : 1; return [Math.cos(t) * 0.185 * k, 0.5 + y * (y < 0 ? 0.24 : 0.19)] as [number, number]; }); cut(p, 0.02, 0, RED, b); for (const x of [-0.09, 0.09]) cut(ellipse(x, 0.505, 0.032, 0.165, 22), 0.004, 0.0115, WHITE, b); cut([[-0.05, 0.13], [0.05, 0.13], [0.06, 0.2], [-0.06, 0.2]], 0.022, 0.001, rgb(0x7a5430), b); return p; };
  const house = (b: number) => { const p: [number, number][] = [[-0.19, 0.12], [0.19, 0.12], [0.19, 0.38], [0.24, 0.37], [0.11, 0.54], [0.11, 0.62], [0.06, 0.62], [0.06, 0.6], [0, 0.66], [-0.24, 0.37], [-0.19, 0.38]]; cut(p, 0.02, 0, WHITE, b); cut([[-0.24, 0.37], [0, 0.66], [0.24, 0.37], [0.2, 0.36], [0, 0.6], [-0.2, 0.36]], 0.005, 0.0125, RED, b); cut([[-0.035, 0.12], [0.035, 0.12], [0.035, 0.27], [-0.035, 0.27]], 0.004, 0.012, BLUE, b); for (const x of [-0.11, 0.11]) cut([[x - 0.033, 0.22], [x + 0.033, 0.22], [x + 0.033, 0.3], [x - 0.033, 0.3]], 0.004, 0.012, DARK, b); return p; };
  track(0.3, 8.9, 0.62, 1.55, balloon, 20); track(-0.5, 12.7, 1.12, 1.7, house, 30);

  // ---- things that break: every shard is a bone, whole until the bones part ----
  /** Split a mesh into shards round scattered seeds; jagged along its triangles. */
  const shatter = (g0: Geo, n: number, fin: number, tint: RGB, base: THREE.Matrix4, shape: Shape, stuff: Stuff, pts: number, parts?: Geo[]) => {
    const first = offsets.length, shards: TargetDef['shards'] = [], pieces: Geo[] = parts ?? [];
    if (!parts) { const g = g0.index ? g0.toNonIndexed() : g0, P = g.attributes.position!, tri = P.count / 3, seeds: THREE.Vector3[] = [], c = new THREE.Vector3(), id = new Uint8Array(tri), a = new THREE.Vector3(); for (let k = 0; k < n; k++) { let best = 0, bv = new THREE.Vector3(); for (let q = 0; q < 7; q++) { a.fromBufferAttribute(P, Math.floor(rng.next() * P.count)); const d = seeds.reduce((m, s) => Math.min(m, s.distanceTo(a)), 9); if (d > best) { best = d; bv = a.clone(); } } seeds.push(bv); }
      for (let i = 0; i < tri; i++) { c.set(0, 0, 0); for (let k = 0; k < 3; k++) c.add(a.fromBufferAttribute(P, i * 3 + k)); c.multiplyScalar(1 / 3); let b = 1e9; seeds.forEach((s, k) => { const d = s.distanceTo(c); if (d < b) { b = d; id[i] = k; } }); }
      for (let k = 0; k < n; k++) { const o = new THREE.BufferGeometry(); for (const name of ['position', 'normal', 'uv']) { const A = g.attributes[name]!, s = A.itemSize, v: number[] = []; for (let i = 0; i < tri; i++) if (id[i] === k) for (let j = 0; j < 3; j++) for (let e = 0; e < s; e++) v.push(A.array[(i * 3 + j) * s + e]!); o.setAttribute(name, new THREE.Float32BufferAttribute(v, s)); } if (o.attributes.position!.count) pieces.push(o); } }
    const rnd = rng.next(); for (const g of pieces) { bb.setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute); const c = bb.getCenter(new THREE.Vector3()), r = bb.getSize(new THREE.Vector3()).length() / 2; shards.push({ c, r }); const b = bone(); add(g, fin, tint, b, null, { rnd, edge: 0 }); }
    target({ kind: 'breakable', bone: first, base, shape, stuff, points: pts, shards });
  };
  const bottle = (tint: RGB, base: THREE.Matrix4, k: number) => shatter(lathe([[0, 0.004], [0.026, 0.002], [0.0335, 0.005], [0.0345, 0.012], [0.0345, 0.05], [0.0345, 0.09], [0.0345, 0.13], [0.031, 0.158], [0.02, 0.182], [0.0135, 0.2], [0.0125, 0.232], [0.0155, 0.236], [0.0155, 0.248], [0.0125, 0.25], [0.0095, 0.247], [0.0095, 0.2], [0.017, 0.178], [0.0285, 0.155], [0.0318, 0.13], [0.0318, 0.05], [0.0315, 0.014], [0, 0.012]].map(([r, y]) => [r! * k, y! * k] as const), 26, 0.7), 11, FIN.glass, tint, base, { k: 'cyl', r: 0.036 * k, h: 0.25 * k }, 'glass', 15);
  const plate = (tint: RGB, base: THREE.Matrix4) => { const g = lathe([[0, 0.006], [0.03, 0.006], [0.062, 0.006], [0.07, 0.009], [0.09, 0.019], [0.112, 0.024], [0.115, 0.022], [0.092, 0.0135], [0.072, 0.003], [0.05, 0], [0.025, 0], [0, 0]].reverse() as [number, number][], 34, 0.7), P = g.attributes.position!, u = g.attributes.uv!; for (let i = 0; i < P.count; i++) u.setXY(i, Math.hypot(P.getX(i), P.getZ(i)) / 0.115, 0); g.rotateX(PI / 2); shatter(g, 9, FIN.glaze, tint, base, { k: 'disc', r: 0.115, y: 0 }, 'clay', 15); };
  const clay = (base: THREE.Matrix4) => { const g = lathe([[0, 0.022], [0.026, 0.0215], [0.03, 0.017], [0.043, 0.0165], [0.05, 0.009], [0.055, 0.004], [0.0545, 0], [0.05, 0], [0.044, 0.0085], [0.03, 0.0125], [0, 0.014]].reverse() as [number, number][], 30, 0.7); g.rotateX(PI / 2); shatter(g, 8, FIN.clay, rgb(0xc8622c), base, { k: 'disc', r: 0.056, y: 0 }, 'clay', 25); };
  const top = (base: THREE.Matrix4, c: RGB) => { const P: Geo[] = [], h = 0.16, w = 0.1, q: [number, number][][] = [[[-w / 2, -w / 2], [0.004, -w / 2], [-0.012, 0.01], [-w / 2, 0.018]], [[0.004, -w / 2], [w / 2, -w / 2], [w / 2, -0.004], [-0.012, 0.01]], [[-w / 2, 0.018], [-0.012, 0.01], [0.006, w / 2], [-w / 2, w / 2]], [[-0.012, 0.01], [w / 2, -0.004], [w / 2, w / 2], [0.006, w / 2]]]; for (const p of q) { const g = extrude(shapeOf(p), h, 0.0012, 1, 1); g.rotateX(-PI / 2); g.translate(0, h / 2, 0); P.push(g); } shatter(P[0]!, 4, FIN.paint, c, base, { k: 'box', x: w / 2, y: h, z: w / 2 }, 'wood', 10, P); };
  { // shelf on trestles
    const f = frameAt(-0.72, 5.6, 0.1), H = 1.02, W = 1.7; for (const k of [-1, 1]) { board(f, 0.06, 0.05, [k * (W / 2 - 0.1), -0.2, 0.2], [k * (W / 2 - 0.14), H - 0.015, 0.05]); board(f, 0.06, 0.05, [k * (W / 2 - 0.1), -0.2, -0.2], [k * (W / 2 - 0.14), H - 0.015, -0.05]); board(f, 0.05, 0.022, [k * (W / 2 - 0.11), 0.42, 0.15], [k * (W / 2 - 0.11), 0.42, -0.15], 0); wall(f, k * (W / 2 - 0.12), 0, k * (W / 2 - 0.12), 0, 0.12); } board(f, 0.17, 0.03, [-W / 2, H, 0], [W / 2, H + 0.005, 0], PI / 2, { segs: 7, mid: 3 });
    const y = H + 0.016, P = (x: number, dy = 0, ry = 0, rx = 0) => f.clone().multiply(T(x, y + dy, 0, rx, ry)); bottle(rgb(0x2f7a45, 1.2), P(-0.72), 1); bottle(rgb(0xa8641c, 1.2), P(-0.5, 0, 0.5), 0.86); top(P(-0.25, 0, 0.3), YELL); bottle(rgb(0x3f7fa8, 1.2), P(0.02), 1.08);
    for (const x of [0.33, 0.64]) { board(f, 0.018, 0.016, [x - 0.05, y, -0.02], [x - 0.05, y + 0.1, -0.055]); board(f, 0.018, 0.016, [x + 0.05, y, -0.02], [x + 0.05, y + 0.1, -0.055]); board(f, 0.022, 0.03, [x - 0.08, y + 0.012, 0.012], [x + 0.08, y + 0.012, 0.012]); plate(x > 0.5 ? rgb(0x2b5b86) : rgb(0x8b2f24), P(x, 0.135, 0, -0.14)); }
  }
  { // clay discs clipped to a wire line, wooden block and bottle on a far stump
    const f = frameAt(-2.75, 9.1, 0.18); board(f, 0.06, 0.06, [-0.5, -0.22, 0], [-0.5, 1.72, 0]); board(f, 0.06, 0.06, [0.5, -0.22, 0], [0.5, 1.7, 0]); add(pipe([[-0.5, 1.62, 0], [0, 1.585, 0], [0.5, 1.6, 0]], 0.0025, { segs: 12, radial: 5 }), FIN.steel, none, 0, f); for (const k of [-0.5, 0.5]) wall(f, k, 0, k, 0, 0.07); for (const x of [-0.26, 0.02, 0.28]) { add(pipe([[x, 1.59, 0], [x, 1.53, -0.004]], 0.002, { radial: 5 }), FIN.steel, none, 0, f); clay(f.clone().multiply(T(x, 1.475, 0))); }
    const g = frameAt(1.35, 10.9); add(lathe([[0, 0.62], [0.14, 0.62], [0.155, 0.6], [0.15, 0.3], [0.165, 0.1], [0.2, -0.15]], 24), FIN.wood, none, 0, g, { stuff: 'wood', dirt: low }); wall(g, 0, 0, 0, 0, 0.18); bottle(rgb(0x7a1f1a, 1.3), g.clone().multiply(T(-0.05, 0.62, 0)), 1.1); top(g.clone().multiply(T(0.08, 0.62, 0, 0, 0.5)), BLUE);
  }

  const geometry = merge(parts), centre = new THREE.Vector3().setFromMatrixPosition(frameAt(0, 6.5, 0, 0.8)), board0 = new THREE.Vector3(0, 1.5, 0).applyMatrix4(sb);
  return { geometry, offsets, targets, solids, colliders, centre, board: board0, print: { board: PRINT.board } };
}
