/** Image-based lighting without an image: every PBR material reads the sky for its own spot on the planet. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { U } from '../core/uniforms.ts';
import { ambientAt, skyRadiance } from '../core/shaderLib.ts';
const { positionWorld, normalWorld, normalize, mix, smoothstep, float, dot, nodeObject } = TSL;

class SkyEnvironmentNode extends THREE.Node {
  static get type() { return 'SkyEnvironmentNode'; }
  constructor() { super('vec3'); }
  override setup(builder: N): N {
    const dir = builder.context.getUV(this, builder), rough = builder.context.getTextureLevel(this, builder);
    const up = normalize(positionWorld);
    const diffuse = ambientAt(positionWorld, dir).div(Math.PI);
    const sharp = mix(ambientAt(positionWorld, up.negate()).div(Math.PI), skyRadiance(dir, up, float(0.2)), smoothstep(-0.3, -0.05, dot(dir, up)));
    return mix(sharp, diffuse, smoothstep(0.05, 0.75, rough));
  }
}
export const createSkyEnvironment = (): N => nodeObject(new SkyEnvironmentNode() as N);

/** Diffuse-only variant used by foliage. */
export class SkyIrradianceNode extends (THREE as N).LightingNode {
  static get type() { return 'SkyIrradianceNode'; }
  setup(builder: N) { builder.context.irradiance.addAssign(ambientAt(positionWorld, normalWorld)); }
}
void U;
