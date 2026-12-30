/** Signs of life: rocking chair, blanket, boots, herbs, doormat, cat's bowl, lantern, broom, firewood, climber. */
import * as THREE from 'three/webgpu';
import { at, lathe, setAux, spline, toCreasedNormals, type Geo, type P3 } from '../../geo/builders.ts';
import { Rng } from '../../core/rng.ts';
import { clamp, perlin } from '../../core/noise.ts';
import { beam, rod, sheet, stone, tint, wob, type Kit } from './parts.ts';
import { porchY } from './roof.ts';
import { D, UP } from './dims.ts';

const F = D.floor;
const hue = (c: P3, r: Rng, v = 0.25): P3 => { const k = 1 + r.range(-v, v), w = r.range(-0.12, 0.12); return [c[0] * k * (1 + w), c[1] * k, c[2] * k * (1 - w)]; };

function rockingChair(k: Kit) {
  const r = k.rng, wood: Geo[] = [], pos: P3 = [1.02, F + 0.004, -1.56], rot: P3 = [-0.045, 0.24, 0];
  const turned = (a: P3, b: P3, r0: number, seed: number) => { // vase-turned spindle
    const m = (t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    wood.push(rod([a, m(0.33), m(0.66), b], (t) => r0 * (0.78 + 0.26 * Math.sin(t * Math.PI) + 0.16 * Math.exp(-(((t - 0.28) / 0.022) ** 2)) + 0.16 * Math.exp(-(((t - 0.72) / 0.022) ** 2)) - 0.12 * Math.exp(-(((t - 0.5) / 0.03) ** 2))), 26, 9, [0.35, 0.1, 0.35 + seed * 0.4, 0]));
  };
  for (const s of [-1, 1]) {
    const run: P3[] = []; for (let i = 0; i <= 10; i++) { const z = -0.43 + 0.86 * i / 10; run.push([s * 0.225, 0.02 + z * z * 0.42, z]); }
    wood.push(rod(run, (_t, a) => 0.012 + 0.009 * Math.abs(Math.cos(a)) , 24, 8, [0.3, 0.2, 0.4 + s * 0.1, 0]));
    turned([s * 0.225, 0.035, -0.2], [s * 0.228, 0.63, -0.215], 0.0185, 0.1); turned([s * 0.215, 0.03, 0.17], [s * 0.205, 0.42, 0.2], 0.0185, 0.2);
    wood.push(rod([[s * 0.205, 0.4, 0.2], [s * 0.205, 0.68, 0.262], [s * 0.21, 0.92, 0.33], [s * 0.213, 1.09, 0.4]], (t) => 0.0185 - 0.005 * t, 14, 9, [0.3, 0.05, 0.5, 0]));
    turned([s * 0.222, 0.2, -0.2], [s * 0.212, 0.2, 0.18], 0.011, 0.5); turned([s * 0.222, 0.29, -0.2], [s * 0.21, 0.29, 0.19], 0.011, 0.6);
    // arms, worn pale at the ends
    wood.push(beam([s * 0.24, 0.645, -0.29], [s * 0.222, 0.66, 0.255], [0, 1, 0], 0.066, 0.02, { bevel: 0.007, segs: 6, rnd: 0.95, warp: (p, L) => { const t = p.y / L; p.x *= 1 - 0.45 * t + 0.15 * Math.exp(-(((t - 0.08) / 0.09) ** 2)); p.z += 0.008 * Math.sin(t * 3); } }));
  }
  turned([-0.225, 0.24, -0.202], [0.225, 0.24, -0.202], 0.013, 0.3); turned([-0.225, 0.33, -0.205], [0.225, 0.33, -0.205], 0.013, 0.7); turned([-0.212, 0.24, 0.18], [0.212, 0.24, 0.18], 0.011, 0.2);
  for (let i = 0; i < 5; i++) { const x = -0.19 + i * 0.095; wood.push(beam([x, 0.415, -0.245], [x, 0.4, 0.215], [0, 1, 0], 0.092, 0.022, { bevel: 0.005, segs: 7, rnd: r.range(0.55, 0.95), dirt: 0.05, warp: (p, L) => { const t = p.y / L; p.z -= 0.012 * Math.sin(Math.min(1, t * 1.1) * Math.PI) * (1 - (Math.abs(x) / 0.3) ** 2); if (t < 0.06) p.z -= 0.006; } })); }
  for (let i = 0; i < 5; i++) { const x = -0.148 + i * 0.074; wood.push(beam([x, 0.44, 0.212], [x * 1.03, 0.97, 0.36], [0, 0.27, -1], 0.044, 0.01, { segs: 6, bevel: 0.003, rnd: r.range(0.3, 0.9), warp: (p, L) => { p.z -= 0.022 * Math.sin((p.y / L) * Math.PI); } })); }
  wood.push(beam([-0.232, 1.02, 0.373], [0.232, 1.02, 0.373], [0, 0.33, -1], 0.125, 0.02, { bevel: 0.006, segs: 12, rnd: 0.8, warp: (p, L) => { const t = (p.y / L) * 2 - 1; p.z -= 0.028 * (1 - t * t); if (p.x < 0) p.x -= 0.022 * (1 - t * t) - 0.02 * t ** 6; } }), beam([-0.205, 0.45, 0.212], [0.205, 0.45, 0.212], [0, 0.25, -1], 0.04, 0.02, { bevel: 0.005, segs: 2, rnd: 0.5 }));
  k.add('bare', ...wood.map((g) => at(g, pos, rot)));
  // wool blanket folded twice and thrown over the back rail
  const L = 0.86, nx = 26, ny = 56, layers: Geo[] = [];
  const stripe = (u: number, v: number): P3 => { const a = Math.abs(((v * 9.0 + 0.2) % 1) - 0.5), b = Math.abs(((u * 4.0 + 0.1) % 1) - 0.5); let c: P3 = [0.24, 0.055, 0.04]; if (a < 0.11) c = [0.055, 0.06, 0.07]; else if (a > 0.44) c = [0.42, 0.36, 0.25]; if (b < 0.1) c = [c[0] * 0.55, c[1] * 0.6 + 0.01, c[2] * 0.6 + 0.012]; else if (b > 0.455) c = [c[0] * 0.6 + 0.14, c[1] * 0.6 + 0.12, c[2] * 0.6 + 0.08]; return c; };
  for (let lay = 0; lay < 2; lay++) {
    const off = 0.014 + lay * 0.012, W = 0.34 - lay * 0.012, front = 0.5 - lay * 0.035;
    const g = sheet(nx, ny, (u, v) => {
      const s = (v - front) * L, x = 0.035 + (u - 0.5) * W * (1 + 0.05 * Math.sin(v * 5)), fold = 0.007 * Math.sin(u * 13 + v * 3 + lay) * Math.min(1, Math.abs(s) * 5) + 0.012 * wob(u * 2.5, v * 3, lay + 2) + 0.012 * Math.sin(u * Math.PI);
      const crest: P3 = [x, 1.095 + 0.004 * Math.sin(u * 5), 0.385], R = 0.02 + off, arc = R * Math.PI;
      if (Math.abs(s) < arc / 2) { const a = s / R; return [x, crest[1] + Math.cos(a) * R - 0.012, crest[2] + Math.sin(a) * R]; }
      const d = Math.abs(s) - arc / 2, sg = Math.sign(s); // front leans down the slats, back hangs free
      return sg < 0 ? [x, crest[1] - 0.012 - d * 0.955, crest[2] - R - d * 0.29 - fold - 0.012 * Math.sin(Math.min(1, d / 0.3) * Math.PI)] : [x, crest[1] - 0.012 - d, crest[2] + R + fold * 1.4 - 0.02 * d];
    }, [W, L]);
    const nrm = setAux(g, [0, 0, lay * 0.3, 0]); const uvA = nrm.attributes.uv!; layers.push(tint(nrm, (_p, i) => stripe(uvA.getX(i) / W + lay * 0.07, uvA.getY(i) / L + lay * 0.05)));
  }
  k.add('soft', ...layers.map((g) => at(g, pos, rot)));
}

/** Rubber boot: horizontal sections lofted from sole to rim. */
function boot(seed: number, side: number): Geo[] {
  const N = 26, secs: [number, number, number, number][] = [ // y, heel z, toe z, half width
    [0, 0.07, -0.205, 0.042], [0.004, 0.077, -0.213, 0.047], [0.02, 0.077, -0.214, 0.0475], [0.022, 0.072, -0.208, 0.0445], [0.045, 0.074, -0.206, 0.046], [0.065, 0.073, -0.19, 0.0445], [0.082, 0.07, -0.155, 0.043], [0.1, 0.066, -0.105, 0.0425], [0.12, 0.062, -0.074, 0.043], [0.16, 0.062, -0.066, 0.047], [0.22, 0.068, -0.068, 0.053], [0.29, 0.072, -0.07, 0.057], [0.322, 0.073, -0.071, 0.058], [0.324, 0.0765, -0.0745, 0.0615], [0.342, 0.077, -0.075, 0.062], [0.345, 0.0725, -0.0705, 0.0575], [0.3, 0.068, -0.066, 0.053], [0.15, 0.058, -0.06, 0.042]];
  const g = sheet(N, secs.length - 1, (u, v) => {
    const s = secs[Math.round(v * (secs.length - 1))]!, a = u * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), cz = (s[1] + s[2]) / 2, hl = (s[1] - s[2]) / 2, e = 0.86, f = s[0] < 0.1 ? 1 : 0;
    const zz = Math.sign(c) * Math.abs(c) ** e * hl, tl = zz / hl, ball = f * (0.14 * Math.exp(-(((tl + 0.42) / 0.35) ** 2)) - 0.16 * Math.exp(-(((tl - 0.15) / 0.3) ** 2)));
    const sl = Math.max(0, s[0] - 0.12), buckle = s[0] > 0.12 && s[0] < 0.3 ? 0.003 * Math.sin(s[0] * 95 + c * 2 + seed) : 0;
    return [Math.sign(q) * Math.abs(q) ** e * (s[3] * (1 + ball) + buckle) + side * 0.012 * f * (tl < 0 ? tl * tl : 0) + sl * (0.09 * side + 0.02 * Math.sin(seed)), s[0] + (s[0] < 0.03 && s[0] > 0.003 ? 0.012 * Math.max(0, -tl - 0.55) : 0), cz + zz + buckle - sl * 0.16 * (seed % 2 ? 1 : 0.3)];
  }, [0.3, 0.36]);
  setAux(g, (p) => [0, clamp(1 - p.y / 0.13), seed * 0.3, 1]);
  return [tint(g, (p, i) => { const ring = Math.floor(i / (N + 1)); return ring >= 15 ? [0.02, 0.02, 0.018] : ring === 13 || ring === 14 || ring <= 2 ? [0.17, 0.135, 0.085] : [0.022, 0.04, 0.024]; })];
}

