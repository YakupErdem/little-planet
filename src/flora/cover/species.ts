/** The meadow herbs. Every function builds one plant (or tuft) in metres, root at the origin, for a given variant and LOD. */
import { Rng } from '../../core/rng.ts';
import { PlantBuilder, add, along, azel, crs, dt, faceUp, h1, lerp, mixc, mul, nrm, rot, sat, sc, sst, stemPath, type LeafOpts, type Mat, type RGB, type V3 } from './plantBuilder.ts';

const TAU = Math.PI * 2, GOLD = 2.399963;
const UP: V3 = [0, 1, 0];
/** Ovate-to-obovate half width: peak position `k`, blunt end factor. */
const oval = (v: number, k: number, blunt = 1.05, base = 0.9) => v < k ? Math.pow(Math.sin((Math.PI / 2) * (v / k)), base) : Math.sqrt(Math.max(0, 1 - Math.pow((v - k) / ((1 - k) * blunt), 2)));
const STEM: Mat = { trans: 0.35, gloss: 0.45 }, LEAF: Mat = { trans: 0.6, gloss: 0.38, pin: 9 };

/** Leaf whose margin is cut into lobes or teeth. `back` > 0 points the lobe tips toward the base (dandelion). */
function lobed(b: PlantBuilder, o: { base: V3; dir: V3; nor?: V3; len: number; w: number; lobes: number; sinus: number; back: number; curl?: number; fold?: number; seed: number; petiole?: number; end?: number; taper?: number; color: LeafOpts['color']; mat?: Mat; nu?: number; cup?: number; twist?: number; round?: boolean; uneven?: number }) {
  const rows: number[] = [0], W: number[] = [0.1], S: number[] = [0], K: number[] = [-1], pet = o.petiole ?? 0.12, end = o.end ?? 0.24, un = o.uneven ?? 0.45;
  const row = (v: number, w: number, s: number, k: number) => { rows.push(v); W.push(w); S.push(s); K.push(k); };
  row(pet, 0.12, 0, -1);
  const span = 1 - pet - end, L = o.lobes;
  for (let i = 0; i < L; i++) {
    const st = span / L, v0 = pet + st * (i + (h1(o.seed + i * 4.1) - 0.5) * 0.35 * (i ? 1 : 0)), env = Math.pow((i + 1) / L, o.taper ?? 0.75) * lerp(0.82, 1.12, h1(o.seed + i * 1.7)), sn = o.sinus * lerp(0.75, 1.3, h1(o.seed + i * 2.9));
    if (o.round) { row(v0 + st * 0.3, env * 0.85, 0, i); row(v0 + st * 0.62, env, o.back * 0.5, i); row(v0 + st * 0.97, env * sn, 0, -1); }
    else if (b.lod) { row(v0 + st * 0.5, env, o.back, i); row(v0 + st * 0.97, env * sn, 0, -1); }
    else { row(v0 + st * 0.3, env * lerp(sn, 1, 0.62), o.back * 0.62, i); row(v0 + st * 0.52, env, o.back, i); row(v0 + st * 0.74, env * lerp(sn, 1, 0.42), o.back * 0.25, i); row(v0 + st * 0.97, env * sn, 0, -1); }
  }
  const v1 = 1 - end;
  row(v1 + end * 0.22, 0.98, o.back * 0.7, L); row(v1 + end * 0.55, 0.74, 0, -1); if (!b.lod) row(v1 + end * 0.82, 0.4, 0, -1); row(1, 0.03, 0, -1);
  const ix = new Map(rows.map((v, i) => [v, i])), side = (i: number, u: number) => (K[i]! < 0 || u === 0 ? 1 : 1 - un * h1(o.seed * 3.3 + K[i]! * 5.7 + (u > 0 ? 17 : 0)));
  return b.leaf({ base: o.base, dir: o.dir, nor: o.nor, len: o.len, rows, nu: b.lod ? 1 : o.nu ?? 4, half: (v, u) => { const i = ix.get(v)!; return W[i]! * o.w * side(i, u); }, shift: (u, v) => { const i = ix.get(v)!; return -S[i]! * o.w * side(i, u) * Math.pow(Math.abs(u), 1.4); }, curl: o.curl, fold: o.fold, cup: o.cup, twist: o.twist, bump: (u, v) => o.w * 0.09 * Math.sin(v * 21 + o.seed + u * 2.5) * Math.abs(u), color: o.color, mat: o.mat ?? LEAF });
}
/** Simple blade with a finely toothed margin. */
function crenate(b: PlantBuilder, o: { base: V3; dir: V3; len: number; w: number; peak: number; teeth: number; depth?: number; curl?: number; fold?: number; cup?: number; twist?: number; nor?: V3; blunt?: number; color: LeafOpts['color']; mat?: Mat; bump?: LeafOpts['bump']; nu?: number }) {
  const n = b.q(o.teeth * 2, 3), d = o.depth ?? 0.1;
  return b.leaf({ ...o, nu: b.lod ? 1 : o.nu ?? 4, nv: n, half: (v) => o.w * Math.max(0.03, oval(Math.max(v, 0.02), o.peak, o.blunt ?? 1.01, 0.75)) * (b.lod ? 1 : Math.round(v * n) & 1 ? 1 : 1 - d), mat: o.mat ?? LEAF });
}
/** Grass leaf: long, V-folded, drooping strap. */
function strap(b: PlantBuilder, base: V3, dir: V3, len: number, w: number, curl: number, col: [RGB, RGB], seed: number) {
  b.leaf({ base, dir, len, nu: b.q(2, 1), nv: b.q(8, 4), half: (v) => w * (v < 0.12 ? lerp(0.6, 1, v / 0.12) : Math.pow(1 - Math.pow((v - 0.12) / 0.88, 2.2), 0.8) + 0.02), curl, curlPow: 1.5, fold: 0.45, twist: (h1(seed) - 0.5) * 2.2, color: (_u, v) => mixc(col[0], col[1], sst(0.45, 1, v)), mat: { trans: 0.8, gloss: 0.5, par: 5 } });
}

