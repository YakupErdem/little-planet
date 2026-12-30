/**
 * Air: pollen and dust motes plus drifting dandelion parachutes in a 12 m box that wraps round the camera.
 * Motes only become visible where they forward-scatter the sun into the lens. Two draw calls, no CPU loop.
 */
import * as THREE from 'three/webgpu';
import type { Asset, FrameInfo } from '../core/asset.ts';
import { TSL, type N } from '../core/tsl.ts';
import { U, W } from '../core/uniforms.ts';
import { PLANET_RADIUS, ambientAt, sunColorAt, windAt } from '../core/shaderLib.ts';
import { Rng } from '../core/rng.ts';
import { NO_VELOCITY, groundRadius, worldSpace } from './worldSpace.ts';
const { Fn, attribute, vec2, vec3, vec4, float, sin, cos, mix, smoothstep, fract, normalize, dot, cross, varyingProperty, uniform, positionGeometry, max, min, atan, length, abs, exp, cameraProjectionMatrix, cameraViewMatrix, viewportSize, cameraWorldMatrix } = TSL;

const HALF = 6;
export interface PollenOptions { motes?: number; fluffs?: number; seed?: number }

const hg = (c: N, g: number): N => float((1 - g * g) / (4 * Math.PI)).div(float(1 + g * g).sub(c.mul(2 * g)).pow(1.5));

