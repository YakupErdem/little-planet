/**
 * Position-based cloth for the washing line. All pieces live in one set of pre-allocated arrays: particles, distance
 * constraints in top-to-bottom order (so one Gauss-Seidel sweep carries the weight down from the pegs), and tethers that
 * stop the fabric stretching without needing many iterations. Gravity is local -Y.
 */
export interface Patch { /** particle ids in rows */ id: number[][] }
export class ClothSolver {
  readonly pos: Float32Array; readonly prev: Float32Array; readonly nor: Float32Array; readonly inv: Float32Array; readonly rest: Float32Array; readonly piece: Uint8Array;
  n = 0; private bends: [number, number, number][] = []; private mb = 0; private ci: number[] = []; private cr: number[] = []; private ck: number[] = []; private tri: number[] = []; private teth: number[] = []; private tr: number[] = [];
  private I = new Uint16Array(0); private Rr = new Float32Array(0); private K = new Float32Array(0); private T = new Uint16Array(0); private Ti = new Uint16Array(0); private Tr = new Float32Array(0);
  /** per-piece wind (local, m/s) and phase, written by the owner before `step` */ readonly wind: Float32Array; readonly weight: Float32Array;
  constructor(max: number, pieces: number) { const f = (k: number) => new Float32Array(max * k); this.pos = f(3); this.prev = f(3); this.nor = f(3); this.inv = f(1); this.rest = f(2); this.piece = new Uint8Array(max); this.wind = new Float32Array(pieces * 3); this.weight = new Float32Array(pieces).fill(1); }
  add(x: number, y: number, z: number, u: number, v: number, piece: number): number { const i = this.n++, o = i * 3; this.pos[o] = this.prev[o] = x; this.pos[o + 1] = this.prev[o + 1] = y; this.pos[o + 2] = this.prev[o + 2] = z; this.rest[i * 2] = u; this.rest[i * 2 + 1] = v; this.inv[i] = 1; this.piece[i] = piece; return i; }
  link(a: number, b: number, k: number) { this.ci.push(a, b); this.cr.push(Math.hypot(this.rest[a * 2]! - this.rest[b * 2]!, this.rest[a * 2 + 1]! - this.rest[b * 2 + 1]!)); this.ck.push(k); }
  /** Structural, shear and bending links plus triangles for a grid of particles. */
  patch(id: number[][], bend = 0.05, shear = 0.35) {
    for (let r = 0; r < id.length; r++) for (let c = 0; c < id[r]!.length; c++) {
      const a = id[r]![c]!; if (r) { this.link(id[r - 1]![c]!, a, 1); if (c) this.link(id[r - 1]![c - 1]!, a, shear); if (c + 1 < id[r]!.length) this.link(id[r - 1]![c + 1]!, a, shear); } if (c) this.link(id[r]![c - 1]!, a, 1);
      if (r > 1) this.bends.push([id[r - 2]![c]!, a, bend]); if (c > 1) this.bends.push([id[r]![c - 2]!, a, bend]);
      if (r && c) { const p = id[r - 1]![c - 1]!, q = id[r - 1]![c]!, s = id[r]![c - 1]!; if ((r + c) % 2) this.tri.push(p, s, q, q, s, a); else this.tri.push(p, s, a, p, a, q); }
    }
  }
  pin(i: number, x: number, y: number, z: number) { this.inv[i] = 0; const o = i * 3; this.pos[o] = this.prev[o] = x; this.pos[o + 1] = this.prev[o + 1] = y; this.pos[o + 2] = this.prev[o + 2] = z; }
  /** Freeze topology. Every free particle is tethered to its nearest peg on the same piece. */
  finish() {
    this.mb = this.cr.length; for (const [a, b, k] of this.bends) this.link(a, b, k); // bending is solved once per step, the rest every sweep
    for (let i = 0; i < this.n; i++) { if (!this.inv[i]) continue; let b = -1, d = 1e9; for (let j = 0; j < this.n; j++) if (!this.inv[j] && this.piece[j] === this.piece[i]) { const q = Math.hypot(this.rest[i * 2]! - this.rest[j * 2]!, this.rest[i * 2 + 1]! - this.rest[j * 2 + 1]!); if (q < d) { d = q; b = j; } } if (b >= 0) { this.teth.push(i, b); this.tr.push(d * 1.012); } }
    this.I = new Uint16Array(this.ci); this.Rr = new Float32Array(this.cr); this.K = new Float32Array(this.ck); this.T = new Uint16Array(this.tri); this.Ti = new Uint16Array(this.teth); this.Tr = new Float32Array(this.tr); this.normals();
  }
  get triangles() { return this.T; }
  step(dt: number, time: number, iterations: number) {
    const { pos: P, prev: Q, nor: N, inv, I, Rr, K, Ti, Tr, wind, weight, piece, rest } = this, n = this.n, g = -9.81 * dt * dt, damp = 0.992;
    for (let i = 0; i < n; i++) {
      if (inv[i] === 0) continue; const o = i * 3, k = piece[i]!, w = k * 3, x = P[o]!, y = P[o + 1]!, z = P[o + 2]!, vx = x - Q[o]!, vy = y - Q[o + 1]!, vz = z - Q[o + 2]!;
      // eddies shed down the cloth: a travelling ripple on top of the gust
      const u = rest[i * 2]!, v = rest[i * 2 + 1]!, e = 1 + 0.45 * Math.sin(time * 5.1 - v * 6.5 + u * 4 + k * 2.1) + 0.3 * Math.sin(time * 8.3 - v * 11 - u * 9 + k), sx = 0.35 * Math.sin(time * 3.1 + v * 5 + u * 7);
      const wx = wind[w]! * e, wy = wind[w + 1]! + 0.12 * wind[w + 2]! * sx, wz = wind[w + 2]! * e + wind[w]! * sx, nx = N[o]!, ny = N[o + 1]!, nz = N[o + 2]!, rn = nx * (wx - vx / dt) + ny * (wy - vy / dt) + nz * (wz - vz / dt), f = (3.4 * rn * (Math.abs(rn) + 0.25) / weight[k]!) * dt * dt, fc = f > 0.012 ? 0.012 : f < -0.012 ? -0.012 : f;
      Q[o] = x; Q[o + 1] = y; Q[o + 2] = z; P[o] = x + vx * damp + nx * fc; P[o + 1] = y + vy * damp + ny * fc + g; P[o + 2] = z + vz * damp + nz * fc;
    }
    const tn = Tr.length;
    for (let it = 0; it < iterations; it++) {
      const m = it ? this.mb : Rr.length;
      for (let c = 0; c < m; c++) {
        const i = I[c * 2]!, j = I[c * 2 + 1]!, wa = inv[i]!, wb = inv[j]!, ws = wa + wb; if (ws === 0) continue; const a = i * 3, b = j * 3, dx = P[b]! - P[a]!, dy = P[b + 1]! - P[a + 1]!, dz = P[b + 2]! - P[a + 2]!, l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, r = Rr[c]!;
        // cloth resists stretch far more than compression, which is what lets it buckle into folds
        const s = ((l - r) / (l * ws)) * (l < r ? K[c]! * 0.45 : K[c]!); P[a] = P[a]! + dx * s * wa; P[a + 1] = P[a + 1]! + dy * s * wa; P[a + 2] = P[a + 2]! + dz * s * wa; P[b] = P[b]! - dx * s * wb; P[b + 1] = P[b + 1]! - dy * s * wb; P[b + 2] = P[b + 2]! - dz * s * wb;
      }
      for (let c = 0; c < tn; c++) { const a = Ti[c * 2]! * 3, b = Ti[c * 2 + 1]! * 3, dx = P[a]! - P[b]!, dy = P[a + 1]! - P[b + 1]!, dz = P[a + 2]! - P[b + 2]!, d2 = dx * dx + dy * dy + dz * dz, r = Tr[c]!; if (d2 > r * r) { const s = r / Math.sqrt(d2); P[a] = P[b]! + dx * s; P[a + 1] = P[b + 1]! + dy * s; P[a + 2] = P[b + 2]! + dz * s; } }
    }
  }
  normals() {
    const { pos: P, nor: N, T } = this, n = this.n * 3; for (let i = 0; i < n; i++) N[i] = 0;
    for (let t = 0; t < T.length; t += 3) { const a = T[t]! * 3, b = T[t + 1]! * 3, c = T[t + 2]! * 3, ax = P[b]! - P[a]!, ay = P[b + 1]! - P[a + 1]!, az = P[b + 2]! - P[a + 2]!, bx = P[c]! - P[a]!, by = P[c + 1]! - P[a + 1]!, bz = P[c + 2]! - P[a + 2]!, x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; N[a] = N[a]! + x; N[a + 1] = N[a + 1]! + y; N[a + 2] = N[a + 2]! + z; N[b] = N[b]! + x; N[b + 1] = N[b + 1]! + y; N[b + 2] = N[b + 2]! + z; N[c] = N[c]! + x; N[c + 1] = N[c + 1]! + y; N[c + 2] = N[c + 2]! + z; }
    for (let i = 0; i < n; i += 3) { const x = N[i]!, y = N[i + 1]!, z = N[i + 2]!, l = 1 / (Math.sqrt(x * x + y * y + z * z) + 1e-12); N[i] = x * l; N[i + 1] = y * l; N[i + 2] = z * l; }
  }
}
