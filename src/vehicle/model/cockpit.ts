/** Everything within an arm's length of the driver: steering wheel, column, instruments, switches, levers, pedals. */
import * as THREE from 'three/webgpu';
import { MOWER } from '../spec.ts';
import { Bin, C, V, clamp, decal, extrude, grid, lerp, merge, orient, pipe, poly, range, roundedBox, rrect, smooth, tint, tube, turned, type P3 } from './kit.ts';
import { DASH, dash } from './shapes.ts';

const ST = MOWER.steering, TILT = ST.tilt;
export const COL_DIR: P3 = [0, Math.cos(TILT), Math.sin(TILT)];
const along = (t: number): P3 => [0, ST.center[1] - COL_DIR[1] * t, ST.center[2] - COL_DIR[2] * t];
/** Dash-local placement: +Y of the part goes along the panel normal, +Z towards the panel bottom. */
const DM = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), V(DASH.nor), new THREE.Vector3(0, -DASH.dir[1], -DASH.dir[2]));
const onDash = (g: THREE.BufferGeometry, x: number, v: number, h = 0) => g.applyMatrix4(DM).translate(...dash(x, v, h));
export const GAUGES = [{ x: -0.093, v: 0.164 }, { x: 0.093, v: 0.164 }] as const;
export const dashQuat = new THREE.Quaternion().setFromRotationMatrix(DM);

