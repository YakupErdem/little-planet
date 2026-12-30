/** Stepping path of flat fieldstones bedded flush in the ground, moss filling the joints. World space, one mesh. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import { Rng } from '../../core/rng.ts';
import type { V3 } from '../../core/sphere.ts';
import { perlin, smoothstep } from '../../core/noise.ts';
import type { Geo } from '../../geo/builders.ts';
import { dress, lerp, loft, lump, mesh, solid, TAU } from './kit.ts';
import { frameAt, localGround, planetGround, type Ground } from './ground.ts';
import { stone } from './materials.ts';

interface Slab { s: number; o: number; a: number; b: number; yaw: number; seed: number }
export function createFootpath(path: V3[], seed: number, ground: Ground = planetGround(path)): THREE.Object3D {
  const rng = new Rng(seed * 131 + 7), L = ground.length, n = Math.max(16, Math.min(22, Math.round(L / 0.235))), S: Slab[] = [], parts: Geo[] = [];
  let side = rng.sign();
  for (let i = 0; i < n; i++) { const big = rng.next() < 0.3, a = big ? rng.range(0.24, 0.285) : rng.range(0.155, 0.225); side = -side; S.push({ s: ((i + 0.5) / n) * L + rng.range(-0.05, 0.05), o: big ? side * 0.05 : side * rng.range(0.13, 0.2), a, b: a * rng.range(0.66, 0.92), yaw: rng.range(-0.9, 0.9), seed: rng.next() * 40 }); }
  const rad = (q: Slab, an: number) => { const c = Math.cos(an - q.yaw), s = Math.sin(an - q.yaw); return 1 / Math.sqrt((c / q.a) ** 2 + (s / q.b) ** 2); };
  // settle neighbours apart until joints are 2-5 cm
  for (let k = 0; k < 160; k++) for (let i = 0; i < n; i++) for (let j = i + 1; j < Math.min(n, i + 5); j++) {
    const A = S[i]!, B = S[j]!, dx = B.s - A.s, dy = B.o - A.o, d = Math.hypot(dx, dy) || 1e-3, an = Math.atan2(dy, dx), gap = d - rad(A, an) - rad(B, an + Math.PI), want = 0.026;
    if (gap < want) { const m = (want - gap) * 0.3; A.s -= (dx / d) * m; A.o -= (dy / d) * m; B.s += (dx / d) * m; B.o += (dy / d) * m; }
    A.o *= 0.997; B.o *= 0.997; if (j === i + 1 && gap > 0.06) { A.s += (dx / d) * 0.004; B.s -= (dx / d) * 0.004; }
  }
  const lo = Math.min(...S.map((q) => q.s - q.a)), hi = Math.max(...S.map((q) => q.s + q.a)); for (const q of S) q.s = lerp(0.0, L, (q.s - lo) / (hi - lo));
  const place = (g: Geo, s: number, o: number, y: number, tilt: [number, number] = [0, 0]) => { // follow the slope under the stone, not the radial
    const c = ground.at(s, o), e = 0.12, p1 = ground.at(s + e, o).p, p0 = ground.at(s - e, o).p, q1 = ground.at(s, o + e).p, q0 = ground.at(s, o - e).p, t = p1.sub(p0).normalize(), u = q1.sub(q0), up = t.clone().cross(u); if (up.dot(c.up) < 0) up.negate(); up.normalize();
    c.up = up; c.t = t; c.side = t.clone().cross(up).multiplyScalar(ground.at(s, o).side.dot(t.clone().cross(up)) > 0 ? 1 : -1);
    return g.applyMatrix4(frameAt(c, y).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt[0], 0, tilt[1]))));
  };
  S.forEach((q, i) => {
    const M = 28, F: [number, number][] = [], nf = 5 + (i % 3); for (let f = 0; f < nf; f++) F.push([(f / nf) * TAU + rng.range(-0.32, 0.32), rng.range(0.78, 0.98)]);
    const out: number[] = []; for (let j = 0; j < M; j++) { const a = (j / M) * TAU; let r = 1.13; for (const [fa, fd] of F) { const c = Math.cos(a - fa); if (c > 0.1) { const v = fd / c; r = -Math.log(Math.exp(-r * 16) + Math.exp(-v * 16)) / 16; } } out.push(r * (1 + 0.035 * perlin(Math.cos(a) * 3 + q.seed, Math.sin(a) * 3, 1) + 0.022 * perlin(Math.cos(a) * 8, Math.sin(a) * 8, q.seed))); }
    const proud = rng.range(0.012, 0.028), rings: number[][] = [], cy = Math.cos(q.yaw), sy = Math.sin(q.yaw), er = rng.range(0.7, 1.3);
    const ring = (k: number, inset: number, y: number) => { const a: number[] = []; for (let j = 0; j < M; j++) { const an = (j / M) * TAU, r = out[j]! * k, x0 = Math.cos(an) * r, z0 = Math.sin(an) * r, len = Math.hypot(x0 * q.a, z0 * q.b) || 1, f = Math.max(0.02, (len - inset * (1 + 0.6 * perlin(an * 2, q.seed, 3))) / len), x = x0 * q.a * f, z = z0 * q.b * f; a.push(x * cy - z * sy, y + 0.0055 * perlin(x * 7 + q.seed, z * 7, 2) * (y > 0 ? 1 : 0) + 0.0025 * perlin(x * 24, z * 24, q.seed) * (y > 0 ? 1 : 0), x * sy + z * cy); } rings.push(a); };
    ring(0.97, 0, -0.07); ring(1.01, 0, -0.03); ring(1.01, 0, -0.004); ring(1, 0.0015 * er, proud * 0.38); ring(1, 0.005 * er, proud * 0.72); ring(1, 0.0115 * er, proud * 0.93); ring(1, 0.021 * er, proud);
    for (const k of [0.8, 0.62, 0.42, 0.22]) ring(k, 0.01, proud - 0.0035 * (1 - k)); ring(0.04, 0, proud - 0.004);
    const g = solid(loft(rings, { capEnd: true })), rr = rng.next();
    dress(g, [1, 1, 1], (p) => { const e = smoothstep(proud * 0.62, 0, p.y), a = Math.atan2(p.z, p.x), rim = p.y > proud * 0.6 && p.y < proud * 0.97 ? 0.6 : 0, d = Math.hypot(p.x / q.a, p.z / q.b); return [rim * (0.5 + 0.5 * perlin(a * 2, q.seed, 1)), Math.min(1, e * 0.95 + 0.34 * smoothstep(0.6, 1, d) + 0.2 * Math.max(0, perlin(a, q.seed, 6))), rr, 0]; });
    parts.push(place(g, q.s, q.o, 0, [rng.range(-0.022, 0.022), rng.range(-0.022, 0.022)]));
    // moss cushions hugging this stone
    for (let m = 0, c = rng.int(2, 5); m < c; m++) {
      const an = rng.next() * TAU, j = Math.round((an / TAU) * M) % M, r = out[j]! + 0.02, x0 = Math.cos(an) * r * q.a, z0 = Math.sin(an) * r * q.b, w = rng.range(0.016, 0.04), hh = rng.range(0.007, 0.015), lg = lump([w * rng.range(1, 2.1), hh, w], rng.next() * 30, 0.35, 2.4, 1); lg.rotateY(-an - q.yaw + Math.PI / 2);
      parts.push(place(dress(solid(lg), [1, 1, 1], [0, 0.6, rng.next(), 1]), q.s + x0 * cy - z0 * sy, q.o + (x0 * sy + z0 * cy), 0.001));
    }
  });
  const o = mesh(parts, stone()); o.name = 'footpath'; return o;
}
export const createFootpathSample = (): Asset => ({ object: createFootpath([], 3, localGround(4.6)) });
