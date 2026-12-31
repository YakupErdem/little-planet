/**
 * Standing water, shaded in the frame graph after the opaque scene: a pixel is wet when its surface lies below the
 * water level of its hollow, whatever it belongs to, so stems, tyres and boots stand in the puddle by themselves.
 * The surface is a sphere around the planet's centre at the hollow's level; reflections come from the screen where it
 * has them and from the sky model where it does not.
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { U, W } from '../core/uniforms.ts';
import { ambientAt, hash31, noise3c, PLANET_RADIUS as R, pondDepth, skyRadiance, sunColorAt, surfaceA } from '../core/shaderLib.ts';
import { cloudGlimpse } from '../sky/Clouds.ts';
const { Fn, If, Loop, Break, vec2, vec3, vec4, float, floor, fract, sin, exp, mix, smoothstep, clamp, max, dot, sqrt, normalize, length, reflect, step, uniformArray, select, int } = TSL;

const RINGS = 10, ring = Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, 0, -99)), force = Array.from({ length: RINGS }, () => 0), uRing = uniformArray(ring), uForce = uniformArray(force); let head = 0;
/** Something struck the water at `p` (boot, tyre, stone). */
export function disturb(p: THREE.Vector3, strength: number) { ring[head]!.set(p.x, p.y, p.z, U.time.value as number); (uForce as N).array[head] = strength; head = (head + 1) % RINGS; }

const rainRings = (P: N, s: number, rate: number, seed: number): N => {
  const c = floor(P.div(s)), h = hash31(c.add(seed)).toVar(), beat = U.time.mul(rate).add(h.x.mul(7.7)), life = fract(beat).toVar(), h2 = hash31(c.add(floor(beat).mul(1.7)).add(seed * 2)).toVar();
  const ctr = c.add(h2.mul(0.36).add(0.32)).mul(s), d = P.sub(normalize(ctr).mul(length(P))).toVar(), r = length(d).toVar(), q = r.sub(life.mul(s * 0.42)).div(0.0085);
  return d.div(max(r, 1e-3)).mul(sin(q.mul(2.2)).mul(exp(q.mul(q).negate()))).mul(life.oneMinus().mul(step(h2.y, W.rain.mul(0.85).add(0.1)))).mul(smoothstep(0, 0.03, W.rain));
};
/** Tangential slope of the water surface: drops, wading and wind, added up so that crossing waves interfere. */
const ripples = /*@__PURE__*/ Fn(([P, up]: N) => {
  const s = vec3(0).toVar();
  If(W.rain.greaterThan(0.01), () => { s.addAssign(rainRings(P, 0.13, 1.5, 3).add(rainRings(P, 0.17, 1.15, 11)).add(rainRings(P, 0.09, 1.9, 23)).mul(0.34)); });
  Loop({ start: int(0), end: int(RINGS), type: 'int' }, ({ i }: N) => {
    const e = uRing.element(i), age = U.time.sub(e.w).toVar();
    If(age.lessThan(3.2), () => { const d = P.sub(e.xyz), r = length(d).toVar(), x = r.sub(age.mul(0.36)).toVar(), env = exp(x.mul(x).mul(-150)).mul(exp(age.mul(-1.25))).mul(smoothstep(0, 0.12, age)); s.addAssign(d.div(max(r, 0.01)).mul(sin(x.mul(95)).mul(env).mul(uForce.element(i)))); });
  });
  const n = noise3c(P.mul(2.3).add(W.windDrift.mul(0.05))).xyz.add(noise3c(P.mul(5.1).sub(W.windDrift.mul(0.08))).xyz).sub(1); s.addAssign(n.mul(U.wind.mul(0.028)));
  return s.sub(up.mul(dot(s, up)));
});

