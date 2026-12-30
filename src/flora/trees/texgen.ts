/** Fast tileable texture synthesis on the CPU: separable lattice noise, anisotropic cells, bark relief maps. */
import * as THREE from 'three/webgpu';
import { Rng } from '../../core/rng.ts';

export type Grid = Float32Array;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const sstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** One octave of tileable smooth noise, about -1..1, from a cx*cy random lattice (cubic B-spline, separable). */
export function lattice(w: number, h: number, cx: number, cy: number, rng: Rng): Grid {
  const src = new Float32Array(cx * cy), tmp = new Float32Array(w * cy), out = new Float32Array(w * h);
  for (let i = 0; i < src.length; i++) src[i] = (rng.next() * 2 - 1) * 1.9;
  const weights = (n: number, c: number) => {
    const idx = new Int32Array(n * 4), wt = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const p = (i / n) * c, k = Math.floor(p), f = p - k, g = 1 - f;
      for (let j = 0; j < 4; j++) idx[i * 4 + j] = (k + j - 1 + c) % c;
      wt[i * 4] = (g * g * g) / 6; wt[i * 4 + 1] = (3 * f * f * f - 6 * f * f + 4) / 6; wt[i * 4 + 2] = (3 * g * g * g - 6 * g * g + 4) / 6; wt[i * 4 + 3] = (f * f * f) / 6;
    }
    return { idx, wt };
  };
  const X = weights(w, cx), Y = weights(h, cy);
  for (let y = 0; y < cy; y++) for (let x = 0; x < w; x++) {
    const o = x * 4, r = y * cx;
    tmp[y * w + x] = src[r + X.idx[o]!]! * X.wt[o]! + src[r + X.idx[o + 1]!]! * X.wt[o + 1]! + src[r + X.idx[o + 2]!]! * X.wt[o + 2]! + src[r + X.idx[o + 3]!]! * X.wt[o + 3]!;
  }
  for (let y = 0; y < h; y++) {
    const o = y * 4, a = Y.idx[o]! * w, b = Y.idx[o + 1]! * w, c = Y.idx[o + 2]! * w, d = Y.idx[o + 3]! * w;
    const wa = Y.wt[o]!, wb = Y.wt[o + 1]!, wc = Y.wt[o + 2]!, wd = Y.wt[o + 3]!, r = y * w;
    for (let x = 0; x < w; x++) out[r + x] = tmp[a + x]! * wa + tmp[b + x]! * wb + tmp[c + x]! * wc + tmp[d + x]! * wd;
  }
  return out;
}
export function fbm(w: number, h: number, cx: number, cy: number, oct: number, rng: Rng, gain = 0.5): Grid {
  const out = new Float32Array(w * h);
  let a = 1, n = 0;
  for (let k = 0; k < oct; k++) {
    const l = lattice(w, h, Math.min(cx << k, w), Math.min(cy << k, h), rng);
    for (let i = 0; i < out.length; i++) out[i]! += l[i]! * a;
    n += a; a *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i]! /= n;
  return out;
}
export interface Cells { f1: Grid; edge: Grid; id: Grid; fx: Grid; fy: Grid }
/** Warped tileable cellular pattern. `edge` = F2-F1 (0 on borders); fx/fy offset to the cell centre. `ay` weighs vertical distance. */
export function cells(w: number, h: number, cx: number, cy: number, rng: Rng, warpX: Grid | null, warpY: Grid | null, amp: number, ay = 1, jitter = 0.9): Cells {
  const n = cx * cy, jx = new Float32Array(n), jy = new Float32Array(n), jd = new Float32Array(n);
  for (let i = 0; i < n; i++) { jx[i] = 0.5 + (rng.next() - 0.5) * jitter; jy[i] = 0.5 + (rng.next() - 0.5) * jitter; jd[i] = rng.next(); }
  const s = w * h, f1 = new Float32Array(s), edge = new Float32Array(s), id = new Float32Array(s), fx = new Float32Array(s), fy = new Float32Array(s);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const px = (x / w) * cx + (warpX ? warpX[i]! * amp : 0), py = (y / h) * cy + (warpY ? warpY[i]! * amp : 0), ix = Math.floor(px), iy = Math.floor(py);
    let a = 9, b = 9, k = 0, bx = 0, by = 0;
    for (let v = -1; v <= 1; v++) {
      const row = ((((iy + v) % cy) + cy) % cy) * cx;
      for (let u = -1; u <= 1; u++) {
        const c = row + ((((ix + u) % cx) + cx) % cx), dx = ix + u + jx[c]! - px, dy = (iy + v + jy[c]! - py) * ay, d = dx * dx + dy * dy;
        if (d < a) { b = a; a = d; k = c; bx = dx; by = dy; } else if (d < b) b = d;
      }
    }
    a = Math.sqrt(a); f1[i] = a; edge[i] = Math.sqrt(b) - a; id[i] = jd[k]!; fx[i] = bx; fy[i] = by;
  }
  return { f1, edge, id, fx, fy };
}