function pot(k: Kit, p: P3, s: number, rot: P3 = [0, 0, 0], soil = true, rnd = 0.5) {
  k.add('stone', at(setAux(lathe([[0.0, 0.0], [0.05, 0], [0.053, 0.004], [0.069, 0.1], [0.0785, 0.101], [0.08, 0.105], [0.0815, 0.132], [0.079, 0.136], [0.073, 0.135], [0.0705, 0.128], [0.064, 0.095], [0.046, 0.012], [0, 0.011]], 26), (q) => [0, clamp(0.55 - q.y * 5) * 0.8, rnd, 2]), p, rot, s));
  if (soil) k.add('soft', at(tint(setAux(lathe([[0, 0.117], [0.04, 0.116], [0.069, 0.112]], 16, 0), [0, 0, 0.4, 3]), [0.035, 0.024, 0.016]), p, rot, s));
}

/** One folded leaf, base at `b`, pointing along `d`, facing `n`. */
export function leaf(out: { pos: number[]; nor: number[]; uv: number[]; aux: number[]; tint: number[]; idx: number[] }, b: THREE.Vector3, d: THREE.Vector3, n: THREE.Vector3, L: number, W: number, c: P3, free: number, r: Rng, heart = 1, small = false) {
  d.normalize(); const x = new THREE.Vector3().crossVectors(d, n).normalize(), nn = new THREE.Vector3().crossVectors(x, d).normalize(), fold = r.range(0.12, 0.4), droop = r.range(0.05, 0.35), base = out.pos.length / 3, rn = r.next();
  const rows: [number, number][] = [[-0.05 * heart, 0.24 * heart + 0.05], [0.16, 0.47], [0.42, 0.44], [0.72, 0.23], [1, 0]];
  if (small) rows.splice(1, 2, [0.4, 0.5]), rows.splice(2, 1);
  const last = rows.length - 1;
  rows.forEach(([t, w], i) => { for (const s of i === last ? [0] : [-1, 0, 1]) { const y = (i === 0 && s === 0 ? 0.03 : t) * L, z = Math.abs(s) * w * W * fold - droop * t * t * L, xx = s * w * W; out.pos.push(b.x + x.x * xx + d.x * y + nn.x * z, b.y + x.y * xx + d.y * y + nn.y * z, b.z + x.z * xx + d.z * y + nn.z * z); const sx = -s * fold * 0.8, sy = droop * t * 1.6; out.nor.push(nn.x + x.x * sx + d.x * sy, nn.y + x.y * sx + d.y * sy, nn.z + x.z * sx + d.z * sy); out.uv.push(s * w, t); out.aux.push(free * t, 0, rn, 0); out.tint.push(...c); } });
  for (let i = 0; i < last - 1; i++) for (let j = 0; j < 2; j++) { const a = base + i * 3 + j; out.idx.push(a, a + 1, a + 4, a, a + 4, a + 3); }
  const e = base + (last - 1) * 3; out.idx.push(e, e + 1, e + 3, e + 1, e + 2, e + 3);
}
const newLeaves = () => ({ pos: [] as number[], nor: [] as number[], uv: [] as number[], aux: [] as number[], tint: [] as number[], idx: [] as number[] });
function leavesGeo(o: ReturnType<typeof newLeaves>): Geo {
  const g = new THREE.BufferGeometry(); for (const [n, a, s] of [['position', o.pos, 3], ['normal', o.nor, 3], ['uv', o.uv, 2], ['aux', o.aux, 4], ['tint', o.tint, 3]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); g.setIndex(o.idx); g.normalizeNormals(); return g;
}

function herbs(k: Kit) {
  const r = new Rng(91), o = newLeaves(), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const plant = (c: P3, n: number, h: number, spread: number, ll: number, lw: number, col: P3, step: number) => {
    for (let i = 0; i < n; i++) {
      const a = r.range(0, 6.28), q = Math.sqrt(r.next()), x0 = Math.cos(a) * q * 0.04, z0 = Math.sin(a) * q * 0.04, H = h * r.range(0.6, 1.1), ox = Math.cos(a) * spread * q * r.range(0.6, 1.2), oz = Math.sin(a) * spread * q * r.range(0.6, 1.2);
      const pts: P3[] = [[c[0] + x0, c[1], c[2] + z0], [c[0] + x0 + ox * 0.35, c[1] + H * 0.55, c[2] + z0 + oz * 0.35], [c[0] + x0 + ox, c[1] + H, c[2] + z0 + oz]];
      k.add('bare', rod(pts, 0.0012, 5, 4, [0, 0.3, 0.2, 0], false)); const cu = spline(pts), p = V(0, 0, 0), tg = V(0, 0, 0);
      for (let t = 0.22, m = 0; t <= 1; t += step / H, m++) { cu.getPointAt(Math.min(1, t), p); cu.getTangentAt(Math.min(1, t), tg); const b = m * 2.4 + a; for (const s of [0, Math.PI]) { const d = V(Math.cos(b + s), 0.45 + t * 0.5, Math.sin(b + s)), nn = V(-Math.cos(b + s) * 0.4, 1, -Math.sin(b + s) * 0.4), sz = r.range(0.7, 1.15) * (1.1 - t * 0.35); leaf(o, p.clone(), d, nn, ll * sz, lw * sz, hue(col, r), 1, r, 0.2, true); } }
    }
  };
  pot(k, [-0.735, F, -2.09], 1.0, [0, 0, 0], true, 0.35); plant([-0.735, F + 0.115, -2.09], 13, 0.2, 0.09, 0.046, 0.028, [0.07, 0.13, 0.035], 0.028); // basil
  pot(k, [0.235, 0.24, pfz() - 0.2], 0.86, [0, 0.4, 0], true, 0.8); plant([0.235, 0.34, pfz() - 0.2], 46, 0.11, 0.085, 0.011, 0.007, [0.1, 0.125, 0.065], 0.009); // thyme spilling over
  pot(k, [-1.32, F, -1.98], 1.25, [0, 1, 0], true, 0.15); plant([-1.32, F + 0.142, -1.98], 20, 0.27, 0.11, 0.052, 0.017, [0.15, 0.175, 0.12], 0.021); // sage
  // nested empties, tipped into the corner behind the rail
  const s: P3 = [-1.76, F, -1.98]; pot(k, s, 1.15, [0, 0, 0], false, 0.6); pot(k, [s[0] + 0.003, F + 0.046, s[2]], 1.13, [0.03, 1, 0.02], false, 0.25); pot(k, [s[0] - 0.004, F + 0.09, s[2] + 0.004], 1.1, [-0.05, 2, 0.05], false, 0.9);
  pot(k, [-1.585, F + 0.066, -1.9], 0.82, [Math.PI / 2 - 0.13, 0, 0.7], false, 0.45);
  k.add('leaf', leavesGeo(o));
}
const pfz = () => D.porchFront;

function climber(k: Kit) {
  const r = new Rng(37), o = newLeaves(), y1 = porchY(-2.2) + 0.03, V = (a: P3) => new THREE.Vector3(...a);
  const stems: { p: P3[]; r: number; n: number }[] = [];
  const wind = (ph: number, rr: number, top: number, turns: number, tail: P3[]): P3[] => { const p: P3[] = [[-2.13 - 0.05 * Math.cos(ph), -0.04, -2.27 + 0.05 * Math.sin(ph)]]; for (let i = 0; i <= 12; i++) { const t = i / 12, a = ph + t * turns * Math.PI * 2; p.push([-2.03 + Math.cos(a) * rr * (1 + 0.12 * Math.sin(i * 2)), 0.3 + t * (top - 0.3), -2.17 + Math.sin(a) * rr]); } return [...p, ...tail]; };
  stems.push({ p: wind(2.6, 0.074, 2.12, 1.4, [[-1.9, y1 - 0.02, -2.3], [-1.72, y1 + 0.045, -2.4], [-1.4, y1 + 0.03, -2.42], [-1.12, y1 + 0.05, -2.38], [-0.82, y1 + 0.03, -2.43]]), r: 0.0085, n: 330 });
  stems.push({ p: wind(3.9, 0.078, 2.1, 1.1, [[-2.12, y1 - 0.06, -2.05], [-2.24, y1 + 0.045, -1.85], [-2.2, y1 + 0.13, -1.5], [-2.05, y1 + 0.17, -1.3]]), r: 0.007, n: 250 });
  stems.push({ p: wind(5.2, 0.072, 1.7, 0.9, [[-1.9, 1.78, -2.24], [-1.8, 1.72, -2.27], [-1.74, 1.58, -2.28]]), r: 0.0055, n: 150 });
  stems.push({ p: [[-1.95, y1 + 0.03, -2.36], [-1.75, y1 + 0.06, -2.1], [-1.5, y1 + 0.08, -1.95], [-1.3, y1 + 0.11, -1.72], [-1.28, y1 + 0.16, -1.5]], r: 0.004, n: 130 });
  for (const [x, l] of [[-1.62, 0.34], [-1.28, 0.22], [-0.95, 0.42], [-2.2, 0.36]] as const) { const z = x < -2 ? -1.95 : -2.47; stems.push({ p: [[x, y1 + 0.02, z + 0.05], [x + 0.02, y1 - 0.08, z - 0.015], [x + 0.045, y1 - l * 0.6, z], [x + 0.03, y1 - l, z + 0.02]], r: 0.0022, n: Math.round(l * 85) }); }
  for (const s of stems) {
    k.add('bare', rod(s.p, (t, a) => s.r * (1 - t * 0.62) * (1 + 0.14 * Math.sin(a * 3 + t * 40)), Math.min(70, s.p.length * 6), 6, [0.1, 0.5, 0.35, 0], false));
    const c = spline(s.p), P = new THREE.Vector3(), axis = new THREE.Vector3();
    for (let i = 0; i < s.n; i++) {
      const t = Math.pow(r.next(), 0.72); if (s.n > 100 && t < 0.13) continue; c.getPointAt(t, P);
      const onPost = P.y < 2.05 && P.x < -1.85 && P.z > -2.36, out = onPost ? axis.set(P.x + 2.02, 0, P.z + 2.17).normalize().clone() : new THREE.Vector3(r.range(-0.5, 0.3), P.y > y1 - 0.03 ? 0.9 : 0.15, -0.55 + r.range(-0.4, 0.4)).normalize();
      out.add(new THREE.Vector3(r.range(-0.7, 0.7), r.range(-0.2, 0.7), r.range(-0.7, 0.7))).normalize();
      const reach = r.range(0.015, 0.075), b = P.clone().addScaledVector(out, reach), d = new THREE.Vector3(r.range(-0.8, 0.8), P.y > y1 - 0.03 ? r.range(-0.5, 0.35) : -0.9, r.range(-0.8, 0.8)).addScaledVector(out, 0.55), L = r.range(0.032, 0.072) * (1.08 - 0.45 * t), young = r.next() < 0.1 + 0.25 * t, dry = r.next() < 0.03;
      leaf(o, b, d, out.clone().add(V([0, 0.45, 0])), L, L * r.range(0.82, 1.0), hue(dry ? [0.24, 0.14, 0.045] : young ? [0.12, 0.155, 0.05] : [0.052, 0.08, 0.029], r, 0.3), 1, r);
    }
  }
  k.add('leaf', leavesGeo(o));
}

function firewood(k: Kit) {
  const r = new Rng(55), z0 = -0.93, z1 = 0.06, xw = -D.hx - 0.035;
  const log = (R: number, L: number, kind: number): Geo => {
    const pts: [number, number, number][] = [], n = 9; // x, y, bark
    if (kind === 0) for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; pts.push([Math.cos(a) * R * (1 + 0.06 * Math.sin(a * 2 + R * 90)), Math.sin(a) * R, 1]); }
    else { const sp = kind === 1 ? Math.PI : Math.PI * r.range(0.45, 0.62); for (let i = 0; i <= n; i++) { const a = sp * i / n; pts.push([Math.cos(a) * R, Math.sin(a) * R, 1]); } if (kind === 2) { pts.push([-R * 0.02, R * 0.02, 0]); } }
    const m = pts.length, cx = pts.reduce((s, p) => s + p[0], 0) / m, cy = pts.reduce((s, p) => s + p[1], 0) / m, pos: number[] = [], uv: number[] = [], aux: number[] = [], rn = r.next(), sk = r.range(-0.012, 0.012), sk2 = r.range(-0.012, 0.012), v0 = r.range(0, 9);
    const V = (p: [number, number, number], z: number, u: number, d: number) => { const t = z / L; pos.push(p[0] - cx + sk * t, p[1] - cy + sk2 * t, z - L / 2); uv.push(u, v0 + z); aux.push(0, d, rn, 0); };
    let per = 0;
    for (let i = 0; i < m; i++) { const a = pts[i]!, b = pts[(i + 1) % m]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), bk = a[2] && b[2] && l < R * 0.8 ? 0.85 : 0.06; for (const [p, z, q] of [[a, 0, 0], [b, 0, 1], [b, L, 1], [a, 0, 0], [b, L, 1], [a, L, 0]] as const) V(p, z, per + q * l, bk); per += l; }
    for (const z of [0, L]) for (let i = 0; i < m; i++) { const a = pts[i]!, b = pts[(i + 1) % m]!; const tri = z ? [[cx, cy, 0], a, b] : [[cx, cy, 0], b, a]; for (const p of tri as [number, number, number][]) { pos.push(p[0] - cx + (z ? sk : 0), p[1] - cy + (z ? sk2 : 0), z - L / 2); uv.push(Math.hypot(p[0], p[1]) * 3.1, v0 * 3 + Math.atan2(p[1], p[0]) * 0.03); aux.push(0, 0.38, rn * 0.7, 0); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 4));
    return toCreasedNormals(g, 0.7);
  };
  for (const z of [z0 + 0.12, z1 - 0.14]) k.add('bare', beam([xw - 0.02, 0.03, z], [xw - 0.33, 0.028, z], UP, 0.07, 0.06, { rnd: 0.3, dirt: 0.6 }));
  // drop each log into the lowest hollow of the pile, as you would by hand
  const n = 50, dz = (z1 - z0) / n, top = new Float32Array(n).fill(0.06); let y = 0;
  for (let c = 0; c < 170; c++) {
    const kind = r.next() < 0.2 ? 0 : r.next() < 0.35 ? 1 : 2, R = kind === 0 ? r.range(0.03, 0.05) : kind === 1 ? r.range(0.055, 0.07) : r.range(0.075, 0.1);
    const g = at(log(R, r.range(0.29, 0.35), kind), [0, 0, 0], [0, 0, kind === 1 ? r.pick([0, 3.14]) + r.range(-0.3, 0.3) : r.range(0, 6.28)]); g.computeBoundingBox();
    const bb = g.boundingBox!, w = bb.max.x - bb.min.x, h = bb.max.y - bb.min.y, m = Math.max(1, Math.round(w / dz)); let best = -1, by = 9;
    for (let i = 0; i + m <= n; i++) { let t = 0; for (let j = i; j < i + m; j++) t = Math.max(t, top[j]!); if (t < by - 0.004) { by = t; best = i; } }
    if (best < 0 || by + h > 1.0) continue;
    k.add('bare', at(g, [xw - 0.17 + r.range(-0.02, 0.02), by + h / 2 - 0.006, z0 + (best + m / 2) * dz], [r.range(-0.03, 0.03), Math.PI / 2 + r.range(-0.05, 0.05), 0]));
    for (let j = best; j < best + m; j++) { const q = (j - best + 0.5) / m * 2 - 1; top[j] = by + h * (kind === 1 ? 0.98 : 0.66 + 0.32 * Math.sqrt(1 - q * q)); } y = Math.max(y, by + h);
  }
  y += 0.03;
  // stake at the open end, tin offcut and a stone to hold it
  k.add('bare', beam([xw - 0.25, -0.2, z0 - 0.045], [xw - 0.22, 1.12, z0 - 0.055], [0, 0, -1], 0.055, 0.045, { rnd: 0.2, segs: 4, dirt: 0.2 }));
  k.add('metal', sheet(60, 6, (u, v) => { const z = z0 - 0.09 + (z1 - z0 + 0.12) * u; return [xw - 0.005 - 0.42 * v, y + 0.045 - 0.05 * v + 0.0085 * Math.cos((z / 0.076) * 6.283) + 0.012 * wob(u * 3, v * 2, 3), z]; }, [1.1, 0.42], (_u, v) => [0, 0.55 + 0.3 * v, 0.8, 0]));
  k.add('stone', at(stone(0.19, 0.1, 0.15, 77, [4, 3, 3]), [xw - 0.2, y + 0.058, z0 + 0.35], [0, 0.5, 0.2]), at(stone(0.15, 0.08, 0.13, 78, [4, 3, 3]), [xw - 0.24, y + 0.045, z1 - 0.2], [0, 1.5, 0.2]));
}

