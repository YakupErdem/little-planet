/** One material for the whole shooting range, so that it is one draw call and one shader. The finish comes with the vertices in aux.w. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { U, W } from '../core/uniforms.ts';
import { ambientAt, bumpNormal, noise3, skyRadiance, sunColorAt, windAt } from '../core/shaderLib.ts';
const { attribute, uv, positionGeometry, positionLocal, positionWorld, normalWorldGeometry, vec2, vec3, float, mix, smoothstep, clamp, abs, sin, fract, floor, max, min, dot, normalize, length, step, select, texture, cameraPosition, Fn, If, pow } = TSL;

export const FIN = { wood: 0, paint: 1, rings: 2, paper: 3, steelPaint: 4, steel: 5, clay: 6, glaze: 7, glass: 8, hay: 9, canvas: 10, print: 11 } as const;
export const ATLAS = 1024;

/** aux: x worn arris, y dirt, z random, w finish. uv: metres across and along the grain; for `rings` and `paper` centred with 1 = edge of the outer ring; for `print` a place in the atlas. */
export function createRangeMaterial(print: THREE.Texture): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }); m.name = 'range';
  const aux: N = attribute('aux', 'vec4'), t: N = attribute('tint', 'vec3'), fin = aux.w, is = (k: number): N => step(abs(fin.sub(k)), 0.5), p = positionGeometry, q: N = uv(), rnd = aux.z;
  const F = Object.fromEntries(Object.entries(FIN).map(([k, v]) => [k, is(v).toVar()])) as Record<keyof typeof FIN, N>;
  const board = F.wood.add(F.paint).add(F.rings).add(F.print).toVar(), w = select(F.print.add(F.rings).greaterThan(0.5), p.xy, q).toVar();
  const a: N = noise3(p.mul(1.7).add(rnd.mul(3.1))).toVar(), b: N = noise3(p.mul(9.3).add(rnd)).toVar(), c: N = noise3(p.mul(41)).toVar();
  // ---- timber: silvered fibre, brown where the rain does not reach, drying cracks along the grain ----
  const g1: N = noise3(vec3(w.x.mul(5.2), w.y.mul(0.42), rnd.mul(7.7))).toVar(), g2: N = noise3(vec3(w.x.mul(23), w.y.mul(0.9), rnd.mul(3.3))).toVar(), g3: N = noise3(vec3(w.x.mul(71), w.y.mul(2.6), rnd)).toVar();
  const crack: N = smoothstep(0.035, 0.006, abs(g2.a.sub(0.5))).mul(smoothstep(0.5, 0.62, g1.a)).toVar(), up = dot(normalWorldGeometry, normalize(positionWorld)).toVar();
  let wood: N = mix(vec3(0.148, 0.128, 0.104), vec3(0.288, 0.262, 0.222), g1.r.mul(0.7).add(g2.r.mul(0.3))); wood = mix(wood, vec3(0.182, 0.108, 0.056), smoothstep(0.45, 0.75, a.r.sub(up.mul(0.16)).add(rnd.mul(0.18))).mul(0.62));
  wood = wood.mul(g2.r.sub(0.5).mul(0.95).add(1)).mul(g3.r.sub(0.5).mul(0.55).add(1)); wood = mix(wood, vec3(0.022, 0.017, 0.013), crack.mul(0.85)).mul(aux.x.mul(0.16).add(1));
  const lichen: N = smoothstep(0.4, 0.3, noise3(p.mul(6.1).add(0.3)).g.add(c.r.sub(0.5).mul(0.5))).mul(smoothstep(0.56, 0.72, a.a.add(up.mul(0.13)))).mul(F.wood).toVar(); wood = mix(wood, mix(vec3(0.31, 0.33, 0.25), vec3(0.32, 0.225, 0.055), step(0.6, a.b)).mul(c.b.mul(0.5).add(0.7)), lichen.mul(0.75));
  // ---- paint: rings, bands and lettering, flaked off along arrises and cracks ----
  const r = length(q), n10 = r.mul(5), band = step(0.5, fract(n10.mul(0.5))), red = vec3(0.36, 0.045, 0.028), cream = vec3(0.56, 0.5, 0.375), ink: N = texture(print, q).toVar();
  const ringCol = select(r.greaterThan(1), t, mix(red, cream, band)), line = smoothstep(0.045, 0.02, abs(fract(r.mul(10).add(0.5)).sub(0.5))).mul(step(r, 1.03));
  const paintCol = F.paint.mul(t).add(F.rings.mul(ringCol)).add(F.print.mul(ink.rgb)).toVar();
  const flake: N = smoothstep(0.6, 0.64, b.r.mul(0.42).add(a.r.mul(0.33)).add(g2.r.mul(0.2)).add(aux.x.mul(0.27)).add(crack.mul(0.2)).add(F.print.mul(-0.42)).sub(rnd.mul(0.05)).add(0.035)).toVar();
  const painted = F.paint.add(F.rings).add(F.print), aged = paintCol.mul(b.a.sub(0.5).mul(0.24).add(1)).mul(g2.r.sub(0.5).mul(0.16).add(1)); let col: N = mix(wood, aged, painted.mul(flake.oneMinus())).mul(board);
  // ---- steel: painted or bare, rust from the edges ----
  const metalK = F.steelPaint.add(F.steel).toVar(), rust: N = smoothstep(0.5, 0.62, b.r.mul(0.5).add(a.r.mul(0.35)).add(aux.x.mul(0.22)).add(c.r.mul(0.1))).toVar(), rustC = mix(vec3(0.13, 0.05, 0.02), vec3(0.26, 0.115, 0.04), b.a).mul(c.r.mul(0.7).add(0.65));
  const bare = t.mul(vec3(0.27, 0.262, 0.25)).mul(b.b.mul(0.4).add(0.8)), sc = mix(bare, rustC, rust.mul(0.9)); col = col.add(mix(sc, t.mul(b.a.sub(0.5).mul(0.2).add(1)), F.steelPaint.mul(smoothstep(0.66, 0.6, b.r.mul(0.55).add(aux.x.mul(0.35)).add(a.r.mul(0.2))))).mul(metalK));
  const shiny = metalK.mul(rust.oneMinus()).mul(F.steelPaint.mul(0.85).oneMinus());
  // ---- paper: black bull, thin rings, a stain from the last rain ----
  const inBull = step(r, 0.405), sheet = vec3(0.6, 0.555, 0.45).mul(a.r.sub(0.5).mul(0.22).add(1)), stain = smoothstep(0.03, 0.0, abs(a.a.sub(0.56))).mul(0.18), inked = mix(vec3(0.03, 0.028, 0.026), vec3(0.4, 0.37, 0.31), smoothstep(0.55, 0.85, c.r).mul(0.2)), lineK = smoothstep(0.09, 0.05, abs(fract(r.mul(10).add(0.5)).sub(0.5))).mul(step(0.07, r)).mul(step(r, 1.04));
  const cross10 = smoothstep(0.022, 0.012, length(q)); let pap: N = mix(sheet, inked, inBull); pap = mix(pap, mix(vec3(0.05), sheet.mul(0.8), inBull), lineK.mul(0.75)); pap = mix(pap, sheet, cross10.mul(0.7)).mul(stain.oneMinus()); col = col.add(pap.mul(F.paper));
  // ---- clay, glaze, straw, sacking ----
  col = col.add(t.mul(a.r.sub(0.5).mul(0.3).add(1)).mul(c.r.sub(0.5).mul(0.3).add(1)).mul(F.clay)); const bandB = smoothstep(0.1, 0.06, abs(q.x.sub(0.86))).add(smoothstep(0.025, 0.012, abs(q.x.sub(0.7)))).clamp(0, 1); col = col.add(mix(vec3(0.62, 0.6, 0.545).mul(b.r.sub(0.5).mul(0.06).add(1)), t, bandB.mul(0.85)).mul(F.glaze));
  const st: N = noise3(vec3(p.x.mul(4).add(p.y.mul(33)), p.y.mul(44), p.z.mul(6)).add(rnd)).toVar(), st2: N = noise3(vec3(p.x.mul(14), p.y.mul(71), p.z.mul(17)).add(rnd)).toVar(); col = col.add(mix(vec3(0.17, 0.115, 0.045), vec3(0.47, 0.355, 0.16), st.r.mul(0.6).add(st2.r.mul(0.6)).sub(0.1).clamp(0, 1)).mul(a.r.mul(0.5).add(0.72)).mul(F.hay));
  const weave = sin(q.x.mul(1900)).mul(sin(q.y.mul(1900))).mul(0.5).add(0.5); col = col.add(t.mul(weave.mul(0.18).add(0.9)).mul(b.r.sub(0.5).mul(0.5).add(1)).mul(F.canvas)); col = col.add(t.mul(0.02).mul(F.glass));
  // ground damp and dust creep up from below
  const d = clamp(aux.y.mul(a.a.add(0.5)).mul(b.r.add(0.5)), 0, 0.9).toVar(); col = mix(col, vec3(0.07, 0.058, 0.036), d.mul(F.glass.oneMinus()).mul(0.85));
  m.colorNode = max(col, 0.01);
  m.roughnessNode = clamp(board.mul(mix(float(0.86).add(g2.r.sub(0.5).mul(0.2)), float(0.6), painted.mul(flake.oneMinus()))).add(metalK.mul(mix(float(0.42), float(0.92), rust))).add(F.paper.mul(0.9)).add(F.clay.mul(0.82)).add(F.glaze.mul(0.16)).add(F.glass.mul(0.06)).add(F.hay.mul(0.95)).add(F.canvas.mul(0.95)).add(d.mul(0.2)), 0.05, 1);
  m.metalnessNode = shiny.mul(0.9);
  // light that comes through glass and, a little, through paper
  // glass: the sky upside down in it, darker where one looks through more of it, and the sun caught in the thick of the foot
  const V = normalize(positionWorld.sub(cameraPosition)), glass: N = Fn(() => {
    const out: N = vec3(0).toVar(); If(F.glass.greaterThan(0.5), () => {
      const Nn = normalWorldGeometry, nv = clamp(abs(dot(V, Nn)), 0.05, 1), upW = normalize(positionWorld), side = V.sub(upW.mul(dot(V, upW))), rf = normalize(side.add(upW.mul(dot(V, upW).mul(-0.6).add(dot(Nn, upW).mul(-0.5)).add(b.a.sub(0.5).mul(0.35)).sub(0.12))).sub(Nn.sub(upW.mul(dot(Nn, upW))).mul(0.75))), h = dot(rf, upW);
      const sky = skyRadiance(rf, upW, U.camDip).mul(W.sunAtt.mul(0.5).add(0.5)), land = ambientAt(positionWorld, upW).div(Math.PI).mul(vec3(0.1, 0.12, 0.05)), thick = nv.oneMinus().mul(2.1).add(0.65).mul(F.glass);
      const through = pow(max(t, 0.012), vec3(thick)), sunK = pow(max(dot(normalize(V.add(Nn.mul(-0.25))), U.sunDir), 0), 24); out.assign(through.mul(mix(land, sky, smoothstep(-0.06, 0.1, h))).mul(0.85).add(t.mul(sunColorAt(positionWorld)).mul(W.sunAtt).mul(sunK.mul(0.35).add(0.012)))); });
    return out; })();
  m.emissiveNode = glass.add(pap.mul(sunColorAt(positionWorld)).mul(W.sunAtt).mul(max(dot(normalWorldGeometry, U.sunDir).negate(), 0)).mul(0.07).mul(F.paper));
  m.normalNode = bumpNormal(board.mul(g2.r.mul(0.0011).add(g3.r.mul(0.0004)).sub(crack.mul(0.0016)).sub(flake.mul(painted).mul(0.0004)).add(lichen.mul(0.0008))).add(metalK.mul(rust.mul(c.r).mul(0.0006))).add(F.clay.mul(c.r).mul(0.0002)).add(F.hay.mul(st.r.add(st2.r)).mul(0.006)).add(F.canvas.mul(weave).mul(0.0004)).add(F.paper.mul(a.b).mul(0.0009)));
  // sheets of paper lift between their tacks
  const free = F.paper.mul(aux.x), wd: N = windAt(positionLocal); m.positionNode = TSL.Fn(() => { const o = wd.xyz.mul(sin(U.time.mul(9).add(p.x.mul(13)).add(p.y.mul(9))).mul(0.45).add(0.6)).mul(free).mul(0.011).toVar(); TSL.positionPrevious.addAssign(o); return positionLocal.add(o); })(); // the last frame moves along, or the sheet would blur
  void vec2; void floor; void min; void line; return m;
}

