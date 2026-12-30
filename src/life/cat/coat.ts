/**
 * Coat pattern of a ginger-and-white tabby, painted into a small 3D texture round the skin.
 * RGB albedo (sqrt encoded), A clumped-hair streaks: white noise smeared along the lie of the fur.
 */
import * as THREE from 'three/webgpu';
import { clamp, fbm, smoothstep } from '../../core/noise.ts';
import { Rng } from '../../core/rng.ts';
import { cross, dot, norm, type V3 } from '../../core/sphere.ts';
import { EYE, TOES, HAUNCH, HEAD, evalParts, foreA, foreB, groomAt, hind, sdf, spine, sub, tail, toLocal } from './sculpt.ts';

type C3 = [number, number, number];
const mix3 = (a: C3, b: C3, t: number): C3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const GINGER: C3 = [0.43, 0.240, 0.112], STRIPE: C3 = [0.205, 0.084, 0.032], CREAM: C3 = [0.57, 0.415, 0.265], WHITE: C3 = [0.70, 0.655, 0.585];
export const COAT_BASE = GINGER;

const wave = (phase: number, duty: number, soft = 0.22) => smoothstep(duty + soft, duty - soft, Math.abs(((phase % 1) + 1) % 1 - 0.5) * 2);

/** Albedo at p; evalParts(p) must have been called. */
function coat(p: V3, m: { [k: string]: number }): C3 {
  const lo = Math.min(m.body!, m.head!, m.haunch!, m.tail!, m.foreA!, m.foreB!, m.hind!), w = (d: number) => Math.exp(-(d - lo) / 0.004);
  const n1 = fbm(p[0] * 16, p[1] * 16, p[2] * 16, 3), n2 = fbm(p[0] * 34 + 7, p[1] * 34, p[2] * 34, 3), n3 = fbm(p[0] * 7 + 3, p[1] * 7, p[2] * 7, 2);
  const base = mix3(GINGER, CREAM, clamp(0.18 + n3 * 0.35 + n2 * 0.15));
  const acc: C3 = [0, 0, 0]; let tw = 0;
  const put = (k: number, c: C3) => { acc[0] += c[0] * k; acc[1] += c[1] * k; acc[2] += c[2] * k; tw += k; };
  { // trunk: mackerel bars dropping from a dark dorsal line, broken up towards the belly
    const r = norm(sub(p, spine.c)), out = norm(cross([0, 1, 0], spine.tan)), dorsal = norm([out[0] * 0.55, 0.83, out[2] * 0.55]);
    const c = dot(r, dorsal), bar = wave(spine.s / 0.0285 + n1 * 0.55 + (1 - c) * 0.25, 0.36 + n2 * 0.25 + 0.1 * c) * smoothstep(-0.55, 0.15, c + n1 * 0.4) * (0.72 + 0.28 * smoothstep(-0.25, 0.1, n2));
    const line = smoothstep(0.955, 0.985, c + n2 * 0.015);
    let col = mix3(base, STRIPE, Math.max(bar * 0.86, line * 0.8));
    col = mix3(col, WHITE, smoothstep(-0.35, -0.75, r[1] + n1 * 0.4) * 0.8);
    // white bib where chest meets the forelegs
    col = mix3(col, WHITE, smoothstep(0.050, 0.030, Math.hypot(p[0] - 0.082, p[1] - 0.034, p[2] + 0.052) + n2 * 0.012));
    put(w(m.body!), col);
  }
  { const q = toLocal(HAUNCH, p), bar = wave((q[2] * 0.85 - q[1] * 0.75) / 0.030 + n1 * 0.55, 0.36 + n2 * 0.25) * smoothstep(-0.045, -0.005, q[1] + n1 * 0.03);
    put(w(m.haunch!), mix3(mix3(base, CREAM, smoothstep(0, -0.05, q[1]) * 0.5), STRIPE, bar * 0.82)); }
  { const bar = wave(tail.s / 0.034 + n1 * 0.35, 0.44 + n2 * 0.2); put(w(m.tail!), mix3(mix3(base, STRIPE, bar * 0.85), WHITE, smoothstep(0.045, 0.032, tail.total - tail.s + n2 * 0.012))); }
  for (const [t, d, k, P] of [[foreA, m.foreA!, 0.075, TOES[0]!], [foreB, m.foreB!, 0.07, TOES[1]!], [hind, m.hind!, 0.055, TOES[2]!]] as const) {
    const bar = wave(t.s / 0.024 + n1 * 0.4, 0.34); put(w(d), mix3(mix3(base, STRIPE, bar * 0.7), WHITE, smoothstep(k, k - 0.016, t.total - t.s + n2 * 0.02)));
    // shaded clefts between the toes
    const e = sub(p, P[0]), dir = P[1], along = dot(e, dir), lat = dot(e, norm(cross(dir, [0, 1, 0]))) / 0.0067, near = smoothstep(-0.010, -0.001, along) * smoothstep(0.030, 0.018, Math.hypot(...e));
    const cleft = near * smoothstep(0.26, 0.05, Math.min(Math.abs(lat), Math.abs(lat - 1), Math.abs(lat + 1)));
    if (cleft > 0) { const z = w(d) * cleft * 5; put(z, [0.17, 0.12, 0.09]); }
  }
  { // face: M on the brow, liner running back from the eyes, white muzzle rising into a narrow blaze
    const q = toLocal(HEAD, p), x = Math.abs(q[0]) * 1000, y = q[1] * 1000, z = q[2] * 1000, wob = n2 * 5;
    let col = mix3(base, CREAM, 0.12), s = 0;
    const ln = (d: number, hw: number) => smoothstep(hw + 1.1, hw - 0.9, Math.abs(d));
    const top = smoothstep(8, 13, y + wob * 0.4);
    s = Math.max(s, ln(x - (4.6 + (z + 30) * 0.05) + wob * 0.3, 1.5) * top * smoothstep(-33, -26, z));
    s = Math.max(s, ln(x - (12.5 + (z + 30) * 0.10) + wob * 0.35, 2.1) * top);
    s = Math.max(s, ln(x - (21.5 + (z + 25) * 0.12) + wob * 0.4, 2.0) * top * smoothstep(-26, -20, z) );
    const side = smoothstep(24, 29, x);
    s = Math.max(s, ln(y - (3.5 - (z + 22) * 0.12) + wob * 0.4, 1.9) * side);
    s = Math.max(s, ln(y - (-10.5 - (z + 18) * 0.16) + wob * 0.5, 2.2) * side * smoothstep(-22, -12, z));
    s = Math.max(s, wave(z / 17 + n1 * 0.4, 0.34) * smoothstep(4, 14, z) * smoothstep(-6, 4, y));
    col = mix3(col, STRIPE, s * 0.84);
    // dark lid margin breaking up the seam of the closed eye
    const t = (x - 9.8) / 20.2, seam = y - (-2.6 + 8.2 * t - Math.sin(clamp(t) * Math.PI) * 4.6);
    const liner = smoothstep(2.3, 0.2, Math.abs(seam)) * smoothstep(-0.12, 0.08, t) * smoothstep(1.25, 0.95, t) * smoothstep(-14, -20, z);
    // pale spectacles above and below the lids
    const e = Math.hypot((x - EYE[0] * 1000) / 1.15, y - EYE[1] * 1000);
    col = mix3(col, CREAM, smoothstep(12.5, 8.5, e) * 0.55 * smoothstep(-12, -20, z));
    const blaze = smoothstep(1.5, -1.5, x - (y < -4 ? 21 : Math.max(0, 13 - (y + 4) * 1.15)) + wob * 0.6) * smoothstep(-15, -24, z + wob);
    const chin = smoothstep(-14, -19, y + wob * 0.6) * smoothstep(8, -6, z);
    col = mix3(col, WHITE, Math.max(blaze, chin));
    col = mix3(col, [0.055, 0.032, 0.020], liner * 0.8);
    put(w(m.head!), col);
  }
  return [acc[0] / tw, acc[1] / tw, acc[2] / tw];
}

