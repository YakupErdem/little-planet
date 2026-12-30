/**
 * Leaf mesh builder. Every leaf is its own small folded, drooping surface; the outline comes from the atlas.
 *   tint (unorm8x4) rgb = sqrt(linear albedo), w browning 0..1
 *   sway (unorm8x4) flex, phase, flutter, height -- same meaning as on the wood so attachments never part
 *   crown (snorm8x4) direction of greatest openness, w = visible sky * 2 - 1
 */
import * as THREE from 'three/webgpu';
import { type Vec, crs, nrm } from './skeleton.ts';
import { cellUv, type CellId } from './leafAtlas.ts';

/** Card outline per species: [half width, position along the leaf] at two stations; tip and base are points. */
export interface LeafShape { cell: [number, number, number, number]; pts: readonly (readonly [number, number])[]; quad?: boolean }
export const leafShape = (id: CellId, a: readonly [number, number], b?: readonly [number, number]): LeafShape => ({ cell: cellUv(id), pts: b ? [a, b] : [a] });
/** Full rectangular card (sprays, pinnae, needles), bent along its length. */
export const cardShape = (id: CellId, halfW = 0.5, t1 = 1): LeafShape => ({ cell: cellUv(id), pts: [[halfW, 0], [halfW, t1]], quad: true });

export class Foliage {
  private n = 0; private k = 0;
  pos: Float32Array; nor: Float32Array; uv: Float32Array; tint: Uint8Array; sway: Uint8Array; crown: Int8Array; idx: Uint32Array;
  constructor(maxVerts: number, maxTris: number) {
    this.pos = new Float32Array(maxVerts * 3); this.nor = new Float32Array(maxVerts * 3); this.uv = new Float32Array(maxVerts * 2);
    this.tint = new Uint8Array(maxVerts * 4); this.sway = new Uint8Array(maxVerts * 4); this.crown = new Int8Array(maxVerts * 4); this.idx = new Uint32Array(maxTris * 3);
  }
  get tris() { return this.k / 3; }
  /** Wind + shading state applied to the following leaves. */
  st = { flex: 0, phase: 0, flutter: 1, r: 0.1, g: 0.2, b: 0.05, brown: 0, cx: 0, cy: 1, cz: 0, ao: 1 };
  private v(p: Vec, n: Vec, u: number, w: number, fl: number) {
    const i = this.n++, s = this.st, q = (x: number) => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, x)) * 255)));
    this.pos.set(p, i * 3); this.nor.set(n, i * 3); this.uv[i * 2] = u; this.uv[i * 2 + 1] = w;
    const o = i * 4; this.tint[o] = q(s.r); this.tint[o + 1] = q(s.g); this.tint[o + 2] = q(s.b); this.tint[o + 3] = Math.max(0, Math.min(255, s.brown * 255));
    this.sway[o] = Math.min(255, (s.flex / 1.25) * 255); this.sway[o + 1] = s.phase * 255; this.sway[o + 2] = Math.min(255, fl * s.flutter * 255); this.sway[o + 3] = Math.max(0, Math.min(255, (p[1] / 8) * 255));
    this.crown[o] = s.cx * 127; this.crown[o + 1] = s.cy * 127; this.crown[o + 2] = s.cz * 127; this.crown[o + 3] = (s.ao * 2 - 1) * 127;
    return i;
  }
  /** Leaf from base `p` along unit `d`, blade facing `up`; `fold` lifts the margins, `droop` bends the tip down. */
  leaf(sh: LeafShape, p: Vec, d: Vec, up: Vec, len: number, fold: number, droop: number, wide = 1) {
    if ((this.k + 12) > this.idx.length || (this.n + 8) * 3 > this.pos.length) return;
    let R = crs(d, up); const l = Math.hypot(R[0], R[1], R[2]); R = l < 1e-3 ? nrm(crs(d, [0.3, 0.8, 0.5])) : [R[0] / l, R[1] / l, R[2] / l];
    const U = crs(R, d), [u0, v0, du, dv] = sh.cell, cf = Math.cos(fold), sf = Math.sin(fold), asp = (du * 1024) / (dv * 2048), flip = (this.n * 7) % 3 === 0 ? -1 : 1;
    const P = (x: number, t: number): Vec => { const h = Math.abs(x) * sf * len - droop * t * t * len, a = x * cf * len, b = t * len * (1 - 0.25 * droop * droop * t); return [p[0] + R[0] * a + d[0] * b + U[0] * h, p[1] + R[1] * a + d[1] * b + U[1] * h, p[2] + R[2] * a + d[2] * b + U[2] * h]; };
    const Nn = (side: number, t: number): Vec => { const b = 2 * droop * t; return nrm([U[0] * cf - R[0] * side * sf + d[0] * b, U[1] * cf - R[1] * side * sf + d[1] * b, U[2] * cf - R[2] * side * sf + d[2] * b]); };
    const V = (x: number, t: number, s: number) => this.v(P(x * wide, t), Nn(s, t), u0 + du * (0.5 + (x * flip) / asp), v0 + dv * t, t * 0.9 + 0.1);
    const I = this.idx; let k = this.k;
    if (sh.quad) {
      const [[w0, t0], [w1, t1]] = sh.pts as [[number, number], [number, number]], a = V(-w0, t0, -0.6), b = V(w0, t0, 0.6), m = (t0 + t1) / 2, c = V(-(w0 + w1) / 2, m, -0.6), e = V((w0 + w1) / 2, m, 0.6), f = V(-w1, t1, -0.6), g = V(w1, t1, 0.6);
      for (const i of [a, b, e, a, e, c, c, e, g, c, g, f]) I[k++] = i;
    } else if (sh.pts.length === 1) {
      const [w, t] = sh.pts[0]!, b = V(0, 0, 0), e = V(0, 1, 0), l = V(-w, t, -1), r = V(w, t, 1);
      for (const i of [b, r, e, b, e, l]) I[k++] = i;
    } else {
      const [[w0, t0], [w1, t1]] = sh.pts as [[number, number], [number, number]], b = V(0, 0, 0), e = V(0, 1, 0), l0 = V(-w0, t0, -1), r0 = V(w0, t0, 1), l1 = V(-w1, t1, -1), r1 = V(w1, t1, 1);
      for (const i of [b, r0, r1, b, r1, e, b, e, l1, b, l1, l0]) I[k++] = i;
    }
    this.k = k;
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, n * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint.slice(0, n * 4), 4, true)); g.setAttribute('sway', new THREE.BufferAttribute(this.sway.slice(0, n * 4), 4, true)); g.setAttribute('crown', new THREE.BufferAttribute(this.crown.slice(0, n * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.k), 1)); g.computeBoundingSphere(); g.boundingSphere!.radius += 0.3;
    return g;
  }
}
