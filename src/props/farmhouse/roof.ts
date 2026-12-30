/** Shake roof, barge boards, porch roof of rusted corrugated iron, gutter, downpipe, rain barrel. */
import { at, lathe, setAux, type P3 } from '../../geo/builders.ts';
import { beam, rod, sheet, stone, tint, wob, type Kit } from './parts.ts';
import { D } from './dims.ts';
import { clamp, perlin } from '../../core/noise.ts';

const COS = 1 / Math.hypot(1, D.slope), SIN = D.slope * COS, OV = 0.2, RAKE = 0.17, QE = (D.half + OV) / COS;
/** Point on the roof: q metres down from the ridge, `off` above the rafter line. */
const on = (s: number, x: number, q: number, off: number): P3 => [x, D.ridge - q * SIN + off * COS, D.zc + s * (q * COS + off * SIN)];

export function buildRoof(k: Kit) {
  const r = k.rng, xl = -D.hx - RAKE, xr = D.hx + RAKE, gap = 0.4; // gap: chimney notch measured down the slope
  for (const s of [-1, 1]) {
    const n: P3 = [0, COS, s * SIN];
    for (let i = 0; i < 10; i++) { const w = QE / 10, q = w * (i + 0.5); k.add('bare', beam(on(s, q < gap + 0.05 ? -D.hx : xl + 0.02, q, 0.011), on(s, xr - 0.02, q, 0.011), n, w - 0.004, 0.022, { rnd: r.next(), segs: 6, dirt: 0.45, bevel: 0.002 })); }
    // hand-split shakes
    const EXP = 0.165;
    for (let row = -1; row < 15; row++) {
      const qb = QE + 0.025 - Math.max(0, row) * EXP; if (qb < 0.1) break;
      for (let x = xl - 0.018, c0 = 0; x < xr - 0.02;) {
        const w = Math.min(c0++ ? r.range(0.075, 0.185) : r.range(0.05, 0.19), xr + 0.014 - x), cx = x + w / 2; x += w + r.range(0.002, 0.008);
        if (w < 0.035 || (cx < -2.07 && qb - 0.05 < gap)) continue;
        const wear = r.next(), slip = wear < 0.035 ? r.range(0.02, 0.055) : 0, q0 = qb + r.range(-0.011, 0.012) + slip, L = Math.min(row < 0 ? 0.2 : 0.335, q0 - 0.012), t = r.range(0.011, 0.02), lift = row < 0 ? 0.03 : 0.047, skew = r.range(-0.007, 0.007) + (slip ? r.range(-0.02, 0.02) : 0), curl = r.range(-0.004, 0.009), rn = r.next(), ph = r.range(0, 9);
        const damp = clamp(0.25 * (s > 0 ? 1 : 0.35) + 0.5 * smooth(QE - 0.55, QE, qb) + 0.75 * Math.exp(-(((cx + 2.15) / 0.35) ** 2)) * (qb < 1.3 ? 1 : 0) - 0.12);
        const a = on(s, cx, q0, lift - t / 2 + 0.006), b = on(s, cx + skew, q0 - L, 0.028);
        k.add('shake', beam(a, b, n, w, t, { bevel: Math.min(0.0035, t / 3), segs: 1, rnd: rn, w: damp, dirt: 0.05, capB: false, back: row <= 0 || Math.abs(cx) > xr - 0.16,
          warp: (p, LL) => { const v = p.y / LL; const e = 1 - v; if (p.z < 0) p.z *= 0.6 + e * 0.4; p.z += curl * e * e * (Math.abs(p.x) / (w / 2)) + 0.0045 * perlin(p.x * 26 + ph, v * 1.7, rn * 9); if (v < 0.04) p.y += 0.006 * perlin(p.x * 40, ph, 0.5); } }));
      }
    }
    // barge boards; the chimney side starts below the stack
    for (const x of [xl + 0.012, xr - 0.012]) { const f = s < 0, off = f ? -0.035 : -0.05; k.add('paint', beam(on(s, x, x < 0 ? gap - 0.05 : 0, off), on(s, x, QE + (f ? -0.06 : 0.02), off), [Math.sign(x), 0, 0], f ? 0.12 : 0.15, 0.024, { segs: 5, rnd: r.next(), w: 0.22, dirt: 0.12, bevel: 0.004 })); } // the front pair is cut short to clear the porch iron
    // ridge boards
    for (const [a, b, l] of [[-2.1, -0.55, 0.004], [-0.6, 0.98, 0.016], [0.94, 2.3, 0.004]] as const) k.add('bare', beam(on(s, a, 0.068, 0.053 + l), on(s, b, 0.068, 0.053 + l + r.range(-0.003, 0.003)), n, 0.155, 0.02, { segs: 5, rnd: 0.25 + 0.5 * r.next(), dirt: 0.12, bevel: 0.005 }));
  }
  // rafter tails under the rear eave
  for (let x = -2.05; x < 2.1; x += 0.41) k.add('bare', beam(on(1, x, 1.95, -0.05), on(1, x, QE - 0.02 + r.range(-0.012, 0.006), -0.05), [1, 0, 0], 0.1, 0.048, { rnd: r.next(), segs: 1, bevel: 0.004, dirt: 0.2 }));
  // front eave: closed with a fascia above the porch iron
  k.add('paint', beam(on(-1, xl + 0.03, QE - 0.005, -0.03), on(-1, xr - 0.03, QE - 0.005, -0.03), [0, 0.1, -1], 0.075, 0.02, { segs: 7, rnd: 0.7, w: 0.3, dirt: 0.2 }));
  // lead flashing where stone meets shakes
  for (const s of [-1, 1]) k.add('metal', sheet(3, 6, (u, v) => { const q = 0.02 + (gap + 0.06) * v, p = on(s, -2.115 + u * 0.13, q, 0.055 + (u < 0.3 ? 0.05 * (1 - u / 0.3) : 0) + 0.004 * Math.sin(v * 9)); return p; }, [0.13, 0.5], [0.2, 0.25, 0.4, 3]));
}
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export const PORCH = { y0: 2.545, slope: 0.18, z1: -2.4 };
export const porchY = (z: number) => PORCH.y0 - (D.zf - z) * PORCH.slope;
export function buildPorchRoof(k: Kit) {
  const r = k.rng, x0 = -2.25, W = 0.655, pitch = 0.076, z0 = D.zf - 0.004;
  for (let i = 0; i < 7; i++) {
    const a = x0 + i * W - 0.02, rn = r.next(), ph = 0, z1 = PORCH.z1 + r.range(-0.018, 0.018), sk = r.range(-0.012, 0.012), old = [0.1, 0.35, 0.02, 0.6, 0.2, 0.42, 0.15][i]!, curl = i === 3 ? 0.045 : i === 6 ? 0.03 : r.range(0, 0.008), lay = (i % 2) * 0.0035;
    const nw = 54;
    const g = sheet(nw, 7, (u, v) => { const x = a + (W + 0.045) * u, z = z0 + (z1 + sk * (u - 0.5) - z0) * v, c = Math.cos((x / pitch) * Math.PI * 2 + ph) * 0.0085; return [x + sk * v * 0.5, porchY(z) + c + lay + 0.004 * wob(x * 2, z * 2, i) + curl * v ** 6 * (i === 6 ? u ** 3 : (1 - u) ** 3), z]; }, [W + 0.045, 1.35], (_u, v) => [0.1, clamp(old + 0.35 * v ** 4 + 0.25 * (1 - v) ** 6), rn, 0]);
    k.add('metal', g);
  }
  // rafters, ledger, and the beam over the posts
  for (let i = 0; i < 8; i++) { const x = -2.12 + i * 0.606; k.add('bare', beam([x, porchY(D.zf - 0.01) - 0.05, D.zf - 0.03], [x + r.range(-0.006, 0.006), porchY(-2.33) - 0.05, -2.33], [1, 0, 0], 0.075, 0.042, { rnd: r.next(), segs: 2, bevel: 0.004, dirt: 0.25 })); }
  for (const z of [-1.5, -2.0]) k.add('bare', beam([-2.2, porchY(z) - 0.0145, z], [2.25, porchY(z) - 0.0145, z], [0, 1, 0.18], 0.05, 0.016, { rnd: r.next(), segs: 5, dirt: 0.3 }));
  k.add('paint', beam([-2.14, porchY(-2.17) - 0.14, -2.17], [2.14, porchY(-2.17) - 0.14, -2.17], [0, 0, -1], 0.115, 0.095, { rnd: 0.35, segs: 9, bevel: 0.006, w: 0.12, dirt: 0.1 }));
  // roofing nails with lead washers
  for (let i = 0; i < 15; i++) for (const z of [-1.5, -2.0]) k.add('metal', at(setAux(lathe([[0, 0.006], [0.006, 0.004], [0.009, 0]], 6, 0), [0, 0.9, 0.3, 0]), [-2.204 + i * 0.304, porchY(z) + 0.0095, z + r.range(-0.01, 0.01)]));
}

