/** Shared tree materials: 4 barks, 1 leaf, 1 fruit, rope, rubber. All lazily created once. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../core/tsl.ts';
import { U } from '../../core/uniforms.ts';
import { noise3c, windAt } from '../../core/shaderLib.ts';
import { worldVelocity } from '../../core/velocity.ts';
import { FoliageMaterial } from '../../materials/FoliageMaterial.ts';
import { leafAtlas } from './leafAtlas.ts';
import { birchRelief, oakRelief, pineRelief, woodRelief, type Relief } from './texgen.ts';
const { Fn, attribute, positionGeometry, modelWorldMatrix, modelWorldMatrixInverse, normalLocal, normalGeometry, vec2, vec3, vec4, float, sin, mix, smoothstep, clamp, max, texture, uv, normalMap, normalWorldGeometry, normalViewGeometry, transformNormalToView, faceDirection, normalize, dot, pow, abs } = TSL;

const once = <T>(f: () => T) => { let v: T | undefined; return () => (v ??= f()); };

/** Time of the previous rendered frame, advanced by the frame counter so that extra passes do not disturb it. */
const prevTime: N = (() => {
  let frame = -1, cur = 0, prev = 0;
  return TSL.uniform(0).onRenderUpdate(() => { if (U.frame.value !== frame) { frame = U.frame.value; prev = cur || U.time.value; cur = U.time.value; } return prev; });
})();
const vWorld: N = TSL.varyingProperty('vec3', 'vTreeWorld'), vPrev: N = TSL.varyingProperty('vec3', 'vTreePrev');
/** Shared by wood and leaves: same inputs give the same offset, so attachments stay closed. One windAt (two fetches).
 *  Also hands last frame's position to the motion vectors; the gust field itself is slow enough to reuse. */
const swayed = (flutter: boolean): N => Fn(() => {
  const s = attribute('sway', 'vec4'), p = positionGeometry, wp = modelWorldMatrix.mul(vec4(p, 1)).xyz, w = windAt(wp).toVar();
  const dir = modelWorldMatrixInverse.mul(vec4(w.xyz, 0)).xyz.toVar(), flex = s.x.mul(1.25), ph = s.y, gust = w.w, h = s.w;
  const offset = (t: N): N => {
    const osc = sin(t.mul(ph.mul(0.9).add(1.5)).add(ph.mul(21))).mul(0.42).add(sin(t.mul(ph.mul(1.7).add(3.1)).add(ph.mul(57)).add(p.y)).mul(0.2));
    let off: N = dir.mul(h.mul(h).mul(0.035).add(flex.mul(0.085)).mul(osc.add(1))).add(vec3(0, flex.mul(osc).mul(gust).mul(0.035), 0));
    if (flutter) {
      const k = p.x.mul(37).add(p.z.mul(53)).add(p.y.mul(29));
      off = off.add(normalGeometry.mul(sin(t.mul(9.5).add(k)).add(sin(t.mul(14.3).add(k.mul(1.7))).mul(0.5)).mul(s.z).mul(gust.mul(0.011).add(0.0015))));
    }
    return p.add(off);
  };
  const now = offset(U.time).toVar();
  vWorld.assign(modelWorldMatrix.mul(vec4(now, 1)).xyz); vPrev.assign(modelWorldMatrix.mul(vec4(offset(prevTime), 1)).xyz);
  return now;
})();
/** Wind on the vertices plus matching motion vectors for the temporal passes. */
const sway = (m: THREE.MeshStandardNodeMaterial, flutter: boolean) => { m.positionNode = swayed(flutter); m.mrtNode = TSL.mrt({ velocity: worldVelocity(vWorld, vPrev) }); };

