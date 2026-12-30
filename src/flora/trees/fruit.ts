/** Small solid parts for `fruitMaterial`: apples, berries, cones, bracket fungi. Collected into one mesh per tree. */
import * as THREE from 'three/webgpu';
import type { Rng } from '../../core/rng.ts';
import { perlin } from '../../core/noise.ts';
import { type Vec, crs, nrm, perp } from './skeleton.ts';

export class Fruit {
  private pos: number[] = []; private tint: number[] = []; private aux: number[] = []; private sway: number[] = []; private idx: number[] = [];
  get tris() { return this.idx.length / 3; }
  wind: { flex: number; phase: number } = { flex: 0, phase: 0 };
  private vert(p: Vec, c: readonly [number, number, number], gloss: number, ao: number, rnd: number) {
    this.pos.push(p[0], p[1], p[2]); this.tint.push(...c.map((x) => Math.sqrt(Math.max(0, Math.min(1, x)))), 0); this.aux.push(gloss, ao, rnd, 0);
    this.sway.push(Math.min(1, this.wind.flex / 1.25), this.wind.phase, 0, Math.max(0, Math.min(1, p[1] / 8)));
  }
  /** Grid surface: f(u, v) with u around (closed) and v along. */
  private grid(nu: number, nv: number, f: (u: number, v: number) => { p: Vec; c: readonly [number, number, number]; g: number; ao: number }, rnd: number) {
    const b = this.pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) { const s = f(i / nu, j / nv); this.vert(s.p, s.c, s.g, s.ao, rnd); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * nu + i, k = b + j * nu + ((i + 1) % nu); this.idx.push(a, k, a + nu, k, k + nu, a + nu); }
  }
  /** Apple of radius r centred at c; `axis` points to the stalk, `sun` gets the blush. */
  apple(c: Vec, r: number, axis: Vec, sun: Vec, ripe: number, rng: Rng, seg = 12) {
    const a = nrm(axis), e = perp(a), g = crs(a, e), k = rng.next(), sq = rng.range(0.86, 0.96);
    this.grid(seg, Math.round(seg * 0.8), (u, v) => {
      const t = v * Math.PI, th = u * Math.PI * 2, s = Math.sin(t), h = -Math.cos(t), rib = 1 + 0.018 * Math.cos(th * 5) * (1 - h) * 0.5;
      const rad = r * s * rib * (1 + 0.06 * h), y = r * sq * h * (1 - 0.3 * Math.exp(-(((s) / 0.33) ** 2))) * 0.98; // dimples at both poles
      const d: Vec = [e[0] * Math.cos(th) + g[0] * Math.sin(th), e[1] * Math.cos(th) + g[1] * Math.sin(th), e[2] * Math.cos(th) + g[2] * Math.sin(th)];
      const n = nrm([d[0] * s + a[0] * h, d[1] * s + a[1] * h, d[2] * s + a[2] * h]), lit = n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2], bl = Math.min(1, Math.max(0, (lit * 0.7 + 0.25 + 0.35 * perlin(th * 2.4, h * 1.2, k * 9)) * ripe * 1.5));
      const deep = Math.exp(-((s / 0.2) ** 2));
      return { p: [c[0] + d[0] * rad + a[0] * y, c[1] + d[1] * rad + a[1] * y, c[2] + d[2] * rad + a[2] * y], c: [0.17 + 0.09 * bl, 0.235 - 0.205 * bl, 0.04 - 0.022 * bl], g: 0.85, ao: 1 - 0.6 * deep };
    }, k);
    this.stalk([c[0] + a[0] * r * 0.62, c[1] + a[1] * r * 0.62, c[2] + a[2] * r * 0.62], [c[0] + a[0] * r * 1.5 + e[0] * r * 0.2, c[1] + a[1] * r * 1.5 + e[1] * r * 0.2, c[2] + a[2] * r * 1.5 + e[2] * r * 0.2], 0.0012, [0.09, 0.065, 0.03]);
  }
  stalk(p: Vec, q: Vec, r: number, c: readonly [number, number, number]) {
    const d = nrm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]), e = perp(d), g = crs(d, e);
    this.grid(3, 1, (u, v) => { const o = v ? q : p, x = Math.cos(u * 6.283) * r, y = Math.sin(u * 6.283) * r; return { p: [o[0] + e[0] * x + g[0] * y, o[1] + e[1] * x + g[1] * y, o[2] + e[2] * x + g[2] * y], c, g: 0.1, ao: 1 }; }, 0.5);
  }
  berry(c: Vec, r: number, col: readonly [number, number, number], rnd: number) {
    const ry = r * 1.12; this.grid(5, 3, (u, v) => { const t = v * Math.PI, s = Math.sin(t) * r, th = u * 6.283 + v; return { p: [c[0] + Math.cos(th) * s, c[1] - Math.cos(t) * ry, c[2] + Math.sin(th) * s], c: v < 0.2 ? [col[0] * 0.25, col[1] * 0.3, col[2] * 0.3] : col, g: 0.8, ao: 0.7 + 0.3 * v }; }, rnd);
  }
  /** Scots pine cone: an egg of spirally set, thick-lipped scales. */
  cone(c: Vec, axis: Vec, len: number, open: number) {
    const a = nrm(axis), e = perp(a), g = crs(a, e), R = len * 0.34, nu = 16, nv = 13;
    this.grid(nu, nv, (u, v) => {
      const env = Math.pow(Math.sin(Math.PI * Math.min(0.985, 0.08 + v * 0.9)), 0.72), row = v * 6.5, k = u * 8 + Math.floor(row) * 0.5, su = Math.abs((k % 1) - 0.5) * 2, sv = row % 1;
      const lip = (1 - su * su) * (0.3 + 0.7 * sv), r = R * env * (0.72 + (0.3 + 0.35 * open) * lip), th = u * 6.283, x = Math.cos(th) * r, y = Math.sin(th) * r, h = (v - 0.5) * len;
      return { p: [c[0] + e[0] * x + g[0] * y + a[0] * h, c[1] + e[1] * x + g[1] * y + a[1] * h, c[2] + e[2] * x + g[2] * y + a[2] * h], c: [0.055 + 0.17 * lip, 0.034 + 0.11 * lip, 0.019 + 0.06 * lip], g: 0.12, ao: 0.35 + 0.65 * lip };
    }, u01(c));
  }
  /** Hoof/turkey-tail bracket growing from point p on bark with outward normal n. */
  bracket(p: Vec, n: Vec, w: number, thick: number, rng: Rng, col: readonly [number, number, number]) {
    const o = nrm([n[0], 0, n[2]]), s: Vec = [-o[2], 0, o[0]], ph = rng.next() * 9, nu = 22, tilt = rng.range(-0.08, 0.1), rnd = rng.next();
    this.grid(nu, 9, (u, v) => {
      // half-disc cross-section, closed: v 0..0.55 upper face out to the rim, then back underneath
      const th = u * 6.283, top = v < 0.55, q = top ? v / 0.55 : (1 - v) / 0.45, wav = 1 + 0.07 * perlin(Math.cos(th) * 2, Math.sin(th) * 2, ph), rr = w * q * wav, x = Math.sin(th) * rr, z = Math.max(-0.25 * w, Math.cos(th) * rr * 0.78);
      const dome = top ? thick * (1 - q * q) + thick * 0.12 * Math.sin(q * 17) * q : -thick * 0.5 * (1 - q), band = 0.5 + 0.5 * Math.sin(q * 23 + perlin(th, q * 3, ph)), rim = top ? Math.max(0, (q - 0.86) / 0.14) : 0, k = 0.45 + 0.75 * band * q;
      return { p: [p[0] + s[0] * x + o[0] * z, p[1] + dome + z * tilt, p[2] + s[2] * x + o[2] * z], c: top ? [col[0] * k + rim * 0.32, col[1] * k + rim * 0.27, col[2] * k + rim * 0.17] : [0.34, 0.27, 0.18], g: 0.1, ao: top ? 0.6 + 0.4 * q : 0.55 };
    }, rnd);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), u8 = (a: number[]) => new THREE.BufferAttribute(Uint8Array.from(a, (x) => x * 255 + 0.5), 4, true);
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('tint', u8(this.tint)); g.setAttribute('aux', u8(this.aux)); g.setAttribute('sway', u8(this.sway)); g.setIndex(this.idx);
    g.computeVertexNormals(); g.computeBoundingSphere(); g.boundingSphere!.radius += 0.25; return g;
  }
}
const u01 = (c: Vec) => Math.abs(Math.sin(c[0] * 91.7 + c[2] * 47.3)) % 1;
/** Ground height (asset space) of the round planet at a horizontal distance. */
export const groundY = (x: number, z: number) => -(x * x + z * z) / 44;
