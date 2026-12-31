/**
 * GPU grass. No blade is ever stored: each draw instance is a ~1 m patch of the planet, and the vertex
 * shader derives every blade from hashes of (patch, blade id): root, species, clump, length, posture,
 * wind, mowing state and vehicle contact. The CPU only culls patches against frustum and horizon and
 * sorts them into detail rings. Within a ring blades fade out by rank as distance grows while the rest
 * widen, so there is no popping between levels.
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { PLANET_RADIUS as R } from '../core/constants.ts';
import { terrainHeight } from '../core/baked.ts';
import { hash31, noise3c, pondDepth, surfaceA, surfaceB, windAt } from '../core/shaderLib.ts';
import { U, W } from '../core/uniforms.ts';
import { worldVelocityMRT } from '../core/velocity.ts';
import { FoliageMaterial } from '../materials/FoliageMaterial.ts';
import { layBasis, type CutMask } from '../world/CutMask.ts';
import { FACES, faceDir } from '../world/Terrain.ts';
import { Rng } from '../core/rng.ts';
import { MOWER } from '../vehicle/spec.ts';
import type { Quality } from '../core/quality.ts';
const { Fn, If, attribute, vec2, vec3, vec4, float, floor, fract, tan, normalize, cross, dot, mix, smoothstep, clamp, max, min, sin, cos, select, abs, varyingProperty, cameraViewMatrix, sqrt, positionWorld, length, step } = TSL;

const FACE_N = 32;
/** Many narrow rings: a blade faded out by distance still costs its vertices, so each ring holds hardly more than its inner edge shows.
 * Ring outer distance (m), blade segments, and share of full density still needed at the ring's inner edge. */
const RINGS = [
  { far: 3.2, segs: 6, share: 1 },
  { far: 4.7, segs: 5, share: 0.62 },
  { far: 6.5, segs: 4, share: 0.455 },
  { far: 9, segs: 3, share: 0.32 },
  { far: 13, segs: 3, share: 0.21 },
  { far: 19, segs: 2, share: 0.124 },
  { far: 46, segs: 2, share: 0.068 },
] as const;
/** Fraction of blades alive at distance d (range-normalised). Mirrored in the shader. */
const keep = (d: number) => Math.min(1, 1 / (1 + (d / 4.2) ** 1.75));

interface Patch { c: THREE.Vector3; r: number; face: number; u: number; v: number; seed: number; cosHalf: number; d: number }

export class GrassSystem {
  readonly group = new THREE.Group();
  private patches: Patch[] = []; private rings: { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; iN: THREE.InstancedBufferAttribute; iT: THREE.InstancedBufferAttribute; iA: THREE.InstancedBufferAttribute; count: number; blades: number }[] = [];
  private frustum = new THREE.Frustum(); private mat = new THREE.Matrix4(); private sphere = new THREE.Sphere();
  private range: number; private seen: Patch[] = [];
  /** Statistics for the F3 overlay. */
  visibleBlades = 0; readonly totalBlades: number;

  constructor(cut: CutMask, q: Quality) {
    this.range = q.grassRange; this.group.name = 'grass';
    const d = new THREE.Vector3(), e = new THREE.Vector3(), rng = new Rng(9);
    FACES.forEach((f, face) => {
      for (let v = 0; v < FACE_N; v++) for (let u = 0; u < FACE_N; u++) {
        const s = -1 + (2 * (u + 0.5)) / FACE_N, t = -1 + (2 * (v + 0.5)) / FACE_N;
        faceDir(f, s, t, d); const c = d.clone().multiplyScalar(R + terrainHeight(d.x, d.y, d.z));
        faceDir(f, s + 1 / FACE_N, t + 1 / FACE_N, e); const r = e.distanceTo(d) * R + 0.3;
        this.patches.push({ c, r, face, u: -1 + (2 * u) / FACE_N, v: -1 + (2 * v) / FACE_N, seed: rng.next() * 100, cosHalf: 0, d: 0 });
      }
    });
    const area = (4 * Math.PI * R * R) / this.patches.length;
    this.totalBlades = Math.round(q.grassDensity * area) * this.patches.length;
    const material = this.material(cut, q);
    for (const [k, ring] of RINGS.entries()) {
      const blades = Math.round(q.grassDensity * area * ring.share), cap = [160, 200, 260, 420, 700, 1200, 2600][k]!;
      const geo = bladeGeometry(blades, ring.segs, ring.share, k + 1);
      const mk = (n: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
      const iN = mk(3), iT = mk(3), iA = mk(4);
      geo.setAttribute('iN', iN); geo.setAttribute('iT', iT); geo.setAttribute('iA', iA); geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, material); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.renderOrder = k;
      this.group.add(mesh); this.rings.push({ mesh, geo, iN, iT, iA, count: 0, blades });
    }
  }

