/**
 * Birds. Swallows: nine of them hawking insects in banked loops over the day side, entirely in the vertex shader.
 * Sparrows: three on the ground and the given perches; a tiny CPU state machine makes them look about, hop and flee.
 */
import * as THREE from 'three/webgpu';
import type { Asset, FrameInfo } from '../core/asset.ts';
import { TSL, type N } from '../core/tsl.ts';
import { U, W as Sky } from '../core/uniforms.ts';
import { noise3c, rotateAround } from '../core/shaderLib.ts';
import { Rng } from '../core/rng.ts';
import { SUN_DIR, norm, type V3 } from '../core/sphere.ts';
import { sun } from '../sky/sun.ts';
import { PATHS } from '../world/layout.ts';
import { GROUP, SPARROW_FEET, SPARROW_NECK, sparrow, swallow } from './birdParts.ts';
import { frameStep, groundRadiusCpu, instanced, tangent, toView, tracked, worldSpace } from './worldSpace.ts';
const { Fn, attribute, vec3, vec4, float, sin, cos, mix, smoothstep, normalize, cross, dot, varying, varyingProperty, positionGeometry, normalGeometry, abs, step, select, max } = TSL;

/** Flap a wing point: inner joint at the shoulder, outer joint at the wrist, lagging. Returns position and normal, in bird space. */
const flapWing = (p: N, n: N, span: N, side: N, a1: N, a2: N, shoulder: V3, wrist: number, sweep: N) => {
  const S = vec3(side.mul(shoulder[0]), shoulder[1], shoulder[2]), ax = vec3(0, 0, -1), hand = smoothstep(wrist - 0.06, wrist + 0.06, span);
  const W = vec3(side.mul(wrist * 0.17), shoulder[1], shoulder[2]), q = p.sub(W), r2 = a2.mul(side).negate().mul(hand);
  const h = W.add(rotateAround(rotateAround(q, vec3(0, 1, 0), sweep.mul(side).mul(hand).negate()), ax, r2.negate())), nh = rotateAround(n, ax, r2.negate());
  const r1 = a1.mul(side);
  return { p: S.add(rotateAround(h.sub(S), ax, r1.negate())), n: rotateAround(nh, ax, r1.negate()) };
};

const plumage = (): THREE.MeshStandardNodeMaterial => {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), tint = varying(attribute('tint', 'vec4')), obj = varying(positionGeometry), vN = varyingProperty('vec3', 'v_birdN');
  const barbs = noise3c(obj.mul(vec3(95, 95, 22))).b.sub(0.5).mul(0.45).add(noise3c(obj.mul(34)).r.sub(0.5).mul(0.5));
  // sparrow only: dark back streaks, and pale-edged quills on the folded wing
  const pt = attribute('part', 'vec4'), g = pt.w, streakK = varying(pt.x.mul(step(g, 0.5))), quillK = varying(step(0.5, g).mul(step(g, 1.5)).mul(step(0.5, pt.z))), tuv = varying(attribute('uv', 'vec2')), wob = noise3c(obj.mul(42)).r.sub(0.5);
  const streak = smoothstep(0.15, 0.55, sin(obj.x.mul(980).add(wob.mul(4)))).mul(streakK), q = TSL.fract(tuv.x.mul(4.5)), edge = smoothstep(0.70, 0.95, q), gap = smoothstep(0.12, 0.0, q);
  const c0 = mix(tint.rgb, vec3(0.016, 0.012, 0.010), streak.mul(0.85)), c1 = mix(c0, vec3(0.26, 0.165, 0.085), edge.mul(quillK).mul(0.7)).mul(gap.mul(quillK).mul(0.6).oneMinus());
  m.colorNode = c1.mul(barbs.add(1)); m.roughnessNode = tint.a.add(barbs.mul(0.15)).clamp(0.05, 1);
  // vanes are two-sided; closed bodies always face out
  const flat = varying(step(0.5, abs(attribute('part', 'vec4').z)).mul(step(attribute('part', 'vec4').w, 0.5)).add(step(1.5, attribute('part', 'vec4').w).mul(step(attribute('part', 'vec4').w, 2.5)))).clamp(0, 1);
  m.normalNode = normalize(vN).mul(select(flat.greaterThan(0.5).and(TSL.frontFacing.not()), -1, 1));
  return m;
};

