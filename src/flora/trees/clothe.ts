/** Puts leaf-bearing twiglets on the thin wood of a skeleton: phototropic, denser outside, sparse and dark inside. */
import type { Rng } from '../../core/rng.ts';
import type { Crown } from './crown.ts';
import type { Foliage, LeafShape } from './foliage.ts';
import { type Skel, type Vec, LIVE, deviate, nrm } from './skeleton.ts';
import type { Wood } from './wood.ts';

export interface ClotheOpts {
  /** Wood thinner than this bears leaves. */
  maxR: number;
  shapes: readonly LeafShape[];
  /** Total leaves aimed for; leaves per twiglet at most `perTwig`. */
  target: number; perTwig: number;
  twig: readonly [number, number]; len: readonly [number, number]; wide: readonly [number, number];
  /** 0 leaves spread along the twiglet .. 1 crowded at its tip. */
  tuft: number; insertion: number; fold: readonly [number, number]; droop: readonly [number, number];
  /** Blade facing: weights of world up, crown-outward and randomness. */
  up: number; out: number; rand: number;
  /** Leaf axis pull: down (+) gives hanging leaves. */
  hang: number;
  /** Twigs below this openness lose their leaves. */
  minLight: number;
  flutter: number;
  /** sqrt-free linear albedo and browning per leaf. */
  tint: (rng: Rng, open: number, y: number) => readonly [number, number, number, number];
  /** Drop leaves entirely (rope corridor, trunk clearance). */
  reject?: (p: Vec) => boolean;
  twigR?: number; spikes?: boolean;
}
/** Candidate twig bases, used to build the light model before leaves exist. */
export function twigSites(sk: Skel, maxR: number): { ids: number[]; pts: number[] } {
  const ids: number[] = [], pts: number[] = [];
  for (let i = 1; i < sk.n; i++) if (sk.tag[i] === LIVE && sk.r[i]! < maxR) { ids.push(i); pts.push(sk.x[i]!, sk.y[i]!, sk.z[i]!); }
  return { ids, pts };
}
export function clothe(sk: Skel, ids: readonly number[], crown: Crown, wood: Wood | null, fo: Foliage, o: ClotheOpts, rng: Rng) {
  let units = 0; const lit = (open: number) => Math.min(1, Math.max(0, (open - o.minLight) / 0.12));
  for (const i of ids) { const w = crown.sample(sk.x[i]!, sk.y[i]!, sk.z[i]!)[3]!; units += (sk.kids[i] ? 1 : 2.2) * (0.55 + w) * lit(w); }
  const perUnit = o.target / (units * o.perTwig * 0.98);
  for (const i of ids) {
    const node = sk.pos(i), par = sk.pos(sk.par[i]!); let p = node; const L = crown.sample(p[0], p[1], p[2]), open = L[3]!, b: Vec = [L[0]!, L[1]!, L[2]!], tip = !sk.kids[i];
    if (rng.next() > lit(open)) continue;
    let m = perUnit * (tip ? 2.2 : 1) * (0.55 + open); m = Math.floor(m) + (rng.next() < m % 1 ? 1 : 0);
    const d = sk.dir(i), ph = sk.phase[i]!, fl = sk.flex[i]!;
    for (let k = 0; k < m; k++) {
      const w = tip && k === 0 ? 0 : rng.next() * 0.95; p = [node[0] + (par[0] - node[0]) * w, node[1] + (par[1] - node[1]) * w, node[2] + (par[2] - node[2]) * w];
      const az = rng.next() * 6.283, dv = tip && k === 0 ? d : deviate(d, rng.range(0.5, 1.15), az), lt = 0.45;
      const td = nrm([dv[0] + b[0] * lt, dv[1] + b[1] * lt + (0.12 - o.hang * 0.5), dv[2] + b[2] * lt]), tl = rng.range(o.twig[0], o.twig[1]);
      const e: Vec = [p[0] + td[0] * tl, p[1] + td[1] * tl, p[2] + td[2] * tl]; if (o.reject?.(e)) continue;
      const flex = Math.min(1.24, fl + tl * 0.7);
      if (wood && o.spikes !== false) wood.spike(p, e, o.twigR ?? 0.0019, 0.35 + 0.65 * open, fl, ph);
      const n = Math.max(1, Math.round(o.perTwig * rng.range(0.65, 1.3))), a0 = rng.next() * 6.283;
      for (let q = 0; q < n; q++) {
        const f = n === 1 ? 1 : q / (n - 1), t = 1 - (1 - f) * (1 - o.tuft), base: Vec = [p[0] + td[0] * tl * t, p[1] + td[1] * tl * t, p[2] + td[2] * tl * t];
        const ins = q === n - 1 ? 0.25 : o.insertion * rng.range(0.75, 1.2), ld0 = deviate(td, ins, a0 + q * 2.39996 + rng.gauss() * 0.2), ld = nrm([ld0[0] + b[0] * 0.15, ld0[1] - o.hang + b[1] * 0.1, ld0[2] + b[2] * 0.15]);
        const up = nrm([b[0] * o.out + rng.gauss() * o.rand, o.up + b[1] * o.out + rng.gauss() * o.rand, b[2] * o.out + rng.gauss() * o.rand]);
        const s = fo.st, c = o.tint(rng, open, base[1]), S = crown.sample(base[0] + ld[0] * 0.05, base[1] + ld[1] * 0.05, base[2] + ld[2] * 0.05);
        s.flex = flex; s.phase = ph; s.flutter = o.flutter; s.r = c[0]; s.g = c[1]; s.b = c[2]; s.brown = c[3]; s.cx = S[0]!; s.cy = S[1]!; s.cz = S[2]!; s.ao = Math.min(1, S[3]! * rng.range(0.85, 1.15) * 1.12);
        fo.leaf(o.shapes[Math.floor(rng.next() * o.shapes.length)]!, base, ld, up, rng.range(o.len[0], o.len[1]) * (0.78 + 0.3 * (1 - open)), rng.range(o.fold[0], o.fold[1]), rng.range(o.droop[0], o.droop[1]), rng.range(o.wide[0], o.wide[1]));
      }
    }
  }
}
