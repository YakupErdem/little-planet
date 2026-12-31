/** The material set shared by all yard props. Lazily built, one instance each. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../core/tsl.ts';
import { bumpNormal, noise3, windAt } from '../../core/shaderLib.ts';
import { FoliageMaterial } from '../../materials/FoliageMaterial.ts';
import { createAgedMetal } from '../../materials/metal.ts';
import { createWoodMaterial } from '../../materials/wood.ts';
import { U } from '../../core/uniforms.ts';
import { worldVelocity } from '../../core/velocity.ts';
const { attribute, uv, positionGeometry, positionLocal, positionWorld, normalWorld, normalWorldGeometry, normalize, dot, vec2, vec3, float, mix, smoothstep, clamp, abs, sin, fract, max, modelWorldMatrixInverse, modelWorldMatrix, vec4, atan, cos, floor, normalView, positionViewDirection, fwidth, step } = TSL;

const TAU = Math.PI * 2;
const once = <T>(f: () => T) => { let v: T | undefined; return () => (v ??= f()); };
/** `U.time` as it was one rendered frame ago, whatever the frame rate. */
export const prevTime: N = (() => { let frame = -1, cur = 0, prev = 0; return TSL.uniform(0).onRenderUpdate(() => { if (U.frame.value !== frame) { frame = U.frame.value; prev = cur || U.time.value; cur = U.time.value; } return prev; }); })();
export const steel = once(() => createAgedMetal({ base: [0.5, 0.485, 0.46], rust: 0.46, paint: 'vertex', roughness: 0.46, scale: 0.8 }));
export const galvanised = once(() => createAgedMetal({ base: [0.5, 0.51, 0.52], rust: 0.1, zinc: 1, roughness: 0.5, scale: 1.1 }));

/** Leather, rubber, wicker, twine, fruit, moss: colour from `tint`, aux = wear, dirt, random, gloss. */
export const matte = once(() => {
  const m = new THREE.MeshStandardNodeMaterial(), aux: N = attribute('aux', 'vec4'), t: N = attribute('tint', 'vec3'), p = positionGeometry.add(aux.z.mul(vec3(2.3, 1.1, 3.7)));
  const a: N = noise3(p.mul(3.1)).toVar(), b: N = noise3(p.mul(17)).toVar(), gloss = clamp(aux.w, 0, 1);
  let c: N = t.mul(a.r.sub(0.5).mul(0.9).add(1)).mul(mix(b.r.sub(0.5).mul(1.1).add(1), float(1), gloss.mul(0.8)));
  c = mix(c, c.mul(1.5).add(0.03), clamp(aux.x.mul(b.a.add(0.35)), 0, 1).mul(0.6));
  const d = clamp(aux.y.mul(a.r.add(b.r).mul(0.9)), 0, 1); c = mix(c, vec3(0.105, 0.078, 0.05), d.mul(0.8));
  m.colorNode = max(c, 0.012); m.roughnessNode = clamp(mix(float(0.92), float(0.3), gloss).add(b.r.sub(0.5).mul(0.25)).add(d.mul(0.3)), 0.2, 1); m.metalnessNode = float(0);
  m.normalNode = bumpNormal(b.r.mul(0.0009).add(b.b.mul(0.00035)).mul(gloss.oneMinus().mul(0.9).add(0.1)));
  return m;
});

/**
 * Vegetable and weed leaves. uv: x -1..1 across the blade, y 0..1 base to tip. aux: x yellowing, y brown spotting,
 * z random, w flex (metres of sway per unit wind). uv.x beyond 5 marks stems and petioles (no veins).
 */
