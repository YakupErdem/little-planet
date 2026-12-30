/** Foot placement on a round, uneven world. A planted boot does not move until it is lifted; everything above it adapts. */
import * as THREE from 'three/webgpu';
import { PLANET_RADIUS as R } from '../../core/constants.ts';
import { terrainHeight } from '../../core/baked.ts';

const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), m = new THREE.Matrix4(), smooth = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;
/** Drop a point onto the ground. */
export const ground = (p: THREE.Vector3) => p.setLength(R + terrainHeight(p.x, p.y, p.z));
/** Terrain normal over the size of a sole. */
export function normalAt(p: THREE.Vector3, out: THREE.Vector3, e = 0.09) {
  const up = c.copy(p).normalize(); a.set(0.31, 0.2, 0.93).cross(up).normalize(); b.crossVectors(up, a); const h = (x: number, y: number) => { const X = p.x + a.x * x + b.x * y, Y = p.y + a.y * x + b.y * y, Z = p.z + a.z * x + b.z * y; return terrainHeight(X, Y, Z); };
  const dx = (h(e, 0) - h(-e, 0)) / (2 * e), dy = (h(0, e) - h(0, -e)) / (2 * e); return out.copy(up).addScaledVector(a, -dx).addScaledVector(b, -dy).normalize();
}
const ANKLE = 0.108, HEEL = 0.045, BALL = 0.112;
export interface Stride { moving: boolean; speed: number; /** along the way he faces, -1..1 */ along: number; freq: number; duty: number; run: number; vel: THREE.Vector3; pos: THREE.Vector3; fwd: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3; air: number; crouch: number }