function smallThings(k: Kit) {
  const r = k.rng;
  // coir mat, trodden and a bit askew
  k.add('soft', at(tint(setAux(sheet(16, 12, (u, v) => { const e = Math.min(u, 1 - u, v, 1 - v); return [(u - 0.5) * 0.6, 0.004 + 0.012 * Math.min(1, e * 22) + 0.004 * wob(u * 4, v * 4, 1) - 0.004 * Math.exp(-(((u - 0.5) / 0.2) ** 2)), (0.5 - v) * 0.37]; }, [0.6, 0.37]), (p) => [0, 0.25 + 0.4 * Math.exp(-((p.x / 0.16) ** 2)), 0.2, 3]), (p) => (Math.abs(Math.abs(p.x) - 0.255) < 0.02 || Math.abs(Math.abs(p.z) - 0.14) < 0.018 ? [0.06, 0.035, 0.022] : [0.23, 0.15, 0.08])), [-0.16, F, -1.42], [0, 0.09, 0]));
  for (const [x, z, a, s] of [[-0.93, -1.2, 0.12, 1], [-1.065, -1.215, -0.2, -1]] as const) k.add('soft', ...boot(s + 2, -s).map((g) => at(g, [x, F, z], [0, a, 0])));
  // cat's enamel bowl
  k.add('soft', at(tint(setAux(lathe([[0, 0.004], [0.045, 0.003], [0.05, 0], [0.054, 0.004], [0.066, 0.025], [0.08, 0.042], [0.0855, 0.044], [0.087, 0.0465], [0.084, 0.048], [0.078, 0.0455], [0.062, 0.027], [0.048, 0.009], [0, 0.007]], 30), (p) => [Math.hypot(p.x, p.z) > 0.082 ? 0.35 + 0.65 * Number(perlin(p.x * 60, p.z * 60, 1) > 0.25) : 0.1, 0.1, 0.2, 2]), (p) => (Math.hypot(p.x, p.z) > 0.0835 ? [0.018, 0.03, 0.09] : [0.62, 0.61, 0.56])), [1.9, F + 0.001, -1.27], [0, 0, 0.012]));
  k.add('glass', at(setAux(lathe([[0, 0], [0.064, 0]], 20, 0), [0, 0, 0.2, 2]), [1.9, F + 0.03, -1.27]));
  // broom in the corner
  const b0: P3 = [-1.96, F + 0.3, -1.29], b1: P3 = [-2.0, F + 1.42, -1.085];
  k.add('bare', rod([b0, [-1.978, F + 0.86, -1.19], b1], 0.0115, 8, 8, [0.5, 0, 0.9, 0]));
  k.add('soft', at(tint(setAux(sheet(40, 5, (u, v) => { const a = u * 6.283, w = 0.026 + 0.1 * v ** 0.8, t = 0.022 + 0.016 * v; return [Math.cos(a) * w * (1 + 0.05 * Math.sin(u * 190)), 0.31 - 0.3 * v - (v > 0.9 ? 0.012 * Math.sin(u * 150) : 0), Math.sin(a) * t * (1 + 0.12 * Math.sin(u * 230)) + 0.03 * v * v]; }, [0.5, 0.3]), [0, 0.1, 0.5, 3]), [0.3, 0.2, 0.085]), [-1.95, F, -1.33], [0.17, 0.2, 0.04]));
}

