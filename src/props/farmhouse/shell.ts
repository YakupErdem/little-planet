/** Walls, siding, windows, front door, foundation, chimney. */
import * as THREE from 'three/webgpu';
import { at, lathe, setAux, type Geo, type P3 } from '../../geo/builders.ts';
import { at3, beam, inFrame, rod, rubble, sheet, stone, tint, wob, type BoardOpts, type Frame, type Kit } from './parts.ts';
import { BACK, D, FRONT, LEFT, RIGHT, UP, WIN, type Opening } from './dims.ts';
import { clamp } from '../../core/noise.ts';

interface Wall { f: Frame; u0: number; u1: number; gable: boolean; open: Opening[]; bad: number }
const doorOpen: Opening = { u: D.door.u, y: D.floor - 0.1, w: D.door.w, h: D.door.h + 0.1 };
const WALLS: Wall[] = [
  { f: FRONT, u0: -D.hx, u1: D.hx, gable: false, open: [doorOpen, WIN.frontL, WIN.frontR], bad: 0.03 },
  { f: RIGHT, u0: D.zf, u1: D.zb, gable: true, open: [WIN.right, WIN.attic], bad: 0.05 },
  { f: BACK, u0: -D.hx, u1: D.hx, gable: false, open: [WIN.back], bad: 0.08 },
  { f: LEFT, u0: -D.zb, u1: -D.zf, gable: true, open: [WIN.left], bad: 0.06 },
];
/** Height of the roof underside above a wall-local u for gable walls. */
const zOf = (f: Frame, u: number) => (f.n[0] === 0 ? D.zc : u * f.u[2]);
const under = (f: Frame, u: number) => D.ridge - Math.abs(zOf(f, u) - D.zc) * D.slope;