// ---- white clover ------------------------------------------------------------------------------
function cloverHead(b: PlantBuilder, c: V3, r: number, seed: number, age: number) {
  const N = b.q(64, 13);
  b.blob(c, UP, r * 1.2, r * 0.55, b.q(6, 5), b.q(4, 3), [0.3, 0.34, 0.16], { trans: 0.3 });
  for (let i = 0; i < N; i++) {
    const y = 1 - (1.72 * (i + 0.5)) / N, a = i * GOLD, s = Math.sqrt(1 - y * y), low = sst(-0.05, -0.7, y - (age - 0.5) * 0.8);
    let d: V3 = nrm([Math.cos(a) * s, y + 0.35 * (1 - low) - 0.9 * low, Math.sin(a) * s]);
    d = nrm(add(d, [h1(seed + i) - 0.5, h1(seed + i * 2.1) - 0.5, h1(seed + i * 3.3) - 0.5], 0.28));
    const from = add(c, [Math.cos(a) * s, y * 0.85, Math.sin(a) * s], r * 0.42), l = r * lerp(0.86, 0.72, low) * lerp(0.9, 1.12, h1(i + seed));
    const tip: RGB = mixc([0.74, 0.72, 0.64], [0.33, 0.19, 0.1], low), foot: RGB = mixc([0.5, 0.52, 0.32], [0.24, 0.16, 0.08], low);
    // keel and standard: a folded petal, plus a narrower upper one near the camera
    b.leaf({ base: from, dir: d, len: l, nu: b.q(2, 1), rows: b.q([0, 0.35, 0.8, 1], [0, 0.55, 1]), half: (v) => l * b.q(0.27, 0.36) * (v < 0.6 ? lerp(0.4, 1, v / 0.6) : lerp(1, 0.45, (v - 0.6) / 0.4)), fold: 0.8, curl: -0.95 * (1 - low), color: (_u, v) => mixc(foot, tip, sst(0.1, 0.6, v)), mat: { trans: 0.55, gloss: 0.3 } });
    if (!b.lod && low < 0.5) b.leaf({ base: from, dir: nrm(add(d, UP, 0.35)), len: l * 1.02, nu: 1, rows: [0, 0.5, 1], half: (v) => l * 0.19 * (v < 0.5 ? 0.6 + v : 1.1 - (v - 0.5) * 1.4), curl: -0.7, color: (_u, v) => mixc(foot, tip, sst(0, 0.5, v)), mat: { trans: 0.5, gloss: 0.3 } });
  }
}
export function clover(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(1100 + v * 31), n = [19, 17, 22, 17][v]!, spread = [0.05, 0.045, 0.07, 0.055][v]!;
  for (let i = 0; i < n; i++) {
    const a = r.range(0, TAU), q = Math.sqrt(r.next()) * spread, h = r.range(0.028, 0.075) * (1 - q * 3), az = a + r.range(-0.9, 0.9), lean = r.range(0.1, 0.5), size = r.range(0.0125, 0.021), tilt = r.range(0, 0.45), ta = r.range(0, TAU), roll = r.range(0, TAU), sh = r.range(0.8, 1.2), chev = r.next();
    if (lod && i & 1) continue;
    b.root = [Math.cos(a) * q, Math.sin(a) * q];
    const pts = stemPath([b.root[0], -0.006, b.root[1]], azel(az, Math.PI / 2 - lean * 0.4), h + 0.006, b.q(4, 1), lean, az);
    b.tube(pts, (t) => lerp(0.00065, 0.0005, t), b.q(3, 0), (_u, t) => mixc([0.12, 0.13, 0.05], [0.09, 0.17, 0.045], t), STEM);
    const c = pts[pts.length - 1]!, n0 = nrm(add(UP, azel(ta, 0), tilt)), k = lod ? 1.3 : 1;
    for (let j = 0; j < 3; j++) {
      const d0 = rot(faceDir(n0), n0, roll + j * 2.094 + (h1(i * 7 + j) - 0.5) * 0.25), s = size * k * lerp(0.92, 1.06, h1(i * 3 + j)), dir = nrm(add(d0, n0, 0.16)), up = (h1(i + j * 5) - 0.5) * 0.3;
      const g: RGB = sc([0.034, 0.088, 0.013], sh);
      b.leaf({
        base: add(c, d0, 0.0006), dir, nor: nrm(add(n0, d0, -0.16)), len: s, nu: b.q(4, 1), rows: b.q([0, 0.16, 0.4, 0.66, 0.87, 1], [0, 0.45, 0.85, 1]),
        half: (t) => s * 0.45 * oval(t, 0.62, 1.05, 0.85), fold: 0.2 + up, curl: 0.25 + up, shift: (u, t) => (t === 1 ? -0.07 * s * (1 - Math.abs(u)) : 0),
        color: (u, t) => mixc(g, [0.05, 0.11, 0.018], sat(t * 0.5 + Math.abs(u) * 0.3)), mat: { trans: 0.6, gloss: 0.3, pin: 10, chevron: chev > 0.12 },
      });
    }
  }
  const heads = [0, 2, 0, 3][v]!;
  for (let i = 0; i < heads; i++) {
    const a = r.range(0, TAU), q = r.range(0.01, 0.04), h = r.range(0.085, 0.15), az = r.range(0, TAU), rad = r.range(0.0095, 0.0125), age = r.range(0.1, 0.9);
    b.root = [Math.cos(a) * q, Math.sin(a) * q];
    const pts = stemPath([b.root[0], -0.005, b.root[1]], azel(az, 1.45), h, b.q(6, 3), r.range(0.05, 0.35), az, 0.08, v + i);
    b.tube(pts, () => 0.0009, b.q(5, 0), (_u, t) => mixc([0.13, 0.12, 0.05], [0.1, 0.19, 0.05], t), STEM);
    cloverHead(b, add(pts[pts.length - 1]!, UP, rad * 0.55), rad, v * 40 + i * 9, age);
  }
  return b.build(0.13, 0.05, 0.3);
}
const faceDir = (n: V3): V3 => nrm(crs(n, Math.abs(n[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0]));

// ---- dandelion ---------------------------------------------------------------------------------
function dandelionLeaves(b: PlantBuilder, r: Rng, n: number, L0: number, L1: number) {
  b.root = [0, 0];
  for (let i = 0; i < n; i++) {
    const a = i * GOLD + r.range(-0.25, 0.25), len = r.range(L0, L1), rise = r.range(0.15, 0.95), sh = r.range(0.8, 1.2), old = r.next(), w = len * r.range(0.13, 0.18), tw = r.range(-0.5, 0.5), lob = r.int(4, 6), curl = r.range(0.5, 1.15) + rise * 0.5, sin = r.range(0.22, 0.42);
    if (b.lod && i % 3 === 2) continue;
    const g: RGB = sc([0.036, 0.082, 0.013], sh), tip: RGB = old < 0.2 ? [0.17, 0.11, 0.045] : sc(g, 1.15);
    lobed(b, { base: [Math.cos(a) * 0.004, 0.001, Math.sin(a) * 0.004], dir: azel(a, rise), len, w, lobes: b.q(lob, Math.max(3, lob - 2)), sinus: sin, back: 0.55, curl, fold: r.range(0.05, 0.4), twist: tw, seed: i * 11 + n, taper: 0.9, color: (_u, v) => mixc(mixc([0.17, 0.11, 0.075], g, sst(0, 0.25, v)), tip, sst(0.75, 1, v)), mat: { trans: 0.55, gloss: 0.4, pin: 7 } });
  }
}
function scape(b: PlantBuilder, r: Rng, h: number, bend: number) {
  const az = r.range(0, TAU), a = r.range(0, TAU);
  b.root = [Math.cos(a) * 0.006, Math.sin(a) * 0.006];
  const pts = stemPath([b.root[0], 0, b.root[1]], azel(az, 1.3), h, b.q(8, 3), bend, az, 0.05, h * 100);
  b.tube(pts, (t) => lerp(0.0019, 0.0015, t), b.q(6, 0), (_u, t) => mixc([0.24, 0.12, 0.09], [0.17, 0.24, 0.085], sst(0, 0.5, t)), { trans: 0.6, gloss: 0.5 });
  const e = along(pts, 1); return { c: e.p, d: e.d };
}
function bracts(b: PlantBuilder, c: V3, d: V3, reflex: boolean, open: number) {
  const s = faceDir(d);
  b.blob(add(c, d, 0.004), d, 0.013, 0.0052 + open * 0.0015, b.q(8, 4), b.q(4, 3), (_u, v) => mixc([0.06, 0.12, 0.03], [0.1, 0.17, 0.05], v), { trans: 0.3, gloss: 0.45, par: 4 });
  if (b.lod) return;
  for (let i = 0; i < 12; i++) {
    const o = rot(s, d, (i / 12) * TAU + h1(i) * 0.2);
    b.leaf({ base: add(add(c, d, 0.0012), o, 0.0035), dir: nrm(add(o, d, reflex ? 0.1 : 1.6)), nor: reflex ? d : o, len: 0.011, nu: 2, nv: 3, half: (v) => 0.0013 * (1 - v * 0.75), curl: reflex ? 1.9 + h1(i * 3) : -0.3, color: [0.075, 0.13, 0.04], mat: { trans: 0.5, gloss: 0.4 } });
  }
}
function dandelionHead(b: PlantBuilder, c: V3, d: V3, R: number, seed: number) {
  bracts(b, c, d, true, 1);
  const s = faceDir(d), top = add(c, d, 0.0095), rings = b.q([[34, 1, -0.04], [32, 0.95, 0.1], [30, 0.86, 0.25], [27, 0.73, 0.42], [22, 0.57, 0.62], [16, 0.42, 0.85], [9, 0.32, 1.15]], [[14, 1, 0], [11, 0.75, 0.35], [6, 0.45, 0.9]]) as [number, number, number][];
  b.blob(add(c, d, 0.0085), d, 0.006, R * 0.38, b.q(10, 6), 3, [0.5, 0.3, 0.012], { trans: 0.2 });
  for (let k = 0; k < rings.length; k++) {
    const [n, l, e] = rings[k]!;
    for (let i = 0; i < n; i++) {
      const h = h1(seed + k * 40 + i), o = rot(s, d, ((i + h * 0.7 + k * 0.37) / n) * TAU), el = e + (h1(seed + i * 5 + k) - 0.5) * 0.22, dir = nrm(add(mul(o, Math.cos(el)), d, Math.sin(el))), len = R * l * lerp(0.88, 1.08, h), w = b.q(0.00125, 0.0025);
      const col: RGB = mixc([0.54, 0.35, 0.001], [0.47, 0.235, 0.001], k / rings.length + h * 0.2);
      b.leaf({ base: add(top, o, R * 0.12 * (1 - k / rings.length)), dir, nor: nrm(add(mul(d, Math.cos(el)), o, -Math.sin(el))), len, nu: b.q(2, 1), rows: b.q([0, 0.5, 0.94, 1], [0, 0.6, 1]), half: (v) => w * (v < 0.5 ? 0.55 + v * 0.9 : 1), curl: k < 3 ? 0.15 + h * 0.35 : -0.5, fold: 0.3, shift: (u, v) => (v === 1 ? (Math.abs(u) - 0.5) * 0.0005 : 0), color: (_u, v) => mixc(sc(col, 0.72), col, sst(0, 0.5, v)), mat: { trans: 0.28, gloss: 0.2, par: 2 } });
    }
  }
  if (!b.lod) for (let i = 0; i < 34; i++) { // forked styles
    const h = h1(seed + i * 9), o = rot(s, d, i * GOLD), q = Math.sqrt(i / 34) * R * 0.4, p = add(add(top, o, q), d, 0.0045 + h * 0.002), e = add(add(p, d, 0.004), o, 0.0004);
    b.hair([p, e, add(add(e, rot(o, d, 1.5), 0.0011), d, 0.0002)], () => 0.0002, [0.5, 0.27, 0.002], { trans: 0.3 });
  }
}
function dandelionClock(b: PlantBuilder, c: V3, d: V3, seed: number) {
  const N = b.q(120, 34), H = b.q(13, 7), s = faceDir(d), ctr = add(c, d, 0.004);
  b.blob(add(c, d, 0.002), d, 0.006, 0.0042, b.q(8, 4), b.q(4, 3), [0.32, 0.33, 0.17], { trans: 0.3 });
  if (!b.lod) for (let i = 0; i < 12; i++) { const o = rot(s, d, (i / 12) * TAU); b.leaf({ base: add(c, o, 0.003), dir: nrm(add(o, d, -0.6)), nor: d, len: 0.012, nu: 1, nv: 3, half: (v) => 0.0013 * (1 - v * 0.8), curl: 0.9, color: [0.2, 0.2, 0.09], mat: { trans: 0.5 } }); }
  for (let i = 0; i < N; i++) {
    const y = 1 - (1.86 * (i + 0.5)) / N, a = i * GOLD, q = Math.sqrt(1 - y * y), f = rot(s, d, a);
    if (h1(seed + i * 2.7) < 0.05 + (seed % 3) * 0.05) continue; // a few have flown
    let o: V3 = nrm(add(mul(f, q), d, y)); o = nrm(add(o, [h1(i) - 0.5, h1(i + 50) - 0.5, h1(i + 90) - 0.5], 0.06));
    const p0 = add(ctr, o, 0.0035), p1 = add(ctr, o, 0.0068), p2 = add(ctr, o, 0.0145), sd = faceDir(o);
    if (!b.lod) b.hair([p0, add(p0, o, 0.0018), p1], (t) => (t < 0.4 ? 0.00048 : 0.0003), [0.19, 0.12, 0.06], {});
    b.hair([p1, p2], () => 0.00006, [0.62, 0.6, 0.52], { trans: 0.6 });
    for (let j = 0; j < H; j++) {
      const w = rot(sd, o, (j / H) * TAU + h1(i * 3 + j)), e = add(add(p2, w, 0.0058), o, 0.0028 + h1(i + j * 7) * 0.0012);
      b.hair([p2, e], (t) => lerp(b.q(0.00005, 0.00012), 0.00002, t), [0.6, 0.585, 0.54], { trans: 0.8, gloss: 0.2 }, true);
    }
  }
}
function dandelionBud(b: PlantBuilder, c: V3, d: V3) {
  bracts(b, c, d, false, 0);
  const s = faceDir(d);
  for (let i = 0; i < b.q(16, 6); i++) { const o = rot(s, d, i * GOLD); b.leaf({ base: add(add(c, d, 0.0085), o, 0.002 * h1(i)), dir: nrm(add(d, o, 0.12)), nor: o, len: 0.0065, nu: 1, nv: 2, half: () => b.q(0.0008, 0.0014), color: [0.6, 0.32, 0.005], mat: { trans: 0.3 } }); }
}
export function dandelion(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(2200 + v * 17);
  dandelionLeaves(b, r, [14, 11, 13, 15, 10][v]!, [0.08, 0.07, 0.09, 0.1, 0.06][v]!, [0.15, 0.13, 0.17, 0.2, 0.11][v]!);
  const plan = [['f', 'f'], ['f', 'b', 'b'], ['c', 'b'], [], ['f', 'c', 'f']][v]!;
  plan.forEach((k, i) => {
    const h = k === 'b' ? r.range(0.05, 0.1) : k === 'c' ? r.range(0.17, 0.25) : r.range(0.08, 0.16), s = scape(b, r, h, r.range(0.1, 0.5));
    if (k === 'f') dandelionHead(b, s.c, nrm(add(s.d, UP, 0.7)), r.range(0.0145, 0.0188), v * 30 + i * 7); else if (k === 'c') dandelionClock(b, s.c, s.d, v + i); else dandelionBud(b, s.c, s.d);
  });
  return b.build(0.2, 0.05, 0.35);
}

// ---- oxeye daisy -------------------------------------------------------------------------------
function daisyHead(b: PlantBuilder, c: V3, d: V3, R: number, seed: number, age: number) {
  const s = faceDir(d), dr = R * 0.36, n = b.q(19 + Math.floor(h1(seed) * 5), 12);
  b.blob(add(c, d, -0.0006), d, 0.0065, dr * 1.06, b.q(12, 5), b.q(3, 2), [0.075, 0.12, 0.04], { trans: 0.2 });
  if (!b.lod) for (let i = 0; i < 18; i++) { const o = rot(s, d, (i / 18) * TAU); b.leaf({ base: add(add(c, d, -0.003), o, dr * 0.35), dir: nrm(add(o, d, 0.25)), nor: mul(d, -1), len: dr * 0.75, nu: 1, nv: 2, half: (v) => 0.0013 * (1 - v * 0.6), curl: -0.7, color: (_u, v) => mixc([0.07, 0.12, 0.035], [0.1, 0.06, 0.03], v), mat: { trans: 0.2 } }); }
  for (let i = 0; i < n; i++) {
    const h = h1(seed + i * 3.7), o = rot(s, d, ((i + (h - 0.5) * 0.5) / n) * TAU), len = (R - dr * 0.75) * lerp(0.9, 1.07, h1(seed + i)), w = (R * lerp(0.125, 0.16, h)) * b.q(1, 1.75), el = lerp(0.24, -0.2, age * age) + (h1(seed + i * 9) - 0.5) * 0.22;
    if (h1(seed + i * 5.1) < age * 0.08) continue;
    b.leaf({
      base: add(add(c, o, dr * 0.75), d, 0.0012 + (i & 1) * 0.0005), dir: nrm(add(mul(o, Math.cos(el)), d, Math.sin(el))), nor: nrm(add(mul(d, Math.cos(el)), o, -Math.sin(el))), len, nu: b.q(4, 1), rows: b.q([0, 0.25, 0.6, 0.88, 1], [0, 0.6, 1]),
      half: (v) => w * (v < 0.6 ? lerp(0.55, 1, v / 0.6) : v < 0.95 ? lerp(1, 0.86, (v - 0.6) / 0.35) : 0.5), curl: 0.2 + age * 0.6 + h * 0.3, cup: -0.25, twist: (h - 0.5) * 0.5, bump: (u, v) => Math.cos(u * 7.5) * 0.00022 * sst(0, 0.3, v), shift: (u, v) => (v === 1 ? -Math.abs(Math.cos(u * 4.5)) * 0.0004 : 0),
      color: (_u, v) => mixc([0.6, 0.62, 0.42], [0.77, 0.77, 0.73], sst(0, 0.18, v)), mat: { trans: 0.5, gloss: 0.3, par: 4 },
    });
  }
  const N = b.q(110, 0);
  b.blob(add(c, d, 0.0012), d, 0.0085, dr, b.q(14, 7), b.q(6, 3), (_u, v) => mixc([0.5, 0.22, 0.003], [0.3, 0.19, 0.006], sst(0.75, 1, v)), { trans: 0.1 });
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) / N, q = Math.sqrt(t), o = rot(s, d, i * GOLD), dome = 0.0051 * Math.sqrt(1 - t * 0.92) - 0.0011 * Math.exp(-t * 12), dir = nrm(add(d, o, q * 0.9)), open = sst(0.25, 0.55, t);
    b.blob(add(add(c, o, q * dr * 0.98), d, 0.0012 + dome - 0.0004), dir, 0.0018 + open * 0.0006, 0.00045 + open * 0.0002, 4, 2, mixc([0.4, 0.25, 0.006], [0.68, 0.33, 0.003], open), { trans: 0.2, gloss: 0.3 }, 0.2);
  }
}
export function daisy(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(3300 + v * 23), g: RGB = [0.034, 0.074, 0.015];
  for (let i = 0; i < 9; i++) { const a = i * GOLD, l = r.range(0.035, 0.07), e = r.range(0.2, 0.8), k = r.range(0.8, 1.2); if (lod2(b, i)) continue; b.root = [0, 0]; lobed(b, { base: [0, 0, 0], dir: azel(a, e), len: l, nu: 2, w: l * 0.19, lobes: 3, sinus: 0.75, back: -0.3, curl: 0.8, seed: i + v, petiole: 0.45, end: 0.2, round: true, color: sc(g, k) }); }
  const heads = [2, 3, 1, 4][v]!;
  for (let i = 0; i < heads; i++) {
    const a = r.range(0, TAU), q = r.range(0.004, 0.028), h = r.range(0.2, 0.4), az = r.range(0, TAU), bend = r.range(0.08, 0.4), R = r.range(0.0145, 0.0205), age = r.next(), face = r.range(0.1, 0.8), bud = i === 3;
    b.root = [Math.cos(a) * q, Math.sin(a) * q];
    const pts = stemPath([b.root[0], -0.004, b.root[1]], azel(az, 1.4), bud ? h * 0.7 : h, b.q(9, 4), bend, az, 0.06, v * 9 + i);
    b.tube(pts, (t) => lerp(0.0012, 0.0009, t), b.q(5, 0), (u, t) => sc(mixc([0.075, 0.07, 0.025], [0.055, 0.1, 0.025], t), 0.85 + 0.25 * Math.cos(u * 9)), STEM);
    for (let k = 0; k < 5; k += b.q(1, 2)) { const s = along(pts, 0.1 + k * 0.15), aa = k * GOLD + i, l = lerp(0.036, 0.013, k / 5) * lerp(0.8, 1.2, h1(k + i * 7)); lobed(b, { base: s.p, dir: nrm(add(azel(aa, 0.5), s.d, 0.6)), len: l, nu: 2, w: l * 0.16, lobes: b.q(4, 2), sinus: 0.45, back: -0.5, curl: 0.5, seed: k + i, petiole: 0.05, taper: 0.4, color: g }); }
    const e = along(pts, 1), d = nrm(add(e.d, azel(az + r.range(-1, 1), 0.3), face));
    if (bud) { b.blob(add(e.p, e.d, 0.003), e.d, 0.009, 0.005, b.q(9, 5), b.q(5, 3), (_u, t) => mixc([0.07, 0.12, 0.035], [0.6, 0.6, 0.45], sst(0.72, 0.9, t)), { trans: 0.2, par: 5 }); } else daisyHead(b, e.p, d, R, v * 50 + i * 11, age);
  }
  return b.build(0.34, 0.07, 0.3);
}

