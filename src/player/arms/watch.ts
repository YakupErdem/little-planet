/**
 * Hand-wound steel watch on a tired leather strap, built around the real wrist section of the left arm.
 * Local dial frame: x towards 3 o'clock (= the hand), y towards 12, z out of the wrist; millimetres, then placed in bind space.
 */
import * as THREE from 'three/webgpu';
import { TSL } from '../../core/tsl.ts';
import { bumpNormal, noise3 } from '../../core/shaderLib.ts';
import { at, extrude, lathe, merge, roundedBox, setAux, spline, sweep, type Geo } from '../../geo/builders.ts';
import { rest } from './hand.ts';
import { PROF, WATCH_T } from './layout.ts';
import { cross, mul, norm, perp, type V } from './vec.ts';

const TAU = Math.PI * 2, R = 17.6; // case radius, mm
/** part ids in aux.w */
const STEEL = 0, BRUSHED = 0.1, DIAL = 0.2, HOUR = 0.3, MIN = 0.4, SEC = 0.5, MARK = 0.6;
const id = (g: Geo, w: number, wear = 0): Geo => setAux(g, [wear, 0, 0, w]);

export interface Watch { solid: THREE.BufferGeometry; crystal: THREE.BufferGeometry; strap: THREE.BufferGeometry }
export function buildWatch(profile: Float32Array): Watch {
  const axis = norm(rest.elbow), radial = perp([0, 0, 1], axis), c = cross(axis, radial), dorsal = c[1] > 0 ? c : mul(c, -1);
  const row = (WATCH_T - PROF.t0) / PROF.dt, wrist = (a: number) => { const v = ((((a / TAU) % 1) + 1) % 1) * PROF.na, j = v | 0, f = v - j, i = row | 0, k = row - i, g = (x: number, y: number) => profile[x * PROF.na + (y % PROF.na)]!; return (g(i, j) * (1 - f) + g(i, j + 1) * f) * (1 - k) + (g(i + 1, j) * (1 - f) + g(i + 1, j + 1) * f) * k; };
  const A0 = (94 * Math.PI) / 180; // slightly towards the outside of the wrist, where watches settle
  const out: V = [0, 1, 2].map((i) => radial[i]! * Math.cos(A0) + dorsal[i]! * Math.sin(A0)) as V, x = mul(axis, -1), y = cross(out, x);
  // seat height: the case back touches the highest skin under it
  let seat = 0; for (let k = -6; k <= 6; k++) { const a = A0 + k * 0.06; seat = Math.max(seat, wrist(a) * Math.cos(a - A0)); }
  const M = new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...out)).setPosition(new THREE.Vector3(...axis).multiplyScalar(WATCH_T).addScaledVector(new THREE.Vector3(...out), seat + 0.2)).premultiply(new THREE.Matrix4().makeScale(1e-3, 1e-3, 1e-3));
  const turnUp = (g: Geo) => at(g, [0, 0, 0], [Math.PI / 2, 0, 0]); // lathe axis y -> z
  const parts: Geo[] = [];
  parts.push(id(turnUp(lathe([[0, 0], [R - 3.2, 0.05], [R - 1.6, 0.7], [R - 0.5, 1.9], [R, 2.6], [R, 6.1], [R - 0.25, 6.4]], 72)), BRUSHED));
  parts.push(id(turnUp(lathe([[R - 0.25, 6.4], [R - 0.5, 6.7], [R - 0.7, 7.5], [R - 1.3, 8.25], [R - 2.1, 8.4], [R - 2.45, 8.1], [R - 2.6, 7.2], [R - 2.6, 5.9]], 72)), STEEL, 0.35));
  parts.push(id(turnUp(lathe([[R - 2.6, 5.9], [R - 6, 6.05], [6, 6.12], [0.01, 6.14]], 64, 0)), DIAL));
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { // lugs: horns that curve down to the strap
    const s = new THREE.Shape(); s.moveTo(-1, 6.0); s.quadraticCurveTo(4.6, 6.0, 7.2, 1.0); s.quadraticCurveTo(7.8, -0.7, 6.6, -0.9); s.quadraticCurveTo(5.4, -0.7, 4.0, 1.1); s.lineTo(-1, 1.6); s.closePath();
    const g = extrude(s, 2.5, 0.45, 3, 10); g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, sy, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(sy, 0, 0))); g.translate(sx * 10.5, sy * (R - 3.4), 0); parts.push(id(g, STEEL, 0.4));
  }
  for (const sy of [-1, 1]) parts.push(id(at(sweep(spline([[-10, 0, 0], [0, 0, 0], [10, 0, 0]]), 0.75, 2, 8), [0, sy * (R + 2.2), 0.5]), STEEL));
  const crown: [number, number][] = [[0, 3.5], [1.7, 3.45], [2.35, 3.0], [2.5, 2.3], [2.5, 0.5], [2.2, 0], [0.9, 0], [0.9, -0.8]]; const cg = lathe(crown.reverse(), 72, 0.5), cp = cg.attributes.position!;
  for (let i = 0; i < cp.count; i++) { const a = Math.atan2(cp.getZ(i), cp.getX(i)), r = Math.hypot(cp.getX(i), cp.getZ(i)), h = cp.getY(i); if (r > 2.1 && h > 0.2 && h < 3) { const k = 1 - 0.07 * (0.5 + 0.5 * Math.cos(a * 24)); cp.setX(i, cp.getX(i) * k); cp.setZ(i, cp.getZ(i) * k); } } cg.computeVertexNormals();
  parts.push(id(at(cg, [R + 0.5, 0, 4.2], [0, 0, -Math.PI / 2]), BRUSHED, 0.5));
  // applied hour markers
  for (let h = 0; h < 12; h++) { const q = h % 3 === 0, L = q ? 3.3 : 2.5, W = q ? 1.05 : 0.7, a = (h / 12) * TAU, rr = R - 4.0 - L / 2, g = roundedBox(W, L, 0.45, 0.16, 1); const add = (dx: number) => parts.push(id(at(g.clone(), [Math.sin(a) * rr + Math.cos(a) * dx, Math.cos(a) * rr - Math.sin(a) * dx, 6.2], [0, 0, -a]), MARK)); if (h === 0) { add(-0.8); add(0.8); } else add(0); }
  // hands lie flat at 12 o'clock and are turned in the vertex shader
  const hand = (len: number, w: number, tail: number, z: number, w4: number) => { const s = new THREE.Shape(); s.moveTo(0, -tail); s.lineTo(w * 0.55, 0); s.lineTo(w, len * 0.22); s.lineTo(0.12, len); s.lineTo(-0.12, len); s.lineTo(-w, len * 0.22); s.lineTo(-w * 0.55, 0); s.closePath(); return id(at(extrude(s, 0.22, 0.06, 1, 2), [0, 0, z]), w4); };
  parts.push(hand(7.8, 0.85, 1.8, 6.6, HOUR), hand(11.6, 0.7, 2.2, 6.95, MIN));
  const sec = new THREE.Shape(); sec.moveTo(-0.32, -4); sec.lineTo(0.32, -4); sec.lineTo(0.09, 12.6); sec.lineTo(-0.09, 12.6); sec.closePath(); parts.push(id(at(extrude(sec, 0.14, 0.03, 1, 2), [0, 0, 7.25]), SEC), id(turnUp(lathe([[0.9, 6.2], [0.9, 7.3], [0.6, 7.5], [0, 7.52]], 16)), STEEL));
  const solid = merge(parts);
  const cr: [number, number][] = []; for (let i = 0; i <= 14; i++) { const u = i / 14; cr.push([(R - 2.45) * Math.cos(u * Math.PI * 0.5) ** 0.75 || 0, 8.0 + 2.5 * Math.sin((u * Math.PI) / 2) ** 0.8]); } const crystal = turnUp(lathe(cr, 56, 0));
  for (const g of [solid, crystal]) g.applyMatrix4(M);

  // ---- strap: a leather loop from lug to lug lying on the skin ----
  const barR = Math.hypot(R + 1.6, seat + 0.7), N = 84, start = Math.atan2(R + 1.0, seat + 0.7), prof8 = [[-1, 0.15], [-0.96, 0.8], [-0.86, 1], [-0.45, 1.03], [0, 1.05], [0.45, 1.03], [0.86, 1], [0.96, 0.8], [1, 0.15], [0.9, 0], [0, 0], [-0.9, 0]] as const, K = prof8.length, pos: number[] = [], uvs: number[] = [], idx: number[] = [], P = (a: number, h: number, t: number): V => { const r = h, ca = Math.cos(a), sa = Math.sin(a); return [0, 1, 2].map((i) => axis[i]! * t + (radial[i]! * ca + dorsal[i]! * sa) * r) as V; };
  let arc = 0, last: V | null = null; const wAt = (u: number) => 8.95 - 1.3 * Math.sin(u * Math.PI) ** 0.6;
  const sm: number[] = []; for (let i = 0; i <= N; i++) { const a = A0 + start + (i / N) * (TAU - 2 * start); let r = 0; for (let k = -3; k <= 3; k++) r += wrist(a + k * 0.07) / 7; sm.push(Math.max(r, wrist(a)) + 0.12); }
  for (let i = 0; i <= N; i++) {
    const u = i / N, a = A0 + start + u * (TAU - 2 * start), end = Math.min(u, 1 - u), k = THREE.MathUtils.smoothstep(end, 0, 0.13), th = 2.0 + 1.1 * (1 - THREE.MathUtils.smoothstep(end, 0.02, 0.16)), r0 = Math.max(sm[i]!, sm[i]! * k + (barR - th * 0.62) * (1 - k)), w = wAt(u), c0 = P(a, r0, WATCH_T); arc += last ? Math.hypot(c0[0] - last[0], c0[1] - last[1], c0[2] - last[2]) : 0; last = c0;
    for (let j = 0; j <= K; j++) { const [s, h] = prof8[j % K]!; pos.push(...P(a, r0 + h * th, WATCH_T + s * w)); uvs.push(s * w, arc); }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < K; j++) { const a = i * (K + 1) + j, b = a + K + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const strap = new THREE.BufferGeometry(); strap.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); strap.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); strap.setIndex(idx); strap.computeVertexNormals();
  { const p = strap.attributes.position!, n = strap.attributes.normal!, i = 40 * (K + 1) + 4, q = new THREE.Vector3().fromBufferAttribute(p, i).addScaledVector(new THREE.Vector3(...axis), -WATCH_T), nn = new THREE.Vector3().fromBufferAttribute(n, i); if (q.dot(nn) < 0) { for (let t = 0; t < idx.length; t += 3) { const s = idx[t + 1]!; idx[t + 1] = idx[t + 2]!; idx[t + 2] = s; } strap.setIndex(idx); strap.computeVertexNormals(); } }
  // tongue end and keepers lie over the strap on the far side, buckle on the underside
  const over = (a: number, h: number) => { const f = Math.min(N, Math.max(0, ((a - A0 - start) / (TAU - 2 * start)) * N)), i = Math.min(N - 1, f | 0); return sm[i]! + (sm[i + 1]! - sm[i]!) * (f - i) + h; };
  const loop = (a: number, hw: number, h: number, r: number): Geo => { const q = (s: number, up: number) => new THREE.Vector3(...P(a, over(a, up), WATCH_T + s)); return sweep(new THREE.CatmullRomCurve3([q(-hw, 0.4), q(-hw, h), q(-hw * 0.55, h + 0.5), q(hw * 0.55, h + 0.5), q(hw, h), q(hw, 0.4)], false, 'centripetal'), r, 24, 8); };
  const leather = merge([strap, setAux(loop(A0 + 2.28, 8.4, 2.9, 0.95), [0.4, 0, 0, 1]), setAux(loop(A0 + 1.92, 8.5, 2.9, 0.95), [0.4, 0, 0, 1])]); leather.scale(1e-3, 1e-3, 1e-3);
  const ab = A0 + Math.PI * 0.86, bq = (da: number, s: number, h: number) => new THREE.Vector3(...P(ab + da, over(ab + da, h), WATCH_T + s)), frame = new THREE.CatmullRomCurve3([bq(-0.13, -9.4, 2.6), bq(0.0, -10, 3.2), bq(0.15, -9.6, 3.3), bq(0.19, -7.5, 3.4), bq(0.19, 7.5, 3.4), bq(0.15, 9.6, 3.3), bq(0, 10, 3.2), bq(-0.13, 9.4, 2.6), bq(-0.15, 7.5, 2.4), bq(-0.15, -7.5, 2.4)], true, 'centripetal');
  const buckle = merge([id(sweep(frame, 0.85, 64, 8, false), STEEL, 0.6), id(sweep(new THREE.CatmullRomCurve3([bq(-0.15, 0, 2.8), bq(0, 0, 3.3), bq(0.2, 0, 4.2)]), 0.65, 10, 8), STEEL, 0.6)]); buckle.scale(1e-3, 1e-3, 1e-3);
  return { solid: merge([solid, buckle]), crystal, strap: leather };
}

