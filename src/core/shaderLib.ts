/** TSL building blocks shared across systems. */
import { baked } from './baked.ts';
import { CUT_SIZE, HORIZON_DIP, OCT_GUTTER, PLANET_RADIUS, SURFACE_SIZE } from './constants.ts';
import { TSL, type N } from './tsl.ts';
import { U, W } from './uniforms.ts';
import { IRR_DIM, MIE_G, SKY_DIM, SUN_U0, TRANS_DIM } from '../sky/atmosphereModel.dims.ts';
const { Fn, vec2, vec3, vec4, float, texture, texture3D, normalize, dot, cross, abs, sign, sqrt, asin, acos, max, clamp, mix, smoothstep, select, sin, cos, fract, step } = TSL;

// ---- noise ---------------------------------------------------------------------------------
/** Tileable baked noise, period 1. R fbm(4 oct, freq 4), G worley F1 (freq 7), B fine perlin (16), A perlin (8). All ~0..1, mean .5 */
export const noise3 = (p: N): N => texture3D(baked.noise3, p, float(0));
/** The same field from a table an eighth the size: for wind, clouds, haze, vertex work and anything without relief. */
export const noise3c = (p: N): N => texture3D(baked.noise3c, p, float(0));
export const hash11 = /*@__PURE__*/ Fn(([p]: N) => { const a = fract(p.mul(0.1031)).toVar(); a.mulAssign(a.add(33.33)); a.mulAssign(a.add(a)); return fract(a); });
export const hash31 = /*@__PURE__*/ Fn(([p]: N) => { const a = fract(vec3(p).mul(vec3(0.1031, 0.103, 0.0973))).toVar(); a.addAssign(dot(a, a.yzx.add(33.33))); return fract(a.xxy.add(a.yzz).mul(a.zyx)); });
export const hash12 = /*@__PURE__*/ Fn(([p]: N) => { const a = fract(vec3(p.xyx).mul(0.1031)).toVar(); a.addAssign(dot(a, a.yzx.add(33.33))); return fract(a.x.add(a.y).mul(a.z)); });

// ---- octahedral surface maps ---------------------------------------------------------------
/** Unit direction -> guttered octahedral uv. Linear filtering across the fold is exact enough to be seamless. */
export const octUv = (dir: N, size: number): N => {
  const f = Fn(([d]: N) => {
    const s = d.div(abs(d.x).add(abs(d.y)).add(abs(d.z))).toVar();
    const sg = vec2(select(s.x.greaterThanEqual(0), 1, -1), select(s.z.greaterThanEqual(0), 1, -1));
    const lower = vec2(float(1).sub(abs(s.z)), float(1).sub(abs(s.x))).mul(sg);
    const uv = select(s.y.lessThan(0), lower, s.xz);
    return uv.mul(0.5).add(0.5).mul((size - 2 * OCT_GUTTER) / size).add(OCT_GUTTER / size);
  });
  return f(dir);
};
/** Guttered octahedral uv -> unit direction. */
export const octDir = (uv: N, size: number): N => {
  const f = Fn(([q]: N) => {
    const p = q.sub(OCT_GUTTER / size).div((size - 2 * OCT_GUTTER) / size).mul(2).sub(1).toVar();
    const ox = abs(p.x).greaterThan(1), sx = sign(p.x);
    p.assign(select(ox, vec2(sx.mul(2).sub(p.x), p.y.negate()), p));
    const oy = abs(p.y).greaterThan(1), sy = sign(p.y);
    p.assign(select(oy, vec2(p.x.negate(), sy.mul(2).sub(p.y)), p));
    const y = float(1).sub(abs(p.x)).sub(abs(p.y)).toVar();
    const sg = vec2(select(p.x.greaterThanEqual(0), 1, -1), select(p.y.greaterThanEqual(0), 1, -1));
    const low = vec2(float(1).sub(abs(p.y)), float(1).sub(abs(p.x))).mul(sg);
    const xz = select(y.lessThan(0), low, p);
    return normalize(vec3(xz.x, y, xz.y));
  });
  return f(uv);
};
/** x height (m), y grass length factor, z density, w moisture. */
export const surfaceA = (dir: N): N => texture(baked.surfA, octUv(dir, SURFACE_SIZE)).level(0);
/** x soil, y dryness, z path, w bloom. */
export const surfaceB = (dir: N): N => texture(baked.surfB, octUv(dir, SURFACE_SIZE)).level(0);
/** Depth of standing water in metres, negative on the banks. */
export const pondDepth = (dir: N): N => { const p = texture(baked.pond, octUv(dir, SURFACE_SIZE)).level(0); return W.puddle.sub(p.x).mul(p.y); };
export { CUT_SIZE };

