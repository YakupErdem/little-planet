/** Minimal array vectors for the bake script and the grip solver (no three.js dependency). */
export type V = [number, number, number];
export type RV = readonly [number, number, number];
export const add = (a: RV, b: RV, s = 1): V => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a: RV, b: RV): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: RV, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: RV, b: RV) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: RV) => Math.sqrt(dot(a, a));
export const norm = (a: RV): V => mul(a, 1 / (len(a) || 1));
export const cross = (a: RV, b: RV): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const lerp = (a: RV, b: RV, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Component of a perpendicular to unit n, normalised. */
export const perp = (a: RV, n: RV): V => norm(add(a, n, -dot(a, n)));
