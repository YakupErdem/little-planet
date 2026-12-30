/** Sheet metal: hood with cut louvres, grille shell and headlights, cowl/pedestal, fender pan, foot rests. */
import * as THREE from 'three/webgpu';
import { Bin, C, V, bracket, clamp, decal, extrude, grid, lerp, lines, merge, orient, poly, range, roundedBox, rrect, smooth, thicken, tint, tube, turned, type P3 } from './kit.ts';
import { HALF, HOOD, LOUVRE, dashZ, dent, hoodTop, louvreZ, outline, rake, sideX } from './shapes.ts';

const RED = tint(C.red, 1), CREAM = tint(C.cream, 1), BLACK = tint(C.enamelBlack, 1);

/** Point on the hood skin for signed outline index `u` and station `z`. */
const skin = (u: number, z: number, grow = 0): P3 => { const j = Math.abs(u), [x, y] = outline(z, Math.round(j), grow), s = u < 0 ? -1 : 1; return [x * s, y - (j < 21 ? dent(x * s, z) : 0), rake(z, y)]; };

export function buildHood(b: Bin) {
  const half = HALF - 1, us = range(half * 2, -half, half), hw = LOUVRE.w / 2;
  const zs = lines(range(20, HOOD.zr, -0.85).map((z) => -z), range(11, -0.85, HOOD.zf).map((z) => -z), ...range(LOUVRE.n - 1, 0, LOUVRE.n - 1).map((k) => [-louvreZ(k) - hw, -louvreZ(k) + hw])).map((z) => -z);
  const inLouvre = (u: number, z: number) => { const j = Math.abs(u), a = outline(-0.5, Math.floor(j))[1], c = outline(-0.5, Math.ceil(j))[1], y = (a + c) / 2; if (j < 21 || y > LOUVRE.y1 || y < LOUVRE.y0) return false; const k = Math.round((z - LOUVRE.z0) / LOUVRE.dz); return k >= 0 && k < LOUVRE.n && Math.abs(z - louvreZ(k)) < hw; };
  const shell = thicken(grid((u, z) => skin(u, z), us, zs, { skip: inLouvre }), 0.0016);
  b.add('paint', shell, RED, { rand: 0.37, fn: (p, _n, a) => { a[0] = Math.max(a[0], 0.5 * (1 - smooth(0, 0.02, p.y - 0.5)), 0.32 * smooth(0.03, 0.012, Math.abs(p.x)) * smooth(0.7, 0.75, p.y)); a[1] = Math.max(a[1], 0.35 * smooth(0.54, 0.5, p.y)); } });
  // rolled hems: one wire along the whole border
  const hem: THREE.Vector3[] = [];
  for (const z of zs) hem.push(V(skin(-half, z)));
  for (let u = -half + 1; u <= half; u++) hem.push(V(skin(u, HOOD.zf)));
  for (const z of [...zs].reverse().slice(1)) hem.push(V(skin(half, z)));
  for (let u = half - 1; u > -half; u--) hem.push(V(skin(u, HOOD.zr)));
  b.add('paint', tube(hem, 0.0034, 6, true), RED, { rand: 0.37, flat: true, fn: (_p, _n, a) => { a[0] = 0.62; a[1] = 0.1; } });
  // pressed louvres: attached at the front, open towards the rear
  for (const s of [-1, 1]) for (let k = 0; k < LOUVRE.n; k++) {
    const zc = louvreZ(k), g = grid((t, v) => {
      const y = lerp(LOUVRE.y0 - 0.004, LOUVRE.y1 + 0.004, v), e = Math.min(v, 1 - v) * (LOUVRE.y1 - LOUVRE.y0 + 0.008), end = Math.sqrt(clamp(1 - (1 - clamp(e / 0.011)) ** 2));
      const z = lerp(zc - hw - 0.005, zc + hw + 0.0015, t), d = 0.0085 * smooth(0, 0.85, t) * end + 0.0004;
      return [s * (sideX(z, y) + d), y, z];
    }, range(4), [0, 0.015, 0.04, 0.08, 0.13, 0.5, 0.87, 0.92, 0.96, 0.985, 1], { flip: s > 0 });
    b.add('paint', thicken(g, 0.0012), RED, { rand: 0.37, fn: (p, _n, a) => { a[0] = Math.max(a[0] * 0.5, 0.5 * smooth(zc + hw - 0.003, zc + hw + 0.001, p.z)); } });
    if (k % 3 !== 1) b.bleeds.push({ x: s * sideX(zc, LOUVRE.y0), y: LOUVRE.y0 + 0.004, z: zc + hw, s: b.rng.range(0.2, 0.6), r: 0.004 });
  }
  // stripe decal, both sides, following the skin
  for (const s of [-1, 1]) b.add('print', decal('stripe', (u, v) => { const z = s > 0 ? lerp(-0.315, -0.83, u) : lerp(-0.83, -0.315, u), y = lerp(0.668, 0.738, v); return [s * (sideX(z, y) + 0.0007), y, z]; }, 26, 5), tint([1, 1, 1], 1), { flat: true, w: 0.75 });
  // hood catches at the lower rear corners, polished by thumbs
  for (const s of [-1, 1]) {
    const x = sideX(-0.29, 0.52);
    b.add('metal', merge([bracket([[0.514, 0.0], [0.536, 0.0], [0.542, 0.012], [0.556, 0.014]], 0.026, 0.0022, 0.004).applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, s), new THREE.Vector3(s, 0, 0), new THREE.Vector3(0, 1, 0))).translate(s * (x + 0.002), 0, -0.29)]), tint(C.zinc, 0.34), { w: 0.25 });
    b.bolt('rivet', [s * (x + 0.003), 0.522, -0.283], [s, 0, 0], 0.007); b.bolt('rivet', [s * (x + 0.003), 0.522, -0.297], [s, 0, 0], 0.007);
    for (const z of [-0.36, -0.79]) b.bolt('phillips', [s * sideX(z, 0.518), 0.518, z], [s, 0, 0], 0.011);
  }
  // fuel cap through the hood: grommet, neck, knurled vented cap, chain eye
  { const x = 0.1, z = -0.37, y = hoodTop(x, z), n: P3 = [0.13, 1, 0];
    b.add('matte', orient(turned([[0.026, -0.004], [0.036, -0.002], [0.0385, 0.002], [0.036, 0.0052], [0.03, 0.006], [0.026, 0.004]], 32, 0), [x, y, z], n), tint(C.rubber, 0.8), { dirt: 0.4 });
    const knurl = turned([[0.0, 0.0225], [0.006, 0.0225], [0.008, 0.0205], [0.013, 0.0205], [0.0165, 0.022], [0.022, 0.0215], [0.0262, 0.0195], [0.0275, 0.0165], [0.0275, 0.007], [0.0262, 0.0045], [0.0262, 0.001]], 60, 0.7), p = knurl.attributes.position!;
    for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)), a = Math.atan2(p.getZ(i), p.getX(i)); if (r > 0.0263 && p.getY(i) < 0.0168) { const k = 1 - 0.045 * (Math.round((a / 6.28318) * 60) % 2 === 0 ? 1 : 0); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } }
    knurl.computeVertexNormals(); b.add('metal', orient(knurl, [x, y + 0.002, z], n), tint(C.chrome, 0.2), { w: 0.22, dirt: 0.15 });
    b.add('metal', tube(range(14).map((t) => new THREE.Vector3(x + 0.03 + 0.022 * t, y + 0.006 - 0.004 * t - 0.004 * Math.sin(t * 9), z + 0.028 * t + 0.004 * Math.sin(t * 14))), (i) => (i % 2 ? 0.0017 : 0.0011), 6), tint(C.zinc, 0.45), { w: 0.4 });
    b.bolt('slot', [x + 0.053, hoodTop(x + 0.053, z + 0.03), z + 0.03], [0.25, 1, 0], 0.008); }
}

