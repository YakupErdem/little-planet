/** Marks that shots leave behind: a pool of small quads that ride the same bones as the things they were left on. */
import * as THREE from 'three/webgpu';
import { createMarkMaterial } from './material.ts';

const N = 128, C = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
export const MARK = { paper: 0, metal: 1, wood: 2, ground: 3 } as const;
export class Marks {
  readonly mesh: THREE.SkinnedMesh; private offsets: THREE.Vector3[]; private head = 0; private kinds = new Int8Array(N).fill(-1); private on = new Uint8Array(N); private P: THREE.BufferAttribute; private M: THREE.BufferAttribute; private S: THREE.BufferAttribute; private Nn: THREE.BufferAttribute; private x = new THREE.Vector3(); private y = new THREE.Vector3(); private z = new THREE.Vector3();
  constructor(skeleton: THREE.Skeleton, offsets: THREE.Vector3[]) {
    this.offsets = offsets; const g = new THREE.BufferGeometry(), at = (n: number, A: typeof Float32Array | typeof Uint8Array = Float32Array) => { const a = new THREE.BufferAttribute(new A(N * 4 * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.P = at(3); this.Nn = at(3); this.M = at(4); this.S = at(4, Uint8Array); const w = at(4); for (let i = 0; i < N * 4; i++) { w.setX(i, 1); this.Nn.setXYZ(i, 0, 1, 0); }
    g.setAttribute('position', this.P); g.setAttribute('normal', this.Nn); g.setAttribute('aMark', this.M); g.setAttribute('skinIndex', this.S); g.setAttribute('skinWeight', w);
    const ix: number[] = []; for (let i = 0; i < N; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); g.setIndex(ix);
    this.mesh = new THREE.SkinnedMesh(g, createMarkMaterial()); this.mesh.bind(skeleton, new THREE.Matrix4()); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 1; this.mesh.name = 'range-marks'; this.mesh.visible = false;
  }
  /** `p` and `n` in the space of the bone (the world for bone 0). `size` is the half width in metres. */
  add(kind: number, bone: number, p: THREE.Vector3, n: THREE.Vector3, size: number) {
    const i = this.head; this.head = (this.head + 1) % N; this.kinds[i] = kind; this.on[i] = bone; const o = this.offsets[bone]!, a = Math.random() * 6.283, z = this.z.copy(n).normalize(), x = this.x.set(Math.abs(z.y) < 0.9 ? 0 : 1, Math.abs(z.y) < 0.9 ? 1 : 0, 0).cross(z).normalize(), y = this.y.crossVectors(z, x);
    // splinters follow the grain, everything else is turned at random
    const c = kind === MARK.wood ? 1 : Math.cos(a), s = kind === MARK.wood ? 0 : Math.sin(a), rnd = Math.random();
    C.forEach(([u, v], k) => { const U = (u * c - v * s) * size, V = (u * s + v * c) * size, j = i * 4 + k; this.P.setXYZ(j, p.x + o.x + x.x * U + y.x * V + z.x * 0.0015, p.y + o.y + x.y * U + y.y * V + z.y * 0.0015, p.z + o.z + x.z * U + y.z * V + z.z * 0.0015); this.Nn.setXYZ(j, z.x, z.y, z.z); this.M.setXYZW(j, u, v, kind, rnd); this.S.setXYZW(j, bone, 0, 0, 0); });
    this.flush(i, 1); this.mesh.visible = true;
  }
  /** Fresh paper. */
  clear(kind: number, bone = -1) { for (let i = 0; i < N; i++) if (this.kinds[i] === kind && (bone < 0 || this.on[i] === bone)) { this.kinds[i] = -1; for (let k = 0; k < 4; k++) this.P.setXYZ(i * 4 + k, 0, 0, 0); this.flush(i, 1); } }
  private flush(i: number, n: number) { for (const a of [this.P, this.Nn, this.M, this.S]) { a.addUpdateRange(i * 4 * a.itemSize, n * 4 * a.itemSize); a.needsUpdate = true; } }
}
