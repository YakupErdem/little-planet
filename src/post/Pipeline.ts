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
import { U, W } from '../core/uniforms.ts';
import { PLANET_RADIUS } from '../core/constants.ts';
import { ambientAt, noise3, noise3c, sunColorAt } from '../core/shaderLib.ts';
import { rainbow, shadePuddles } from '../weather/puddles.ts';
import type { Fx } from '../weather/Fx.ts';
import type { KeyLight } from '../sky/KeyLight.ts';
import type { Quality } from '../core/quality.ts';
const { Fn, pass, mrt, output, velocity, uniform, uv, vec2, vec3, vec4, float, mix, smoothstep, dot, normalize, max, min, exp, clamp, rtt, Loop, If, fract, floor, interleavedGradientNoise, screenCoordinate, screenSize, texture, getViewPosition, luminance, agxToneMapping, length, select, cameraProjectionMatrixInverse } = TSL;

/** Four bilinear taps round a texel: the footprint over which the dither of a small pass averages out. */
const tent = (t: N, p: N, r: number): N => { const o = vec2(r).div(vec2(t.size(0))); return t.sample(p.add(o)).r.add(t.sample(p.sub(o)).r).add(t.sample(p.add(o.mul(vec2(1, -1)))).r).add(t.sample(p.add(o.mul(vec2(-1, 1)))).r).mul(0.25); };

