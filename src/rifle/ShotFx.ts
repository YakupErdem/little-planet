/**
 * What a shot leaves in the air: flash, smoke, sparks, dust, splinters and glass dust, all in one instanced draw of the overlay
 * scene, plus the spent cases that tumble to the ground. Flight (drag, wind, gravity) is integrated in the vertex shader.
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { PLANET_RADIUS as R } from '../core/constants.ts';
import { terrainHeight } from '../core/baked.ts';
import { U, W } from '../core/uniforms.ts';
import { sightShade } from './materials.ts';
import { gustAt } from '../core/wind.ts';
import { ambientAt, hash31, noise3c, sunColorAt, surfaceA } from '../core/shaderLib.ts';
import { lathe, setAux } from '../geo/builders.ts';
import type { Stuff } from '../range/build.ts';
const { fract, Fn, attribute, vec2, vec3, vec4, float, floor, mix, smoothstep, clamp, max, min, abs, dot, cross, normalize, length, exp, sin, cos, select, step, varyingProperty, uniform, positionGeometry, screenUV, atan } = TSL;

const COUNT = 520;
/** jet: burning gas along its flight, `grow` is its width in percent of its length. ember: a small ragged glow, seen from any side. */
export const P = { smoke: 0, chip: 1, spark: 2, jet: 3, ember: 4 } as const;
type RGB = readonly [number, number, number];
interface Puff { size: number; grow?: number; life: number; drag: number; g?: number; c: RGB; wind?: number }
export class ShotFx {
  private A: THREE.InstancedBufferAttribute[] = []; private head = 0; private lo = 1e9; private hi = -1; private used = 1; private until = -9; private mesh!: THREE.Mesh; private wind = uniform(new THREE.Vector3()); private glow = uniform(1);
  private v = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private x = new THREE.Vector3(); private y = new THREE.Vector3(); private side = new THREE.Vector3();
  /** light of the muzzle, 0..1, and where */ flash = 0; /** brightness of the flash for the eye as it is adapted now */ power = 1; readonly at = new THREE.Vector3();
  readonly cases: THREE.Mesh[] = []; private fly: { v: THREE.Vector3; w: THREE.Vector3; t: number; rest: boolean; n: number }[] = []; private next = 0; private q = new THREE.Quaternion();
  onCase: (at: THREE.Vector3, strength: number) => void = () => {};

