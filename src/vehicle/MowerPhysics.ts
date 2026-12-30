/**
 * Rigid-body mower on a spherical height field. Four wheels probe the terrain independently and carry
 * the body on tyre springs, so its attitude emerges from the contacts rather than from the ground
 * normal. The front axle pivots like the real thing: it transmits load but no roll torque.
 */
import * as THREE from 'three/webgpu';
import { GRAVITY, PLANET_RADIUS as R } from '../core/constants.ts';
import { terrainHeight, ecologyAt, baked } from '../core/baked.ts';
import { siteFrame, type V3 } from '../core/sphere.ts';
import type { WorldCollider } from '../core/asset.ts';
import { MOWER, createMowerState } from './spec.ts';

export interface DriveInput { throttle: number; steer: number; brake: boolean; boost: boolean }
const V = () => new THREE.Vector3();
const STEP = 1 / 240, MASS = 330, K = 66000, C = 2100;
const COM = new THREE.Vector3(0, 0.42, 0.14), INERTIA = new THREE.Vector3(96, 104, 46);
const WHEELS = [[-MOWER.front.halfTrack, MOWER.frontAxleZ, MOWER.front.radius], [MOWER.front.halfTrack, MOWER.frontAxleZ, MOWER.front.radius], [-MOWER.rear.halfTrack, MOWER.rearAxleZ, MOWER.rear.radius], [MOWER.rear.halfTrack, MOWER.rearAxleZ, MOWER.rear.radius]] as const;

export class MowerPhysics {
  readonly pos = V(); readonly quat = new THREE.Quaternion(); readonly vel = V(); readonly omega = V(); readonly state = createMowerState();
  readonly up = V().set(0, 1, 0); readonly fwd = V().set(0, 0, -1); readonly right = V().set(1, 0, 0);
  /** Deck centre followed by the four tyre contact points, world space. */
  readonly stamps = Array.from({ length: 5 }, V);
  colliders: WorldCollider[] = [];
  /** Called with impact speed (m/s) when hitting something, and with small values over bumps. */
  onBump: (strength: number) => void = () => {};
  engineOn = true;
  /** Nobody in the seat: brake locked, wheels resting. */
  parked = false;
  private acc = 0; private com = V(); private comp = [0, 0, 0, 0]; private pcomp = [0, 0, 0, 0];
  private f = V(); private tq = V(); private a = V(); private b = V(); private c = V(); private d = V(); private n = V(); private wf = V(); private wr = V(); private r = V(); private cv = V(); private q = new THREE.Quaternion();
  private hv = 0; private ph = 0; private pv = 0; private rv = 0; private lastV = V(); private jerk = 0;

