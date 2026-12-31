/** Species table: geometry builders, viewing distances and habitat preferences. */
import type * as THREE from 'three/webgpu';
import { boulder, rock } from './rocks.ts';
import { bent, buttercup, clover, daisy, dandelion, deadLeaf, dock, dryStalk, harebell, oatgrass, plantain, poppy, speedwell, thistle, timothy, twig } from './species.ts';
import type { Site } from './scatter.ts';
import { sst } from './plantBuilder.ts';

export interface Species {
  id: string; variants: number;
  make(v: number, lod: number): THREE.InstancedBufferGeometry;
  stone?: boolean;
  /** Instances over the planet at density 1. */
  count: number;
  /** Camera distance where the light mesh takes over, and where the plant has faded out. */
  near: number; far: number;
  /** Tallest point above the root, metres, for culling. */
  height: number;
  scale: [number, number];
  /** Random lean, radians. */
  tilt: number;
  /** Shadow casting for near / light meshes. */
  cast: [boolean, boolean];
  /** Members per clump and clump radius in metres. */
  clump: [number, number];
  /** Acceptance 0..1 from the site ecology; `drift` is a smooth species-specific field 0..1. */
  habitat(s: Site, drift: number): number;
  /** Variant whose light mesh stands in for each variant far away; saves draw calls on things nobody can tell apart. */
  light?: number[];
  /** Distance where a third, very sparse mesh takes over, and the variant that stands in for each one there. */
  mid?: number; sparse?: number[];
  /** Relative frequency of each variant. */
  mix?: number[];
}
const sunny = (s: Site) => sst(-0.12, 0.35, s.sun);