export class Foot {
  readonly side: -1 | 1; readonly p = V(); readonly fwd = V(); readonly n = V(); planted = true; /** 0..1 pressure on the ground */ w = 1; pitch = 0; lift = 0; s = 0; private p0 = V(); private f0 = V(); private pitch0 = 0; private age = 0; private last = 0; private fresh = false; private to = V();
  /** Ankle joint and orientation, world space. */
  readonly ankle = V(); readonly quat = new THREE.Quaternion();
  constructor(side: -1 | 1) { this.side = side; }
  place(p: THREE.Vector3, fwd: THREE.Vector3) { ground(this.p.copy(p)); this.fwd.copy(fwd); this.planted = true; this.pitch = this.lift = 0; this.s = 0; this.w = 1; this.age = 9; this.frame(); }
  raise() { this.planted = false; this.s = 0; this.p0.copy(this.p); this.f0.copy(this.fwd); this.pitch0 = this.pitch; this.fresh = false; }
  /** Offset from the resting place under the hip, metres. */
  error(k: Stride) { return this.home(k, a).sub(this.p).length(); }
  private home(k: Stride, out: THREE.Vector3) { return ground(out.copy(k.pos).addScaledVector(k.right, this.side * lerp(0.098, 0.07, k.run)).addScaledVector(k.fwd, this.side * 0.018)); }
  /** Carried along a given line by someone else; `k` 0..1. */
  guide(to: THREE.Vector3, fwd: THREE.Vector3, k: number) { this.p.lerpVectors(this.p0, to, k); ground(this.p); this.fwd.lerpVectors(this.f0, fwd, k).normalize(); this.lift = 0.06 * Math.sin(Math.PI * k); this.pitch = -0.2 * Math.sin(Math.PI * k); this.w = 1 - Math.sin(Math.PI * k); this.frame(); }
  /** Returns true in the frame the boot comes down. */
  step(k: Stride, phase: number, dt: number): boolean {
    let down = false; this.age += dt; const wrap = phase < this.last - 0.5; this.last = phase;
    if (k.air > 0.02) { // hanging below the hips
      if (this.planted) this.raise(); this.fresh = true; const e = 1 - Math.exp(-dt * 9); this.home(k, b).addScaledVector(k.vel, 0.05).addScaledVector(k.fwd, this.side * 0.07 * (1 + k.run)); this.p.lerp(b, e); ground(this.p); this.fwd.lerp(k.fwd, e).normalize(); this.lift = Math.max(0, k.air + 0.05 * smooth(k.air, 0, 0.2) + this.side * 0.02 * smooth(k.air, 0, 0.1)); this.pitch += (-0.35 * smooth(k.air, 0.02, 0.2) - this.pitch) * e; this.s = 0.99;
    } else if (this.planted) {
      const st = phase / k.duty; this.lift = 0;
      if (k.moving) { const roll = this.age < 0.5 || st < 1 ? st : 0; const land = 0.26 * Math.max(0, k.along) * (1 - k.run * 0.8) * smooth(k.speed, 0.4, 1.3) * smooth(0.16 - Math.min(st, this.age * k.freq / k.duty), 0, 0.16), off = -0.62 * smooth(k.speed, 0.3, 1.3) * Math.max(0.25, k.along) * Math.max(0, (Math.min(1, roll) - 0.58) / 0.42) ** 1.6; const want = land + off; this.pitch += (want - this.pitch) * (1 - Math.exp(-dt * 40)); if (phase >= k.duty) this.raise(); }
      else this.pitch += (-0.12 * k.crouch * (this.side > 0 ? 4 : 1) - this.pitch) * (1 - Math.exp(-dt * 14));
    }
    if (!this.planted && k.air <= 0.02) {
      const T = k.moving ? (1 - k.duty) / k.freq : 0.36; this.s = Math.min(1, this.s + dt / T); const s = this.s, rest = (1 - s) * T;
      this.home(k, this.to); if (k.moving) this.to.addScaledVector(k.vel, rest + (k.duty / k.freq) * lerp(0.37, 0.3, k.run)); ground(this.to);
      if (this.fresh) { const e = 1 - Math.exp(-dt * 24); this.p.lerp(this.to, e * 0.4); this.lift *= 1 - e; this.pitch *= 1 - e; if (this.lift < 0.006) this.s = 1; else this.s = 0.99; }
      else { const e = s * s * (3 - 2 * s) * 0.65 + s * 0.35; this.p.lerpVectors(this.p0, this.to, e); this.fwd.lerpVectors(this.f0, k.fwd, smooth(s, 0, 0.8)).normalize(); const h = k.moving ? lerp(0.075, 0.2, k.run) * smooth(k.speed, 0, 1.2) + 0.035 : 0.05; this.lift = h * Math.sin(Math.PI * s ** 0.82) ** 1.2 * (1 + k.run * 0.6 * (1 - s)); const land = k.moving ? 0.26 * Math.max(0, k.along) * (1 - k.run * 0.8) * smooth(k.speed, 0.4, 1.3) : 0; this.pitch = lerp(this.pitch0 * (1 - smooth(s, 0, 0.55)), land, smooth(s, 0.45, 1)); if (k.run > 0.3) this.pitch -= 0.5 * k.run * Math.sin(Math.PI * Math.min(1, s * 1.5)) * (s < 0.67 ? 1 : 0); }
      ground(this.p);
      if (this.s >= 1 || (k.moving && wrap && !this.fresh)) { this.planted = true; this.lift = 0; this.age = 0; this.fresh = false; down = true; }
    }
    this.w += ((this.planted ? 1 : 0) - this.w) * (1 - Math.exp(-dt * (this.planted ? 26 : 16))); this.frame(); return down;
  }
  /** Roll further over the ball of the foot until the leg reaches from `hip`. */
  relax(hip: THREE.Vector3, reach: number) { let d = this.ankle.distanceTo(hip); for (let i = 0; i < 24 && this.planted && this.pitch > -1.25 && d > reach; i++) { this.pitch -= 0.05; this.frame(); const e = this.ankle.distanceTo(hip); if (e >= d) { this.pitch += 0.05; this.frame(); return; } d = e; } }
  private frame() {
    normalAt(this.p, this.n); const up = c.copy(this.p).normalize(); this.n.lerp(up, 0.25 + 0.75 * Math.min(1, this.lift * 9)).normalize(); this.fwd.addScaledVector(up, -this.fwd.dot(up)).normalize();
    const f = a.copy(this.fwd).addScaledVector(this.n, -this.fwd.dot(this.n)).normalize(), co = Math.cos(this.pitch), si = Math.sin(this.pitch), piv = this.pitch > 0 ? -HEEL : BALL; // rolls over the heel or over the ball of the foot
    b.copy(f).multiplyScalar(co).addScaledVector(this.n, si); const nn = c.copy(this.n).multiplyScalar(co).addScaledVector(f, -si); // toe direction, sole normal
    this.ankle.copy(this.p).addScaledVector(f, piv).addScaledVector(b, -piv).addScaledVector(nn, ANKLE).addScaledVector(this.p, this.lift / this.p.length());
    const r = V3a.crossVectors(b, nn); this.quat.setFromRotationMatrix(m.makeBasis(r, nn, b.negate()));
  }
}
const V3a = V();
