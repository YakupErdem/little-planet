/** Joinery and masonry primitives for the cottage. All timber is a real, bevelled, individually warped board. */
import * as THREE from 'three/webgpu';
import { mergeVertices, setAux, spline, sweep, type Geo, type P3 } from '../../geo/builders.ts';
import { Rng } from '../../core/rng.ts';
import { fbm, perlin } from '../../core/noise.ts';

export type MatKey = 'paint' | 'siding' | 'bare' | 'shake' | 'stone' | 'metal' | 'glass' | 'glow' | 'soft' | 'leaf';
/** Collects geometry per material. */
export class Kit {
  readonly parts = new Map<MatKey, Geo[]>();
  readonly rng = new Rng(4127);
  add(k: MatKey, ...g: Geo[]) { const a = this.parts.get(k); if (a) a.push(...g); else this.parts.set(k, [...g]); }
}

export interface BoardOpts {
  bevel?: number; segs?: number; rnd?: number;
  /** Extra paint loss 0..1; add an integer to pick an alternative paint. */
  w?: number; dirt?: number; v0?: number; u0?: number;
  /** End cuts: shift along the board per metre of width (shear), at start and end. */
  cutA?: number; cutB?: number;
  /** Keep the grain straight where `warp` changes the cross-section. */
  uvFollow?: boolean;
  capA?: boolean; capB?: boolean; back?: boolean;
  /** Mutates a local point: x across, y along (0..L), z out of the face. */
  warp?: (p: THREE.Vector3, L: number) => void;
}
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();

/** Rectangular board from a to b; `face` is the outward side, w its width across, t its thickness. */
export function beam(a: P3, b: P3, face: P3, w: number, t: number, o: BoardOpts = {}): Geo {
  Y.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = Y.length(); Y.divideScalar(L);
  Z.set(...face); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); X.crossVectors(Y, Z);
  M.makeBasis(X, Y, Z).setPosition(...a);
  const bv = Math.min(o.bevel ?? 0.003, w / 2.2, t / 2.2), segs = o.segs ?? 1, hw = w / 2, ht = t / 2, { cutA = 0, cutB = 0, back = true, rnd = 0.5, dirt = 0, v0 = 0, u0 = 0 } = o;
  // ring: per main side two vertices [x, z, uvx, nx, nz]
  const side = (iw: number, it: number): number[][] => [
    [-iw + bv, it, bv, 0, 1], [iw - bv, it, w - bv, 0, 1], [iw, it - bv, w + bv, 1, 0], [iw, -it + bv, w + t - bv, 1, 0],
    [iw - bv, -it, w - bv, 0, -1], [-iw + bv, -it, bv, 0, -1], [-iw, -it + bv, -t + bv, -1, 0], [-iw, it - bv, -bv, -1, 0]];
  const rings: [number, number][] = [[0, bv]]; // y, inset
  for (let i = 0; i <= segs; i++) rings.push([bv + (L - 2 * bv) * (i / segs), 0]);
  rings.push([L, bv]);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], aux: number[] = [], idx: number[] = [], p = new THREE.Vector3(), aw = o.w ?? 0;
  const vert = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, e: number, d = dirt) => {
    const k = y / L; p.set(x, y + (cutA * (1 - k) + cutB * k) * x, z); o.warp?.(p, L);
    if (o.uvFollow) u += nz ? p.x - x : nx > 0 ? z - p.z : p.z - z;
    pos.push(p.x, p.y, p.z); nor.push(nx, ny, nz); uv.push(u + u0, v + v0); aux.push(e, d, rnd, aw); return pos.length / 3 - 1;
  };
  const quad = (a0: number, b0: number, c0: number, d0: number) => idx.push(a0, b0, c0, a0, c0, d0);
  const face8: number[][] = [], bev8: number[][] = [];
  for (const [y, ins] of rings) {
    const s = side(hw - ins, ht - ins), e = ins > 0 ? 1 : 0;
    face8.push(s.map((q) => vert(q[0]!, y, q[1]!, q[3]!, 0, q[4]!, q[2]!, y, e)));
    bev8.push(s.map((q) => vert(q[0]!, y, q[1]!, q[3]!, 0, q[4]!, q[2]!, y, 1)));
  }
  for (let r = 0; r < rings.length - 1; r++) {
    if (r === 0 && o.capA === false) continue; if (r === rings.length - 2 && o.capB === false) continue;
    for (let k = 0; k < 8; k++) {
      if (!back && k >= 3 && k <= 5) continue;
      const src = k % 2 ? bev8 : face8, n = (k + 1) % 8;
      quad(src[r]![k]!, src[r]![n]!, src[r + 1]![n]!, src[r + 1]![k]!);
    }
  }
  for (const [y, ny, on] of [[0, -1, o.capA !== false], [L, 1, o.capB !== false]] as const) if (on) {
    const c = side(hw - bv, ht - bv).map((q) => vert(q[0]!, y, q[1]!, 0, ny, 0, q[0]! * 0.4 + 0.3, v0 + q[1]! * 0.4, 0.2, Math.min(1, dirt + 0.45)));
    for (let k = 1; k < 7; k++) if (ny > 0) idx.push(c[0]!, c[k]!, c[k + 1]!); else idx.push(c[0]!, c[k + 1]!, c[k]!);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 4));
  // ring order runs clockwise seen from +Y, so side quads need flipping
  for (let i = 0; i < idx.length; i += 3) {
    const [i0, i1, i2] = [idx[i]!, idx[i + 1]!, idx[i + 2]!], ax = pos[i1 * 3]! - pos[i0 * 3]!, ay = pos[i1 * 3 + 1]! - pos[i0 * 3 + 1]!, az = pos[i1 * 3 + 2]! - pos[i0 * 3 + 2]!, bx = pos[i2 * 3]! - pos[i0 * 3]!, by = pos[i2 * 3 + 1]! - pos[i0 * 3 + 1]!, bz = pos[i2 * 3 + 2]! - pos[i0 * 3 + 2]!;
    let s = 0; for (const q of [i0, i1, i2]) s += (ay * bz - az * by) * nor[q * 3]! + (az * bx - ax * bz) * nor[q * 3 + 1]! + (ax * by - ay * bx) * nor[q * 3 + 2]!;
    if (s < 0) { idx[i + 1] = i2; idx[i + 2] = i1; }
  }
  g.setIndex(idx); return g.applyMatrix4(M);
}