interface BarkIO { t: N; h: N; m: N; r: N; ao: N; rnd: N; sp: N; n1: N; n2: N; n3: N; up: N; shade: N; p: N }
/** Common bark plumbing: relief map, thickness-dependent detail strength, crevice occlusion. */
function bark(rel: Relief, strength: number, shadeFn: (b: BarkIO) => { color: N; rough: N; bump?: N }): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), aux = attribute('aux', 'vec4'), t = texture(rel.tex, uv()), p = positionGeometry;
  const r = aux.x.mul(aux.x).mul(0.5), n1 = noise3c(p.mul(0.27)), n2 = noise3c(p.mul(1.3).add(0.37)), n3 = noise3c(p.mul(vec3(9.7, 5.3, 9.7)));
  const io: BarkIO = { t, h: t.b, m: t.a, r, ao: aux.y, rnd: aux.z, sp: aux.w, n1, n2, n3, up: dot(normalWorldGeometry, normalize(TSL.positionWorld)), shade: smoothstep(0.15, -0.55, dot(normalWorldGeometry, U.sunDir)), p };
  const o = shadeFn(io), k = float(o.bump ?? 1).mul(mix(0.35, 1, smoothstep(0.006, 0.09, r))).mul(strength);
  sway(m, false); m.colorNode = o.color.mul(n3.r.mul(0.75).add(n3.b.mul(0.55)).add(0.35)); m.roughnessNode = o.rough; m.metalness = 0;
  m.normalNode = normalMap(vec3(t.rg, float(1)), vec2(k, k));
  m.aoNode = aux.y.mul(mix(mix(1, 0.32, smoothstep(0.02, 0.1, r)), 1, smoothstep(0.1, 0.65, t.b)));
  return m;
}

export const oakBark = once(() => bark(oakRelief(), 0.95, ({ h, m, r, sp, n1, n2, n3, up, shade, p }) => {
  const thick = smoothstep(0.012, 0.09, r), crev = smoothstep(0.17, 0.42, h.add(n3.r.sub(0.5).mul(0.2)));
  const ridge = mix(vec3(0.062, 0.052, 0.042), vec3(0.16, 0.15, 0.133), clamp(m.mul(1.15).add(n2.r.mul(0.5)).sub(0.32), 0, 1));
  const old = mix(mix(vec3(0.075, 0.062, 0.049), vec3(0.03, 0.023, 0.017), smoothstep(0.06, 0.2, r)).mul(m.mul(1.3).add(0.4)), ridge, crev);
  const young = mix(vec3(0.105, 0.085, 0.062), vec3(0.165, 0.155, 0.125), n2.r);
  let c: N = mix(young, old, thick);
  // algae film on the damp side, crustose lichen on ridges, cushion moss where water sits
  c = c.mul(mix(vec3(0.72, 0.68, 0.62), vec3(1.25, 1.22, 1.15), smoothstep(0.32, 0.68, n1.b.mul(0.55).add(n2.r.mul(0.45))))); // no two square metres of an old trunk have the same grey
  c = mix(c, vec3(0.085, 0.1, 0.045), shade.mul(smoothstep(0.38, 0.62, n1.r)).mul(0.55).mul(thick));
  const lichen = smoothstep(0.62, 0.7, n2.b.mul(0.6).add(n1.a.mul(0.4)).add(shade.mul(0.05))).mul(crev).mul(smoothstep(0.42, 0.62, m));
  c = mix(c, mix(vec3(0.23, 0.26, 0.185), vec3(0.32, 0.325, 0.27), n2.a), lichen.mul(0.6));
  const mossy = smoothstep(0.52, 0.66, n1.r.mul(0.55).add(n2.r.mul(0.25)).add(shade.mul(0.13)).add(clamp(up, 0, 1).mul(0.16)).add(smoothstep(0.9, 0, p.y).mul(0.12)).sub(h.mul(0.06))).mul(smoothstep(0.03, 0.12, r));
  c = mix(c, mix(vec3(0.032, 0.05, 0.012), vec3(0.085, 0.12, 0.03), n2.b), mossy.mul(0.8).mul(m.mul(0.5).add(0.6)));
  // sp > .5 exposed heartwood or rope-polished patch
  c = mix(c, mix(vec3(0.17, 0.125, 0.08), vec3(0.31, 0.25, 0.175), m), smoothstep(0.4, 0.75, sp));
  return { color: c, rough: mix(0.94, 0.8, lichen).sub(smoothstep(0.5, 1, sp).mul(0.22)), bump: mix(1, 0.35, max(mossy.mul(0.7), smoothstep(0.4, 0.8, sp))) };
}));

