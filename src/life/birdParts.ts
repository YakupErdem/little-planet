/** Bird anatomy: bodies as swept forms, wings and tails built feather by feather. -Z forward, metres. */
import * as THREE from 'three/webgpu';
import { merge, spline, sweep, type Geo, type P3 } from '../geo/builders.ts';
import { fbm, smoothstep } from '../core/noise.ts';

/** part.w: 0 always, 1 folded wing, 2 open wing, 3 head, 4 leg. part.xyz: span 0..1, side, free. */
export const GROUP = { body: 0, folded: 1, open: 2, head: 3, leg: 4 } as const;
export type Tint = (p: THREE.Vector3, n: THREE.Vector3, u: number, v: number) => P3;
const mixc = (a: P3, b: P3, t: number): P3 => { t = Math.min(1, Math.max(0, t)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };

/** Bake colour + roughness and the animation tag into a geometry. */
function dress(g: Geo, tint: Tint, rough: number, part: (p: THREE.Vector3) => [number, number, number, number]): Geo {
  if (!g.attributes.normal) g.computeVertexNormals();
  const P = g.attributes.position!, N = g.attributes.normal!, U = g.attributes.uv, c = new Float32Array(P.count * 4), t = new Float32Array(P.count * 4), p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i); c.set([...tint(p, n, U?.getX(i) ?? 0, U?.getY(i) ?? 0), rough], i * 4); t.set(part(p), i * 4); }
  g.setAttribute('tint', new THREE.BufferAttribute(c, 4)); g.setAttribute('part', new THREE.BufferAttribute(t, 4)); return g;
}
/** One vane: tapered strip from `a` along `dir`, slightly cupped, blunt or pointed tip. uv.x across, uv.y along. */
function feather(a: P3, dir: P3, len: number, w: number, sag: number, pointed = 0.5): Geo {
  const st = [0, 0.35, 0.7, 0.92, 1], ws = [0.55, 0.95, 1, 0.75 - 0.35 * pointed, 0.18], pos: number[] = [], uv: number[] = [], idx: number[] = [], sx = -dir[2], sz = dir[0];
  st.forEach((t, i) => { for (const s of [-1, 1]) { pos.push(a[0] + dir[0] * len * t + sx * w * 0.5 * ws[i]! * s, a[1] + dir[1] * len * t - sag * t * t + (s < 0 ? 0 : 0.0006), a[2] + dir[2] * len * t + sz * w * 0.5 * ws[i]! * s); uv.push(s * 0.5 + 0.5, t); } });
  for (let i = 0; i < st.length - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  if (g.attributes.normal!.getY(2) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  return g;
}
interface WingSpec { bone: P3[]; feathers: number; angle: (s: number) => number; len: (s: number) => number; width: (s: number) => number; covert: number; span: number; pointed: number }
function wing(side: number, sp: WingSpec, flight: Tint, cov: Tint, rough: number): Geo[] {
  const c = spline(sp.bone), out: Geo[] = [], tag = (p: THREE.Vector3): [number, number, number, number] => [Math.abs(p.x) / sp.span, side, 0, GROUP.open], v = new THREE.Vector3();
  for (let k = 0; k < sp.feathers; k++) {
    const s = k / (sp.feathers - 1); c.getPointAt(Math.min(1, s * 0.97 + 0.02), v); const a = sp.angle(s);
    out.push(dress(feather([v.x * side, v.y - 0.0004 * k * 0.4, v.z], [Math.sin(a) * side, 0, Math.cos(a)], sp.len(s), sp.width(s), 0.004 * s, sp.pointed), flight, rough, tag));
  }
  // coverts and leading edge: a cambered skin over the quills
  const n = 12, m = 4, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const under of [0, 1]) for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const s = i / n, t = j / m, taper = 1 - 0.75 * s * s, thick = 0.0052 * taper * Math.sqrt(t + 0.02) * (1 - t) * 1.9; c.getPointAt(s, v); const a = sp.angle(s) * 0.8, L = sp.covert * taper;
    pos.push((v.x + Math.sin(a) * L * t) * side, v.y + (under ? -thick * 0.45 - 0.0009 : thick) + 0.0006, v.z - 0.003 * taper + Math.cos(a) * L * t); uv.push(t, s);
  }
  const row = m + 1, half = (n + 1) * row;
  for (const under of [0, 1]) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = under * half + i * row + j, f = (side > 0) !== !!under; idx.push(a, f ? a + 1 : a + row, f ? a + row : a + 1, a + 1, f ? a + row + 1 : a + row, f ? a + row : a + row + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  let s = 0; for (let i = 0; i < half; i++) s += g.attributes.normal!.getY(i); if (s < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  out.push(dress(g, cov, rough, tag)); return out;
}
const bodyPart = (): [number, number, number, number] => [0, 0, 0, GROUP.body];

/** Barn swallow: 17 cm, 33 cm span, steel-blue above, rufous throat, forked tail with streamers. Origin at the centre of mass. */
export function swallow(): Geo {
  const blue: P3 = [0.018, 0.026, 0.060], dark: P3 = [0.030, 0.029, 0.031], cream: P3 = [0.50, 0.40, 0.29], rufous: P3 = [0.24, 0.060, 0.022], parts: Geo[] = [];
  const body = sweep(spline([[0, 0.001, -0.064], [0, 0.003, -0.050], [0, 0.0035, -0.036], [0, 0.001, -0.012], [0, 0, 0.016], [0, 0.002, 0.052]]),
    (t, a) => (0.0012 + 0.0098 * Math.exp(-(((t - 0.20) / 0.115) ** 2)) + 0.0142 * Math.exp(-(((t - 0.50) / 0.22) ** 2)) + 0.0045 * Math.exp(-(((t - 0.85) / 0.2) ** 2))) * (1 + 0.05 * Math.cos(2 * a)), 24, 12);
  parts.push(dress(body, (p) => {
    const under = smoothstep(0.0035, -0.0035, p.y - 0.0015 + fbm(p.x * 90, p.y * 90, p.z * 90, 2) * 0.004), z = p.z;
    let c = mixc(blue, cream, under); c = mixc(c, rufous, Math.max(under * smoothstep(-0.033, -0.040, z), smoothstep(-0.052, -0.057, z) * smoothstep(0.012, 0.004, p.y))); c = mixc(c, blue, under * smoothstep(0.004, 0.001, Math.abs(z + 0.031))); return mixc(c, [0.012, 0.011, 0.011], smoothstep(-0.0605, -0.0625, z));
  }, 0.42, bodyPart));
  const spec: WingSpec = { bone: [[0.008, 0.005, -0.020], [0.030, 0.007, -0.034], [0.056, 0.007, -0.035], [0.090, 0.006, -0.018], [0.122, 0.005, 0.006]], feathers: 17, covert: 0.026, span: 0.168, pointed: 1,
    angle: (s) => 0.10 + 0.30 * s + 0.48 * s ** 3, len: (s) => (s < 0.45 ? 0.044 - 0.006 * Math.sin((s / 0.45) * Math.PI) : 0.044 + 0.030 * Math.pow((s - 0.45) / 0.55, 0.9)), width: (s) => 0.0185 - 0.0085 * s };
  for (const s of [1, -1]) parts.push(...wing(s, spec, (_p, _n, u) => mixc(dark, [0.055, 0.050, 0.047], u * 0.7), (p, n, u) => (n.y > 0 ? mixc(blue, dark, u) : mixc([0.30, 0.235, 0.17], dark, u * 0.8 + (p.x * p.x) * 6)), 0.5));
  for (const s of [1, -1]) for (let k = 0; k < 6; k++) { const a = 0.03 + k * 0.052; parts.push(dress(feather([s * 0.0016 * k, 0.0026 - k * 0.0003, 0.040], [Math.sin(a) * s, 0, Math.cos(a)], k === 5 ? 0.082 : 0.036 + k * 0.004, k === 5 ? 0.0052 : 0.0105, 0.001, k === 5 ? 1 : 0.4), (_p, _n, _u, v) => mixc(dark, [0.50, 0.48, 0.44], k < 5 ? smoothstep(0.09, 0.02, Math.abs(v - 0.74)) * smoothstep(0.75, 0.45, Math.abs(_u * 2 - 1)) * 0.6 : 0), 0.5, () => [0, 0, 1, GROUP.body])); }
  return merge(parts);
}

/** House sparrow, male: 14.5 cm. Modelled 9 mm above the origin (SPARROW_FEET), where the toes stand. */
export const SPARROW_FEET = 0.0092;
export const SPARROW_NECK: P3 = [0, 0.070, -0.028];
export function sparrow(): Geo {
  const grey: P3 = [0.115, 0.108, 0.098], chest: P3 = [0.085, 0.027, 0.011], black: P3 = [0.010, 0.009, 0.008], buff: P3 = [0.235, 0.205, 0.165], white: P3 = [0.40, 0.375, 0.335], back: P3 = [0.115, 0.064, 0.032], parts: Geo[] = [];
  const axis = spline([[0, 0.0505, 0.050], [0, 0.0485, 0.030], [0, 0.0475, 0.006], [0, 0.0530, -0.016], [0, 0.0650, -0.030], [0, 0.0845, -0.0400]]);
  const girth = (t: number) => 0.0035 + 0.0225 * Math.exp(-(((t - 0.49) / 0.285) ** 2)) + 0.0118 * Math.exp(-(((t - 0.86) / 0.24) ** 2));
  const torso = sweep(axis, (t, a) => girth(t) * (1 + 0.04 * Math.cos(2 * a)), 30, 20), along = Array.from({ length: 41 }, (_, i) => ({ t: i / 40, c: axis.getPointAt(i / 40) }));
  /** Lateral half-width of the body at a height and station, so folded wings lie on it. */
  const flank = (y: number, z: number) => { let w = 0; for (const { t, c } of along) { const q = girth(t) ** 2 - (y - c.y) ** 2 - (z - c.z) ** 2; if (q > w) w = q; } return Math.sqrt(w); };
  parts.push(dress(torso, (p, nr) => {
    const n = fbm(p.x * 130, p.y * 130, p.z * 60, 3), top = smoothstep(-0.003, 0.007, p.y - (0.0555 - p.z * 0.12) + n * 0.004);
    let c = mixc(mixc(buff, grey, 0.45 + n * 0.5), back, top); c = mixc(c, grey, top * smoothstep(0.022, 0.034, p.z)); const dorsal = smoothstep(-0.05, 0.45, nr.y * 0.6 + nr.z); c = mixc(c, chest, dorsal * smoothstep(-0.020, -0.030, p.z) * 0.8); c = mixc(c, mixc(buff, grey, 0.5), smoothstep(-0.012, -0.022, p.z) * (1 - dorsal));
    return mixc(c, black, smoothstep(0.0150, 0.0095, Math.abs(p.x) + n * 0.005) * smoothstep(-0.022, -0.030, p.z - (p.y - 0.06) * 0.35) * smoothstep(0.046, 0.055, p.y) * (1 - dorsal)); // bib spills onto the breast
  }, 0.78, (p) => [smoothstep(0.052, 0.062, p.y - p.z * -0.10) * smoothstep(-0.030, -0.014, p.z) * smoothstep(0.030, 0.018, p.z), 0, 0, GROUP.body]));
  const head = new THREE.SphereGeometry(1, 20, 14); head.scale(0.0154, 0.0146, 0.0178); head.translate(0, 0.0865, -0.0415);
  const hp = (): [number, number, number, number] => [0, 0, 0, GROUP.head];
  parts.push(dress(head, (p) => {
    const y = p.y - 0.0865, z = p.z + 0.0415, x = Math.abs(p.x), n = fbm(p.x * 160, p.y * 160, p.z * 160, 2) * 0.0022;
    let c = mixc(white, grey, 0.15 + smoothstep(0.000, 0.012, z) * 0.6); // cheek
    c = mixc(c, chest, Math.max(smoothstep(0.0010, 0.0036, y + n) * smoothstep(-0.013, -0.005, z), smoothstep(0.004, 0.011, z + n) * smoothstep(-0.012, -0.004, y))); // chestnut behind the eye, down the nape
    c = mixc(c, grey, smoothstep(0.0098, 0.0072, x + n) * smoothstep(0.004, 0.0075, y + (z < 0 ? -z * 0.12 : 0))); // crown
    c = mixc(c, black, smoothstep(0.0032, 0.0014, Math.abs(y - 0.0016 - (z + 0.012) * 0.10) + n * 0.4) * smoothstep(-0.0035, -0.0070, z) * smoothstep(0.003, 0.006, x)); // stripe through the lores and eye
    return mixc(c, black, smoothstep(0.0112, 0.0085, x + n) * smoothstep(-0.0005, -0.0045, y) * smoothstep(0.010, 0.002, z)); // bib
  }, 0.75, hp));
  const bill = sweep(spline([[0, 0.0862, -0.0545], [0, 0.0852, -0.0610], [0, 0.0832, -0.0695]]), (t, a) => 0.0056 * Math.pow(1 - t, 0.75) * (1 - 0.12 * Math.abs(Math.cos(a))), 8, 9); parts.push(dress(bill, () => [0.022, 0.020, 0.020], 0.4, hp));
  for (const s of [1, -1]) {
    const eye = new THREE.SphereGeometry(0.0023, 9, 7); eye.translate(s * 0.0122, 0.0890, -0.0508); parts.push(dress(eye, () => [0.008, 0.006, 0.005], 0.08, hp));
    // folded wing: scapular shell, two rows of coverts, tertials, stacked primaries reaching over the rump
    const layers: [P3, P3, P3, number, number, P3, P3][] = [
      [[0.0165, 0.0640, -0.0245], [0.0243, 0.0560, -0.002], [0.0165, 0.0535, 0.022], 0.0150, 1, chest, [0.13, 0.045, 0.018]],
      [[0.0215, 0.0585, -0.0150], [0.0245, 0.0505, 0.008], [0.0150, 0.0500, 0.034], 0.0125, 0.6, back, white],
      [[0.0205, 0.0615, -0.0050], [0.0190, 0.0555, 0.018], [0.0085, 0.0520, 0.046], 0.0115, 0.6, [0.055, 0.036, 0.022], buff],
      [[0.0215, 0.0530, 0.0020], [0.0175, 0.0480, 0.030], [0.0060, 0.0490, 0.066], 0.0080, 0.9, [0.040, 0.030, 0.023], [0.15, 0.10, 0.06]],
    ];
    layers.forEach(([a, b, c, w, pt, c0, c1], L) => {
      const cv = spline([[a[0] * s, a[1], a[2]], [b[0] * s, b[1], b[2]], [c[0] * s, c[1], c[2]]]), n = 9, m = 5, pos: number[] = [], uv: number[] = [], idx: number[] = [], q = new THREE.Vector3();
      for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const t = i / n, k = (j / m) * 2 - 1, half = w * 0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.72 + 0.16)), 0.8) * (1 - pt * t * t * 0.8); cv.getPointAt(t, q); const y = q.y + k * half, z = q.z + k * half * 0.25, lie = Math.max(flank(y, z), Math.abs(q.x) * smoothstep(0.018, 0.045, z) * 0.75) + 0.0012 + 0.00055 * (3 - L) + 0.0009 * (1 - k * k); pos.push(s * lie, y, z); uv.push(j / m, t); }
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const o = i * (m + 1) + j; idx.push(o, o + 1, o + m + 1, o + 1, o + m + 2, o + m + 1); }
      if (s > 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const N = g.attributes.normal!; if (N.getX((m + 1) * 4 + 2) * s < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
      parts.push(dress(g, (_p, _n, u, v) => mixc(c0, c1, L === 0 ? v * 0.5 : L === 1 ? smoothstep(0.86, 0.97, v) * 0.95 : u * 0.25), 0.72, (p) => [p.z, s, L, GROUP.folded]));
    });
    const spec: WingSpec = { bone: [[0.012, 0.062, -0.020], [0.030, 0.064, -0.032], [0.050, 0.064, -0.030], [0.074, 0.063, -0.016]], feathers: 15, covert: 0.026, span: 0.118, pointed: 0.3, angle: (q) => 0.05 + 0.35 * q + 0.85 * q ** 3, len: (q) => 0.046 + 0.008 * Math.sin(q * 2.6), width: () => 0.0165 };
    parts.push(...wing(s, spec, (_p, _n, u) => mixc([0.050, 0.036, 0.026], [0.17, 0.115, 0.065], u * u), (_p, n, u) => (n.y > 0 ? mixc(chest, [0.07, 0.045, 0.028], u) : mixc(buff, grey, u)), 0.75));
    // legs: tarsus and four toes
    const leg = (pts: P3[], r: number) => parts.push(dress(sweep(spline(pts), r, 5, 5), () => [0.17, 0.095, 0.060], 0.6, () => [0, s, 0, GROUP.leg]));
    leg([[s * 0.0095, 0.036, 0.004], [s * 0.0105, 0.0265, 0.010], [s * 0.0115, 0.0115, 0.000]], 0.0012);
    for (const a of [-0.45, 0, 0.45]) leg([[s * 0.0115, 0.0115, 0], [s * 0.0115 + Math.sin(a) * 0.008, 0.0112, -0.0075 * Math.cos(a)], [s * 0.0115 + Math.sin(a) * 0.014, 0.0096, -0.0145 * Math.cos(a)]], 0.0008);
    leg([[s * 0.0115, 0.0115, 0], [s * 0.0112, 0.0109, 0.0060], [s * 0.011, 0.0096, 0.0110]], 0.0008);
  }
  for (const s of [1, -1]) for (let k = 0; k < 5; k++) { const a = 0.015 + k * 0.035; parts.push(dress(feather([s * 0.0010 * k, 0.0515 - k * 0.0004, 0.040], [Math.sin(a) * s, -0.06, Math.cos(a)], 0.054 + k * 0.0008, 0.0085, 0.001, 0.2), (_p, _n, u) => mixc([0.034, 0.025, 0.019], [0.11, 0.075, 0.045], Math.abs(u * 2 - 1) ** 4), 0.75, () => [0, 0, 1, GROUP.body])); }
  return merge(parts);
}
