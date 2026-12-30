/** Seated pose of the driver. Chassis space in millimetres: +Y up, -Z forward, +X right; the figure is modelled in this pose. */
import { MOWER } from '../../vehicle/spec.ts';
import { add, cross, len, lerp, mul, norm, sub, type RV, type V } from '../arms/vec.ts';
export const mm = (p: RV): V => mul(p, 1000);
export const SHOULDER = mm(MOWER.shoulders[1]); // right one; the figure is mirrored, details are not
const THIGH = 425, SHIN = 405;
export const HIP: V = [92, 692, 500], ANKLE: V = [317, 421, -62];
/** Boot sole follows the plate: flat under the heel, toes a little up the ramp. */
export const PITCH = 0.17, TOE_OUT = 0.13;
export const KNEE = ((): V => { const d = sub(ANKLE, HIP), L = Math.min(len(d), THIGH + SHIN - 1), u = norm(d), a = (THIGH ** 2 - SHIN ** 2 + L * L) / (2 * L), h = Math.sqrt(THIGH ** 2 - a * a), up = norm(add([0, 1, 0], u, -u[1])), side = norm(cross(up, u)), out = side[0] < 0 ? mul(side, -1) : side; return add(add(HIP, u, a), norm(add(mul(up, 0.955), out, 0.2)), h); })();
/** Boot frame: origin on the sole under the ankle, f forward, u up out of the sole, s to the outside. */
export const BOOT = (() => { const f = norm([Math.sin(TOE_OUT) * Math.cos(PITCH), Math.sin(PITCH), -Math.cos(TOE_OUT) * Math.cos(PITCH)]), s0 = norm(cross(f, [0, 1, 0])), s = s0[0] < 0 ? mul(s0, -1) : s0, c = cross(s, f), u = c[1] < 0 ? mul(c, -1) : c; return { f, u, s, o: add(ANKLE, u, -108) }; })();
export const bootPt = (f: number, u: number, s: number): V => add(add(add(BOOT.o, BOOT.f, f), BOOT.u, u), BOOT.s, s);
/** Pivots, metres. */
export const PIVOT = { spine: [0, 0.725, 0.535] as const, head: [0, 1.185, 0.5] as const };
export const BODY_BONES = ['root', 'spine', 'head', 'breath'] as const;
export const HEAD: V = [0, 1330, 482];
export { lerp };
