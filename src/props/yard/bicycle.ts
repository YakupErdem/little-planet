/**
 * 1950s step-through roadster, gone to rust, propped against a wall.
 * Modelled upright in "bike space" (x forward, y up, z toward the drive side), then dropped onto its flat rear tyre,
 * turned so the drive side faces -Z, and leaned 9 degrees toward +Z.
 */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import { Rng } from '../../core/rng.ts';
import { perlin, smoothstep } from '../../core/noise.ts';
import { at, toCreasedNormals, type Geo, type P3, type P4 } from '../../geo/builders.ts';
import { dress, helix, lerp, loft, mesh, pipe, rgb, rrect, sheet, span, strap, TAU, turn, type RGB } from './kit.ts';
import { matte, steel } from './materials.ts';

const R = 0.356, LEAN = (9 * Math.PI) / 180, FLAT = 0.021;
const REAR: P3 = [-0.56, R, 0], FRONT: P3 = [0.56, R, 0], BB: P3 = [-0.105, 0.286, 0];
const AX = [-0.3746, 0.9272] as const, A0 = [0.4997, 0.3316] as const; // steering axis direction and foot
const ax = (s: number, off = 0, z = 0): P3 => [A0[0] + AX[0] * s + AX[1] * off, A0[1] + AX[1] * s - AX[0] * off, z];
const seat = (s: number, z = 0): P3 => [BB[0] + AX[0] * s, BB[1] + AX[1] * s, z];

const PAINT = rgb(0x54777a), CREAM = rgb(0xcfc6ac), CHROME: RGB = [1.05, 1.03, 1], IRON: RGB = [0.62, 0.6, 0.58], BRASS: RGB = [0.95, 0.72, 0.4];
const RUBBER = rgb(0x262422), LEATHER = rgb(0x5a3721), WICKER = rgb(0xa07d4c);

