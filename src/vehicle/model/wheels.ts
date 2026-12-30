/** Tyres with modelled lugs and raised sidewall lettering on pressed-steel rims. Wheel-local: axle along X, outer face towards +X. */
import * as THREE from 'three/webgpu';
import { MOWER } from '../spec.ts';
import { Bin, C, clamp, grid, lerp, merge, range, smooth, tint, tube, turned, type Geo, type P3 } from './kit.ts';

interface TyreSpec { R: number; W: number; rim: number; lug: number; text: string; rear: boolean }
export const FRONT: TyreSpec = { R: MOWER.front.radius, W: MOWER.front.width, rim: 0.104, lug: 0.0085, text: 'HARLAN  TURF RIB  4.80-8  4 PLY  ', rear: false };
export const REAR: TyreSpec = { R: MOWER.rear.radius, W: MOWER.rear.width, rim: 0.138, lug: 0.0135, text: 'HARLAN  FIELD GRIP  20X8.00-10  4 PLY  ', rear: true };

class Carcass {
  readonly curve: THREE.CatmullRomCurve3; readonly len: number; readonly s: TyreSpec;
  constructor(s: TyreSpec) {
    this.s = s; const h = s.W / 2, c = s.R - s.lug, H = c - s.rim, half: [number, number][] = [[h * 0.7, s.rim - 0.004], [h * 0.8, s.rim + 0.004], [h * 0.885, s.rim + H * 0.13], [h * 0.955, s.rim + H * 0.3], [h * 0.978, s.rim + H * 0.47], [h * 0.965, s.rim + H * 0.63], [h * 0.91, s.rim + H * 0.79], [h * 0.8, s.rim + H * 0.905], [h * 0.58, s.rim + H * 0.968], [h * 0.3, s.rim + H * 0.993]];
    const pts = [...half.map(([x, y]) => new THREE.Vector3(-x, y, 0)), new THREE.Vector3(0, c, 0), ...half.map(([x, y]) => new THREE.Vector3(x, y, 0)).reverse()];
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); this.curve.arcLengthDivisions = 400; this.len = this.curve.getLength();
  }
  /** v in metres along the section from the crown centre (+x side positive), th wheel angle, h height off the carcass. */
  at(v: number, th: number, h = 0): THREE.Vector3 {
    const t = clamp(0.5 + v / this.len, 0, 1), p = this.curve.getPointAt(t), T = this.curve.getTangentAt(t), r = p.y + T.x * h, x = p.x - T.y * h;
    return new THREE.Vector3(x, r * Math.cos(th), r * Math.sin(th));
  }
  radiusAt(v: number) { return this.curve.getPointAt(clamp(0.5 + v / this.len, 0, 1)).y; }
}
/** Raised rubber block following the carcass. path: [v, a] metres in the unrolled tread; hw half width; H height per point. */
function lug(c: Carcass, path: readonly (readonly [number, number])[], hw: number, H: number | number[], Rref: number, bev = 0.0014, draft = 0.0012, sink = 0.002): Geo {
  const n = path.length, pos: number[] = [], rings: THREE.Vector3[][] = [], Hh = (i: number) => (typeof H === 'number' ? H : H[i]!);
  const ring = (i: number, along: number, scaleH: (h: number) => number, wAdd: number) => {
    const p = path[i]!, a = path[Math.max(i - 1, 0)]!, b = path[Math.min(i + 1, n - 1)]!, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, tx = dx / l, ty = dy / l, nx = -ty, ny = tx, h = Hh(i);
    const pr: [number, number][] = [[-(hw + draft + wAdd), -sink], [-(hw + wAdd), h - bev], [-(hw - bev + wAdd), h], [hw - bev + wAdd, h], [hw + wAdd, h - bev], [hw + draft + wAdd, -sink]];
    rings.push(pr.map(([o, q]) => c.at(p[0] + nx * o + tx * along, (p[1] + ny * o + ty * along) / Rref, scaleH(q))));
  };
  ring(0, -draft, () => -sink, 0); ring(0, 0, (q) => Math.min(q, Hh(0) - bev), 0); ring(0, bev, (q) => q, 0);
  for (let i = 1; i < n - 1; i++) ring(i, 0, (q) => q, 0);
  ring(n - 1, -bev, (q) => q, 0); ring(n - 1, 0, (q) => Math.min(q, Hh(n - 1) - bev), 0); ring(n - 1, draft, () => -sink, 0);
  const tri = (a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < 5; j++) { const a = rings[i]![j]!, b = rings[i]![j + 1]!, d = rings[i + 1]![j]!, e = rings[i + 1]![j + 1]!; tri(a, b, d); tri(b, e, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  // orientation check: the first top face must look away from the axle
  const nn = g.attributes.normal!, mid = Math.floor((rings.length - 1) / 2) * 30 + 12; if (nn.getY(mid) * pos[mid * 3 + 1]! + nn.getZ(mid) * pos[mid * 3 + 2]! + nn.getX(mid) * pos[mid * 3]! < 0) { for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) { const t = pos[i + 3 + k]!; pos[i + 3 + k] = pos[i + 6 + k]!; pos[i + 6 + k] = t; } g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); }
  return g;
}
/** One raised letter stroke: a flat-topped ridge, 16 triangles. */
function stroke(c: Carcass, p: readonly [number, number], q: readonly [number, number], r: number): Geo {
  const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, tx = dx / l, ty = dy / l, w = 0.00085, P = (o: readonly [number, number], al: number, ac: number, h: number) => { const v = c.at(o[0] + tx * al - ty * ac, (o[1] + ty * al + tx * ac) / r, h); return [v.x, v.y, v.z]; };
  const b = [P(p, -w * 1.5, -w * 1.5, -0.0004), P(p, -w * 1.5, w * 1.5, -0.0004), P(q, w * 1.5, w * 1.5, -0.0004), P(q, w * 1.5, -w * 1.5, -0.0004)], t = [P(p, -w, -w, 0.0012), P(p, -w, w, 0.0012), P(q, w, w, 0.0012), P(q, w, -w, 0.0012)], pos: number[] = [];
  const quad = (A: number[], B: number[], C2: number[], D: number[]) => pos.push(...A, ...B, ...C2, ...A, ...C2, ...D);
  quad(t[0]!, t[1]!, t[2]!, t[3]!); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(b[i]!, b[j]!, t[j]!, t[i]!); }
  const g = new THREE.BufferGeometry(), n = new THREE.Vector3(), a = new THREE.Vector3(...(t[0]! as [number, number, number])), u = new THREE.Vector3(...(t[1]! as [number, number, number])).sub(a); n.copy(new THREE.Vector3(...(t[2]! as [number, number, number])).sub(a)); u.cross(n);
  const m = c.at(p[0], p[1] / r, 0.01).sub(c.at(p[0], p[1] / r, 0)); if (u.dot(m) < 0) for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) { const z = pos[i + 3 + k]!; pos[i + 3 + k] = pos[i + 6 + k]!; pos[i + 6 + k] = z; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
/** Stroke font on a 4 x 6 grid for moulded lettering. */
const F: Record<string, number[][]> = {
  A: [[0, 0, 0, 4, 2, 6, 4, 4, 4, 0], [0, 2.4, 4, 2.4]], D: [[0, 0, 0, 6, 2.6, 6, 4, 4.4, 4, 1.6, 2.6, 0, 0, 0]], E: [[4, 0, 0, 0, 0, 6, 4, 6], [0, 3, 3, 3]], F: [[0, 0, 0, 6, 4, 6], [0, 3, 3, 3]], G: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 4, 0, 4, 2.8, 2.4, 2.8]], H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]], I: [[2, 0, 2, 6]], L: [[0, 6, 0, 0, 4, 0]], N: [[0, 0, 0, 6, 4, 0, 4, 6]], P: [[0, 0, 0, 6, 4, 6, 4, 3, 0, 3]], R: [[0, 0, 0, 6, 4, 6, 4, 3, 0, 3], [1.6, 3, 4, 0]], T: [[2, 0, 2, 6], [0, 6, 4, 6]], U: [[0, 6, 0, 1, 1, 0, 3, 0, 4, 1, 4, 6]], B: [[0, 0, 0, 6, 3.4, 6, 3.4, 3.2, 4, 2.6, 4, 0, 0, 0], [0, 3.1, 3.4, 3.1]], X: [[0, 0, 4, 6], [0, 6, 4, 0]], Y: [[0, 6, 2, 3, 4, 6], [2, 3, 2, 0]],
  '0': [[1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 1, 3, 0, 1, 0]], '1': [[2, 0, 2, 6, 1, 5]], '2': [[0, 5, 1, 6, 3, 6, 4, 5, 4, 4, 0, 0, 4, 0]], '4': [[3, 0, 3, 6, 0, 2, 4, 2]], '8': [[1, 3.2, 0, 2.2, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2.2, 3, 3.2, 1, 3.2, 0.3, 4, 0.3, 5.2, 1.2, 6, 2.8, 6, 3.7, 5.2, 3.7, 4, 3, 3.2]], '.': [[1.8, 0, 2.2, 0.4]], '-': [[0.6, 3, 3.4, 3]],
};
function lettering(c: Carcass, side: number, v0: number, size: number, text: string, th0: number): Geo[] {
  const out: Geo[] = [], r = c.radiusAt(v0), u = size / 6; let a = th0;
  for (const ch of text) {
    for (const st of F[ch] ?? []) for (let i = 0; i + 3 < st.length; i += 2) {
      const f = (x: number, y: number) => [side * (Math.abs(v0) - y * u + size / 2), a * r - side * x * u] as const; // up the letter = towards the tread
      out.push(stroke(c, f(st[i]!, st[i + 1]!), f(st[i + 2]!, st[i + 3]!), r));
    }
    a -= (side * u * 5.7) / r;
  }
  return out;
}

