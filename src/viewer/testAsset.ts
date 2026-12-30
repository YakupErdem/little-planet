import * as THREE from 'three/webgpu';
import type { Asset } from '../core/asset.ts';
import { at, merge, roundedBox, sweep, spline, lathe } from '../geo/builders.ts';
/** Lighting sanity check. */
export function createTest(): Asset {
  const m = new THREE.MeshStandardNodeMaterial({ color: 0x9a4032, roughness: 0.4 });
  const g = merge([at(roundedBox(0.6, 0.6, 0.6, 0.03), [0, 0.3, 0]), at(sweep(spline([[-1, 0, 0], [-0.9, 1, 0.2], [-0.4, 1.3, 0]]), 0.05), [0, 0, 0]), at(lathe([[0, 0], [0.3, 0], [0.32, 0.05], [0.2, 0.5], [0, 0.52]]), [0.9, 0, 0])]);
  const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true;
  return { object: o };
}
