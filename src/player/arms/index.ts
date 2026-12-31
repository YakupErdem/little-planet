/** The driver's arms. See hand.ts for the pose, rig.ts for the motion, bake.ts for the skin geometry. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import type { MowerState } from '../../vehicle/spec.ts';
import type { BodyPose } from '../pose.ts';
import { armData, preloadArms } from './data.ts';
import { createClothMaterial } from './cloth.ts';
import { buildHair, createHairMaterial } from './hair.ts';
import { B, BONES } from './hand.ts';
import { withNails } from './nails.ts';
import { ArmsRig } from './rig.ts';
import { Swing } from './live.ts';
import { createSkinMaterial } from './skin.ts';
import { throughSight } from '../../rifle/materials.ts';
import { buildSleeve } from './sleeve.ts';
import { buildWatch, createWatchMaterials } from './watch.ts';
export { preloadArms };

export interface ArmsAsset extends Asset {
  /** Call once per frame. `object` must be parented to the mower chassis (same axes and origin as spec.ts). */
  pose(state: MowerState, dt: number, time: number, body?: BodyPose | null): void;
  /** Resolves when the meshes are attached (immediately if preloadArms() was awaited before). */
  ready: Promise<void>;
}

export function createArms(): ArmsAsset {
  const object = new THREE.Group(); object.name = 'arms';
  const swing = new Swing(), rig = new ArmsRig(), bones = [0, 1].map(() => BONES.map((n) => { const b = new THREE.Bone(); b.name = n; b.matrixAutoUpdate = false; object.add(b); return b; }));
  const skeletons = bones.map((b) => new THREE.Skeleton(b, b.map(() => new THREE.Matrix4())));
  const watch: THREE.Mesh[] = []; let tick: (t: number) => void = () => {};
  const build = () => {
    const skin = createSkinMaterial(true), hair = createHairMaterial(), cloth = createClothMaterial(true), wm = createWatchMaterials(armData![0]!.profile), wg = buildWatch(armData![0]!.profile); for (const m of [skin, cloth, hair]) (m as THREE.Material & { maskNode: unknown }).maskNode = throughSight().not(); // the sight looks past the hand that holds the fore-end
    for (const side of [0, 1] as const) {
      const d = armData![side]!;
      const add = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => { const s = new THREE.SkinnedMesh(g, m); s.bind(skeletons[side]!, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = cast; s.receiveShadow = true; object.add(s); return s; };
      add(withNails(d.geometry, side), skin); add(buildSleeve(d.profile, side), cloth);
      add(buildHair(d.geometry, side, 1400), hair, false).renderOrder = 2;
    }
    // the watch is rigid: it rides the distal forearm bone
    for (const [g, m, cast] of [[wg.solid, wm.solid, true], [wg.strap, wm.strap, true], [wg.crystal, wm.glass, false]] as const) { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; o.renderOrder = cast ? 0 : 3; o.matrixAutoUpdate = false; watch.push(o); object.add(o); }
    tick = wm.set;
  };
  const ready = armData ? Promise.resolve(build()) : preloadArms().then(build);
  return { object, ready, pose(state, dt, time, body = null) { rig.update(state, dt, time, body); rig.arms[0].write(bones[0]!); rig.arms[1].write(bones[1]!); swing.update(0, rig.arms[0].bones[B.foreA]!, dt); swing.update(1, rig.arms[1].bones[B.foreA]!, dt); const w = rig.arms[0].bones[B.foreC]!; for (let i = 0; i < watch.length; i++) { watch[i]!.matrix.copy(w); watch[i]!.matrixWorldNeedsUpdate = true; } tick(time); } };
}
