/** The cottage's nine materials. Everything is solid-textured in house space, so parts share weather. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../core/tsl.ts';
import { U } from '../../core/uniforms.ts';
import { bumpNormal, hash11, noise3, windAt } from '../../core/shaderLib.ts';
import { createWoodMaterial } from '../../materials/wood.ts';
import { FoliageMaterial } from '../../materials/FoliageMaterial.ts';
import type { MatKey } from './parts.ts';
import { worldVelocity } from '../../core/velocity.ts';
import { prevTime } from '../yard/materials.ts';
const { uv, attribute, float, vec2, vec3, mix, smoothstep, abs, sin, exp, clamp, dot, max, fwidth, select, positionLocal, normalLocal, normalWorldGeometry, normalView, positionViewDirection, uniform, floor, fract, length } = TSL;

const aux: N = attribute('aux', 'vec4'), tintA: N = attribute('tint', 'vec3'), P: N = positionLocal;
const is = (k: number): N => smoothstep(0.3, 0.1, abs(aux.w.sub(k)));
const shadeSide = (): N => smoothstep(0.3, -0.4, dot(normalWorldGeometry, U.sunDir));
const pixel = (): N => max(length(P.dFdx()), length(P.dFdy()));

function stoneMaterial() {
  const m = new THREE.MeshStandardNodeMaterial(), px: N = pixel().toVar(), near: N = smoothstep(0.006, 0.0015, px), rnd: N = aux.z, mortar: N = is(1), clay: N = is(2), r2: N = hash11(rnd.mul(173.3)).toVar();
  const a: N = noise3(P.mul(2.1).add(rnd.mul(3.1))).toVar(), b: N = noise3(P.mul(9).add(rnd.mul(7.7))).toVar(), w: N = noise3(P.mul(0.8).add(0.4)).toVar();
  // granite and gneiss gathered from the field: greys, some rusty, some nearly black
  let c: N = mix(vec3(0.24, 0.235, 0.22), vec3(0.3, 0.255, 0.2), r2); c = mix(c, vec3(0.13, 0.13, 0.128), smoothstep(0.72, 0.8, rnd)); c = mix(c, vec3(0.34, 0.32, 0.29), smoothstep(0.2, 0.12, rnd));
  c = c.mul(a.r.sub(0.5).mul(1.3).add(1)).mul(b.b.sub(0.5).mul(1.5).mul(near).add(1)).mul(aux.x.mul(0.12).add(0.95));
  c = mix(c, c.mul(vec3(1.12, 0.9, 0.7)), smoothstep(0.55, 0.75, a.a).mul(0.6));
  c = c.mul(smoothstep(0.03, 0.0, abs(a.b.sub(0.5))).mul(smoothstep(0.55, 0.65, w.a)).mul(-0.45).add(1));
  const mo: N = vec3(0.31, 0.285, 0.24).mul(w.r.sub(0.5).mul(0.9).add(1)).mul(b.g.mul(0.5).add(0.62)).mul(b.b.sub(0.5).mul(0.7).mul(near).add(1));
  const cl: N = mix(vec3(0.36, 0.155, 0.085), vec3(0.4, 0.21, 0.13), r2).mul(a.r.sub(0.5).mul(0.7).add(1));
  const salts: N = smoothstep(0.52, 0.72, a.a.mul(0.5).add(b.r.mul(0.5))).mul(0.55);
  c = mix(mix(c, mo, mortar), mix(cl, vec3(0.44, 0.38, 0.32), salts), clay);
  // lichen: pale crusts on stone faces that see sky; moss in wet shade and on ledges
  const lich: N = smoothstep(0.62, 0.68, a.g.oneMinus().mul(0.55).add(w.r.mul(0.6)).add(b.r.sub(0.5).mul(0.2))).mul(clay.oneMinus()).mul(0.75);
  c = mix(c, mix(vec3(0.36, 0.37, 0.31), vec3(0.36, 0.29, 0.15), smoothstep(0.62, 0.72, w.a)), lich.mul(b.b.mul(0.5).add(0.5)));
  const low: N = smoothstep(0.55, 0, P.y.add(w.r.sub(0.5).mul(0.4))), sh: N = shadeSide();
  const moss: N = smoothstep(0.56, 0.68, a.r.mul(0.5).add(b.r.mul(0.25)).add(low.mul(0.14)).add(sh.mul(0.1)).add(max(normalLocal.y, 0).mul(0.14)).add(mortar.mul(0.03))).mul(clay.mul(0.6).oneMinus()).mul(smoothstep(0.02, 0.2, low.add(sh.mul(0.5)).add(normalLocal.y.mul(0.3))));
  c = mix(c, mix(vec3(0.05, 0.062, 0.018), vec3(0.12, 0.125, 0.035), b.r), moss.mul(0.85));
  c = c.mul(mix(vec3(1), vec3(0.55, 0.5, 0.42), max(low.mul(0.7), aux.y))).mul(aux.y.mul(mortar.oneMinus()).mul(clay.oneMinus()).mul(-0.45).add(1));
  c = c.mul(smoothstep(3.7, 4.85, P.y.add(w.a.sub(0.5).mul(0.9))).mul(-0.62).add(1)); // soot
  m.colorNode = max(c, vec3(0.012)); m.metalnessNode = float(0);
  m.roughnessNode = clamp(float(0.88).add(moss.mul(0.12)).sub(low.mul(0.12)).sub(b.r.sub(0.5).mul(0.2)), 0.5, 1);
  m.normalNode = bumpNormal(a.r.mul(0.006).add(b.r.mul(0.0014)).add(b.b.mul(0.0006).mul(near)).add(moss.mul(0.004)).mul(clay.mul(0.85).oneMinus()).mul(mortar.mul(0.4).add(1)).mul(smoothstep(0.03, 0.006, px)));
  return m;
}

/** w: 0 galvanised sheet, 1 black iron, 2 brass, 3 zinc gutter, 4 bare steel hoop. aux.y = extra rust. */
function metalMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), rnd: N = aux.z, q: N = uv(); m.name = 'metal';
  const a: N = noise3(vec3(q.x.mul(1.1), q.y.mul(0.5), rnd.mul(3.3))).toVar(), b: N = noise3(P.mul(7).add(rnd)).toVar(), str: N = noise3(vec3(q.x.mul(7), q.y.mul(0.35), rnd.mul(9.1))).toVar(), near: N = smoothstep(0.006, 0.0012, pixel());
  const iron: N = is(1), brass: N = is(2), zinc: N = is(3), hoop: N = is(4), galv: N = is(0);
  const rf: N = a.r.sub(0.5).mul(1.5).add(str.r.sub(0.5).mul(0.9)).add(b.r.sub(0.5).mul(0.5)).add(aux.y.mul(0.75)).add(rnd.sub(0.5).mul(0.35)).add(galv.mul(0.2)).add(hoop.mul(0.45)).sub(brass.mul(0.8)).sub(zinc.mul(0.22));
  const rust: N = smoothstep(0.02, 0.24, rf).toVar(), heavy: N = smoothstep(0.3, 0.7, rf);
  const spang: N = b.g.sub(0.4).mul(0.16).mul(near).add(1);
  let c: N = vec3(0.37, 0.375, 0.37).mul(spang).mul(a.a.sub(0.5).mul(0.35).add(1));
  c = mix(c, vec3(0.028, 0.029, 0.03).add(aux.x.mul(0.04)), iron); c = mix(c, mix(vec3(0.2, 0.125, 0.045), vec3(0.6, 0.41, 0.17), smoothstep(0.35, 0.6, aux.x.add(b.r.mul(0.5)))), brass); c = mix(c, mix(vec3(0.2, 0.205, 0.205), vec3(0.36, 0.36, 0.345), smoothstep(0.4, 0.62, str.r.mul(0.6).add(b.r.mul(0.4)))).mul(a.r.sub(0.5).mul(0.7).add(1)), zinc); c = mix(c, vec3(0.13, 0.115, 0.1), hoop);
  let ru: N = mix(vec3(0.17, 0.076, 0.036), vec3(0.07, 0.036, 0.023), heavy.mul(0.7).add(b.r.sub(0.5).mul(0.7)).clamp(0, 1)).mul(b.b.sub(0.5).mul(0.8).mul(near).add(1)); ru = mix(ru, vec3(0.24, 0.13, 0.07), smoothstep(0.55, 0.75, str.a).mul(0.35));
  c = mix(c, ru, rust.mul(0.95));
  m.colorNode = max(c, vec3(0.012)); m.metalnessNode = clamp(rust.oneMinus().mul(mix(float(0.75), float(0.35), iron)).mul(zinc.mul(-0.4).add(1)), 0, 1);
  m.roughnessNode = clamp(mix(mix(float(0.46).add(zinc.mul(0.16)), float(0.3), brass).add(b.r.sub(0.5).mul(0.3)).add(a.a.sub(0.5).mul(0.3)), float(0.92), rust), 0.2, 1);
  m.normalNode = bumpNormal(b.r.mul(0.0018).add(b.b.mul(0.0007).mul(near)).mul(rust.mul(0.8).add(0.12)).add(a.r.mul(0.004)).mul(galv.add(iron).add(hoop).add(0.2).min(1)));
  return m;
}

