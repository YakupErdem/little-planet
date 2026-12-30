/** Puts hands on the rifle: grips from gripData.ts, blended, turned into targets for the arm rig. */
import * as THREE from 'three/webgpu';
import type { HandTarget } from '../player/pose.ts';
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