export function buildWalls(k: Kit) {
  const r = k.rng;
  for (const w of WALLS) {
    // building paper and boards behind the siding: dark, seen only through gaps
    const s = new THREE.Shape();
    if (w.gable) { const c = (w.u0 + w.u1) / 2; s.moveTo(w.u0, D.sill).lineTo(w.u1, D.sill).lineTo(w.u1, D.plate).lineTo(c, D.ridge).lineTo(w.u0, D.plate); }
    else s.moveTo(w.u0, D.sill).lineTo(w.u1, D.sill).lineTo(w.u1, D.plate - 0.01).lineTo(w.u0, D.plate - 0.01);
    for (const o of w.open) { const h = new THREE.Path(), a = o.w / 2, y = Math.max(o.y, D.sill + 0.02); h.moveTo(o.u - a, y).lineTo(o.u - a, o.y + o.h).lineTo(o.u + a, o.y + o.h).lineTo(o.u + a, y); s.holes.push(h); }
    k.add('bare', inFrame(w.f, setAux(new THREE.ShapeGeometry(s), [0, 1, 0.4, 0])));
    // inward-facing twin: shadow maps draw back faces, so this solid sheet is what stops the sun at the wall
    const lining = inFrame(w.f, at(setAux(new THREE.ShapeGeometry(s), [0, 1, 0.4, 0]), [0, 0, -0.03])), ix = lining.index!, ln = lining.attributes.normal!;
    for (let q = 0; q < ix.count; q += 3) { const t = ix.getX(q + 1); ix.setX(q + 1, ix.getX(q + 2)); ix.setX(q + 2, t); }
    for (let q = 0; q < ln.count; q++) ln.setXYZ(q, -ln.getX(q), -ln.getY(q), -ln.getZ(q));
    k.add('bare', lining);

    // clapboards, every course with its own exposure error, joints on studs
    let y = D.sill - 0.015, course = 0;
    const top = w.gable ? D.ridge : D.plate - 0.05, sagA = r.range(0.2, 1.4), corner = 0.075;
    while (y < top - 0.06) {
      const exp = 0.105 + r.range(-0.004, 0.004), hw = 0.128, cy = y + exp * 0.5;
      let a = w.u0 + corner, b = w.u1 - corner;
      let cutA = 0, cutB = 0;
      if (w.gable && cy > D.plate - 0.02) { const half = (D.ridge - cy) / D.slope, c = (w.u0 + w.u1) / 2; a = Math.max(a, c - half); b = Math.min(b, c + half); cutA = 1 / D.slope; cutB = -1 / D.slope; }
      let spans: [number, number][] = [[a, b]];
      for (const o of w.open) if (y + exp > o.y + 0.005 && y < o.y + o.h) spans = spans.flatMap(([p, q]): [number, number][] => (q < o.u - o.w / 2 || p > o.u + o.w / 2 ? [[p, q]] : [[p, o.u - o.w / 2 - 0.035], [o.u + o.w / 2 + 0.035, q]]));
      for (const [p0, q0] of spans) {
        if (q0 - p0 < 0.04) continue;
        const cuts = [p0];
        for (let c = p0; ;) { c = Math.round((c + r.range(1.0, 2.7)) / 0.41) * 0.41; if (c > q0 - 0.35) break; cuts.push(c); }
        cuts.push(q0);
        for (let i = 0; i < cuts.length - 1; i++) {
          const ga = i === 0 ? r.range(0, 0.002) : r.range(0.001, 0.0035), gb = i === cuts.length - 2 ? r.range(0, 0.002) : r.range(0.001, 0.0035), u0 = cuts[i]! + ga, u1 = cuts[i + 1]! - gb, L = u1 - u0;
          if (L < 0.03) continue;
          const roll = r.next(), replaced = roll < w.bad * 0.6, poor = !replaced && roll < w.bad * 0.6 + 0.13, cracked = r.next() < 0.05 && L > 0.8, cup = r.range(-0.0015, 0.0035), tilt = r.range(-0.0018, 0.0018), ph = r.range(0, 6), pop = r.next() < 0.05 ? r.range(0.004, 0.011) : 0, end = r.sign(), drop = pop > 0 ? r.range(0, 0.008) : 0;
          const o: BoardOpts = {
            bevel: 0.0022, segs: Math.max(1, Math.round(L / 0.45)), rnd: r.next(), v0: u0 + 6.15, back: false, cutA: i === 0 && p0 === a ? cutA : 0, cutB: i === cuts.length - 2 && q0 === b ? cutB : 0,
            w: 3 + (replaced ? 0.97 : (w.f === FRONT ? 0 : 0.06) + (poor ? r.range(0.12, 0.42) : r.range(0, 0.05))), dirt: y < D.sill + 0.12 ? 0.35 : 0.04,
            warp: (pt, len) => {
              const t = pt.y / len, e = clamp(end > 0 ? (t - 0.72) / 0.28 : (0.28 - t) / 0.28);
              pt.z += cup * Math.sin(t * Math.PI) + e * e * pop * (pt.x < 0 ? 1 : 0.35); // sprung end
              pt.x += tilt * (t - 0.5) * 2 - 0.0022 * Math.sin((u0 + pt.y) * sagA + ph * 0.1) - e * e * drop;
              if (cracked && pt.x < -0.02 && t < 0.5) pt.x -= 0.004;
            },
          };
          const d = 0.0135, yc = y + hw / 2, n: P3 = [w.f.n[0], 0.115, w.f.n[2]];
          const g = beam(at3(w.f, u0, yc, d), at3(w.f, u1, yc, d), n, hw, 0.013, o), gn = g.attributes.normal!;
          // light the faces as if they leaned a touch inward: raking sun on a real lapped wall is stopped by the lip above, which the shadow map cannot resolve
          for (let q = 0; q < gn.count; q++) if (gn.getX(q) * w.f.n[0] + gn.getZ(q) * w.f.n[2] > 0.9) gn.setXYZ(q, w.f.n[0] * 0.9928, -0.12, w.f.n[2] * 0.9928);
          k.add('siding', g);
        }
      }
      y += exp; course++;
    }
    // corner boards: two planks butted, the front one overlapping
    if (w.gable) for (const [u, sgn] of [[w.u0, 1], [w.u1, -1]] as const) k.add('paint', beam(at3(w.f, u + sgn * 0.045 - sgn * 0.012, D.sill - 0.02, 0.019), at3(w.f, u + sgn * 0.045 - sgn * 0.012, D.plate + 0.03, 0.019), w.f.n, 0.092, 0.024, { bevel: 0.004, segs: 5, rnd: r.next(), w: r.range(0.02, 0.16), dirt: 0.08, warp: (p, L) => { p.z += 0.003 * Math.sin(p.y / L * 5); } }));
    else for (const [u, sgn] of [[w.u0, 1], [w.u1, -1]] as const) k.add('paint', beam(at3(w.f, u + sgn * 0.022, D.sill - 0.02, 0.018), at3(w.f, u + sgn * 0.022, D.plate - 0.02, 0.018), w.f.n, 0.1, 0.026, { bevel: 0.004, segs: 5, rnd: r.next(), w: r.range(0.02, 0.16), dirt: 0.08 }));
    // water table and frieze
    k.add('paint', beam(at3(w.f, w.u0 - 0.02, D.sill - 0.035, 0.022), at3(w.f, w.u1 + 0.02, D.sill - 0.035, 0.022), w.f.n, 0.07, 0.04, { bevel: 0.006, segs: 6, rnd: 0.3, w: 0.3, dirt: 0.5 }));
    if (!w.gable) k.add('paint', beam(at3(w.f, w.u0, D.plate - 0.075, 0.03), at3(w.f, w.u1, D.plate - 0.075, 0.03), w.f.n, 0.13, 0.022, { segs: 6, rnd: 0.6, w: 0.05, dirt: 0.2 }));
    else for (const s2 of [-1, 1]) { const c = (w.u0 + w.u1) / 2, off = 0.075; k.add('paint', beam(at3(w.f, c + s2 * (D.half + 0.0), D.plate - off, 0.028), at3(w.f, c + s2 * 0.0, D.ridge - off, 0.028), w.f.n, 0.12, 0.022, { segs: 5, rnd: 0.2 + s2 * 0.1, w: 0.06, dirt: 0.15 })); }
  }
}