/** Wall-local frame: u along the wall, y up, d outward. */
export interface Frame { o: P3; u: P3; n: P3 }
export const at3 = (f: Frame, u: number, y: number, d: number): P3 => [f.o[0] + f.u[0] * u + f.n[0] * d, y, f.o[2] + f.u[2] * u + f.n[2] * d];
/** Place a geometry modelled with X = along the wall, Y = up, Z = outward. (u, up, n) is left-handed, so winding flips. */
export function inFrame(f: Frame, g0: Geo): Geo {
  const g = g0.index ? g0 : mergeVertices(g0, 1e-5);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(...f.u), new THREE.Vector3(0, 1, 0), new THREE.Vector3(...f.n)).setPosition(...f.o));
  const i = g.index!; for (let k = 0; k < i.count; k += 3) { const t = i.getX(k + 1); i.setX(k + 1, i.getX(k + 2)); i.setX(k + 2, t); }
  return g;
}

/** Round stick through points; uv in metres. */
export function rod(pts: readonly P3[], r: number | ((t: number, a: number) => number), segs = 10, radial = 8, aux: [number, number, number, number] = [0.25, 0, 0.5, 0], caps = true): Geo {
  const g = sweep(spline(pts), r, segs, radial, caps), rm = typeof r === 'number' ? r : r(0.5, 0), u = g.attributes.uv!;
  for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * Math.PI * 2 * rm);
  return setAux(g, aux);
}

