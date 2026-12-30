/** Walnut, metal and glass of the rifle. All patterns live in rifle space (millimetres), so moving parts keep their marks. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { U, W } from '../core/uniforms.ts';
import { ambientAt, bumpNormal, hash31, noise3, skyRadiance } from '../core/shaderLib.ts';
import { openSky } from '../weather/wetness.ts';
import { ATLAS, engravingAtlas, PLATES, PX } from './engraving.ts';
import { GRIP, OBJECTIVE, OCULAR, SCOPE_Y } from './shape.ts';
const { Fn, If, attribute, uniform, texture, float, vec2, vec3, vec4, mix, smoothstep, clamp, max, min, abs, sin, cos, atan, floor, fract, length, dot, cross, normalize, pow, exp, select, step, positionGeometry, normalGeometry, positionView, positionWorld, normalWorld, positionViewDirection, positionWorldDirection, normalView, transformNormalToView, modelWorldMatrixInverse, cameraPosition, nodeObject, varying } = TSL;

/** State of the piece the shaders read. Written by the weapon once per frame. */
export const RU = {
  /** Gravity in rifle space, and how far loose water has slid along it (mm). */ down: uniform(new THREE.Vector3(0, -1, 0)), flow: uniform(new THREE.Vector3()), /** drops on the piece 0..1, water standing on the front lens 0..1 */ wet: uniform(0), lensWet: uniform(0),
  /** Looking through the sight: centre and axis of the eyepiece in the world, radius of the clear circle (m), and the eye's error (m). */
  eyepiece: uniform(new THREE.Vector3()), axis: uniform(new THREE.Vector3(0, 0, -1)), right: uniform(new THREE.Vector3(1, 0, 0)), up: uniform(new THREE.Vector3(0, 1, 0)), pupil: uniform(0), shadow: uniform(new THREE.Vector2()), glow: uniform(0),
  /** Heat of the muzzle after firing 0..1, light of the shot. */ heat: uniform(0),
};
const mm = positionGeometry.mul(1000);
const px = max(positionView.dFdx().length(), positionView.dFdy().length()).mul(1000); // footprint of a pixel, mm
const fine = (size: number) => smoothstep(size * 0.6, size * 0.22, px);
/** True for what the eye would see through the sight instead of around it. */
export const throughSight = (): N => Fn(() => { const ray = positionWorld.sub(cameraPosition), t = dot(RU.eyepiece.sub(cameraPosition), RU.axis).div(max(1e-5, dot(ray, RU.axis))), q = cameraPosition.add(ray.mul(t)).sub(RU.eyepiece); return length(q).lessThan(RU.pupil).and(t.lessThan(0.999)).and(RU.pupil.greaterThan(1e-4)); })();

/** What polished metal sees: the sky with clouds in it, a band of trees and grass, and the shooter's own dark shape behind the piece. */
class RifleEnvironmentNode extends THREE.Node {
  static get type() { return 'RifleEnvironmentNode'; }
  constructor() { super('vec3'); }
  override setup(builder: N): N {
    const dir = builder.context.getUV(this, builder), rough = builder.context.getTextureLevel(this, builder), up = normalize(positionWorld), h = dot(dir, up).toVar();
    const diffuse = ambientAt(positionWorld, dir).div(Math.PI), ground = ambientAt(positionWorld, up.negate()).div(Math.PI);
    const n = noise3(dir.mul(0.17).add(up.mul(0.07))).toVar(), soft = smoothstep(0.0, 0.5, rough), w = soft.mul(0.16).add(0.02);
    let sky: N = skyRadiance(dir, up, float(0.2)); const cl = smoothstep(float(0.5).sub(w), float(0.62).add(w), n.r.add(n.a.sub(0.5).mul(0.35))).mul(smoothstep(0.06, 0.3, h)); sky = sky.mul(mix(vec3(1), vec3(1.75, 1.6, 1.45), cl.mul(0.62)));
    const trees = noise3(dir.mul(0.42)).r.sub(0.5).mul(0.42).add(noise3(dir.mul(0.16).add(0.4)).r.sub(0.45).mul(0.5)).add(0.02), line = smoothstep(trees.sub(w), trees.add(w), h);
    const land = ground.mul(noise3(dir.mul(0.6)).r.mul(0.9).add(0.35)).mul(mix(vec3(0.75, 0.9, 0.6), vec3(1), smoothstep(-0.05, -0.5, h)));
    const me = smoothstep(0.55, 0.92, dot(dir, normalize(cameraPosition.sub(positionWorld)).add(up.mul(-0.35)).normalize())).mul(0.55); // the shooter
    return mix(mix(land, sky, line).mul(me.oneMinus()), diffuse, smoothstep(0.3, 0.85, rough));
  }
}
const environment = () => nodeObject(new RifleEnvironmentNode() as N);

