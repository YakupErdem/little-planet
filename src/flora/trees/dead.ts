/** Standing dead snag: snapped top, silver wood, bark plates sloughing away, bracket fungi on the damp side. */
import type { Asset } from '../../core/asset.ts';
import { Rng } from '../../core/rng.ts';
import { perlin, smoothstep } from '../../core/noise.ts';
import { Fruit } from './fruit.ts';
import { deadWood, fruitMaterial } from './materials.ts';
import { DEAD, STUB, Skel, shoot, type ShootLevel, type Vec } from './skeleton.ts';
import { part, perches, timed, treeAsset } from './util.ts';
import { Wood } from './wood.ts';

export function createDeadTree(): Asset {
  return timed('dead', () => {
    const rng = new Rng(313), sk = new Skel(), t = sk.limb(-1, [[0, -0.35, 0, 0.215], [0, 0.4, 0, 0.2], [0.06, 1.2, 0.03, 0.18], [0.02, 2.0, 0.07, 0.155], [0.12, 2.75, 0.02, 0.13], [0.1, 3.05, 0, 0.12]], 0.08, 0.04, 2, STUB);
    const at = (y: number) => t.reduce((a, b) => (Math.abs(sk.y[b]! - y) < Math.abs(sk.y[a]! - y) ? b : a));
    const L1 = sk.limb(at(2.25), [[0.38, 2.5, -0.1, 0.07], [0.74, 2.95, -0.3, 0.052], [0.98, 3.38, -0.34, 0.036]], 0.09, 0.09, 3, STUB);
    const L2 = sk.limb(at(1.75), [[-0.32, 1.95, 0.14, 0.062], [-0.78, 2.12, 0.3, 0.045], [-1.12, 2.5, 0.28, 0.026]], 0.09, 0.09, 4, STUB);
    sk.limb(at(1.3), [[0.05, 1.42, -0.3, 0.05], [0.08, 1.5, -0.46, 0.045]], 0.07, 0.01, 5, STUB); sk.limb(at(2.55), [[-0.12, 2.78, -0.24, 0.045], [-0.3, 3.05, -0.42, 0.032]], 0.08, 0.03, 6, STUB);
    const tw: ShootLevel[] = [{ seg: 0.07, wander: 0.2, trop: [0, 0.4, 0], tropGain: 1, gap: 0.14, start: 0.25, ang0: 0.9, ang1: 0.7, len: (u) => 0.34 * (1 - u * 0.6), whorl: 1 }, { seg: 0.06, wander: 0.26, trop: [0, 0.3, 0], tropGain: 1, gap: 9, start: 1, ang0: 0.7, ang1: 0.7, len: () => 0, whorl: 1 }];
    for (const [i, d, l, r] of [[L1[4]!, [0.6, 0.4, 0.7], 0.75, 0.02], [L1[7]!, [0.8, 0.5, -0.4], 0.6, 0.016], [L2[4]!, [-0.4, 0.5, -0.8], 0.7, 0.019], [L2[7]!, [-0.8, 0.1, 0.6], 0.55, 0.015], [at(2.7), [0.3, 0.5, 0.9], 0.6, 0.02]] as [number, Vec, number, number][]) shoot(sk, i, d, l, 0, tw, rng, DEAD, r);
    sk.solve(0.0022, 0.21, 0.02);
    // where bark still clings: large connected sheets, thicker low down and on the shaded side
    const cling = (x: number, y: number, z: number) => { const n = perlin(x * 2.6 + 3, y * 1.5, z * 2.6) + 0.35 * perlin(x * 9, y * 6, z * 9) + 0.32 * (1 - y / 1.7) + z * 0.7; return smoothstep(-0.02, 0.06, n); };
    const wood = new Wood();
    wood.build(sk, {
      tile: 0.6, collar: 0.6, radial: (r) => (r > 0.11 ? 72 : r > 0.04 ? 18 : r > 0.02 ? 9 : r > 0.008 ? 5 : 3), step: (r) => (r > 0.11 ? 0.034 : r > 0.02 ? 0.06 : 0.1),
      shape: (p, d, _r, chain) => { if (chain) return 1 + 0.1 * perlin(p[0] * 7 + d[0], p[1] * 7 + d[1], p[2] * 7 + d[2]); const a = Math.atan2(d[2], d[0]), f = Math.exp(-Math.max(0, p[1]) / 0.17); return 1 + f * (0.28 + 0.55 * Math.pow(Math.abs(Math.cos(a * 2.5 + 0.4)), 2.5)) + 0.07 * Math.cos(a * 3 + p[1] * 1.7) + 0.045 * Math.cos(a * 7 - p[1] * 2.4) + 0.09 * perlin(d[0] * 2, p[1] * 2.4, d[2] * 2) - 0.32 * Math.exp(-(((a + 1.3) / 0.16) ** 2)) * smoothstep(1.0, 1.7, p[1]); },
      displace: (p, d, r) => { if (r < 0.1) return 0; const x = p[0] + d[0] * r, y = p[1], z = p[2] + d[2] * r, k = cling(x, y, z); return k * (0.016 + 0.007 * perlin(x * 14, y * 9, z * 14)); },
      ao: (_x, y) => 0.45 + 0.55 * smoothstep(-0.05, 0.5, y), paint: (x, y, z, r, tag) => (tag === DEAD || r < 0.03 ? 0 : cling(x, y, z)),
    });
    const fr = new Fruit(), D: Vec = [-0.55, 0, 0.83];
    for (const [y, a, w, h] of [[0.62, 0.1, 0.105, 0.035], [0.75, -0.35, 0.075, 0.026], [0.92, 0.3, 0.09, 0.03], [1.16, 0.02, 0.06, 0.02], [1.24, 0.42, 0.045, 0.016], [0.5, 0.62, 0.06, 0.022], [1.5, -0.2, 0.05, 0.017]] as const) {
      const c = Math.cos(a), s = Math.sin(a), n: Vec = [D[0] * c - D[2] * s, 0, D[0] * s + D[2] * c], i = at(y), r = sk.r[i]! * 1.02; fr.bracket([sk.x[i]! + n[0] * r, y, sk.z[i]! + n[2] * r], n, w, h, rng, [0.24, 0.155, 0.085]);
    }
    const e1 = L1[L1.length - 1]!, e2 = L2[L2.length - 1]!, m = L2[5]!, P = perches([[sk.x[e1]!, sk.y[e1]! + 0.045, sk.z[e1]!], [sk.x[e2]!, sk.y[e2]! + 0.035, sk.z[e2]!], [sk.x[m]!, sk.y[m]! + sk.r[m]!, sk.z[m]!]]);
    return treeAsset('deadTree', [part(wood.geometry(), deadWood(), 'wood'), part(fr.geometry(), fruitMaterial(), 'fungi'), ...P.objects], [{ x: 0, z: 0, r: 0.29, height: 3 }], { anchors: P.anchors });
  });
}