/** Double-hung sash window with casing, putty-bevelled muntins, wavy panes, curtain and a lit room behind. */
export function buildWindow(k: Kit, f: Frame, o: Opening, st: { cols: number; rows: number; curtain: 'lace' | 'drape' | 'half' | 'none'; single?: boolean; wall?: P3; cloth?: P3; raise?: number }) {
  const r = k.rng, { u, y, w, h } = o, hw = w / 2, pw = () => r.range(0.02, 0.16), B = (a: P3, b: P3, bw: number, t: number, op: BoardOpts = {}, face: P3 = f.n) => k.add('paint', beam(a, b, face, bw, t, { bevel: 0.0028, rnd: r.next(), w: pw(), segs: 2, ...op }));
  const tl = r.range(-0.004, 0.004);
  // casing: side boards run past the sill, head casing with a sloped drip cap
  for (const s of [-1, 1]) B(at3(f, u + s * (hw + 0.042), y - 0.02, 0.03), at3(f, u + s * (hw + 0.042) + tl, y + h + 0.012, 0.03), 0.084, 0.026, { segs: 3 });
  B(at3(f, u - hw - 0.1, y + h + 0.066, 0.033), at3(f, u + hw + 0.1, y + h + 0.066 + tl, 0.033), 0.108, 0.03);
  B(at3(f, u - hw - 0.125, y + h + 0.127, 0.036), at3(f, u + hw + 0.125, y + h + 0.127 + tl, 0.036), 0.018, 0.07, { w: 0.35 });
  B(at3(f, u - hw - 0.12, y - 0.018, 0.025), at3(f, u + hw + 0.12, y - 0.018, 0.025), 0.15, 0.034, { w: 0.42, bevel: 0.006, dirt: 0.15 }, [f.n[0] * 0.16, 1, f.n[2] * 0.16]);
  B(at3(f, u - hw - 0.085, y - 0.075, 0.03), at3(f, u + hw + 0.085, y - 0.075, 0.03), 0.075, 0.02, { dirt: 0.25, w: 0.18 });
  // jamb lining
  for (const s of [-1, 1]) k.add('paint', beam(at3(f, u + s * (hw + 0.006), y, -0.035), at3(f, u + s * (hw + 0.006), y + h, -0.035), [-s * f.u[0], 0, -s * f.u[2]], 0.13, 0.014, { rnd: r.next(), dirt: 0.35, w: 0.05 }));
  k.add('paint', beam(at3(f, u - hw, y + h + 0.006, -0.035), at3(f, u + hw, y + h + 0.006, -0.035), [0, -1, 0], 0.13, 0.014, { rnd: r.next(), dirt: 0.6 }));
  const sash = (y0: number, y1: number, d: number, bot: number) => {
    const S = 0.04, t = 0.03, j = 0.0;
    for (const s of [-1, 1]) B(at3(f, u + s * (hw - S / 2 - 0.003), y0, d), at3(f, u + s * (hw - S / 2 - 0.003), y1, d), S, t, { dirt: 0.08 });
    B(at3(f, u - hw + S, y0 + bot / 2, d), at3(f, u + hw - S, y0 + bot / 2, d), bot, t, { w: 0.25, dirt: 0.2 }); B(at3(f, u - hw + S, y1 - 0.0175, d), at3(f, u + hw - S, y1 - 0.0175, d), 0.035, t);
    const gx = w - 2 * S - 0.006, gy = y1 - y0 - bot - 0.035, x0 = u - gx / 2, yb = y0 + bot;
    for (let i = 1; i < st.cols; i++) B(at3(f, x0 + gx * i / st.cols, yb, d + 0.002), at3(f, x0 + gx * i / st.cols, yb + gy, d + 0.002), 0.019, 0.024, { segs: 1, bevel: 0.0065 });
    for (let i = 1; i < st.rows; i++) B(at3(f, x0, yb + gy * i / st.rows, d + 0.001), at3(f, x0 + gx, yb + gy * i / st.rows, d + 0.001), 0.019, 0.024, { segs: 1, bevel: 0.0065 });
    for (let i = 0; i < st.cols; i++) for (let q = 0; q < st.rows; q++) { // each pane sits a hair differently in its putty
      const a = x0 + gx * i / st.cols, b = yb + gy * q / st.rows, sx = gx / st.cols, sy = gy / st.rows, ta = r.range(-0.0022, 0.0022), tb = r.range(-0.0022, 0.0022), rn = r.next();
      const g = sheet(2, 2, (p, v) => [a + sx * p, b + sy * v, d - 0.004 + ta * (p - 0.5) + tb * (v - 0.5)], [sx, sy], (p, v) => [p * 2 - 1, v * 2 - 1, rn, 0]);
      k.add('glass', inFrame(f, g));
    }
    void j;
  };
  const rs = st.raise ?? 0;
  if (st.single) sash(y + 0.002, y + h - 0.002, -0.025, 0.045);
  else { const m = y + h * 0.5; sash(m - 0.018, y + h - 0.002, -0.018, 0.034); sash(y + 0.004 + rs, m + 0.018 + rs, -0.05, 0.058); }
  // room box: warm where the lamp stands, dark at the far side
  const wall = st.wall ?? [0.42, 0.36, 0.26], lim = f.n[0] === 0 ? [-D.hx, D.hx] : f.n[0] > 0 ? [D.zf, D.zb] : [-D.zb, -D.zf], dz = 0.55, lx = r.range(-0.3, 0.3), lit = (x: number, yy: number, z: number) => 0.12 + 1.15 * Math.exp(-((x - lx) ** 2 * 3 + (yy - 0.55) ** 2 * 1.6 + (z - 0.4) ** 2 * 1.2));
  const face = (fn: (a: number, b: number) => P3, sx: number, sy: number, c: P3, occ: number) => { const g = sheet(5, 5, fn, [sx, sy]); setAux(g, (p) => [lit(p.x - u, (p.y - y) / h, -p.z), occ, 0.3, 0]); k.add('glow', tint(inFrame(f, g), c)); };
  const X0 = Math.max(u - hw - 0.32, lim[0]! + 0.13), WX = Math.min(u + hw + 0.32, lim[1]! - 0.13) - X0, Y0 = y - 0.3, WY = h + 0.45;
  face((a, b) => [X0 + WX * a, Y0 + WY * b, -dz], WX, WY, wall, 0.8);
  face((a, b) => [X0, Y0 + WY * b, -0.12 - (dz - 0.12) * a], dz, WY, wall, 0.86); face((a, b) => [X0 + WX, Y0 + WY * b, -dz + (dz - 0.12) * a], dz, WY, wall, 0.86);
  face((a, b) => [X0 + WX * a, Y0 + WY, -0.12 - (dz - 0.12) * b], WX, dz, [0.4, 0.38, 0.33], 0.9); face((a, b) => [X0 + WX * a, Y0, -0.12 - (dz - 0.12) * b], WX, dz, [0.16, 0.1, 0.06], 0.88);
  const cloth = st.cloth ?? [0.5, 0.46, 0.38];
  const drape = (a: number, b: number, yb: number, yt: number, gather: number, rn: number) => {
    const n = Math.max(10, Math.round((b - a) * 90));
    const g = sheet(n, 6, (p, v) => { const pinch = gather * Math.exp(-(((v - 0.36) / 0.2) ** 2)), side = a < u ? 0 : 1, q = side ? 1 - (1 - p) * (1 - pinch) : p * (1 - pinch); return [a + (b - a) * q + 0.004 * Math.sin(v * 5 + rn * 9), yb + (yt - yb) * v + 0.006 * Math.sin(p * 9 + rn * 7) * (1 - v), -0.105 + 0.014 * Math.sin(p * n * 0.95 + rn * 6 + v * 0.6) * (1.1 - v * 0.4) + 0.006 * wob(p * 6, v * 2, rn * 9)]; }, [(b - a) * 1.6, yt - yb]);
    setAux(g, (p) => [0.55 * lit(p.x - u, (p.y - y) / h, 0.25), 0.42, rn, 1]); k.add('glow', tint(inFrame(f, g), cloth));
  };
  const yt = y + h + 0.02;
  if (st.curtain === 'drape') { drape(u - hw - 0.02, u - hw * 0.12, y - 0.03, yt, 0.42, r.next()); drape(u + hw * 0.22, u + hw + 0.02, y - 0.03, yt, 0.3, r.next()); }
  if (st.curtain === 'half') { drape(u - hw - 0.02, u + hw * 0.06, y - 0.03, y + h * 0.52, 0, r.next()); drape(u + hw * 0.08, u + hw + 0.02, y - 0.02, y + h * 0.52, 0, r.next()); }
  if (st.curtain === 'lace') { drape(u - hw - 0.02, u + hw * 0.55, y - 0.03, yt, 0.12, r.next()); drape(u + hw * 0.62, u + hw + 0.02, y - 0.03, yt, 0.1, r.next()); }
}

