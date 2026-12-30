/** Finds where drops land and fall on finished models, by sampling their geometry once at load. */
import * as THREE from 'three/webgpu';
import { Rng } from '../core/rng.ts';

/** Points on the upper skin of `root`, in the space of `frame`. */
export function surfacePoints(root: THREE.Object3D, frame: THREE.Matrix4): THREE.Vector3[] {
  const inv = frame.clone().invert(), m = new THREE.Matrix4(), r = new Rng(9), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3(), top = new Map<string, THREE.Vector3>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh & { isInstancedMesh?: boolean }, g = mesh.geometry; if (!mesh.isMesh || mesh.isInstancedMesh || (mesh as unknown as THREE.SkinnedMesh).isSkinnedMesh || !g?.attributes.position || (mesh.material as THREE.Material).transparent || !(mesh.layers.mask & 1)) return;
    m.multiplyMatrices(inv, o.matrixWorld); const p = g.attributes.position, ix = g.index, tri = (ix ? ix.count : p.count) / 3;
    for (let t = 0; t < tri; t++) {
      const i = (k: number) => (ix ? ix.getX(t * 3 + k) : t * 3 + k); A.fromBufferAttribute(p, i(0)).applyMatrix4(m); B.fromBufferAttribute(p, i(1)).applyMatrix4(m); C.fromBufferAttribute(p, i(2)).applyMatrix4(m);
      n.crossVectors(B.sub(A), e.copy(C).sub(A)); const area = n.length() / 2; if (area < 1e-7 || Math.abs(n.y) / (2 * area) < 0.45) continue; C.sub(A);
      for (let k = area * 2600 + r.next(); k >= 1; k--) { let u = r.next(), v = r.next(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const q = A.clone().addScaledVector(B, u).addScaledVector(C, v), key = `${Math.round(q.x / 0.045)},${Math.round(q.z / 0.045)}`, was = top.get(key); if (!was || was.y < q.y) top.set(key, q); }
    }
  });
  return [...top.values()].filter((q) => q.y > 0.2);
}

/** Lowest leaves of the crowns and the edges of the farmhouse roofs. */
export function dripPoints(trees: THREE.Object3D[], house: THREE.Object3D | null): { p: THREE.Vector3; r: number }[] {
  const out: { p: THREE.Vector3; r: number }[] = [], v = new THREE.Vector3(), l = new THREE.Vector3(), im = new THREE.Matrix4();
  for (const t of trees) {
    const inv = t.matrixWorld.clone().invert(), low = new Map<string, THREE.Vector3>();
    t.traverse((o) => {
      const mesh = o as THREE.InstancedMesh, mat = mesh.material as THREE.Material & { translucencyNode?: unknown }; if (!mesh.isMesh || mat.translucencyNode === undefined) return;
      const p = mesh.geometry.attributes.position!, n = p.count, inst = mesh.isInstancedMesh ? mesh.count : 1;
      for (let i = 0; i < inst; i += Math.max(1, (inst / 300) | 0)) { if (mesh.isInstancedMesh) mesh.getMatrixAt(i, im); for (let k = 0; k < n; k += Math.max(1, (n / (inst > 1 ? 4 : 4000)) | 0)) { v.fromBufferAttribute(p, k); if (mesh.isInstancedMesh) v.applyMatrix4(im); v.applyMatrix4(mesh.matrixWorld); l.copy(v).applyMatrix4(inv); if (l.y < 0.35) continue; const key = `${Math.round(l.x / 0.3)},${Math.round(l.z / 0.3)}`, was = low.get(key); if (!was || l.y < was.y) low.set(key, l.clone()); } }
    });
    for (const q of low.values()) out.push({ p: q.applyMatrix4(t.matrixWorld), r: 0.16 });
  }
  if (house) for (let i = 0; i < 44; i++) { const x = -2.1 + (4.2 * i) / 43; out.push({ p: house.localToWorld(new THREE.Vector3(x, 2.27, -2.42)), r: 0.03 }, { p: house.localToWorld(new THREE.Vector3(x, 2.6, 2.34)), r: 0.03 }); }
  return out;
}