function field(count: number, seed: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry(), rng = new Rng(seed), a = new Float32Array(count * 4), b = new Float32Array(count * 4);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (let i = 0; i < count; i++) { a.set([rng.range(-HALF, HALF), rng.range(-HALF, HALF), rng.range(-HALF, HALF), rng.next()], i * 4); b.set([rng.next() * 6.283, rng.next(), rng.next(), rng.next()], i * 4); }
  g.setAttribute('cell', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('seed', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = count;
  return g;
}

export function createPollen(opts: PollenOptions = {}): Asset {
  const group = new THREE.Group(), drift = uniform(new THREE.Vector3()), cell = attribute('cell', 'vec4'), seed = attribute('seed', 'vec4'), t = U.time;
  /** Wrapped position; `k` scales how strongly this particle follows the air. */
  const place = (k: N, swirl: number): N => {
    const w = vec3(sin(t.mul(0.31).add(seed.x)), cos(t.mul(0.27).add(seed.x.mul(2.3))), sin(t.mul(0.23).add(seed.x.mul(3.1)))).mul(swirl).add(vec3(cos(t.mul(1.1).add(seed.x.mul(5))), sin(t.mul(0.9).add(seed.x.mul(4))), cos(t.mul(1.3).add(seed.x))).mul(swirl * 0.18));
    return U.camPos.add(fract(cell.xyz.add(drift.mul(k)).add(w).sub(U.camPos).div(HALF * 2).add(0.5)).sub(0.5).mul(HALF * 2));
  };
  const material = () => { const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); m.fog = false; m.mrtNode = NO_VELOCITY; return m; };
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => { const o = new THREE.Mesh(g, m); o.renderOrder = order; group.add(o); };
  const vC = varyingProperty('vec4', 'v_moteC'), vQ = varyingProperty('vec2', 'v_moteQ');

  { // motes
    const m = material(); m.blending = THREE.AdditiveBlending;
    m.vertexNode = Fn(() => {
      const base = place(float(1), 0.35), p = base.add(windAt(base).xyz.mul(0.22)).toVar(), v = p.sub(U.camPos), d = length(v).toVar(), dir = v.div(d), up = normalize(p);
      const size = mix(0.0005, 0.0016, seed.y.mul(seed.y)), clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1))).toVar();
      // never smaller than ~4 px across: energy is conserved instead of letting them sparkle
      const px = size.mul(cameraProjectionMatrix.element(1).y).mul(viewportSize.y).mul(0.5).div(max(clip.w, 0.01)), coc = abs(float(1).div(d).sub(0.32)).mul(3.6), draw = max(px.add(coc), 1.9), energy = min(px.div(draw).pow(2), 1); // soft bokeh close to the lens
      const c = dot(dir, U.sunDir), phase = hg(c, 0.82).mul(0.9).add(hg(c, 0.35).mul(0.1));
      const glint = sin(t.mul(seed.z.mul(3).add(1.2)).add(seed.x.mul(7))).mul(0.45).add(0.75); // tumbling flakes flash
      const fade = smoothstep(0.18, 0.55, d).mul(smoothstep(HALF, HALF * 0.68, d)).mul(smoothstep(0.02, 0.12, length(p).sub(groundRadius(up))));
      vC.assign(vec4(sunColorAt(p).mul(phase).mul(glint).mul(vec3(1, 0.93, 0.76)).mul(energy.mul(fade).mul(W.calm).mul(20)), 1)); vQ.assign(positionGeometry.xy);
      return vec4(clip.xy.add(positionGeometry.xy.mul(draw).mul(vec2(2).div(viewportSize)).mul(clip.w)), clip.zw);
    })();
    m.colorNode = vC.rgb.mul(exp(dot(vQ, vQ).mul(3.2).negate()).sub(0.04).max(0)); m.opacityNode = float(1);
    mesh(field(opts.motes ?? 1500, opts.seed ?? 5), m, 20);
  }
  { // dandelion parachutes, painted per pixel: filament umbrella, stalk, achene
    const m = material(); m.premultipliedAlpha = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    const vL = varyingProperty('float', 'v_moteD');
    m.vertexNode = Fn(() => {
      const base = place(seed.w.mul(0.3).add(0.6), 0.55), p = base.add(windAt(base).xyz.mul(0.3)).toVar(), v = p.sub(U.camPos), d = length(v).toVar(), dir = v.div(d), up = normalize(p);
      const s = mix(0.010, 0.0145, seed.y), tilt = sin(t.mul(0.8).add(seed.x)).mul(0.35).add(sin(t.mul(0.37).add(seed.x.mul(3))).mul(0.35));
      const sideV = normalize(cross(dir, up)), upV = normalize(cross(sideV, dir)), a = sideV.mul(cos(tilt)).add(upV.mul(sin(tilt))), b = upV.mul(cos(tilt)).sub(sideV.mul(sin(tilt)));
      const q = positionGeometry.xy, w = p.add(a.mul(q.x.mul(s))).add(b.mul(q.y.mul(s)));
      const c = dot(dir, U.sunDir), sun = sunColorAt(p).mul(hg(c, 0.72).mul(1.3).add(0.10)), amb = ambientAt(p, up).mul(0.16);
      const fade = smoothstep(0.3, 0.8, d).mul(smoothstep(HALF, HALF * 0.75, d)).mul(smoothstep(0.02, 0.1, length(p).sub(groundRadius(up)))).mul(smoothstep(-0.25, -0.05, dot(up, U.sunDir)));
      vC.assign(vec4(sun.add(amb).mul(vec3(0.86, 0.84, 0.79)), fade.mul(W.calm))); vQ.assign(q); vL.assign(d);
      return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(w, 1)));
    })();
    const cover = Fn(() => {
      const q = vQ.toVar(), w = q.fwidth().length().mul(0.75).add(0.012);
      // hub sits at (0, 0.05); filaments fan over the upper half, bowed down at the rim
      const h = q.sub(vec2(0, 0.02)), r = length(h), ang = atan(h.x, h.y.add(r.mul(r).mul(0.32))), n = 9.5;
      const rag = sin(ang.mul(23)).mul(0.05).add(sin(ang.mul(41).add(1.3)).mul(0.04)); // filaments end at different lengths
      const spoke = abs(fract(ang.mul(n / Math.PI).add(0.5)).sub(0.5)).mul(Math.PI / n).mul(r), fan = smoothstep(1.55, 1.25, abs(ang)).mul(smoothstep(1.0, 0.62, r.add(rag)));
      const thin = min(float(0.016).div(w), 1), lines = smoothstep(w.add(0.008), 0, spoke).mul(fan).mul(thin.mul(0.75)), barb = fan.mul(smoothstep(0.3, 0.9, r)).mul(0.05);
      const stalk = smoothstep(w.add(0.008), 0, abs(q.x.sub(q.y.mul(0.03)))).mul(smoothstep(-0.72, -0.70, q.y)).mul(smoothstep(0.03, 0.0, q.y)).mul(thin.mul(0.8));
      return vec2(max(max(lines, barb), stalk), smoothstep(1.15, 0.8, length(q.sub(vec2(-0.02, -0.83)).div(vec2(0.055, 0.15)))));
    })();
    const al = max(cover.x, cover.y).mul(vC.a);
    m.colorNode = mix(vC.rgb, vC.rgb.mul(vec3(0.20, 0.13, 0.07)), cover.y); m.opacityNode = al;
    // MeshBasic multiplies nothing for us: hand over premultiplied colour
    m.outputNode = vec4(mix(vC.rgb, vC.rgb.mul(vec3(0.20, 0.13, 0.07)), cover.y).mul(al), al);
    mesh(field(opts.fluffs ?? 40, (opts.seed ?? 5) + 1), m, 21);
  }
  const axis = new THREE.Vector3(0.35, 0.2, 1).normalize(), up = new THREE.Vector3(), flow = new THREE.Vector3();
  void PLANET_RADIUS; void cameraWorldMatrix;
  return {
    object: worldSpace(group),
    update(f: FrameInfo) { // integrate the same base flow windAt() uses, so gusts carry everything along
      up.copy(f.camera.position).normalize(); flow.crossVectors(axis, up).multiplyScalar((0.07 + 0.55 * f.gust) * (U.wind.value as number) * f.dt).addScaledVector(up, -0.012 * f.dt);
      (drift.value as THREE.Vector3).add(flow);
    },
  };
}