export const COAT_MIN: V3 = [-0.236, -0.004, -0.204], COAT_SIZE: V3 = [0.440, 0.196, 0.408];
const DIM = [160, 72, 148] as const;

export function bakeCoat(): THREE.Data3DTexture {
  const [W, H, D] = DIM, sx = COAT_SIZE[0] / W, sy = COAT_SIZE[1] / H, sz = COAT_SIZE[2] / D, N = W * H * D;
  const dist = new Float32Array(N).fill(9), px = new Uint8Array(N * 4), rng = new Rng(77), white = new Float32Array(N), gx = new Float32Array(N * 3);
  const id = (i: number, j: number, k: number) => i + W * (j + H * k);
  const at = (i: number, j: number, k: number): V3 => [COAT_MIN[0] + (i + 0.5) * sx, COAT_MIN[1] + (j + 0.5) * sy, COAT_MIN[2] + (k + 0.5) * sz];
  for (let i = 0; i < N; i++) { white[i] = rng.next(); px[i * 4] = Math.sqrt(GINGER[0]) * 255; px[i * 4 + 1] = Math.sqrt(GINGER[1]) * 255; px[i * 4 + 2] = Math.sqrt(GINGER[2]) * 255; px[i * 4 + 3] = 128; }
  const near: number[] = [], band = 0.0043, half = 0.5 * Math.hypot(sx, sy, sz);
  const visit = (i: number, j: number, k: number, B: number) => { // sparse descent: 8, 4, 2, then voxels
    const p = at(i + B / 2 - 0.5, j + B / 2 - 0.5, k + B / 2 - 0.5), d = sdf(p);
    if (Math.abs(d) > half * (B === 1 ? 0 : B) + band) return;
    if (B > 1) { const h = B / 2; for (let c = 0; c < B; c += h) for (let b = 0; b < B; b += h) for (let a = 0; a < B; a += h) if (i + a < W && j + b < H && k + c < D) visit(i + a, j + b, k + c, h); return; }
    const o = id(i, j, k), m = evalParts(p), col = coat(p, m as unknown as Record<string, number>);
    for (let c = 0; c < 3; c++) px[o * 4 + c] = Math.sqrt(clamp(col[c]!)) * 255;
    dist[o] = d; gx.set(groomAt(p, null), o * 3); near.push(i, j, k);
  };
  for (let k = 0; k < D; k += 8) for (let j = 0; j < H; j += 8) for (let i = 0; i < W; i += 8) visit(i, j, k, 8);
  const df = (o: number, s: number) => { const a = dist[o + s]!, b = dist[o - s]!, c = dist[o]!; return a < 8 && b < 8 ? a - b : a < 8 ? 2 * (a - c) : b < 8 ? 2 * (c - b) : 0; };
  for (let q = 0; q < near.length; q += 3) {
    const o = id(near[q]!, near[q + 1]!, near[q + 2]!), n = norm([df(o, 1) / sx, df(o, W) / sy, df(o, W * H) / sz]), g: V3 = [gx[o * 3]!, gx[o * 3 + 1]!, gx[o * 3 + 2]!], k = dot(g, n);
    gx.set(norm([g[0] - n[0] * k, g[1] - n[1] * k, g[2] - n[2] * k]), o * 3);
  }
  for (let q = 0; q < near.length; q += 3) { // line integral convolution
    let s = 0, t = 0;
    for (const dir of [1, -1]) {
      let x = near[q]! + 0.5, y = near[q + 1]! + 0.5, z = near[q + 2]! + 0.5;
      for (let i = 0; i < 6; i++) {
        const o = id(x | 0, y | 0, z | 0); if (o < 0 || o >= N || Math.abs(dist[o]!) > band) break;
        if (i || dir > 0) { const w = 1 - i / 7; s += white[o]! * w; t += w; }
        x += gx[o * 3]! * dir; y += gx[o * 3 + 1]! * dir; z += gx[o * 3 + 2]! * dir;
      }
    }
    px[id(near[q]!, near[q + 1]!, near[q + 2]!) * 4 + 3] = clamp(0.5 + (s / Math.max(t, 1) - 0.5) * 2.4) * 255;
  }
  const t = new THREE.Data3DTexture(px, W, H, D);
  t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}
