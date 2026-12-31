/**
 * Weathered timber, optionally painted. One solid shader for clapboards, posts, floors, furniture and fences.
 *
 * Geometry contract: uv in metres, uv.y ALONG the grain, uv.x across. aux = x edge wear, y dirt, z per-plank random,
 * w extra paint loss (fraction 0..0.99); floor(w) selects an alternative paint from `altPaints` (0 = `paint`).
 * positionLocal.y is taken as height above ground for damp and splash marks (disable with `ground: false`).
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { U } from '../core/uniforms.ts';
import { bumpNormal, hash11, hash12, noise3 } from '../core/shaderLib.ts';
const { uv, attribute, float, vec2, vec3, mix, smoothstep, abs, sqrt, sin, exp, clamp, dot, floor, fract, max, fwidth, select, positionLocal, normalLocal, normalWorldGeometry, step } = TSL;

const gauss = (v: N): N => exp(v.mul(v).negate());

export interface WoodOptions {
  /** Linear RGB paint colour, null for unpainted. */
  paint?: [number, number, number] | null;
  /** Linear RGB of the timber below the weathering. */
  bare?: [number, number, number];
  /** 0 fresh .. 1 fully silvered. */
  weathering?: number;
  /** 0..1 paint remaining */
  paintLeft?: number;
  seed?: number;
  /** Extra paints addressed by floor(aux.w) = 1, 2, .. */
  altPaints?: [number, number, number][];
  /** Nail heads with rust: spacing along the grain, inset from uv.x = 0, and whether rust runs toward uv.x = 0. */
  nails?: { pitch: number; inset: number; run?: boolean } | false;
  /** Damp and moss near local y = 0. */
  ground?: boolean;
  /** 0..1 overall amount of moss and algae. */
  moss?: number;
}