/** Relief map: RG tangent normal, B height 0..1, A species mask. Also keeps the height on the CPU for real displacement. */
export interface Relief { tex: THREE.DataTexture; height: Grid; w: number; h: number }
export function packRelief(height: Grid, mask: Grid, w: number, h: number, metresW: number, metresH: number, depth: number): Relief {
  const d = new Uint8Array(w * h * 4), kx = (depth * w) / (2 * metresW), ky = (depth * h) / (2 * metresH);
  for (let y = 0, i = 0; y < h; y++) {
    const up = ((y + 1) % h) * w, dn = ((y - 1 + h) % h) * w;
    for (let x = 0; x < w; x++, i++) {
      const r = y * w + ((x + 1) % w), l = y * w + ((x - 1 + w) % w);
      const nx = -(height[r]! - height[l]!) * kx, ny = -(height[up + x]! - height[dn + x]!) * ky, q = 1 / Math.sqrt(nx * nx + ny * ny + 1), o = i * 4;
      d[o] = (nx * q * 0.5 + 0.5) * 255 + 0.5; d[o + 1] = (ny * q * 0.5 + 0.5) * 255 + 0.5; d[o + 2] = clamp01(height[i]!) * 255; d[o + 3] = clamp01(mask[i]!) * 255;
    }
  }
  const tex = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 8; tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
  return { tex, height, w, h };
}
export function sampleRelief(r: Relief, u: number, v: number): number {
  const x = (u - Math.floor(u)) * r.w, y = (v - Math.floor(v)) * r.h, ix = Math.floor(x) % r.w, iy = Math.floor(y) % r.h, fx = x - Math.floor(x), fy = y - Math.floor(y);
  const a = iy * r.w, b = ((iy + 1) % r.h) * r.w, jx = (ix + 1) % r.w;
  return (r.height[a + ix]! * (1 - fx) + r.height[a + jx]! * fx) * (1 - fy) + (r.height[b + ix]! * (1 - fx) + r.height[b + jx]! * fx) * fy;
}
const once = <T>(f: () => T) => { let v: T | undefined; return () => (v ??= f()); };

/** Old oak: anastomosing vertical ridges between deep narrow fissures, broken by short cross-cracks, crumbly faces. 0.8 m tile. */
export const oakRelief = once(() => {
  const S = 512, rng = new Rng(11), n = S * S, wx = fbm(S, S, 6, 4, 4, rng, 0.6), wy = fbm(S, S, 5, 5, 3, rng);
  const warpX = new Float32Array(n); for (let i = 0; i < n; i++) warpX[i] = wx[i]! * 1.5;
  const big = cells(S, S, 17, 3, rng, warpX, wy, 0.62, 0.36, 1), fine = cells(S, S, 31, 7, rng, warpX, wy, 1.0, 0.4, 1), sub = cells(S, S, 20, 17, rng, wy, wx, 0.9, 1.1, 1);
  const grain = fbm(S, S, 72, 30, 2, rng, 0.8), crumb = fbm(S, S, 30, 16, 2, rng, 0.7), lump = fbm(S, S, 9, 5, 2, rng), speck = lattice(S, S, 190, 130, rng), hgt = new Float32Array(n), mask = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const cr = 0.55 - 2.2 * Math.abs(crumb[i]!), gr = 0.5 - 2 * Math.abs(grain[i]!); // creased, not billowy
    const rough = cr * 0.1 + grain[i]! * 0.12, ridge = 0.12 + 0.88 * sstep(0.02, 0.24, big.edge[i]! + rough * 0.4), split = sstep(-0.02, 0.16, fine.edge[i]! + rough * 0.5 + 0.02 + lump[i]! * 0.08), crack = sstep(-0.02, 0.07, sub.edge[i]! + rough * 0.8);
    const top = 0.66 + (big.id[i]! - 0.5) * 0.16 + (sub.id[i]! - 0.5) * 0.16 + lump[i]! * 0.08;
    hgt[i] = clamp01(0.03 + ridge * top * (0.45 + 0.55 * split) * (0.48 + 0.52 * crack) + cr * 0.12 * (0.3 + ridge) + gr * 0.1 * (0.5 + ridge) + speck[i]! * 0.11 * (0.4 + ridge));
    mask[i] = clamp01(0.45 + lump[i]! * 0.25 + (sub.id[i]! - 0.5) * 0.3 + cr * 0.24 + gr * 0.2 + speck[i]! * 0.34);
  }
  return packRelief(hgt, mask, S, S, 0.8, 0.8, 0.026);
});

