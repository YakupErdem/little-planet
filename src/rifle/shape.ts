/**
 * The rifle as a solid: signed distance fields in millimetres. A fictional sporting piece by the makers Alder & Wren.
 * Rifle space: bore axis = z axis, muzzle towards -Z, +Y up, +X right; the trigger blade sits at z = 0.
 * Used by the mesh bake (bake.ts) and by the grip solver (grips.ts), so hands close on exactly the surface that is drawn.
 */
export type F = (x: number, y: number, z: number) => number;
const { abs, max, min, hypot, sqrt, cos, sin, PI } = Math;
export const clamp = (v: number, a = 0, b = 1) => min(b, max(a, v)), ss = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smin = (a: number, b: number, k: number) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; }, smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
const box = (x: number, y: number, z: number, hx: number, hy: number, hz: number, r = 1) => { const a = abs(x) - hx + r, b = abs(y) - hy + r, c = abs(z) - hz + r; return hypot(max(a, 0), max(b, 0), max(c, 0)) + min(max(a, b, c), 0) - r; };
const seg = (x: number, y: number, z: number, a: readonly number[], b: readonly number[]) => { const dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, dz = b[2]! - a[2]!, t = clamp(((x - a[0]!) * dx + (y - a[1]!) * dy + (z - a[2]!) * dz) / (dx * dx + dy * dy + dz * dz)); return [hypot(x - a[0]! - dx * t, y - a[1]! - dy * t, z - a[2]! - dz * t), t] as const; };
/** Curve through control points [z, value], smooth and without overshoot. */
export const curve = (p: readonly (readonly [number, number])[]) => {
  const n = p.length, d = p.slice(1).map((q, i) => (q[1] - p[i]![1]) / (q[0] - p[i]![0])), m = p.map((_, i) => (i === 0 ? d[0]! : i === n - 1 ? d[n - 2]! : d[i - 1]! * d[i]! <= 0 ? 0 : 2 / (1 / d[i - 1]! + 1 / d[i]!)));
  return (z: number) => { if (z <= p[0]![0]) return p[0]![1]; if (z >= p[n - 1]![0]) return p[n - 1]![1]; let i = 0; while (z > p[i + 1]![0]) i++; const h = p[i + 1]![0] - p[i]![0], t = (z - p[i]![0]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * p[i]![1] + (t3 - 2 * t2 + t) * h * m[i]! + (-2 * t3 + 3 * t2) * p[i + 1]![1] + (t3 - t2) * h * m[i + 1]!; };
};
/** Solid of revolution about an axis parallel to z at height y0. Profile: [z, radius], corners rounded by r. */
const turned = (y0: number, p: readonly (readonly [number, number])[], r = 0.6): F => {
  const pts = [[p[0]![0], -50], ...p, [p[p.length - 1]![0], -50]] as [number, number][];
  return (x, y, z) => { const q = hypot(x, y - y0); let d = 1e9, inside = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i]!, b = pts[j]!, ex = b[0] - a[0], ey = b[1] - a[1], wx = z - a[0], wy = q - a[1], t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey)); d = min(d, hypot(wx - ex * t, wy - ey * t)); if (a[1] > q !== b[1] > q && z < ((b[0] - a[0]) * (q - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside; } return (inside ? -d : d) - r; };
};
/** Knurling: shallow grooves over a turned surface. n teeth round the axis. */
const knurl = (x: number, y: number, n: number, depth: number) => { const a = Math.atan2(y, x) * n; return depth * abs(sin(a / 2)) ** 1.5; };

export const SCOPE_Y = 47, OCULAR = { z: 110, r: 17.3 }, OBJECTIVE = { z: -207, r: 20.6 }, MUZZLE = [0, 0, -641] as const, PORT = [16, 6, -76] as const, BUTT = [0, -72, 342] as const;