export function createWoodMaterial(opts: WoodOptions): THREE.MeshStandardNodeMaterial {
  const { paint = null, bare = [0.3, 0.2, 0.115], weathering = 0.8, paintLeft = 0.7, seed = 1, altPaints = [], nails = { pitch: 0.41, inset: 0.022, run: false }, ground = true, moss = 0.5 } = opts;
  const m = new THREE.MeshStandardNodeMaterial();
  const aux: N = attribute('aux', 'vec4'), P: N = positionLocal;
  const x: N = uv().x, y: N = uv().y, edge: N = aux.x, dirt: N = aux.y, rnd: N = aux.z, wSel: N = floor(aux.w.add(0.004)), loss: N = aux.w.sub(wSel).max(0);
  const fx: N = fwidth(uv().x).toVar(), fine: N = smoothstep(0.0022, 0.0006, fx).toVar(), mid: N = smoothstep(0.009, 0.002, fx).toVar();
  const z0: N = rnd.mul(5.7).add(seed * 0.371), r2: N = hash11(rnd.mul(311.7).add(seed)).toVar();

  // timber structure
  const n1: N = noise3(vec3(x.mul(3), y.mul(0.35), z0)).toVar();
  const xw: N = x.add(n1.a.sub(0.5).mul(0.014)).toVar();
  const g1: N = noise3(vec3(xw.mul(22), y.mul(0.9), z0.add(0.31))).toVar();
  const g2: N = noise3(vec3(xw.mul(8), y.mul(0.2), z0.add(0.77))).toVar();
  // knots: at most one per cell of 0.16 x 0.6 m, never near the cell border
  const kc: N = vec2(x.div(0.16).add(r2.mul(17)), y.div(0.6).add(rnd.mul(43))), ki: N = floor(kc), kh: N = hash12(ki.add(seed * 3.1)), kh2: N = hash12(ki.add(41.7));
  const kp: N = fract(kc).sub(vec2(kh2.mul(0.4).add(0.3), kh.mul(5).fract().mul(0.4).add(0.3))).mul(vec2(0.16, 0.6));
  const kr: N = kh2.mul(0.008).add(0.0055), kd: N = kp.mul(vec2(1, 0.6)).length().add(g1.r.sub(0.5).mul(0.004)), has: N = step(kh, 0.3);
  const knot: N = smoothstep(kr.mul(1.15), kr.mul(0.8), kd).mul(has).toVar(), kHalo: N = gauss(kd.div(kr.mul(2.1))).mul(has).toVar();
  // flat-sawn growth rings: slicing a wandering cone gives cathedral figure
  const depth: N = n1.r.mul(0.085).add(0.004), xc: N = xw.sub(r2.sub(0.3).mul(0.1));
  const rr: N = sqrt(xc.mul(xc).add(depth.mul(depth))).add(kHalo.mul(0.016)).add(g1.a.sub(0.5).mul(0.0011));
  const ring: N = sin(rr.mul(Math.PI * 2 / 0.0052)).mul(0.5).add(0.5).pow(2.2).toVar(), ringK: N = smoothstep(0.0019, 0.0006, fx);
  const late: N = mix(float(0.36), ring, ringK).toVar();
  // drying checks: long hairlines that open where the board has weathered most
  const ck: N = abs(g2.a.sub(0.5)), crackM: N = smoothstep(0.5, 0.66, g2.r.add(r2.sub(0.5).mul(0.2)));
  const cw: N = fx.mul(40).add(0.016), crack: N = smoothstep(cw, cw.mul(0.2), ck).mul(crackM).mul(mid).mul(clamp(float(0.03).div(cw), 0, 1)).toVar(); // hairlines widen and fade with distance instead of aliasing

  // surroundings
  const up: N = normalLocal.y, h: N = ground ? P.y : float(3), shade: N = smoothstep(0.25, -0.45, dot(normalWorldGeometry, U.sunDir));
  const broad: N = noise3(P.mul(0.62).add(seed * 0.13)).toVar(), run: N = noise3(vec3(P.x.add(P.z).mul(3.1), P.y.mul(0.22), P.z.sub(P.x).mul(0.9))).toVar();
  const damp: N = smoothstep(0.42, 0.0, h.add(broad.r.sub(0.5).mul(0.55))).toVar();

  const silver: N = mix(vec3(0.33, 0.315, 0.285), vec3(0.235, 0.215, 0.185), r2);
  let wood: N = mix(vec3(...bare).mul(rnd.mul(0.35).add(0.85)), silver, clamp(float(weathering).mul(n1.a.sub(0.5).mul(0.9).add(1)).sub(kHalo.mul(0.3)), 0, 1));
  wood = wood.mul(rnd.mul(0.42).add(0.8)).mul(g1.r.sub(0.5).mul(1.05).mul(mid).add(1)).mul(g1.b.sub(0.5).mul(0.7).mul(fine).add(1)).mul(n1.r.sub(0.5).mul(0.8).add(1));
  wood = wood.mul(mix(vec3(1.1, 1.1, 1.1), vec3(0.62, 0.55, 0.47), late));
  wood = wood.mul(smoothstep(0.2, 0.95, up).mul(0.3 * weathering).add(1)).mul(edge.mul(0.16).add(1)); // sun-bleached tops, polished arrises
  wood = mix(wood, vec3(0.075, 0.045, 0.026), knot.mul(0.72));
  wood = mix(wood, wood.mul(0.16), crack.mul(0.85));

  let col: N = wood, rough: N = float(0.87).sub(edge.mul(0.12)).add(g1.r.sub(0.5).mul(0.12));
  let height: N = late.mul(0.00022).mul(ringK).add(g1.r.mul(0.0011).mul(mid)).add(g1.b.mul(0.00035).mul(fine)).sub(crack.mul(0.0016)).sub(knot.mul(0.0004));

  if (paint) {
    const f: N = noise3(vec3(x.mul(4.4).add(g1.r.mul(0.03)), y.mul(1.9), z0.add(0.53))).toVar();
    let base: N = vec3(...paint);
    altPaints.forEach((c, i) => { base = select(wSel.greaterThan(i + 0.5), vec3(...c), base); });
    // what makes paint let go: sun, splash, arrises, open checks, end grain, and boards that were poorly primed
    // two sizes of loss: sheets that lifted off, and the small chips and slivers that surround them
    const chip: N = noise3(vec3(x.mul(15).add(g1.r.mul(0.1)), y.mul(5.2), z0.add(0.19))).toVar(), nick: N = noise3(vec3(x.mul(41), y.mul(13), z0.add(0.83))).toVar();
    const thr: N = f.r.sub(0.5).mul(1.05).add(chip.r.sub(0.5).mul(0.85)).add(nick.r.sub(0.5).mul(0.3).mul(mid)).add(g1.r.sub(0.5).mul(0.42)).add(g1.b.sub(0.5).mul(0.16).mul(mid)).add(broad.r.sub(0.5).mul(1.35)).add(0.5)
      .add(edge.mul(0.3)).add(loss.mul(1.3)).add(rnd.sub(0.5).mul(0.24)).add(crack.mul(0.1)).add(knot.mul(0.14)).add(smoothstep(0.3, 0.9, up).mul(0.28)).add(smoothstep(0.75, 0.1, h).mul(0.2));
    const pf: N = float(paintLeft).sub(thr).toVar(), aa: N = fx.mul(3.5).add(0.012);
    const mask: N = smoothstep(aa.negate(), aa, pf).toVar();
    const curl: N = smoothstep(0.07, 0.01, pf).mul(mask).mul(mid).toVar(), under: N = smoothstep(-0.055, 0.0, pf).mul(mask.oneMinus()).mul(mid);
    // alligatoring: short cracks across the grain, long ones along it
    const allig: N = max(smoothstep(0.62, 0.74, f.g), smoothstep(0.045, 0.015, abs(g1.a.sub(0.5))).mul(smoothstep(0.45, 0.6, f.a))).mul(fine).mul(smoothstep(0.5, 0.1, pf)).toVar();
    let pc: N = base.mul(f.a.sub(0.5).mul(0.16).add(1)).mul(rnd.sub(0.5).mul(0.2).add(1)).mul(late.mul(-0.08).add(1.03)).mul(chip.b.sub(0.5).mul(0.13).add(1)).mul(nick.a.sub(0.5).mul(0.09).mul(mid).add(1));
    // thin, chalked paint lets the grey through before it flakes
    pc = mix(pc, wood.mul(0.5).add(base.mul(0.5)), smoothstep(0.3, 0.0, pf).mul(0.6).mul(g1.r.add(0.45).min(1)));
    const grime: N = clamp(smoothstep(0.52, 0.78, run.r).mul(0.34).add(dirt.mul(0.75)).add(damp.mul(0.5)).add(smoothstep(0.5, 0.75, broad.a).mul(0.12)), 0, 0.85);
    pc = pc.mul(mix(vec3(1), vec3(0.52, 0.47, 0.38), grime)).mul(allig.mul(-0.45).add(1)).mul(curl.mul(0.16).add(1));
    col = mix(wood.mul(under.mul(-0.55).add(1)), pc, mask);
    rough = mix(rough, f.a.mul(0.22).add(0.52).add(grime.mul(0.15)), mask);
    height = mix(height, height.mul(0.13).add(0.0009), mask).add(curl.mul(0.0008)).sub(allig.mul(0.0005));
  }

  if (nails) {
    const ny: N = fract(y.div(nails.pitch)).sub(0.5).mul(nails.pitch).add(hash11(floor(y.div(nails.pitch)).add(rnd.mul(91))).sub(0.5).mul(0.018)), nx: N = x.sub(nails.inset);
    const d: N = vec2(nx, ny).length(), head: N = smoothstep(0.0042, 0.003, d).mul(mid), halo: N = gauss(d.div(0.0075));
    const amt: N = hash11(floor(y.div(nails.pitch)).mul(3.7).add(rnd.mul(57.3)));
    let stain: N = halo.mul(0.7);
    if (nails.run) { const w: N = max(nx.negate(), 0).mul(0.1).add(0.0035); stain = max(stain, gauss(ny.add(g1.b.sub(0.5).mul(0.004)).div(w)).mul(smoothstep(0.002, -0.002, nx)).mul(0.75)); }
    col = mix(col, col.mul(vec3(0.62, 0.3, 0.13)), clamp(stain.mul(amt.mul(1.3)), 0, 0.9));
    col = mix(col, vec3(0.055, 0.03, 0.02), head.mul(0.8)); height = height.sub(head.mul(0.0006));
  }

  // dirt in crevices, rising damp, algae and moss on the side the sun never reaches
  col = col.mul(mix(vec3(1), vec3(0.42, 0.36, 0.29), clamp(dirt.mul(0.9), 0, 1))).mul(mix(vec3(1), vec3(0.6, 0.54, 0.46), damp.mul(0.85)));
  const green: N = clamp(smoothstep(0.5, 0.8, broad.g.mul(0.35).add(run.r.mul(0.35)).add(shade.mul(0.3)).add(damp.mul(0.22)).add(dirt.mul(0.1))).mul(shade.mul(0.75).add(0.25)).mul(smoothstep(1.6, 0.1, h).mul(0.8).add(0.2)).mul(2 * moss), 0, 0.8);
  col = mix(col, vec3(0.085, 0.098, 0.04).mul(g1.r.add(0.6)), green.mul(0.75));
  rough = rough.sub(damp.mul(0.1)).add(green.mul(0.1));

  m.colorNode = max(col, vec3(0.012)); m.roughnessNode = clamp(rough, 0.35, 1); m.metalnessNode = float(0); m.normalNode = bumpNormal(height);
  return m;
}
