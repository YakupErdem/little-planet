/**
 * Volumetric clouds, ray-marched at reduced resolution with temporal reprojection.
 *
 * The clouds live around a "virtual" planet of radius RV whose cloud base is 1 unit up, sharing the
 * real planet's orientation. That keeps them anchored to the world (they drift past as you drive, and
 * their shadows fall where the sun ray says) while still giving a convincing receding cloud deck.
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { U, W } from '../core/uniforms.ts';
import { SUN_DIR } from '../core/sphere.ts';
import { ambientAt, noise3c, skyRadiance, sunColorAt } from '../core/shaderLib.ts';
const { Fn, vec2, vec3, vec4, float, uniform, texture, uv, normalize, dot, mix, smoothstep, clamp, max, exp, sqrt, asin, Loop, If, Break, fract, interleavedGradientNoise, screenCoordinate, select, cross, sin, cos } = TSL;

/** Fibres of high cloud run round this axis; its poles, where they would curl up, lie on the terminator. */
const AX = normalize(cross(vec3(...SUN_DIR), vec3(0.2, 1, 0.1)));
const RV = 2.1, BASE = 1, TOP = 1.62, HALF_PI = Math.PI / 2;
const drift = (): N => vec3(0.0011, 0.0004, -0.0007).mul(W.cloudT);

/** Weather map: where clouds exist, 0..1, from a virtual position. */
const coverage = (p: N): N => { const w = noise3c(p.mul(0.062).add(drift().mul(0.35)).add(vec3(0.13, 0.4, 0.07))); return smoothstep(0.4, 0.62, w.r.mul(0.72).add(w.a.mul(0.33)).add(W.cover)); };

/** Large-scale billow field: Perlin-Worley, ~0..1. */
const billow = (q: N): N => { const a = noise3c(q.mul(0.17)), b = noise3c(q.mul(0.43).add(0.31)); return a.r.mul(0.5).add(a.g.oneMinus().mul(0.3)).add(b.g.oneMinus().mul(0.27)); };
const density = /*@__PURE__*/ Fn(([p, detail]: N) => {
  const h = clamp(p.length().sub(RV + BASE).div(TOP - BASE), 0, 1), cov = coverage(p).toVar(), d = float(0).toVar();
  If(cov.greaterThan(0.02), () => {
    const q = p.add(drift()), profile = smoothstep(0, 0.06, h).mul(smoothstep(1, 0.25, h.div(cov.mul(0.85).add(0.18))));
    // stays unsaturated so erosion can reach deep into the flanks
    d.assign(clamp(billow(q).add(cov.mul(0.3)).add(W.overcast.mul(0.34)).sub(0.74).mul(profile.mul(0.5).add(0.5)).add(profile.sub(1).mul(0.3)).mul(2.5), 0, 1));
    If(detail.greaterThan(0.5).and(d.greaterThan(0)), () => {
      const c0 = noise3c(q.mul(0.9).add(0.17)), b = noise3c(q.mul(2.1).add(c0.xyz.mul(0.05))), k = clamp(h.mul(5), 0, 1);
      const puff = c0.g.mul(0.46).add(b.g.mul(0.32)).toVar(); // rounded cauliflower lobes: distance from cell centres
      If(detail.greaterThan(1.5), () => { const c = noise3c(q.mul(4.7).add(b.xyz.mul(0.07))), f = noise3c(q.mul(11.3).add(c.xyz.mul(0.08))); puff.addAssign(mix(c.r.oneMinus(), c.g, k).mul(0.2).add(mix(f.r.oneMinus(), f.g, k).mul(0.1))); }).Else(() => { puff.addAssign(0.135); });
      d.assign(clamp(d.sub(puff.mul(float(1.02).sub(d.mul(0.6)))).mul(5.2), 0, 1));
    });
  });
  return d;
});

/** Transmittance of sunlight through the cloud deck above a world-space surface point. */
export const cloudShadow = /*@__PURE__*/ Fn(([pos]: N) => {
  const up = normalize(pos), o = up.mul(RV), mu = max(dot(up, U.sunDir), 0.16), rs = RV + BASE + 0.2;
  const b = dot(o, U.sunDir), t = sqrt(max(b.mul(b).add(rs * rs - RV * RV), 0)).sub(b), p = o.add(U.sunDir.mul(t));
  void mu;
  const cov = coverage(p), d = clamp(billow(p.add(drift())).add(cov.mul(0.34)).add(W.overcast.mul(0.3)).sub(0.86).mul(4), 0, 1).mul(smoothstep(0.02, 0.2, cov));
  return exp(d.mul(-3.4)).mul(0.8).add(0.2);
});

