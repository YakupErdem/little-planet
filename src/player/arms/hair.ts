/** Arm hair: combed strips rooted on the baked skin, skinned with it, widened to stay above a pixel with matching opacity. */
import * as THREE from 'three/webgpu';
import { TSL } from '../../core/tsl.ts';
import { perlin, smoothstep } from '../../core/noise.ts';
import { Rng } from '../../core/rng.ts';
import { rest, thumb } from './hand.ts';
import { CUFF_T, WATCH_T } from './layout.ts';
import { add, cross, dot, norm, type V } from './vec.ts';
const SEG = 3;

export function buildHair(skin: THREE.BufferGeometry, side: 0 | 1, count: number): THREE.BufferGeometry {
  const rng = new Rng(side ? 991 : 313), P = skin.attributes.position!.array, N = skin.attributes.normal!.array, I = skin.attributes.aInf!.array, J = skin.attributes.skinIndex!.array, W = skin.attributes.skinWeight!.array, idx = skin.index!.array, m = side ? -1 : 1;
  const axis = norm(rest.elbow), T = idx.length / 3, cdf = new Float32Array(T), at = (a: ArrayLike<number>, i: number, s: number): V => [a[i * s]!, a[i * s + 1]!, a[i * s + 2]! * m];
  let tot = 0;
  /** hairs per unit area, in left-hand millimetres */
  const density = (p: V, n: V, palmar: number) => {
    const t = dot(p, axis); if (t > CUFF_T + 14 || (side === 0 && Math.abs(t - WATCH_T) < 11)) return 0;
    const patch = 0.55 + 0.9 * smoothstep(-0.35, 0.45, perlin(p[0] * 0.05, p[1] * 0.05, p[2] * 0.05 + side * 7));
    if (t > 6) return patch * (1 - Math.min(1, palmar / 0.75) * 0.93) * smoothstep(0, 60, t + 18) * (0.75 + 0.25 * n[1]);
    if (p[0] < 72) return patch * 0.36 * smoothstep(0.25, 0.8, n[1]) * smoothstep(16, -16, p[2]) * smoothstep(74, 40, p[0]);
    if (p[2] < 40 && p[0] > 92 && p[0] < 118 && p[1] > -26) return patch * 0.42 * smoothstep(0.25, 0.8, n[1]) * (1 - palmar); // tufts on the proximal phalanges
    return 0;
  };
  for (let i = 0; i < T; i++) { const a = idx[i * 3]!, b = idx[i * 3 + 1]!, c = idx[i * 3 + 2]!, A = at(P, a, 3), B = at(P, b, 3), C = at(P, c, 3), e = cross([B[0] - A[0], B[1] - A[1], B[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]); tot += Math.hypot(...e) * density([A[0] * 1e3, A[1] * 1e3, A[2] * 1e3], at(N, a, 3), I[a * 4 + 2]! / 255); cdf[i] = tot; }
  const nv = count * (SEG + 1) * 2, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), hr = new Float32Array(nv * 4), sj = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4), index = new Uint32Array(count * SEG * 6); let v = 0, k = 0;
  for (let h = 0; h < count; h++) {
    const r = rng.next() * tot; let lo = 0, hi = T - 1; while (lo < hi) { const q = (lo + hi) >> 1; if (cdf[q]! < r) lo = q + 1; else hi = q; }
    const ia = idx[lo * 3]!, ib = idx[lo * 3 + 1]!, ic = idx[lo * 3 + 2]!; let u = rng.next(), w = rng.next(); if (u + w > 1) { u = 1 - u; w = 1 - w; }
    const mixv = (a: ArrayLike<number>): V => { const A = at(a, ia, 3), B = at(a, ib, 3), C = at(a, ic, 3); return [0, 1, 2].map((q) => A[q]! * (1 - u - w) + B[q]! * u + C[q]! * w) as V; };
    const p = mixv(P), n = norm(mixv(N)), mm: V = [p[0] * 1e3, p[1] * 1e3, p[2] * 1e3], t = dot(mm, axis), onHand = t < 6;
    // comb: towards the hand and swept to the little-finger side, with local whorls
    const flow: V = onHand ? norm([0.75, 0, -0.65]) : norm(add([-axis[0], -axis[1], -axis[2]], [0, 0.05, -0.62], 1));
    const sw1 = perlin(mm[0] * 0.035, mm[1] * 0.035, mm[2] * 0.035 + side * 3) * 0.95 + rng.gauss() * 0.2, side1 = cross(n, flow);
    let d = norm(add(flow, side1, sw1)); d = norm(add(d, n, -dot(d, n)));
    const L = (onHand ? rng.range(3.5, 7.5) : rng.range(6, 14.5)) * 1e-3 * (0.75 + 0.4 * rng.next()), lift = rng.range(0.3, 0.75), curl = rng.gauss() * 0.35, rnd = rng.next(), start = v, bn = cross(n, d);
    let q: V = add(p, n, -0.0001), dir = norm(add(d, n, lift));
    for (let s = 0; s <= SEG; s++) {
      for (const e of [-1, 1]) { pos.set([q[0], q[1], q[2] * m], v * 3); nor.set([dir[0], dir[1], dir[2] * m], v * 3); hr.set([e, s / SEG, rnd, 0], v * 4); for (let c = 0; c < 4; c++) { sj[v * 4 + c] = J[ia * 4 + c]!; sw[v * 4 + c] = W[ia * 4 + c]!; } v++; }
      q = add(q, dir, L / SEG); dir = norm(add(add(dir, n, (-lift * 1.05) / SEG), bn, curl / SEG));
      if (s < SEG) { const a = start + s * 2; index.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], k); k += 6; }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aHair', new THREE.BufferAttribute(hr, 4)); g.setAttribute('skinIndex', new THREE.BufferAttribute(sj, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); g.setIndex(new THREE.BufferAttribute(index, 1));
  void thumb; return g;
}

