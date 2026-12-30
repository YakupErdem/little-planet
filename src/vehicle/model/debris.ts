/** Dried clippings lying where a deck throws them and boots leave them. Real geometry, so it breaks the clean silhouettes. */
import * as THREE from 'three/webgpu';
import { Bin, smooth, type Geo, type P3 } from './kit.ts';
import { SPINDLE_X, deckTop } from './deck.ts';
import { PAN_Y, fenderTop } from './body.ts';

export function buildDebris(b: Bin) {
  const r = b.rng, pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], uv: number[] = [];
  const blade = (x: number, y: number, z: number, len: number, nx: number, nz: number, lift: number) => {
    const a = r.range(0, 6.283), w = r.range(0.0008, 0.0017), dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, bend = r.range(-0.5, 0.5), roll = r.range(-0.8, 0.8), k = pos.length / 3;
    const t = r.next(), g: P3 = t < 0.45 ? [0.24, 0.19, 0.085] : t < 0.8 ? [0.17, 0.15, 0.055] : [0.075, 0.095, 0.022], v = r.range(0.7, 1.15), tilt = r.range(-0.03, 0.14) * lift;
    for (let i = 0; i <= 2; i++) {
      const s = i / 2 - 0.5, L = s * len, ox = dx * L + px * bend * (s * s) * len, oz = dz * L + pz * bend * (s * s) * len, ww = w * (i === 2 ? 0.25 : 1), yy = y + 0.0009 + Math.abs(tilt * len) * 0.5 + tilt * L + 0.0035 * lift * (0.25 - s * s) - (nx * ox + nz * oz);
      for (const e of [-1, 1]) { pos.push(x + ox + px * ww * e, yy + roll * ww * e, z + oz + pz * ww * e); const l = Math.hypot(-roll, 1); nor.push((-roll * px) / l, 1 / l, (-roll * pz) / l); col.push(g[0] * v, g[1] * v, g[2] * v, 0.85); uv.push(0, 0); }
      if (i < 2) idx.push(k + i * 2, k + i * 2 + 1, k + i * 2 + 2, k + i * 2 + 1, k + i * 2 + 3, k + i * 2 + 2);
    }
  };
  const cz = -0.02;
  // deck: drifts against the spindle housings, rear lip and chute, thin elsewhere
  for (let i = 0, n = 0; i < 9000 && n < 1050; i++) {
    const x = r.range(-0.49, 0.49), z = r.range(-0.29, 0.25), sx = Math.sign(x) * Math.min(Math.abs(x), SPINDLE_X), d = Math.hypot(x - sx, z - cz), ds = Math.hypot(Math.abs(x) - SPINDLE_X, z - cz);
    if (d > 0.243 || ds < 0.07) continue;
    const dens = 0.12 + 0.6 * smooth(0.11, 0.08, ds) + 0.5 * smooth(0.12, 0.2, z) + 0.45 * smooth(0.36, 0.46, x) + 0.35 * Math.max(0, Math.sin(x * 21 + z * 13) * Math.sin(z * 31 - x * 9));
    if (r.next() > dens) continue; n++; blade(x, deckTop(x, z), z, r.range(0.008, 0.034), 0, 0, r.range(0.4, 1.6));
  }
  for (let i = 0; i < 260; i++) { const s = r.sign(), x = r.range(0.14, 0.37), z = r.range(-0.15, 0.2); if (r.next() < 0.6 * Math.exp(-(((x - 0.245) / 0.06) ** 2 + ((z - 0.02) / 0.1) ** 2))) continue; blade(s * x, 0.3035, z, r.range(0.007, 0.024), 0, 0, 0.7); }
  for (let i = 0; i < 150; i++) blade(r.range(-0.22, 0.22), PAN_Y + 0.001, r.range(0.6, 0.86) - (r.next() < 0.3 ? 0.25 : 0), r.range(0.008, 0.026), 0, 0, 0.7);
  for (let i = 0; i < 46; i++) { const z = r.range(0.45, 0.78), x = r.range(0.265, 0.44) * r.sign(); blade(x, fenderTop(z) + 0.0004, z, r.range(0.006, 0.018), 0, 0, 0.3); }
  for (let i = 0; i < 40; i++) blade(r.range(-0.1, 0.1), 0.375, r.range(-0.08, 0.16), r.range(0.006, 0.018), 0, 0, 0.3);
  const g: Geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const o = b.add('matte', g, [0.2, 0.16, 0.07, 0.85], { flat: true, rand: 0.5 }), t = o.attributes.tint!; for (let i = 0; i < t.count; i++) t.setXYZW(i, col[i * 4]!, col[i * 4 + 1]!, col[i * 4 + 2]!, 0.85);
}
