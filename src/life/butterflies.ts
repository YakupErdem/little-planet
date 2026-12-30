/**
 * Butterflies: three species, one instanced draw each. Flight, flapping, landing and wing bending are pure
 * functions of time and seed in the vertex shader; the CPU does nothing per frame.
 */
import * as THREE from 'three/webgpu';
import type { Asset } from '../core/asset.ts';
import { TSL, type N } from '../core/tsl.ts';
import { U, W } from '../core/uniforms.ts';
import { Rng } from '../core/rng.ts';
import { norm, type V3 } from '../core/sphere.ts';
import { merge, spline, sweep, type Geo } from '../geo/builders.ts';
import { FoliageMaterial } from '../materials/FoliageMaterial.ts';
import { SPECIES, cellUv, outline, wingAtlas, type Species } from './wingAtlas.ts';
import { frameStep, groundRadius, h2, instanced, perchTable, perchesNear, tangent, toView, tracked, worldSpace } from './worldSpace.ts';
const { Fn, attribute, uv, vec2, vec3, float, sin, cos, mix, smoothstep, fract, floor, normalize, cross, dot, varying, varyingProperty, texture, frontFacing, select, abs, positionGeometry, clamp, instanceIndex } = TSL;

/** Wings lie flat in XZ (-Z forward) in metres. `part`: x wing side (0 body), y normalised radius, z hindwing, w species row. */
function geometry(sp: Species, row: number): Geo {
  const parts: Geo[] = [], S = sp.span;
  const tag = (g: Geo, f: (i: number) => [number, number, number, number]) => { const n = g.attributes.position!.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set(f(i), i * 4); g.setAttribute('part', new THREE.BufferAttribute(a, 4)); return g; };
  for (const side of [1, -1]) for (const hind of [0, 1]) {
    const seg = 26, rings = [0.35, 0.68, 1], o = outline(hind ? sp.hind : sp.fore, seg), pos: number[] = [0, 0, 0], uv: number[] = [...cellUv(hind, row, 0, 0)], idx: number[] = [], rad: number[] = [0];
    for (const r of rings) for (let i = 1; i < seg; i++) {
      const x = o[i]![0] * r, y = o[i]![1] * r, camber = 0.05 * Math.sin(Math.min(1, x * 1.1) * Math.PI) * (1 - y * y);
      pos.push(side * x * S, camber * S - hind * 0.0006, -y * S); uv.push(...cellUv(hind, row, x, y)); rad.push(Math.hypot(x, y));
    }
    const m = seg - 1;
    for (let i = 0; i < m - 1; i++) { idx.push(0, 1 + i, 2 + i); for (let r = 0; r < rings.length - 1; r++) { const a = 1 + r * m + i, b = a + m; idx.push(a, b, a + 1, a + 1, b, b + 1); } }
    if (side < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const up = g.attributes.normal!; let s = 0; for (let i = 0; i < up.count; i++) s += up.getY(i); if (s < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
    parts.push(tag(g, (i) => [side, rad[i]!, hind, row]));
  }
  const L = S * 0.40, body = sweep(spline([[0, 0.0008, -L * 0.95], [0, 0.0012, -L * 0.55], [0, 0.0006, 0], [0, -0.0006, L * 0.7], [0, -0.0016, L * 1.35]]), (t) => S * (0.012 + 0.052 * Math.exp(-(((t - 0.10) / 0.07) ** 2)) + 0.066 * Math.exp(-(((t - 0.33) / 0.13) ** 2)) + 0.040 * Math.exp(-(((t - 0.68) / 0.22) ** 2))), 14, 7);
  parts.push(tag(body, (i) => [0, body.attributes.position!.getZ(i) / S, 0, row]));
  for (const s of [1, -1]) {
    const a = sweep(spline([[s * 0.0006, 0.0014, -L * 0.95], [s * S * 0.11, 0.0030, -L * 1.6], [s * S * 0.20, 0.0036, -L * 2.25]]), (t) => (t > 0.88 ? 0.00036 : 0.00013), 6, 3);
    parts.push(tag(a, () => [0, 9, 0, row]));
  }
  // normals of wings stay analytic; positions in `part` drive the hinge
  return merge(parts);
}

export interface ButterflyOptions { /** World positions of flower heads to land on. */ perches?: V3[]; /** Radius of each patch, metres. */ radius?: number; seed?: number }

export function createButterflies(count: number, centres: V3[], opts: ButterflyOptions = {}): Asset {
  const group = new THREE.Group(), rng = new Rng(opts.seed ?? 21), R = opts.radius ?? 1.7, near = centres.flatMap((c) => perchesNear(opts.perches, norm(c), R + 0.8)), table = perchTable(near.length ? near : undefined);
  const tex = wingAtlas(), n3 = [0.4, 0.33, 0.27].map((k) => Math.round(k * count)); n3[0] = count - n3[1]! - n3[2]!;
  let first = 0;
  SPECIES.forEach((sp, row) => {
    const cnt = n3[row]!; if (cnt <= 0) return;
    const geo = instanced(geometry(sp, row), cnt, {
      home: { size: 4, fill: (i) => [...norm(centres[(i * 7 + row * 3) % centres.length]!), rng.range(0.86, 1.12)] },
      seed: { size: 4, fill: () => [rng.next() * 97, rng.next() * 6.283, rng.next(), rng.next()] },
    });
    const home = attribute('home', 'vec4'), seed = attribute('seed', 'vec4'), part = attribute('part', 'vec4');
    const T = U.time.mul(sp.speed).add(seed.x.mul(3)), period = seed.z.mul(16).add(24); // one sortie and one rest per period
    const cyc = T.div(period), k = floor(cyc), ph = fract(cyc);
    const rest = smoothstep(0.70, 0.765, ph).mul(float(1).sub(smoothstep(0.955, 0.99, ph))); // 1 while sitting
    /** World position of the thorax at time offset dt. */
    const path = Fn(([dt]: N) => {
      const t = T.add(dt), a = seed.y, up = home.xyz, e1 = tangent(up), e2 = cross(up, e1);
      const x = sin(t.mul(0.41).add(a)).mul(0.62).add(sin(t.mul(0.93).add(a.mul(2.3))).mul(0.34)).add(sin(t.mul(2.9).add(a.mul(5.1))).mul(0.10)).add(sin(t.mul(5.3).add(a.mul(1.7))).mul(0.035));
      const z = cos(t.mul(0.37).add(a.mul(1.9))).mul(0.62).add(sin(t.mul(1.07).add(a.mul(3.7))).mul(0.32)).add(cos(t.mul(3.3).add(a.mul(2.9))).mul(0.09)).add(cos(t.mul(4.7).add(a.mul(4.3))).mul(0.04));
      const h = float(0.72).add(sin(t.mul(0.53).add(a.mul(2.1))).mul(0.30)).add(sin(t.mul(1.9).add(a.mul(3.3))).mul(0.13)).add(sin(t.mul(4.1).add(a)).mul(0.05)).add(seed.w.mul(0.12));
      const d = normalize(up.mul(22).add(e1.mul(x.mul(R))).add(e2.mul(z.mul(R))));
      const fly = d.mul(groundRadius(d).add(clamp(h, 0.2, 1.4)));
      let sit: N;
      if (table) { // every insect owns its own subset of flowers, so two never share one
        const own = Math.floor(table.count / count), gid = float(instanceIndex).add(first), h = h2(seed.x.add(k.mul(1.37)), 3.1);
        sit = table.pick(own > 0 ? gid.add(floor(h.mul(own)).mul(count)).add(0.5).div(table.count) : h);
      }
      else { const q = normalize(up.mul(22).add(e1.mul(h2(seed.x, k).sub(0.5).mul(R * 1.7))).add(e2.mul(h2(seed.x.add(9.2), k).sub(0.5).mul(R * 1.7)))); sit = q.mul(groundRadius(q).add(0.27)); }
      const w = smoothstep(0.70, 0.765, ph).mul(float(1).sub(smoothstep(0.955, 0.99, ph)));
      return mix(fly, sit.add(up.mul(0.003)), w);
    });
    const vN = varyingProperty('vec3', 'v_insectN');
    const m = new FoliageMaterial();
    m.positionNode = tracked(Fn(() => {
      const P = path(float(0)).toVar(), up = normalize(P), vel = path(float(0.09)).sub(path(float(-0.03))).toVar();
      const flat = vel.sub(up.mul(dot(vel, up))), e1 = tangent(up), yaw = h2(seed.x, k).mul(6.283), still = e1.mul(cos(yaw)).add(cross(up, e1).mul(sin(yaw)));
      const fwd = normalize(mix(normalize(flat.add(still.mul(1e-3))), still, smoothstep(0.6, 1, rest)).add(still.mul(0.001))).toVar(), right = normalize(cross(fwd, up));
      // flap in bouts, glide between them; sitting wings breathe slowly open and shut
      const f = U.time.mul(sp.flap * 6.2832).mul(home.w).add(seed.y), bout = smoothstep(-0.35, 0.25, sin(U.time.mul(1.55).add(seed.y.mul(3.1))).add(sin(U.time.mul(2.7).add(seed.x)).mul(0.6)));
      const amp = mix(0.10, 1.0, bout).mul(float(1).sub(smoothstep(0.5, 0.95, rest)));
      const side = part.x, r = part.y, isWing = abs(side);
      const phase = f.sub(r.mul(0.55)).sub(part.z.mul(0.35)), stroke = sin(phase).add(sin(phase.mul(2)).mul(0.16));
      const flying = mix(0.30, 0.34, bout).add(stroke.mul(amp).mul(1.02));
      const bask = mix(sp.perchOpen[0], sp.perchOpen[1], smoothstep(-0.7, 0.7, sin(U.time.mul(0.9).add(seed.y))));
      const ang = mix(flying, bask, smoothstep(0.75, 1, rest)).mul(isWing);
      const p = positionGeometry.mul(home.w).mul(smoothstep(0, 0.12, W.calm.sub(fract(seed.y.mul(3.7)).mul(0.8)))), ca = cos(ang), sa = sin(ang);
      const lx = p.x.mul(ca).sub(p.y.mul(sa).mul(side)), ly = p.x.mul(side).mul(sa).add(p.y.mul(ca));
      const q = mix(p, vec3(lx, ly, p.z), isWing);
      const n0 = attribute('normal', 'vec3'), nr = mix(n0, vec3(n0.x.mul(ca).sub(n0.y.mul(sa).mul(side)), n0.x.mul(side).mul(sa).add(n0.y.mul(ca)), n0.z), isWing);
      const pitch = mix(float(0.32).add(stroke.mul(amp).mul(0.07)), 0.12, rest), cp = cos(pitch), spn = sin(pitch);
      const B = up, zax = fwd.negate(), Y = B.mul(cp).add(zax.mul(spn)), Z = zax.mul(cp).sub(B.mul(spn));
      const bob = sin(f.add(0.9)).mul(amp).mul(0.0045);
      vN.assign(toView(right.mul(nr.x).add(Y.mul(nr.y)).add(Z.mul(nr.z))));
      return P.add(up.mul(bob)).add(right.mul(q.x)).add(Y.mul(q.y)).add(Z.mul(q.z));
    })(), () => path(float(0)).sub(path(frameStep.mul(-sp.speed))));
    const wing = varying(abs(part.x)), along = varying(part.y), above = frontFacing;
    m.normalNode = normalize(vN).mul(select(above, 1, -1));
    const c = texture(tex, uv().add(vec2(select(above, 0, 0.5).mul(wing), 0))), hair = mix(vec3(0.016, 0.013, 0.010), vec3(0.085, 0.066, 0.048), smoothstep(0.1, -0.35, along).mul(0.6));
    const albedo = mix(hair, c.rgb.mul(c.rgb), wing); m.colorNode = albedo; m.roughnessNode = float(0.55);
    m.translucencyNode = albedo.mul(wing.mul(sp.name === 'cabbage white' ? 0.55 : 0.30)); m.specularStrengthNode = float(sp.name === 'common blue' ? 0.8 : 0.25).mul(mix(0.4, 1, wing));
    const o = new THREE.Mesh(geo, m); o.receiveShadow = true; o.castShadow = true; group.add(o); first += cnt;
  });
  return { object: worldSpace(group) };
}