export const foliage = once(() => {
  const m = new FoliageMaterial(), aux: N = attribute('aux', 'vec4'), t: N = attribute('tint', 'vec3'), stem: N = smoothstep(4, 5, uv().x), u: N = abs(uv().x), v: N = uv().y;
  const p = positionGeometry.add(aux.z.mul(vec3(1.3, 2.9, 0.7))), a: N = noise3(p.mul(5)).toVar(), b: N = noise3(p.mul(24)).toVar();
  const lat: N = abs(fract(v.mul(6.5).sub(u.mul(0.95)).add(aux.z.mul(3))).sub(0.5)).mul(2), rib: N = max(smoothstep(0.13, 0.03, u), smoothstep(0.24, 0.04, lat).mul(smoothstep(1, 0.5, u)).mul(0.6)).mul(stem.oneMinus()).toVar();
  let c: N = t.mul(a.r.sub(0.5).mul(0.8).add(1)).mul(b.r.sub(0.5).mul(0.35).add(1));
  c = mix(c, c.mul(1.35).add(vec3(0.022, 0.03, 0.008)), rib);
  const yel: N = smoothstep(0.62, 0.38, a.a.mul(0.55).add(u.oneMinus().mul(0.2)).add(0.42).sub(aux.x.mul(0.75)).add(rib.mul(0.08))).mul(smoothstep(0, 0.08, aux.x)); c = c.mul(smoothstep(0.75, 1, u).mul(-0.22).add(1)).mul(a.b.sub(0.5).mul(0.9).add(1));
  c = mix(c, vec3(0.3, 0.235, 0.05).mul(b.r.mul(0.5).add(0.75)), yel.mul(0.85));
  const brown: N = smoothstep(0.6, 0.72, b.r.mul(0.45).add(a.r.mul(0.35)).add(u.mul(0.12)).add(aux.y.mul(0.5)).sub(0.05)).mul(smoothstep(0, 0.1, aux.y)); c = mix(c, vec3(0.12, 0.07, 0.03), brown.mul(0.85));
  m.colorNode = c; m.translucencyNode = c.mul(vec3(1.05, 1.45, 0.45)).mul(mix(float(0.75), float(0.12), max(stem, brown)));
  m.roughnessNode = clamp(b.r.sub(0.5).mul(0.4).add(0.62).add(yel.mul(0.2)), 0.35, 1); m.specularStrengthNode = float(0.42);
  m.normalNode = bumpNormal(b.r.mul(0.0008).add(a.r.mul(0.0035)).sub(rib.mul(0.0014)));
  const w: N = TSL.varying(windAt(modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz)), sway = (t: N): N => positionGeometry.add(modelWorldMatrixInverse.mul(vec4(w.xyz.mul(sin(t.mul(5.2).add(aux.z.mul(19)).add(positionGeometry.x.mul(7))).mul(0.3).add(0.55)), 0)).xyz.mul(aux.w));
  const now: N = sway(U.time), world = (q: N): N => TSL.varying(modelWorldMatrix.mul(vec4(q, 1)).xyz);
  m.positionNode = now; m.mrtNode = TSL.mrt({ velocity: worldVelocity(world(now), world(sway(prevTime))) });
  return m;
});
/** Silvered bare timber with crusts of pale lichen on the exposed parts. World- or local-space geometry alike. */
export const woodGrey = once(() => {
  const m = createWoodMaterial({ paint: null, bare: [0.27, 0.18, 0.105], weathering: 0.86, seed: 7, nails: false, ground: false, moss: 0.5 }), aux: N = attribute('aux', 'vec4');
  const p = positionGeometry, a: N = noise3(p.mul(0.9)).toVar(), b: N = noise3(p.mul(a.a.greaterThan(0.5).select(5.3, 3.4))).toVar(), c: N = noise3(p.mul(15)).toVar(), up: N = dot(normalWorldGeometry, normalize(positionWorld));
  const zone: N = smoothstep(0.46, 0.68, a.r.add(up.mul(0.09)).add(aux.x.mul(0.05)).sub(aux.y.mul(0.35)));
  const crust: N = smoothstep(0.36, 0.3, b.g.add(c.r.sub(0.5).mul(0.55)).add(b.r.sub(0.5).mul(0.4)).sub(zone.mul(0.16)).add(0.08)).mul(zone).toVar();
  const kind: N = smoothstep(0.52, 0.56, noise3(p.mul(1.7).add(0.4)).a), lc: N = mix(vec3(0.33, 0.35, 0.27), vec3(0.3, 0.21, 0.05), kind.mul(0.75)).mul(c.b.mul(0.6).add(0.65));
  m.colorNode = mix((m.colorNode as N).mul(vec3(0.65, 0.68, 0.66)).mul(aux.y.mul(-0.42).add(1)), lc, crust.mul(0.8)); m.roughnessNode = mix(m.roughnessNode, float(0.95), crust);
  return m;
});
export const woodPainted = once(() => createWoodMaterial({ paint: [0.5, 0.47, 0.385], bare: [0.25, 0.17, 0.1], weathering: 0.8, paintLeft: 0.62, seed: 11, nails: false, moss: 0.45 }));

