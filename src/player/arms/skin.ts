/** Skin and nails. One material: tone, veins, sun tan, creases, pores, oily sheen and a cheap subsurface term. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../core/tsl.ts';
import { ARM, liveSkin } from './live.ts';
import { waterFilm } from '../../core/drops.ts';
import { U, W } from '../../core/uniforms.ts';
import { bumpNormal, noise3, sunColorAt } from '../../core/shaderLib.ts';
const { attribute, float, vec3, mix, smoothstep, positionGeometry, normalView, normalViewGeometry, positionView, diffuseColor, clamp, max, sin, abs, pow, vec4, normalize, normalGeometry, transformNormalToView, cameraViewMatrix, positionViewDirection } = TSL;

/** Physical model with a diffuse lobe that scatters: red light travels furthest, so it blurs fine bumps and wraps past the terminator. */
class SkinLightingModel extends (THREE as N).PhysicalLightingModel {
  nail: N;
  constructor(nail: N) { super(); this.nail = nail; }
  direct(input: N, builder: N) {
    const { lightDirection: L, lightColor, reflectedLight } = input, unused = vec3(0).toVar();
    super.direct({ ...input, reflectedLight: { ...reflectedLight, directDiffuse: unused } }, builder);
    const g = normalViewGeometry.dot(L), b = normalView.dot(L), nl = vec3(mix(g, b, 0.3), mix(g, b, 0.55), mix(g, b, 0.68)), w = vec3(0.19, 0.13, 0.1);
    const wrapped = max(nl.add(w).div(w.add(1)), 0).pow(vec3(1.25, 1.1, 1.05)).mul(vec3(1.0, 0.985, 0.98));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(wrapped).mul(diffuseColor.rgb).mul(0.955 / Math.PI));
  }
}
class SkinMaterial extends THREE.MeshStandardNodeMaterial {
  nail: N = null;
  override setupLightingModel(): N { return new SkinLightingModel(this.nail); }
}

/** Gravity and run-off belong to each hand, the material to both. */
const perHand = (k: 'down' | 'flow'): N => (TSL.uniform(new THREE.Vector3()) as N).onObjectUpdate(({ object }: N, self: N) => { const w = object?.userData?.wet; if (w) self.value.copy(w[k]); });

