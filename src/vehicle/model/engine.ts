/** Single-cylinder flathead under the hood. Seen through the gap below the hood sides, the louvres and from the front wheels. */
import * as THREE from 'three/webgpu';
import { MOWER } from '../spec.ts';
import { Bin, C, V, clamp, extrude, lerp, merge, orient, pipe, range, roundedBox, rrect, smooth, tint, tube, turned, type Geo, type P3 } from './kit.ts';

const TIP = MOWER.exhaustTip;
/** Pivot the whole block shivers about. */
export const ENGINE_PIVOT: P3 = [0, 0.42, -0.6];
const paintTint = (g: Geo, f: (p: THREE.Vector3) => readonly [number, number, number]) => { const t = g.attributes.tint!, p = new THREE.Vector3(); for (let i = 0; i < t.count; i++) { p.fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, i); t.setXYZ(i, ...f(p)); } };
/** Temper colours of steel: grey, straw, bronze, purple, blue, then dull scale nearest the port. */
const TEMPER = [[0.36, 0.34, 0.31], [0.42, 0.33, 0.17], [0.3, 0.17, 0.09], [0.17, 0.1, 0.13], [0.12, 0.14, 0.2], [0.13, 0.11, 0.1]] as const;
const temper = (t: number): [number, number, number] => { const x = clamp(t) * (TEMPER.length - 1), i = Math.min(TEMPER.length - 2, Math.floor(x)), k = x - i, a = TEMPER[i]!, b = TEMPER[i + 1]!; return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; };