// ---- meadow buttercup ---------------------------------------------------------------------------
function buttercupFlower(b: PlantBuilder, c: V3, d: V3, R: number, seed: number) {
  const s = faceDir(d), open = lerp(0.12, 0.6, h1(seed));
  for (let i = 0; i < 5; i++) {
    const o = rot(s, d, (i / 5) * TAU + (h1(seed + i) - 0.5) * 0.12), dir = nrm(add(mul(o, Math.cos(open)), d, Math.sin(open))), nor = nrm(add(mul(d, Math.cos(open)), o, -Math.sin(open)));
    b.leaf({ base: add(c, o, 0.0012), dir, nor, len: R, nu: b.q(6, 2), nv: b.q(6, 2), half: (v) => R * 0.52 * oval(v, 0.68, 1.03, 0.9), curl: -0.55, cup: 0.32, color: (_u, v) => mixc([0.42, 0.26, 0.001], [0.56, 0.4, 0.001], sst(0.1, 0.45, v)), mat: { trans: 0.25, gloss: 1, par: 3 } });
    if (!b.lod) { const k = rot(o, d, 0.63); b.leaf({ base: add(c, d, -0.0006), dir: nrm(add(k, d, 0.25)), nor: d, len: R * 0.5, nu: 2, nv: 3, half: (v) => 0.0016 * (1 - v * 0.8) , curl: -0.3, color: [0.24, 0.27, 0.07], mat: { trans: 0.5 } }); }
  }
  b.blob(add(c, d, 0.0024), d, 0.0045, b.q(0.0021, 0.003), b.q(7, 4), b.q(3, 2), b.q([0.2, 0.26, 0.04] as RGB, [0.5, 0.33, 0.01] as RGB), { trans: 0.2 });
  for (let i = 0; i < b.q(34, 0); i++) { const t = (i + 0.5) / 34, o = rot(s, d, i * GOLD), p = add(add(c, o, 0.0014), d, 0.0012), e = add(add(p, o, 0.0012 + t * 0.0028), d, 0.0046 - t * 0.0016); if (!b.lod) b.hair([p, e], () => 0.00012, [0.6, 0.48, 0.05], {}); b.blob(e, nrm(add(d, o, 0.4)), 0.0016, b.q(0.00045, 0.0009), 4, 2, [0.72, 0.46, 0.02], { trans: 0.2 }); }
}
function palmate(b: PlantBuilder, base: V3, dir: V3, len: number, col: RGB, seed: number) {
  const n = faceUp(dir);
  if (b.lod) { for (const k of [-1, 0, 1]) b.leaf({ base, dir: rot(dir, n, -k * 0.85), nor: n, len: len * (k ? 0.88 : 1), nu: 1, rows: [0, 0.45, 0.8, 1], half: (v) => len * (v < 0.1 ? 0.04 : v < 0.6 ? 0.2 : v < 0.9 ? 0.26 : 0.06), curl: 0.4, color: col, mat: LEAF }); return; }
  for (let k = -2; k <= 2; k++) { const a = Math.abs(k), l = len * (1 - a * 0.14) * lerp(0.9, 1.1, h1(seed + k)); lobed(b, { base, dir: rot(dir, n, -k * 0.58), nor: n, len: l, w: l * 0.24, lobes: 2, sinus: 0.55, back: -0.7, curl: 0.4, seed: seed + k * 3, petiole: 0.18, end: 0.34, taper: 0.5, nu: b.q(4, 2), color: col, mat: { trans: 0.7, gloss: 0.4, pin: 5 } }); }
}
export function buttercup(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(4400 + v * 29), g: RGB = [0.036, 0.083, 0.014];
  for (let i = 0; i < [5, 4, 6][v]!; i++) {
    const az = i * GOLD + r.range(-0.3, 0.3), h = r.range(0.05, 0.11); b.root = [0, 0];
    const p = stemPath([0, 0, 0], azel(az, 1.1), h, b.q(4, 2), 0.7, az); b.tube(p, () => 0.0008, b.q(4, 0), [0.1, 0.14, 0.045], STEM);
    const e = along(p, 1); palmate(b, e.p, nrm(add(azel(az, 0.05), e.d, 0.25)), r.range(0.022, 0.034), sc(g, r.range(0.8, 1.2)), i + v * 9);
  }
  for (let i = 0; i < [2, 1, 2][v]!; i++) {
    const az = r.range(0, TAU), h = r.range(0.17, 0.3); b.root = [r.range(-0.01, 0.01), r.range(-0.01, 0.01)];
    const p = stemPath([b.root[0], 0, b.root[1]], azel(az, 1.35), h, b.q(8, 4), r.range(0.1, 0.35), az, 0.1, i + v); b.tube(p, (t) => lerp(0.0013, 0.0008, t), b.q(5, 0), [0.09, 0.15, 0.045], STEM);
    const br = r.int(2, 3);
    for (let k = 0; k < br; k++) {
      const at = k === 0 ? 1 : 0.45 + k * 0.14, s = along(p, at), a2 = r.range(0, TAU), l = r.range(0.04, 0.085), R = r.range(0.0105, 0.0135), bud = k === 2;
      const q = k === 0 ? p : stemPath(s.p, nrm(add(s.d, azel(a2, 0), 0.75)), l, b.q(4, 2), -0.35, a2); if (k) b.tube(q, () => 0.0007, b.q(4, 0), [0.09, 0.15, 0.045], STEM);
      if (k) palmate(b, s.p, nrm(add(azel(a2, 0.4), s.d, 0.3)), 0.017, g, k + i * 3);
      const e = along(q, 1); if (bud) b.blob(add(e.p, e.d, 0.0025), e.d, 0.007, 0.0034, b.q(7, 4), 3, (_u, t) => mixc([0.2, 0.25, 0.06], [0.66, 0.48, 0.02], sst(0.6, 0.9, t)), { trans: 0.3 }); else buttercupFlower(b, e.p, nrm(add(e.d, UP, 0.5)), R, i * 7 + k * 3 + v);
    }
  }
  return b.build(0.28, 0.06, 0.32);
}

