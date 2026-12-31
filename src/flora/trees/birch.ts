/** Silver birch: slender leader, ascending limbs that arch over into weeping twigs, small shivering leaves. */
import type { Asset } from '../../core/asset.ts';
import { Rng } from '../../core/rng.ts';
import { perlin } from '../../core/noise.ts';
import { clothe, twigSites } from './clothe.ts';
import { Crown } from './crown.ts';
import { Foliage, leafShape } from './foliage.ts';
import { birchBark, leafMaterial } from './materials.ts';
import { LIVE, STUB, Skel, shoot, type ShootLevel, type Vec } from './skeleton.ts';
import { part, perches, timed, treeAsset } from './util.ts';
import { Wood } from './wood.ts';

export function createBirch(seed = 1): Asset {
  return timed('birch', () => {
    const rng = new Rng(4100 + seed * 77), sk = new Skel(), H = rng.range(5.2, 5.9), lean = rng.range(0, 6.28), lx = Math.cos(lean) * 0.32, lz = Math.sin(lean) * 0.32, R = rng.range(0.078, 0.092);
    const base = sk.add([0, -0.35, 0], -1, LIVE, 0, R * 1.05);
    const T: ShootLevel[] = [
      { seg: 0.16, wander: 0.032, trop: [0, 4, 0], tropGain: 0.6, gap: 0.115, start: 0.27, ang0: 1.0, ang1: 0.42, len: (t) => 0.32 + 1.32 * Math.pow(Math.sin(Math.PI * (0.14 + 0.83 * t)), 0.9), whorl: 1 },
      { seg: 0.1, wander: 0.1, trop: [0, -0.5, 0], tropGain: 2.4, gap: 0.085, start: 0.16, ang0: 0.85, ang1: 0.6, len: (t) => 0.62 - 0.32 * t, whorl: 1 },
      { seg: 0.085, wander: 0.07, trop: [0, -4.2, 0], tropGain: 3.2, gap: 9, start: 1, ang0: 0.6, ang1: 0.6, len: () => 0, whorl: 1 },
    ];
    const trunk = shoot(sk, base, [lx * 0.35, 1, lz * 0.35], H + 0.3, 0, T, rng);
    for (let k = 0; k < 3; k++) { const i = trunk[5 + k * 3]!, a = rng.next() * 6.28, d: Vec = [Math.cos(a), 0.35, Math.sin(a)], p = sk.pos(i); sk.limb(i, [[p[0] + d[0] * 0.085, p[1] + 0.025, p[2] + d[2] * 0.085, 0.0095], [p[0] + d[0] * 0.135, p[1] + 0.055, p[2] + d[2] * 0.135, 0.006]], 0.06, 0, k, STUB); }
    sk.solve(0.00135, R, 0.05);
    const { ids, pts } = twigSites(sk, 0.0036), crown = new Crown(0.26); crown.build(pts, ids.length, 17 / ids.length);
    const wood = new Wood(), leaves = new Foliage(122000, 62000), a = leafShape('birch0', [0.385, 0.33]), b = leafShape('birch1', [0.385, 0.33]);
    clothe(sk, ids, crown, null, leaves, {
      maxR: 0.0036, shapes: [a, a, b], target: 28000, perTwig: 1.7, twig: [0.012, 0.05], len: [0.047, 0.066], wide: [0.85, 1.05], tuft: 0.1, insertion: 1.0, fold: [0.04, 0.3], droop: [0.05, 0.4], up: 0.35, out: 0.75, rand: 0.75, hang: 0.7, minLight: 0.05, flutter: 1,
      tint: (r, open) => { const v = r.range(0.78, 1.22), y = r.next(); if (y < 0.03) return [0.27 * v, 0.2 * v, 0.03, r.range(0.2, 0.5)]; const w = r.next(); return [(0.05 + 0.022 * w + 0.01 * open) * v, (0.092 + 0.02 * w + 0.012 * open) * v, (0.022 - 0.004 * w) * v, 0.1 + 0.3 * r.next() ** 3]; },
    }, rng);
    wood.build(sk, {
      tile: 0.5, collar: 0.6, radial: (r) => (r > 0.055 ? 26 : r > 0.03 ? 14 : r > 0.012 ? 7 : r > 0.0045 ? 4 : 3), step: (r) => (r > 0.055 ? 0.055 : r > 0.03 ? 0.1 : r > 0.008 ? 0.14 : r > 0.003 ? 0.19 : 0.26),
      shape: (p, d, _r, chain) => { if (chain) return 1; const an = Math.atan2(d[2], d[0]), f = Math.exp(-Math.max(0, p[1]) / 0.13); return 1 + f * (0.42 + 0.42 * Math.pow(Math.abs(Math.cos(an * 2 + seed)), 2)) + 0.05 * perlin(d[0] * 2, p[1] * 3, d[2] * 2) + Math.max(0, 0.7 - p[1]) * 0.14 * perlin(d[0] * 5, p[1] * 9, d[2] * 5); },
      ao: (x, y, z) => Math.min(1, crown.sample(x, y, z)[3]! * 1.2 + 0.1) * (y < 0.3 ? 0.6 + 1.3 * Math.max(0, y) : 1),
    });
    const P = perches([13, 20, 27].map((i) => { const n = trunk[Math.min(i, trunk.length - 2)]!; return [sk.x[n]!, sk.y[n]! + 0.02, sk.z[n]!] as const; }).slice(2));
    return treeAsset('birch', [part(wood.geometry(), birchBark(), 'wood'), part(leaves.geometry(), leafMaterial(), 'leaves'), ...P.objects], [{ x: 0, z: 0, r: 0.14, height: 4 }], { anchors: P.anchors });
  });
}