/** How much cloud stands in direction `d` for somebody whose up is `up`: a two-sample stand-in for reflections. */
export const cloudGlimpse = /*@__PURE__*/ Fn(([d, up]: N) => {
  const mu = max(dot(d, up), 0.02), r = RV + BASE + 0.18, t = sqrt(mu.mul(mu).mul(RV * RV).add(r * r - RV * RV)).sub(mu.mul(RV)), p = up.mul(RV).add(d.mul(t)), cov = coverage(p);
  return clamp(billow(p.add(drift())).add(cov.mul(0.34)).add(W.overcast.mul(0.3)).sub(0.86).mul(4), 0, 1).mul(smoothstep(0.02, 0.2, cov)).mul(smoothstep(0, 0.12, mu));
});

/** Map a real view direction to the virtual frame (geometric horizon -> 0 elevation) and back. */
const remap = (d: N, up: N, from: N, to: N): N => {
  const s = clamp(dot(d, up), -1, 1), e = asin(s), e2 = e.add(from).mul(float(HALF_PI).add(to).div(float(HALF_PI).add(from))).sub(to);
  const h = d.sub(up.mul(s)), l = max(h.length(), 1e-5);
  return h.div(l).mul(cos(e2)).add(up.mul(sin(e2)));
};

export class Clouds {
  private a: THREE.RenderTarget; private b: THREE.RenderTarget; private quad: THREE.QuadMesh; private hist: N; private reset = uniform(1);
  private prevPos = uniform(new THREE.Vector3(0, 23, 0)); private prevDip = uniform(0.26); private invVP = uniform(new THREE.Matrix4()); private rotOnly = new THREE.Matrix4(); private prevRotVP = uniform(new THREE.Matrix4()); private curRotVP = new THREE.Matrix4();
  /** rgb in-scattered radiance (premultiplied), a transmittance. */
  readonly node: N;
  private scale: number; private jitter = uniform(new THREE.Vector2()); private tick = 0;

  constructor(scale: number, steps: number) {
    this.scale = scale;
    const mk = () => { const t = new THREE.RenderTarget(16, 16, { depthBuffer: false, type: THREE.HalfFloatType }); t.texture.name = 'Clouds'; return t; };
    this.a = mk(); this.b = mk(); this.hist = texture(this.a.texture); this.node = texture(this.a.texture);
    const mat = new THREE.NodeMaterial(); mat.name = 'clouds'; mat.depthTest = mat.depthWrite = false;
    mat.fragmentNode = this.shader(steps); this.quad = new THREE.QuadMesh(mat);
  }

