/** Displaced cube-sphere in frustum-cullable chunks, plus the layered ground material. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { PLANET_RADIUS as R } from '../core/constants.ts';
import { terrainHeight } from '../core/baked.ts';
import { noise3c, pondDepth, surfaceA, surfaceB } from '../core/shaderLib.ts';
import { W } from '../core/uniforms.ts';
import { openSky } from '../weather/wetness.ts';
import type { CutMask } from './CutMask.ts';
const { Fn, positionWorld, normalize, vec3, float, mix, smoothstep, clamp, max, min, abs, normalWorldGeometry, cameraPosition, transformNormalToView, floor } = TSL;

/** Cube-face frame: outward normal and two axes, right-handed. */
export const FACES: readonly { n: THREE.Vector3; t: THREE.Vector3; b: THREE.Vector3 }[] = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
].map(([x, y, z]) => { const n = new THREE.Vector3(x, y, z), t = Math.abs(n.y) > 0.5 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(n); return { n, t, b: n.clone().cross(t) }; });
/** Equal-angle cube mapping; s,t in [-1,1]. */
export const faceDir = (f: (typeof FACES)[number], s: number, t: number, out: THREE.Vector3) => out.copy(f.n).addScaledVector(f.t, Math.tan((s * Math.PI) / 4)).addScaledVector(f.b, Math.tan((t * Math.PI) / 4)).normalize();

export function createTerrain(cut: CutMask): THREE.Group {
  const group = new THREE.Group(); group.name = 'terrain';
  const material = groundMaterial(cut), CH = 4, SEG = 66, d = new THREE.Vector3(), W = SEG + 1;
  const index: number[] = [];
  for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) { const a = j * W + i; index.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
  const idx = new THREE.BufferAttribute(new Uint16Array(index), 1);
  const at = (f: (typeof FACES)[number], s: number, t: number) => { faceDir(f, s, t, d); return d.multiplyScalar(R + terrainHeight(d.x, d.y, d.z)); };
  for (const f of FACES) for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CH; cx++) {
    const pos = new Float32Array(W * W * 3), nor = new Float32Array(W * W * 3), e = 2 / (CH * SEG), dx = new THREE.Vector3(), dy = new THREE.Vector3();
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const s = -1 + (2 * (cx + i / SEG)) / CH, t = -1 + (2 * (cy + j / SEG)) / CH, o = (j * W + i) * 3;
      dx.copy(at(f, s + e, t)).sub(at(f, s - e, t)); dy.copy(at(f, s, t + e)).sub(at(f, s, t - e)); dx.cross(dy).normalize().toArray(nor, o); at(f, s, t).toArray(pos, o);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m);
  }
  return group;
}

