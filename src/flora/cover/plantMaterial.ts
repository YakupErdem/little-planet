/**
 * GPU side of the ground cover. Instances live in one static float texture (3 texels each); meshes only carry a
 * compact list of instance ids (`iid`), so culling uploads a few hundred integers.
 *   texel 0  root xyz, scale        texel 1  orientation quaternion
 *   texel 2  hue random, value random, dryness (plants) / moisture (rocks), fade-out distance in metres
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../core/tsl.ts';
import { U } from '../../core/uniforms.ts';
import { bumpNormal, noise3c, rotateAround, windAt } from '../../core/shaderLib.ts';
import { FoliageMaterial } from '../../materials/FoliageMaterial.ts';
const { Fn, attribute, textureLoad, ivec2, int, vec3, vec4, float, uniform, normalLocal, positionGeometry, normalGeometry, positionPrevious, modelWorldMatrix, normalize, cross, dot, length, max, min, mix, smoothstep, clamp, select, sin, cos, abs, fract, step, varying, varyingProperty } = TSL;

export const DATA_WIDTH = 1536; // divisible by 3
export interface CoverPlacement { position: N; shadow: N; rand: N }
/** World size of one pixel at one metre; keeps stems and hairs at least a pixel wide instead of flickering. */
export const pixelScale: N = uniform(0.0012);
export const CUT_HEIGHT = 0.04;

const qrot = (q: N, v: N): N => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

/** `bend` false for stones: no wind, no trampling, no mowing. `windScale` is how limp the plants are. */
export function coverPlacement(data: THREE.DataTexture, bend: boolean, cutNode?: (dir: N) => N): CoverPlacement {
  const id = int(attribute('iid', 'float').add(0.5)), px = id.mul(3).mod(DATA_WIDTH), py = id.mul(3).div(DATA_WIDTH);
  const texel = (k: number): N => textureLoad(data, ivec2(px.add(k), py));
  const t0 = texel(0).toVar(), quat = texel(1).toVar(), rand = texel(2).toVar();
  // one varying only: the standard material already uses nearly all 16. w = size of a stone, or how much of a plant is mown off
  const vRand = varyingProperty('vec4', 'vCoverRand');
  const build = (shadow: boolean): N => Fn((_: N, builder: N) => {
    const rootW = modelWorldMatrix.mul(vec4(t0.xyz, 1)).xyz.toVar(), dist = length(rootW.sub(U.camPos)).toVar();
    const scale = t0.w.mul(smoothstep(rand.w, rand.w.mul(0.82), dist)).toVar();
    const p = positionGeometry.mul(scale).toVar(), n = vec3(normalGeometry).toVar(), up = normalize(rootW).toVar();
    vRand.assign(vec4(rand.xyz, bend ? 0 : t0.w));
    if (!bend) {
      p.assign(qrot(quat, p)); n.assign(qrot(quat, n)); normalLocal.assign(n);
      const outP = t0.xyz.add(p); if (builder.needsPreviousData?.()) positionPrevious.assign(outP);
      return outP;
    }
    const aux = attribute('paux', 'vec4'), puv = attribute('puv', 'vec4'), hair = step(0.75, attribute('pcol', 'vec4').w);
    if (cutNode) {
      const c = cutNode(up), k = select(p.y.greaterThan(CUT_HEIGHT), mix(1, float(CUT_HEIGHT).div(max(p.y, 1e-3)), c), 1), b = puv.zw.mul(scale), kx = k.mul(k); // flower heads shrink to nothing on the stub
      vRand.w.assign(c.mul(smoothstep(CUT_HEIGHT * 0.9, CUT_HEIGHT * 1.6, p.y)));
      p.assign(vec3(b.x.add(p.x.sub(b.x).mul(kx)), p.y.mul(k), b.y.add(p.z.sub(b.y).mul(kx))));
    }
    p.assign(qrot(quat, p)); n.assign(qrot(quat, n));
    // wind and wheels as one bending vector (radians) in the tangent plane, applied as an arc that grows toward the tip
    const w = windAt(rootW), ph = rand.x.mul(40), sway = sin(U.time.mul(rand.y.mul(2.2).add(2.6)).add(ph)).mul(0.13).add(sin(U.time.mul(rand.x.mul(4).add(7.5)).add(ph.mul(2.7))).mul(0.045)).mul(w.w.add(0.12));
    const d = rootW.sub(U.mowerPos), flat = d.sub(up.mul(dot(d, up))), l = max(length(flat), 1e-3), press = smoothstep(0.78, 0.36, l);
    const away = normalize(flat.div(l).add(U.mowerFwd.mul(smoothstep(0.5, 0.1, l).mul(0.8))));
    const vec = w.xyz.mul(0.34).add(cross(up, w.xyz).mul(sway)).add(w.xyz.mul(sway.mul(1.2))).mul(float(1).sub(press.mul(0.8))).add(away.mul(press.mul(1.42))).toVar();
    const vecL = vec.mul(TSL.mat3(modelWorldMatrix)), upL = up.mul(TSL.mat3(modelWorldMatrix)), th = max(length(vecL), 1e-4), axis = cross(upL, vecL).div(th);
    const ang = min(th, 1.45).mul(aux.x);
    p.assign(rotateAround(p, axis, ang)); n.assign(rotateAround(n, axis, ang));
    // strands: camera-facing ribbon round the stored tangent; round stems: inflate to a pixel
    const eye = shadow ? select(U.keyIsMoon.greaterThan(0.5), U.moonDir, U.sunDir).mul(TSL.mat3(modelWorldMatrix)) : normalize(U.camPos.sub(modelWorldMatrix.mul(vec4(t0.xyz.add(p), 1)).xyz)).mul(TSL.mat3(modelWorldMatrix));
    const side = normalize(cross(n, eye).add(1e-5)), minR = shadow ? float(0.0009) : dist.mul(pixelScale).mul(0.42), rad = aux.w.mul(scale), thin = step(1e-6, aux.w).mul(step(0.01, scale));
    // hairs finer than a pixel are thinned out in number rather than all drawn too wide
    const keep = shadow ? float(1) : mix(1, step(aux.z, clamp(rad.div(minR).mul(1.7), 0.1, 1)), hair.mul(step(aux.w, 0.0003)));
    const r = max(rad, min(minR, rad.mul(5).add(0.0004))).mul(thin).mul(keep);
    p.addAssign(mix(n.mul(r.sub(rad.mul(thin))), side.mul(puv.x).mul(r), hair));
    n.assign(normalize(mix(n, cross(side, n).add(side.mul(puv.x.mul(0.7))).add(upL.mul(0.35)), hair)));
    normalLocal.assign(n);
    const outP = t0.xyz.add(p); if (builder.needsPreviousData?.()) positionPrevious.assign(outP);
    return outP;
  })();
  return { position: build(false), shadow: build(true), rand: vRand };
}

