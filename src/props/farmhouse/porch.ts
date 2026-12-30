/** Porch: floor, steps, posts, brackets, railing. */
import * as THREE from 'three/webgpu';
import { at, extrude, setAux, type P3 } from '../../geo/builders.ts';
import { beam, type BoardOpts, type Kit } from './parts.ts';
import { porchY } from './roof.ts';
import { D, UP } from './dims.ts';

export function buildPorch(k: Kit) {
  const r = k.rng, F = D.floor, pf = D.porchFront;
  // floor boards run out from the wall; the line from steps to door is scoured pale and dished
  for (let x = -D.hx - 0.01; x < D.hx - 0.02;) {
    const w = Math.min(r.pick([0.105, 0.118, 0.13]), D.hx + 0.012 - x), c = x + w / 2, walk = Math.exp(-(((c - D.door.u) / 0.36) ** 2)), sit = Math.exp(-(((c - 1.0) / 0.35) ** 2)) * 0.4; x += w + r.range(0.0025, 0.006);
    const end = r.range(-0.012, 0.012), cup = r.range(-0.0015, 0.0022), up = r.range(-0.0012, 0.0016);
    const o: BoardOpts = { back: false, bevel: 0.004, segs: 6, rnd: walk > 0.4 ? r.range(0.72, 0.99) : r.range(0.1, 0.7), dirt: 0.4 * (1 - Math.min(1, walk * 1.3 + sit)), v0: r.range(0, 3), warp: (p, L) => { p.z += cup * (1 - (p.x / w * 2) ** 2) + up - 0.005 * walk * Math.sin(Math.min(1, p.y / L + 0.1) * Math.PI) + 0.0015 * Math.sin(p.y * 4 + c * 9); } };
    k.add('bare', beam([c, F - 0.014, D.zf + 0.01], [c, F - 0.014, pf - 0.025 + end], UP, w, 0.028, o));
  }
  const P = (a: P3, b: P3, n: P3, w: number, t: number, o: BoardOpts = {}) => k.add('paint', beam(a, b, n, w, t, { rnd: r.next(), bevel: 0.004, segs: 6, w: r.range(0.1, 0.3), dirt: 0.2, ...o }));
  P([-2.08, F - 0.1, pf + 0.008], [2.08, F - 0.1, pf + 0.008], [0, 0, -1], 0.14, 0.028, { w: 0.34, dirt: 0.35 });
  for (const s of [-1, 1]) P([s * 2.075, F - 0.1, D.zf - 0.02], [s * 2.075, F - 0.1, pf + 0.02], [s, 0, 0], 0.14, 0.028, { w: 0.32, dirt: 0.35 });
  for (const x of [-1.4, -0.7, 0, 0.7, 1.4]) k.add('bare', beam([x, F - 0.095, D.zf], [x, F - 0.095, pf + 0.03], [1, 0, 0], 0.13, 0.045, { rnd: r.next(), dirt: 0.7 }));

  // steps
  const cx = D.door.u, sw = D.stepW, sh = new THREE.Shape([[0.02, -0.14], [0.02, F - 0.03], [-0.02, F - 0.03], [-0.02, 0.21], [-0.29, 0.21], [-0.29, 0.09], [-0.58, 0.09], [-0.58, -0.14]].map(([a, b]) => new THREE.Vector2(a, b)));
  for (const x of [cx - sw / 2 + 0.07, cx + sw / 2 - 0.07, cx]) { const g = extrude(sh, 0.045, 0.003, 1); const u = g.attributes.uv!; for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i), u.getX(i)); k.add('bare', at(setAux(g, (p, n) => [0.1, 0.55 + 0.2 * Math.abs(n.y) + (p.y < 0.05 ? 0.15 : 0), 0.3 + 0.2 * x, 0]), [x, 0, pf], [0, -Math.PI / 2, 0])); }
  for (const [y, z] of [[0.24, pf - 0.075], [0.24, pf - 0.218], [0.12, pf - 0.375], [0.12, pf - 0.518]] as const) k.add('bare', beam([cx - sw / 2 + r.range(-0.012, 0.008), y - 0.017, z], [cx + sw / 2 + r.range(-0.008, 0.012), y - 0.017 + r.range(-0.004, 0.004), z + r.range(-0.004, 0.004)], UP, 0.138, 0.034, { bevel: 0.007, segs: 12, rnd: r.range(0.7, 0.98), dirt: 0.05, v0: r.range(0, 4), warp: (p, L) => { const t = p.y / L - 0.5; if (p.z > 0) p.z -= 0.009 * Math.exp(-((t / 0.2) ** 2)); p.z -= 0.004 * Math.cos(t * 3); } }));

  // chamfered posts with cap mouldings; plinth blocks let into the floor
  const beamY = porchY(-2.17) - 0.14 - 0.0575, postX = [-2.02, -0.9, 0.42, 2.02], pz = -2.17;
  postX.forEach((x, i) => {
    const y0 = F - 0.002, L = beamY - y0, hw = 0.047, bv = 0.018, lean = [0.006, -0.004, 0.009, -0.005][i]!;
    k.add('paint', beam([x, y0, pz], [x + lean, beamY, pz + 0.004], [0, 0, -1], hw * 2, hw * 2, { uvFollow: true, bevel: bv, segs: 34, rnd: r.next(), w: [0.14, 0.06, 0.09, 0.16][i]!, dirt: 0.06, warp: (p, l) => { const y = p.y, a = Math.min(1, Math.max(0, (y - 0.86) / 0.035)), b = Math.min(1, Math.max(0, (l - 0.32 - y) / 0.035)), c = Math.min(a, b), e = hw - bv; for (const q of ['x', 'z'] as const) if (Math.abs(Math.abs(p[q]) - e) < 1e-4) p[q] = Math.sign(p[q]) * (e + (bv - 0.0035) * (1 - c)); } }));
    const block = (y: number, h: number, w: number, dirt: number) => k.add('paint', beam([x + lean * (y / L), y, pz], [x + lean * (y / L), y + h, pz], [0, 0, -1], w, w, { bevel: 0.005, rnd: r.next(), w: 0.12 + dirt * 0.5, dirt }));
    block(F, 0.1, 0.114, 0.35); block(F + 0.1, 0.016, 0.104, 0.3); block(beamY - 0.03, 0.03, 0.124, 0.1); block(beamY - 0.05, 0.02, 0.108, 0.1); block(beamY - 0.31, 0.018, 0.11, 0.1);
    // sawn brackets; one has been gone for years
    for (const s of [-1, 1]) {
      if ((i === 0 && s < 0) || (i === 3 && s > 0) || (i === 2 && s > 0)) continue;
      const c = new THREE.Shape(); c.moveTo(0, 0); c.lineTo(0.23, 0); c.lineTo(0.23, -0.022); c.bezierCurveTo(0.16, -0.03, 0.15, -0.065, 0.115, -0.075); c.bezierCurveTo(0.09, -0.08, 0.085, -0.095, 0.07, -0.115); c.bezierCurveTo(0.045, -0.15, 0.028, -0.17, 0.022, -0.235); c.lineTo(0, -0.235); c.closePath();
      const hole = new THREE.Path(); hole.absarc(0.055, -0.05, 0.018, 0, Math.PI * 2, true); c.holes.push(hole);
      k.add('paint', at(setAux(extrude(c, 0.026, 0.003, 1, 6), [0.15, 0.08, r.next(), 0.1]), [x + lean + s * 0.047, beamY - 0.051, pz], [0, s < 0 ? Math.PI : 0, 0]));
    }
  });

  // railing
  const rail = (a: P3, b: P3, missing: number) => {
    const n: P3 = Math.abs(a[0] - b[0]) > Math.abs(a[2] - b[2]) ? [0, 0, -1] : [-1, 0, 0], L = Math.hypot(b[0] - a[0], b[2] - a[2]), ty = F + 0.735, by = F + 0.095, sag = (p: THREE.Vector3, l: number) => { p.x -= 0.006 * Math.sin((p.y / l) * Math.PI); };
    const q = (p: P3, y: number): P3 => [p[0], y, p[2]];
    k.add('paint', beam(q(a, ty), q(b, ty), UP, 0.078, 0.036, { bevel: 0.009, segs: 5, rnd: r.next(), w: 0.42, warp: (p) => { p.z -= 0.004 * Math.sin((p.y / L) * Math.PI); } }), beam(q(a, ty - 0.036), q(b, ty - 0.036), n, 0.036, 0.034, { segs: 4, rnd: r.next(), w: 0.1, dirt: 0.15 }), beam(q(a, by), q(b, by), n, 0.05, 0.042, { bevel: 0.006, segs: 5, rnd: r.next(), w: 0.3, dirt: 0.25, warp: sag }));
    const cnt = Math.round(L / 0.112);
    for (let i = 1; i < cnt; i++) {
      if (i === missing) continue;
      const t = i / cnt + r.range(-0.004, 0.004), x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, j = r.range(-0.006, 0.006);
      k.add('paint', beam([x, by + 0.02, z], [x + (n[2] ? j : 0), ty - 0.05, z + (n[0] ? j : 0)], n, 0.03, 0.028, { bevel: 0.004, rnd: r.next(), w: r.next() < 0.14 ? 0.5 : r.range(0.02, 0.18), dirt: 0.1 }));
    }
  };
  rail([-1.975, 0, pz], [-0.945, 0, pz], -1); rail([0.465, 0, pz], [1.975, 0, pz], 5); rail([-2.02, 0, pz + 0.045], [-2.02, 0, D.zf - 0.045], -1);
  k.add('paint', beam([-2.02, F, D.zf - 0.045], [-2.02, F + 0.78, D.zf - 0.045], [-1, 0, 0], 0.07, 0.05, { rnd: 0.4, w: 0.15, dirt: 0.15 }));
}