export function createSkinMaterial(live = false): THREE.Material {
  const m = new SkinMaterial(), p = positionGeometry, col = attribute('aCol', 'vec4'), inf = attribute('aInf', 'vec4'), na = attribute('aNail', 'vec4'); m.name = 'skin'; if (live) m.positionNode = liveSkin();
  const ao = col.x, red = col.y, tan = col.z, dirt = col.w, creaseMm = inf.x.sub(0.5).mul(24), creaseW = inf.y, palmar = inf.z, vein = inf.w, isNail = smoothstep(0.5, 0.6, na.x), isEye = smoothstep(0.2, 0.24, na.x).mul(isNail.oneMinus()), beard = na.w;
  // fine detail fades out before it can alias
  const px = max(positionView.dFdx().length(), positionView.dFdy().length()), fade = (size: number) => smoothstep(size * 0.55, size * 0.2, px);
  const n1 = noise3(p.mul(5.3)), n2 = noise3(p.mul(vec3(17, 19, 18)).add(n1.xyz.mul(0.05))), n3 = noise3(p.mul(61));
  const cells = noise3(p.mul(vec3(118, 150, 132)).add(n2.xyz.mul(0.3))).g; // skin field polygons, ~1 mm
  // ---- skin tone ----
  const pale = vec3(0.43, 0.292, 0.206), tanned = vec3(0.315, 0.193, 0.116), palm = vec3(0.42, 0.262, 0.182);
  let c: N = mix(mix(pale, tanned, tan.mul(0.92).add(n1.r.sub(0.5).mul(0.5)).clamp(0, 1)), palm, palmar.mul(0.7));
  c = mix(c, c.mul(vec3(1.07, 0.77, 0.73)), clamp(red.mul(0.9).add(n2.r.sub(0.5).mul(0.9)), 0, 1).mul(0.8)); // blood
  c = mix(c, c.mul(vec3(1.05, 1.02, 0.86)), smoothstep(0.5, 0.75, n1.a).mul(0.6)); // sallow patches
  c = c.mul(n2.b.sub(0.5).mul(0.22).add(n3.r.sub(0.5).mul(0.24)).add(1));
  c = mix(c, vec3(0.27, 0.205, 0.165), vein.mul(live ? ARM.tense.mul(0.3).add(0.32) : 0.36)); // blue shows through as desaturated, slightly green
  const spots = smoothstep(0.155, 0.075, noise3(p.mul(vec3(9.3, 10.1, 8.7)).add(0.37)).g.add(n3.r.sub(0.5).mul(0.12))).mul(tan).mul(palmar.oneMinus());
  const freckle = smoothstep(0.2, 0.1, noise3(p.mul(27)).g.add(n2.r.sub(0.5).mul(0.35))).mul(tan).mul(palmar.oneMinus());
  c = c.mul(mix(vec3(1), vec3(0.72, 0.6, 0.52), clamp(spots.mul(0.75).add(freckle.mul(0.4)), 0, 0.8)));
  // ---- creases over the joints ----
  const lat = noise3(p.mul(11)).r.sub(0.5).mul(3.2), wob = creaseMm.add(lat).add(n2.a.sub(0.5).mul(1.6));
  const ln = pow(abs(sin(wob.mul(1.35))).oneMinus(), 5).mul(0.7).add(pow(abs(sin(wob.mul(2.9).add(1.2))).oneMinus(), 4).mul(0.45)).mul(creaseW).mul(n3.r.mul(0.9).add(0.45));
  c = c.mul(mix(vec3(1), vec3(0.72, 0.58, 0.54), ln.mul(0.62).clamp(0, 1)));
  // work grime: worst in folds, broken up
  const grime = clamp(dirt.mul(1.1).add(ln.mul(0.16)).mul(n3.r.mul(1.1).add(0.35)).add(smoothstep(0.62, 0.8, n1.b.mul(0.5).add(n2.r.mul(0.5))).mul(0.1)), 0, 0.8);
  c = mix(c, vec3(0.085, 0.062, 0.045), grime);
  c = mix(c, vec3(0.15, 0.134, 0.118).mul(n3.r.mul(0.5).add(0.75)), beard.mul(0.86)); // skin seen through grey stubble
  const flush = live ? ARM.tense.mul(0.5) : float(0); c = mix(c, c.mul(vec3(1.05, 0.86, 0.83)), smoothstep(0.35, 0.95, red).mul(flush.add(0.35))); // blood stands in the knuckles
  const water: N = live ? waterFilm(ARM.wet, p.mul(1000), px.mul(1000), perHand('down'), perHand('flow')).toVar('skinWater') : vec4(0), film = live ? ARM.wet.mul(0.85) : float(0);
  c = c.mul(film.mul(-0.16).add(1)); if (live) { const lean = water.xyz.dot(perHand('down')).clamp(-1, 1); c = c.mul(water.w.mul(lean.mul(0.75).add(0.12)).add(1)); } // water darkens skin; a bead is a lens: dark towards the sky, bright below
  // light that leaks into occluded folds comes back red
  c = c.mul(pow(max(ao, 0.08), vec3(0.0, 0.07, 0.1)));

  // ---- nails ----
  const lw = na.y.sub(0.5).mul(2), a = na.z, edge = smoothstep(0.135, 0.105, a.add(lw.mul(lw).mul(0.045)).add(n2.r.sub(0.5).mul(0.02))); // a: 0 free edge, 1 cuticle
  const lunula = smoothstep(0.735, 0.775, a.add(lw.mul(lw).mul(-0.16)).add(0)).mul(smoothstep(0.75, 0.45, abs(lw)));
  let nc: N = mix(vec3(0.42, 0.25, 0.192), vec3(0.45, 0.3, 0.235), smoothstep(0.55, 0.85, a)).mul(n3.r.sub(0.5).mul(0.12).add(1));
  nc = mix(nc, vec3(0.4, 0.2, 0.15), smoothstep(0.24, 0.15, a).mul(0.5)); // onychodermal band
  nc = mix(nc, vec3(0.53, 0.41, 0.34), lunula.mul(0.55)); nc = mix(nc, vec3(0.47, 0.41, 0.31), edge);
  const under = smoothstep(0.075, 0.135, a).mul(edge).mul(n2.r.mul(1.3)).add(smoothstep(0.8, 1.0, abs(lw)).mul(0.55)).add(smoothstep(0.9, 1.0, a).mul(0.45));
  nc = mix(nc, vec3(0.1, 0.07, 0.05), under.clamp(0, 0.75).mul(n2.b.add(0.35)).clamp(0, 0.7));
  // ---- eyes (the driver's head uses the same material) ----
  const er = na.y.add(n3.r.sub(0.5).mul(0.02)), iris = mix(vec3(0.04, 0.055, 0.06), vec3(0.1, 0.12, 0.115), n3.g), eye = mix(mix(vec3(0.012), iris, smoothstep(0.13, 0.17, er)), mix(vec3(0.035, 0.035, 0.035), vec3(0.27, 0.225, 0.195), smoothstep(0.36, 0.44, er)), smoothstep(0.32, 0.37, er));
  m.colorNode = mix(mix(c, nc, isNail), eye, isEye);

  // ---- microrelief ----
  const h = cells.mul(0.000055).mul(fade(0.0011)).add(n3.g.mul(0.00007).mul(fade(0.0024))).sub(ln.mul(0.00016).mul(fade(0.0016))).add(n2.b.mul(0.00012)).mul(film.mul(-0.45).add(1));
  const ridges = noise3(vec3(lw.mul(1.9), a.mul(0.12), na.z.mul(0.02))).b.mul(0.000014);
  const relief = bumpNormal(mix(h, ridges, isNail).mul(isEye.oneMinus())); m.normalNode = live ? normalize(relief.add(transformNormalToView(normalize(normalGeometry.add(water.xyz.mul(0.8)))).sub(transformNormalToView(normalGeometry)))) : relief;
  const oil = smoothstep(0.35, 0.7, n1.r.mul(0.6).add(n2.a.mul(0.4)));
  const sk = mix(float(0.6), float(0.455), oil).add(palmar.mul(0.06)).add(grime.mul(0.25)).add(cells.sub(0.5).mul(0.12)).add(ao.oneMinus().mul(0.12));
  m.roughnessNode = mix(sk, mix(float(0.47), float(0.6), edge).add(n3.r.sub(0.5).mul(0.16)), isNail).add(beard.mul(0.2)).mul(isEye.mul(-0.75).add(1)).clamp(0.12, 0.95);
  if (live) {
    // a breath of sweat in the pores, then rain: a film first, beads on top
    const sweat = smoothstep(0.56, 0.72, cells).mul(fade(0.0011)).mul(ARM.tense.mul(0.6).add(0.25)).mul(oil).mul(isNail.oneMinus());
    m.roughnessNode = mix(mix(m.roughnessNode, float(0.3), sweat.mul(0.6)), float(0.3), film.mul(0.75)).mul(water.w.mul(-0.72).add(1)).clamp(0.06, 0.95);
    // sun through the fingers: red where the flesh is thin and at the rims, where the way through is short
    const L = cameraViewMatrix.mul(vec4(U.sunDir, 0)).xyz, back = smoothstep(0.15, -0.55, normalViewGeometry.dot(L)), through = max(positionViewDirection.dot(L).negate(), 0).pow(2).mul(0.75).add(0.25), rim = normalViewGeometry.dot(positionViewDirection).clamp(0, 1).oneMinus().pow(2.2);
    const thin = na.y.mul(isNail.oneMinus()).add(isNail.mul(0.9)), light = sunColorAt(U.camPos).mul(W.sunAtt).mul(U.keyIsMoon.oneMinus());
    m.emissiveNode = light.mul(vec3(1, 0.2, 0.065)).mul(back).mul(through).mul(thin.mul(rim.mul(0.075).add(0.011)).add(rim.mul(0.006))).mul(ao.mul(ao));
  }
  m.aoNode = mix(ao.mul(0.78).add(0.22), float(0.9), isNail);
  return m;
}