/**
 * Riven firewood and stumps, textured as a solid: `grain` holds each vertex in log space (x, y across from the pith, z along),
 * so rings, rays and fibre line up on every cut. aux: x end-grain, y dirt, z random, w bark.
 */
export const timber = once(() => {
  const m = new THREE.MeshStandardNodeMaterial(), aux: N = attribute('aux', 'vec4'), q: N = attribute('grain', 'vec3'), k = vec3(aux.z.mul(4.7), aux.z.mul(2.9), aux.z.mul(9.1));
  const lo: N = noise3(q.mul(vec3(2.2, 2.2, 0.8)).add(k)).toVar(), fib: N = noise3(q.mul(vec3(11, 11, 0.55)).add(k)).toVar(), fine: N = noise3(q.mul(vec3(26, 26, 1.6)).add(k)).toVar();
  const r: N = q.xy.length().add(lo.r.sub(0.5).mul(0.03)), end: N = aux.x, bark: N = smoothstep(0.35, 0.65, aux.w).toVar();
  const ring: N = sin(r.mul(TAU / 0.0052)).mul(0.5).add(0.5).pow(2), heart: N = smoothstep(0.075, 0.045, r);
  let wood: N = mix(vec3(0.33, 0.215, 0.105), vec3(0.2, 0.108, 0.05), heart.mul(0.8)).mul(aux.z.mul(0.5).add(0.72));
  wood = mix(wood, vec3(0.2, 0.185, 0.16), clamp(aux.z.mul(1.7).sub(0.35).add(lo.a.sub(0.5)), 0, 0.75)); // older splits have gone grey
  wood = wood.mul(ring.mul(end.mul(-0.22).sub(0.16)).add(1.08)).mul(fib.r.sub(0.5).mul(1.1).add(1)).mul(fine.r.sub(0.5).mul(0.6).add(1));
  // radial drying checks on the cut ends
  const an: N = atan(q.y, q.x), rd: N = noise3(vec3(cos(an).mul(0.42), sin(an).mul(0.42), aux.z.mul(7))), aa: N = fwidth(rd.a).toVar(), chk: N = smoothstep(aa.add(0.022), 0.003, abs(rd.a.sub(0.5))).mul(clamp(float(0.03).div(aa.add(0.008)), 0.15, 1)).mul(smoothstep(0.012, 0.035, r)).mul(end).mul(smoothstep(0.42, 0.55, rd.r));
  wood = mix(wood.mul(end.mul(-0.22).add(1)), vec3(0.025, 0.017, 0.012), chk.mul(0.9));
  // furrowed bark: long plates split by dark cracks, dusted with algae
  const b1: N = noise3(vec3(an.mul(9 / TAU), q.z.mul(1.25), aux.z.mul(3)).add(k)).toVar(), b2: N = noise3(vec3(an.mul(16 / TAU), q.z.mul(6), aux.z.mul(5))).toVar(), fur: N = smoothstep(0.02, 0.2, abs(b1.a.sub(0.5)).add(b2.r.sub(0.5).mul(0.12))).toVar();
  let bc: N = mix(vec3(0.03, 0.022, 0.017), mix(vec3(0.115, 0.09, 0.068), vec3(0.165, 0.15, 0.128), b2.a), fur).mul(b2.b.mul(0.5).add(0.75));
  bc = mix(bc, vec3(0.1, 0.115, 0.045), smoothstep(0.55, 0.75, lo.r.mul(0.6).add(b2.r.mul(0.4))).mul(0.6));
  const c: N = mix(wood, bc, bark), d: N = clamp(aux.y.mul(lo.a.add(0.55)), 0, 0.9);
  m.colorNode = max(mix(c, vec3(0.085, 0.062, 0.04), d), 0.012); m.roughnessNode = clamp(fib.r.sub(0.5).mul(0.2).add(0.82), 0.5, 1); m.metalnessNode = float(0);
  m.normalNode = bumpNormal(mix(fib.r.mul(0.0016).add(fine.r.mul(0.0005)).sub(chk.mul(0.002)), fur.mul(0.0032).add(b2.r.mul(0.002)), bark));
  return m;
});

