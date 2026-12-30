/** Where everything grows. Runs once at load on the CPU ecology maps; deterministic. */
import { PLANET_RADIUS as R, SURFACE_SIZE } from '../../core/constants.ts';
import { baked, ecologyAt, terrainHeight } from '../../core/baked.ts';
import { fbm, perlin } from '../../core/noise.ts';
import { Rng } from '../../core/rng.ts';
import { angleBetween, sampleOct, siteDir, SUN_DIR, type V3 } from '../../core/sphere.ts';
import { PATHS, SITES } from '../../world/layout.ts';
import { distToPath } from '../../world/surfaceField.ts';
import type { WorldCollider } from '../../core/asset.ts';
import type { Species } from './catalog.ts';
import { add, crs, dt, mul, nrm, rot, sst } from './plantBuilder.ts';

export interface Site { grass: number; moist: number; soil: number; dry: number; path: number; bloom: number; slope: number; sun: number; yard: number; lane: number; fence: number; canopy: number }
export interface Instance { species: number; variant: number; pos: V3; quat: [number, number, number, number]; scale: number; r1: number; r2: number; r3: number; far: number }

/** Keep-out discs: trunks and props, metres. */
const KEEP: [V3, number][] = [
  [SITES.house.dir, 3], [SITES.garden.dir, 1.75], [SITES.oak.dir, 0.55], [SITES.apple.dir, 0.3], [SITES.birchA.dir, 0.2], [SITES.birchB.dir, 0.2], [SITES.birchC.dir, 0.2],
  [SITES.pineA.dir, 0.35], [SITES.pineB.dir, 0.35], [SITES.pineC.dir, 0.35], [SITES.deadTree.dir, 0.35], [SITES.thornA.dir, 0.25], [SITES.thornB.dir, 0.25], [SITES.woodpile.dir, 0.95], [SITES.bench.dir, 0.8], [SITES.mailbox.dir, 0.12],
];
const COS = KEEP.map(([, r]) => Math.cos(r / R));
/** Trees that shed: crown radius, leaf kind, share of the litter. */
const SHED: { dir: V3; r: number; kind: 'oak' | 'birch'; n: number }[] = [
  { dir: SITES.oak.dir, r: 2.9, kind: 'oak', n: 0.42 }, { dir: SITES.apple.dir, r: 1.5, kind: 'birch', n: 0.1 }, { dir: SITES.birchA.dir, r: 1.5, kind: 'birch', n: 0.12 },
  { dir: SITES.birchB.dir, r: 1.5, kind: 'birch', n: 0.12 }, { dir: SITES.birchC.dir, r: 1.5, kind: 'birch', n: 0.12 }, { dir: SITES.thornA.dir, r: 1.0, kind: 'birch', n: 0.04 }, { dir: SITES.thornB.dir, r: 1.0, kind: 'birch', n: 0.03 },
];
const CANOPY: [V3, number][] = [...SHED.map((s) => [s.dir, s.r] as [V3, number]), [SITES.pineA.dir, 1.3], [SITES.pineB.dir, 1.3], [SITES.pineC.dir, 1.3], [SITES.deadTree.dir, 1.4], [SITES.woodpile.dir, 1.2]];
const FENCES = [PATHS.fenceWest, PATHS.fenceWest2, PATHS.fenceNight];
/** Boulder sites (sun elevation, azimuth, longest side, heading), composed around the route rather than scattered. */
const BOULDERS: [number, number, number, number][] = [
  [20.5, -47.5, 0.74, 0.4], [13, -31.5, 0.46, 2.1], [38, -38, 0.86, 1.2], [58, -72, 0.62, 2.7], [56, 92, 0.9, 0.2], [27, 60, 0.7, 1.7], [-12, 58, 0.82, 2.4], [-38, -40, 0.88, 0.9], [2, 118, 0.56, 1.4],
];

const uniformDir = (r: Rng): V3 => { const z = r.range(-1, 1), a = r.range(0, Math.PI * 2), q = Math.sqrt(1 - z * z); return [q * Math.cos(a), z, q * Math.sin(a)]; };
const tangent = (d: V3): [V3, V3] => { const a = nrm(crs(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)); return [a, crs(d, a)]; };
/** Step `x`,`y` metres along the ground from `d`. */
const offset = (d: V3, x: number, y: number): V3 => { const [a, b] = tangent(d); return nrm(add(add(d, a, x / R), b, y / R)); };
const near = (d: V3, sites: [V3, number][]) => { let k = 0; for (const [s, r] of sites) { const c = dt(d, s); if (c > 0.97) k = Math.max(k, 1 - sst(r * 0.55, r * 1.35, Math.acos(Math.min(1, c)) * R)); } return k; };