export function createWatchMaterials(profile: Float32Array) {
  const { attribute, positionLocal, positionGeometry, uv, vec2, vec3, float, mix, smoothstep, step, sin, cos, atan, fract, abs, max, min, uniform, normalView, positionViewDirection, positionView } = TSL;
  // dial frame again, for shader-side coordinates
  const axis = norm(rest.elbow), radial = perp([0, 0, 1], axis), c = cross(axis, radial), dorsal = c[1] > 0 ? c : mul(c, -1), A0 = (94 * Math.PI) / 180, out: V = [0, 1, 2].map((i) => radial[i]! * Math.cos(A0) + dorsal[i]! * Math.sin(A0)) as V, X = mul(axis, -1), Y = cross(out, X); void profile;
  const ctr = vec3(...axis).mul(WATCH_T * 1e-3), vX = vec3(...X), vY = vec3(...Y), vZ = vec3(...out);
  const angles = uniform(new THREE.Vector3()), aux = attribute('aux', 'vec4'), pid = aux.w, is = (k: number) => step(k - 0.05, pid).mul(step(pid, k + 0.05));
  const m = new THREE.MeshStandardNodeMaterial(), q = positionLocal.sub(ctr), lx = q.dot(vX), ly = q.dot(vY), lz = q.dot(vZ), ang = is(HOUR).mul(angles.x).add(is(MIN).mul(angles.y)).add(is(SEC).mul(angles.z)), cs = cos(ang), sn = sin(ang); m.name = 'watch';
  m.positionNode = ctr.add(vX.mul(lx.mul(cs).add(ly.mul(sn)))).add(vY.mul(ly.mul(cs).sub(lx.mul(sn)))).add(vZ.mul(lz));
  const g = positionGeometry.sub(ctr), d = vec2(g.dot(vX), g.dot(vY)).mul(1000), r = d.length(), th = atan(d.x, d.y).div(TAU), n = noise3(positionGeometry.mul(37)), n2 = noise3(positionGeometry.mul(120));
  // printed dial: minute track, longer fives, maker's line, warm age at the rim
  const px = max(positionView.dFdx().length(), positionView.dFdy().length()).mul(1000), tick = (k: number, w: number) => { const u = abs(fract(th.mul(k).add(0.5)).sub(0.5)).div(k).mul(TAU).mul(r); return smoothstep(float(w).add(px.mul(0.6)), float(w).sub(px.mul(0.4)), u); }, ringBand = (a: number, b: number) => smoothstep(a - 0.05, a + 0.05, r).mul(smoothstep(b + 0.05, b - 0.05, r));
  const print = max(max(tick(60, 0.07).mul(ringBand(R - 3.95, R - 3.0)), tick(12, 0.17).mul(ringBand(R - 4.0, R - 2.95))), max(ringBand(R - 4.1, R - 3.98), smoothstep(0.28, 0.18, abs(d.y.sub(5.4))).mul(smoothstep(3.0, 2.8, abs(d.x))).mul(step(0.35, n2.b)).mul(0.7)));
  const patina = smoothstep(6, 15, r).mul(0.35).add(n.r.sub(0.5).mul(0.7)).add(smoothstep(0.62, 0.75, n2.r).mul(0.3)).clamp(0, 1), dialC = mix(mix(vec3(0.6, 0.54, 0.42), vec3(0.4, 0.29, 0.165), patina), vec3(0.03, 0.027, 0.025), print.mul(0.85));
  const steel = mix(vec3(0.52, 0.51, 0.48), vec3(0.36, 0.33, 0.28), smoothstep(0.45, 0.7, n.r).mul(0.6)), blued = vec3(0.02, 0.035, 0.09), gold = vec3(0.55, 0.4, 0.2), dark = is(HOUR).add(is(MIN)).add(is(SEC));
  m.colorNode = mix(mix(mix(steel, dialC, is(DIAL)), blued, dark), gold, is(MARK)); m.metalnessNode = mix(mix(float(1), float(0), is(DIAL)), float(0.85), dark);
  const scr = noise3(vec3(positionGeometry.x.mul(30), positionGeometry.y.mul(260), positionGeometry.z.mul(30))).b;
  m.roughnessNode = mix(float(0.2).add(is(BRUSHED).mul(0.16)).add(n.r.sub(0.4).max(0).mul(0.5)).add(scr.mul(0.14)), float(0.55), is(DIAL)).clamp(0.12, 0.8); m.aoNode = mix(float(1), smoothstep(R - 2.4, R - 4.5, r).mul(0.5).add(0.5), is(DIAL));

  // crystal: only adds its reflection
  const glass = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0x000000 }); glass.roughnessNode = float(0.05).add(smoothstep(0.6, 0.66, noise3(positionGeometry.mul(vec3(50, 420, 60))).b).mul(0.16));

  const l = new THREE.MeshStandardNodeMaterial(), u = uv(), isLoop = aux.w, s = u.x.div(8.2), ln = noise3(positionGeometry.mul(23)), cr = noise3(positionGeometry.mul(vec3(130, 140, 135)).add(ln.xyz.mul(0.4))).g, edge = smoothstep(0.78, 1.04, abs(s)).mul(isLoop.oneMinus());
  const st = smoothstep(0.24, 0.12, abs(abs(u.x).sub(6.6))).mul(smoothstep(0.16, 0.26, fract(u.y.mul(0.42)))).mul(isLoop.oneMinus()).mul(step(0.12, normalView.dot(positionViewDirection)));
  let lc = mix(vec3(0.115, 0.058, 0.029), vec3(0.22, 0.128, 0.068), edge.mul(0.75).add(ln.r.sub(0.45).mul(1.3)).add(aux.x.mul(0.3)).clamp(0, 1)); lc = mix(lc, vec3(0.045, 0.027, 0.017), smoothstep(0.5, 0.85, cr).mul(0.3).add(smoothstep(0.55, 0.75, ln.a).mul(0.45)).clamp(0, 0.8)); lc = mix(lc, vec3(0.27, 0.215, 0.14), st.mul(0.7));
  l.colorNode = lc; l.normalNode = bumpNormal(cr.mul(-0.00005).add(ln.b.mul(0.00012)).add(st.mul(0.00018))); l.roughnessNode = float(0.52).add(ln.r.sub(0.5).mul(0.45)).add(edge.mul(0.12)).clamp(0.3, 0.9); void min;
  const set = (t: number) => { // reads 16:41 at time zero; the balance beats five times a second
    const sec = Math.floor(t * 5) / 5, tot = 16 * 3600 + 41 * 60 + 12 + sec; angles.value.set((((tot / 43200) % 1) * TAU), ((tot / 3600) % 1) * TAU, ((tot / 60) % 1) * TAU);
  };
  return { solid: m as THREE.Material, glass: glass as THREE.Material, strap: l as THREE.Material, set };
}