/** Board shutter on two strap hinges; `ang` opens it from the wall, `drop` lets it hang off the lower hinge. */
export function buildShutter(k: Kit, f: Frame, uHinge: number, side: number, y: number, w: number, h: number, ang: number, roll: number) {
  const r = k.rng, parts: Geo[] = [], irons: Geo[] = [], n = 4, bw = w / n;
  for (let i = 0; i < n; i++) { const x = side * (bw * (i + 0.5)); parts.push(beam([x, r.range(-0.004, 0.004), 0], [x, h + r.range(-0.004, 0.004), 0], [0, 0, 1], bw - 0.003, 0.018, { segs: 3, rnd: r.next(), w: 1 + r.range(0.02, 0.25), dirt: 0.08, warp: (p, L) => { p.z += 0.003 * Math.sin(p.y / L * 3 + i); } })); }
  for (const yy of [0.14, h - 0.16]) {
    parts.push(beam([side * 0.012, yy, 0.02], [side * (w - 0.012), yy, 0.02], [0, 0, 1], 0.08, 0.02, { rnd: r.next(), w: 1.1, dirt: 0.1 }));
    irons.push(beam([-side * 0.012, yy, 0.0325], [side * w * 0.72, yy, 0.0325], [0, 0, 1], 0.026, 0.004, { rnd: r.next(), w: 1, dirt: 0.75, bevel: 0.001 }));
  }
  const place = (g: Geo) => inFrame(f, at(at(g, [0, 0, 0], [0, -side * ang, 0]), [uHinge, y, 0.05], [0, 0, roll]));
  k.add('paint', ...parts.map(place)); k.add('metal', ...irons.map(place));
}