/** Spoke directions in the rim plane: the side pair droops so both instruments stay readable. */
const SPOKES = [0.27, Math.PI - 0.27, Math.PI / 2];
/** Rim, spokes and hub in wheel-local space: origin at the rim centre, +Y the rim normal towards the driver, -Z the top of the wheel. */
export function buildSteeringWheel(b: Bin) {
  const R = ST.radius, r0 = ST.rimRadius, NG = 62, seg = NG * 4, pos: number[] = [], uv: number[] = [], idx: number[] = [], rad = 14;
  for (let i = 0; i <= seg; i++) for (let j = 0; j <= rad; j++) {
    const a = (i / seg) * Math.PI * 2, t = (j / rad) * Math.PI * 2, under = smooth(0.15, 0.85, Math.cos(t - 3.75)); // grooves sit on the under/inner side where the fingers wrap
    const gr = Math.pow(Math.abs(Math.sin((a * NG) / 2)), 0.7), spoke = Math.min(...SPOKES.map((q) => Math.abs(((a - q + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * R));
    const boss = 0.0022 * smooth(0.028, 0.012, spoke), seam = 0.00035 * smooth(0.12, 0.03, Math.abs(Math.sin(t))), r = r0 - 0.0021 * under * (1 - gr) + boss + seam;
    // t: 0 = outwards, PI/2 = up the normal
    const rr = R + Math.cos(t) * r; pos.push(Math.cos(a) * rr, Math.sin(t) * r * 1.04, Math.sin(a) * rr); uv.push(a * R, t * r0);
  }
  const w = rad + 1; for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) { const a = i * w + j; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // hands live at ten-to-two and at the lower left: polished there, chalky everywhere else
  b.add('matte', g, tint(C.bakelite, 0.42), { flat: true, rand: 0.3, fn: (p, n, a) => { const an = Math.atan2(p.x, -p.z), h = Math.max(Math.exp(-(((an - 0.95) / 0.42) ** 2)), Math.exp(-(((an + 0.95) / 0.45) ** 2)), 0.6 * Math.exp(-(((an + 2.4) / 0.4) ** 2))); a[3] = h; a[0] = 0.25; a[1] = 0.3 * smooth(0.2, -0.6, n.y) + 0.3 * (1 - h) * smooth(0.5, 1, n.y); } });
  // three pressed steel spokes, channel section with turned edges, dished down to the hub
  for (const q of SPOKES) {
    const c = Math.cos(q), s = Math.sin(q), P = (t: number, k: number): P3 => {
      const d = lerp(0.024, R - 0.006, t), hw = lerp(0.0125, 0.0078, smooth(0, 1, t)) * (1 + 0.25 * smooth(0.85, 1, t)), y = -0.022 + 0.021 * smooth(0.1, 0.98, t) ** 1.1;
      const [x, dy] = ([[-1, -0.0042], [-0.98, -0.0008], [-0.86, 0.0012], [-0.68, 0.0006], [-0.45, -0.0022], [0, -0.003], [0.45, -0.0022], [0.68, 0.0006], [0.86, 0.0012], [0.98, -0.0008], [1, -0.0042]] as const)[Math.round(k)]!;
      return [c * d - s * x * hw, y + dy, s * d + c * x * hw];
    };
    const sheet = grid((t, k) => P(t, k), range(12), range(10, 0, 10), { flip: true }), back = grid((t, k) => { const p = P(t, k); return [p[0], p[1] - 0.0016, p[2]]; }, range(12), range(10, 0, 10));
    b.add('metal', merge([sheet, back]), tint(C.zinc, 0.3), { w: 0.32, dirt: 0.1 });
  }
  b.add('metal', turned([[0, -0.056], [0.0125, -0.056], [0.0135, -0.053], [0.0135, -0.044], [0.019, -0.041], [0.0225, -0.034], [0.0265, -0.029], [0.03, -0.0255], [0.0305, -0.0215], [0.029, -0.0185], [0.0265, -0.0175], [0, -0.0175]], 36, 0.5), tint(C.iron, 0.5), { w: 0.3, dirt: 0.3 });
  b.add('matte', turned([[0.0262, -0.0185], [0.0262, -0.0135], [0.0252, -0.0115], [0.0222, -0.0098], [0.0212, -0.0098], [0.0204, -0.0106], [0, -0.0106]], 40, 0.5), tint(C.bakelite, 0.32), { w: 0.4 });
  b.add('print', decal('cap', (u, v) => [(u - 0.5) * 0.0385, -0.0102 + 0.0014 * (1 - ((u - 0.5) ** 2 + (v - 0.5) ** 2) * 3.9), -(v - 0.5) * 0.0385], 8, 8), tint([1, 1, 1], 1), { flat: true, w: 0.2, fn: (p, _n, a) => { void p; a[0] = 0; } });
}

export function buildColumn(b: Bin) {
  // steel shaft in a painted jacket, pinned hub, moulded bellows where it passes the panel
  b.add('metal', tube([V(along(0.05)), V(along(0.11))], 0.0098, 16), tint(C.steel, 0.32), { w: 0.25, flat: true, fn: (_p, _n, a) => { a[1] = 0.25; } });
  b.add('metal', orient(turned([[0.0098, 0], [0.0145, 0], [0.0158, 0.0015], [0.0158, 0.0105], [0.0145, 0.012], [0.0098, 0.012]], 24, 0.5), along(0.092), COL_DIR), tint(C.zinc, 0.4), { w: 0.4 });
  b.bolt('slot', [0.0155, along(0.086)[1], along(0.086)[2]], [1, 0, 0], 0.006);
  b.add('paint', tube([V(along(0.1)), V(along(0.225))], 0.0152, 20), tint(C.enamelBlack, 1), { flat: true, fn: (_p, _n, a) => { a[0] = 0.22; } });
  const prof: [number, number][] = []; for (let i = 0; i <= 44; i++) { const t = i / 44, fold = Math.sin(t * Math.PI * 2 * 5.5 + 0.6); prof.push([lerp(0.0385, 0.0185, t ** 0.8) + 0.0032 * fold * (1 - t * 0.35) * smooth(1, 0.94, t), lerp(0.004, 0.052, t)]); }
  prof.push([0.0162, 0.0525], [0.0154, 0.051]);
  b.add('matte', orient(turned([[0.046, -0.001], [0.0465, 0.0022], [0.045, 0.0036], [0.0395, 0.0042], ...prof], 24, 0), along(0.2168), COL_DIR), tint(C.rubber, 0.72), { flat: true, fn: (p, n, a) => { const d = V([p.x, p.y, p.z]).sub(V(along(0.2168))), h = d.dot(V(COL_DIR)); void h; a[1] = 0.2 + 0.55 * smooth(0.1, 0.8, n.y); a[0] = 0.3; } });
  for (let i = 0; i < 4; i++) { const a = 0.785 + (i * Math.PI) / 2; b.bolt('phillips', dash(Math.cos(a) * 0.0425, 0.1105 + Math.sin(a) * 0.0425 * 1.02, 0.0062), DASH.nor, 0.0075, { rust: 0.4 }); }
}

export function buildDash(b: Bin) {
  // black crinkle panel with a bright trim edge
  const pan = (g: number) => { const s = new THREE.Shape(), T = 0.2045 + g, B = 0.013 - g, wt = 0.178 + g, wb = 0.188 + g, r = 0.034; s.moveTo(-wb + 0.022, B); s.lineTo(wb - 0.022, B); s.quadraticCurveTo(wb, B, wb, B + 0.022); s.lineTo(wt + 0.004, T - r); s.quadraticCurveTo(wt, T, wt - r, T); s.lineTo(-wt + r, T); s.quadraticCurveTo(-wt, T, -wt - 0.004, T - r); s.lineTo(-wb, B + 0.022); s.quadraticCurveTo(-wb, B, -wb + 0.022, B); return s; };
  // shape space (x, v) -> dash: extrude +Z becomes panel normal
  const E = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), V(DASH.dir), V(DASH.nor)).setPosition(...dash(0, 0, 0)), E0 = (g: THREE.BufferGeometry, x = 0, v = 0, h = 0) => g.translate(x, v, h).applyMatrix4(E);
  b.add('matte', E0(extrude(pan(0), 0.003, 0.0009, 2, 10), 0, 0, 0.0035), tint(C.crinkle, 0.62), { dirt: 0.12, w: 0, rand: 0.91 });
  b.add('metal', E0(tube(pan(0.0012).getPoints(10).slice(0, -1).map((p) => new THREE.Vector3(p.x, p.y, 0.0035)), 0.0024, 6, true)), tint(C.alu, 0.28), { flat: true, w: 0.2, fn: (_p, _n, a) => { a[0] = 0.2; a[1] = 0.25; } });
  for (const [x, v] of [[-0.172, 0.03], [0.172, 0.03], [-0.158, 0.19], [0.158, 0.19], [0, 0.195]] as const) b.bolt('phillips', dash(x, v, 0.005), DASH.nor, 0.0085, { rust: 0.35, bleed: 0 });

  GAUGES.forEach((q, i) => {
    const D = (g: THREE.BufferGeometry, h = 0) => onDash(g, q.x, q.v, h + 0.005);
    // can wall and stepped chrome bezel
    b.add('metal', D(turned([[0.0352, 0], [0.0358, 0.0015], [0.0357, 0.0062], [0.0342, 0.0092], [0.0318, 0.0098], [0.0302, 0.0088], [0.0297, 0.0068], [0.0288, 0.006], [0.0284, 0.0045], [0.0284, 0.0012]], 48, 0)), tint(C.chrome, 0.12), { w: 0.24, flat: true, fn: (p, _n, a) => { a[0] = 0.1; void p; a[1] = 0.12; } });
    b.add('print', D(decal(i ? 'amps' : 'speed', (u, v) => [(u - 0.5) * 0.0575, 0.0016, -(v - 0.5) * 0.0575], 2, 2)), tint([1, 1, 1], 1), { flat: true, w: 0 });
    b.add('matte', D(turned([[0, 0.0052], [0.003, 0.0051], [0.0042, 0.0042], [0.0044, 0.0018]], 18, 0.5)), tint(C.bakelite, 0.35), { flat: true });
    // domed glass
    b.add('glass', D(turned(range(6).map((t) => [0.0293 * t, 0.0066 + 0.0042 * Math.sqrt(1 - (t * 0.96) ** 2)] as const), 32, 0)), tint([0.8, 0.8, 0.78], 1), { flat: true, w: 0, dirt: 0.3 });
  });
  // charge lamp between the gauges
  b.add('metal', onDash(turned([[0.0068, 0], [0.0074, 0.0012], [0.0068, 0.0034], [0.0056, 0.0036], [0.0052, 0.002]], 24, 0), 0, 0.176, 0.005), tint(C.chrome, 0.18), { flat: true, w: 0.2 });
  b.add('paint', onDash(turned([[0, 0.0066], [0.0026, 0.006], [0.0045, 0.0044], [0.0052, 0.002]], 18, 0), 0, 0.176, 0.005), tint([0.3, 0.02, 0.008], 0), { flat: true });
  // engraved legends
  const lab = (k: number, x: number, v: number) => { const g = decal('labels', (u, w) => [x + (u - 0.5) * 0.034, 0, -(w - 0.5) * 0.0078], 1, 1), uv = g.attributes.uv!; for (let i = 0; i < 4; i++) { const u0 = 1248 / 2048 + ((k + (i % 2)) * 195) / 2048; uv.setX(i, u0); } g.applyMatrix4(DM).translate(...dash(0, v, 0.0056)); b.add('print', g, tint([1, 1, 1], 1), { flat: true, w: 0.35 }); };
  lab(0, -0.146, 0.114); lab(1, -0.092, 0.1035); lab(2, 0.092, 0.1035); lab(3, 0, 0.0615 - 0.004);
  // ignition lock with key, split ring and a card tag
  { const x = -0.146, v = 0.085, D = (g: THREE.BufferGeometry, h = 0) => onDash(g, x, v, 0.005 + h);
    b.add('metal', D(turned([[0, 0.0052], [0.0085, 0.0052], [0.0095, 0.0042], [0.0098, 0.0028], [0.0135, 0.0026], [0.0142, 0.0014], [0.0142, 0]], 28, 0.5)), tint(C.chrome, 0.24), { w: 0.35 });
    const bow = new THREE.Shape(); bow.moveTo(-0.0033, 0); bow.lineTo(-0.0033, 0.005); bow.bezierCurveTo(-0.0125, 0.006, -0.0125, 0.023, 0, 0.0235); bow.bezierCurveTo(0.0125, 0.023, 0.0125, 0.006, 0.0033, 0.005); bow.lineTo(0.0033, 0); const h = new THREE.Path(); h.absarc(0, 0.0178, 0.0026, 0, 6.283, true); bow.holes.push(h);
    b.add('metal', D(extrude(bow, 0.0021, 0.0004, 1, 10).rotateY(0.5), 0.0045), tint(C.brass, 0.3), { w: 0.1, dirt: 0.15 });
    const ringC = V(dash(x, v, 0.005 + 0.0045 + 0.0178)).add(new THREE.Vector3(0, -0.0088, 0.001)); b.add('metal', tube(range(22).map((t) => { const a = t * Math.PI * 4 * 0.98; return new THREE.Vector3(ringC.x + Math.sin(a) * 0.0011 + t * 0.0012, ringC.y + Math.cos(a) * 0.0098, ringC.z + Math.sin(a) * 0.0094); }), 0.0006, 6), tint(C.steel, 0.3), { flat: true, w: 0.3 });
    const T0 = ringC.clone().add(new THREE.Vector3(0.0006, -0.0085, 0.003));
    for (const f of [0, 1]) b.add('print', decal('tag', (u, w) => { const U = f ? 1 - u : u, y = -0.041 * (1 - w) + 0.0048; return [T0.x + (U - 0.5) * 0.0255 * 0.93 + 0.0, T0.y + y * 0.93, T0.z + (U - 0.5) * 0.0105 - y * 0.32 + 0.0018 * Math.sin(u * 3 + w * 4) + (f ? -0.0004 : 0)]; }, 5, 6), tint([1, 1, 1], 1), { flat: true, w: 0.3 }); }
  // toggles with knurled ring nuts; the blade switch sits in a guard
  for (const [x, tl] of [[-0.092, 0.38], [0.092, -0.38]] as const) {
    const D = (g: THREE.BufferGeometry, h = 0) => onDash(g, x, 0.0755, 0.005 + h);
    b.add('metal', D(merge([turned([[0.0062, 0.0036], [0.0098, 0.0036], [0.0104, 0.0028], [0.0104, 0]], 6, 0.3), turned([[0, 0.0088], [0.0052, 0.0088], [0.006, 0.008], [0.006, 0]], 20, 0.5)])), tint(C.zinc, 0.34), { w: 0.4 });
    b.add('metal', D(turned([[0.0022, 0], [0.0025, 0.008], [0.0042, 0.0175], [0.0044, 0.0195], [0.0032, 0.0218], [0, 0.0224]], 16, 0).rotateX(tl), 0.007), tint(C.chrome, 0.16), { w: 0.15, flat: true, fn: (_p, _n, a) => { a[0] = 0.4; } });
  }
  for (const s of [-1, 1]) b.add('paint', onDash(extrude(rrect(0.032, 0.021, 0.006, 0, 0.0085), 0.0022, 0.0006, 1, 5).rotateY(Math.PI / 2).rotateX(0), 0.092 + s * 0.0145, 0.0755, 0.005), tint(C.red, 1), { wear: 1.1 });
  // choke pull
  { const D = (g: THREE.BufferGeometry, h = 0) => onDash(g, 0, 0.037, 0.005 + h); b.add('metal', D(turned([[0.0045, 0.006], [0.0072, 0.006], [0.0084, 0.0045], [0.0084, 0]], 6, 0.3)), tint(C.zinc, 0.4), { w: 0.5 }); b.add('metal', D(turned([[0.0024, 0], [0.0024, 0.02]], 10, 0)), tint(C.steel, 0.3), { flat: true, w: 0.2 });
    b.add('matte', D(turned([[0, 0.0345], [0.007, 0.034], [0.0112, 0.0318], [0.0122, 0.029], [0.0115, 0.0262], [0.007, 0.0235], [0.0052, 0.0195], [0.005, 0.017], [0.0024, 0.017]], 28, 0)), tint(C.bakelite, 0.34), { flat: true, w: 0.6 }); }
  // throttle quadrant plate and slot
  b.add('print', onDash(decal('throttle', (u, v) => [0.147 + (u - 0.5) * 0.042, 0, 0.0 - (v - 0.5) * 0.099], 2, 4), 0, THROTTLE.v, 0.0059), tint([1, 1, 1], 1), { flat: true, w: 0.35 });
  for (const v of [-0.045, 0.045]) b.bolt('slot', dash(0.147 + 0.0155, THROTTLE.v + v, 0.0058), DASH.nor, 0.0055, { rust: 0.3, bleed: 0 });
  b.add('matte', onDash(extrude(rrect(0.0046, 0.074, 0.0022), 0.001, 0.0002, 1, 6).rotateX(-Math.PI / 2), 0.1375, THROTTLE.v, 0.0062), tint([0.012, 0.012, 0.012], 0.9), { flat: true });
}
/** Throttle lever swings in the slot about an axis below the panel. */
export const THROTTLE = { x: 0.1375, v: 0.076, depth: 0.045, swing: 0.62 };
export function buildThrottle(b: Bin) { // local: pivot at origin, +Y out of the panel
  const pts = [[0, 0.02, 0], [0, 0.055, 0], [0.001, 0.07, 0], [0.004, 0.088, 0]] as const;
  b.add('metal', pipe(pts as unknown as P3[], 0.0021, 10, 8, false, 1.9, new THREE.Vector3(1, 0, 0)), tint(C.zinc, 0.33), { w: 0.3, flat: true });
  b.add('matte', orient(turned([[0, 0.0225], [0.005, 0.0218], [0.0092, 0.0185], [0.011, 0.0135], [0.0104, 0.0085], [0.0072, 0.0035], [0.0046, 0.0008], [0.0042, -0.003], [0, -0.003]], 26, 0), [0.004, 0.086, 0], [0.15, 1, 0]), tint([0.03, 0.024, 0.02], 0.25), { flat: true, w: 0.95 });
}
/** Needle in dial space: +Y out of the dial, pointing at twelve o'clock (-Z). */
export function buildNeedle(b: Bin, len: number, y: number) {
  const s = poly([[-0.0011, -0.0062], [0.0011, -0.0062], [0.0008, 0], [0.00028, len], [-0.00028, len], [-0.0008, 0]]);
  b.add('paint', extrude(s, 0.0005, 0.0001, 1).rotateX(-Math.PI / 2).translate(0, y, 0), tint(C.orange, 0), { flat: true });
}

/** Pedal, local origin on the cross shaft, arm rising forwards to the pad. side -1 clutch, +1 brake. */
export const PEDAL = { y: 0.266, z: -0.14, x: 0.232 };
export function buildPedal(b: Bin, side: number) {
  const pad = new THREE.Vector3(0, 0.176, -0.118), n: P3 = [0, 0.62, 0.78];
  b.add('paint', pipe([[-side * 0.075, 0, 0], [-side * 0.075, 0.03, -0.03], [-side * 0.066, 0.078, -0.074], [-side * 0.02, 0.135, -0.114], [0, pad.y - 0.006, pad.z - 0.008]], 0.0072, 26, 10, false, 0.62), tint(C.enamelBlack, 1), { flat: true, fn: (p, _n, a) => { a[0] = 0.36; a[1] = 0.5 * smooth(0.08, 0, p.y); } });
  b.add('metal', turned([[0.0085, -0.02], [0.0135, -0.02], [0.0145, -0.0185], [0.0145, 0.0185], [0.0135, 0.02], [0.0085, 0.02]], 20, 0.5).rotateZ(Math.PI / 2).translate(-side * 0.075, 0, 0), tint(C.iron, 0.55), { w: 0.6, dirt: 0.7 });
  const M = new THREE.Matrix4().compose(pad, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), V(n)), new THREE.Vector3(1, 1, 1));
  const crown = (g: THREE.BufferGeometry) => { const p = g.attributes.position!; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - 2.2 * p.getZ(i) ** 2 - 0.8 * p.getX(i) ** 2); g.computeVertexNormals(); return g.applyMatrix4(M); };
  b.add('metal', crown(roundedBox(0.084, 0.004, 0.06, 0.0018, 2).translate(0, -0.003, 0)), tint(C.steel, 0.5), { w: 0.55, dirt: 0.4 });
  // rubber pad: border and seven ribs, worn flat where the ball of the foot lands
  const ribs = [crown(extrude((() => { const s = rrect(0.088, 0.064, 0.009); s.holes.push(rrect(0.073, 0.049, 0.005) as unknown as THREE.Path); return s; })(), 0.0085, 0.0012, 2, 5).rotateX(-Math.PI / 2).translate(0, 0.0015, 0)), crown(roundedBox(0.075, 0.004, 0.051, 0.001, 1).translate(0, 0.001, 0))];
  for (let i = 0; i < 6; i++) ribs.push(crown(roundedBox(0.071, 0.005, 0.0052, 0.0014, 1).translate(0, 0.0042 - (i === 2 || i === 3 ? 0.0005 : 0), -0.0205 + i * 0.0082)));
  b.add('matte', merge(ribs), tint(C.rubber, 0.78), { dirt: 0.25, fn: (p, _n, a) => { const d = V([p.x, p.y, p.z]).sub(pad); const c = Math.exp(-((d.x / 0.03) ** 2) - (d.y / 0.018) ** 2); a[3] = 0.55 * c; a[1] = clamp(a[1] + 0.4 * (1 - c)); } });
}