export const pineBark = once(() => bark(pineRelief(), 1.1, ({ h, m, r, sp, n1, n2, shade, p }) => {
  const high = smoothstep(1.9, 4.2, p.y.add(n1.r.sub(0.5).mul(2.6))), crev = smoothstep(0.12, 0.4, h);
  const low = mix(vec3(0.085, 0.058, 0.044), vec3(0.2, 0.158, 0.13), m), top = mix(vec3(0.27, 0.105, 0.04), vec3(0.4, 0.2, 0.095), m);
  let c: N = mix(mix(vec3(0.026, 0.017, 0.012), vec3(0.13, 0.055, 0.025), high), mix(low, top, high), crev);
  c = mix(c, vec3(0.075, 0.085, 0.045), shade.mul(smoothstep(0.42, 0.64, n1.r)).mul(high.oneMinus()).mul(0.5));
  c = mix(mix(vec3(0.14, 0.085, 0.05), vec3(0.2, 0.135, 0.085), n2.r), c, smoothstep(0.012, 0.045, r));
  c = mix(c, vec3(0.19, 0.18, 0.16).mul(n2.r.mul(0.7).add(0.55)), smoothstep(0.2, 0.4, sp).mul(0.85));
  return { color: c, rough: mix(0.92, 0.72, high.mul(m)), bump: mix(1, 0.62, high) };
}));

export const birchBark = once(() => bark(birchRelief(), 1, ({ h, m, r, sp, n1, n2, n3, shade, p }) => {
  const papery = smoothstep(0.012, 0.03, r), white = mix(vec3(0.5, 0.46, 0.4), vec3(0.68, 0.66, 0.61), n1.r.mul(0.7).add(n2.r.mul(0.4)));
  // black diamonds and corky plates climb from the base and sit below old branches
  const rough = smoothstep(0.5, 0.64, n1.b.mul(0.3).add(n2.r.mul(0.62)).add(smoothstep(1.7, -0.1, p.y).mul(0.42)).sub(h.mul(0.1)));
  let c: N = mix(white, vec3(0.42, 0.26, 0.15), smoothstep(0.2, 0.42, m).mul(0.6));
  c = mix(c, vec3(0.035, 0.03, 0.027), smoothstep(0.42, 0.72, m));
  c = mix(c, mix(vec3(0.03, 0.025, 0.022), vec3(0.24, 0.225, 0.2), smoothstep(0.38, 0.66, n3.b.mul(0.5).add(n2.b.mul(0.5)))), rough.mul(0.92));
  c = mix(c, vec3(0.2, 0.22, 0.13), shade.mul(smoothstep(0.45, 0.65, n1.r)).mul(0.38));
  c = mix(mix(vec3(0.075, 0.038, 0.028), vec3(0.125, 0.07, 0.05), n2.r), c, papery);
  c = mix(c, vec3(0.03, 0.026, 0.022), smoothstep(0.45, 0.8, sp));
  return { color: c, rough: mix(0.58, 0.93, rough).add(h.mul(0.05)), bump: mix(1, 2.4, rough) };
}));

/** Bare, silvered dead wood; aux.w = remaining bark. */
export const deadWood = once(() => bark(woodRelief(), 1.2, ({ h, m, sp, n1, n2, shade, p }) => {
  let c: N = mix(vec3(0.095, 0.08, 0.063), vec3(0.265, 0.252, 0.228), m.mul(0.65).add(n1.r.mul(0.35)));
  c = mix(c, vec3(0.055, 0.04, 0.028), smoothstep(0.35, 0.05, h));
  c = mix(c, vec3(0.19, 0.125, 0.075), smoothstep(0.55, 0.72, n1.b.mul(0.5).add(n2.r.mul(0.5))).mul(0.55));
  c = mix(c, vec3(0.1, 0.11, 0.055), shade.mul(smoothstep(0.4, 0.62, n1.r)).mul(0.5).add(smoothstep(0.55, 0, p.y).mul(n2.r).mul(0.6)));
  const bk = smoothstep(0.35, 0.65, sp);
  c = mix(c, mix(vec3(0.026, 0.02, 0.015), vec3(0.15, 0.125, 0.1), smoothstep(0.15, 0.7, texture(oakRelief().tex, uv().mul(0.75)).b).mul(n2.r.mul(0.7).add(0.6))), bk);
  c = mix(c, vec3(0.2, 0.21, 0.15), bk.mul(smoothstep(0.62, 0.72, n2.b.mul(0.65).add(n1.a.mul(0.35)))).mul(0.6));
  return { color: c, rough: mix(0.8, 0.95, bk), bump: mix(1, 1.7, bk) };
}));