export function createHairMaterial(root: readonly number[] = [0.06, 0.036, 0.021], tip: readonly number[] = [0.17, 0.112, 0.066], thick = 1): THREE.Material {
  const { attribute, positionLocal, normalLocal, modelViewMatrix, cameraProjectionMatrix, screenSize, vec3, vec4, float, mix, max, min, normalize, cross: tcross, varying, positionViewDirection, dot: tdot, transformNormalToView, modelWorldMatrixInverse, cameraPosition } = TSL;
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false }), a = attribute('aHair', 'vec4'), vHair = varying(a); m.name = 'hair';
  const real = mix(float(0.000048 * thick), float(0.000012 * thick), a.y.mul(a.y)).mul(a.z.mul(0.5).add(0.75)); // half width, metres
  const dist = modelViewMatrix.mul(vec4(positionLocal, 1)).z.negate(), px = dist.div(cameraProjectionMatrix.element(1).element(1).mul(screenSize.y)); // half a pixel in metres
  const width = max(real, px.mul(1.1)), cover = varying(min(real.div(width), 1));
  const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.sub(positionLocal);
  const tanV = varying(transformNormalToView(normalLocal));
  m.positionNode = positionLocal.add(normalize(tcross(normalLocal, eye)).mul(a.x).mul(width));
  // fibre shading: the normal is whatever faces the viewer around the strand
  const T = normalize(tanV); m.normalNode = normalize(positionViewDirection.sub(T.mul(tdot(positionViewDirection, T))));
  m.colorNode = mix(vec3(...root), vec3(...tip), vHair.z.mul(vHair.z).mul(0.8).add(vHair.y.mul(0.25))); m.roughnessNode = float(0.6);
  m.opacityNode = cover.mul(vHair.y.mul(-0.45).add(1)).mul(1.0);
  return m;
}
