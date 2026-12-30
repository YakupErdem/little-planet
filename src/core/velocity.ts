/** Motion vectors for geometry whose vertices are generated in world space by a shader. */
import { TSL, type N } from './tsl.ts';
import { U } from './uniforms.ts';
const { mrt, vec4 } = TSL;
export const worldVelocity = (pos: N, prev: N = pos): N => {
  const a = U.viewProj.mul(vec4(pos, 1)), b = U.prevViewProj.mul(vec4(prev, 1));
  return a.xy.div(a.w).sub(b.xy.div(b.w));
};
/** Attach to a material: `material.mrtNode = worldVelocityMRT(positionWorldNode)`. */
export const worldVelocityMRT = (pos: N): N => mrt({ velocity: worldVelocity(pos) });