/** `at(uv)`: world position behind a pixel, `far(uv)`: is sky, `col(uv)`: scene colour. Returns the new colour. */
export function shadePuddles(c: N, wp: N, isSky: N, at: (uv: N) => N, far: (uv: N) => N, col: (uv: N) => N, sunVisible: (p: N) => N, steps: number): N {
  return Fn(() => {
    const out = vec3(c).toVar();
    If(W.puddle.greaterThan(0.02).and(isSky.not()), () => {
      const dir = normalize(wp).toVar(), pd = pondDepth(dir).toVar(), level = surfaceA(dir).x.add(R).add(pd).toVar();
      If(pd.greaterThan(0.0005).and(length(wp).lessThan(level.add(0.003))), () => {
        const ray = wp.sub(U.camPos), rd = normalize(ray).toVar(), b = dot(U.camPos, rd), disc = b.mul(b).sub(dot(U.camPos, U.camPos)).add(level.mul(level)), t = b.negate().sub(sqrt(max(disc, 0))), P = U.camPos.add(rd.mul(clamp(t, 0, length(ray)))).toVar(), up = normalize(P).toVar();
        const n = normalize(up.add(ripples(P, up).mul(smoothstep(0.0005, 0.012, pd)))).toVar(), rf = reflect(rd, n).toVar(); rf.addAssign(up.mul(max(dot(rf, up).negate().add(0.02), 0))); rf.assign(normalize(rf));
        const cosv = clamp(dot(rd, n).negate(), 0.02, 1), F = float(0.03).add(float(0.97).mul(cosv.oneMinus().pow(4.2)));
        const sun = sunVisible(P).mul(W.sunAtt).mul(U.keyIsMoon.oneMinus()).toVar(), sc = sunColorAt(P).toVar(), irr = ambientAt(P, up).add(sc.mul(sun).mul(max(dot(up, U.sunDir), 0)));
        // stirred-up soil: clear over the edge, opaque where it is deep
        const path = length(wp.sub(P)).add(pd.mul(0.6)), thick = exp(path.mul(-17)).oneMinus(), mud = vec3(0.075, 0.064, 0.043).mul(irr).div(Math.PI);
        const body = mix(out.mul(vec3(0.62, 0.6, 0.57)), mud, thick.mul(0.8));
        const sky = skyRadiance(rf, up, float(0.2)).toVar(), cg = cloudGlimpse(rf, up).toVar(); sky.assign(mix(sky, ambientAt(up.mul(R), up).div(Math.PI).mul(mix(1.7, 0.75, W.overcast)).add(sc.mul(W.sunAtt).mul(0.045)), cg)); const mir = sky.toVar();
        // screen-space march, steps growing with distance
        const s = float(0.05).toVar(), hit = float(0).toVar(), luv = vec2(0.5).toVar();
        Loop({ start: int(0), end: int(steps), type: 'int' }, () => {
          const q = P.add(rf.mul(s)), cl = U.viewProj.mul(vec4(q, 1)).toVar(); If(cl.w.lessThan(0.02), () => { Break(); });
          const uv = vec2(cl.x.div(cl.w).mul(0.5).add(0.5), cl.y.div(cl.w).mul(-0.5).add(0.5)).toVar(); If(uv.x.lessThan(0).or(uv.x.greaterThan(1)).or(uv.y.lessThan(0)).or(uv.y.greaterThan(1)), () => { Break(); });
          luv.assign(uv); const seen = length(at(uv).sub(U.camPos)), here = length(q.sub(U.camPos)), gap = here.sub(seen);
          If(far(uv).not().and(gap.greaterThan(0.01)).and(gap.lessThan(s.mul(0.55).add(0.12))), () => { hit.assign(1); Break(); }); s.mulAssign(1.42);
        });
        const e = luv.sub(0.5).abs(), border = smoothstep(0.5, 0.42, max(e.x, e.y)); mir.assign(mix(sky, col(luv).min(vec3(9)), hit.or(far(luv)).select(border, 0)));
        const h = normalize(U.sunDir.sub(rd)), nh = max(dot(n, h), 0), a2 = float(0.0035), D = a2.div(nh.mul(nh).mul(a2.sub(1)).add(1).pow(2).mul(Math.PI));
        out.assign(mix(out, mix(body, mir, F).add(sc.mul(sun).mul(D.mul(F).mul(0.25)).min(vec3(60))), smoothstep(0.0005, 0.005, pd)));
      });
    });
    return out;
  })();
}

/** Primary and faint secondary bow around the point opposite the sun, as thick as the lit rain in front of the scenery. */
export const rainbow = /*@__PURE__*/ Fn(([rd, dist]: N) => {
  const a = TSL.acos(clamp(dot(rd, U.sunDir.negate()), -1, 1)).mul(180 / Math.PI).toVar(), up = U.camUp;
  const band = (x: N, m: number, w: number) => exp(x.sub(m).div(w).pow(2).negate());
  const bow = vec3(band(a, 42.1, 0.75), band(a, 41.35, 0.7), band(a, 40.55, 0.75)).add(vec3(0.16, 0, 0.2).mul(band(a, 39.9, 0.5))), second = vec3(band(a, 50.4, 1), band(a, 51.4, 1), band(a, 52.5, 1.1)).mul(0.26);
  const inside = smoothstep(42, 38, a).mul(0.035); // the sky is a little brighter within
  const lit = max(sunColorAt(U.camPos), sunColorAt(U.camPos.add(rd.mul(9)))), patchy = noise3c(rd.mul(0.55).add(0.2)).r.mul(1.1).add(0.35).clamp(0, 1);
  return bow.add(second).add(inside).mul(lit).mul(W.rainbow).mul(patchy).mul(exp(dist.mul(-0.05)).oneMinus()).mul(smoothstep(-0.32, -0.12, dot(rd, up))).mul(0.032);
});
void fract; void select;