/** w: 0 old cylinder glass, 1 insect screen, 2 water, 3 lamp chimney. */
function glassMaterial() {
  const m = new THREE.MeshPhysicalNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, ior: 2.2 }); // high ior offsets what alpha blending takes from the reflection
  const screen: N = is(1), water: N = is(2), rnd: N = aux.z, q: N = uv();
  const fres: N = float(1).sub(abs(dot(normalView, positionViewDirection))).pow(5).toVar();
  const n: N = noise3(vec3(q.x.mul(0.9), q.y.mul(0.35), rnd.mul(7.3))).toVar(), d: N = noise3(vec3(q.mul(2.3), rnd.mul(3.3))).toVar();
  // dust gathers along the putty line, uv is centred per pane in aux.xy space
  const streak: N = noise3(vec3(q.x.mul(9), q.y.mul(0.5), rnd.mul(5.1))).r, film: N = clamp(smoothstep(0.5, 1, max(abs(aux.x), abs(aux.y))).pow(1.5).mul(0.42).add(smoothstep(0.42, 0.8, d.r).mul(0.17)).add(smoothstep(0.5, 0.72, streak).mul(0.14)).add(0.03), 0, 1);
  const cell: N = fract(q.mul(700)).sub(0.5), wire: N = smoothstep(0.24, 0.36, max(abs(cell.x), abs(cell.y))), far: N = smoothstep(0.0004, 0.0012, fwidth(q.x)), mesh: N = mix(wire.mul(0.95), float(0.56), far);
  m.colorNode = mix(mix(mix(vec3(0.02, 0.026, 0.024), vec3(0.2, 0.19, 0.165), film), vec3(0.055, 0.055, 0.05), screen), vec3(0.012, 0.016, 0.01), water);
  m.opacityNode = clamp(mix(mix(film.mul(0.75).add(0.24).add(fres.mul(0.8)), mesh, screen), float(0.93), water), 0, 1);
  m.roughnessNode = mix(film.mul(0.4).add(0.03), float(0.7), screen); m.metalnessNode = screen.mul(0.3);
  m.normalNode = bumpNormal(mix(n.r.mul(0.011).add(n.a.mul(0.0025)), float(0), screen));
  return m;
}