/** Fieldstone and its moss. aux: x worn arris, y moss/soil from the joints, z random, w 1 = moss cushion. */
export const stone = once(() => {
  const m = new THREE.MeshStandardNodeMaterial(), aux: N = attribute('aux', 'vec4'), q: N = attribute('grain', 'vec3').add(vec3(aux.z.mul(7.3), aux.z.mul(3.1), aux.z.mul(5.9)));
  const a: N = noise3(q.mul(0.95)).toVar(), b: N = noise3(q.mul(4.1)).toVar(), c: N = noise3(q.mul(15)).toVar();
  const up: N = dot(normalWorldGeometry, normalize(positionWorld));
  // bedding planes: the top has spalled in shallow terraces a few millimetres deep
  const lev: N = a.r.mul(0.86).add(b.r.mul(0.1)).mul(4.6).toVar(), f: N = fract(lev), ter: N = floor(lev).add(smoothstep(0.0, 0.42, f)).toVar(), lip: N = smoothstep(0.26, 0.05, abs(f.sub(0.14))).mul(smoothstep(0.4, 0.62, a.a));
  let col: N = mix(mix(vec3(0.21, 0.2, 0.18), vec3(0.275, 0.235, 0.175), smoothstep(0.35, 0.7, aux.z)), vec3(0.165, 0.17, 0.172), smoothstep(0.62, 0.95, fract(aux.z.mul(5.3))));
  col = col.mul(fract(floor(lev).mul(0.37).add(aux.z)).mul(0.26).add(0.86)).mul(b.r.sub(0.5).mul(0.75).add(1)).mul(c.r.sub(0.5).mul(0.7).add(1)).mul(lip.mul(-0.2).add(1));
  col = mix(col, vec3(0.2, 0.115, 0.055), smoothstep(0.58, 0.75, a.a.mul(0.6).add(b.a.mul(0.4))).mul(0.45)); // iron staining
  col = mix(col, col.mul(1.22), aux.x);
  // crustose lichen
  const lz: N = smoothstep(0.5, 0.62, noise3(q.mul(0.8).add(0.5)).r.add(up.mul(0.06))), l1: N = smoothstep(0.33, 0.27, noise3(q.mul(3.1)).g.add(c.r.sub(0.5).mul(0.3))).mul(lz).toVar(), l2: N = smoothstep(0.2, 0.15, noise3(q.mul(4.6).add(0.7)).g.add(c.r.sub(0.5).mul(0.25))).mul(lz);
  col = mix(col, vec3(0.37, 0.385, 0.33).mul(c.b.mul(0.5).add(0.7)), l1.mul(0.75)); col = mix(col, vec3(0.33, 0.2, 0.035).mul(c.b.mul(0.6).add(0.65)), l2.mul(0.7));
  // soil then moss creeping in from the joints
  const e: N = aux.y.add(b.r.sub(0.5).mul(0.9)).add(a.a.sub(0.5).mul(0.5)); const soil: N = smoothstep(0.4, 0.75, e).mul(aux.w.oneMinus()), mo: N = max(smoothstep(0.62, 0.86, e.add(a.g.sub(0.4).mul(0.35))), aux.w).toVar();
  col = mix(col, vec3(0.09, 0.067, 0.042).mul(c.r.add(0.55)), soil.mul(0.75));
  const mc: N = mix(vec3(0.045, 0.07, 0.014), vec3(0.125, 0.155, 0.03), c.b.mul(0.55).add(b.r.mul(0.6)).sub(0.12)).mul(c.r.add(0.5)); col = mix(col, mc, mo);
  m.colorNode = max(col, 0.012); m.metalnessNode = float(0); m.roughnessNode = clamp(float(0.84).add(b.r.sub(0.5).mul(0.24)).sub(aux.x.mul(0.18)).add(mo.mul(0.12)), 0.5, 1);
  m.normalNode = bumpNormal(ter.mul(smoothstep(0.38, 0.62, a.a)).mul(0.0021).add(b.r.mul(0.0026)).add(c.r.mul(0.0007)).mul(mo.mul(0.7).oneMinus()).add(mo.mul(c.r.mul(0.002).add(c.b.mul(0.0011)).add(0.003))));
  return m;
});

