/**
 * Rain on things. `wetten` wraps the finished nodes of an existing material, so every surface keeps its own look when dry
 * (the wet branch is skipped entirely) and answers water in its own way: porous stuff darkens in patches, sealed stuff
 * carries beads and running drops, leaves turn glossy.
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { U, W } from '../core/uniforms.ts';
import { hash31, noise3c } from '../core/shaderLib.ts';
const { Fn, If, vec2, vec3, vec4, float, floor, fract, mix, smoothstep, clamp, max, abs, dot, normalize, length, select, step, positionWorld, positionView, positionGeometry, normalGeometry, normalWorldGeometry, normalView, materialColor, materialRoughness, transformNormalToView, sin } = TSL;
export type WetKind = 'porous' | 'cloth' | 'sealed' | 'skin' | 'leaf';

/** 0 under the farmhouse and porch roofs, 1 in the open. */
export const openSky = /*@__PURE__*/ Fn(([p]: N) => {
  const q = W.house.mul(vec4(p, 1)).xyz.toVar(), z = q.z.sub(0.6);
  const main = smoothstep(2.12, 2.04, abs(q.x)).mul(smoothstep(1.78, 1.7, abs(z))).mul(smoothstep(0.02, -0.06, q.y.sub(4).add(abs(z).mul(0.8))));
  const porch = smoothstep(2.26, 2.18, abs(q.x)).mul(smoothstep(-2.42, -2.34, q.z)).mul(smoothstep(-1, -1.06, q.z)).mul(smoothstep(0, -0.05, q.y.sub(2.49).sub(q.z.add(1).mul(0.18))));
  return max(main, porch).oneMinus();
});

/** Sitting beads: slope of their domes in xy, coverage in z. `q` metres in the plane of the surface. */
const beads = (q: N, size: number, seed: number, amount: N): N => {
  const g = q.div(size), c = floor(g), f = fract(g), h = hash31(vec3(c, seed)).toVar(), r = h.z.mul(0.24).add(0.13).mul(amount.mul(0.5).add(0.6)), d = f.sub(h.xy.mul(0.5).add(0.25)).div(r).toVar(), l = length(d);
  const on = smoothstep(1, 0.86, l).mul(step(fract(h.x.mul(7.13).add(h.y.mul(3.7))), amount.mul(0.9)));
  return vec3(d.mul(on), on);
};
/** Drops that gather, let go and run down, each in its own lane, with a thin wet trail. */
const runs = (q: N, amount: N): N => {
  const W0 = 0.021, lane = floor(q.x.div(W0)), h = hash31(vec3(lane, 3.7, 1.9)).toVar(), len = 0.34, y = q.y.div(len).add(U.time.mul(h.y.mul(0.16).add(0.05)).mul(amount)).add(h.x.mul(17)), row = floor(y), k = hash31(vec3(lane, row, 5.3)).toVar();
  // y falls with time, so the head sits low in its cell and the trail above it
  const fy = fract(y).sub(0.18).mul(len), fx = fract(q.x.div(W0)).sub(0.5).add(sin(q.y.mul(62).add(h.z.mul(6))).mul(0.1)).mul(W0), r = k.x.mul(0.0016).add(0.0021), d = vec2(fx, fy.mul(select(fy.greaterThan(0), 0.55, 1))).div(r).toVar();
  const on = step(k.z, amount.mul(0.75)).toVar(), head = smoothstep(1, 0.85, length(d)).mul(on), trail = smoothstep(r.mul(0.55), r.mul(0.2), abs(fx)).mul(smoothstep(0.2, 0.01, fy)).mul(step(0, fy)).mul(on).mul(0.35);
  return vec3(d.mul(head).add(vec2(fx.div(r).mul(trail), 0)), max(head, trail));
};

