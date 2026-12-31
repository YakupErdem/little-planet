/** CPU twin of `windAt().w` in shaderLib: the same baked noise, so what you hear and what bends agree. */
import * as THREE from 'three/webgpu';
import { baked } from './baked.ts';
import { W } from './uniforms.ts';
const N = 64, B = new THREE.Vector3(), P = new THREE.Vector3(), UP = new THREE.Vector3();
function red(x: number, y: number, z: number): number {
  const d = baked.noise3c.image.data as unknown as Uint16Array, s = (v: number) => { const f = (v - Math.floor(v)) * N - 0.5; return f < 0 ? f + N : f; };
  const fx = s(x), fy = s(y), fz = s(z), x0 = Math.floor(fx), y0 = Math.floor(fy), z0 = Math.floor(fz), tx = fx - x0, ty = fy - y0, tz = fz - z0; let r = 0;
  for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) r += (i ? tx : 1 - tx) * (j ? ty : 1 - ty) * (k ? tz : 1 - tz) * THREE.DataUtils.fromHalfFloat(d[(((z0 + k) % N) * N * N + ((y0 + j) % N) * N + ((x0 + i) % N)) * 4]!);
  return r;
}
export function gustAt(pos: THREE.Vector3, time: number): number {
  UP.copy(pos).normalize(); B.crossVectors(W.windDrift.value, UP);
  P.copy(pos).multiplyScalar(0.021).addScaledVector(B, -0.034); const n1 = red(P.x, P.y + time * 0.004, P.z);
  P.copy(pos).multiplyScalar(0.083).addScaledVector(B, -0.11); const n2 = red(P.x, P.y, P.z);
  return Math.min(1.3, Math.max(0, THREE.MathUtils.smoothstep(n1, 0.42, 0.72) * 0.75 + (n2 - 0.5) * 0.7 + 0.22));
}
