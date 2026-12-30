/** Fireflies: slow J-shaped arcs with a yellow-green pulse at the bottom of each; only on the night side. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../core/asset.ts';
import { TSL, type N } from '../core/tsl.ts';
import { U, W } from '../core/uniforms.ts';
import { Rng } from '../core/rng.ts';
import { dot as dot3, norm, siteDir, SUN_DIR, type V3 } from '../core/sphere.ts';
import { SITES } from '../world/layout.ts';
import { NO_VELOCITY, groundRadius, tangent, worldSpace } from './worldSpace.ts';
const { Fn, attribute, vec2, vec3, vec4, float, sin, cos, smoothstep, fract, floor, normalize, dot, cross, varyingProperty, positionGeometry, max, min, length, exp, cameraProjectionMatrix, cameraViewMatrix, viewportSize, clamp } = TSL;

export interface FireflyOptions { centres?: V3[]; seed?: number }

export function createFireflies(count = 60, opts: FireflyOptions = {}): Asset {
  const rng = new Rng(opts.seed ?? 13), centres = opts.centres ?? [SITES.bench.dir, SITES.bench.dir, siteDir(-36, 14), siteDir(-31, 37), SITES.pineB.dir, SITES.deadTree.dir], homes: V3[] = [];
  while (homes.length < count) { // two thirds gather round the night-side sites, the rest roam
    let d: V3;
    if (rng.next() < 0.68) { const c = centres[rng.int(0, centres.length - 1)]!, s = 0.10; d = norm([c[0] + rng.gauss() * s, c[1] + rng.gauss() * s, c[2] + rng.gauss() * s]); } else d = siteDir(-14 - 62 * Math.sqrt(rng.next()), rng.range(0, 360));
    if (dot3(d, SUN_DIR) < -0.2) homes.push(d);
  }
  const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(count * 4), b = new Float32Array(count * 4);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  homes.forEach((h, i) => { a.set([...h, rng.range(4.6, 7.8)], i * 4); b.set([rng.next() * 50, rng.next() * 6.283, rng.next(), rng.next()], i * 4); });
  g.setAttribute('home', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('seed', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = count;
  const home = attribute('home', 'vec4'), seed = attribute('seed', 'vec4'), vC = varyingProperty('vec3', 'v_flyC'), vQ = varyingProperty('vec3', 'v_flyQ');
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); m.blending = THREE.AdditiveBlending; m.mrtNode = NO_VELOCITY;
  m.vertexNode = Fn(() => {
    const t = U.time, up = home.xyz, e1 = tangent(up), e2 = cross(up, e1), T = t.div(home.w).add(seed.x), ph = fract(T), k = floor(T);
    const x = sin(t.mul(0.19).add(seed.y)).mul(1.3).add(sin(t.mul(0.43).add(seed.y.mul(3))).mul(0.45)), z = cos(t.mul(0.16).add(seed.y.mul(2))).mul(1.3).add(cos(t.mul(0.51).add(seed.y.mul(4))).mul(0.4));
    // dip, then climb while glowing: the classic J
    const s = ph.sub(0.32), j = s.mul(s).mul(5).clamp(0, 0.35).mul(smoothstep(1, 0.6, ph)), h = seed.z.mul(0.9).add(0.35).add(sin(t.mul(0.33).add(seed.y.mul(5))).mul(0.22)).add(j);
    const d = normalize(up.mul(22).add(e1.mul(x)).add(e2.mul(z))), p = d.mul(groundRadius(d).add(max(h, 0.15))).toVar();
    const jit = fract(sin(k.mul(12.98).add(seed.x)).mul(43758.5)), on = smoothstep(0.24, 0.30, ph).mul(smoothstep(0.50, 0.33, ph)).mul(jit.mul(0.5).add(0.6)); // quick rise, slow fall
    const flicker = sin(t.mul(23).add(seed.x.mul(9))).mul(0.06).add(0.97), dark = smoothstep(-0.139, -0.225, dot(d, U.sunDir)).mul(W.calm);
    const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1))).toVar(), px = cameraProjectionMatrix.element(1).y.mul(viewportSize.y).mul(0.5).div(max(clip.w, 0.05));
    const lamp = px.mul(0.0021), core = max(lamp, 1.25), halo = clamp(px.mul(0.024), 9, 70), e = on.mul(flicker).mul(dark); // lantern ~4 mm
    vC.assign(vec3(0.56, 0.92, 0.075).mul(e)); vQ.assign(vec3(positionGeometry.xy, core.div(halo)));
    // energy: keep brightness per lantern constant once it is smaller than a pixel
    vC.mulAssign(min(lamp.div(core).pow(2), 1).mul(0.8).add(0.2).mul(smoothstep(0.12, 0.5, clip.w)));
    return vec4(clip.xy.add(positionGeometry.xy.mul(halo).mul(vec2(2).div(viewportSize)).mul(clip.w)), clip.zw).mul(select(e.greaterThan(0.002), 1, 0));
  })();
  const r = length(vQ.xy), c = r.div(vQ.z), soft = float(1).sub(r).clamp(0, 1);
  m.colorNode = vC.mul(exp(c.mul(c).mul(0.8).negate()).mul(3.2).add(exp(r.mul(5).negate()).mul(soft).mul(soft).mul(0.5))); m.opacityNode = float(1);
  const o = new THREE.Mesh(g, m); o.renderOrder = 22;
  return { object: worldSpace(o) };
}
const select = TSL.select as N;
