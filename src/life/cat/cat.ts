/** Sleeping ginger-and-white farm cat: sculpted SDF skin, shell fur, guard hairs, breathing, ear and tail twitches. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import { TSL, type N } from '../../core/tsl.ts';
import { U } from '../../core/uniforms.ts';
import { noise3, rotateAround } from '../../core/shaderLib.ts';
import { smoothstep as sstep } from '../../core/noise.ts';
import { norm, type V3 } from '../../core/sphere.ts';
import { add, evalParts, furLength, gradient, groomAt, polygonise, sdf, tail } from './sculpt.ts';
import { buildEar, earAxis, earPivot } from './ears.ts';
import { buildFace } from './face.ts';
import { COAT_MIN, COAT_SIZE, bakeCoat } from './coat.ts';
import { FurMaterial } from './FurMaterial.ts';
import { tracked } from '../worldSpace.ts';
const { Fn, attribute, positionGeometry, normalGeometry, vec3, vec4, float, instanceIndex, texture3D, varying, mix, smoothstep, fract, exp, cameraViewMatrix, modelWorldMatrix, positionWorld, cameraPosition, clamp, select } = TSL;

/** Long coat on trunk and tail; face, ears and paws get by with fewer layers and finer triangles. */
const SHELLS_LONG = 12, SHELLS_SHORT = 6;

interface Skin { geo: THREE.BufferGeometry; G: number[]; I: number[] }

function buildSkin(): Skin {
  const { pos: P, idx: I } = polygonise(0.0163, 0.30), N = P.map((p) => gradient(p)), G: number[] = [], A: number[] = [], X: number[] = [];
  const aoAt = (p: V3, n: V3) => { let o = 0, w = 1; for (const h of [0.008, 0.02, 0.042, 0.075]) { const q = add(p, n, h), d = Math.min(sdf(q), Math.max(q[1], 0) + 0.0); o += w * Math.max(0, h - d) / h; w *= 0.72; } return Math.max(0.2, 1 - o * 0.35); };
  P.forEach((p, i) => {
    const n = N[i]!, ao = aoAt(p, n); evalParts(p); const g = groomAt(p, n), L = furLength(p), m = evalParts(p);
    const breath = Math.exp(-(((p[0] - 0.02) / 0.085) ** 2 + ((p[2] - 0.085) / 0.075) ** 2)) * sstep(0.01, 0.08, p[1]);
    const tw = m.tail < 0.004 ? Math.pow(sstep(tail.total - 0.15, tail.total, tail.s), 1.4) : 0;
    G.push(...g, L); A.push(0, tw, breath, 0); X.push(ao);
  });
  for (const side of [1, -1]) {
    const ear = buildEar(side), base = P.length;
    for (const v of ear.verts) {
      P.push(v.p); N.push(v.n); const up = earAxis(side), g = norm(add(up, v.n, -(up[0] * v.n[0] + up[1] * v.n[1] + up[2] * v.n[2])));
      const L = v.inner > 0.5 ? 0.0022 * (1 - v.v) : 0.0036 - 0.0018 * v.v; G.push(...g, L);
      A.push(side * sstep(0.06, 0.5, v.v), 0, 0, v.inner); X.push(v.inner ? 0.24 + 0.66 * v.v : 0.75 + 0.25 * v.v);
    }
    for (const i of ear.idx) I.push(base + i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N.flat(), 3));
  geo.setAttribute('groom', new THREE.Float32BufferAttribute(G, 4)); geo.setAttribute('anim', new THREE.Float32BufferAttribute(A, 4)); geo.setAttribute('cavity', new THREE.Float32BufferAttribute(X, 1));
  geo.setIndex(I);
  return { geo, G, I };
}

/** Quick asymmetric twitch inside a long period. */
const pulse = (t: N, period: number, at: number, w: number): N => { const x = fract(t.div(period)).mul(period).sub(at).div(w); return exp(x.mul(x).negate()); };
const deform = /*@__PURE__*/ Fn(([p, n, a]: N) => {
  const t = U.time, q = p.toVar();
  const ph = fract(t.div(2.75)), b = smoothstep(0, 0.36, ph).mul(float(1).sub(smoothstep(0.42, 0.95, ph)));
  q.addAssign(n.mul(0.6).add(vec3(0.1, 0.5, 0.25)).mul(b.mul(a.z).mul(0.0058)));
  const e = pulse(t, 7.3, 3.1, 0.055).add(pulse(t, 7.3, 3.32, 0.05).mul(0.7)), e2 = pulse(t, 11.9, 6.4, 0.07);
  for (const s of [1, -1]) {
    const piv = vec3(...earPivot(s)), w = clamp(a.x.mul(s), 0, 1), ang = (s > 0 ? e : e2).mul(0.5 * s).mul(w);
    q.assign(select(w.greaterThan(0.001), piv.add(rotateAround(q.sub(piv), vec3(...earAxis(s)), ang)), q));
  }
  const f = pulse(t, 9.7, 4.0, 0.34).sub(pulse(t, 9.7, 4.75, 0.38).mul(0.45)).add(pulse(t, 9.7, 5.5, 0.3).mul(0.5));
  q.addAssign(vec3(0.004, 0.030, -0.010).mul(f.max(0).add(f.min(0).mul(0.12)).mul(a.y)));
  return q;
});