export function createBicycle(): Asset {
  const rng = new Rng(1953), metal: Geo[] = [], soft: Geo[] = [], fMetal: Geo[] = [], fSoft: Geo[] = [], wires: Geo[] = [], fWires: Geo[] = [];
  const low = (y: number) => 0.75 * (1 - smoothstep(0.05, 0.5, y));
  const painted = (g: Geo, wear = 0.15, c: RGB = PAINT) => { const r = rng.next(); return dress(g, c, (p): P4 => [wear, low(p.y) * 0.7, r, 1]); };
  const bare = (g: Geo, c: RGB = CHROME, wear = 0, dirt = 0) => { const r = rng.next(); return dress(g, c, (p): P4 => [wear, Math.min(1, dirt + low(p.y) * 0.5), r, 0]); };
  const mat = (g: Geo, c: RGB, gloss = 0.1, wear = 0, dirt = 0) => dress(g, c, [wear, dirt, rng.next(), gloss]);

  /** Brazed lug: a sleeve whose ends are cut to points, slightly proud of the tube. */
  const lug = (a: P3, b: P3, r: number, len: number) => {
    const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A).normalize(), rings: number[][] = [], M = 16;
    const F = new THREE.Vector3(0, 0, 1), S = D.clone().cross(F).normalize(), F2 = S.clone().cross(D);
    for (const [t, k, scal] of [[-0.012, 1, 0], [len * 0.55, 1, 0.3], [len * 0.96, 1, 1], [len, 0.55, 1], [len, 0, 1]] as const) {
      const ring: number[] = [];
      for (let j = 0; j < M; j++) { const an = (j / M) * TAU, rr = r + 0.0022 * k, l = t + scal * 0.011 * Math.cos(an * 2), q = S.clone().multiplyScalar(Math.cos(an) * rr).addScaledVector(F2, Math.sin(an) * rr).addScaledVector(D, l).add(A); ring.push(q.x, q.y, q.z); }
      rings.push(ring);
    }
    return painted(loft(rings, { capStart: true }), 0.55);
  };

  // ---- frame -------------------------------------------------------------------------------------------
  const h0 = ax(0.415), h1 = ax(0.602), dl = ax(0.44), ul = ax(0.578), ulug = seat(0.225), top = seat(0.53);
  const loop: P3[] = [ul, [0.2, 0.785, 0], [0.09, 0.665, 0], [-0.04, 0.555, 0], ulug];
  metal.push(painted(pipe([h0, h1], 0.0178, { radial: 18, segs: 2 })), painted(pipe([dl, BB], 0.0143, { radial: 14, segs: 2 })), painted(pipe(loop, 0.0127, { radial: 14, segs: 22 })), painted(pipe([BB, top], 0.0143, { radial: 14, segs: 2 })));
  metal.push(lug(dl, BB, 0.0143, 0.045), lug(BB, dl, 0.0143, 0.04), lug(BB, top, 0.0143, 0.042), lug(ul, loop[1]!, 0.0127, 0.04), lug(ulug, loop[3]!, 0.0127, 0.032), lug(seat(0.5), seat(0.6), 0.0143, 0.03));
  metal.push(painted(at(turn([[0.0205, -0.034], [0.0215, -0.032], [0.0215, 0.032], [0.0205, 0.034], [0.012, 0.035]], 20), [BB[0], BB[1], 0], [Math.PI / 2, 0, 0]), 0.4));
  for (const [s, r] of [[0.408, 0.0225], [0.609, 0.0225], [0.42, 0.0205], [0.597, 0.0205]] as const) metal.push(bare(span(turn([[0.008, -0.006], [r - 0.002, -0.006], [r, -0.003], [r, 0.003], [r - 0.002, 0.006], [0.008, 0.006]], 20), ax(s), ax(s + 1)), CHROME, 0.2, 0.3));
  for (const z of [-1, 1]) {
    metal.push(painted(pipe([[BB[0] - 0.012, BB[1] + 0.003, z * 0.026], [-0.24, 0.306, z * 0.037], [-0.42, 0.333, z * 0.052], [-0.545, 0.354, z * 0.058]], (t) => lerp(0.0105, 0.007, t), { radial: 10, segs: 10 })));
    metal.push(painted(pipe([[top[0] + 0.004, top[1] - 0.012, z * 0.016], [-0.38, 0.65, z * 0.034], [-0.5, 0.45, z * 0.054], [-0.552, 0.366, z * 0.058]], (t) => lerp(0.0078, 0.0062, t), { radial: 9, segs: 10 })));
    metal.push(painted(at(turn([[0, -0.0025], [0.017, -0.0025], [0.0185, -0.001], [0.0185, 0.001], [0.017, 0.0025], [0, 0.0025]], 14), [-0.556, R, z * 0.059], [Math.PI / 2, 0, 0]), 0.5));
    metal.push(bare(at(turn([[0, 0], [0.0095, 0], [0.0095, 0.008], [0.0055, 0.0085], [0.0052, 0.016], [0, 0.017]], 6, 0.3), [REAR[0], R, z * 0.062], [z * Math.PI / 2, 0, 0]), IRON, 0.3, 0.3));
  }
  metal.push(bare(pipe([seat(0.5), seat(0.648)], 0.0127, { radial: 14, segs: 2 }), CHROME));

  // ---- wheels ------------------------------------------------------------------------------------------
  const wheel = (c: P3, M: Geo[], S: Geo[], W: Geo[], flat: number, spin: number) => {
    const N = 72, put = (g: Geo) => at(g, c), rim: number[][] = [], tyre: number[][] = [], floor = R - flat;
    // Westwood rim: rolled edges with a shallow valley between them
    const prof = [[0.3125, 0], [0.313, 0.006], [0.3105, 0.011], [0.312, 0.0155], [0.3165, 0.0175], [0.3205, 0.0165], [0.3205, 0.0135], [0.3165, 0.0125], [0.3165, -0.0125], [0.3205, -0.0135], [0.3205, -0.0165], [0.3165, -0.0175], [0.312, -0.0155], [0.3105, -0.011], [0.313, -0.006]] as const;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * TAU, ca = Math.cos(a), sa = Math.sin(a), wob = 0.0012 * Math.sin(a * 2 + spin);
      rim.push(prof.flatMap(([r, z]) => [ca * r, sa * r, z + wob]));
      const ring: number[] = [], limit = sa < 0 ? (floor - 0.0005) / -sa : 9;
      for (let j = 0; j < 14; j++) {
        const f = (j / 14) * TAU, tread = Math.cos(f) > 0.55 ? 0.0011 * (Math.sin(f * 21) > 0 ? 1 : 0) * (i % 2 ? 1 : 0.2) : 0;
        let rr = 0.3372 + Math.cos(f) * (0.0188 + tread), z = Math.sin(f) * 0.0182 + wob; rr += flat ? 0.0008 * perlin(a * 4, f, 2) : 0;
        if (limit < R + 0.002) { const q = Math.max(0.08, (limit - 0.3185) / (R - 0.3185)); if (rr > 0.3185) rr = 0.3185 + (rr - 0.3185) * q; z = z * (1 + (1 - q) * 0.62) + (1 - q) * 0.004; }
        else if (flat) z *= 1 - 0.05 * smoothstep(0, 1, sa);
        ring.push(ca * rr, sa * rr, z);
      }
      tyre.push(ring);
    }
    M.push(bare(put(loft(rim)), CHROME, 0.1, 0.12));
    S.push(dress(put(loft(tyre)), (p) => { const d = Math.hypot(p.x - c[0], p.y - c[1]); const k = smoothstep(0.35, 0.357, d); return [lerp(RUBBER[0], 0.058, k), lerp(RUBBER[1], 0.052, k), lerp(RUBBER[2], 0.045, k)]; }, (p) => [0.1, 0.12 + 0.55 * low(p.y), 0.4, 0.2]));
    // 36 spokes laced three-cross, alternating flanges, brass nipples
    for (let i = 0; i < 36; i++) {
      const a = ((i + 0.5) / 36) * TAU + spin, side = i % 2 ? 1 : -1, dir = Math.floor(i / 2) % 2 ? 1 : -1, b = a + dir * 1.05, zf = side * (0.0295 + dir * 0.0014);
      const p1: P3 = [Math.cos(b) * 0.0205, Math.sin(b) * 0.0205, zf], p2: P3 = [Math.cos(a) * 0.3115, Math.sin(a) * 0.3115, side * 0.0025];
      if (i === 23) { W.push(bare(put(pipe([p1, [lerp(p1[0], p2[0], 0.5) + 0.01, lerp(p1[1], p2[1], 0.5) + 0.012, lerp(p1[2], p2[2], 0.5) + 0.014], [p2[0] * 0.93, p2[1] * 0.93, 0.03]], 0.0011, { radial: 4, segs: 7, caps: false })), IRON)); continue; }
      W.push(bare(put(pipe([p1, p2], 0.00115, { radial: 4, caps: false })), IRON));
      const n: P3 = [lerp(p1[0], p2[0], 0.955), lerp(p1[1], p2[1], 0.955), lerp(p1[2], p2[2], 0.955)]; W.push(bare(put(pipe([n, p2], 0.0021, { radial: 5, caps: false })), BRASS));
    }
    M.push(bare(put(at(turn([[0.004, -0.05], [0.0075, -0.05], [0.0075, -0.036], [0.013, -0.036], [0.0145, -0.033], [0.0245, -0.0325], [0.0255, -0.031], [0.0245, -0.0285], [0.0145, -0.027], [0.0125, -0.02], [0.0125, 0.02], [0.0145, 0.027], [0.0245, 0.0285], [0.0255, 0.031], [0.0245, 0.0325], [0.0145, 0.033], [0.013, 0.036], [0.0075, 0.036], [0.0075, 0.05], [0.004, 0.05]], 20), [0, 0, 0], [Math.PI / 2, 0, 0])), CHROME, 0.15, 0.45));
  };
  wheel(REAR, metal, soft, wires, FLAT, 0.3); wheel(FRONT, fMetal, fSoft, fWires, 0, 1.1);

  // ---- mudguards ---------------------------------------------------------------------------------------
  const guard = (c: P3, a0: number, a1: number, dentAt: number, tail: boolean) => {
    const rings: number[][] = [], n = 46, wd = 0.0285;
    for (let i = -1; i <= n + 1; i++) {
      const t = Math.min(1, Math.max(0, i / n)), a = lerp(a0, a1, t), end = i < 0 || i > n ? 0.35 : 1, ring: number[] = [], lay = [1, -1] as const;
      for (const l of lay) for (let q = 0; q <= 6; q++) {
        const s = (l > 0 ? q : 6 - q) / 3 - 1; // -1..1 across
        const taper = 1 - 0.22 * smoothstep(0.93, 1, t) - 0.22 * smoothstep(0.07, 0, t), z = s * wd * taper;
        let r = 0.3745 + 0.0135 * (1 - s * s) + (Math.abs(s) < 0.15 ? 0.0022 : 0) + (l > 0 ? 0.0006 : -0.0006) * end;
        const dn = Math.exp(-(((t - dentAt) / 0.035) ** 2)) * smoothstep(-0.9, 0.5, s); r -= dn * 0.0125; r += 0.0011 * perlin(t * 14, s, a0);
        ring.push(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, z + dn * 0.004);
      }
      rings.push(ring);
    }
    const g = loft(rings, { capStart: true, capEnd: true }), rr = rng.next();
    return dress(g, (p) => { const a = Math.atan2(p.y - c[1], p.x - c[0]), aa = a < -Math.PI / 2 ? a + TAU : a; return tail && aa > 2.94 ? CREAM : PAINT; },
      (p) => { const s = Math.abs(p.z) / wd, inner = Math.hypot(p.x - c[0], p.y - c[1]) < 0.3752 + 0.0135 * (1 - s * s) ? 0.35 : 0; return [s > 0.93 ? 0.8 : 0.1, inner + 0.6 * low(p.y), rr, 1]; });
  };
  metal.push(guard(REAR, -0.33, 3.62, 0.62, true)); fMetal.push(guard(FRONT, 0.42, 3.78, 0.2, false));
  for (const z of [-1, 1]) {
    for (const a of [2.35, 3.05]) metal.push(bare(pipe([[REAR[0], R, z * 0.066], [REAR[0] + Math.cos(a) * 0.36, R + Math.sin(a) * 0.36, z * 0.034], [REAR[0] + Math.cos(a) * 0.379, R + Math.sin(a) * 0.379, z * 0.025]], 0.0021, { radial: 5, segs: 6 }), IRON, 0, 0.2));
    fMetal.push(bare(pipe([[FRONT[0], R, z * 0.064], [FRONT[0] + Math.cos(3.3) * 0.36, R + Math.sin(3.3) * 0.36, z * 0.034], [FRONT[0] + Math.cos(3.3) * 0.379, R + Math.sin(3.3) * 0.379, z * 0.025]], 0.0021, { radial: 5, segs: 6 }), IRON, 0, 0.2));
  }
  soft.push(mat(at(turn([[0, 0], [0.019, 0], [0.0205, 0.003], [0.019, 0.009], [0.012, 0.0125], [0, 0.0135]], 16), [REAR[0] + Math.cos(3.2) * 0.389, R + Math.sin(3.2) * 0.389, 0], [0, 0, Math.PI / 2 + 0.06]), [0.28, 0.018, 0.012], 0.85));

  // ---- drivetrain --------------------------------------------------------------------------------------
  const CZ = 0.046, rc = 0.093, rs = 0.0368, ring = new THREE.Shape();
  for (let i = 0; i < 46 * 4; i++) { const a = (i / 184) * TAU, r = rc + [-0.0035, -0.0012, 0.0036, -0.0012][i % 4]!; if (i) ring.lineTo(Math.cos(a) * r, Math.sin(a) * r); else ring.moveTo(r, 0); }
  for (let i = 0; i < 5; i++) { // five petals around a five-arm spider
    const h = new THREE.Path(), a = (i / 5) * TAU + 0.3, w = 0.47; const P = (r: number, b: number) => [Math.cos(a + b) * r, Math.sin(a + b) * r] as const;
    h.moveTo(...P(0.032, 0)); for (let q = 1; q < 26; q++) { const c = (q / 26) * TAU, rr = 0.0565 - 0.0245 * Math.cos(c), wd = w * (0.35 + 0.65 * smoothstep(0.032, 0.066, rr)); h.lineTo(...P(rr, wd * Math.sign(Math.sin(c)) * Math.abs(Math.sin(c)) ** 0.62)); } h.closePath(); ring.holes.push(h);
  }
  const flatShape = (s: THREE.Shape, d: number) => { const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 8 }); g.translate(0, 0, -d / 2); return toCreasedNormals(g, 0.5); };
  metal.push(bare(at(flatShape(ring, 0.0028), [BB[0], BB[1], CZ]), IRON, 0.25, 0.25));
  const cog = new THREE.Shape(); for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU, r = rs + [-0.003, -0.001, 0.0034, -0.001][i % 4]!; if (i) cog.lineTo(Math.cos(a) * r, Math.sin(a) * r); else cog.moveTo(r, 0); }
  metal.push(bare(at(flatShape(cog, 0.0028), [REAR[0], R, CZ]), IRON, 0.2, 0.6), bare(at(turn([[0.01, -0.014], [0.022, -0.014], [0.0235, 0], [0.021, 0.006], [0.01, 0.007]], 16), [REAR[0], R, CZ], [Math.PI / 2, 0, 0]), IRON, 0, 0.6));
  { // roller chain: arcs on both sprockets, taut above, slack below
    const dx = REAR[0] - BB[0], dy = R - BB[1], d = Math.hypot(dx, dy), th = Math.atan2(dy, dx), off = Math.acos((rc - rs) / d), path: [number, number][] = [];
    const up = th - off, dn = th + off;
    const rem = (c: P3, r: number, a: number): [number, number] => [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r];
    const t1 = rem(REAR, rs, up), t2 = rem(BB, rc, up), b1 = rem(BB, rc, dn), b2 = rem(REAR, rs, dn);
    for (let i = 0; i < 24; i++) path.push([lerp(t1[0], t2[0], i / 24), lerp(t1[1], t2[1], i / 24) - 0.003 * Math.sin((i / 24) * Math.PI)]);
    for (let i = 0; i < 40; i++) path.push(rem(BB, rc, up + (dn - TAU - up) * (i / 40)));
    for (let i = 0; i < 24; i++) path.push([lerp(b1[0], b2[0], i / 24), lerp(b1[1], b2[1], i / 24) - 0.017 * Math.sin((i / 24) * Math.PI)]);
    for (let i = 0; i <= 24; i++) path.push(rem(REAR, rs, dn + (up - dn) * (i / 24)));
    const acc = [0]; for (let i = 1; i < path.length; i++) acc.push(acc[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]));
    const L = acc[acc.length - 1]!, n = Math.round(L / 0.0127 / 2) * 2; let k = 0;
    const P = (s: number): P3 => { s = Math.min(s, L - 1e-6); while (k > 0 && acc[k]! > s) k--; while (acc[k + 1]! < s) k++; const f = (s - acc[k]!) / (acc[k + 1]! - acc[k]!); return [lerp(path[k]![0], path[k + 1]![0], f), lerp(path[k]![1], path[k + 1]![1], f), CZ]; };
    for (let i = 0; i < n; i++) {
      const a = P((i / n) * L), b = P(((i + 1) / n) * L), an = Math.atan2(b[1] - a[1], b[0] - a[0]), out = i % 2, len = 0.0127, z = out ? 0.0042 : 0.0028;
      for (const s of [-1, 1]) { const o: number[][] = [[], []]; for (let j = 0; j < 8; j++) { const q = (j / 8) * TAU + TAU / 16, x = Math.cos(q) * 0.0042 + (Math.cos(q) > 0 ? len : 0), y = Math.sin(q) * 0.0044; for (const e of [0, 1]) o[e]!.push(x, y, (e - 0.5) * 0.0011); }
        metal.push(bare(at(loft(o, { capStart: true, capEnd: true }), [a[0], a[1], CZ + s * z], [0, 0, an]), IRON, 0.1, 0.35)); }
      metal.push(bare(at(pipe([[0, 0, -0.0052], [0, 0, 0.0052]], 0.0036, { radial: 6, round: 0 }), a), IRON, 0.1, 0.5));
    }
  }
  const crank = (ang: number, side: number) => {
    const e: P3 = [BB[0] + Math.cos(ang) * 0.17, BB[1] + Math.sin(ang) * 0.17, side * 0.072], s: P3 = [BB[0], BB[1], side * 0.058];
    metal.push(bare(pipe([s, [lerp(s[0], e[0], 0.5), lerp(s[1], e[1], 0.5), side * 0.066], e], (t) => lerp(0.0112, 0.0082, t) * (t < 0.06 || t > 0.95 ? 1.25 : 1), { radial: 12, segs: 18, flat: 0.72 }), CHROME, 0.2, 0.15));
    metal.push(bare(at(turn([[0, -0.012], [0.0165, -0.012], [0.018, -0.01], [0.018, 0.01], [0.0165, 0.012], [0, 0.012]], 18), s, [Math.PI / 2, 0, 0]), CHROME, 0.2, 0.3));
    metal.push(bare(pipe([[s[0] + 0.02 * Math.sin(ang), s[1] - 0.02 * Math.cos(ang), s[2]], [s[0] - 0.022 * Math.sin(ang), s[1] + 0.022 * Math.cos(ang), s[2]]], 0.0045, { radial: 8 }), IRON, 0.1, 0.2)); // cotter pin
    const tilt = 0.18 * side, ct = Math.cos(tilt), st = Math.sin(tilt), z0 = side * 0.083, z1 = side * 0.178;
    metal.push(bare(pipe([[e[0], e[1], side * 0.06], [e[0], e[1], z1]], 0.0045, { radial: 8 }), IRON, 0, 0.3));
    for (const z of [z0, z1]) metal.push(bare(at(pipe([[-0.036, 0, 0], [0.036, 0, 0]], 0.012, { radial: 10, flat: 0.16, segs: 4 }), [e[0], e[1], z], [0, 0, tilt]), IRON, 0.2, 0.3));
    for (const o of [-0.026, 0.026]) { const rings: number[][] = []; for (let i = 0; i <= 12; i++) { const t = i / 12, z = lerp(z0 + side * 0.003, z1 - side * 0.003, t), sc = 1 - (i % 2) * 0.09 - (o > 0 ? 0.12 : 0.04) * Math.sin(t * Math.PI); rings.push(rrect(0.024 * sc, 0.021 * sc, 0.005, 2, 0).flatMap(([x, y]) => [e[0] + (x + o) * ct - y * st, e[1] + (x + o) * st + y * ct, z])); } soft.push(mat(loft(rings, { capStart: true, capEnd: true, crease: 0.7 }), RUBBER, 0.15, 0.3, 0.45)); }
  };
  crank(-0.5, 1); crank(-0.5 + Math.PI, -1);

  // ---- saddle ------------------------------------------------------------------------------------------
  {
    const x0 = -0.2, x1 = -0.476, top = (u: number, t: number): P3 => {
      const q = u * 2 - 1, au = Math.abs(q), back = smoothstep(0.86, 1, t), nose = smoothstep(0.1, 0, t), x = lerp(x0, x1, Math.sin((t * Math.PI) / 2) ** 1.05) - back * au * au * 0.006;
      const w = (0.0185 + 0.082 * smoothstep(0.3, 0.86, t)) * (1 - nose * nose * 0.45) * (1 - back * back * 0.1), drop = lerp(0.047, 0.034, smoothstep(0.2, 0.8, t)) * (1 - nose * 0.25);
      const y = 0.95 - 0.011 * Math.sin(t * Math.PI * 0.9) + 0.013 * smoothstep(0.5, 0.95, t) - back * back * 0.012 - nose * nose * 0.03;
      const fa = Math.min(1, au / 0.72), side = Math.max(0, (au - 0.6) / 0.4); // crown, then a rounded shoulder into the skirt
      return [x, y - 0.013 * fa ** 4 - (drop - 0.013) * side ** 1.5 + 0.0016 * perlin(x * 26, q * 3, 4) - 0.003 * Math.exp(-((q / 0.14) ** 2)) * smoothstep(0.3, 0.6, t), Math.sign(q) * w * Math.min(1, 1.02 * Math.sin(Math.min(1, au / 0.86) * Math.PI / 2)) * (1 - 0.05 * side)];
    };
    const g = sheet(top, 22, 26, 0.0042, 1.1, true);
    soft.push(dress(g, (p, no) => { const c = perlin(p.x * 45, p.y * 40, p.z * 60), v = (0.62 + 0.5 * smoothstep(0.92, 0.955, p.y)) * (c > 0.3 ? 0.72 : 1) * (no.y < -0.3 ? 0.6 : 1); return [LEATHER[0] * v, LEATHER[1] * v, LEATHER[2] * v]; }, (_p, no) => [no.y > 0.8 ? 0.35 : 0.05, no.y < -0.3 ? 0.7 : 0.04, 0.3, 0.72]));
    for (const u of [0.2, 0.32, 0.44, 0.56, 0.68, 0.8]) { const a = top(u, 0.955), b = top(u, 0.99), d = Math.atan2(b[1] - a[1], a[0] - b[0]); metal.push(bare(at(turn([[0, -0.001], [0.0062, -0.0006], [0.005, 0.0014], [0, 0.002]], 9), a, [0, 0, -d]), BRASS, 0.3)); }
    { const a = top(0.5, 0.045); metal.push(bare(at(turn([[0, -0.001], [0.0062, -0.0006], [0.005, 0.0014], [0, 0.002]], 9), a, [0, 0, -0.35]), BRASS, 0.3)); }
    const [px, py] = seat(0.63);
    for (const z of [-1, 1]) {
      metal.push(bare(pipe(helix([-0.443, 0.876, z * 0.052], [-0.443, 0.931, z * 0.052], (t) => 0.0155 + 0.0015 * Math.sin(t * Math.PI), 4.6, 10), 0.0028, { radial: 5, segs: 40 }), CHROME, 0, 0.15));
      metal.push(bare(pipe([[-0.443, 0.874, z * 0.052], [-0.39, 0.872, z * 0.04], [px, py + 0.012, z * 0.022], [-0.28, 0.89, z * 0.017], [-0.222, 0.925, z * 0.009], [-0.212, 0.941, 0]], 0.0036, { radial: 6, segs: 20 }), CHROME, 0, 0.2));
    }
    metal.push(bare(pipe([[px, py + 0.012, -0.031], [px, py + 0.012, 0.031]], 0.0085, { radial: 10 }), CHROME, 0.3, 0.2), bare(pipe([[-0.443, 0.934, -0.068], [-0.449, 0.938, 0], [-0.443, 0.934, 0.068]], 0.004, { radial: 6, segs: 8 }), CHROME, 0, 0.2));
  }

  // ---- rear carrier ------------------------------------------------------------------------------------
  {
    const y = 0.757, W = 0.058;
    metal.push(bare(pipe([[-0.375, y - 0.012, -0.02], [-0.4, y, -W * 0.9], [-0.55, y, -W], [-0.71, y, -W], [-0.745, y + 0.004, 0], [-0.71, y, W], [-0.55, y, W], [-0.4, y, W * 0.9], [-0.375, y - 0.012, 0.02]], 0.0052, { radial: 8, segs: 40 }), CHROME, 0.2, 0.05));
    for (const x of [-0.45, -0.54, -0.63]) metal.push(bare(pipe([[x, y, -W], [x, y + 0.002, 0], [x, y, W]], 0.0042, { radial: 7, segs: 4 }), CHROME, 0.2, 0.05));
    for (const z of [-1, 1]) { metal.push(bare(pipe([[-0.655, y, z * W], [-0.645, 0.62, z * 0.064], [REAR[0] - 0.004, R + 0.012, z * 0.069]], 0.0046, { radial: 7, segs: 10 }), CHROME, 0.1, 0.05), bare(pipe([[-0.375, y - 0.012, z * 0.02], [-0.33, 0.752, z * 0.014]], 0.0048, { radial: 7 }), CHROME, 0.1)); }
    metal.push(bare(pipe([[-0.445, y + 0.012, -0.03], [-0.6, y + 0.016, -0.032], [-0.685, y + 0.012, -0.02], [-0.69, y + 0.012, 0.02], [-0.6, y + 0.016, 0.032], [-0.445, y + 0.012, 0.03]], 0.0026, { radial: 6, segs: 24 }), IRON, 0.1), bare(pipe(helix([-0.445, y + 0.012, -0.046], [-0.445, y + 0.012, 0.046], 0.0075, 13, 7), 0.0017, { radial: 4, segs: 91 }), IRON, 0.1, 0.2));
  }

  // ---- fork, bars, bell, brake rods (turn with the steering) ----------------------------------------------
  for (const z of [-1, 1]) fMetal.push(painted(pipe([ax(0.4, 0, z * 0.0365), ax(0.26, 0, z * 0.041), ax(0.13, 0.012, z * 0.045), [FRONT[0] - 0.004, R + 0.004, z * 0.05]], (t) => lerp(0.0118, 0.0068, t), { radial: 10, segs: 14, flat: 0.85 })));
  fMetal.push(painted(pipe([ax(0.402, 0, -0.04), ax(0.407, 0, 0), ax(0.402, 0, 0.04)], (t) => 0.0125 + 0.004 * Math.sin(t * Math.PI), { radial: 12, segs: 8, round: 0.6 }), 0.5));
  for (const z of [-1, 1]) { fMetal.push(painted(at(turn([[0, -0.0025], [0.0155, -0.0025], [0.017, 0], [0.0155, 0.0025], [0, 0.0025]], 14), [FRONT[0], R, z * 0.051], [Math.PI / 2, 0, 0]), 0.5), bare(at(turn([[0, 0], [0.009, 0], [0.009, 0.008], [0.005, 0.0085], [0.005, 0.015], [0, 0.016]], 6, 0.3), [FRONT[0], R, z * 0.0535], [z * Math.PI / 2, 0, 0]), IRON, 0.3, 0.3)); }
  const stem = ax(0.71);
  fMetal.push(bare(pipe([ax(0.61), ax(0.68), ax(0.704, 0.012), ax(0.712, 0.05)], 0.0118, { radial: 14, segs: 12 }), CHROME, 0.1), bare(at(pipe([[0, 0, -0.019], [0, 0, 0.019]], 0.0165, { radial: 14, segs: 1, round: 0.25 }), ax(0.712, 0.052)), CHROME, 0.3, 0.2));
  const c0 = ax(0.712, 0.052), half: P3[] = [c0, [c0[0], c0[1], 0.045], [c0[0] + 0.018, c0[1] + 0.02, 0.12], [c0[0] - 0.012, c0[1] + 0.045, 0.21], [c0[0] - 0.1, c0[1] + 0.036, 0.268], [c0[0] - 0.225, c0[1] + 0.012, 0.283]];
  const bar: P3[] = [...half.slice(1).reverse().map(([x, y, z]): P3 => [x, y, -z]), ...half];
  fMetal.push(bare(pipe(bar, 0.0111, { radial: 12, segs: 64 }), CHROME, 0.05));
  for (const z of [-1, 1]) {
    const e = half[5]!, d: P3 = [half[4]![0], half[4]![1], half[4]![2]], g0: P3 = [lerp(e[0], d[0], 0.9), lerp(e[1], d[1], 0.9) + 0.0035, z * (lerp(e[2], d[2], 0.9) + 0.002)], g1: P3 = [e[0] - 0.006, e[1], z * e[2]];
    fSoft.push(mat(pipe([g0, [lerp(e[0], d[0], 0.45), lerp(e[1], d[1], 0.45) + 0.002, z * (lerp(e[2], d[2], 0.45) + 0.0035)], g1], (t, a) => (t < 0.05 ? 0.0172 : t > 0.96 ? 0.0168 : 0.0146 + 0.0009 * Math.sin(t * 78)) + 0.0006 * Math.cos(a * 4), { radial: 10, segs: 48, round: 0.4 }), rgb(0x3a2e27), 0.3, 0.35, 0.25));
    // roller lever running under the bar, pivoting on two clips
    fMetal.push(bare(pipe([[e[0] + 0.02, e[1] - 0.034, z * (e[2] - 0.004)], [d[0] - 0.02, d[1] - 0.034, z * (d[2] - 0.004)], [half[3]![0], half[3]![1] - 0.027, z * half[3]![2]], [half[2]![0], half[2]![1] - 0.022, z * half[2]![2]], [c0[0] + 0.006, c0[1] - 0.024, z * 0.05], [c0[0] + 0.012, c0[1] - 0.03, z * 0.02]], 0.0036, { radial: 7, segs: 34 }), CHROME, 0.05));
    for (const [q, t] of [[half[3]!, 0], [half[2]!, 0]] as const) fMetal.push(bare(pipe([[q[0], q[1] + 0.012 + t, z * q[2]], [q[0], q[1] - 0.03, z * q[2]]], 0.0065, { radial: 8, flat: 0.5 }), CHROME, 0.2, 0.2));
  }
  fMetal.push(bare(pipe([[c0[0] + 0.012, c0[1] - 0.03, 0.02], ax(0.6, 0.031, 0.012), ax(0.43, 0.033, 0.012), ax(0.4, 0.03, 0.02)], 0.0028, { radial: 6, segs: 10 }), CHROME, 0, 0.1));
  { // bell, thumb lever toward the grip
    const b: P3 = [half[3]![0] + 0.012, half[3]![1] + 0.017, 0.178];
    fMetal.push(bare(at(turn([[0.02, -0.004], [0.026, -0.004], [0.0275, 0], [0.0265, 0.006], [0.0235, 0.013], [0.017, 0.0185], [0.008, 0.0215], [0.005, 0.022], [0.005, 0.0245], [0, 0.0255]], 24), b, [0.1, 0, 0.12]), CHROME, 0.05), bare(at(turn([[0, -0.012], [0.016, -0.012], [0.02, -0.006], [0.02, -0.003], [0, -0.003]], 18), b, [0.1, 0, 0.12]), IRON, 0, 0.4), bare(pipe([[b[0] - 0.012, b[1] - 0.007, b[2] + 0.012], [b[0] - 0.034, b[1] - 0.006, b[2] + 0.022]], 0.0048, { radial: 8, flat: 0.35 }), CHROME, 0.2));
  }

  // ---- wicker basket -----------------------------------------------------------------------------------
  {
    const N = 34, rows = 18, y0 = 0.765, H = 0.215, cx = 0.485, path = (h: number, n: number) => {
      const w = lerp(0.265, 0.36, h), d = lerp(0.18, 0.235, h), o = rrect(d, w, 0.055, 6, 3), acc = [0]; for (let i = 1; i <= o.length; i++) { const a = o[i - 1]!, b = o[i % o.length]!; acc.push(acc[i - 1]! + Math.hypot(a[0] - b[0], a[1] - b[1])); }
      const L = acc[o.length]!, out: [number, number, number, number][] = []; let k = 0;
      for (let i = 0; i < n; i++) { const s = (i / n) * L; while (acc[k + 1]! < s) k++; const f = (s - acc[k]!) / (acc[k + 1]! - acc[k]!), a = o[k % o.length]!, b = o[(k + 1) % o.length]!, tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz); out.push([lerp(a[0], b[0], f), lerp(a[1], b[1], f), tz / l, -tx / l]); } return out;
    };
    const warp = (x: number, y: number, z: number): P3 => [cx + x + 0.004 * perlin(z * 9, y * 8, 1), y + 0.006 * perlin(x * 9, z * 9, 5), z + 0.004 * perlin(x * 8, y * 9, 9)];
    const wick = (g: Geo, dark = 0, v = 0.25) => { const k = rng.range(1 - v, 1 + v) * (1 - dark), r = rng.next(), grey = rng.range(0, 0.35), m = (WICKER[0] + WICKER[1] + WICKER[2]) / 3; return dress(g, [lerp(WICKER[0], m, grey) * k, lerp(WICKER[1], m, grey) * k, lerp(WICKER[2], m, grey) * k], (p) => [0.25, 0.45 * smoothstep(0.85, 0.76, p.y), r, 0.18]); };
    for (let j = 0; j < rows; j++) {
      const h = (j + 0.5) / rows, pts = path(h, N * 2).map(([x, z, nx, nz], i): P3 => { const off = i % 2 ? 0 : ((i / 2 + j) % 2 ? 0.0036 : -0.0036); return warp(x + nx * off, y0 + h * H + rng.range(-0.0007, 0.0007), z + nz * off); });
      fSoft.push(wick(pipe(pts, 0.0051, { closed: true, segs: N * 2, radial: 4, flat: 0.78, phase: 0.785 })));
    }
    const lo = path(0, N), hi = path(1, N), mid = path(0.5, N);
    for (let i = 0; i < N; i++) fSoft.push(wick(pipe([warp(lo[i]![0], y0, lo[i]![1]), warp(mid[i]![0], y0 + H / 2, mid[i]![1]), warp(hi[i]![0], y0 + H + 0.004, hi[i]![1])], 0.0031, { radial: 5, segs: 3, caps: false }), 0.25));
    for (const [h, y, r, tn] of [[1, y0 + H + 0.004, 0.0062, 30], [0, y0 + 0.001, 0.005, 22]] as const) for (const ph of [0, Math.PI]) {
      const n = tn * 5, p = path(h, n); fSoft.push(wick(pipe(p.map(([x, z, nx, nz], i): P3 => { const a = (i / n) * tn * TAU + ph, c = Math.cos(a) * r * 0.85, s = Math.sin(a) * r * 0.85; return warp(x + nx * c, y + s, z + nz * c); }), r, { closed: true, segs: n, radial: 4 }), 0, 0.12));
    }
    for (let i = 0; i < 13; i++) { const z = lerp(-0.125, 0.125, i / 12), hw = 0.088 * Math.sqrt(1 - (Math.abs(z) / 0.17) ** 4); fSoft.push(wick(pipe([warp(-hw, y0 + 0.001, z), warp(-hw * 0.3, y0 + (i % 2 ? 0.003 : -0.001), z), warp(hw * 0.3, y0 + (i % 2 ? -0.001 : 0.003), z), warp(hw, y0 + 0.001, z)], 0.0095, { radial: 6, segs: 5, flat: 0.35 }), 0.2)); }
    for (const z of [-0.075, 0.075]) { // leather straps to the bars
      const b: P3 = [c0[0] + 0.006, c0[1] + 0.006, z], e: P3 = [cx - 0.112, y0 + H - 0.018, z], dx = e[0] - b[0], dy = e[1] - b[1], L = Math.hypot(dx, dy), tx = dx / L, ty = dy / L, pts: P3[] = [];
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, u = Math.cos(a) * (L / 2 + 0.014) + L / 2, w = Math.sin(a) * 0.0165 * (1 - 0.25 * Math.sin(a * 2)); pts.push([b[0] + tx * u - ty * w, b[1] + ty * u + tx * w, z]); }
      fSoft.push(mat(strap(pts, [0, 0, 1], 0.016, 0.0024, 34, true), rgb(0x3f2a1c), 0.3, 0.4, 0.2));
      const m = pts[4]!; fMetal.push(bare(at(pipe([[-0.008, 0, -0.011], [0.008, 0, -0.011], [0.008, 0, 0.011], [-0.008, 0, 0.011]], 0.0014, { closed: true, radial: 5, segs: 20 }), [m[0], m[1] + 0.001, z], [0, 0, Math.atan2(dy, dx)]), BRASS, 0.2));
    }
    for (const z of [-0.07, 0.07]) fMetal.push(bare(pipe([ax(0.402, 0.012, z * 0.55), [0.41, 0.752, z * 0.8], [0.56, 0.754, z]], 0.0038, { radial: 6, segs: 8 }), IRON, 0, 0.1));
  }
  void stem;

  // ---- pose -------------------------------------------------------------------------------------------
  const steer = new THREE.Matrix4().makeTranslation(...ax(0)).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(AX[0], AX[1], 0), 0.24)).multiply(new THREE.Matrix4().makeTranslation(-ax(0)[0], -ax(0)[1], 0));
  for (const g of [...fMetal, ...fSoft, ...fWires]) g.applyMatrix4(steer);
  const sink = Math.asin(FLAT / 1.12);
  const pose = new THREE.Matrix4().makeRotationX(LEAN).multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(new THREE.Matrix4().makeTranslation(0.56, 0, 0)).multiply(new THREE.Matrix4().makeRotationZ(sink)).multiply(new THREE.Matrix4().makeTranslation(-0.56, 0, 0));
  const o = new THREE.Group(); o.name = 'bicycle';
  for (const m of [mesh([...metal, ...fMetal, ...wires, ...fWires], steel()), mesh([...soft, ...fSoft], matte())]) { m.geometry.applyMatrix4(pose); m.geometry.computeBoundingSphere(); o.add(m); }
  return { object: o, colliders: [{ x: -0.62, z: 0.06, x2: 0.62, z2: 0.06, r: 0.18, height: 1.0 }] };
}
