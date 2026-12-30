/** Helpers for creatures that live in world space: identity transforms, terrain sampling and small TSL idioms. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../core/asset.ts';
import { TSL, type N } from '../core/tsl.ts';
import { U } from '../core/uniforms.ts';
import { PLANET_RADIUS, surfaceA } from '../core/shaderLib.ts';
import { terrainHeight } from '../core/baked.ts';
import type { V3 } from '../core/sphere.ts';
const { Fn, vec3, vec4, float, cross, normalize, abs, select, fract, smoothstep, mix, dot, uniform, cameraViewMatrix, texture, ivec2, int } = TSL;

/** 1 in the world; the asset viewer has a perfectly round ground and sets 0. */
export const terrainScale = uniform(1);
export const setFlatGround = () => { terrainScale.value = 0; };
export const groundRadius = (dir: N): N => surfaceA(dir).x.mul(terrainScale).add(PLANET_RADIUS);
export const groundRadiusCpu = (d: V3) => PLANET_RADIUS + terrainHeight(d[0], d[1], d[2]) * (terrainScale.value as number);

/** Blended particles leave the motion vectors of whatever is behind them alone (zero colour and zero alpha in either blend mode). */
export const NO_VELOCITY: N = TSL.mrt({ velocity: vec4(0, 0, 0, 0) });

/** Seconds since the previous rendered frame, advanced by the frame counter so extra passes do not disturb it. */
export const frameStep: N = (() => {
  let frame = -1, cur = 0, step = 0;
  return uniform(0).onRenderUpdate(() => { if (U.frame.value !== frame) { frame = U.frame.value as number; const t = U.time.value as number; step = cur ? Math.min(0.1, t - cur) : 0; cur = t; } return step; });
})();
/** Hands last frame's position to the motion vectors; without it the temporal upscaler would compare with the raw mesh. `moved`: travel since then. */
export const tracked = (position: N, moved?: () => N): N => Fn((_: N, builder: N) => {
  const p = vec3(position).toVar(); if (builder.needsPreviousData?.()) TSL.positionPrevious.assign(moved ? p.sub(moved()) : p); return p;
})();

/** Any parent transform is ignored: vertices are generated in world space. */
export function worldSpace<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => { c.matrixAutoUpdate = false; c.matrixWorldAutoUpdate = false; c.matrix.identity(); c.matrixWorld.identity(); c.frustumCulled = false; });
  return o;
}
/** Viewer wrapper: the outer group is moved by the viewer, the creatures stay put. */
export function preview(a: Asset): Asset {
  const g = new THREE.Group(); g.add(a.object); return { ...a, object: g };
}
export function instanced(geo: THREE.BufferGeometry, count: number, attrs: Record<string, { size: number; fill: (i: number) => ArrayLike<number> }>): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry(); g.index = geo.index;
  for (const k of Object.keys(geo.attributes)) g.setAttribute(k, geo.attributes[k]!);
  for (const [k, { size, fill }] of Object.entries(attrs)) { const a = new Float32Array(count * size); for (let i = 0; i < count; i++) a.set(fill(i), i * size); g.setAttribute(k, new THREE.InstancedBufferAttribute(a, size)); }
  g.instanceCount = count; return g;
}

/** Tangent frame at a unit direction: returns the first axis; the second is cross(up, axis). */
export const tangent = /*@__PURE__*/ Fn(([up]: N) => normalize(cross(up, select(abs(up.y).lessThan(0.8), vec3(0, 1, 0), vec3(1, 0, 0)))));
/** 0..1 hash of two floats, well behaved for small integers. */
export const h2 = (a: N, b: N | number): N => fract(TSL.sin(a.mul(12.9898).add(float(b).mul(78.233))).mul(43758.5453));
export const toView = (n: N): N => cameraViewMatrix.mul(vec4(n, 0)).xyz;
export const remap = (x: N, a: number, b: number): N => smoothstep(a, b, x);
export const lerp = mix;

/** Optional landing spots (flower heads, world space) in a tiny float texture, picked by hash in the vertex shader. */
export function perchTable(points: V3[] | undefined): { count: number; pick: (h: N) => N } | null {
  if (!points?.length) return null;
  const n = points.length, d = new Float32Array(n * 4); points.forEach((p, i) => d.set([...p, 1], i * 4));
  const t = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true;
  return { count: n, pick: (h) => texture(t).load(ivec2(int(h.mul(n).floor()), 0)).xyz };
}
/** Nearest perch lists per centre, so every patch only uses its own flowers. */
export function perchesNear(points: V3[] | undefined, centre: V3, radius: number): V3[] {
  if (!points) return [];
  return points.filter((p) => { const l = Math.hypot(...p); return Math.acos(Math.min(1, (p[0] * centre[0] + p[1] * centre[1] + p[2] * centre[2]) / l)) * PLANET_RADIUS < radius; });
}
void dot;
