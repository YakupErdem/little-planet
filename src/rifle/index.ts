/** The rifle as an object with moving parts. Local space: metres, bore along -Z, trigger at the origin. */
import * as THREE from 'three/webgpu';
import { merge, at, lathe } from '../geo/builders.ts';
import { loadRifle } from './data.ts';
import { createHardMaterial, createLens, createWalnut } from './materials.ts';
import { OBJECTIVE, OCULAR, SCOPE_Y } from './shape.ts';
export interface Rifle { object: THREE.Group; bolt: THREE.Group; magazine: THREE.Group; trigger: THREE.Group; glass: THREE.Mesh; hard: THREE.Material }
/** Convex glass facing `s` along z. */
const lens = (r: number, z: number, s: 1 | -1, sag: number) => { const p: [number, number][] = []; for (let i = 0; i <= 14; i++) { const u = i / 14; p.push([u * r * 0.001, sag * (1 - u * u) * 0.001]); } return at(lathe(p.reverse(), 56, 0), [0, SCOPE_Y * 0.001, z * 0.001], [s * Math.PI / 2, 0, 0]); };
export async function createRifle(): Promise<Rifle> {
  const g = await loadRifle(), hard = createHardMaterial(), wood = createWalnut(), object = new THREE.Group(); object.name = 'rifle';
  const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; to.add(o); return o; };
  mesh(g.stock!, wood, object); mesh(g.body!, hard, object); const part = (k: string) => { const p = new THREE.Group(); mesh(g[k]!, hard, p); object.add(p); return p; }, bolt = part('bolt'), magazine = part('magazine'), trigger = part('trigger');
  const glass = mesh(merge([lens(OBJECTIVE.r, OBJECTIVE.z, -1, 2.4), lens(OCULAR.r, OCULAR.z - 2, 1, 1.6)]), createLens(), object); glass.castShadow = false;
  return { object, bolt, magazine, trigger, glass, hard };
}