// ---- germander speedwell -------------------------------------------------------------------------
export function speedwell(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(5500 + v * 37), stems = [4, 3, 5][v]!;
  for (let i = 0; i < stems; i++) {
    const a = r.range(0, TAU), q = r.range(0.005, 0.045), h = r.range(0.09, 0.17), az = a + r.range(-0.6, 0.6);
    b.root = [Math.cos(a) * q, Math.sin(a) * q];
    const p = stemPath([b.root[0], -0.003, b.root[1]], azel(az, 0.95), h, b.q(7, 3), -0.45, az, 0.1, i); b.tube(p, () => 0.0007, b.q(4, 0), [0.13, 0.13, 0.05], STEM);
    const L = b.q(6, 3);
    for (let k = 0; k < L; k++) for (const sd of [0, Math.PI]) {
      const s = along(p, 0.12 + (k / L) * 0.62), aa = az + (k & 1 ? 1.57 : 0) + sd, l = lerp(0.021, 0.013, k / L) * lerp(0.85, 1.15, h1(k + i * 5 + sd));
      crenate(b, { base: s.p, dir: azel(aa, 0.3), len: l, w: l * 0.37, peak: 0.36, teeth: 5, nu: 2, depth: 0.13, curl: 0.55, fold: 0.18, color: sc([0.034, 0.08, 0.014], 0.85 + h1(k * 3 + i) * 0.35), mat: { trans: 0.6, gloss: 0.25, pin: 6 } });
    }
    const n = r.int(6, 10);
    for (let k = 0; k < n; k++) {
      const t = 0.7 + 0.3 * Math.pow(k / (n - 1), 0.9), s = along(p, t), aa = k * GOLD + i, l = lerp(0.013, 0.004, k / n), bud = k > n * 0.68, d = nrm(add(azel(aa, 0.5), UP, 0.35)), c = add(s.p, nrm(add(d, UP, 0.3)), l);
      b.hair([s.p, c], () => 0.0003, [0.1, 0.13, 0.05], STEM);
      if (b.lod && (bud || k & 1)) continue;
      if (bud) { b.blob(c, d, 0.004, 0.0013, 5, 3, (_u, w) => mixc([0.08, 0.13, 0.04], [0.14, 0.19, 0.5], sst(0.5, 0.8, w)), { trans: 0.3 }); continue; }
      const fs = faceDir(d), R = lerp(0.0062, 0.0052, h1(k + i));
      for (let j = 0; j < 4; j++) {
        if (b.lod) { const o = rot(fs, d, j * 1.571); glume(b, c, nrm(add(o, d, 0.3)), d, R * 1.1, R * 0.55, [0.08, 0.12, 0.47], 0.35); continue; }
        const o = rot(fs, d, j * 1.571), wd = j === 0 ? 0.68 : j === 2 ? 0.44 : 0.56, len = R * (j === 2 ? 0.86 : 1);
        b.leaf({ base: add(c, o, 0.0003), dir: nrm(add(o, d, 0.4)), nor: nrm(add(d, o, -0.4)), len, nu: b.q(4, 2), rows: b.q([0, 0.25, 0.65, 1], [0, 0.55, 1]), half: (w) => R * wd * oval(w, 0.6, 1.08, 0.7), curl: 0.45, cup: 0.1, color: (_u, w) => mixc([0.72, 0.74, 0.76], mixc([0.045, 0.075, 0.42], [0.07, 0.12, 0.5], h1(k)), sst(0.05, 0.32, w)), mat: { trans: 0.35, gloss: 0.25, par: 5 } });
      }
      if (!b.lod) { for (const g of [-1, 1]) { const e = add(add(c, d, 0.0035), rot(fs, d, 1.57 * g), 0.0026); b.hair([c, e], () => 0.00016, [0.6, 0.62, 0.72], {}); b.blob(e, d, 0.0011, 0.0004, 4, 2, [0.5, 0.5, 0.55], {}); } for (let j = 0; j < 4; j++) b.leaf({ base: add(c, d, -0.0008), dir: nrm(add(rot(fs, d, j * 1.571 + 0.78), d, 0.2)), nor: d, len: 0.0035, nu: 1, nv: 2, half: (w) => 0.0008 * (1 - w * 0.7), color: [0.08, 0.13, 0.04], mat: { trans: 0.4 } }); }
    }
  }
  return b.build(0.16, 0.05, 0.32);
}

// ---- harebell -------------------------------------------------------------------------------------
function bell(b: PlantBuilder, c: V3, d: V3, L: number, R: number, seed: number) {
  const s = faceDir(d), t = crs(d, s), nu = b.q(20, 6), nv = b.q(7, 2), dk = lerp(0.85, 1.15, h1(seed));
  b.grid(nu, nv, (u, v) => {
    const a = -u * Math.PI, lobe = 0.5 + 0.5 * Math.cos(a * 5), k = sst(0.6, 1, v), y = L * (v * 0.78 + k * 0.24 * lobe), rr = R * (0.62 * Math.pow(Math.sin(Math.min(1, v * 1.7) * Math.PI / 2), 0.6) + 0.3 * v * v * v + k * lobe * 0.22 - k * (1 - lobe) * 0.02);
    return add(add(add(c, d, y), s, Math.cos(a) * rr), t, Math.sin(a) * rr);
  }, (u, v) => sc(mixc([0.1, 0.085, 0.36], [0.15, 0.125, 0.47], v), dk * (0.92 + 0.1 * Math.cos(u * Math.PI * 5))), { trans: 0.6, gloss: 0.25, par: 5 }, true);
  if (!b.lod) b.blob(add(c, d, 0.0006), d, 0.004, 0.0019, 7, 3, [0.09, 0.14, 0.05], { trans: 0.3 });
  if (!b.lod) { for (let i = 0; i < 5; i++) { const o = rot(s, d, (i / 5) * TAU + 0.6); b.hair([add(c, o, 0.0016), add(add(c, o, R * 0.62), d, L * 0.2), add(add(c, o, R * 0.95), d, L * 0.42)], (w) => 0.0004 * (1 - w * 0.6), [0.09, 0.14, 0.05], STEM, true); } b.hair([c, add(c, d, L * 0.82)], () => 0.0005, [0.6, 0.6, 0.62], { trans: 0.4 }); }
}
export function harebell(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(6600 + v * 41), gr: RGB = [0.07, 0.115, 0.045];
  for (let i = 0; i < [4, 3, 5][v]!; i++) {
    const a = r.range(0, TAU), q = r.range(0.002, 0.02), h = r.range(0.17, 0.32), az = r.range(0, TAU);
    b.root = [Math.cos(a) * q, Math.sin(a) * q];
    const p = stemPath([b.root[0], 0, b.root[1]], azel(az, 1.25), h, b.q(9, 5), r.range(0.05, 0.45), az, 0.14, i + v * 7); b.tube(p, (t) => lerp(0.0007, 0.0004, t), b.q(4, 0), gr, STEM);
    for (let k = 0; k < 6; k += b.q(1, 3)) { const s = along(p, 0.05 + k * 0.1), d = nrm(add(azel(k * GOLD + i, 0.5), s.d, 0.5)), l = lerp(0.045, 0.02, k / 6); b.leaf({ base: s.p, dir: d, len: l, nu: 1, nv: b.q(4, 2), half: (w) => 0.0009 * (1 - w * 0.8), curl: 0.7, color: gr, mat: { trans: 0.6 } }); }
    for (let k = 0; k < r.int(1, 3); k++) {
      const s = along(p, 1 - k * 0.17), a2 = r.range(0, TAU), l = r.range(0.012, 0.03), droop = r.range(1.6, 2.5), pd = stemPath(s.p, nrm(add(s.d, azel(a2, 0.2), k ? 1.1 : 0.4)), l, b.q(5, 3), droop, a2), e = along(pd, 1);
      b.hair(pd, () => 0.00035, gr, STEM); bell(b, e.p, e.d, r.range(0.014, 0.019), r.range(0.0085, 0.0105), i * 3 + k);
    }
  }
  return b.build(0.26, 0.05, 0.4);
}