export const SPECIES: Species[] = [
  { id: 'clover', variants: 4, make: clover, count: 18500, near: 1.45, far: 9.5, height: 0.17, scale: [0.75, 1.25], tilt: 0.12, cast: [true, false], clump: [7, 0.24], mix: [5, 1.6, 5, 1],
    habitat: (s, d) => sst(0.4, 0.66, s.moist) * sst(0.4, 0.62, d) * (1 - s.soil * 0.8) * (1.25 - 0.6 * s.grass) + 0.012 },
  { id: 'dandelion', variants: 5, make: dandelion, count: 2900, near: 1.7, far: 11, height: 0.26, scale: [0.6, 1.1], tilt: 0.1, cast: [true, false], clump: [6, 0.3], mix: [2, 2, 0.9, 5, 0.8],
    habitat: (s, d) => (0.9 * s.yard * (0.4 + sst(0.46, 0.66, d)) + 0.7 * sst(0.1, 0.35, s.soil) * (1 - sst(0.55, 0.8, s.soil)) + 0.35 * sst(0.55, 0.8, d)) * (1 - sst(0.6, 0.85, s.path)) * (0.45 + 0.55 * sunny(s)) },
  { id: 'daisy', variants: 4, mid: 5.5, sparse: [0, 0, 2, 0], make: daisy, count: 4200, near: 1.7, far: 14, height: 0.44, scale: [0.62, 1.08], tilt: 0.12, cast: [true, true], clump: [13, 0.27],
    habitat: (s, d) => sst(0.6, 0.74, d) * sst(0.62, 0.34, s.moist) * sst(0.35, 0.7, s.grass) * (0.25 + s.bloom) * (0.15 + 0.85 * sunny(s)) * (1 - s.soil) + 0.0012 * sunny(s) },
  { id: 'buttercup', variants: 3, make: buttercup, count: 3300, near: 1.6, far: 12, height: 0.34, scale: [0.8, 1.2], tilt: 0.1, cast: [true, false], clump: [4, 0.28],
    habitat: (s, d) => sst(0.48, 0.7, s.moist) * sst(0.5, 0.7, d) * (0.3 + s.bloom) * (1 - s.soil) + 0.006 },
  { id: 'speedwell', variants: 3, make: speedwell, count: 2800, near: 1.35, far: 8.5, height: 0.18, scale: [0.8, 1.2], tilt: 0.12, cast: [true, false], clump: [6, 0.2],
    habitat: (s, d) => sst(0.56, 0.74, d) * sst(0.95, 0.5, s.grass) * sst(0.3, 0.5, s.moist) * (0.3 + s.bloom) * (1 - s.soil) },
  { id: 'harebell', variants: 3, make: harebell, count: 1700, near: 1.6, far: 11, height: 0.36, scale: [0.75, 1.15], tilt: 0.1, cast: [true, false], clump: [4, 0.25],
    habitat: (s, d) => sst(0.56, 0.72, d) * sst(0.55, 0.36, s.moist) * (0.4 + s.bloom) * (1 - s.soil * 0.7) },
  { id: 'poppy', variants: 3, make: poppy, count: 130, near: 2.4, far: 18, height: 0.55, scale: [0.8, 1.15], tilt: 0.08, cast: [true, true], clump: [4, 0.4],
    habitat: (s, d) => sst(0.66, 0.78, d) * sst(0.08, 0.3, s.soil + s.dry * 0.4) * sunny(s) * (1 - sst(0.5, 0.8, s.path)) },
  { id: 'plantain', variants: 4, make: plantain, count: 3400, near: 1.5, far: 9.5, height: 0.32, scale: [0.7, 1.15], tilt: 0.08, cast: [true, false], clump: [2.5, 0.25],
    habitat: (s, d) => 1.1 * sst(0.06, 0.3, s.path) * (1 - 0.55 * sst(0.6, 0.95, s.path)) + 0.5 * s.lane * (0.4 + d) + 0.2 * s.yard + 0.05 * d },
  { id: 'dock', variants: 3, make: dock, count: 300, near: 2.4, far: 18, height: 0.66, scale: [0.75, 1.15], tilt: 0.06, cast: [true, true], clump: [2, 0.5],
    habitat: (s, d) => sst(0.5, 0.72, s.moist) * sst(0.45, 0.7, d) * (0.3 + s.fence) + 0.5 * s.fence * d },
  { id: 'thistle', variants: 3, make: thistle, count: 95, near: 2.8, far: 20, height: 0.78, scale: [0.8, 1.15], tilt: 0.05, cast: [true, true], clump: [2.2, 0.6],
    habitat: (s, d) => sst(0.55, 0.75, d) * sst(0.6, 0.35, s.moist) * (1 - s.yard) * (0.4 + s.soil + s.fence) },
  { id: 'timothy', variants: 3, mid: 5, sparse: [0, 1, 1], make: timothy, count: 6000, near: 1.5, far: 19, height: 0.7, scale: [0.72, 1.12], tilt: 0.1, cast: [true, true], clump: [4, 0.35],
    habitat: (s, d) => sst(0.42, 0.85, s.grass) * sst(0.36, 0.62, d) * (1 - s.yard * 0.92) * (1 - s.soil) },
  { id: 'bent', variants: 3, mid: 4.5, sparse: [0, 0, 2], make: bent, count: 8200, near: 1.5, far: 17, height: 0.62, scale: [0.72, 1.15], tilt: 0.12, cast: [true, true], clump: [6, 0.4],
    habitat: (s, d) => (0.35 + 0.65 * sst(0.25, 0.6, s.dry)) * sst(0.3, 0.7, s.grass) * sst(0.36, 0.6, d) * (1 - s.yard * 0.9) * (1 - s.soil * 0.8) },
  { id: 'oatgrass', variants: 3, mid: 5, sparse: [0, 1, 1], make: oatgrass, count: 5600, near: 1.6, far: 20, height: 0.76, scale: [0.72, 1.12], tilt: 0.1, cast: [true, true], clump: [4, 0.4],
    habitat: (s, d) => sst(0.5, 0.95, s.grass) * sst(0.4, 0.62, d) * (1 - s.yard * 0.95) * (0.6 + 0.6 * s.fence) * (1 - s.soil) },
  { id: 'dry', variants: 3, light: [0, 0, 0], make: dryStalk, count: 6400, near: 1.6, far: 11, height: 0.32, scale: [0.7, 1.2], tilt: 0.2, cast: [true, false], clump: [2.5, 0.3],
    habitat: (s, d) => (0.15 + sst(0.3, 0.7, s.dry)) * sst(0.3, 0.6, s.grass) * (0.3 + 0.7 * d) * (1 - s.yard * 0.8) },
  { id: 'leaf', variants: 5, light: [0, 0, 0, 3, 3], make: deadLeaf, count: 7600, near: 1.7, far: 10, height: 0.04, scale: [0.7, 1.15], tilt: 0.35, cast: [true, true], clump: [6, 0.22], habitat: () => 0 /* placed by drift simulation */ },
  { id: 'twig', variants: 3, light: [0, 0, 0], make: twig, count: 2600, near: 1.7, far: 9, height: 0.03, scale: [0.5, 1.1], tilt: 0.04, cast: [true, false], clump: [1.6, 0.3],
    habitat: (s) => 0.06 + s.canopy * 0.9 + s.fence * 0.25 },
  { id: 'rock', variants: 6, light: [0, 1, 2, 0, 4, 1], make: rock, stone: true, count: 6800, near: 2.2, far: 13, height: 0.16, scale: [0.03, 0.25], tilt: 0.45, cast: [true, true], clump: [3.5, 0.3],
    habitat: (s, d) => (0.9 * sst(0.25, 0.6, s.slope) * sst(0.4, 0.6, d) + 0.75 * sst(0.25, 0.65, s.soil) * (1 - 0.75 * s.path) + 0.25 * sst(0.3, 0.8, s.path) * s.lane + 0.02) },
  { id: 'boulder', variants: 9, make: boulder, stone: true, count: 9, near: 5, far: 200, height: 0.75, scale: [1, 1], tilt: 0.1, cast: [true, true], clump: [1, 0], habitat: () => 0 },
];
