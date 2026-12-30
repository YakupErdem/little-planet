/** CPU noise. Pure functions, shared by the bake scripts and runtime. Optional period makes it tile. */
const P = new Uint8Array(512);
{
  let s = 1337;
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    const j = s % (i + 1);
    [p[i], p[j]] = [p[j]!, p[i]!];
  }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255]!;
}
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const grad = (h: number, x: number, y: number, z: number) => {
  const g = h & 15, u = g < 8 ? x : y, v = g < 4 ? y : g === 12 || g === 14 ? x : z;
  return ((g & 1) === 0 ? u : -u) + ((g & 2) === 0 ? v : -v);
};
const wrap = (i: number, per: number) => (per > 0 ? ((i % per) + per) % per : i) & 255;

/** Perlin noise in about [-1, 1]. */
export function perlin(x: number, y: number, z: number, per = 0): number {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const fx = x - X, fy = y - Y, fz = z - Z, u = fade(fx), v = fade(fy), w = fade(fz);
  const x0 = wrap(X, per), x1 = wrap(X + 1, per), y0 = wrap(Y, per), y1 = wrap(Y + 1, per), z0 = wrap(Z, per), z1 = wrap(Z + 1, per);
  const h = (a: number, b: number, c: number) => P[P[P[a]! + b]! + c]!;
  return mix(
    mix(mix(grad(h(x0, y0, z0), fx, fy, fz), grad(h(x1, y0, z0), fx - 1, fy, fz), u), mix(grad(h(x0, y1, z0), fx, fy - 1, fz), grad(h(x1, y1, z0), fx - 1, fy - 1, fz), u), v),
    mix(mix(grad(h(x0, y0, z1), fx, fy, fz - 1), grad(h(x1, y0, z1), fx - 1, fy, fz - 1), u), mix(grad(h(x0, y1, z1), fx, fy - 1, fz - 1), grad(h(x1, y1, z1), fx - 1, fy - 1, fz - 1), u), v),
    w,
  );
}
export function fbm(x: number, y: number, z: number, oct = 4, per = 0, gain = 0.5): number {
  let a = 1, s = 0, n = 0, f = 1;
  for (let i = 0; i < oct; i++) { s += a * perlin(x * f + i * 17 * (per ? 0 : 1), y * f, z * f, per * f); n += a; a *= gain; f *= 2; }
  return s / n;
}
export function ridged(x: number, y: number, z: number, oct = 4): number {
  let a = 1, s = 0, n = 0, f = 1;
  for (let i = 0; i < oct; i++) { const r = 1 - Math.abs(perlin(x * f + i * 31, y * f, z * f)); s += a * r * r; n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
const rnd = (h: number, k: number) => P[(P[h & 255]! + k) & 255]! / 255;
/** Worley F1 and F2 distance (cell units). */
export function worley(x: number, y: number, z: number, per = 0): [number, number] {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  let f1 = 9, f2 = 9;
  for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const h = P[P[P[wrap(X + i, per)]! + wrap(Y + j, per)]! + wrap(Z + k, per)]!;
    const dx = X + i + rnd(h, 1) - x, dy = Y + j + rnd(h, 57) - y, dz = Z + k + rnd(h, 113) - z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  return [Math.sqrt(f1), Math.sqrt(f2)];
}
