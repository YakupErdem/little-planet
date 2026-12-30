/** Viewer entries for the world-space systems: placed round the azimuth-0 meridian that the viewer looks at. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../core/asset.ts';
import { PLANET_RADIUS } from '../core/constants.ts';
import { siteDir, type V3 } from '../core/sphere.ts';
import { preview, setFlatGround, worldSpace } from './worldSpace.ts';
import { createButterflies } from './butterflies.ts';
import { createBirds, swallows } from './birds.ts';
import { createBees } from './bees.ts';
import { createPollen } from './pollen.ts';
import { createFireflies } from './fireflies.ts';

const spots = (...elev: number[]): V3[] => elev.map((e) => siteDir(e, 0));
/** Thin stems with a knob so perched insects do not appear to float in the viewer. */
function stems(points: V3[]): THREE.Object3D {
  const g = new THREE.CylinderGeometry(0.0015, 0.002, 1, 6), m = new THREE.MeshStandardNodeMaterial({ color: 0x3d5a22, roughness: 0.8 }), o = new THREE.Group();
  for (const p of points) { const v = new THREE.Vector3(...p), up = v.clone().normalize(), h = v.length() - PLANET_RADIUS, k = new THREE.Mesh(g, m); k.scale.y = h; k.position.copy(up).multiplyScalar(PLANET_RADIUS + h / 2 - 0.002); k.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up); k.castShadow = true; k.updateMatrix(); k.matrixAutoUpdate = false; o.add(k); }
  o.updateMatrixWorld(true); o.traverse((c) => { c.matrixWorldAutoUpdate = false; });
  return o;
}
export function previewButterflies(): Asset {
  setFlatGround();
  const perches: V3[] = []; for (const e of [27, 8]) for (let i = 0; i < 5; i++) { const d = siteDir(e + Math.sin(i * 2.4) * 0.4, Math.cos(i * 2.4) * 0.5), r = PLANET_RADIUS + 0.22 + 0.03 * (i % 3); perches.push([d[0] * r, d[1] * r, d[2] * r]); }
  const a = createButterflies(24, spots(27, 8), { perches, radius: 0.5 }), g = new THREE.Group(); g.add(a.object, stems(perches));
  return preview({ ...a, object: g });
}
export const previewBees = (): Asset => { setFlatGround(); return preview(createBees(spots(27, 8), { radius: 0.12, perSite: 8 })); };
/** A dark hedge stand-in behind the air volume: motes only read against shade. */
export function previewPollen(): Asset {
  setFlatGround(); const a = preview(createPollen(new URLSearchParams(location.search).get('asset') === 'fluff' ? { fluffs: 2500 } : {}));
  const wall = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.MeshStandardNodeMaterial({ color: 0x0d1408, roughness: 1 })); wall.scale.set(3.4, 2.2, 0.8); wall.position.set(0, 0.6, -4.2); a.object.add(wall);
  return a;
}
export const previewFireflies = (): Asset => { setFlatGround(); return preview(createFireflies(60, { centres: spots(-30, -45) })); };
/** Sparrows on posts and earth at the viewed spot; swallows pass overhead. */
export function previewBirds(): Asset {
  setFlatGround(); const at = (e: number, a: number, h: number): V3 => { const d = siteDir(e, a), r = PLANET_RADIUS + h; return [d[0] * r, d[1] * r, d[2] * r]; };
  const posts = [at(27, 0.7, 0.3), at(27.5, -0.7, 0.35)], a = createBirds(posts, { ground: [at(27, 0, 0.0)] }), g = new THREE.Group(); g.add(a.object, stems(posts));
  return preview({ ...a, object: g });
}
/** Three swallows held in a slow small circle for close inspection. */
export function previewSwallow(): Asset {
  setFlatGround(); const d = siteDir(27, 0), r = PLANET_RADIUS + 0.6; return preview({ object: worldSpace(swallows(3, 5, [d[0] * r, d[1] * r, d[2] * r])) });
}
