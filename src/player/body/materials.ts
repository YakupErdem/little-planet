/** Denim, boot leather and straw for the driver. */
import * as THREE from 'three/webgpu';
import { TSL } from '../../core/tsl.ts';
import { W } from '../../core/uniforms.ts';
import { bumpNormal, noise3 } from '../../core/shaderLib.ts';
const { attribute, uv, vec3, float, mix, smoothstep, positionGeometry, positionView, max, abs, sin, fract, step, normalView, positionViewDirection } = TSL;
const pixel = () => max(positionView.dFdx().length(), positionView.dFdy().length());

export function createDenimMaterial(): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), a = attribute('aA', 'vec4'), p = positionGeometry, u = uv(), ao = a.x, wear = a.y, deep = a.z, hem = a.w, n = noise3(p.mul(3.3)), f = noise3(p.mul(17)), g = noise3(p.mul(71));
  const T = 0.0011, fade = smoothstep(T * 0.8, T * 0.2, pixel()), tw = sin(u.x.add(u.y.mul(0.55)).div(T).mul(Math.PI * 2)).mul(0.5).add(0.5), slub = noise3(vec3(u.x.mul(170), u.y.mul(5), 0.2)).a, fall = noise3(vec3(u.x.mul(34), u.y.mul(1.7), 0.6)).r;
  const k = wear.add(n.r.sub(0.5).mul(0.22)).add(fall.sub(0.5).mul(0.34)).add(f.r.sub(0.5).mul(0.08)).add(0.2).clamp(0, 1);
  let c = mix(vec3(0.062, 0.098, 0.178), vec3(0.27, 0.335, 0.42), k.mul(k).mul(0.55).add(k.mul(0.45))); c = c.mul(slub.sub(0.5).mul(0.26).add(1)).mul(mix(float(1), tw.mul(0.55).add(0.72), fade)).mul(deep.mul(-0.3).add(1)).mul(g.r.sub(0.5).mul(0.16).add(1));
  const dirt = smoothstep(0.5, 0.86, n.b.mul(0.3).add(f.r.mul(0.32)).add(hem.mul(0.46)).add(wear.mul(0.12))).mul(0.5); c = mix(c, vec3(0.19, 0.145, 0.095), dirt); c = mix(c, vec3(0.1, 0.12, 0.055), smoothstep(0.66, 0.75, f.a).mul(hem.mul(0.5).add(0.12)).mul(0.6)); // soil and grass stains
  const fuzz = float(1).sub(max(normalView.dot(positionViewDirection), 0)).pow(3).mul(0.28); m.colorNode = c.mul(ao.mul(0.35).add(0.65)).mul(fuzz.add(1));
  m.normalNode = bumpNormal(tw.mul(0.00014).mul(fade).add(f.r.mul(0.00018)).add(g.r.mul(0.0001)).add(slub.mul(0.0001))); m.roughnessNode = float(0.93).sub(wear.mul(0.07)); m.aoNode = ao; return m;
}

export function createLeatherMaterial(): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial(), a = attribute('aA', 'vec4'), p = positionGeometry, u = uv(), ao = a.x, wear = a.y, low = a.z, id = a.w, is = (k: number) => step(k - 0.1, id).mul(step(id, k + 0.1)), n = noise3(p.mul(5)), f = noise3(p.mul(27)), g = noise3(p.mul(vec3(105, 118, 111)).add(f.xyz.mul(0.4)));
  const scuff = smoothstep(0.55, 0.75, noise3(p.mul(vec3(38, 90, 34))).r.mul(0.6).add(wear.mul(0.42))).add(wear.mul(0.3)).clamp(0, 1), sole = is(0.25), belt = is(0.5), brace = is(0.75), brass = is(1);
  let c = mix(vec3(0.108, 0.056, 0.03), vec3(0.155, 0.088, 0.05), n.r); c = mix(c, vec3(0.275, 0.195, 0.135), scuff.mul(0.75)); c = mix(c, vec3(0.034, 0.031, 0.029), sole);
  c = mix(c, mix(vec3(0.062, 0.035, 0.02), vec3(0.17, 0.1, 0.058), wear.mul(0.8).add(f.r.sub(0.5))), belt); const web = sin(u.y.mul(Math.PI * 2 / 0.0021)).mul(0.5).add(0.5); c = mix(c, mix(vec3(0.115, 0.045, 0.032), vec3(0.2, 0.1, 0.072), wear.mul(0.7).add(f.r.sub(0.4)).clamp(0, 1)).mul(web.mul(0.25).add(0.85)).mul(mix(1, 0.6, smoothstep(0.0095, 0.0105, abs(u.x)).mul(smoothstep(0.0125, 0.0115, abs(u.x))))), brace);
  const mud = smoothstep(0.35, 0.62, low.mul(0.62).add(W.bootMud.mul(0.45)).add(n.b.mul(0.2)).add(f.r.mul(0.32)).sub(ao.mul(0.08))).mul(brace.add(belt).add(brass).oneMinus().clamp(0, 1)); c = mix(c, mix(vec3(0.185, 0.14, 0.092), vec3(0.085, 0.06, 0.036), W.bootMud).mul(f.g.mul(0.5).add(0.7)), mud.mul(0.8)); c = mix(c, vec3(0.46, 0.34, 0.16), brass);
  m.colorNode = c.mul(ao.mul(0.35).add(0.65)); m.metalnessNode = brass.mul(0.92); m.normalNode = bumpNormal(g.g.mul(-0.00016).add(f.r.mul(0.0005)).add(web.mul(0.0002).mul(brace)).mul(brass.oneMinus()));
  m.roughnessNode = mix(float(0.55).add(scuff.mul(0.2)).add(mud.mul(0.35)).add(brace.mul(0.3)).add(f.r.sub(0.5).mul(0.3)), float(0.34), brass).clamp(0.3, 0.97); m.aoNode = ao; return m;
}