/** Rooms behind the glass. w: 0 wallpaper box, 1 curtain, 2 lamp flame/globe. aux.x = local light, aux.y = occlusion. */
function glowMaterial(night: N) {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.95 });
  const curtain: N = is(1), lamp: N = is(2), q: N = uv(), f: N = noise3(vec3(q.mul(1.3), aux.z)).toVar();
  const paper: N = tintA.mul(smoothstep(0.35, 0.5, sin(q.x.mul(90)).mul(0.5).add(0.5)).mul(0.12).add(0.9)).mul(f.r.sub(0.5).mul(0.5).add(1));
  const weave: N = tintA.mul(f.r.sub(0.5).mul(0.35).add(1)).mul(smoothstep(0.05, 0.015, abs(fract(q.y.mul(1 / 0.12)).sub(0.5))).mul(smoothstep(0.28, 0.06, q.y)).mul(-0.35).add(1));
  const c: N = mix(paper, weave, curtain);
  m.colorNode = c.mul(aux.y.oneMinus()).mul(mix(float(1), float(0.6), lamp));
  const warm: N = vec3(1, 0.53, 0.2);
  m.emissiveNode = c.mul(warm).mul(aux.x).mul(night.mul(0.05)).mul(mix(float(1), float(12), lamp));
  return m;
}

/** Soft and small things, colour from the `tint` attribute. w: 0 cloth, 1 rubber, 2 enamel, 3 coir and soil. */
function softMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), cloth: N = is(0), rubber: N = is(1), enamel: N = is(2), coir: N = is(3), q: N = uv(), near: N = smoothstep(0.0022, 0.0006, fwidth(q.x).add(fwidth(q.y)));
  const n: N = noise3(P.mul(3).add(aux.z)).toVar(), b: N = noise3(P.mul(16)).toVar();
  const wv: N = sin(q.x.mul(1700)).mul(sin(q.y.mul(1700))).mul(0.5).add(0.5);
  let c: N = tintA.mul(n.r.sub(0.5).mul(0.5).add(1));
  c = c.mul(mix(float(1), wv.mul(0.5).mul(near).add(float(1).sub(near.mul(0.25))), cloth)).mul(mix(float(1), b.b.mul(1.3).add(0.35), coir));
  const mud: N = smoothstep(0.42, 0.62, n.r.add(aux.y.mul(0.5)).sub(0.12)).mul(aux.y);
  c = mix(c, vec3(0.16, 0.125, 0.085).mul(b.r.add(0.5)), mud.mul(0.8));
  c = mix(c, vec3(0.06, 0.03, 0.02), enamel.mul(smoothstep(0.55, 0.95, aux.x)));
  m.colorNode = max(c, vec3(0.01)); m.metalnessNode = float(0);
  m.roughnessNode = clamp(float(0.95).sub(rubber.mul(0.47)).sub(enamel.mul(0.72)).add(n.a.sub(0.5).mul(0.3)).add(mud.mul(0.4)), 0.12, 1);
  m.normalNode = bumpNormal(mix(b.r.mul(0.0004), wv.mul(0.0004).add(b.r.mul(0.0012)).mul(near), cloth).add(coir.mul(b.b).mul(0.006)).mul(enamel.oneMinus()));
  return m;
}