/** Lantern globe (aux.w = 0) and its flame (aux.w = 1) in one blended mesh; draws flame first. */
export const lampGlass = once(() => {
  const m = new THREE.MeshStandardNodeMaterial(), aux: N = attribute('aux', 'vec4'), fl: N = aux.w, p = positionGeometry, soot: N = clamp(aux.y.add(noise3(p.mul(7)).r.sub(0.5).mul(0.5)), 0, 1);
  const on: N = smoothstep(0.15, 0.6, U.night), flick: N = noise3(vec3(U.time.mul(0.9), U.time.mul(0.37), 0.3)).r.mul(0.5).add(0.75), rim: N = float(1).sub(abs(dot(normalView, positionViewDirection))).pow(2.5).toVar();
  m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide;
  m.colorNode = mix(mix(vec3(0.55, 0.58, 0.56), vec3(0.03, 0.022, 0.016), soot).mul(on.mul(-0.985).add(1)), vec3(0), fl); // the real light sits inside the globe, so the lit glass must not take it at 2 cm
  m.roughnessNode = soot.mul(0.6).add(0.06); m.metalnessNode = float(0);
  m.opacityNode = mix(rim.mul(0.5).add(0.1).add(soot.mul(0.72)), on.mul(aux.x), fl);
  // blue base, amber body, pale tip-to-core; the globe itself catches a little of it
  const fc: N = mix(vec3(1, 0.36, 0.06), vec3(1, 0.72, 0.32), aux.x).mul(aux.x.mul(1.6).add(0.4));
  m.emissiveNode = mix(vec3(1, 0.42, 0.1).mul(rim.mul(0.16).add(0.05)).mul(soot.oneMinus()), fc.mul(3.2), fl).mul(on).mul(flick);
  return m;
});
/**
 * Washing. `cloth` = (rest x, rest y in metres from the piece's top-left, piece id, distance to the nearest free edge).
 * Pieces: 0 sheet, 1 gingham, 2 tea towel, 3 shirt, 4 socks. uv = (0..1 across, 0..1 down) for placed details.
 */