export function createStrawMaterial(): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), a = attribute('aux', 'vec4'), u = uv(), p = positionGeometry, ao = a.x, id = a.y, band = step(0.9, id), lining = step(0.6, id).mul(step(id, 0.9)), n = noise3(p.mul(4)), f = noise3(p.mul(21)), px = pixel();
  // plaited braid sewn in a spiral: each round overlaps the next, straws cross at forty degrees
  const R = 0.0062, row = u.y.add(u.x.mul(0.01)).div(R), ri = row.floor(), rf = fract(row), fade = smoothstep(0.0021, 0.0006, px), rowFade = smoothstep(0.006, 0.002, px);
  const s1 = u.x.div(0.0042).add(rf.sub(0.5).mul(1.15)), s2 = u.x.div(0.0042).sub(rf.sub(0.5).mul(1.15)), up = step(rf, 0.5), q = mix(s2, s1, up), cell = q.floor(), strand = fract(q), hump = sin(strand.mul(Math.PI)), tone = noise3(vec3(cell.mul(0.173), ri.mul(0.311), up.mul(0.37))).r;
  let c = mix(vec3(0.35, 0.235, 0.105), vec3(0.52, 0.41, 0.235), tone.mul(1.5).sub(0.25).clamp(0, 1).mul(0.7).add(n.r.mul(0.3))); c = mix(c, vec3(0.37, 0.325, 0.255), smoothstep(0.4, 0.7, n.r).mul(0.6)); // sun-greyed
  c = c.mul(mix(float(1), hump.mul(0.45).add(0.62), fade)).mul(mix(float(1), smoothstep(0, 0.13, rf).mul(0.42).add(0.6), rowFade));
  const sweat = smoothstep(0.045, 0.0, abs(u.y.sub(0.155))).mul(f.r.mul(0.8).add(0.2)); c = mix(c, vec3(0.2, 0.125, 0.06), sweat.mul(0.5).mul(band.oneMinus())); c = mix(c, vec3(0.17, 0.125, 0.075), smoothstep(0.58, 0.75, f.r.mul(0.6).add(n.b.mul(0.4))).mul(0.4)); // finger marks and dust
  const rib = sin(u.x.mul(Math.PI * 2 / 0.0017)).mul(0.5).add(0.5); c = mix(c, mix(vec3(0.036, 0.029, 0.025), vec3(0.105, 0.083, 0.066), f.r.mul(0.7).add(n.r.mul(0.3))).mul(mix(float(1), rib.mul(0.4).add(0.8), fade)), band); c = mix(c, vec3(0.1, 0.062, 0.038), lining);
  m.colorNode = c.mul(ao.mul(0.4).add(0.6)); m.aoNode = ao; const h = hump.mul(0.00055).mul(fade).add(rf.mul(smoothstep(1, 0.8, rf)).mul(0.0009).mul(rowFade)); m.normalNode = bumpNormal(mix(h, rib.mul(0.0002).mul(fade), band.add(lining).clamp(0, 1)).add(f.r.mul(0.0008))); m.roughnessNode = mix(float(0.62).add(f.r.sub(0.5).mul(0.3)), float(0.9), band); return m;
}
