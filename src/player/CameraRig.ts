/** First-person, chase, cinematic and photo cameras. All motion runs through critically damped springs. */
import * as THREE from 'three/webgpu';
import { PLANET_RADIUS as R } from '../core/constants.ts';
import { terrainHeight } from '../core/baked.ts';
import { siteFrame } from '../core/sphere.ts';
import { MOWER } from '../vehicle/spec.ts';
import type { MowerPhysics } from '../vehicle/MowerPhysics.ts';
import type { Input } from '../core/Input.ts';
import type { Walker } from './walk/Walker.ts';

export type CameraMode = 'first' | 'third' | 'orbit';
const V = () => new THREE.Vector3(), DEG = Math.PI / 180;
/** Critically damped spring toward a moving target. */
class Spring3 { x = V(); v = V(); private a = V(); step(t: THREE.Vector3, w: number, dt: number) { const e = Math.exp(-w * dt); this.a.copy(this.x).sub(t); const jx = this.v.x + w * this.a.x, jy = this.v.y + w * this.a.y, jz = this.v.z + w * this.a.z; this.x.set(t.x + (this.a.x + jx * dt) * e, t.y + (this.a.y + jy * dt) * e, t.z + (this.a.z + jz * dt) * e); this.v.set((this.v.x - w * jx * dt) * e, (this.v.y - w * jy * dt) * e, (this.v.z - w * jz * dt) * e); return this.x; } snap(t: THREE.Vector3) { this.x.copy(t); this.v.set(0, 0, 0); } }

/** Camera moves of the cinematic mode: azimuth, height, distance, lens, orbital drift, duration. */
const SHOTS = [
  { az: 205, el: 7, dist: 4.6, fov: 30, drift: 3.2, t: 11 }, { az: 62, el: 3, dist: 3.1, fov: 34, drift: -2.4, t: 9 }, { az: 150, el: 24, dist: 7.4, fov: 32, drift: 2.2, t: 11 },
  { az: 338, el: 5, dist: 3.8, fov: 28, drift: 2.6, t: 9 }, { az: 258, el: 11, dist: 5.4, fov: 26, drift: -2.8, t: 10 },
] as const;

export class CameraRig {
  mode: CameraMode = 'first'; photo = false; yaw = 0; pitch = -13; private dist = 3.5; private oyaw = 0; private opitch = 13;
  private inertia = new Spring3(); private pivot = new Spring3(); private qBody = new THREE.Quaternion(); private first = true; private t = 0; private shot = 0; private shotT = 0; private tyaw = 0; private tpitch = -13;
  private a = V(); private b = V(); private c = V(); private up = V(); private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private refFwd = V(); private wasFoot = false; private ease = 0; private upS = V();
  private pPos = V(); private pQuat = new THREE.Quaternion(); fovPhoto = 40;
  /** Set when the view cuts, so temporal effects can reset. */
  cut = true;
  readonly camera: THREE.PerspectiveCamera;
  constructor(camera: THREE.PerspectiveCamera) { this.camera = camera; }

  cycle() { this.mode = this.mode === 'first' ? 'third' : this.mode === 'third' ? 'orbit' : 'first'; this.first = true; this.shotT = 0; }
  togglePhoto() { this.photo = !this.photo; if (this.photo) { this.pPos.copy(this.camera.position); this.pQuat.copy(this.camera.quaternion); this.fovPhoto = this.camera.fov; } else this.first = true; return this.photo; }

