/** Torso sway shared by the arms and the body, so that sleeves and shirt meet at the same moving shoulders. */
import * as THREE from 'three/webgpu';
import type { MowerState } from '../../vehicle/spec.ts';
import type { BodyPose } from '../pose.ts';
/** Critically damped spring. */
export class Spring {
  x: number; v = 0;
  constructor(x = 0) { this.x = x; }
  to(target: number, omega: number, dt: number) { const e = Math.exp(-omega * dt), d = this.x - target, k = (this.v + omega * d) * dt; this.v = (this.v - omega * k) * e; this.x = target + (d + k) * e; return this.x; }
}
const PIVOT = new THREE.Vector3(0, 0.725, 0.535), clamp = THREE.MathUtils.clamp;
export const breath = (t: number) => Math.sin(t * 1.45 + 0.3) + 0.4 * Math.sin(t * 0.61);
/** Deterministic: two instances fed with the same state stay identical. */
export class Lean {
  /** chassis -> chassis transform of everything above the waist */
  readonly spine = new THREE.Matrix4();
  private p = new Spring(); private r = new Spring(); private y = new Spring(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private v = new THREE.Vector3();
  update(s: MowerState, dt: number, time: number) {
    const pitch = this.p.to(clamp(s.accel[0] * 0.012, -0.035, 0.035) + clamp(s.pitch * -0.25, -0.03, 0.03), 7, dt), roll = this.r.to(clamp(s.accel[1] * 0.012, -0.035, 0.035) - clamp(s.roll * 0.45, -0.05, 0.05), 6, dt), yaw = this.y.to(-clamp(s.wheelTurn, -1.9, 1.9) * 0.028, 6, dt);
    this.e.set(pitch + Math.sin(time * 0.47) * 0.0025, yaw, roll + Math.sin(time * 0.33 + 1) * 0.002); this.spine.makeRotationFromEuler(this.e);
    this.v.copy(PIVOT).applyMatrix4(this.spine); this.spine.setPosition(PIVOT.x - this.v.x - s.shake[0] * 0.7, PIVOT.y - this.v.y - s.shake[1] * 0.7 + breath(time) * 0.0012, PIVOT.z - this.v.z - s.shake[2] * 0.7);
  }
}

const pa = new THREE.Vector3(), pb = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), sc = new THREE.Vector3();
/** Torso between the seat and the walker's own balance. */
export function mixSpine(seated: THREE.Matrix4, pose: BodyPose, out: THREE.Matrix4) { if (pose.weight >= 1) return out.copy(pose.spine); seated.decompose(pa, qa, sc); pose.spine.decompose(pb, qb, sc); return out.compose(pa.lerp(pb, pose.weight), qa.slerp(qb, pose.weight), sc.set(1, 1, 1)); }