function lantern(k: Kit): P3 {
  const x = 0.47, y = 1.98, z = D.zf - 0.19, I = (p: P3[], r0: number, n = 14) => k.add('metal', rod(p, r0, n, 7, [0.3, 0.25, 0.4, 1]));
  k.add('metal', beam([x, y + 0.03, D.zf - 0.028], [x, y + 0.24, D.zf - 0.028], [0, 0, -1], 0.05, 0.007, { w: 1, bevel: 0.002, dirt: 0.3 }));
  I([[x, y + 0.2, D.zf - 0.03], [x, y + 0.235, D.zf - 0.09], [x, y + 0.225, z + 0.02], [x, y + 0.18, z - 0.004], [x, y + 0.165, z + 0.008]], 0.006); I([[x, y + 0.06, D.zf - 0.03], [x, y + 0.12, D.zf - 0.07], [x, y + 0.218, z + 0.05]], 0.0045);
  const L = (pr: [number, number][], w: number, e: (p: THREE.Vector3) => number = () => 0.2) => k.add('metal', at(setAux(lathe(pr, 26), (p) => [e(p), 0.32, 0.4, w]), [x, y, z], [0.02, 0, 0.015]));
  L([[0, 0.15], [0.008, 0.15], [0.01, 0.14], [0.02, 0.135], [0.024, 0.12], [0.026, 0.108], [0.075, 0.078], [0.078, 0.072], [0.072, 0.072], [0.03, 0.09]], 1); // rain cap
  L([[0.0, -0.13], [0.052, -0.13], [0.056, -0.126], [0.056, -0.094], [0.05, -0.086], [0.034, -0.08], [0.03, -0.068], [0.016, -0.064], [0.0, -0.064]], 1);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.5, c = Math.cos(a), s = Math.sin(a); I([[x + c * 0.052, y - 0.09, z + s * 0.052], [x + c * 0.066, y - 0.01, z + s * 0.066], [x + c * 0.058, y + 0.08, z + s * 0.058]], 0.0022, 8); }
  I(Array.from({ length: 17 }, (_, i): P3 => [x + Math.cos(i / 16 * 6.283) * 0.065, y - 0.005, z + Math.sin(i / 16 * 6.283) * 0.065]), 0.0018, 32);
  k.add('glass', at(setAux(lathe([[0.032, -0.072], [0.046, -0.05], [0.053, -0.015], [0.048, 0.025], [0.036, 0.06], [0.033, 0.08]], 24, 0), [0.1, 0.1, 0.4, 3]), [x, y, z]));
  k.add('glow', at(tint(setAux(lathe([[0.0001, -0.05], [0.009, -0.043], [0.0125, -0.028], [0.009, -0.008], [0.003, 0.012], [0.0001, 0.02]], 12, 0), [2.2, 0.35, 0.4, 2]), [0.8, 0.72, 0.55]), [x, y, z]));
  k.add('glow', at(tint(setAux(lathe([[0.03, -0.068], [0.043, -0.05], [0.05, -0.015], [0.045, 0.025], [0.034, 0.058]], 16, 0), (p) => [0.34 * Math.exp(-(((p.y + 0.015) / 0.04) ** 2)), 0.75, 0.4, 2]), [0.5, 0.45, 0.35]), [x, y, z]));
  return [x, y, z];
}

export function buildDressing(k: Kit) { rockingChair(k); herbs(k); climber(k); firewood(k); smallThings(k); return { lamp: lantern(k) }; }
