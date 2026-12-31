/**
 * The driver on foot: climbing off and on, walking, running, crouching and jumping anywhere on the sphere. It moves one
 * continuous figure: pelvis from the feet, spine from the pelvis, arms and head from the spine, and the camera from the eyes.
 */
import * as THREE from 'three/webgpu';
import { GRAVITY, PLANET_RADIUS as R } from '../../core/constants.ts';
import { ecologyAt, pondDepthAt, terrainHeight } from '../../core/baked.ts';
import type { WorldCollider } from '../../core/asset.ts';
import { U, W } from '../../core/uniforms.ts';
import type { MowerPhysics } from '../../vehicle/MowerPhysics.ts';
import { MOWER } from '../../vehicle/spec.ts';
import { Spring } from '../arms/lean.ts';
import { FORE, UPPER } from '../arms/hand.ts';
import { REACH } from '../body/legs.ts';
import { PIVOT } from '../body/anatomy.ts';
import { createBodyPose } from '../pose.ts';
import { Foot, ground, type Stride } from './gait.ts';
import * as M from './mount.ts';

export type WalkMode = 'seat' | 'halt' | 'exit' | 'walk' | 'align' | 'enter';
export interface WalkInput { x: number; z: number; run: boolean; crouch: boolean; jump: boolean }
export interface StepEvent { pos: THREE.Vector3; side: 0 | 1; strength: number; speed: number; /** depth of the puddle, metres */ water: number; gravel: number; soil: number; kind: 'step' | 'land' }
const V = () => new THREE.Vector3(), clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep, wrapA = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
const H0 = new THREE.Vector3(0, 0.692, 0.5), HIP_X = 0.092, HIP_H = 0.937, one = new THREE.Vector3(1, 1, 1), RADIUS = 0.23;
/** Footprint of the parked machine: x half width, z range. */
const HULL = [[0.4, -1.0, -0.36], [0.57, -0.36, 0.22], [0.5, 0.22, 0.95]] as const;
const mirrorX = (v: THREE.Vector3) => { v.x = -v.x; return v; };

export class Walker {
  mode: WalkMode = 'seat'; readonly pose = createBodyPose();
  /** Body on the ground, its speed, and the way it faces. */
  readonly pos = V(); readonly vel = V(); readonly up = V().set(0, 1, 0); readonly fwd = V().set(0, 0, -1); readonly right = V().set(1, 0, 0); readonly look = V().set(0, 0, -1);
  /** World matrix of the figure (chassis coordinates of the driver). */
  readonly matrix = new THREE.Matrix4(); readonly eye = V(); readonly eyeQuat = new THREE.Quaternion(); /** 0 = the camera belongs to the seat, 1 = to the walker */ view = 0;
  lookYaw = 0; lookPitch = -0.2; private bodyYaw = 0; private ref = V().set(0, 0, -1); private left = V(); private userYaw = 0; private userPitch = 0; private carry = 0; private carryP = 0;
  readonly feet = [new Foot(-1), new Foot(1)] as const; private phase = 0; private moving = false; private turning = false; private idleT = 0;
  air = 0; private vz = 0; grounded = true; exertion = 0; private crouchK = 0; speed = 0;
  private t = 0; private side: -1 | 1 = -1; private gy = [0, 0]; private engaged = false; private alignT = 0; private alignTo = [V(), V()]; private from = V(); private fromYaw = 0; private stood = false;
  private sHip = new Spring(HIP_H); private sLand = new Spring(); private sCrouch = new Spring(); private sYaw = new Spring(); private sPitch = new Spring(); private sRoll = new Spring(); private sSway = new Spring(); private sSwing = new Spring(); private sElbow = new Spring(0.2); private sLean = new Spring(); private sBob = new Spring(HIP_H); private sShift = new Spring(); private runK = new Spring();
  /** With a long piece in both hands he stands bladed and turns with his eyes: 0..1. Cheek on the stock: 0..1. */
  armed = 0; headLean = 0; /** turn of the shoulders for the piece he holds, radians */ brace = 0; /** field of view he wants, and how quickly */ lens = 62; zoom = 5; get climb() { return this.t; } get phase01() { return this.phase; } get runK01() { return this.runK.x < 0 ? 0 : this.runK.x > 1 ? 1 : this.runK.x; } get crouch01() { return this.crouchK; } get land01() { return this.sLand.x; } get accF01() { return this.accF; } get accS01() { return this.accS; }
  colliders: WorldCollider[] = [];
  /** the last footfall, for whatever he carries */ steps = 0; stepSide = 0; stepForce = 0;
  onStep: (e: StepEvent) => void = () => {}; onJump: () => void = () => {}; /** milestones of climbing on or off, for sound and for the engine */ onMount: (what: 'leave' | 'release' | 'push' | 'plate' | 'ground' | 'grab' | 'sit' | 'seated', side: number) => void = () => {};
  private hipW = V(); private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private m = new THREE.Matrix4(); private inv = new THREE.Matrix4(); private a = V(); private b = V(); private c = V(); private d = V(); private q2 = new THREE.Quaternion(); private qi = new THREE.Quaternion(); private wish = V(); private prevVel = V(); private acc = V(); private sh = V();