// ---- wood ------------------------------------------------------------------------------------------------
const top = curve([[-420, -5], [-170, -5], [-140, -8.6], [6, -8.8], [26, -8.6], [52, -13], [76, -18.5], [104, -17], [128, -12.5], [180, -12], [345, -17]]);
const bot = curve([[-420, -35.5], [-398, -32], [-372, -28.5], [-330, -29.5], [-230, -34], [-120, -39.5], [-20, -40], [34, -40], [80, -45], [108, -55], [140, -66], [220, -94], [345, -139]]);
const wide = curve([[-420, 17], [-395, 16], [-372, 15.8], [-300, 18.6], [-180, 22], [-110, 23.2], [-20, 22.6], [26, 19.5], [60, 16.2], [92, 16.4], [150, 19.4], [260, 22.6], [345, 23]]);
const expo = curve([[-420, 2.2], [-160, 2.5], [0, 2.7], [50, 2.15], [100, 2.05], [345, 2.3]]);
/** Pistol grip: elliptical column, swept back. */
export const GRIP = { a: [0, -30, 47], b: [0, -108, 80] } as const;
const gripLen = hypot(GRIP.b[1] - GRIP.a[1], GRIP.b[2] - GRIP.a[2]), gy = (GRIP.b[1] - GRIP.a[1]) / gripLen, gz = (GRIP.b[2] - GRIP.a[2]) / gripLen;
/** Along the grip (0 at the top), across it (towards the back), sideways. */
export const gripCoord = (x: number, y: number, z: number) => { const py = y - GRIP.a[1], pz = z - GRIP.a[2]; return [py * gy + pz * gz, -py * gz + pz * gy, x] as const; };
export const stockSolid: F = (x, y, z) => {
  const t = top(z), b = bot(z), c = (t + b) / 2, h = (t - b) / 2, w = wide(z), n = expo(z), ax = abs(x) / w, ay = abs(y - c) / h, g = max(1e-4, (ax ** n + ay ** n) ** (1 / n));
  // implicit value over the length of its gradient is a fair distance
  const gx = (ax ** (n - 1) * g ** (1 - n)) / w, gyy = (ay ** (n - 1) * g ** (1 - n)) / h; let d = (g - 1) / max(1e-4, hypot(gx, gyy)); d = max(d, -min(w, h)) * 0.94;
  const [s, u, v] = gripCoord(x, y, z), k = clamp(s / gripLen), rx = mix(16.5, 17.8, sin(k * PI)) + (v > 0 ? 1.6 * sin(clamp(s / gripLen) * PI) : 0), ru = mix(22, 24, k), e = hypot(v / rx, u / ru), gr = max((e - 1) * min(rx, ru) * 0.97, abs(s - gripLen / 2) - gripLen / 2 - 2);
  d = smin(d, smax(gr, s - gripLen - 1.6, 0.9), 17);
  // cheekpiece on the left, with a crisp shadow line below
  if (x < 6 && z > 105 && z < 330) { const cz = (z - 212) / 92, cy = (y + 40) / 31, e2 = hypot(cz, cy + 0.12 * cz * cz), cp = max((e2 - 1) * 29, abs(x + 21) - 8.5); d = smin(d, smax(cp, y - top(z) - 0.5, 4), 4.5); }
  return smax(smax(d, -z - 398, 5), z - 341, 2);
};
/** Metal let into the wood needs room. */
const inlet: F = (x, y, z) => {
  let d = max(hypot(x, y) - (mix(16.4, 10.4, ss(-150, -250, z)) + 0.8), z + 140); d = min(d, box(x, y - 6, z + 61, 15.9, 22, 90.5, 1.2)); // barrel channel, action
  d = min(d, box(x, y + 2, z - 42, 8.4, 11.3 + 0, 24, 2)); // tang
  d = min(d, box(x, y + 26, z + 77, 11.8, 30, 32.4, 2)); // magazine well
  d = min(d, box(x, y + 34, z - 0, 4.2, 20, 15, 2)); // trigger slot
  return min(d, box(x - 18, y - 2, z - 15, 14, 11, 8.5, 4)); // bolt handle notch
};
export const stock: F = (x, y, z) => smax(smax(smax(stockSolid(x, y, z), -inlet(x, y, z), 0.9), -z - 366, 0.7), z - 317, 0.7);
export const tip: F = (x, y, z) => smax(smax(smax(stockSolid(x, y, z), -inlet(x, y, z), 0.9), z + 369.4, 0.7), -z - 420, 1);
export const spacers: F = (x, y, z) => { const s = stockSolid(x, y, z) + 0.05; return min(smax(smax(s, -inlet(x, y, z), 0.6), abs(z + 367.7) - 1.6, 0.5), smax(s, abs(z - 318.9) - 1.8, 0.5)); };
/** Horn cap closing the pistol grip. */
export const gripCap: F = (x, y, z) => { const [s, u, v] = gripCoord(x, y, z), e = hypot(v / 17.4, u / 24.4); return smax(smax((e - 1) * 17.2, abs(s - gripLen - 4.6) - 2.6, 1.6), -99, 1); };
export const pad: F = (x, y, z) => { const s = stockSolid(x, y, z) - 0.25; let d = smax(smax(s, 320.9 - z, 0.8), z - 340.5 - 4 * ((y + 76) / 60) ** 2 * -1, 5); for (const k of [326.5, 331.5]) d = smax(d, -max(abs(z - k) - 0.9, -s - 2.2), 0.8); return d; };
/** Oval plate on the left of the butt. */
export const plate: F = (x, y, z) => { const e = hypot((z - 268) / 17, (y + 72) / 9.5); return smax(smax((e - 1) * 9, abs(stockSolid(x, y, z) + 0.3) - 1.1, 0.8), x, 1); };

