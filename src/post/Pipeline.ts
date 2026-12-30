/**
 * Frame graph: HDR scene (reduced resolution) -> ambient occlusion, sun contact shadows, participating
 * haze with light shafts -> temporal upscale to output size -> motion blur -> bloom -> exposure, AgX,
 * grade, vignette, grain.
 */
import * as THREE from 'three/webgpu';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { sss } from 'three/addons/tsl/display/SSSNode.js';
// @ts-expect-error untyped, adapted from three.js
import { taau } from './TemporalUpscale.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { TSL, type N } from '../core/tsl.ts';
import { U } from '../core/uniforms.ts';
import { PLANET_RADIUS } from '../core/constants.ts';
import { ambientAt, sunColorAt } from '../core/shaderLib.ts';
import type { KeyLight } from '../sky/KeyLight.ts';
import type { Quality } from '../core/quality.ts';
const { Fn, pass, mrt, output, velocity, uniform, uv, vec2, vec3, vec4, float, mix, smoothstep, dot, normalize, max, min, exp, clamp, rtt, Loop, If, fract, floor, interleavedGradientNoise, screenCoordinate, screenSize, texture, getViewPosition, luminance, agxToneMapping, length, select, cameraProjectionMatrixInverse } = TSL;

export class Pipeline {
  readonly pipeline: THREE.RenderPipeline;
  private scenePass: N; private composite: N; private aoPass: N = null; private sssPass: N = null; private haze: N = null; private bloomPass: N;
  readonly exposure = uniform(1); readonly shutter = uniform(0.5); readonly blurAmount = uniform(1); readonly grain = uniform(1); readonly focusFade = uniform(1); readonly skyND = uniform(1);
  private invProj = uniform(new THREE.Matrix4()); private camWorld = uniform(new THREE.Matrix4());
  private meterRT: THREE.RenderTarget; private meterQuad: THREE.QuadMesh; private meterBusy = false; private meterTick = 0;
  /** Mean scene luminance before exposure (geometric, centre-weighted); 0 until the first reading. */
  metered = 0;
  /** Plain mean over the frame, which the bright parts dominate: protects a sunset seen from the dark side. */
  meteredMean = 0;
  private meterEpoch = 0;
  /** After a camera cut the old readings say nothing about the new view. */
  resetMeter() { this.meterEpoch++; this.metered = this.meteredMean = 0; this.meterTick = 3; }
  /** Builds every scene shader in the form this pass draws with. */
  compile(renderer: THREE.WebGPURenderer): Promise<unknown> { return this.scenePass.compileAsync(renderer); }
  private upscale: N; private scale = 0;

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, key: KeyLight, q: Quality) {
    renderer.toneMapping = THREE.NoToneMapping;
    const sp = (this.scenePass = pass(scene, camera, { samples: 0 }));
    sp.setMRT(mrt({ output, velocity }));
    const vt = sp.renderTarget.textures.find((t: THREE.Texture) => t.name === 'velocity'); if (vt) { vt.type = THREE.HalfFloatType; vt.format = THREE.RGFormat; }
    const color = sp.getTextureNode('output'), depth = sp.getTextureNode('depth'), vel = sp.getTextureNode('velocity');

    const worldAt = (p: N, dz: N) => { const v = getViewPosition(p, dz, this.invProj); return this.camWorld.mul(vec4(v, 1)).xyz; };
    let lit: N = Fn(() => {
      const c = color.sample(uv()).toVar(), dz = depth.sample(uv()).r.toVar(), sky = dz.greaterThanEqual(0.99999);
      const wp = worldAt(uv(), dz).toVar(), up = normalize(wp);
      const lum = luminance(c.rgb);
      if (q.ao) {
        this.aoPass = ao(depth, null as N, camera); this.aoPass.resolutionScale = 0.5; this.aoPass.useTemporalFiltering = true; this.aoPass.radius.value = 0.3; this.aoPass.thickness.value = 0.35; this.aoPass.samples.value = q.name === 'cinematic' ? 16 : 8; this.aoPass.scale.value = 1.15;
        const a = this.aoPass.getTextureNode().sample(uv()).r;
        // occlusion belongs to ambient light: brightly sunlit pixels keep most of their energy
        const amb = luminance(ambientAt(wp, up)).div(Math.PI).mul(0.16), k = clamp(amb.div(max(lum, 1e-5)), 0.35, 1);
        c.rgb.mulAssign(select(sky, 1, mix(1, a, k)));
      }
      if (q.contact) {
        this.sssPass = sss(depth, camera, key.light); this.sssPass.maxDistance.value = 0.11; this.sssPass.thickness.value = 0.02; this.sssPass.quality.value = 0.45; this.sssPass.useTemporalFiltering = true; this.sssPass.resolutionScale = 1;
        const s = this.sssPass.getTextureNode().sample(uv()).r;
        const sunny = smoothstep(-0.05, 0.12, dot(up, mix(U.sunDir, U.moonDir, U.keyIsMoon))).mul(0.62);
        c.rgb.mulAssign(select(sky, 1, mix(1, s, sunny)));
      }
      c.rgb.mulAssign(select(sky, this.skyND, 1)); // graduated ND filter, as on a documentary camera
      // Standing in dusk, everything still in daylight is seen through the long red path across the terminator
      const camE = dot(normalize(U.camPos), U.sunDir), dusk = smoothstep(0.08, -0.3, camE).toVar(), dir = normalize(wp.sub(U.camPos));
      const day = select(sky, dot(dir, U.sunDir).max(0).mul(0.62), dot(up, U.sunDir).sub(camE).mul(1.5).add(length(wp.sub(U.camPos)).mul(0.012)).clamp(0, 1.3));
      c.rgb.mulAssign(exp(vec3(0.55, 1.5, 2.9).mul(day.mul(dusk).negate())));
      return vec4(c.rgb, 1);
    })();

    if (q.shafts > 0) {
      const hz = Fn(() => {
        const dz = depth.sample(uv()).r, wp = worldAt(uv(), dz), ray = wp.sub(U.camPos), L = min(length(ray), 34).toVar(), rd = normalize(ray).toVar(), n = q.shafts;
        const jit = fract(interleavedGradientNoise(screenCoordinate.xy).add(U.frame.mod(32).mul(0.6180339))), T = float(1).toVar(), S = vec3(0).toVar();
        const cs = dot(rd, U.sunDir), g = 0.72, ph = float((1 - g * g) / (4 * Math.PI)).div(float(1 + g * g).sub(cs.mul(2 * g)).pow(1.5)).mul(0.8).add(0.03), prev = float(0).toVar();
        Loop(n, ({ i }: N) => {
          const t1 = L.mul(float(i).add(1).div(n).pow(1.6)), dt = t1.sub(prev), p = U.camPos.add(rd.mul(prev.add(dt.mul(jit)))).toVar(); prev.assign(t1);
          const alt = p.length().sub(PLANET_RADIUS), den = exp(alt.max(0).mul(-0.24)).mul(0.0042).mul(step2(alt)), a = den.mul(dt);
          const sh = key.sampleFar(p);
          S.addAssign(T.mul(a).mul(sunColorAt(p).mul(U.keyIsMoon.oneMinus()).mul(sh.mul(ph)).add(ambientAt(p, normalize(p)).mul(1 / (4 * Math.PI) * 1.4)))); T.mulAssign(exp(a.negate()));
        });
        return vec4(S, T);
      })();
      this.haze = rtt(hz, null, null, { type: THREE.HalfFloatType, resolutionScale: 0.3 });
      const base = lit;
      lit = Fn(() => { // box in the small buffer (the footprint over which the dither averages out), skipping taps on another surface
        const size = vec2(screenSize).mul(0.3).floor(), dist = (p: N): N => min(length(worldAt(p, depth.sample(p).r).sub(U.camPos)), 34);
        const here = dist(uv()).toVar(), h = vec4(0).toVar(), wt = float(0).toVar(), best = float(1e6).toVar(), near = vec4(0).toVar();
        for (const [x, y] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9], [0, 0]] as const) {
          // read the small buffer on its own texel centres, so that depth and haze belong to the same ray
          const p = floor(uv().mul(size).add(vec2(x, y))).add(0.5).div(size).toVar(), e = dist(p).sub(here).abs().div(here.mul(0.12).add(0.15)).toVar(), v = this.haze.sample(p).toVar(), w = exp(e.mul(e).negate()).toVar();
          h.addAssign(v.mul(w)); wt.addAssign(w); near.assign(select(e.lessThan(best), v, near)); best.assign(min(best, e));
        }
        h.assign(select(wt.greaterThan(0.05), h.div(max(wt, 1e-4)), near));
        const camE = dot(normalize(U.camPos), U.sunDir); h.rgb.mulAssign(mix(vec3(1), vec3(0.72, 0.42, 0.24), smoothstep(0.08, -0.3, camE)));
        return vec4(base.rgb.mul(h.a).add(h.rgb), 1); })();
    }
    this.composite = rtt(lit, null, null, { type: THREE.HalfFloatType });

    // light meter: one pixel holding the centre-weighted mean log luminance, read back now and then
    this.meterRT = new THREE.RenderTarget(1, 1, { depthBuffer: false, type: THREE.FloatType }); const mm = new THREE.NodeMaterial(); mm.depthTest = mm.depthWrite = false;
    mm.fragmentNode = Fn(() => {
      const sum = float(0).toVar(), wt = float(0).toVar(), lin = float(0).toVar();
      Loop(9, 14, ({ i, j }: N) => { const p = vec2(float(j).add(0.5).div(14), float(i).add(0.5).div(9)), d = length(p.sub(vec2(0.5, 0.56)).mul(vec2(1, 1.3))), w = exp(d.mul(d).mul(-5)); const y = max(luminance(this.composite.sample(p).level(0).rgb), 1e-5).toVar(); sum.addAssign(y.log2().mul(w)); wt.addAssign(w); lin.addAssign(min(y, float(5).div(this.exposure))); });
      return vec4(sum.div(wt), lin.div(9 * 14), 0, 1);
    })();
    this.meterQuad = new THREE.QuadMesh(mm);

    const up = taau(this.composite, depth, vel, camera) as N; up.currentFrameWeight = 0.05; this.upscale = up;
    const upTex = up.getTextureNode();
    let img: N = upTex;
    if (q.motionBlur) {
      // 180-degree shutter, clamped; five taps are enough at these speeds
      const mb = Fn(() => {
        const p = uv(), v = vel.sample(p).xy.mul(vec2(0.5, -0.5)).mul(this.shutter).mul(this.blurAmount).toVar(), l = length(v);
        v.mulAssign(min(l, 0.02).div(max(l, 1e-6))); const j = interleavedGradientNoise(screenCoordinate.xy).sub(0.5).mul(0.2);
        let s: N = upTex.sample(p).rgb;
        for (const k of [-0.5, -0.25, 0.25, 0.5]) s = s.add(upTex.sample(clamp(p.add(v.mul(j.add(k))), 0.0005, 0.9995)).rgb);
        return vec4(s.div(5), 1);
      })();
      img = rtt(mb, null, null, { type: THREE.HalfFloatType });
    }
    // shoulder ahead of the film curve: far sunlit slopes seen from the dark side stay readable instead of burning out
    const local = (c: N): N => {
      const e = luminance(c), over = max(e.div(2.1), 1), k = over.pow(-0.45);
      return mix(c, vec3(e), over.log2().mul(0.1).clamp(0, 0.35)).mul(k); // strong light washes colour out, as on film
    };
    this.bloomPass = bloom(Fn(() => vec4(min(local(img.sample(uv()).rgb.mul(this.exposure)), 28), 1))(), 0.055, 0.72, 0);

    const final = Fn(() => {
      const p = uv(), px = vec2(1).div(vec2(img.size(0)));
      // mild unsharp mask restores micro-contrast lost to temporal filtering
      const c0 = img.sample(p).rgb.toVar(), nb = img.sample(p.add(vec2(px.x, 0))).rgb.add(img.sample(p.sub(vec2(px.x, 0))).rgb).add(img.sample(p.add(vec2(0, px.y))).rgb).add(img.sample(p.sub(vec2(0, px.y))).rgb).mul(0.25);
      const lo = min(c0, nb).mul(0.8), hi = max(c0, nb).mul(1.25);
      const c = local(clamp(c0.add(c0.sub(nb).mul(0.42)), lo, hi).mul(this.exposure)).toVar();
      c.assign(mix(c, this.bloomPass.rgb.div(0.055 * 3.2), 0.05));
      const q2 = p.sub(0.5).mul(vec2(1.15, 1)), vig = float(1).sub(smoothstep(0.32, 0.95, length(q2)).mul(0.36)); c.mulAssign(vig);
      const t = agxToneMapping(c, float(1)).toVar();
      // print grade in display-linear: gentle S-curve, warm highlights, cool shadows, restrained chroma
      // rods see no colour: moonlit tones lose chroma and lean blue, lamplit ones keep it
      const l = luminance(t), rod = U.night.mul(smoothstep(0.2, 0.03, l)).mul(0.62), sat = mix(vec3(l).mul(mix(vec3(1), vec3(0.8, 0.98, 1.3), rod)), t, mix(float(1.16), 0.42, rod)).max(0);
      const con = sat.mul(sat.mul(0.62).add(0.7)).div(float(1).add(sat.mul(sat).mul(0.22))); 
      const graded = con.mul(mix(vec3(0.985, 1, 1.03), vec3(1.022, 1.004, 0.965), smoothstep(0.02, 0.6, l))).toVar();
      const gr = fract(interleavedGradientNoise(screenCoordinate.xy.add(U.frame.mod(61).mul(vec2(7.13, 3.77)))).mul(7.77)).add(fract(interleavedGradientNoise(screenCoordinate.yx.add(U.frame.mod(53).mul(vec2(2.91, 9.31)))).mul(5.31))).sub(1);
      graded.mulAssign(gr.mul(this.grain).mul(mix(0.055, 0.018, smoothstep(0, 0.5, l))).add(1));
      return vec4(graded.mul(this.focusFade), 1);
    })();
    this.pipeline = new THREE.RenderPipeline(renderer, final);
    this.setScale(q.scale);
    void If; void cameraProjectionMatrixInverse; void texture;
  }
  /** Internal resolution relative to the output. */
  setScale(s: number) {
    if (Math.abs(s - this.scale) < 1e-3) return;
    this.scale = s; this.scenePass.setResolutionScale(s); this.composite.setResolutionScale(s);
    if (this.aoPass) this.aoPass.resolutionScale = s * 0.5; if (this.sssPass) this.sssPass.resolutionScale = s;
    if (this.haze) this.haze.setResolutionScale(s * 0.45);
  }
  getScale() { return this.scale; }
  render(camera: THREE.PerspectiveCamera) {
    this.invProj.value.copy(camera.projectionMatrixInverse); this.camWorld.value.copy(camera.matrixWorld);
    this.pipeline.render();
    if (++this.meterTick % 6 === 0 && !this.meterBusy) {
      const r = this.pipeline.renderer, t = r.getRenderTarget(); r.setRenderTarget(this.meterRT); this.meterQuad.render(r); r.setRenderTarget(t); this.meterBusy = true; const epoch = this.meterEpoch;
      void r.readRenderTargetPixelsAsync(this.meterRT, 0, 0, 1, 1).then((a) => { const v = 2 ** (a as Float32Array)[0]!; const y = (a as Float32Array)[1]!; if (epoch !== this.meterEpoch) return; if (Number.isFinite(v)) this.metered = v; if (Number.isFinite(y)) this.meteredMean = y; }).catch(() => {}).finally(() => { this.meterBusy = false; });
    }
  }
}
/** Haze sits on the ground; none inside the planet. */
const step2 = (alt: N): N => smoothstep(-1.2, -0.3, alt);