// ---- water -------------------------------------------------------------------------------------------------
/** xy slope, z cover of the drops on a plane. Loose drops follow the flow with a tail; the small ones cling. */
const drops = (q: N, f: N, g: N, amount: N, sharp: N): N => {
  const cling = (size: number, seed: number, k: N) => { const u = q.div(size), c = floor(u), h = hash31(vec3(c, seed)), r = h.z.mul(0.22).add(0.12), d = fract(u).sub(h.xy.mul(0.5).add(0.25)).div(r), l = length(d), on = smoothstep(1, 0.82, l).mul(step(fract(h.x.mul(7.1).add(h.y.mul(3.7))), k)); return vec3(d.mul(on), on); };
  const slide = (size: number, seed: number, speed: number, k: N) => { const u = q.sub(f.mul(speed)).div(size), c = floor(u), h = hash31(vec3(c, seed)), r = h.z.mul(0.13).add(0.1), p = fract(u).sub(h.xy.mul(0.36).add(0.32)), gl = length(g).max(1e-3), e = g.div(gl), along = dot(p, e), across = dot(p, vec2(e.y.negate(), e.x)), tail = smoothstep(0.1, 0.6, gl).mul(2.2), d = vec2(across.div(r), along.div(r.mul(select(along.lessThan(0), tail.add(1), 1)))), l = length(d), on = smoothstep(1, 0.84, l).mul(step(fract(h.x.mul(5.3).add(h.y.mul(9.1))), k)), s = vec2(d.x.mul(e.y.negate()).add(d.y.mul(e.x)), d.x.mul(e.x).add(d.y.mul(e.y))); return vec3(s.mul(on), on); };
  const a = cling(2.6, 1.3, amount.mul(0.62)).toVar(), b = slide(7.5, 5.1, 1, amount.mul(0.62)).toVar(), c = slide(13, 9.7, 1.7, amount.mul(0.5)).toVar(); return mix(mix(a, b, b.z), c, c.z).mul(sharp);
};
/** Slope of the water in rifle space (xyz) and its cover (w). */
const waterOn = (amount: N): N => Fn(() => {
  const out = vec4(0).toVar(); If(amount.greaterThan(0.01), () => {
    const n = normalGeometry, a = abs(n), k = amount.mul(smoothstep(-0.75, 0.25, dot(n, RU.down).negate())).mul(openSky(positionWorld).mul(0.4).add(0.6)).toVar(), s = smoothstep(1.6, 0.35, px), f = RU.flow, g = RU.down;
    If(a.y.greaterThan(max(a.x, a.z)), () => { const d = drops(mm.xz, f.xz, g.xz, k, s); out.assign(vec4(d.x, 0, d.y, d.z)); }).ElseIf(a.x.greaterThan(a.z), () => { const d = drops(mm.zy, f.zy, g.zy, k, s); out.assign(vec4(0, d.y, d.x, d.z)); }).Else(() => { const d = drops(mm.xy, f.xy, g.xy, k, s); out.assign(vec4(d.x, d.y, 0, d.z)); });
  }); return out;
})();
const wetNormal = (base: N, w: N, k: number) => { const n = normalGeometry; return normalize(base.add(transformNormalToView(normalize(n.add(w.xyz.mul(k)))).sub(transformNormalToView(n)))); };

