/** Six materials cover the whole machine; age is driven by the vertex contract in ../model/kit.ts. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../core/tsl.ts';
import { bumpNormal, noise3 } from '../../core/shaderLib.ts';
import { TEAR } from '../model/seat.ts';
import { createAtlas } from './atlas.ts';
import type { MatKey } from '../model/kit.ts';
import { W } from '../../core/uniforms.ts';
const { attribute, positionGeometry, normalGeometry, positionView, normalView, vec3, float, mix, smoothstep, clamp, abs, max, min, dot, length, texture, uv, uniform, pow, normalize, sin, cos, vec2 } = TSL;

export interface MowerMaterials { mats: Record<MatKey, THREE.MeshStandardNodeMaterial>; /** 0..1 headlights */ lamp: { value: number } }
export function createMowerMaterials(): MowerMaterials {
  const lamp = uniform(0);
  const aux: N = attribute('aux', 'vec4'), tint: N = attribute('tint', 'vec4'), ao: N = attribute('ao', 'float'), P: N = positionGeometry;
  const lum = (c: N): N => dot(c, vec3(0.3, 0.55, 0.15)), near = (): N => smoothstep(6, 1.4, length(positionView)); // sub-millimetre relief only where it can be resolved
  const DUST = vec3(0.2, 0.165, 0.11), MUD = vec3(0.075, 0.054, 0.032), RUST_L = vec3(0.23, 0.09, 0.028), RUST_D = vec3(0.075, 0.03, 0.015);
  const mk = (o: THREE.MeshStandardNodeMaterialParameters = {}) => { const m = new THREE.MeshStandardNodeMaterial(o); m.aoNode = ao; return m; };

  // ---- enamel over primer over pressed steel -------------------------------------------------
  const paint = mk();
  {
    const q = P.add(vec3(aux.z.mul(0.37), aux.z.mul(0.71), aux.z.mul(0.53))).toVar(), k = near().toVar();
    const A: N = noise3(q.mul(1.55)).toVar(), B: N = noise3(q.mul(8.3)).toVar(), F: N = noise3(q.mul(39)).toVar();
    const S: N = noise3(q.mul(vec3(23, 1.7, 23))).toVar(), L: N = noise3(q.mul(vec3(19, 27, 1.3))).toVar();
    const up = clamp(normalGeometry.y, 0, 1).mul(clamp(tint.a, 0, 1)).toVar();
    const n = B.r.sub(0.5).mul(0.95).add(F.r.sub(0.5).mul(0.75));
    const stone = smoothstep(0.2, 0.08, B.g).mul(smoothstep(0.5, 0.66, A.a.add(F.r.sub(0.5).mul(0.4)))).mul(0.5); // rare isolated chips on open panels
    const chip = aux.x.mul(0.74).add(n).add(stone).sub(0.5).toVar();
    const primer = smoothstep(0, 0.03, chip).toVar(), steel = smoothstep(0.07, 0.11, chip).toVar();
    const rust = steel.mul(smoothstep(0.38, 0.56, B.a.mul(0.5).add(A.r.mul(0.5)).add(aux.y.mul(0.25)).add(aux.w.mul(0.2)))).toVar();
    const base = tint.rgb.mul(B.r.mul(0.12).add(A.a.mul(0.12)).add(F.a.mul(0.1)).add(0.83)).mul(vec3(1, 0.86, 0.84));
    const wipe: N = noise3(vec3(q.x.mul(4.7), q.y.mul(4.7), q.z.mul(0.42)).add(0.63)).toVar(), chalk = clamp(up.mul(A.r.mul(0.24).add(wipe.r.mul(0.46)).add(B.r.mul(0.12)).add(F.r.mul(0.3)).sub(0.04)), 0, 0.8).toVar();
    const faded = mix(base, vec3(lum(base)), 0.16).mul(0.97).add(vec3(0.03, 0.021, 0.016));
    let c: N = mix(base, faded, chalk);
    // rust weeping from fasteners and seams, broken into runs
    const weep = clamp(aux.w.mul(1.25).add(S.r.sub(0.5).mul(1.5)).sub(0.32), 0, 1).mul(smoothstep(0.02, 0.2, aux.w)).mul(0.85).toVar();
    c = mix(c, mix(RUST_L, RUST_D, S.b.mul(0.7)).mul(0.8), weep);
    // rain-washed grime on the sides
    const run = clamp(S.r.sub(0.5).mul(1.3).add(aux.y.mul(0.5)).add(0.02), 0, 0.45).mul(up.oneMinus()); c = mix(c, c.mul(0.5).add(vec3(0.012, 0.009, 0.006)), run);
    // petrol slopped at the filler: softened, darkened paint running off the crown, with a tide line
    const fd = P.xz.sub(vec2(0.1, -0.37)), fr = length(vec2(fd.x.sub(0.02).mul(fd.x.greaterThan(0.02).select(0.62, 1.25)), fd.y.mul(1.15))).add(B.r.sub(0.5).mul(0.05)).add(F.r.sub(0.5).mul(0.012)), onHood = smoothstep(0.7, 0.72, P.y).mul(smoothstep(-0.52, -0.5, P.z)).mul(smoothstep(-0.255, -0.262, P.z));
    const spill = smoothstep(0.075, 0.062, fr).mul(onHood).toVar(), tide = smoothstep(0.01, 0.002, abs(fr.sub(0.071))).mul(onHood); c = mix(c, base.mul(vec3(0.5, 0.75, 0.8)), spill.mul(0.5)); c = mix(c, vec3(0.2, 0.12, 0.07), tide.mul(0.35));
    const scr = smoothstep(0.045, 0.008, abs(L.b.sub(0.52))).mul(smoothstep(0.42, 0.58, L.r.mul(0.35).add(A.a.mul(0.65)))).mul(k).mul(primer.oneMinus()).toVar();
    c = mix(c, c.mul(1.1).add(vec3(0.06, 0.045, 0.04)), scr.mul(0.7));
    c = mix(c, vec3(0.2, 0.15, 0.115).mul(B.a.mul(0.5).add(0.75)), primer.mul(0.92));
    c = mix(c, vec3(0.42, 0.4, 0.37), steel);
    c = mix(c, mix(RUST_L, RUST_D, F.r.mul(0.6).add(B.b.mul(0.5))), rust);
    const dust = clamp(up.mul(up).mul(A.a.mul(0.24).add(wipe.r.mul(0.24)).add(B.r.mul(0.14)).add(F.a.mul(0.14)).sub(0.2)).mul(spill.oneMinus()).add(aux.y.mul(B.r.add(0.15)).mul(0.45)), 0, 0.62).toVar();
    const mud = smoothstep(0.52, 0.8, aux.y.add(W.tyreMud.mul(0.3).mul(smoothstep(0.1, 0.5, aux.y))).add(B.r.sub(0.5).mul(0.9)).add(F.r.sub(0.5).mul(0.35))).mul(0.9).toVar();
    c = mix(c, DUST.mul(F.a.mul(0.3).add(0.85)), dust); c = mix(c, MUD.mul(F.r.mul(0.7).add(0.65)), mud);
    paint.colorNode = c;
    let r: N = float(0.26).add(chalk.mul(0.36)).add(B.r.sub(0.5).mul(0.2)).add(A.a.sub(0.5).mul(0.16)).add(scr.mul(0.18)).sub(spill.mul(0.12)).add(weep.mul(0.35)).add(run.mul(0.5));
    r = mix(r, float(0.72), primer); r = mix(r, float(0.4).add(F.r.sub(0.5).mul(0.3)), steel); r = mix(r, float(0.88), rust); r = mix(r, float(0.94), max(dust, mud));
    paint.roughnessNode = clamp(r, 0.18, 1);
    paint.metalnessNode = steel.mul(rust.oneMinus()).mul(max(dust, mud).oneMinus());
    const h = A.r.mul(0.0011).add(primer.mul(-0.00009).add(steel.mul(-0.00007)).add(rust.mul(F.b).mul(0.00016)).add(mud.mul(B.b.mul(0.0011).add(F.r.mul(0.0007)))).add(F.b.mul(0.000022)).add(B.b.mul(0.00006)).sub(scr.mul(0.00001)).mul(k));
    paint.normalNode = bumpNormal(h);
  }
  // ---- bare, plated and cast metal -----------------------------------------------------------
  const metal = mk();
  {
    const q = P.add(vec3(aux.z.mul(1.37), aux.z.mul(0.71), aux.z.mul(2.53))).toVar(), k = near().toVar();
    const A: N = noise3(q.mul(3.1)).toVar(), B: N = noise3(q.mul(14)).toVar(), F: N = noise3(q.mul(53)).toVar(), L: N = noise3(q.mul(vec3(2.5, 60, 31))).toVar();
    const f = A.r.mul(0.4).add(B.r.mul(0.6)).sub(0.5), fld = aux.w.add(f.mul(1.7)).add(aux.y.mul(0.22)).sub(0.62).sub(aux.x.mul(0.12)).toVar();
    const pit = smoothstep(0.17, 0.07, F.g).mul(smoothstep(0.02, 0.3, aux.w.add(f))).mul(k), rust = max(smoothstep(-0.02, 0.16, fld), pit.mul(0.8)).toVar();
    const dull = smoothstep(-0.55, -0.02, fld).toVar();
    let c: N = tint.rgb.mul(mix(float(1.06), float(0.62), dull)).mul(L.b.sub(0.5).mul(0.12).mul(k).add(1)); c = mix(c, c.mul(1.25).add(0.05), aux.x.mul(0.5).mul(dull.oneMinus()));
    c = mix(c, mix(RUST_L, RUST_D, B.b.mul(0.55).add(F.r.mul(0.5))), rust);
    const grime = clamp(aux.y.mul(A.a.add(B.r)).mul(0.85).sub(0.08), 0, 0.92).toVar(); // old oil with chaff stuck to it
    const oily = smoothstep(0.45, 0.62, A.r); c = mix(c, mix(MUD.mul(0.95), vec3(0.016, 0.0135, 0.011), oily), grime);
    metal.colorNode = c; metal.aoNode = max(ao, smoothstep(0.003, 0.001, abs(aux.z.sub(0.777))).mul(0.92)); // silvered bowls sit behind glass and gather their own light
    metal.roughnessNode = clamp(mix(mix(tint.a.add(dull.mul(0.24)).add(B.r.sub(0.5).mul(0.16)).add(L.r.sub(0.5).mul(0.12)), float(0.86), rust), mix(float(0.95), float(0.42), oily), grime), 0.07, 1);
    metal.metalnessNode = rust.oneMinus().mul(grime.oneMinus()).mul(dull.mul(-0.12).add(1));
    metal.normalNode = bumpNormal(rust.mul(F.b.mul(0.5).add(B.b.mul(0.5))).mul(0.00026).add(grime.mul(B.r).mul(0.0005)).add(F.b.mul(tint.a).mul(0.00004)).mul(k));
  }
  // ---- rubber, bakelite, crinkle finish, dry grass -------------------------------------------
  const matte = mk({ side: THREE.DoubleSide });
  {
    const q = P.add(vec3(aux.z.mul(1.9), aux.z.mul(0.3), aux.z.mul(1.1))).toVar(), k = near().toVar();
    const A: N = noise3(q.mul(2.3)).toVar(), B: N = noise3(q.mul(11)).toVar(), F: N = noise3(q.mul(47)).toVar();
    const crinkle = smoothstep(0.004, 0.001, abs(aux.z.sub(0.91))).toVar(), pol = aux.w.toVar();
    const age = clamp(A.r.mul(0.9).add(B.r.mul(0.5)).sub(0.25), 0, 1).mul(pol.oneMinus());
    const crack = smoothstep(0.022, 0.004, abs(B.r.sub(0.5))).mul(smoothstep(0.52, 0.66, A.r)).mul(k).mul(crinkle.oneMinus()).mul(pol.oneMinus()).mul(0.7).toVar();
    let c: N = tint.rgb.mul(age.mul(0.6).add(0.8)).add(age.mul(0.014).mul(smoothstep(0.3, 0.05, lum(tint.rgb)))); c = c.add(aux.x.mul(0.028)); c = c.mul(crack.mul(-0.55).add(1));
    const fresh = W.tyreMud.mul(smoothstep(0.12, 0.5, aux.y)).toVar(), dirt = clamp(aux.y.add(fresh.mul(0.75)).mul(B.r.mul(0.95).add(A.a.mul(0.8))).mul(0.98).sub(0.04), 0, 0.93).mul(pol.mul(-0.7).add(1)).toVar(); c = mix(c, mix(DUST.mul(0.8), MUD.mul(1.35), max(smoothstep(0.35, 0.65, A.a.mul(0.5).add(F.r.mul(0.5))), fresh)), dirt);
    matte.colorNode = c;
    matte.roughnessNode = clamp(mix(tint.a.add(age.mul(0.2)).add(B.r.sub(0.5).mul(0.14)).sub(pol.mul(0.16)).add(F.r.sub(0.5).mul(0.08)), float(0.96), dirt), 0.16, 1);
    matte.metalnessNode = float(0);
    matte.normalNode = bumpNormal(crinkle.mul(F.g).mul(0.00042).add(crack.mul(-0.0001)).add(dirt.mul(F.r).mul(0.0004)).add(F.b.mul(0.000028)).mul(k));
  }
  // ---- seat vinyl ----------------------------------------------------------------------------
  const vinyl = mk();
  {
    const k = near().toVar(), A: N = noise3(P.mul(2.7)).toVar(), B: N = noise3(P.mul(13)).toVar(), F: N = noise3(P.mul(vec3(58, 58, 58))).toVar(), use = aux.w.toVar();
    const d = P.xz.sub(vec2(TEAR.x, TEAR.z)), ca = Math.cos(TEAR.a), sa = Math.sin(TEAR.a), a = d.x.mul(ca).add(d.y.mul(sa)).div(TEAR.len), b = d.y.mul(ca).sub(d.x.mul(sa)).div(TEAR.wid);
    const rr = length(vec2(a, b)).add(B.b.sub(0.5).mul(0.55)).add(F.r.sub(0.5).mul(0.35)), onTop = smoothstep(0.35, 0.6, normalGeometry.y).mul(smoothstep(0.55, 0.57, P.y));
    const foam = smoothstep(1.04, 0.96, rr).mul(onTop).toVar(), lip = smoothstep(1.42, 1.06, rr).mul(foam.oneMinus()).mul(onTop).toVar();
    const top = clamp(max(normalGeometry.y, normalGeometry.z.mul(-0.7)), 0, 1), worn = clamp(use.mul(0.75).add(aux.x.mul(0.45)).add(A.r.sub(0.5).mul(0.9)), 0, 1).toVar();
    const C2: N = noise3(P.mul(vec3(31, 24, 19))).toVar(), crack = smoothstep(0.03, 0.004, abs(C2.r.sub(0.5))).mul(smoothstep(0.4, 0.72, worn.add(A.a.sub(0.5).mul(0.9)).add(B.r.sub(0.5).mul(1.1)))).mul(k).toVar(), fine = smoothstep(0.035, 0.01, abs(F.r.sub(0.5))).mul(worn).mul(k).toVar();
    let c: N = mix(tint.rgb, tint.rgb.mul(1.1).add(vec3(0.022, 0.017, 0.013)), top.mul(A.a.mul(0.7).add(0.15))); c = mix(c, c.mul(1.25).add(vec3(0.012, 0.008, 0.005)), worn.mul(0.6));
    c = mix(c, vec3(0.13, 0.105, 0.075), crack.mul(0.5)); c = mix(c, c.mul(0.6), fine.mul(0.5)); c = mix(c, c.add(0.06), lip.mul(0.9));
    const dirt = clamp(aux.y.mul(B.r.add(A.r)).mul(0.6).sub(0.05), 0, 0.7); c = mix(c, DUST.mul(0.7), dirt); c = c.mul(aux.y.mul(-0.35).add(1)).mul(0.78);
    c = mix(c, vec3(0.5, 0.33, 0.115).mul(F.g.mul(0.9).add(B.r.mul(0.3)).add(0.2)).mul(smoothstep(1.05, 0.7, rr).mul(0.45).add(0.55)), foam);
    vinyl.colorNode = c; vinyl.roughnessNode = clamp(mix(float(0.52).sub(use.mul(0.17)).add(B.r.sub(0.5).mul(0.22)).add(crack.mul(0.3)).add(dirt.mul(0.4)), float(0.97), foam), 0.26, 1); vinyl.metalnessNode = float(0);
    vinyl.normalNode = bumpNormal(F.g.mul(0.00016).mul(use.mul(-0.6).add(1)).add(crack.mul(-0.00016)).add(fine.mul(-0.00007)).add(A.r.mul(0.0007)).add(foam.mul(F.g.mul(0.0011).sub(0.0014))).add(lip.mul(0.0008)).mul(k));
  }
  // ---- print ---------------------------------------------------------------------------------
  const print = mk({ alphaTest: 0.5 });
  {
    const map = createAtlas(), t: N = texture(map, uv()), B: N = noise3(P.mul(9.7)).toVar(), F: N = noise3(P.mul(43)).toVar(), w = aux.w;
    const age = B.r.mul(0.6).add(F.r.mul(0.4)), lost = smoothstep(0.02, 0.05, w.mul(0.43).sub(age).add(0.0));
    const c = mix(t.rgb, t.rgb.mul(vec3(0.86, 0.8, 0.66)).add(vec3(0.02, 0.016, 0.01)), w.mul(0.8)), dirt = clamp(w.mul(B.a.sub(0.35)).mul(0.9), 0, 0.5);
    print.colorNode = mix(c, DUST.mul(0.7), dirt); print.opacityNode = t.a.mul(lost.oneMinus()); print.roughnessNode = float(0.5).add(w.mul(0.2)).add(dirt.mul(0.4)); print.metalnessNode = float(0);
    print.emissiveNode = t.rgb.mul(vec3(1, 0.62, 0.3)).mul(lamp).mul(smoothstep(0.01, 0, w)).mul(0.09);
  }
  // ---- gauge glass (aux.w 0) and headlight lenses (aux.w 1) ------------------------------------
  const glass = mk({ transparent: true, depthWrite: false });
  {
    const B: N = noise3(P.mul(17)).toVar(), F: N = noise3(P.mul(vec3(61, 9, 47))).toVar(), fr = pow(clamp(abs(dot(normalView, normalize(positionView))).oneMinus(), 0, 1), 4), film = clamp(aux.y.mul(B.r.mul(1.6)).sub(0.12).add(smoothstep(0.02, 0.004, abs(F.b.sub(0.5))).mul(0.12)), 0, 0.5);
    const lens = aux.w; glass.colorNode = mix(vec3(0.02), DUST.mul(1.4), clamp(film.mul(2.2), 0, 1)).add(lens.mul(vec3(0.27, 0.265, 0.24)));
    glass.opacityNode = clamp(float(0.1).add(fr.mul(0.6)).add(film.mul(0.45)).add(lens.mul(0.26)).add(lens.mul(lamp).mul(0.25)), 0, 0.96);
    glass.roughnessNode = float(0.07).add(film.mul(0.5)); glass.metalnessNode = float(0);
    // lit lens: filament image in the middle, bands from the flutes, darker skirt where the reflector runs out
    const d = length(vec2(abs(P.x).sub(0.108), P.y.sub(0.65)).div(0.0545)), flute = abs(sin(P.x.sub(0.108).mul(Math.PI / 0.0068))), beam = pow(clamp(d.oneMinus(), 0, 1), 2.2).mul(5).add(smoothstep(1.02, 0.5, d).mul(0.75)).mul(flute.mul(0.55).add(0.5)).add(smoothstep(0.17, 0.05, d).mul(9));
    glass.emissiveNode = mix(vec3(1, 0.6, 0.27), vec3(1, 0.82, 0.55), smoothstep(0.7, 0, d)).mul(lamp).mul(lens).mul(beam).mul(0.8);
  }
  void min; void sin; void cos;
  return { mats: { paint, metal, matte, vinyl, print, glass }, lamp };
}
