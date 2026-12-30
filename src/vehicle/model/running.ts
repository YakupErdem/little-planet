/** Frame, transaxle, hitch, front axle, spindles and steering linkage. */
import * as THREE from 'three/webgpu';
import { MOWER } from '../spec.ts';
import { Bin, C, V, bracket, extrude, grid, lerp, merge, orient, pipe, poly, range, roundedBox, rrect, smooth, tint, tube, turned, type P3 } from './kit.ts';
import { PAN_Y } from './body.ts';

const BLK = tint(C.enamelBlack, 1), RED = tint(C.red, 1), FZ = MOWER.frontAxleZ, RZ = MOWER.rearAxleZ, FY = MOWER.front.radius, RY = MOWER.rear.radius;
/** Kingpin position relative to the wheel centre plane; the spindle group pivots here. */
export const KINGPIN_X = 0.262;
export const PIVOT_Y = 0.262;
export function buildFrame(b: Bin) {
  // C-section rails, flanges outwards, with punched holes
  for (const s of [-1, 1]) {
    const web = poly([[0.905, 0.302], [0.905, 0.352], [0.88, 0.366], [-0.84, 0.366], [-0.84, 0.3], [-0.5, 0.288], [0.55, 0.288], [0.6, 0.29], [0.86, 0.29]]);
    for (const [x, y, r] of [[0.84, 0.33, 0.007], [0.52, 0.33, 0.013], [0.42, 0.33, 0.007], [-0.02, 0.328, 0.01], [-0.3, 0.328, 0.013], [-0.42, 0.328, 0.007], [-0.74, 0.33, 0.01]] as const) { const h = new THREE.Path(); h.absarc(x, y, r, 0, 6.283, true); web.holes.push(h); }
    b.add('paint', extrude(web, 0.0045, 0.0009, 1, 6).rotateY(Math.PI / 2).translate(s * 0.118, 0, 0), BLK, { dirt: 0.55 });
    for (const y of [0.3655, 0.2905]) b.add('paint', extrude(rrect(0.034, 1.62, 0.002), 0.0042, 0.001, 1, 2).rotateX(-Math.PI / 2).translate(s * 0.134, y, -0.01), BLK, { dirt: 0.65 });
    for (const z of [-0.79, -0.5, -0.36, 0.33, 0.55]) b.bolt('hex', [s * 0.1205, 0.342, z], [s, 0, 0], 0.014, { rust: 0.7 });
  }
  // cast nose with a flat push bar bolted across it
  const bar = new THREE.Shape(); bar.moveTo(-0.2, -0.024); bar.lineTo(0.2, -0.024); bar.quadraticCurveTo(0.226, -0.022, 0.226, 0); bar.quadraticCurveTo(0.226, 0.022, 0.2, 0.024); bar.lineTo(-0.2, 0.024); bar.quadraticCurveTo(-0.226, 0.022, -0.226, 0); bar.quadraticCurveTo(-0.226, -0.022, -0.2, -0.024);
  const bg = extrude(bar, 0.009, 0.0028, 2, 8);
  b.add('paint', bg.translate(0, 0.336, -0.9395), RED, { dirt: 0.25, wear: 1.15 });
  b.add('paint', roundedBox(0.25, 0.082, 0.05, 0.011, 3).translate(0, 0.336, -0.91), BLK, { dirt: 0.5 });
  for (const s of [-1, 1]) b.bolt('hex', [s * 0.088, 0.336, -0.9438], [0, 0, -1], 0.018, { rust: 0.65 });
  b.add('paint', pipe([[-0.032, 0.328, -0.938], [-0.031, 0.324, -0.962], [0, 0.321, -0.976], [0.031, 0.324, -0.962], [0.032, 0.328, -0.938]], 0.0052, 22, 10), RED, { flat: true, fn: (_p, _n, a) => { a[0] = 0.75; } });
  // cross members
  for (const [z, y] of [[-0.86, 0.33], [-0.3, 0.33], [0.29, 0.33]] as const) b.add('paint', bracket([[z - 0.02, y - 0.026], [z - 0.02, y + 0.026], [z + 0.02, y + 0.026], [z + 0.02, y - 0.026]], 0.232, 0.004, 0.006), BLK, { dirt: 0.7 });
  // axle saddle
  for (const z of [-0.036, 0.036]) b.add('paint', extrude(poly([[-0.05, 0.236], [0.05, 0.236], [0.075, 0.3], [0.112, 0.3], [0.112, 0.35], [-0.112, 0.35], [-0.112, 0.3], [-0.075, 0.3]]), 0.006, 0.0014, 1).translate(0, 0, FZ + z), BLK, { dirt: 0.65 });
  b.bolt('hex', [0, PIVOT_Y, FZ - 0.0395], [0, 0, -1], 0.024, { rust: 0.7 });
  // transaxle: finned gear case, axle tubes, brake drum, filler plug
  const G0 = tint(C.iron, 0.62), gd = { w: 0.45, dirt: 0.85 };
  b.add('metal', merge([roundedBox(0.15, 0.17, 0.2, 0.034, 4).translate(0, 0.262, RZ), roundedBox(0.11, 0.1, 0.14, 0.026, 3).translate(0.0, 0.3, RZ - 0.13)]), G0, gd);
  for (let i = 0; i < 5; i++) b.add('metal', roundedBox(0.156 - i * 0.002, 0.0045, 0.16, 0.0018, 1).translate(0, 0.21 + i * 0.026, RZ), G0, gd);
  b.add('metal', merge([-1, 1].map((s) => turned([[0.043, 0.074], [0.046, 0.085], [0.034, 0.094], [0.0275, 0.11], [0.0275, 0.172], [0.036, 0.176], [0.036, 0.188], [0.02, 0.19]], 26, 0.5).rotateZ(-Math.PI / 2 * s).translate(0, RY, RZ))), G0, gd);
  b.add('metal', turned([[0, 0.03], [0.05, 0.03], [0.054, 0.026], [0.054, 0], [0.05, -0.002]], 32, 0.5).rotateZ(Math.PI / 2).translate(-0.082, 0.315, RZ - 0.12), tint(C.iron, 0.5), { w: 0.7, dirt: 0.5 });
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.3; b.bolt('hex', [Math.cos(a) * 0.055, 0.262 + Math.sin(a) * 0.062, RZ + 0.1005], [0, 0, 1], 0.012, { rust: 0.6 }); }
  // hitch plate with wear-ovalled pin holes, braced to the pan
  const h = new THREE.Shape(); h.moveTo(-0.1, -0.075); h.lineTo(0.1, -0.075); h.lineTo(0.1, -0.02); h.bezierCurveTo(0.098, 0.03, 0.05, 0.062, 0.03, 0.066); h.lineTo(-0.03, 0.066); h.bezierCurveTo(-0.05, 0.062, -0.098, 0.03, -0.1, -0.02); h.lineTo(-0.1, -0.075);
  for (const [x, y, rx, ry] of [[0, 0.038, 0.0105, 0.0128], [-0.045, 0.012, 0.0075, 0.0075], [0.045, 0.012, 0.0075, 0.0075]] as const) { const e = new THREE.Path(); e.absellipse(x, y, rx, ry, 0, 6.283, true, 0); h.holes.push(e); }
  b.add('paint', extrude(h, 0.0085, 0.0018, 2, 14).rotateX(Math.PI / 2).translate(0, 0.292, 0.9), BLK, { dirt: 0.35, wear: 1.3 });
  for (const s of [-1, 1]) { b.add('paint', extrude(rrect(0.024, 0.13, 0.008), 0.0048, 0.001, 1, 5).rotateX(0.62).translate(s * 0.078, 0.342, 0.878), BLK, { dirt: 0.4 }); b.bolt('hex', [s * 0.07, 0.2965, 0.86], [0, 1, 0], 0.014, { rust: 0.75 }); }
  // pan stays
  for (const s of [-1, 1]) b.add('paint', bracket([[0.42, 0.367], [0.46, 0.367], [0.47, PAN_Y - 0.006], [0.52, PAN_Y - 0.006]].map(([a, c]) => [a!, c!] as const), 0.03, 0.004, 0.006).translate(s * 0.16, 0, 0), BLK, { dirt: 0.5 });
  // steering box under the cowl and the pedal cross shaft
  b.add('metal', roundedBox(0.07, 0.075, 0.09, 0.013, 3).rotateX(-0.6).translate(0, 0.4, -0.335), tint(C.iron, 0.6), { w: 0.4, dirt: 0.7 });
  b.add('metal', tube([new THREE.Vector3(-0.33, 0.266, -0.14), new THREE.Vector3(0.33, 0.266, -0.14)], 0.0082, 14), tint(C.steel, 0.45), { flat: true, w: 0.55, dirt: 0.5 });
  // battery with cables on the left, ahead of the firewall
  void lerp; void grid; void smooth;
}

