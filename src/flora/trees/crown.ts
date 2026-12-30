/** Voxel model of the foliage: how much sky each point in the crown sees, and from which side. */
import type { Vec } from './skeleton.ts';
const DIRS: Vec[] = [];
for (let i = 0; i < 18; i++) { const y = 1 - (2 * (i + 0.5)) / 18, r = Math.sqrt(1 - y * y), a = i * 2.39996; DIRS.push([Math.cos(a) * r, y, Math.sin(a) * r]); }

export class Crown {
  private nx = 0; private ny = 0; private nz = 0; private lo: Vec = [0, 0, 0];
  private open = new Float32Array(0); // xyz bent normal * openness, w openness
  readonly out = new Float32Array(4);
  private cs: number;
  constructor(cs = 0.3) { this.cs = cs; }
  /** pts: xyz triples, `area` leaf area (m2) carried by each point, `k` extinction. */
  build(pts: ArrayLike<number>, count: number, area: number, k = 0.55) {
    const cs = this.cs, lo: Vec = [9e9, 9e9, 9e9], hi: Vec = [-9e9, -9e9, -9e9];
    for (let i = 0; i < count; i++) for (let j = 0; j < 3; j++) { const v = pts[i * 3 + j]!; if (v < lo[j]!) lo[j] = v; if (v > hi[j]!) hi[j] = v; }
    for (let j = 0; j < 3; j++) lo[j]! -= cs * 1.5;
    const [nx, ny, nz] = [0, 1, 2].map((j) => Math.ceil((hi[j]! - lo[j]!) / cs) + 2) as Vec, den = new Float32Array(nx * ny * nz), open = new Float32Array(nx * ny * nz * 4);
    this.nx = nx; this.ny = ny; this.nz = nz; this.lo = lo; this.open = open;
    const unit = (area * k) / (cs * cs); // optical depth of one point across one cell
    for (let i = 0; i < count; i++) den[(((pts[i * 3 + 1]! - lo[1]) / cs) | 0) * nx * nz + (((pts[i * 3 + 2]! - lo[2]) / cs) | 0) * nx + (((pts[i * 3]! - lo[0]) / cs) | 0)]! += unit;
    for (let y = 0, o = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++, o += 4) {
      let bx = 0, by = 0, bz = 0, ao = 0, wt = 0;
      for (const d of DIRS) {
        let tau = den[o >> 2]! * 0.4, px = x + 0.5, py = y + 0.5, pz = z + 0.5;
        for (let s = 0; s < 14; s++) { px += d[0]; py += d[1]; pz += d[2]; if (px < 0 || py < 0 || pz < 0 || px >= nx || py >= ny || pz >= nz) break; tau += den[(py | 0) * nx * nz + (pz | 0) * nx + (px | 0)]!; if (tau > 5) break; }
        const T = Math.exp(-tau), w = 0.65 + 0.35 * d[1]; bx += d[0] * T; by += d[1] * T; bz += d[2] * T; ao += T * w; wt += w;
      }
      open[o] = bx; open[o + 1] = by; open[o + 2] = bz; open[o + 3] = ao / wt;
    }
  }
  /** Trilinear lookup into `out`: unit direction of greatest openness, w = visible sky 0..1. */
  sample(x: number, y: number, z: number): Float32Array {
    const { nx, ny, nz, open, out, cs, lo } = this, fx = (x - lo[0]) / cs - 0.5, fy = (y - lo[1]) / cs - 0.5, fz = (z - lo[2]) / cs - 0.5;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= nx - 1 || fy >= ny - 1 || fz >= nz - 1) { out[0] = 0; out[1] = 1; out[2] = 0; out[3] = 1; return out; }
    const ix = fx | 0, iy = fy | 0, iz = fz | 0, tx = fx - ix, ty = fy - iy, tz = fz - iz, o = (iy * nx * nz + iz * nx + ix) * 4, dz = nx * 4, dy = nx * nz * 4;
    for (let k = 0; k < 4; k++) {
      const a = open[o + k]! * (1 - tx) + open[o + 4 + k]! * tx, b = open[o + dz + k]! * (1 - tx) + open[o + dz + 4 + k]! * tx, c = open[o + dy + k]! * (1 - tx) + open[o + dy + 4 + k]! * tx, d = open[o + dy + dz + k]! * (1 - tx) + open[o + dy + dz + 4 + k]! * tx;
      out[k] = (a * (1 - tz) + b * tz) * (1 - ty) + (c * (1 - tz) + d * tz) * ty;
    }
    const l = Math.hypot(out[0]!, out[1]!, out[2]!) || 1; out[0]! /= l; out[1]! /= l; out[2]! /= l;
    return out;
  }
}