// ---- position-dependent sun, sky and ambient -------------------------------------------------
const HALF_PI = Math.PI / 2;
export const sunElevEff = (up: N): N => asin(clamp(dot(up, U.sunDir), -1, 1)).add(HORIZON_DIP).mul(HALF_PI / (HALF_PI + HORIZON_DIP));
const sunU = (e: N): N => clamp(sign(e).mul(sqrt(abs(e).div(HALF_PI))).add(SUN_U0).div(1 + SUN_U0), 0, 1);
const tc = (x: N, n: number): N => x.mul((n - 1) / n).add(0.5 / n);

/** Direct sun illuminance colour at a world position on or above the planet. */
export const sunColorAt = (pos: N): N => texture(baked.trans, vec2(tc(sunU(sunElevEff(normalize(pos))), TRANS_DIM), 0.5)).level(0).rgb.mul(U.sunE);

const azCos = (d: N, up: N, s: N): N => {
  const a = d.sub(up.mul(dot(d, up))), b = s.sub(up.mul(dot(s, up)));
  return dot(a, b).div(max(sqrt(dot(a, a).mul(dot(b, b))), 1e-4)).clamp(-1, 1);
};
const MOON_TINT = [0.62, 0.78, 1] as const;

/** Irradiance (sky + bounced ground light) on a surface at `pos` with world normal `n`. */
export const ambientAt = /*@__PURE__*/ Fn(([pos, n]: N) => {
  const up = normalize(pos), e = sunElevEff(up);
  // A few metres beyond the terminator the ground still faces the bright sky the viewer sees above it. Part of that light reaches it.
  const lit = e.add(max(sunElevEff(normalize(U.camPos)).sub(e), 0).mul(smoothstep(0.06, -0.12, e)).mul(0.5)).add(W.overcast.mul(0.16).mul(smoothstep(0.1, -0.1, e)).mul(smoothstep(-0.9, -0.3, e))); // a closed deck passes daylight sideways, past the terminator
  const uvw = vec3(tc(acos(azCos(n, up, U.sunDir)).div(Math.PI), IRR_DIM.az), tc(dot(n, up).mul(0.5).add(0.5), IRR_DIM.n), tc(sunU(lit), IRR_DIM.sun));
  const raw = texture3D(baked.irr, uvw, float(0)).rgb.mul(U.sunE);
  // light that has bounced between sunlit surfaces before it reaches the shade: brighter and closer to white than the bare sky
  const day = mix(vec3(dot(raw, vec3(0.2126, 0.7152, 0.0722))).mul(vec3(1.04, 1, 0.95)), raw, 0.66).mul(1.16);
  const nightK = smoothstep(0.02, -0.3, e), moonUp = smoothstep(-0.2, 0.5, dot(up, U.moonDir));
  const night = vec3(...MOON_TINT).mul(dot(n, up).mul(0.35).add(0.65)).mul(nightK.mul(moonUp.mul(0.75).add(0.25))).mul(U.moonE.mul(0.16));
  // under a closed deck the light comes evenly from above, without the blue of the open sky
  const l = dot(raw, vec3(0.2126, 0.7152, 0.0722)), grey = mix(vec3(l).mul(vec3(0.93, 1, 1.07)), raw, 0.22).mul(dot(n, up).mul(0.42).add(0.72));
  const flash = vec3(0.72, 0.82, 1).mul(W.flash.mul(dot(n, W.flashDir).mul(0.45).add(0.75).max(0.2)));
  const dusk = vec3(0.36, 0.56, 1.15).mul(dot(n, up).mul(0.42).add(0.58)).mul(W.dusk.mul(0.042));
  return mix(day, grey, W.overcast).add(night.mul(W.overcast.mul(0.35).add(1))).add(dusk).mul(W.ambient).add(flash);
});