  get onFoot() { return this.mode === 'walk'; } get busy() { return this.mode === 'exit' || this.mode === 'enter' || this.mode === 'align'; } get seated() { return this.mode === 'seat' || this.mode === 'halt'; }

  // ---- getting off and on ------------------------------------------------------------------------------
  /** Ground point beside the machine in world space for a chassis position; mirrored for the right-hand side. */
  private spot(p: MowerPhysics, xz: readonly [number, number], side: number, out: THREE.Vector3) { return ground(out.set(xz[0] * -side, 0, xz[1]).applyQuaternion(p.quat).add(p.pos)); }
  private free(q: THREE.Vector3, r: number) { const l = q.length(), x = q.x / l, y = q.y / l, z = q.z / l; for (const c of this.colliders) if (this.gap(c, x, y, z) < r) return false; return true; }
  private gap(c: WorldCollider, x: number, y: number, z: number) { const ex = c.b[0] - c.a[0], ey = c.b[1] - c.a[1], ez = c.b[2] - c.a[2], ee = ex * ex + ey * ey + ez * ez, t = ee > 1e-9 ? clamp(((x - c.a[0]) * ex + (y - c.a[1]) * ey + (z - c.a[2]) * ez) / ee, 0, 1) : 0; this.d.set((x - c.a[0] - ex * t) * R, (y - c.a[1] - ey * t) * R, (z - c.a[2] - ez * t) * R); return this.d.length() - c.r; }
  /** Side with room to stand, left preferred. 0 = hemmed in or standing too steeply. */
  private roomAt(p: MowerPhysics, side: -1 | 1) { if (p.up.dot(this.a.copy(p.pos).normalize()) < 0.86) return false; const q = this.spot(p, M.STAND, side, this.b), h = this.c.copy(q).sub(p.pos).dot(p.up); return Math.abs(h) < 0.24 && this.free(q, RADIUS - 0.02); }
  /** Asks to leave the seat. The machine is brought to a stop first. Returns false when there is no room. */
  leave(p: MowerPhysics) { if (this.mode !== 'seat') return false; const s = this.roomAt(p, -1) ? -1 : this.roomAt(p, 1) ? 1 : 0; if (!s && Math.abs(p.state.speed) < 0.3) return false; this.mode = 'halt'; return true; }
  /** The side he could climb on from here, or 0. */
  canEnter(p: MowerPhysics): -1 | 0 | 1 { if (this.mode !== 'walk' || !this.grounded || p.up.dot(this.up) < 0.86) return 0; let best: -1 | 0 | 1 = 0, bd = 0.95; for (const s of [-1, 1] as const) { const d = this.spot(p, M.STAND, s, this.b).distanceTo(this.pos); if (d < bd && this.free(this.b, 0.15) && Math.abs(this.c.copy(this.b).sub(p.pos).dot(p.up)) < 0.3) { bd = d; best = s; } } return best; }
  enter(p: MowerPhysics) { const s = this.canEnter(p); if (!s) return false; this.side = s; this.mode = 'align'; this.alignT = 0; this.vel.set(0, 0, 0); this.from.copy(this.pos); this.aim(p); this.fromYaw = this.bodyYaw; this.carry = wrapA(this.lookYaw - this.faceYaw()); this.carryP = this.lookPitch; this.userYaw = this.userPitch = 0; this.outerFoot.raise(); this.groundLevels(p); this.spot(p, M.OUTER, s, this.alignTo[0]!); this.spot(p, M.INNER, s, this.alignTo[1]!); return true; }
  private faceYaw() { return -this.side * M.FACE; }
  private get outerFoot() { return this.feet[this.side < 0 ? 0 : 1]; } private get innerFoot() { return this.feet[this.side < 0 ? 1 : 0]; }
  /** Angles are measured from the mower's heading while he deals with it. */
  private aim(p: MowerPhysics) { const body = this.dir(this.bodyYaw, V()), look = this.dir(this.lookYaw, V()); this.ref.copy(p.fwd).addScaledVector(this.up, -p.fwd.dot(this.up)).normalize(); this.left.crossVectors(this.up, this.ref); const ang = (v: THREE.Vector3) => Math.atan2(v.dot(this.left), v.dot(this.ref)); this.bodyYaw = ang(body); this.lookYaw = ang(look); this.sYaw.x = 0; this.sYaw.v = 0; }
  private groundLevels(p: MowerPhysics) { this.qi.copy(p.quat).invert(); [M.OUTER, M.INNER].forEach((xz, i) => { this.gy[i] = this.spot(p, xz, this.side, this.a).sub(p.pos).applyQuaternion(this.qi).y; }); }
  private begin(p: MowerPhysics, rigYaw: number, rigPitch: number) {
    const s = this.roomAt(p, -1) ? -1 : this.roomAt(p, 1) ? 1 : 0; if (!s) { this.mode = 'seat'; return false; } this.side = s; this.mode = 'exit'; this.t = 0; this.stood = false; this.engaged = false; p.parked = true; p.state.bladesOn = false; this.up.copy(p.pos).normalize(); this.pos.copy(p.pos);
    this.ref.copy(p.fwd).addScaledVector(this.up, -p.fwd.dot(this.up)).normalize(); this.left.crossVectors(this.up, this.ref); this.bodyYaw = 0; this.lookYaw = this.carry = rigYaw; this.lookPitch = this.carryP = rigPitch; this.userYaw = this.userPitch = 0; this.vel.set(0, 0, 0); this.groundLevels(p); this.onMount('leave', s); return true;
  }
  /** Put on his feet beside the machine: end of the climb. */
  private stand(p: MowerPhysics) {
    this.spot(p, M.STAND, this.side, this.pos); this.up.copy(this.pos).normalize(); this.ref.copy(p.fwd).addScaledVector(this.up, -p.fwd.dot(this.up)).normalize(); this.left.crossVectors(this.up, this.ref); this.bodyYaw = this.faceYaw(); this.axes();
    this.outerFoot.place(this.spot(p, M.OUTER, this.side, this.a), this.dir(-this.side * 0.95, this.b)); this.innerFoot.place(this.spot(p, M.INNER, this.side, this.a), this.fwd); this.sHip.x = this.sBob.x = 0.9; this.sHip.v = this.sBob.v = 0; this.air = this.vz = 0; this.grounded = true; this.idleT = 0; this.stood = true;
  }
  private dir(yaw: number, out: THREE.Vector3) { return out.copy(this.ref).multiplyScalar(Math.cos(yaw)).addScaledVector(this.left, Math.sin(yaw)); }
  private axes() { this.up.copy(this.pos).normalize(); this.ref.addScaledVector(this.up, -this.ref.dot(this.up)).normalize(); this.left.crossVectors(this.up, this.ref); this.dir(this.bodyYaw, this.fwd); this.dir(this.lookYaw, this.look); this.right.crossVectors(this.fwd, this.up); }

