/**
 * Branch graph shared by every species. Nodes are stored in topological order (parent before child).
 * Growth: hand-authored scaffolds + space colonisation (light competition) or recursive shoots (apical control, tropism).
 * Radii follow the pipe model; `flex` accumulates along thin wood and drives the wind.
 */
import { perlin } from '../../core/noise.ts';
import type { Rng } from '../../core/rng.ts';

export type Vec = [number, number, number];
export const LIVE = 0, DEAD = 1, SCAFFOLD = 2, ROOT = 3, STUB = 4;
export const nrm = (v: Vec): Vec => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const crs = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const perp = (d: Vec): Vec => nrm(crs(d, Math.abs(d[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0]));
/** Direction leaving `d` at angle `tilt`, azimuth `az` around it. */
export function deviate(d: Vec, tilt: number, az: number): Vec {
  const a = perp(d), b = crs(d, a), s = Math.sin(tilt), c = Math.cos(tilt), ca = Math.cos(az) * s, sa = Math.sin(az) * s;
  return nrm([d[0] * c + a[0] * ca + b[0] * sa, d[1] * c + a[1] * ca + b[1] * sa, d[2] * c + a[2] * ca + b[2] * sa]);
}

export class Skel {
  x: number[] = []; y: number[] = []; z: number[] = []; par: number[] = []; tag: number[] = []; w: number[] = []; fix: number[] = [];
  r = new Float32Array(0); flex = new Float32Array(0); kids = new Int32Array(0);
  /** Continuation child of each node (thickest), and the wind phase inherited along each limb. */
  main = new Int32Array(0); phase = new Float32Array(0);
  get n() { return this.x.length; }
  /** `w` own pipe weight, `fix` minimum radius. */
  add(p: Vec, parent: number, tag = LIVE, w = 0, fix = 0): number {
    this.x.push(p[0]); this.y.push(p[1]); this.z.push(p[2]); this.par.push(parent); this.tag.push(tag); this.w.push(w); this.fix.push(fix);
    return this.x.length - 1;
  }
  pos(i: number): Vec { return [this.x[i]!, this.y[i]!, this.z[i]!]; }
  dir(i: number): Vec { const p = this.par[i]!; return p < 0 ? [0, 1, 0] : nrm([this.x[i]! - this.x[p]!, this.y[i]! - this.y[p]!, this.z[i]! - this.z[p]!]); }

  /** Smooth hand-drawn limb from control points [x, y, z, r]; gnarl bends it with coherent noise. Returns node ids. */
  limb(parent: number, pts: readonly (readonly [number, number, number, number])[], step: number, gnarl: number, seed: number, tag = SCAFFOLD): number[] {
    const P = parent >= 0 ? [[this.x[parent]!, this.y[parent]!, this.z[parent]!, pts[0]![3]] as const, ...pts] : [...pts], ids: number[] = [];
    let last = parent, total = 0;
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[Math.max(0, i - 1)]!, b = P[i]!, c = P[i + 1]!, d = P[Math.min(P.length - 1, i + 2)]!, L = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]), n = Math.max(1, Math.round(L / step));
      for (let k = i === 0 && parent < 0 ? 0 : 1; k <= n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t, f = (j: 0 | 1 | 2) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3);
        const s = total + L * t, g = gnarl * Math.min(1, s / 0.5), q = s * 1.5;
        const p: Vec = [f(0) + g * perlin(q, seed, 0.3), f(1) + g * 0.8 * perlin(q, seed, 7.7), f(2) + g * perlin(q, seed, 13.1)];
        last = this.add(p, last, tag, 0, b[3] + (c[3] - b[3]) * t); ids.push(last);
      }
      total += L;
    }
    return ids;
  }

  /** Pipe model: area-like sums with a solved exponent so that the root reaches `rootR`. */
  solve(tipR: number, rootR: number, segW = 0.05, eMin = 1.35, eMax = 2.6) {
    const n = this.n, W = new Float64Array(n), kids = (this.kids = new Int32Array(n)), r = (this.r = new Float32Array(n));
    for (let i = n - 1; i >= 0; i--) { if (!kids[i] && this.tag[i] !== ROOT) W[i]! += 1; W[i]! += segW + this.w[i]!; const p = this.par[i]!; if (p >= 0) { kids[p]!++; if (this.tag[i] !== ROOT) W[p]! += W[i]!; } }
    const e = Math.min(eMax, Math.max(eMin, Math.log(W[0]!) / Math.log(rootR / tipR)));
    for (let i = n - 1; i >= 0; i--) {
      const v = this.tag[i] === ROOT ? this.fix[i]! : tipR * Math.pow(Math.max(1, W[i]!), 1 / e);
      r[i] = Math.max(r[i]!, v, this.fix[i]!);
      const p = this.par[i]!; if (p >= 0 && this.tag[i] !== ROOT) r[p] = Math.max(r[p]!, r[i]! * 1.0005);
    }
    const flex = (this.flex = new Float32Array(n));
    for (let i = 1; i < n; i++) { const p = this.par[i]!; if (p < 0) continue; const ds = Math.hypot(this.x[i]! - this.x[p]!, this.y[i]! - this.y[p]!, this.z[i]! - this.z[p]!); flex[i] = Math.min(1.2, flex[p]! + (ds * 0.0062) / (r[i]! + 0.004)); }
    const main = (this.main = new Int32Array(n).fill(-1)), phase = (this.phase = new Float32Array(n));
    for (let i = 1; i < n; i++) { const p = this.par[i]!; if (p >= 0 && (main[p]! < 0 || r[i]! * (this.tag[i] === ROOT ? 0.1 : 1) > r[main[p]!]!)) main[p] = i; }
    for (let i = 1; i < n; i++) { const p = this.par[i]!; if (p >= 0) phase[i] = main[p] !== i && flex[p]! < 0.12 ? (i * 0.61803) % 1 : phase[p]!; }
    return e;
  }

  /** Laplacian relaxation of non-scaffold nodes, then coherent gnarl growing with distance from the scaffold. */
  relax(iter: number, k: number, gnarl: number, freq: number, seed: number) {
    const n = this.n, main = new Int32Array(n).fill(-1);
    for (let i = 0; i < n; i++) { const p = this.par[i]!; if (p >= 0 && main[p]! < 0) main[p] = i; }
    for (let q = 0; q < iter; q++) for (let i = 0; i < n; i++) {
      const p = this.par[i]!, c = main[i]!; if (this.tag[i] !== LIVE || p < 0 || c < 0) continue;
      for (const a of [this.x, this.y, this.z]) a[i] = a[i]! * (1 - k) + (a[p]! + a[c]!) * 0.5 * k;
    }
    if (gnarl) for (let i = 0; i < n; i++) {
      if (this.tag[i] !== LIVE) continue;
      const X = this.x[i]! * freq, Y = this.y[i]! * freq, Z = this.z[i]! * freq;
      this.x[i]! += gnarl * perlin(X, Y, Z + seed); this.y[i]! += gnarl * 0.7 * perlin(X + 31, Y, Z + seed); this.z[i]! += gnarl * perlin(X, Y + 17, Z + seed);
    }
  }
}