// ---- steel -----------------------------------------------------------------------------------------------
export const receiver: F = (x, y, z) => {
  const c = hypot(x, y) - 17.6, body = smax(smax(smax(c, abs(x) - 15.2, 1.6), -y - 22, 1), abs(z + 61) - 89.5, 1.6);
  // side panels: a sunk field with a fine raised border
  const pn = max(abs(abs(x) - 15.2) - 0.35, box(0, y + 0.6, z + 61, 1, 7.4, 85, 0.9)); let d = smax(body, -pn, 0.5);
  // rear tang flows into the wrist
  const ty = top(z) + 0.6, tg = smax(smax(abs(x) - mix(9, 5.5, ss(28, 62, z)), abs(y - ty + 4) - 4.2, 1.5), abs(z - 43) - 21, 3); d = smin(d, tg, 5);
  // rings of the front bridge, ejection port, raceway, notch for the handle
  d = smin(d, max(hypot(x, y) - 18.3, abs(z + 146) - 4, -y - 9), 1.2);
  d = smax(d, -box(x - 13, y - 7, z + 76, 13, 9.5, 37, 3.4), 0.9); d = smax(d, -max(hypot(x, y - 1) - 9.8, -(z + 128)), 0.6); return smax(d, -box(x - 13, y + 1, z - 19, 12, 7, 6.8, 2.5), 0.9);
};
export const barrelR = curve([[-700, 8.4], [-560, 8.7], [-400, 9.7], [-262, 11.6], [-236, 13], [-150, 15.8]]);
export const barrel: F = (x, y, z) => {
  const r = barrelR(z), a = Math.atan2(y, x), s = PI / 4, k = ((a % s) + s * 1.5) % s - s / 2, oct = hypot(x, y) * cos(k) - r * 0.965, rd = hypot(x, y) - r, o = ss(-262, -246, z); let d = mix(rd, oct, o);
  d = smin(d, max(hypot(x, y) - barrelR(-254) - 1.1, abs(z + 254) - 1.6), 0.8); // wedding band where the octagon ends
  d = smin(d, smax(hypot(x, y) - 10.1, abs(z + 634) - 6.4, 1.4), 1.2); // muzzle ring
  d = smax(smax(d, z + 143, 1), -z - 641, 1.6); d = smax(d, -max(hypot(x, y) - 3.6, z + 600), 1.4); // crown and bore
  // front ramp
  const h = mix(9.5, 17.5, ss(-560, -606, z)) - 9 * ss(-612, -630, z); return smin(d, smax(smax(abs(x) - 3.4, y - h, 0.9), smax(abs(z + 592) - 36, -y, 1), 1), 2.4);
};
export const bead: F = (x, y, z) => min(hypot(x, y - 19.2, z + 608) - 1.7, max(hypot(x, y - 17) - 1.1, abs(z + 608) - 1.2));
const BOW = (() => { const P = [[-40, -39], [-33, -41.5], [-26, -47], [-17, -57], [-4, -64.5], [12, -66], [25, -61], [33, -52], [38, -45], [44, -41]], o: number[][] = []; for (let i = 1; i < P.length - 2; i++) for (let k = 0; k < 7; k++) { const t = k / 7, [a, b, c, d] = [P[i - 1]!, P[i]!, P[i + 1]!, P[i + 2]!]; o.push([0, 1].map((j) => 0.5 * (2 * b![j]! + (c![j]! - a![j]!) * t + (2 * a![j]! - 5 * b![j]! + 4 * c![j]! - d![j]!) * t * t + (3 * b![j]! - a![j]! - 3 * c![j]! + d![j]!) * t ** 3))); } o.push(P[P.length - 2]!); return o; })();
export const guard: F = (x, y, z) => {
  let d = 1e9; for (let i = 0; i < BOW.length - 1; i++) { const [q] = seg(0, y, z, [0, BOW[i]![1]!, BOW[i]![0]!], [0, BOW[i + 1]![1]!, BOW[i + 1]![0]!]); d = min(d, q); } const w = mix(4.2, 6.6, ss(-30, 6, z)) - 1.4 * ss(18, 38, z); d = smax(d - 1.5, abs(x) - w, 1.6);
  d = smin(d, box(x, y + 41.2, z + 39, 11.5, 1.6, 10, 1.2), 2.5); d = smin(d, box(x, y + 43.5, z - 45, mix(6.5, 5, ss(38, 60, z)), 2.4, 12, 1.3), 3); d = min(d, max(box(x, y + 40.6, z + 77, 14.6, 1.7, 37, 1.1), -box(x, y + 40, z + 77, 11.4, 8, 32, 1.5))); // frame of the well
  return min(d, box(x, y + 40, z + 116.5, 8.5, 1.9, 5, 1.2));
};
export const magazine: F = (x, y, z) => { let d = box(x, y + 24, z + 77, 10.7, 21.5, 31.2, 2.4); const b = box(x, y + 46.6, z + 77, 12.6, 3.2, 33.4, 2.2); d = min(d, b); for (const s of [-92, -77, -62]) d = smax(d, -max(abs(abs(x) - 10.9) - 0.6, abs(z - s) - 2.4, abs(y + 22) - 15), 0.7); return smax(d, -box(x, y + 1, z + 77, 7.4, 6, 28, 2), 0.8); };
export const trigger: F = (x, y, z) => { const c = z + 7.5 * sin(((y + 34) / 26) * PI) * -0.55 - 1.5, w = mix(3.1, 4, ss(-40, -58, y)); let d = smax(smax(abs(c) - mix(2.6, 1.7, ss(-36, -58, y)), abs(x) - w, 1.2), abs(y + 44) - 15, 1.6); for (const g of [-1.8, 0, 1.8]) d = smax(d, -max(abs(x - g) - 0.35, -c + 1.2, abs(y + 50) - 6.5), 0.4); return d; };

