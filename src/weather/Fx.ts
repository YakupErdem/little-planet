/**
 * Everything small and fast that falls, flies or flashes. Drawn at output resolution after the temporal upscaler,
 * which would smear it, and tested by hand against the depth of the finished scene. All motion is evaluated in the
 * vertex shaders; the CPU only adds up the wind and writes the few spray droplets that a boot or a tyre throws.
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { PLANET_RADIUS as R } from '../core/constants.ts';
import { U, W } from '../core/uniforms.ts';
import { ambientAt, hash31, noise3c, pondDepth, rotateAround, sunColorAt, surfaceA } from '../core/shaderLib.ts';
import { gustAt } from '../core/wind.ts';
import { Rng } from '../core/rng.ts';
import { openSky } from './wetness.ts';
import type { Strike } from './WeatherManager.ts';
import type { ShotFx } from '../rifle/ShotFx.ts';
const { Fn, attribute, vec2, vec3, vec4, float, fract, floor, mix, smoothstep, clamp, max, min, abs, dot, cross, normalize, length, exp, sin, cos, select, step, varyingProperty, uniform, positionGeometry, texture, ivec2, int, screenUV, fwidth } = TSL;

const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]); return g; };
const inst = (g: THREE.InstancedBufferGeometry, name: string, n: number, size: number, fill: (i: number) => number[]) => { const a = new Float32Array(n * size); for (let i = 0; i < n; i++) a.set(fill(i), i * size); const b = new THREE.InstancedBufferAttribute(a, size); g.setAttribute(name, b); return b; };
const clipOf = (p: N): N => TSL.cameraProjectionMatrix.mul(TSL.cameraViewMatrix).mul(vec4(p, 1));
const SHUTTER = 1 / 48, NEAR = 4.4, FAR = 12.5;

/** World size of a pixel at one metre. */
const PX = TSL.uniform(0.0012);
/** Light that small water and leaves pick up, including the beam of the headlamps. */
const lightAt = (p: N, forward: N): N => {
  const up = normalize(p), rd = normalize(p.sub(U.camPos)), g = max(dot(rd, U.sunDir), 0), q = p.sub(U.mowerPos.add(U.mowerFwd.mul(0.9)).add(up.mul(0.62))), d = length(q), beam = smoothstep(0.82, 0.96, dot(q.div(max(d, 0.05)), normalize(U.mowerFwd.sub(up.mul(0.2))))).mul(U.headlight).div(d.mul(d).add(0.5));
  return ambientAt(p, up).div(Math.PI).add(sunColorAt(p).mul(W.sunAtt).mul(g.pow(6).mul(forward).add(0.05))).add(vec3(1, 0.8, 0.55).mul(beam.mul(1.5)));
};

export interface FxCounts { rain: number; splash: number; spray: number; leaves: number }
export class Fx {
  readonly scene = new THREE.Scene(); private meshes: Record<string, THREE.Mesh> = {};
  private offNear = uniform(new THREE.Vector3()); private offFar = uniform(new THREE.Vector3()); private vel = uniform(new THREE.Vector3(0, -8, 0)); private camVel = uniform(new THREE.Vector3()); private leafOff = uniform(new THREE.Vector3());
  private mower = uniform(new THREE.Matrix4()); private boltK = uniform(0); private boltT = uniform(0); private boltAt = uniform(new THREE.Vector3());
  private sA!: THREE.InstancedBufferAttribute; private sV!: THREE.InstancedBufferAttribute; private sprayN: number; private head = 0; private lo = 1e9; private hi = -1; private used = 0; private lastSpray = -99;
  private n: FxCounts; private rng = new Rng(5); private last = new THREE.Vector3(); private v = new THREE.Vector3(); private a = new THREE.Vector3(); private leaf = 0;
  private drips: THREE.InstancedBufferAttribute; private hull = new THREE.DataTexture(new Float32Array(256 * 4), 256, 1, THREE.RGBAFormat, THREE.FloatType); private boltPos!: THREE.BufferAttribute; private boltNext!: THREE.BufferAttribute; private boltInfo!: THREE.BufferAttribute; private boltAge = 99; private boltPower = 0;