export function buildDoor(k: Kit) {
  const r = k.rng, f = FRONT, { u, w, h } = D.door, y = D.floor, hw = w / 2;
  const P = (a: P3, b: P3, bw: number, t: number, o: BoardOpts = {}, n: P3 = f.n) => k.add('paint', beam(a, b, n, bw, t, { bevel: 0.003, segs: 3, rnd: r.next(), w: r.range(0.02, 0.12), ...o }));
  for (const s of [-1, 1]) { P(at3(f, u + s * (hw + 0.05), y, 0.032), at3(f, u + s * (hw + 0.05), y + h + 0.01, 0.032), 0.1, 0.028, { dirt: 0.12, w: 0.14 }); k.add('paint', beam(at3(f, u + s * (hw + 0.004), y, -0.02), at3(f, u + s * (hw + 0.004), y + h, -0.02), [-s, 0, 0], 0.13, 0.018, { rnd: r.next(), dirt: 0.3 })); }
  P(at3(f, u - hw - 0.115, y + h + 0.062, 0.035), at3(f, u + hw + 0.115, y + h + 0.06, 0.035), 0.115, 0.032); P(at3(f, u - hw - 0.14, y + h + 0.128, 0.042), at3(f, u + hw + 0.14, y + h + 0.126, 0.042), 0.02, 0.085, { w: 0.3 });
  k.add('paint', beam(at3(f, u - hw, y + h + 0.004, -0.02), at3(f, u + hw, y + h + 0.004, -0.02), [0, -1, 0], 0.13, 0.016, { dirt: 0.5 }));
  k.add('bare', beam(at3(f, u - hw - 0.03, y + 0.012, 0.0), at3(f, u + hw + 0.03, y + 0.012, 0.0), UP, 0.2, 0.026, { bevel: 0.009, segs: 8, rnd: 0.9, warp: (p, L) => { const c = 1 - Math.min(1, Math.abs(p.y / L - 0.52) * 2.6); if (p.z > 0) p.z -= 0.009 * c * c; } })); // threshold dished by boots
  // leaf: stiles, rails, four raised-and-fielded panels
  const d = -0.045, G = (a: P3, b: P3, bw: number, t: number, o: BoardOpts = {}) => P(a, b, bw, t, { w: 1 + r.range(0.0, 0.08), dirt: 0.06, ...o }), L = u - hw + 0.004, R = u + hw - 0.004, st = 0.115, yb = y + 0.03, yt = y + h - 0.005;
  for (const x of [L + st / 2, R - st / 2, u]) G(at3(f, x, yb, d), at3(f, x, yt, d), x === u ? 0.1 : st, 0.04);
  const rails: [number, number][] = [[yb + 0.12, 0.24], [yb + 0.93, 0.19], [yt - 0.06, 0.12]];
  for (const [yy, bw] of rails) for (const [a, b] of [[L + st, u - 0.05], [u + 0.05, R - st]] as const) G(at3(f, a, yy, d), at3(f, b, yy, d), bw, 0.04, { segs: 1, dirt: yy < 0.7 ? 0.35 : 0.06, w: yy < 0.7 ? 1.18 : 1.02 });
  for (const [a, b] of [[L + st, u - 0.05], [u + 0.05, R - st]] as const) for (const [q0, q1] of [[yb + 0.24, yb + 0.835], [yb + 1.025, yt - 0.12]] as const) {
    G(at3(f, (a + b) / 2, q0, d - 0.016), at3(f, (a + b) / 2, q1, d - 0.016), b - a, 0.012, { bevel: 0.001, dirt: 0.6 });
    G(at3(f, (a + b) / 2, q0 + 0.035, d - 0.007), at3(f, (a + b) / 2, q1 - 0.035, d - 0.007), b - a - 0.07, 0.024, { bevel: 0.0115 });
  }
  // worn brass knob, rose and key plate
  const ky = yb + 0.95, kx = R - 0.055;
  k.add('metal', inFrame(f, at(setAux(lathe([[0, 0.058], [0.012, 0.0575], [0.021, 0.053], [0.0265, 0.044], [0.0265, 0.036], [0.021, 0.027], [0.012, 0.022], [0.0095, 0.012], [0.012, 0.006], [0.0, 0.004]], 24), (p) => [clamp((p.y - 0.02) / 0.03), 0, 0.3, 2]), [kx, ky, d + 0.02], [Math.PI / 2, 0, 0])));
  k.add('metal', beam(at3(f, kx, ky - 0.095, d + 0.021), at3(f, kx, ky + 0.05, d + 0.021), f.n, 0.046, 0.004, { w: 2, bevel: 0.0018, rnd: 0.6 }));
  k.add('metal', inFrame(f, at(setAux(lathe([[0, 0.003], [0.0038, 0.0028], [0.0042, 0]], 10), [0, 1, 0.2, 1]), [kx, ky - 0.062, d + 0.022], [Math.PI / 2, 0, 0])));

  // screen door, ajar, hung on the left jamb with its bottom rail a little out of square
  const W = w + 0.01, H = h - 0.03, sp: Geo[] = [], S = (a: P3, b: P3, bw: number, t = 0.026, o: BoardOpts = {}) => sp.push(beam(a, b, [0, 0, 1], bw, t, { bevel: 0.003, rnd: r.next(), segs: 3, w: r.range(0.08, 0.26), dirt: 0.08, ...o }));
  S([0.035, 0, 0], [0.035, H, 0], 0.07); S([W - 0.035, 0, 0], [W - 0.035, H, 0], 0.07, 0.026, { w: 0.24 });
  S([0.07, 0.09, 0], [W - 0.07, 0.09, 0], 0.18, 0.026, { w: 0.34, dirt: 0.3 }); S([0.07, 0.86, 0], [W - 0.07, 0.86, 0], 0.08); S([0.07, H - 0.04, 0], [W - 0.07, H - 0.04, 0], 0.08);
  S([W / 2, 0.18, 0], [W / 2, 0.82, 0], 0.022, 0.016); // kick brace where the dog pushed
  const scr = (y0: number, y1: number, belly: number) => sheet(8, 8, (a, b) => [0.07 + (W - 0.14) * a, y0 + (y1 - y0) * b, 0.004 + belly * Math.sin(a * Math.PI) * Math.sin(b * Math.PI) * (1 + 0.5 * Math.sin(a * 5 + b * 3))], [W - 0.14, y1 - y0], [0, 0, 0.4, 1]);
  const ang = 0.6, put = (g: Geo) => inFrame(f, at(g, [u - hw - 0.005, y + 0.035, 0.062], [0, -ang, 0.006]));
  k.add('paint', ...sp.map(put)); k.add('glass', put(scr(0.18, 0.82, 0.012)), put(scr(0.9, H - 0.08, 0.004)));
  k.add('metal', put(rod([[W - 0.035, 0.98, 0.013], [W - 0.035, 0.985, 0.045], [W - 0.035, 1.09, 0.045], [W - 0.035, 1.1, 0.013]], 0.005, 12, 8, [0.4, 0.1, 0.5, 1])));
  for (const yy of [0.2, H - 0.25]) k.add('metal', put(rod([[0.0, yy, 0.016], [0.0, yy + 0.08, 0.016]], 0.006, 2, 8, [0.2, 0.7, 0.4, 1])));
  // return spring from jamb to door
  const hel: P3[] = []; for (let i = 0; i <= 90; i++) { const t = i / 90, a = t * 14 * Math.PI * 2; hel.push([0.05 + 0.2 * t, 1.18 + Math.cos(a) * 0.006, -0.02 - 0.02 * t + Math.sin(a) * 0.006]); }
  k.add('metal', put(rod(hel, 0.0011, 150, 4, [0.2, 0.55, 0.4, 1])));
}

