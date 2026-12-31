/**
 * Grass clippings thrown from the discharge chute and deck skirt. Fully GPU: a ring buffer of spawn
 * events lives in instanced attributes; the vertex shader integrates drag, gravity along the local
 * down, turbulence and wind analytically and lets pieces settle on the terrain, where they stay a while.
 */
import * as THREE from 'three/webgpu';
import { TSL } from '../core/tsl.ts';
import { PLANET_RADIUS as R } from '../core/constants.ts';
import { hash31, noise3c, rotateAround, surfaceA } from '../core/shaderLib.ts';
import { U } from '../core/uniforms.ts';
import { worldVelocity } from '../core/velocity.ts';
import { FoliageMaterial } from '../materials/FoliageMaterial.ts';
import type { CutMask } from '../world/CutMask.ts';
import { MOWER } from '../vehicle/spec.ts';
import type { MowerPhysics } from '../vehicle/MowerPhysics.ts';
import { Rng } from '../core/rng.ts';
const { Fn, attribute, vec3, vec4, float, normalize, cross, dot, exp, mix, smoothstep, clamp, max, step, varyingProperty, positionGeometry, select, cameraViewMatrix } = TSL;

const LIFE = 7, G = 9.81, DRAG = 4.4;

export class Clippings {
  readonly mesh: THREE.Mesh; private a: THREE.InstancedBufferAttribute; private v: THREE.InstancedBufferAttribute; private head = 0; private debt = 0; private n: number; private rng = new Rng(4);
  private p = new THREE.Vector3(); private d = new THREE.Vector3(); private lo = 0; private hi = -1; private geo: THREE.InstancedBufferGeometry; private used = 0;
  constructor(count: number, cut: CutMask) {
    this.n = count; const g = new THREE.InstancedBufferGeometry(); this.geo = g;
    // a clipped blade fragment: slightly folded, tapered strip of six triangles
    const P: number[] = [], I: number[] = []; for (let i = 0; i <= 3; i++) { const t = i / 3 - 0.5, w = 0.5 * (1 - Math.abs(t) * 0.7); P.push(-w, Math.abs(w) * 0.25 + t * t * 0.5, t, w, w * 0.25 + t * t * 0.5, t); if (i < 3) { const b = i * 2; I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(count * 4).fill(-1000), 4); this.v = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); for (const x of [this.a, this.v]) x.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('sA', this.a); g.setAttribute('sV', this.v); g.instanceCount = 0;
    const m = new FoliageMaterial(); m.name = 'clippings'; const vP = varyingProperty('vec3', 'cP'), vN = varyingProperty('vec3', 'cN'), vC = varyingProperty('vec4', 'cC'), vL = varyingProperty('vec3', 'cL');
    m.positionNode = Fn(() => {
      const s = attribute('sA', 'vec4'), sv = attribute('sV', 'vec4'), age = U.time.sub(s.w), r = hash31(s.xyz.mul(131).add(sv.w)).toVar(), r2 = hash31(sv.xyz.mul(37).add(s.w)).toVar();
      const k = float(DRAG).mul(r.x.mul(1.1).add(0.55)).toVar(), up0 = normalize(s.xyz), e = exp(k.mul(age).negate()), vt = up0.mul(float(-G).div(k)); // terminal velocity
      const p = s.xyz.add(sv.xyz.sub(vt).mul(e.oneMinus()).div(k)).add(vt.mul(age)).toVar();
      const turb = noise3c(p.mul(0.9).add(U.time.mul(0.23))).xyz.sub(0.5).mul(smoothstep(0, 0.5, age).mul(0.32)); p.addAssign(turb);
      const up = normalize(p).toVar(), sa = surfaceA(up).toVar(), gr = sa.x.add(R + 0.012).add(r.y.mul(0.03)).add(sa.y.mul(sa.z).mul(cut.sample(up).x.oneMinus()).mul(r.z.mul(0.05).add(0.05))), alt = p.length().sub(gr).toVar(), landed = smoothstep(0.03, 0, alt).toVar();
      p.assign(up.mul(max(p.length(), gr)));
      // tumble in the air, lie flat after landing
      const spin = age.min(1.4).mul(r.z.mul(26).add(8)), ax = normalize(r2.sub(0.5)), clump = step(0.93, r2.z), len = mix(0.013, 0.05, r2.x.mul(r2.x)).mul(clump.mul(0.5).add(1)), wid = mix(0.003, 0.0065, r2.y).mul(clump.mul(1.3).add(1));
      const t = normalize(cross(up, ax)), b = cross(up, t), l0 = positionGeometry.mul(vec3(wid, wid, len)), flat = t.mul(l0.x).add(up.mul(l0.y)).add(b.mul(l0.z)), tum = rotateAround(flat, ax, spin.mul(landed.oneMinus()));
      const alive = step(0, age).mul(smoothstep(LIFE, LIFE * 0.8, age.add(r.y.mul(1.6)))), w = p.add(tum.mul(alive)).toVar();
      vP.assign(w); vL.assign(w.sub(sv.xyz.sub(vt).mul(e).add(vt).mul(U.dt).mul(landed.oneMinus()))); vN.assign(rotateAround(up, ax, spin.mul(landed.oneMinus())));
      const fresh = mix(vec3(0.13, 0.19, 0.045), vec3(0.2, 0.235, 0.085), r.z), old = vec3(0.2, 0.19, 0.085); vC.assign(vec4(mix(fresh, old, clamp(age.div(LIFE).add(step(0.86, r.x).mul(0.8)), 0, 1)), 1)); return w;
    })();
    m.normalNode = Fn(() => { const nn = normalize(vN), v = normalize(U.camPos.sub(vP)); return cameraViewMatrix.transformDirection(select(dot(nn, v).lessThan(0), nn.negate(), nn)); })();
    m.colorNode = vC.xyz; m.translucencyNode = vC.xyz.mul(vec3(1.5, 1.8, 0.8)); m.roughnessNode = float(0.55); m.mrtNode = TSL.mrt({ velocity: worldVelocity(vP, vL) }); (m as unknown as { receivedShadowPositionNode: unknown }).receivedShadowPositionNode = vP;
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.matrixAutoUpdate = false; this.mesh.visible = false; this.mesh.name = 'clippings';
  }
  private emit(p: THREE.Vector3, v: THREE.Vector3, time: number) {
    const i = this.head; this.head = (this.head + 1) % this.n; this.used = Math.min(this.n, this.used + 1);
    this.a.setXYZW(i, p.x, p.y, p.z, time); this.v.setXYZW(i, v.x, v.y, v.z, this.rng.next()); if (this.hi < 0) this.lo = this.hi = i; else { this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i); }
  }
  /** `cutting` 0..1 = share of fresh grass under the deck. */
  update(m: MowerPhysics, cutting: number, dt: number, time: number) {
    const s = m.state, r = this.rng; if (s.bladeSpeed > 0.4 && dt > 0) {
      this.debt += dt * (cutting * (500 + 1500 * Math.min(1, Math.abs(s.speed) / 2)) + (Math.abs(s.speed) > 0.2 ? 30 : 0)) * (this.n / 12000);
      while (this.debt > 1) {
        this.debt--; const chute = r.next() < 0.8, c = MOWER.deck.chute;
        if (chute) { this.p.copy(m.pos).addScaledVector(m.right, c[0]).addScaledVector(m.up, c[1] + r.range(-0.035, 0.045)).addScaledVector(m.fwd, -c[2] + r.range(-0.1, 0.1)); this.d.copy(m.vel).addScaledVector(m.right, r.range(3.5, 9.5)).addScaledVector(m.up, r.range(0.9, 4.6)).addScaledVector(m.fwd, r.range(-1.8, 1.4)); }
        else { const a = r.range(0, 6.283); this.p.copy(m.pos).addScaledVector(m.right, Math.cos(a) * 0.5).addScaledVector(m.fwd, Math.sin(a) * 0.36).addScaledVector(m.up, 0.05); this.d.copy(m.vel).multiplyScalar(0.6).addScaledVector(m.right, Math.cos(a) * r.range(0.5, 1.6)).addScaledVector(m.fwd, Math.sin(a) * r.range(0.5, 1.4)).addScaledVector(m.up, r.range(0.1, 0.8)); }
        this.emit(this.p, this.d, time - r.next() * dt);
      }
    } else this.debt = 0;
    if (this.hi >= 0) { for (const x of [this.a, this.v]) { x.clearUpdateRanges(); x.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); x.needsUpdate = true; } this.hi = -1; }
    this.geo.instanceCount = this.used; this.mesh.visible = this.used > 0;
  }
}