/** Grille-plane frame: raked shell between the hood lip and the frame nose. Local +Z faces forward, +X is the viewer's right from the front. */
const G = new THREE.Matrix4().compose(new THREE.Vector3(0, 0.57, -0.938), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, 0, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)), new THREE.Vector3(1, 1, 1));
export const LAMP = { x: 0.108, y: 0.082, r: 0.057 };
export const lampPos = (s: number, h: number) => new THREE.Vector3(-s * LAMP.x, LAMP.y, h).applyMatrix4(G);
export function buildGrille(b: Bin) {
  const put = (g: THREE.BufferGeometry) => g.applyMatrix4(G), hw = 0.184, top = 0.168, bot = -0.17;
  const s = new THREE.Shape(); s.moveTo(-hw + 0.03, bot); s.lineTo(hw - 0.03, bot); s.quadraticCurveTo(hw, bot, hw, bot + 0.03); s.lineTo(hw, top - 0.075); s.bezierCurveTo(hw, top - 0.025, hw - 0.03, top - 0.004, hw - 0.075, top - 0.001); s.quadraticCurveTo(0, top + 0.012, -hw + 0.075, top - 0.001); s.bezierCurveTo(-hw + 0.03, top - 0.004, -hw, top - 0.025, -hw, top - 0.075); s.lineTo(-hw, bot + 0.03); s.quadraticCurveTo(-hw, bot, -hw + 0.03, bot);
  const rim = s.getPoints(14).slice(0, -1);
  const win = rrect(0.31, 0.142, 0.022, 0, -0.077); s.holes.push(win as unknown as THREE.Path);
  for (const k of [-1, 1]) { const c = new THREE.Path(); c.absarc(k * LAMP.x, LAMP.y, LAMP.r - 0.002, 0, Math.PI * 2, true); s.holes.push(c); }
  b.add('paint', put(extrude(s, 0.005, 0.0016, 2, 20)), CREAM, { wear: 0.8, dirt: 0.12 });
  // return flange running back under the hood
  b.add('paint', put(thicken(grid((i, h) => { const p = rim[Math.round(i) % rim.length]!; return [p.x, p.y, -h]; }, range(rim.length, 0, rim.length), [0.001, 0.02, 0.05, 0.085], { flip: true }), 0.0016)), CREAM, { dirt: 0.3 });
  // pressed bead round the window
  b.add('paint', put(tube(win.getPoints(6).slice(0, -1).map((p) => new THREE.Vector3(p.x, p.y, 0.002)), 0.0034, 8, true)), CREAM, { flat: true, fn: (_p, _n, a) => { a[0] = 0.4; } });
  // horizontal bars, bowed, with a proud centre rib; the third from the bottom took a knock
  for (let i = 0; i < 7; i++) {
    const y = -0.136 + i * 0.0197, pts = range(11).map((t) => { const x = lerp(-0.153, 0.153, t); return new THREE.Vector3(x, y - (i === 2 ? 0.0055 * Math.exp(-(((x + 0.07) / 0.03) ** 2)) : 0), 0.004 - 0.05 * x * x * 4 + 0.004 - (i === 2 ? 0.009 * Math.exp(-(((x + 0.07) / 0.035) ** 2)) : 0)); });
    b.add('metal', put(tube(pts, 0.0054, 8, false, true, 0.62, new THREE.Vector3(0, 1, 0.25))), tint(C.alu, 0.36), { w: 0.18, flat: true, fn: (_p, n, a) => { a[0] = 0.25; a[1] = 0.25 + 0.3 * clamp(n.y); } });
  }
  b.add('paint', put(roundedBox(0.013, 0.148, 0.01, 0.004, 3).translate(0, -0.077, 0.008)), RED);
  // baffle and mesh void behind
  b.add('paint', put(extrude(rrect(0.33, 0.3, 0.02, 0, -0.01), 0.003, 0.0008, 1, 4).translate(0, 0, -0.062)), BLACK, { dirt: 0.5 });
  for (const k of [-1, 1]) {
    const L = (g: THREE.BufferGeometry, h = 0) => put(g.rotateX(Math.PI / 2).translate(k * LAMP.x, LAMP.y, h));
    b.add('metal', L(turned([[0.0555, -0.004], [0.0545, 0.004], [0.0535, 0.0085], [0.0555, 0.0125], [0.0595, 0.0135], [0.0635, 0.0115], [0.066, 0.0065], [0.0668, 0.001], [0.066, 0]], 40, 0)), tint(C.chrome, 0.13), { w: 0.28, flat: true, fn: (_p, n, a) => { a[0] = 0.12; a[1] = 0.2 + 0.2 * Math.max(0, n.y); } });
    b.add('metal', L(turned([[0.0, -0.036], [0.012, -0.0355], [0.024, -0.031], [0.036, -0.023], [0.046, -0.012], [0.053, 0.0], [0.0545, 0.004]], 28, 0, true)), tint([0.72, 0.72, 0.7], 0.2), { flat: true, w: 0.12, rand: 0.777 });
    b.add('paint', L(turned([[0.0, -0.044], [0.03, -0.04], [0.05, -0.022], [0.058, 0.0]], 28, 0)), BLACK);
    b.add('metal', L(turned([[0, 0.002], [0.005, 0.0], [0.007, -0.006], [0.006, -0.012], [0.0065, -0.034]], 12, 0)), tint([0.7, 0.68, 0.6], 0.3), { flat: true, rand: 0.777 });
    // domed lens with moulded vertical flutes and a stepped centre
    const lens = grid((r, a) => { const R = r * 0.0545, x = Math.cos(a) * R, y = Math.sin(a) * R, fl = r < 0.96 ? 0.0011 * Math.abs(Math.sin((x / 0.0068) * Math.PI)) : 0; return [x, y, 0.0045 + 0.0095 * Math.sqrt(1 - (r * 0.985) ** 2) + fl]; }, range(9), range(72, 0, Math.PI * 2));
    b.add('glass', put(lens.translate(k * LAMP.x, LAMP.y, 0)), tint([0.75, 0.74, 0.68], 1), { flat: true, w: 1, dirt: 0.25 });
    for (const a of [0.8, 2.35, 3.9, 5.5]) { const q = V([k * LAMP.x + Math.cos(a) * 0.0755, LAMP.y + Math.sin(a) * 0.0755, 0.0025]); if (Math.abs(q.x) < 0.17 && q.y < 0.155) b.bolt('slot', q.applyMatrix4(G).toArray() as unknown as P3, [0, -0.2, -0.98], 0.008, { rust: 0.5 }); }
  }
  // nose badge: cast bezel with enamel disc
  const B = (g: THREE.BufferGeometry) => put(g.rotateX(Math.PI / 2).translate(0, 0.093, 0.0025));
  b.add('metal', B(turned([[0, 0], [0.0265, 0], [0.0272, 0.003], [0.026, 0.0052], [0.0245, 0.0052], [0.0238, 0.0036], [0, 0.0036]], 36, 0.6)), tint(C.chrome, 0.25), { w: 0.3 });
  b.add('print', put(decal('badge', (u, v) => [(u - 0.5) * 0.0475, 0.093 + (v - 0.5) * 0.0475, 0.0066 + 0.0012 * (1 - ((u - 0.5) ** 2 + (v - 0.5) ** 2) * 4)], 6, 6)), tint([1, 1, 1], 1), { flat: true, w: 0.25 });
  // crank-hole cover plate and screws along the lower flange
  for (const x of [-0.165, 0.165]) for (const y of [-0.155, 0.01]) b.bolt('slot', new THREE.Vector3(x, y, 0.0025).applyMatrix4(G).toArray() as unknown as P3, [0, -0.2, -0.98], 0.0095);
}