export function buildFoundation(k: Kit) {
  const r = k.rng; let seed = 100;
  const core = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) => { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; k.add('stone', at(stone(x1 - x0, y1 - y0, z1 - z0, ++seed, [10, 1, 8], 1, 40), [cx, (y0 + y1) / 2, cz], [0, 0, 0], [0.97, 0.99, 0.97])); };
  core(-D.hx - 0.02, D.hx + 0.02, D.zf - 0.02, D.zb + 0.02, -0.36, D.sill - 0.03);
  for (const w of WALLS) {
    if (w.f === FRONT) continue;
    for (const [x, y, sw, sh] of rubble(w.u1 - w.u0 + 0.1, D.sill - 0.035 + 0.35, 0.086, r, 5)) k.add('stone', inFrame(w.f, at(stone(sw - 0.004, sh - 0.004, 0.17, ++seed, sw > 0.2 ? [4, 3, 2] : [3, 2, 2], 0, 8, -1), [w.u0 - 0.05 + x + sw / 2, -0.35 + y + sh / 2, -0.035 + r.range(-0.012, 0.014)], [r.range(-0.04, 0.04), r.range(-0.04, 0.04), r.range(-0.06, 0.06)])));
  }
  // porch piers and a few tumbled stones
  for (const [x, z] of [[-1.98, -2.1], [-0.86, -2.12], [0.4, -2.12], [1.98, -2.1], [1.98, -1.25], [-1.98, -1.25]] as const) for (const [y, h, s] of [[-0.24, 0.24, 0.34], [-0.03, 0.2, 0.31], [0.13, 0.14, 0.27]] as const) k.add('stone', at(stone(s, h, s * 0.9, ++seed), [x + r.range(-0.01, 0.01), y, z], [0, r.range(-0.3, 0.3), 0]));
}

