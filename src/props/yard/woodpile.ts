/** Chopping stump with an axe left in it, a tumbled stack of split logs, chips trodden into the ground. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import { Rng } from '../../core/rng.ts';
import { fbm, perlin, smoothstep } from '../../core/noise.ts';
import { at, type Geo, type P3 } from '../../geo/builders.ts';
import { dress, lerp, loft, mesh, rgb, solid, TAU } from './kit.ts';
import { matte, steel, timber } from './materials.ts';

/** Cross-section of a billet after rolling it by `roll`. */
const section = (ang: number, R: number, roll: number): [number, number][] => { const o: [number, number][] = ang > 6 ? [] : [[0.05 * R, 0]]; for (let i = 0; i <= 20; i++) { const a = (i / 20) * ang + roll; o.push([Math.cos(a) * R, Math.sin(a) * R]); } if (ang <= 6) o[0] = [Math.cos(ang / 2 + roll) * R * 0.05, Math.sin(ang / 2 + roll) * R * 0.05]; return o; };
const bounds = (p: [number, number][]) => { let a = 9, b = -9, y = 9; for (const [u, v] of p) { a = Math.min(a, u); b = Math.max(b, u); y = Math.min(y, v); } return { x: (a + b) / 2, y, w: b - a }; };
/** Lowest and highest point of the section above `x`. */
const slice = (p: [number, number][], x: number): [number, number] | null => { let lo = 9, hi = -9; for (let i = 0; i < p.length; i++) { const [ax, ay] = p[i]!, [bx, by] = p[(i + 1) % p.length]!; if ((ax - x) * (bx - x) > 0 || ax === bx) continue; const y = ay + ((x - ax) / (bx - ax)) * (by - ay); lo = Math.min(lo, y); hi = Math.max(hi, y); } return hi < lo ? null : [lo, hi]; };

/** Split billet along +Z, centred. `ang` is the wedge angle (2pi = round), `R` the radius of the round it came from. Lowest point at y=0. */
function billet(rng: Rng, len: number, R: number, ang: number, roll: number, dirt: number): { g: Geo; poly: [number, number][] } {
  const s = rng.next() * 50, round = ang > 6, arc = round ? 22 : Math.max(6, Math.round(ang * 5)), out: P3[] = [], cx = round ? 0 : R * 0.45;
  if (!round) for (const [k, a] of [[0.06, 0], [0.35, 0], [0.68, 0]] as const) out.push([Math.cos(a) * R * k, Math.sin(a) * R * k + (k - 0.3) * 0.02 * perlin(s, k * 4, 1), 0]);
  for (let i = 0; i <= (round ? arc - 1 : arc); i++) { const a = (i / arc) * ang; out.push([Math.cos(a) * R, Math.sin(a) * R, 1]); }
  if (!round) for (const k of [0.68, 0.35]) out.push([Math.cos(ang) * R * k, Math.sin(ang) * R * k, 0]);
  const rings: number[][] = [], n = 9, ring = (t: number, sc: number) => {
    const a: number[] = [], z = (t - 0.5) * len, bx = 0.018 * Math.sin(t * 2.6 + s);
    for (const [x, y, b] of out) { const an = Math.atan2(y, x), w = b ? 1 + 0.05 * perlin(Math.cos(an) * 2 + s, Math.sin(an) * 2, z * 4) + 0.045 * perlin(Math.cos(an) * 9, Math.sin(an) * 9 + s, z * 9) : 1, tear = b ? 0 : 0.006 * perlin(z * 9, x * 30 + s, y * 30); a.push((x * w - cx) * sc + cx + bx + tear, y * w * sc + tear, z + (sc < 1 ? 0 : 0) + 0.004 * perlin(x * 20, y * 20, s) * (t < 0.03 || t > 0.97 ? 1 : 0)); }
    rings.push(a);
  };
  ring(0, 0.975); ring(0.012, 1); for (let i = 1; i < n; i++) ring(i / n, 1); ring(0.988, 1); ring(1, 0.975);
  const g = loft(rings, { capStart: true, capEnd: true, crease: 0.6 }), r = rng.next(); solid(g);
  dress(g, [1, 1, 1], (p, no) => { const end = Math.abs(no.z) > 0.8 ? 1 : 0, l = Math.hypot(p.x, p.y) || 1, bk = !end && l > R * 0.86 && (no.x * p.x + no.y * p.y) / l > 0.72 ? 1 : 0; return [end, dirt * 0.5, r, bk]; });
  g.applyMatrix4(new THREE.Matrix4().makeRotationZ(roll)); const poly = section(ang, R, roll), b = bounds(poly); g.translate(-b.x, -b.y, 0);
  return { g, poly: poly.map(([x, y]) => [x - b.x, y - b.y]) };
}