export const leafMaterial = once(() => {
  const m = new FoliageMaterial(), tint = attribute('tint', 'vec4'), crown = attribute('crown', 'vec4'), d = texture(leafAtlas(), uv());
  const fine = uv().y.lessThan(0.5).select(1, 0); // needle cells keep raw coverage and are resolved stochastically
  const base = tint.rgb.mul(tint.rgb), vein = d.g, brown = smoothstep(tint.w.oneMinus().mul(1.1), tint.w.oneMinus().mul(1.1).add(0.3), d.b);
  const dead = mix(vec3(0.105, 0.058, 0.022), vec3(0.2, 0.125, 0.055), d.r), tone = mix(0.55, 1.45, d.r);
  let c: N = mix(base.mul(tone), base.mul(1.55).add(vec3(0.016, 0.02, 0.005)), vein.mul(0.5));
  const lum = dot(c, vec3(0.3, 0.6, 0.1)); // matt, paler underside
  c = mix(c, mix(c, vec3(lum), 0.3).mul(1.22), faceDirection.lessThan(0).select(1, 0));
  c = mix(c, dead, brown);
  m.colorNode = c;
  m.translucencyNode = mix(base.mul(tone).mul(vec3(1.55, 1.62, 0.5)), dead.mul(0.7), brown).mul(vein.mul(0.42).oneMinus()).mul(mix(1, 0.4, fine));
  m.roughnessNode = clamp(float(0.5).add(d.r.sub(0.5).mul(0.3)).add(brown.mul(0.3)), 0.3, 0.9); m.specularStrengthNode = uv().y.lessThan(0.625).select(0.14, 0.5);
  const nf = normalViewGeometry.mul(faceDirection), cv = transformNormalToView(crown.xyz);
  m.normalNode = normalize(nf.mul(0.62).add(cv.mul(0.55)));
  m.aoNode = clamp(crown.w.mul(0.5).add(0.5), 0.06, 1);
  const dith = (seed: N): N => mix(0.5, TSL.interleavedGradientNoise(TSL.screenCoordinate.xy.add(seed)).mul(0.76).add(0.12), fine);
  m.maskNode = d.a.greaterThan(dith(U.frame.mod(16).mul(5.588238))); m.maskShadowNode = d.a.greaterThan(dith(float(0)).mul(0.88));
  sway(m, true);
  return m;
});

/** Apples, berries, cones, fungi: vertex tint (sqrt linear) + aux (x gloss, y ao, z random, w blush/ring). */
export const fruitMaterial = once(() => {
  const m = new THREE.MeshPhysicalNodeMaterial(), tint = attribute('tint', 'vec4'), aux = attribute('aux', 'vec4'), n = noise3c(positionGeometry.mul(4.3)), n2 = noise3c(positionGeometry.mul(19));
  const c = tint.rgb.mul(tint.rgb);
  m.colorNode = c.mul(mix(0.72, 1.28, n.r)).mul(mix(1, n2.r.mul(0.7).add(0.65), aux.x.oneMinus())).add(smoothstep(0.7, 0.78, n2.b).mul(aux.x).mul(0.05));
  m.roughnessNode = mix(0.92, 0.33, aux.x).add(n.a.mul(0.1)); m.aoNode = aux.y;
  sway(m, false);
  return m;
});
void pow; void abs; void normalLocal;