/** Sky radiance (no sun disc, no clouds) in direction `d` for an observer whose local up is `up`. */
export const skyRadiance = /*@__PURE__*/ Fn(([d, up, dip]: N) => {
  const e = sunElevEff(up), v = clamp(asin(clamp(dot(d, up), -1, 1)).add(dip).div(dip.add(HALF_PI)), 0, 1);
  const uvw = vec3(tc(acos(azCos(d, up, U.sunDir)).div(Math.PI), SKY_DIM.az), tc(sqrt(v), SKY_DIM.view), tc(sunU(e), SKY_DIM.sun));
  const ray = texture3D(baked.skyRay, uvw, float(0)).rgb, mie = texture3D(baked.skyMie, uvw, float(0)).rgb;
  const c = dot(d, U.sunDir), g = MIE_G;
  const ph = float((3 / (8 * Math.PI)) * (1 - g * g) / (2 + g * g)).mul(c.mul(c).add(1)).div(float(1 + g * g).sub(c.mul(2 * g)).pow(1.5));
  const nightK = smoothstep(0.02, -0.3, e), cm = max(dot(d, U.moonDir), 0);
  const night = mix(vec3(0.3, 0.42, 0.72), vec3(0.1, 0.17, 0.4), sqrt(v)).mul(nightK).mul(cm.pow(24).mul(1.4).add(cm.pow(3).mul(0.5)).add(0.55)).mul(U.moonE.mul(0.075));
  // blue hour: with the sun gone the high sky is lit through a long ozone path, which removes red and green
  const ozone = mix(vec3(1), vec3(0.3, 0.62, 1.1), smoothstep(-0.02, -0.12, e).mul(smoothstep(0.03, 0.32, v)));
  const clear = ray.mul(ozone).add(mie.mul(ph).mul(ozone)).mul(U.sunE).add(night).toVar();
  // closed deck: brighter overhead than at the horizon, keeps a trace of the colour behind it
  const l = dot(clear.min(vec3(6)), vec3(0.2126, 0.7152, 0.0722)), veil = mix(vec3(l).mul(vec3(0.9, 0.99, 1.1)), clear.min(vec3(6)), 0.3).mul(max(dot(d, up), 0).mul(0.35).add(0.75));
  return mix(clear, veil, W.overcast).mul(mix(1, W.ambient, W.overcast)).add(vec3(0.6, 0.72, 1).mul(W.flash.mul(0.22)));
});

// ---- wind ------------------------------------------------------------------------------------
/**
 * Coherent wind at a world position: xyz tangential direction * strength (0..~1.6), w gust amount 0..1.
 * Gust fronts travel along the flow; all vegetation, cloth, pollen and audio use this same field.
 */
export const windAt = /*@__PURE__*/ Fn(([pos]: N) => {
  const up = normalize(pos);
  const base = cross(W.windAxis, up).toVar(), run = cross(W.windDrift, up).toVar();
  const n1 = noise3c(pos.mul(0.021).sub(run.mul(0.034)).add(vec3(0, U.time.mul(0.004), 0)));
  const n2 = noise3c(pos.mul(0.083).sub(run.mul(0.11)));
  const gust = smoothstep(0.42, 0.72, n1.r).mul(0.75).add(n2.r.sub(0.5).mul(0.7)).add(0.22).clamp(0, 1.3);
  const side = cross(up, base).mul(n2.a.sub(0.5).mul(1.1));
  return vec4(base.add(side).mul(gust).mul(U.wind), gust);
});

export const rotateAround = /*@__PURE__*/ Fn(([v, axis, ang]: N) => { const c = cos(ang), s = sin(ang); return v.mul(c).add(cross(axis, v).mul(s)).add(axis.mul(dot(axis, v)).mul(float(1).sub(c))); });
export { PLANET_RADIUS, step, normalize, vec4 };

/** View-space normal perturbed by a procedural height (metres), using screen derivatives. Assign to material.normalNode. */
export const bumpNormal = /*@__PURE__*/ Fn(([h]: N) => {
  const { positionView, normalView } = TSL;
  const px = positionView.dFdx(), py = positionView.dFdy(), n = normalView;
  const r1 = cross(py, n), r2 = cross(n, px), det = dot(px, r1).mul(TSL.faceDirection);
  const g = sign(det).mul(h.dFdx().mul(r1).add(h.dFdy().mul(r2)));
  // slopes steeper than a pixel can show turn into blocks: roll them off
  const s = g.length().div(max(abs(det), 1e-12));
  return normalize(abs(det).mul(n).sub(g.div(s.mul(s).mul(0.35).add(1).sqrt())));
});