  angleOf(v: THREE.Vector3) { return Math.atan2(v.dot(this.left), v.dot(this.ref)); }
  /** Mouse movement, radians. */
  turn(dy: number, dp: number) { if (this.mode === 'walk') { this.lookYaw += dy; this.lookPitch = clamp(this.lookPitch + dp, -1.36, 1.2); } else { this.userYaw = clamp(this.userYaw + dy, -1.6, 1.6); this.userPitch = clamp(this.userPitch + dp, -0.9, 0.9); } }

  /** `camYaw`: heading of a following camera (radians from `ref`), or null when he looks for himself. */
  update(dt: number, p: MowerPhysics, chassis: THREE.Matrix4, inp: WalkInput, rigYaw: number, rigPitch: number, camYaw: number | null) {
    const d = Math.min(0.05, dt);
    if (this.mode === 'halt' && Math.abs(p.state.speed) < 0.05 && p.vel.length() < 0.08) this.begin(p, rigYaw, rigPitch);
    if (this.seated) { this.pose.weight = 0; this.pose.standing = false; this.view = 0; this.matrix.copy(chassis); U.walker.value.w = U.footL.value.w = U.footR.value.w = 0; return; }
    if (d > 0) {
      if (this.mode === 'exit') { const t0 = this.t; this.t = Math.min(M.LENGTH, this.t + d); this.cues(t0, this.t); if (this.t >= M.DOWN && !this.stood) this.stand(p); if (this.stood) this.locomote(d, null, camYaw, p); if (this.t >= M.LENGTH) { this.mode = 'walk'; this.lookYaw = this.bodyYaw + this.carry * 0 + this.userYaw; } }
      else if (this.mode === 'align') {
        const T = 0.56, t0 = this.alignT; this.alignT += d; const k = smooth(this.alignT / T, 0, 1); this.spot(p, M.STAND, this.side, this.a); this.pos.copy(this.from).lerp(this.a, k); ground(this.pos); this.bodyYaw = this.fromYaw + wrapA(this.faceYaw() - this.fromYaw) * k; this.axes();
        this.guide(this.outerFoot, this.alignTo[0]!, -this.side * 0.95, this.alignT / 0.28, d); if (t0 < 0.27 && this.alignT >= 0.27) this.innerFoot.raise(); if (this.alignT > 0.27) this.guide(this.innerFoot, this.alignTo[1]!, this.faceYaw(), (this.alignT - 0.27) / 0.29, d);
        this.locomote(d, null, null, p, true); if (this.alignT >= T) { this.mode = 'enter'; this.t = M.LENGTH; this.engaged = false; this.outerFoot.place(this.alignTo[0]!, this.dir(-this.side * 0.95, this.b)); this.innerFoot.place(this.alignTo[1]!, this.fwd); }
      } else if (this.mode === 'enter') { const t0 = this.t; const u = 1 - this.t / M.LENGTH; this.t = Math.max(0, this.t - d * (0.86 + 0.42 * Math.sin(Math.PI * Math.min(1, u + 0.1)))); this.cues(t0, this.t); if (this.t > M.DOWN) this.locomote(d, null, null, p, true); if (this.t <= 0) { this.mode = 'seat'; p.parked = false; this.onMount('seated', this.side); this.pose.weight = 0; this.pose.standing = false; this.view = 0; this.matrix.copy(chassis); this.lookYaw = this.carry * 0 + this.userYaw; U.walker.value.w = U.footL.value.w = U.footR.value.w = 0; return; } }
      else this.locomote(d, inp, camYaw, p);
    }
    this.figure(d, p, chassis);
    const onG = this.mode === 'walk' || this.mode === 'align' || this.stood || this.t > 0.95 ? 1 : 0, g = this.a.copy(this.hipW); ground(g); U.walker.value.set(g.x, g.y, g.z, onG * (1 - smooth(this.air, 0.1, 0.5)));
    this.feet.forEach((f, i) => { const u = (i ? U.footR : U.footL).value as THREE.Vector4, w = this.pinned(f) ? f.w * (1 - Math.min(1, f.lift * 12)) : 0; u.set(f.p.x + f.fwd.x * 0.03, f.p.y + f.fwd.y * 0.03, f.p.z + f.fwd.z * 0.03, w); });
  }
  /** Is this boot in the hands of the gait (on the ground) rather than of the climb? */
  private pinned(f: Foot) { return this.mode === 'walk' || this.mode === 'align' || (this.stood && this.t >= M.DOWN) || (this.mode === 'enter' && this.t >= M.DOWN) || (f === this.outerFoot && this.t > 1.02); }
  private guide(f: Foot, to: THREE.Vector3, yaw: number, k: number, _d: number) { const s = smooth(k, 0, 1); if (k <= 0 || f.planted) return; f.guide(to, this.dir(yaw, this.b), s); if (k >= 1) { f.place(to, this.dir(yaw, this.b)); this.step(f, 0.55); } }
  private cues(a: number, b: number) {
    const at = (t: number) => (a < t && b >= t) || (a > t && b <= t), off = b > a, s = this.side;
    if (at(0.12)) this.onMount(off ? 'release' : 'grab', s); if (at(0.36)) this.onMount(off ? 'push' : 'sit', s); if (at(0.5) && !off) this.onMount('plate', s);
    if (at(0.99)) { this.onMount(off ? 'ground' : 'push', s); if (off) this.step(this.outerAt(), 1.25); } if (at(1.03) && !off) this.onMount('plate', s); if (at(1.2) && !off) this.onMount('grab', s); if (at(M.DOWN) && off) this.step(this.innerFoot, 0.9);
  }
  private outerAt() { const f = this.outerFoot, p = this.lastP!; this.spot(p, M.OUTER, this.side, this.a); f.place(this.a, this.dir(-this.side * 0.95, this.b)); return f; }
  private lastP: MowerPhysics | null = null;
  private step(f: Foot, strength: number, kind: 'step' | 'land' = 'step') { this.steps++; this.stepSide = f.side < 0 ? 0 : 1; this.stepForce = strength; const q = f.p, l = q.length(), x = q.x / l, y = q.y / l, z = q.z / l; this.onStep({ pos: q, side: f.side < 0 ? 0 : 1, strength, speed: this.speed, water: Math.max(0, pondDepthAt(x, y, z, W.puddle.value)), gravel: ecologyAt(x, y, z, 2), soil: ecologyAt(x, y, z, 0), kind }); }