// ---- common poppy ----------------------------------------------------------------------------------
function poppyFlower(b: PlantBuilder, c: V3, d: V3, R: number, seed: number) {
  const s = faceDir(d);
  for (let i = 0; i < 4; i++) {
    const o = rot(s, d, i * 1.571 + (h1(seed + i) - 0.5) * 0.2), inner = i & 1, el = (inner ? 0.75 : 0.42) + (h1(seed + i * 3) - 0.5) * 0.25, dir = nrm(add(mul(o, Math.cos(el)), d, Math.sin(el)));
    const ph = seed * 1.7 + i * 2.1, W = R * (inner ? 0.78 : 0.95);
    b.leaf({
      base: add(add(c, o, 0.0015), d, inner ? 0.0008 : 0), dir, nor: nrm(add(mul(d, Math.cos(el)), o, -Math.sin(el))), len: R, nu: b.q(10, 4), rows: b.q([0, 0.1, 0.24, 0.4, 0.56, 0.72, 0.86, 0.96, 1], [0, 0.25, 0.6, 0.9, 1]), half: (v) => W * oval(v, 0.62, 1.08, 0.62), curl: 0.32 + h1(seed + i * 7) * 0.35, cup: 0.34,
      bump: (u, v) => v * v * R * (0.05 * Math.sin(u * 5.2 + ph) + 0.03 * Math.sin(u * 11 + v * 5 + ph * 2) + 0.022 * Math.sin(v * 17 + u * 3 + ph)), shift: (u, v) => (v > 0.9 ? R * 0.04 * Math.sin(u * 8 + ph) : 0),
      color: (u, v) => mixc(mixc([0.025, 0.012, 0.018], [0.36, 0.006, 0.002], sst(0.16, 0.3, v + Math.abs(u) * 0.12)), [0.48, 0.013, 0.003], sst(0.5, 1, v)), mat: { trans: 0.5, gloss: 0.2, par: 22 },
    });
  }
  b.blob(add(c, d, 0.0055), d, 0.011, 0.0042, b.q(10, 5), b.q(4, 3), [0.12, 0.17, 0.07], { trans: 0.15 });
  b.blob(add(c, d, 0.0112), d, 0.0018, 0.0049, b.q(10, 5), 2, [0.09, 0.07, 0.05], {});
  for (let i = 0; i < b.q(60, 14); i++) { const o = rot(s, d, i * GOLD), h = h1(i + seed), e = add(add(c, o, 0.005 + h * 0.0055), d, 0.006 + (1 - h) * 0.005); if (!b.lod) b.hair([add(c, o, 0.002), e], () => 0.00012, [0.05, 0.02, 0.04], {}); b.blob(e, nrm(add(o, d, h)), 0.0021, b.q(0.0005, 0.0011), 4, 2, [0.03, 0.026, 0.045], {}); }
}
function bristles(b: PlantBuilder, p: V3[], n: number, len: number, seed: number) {
  if (b.lod) return;
  for (let i = 0; i < n; i++) { const s = along(p, 0.04 + (0.94 * (i + h1(i + seed))) / n), o = rot(faceDir(s.d), s.d, i * GOLD); b.hair([s.p, add(add(s.p, o, len), s.d, len * 0.15)], () => 0.00009, [0.4, 0.38, 0.28], { trans: 0.95 }, true); }
}
export function poppy(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(7700 + v * 43), g: RGB = [0.05, 0.09, 0.028];
  const leaf = (p: V3, d: V3, l: number, k: number) => lobed(b, { base: p, dir: d, len: l, w: l * 0.27, lobes: b.q(5, 3), sinus: 0.16, back: -0.55, curl: 0.9, fold: 0.2, seed: k, petiole: 0.12, taper: 0.35, end: 0.28, color: sc(g, 0.85 + h1(k) * 0.3), mat: { trans: 0.6, gloss: 0.3, pin: 7 } });
  b.root = [0, 0];
  for (let i = 0; i < 8; i++) leaf([0, 0, 0], azel(i * GOLD, r.range(0.4, 1)), r.range(0.07, 0.13), i + v * 10);
  const plan = [['f', 'b'], ['f', 'f', 'k'], ['f', 'b', 'k']][v]!;
  plan.forEach((k, i) => {
    const az = r.range(0, TAU), h = k === 'b' ? r.range(0.2, 0.3) : r.range(0.32, 0.46); b.root = [r.range(-0.012, 0.012), r.range(-0.012, 0.012)];
    let p = stemPath([b.root[0], 0, b.root[1]], azel(az, 1.35), h, b.q(10, 5), r.range(0.05, 0.3), az, 0.13, i + v);
    if (k === 'b') { const e = along(p, 1); p = p.concat(stemPath(e.p, e.d, 0.05, b.q(7, 3), 2.7, az).slice(1)); }
    b.tube(p, () => 0.0012, b.q(5, 0), (_u, t) => mixc([0.1, 0.14, 0.05], [0.13, 0.15, 0.07], t), STEM); bristles(b, p, 90, 0.0035, i);
    for (let j = 0; j < 2; j++) { const s = along(p, 0.18 + j * 0.2); leaf(s.p, nrm(add(azel(r.range(0, TAU), 0.6), s.d, 0.4)), r.range(0.05, 0.08), i * 3 + j); }
    const e = along(p, 1);
    if (k === 'f') poppyFlower(b, e.p, nrm(add(e.d, azel(az, 0.3), 0.35)), r.range(0.03, 0.037), v * 5 + i * 3);
    else if (k === 'b') { b.blob(add(e.p, e.d, 0.009), e.d, 0.02, 0.0066, b.q(9, 5), b.q(6, 4), (u) => mixc([0.09, 0.13, 0.05], [0.5, 0.03, 0.01], sst(0.93, 1, Math.abs(u))), { trans: 0.2, gloss: 0.3 }); if (!lod) for (let j = 0; j < 40; j++) { const o = rot(faceDir(e.d), e.d, j * GOLD), t = (j + 0.5) / 40, q = add(add(e.p, e.d, 0.0195 * t), o, 0.0064 * Math.sin(t * Math.PI)); b.hair([q, add(q, o, 0.003)], () => 0.00008, [0.4, 0.38, 0.28], { trans: 0.9 }, true); } }
    else { b.blob(add(e.p, e.d, 0.008), e.d, 0.018, 0.0058, b.q(10, 5), b.q(6, 4), (u) => sc([0.2, 0.2, 0.1], 0.85 + 0.2 * Math.cos(u * Math.PI * 9)), { gloss: 0.3 }, 0); b.blob(add(e.p, e.d, 0.0165), e.d, 0.0026, 0.0062, b.q(12, 6), 2, [0.14, 0.11, 0.06], {}); }
  });
  return b.build(0.44, 0.07, 0.35);
}

// ---- plantains --------------------------------------------------------------------------------------
function glume(b: PlantBuilder, p: V3, d: V3, n: V3, l: number, w: number, c: RGB, trans = 0.6) {
  b.begin(); const s = nrm(crs(d, n)); const m: Mat = { trans, gloss: 0.3 };
  const a = b.vert(p, n, 0, 0, sc(c, 0.7), 0, 0, m), e = b.vert(add(p, d, l), n, 0, 1, c, 0, 0, m), f = b.vert(add(add(p, d, l * 0.45), s, w), nrm(add(n, s, 0.6)), 1, 0.5, c, 0, 0, m), g = b.vert(add(add(p, d, l * 0.45), s, -w), nrm(add(n, s, -0.6)), -1, 0.5, c, 0, 0, m);
  b.ix.push(a, e, f, a, g, e); // both winding orders are drawn; normal faces out
}
export function plantain(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(8800 + v * 47), rib = v >= 2;
  b.root = [0, 0];
  const n = rib ? 11 : 8;
  for (let i = 0; i < n; i++) {
    const a = i * GOLD + r.range(-0.2, 0.2), l = rib ? r.range(0.08, 0.16) : r.range(0.065, 0.125), rise = rib ? r.range(0.6, 1.15) : r.range(0.12, 0.6), sh = r.range(0.8, 1.2), ph = r.range(0, 6), bite = r.next(), g: RGB = sc(rib ? [0.036, 0.08, 0.014] : [0.042, 0.088, 0.015], sh), W = l * (rib ? 0.085 : r.range(0.24, 0.3));
    b.leaf({ base: [Math.cos(a) * 0.003, 0, Math.sin(a) * 0.003], dir: azel(a, rise), len: l, nu: b.q(rib ? 4 : 6, 1), nv: b.q(10, 5), half: (t) => (rib ? W * Math.max(0.16, Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)), 0.8)) * (t > 0.99 ? 0.1 : 1) : W * (t < 0.3 ? 0.14 + 0.06 * t : Math.max(0.03, Math.pow(Math.sin(Math.PI * (0.06 + ((t - 0.3) / 0.7) * 0.92)), 0.62)))), curl: rib ? r.range(0.5, 1.1) : rise + r.range(0.1, 0.5), fold: rib ? 0.35 : 0.18, twist: r.range(-0.3, 0.3), bump: (u, t) => (rib ? 0 : sst(0.3, 0.6, t) * l * 0.013 * Math.sin(t * 16 + ph + u) * Math.abs(u)), color: (u, t) => { const c = mixc([0.2, 0.14, 0.09], g, sst(0, 0.28, t)); return bite < 0.3 && t > 0.7 && u > 0 ? mixc(c, [0.2, 0.13, 0.05], 0.75) : c; }, mat: { trans: 0.5, gloss: 0.42, par: rib ? 4 : 6 } });
  }
  for (let i = 0; i < [3, 4, 3, 4][v]!; i++) {
    const az = r.range(0, TAU), h = rib ? r.range(0.17, 0.3) : r.range(0.1, 0.19), lean = r.range(0.05, 0.5); b.root = [Math.cos(az) * 0.004, Math.sin(az) * 0.004];
    const p = stemPath([b.root[0], 0, b.root[1]], azel(az, 1.35 - lean * 0.5), h, b.q(10, 4), rib ? 0.1 : -lean * 0.6, az, 0.06, i); b.tube(p, () => 0.0009, b.q(5, 0), [0.11, 0.15, 0.055], { ...STEM, par: 4 });
    if (rib) {
      const e = along(p, 1), s = faceDir(e.d), HL = r.range(0.011, 0.019), N = b.q(90, 10), c0 = add(e.p, e.d, HL * 0.4); b.blob(c0, e.d, HL, 0.0032, b.q(8, 4), b.q(5, 3), [0.055, 0.035, 0.02], {});
      for (let k = 0; k < N; k++) { const t = (k + 0.5) / N, o = rot(s, e.d, k * GOLD), q = add(add(c0, e.d, (t - 0.5) * HL * 0.9), o, 0.003 * Math.sin(Math.PI * (0.1 + t * 0.85))); glume(b, q, nrm(add(e.d, o, 0.7)), o, b.q(0.0028, 0.0045), b.q(0.0008, 0.0015), mixc([0.09, 0.055, 0.03], [0.2, 0.15, 0.08], h1(k)), 0.4); }
      const ring = r.range(0.25, 0.6); for (let k = 0; k < b.q(26, 7); k++) { const o = rot(s, e.d, k * GOLD), q = add(add(c0, e.d, (ring - 0.5) * HL + (h1(k) - 0.5) * 0.003), o, 0.0025), f = add(add(q, o, 0.0045 + h1(k + 5) * 0.002), e.d, 0.001); b.hair([q, f], () => 0.0001, [0.66, 0.66, 0.58], { trans: 0.8 }); if (b.lod) glume(b, q, o, e.d, 0.0065, 0.0009, [0.6, 0.57, 0.42], 0.5); else b.blob(f, rot(o, e.d, 1.3), 0.002, 0.0005, 4, 2, [0.7, 0.66, 0.46], { trans: 0.3 }); }
    } else {
      const N = b.q(210, 26), dry = r.next();
      for (let k = 0; k < N; k++) { const t = 0.38 + (0.62 * (k + 0.5)) / N, s = along(p, t), o = rot(faceDir(s.d), s.d, k * GOLD), rr = 0.0017 * lerp(1, 0.45, sst(0.8, 1, t)); glume(b, add(s.p, o, rr * 0.4), nrm(add(s.d, o, 0.9)), o, b.q(0.0026, 0.007) * lerp(1, 0.6, sst(0.85, 1, t)), b.q(0.00085, 0.0021), mixc(mixc([0.13, 0.17, 0.05], [0.22, 0.15, 0.07], dry), [0.26, 0.2, 0.1], h1(k) * 0.6), 0.4); }
    }
  }
  return b.build(0.24, 0.04, 0.35);
}