// ---- small marks shared by the hard surfaces ---------------------------------------------------------------
/** Hairline scratches: straight strokes of the graver's enemies, grit and keys, most of them along the piece. */
const scratches = (p: N): N => Fn(() => {
  const n = abs(normalGeometry), q = select(n.y.greaterThan(max(n.x, n.z)), p.zx, select(n.x.greaterThan(n.z), p.zy, p.xy)).toVar(), s = float(0).toVar(), wear = smoothstep(0.4, 0.65, noise3(p.mul(0.009)).r).toVar();
  for (const [size, seed, w] of [[17, 1.7, 0.045], [9, 6.1, 0.03], [31, 3.3, 0.06], [6, 9.9, 0.022]] as const) { const u = q.div(size).add(seed), c = floor(u), h = hash31(vec3(c, seed)).toVar(), a = h.x.sub(0.5).pow(3).mul(9).add(step(0.86, h.y).mul(1.2)), d = fract(u).sub(h.yz.mul(0.3).add(0.35)).toVar(), e = vec2(cos(a), sin(a)), along = dot(d, e), across = dot(d, vec2(e.y.negate(), e.x)).add(along.mul(along).mul(h.z.sub(0.5).mul(0.25))).mul(size), len = h.y.pow(2).mul(0.3).add(0.07), t = abs(along).div(len); s.assign(max(s, smoothstep(float(w).add(px.mul(0.6)), float(w * 0.2), abs(across)).mul(smoothstep(1, 0.5, t)).mul(step(fract(h.x.mul(13.7).add(h.z)), wear.mul(0.55).add(0.05)))  .mul(h.z.pow(2).mul(0.85).add(0.15)))); }
  return s;
})();
/** Finger prints where hands really go: centre (mm), axis they face, lean of the ridges. */
const PRINTS = [[[-15, 1, 6], [-1, 0, 0], 0.5], [[-15, -1, -128], [-1, 0, 0], -0.4], [[-13, 52, -30], [-1, 0.2, 0], 0.9], [[4, 60, 12], [0, 1, 0], 0.3], [[-19, 50, 86], [-1, 0.1, 0], 1.2], [[14, 4, -14], [1, 0, 0], -0.2], [[52, -42, 28], [0.7, -0.6, 0.3], 0.2], [[0, -50, -84], [0, -1, 0], 0.7], [[-10, 5, -205], [-0.8, 0.6, 0], 0.1]] as const;
const prints = (): N => Fn(() => {
  const s = float(0).toVar(), n = normalGeometry; for (const [c, ax, lean] of PRINTS) { const d = mm.sub(vec3(...c)).toVar(); If(dot(d, d).lessThan(196), () => { const a = new THREE.Vector3(...ax).normalize(), t = new THREE.Vector3(0, 0, 1).addScaledVector(a, -a.z).normalize().applyAxisAngle(a, lean), b = new THREE.Vector3().crossVectors(a, t), u = dot(d, vec3(...t.toArray())), v = dot(d, vec3(...b.toArray())), w = noise3(vec3(u.mul(0.011), v.mul(0.011), c[2] * 0.01)); // loops round a core below the centre
      const r = length(vec2(u.mul(0.74), v.add(2.2).mul(select(v.greaterThan(-2.2), 0.62, 1.25)))).add(w.r.sub(0.5).mul(5)), ridge = sin(r.mul(12.2)).mul(0.5).add(0.5), pad = smoothstep(1, 0.72, length(vec2(u.div(7), v.div(9.6))).add(w.a.sub(0.5).mul(0.35))); s.addAssign(ridge.mul(fine(0.5)).add(fine(0.5).oneMinus().mul(0.5)).mul(pad).mul(noise3(d.mul(0.05)).r.mul(1.3).add(0.1)).mul(smoothstep(0.1, 0.6, dot(n, vec3(...a.toArray()))))); }); } return clamp(s, 0, 1);
})();
/** Cuts of the engraver at this point: depth, gold, matting. */
const engraved = (): N => Fn(() => {
  const n = normalGeometry, x = mm.x, y = mm.y, z = mm.z, uvw = vec3(0).toVar(), P = PLATES, put = (p: { x: number; y: number; w: number; h: number }, u: N, v: N) => { const on = u.greaterThan(0).and(v.greaterThan(0)).and(u.lessThan(p.w)).and(v.lessThan(p.h)); uvw.assign(select(on, vec3(u.mul(PX).add(p.x), v.mul(PX).add(p.y), 1), uvw)); };
  const plate = attribute('aux', 'vec4').w; // the finish tells the parts apart
  If(plate.greaterThan(6.5), () => { If(n.x.lessThan(-0.8), () => put(P.left, z.add(145), float(6.7).sub(y))).ElseIf(n.x.greaterThan(0.8), () => put(P.right, float(23).sub(z), float(6.7).sub(y))); }).ElseIf(plate.lessThan(0.5), () => { If(n.y.greaterThan(0.6).and(n.x.lessThan(-0.6)).and(z.lessThan(-150)), () => put(P.barrel, z.add(242), float(4.5).sub(x.add(y).mul(0.7071)))); })
    .ElseIf(plate.lessThan(1.5), () => { If(n.y.lessThan(-0.85).and(y.lessThan(-47)), () => put(P.floor, z.add(108.5), x.add(11.5))).ElseIf(n.y.greaterThan(0.8).and(x.greaterThan(2)).and(y.greaterThan(4)).and(z.greaterThan(8)).and(z.lessThan(24)), () => put(P.bolt, z.sub(8.5), x.sub(4))); })
    .ElseIf(plate.lessThan(2.5), () => { If(n.x.lessThan(-0.7).and(z.greaterThan(250)), () => put(P.butt, z.sub(252), float(-63).sub(y))); })
    .ElseIf(plate.lessThan(3.5).and(z.greaterThan(70)), () => { const a = atan(y.sub(SCOPE_Y), x.negate()); put(P.sight, z.sub(71.5), float(5.5).sub(a.mul(19.2))); });
  const t = texture(engravingAtlas(), uvw.xy.div(vec2(...ATLAS))).level(clamp(px.mul(PX).log2().sub(0.5), 0, 6)); return select(uvw.z.greaterThan(0.5), t.rgb, vec3(0));
})();
const DUST = vec3(0.23, 0.195, 0.145);

