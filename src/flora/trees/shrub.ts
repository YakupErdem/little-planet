/** Hedgerow shrubs and ferns. Foliage uses spray cards: a real twig of several leaves per card. */
import type { Asset } from '../../core/asset.ts';
import { Rng } from '../../core/rng.ts';
import { perlin } from '../../core/noise.ts';
import { clothe, twigSites, type ClotheOpts } from './clothe.ts';
import { Crown } from './crown.ts';
import { Foliage, cardShape, leafShape } from './foliage.ts';
import { Fruit } from './fruit.ts';
import { fruitMaterial, leafMaterial, oakBark } from './materials.ts';
import { Skel, attractors, colonise, crs, nrm, type Lump, type Vec } from './skeleton.ts';
import { part, perches, timed, treeAsset } from './util.ts';
import { Wood } from './wood.ts';

export type ShrubKind = 'hawthorn' | 'elder' | 'fern';
export function createShrub(kind: ShrubKind, seed = 1): Asset { return timed(kind, () => (kind === 'fern' ? fern(seed) : bush(kind, seed))); }

function bush(kind: 'hawthorn' | 'elder', seed: number): Asset {
  const rng = new Rng(seed * 613 + (kind === 'elder' ? 7 : 0)), sk = new Skel(), thorn = kind === 'hawthorn', H = thorn ? rng.range(1.5, 1.8) : rng.range(1.35, 1.7), W = thorn ? 0.84 : 0.7, stems = thorn ? 4 : 5;
  const root = sk.add([0, -0.25, 0], -1, 0, 0, 0.034); let tall = root; const lumps: Lump[] = [];
  for (let k = 0; k < stems; k++) {
    const a = (k / stems) * 6.283 + rng.range(-0.4, 0.4), q = rng.range(0.3, 0.6) * W, h = H * rng.range(0.56, 0.78), r = rng.range(0.016, 0.03), c = Math.cos(a), s = Math.sin(a);
    const l = sk.limb(root, [[c * 0.1, -0.02, s * 0.1, r * 1.2], [c * q * 0.45, h * 0.42, s * q * 0.45, r], [c * q, h * 0.8, s * q, r * 0.6]], 0.07, thorn ? 0.07 : 0.03, seed * 9 + k); if (sk.y[l[l.length - 1]!]! > sk.y[tall]!) tall = l[l.length - 1]!;
    lumps.push({ c: [c * q * 1.25, h * rng.range(0.92, 1.1), s * q * 1.25], r: [W * 0.55, H * 0.24, W * 0.55], n: 85 }, { c: [c * q * 1.4, h * 0.5, s * q * 1.4], r: [W * 0.46, H * 0.27, W * 0.46], n: 70 }, { c: [c * q * 1.25, h * 0.27, s * q * 1.25], r: [W * 0.45, H * 0.17, W * 0.45], n: 48 });
  }
  lumps.push({ c: [0.05, H * 0.84, 0], r: [W * 0.55, H * 0.17, W * 0.5], n: 80 });
  colonise(sk, attractors(lumps, rng, 0.12), { step: 0.06, influence: 0.45, kill: 0.11, iters: 40, tropism: [0, thorn ? 0.1 : 0.35, 0], inertia: 0.4, from: (i) => sk.y[i]! > 0.12 }, rng);
  sk.relax(1, 0.3, thorn ? 0.05 : 0.02, 4, seed); sk.solve(0.0019, 0.036, 0.05);
  const { ids, pts } = twigSites(sk, 0.0062), crown = new Crown(0.16); crown.build(pts, ids.length, (thorn ? 10 : 8) / ids.length);
  const wood = new Wood(), fo = new Foliage(40000, 19000);
  const common = { maxR: 0.0062, tuft: 0.15, up: 0.6, out: 0.55, rand: 0.35, minLight: 0.02, twig: [0.015, 0.05] as const, twigR: 0.0014 };
  const o: ClotheOpts = thorn
    ? { ...common, shapes: [leafShape('thorn0', [0.45, 0.5]), leafShape('thorn1', [0.45, 0.5])], target: 7300, perTwig: 7, len: [0.056, 0.084], wide: [0.9, 1.1], insertion: 0.95, fold: [0.1, 0.4], droop: [0, 0.35], hang: 0.08, flutter: 0.6, tint: (r, open) => { const v = r.range(0.75, 1.25), y = r.next(); return y < 0.02 ? [0.11 * v, 0.1 * v, 0.025, 0.3] : [(0.036 + 0.02 * r.next()) * v, (0.072 + 0.014 * open) * v, 0.02 * v, 0.2]; } }
    : { ...common, shapes: [cardShape('elder0'), cardShape('elder1')], target: 1900, perTwig: 2, len: [0.17, 0.26], wide: [0.92, 1.05], insertion: 0.95, fold: [0.08, 0.3], droop: [0.1, 0.55], hang: 0.16, flutter: 0.5, tint: (r, open) => { const v = r.range(0.78, 1.22); return [(0.044 + 0.016 * r.next()) * v, (0.088 + 0.016 * open) * v, 0.024 * v, 0.15]; } };
  clothe(sk, ids, crown, wood, fo, o, rng);
  const extra = [];
  if (thorn) { // haws colouring up, in loose bunches on the outer twigs
    const fr = new Fruit();
    for (let k = 0, tries = 0; k < 30 && tries < 700; tries++) {
      const i = ids[Math.floor(rng.next() * ids.length)]!, S = crown.sample(sk.x[i]!, sk.y[i]!, sk.z[i]!); if (S[3]! < 0.36) continue; k++;
      fr.wind = { flex: sk.flex[i]!, phase: sk.phase[i]! }; const n = rng.int(2, 5), ripe = rng.next();
      for (let j = 0; j < n; j++) { const p: Vec = [sk.x[i]! + S[0]! * 0.07 + rng.gauss() * 0.013, sk.y[i]! - 0.012 + S[1]! * 0.05 + rng.gauss() * 0.01, sk.z[i]! + S[2]! * 0.07 + rng.gauss() * 0.013]; fr.stalk([sk.x[i]!, sk.y[i]!, sk.z[i]!], p, 0.0006, [0.07, 0.06, 0.025]); fr.berry(p, rng.range(0.0048, 0.0062), ripe < 0.25 ? [0.2, 0.15, 0.03] : [0.26, 0.022 + 0.04 * (1 - ripe), 0.016], rng.next()); }
    }
    extra.push(part(fr.geometry(), fruitMaterial(), 'haws'));
  } else {
    const um = cardShape('umbel'), s = fo.st;
    for (let k = 0, tries = 0; k < 17 && tries < 1500; tries++) { const i = ids[Math.floor(rng.next() * ids.length)]!, S = crown.sample(sk.x[i]!, sk.y[i]!, sk.z[i]!); if (sk.kids[i] || S[3]! < 0.5 || S[1]! < 0.15) continue; k++; const up = nrm([S[0]! * 0.5 + rng.gauss() * 0.12, 1, S[2]! * 0.5 + rng.gauss() * 0.12]), d = nrm(crs(up, [Math.cos(k), 0, Math.sin(k)])), w = rng.range(0.13, 0.2), p: Vec = [sk.x[i]! + S[0]! * 0.12 - d[0] * w / 2, sk.y[i]! + 0.05 + S[1]! * 0.09, sk.z[i]! + S[2]! * 0.12 - d[2] * w / 2]; Object.assign(s, { flex: sk.flex[i]!, phase: sk.phase[i]!, flutter: 0.15, r: 0.6, g: 0.56, b: 0.38, brown: 0.12, cx: up[0], cy: up[1], cz: up[2], ao: 1 }); fo.leaf(um, p, d, up, w, -0.14, 0.1); }
  }
  wood.build(sk, { tile: 0.4, collar: 0.4, minR: 0.0023, radial: (r) => (r > 0.03 ? 12 : r > 0.014 ? 7 : r > 0.007 ? 4 : 3), step: (r) => (r > 0.014 ? 0.06 : r > 0.005 ? 0.09 : 0.13), shape: (p, d) => 1 + 0.12 * perlin(p[0] * 14 + d[0], p[1] * 14 + d[1], p[2] * 14 + d[2]), ao: (x, y, z) => Math.min(1, crown.sample(x, y, z)[3]! * 1.2 + 0.08) });
  const P = perches([[sk.x[tall]!, sk.y[tall]! + 0.01, sk.z[tall]!]]);
  return treeAsset(kind, [part(wood.geometry(), oakBark(), 'wood'), part(fo.geometry(), leafMaterial(), 'leaves'), ...extra, ...P.objects], [{ x: 0, z: 0, r: 0.4, height: H }], { anchors: P.anchors });
}