// ---- broad-leaved dock ---------------------------------------------------------------------------------
export function dock(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(9900 + v * 53);
  b.root = [0, 0];
  for (let i = 0; i < [7, 6, 8][v]!; i++) {
    const a = i * GOLD + r.range(-0.3, 0.3), l = r.range(0.15, 0.27), rise = r.range(0.45, 1.1), ph = r.range(0, 6), W = l * r.range(0.17, 0.21), old = r.next(), g: RGB = sc([0.034, 0.076, 0.013], r.range(0.8, 1.2));
    b.leaf({
      base: [Math.cos(a) * 0.006, 0, Math.sin(a) * 0.006], dir: azel(a, rise), len: l, nu: b.q(6, 2), nv: b.q(24, 6), half: (t) => (t < 0.28 ? 0.0024 : W * Math.max(0.03, Math.pow(Math.sin(Math.PI * Math.min(1, 0.2 + ((t - 0.28) / 0.72) * 0.8)), 0.7) * (1 - 0.25 * sst(0.5, 1, t)))), curl: rise + r.range(0.1, 0.6), curlPow: 1.4, fold: 0.22, twist: r.range(-0.4, 0.4),
      bump: (u, t) => sst(0.28, 0.4, t) * W * (0.17 * Math.sin(t * 27 + ph + u * 1.5) * u * u + 0.05 * Math.sin(t * 11 + ph + u * 2)), color: (u, t) => { const spot = h1(Math.floor(t * 9) * 3.7 + Math.floor(u * 3) + i); const c = mixc([0.15, 0.04, 0.02], g, sst(0.15, 0.33, t)); return mixc(c, old < 0.35 ? [0.16, 0.05, 0.014] : [0.1, 0.035, 0.014], sat((spot - (old < 0.35 ? 0.4 : 0.8)) * 3) * 0.8); }, mat: { trans: 0.45, gloss: 0.38, pin: 10 },
    });
  }
  for (let i = 0; i < [1, 2, 1][v]!; i++) {
    const az = r.range(0, TAU), h = r.range(0.42, 0.62), ripe = r.range(0.3, 1); b.root = [Math.cos(az) * 0.008, Math.sin(az) * 0.008];
    const p = stemPath([b.root[0], 0, b.root[1]], azel(az, 1.45), h, b.q(10, 5), r.range(0.05, 0.25), az, 0.05, i + v), sc1: RGB = mixc([0.1, 0.08, 0.026], [0.095, 0.043, 0.022], ripe); b.tube(p, (t) => lerp(0.0033, 0.0013, t), b.q(6, 3), sc1, { ...STEM, par: 5 });
    const seed = (q: V3[], n: number, k0: number) => { const WH = Math.max(3, Math.round(n / b.q(13, 4))); for (let k = 0; k < n; k++) { const s = along(q, 0.1 + 0.88 * ((Math.floor((k / n) * WH) + 0.5 + (h1(k + k0) - 0.5) * 0.62) / WH)), o = rot(faceDir(s.d), s.d, k * GOLD), d = nrm(add([0, -1, 0], o, 0.75)), c = mixc(mixc([0.14, 0.13, 0.04], [0.2, 0.062, 0.02], ripe), [0.1, 0.034, 0.013], h1(k * 3 + k0) * 0.8); glume(b, add(s.p, o, 0.0012), d, nrm(add(o, UP, 0.4)), b.q(0.0052, 0.0075), b.q(0.0021, 0.0034), c, 0.7); if (!b.lod) glume(b, add(s.p, o, 0.0015), nrm(add(d, crs(d, o), 0.5)), nrm(add(crs(d, o), o, 0.5)), 0.0048, 0.0018, sc(c, 0.85), 0.7); } };
    const top = p.slice(Math.floor(p.length * 0.55)); seed(top, b.q(130, 40), i);
    for (let k = 0; k < 9; k++) { const s = along(p, 0.42 + k * 0.055), a2 = k * GOLD, l = lerp(0.12, 0.04, k / 9) * r.range(0.8, 1.15), q = stemPath(s.p, nrm(add(s.d, azel(a2, 0.2), 0.55)), l, b.q(5, 3), -0.15, a2, 0.1, k); b.tube(q, () => 0.0009, b.q(4, 0), sc1, STEM); seed(q, Math.round((l / 0.12) * b.q(96, 26)), k * 7); if (k < 3) b.leaf({ base: s.p, dir: nrm(add(azel(a2, 0.5), s.d, 0.3)), len: 0.05 - k * 0.01, nu: 2, nv: 4, half: (t) => 0.006 * Math.sin(Math.PI * (0.1 + t * 0.88)), curl: 0.8, color: [0.07, 0.11, 0.03], mat: LEAF }); }
  }
  return b.build(0.55, 0.08, 0.3);
}

// ---- spear thistle -----------------------------------------------------------------------------------------
export function thistle(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(12100 + v * 59), g: RGB = [0.042, 0.078, 0.022];
  const leaf = (p: V3, d: V3, l: number, k: number, curl: number) => {
    const w = l * 0.25, L = b.q(5, 3);
    lobed(b, { base: p, dir: d, len: l, w, lobes: L, sinus: 0.28, back: -0.45, curl, fold: 0.42, seed: k, petiole: 0.05, taper: 0.3, end: 0.24, twist: (h1(k) - 0.5) * 0.6, color: (u, t) => mixc(sc(g, 0.85 + h1(k) * 0.3), [0.17, 0.19, 0.09], Math.abs(u) > 0.9 ? 0.35 : 0 + t * 0.1), mat: { trans: 0.5, gloss: 0.45, pin: 7 } });
    if (b.lod) return;
    // spines on every lobe tip, following the same bend
    let c: V3 = [...p], dd = nrm(d), n = faceUp(dd); const M = L * 2, tw = (h1(k) - 0.5) * 0.6;
    for (let i = 0; i < M; i++) {
      const s = nrm(crs(dd, n)); dd = rot(dd, s, -curl / M); n = rot(n, s, -curl / M); c = add(c, dd, l / M);
      const t = (i + 1) / M, sd = rot(s, dd, tw * t), nn = rot(n, dd, tw * t), hw = w * (i & 1 ? 0.5 : 0.95) * Math.cos(0.42);
      for (const e of [-1, 1]) { const q = add(add(add(c, sd, e * hw), nn, hw * 0.45), dd, hw * 0.4); b.hair([q, add(add(add(q, sd, e * 0.004), dd, 0.003), nn, 0.0012)], () => 0.00022, [0.5, 0.45, 0.25], { trans: 0.7 }, true); }
    }
  };
  b.root = [0, 0];
  for (let i = 0; i < 9; i++) leaf([0, 0.002, 0], azel(i * GOLD, r.range(0.15, 0.6)), r.range(0.12, 0.2), i + v * 20, r.range(0.4, 0.9));
  const az = r.range(0, TAU), h = [0.55, 0.42, 0.66][v]!, p = stemPath([0, 0, 0], azel(az, 1.48), h, b.q(12, 6), 0.12, az, 0.05, v);
  b.tube(p, (t) => lerp(0.0042, 0.0024, t), b.q(7, 3), [0.1, 0.135, 0.06], { ...STEM, par: 6 });
  if (!lod) for (let i = 0; i < 110; i++) { const s = along(p, (i + h1(i)) / 110), o = rot(faceDir(s.d), s.d, (i % 4) * 1.571 + 0.4 * h1(i * 3)); b.hair([add(s.p, o, 0.002), add(add(s.p, o, 0.009 + h1(i) * 0.004), s.d, 0.003)], () => 0.0004, [0.24, 0.24, 0.12], { trans: 0.7 }, true); }
  for (let i = 0; i < 9; i++) { const s = along(p, 0.12 + i * 0.088); leaf(s.p, nrm(add(azel(i * GOLD + 1, 0.4), s.d, 0.45)), lerp(0.13, 0.045, i / 9), i + 40, 0.75); }
  const heads: { c: V3; d: V3; R: number; k: number }[] = [{ c: along(p, 1).p, d: along(p, 1).d, R: 0.0125, k: 0 }];
  for (let i = 0; i < [2, 3, 4][v]!; i++) { const s = along(p, 0.93 - i * 0.12), a2 = r.range(0, TAU), q = stemPath(s.p, nrm(add(s.d, azel(a2, 0), 0.7)), r.range(0.05, 0.11), b.q(6, 3), -0.35, a2), e = along(q, 1); b.tube(q, () => 0.0018, b.q(6, 3), [0.1, 0.135, 0.06], STEM); leaf(s.p, nrm(add(azel(a2, 0.2), s.d, 0.2)), 0.05, 60 + i, 0.6); heads.push({ c: e.p, d: e.d, R: r.range(0.0085, 0.012), k: i + 1 }); }
  for (const hd of heads) {
    const s = faceDir(hd.d), R = hd.R, c = add(hd.c, hd.d, R * 1.05), bud = hd.k > 1 && hd.k % 2 === 0;
    b.blob(c, hd.d, R * 2.3, R, b.q(12, 6), b.q(6, 4), (_u, t) => mixc([0.07, 0.1, 0.035], [0.11, 0.12, 0.05], t), { gloss: 0.4 });
    const N = b.q(130, 34); for (let i = 0; i < N; i++) { const t = (i + 0.5) / N, th = (0.12 + t * 0.72) * Math.PI, o = rot(s, hd.d, i * GOLD), q = add(add(c, hd.d, -Math.cos(th) * R * 1.15), o, R * Math.sin(th) * 0.97), d = nrm(add(o, hd.d, 0.35 + t)); b.hair([q, add(q, d, R * 0.28), add(add(q, d, R * 0.5), o, R * 0.12)], (w) => (w < 0.6 ? 0.0006 : 0.0003), (_u, w) => mixc([0.09, 0.13, 0.05], [0.5, 0.42, 0.2], w), { trans: 0.6 }, true); }
    const F = b.q(bud ? 50 : 170, bud ? 14 : 40), fl = R * (bud ? 0.7 : 1.9); for (let i = 0; i < F; i++) { const t = (i + 0.5) / F, o = rot(s, hd.d, i * GOLD), q = Math.sqrt(t), base = add(add(c, hd.d, R * 0.85), o, q * R * 0.5), d = nrm(add(hd.d, o, q * (bud ? 0.25 : 0.85))), l = fl * lerp(1, 0.82, t) * lerp(0.85, 1.1, h1(i + hd.k)), m = add(base, d, l * 0.55), e = add(add(base, d, l), hd.d, l * 0.1 * t); b.hair([base, m, e], (w) => b.q(0.00032, 0.0007) * (1 - w * 0.4), (_u, w) => mixc([0.4, 0.25, 0.38], mixc([0.22, 0.018, 0.2], [0.33, 0.045, 0.3], h1(i)), sst(0.1, 0.6, w)), { trans: 0.75 }); }
  }
  return b.build(0.75, 0.08, 0.35);
}