export function buildGutter(k: Kit) {
  const r = k.rng, y = porchY(-2.4) - 0.028, xa = -2.24, xb = 2.27, R = 0.052;
  const dent = (x: number) => Math.exp(-(((x - 0.93) / 0.11) ** 2));
  const g = sheet(12, 64, (a, b) => { const x = xa + (xb - xa) * b, th = Math.PI * (1 + a), d = dent(x), sag = -0.012 * b - 0.006 * Math.sin(b * 9), lip = a < 0.04 || a > 0.96 ? 0.006 : 0; let zz = Math.cos(th) * (R + lip), yy = Math.sin(th) * R; if (zz < 0) { zz *= 1 - 0.42 * d; yy += 0.016 * d * (1 - Math.abs(a - 0.3)); } return [x, y + yy + sag - 0.012 * d, -2.432 + zz]; }, [0.165, 4.5], (a, b) => [0.2, 0.22 + 0.3 * dent(xa + (xb - xa) * b) + (a > 0.4 && a < 0.6 ? 0.18 : 0), 0.35, 3]);
  k.add('metal', g);
  for (const [x, f] of [[xa, 1], [xb, -1]] as const) k.add('metal', sheet(8, 1, (a, b) => { const th = Math.PI * (1 + a); return [x, y + Math.sin(th) * R * b - (f < 0 ? 0.012 : 0), -2.432 + Math.cos(th) * R * (b ? 1 : 0.98)]; }, [0.1, 0.05], [0.2, 0.3, 0.4, 3]));
  for (let i = 0; i < 6; i++) { const x = -2.1 + i * 0.82 + r.range(-0.04, 0.04), pts: P3[] = []; for (let j = 0; j <= 10; j++) { const th = Math.PI * (1 + j / 10); pts.push([x, y + Math.sin(th) * (R + 0.003) - 0.009 * (i / 6), -2.432 + Math.cos(th) * (R + 0.004)]); } pts.push([x, y + 0.02, -2.36], [x, y + 0.03, -2.3]); k.add('metal', rod(pts, (t, a) => (Math.abs(Math.cos(a)) > 0.7 ? 0.0045 : 0.003) + 0 * t, 18, 5, [0.2, 0.5, 0.6, 1])); }
  const pipe: P3[] = [[2.17, y - 0.03, -2.432], [2.17, y - 0.12, -2.43], [2.145, y - 0.24, -2.31], [2.125, y - 0.36, -2.2], [2.122, 1.6, -2.176], [2.124, 1.16, -2.17], [2.15, 1.04, -2.1], [2.26, 0.95, -1.86], [2.3, 0.88, -1.75]];
  k.add('metal', setAux(rod(pipe, (t) => 0.031 + 0.0016 * (Math.sin(t * 150) > 0.93 ? 1 : 0), 90, 12, [0, 0, 0, 0], false), (p) => [0.2, p.y < 1.2 ? 0.45 : 0.12, 0.7, 3]));
  for (const yy of [1.85, 1.3]) k.add('metal', at(setAux(lathe([[0.033, 0], [0.0365, 0.001], [0.0365, 0.022], [0.033, 0.023]], 16), [0.2, 0.7, 0.2, 1]), [2.123, yy, -2.178]));
}