export interface Lump { c: Vec; r: Vec; n: number }
/** Attraction points inside ellipsoidal foliage masses, denser toward their upper shells, clear of the ground. */
export function attractors(lumps: readonly Lump[], rng: Rng, minY: number, shell = 0.55): Float32Array {
  const out: number[] = [];
  for (const l of lumps) for (let k = 0; k < l.n; k++) {
    const u = rng.next() * 2 - 1, a = rng.next() * 6.2832, s = Math.sqrt(1 - u * u), q = Math.pow(rng.next(), shell);
    const bump = 1 + 0.28 * perlin(l.c[0] * 3 + Math.cos(a) * s * 1.6, u * 1.6 + l.c[1], Math.sin(a) * s * 1.6 + l.c[2] * 3);
    const y = l.c[1] + u * l.r[1] * q * bump; if (y < minY) continue;
    out.push(l.c[0] + Math.cos(a) * s * l.r[0] * q * bump, y, l.c[2] + Math.sin(a) * s * l.r[2] * q * bump);
  }
  return new Float32Array(out);
}

export interface GrowOpts { step: number; influence: number; kill: number; iters: number; tropism: Vec; inertia: number; from?: (i: number) => boolean }
/** Space colonisation (Runions et al.). Attractors keep their nearest node; only new nodes are tested each round. */
export function colonise(sk: Skel, pts: Float32Array, o: GrowOpts, rng: Rng) {
  const n = pts.length / 3, cs = o.influence, grid = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (Math.floor(x / cs) + 64) * 16384 + (Math.floor(y / cs) + 64) * 128 + Math.floor(z / cs) + 64;
  for (let i = 0; i < n; i++) { const k = key(pts[i * 3]!, pts[i * 3 + 1]!, pts[i * 3 + 2]!), b = grid.get(k); if (b) b.push(i); else grid.set(k, [i]); }
  const near = new Int32Array(n).fill(-1), best = new Float32Array(n).fill(o.influence * o.influence), dead = new Uint8Array(n), k2 = o.kill * o.kill;
  const visit = (id: number) => {
    const x = sk.x[id]!, y = sk.y[id]!, z = sk.z[id]!;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const g = grid.get(key(x + a * cs, y + b * cs, z + c * cs)); if (!g) continue;
      for (let j = 0; j < g.length; j++) {
        const i = g[j]!; if (dead[i]) { g[j] = g[g.length - 1]!; g.pop(); j--; continue; }
        const dx = pts[i * 3]! - x, dy = pts[i * 3 + 1]! - y, dz = pts[i * 3 + 2]! - z, d = dx * dx + dy * dy + dz * dz;
        if (d < k2) dead[i] = 1; else if (d < best[i]!) { best[i] = d; near[i] = id; }
      }
    }
  };
  for (let i = 0; i < sk.n; i++) if (!o.from || o.from(i)) visit(i);
  const lastDir = new Map<number, Vec>();
  for (let it = 0; it < o.iters; it++) {
    const acc = new Map<number, Vec>();
    for (let i = 0; i < n; i++) {
      const id = near[i]!; if (dead[i] || id < 0) continue;
      const q = 1 / Math.sqrt(best[i]!), dx = (pts[i * 3]! - sk.x[id]!) * q, dy = (pts[i * 3 + 1]! - sk.y[id]!) * q, dz = (pts[i * 3 + 2]! - sk.z[id]!) * q, a = acc.get(id);
      if (a) { a[0] += dx; a[1] += dy; a[2] += dz; } else acc.set(id, [dx, dy, dz]);
    }
    if (!acc.size) break;
    const fresh: number[] = [];
    for (const [id, a] of acc) {
      const u = nrm(a), pd = sk.dir(id), v = nrm([u[0] + pd[0] * o.inertia + o.tropism[0] + rng.gauss() * 0.1, u[1] + pd[1] * o.inertia + o.tropism[1] + rng.gauss() * 0.1, u[2] + pd[2] * o.inertia + o.tropism[2] + rng.gauss() * 0.1]);
      const l = lastDir.get(id); if (l && l[0] * v[0] + l[1] * v[1] + l[2] * v[2] > 0.94) continue; // would duplicate an existing shoot
      lastDir.set(id, v); fresh.push(sk.add([sk.x[id]! + v[0] * o.step, sk.y[id]! + v[1] * o.step, sk.z[id]! + v[2] * o.step], id));
    }
    if (!fresh.length) break;
    for (const f of fresh) visit(f);
  }
}