export function plantMaterial(place: CoverPlacement): FoliageMaterial {
  const m = new FoliageMaterial();
  m.positionNode = place.position; m.castShadowPositionNode = place.shadow;
  const pc = varying(attribute('pcol', 'vec4')), aux = varying(attribute('paux', 'vec4')), puv = varying(attribute('puv', 'vec4')), mat = varying(attribute('pmat', 'vec4')), rnd = place.rand;
  const u = puv.x, v = puv.y, au = abs(u), surf = float(1).sub(step(0.75, pc.w));
  const base = pc.rgb.mul(pc.rgb), nz = noise3c(positionGeometry.mul(6.3).add(rnd.x.mul(7)).add(aux.z.mul(3)));
  // venation, faded out once finer than a pixel
  const lod = (x: N): N => clamp(float(1.25).sub(x.fwidth().mul(2.4)), 0, 1);
  const pn = mat.z.mul(32), pq = v.mul(pn).sub(au.mul(pn).mul(0.16)), hasPin = smoothstep(0.5, 1.5, pn);
  const pinS = smoothstep(0.34, 0.5, abs(fract(pq).sub(0.5))).mul(smoothstep(1.02, 0.6, au)).mul(lod(pq)), mid = smoothstep(max(au.fwidth().mul(1.6), 0.085), 0, au).mul(hasPin);
  const sq = u.mul(mat.w.mul(32)), par = cos(sq.mul(Math.PI)).mul(0.5).add(0.5).pow(3).mul(smoothstep(0.5, 1.5, mat.w.mul(32))).mul(lod(sq)).mul(surf);
  const vein = max(pinS.mul(hasPin).mul(0.42), mid.mul(0.9));
  const chevK = step(0.25, pc.w).mul(surf), vc = v.sub(float(0.64).sub(au.mul(0.42))), chev = smoothstep(0.1, 0.0, abs(vc.add(0.02))).mul(smoothstep(0.98, 0.7, au)).mul(chevK).mul(smoothstep(0.1, 0.5, rnd.y));
  const green = clamp(base.g.sub(max(base.r, base.b)).div(base.g.add(0.01)).mul(3), 0, 1);
  let col: N = base.mul(mix(0.78, 1.2, nz.r)).mul(mix(0.84, 1.15, rnd.y));
  const veinCol = mix(col.mul(1.12), col.mul(1.5).add(vec3(0.018, 0.022, 0.006)), green);
  col = mix(col, veinCol, vein.mul(0.75));
  col = col.mul(float(1).sub(par.mul(0.2)));
  col = mix(col, vec3(0.13, 0.19, 0.085), chev.mul(0.7));
  // sun-starved to sun-bleached greens per plant
  const lum = dot(col, vec3(0.25, 0.65, 0.1));
  col = mix(col, vec3(1.75, 1.35, 0.62).mul(lum), green.mul(smoothstep(0.35, 1, rnd.z.add(nz.a.sub(0.5).mul(0.5)))).mul(0.6));
  col = mix(col, col.mul(vec3(0.86, 0.98, 1.08)), green.mul(rnd.x).mul(0.5));
  col = mix(col, vec3(0.085, 0.1, 0.034), rnd.w.mul(0.92)); // sap-pale cut ends instead of petals
  m.colorNode = col.mul(mix(0.62, 1, aux.y));
  m.translucencyNode = col.mul(mix(vec3(1.18, 1.04, 0.78), vec3(1.4, 1.5, 0.4), green)).mul(mat.x).mul(float(1).sub(vein.mul(0.45))).mul(aux.y);
  const gloss = mat.y.mul(255 / 255);
  m.roughnessNode = clamp(float(0.86).sub(gloss.mul(0.6)).add(nz.b.sub(0.5).mul(0.25)), 0.2, 1);
  m.specularStrengthNode = mix(0.1, 0.62, gloss).mul(surf.mul(0.7).add(0.3)).mul(aux.y);
  m.aoNode = aux.y;
  m.normalNode = bumpNormal(pinS.mul(hasPin).mul(-0.00022).add(mid.mul(-0.0003)).add(par.mul(-0.00018)).add(nz.b.mul(0.00035)).mul(surf));
  void sin; void vec4;
  return m;
}
