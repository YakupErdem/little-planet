/** Where the sun and the moon stand. Fixed in normal play; the weather panel may turn the sky, and everything that needs the sun on the CPU reads it here. */
import * as THREE from 'three/webgpu';
import { MOON_DIR, SUN_DIR, type V3 } from '../core/sphere.ts';
import { U } from '../core/uniforms.ts';

export const sun = { dir: [...SUN_DIR] as V3, moon: [...MOON_DIR] as V3 };
const S0 = new THREE.Vector3(...SUN_DIR), M0 = new THREE.Vector3(...MOON_DIR), q = new THREE.Quaternion(), v = new THREE.Vector3(), a = new THREE.Vector3(), up = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3();
/** Turns the whole sky, sun and moon together, so that the sun ends up in direction `d`. */
export function setSun(d: THREE.Vector3) {
  q.setFromUnitVectors(S0, a.copy(d).normalize()); U.sunDir.value.copy(a); sun.dir[0] = a.x; sun.dir[1] = a.y; sun.dir[2] = a.z;
  v.copy(M0).applyQuaternion(q); U.moonDir.value.copy(v); sun.moon[0] = v.x; sun.moon[1] = v.y; sun.moon[2] = v.z;
}
/** Azimuth reference that does not depend on the sun: "north" is the planet's -Z pole side, projected to the ground. */
function frame(pos: THREE.Vector3) { up.copy(pos).normalize(); n.set(0, 0, -1); if (Math.abs(up.z) > 0.96) n.set(0, 1, 0); n.addScaledVector(up, -n.dot(up)).normalize(); e.crossVectors(n, up); }
/** Sun direction that stands at `elev`, `az` (degrees) for somebody at `pos`. */
export function sunFor(pos: THREE.Vector3, elev: number, az: number, out: THREE.Vector3) { frame(pos); const E = elev * Math.PI / 180, A = az * Math.PI / 180; return out.copy(n).multiplyScalar(Math.cos(A) * Math.cos(E)).addScaledVector(e, Math.sin(A) * Math.cos(E)).addScaledVector(up, Math.sin(E)); }
export function sunAnglesAt(pos: THREE.Vector3, dir: THREE.Vector3): { elev: number; az: number } { frame(pos); const s = THREE.MathUtils.clamp(dir.dot(up), -1, 1); return { elev: Math.asin(s) * 57.29578, az: (Math.atan2(dir.dot(e), dir.dot(n)) * 57.29578 + 360) % 360 }; }
export const HOME_SUN = S0;
