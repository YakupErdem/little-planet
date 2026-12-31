/** The driver without his arms: seated body, clothes, boots, head and hat. Pose in anatomy.ts, shapes in field.ts, geometry baked by bake.ts. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import { MOWER, type MowerState } from '../../vehicle/spec.ts';
import { createClothMaterial } from '../arms/cloth.ts';
import { createHairMaterial } from '../arms/hair.ts';
import { breath, Lean, mixSpine, Spring } from '../arms/lean.ts';
import type { BodyPose } from '../pose.ts';
import { Legs, rigLegs } from './legs.ts';
import { createSkinMaterial } from '../arms/skin.ts';
import { BODY_BONES, PIVOT } from './anatomy.ts';
import { buildBeard } from './beard.ts';
import { bodyParts, legParts, preloadBody } from './data.ts';
import { buildHat } from './hat.ts';
import { createDenimMaterial, createLeatherMaterial, createStrawMaterial } from './materials.ts';
export { preloadBody };

export interface DriverAsset extends Asset {
  /** Call once per frame; `object` sits in the mower chassis like the arms. */
  pose(state: MowerState, dt: number, time: number, body?: BodyPose | null): void;
  /** First person hides head, neck, hair and hat; they keep casting their shadow. */
  setView(first: boolean): void;
  ready: Promise<void>;
}
/** Upper arm at the wheel, right side: the pose the shoulders of the shirt were modelled in. */
const AT_WHEEL = new THREE.Vector3(0.28, -0.78, -0.56).normalize(), S = new THREE.Vector3(...MOWER.shoulders[1]);
/** The shoulder cap of the shirt follows the upper arm. Uses the head slot, which cloth never needs. */
function shoulders(g: THREE.BufferGeometry) {
  const P = g.attributes.position!, W = g.attributes.skinWeight!, I = g.attributes.skinIndex!;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), k = THREE.MathUtils.smoothstep(Math.abs(x), 0.138, 0.192) * THREE.MathUtils.smoothstep(P.getY(i), 0.98, 1.03); if (k <= 0) continue; W.setXYZW(i, W.getX(i) * (1 - k), W.getY(i) * (1 - k), k, W.getW(i) * (1 - k)); I.setZ(i, x < 0 ? 4 : 5); }
}
export function createDriver(): DriverAsset {
  const object = new THREE.Group(); object.name = 'driver'; const headParts: THREE.SkinnedMesh[] = [];
  const bones = [...BODY_BONES, 'capL', 'capR'].map((n) => { const b = new THREE.Bone(); b.name = n; b.matrixAutoUpdate = false; object.add(b); return b; }), skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  const legs = new Legs(), sitting: THREE.Object3D[] = [], upright: THREE.Object3D[] = []; let first = false; for (const b of legs.bones) object.add(b);
  /** The braces alone, without the seated belt and boots: same vertices, their own index. */
  const harness = (g: THREE.BufferGeometry) => { const a = g.attributes.aA!, ix = g.index!, keep: number[] = []; for (let i = 0; i < ix.count; i += 3) if (Math.abs(a.getW(ix.getX(i)) - 0.75) < 0.1) keep.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)); const o = new THREE.BufferGeometry(); for (const [k, v] of Object.entries(g.attributes)) o.setAttribute(k, v); o.setIndex(keep); return o; };
  const build = () => {
    const p = bodyParts!, add = (g: THREE.BufferGeometry, m: THREE.Material, head = false, cast = true) => { const s = new THREE.SkinnedMesh(g, m); s.bind(skeleton, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = cast; s.receiveShadow = true; object.add(s); if (head) headParts.push(s); return s; };
    const denim = createDenimMaterial(), leather = createLeatherMaterial(), l = legParts!; const cloth = createClothMaterial(); sitting.push(add(p.shirt, cloth)); shoulders(l.shirt); { const s = add(l.shirt, cloth); s.visible = false; upright.push(s); } sitting.push(add(p.denim, denim), add(p.leather, leather));
    for (const [g, mt] of [[l.denim, denim], [l.leather, leather]] as const) { rigLegs(g); const s = new THREE.SkinnedMesh(g, mt); s.bind(legs.skeleton, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = s.receiveShadow = true; s.visible = false; object.add(s); upright.push(s); }
    { const h = add(harness(p.leather), leather); h.visible = false; upright.push(h); } add(p.head, createSkinMaterial(), true); add(buildHat(), createStrawMaterial(), true);
    add(buildBeard(p.head, 6200), createHairMaterial([0.15, 0.135, 0.12], [0.46, 0.44, 0.41], 2.2), true, false).renderOrder = 2; view();
  };
  // In first person the head writes neither colour nor depth; shadow passes use their own material, so the hat still shades the lap.
  const ghost = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, colorWrite: false, depthWrite: false }), own = new Map<THREE.SkinnedMesh, THREE.Material>();
  const view = () => { for (const h of headParts) { if (!own.has(h)) own.set(h, h.material as THREE.Material); if (h.castShadow) h.material = first ? ghost : own.get(h)!; else h.visible = !first; } };
  const ready = bodyParts ? Promise.resolve(build()) : preloadBody().then(build);
  const lean = new Lean(), yaw = new Spring(), nod = new Spring(), roll = new Spring(), e = new THREE.Euler(0, 0, 0, 'YXZ'), m = new THREE.Matrix4(), v = new THREE.Vector3(), ref = new THREE.Vector3(), cq = new THREE.Quaternion(), iq = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), clamp = THREE.MathUtils.clamp;
  return {
    object, ready, setView(f) { if (f !== first) { first = f; view(); } },
    pose(s, dt, time, body = null) {
      const st = !!body && body.weight > 0 && body.standing; for (const o of sitting) o.visible = !st; for (const o of upright) o.visible = st;
      const d = Math.max(1e-4, dt); lean.update(s, d, time); const [root, spine, head, chest] = bones as [THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone]; root.matrix.identity(); if (body && body.weight > 0) { mixSpine(lean.spine, body, spine.matrix); if (st) legs.solve(body.legs); } else spine.matrix.copy(lean.spine);
      // he looks where he is going, checks the cut now and then
      const glance = Math.max(0, Math.sin(time * 0.21 + 1.1) - 0.86) * 3.2, y = yaw.to(-clamp(s.wheelTurn / 1.9, -1, 1) * 0.42 - glance * 0.8 + Math.sin(time * 0.39) * 0.03, 4.5, d), n = nod.to(-0.05 - glance * 0.3 + clamp(s.accel[0] * 0.012, -0.05, 0.05) + Math.sin(time * 0.53) * 0.012, 5, d), r = roll.to(clamp(-s.roll * 0.4 + s.accel[1] * 0.008, -0.09, 0.09), 5, d);
      if (body && body.weight > 0) { const w = body.weight, h = body.head; e.set(n + (h.x - n) * w, y + (h.y - y) * w, r + (h.z - r) * w); } else e.set(n, y, r);
      m.makeRotationFromEuler(e); v.set(...PIVOT.head).applyMatrix4(m); m.setPosition(PIVOT.head[0] - v.x, PIVOT.head[1] - v.y - 0.015, PIVOT.head[2] - v.z - 0.007); head.matrix.multiplyMatrices(spine.matrix, m);
      const b = body && body.weight > 0 ? breath(body.breath) * body.breathDepth : breath(time); m.makeTranslation(0, 0.0016 * b, -0.0032 * b); chest.matrix.multiplyMatrices(spine.matrix, m); 
      for (const i of [0, 1] as const) {
        const cap = bones[4 + i]!; cap.matrix.copy(spine.matrix); if (!body || body.weight <= 0) continue; const sg = i ? 1 : -1;
        v.copy(body.upper[i]); if (i) v.x = -v.x; v.applyQuaternion(cq.setFromRotationMatrix(spine.matrix).invert()); ref.set(AT_WHEEL.x * sg, AT_WHEEL.y, AT_WHEEL.z); cq.setFromUnitVectors(ref, v.normalize()); cq.slerp(iq, 1 - 0.85 * body.weight);
        ref.set(S.x * sg, S.y, S.z); v.copy(ref).applyQuaternion(cq); m.compose(ref.sub(v), cq, sc); cap.matrix.multiply(m);
      }
      for (const q of bones) q.matrixWorldNeedsUpdate = true;
    },
  };
}