  // ---- walking -----------------------------------------------------------------------------------------
  private locomote(dt: number, inp: WalkInput | null, camYaw: number | null, p: MowerPhysics, held = false) {
    const own = camYaw === null, head = own ? this.lookYaw : camYaw, crouch = !!inp?.crouch; this.prevVel.copy(this.vel); this.lastP = p;
    this.crouchK = clamp(this.sCrouch.to(crouch ? 1 : 0, 8, dt), 0, 1); this.dir(head, this.a); this.b.crossVectors(this.a, this.up);
    let v = 0; this.wish.set(0, 0, 0); const mag = inp ? Math.hypot(inp.x, inp.z) : 0;
    if (inp && mag > 0) {
      this.wish.copy(this.a).multiplyScalar(inp.z / mag).addScaledVector(this.b, inp.x / mag); const h = (k: number) => { this.c.copy(this.pos).addScaledVector(this.wish, k); return terrainHeight(this.c.x, this.c.y, this.c.z); }, slope = (h(0.3) - h(-0.3)) / 0.6;
      const l = this.pos.length(), water = Math.max(0, pondDepthAt(this.pos.x / l, this.pos.y / l, this.pos.z / l, W.puddle.value)); v = crouch ? 0.8 : inp.run ? 3.3 : 1.4; if (own && inp.z < 0) v *= 0.68; else if (own && inp.z === 0) v *= 0.82; v *= clamp(1 - slope * 0.9, 0.55, 1.08) * (1 - Math.min(0.35, water * 2.2)); this.wish.multiplyScalar(v);
    }
    const k = this.grounded ? (v > 0 ? (v > 2 ? 4.2 : 6) : 7.5) : 0.9; if (!held) { if (this.grounded || v > 0) this.vel.lerp(this.wish, 1 - Math.exp(-k * dt)); if (v === 0 && this.vel.length() < 0.02) this.vel.set(0, 0, 0); this.pos.addScaledVector(this.vel, dt); this.collide(p); }
    if (inp?.jump && this.grounded && this.crouchK < 0.5) { this.vz = 2.75 + 0.12 * this.vel.length(); this.grounded = false; this.air = 0.021; this.onJump(); }
    if (!this.grounded) { this.vz -= GRAVITY * dt; this.air += this.vz * dt; if (this.air <= 0) { const hit = -this.vz; this.air = 0; this.vz = 0; this.grounded = true; this.sLand.v -= hit * 0.62; for (const f of this.feet) this.step(f, 0.7 + hit * 0.25, 'land'); } }
    ground(this.pos); const n = this.a.copy(this.pos).normalize(); this.vel.addScaledVector(n, -this.vel.dot(n)); this.axes(); this.speed = this.vel.length();
    this.acc.copy(this.vel).sub(this.prevVel).divideScalar(dt); const sp = this.speed, run = clamp(this.runK.to(smooth(sp, 1.7, 2.9), 7, dt), 0, 1);
    // the torso follows the way he goes, and the head when it has turned too far
    if (!held && this.mode === 'walk') {
      let want = this.bodyYaw; const mv = sp > 0.15 ? Math.atan2(this.vel.dot(this.left), this.vel.dot(this.ref)) : 0;
      if (own) { const off = wrapA(this.lookYaw - this.bodyYaw); if (this.lookYaw - this.bodyYaw > Math.PI || this.lookYaw - this.bodyYaw < -Math.PI) this.bodyYaw = this.lookYaw - off; if (sp > 0.15) { const rel = wrapA(mv - this.lookYaw); want = this.lookYaw + (Math.abs(rel) > 1.75 ? clamp(wrapA(rel - Math.PI), -0.5, 0.5) * 0.5 : clamp(rel, -0.8, 0.8) * 0.5); this.turning = true; } else { if (Math.abs(off) > lerp(0.95, 0.24, this.armed)) this.turning = true; if (Math.abs(off) < lerp(0.12, 0.05, this.armed)) this.turning = false; if (this.turning) want = this.lookYaw; } }
      else if (sp > 0.15) { want = mv; this.lookYaw = this.bodyYaw; this.lookPitch += (-0.12 - this.lookPitch) * (1 - Math.exp(-dt * 3)); }
      const rate = clamp(wrapA(want - this.bodyYaw) * 9, -5.2, 5.2); this.sYaw.to(rate, 14, dt); this.bodyYaw += this.sYaw.x * dt; if (!own && sp > 0.15) this.lookYaw = this.bodyYaw; if (own && Math.abs(wrapA(this.lookYaw - this.bodyYaw)) > lerp(1.45, 0.62, this.armed)) this.bodyYaw = this.lookYaw - Math.sign(wrapA(this.lookYaw - this.bodyYaw)) * lerp(1.45, 0.62, this.armed); this.axes();
    } else this.sYaw.to(0, 14, dt);
    // feet
    const was = this.moving; this.moving = sp > (was ? 0.1 : 0.16); const freq = 0.6 + 0.36 * Math.min(sp, 1.5) + 0.22 * clamp(sp - 1.5, 0, 2.2), duty = lerp(0.62, 0.36, run), along = sp > 0.05 ? this.vel.dot(this.fwd) / sp : 0, st: Stride = { moving: this.moving, speed: sp, along, freq, duty, run, vel: this.vel, pos: this.pos, fwd: this.fwd, right: this.right, up: this.up, air: this.air, crouch: this.crouchK };
    if (held) return this.settle(dt, st);
    if (this.moving && !was) { const lag = (f: Foot) => this.a.copy(f.p).sub(this.pos).dot(this.vel), L = lag(this.feet[0]) < lag(this.feet[1]); this.phase = L ? duty - 0.02 : duty - 0.02 + 0.5; }
    if (this.moving) this.phase = (this.phase + freq * dt) % 1;
    for (let i = 0; i < 2; i++) { const f = this.feet[i]!; if (f.step(st, (this.phase + i * 0.5) % 1, dt) && this.air <= 0.02) this.step(f, lerp(0.35, 1, smooth(sp, 0.2, 3)) * (1 - 0.5 * this.crouchK)); }
    if (!this.moving) { this.idleT += dt; const [l, r] = this.feet; if (l.planted && r.planted && this.idleT > 0.12 && this.grounded) { const el = l.error(st) + Math.abs(Math.acos(clamp(l.fwd.dot(this.fwd), -1, 1))) * 0.16, er = r.error(st) + Math.abs(Math.acos(clamp(r.fwd.dot(this.fwd), -1, 1))) * 0.16, lim = this.turning ? 0.09 : 0.075; if (Math.max(el, er) > lim) { (el > er ? l : r).raise(); this.idleT = 0; } } } else this.idleT = 0;
    this.settle(dt, st);
  }
  private swing = 0; private bob = 0; private sway = 0; private accF = 0; private accS = 0;
  /** Springs of the body above the feet. */
  private settle(dt: number, st: Stride) {
    const [l, r] = this.feet, f = this.fwd, c = this.crouchK; this.swing = clamp((this.a.copy(r.p).sub(l.p).dot(f)) / 0.7, -1.05, 1.05); if (this.air > 0.02) this.swing *= 0.4;
    this.sSwing.to(this.swing, 13, dt); this.sLand.to(0, 9, dt); this.sSway.to((r.w - l.w) * lerp(0.02, 0.008, st.run) * (st.moving ? 1 : 0.6), 10, dt);
    // hips as high as the reach of the planted legs allows
    let h = HIP_H - 0.012 - 0.31 * c - 0.03 * st.run + this.sLand.x * 0.9; if (st.run > 0.05) h += Math.abs(Math.sin(this.phase * Math.PI * 2 + 0.6)) * 0.055 * st.run;
    this.b.copy(this.pos).addScaledVector(this.fwd, -0.11 * c); for (const q of this.feet) { if (!q.planted) continue; this.c.copy(q.ankle).sub(this.b); const up = this.c.dot(this.up), side = this.c.addScaledVector(this.up, -up).addScaledVector(this.right, -q.side * HIP_X).length(); h = Math.min(h, up + Math.sqrt(Math.max(0.05, (REACH * 0.993) ** 2 - side * side))); }
    this.sHip.to(Math.max(0.42, h), h < this.sHip.x ? 34 + 40 * Math.min(1, (this.sHip.x - h) * 40) : 20, dt); this.sBob.to(this.sHip.x, 5.5, dt);
    this.accF += (clamp(this.acc.dot(f), -6, 6) - this.accF) * (1 - Math.exp(-dt * 8)); this.accS += (clamp(this.acc.dot(this.right), -6, 6) - this.accS) * (1 - Math.exp(-dt * 8));
    const down = smooth(-this.lookPitch, 0.35, 1.3), stand = 1 - smooth(st.speed, 0.2, 1.2); this.sShift.to(down * stand, 5, dt); this.sLean.to(-0.025 - (0.018 * Math.min(st.speed, 1.5) + 0.06 * st.run) * Math.max(-0.4, st.along) - this.accF * 0.018 - 0.5 * c - 0.2 * this.sShift.x - 0.1 * down * (1 - stand) + this.sLand.x * 0.9, 9, dt);
    this.sPitch.to(-0.02 * st.run - 0.25 * c, 9, dt); this.sRoll.to((l.w - r.w) * 0.022 * (st.moving ? 1 : 0) - clamp(this.accS * 0.02, -0.1, 0.1), 9, dt); this.sElbow.to(lerp(0.24, 1.5, st.run) + 0.7 * c, 7, dt);
    this.exertion += ((st.run > 0.5 ? 1 : 0) - this.exertion) * (1 - Math.exp(-dt * (st.run > 0.5 ? 0.16 : 0.07))); this.pose.breath += dt * (1 + 1.7 * this.exertion); this.pose.breathDepth = 1 + 2.2 * this.exertion; void this.bob; void this.sway;
  }
  private collide(p: MowerPhysics) {
    for (let it = 0; it < 2; it++) {
      const l = this.pos.length(), x = this.pos.x / l, y = this.pos.y / l, z = this.pos.z / l;
      for (const c of this.colliders) { if (x * c.a[0] + y * c.a[1] + z * c.a[2] < 0.9) continue; const g = this.gap(c, x, y, z); if (g >= RADIUS) continue; const n = this.d.normalize(); this.pos.addScaledVector(n, RADIUS - g); const vn = this.vel.dot(n); if (vn < 0) this.vel.addScaledVector(n, -vn); }
      const q = this.a.copy(this.pos).sub(p.pos).applyQuaternion(this.qi.copy(p.quat).invert()); if (Math.abs(q.y) > 1.2 || Math.abs(q.x) > 1.2 || Math.abs(q.z) > 1.5) return;
      let best = -1e9, nx = 0, nz = 0; for (const [hw, z0, z1] of HULL) { const cz = (z0 + z1) / 2, dx = Math.abs(q.x) - hw, dz = Math.abs(q.z - cz) - (z1 - z0) / 2, sx = Math.sign(q.x) || 1, sz = Math.sign(q.z - cz) || 1, ox = Math.max(dx, 0), oz = Math.max(dz, 0), o = Math.hypot(ox, oz), pen = RADIUS - (o > 0 ? o : Math.max(dx, dz)); if (pen > best) { best = pen; if (o > 0) { nx = (sx * ox) / o; nz = (sz * oz) / o; } else if (dx > dz) { nx = sx; nz = 0; } else { nx = 0; nz = sz; } } }
      if (best > 0) { this.b.set(nx, 0, nz).applyQuaternion(p.quat); this.pos.addScaledVector(this.b, best); const vn = this.vel.dot(this.b); if (vn < 0) this.vel.addScaledVector(this.b, -vn); }
    }
  }