export const BARREL = { x: 2.37, z: -1.54, r: 0.25 };
export function buildBarrel(k: Kit) {
  const r = k.rng, y0 = 0.045, H = 0.74, n = 17, { x, z } = BARREL, rad = (v: number) => 0.205 + 0.043 * Math.sin(Math.PI * clamp(v * 0.94 + 0.03));
  for (const [dx, dz, a] of [[-0.11, 0.03, 0.2], [0.12, -0.02, 1.4]] as const) k.add('stone', at(stone(0.2, 0.12, 0.42, 900 + a * 10), [x + dx, 0.0, z + dz], [0, a * 0.1, 0]));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, wv = 2 * Math.PI * 0.248 / n, dir: P3 = [Math.cos(a), 0, Math.sin(a)], j = r.range(-0.004, 0.006);
    k.add('bare', beam([x + dir[0] * 0.2, y0, z + dir[2] * 0.2], [x + dir[0] * 0.2, y0 + H + j, z + dir[2] * 0.2], dir, wv - 0.0015, 0.02, { segs: 7, rnd: r.next(), dirt: 0.12, bevel: 0.0025, warp: (p, L) => { const q = rad(p.y / L); p.x *= (q + p.z) / 0.248; p.z += q - 0.2 - 0.004 * (Math.abs(p.x) / (wv / 2)) ** 2; } }));
  }
  for (const [v, w] of [[0.05, 0.034], [0.24, 0.03], [0.76, 0.03], [0.95, 0.034]] as const) { const q = (t: number) => rad(t) + 0.0165, h = w / H / 2; k.add('metal', at(setAux(lathe([[q(v - h) - 0.004, (v - h) * H], [q(v - h) + 0.001, (v - h) * H], [q(v) + 0.0012, v * H], [q(v + h) + 0.001, (v + h) * H], [q(v + h) - 0.004, (v + h) * H]], 34), [0.1, 0.35, v, 4]), [x, y0, z], [r.range(-0.006, 0.006), 0, r.range(-0.006, 0.006)])); }
  k.add('glass', at(setAux(lathe([[0, 0.0001], [0.21, 0]], 28, 0), [0, 0, 0.3, 2]), [x, y0 + H * 0.87, z]));
  k.add('soft', at(tint(setAux(lathe([[0, 0.0], [0.19, 0]], 16, 0), [0, 0, 0.3, 3]), [0.02, 0.018, 0.012]), [x, y0 + H * 0.8, z]));
}