/** Scots pine: broad jigsaw plates built from paper-thin flakes, dark cracks. */
export const pineRelief = once(() => {
  const S = 512, rng = new Rng(23), n = S * S, wx = fbm(S, S, 6, 5, 4, rng, 0.6), wy = fbm(S, S, 6, 5, 4, rng, 0.6);
  const p = cells(S, S, 8, 3, rng, wx, wy, 0.8, 0.5), q = cells(S, S, 19, 12, rng, wy, wx, 1.1, 0.8), lay = fbm(S, S, 8, 7, 4, rng, 0.6), grain = fbm(S, S, 60, 60, 2, rng);
  const hgt = new Float32Array(n), mask = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const plate = 0.1 + 0.9 * sstep(0.0, 0.16, p.edge[i]! + grain[i]! * 0.1), L = (lay[i]! * 0.5 + 0.5) * 6 + q.id[i]! * 1.6, k = Math.floor(L), f = L - k;
    const flake = (k + sstep(0.0, 0.18, f)) / 8;
    hgt[i] = clamp01(plate * (0.34 + flake * 0.66 + (p.id[i]! - 0.5) * 0.14) * (0.6 + 0.4 * sstep(-0.01, 0.1, q.edge[i]! + grain[i]! * 0.08)) + grain[i]! * 0.13);
    mask[i] = clamp01(((k * 0.37 + q.id[i]!) % 1) * 0.75 + (1 - sstep(0, 0.2, f)) * 0.25 + grain[i]! * 0.22);
  }
  return packRelief(hgt, mask, S, S, 0.7, 0.7, 0.018);
});

/** Birch: papery white sheets, horizontal lenticels, curled tears. Mask: 0 white, 1 black. */
export const birchRelief = once(() => {
  const S = 512, rng = new Rng(37), n = S * S, big = fbm(S, S, 3, 4, 4, rng), thin = fbm(S, S, 5, 70, 2, rng, 0.6), hgt = new Float32Array(n), mask = new Float32Array(n);
  for (let i = 0; i < n; i++) { hgt[i] = 0.5 + big[i]! * 0.1 + thin[i]! * 0.09; mask[i] = 0.08 + Math.max(0, thin[i]!) * 0.1 + Math.max(0, big[i]!) * 0.08; }
  const stamp = (cx: number, cy: number, rx: number, ry: number, f: (d: number, i: number, dx: number, dy: number) => void) => {
    for (let y = -Math.ceil(ry); y <= ry; y++) for (let x = -Math.ceil(rx); x <= rx; x++) {
      const d = Math.sqrt((x / rx) ** 2 + (y / ry) ** 2); if (d >= 1) continue;
      f(d, ((Math.floor(cy + y) + S) % S) * S + ((Math.floor(cx + x) + S * 2) % S), x / rx, y / ry);
    }
  };
  for (let k = 0; k < 430; k++) { // lenticels
    const long = rng.next() ** 2.4, rx = 5 + long * 58, ry = 1.1 + long * 2.4 + rng.next(), s = rng.range(0.45, 1);
    stamp(rng.range(0, S), rng.range(0, S), rx, ry, (d, i) => { const q = 1 - d * d; hgt[i] = hgt[i]! + q * 0.22 * s; mask[i] = Math.max(mask[i]!, q * s * 1.1); });
  }
  for (let k = 0; k < 17; k++) { // peeling edges: a step with a curled lip above a tan under-layer
    const cx = rng.range(0, S), cy = rng.range(0, S), rx = rng.range(30, 120), ry = rng.range(7, 26), ph = rng.next() * 6;
    stamp(cx, cy, rx, ry, (_d, i, dx, dy) => {
      const edge = dy * 1.5 + Math.sin(dx * 4 + ph) * 0.25 + 0.3 * dx * dx, lip = Math.exp(-(((edge + 0.35) / 0.16) ** 2)), under = sstep(-0.3, -0.05, edge) * sstep(1, 0.6, _d);
      hgt[i] = hgt[i]! + lip * 0.4 - under * 0.2; mask[i] = Math.max(mask[i]!, under * 0.3 + sstep(-0.32, -0.18, edge) * sstep(0.05, -0.15, edge) * 0.45);
    });
  }
  return packRelief(hgt, mask, S, S, 0.5, 0.5, 0.006);
});

/** Weathered bare wood: silvered fibres, drying checks, beetle holes. */
export const woodRelief = once(() => {
  const S = 512, rng = new Rng(53), n = S * S, w1 = fbm(S, S, 3, 2, 3, rng), w2 = fbm(S, S, 5, 3, 3, rng), fib = fbm(S, S, 90, 4, 2, rng, 0.7), broad = fbm(S, S, 14, 2, 3, rng);
  const w3 = fbm(S, S, 9, 5, 3, rng, 0.7), chk = cells(S, S, 13, 2, rng, w3, w2, 0.85, 0.22), hgt = new Float32Array(n), mask = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const crack = (1 - sstep(0.0, Math.max(0.012, 0.045 + 0.09 * w2[i]!), chk.edge[i]!)) * sstep(-0.35, 0.15, w1[i]!);
    hgt[i] = clamp01(0.62 + broad[i]! * 0.22 + fib[i]! * 0.13 - crack * 0.5); mask[i] = clamp01(0.5 + fib[i]! * 0.45 + broad[i]! * 0.3 - crack * 0.3);
  }
  for (let k = 0; k < 46; k++) {
    const cx = rng.range(3, S - 3), cy = rng.range(3, S - 3), r = rng.range(1.2, 2.8);
    for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (x * x + y * y < r * r) { const i = Math.floor(cy + y) * S + Math.floor(cx + x); hgt[i] = 0.05; mask[i] = 0; }
  }
  return packRelief(hgt, mask, S, S, 0.6, 0.6, 0.007);
});
