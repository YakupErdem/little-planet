/** Beard, hair below the hat and eyebrows: strips in the arm-hair vertex format. */
import * as THREE from 'three/webgpu';
import { perlin } from '../../core/noise.ts';
import { Rng } from '../../core/rng.ts';
import { add, cross, dot, norm, type V } from '../arms/vec.ts';
const SEG = 3;
/** `mask`: y scalp, z brows, w beard and other root shading. */
export function buildBeard(head: THREE.BufferGeometry, count: number): THREE.BufferGeometry {
  const rng = new Rng(4177), P = head.attributes.position!.array, N = head.attributes.normal!.array, M = head.attributes.aNail!.array, J = head.attributes.skinIndex!.array, W = head.attributes.skinWeight!.array, idx = head.index!.array, T = idx.length / 3, cdf = new Float32Array(T), at = (a: ArrayLike<number>, i: number): V => [a[i * 3]!, a[i * 3 + 1]!, a[i * 3 + 2]!]; let tot = 0;
  const parts = (i: number) => { const sc = M[i * 4 + 1]! / 255, br = M[i * 4 + 2]! / 255, sh = M[i * 4 + 3]! / 255, eye = M[i * 4]! > 40; return eye ? ([0, 0, 0] as const) : ([sc, br, Math.max(0, sh - Math.max(sc * 0.75, br * 0.55) - 0.02)] as const); };
  for (let i = 0; i < T; i++) { const a = idx[i * 3]!, A = at(P, a), B = at(P, idx[i * 3 + 1]!), C = at(P, idx[i * 3 + 2]!), e = cross([B[0] - A[0], B[1] - A[1], B[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]), [s, b, d] = parts(a); tot += Math.hypot(...e) * (s * 0.8 + b * 2.6 + d); cdf[i] = tot; }
  const nv = count * (SEG + 1) * 2, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), hr = new Float32Array(nv * 4), sj = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4), index = new Uint32Array(count * SEG * 6); let v = 0, k = 0;
  for (let h = 0; h < count; h++) {
    const r = rng.next() * tot; let lo = 0, hi = T - 1; while (lo < hi) { const q = (lo + hi) >> 1; if (cdf[q]! < r) lo = q + 1; else hi = q; }
    const ia = idx[lo * 3]!, ib = idx[lo * 3 + 1]!, ic = idx[lo * 3 + 2]!; let u = rng.next(), w = rng.next(); if (u + w > 1) { u = 1 - u; w = 1 - w; }
    const mixv = (a: ArrayLike<number>): V => { const A = at(a, ia), B = at(a, ib), C = at(a, ic); return [0, 1, 2].map((q) => A[q]! * (1 - u - w) + B[q]! * u + C[q]! * w) as V; }, p = mixv(P), n = norm(mixv(N)), [s, b] = parts(ia), sx = p[0] < 0 ? -1 : 1, kind = b > 0.2 ? 1 : s > 0.2 ? 0 : 2;
    const flow: V = kind === 1 ? [sx, 0.15 - Math.abs(p[0]) * 6, 0] : kind === 0 ? norm([0, -1, 0.45]) : norm([p[0] * 5, -1, -0.25]), j = perlin(p[0] * 45, p[1] * 45, p[2] * 45) * (kind === 2 ? 0.9 : 0.4) + rng.gauss() * 0.28, side = cross(n, flow);
    let d = norm(add(flow, side, j)); d = norm(add(d, n, -dot(d, n))); const L = (kind === 1 ? rng.range(7, 12) : kind === 0 ? rng.range(11, 21) : rng.range(8, 17) * (p[1] < 1.255 ? 1.35 : 0.9)) * 1e-3, lift = kind === 0 ? rng.range(0.12, 0.35) : rng.range(0.3, 0.75), curl = rng.gauss() * 0.5, rnd = rng.next(), start = v, bn = cross(n, d); let q: V = add(p, n, -0.0004), dir = norm(add(d, n, lift));
    for (let i = 0; i <= SEG; i++) { for (const e of [-1, 1]) { pos.set(q, v * 3); nor.set(dir, v * 3); hr.set([e, i / SEG, rnd, 0], v * 4); for (let c = 0; c < 4; c++) { sj[v * 4 + c] = J[ia * 4 + c]!; sw[v * 4 + c] = W[ia * 4 + c]!; } v++; } q = add(q, dir, L / SEG); dir = norm(add(add(dir, n, (-lift * 0.9) / SEG), bn, curl / SEG)); if (i < SEG) { const a = start + i * 2; index.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], k); k += 6; } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aHair', new THREE.BufferAttribute(hr, 4)); g.setAttribute('skinIndex', new THREE.BufferAttribute(sj, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); g.setIndex(new THREE.BufferAttribute(index, 1)); return g;
}
