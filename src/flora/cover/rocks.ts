/** Fieldstones and boulders: a sphere worn by planar fractures, bedding steps and rounding, resting partly in the soil. */
import * as THREE from 'three/webgpu';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng.ts';
import { fbm, perlin, ridged } from '../../core/noise.ts';
import { TSL, type N } from '../../core/tsl.ts';
import { bumpNormal, noise3c } from '../../core/shaderLib.ts';
import { type CoverPlacement } from './plantMaterial.ts';
const { attribute, float, vec3, mix, smoothstep, normalWorld, positionGeometry, dot, clamp, max } = TSL;

export interface RockShape { sx: number; sy: number; sz: number; planes: number; round: number; bedding: number; sink: number; seed: number }
/** Unit-ish rock (largest horizontal extent 1), ground plane at y = 0, `sink` of its height buried. */
export function rockGeometry(s: RockShape, detail: number): THREE.InstancedBufferGeometry {
  const src = new THREE.IcosahedronGeometry(1, detail); src.deleteAttribute('uv'); src.deleteAttribute('normal');
  const g = mergeVertices(src, 1e-4), P = g.attributes.position!, r = new Rng(s.seed), n = P.count;
  const pl = Array.from({ length: s.planes }, () => { const z = r.range(-0.75, 1), a = r.range(0, Math.PI * 2), q = Math.sqrt(1 - z * z); return { n: [q * Math.cos(a), z, q * Math.sin(a)] as const, d: r.range(0.58, 0.9) }; });
  const o = s.seed * 1.37, cav = new Float32Array(n), v = new THREE.Vector3(), d = new THREE.Vector3();
  let mx = 0;
  for (let i = 0; i < n; i++) {
    d.fromBufferAttribute(P, i).normalize(); let R = 1;
    // smooth minimum over the fracture planes: small `round` keeps arrises crisp
    let acc = 0; const k = 1 / s.round;
    for (const p of pl) { const c = d.x * p.n[0] + d.y * p.n[1] + d.z * p.n[2]; acc += Math.exp(-k * (c > 0.05 ? Math.min(3, p.d / c) : 3)); }
    acc += Math.exp(-k); R = -Math.log(acc) / k;
    const w = perlin(d.x * 1.3 + o, d.y * 1.3, d.z * 1.3) * 0.08;
    R += w + 0.035 * fbm(d.x * 4.3 + o, d.y * 4.3, d.z * 4.3, 4) - 0.05 * Math.pow(ridged(d.x * 2.2, d.y * 2.2 + o, d.z * 2.2, 3), 3);
    v.copy(d).multiplyScalar(R);
    if (s.bedding) { const q = v.y * 5.5 + 0.7 * perlin(v.x * 2 + o, v.y, v.z * 2), f = q - Math.floor(q); const st = s.bedding * (THREE.MathUtils.smoothstep(f, 0.0, 0.16) - 1) * 0.07; v.x *= 1 + st; v.z *= 1 + st; cav[i] = -st * 9; }
    const cr = 1 - Math.abs(fbm(d.x * 1.9 + o * 2, d.y * 1.9, d.z * 1.9 + 4, 3)) * 16; // a few deep joints
    if (cr > 0) { v.multiplyScalar(1 - 0.05 * cr); cav[i] = Math.max(cav[i]!, cr); }
    v.set(v.x * s.sx, v.y * s.sy, v.z * s.sz); P.setXYZ(i, v.x, v.y, v.z); mx = Math.max(mx, Math.abs(v.x), Math.abs(v.z));
  }
  let lo = 1e9, hi = -1e9; for (let i = 0; i < n; i++) { P.setXYZ(i, P.getX(i) * 0.5 / mx, P.getY(i) * 0.5 / mx, P.getZ(i) * 0.5 / mx); lo = Math.min(lo, P.getY(i)); hi = Math.max(hi, P.getY(i)); }
  const y0 = lo + (hi - lo) * s.sink; for (let i = 0; i < n; i++) P.setY(i, P.getY(i) - y0);
  g.computeVertexNormals();
  const ix = Array.from(g.index!.array), keep: number[] = []; // drop triangles far under the soil
  for (let i = 0; i < ix.length; i += 3) if (Math.max(P.getY(ix[i]!), P.getY(ix[i + 1]!), P.getY(ix[i + 2]!)) > -0.07) keep.push(ix[i]!, ix[i + 1]!, ix[i + 2]!);
  const out = new THREE.InstancedBufferGeometry(), aux = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { aux[i * 4] = Math.min(1, cav[i]!); aux[i * 4 + 1] = Math.max(0, P.getY(i) / (hi - y0)); aux[i * 4 + 2] = (s.seed % 17) / 17; }
  out.setAttribute('position', P); out.setAttribute('normal', g.attributes.normal!); out.setAttribute('paux', new THREE.BufferAttribute(aux, 4));
  out.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(keep, 1) : new THREE.Uint16BufferAttribute(keep, 1)); out.instanceCount = 0;
  return out;
}

