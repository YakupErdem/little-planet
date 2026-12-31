/**
 * Hand-placed composition of the planet. All sites are (sun elevation, azimuth) pairs, so a site's
 * latitude directly *is* its permanent time of day. 1 degree of arc = 0.384 m on the ground.
 */
import { dot, norm, siteDir, siteFrame, type V3 } from '../core/sphere.ts';

export interface Site { dir: V3; heading: number; elev: number; az: number }
const site = (elev: number, az: number, heading: number): Site => ({ dir: siteDir(elev, az), heading, elev, az });

/** Headings: 0 = toward the subsolar point, 90 = toward increasing azimuth ("east"). */
export const SITES = {
  start: site(17, -40, 74),
  house: site(27, 0, -90), // front porch (-Z) looks west, back toward the start
  mailbox: site(22, -21, -90),
  garden: site(42, 13, 0),
  clothesline: site(12, 6, 0),
  oak: site(9, 33, 20),
  bench: site(-27, 22, 180),
  woodpile: site(33, 18, 0),
  apple: site(47, 62, 40),
  birchA: site(63, 118, 0),
  birchB: site(58, 134, 0),
  birchC: site(69, 142, 0),
  pineA: site(-20, -62, 0),
  pineB: site(-27, -72, 0),
  pineC: site(-14, -76, 0),
  deadTree: site(-46, 110, 0),
  thornA: site(20, 172, 0),
  thornB: site(-8, 150, 0),
  /** Old shooting range on the empty east side: the firing line, looking along the terminator so the sun always stands low on the left. */
  range: site(20, 80, 90),
} as const;

/** Polylines on the sphere, as sites. */
export const PATHS = {
  /** Stone footpath: gate -> porch steps. */
  footpath: [siteDir(22.5, -19), siteDir(23.6, -15.5), siteDir(26.4, -12), siteDir(27.4, -9.2), siteDir(27, -6.8)] as V3[],
  /** Bare, compacted track from the porch round to the garden. */
  trodden: [siteDir(31, -8), siteDir(35, -4), siteDir(37.5, 3), siteDir(38.5, 9)] as V3[],
  /** A half-forgotten trail from the woodpile over the hill to the shooting range. */
  trail: [siteDir(32.5, 21), siteDir(35, 32), siteDir(32, 46), siteDir(26, 58), siteDir(21.5, 68), siteDir(20.4, 74.5)] as V3[],
  /** Old wheel ruts meandering past the gate and round the planet. */
  lane: [siteDir(-6, -48), siteDir(6, -44), siteDir(17, -37), siteDir(24, -31), siteDir(33, -28), siteDir(45, -34), siteDir(57, -52), siteDir(66, -88), siteDir(64, -135)] as V3[],
  fenceWest: [siteDir(47, -25), siteDir(41, -22.5), siteDir(34, -20.5), siteDir(27.4, -19.6)] as V3[],
  fenceWest2: [siteDir(17.6, -19.4), siteDir(11, -18.2), siteDir(4, -15), siteDir(-1, -8), siteDir(-3, 1)] as V3[],
  fenceNight: [siteDir(-34, 4), siteDir(-36, 14), siteDir(-35, 26), siteDir(-31, 37), siteDir(-25, 45)] as V3[],
};

/** Levelled building pads: terrain blends to the tangent plane within `inner`, fades out by `outer`. */
export const PADS = [
  { dir: SITES.house.dir, inner: 3.4, outer: 5.2, height: 0.12 },
  { dir: SITES.garden.dir, inner: 1.5, outer: 2.6, height: 0.05 },
];

/** Shooting range: metres right of the centre line and down range -> direction. Down range follows a great circle. */
const RF = siteFrame(SITES.range.dir, SITES.range.heading), RAD = 22;
export function rangeDir(x: number, s: number): V3 { const a = s / RAD, b = x / RAD, u = SITES.range.dir, f: V3 = [-RF.back[0], -RF.back[1], -RF.back[2]], c = Math.cos(a), k = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); return norm([0, 1, 2].map((i) => (u[i]! * c + f[i]! * k) * cb + RF.right[i]! * sb) as V3); }
/** Inverse of rangeDir. */
export function rangeXY(d: V3): [number, number] { const f: V3 = [-RF.back[0], -RF.back[1], -RF.back[2]]; return [Math.asin(Math.max(-1, Math.min(1, dot(d, RF.right)))) * RAD, Math.atan2(dot(d, f), dot(d, SITES.range.dir)) * RAD]; }
/** Circular areas where grass must not grow (radius) with a soft margin. */
export const CLEARINGS: { dir: V3; r: number; soft: number; soil: number }[] = [
  { dir: SITES.house.dir, r: 2.7, soft: 0.5, soil: 0.7 },
  { dir: SITES.oak.dir, r: 0.75, soft: 1.5, soil: 0.75 },
  { dir: SITES.woodpile.dir, r: 0.8, soft: 0.6, soil: 0.8 },
  { dir: SITES.bench.dir, r: 0.45, soft: 0.6, soil: 0.6 },
  { dir: SITES.apple.dir, r: 0.3, soft: 0.7, soil: 0.5 },
  { dir: SITES.birchA.dir, r: 0.2, soft: 0.5, soil: 0.4 },
  { dir: SITES.birchB.dir, r: 0.2, soft: 0.5, soil: 0.4 },
  { dir: SITES.birchC.dir, r: 0.2, soft: 0.5, soil: 0.4 },
  { dir: SITES.pineA.dir, r: 0.5, soft: 1.3, soil: 0.8 },
  { dir: SITES.pineB.dir, r: 0.5, soft: 1.3, soil: 0.8 },
  { dir: SITES.pineC.dir, r: 0.5, soft: 1.3, soil: 0.8 },
  { dir: SITES.deadTree.dir, r: 0.4, soft: 0.8, soil: 0.7 },
  { dir: SITES.thornA.dir, r: 0.25, soft: 0.6, soil: 0.5 },
  { dir: SITES.thornB.dir, r: 0.25, soft: 0.6, soil: 0.5 },
  { dir: rangeDir(0, -0.6), r: 1.35, soft: 0.7, soil: 0.75 },
  { dir: rangeDir(1.55, -0.5), r: 0.7, soft: 0.8, soil: 0.6 }, { dir: rangeDir(-1.55, -0.5), r: 0.7, soft: 0.8, soil: 0.6 },
];
