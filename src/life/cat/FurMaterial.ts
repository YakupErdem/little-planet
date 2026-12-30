/** Hair shading for the shells: wrapped diffuse with strand terms, two soft lobes along the hair, and backlit tips. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../core/tsl.ts';
import { SkyIrradianceNode } from '../../materials/environment.ts';
const { normalView, positionViewDirection, diffuseColor, float, clamp, dot, sqrt, max, normalize, smoothstep } = TSL;

class FurLightingModel extends (THREE as N).LightingModel {
  m: FurMaterial;
  constructor(m: FurMaterial) { super(); this.m = m; }
  direct({ lightDirection: L, lightColor, reflectedLight }: N) {
    const V = positionViewDirection, T = normalize(this.m.hairTangentView), Nn = normalView, h = float(this.m.heightNode), occ = float(this.m.occlusionNode);
    const tl = dot(T, L), sl = sqrt(max(float(1).sub(tl.mul(tl)), 0)), nl = dot(Nn, L), wrap = clamp(nl.add(0.32).div(1.32), 0, 1).mul(smoothstep(-0.12, 0.38, nl)); // closes before the shadow map does
    const dif = wrap.mul(sl.mul(0.45).add(0.55)).mul(occ);
    // light leaking through the outer hairs when the sun is behind
    const back = clamp(dot(V, L).negate(), 0, 1).pow(3), rim = float(1).sub(clamp(dot(Nn, V), 0, 1)).pow(2), glow = back.mul(rim).mul(h).mul(1.5).mul(clamp(nl.add(0.75), 0, 1));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb).mul(dif.add(glow)).mul(1 / Math.PI));
    const Hv = normalize(L.add(V)), lobe = (shift: number, p: number) => { const th = dot(normalize(T.add(Nn.mul(shift))), Hv); return sqrt(max(float(1).sub(th.mul(th)), 0)).pow(p); };
    const vis = clamp(nl.mul(1.6).add(0.2), 0, 1).mul(occ);
    reflectedLight.directSpecular.addAssign(lightColor.mul(vis).mul(lobe(-0.10, 42).mul(0.022).add(diffuseColor.rgb.mul(lobe(0.12, 14).mul(0.075)))));
  }
  indirect(builder: N) {
    const { ambientOcclusion, irradiance, reflectedLight } = builder.context;
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion ?? float(1)).mul(float(this.m.occlusionNode)).mul(float(this.m.cavityNode)).mul(diffuseColor.rgb).mul(1 / Math.PI));
  }
}
export class FurMaterial extends THREE.MeshStandardNodeMaterial {
  hairTangentView: N = null;
  /** 0 root .. 1 tip */
  heightNode: N = null;
  /** Self-shadowing between hairs. */
  occlusionNode: N = null;
  /** Large-scale ambient occlusion of the pose. */
  cavityNode: N = null;
  override setupLightingModel(): N { return new FurLightingModel(this); }
  override setupEnvironment(): N { return new SkyIrradianceNode(); }
}