export class Pipeline {
  readonly pipeline: THREE.RenderPipeline;
  private scenePass: N; private composite: N; private aoPass: N = null; private sssPass: N = null; private haze: N = null; private bloomPass: N;
  readonly exposure = uniform(1); readonly shutter = uniform(0.5); readonly blurAmount = uniform(1); readonly grain = uniform(1); readonly focusFade = uniform(1); readonly skyND = uniform(1);
  /** Sun on the image: place, strength (0 = behind the viewer), colour. */
  readonly sunUv = uniform(new THREE.Vector2()); readonly flareK = uniform(0);
  /** Shallow focus while something is held close: strength 0..1, distance; and the sight: centre (uv), radius (heights), strength. */
  readonly dofK = uniform(0); readonly dofF = uniform(0.4); readonly sight = uniform(new THREE.Vector4()); /** warm air above the muzzle: place (uv), size (heights), strength; and its distance */ readonly shimmer = uniform(new THREE.Vector4()); readonly shimmerD = uniform(1);
  private fx: Fx; private fxPass: N; private fxOn = uniform(1); private softOn = uniform(1);
  private invProj = uniform(new THREE.Matrix4()); private camWorld = uniform(new THREE.Matrix4());
  private meterRT: THREE.RenderTarget; private meterQuad: THREE.QuadMesh; private meterBusy = false; private meterTick = 0;
  /** Mean scene luminance before exposure (geometric, centre-weighted); 0 until the first reading. */
  metered = 0;
  /** Plain mean over the frame, which the bright parts dominate: protects a sunset seen from the dark side. */
  meteredMean = 0;
  private meterEpoch = 0; /** frames in which everything is drawn, so that nothing compiles later */ private warm = 6;
  /** After a camera cut the old readings say nothing about the new view. */
  resetMeter() { this.meterEpoch++; this.metered = this.meteredMean = 0; this.meterTick = 3; }
  /** Builds every scene shader in the form this pass draws with. */
  async compile(renderer: THREE.WebGPURenderer): Promise<void> { await this.scenePass.compileAsync(renderer); }
  private upscale: N; private scale = 0; private sunP = new THREE.Vector3(); private sunQ = new THREE.Vector3();

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, key: KeyLight, q: Quality, fx: Fx) {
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
        this.aoPass = ao(depth, null as N, camera); this.aoPass.resolutionScale = 0.5; this.aoPass.useTemporalFiltering = true; this.aoPass.radius.value = 0.3; this.aoPass.thickness.value = 0.35; this.aoPass.samples.value = q.name === 'cinematic' ? 16 : 8; this.aoPass.scale.value = 1.45;
        const a = tent(this.aoPass.getTextureNode(), uv(), 1);
        // occlusion belongs to ambient light: brightly sunlit pixels keep most of their energy
        const amb = luminance(ambientAt(wp, up)).div(Math.PI).mul(0.16), k = clamp(amb.div(max(lum, 1e-5)), 0.35, 1);
        c.rgb.mulAssign(select(sky, 1, mix(1, a, k)));
      }
      if (q.contact) {
        this.sssPass = sss(depth, camera, key.light); this.sssPass.maxDistance.value = 0.11; this.sssPass.thickness.value = 0.02; this.sssPass.quality.value = 0.45; this.sssPass.useTemporalFiltering = true; this.sssPass.resolutionScale = 1;
        const s = tent(this.sssPass.getTextureNode(), uv(), 0.75);
        // it takes away direct light only: what lies in shadow, or edge-on to the sun, has little of it to lose
        const L = mix(U.sunDir, U.moonDir, U.keyIsMoon), n = normalize(TSL.cross(wp.dFdx(), wp.dFdy())).toVar(); n.mulAssign(TSL.sign(dot(n, U.camPos.sub(wp))));
        const direct = mix(luminance(sunColorAt(wp)).mul(W.sunAtt), U.moonE.mul(0.77), U.keyIsMoon).mul(dot(n, L).max(0)).toVar(), share = direct.div(direct.add(luminance(ambientAt(wp, n))).add(1e-5));
        const sunny = share.mul(0.92).mul(select(sky, 0, key.sampleFar(wp)));
        c.rgb.mulAssign(select(sky, 1, mix(1, s, sunny)));
      }
      c.rgb.assign(shadePuddles(c.rgb, wp, sky, (p) => worldAt(p, depth.sample(p).r), (p) => depth.sample(p).r.greaterThanEqual(0.99999), (p) => color.sample(p).rgb, (p) => key.sampleFar(p), q.name === 'low' ? 7 : 13));
      c.rgb.mulAssign(select(sky, this.skyND, 1)); // graduated ND filter, as on a documentary camera
      // Standing in dusk, everything still in daylight is seen through the long red path across the terminator
      const camE = dot(normalize(U.camPos), U.sunDir), dusk = smoothstep(0.08, -0.3, camE).toVar(), dir = normalize(wp.sub(U.camPos));
      const day = select(sky, dot(dir, U.sunDir).max(0).mul(0.62), dot(up, U.sunDir).sub(camE).mul(1.5).add(length(wp.sub(U.camPos)).mul(0.012)).clamp(0, 1.3));
      c.rgb.mulAssign(exp(mix(vec3(0.55, 1.5, 2.9), vec3(1.5, 1.35, 0.95), W.afterglow.mul(smoothstep(-0.12, -0.36, camE))).mul(day.mul(dusk).negate())));
      return vec4(c.rgb, 1);
    })();

    if (q.shafts > 0) {
      const hz = Fn(() => {
        const dz = depth.sample(uv()).r, wp = worldAt(uv(), dz), ray = wp.sub(U.camPos), L = min(length(ray), 34).toVar(), rd = normalize(ray).toVar(), n = q.shafts;
        const jit = fract(interleavedGradientNoise(screenCoordinate.xy).add(U.frame.mod(32).mul(0.6180339))), T = float(1).toVar(), S = vec3(0).toVar();
        const cs = dot(rd, U.sunDir), g = 0.72, ph = float((1 - g * g) / (4 * Math.PI)).div(float(1 + g * g).sub(cs.mul(2 * g)).pow(1.5)).mul(0.8).add(0.03), prev = float(0).toVar();
        Loop(n, ({ i }: N) => {
          const t1 = L.mul(float(i).add(1).div(n).pow(1.6)), dt = t1.sub(prev), p = U.camPos.add(rd.mul(prev.add(dt.mul(jit)))).toVar(); prev.assign(t1);
          const alt = p.length().sub(PLANET_RADIUS), den = exp(alt.max(0).mul(-0.24)).mul(0.0031).mul(W.haze).toVar();
          If(W.mist.greaterThan(0.002), () => { const m = noise3c(p.mul(0.16).add(W.windDrift.mul(0.012))), m2 = noise3c(p.mul(0.47).sub(W.windDrift.mul(0.02))); den.addAssign(exp(alt.max(0).mul(-1.5)).mul(smoothstep(0.28, 0.75, m.r.mul(0.65).add(m2.r.mul(0.35)))).mul(W.mist).mul(0.2)); });
          const a = den.mul(step2(alt)).mul(dt);
          const sh = key.sampleFar(p);
          S.addAssign(T.mul(a).mul(sunColorAt(p).mul(U.keyIsMoon.oneMinus()).mul(W.sunAtt).mul(sh.mul(ph)).add(ambientAt(p, normalize(p)).mul(W.airlight.mul(1 / (4 * Math.PI)))))); T.mulAssign(exp(a.negate()));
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
        const camE = dot(normalize(U.camPos), U.sunDir); const past = smoothstep(0.08, -0.3, camE), late = W.afterglow.mul(smoothstep(-0.2, -0.5, camE)).toVar(), cool = dot(h.rgb, vec3(0.2126, 0.7152, 0.0722)); h.rgb.mulAssign(mix(vec3(1), vec3(0.72, 0.42, 0.24), past)); h.rgb.assign(mix(h.rgb, vec3(0.93, 1, 1.09).mul(dot(h.rgb, vec3(0.2126, 0.7152, 0.0722))), W.overcast.mul(0.72)).mul(W.overcast.mul(past).mul(-0.45).add(1))); h.rgb.assign(mix(h.rgb, vec3(0.055, 0.11, 0.27).mul(cool), late)); // long after sunset the air itself is blue
        return vec4(base.rgb.mul(h.a).add(h.rgb), 1); })();
    }
    { const base = lit; lit = Fn(() => { const c = vec4(base).toVar(); If(W.rainbow.greaterThan(0.01), () => { const ray = worldAt(uv(), depth.sample(uv()).r).sub(U.camPos); c.rgb.addAssign(rainbow(normalize(ray), length(ray))); }); return c; })(); }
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
    // rain, spray, leaves and lightning, in their own layer at output resolution (see weather/Fx.ts); skipped while nothing falls
    this.fx = fx; fx.attach((p) => { const z = depth.sample(p).r; return select(z.greaterThanEqual(0.99999), float(1e4), length(worldAt(p, z).sub(U.camPos))); });
    const fp = (this.fxPass = pass(fx.scene, camera, { samples: 0, depthBuffer: false })), draw = fp.updateBefore.bind(fp); fp.updateBefore = (f: N) => { if (this.fxOn.value > 0) return draw(f); };
    // ---- lens blur: a disc gathered at half size, laid over the sharp picture by circle of confusion ----
    const metres = (p: N): N => { const z = depth.sample(p).r; return select(z.greaterThanEqual(0.99999), float(1e4), length(worldAt(p, z).sub(U.camPos))); }, asp = float(screenSize.x).div(screenSize.y), RAD = 0.0145;
    const ring = (p: N): N => { const s = this.sight; return smoothstep(s.z.mul(0.985), s.z.mul(1.1), length(p.sub(s.xy).mul(vec2(asp, 1)))).mul(s.w); };
    const coc = (p: N, d: N): N => max(float(1).div(max(d, 0.03)).sub(float(1).div(this.dofF)).abs().mul(0.34).sub(0.07).mul(this.dofK).clamp(0, 1), ring(p).mul(0.8));
    const disc = Fn(() => {
      const p = uv(), dc = metres(p).toVar(), cc = coc(p, dc).toVar(), sum = vec3(upTex.sample(p).rgb).toVar(), wt = float(1).toVar(), near = float(0).toVar(), n = 36;
      Loop(n, ({ i }: N) => {
        const f = float(i).add(0.7).div(n), r = f.sqrt().toVar(), a = float(i).mul(2.3999632), t = clamp(p.add(vec2(a.cos().div(asp), a.sin()).mul(r.mul(RAD))), 0.001, 0.999).toVar(), d = metres(t).toVar(), c = coc(t, d).toVar(), behind = d.greaterThan(dc.mul(1.04)), k = smoothstep(r.sub(0.14), r.add(0.05), select(behind, min(c, cc), c)).toVar();
        sum.addAssign(min(upTex.sample(t).rgb, 60).mul(k)); wt.addAssign(k); near.addAssign(select(d.lessThan(dc.mul(0.92)), k, 0));
      });
      return vec4(sum.div(wt), max(smoothstep(0.03, 0.2, cc), clamp(near.div(n).mul(2.4), 0, 1)));
    })();
    const soft = rtt(disc, null, null, { type: THREE.HalfFloatType, resolutionScale: 0.5 }) as N, drawSoft = soft.updateBefore.bind(soft); soft.updateBefore = (f: N) => { if (this.softOn.value > 0) return drawSoft(f); };
    const lens = (c: N, p: N): N => { const o = vec3(c).toVar(); If(this.softOn.greaterThan(0), () => { const b = soft.sample(p).toVar(); o.assign(mix(o, b.rgb, b.a).mul(ring(p).mul(-0.45).add(1))); const l = length(p.sub(this.sight.xy).mul(vec2(asp, 1))).div(max(this.sight.z, 1e-4)); o.mulAssign(smoothstep(0.915, 0.965, l).mul(smoothstep(1.13, 1.05, l)).mul(this.sight.w).oneMinus()); }); return o; };
    const layer = fp.getTextureNode('output'), withFx = (c: N, p: N): N => { const o = vec3(c).toVar(); If(this.fxOn.greaterThan(0), () => { const l = layer.sample(p).toVar(); o.assign(o.mul(l.a.oneMinus()).add(l.rgb)); }); return o; };
    // hot air bends what lies behind it: a few pixels, only above the muzzle, only for a few seconds after a shot
    const waver = (p: N): N => { const o = vec2(p).toVar(); If(this.shimmer.w.greaterThan(0.004), () => { const s = this.shimmer, d = p.sub(s.xy).mul(vec2(asp, 1)).div(s.z).toVar(), rise = d.y.negate(), k = smoothstep(0.75, 0.1, d.x.abs().div(rise.max(0).mul(0.35).add(0.45))).mul(smoothstep(-0.25, 0.2, rise)).mul(smoothstep(2.6, 0.5, rise)).mul(s.w).toVar(); If(k.greaterThan(0.004).and(metres(p).greaterThan(this.shimmerD)), () => { const n = noise3(vec3(d.mul(vec2(0.42, 0.26)).add(vec2(0, U.time.mul(0.85))), U.time.mul(0.31))).xy.sub(0.5); o.addAssign(n.mul(k.mul(s.z).mul(0.085)).div(vec2(asp, 1))); }); }); return o; };
    if (q.motionBlur) {
      // 180-degree shutter, clamped; five taps are enough at these speeds
      const mb = Fn(() => {
        const p = waver(uv()), v = vel.sample(p).xy.mul(vec2(0.5, -0.5)).mul(this.shutter).mul(this.blurAmount).toVar(), l = length(v);
        v.mulAssign(min(l, 0.02).div(max(l, 1e-6))); const j = interleavedGradientNoise(screenCoordinate.xy).sub(0.5).mul(0.2);
        let s: N = upTex.sample(p).rgb;
        for (const k of [-0.5, -0.25, 0.25, 0.5]) s = s.add(upTex.sample(clamp(p.add(v.mul(j.add(k))), 0.0005, 0.9995)).rgb);
        return vec4(withFx(lens(s.div(5), p), p), 1);
      })();
      img = rtt(mb, null, null, { type: THREE.HalfFloatType });
    } else img = rtt(Fn(() => { const p = waver(uv()); return vec4(withFx(lens(upTex.sample(p).rgb, p), uv()), 1); })(), null, null, { type: THREE.HalfFloatType });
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
      // the lens answers a naked sun with a faint veil and two ghosts
      If(this.flareK.greaterThan(0.002), () => {
        const asp = float(img.size(0).x).div(float(img.size(0).y)), sp = this.sunUv, o = p.sub(sp).mul(vec2(asp, 1)), ax = p.sub(0.5).mul(vec2(asp, 1)), sx = sp.sub(0.5).mul(vec2(asp, 1)); let open: N = float(0);
        for (const [x, y] of [[0, 0], [0.006, 0.003], [-0.005, 0.005], [0.003, -0.007], [-0.006, -0.004]] as const) open = open.add(depth.sample(sp.add(vec2(x, y))).r.greaterThanEqual(0.99999).select(0.2, 0));
        const g = (k: number, r: number, w: number) => { const d = length(ax.add(sx.mul(k))).toVar(); return smoothstep(r, r * (1 - w), d).mul(smoothstep(r * (1 - w * 3), r, d).mul(0.75).add(0.25)); };
        const tint = sunColorAt(U.camPos).div(U.sunE), veil = exp(length(o).mul(-5.5)).mul(0.05), streak = exp(o.y.abs().mul(-190)).mul(exp(o.x.abs().mul(-3.2))).mul(0.045);
        c.addAssign(tint.mul(veil.add(streak)).add(vec3(0.5, 0.75, 0.62).mul(tint).mul(g(0.42, 0.055, 0.25).mul(0.007))).add(vec3(0.9, 0.5, 0.7).mul(tint).mul(g(0.9, 0.12, 0.12).mul(0.004))).mul(open.mul(this.flareK)));
      });
      const q2 = p.sub(0.5).mul(vec2(1.15, 1)), vig = float(1).sub(smoothstep(0.32, 0.95, length(q2)).mul(0.36)); c.mulAssign(vig);
      const t = agxToneMapping(c, float(1)).toVar();
      // print grade in display-linear: gentle S-curve, warm highlights, cool shadows, restrained chroma
      // rods see no colour: moonlit tones lose chroma and lean blue, lamplit ones keep it
      const l = luminance(t), rod = U.night.mul(smoothstep(0.2, 0.03, l)).mul(0.62), sat = mix(vec3(l).mul(mix(vec3(1), vec3(0.8, 0.98, 1.3), rod)), t, mix(float(1.16), 0.42, rod)).max(0);
      const con = sat.mul(sat.mul(0.86).add(0.56)).div(float(1).add(sat.mul(sat).mul(0.38))); 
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
    if (this.aoPass) this.aoPass.resolutionScale = s * 0.5; if (this.sssPass) this.sssPass.resolutionScale = s * 0.75;
    if (this.haze) this.haze.setResolutionScale(s * 0.45);
  }
  getScale() { return this.scale; }
  render(camera: THREE.PerspectiveCamera) {
    this.invProj.value.copy(camera.projectionMatrixInverse); this.camWorld.value.copy(camera.matrixWorld);
    this.fxOn.value = this.fx.active ? 1 : 0; this.softOn.value = (this.dofK.value as number) > 0.01 || (this.sight.value as THREE.Vector4).w > 0.01 || this.warm-- > 0 ? 1 : 0;
    { const s = this.sunP.copy(U.sunDir.value).multiplyScalar(90).add(camera.position), facing = this.sunQ.copy(U.sunDir.value).transformDirection(camera.matrixWorldInverse).z < -0.1; s.applyMatrix4(U.viewProj.value); this.sunUv.value.set(s.x * 0.5 + 0.5, 0.5 - s.y * 0.5); const out = Math.max(Math.abs(s.x), Math.abs(s.y)); this.flareK.value = facing ? (W.flare.value as number) * THREE.MathUtils.smoothstep(1.12 - out, 0, 0.25) : 0; }
    this.pipeline.render();
    if (++this.meterTick % 6 === 0 && !this.meterBusy) {
      const r = this.pipeline.renderer, t = r.getRenderTarget(); r.setRenderTarget(this.meterRT); this.meterQuad.render(r); r.setRenderTarget(t); this.meterBusy = true; const epoch = this.meterEpoch;
      void r.readRenderTargetPixelsAsync(this.meterRT, 0, 0, 1, 1).then((a) => { const v = 2 ** (a as Float32Array)[0]!; const y = (a as Float32Array)[1]!; if (epoch !== this.meterEpoch) return; if (Number.isFinite(v)) this.metered = v; if (Number.isFinite(y)) this.meteredMean = y; }).catch(() => {}).finally(() => { this.meterBusy = false; });
    }
  }
}
/** Haze sits on the ground; none inside the planet. */
const step2 = (alt: N): N => smoothstep(-1.2, -0.3, alt);
