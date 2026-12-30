/** Skeleton of the standing legs: two-bone IK per leg, half-angle bones at hip and knee so that denim folds instead of collapsing. */
import * as THREE from 'three/webgpu';
import { ANKLE_S, HIP_S, KNEE_S } from './standAnatomy.ts';

const MM = 0.001, V = () => new THREE.Vector3(), at = (p: readonly number[], s: number) => new THREE.Vector3(p[0]! * MM * s, p[1]! * MM, p[2]! * MM);
/** pelvis, then for each side: half hip, thigh, half knee, shin, foot */
export const LEG_BONES = ['pelvis', 'hipL', 'thighL', 'kneeL', 'shinL', 'footL', 'hipR', 'thighR', 'kneeR', 'shinR', 'footR'] as const;
export const THIGH = at(HIP_S, 1).distanceTo(at(KNEE_S, 1)), SHIN = at(KNEE_S, 1).distanceTo(at(ANKLE_S, 1)), REACH = THIGH + SHIN;

/** Bake weights are (pelvis, thigh, shin, foot); the overlap of neighbours moves to the half-angle bone between them. */
export function rigLegs(g: THREE.BufferGeometry) {
  const P = g.attributes.position!, W = g.attributes.skinWeight!, n = P.count, ix = new Uint8Array(n * 4), w = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const b = P.getX(i) < 0 ? 1 : 6, a = [W.getX(i), W.getY(i), W.getZ(i), W.getW(i)], h = 2 * Math.min(a[0]!, a[1]!), k = 2 * Math.min(a[1]!, a[2]!) * (h > 0.02 ? 0 : 1);
    const all: [number, number][] = [[0, a[0]! - h / 2], [b, h], [b + 1, a[1]! - h / 2 - k / 2], [b + 2, k], [b + 3, a[2]! - k / 2], [b + 4, a[3]!]]; all.sort((x, y) => y[1] - x[1]);
    let s = 0; for (let q = 0; q < 4; q++) s += Math.max(0, all[q]![1]); let left = 255; for (let q = 3; q >= 0; q--) { const v = q ? Math.round((Math.max(0, all[q]![1]) / s) * 255) : left; ix[i * 4 + q] = all[q]![0]; w[i * 4 + q] = v; left -= v; }
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(ix, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4, true));
}

export interface LegTarget { /** ankle joint */ ankle: THREE.Vector3; foot: THREE.Quaternion; /** direction the knee points to */ pole: THREE.Vector3 }
export const legTarget = (side: number): LegTarget => ({ ankle: at(ANKLE_S, side), foot: new THREE.Quaternion(), pole: new THREE.Vector3(0, 0, -1) });

const frame = (x: THREE.Vector3, pole: THREE.Vector3, out: THREE.Matrix4) => { zz.crossVectors(x, pole).normalize(); yy.crossVectors(zz, x); return out.makeBasis(x, yy, zz); }, yy = V(), zz = V();
const d = V(), p = V(), knee = V(), ank = V(), t = V(), m0 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), I = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
class Leg {
  private hip: THREE.Vector3; private kn: THREE.Vector3; private an: THREE.Vector3; private thighInv = new THREE.Matrix4(); private shinInv = new THREE.Matrix4();
  constructor(side: number) {
    this.hip = at(HIP_S, side); this.kn = at(KNEE_S, side); this.an = at(ANKLE_S, side); const fwd = new THREE.Vector3(0, 0, -1);
    frame(d.subVectors(this.kn, this.hip).normalize(), fwd, this.thighInv).transpose(); frame(d.subVectors(this.an, this.kn).normalize(), fwd, this.shinInv).transpose();
  }
  solve(o: LegTarget, bones: THREE.Bone[], b: number) {
    d.subVectors(o.ankle, this.hip); const L = THREE.MathUtils.clamp(d.length(), 0.2, REACH * 0.9985), a = (THIGH * THIGH - SHIN * SHIN + L * L) / (2 * L), h = Math.sqrt(Math.max(0, THIGH * THIGH - a * a)); d.normalize(); ank.copy(this.hip).addScaledVector(d, L);
    p.copy(o.pole).addScaledVector(d, -o.pole.dot(d)); if (p.lengthSq() < 1e-6) p.set(0, 1, 0); p.normalize(); knee.copy(this.hip).addScaledVector(d, a).addScaledVector(p, h);
    q0.setFromRotationMatrix(frame(t.subVectors(knee, this.hip).normalize(), p, m0).multiply(this.thighInv)); q1.setFromRotationMatrix(frame(t.subVectors(ank, knee).normalize(), p, m0).multiply(this.shinInv));
    this.put(bones[b + 1]!, q0, this.hip, this.hip); this.put(bones[b]!, half.copy(I).slerp(q0, 0.5), this.hip, this.hip);
    this.put(bones[b + 3]!, q1, this.kn, knee); this.put(bones[b + 2]!, half.copy(q0).slerp(q1, 0.5), this.kn, knee); this.put(bones[b + 4]!, o.foot, this.an, ank);
  }
  private put(bone: THREE.Bone, q: THREE.Quaternion, bind: THREE.Vector3, to: THREE.Vector3) { t.copy(bind).applyQuaternion(q); bone.matrix.compose(t.subVectors(to, t), q, one); bone.matrixWorldNeedsUpdate = true; }
}
const half = new THREE.Quaternion();
export class Legs {
  readonly bones: THREE.Bone[]; readonly skeleton: THREE.Skeleton; private legs = [new Leg(-1), new Leg(1)] as const;
  constructor() { this.bones = LEG_BONES.map((n) => { const b = new THREE.Bone(); b.name = n; b.matrixAutoUpdate = false; return b; }); this.skeleton = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4())); }
  solve(targets: readonly [LegTarget, LegTarget]) { this.bones[0]!.matrix.identity(); this.legs[0].solve(targets[0], this.bones, 1); this.legs[1].solve(targets[1], this.bones, 6); }
}