/** One shader for all hard parts; the finish comes with the vertices (see FINISH). */
export function createHardMaterial(): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial(); m.name = 'rifle-metal'; m.envNode = environment();
  const aux: N = attribute('aux', 'vec4'), fin = aux.w, is = (k: number) => smoothstep(0.45, 0.4, abs(fin.sub(k))), blued = is(0), steel = is(1), brass = is(2), scope = is(3), rubber = is(4), horn = is(5), grey = is(7), metallic = blued.add(steel).add(brass).add(grey);
  const a: N = noise3(mm.mul(0.0061).add(fin.mul(0.21))).toVar(), b: N = noise3(mm.mul(0.034).add(fin.mul(0.13))).toVar(), c: N = noise3(mm.mul(0.21)).toVar(), e: N = engraved().toVar(), scr = scratches(mm).mul(fine(1.1)).toVar();
  // polishing lines: along the piece on flats and barrel, round it on turned parts
  const r = length(vec2(mm.x, mm.y.sub(select(mm.y.greaterThan(20), SCOPE_Y, 0)))), lines = noise3(vec3(mm.x.mul(0.31), mm.y.mul(0.31), mm.z.mul(0.004))).b.sub(0.5), rounds = noise3(vec3(r.mul(0.01), 0.3, mm.z.mul(0.42))).b.sub(0.5), brush = mix(lines, rounds, scope.mul(0.7)).mul(fine(1.6)).toVar();
  const edge = clamp(aux.x.mul(1.5).add(b.r.sub(0.5).mul(1.1)).sub(0.24), 0, 1).mul(smoothstep(0.02, 0.2, aux.x)).toVar(), hol = clamp(aux.y.add(b.r.sub(0.5).mul(0.5)), 0, 1).toVar(), handled = smoothstep(0.42, 0.72, a.r.add(b.a.sub(0.5).mul(0.3))).toVar();
  // case colours: straw, plum and blue clouds left by the hardening fire, faint after years of oil
  const fire = a.r.add(b.r.sub(0.5).mul(0.55)).toVar(), hue = mix(mix(vec3(0.115, 0.125, 0.155), vec3(0.17, 0.135, 0.165), smoothstep(0.4, 0.52, fire)), vec3(0.235, 0.195, 0.14), smoothstep(0.52, 0.66, fire));
  const blue = vec3(0.098, 0.106, 0.128).mul(c.r.sub(0.5).mul(0.3).add(1)), bare = vec3(0.56, 0.545, 0.515), tarnish = smoothstep(0.42, 0.7, fire.add(hol.mul(0.3)));
  const silver = mix(vec3(0.43, 0.415, 0.39), mix(hue, vec3(0.16), 0.35).mul(1.7), smoothstep(0.3, 0.75, b.a.mul(0.5).add(a.a.mul(0.5))).mul(0.62)).mul(c.r.sub(0.5).mul(0.16).add(1));
  let col: N = silver.mul(grey).add(blue.mul(blued)).add(bare.mul(mix(float(1), float(0.74), tarnish)).mul(steel)).add(mix(vec3(0.74, 0.52, 0.235), vec3(0.4, 0.235, 0.1), tarnish.mul(0.75)).mul(brass)).add(vec3(0.026, 0.026, 0.029).mul(scope)).add(vec3(0.021, 0.02, 0.019).mul(b.r.mul(0.6).add(0.7)).mul(rubber)).add(mix(vec3(0.028, 0.02, 0.015), vec3(0.09, 0.055, 0.03), smoothstep(0.55, 0.75, noise3(vec3(mm.x.mul(0.05), mm.y.mul(0.05), mm.z.mul(0.008))).r)).mul(horn));
  let rough: N = float(0.33).add(b.r.sub(0.5).mul(0.05)).mul(grey).add(float(0.3).add(handled.mul(-0.05)).add(tarnish.mul(0.03)).mul(blued)).add(float(0.29).add(tarnish.mul(0.04)).mul(steel)).add(float(0.25).add(tarnish.mul(0.1)).mul(brass)).add(float(0.43).add(b.r.sub(0.5).mul(0.16)).mul(scope)).add(float(0.84).mul(rubber)).add(float(0.3).add(b.r.sub(0.5).mul(0.2)).mul(horn));
  let metal: N = metallic.add(scope.mul(0.55)); rough = rough.add(brush.mul(0.22).mul(metallic.add(scope.mul(0.5)))).add(c.r.sub(0.5).mul(0.07));
  // wear: blueing goes at the edges, anodising shows aluminium, rubber greys, brass and steel brighten
  const worn = edge.mul(blued.mul(0.85).add(scope.mul(0.8))).toVar(); col = mix(col, bare.mul(0.92), worn); metal = mix(metal, float(1), worn); rough = mix(rough, float(0.31), worn); col = col.mul(edge.mul(steel.add(brass)).mul(0.22).add(1)); rough = rough.sub(edge.mul(brass.add(steel)).mul(0.06)); col = mix(col, vec3(0.075, 0.071, 0.065), rubber.mul(clamp(edge.add(smoothstep(0.5, 0.75, b.r).mul(0.35)), 0, 0.8)));
  const sk = scr.mul(metallic.mul(0.5).add(scope.mul(0.55)).add(horn.mul(0.4))).toVar(); col = mix(col, bare.mul(0.62), sk.mul(blued.add(scope)).mul(0.75)); rough = rough.add(sk.mul(0.12));
  // engraving: blackened cuts, gold in the inlays
  const inlay = smoothstep(0.35, 0.65, e.g).toVar(), depth = e.r.mul(inlay.mul(0.4).oneMinus()).toVar(); col = mix(col, vec3(0.83, 0.58, 0.225), inlay); rough = mix(rough, float(0.25), inlay); col = col.mul(clamp(depth.mul(1.3), 0, 0.93).oneMinus()).mul(e.b.mul(-0.16).add(1)); rough = rough.add(depth.mul(0.28)).add(e.b.mul(0.2)); metal = metal.mul(depth.mul(0.35).oneMinus());
  // oil and dirt in the corners, dust that settled on top, prints
  col = mix(col, vec3(0.028, 0.022, 0.016), hol.mul(0.62)); rough = mix(rough, float(0.62), hol.mul(0.55)); metal = metal.mul(hol.mul(0.6).oneMinus());
  const dry = RU.wet.mul(1.6).oneMinus().clamp(0, 1), dust = smoothstep(0.35, 1, normalGeometry.y.add(hol.mul(0.6)).add(b.r.sub(0.5).mul(rubber.mul(0.8).add(0.3)))).mul(c.g.mul(0.75).add(0.12)).mul(rubber.mul(0.46).add(0.045)).mul(dry).toVar(); col = mix(col, DUST, dust); rough = mix(rough, float(0.92), dust.mul(0.8)); metal = metal.mul(dust.oneMinus());
  const pr = prints().mul(dry.mul(0.7).add(0.3)).toVar(); rough = rough.add(pr.mul(0.2)); col = col.mul(pr.mul(-0.1).add(1));
  // inside of the tube
  const inner = smoothstep(0.5, -0.2, dot(normalize(vec2(mm.x, mm.y.sub(SCOPE_Y))), normalGeometry.xy)).mul(scope).mul(step(20, mm.y)).mul(smoothstep(0.3, 0.6, abs(normalGeometry.z).oneMinus())); col = mix(col, vec3(0.012), inner); rough = mix(rough, float(0.85), inner);
  // soot and warmth at the crown
  const crown = smoothstep(-618, -642, mm.z).mul(blued); col = col.mul(crown.mul(0.45).oneMinus()); rough = rough.add(crown.mul(0.15));
  const water = waterOn(RU.wet).toVar(), film = RU.wet.mul(0.7); rough = mix(mix(rough, rough.mul(0.55), film), float(0.05), water.w); col = col.mul(film.mul(0.12).oneMinus());
  const waves = sin(mm.z.mul(0.071).add(mm.x.mul(0.09))).add(sin(mm.z.mul(0.113).sub(mm.y.mul(0.13)).add(1.7)).mul(0.6)).add(sin(mm.y.mul(0.21).add(mm.z.mul(0.037))).mul(0.5));
  const h = brush.mul(metallic.mul(0.0000018)).add(c.r.mul(0.0000035)).sub(sk.mul(0.000006)).sub(depth.mul(fine(0.9)).mul(0.00013)).sub(e.b.mul(0.000018).mul(fine(0.4))).add(rubber.mul(c.b).mul(0.00004)).add(dust.mul(c.g).mul(0.00001)).add(waves.mul(0.0000032)).add(b.r.mul(0.0000008)); // the slow waves are the hand of the polisher
  m.colorNode = max(col, vec3(0.008)); m.roughnessNode = clamp(rough, 0.05, 1); m.metalnessNode = clamp(metal, 0, 1); m.normalNode = wetNormal(bumpNormal(h), water, 0.8); m.aoNode = aux.z.mul(0.85).add(0.15); m.maskNode = throughSight().not();
  return m;
}