export function createWoodpile(): Asset {
  const rng = new Rng(63), logs: Geo[] = [], metal: Geo[] = [], soft: Geo[] = [], SX = 0.46, SZ = -0.16, SH = 0.43;
  // ---- stump: buttressed foot, rim chewed by the axe ----
  {
    const rings: number[][] = [], M = 40, R = (a: number, y: number) => { const f = smoothstep(0.24, -0.05, y); return 0.182 * (1 + 0.05 * Math.sin(a * 2 + 1) + 0.035 * Math.sin(a * 3) + 0.028 * perlin(Math.cos(a) * 4, y * 3, Math.sin(a) * 4) + 0.03 * perlin(Math.cos(a) * 11, y * 5, Math.sin(a) * 11)) + f * f * (0.045 + 0.05 * Math.max(0, Math.sin(a * 4 + 0.6)) + 0.03 * Math.sin(a * 3 + 2)); };
    const top = (x: number, z: number) => SH + 0.012 * x / 0.18 + 0.004 * perlin(x * 22, z * 22, 4) - 0.012 * Math.exp(-(((x * 0.8 + z * 0.6 - 0.02) / 0.006) ** 2)) * smoothstep(0.12, 0.05, Math.abs(z * 0.8 - x * 0.6)) - 0.009 * Math.exp(-(((x * 0.95 - z * 0.3 + 0.05) / 0.005) ** 2)) * smoothstep(0.1, 0.04, Math.abs(z)) - 0.01 * Math.exp(-(((x * 0.3 + z * 0.95 + 0.075) / 0.006) ** 2)) * smoothstep(0.09, 0.03, Math.abs(x + 0.02));
    const push = (y: number, k: number, lid: boolean) => { const a: number[] = []; for (let j = 0; j < M; j++) { const an = (j / M) * TAU, r = R(an, Math.min(y, SH)) * k, x = Math.cos(an) * r, z = Math.sin(an) * r; a.push(x, lid ? top(x, z) : y, z); } rings.push(a); };
    for (const y of [-0.08, -0.02, 0.03, 0.08, 0.14, 0.21, 0.28, 0.35, 0.4]) push(y, 1, false); push(SH - 0.008, 0.995, false);
    for (const k of [0.965, 0.86, 0.74, 0.62, 0.5, 0.38, 0.26, 0.14, 0.03]) push(SH, k, true);
    const g = solid(loft(rings, { capEnd: true, crease: 0.55 }), (p) => [p.x + 0.02, p.z - 0.015, p.y]);
    logs.push(at(dress(g, [1, 1, 1], (p, no) => { const lid = no.y > 0.6 ? 1 : 0; return [lid, lid ? 0.12 : 0.95 * smoothstep(0.13, 0, p.y), 0.42, lid || (p.y > SH - 0.05 && perlin(p.x * 14, 2, p.z * 14) > 0.18) ? 0 : 1]; }), [SX, 0, SZ]));
  }
  // ---- axe, bit driven in, haft rising out over the open front, clear of the stack ----
  {
    const m = new THREE.Matrix4().makeTranslation(SX - 0.015, SH - 0.031, SZ + 0.012).multiply(new THREE.Matrix4().makeRotationY(-2.35)).multiply(new THREE.Matrix4().makeRotationX(0.16)).multiply(new THREE.Matrix4().makeRotationZ(0.36)); // bit at origin, poll up +Y, haft along -X
    const rings: number[][] = [], K = 14; // head: rings from bit (y=0) to poll (y=.18)
    for (const [y, hw, th, sk] of [[0, 0.056, 0.0004, 0], [0.004, 0.0565, 0.0016, 0], [0.018, 0.054, 0.0042, 0], [0.05, 0.043, 0.0095, -0.002], [0.085, 0.034, 0.0145, -0.004], [0.115, 0.0325, 0.0168, -0.003], [0.15, 0.034, 0.0162, -0.002], [0.17, 0.0335, 0.0155, -0.002], [0.1745, 0.031, 0.0135, -0.002]] as const) { const a: number[] = []; for (let j = 0; j < K; j++) { const an = (j / K) * TAU, c = Math.cos(an), s = Math.sin(an), x = Math.sign(c) * Math.abs(c) ** 0.45 * hw; a.push(x + sk, y + (y < 0.03 ? 0.011 * (x / hw) ** 2 : 0) * (y < 0.01 ? 1 : 0.5), Math.sign(s) * Math.abs(s) ** 0.45 * th); } rings.push(a); }
    metal.push(dress(loft(rings, { capStart: true, capEnd: true, crease: 0.7 }), [0.85, 0.83, 0.8], (p) => [p.y > 0.165 ? 0.8 : 0.1, p.y < 0.045 ? -0.55 : 0.18, 0.35, 0]).applyMatrix4(m));
    const hr: number[][] = [], N = 26; for (let i = 0; i <= N; i++) { const t = i / N, x = lerp(0.045, -0.71, t), y = 0.132 + 0.022 * Math.sin(t * 5.4) * t - 0.012 * t, kn = smoothstep(0.9, 0.97, t) * (1 - 0.7 * smoothstep(0.985, 1, t)), a = lerp(0.0235, 0.0165, smoothstep(0.05, 0.35, t)) + kn * 0.009, b = lerp(0.0098, 0.0118, smoothstep(0.05, 0.3, t)) + kn * 0.002, r: number[] = []; for (let j = 0; j < 14; j++) { const an = (j / 14) * TAU; r.push(x, y + Math.cos(an) * a - kn * 0.007, Math.sin(an) * b); } hr.push(r); }
    soft.push(dress(loft(hr, { capStart: true, capEnd: true }), (p) => { const g = 0.8 + 0.5 * perlin(p.x * 7, p.y * 160, p.z * 160), h = smoothstep(-0.25, -0.6, p.x), c = rgb(0x9c7c52); return [c[0] * g * lerp(1, 0.62, h), c[1] * g * lerp(1, 0.58, h), c[2] * g * lerp(1, 0.55, h)]; }, (p) => [0.15, 0.12, 0.5, 0.25 + 0.4 * smoothstep(-0.25, -0.6, p.x)]).applyMatrix4(m));
  }
  // ---- stack: each billet is tried in many rolls and offsets and kept where it beds best on the ones below ----
  const PX = -0.42, PZ = 0.1, rows = [7, 6, 5, 2], kinds = [1.5, 1.7, 2.1, 1.35, 3.1, 1.6, 2.4, 6.283, 1.8], BIN = 0.005, top = new Float32Array(280), X0 = PX - 0.7;
  rows.forEach((n, r) => {
    for (let i = 0; i < n; i++) {
      const ang = kinds[(i * 5 + r * 3) % kinds.length]!, R = ang > 6 ? rng.range(0.055, 0.072) : ang > 2.5 ? rng.range(0.085, 0.1) : rng.range(0.105, 0.14), want = PX + (i - (n - 1) / 2) * 0.15 + rng.range(-0.012, 0.012);
      let best = 1e9, bx = 0, by = 0, br = 0;
      for (let k = 0; k < 40; k++) {
        const roll = (k / 40) * TAU, sec = section(ang, R, roll), b = bounds(sec), pts = sec.map(([u, v]): [number, number] => [u - b.x, v - b.y]);
        for (let o = -5; o <= 5; o++) {
          const x = want + o * 0.012; let y = -1; const c0 = Math.ceil((x - b.w / 2 - X0) / BIN), c1 = Math.floor((x + b.w / 2 - X0) / BIN), sl = []; for (let c = c0; c <= c1; c++) { const q = slice(pts, X0 + c * BIN - x); sl.push(q); if (q) y = Math.max(y, top[c]! - q[0]); }
          let gap = 0, m = 0, L = 1, Q = 1; for (let c = c0; c <= c1; c++) { const q = sl[c - c0]; if (!q) continue; const g = y + q[0] - top[c]!; gap += Math.min(g, 0.08); m++; if (c < (c0 + c1) / 2 - 2) L = Math.min(L, g); else if (c > (c0 + c1) / 2 + 2) Q = Math.min(Q, g); }
          const score = gap / Math.max(1, m) + 2.5 * Math.max(L, Q) + 1.5 * y + 0.12 * Math.abs(o) * 0.012 + 0.02 * ((k * 0.618 + i * 0.37 + r * 0.71) % 1); if (score < best) { best = score; bx = x; by = y; br = roll; }
        }
      }
      const { g, poly } = billet(rng, rng.range(0.32, 0.4), R, ang, br, r === 0 ? 0.8 : 0.1), y = by - (r ? 0.004 : 0.012); for (let c = 0; c < top.length; c++) { const q = slice(poly, X0 + c * BIN - bx); if (q) top[c] = Math.max(top[c]!, by + q[1]); }
      g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(bx, y, PZ + rng.range(-0.035, 0.035)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng.range(-0.045, 0.045), 0)), new THREE.Vector3(1, 1, 1))); logs.push(g);
    }
  });
  // strays that rolled off, and two waiting by the stump
  for (const [x, z, yaw, ang, R, roll, tilt, y] of [[-1.03, -0.08, 0.35, 1.7, 0.12, -1.7, 0, -0.012], [-0.32, -0.34, 1.25, 1.5, 0.125, -1.5, 0, -0.012], [0.12, -0.42, -0.5, 2.2, 0.11, 0, 0, -0.012], [0.8, -0.38, 0.9, 1.6, 0.13, -1.6, 0, -0.014], [0.86, 0.06, 2.4, 6.283, 0.062, 0, 0, -0.01], [0.7, 0.2, 0.3, 1.8, 0.115, -1.8, 0, -0.012]] as const) {
    const { g } = billet(rng, rng.range(0.32, 0.39), R, ang, roll, 0.7); logs.push(g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, 0, 'YXZ')), new THREE.Vector3(1, 1, 1))));
  }
  // ---- chips: thin riven flakes, thickest round the stump ----
  for (let i = 0; i < 115; i++) {
    const a = rng.next() * TAU, d = 0.22 + Math.abs(rng.gauss()) * 0.2, x = SX + Math.cos(a) * d, z = SZ + Math.sin(a) * d, l = rng.range(0.018, 0.062), w = l * rng.range(0.25, 0.65), th = rng.range(0.002, 0.007), rr = rng.next(), mk = (t: number, k: number): number[] => [-w / 2 * k, 0, t * l, -w * 0.2 * k, th * k, t * l + 0.004, w * 0.28 * k, th * 0.9 * k, t * l - 0.003, w / 2 * k, 0.0004, t * l];
    const g = solid(loft([mk(-0.5, 0.4), mk(-0.15, 1), mk(0.25, 0.9), mk(0.5, 0.25)], { capStart: true, capEnd: true, crease: 0.4 }), (p) => [p.x + 0.05, p.y * 3 + 0.03, p.z]);
    logs.push(at(dress(g, [1, 1, 1], [0, rng.range(0, 0.3), rr * 0.45, rng.next() < 0.18 ? 1 : 0]), [x, 0.001 + rng.range(0, 0.004), z], [rng.range(-0.25, 0.25), rng.next() * TAU, rng.range(-0.2, 0.2)]));
  }
  void fbm; const o = new THREE.Group(); o.name = 'woodpile'; o.add(mesh(logs, timber()), mesh(metal, steel()), mesh(soft, matte()));
  return { object: o, colliders: [{ x: SX, z: SZ, r: 0.23, height: 0.45 }, { x: -0.85, z: 0.1, x2: 0, z2: 0.1, r: 0.22, height: 0.4 }] };
}
