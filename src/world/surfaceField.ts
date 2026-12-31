/**
 * Authoring functions for the planet surface: displacement and ecology. Evaluated offline by
 * tools/bake.ts into octahedral maps; the maps are then the single source of truth for rendering,
 * grass, prop placement and wheel contacts.
 */
import { PLANET_RADIUS as R } from '../core/constants.ts';
import { angleBetween, cross, dot, norm, type V3 } from '../core/sphere.ts';
import { clamp, fbm, perlin, ridged, smoothstep, worley } from '../core/noise.ts';
import { rangeXY, CLEARINGS, PADS, PATHS, SITES } from './layout.ts';

/** Distance in metres from a unit direction to a polyline on the sphere, plus arc parameter. */
export function distToPath(d: V3, path: readonly V3[]): { dist: number; t: number; side: number } {
  let best = 1e9, bt = 0, side = 0, acc = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i]!, b = path[i + 1]!;
    const ab = angleBetween(a, b), n = norm(cross(a, b)), h = dot(d, n);
    const p = norm([d[0] - n[0] * h, d[1] - n[1] * h, d[2] - n[2] * h]);
    const s = Math.atan2(dot(cross(a, p), n), dot(a, p));
    const c = clamp(s, 0, ab);
    const q: V3 = norm([a[0] * Math.sin(ab - c) + b[0] * Math.sin(c), a[1] * Math.sin(ab - c) + b[1] * Math.sin(c), a[2] * Math.sin(ab - c) + b[2] * Math.sin(c)]);
    const dd = angleBetween(d, q) * R;
    if (dd < best) { best = dd; bt = acc + c * R; side = Math.sign(h); }
    acc += ab * R;
  }
  return { dist: best, t: bt, side };
}

/** Raw hills before erosion, pads and paths. */
export function baseHeight(d: V3): number {
  const [x, y, z] = d;
  const wx = x + 0.16 * perlin(x * 2.1 + 5, y * 2.1, z * 2.1), wy = y + 0.16 * perlin(x * 2.1, y * 2.1 + 9, z * 2.1), wz = z + 0.16 * perlin(x * 2.1, y * 2.1, z * 2.1 + 3);
  let h = 0.62 * fbm(wx * 1.7 + 3, wy * 1.7, wz * 1.7, 3);
  h += 0.3 * fbm(wx * 4.2, wy * 4.2 + 7, wz * 4.2, 3);
  h += 0.2 * (ridged(wx * 2.6, wy * 2.6, wz * 2.6, 3) - 0.6); // worn shoulders between hollows
  h += 0.05 * fbm(x * 15, y * 15, z * 15, 3);
  // a mounded knoll for the oak
  const o = angleBetween(d, SITES.oak.dir) * R;
  h += 0.34 * Math.exp(-(o * o) / 5.5);
  return h;
}

export interface Ecology { height: number; grass: number; density: number; moisture: number; soil: number; dry: number; path: number; bloom: number }

