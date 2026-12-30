/** Viewer entries: `driver` (body + arms on the real mower); #turn=, #first, #solo, #noarms, #hide=n in the URL freeze the wheel, switch to first person, drop the mower, the arms or one mesh. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import { createMowerState } from '../../vehicle/spec.ts';
import { createArms, preloadArms } from '../arms/index.ts';
import { createDriver, preloadBody } from './index.ts';
export async function createDriverDemo(): Promise<Asset> {
  await Promise.all([preloadArms(), preloadBody()]); const t0 = performance.now(), arms = createArms(), t1 = performance.now(), driver = createDriver(), t2 = performance.now(), s = createMowerState(), hash = location.hash, m = /turn=(-?[\d.]+)/.exec(hash), object = new THREE.Group();
  const count = (o: THREE.Object3D) => { let tris = 0, draws = 0; const mats = new Set(); o.traverse((q) => { const g = (q as THREE.Mesh).geometry; if (g) { draws++; tris += (g.index?.count ?? g.attributes.position!.count) / 3; mats.add((q as THREE.Mesh).material); } }); return { tris, draws, materials: mats.size }; };
  console.warn('STATS', JSON.stringify({ arms: count(arms.object), body: count(driver.object), armsMs: Math.round(t1 - t0), bodyMs: Math.round(t2 - t1) }));
  let apply: (dt: number) => void = () => {}; if (!hash.includes('solo')) { const { createMower } = await import('../../vehicle/model/index.ts'), mw = createMower(); object.add(mw.object); mw.anchors.chassis!.add(arms.object, driver.object); apply = (dt) => mw.apply(s, dt); } else object.add(arms.object, driver.object);
  const hide = /hide=(\d)/.exec(hash); if (hide) driver.object.children.filter((c) => (c as THREE.Mesh).isMesh)[Number(hide[1])]!.visible = false; if (hash.includes('noarms')) arms.object.visible = false;
  driver.setView(hash.includes('first')); s.wheelTurn = m ? Number(m[1]) : 0;
  return { object, update(f) { if (!m) s.wheelTurn = Math.sin(f.time * 0.42) * 1.9; s.steer = s.wheelTurn * 0.326; apply(f.dt); arms.pose(s, f.dt, f.time); driver.pose(s, f.dt, f.time); } };
}