const PEBBLE: RockShape[] = [
  { sx: 1, sy: 0.62, sz: 0.78, planes: 7, round: 0.054, bedding: 0, sink: 0.38, seed: 3 },
  { sx: 0.8, sy: 0.75, sz: 1, planes: 11, round: 0.027, bedding: 0, sink: 0.42, seed: 7 },
  { sx: 1, sy: 0.4, sz: 0.7, planes: 9, round: 0.030, bedding: 1, sink: 0.4, seed: 12 },
  { sx: 0.9, sy: 0.66, sz: 1, planes: 5, round: 0.078, bedding: 0, sink: 0.45, seed: 19 },
  { sx: 1, sy: 0.55, sz: 0.55, planes: 10, round: 0.030, bedding: 0, sink: 0.35, seed: 27 },
  { sx: 0.95, sy: 0.85, sz: 0.9, planes: 13, round: 0.024, bedding: 0.6, sink: 0.5, seed: 34 },
];
export const rock = (v: number, lod: number) => rockGeometry(PEBBLE[v]!, lod ? 2 : 7);
const BOULDER: RockShape[] = [
  { sx: 1, sy: 0.72, sz: 0.76, planes: 9, round: 0.030, bedding: 0.5, sink: 0.28, seed: 101 },
  { sx: 0.82, sy: 0.85, sz: 1, planes: 13, round: 0.024, bedding: 0, sink: 0.3, seed: 109 },
  { sx: 1, sy: 0.5, sz: 0.66, planes: 10, round: 0.027, bedding: 1, sink: 0.3, seed: 117 },
  { sx: 0.9, sy: 0.95, sz: 0.78, planes: 12, round: 0.030, bedding: 0, sink: 0.26, seed: 126 },
  { sx: 1, sy: 0.6, sz: 0.9, planes: 7, round: 0.054, bedding: 0, sink: 0.36, seed: 133 },
  { sx: 0.7, sy: 0.7, sz: 1, planes: 11, round: 0.024, bedding: 0.8, sink: 0.3, seed: 142 },
  { sx: 1, sy: 0.8, sz: 0.8, planes: 8, round: 0.042, bedding: 0, sink: 0.33, seed: 151 },
  { sx: 0.88, sy: 0.55, sz: 1, planes: 14, round: 0.021, bedding: 0.3, sink: 0.3, seed: 163 },
  { sx: 1, sy: 0.9, sz: 0.72, planes: 10, round: 0.030, bedding: 0.6, sink: 0.28, seed: 172 },
];
export const boulder = (v: number, lod: number) => rockGeometry(BOULDER[v]!, lod ? 9 : 26);

