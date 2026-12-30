/** Vinyl pan seat on a sprung steel base: pleated cushion with a settled hollow, piping, back rest, coil springs. */
import * as THREE from 'three/webgpu';
import { MOWER } from '../spec.ts';
import { Bin, C, V, bracket, clamp, grid, lerp, lines, merge, range, smooth, thicken, tint, tube, type Geo, type P3 } from './kit.ts';
import { PAN_Y } from './body.ts';

/** Shared with the vinyl shader: centre (x, z) of the split seam where foam shows. */
export const TEAR = { x: -0.137, z: 0.318, a: 0.32, len: 0.034, wid: 0.0085 };
const N = 5.2;
/** Square -> superellipse. */
const sq = (u: number, v: number, hw: number, hd: number): [number, number, number] => { const m = Math.max(Math.abs(u), Math.abs(v)), l = (Math.abs(u) ** N + Math.abs(v) ** N) ** (1 / N) || 1, f = m / l; return [u * f * hw, v * f * hd, m]; };
export const loop = (hw: number, hd: number, n = 72) => range(n).slice(0, -1).map((t) => { const a = t * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), l = (Math.abs(c) ** N + Math.abs(s) ** N) ** (1 / N); return [(c / l) * hw, (s / l) * hd] as const; });

/** Upholstered pad, local: x across, z along, +y out of the sitting face. */
function pad(hw: number, hd: number, th: number, seams: number[], seamZ: number, shape: (x: number, z: number) => number): { top: Geo; side: Geo; pipe: Geo; pipe2: Geo } {
  const R = 0.026, near = (x: number) => seams.reduce((m, s) => Math.min(m, Math.abs(x - s)), 9), inside = (z: number) => smooth(seamZ + 0.004, seamZ - 0.004, Math.abs(z));
  const us = lines(range(10, -1, 1), seams.flatMap((s) => [-0.012, -0.0045, -0.0014, 0.0014, 0.0045, 0.012].map((o) => (s + o) / hw)), [-0.985, -0.96, -0.93, 0.93, 0.96, 0.985]), vs = lines(range(16, -1, 1), [-1, 1].flatMap((s) => [-0.005, -0.0015, 0.0015, 0.005].map((o) => (s * (seamZ + o)) / hd)), [-0.985, -0.96, 0.96, 0.985]);
  const round = (m: number, x: number, z: number) => { const d = Math.min(hw, hd) * (1 - m); void x; void z; const k = clamp(1 - d / R); return -R * 0.72 * (1 - Math.sqrt(1 - k * k * 0.96)); };
  const H = (x: number, z: number, m: number) => { const s = near(x), pl = inside(z) * (0.0085 * Math.sqrt(clamp(s / 0.0185)) - 0.0085), zs = Math.abs(Math.abs(z) - seamZ), cross = Math.abs(x) < seams[seams.length - 1]! + 0.004 ? -0.006 * Math.exp(-((zs / 0.0032) ** 2)) : 0, pucker = 0.0011 * Math.sin(z * 210 + x * 31) * Math.exp(-((s / 0.009) ** 2)) * inside(z); return shape(x, z) + round(m, x, z) + pl + cross + pucker; };
  const top = grid((u, v) => { const [x, z, m] = sq(u, v, hw, hd); return [x, H(x, z, m), z]; }, us, vs, { flip: true });
  const rim = loop(hw, hd), yE = (x: number, z: number) => H(x, z, 1) - 0.0008;
  const side = grid((i, q) => { const [x, z] = rim[Math.round(i) % rim.length]!, y0 = yE(x, z), b = 1 + 0.03 * Math.sin(Math.PI * q) + 0.004 * Math.sin(i * 0.9) * Math.sin(Math.PI * q); return [x * b, lerp(y0, -th, q), z * b]; }, range(rim.length, 0, rim.length), range(4), { flip: false });
  const P = (off: number, r: number) => tube(rim.map(([x, z]) => new THREE.Vector3(x * 1.006, yE(x, z) + off, z * 1.006)), r, 7, true);
  return { top, side, pipe: P(0.0005, 0.0046), pipe2: tube(rim.map(([x, z]) => new THREE.Vector3(x * 1.004, -th + 0.004, z * 1.004)), 0.0042, 6, true) };
}