const NARROW = [0.47, 0.44, 0.41, 0.385, 0.36];
const pedW = (y: number) => lerp(1, 0.6, smooth(0.63, 0.385, y));
/** Cowl outline: hood outline a few mm proud, continued down as the pedestal. */
const cowlPt = (j: number): [number, number] => { if (j < HALF) { const [x, y] = outline(HOOD.zr, j, 0.0045); return [x * pedW(y), y]; } const y = NARROW[j - HALF]!; return [outline(HOOD.zr, HALF - 1, 0.0045)[0] * pedW(y), y]; };
export function buildCowl(b: Bin) {
  const J = HALF + NARROW.length - 1, us = range(J * 2, -J, J), P = (u: number, q: number, ext = 0.011): P3 => { const [x, y] = cowlPt(Math.abs(u)), e = ext * smooth(0.6, 0.66, y) + 0.002; return [x * Math.sign(u || 1), y, lerp(-0.246, dashZ(Math.min(y, 0.82)) + e, q)]; };
  b.add('paint', thicken(grid((u, q) => P(u, 1 - q), us, [0, 0.08, 0.2, 0.4, 0.6, 0.8, 0.95, 1]), 0.0016), RED, { fn: (p, _n, a) => { a[1] = Math.max(a[1], 0.55 * smooth(0.5, 0.36, p.y)); } });
  b.add('paint', tube(us.map((u) => V(P(u, 1))), 0.0036, 8), RED, { flat: true, fn: (p, _n, a) => { a[0] = 0.5 + 0.25 * smooth(0.6, 0.45, p.y); } });
  // rubber welt in the hood/cowl gap
  b.add('matte', tube(us.filter((u) => Math.abs(u) < HALF).map((u) => { const [x, y] = outline(HOOD.zr, Math.abs(u), 0.002); return new THREE.Vector3(x * Math.sign(u || 1), y, -0.2425); }), 0.0042, 6), tint(C.rubber, 0.85), { flat: true, dirt: 0.5 });
  // rear face: backing sheet and pedestal back
  b.add('paint', grid((u, j) => { const [x, y] = cowlPt(Math.round(j)); return [u * (x - 0.001), y, dashZ(Math.min(y, 0.82))]; }, range(10, -1, 1), range(J - 1, 1, J), { flip: true }), RED, { fn: (p, _n, a) => { a[1] = Math.max(a[1], 0.6 * smooth(0.52, 0.36, p.y)); a[0] = Math.max(a[0], 0.55 * smooth(0.56, 0.44, p.y) * smooth(0.05, 0.12, Math.abs(p.x))); } });
  // firewall closes the engine bay
  b.add('paint', extrude(poly([[-0.225, 0.37], [0.225, 0.37], [0.225, 0.76], [0.19, 0.795], [-0.19, 0.795], [-0.225, 0.76]]), 0.002, 0.0005, 1).translate(0, 0, -0.262), BLACK, { dirt: 0.4 });
  for (const s of [-1, 1]) { for (const y of [0.6, 0.52, 0.435]) { const x = outline(HOOD.zr, HALF - 1, 0.0045)[0] * pedW(y); b.bolt('phillips', [s * (x + 0.0005), y, -0.21], [s, 0, 0], 0.011); }
    b.bolt('hex', [s * 0.1, 0.395, dashZ(0.395) + 0.001], [0, 0.06, 1], 0.012); }
  b.add('print', decal('plate', (u, v) => [lerp(-0.05, 0.05, u), lerp(0.5, 0.5636, v), dashZ(lerp(0.5, 0.5636, v)) + 0.0013], 2, 2), tint([1, 1, 1], 1), { flat: true, w: 0.3 });
  for (const x of [-0.046, 0.046]) for (const y of [0.505, 0.5586]) b.bolt('rivet', [x, y, dashZ(y) + 0.0012], [0, 0.06, 1], 0.004, { bleed: 0.15 });
}