export function groundNormal(d: V3): V3 {
  const [a, b] = tangent(d), e = 0.09 / R, h = (v: V3) => terrainHeight(v[0], v[1], v[2]);
  const gx = (h(nrm(add(d, a, e))) - h(nrm(add(d, a, -e)))) / 0.18, gy = (h(nrm(add(d, b, e))) - h(nrm(add(d, b, -e)))) / 0.18;
  return nrm(add(add(d, a, -gx), b, -gy));
}
export function siteAt(d: V3): Site | null {
  for (let i = 0; i < KEEP.length; i++) if (dt(d, KEEP[i]![0]) > COS[i]!) return null;
  const [x, y, z] = d, path = ecologyAt(x, y, z, 2);
  if (path > 0.06 && distToPath(d, PATHS.footpath).dist < 0.62) return null;
  let fence = 0; for (const f of FENCES) { if (dt(d, f[1]!) < 0.8) continue; fence = Math.max(fence, 1 - sst(0.15, 0.6, distToPath(d, f).dist)); }
  const lane = path > 0.05 ? 1 : 0, n = groundNormal(d), c = Math.min(1, dt(n, d));
  return { grass: sampleOct(baked.grass, SURFACE_SIZE, x, y, z), moist: sampleOct(baked.moisture, SURFACE_SIZE, x, y, z), soil: ecologyAt(x, y, z, 0), dry: ecologyAt(x, y, z, 1), path, bloom: ecologyAt(x, y, z, 3), slope: Math.sqrt(1 - c * c) / c, sun: dt(d, SUN_DIR), yard: 1 - sst(3.4, 7, angleBetween(d, SITES.house.dir) * R), lane, fence, canopy: near(d, CANOPY) };
}

/** Quaternion taking +Y to `up` with yaw `a`. */
export function orient(up: V3, a: number): [number, number, number, number] {
  const [tx, tz] = tangent(up), x = add(mul(tx, Math.cos(a)), tz, Math.sin(a)), z = crs(x, up);
  const m00 = x[0], m10 = x[1], m20 = x[2], m01 = up[0], m11 = up[1], m21 = up[2], m02 = z[0], m12 = z[1], m22 = z[2], t = m00 + m11 + m22;
  if (t > 0) { const s = 0.5 / Math.sqrt(t + 1); return [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s]; }
  if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]; }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11); return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
}

