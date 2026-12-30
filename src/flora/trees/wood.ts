/**
 * Skeleton -> bark mesh. Each chain of nodes becomes one tube whose radial resolution follows its radius
 * (rings of different resolution are zipped together), with branch collars, real bark relief on thick wood,
 * jagged broken ends, and per-vertex weathering + wind data.
 *   aux  (unorm8x4) x sqrt(radius / 0.5), y ambient occlusion, z per-limb random, w exposed wood / rope wear
 *   sway (unorm8x4) x flex / 1.25, y phase, z flutter, w height / 8 m
 */
import * as THREE from 'three/webgpu';
import { DEAD, ROOT, STUB, type Skel, type Vec, crs, nrm, perp } from './skeleton.ts';

export interface WoodOpts {
  /** Bark tile size in metres at full scale. */
  tile: number;
  radial: (r: number) => number;
  step: (r: number) => number;
  /** Additional radius for a surface point: angle-independent of tube resolution. */
  displace?: (p: Vec, out: Vec, r: number, u: number, v: number, tag: number) => number;
  /** Radius multiplier for non-circular trunks (root flare, flutes). */
  shape?: (p: Vec, out: Vec, r: number, chain: number) => number;
  ao?: (x: number, y: number, z: number) => number;
  /** Extra "special" channel 0..1. */
  paint?: (x: number, y: number, z: number, r: number, tag: number) => number;
  /** Swell the parent around thick children. */
  collar?: number;
  /** Skip wood thinner than this (leaves hide it). */
  minR?: number;
}
export class Wood {
  pos: number[] = []; uv: number[] = []; aux: number[] = []; sway: number[] = []; idx: number[] = []; weld: number[] = [];
  private seamless: [number, number][] = [];
  get tris() { return this.idx.length / 3; }

  build(sk: Skel, o: WoodOpts) {
    const n = sk.n, starts: number[] = [], byParent = new Map<number, number[]>();
    for (let i = 0; i < n; i++) { const p = sk.par[i]!; if (p < 0) starts.push(i); else if (sk.main[p] !== i) { starts.push(i); const l = byParent.get(p); if (l) l.push(i); else byParent.set(p, [i]); } }
    let chain = 0;
    for (const s of starts) {
      const ids: number[] = [], p0 = sk.par[s]!; if (p0 >= 0) ids.push(p0);
      for (let i = s; i >= 0; i = sk.main[i]!) ids.push(i);
      if (ids.length < 2 || sk.r[s]! < (o.minR ?? 0)) continue;
      this.tube(sk, ids, p0 >= 0, chain++, byParent, o);
    }
  }