  private shader(steps: number): N {
    return Fn(() => {
      const q = uv().add(this.jitter), ndc = vec2(q.x.mul(2).sub(1), q.y.oneMinus().mul(2).sub(1)), w = this.invVP.mul(vec4(ndc, 1, 1)), dReal = normalize(w.xyz.div(w.w)).toVar();
      const up = U.camUp, zero = float(0), d = remap(dReal, up, U.camDip, zero).toVar(), o = up.mul(RV).toVar();
      const mu = dot(d, up).toVar(), out = vec4(0, 0, 0, 1).toVar(), tMean = float(1.6).toVar();
      const shell = (r: number) => sqrt(max(mu.mul(mu).mul(RV * RV).add(r * r - RV * RV), 0)).sub(mu.mul(RV));
      // A quarter of the picture is marched each frame, in blocks so that neighbouring rays do the same work; the rest rides along from the last one.
      const back = (t: N): N => { const P = o.add(d.mul(t)), pu = normalize(this.prevPos), dp = remap(normalize(P.sub(pu.mul(RV))), pu, zero, this.prevDip), c = this.prevRotVP.mul(vec4(dp, 1)).toVar(), q = vec2(c.x.div(c.w).mul(0.5).add(0.5), c.y.div(c.w).mul(-0.5).add(0.5)); return vec3(q, select(c.w.greaterThan(0).and(q.greaterThan(0).all()).and(q.lessThan(1).all()).and(this.reset.lessThan(0.5)), 1, 0)); };
      const px = screenCoordinate.xy.div(8).floor(), turn = px.x.mod(2).add(px.y.mod(2).mul(2)).sub(U.frame.mul(3).mod(4)).abs().lessThan(0.5), rest = back(shell(RV + BASE + 0.22).min(4)).toVar(), march = turn.or(rest.z.lessThan(0.5)).toVar();
      If(mu.greaterThan(-0.02).and(march), () => {
        const t0 = shell(RV + BASE), t1 = shell(RV + TOP), len = t1.sub(t0).min(1.6), jit = fract(interleavedGradientNoise(screenCoordinate.xy).add(U.frame.mod(64).mul(0.6180339)));
        const T = float(1).toVar(), L = vec3(0).toVar(), wsum = float(1e-4).toVar(), tsum = float(1.6e-4).toVar();
        const cs = dot(d, U.sunDir), hg = (g: number) => float((1 - g * g) / (4 * Math.PI)).div(float(1 + g * g).sub(cs.mul(2 * g)).max(1e-3).pow(1.5));
        const phase = mix(hg(-0.18), hg(0.62), 0.55).add(hg(0.93).mul(0.12)).toVar(); // broad lobe plus silver lining
        const mid = normalize(o.add(d.mul(t0.add(len.mul(0.5))))), eff = normalize(mix(up, mid, 0.16).add(U.sunDir.mul(0.05))), sunC = sunColorAt(eff).toVar(), amb = ambientAt(eff, eff).div(Math.PI).toVar(), ambLow = ambientAt(eff, eff.negate()).div(Math.PI).toVar();
        const moon = vec3(0.62, 0.78, 1).mul(U.moonE).mul(smoothstep(-0.1, 0.3, dot(mid, U.moonDir))).toVar(), cm = max(dot(d, U.moonDir), 0);
        // Long strides through clear air, tested against the plain envelope; at a cloud step back and walk it in strides shorter than its curls.
        const FINE = 0.0135, stride = len.div(22).max(0.03).toVar(), t = t0.add(stride.mul(jit)).toVar(), walk = float(0).toVar();
        Loop(steps, () => {
          If(t.greaterThan(t0.add(len)).or(T.lessThan(0.015)), () => { Break(); });
          const p = o.add(d.mul(t)).toVar();
          If(walk.lessThan(0.5), () => {
            If(density(p, float(0)).greaterThan(0), () => { t.subAssign(stride.mul(0.85)); walk.assign(stride.div(FINE).add(2)); }).Else(() => { t.addAssign(stride); });
          }).Else(() => {
            const den = density(p, float(2)).toVar(); walk.subAssign(1);
            If(den.greaterThan(0.004), () => {
              walk.assign(max(walk, 4));
              let od: N = float(0), ls = 0.016, at = 0;
              for (let k = 0; k < 4; k++) { at += ls; od = od.add(density(p.add(U.sunDir.mul(at)), float(k < 2 ? 1 : 0)).mul(ls)); ls *= 2.3; }
              const h = clamp(p.length().sub(RV + BASE).div(TOP - BASE), 0, 1), k = 17;
              // three octaves of attenuated scattering stand in for multiple scattering
              const s1 = exp(od.mul(-k * 2.6)), s2 = exp(od.mul(-k)).mul(0.62), s3 = exp(od.mul(-k * 0.2)).mul(0.2);
              const powder = float(1).sub(exp(den.mul(-5.5))).mul(0.5).add(0.5);
              const lit = sunC.mul(W.storm.mul(-0.82).add(1)).mul(W.overcast.mul(-0.45).add(1)).mul(phase.mul(s1).add(float(1 / (4 * Math.PI)).mul(s2.add(s3).mul(2.1)))).mul(powder).mul(2.2);
              const mlit = moon.mul(float(0.035).add(cm.pow(12).mul(0.5))).mul(exp(od.mul(-9)));
              const a = mix(ambLow, amb, h.mul(0.75).add(0.25)).mul(h.pow(0.7).mul(0.72).add(0.2)).mul(mix(0.36, 1, exp(od.mul(-7)))).mul(U.night.mul(-0.45).add(1));
              const sT = exp(den.mul(-FINE * 62)), add = T.mul(sT.oneMinus()).toVar();
              const near = exp(dot(d, W.flashDir).oneMinus().mul(-14)).mul(1.6).add(0.12), bolt = vec3(0.68, 0.78, 1).mul(W.flash.mul(near).mul(den.mul(0.6).add(0.4)));
              L.addAssign(lit.add(a.mul(W.storm.mul(h.oneMinus().mul(0.45).add(0.2)).oneMinus())).add(mlit.mul(W.overcast.mul(-0.85).add(1))).add(bolt).mul(add)); wsum.addAssign(add); tsum.addAssign(add.mul(t)); T.mulAssign(sT);
            });
            t.addAssign(FINE);
          });
        });
        // cirrus: thin, sheared ice streaks far above
        const tc = shell(RV + 2.9), pc = o.add(d.mul(tc)).toVar(), c1 = noise3c(pc.mul(0.045).add(drift().mul(0.4))).toVar(), field = smoothstep(0.42, 0.66, c1.r).mul(T).mul(W.overcast.oneMinus()).toVar();
        If(field.greaterThan(0.01), () => {
          const warp = noise3c(pc.mul(0.05).add(0.4)), bent = pc.add(warp.xyz.sub(0.5).mul(0.7)).toVar(), str = bent.sub(AX.mul(dot(bent, AX).mul(0.7))).toVar();
          const c2 = noise3c(str.mul(0.3).add(c1.xyz.mul(0.12))), c3 = noise3c(str.mul(1.15).add(c2.xyz.mul(0.2))), c4 = noise3c(str.mul(4.1).add(c3.xyz.mul(0.16)));
          const ci = field.mul(smoothstep(0.42, 0.86, c2.r.mul(0.5).add(c3.r.mul(0.34)).add(c4.r.mul(0.2)))).mul(0.42).mul(U.night.mul(-0.6).add(1)).toVar();
          L.addAssign(sunC.mul(phase.mul(0.9).add(0.05)).add(amb.mul(0.55)).mul(ci)); T.mulAssign(ci.oneMinus());
        });
        tMean.assign(tsum.div(wsum));
        // aerial perspective toward the horizon
        const haze = exp(tMean.sub(0.9).max(0).mul(-0.62)).mul(smoothstep(-0.01, 0.1, mu)), sky = skyRadiance(dReal, up, U.camDip);
        // a closed deck is grey, with darker bellies drifting through it
        const belly = noise3c(mid.mul(0.19).add(drift().mul(2.2))), lumL = dot(L, vec3(0.2126, 0.7152, 0.0722));
        L.assign(mix(L, vec3(lumL).mul(vec3(0.94, 1, 1.07)), W.overcast.mul(0.72)).mul(mix(1, smoothstep(0.3, 0.68, belly.r.mul(0.7).add(belly.a.mul(0.3))).mul(1.15).add(0.42), W.overcast.mul(0.72).add(W.storm.mul(0.25)).min(1))));
        const cover = T.oneMinus(); L.assign(mix(sky.mul(cover), L, haze)); T.assign(T);
        out.assign(vec4(L, T));
      });
      // reproject through the mean cloud point
      const r = select(march, back(tMean), rest).toVar(), h = this.hist.sample(r.xy).level(0);
      return select(march, select(r.z.greaterThan(0.5), mix(h, out, 0.24), out), h);
    })();
  }

  update(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, w: number, h: number, jump: boolean) {
    const cw = Math.max(16, Math.round(w * this.scale)), ch = Math.max(16, Math.round(h * this.scale));
    if (this.a.width !== cw || this.a.height !== ch) { this.a.setSize(cw, ch); this.b.setSize(cw, ch); jump = true; }
    this.rotOnly.copy(camera.matrixWorldInverse).setPosition(0, 0, 0); this.curRotVP.multiplyMatrices(camera.projectionMatrix, this.rotOnly);
    this.invVP.value.copy(this.curRotVP).invert(); this.reset.value = jump ? 1 : 0;
    this.hist.value = this.a.texture; const i = this.tick++ % 16; this.jitter.value.set((((i * 0.7548777) % 1) - 0.5) / cw, (((i * 0.5698403) % 1) - 0.5) / ch);
    const prev = renderer.getRenderTarget(); renderer.setRenderTarget(this.b); this.quad.render(renderer); renderer.setRenderTarget(prev);
    [this.a, this.b] = [this.b, this.a]; this.node.value = this.a.texture;
    this.prevRotVP.value.copy(this.curRotVP); this.prevPos.value.copy(camera.position); this.prevDip.value = U.camDip.value;
  }
}
void cross;
