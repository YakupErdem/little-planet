/** Twin-blade cutting deck: stamped shell, spindles and belt drive, hinged chute, anti-scalp wheels, hangers, blades. */
import * as THREE from 'three/webgpu';
import { MOWER } from '../spec.ts';
import { Bin, C, V, bracket, clamp, decal, extrude, grid, lerp, merge, pipe, poly, range, rrect, smooth, thicken, tint, tube, turned, type P3 } from './kit.ts';

const D = MOWER.deck, CZ = D.center[2], RED = tint(C.red, 1), BLK = tint(C.enamelBlack, 1);
export const SPINDLE_X = 0.248;
const TOP = 0.148, SKIRT = 0.056, LOBE = 0.268;
/** Plan outline, polar around each lobe centre: two overlapping circles with a filled waist, a flat front lip and a chute shoulder. */
function outline(a: number): { x: number; z: number; sx: number } {
  // support of two discs, softened at the waist
  const c = Math.cos(a), s = Math.sin(a), sx = SPINDLE_X * clamp(c * 3.2, -1, 1), waist = 0.024 * Math.exp(-((c / 0.24) ** 2)), r = LOBE - (s < 0 ? waist * 0.6 : waist) + 0.03 * Math.exp(-(((a - 0.25) / 0.3) ** 2));
  let x = sx + c * r, z = s * (r + 0.02); x = clamp(x, -D.halfWidth + 0.002, D.halfWidth - 0.002); return { x, z: z + CZ, sx };
}
const CHUTE = { a0: -0.065, a1: 0.55 };
/** Shell height at a plan point, k = 0 centre line .. 1 edge. */
export function deckTop(x: number, z: number): number {
  const d = Math.min(Math.hypot(x - SPINDLE_X, z - CZ), Math.hypot(x + SPINDLE_X, z - CZ));
  return TOP + 0.02 * smooth(0.155, 0.125, d) + 0.004 * Math.exp(-(((d - 0.2) / 0.012) ** 2)) - 0.0025 * Math.exp(-(((x + 0.33) / 0.05) ** 2 + ((z - 0.14) / 0.05) ** 2));
}
export function buildDeck(b: Bin) {
  const NA = 96, as = range(NA, -Math.PI, Math.PI), rows = [0, 0.3, 0.45, 0.5, 0.56, 0.66, 0.74, 0.82, 0.94];
  const P = (i: number, k: number): P3 => {
    const o = outline(as[i]!), rr = 0.024;
    if (k <= 0.94) { const x = lerp(o.sx, o.x, k * (1 - rr / LOBE) / 0.94), z = lerp(CZ, o.z, k * (1 - rr / LOBE) / 0.94); return [x, deckTop(x, z), z]; }
    const nx = o.x - o.sx, nz = o.z - CZ, l = Math.hypot(nx, nz) || 1, bx = o.x - (nx / l) * rr, bz = o.z - (nz / l) * rr;
    if (k <= 2) { const t = (k - 0.94) / 1.06 * Math.PI / 2; return [bx + (nx / l) * rr * Math.sin(t), TOP - rr * (1 - Math.cos(t)), bz + (nz / l) * rr * Math.sin(t)]; }
    const q = k - 2, y = lerp(TOP - rr, SKIRT, q), fl = 0.003 * q; return [o.x + (nx / l) * fl, y, o.z + (nz / l) * fl];
  };
  const ks = [...rows, 1.25, 1.5, 1.75, 2, 2.3, 2.7, 3], open = (i: number, k: number) => { const a = as[Math.floor(i)]!; return k > 2.05 && k < 3 && a > CHUTE.a0 && a < CHUTE.a1; };
  const mudFn = (p: THREE.Vector3, n: THREE.Vector3, a: [number, number, number, number]) => { a[1] = clamp(Math.max(a[1], 0.4) + 0.5 * smooth(0.11, 0.06, p.y)); a[0] = Math.max(a[0], 0.55 * smooth(0.066, 0.056, p.y)); if (n.y < -0.4) a[1] = 1; };
  b.add('paint', thicken(grid((i, k) => P(Math.round(i), k), range(NA, 0, NA), ks, { skip: open, flip: true }), 0.0024), RED, { fn: mudFn });
  b.add('paint', tube(range(NA).slice(0, -1).map((t) => V(P(Math.round(t * NA), 3))), 0.0042, 6, true), RED, { flat: true, fn: (_p, _n, a) => { a[0] = 0.72; a[1] = 0.5; a[3] = 0.4; } });
  // discharge chute: pressed throat, hinged flap with spring and rod
  const cz = D.chute[2], T = (t: number, v: number): P3 => { const x = lerp(0.505, 0.6, t), hw = lerp(0.092, 0.104, t); return [x, 0, cz + v * hw]; };
  b.add('paint', thicken(grid((t, k) => { const p = T(t, k < 0.25 ? -1 : k > 0.75 ? 1 : (k - 0.5) * 4), y = lerp(0.133, 0.122, t); return [p[0], k < 0.25 ? lerp(0.064, y, k * 4) : k > 0.75 ? lerp(y, 0.064, (k - 0.75) * 4) : y, p[2]]; }, range(6), [0, 0.08, 0.16, 0.235, 0.25, 0.32, 0.41, 0.5, 0.59, 0.68, 0.75, 0.765, 0.84, 0.92, 1], { flip: false }), 0.002), RED, { fn: mudFn });
  const F = (x: number, z: number): P3 => { const t = (x - 0.572) / 0.118; return [x, 0.1295 - 0.032 * t ** 1.5 * 1.15 - 0.006 * smooth(0.8, 1, Math.abs(z - cz) / 0.115), z]; };
  b.add('paint', thicken(grid((x, z) => F(x, z), [0.572, 0.578, 0.59, 0.61, 0.63, 0.65, 0.67, 0.683, 0.69], range(16, cz - 0.115, cz + 0.115), { flip: true }), 0.0022), RED, { fn: (p, n, a) => { mudFn(p, n, a); a[0] = Math.max(a[0], 0.55 * smooth(0.675, 0.69, p.x)); } });
  b.add('metal', tube([new THREE.Vector3(0.571, 0.1345, cz - 0.128), new THREE.Vector3(0.571, 0.1345, cz + 0.128)], 0.0036, 10), tint(C.steel, 0.42), { flat: true, w: 0.7 });
  b.add('metal', tube(range(77).map((t) => { const a = t * 11 * 6.283; return new THREE.Vector3(0.571 + Math.cos(a) * 0.0066, 0.1345 + Math.sin(a) * 0.0066, cz - 0.05 + t * 0.05); }), 0.0011, 6), tint(C.steel, 0.4), { flat: true, w: 0.55 });
  for (const z of [-0.09, 0.09]) b.add('metal', turned([[0.0035, -0.013], [0.0072, -0.013], [0.0072, 0.013], [0.0035, 0.013]], 14, 0.5).rotateX(Math.PI / 2).translate(0.571, 0.1345, cz + z), tint(C.iron, 0.6), { w: 0.7 });
  b.add('print', decal('danger', (u, v) => { const p = F(lerp(0.665, 0.598, v), lerp(cz + 0.066, cz - 0.066, u)); return [p[0], p[1] + 0.0008, p[2]]; }, 6, 5), tint([1, 1, 1], 1), { flat: true, w: 0.9 });
  b.add('print', decal('oil', (u, v) => { const x = lerp(-0.47, -0.37, u), z = lerp(0.055, 0.005, v); return [x, deckTop(x, z) + 0.0009, z]; }, 6, 4), tint([1, 1, 1], 1), { flat: true, w: 1 });
  // spindles, pulleys, belt
  for (const s of [-1, 1]) {
    const x = s * SPINDLE_X, y = TOP + 0.02, at0 = (g: THREE.BufferGeometry) => g.translate(x, y, CZ);
    b.add('metal', at0(turned([[0, 0.012], [0.058, 0.012], [0.062, 0.009], [0.064, 0], [0.064, -0.001]], 28, 0.5)), tint(C.iron, 0.6), { w: 0.55, dirt: 0.7 });
    b.add('metal', at0(turned([[0.02, 0.012], [0.032, 0.013], [0.03, 0.03], [0.026, 0.034], [0.014, 0.034]], 24, 0.5)), tint(C.iron, 0.58), { w: 0.5, dirt: 0.8 });
    b.add('metal', at0(turned([[0.013, 0.036], [0.03, 0.038], [0.052, 0.036], [0.0655, 0.0345], [0.0665, 0.0358], [0.0535, 0.0425], [0.0535, 0.0465], [0.0665, 0.0532], [0.0655, 0.0545], [0.05, 0.053], [0.032, 0.0465], [0.02, 0.0475], [0.013, 0.0495]], 30, 0.5)), tint(C.zinc, 0.42), { w: 0.45, dirt: 0.35 });
    b.bolt('hex', [x, y + 0.05, CZ], [0, 1, 0], 0.021, { rust: 0.6, bleed: 0 });
    for (let i = 0; i < 4; i++) { const a = 0.6 + (i * Math.PI) / 2; b.bolt('hex', [x + Math.cos(a) * 0.05, y + 0.012, CZ + Math.sin(a) * 0.05], [0, 1, 0], 0.012, { rust: 0.8, bleed: 0.7 }); }
  }
  // idler and belt loop
  const ID: P3 = [0.03, 0, CZ - 0.085], by = TOP + 0.02 + 0.0445;
  b.add('metal', turned([[0.006, 0.034], [0.03, 0.034], [0.038, 0.0335], [0.039, 0.035], [0.034, 0.039], [0.034, 0.05], [0.039, 0.054], [0.038, 0.0555], [0.006, 0.0555]], 30, 0.5).translate(ID[0], TOP + 0.02, ID[2]), tint(C.zinc, 0.4), { w: 0.5, dirt: 0.4 }); b.bolt('hex', [ID[0], TOP + 0.0757, ID[2]], [0, 1, 0], 0.014, { bleed: 0 });
  b.add('paint', extrude(rrect(0.2, 0.032, 0.014), 0.005, 0.0012, 1, 6).rotateX(-Math.PI / 2).rotateY(0.5).translate(-0.045, TOP + 0.047, CZ - 0.045), BLK, { dirt: 0.6 });
  { const pts: P3[] = [], r = 0.057; for (let i = 0; i <= 14; i++) { const a = Math.PI / 2 - (i / 14) * Math.PI; pts.push([SPINDLE_X + Math.cos(a) * r, by, CZ + Math.sin(a) * r]); } for (let i = 1; i < 5; i++) pts.push([lerp(SPINDLE_X, ID[0] + 0.03, i / 5), by, lerp(CZ - r, ID[2] + 0.036, i / 5)]); for (let i = 0; i <= 6; i++) { const a = 1.1 + (i / 6) * 0.95; pts.push([ID[0] + Math.cos(a) * 0.036, by, ID[2] + Math.sin(a) * 0.036]); } for (let i = 1; i < 5; i++) pts.push([lerp(ID[0] - 0.03, -SPINDLE_X, i / 5), by, lerp(ID[2] + 0.036, CZ - r, i / 5)]); for (let i = 0; i <= 14; i++) { const a = -Math.PI / 2 - (i / 14) * Math.PI; pts.push([-SPINDLE_X + Math.cos(a) * r, by, CZ + Math.sin(a) * r]); } for (let i = 1; i < 10; i++) pts.push([lerp(-SPINDLE_X, SPINDLE_X, i / 10), by, CZ + r]);
    b.add('matte', tube(pts.map(V), 0.0068, 8, true, true, 1.0, new THREE.Vector3(0, 1, 0)), tint(C.belt, 0.75), { flat: true, dirt: 0.3 }); }
  // anti-scalp wheels: front corners and rear, on forked brackets
  for (const [x, z, s] of [[-0.42, -0.31, -1], [0.42, -0.31, 1], [-0.3, 0.292, -1], [0.3, 0.292, 1]] as const) {
    b.add('matte', turned([[0.009, -0.021], [0.024, -0.021], [0.037, -0.0185], [0.0425, -0.0135], [0.044, -0.006], [0.044, 0.006], [0.0425, 0.0135], [0.037, 0.0185], [0.024, 0.021], [0.009, 0.021]], 22, 0.7).rotateZ(Math.PI / 2).translate(x, 0.058, z), tint([0.045, 0.043, 0.04], 0.75), { dirt: 0.6, wear: 0.8 });
    const f = z < 0 ? 1 : -1; b.add('paint', bracket([[z, 0.058], [z, 0.11], [z + f * 0.03, 0.135], [z + f * 0.07, 0.1535]].map(([a, c]) => [a!, c!] as const), 0.028, 0.0042, 0.01).translate(x + s * 0.03, 0, 0), BLK, { dirt: 0.55 });
    b.bolt('hex', [x + s * 0.0445, 0.058, z], [s, 0, 0], 0.014, { rust: 0.8, bleed: 0 }); b.add('metal', tube([new THREE.Vector3(x - 0.024, 0.058, z), new THREE.Vector3(x + 0.034, 0.058, z)], 0.0055, 10), tint(C.steel, 0.5), { flat: true, w: 0.7 });
    b.bolt('carriage', [x + s * 0.03, 0.1555, z + f * 0.063], [0, 1, 0], 0.012, { rust: 0.7, bleed: 0.6 });
  }
  // hangers up to the lift arms on the frame
  for (const s of [-1, 1]) for (const z of [-0.2, 0.17]) { const x = s * 0.165; b.add('paint', bracket([[z - 0.03, 0.152], [z, 0.152], [z, 0.215]].map(([a, c]) => [a!, c!] as const), 0.034, 0.004, 0.006).translate(x, 0, 0), BLK, { dirt: 0.5 }); b.bolt('hex', [x, 0.1545, z - 0.02], [0, 1, 0], 0.012, { rust: 0.8, bleed: 0.7 });
    b.add('metal', pipe([[x, 0.2, z + 0.006], [x, 0.26, z + 0.008], [x * 0.9, 0.31, z + 0.01]], 0.005, 8, 8), tint(C.steel, 0.5), { flat: true, w: 0.6 }); }
  void poly; void merge;
}
/** Blade pair in deck space, spun about their own spindles: local origin on the axis at blade height. */
export function buildBlade(b: Bin) {
  const L = 0.252, g = grid((x, w) => { const t = Math.abs(x) / L, tw = 0.0 + 0.011 * smooth(0.72, 1, t) * smooth(0.1, 1, x > 0 ? w : 1 - w); return [x, 0.0 + tw, (w - 0.5) * 0.052 * (1 - 0.1 * smooth(0.6, 1, t))]; }, range(28, -L, L), [0, 0.12, 0.5, 0.88, 1], { flip: true });
  b.add('metal', thicken(g, 0.004), tint(C.blade, 0.35), { w: 0.4, dirt: 0.3 });
  b.add('metal', turned([[0, -0.016], [0.011, -0.016], [0.0125, -0.013], [0.0125, -0.004], [0.022, -0.0035], [0.022, 0]], 6, 0.3), tint(C.steel, 0.5), { w: 0.6 });
  b.add('metal', turned([[0, 0.075], [0.0135, 0.075], [0.0135, 0]], 14, 0.4), tint(C.steel, 0.5), { w: 0.5 });
}
