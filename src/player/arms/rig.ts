/**
 * Runtime arm solver. Both arms are solved in LEFT-arm space (the right arm sees a mirrored wheel) and the
 * bone matrices are mirrored on output, so left and right behave identically without negative scales.
 *
 * Bones are skinning matrices: they map bind-pose hand space (metres) directly to chassis space, boneInverses are identity.
 */
import * as THREE from 'three/webgpu';
import { MOWER, type MowerState } from '../../vehicle/spec.ts';
import { B, BONES, fingers, FORE, REST, rest, RIM, thumb, UPPER } from './hand.ts';
import { Lean, mixSpine, Spring } from './lean.ts';
import { norm, sub, type RV } from './vec.ts';
import type { BodyPose, HandTarget } from '../pose.ts';

const MM = 0.001, DEG = Math.PI / 180, v = (a: RV, s = 1) => new THREE.Vector3(a[0] * s, a[1] * s, a[2] * s);
const S = MOWER.steering, C = v(S.center), st = Math.sin(S.tilt), ct = Math.cos(S.tilt);
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;
// ---- constants in bind (hand) space, metres --------------------------------------------------------
const bElbow = v(rest.elbow, MM), bFore = v(rest.fore), bHinge = v(rest.hinge), bUpDir = v(norm(sub(rest.elbow, rest.shoulder)));
const frameOf = (x: THREE.Vector3, hinge: THREE.Vector3, m: THREE.Matrix4, t: { y: THREE.Vector3; z: THREE.Vector3 }) => { t.z.copy(hinge).addScaledVector(x, -hinge.dot(x)).normalize(); t.y.crossVectors(t.z, x); return m.makeBasis(x, t.y, t.z); };
const scratch = { y: new THREE.Vector3(), z: new THREE.Vector3() };
const foreInv = frameOf(bFore, bHinge, new THREE.Matrix4(), scratch).clone().transpose(), upInv = frameOf(bUpDir, bHinge, new THREE.Matrix4(), scratch).clone().transpose();
const rimE = v(RIM.E), rimT = v(RIM.T), rimN = v(RIM.N), rimC = v(RIM.C, MM);
const rimInv = new THREE.Matrix4().makeBasis(rimE, rimT, rimN).transpose();

/** A resting thumb lies beside the forefinger instead of opposing it. */
const thumbRest = (() => { const t = v(norm(sub(thumb.j[3]!, thumb.j[0]!))), a = new THREE.Vector3().crossVectors(t, new THREE.Vector3(1, -0.1, 0.12).normalize()); return { axis: a.clone().normalize(), angle: Math.asin(Math.min(1, a.length())) }; })();
export interface Joint { bone: number; parent: number; o: THREE.Vector3; axis: THREE.Vector3; open: number; tight: number }
export const joints: Joint[] = [];
{
  const n = v(thumb.nail);
  // thumb: opening lifts the pad off the rim
  const seg = (k: number) => norm(sub(thumb.j[k + 1]!, thumb.j[k]!));
  const ax = (k: number) => new THREE.Vector3().crossVectors(v(seg(k)), n).normalize();
  joints.push({ bone: B.thumb, parent: B.hand, o: v(thumb.j[0], MM), axis: ax(0), open: 13 * DEG, tight: 0 });
  joints.push({ bone: B.thumb + 1, parent: B.thumb, o: v(thumb.j[1], MM), axis: ax(1), open: 9 * DEG, tight: 0 });
  joints.push({ bone: B.thumb + 2, parent: B.thumb + 1, o: v(thumb.j[2], MM), axis: ax(2), open: -9 * DEG, tight: -1.2 * DEG });
  fingers.forEach((f, i) => { for (let k = 0; k < 3; k++) joints.push({ bone: B.finger + i * 3 + k, parent: k ? B.finger + i * 3 + k - 1 : B.hand, o: v(f.j[k]!, MM), axis: v(f.axis), open: -[f.flex[0] - (20 + i * 4) * DEG, f.flex[1] - (34 + i * 3) * DEG, f.flex[2] - 14 * DEG][k]!, tight: [0, 0.9, 1.2][k]! * DEG }); });
}