  constructor(hard: THREE.Material) {
    // brass, finish 2 of the rifle's metal
    const g = setAux(lathe([[0, 0.0005], [0.0052, 0], [0.0058, 0.0006], [0.0058, 0.0014], [0.0051, 0.0019], [0.0051, 0.0026], [0.0056, 0.0034], [0.0054, 0.03], [0.0042, 0.034], [0.0041, 0.0405], [0.0036, 0.0405], [0.0036, 0.034], [0.003, 0.02], [0, 0.02]], 18, 0.6).translate(0, -0.02, 0), (p) => [0.25, 0, p.y > 0.0195 && Math.hypot(p.x, p.z) < 0.0037 ? 0.2 : 1, 2]);
    for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(g, hard); m.castShadow = m.receiveShadow = true; m.visible = false; m.name = 'case'; this.cases.push(m); this.fly.push({ v: new THREE.Vector3(), w: new THREE.Vector3(), t: 99, rest: true, n: 0 }); }
  }

  attach(scene: THREE.Scene, dist: (uv: N) => N, meshes: Record<string, THREE.Mesh>) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
    for (const n of ['fA', 'fV', 'fK', 'fC']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); this.A.push(a); } for (let i = 0; i < COUNT; i++) this.A[0]!.setW(i, -999); g.instanceCount = 1;
    const m: N = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true, fog: false }); m.name = 'fx-shot'; const o = this.mesh = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.visible = false; o.name = 'shot'; o.renderOrder = 5; meshes.shot = o; scene.add(o);
    const vQ = varyingProperty('vec4', 'zQ'), vP = varyingProperty('vec4', 'zP'), vC = varyingProperty('vec4', 'zC'), vS = varyingProperty('vec4', 'zS'), vL = varyingProperty('vec3', 'zL');
    m.vertexNode = Fn(() => {
      const s = attribute('fA', 'vec4'), v = attribute('fV', 'vec4'), k = attribute('fK', 'vec4'), c = attribute('fC', 'vec4'), kind = floor(k.x), windK = k.x.sub(kind).mul(1.02), age = U.time.sub(s.w).toVar(), life = k.z, u = clamp(age.div(life), 0, 1).toVar(), up = normalize(s.xyz), grow = floor(v.w), seed = v.w.sub(grow), r = hash31(vec3(seed.mul(91.7), seed.mul(37.1), seed.mul(11.3))).toVar(), D = k.w;
      const e = exp(age.mul(D).negate()), vt = up.mul(c.w.mul(-9.81).div(D)).add(this.wind.mul(windK)), curl = noise3c(s.xyz.mul(1.7).add(vec3(seed.mul(3), age.mul(0.16), U.time.mul(0.03)))).xyz.sub(0.5).mul(age.mul(0.55).min(0.5)).mul(step(kind, 0.5)), p = s.xyz.add(v.xyz.sub(vt).mul(e.oneMinus()).div(D)).add(vt.mul(age)).add(curl).toVar(), vel = v.xyz.sub(vt).mul(e).add(vt).toVar();
      const smoke = step(kind, 0.5), solid = step(0.5, kind).mul(step(kind, 1.5)), spark = step(1.5, kind).mul(step(kind, 2.5)), low = surfaceA(normalize(p)).x.add(R).add(0.004), rest = solid.mul(step(length(p), low)); p.assign(select(rest.greaterThan(0.5), normalize(p).mul(low), p));
      const d = length(p.sub(U.camPos)).toVar(), look = normalize(p.sub(U.camPos)), sx = normalize(cross(look, U.camUp)), sy = cross(sx, look), an = r.x.mul(6.283).add(age.mul(r.y.sub(0.5)).mul(smoke.mul(1.2))), q = positionGeometry.xy, ca = cos(an), sa = sin(an), rot = vec2(q.x.mul(ca).sub(q.y.mul(sa)), q.x.mul(sa).add(q.y.mul(ca)));
      const size = k.y.mul(select(smoke.greaterThan(0.5), age.mul(grow).add(1).pow(0.6), 1)).toVar(), bill = sx.mul(rot.x).add(sy.mul(rot.y)).mul(max(size, d.mul(0.0011)));
      const dir = normalize(vel.add(up.mul(1e-4))), sd = normalize(cross(dir, look)), streak = dir.mul(q.y.mul(max(size, length(vel).mul(0.011)))).add(sd.mul(q.x.mul(max(size.mul(0.3), d.mul(0.0012)))));
      const spin = age.mul(r.z.mul(18).add(9)).mul(rest.oneMinus()).add(r.x.mul(6.28)), t1 = normalize(vec3(sin(spin.add(r.y.mul(6))), cos(spin), sin(spin.mul(0.7)))), t2 = normalize(cross(t1, r.add(0.1))), chip = t1.mul(q.x.mul(size)).add(t2.mul(q.y.mul(size).mul(r.y.mul(1.4).add(0.35))));
      const jet = step(2.5, kind).mul(step(kind, 3.5)), blow = dir.mul(q.y.add(1).mul(size)).add(sd.mul(q.x.mul(size).mul(grow.mul(0.01))));
      const w = p.add(select(solid.greaterThan(0.5), chip, select(spark.greaterThan(0.5), streak, select(jet.greaterThan(0.5), blow, bill)))), on = step(0, age).mul(step(age, life));
      const sunC = sunColorAt(p).mul(W.sunAtt), skyC = ambientAt(p, up).div(Math.PI).mul(0.9), lit = select(smoke.greaterThan(0.5), skyC, sunC.mul(abs(dot(normalize(cross(t1, t2)), U.sunDir)).mul(0.26).add(0.04)).add(skyC));
      // smoke keeps sun and sky apart: the sun is laid over the relief of each puff, and shines through when he looks against it
      const X = sx.mul(ca).add(sy.mul(sa)), Y = sy.mul(ca).sub(sx.mul(sa)), into = max(dot(look, U.sunDir), 0); vL.assign(vec3(dot(U.sunDir, X), dot(U.sunDir, Y), dot(U.sunDir, look).negate())); vS.assign(vec4(c.xyz.mul(sunC).mul(0.115), into.pow(6).mul(0.85)));
      vQ.assign(vec4(q, kind, u)); vP.assign(vec4(w, r.x)); vC.assign(vec4(select(kind.greaterThan(1.5), c.xyz.mul(this.glow), c.xyz.mul(lit)), smoothstep(0.12, 0.45, d))); return select(on.lessThan(0.5), vec4(0, 0, -2, 1), TSL.cameraProjectionMatrix.mul(TSL.cameraViewMatrix).mul(vec4(w, 1)));
    })();
    const kind = vQ.z, u = vQ.w, q = vQ.xy, r = length(q), sd = vP.w, sm = step(kind, 0.5), solid = step(0.5, kind).mul(step(kind, 1.5)), spark = step(1.5, kind).mul(step(kind, 2.5)), jet = step(2.5, kind).mul(step(kind, 3.5)), ember = step(3.5, kind);
    // ---- smoke: a soft body eaten away by turbulence that is itself bent by turbulence; thin at first sight, thicker where puffs overlap
    const n: N = noise3c(vec3(q.mul(0.1).add(sd.mul(7)), u.mul(0.1).add(sd))).toVar(), n2: N = noise3c(vec3(q.mul(0.19).add(n.xy.sub(0.5).mul(0.16)).add(sd.mul(3)), u.mul(0.16).add(sd.mul(5)))).toVar(), n3: N = noise3c(vec3(q.mul(0.4).add(n2.yz.sub(0.5).mul(0.12)), u.mul(0.22).add(sd.mul(2)))).toVar();
    const turb = n.r.mul(0.5).add(n2.r.mul(0.33)).add(n3.r.mul(0.17)), squash = fract(sd.mul(17.3)).mul(0.75).add(0.95), lump = vec2(q.x.mul(squash), q.y.mul(1.12)).add(vec2(n.g, n.b).sub(0.42).mul(1.25)).add(vec2(n2.g, n2.b).sub(0.42).mul(0.6)).add(vec2(fract(sd.mul(7.7)), fract(sd.mul(3.1))).sub(0.5).mul(0.3)).toVar(), edge = smoothstep(1, 0.72, r), fall = lump.dot(lump).oneMinus().max(0).mul(edge).toVar(), dens = smoothstep(0.02, 0.8, fall.mul(fall).mul(1.5).sub(turb.sub(0.26).mul(u.mul(0.9).add(1.35))).sub(u.mul(0.12)).add(0.12)).mul(smoothstep(0, 0.62, fall).pow(1.5));
    const soft = smoothstep(float(0.05).negate().sub(sm.mul(0.12)), 0, dist(screenUV).sub(length(vP.xyz.sub(U.camPos)))), aSmoke = dens.mul(smoothstep(0, 0.035, u)).mul(u.oneMinus().pow(1.7)).mul(vC.w).mul(0.33);
    const bump = normalize(vec3(lump.mul(0.55).add(vec2(n2.g, n3.b).sub(0.42).mul(1.9)), fall.sqrt().mul(0.6).add(0.55))), wrap = dot(bump, vL).mul(0.5).add(0.5), sunny = wrap.mul(wrap).mul(1.15).add(0.12).add(vS.w.mul(dens.mul(-0.45).add(1.15))), smoke = vC.xyz.mul(turb.mul(0.5).add(0.72)).add(vS.xyz.mul(sunny));
    // ---- burning gas: a torn tongue, white-hot where it leaves the bore, red where it dies
    const t = q.y.mul(0.5).add(0.5), f1: N = noise3c(vec3(q.x.mul(0.35).add(sd.mul(11)), t.mul(0.75).sub(u.mul(0.35)).add(sd.mul(5)), sd.mul(17))).toVar(), f2: N = noise3c(vec3(q.x.mul(0.45).add(f1.g.mul(0.5)), t.mul(1.05).sub(u.mul(0.5)), sd.mul(29))).toVar(), wide = t.mul(t.oneMinus()).mul(4).max(0).pow(0.6).mul(f1.r.mul(0.95).add(0.16)).add(0.04), bend = q.x.add(f1.b.sub(0.5).mul(t.mul(1.1))), tongue = smoothstep(1, 0.05, abs(bend).div(wide)).mul(smoothstep(1.02, 0.35, t.add(f2.r.sub(0.5).mul(0.85)))).mul(smoothstep(0, 0.1, t)), torn = smoothstep(0.2, 0.62, f2.r.add(t.oneMinus().mul(0.35))), hotJ = tongue.mul(torn).mul(u.oneMinus());
    const an = vec3(q.div(max(r, 0.001)).mul(0.33).add(sd.mul(9)), sd.mul(13).add(r.mul(0.2))), rag = noise3c(an).r.mul(0.85).add(0.2), hotE = smoothstep(rag, 0, r).pow(1.6).mul(n2.r.mul(0.9).add(0.45)).mul(u.oneMinus());
    const heat = jet.mul(hotJ).add(ember.mul(hotE)).toVar(), flame = vC.xyz.mul(mix(vec3(1, 0.2, 0.045), vec3(1, 0.86, 0.66), smoothstep(0.08, 0.75, heat))).mul(heat.mul(heat).mul(1.9).add(heat.mul(0.22))), streak = smoothstep(1, 0.1, abs(q.x)).mul(smoothstep(1, 0.2, abs(q.y))).mul(u.oneMinus()).mul(spark);
    const shade = sightShade(vP.xyz).toVar(), alpha = sm.mul(aSmoke).add(solid.mul(smoothstep(1, 0.88, max(abs(q.x), abs(q.y)))).mul(smoothstep(1, 0.86, u))).mul(soft).mul(shade).toVar(), glow = flame.add(vC.xyz.mul(streak)).mul(soft).mul(shade).toVar(), any = max(glow.r, glow.g);
    // light is added, matter covers: colour is stored multiplied, so added light simply has no cover of its own
    const EPS = 0.004, al = max(alpha, step(0.0005, any).mul(EPS)); m.colorNode = mix(vC.xyz, smoke, sm).mul(alpha).add(glow).div(max(al, 1e-4)); m.opacityNode = al; void min; void atan; void float;
  }
  private put(kind: number, p: THREE.Vector3, v: THREE.Vector3, o: Puff) {
    const i = this.head, t = U.time.value as number, A = this.A; if (!A.length) return; this.head = (i + 1) % COUNT; this.used = Math.min(COUNT, this.used + 1); const life = o.life * (0.75 + Math.random() * 0.5);
    A[0]!.setXYZW(i, p.x, p.y, p.z, t); A[1]!.setXYZW(i, v.x, v.y, v.z, Math.round(o.grow ?? 0) + Math.random() * 0.98); A[2]!.setXYZW(i, kind + Math.min(0.97, o.wind ?? 0), o.size * (0.7 + Math.random() * 0.6), life, o.drag); A[3]!.setXYZW(i, o.c[0], o.c[1], o.c[2], o.g ?? 1); this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i); this.until = Math.max(this.until, t + life);
  }
  /** `n` pieces leaving `p` within a cone round `dir`. */
  private spread(kind: number, n: number, p: THREE.Vector3, dir: THREE.Vector3, speed: number, cone: number, o: Puff, jit = 0.004) { for (let i = 0; i < n; i++) { this.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(cone * 2).add(dir).multiplyScalar(speed * (0.25 + Math.random())); this.a.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(jit * 2).add(p); this.put(kind, this.a, this.v, o); } }

  /** 0 broad daylight .. 1 night: how much of the fire is left for the eye. */
  get dark() { return Math.max(U.night.value as number, 0.28 * (W.overcast.value as number)); }
  muzzle(p: THREE.Vector3, dir: THREE.Vector3, carry: THREE.Vector3) {
    const R1 = Math.random, dk = this.dark, big = 0.82 + R1() * 0.4, warm: RGB = [1, 1, 1], up = this.x.copy(p).normalize().clone(), out = this.side.crossVectors(dir, up).normalize().clone(), top = new THREE.Vector3().crossVectors(out, dir); this.flash = 1; this.at.copy(p).addScaledVector(dir, 0.14).addScaledVector(out, (R1() - 0.5) * 0.06); this.push(p, 1);
    // fire: one torn tongue forward, a few short ones to random sides, a ragged heart. Two or three frames, never the same twice
    const tongue = (d: THREE.Vector3, len: number, wide: number, life: number, k: number, off = 0.004) => { this.b.copy(p).addScaledVector(d, off); this.y.copy(d).multiplyScalar(0.8).add(carry); this.put(P.jet, this.b, this.y, { size: len, grow: wide, life, drag: 1, g: 0, c: [warm[0] * k, warm[1] * k, warm[2] * k] }); }, aside = (a: number, fwd: number) => new THREE.Vector3().copy(out).multiplyScalar(Math.cos(a)).addScaledVector(top, Math.sin(a)).addScaledVector(dir, fwd).normalize();
    tongue(dir, (0.1 + 0.035 * dk) * big, 58, 0.042, 1.1); tongue(aside(R1() * 6.28, 5), (0.14 + 0.05 * dk) * big, 34, 0.036, 0.6); const n = 2 + Math.floor(R1() * 3), a0 = R1() * 6.28; for (let i = 0; i < n; i++) tongue(aside(a0 + (i / n) * 6.28 + (R1() - 0.5) * 1.3, 0.35 + R1() * 1.1), (0.034 + R1() * 0.045) * big, 64, 0.034, 0.5 + R1() * 0.4, 0.002);
    this.b.copy(p).addScaledVector(dir, 0.02); this.put(P.ember, this.b, this.v.copy(carry), { size: 0.055 * big, life: 0.036, drag: 1, g: 0, c: [0.9, 0.9, 0.9] }); if (R1() < 0.55 + 0.4 * dk) { this.b.copy(p).addScaledVector(dir, 0.13 + R1() * 0.09); this.put(P.ember, this.b, this.v.copy(dir).multiplyScalar(3).add(carry), { size: 0.12 * big, life: 0.05, drag: 6, g: 0, c: [0.3, 0.3, 0.3] }); }
    this.spread(P.spark, 3 + Math.floor(R1() * 6), this.b.copy(p).addScaledVector(dir, 0.03).clone(), dir, 7, 0.22, { size: 0.0022, life: 0.11, drag: 5, g: 0.4, c: [1, 0.5, 0.18] });
    // smoke: a quick jet that brakes, a ring thrown sideways, and the slow rest that hangs in the air and goes with the wind
    const q = this.b.copy(p).addScaledVector(dir, 0.03).clone(); this.spread(P.smoke, 14, q, dir, 3.4, 0.13, { size: 0.021, grow: 46, life: 0.95, drag: 6.5, g: -0.012, wind: 0.8, c: [0.6, 0.6, 0.61] }, 0.006); for (let i = 0; i < 9; i++) this.put(P.smoke, q, this.v.copy(aside((i / 9) * 6.28 + R1(), 0.7)).multiplyScalar(0.35 + R1() * 0.55), { size: 0.02 + R1() * 0.012, grow: 30, life: 1.2, drag: 5.5, g: -0.015, wind: 0.75, c: [0.56, 0.57, 0.59] }); this.spread(P.smoke, 9, q, dir, 0.9, 0.55, { size: 0.022, grow: 22, life: 2.9, drag: 3.6, g: -0.022, wind: 0.8, c: [0.53, 0.54, 0.57] }, 0.02);
    // the blast on what is near: drops shaken off the barrel, dust and chaff off dry ground
    if ((W.rain.value as number) > 0.05 || (W.wetMetal.value as number) > 0.3) this.spread(P.chip, 14, this.b.copy(p).addScaledVector(dir, -0.14).clone(), top, 1.1, 0.9, { size: 0.0016, life: 0.5, drag: 1.5, c: [0.9, 1, 1.05] }, 0.09); const h = p.length() - R - terrainHeight(up.x, up.y, up.z); if (h < 1.25) { const g = this.b.copy(up).multiplyScalar(p.length() - h + 0.03).addScaledVector(dir, 0.35).clone(), k = Math.min(1, 1.5 - h); this.spread(P.chip, Math.round(9 * k), g, up, 0.8, 1.1, { size: 0.0045, life: 1.7, drag: 3.4, g: 0.55, wind: 0.6, c: [0.6, 0.55, 0.26] }, 0.3); if ((W.wetSoil.value as number) < 0.3) this.spread(P.smoke, Math.round(5 * k), g, dir, 0.7, 0.7, { size: 0.05, grow: 9, life: 1.5, drag: 3, g: 0.01, wind: 0.8, c: [0.3, 0.26, 0.19] }, 0.25); }
  }
  /** Pressure that passes through the grass. */ private push(p: THREE.Vector3, k: number) { (U.blast.value as THREE.Vector4).set(p.x, p.y, p.z, k); this.blow = k; } private blow = 0;
  /** A thread of smoke from the warm muzzle or the open breech. */
  wisp(p: THREE.Vector3, up: THREE.Vector3, k: number) { this.spread(P.smoke, 1, p, up, 0.15, 0.3, { size: 0.0052, grow: 17, life: 1.9, drag: 2.2, g: -0.03, wind: 0.6, c: [0.4 * k, 0.41 * k, 0.43 * k] }, 0.002); }
  impact(p: THREE.Vector3, n: THREE.Vector3, dir: THREE.Vector3, s: Stuff) {
    const out = this.x.copy(dir).addScaledVector(n, -2 * dir.dot(n)).lerp(n, 0.55).normalize().clone(), up = this.y.copy(p).normalize().clone(), dust = (c: RGB, k = 1, n1 = 6) => { // a quick plume back along the shot, a few puffs thrown wide, and a haze that stays and goes with the wind
      this.spread(P.smoke, n1, p, out, 2.6 * k, 0.22, { size: 0.017 * k, grow: 24, life: 0.75 * k, drag: 7, g: 0.02, wind: 0.6, c }); this.spread(P.smoke, Math.ceil(n1 * 0.7), p, out, 0.9 * k, 0.8, { size: 0.021 * k, grow: 20, life: 1.2 * k, drag: 5, g: 0.02, wind: 0.8, c }, 0.02); this.spread(P.smoke, 3, p, out, 0.4 * k, 0.5, { size: 0.034 * k, grow: 15, life: 2.6 * k, drag: 3, g: 0.01, wind: 0.85, c: [c[0] * 0.85, c[1] * 0.85, c[2] * 0.85] }, 0.03); };
    if (s === 'steel') { this.spread(P.spark, 13, p, out, 5.5, 0.6, { size: 0.0045, life: 0.32, drag: 2.4, g: 1, c: [1, 0.56, 0.2] }); this.put(P.ember, p, this.v.set(0, 0, 0), { size: 0.045, life: 0.07, drag: 1, g: 0, c: [1, 0.8, 0.5] }); dust([0.5, 0.49, 0.47], 0.7, 4); }
    else if (s === 'wood') { this.spread(P.chip, 10, p, out, 2.8, 0.6, { size: 0.0055, life: 1.6, drag: 1.4, c: [0.62, 0.42, 0.22] }); dust([0.62, 0.52, 0.4]); }
    else if (s === 'paper') { this.spread(P.chip, 5, p, out, 1.1, 0.8, { size: 0.004, life: 2.2, drag: 5, g: 0.8, wind: 0.6, c: [0.85, 0.82, 0.72] }); dust([0.62, 0.6, 0.54], 0.45, 2); }
    else if (s === 'hay') { this.spread(P.chip, 15, p, out, 1.9, 0.8, { size: 0.007, life: 2.6, drag: 3.2, g: 0.8, wind: 0.5, c: [0.78, 0.6, 0.28] }); dust([0.7, 0.6, 0.4], 0.9); }
    else if (s === 'clay') { this.spread(P.smoke, 11, p, out, 1.5, 0.9, { size: 0.024, grow: 26, life: 1.3, drag: 4.4, g: 0.02, wind: 0.85, c: [0.72, 0.42, 0.28] }, 0.03); this.spread(P.chip, 16, p, dir, 2.6, 0.9, { size: 0.0035, life: 1.4, drag: 1.2, c: [0.75, 0.38, 0.2] }, 0.03); }
    else if (s === 'glass') { this.spread(P.chip, 26, p, dir, 2.2, 1, { size: 0.0032, life: 1.5, drag: 1, c: [1.9, 2.1, 2.0] }, 0.03); this.spread(P.ember, 7, p, dir, 1.6, 1.1, { size: 0.012, life: 0.3, drag: 1.5, g: 1, c: [0.16, 0.18, 0.18] }, 0.05); this.spread(P.smoke, 4, p, dir, 0.8, 0.9, { size: 0.02, grow: 20, life: 0.8, drag: 4, g: 0.05, wind: 0.7, c: [0.5, 0.53, 0.52] }, 0.02); }
    else if (s === 'water') { this.spread(P.chip, 18, p, up, 3, 0.3, { size: 0.0045, life: 0.9, drag: 0.8, c: [0.9, 1, 1.05] }); }
    else if (s === 'cloth') dust([0.62, 0.55, 0.42], 0.9, 7); else if (s === 'leaf') this.spread(P.chip, 9, p, out, 1.4, 0.9, { size: 0.012, life: 2.6, drag: 3.5, g: 0.7, wind: 0.6, c: [0.2, 0.36, 0.08] });
    else { const wet = W.wetSoil.value as number, st = s === 'stone'; this.spread(P.chip, st ? 10 : 15, p, this.x.copy(out).lerp(up, 0.4), 3, 0.55, { size: 0.0052, life: 1.4, drag: 0.9, c: st ? [0.45, 0.43, 0.4] : [0.2 - 0.08 * wet, 0.14 - 0.06 * wet, 0.085 - 0.03 * wet] }, 0.012); dust(st ? [0.55, 0.53, 0.5] : [0.42, 0.33, 0.23], 1.35 * (1 - 0.6 * wet), 8); if (st) this.spread(P.spark, 5, p, out, 4, 0.6, { size: 0.004, life: 0.2, drag: 3, g: 1, c: [1, 0.6, 0.3] }); }
  }
  eject(p: THREE.Vector3, v: THREE.Vector3, q: THREE.Quaternion) { const i = this.next; this.next = (i + 1) % this.cases.length; const m = this.cases[i]!, f = this.fly[i]!; m.visible = true; m.position.copy(p); m.quaternion.copy(q).multiply(this.q.setFromAxisAngle(this.a.set(1, 0, 0), -Math.PI / 2)); f.v.copy(v); f.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(30).addScaledVector(this.b.set(0, 1, 0).applyQuaternion(q), 22); f.t = 0; f.rest = false; f.n = 0; }

  update(dt: number, cam: THREE.Vector3, exposure: number) {
    const up = this.a.copy(cam).normalize(); (this.wind.value as THREE.Vector3).crossVectors(W.windAxis.value, up).multiplyScalar((U.wind.value as number) * (0.7 + gustAt(cam, 0) * 1.7)); this.power = 1 / Math.max(1e-3, exposure); this.glow.value = (1.5 + 6.5 * this.dark) * this.power; this.flash = Math.max(0, this.flash - dt / 0.062); if (this.blow > 0) { this.blow = Math.max(0, this.blow - dt / 0.5); (U.blast.value as THREE.Vector4).w = this.blow; } const t = U.time.value as number; if (this.mesh) this.mesh.visible = t < this.until;
    if (this.hi >= 0) { for (const x of this.A) { x.clearUpdateRanges(); x.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); x.needsUpdate = true; } (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.used; this.lo = 1e9; this.hi = -1; }
    if (dt <= 0) return; this.fly.forEach((f, i) => {
      if (f.rest) return; const m = this.cases[i]!, p = m.position; f.t += dt; const u = this.b.copy(p).normalize(); f.v.addScaledVector(u, -9.81 * dt); p.addScaledVector(f.v, dt); const w = f.w.length(); if (w > 0.01) m.quaternion.premultiply(this.q.setFromAxisAngle(this.x.copy(f.w).multiplyScalar(1 / w), w * dt));
      const g = R + terrainHeight(u.x, u.y, u.z) + 0.006; if (p.length() < g) { p.setLength(g); const vn = f.v.dot(u); if (vn < 0) { if (vn < -0.5 && f.n++ < 3) this.onCase(p, Math.min(1, -vn / 4)); f.v.addScaledVector(u, -vn * 1.35).multiplyScalar(0.55); f.w.multiplyScalar(0.5); if (f.v.length() < 0.25) { f.rest = true; const ax = this.x.set(0, 1, 0).applyQuaternion(m.quaternion), flat = this.y.copy(ax).addScaledVector(u, -ax.dot(u)); if (flat.lengthSq() > 1e-4) m.quaternion.premultiply(this.q.setFromUnitVectors(ax, flat.normalize())); } } }
    });
  }
}
