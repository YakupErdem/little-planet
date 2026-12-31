/** Contract every world asset implements. */
import * as THREE from 'three/webgpu';
import type { V3 } from './sphere.ts';

export interface FrameInfo {
  time: number; dt: number;
  camera: THREE.PerspectiveCamera;
  /** Mower position and velocity in world space. */
  playerPos: THREE.Vector3; playerVel: THREE.Vector3;
  /** Sun elevation at the player, degrees; negative after sunset. */
  sunElevation: number;
  /** 0 day .. 1 night at the player. */
  night: number;
  /** CPU gust strength 0..1.3 near the player. */
  gust: number;
}
/** Collider in asset-local XZ (metres). Capsule if x2/z2 given. */
export interface ColliderDef { x: number; z: number; r: number; x2?: number; z2?: number; height?: number }
export interface Asset {
  /** Local space: origin on the ground, +Y up, -Z forward/front, +X right, metres. */
  object: THREE.Object3D;
  colliders?: ColliderDef[];
  update?(f: FrameInfo): void;
  /** Anything the integrator or audio needs, e.g. named anchors. */
  anchors?: Record<string, THREE.Object3D>;
}
export interface WorldCollider { a: V3; b: V3; r: number; /** stops legs, but one can hold something over it */ low?: boolean }

/** World matrix for an object standing on the planet at `dir`, `radius` from the centre. */
export function placeOnPlanet(o: THREE.Object3D, frame: { up: V3; right: V3; back: V3 }, radius: number) {
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...frame.right), new THREE.Vector3(...frame.up), new THREE.Vector3(...frame.back));
  o.quaternion.setFromRotationMatrix(m);
  o.position.set(...frame.up).multiplyScalar(radius);
  o.updateMatrixWorld(true);
}