export function buildChimney(k: Kit) {
  const r = k.rng, zc = D.zc, xw = -D.hx - 0.005; let seed = 500;
  // [y, width (z), depth out from the wall]
  const prof: [number, number, number][] = [[-0.36, 0.98, 0.43], [1.5, 0.96, 0.42], [1.95, 0.86, 0.4], [2.45, 0.58, 0.37], [4.66, 0.54, 0.36]];
  const dim = (y: number): [number, number] => { for (let i = 1; i < prof.length; i++) if (y <= prof[i]![0]) { const a = prof[i - 1]!, b = prof[i]!, t = clamp((y - a[0]) / (b[0] - a[0])); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; } const l = prof[prof.length - 1]!; return [l[1], l[2]]; };
  // mortar core
  const ny = 40, core = sheet(20, ny, (a, b) => { const y = prof[0]![0] + (4.65 + 0.36) * b, [w, d] = dim(y), hw = w / 2 - 0.022, dd = d - 0.022, per = 2 * (w - 0.044) + 2 * dd; let s = a * per; const q = (z: number, x: number): P3 => [xw - x, y, zc + z]; if (s < dd) return q(-hw, s); s -= dd; if (s < 2 * hw) return q(-hw + s, dd); s -= 2 * hw; if (s < dd) return q(hw, dd - s); return q(hw - (s - dd), 0.0); }, [2.6, 5], [0, 0, 0.5, 1]);
  k.add('stone', core);
  const lay = (y0: number, y1: number, cell: number) => {
    const ym = (y0 + y1) / 2, [wm, dm] = dim(ym);
    const one = (w: number, h: number, dp: number, y: number, z: number, x: number, ry: number, cull: number) => k.add('stone', at(stone(w - 0.003, h - 0.003, dp, ++seed, w > 0.17 ? [4, 3, 2] : [3, 2, 2], 0, 8, cull), [xw - x, y, z], [r.range(-0.05, 0.05), ry + r.range(-0.04, 0.04), r.range(-0.04, 0.04)]));
    for (const [a, b, w, h] of rubble(wm, y1 - y0, cell, r, 5)) { const y = y0 + b + h / 2, [wy, dy] = dim(y), s = wy / wm; one(w * s, h, 0.15, y, zc + (a + w / 2 - wm / 2) * s, dy - 0.068 + r.range(-0.012, 0.01), Math.PI / 2, 1); }
    if (y0 > 2.4) for (const [a, b, w, h] of rubble(wm, y1 - 3.6, cell, r, 4)) one(w, h, 0.13, 3.6 + b + h / 2, zc + a + w / 2 - wm / 2, 0.06, Math.PI / 2, -1); // clear of the gable above the roof
    for (const sg of [-1, 1]) for (const [a, b, w, h] of rubble(dm - 0.11, y1 - y0, cell, r, 4)) { const y = y0 + b + h / 2, [wy, dy] = dim(y); one(w, h, 0.14, y, zc + sg * (wy / 2 - 0.066 + r.range(-0.01, 0.008)), (a + w / 2) * ((dy - 0.11) / (dm - 0.11)), 0, -sg); }
  };
  lay(-0.35, 1.86, 0.077); lay(1.86, 2.47, 0.07); lay(2.47, 4.67, 0.066);
  // capping slabs, crown and clay pot
  for (const [z, s] of [[-0.16, 0.35], [0.17, 0.34]] as const) k.add('stone', at(stone(0.47, 0.065, s, ++seed, [6, 2, 4], 0, 8), [xw - 0.18, 4.7, zc + z], [0.01, 0.02 * z, 0.015]));
  k.add('stone', at(stone(0.36, 0.1, 0.42, ++seed, [6, 3, 6], 1, 3), [xw - 0.18, 4.755, zc]));
  k.add('stone', at(setAux(lathe([[0.098, 0], [0.104, 0.02], [0.1, 0.035], [0.092, 0.05], [0.086, 0.2], [0.083, 0.285], [0.094, 0.295], [0.1, 0.31], [0.099, 0.335], [0.09, 0.345], [0.076, 0.342], [0.072, 0.31], [0.07, 0.1]], 28), (p) => [0, p.y > 0.27 ? 0.6 : 0.15, 0.62, 2]), [xw - 0.18, 4.775, zc], [0.025, 0, -0.03]));
  return [xw - 0.18, 5.12, zc] as P3;
}
void BACK;