// ---- fenders and pan ---------------------------------------------------------------------------
export const PAN_Y = 0.462;
const FP = new THREE.CatmullRomCurve3([[0.268, 0.375], [0.27, 0.44], [0.279, 0.505], [0.306, 0.552], [0.36, 0.574], [0.47, 0.581], [0.6, 0.582], [0.72, 0.578], [0.815, 0.564], [0.878, 0.53], [0.913, 0.475], [0.928, 0.41], [0.932, 0.372]].map(([z, y]) => new THREE.Vector3(0, y!, z!)), false, 'centripetal');
/** Fender cross-section: x and depth below the crown line. */
const FX: [number, number][] = [[0.239, 0.034], [0.2392, 0.022], [0.2425, 0.0115], [0.25, 0.0045], [0.262, 0.0015], [0.29, 0.0004], [0.33, 0], [0.38, 0], [0.425, 0.0006], [0.452, 0.003], [0.47, 0.0085], [0.4815, 0.0175], [0.4875, 0.029], [0.4895, 0.041]];
const NF = 32, fp = range(NF).map((t) => FP.getPointAt(t)), fn = range(NF).map((t) => { const T = FP.getTangentAt(t); return new THREE.Vector3(0, T.z, -T.y).normalize(); });
const fender = (s: number, i: number, k: number): P3 => { const p = fp[i]!, n = fn[i]!, [x, d] = FX[k]!; return [s * x, p.y - n.y * d, p.z - n.z * d]; };
export const fenderTop = (z: number) => { let m = 0; for (const p of fp) if (Math.abs(p.z - z) < 0.02) m = Math.max(m, p.y); return m; };
export function buildFenders(b: Bin) {
  const K = FX.length - 1;
  for (const s of [-1, 1]) {
    b.add('paint', thicken(grid((k, i) => { const p = fender(s, i, k), dd = s > 0 ? 0.004 * Math.exp(-(((p[2] - 0.84) / 0.03) ** 2 + ((p[0] - 0.43) / 0.035) ** 2)) : 0.003 * Math.exp(-(((p[2] - 0.36) / 0.03) ** 2 + ((p[0] + 0.45) / 0.03) ** 2)); return [p[0], p[1] - dd, p[2]]; }, range(K, 0, K), range(NF, 0, NF), { flip: s > 0 }), 0.0018), RED, { fn: (p, n, a) => { a[1] = Math.max(a[1], 0.7 * smooth(0.5, 0.38, p.y), n.y < -0.3 ? 0.9 : 0); a[0] = Math.max(a[0], 0.34 * smooth(0.27, 0.245, Math.abs(p.x)) * smooth(0.55, 0.58, p.y)); } });
    const lip = [...range(NF, 0, NF).map((i) => V(fender(s, i, K)))]; b.add('paint', tube(lip, 0.0042, 8), RED, { flat: true, fn: (p, _n, a) => { a[0] = 0.55; a[1] = 0.6 * smooth(0.5, 0.38, p.y); } });
    // inner wall down to the pan
    b.add('paint', thicken(grid((q, i) => { const p = fender(s, i, 0); return [s * lerp(0.239, 0.236, q), lerp(p[1], Math.min(p[1], PAN_Y - 0.002), q), p[2]]; }, range(3), range(NF, 0, NF), { flip: s < 0 }), 0.0016), RED, { dirt: 0.3 });
    // stamped stiffening ribs along the fender crown
    for (const x of [0.315, 0.355, 0.395]) b.add('paint', tube(range(12).map((t) => { const e = [0, 0.012, 0.03, 0.1, 0.22, 0.36, 0.5, 0.64, 0.78, 0.9, 0.97, 0.988, 1][Math.round(t * 12)]!, z = lerp(0.44, 0.76, e); return new THREE.Vector3(s * x, fenderTop(z) - 0.0028 + 0.0004, z); }), (i) => 0.0058 * [0.25, 0.75, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.75, 0.25][i]!, 8, false, true, 1, new THREE.Vector3(0, 1, 0)), RED, { flat: true, fn: (_p, n, a) => { a[0] = 0.3 * smooth(0.85, 1, n.y); a[1] = 0.35 * smooth(0.7, 0.2, n.y); } });
    // rear reflectors in chrome cups
    const R = (g: THREE.BufferGeometry) => orient(g, [s * 0.375, 0.515, 0.891], [0, 0.42, 0.9]);
    b.add('metal', R(turned([[0, -0.004], [0.027, -0.004], [0.0285, 0.003], [0.027, 0.0065], [0.0245, 0.0068], [0.0238, 0.003]], 32, 0.7)), tint(C.chrome, 0.2), { w: 0.35 });
    b.add('paint', R(turned([[0, 0.0088], [0.008, 0.0086], [0.016, 0.0074], [0.0225, 0.005], [0.024, 0.002]], 28, 0)), tint([0.35, 0.008, 0.006], 0), { flat: true });
    for (const [x, z] of [[0.262, 0.4], [0.262, 0.62], [0.262, 0.8]] as const) b.bolt('hex', [s * x, fenderTop(z) - 0.0012, z], [0, 1, 0], 0.0115, { rust: 0.6, bleed: 0.35 });
  }
  // pan between the fenders, with stamped drain ribs, front apron and rear drop
  const prof = new THREE.CatmullRomCurve3([[0.27, 0.375], [0.272, 0.43], [0.281, 0.453], [0.31, PAN_Y], [0.5, PAN_Y + 0.001], [0.7, PAN_Y + 0.001], [0.86, PAN_Y - 0.002], [0.9, PAN_Y - 0.016], [0.918, 0.42], [0.93, 0.35], [0.932, 0.32]].map(([z, y]) => new THREE.Vector3(0, y!, z!)), false, 'centripetal');
  b.add('paint', thicken(grid((x, t) => { const p = prof.getPointAt(t), rib = p.z > 0.32 && p.z < 0.84 ? 0.005 * [-0.15, -0.075, 0.075, 0.15].reduce((m, c) => Math.max(m, 1 - smooth(0.006, 0.014, Math.abs(x - c))), 0) * smooth(0.32, 0.345, p.z) * smooth(0.84, 0.815, p.z) : 0; return [x, p.y - rib, p.z]; }, lines(range(8, -0.238, 0.238), [-0.15, -0.075, 0.075, 0.15].flatMap((c) => [c - 0.014, c - 0.0095, c - 0.005, c + 0.005, c + 0.0095, c + 0.014])), range(24), { flip: true }), 0.002), RED, { fn: (p, n, a) => { a[1] = Math.max(a[1], n.y > 0.5 ? 0.45 : 0.15, 0.6 * smooth(0.42, 0.34, p.y)); } });
  b.add('print', decal('warnFoot', (u, v) => [lerp(0.255, 0.455, u) * 1, fenderTop(0.42) + 0.0008, lerp(0.43, 0.37, v) - 0.0], 8, 2).translate(0, 0, 0), tint([1, 1, 1], 1), { flat: true, w: 0.95 });
  b.add('print', decal('eight', (u, v) => [lerp(-0.11, -0.01, u), lerp(0.345, 0.41, v), 0.9225 + 0.0135 * smooth(0.42, 0.34, lerp(0.345, 0.41, v))], 2, 4), tint([1, 1, 1], 1), { flat: true, w: 0.8 });
}