function groundMaterial(cut: CutMask): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial(); m.name = 'ground';
  const dir = normalize(positionWorld), A = surfaceA(dir).toVar('sA'), B = surfaceB(dir).toVar('sB'), C = cut.sample(dir).toVar('sC');
  const p = positionWorld, macro = noise3c(p.mul(0.11)).toVar('nMacro'), mid = noise3c(p.mul(0.9)).toVar('nMid'), fine = noise3c(p.mul(4.3)).toVar('nFine'), grit = noise3c(p.mul(17)).toVar('nGrit');
  const soil = smoothstep(0.28, 0.72, B.x.add(mid.r.sub(0.5).mul(0.5)).add(fine.a.sub(0.5).mul(0.35))).toVar('soilK');
  // rain soaks in unevenly; the banks of puddles stay dark and slick
  const pond = pondDepth(dir).toVar('sPond'), rain = W.wetSoil.mul(openSky(p)).toVar('sRain'), bank = smoothstep(-0.05, 0.004, pond.add(mid.r.sub(0.5).mul(0.03))).mul(smoothstep(0.02, 0.2, W.puddle)).toVar('sBank');
  const soak = max(smoothstep(mid.r.mul(0.7), mid.r.mul(0.7).add(0.35), rain.mul(1.12)), bank).toVar('sSoak'), wet = max(A.w, soak.mul(0.95));
  // embedded pebbles: worley cells, only where soil is exposed
  const peb = smoothstep(0.42, 0.22, fine.g.add(mid.b.mul(0.22))).mul(smoothstep(0.35, 0.7, mid.a.add(soil.mul(0.25)))).mul(soil).toVar('peb');
  m.colorNode = Fn(() => {
    const dirtDry = vec3(0.235, 0.17, 0.11), dirtWet = vec3(0.07, 0.047, 0.03);
    const dirt = mix(dirtDry, dirtWet, clamp(wet.mul(0.95).add(macro.r.sub(0.5)), 0, 1)).mul(grit.r.mul(0.7).add(0.62)).mul(fine.r.mul(0.6).add(0.7));
    const stone = mix(vec3(0.24, 0.225, 0.2), vec3(0.36, 0.33, 0.28), mid.b).mul(grit.b.mul(0.5).add(0.72));
    // thatch: matted dead stems and moss that show between living blades
    const thatch = mix(vec3(0.05, 0.058, 0.02), vec3(0.115, 0.098, 0.043), clamp(B.y.add(fine.b.sub(0.5).mul(0.9)), 0, 1)).mul(grit.a.mul(0.9).add(0.5));
    const under = clamp(A.z.mul(1.2), 0, 1); // creeping leaves and moss close the gaps where the sward is dense
    const moss = mix(thatch, mix(vec3(0.03, 0.052, 0.013), vec3(0.055, 0.082, 0.024), grit.a), max(under.mul(0.72), smoothstep(0.5, 0.85, wet.add(mid.a.sub(0.5).mul(0.6))).mul(0.75)));
    const clip = mix(moss, vec3(0.135, 0.15, 0.05).mul(grit.r.mul(0.9).add(0.5)), C.x.mul(smoothstep(0.35, 0.65, fine.a.add(mid.r.sub(0.5)))).mul(0.65));
    const col = mix(clip, dirt, soil).toVar();
    col.assign(mix(col, stone, peb.mul(0.85)));
    col.mulAssign(mix(float(1), 0.62, soak.mul(soil.oneMinus().mul(0.6).add(0.12)))); return col.mul(mix(float(1), 0.72, C.y.mul(0.8)));
  })();
  m.roughnessNode = clamp(mix(float(0.96), 0.62, soil.mul(smoothstep(0.55, 0.95, wet))).sub(peb.mul(0.2)).add(grit.b.sub(0.5).mul(0.15)).sub(soak.mul(soil.mul(0.3).add(0.12))).sub(bank.mul(soil).mul(0.18)), 0.16, 1);
  // Direct occlusion between grass stems is handled by the blades; the soil under them only sees part of the sky.
  m.aoNode = mix(float(1), mix(0.26, 0.55, C.x), clamp(A.z.mul(A.y), 0, 1).mul(soil.oneMinus()));
  // Relief from real slopes in world space. Screen derivatives are constant over 2 x 2 pixels, which the upscaler would show as blocks.
  const relief = (q: N): N => {
    // slopes of a linearly filtered texture jump at every texel and draw a weave: ease inside each texel, and turn the fine layer off the grid
    const eased = (x: N) => { const c = x.mul(64).sub(0.5), i = floor(c), w = c.sub(i); return noise3c(i.add(w.mul(w).mul(w.mul(-2).add(3))).add(0.5).div(64)); };
    const turned = vec3(q.x.mul(0.8).sub(q.z.mul(0.6)), q.x.mul(0.36).add(q.y.mul(0.8)).add(q.z.mul(0.48)), q.x.mul(0.48).sub(q.y.mul(0.6)).add(q.z.mul(0.64)));
    const f = eased(q.mul(4.3)), g = eased(turned.mul(11)), mb = mid.b;
    const pb = smoothstep(0.42, 0.22, f.g.add(mb.mul(0.22))).mul(smoothstep(0.35, 0.7, mid.a.add(soil.mul(0.25)))).mul(soil);
    return f.r.mul(0.012).add(g.r.mul(0.0045)).add(pb.mul(0.011)).sub(C.y.mul(0.012).mul(abs(f.b.sub(0.5)).mul(2).add(0.5)));
  };
  m.normalNode = Fn(() => {
    const n = normalize(normalWorldGeometry).toVar(), t = normalize(n.cross(vec3(0.31, 0.89, 0.34))).toVar(), b = n.cross(t).toVar();
    // the step grows with distance: relief finer than a pixel fades instead of sparkling
    const e = positionWorld.sub(cameraPosition).length().mul(0.0022).clamp(0.003, 0.06).toVar(), h0 = relief(p).toVar();
    const hx = relief(p.add(t.mul(e))).sub(h0).div(e).mul(0.6), hy = relief(p.add(b.mul(e))).sub(h0).div(e).mul(0.6);
    return transformNormalToView(normalize(n.sub(t.mul(hx)).sub(b.mul(hy))));
  })();
  void max; void min; void (0 as N);
  return m;
}