  private tube(sk: Skel, ids: number[], child: boolean, chain: number, byParent: Map<number, number[]>, o: WoodOpts) {
    const m = ids.length, rnd = (chain * 0.7548776662) % 1, tag = sk.tag[ids[m - 1]!]!, broken = tag === STUB, r1 = child ? sk.r[ids[1]!]! : sk.r[ids[0]!]!, Rp = child ? sk.r[ids[0]!]! : 0;
    const collars: { p: Vec; d: Vec; r: number }[] = [];
    if (o.collar && r1 > 0.03) for (const id of ids) for (const c of byParent.get(id) ?? []) if (sk.r[c]! > 0.012 && sk.tag[c] !== ROOT) collars.push({ p: sk.pos(id), d: sk.dir(c), r: sk.r[c]! });
    // arc-length walk over a Catmull-Rom spline through the nodes
    const X = (a: number[], i: number) => a[ids[Math.max(0, Math.min(m - 1, i))]!]!;
    const at = (a: number[], i: number, t: number) => { const p = X(a, i - 1), q = X(a, i), r = X(a, i + 1), s = X(a, i + 2), t2 = t * t; return 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t2 + (3 * q - p - 3 * r + s) * t2 * t); };
    const nU = Math.max(1, Math.round((6.283 * r1) / o.tile)); let v = rnd * 7.3, s = 0, prev = -1, prevN = 0, prevBase: Vec | null = null, N: Vec = [1, 0, 0], T: Vec = [0, 1, 0], first = true;
    const lens: number[] = [0]; for (let i = 1; i < m; i++) { const a = ids[i - 1]!, b = ids[i]!; lens.push(lens[i - 1]! + Math.hypot(sk.x[b]! - sk.x[a]!, sk.y[b]! - sk.y[a]!, sk.z[b]! - sk.z[a]!)); }
    const total = lens[m - 1]!; let seg = 0, at_ = 0;
    for (let guard = 0; guard < 4000; guard++) {
      while (seg < m - 2 && lens[seg + 1]! < at_) seg++;
      const L = lens[seg + 1]! - lens[seg]! || 1e-6, t = Math.min(1, (at_ - lens[seg]!) / L), ia = ids[seg]!, ib = ids[seg + 1]!, last = at_ >= total - 1e-6;
      const c: Vec = [at(sk.x, seg, t), at(sk.y, seg, t), at(sk.z, seg, t)], ra = child && seg === 0 ? r1 : sk.r[ia]!;
      let r = ra + (sk.r[ib]! - ra) * t; if (last && !broken) r *= 0.55;
      if (child) { const ex = Math.max(0, at_ - Rp * 0.85); r *= 1 + 0.42 * Math.exp(-ex / (1.1 * r1)); r = Math.min(r, Math.max(Rp * 0.94, r1)); }
      const e = 0.02, t2 = Math.min(1, t + e), t1 = t2 - 2 * e, nt = nrm([at(sk.x, seg, t2) - at(sk.x, seg, Math.max(0, t1)), at(sk.y, seg, t2) - at(sk.y, seg, Math.max(0, t1)), at(sk.z, seg, t2) - at(sk.z, seg, Math.max(0, t1))]);
      if (first) { T = nt; N = perp(T); } else { const k = N[0] * nt[0] + N[1] * nt[1] + N[2] * nt[2]; N = nrm([N[0] - nt[0] * k, N[1] - nt[1] * k, N[2] - nt[2] * k]); T = nt; }
      const B = crs(T, N);
      if (prevBase) { const ds = Math.hypot(c[0] - prevBase[0], c[1] - prevBase[1], c[2] - prevBase[2]); v += (ds * nU) / (6.283 * Math.max(r, 0.012)); }
      const q = o.radial(r), base = this.pos.length / 3, fl = sk.flex[ia]! + (sk.flex[ib]! - sk.flex[ia]!) * t, ph = sk.phase[ib]!;
      const ring = (rad: number, push: (a: number) => number, sp: number, b0: number) => {
        for (let j = 0; j <= q; j++) {
          const a = (j / q) * 6.28318, ca = Math.cos(a), sa = Math.sin(a), d: Vec = [N[0] * ca + B[0] * sa, N[1] * ca + B[1] * sa, N[2] * ca + B[2] * sa], u = (j / q) * nU + rnd;
          let R = rad; if (o.shape) R *= o.shape(c, d, r, chain);
          for (const k of collars) { const wx = c[0] + d[0] * R - k.p[0], wy = c[1] + d[1] * R - k.p[1], wz = c[2] + d[2] * R - k.p[2], f = d[0] * k.d[0] + d[1] * k.d[1] + d[2] * k.d[2]; if (f < 0.1) continue; const al = wx * k.d[0] + wy * k.d[1] + wz * k.d[2], d2 = wx * wx + wy * wy + wz * wz - al * al; R += k.r * o.collar! * f * Math.exp(-d2 / (2.1 * k.r * k.r)); }
          if (o.displace) R += o.displace(c, d, r, u, v, tag);
          const ax = push(j), x = c[0] + d[0] * R + T[0] * ax, y = c[1] + d[1] * R + T[1] * ax, z = c[2] + d[2] * R + T[2] * ax;
          this.pos.push(x, y, z); this.uv.push(u, v);
          let ao = o.ao ? o.ao(x, y, z) : 1; if (child && at_ < Rp * 1.7 + r1) ao *= 0.55 + 0.45 * Math.min(1, Math.max(0, at_ - Rp * 0.8) / (Rp * 0.9 + r1));
          this.aux.push(Math.min(1, Math.sqrt(r / 0.5)), ao, rnd, Math.max(sp, o.paint ? o.paint(x, y, z, r, tag) : tag === DEAD ? 0.35 : 0)); this.sway.push(Math.min(1, fl / 1.25), ph, 0, Math.max(0, Math.min(1, y / 8)));
        }
        this.seamless.push([b0, b0 + q]);
      };
      ring(r, () => 0, 0, base);
      if (prev >= 0) this.zip(prev, prevN, base, q);
      prev = base; prevN = q; prevBase = c; first = false;
      if (last) {
        if (broken) { // snapped end: splinters round a hollow heart
          const b2 = this.pos.length / 3, jag = (j: number) => r * (0.35 + 1.5 * Math.abs(Math.sin((j % q) * 2.7 + chain * 3.1)) * (0.4 + 0.6 * Math.sin((j % q) * 0.9 + chain))); ring(r * 0.93, jag, 1, b2); this.zip(base, q, b2, q);
          const b3 = this.pos.length / 3; ring(r * 0.5, (j) => -r * 0.2 + jag(j) * 0.25, 1, b3); this.zip(b2, q, b3, q); this.cap(b3, q, c, 1, rnd, fl, ph, v);
        } else this.cap(base, q, [c[0] + T[0] * r, c[1] + T[1] * r, c[2] + T[2] * r], 0, rnd, fl, ph, v);
        return;
      }
      s = o.step(r); at_ = Math.min(total, at_ + s); if (total - at_ < s * 0.35) at_ = total;
    }
  }
  private cap(b: number, q: number, p: Vec, sp: number, rnd: number, fl: number, ph: number, v: number) {
    const k = this.pos.length / 3; this.pos.push(p[0], p[1], p[2]); this.uv.push(0.5, v); this.aux.push(0.1, 1, rnd, sp); this.sway.push(Math.min(1, fl / 1.25), ph, 0, Math.max(0, Math.min(1, p[1] / 8)));
    for (let j = 0; j < q; j++) this.idx.push(b + j, b + j + 1, k);
  }
  /** Stitch two rings of different resolution. */
  private zip(a: number, na: number, b: number, nb: number) {
    let i = 0, j = 0;
    while (i < na || j < nb) { if (j >= nb || (i < na && (i + 1) / na <= (j + 1) / nb)) { this.idx.push(a + i, a + i + 1, b + j); i++; } else { this.idx.push(b + j, a + i, b + j + 1); j++; } }
  }
  /** Three-triangle twiglet from p to e. */
  spike(p: Vec, e: Vec, r: number, ao: number, flex: number, ph: number) {
    const T = nrm([e[0] - p[0], e[1] - p[1], e[2] - p[2]]), N = perp(T), B = crs(T, N), k = this.pos.length / 3;
    for (let j = 0; j < 3; j++) { const a = j * 2.0944, c = Math.cos(a) * r, s = Math.sin(a) * r; this.pos.push(p[0] + N[0] * c + B[0] * s, p[1] + N[1] * c + B[1] * s, p[2] + N[2] * c + B[2] * s); this.uv.push(j / 3, 0); this.aux.push(0.07, ao, 0.5, 0); this.sway.push(Math.min(1, flex / 1.25), ph, 0, Math.max(0, Math.min(1, p[1] / 8))); }
    this.pos.push(e[0], e[1], e[2]); this.uv.push(0.5, 0.3); this.aux.push(0.07, ao, 0.5, 0); this.sway.push(Math.min(1, (flex + 0.04) / 1.25), ph, 0, Math.max(0, Math.min(1, e[1] / 8)));
    this.idx.push(k, k + 1, k + 3, k + 1, k + 2, k + 3, k + 2, k, k + 3);
  }
  geometry(): THREE.BufferGeometry {
    const P = new Float32Array(this.pos), n = P.length / 3, nor = new Float32Array(n * 3), I = this.idx;
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k]! * 3, b = I[k + 1]! * 3, c = I[k + 2]! * 3, ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!, x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (const q of [a, b, c]) { nor[q]! += x; nor[q + 1]! += y; nor[q + 2]! += z; }
    }
    for (const [a, b] of this.seamless) for (let j = 0; j < 3; j++) { const s = nor[a * 3 + j]! + nor[b * 3 + j]!; nor[a * 3 + j] = s; nor[b * 3 + j] = s; }
    for (let i = 0; i < n * 3; i += 3) { const l = Math.hypot(nor[i]!, nor[i + 1]!, nor[i + 2]!) || 1; nor[i]! /= l; nor[i + 1]! /= l; nor[i + 2]! /= l; }
    const g = new THREE.BufferGeometry(), u8 = (a: number[]) => new THREE.BufferAttribute(Uint8Array.from(a, (x) => x * 255 + 0.5), 4, true);
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('aux', u8(this.aux)); g.setAttribute('sway', u8(this.sway)); g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1)); g.computeBoundingSphere(); g.boundingSphere!.radius += 0.25;
    return g;
  }
}