/** xy bead slope, z water film, w beads. */
function water(kind: WetKind, amount: N): N {
  const beaded = kind === 'sealed' || kind === 'skin';
  return Fn(() => {
    const out = vec4(0).toVar(), px = max(length(positionView.dFdx()), length(positionView.dFdy())).toVar(), P = positionGeometry, ng = normalGeometry;
    If(amount.greaterThan(0.004), () => {
      const up = normalize(positionWorld), face = dot(normalWorldGeometry, up), n = noise3c(P.mul(1.9)).toVar(), m = noise3c(P.mul(7.3));
      const reach = kind === 'porous' ? smoothstep(-0.75, 0.55, face.add(n.r.sub(0.5).mul(1.3))) : kind === 'cloth' ? smoothstep(-0.9, 0.45, face.add(n.r.sub(0.5))) : smoothstep(-0.8, 0.1, face.add(m.r.sub(0.5).mul(0.5)));
      const k = amount.mul(reach).mul(openSky(positionWorld)).toVar(), edge = n.r.mul(0.5).add(m.r.mul(0.5)).toVar();
      // patches join up as more water arrives
      const film = kind === 'porous' || kind === 'cloth' ? smoothstep(edge.mul(0.85), edge.mul(0.85).add(0.32), k.mul(1.18)) : k;
      out.z.assign(film);
      if (beaded) If(px.lessThan(0.0042), () => {
        const flat = abs(ng.y).greaterThan(0.62), sideX = abs(ng.x).greaterThan(abs(ng.z)), q = select(flat, P.xz, select(sideX, P.zy, P.xy)).toVar(), skin = kind === 'skin', near = (skin ? smoothstep(2.1, 1.25, px.div(max(max(length(P.dFdx()), length(P.dFdy())), 1e-6))) : float(1)).mul(smoothstep(0.0042, 0.0012, px)); // stretched skin carries no beads
        const a = beads(q, skin ? 0.0046 : 0.0075, 1.3, k).toVar(), b = beads(q.add(0.31), skin ? 0.0094 : 0.0165, 7.7, k.mul(0.75)).toVar(); a.assign(mix(a, b, b.z));
        If(flat.not(), () => { const r = runs(q, k).toVar(); a.assign(mix(a, r, clamp(r.z.mul(2), 0, 1))); });
        out.xy.assign(a.xy.mul(near).mul(kind === 'skin' ? 0.34 : 0.85)); out.w.assign(a.z.mul(near));
      });
    });
    return out;
  })();
}

export function wetten(mat: THREE.Material, kind: WetKind) {
  const m = mat as N; if (m.userData.wet || m.isMeshBasicNodeMaterial) return; m.userData.wet = kind;
  if (kind === 'leaf') {
    const c = m.colorNode, r = float(m.roughnessNode ?? 0.5), s = float(m.specularStrengthNode ?? 1), t = m.translucencyNode, k = W.wetLeaf;
    if (c) m.colorNode = c.mul(k.mul(-0.22).add(1)); if (t) m.translucencyNode = t.mul(k.mul(-0.14).add(1));
    m.roughnessNode = mix(r, r.mul(0.42), k); m.specularStrengthNode = s.mul(k.mul(1.5).add(1)); return;
  }
  const amount = kind === 'cloth' ? W.wetCloth : kind === 'porous' ? W.wetWood : W.wetMetal, w = water(kind, amount).toVar();
  const color = m.colorNode ?? materialColor, rough = m.roughnessNode ? float(m.roughnessNode) : materialRoughness, normal = m.normalNode;
  const dark = kind === 'porous' ? vec3(0.5, 0.505, 0.53) : kind === 'cloth' ? vec3(0.46, 0.48, 0.52) : kind === 'skin' ? vec3(0.9, 0.88, 0.87) : vec3(0.86);
  m.colorNode = kind === 'sealed' && m.transparent ? color : vec4(color).xyz.mul(mix(vec3(1), dark, w.z)); if (m.transparent && m.colorNode !== color && m.opacityNode === null) m.colorNode = vec4(m.colorNode, vec4(color).w);
  m.roughnessNode = kind === 'porous' ? mix(rough, rough.mul(0.42), w.z.mul(w.z)) : kind === 'cloth' ? mix(rough, rough.mul(0.66), w.z) : mix(mix(rough, rough.mul(0.42).add(0.04), w.z), float(0.06), w.w);
  if (kind === 'sealed' || kind === 'skin') {
    const ng = normalGeometry, flat = abs(ng.y).greaterThan(0.62), sideX = abs(ng.x).greaterThan(abs(ng.z));
    const obj = select(flat, vec3(w.x, 0, w.y), select(sideX, vec3(0, w.y, w.x), vec3(w.x, w.y, 0)));
    m.normalNode = normalize((normal ?? normalView).add(transformNormalToView(normalize(ng.add(obj))).sub(transformNormalToView(ng))));
  }
}

/** Decide by the material itself what kind of surface it is. */
export function wettenAll(root: THREE.Object3D, rule: (m: THREE.Material, o: THREE.Object3D) => WetKind | null) {
  root.traverse((o) => { const mm = (o as THREE.Mesh).material; for (const m of Array.isArray(mm) ? mm : mm ? [mm] : []) { if (m.userData.wet) continue; const k = rule(m, o); if (k) wetten(m, k); } });
}
void vec2;
