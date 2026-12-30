/** Scots pine: bare plated bole turning fox-red above, whorled limbs, needle tufts at the shoot ends, dead lower twigs, cones. */
import type { Asset } from '../../core/asset.ts';
import { Rng } from '../../core/rng.ts';
import { perlin } from '../../core/noise.ts';
import { twigSites } from './clothe.ts';
import { Crown } from './crown.ts';
import { Foliage, cardShape } from './foliage.ts';
import { Fruit, groundY } from './fruit.ts';
import { fruitMaterial, leafMaterial, pineBark } from './materials.ts';
import { DEAD, LIVE, Skel, crs, deviate, nrm, perp, shoot, type ShootLevel, type Vec } from './skeleton.ts';
import { pineRelief, sampleRelief } from './texgen.ts';
import { part, perches, timed, treeAsset } from './util.ts';
import { Wood } from './wood.ts';

export function createPine(seed = 1): Asset {
  return timed('pine', () => {
    const rng = new Rng(9100 + seed * 131), sk = new Skel(), H = rng.range(5.15, 5.7), R = rng.range(0.125, 0.15), la = rng.next() * 6.28, rel = pineRelief();
    const base = sk.add([0, -0.35, 0], -1, LIVE, 0, R * 1.04);
    const T: ShootLevel[] = [
      { seg: 0.17, wander: 0.04, trop: [0, 4, 0], tropGain: 0.7, gap: 0.36, start: 0.26, ang0: 1.5, ang1: 0.95, len: (t) => 0.5 + 1.6 * Math.pow(Math.sin(Math.PI * (0.16 + 0.68 * t)), 1.2) * (0.72 + 0.5 * Math.sin(t * 13 + seed)), whorl: 4, deadBelow: 0.27 },
      { seg: 0.12, wander: 0.11, trop: [0, 0.4, 0], tropGain: 1.5, gap: 0.11, start: 0.42, ang0: 0.95, ang1: 0.7, len: (t) => 0.6 - 0.26 * t, whorl: 1 },
      { seg: 0.085, wander: 0.12, trop: [0, 2.2, 0], tropGain: 1.5, gap: 0.1, start: 0.3, ang0: 0.8, ang1: 0.6, len: () => 0.2, whorl: 1 },
      { seg: 0.08, wander: 0.14, trop: [0, 1.4, 0], tropGain: 1.5, gap: 9, start: 1, ang0: 0.6, ang1: 0.6, len: () => 0, whorl: 1 },
    ];
    const trunk = shoot(sk, base, [Math.cos(la) * 0.1, 1, Math.sin(la) * 0.1], H + 0.3, 0, T, rng);
    sk.solve(0.0026, R, 0.05, 1.5);
    const { ids, pts } = twigSites(sk, 0.0062), crown = new Crown(0.28); crown.build(pts, ids.length, 34 / ids.length);
    const wood = new Wood(), needles = new Foliage(100000, 66000), side = [cardShape('pine0'), cardShape('pine1')], burst = cardShape('burst');
    const tipsN = ids.filter((i) => !sk.kids[i]).length, per = Math.min(1, 4700 / (tipsN * 1.25 + (ids.length - tipsN) * 0.55));
    for (const i of ids) {
      const tip = !sk.kids[i], p = sk.pos(i), S = crown.sample(p[0], p[1], p[2]), open = S[3]!; if (rng.next() > (tip ? 1 : 0.55) * per * Math.min(1, 0.25 + open * 2.2)) continue;
      const b: Vec = [S[0]!, S[1]!, S[2]!], pd = sk.dir(i), d = nrm([pd[0] + b[0] * 0.25, pd[1] + 0.22 + b[1] * 0.2, pd[2] + b[2] * 0.25]), len = rng.range(0.165, 0.235) * (tip ? 1.05 : 0.85), o: Vec = [p[0] - d[0] * len * 0.32, p[1] - d[1] * len * 0.32, p[2] - d[2] * len * 0.32], s = needles.st, v = rng.range(0.75, 1.25), old = !tip && rng.next() < 0.13;
      s.flex = sk.flex[i]!; s.phase = sk.phase[i]!; s.flutter = 0.12; [s.r, s.g, s.b] = old ? [0.17 * v, 0.105 * v, 0.035] : [0.031 * v, 0.057 * v, 0.024 * v]; s.brown = old ? 0.6 : 0.05; s.cx = b[0]; s.cy = b[1]; s.cz = b[2]; s.ao = Math.min(1, open * 1.25);
      const e = perp(d), g = crs(d, e), t0 = rng.next() * 3.14, sh = side[i % 2]!;
      for (let k = 0; k < 2; k++) { const a = t0 + k * 1.5708; needles.leaf(sh, o, d, [e[0] * Math.cos(a) + g[0] * Math.sin(a), e[1] * Math.cos(a) + g[1] * Math.sin(a), e[2] * Math.cos(a) + g[2] * Math.sin(a)], len * 1.15, 0.12, 0.05); }
      if (tip || rng.next() < 0.4) { const w = len * 0.95, u = deviate(e, 0.15, t0), c: Vec = [o[0] + d[0] * len * 0.52 - u[0] * w * 0.5, o[1] + d[1] * len * 0.52 - u[1] * w * 0.5, o[2] + d[2] * len * 0.52 - u[2] * w * 0.5]; needles.leaf(burst, c, u, d, w, 0.3, 0); }
    }
    wood.build(sk, {
      tile: 0.7, collar: 0.5, minR: 0.0024, radial: (r) => (r > 0.1 ? 48 : r > 0.06 ? 28 : r > 0.03 ? 12 : r > 0.012 ? 6 : r > 0.0055 ? 4 : 3), step: (r) => (r > 0.1 ? 0.045 : r > 0.06 ? 0.07 : r > 0.02 ? 0.12 : r > 0.007 ? 0.16 : 0.22),
      shape: (p, d, _r, chain) => { if (chain) return 1; const an = Math.atan2(d[2], d[0]), f = Math.exp(-Math.max(0, p[1]) / 0.15); return 1 + f * (0.38 + 0.4 * Math.pow(Math.abs(Math.cos(an * 2.5 + seed)), 2)) + 0.05 * perlin(d[0] * 2, p[1] * 2.5, d[2] * 2); },
      displace: (p, _d, r, u, v) => (r < 0.055 ? 0 : (sampleRelief(rel, u, v) - 0.5) * Math.min(0.013, r * 0.1) * (p[1] < 3 ? 1 : 0.5)),
      ao: (x, y, z) => Math.min(1, crown.sample(x, y, z)[3]! * 1.2 + 0.12) * (y < 0.35 ? 0.55 + 1.3 * Math.max(0, y) : 1), paint: (_x, _y, _z, _r, tag) => (tag === DEAD ? 0.42 : 0),
    });
    const fr = new Fruit();
    for (let k = 0; k < 11; k++) { const a = rng.next() * 6.28, q = rng.range(0.45, 1.9), x = Math.cos(a) * q, z = Math.sin(a) * q, l = rng.range(0.042, 0.058); fr.cone([x, groundY(x, z) + l * 0.3, z], [Math.cos(a * 3), rng.range(-0.1, 0.25), Math.sin(a * 3)], l, rng.range(0.5, 1)); }
    for (let k = 0, i = 0; k < 10 && i < ids.length; i += 1 + Math.floor(rng.next() * (ids.length / 12))) { const n = ids[i]!; if (sk.y[n]! < 2.4) continue; fr.wind = { flex: sk.flex[n]!, phase: sk.phase[n]! }; const p = sk.pos(n); fr.cone([p[0], p[1] - 0.026, p[2]], [0.2, -1, 0.15], 0.044, 0.15); k++; }
    // birds favour the bare dead snags below the crown
    const snags: Vec[] = []; for (let i = 1; i < sk.n && snags.length < 3; i++) if (sk.tag[i] === DEAD && sk.kids[i] && Math.hypot(sk.x[i]!, sk.z[i]!) > 0.3 && sk.r[i]! > 0.0035 && snags.every((s) => Math.abs(s[1] - sk.y[i]!) > 0.2)) snags.push([sk.x[i]!, sk.y[i]! + sk.r[i]!, sk.z[i]!]);
    const P = perches(snags);
    return treeAsset('pine', [part(wood.geometry(), pineBark(), 'wood'), part(needles.geometry(), leafMaterial(), 'needles'), part(fr.geometry(), fruitMaterial(), 'cones'), ...P.objects], [{ x: 0, z: 0, r: 0.2, height: 5 }], { anchors: P.anchors });
  });
}
