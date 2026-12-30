/** Old orchard apple: short leaning bole, open gnarled goblet crown, half-ripe fruit, windfalls in the grass. */
import type { Asset } from '../../core/asset.ts';
import { Rng } from '../../core/rng.ts';
import { perlin } from '../../core/noise.ts';
import { clothe, twigSites } from './clothe.ts';
import { Crown } from './crown.ts';
import { Foliage, leafShape } from './foliage.ts';
import { Fruit, groundY } from './fruit.ts';
import { fruitMaterial, leafMaterial, oakBark } from './materials.ts';
import { STUB, Skel, attractors, colonise, type Vec } from './skeleton.ts';
import { oakRelief, sampleRelief } from './texgen.ts';
import { part, perches, timed, treeAsset } from './util.ts';
import { Wood } from './wood.ts';

export function createAppleTree(): Asset {
  return timed('apple', () => {
    const rng = new Rng(77), sk = new Skel(), rel = oakRelief();
    const t = sk.limb(-1, [[0, -0.35, 0, 0.125], [0.02, 0.3, 0.01, 0.12], [0.13, 0.72, -0.03, 0.112], [0.16, 1.0, -0.05, 0.108]], 0.09, 0.05, 5), top = t[t.length - 1]!, G = 0.12;
    const a = sk.limb(top, [[0.02, 1.32, 0.12, 0.09], [-0.32, 1.68, 0.3, 0.058], [-0.62, 2.08, 0.32, 0.034], [-0.75, 2.45, 0.2, 0.018]], 0.09, G, 6);
    const b = sk.limb(top, [[0.42, 1.25, -0.16, 0.084], [0.82, 1.5, -0.2, 0.055], [1.12, 1.92, -0.05, 0.028]], 0.09, G, 7);
    const c = sk.limb(t[t.length - 3]!, [[0.08, 1.2, -0.42, 0.055], [-0.1, 1.55, -0.78, 0.036], [-0.05, 1.98, -0.95, 0.02]], 0.09, G, 8);
    const d = sk.limb(a[2]!, [[0.22, 1.7, 0.36, 0.045], [0.4, 2.1, 0.62, 0.028], [0.36, 2.5, 0.6, 0.016]], 0.09, G, 9);
    sk.limb(b[3]!, [[0.68, 1.75, 0.2, 0.03], [0.85, 2.15, 0.38, 0.016]], 0.08, 0.08, 10); void c; void d;
    sk.limb(t[t.length - 5]!, [[-0.05, 0.86, 0.13, 0.034], [-0.12, 0.92, 0.22, 0.03]], 0.06, 0.01, 11, STUB); sk.limb(b[6]!, [[1.08, 1.42, -0.42, 0.018], [1.2, 1.46, -0.56, 0.013]], 0.07, 0.02, 12, STUB);
    const n0 = sk.n;
    const pts = attractors([{ c: [-0.75, 2.4, 0.25], r: [0.68, 0.55, 0.65], n: 210 }, { c: [1.15, 2.05, -0.15], r: [0.62, 0.52, 0.62], n: 200 }, { c: [0.0, 2.05, -1.0], r: [0.68, 0.48, 0.5], n: 170 }, { c: [0.4, 2.55, 0.62], r: [0.62, 0.52, 0.58], n: 190 }, { c: [0.15, 2.7, -0.2], r: [0.7, 0.42, 0.6], n: 160 }, { c: [-0.75, 1.75, -0.45], r: [0.5, 0.32, 0.5], n: 90 }], rng, 1.42);
    colonise(sk, pts, { step: 0.07, influence: 0.55, kill: 0.125, iters: 60, tropism: [0, 0.22, 0], inertia: 0.35, from: (i) => i < n0 && sk.y[i]! > 1.35 && sk.tag[i] !== STUB }, rng);
    sk.relax(1, 0.3, 0.07, 3.1, 9); sk.solve(0.0021, 0.122, 0.05);
    const { ids, pts: sites } = twigSites(sk, 0.0062), crown = new Crown(0.2); crown.build(sites, ids.length, 24 / ids.length);
    const wood = new Wood(), leaves = new Foliage(72000, 46000), s0 = leafShape('apple0', [0.27, 0.22], [0.3, 0.62]), s1 = leafShape('apple1', [0.27, 0.22], [0.3, 0.62]);
    clothe(sk, ids, crown, wood, leaves, {
      maxR: 0.0062, shapes: [s0, s0, s1], target: 10800, perTwig: 3.6, twig: [0.04, 0.12], len: [0.066, 0.1], wide: [0.88, 1.1], tuft: 0.12, insertion: 0.95, fold: [0.12, 0.5], droop: [0.05, 0.5], up: 0.5, out: 0.6, rand: 0.55, hang: 0.25, minLight: 0.1, flutter: 0.7, twigR: 0.0016,
      tint: (r, open) => { const v = r.range(0.78, 1.22), y = r.next(); if (y < 0.03) return [0.2 * v, 0.16 * v, 0.03, 0.6]; const w = r.next(); return [(0.042 + 0.016 * w + 0.01 * open) * v, (0.08 + 0.014 * w + 0.01 * open) * v, (0.026 - 0.005 * w) * v, 0.15 + 0.4 * r.next() ** 2]; },
    }, rng);
    wood.build(sk, {
      tile: 0.5, collar: 0.8, radial: (r) => (r > 0.085 ? 48 : r > 0.045 ? 22 : r > 0.02 ? 10 : r > 0.008 ? 5 : 3), step: (r) => (r > 0.085 ? 0.03 : r > 0.045 ? 0.05 : r > 0.02 ? 0.075 : r > 0.006 ? 0.1 : 0.14),
      shape: (p, q, _r, chain) => { if (chain) return 1 + 0.12 * perlin(p[0] * 9 + q[0], p[1] * 9 + q[1], p[2] * 9 + q[2]); const an = Math.atan2(q[2], q[0]), f = Math.exp(-Math.max(0, p[1]) / 0.12); return 1 + f * (0.1 + 0.6 * Math.pow(Math.abs(Math.cos(an * 2 + 0.7)), 2)) + 0.07 * Math.cos(an * 3 + p[1] * 3) + 0.13 * perlin(q[0] * 2.2, p[1] * 4, q[2] * 2.2); },
      displace: (_p, _q, r, u, v, tag) => (r < 0.03 || tag === STUB ? 0 : (sampleRelief(rel, u, v) - 0.5) * Math.min(0.014, r * 0.13)),
      ao: (x, y, z) => Math.min(1, crown.sample(x, y, z)[3]! * 1.3 + 0.1) * (y < 0.3 ? 0.55 + 1.5 * Math.max(0, y) : 1),
    });
    const fr = new Fruit(), sun: Vec = [0, 0.75, -0.66];
    for (let k = 0, tries = 0; k < 46 && tries < 900; tries++) {
      const i = ids[Math.floor(rng.next() * ids.length)]!; if (sk.y[i]! < 1.5 || crown.sample(sk.x[i]!, sk.y[i]!, sk.z[i]!)[3]! < 0.18) continue;
      const cl = rng.next() < 0.35 ? 2 : 1; fr.wind = { flex: sk.flex[i]!, phase: sk.phase[i]! };
      for (let j = 0; j < cl; j++) { const r = rng.range(0.021, 0.028), off = j ? 0.045 : 0; fr.apple([sk.x[i]! + off, sk.y[i]! - r * 1.5 - 0.004, sk.z[i]! + off * 0.6], r, [rng.gauss() * 0.15 - off * 6, 1, rng.gauss() * 0.15], sun, rng.range(0.35, 0.95), rng, 10); k++; }
    }
    fr.wind = { flex: 0, phase: 0 };
    for (let k = 0; k < 11; k++) { const an = rng.next() * 6.28, q = rng.range(0.4, 1.7), x = Math.cos(an) * q, z = Math.sin(an) * q, r = rng.range(0.022, 0.029); fr.apple([x, groundY(x, z) + r * 0.85, z], r, [rng.gauss(), rng.range(-0.2, 0.8), rng.gauss()], sun, rng.range(0.3, 1.0), rng, 12); }
    const P = perches([[1.2, 1.475, -0.56], [-0.12, 0.95, 0.22]]);
    return treeAsset('apple', [part(wood.geometry(), oakBark(), 'wood'), part(leaves.geometry(), leafMaterial(), 'leaves'), part(fr.geometry(), fruitMaterial(), 'apples'), ...P.objects], [{ x: 0.03, z: 0, r: 0.19, height: 1.5 }], { anchors: P.anchors });
  });
}