// ---- bolt (moves) ----------------------------------------------------------------------------------------
const boltBody = turned(1, [[-126, 6.6], [-122, 8.2], [26, 8.2]], 0.5), shroud = turned(1, [[24, 9.8], [30, 11], [40, 11], [50, 8.6], [55.5, 5.4], [56.5, 2]], 0.7);
export const bolt: F = (x, y, z) => { let d = min(boltBody(x, y, z), shroud(x, y, z)); const a = Math.atan2(y - 1, x); d = smax(d, -max(abs(((a + PI) % (PI / 3)) - PI / 6) * 8 - 1.5, 7.1 - hypot(x, y - 1), abs(z + 62) - 56), 0.8); for (const g of [31.6, 34.2, 36.8]) d = smax(d, -max(abs(z - g) - 0.42, 10.7 - hypot(x, y - 1)), 0.5); return smax(d, -max(hypot(x, y - 1) - 3.4, 54 - z), 0.6); };
export const KNOB = [47.5, -36.5, 27] as const;
export const handle: F = (x, y, z) => {
  const A = [8, 1, 15.5], B1 = [23, -3.5, 16], C1 = [35, -17, 20.5], [a, ta] = seg(x, y, z, A, B1), [b, tb] = seg(x, y, z, B1, C1), [c, tc] = seg(x, y, z, C1, KNOB); let d = smin(smin(a - mix(5.8, 4.5, ta), b - mix(4.5, 3.9, tb), 4), c - mix(3.9, 4.3, tc), 4); d = smin(d, box(x - 7, y - 1, z - 15.5, 6, 6.2, 5.8, 2), 3);
  const ax = [0.56, -0.79, 0.25], l = (x - KNOB[0]) * ax[0]! + (y - KNOB[1]) * ax[1]! + (z - KNOB[2]) * ax[2]!, r = sqrt(max(0, (x - KNOB[0]) ** 2 + (y - KNOB[1]) ** 2 + (z - KNOB[2]) ** 2 - l * l)); return smin(d, smax(hypot(r, l * 0.86) - 9.3, l - 8.8, 1.5), 2.6);
};
/** Knurled band of the knob: 1 inside it. */
export const knobAxis = [0.56, -0.79, 0.25] as const;
export const indicator: F = (x, y, z) => smax(hypot(x, y - 1) - 2.7, abs(z - 53.6) - 4, 1);