export const fabric = once(() => {
  const m = new FoliageMaterial(), at: N = attribute('cloth', 'vec4'), p: N = at.xy, id: N = at.z, e: N = at.w, u: N = uv().x, v: N = uv().y;
  const is = (k: number): N => smoothstep(0.6, 0.4, abs(id.sub(k))), px: N = fwidth(p.x).add(fwidth(p.y)).toVar(), a: N = noise3(vec3(p.mul(1.7), id.mul(0.37))).toVar(), b: N = noise3(vec3(p.mul(6.3), id.mul(0.21).add(0.4))).toVar();
  const band = (x: N, c: number, w: number): N => { const f = px.mul(0.7).add(0.0004); return smoothstep(float(w / 2).add(f), float(w / 2).sub(f), abs(x.sub(c))); };
  // stripe of width w every period t, filtered to its mean when it gets small
  const stripes = (x: N, t: number, w: number): N => mix(smoothstep(px.add(0.0006), px.mul(-1).sub(0.0006), abs(fract(x.div(t)).sub(0.5)).mul(t).sub(w / 2)), float(w / t), smoothstep(t * 0.25, t * 0.7, px));
  // -- albedo per piece --
  const hem: N = smoothstep(0.0225, 0.0205, e), stitch: N = smoothstep(px.mul(0.8).add(0.0012), px.mul(0.3), abs(e.sub(0.019))).toVar();
  const sheet: N = vec3(0.56, 0.545, 0.505).mul(b.r.sub(0.5).mul(0.07).add(1)).mul(mix(vec3(1), vec3(0.96, 0.925, 0.84), smoothstep(0.52, 0.72, a.r).mul(0.7)));
  const gx: N = stripes(p.x, 0.034, 0.017), gy: N = stripes(p.y, 0.034, 0.017), gk: N = gx.add(gy).mul(0.5);
  const ging: N = mix(vec3(0.5, 0.47, 0.41), vec3(0.15, 0.03, 0.026), gk.mul(0.96)).mul(mix(vec3(1), vec3(1.14, 1.1, 1.06), smoothstep(0.4, 0.7, a.r)));
  const tb: N = max(max(band(v, 0.1, 0.028), band(v, 0.9, 0.028)), max(max(band(v, 0.145, 0.01), band(v, 0.855, 0.01)), max(band(u, 0.1, 0.02), band(u, 0.9, 0.02)).mul(0.6)));
  const towel: N = mix(vec3(0.47, 0.43, 0.345), vec3(0.055, 0.09, 0.15), tb.mul(0.85)).mul(mix(vec3(1), vec3(0.72, 0.6, 0.45), smoothstep(0.66, 0.76, a.r.mul(0.7).add(b.r.mul(0.3))).mul(0.5)));
  const warp: N = noise3(vec3(p.x.mul(9), p.y.mul(0.8), 0.7)).r; let shirt: N = mix(vec3(0.058, 0.09, 0.15), vec3(0.135, 0.185, 0.25), warp.mul(0.7).add(b.r.mul(0.4)).sub(0.05)); shirt = mix(shirt, shirt.mul(1.25), smoothstep(0.03, 0.0, e).mul(0.5));
  const sock: N = mix(vec3(0.25, 0.235, 0.21), vec3(0.115, 0.05, 0.04), max(smoothstep(0.82, 0.86, v), smoothstep(0.14, 0.1, v).mul(0.8))).mul(b.r.sub(0.5).mul(0.35).add(1)).mul(sin(u.mul(TAU * 9)).mul(0.1).mul(smoothstep(0.012, 0.003, px)).add(1));
  let c: N = sheet.mul(is(0)).add(ging.mul(is(1))).add(towel.mul(is(2))).add(shirt.mul(is(3))).add(sock.mul(is(4)));
  // shirt make-up: placket, buttons, pocket, yoke seam. uv.x past 1 marks the back layer
  const front: N = is(3).mul(step(u, 1.001)), plack: N = band(p.x, 0.265, 0.03).mul(front), pe: N = smoothstep(px.add(0.0012), px.mul(0.3), abs(abs(p.x.sub(0.265)).sub(0.014))).mul(front), by: N = fract(p.y.div(0.088)).sub(0.5).mul(0.088), but: N = smoothstep(0.0062, 0.0048, vec2(p.x.sub(0.265), by).length()).mul(front).mul(step(p.y, 0.68).mul(step(0.03, p.y))).toVar();
  const pk: N = max(abs(p.x.sub(0.375)).sub(0.052), abs(p.y.sub(0.235)).sub(0.06)), pocket: N = smoothstep(px.add(0.0012), px.mul(0.3), abs(pk)).mul(front), seams: N = max(max(pe, pocket), smoothstep(px.add(0.0015), px.mul(0.3), abs(p.y.sub(0.13))).mul(is(3)).mul(step(1.001, u))).toVar();
  c = c.mul(seams.mul(-0.38).add(1)).mul(stitch.mul(is(4).oneMinus()).mul(-0.2).add(1)); c = mix(c, vec3(0.52, 0.5, 0.45), but);
  // -- relief: yarn, laundry creases, puckered seams --
  const near: N = smoothstep(0.0011, 0.0004, px), yarn: N = sin(p.x.mul(TAU / 0.0016)).mul(sin(p.y.mul(TAU / 0.0016))).mul(near);
  // soft drape folds that fan out below the pegs, and the crumple left by the spin
  const slow: N = noise3(vec3(p.mul(0.22), id.mul(0.6).add(0.2))), drape: N = noise3(vec3(p.x.mul(0.62).add(slow.a.mul(0.16)), p.y.mul(0.1).add(slow.r.mul(0.05)), id.mul(0.6).add(0.2))).r, crump: N = noise3(vec3(p.mul(3.6).add(a.r.mul(0.1)), id.mul(0.3).add(0.6))).toVar(), crease: N = crump.a.sub(0.5).mul(crump.a.sub(0.5)).mul(4).oneMinus().pow(6);
  const fold: N = smoothstep(0.012, 0.0, abs(fract(p.x.div(0.325)).sub(0.5)).mul(0.325)).add(smoothstep(0.012, 0.0, abs(fract(p.y.div(0.42).add(0.1)).sub(0.5)).mul(0.42))).mul(is(0).add(is(1).mul(0.7)));
  const pleat: N = noise3(vec3(p.x.mul(1.35).add(slow.a.mul(0.22)), p.y.mul(0.13).add(slow.r.mul(0.08)), id.mul(0.6).add(0.45))).r;
  const hgt: N = yarn.mul(0.00007).add(drape.mul(0.055)).add(pleat.mul(0.011)).add(a.a.mul(0.0026)).add(crump.a.mul(0.0011)).add(crease.mul(0.0005)).add(b.a.mul(0.0007)).add(fold.mul(0.0009)).add(hem.mul(0.0006)).sub(stitch.mul(0.0005)).add(plack.mul(0.0007)).sub(seams.mul(0.0006)).add(but.mul(0.001)).add(sin(p.x.add(p.y).mul(TAU / 0.013)).mul(b.a).mul(hem).mul(smoothstep(0.003, 0.0008, px)).mul(0.0003));
  // light through the cloth: folds seen edge-on let less of it pass, and so do creases where it lies double
  const veil: N = clamp(pleat.sub(0.5).mul(1.5).add(drape.sub(0.5).mul(0.7)).sub(fold.mul(0.09)).sub(crease.mul(0.03)).add(0.95), 0.55, 1.25).toVar();
  const thick: N = float(1).sub(max(hem, plack).mul(0.5)).mul(is(3).add(is(4)).mul(-0.55).add(1));
  m.colorNode = c.mul(veil.mul(0.35).add(0.66)); m.translucencyNode = c.mul(vec3(0.47, 0.435, 0.37)).mul(thick).mul(veil).mul(yarn.mul(0.1).add(1)); m.roughnessNode = float(0.86); m.specularStrengthNode = float(0.3); m.normalNode = bumpNormal(hgt);
  // one thin layer must not shadow itself: test shadows well toward the light, or the facets of the grid step along every fold that the sun grazes
  m.mrtNode = TSL.mrt({ velocity: worldVelocity(TSL.varying(modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz), TSL.varying(modelWorldMatrix.mul(vec4(attribute('was', 'vec3'), 1)).xyz)) });
  (m as N).receivedShadowPositionNode = positionWorld.add(U.sunDir.mul(0.32));
  return m;
});

