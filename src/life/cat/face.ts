/** Bare details that sit in the fur: closed-lid seams, nose leather, mouth, whiskers. One vertex-coloured mesh. */
import * as THREE from 'three/webgpu';
import { merge, spline, sweep, type Geo, type P3 } from '../../geo/builders.ts';
import { Rng } from '../../core/rng.ts';
import { norm, type V3 } from '../../core/sphere.ts';
import { earOpen, earRim } from './ears.ts';
import { HEAD, add, dirWorld, headSdf, toLocal, toWorld } from './sculpt.ts';

const head = (p: V3) => headSdf(toLocal(HEAD, p)) * HEAD.s;
/** Drop a head-local point (mm) onto the skin along local z, then lift it by `lift` mm. */
function onSkin(x: number, y: number, lift: number, z0 = -70): V3 {
  let p = toWorld(HEAD, [x / 1000, y / 1000, z0 / 1000]);
  const d = dirWorld(HEAD, [0, 0, 1]);
  for (let i = 0; i < 60; i++) { const s = head(p); if (s < 2e-5) break; p = add(p, d, s * 0.7); }
  const e = 0.0008, n = norm([0, 1, 2].map((a) => { const u: V3 = [...p], v: V3 = [...p]; u[a]! += e; v[a]! -= e; return head(u) - head(v); }) as V3);
  return add(p, n, lift / 1000);
}
const paint = (g: Geo, c: (i: number, p: THREE.Vector3) => P3, rough: number): Geo => {
  const n = g.attributes.position!.count, a = new Float32Array(n * 4), p = new THREE.Vector3();
  for (let i = 0; i < n; i++) { p.fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, i); a.set([...c(i, p), rough], i * 4); }
  g.setAttribute('tint', new THREE.BufferAttribute(a, 4)); return g;
};
const DARK: P3 = [0.022, 0.013, 0.010];

export function buildFace(): Geo {
  const out: Geo[] = [], rng = new Rng(5);
  for (const s of [1, -1]) {
    // lids meet in a shallow, down-bowed crescent running up and out from the tear duct
    const lid: V3[] = [], n = 9;
    for (let i = 0; i <= n; i++) { const t = i / n, x = 9.8 + 20.2 * t, y = -2.6 + 8.2 * t - Math.sin(t * Math.PI) * 4.6; lid.push(onSkin(x * s, y, 0.35)); }
    out.push(paint(sweep(spline(lid), (t) => 0.00018 + 0.00046 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.06)), 0.6), 16, 5), (_i, p) => { const k = 0.7 + 0.6 * Math.sin(p.x * 900) ** 2; return [DARK[0] * k, DARK[1] * k, DARK[2] * k]; }, 0.65));
    const mouth = [[0.1, -13.2], [0.5, -16.5], [2.6, -19.6], [6.5, -21.2], [11, -20.6], [14.5, -18.4]].map(([x, y]) => onSkin(x! * s, y!, 0.7));
    out.push(paint(sweep(spline(mouth), (t) => 0.00055 * (1 - t * 0.6), 16, 5), () => [0.06, 0.03, 0.024], 0.6));
    for (let i = 0; i < 10; i++) {
      const row = i % 3, col = (i / 3) | 0, x = 9 + col * 3.0 + rng.range(-0.5, 0.5), y = -11.2 - row * 3.4 + rng.range(-0.4, 0.4);
      const root = onSkin(x * s, y, -0.4), len = rng.range(0.036, 0.060) * (0.75 + col * 0.12), up = 0.30 - row * 0.26 + rng.range(-0.08, 0.08);
      const at = (t: number) => add(root, dirWorld(HEAD, [s * (0.93 * t), up * t - 0.42 * t * t, -0.42 * t + 0.62 * t * t]), len);
      out.push(paint(sweep(spline([at(0), at(0.33), at(0.66), at(1)]), (t) => 0.00030 * (1 - t * 0.8), 8, 3, false), () => [0.72, 0.70, 0.66], 0.35));
    }
    for (let i = 0; i < 3; i++) {
      const root = onSkin((15 + i * 2.6) * s, 13.5 + i, 0), len = rng.range(0.022, 0.034);
      const at = (t: number) => add(root, dirWorld(HEAD, [s * (0.35 + i * 0.12) * t, 0.8 * t - 0.25 * t * t, -0.55 * t + 0.5 * t * t]), len);
      out.push(paint(sweep(spline([at(0), at(0.5), at(1)]), (t) => 0.00022 * (1 - t * 0.8), 5, 3, false), () => [0.72, 0.70, 0.66], 0.35));
    }
  }
  for (const side of [1, -1]) for (let i = 0; i < 54; i++) { // ear furnishings: rooted low on the inner rim, fanning up and outwards
    const t = rng.next(), v = 0.02 + 0.5 * t * t, near = rng.next() < 0.75, e = (near ? -1 : 1) * side, spread = rng.range(0.15, 1.0);
    const root = earRim(side, e * rng.range(0.70, 0.95), v), tip = earRim(side, e * (0.85 - spread * (near ? 0.95 : 0.5)), Math.min(0.96, v + rng.range(0.16, 0.40))), o = earOpen(side), l = rng.range(0.001, 0.0065);
    const wob: V3 = [rng.range(-1, 1) * 0.0016, rng.range(-1, 1) * 0.0016, rng.range(-1, 1) * 0.0016], k = rng.range(0.35, 0.65);
    const mid = add(add([root[0] + (tip[0] - root[0]) * k, root[1] + (tip[1] - root[1]) * k, root[2] + (tip[2] - root[2]) * k], o, l), wob), c = rng.range(0.34, 0.66);
    out.push(paint(sweep(spline([root, mid, add(tip, o, l * rng.range(0.4, 1.5))]), (q) => 0.00021 * (1 - q * 0.85), 4, 3, false), () => [c, c * 0.82, c * 0.62], 0.75));
  }
  { // nose leather: a soft inverted triangle with comma nostrils
    const U = 18, V = 12, pos: number[] = [], idx: number[] = [], col: number[] = [];
    for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) {
      const v = j / V, u = (i / U) * 2 - 1, half = 6.0 * Math.pow(Math.max(0, 1 - v * v * 0.97), 0.62) * Math.pow(Math.min(1, v * 5 + 0.35), 0.5);
      const x = u * half, y = -5.6 - v * 7.8 + (1 - u * u) * 0.9 * (1 - v), e = Math.max(Math.abs(u), Math.abs(v * 2 - 1));
      const nx = (Math.abs(x) - 3.5) / 1.7, ny = (y + 9.0 - (Math.abs(x) - 3.5) * 0.5) / 1.0, nostril = Math.exp(-(nx * nx + ny * ny) * 1.3), sept = Math.exp(-((x / 0.5) ** 2)) * v;
      const p = onSkin(x, y, 2.1 * Math.pow(Math.max(0, 1 - Math.pow(e, 4)), 0.5) - nostril * 1.1 - sept * 0.4 - 0.2);
      pos.push(...p); const k = 1 - 0.9 * nostril - 0.35 * sept; col.push(0.36 * k, 0.165 * k, 0.125 * k, 0.42);
    }
    for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i; idx.push(a, a + 1, a + U + 1, a + 1, a + U + 2, a + U + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    g.setAttribute('tint', new THREE.Float32BufferAttribute(col, 4)); out.push(g);
  }
  return merge(out);
}