/** After a loud noise the swallows climb and scatter, then drift back over most of a minute. */
const fear = TSL.uniform(0), fearAt = TSL.uniform(new THREE.Vector3(0, 22, 0));

/** `inspect` replaces the great loops by a slow small circle round one point, for the viewer. */
export function swallows(count: number, seed: number, inspect?: V3): THREE.Mesh {
  const rng = new Rng(seed), geo = instanced(swallow(), count, { seed: { size: 4, fill: (i) => [rng.range(-0.5, 0.5) + (i < count - 3 ? 0 : 2.6), rng.next() * 6.283, rng.next(), rng.next()] } });
  const s = attribute('seed', 'vec4'), part = attribute('part', 'vec4'), axis = vec3(...norm([SUN_DIR[0] + 0.22, SUN_DIR[1], SUN_DIR[2] - 0.12])), e1 = tangent(axis), e2 = cross(axis, e1);
  const path = Fn(([dt]: N) => {
    if (inspect) { const c = vec3(...inspect), k = U.time.add(dt).mul(0.12).add(s.y), x = tangent(normalize(c)); return c.add(x.mul(cos(k)).add(cross(normalize(c), x).mul(sin(k))).mul(0.35)); }
    const t = U.time.add(dt), a = s.y, second = step(1.5, s.x);
    const turn = t.mul(mix(0.36, -0.33, second)).add(s.x.mul(0.62)).add(sin(t.mul(0.47).add(a)).mul(0.13)).add(sin(t.mul(0.83).add(a.mul(2.7))).mul(0.05));
    const cone = float(0.86).add(sin(t.mul(0.171).add(second.mul(2))).mul(0.20)).add(sin(t.mul(0.61).add(a.mul(1.9))).mul(0.12)).add(sin(t.mul(1.27).add(a.mul(3.1))).mul(0.035));
    const alt = float(7.8).add(sin(t.mul(0.29).add(a.mul(1.3))).mul(1.5)).add(sin(t.mul(0.77).add(a.mul(2.2))).mul(1.0)).add(s.z.sub(0.5).mul(1.6)).clamp(6, 12);
    const P0 = axis.mul(cos(cone)).add(e1.mul(cos(turn)).add(e2.mul(sin(turn))).mul(sin(cone))).mul(alt.add(22)).toVar(), off = P0.sub(fearAt); return P0.add(normalize(P0).mul(fear.mul(s.z.mul(5).add(4)))).add(normalize(off).mul(fear.mul(TSL.exp(off.length().mul(-0.045))).mul(s.w.mul(6).add(7))));
  });
  const m = plumage(), vN = varyingProperty('vec3', 'v_birdN');
  m.positionNode = tracked(Fn(() => {
    const P = path(float(0)).toVar(), up = normalize(P), A = path(float(0.14)).toVar(), B = path(float(-0.14)).toVar();
    const fwd = normalize(A.sub(B)).toVar(), acc = A.add(B).sub(P.mul(2)).div(0.14 * 0.14), lift = normalize(up.mul(9.81).add(acc.sub(up.mul(dot(acc, up))).mul(1.15)));
    const right = normalize(cross(fwd, lift)), Y = cross(right, fwd);
    const t = U.time, bout = smoothstep(-0.25, 0.35, sin(t.mul(1.05).add(s.y.mul(2.3))).add(sin(t.mul(1.9).add(s.y)).mul(0.5))), ph = t.mul(s.w.mul(4).add(37)).add(s.y.mul(5));
    const a1 = mix(0.05, sin(ph).mul(0.62).add(0.12), bout), a2 = mix(-0.07, sin(ph.sub(1.05)).mul(0.55).sub(0.05), bout), sw = mix(0.20, max(cos(ph), 0).mul(0.42), bout);
    const w = flapWing(positionGeometry, normalGeometry, part.x, part.y, a1, a2, [0.008, 0.005, -0.020], 0.33, sw), isWing = step(1.5, part.w);
    const p = mix(positionGeometry, w.p, isWing), n = mix(normalGeometry, w.n, isWing), day = smoothstep(-0.139, -0.08, dot(up, U.sunDir)).mul(smoothstep(0, 0.12, Sky.calm.sub(s.z.mul(0.8)))); // roost once the sun is well down, or it rains
    const size = smoothstep(7, 24, P.distance(TSL.cameraPosition)).mul(0.4).add(1); // stays legible when only a few pixels wide
    vN.assign(toView(right.mul(n.x).add(Y.mul(n.y)).sub(fwd.mul(n.z))));
    return P.add(right.mul(p.x).add(Y.mul(p.y)).sub(fwd.mul(p.z)).mul(day).mul(size)).add(Y.mul(sin(ph.add(2.6)).mul(bout).mul(-0.006)));
  })(), () => path(float(0)).sub(path(frameStep.negate())));
  return new THREE.Mesh(geo, m);
}

