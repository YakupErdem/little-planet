/** Nail plates: thin curved shells seated in the folds that bake.ts carved for them. Appended to the skin geometry. */
import * as THREE from 'three/webgpu';
import { smoothstep } from '../../core/noise.ts';
import { B, nailHeight, nails as wheelNails, type Nail } from './hand.ts';
import { add, cross, norm, sub, type V } from './vec.ts';
const NA = 15, NW = 13;
const pt = (n: Nail, a: number, w: number, dv = 0): V => add(add(add(n.o, n.u, -a), n.w, w), n.v, nailHeight(n, a, w) + dv);

/** Returns the skin geometry with nails merged in. `side` 1 mirrors them. Each hand gets its own trim and wear. */
export function withNails(skin: THREE.BufferGeometry, side: 0 | 1, nails: Nail[] = wheelNails): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], nail: number[] = [], bone: number[] = [], idx: number[] = [], base = skin.attributes.position!.count, m = side ? -1 : 1;
  nails.forEach((n, k) => {
    const seed = k * 1.7 + side * 4.1, over = 0.55 + 0.45 * Math.sin(seed * 2.3), start = base + pos.length / 3;
    for (let i = 0; i <= NA + 1; i++) for (let j = 0; j <= NW; j++) {
      const lip = i === 0, u = Math.max(0, i - 1) / NA, s = (j / NW) * 2 - 1;
      // free edge follows the fingertip and is trimmed a little unevenly
      const front = -over + s * s * (n.length * 0.13) + 0.16 * Math.sin(s * 5 + seed) + 0.1 * Math.sin(s * 11 + seed * 3), a = front + (n.length + 0.35 - front) * u ** 0.92;
      const c = n.width * 0.42, qa = Math.max(0, a - (n.length - c)), hw = n.width / 2 - c + Math.sqrt(Math.max(0, (c + 0.2) ** 2 - qa * qa)), w = s * hw;
      const sink = 0.42 * smoothstep(0.86, 1, Math.abs(s)) + 0.4 * smoothstep(0.9, 1, u), p = pt(n, a, w, (lip ? -0.45 : 0.04) - sink), e = 0.2, nn = lip ? n.u : (() => { const v = norm(cross(sub(pt(n, a - e, w), pt(n, a + e, w)), sub(pt(n, a, w + e), pt(n, a, w - e)))); return v[0] * n.v[0] + v[1] * n.v[1] + v[2] * n.v[2] < 0 ? ([-v[0], -v[1], -v[2]] as V) : v; })();
      pos.push(p[0] * 1e-3, p[1] * 1e-3, p[2] * 1e-3 * m); nor.push(nn[0], nn[1], nn[2] * m); nail.push(1, s * 0.5 + 0.5, Math.min(1, Math.max(0, (a + 0.9) / (n.length + 1.2)))); bone.push(n.bone);
    }
    // winding from geometry, independent of mirroring
    const W = NW + 1;
    for (let i = 0; i <= NA; i++) for (let j = 0; j < NW; j++) { const a = i * W + j, tri = (x: number, y: number, z: number) => { const P = (q: number): V => [pos[(start - base + q) * 3]!, pos[(start - base + q) * 3 + 1]!, pos[(start - base + q) * 3 + 2]!], f = cross(sub(P(y), P(x)), sub(P(z), P(x))), o = (start - base + x) * 3, d = f[0] * nor[o]! + f[1] * nor[o + 1]! + f[2] * nor[o + 2]!; if (d >= 0) idx.push(start + x, start + y, start + z); else idx.push(start + x, start + z, start + y); }; tri(a, a + 1, a + W); tri(a + 1, a + W + 1, a + W); }
  });
  const nv = pos.length / 3, g = new THREE.BufferGeometry(), cat = (name: string, extra: ArrayLike<number>) => { const a = skin.attributes[name] as THREE.BufferAttribute, C = a.array.constructor as new (n: number) => Float32Array, o = new C(a.array.length + extra.length); o.set(a.array as Float32Array); o.set(extra, a.array.length); g.setAttribute(name, new THREE.BufferAttribute(o, a.itemSize, a.normalized)); };
  const four = (f: (i: number) => readonly number[]) => { const o: number[] = []; for (let i = 0; i < nv; i++) o.push(...f(i)); return o; };
  cat('position', pos); cat('normal', nor); cat('skinIndex', four((i) => [bone[i]!, 0, 0, 0])); cat('skinWeight', four(() => [255, 0, 0, 0])); cat('aCol', four(() => [235, 60, 120, 0])); cat('aInf', four(() => [128, 0, 0, 0]));
  const an = new Uint8Array((base + nv) * 4), sj = skin.attributes.skinIndex!.array, sw = skin.attributes.skinWeight!.array; // on skin the second value says how thin the flesh is
  for (let i = 0; i < base; i++) { let t = 0; for (let c = 0; c < 4; c++) { const q = sj[i * 4 + c]! - B.thumb; if (q >= 0) t += sw[i * 4 + c]! * (q < 3 ? [0.1, 0.5, 0.75] : [0.6, 0.85, 1])[q % 3]!; } an[i * 4 + 1] = Math.min(255, t); }
  for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) an[(base + i) * 4 + k] = Math.round(nail[i * 3 + k]! * 255); g.setAttribute('aNail', new THREE.BufferAttribute(an, 4, true));
  const si = skin.index!.array, all = new Uint16Array(si.length + idx.length); all.set(si); all.set(idx, si.length); g.setIndex(new THREE.BufferAttribute(all, 1));
  return g;
}
