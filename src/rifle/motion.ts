/** Curves and springs for hand-authored motion with weight. */
import * as THREE from 'three/webgpu';
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), D = Math.PI / 180;
/** Damped spring; z < 1 overshoots a little, as a heavy thing in the hands does. */
export class Sway { x: number; v = 0; constructor(x = 0) { this.x = x; } to(target: number, w: number, z: number, dt: number) { const n = Math.max(1, Math.ceil(dt * w * 3)), h = dt / n; for (let i = 0; i < n; i++) { this.v += (w * w * (target - this.x) - 2 * z * w * this.v) * h; this.x += this.v * h; } return this.x; } }
export class SwayV { readonly x = V(); readonly v = V(); private a = V(); to(t: THREE.Vector3, w: number, z: number, dt: number) { const n = Math.max(1, Math.ceil(dt * w * 3)), h = dt / n; for (let i = 0; i < n; i++) { this.a.copy(t).sub(this.x).multiplyScalar(w * w).addScaledVector(this.v, -2 * z * w); this.v.addScaledVector(this.a, h); this.x.addScaledVector(this.v, h); } return this.x; } snap(t: THREE.Vector3) { this.x.copy(t); this.v.set(0, 0, 0); } }
export const logQ = (q: THREE.Quaternion, out: THREE.Vector3) => { const s = q.w < 0 ? -1 : 1, l = Math.hypot(q.x, q.y, q.z); if (l < 1e-7) return out.set(0, 0, 0); return out.set(q.x, q.y, q.z).multiplyScalar((2 * Math.atan2(l, q.w * s) * s) / l); };
export const expQ = (v: THREE.Vector3, out: THREE.Quaternion) => { const a = v.length(); if (a < 1e-7) return out.set(v.x / 2, v.y / 2, v.z / 2, 1).normalize(); const s = Math.sin(a / 2) / a; return out.set(v.x * s, v.y * s, v.z * s, Math.cos(a / 2)); };
/** Orientation following a target with angular inertia. */
export class SwayQ { readonly q = Q(); readonly w = V(); private e = V(); private d = Q(); private t = V(); to(target: THREE.Quaternion, w: number, z: number, dt: number) { const n = Math.max(1, Math.ceil(dt * w * 3)), h = dt / n; for (let i = 0; i < n; i++) { logQ(this.d.copy(target).multiply(this.t2.copy(this.q).invert()), this.e); this.w.addScaledVector(this.e, w * w * h).addScaledVector(this.w, -Math.min(1, 2 * z * w * h)); this.q.premultiply(expQ(this.t.copy(this.w).multiplyScalar(h), this.d)).normalize(); } return this.q; } private t2 = Q(); snap(q: THREE.Quaternion) { this.q.copy(q); this.w.set(0, 0, 0); } }

export type T3 = readonly [number, number, number];
/**
 * A moment of a clip, in the frame of the eyes (metres, degrees). `at` is where the point `piv` of the rifle is: the hand that leads the movement.
 * rot: pitch (muzzle up), yaw (muzzle left), roll (right side up).
 */
export interface Key { t: number; at: T3; rot: T3; /** leading point, mm in rifle space */ piv?: T3; /** what the eyes rest on, mm in rifle space */ see?: T3; /** shallow focus 0..1 */ dof?: number; /** how much he seeks the sun with the face he looks at */ glint?: number; /** 0 = the hand stops here, 1 = passes through */ flow?: number; /** the head, degrees: pitch yaw roll */ head?: T3; /** the front hand moved along the wood, mm towards the butt */ slide?: number }
export const R_HAND: T3 = [0, -52, 62], L_HAND: T3 = [0, -22, -236], MIDDLE: T3 = [0, 0, -80];
export interface HandCue { t: number; hand: 'L' | 'R'; to: string; dur: number; slide?: number }
export interface Clip { name: string; len: number; keys: Key[]; hands: HandCue[]; cues?: [number, string, number?][]; /** seconds to blend from and to the rest pose */ blend?: [number, number] }
const CH = 15;
/** Compiled clip: cubic through all keys, orientation as a cubic on the sphere of rotations. */
export class Track {
  readonly clip: Clip; private c: Float64Array[]; private q: THREE.Quaternion[]; private w: THREE.Vector3[]; private k: number[]; readonly out = new Float64Array(CH); readonly rot = Q(); private s = [Q(), Q(), Q()]; private u = V();
  constructor(clip: Clip) {
    this.clip = clip; const K = clip.keys, e = new THREE.Euler(); let piv: T3 = R_HAND, see: T3 = MIDDLE;
    this.c = K.map((k) => { piv = k.piv ?? piv; see = k.see ?? see; return Float64Array.from([...k.at, ...piv, ...see, k.dof ?? 0, k.glint ?? 0, ...(k.head ?? [0, 0, 0]), k.slide ?? 0]); });
    this.q = K.map((k) => Q().setFromEuler(e.set(k.rot[0] * D, k.rot[1] * D, k.rot[2] * D, 'YXZ'))); for (let i = 1; i < K.length; i++) if (this.q[i]!.dot(this.q[i - 1]!) < 0) { const p = this.q[i]!; p.set(-p.x, -p.y, -p.z, -p.w); }
    this.k = K.map((k, i) => (i === 0 || i === K.length - 1 ? 0 : k.flow ?? 0.8)); const between = (a: number, b: number) => logQ(Q().copy(this.q[a]!).invert().multiply(this.q[b]!), V()).multiplyScalar(1 / (K[b]!.t - K[a]!.t)); this.w = K.map((_, i) => (i === 0 || i === K.length - 1 ? V() : between(i - 1, i).add(between(i, i + 1)).multiplyScalar(0.5 * this.k[i]!)));
  }
  sample(t: number) {
    const K = this.clip.keys, n = K.length; let i = 0; while (i < n - 2 && t > K[i + 1]!.t) i++; const a = K[i]!, b = K[i + 1]!, h = b.t - a.t, u = Math.min(1, Math.max(0, (t - a.t) / h)), u2 = u * u, u3 = u2 * u, A = this.c[i]!, B = this.c[i + 1]!, P = this.c[i - 1], N = this.c[i + 2];
    for (let j = 0; j < CH; j++) { const slope = (B[j]! - A[j]!) / h, sa = P ? (A[j]! - P[j]!) / (a.t - K[i - 1]!.t) : 0, sb = N ? (N[j]! - B[j]!) / (K[i + 2]!.t - b.t) : 0, m = (x: number, y: number) => (x * y <= 0 ? 0 : (3 * x * y) / (x + y + Math.max(Math.abs(x), Math.abs(y)) * Math.sign(x)) ), ma = P ? m(sa, slope) * this.k[i]! : 0, mb = N ? m(slope, sb) * this.k[i + 1]! : 0; this.out[j] = (2 * u3 - 3 * u2 + 1) * A[j]! + (u3 - 2 * u2 + u) * h * ma + (-2 * u3 + 3 * u2) * B[j]! + (u3 - u2) * h * mb; }
    const [x, y, z] = this.s as [THREE.Quaternion, THREE.Quaternion, THREE.Quaternion], q0 = this.q[i]!, q3 = this.q[i + 1]!; x.copy(q0).multiply(expQ(this.u.copy(this.w[i]!).multiplyScalar(h / 3), z)); y.copy(q3).multiply(expQ(this.u.copy(this.w[i + 1]!).multiplyScalar(-h / 3), z)); this.rot.copy(q0).slerp(x, u); z.copy(x).slerp(y, u); y.slerp(q3, u); this.rot.slerp(z, u); z.slerp(y, u); this.rot.slerp(z, u); return this.out;
  }
}