  // ---- the figure --------------------------------------------------------------------------------------
  private hipA = V(); private qA = new THREE.Quaternion(); private hipB = V(); private qB = new THREE.Quaternion();
  private figure(dt: number, p: MowerPhysics, chassis: THREE.Matrix4) {
    const P = this.pose, climb = this.mode === 'exit' || this.mode === 'enter', t = this.t, s = this.side, mir = s > 0; this.lastP = p;
    const wk = !climb ? 1 : this.stood || this.mode === 'enter' ? smooth(t, 1.5, M.LENGTH) : 0; // share of the walker's own balance
    if (wk > 0) {
      const yaw = this.sSwing.x * 0.1; this.q.setFromRotationMatrix(this.m.makeBasis(this.right, this.up, this.a.copy(this.fwd).negate())); this.qA.copy(this.q).multiply(this.q2.setFromEuler(this.e.set(this.sPitch.x, yaw, this.sRoll.x)));
      this.hipA.copy(this.pos).addScaledVector(this.up, this.sHip.x + this.air).addScaledVector(this.right, this.sSway.x).addScaledVector(this.fwd, -0.11 * this.crouchK - 0.035 * this.sShift.x + 0.01 * this.speed);
    }
    if (wk < 1) {
      const g = smooth(t, 0.82, 1.2) * (this.gy[0]! + this.gy[1]!) / 2; this.hipB.set(M.hip.x.at(t), M.hip.y.at(t) + g, M.hip.z.at(t)); let yaw = M.hip.yaw.at(t), roll = M.hip.roll.at(t); if (mir) { this.hipB.x *= -1; yaw = -yaw; roll = -roll; }
      this.hipB.applyMatrix4(chassis); this.qB.setFromRotationMatrix(chassis).multiply(this.q2.setFromEuler(this.e.set(0, yaw, roll))); if (wk <= 0) { this.hipA.copy(this.hipB); this.qA.copy(this.qB); } else { this.hipA.lerpVectors(this.hipB, this.hipA, wk); this.qB.slerp(this.qA, wk); this.qA.copy(this.qB); }
      if (this.mode === 'exit' && !this.stood) { this.pos.copy(this.hipA); ground(this.pos); this.bodyYaw = yaw; this.axes(); this.crouchK = this.sCrouch.x = this.sCrouch.v = 0; }
    }
    this.hipW.copy(this.hipA); this.matrix.compose(this.hipA, this.qA, one).multiply(this.m.makeTranslation(-H0.x, -H0.y, -H0.z)); this.inv.copy(this.matrix).invert(); P.chassis.multiplyMatrices(this.inv, chassis); P.standing = true; P.weight = climb ? smooth(t, 0, 0.22) : 1;
    // head and spine
    if (this.mode === 'exit') { const k = smooth(t, 0.1, M.LENGTH), lead = -s * M.hip.yaw.at(t + 0.14); this.lookYaw = this.carry * (1 - k) + lead + this.userYaw; this.lookPitch = clamp(lerp(this.carryP, -0.27, k) + M.glance.at(t) + this.userPitch, -1.3, 1.1); }
    else if (this.mode === 'enter' || this.mode === 'align') { const k = this.mode === 'align' ? 0 : smooth(1 - t / M.LENGTH, 0, 0.9), base = this.mode === 'align' ? this.faceYaw() : -s * M.hip.yaw.at(t - 0.14); this.lookYaw = this.carry * (1 - k) + base + this.userYaw; this.lookPitch = clamp(lerp(this.carryP, -13 * (Math.PI / 180), k) + M.glance.at(t) * (this.mode === 'align' ? 0 : 1) + this.userPitch, -1.3, 1.1); }
    this.dir(this.lookYaw, this.look); const rel = clamp(wrapA(this.lookYaw - this.bodyYaw), -1.6, 1.6), pit = this.lookPitch;
    const bend = lerp(climb ? M.bend.at(t) : 0, this.sLean.x, wk), twist = lerp(0, -this.sSwing.x * 0.2 * (1 - 0.7 * this.armed) + rel * lerp(0.22, 0.6, this.armed) + this.brace, wk) + (1 - wk) * rel * 0.1; P.spine.makeRotationFromEuler(this.e.set(bend + Math.min(0, pit) * 0.05, twist, -this.sRoll.x * 0.7 * wk)); this.a.set(...PIVOT.spine); this.b.copy(this.a).applyMatrix4(P.spine); P.spine.setPosition(this.a.sub(this.b));
    P.head.set(clamp(pit - bend * 0.9, -0.85, 0.7), clamp(rel - twist, -1.15, 1.15), 0);
    // legs
    for (let i = 0; i < 2; i++) {
      if (this.mode === 'walk' && this.air <= 0) this.feet[i]!.relax(this.a.set(this.feet[i]!.side * HIP_X, 0, 0).applyQuaternion(this.qA).add(this.hipW), REACH * 0.997);
      const f = this.feet[i]!, L = P.legs[i]!, isOut = f === this.outerFoot; let ground01 = 1;
      if (climb && t < M.DOWN + 0.1 && !(isOut && t > 1.12)) { // carried by the keyframes, in the machine's own space
        const k = isOut ? M.outer : M.inner, gy = this.gy[isOut ? 0 : 1]!, y = k.y.at(t); this.a.set(k.x.at(t), y >= 0 ? 0.421 + y : lerp(0.421, gy + 0.108, -y), k.z.at(t)); let yw = k.yaw.at(t); if (mir) { this.a.x *= -1; yw = -yw; } this.a.applyMatrix4(chassis); this.q.setFromRotationMatrix(chassis).multiply(this.q2.setFromEuler(this.e.set(k.pitch.at(t), yw, 0)));
        ground01 = isOut ? smooth(t, 1.0, 1.12) : smooth(t, M.DOWN, M.DOWN + 0.1); if (ground01 > 0) { this.a.lerp(f.ankle, ground01); this.q.slerp(f.quat, ground01); }
      } else { this.a.copy(f.ankle); this.q.copy(f.quat); }
      L.ankle.copy(this.a).applyMatrix4(this.inv); L.foot.copy(this.q2.copy(this.qA).invert()).multiply(this.q); this.a.set(0, 0, -1).applyQuaternion(L.foot); L.pole.set(f.side * 0.1, 0.12, -1).normalize().lerp(this.a, 0.45); L.pole.y = Math.max(L.pole.y, 0.05); L.pole.normalize();
    }
    this.arms(climb, t, wk, chassis);
    // eyes
    const yw = rel, dn = Math.max(0, -Math.sin(pit)); this.a.set(MOWER.eye[0] - Math.sin(yw) * 0.085, MOWER.eye[1] + Math.sin(pit) * 0.05, MOWER.eye[2] - (Math.cos(yw) - 1) * 0.03 - dn * 0.085).applyMatrix4(P.spine).applyMatrix4(this.matrix);
    const br = Math.sin(P.breath * 1.45 + 0.3) * 0.0022 * P.breathDepth; this.eye.copy(this.a).addScaledVector(this.up, -0.03 * this.headLean + br - (this.sHip.x - this.sBob.x) * 0.5 * wk).addScaledVector(this.right, 0.065 * this.headLean - this.sSway.x * 0.5 * wk).addScaledVector(this.look, 0.035 * this.headLean);
    this.a.crossVectors(this.look, this.up); this.q.setFromRotationMatrix(this.m.makeBasis(this.a, this.up, this.b.copy(this.look).negate())); const T = U.time.value as number; this.eyeQuat.copy(this.q).multiply(this.q2.setFromEuler(this.e.set(pit + Math.sin(T * 0.29 + 1) * 0.0022 + this.sLand.x * 0.12, Math.sin(T * 0.37) * 0.003, -this.sRoll.x * 0.35 * wk - clamp(this.accS * 0.004, -0.02, 0.02))));
    this.view = climb ? smooth(t, 0, 0.42) : 1; void dt;
  }
  private arms(climb: boolean, t: number, wk: number, chassis: THREE.Matrix4) {
    const P = this.pose, run = this.runK.x, sw = this.sSwing.x, c = this.crouchK, T = U.time.value as number;
    for (let i = 0; i < 2; i++) {
      const o = P.hands[i]!, sg = i ? -1 : 1, isOut = (i === 0) === (this.side < 0), b = MOWER.shoulders[i as 0 | 1]; this.sh.set(b[0], b[1], b[2]).applyMatrix4(P.spine); this.sh.x *= sg; // left-arm space
      const fore = (i ? -1 : 1) * sw * wk, amp = lerp(0.3, 0.6, run), ang = fore * amp + 0.05 - 0.3 * run + 0.06 * c + Math.sin(T * 0.8 + i * 2) * 0.012 + clamp(this.air, 0, 0.3) * 1.2, el = this.sElbow.x + Math.max(0, fore) * lerp(0.14, 0.35, run) + clamp(this.air, 0, 0.3) * 1.5, out = 0.17 + 0.05 * c + clamp(this.air, 0, 0.3) * 1.1;
      this.a.set(-out, -Math.cos(ang), -Math.sin(ang)).normalize(); this.b.set(lerp(-0.07, 0.24, run) - 0.4 * clamp(this.air, 0, 0.3), -Math.cos(ang + el), -Math.sin(ang + el)).normalize(); o.pos.copy(this.sh).addScaledVector(this.a, UPPER).addScaledVector(this.b, FORE);
      this.basis(this.b, this.c.set(-0.8, 0.15 * run, -0.75 + 0.55 * run), o.quat); o.open = lerp(0.5, 0.2, run); o.pole.set(-0.28, 0.05, 1); o.free = 1;
      if (climb) {
        const l = isOut ? M.lean.at(t) : 0; o.free = (isOut ? M.outerFree : M.innerFree).at(t);
        if (l > 0) { this.a.set(M.FENDER[0], M.FENDER[1], M.FENDER[2]); if ((this.side > 0) !== (i === 1)) mirrorX(this.a); // chassis space, left-hand version
          if (i === 1) mirrorX(this.a); this.a.applyMatrix4(P.chassis); if (i === 1) mirrorX(this.a); this.q.setFromRotationMatrix(P.chassis); if (i === 1) { this.q.y *= -1; this.q.z *= -1; } this.basis(this.b.set(-0.45, -0.12, -0.88).normalize(), this.c.set(0, 1, 0), this.q2); this.q.multiply(this.q2);
          o.pos.lerp(this.a, l); o.quat.slerp(this.q, l); o.open = lerp(o.open, 1.45, l); this.c.set(-0.8, 0, 0.6); o.pole.lerp(this.c, l); }
        o.pos.y += Math.sin(Math.PI * o.free) * 0.05 + Math.sin(Math.PI * l) * 0.03;
      }
    } void chassis;
  }
  /** Hand frame from the direction of the fingers and the side the back of the hand faces. */
  private basis(x: THREE.Vector3, back: THREE.Vector3, out: THREE.Quaternion) { const y = this.d.copy(back).addScaledVector(x, -back.dot(x)).normalize(), z = zz.crossVectors(x, y); return out.setFromRotationMatrix(this.m.makeBasis(x, y, z)); }
}
const zz = V();