function leafMaterial() {
  const m = new FoliageMaterial(), q: N = uv(), n: N = noise3(TSL.positionGeometry.mul(3)).toVar();
  const vein: N = smoothstep(0.06, 0.015, abs(q.x)).add(smoothstep(0.1, 0.02, abs(fract(q.y.mul(5).sub(abs(q.x).mul(2.2))).sub(0.5))).mul(0.4)).clamp(0, 1);
  const c: N = tintA.mul(n.r.sub(0.5).mul(0.7).add(1)).mul(vein.mul(0.22).add(0.95)).toVar();
  m.colorNode = c; m.translucencyNode = c.mul(vec3(1.25, 1.35, 0.5)).mul(vein.mul(-0.4).add(1)); m.roughnessNode = float(0.5); m.specularStrengthNode = float(0.7);
  // aux.x: how freely this leaf moves
  const wd: N = TSL.varying(windAt(TSL.modelWorldMatrix.mul(TSL.vec4(TSL.positionGeometry, 1)).xyz));
  const G: N = TSL.positionGeometry, at = (t: N): N => G.add(vec3(0.35, 0.5, 0.8).mul(sin(t.mul(5.1).add(aux.z.mul(40)).add(G.x.mul(6))).mul(wd.w).mul(aux.x).mul(0.006))), world = (v: N): N => TSL.varying(TSL.modelWorldMatrix.mul(TSL.vec4(v, 1)).xyz);
  m.positionNode = at(U.time); m.mrtNode = TSL.mrt({ velocity: worldVelocity(world(at(U.time)), world(at(prevTime))) });
  return m;
}

/** Lamplight on the porch without a light source: one lantern and two windows, evaluated analytically in house space. */
function lampLight(m: THREE.MeshStandardNodeMaterial, night: N) {
  const n: N = normalLocal.mul(TSL.faceDirection).toVar();
  const src = (p: [number, number, number], k: number, wrap: number, out: number): N => { const d: N = vec3(...p).sub(P).toVar(), d2: N = dot(d, d); return clamp(dot(n, d).div(d2.sqrt()).add(wrap).div(1 + wrap), 0, 1).div(d2.add(0.03)).mul(k).mul(out ? smoothstep(-0.05, 0.5, d.z.div(d2.sqrt())) : float(1)); };
  const under: N = smoothstep(2.62, 2.5, P.y).mul(smoothstep(-0.9, -1.03, P.z)); // the porch roof keeps it in
  const e: N = src([0.47, 1.95, -1.27], 0.05, 0.1, 0).add(src([1.17, 1.65, -1.0], 0.05, 0.25, 1)).add(src([-1.45, 1.65, -1.0], 0.04, 0.25, 1));
  m.emissiveNode = (m.colorNode as N).mul(vec3(1, 0.5, 0.19)).mul(e).mul(under).mul(night);
}

/** Sky occlusion the renderer cannot know about: under the porch roof, below the floor, up under the eaves, at the footing. */
function skyOcclusion(m: THREE.MeshStandardNodeMaterial, own: N = float(1)) {
  const inPorch: N = smoothstep(-1.0, -1.04, P.z).mul(smoothstep(2.62, 2.5, P.y)).mul(smoothstep(2.3, 2.0, abs(P.x)));
  const back: N = clamp(P.z.add(2.42).div(1.35), 0, 1), high: N = clamp(P.y.sub(0.36).div(2.1), 0, 1), end: N = smoothstep(0.9, 2.1, abs(P.x)).mul(0.3);
  const porch: N = back.mul(high.mul(0.1).add(0.17)).mul(end.oneMinus()).add(smoothstep(0.75, 1, high).mul(0.12)).mul(inPorch);
  const below: N = smoothstep(0.33, 0.24, P.y).mul(smoothstep(-2.2, -2.0, P.z)).mul(smoothstep(-1.0, -1.1, P.z)).mul(smoothstep(2.08, 1.95, abs(P.x))).mul(0.75);
  const rake: N = float(2.74 + 1.32).sub(abs(P.z.sub(0.6)).mul(0.8)).sub(P.y), eave: N = smoothstep(0.42, 0.0, rake).mul(smoothstep(-0.03, 0.02, rake)).mul(smoothstep(-1.12, -1.0, P.z)).mul(0.35);
  const foot: N = smoothstep(0.22, 0, P.y).mul(0.2);
  m.aoNode = clamp(float(1).sub(porch).sub(below), 0.12, 1).mul(eave.oneMinus()).mul(foot.oneMinus()).mul(own);
}

