/**
 * Thin-leaf shading for grass, leaves and petals: Lambert front, coloured transmission through the
 * blade when lit from behind, forward scattering toward the viewer, and one GGX lobe.
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { SkyIrradianceNode } from './environment.ts';
const { normalView, positionViewDirection, diffuseColor, float, vec3, max, clamp, dot, cameraViewMatrix } = TSL;

class FoliageLightingModel extends (THREE as N).LightingModel {
  m: FoliageMaterial;
  constructor(m: FoliageMaterial) { super(); this.m = m; }
  direct({ lightDirection: L, lightColor: lc, reflectedLight }: N) {
    let lightColor = lc;
    if (this.m.canopyDepthNode) {
      const mu = max(dot(cameraViewMatrix.transformDirection(this.m.canopyUpNode), L), 0.13);
      lightColor = lc.mul(this.m.canopyDepthNode.negate().div(mu).exp()).toVar();
    }
    const N0 = normalView, V = positionViewDirection, nl = dot(N0, L), nv = clamp(dot(N0, V), 0.05, 1);
    const front = clamp(nl.mul(0.9).add(0.1), 0, 1), back = clamp(nl.negate().mul(0.85).add(0.15), 0, 1);
    const fwd = clamp(dot(V, L).negate(), 0, 1).pow(5);
    const T = vec3(this.m.translucencyNode ?? 0);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb.mul(front).add(T.mul(back.add(fwd.mul(0.9))))).mul(1 / Math.PI));
    const H = L.add(V).normalize(), nh = clamp(dot(N0, H), 0, 1), vh = clamp(dot(V, H), 0, 1), a = float(this.m.roughnessNode ?? 0.5).pow(2), a2 = a.mul(a);
    const D = a2.div(nh.mul(nh).mul(a2.sub(1)).add(1).pow(2).mul(Math.PI)), F = float(0.04).add(float(0.96).mul(float(1).sub(vh).pow(5)));
    const nlc = clamp(nl, 0, 1), k = a.mul(0.5), G = float(0.25).div(max(nlc.mul(float(1).sub(k)).add(k).mul(nv.mul(float(1).sub(k)).add(k)), 0.02));
    reflectedLight.directSpecular.addAssign(lightColor.mul(D.mul(F).mul(G).mul(nlc)).mul(float(this.m.specularStrengthNode ?? 1)));
  }
  indirect(builder: N) {
    const { ambientOcclusion, irradiance, reflectedLight } = builder.context;
    const ao = ambientOcclusion ?? float(1);
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(ao).mul(diffuseColor.rgb.add(vec3(this.m.translucencyNode ?? 0).mul(0.55))).mul(1 / Math.PI));
  }
}

export class FoliageMaterial extends THREE.MeshStandardNodeMaterial {
  /** Transmitted colour (vec3 node), usually a brighter, yellower version of the albedo. */
  translucencyNode: N = null;
  /**
   * Optional sward/crown self-shadowing: optical depth to the canopy top measured along the local up
   * (float node) and that up vector in world space. Direct light is attenuated along its slant path.
   */
  canopyDepthNode: N = null; canopyUpNode: N = null;
  /** Scales the specular lobe (float node). */
  specularStrengthNode: N = null;
  constructor() { super(); this.side = THREE.DoubleSide; }
  override setupLightingModel(): N { return new FoliageLightingModel(this); }
  override setupEnvironment(): N { return new SkyIrradianceNode(); }
}
