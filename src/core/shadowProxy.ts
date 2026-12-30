/**
 * Shadow passes do not care about materials, so the static meshes hanging from one node can cast as a single mesh.
 * The proxies live on layer 2, which only the shadow cameras see.
 */
import * as THREE from 'three/webgpu';
export const SHADOW_LAYER = 2;

export function mergeShadowCasters(root: THREE.Object3D): { before: number; after: number } {
  root.updateMatrixWorld(true);
  const groups = new Map<THREE.Object3D, THREE.Mesh[]>(); let before = 0, after = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || !m.castShadow || !m.visible) return; before++;
    const mat = m.material as THREE.NodeMaterial & { positionNode?: unknown; castShadowNode?: unknown };
    // anything displaced, skinned, instanced, cut out or see-through keeps its own shadow
    if (Array.isArray(mat) || mat.positionNode || mat.castShadowNode || mat.transparent || mat.alphaTest > 0 || (mat as unknown as { maskNode?: unknown }).maskNode || (m as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh || (m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh || m.children.length || !m.parent) { after++; return; }
    const g = groups.get(m.parent); if (g) g.push(m); else groups.set(m.parent, [m]);
  });
  const v = new THREE.Vector3(), shared = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  for (const [parent, list] of groups) {
    after++; if (list.length < 2) continue;
    let nv = 0, ni = 0; for (const m of list) { const g = m.geometry; nv += g.attributes.position!.count; ni += g.index?.count ?? g.attributes.position!.count; }
    const pos = new Float32Array(nv * 3), idx = new Uint32Array(ni); let vo = 0, io = 0;
    for (const m of list) {
      m.updateMatrix(); const p = m.geometry.attributes.position!, ix = m.geometry.index;
      for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m.matrix).toArray(pos, (vo + i) * 3);
      const n = ix?.count ?? p.count; for (let i = 0; i < n; i++) idx[io + i] = vo + (ix ? ix.getX(i) : i);
      vo += p.count; io += n; m.castShadow = false;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    const proxy = new THREE.Mesh(g, shared); proxy.name = 'shadow-proxy'; proxy.castShadow = true; proxy.layers.set(SHADOW_LAYER); parent.add(proxy);
  }
  return { before, after };
}