export function createCat(): Asset {
  const skin = buildSkin(), group = new THREE.Group(); let tris = skin.I.length / 3;
  const groom = attribute('groom', 'vec4'), anim = attribute('anim', 'vec4'), cavity = varying(attribute('cavity', 'float'));
  {
    const coatTex = bakeCoat(), coatAt = (p: N): N => { const c = texture3D(coatTex, p.sub(vec3(...COAT_MIN)).div(vec3(...COAT_SIZE)), float(0)); return vec4(c.rgb.mul(c.rgb), c.a); };
    const inner = varying(anim.w), root = varying(positionGeometry), len = varying(groom.w);
    const tangentView = varying(cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(groom.xyz.mul(0.85).add(normalGeometry.mul(0.35)), 0))).xyz);
    const shade = (m: FurMaterial, h: N, c: N) => {
      const pink = vec3(0.48, 0.285, 0.225), hair = c.rgb.mul(mix(0.72, 1.18, c.a));
      m.colorNode = mix(hair, pink.mul(mix(0.55, 1, cavity)), inner.mul(0.85)).mul(mix(0.82, 1.06, h));
      m.hairTangentView = tangentView; m.heightNode = h; m.cavityNode = cavity;
    };
    const skinM = new FurMaterial(); skinM.positionNode = tracked(deform(positionGeometry, normalGeometry, anim)); shade(skinM, float(0), coatAt(root)); skinM.occlusionNode = mix(0.6, 0.85, smoothstep(0.004, 0.001, len));
    (skinM as N).castShadowPositionNode = deform(positionGeometry.add(normalGeometry.mul(groom.w.mul(0.45))), normalGeometry, anim);
    const s0 = new THREE.Mesh(skin.geo, skinM); s0.castShadow = s0.receiveShadow = true; s0.renderOrder = -1; group.add(s0);

    const long: number[] = [], short: number[] = [];
    for (let i = 0; i < skin.I.length; i += 3) {
      const t = skin.I.slice(i, i + 3) as [number, number, number], L = Math.max(...t.map((v) => skin.G[v * 4 + 3]!));
      (L < 0.0078 ? short : long).push(...t);
    }
    const coatDepth = (index: number[], shells: number) => {
      const m = new FurMaterial(), hi = float(shells).sub(float(instanceIndex)).div(shells), h = varying(hi);
      const lie = groom.xyz.mul(hi.mul(hi).mul(0.75).add(hi.mul(0.35))), lift = normalGeometry.mul(hi.mul(0.62));
      m.positionNode = tracked(deform(positionGeometry.add(lie.add(lift).mul(groom.w)), normalGeometry, anim));
      const c = coatAt(root), far = smoothstep(1.2, 3.2, cameraPosition.sub(positionWorld).length());
      shade(m, h, c); m.occlusionNode = mix(0.45, 1.0, h.pow(0.8));
      m.opacityNode = Fn(() => {
        const bend = noise3(root.mul(9)).rba.sub(0.5).mul(h.mul(0.0022)), q = root.add(bend);
        const strand = float(1).sub(mix(noise3(q.mul(128)).g, noise3(q.zxy.mul(71).add(0.37)).g, far.mul(0.8).add(0.1)));
        const reach = c.a.sub(0.5).mul(0.55).add(noise3(root.mul(23)).r.sub(0.5).mul(0.5));
        return strand.sub(h.sub(reach.mul(h)).mul(0.62)).add(0.18).sub(0.5).mul(8).add(0.5).clamp(0, 1);
      })();
      m.alphaTest = 0.5;
      const g = new THREE.InstancedBufferGeometry(); for (const k of Object.keys(skin.geo.attributes)) g.setAttribute(k, skin.geo.attributes[k]!);
      g.setIndex(index); g.instanceCount = shells;
      const o = new THREE.Mesh(g, m); o.receiveShadow = true; group.add(o);
    };
    coatDepth(long, SHELLS_LONG); coatDepth(short, SHELLS_SHORT);
    tris = skin.I.length / 3 + (long.length * SHELLS_LONG + short.length * SHELLS_SHORT) / 3;
  }
  const face = buildFace(), fm = new THREE.MeshStandardNodeMaterial(), tint = attribute('tint', 'vec4');
  fm.colorNode = tint.rgb; fm.roughnessNode = tint.a;
  const f = new THREE.Mesh(face, fm); f.receiveShadow = true; group.add(f);
  tris += face.index!.count / 3; group.userData.triangles = tris;
  return { object: group, colliders: [{ x: 0, z: 0, r: 0.2, height: 0.2 }] };
}