export function buildTyre(b: Bin, s: TyreSpec) {
  const c = new Carcass(s), half = c.len / 2, seg = s.rear ? 56 : 52;
  // bands of moulded rings on the sidewall, all relative to the bead
  const ringH = (v: number) => { const d = half - Math.abs(v); let h = 0; for (const [p, w, k] of [[0.011, 0.0018, 0.0022], [s.rear ? 0.062 : 0.05, 0.0011, 0.0011]] as const) h += k * smooth(w * 1.25, w * 0.55, Math.abs(d - p)); return h; };
  const vs = [...new Set([...range(s.rear ? 22 : 20, -half, half), ...[-1, 1].flatMap((k) => [0.011, s.rear ? 0.062 : 0.05].flatMap((p) => [-0.0024, -0.001, 0.001, 0.0024].map((o) => k * (half - p - o))))])].sort((x, y) => x - y);
  const carc = grid((v, th) => { const p = c.at(v, th, ringH(v)); return [p.x, p.y, p.z]; }, vs, range(seg, 0, Math.PI * 2), { flip: false });
  { const n = carc.attributes.normal!, p = carc.attributes.position!, m = Math.floor(vs.length / 2); if (n.getY(m) * p.getY(m) < 0) { const ix = carc.index!.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]!; ix[i + 1] = ix[i + 2]!; ix[i + 2] = t; } for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); } }
  const lugs: Geo[] = [], Rr = s.R - s.lug;
  if (s.rear) {
    const N = 21, P = (Math.PI * 2 * Rr) / N;
    for (let i = 0; i < N; i++) for (const k of [-1, 1]) {
      const a0 = i * P + (k > 0 ? P / 2 : 0), wob = 1 + 0.02 * Math.sin(i * 7.3 + k);
      const path = range(7).map((t) => { const v = lerp(-0.006, half * 0.7, t) * k, a = a0 + 0.068 * t ** 0.8 * wob; return [v, a] as const; }), H = range(7).map((t) => s.lug * (1 - 0.5 * smooth(0.78, 1, t)));
      lugs.push(lug(c, path, 0.0092, H, Rr, 0.0019, 0.0024, 0.003));
      // tie bars between lug feet
      lugs.push(lug(c, [[k * half * 0.2, a0 + 0.034], [k * half * 0.2 + k * 0.004, a0 + P * 0.98 + 0.02]], 0.0035, s.lug * 0.34, Rr, 0.001, 0.001, 0.002));
    }
  } else {
    const N = 34, P = (Math.PI * 2 * Rr) / N;
    for (const [v, hw] of [[-0.0125, 0.0058], [0.0125, 0.0058]] as const) for (let i = 0; i < N; i++) lugs.push(lug(c, [[v - 0.0035, i * P + 0.0012], [v + 0.0035, (i + 0.5) * P], [v - 0.0035, (i + 1) * P - 0.0022]], hw, s.lug, Rr, 0.0012, 0.0011));
    for (const k of [-1, 1]) for (let i = 0; i < N; i++) { const a = (i + (k > 0 ? 0.5 : 0)) * P, w = P * 0.36;
      lugs.push(lug(c, [[k * 0.027, a], [k * 0.038, a + 0.0022], [k * (half * 0.55), a + 0.0052]], w, [s.lug, s.lug * 0.98, s.lug * 0.82], Rr, 0.0013, 0.0012)); }
  }
  const text = [...lettering(c, 1, half - (s.rear ? 0.041 : 0.034), s.rear ? 0.017 : 0.0115, s.text, 0.3), ...(s.rear ? [] : lettering(c, -1, half - 0.034, 0.0115, s.text, 0.3))];
  // moulding vents: stubby rubber whiskers nobody trimmed
  const vents: Geo[] = []; for (let i = 0; i < 26; i++) { const th = i * 0.2417 * 1.7 + 0.3, v = (i % 2 ? 1 : -1) * half * (0.56 + 0.06 * Math.sin(i * 5)), p = c.at(v, th), q = c.at(v, th + 0.012 * Math.sin(i * 3), 0.0045 + 0.002 * Math.sin(i * 9)); vents.push(tube([p, q], 0.0005, 4)); }
  const fn = (p: THREE.Vector3, _n: THREE.Vector3, a: [number, number, number, number]) => { const r = Math.hypot(p.y, p.z), top = smooth(s.R - 0.004, s.R - 0.0006, r); a[0] = 0.75 * top; const groove = smooth(s.R - 0.002, s.R - s.lug * 0.85, r) * smooth(s.R - s.lug * 2.6, s.R - s.lug * 1.3, r); a[1] = clamp(0.92 * groove + 0.42 * smooth(s.rim + 0.02, s.rim, r) + 0.28); };
  b.add('matte', merge([carc, ...lugs, ...text, ...vents]), tint(C.rubber, 0.82), { flat: true, rand: s.rear ? 0.35 : 0.7, fn });
}

