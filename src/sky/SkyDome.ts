/** Background: scattering tables, sun and moon discs, stars and the volumetric cloud layer. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { U, W } from '../core/uniforms.ts';
import { hash31, noise3c, skyRadiance, sunColorAt, sunElevEff } from '../core/shaderLib.ts';
import type { Clouds } from './Clouds.ts';
const { Fn, If, vec3, vec4, float, normalize, dot, mix, smoothstep, floor, fract, max, abs, sqrt, exp, sin, screenUV, positionLocal, mrt, varying, cross } = TSL;

export function createSkyDome(clouds: Clouds): THREE.Mesh {
  const m = new THREE.MeshBasicNodeMaterial(); m.name = 'sky'; m.side = THREE.BackSide; m.depthWrite = false; m.fog = false;
  const vDir = varying(positionLocal);
  m.positionNode = positionLocal;
  m.colorNode = Fn(() => {
    const d = normalize(vDir).toVar(), sky = skyRadiance(d, U.camUp, U.camDip).toVar();
    const e = sunElevEff(U.camUp), nightK = smoothstep(-0.02, -0.24, e).toVar();
    // dusk: ozone violet overhead, rose band above the sun and over the earth's shadow opposite
    If(W.afterglow.greaterThan(0.01), () => {
      const lum = dot(sky, vec3(0.2126, 0.7152, 0.0722)), h = dot(d, U.camUp), low = smoothstep(0.34, 0.04, e).mul(smoothstep(-0.62, -0.3, e)).mul(W.afterglow).mul(W.overcast.mul(-0.85).add(1)).toVar(), toSun = dot(d, U.sunDir).mul(0.5).add(0.5);
      const blue = smoothstep(-0.02, -0.2, e).toVar(), violet = mix( vec3(0.6, 0.62, 1.5), vec3(0.42, 0.7, 1.75), blue), rose = mix(vec3(1.42, 0.7, 0.98), vec3(0.98, 0.72, 1.35), blue), hi = smoothstep(0.05, 0.6, h), mid = exp(h.sub(0.3).mul(3.6).pow(2).negate());
      sky.assign(mix(sky, vec3(lum).mul(violet), hi.mul(0.9).mul(low))); sky.assign(mix(sky, vec3(lum).mul(rose).mul(1.12), mid.mul(low).mul(mix(0.62, 0.36, toSun))));
    });
    // blue hour: the whole dome turns blue, the last warmth is a low band where the sun went down
    If(W.afterglow.greaterThan(0.01).and(e.lessThan(-0.06)), () => {
      const k = smoothstep(-0.06, -0.2, e).mul(W.afterglow).mul(W.overcast.mul(-0.85).add(1)), lum = dot(sky, vec3(0.2126, 0.7152, 0.0722)), hh = dot(d, U.camUp).add(sin(U.camDip)).max(0), toSun = dot(d, U.sunDir).mul(0.5).add(0.5);
      const side = smoothstep(0.5, 0.95, toSun), pale = exp(hh.mul(-3.4)).mul(side), warm = exp(hh.mul(hh).mul(-34)).mul(side), tone = mix(mix(vec3(0.38, 0.7, 1.85), vec3(0.62, 0.93, 1.32), pale), vec3(1.5, 0.87, 0.55), warm); sky.assign(mix(sky, vec3(lum).mul(tone).mul(mix(1, 0.42, smoothstep(0.62, 0.98, toSun))), k.mul(0.95))); sky.addAssign(vec3(0.13, 0.25, 0.6).mul(exp(hh.mul(-1.1)).mul(0.7).add(0.3)).mul(side.mul(0.6).add(0.4)).mul(W.dusk.mul(0.05)));
    });
    // stars: hashed cells on a sphere of directions, magnitude distribution skewed to faint
    const star = (scale: number, thr: number) => { const q = d.mul(scale), c = floor(q), r = hash31(c), f = fract(q).sub(r.mul(0.6).add(0.2)), g = exp(dot(f, f).mul(-1.05e6 / (scale * scale))); const mag = smoothstep(thr, 1, r.z).pow(5).mul(1.6).add(smoothstep(thr, 1, r.z).mul(0.05)); return mix(vec3(1, 0.82, 0.66), vec3(0.72, 0.84, 1), r.x).mul(g.mul(mag)).mul(sin(U.time.mul(r.y.mul(5).add(2)).add(r.x.mul(40))).mul(0.18).add(0.9)); };
    If(nightK.greaterThan(0.004), () => {
      const horizonK = smoothstep(-0.28, 0.35, dot(d, U.camUp)), ax = normalize(vec3(0.5, 0.42, -0.76)), band = exp(dot(d, ax).pow(2).mul(-26)), m1 = noise3c(d.mul(0.42)), m2 = noise3c(d.mul(1.3).add(m1.xyz.mul(0.12))), m3 = noise3c(d.mul(4.7).add(m2.xyz.mul(0.1))), rift = smoothstep(0.0, 0.07, abs(dot(d, ax).add(m1.r.sub(0.5).mul(0.22)))).mul(0.6).add(0.4), mw = m1.r.mul(0.4).add(m2.r.mul(0.38)).add(m3.r.mul(0.22)).mul(rift);
      const cl = clouds.node.sample(screenUV).level(0).a; // even thin cloud puts out the faint ones
      sky.addAssign(star(110, 0.78).mul(0.05).add(star(170, 0.6).mul(0.03)).mul(cl.pow(5)).add(vec3(0.5, 0.56, 0.72).mul(band.mul(smoothstep(0.22, 0.72, mw)).mul(0.012))).mul(nightK.mul(horizonK)).mul(0.5));
    });
    // sun disc with limb darkening; 0.53 degrees across
    const cs = dot(d, U.sunDir), r = sqrt(max(float(1).sub(cs.mul(cs)), 0)).div(0.0052), disc = smoothstep(1.05, 0.95, r).mul(cs.greaterThan(0)), limb = float(1).sub(float(0.55).mul(float(1).sub(sqrt(max(float(1).sub(r.mul(r)), 0)))));
    const sunC = sunColorAt(U.camPos).mul(W.sunAtt.mul(W.sunAtt)); // a closed deck hides the disc
    sky.addAssign(sunC.mul(disc.mul(limb).mul(210).add(exp(r.mul(-0.5)).mul(22)).add(exp(r.mul(-0.12)).mul(0.6)).add(exp(r.mul(-0.03)).mul(0.035)).mul(smoothstep(-0.2, 0.2, cs)))); // aureole
    // moon: slightly enlarged, maria and earthshine-free full phase
    const cm = dot(d, U.moonDir), mr = sqrt(max(float(1).sub(cm.mul(cm)), 0)).div(0.0105), md = smoothstep(1.03, 0.97, mr).mul(cm.greaterThan(0)), mt = normalize(cross(U.moonDir, vec3(0, 0, 1)));
    const mc = noise3c(vec3(dot(d, mt), dot(d, cross(U.moonDir, mt)), 0.3).mul(17)), alb = smoothstep(0.35, 0.62, mc.r).mul(0.5).add(0.5).mul(mc.b.mul(0.2).add(0.9));
    sky.assign(mix(sky, vec3(1, 0.96, 0.88).mul(alb).mul(U.moonE.mul(4.2)).add(sky.mul(0.4)), md));
    sky.addAssign(vec3(0.6, 0.75, 1).mul(exp(mr.mul(-0.16)).mul(0.011)).mul(nightK));
    const tx = TSL.vec2(0.55).div(TSL.vec2(clouds.node.size(0))), tap = (x: number, y: number): N => clouds.node.sample(screenUV.add(tx.mul(TSL.vec2(x, y)))).level(0), c = tap(1, 1).add(tap(-1, 1)).add(tap(1, -1)).add(tap(-1, -1)).mul(0.25);
    void abs;
    return vec4(sky.mul(c.a).add(c.rgb), 1);
  })();
  const far = (vp: N) => { const p = vp.mul(vec4(U.camPos.add(normalize(vDir).mul(1000)), 1)); return p.xy.div(p.w); };
  m.mrtNode = mrt({ velocity: far(U.viewProj).sub(far(U.prevViewProj)) });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(120, 3), m);
  mesh.frustumCulled = false; mesh.renderOrder = 1000; mesh.name = 'sky';
  mesh.onBeforeRender = (_r, _s, cam) => { void cam; };
  return mesh;
}
