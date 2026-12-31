/** Honeybees (13 mm) working a patch: hover, dart, hover. Position is a function of time and seed on the GPU. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../core/asset.ts';
import { TSL, type N } from '../core/tsl.ts';
import { U, W } from '../core/uniforms.ts';
import { noise3c } from '../core/shaderLib.ts';
import { Rng } from '../core/rng.ts';
import { norm, type V3 } from '../core/sphere.ts';
import { at, merge, spline, sweep, type Geo } from '../geo/builders.ts';
import { groundRadius, h2, instanced, perchTable, perchesNear, tangent, toView, tracked, worldSpace } from './worldSpace.ts';
const { Fn, attribute, vec3, float, sin, cos, mix, smoothstep, fract, floor, normalize, cross, dot, varying, varyingProperty, positionGeometry, abs, interleavedGradientNoise, screenCoordinate, exp, instanceIndex } = TSL;

/** `part`: x kind (0 body, 1 wing, 2 leg/eye), y along the body or wing span, z side. */
function beeGeometry(): Geo {
  const parts: Geo[] = [], mm = 0.001;
  const tag = (g: Geo, f: (x: number, y: number, z: number) => [number, number, number, number]) => { const p = g.attributes.position!, a = new Float32Array(p.count * 4); for (let i = 0; i < p.count; i++) a.set(f(p.getX(i) / mm, p.getY(i) / mm, p.getZ(i) / mm), i * 4); g.setAttribute('part', new THREE.BufferAttribute(a, 4)); return g; };
  const body = sweep(spline([[0, 0.1 * mm, -5.4 * mm], [0, 0.4 * mm, -4.2 * mm], [0, 0.7 * mm, -1.8 * mm], [0, 0.2 * mm, 0.8 * mm], [0, -0.3 * mm, 3.6 * mm], [0, -1.5 * mm, 7.4 * mm]]),
    (t) => mm * (0.12 + 1.45 * Math.exp(-(((t - 0.09) / 0.055) ** 2)) + 2.05 * Math.exp(-(((t - 0.30) / 0.098) ** 2)) + 1.95 * Math.exp(-(((t - 0.62) / 0.17) ** 2)) + 0.75 * Math.exp(-(((t - 0.86) / 0.1) ** 2))), 22, 10);
  parts.push(tag(body, (_x, _y, z) => [0, (z + 5.4) / 12.8, 0, 0]));
  for (const s of [1, -1]) {
    // wing blur: the whole swept sector as one faint, softly edged fan
    const pos: number[] = [], idx: number[] = [], uv: number[] = [], n = 8;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= 3; i++) { const b = -0.75 + (j / n) * 1.9, r = 0.8 + i * 2.9; pos.push(s * (1.2 + Math.cos(b * 0.75) * r) * mm, (1.9 + Math.sin(b) * r * 0.62) * mm, (-1.4 + r * 0.24 + Math.sin(j / n * Math.PI) * 0.5) * mm); uv.push(i / 3, j / n); }
    for (let j = 0; j < n; j++) for (let i = 0; i < 3; i++) { const a = j * 4 + i; idx.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); }
    const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); w.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); w.setIndex(idx); w.computeVertexNormals();
    parts.push(tag(w, () => [1, 0, s, 0]));
    parts.push(tag(at(sweep(spline([[s * 0.4 * mm, 0.7 * mm, -5.3 * mm], [s * 1.0 * mm, 1.3 * mm, -6.3 * mm], [s * 1.5 * mm, 0.4 * mm, -7.5 * mm]]), 0.11 * mm, 4, 3)), () => [2, 0, s, 0]));
    const eye = new THREE.SphereGeometry(0.72 * mm, 7, 5); eye.scale(0.55, 1.15, 0.8); parts.push(tag(at(eye, [s * 1.18 * mm, 0.35 * mm, -4.35 * mm]), () => [2, 1, s, 0]));
    [[-2.6, -1.4], [-1.4, 0.6], [-0.4, 3.4]].forEach(([z0, z1], k) => parts.push(tag(sweep(spline([[s * 0.9 * mm, -1 * mm, z0! * mm], [s * 2.3 * mm, -1.9 * mm, (z0! + z1!) * 0.5 * mm], [s * 1.9 * mm, (-3.6 - k * 0.5) * mm, z1! * mm]]), (t) => (k === 2 && t > 0.55 ? 0.42 : 0.17) * mm, 5, 4), () => [2, 0, s, 0])));
  }
  return merge(parts);
}

export interface BeeOptions { perSite?: number; flowers?: V3[]; radius?: number; seed?: number }