export function scatter(species: Species[], density: number): { instances: Instance[]; colliders: WorldCollider[] } {
  const out: Instance[] = [], colliders: WorldCollider[] = [], blocks: [V3, number][] = [];
  const surface = (d: V3, sink: number): V3 => mul(d, R + terrainHeight(d[0], d[1], d[2]) - sink);
  const lean = (up: V3, r: Rng, amount: number): V3 => { const [a, b] = tangent(up), q = Math.abs(r.gauss()) * 0.5 * amount, t = r.range(0, Math.PI * 2); return nrm(add(add(up, a, Math.cos(t) * q), b, Math.sin(t) * q)); };

  const bi = species.findIndex((s) => s.id === 'boulder');
  if (bi >= 0) BOULDERS.forEach(([el, az, size, h], i) => {
    const d = siteDir(el, az), n = groundNormal(d), up = nrm(add(d, n, 0.8)), q = orient(up, h), [tx, tz] = tangent(up), ax = add(mul(tx, Math.cos(h)), tz, Math.sin(h)), pos = surface(d, 0.02);
    out.push({ species: bi, variant: i, pos, quat: q, scale: size, r1: (i * 0.37) % 1, r2: (i * 0.61 + 0.2) % 1, r3: 0.35 + 0.65 * sampleOct(baked.moisture, SURFACE_SIZE, d[0], d[1], d[2]), far: 400 });
    const c = add(pos, up, size * 0.12); colliders.push({ a: nrm(add(c, ax, size * 0.16)), b: nrm(add(c, ax, -size * 0.16)), r: size * 0.32 }); // unit directions, radius in metres blocks.push([d, Math.cos((size * 0.44) / R)]);
  });

  species.forEach((sp, si) => {
    if (sp.id === 'boulder') return;
    const r = new Rng(90001 + si * 977), target = Math.round(sp.count * density), o = si * 13.7, mixW = sp.mix ?? Array.from({ length: sp.variants }, () => 1), tot = mixW.reduce((a, b) => a + b, 0);
    let made = 0;
    const place = (d: V3, variant: number, k: number): boolean => {
      for (const [c, cos] of blocks) if (dt(d, c) > cos) return false;
      const n = groundNormal(d), stone = !!sp.stone, u = r.next();
      let scale = sp.scale[0] + (sp.scale[1] - sp.scale[0]) * u; if (stone) scale = sp.scale[0] + (sp.scale[1] - sp.scale[0]) * Math.pow(u, 3.4) * k; else scale *= 0.8 + 0.2 * k;
      const litter = sp.height < 0.05, up0 = nrm(add(d, n, stone || litter ? 4 : 0.35)), up = lean(up0, r, sp.tilt);
      const moist = sampleOct(baked.moisture, SURFACE_SIZE, d[0], d[1], d[2]), dry = ecologyAt(d[0], d[1], d[2], 1);
      const far = sp.far * r.range(0.8, 1.12) * (stone ? Math.min(1.5, 0.35 + scale * 9) : 1);
      out.push({ species: si, variant, pos: surface(d, stone ? 0.004 : litter ? -0.001 : 0.006), quat: orient(up, r.range(0, Math.PI * 2)), scale, r1: r.next(), r2: r.next(), r3: stone ? moist * r.range(0.6, 1.1) : Math.min(1, dry * 0.75 + r.next() * 0.35), far });
      made++; return true;
    };
    const pickV = () => { let t = r.next() * tot; for (let i = 0; i < mixW.length; i++) { t -= mixW[i]!; if (t < 0) return i; } return 0; };

    if (sp.id === 'leaf') {
      // fallen in a crown-shaped shadow, then blown down-wind until grass clumps, stones or hollows catch them
      const wind = (d: V3): V3 => nrm(crs(nrm([0.35, 0.2, 1]), d));
      for (const t of SHED) {
        const N = Math.round(target * t.n); let left = N, guard = N * 14;
        while (left > 0 && guard-- > 0) {
          const q = t.r * Math.sqrt(r.next()) * 1.15, a = r.range(0, 6.2832); let d = offset(t.dir, Math.cos(a) * q, Math.sin(a) * q);
          const blow = Math.pow(r.next(), 2.2) * 2.6; d = nrm(add(d, wind(d), blow / R));
          const s = siteAt(d); if (!s || s.path > 0.75) continue;
          const drift = fbm(d[0] * 21 + 3, d[1] * 21, d[2] * 21, 2), hollow = terrainHeight(...offset(d, 0.25, 0)) + terrainHeight(...offset(d, -0.25, 0)) + terrainHeight(...offset(d, 0, 0.25)) + terrainHeight(...offset(d, 0, -0.25)) - 4 * terrainHeight(...d);
          if (r.next() > sst(-0.12, 0.3, drift) * 0.85 + hollow * 9 + 0.1) continue;
          const m = r.int(1, 4); for (let k = 0; k < m && left > 0; k++) { const e = k ? offset(d, r.gauss() * 0.07, r.gauss() * 0.07) : d; if (siteAt(e) && place(e, t.kind === 'oak' ? r.int(0, 2) : r.int(3, 4), 1)) left--; }
        }
      }
      for (let i = 0; i < target * 0.05; i++) { const d = uniformDir(r); if (siteAt(d)) place(d, r.int(0, 4), 1); } // strays
      return;
    }
    // Clumps: a parent is accepted by habitat, its members scatter around it and are tested again
    let guard = target * 60;
    while (made < target && guard-- > 0) {
      const d = uniformDir(r), drift = 0.5 + 0.78 * fbm(d[0] * 3.4 + o, d[1] * 3.4 - o, d[2] * 3.4, 2) + 0.16 * perlin(d[0] * 17, d[1] * 17 + o, d[2] * 17), s = siteAt(d);
      if (!s) continue; const h = sp.habitat(s, drift); if (r.next() > h) continue;
      const m = Math.max(1, Math.round(sp.clump[0] * r.range(0.3, 1.8) * (0.5 + Math.min(1, h)))), rad = sp.clump[1] * Math.exp(r.gauss() * 0.5), v0 = pickV();
      for (let k = 0; k < m && made < target; k++) {
        const far = r.next() < 0.16 ? 2.6 : 1, e = k ? offset(d, r.gauss() * rad * far, r.gauss() * rad * far) : d, s2 = k ? siteAt(e) : s; if (!s2 || (k && r.next() > sp.habitat(s2, drift) * 2.2 + 0.15)) continue;
        place(e, sp.stone || r.next() < 0.7 ? pickV() : v0, sp.stone ? (k ? 0.35 : 1) : 1 - 0.5 * (k / m));
      }
    }
  });
  return { instances: out, colliders };
}