/** Foot rests: bent plate with a raised lozenge tread, rolled outer edge and frame brackets. */
export const footY = (z: number) => 0.302 + 0.62 * Math.max(0, -0.17 - z) + 0.0;
export function buildFootrests(b: Bin) {
  const zs = lines(range(14, -0.27, 0.215), [-0.185, -0.175, -0.165, -0.155]), xs = [0.128, 0.16, 0.2, 0.25, 0.3, 0.345, 0.372, 0.384, 0.391, 0.394], y = (z: number) => 0.302 + 0.62 * (() => { const d = -0.17 - z; return d > 0.012 ? d : d < -0.012 ? 0 : (d + 0.012) ** 2 / 0.048; })();
  for (const s of [-1, 1]) {
    b.add('paint', thicken(grid((x, z) => [s * x, y(z) - 0.022 * smooth(0.37, 0.396, x) ** 2 * 1.0, z], xs, zs, { flip: s > 0 }), 0.0028), BLACK, { fn: (p, n, a) => { const foot = Math.exp(-(((Math.abs(p.x) - 0.245) / 0.07) ** 2 + ((p.z - 0.02) / 0.13) ** 2)); a[0] = Math.max(a[0], n.y > 0.3 ? 0.62 * foot : 0); a[1] = Math.max(a[1], n.y > 0.3 ? 0.55 * (1 - foot) : 0.6); a[3] = Math.max(a[3], 0.25); } });
    const loz: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 20; i++) for (let k = 0; k < 10; k++) {
      const z = -0.255 + i * 0.0238 + (k % 2) * 0.0119, x = 0.145 + k * 0.0238; if (z > 0.205) continue;
      const g = turned([[0, 0.0021], [0.0062, 0.0014], [0.0102, -0.0004]], 6, 0).scale(1, 1, 0.36).rotateY((i + k) % 2 ? 0.785 : -0.785); if (z < -0.17) g.rotateX(0.555);
      loz.push(g.translate(s * x, y(z), z));
    }
    b.add('paint', merge(loz), BLACK, { flat: true, fn: (p, n, a) => { const foot = Math.exp(-(((Math.abs(p.x) - 0.245) / 0.08) ** 2 + ((p.z - 0.02) / 0.15) ** 2)); a[0] = 0.4 + 0.58 * foot * smooth(0.4, 0.95, n.y); a[1] = 0.35 * (1 - foot); } });
    for (const z of [-0.12, 0.13]) { b.add('paint', bracket([[0, -0.05], [0, 0], [0.25, 0]], 0.03, 0.004, 0.006).rotateY((s * Math.PI) / 2).translate(s * 0.127, y(z) - 0.0052, z), BLACK, { dirt: 0.6 }); for (const x of [0.15, 0.35]) b.bolt('carriage', [s * x, y(z) + 0.0002, z], [0, 1, 0], 0.011, { rust: 0.7, bleed: 0 }); }
  }
  // tunnel over the drive shaft between the pedestal and the pan
  const T = new THREE.CatmullRomCurve3([[-0.14, 0.372], [-0.05, 0.372], [0.1, 0.374], [0.2, 0.382], [0.262, 0.4], [0.284, 0.43]].map(([z, yy]) => new THREE.Vector3(0, yy!, z!)), false, 'centripetal');
  const sec: [number, number][] = [[0.126, -0.085], [0.1255, -0.03], [0.122, -0.013], [0.114, -0.0045], [0.1, -0.0008], [0.05, 0.0012], [0, 0.0016]], S = [...sec.map(([x, d]) => [-x, d] as const), ...sec.slice(0, -1).reverse()];
  b.add('paint', thicken(grid((i, t) => { const p = T.getPointAt(t), q = S[Math.round(i)]!; return [q[0], p.y + q[1], p.z]; }, range(S.length - 1, 0, S.length - 1), range(14), { flip: true }), 0.0018), RED, { fn: (p, n, a) => { a[0] = Math.max(a[0], 0.62 * smooth(0.09, 0.118, Math.abs(p.x)) * Math.exp(-(((p.z - 0.04) / 0.1) ** 2))); a[1] = Math.max(a[1], 0.35 * n.y, 0.7 * smooth(0.35, 0.3, p.y)); } });
  for (const s of [-1, 1]) for (const z of [-0.06, 0.2]) b.bolt('hex', [s * 0.1263, 0.335, z], [s, 0, 0], 0.013);
}