/** Oiled walnut with a hand-cut chequering. */
export function createWalnut(): THREE.Material {
  const m = new THREE.MeshPhysicalNodeMaterial(); m.name = 'rifle-wood'; m.envNode = environment();
  const aux: N = attribute('aux', 'vec4'), p = mm;
  // the tree: the blank was cut beside the heart, where the figure is wild
  const n0: N = noise3(vec3(p.x.mul(0.0052), p.y.mul(0.0052), p.z.mul(0.0019))).toVar(), n1: N = noise3(vec3(p.x.mul(0.016), p.y.mul(0.016), p.z.mul(0.0031)).add(0.37)).toVar(), n2: N = noise3(vec3(p.x.mul(0.075), p.y.mul(0.075), p.z.mul(0.0042))).toVar();
  const q = vec2(p.x.mul(0.62).add(74).add(n0.a.sub(0.5).mul(46)), p.y.mul(0.92).add(p.z.mul(0.11)).add(118).add(n0.r.sub(0.5).mul(66))), ring = length(q).add(n1.r.sub(0.5).mul(7)).add(n2.r.sub(0.5).mul(1.1)).toVar();
  const yr = sin(ring.mul(1.36)).mul(0.5).add(0.5).pow(1.7).toVar(), band = smoothstep(0.44, 0.62, noise3(vec3(ring.mul(0.0125), 0.21, p.z.mul(0.0007))).r.add(n1.a.sub(0.5).mul(0.22))).toVar(), smoke = smoothstep(0.5, 0.66, noise3(vec3(ring.mul(0.034), 0.63, p.z.mul(0.0011))).a.add(n1.r.sub(0.5).mul(0.3))).toVar();
  let col: N = mix(vec3(0.2, 0.092, 0.038), vec3(0.092, 0.038, 0.0175), band); col = mix(col, vec3(0.036, 0.018, 0.011), smoke.mul(0.8)); col = col.mul(mix(float(1.22), float(0.68), yr.mul(0.75).add(0.12))).mul(n2.b.sub(0.5).mul(0.55).add(1)).mul(n0.r.sub(0.5).mul(0.7).add(1));
  // pores: short dark dashes that follow the grain
  const po = noise3(vec3(p.x.mul(0.19).add(ring.mul(0.02)), p.y.mul(0.19), p.z.mul(0.0105)).add(0.11)).toVar(), pore = smoothstep(0.63, 0.72, po.b.add(yr.mul(0.05))).mul(fine(1.4)).toVar(); col = col.mul(pore.mul(-0.44).add(1));
  // curl: waves in the fibre that light up in turn as the piece moves
  const wave = p.z.mul(0.2).add(p.y.mul(0.05)).add(n1.r.mul(9)).add(n0.a.mul(7)), tilt = sin(wave).mul(smoothstep(0.36, 0.62, n0.r.add(0.06))), local = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.sub(positionGeometry).normalize(), sun = modelWorldMatrixInverse.mul(vec4(U.sunDir, 0)).xyz, sheen = tilt.mul(local.z.add(sun.z).mul(1.15).add(0.35)); col = col.mul(sheen.mul(0.34).add(1.02)).mul(mix(vec3(1), vec3(1.12, 1, 0.86), sheen.mul(0.5).add(0.5)));
  // chequering: two families of cuts inside a scalloped border
  const gl = Math.hypot(GRIP.b[1] - GRIP.a[1], GRIP.b[2] - GRIP.a[2]), dy = (GRIP.b[1] - GRIP.a[1]) / gl, dz = (GRIP.b[2] - GRIP.a[2]) / gl, py = p.y.sub(GRIP.a[1]), pz = p.z.sub(GRIP.a[2]), gs = py.mul(dy).add(pz.mul(dz)), gu = py.mul(-dz).add(pz.mul(dy)), side = abs(p.x);
  const gripPanel = max(abs(gs.sub(45)).sub(28).add(gu.mul(gu).mul(0.022)), abs(gu.add(1)).sub(17)), arcF = atan(side, p.y.negate().sub(16)).mul(21), forePanel = max(abs(p.z.add(238)).sub(82).add(arcF.sub(20).pow(2).mul(0.06)), abs(arcF.sub(21)).sub(15.5).add(sin(p.z.mul(0.1)).mul(1.3)));
  const onGrip = p.z.greaterThan(20), pn = select(onGrip, gripPanel, forePanel).toVar(), cu = select(onGrip, gs, p.z).toVar(), cv = select(onGrip, gu, arcF).toVar(), pitch = 1.32, saw = (t: N) => abs(fract(t.div(pitch)).sub(0.5)).mul(2), d1 = saw(cu.mul(0.5).add(cv.mul(0.866))), d2 = saw(cu.mul(0.5).sub(cv.mul(0.866))), inside = smoothstep(0.1, -0.1, pn).toVar(), cutF = fine(1.7), dia = min(d1, d2).mul(cutF).add(cutF.oneMinus().mul(0.45)).toVar(), border = smoothstep(0.42, 0.2, abs(pn.sub(0.1))).add(smoothstep(0.24, 0.1, abs(pn.sub(1.15)))).clamp(0, 1).mul(fine(1.2));
  const rubbed = smoothstep(0.5, 0.75, n1.b.add(n0.r.sub(0.5).mul(0.5))); col = col.mul(mix(float(1), dia.mul(0.85).add(0.36), inside)).mul(border.mul(0.6).oneMinus());
  // life: polished where hand and cheek go, darker with sweat, dents, pale arrises, dirt in corners
  const hand = smoothstep(34, 8, abs(p.z.sub(62)).sub(14)).add(smoothstep(60, 20, abs(p.z.sub(212))).mul(smoothstep(-60, -20, p.y))).clamp(0, 1), edge = clamp(aux.x.mul(1.3).add(n1.r.sub(0.5)).sub(0.2), 0, 1), dent = smoothstep(0.17, 0.05, noise3(p.mul(0.0093).add(0.4)).g).mul(smoothstep(0.5, 0.62, n0.a)).toVar(), scr = scratches(p.mul(0.8).add(31)).mul(fine(1.2)).toVar(), hol = clamp(aux.y.mul(1.25).add(n1.r.sub(0.5).mul(0.35)), 0, 1).toVar();
  col = col.mul(hand.mul(0.16).oneMinus()); col = mix(col, vec3(0.27, 0.145, 0.068), edge.mul(0.4)); col = mix(col, vec3(0.25, 0.145, 0.075), scr.mul(0.25)); col = mix(col, vec3(0.032, 0.021, 0.013), hol.mul(0.72));
  const dry = RU.wet.mul(1.6).oneMinus().clamp(0, 1), c: N = noise3(p.mul(0.19)).toVar(), dust = inside.mul(dia.oneMinus()).mul(0.16).add(smoothstep(0.55, 1, normalGeometry.y.add(n1.r.sub(0.5).mul(0.8))).mul(0.1)).mul(c.g.mul(0.9).add(0.25)).mul(dry); col = mix(col, DUST, dust);
  const film = smoothstep(n1.r.mul(0.5), n1.r.mul(0.5).add(0.35), RU.wet).toVar(), water = waterOn(RU.wet).toVar(); col = col.mul(mix(vec3(1), vec3(0.6, 0.57, 0.55), film));
  let rough: N = mix(float(0.5), float(0.36), hand).add(yr.mul(0.05)).add(pore.mul(0.2)).add(inside.mul(0.2).mul(rubbed.oneMinus().mul(0.7).add(0.3))).add(hol.mul(0.25)).add(dust.mul(0.3)); rough = mix(rough, float(0.3), film.mul(0.7));
  const h = yr.mul(0.000005).sub(pore.mul(0.00002)).sub(dent.mul(0.00013)).sub(scr.mul(0.00002)).add(inside.mul(dia).mul(0.0003).mul(cutF)).sub(inside.mul(0.0002)).sub(border.mul(0.00022)).add(n2.r.mul(0.000008));
  m.colorNode = max(col, vec3(0.01)); m.roughnessNode = clamp(rough, 0.1, 1); m.metalnessNode = float(0); m.normalNode = wetNormal(bumpNormal(h), water, 0.7); m.aoNode = aux.z.mul(0.8).add(0.2); m.maskNode = throughSight().not();
  // rubbed oil finish: a thin coat over the wood, broken by the chequering
  m.clearcoatNode = mix(float(0.62).add(hand.mul(0.3)), float(0.06), inside).mul(hol.oneMinus()).add(film.mul(0.4)).clamp(0, 1); m.clearcoatRoughnessNode = mix(float(0.24).sub(hand.mul(0.05)).add(c.r.sub(0.5).mul(0.12)).add(prints().mul(0.25)), float(0.05), max(water.w, film.mul(0.5))); m.clearcoatNormalNode = wetNormal(bumpNormal(h.mul(0.45)), water, 0.8);
  return m;
}

