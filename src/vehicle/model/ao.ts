/** Ambient visibility baked per vertex: voxelise the assembled machine, then march a cosine-weighted hemisphere from every vertex. */
import * as THREE from 'three/webgpu';
import type { Geo } from './kit.ts';

export interface Occluder { g: Geo; m?: THREE.Matrix4 }
export class VoxelAO {
  private vox: Uint8Array; private nx: number; private ny: number; private nz: number; private o: THREE.Vector3; private h: number;
  constructor(occ: Occluder[], h = 0.016) {
    this.h = h; const box = new THREE.Box3(), b = new THREE.Box3();
    for (const { g, m } of occ) { g.computeBoundingBox(); b.copy(g.boundingBox!); if (m) b.applyMatrix4(m); box.union(b); }
    box.expandByScalar(h * 2); this.o = box.min.clone();
    const s = box.getSize(new THREE.Vector3()); this.nx = Math.ceil(s.x / h); this.ny = Math.ceil(s.y / h); this.nz = Math.ceil(s.z / h);
    this.vox = new Uint8Array(this.nx * this.ny * this.nz);
    const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3();
    for (const { g, m } of occ) {
      const p = g.attributes.position as THREE.BufferAttribute, ix = g.index!.array;
      for (let i = 0; i < ix.length; i += 3) {
        A.fromBufferAttribute(p, ix[i]!); B.fromBufferAttribute(p, ix[i + 1]!); D.fromBufferAttribute(p, ix[i + 2]!); if (m) { A.applyMatrix4(m); B.applyMatrix4(m); D.applyMatrix4(m); }
        const n = Math.min(64, Math.ceil(Math.max(A.distanceTo(B), B.distanceTo(D), D.distanceTo(A)) / (h * 0.8)));
        for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) { const a = u / n, c = v / n, d = 1 - a - c; this.mark(A.x * d + B.x * a + D.x * c, A.y * d + B.y * a + D.y * c, A.z * d + B.z * a + D.z * c); }
      }
    }
  }
  private mark(x: number, y: number, z: number) { this.vox[((((z - this.o.z) / this.h) | 0) * this.ny + (((y - this.o.y) / this.h) | 0)) * this.nx + (((x - this.o.x) / this.h) | 0)] = 1; }
  /** Fill the `ao` attribute. `reach` is how far occluders matter. Vertices share results per position+normal cell. */
  bake(g: Geo, m?: THREE.Matrix4, reach = 0.36, rays = 26) {
    const p = g.attributes.position as THREE.BufferAttribute, nAttr = g.attributes.normal as THREE.BufferAttribute, ao = g.attributes.ao as THREE.BufferAttribute;
    const P = new THREE.Vector3(), N = new THREE.Vector3(), nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null, { h, nx, ny, nz, vox, o } = this, steps = Math.ceil(reach / h);
    const memo = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      P.fromBufferAttribute(p, i); N.fromBufferAttribute(nAttr, i); if (m) { P.applyMatrix4(m); N.applyMatrix3(nm!).normalize(); }
      const key = `${Math.round(P.x * 160)},${Math.round(P.y * 160)},${Math.round(P.z * 160)},${Math.round(N.x * 3)},${Math.round(N.y * 3)},${Math.round(N.z * 3)}`;
      let r = memo.get(key);
      if (r === undefined) {
        const sx = (P.x - o.x) / h + N.x * 1.75, sy = (P.y - o.y) / h + N.y * 1.75, sz = (P.z - o.z) / h + N.z * 1.75; let vis = 0;
        for (let k = 0; k < rays; k++) {
          // cosine hemisphere: unit normal + unit sphere (Fibonacci)
          const yy = 1 - (2 * (k + 0.5)) / rays, rr = Math.sqrt(1 - yy * yy), a = k * 2.399963; let dx = N.x + Math.cos(a) * rr, dy = N.y + yy, dz = N.z + Math.sin(a) * rr; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
          let hit = 1;
          for (let s = 0; s < steps; s++) {
            const x = (sx + dx * s) | 0, y = (sy + dy * s) | 0, z = (sz + dz * s) | 0;
            if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) break;
            if (vox[(z * ny + y) * nx + x]) { hit = (s / steps) * 0.75; break; }
          }
          vis += hit;
        }
        r = vis / rays; memo.set(key, r);
      }
      ao.setX(i, Math.min(1, r * 1.06));
    }
  }
}