const enum_ = { sit: 0, hop: 1, fly: 2 } as const;
interface Bird { mode: number; at: THREE.Vector3; from: THREE.Vector3; to: THREE.Vector3; yaw: number; yaw0: number; yaw1: number; t: number; dur: number; next: number; look: number; lookTo: number; nod: number; nodTo: number; lookAt: number; spot: number; ph: number; ground: boolean; away: number }

export interface BirdOptions { swallows?: number; sparrows?: number; seed?: number; ground?: V3[] }

/** `perches`: world-space points where a small bird can stand (branches, fence posts, chimney). Night-side ones are ignored. */
export function createBirds(perches: V3[] = [], opts: BirdOptions = {}): Asset & { /** a shot, a crash */ startle(at: THREE.Vector3): void } {
  const group = new THREE.Group(), rng = new Rng(opts.seed ?? 31), n = opts.sparrows ?? 3; group.add(swallows(Math.min(11, Math.max(1, opts.swallows ?? 9)), opts.seed ?? 31));
  const sunny = (p: V3) => { const l = Math.hypot(...p); return (p[0] * sun.dir[0] + p[1] * sun.dir[1] + p[2] * sun.dir[2]) / l > -0.1; };
  // bare earth where a sparrow is not lost in the grass: the footpath and the trodden track
  const earth: V3[] = opts.ground ?? [PATHS.trodden[1]!, PATHS.trodden[2]!, PATHS.footpath[1]!, PATHS.footpath[3]!].map((d) => { const r = groundRadiusCpu(d) + 0.012; return [d[0] * r, d[1] * r, d[2] * r]; });
  const spots = [...earth.map((p) => ({ p: new THREE.Vector3(...p), ground: true })), ...perches.filter(sunny).map((p) => ({ p: new THREE.Vector3(...p), ground: false }))];
  // one interleaved buffer: WebGPU allows only eight vertex buffers
  const live = new THREE.InstancedInterleavedBuffer(new Float32Array(n * 16), 16); live.setUsage(THREE.DynamicDrawUsage);
  const pose = new THREE.InterleavedBufferAttribute(live, 4, 0), quat = new THREE.InterleavedBufferAttribute(live, 4, 4), anim = new THREE.InterleavedBufferAttribute(live, 4, 8), moved = new THREE.InterleavedBufferAttribute(live, 3, 12);
  const geo = instanced(sparrow(), n, {}); geo.setAttribute('iPose', pose); geo.setAttribute('iQuat', quat); geo.setAttribute('iAnim', anim); geo.setAttribute('iMoved', moved);
  const m = plumage(), vN = varyingProperty('vec3', 'v_birdN'), part = attribute('part', 'vec4'), P = attribute('iPose', 'vec4'), Q = attribute('iQuat', 'vec4'), A = attribute('iAnim', 'vec4');
  const rot = (v: N): N => v.add(cross(Q.xyz, cross(Q.xyz, v).add(v.mul(Q.w))).mul(2));
  // iAnim: x airborne 0..1, y flap phase, z head yaw, w nod (positive = down)
  m.positionNode = tracked(Fn(() => {
    const g = part.w, is = (k: number): N => step(k - 0.5, g).mul(step(g, k + 0.5)), air = A.x, neck = vec3(...SPARROW_NECK);
    const amp = P.w, w = flapWing(positionGeometry, normalGeometry, part.x, part.y, sin(A.y).mul(0.95).mul(amp).add(0.10), sin(A.y.sub(1)).mul(0.5).mul(amp), [0.012, 0.062, -0.020], 0.34, float(0));
    const fold = float(1).sub(amp).mul(0.75); // bounding flight: wings snap shut between bursts
    let p: N = mix(positionGeometry, w.p.sub(vec3(part.y.mul(0.012), 0.062, 0)).mul(vec3(fold.oneMinus(), 1, 1)).add(vec3(part.y.mul(0.012), 0.062, 0)), is(GROUP.open)), nn: N = mix(normalGeometry, w.n, is(GROUP.open));
    const hw = is(GROUP.head), turn = (v: N) => rotateAround(rotateAround(v, vec3(1, 0, 0), A.w.negate()), vec3(0, 1, 0), A.z);
    p = mix(p, neck.add(turn(p.sub(neck))), hw); nn = mix(nn, turn(nn), hw);
    const root = vec3(part.y.mul(0.014), 0.060, -0.005);
    p = mix(p, root, is(GROUP.open).mul(step(air, 0.5))); p = mix(p, root, is(GROUP.folded).mul(step(0.5, air))); p = mix(p, vec3(part.y.mul(0.009), 0.040, 0.012), is(GROUP.leg).mul(step(0.5, air)));
    vN.assign(toView(rot(nn))); return P.xyz.add(rot(p.sub(vec3(0, SPARROW_FEET, 0))));
  })(), () => attribute('iMoved', 'vec3'));
  const mesh = new THREE.Mesh(geo, m); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); void vec4;

  const birds: Bird[] = Array.from({ length: n }, (_, i) => {
    const spot = i % spots.length, p = spots[spot]!.p; return { mode: 0, at: p.clone(), from: p.clone(), to: p.clone(), yaw: rng.next() * 6.28, yaw0: 0, yaw1: 0, t: 0, dur: 1, next: rng.range(0.5, 3), look: 0, lookTo: 0, nod: 0, nodTo: 0, lookAt: 0, spot, ph: 0, ground: spots[spot]!.ground, away: rng.range(25, 60) };
  });
  const up = new THREE.Vector3(), f = new THREE.Vector3(), r = new THREE.Vector3(), b = new THREE.Vector3(), e = new THREE.Vector3(), q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), M = new THREE.Matrix4(), X = new THREE.Vector3(1, 0, 0), prev = new THREE.Vector3();
  const heading = (yaw: number) => { e.set(0, 1, 0); if (Math.abs(up.y) > 0.9) e.set(1, 0, 0); r.crossVectors(e, up).normalize(); f.crossVectors(up, r).multiplyScalar(Math.cos(yaw)).addScaledVector(r, Math.sin(yaw)); };
  const yawTo = (v: THREE.Vector3) => { heading(0); return Math.atan2(v.dot(r), v.dot(f)); };
  const settleGround = (p: THREE.Vector3) => { const l = p.length(); p.multiplyScalar((groundRadiusCpu([p.x / l, p.y / l, p.z / l]) + 0.012) / l); };
  let scare = 0, lift = 0;
  const fly = (c: Bird, player: THREE.Vector3) => {
    let best = -1, score = -1e9; for (let k = 0; k < spots.length; k++) { if (birds.some((o) => o.spot === k)) continue; const s = spots[k]!.p, d = s.distanceTo(player), l = s.distanceTo(c.at); if (d < 5 + 17 * scare) continue; const v = -l * 0.25 + rng.next() * 4; if (v > score) { score = v; best = k; } }
    if (best < 0) return false;
    c.spot = best; c.ground = spots[best]!.ground; c.from.copy(c.at); c.to.copy(spots[best]!.p); c.dur = Math.max(0.8, c.from.distanceTo(c.to) / 6.5); c.t = 0; c.mode = enum_.fly; c.away = rng.range(25, 70); return true;
  };
  const step1 = (i: number, dt: number, player: THREE.Vector3) => {
    const c = birds[i]!; let air = 0, amp = 0, pitch = 0; c.next -= dt; c.away -= dt; c.lookAt -= dt; up.copy(c.at).normalize();
    if (c.lookAt < 0) { c.lookAt = rng.range(0.25, 1.6); c.lookTo = rng.range(-1.15, 1.15); c.nodTo = c.ground && rng.next() < 0.3 ? 0.75 : rng.range(-0.18, 0.22); } // birds look in saccades
    const k = 1 - Math.exp(-dt * 22); c.look += (c.lookTo - c.look) * k; c.nod += (c.nodTo - c.nod) * k;
    if (c.mode !== enum_.fly && (c.at.distanceTo(player) < 2.5 || c.away < 0)) { if (!fly(c, player)) c.away = 5; }
    if (c.mode === enum_.sit) {
      if (c.nod > 0.5) pitch = -0.45 * Math.min(1, (c.nod - 0.5) * 5);
      if (c.next < 0) { c.mode = enum_.hop; c.t = 0; c.dur = rng.range(0.13, 0.19); c.from.copy(c.at); c.yaw0 = c.yaw; c.yaw1 = c.yaw + rng.range(-0.9, 0.9); c.to.copy(c.at); if (c.ground) { heading(c.yaw1); c.to.addScaledVector(f, rng.range(0.05, 0.13)); if (c.to.distanceTo(spots[c.spot]!.p) > 0.55) { b.copy(spots[c.spot]!.p).sub(c.at); c.yaw1 = yawTo(b); c.to.copy(c.at).addScaledVector(b.normalize(), 0.08); } settleGround(c.to); } }
    } else if (c.mode === enum_.hop) {
      c.t += dt / c.dur; const t = Math.min(1, c.t); c.at.lerpVectors(c.from, c.to, t).addScaledVector(up, Math.sin(t * Math.PI) * 0.028); c.yaw = c.yaw0 + (c.yaw1 - c.yaw0) * t; pitch = 0.2 * Math.sin(t * Math.PI);
      if (t >= 1) { c.at.copy(c.to); c.mode = enum_.sit; c.next = rng.next() < 0.45 ? rng.range(0.05, 0.2) : rng.range(0.8, 4.5); }
    } else {
      c.t += dt / c.dur; const t = Math.min(1, c.t), s = t * t * (3 - 2 * t) * 0.5 + t * 0.5, l0 = c.from.length(), l1 = c.to.length(), arc = 0.5 + 0.10 * c.from.distanceTo(c.to); prev.copy(c.at);
      b.copy(c.from).lerp(c.to, s).normalize(); c.at.copy(b).multiplyScalar(l0 + (l1 - l0) * s + Math.sin(Math.PI * Math.pow(t, 0.8)) * arc);
      air = 1; const burst = Math.sin(c.t * c.dur * 5.2); amp = t < 0.25 || t > 0.8 || burst > -0.25 ? 1 : 0.15; c.at.addScaledVector(b, burst * 0.05 * Math.sin(Math.PI * t)); c.ph += dt * 88; up.copy(c.at).normalize();
      prev.subVectors(c.at, prev); if (prev.lengthSq() > 1e-8) { c.yaw = yawTo(prev); pitch = Math.atan2(prev.dot(up), Math.sqrt(Math.max(1e-9, prev.lengthSq() - prev.dot(up) ** 2))) * 0.6 + (t > 0.88 ? (t - 0.88) * 6 : 0); } c.look *= 0.8; c.nod *= 0.8;
      if (t >= 1) { c.at.copy(c.to); c.mode = enum_.sit; c.next = rng.range(0.3, 1.5); }
    }
    up.copy(c.at).normalize(); heading(c.yaw); r.crossVectors(f, up); b.copy(f).negate(); M.makeBasis(r, up, b); q.setFromRotationMatrix(M).multiply(tilt.setFromAxisAngle(X, pitch));
    moved.setXYZ(i, c.at.x - pose.getX(i), c.at.y - pose.getY(i), c.at.z - pose.getZ(i));
    pose.setXYZW(i, c.at.x, c.at.y, c.at.z, amp); quat.setXYZW(i, q.x, q.y, q.z, q.w); anim.setXYZW(i, air, c.ph, c.look, c.nod);
  };
  const run = (dt: number, player: THREE.Vector3) => { for (let i = 0; i < n; i++) step1(i, dt, player); live.needsUpdate = true; };
  run(0.001, new THREE.Vector3(0, 1e3, 0));
  return { object: worldSpace(group), update: (fi: FrameInfo) => { scare = Math.max(0, scare - fi.dt / 48); lift += (Math.min(1, scare * 1.8) - lift) * (1 - Math.exp(-fi.dt * (scare * 1.8 > lift ? 1.5 : 0.25))); fear.value = lift; run(Math.min(fi.dt, 0.05), fi.playerPos); },
    startle(at: THREE.Vector3) { scare = 1; (fearAt.value as THREE.Vector3).copy(at); for (const c of birds) if (c.mode !== enum_.fly && c.at.distanceTo(at) < 24) c.away = Math.min(c.away, rng.range(0.03, 0.45)); } };
}
