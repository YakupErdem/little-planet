/** The driver's arms. See hand.ts for the pose, rig.ts for the motion, bake.ts for the skin geometry. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import type { MowerState } from '../../vehicle/spec.ts';
import type { BodyPose } from '../pose.ts';
import { armData, heldData, preloadArms } from './data.ts';
import { createClothMaterial } from './cloth.ts';
import { buildHair, createHairMaterial } from './hair.ts';
import { B, BONES, nailsOf, posed } from './hand.ts';
import { W } from '../../core/uniforms.ts';
import { GRIPS } from '../../rifle/gripData.ts';
import { withNails } from './nails.ts';
import { ArmsRig } from './rig.ts';
import { ARM, Swing } from './live.ts';
import { createSkinMaterial } from './skin.ts';
import { throughSight } from '../../rifle/materials.ts';
import { buildSleeve } from './sleeve.ts';
import { buildWatch, createWatchMaterials } from './watch.ts';
export { preloadArms };

export interface ArmsAsset extends Asset {
  /** Call once per frame. `object` must be parented to the mower chassis (same axes and origin as spec.ts). */
  pose(state: MowerState, dt: number, time: number, body?: BodyPose | null): void;
  /** true: the hands that were modelled round the rifle; false: those on the wheel */ holding(on: boolean): void;
  /** Resolves when the meshes are attached (immediately if preloadArms() was awaited before). */
  ready: Promise<void>;
}

export function createArms(): ArmsAsset {
  const object = new THREE.Group(); object.name = 'arms';
  const swing = new Swing(), rig = new ArmsRig(), bones = [0, 1].map(() => BONES.map((n) => { const b = new THREE.Bone(); b.name = n; b.matrixAutoUpdate = false; object.add(b); return b; }));
  const skeletons = bones.map((b) => new THREE.Skeleton(b, b.map(() => new THREE.Matrix4())));
  const watch: THREE.Mesh[] = [], bare: [THREE.Object3D[], THREE.Object3D[]] = [[], []]; let holds = false; const show = () => { const h = holds && bare[1].length > 0; for (const o of bare[0]) o.visible = !h; for (const o of bare[1]) o.visible = h; }; let tick: (t: number) => void = () => {};
  // gravity as the skin of each hand sees it, and how far loose drops have run
  const water = [0, 1].map(() => ({ down: new THREE.Vector3(0, -1, 0), flow: new THREE.Vector3() })), im = new THREE.Matrix4(), dn = new THREE.Vector3(), was = [new THREE.Vector3(), new THREE.Vector3()]; let wet = 0;
  const rainOn = (dt: number) => { if (dt <= 0) return; const r = W.rain.value as number; wet = Math.min(1, Math.max(0, wet + dt * (r > 0.02 ? 0.05 + 0.1 * r : -0.02))); ARM.wet.value = wet; for (const i of [0, 1] as const) { im.multiplyMatrices(object.matrixWorld, rig.arms[i].bones[B.hand]!); dn.setFromMatrixPosition(im).normalize().negate(); const w = water[i]!; w.down.copy(dn).transformDirection(im.invert()); const jolt = Math.min(6, was[i]!.distanceTo(w.down) / dt); was[i]!.copy(w.down); w.flow.addScaledVector(w.down, dt * (1.6 + 5 * jolt) * wet); } };
  const build = () => {
    const skin = createSkinMaterial(true), hair = createHairMaterial(), cloth = createClothMaterial(true), wm = createWatchMaterials(armData![0]!.profile), wg = buildWatch(armData![0]!.profile); for (const m of [skin, cloth, hair]) (m as THREE.Material & { maskNode: unknown }).maskNode = throughSight().not(); // the sight looks past the hand that holds the fore-end
    for (const side of [0, 1] as const) {
      const d = armData![side]!;
      const add = (g: THREE.BufferGeometry, m: THREE.Material, cast = true, sk = skeletons[side]!) => { const s = new THREE.SkinnedMesh(g, m); s.bind(sk, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = cast; s.receiveShadow = true; s.userData.wet = water[side]; object.add(s); return s; };
      const h0 = add(buildHair(d.geometry, side, 1400), hair, false); h0.renderOrder = 2; bare[0].push(add(withNails(d.geometry, side), skin), h0); add(buildSleeve(d.profile, side), cloth);
      // the second pair: same bones, but every vertex first goes back from the grip it was modelled in to the grip the bones know
      { const all = heldData!;
        const p = posed(side ? GRIPS.hold.f : GRIPS.fore.f), z = new THREE.Matrix4().makeScale(1, 1, side ? -1 : 1), back = BONES.map((_, i) => { const k = i - B.thumb; if (k < 0) return new THREE.Matrix4(); const m = p.moved[k]!, M = new THREE.Matrix4().set(m[0]!, m[1]!, m[2]!, m[3]! * 1e-3, m[4]!, m[5]!, m[6]!, m[7]! * 1e-3, m[8]!, m[9]!, m[10]!, m[11]! * 1e-3, 0, 0, 0, 1).invert(); return M.premultiply(z).multiply(z); });
        const sk = new THREE.Skeleton(bones[side]!, back), g = all[side]!.geometry, h = add(buildHair(g, side, 1700), hair, false, sk); h.renderOrder = 2; bare[1].push(add(withNails(g, side, nailsOf(p.thumb, p.fingers)), skin, true, sk), h);
      }
    }
    // the watch is rigid: it rides the distal forearm bone
    for (const [g, m, cast] of [[wg.solid, wm.solid, true], [wg.strap, wm.strap, true], [wg.crystal, wm.glass, false]] as const) { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; o.renderOrder = cast ? 0 : 3; o.matrixAutoUpdate = false; watch.push(o); object.add(o); }
    tick = wm.set; show();
  };
  const ready = armData ? Promise.resolve(build()) : preloadArms().then(build);
  return { object, ready, holding(on) { if (on !== holds) { holds = on; show(); } }, pose(state, dt, time, body = null) { rig.update(state, dt, time, body); rig.arms[0].write(bones[0]!); rig.arms[1].write(bones[1]!); rainOn(dt); swing.update(0, rig.arms[0].bones[B.foreA]!, dt); swing.update(1, rig.arms[1].bones[B.foreA]!, dt); const w = rig.arms[0].bones[B.foreC]!; for (let i = 0; i < watch.length; i++) { watch[i]!.matrix.copy(w); watch[i]!.matrixWorldNeedsUpdate = true; } tick(time); } };
}