function fern(seed: number): Asset {
  const rng = new Rng(seed * 331), fo = new Foliage(16000, 11000), wood = new Wood(), n = rng.int(13, 17), sh = [cardShape('fern0', 0.24), cardShape('fern1', 0.24), cardShape('fern2', 0.24)], s = fo.st;
  for (let k = 0; k < n; k++) {
    const inner = k / n, az = k * 2.39996 + rng.range(-0.25, 0.25), L = rng.range(0.52, 0.74) * (1 - 0.12 * inner), rise = 0.75 + 0.5 * inner + rng.range(-0.12, 0.12), ca = Math.cos(az), sa = Math.sin(az), ph = rng.next(), old = rng.next() < 0.1, twist = rng.range(-0.35, 0.35), v0 = rng.range(0.85, 1.15), N = 23;
    let p: Vec = [ca * 0.025, -0.02, sa * 0.025], el = rise + 0.35; const seg = L / N, side0: Vec = [-sa, 0, ca];
    for (let i = 0; i < N; i++) {
      const t = i / N; el -= (0.035 + 0.1 * t * t + 0.03 * t) * (1.25 - inner * 0.4); const ce = Math.cos(el), d: Vec = nrm([ca * ce - sa * twist * t * 0.3, Math.sin(el), sa * ce + ca * twist * t * 0.3]), q: Vec = [p[0] + d[0] * seg, p[1] + d[1] * seg, p[2] + d[2] * seg], fl = 0.75 * t * t;
      wood.spike(p, [q[0] + d[0] * seg * 0.3, q[1] + d[1] * seg * 0.3, q[2] + d[2] * seg * 0.3], 0.0026 * (1 - 0.75 * t), 0.4 + 0.6 * t, fl, ph);
      if (t > 0.16) for (const g of [-1, 1]) {
        const u = (t - 0.16) / 0.84, pl = L * 0.3 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.22 + 0.76 * u)), 0.85) * rng.range(0.92, 1.06), lift = rng.gauss() * 0.09, up = nrm(crs(side0, d)), U: Vec = up[1] < 0 ? [-up[0], -up[1], -up[2]] : up, dir = nrm([side0[0] * g + d[0] * 0.32 + U[0] * (0.12 + lift), side0[1] * g + d[1] * 0.32 + U[1] * (0.12 + lift), side0[2] * g + d[2] * 0.32 + U[2] * (0.12 + lift)]), v = v0 * rng.range(0.88, 1.12);
        [s.r, s.g, s.b] = old ? [0.15 * v, 0.1 * v, 0.03] : [(0.045 + 0.018 * u) * v, (0.098 + 0.02 * u) * v, 0.02 * v]; s.brown = old ? 0.6 : 0.1 + 0.25 * (rng.next() < 0.06 ? 1 : 0); s.flex = fl; s.phase = ph; s.flutter = 0.25; s.cx = ca * 0.45; s.cy = 0.85; s.cz = sa * 0.45; s.ao = 0.35 + 0.65 * Math.min(1, t * 1.4);
        fo.leaf(sh[(i + k) % 7 === 0 ? 2 : k % 2]!, [q[0] - dir[0] * pl * 0.07, q[1] - dir[1] * pl * 0.07, q[2] - dir[2] * pl * 0.07], dir, U, pl, 0.1, rng.range(0.12, 0.4));
      }
      p = q;
    }
  }
  return treeAsset('fern', [part(fo.geometry(), leafMaterial(), 'fronds'), part(wood.geometry(), oakBark(), 'stems', false)], []);
}