export interface HouseMaterials { map: Record<MatKey, THREE.Material>; night: N }
const CREAM: [number, number, number] = [0.53, 0.48, 0.375];
export function createHouseMaterials(): HouseMaterials {
  const night: N = uniform(0);
  const paint = createWoodMaterial({ paint: CREAM, bare: [0.29, 0.2, 0.12], weathering: 0.92, paintLeft: 0.96, seed: 3, nails: { pitch: 0.41, inset: 0.021, run: true }, moss: 0.45, altPaints: [[0.085, 0.145, 0.12], [0.16, 0.2, 0.2], CREAM] });
  // under each clapboard's lip: contact shadow and the soot that rain never washes off
  const lapX: N = uv().x, lap: N = smoothstep(2.5, 2.9, aux.w).mul(smoothstep(0.07, 0.106, lapX)).toVar(), lip: N = smoothstep(2.5, 2.9, aux.w).mul(smoothstep(0.0015, -0.002, lapX));
  paint.colorNode = (paint.colorNode as N).mul(lap.mul(lap).mul(-0.72).add(1)).mul(lip.mul(-0.45).add(1));
  const bare = createWoodMaterial({ bare: [0.3, 0.195, 0.11], weathering: 0.82, seed: 8, moss: 0.4 });
  const shake = createWoodMaterial({ bare: [0.21, 0.13, 0.075], weathering: 0.85, seed: 21, nails: false, ground: false, moss: 0 });
  // moss and lichen blanket for the roof: aux.y carries how wet the spot is
  const m1: N = noise3(P.mul(1.15).add(0.2)).toVar(), m2: N = noise3(P.mul(6.5)).toVar();
  const cover: N = m1.r.mul(0.75).add(m1.a.mul(0.25)).add(m2.r.sub(0.5).mul(0.34)).add(aux.w.mul(0.5)).toVar(), moss: N = smoothstep(0.68, 0.86, cover.add(m2.b.sub(0.5).mul(0.12))).toVar();
  const lich: N = smoothstep(0.6, 0.66, m2.g.oneMinus().mul(0.35).add(m1.g.mul(0.2)).add(m2.a.mul(0.4))).mul(0.5);
  let rc: N = shake.colorNode as N; rc = mix(rc, vec3(0.3, 0.31, 0.25), lich); rc = mix(rc, mix(vec3(0.03, 0.04, 0.012), vec3(0.1, 0.108, 0.032), m2.b.mul(0.7).add(m2.r.mul(0.4))), moss.mul(0.92));
  shake.colorNode = rc; shake.roughnessNode = mix(shake.roughnessNode as N, float(1), moss);
  void vec2; void exp; void floor; void select;
  // the butt of the course above sits here: shakes cast no map shadow, their contact is painted
  shake.colorNode = (shake.colorNode as N).mul(smoothstep(0.125, 0.168, uv().y).mul(-0.62).add(1));
  const stone = stoneMaterial(), metal = metalMaterial(), soft = softMaterial();
  for (const m of [paint, bare, metal, soft, stone]) {
    // soffits face grey boards and shaded soil, not the sunlit meadow the sky model assumes: pull their bounce back to neutral
    m.colorNode = (m.colorNode as N).mul(mix(vec3(1), m === metal ? vec3(0.75, 0.78, 1) : vec3(0.62, 0.7, 1.5), smoothstep(-0.35, -0.9, normalLocal.y.mul(m === metal ? TSL.faceDirection : 1))));
    lampLight(m, night); skyOcclusion(m, clamp(aux.y.mul(m === metal || m === soft ? 0 : -0.45).add(1), 0.3, 1));
  }
  return { night, map: { paint, siding: paint, bare, shake, stone, metal, glass: glassMaterial(), glow: glowMaterial(night), soft, leaf: leafMaterial() } };
}
