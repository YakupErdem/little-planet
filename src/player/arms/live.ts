/** What moves on an arm that is not a bone: muscles that harden, veins that stand out, cloth that arrives late. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../core/tsl.ts';
import { norm } from './vec.ts';
import { rest } from './hand.ts';
import { noise3 } from '../../core/shaderLib.ts';
import { U } from '../../core/uniforms.ts';
const { Fn, float, vec3, attribute, positionGeometry, positionLocal, normalLocal, smoothstep, step, mix, sin, uv, dot } = TSL;
export const ARM = { /** 0 slack .. 1 hard at work */ tense: TSL.uniform(0.2) as N, /** how far the cloth lags behind each arm (m) */ swing: [TSL.uniform(new THREE.Vector3()), TSL.uniform(new THREE.Vector3())] as N[], /** rain on the skin 0..1 */ wet: TSL.uniform(0) as N };
/** Skin moved along its normal after skinning. */
const moved = (o: () => N): N => Fn(() => { const d = o().toVar(); TSL.positionPrevious.addAssign(d); return positionLocal.add(d); })();
export const muscle = (): N => { const a = norm(rest.elbow), t = dot(positionGeometry.xy, TSL.vec2(a[0], a[1])); return smoothstep(0.045, 0.112, t).mul(smoothstep(0.176, 0.13, t)); };
export const liveSkin = (): N => moved(() => normalLocal.mul(muscle().mul(0.0021).mul(noise3(positionGeometry.mul(vec3(7, 13, 13))).r.mul(1.2).add(0.4)).add(attribute('aInf', 'vec4').w.mul(0.00042)).mul(ARM.tense)));
/** Loose cloth hangs late, bellies out on the side it is thrown to and trembles in the wind; the turned cuff holds on. */
export const liveSleeve = (): N => moved(() => {
  const side = step(5, uv().x), sw = mix(ARM.swing[0], ARM.swing[1], side), layer = attribute('aCloth', 'vec4').w, loose = noise3(positionGeometry.mul(vec3(6.1, 7.3, 6.7))).r.mul(1.1).add(0.35).mul(layer.mul(-0.75).add(1)), out = dot(normalLocal, sw);
  const wind = sin(U.time.mul(8.3).add(positionGeometry.x.mul(46)).add(positionGeometry.y.mul(31))).mul(sin(U.time.mul(3.1).add(positionGeometry.x.mul(17)))).mul(U.wind).mul(0.00055);
  return normalLocal.mul(TSL.max(out, float(-0.0022)).add(wind).mul(loose)).add(sw.mul(0.22).mul(loose));
});
/** Second-order follow of each elbow. */
export class Swing {
  private p = [0, 1].map(() => new THREE.Vector3()); private v = [0, 1].map(() => new THREE.Vector3()); private s = [0, 1].map(() => new THREE.Vector3()); private sv = [0, 1].map(() => new THREE.Vector3()); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private fresh = true;
  update(i: 0 | 1, at: THREE.Matrix4, dt: number) {
    if (dt <= 0) return; const h = Math.min(dt, 0.033), a = this.a.setFromMatrixPosition(at), p = this.p[i]!, v = this.v[i]!, s = this.s[i]!, sv = this.sv[i]!; if (this.fresh || a.distanceTo(p) > 0.4) { p.copy(a); if (i) this.fresh = false; s.set(0, 0, 0); sv.set(0, 0, 0); return; }
    a.sub(p).divideScalar(dt); p.addScaledVector(a, dt); const old = this.b.copy(v); v.lerp(a, 1 - Math.exp(-h * 18)); sv.addScaledVector(v, -0.045).addScaledVector(old, 0.045); sv.addScaledVector(s, -260 * h).multiplyScalar(Math.exp(-13 * h)); s.addScaledVector(sv, h).clampLength(0, 0.009); (ARM.swing[i]!.value as THREE.Vector3).copy(s);
  }
}