// ---- optical sight ---------------------------------------------------------------------------------------
const tubeOut = turned(SCOPE_Y, [[-214, 23.4], [-209, 24], [-176, 24], [-168, 23], [-140, 13.8], [-134, 12.4], [26, 12.4], [27, 14.8], [40, 14.8], [41, 13.2], [46, 13.6], [62, 18.6], [68, 19.2], [105, 19.2]], 0.5);
const bore = (x: number, y: number, z: number) => { const r = hypot(x, y - SCOPE_Y); return r - mix(mix(20.8, 10.6, ss(-198, -140, z)), 17.4, ss(44, 70, z)); };
export const tube: F = (x, y, z) => {
  let d = tubeOut(x, y, z); const r = hypot(x, y - SCOPE_Y);
  if (z > 26 && z < 41) d += knurl(x, y - SCOPE_Y, 30, 0.8) * ss(27, 28.5, z) * ss(40, 38.5, z); // power ring
  for (const g of [-204, -179, 71, 99]) d = smax(d, -max(abs(z - g) - 0.55, r > 18 ? 18.9 + (z < 0 ? 4.6 : 0) - r : 9), 0.5);
  // turret saddle
  d = smin(d, smax(smax(hypot(x, y - SCOPE_Y) - 15.6, abs(z + 55) - 15, 2.4), -99, 1), 2); d = smin(d, max(hypot(x, z + 55) - 11.6, y - SCOPE_Y - 17.6, SCOPE_Y - y), 1.8); d = smin(d, max(hypot(y - SCOPE_Y, z + 55) - 11.6, x - 17.6, -x), 1.8);
  return smax(d, -bore(x, y, z), 0.9);
};
const cap = (u: number, v: number, h: number) => { const r = hypot(u, v), body = smax(r - 10.2 + knurl(u, v, 26, 0.75) * ss(20, 21.5, h) * ss(31.5, 30, h), abs(h - 25) - 7.6, 1.2); return smax(body, -max(abs(r - 7.2) - 0.4, 32.1 - h), 0.4); };
export const turrets: F = (x, y, z) => min(cap(x, z + 55, y - SCOPE_Y), cap(y - SCOPE_Y, z + 55, x));
export const eyecup: F = (x, y, z) => { const r = hypot(x, y - SCOPE_Y); let d = smax(smax(r - 20.6 - 0.8 * ss(110, 118, z), abs(z - 110.5) - 6.6, 1.8), 17.6 + 0.9 * ss(110, 117, z) - r, 1); for (const g of [107.5, 110.5, 113.5]) d = smax(d, -max(abs(z - g) - 0.5, 20.3 - r), 0.6); return d; };
export const RINGS = [-108, -6] as const;
export const mounts: F = (x, y, z) => {
  let d = 1e9;
  for (const c of RINGS) { const w = z - c, r = hypot(x, y - SCOPE_Y), ring = smax(smax(r - 16.6, abs(w) - 8, 1.3), 12.9 - r, 0.5); let e = smin(ring, smax(box(x, y - SCOPE_Y, w, 21.5, 4.6, 6.6, 1.4), 12.9 - r, 0.5), 1.6); e = smax(e, -max(abs(y - SCOPE_Y) - 0.35, 13 - abs(x)), 0.35); // split clamps
    e = smin(e, smax(smax(box(x, y - 25, w, 9.6, 11.5, 7.2, 1.2), 12.9 - r, 0.5), 17.2 - hypot(x, y), 0.3), 2.4); e = smin(e, smax(box(x, y - 16.6, w, 12.5, 3.2, 12, 1.2), 16.9 - hypot(x, y), 0.3), 1); d = min(d, e); }
  return d;
};
/** Screws: [position, direction of the head, radius, slot angle]. */
export const SCREWS: readonly { p: readonly [number, number, number]; n: readonly [number, number, number]; r: number; a: number }[] = [
  ...RINGS.flatMap((z) => [-1, 1].map((s) => ({ p: [s * 18.1, SCOPE_Y + 4.5, z] as const, n: [0, 1, 0] as const, r: 2.7, a: s * 0.35 + z }))), ...RINGS.map((z) => ({ p: [13.8, 16.6, z] as const, n: [1, 0, 0] as const, r: 3.6, a: 0.12 + z * 0.01 })),
  { p: [0, -44.2, -40], n: [0, -1, 0], r: 3.5, a: 0.06 }, { p: [0, -46.6, 48], n: [0, -1, 0], r: 3.4, a: -0.05 }, { p: [0, -43.4, -116.5], n: [0, -1, 0], r: 3.2, a: 0.03 }, { p: [0, -13.4, 53], n: [0, 0.985, 0.17], r: 3, a: 0.04 },
];
export const screw = (s: (typeof SCREWS)[number]): F => {
  const [nx, ny, nz] = s.n, t = abs(ny) > 0.7 ? [1, 0, 0] : [0, 0, 1], k = t[0]! * nx + t[1]! * ny + t[2]! * nz, u = [t[0]! - nx * k, t[1]! - ny * k, t[2]! - nz * k], l = hypot(u[0]!, u[1]!, u[2]!), U = u.map((q) => q / l), V = [ny * U[2]! - nz * U[1]!, nz * U[0]! - nx * U[2]!, nx * U[1]! - ny * U[0]!], ca = cos(s.a), sa = sin(s.a);
  return (x, y, z) => { const a = x - s.p[0], b = y - s.p[1], c = z - s.p[2], h = a * nx + b * ny + c * nz, p = a * U[0]! + b * U[1]! + c * U[2]!, q = a * V[0]! + b * V[1]! + c * V[2]!, r = hypot(p, q), w = p * ca + q * sa; let d = smax(hypot(r, h + s.r * 1.4) - s.r * 1.74, max(r - s.r, -h - 3), 0.5); d = smax(d, -max(abs(w) - 0.42, 0.1 - h * 1), 0.25); return smax(d, -max(abs(r - s.r * 0.72) - 0.14, 0.25 - h), 0.15); };
};
/** Sling studs with loops, and the safety slide. */
export const furniture: F = (x, y, z) => {
  let d = 1e9; for (const [cy, cz] of [[-31, -318], [-112.5, 262]] as const) { const post = max(hypot(x, z - cz) - 3.4, abs(y - cy + 3) - 5.5), eye = hypot(x * 0.8, y - cy + 9.5, z - cz) - 4.1, lx = hypot(max(abs(x) - 9, 0), 0), ly = y - cy + 15.5; d = min(d, smin(post, eye, 1.5)); const a = abs(x) - 11.5, b = abs(ly) - 6; d = min(d, hypot(hypot(max(a + 3, 0), max(b + 3, 0)) + min(max(a + 3, b + 3), 0) - 3, z - cz) - 1.35); void lx; }
  return min(d, smax(box(x, y - top(47) - 3.4, z - 41, 4.6, 2.6, 7, 1.4), -0.5 + 0.45 * abs(sin(z * 1.9)) - 0.2 - (top(47) + 6 - y) * 1, 0.4));
};
/** Everything a hand can touch. */
export const touch: F = (x, y, z) => min(stockSolid(x, y, z), z < -140 ? barrel(x, y, z) : max(hypot(x, y) - 17.6, abs(z + 61) - 90), z > 20 && z < 57 ? hypot(x, y - 1) - 11 : 99, guard(x, y, z), magazine(x, y, z), y > 10 ? min(tubeOut(x, y, z), mounts(x, y, z), turrets(x, y, z)) : 99, x > 0 ? handle(x, y, z) : 99);