  update(camera: THREE.PerspectiveCamera) {
    this.mat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.mat, camera.coordinateSystem, camera.reversedDepth);
    const cp = camera.position, cl = cp.length(), low = R - 0.45, horizonCam = Math.acos(Math.min(1, low / cl)) + Math.acos(low / (R + 0.85));
    for (const r of this.rings) r.count = 0;
    let blades = 0, n = 0; const seen = this.seen;
    for (const p of this.patches) {
      const cosA = (p.c.x * cp.x + p.c.y * cp.y + p.c.z * cp.z) / (p.c.length() * cl);
      if (cosA < 0) continue;
      const ang = Math.acos(Math.min(1, cosA));
      if (ang - p.r / R > horizonCam) continue;
      this.sphere.center.copy(p.c); this.sphere.radius = p.r;
      if (!this.frustum.intersectsSphere(this.sphere)) continue;
      p.d = Math.max(0, p.c.distanceTo(cp) - p.r * 0.75) / this.range; seen[n++] = p;
    }
    // near to far: what stands behind other blades is rejected by depth before it is shaded
    seen.length = n; seen.sort((a, b) => a.d - b.d);
    for (const p of seen) {
      const d = p.d; let k = 0; while (k < RINGS.length - 1 && d > RINGS[k]!.far) k++;
      const ring = this.rings[k]!; if (ring.count >= ring.iA.count) continue;
      const f = FACES[p.face]!, o = ring.count++;
      ring.iN.setXYZ(o, f.n.x, f.n.y, f.n.z); ring.iT.setXYZ(o, f.t.x, f.t.y, f.t.z); ring.iA.setXYZW(o, p.u, p.v, p.seed, 2 / FACE_N);
      blades += ring.blades * Math.min(1, keep(d) / RINGS[k]!.share);
    }
    this.visibleBlades = Math.round(blades);
    for (const r of this.rings) {
      r.geo.instanceCount = r.count; r.mesh.visible = r.count > 0;
      for (const [a, n] of [[r.iN, 3], [r.iT, 3], [r.iA, 4]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, r.count * n); a.needsUpdate = true; }
    }
  }

  private material(cut: CutMask, q: Quality): THREE.Material {
    const m = new FoliageMaterial(); m.name = 'grass';
    const vN = varyingProperty('vec3', 'gN'), vUp = varyingProperty('vec3', 'gUp'), vC = varyingProperty('vec3', 'gCol'), vT = varyingProperty('vec3', 'gTrans'), vS = varyingProperty('vec4', 'gS'), vP = varyingProperty('vec3', 'gP'), vW = varyingProperty('float', 'gW');

    m.positionNode = Fn(() => {
      const blade = attribute('blade', 'vec4'), vt = attribute('bt', 'vec2'); // blade: u v rank seed, bt: side(-1..1) t(0..1)
      const iN = attribute('iN', 'vec3'), iT = attribute('iT', 'vec3'), iA = attribute('iA', 'vec4'), seed = iA.z, t = vt.y;
      const rnd = hash31(vec3(blade.w.mul(311.7), seed.mul(7.13), blade.z.mul(97.3))).toVar();
      const rnd2 = hash31(vec3(blade.w.mul(71.1).add(3), seed.mul(3.7), blade.z.mul(213.7).add(9))).toVar();
      // ---- root: jittered per patch, then drawn toward a tuft centre
      const uv = fract(blade.xy.add(vec2(seed.mul(0.6180339), seed.mul(0.7548776)))).toVar();
      const cells = floor(fract(seed.mul(3.17)).mul(3)).add(7), skew = uv.add(vec2(sin(uv.y.mul(7.3).add(seed)), sin(uv.x.mul(6.1).add(seed.mul(2.3)))).mul(0.05)), cell = floor(skew.mul(cells)), ch = hash31(vec3(cell, seed.mul(1.9))).toVar();
      const centre = cell.add(ch.xy.mul(0.7).add(0.15)).div(cells), free = step(0.58, rnd.y).toVar(), toC = centre.sub(uv).toVar();
      uv.addAssign(toC.mul(ch.z.mul(0.5)).mul(free));
      const q2 = tan(iA.xy.add(uv.mul(iA.w)).mul(Math.PI / 4)), iB = cross(iN, iT);
      const up = normalize(iN.add(iT.mul(q2.x)).add(iB.mul(q2.y))).toVar();
      const A = surfaceA(up).toVar(), B = surfaceB(up).toVar(), C = cut.sample(up).toVar();
      const root = up.mul(A.x.add(R)).toVar(), dist = length(root.sub(U.camPos)).toVar(), dn = dist.div(q.grassRange);
      // ---- density by rank: ecology first, then distance
      const alive = min(1, float(1).div(dn.div(4.2).pow(1.75).add(1))).toVar(), pd = pondDepth(up).toVar(), dens = clamp(A.z, 0, 1).mul(smoothstep(0.012, 0.045, pd).mul(-0.72).add(1));
      const fade = smoothstep(alive, alive.mul(0.8), blade.z).mul(step(rnd2.x, dens)).toVar();
      // Blades that are faded out, or rooted beyond the picture's edge, stop here: everything below is the expensive part.
      const P = TSL.cameraProjectionMatrix, clip = P.mul(cameraViewMatrix.mul(vec4(root, 1))).toVar(), lim = clip.w.add(vec2(P.element(0).x, P.element(1).y).abs().add(1).mul(0.45));
      const pos = root.toVar(), seen = fade.greaterThan(0.002).and(abs(clip.x).lessThan(lim.x)).and(abs(clip.y).lessThan(lim.y));
      If(seen, () => {
      const widen = float(1).div(sqrt(alive)).clamp(1, 3.4);
      // ---- the sward is a patchwork: each metre or so grows taller or thinner, yellower or bluer than the next, with tussocks standing out of it
      const patchN = noise3c(root.mul(0.13)).toVar(), patchM = noise3c(root.mul(0.42)).toVar(), swell = patchM.r.sub(0.5).mul(2.6).add(patchN.a.sub(0.5).mul(0.9)).toVar();
      const tussock = step(0.86, fract(ch.y.mul(7.13).add(ch.x.mul(3.1)))).mul(smoothstep(0.35, 0.75, A.y)).toVar(), vig = clamp(swell.add(1), 0.5, 1.75).mul(tussock.mul(0.5).add(1)).toVar();
      // ---- species
      const dryK = B.y.add(ch.x.sub(0.5).mul(0.35)).add(patchM.b.sub(0.5).mul(0.55)).sub(tussock.mul(0.1)).max(0), isDry = step(rnd.x, dryK.mul(dryK).mul(0.62).add(0.03)).toVar();
      const young = step(rnd2.y, 0.3).mul(isDry.oneMinus()).toVar();
      const wide = step(0.86, rnd2.z).mul(isDry.oneMinus()).toVar(); // coarse-leaved fescue
      const tuft = ch.y.mul(0.75).add(0.62);
      const full = float(0.15).mul(A.y).mul(vig).mul(tuft).mul(mix(rnd.y.mul(1.05).add(0.36), rnd.y.mul(0.75).add(0.5), free)).mul(mix(1, 0.6, young)).mul(mix(1, 1.18, isDry)).mul(mix(1, 0.85, wide)).toVar();
      const cutK = smoothstep(0.35, 0.65, C.x.add(rnd2.z.sub(0.5).mul(0.3))).toVar();
      const stub = float(0.034).add(rnd.z.mul(0.009)).add(step(0.985, rnd.y).mul(0.02));
      const isCut = cutK.mul(step(stub, full)).toVar();
      const h = mix(full, min(full, stub), cutK).mul(fade).toVar();
      // ---- posture, as a tangential bend vector (magnitude = lean in radians)
      const e1 = normalize(cross(up, vec3(0.31, 0.93, 0.2))), e2 = cross(up, e1), ang = rnd.z.mul(6.2832);
      const own = e1.mul(cos(ang)).add(e2.mul(sin(ang))).toVar();
      const outward = iT.mul(toC.x).add(iB.mul(toC.y)).negate();
      const lean = own.mul(rnd.x.mul(0.5).add(0.12)).add(outward.mul(float(5.5))).toVar();
      lean.mulAssign(mix(mix(1, 1.45, isDry), 0.45, isCut));
      const flex = h.mul(5.2).clamp(0.05, 1.1);
      const w = windAt(root).toVar(), flut = sin(U.time.mul(rnd.y.mul(3).add(5.5)).add(rnd.z.mul(6.28)).add(dot(root, vec3(2.1, 1.7, 2.6)))).toVar();
      lean.addAssign(w.xyz.mul(flex).mul(0.95)); lean.addAssign(own.mul(flut.mul(w.w).mul(0.14).mul(flex)));
      // mown lay (stripes) and tyre compression
      const { t: bt, b: bb } = layBasis(up), lay = bt.mul(C.z.mul(2).sub(1)).add(bb.mul(C.w.mul(2).sub(1))).toVar();
      lean.addAssign(lay.mul(cutK.mul(0.42)));
      // water makes them heavy: tips hang, and in hard rain blades jump as drops strike
      const load = W.wetGrass.mul(isCut.mul(-0.6).add(1)).toVar(); lean.mulAssign(load.mul(0.42).add(1)); lean.addAssign(own.mul(load.mul(rnd2.z.mul(0.34).add(0.08))));
      If(W.rain.greaterThan(0.02), () => { const beat = fract(U.time.mul(rnd2.x.mul(0.9).add(0.7)).add(rnd.y.mul(9))), hit = TSL.exp(beat.mul(-13)).mul(sin(beat.mul(46))).mul(W.rain); lean.addAssign(own.mul(hit.mul(0.42))); });
      const press = C.y.mul(rnd.y.mul(0.3).add(0.75)).toVar(); lean.assign(mix(lean, lay.mul(1.35).add(own.mul(0.35)), press));
      // vehicle: blades under the machine fold below the deck, downwash fans them out
      const rel = root.sub(U.mowerPos), mx = dot(rel, U.mowerRight), mz = dot(rel, U.mowerFwd), md = length(vec2(mx, mz));
      const near = step(dot(rel, rel), 9).toVar();
      const under = smoothstep(0.6, 0.48, abs(mx)).mul(smoothstep(0.95, 0.78, abs(mz.sub(0.08)))).mul(near).toVar();
      // each tyre stands in the grass: flat where the rubber rests, pushed aside around it, upright in front of it
      const wx = abs(mx).sub(MOWER.front.halfTrack), wz = mz.sub(select(mz.greaterThan(0), float(-MOWER.frontAxleZ), float(-MOWER.rearAxleZ))), wq = length(vec2(wx.div(0.115), wz.div(0.15))).toVar(), tyre = smoothstep(1.15, 0.75, wq).mul(near).toVar();
      lean.addAssign(U.mowerRight.mul(TSL.sign(mx).mul(wx)).add(U.mowerFwd.mul(wz)).normalize().mul(smoothstep(1.9, 0.9, wq).mul(near).mul(rnd.y.mul(0.5).add(0.3))));
      const away = U.mowerRight.mul(mx).add(U.mowerFwd.mul(mz)).div(max(md, 0.05));
      const wash = smoothstep(1.25, 0.45, md).mul(U.bladeSpin).mul(near);
      lean.addAssign(away.mul(wash.mul(sin(U.time.mul(31).add(rnd.x.mul(6.28))).mul(0.2).add(0.5)))); 
      lean.addAssign(U.mowerFwd.mul(under.mul(0.8)));
      // the walker: shins part the blades, soles press them flat
      const wr = root.sub(U.walker.xyz).toVar(), wd = length(wr);
      If(U.walker.w.greaterThan(0.01).and(wd.lessThan(0.8)), () => {
        const flatw = wr.sub(up.mul(dot(wr, up))).toVar(), part = smoothstep(0.42, 0.1, length(flatw)).mul(U.walker.w); lean.addAssign(normalize(flatw.add(own.mul(0.02))).mul(part.mul(0.75)));
        for (const f of [U.footL, U.footR]) { const r = root.sub(f.xyz).toVar(), fd = length(r), k = smoothstep(0.17, 0.06, fd).mul(f.w).toVar(), aw = normalize(r.sub(up.mul(dot(r, up))).add(own.mul(0.01))); lean.assign(mix(lean.add(aw.mul(smoothstep(0.26, 0.1, fd).mul(0.55))), aw.mul(1.35), k)); h.assign(mix(h, min(h, 0.045), k)); }
      });
      // a shot: the pressure parts the blades below the muzzle, then they swing back
      If(U.blast.w.greaterThan(0.001), () => { const br = root.sub(U.blast.xyz).toVar(), fl = br.sub(up.mul(dot(br, up))).toVar(), bl = length(br), age = U.blast.w.oneMinus(), hit = smoothstep(2.6, 0.5, bl).mul(TSL.exp(age.mul(-4.5))).mul(TSL.cos(max(age.mul(19).sub(bl.mul(1.2)), 0))).mul(smoothstep(0, 0.05, age.sub(bl.mul(0.012)))); lean.addAssign(normalize(fl.add(own.mul(0.05))).mul(hit.mul(rnd.y.mul(0.4).add(0.5)))); });
      const theta = min(length(lean), 1.42).toVar(), bd = lean.div(max(length(lean), 1e-4)).toVar();
      h.assign(mix(h, min(h, 0.085), under)); h.assign(mix(h, min(h, 0.016), tyre));
      // ---- arc of constant curvature, length preserving
      const a0 = theta.mul(0.32), kap = max(theta.sub(a0), 0.02), at = a0.add(kap.mul(t));
      const sx = cos(a0).sub(cos(at)).div(kap).mul(h), sy = sin(at).sub(sin(a0)).div(kap).mul(h);
      const tan3 = bd.mul(sin(at)).add(up.mul(cos(at))).toVar();
      const twist = rnd2.y.sub(0.5).mul(1.5).add(t.mul(rnd2.z.sub(0.5)).mul(1.2)), side0 = cross(up, bd);
      const side = normalize(side0.mul(cos(twist)).add(cross(tan3, side0).mul(sin(twist)))).toVar();
      const taper = mix(float(1).sub(t.pow(mix(2.1, 3.2, wide))), float(1).sub(t.mul(0.28)), isCut).mul(mix(0.72, 1, smoothstep(0, 0.22, t)));
      const fuller = Math.min(1.6, Math.sqrt(6500 / q.grassDensity)); // fewer blades on small presets: each one covers more
      const width = mix(mix(mix(0.0021, 0.0015, young), 0.0034, wide), 0.0013, isDry).mul(rnd.y.mul(0.5).add(0.75)).mul(widen).mul(fuller).mul(taper);
      pos.assign(root.add(bd.mul(sx)).add(up.mul(sy.sub(0.006))).add(side.mul(vt.x.mul(width))));
      // ---- shading inputs
      const nrm = normalize(cross(side, tan3).add(side.mul(vt.x.mul(0.55)))).toVar();
      vN.assign(nrm); vUp.assign(up); vP.assign(pos);
      const hue = patchN.r.sub(0.5).mul(2).add(patchM.a.sub(0.5).mul(1.5)).add(ch.z.sub(0.5).mul(0.6)).add(rnd.z.sub(0.5).mul(0.6)).sub(tussock.mul(0.3)).toVar();
      const lush = mix(vec3(0.098, 0.145, 0.038), vec3(0.058, 0.106, 0.03), clamp(A.w.add(hue.mul(0.5)), 0, 1));
      const base = mix(mix(lush, vec3(0.13, 0.178, 0.042), young.mul(0.7).add(max(hue, 0).mul(0.35)).clamp(0, 1)), vec3(0.07, 0.115, 0.05), max(wide.mul(0.6), tussock.mul(0.45))).toVar();
      const straw = mix(vec3(0.31, 0.245, 0.125), vec3(0.2, 0.135, 0.065), rnd2.z);
      const tipDry = smoothstep(0.62, 1, t).mul(step(0.55, rnd.x.add(B.y.mul(0.4)))).mul(isCut.oneMinus()).mul(0.6);
      const col = mix(base.mul(mix(0.55, 1.28, smoothstep(0, 0.85, t))), straw, max(isDry, tipDry)).toVar();
      col.assign(mix(col, mix(vec3(0.115, 0.145, 0.06), vec3(0.26, 0.25, 0.14), smoothstep(0.8, 1, t)), isCut.mul(isDry.oneMinus()).mul(0.62)));
      col.mulAssign(load.mul(-0.27).add(1)); // water in the blade's hairs swallows the dry bloom
      vC.assign(col.mul(rnd.z.mul(0.36).add(0.82)));
      vT.assign(mix(col.mul(vec3(1.75, 2.15, 0.95)), straw.mul(0.55), isDry).mul(mix(0.35, 1, smoothstep(0, 0.5, t))));
      // s: x side, y height above ground / canopy height, z canopy height (m) * density, w roughness
      const canopy = mix(float(0.142).mul(A.y).mul(vig), 0.036, cutK).mul(mix(1, 0.4, press));
      vS.assign(vec4(vt.x, clamp(sy.div(max(canopy, 0.02)), 0, 1), canopy.mul(dens), mix(0.4, 0.72, max(isDry, isCut.mul(0.6))).mul(load.mul(-0.5).add(1))));
      // some tips carry a drop
      vW.assign(load.add(step(rnd2.x.mul(1.3), load.mul(0.3)).mul(smoothstep(0.86, 0.94, t)).mul(4)));
      });
      return pos;
    })();

    const nv = Fn(() => {
      const n = normalize(vN).toVar(), v = normalize(U.camPos.sub(vP));
      n.assign(select(dot(n, v).lessThan(0), n.negate(), n));
      const soft = smoothstep(1.5, 9, length(U.camPos.sub(vP))).mul(0.45).add(0.22);
      return cameraViewMatrix.transformDirection(normalize(mix(n, vUp, soft)));
    })();
    m.normalNode = nv;
    const rib = smoothstep(0.0, 0.22, abs(vS.x));
    m.colorNode = vC.mul(rib.mul(0.22).add(0.8));
    m.translucencyNode = vT.mul(rib.mul(0.35).add(0.68));
    m.roughnessNode = mix(vS.w, float(0.1), smoothstep(1.5, 3, vW));
    m.specularStrengthNode = smoothstep(0.1, 0.7, vS.y).mul(0.9).mul(min(vW, 1).mul(1.15).add(1)).mul(smoothstep(1.5, 3, vW).mul(2.2).add(1));
    // sky visibility falls exponentially into the sward; sunlight is attenuated along its own slant path
    const depth = vS.y.oneMinus().mul(vS.z);
    m.aoNode = TSL.exp(depth.mul(-12)).mul(0.88).add(0.1);
    m.canopyDepthNode = depth.mul(13); m.canopyUpNode = vUp;
    m.mrtNode = worldVelocityMRT(vP);
    (m as N).receivedShadowPositionNode = vP;
    void positionWorld;
    return m;
  }
}