export function createBees(centres: V3[], opts: BeeOptions = {}): Asset {
  const rng = new Rng(opts.seed ?? 8), count = Math.min(24, centres.length * (opts.perSite ?? 5)), R = opts.radius ?? 0.9;
  const near = centres.flatMap((c) => perchesNear(opts.flowers, norm(c), R + 0.6)), table = perchTable(near.length ? near : undefined);
  const geo = instanced(beeGeometry(), count, { home: { size: 4, fill: (i) => [...norm(centres[i % centres.length]!), rng.range(0.9, 1.08)] }, seed: { size: 4, fill: () => [rng.next() * 91, rng.next() * 6.283, rng.next(), rng.next()] } });
  const home = attribute('home', 'vec4'), seed = attribute('seed', 'vec4'), part = attribute('part', 'vec4'), vN = varyingProperty('vec3', 'v_insectN');
  const T = U.time.div(seed.z.mul(2.4).add(1.9)).add(seed.x), k = floor(T), ph = fract(T), go = smoothstep(0.72, 0.99, ph);
  const stop = Fn(([i]: N) => {
    const up = home.xyz, e1 = tangent(up), e2 = cross(up, e1);
    if (table) { const p = table.pick(h2(seed.x.add(float(instanceIndex)), i)); return p.add(normalize(p).mul(0.018)).add(e1.mul(h2(seed.y, i).sub(0.5).mul(0.03))); }
    const d = normalize(up.mul(22).add(e1.mul(h2(seed.x, i).sub(0.5).mul(R * 2))).add(e2.mul(h2(seed.y.add(4), i).sub(0.5).mul(R * 2))));
    return d.mul(groundRadius(d).add(h2(seed.x.add(7), i).mul(0.26)).add(0.20));
  });
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  m.positionNode = tracked(Fn(() => {
    const a = stop(k), b = stop(k.add(1)), up = normalize(a), t = U.time, s = seed.y, e1 = tangent(up), e2 = cross(up, e1), d = b.sub(a), len = d.length();
    const arc = up.mul(sin(go.mul(3.1416)).mul(len.mul(0.22).add(0.02)));
    const jit = e1.mul(sin(t.mul(3.1).add(s)).mul(0.010).add(sin(t.mul(7.7).add(s.mul(3))).mul(0.0035))).add(e2.mul(cos(t.mul(2.7).add(s.mul(2))).mul(0.010).add(sin(t.mul(8.9).add(s)).mul(0.003)))).add(up.mul(sin(t.mul(4.3).add(s.mul(5))).mul(0.006)));
    const P = mix(a, b, go).add(arc).add(jit).toVar();
    const y0 = h2(seed.x, k).mul(6.283), y1 = h2(seed.x, k.add(1)).mul(6.283), hd = (y: N) => e1.mul(cos(y)).add(e2.mul(sin(y))), flat = d.sub(up.mul(dot(d, up)));
    const face = normalize(mix(mix(hd(y0), normalize(flat.add(e1.mul(1e-4))), smoothstep(0.55, 0.76, ph)), hd(y1), smoothstep(0.93, 1, ph)).add(e2.mul(0.002)));
    const dart = sin(go.mul(3.1416)), pitch = float(0.35).sub(dart.mul(0.65)), right = normalize(cross(face, up)), z = face.negate(), Y = up.mul(cos(pitch)).add(z.mul(sin(pitch))), Z = z.mul(cos(pitch)).sub(up.mul(sin(pitch)));
    const p = positionGeometry.mul(home.w).mul(smoothstep(0, 0.12, W.calm.sub(fract(seed.y.mul(3.7)).mul(0.8)))), n = attribute('normal', 'vec3');
    vN.assign(toView(right.mul(n.x).add(Y.mul(n.y)).add(Z.mul(n.z))));
    return P.add(right.mul(p.x)).add(Y.mul(p.y)).add(Z.mul(p.z));
  })());
  const kind = varying(part.x), al = varying(part.y), wuv = varying(attribute('uv', 'vec2')), obj = varying(positionGeometry), isWing = smoothstep(0.4, 0.6, kind).mul(smoothstep(1.6, 1.4, kind));
  m.normalNode = normalize(vN);
  const fuzz = noise3c(obj.mul(260)).b, bands = smoothstep(0.35, 0.65, sin(al.mul(56).add(fuzz.mul(0.8))).mul(0.5).add(0.5)).mul(smoothstep(0.42, 0.47, al)).mul(smoothstep(0.98, 0.84, al));
  const thorax = smoothstep(0.16, 0.22, al).mul(smoothstep(0.46, 0.40, al));
  const c = mix(mix(vec3(0.018, 0.012, 0.008), vec3(0.34, 0.165, 0.040), bands), mix(vec3(0.11, 0.070, 0.030), vec3(0.30, 0.205, 0.095), fuzz), thorax);
  m.colorNode = mix(mix(c, vec3(0.015, 0.011, 0.009), smoothstep(1.4, 1.6, kind)), vec3(0.55, 0.53, 0.48), isWing);
  m.roughnessNode = mix(mix(0.42, 0.9, thorax), 0.3, isWing);
  // two smeared stroke ends are denser than the middle of the sweep
  const ends = exp(abs(wuv.y.sub(0.5)).sub(0.42).mul(9).pow(2).negate()), wa = ends.mul(0.20).add(0.09).mul(smoothstep(0, 0.2, wuv.x)).mul(smoothstep(1.02, 0.86, wuv.x));
  m.opacityNode = mix(float(1), smoothstep(0, 0.001, wa.sub(interleavedGradientNoise(screenCoordinate.xy.add(U.frame.mod(64).mul(5.588))))), isWing);
  m.alphaTest = 0.5;
  const o = new THREE.Mesh(geo, m); o.receiveShadow = true;
  return { object: worldSpace(o) };
}
