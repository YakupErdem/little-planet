/** Washed-out chambray: blue warp, white weft, slubs, faded crests, stitched hem, yard dirt. */
import * as THREE from 'three/webgpu';
import { TSL } from '../../core/tsl.ts';
import { liveSleeve } from './live.ts';
import { bumpNormal, noise3 } from '../../core/shaderLib.ts';
export function createClothMaterial(live = false): THREE.Material {
  const { attribute, uv, vec2, vec3, float, mix, smoothstep, positionGeometry, positionView, max, abs, sin, fract, normalView, positionViewDirection, step } = TSL;
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), u = uv(), p = positionGeometry, a = attribute('aCloth', 'vec4'), ao = a.x, wear = a.y, hem = a.z.mul(60), layer = a.w;
  if (live) m.positionNode = liveSleeve();
  const px = max(u.dFdx().length(), u.dFdy().length()), T = 0.00042, fade = smoothstep(T * 0.9, T * 0.25, px), w = u.div(T);
  const over = step(0.5, fract(w.x.floor().add(w.y.floor()).mul(0.5))), prof = mix(sin(fract(w.x).mul(Math.PI)), sin(fract(w.y).mul(Math.PI)), over); // plain weave
  const slubX = noise3(vec3(u.x.mul(46), u.y.mul(1.6), 0.31)).a, slubY = noise3(vec3(u.x.mul(1.6), u.y.mul(46), 0.77)).a, n = noise3(p.mul(4.1)), f = noise3(p.mul(21));
  const blue = vec3(0.098, 0.158, 0.272), white = vec3(0.42, 0.45, 0.49), thread = mix(blue, white, over);
  let c = mix(mix(blue, white, 0.34), thread, fade.mul(0.75)).mul(slubX.sub(0.5).mul(0.24).add(slubY.sub(0.5).mul(0.24)).add(1));
  c = mix(c, vec3(0.36, 0.41, 0.48), wear.mul(0.42).add(smoothstep(0.45, 0.75, n.r).mul(0.16)).add(smoothstep(0, 0.4, layer).mul(0.1)).clamp(0, 0.7));
  // two rows of topstitching along the hem of the outer turn
  const row = (d: number) => smoothstep(0.55, 0.3, abs(hem.sub(d))).mul(smoothstep(0.12, 0.2, fract(u.x.mul(390)))).mul(step(0.3, layer)).mul(step(layer, 0.7));
  const st = max(row(23.5), row(26.2)); c = mix(c, vec3(0.5, 0.48, 0.42), st.mul(0.75));
  const stain = smoothstep(0.55, 0.72, n.b.mul(0.35).add(n.r.mul(0.65))).mul(0.28).add(layer.mul(smoothstep(0.45, 0.7, f.r)).mul(0.13)); c = mix(c, vec3(0.15, 0.115, 0.075), stain.clamp(0, 0.4));
  const fuzz = float(1).sub(max(normalView.dot(positionViewDirection), 0)).pow(3).mul(0.32);
  m.colorNode = c.mul(ao.mul(0.35).add(0.65)).mul(fuzz.add(1));
  m.normalNode = bumpNormal(prof.mul(0.00009).mul(fade).add(f.r.mul(0.00022)).add(f.a.mul(0.00008)).add(n.r.mul(0.0016)).add(slubX.add(slubY).mul(0.00008)).add(st.mul(0.0002)));
  m.roughnessNode = float(0.92).sub(wear.mul(0.08)); m.aoNode = ao; void vec2; return m;
}
