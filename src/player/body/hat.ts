/** Worn straw hat: pinched teardrop crown, ribbon, wired brim that has lost its shape. Metres, chassis space (bound to the head). */
import * as THREE from 'three/webgpu';
import { perlin, smoothstep } from '../../core/noise.ts';
const NA = 88, TAU = Math.PI * 2;
export function buildHat(): THREE.BufferGeometry {
  const cx = 1, cy = 1383, cz = 495, A = 80.5, Bz = 101.5, H = 106, tilt = 0.075;
  interface Row { f: (a: number) => [number, number, number]; v: number; id: number; ao: number }
  const ell = (a: number, k: number, grow = 0): [number, number] => [Math.sin(a) * (A * k + grow), -Math.cos(a) * (Bz * k + grow)];
  const crown = (t: number, off: number) => (a: number): [number, number, number] => { // t: 0 at the brim, 1 at the centre of the top
    const side = Math.min(1, t / 0.62), top = Math.max(0, (t - 0.62) / 0.38), k = (1 - 0.17 * side ** 1.6) * (top > 0 ? Math.sqrt(Math.max(0, 1 - top)) * (1 - 0.0 * top) : 1), round = top > 0 ? 1 : 1 - 0.0 * side; let [x, z] = ell(a, k * round, off * (1 - top));
    let y = H * (side < 1 ? Math.sin(side * Math.PI * 0.5) ** 0.82 : 1) + off * Math.min(1, side * side + top) + 7 * Math.sin(top * Math.PI * 0.5) ** 0.5 * (top > 0 ? 1 : 0);
    const front = -z / Bz, u = x / A; // front 1 .. back -1
    y -= smoothstep(0.55, 0.72, t) * (25 * Math.exp(-((u / 0.3) ** 2)) * smoothstep(-0.95, -0.2, front) + 7 * front * front * Math.sign(-front) * -1);
    const pinch = Math.exp(-(((Math.abs(a > Math.PI ? a - TAU : a) - 0.62) / 0.3) ** 2)) * Math.exp(-(((side - 0.86 + top) / 0.33) ** 2)); x *= 1 - 0.24 * pinch; z += 9 * pinch;
    const w = perlin(Math.sin(a) * 1.7 + 4, Math.cos(a) * 1.7, t * 3) * 3.2 * side; return [x + Math.sin(a) * w, y, z - Math.cos(a) * w];
  };
  const brim = (r: number, off: number) => (a: number): [number, number, number] => { // r: 0 at the crown, 1 at the edge
    const wdt = 77 + 4 * Math.cos(a * 2) + 2.5 * perlin(Math.sin(a) * 2, Math.cos(a) * 2, 7) * 2, [x, z] = ell(a, 1, wdt * r + 1), c = Math.cos(a), s = Math.abs(Math.sin(a));
    const y = r * r * (27 * s ** 2.2 - 19 * Math.max(0, c) ** 2 - 9 * Math.max(0, -c) ** 2) + r ** 3 * perlin(Math.sin(a) * 2.4 + 2, Math.cos(a) * 2.4, 1.5) * 13 + 2.5 * (1 - r) ** 6; return [x * (1 - 0.07 * r * r * s), y + off, z];
  };
  const rows: Row[] = []; let v = 0; const push = (f: Row['f'], id = 0, ao = 1) => rows.push({ f, v, id, ao });
  for (let i = 0; i <= 13; i++) push(crown(1 - (i / 13) * 0.4 - (i === 0 ? 1e-4 : 0), 0));
  for (let i = 1; i <= 6; i++) push(crown(0.6 - (i / 6) * 0.42, 0), 0, 1);
  push(crown(0.172, 0.1), 0, 0.7); push(crown(0.17, 1.9), 1, 0.95); push(crown(0.12, 2.3), 1); push(crown(0.06, 2.4), 1, 0.9); push(crown(0.015, 2.4), 1, 0.7); push(crown(0.01, 1), 1, 0.45);
  for (let i = 0; i <= 12; i++) push(brim(i / 12, 0.6), 0, 0.55 + 0.45 * smoothstep(0, 0.22, i / 12));
  push(brim(1.012, -0.2), 0); push(brim(1.012, -1.6), 0, 0.9); for (const r of [0.99, 0.85, 0.7, 0.55, 0.4, 0.25, 0.1, 0]) push(brim(r, -2.2), 0.5, 0.5 + 0.4 * r);
  push((a) => { const [x, z] = ell(a, 0.985, -1); return [x, 1, z]; }, 0.75, 0.35); push((a) => { const [x, z] = ell(a, 0.96, -2); return [x, 34, z]; }, 0.75, 0.15);
  const W = NA + 1, n = rows.length * W, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), ax = new Float32Array(n * 4), idx: number[] = [], ct = Math.cos(tilt), st = Math.sin(tilt);
  rows.forEach((r, i) => { let step = 0; for (let j = 0; j <= NA; j++) { const [x, y, z] = r.f((j / NA) * TAU), k = i * W + j; const Y = y * ct + z * st, Z = z * ct - y * st; pos.set([(cx + x) * 1e-3, (cy + Y) * 1e-3, (cz + Z) * 1e-3], k * 3); if (i) step += Math.hypot(pos[k * 3]! - pos[(k - W) * 3]!, pos[k * 3 + 1]! - pos[(k - W) * 3 + 1]!, pos[k * 3 + 2]! - pos[(k - W) * 3 + 2]!) / W; } v += step; for (let j = 0; j <= NA; j++) { const k = i * W + j; uv.set([(j / NA) * 0.62, v], k * 2); ax.set([r.ao, r.id, 0, 0], k * 4); } if (i) for (let j = 0; j < NA; j++) { const a = (i - 1) * W + j; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aux', new THREE.BufferAttribute(ax, 4)); g.setIndex(idx); g.computeVertexNormals();
  const nr = g.attributes.normal!; if (nr.getY(5 * W + 3) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  for (let i = 0; i < rows.length; i++) { const a = i * W, b = a + NA, q = new THREE.Vector3(nr.getX(a) + nr.getX(b), nr.getY(a) + nr.getY(b), nr.getZ(a) + nr.getZ(b)).normalize(); nr.setXYZ(a, q.x, q.y, q.z); nr.setXYZ(b, q.x, q.y, q.z); }
  const sj = new Uint8Array(n * 4), sw = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { sj[i * 4] = 2; sw[i * 4] = 255; } g.setAttribute('skinIndex', new THREE.BufferAttribute(sj, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); return g;
}
