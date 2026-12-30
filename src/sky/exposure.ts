/** CPU estimate of scene illuminance from the atmosphere tables; the basis of exposure and night factor. */
import * as THREE from 'three/webgpu';
import { baked } from '../core/baked.ts';
import { SUN_DIR, effectiveSunElevation } from '../core/sphere.ts';
import { U } from '../core/uniforms.ts';
import { IRR_DIM, TRANS_DIM, sunToU } from './atmosphereModel.dims.ts';

const LUM = [0.2126, 0.7152, 0.0722] as const;
export const sunElevationAt = (p: THREE.Vector3) => Math.asin(THREE.MathUtils.clamp((p.x * SUN_DIR[0] + p.y * SUN_DIR[1] + p.z * SUN_DIR[2]) / p.length(), -1, 1));

/** Relative horizontal illuminance (luminance-weighted) at a point. */
export function illuminanceAt(p: THREE.Vector3): number {
  const e = sunElevationAt(p), u = Math.min(1, Math.max(0, sunToU(effectiveSunElevation(e))));
  const ti = Math.round(u * (TRANS_DIM - 1)) * 4, irr = baked.irr.image.data as unknown as Uint16Array;
  const io = ((Math.round(u * (IRR_DIM.sun - 1)) * IRR_DIM.n + IRR_DIM.n - 1) * IRR_DIM.az) * 4;
  let sun = 0, amb = 0;
  for (let c = 0; c < 3; c++) { sun += LUM[c]! * baked.transCpu[ti + c]!; amb += LUM[c]! * THREE.DataUtils.fromHalfFloat(irr[io + c]!); }
  return U.sunE.value * (sun * (0.12 + 0.88 * Math.max(0, Math.sin(e))) + amb) + U.moonE.value * 0.35 * THREE.MathUtils.smoothstep(-e, 0.1, 0.8);
}
/** Eye-like partial adaptation: night stays darker than day, but legible. */
export const exposureFor = (p: THREE.Vector3) => 3.1 / Math.pow(illuminanceAt(p) + 0.02, 0.76);