export function buildRim(b: Bin, s: TyreSpec) {
  const h = s.W / 2, r = s.rim, CREAM = tint(C.cream, 0), out = h * 0.8, ph = 0.6;
  // barrel with drop centre and curled flanges, seen from outside and in
  const barrel: [number, number][] = [[r + 0.0075, out + 0.0045], [r + 0.0092, out + 0.002], [r + 0.0085, out - 0.001], [r + 0.003, out - 0.0025], [r - 0.002, out - 0.005], [r - 0.004, out - 0.016], [r - 0.012, out - 0.024], [r - 0.018, out * 0.3], [r - 0.018, -out * 0.3], [r - 0.012, -out + 0.024], [r - 0.004, -out + 0.016], [r + 0.003, -out + 0.0025], [r + 0.0092, -out - 0.002], [r + 0.0075, -out - 0.0045]];
  const T = 0.0024, inner = barrel.map(([x, y], i) => [x - (i > 1 && i < 12 ? T : 0.0035), y + (i <= 1 ? 0.0004 : i >= 12 ? -0.0004 : 0)] as [number, number]);
  const rot = (g: Geo) => g.rotateZ(-Math.PI / 2); // +Y (lathe axis) -> +X outside
  const mud = (p: THREE.Vector3, n: THREE.Vector3, a: [number, number, number, number]) => { const q = Math.hypot(p.y, p.z); a[1] = Math.max(a[1], 0.62 * smooth(r - 0.03, r - 0.002, q), p.x < -0.01 ? 0.7 : 0); a[0] = Math.max(a[0] * 0.9, q > r + 0.004 ? 0.55 : 0); void n; };
  b.add('paint', rot(merge([turned([...barrel, ...[...inner].reverse()], 36, 0.9)])), CREAM, { fn: mud, rand: 0.4 });
  // pressed disc: rolled shoulder, raised ring, dished centre; round hand holes in the rear disc
  const x0 = out * (s.rear ? 0.18 : 0.3), hub = s.rear ? 0.042 : 0.031, disc: [number, number][] = [[r - 0.0145, x0 - 0.019], [r - 0.0165, x0 - 0.006], [r - 0.021, x0 + 0.003], [r - 0.029, x0 + 0.0075], [r - 0.037, x0 + 0.006], [r - 0.045, x0 - 0.0005], [lerp(hub, r, 0.42), x0 - 0.005], [lerp(hub, r, 0.26), x0 - 0.0052], [hub + 0.008, x0 - 0.001], [hub, x0 + 0.0065], [hub - 0.006, x0 + 0.0078], [0, x0 + 0.0078]];
  const seg = s.rear ? 48 : 50, prof = new THREE.CatmullRomCurve3(disc.map(([a, y]) => new THREE.Vector3(a, y, 0)), false, 'centripetal'), ts = range(s.rear ? 26 : 20), holes = s.rear ? 8 : 0, hr = lerp(hub, r, 0.52), hs = 0.0125;
  const dimple = (q: number, a: number) => { if (!s.rear) { const k = 5, d = Math.abs((((a * k) / 6.28318) % 1) - 0.5) * (6.28318 / k) * q; return -0.0045 * (1 - smooth(0.004, 0.013, d)) * smooth(hub + 0.006, hub + 0.02, q) * smooth(r - 0.03, r - 0.042, q); } return 0; };
  const D = (t: number, a: number): P3 => { const p = prof.getPointAt(t); let q = p.x, y = p.y; if (holes) { const k = Math.round((a / 6.28318) * holes), ha = (k / holes) * 6.28318, dx = q * Math.cos(a - ha) - hr, dy = q * Math.sin(a - ha), d = Math.hypot(dx, dy); if (d < 0.02 && d > 1e-5) { y += 0.0008 * smooth(0.02, 0.0135, d); } } return [y + dimple(q, a), q * Math.cos(a), q * Math.sin(a)]; };
  const face = grid(D, ts, range(seg, 0, Math.PI * 2), { flip: true }), nx = face.attributes.normal!; if (nx.getX(20) < 0) { const ix = face.index!.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]!; ix[i + 1] = ix[i + 2]!; ix[i + 2] = t; } for (let i = 0; i < nx.count; i++) nx.setXYZ(i, -nx.getX(i), -nx.getY(i), -nx.getZ(i)); }
  const back = grid(D, range(9), range(s.rear ? 40 : 30, 0, Math.PI * 2), { flip: true }); { const ix = back.index!.array, n = back.attributes.normal!; if (n.getX(8) < 0) { for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]!; ix[i + 1] = ix[i + 2]!; ix[i + 2] = t; } for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); } } { const ix = back.index!.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]!; ix[i + 1] = ix[i + 2]!; ix[i + 2] = t; } const n = back.attributes.normal!; for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); back.translate(-0.003, 0, 0); }
  b.add('paint', face, CREAM, { rand: 0.4, fn: (p, n, a) => { mud(p, n, a); if (holes) { const q = Math.hypot(p.y, p.z), an = Math.atan2(p.z, p.y), k = Math.round((an / 6.28318) * holes), ha = (k / holes) * 6.28318, d = Math.hypot(q * Math.cos(an - ha) - hr, q * Math.sin(an - ha)); if (d < hs * 1.35) a[1] = Math.max(a[1], 0.45); } } });
  b.add('paint', back, CREAM, { rand: 0.4, dirt: 0.75 });
  // hand holes: rolled lips round deep, dark openings
  for (let i = 0; i < holes; i++) { const a = (i / holes) * 6.28318, y = range(60).map((t) => prof.getPointAt(t)).reduce((m, p) => (Math.abs(p.x - hr) < Math.abs(m.x - hr) ? p : m)).y, H = (g: Geo) => rot(g).translate(y + 0.0004, Math.cos(a) * hr, Math.sin(a) * hr);
    b.add('paint', H(turned([[hs - 0.0008, -0.001], [hs - 0.0004, 0.0022], [hs + 0.0012, 0.0034], [hs + 0.0034, 0.0026], [hs + 0.0058, 0.0004], [hs + 0.007, -0.0012]], 22, 0)), CREAM, { flat: true, rand: 0.4, fn: (_p, _n, q) => { q[0] = 0.5; q[1] = 0.4; } });
    b.add('matte', H(turned([[0, 0.0008], [hs, 0.0008]], 18, 0)), [0.006, 0.0055, 0.005, 0.95], { flat: true }); }
  // hub hardware
  const X = (g: Geo, x: number) => rot(g).translate(x, 0, 0);
  if (s.rear) {
    b.add('metal', X(turned([[0, 0.03], [0.012, 0.03], [0.0135, 0.0285], [0.0135, 0.012], [0.026, 0.0105], [0.029, 0.008], [0.03, 0]], 30, 0.5), x0 + 0.0072), tint(C.iron, 0.55), { w: 0.5, dirt: 0.5 });
    for (let i = 0; i < 5; i++) { const a = ph + (i / 5) * 6.28318, py = Math.cos(a) * 0.0415, pz = Math.sin(a) * 0.0415; b.add('metal', X(merge([turned([[0, 0.0225], [0.0042, 0.0225], [0.0052, 0.0215], [0.0052, 0.012]], 12, 0.4), turned([[0.0052, 0.0165], [0.0092, 0.0165], [0.0108, 0.0145], [0.0108, 0.0055], [0.0088, 0.0012], [0.007, 0]], 6, 0.35)]), x0 + 0.0045).translate(0, py, pz), tint(C.zinc, 0.42), { w: 0.65, dirt: 0.35 }); }
    b.add('metal', tube([new THREE.Vector3(x0 + 0.031, -0.016, 0.003), new THREE.Vector3(x0 + 0.031, 0.014, -0.001), new THREE.Vector3(x0 + 0.031, 0.019, -0.006)], 0.0013, 6), tint(C.steel, 0.4), { flat: true, w: 0.6 });
  } else {
    b.add('metal', X(turned([[0, 0.0215], [0.009, 0.0212], [0.0185, 0.0196], [0.0245, 0.016], [0.0268, 0.0105], [0.0272, 0.004], [0.0292, 0.0022], [0.0296, 0]], 40, 0), x0 + 0.0072), tint(C.chrome, 0.2), { flat: true, w: 0.36, fn: (p, _n, a) => { a[0] = 0.2 + 0.5 * smooth(0.02, 0.027, Math.hypot(p.y, p.z)) * smooth(0.0296, 0.027, Math.hypot(p.y, p.z)); a[1] = 0.55 * smooth(0.024, 0.029, Math.hypot(p.y, p.z)); } });
    for (let i = 0; i < 5; i++) { const a = ph + (i / 5) * 6.28318; b.add('metal', X(turned([[0, 0.0055], [0.0045, 0.0055], [0.006, 0.0045], [0.006, 0]], 6, 0.35), x0 - 0.0005).translate(0, Math.cos(a) * 0.045, Math.sin(a) * 0.045), tint(C.zinc, 0.45), { w: 0.6, dirt: 0.4 }); }
  }
  b.add('metal', X(turned([[0, -0.012], [s.rear ? 0.028 : 0.021, -0.012], [s.rear ? 0.028 : 0.021, 0]], 20, 0.5).scale(1, s.rear ? 5.2 : 5, 1), x0 - 0.002), tint(C.iron, 0.6), { w: 0.6, dirt: 0.8 });
  // valve stem with cap, poking through the disc shoulder
  { const q = r - 0.021, a = 1.35, g = merge([turned([[0.0052, 0], [0.005, 0.004], [0.0034, 0.008], [0.0032, 0.019], [0, 0.019]], 14, 0)]).rotateZ(-Math.PI / 2 + 0.35).translate(x0 + 0.002, q, 0).rotateX(a), cap = turned([[0, 0.0105], [0.0028, 0.0102], [0.0037, 0.009], [0.0039, 0], [0.003, 0]], 10, 0.5).translate(0, 0.0175, 0).rotateZ(-Math.PI / 2 + 0.35).translate(x0 + 0.002, q, 0).rotateX(a);
    b.add('metal', merge([g, cap]), tint(C.brass, 0.4), { w: 0.2, dirt: 0.4 }); }
  // balance: a clip-on lead weight on one flange
  if (!s.rear) b.add('metal', tube(range(6).map((t) => { const a = 3.6 + t * 0.22; return new THREE.Vector3(out + 0.0035, Math.cos(a) * (r + 0.0045), Math.sin(a) * (r + 0.0045)); }), 0.0042, 8), tint([0.3, 0.3, 0.3], 0.6), { flat: true, w: 0.1 });
}