export function buildSeat(b: Bin) {
  const top = MOWER.seatTop, VIN = tint([0.034, 0.024, 0.018], 0.5), PIPE = tint([0.42, 0.36, 0.25], 0.6), th = 0.052;
  const cx = top[2] - 0.008, sit = (x: number, z: number) => { const s = Math.exp(-(((Math.abs(x) - 0.07) / 0.066) ** 2 + ((z - 0.03) / 0.12) ** 2)), bol = 0.02 * smooth(0.13, 0.2, Math.abs(x)) + 0.012 * smooth(0.12, 0.19, z) - 0.018 * smooth(-0.12, -0.2, z); return 0.012 + bol - 0.017 * s; };
  const tear = (g: Geo) => { const p = g.attributes.position!; for (let i = 0; i < p.count; i++) { const dx = p.getX(i) - TEAR.x, dz = p.getZ(i) + cx - TEAR.z, c = Math.cos(TEAR.a), s = Math.sin(TEAR.a), u = (dx * c + dz * s) / TEAR.len, v = (-dx * s + dz * c) / TEAR.wid, r = Math.hypot(u, v); if (r < 2.2) p.setY(i, p.getY(i) + 0.0016 * Math.exp(-(((r - 1.15) / 0.35) ** 2)) - 0.0028 * smooth(1, 0.5, r)); } g.computeVertexNormals(); return g; };
  const base = pad(0.226, 0.196, th, [-0.133, -0.0886, -0.0443, 0, 0.0443, 0.0886, 0.133], 0.142, sit);
  const put = (g: Geo) => g.translate(top[0], top[1], cx);
  const wearSit = (p: THREE.Vector3, n: THREE.Vector3, a: [number, number, number, number]) => { const x = Math.abs(p.x), z = p.z - cx, s = Math.exp(-(((x - 0.07) / 0.09) ** 2 + ((z - 0.02) / 0.14) ** 2)); a[3] = s * clamp(n.y); a[0] = Math.max(a[0], 0.5 * smooth(-0.13, -0.19, z) * clamp(n.y + 0.3)); a[1] = Math.max(a[1], 0.25 * (1 - s) * clamp(n.y)); };
  b.add('vinyl', put(tear(base.top)), VIN, { fn: wearSit }); b.add('vinyl', put(base.side), VIN, { dirt: 0.2 }); b.add('vinyl', put(base.pipe), PIPE, { flat: true, fn: (_p, _n, a) => { a[0] = 0.5; } }); b.add('vinyl', put(base.pipe2), PIPE, { flat: true, dirt: 0.4 });
  // back rest: curled forwards at the sides
  const bk = pad(0.205, 0.112, 0.04, [-0.13, -0.0867, -0.0433, 0, 0.0433, 0.0867, 0.13], 0.074, (x, z) => 0.012 - 0.006 * Math.exp(-((x / 0.1) ** 2) - (z / 0.07) ** 2));
  const curl = (g: Geo) => { const p = g.attributes.position!; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setY(i, p.getY(i) + 1.25 * x * x); p.setX(i, x * (1 - 0.6 * x * x)); } g.computeVertexNormals(); return g.applyMatrix4(BM); };
  // sitting face looks forwards (-Z) and slightly up; pad +z runs up the back
  const BM = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.24, -0.971), new THREE.Vector3(0, 0.971, 0.24)).setPosition(0, 0.742, 0.69);
  const B = { fn: (p: THREE.Vector3, n: THREE.Vector3, a: [number, number, number, number]) => { a[3] = 0.6 * Math.exp(-((p.x / 0.12) ** 2 + ((p.y - 0.73) / 0.07) ** 2)) * clamp(-n.z); a[1] = Math.max(a[1], 0.4 * clamp(n.y)); } };
  b.add('vinyl', curl(bk.top), VIN, B); b.add('vinyl', curl(bk.side), VIN, { dirt: 0.2 }); b.add('vinyl', curl(bk.pipe), PIPE, { flat: true, fn: (_p, _n, a) => { a[0] = 0.5; } }); b.add('vinyl', curl(bk.pipe2), PIPE, { flat: true, dirt: 0.3 });
  // steel shell under and behind, painted black
  const BLK = tint(C.enamelBlack, 1);
  b.add('paint', put(thicken(grid((u, v) => { const [x, z, m] = sq(u, v, 0.222, 0.192); return [x, -th - 0.0165 + 0.016 * smooth(0.82, 1, m), z]; }, range(12, -1, 1), range(12, -1, 1)), 0.002)), BLK, { dirt: 0.35 });
  b.add('paint', curl(thicken(grid((u, v) => { const [x, z, m] = sq(u, v, 0.201, 0.108); return [x, -0.0565 + 0.016 * smooth(0.8, 1, m) - 0.004 * Math.exp(-(((Math.abs(x) - 0.1) / 0.02) ** 2)), z]; }, range(16, -1, 1), range(10, -1, 1)), 0.002)), BLK, { dirt: 0.15 });
  // straps joining back to base, each with two bolts
  for (const s of [-1, 1]) {
    const pts = [[0.6, 0.527], [0.655, 0.527], [0.689, 0.545], [0.704, 0.6], [0.7125, 0.65], [0.7325, 0.73]].map(([z, y]) => new THREE.Vector3(s * 0.105, y!, z!));
    b.add('paint', bracket(pts.map((p) => [p.z, p.y] as const), 0.036, 0.004, 0.02).translate(s * 0.105, 0, 0), BLK, { flat: true, dirt: 0.2 });
    for (const z of [0.61, 0.64]) b.bolt('hex', [s * 0.105, 0.5235, z], [0, -1, 0], 0.011, { bleed: 0 }); for (const y of [0.685, 0.715]) b.bolt('hex', [s * 0.105, y, 0.7238 + (y - 0.685) * 0.25], [0, -0.24, 0.97], 0.011, { bleed: 0 });
  }
  // coil springs at the rear, hinge at the front
  for (const s of [-1, 1]) {
    const T = 5.6, x = s * 0.118, z = 0.575, y0 = PAN_Y + 0.003, y1 = top[1] - th - 0.018, n = 92;
    b.add('metal', tube(range(n).map((t) => { const e = smooth(0, 0.14, t) * 0.5 + 0.5 * smooth(0, 0.14, t), f = lerp(0.03, 0.97, smooth(0, 1, t) * 0.25 + t * 0.75), a = t * T * Math.PI * 2, r = 0.0225 - 0.0015 * Math.cos(t * 6.28); void e; return new THREE.Vector3(x + Math.cos(a) * r, lerp(y0, y1, f), z + Math.sin(a) * r); }), 0.0029, 6), tint(C.steel, 0.42), { flat: true, w: 0.5, fn: (_p, n2, a) => { a[1] = 0.45 * clamp(n2.y); a[0] = 0.2; } });
    b.add('paint', bracket([[-0.018, 0.455], [0.0, 0.455], [0.022, 0.458], [0.03, 0.5], [0.032, 0.522], [0.06, 0.524]].map(([a, c]) => [a! + 0.3, c! + 0.008] as const), 0.042, 0.004, 0.006).translate(s * 0.115, 0, 0), BLK, { dirt: 0.3 });
    b.bolt('hex', [s * 0.115, PAN_Y + 0.0045, 0.293], [0, 1, 0], 0.012, { bleed: 0.5 });
  }
  b.add('metal', tube([new THREE.Vector3(-0.15, 0.506, 0.3345), new THREE.Vector3(0.15, 0.506, 0.3345)], 0.0052, 12), tint(C.steel, 0.4), { flat: true, w: 0.4, dirt: 0.3 });
  void merge; void V; const _p: P3 = [0, 0, 0]; void _p;
}
