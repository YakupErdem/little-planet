/** The hero: a very old open-grown oak with buttressed base, healed scar, dead stubs and a low limb carrying the swing. */
import type { Asset } from '../../core/asset.ts';
import { Rng } from '../../core/rng.ts';
import { perlin, smoothstep } from '../../core/noise.ts';
import { clothe, twigSites } from './clothe.ts';
import { Crown } from './crown.ts';
import { Foliage, leafShape } from './foliage.ts';
import { leafMaterial, oakBark } from './materials.ts';
import { DEAD, ROOT, STUB, Skel, attractors, colonise, shoot, type Lump } from './skeleton.ts';
import { createSwing } from './swing.ts';
import { oakRelief, sampleRelief } from './texgen.ts';
import { part, perches, timed, treeAsset } from './util.ts';
import { Wood } from './wood.ts';

/** Where the rope is tied: metres along +X, limb centre height. */
export const SWING_X = 2.02;
const LUMPS: Lump[] = [
  { c: [0.1, 6.1, -0.1], r: [1.65, 0.95, 1.55], n: 600 }, { c: [-1.8, 5.65, 0.65], r: [1.3, 0.95, 1.25], n: 480 }, { c: [1.95, 5.5, 0.75], r: [1.35, 0.92, 1.3], n: 500 },
  { c: [-0.45, 5.45, -1.9], r: [1.45, 0.95, 1.2], n: 470 }, { c: [-2.55, 4.35, -0.55], r: [1.05, 0.8, 1.25], n: 380 }, { c: [2.75, 4.25, -0.75], r: [1.1, 0.75, 1.15], n: 380 },
  { c: [0.35, 4.55, 2.2], r: [1.4, 0.85, 1.05], n: 420 }, { c: [1.0, 4.15, -2.55], r: [1.2, 0.75, 0.95], n: 340 }, { c: [-1.85, 3.75, 1.95], r: [1.05, 0.7, 1.0], n: 320 },
  { c: [3.35, 3.35, 0.35], r: [0.8, 0.55, 0.95], n: 250 }, { c: [-1.75, 3.45, -1.95], r: [1.0, 0.6, 0.85], n: 240 }, { c: [2.2, 3.6, 1.75], r: [0.9, 0.6, 0.8], n: 210 },
];