/** Marks that shots leave: 0 hole in paper, 1 splash of bare metal, 2 splintered hole in wood, 3 scuffed ground or stone. `aMark`: xy -1..1, z kind, w random. */
export function createMarkMaterial(): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }); m.name = 'range-marks';
  const k: N = attribute('aMark', 'vec4'), q = k.xy, r = length(q), an = TSL.atan(q.y, q.x), is = (v: number): N => step(abs(k.z.sub(v)), 0.5), n: N = noise3(vec3(TSL.cos(an).mul(0.31), sin(an).mul(0.31), k.w.mul(7))).toVar(), f: N = noise3(vec3(q.mul(0.21), k.w.mul(3))).toVar(), ray: N = noise3(vec3(an.mul(1.6), r.mul(0.06), k.w.mul(5))).toVar();
  const hole = (e: number, rag: number): N => smoothstep(0.03, -0.03, r.sub(n.r.sub(0.5).mul(rag).add(e)));
  const paper = hole(0.3, 0.2), torn = hole(0.56, 0.6).mul(paper.oneMinus()), splash = smoothstep(1, 0.25, r.add(ray.r.sub(0.5).mul(1.1))), dent = hole(0.24, 0.1), wood = hole(0.27, 0.2), chip = smoothstep(0.06, -0.06, abs(q.x).mul(2.1).add(abs(q.y).mul(0.7)).add(n.r.sub(0.5).mul(1.3)).sub(0.62)).mul(wood.oneMinus()), scuff = smoothstep(0.95, 0.1, r.add(f.r.sub(0.5).mul(1.2)));
  m.colorNode = mix(vec3(0.012), vec3(0.62, 0.58, 0.48), torn).mul(is(0)).add(mix(vec3(0.5, 0.49, 0.47), vec3(0.16, 0.155, 0.15), dent).mul(is(1))).add(mix(vec3(0.014, 0.01, 0.008), vec3(0.36, 0.23, 0.115).mul(f.r.add(0.55)), chip).mul(is(2))).add(vec3(0.03, 0.024, 0.017).mul(is(3)));
  m.opacityNode = paper.max(torn).mul(is(0)).add(splash.max(dent).mul(is(1))).add(wood.max(chip).mul(is(2))).add(scuff.mul(0.8).mul(is(3))); m.metalnessNode = is(1).mul(0.95); m.roughnessNode = is(1).mul(-0.55).add(0.9); return m;
}
