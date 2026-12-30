/** The driver without his arms: seated body, clothes, boots, head and hat. Pose in anatomy.ts, shapes in field.ts, geometry baked by bake.ts. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import type { MowerState } from '../../vehicle/spec.ts';
import { createClothMaterial } from '../arms/cloth.ts';
import { createHairMaterial } from '../arms/hair.ts';
import { breath, Lean, Spring } from '../arms/lean.ts';
import { createSkinMaterial } from '../arms/skin.ts';
import { BODY_BONES, PIVOT } from './anatomy.ts';
import { buildBeard } from './beard.ts';
import { bodyParts, preloadBody } from './data.ts';
import { buildHat } from './hat.ts';
import { createDenimMaterial, createLeatherMaterial, createStrawMaterial } from './materials.ts';
export { preloadBody };

export interface DriverAsset extends Asset {
  /** Call once per frame; `object` sits in the mower chassis like the arms. */
  pose(state: MowerState, dt: number, time: number): void;
  /** First person hides head, neck, hair and hat; they keep casting their shadow. */
  setView(first: boolean): void;
  ready: Promise<void>;
}
export function createDriver(): DriverAsset {
  const object = new THREE.Group(); object.name = 'driver'; const headParts: THREE.SkinnedMesh[] = [];
  const bones = BODY_BONES.map((n) => { const b = new THREE.Bone(); b.name = n; b.matrixAutoUpdate = false; object.add(b); return b; }), skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  let first = false;
  const build = () => {
    const p = bodyParts!, add = (g: THREE.BufferGeometry, m: THREE.Material, head = false, cast = true) => { const s = new THREE.SkinnedMesh(g, m); s.bind(skeleton, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = cast; s.receiveShadow = true; object.add(s); if (head) headParts.push(s); return s; };
    add(p.shirt, createClothMaterial()); add(p.denim, createDenimMaterial()); add(p.leather, createLeatherMaterial()); add(p.head, createSkinMaterial(), true); add(buildHat(), createStrawMaterial(), true);
    add(buildBeard(p.head, 2900), createHairMaterial([0.15, 0.135, 0.12], [0.46, 0.44, 0.41], 2.2), true, false).renderOrder = 2; view();
  };
  // In first person the head writes neither colour nor depth; shadow passes use their own material, so the hat still shades the lap.
  const ghost = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, colorWrite: false, depthWrite: false }), own = new Map<THREE.SkinnedMesh, THREE.Material>();
  const view = () => { for (const h of headParts) { if (!own.has(h)) own.set(h, h.material as THREE.Material); if (h.castShadow) h.material = first ? ghost : own.get(h)!; else h.visible = !first; } };
  const ready = bodyParts ? Promise.resolve(build()) : preloadBody().then(build);
  const lean = new Lean(), yaw = new Spring(), nod = new Spring(), roll = new Spring(), e = new THREE.Euler(0, 0, 0, 'YXZ'), m = new THREE.Matrix4(), v = new THREE.Vector3(), clamp = THREE.MathUtils.clamp;
  return {
    object, ready, setView(f) { if (f !== first) { first = f; view(); } },
    pose(s, dt, time) {
      const d = Math.max(1e-4, dt); lean.update(s, d, time); const [root, spine, head, chest] = bones as [THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone]; root.matrix.identity(); spine.matrix.copy(lean.spine);
      // he looks where he is going, checks the cut now and then
      const glance = Math.max(0, Math.sin(time * 0.21 + 1.1) - 0.86) * 3.2, y = yaw.to(-clamp(s.wheelTurn / 1.9, -1, 1) * 0.42 - glance * 0.8 + Math.sin(time * 0.39) * 0.03, 4.5, d), n = nod.to(-0.05 - glance * 0.3 + clamp(s.accel[0] * 0.012, -0.05, 0.05) + Math.sin(time * 0.53) * 0.012, 5, d), r = roll.to(clamp(-s.roll * 0.4 + s.accel[1] * 0.008, -0.09, 0.09), 5, d);
      m.makeRotationFromEuler(e.set(n, y, r)); v.set(...PIVOT.head).applyMatrix4(m); m.setPosition(PIVOT.head[0] - v.x, PIVOT.head[1] - v.y - 0.015, PIVOT.head[2] - v.z - 0.007); head.matrix.multiplyMatrices(lean.spine, m);
      const b = breath(time); m.makeTranslation(0, 0.0016 * b, -0.0032 * b); chest.matrix.multiplyMatrices(lean.spine, m); for (const q of bones) q.matrixWorldNeedsUpdate = true;
    },
  };
}