/** Parametric sheet, u,v in 0..1. */
export function sheet(nu: number, nv: number, f: (u: number, v: number) => P3, uvScale: [number, number] = [1, 1], aux: ((u: number, v: number) => [number, number, number, number]) | [number, number, number, number] = [0, 0, 0, 0]): Geo {
  const pos: number[] = [], uv: number[] = [], ax: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; pos.push(...f(u, v)); uv.push(u * uvScale[0], v * uvScale[1]); ax.push(...(typeof aux === 'function' ? aux(u, v) : aux)); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aux', new THREE.Float32BufferAttribute(ax, 4)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Hand-laid field stone centred on the origin; a rounded, slightly faceted boulder with flat-ish faces. */
export function stone(w: number, h: number, d: number, seed: number, seg: [number, number, number] = [4, 3, 2], kind = 0, k = 8, cull = 0): Geo {
  let g: Geo = new THREE.BoxGeometry(2, 2, 2, ...seg); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  if (cull) { const q = g.attributes.position!, ix = g.index!, keep: number[] = []; for (let i = 0; i < ix.count; i += 3) { const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]; if (!t.every((j) => q.getZ(j) * cull > 0.99)) keep.push(...t); } g.setIndex(keep); } // bedded side is never seen
  const p = g.attributes.position!, e: number[] = [], sx = Math.sin(seed * 12.7) * 0.13, sy = Math.sin(seed * 7.1) * 0.12;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const s = Math.pow(Math.abs(x) ** k + Math.abs(y) ** k + Math.abs(z) ** k, -1 / k); e.push(Math.min(1, Math.max(0, (1 - s) * 7)));
    const n = 1 + 0.11 * perlin(x * 1.3 + seed * 3.7, y * 1.3 + seed, z * 1.3), n2 = 0.05 * perlin(x * 3 + seed, y * 3, z * 3 + seed * 2.3);
    x *= s; y *= s; z *= s;
    p.setXYZ(i, (x * (n + n2) + y * sx * (1 - Math.abs(x) * 0.6)) * w / 2, (y * (n - n2) + x * sy * (1 - Math.abs(y) * 0.6)) * h / 2, z * (n + n2) * d / 2);
  }
  g.computeVertexNormals(); const r = Math.abs(Math.sin(seed * 91.7) * 437.5) % 1;
  return setAux(g, (q, _n, i) => [e[i]!, Math.min(1, Math.max(0, 0.95 - Math.abs(q.z) / (d / 2)) * 2.2), r, kind]); // faces are clean, flanks sit in the joint
}

/** Random rubble: fills W x H with interlocking stones of very different sizes. Rects are [x, y, w, h]. */
export function rubble(W: number, H: number, cell: number, r: Rng, big = 5): [number, number, number, number][] {
  const nx = Math.max(2, Math.round(W / cell)), ny = Math.max(1, Math.round(H / cell)), cx = W / nx, cy = H / ny, used = new Uint8Array(nx * ny), out: [number, number, number, number][] = [];
  const free = (x: number, y: number, w: number, h: number) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= nx || j >= ny || used[j * nx + i]) return false; return true; };
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    if (used[y * nx + x]) continue;
    const roll = r.next(); let w = roll < 0.3 ? r.int(3, big) : roll < 0.8 ? r.int(2, 3) : r.int(1, 2), h = roll < 0.3 ? r.int(2, 3) : roll < 0.8 ? r.int(1, 2) : 1;
    while (w > 1 && !free(x, y, w, h)) w--; while (h > 1 && !free(x, y, w, h)) h--;
    if (w === 1 && free(x + 1, y, 1, h)) w = 2;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) used[j * nx + i] = 1;
    out.push([x * cx, y * cy, w * cx, h * cy]);
  }
  return out;
}

/** Per-vertex colour for soft goods. */
export function tint(g: Geo, c: P3 | ((p: THREE.Vector3, i: number) => P3)): Geo {
  const p = g.attributes.position!, a = new Float32Array(p.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) a.set(typeof c === 'function' ? c(v.fromBufferAttribute(p, i), i) : c, i * 3);
  g.setAttribute('tint', new THREE.BufferAttribute(a, 3)); return g;
}
export const wob = (x: number, y: number, z: number) => fbm(x, y, z, 2);
