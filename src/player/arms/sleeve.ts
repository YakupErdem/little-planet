/**
 * Rolled chambray sleeve: one continuous cloth surface from the shoulder, over the bent elbow, tucked under and
 * out into the rolled cuff, round its fold and back inside. Built in bind space (left hand, metres) and skinned.
 */
import * as THREE from 'three/webgpu';
import { fbm, perlin, smoothstep } from '../../core/noise.ts';
import { B, rest } from './hand.ts';
import { CUFF_T, PROF, WATCH_T } from './layout.ts';
import { add, cross, dot, lerp, mul, norm, perp, sub, type V } from './vec.ts';
void WATCH_T;
const NA = 92, TAU = Math.PI * 2;
/** cloth attribute aCloth: ao, wear/fade, stitch coordinate (mm from the hem line, biased), layer id */
export function buildSleeve(profile: Float32Array, side: 0 | 1): THREE.BufferGeometry {
  const E = rest.elbow, S = rest.shoulder, axis = norm(E), up = norm(sub(S, E)), EL = Math.hypot(...E), UL = Math.hypot(...sub(S, E)), sd = side * 13.7 + 2.1;
  const radial = perp([0, 0, 1], axis), dorsal = (() => { const c = cross(axis, radial); return c[1] > 0 ? c : mul(c, -1); })();
  // cross-section frame carried round the elbow: `ant` points into the bend, `lat` is the hinge axis (outside of the arm)
  const lat = rest.hinge, antAt = (t: V): V => { const a = cross(t, lat); return dot(a, sub(add(S, mul(E, 1), -0), E)) === 0 ? a : a; };
  const flip = dot(antAt(axis), sub(S, E)) > 0 ? 1 : -1, ant = (t: V): V => mul(norm(antAt(t)), flip);
  const armR = (t: number, a: number) => { const u = Math.min(PROF.nt - 1.001, Math.max(0, (t - PROF.t0) / PROF.dt)), v = ((((a / TAU) % 1) + 1) % 1) * PROF.na, i = u | 0, j = v | 0, fu = u - i, fv = v - j, g = (x: number, y: number) => profile[x * PROF.na + (y % PROF.na)]!; return (g(i, j) * (1 - fv) + g(i, j + 1) * fv) * (1 - fu) + (g(i + 1, j) * (1 - fv) + g(i + 1, j + 1) * fv) * fu; };
  const phase = Math.atan2(dot(lat, dorsal), dot(lat, radial)), sgn = (() => { const a = ant(axis), pa = Math.atan2(dot(a, dorsal), dot(a, radial)); return Math.sin(pa - phase) > 0 ? 1 : -1; })();
  /** centre line by signed distance s from the elbow (negative = forearm side), rounded corner */
  const BEND = 74, centre = (s: number): { c: V; t: V } => {
    if (s <= -BEND) return { c: add(E, axis, s), t: axis }; if (s >= BEND) return { c: add(E, up, s), t: up };
    const q = (s + BEND) / (2 * BEND), a = add(E, axis, -BEND), b = add(E, up, BEND), p0 = lerp(a, E, q), p1 = lerp(E, b, q); return { c: lerp(p0, p1, q), t: norm(sub(p1, p0)) };
  };
  interface Row { s: number; r: (a: number, s: number) => number; layer: number; hem: number; ao: number; edge?: number }
  const rows: Row[] = [], ease = (a: number, s: number) => { // a: 0 outside, pi/2 into the bend
    const fore = armR(EL + Math.min(s, -14), phase + sgn * a), upper = 46 + 4 * Math.cos(a * 2) + 9 * smoothstep(60, UL, s), k = smoothstep(-40, 60, s); return fore * (1 - k) + upper * k;
  };
  /** cloth crest: narrow and round on top, wide valleys, never a sine */
  const ridge = (x: number) => { const v = Math.sin(x * 0.5); return (1.05 - Math.sqrt(v * v + 0.06)) * 1.15; };
  const folds = (a: number, s: number) => {
    const inB = Math.max(0, Math.sin(a)), outB = Math.max(0, -Math.sin(a)), n = fbm(Math.cos(a) * 1.3 + sd, Math.sin(a) * 1.3, s * 0.012, 3), n2 = perlin(Math.cos(a) * 2.2, Math.sin(a) * 2.2 + sd, s * 0.02);
    const bend = Math.exp(-((s / 46) ** 2)), comp = ridge(s * 0.3 + Math.cos(a) * 2.6 + n * 3 + sd) * 10 * bend * (inB ** 0.7 * 0.95 + 0.16);
    const fan = ridge(a * 5.5 + s * 0.045 * Math.sign(Math.cos(a)) + n * 2.2) * 5.5 * Math.exp(-(((Math.abs(s) - 40) / 36) ** 2)) * (1 - inB * 0.5);
    const spiral = (ridge(a * 2 + s * 0.05 + n * 3 + sd) * 7.5 + ridge(-a * 3 + s * 0.06 + n2 * 2 + sd * 2) * 4.5 * smoothstep(-0.25, 0.3, n)) * smoothstep(30, 90, s), gather = ridge(a * 7 + n * 3 + s * 0.03) * 4.5 * smoothstep(8, -22, s) * smoothstep(-66, -30, s);
    return comp + fan + spiral + gather + n * 3.5 + n2 * 0.7 + outB * 5 * smoothstep(20, 110, s) * 1.3;
  };
  const cuffS = CUFF_T - EL, bandTop = cuffS + 60; // cuff spans s in [cuffS, bandTop]
  // shoulder -> elbow -> under the cuff
  const N1 = 80; for (let i = 0; i <= N1; i++) { const u = i / N1, s = UL + 26 + (bandTop - 8 - UL - 26) * u; rows.push({ s, r: (a, q) => { const cap = q > UL - 6 ? Math.sqrt(Math.max(0.0004, 1 - ((q - UL + 6) / 33) ** 2)) : 1, tuck = smoothstep(bandTop + 13, bandTop - 2, q); return (ease(a, q) + 5 + folds(a, q) * (1 - tuck * 0.75) + tuck * 0.5) * cap; }, layer: 0, hem: 60, ao: 1 - 0.55 * smoothstep(bandTop + 9, bandTop - 1, s) }); }
  // rolled cuff: [distance from distal fold, height above the arm, layer, hem coordinate, ao, edge wear]
  const band = (d: number, h: number, layer: number, ao: number, edge = 0) => rows.push({ s: cuffS + d, layer, ao, edge, hem: layer === 1 ? 60 - d : 60, r: (a, q) => { const fat = 1 + 0.16 * Math.sin(a * 2 + sd) + 0.2 * perlin(Math.cos(a) * 1.6 + sd, Math.sin(a) * 1.6, d * 0.02), wr = perlin(Math.cos(a) * 3.2 + sd, Math.sin(a) * 3.2, d * 0.05 + a * 0.4) * 2.1 + (ridge(a * 7 + d * 0.09 + sd * 2) - 0.4) * 1.1; return armR(EL + q, phase + sgn * a) + 1.4 + Math.max(0, -Math.sin(a)) * 2.6 + Math.max(0, Math.cos(a + 2.2)) * 1.6 + h * fat + wr * Math.min(1, h / 5); } });
  band(56, 3, 1, 0.3); band(59, 4.4, 1, 0.5); band(60.2, 5.7, 1, 0.85, 1); band(59.8, 6.9, 1, 1, 1); band(57.6, 7.5, 1, 1, 0.4);
  for (const d of [52, 46, 40, 35]) band(d, 7.4 + Math.sin(d * 0.2) * 0.5, 1, 1);
  band(32.4, 7.7, 1, 1, 0.5); band(31.4, 7.4, 1, 0.9, 1); band(31.0, 6.4, 2, 0.5); band(29.5, 6.2, 2, 0.68); // edge of the outer turn
  for (const d of [25, 19, 13, 8]) band(d, 6.5 + (8 - d) * 0.02, 2, 1);
  band(4, 6.4, 2, 1, 0.2); band(1.5, 5.7, 2, 1, 0.6); band(0.2, 4.4, 2, 0.95, 1); band(0.1, 3.0, 2, 0.75, 0.8); band(1.6, 1.9, 2, 0.45); band(9, 1.3, 2, 0.2); band(26, 0.8, 2, 0.08);

  const W = NA + 1, nv = rows.length * W, pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), cl = new Float32Array(nv * 4), sj = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4), idx: number[] = [], m = side ? -1 : 1;
  let along = 0; const prev: V[] = [];
  rows.forEach((row, i) => {
    let step = 0;
    for (let j = 0; j <= NA; j++) {
      const a = (j / NA) * TAU, cuff = row.layer > 0 || row.s < bandTop + 14 ? smoothstep(bandTop + 40, bandTop, row.s) : 0;
      // a hand-rolled cuff is never square to the arm
      const s = row.s + cuff * (3.4 * Math.sin(a + 0.9 + sd) + 1.9 * perlin(Math.cos(a) * 1.7 + sd, Math.sin(a) * 1.7, 4) + (row.layer === 1 ? 2.2 * Math.sin(a * 1 + 2.4) : 0)), f = centre(s), r = row.r(a, s), A = ant(f.t);
      let p = add(add(f.c, lat, Math.cos(a) * r), A, Math.sin(a) * r);
      if (row.layer === 0 && s < 34 && s > -40) { const deep = Math.max(0, Math.sin(a)); p = add(p, add(axis, up, -1), 0 * deep); }
      const k = i * W + j; pos.set([p[0] * 1e-3, p[1] * 1e-3, p[2] * 1e-3 * m], k * 3); uv.set([(j / NA) * 0.36 + side * 10, 0], k * 2);
      cl.set([row.ao, Math.min(1, row.edge ?? 0), Math.min(1, Math.max(0, row.hem / 60)), row.layer / 2], k * 4);
      if (prev[j]) step += Math.hypot(...sub(p, prev[j]!)); prev[j] = p;
      // weights: forearm twist bones, a half-angle bone at the elbow, upper arm
      const wU = smoothstep(-6, 62, s), wF = 1 - smoothstep(-62, 6, s), wE = Math.max(0, 1 - wU - wF), t = EL + s, kb = Math.min(1, Math.max(0, (t - 128) / 98));
      const ws = [wU, wE, wF * kb, wF * (1 - kb)], q = ws.map((x) => Math.round(x * 255)); q[ws.indexOf(Math.max(...ws))]! += 255 - q.reduce((x, y) => x + y, 0);
      sj.set([B.upper, B.elbow, B.foreA, B.foreB], k * 4); sw.set(q, k * 4);
    }
    along += i ? step / (NA + 1) : 0; for (let j = 0; j <= NA; j++) uv[(i * W + j) * 2 + 1] = along * 1e-3;
    if (i) for (let j = 0; j < NA; j++) { const a = (i - 1) * W + j; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('skinIndex', new THREE.BufferAttribute(sj, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
  // orient faces outwards: test one mid-sleeve quad against its centre line
  { const r0 = 20, k = r0 * W + 5, P = (q: number): V => [pos[q * 3]!, pos[q * 3 + 1]!, pos[q * 3 + 2]! * m], c = mul(centre(rows[r0]!.s).c, 1e-3), n = cross(sub(P(k + W), P(k)), sub(P(k + 1), P(k))); if (dot(n, sub(P(k), c)) * m < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; } }
  g.setIndex(idx); g.computeVertexNormals();
  const nr = g.attributes.normal!; for (let i = 0; i < rows.length; i++) { const a = i * W, b = a + NA, x = nr.getX(a) + nr.getX(b), y = nr.getY(a) + nr.getY(b), z = nr.getZ(a) + nr.getZ(b), l = Math.hypot(x, y, z) || 1; nr.setXYZ(a, x / l, y / l, z / l); nr.setXYZ(b, x / l, y / l, z / l); }
  // folds: concave = darker, crest = faded
  for (let i = 1; i < rows.length - 1; i++) for (let j = 0; j <= NA; j++) { const k = i * W + j, l = i * W + ((j + NA - 1) % NA), r = i * W + ((j + 1) % NA); let c = 0; for (let x = 0; x < 3; x++) c += ((pos[l * 3 + x]! + pos[r * 3 + x]! + pos[(k - W) * 3 + x]! + pos[(k + W) * 3 + x]!) / 4 - pos[k * 3 + x]!) * nr.array[k * 3 + x]!; const v = c * 1000; cl[k * 4] = Math.min(1, Math.max(0.06, cl[k * 4]! * (1 - Math.min(0.55, Math.max(0, v) * 0.45)))); cl[k * 4 + 1] = Math.min(1, Math.max(0, cl[k * 4 + 1]! * 0.8 + Math.max(0, -v) * 0.35)); }
  g.setAttribute('aCloth', new THREE.BufferAttribute(cl, 4)); return g;
}