// ---- seeding grasses -----------------------------------------------------------------------------------------
const CULM: [RGB, RGB] = [[0.07, 0.115, 0.024], [0.27, 0.195, 0.075]];
function culm(b: PlantBuilder, r: Rng, i: number, h: number, seed: number, lean: number, tw: number) {
  const a = r.range(0, TAU), q = r.range(0.002, 0.028), az = r.range(0, TAU), ripe = r.range(0.2, 1);
  b.root = [Math.cos(a) * q, Math.sin(a) * q];
  const p = stemPath([b.root[0], -0.006, b.root[1]], azel(az, 1.5 - lean * 0.35), h, b.q(12, 6), lean, az, 0.035, seed + i * 3);
  b.tube(p, (t) => lerp(0.00095, 0.00042, t), b.q(5, 0), (_u, t) => { const node = Math.exp(-Math.pow((t - 0.22) / 0.008, 2)) + Math.exp(-Math.pow((t - 0.45) / 0.008, 2)); return sc(mixc(CULM[0], CULM[1], sat(sst(0.1, 0.75, t) * ripe + 0.1)), 1 - node * 0.5); }, { trans: 0.55, gloss: 0.6 });
  for (let k = 0; k < 2; k++) { const s = along(p, 0.22 + k * 0.23), l = h * r.range(0.22, 0.38), aa = r.range(0, TAU), c = r.range(0.6, 1.8), old = r.next(); if (lod2(b, i + k)) continue; strap(b, s.p, nrm(add(s.d, azel(aa, 0.2), 0.42)), l, tw, c, [mixc([0.05, 0.1, 0.018], [0.22, 0.17, 0.065], old * 0.6), mixc([0.09, 0.12, 0.028], [0.33, 0.24, 0.1], old)], seed + i * 5 + k); }
  return { p, az, ripe };
}
const lod2 = (b: PlantBuilder, i: number) => b.lod > 0 && (i & 1) === 1;
function basal(b: PlantBuilder, r: Rng, n: number, l0: number, l1: number, w: number) {
  for (let i = 0; i < n; i++) { const a = r.range(0, TAU), q = r.range(0, 0.02), l = r.range(l0, l1), e = r.range(0.95, 1.4), c = r.range(0.7, 2), dry = r.next(); if (lod2(b, i)) continue; b.root = [Math.cos(a) * q, Math.sin(a) * q]; strap(b, [b.root[0], -0.004, b.root[1]], azel(a, e), l, w, c, dry < 0.25 ? [[0.3, 0.23, 0.11], [0.42, 0.33, 0.18]] : [[0.042, 0.09, 0.015], [0.07, 0.11, 0.022]], i * 7 + n); }
}
/** Timothy: dense cylindrical spikes with fine awns. */
export function timothy(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(13100 + v * 61);
  basal(b, r, 6, 0.12, 0.26, 0.0022);
  for (let i = 0; i < [3, 4, 2][v]!; i++) {
    const h = r.range(0.38, 0.64), c = culm(b, r, i, h, v * 10, r.range(0.08, 0.5), 0.0024), SL = r.range(0.045, 0.085), t0 = 1 - SL / h, R = r.range(0.0026, 0.0034), N = b.q(Math.round(SL * 7000), Math.round(SL * 430));
    const pts = Array.from({ length: b.q(8, 4) }, (_, k) => along(c.p, t0 + ((1 - t0) * k) / (b.q(8, 4) - 1)).p), prof = (t: number) => R * (0.18 + 0.82 * Math.pow(Math.max(0, Math.sin(Math.PI * (0.03 + t * 0.9))), 0.42)) * (0.94 + 0.12 * Math.sin(t * 23 + i));
    const g1: RGB = mixc([0.12, 0.15, 0.05], [0.29, 0.2, 0.085], c.ripe); b.tube(pts, (t) => prof(t) * b.q(1, 1.25), b.q(7, 4), sc(g1, b.q(0.7, 1)), { trans: 0.5 }, true);
    for (let k = 0; k < N; k++) {
      const t = (k + 0.5) / N, s = along(pts, t), o = rot(faceDir(s.d), s.d, k * GOLD + (h1(k * 2.3) - 0.5) * 1.1), q = add(s.p, o, prof(t) * 0.75), d = nrm(add(s.d, o, 0.55 + h1(k * 3.1) * 0.5)), col = mixc(g1, h1(k) < 0.35 ? [0.15, 0.075, 0.07] : [0.4, 0.31, 0.16], h1(k * 1.7) * 0.65), l = b.q(0.0027, 0.0046) * lerp(0.8, 1.15, h1(k * 5.3));
      glume(b, q, d, o, l, b.q(0.00075, 0.0014), col, 0.9);
      if (!b.lod) b.hair([add(q, d, l * 0.8), add(add(q, d, l * 0.8), nrm(add(s.d, o, 0.5 + h1(k) * 0.4)), 0.0022)], () => 0.0001, [0.45, 0.34, 0.18], { trans: 0.9 }, true);
    }
  }
  return b.build(0.6, 0.12, 0.25);
}
/** Common bent / meadow grass: airy pyramid of hair-fine branches with tiny spikelets. */
export function bent(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(14100 + v * 67);
  basal(b, r, 8, 0.1, 0.22, 0.0016);
  for (let i = 0; i < [3, 3, 4][v]!; i++) {
    const h = r.range(0.34, 0.58), c = culm(b, r, i, h, v * 10 + 3, r.range(0.12, 0.6), 0.0018), PL = r.range(0.1, 0.16), t0 = 1 - PL / h, nodes = b.q(9, 6), open = r.range(0.65, 1.1), tint: RGB = mixc([0.17, 0.11, 0.085], [0.27, 0.205, 0.105], c.ripe);
    const spk = (p: V3, d: V3, k: number) => { const cc = sc(mixc(tint, [0.13, 0.055, 0.05], h1(k) * 0.55), 0.75 + h1(k * 3) * 0.55); if (b.lod) glume(b, p, d, rot(faceDir(d), d, k), 0.0056, 0.0009, cc, 0.75); else b.blob(add(p, d, 0.0016), d, 0.0042, 0.0007, 3, 2, cc, { trans: 0.75, gloss: 0.4 }, 0.4); };
    for (let k = 0; k < nodes; k++) {
      const t = k / nodes, s = along(c.p, t0 + (1 - t0) * t), n = b.q(5, 3) - (t > 0.75 ? b.q(2, 1) : 0), L = PL * 0.46 * Math.pow(1 - t, 0.75) + 0.006;
      for (let j = 0; j < n; j++) {
        const id = i * 100 + k * 10 + j, a = (j / n) * TAU + k * 1.3 + h1(id), l = L * lerp(0.6, 1.1, h1(id * 1.3)), q = stemPath(s.p, nrm(add(s.d, azel(a, 0.1), open)), l, b.q(4, 1), 0.3, a, 0.12, id);
        b.hair(q, (w) => 0.00015 - w * 0.00007, sc(tint, 0.9), { trans: 0.8 }); const e = along(q, 1); spk(e.p, e.d, id);
        const m = b.q(Math.max(2, Math.round((l / PL) * 26)), Math.round((l / PL) * 6));
        for (let w = 0; w < m; w++) { const f = along(q, 0.28 + (0.68 * (w + h1(id + w))) / m), d = nrm(add(f.d, rot(faceDir(f.d), f.d, w * GOLD + id), 0.8)), l2 = l * 0.2 * (1 - w / m) + 0.0025, g = add(f.p, d, l2); if (!b.lod) b.hair([f.p, g], () => 0.00007, tint, { trans: 0.8 }); spk(g, nrm(add(d, f.d, 0.6)), id + w * 13); }
      }
    }
  }
  return b.build(0.55, 0.12, 0.25);
}
/** False oat-grass: loose nodding panicle of large shining spikelets with bent awns. */
export function oatgrass(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(15100 + v * 71);
  basal(b, r, 7, 0.16, 0.32, 0.0028);
  for (let i = 0; i < [2, 3, 3][v]!; i++) {
    const h = r.range(0.45, 0.7), c = culm(b, r, i, h, v * 10 + 6, r.range(0.25, 0.75), 0.003), PL = r.range(0.13, 0.2), t0 = 1 - PL / h, nodes = 9, tint: RGB = mixc([0.18, 0.165, 0.07], [0.34, 0.26, 0.125], c.ripe);
    for (let k = 0; k < nodes; k++) {
      const t = k / nodes, s = along(c.p, t0 + (1 - t0) * t), n = t < 0.6 ? b.q(6, 4) : b.q(3, 2);
      for (let j = 0; j < n; j++) {
        const id = i * 90 + k * 9 + j, a = c.az + (h1(id) - 0.5) * 4.4, l = PL * lerp(0.32, 0.08, t) * lerp(0.35, 1.15, h1(id * 1.9)), q = stemPath(s.p, nrm(add(s.d, azel(a, 0.1), 0.45)), l, b.q(5, 1), 0.9 + h1(id) * 0.7, a, 0.1, id), e = along(q, 1); b.hair(q, () => 0.0002, sc(tint, 0.8), { trans: 0.7 });
        const at = [e, ...(l > 0.02 ? [along(q, 0.62)] : [])];
        at.forEach((f, w) => {
          const d = w ? nrm(add(f.d, azel(a + 1.4, -0.3), 0.7)) : f.d, o = faceDir(d), L = lerp(0.0075, 0.0095, h1(id + w)), cc = sc(mixc(tint, [0.22, 0.1, 0.07], h1(id * 2.3 + w) * 0.5), 0.85 + h1(id + w * 5) * 0.35);
          if (b.lod) { if (!w) glume(b, f.p, d, o, L * 1.15, 0.0017, cc, 0.85); return; }
          for (const g of [-1, 1]) { const oo = rot(o, d, g * 1.5 + 0.4); b.leaf({ base: f.p, dir: nrm(add(d, oo, 0.2)), nor: oo, len: L * (g ? 1 : 0.85), nu: b.q(2, 1), rows: [0, 0.4, 1], half: (x) => 0.0013 * 1.1 * Math.sin(Math.PI * (0.08 + x * 0.88)), fold: 0.6, curl: -0.25, color: cc, mat: { trans: 0.85, gloss: 0.45, par: 3 } }); }
          const m = add(f.p, d, L * 0.9), k2 = nrm(add(d, rot(o, d, id), 0.75)); b.hair([add(f.p, d, L * 0.4), m, add(m, k2, 0.0085)], (x) => 0.00016 * (1 - x * 0.5), [0.3, 0.2, 0.12], { trans: 0.8 }, true);
        });
      }
    }
  }
  return b.build(0.68, 0.14, 0.25);
}
/** Last year's culms: bleached, snapped at the nodes, with shredded leaf remains. */
export function dryStalk(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(16100 + v * 73);
  for (let i = 0; i < [4, 5, 3][v]!; i++) {
    const a = r.range(0, TAU), q = r.range(0, 0.04), az = r.range(0, TAU), h1l = r.range(0.07, 0.24), kink = r.range(0.7, 2), h2 = r.range(0.08, 0.26), bl = r.range(0.75, 1.15), grey = r.next(), c: RGB = sc(mixc([0.33, 0.23, 0.1], [0.23, 0.19, 0.13], grey), bl);
    b.root = [Math.cos(a) * q, Math.sin(a) * q];
    const p = stemPath([b.root[0], -0.004, b.root[1]], azel(az, r.range(1, 1.5)), h1l, b.q(5, 2), 0.15, az, 0.05, i), e = along(p, 1), k: V3 = nrm(crs(UP, azel(az, 0))), d2 = rot(e.d, k, kink);
    let p2 = stemPath(e.p, d2, h2, b.q(6, 3), 0.25, az, 0.05, i + 9); p2 = p2.map((x) => [x[0], Math.max(0.004, x[1]), x[2]] as V3);
    const ty = (_u: number, t: number): RGB => sc(c, 0.8 + 0.25 * t), m: Mat = { trans: 0.4, gloss: 0.6, par: 4 };
    b.tube(p, () => 0.00085, b.q(5, 0), ty, m); b.tube(p2, (t) => lerp(0.0008, 0.0004, t), b.q(5, 0), ty, m); if (!lod) b.blob(e.p, nrm(add(e.d, d2, 1)), 0.004, 0.00105, 6, 3, sc(c, 0.6), {});
    for (let j = 0; j < 2; j++) { const s = along(j ? p2 : p, 0.75 - j * 0.3), aa = r.range(0, TAU), l = r.range(0.06, 0.15), cu = r.range(1.4, 3.2); if (lod2(b, i + j)) continue; strap(b, s.p, nrm(add(s.d, azel(aa, 0.3), 0.6)), l, 0.0016, cu, [sc(c, 0.9), sc(c, 1.1)], i * 3 + j); }
  }
  return b.build(0.5, 0.06, 0.4);
}