export interface ShootLevel {
  /** Segment length, noise wander (rad per segment), tropism vector gaining strength along the shoot. */
  seg: number; wander: number; trop: Vec; tropGain: number;
  /** Lateral spacing (m), start fraction, insertion angle at base and tip, length ratio as function of position, whorl size. */
  gap: number; start: number; ang0: number; ang1: number; len: (t: number) => number; whorl: number; deadBelow?: number;
}
/** Recursive shoots with apical control for species with a clear leader. */
export function shoot(sk: Skel, from: number, dir: Vec, length: number, level: number, L: readonly ShootLevel[], rng: Rng, tag = LIVE, fixR = 0): number[] {
  const p = L[level]!, n = Math.max(2, Math.round(length / p.seg)), ds = length / n, ids: number[] = [];
  let id = from, d = dir, az = rng.next() * 6.283, acc = rng.next() * p.gap;
  for (let i = 1; i <= n; i++) {
    const t = i / n, g = (0.25 + p.tropGain * t) * ds;
    d = nrm([d[0] + p.trop[0] * g + rng.gauss() * p.wander, d[1] + p.trop[1] * g + rng.gauss() * p.wander, d[2] + p.trop[2] * g + rng.gauss() * p.wander]);
    id = sk.add([sk.x[id]! + d[0] * ds, sk.y[id]! + d[1] * ds, sk.z[id]! + d[2] * ds], id, tag, 0, fixR * (1 - 0.85 * t)); ids.push(id);
    const next = L[level + 1]; if (!next || t < p.start || i === n) continue;
    acc += ds;
    while (acc >= p.gap) {
      acc -= p.gap; const u = (t - p.start) / (1 - p.start), dead = p.deadBelow !== undefined && u < p.deadBelow;
      for (let k = 0; k < p.whorl; k++) {
        az += p.whorl > 1 ? 6.283 / p.whorl + rng.range(-0.35, 0.35) : 2.39996 + rng.range(-0.4, 0.4);
        const ln = p.len(u) * rng.range(0.72, 1.18) * (dead ? 0.45 : 1); if (ln < next.seg * 1.4) continue;
        shoot(sk, id, deviate(d, p.ang0 + (p.ang1 - p.ang0) * u + rng.range(-0.12, 0.12), az), ln, dead ? L.length - 1 : level + 1, L, rng, dead ? DEAD : tag, dead ? 0.0085 : 0);
      }
      az += p.whorl > 1 ? 0.9 : 0;
    }
  }
  return ids;
}
