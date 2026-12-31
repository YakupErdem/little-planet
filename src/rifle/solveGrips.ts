/**
 * Closes hands on the rifle: `node src/rifle/solveGrips.ts` writes gripData.ts.
 * Every grip starts from an authored placement of the palm; the palm is then pressed onto the wood, each finger bends joint by joint
 * until its flesh touches, and the thumb looks for its own spot. Right hands are solved as left hands on a mirrored rifle, as the arm rig expects.
 */
import * as THREE from 'three';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fingers, thumb } from '../player/arms/hand.ts';
import { cross, norm, sub, type RV, type V } from '../player/arms/vec.ts';
import { buildField } from '../player/arms/sdf.ts';
import { KNOB, OBJECTIVE, SCOPE_Y, touch, type F } from './shape.ts';

const DEG = Math.PI / 180, V3 = (a: RV) => new THREE.Vector3(...a), clamp = THREE.MathUtils.clamp;
interface Spec { /** solved for the right hand */ right?: boolean; /** hand axes in rifle space (mirrored for right hands): fingers, back of the hand */ x: RV; y: RV; /** point of the palm (hand space) and where it goes (rifle space) */ palm?: RV; at: RV; /** press the palm on? */ press?: boolean; /** per finger: limits of the three joints [deg], or fixed angles */ fingers?: (null | { fix?: RV; max?: RV; spread?: number; min?: RV; at?: RV; lie?: boolean })[]; shift?: RV; /** pad of the thumb goes here, with this normal */ thumb?: RV; thumbFree?: number; /** where the knuckle of the forefinger should be, so that the finger reaches */ knuckle?: RV; /** how freely the palm may slide and turn while it settles */ loose?: number; /** the piece lies at the roots of the fingers, not on the heel */ distal?: boolean; /** feel for the wood from further away first */ seek?: boolean; field?: F; base?: string }
const relaxed: RV = [18, 28, 16];
/** Points of the real palm (hand space, mm), found by looking at the modelled flesh from below; the ball of the thumb counts less, it moves with the thumb. */
const flesh = buildField(1.7).palm, palmPts: { p: V; w: number }[] = [];
for (let x = 10; x <= 94; x += 9) for (let z = -34; z <= 30; z += 8) { let y = -48, d = 9; for (let i = 0; i < 60 && y < 0; i++) { d = flesh(x, y, z); if (d < 0.05) break; y += d * 0.9; } if (d < 0.1) palmPts.push({ p: [x, y, z], w: x < 55 && z > 8 ? 0.35 : 1 }) ; }
/** Capsules of the thumb and fingers in bind space. */
const chains = [thumb, ...fingers].map((f) => f.j.slice(0, 3).map((p, k) => ({ a: V3(p), b: V3(f.j[k + 1]!), ra: f.r[k]!, rb: f.r[k + 1]! })));
const thumbAxes = [0, 1, 2].map((k) => V3(norm(cross(norm(sub(thumb.j[k + 1]!, thumb.j[k]!)), thumb.nail)))), thumbNail = V3(thumb.nail);
type Pose = { m: THREE.Matrix4; q: THREE.Quaternion[] };
function fk(chain: number, q: THREE.Quaternion[], hand: THREE.Matrix4) { const out: THREE.Matrix4[] = []; let M = hand; for (let k = 0; k < 3; k++) { const o = chains[chain]![k]!.a, R = new THREE.Matrix4().makeRotationFromQuaternion(q[k]!), t = o.clone().applyMatrix4(R); R.setPosition(o.x - t.x, o.y - t.y, o.z - t.z); M = M.clone().multiply(R); out.push(M); } return out; }
const tmp = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
/** Least clearance of one phalanx, flesh giving a little. */
const gap = (f: F, chain: number, k: number, M: THREE.Matrix4, from = 0.15) => { const c = chains[chain]![k]!; a.copy(c.a).applyMatrix4(M); b.copy(c.b).applyMatrix4(M); let d = 1e9; for (let i = 0; i <= 8; i++) { const t = from + (1 - from) * (i / 8); tmp.lerpVectors(a, b, t); d = Math.min(d, f(tmp.x, tmp.y, tmp.z) - (c.ra + (c.rb - c.ra) * t) * 0.93); } return d; };
const spreadQ = (deg: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), deg * DEG);
function solveFinger(f: F, i: number, hand: THREE.Matrix4, o: { fix?: RV; max?: RV; spread?: number; min?: RV; at?: RV; lie?: boolean } | null) {
  if (o?.at) { // the pad of this finger belongs on a given spot
    const g = fingers[i]!, ax = V3(g.axis), base = g.flex.map((r) => r / DEG), want = V3(o.at), mk = (p: number[]) => [0, 1, 2].map((k) => { const q = new THREE.Quaternion().setFromAxisAngle(ax, (p[k + 1]! - base[k]!) * DEG); return k ? q : spreadQ(p[0]!).multiply(q); });
    const cost = (p: number[]) => { const M = fk(i + 1, mk(p), hand); let c = 0; for (let k = 0; k < 3; k++) { const d = gap(f, i + 1, k, M[k]!, k === 0 ? 0.45 : 0.12); if (d < 0) c += d * d * 10; else c += Math.min(d, 14) ** 2 * (o.lie ? 0.05 : 0.004); } c += chains[i + 1]![2]!.b.clone().applyMatrix4(M[2]!).distanceToSquared(want) * 0.12; c += (p[0]! / 14) ** 2 + ((p[3]! - 0.6 * p[2]!) / 7) ** 2 + Math.max(0, -8 - p[1]!) ** 2 + Math.max(0, 2 - p[2]!) ** 2 + Math.max(0, -p[3]!) ** 2 + Math.max(0, Math.abs(p[0]!) - 24) ** 2 + Math.max(0, p[1]! - 85) ** 2 + Math.max(0, p[2]! - 105) ** 2 + Math.max(0, p[3]! - 66) ** 2; return c; };
    let best = [0, 0, 0, 0], bc = 1e9; for (const s of [[0, 20, 30, 16], [10, 10, 10, 5], [-15, 30, 20, 10], [0, 50, 60, 30], [15, 40, 70, 30], [-15, 10, 60, 30]]) { let p = [...s], c = cost(p), h = 12; while (h > 0.15) { let hit = false; for (let j = 0; j < 4; j++) for (const d of [h, -h]) { const t = [...p]; t[j]! += d; const k = cost(t); if (k < c) { c = k; p = t; hit = true; } } if (!hit) h *= 0.55; } if (c < bc) { bc = c; best = p; } }
    const M = fk(i + 1, mk(best), hand), tip = chains[i + 1]![2]!.b.clone().applyMatrix4(M[2]!); console.log('     finger', i, 'knuckle', V3(fingers[i]!.j[0]).applyMatrix4(hand).toArray().map((v) => v.toFixed(0)).join(' '), 'spread', best[0]!.toFixed(0), 'misses its spot by', tip.distanceTo(want).toFixed(1), 'mm, tip', tip.toArray().map((v) => v.toFixed(0)).join(' ')); prev = o.lie || i === 0 ? null : { p: best, M }; return { cost: bc, q: mk(best), ang: best.slice(1) as unknown as V, spread: best[0]!, gaps: [0, 1, 2].map((k) => gap(f, i + 1, k, M[k]!, k === 0 ? 0.45 : 0.12)) };
  }
  // otherwise all three bones look for the wood together, the way a hand closes: the end joint follows the middle one, neighbours move alike and lie side by side
  const g = fingers[i]!, ax = V3(g.axis), base = g.flex.map((r) => r / DEG), lo = o?.min, hi = o?.max, like = [38, 52, 30], mk = (p: number[]) => [0, 1, 2].map((k) => { const q = new THREE.Quaternion().setFromAxisAngle(ax, (p[k + 1]! - base[k]!) * DEG); return k ? q : spreadQ(p[0]!).multiply(q); });
  const cost = (p: number[]) => {
    const M = fk(i + 1, mk(p), hand); let c = 0; for (let k = 0; k < 3; k++) { const d = gap(f, i + 1, k, M[k]!, k === 0 ? 0.45 : 0.12); c += d < 0 ? d * d * 8 : [5, 11, 16][k]! * (1 - Math.exp(-((d / 9) ** 2))) + Math.min(d, 30) * 0.08; }
    c += ((p[0]! - (prev ? prev.p[0]! - 2 : 0)) / 6) ** 2 + (p[0]! / 9) ** 2 + ((p[3]! - 0.62 * p[2]!) / 13) ** 2 + ((p[1]! - (prev ? prev.p[1]! + 4 : like[0]!)) / 17) ** 2 + ((p[2]! - (prev ? prev.p[2]! + 3 : like[1]!)) / 20) ** 2; const lim: RV[] = [[-20, 20, 0], [lo?.[0] ?? -8, hi?.[0] ?? 74, 0], [lo?.[1] ?? 6, hi?.[1] ?? 105, 0], [lo?.[2] ?? 2, hi?.[2] ?? 62, 0]]; lim.forEach(([a0, b0], k) => { c += Math.max(0, a0 - p[k]!) ** 2 * 0.6 + Math.max(0, p[k]! - b0) ** 2 * 0.6; });
    if (prev) for (let k = 0; k < 3; k++) { const A = chains[i + 1]![k]!, B = chains[i]![k]!, a0 = A.a.clone().applyMatrix4(M[k]!), a1 = A.b.clone().applyMatrix4(M[k]!); for (let t = k ? 0 : 0.5; t <= 1; t += 0.5) { const q = a0.clone().lerp(a1, t); for (let m = Math.max(0, k - 1); m < Math.min(3, k + 2); m++) { const C = chains[i]![m]!, d = segDist(q, C.a.clone().applyMatrix4(prev.M[m]!), C.b.clone().applyMatrix4(prev.M[m]!)) - (A.ra + (A.rb - A.ra) * t + (C.ra + C.rb) / 2) * 0.93; if (d < 0) c += d * d * 1.6; } void B; } }
    return c;
  };
  let best = [0, 0, 0, 0], bc = 1e9; for (const s of [[0, 30, 40, 24], [0, 60, 40, 24], [0, 40, 80, 45], [0, 10, 30, 18], [0, 70, 80, 40]]) { let p = [...s], c = cost(p), h = 12; while (h > 0.15) { let hit = false; for (let j = 0; j < 4; j++) for (const d of [h, -h]) { const t = [...p]; t[j]! += d; const k = cost(t); if (k < c) { c = k; p = t; hit = true; } } if (!hit) h *= 0.55; } if (c < bc) { bc = c; best = p; } }
  const M = fk(i + 1, mk(best), hand); prev = { p: best, M }; return { cost: bc, q: mk(best), ang: best.slice(1) as unknown as V, spread: best[0]!, gaps: [0, 1, 2].map((k) => gap(f, i + 1, k, M[k]!, k === 0 ? 0.45 : 0.12)) };
}
/** The finger solved before this one. */
let prev: { p: number[]; M: THREE.Matrix4[] } | null = null;
const segDist = (p: THREE.Vector3, a0: THREE.Vector3, b0: THREE.Vector3) => { const e = b0.clone().sub(a0), t = clamp(p.clone().sub(a0).dot(e) / e.lengthSq(), 0, 1); return p.distanceTo(a0.addScaledVector(e, t)); };
const segDir = (M: THREE.Matrix4[], k: number) => chains[0]![k]!.b.clone().applyMatrix4(M[k]!).sub(chains[0]![k]!.a.clone().applyMatrix4(M[k]!)).normalize();
/** Bend from one bone to the next in degrees, positive towards the pad. */
const flexOf = (a0: THREE.Vector3, b0: THREE.Vector3, nail: THREE.Vector3) => (Math.acos(clamp(a0.dot(b0), -1, 1)) / DEG) * (b0.dot(nail) < 0 ? 1 : -1);
function solveThumb(f: F, hand: THREE.Matrix4, at: RV | undefined, free = 1) {
  // four degrees of freedom: base flexion and abduction, middle joint, end joint
  const mk = (p: number[]) => [new THREE.Quaternion().setFromAxisAngle(thumbNail, p[1]! * DEG).multiply(new THREE.Quaternion().setFromAxisAngle(thumbAxes[0]!, p[0]! * DEG)).multiply(new THREE.Quaternion().setFromAxisAngle(norm3(chains[0]![0]!.b.clone().sub(chains[0]![0]!.a)), p[4]! * DEG)), new THREE.Quaternion().setFromAxisAngle(thumbAxes[1]!, p[2]! * DEG), new THREE.Quaternion().setFromAxisAngle(thumbAxes[2]!, p[3]! * DEG)];
  const want = at ? V3(at) : null, cost = (p: number[]) => { const q = mk(p), M = fk(0, q, hand); let c = 0; for (let k = 0; k < 3; k++) { const d = gap(f, 0, k, M[k]!, k === 0 ? 0.5 : 0.1); if (d < 0) c += d * d * 14; else if (k === 2) c += d * d * 0.55; else c += d * d * 0.004; } const tip = chains[0]![2]!.b.clone().applyMatrix4(M[2]!); if (want) { c += tip.distanceToSquared(want) * 0.11; const pad = thumbNail.clone().transformDirection(M[2]!).negate(), n = grad(f, tip); c += (1 + pad.dot(n)) * 26; } const d0 = segDir(M, 0), d1 = segDir(M, 1), d2 = segDir(M, 2), fl1 = flexOf(d0, d1, thumbNail.clone().transformDirection(M[0]!)), fl2 = flexOf(d1, d2, thumbNail.clone().transformDirection(M[1]!)); c += (((fl1 - 16) / 13) ** 2 + ((fl2 - 18) / 15) ** 2) * 2.2 * free + Math.max(0, -4 - fl1) ** 2 * 0.5 + Math.max(0, -8 - fl2) ** 2 * 0.5; const lim = [32, 34, 48, 60, 30]; p.forEach((v, i) => { c += (v / lim[i]!) ** 2 * 3 * free + Math.max(0, Math.abs(v) - lim[i]! * 1.35) ** 2 * 0.5; }); return c; };
  let best = [0, 0, 0, 0, 0], bc = cost(best); for (const s of [[0, 0, 0, 0, 0], [-20, 15, 0, 0, 0], [20, -15, 0, 0, 0], [0, 30, 10, 0, 0], [-25, -20, -10, -10, 0], [15, 25, -10, -10, 10]]) { let p = [...s], c = cost(p), h = 12; while (h > 0.2) { let hit = false; for (let i = 0; i < 5; i++) for (const d of [h, -h]) { const t = [...p]; t[i]! += d; const k = cost(t); if (k < c) { c = k; p = t; hit = true; } } if (!hit) h *= 0.55; } if (c < bc) { bc = c; best = p; } }
  const M = fk(0, mk(best), hand); return { q: mk(best), p: best, gaps: [0, 1, 2].map((k) => gap(f, 0, k, M[k]!, k === 0 ? 0.5 : 0.1)), flex: [flexOf(segDir(M, 0), segDir(M, 1), thumbNail.clone().transformDirection(M[0]!)), flexOf(segDir(M, 1), segDir(M, 2), thumbNail.clone().transformDirection(M[1]!))], cost: bc, tip: chains[0]![2]!.b.clone().applyMatrix4(M[2]!) };
}
const norm3 = (v: THREE.Vector3) => v.normalize(), grad = (f: F, p: THREE.Vector3) => { const e = 0.6; return new THREE.Vector3(f(p.x + e, p.y, p.z) - f(p.x - e, p.y, p.z), f(p.x, p.y + e, p.z) - f(p.x, p.y - e, p.z), f(p.x, p.y, p.z + e) - f(p.x, p.y, p.z - e)).normalize(); };