// ---- litter: dead leaves and twigs -----------------------------------------------------------------------------
/** 0..2 oak, 3..4 birch. Dry leaves curl along and across, resting on their margins. */
export function deadLeaf(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(17100 + v * 79), oak = v < 3, len = oak ? [0.088, 0.07, 0.1][v]! : [0.045, 0.054][v - 3]!, base: RGB = oak ? ([[0.095, 0.042, 0.014], [0.145, 0.074, 0.026], [0.065, 0.034, 0.016]] as RGB[])[v]! : ([[0.33, 0.17, 0.022], [0.19, 0.095, 0.026]] as RGB[])[v - 3]!;
  const cup = [0.5, 0.9, 0.35, 0.45, 0.8][v]!, curl = [0.9, 1.3, 0.5, 0.8, 1.2][v]!, tw = [0.5, -0.7, 0.35, -0.4, 0.8][v]!, s0 = b.p.length;
  const color = (u: number, t: number): RGB => { const n = h1(Math.floor(t * 7) * 2.3 + Math.floor(u * 2.5 + 3) * 5.1 + v), edge = sst(0.55, 1, Math.abs(u)); return sc(mixc(mixc(base, sc(base, 0.45), n * 0.5), [0.22, 0.13, 0.055], edge * 0.35), 0.9 + n * 0.25); }, mat: Mat = { trans: 0.45, gloss: 0.35, pin: oak ? 5 : 8 };
  const dir: V3 = nrm([0, 0.32, -1]), nor: V3 = nrm([0, 1, 0.32]);
  const bump = (u: number, t: number) => len * (0.04 * Math.sin(t * 13 + u * 3 + v) * Math.abs(u) + 0.02 * Math.sin(u * 8 + t * 7));
  if (oak) {
    // obovate outline with four rounded lobes a side, slightly out of step left and right
    const E = [0.5, 0.74, 1, 0.94], n = b.q(24, 8), outline = (t: number, sd: number) => {
      if (t < 0.08) return 0.05 + t; const x = (t - 0.08) / 0.92 * 4.35 + sd * 0.14, i = Math.min(3, Math.floor(x)), f = Math.min(1, x - i), top = t > 0.93 ? Math.sqrt(Math.max(0.03, 1 - Math.pow((t - 0.93) / 0.071, 2))) : 1;
      return E[i]! * lerp(0.42 + i * 0.02, 1, Math.pow(Math.max(0, Math.sin(Math.PI * f)), 0.55)) * top * (0.93 + 0.14 * h1(i * 3 + sd * 7 + v));
    };
    b.leaf({ base: [0, 0.004, len * 0.5], dir, nor, len, nv: n, nu: b.q(6, 2), half: (t, u) => len * 0.31 * outline(t, u > 0 ? 1 : 0), curl, cup: cup * 0.55, twist: tw, bump, color, mat });
  } else crenate(b, { base: [0, 0.003, len * 0.5], dir, nor, len, w: len * 0.39, peak: 0.3, teeth: 9, depth: 0.09, curl, cup: cup * 0.6, twist: tw, bump, nu: b.q(6, 2), color, mat });
  b.tube([[0, 0.004, len * 0.5], [0.002, 0.003, len * 0.62], [0.006, 0.006, len * (oak ? 0.68 : 0.85)]], () => 0.0007, b.q(4, 0), sc(base, 0.7), {});
  let lo = 1; for (let i = s0 + 1; i < b.p.length; i += 3) lo = Math.min(lo, b.p[i]!); for (let i = s0 + 1; i < b.p.length; i += 3) b.p[i]! -= lo + 0.0015; // settle on the ground
  void r; return b.build(0, 0, 1);
}
export function twig(v: number, lod: number) {
  const b = new PlantBuilder(lod), r = new Rng(18100 + v * 83), birch = v === 1, bark: RGB = birch ? [0.12, 0.09, 0.07] : [0.066, 0.046, 0.031], L = [0.2, 0.15, 0.28][v]!, R = [0.0034, 0.0024, 0.0045][v]!;
  const col = (s: number) => (u: number, t: number): RGB => { const n = h1(Math.floor(t * 23) * 1.7 + Math.floor((u + 1) * 3) + s); return sc(mixc(bark, [0.15, 0.16, 0.1], n > 0.72 ? 0.7 : 0), 0.65 + n * 0.6 + (h1(Math.floor(t * 9) + s) > 0.8 ? 0.2 : 0)); };
  const path = (p: V3, a: number, l: number, n: number, s: number): V3[] => { const o: V3[] = [p]; let q = p, h = a; for (let i = 0; i < n; i++) { h += (h1(s + i * 3.1) - 0.5) * 0.75; q = [q[0] + (Math.cos(h) * l) / n, Math.max(R * 0.6, q[1] + (h1(s + i * 5) - 0.45) * 0.006), q[2] + (Math.sin(h) * l) / n]; o.push(q); } return o; };
  const main = path([-L / 2, R * 0.8, 0], 0, L, 9, v * 10), rad = (t: number) => R * lerp(1, 0.42, t) * (1 + 0.18 * h1(Math.floor(t * 9) + v)); b.tube(main, rad, b.q(7, 4), col(v), { gloss: 0.3, par: 3 }, true);
  b.blob(main[0]!, [1, 0.1, 0], R * 0.8, R * 0.95, b.q(7, 4), 2, [0.3, 0.21, 0.11], {}); // snapped, paler heartwood
  for (let i = 0; i < [3, 2, 4][v]!; i++) { const s = along(main, r.range(0.25, 0.85)), sd = i & 1 ? 1 : -1, l = L * r.range(0.18, 0.42), q = path(s.p, sd * r.range(0.5, 1), l, b.q(5, 3), i * 7 + v); b.tube(q, (t) => R * 0.5 * lerp(1, 0.4, t), b.q(5, 3), col(i + 5), { gloss: 0.3 }, true); if (!lod) for (let k = 0; k < 3; k++) { const e = along(q, 0.3 + k * 0.3); b.blob(add(e.p, [0, R * 0.4, 0]), nrm(add(e.d, UP, 0.7)), 0.004, 0.0011, 5, 3, sc(bark, 0.7), {}, 0.5); } }
  return b.build(0, 0, 1);
}
void dt;
