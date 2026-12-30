/** A small wooden farm cottage, old and lived in. Front porch faces -Z, chimney on the left (-X) gable. */
import * as THREE from 'three/webgpu';
import { merge, type P3 } from '../../geo/builders.ts';
import type { Asset, ColliderDef } from '../../core/asset.ts';
import { Kit } from './parts.ts';
import { BACK, D, FRONT, LEFT, RIGHT, WIN, settle } from './dims.ts';
import { buildChimney, buildDoor, buildFoundation, buildShutter, buildWalls, buildWindow } from './shell.ts';
import { BARREL, buildBarrel, buildGutter, buildPorchRoof, buildRoof } from './roof.ts';
import { buildPorch } from './porch.ts';
import { buildDressing } from './dressing.ts';
import { createHouseMaterials } from './materials.ts';

/** Clapboards and shakes are finer than a shadow texel and stipple; the wall lining and roof boards cast for them. */
const NO_CAST = new Set<string>(['glass', 'glow', 'siding', 'shake']);

export function createFarmhouse(): Asset {
  const k = new Kit(), object = new THREE.Group(); object.name = 'farmhouse';
  buildWalls(k); buildFoundation(k);
  buildWindow(k, FRONT, WIN.frontL, { cols: 2, rows: 2, curtain: 'half', wall: [0.4, 0.38, 0.27], cloth: [0.47, 0.33, 0.22] });
  buildWindow(k, FRONT, WIN.frontR, { cols: 3, rows: 2, curtain: 'drape', wall: [0.42, 0.33, 0.22], cloth: [0.55, 0.5, 0.4], raise: 0.05 });
  buildWindow(k, RIGHT, WIN.right, { cols: 2, rows: 2, curtain: 'lace', wall: [0.4, 0.36, 0.27], cloth: [0.58, 0.55, 0.47] });
  buildWindow(k, RIGHT, WIN.attic, { cols: 2, rows: 2, curtain: 'none', single: true, wall: [0.3, 0.22, 0.14] });
  buildWindow(k, BACK, WIN.back, { cols: 2, rows: 2, curtain: 'half', cloth: [0.5, 0.48, 0.42] });
  buildWindow(k, LEFT, WIN.left, { cols: 2, rows: 2, curtain: 'drape', cloth: [0.42, 0.42, 0.36] });
  buildShutter(k, RIGHT, WIN.right.u - WIN.right.w / 2 - 0.09, -1, WIN.right.y - 0.03, 0.37, 1.1, 0.05, 0.0);
  buildShutter(k, RIGHT, WIN.right.u + WIN.right.w / 2 + 0.09, 1, WIN.right.y - 0.045, 0.37, 1.1, 0.32, -0.062); // top hinge pulled
  buildDoor(k);
  const chimneyTop = buildChimney(k);
  buildRoof(k); buildPorchRoof(k); buildPorch(k); buildGutter(k); buildBarrel(k);
  const { lamp } = buildDressing(k);

  const { map, night } = createHouseMaterials(), v = new THREE.Vector3();
  for (const [key, parts] of k.parts) {
    const g = merge(parts), p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); settle(v); p.setXYZ(i, v.x, v.y, v.z); }
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, map[key]); m.name = `farmhouse-${key}`;
    m.receiveShadow = true; m.castShadow = !NO_CAST.has(key); if (key === 'glass') m.renderOrder = 2;
    object.add(m);
  }

  const anchor = (name: string, p: P3, ry = 0) => { const o = new THREE.Object3D(); v.set(...p); settle(v); o.position.copy(v); o.rotation.y = ry; o.name = name; object.add(o); return o; };
  const anchors = {
    porchLamp: anchor('porchLamp', lamp), catSpot: anchor('catSpot', [1.7, D.floor, -1.74], 0.5),
    bikeWall: anchor('bikeWall', [D.hx + 0.46, 0, 1.22], -Math.PI / 2), chimneyTop: anchor('chimneyTop', chimneyTop),
  };
  anchors.bikeWall.position.y = 0; // stands off the wall so that a leaning bicycle meets it with its handlebar, not its tyres
  // capsules round the outline: house block, porch, steps, chimney with firewood, barrel
  const c = (x: number, z: number, r: number, x2: number, z2: number, height: number): ColliderDef => ({ x, z, r, x2, z2, height });
  const colliders: ColliderDef[] = [
    c(-1.5, -0.45, 0.6, 1.5, -0.45, 4), c(-1.5, 0.6, 0.6, 1.5, 0.6, 4), c(-1.5, 1.65, 0.6, 1.5, 1.65, 4),
    c(-1.75, -1.85, 0.4, 1.75, -1.85, 2.4), c(-1.75, -1.35, 0.35, 1.75, -1.35, 2.4),
    c(D.door.u - 0.35, -2.6, 0.25, D.door.u + 0.35, -2.6, 0.3), c(-2.3, -0.75, 0.22, -2.3, 0.9, 4.6),
    { x: BARREL.x, z: BARREL.z, r: 0.27, height: 0.8 },
  ];
  return { object, colliders, anchors, update: (f) => { night.value = f.night; } };
}
