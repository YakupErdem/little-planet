/** Viewer entry: the rifle 1 m above the ground, or in the hands of the figure with `hold=x,y,z,pitch,yaw,roll;L=fore;R=hold` in the hash. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../core/asset.ts';
import { createArms, preloadArms } from '../player/arms/index.ts';
import { createBodyPose } from '../player/pose.ts';
import { createMowerState } from '../vehicle/spec.ts';
import { GRIPS } from './gripData.ts';
import { grips, place } from './hold.ts';
import { createRifle } from './index.ts';
import { RU } from './materials.ts';
export async function createRifleDemo(): Promise<Asset> {
  const r = await createRifle(), object = new THREE.Group(), pose = createBodyPose(), state = createMowerState(); r.object.position.y = 1; object.add(r.object); await preloadArms(); const arms = createArms(); object.add(arms.object); let hash = '', last = 0;
  return { object, update(f) {
    const h = location.hash, m = /wet=([\d.]+)/.exec(h); RU.wet.value = m ? Number(m[1]) : 0; RU.flow.value.set(0, -f.time * 6, 0); const q = /hold=([-\d.,]+)/.exec(h); arms.object.visible = !!q; if (!q) return;
    const [x, y, z, p, w, l] = q[1]!.split(',').map(Number) as [number, number, number, number, number, number], D = Math.PI / 180; r.object.position.set(x, 1.33 + y, 0.4 + z); r.object.rotation.set(p * D, w * D, l * D, 'YXZ'); r.object.updateMatrix(); hash = h; void hash;
    pose.weight = 1; const L = (/L=(\w+)/.exec(h)?.[1] ?? 'fore') as keyof typeof GRIPS, R = (/R=(\w+)/.exec(h)?.[1] ?? 'hold') as keyof typeof GRIPS; place(pose.hands[0], 0, r.object.matrix, grips[L]); place(pose.hands[1], 1, r.object.matrix, grips[R]); pose.hands[0].pole.set(-0.45, -1, 0.1); pose.hands[1].pole.set(-0.75, -1, 0.25);
    arms.holding(!/wheelhands/.test(location.hash)); arms.pose(state, Math.max(0.001, f.time - last), f.time, pose); last = f.time;
  } };
}