const L = 0.93; void L;
/** Fingers straight along the wood, clear of the trigger. */
const specs: Record<string, Spec> = {
  // right hand on the pistol grip, forefinger laid along the wood above the guard
  hold: { right: true, x: [0.36, -0.06, -0.93], y: [-0.93, 0.06, -0.36], palm: [60, -14, -2], at: [-15, -56, 82], press: true, loose: 1.2, knuckle: [-30, -30, 60], fingers: [{ at: [-22, -34, -30], lie: true }, null, null, null], thumb: [15, -24, 58] },
  fire: { right: true, base: 'hold', x: [0, 0, 0], y: [0, 0, 0], at: [0, 0, 0], fingers: [{ at: [2, -46, -9] }, null, null, null], thumb: [15, -22, 56] },
  holdA: { right: true, base: 'hold', x: [0, 0, 0], y: [0, 0, 0], at: [0, 0, 0], fingers: [{ at: [-22, -34, -30], lie: true }, null, null, null], thumb: [8, -10, 58] },
  // left hand under the fore-end
  fore: { x: [0.73, 0.5, -0.47], y: [0.47, -0.86, -0.2], palm: [72, -13, 2], at: [15, -39, -208], press: true, loose: 1.5, distal: true, seek: true, knuckle: [20, -47, -242], fingers: [{ max: [70, 86, 50] }, { max: [74, 86, 50] }, { max: [78, 86, 50] }, { max: [80, 84, 50] }], thumb: [-20, -13, -264], thumbFree: 3 },
  foreA: { base: 'fore', x: [0, 0, 0], y: [0, 0, 0], at: [0, 0, 0], thumb: [-24, -16, -242] },
  foreB: { base: 'fore', x: [0, 0, 0], y: [0, 0, 0], at: [0, 0, 0], thumb: [-22, -8, -276] },
  // left hand round the magazine, from below
  mag: { x: [0.55, 0.66, -0.5], y: [0, -0.6, -0.8], palm: [62, -17, 2], at: [-3, -50, -80], press: true, thumb: [-16, -36, -84] },
  // finger tips on the engraved side, hand coming over from the left
  trace: { x: [0.68, 0.32, 0.66], y: [-0.62, 0.72, 0.3], palm: [165, -14, 26], at: [-22, 0, -84], fingers: [{ at: [-16, 1, -62], lie: true }, { at: [-17, 0, -84] }, { at: [-19, -3, -104] }, { at: [-22, -8, -122] }], thumbFree: 2 },
  // finger pads on the front lens
  wipe: { x: [0.5, 0.72, 0.48], y: [-0.25, 0.45, -0.86], palm: [158, -20, 12], at: [2, SCOPE_Y + 2, OBJECTIVE.z - 14], fingers: [{ at: [-5, SCOPE_Y + 6, OBJECTIVE.z - 9] }, { at: [8, SCOPE_Y + 3, OBJECTIVE.z - 9] }, { min: [2, 14, 8] }, { min: [4, 18, 10] }], thumbFree: 2 },
  wipeA: { base: 'wipe', shift: [-6, 7, 0], x: [0, 0, 0], y: [0, 0, 0], at: [0, 0, 0], fingers: [{ at: [-10, SCOPE_Y + 12, OBJECTIVE.z - 9] }, { at: [2, SCOPE_Y + 9, OBJECTIVE.z - 9] }, { min: [2, 14, 8] }, { min: [4, 18, 10] }], thumbFree: 2 },
  wipeB: { base: 'wipe', shift: [5, -9, 0], x: [0, 0, 0], y: [0, 0, 0], at: [0, 0, 0], fingers: [{ at: [0, SCOPE_Y - 4, OBJECTIVE.z - 9] }, { at: [12, SCOPE_Y - 7, OBJECTIVE.z - 9] }, { min: [2, 14, 8] }, { min: [4, 18, 10] }], thumbFree: 2 },
  // knob of the bolt between thumb and forefinger
  knob: { right: true, x: [0.42, 0.42, -0.8], y: [-0.8, 0.56, -0.12], palm: [92, -26, 12], at: [-KNOB[0] - 1, KNOB[1] - 2, KNOB[2] + 1], fingers: [{ at: [-KNOB[0] + 7, KNOB[1] - 5, KNOB[2] - 6], min: [20, 40, 18] }, { min: [38, 62, 30], max: [70, 96, 50] }, { min: [48, 70, 34], max: [78, 100, 52] }, { min: [54, 72, 34], max: [82, 100, 54] }], thumb: [-KNOB[0] - 2, KNOB[1] + 9, KNOB[2] + 4] },
};
const out: Record<string, { p: number[]; q: number[]; f: number[] }> = {}, hands: Record<string, THREE.Matrix4> = {};
const pick = process.argv.indexOf('--search'), search = pick > 0 ? process.argv[pick + 1]! : null, tries: [string, Spec][] = [];
if (search) { const s = specs[search]!, x0 = V3(s.x).normalize(), y0 = V3(s.y).addScaledVector(x0, -V3(s.y).dot(x0)).normalize(); for (const pitch of [0, 16, 32]) for (const yaw of [-16, 6]) for (const roll of [6]) for (const along of process.env.ALONG!.split(',').map(Number)) { const z0 = new THREE.Vector3().crossVectors(x0, y0), q = new THREE.Quaternion().setFromAxisAngle(y0, yaw * DEG).multiply(new THREE.Quaternion().setFromAxisAngle(z0, -pitch * DEG)).multiply(new THREE.Quaternion().setFromAxisAngle(x0, roll * DEG)); tries.push([`p${pitch} y${yaw} r${roll} x${along}`, { ...s, at: [along, s.at[1], s.at[2]], knuckle: [along + 6, +(process.env.KY ?? -44), -262], x: x0.clone().applyQuaternion(q).toArray() as V, y: y0.clone().applyQuaternion(q).toArray() as V, palm: s.palm! }]); } }
const scores: { n: string; c: number; t: string }[] = [], log = console.log; if (search) console.log = () => {};
for (const [name, s] of search ? tries : Object.entries(specs)) {
  const f: F = s.right ? (x, y, z) => touch(-x, y, z) : touch; let hand: THREE.Matrix4, press = 0;
  if (s.base) { hand = hands[s.base]!.clone(); if (s.shift) hand.premultiply(new THREE.Matrix4().makeTranslation(s.shift[0], s.shift[1], s.shift[2])); } else {
    const x = V3(s.x).normalize(), y = V3(s.y).addScaledVector(x, -V3(s.y).dot(x)).normalize(), z = new THREE.Vector3().crossVectors(x, y), q0 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)), palm = V3(s.palm!), at = V3(s.at);
    const build = (p: number[]) => { const q = q0.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(p[3]! * DEG, p[4]! * DEG, p[5]! * DEG))), t = at.clone().add(new THREE.Vector3(p[0], p[1], p[2])).sub(palm.clone().applyQuaternion(q)); return new THREE.Matrix4().compose(t, q, new THREE.Vector3(1, 1, 1)); };
    const kn = s.knuckle ? V3(s.knuckle) : null, free = s.loose ?? 1;
    let wide = 7; const cost = (p: number[]) => { const m = build(p); let c = 0; for (const { p: q, w } of palmPts) { tmp.set(...q).applyMatrix4(m); const d = f(tmp.x, tmp.y, tmp.z); const soft = w < 1 ? -4.5 : q[0] < 64 && q[2] < -10 ? -4 : -2.2; c += d < soft ? (d - soft) ** 2 * 3 : w * 9 * (s.distal ? clamp((q[0] - 34) / 26, 0.12, 1) * (q[2] > -26 ? 1 : 0.5) : 1) * (1 - Math.exp(-((Math.max(0, d + 1.2) / wide) ** 2))); } if (kn) c += tmp.set(...fingers[0]!.j[0]).applyMatrix4(m).distanceToSquared(kn) * (s.distal ? 0.5 : 0.06); return c + ((p[0]! ** 2 + p[1]! ** 2 + p[2]! ** 2) * 0.02 + (p[3]! ** 2 + p[4]! ** 2 + p[5]! ** 2) * 0.09) / free; };
    let p = [0, 0, 0, 0, 0, 0]; if (s.press) for (wide of s.seek ? [24, 14, 7] : [7]) { let c = cost(p), h = 6; while (h > 0.1) { let hit = false; for (let i = 0; i < 6; i++) for (const d of [h, -h]) { const t = [...p]; t[i]! += d; const k = cost(t); if (k < c) { c = k; p = t; hit = true; } } if (!hit) h *= 0.55; } }
    hand = hands[name] = build(p); press = cost(p); console.log(name.padEnd(6), 'palm moved', p.map((v) => v.toFixed(1)).join(' '), ' touching', palmPts.filter(({ p: q }) => { tmp.set(...q).applyMatrix4(hand); return Math.abs(f(tmp.x, tmp.y, tmp.z) + 1) < 2.2; }).length, 'of', palmPts.length, 'deepest', Math.min(...palmPts.map(({ p: q }) => { tmp.set(...q).applyMatrix4(hand); return f(tmp.x, tmp.y, tmp.z); })).toFixed(1));
  }
  prev = null; const th = solveThumb(f, hand, s.thumb, s.thumbFree), fi = fingers.map((_, i) => solveFinger(f, i, hand, s.fingers?.[i] ?? null)), P = new THREE.Vector3(), Q = new THREE.Quaternion(); hand.decompose(P, Q, tmp.clone());
  if (search) { const e = new THREE.Vector3(), X = e.setFromMatrixColumn(hand, 0).toArray().map((v) => +v.toFixed(2)), Y = e.setFromMatrixColumn(hand, 1).toArray().map((v) => +v.toFixed(2)); scores.push({ n: name, c: press * 0.5 + th.cost + 2 * fi.reduce((q, r) => q + r.cost, 0), t: `palm ${press.toFixed(0)} thumb ${th.cost.toFixed(0)} fingers ${fi.map((r) => r.cost.toFixed(0)).join(' ')} x ${X} y ${Y} | ${fi.map((r) => r.ang.map((v) => v.toFixed(0)).join('/') + '(' + r.gaps.map((v) => v.toFixed(0)).join(' ') + ')').join(' ')} thumb ${th.gaps.map((v) => v.toFixed(0)).join(' ')}` }); continue; }
  console.log('  ', name, 'thumb', th.p.map((v) => v.toFixed(0)).join(' '), 'bends', th.flex.map((v) => v.toFixed(0)).join('/'), 'gap', th.gaps.map((v) => v.toFixed(1)).join(' '), '| fingers', fi.map((r) => `${r.spread.toFixed(0)}|${r.ang.map((v) => v.toFixed(0)).join('/')} (${r.gaps.map((v) => v.toFixed(1)).join(' ')})`).join('  '));
  out[name] = { p: P.toArray().map((v) => +(v * 0.001).toFixed(6)), q: Q.toArray().map((v) => +v.toFixed(5)), f: [...th.q, ...fi.flatMap((r) => r.q)].flatMap((q) => q.toArray().map((v) => +v.toFixed(4))) };
}
void clamp; void relaxed; if (search) { scores.sort((q, r) => q.c - r.c).slice(0, 8).forEach((r) => log(r.c.toFixed(0), r.n, r.t)); process.exit(0); }
writeFileSync(resolve(import.meta.dirname, 'gripData.ts'), `/** Generated by solveGrips.ts. p, q: hand in rifle space (metres; mirrored in x for right hands); f: joint rotations, thumb first. */\nexport const GRIPS = {\n${Object.entries(out).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join('\n')}\n} as const;\nexport type GripName = keyof typeof GRIPS;\n`);
