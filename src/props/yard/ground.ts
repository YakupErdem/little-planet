/** Ground samplers: the same prop code runs on the planet (world space) and on a flat patch (viewer, local space). */
import * as THREE from 'three/webgpu';
import { terrainHeight } from '../../core/baked.ts';
import { PLANET_RADIUS } from '../../core/constants.ts';
import { angleBetween, norm, type V3 } from '../../core/sphere.ts';

export interface GroundPoint { p: THREE.Vector3; up: THREE.Vector3; /** along the path */ t: THREE.Vector3; /** to its right */ side: THREE.Vector3 }
/** `at(s, off)` = point `s` metres along the path and `off` metres to its right, on the ground, with the local vertical. */
export interface Ground { length: number; at(s: number, off?: number): GroundPoint }

const surf = (d: THREE.Vector3) => d.clone().normalize().multiplyScalar(PLANET_RADIUS + terrainHeight(d.x, d.y, d.z));
/** Follows a polyline of unit directions; corners are rounded by a centripetal spline. */
export function planetGround(path: readonly V3[]): Ground {
  const c = new THREE.CatmullRomCurve3(path.map((d) => new THREE.Vector3(...norm([...d] as V3)).multiplyScalar(PLANET_RADIUS)), false, 'centripetal');
  let L = 0; for (let i = 0; i + 1 < path.length; i++) L += angleBetween(path[i]!, path[i + 1]!) * PLANET_RADIUS;
  L = Math.max(L, 0.01);
  return { length: L, at(s, off = 0) {
    const u = Math.min(1, Math.max(0, s / L)), q = c.getPointAt(u), T = c.getTangentAt(u), up = q.clone().normalize();
    q.addScaledVector(T, s - u * L); up.copy(q).normalize(); T.addScaledVector(up, -T.dot(up)).normalize();
    const side = T.clone().cross(up); q.addScaledVector(side, off); const p = surf(q), u2 = p.clone().normalize();
    return { p, up: u2, t: T.addScaledVector(u2, -T.dot(u2)).normalize(), side };
  } };
}
/** Straight run along +X on a sphere-like shell touching the origin, for the asset viewer. */
export function localGround(length: number): Ground {
  return { length, at(s, off = 0) { const x = s - length / 2, up = new THREE.Vector3(x, PLANET_RADIUS, off).normalize(), p = up.clone().multiplyScalar(PLANET_RADIUS); p.y -= PLANET_RADIUS; const t = new THREE.Vector3(1, 0, 0).addScaledVector(up, -up.x).normalize(); return { p, up, t, side: t.clone().cross(up) }; } };
}
/** Matrix with +Y = up, +X = along, +Z = side at a ground point. */
export const frameAt = (g: GroundPoint, y = 0) => new THREE.Matrix4().makeBasis(g.t, g.up, g.side.clone().multiplyScalar(g.t.clone().cross(g.up).dot(g.side) > 0 ? 1 : -1)).setPosition(g.p.clone().addScaledVector(g.up, y));