export function buildEngine(b: Bin) {
  const G = tint([0.17, 0.165, 0.155], 0.6), oily = { w: 0.32, dirt: 0.75 };
  b.add('metal', merge([roundedBox(0.2, 0.05, 0.27, 0.012, 3).translate(0, 0.392, -0.59), roundedBox(0.168, 0.15, 0.2, 0.022, 3).translate(0, 0.48, -0.585), turned([[0.03, 0.09], [0.062, 0.09], [0.068, 0.084], [0.072, 0.0], [0.03, 0]], 30, 0.5).rotateX(-Math.PI / 2).translate(0, 0.49, -0.655)]), G, oily);
  for (const s of [-1, 1]) for (const z of [-0.7, -0.63, -0.55, -0.48]) b.bolt('hex', [s * 0.1005, 0.392, z], [s, 0, 0], 0.012, { rust: 0.5, bleed: 0 });
  // finned barrel and head: thin cast fins with softened corners, each slightly different
  for (let i = 0; i < 10; i++) { const y = 0.552 + i * 0.0125, w = i > 7 ? 0.152 : 0.136 + 0.004 * Math.sin(i * 2.1); b.add('metal', extrude(rrect(w, i > 7 ? 0.17 : 0.145, 0.026), 0.0036, 0.001, 1, 5).rotateX(-Math.PI / 2).translate(0, y, -0.6), G, { w: 0.35, dirt: 0.45 }); }
  b.add('metal', merge([turned([[0, 0.54], [0.05, 0.54], [0.05, 0.672], [0, 0.672]], 24, 0.5).translate(0, 0, -0.6), roundedBox(0.12, 0.024, 0.14, 0.008, 2).translate(0, 0.683, -0.6)]), G, oily);
  for (const [x, z] of [[-0.052, -0.655], [0.052, -0.655], [-0.052, -0.545], [0.052, -0.545], [0, -0.66]] as const) b.bolt('hex', [x, 0.695, z], [0, 1, 0], 0.014, { bleed: 0 });
  // spark plug and lead
  const pd: P3 = [-0.35, 1, 0.1]; b.add('metal', orient(turned([[0, 0.02], [0.0085, 0.02], [0.0085, 0.008], [0.0068, 0.006], [0.0068, 0]], 6, 0.3), [-0.025, 0.692, -0.6], pd), tint(C.zinc, 0.4), { w: 0.4 });
  b.add('matte', merge([orient(turned([[0, 0.052], [0.0066, 0.052], [0.0078, 0.049], [0.0078, 0.024], [0.0055, 0.02]], 14, 0), [-0.025, 0.692, -0.6], pd), pipe([[-0.042, 0.742, -0.594], [-0.07, 0.752, -0.61], [-0.105, 0.7, -0.68], [-0.095, 0.6, -0.72], [-0.07, 0.56, -0.735]], 0.0036, 26, 7)]), tint(C.rubber, 0.6), { flat: true, dirt: 0.4 });
  // blower shroud and rotating screen at the front
  const F = (g: Geo) => g.rotateX(-Math.PI / 2).translate(0, 0.49, -0.735);
  b.add('paint', F(turned([[0.02, 0.078], [0.07, 0.078], [0.076, 0.072], [0.106, 0.068], [0.114, 0.058], [0.116, 0.0], [0.112, -0.004]], 40, 0.5)), tint(C.enamelBlack, 1), { dirt: 0.4 });
  for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; b.add('metal', F(roundedBox(0.0035, 0.005, 0.042, 0.0012, 1).translate(0, 0.082, 0.045).rotateY(a)), tint(C.zinc, 0.45), { w: 0.4, dirt: 0.4 }); }
  b.add('metal', F(turned([[0, 0.092], [0.016, 0.092], [0.022, 0.088], [0.024, 0.079]], 20, 0.4)), tint(C.zinc, 0.4), { w: 0.4 });
  // carburettor, elbow and oil-bath air cleaner on the left
  b.add('metal', merge([pipe([[-0.05, 0.6, -0.6], [-0.09, 0.602, -0.6], [-0.115, 0.6, -0.59]], 0.016, 8, 14), roundedBox(0.045, 0.05, 0.05, 0.01, 3).translate(-0.118, 0.592, -0.585), turned([[0, -0.034], [0.018, -0.032], [0.022, -0.024], [0.022, 0], [0, 0]], 20, 0.4).translate(-0.118, 0.568, -0.585)]), tint(C.alu, 0.5), { w: 0.12, dirt: 0.6 });
  b.add('paint', turned([[0, 0.056], [0.012, 0.056], [0.02, 0.05], [0.05, 0.0485], [0.056, 0.044], [0.057, 0.036], [0.052, 0.034], [0.052, 0.004], [0.048, 0]], 36, 0.5).translate(-0.124, 0.618, -0.585), tint(C.enamelBlack, 1), { dirt: 0.35 });
  b.bolt('hex', [-0.124, 0.675, -0.585], [0, 1, 0], 0.012, { bleed: 0 });
  // belt-driven starter-generator slung low on the left, where the hood gap shows it
  const S = (g: Geo) => g.rotateX(-Math.PI / 2).translate(-0.165, 0.463, -0.52);
  b.add('paint', S(turned([[0, 0], [0.03, 0], [0.036, 0.004], [0.0375, 0.01], [0.0375, 0.155], [0.034, 0.163], [0.012, 0.166], [0, 0.166]], 30, 0.5)), tint(C.enamelBlack, 1), { dirt: 0.5 });
  for (const y of [0.012, 0.15]) b.add('metal', S(turned([[0.0372, y - 0.004], [0.0392, y - 0.003], [0.0392, y + 0.003], [0.0372, y + 0.004]], 30, 0.5)), tint(C.zinc, 0.5), { w: 0.6 });
  b.add('metal', S(turned([[0, 0.176], [0.03, 0.176], [0.034, 0.178], [0.026, 0.184], [0.034, 0.19], [0.03, 0.192], [0, 0.192]], 28, 0.5)), tint(C.steel, 0.4), { w: 0.4, dirt: 0.3 });
  for (const z of [-0.555, -0.64]) b.add('paint', extrude(rrect(0.09, 0.022, 0.008), 0.006, 0.0014, 1, 4).translate(-0.13, 0.428, z), tint(C.enamelBlack, 1), { dirt: 0.6 });
  // exhaust: port, manifold pipe, baffled muffler with rolled seams, tail pipe out under the hood edge
  const mx = 0.203, my = 0.453, ex: Geo[] = [
    pipe([[0.055, 0.605, -0.6], [0.1, 0.606, -0.6], [0.148, 0.59, -0.6], [0.176, 0.548, -0.605], [0.19, 0.505, -0.612], [mx - 0.003, my + 0.03, -0.622]], 0.0155, 22, 10),
    turned([[0, -0.1], [0.018, -0.1], [0.033, -0.096], [0.0415, -0.092], [0.0425, -0.0885], [0.0405, -0.086], [0.0402, -0.034], [0.0415, -0.031], [0.0402, -0.028], [0.0402, 0.028], [0.0415, 0.031], [0.0402, 0.034], [0.0405, 0.086], [0.0425, 0.0885], [0.0415, 0.092], [0.033, 0.096], [0.018, 0.1], [0, 0.1]], 28, 0).rotateX(-Math.PI / 2).translate(mx, my, -0.69),
  ];
  const tail: P3[] = [[mx, my, -0.782], [mx + 0.004, my - 0.001, -0.81], [mx + 0.02, my - 0.007, -0.838], [mx + 0.045, my - 0.022, -0.853], [TIP[0], TIP[1], TIP[2]]];
  const c = new THREE.CatmullRomCurve3(tail.map(V), false, 'centripetal').getSpacedPoints(22);
  ex.push(tube(c, 0.0138, 16, false, false)); const inn = tube(c.slice(14), 0.0122, 16, false, false), ix = inn.index!.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]!; ix[i + 1] = ix[i + 2]!; ix[i + 2] = t; } const nn = inn.attributes.normal!; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, -nn.getX(i), -nn.getY(i), -nn.getZ(i));
  const e0 = c[22]!, e1 = c[21]!, nd = e0.clone().sub(e1).normalize().toArray() as unknown as P3; ex.push(orient(turned([[0.0121, -0.0004], [0.0122, 0.0006], [0.0139, 0.0006], [0.014, -0.0006]], 20, 0.5), e0.toArray() as unknown as P3, nd));
  const g = b.add('metal', merge(ex), tint([0.3, 0.27, 0.24], 0.55), { w: 0.52, dirt: 0.12 });
  paintTint(g, (p) => temper(p.z > -0.625 && p.y > my + 0.043 ? 0.25 + 0.75 * smooth(0.2, 0.06, p.x) : p.z < -0.8 ? 0.1 + 0.5 * smooth(-0.8, -0.86, p.z) : 0.18 + 0.5 * Math.exp(-(((p.z + 0.62) / 0.04) ** 2)) * smooth(my - 0.03, my + 0.04, p.y)));
  const soot = b.add('metal', inn, tint([0.03, 0.028, 0.026], 0.95), { flat: true, dirt: 1, w: 0.2 }); void soot;
  for (const s of [-1, 1]) b.bolt('hex', [0.074, 0.605 + s * 0.028, -0.6], [1, 0, 0], 0.011, { rust: 0.9, bleed: 0 }); b.add('metal', extrude(rrect(0.036, 0.082, 0.014), 0.008, 0.0016, 1, 6).rotateY(Math.PI / 2).translate(0.07, 0.605, -0.6), tint(C.iron, 0.65), { w: 0.85, dirt: 0.3 });
  b.add('paint', extrude(rrect(0.05, 0.014, 0.004), 0.003, 0.0008, 1, 3).rotateX(Math.PI / 2).translate(mx - 0.05, my - 0.041, -0.69), tint(C.enamelBlack, 1), { dirt: 0.6 });
}
/** Wiring and hoses that bridge engine and chassis (static, on the chassis side). */
export function buildLoom(b: Bin) {
  const W = (p: P3[], r: number, col: readonly number[]) => b.add('matte', pipe(p, r, 30, 6), tint(col, 0.6), { flat: true, dirt: 0.45 });
  W([[-0.165, 0.5, -0.53], [-0.17, 0.53, -0.47], [-0.15, 0.55, -0.4], [-0.12, 0.6, -0.33], [-0.1, 0.63, -0.262]], 0.0042, C.rubber);
  W([[-0.16, 0.5, -0.54], [-0.182, 0.516, -0.46], [-0.17, 0.5, -0.39], [-0.13, 0.56, -0.32], [-0.09, 0.62, -0.262]], 0.0022, C.wireRed);
  W([[-0.17, 0.498, -0.55], [-0.188, 0.486, -0.47], [-0.176, 0.478, -0.38], [-0.14, 0.53, -0.3], [-0.08, 0.61, -0.262]], 0.002, C.wireYellow);
  W([[0.1, 0.74, -0.37], [0.09, 0.66, -0.4], [0.02, 0.57, -0.46], [-0.08, 0.545, -0.52], [-0.118, 0.56, -0.57]], 0.0048, [0.05, 0.042, 0.03]);
  // battery on its tray behind the engine, strapped down, terminals furred with sulphate
  const Z = -0.385; b.add('paint', roundedBox(0.225, 0.008, 0.155, 0.003, 1).translate(0, 0.372, Z), tint(C.enamelBlack, 1), { dirt: 0.8 });
  b.add('matte', merge([roundedBox(0.196, 0.13, 0.126, 0.006, 2).translate(0, 0.441, Z), roundedBox(0.202, 0.016, 0.132, 0.005, 2).translate(0, 0.51, Z), ...[-0.055, 0, 0.055].map((x) => turned([[0, 0.0095], [0.01, 0.0095], [0.0125, 0.0075], [0.0125, 0]], 14, 0.4).translate(x, 0.5175, Z + 0.02))]), tint([0.03, 0.029, 0.028], 0.5), { dirt: 0.55 });
  for (const s of [-1, 1]) { b.add('metal', turned([[0, 0.016], [0.0085, 0.016], [0.0095, 0], [0.013, 0], [0.013, -0.006]], 14, 0.4).translate(s * 0.075, 0.524, Z - 0.035), tint([0.42, 0.46, 0.44], 0.7), { w: 0.1, dirt: 0.2 }); b.add('metal', pipe([[s * 0.104, 0.374, Z], [s * 0.1045, 0.45, Z], [s * 0.1045, 0.515, Z], [s * 0.1, 0.5235, Z], [s * 0.05, 0.525, Z], [0, 0.525, Z]], 0.0024, 16, 6), tint(C.zinc, 0.5), { flat: true, w: 0.6 }); }
  W([[-0.075, 0.536, Z - 0.035], [-0.1, 0.545, Z - 0.05], [-0.14, 0.52, -0.47], [-0.15, 0.5, -0.5]], 0.0052, C.wireRed); W([[0.075, 0.536, Z - 0.035], [0.11, 0.53, Z - 0.02], [0.128, 0.46, Z + 0.01], [0.126, 0.38, Z + 0.02]], 0.0052, C.rubber);
  // tank under the hood below the filler
  b.add('paint', roundedBox(0.3, 0.12, 0.17, 0.03, 4).translate(0.0, 0.705, -0.355), tint(C.red, 1), { dirt: 0.4 });
  void range;
}