/** Dug garden soil. aux: x sun-dried crown, y damp furrow, z random. */
export const soil = once(() => {
  const m = new THREE.MeshStandardNodeMaterial(), aux: N = attribute('aux', 'vec4'), p: N = positionGeometry, a: N = noise3(p.mul(1.3)).toVar(), b: N = noise3(p.mul(5.2).add(aux.z)).toVar(), c: N = noise3(p.mul(19)).toVar();
  const px: N = fwidth(p).length().toVar(), n1: N = smoothstep(0.022, 0.005, px), n2: N = smoothstep(0.005, 0.0012, px); // relief finer than a pixel breaks into blocks at grazing angles
  const crumb: N = smoothstep(0.62, 0.12, b.g), dry: N = clamp(aux.x.mul(0.75).add(a.r.sub(0.5).mul(1.4)).add(b.r.sub(0.5).mul(0.9)).add(0.12), 0, 1), damp: N = clamp(aux.y.add(a.a.sub(0.5).mul(0.8)), 0, 1);
  let col: N = mix(vec3(0.052, 0.034, 0.02), vec3(0.15, 0.108, 0.068), dry).mul(crumb.mul(0.32).add(0.8)).mul(c.r.sub(0.5).mul(1).add(1)); col = mix(col, col.mul(0.55), damp.mul(0.75));
  const peb: N = smoothstep(0.17, 0.13, noise3(p.mul(3.7).add(0.3)).g).mul(smoothstep(0.5, 0.6, b.a)); col = mix(col, vec3(0.2, 0.18, 0.15).mul(c.r.add(0.5)), peb);
  const straw: N = smoothstep(0.012, 0.004, abs(noise3(p.mul(vec3(1.1, 1.1, 3.4)).add(0.6)).b.sub(0.5))).mul(smoothstep(0.68, 0.74, noise3(p.mul(2.3)).r)); col = mix(col, vec3(0.25, 0.185, 0.085), straw.mul(0.6));
  m.colorNode = max(col, 0.012); m.metalnessNode = float(0); m.roughnessNode = clamp(float(0.95).sub(damp.mul(0.25)).sub(peb.mul(0.2)), 0.5, 1); m.normalNode = bumpNormal(crumb.mul(0.0055).add(b.r.mul(0.0035)).add(peb.mul(0.003)).mul(n1).add(c.r.mul(0.0016).mul(n2)));
  return m;
});
void normalWorld;
