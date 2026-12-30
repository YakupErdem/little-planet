/** Old two-plank bench under moss, with a hurricane lantern standing on it. Long axis X, front -Z. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import { Rng } from '../../core/rng.ts';
import { fbm, perlin, smoothstep } from '../../core/noise.ts';
import { at, type Geo } from '../../geo/builders.ts';
import { dress, mesh, plank, span, type RGB } from './kit.ts';
import { lanternParts } from './lantern.ts';
import { foliage, lampGlass, matte, steel, woodGrey } from './materials.ts';
import { blade, plant, SHAPES, tuft, vary } from './plants.ts';

export function createBench(): Asset {
  const rng = new Rng(29), wood: Geo[] = [], soft: Geo[] = [], leaf: Geo[] = [], TOP = 0.445, TH = 0.046, L = 1.32;
  // seat: a wide board and a narrower one that has cupped and lifted at one end
  wood.push(span(plank(0.172, L, TH, { bevel: 0.009, seed: 4, rough: 0.0045, bow: 0.004, ragged: 0.01, segs: 18, mid: 4 }), [-L / 2, TOP - TH / 2, -0.074], [L / 2, TOP - TH / 2, -0.078], Math.PI / 2));
  wood.push(span(plank(0.128, L - 0.05, TH * 0.92, { bevel: 0.008, seed: 9, rough: 0.005, bow: 0.005, ragged: 0.012, segs: 18, mid: 3 }), [-L / 2 + 0.035, TOP - TH / 2 - 0.003, 0.084], [L / 2 - 0.015, TOP - TH / 2 + 0.004, 0.081], Math.PI / 2));
  // splayed slab legs, each two boards, with a long stretcher wedged through
  for (const s of [-1, 1]) {
    const x0 = s * 0.5, x1 = s * 0.455;
    for (const [z, w, k] of [[-0.069, 0.132, 0], [0.071, 0.128, 1]] as const) wood.push(span(plank(w, TOP - TH + 0.07, 0.04, { bevel: 0.006, seed: 15 + s * 2 + k, rough: 0.003, segs: 7, dirt: 0.12, ragged: 0.006, mid: 3 }), [x0, -0.07, z * 1.12], [x1, TOP - TH + 0.002, z], Math.PI / 2));
    wood.push(span(plank(0.05, 0.268, 0.03, { bevel: 0.005, seed: 22 + s, rough: 0.002 }), [x1 - s * 0.036, TOP - TH - 0.026, -0.134], [x1 - s * 0.036, TOP - TH - 0.026, 0.134], Math.PI / 2));
  }
  wood.push(span(plank(0.075, 1.09, 0.03, { bevel: 0.005, seed: 31, rough: 0.003, dirt: 0.2 }), [-0.545, 0.165, 0.004], [0.545, 0.172, -0.004]));
  for (const s of [-1, 1]) wood.push(at(plank(0.016, 0.1, 0.02, { bevel: 0.003, seed: 41 + s, taper: 0.35 }), [s * 0.523, 0.115, 0.003], [0, 0, 0.04]));
  for (const g of wood) { const a = g.attributes.aux!, P = g.attributes.position!; for (let i = 0; i < a.count; i++) a.setY(i, Math.max(a.getY(i), 0.9 * smoothstep(0.16, 0, P.getY(i)))); }
  // ---- moss: cushions that swell in the damp middle, die out at the edges and spill over the front arris ----
  const LX = 0.24, LZ = -0.03, nx = 132, nz = 38, ts = [0.022, 0.052, 0.012] as RGB, tl = [0.1, 0.13, 0.024] as RGB;
  const mh = (x: number, z: number) => {
    let h = 0.5 * fbm(x * 3.1 + 7, z * 4.2, 2, 3) + 0.34 * fbm(x * 11, z * 11, 5, 2) + 0.13 - 0.55 * smoothstep(0.42, 0.68, Math.abs(x + 0.08)) + 0.16 * Math.exp(-(((z - 0.013) / 0.018) ** 2)) + 0.08 * smoothstep(0.02, 0.15, z);
    h -= 0.6 * smoothstep(0.135, 0.075, Math.hypot(x - LX, z - LZ)); // worn clear where the lantern stands
    return h;
  };
  { // open height sheet wrapped over the plank edges
    const pos: number[] = [], idx: number[] = [], hs: number[] = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = (i / nx - 0.5) * (L - 0.01), zz = (j / nz - 0.5) * 0.35, lim = 0.153, over = Math.max(0, Math.abs(zz) - lim), z = Math.sign(zz) * Math.min(Math.abs(zz), lim), m = mh(x, zz) - over * 9, k = Math.max(0, m), bub = 0.5 + 0.5 * perlin(x * 62, zz * 62, 3), h = k <= 0 ? -0.006 : Math.min(1, k * 3.2) ** 0.55 * (0.0105 + 0.0075 * bub);
      const a = Math.min(1, over / 0.012) * Math.PI / 2, dn = Math.max(0, over - 0.012); // roll over the arris
      pos.push(x, TOP - 0.0045 + Math.cos(a) * h - (1 - Math.cos(a)) * 0.009 - dn - (z > 0.02 ? 0.001 : 0), z + Math.sign(zz) * (Math.sin(a) * (h + 0.004))); hs.push(k);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; if (Math.max(hs[a]!, hs[b]!, hs[c]!, hs[d]!) <= 0) continue; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    soft.push(dress(g, (p, _n, i) => { const t = Math.min(1, Math.max(0, 0.45 + 0.9 * perlin(p.x * 9, 3, p.z * 9) + 0.4 * perlin(p.x * 70, 1, p.z * 70))), e = 0.55 + 0.45 * Math.min(1, hs[i]! * 9); return [(ts[0] + (tl[0] - ts[0]) * t) * e, (ts[1] + (tl[1] - ts[1]) * t) * e, (ts[2] + (tl[2] - ts[2]) * t) * e]; }, (_p, _n, i) => [0.15, 0.35 * smoothstep(0.06, 0, hs[i]!), 0.4, 0]));
  }
  // moss shoots break up the silhouette, seed stalks stand above
  for (let i = 0, n = 0; i < 4000 && n < 620; i++) {
    const x = rng.range(-0.62, 0.55), z = rng.range(-0.15, 0.15), m = mh(x, z); if (m < 0.05) continue; n++;
    const tall = n % 9 === 0, y = TOP - 0.0045 + Math.min(1, m * 3.2) ** 0.55 * (0.0105 + 0.0075 * (0.5 + 0.5 * perlin(x * 62, z * 62, 3))) - 0.002, r = rng.next();
    leaf.push(dress(plant(blade({ len: tall ? rng.range(0.014, 0.024) : rng.range(0.006, 0.011), width: tall ? 0.0008 : 0.0026, nu: 1, nv: 2, shape: (v) => 1 - v * 0.8, curl: 0.5 }), [x, y, z], rng.next() * 6.28, rng.range(0.7, 1.5)), tall ? [0.13, 0.07, 0.025] : vary([0.09, 0.14, 0.022], rng, 0.3), [0, 0, r, 0.0005]));
  }
  // a few fallen leaves
  for (const [x, z, yaw, r] of [[-0.33, -0.09, 0.4, 0.2], [0.03, 0.06, 2.2, 0.7], [0.47, -0.1, 4.4, 0.45], [-0.52, 0.07, 5.2, 0.9]] as const) { const h = Math.max(0, mh(x, z)); leaf.push(dress(plant(blade({ len: 0.062, width: 0.036, shape: SHAPES.ovate, curl: -0.5, fold: 0.35, cup: 0.4, nv: 8, nu: 3, seed: x * 10 }), [x, TOP + 0.004 + Math.min(0.015, h * 0.05), z], yaw, -0.05, 0.12), r > 0.5 ? [0.2, 0.1, 0.03] : [0.24, 0.15, 0.04], [r, 0.55, r, 0]));}
  for (const [x, z] of [[-0.5, -0.13], [-0.47, 0.15], [0.52, 0.12], [0.5, -0.16], [0.44, 0.0]] as const) leaf.push(...tuft(rng, [x, 0, z], 9, rng.range(0.13, 0.26), [0.05, 0.085, 0.02], 0.05));
  // ---- lantern ----
  const { metal, glass, flameY } = lanternParts(), pose = new THREE.Matrix4().makeTranslation(LX, TOP + 0.002, LZ).multiply(new THREE.Matrix4().makeRotationY(0.5));
  for (const g of [...metal, ...glass]) g.applyMatrix4(pose);
  const o = new THREE.Group(); o.name = 'bench'; const gl = mesh(glass, lampGlass(), false); gl.receiveShadow = false; gl.renderOrder = 2;
  o.add(mesh(wood, woodGrey()), mesh(soft, matte()), mesh(leaf, foliage(), false), mesh(metal, steel()), gl);
  const lamp = new THREE.Object3D(); lamp.name = 'lamp'; lamp.position.set(LX, TOP + 0.002 + flameY, LZ); o.add(lamp);
  return { object: o, anchors: { lamp }, colliders: [{ x: -0.52, z: 0, x2: 0.52, z2: 0, r: 0.17, height: TOP }] };
}