/** Cutting-height lever on the right of the tunnel, and the gear lever between the driver's knees. */
export function buildLevers(b: Bin) {
  const lx = 0.205, base: P3 = [lx, 0.33, 0.235];
  // notched quadrant: a gear-like sector with real teeth
  const q = new THREE.Shape(), r = 0.128, a0 = 0.6, a1 = 1.9; q.moveTo(Math.cos(a0) * 0.1, Math.sin(a0) * 0.1);
  for (let i = 0; i <= 14; i++) { const a = lerp(a0, a1, i / 14), da = (a1 - a0) / 56; for (const [o, rr] of [[-da, r], [-da * 0.6, r - 0.007], [da * 0.6, r - 0.007], [da, r]] as const) q.lineTo(Math.cos(a + o) * rr, Math.sin(a + o) * rr); }
  for (let i = 0; i <= 8; i++) { const a = lerp(a1, a0, i / 8); q.lineTo(Math.cos(a) * 0.1, Math.sin(a) * 0.1); }
  b.add('metal', extrude(q, 0.004, 0.0006, 1).rotateY(Math.PI / 2).translate(lx + 0.012, base[1], base[2]), tint(C.zinc, 0.45), { w: 0.55, dirt: 0.3 });
  b.add('paint', merge([extrude(poly([[-0.05, -0.02], [0.05, -0.02], [0.028, 0.125], [-0.03, 0.125]]), 0.004, 0.0008, 1).rotateY(Math.PI / 2).translate(lx + 0.0165, base[1], base[2])]), tint(C.enamelBlack, 1), { dirt: 0.4 });
  const T = [[lx, 0.32, 0.238], [lx, 0.4, 0.222], [lx + 0.002, 0.49, 0.198], [lx + 0.006, 0.56, 0.176], [lx + 0.008, 0.6, 0.163]] as P3[];
  b.add('metal', pipe(T, 0.0062, 22, 10, false, 0.62), tint(C.steel, 0.36), { flat: true, w: 0.34, fn: (p, _n, a) => { a[1] = 0.5 * smooth(0.45, 0.33, p.y); a[0] = 0.3; } });
  b.bolt('hex', [lx - 0.005, 0.33, 0.236], [-1, 0, 0], 0.016, { rust: 0.6 });
  const dir = V(T[4]!).sub(V(T[3]!)).normalize().toArray() as unknown as P3, grip: [number, number][] = [[0, 0.092], [0.006, 0.0915], [0.0115, 0.0885], [0.0138, 0.083], [0.0138, 0.078]]; for (let i = 0; i < 9; i++) { const y = 0.074 - i * 0.0078; grip.push([0.0124, y], [0.0108, y - 0.0018], [0.0108, y - 0.0036], [0.0128, y - 0.0056]); } grip.push([0.0142, 0.001], [0.015, -0.003], [0.0138, -0.006], [0.0062, -0.006]);
  b.add('matte', orient(turned(grip, 16, 0.7), [lx + 0.0068, 0.572, 0.172], dir), tint([0.035, 0.03, 0.028], 0.62), { w: 0.55, dirt: 0.2 });
  b.add('metal', orient(turned([[0, 0.0065], [0.003, 0.006], [0.0042, 0.004], [0.0042, 0]], 14, 0), [lx + 0.0068 + dir[0] * 0.092, 0.572 + dir[1] * 0.092, 0.172 + dir[2] * 0.092], dir), tint(C.chrome, 0.2), { flat: true, w: 0.1 });
  // gear lever: boot, bent rod, ball with a worn shift pattern
  b.add('matte', turned([[0.031, 0], [0.032, 0.003], [0.027, 0.0055], [0.0245, 0.009], [0.0255, 0.012], [0.021, 0.016], [0.017, 0.02], [0.018, 0.023], [0.0125, 0.0275], [0.0085, 0.033], [0.007, 0.034]], 28, 0).translate(0, 0.3745, 0.09), tint(C.rubber, 0.8), { flat: true, dirt: 0.45 });
  b.add('metal', pipe([[0, 0.38, 0.09], [0.002, 0.43, 0.084], [0.001, 0.475, 0.066], [0, 0.505, 0.06]], 0.0056, 16, 10), tint(C.zinc, 0.32), { flat: true, w: 0.35 });
  b.add('matte', turned([[0.0068, -0.004], [0.008, -0.001], [0.0138, 0.005], [0.0188, 0.0135], [0.0202, 0.0215], [0.0185, 0.03], [0.0132, 0.0365], [0.006, 0.0392], [0, 0.0396]], 32, 0).translate(0, 0.502, 0.0605), tint(C.bakelite, 0.24), { flat: true, w: 0.9 });
}