  /** smoke and sparks of the rifle, drawn in this layer too */ shot: ShotFx | null = null;
  constructor(n: FxCounts) { this.n = n; this.sprayN = n.spray; this.scene.name = 'fx'; this.drips = null as never; this.hull.needsUpdate = true; }

  /** Called by the frame graph once the depth of the scene exists. `dist(uv)`: metres from the eye to the scene. */
  attach(dist: (uv: N) => N) {
    this.shot?.attach(this.scene, dist, this.meshes);
    /** 1 in front of the scene, easing to 0 over `soft` metres behind it. */
    const clear = (p: N, soft = 0.03): N => { const d = length(p.sub(U.camPos)); return smoothstep(float(soft).negate(), 0, dist(screenUV).sub(d)); };
    const mk = (name: string, g: THREE.BufferGeometry, o: THREE.MeshBasicMaterialParameters = {}) => { const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true, fog: false, ...o }); m.name = `fx-${name}`; const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.name = name; mesh.visible = false; this.meshes[name] = mesh; this.scene.add(mesh); return m as N; };
    const rng = new Rng(31), n = this.n;

    // ---- rain, and drops falling from crowns and eaves (iS.w > 0) -------------------------------
    {
      const DR = Math.round(n.rain * 0.06), T = n.rain + DR, g = quad(); inst(g, 'iR', T, 4, (i) => [rng.next(), rng.next(), rng.next(), (i + rng.next()) / n.rain]); this.drips = inst(g, 'iS', T, 4, () => [0, 0, 0, 0]); g.instanceCount = T;
      const m = mk('rain', g), vA = varyingProperty('vec4', 'rA'), vP = varyingProperty('vec3', 'rP'), vL = varyingProperty('vec3', 'rL');
      m.vertexNode = Fn(() => {
        const r = attribute('iR', 'vec4'), s = attribute('iS', 'vec4'), drip = s.w.greaterThan(0), far = step(0.45, r.x), size = fract(r.y.mul(13.7).add(r.z)), k = floor(size.mul(3.99)).mul(0.25).add(0.75), B = mix(NEAR, FAR, far);
        const h = vec3(fract(r.x.mul(7.31).add(r.w.mul(3.1))), r.y, r.z), off = mix(this.offNear, this.offFar, far).mul(k), rel = fract(h.mul(B).add(off).sub(U.camPos).div(B)).sub(0.5).mul(B).toVar();
        // the box is flat, the planet is not: bend it so that every drop falls along its own plumb line
        const hy = dot(rel, U.camUp), flat = rel.sub(U.camUp.mul(hy)), p = normalize(U.camPos.add(flat)).mul(length(U.camPos).add(hy)).toVar(), up = normalize(p).toVar();
        const v = this.vel.mul(k).add(U.camUp.sub(up).mul(8)).toVar();
        const cyc = U.time.mul(h.x.mul(0.35).add(0.35)).add(h.y.mul(9)), n1 = floor(cyc), t = fract(cyc).div(h.x.mul(0.35).add(0.35)), jit = hash31(vec3(n1.mul(0.37), r.z.mul(91), r.y.mul(37))).sub(0.5), su = normalize(s.xyz);
        const dp = s.xyz.add(cross(su, jit).mul(s.w)).sub(su.mul(t.mul(t).mul(4.9))), dv = su.mul(t.mul(-9.81)), wetK = step(jit.x.add(0.5), W.drip.mul(0.9));
        p.assign(select(drip, dp, p)); v.assign(select(drip, dv, v));
        const d = length(p.sub(U.camPos)).toVar(), str = v.sub(this.camVel).mul(select(drip, 0.012, SHUTTER)).toVar(), dir = normalize(str), side = normalize(cross(dir, p.sub(U.camPos)));
        const w0 = mix(0.0009, 0.0021, size).mul(select(drip, 1.5, 1)), px = d.mul(PX).mul(2.3), w = max(w0, px), len = max(length(str), w.mul(1.5));
        const edge = smoothstep(B.mul(0.5), B.mul(0.36), length(rel)).mul(smoothstep(0.3, 0.75, d)), on = step(r.w, W.rain.pow(0.8)).mul(edge).mul(openSky(p)), a = select(drip, wetK.mul(smoothstep(9, 7, d)), on).mul(min(w0.div(w), 1).pow(0.72));
        const q = p.sub(dir.mul(len.mul(positionGeometry.y))).add(side.mul(positionGeometry.x.mul(w)));
        vA.assign(vec4(a, positionGeometry.x.mul(2), positionGeometry.y, d)); vP.assign(q); vL.assign(lightAt(p, float(0.5)).mul(vec3(0.96, 1, 1.05))); return select(a.lessThan(0.003), vec4(0, 0, -2, 1), clipOf(q));
      })();
      const prof = smoothstep(1, 0.3, abs(vA.y)).mul(smoothstep(0, 0.18, vA.z)).mul(smoothstep(1, 0.55, vA.z));
      m.colorNode = vL.mul(1.4); m.opacityNode = vA.x.mul(prof).mul(clear(vP)).mul(mix(0.24, 0.62, smoothstep(0.8, 3.5, vA.w)));
    }
    this.setDrips(this.places);
    // ---- splashes: a crown of droplets on ground, grass, water and machine ------------------------
    {
      const g = quad(); inst(g, 'iR', n.splash, 4, (i) => [rng.next(), rng.next(), i / n.splash, rng.next()]); g.instanceCount = n.splash;
      const m = mk('splash', g), vA = varyingProperty('vec4', 'sA'), vP = varyingProperty('vec3', 'sP'), vL = varyingProperty('vec3', 'sL'), vS = varyingProperty('float', 'sS');
      m.vertexNode = Fn(() => {
        const r = attribute('iR', 'vec4'), rate = r.x.mul(1.4).add(2.6), cyc = U.time.mul(rate).add(r.y.mul(17)), n1 = floor(cyc), t = fract(cyc).toVar(), h = hash31(vec3(n1.mul(0.173).add(r.x.mul(31)), r.y.mul(57), r.w.mul(83).add(n1.mul(0.031)))).toVar();
        const B = 8.5, rel = fract(h.sub(U.camPos.div(B))).sub(0.5).mul(B), dir = normalize(U.camPos.add(rel)).toVar(), A = surfaceA(dir).toVar(), pd = pondDepth(dir).toVar(), leafy = step(0.4, fract(h.x.mul(9.7))).mul(A.z.min(1));
        const gp = dir.mul(A.x.add(R).add(max(pd, 0)).add(select(pd.greaterThan(0.004), 0, leafy.mul(A.y).mul(0.11)))).toVar();
        const onCar = r.z.lessThan(0.16), hp = texture(this.hull).load(ivec2(int(h.y.mul(255.9)), 0)).toVar(), cp = this.mower.mul(vec4(hp.xyz, 1)).xyz; gp.assign(select(onCar, cp, gp)); const up = normalize(gp).toVar();
        const d = length(gp.sub(U.camPos)), grass = leafy.mul(step(pd, 0.004)), size = mix(0.05, 0.078, r.w).mul(select(onCar, 0.5, 1)).mul(mix(1, 0.6, grass)).mul(select(pd.greaterThan(0.004), 1.35, 1)), side = normalize(cross(up, U.camPos.sub(gp)));
        const p = gp.add(side.mul(positionGeometry.x.mul(size))).add(up.mul(positionGeometry.y.mul(size).mul(0.62).sub(0.002)));
        const on = step(r.w, W.rain.mul(1.15)).mul(smoothstep(4.2, 3, length(rel)).max(select(onCar, 1, 0))).mul(openSky(gp)).mul(select(onCar, hp.w, 1)).mul(smoothstep(0.25, 0.6, d));
        vA.assign(vec4(positionGeometry.x.mul(2), positionGeometry.y, t, on)); vS.assign(h.z.mul(20)); vP.assign(p.add(up.mul(0.012))); vL.assign(lightAt(gp.add(up.mul(0.05)), float(0.35))); return select(on.lessThan(0.01), vec4(0, 0, -2, 1), clipOf(p));
      })();
      m.colorNode = vL.mul(1.7);
      m.opacityNode = Fn(() => {
        const x = vA.x, y = vA.y, t = vA.z.mul(1.25).toVar(), a = float(0).toVar(), aa = fwidth(x).mul(0.8).add(0.02).toVar();
        for (let i = 0; i < 7; i++) { const s = fract(sin(vS.add(i * 2.31)).mul(43.7)).toVar(), vx = float((i - 3) / 3.4).add(s.sub(0.5).mul(0.35)), vy = s.mul(1.5).add(2.1), px = vx.mul(t.mul(1.15).add(0.12)), py = vy.mul(t).sub(t.mul(t).mul(3.1)).mul(0.9), r = s.mul(s).mul(0.034).add(0.018); a.addAssign(smoothstep(r.add(aa), r.mul(0.4), length(vec2(x.sub(px), y.sub(py).mul(1.5)))).mul(step(0, py)).mul(0.8)); }
        const ring = length(vec2(x, y.mul(4.2))).sub(t.mul(0.75).add(0.1)); a.addAssign(smoothstep(0.1, 0, abs(ring)).mul(smoothstep(0.7, 0, t)).mul(0.38));
        return a.min(1).mul(smoothstep(1, 0.6, vA.z)).mul(vA.w).mul(clear(vP, 0.02)).mul(0.36);
      })();
    }
    // ---- water and mud thrown by tyres and boots ---------------------------------------------------
    {
      const g = quad(); this.sA = inst(g, 'sA', this.sprayN, 4, () => [0, 0, 0, -999]); this.sV = inst(g, 'sV', this.sprayN, 4, () => [0, 0, 0, 0]); for (const a of [this.sA, this.sV]) a.setUsage(THREE.DynamicDrawUsage); g.instanceCount = 1;
      const m = mk('spray', g), vA = varyingProperty('vec4', 'pA'), vP = varyingProperty('vec3', 'pP'), vC = varyingProperty('vec3', 'pC');
      m.vertexNode = Fn(() => {
        const s = attribute('sA', 'vec4'), v = attribute('sV', 'vec4'), age = U.time.sub(s.w).toVar(), up = normalize(s.xyz), r = hash31(s.xyz.mul(97).add(v.xyz)).toVar(), mud = step(1, v.w), k = 1.1;
        const e = exp(age.mul(-k)), vt = up.mul(-9.81 / k), p = s.xyz.add(v.xyz.sub(vt).mul(e.oneMinus()).div(k)).add(vt.mul(age)).toVar(), vel = v.xyz.sub(vt).mul(e).add(vt).toVar(), ground = surfaceA(normalize(p)).x.add(R).add(max(pondDepth(normalize(p)), 0));
        const d = length(p.sub(U.camPos)), dir = normalize(vel), side = normalize(cross(dir, p.sub(U.camPos))), w = max(fract(v.w).mul(0.019).add(0.003).mul(r.x.mul(0.8).add(0.5)), d.mul(PX).mul(1.6)), len = w.add(length(vel).mul(0.016)), on = step(0, age).mul(step(age, 1.6)).mul(step(ground, length(p)));
        const q = p.add(dir.mul(len.mul(positionGeometry.y.sub(0.5)))).add(side.mul(positionGeometry.x.mul(w)));
        vA.assign(vec4(positionGeometry.x.mul(2), positionGeometry.y.mul(2).sub(1), on, mud)); vP.assign(q); const li = lightAt(p, float(0.5)); vC.assign(mix(li.mul(1.5), li.mul(vec3(0.24, 0.165, 0.1)), mud)); return select(on.lessThan(0.5), vec4(0, 0, -2, 1), clipOf(q));
      })();
      m.colorNode = vC; m.opacityNode = smoothstep(1, 0.5, length(vA.xy)).mul(vA.z).mul(mix(0.5, 0.95, vA.w)).mul(clear(vP));
    }
    // ---- leaves torn off by the storm --------------------------------------------------------------
    {
      const g = quad(); inst(g, 'iR', n.leaves, 4, (i) => [rng.next(), rng.next(), rng.next(), i / n.leaves]); g.instanceCount = n.leaves;
      const m = mk('leaves', g), vA = varyingProperty('vec4', 'lA'), vP = varyingProperty('vec3', 'lP'), vN = varyingProperty('vec3', 'lN');
      const cnt = uniform(0); this.leafK = cnt;
      m.vertexNode = Fn(() => {
        const r = attribute('iR', 'vec4'), B = 13, k = floor(r.x.mul(3.99)).mul(0.25).add(0.5), rel = fract(r.xyz.mul(B).add(this.leafOff.mul(k)).sub(U.camPos).div(B)).sub(0.5).mul(B), hy = dot(rel, U.camUp), flat = rel.sub(U.camUp.mul(hy)), dir = normalize(U.camPos.add(flat));
        const t = U.time.mul(r.y.mul(0.7).add(0.7)).add(r.z.mul(40)), alt = sin(t.mul(0.61)).mul(0.5).add(0.5).mul(r.y.mul(2.4).add(0.35)).add(sin(t.mul(2.7)).mul(0.12)), gr = surfaceA(dir).x.add(R).add(0.1), sway = noise3c(dir.mul(1.7).add(t.mul(0.03))).xyz.sub(0.5).mul(0.9), p = dir.mul(gr.add(alt)).add(sway).toVar();
        const ax = normalize(hash31(r.xyz.mul(77)).sub(0.5).add(0.01)), sz = r.z.mul(0.026).add(0.03), l0 = vec3(positionGeometry.x.mul(0.62), positionGeometry.y.sub(0.5), abs(positionGeometry.x).mul(0.25)).mul(sz), q = p.add(rotateAround(l0, ax, t.mul(6.1))), d = length(p.sub(U.camPos));
        const on = step(r.w, cnt).mul(smoothstep(B * 0.5, B * 0.38, length(rel))).mul(smoothstep(0.4, 0.8, d)); vA.assign(vec4(positionGeometry.x.mul(2), positionGeometry.y, on, r.x)); vP.assign(q); vN.assign(rotateAround(vec3(0, 0, 1), ax, t.mul(6.1))); return select(on.lessThan(0.01), vec4(0, 0, -2, 1), clipOf(q));
      })();
      const al = mix(mix(vec3(0.075, 0.11, 0.028), vec3(0.2, 0.15, 0.04), fract(vA.w.mul(7.7))), vec3(0.16, 0.075, 0.025), step(0.8, vA.w)), nl = dot(normalize(vN), U.sunDir), rib = smoothstep(0.1, 0.02, abs(vA.x)).mul(0.25).add(0.9);
      m.colorNode = al.mul(rib).mul(ambientAt(vP, normalize(vP)).add(sunColorAt(vP).mul(W.sunAtt).mul(abs(nl).mul(0.8).add(0.1)))).div(Math.PI);
      const edge = sin(vA.y.pow(0.8).mul(Math.PI)).mul(0.92); m.opacityNode = smoothstep(0, 0.12, edge.sub(abs(vA.x))).mul(vA.z).mul(clear(vP));
    }
    // ---- lightning channel ---------------------------------------------------------------------------
    {
      const SEG = 420, g = new THREE.BufferGeometry(), P = new Float32Array(SEG * 12), Q = new Float32Array(SEG * 12), I = new Float32Array(SEG * 16), ix: number[] = [], base: number[] = [];
      for (let i = 0; i < SEG; i++) { const a = i * 4; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); base.push(-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(base, 3)); g.setIndex(ix); this.boltPos = new THREE.BufferAttribute(P, 3); this.boltNext = new THREE.BufferAttribute(Q, 3); this.boltInfo = new THREE.BufferAttribute(I, 4); g.setAttribute('bp', this.boltPos); g.setAttribute('bq', this.boltNext); g.setAttribute('bi', this.boltInfo);
      const m = mk('bolt', g, { premultipliedAlpha: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }), vA = varyingProperty('vec4', 'bA'), vP = varyingProperty('vec3', 'bP');
      m.vertexNode = Fn(() => {
        const a = attribute('bp', 'vec3'), b = attribute('bq', 'vec3'), i = attribute('bi', 'vec4'), p0 = this.boltAt.add(mix(a, b, positionGeometry.y)), dir = normalize(b.sub(a)), side = normalize(cross(dir, p0.sub(U.camPos))), q = p0.add(side.mul(positionGeometry.x.mul(i.x.mul(9))));
        vA.assign(vec4(positionGeometry.x, i.y, i.z, i.w)); vP.assign(q); return clipOf(q);
      })();
      const x = abs(vA.x), core = smoothstep(0.14, 0.05, x).mul(9), glow = exp(x.mul(-5.5)).mul(0.55).mul(smoothstep(1, 0.6, x)), drawn = smoothstep(0, 0.004, this.boltT.sub(vA.z.mul(0.02)));
      m.colorNode = vec3(0.74, 0.82, 1).mul(core.add(glow)).mul(vA.y).mul(this.boltK).mul(drawn).mul(clear(vP, 1)).mul(vA.w); m.opacityNode = float(1);
    }
  }
  private leafK: N = null; private places: readonly { p: THREE.Vector3; r: number }[] = [];

  /** Fixed places that drip once it has rained: world positions with a radius of scatter. */
  setDrips(pts: readonly { p: THREE.Vector3; r: number }[]) { this.places = pts; if (!pts.length || !this.drips) return; const T = this.drips.count; for (let i = this.n.rain; i < T; i++) { const q = pts[(i * 7919) % pts.length]!; this.drips.setXYZW(i, q.p.x, q.p.y, q.p.z, q.r); } this.drips.needsUpdate = true; }
  /** Points on the upper faces of the machine, in its own space, where drops burst. */
  setHull(pts: readonly THREE.Vector3[]) { const d = this.hull.image.data as unknown as Float32Array; for (let i = 0; i < 256; i++) { const p = pts[(i * 193) % Math.max(1, pts.length)]; if (p) d.set([p.x, p.y, p.z, 1], i * 4); } this.hull.needsUpdate = true; }

  /** `size` 0..1, mud or water. */
  emit(p: THREE.Vector3, v: THREE.Vector3, size: number, mud: boolean) {
    const i = this.head; this.head = (this.head + 1) % this.sprayN; this.used = Math.min(this.sprayN, this.used + 1); const t = U.time.value as number; this.lastSpray = t;
    this.sA.setXYZW(i, p.x, p.y, p.z, t); this.sV.setXYZW(i, v.x, v.y, v.z, Math.min(0.95, size) + (mud ? 1 : 0)); this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i);
  }
  /** A burst: `n` drops leaving `p` around direction `dir`. */
  burst(p: THREE.Vector3, up: THREE.Vector3, dir: THREE.Vector3, n: number, speed: number, spread: number, mud: number) {
    const r = this.rng; for (let i = 0; i < n; i++) { const s = speed * r.range(0.35, 1.1); this.v.set(r.gauss(), r.gauss(), r.gauss()).multiplyScalar(spread * 0.5).addScaledVector(dir, 1).addScaledVector(up, r.range(0.2, 1)).multiplyScalar(s); this.a.set(r.gauss(), r.gauss(), r.gauss()).multiplyScalar(0.022).add(p); this.emit(this.a, this.v, r.next() ** 2, r.next() < mud); }
  }

  strike(s: Strike, camPos: THREE.Vector3) {
    if (!s.bolt) return; this.boltAge = 0; this.boltPower = s.power; const r = this.rng, up = this.a.copy(camPos).normalize().clone(), D = 95, far = Math.min(1, s.dist / 2600), h = 46 * (1 - 0.55 * far), foot = s.dir.clone().addScaledVector(up, -s.dir.dot(up)).normalize().multiplyScalar(D).addScaledVector(up, -30), top = foot.clone().addScaledVector(up, h + 30).add(new THREE.Vector3(r.gauss(), r.gauss(), r.gauss()).multiplyScalar(5));
    let k = 0; const P = this.boltPos, Q = this.boltNext, I = this.boltInfo, max = P.count / 4, tr = 1 - 0.6 * far;
    const path = (a: THREE.Vector3, b: THREE.Vector3, w: number, br: number, t0: number, depth: number) => {
      let pts = [a, b]; for (let g = depth ? 4 : 6; g > 0; g--) { const nx: THREE.Vector3[] = []; for (let i = 0; i + 1 < pts.length; i++) { const p = pts[i]!, q = pts[i + 1]!, l = p.distanceTo(q); nx.push(p, p.clone().add(q).multiplyScalar(0.5).add(new THREE.Vector3(r.gauss(), r.gauss(), r.gauss()).multiplyScalar(l * 0.105))); } nx.push(pts[pts.length - 1]!); pts = nx; }
      for (let i = 0; i + 1 < pts.length && k < max; i++) {
        const u = i / pts.length, p = pts[i]!, q = pts[i + 1]!, ww = w * (depth ? 1 - u * 0.75 : 1), bb = br * (depth ? 1 - u * 0.8 : 1), t = t0 + u * (1 - t0) * (depth ? 0.6 : 1), fade = Math.min(1, (depth ? 1 : u * 7 + 0.05));
        for (let c = 0; c < 4; c++) { P.setXYZ(k * 4 + c, p.x, p.y, p.z); Q.setXYZ(k * 4 + c, q.x, q.y, q.z); I.setXYZW(k * 4 + c, ww, bb, t, fade); } k++;
        if (depth < 2 && r.next() < (depth ? 0.09 : 0.2) && u > 0.06 && u < 0.85) path(p.clone(), p.clone().add(q.clone().sub(p).normalize().multiplyScalar(h * r.range(0.14, 0.4) * (depth ? 0.5 : 1))).add(new THREE.Vector3(r.gauss(), r.gauss(), r.gauss()).multiplyScalar(h * 0.13)), ww * 0.55, bb * 0.4, t, depth + 1);
      }
    };
    path(top, foot, 0.16 * tr, 1, 0, 0); (this.meshes.bolt!.geometry as THREE.BufferGeometry).setDrawRange(0, k * 6); P.needsUpdate = Q.needsUpdate = I.needsUpdate = true; this.boltAt.value.copy(camPos);
  }

  update(dt: number, pix: number, cam: THREE.Vector3, camVel: THREE.Vector3, mower: THREE.Matrix4, exposure: number, reduced: boolean) {
    const up = this.a.copy(cam).normalize(), wind = U.wind.value as number, rain = W.rain.value as number, g = gustAt(cam, 0), t = U.time.value as number, M = this.meshes; if (!M.rain) return; PX.value = pix;
    this.v.crossVectors(W.windAxis.value, up).multiplyScalar(wind * (0.7 + g * 1.7)); this.vel.value.copy(this.v).addScaledVector(up, -7.4 - rain * 1.4); this.camVel.value.copy(camVel);
    for (const [o, b] of [[this.offNear, NEAR], [this.offFar, FAR]] as const) { const v = o.value as THREE.Vector3; v.addScaledVector(this.vel.value, dt); v.x %= b * 4; v.y %= b * 4; v.z %= b * 4; }
    const lo = this.leafOff.value as THREE.Vector3; lo.addScaledVector(this.v, dt * 1.5); lo.x %= 52; lo.y %= 52; lo.z %= 52; this.mower.value.copy(mower);
    const want = THREE.MathUtils.smoothstep(wind, 1.25, 1.85); this.leaf += (want - this.leaf) * (1 - Math.exp(-dt * 0.4)); this.leafK.value = this.leaf;
    this.boltAge += dt; this.boltT.value = this.boltAge; const f = W.flash.value as number; this.boltK.value = this.boltAge < 0.9 && (W.storm.value as number) > 0.25 ? (reduced ? 0.25 : 1) * Math.min(3, f * 5 / Math.max(0.12, this.boltPower)) * 0.9 / Math.max(1e-3, exposure) : 0; this.boltAt.value.copy(cam);
    M.rain!.visible = rain > 0.004 || (W.drip.value as number) > 0.01; M.splash!.visible = rain > 0.004; M.leaves!.visible = this.leaf > 0.01; M.bolt!.visible = this.boltK.value > 0.001; M.spray!.visible = t - this.lastSpray < 2;
    this.shot?.update(dt, cam, exposure);
    if (this.hi >= 0) { for (const x of [this.sA, this.sV]) { x.clearUpdateRanges(); x.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); x.needsUpdate = true; } (M.spray!.geometry as THREE.InstancedBufferGeometry).instanceCount = this.used; this.lo = 1e9; this.hi = -1; }
  }
  get active() { return Object.values(this.meshes).some((m) => m.visible); }
  /** For the compile step: everything drawable. */
  show(on: boolean) { for (const m of Object.values(this.meshes)) m.visible = on; }
}
void clamp; void cos; void min;
