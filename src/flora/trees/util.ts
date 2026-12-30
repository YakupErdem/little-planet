import * as THREE from 'three/webgpu';
import type { ColliderDef, Asset } from '../../core/asset.ts';
export function part(g: THREE.BufferGeometry, m: THREE.Material, name: string, cast = true): THREE.Mesh {
  const o = new THREE.Mesh(g, m); o.name = name; o.castShadow = cast; o.receiveShadow = true; return o;
}
export function treeAsset(name: string, parts: THREE.Object3D[], colliders: ColliderDef[], extra: Partial<Asset> = {}): Asset {
  const o = new THREE.Group(); o.name = name; o.add(...parts); return { object: o, colliders, ...extra };
}
export const timed = <T>(name: string, f: () => T): T => { const t = performance.now(), r = f(); if (import.meta.env.DEV) console.info(`[trees] ${name} ${(performance.now() - t).toFixed(0)} ms`); return r; };
/** Named empty objects on the wood where birds may land: `perch0`, `perch1`... */
export function perches(points: readonly (readonly [number, number, number])[]): { objects: THREE.Object3D[]; anchors: Record<string, THREE.Object3D> } {
  const anchors: Record<string, THREE.Object3D> = {}, objects = points.map((p, i) => { const o = new THREE.Object3D(); o.position.set(...p); o.name = `perch${i}`; anchors[o.name] = o; return o; });
  return { objects, anchors };
}