/** Coated lenses. The eyepiece becomes clear once the eye is behind it. */
export function createLens(): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial(); m.name = 'rifle-glass'; m.envNode = environment();
  const front = step(mm.z, 0), c = mm.xy.sub(vec2(0, SCOPE_Y)), R = select(front.greaterThan(0.5), OBJECTIVE.r, OCULAR.r), q = c.div(R), r = length(q), nv = clamp(dot(normalView, positionViewDirection), 0, 1), up = normalize(positionWorld);
  const n = noise3(vec3(c.mul(0.021), front.mul(0.4))), smear = smoothstep(0.52, 0.72, n.r.add(n.a.sub(0.5).mul(0.3))), rim = smoothstep(0.86, 0.985, r);
  // magnesium coat: violet square on, green and amber as the glass turns away
  const coat = mix(mix(vec3(0.2, 0.05, 0.31), vec3(0.05, 0.2, 0.16), smoothstep(0.95, 0.72, nv)), vec3(0.42, 0.26, 0.09), smoothstep(0.62, 0.3, nv)).mul(smoothstep(-0.7, 1, q.y).mul(0.42).add(0.2)).mul(rim.mul(-0.5).add(1)), fres = pow(nv.oneMinus(), 4);
  // the lens elements behind throw smaller, inverted pictures of the sky
  const inward = normalize(normalWorld.mul(0.35).sub(positionWorldDirection.mul(1)).sub(normalWorld.mul(dot(normalWorld, positionWorldDirection)).mul(1.3))), ghost = skyRadiance(inward, up, float(0.2)).mul(vec3(0.02, 0.055, 0.05)).mul(smoothstep(0.75, 0.2, length(q.add(positionViewDirection.xy.mul(0.7)))));
  const water = waterOn(max(RU.wet, RU.lensWet.mul(front))).toVar(); m.colorNode = mix(mix(coat, vec3(0.9), fres), DUST.mul(0.4), rim.mul(0.5).add(smear.mul(0.05))); m.metalnessNode = float(1).sub(rim.mul(0.6)); m.roughnessNode = mix(float(0.045).add(smear.mul(0.12)).add(rim.mul(0.4)), float(0.03), water.w);
  // reticle: fine cross with heavy outer posts and a dot, seen only by an eye behind the glass
  const s = c.sub(RU.shadow.mul(1000).mul(0.12)), ax = abs(s.x), ay = abs(s.y), d = max(px.mul(0.6), 0.02), line = (v: N, w: number) => smoothstep(d.add(w), d.mul(0.2).add(w), v), post = max(line(ay, 0.13).mul(step(5.4, ax)), line(ax, 0.13).mul(step(5.4, ay)).mul(step(s.y, 0))), hair = max(line(ay, 0.018), line(ax, 0.018)), ticks = line(ax, 0.42).mul(line(abs(fract(s.y.negate().div(1.7)).sub(0.5)).mul(-1.7).add(0.85), 0.02)).mul(step(s.y, -1)).mul(step(-5.2, s.y)), mark = clamp(max(max(post, hair.mul(0.85)), ticks), 0, 1).toVar(), open = RU.pupil.mul(1000).toVar();
  const centre = c.sub(RU.shadow.mul(1000)), dark = smoothstep(open.mul(1.0), open.mul(0.93), length(centre)), eye = front.oneMinus().mul(step(0.05, open)).toVar(), clear = eye.mul(dark).mul(mark.oneMinus());
  m.maskNode = clear.lessThan(0.5); m.emissiveNode = mix(ghost, vec3(0), eye).add(vec3(1.4, 0.35, 0.08).mul(eye).mul(smoothstep(0.3, 0.18, length(s))).mul(RU.glow)); m.colorNode = mix(m.colorNode, vec3(0.004), eye); m.metalnessNode = mix(m.metalnessNode, float(0), eye); m.roughnessNode = mix(m.roughnessNode, float(1), eye); m.normalNode = wetNormal(normalView, water, 0.6);
  return m;
}
void cos; void cross; void exp; void normalWorld; void varying; void W; void min;