  place(dir: V3, headingDeg: number) {
    const fr = siteFrame(dir, headingDeg), m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...fr.right), new THREE.Vector3(...fr.up), new THREE.Vector3(...fr.back));
    this.quat.setFromRotationMatrix(m); this.pos.set(...dir).multiplyScalar(R + terrainHeight(...dir) + 0.02); this.vel.set(0, 0, 0); this.omega.set(0, 0, 0); this.axes();
    const keep = this.engineOn; for (let i = 0; i < 240; i++) this.step(STEP, { throttle: 0, steer: 0, brake: true, boost: false }); this.engineOn = keep; this.lastV.copy(this.vel); this.finish(0);
  }
  /** Set upright where it stands, clear of obstacles, keeping the heading. */
  recover() {
    this.up.copy(this.pos).normalize(); this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up)).normalize(); this.right.crossVectors(this.fwd, this.up);
    this.quat.setFromRotationMatrix(new THREE.Matrix4().makeBasis(this.right, this.up, this.a.copy(this.fwd).negate()));
    this.vel.set(0, 0, 0); this.omega.set(0, 0, 0);
    this.pos.addScaledVector(this.fwd, -0.9); for (let i = 0; i < 40; i++) this.collide(true);
    this.pos.setLength(R + terrainHeight(this.pos.x, this.pos.y, this.pos.z) + 0.05);
  }
  private axes() { this.right.set(1, 0, 0).applyQuaternion(this.quat); this.up.set(0, 1, 0).applyQuaternion(this.quat); this.fwd.set(0, 0, -1).applyQuaternion(this.quat); }
  private ground(p: THREE.Vector3) { return R + terrainHeight(p.x, p.y, p.z); }

  private step(h: number, inp: DriveInput) {
    const s = this.state;
    this.axes(); this.com.copy(COM).applyQuaternion(this.quat).add(this.pos);
    const gUp = this.a.copy(this.com).normalize(); this.f.copy(gUp).multiplyScalar(-GRAVITY * MASS); this.tq.set(0, 0, 0);
    // steering column: rate-limited, self-centring, heavier at speed
    const lim = MOWER.maxWheelTurn * (1 - 0.35 * Math.min(1, Math.abs(s.speed) / 3.2)), want = inp.steer * lim, rate = (inp.steer === 0 ? 2.3 : 2.7) / (1 + 0.12 * Math.abs(s.speed));
    s.wheelTurn += THREE.MathUtils.clamp((want - s.wheelTurn) * 7, -rate, rate) * h; s.steer = (s.wheelTurn / MOWER.maxWheelTurn) * MOWER.maxSteer;

    for (let i = 0; i < 4; i++) {
      const [x, z, rad] = WHEELS[i]!, hub = this.b.copy(this.right).multiplyScalar(x).addScaledVector(this.up, rad).addScaledVector(this.fwd, -z).add(this.pos), hl = hub.length();
      let need = -1e9; // tyre envelops the ground: highest of three probes on the wheel circle
      for (let k = -1; k <= 1; k++) { const o = k * rad * 0.55; this.c.copy(hub).addScaledVector(this.fwd, o); need = Math.max(need, this.ground(this.c) + Math.sqrt(rad * rad - o * o)); }
      this.comp[i] = Math.max(-0.12, need - hl);
    }
    const fc = (this.comp[0]! + this.comp[1]!) / 2, pfc = (this.pcomp[0]! + this.pcomp[1]!) / 2;
    const vf = this.vel.dot(this.fwd), boost = inp.boost ? 3.15 : 1.85, target = inp.throttle > 0 ? boost * inp.throttle : inp.throttle * 1.15;
    const reversing = Math.sign(target) !== Math.sign(vf) && Math.abs(vf) > 0.15 && target !== 0;
    let drive = !this.engineOn ? 0 : inp.throttle !== 0 ? THREE.MathUtils.clamp((target - vf) * 900, reversing ? -1500 : -650, reversing ? 1500 : 720) : 0;
    s.brake += ((inp.brake || reversing ? 1 : 0) - s.brake) * Math.min(1, h * 9);
    for (let i = 0; i < 4; i++) {
      const front = i < 2, comp = front ? fc : this.comp[i]!, rateC = (comp - (front ? pfc : this.pcomp[i]!)) / h, [x, z, rad] = WHEELS[i]!;
      const N = comp <= 0 ? 0 : Math.max(0, K * comp + C * THREE.MathUtils.clamp(rateC, -2, 2)); s.contact[i] = N > 0 ? 1 : 0;
      if (N === 0) continue;
      const cp = this.b.copy(this.right).multiplyScalar(front ? 0 : x).addScaledVector(this.fwd, -z).add(this.pos);
      // local ground normal from finite differences
      const e = 0.12, h0 = this.ground(cp); this.c.copy(cp).addScaledVector(this.fwd, e); const hf = this.ground(this.c); this.c.copy(cp).addScaledVector(this.right, e); const hr = this.ground(this.c);
      const cu = this.d.copy(cp).normalize(); this.n.copy(cu).addScaledVector(this.fwd, -(hf - h0) / e).addScaledVector(this.right, -(hr - h0) / e).normalize();
      if (front) { cp.addScaledVector(this.up, rad); } // load enters through the axle pivot
      this.r.copy(cp).sub(this.com);
      this.f.addScaledVector(this.n, N); this.tq.add(this.c.crossVectors(this.r, this.n).multiplyScalar(N));
      // tyre plane
      const st = front ? s.steer : 0; this.wf.copy(this.fwd).multiplyScalar(Math.cos(st)).addScaledVector(this.right, Math.sin(st)); this.wf.addScaledVector(this.n, -this.wf.dot(this.n)).normalize(); this.wr.crossVectors(this.wf, this.n);
      this.cv.crossVectors(this.omega, this.r).add(this.vel);
      const vl = this.cv.dot(this.wr), vlong = this.cv.dot(this.wf), mu = 0.78 - 0.2 * s.onGravel, max = mu * N;
      let Fl = -vl * (MASS / 4) * 0.32 / h, Fx = -Math.sign(vlong) * Math.min(Math.abs(vlong) * 260, 0.045 * N);
      if (!front) Fx += drive / 2;
      if (s.brake > 0.01) Fx += THREE.MathUtils.clamp(-vlong * (MASS / 4) * 0.3 / h, -s.brake * 520, s.brake * 520);
      else if (inp.throttle === 0) Fx += THREE.MathUtils.clamp(-vlong * (MASS / 4) * 0.2 / h, -130, 130); // hydrostatic drag holds it on slopes
      const mag = Math.hypot(Fl, Fx); if (mag > max) { Fl *= max / mag; Fx *= max / mag; }
      this.d.copy(this.wr).multiplyScalar(Fl).addScaledVector(this.wf, Fx); this.f.add(this.d); this.c.copy(this.r).addScaledVector(this.up, front ? -rad * 0.6 : 0); this.tq.add(this.a.crossVectors(this.c, this.d));
      s.spin[i] = s.spin[i]! + (vlong / rad) * h;
      if (front) { const v2 = vlong; s.spin[i] = s.spin[i]! + ((v2 * Math.cos(st) + (i === 0 ? 1 : -1) * this.omega.dot(this.up) * x * 0 - v2) / rad) * h; }
    }
    drive = 0;
    for (let i = 0; i < 4; i++) this.pcomp[i] = this.comp[i]!;
    this.vel.addScaledVector(this.f, h / MASS); this.vel.multiplyScalar(1 - 0.05 * h);
    // angular update in the body frame
    this.q.copy(this.quat).invert(); this.tq.applyQuaternion(this.q); this.a.copy(this.omega).applyQuaternion(this.q);
    this.a.x += (this.tq.x / INERTIA.x) * h; this.a.y += (this.tq.y / INERTIA.y) * h; this.a.z += (this.tq.z / INERTIA.z) * h; this.a.x *= 1 - 1.6 * h; this.a.y *= 1 - 2.5 * h; this.a.z *= 1 - 1.6 * h;
    this.omega.copy(this.a).applyQuaternion(this.quat);
    // integrate about the centre of mass
    this.com.addScaledVector(this.vel, h); const w = this.omega.length();
    if (w > 1e-7) this.quat.premultiply(this.q.setFromAxisAngle(this.a.copy(this.omega).divideScalar(w), w * h)).normalize();
    this.pos.copy(this.a.copy(COM).applyQuaternion(this.quat).negate().add(this.com));
    if (this.colliders.length) this.collide(false);
  }

  private collide(silent: boolean) {
    for (let k = 0; k < 3; k++) {
      const off = k === 0 ? 0.62 : k === 1 ? 0 : -0.42, rad = k === 0 ? 0.4 : 0.52; this.a.copy(this.pos).addScaledVector(this.fwd, off);
      const pl = this.a.length(), x = this.a.x / pl, y = this.a.y / pl, z = this.a.z / pl;
      for (const c of this.colliders) {
        const dA = x * c.a[0] + y * c.a[1] + z * c.a[2]; if (dA < 0.9) continue;
        const ex = c.b[0] - c.a[0], ey = c.b[1] - c.a[1], ez = c.b[2] - c.a[2], ee = ex * ex + ey * ey + ez * ez, t = ee > 1e-9 ? THREE.MathUtils.clamp(((x - c.a[0]) * ex + (y - c.a[1]) * ey + (z - c.a[2]) * ez) / ee, 0, 1) : 0;
        const dx = (x - c.a[0] - ex * t) * R, dy = (y - c.a[1] - ey * t) * R, dz = (z - c.a[2] - ez * t) * R, dist = Math.hypot(dx, dy, dz), pen = c.r + rad - dist;
        if (pen <= 0 || dist < 1e-4) continue;
        this.n.set(dx / dist, dy / dist, dz / dist); this.pos.addScaledVector(this.n, pen * 0.5);
        const vn = this.vel.dot(this.n);
        if (vn < 0) { this.vel.addScaledVector(this.n, -vn * 1.12); this.omega.addScaledVector(this.up, this.c.copy(this.fwd).cross(this.n).dot(this.up) * -vn * 0.35 * Math.sign(off || 1)); if (!silent && vn < -0.25) this.onBump(-vn); }
      }
    }
  }

  update(dt: number, inp: DriveInput) {
    if (this.parked) { this.vel.set(0, 0, 0); this.omega.set(0, 0, 0); this.state.brake = 1; for (let i = 0; i < 4; i++) this.pcomp[i] = this.comp[i]!; if (dt > 0) this.finish(Math.min(dt, 0.05)); return; } // not a millimetre
    this.acc = Math.min(this.acc + dt, 0.05); let n = 0;
    while (this.acc >= STEP) { this.step(STEP, inp); this.acc -= STEP; n++; }
    if (n) this.finish(n * STEP, inp);
  }
  /** Somebody's weight arriving on or leaving the springs: down (m/s), to the right (rad/s). */
  nudge(down: number, roll: number) { this.hv -= down; this.rv += roll; }
  /** Derived state for rendering, audio and camera. */
  private finish(h: number, inp: DriveInput = { throttle: 0, steer: 0, brake: false, boost: false }) {
    const s = this.state; this.axes(); s.speed = this.vel.dot(this.fwd);
    if (h > 0) {
      this.a.copy(this.vel).sub(this.lastV).divideScalar(h); this.lastV.copy(this.vel); const k = 1 - Math.exp(-h * 14);
      s.accel[0] += (this.a.dot(this.fwd) - s.accel[0]) * k; s.accel[1] += (this.a.dot(this.right) - s.accel[1]) * k; const vert = this.a.dot(this.up); this.jerk += (vert - this.jerk) * k;
      // sprung chassis on its mounts: critically damped-ish second-order response
      const spr = (x: number, v: number, t: number, w: number, z: number): [number, number] => { const nv = v + (-(x - t) * w * w - 2 * z * w * v) * h; return [x + nv * h, nv]; };
      [s.roll, this.rv] = spr(s.roll, this.rv, THREE.MathUtils.clamp(s.accel[1] * 0.0085, -0.035, 0.035), 17, 0.42); [s.pitch, this.pv] = spr(s.pitch, this.pv, THREE.MathUtils.clamp(s.accel[0] * 0.0075, -0.03, 0.03), 15, 0.45); [s.heave, this.hv] = spr(s.heave, this.hv, THREE.MathUtils.clamp(-vert * 0.0011, -0.014, 0.014), 24, 0.4);
      const cut = s.bladesOn && this.engineOn; s.bladeSpeed += ((cut ? 1 : 0) - s.bladeSpeed) * (1 - Math.exp(-h * (cut ? 1.6 : 0.9))); U_load(s, h);
      const drv = Math.abs(inp.throttle), rpmT = !this.engineOn ? 0 : 1180 + drv * (inp.boost ? 1750 : 1080) + (cut ? 420 : 0) - s.load * 330; s.rpm += (rpmT - s.rpm) * (1 - Math.exp(-h * (rpmT > s.rpm ? 4.2 : 2.6))); s.throttle += (Math.max(drv * (inp.boost ? 1 : 0.62), 0.12) - s.throttle) * (1 - Math.exp(-h * 6));
      this.ph += s.rpm / 120 * Math.PI * 2 * h; const amp = (0.0011 - 0.0006 * THREE.MathUtils.clamp((s.rpm - 1200) / 1500, 0, 1)) * Math.min(1, s.rpm / 900);
      s.shake[0] = Math.sin(this.ph) * amp; s.shake[1] = Math.sin(this.ph * 2 + 0.7) * amp * 0.8; s.shake[2] = Math.cos(this.ph + 1.3) * amp * 0.5;
      const p = this.pos, l = p.length(), g = ecologyAt(p.x / l, p.y / l, p.z / l, 2); s.onGravel += (g - s.onGravel) * (1 - Math.exp(-h * 8)); if (Math.abs(vert) > 5.5) this.onBump(Math.min(1, Math.abs(vert) / 26));
    }
    for (let i = 0; i < 4; i++) s.susp[i] = THREE.MathUtils.clamp(i < 2 ? this.comp[i]! - (this.comp[0]! + this.comp[1]!) / 2 + 0.006 : Math.min(this.comp[i]!, 0.012), -0.07, 0.07);
    this.stamps[0]!.copy(this.pos).addScaledVector(this.fwd, -MOWER.deck.center[2]);
    for (let i = 0; i < 4; i++) { const [x, z] = WHEELS[i]!; this.stamps[i + 1]!.copy(this.pos).addScaledVector(this.right, x).addScaledVector(this.fwd, -z); }
  }
}
let loadTarget = 0;
/** Grass load is set by the mowing system each frame. */
export const setGrassLoad = (x: number) => { loadTarget = x; };
const U_load = (s: { load: number }, h: number) => { s.load += (loadTarget - s.load) * (1 - Math.exp(-h * 5)); };
void baked;