/** One draw instance worth of blades. `blade.z` is a stratified rank so any prefix is evenly spread. */
function bladeGeometry(count: number, segs: number, maxRank: number, seed: number): THREE.InstancedBufferGeometry {
  const rng = new Rng(seed * 1013), rows = segs, vp = rows * 2 + 1, bl = new Float32Array(count * vp * 4), bt = new Float32Array(count * vp * 2), idx = new Uint32Array(count * ((rows - 1) * 6 + 3));
  let v = 0, k = 0;
  for (let b = 0; b < count; b++) {
    // R2 low-discrepancy placement with jitter: even but never gridded
    const u = (0.5 + b * 0.7548776662 + rng.next() * 0.02) % 1, w = (0.5 + b * 0.5698402909 + rng.next() * 0.02) % 1, rank = ((b + rng.next()) / count) * maxRank, s = rng.next(), v0 = v;
    for (let i = 0; i <= rows; i++) {
      const t = (i / rows) ** 0.85, n = i === rows ? 1 : 2;
      for (let j = 0; j < n; j++) { bl.set([u, w, rank, s], v * 4); bt.set([n === 1 ? 0 : j * 2 - 1, t], v * 2); v++; }
    }
    for (let i = 0; i < rows - 1; i++) { const a = v0 + i * 2; idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], k); k += 6; }
    const a = v0 + (rows - 1) * 2; idx.set([a, a + 1, a + 2], k); k += 3;
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * vp * 3), 3));
  g.setAttribute('blade', new THREE.BufferAttribute(bl, 4)); g.setAttribute('bt', new THREE.BufferAttribute(bt, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