export function createOak(): Asset {
  return timed('oak', () => {
    const rng = new Rng(20260), sk = new Skel();
    const trunk = sk.limb(-1, [[0.02, -0.42, 0, 0.4], [0.0, 0.35, 0.0, 0.39], [0.05, 1.3, 0.03, 0.372], [-0.03, 2.05, -0.02, 0.36], [0.0, 2.6, 0.03, 0.31]], 0.12, 0.05, 3);
    const nodeAt = (y: number) => trunk.reduce((a, b) => (Math.abs(sk.y[b]! - y) < Math.abs(sk.y[a]! - y) ? b : a));
    const top = trunk[trunk.length - 1]!;
    const A = sk.limb(top, [[-0.16, 3.25, 0.12, 0.235], [-0.52, 4.05, 0.28, 0.175], [-0.42, 4.95, 0.02, 0.115], [-0.05, 5.7, -0.15, 0.06]], 0.13, 0.09, 21);
    const B = sk.limb(nodeAt(2.45), [[0.42, 3.02, -0.12, 0.2], [0.92, 3.75, 0.02, 0.15], [1.28, 4.55, 0.42, 0.1], [1.62, 5.2, 0.6, 0.05]], 0.13, 0.09, 22);
    const C = sk.limb(nodeAt(2.28), [[0.08, 2.85, -0.62, 0.165], [-0.14, 3.55, -1.2, 0.12], [-0.4, 4.4, -1.6, 0.07]], 0.13, 0.08, 23);
    const D = sk.limb(nodeAt(2.1), [[-0.58, 2.62, -0.08, 0.17], [-1.3, 3.05, -0.38, 0.135], [-2.0, 3.72, -0.42, 0.085], [-2.45, 4.25, -0.5, 0.05]], 0.13, 0.1, 24);
    const E = sk.limb(nodeAt(2.35), [[0.05, 2.85, 0.6, 0.15], [0.22, 3.4, 1.3, 0.11], [0.32, 4.15, 1.95, 0.06]], 0.13, 0.08, 25);
    const low = sk.limb(nodeAt(2.0), [[0.52, 2.3, 0.02, 0.165], [1.15, 2.52, -0.05, 0.142], [SWING_X, 2.5, 0.0, 0.122], [2.62, 2.6, 0.1, 0.095], [3.05, 2.92, 0.2, 0.06]], 0.11, 0.035, 26);
    sk.limb(B[7]!, [[1.45, 3.65, -0.45, 0.085], [2.3, 3.95, -0.7, 0.045]], 0.12, 0.08, 27);
    sk.limb(C[6]!, [[0.45, 3.45, -1.75, 0.07], [0.85, 3.9, -2.25, 0.035]], 0.12, 0.08, 28);
    sk.limb(D[6]!, [[-1.35, 3.1, 0.75, 0.07], [-1.75, 3.5, 1.45, 0.035]], 0.12, 0.08, 29);
    sk.limb(D[8]!, [[-1.6, 3.1, -1.05, 0.055], [-1.75, 3.3, -1.6, 0.03]], 0.12, 0.08, 30);
    void E; void low;
    // dead wood: snapped stubs on the trunk, one bare antler still in the crown
    sk.limb(nodeAt(1.72), [[-0.42, 1.92, -0.28, 0.075], [-0.62, 2.02, -0.44, 0.062]], 0.09, 0.02, 31, STUB);
    sk.limb(low[5]!, [[1.02, 2.72, -0.3, 0.035], [1.12, 2.86, -0.52, 0.026]], 0.08, 0.02, 32, STUB);
    sk.limb(A[4]!, [[-0.72, 3.72, 0.72, 0.045], [-0.88, 3.86, 1.05, 0.034]], 0.09, 0.03, 33, STUB);
    const snag = [{ seg: 0.09, wander: 0.2, trop: [0, 0.6, 0] as [number, number, number], tropGain: 1, gap: 0.17, start: 0.25, ang0: 0.8, ang1: 0.7, len: (t: number) => 0.42 * (1 - t * 0.6), whorl: 1 }, { seg: 0.07, wander: 0.25, trop: [0, 0.5, 0] as [number, number, number], tropGain: 1, gap: 9, start: 1, ang0: 0.7, ang1: 0.7, len: () => 0, whorl: 1 }];
    shoot(sk, D[9]!, [-0.55, 0.35, 0.7], 1.25, 0, snag, rng, DEAD, 0.026); shoot(sk, C[4]!, [0.75, 0.05, -0.6], 0.95, 0, snag, rng, DEAD, 0.02);
    const scaffoldEnd = sk.n;
    const pts = attractors(LUMPS, rng, 2.55);
    colonise(sk, pts, { step: 0.105, influence: 0.85, kill: 0.2, iters: 80, tropism: [0, 0.1, 0], inertia: 0.45, from: (i) => i < scaffoldEnd && sk.tag[i] !== DEAD && sk.tag[i] !== STUB && sk.y[i]! > 2.45 && Math.hypot(sk.x[i]!, sk.z[i]!) > 0.45 }, rng);
    sk.relax(2, 0.35, 0.09, 1.9, 5);
    // surface roots continue the buttresses, follow the falling ground and dive
    const roots: { a: number; w: number; h: number }[] = [];
    for (let k = 0; k < 8; k++) {
      const a = k * 0.785 + rng.range(-0.2, 0.2) + 0.25, big = k % 3 !== 1, L = big ? rng.range(1.2, 1.85) : rng.range(0.7, 1.1), r = big ? rng.range(0.1, 0.13) : 0.075, bend = rng.range(-0.5, 0.5), p: [number, number, number, number][] = [];
      roots.push({ a, w: big ? 0.34 : 0.24, h: big ? 0.5 : 0.28 });
      for (const [f, dy, q] of [[0.3, 0.07, 1.05], [0.45, 0.015, 0.95], [0.62, -0.015, 0.78], [0.8, -0.075, 0.55], [1, -0.3, 0.25]] as const) { const d = Math.max(0.34, f * L), an = a + bend * (f - 0.3); p.push([Math.cos(an) * d, dy - (d * d) / 44, Math.sin(an) * d, r * q]); }
      sk.limb(nodeAt(0.2), p, 0.1, 0.05, 50 + k, ROOT);
    }
    sk.solve(0.0031, 0.385, 0.05);

    const { ids, pts: sites } = twigSites(sk, 0.0092), crown = new Crown(0.3);
    crown.build(sites, ids.length, 150 / ids.length);
    const wood = new Wood(), leaves = new Foliage(262000, 172000), rel = oakRelief();
    const S = [leafShape('oak0', [0.2, 0.3], [0.33, 0.76]), leafShape('oak1', [0.2, 0.3], [0.33, 0.76]), leafShape('oak2', [0.2, 0.3], [0.33, 0.76]), leafShape('oak3', [0.2, 0.3], [0.33, 0.76])];
    clothe(sk, ids, crown, wood, leaves, {
      maxR: 0.0092, shapes: [S[0]!, S[2]!, S[0]!, S[2]!, S[1]!, S[1]!, S[3]!], target: 40000, perTwig: 7, twig: [0.05, 0.13], len: [0.092, 0.135], wide: [0.88, 1.12],
      tuft: 0.55, insertion: 1.05, fold: [0.08, 0.42], droop: [0.0, 0.35], up: 0.6, out: 0.6, rand: 0.42, hang: 0.12, minLight: 0.13, flutter: 0.8,
      reject: (p) => p[1] < 2.36 || Math.hypot(p[0], p[2]) < 0.4 || (p[1] < 2.75 && Math.abs(p[0] - SWING_X) < 0.32),
      tint: (r, open) => {
        const v = r.range(0.78, 1.22), y = r.next();
        if (y < 0.022) return [0.2 * v, 0.165 * v, 0.03, r.range(0.35, 0.7)]; // turned
        if (y < 0.034) return [0.13 * v, 0.075 * v, 0.03, 0.95]; // dead, still hanging
        const warm = r.next(), sun = Math.min(1, open * 1.3);
        return [(0.038 + 0.016 * warm + 0.009 * sun) * v, (0.076 + 0.012 * warm + 0.012 * sun) * v, (0.021 - 0.005 * warm) * v, 0.12 + 0.3 * r.next() ** 3];
      },
    }, rng);

    const flareR = (y: number) => Math.exp(-Math.max(0, y + 0.02) / 0.2);
    wood.build(sk, {
      tile: 0.8, collar: 0.75, minR: 0.0034,
      radial: (r) => (r > 0.25 ? 104 : r > 0.17 ? 40 : r > 0.1 ? 24 : r > 0.05 ? 12 : r > 0.025 ? 7 : r > 0.011 ? 4 : 3),
      step: (r) => (r > 0.25 ? 0.026 : r > 0.17 ? 0.05 : r > 0.1 ? 0.065 : r > 0.04 ? 0.1 : r > 0.012 ? 0.15 : 0.24),
      shape: (p, d, r, chain) => {
        if (chain !== 0) return 1 + (p[1] < 0.3 ? 0.24 + 0.2 * d[1] : 0.07) * perlin(p[0] * 4 + d[0] * 1.3, p[1] * 4 + d[1] * 1.3, p[2] * 4 + d[2] * 1.3);
        const a = Math.atan2(d[2], d[0]), fl = flareR(p[1]); let q = 0;
        for (const b of roots) { let e = Math.abs(a - b.a); e = Math.min(e % 6.2832, 6.2832 - (e % 6.2832)); q = Math.max(q, b.h * Math.exp(-(e * e) / (b.w * b.w))); }
        const flute = 0.05 * Math.cos(a * 3 + p[1] * 0.7) + 0.035 * Math.cos(a * 5 - p[1] * 1.1 + 1);
        // burrs, and a long healed wound on the front with a rolled lip round a dark hollow
        const lump = 0.085 * perlin(d[0] * 1.6, p[1] * 1.7, d[2] * 1.6 + 4) + 0.03 * perlin(d[0] * 4, p[1] * 4.5, d[2] * 4), ex = (a + 1.95) / 0.42, ey = (p[1] - 1.28) / 0.33, w = Math.sqrt(ex * ex + ey * ey);
        const scar = -0.72 * smoothstep(0.6, 0.2, w) + 0.13 * Math.exp(-(((w - 0.86) / 0.2) ** 2));
        const b2 = Math.exp(-(((a - 0.9) / 0.3) ** 2) - ((p[1] - 0.95) / 0.17) ** 2) * 0.16;
        return 1 + fl * (0.16 + q * 1.25) + flute + lump + scar + b2; void r;
      },
      displace: (p, d, r, u, v, tag) => { if (r < 0.055) return 0; const a = Math.atan2(d[2], d[0]), hole = r > 0.25 && Math.hypot((a + 1.95) / 0.42, (p[1] - 1.28) / 0.33) < 0.6; return hole || tag === ROOT ? 0 : (sampleRelief(rel, u, v) - 0.55) * Math.min(0.036, r * 0.13); },
      ao: (x, y, z) => { const h = Math.hypot(x, z), a = Math.atan2(z, x); let o = Math.min(1, crown.sample(x, y, z)[3]! * 1.5 + 0.12); if (y < 0.5 && h < 1.5) o *= 0.5 + 0.5 * smoothstep(-0.05, 0.4, y); if (h < 0.55 && y > 0.8 && y < 1.7) o *= 0.12 + 0.88 * smoothstep(0.3, 0.75, Math.hypot((a + 1.95) / 0.42, (y - 1.28) / 0.33)); return o; },
      paint: (x, y, z, r, tag) => (tag === DEAD ? 0.55 : r < 0.16 && r > 0.08 && y < 2.8 && Math.abs(z) < 0.3 ? Math.exp(-(((x - SWING_X) / 0.075) ** 2)) : 0),
    });
    // limb centre at the rope
    let li = low[0]!; for (const i of low) if (Math.abs(sk.x[i]! - SWING_X) < Math.abs(sk.x[li]! - SWING_X)) li = i;
    const swing = createSwing(sk.pos(li), sk.r[li]!);
    const on = (i: number): [number, number, number] => [sk.x[i]!, sk.y[i]! + sk.r[i]! * 1.02, sk.z[i]!], P = perches([on(low[13]!), on(low[20]!), [-0.62, 2.09, -0.44], [1.12, 2.89, -0.52]]);
    if (import.meta.env.DEV) console.info('[trees] oak nodes', sk.n, 'wood', wood.tris, 'leaves', leaves.tris, 'sites', ids.length);
    return treeAsset('oak', [part(wood.geometry(), oakBark(), 'wood'), part(leaves.geometry(), leafMaterial(), 'leaves'), swing.object, ...P.objects], [{ x: 0, z: 0, r: 0.52, height: 2.4 }], { update: swing.update, anchors: { swing: swing.object, tyre: swing.tyre, ...P.anchors } });
  });
}
