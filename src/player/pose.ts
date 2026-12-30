/** What the walker tells the arms and the body each frame. All transforms are in figure space: the driver's own chassis coordinates, wherever he carries them. */
import * as THREE from 'three/webgpu';
import { legTarget, type LegTarget } from './body/legs.ts';

/** Hand target in LEFT-arm space (the right hand is given mirrored). Hand axes: X fingers, Y back of the hand, Z thumb. */
export interface HandTarget { /** 0 = on the steering wheel, 1 = here */ free: number; pos: THREE.Vector3; quat: THREE.Quaternion; /** 0 fist round the rim, 1 relaxed, 1.5 flat */ open: number; /** where the elbow points */ pole: THREE.Vector3; /** how far the fingers follow `grip` instead of `open`, and that grip: one quaternion per joint, thumb first */ hold: number; readonly grip: Float32Array }
export interface BodyPose {
  /** 0 = the seated driver is in charge, 1 = this pose is */
  weight: number; standing: boolean;
  spine: THREE.Matrix4; head: THREE.Euler;
  /** Clock and depth of the breath. */
  breath: number; breathDepth: number;
  hands: [HandTarget, HandTarget]; legs: [LegTarget, LegTarget];
  /** Written by the arms: direction of each upper arm (left-arm space), for the shoulders of the shirt. */
  upper: [THREE.Vector3, THREE.Vector3];
  /** Mower chassis to figure space: where the steering wheel is for the hands that still hold it. */
  chassis: THREE.Matrix4;
}
const hand = (): HandTarget => ({ free: 0, pos: new THREE.Vector3(-0.3, 0.55, 0.45), quat: new THREE.Quaternion(), open: 1, pole: new THREE.Vector3(-0.3, 0, 1), hold: 0, grip: new Float32Array(60) });
export const createBodyPose = (): BodyPose => ({ weight: 0, standing: false, spine: new THREE.Matrix4(), head: new THREE.Euler(0, 0, 0, 'YXZ'), breath: 0, breathDepth: 1, hands: [hand(), hand()], legs: [legTarget(-1), legTarget(1)], upper: [new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, -1, 0)], chassis: new THREE.Matrix4() });