/** Weathered sandstone/granite with crustose lichen, moss where water lingers and a soil-stained foot. */
export function rockMaterial(place: CoverPlacement): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 }); m.name = 'rock';
  m.positionNode = place.position;
  const aux = attribute('paux', 'vec4'), rnd = place.rand, size = rnd.w, up = TSL.normalize(TSL.positionWorld);
  const p = positionGeometry.mul(size).add(vec3(rnd.x.mul(3.1), rnd.y.mul(5.3), aux.z.mul(7))); // metres, decorrelated per stone
  const a = noise3c(p.mul(1.35)), b = noise3c(p.mul(5.1).add(0.37)), c = noise3c(p.mul(17)), f = noise3c(p.mul(47));
  const nUp = dot(normalWorld, up), h = positionGeometry.y.mul(size); // height above the soil, metres
  const grey = mix(vec3(0.115, 0.112, 0.104), vec3(0.205, 0.185, 0.15), smoothstep(0.35, 0.65, a.r)).mul(mix(0.78, 1.18, rnd.y));
  const warm = mix(grey, vec3(0.17, 0.115, 0.068), smoothstep(0.52, 0.76, b.r).mul(0.5).mul(rnd.x.mul(0.8).add(0.2)));
  const grain = mix(0.8, 1.2, c.r).mul(mix(0.7, 1.32, f.r)).mul(mix(0.9, 1.1, b.b)), speck = smoothstep(0.7, 0.78, f.b), mica = smoothstep(0.3, 0.22, f.a);
  // joints: near-planar fractures that wander, open only in places
  const j1 = dot(p, vec3(0.42, 0.81, 0.3)).mul(3.1).add(b.r.mul(0.3)).add(a.g.mul(0.35)), j2 = dot(p, vec3(-0.75, 0.2, 0.62)).mul(2.3).add(b.a.mul(0.32)).add(a.r.mul(0.5)), line = (x: N, w: N): N => smoothstep(w, w.mul(0.25), TSL.fract(x).sub(0.5).abs());
  const crack = max(line(j1, a.b.sub(0.42).mul(0.13).max(0.0015)).mul(smoothstep(0.45, 0.56, a.b)), line(j2, a.a.sub(0.45).mul(0.12).max(0.0015)).mul(smoothstep(0.48, 0.58, a.a))).mul(smoothstep(0.12, 0.35, size));
  let col: N = warm.mul(grain).add(speck.mul(0.06)).mul(float(1).sub(mica.mul(0.35)));
  col = col.mul(float(1).sub(aux.x.mul(0.5))).mul(float(1).sub(crack.mul(0.7)));
  // crustose lichen: ragged thalli with a paler growing edge, on light-facing dry rock
  const lf = noise3c(p.mul(2.15).add(0.71)), cell = lf.g.add(b.r.sub(0.5).mul(0.5)).add(c.r.sub(0.5).mul(0.16)), exposure = smoothstep(0.02, 0.09, h).mul(smoothstep(-0.35, 0.35, nUp));
  const pick = smoothstep(0.4, 0.56, a.r.add(rnd.x.mul(0.18)));
  const thal = smoothstep(0.34, 0.31, cell).mul(pick).mul(exposure), rim = smoothstep(0.2, 0.31, cell).mul(thal);
  const lich = mix(vec3(0.17, 0.18, 0.125), vec3(0.32, 0.335, 0.255), rim).mul(mix(0.6, 1.3, c.r)).mul(mix(0.8, 1.2, f.r));
  col = mix(col, lich, thal.mul(0.86));
  const oc = noise3c(p.mul(3.6).add(0.13)), orange = smoothstep(0.24, 0.2, oc.g.add(c.a.sub(0.5).mul(0.3)).add(b.r.sub(0.5).mul(0.2))).mul(smoothstep(0.54, 0.64, lf.r)).mul(exposure);
  col = mix(col, vec3(0.31, 0.14, 0.018).mul(mix(0.55, 1.3, c.r)), orange.mul(0.85));
  // moss: at the foot, in joints and on ledges; strength per stone from local moisture (rand.z)
  const wet = rnd.z, mossAt = smoothstep(0.13, 0.0, h.sub(b.r.sub(0.4).mul(0.16)).div(max(size, 0.15)).mul(0.9)).mul(1.1).add(aux.x.mul(0.55)).add(smoothstep(0.55, 1, nUp).mul(0.42)).mul(wet.mul(1.25).add(0.05)).mul(smoothstep(0.02, 0.3, size).mul(0.45).add(0.55));
  const moss = smoothstep(0.5, 0.68, mossAt.add(a.r.sub(0.5).mul(1.1)).add(c.r.sub(0.5).mul(0.3))).mul(smoothstep(-0.5, 0, nUp));
  col = mix(col, mix(vec3(0.014, 0.024, 0.005), vec3(0.066, 0.08, 0.014), c.r.mul(0.5).add(f.r.mul(0.6))), moss);
  const soil = smoothstep(0.035, 0.0, h.add(b.r.sub(0.5).mul(0.05)));
  col = mix(col, vec3(0.085, 0.06, 0.04).mul(mix(0.7, 1.2, c.r)), soil.mul(0.8).mul(float(1).sub(moss.mul(0.7))));
  m.colorNode = col;
  m.roughnessNode = clamp(float(0.86).add(moss.mul(0.12)).sub(speck.mul(0.18)).add(c.r.sub(0.5).mul(0.2)), 0.5, 1);
  m.aoNode = clamp(smoothstep(-0.02, 0.09, h).mul(0.55).add(0.45).mul(float(1).sub(aux.x.mul(0.45))), 0, 1);
  m.normalNode = bumpNormal(c.r.mul(0.0016).add(f.r.mul(0.0011)).add(b.r.mul(0.004)).sub(crack.mul(0.004)).add(thal.mul(0.0006)).add(moss.mul(f.r.mul(0.0035).add(c.r.mul(0.003)).add(0.0012))));
  return m;
}
