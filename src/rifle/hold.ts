/** Puts hands on the rifle: grips from gripData.ts, blended, turned into targets for the arm rig. */
import * as THREE from 'three/webgpu';
import type { HandTarget } from '../player/pose.ts';
import { FORE, UPPER } from '../player/arms/hand.ts';
import { GRIPS, type GripName } from './gripData.ts';
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
interface G { p: THREE.Vector3; q: THREE.Quaternion; f: Float32Array }
export const grips = Object.fromEntries(Object.entries(GRIPS).map(([k, g]) => [k, { p: V().fromArray(g.p), q: Q().fromArray(g.q), f: Float32Array.from(g.f) }])) as Record<GripName, G>;
const qa = Q(), qb = Q(), m = new THREE.Matrix4(), s = V(), C = new THREE.Matrix4().makeScale(-1, 1, 1);
/** Joint rotations: out = a towards b by t. */
export function mixFingers(out: Float32Array, a: Float32Array, b: Float32Array, t: number) { for (let i = 0; i < 60; i += 4) { qa.fromArray(a, i); if (t > 0) qa.slerp(qb.fromArray(b, i), t); qa.toArray(out, i); } }
/** A hand in rifle space, somewhere between two grips. Writes to `out`. */
export function mixGrip(out: G, a: G, b: G, t: number) { out.p.lerpVectors(a.p, b.p, t); out.q.copy(a.q).slerp(b.q, t); mixFingers(out.f, a.f, b.f, t); }
export const blankGrip = (): G => ({ p: V(), q: Q(), f: Float32Array.from(grips.hold.f) });
export type { G as Grip };
/** Hand target in the arm rig's left-arm space from a rifle matrix in figure space. */
export function place(o: HandTarget, side: 0 | 1, rifle: THREE.Matrix4, g: G) { m.copy(rifle); if (side) m.premultiply(C).multiply(C); o.pos.copy(g.p).applyMatrix4(m); m.decompose(s, qa, s); o.quat.copy(qa).multiply(g.q); o.free = 1; o.hold = 1; o.grip.set(g.f); }

const dir = V(), down = V(), side = V(), el = V(), hx = V(), hy = V(), hz = V(), fore = V();
const frame = (sh: THREE.Vector3, o: HandTarget) => { dir.subVectors(o.pos, sh); const L = Math.min(dir.length(), (UPPER + FORE) * 0.999); dir.normalize(); down.set(0, -1, 0).addScaledVector(dir, dir.y); if (down.lengthSq() < 1e-4) down.set(0, 0, 1).addScaledVector(dir, -dir.z); down.normalize(); side.crossVectors(dir, down); if (side.x > 0) side.negate(); return L; };
/** Swivel of the elbow (0 = straight down, positive = outward) that bends the wrist least; searched near the present one so that it never jumps. */
export const bestPole = Object.assign((sh: THREE.Vector3, o: HandTarget, now: number, _t: THREE.Vector3) => {
  const L = frame(sh, o), a = (UPPER * UPPER - FORE * FORE + L * L) / (2 * L), h = Math.sqrt(Math.max(0, UPPER * UPPER - a * a)); hx.set(1, 0, 0).applyQuaternion(o.quat); hy.set(0, 1, 0).applyQuaternion(o.quat); hz.set(0, 0, 1).applyQuaternion(o.quat); let best = 1e9, at = now;
  for (let s = -0.35; s <= 1.75; s += 0.07) { el.copy(sh).addScaledVector(dir, a).addScaledVector(down, Math.cos(s) * h).addScaledVector(side, Math.sin(s) * h); fore.subVectors(o.pos, el).normalize(); const dev = Math.atan2(fore.dot(hz), fore.dot(hx)), ext = Math.atan2(fore.dot(hy), fore.dot(hx)), c = ((dev - 0.08) / 0.3) ** 2 + ((ext - 0.1) / 0.6) ** 2 + ((s - 0.45) / 0.7) ** 2 + ((s - now) / 0.8) ** 2; if (c < best) { best = c; at = s; } } return at;
}, { at: (sh: THREE.Vector3, o: HandTarget, s: number, out: THREE.Vector3) => { frame(sh, o); return out.copy(down).multiplyScalar(Math.cos(s)).addScaledVector(side, Math.sin(s)); } });
/** Measures for the tests: reach [m], sideways and up-down bend of the wrist [deg], swivel. */
export const wrist = (sh: THREE.Vector3, o: HandTarget, s: number, out: number[]) => { out[0] = o.pos.distanceTo(sh); const L = frame(sh, o), a = (UPPER * UPPER - FORE * FORE + L * L) / (2 * L), h = Math.sqrt(Math.max(0, UPPER * UPPER - a * a)); el.copy(sh).addScaledVector(dir, a).addScaledVector(down, Math.cos(s) * h).addScaledVector(side, Math.sin(s) * h); fore.subVectors(o.pos, el).normalize(); hx.set(1, 0, 0).applyQuaternion(o.quat); hy.set(0, 1, 0).applyQuaternion(o.quat); hz.set(0, 0, 1).applyQuaternion(o.quat); out[1] = Math.atan2(fore.dot(hz), fore.dot(hx)) * 57.3; out[2] = Math.atan2(fore.dot(hy), fore.dot(hx)) * 57.3; out[3] = s; };