const dirW = new THREE.Vector3(), tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), hingeV = new THREE.Vector3(), mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), mC = new THREE.Matrix4(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3();
const mirrorC = new THREE.Matrix4().makeScale(-1, 1, 1), mirrorH = new THREE.Matrix4().makeScale(1, 1, -1);

/** Hand matrix (bind hand space -> chassis) with the palm on the rim at angle th. */
function handMatrix(th: number, out: THREE.Matrix4) {
  const s = Math.sin(th), c = Math.cos(th);
  out.makeBasis(vx.set(s, st * c, -ct * c), vy.set(c, -st * s, ct * s), vz.set(0, ct, st)).multiply(rimInv);
  tmpA.copy(rimC).applyMatrix4(out); // rotated bind centre
  return out.setPosition(C.x - tmpA.x, C.y - tmpA.y, C.z - tmpA.z);
}
function solveElbow(sh: THREE.Vector3, wr: THREE.Vector3, sw: number, out: THREE.Vector3) {
  dirW.subVectors(wr, sh); const L = Math.min(dirW.length(), (UPPER + FORE) * 0.999), a = (UPPER * UPPER - FORE * FORE + L * L) / (2 * L), h = Math.sqrt(Math.max(0, UPPER * UPPER - a * a));
  dirW.normalize(); tmpA.set(0, -1, 0).addScaledVector(dirW, dirW.y).normalize(); tmpB.crossVectors(dirW, tmpA); if (tmpB.x > 0) tmpB.negate();
  return out.copy(sh).addScaledVector(dirW, a).addScaledVector(tmpA, Math.cos(sw) * h).addScaledVector(tmpB, Math.sin(sw) * h);
}
/** Most comfortable elbow swing for every grip angle: least wrist deviation, elbow preferably low. */
const SW_N = 45, SW_R = 2.2, swivel = new Float32Array(SW_N);
{
  const sh = v(MOWER.shoulders[0]), w = new THREE.Vector3(), e = new THREE.Vector3(), z = new THREE.Vector3(), y = new THREE.Vector3(), raw = new Float32Array(SW_N);
  for (let i = 0; i < SW_N; i++) {
    handMatrix(REST + (i / (SW_N - 1) - 0.5) * 2 * SW_R, mA); w.setFromMatrixPosition(mA); mA.extractBasis(vx, y, z); let best = 1e9;
    for (let s = -5; s <= 70; s += 1) { solveElbow(sh, w, s * DEG, e); const f = tmpA.subVectors(w, e).normalize(), dev = Math.asin(clamp(f.dot(z), -1, 1)) / DEG, ext = Math.asin(clamp(f.dot(y), -1, 1)) / DEG, cost = ((dev - 8) / 17) ** 2 + ((ext - 15) / 32) ** 2 + ((s - 14) / 26) ** 2; if (cost < best) { best = cost; raw[i] = s * DEG; } }
  }
  for (let i = 0; i < SW_N; i++) { let a = 0, n = 0; for (let k = -4; k <= 4; k++) { const j = clamp(i + k, 0, SW_N - 1), g = Math.exp(-k * k / 6); a += raw[j]! * g; n += g; } swivel[i] = a / n; }
}
const swivelAt = (off: number) => { const u = clamp((off / SW_R) * 0.5 + 0.5, 0, 1) * (SW_N - 1), i = Math.min(SW_N - 2, u | 0); return lerp(swivel[i]!, swivel[i + 1]!, u - i); };

const REGRIP = 0.44, COMFORT = 0.92;
export class Arm {
  readonly side: 0 | 1; readonly sgn: number;
  readonly bones: THREE.Matrix4[] = BONES.map(() => new THREE.Matrix4());
  /** grip angle relative to the wheel, and the target while re-gripping */
  g = REST; g1 = REST; from = REST; p = -1; idle = 0;
  /** how far the hand is out of comfortable reach, metres */ over = 0;
  tap = -1; tapFinger = 0; tapNext: number;
  private sw = new Spring(swivelAt(0)); private lx = new Spring(); private lz = new Spring(); private ly = new Spring(); private tight = new Spring(); private wristLag = new Spring();
  private sh = new THREE.Vector3(); private el = new THREE.Vector3(); private wr = new THREE.Vector3();
  private extra = new Float32Array(joints.length);
  constructor(side: 0 | 1) { this.side = side; this.sgn = side ? -1 : 1; this.tapNext = 5 + side * 7.3; }
  get moving() { return this.p >= 0; }
  offset(turn: number) { return (this.p >= 0 ? this.g1 : this.g) + this.sgn * turn - REST; }
  regrip(theta: number, turn: number) { this.from = this.g; this.g1 = theta - this.sgn * turn; this.p = 0; }
  /** Put both the grip and the springs at rest immediately. */
  snap(turn: number) { this.p = -1; this.g = Math.abs(turn) < COMFORT ? REST : REST - this.sgn * turn + clamp(this.sgn * turn, -0.35, 0.35); this.sw.x = swivelAt(this.offset(turn)); this.sw.v = 0; }

  solve(state: MowerState, dt: number, time: number, spine: THREE.Matrix4, pose: BodyPose | null = null) {
    const ht: HandTarget | null = pose && pose.weight > 0 ? pose.hands[this.side] : null, fr = ht ? ht.free : 0;
    const turn = this.sgn * state.wheelTurn; let th = this.g + turn, open = 0, lift = 0, reach = 0;
    if (this.p >= 0) {
      this.p += dt / REGRIP; const p = Math.min(1, this.p), e = smooth(p, 0.16, 0.86), e2 = e * e * (3 - 2 * e);
      th = lerp(this.from, this.g1, lerp(e, e2, 0.4)) + turn; open = smooth(p, 0, 0.24) * (1 - smooth(p, 0.7, 1)); lift = smooth(p, 0.08, 0.36) * (1 - smooth(p, 0.62, 0.94)); reach = Math.sin(Math.PI * p);
      if (this.p >= 1) { this.g = this.g1; this.p = -1; th = this.g + turn; open = lift = reach = 0; }
    }
    const off = th - REST;
    // ---- hand ----
    const hand = this.bones[B.hand]!; handMatrix(th, hand);
    if (lift > 0) { // up and off the rim, wrist leading, fingers trailing
      hand.extractBasis(vx, vy, vz); const px = hand.elements[12]! + (vy.x * 0.05 - vx.x * 0.016) * lift, py = hand.elements[13]! + (vy.y * 0.05 - vx.y * 0.016) * lift + 0.012 * lift, pz = hand.elements[14]! + (vy.z * 0.05 - vx.z * 0.016) * lift + 0.012 * lift;
      mA.makeRotationAxis(vz, -0.16 * lift); hand.setPosition(0, 0, 0); hand.premultiply(mA); hand.setPosition(px, py, pz);
    }
    if (ht) { // the wheel stays with the mower while the shoulders leave it; then the hand travels to its own target
      if (this.side) hand.premultiply(mB.multiplyMatrices(mirrorC, pose!.chassis).multiply(mirrorC)); else hand.premultiply(pose!.chassis);
      if (fr > 0) { hand.decompose(tmpA, q0, tmpB); hand.compose(tmpA.lerp(ht.pos, fr), q0.slerp(ht.quat, fr), one); open = Math.max(open * (1 - fr), Math.min(1, fr * 3) * ht.open + (fr < 1 ? Math.sin(Math.PI * fr) * 0.5 : 0)); }
    }
    this.wr.setFromMatrixPosition(hand);
    // ---- shoulder: rides the torso (breathing, inertia, lean), plus protraction with the wheel ----
    const b = MOWER.shoulders[0], sg = this.sgn, sx = this.lx.to(clamp(off, -1.4, 1.6) * 0.008, 9, dt), sz = this.lz.to(-clamp(off, -1.2, 1.6) * 0.014, 8, dt), sy = this.ly.to(Math.abs(off) * -0.003 + reach * 0.005, 8, dt);
    this.sh.set(b[0] * sg, b[1], b[2]).applyMatrix4(spine); this.sh.x *= sg; this.sh.x += sx; this.sh.y += sy; this.sh.z += sz;
    dirW.subVectors(this.wr, this.sh); const over = dirW.length() - (UPPER + FORE) * 0.965; if (over > 0) { const give = ht ? Math.min(over, 0.05 + 0.08 * ht.hold * fr) : over; this.over = over; this.sh.addScaledVector(dirW.normalize(), give); if (over > give) { this.wr.addScaledVector(dirW, give - over); hand.setPosition(this.wr); } }
    const sw = this.sw.to(swivelAt(off) + reach * 0.16, 13, dt) + Math.sin(time * 0.83 + this.side * 2) * 0.006 + this.wristLag.to(state.shake[1] * 6, 26, dt);
    solveElbow(this.sh, this.wr, sw, this.el);
    if (fr > 0) { // blend the elbow from its place at the wheel to where the target wants it, at constant bone lengths
      const L = Math.min(tmpB.subVectors(this.wr, this.sh).length(), (UPPER + FORE) * 0.999), a = (UPPER * UPPER - FORE * FORE + L * L) / (2 * L), h = Math.sqrt(Math.max(0, UPPER * UPPER - a * a)); tmpB.normalize();
      vy.subVectors(this.el, this.sh); vy.addScaledVector(tmpB, -vy.dot(tmpB)).normalize(); vz.copy(ht!.pole).addScaledVector(tmpB, -ht!.pole.dot(tmpB)).normalize(); vy.lerp(vz, fr).normalize(); this.el.copy(this.sh).addScaledVector(tmpB, a).addScaledVector(vy, h);
    }
    if (pose) pose.upper[this.side].subVectors(this.el, this.sh);
    // ---- forearm with distributed twist ----
    vx.subVectors(this.wr, this.el).normalize(); tmpB.subVectors(this.sh, this.el).normalize(); hingeV.crossVectors(tmpB, vx).normalize(); if (fr <= 0 && hingeV.x > 0) hingeV.negate(); // outside of the left arm; for a free arm the elbow alone decides
    frameOf(vx, hingeV, mA, scratch).multiply(foreInv); q0.setFromRotationMatrix(mA);
    q1.setFromRotationMatrix(mB.copy(hand).setPosition(0, 0, 0)); q2.copy(q0).invert().multiply(q1); if (q2.w < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w);
    const twist = 2 * Math.atan2(q2.x * bFore.x + q2.y * bFore.y + q2.z * bFore.z, q2.w);
    this.fore(B.foreA, twist * 0.1); this.fore(B.foreB, twist * 0.55); this.fore(B.foreC, twist * 0.96);
    // ---- upper arm and the half-angle elbow bone ----
    tmpB.subVectors(this.el, this.sh).normalize(); frameOf(tmpB, hingeV, mC, scratch).multiply(upInv);
    this.place(this.bones[B.upper]!, q1.setFromRotationMatrix(mC)); q2.copy(q0).slerp(q1, 0.5); this.place(this.bones[B.elbow]!, q2);
    // ---- fingers ----
    const tight = this.tight.to(clamp(Math.hypot(state.accel[0], state.accel[1]) * 0.16 + state.onGravel * 0.25 + Math.abs(state.shake[1]) * 40, 0, 1), 7, dt), ex = this.extra; ex.fill(0);
    if (this.tap >= 0) {
      this.tap += dt / 0.95; const w = Math.max(0, Math.sin(this.tap * Math.PI * 3)) * smooth(this.tap, 0, 0.1) * (1 - smooth(this.tap, 0.92, 1)) * (1 - open), j = this.tapFinger === 0 ? 0 : 3;
      for (let k = 0; k < 3; k++) ex[j + k] = joints[j + k]!.open * (j === 0 ? 0.8 : 0.34) * w; if (this.tap >= 1) this.tap = -1;
    } else if (time > this.tapNext) { this.tapNext = time + 9 + ((Math.sin(time * 91.7 + this.side) * 0.5 + 0.5) * 14); if (this.p < 0 && Math.abs(state.accel[0]) < 1.5) { this.tap = 0; this.tapFinger = Math.sin(time * 57.1) > 0.35 ? 1 : 0; } }
    const sway = Math.sin(time * 0.9 + this.side * 1.7) * 0.004;
    for (let i = 0; i < joints.length; i++) {
      const j = joints[i]!, m = this.bones[j.bone]!, stagger = i < 3 ? open : clamp(open * 1.25 - ((((i - 3) / 3) | 0) * 0.08), 0, ht ? 1.6 : 1);
      mA.makeRotationAxis(j.axis, j.open * stagger + j.tight * tight * (1 - open) + ex[i]! + (i > 2 ? sway * open : 0));
      if (i === 0 && fr > 0) mA.premultiply(mB.makeRotationAxis(thumbRest.axis, thumbRest.angle * 0.62 * fr * (1 - clamp(open - 1, 0, 1))));
      if (ht && ht.hold > 0) { q1.setFromRotationMatrix(mA); q2.fromArray(ht.grip, i * 4); mA.makeRotationFromQuaternion(q1.slerp(q2, ht.hold * fr)); }
      tmpA.copy(j.o).applyMatrix4(mA); mA.setPosition(j.o.x - tmpA.x, j.o.y - tmpA.y, j.o.z - tmpA.z);
      m.multiplyMatrices(this.bones[j.parent]!, mA);
    }
  }
  private fore(i: number, tw: number) { q1.setFromAxisAngle(bFore, tw); q2.copy(q0).multiply(q1); this.bones[i]!.compose(this.wr, q2, one); }
  /** Rotation about the elbow. */
  private place(m: THREE.Matrix4, q: THREE.Quaternion) { tmpA.copy(bElbow).applyQuaternion(q); vz.subVectors(this.el, tmpA); m.compose(vz, q, one); }
  write(bones: THREE.Bone[]) { for (let i = 0; i < bones.length; i++) { const m = bones[i]!.matrix; if (this.side) m.multiplyMatrices(mirrorC, this.bones[i]!).multiply(mirrorH); else m.copy(this.bones[i]!); bones[i]!.matrixWorldNeedsUpdate = true; } }
}

/** Hand-over logic: a hand that leaves its comfortable arc re-grips while the other one holds. */
export class ArmsRig {
  readonly arms = [new Arm(0), new Arm(1)] as const; private lean = new Lean(); private vel = new Spring(); private last = 0; private still = 0; private first = true; private spine = new THREE.Matrix4();
  /** Limits a new grip so that the two thumbs never overlap on the rim. */
  private clear(i: number, theta: number, turn: number) { const o = this.arms[1 - i]!; return Math.min(theta, -(o.g + o.sgn * turn) - 0.98); }
  update(state: MowerState, dt: number, time: number, pose: BodyPose | null = null) {
    const turn = state.wheelTurn, d = Math.max(1e-4, dt);
    if (this.first) { this.first = false; this.last = turn; for (const a of this.arms) a.snap(turn); }
    const rate = (turn - this.last) / d; this.last = turn; const w = this.vel.to(clamp(rate, -9, 9), 22, d); this.still = Math.abs(w) < 0.12 ? this.still + d : 0;
    if (!this.arms[0].moving && !this.arms[1].moving) {
      let pick = -1, worst = 0;
      for (let i = 0; i < 2; i++) { const a = this.arms[i]!, o = a.offset(turn) + a.sgn * w * 0.1 * (Math.abs(turn) > 0.8 ? 1 : 0), lim = o < 0 ? COMFORT : COMFORT + 0.16, e = Math.abs(o) / lim; if (e > 1 && e > worst) { worst = e; pick = i; } }
      if (pick >= 0) { const a = this.arms[pick]!, lead = clamp(-a.sgn * w * 0.16, -0.38, 0.38); a.regrip(this.clear(pick, REST + lead, turn), turn); }
      else if (this.still > 0.7) for (let i = 0; i < 2; i++) { // hands drift back to ten and two once the wheel rests
        const a = this.arms[i]!, th = this.clear(i, REST, turn); if (Math.abs(a.offset(turn)) > (Math.abs(turn) < 0.12 ? 0.14 : COMFORT - 0.02) && Math.abs(a.offset(turn) - (th - REST)) > 0.1) { a.regrip(th, turn); this.still = 0.25; break; }
      }
    }
    this.lean.update(state, d, time); const spine = pose && pose.weight > 0 ? mixSpine(this.lean.spine, pose, this.spine) : this.lean.spine; this.arms[0].solve(state, d, time, spine, pose); this.arms[1].solve(state, d, time, spine, pose);
  }
}
