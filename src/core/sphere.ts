/** Pure spherical helpers. No three.js import, so the Node bake scripts can use them too. */
import { HORIZON_DIP, OCT_GUTTER } from './constants.ts';

export type V3 = [number, number, number];

export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const angleBetween = (a: V3, b: V3) => Math.acos(Math.min(1, Math.max(-1, dot(a, b))));

/** The one fixed sun. Everything time-of-day-like derives from dot(up, SUN_DIR). */
export const SUN_DIR: V3 = norm([0.16, 0.97, 0.18]);
/** Nearly opposite the sun, offset so moonlight rakes across the night side. */
export const MOON_DIR: V3 = norm([0.38, -0.86, 0.34]);

const SUN_E: V3 = norm(cross(SUN_DIR, [0, 0, 1]));
const SUN_N: V3 = cross(SUN_E, SUN_DIR);

/** Unit direction for a site given its sun elevation and an azimuth around the sun axis (degrees). */
export function siteDir(elevationDeg: number, azimuthDeg: number): V3 {
  const e = (elevationDeg * Math.PI) / 180, a = (azimuthDeg * Math.PI) / 180;
  const c = Math.cos(e), s = Math.sin(e), ca = Math.cos(a), sa = Math.sin(a);
  return norm([
    SUN_DIR[0] * s + (SUN_N[0] * ca + SUN_E[0] * sa) * c,
    SUN_DIR[1] * s + (SUN_N[1] * ca + SUN_E[1] * sa) * c,
    SUN_DIR[2] * s + (SUN_N[2] * ca + SUN_E[2] * sa) * c,
  ]);
}

/**
 * Tangent frame at `dir`. `headingDeg` 0 looks toward the subsolar point ("sunward"),
 * 90 looks toward increasing azimuth. Convention everywhere: -Z forward, +X right, +Y up.
 */
export function siteFrame(dir: V3, headingDeg: number): { up: V3; right: V3; back: V3 } {
  const d = dot(SUN_DIR, dir);
  const n = norm([SUN_DIR[0] - dir[0] * d, SUN_DIR[1] - dir[1] * d, SUN_DIR[2] - dir[2] * d]);
  const e = cross(n, dir); // direction of increasing azimuth
  const h = (headingDeg * Math.PI) / 180, c = Math.cos(h), s = Math.sin(h);
  const f: V3 = [n[0] * c + e[0] * s, n[1] * c + e[1] * s, n[2] * c + e[2] * s];
  return { up: dir, right: norm(cross(f, dir)), back: [-f[0], -f[1], -f[2]] };
}

/** Sun elevation as the sky sees it: 0 when the sun touches the *dipped* horizon. */
export const effectiveSunElevation = (elevation: number) =>
  ((elevation + HORIZON_DIP) * (Math.PI / 2)) / (Math.PI / 2 + HORIZON_DIP);

// ---- Octahedral mapping with a mirrored gutter --------------------------------------------

/** Unit direction -> octahedral [0,1]^2 (no gutter). */
export function octEncode(x: number, y: number, z: number): [number, number] {
  const s = 1 / (Math.abs(x) + Math.abs(y) + Math.abs(z));
  let u = x * s, v = z * s;
  if (y < 0) {
    const ou = u;
    u = (1 - Math.abs(v)) * (ou >= 0 ? 1 : -1);
    v = (1 - Math.abs(ou)) * (v >= 0 ? 1 : -1);
  }
  return [u * 0.5 + 0.5, v * 0.5 + 0.5];
}

/** Octahedral [0,1]^2 -> unit direction. Coordinates slightly outside fold back across the seam. */
export function octDecode(pu: number, pv: number): V3 {
  let u = pu * 2 - 1, v = pv * 2 - 1;
  if (u > 1) { u = 2 - u; v = -v; } else if (u < -1) { u = -2 - u; v = -v; }
  if (v > 1) { v = 2 - v; u = -u; } else if (v < -1) { v = -2 - v; u = -u; }
  let x = u, z = v;
  const y = 1 - Math.abs(u) - Math.abs(v);
  if (y < 0) {
    const ox = x;
    x = (1 - Math.abs(z)) * (ox >= 0 ? 1 : -1);
    z = (1 - Math.abs(ox)) * (z >= 0 ? 1 : -1);
  }
  return norm([x, y, z]);
}

/** Texel centre of a guttered map -> direction. */
export function texelDir(i: number, j: number, size: number): V3 {
  const inner = size - 2 * OCT_GUTTER;
  return octDecode((i + 0.5 - OCT_GUTTER) / inner, (j + 0.5 - OCT_GUTTER) / inner);
}

/** Bilinear lookup of a guttered single-channel map. */
export function sampleOct(map: Float32Array, size: number, x: number, y: number, z: number): number {
  const [u, v] = octEncode(x, y, z);
  const inner = size - 2 * OCT_GUTTER;
  const fx = u * inner + OCT_GUTTER - 0.5, fy = v * inner + OCT_GUTTER - 0.5;
  const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
  const o = iy * size + ix;
  return (map[o]! * (1 - tx) + map[o + 1]! * tx) * (1 - ty) + (map[o + size]! * (1 - tx) + map[o + size + 1]! * tx) * ty;
}