/** Axle beam in pivot space (origin at the pivot pin, X along the beam). */
export function buildAxle(b: Bin) {
  const top: P3[] = [], N = 26, yc = (x: number) => -0.012 * smooth(0.06, 0.2, Math.abs(x)) + 0.004 * Math.cos(x * 6), hh = (x: number) => 0.026 - 0.008 * smooth(0.04, 0.2, Math.abs(x)); void top;
  const s = new THREE.Shape(), X = range(N, -KINGPIN_X + 0.012, KINGPIN_X - 0.012); X.forEach((x, i) => { if (i) s.lineTo(x, yc(x) + hh(x)); else s.moveTo(x, yc(x) + hh(x)); }); [...X].reverse().forEach((x) => s.lineTo(x, yc(x) - hh(x)));
  const web = new THREE.Shape(); X.forEach((x, i) => { const y = yc(x) + hh(x) - 0.007; if (i) web.lineTo(x, y); else web.moveTo(x, y); }); [...X].reverse().forEach((x) => web.lineTo(x, yc(x) - hh(x) + 0.007));
  b.add('paint', extrude(s, 0.014, 0.002, 1, 2), BLK, { dirt: 0.6 });
  for (const sg of [-1, 1]) { const rail = X.map((x) => new THREE.Vector3(x, yc(x) + sg * (hh(x) - 0.0035), 0)); b.add('paint', tube(rail, 0.0225, 4, false, true, 0.25, new THREE.Vector3(0, 0, 1)), BLK, { dirt: 0.6 }); }
  b.add('paint', turned([[0.013, -0.031], [0.03, -0.031], [0.032, -0.028], [0.032, 0.028], [0.03, 0.031], [0.013, 0.031]], 28, 0.5).rotateX(Math.PI / 2), BLK, { dirt: 0.5 });
  for (const k of [-1, 1]) { b.add('paint', turned([[0.0125, -0.05], [0.0215, -0.05], [0.0235, -0.047], [0.0235, 0.043], [0.0215, 0.046], [0.0125, 0.046]], 26, 0.5).translate(k * KINGPIN_X, FY + 0.05 - PIVOT_Y - 0.0, 0), BLK, { dirt: 0.55 });
    b.add('metal', orient(turned([[0.0045, 0], [0.0045, 0.004], [0.003, 0.0055], [0.0024, 0.008], [0.0032, 0.0095], [0.0022, 0.0115], [0, 0.0118]], 10, 0.4), [k * KINGPIN_X, FY + 0.055 - PIVOT_Y, -0.0232], [0, 0.2, -1]), tint(C.brass, 0.35), { w: 0.2, dirt: 0.5 }); }
  void web;
}
/** Spindle in wheel-carrier space: origin at the kingpin on the axle line (wheel centre height). side -1 left, +1 right. */
export const ARM = { x: -0.018, y: -0.012, z: 0.105 };
export function buildSpindle(b: Bin, s: number) {
  const M0 = tint(C.steel, 0.5);
  b.add('metal', merge([tube([new THREE.Vector3(0, -0.012, 0), new THREE.Vector3(0, 0.116, 0)], 0.0115, 18), turned([[0, -0.018], [0.02, -0.018], [0.023, -0.014], [0.023, -0.003], [0.02, -0.0005], [0, 0]], 24, 0.5).translate(0, 0, 0), tube([new THREE.Vector3(-s * 0.004, 0, 0), new THREE.Vector3(s * 0.1, 0, 0)], 0.012, 18)]), M0, { w: 0.65, dirt: 0.6, flat: false });
  b.bolt('hex', [0, 0.1165, 0], [0, 1, 0], 0.017, { rust: 0.7, bleed: 0 });
  // steering arm reaching back to the tie rod
  b.add('paint', extrude((() => { const h = new THREE.Shape(); h.moveTo(-0.017, -0.012); h.quadraticCurveTo(0, -0.022, 0.017, -0.012); h.lineTo(0.0105 + s * ARM.x, ARM.z); h.quadraticCurveTo(s * ARM.x, ARM.z + 0.016, -0.0105 + s * ARM.x, ARM.z); h.closePath(); return h; })(), 0.0085, 0.0018, 2, 8).rotateX(Math.PI / 2).translate(0, ARM.y, 0), BLK, { dirt: 0.5 });
  b.bolt('hex', [s * ARM.x, ARM.y + 0.0045, ARM.z], [0, 1, 0], 0.012, { rust: 0.6, bleed: 0 });
}
/** Unit-length rod along +X from the origin with ball ends; scaled only in translation by the poser (length is fixed at build). */
export function buildRod(b: Bin, len: number, r: number) {
  const end = (x: number) => [turned([[0, -0.0125], [0.0085, -0.0115], [0.0118, -0.006], [0.0125, 0], [0.0118, 0.006], [0.0085, 0.0115], [0, 0.0125]], 18, 0).translate(x, 0, 0), tube([new THREE.Vector3(x + Math.sign(len / 2 - x) * 0.008, 0, 0), new THREE.Vector3(x + Math.sign(len / 2 - x) * 0.042, 0, 0)], r * 1.35, 6)];
  b.add('metal', merge([tube([new THREE.Vector3(0.03, 0, 0), new THREE.Vector3(len - 0.03, 0, 0)], r, 12), ...end(0), ...end(len)]), tint(C.steel, 0.42), { w: 0.55, dirt: 0.45 });
}
void V;