/** Final surface at a direction. `eroded` is height after droplet erosion, `flow` accumulated water [0,1], `slope` in rise/run. */
export function ecology(d: V3, eroded: number, flow: number, slope: number): Ecology {
  const [x, y, z] = d;
  let h = eroded;
  for (const p of PADS) {
    const c = dot(d, p.dir), dist = Math.acos(clamp(c, -1, 1)) * R;
    if (dist < p.outer) {
      const flat = (R + p.height) / c - R; // tangent plane, not a sphere shell
      h += (flat - h) * (1 - smoothstep(p.inner, p.outer, dist));
    }
  }
  const lane = distToPath(d, PATHS.lane), foot = distToPath(d, PATHS.footpath), trod = distToPath(d, PATHS.trodden), trail = distToPath(d, PATHS.trail);
  const wob = 0.07 * perlin(x * 40, y * 40, z * 40) + 0.12 * perlin(x * 13, y * 13, z * 13 + 4);
  // two ruts 0.95 m apart with a grassy crown
  const laneFade = smoothstep(0, 2.5, lane.t) * (0.55 + 0.45 * smoothstep(-0.25, 0.35, perlin(x * 6, y * 6 + 2, z * 6)));
  const rut = Math.exp(-(((Math.abs(lane.dist + wob * 0.6) - 0.47) / 0.14) ** 2)) * laneFade;
  const footM = 1 - smoothstep(0.32, 0.62, foot.dist + wob);
  const trodM = 1 - smoothstep(0.12, 0.42, trod.dist + wob);
  // the trail is only there where people still step, and people stopped coming years ago
  const trailM = (1 - smoothstep(0.1, 0.36, trail.dist + wob)) * (0.45 + 0.55 * smoothstep(-0.3, 0.2, perlin(x * 9, y * 9 + 6, z * 9)));
  h -= trailM * 0.018 + rut * 0.045 + footM * 0.03 + trodM * 0.025;

  const patch = fbm(x * 5 + 11, y * 5, z * 5, 4), fine = fbm(x * 19, y * 19 + 5, z * 19, 3), micro = perlin(x * 70, y * 70, z * 70);
  const moisture = clamp(0.52 + flow * 0.5 - eroded * 0.55 + 0.35 * patch - slope * 0.35);
  let dry = clamp(0.36 - (moisture - 0.5) * 0.9 + 0.5 * fbm(x * 8, y * 8, z * 8 + 21, 3));
  let bare = smoothstep(0.62, 1.15, 0.5 * slope * 2.2 + 0.55 * Math.max(0, fine) + 0.35 * dry + 0.25 * micro + (0.5 - moisture) * 0.45);
  let grass = clamp(0.62 + 0.5 * (moisture - 0.45) + 0.42 * patch + 0.22 * fine, 0.22, 1.15);
  let density = clamp(0.93 + 0.35 * fine - bare * 0.9);
  let soil = bare;
  for (const c of CLEARINGS) {
    const dist = angleBetween(d, c.dir) * R + wob * 1.6;
    if (dist < c.r + c.soft) {
      const k = 1 - smoothstep(c.r, c.r + c.soft, dist);
      density *= 1 - k; grass *= 1 - 0.6 * k; soil = Math.max(soil, k * c.soil);
    }
  }
  const g = angleBetween(d, SITES.garden.dir) * R;
  const gardenM = 1 - smoothstep(1.35, 1.65, g + wob * 0.6);
  // the range is mown now and then: short between the targets, a trodden line up the middle
  const [rx, rs] = rangeXY(d), edge = 0.5 * fbm(x * 21, y * 21, z * 21 + 3, 2), mown = (1 - smoothstep(3.1, 4.1, Math.abs(rx - 0.2) + edge)) * smoothstep(-2.6, -1.6, rs + edge) * (1 - smoothstep(14.6, 15.8, rs + edge)), aisle = (1 - smoothstep(0.12, 0.4, Math.abs(rx + 0.55 + 0.35 * Math.sin(rs * 0.6)) + wob)) * smoothstep(0, 0.8, rs) * (1 - smoothstep(12.4, 13.6, rs)) * 0.7;
  grass *= 1 - 0.55 * mown;
  const path = Math.max(rut * 0.95, footM, trodM * 0.85, trailM * 0.8, aisle * mown);
  density *= (1 - 0.94 * path) * (1 - gardenM);
  grass *= 1 - 0.55 * Math.max(path, gardenM);
  // mown-ish yard close to the house, tall uncut meadow further out
  const yard = 1 - smoothstep(3.2, 7.5, angleBetween(d, SITES.house.dir) * R + 1.6 * patch);
  grass *= 1 - 0.42 * yard;
  soil = Math.max(soil, path * 0.9, gardenM);
  dry = clamp(dry + 0.25 * path);
  const [f1] = worley(x * 7 + 2, y * 7, z * 7);
  const bloom = clamp((1 - smoothstep(0.12, 0.62, f1)) * (0.55 + 0.9 * fbm(x * 3.2, y * 3.2 + 8, z * 3.2, 2)) * (1 - soil) * 1.5);
  return { height: h, grass, density: clamp(density), moisture, soil: clamp(soil), dry, path: clamp(path), bloom };
}