  /** Back in the seat after walking: keep looking where he looked. */
  adopt(yaw: number, pitch: number) { this.yaw = this.tyaw = yaw / DEG; this.pitch = this.tpitch = pitch / DEG; }
  private wdx = 0; private wdy = 0;
  update(dt: number, p: MowerPhysics, input: Input, walker: Walker) {
    this.t += dt; const cam = this.camera, s = p.state; this.cut = this.first;
    if (this.photo) { this.first = false; return this.updatePhoto(dt, input); }
    const sens = 0.075, foot = !walker.seated;
    if (this.mode === 'first') {
      const k = 1 - Math.exp(-dt * 22);
      if (foot) { // on his feet the neck belongs to the walker; the seat only lends its view while he gets off or on
        this.wdx += input.dx; this.wdy += input.dy; const mx = this.wdx * k, my = this.wdy * k; this.wdx -= mx; this.wdy -= my; { const z = sens * DEG * Math.min(1, cam.fov / 55); walker.turn(-mx * z, -my * z); }
        if (walker.view >= 1) { cam.position.copy(walker.eye); cam.quaternion.copy(walker.eyeQuat); this.lens(walker.lens, dt, walker.zoom); this.first = false; return; }
      } else { this.tyaw = THREE.MathUtils.clamp(this.tyaw - input.dx * sens, -155, 155); this.tpitch = THREE.MathUtils.clamp(this.tpitch - input.dy * sens, -72, 62); }
      this.yaw += (this.tyaw - this.yaw) * k; this.pitch += (this.tpitch - this.pitch) * k;
      // the head rides the seat but the neck filters most of the roll and pitch
      this.up.copy(p.pos).normalize(); const quat = p.quat;
      this.refFwd.copy(p.fwd).addScaledVector(this.up, -p.fwd.dot(this.up)).normalize(); this.a.crossVectors(this.refFwd, this.up); this.b.copy(this.refFwd).negate();
      this.q.setFromRotationMatrix(this.m.makeBasis(this.a, this.up, this.b)).slerp(quat, 0.42);
      if (this.first) this.qBody.copy(this.q); else this.qBody.slerp(this.q, 1 - Math.exp(-dt * 13));
      this.c.set(THREE.MathUtils.clamp(-s.accel[1] * 0.007, -0.045, 0.045), THREE.MathUtils.clamp(s.heave * 0.9, -0.02, 0.02), THREE.MathUtils.clamp(s.accel[0] * 0.012, -0.055, 0.055));
      if (this.first) this.inertia.snap(this.c); const o = this.inertia.step(this.c, 8.5, dt), br = Math.sin(this.t * 1.52) + 0.25 * Math.sin(this.t * 3.04 + 0.6);
      // leaning and turning moves the eyes around the neck, not around a point
      const ly = this.yaw * DEG, lp = this.pitch * DEG;
      this.a.set(MOWER.eye[0] + o.x - Math.sin(ly) * 0.085, MOWER.eye[1] + o.y + br * 0.0022 + s.shake[1] * 0.35 + Math.sin(lp) * 0.05, MOWER.eye[2] + o.z - (Math.cos(ly) - 1) * 0.03 - Math.max(0, -Math.sin(lp)) * 0.05);
      cam.position.copy(this.a.applyQuaternion(quat).add(p.pos));
      const n1 = Math.sin(this.t * 0.37) * 0.35 + Math.sin(this.t * 0.83 + 2) * 0.2, n2 = Math.sin(this.t * 0.29 + 1) * 0.3 + br * 0.1; // unconscious drift
      this.e.set((this.pitch + n2 * 0.55 + s.shake[0] * 28) * DEG, (this.yaw + n1 * 0.6) * DEG - s.wheelTurn * 0.045, (-s.accel[1] * 0.35 + n1 * 0.25) * DEG);
      cam.quaternion.copy(this.qBody).multiply(this.q.setFromEuler(this.e)); this.lens(58, dt);
      if (walker.view > 0) { cam.position.lerp(walker.eye, walker.view); cam.quaternion.slerp(walker.eyeQuat, walker.view); }
    } else {
      this.up.copy(p.pos).normalize(); this.a.copy(p.pos).addScaledVector(p.up, this.mode === 'third' ? 0.78 : 0.62).addScaledVector(p.fwd, 0.05); const heading = foot ? walker.fwd : p.fwd; if (foot) { this.up.copy(walker.pos).normalize(); this.a.copy(walker.pos).addScaledVector(this.up, 1.12 + walker.air * 0.7); }
      if (this.wasFoot && !foot && !this.first) { // back in the seat the view hangs on the machine again: keep looking from where one was, measured from its nose
        this.b.crossVectors(p.fwd, this.up).normalize(); this.oyaw += Math.atan2(this.refFwd.dot(this.b), this.refFwd.dot(p.fwd)) / DEG; this.refFwd.copy(p.fwd);
      }
      if (this.wasFoot !== foot) this.ease = 1; this.ease = this.first ? 0 : Math.max(0, this.ease - dt / 1.6); this.wasFoot = foot;
      if (this.first || this.ease === 0) this.upS.copy(this.up); else this.up.copy(this.upS.lerp(this.up, 1 - Math.exp(-dt * 5 * (1.2 - this.ease))).normalize()); // the two stand on slightly different ground
      if (this.first) { this.pivot.snap(this.a); this.refFwd.copy(heading); } const piv = this.pivot.step(this.a, (this.mode === 'third' ? 11 : 9) - 8 * this.ease, dt);
      let az: number, el: number, d: number, fov: number;
      if (this.mode === 'third') {
        this.oyaw += input.dx * sens; this.opitch = THREE.MathUtils.clamp(this.opitch + input.dy * sens, 1, 74); this.dist = THREE.MathUtils.clamp(this.dist * Math.exp(input.wheel * 0.0008), 1.7, 9);
        if (!foot) this.refFwd.lerp(p.fwd, 1 - Math.exp(-dt * 2.6)); /* a walker turns toward the camera's idea of forward, not the camera toward him */ az = 180 + this.oyaw; el = this.opitch; d = this.dist; fov = 44;
      } else {
        this.shotT += dt; let S = SHOTS[this.shot]!; if (this.shotT > S.t) { this.shot = (this.shot + 1) % SHOTS.length; this.shotT = 0; S = SHOTS[this.shot]!; this.cut = true; this.pivot.snap(this.a); }
        this.oyaw += input.dx * sens; az = S.az + S.drift * this.shotT + this.oyaw; el = THREE.MathUtils.clamp(S.el + input.dy * 0, 1, 80); d = S.dist; fov = S.fov; this.refFwd.lerp(heading, 1 - Math.exp(-dt * 1.4));
      }
      this.refFwd.addScaledVector(this.up, -this.refFwd.dot(this.up)).normalize(); this.b.crossVectors(this.refFwd, this.up); const A = az * DEG, E = el * DEG;
      this.c.copy(this.refFwd).multiplyScalar(Math.cos(A) * Math.cos(E)).addScaledVector(this.b, Math.sin(A) * Math.cos(E)).addScaledVector(this.up, Math.sin(E));
      cam.position.copy(piv).addScaledVector(this.c, d); const min = R + terrainHeight(cam.position.x, cam.position.y, cam.position.z) + 0.34; if (cam.position.length() < min) cam.position.setLength(min);
      this.m.lookAt(cam.position, piv, this.b.copy(cam.position).normalize().lerp(this.up, 0.5).normalize()); cam.quaternion.setFromRotationMatrix(this.m); this.lens(fov, dt);
    }
    this.first = false;
  }
  private lens(f: number, dt: number, w = 5) { const c = this.camera; if (this.cut) c.fov = f; else c.fov += (f - c.fov) * (1 - Math.exp(-dt * w)); c.updateProjectionMatrix(); }
  private updatePhoto(dt: number, input: Input) {
    const cam = this.camera; this.up.copy(this.pPos).normalize(); this.fovPhoto = THREE.MathUtils.clamp(this.fovPhoto * Math.exp(input.wheel * 0.0007), 9, 85); const k = 0.07 * (this.fovPhoto / 45) * DEG;
    this.pQuat.premultiply(this.q.setFromAxisAngle(this.up, -input.dx * k)); this.a.set(1, 0, 0).applyQuaternion(this.pQuat); this.pQuat.premultiply(this.q.setFromAxisAngle(this.a, -input.dy * k));
    // keep the horizon level for the current spot on the planet
    this.b.set(0, 0, -1).applyQuaternion(this.pQuat); this.m.lookAt(this.c.set(0, 0, 0), this.b, this.up); this.pQuat.slerp(this.q.setFromRotationMatrix(this.m), 1 - Math.exp(-dt * 10));
    const sp = (input.key('ShiftLeft', 'ShiftRight') ? 3 : 0.9) * dt; this.a.set(1, 0, 0).applyQuaternion(this.pQuat);
    this.pPos.addScaledVector(this.b, input.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) * sp).addScaledVector(this.a, input.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) * sp).addScaledVector(this.up, (input.key('Space') ? 1 : 0) * sp);
    const r = this.pPos.length(); this.pPos.setLength(THREE.MathUtils.clamp(r, R + terrainHeight(this.pPos.x, this.pPos.y, this.pPos.z) + 0.07, R + 14));
    cam.position.lerp(this.pPos, 1 - Math.exp(-dt * 9)); cam.quaternion.slerp(this.pQuat, 1 - Math.exp(-dt * 14)); cam.fov = this.fovPhoto; cam.updateProjectionMatrix();
  }
  placePhoto(dir: readonly [number, number, number], headingDeg: number, height: number, pitchDeg: number, fov: number) {
    const f = siteFrame([...dir], headingDeg); this.m.makeBasis(this.a.set(...f.right), this.b.set(...f.up), this.c.set(...f.back)); this.pQuat.setFromRotationMatrix(this.m).multiply(this.q.setFromAxisAngle(this.a.set(1, 0, 0), pitchDeg * DEG));
    this.pPos.set(...dir).multiplyScalar(R + terrainHeight(...dir) + height); this.fovPhoto = fov; this.camera.position.copy(this.pPos); this.camera.quaternion.copy(this.pQuat); this.camera.fov = fov; this.camera.updateProjectionMatrix(); this.first = true;
  }
  /** Direct control for automated captures. */
  set(o: { mode?: CameraMode; yaw?: number; pitch?: number; dist?: number; oyaw?: number; opitch?: number; shot?: number }) {
    if (o.mode) this.mode = o.mode; if (o.yaw !== undefined) this.yaw = this.tyaw = o.yaw; if (o.pitch !== undefined) this.pitch = this.tpitch = o.pitch;
    if (o.dist !== undefined) this.dist = o.dist; if (o.oyaw !== undefined) this.oyaw = o.oyaw; if (o.opitch !== undefined) this.opitch = o.opitch; if (o.shot !== undefined) { this.shot = o.shot; this.shotT = 0; } this.first = true;
  }
}
