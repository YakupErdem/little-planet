/**
 * The rifle in the walker's hands: states, poses, inertia, the performances and what the hands do meanwhile.
 * Poses live in the frame of the eyes; the result is written into figure space, where the arms are solved.
 */
import * as THREE from 'three/webgpu';
import { U, W } from '../core/uniforms.ts';
import { gustAt } from '../core/wind.ts';
import type { WorldCollider } from '../core/asset.ts';
import { PLANET_RADIUS } from '../core/constants.ts';
import { MOWER } from '../vehicle/spec.ts';
import type { WalkInput, Walker } from '../player/walk/Walker.ts';
import { cycle, draw, FREE, INSPECT, reload, type InspectName } from './clips.ts';
import { blankGrip, bestPole, wrist, grips, mixGrip, place, type Grip } from './hold.ts';
import type { GripName } from './gripData.ts';
import type { Rifle } from './index.ts';
import { ARM } from '../player/arms/live.ts';
import { RU } from './materials.ts';
import { Carry, Recoil } from './layers.ts';
import { Sway, SwayQ, SwayV, Track, type Clip, type T3 } from './motion.ts';
import { KNOB, MUZZLE, OCULAR, PORT, SCOPE_Y } from './shape.ts';

export type WeaponState = 'holstered' | 'drawing' | 'idle' | 'walking' | 'running' | 'crouching' | 'aiming' | 'firing' | 'reloading' | 'inspecting' | 'lowered' | 'putting away';
export interface Shot { from: THREE.Vector3; dir: THREE.Vector3; muzzle: THREE.Vector3; aimed: boolean }
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), D = Math.PI / 180, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep, one = new THREE.Vector3(1, 1, 1);
const HAND = new THREE.Vector3(0, -0.052, 0.062), RELIEF = 0.092, CAP = 5;
interface Pose { p: THREE.Vector3; q: THREE.Quaternion }
const pose = (at: T3, rot: T3): Pose => ({ p: V().set(at[0], at[1], at[2]), q: Q().setFromEuler(new THREE.Euler(rot[0] * D, rot[1] * D, rot[2] * D, 'YXZ')) });
/** Where the right hand is, and how the rifle points. */
const REST = pose([0.125, -0.176, -0.322], [8, 13, -18]), RUN = pose([0.1, -0.265, -0.225], [31, 50, -14]), LOW = pose([0.098, -0.262, -0.262], [-20, 24, -10]), CLOSE = pose([0.115, -0.245, -0.225], [46, 18, -6]), CROUCH = pose([0.108, -0.222, -0.258], [2, 5, -3]), AIM: Pose = { p: V().set(0, -SCOPE_Y / 1000 + HAND.y, -OCULAR.z / 1000 - RELIEF + HAND.z), q: Q() };

interface Hand { g: Grip; from: Grip; to: Grip; name: GripName; t: number; dur: number; s0: number; s1: number; slide: number; k: number; kTo: number; swivel: number; lift: number; part0: number; part: number }
const newHand = (n: GripName): Hand => ({ g: blankGrip(), from: blankGrip(), to: grips[n], name: n, t: 1, dur: 1, s0: 0, s1: 0, slide: 0, k: 0, kTo: 0, swivel: 0, lift: 0, part0: 0, part: 0 });
/** Grips that ride a moving part. */
const RIDES = (n: GripName) => (n === 'knob' ? 1 : n === 'mag' ? 2 : 0);

export class Weapon {
  /** for tuning in the browser */ readonly poses = { REST, RUN, LOW, CLOSE, CROUCH, AIM, pose };
  readonly rifle: Rifle; readonly walker: Walker; ammo = CAP; readonly capacity = CAP; endless = false; colliders: WorldCollider[] = [];
  /** 0 slung on his back, 1 in his hands */ out = 0; aim = 0; lowered = false; private wantAim = false; private act: 'none' | 'draw' | 'stow' | 'inspect' | 'reload' | 'cycle' = 'none'; free = false; inspecting: InspectName | null = null;
  private tracks = new Map<Clip, Track>(); private clip: Clip | null = null; private track: Track | null = null; private ct = 0; private speed = 1; private clipK = 0; private lastClip: Track | null = null; private lastT = 0; private lastFree = false; private hi = 0; private ci = 0; private firedT = 9; private recentShot = 0;
  private hands = [newHand('fore'), newHand('hold')] as const;
  private boltUp = new Sway(); private boltBack = new Sway(); private boltTo = [0, 0]; private mag = 0; private magTo = 0; private magV = 0; private trig = new Sway();
  private kRun = new Sway(); private kLow = new Sway(); private kClose = new Sway(); private kCrouch = new Sway(); private kAim = new Sway();
  private pos = new SwayV(); private rot = new SwayQ(); private lag = new SwayV(); private lagT = V(); private lagP = new SwayV(); readonly carry = new Carry(); readonly rec = new Recoil(); private brace0 = 0; private shift = new SwayV(); private headS = new SwayV(); private shake = new Sway();
  private prevYaw = 0; private prevPitch = 0; private a = V(); private b = V(); private c = V(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private q = Q(); private q1 = Q(); private q2 = Q(); private qBody = Q(); private m = new THREE.Matrix4(); private inv = new THREE.Matrix4(); private eF = V(); private qF = Q(); private tp = V(); private tq = Q(); private glint = V(); private freeX = 0.2; private freeY = 0; private freeZ = 0; private fx = new Sway(); private fy = new Sway(); private fz = new Sway(); private slung = new THREE.Matrix4(); private held = new THREE.Matrix4(); readonly matrix = new THREE.Matrix4(); readonly world = new THREE.Matrix4(); private parts = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] as const; private g = blankGrip(); private seen = 0; private wetness = 0; private rare = 0;
  /** Shallow focus for the camera: strength and distance. */ dof = 0; focus = 0.4; private dofS = new Sway(); private focS = new Sway(0.4); /** 0..1: looking through the sight */ sight = 0;
  /** field of view he wants */ lens = 62;
  onCue: (name: string, strength: number, at: THREE.Vector3) => void = () => {}; onShot: (s: Shot) => void = () => {}; onEject: (at: THREE.Vector3, vel: THREE.Vector3, turn: THREE.Quaternion) => void = () => {}; onAmmo: () => void = () => {}; /** is somebody in the way who must not be hurt? */ guard: (from: THREE.Vector3, dir: THREE.Vector3) => boolean = () => false; onGuard: () => void = () => {};
  readonly eyepiece = V(); /** radius of the clear circle over its distance */ eyeRadius = 0.2;
  /** may he shoot now? (set by the game) */ blocked = false;
  constructor(rifle: Rifle, walker: Walker) { this.rifle = rifle; this.walker = walker; rifle.object.matrixAutoUpdate = false; rifle.bolt.matrixAutoUpdate = rifle.magazine.matrixAutoUpdate = rifle.trigger.matrixAutoUpdate = false; for (const c of [...Object.values(INSPECT), draw, reload, FREE]) this.tracks.set(c, new Track(c)); this.pos.snap(REST.p); this.rot.snap(REST.q); }

  /** heat of the barrel 0..1 */ get warmth() { return RU.heat.value as number; } muzzle(out: THREE.Vector3) { return out.set(0, 0, MUZZLE[2] / 1000).applyMatrix4(this.world); }
  get armed() { return this.out > 0; } get busy() { return this.act !== 'none'; } get inHand() { return this.act !== 'draw' && this.act !== 'stow' && this.out >= 1; }
  get state(): WeaponState {
    if (this.act === 'draw') return 'drawing'; if (this.act === 'stow') return 'putting away'; if (this.out <= 0) return 'holstered'; if (this.act === 'inspect') return 'inspecting'; if (this.act === 'reload') return 'reloading'; if (this.act === 'cycle' || this.firedT < 0.2) return 'firing'; if (this.kAim.x > 0.5) return 'aiming'; if (this.lowered) return 'lowered';
    const w = this.walker; return w.runK01 > 0.5 ? 'running' : w.crouch01 > 0.5 ? 'crouching' : w.speed > 0.15 ? 'walking' : 'idle';
  }
  // ---- what the player asks for ------------------------------------------------------------------------
  toggle() { if (!this.walker.onFoot || this.act === 'draw' || this.act === 'stow') return; if (this.out > 0) this.stow(); else this.drawIt(); }
  drawIt() { if (this.out > 0 || !this.walker.onFoot) return; this.start('draw', draw); this.clipK = 1; this.lowered = false; this.out = 0.001; this.hands[1].kTo = 1; this.grip(1, 'hold', 0.01); this.grip(0, 'fore', 0.01); this.hands[0].slide = this.hands[0].s0 = this.hands[0].s1 = 0; const t = this.track!; t.sample(0); this.fromTrack(t); this.pos.snap(this.tp); this.rot.snap(this.tq); }
  stow() { if (this.out <= 0 || this.act === 'stow') return; this.endAction(); this.wantAim = false; this.act = 'stow'; this.clip = draw; this.track = this.tracks.get(draw)!; this.ct = draw.len; this.speed = -1.12; this.hi = this.ci = 0; this.hands[0].kTo = 0; this.cue('cloth', 0.8); }
  /** Straight onto his back, without any motion (the machine is waiting). */
  reset() { this.act = 'none'; this.clip = null; this.track = null; this.clipK = 0; this.out = 0; this.hands[0].k = this.hands[0].kTo = this.hands[1].k = this.hands[1].kTo = 0; this.free = false; this.inspecting = null; this.kAim.x = this.kAim.v = 0; this.boltTo = [0, 0]; this.mag = this.magTo = 0; }
  setAim(on: boolean) { if (on && !this.wantAim && this.act === 'inspect') this.cancel(); if (on) this.lowered = false; this.wantAim = on; }
  lower() { if (!this.inHand) return; if (this.act === 'inspect') this.cancel(); this.lowered = !this.lowered; this.cue('cloth', 0.5); }
  fire(): boolean {
    if (!this.inHand) return false; if (this.act === 'inspect') { this.cancel(); return false; } if (this.act !== 'none' || this.blocked || this.firedT < 0.3 || !this.walker.onFoot) return false;
    if (this.lowered) { this.lowered = false; return false; } if (this.kRun.x > 0.45 || this.kLow.x > 0.4 || this.kClose.x > 0.5) return false;
    if (this.ammo <= 0 && !this.endless) { this.cue('dry', 1); this.trig.v = 40; this.firedT = 0; this.reload(); return false; }
    if (this.guard(this.walker.eye, V().set(0, 0, -1).applyQuaternion(this.walker.eyeQuat))) { this.lowered = true; this.wantAim = false; this.cue('cloth', 0.6); this.onGuard(); return false; }
    this.firedT = 0; if (!this.endless) this.ammo--; this.onAmmo(); const w = this.walker, aimed = this.kAim.x > 0.8, m = V().set(0, 0.0, MUZZLE[2] / 1000).applyMatrix4(this.world), dir = V().set(0, 0, -1).applyQuaternion(w.eyeQuat);
    if (!aimed) { const s = 0.011 * (1 - this.kAim.x) * (1 + w.speed); dir.x += (Math.random() - 0.5) * s; dir.y += (Math.random() - 0.5) * s; dir.z += (Math.random() - 0.5) * s; dir.normalize(); }
    this.rec.shot(clamp(this.kAim.x, 0, 1)); this.trig.v = 52; RU.heat.value = Math.min(1, (RU.heat.value as number) + 0.35);
    this.onShot({ from: w.eye.clone(), dir, muzzle: m, aimed }); this.start('cycle', cycle); return true;
  }
  reload() { if (!this.inHand || this.act === 'reload' || (this.ammo >= CAP && !this.endless)) return; if (this.act === 'inspect') this.cancel(); if (this.act === 'cycle') return void (this.queued = true); this.start('reload', reload); }
  private queued = false;
  /** G goes down: a performance begins. Held, it turns into a look around the piece with the mouse. */
  inspect(force?: InspectName) {
    if (!this.inHand) return; if (this.act === 'inspect') { this.cancel(); return; } if (this.act !== 'none') return; this.lowered = false; this.wantAim = false;
    const e = Math.asin(clamp(this.a.copy(this.walker.up).dot(U.sunDir.value as THREE.Vector3), -1, 1)) / D, rain = (W.rain.value as number) > 0.15 || this.wetness > 0.45, low = e < 24 && e > -2 && (W.overcast.value as number) < 0.6; let n: InspectName;
    if (force) n = force; else if (++this.rare > 3 && Math.random() < 0.07) n = 'long'; else if (rain) n = 'rain'; else if (low) n = Math.random() < 0.65 ? 'sun' : this.last === 'standard' ? 'material' : 'standard'; else { const r = Math.random(); n = this.last === null || (r < 0.5 && this.last !== 'standard') ? 'standard' : r < 0.78 && this.last !== 'material' ? 'material' : e > 0 && this.last !== 'sun' ? 'sun' : 'standard'; }
    if (n === 'long') this.rare = 0; this.last = n; this.inspecting = n; this.start('inspect', INSPECT[n]);
  }
  private last: InspectName | null = null;
  hold(on: boolean) { if (on && this.act === 'inspect' && !this.free) { this.free = true; this.inspecting = null; this.lastClip = this.track; this.lastT = this.ct; this.swap = 1; this.boltTo = [0, 0]; this.freeX = this.fx.x = clamp(this.ct * 0.12, 0.05, 0.4); this.fx.v = 0; this.freeY = this.freeZ = this.fy.x = this.fz.x = 0; this.grip(0, 'fore', 0.5); this.grip(1, 'hold', 0.4); } else if (!on && this.free) this.cancel(); }
  private swap = 0;
  look(dx: number, dy: number, wheel: number) { this.freeX = clamp(this.freeX + dx * 0.0011, 0, 1); this.freeY = clamp(this.freeY + dy * 0.0026, -1, 1); this.freeZ = clamp(this.freeZ - wheel * 0.0012, -0.4, 1); }
  cancel() { if (this.act !== 'inspect') return; this.cue('cloth', 0.5); this.endAction(); }
  /** Lets go of the current action and slides back into the everyday pose. */
  private endAction() { if (this.track) { this.lastClip = this.free ? this.tracks.get(FREE)! : this.track; this.lastFree = this.free; this.lastT = this.ct; } if (this.magTo > 0.05 || this.mag > 0.05) this.magTo = 0; this.act = 'none'; this.free = false; this.inspecting = null; this.clip = null; this.track = null; this.boltTo = [0, 0]; if (this.hands[0].name !== 'fore' || this.hands[0].s1) this.grip(0, 'fore', 0.42); if (this.hands[1].name !== 'hold') this.grip(1, 'hold', 0.35); }
  private start(a: 'draw' | 'inspect' | 'reload' | 'cycle', c: Clip) { this.act = a; this.clip = c; this.track = this.tracks.get(c) ?? null; this.ct = 0; this.speed = 1; this.hi = this.ci = 0; this.free = false; this.swap = 0; }
  private grip(h: 0 | 1, n: GripName, dur: number, slide = 0) { const x = this.hands[h]; x.from.p.copy(x.g.p); x.from.q.copy(x.g.q); x.from.f.set(x.g.f); x.s0 = 0; x.s1 = slide; x.to = grips[n]; x.part0 = x.part; x.part = RIDES(n); const d = this.a.copy(x.to.p).sub(x.g.p).length(); x.lift = smooth(d, 0.035, 0.16); if (x.name === n && d < 0.12) x.lift = 0; x.name = n; x.t = 0; x.dur = dur; x.slide = slide; }
  private cue(n: string, s = 1) { this.onCue(n, s, this.a.setFromMatrixPosition(this.world)); }

  // ---- every frame -------------------------------------------------------------------------------------
  /** What the state of the piece does to walking. */
  filter(i: WalkInput) { if (this.out <= 0) return; if (this.kAim.x > 0.3 || this.act === 'reload') i.run = false; if (i.run && this.act === 'inspect') this.cancel(); if (this.kAim.x > 0.3) { i.x *= 0.6; i.z *= 0.6; } }
  private fromTrack(t: Track) { const o = t.out; this.tq.copy(t.rot); this.a.set(o[3]! / 1000, o[4]! / 1000, o[5]! / 1000); this.tp.set(o[0]!, o[1]!, o[2]!).sub(this.a.applyQuaternion(this.tq)).add(this.b.copy(HAND).applyQuaternion(this.tq)); }

  /** Before the eyes and arms of the walker are final. `dt` is zero while the world stands still. */
  update(dt: number) {
    const w = this.walker, H = this.hands, r = this.rifle;
    if (w.seated) { if (this.out > 0) this.reset(); r.object.visible = false; w.armed = w.brace = 0; this.lens = w.lens = 62; this.dof = this.sight = 0; RU.pupil.value = 0; w.headLean = 0; return; }
    r.object.visible = w.mode !== 'exit' || w.climb > 0.5; if (w.mode === 'enter' && w.climb < 0.8) r.object.visible = false;
    if (!w.onFoot && this.out > 0 && this.act !== 'stow') this.stow();
    const h = Math.max(1e-4, dt); if (dt > 0) this.advance(dt);
    { const t = this.out <= 0 ? 0.2 : 0.34 + 0.3 * this.aim + 0.5 * Math.exp(-this.firedT * 3) + (this.act === 'cycle' || this.act === 'reload' || this.act === 'draw' ? 0.28 : 0) + 0.22 * this.kRun.x; ARM.tense.value = (ARM.tense.value as number) + (Math.min(1, t) - (ARM.tense.value as number)) * (1 - Math.exp(-h * 9)); }
    // ---- weights ----
    const inHand = this.act !== 'draw' && this.act !== 'stow' && this.out > 0, still = this.act === 'none' || this.act === 'cycle';
    const run = inHand && this.act !== 'reload' && this.act !== 'inspect' ? w.runK01 : 0; this.kRun.to(run * (1 - this.kAim.x), 9, 0.85, h); this.kLow.to(inHand && this.lowered && still ? 1 : 0, 7.5, 0.85, h); this.kCrouch.to(w.crouch01, 8, 0.9, h); this.kClose.to(inHand && still && this.blockedAhead() ? 1 : 0, 9, 0.85, h);
    this.kAim.to(this.wantAim && inHand && still && w.onFoot && this.kClose.x < 0.4 ? 1 : 0, 13, 1, h); const aim = clamp(this.kAim.x, 0, 1); this.aim = aim; w.armed += ((this.out > 0 && this.act !== 'stow' ? 1 : 0) - w.armed) * (1 - Math.exp(-h * 6));
    // ---- target pose in the frame of the eyes ----
    const P = this.c.copy(REST.p), R = this.q.copy(REST.q), mix = (o: Pose, k: number) => { if (k > 0.0005) { P.lerp(o.p, k); R.slerp(o.q, clamp(k, 0, 1)); } };
    mix(CROUCH, this.kCrouch.x); mix(LOW, this.kLow.x); mix(RUN, this.kRun.x); mix(CLOSE, this.kClose.x); mix(AIM, aim);
    const inC = !!this.track, fadeIn = this.clip?.blend?.[0] ?? 0.4, fadeOut = this.clip?.blend?.[1] ?? 0.5; let k = 0;
    if (inC && this.clip) k = this.free ? 1 : Math.min(this.act === 'draw' || this.act === 'stow' ? 1 : smooth(this.ct, 0, fadeIn), this.act === 'stow' ? 1 : smooth(this.clip.len - this.ct, 0, fadeOut));
    if (this.act === 'none' || this.act === 'cycle') this.clipK = Math.max(0, this.clipK - h / 0.55); else this.clipK = Math.max(k, this.clipK - h / 0.55); const ck = this.act === 'none' || this.act === 'cycle' ? smooth(this.clipK, 0, 1) : k;
    let dof = 0, glint = 0, slide = 0; const see = this.b.set(0, 0, -0.08), head = this.a.set(0, 0, 0); this.lagT.copy(head);
    const tr = this.track ?? this.lastClip; if (tr && ck > 0.001) {
      const freeNow = this.free || (!this.track && this.lastFree); if (freeNow) { const f = this.tracks.get(FREE)!; this.fx.to(this.freeX, 6.5, 0.8, h); this.fy.to(this.freeY, 6.5, 0.75, h); this.fz.to(this.freeZ, 6, 0.85, h); f.sample(clamp(this.fx.x, 0, 1)); this.fromTrack(f); this.tq.multiply(this.q1.setFromEuler(this.e.set(this.fy.x * -9 * D, 0, this.fy.x * 34 * D * (this.fx.x > 0.6 ? 1 : -1) * smooth(Math.abs(this.fx.x - 0.6), 0.05, 0.25)))); this.tp.addScaledVector(this.a.set(-0.02, 0.05, 0.05), this.fz.x); }
      else { tr.sample(this.track ? this.ct : this.lastT); this.fromTrack(tr); }
      const o = freeNow ? this.tracks.get(FREE)!.out : tr.out; let sx = o[6]!, sy = o[7]!, sz = o[8]!, d = o[9]!, g = o[10]!, h0 = o[11]!, h1 = o[12]!, h2 = o[13]!, sl = o[14]!;
      if (this.free && this.swap > 0 && this.lastClip) { this.swap = Math.max(0, this.swap - h / 0.7); const s = smooth(this.swap, 0, 1), px = this.tp.x, py = this.tp.y, pz = this.tp.z; this.q2.copy(this.tq); this.lastClip.sample(this.lastT); this.fromTrack(this.lastClip); this.tp.set(lerp(px, this.tp.x, s), lerp(py, this.tp.y, s), lerp(pz, this.tp.z, s)); this.tq.slerp(this.q2, 1 - s); const l = this.lastClip.out; sx = lerp(sx, l[6]!, s); sy = lerp(sy, l[7]!, s); sz = lerp(sz, l[8]!, s); d = lerp(d, l[9]!, s); g = lerp(g, l[10]!, s); h0 = lerp(h0, l[11]!, s); h1 = lerp(h1, l[12]!, s); h2 = lerp(h2, l[13]!, s); sl = lerp(sl, l[14]!, s); }
      P.lerp(this.tp, ck); R.slerp(this.tq, ck); this.b.set(sx / 1000, sy / 1000, sz / 1000); dof = d * ck; glint = g * ck; this.lagT.set(h0, h1, h2).multiplyScalar(ck); slide = sl * ck;
    }
    const look = this.headS.to(this.lagT, 5, 0.9, h); void see; this.see.copy(this.b); this.wantDof = dof; this.front.to(slide, 7, 0.95, h);
    // ---- weight: the piece follows with its own inertia ----
    const stiff = lerp(this.act === 'inspect' || ck > 0.3 ? 13 : 15, 26, aim); this.pos.to(P, stiff, lerp(0.78, 0.95, aim), h); this.rot.to(R, stiff * 0.88, lerp(0.72, 0.95, aim), h); if (this.pos.x.distanceToSquared(P) > 1) { this.pos.snap(P); this.rot.snap(R); }
    const yaw = w.lookYaw, dy = Math.atan2(Math.sin(yaw - this.prevYaw), Math.cos(yaw - this.prevYaw)) / h, dp = (w.lookPitch - this.prevPitch) / h; this.prevYaw = yaw; this.prevPitch = w.lookPitch; const la = lerp(0.02, 0.0045, aim) * (1 - 0.6 * ck);
    if (dt > 0) this.lag.to(this.lagT.set(clamp(-dp, -5, 5) * la, clamp(-dy, -6, 6) * la, clamp(dy, -6, 6) * la * 0.8), 10, 0.55, h);
    this.shake.to(0, 30, 0.3, h); this.rec.step(h); const rc = this.rec, cy = this.carry, calm = lerp(1, 0.33, aim), T = U.time.value as number;
    if (dt > 0) { cy.step({ dt: h, aim, run: this.kRun.x, clip: ck, speed: w.speed, phase: w.phase01, steps: w.steps, stepSide: w.stepSide, stepForce: w.stepForce, breath: w.pose.breath, depth: w.pose.breathDepth, gust: gustAt(w.pos, T), idle: this.act === 'none' && this.out >= 1, turn: dy }); this.lagP.to(this.lagT.set(clamp(dy, -6, 6) * 0.0058, clamp(-dp, -5, 5) * 0.0044, 0).multiplyScalar(calm * calm * (1 - 0.6 * ck)), 8, 0.62, h); }
    this.shift.to(this.lagT.set(-w.accS01 * 0.0042 * calm, clamp(w.land01 * 0.34, -0.06, 0.03) * calm - clamp(w.air, 0, 0.3) * 0.06 * calm, clamp(w.accF01, -6, 6) * 0.0046 * calm), 9, 0.6, h);
    // changing from one hold to another, the weight swings: it dips on the way and rolls into the shoulder
    const sw = clamp(this.kAim.v, -7, 7) * (1 - ck), p = this.tp.copy(this.pos.x).add(this.shift.x).add(this.lagP.x).add(cy.p); p.y += rc.r.x * lerp(0.17, 0.035, aim) - Math.abs(sw) * 0.0032 * (1 - aim); p.x += rc.r.y * lerp(-0.12, -0.02, aim); p.z += rc.back * lerp(1, 0.66, aim) + rc.shoulder * 0.35;
    this.tq.setFromEuler(this.e.set(this.lag.x.x + rc.r.x + cy.r.x - Math.abs(sw) * 0.006 * (1 - aim), this.lag.x.y + rc.r.y + cy.r.y, this.lag.x.z + rc.r.z + this.shake.x + cy.r.z - this.shift.x.x * 1.4 + sw * 0.011 * (1 - aim)));
    const rq = this.q.copy(this.tq).multiply(this.rot.q);
    // ---- frame of the eyes in figure space ----
    w.headLean = aim * (1 - ck); // cheek to the stock
    this.brace0 += (lerp(-0.36, 0.14, this.act === 'inspect' ? ck : 0) * w.armed - this.brace0) * (1 - Math.exp(-h * 5)); w.brace = this.brace0 - rc.shoulder * 2.2 * w.armed; // the shoulder is pushed back
    const A = w.matrix, inv = this.inv.copy(A).invert(); this.qBody.setFromRotationMatrix(A).invert(); const follow = Math.max(aim, ck); this.a.crossVectors(w.look, w.up); this.q1.setFromRotationMatrix(this.m.makeBasis(this.a, w.up, this.lagT.copy(w.look).negate())).multiply(this.q2.setFromAxisAngle(this.lagT.set(1, 0, 0), w.lookPitch * (w.lookPitch < 0 ? 0.5 : 0.78))); this.q1.slerp(w.eyeQuat, follow);
    this.eF.copy(w.eye).applyMatrix4(inv); this.qF.copy(this.qBody).multiply(this.q1);
    if (glint > 0.01) this.seekSun(glint, rq, inv, h); else this.glint.multiplyScalar(Math.exp(-h * 4)); if (this.glint.lengthSq() > 1e-9) rq.premultiply(this.q2.setFromEuler(this.e.set(this.glint.x, this.glint.y, this.glint.z)));
    this.a.copy(HAND).applyQuaternion(rq); p.sub(this.a); this.held.compose(p, rq, one).premultiply(this.m.compose(this.eF, this.qF, one));
    // ---- on his back ----
    this.slung.compose(this.a.set(0.07, 1.0, 0.63), this.q1.setFromEuler(this.e.set(64 * D, 78 * D, -10 * D)), one).premultiply(w.pose.spine); const o = this.out >= 1 ? 1 : smooth(this.out, 0.26, 0.62); if (o >= 1) this.matrix.copy(this.held); else if (o <= 0) this.matrix.copy(this.slung); else { this.slung.decompose(this.a, this.q1, this.lagT); this.held.decompose(this.b, this.q2, this.lagT); this.matrix.compose(this.a.lerp(this.b, o), this.q1.slerp(this.q2, o), one); }
    this.world.multiplyMatrices(A, this.matrix); r.object.matrix.copy(this.matrix); r.object.matrixWorldNeedsUpdate = true;
    // ---- moving parts ----
    this.boltUp.to(this.boltTo[0]!, 30, 0.85, h); this.boltBack.to(this.boltTo[1]!, 26, 0.9, h); const [M0, M1, M2] = this.parts; void M0; M1.makeRotationZ(clamp(this.boltUp.x, 0, 1.05) * 60 * D).setPosition(0, 0, clamp(this.boltBack.x, 0, 1.03) * 0.072); r.bolt.matrix.copy(M1); r.bolt.matrixWorldNeedsUpdate = true;
    if (dt > 0) { const d = this.magTo - this.mag; this.magV = clamp(d * 9, -3.4, 3.4); this.mag = Math.abs(d) < 0.002 ? this.magTo : this.mag + this.magV * dt; } const mk = this.mag, m2 = smooth(mk, 0.22, 1); M2.makeRotationX(m2 * 0.7).setPosition(-0.09 * m2, -0.055 * smooth(mk, 0, 0.3) - 0.24 * m2, 0.13 * m2); r.magazine.matrix.copy(M2); r.magazine.matrixWorldNeedsUpdate = true;
    this.trig.to(0, 22, 0.8, h); r.trigger.matrix.makeRotationX(-clamp(this.trig.x, 0, 1) * 0.16); r.trigger.matrixWorldNeedsUpdate = true;
    // ---- hands ----
    const ready = aim > 0.25 || this.firedT < 0.35; if (this.act === 'none' && H[1].t >= 1) { if (ready && H[1].name === 'hold') this.grip(1, 'fire', 0.16); else if (!ready && H[1].name === 'fire') this.grip(1, 'hold', 0.22); }
    for (const i of [0, 1] as const) this.solveHand(i, h);
    this.optics(aim, h, look, ck); this.weather(dt);
  }
  private see = V(); private gaze = new SwayV(); private front = new Sway(); private wantDof = 0;
  private solveHand(i: 0 | 1, h: number) {
    const x = this.hands[i], o = this.walker.pose.hands[i]; x.t = Math.min(1, x.t + h / Math.max(0.01, x.dur)); x.k += clamp(x.kTo - x.k, -h / 0.3, h / 0.3); const s = x.t * x.t * x.t * (x.t * (x.t * 6 - 15) + 10), g = x.g; mixGrip(g, x.from, x.to, s); g.p.z += x.s1 * 0.001 * s; if (!i) this.foreK += ((x.name.startsWith('fore') ? 1 : 0) - this.foreK) * (1 - Math.exp(-h * 9));
    const li = x.lift * Math.sin(Math.PI * Math.min(1, x.t)) ; if (li > 0.001) { this.a.set(-0.15, 1, 0).applyQuaternion(g.q); g.p.addScaledVector(this.a, li * 0.05); const r = grips.trace.f; for (let j = 12; j < 60; j += 4) { this.q1.fromArray(g.f, j).slerp(this.q2.fromArray(r, j), li * 0.45); this.q1.toArray(g.f, j); } }
    if (this.act === 'inspect' || x.k > 0.99) { // fingers are never quite still
      const T = U.time.value as number, live = this.act === 'inspect' ? 1 : 0.45; this.g.f.set(g.f); this.g.p.copy(g.p); if (!i) this.g.p.z += this.front.x * 0.001 * this.foreK; this.g.q.copy(g.q); for (let f = 0; f < 5; f++) { const n = Math.max(0, Math.sin(T * (0.53 + f * 0.13) + f * 2.1 + i * 3) - 0.72) * 0.34 * live; if (n > 0) for (let j = f ? 0 : 1; j < (f ? 1 : 3); j++) { const at = (f * 3 + j) * 4; this.q1.fromArray(this.g.f, at); this.q2.setFromAxisAngle(this.a.set(0, 0, 1), n * (f ? 1 : 0.4)); this.q2.multiply(this.q1).toArray(this.g.f, at); } }
    } else { this.g.f.set(g.f); this.g.p.copy(g.p); if (!i) this.g.p.z += this.front.x * 0.001 * this.foreK; this.g.q.copy(g.q); }
    if (i && x.name === 'fire' || i && this.trig.x > 0.02) this.curl(1, clamp(this.trig.x, 0, 1.2) * 0.2); // the finger is what moves the trigger
    const sq = this.rec.squeeze * 0.05, re = this.carry.regrip * (this.act === 'none' ? 1 : 0); if (sq > 0.001) for (let f = i ? 2 : 1; f < 5; f++) this.curl(f, sq * (0.7 + 0.12 * f)); if (re > 0.01) for (let f = i ? 2 : 1; f < 5; f++) this.curl(f, -0.17 * Math.sin(Math.PI * clamp(re * 1.5 - (4 - f) * 0.16, 0, 1)));
    if (x.k <= 0) { o.hold = 0; return; }
    // a hand on a moving part goes with it
    const part = x.part || x.part0, pk = x.part && x.part0 ? 1 : x.part ? s : 1 - s; this.m.copy(this.matrix); if (part && pk > 0) { this.parts[part as 1 | 2].decompose(this.a, this.q1, this.b); this.q2.identity(); if (part === 1) { this.q2.slerp(this.q1, 0.38); this.a.add(this.b.set(...KNOB).multiplyScalar(0.001).applyQuaternion(this.q1)).sub(this.b.set(...KNOB).multiplyScalar(0.001).applyQuaternion(this.q2)); /* the knob rolls in the fingers, the wrist turns only a little */ this.q1.copy(this.q2); this.q2.identity(); } this.a.multiplyScalar(pk); this.q2.slerp(this.q1, pk); this.m.multiply(this.held2.compose(this.a, this.q2, one)); }
    const k = smooth(x.k, 0, 1); this.c.copy(o.pos); this.q.copy(o.quat); this.lagT.copy(o.pole); place(o, i, this.m, this.g); o.hold = k;
    this.b.set(...(MOWER.shoulders[i] as unknown as [number, number, number])).applyMatrix4(this.walker.pose.spine); if (i) this.b.x *= -1; x.swivel += (bestPole(this.b, o, x.swivel, this.a) - x.swivel) * (1 - Math.exp(-h * 9)); bestPole.at(this.b, o, x.swivel + this.rec.elbow * (i ? 0.9 : -0.6), o.pole); wrist(this.b, o, x.swivel, this.diag[i]);
    if (k < 1) { o.pos.lerpVectors(this.c, o.pos, k); o.pos.y += Math.sin(Math.PI * k) * 0.04; o.quat.copy(this.q.slerp(o.quat, k)); o.pole.lerpVectors(this.lagT, o.pole, k); }
  }
  /** bends one finger further (or lets go of the wood, negative), radians at the knuckle */
  private curl(f: number, a: number) { for (let j = 0; j < 3; j++) { const at = (f * 3 + j) * 4; this.q1.fromArray(this.g.f, at); this.q2.setFromAxisAngle(this.a.set(0, 0, 1), -a * (j === 0 ? 0.55 : j === 1 ? 1 : 0.6)).multiply(this.q1).toArray(this.g.f, at); } }
  /** For the tests: distance shoulder to wrist, sideways and up-down bend of the wrist [deg]. */ readonly diag = [[0, 0, 0, 0], [0, 0, 0, 0]];
  private foreK = 1;
  private held2 = new THREE.Matrix4();
  private advance(dt: number) {
    this.firedT += dt; RU.heat.value = Math.max(0, (RU.heat.value as number) - dt * 0.16); if (!this.clip || this.free) return; const c = this.clip, t0 = this.ct; this.ct = clamp(this.ct + dt * this.speed, 0, c.len); const H = this.hands;
    if (this.act === 'stow') { this.out = Math.max(0.001, this.ct / c.len); if (t0 > 0.62 && this.ct <= 0.62) this.cue('stow', 1); if (this.ct < 0.24) H[1].kTo = 0; if (this.ct <= 0 && H[1].k <= 0.01) { this.out = 0; this.act = 'none'; this.clip = this.track = null; this.clipK = 0; this.lastClip = null; } return; }
    if (this.act === 'draw') { this.out = Math.max(0.001, this.ct / c.len); if (this.ct > 0.46) H[0].kTo = 1; }
    while (this.hi < c.hands.length && c.hands[this.hi]!.t <= this.ct) { const g = c.hands[this.hi++]!; this.grip(g.hand === 'L' ? 0 : 1, g.to as GripName, g.dur, g.slide ?? 0); }
    while (c.cues && this.ci < c.cues.length && c.cues[this.ci]![0] <= this.ct) { const [, n, s] = c.cues[this.ci++]!; this.event(n, s ?? 1); }
    if (this.ct >= c.len) { if (this.act === 'draw') this.out = 1; const q = this.queued; this.queued = false; this.lastClip = this.track; this.lastT = this.ct; this.lastFree = false; this.act = 'none'; this.inspecting = null; this.clip = null; this.track = null; this.clipK = 0; if (q) this.reload(); }
  }
  private event(n: string, s: number) {
    if (n === 'boltUp') { this.boltTo[0] = 1; this.rec.knock(0, 0.05, 0.5); } else if (n === 'boltBack') { this.boltTo[1] = 1; this.rec.knock(0.26, 0.34, 0.12); if (this.act === 'cycle') { const w = this.world; this.onEject(V().set(PORT[0] / 1000, PORT[1] / 1000, PORT[2] / 1000).applyMatrix4(w), V().set(1.5, 1.2, 0.5).transformDirection(w).multiplyScalar(1.9 + Math.random() * 0.5).add(this.walker.vel), Q().setFromRotationMatrix(w)); } } else if (n === 'boltFwd') { this.boltTo[1] = 0; this.rec.knock(-0.3, -0.4, -0.1); } else if (n === 'boltDown') { this.boltTo[0] = 0; this.rec.knock(0, -0.08, -0.55); }
    else if (n === 'magOut') this.magTo = 1; else if (n === 'magIn') this.magTo = 0; else if (n === 'magSet') { this.rec.knock(-0.03, 0.34, 0.1); this.ammo = CAP; this.onAmmo(); } else if (n === 'shake') { this.shake.v += 5; this.shaken = 1; } else if (n === 'wipe') RU.lensWet.value = Math.max(0, (RU.lensWet.value as number) - 0.4);
    this.cue(n, s);
  }
  private shaken = 0;
  /** A wall or trunk right in front of the muzzle: he lifts it. */
  private blockedAhead() { const w = this.walker, p = this.a.copy(w.pos).addScaledVector(w.look, 0.62).normalize(); for (const c of this.colliders) { if (c.low || p.x * c.a[0] + p.y * c.a[1] + p.z * c.a[2] < 0.9) continue; const ex = c.b[0] - c.a[0], ey = c.b[1] - c.a[1], ez = c.b[2] - c.a[2], ee = ex * ex + ey * ey + ez * ez, t = ee > 1e-9 ? clamp(((p.x - c.a[0]) * ex + (p.y - c.a[1]) * ey + (p.z - c.a[2]) * ez) / ee, 0, 1) : 0, d = Math.hypot(p.x - c.a[0] - ex * t, p.y - c.a[1] - ey * t, p.z - c.a[2] - ez * t) * PLANET_RADIUS; if (d < c.r + 0.16) return true; } return false; }
  /** Turns the face he is looking at until it throws the sun into his eyes, and a little past, so that the glare wanders. */
  private seekSun(k: number, rq: THREE.Quaternion, inv: THREE.Matrix4, h: number) {
    const day = Math.max(1 - (W.overcast.value as number), 0.15), T = U.time.value as number, n = this.a.set(this.see.x < -0.004 ? -1 : this.see.x > 0.004 ? 1 : 0, Math.abs(this.see.x) < 0.004 ? 1 : 0.12, 0).normalize().applyQuaternion(rq); this.q1.copy(this.qF).invert();
    const s = this.lagT.copy((U.keyIsMoon.value as number) > 0.5 ? (U.moonDir.value as THREE.Vector3) : (U.sunDir.value as THREE.Vector3)).transformDirection(inv).applyQuaternion(this.q1), e = this.c.copy(this.pos.x).negate().normalize(); s.add(e).normalize(); const ax = this.c.crossVectors(n, s), l = ax.length(), ang = Math.min(Math.atan2(l, n.dot(s)), 11 * D) * k * day; ax.multiplyScalar(l > 1e-5 ? ang / l : 0); ax.x += Math.sin(T * 1.15) * 0.05 * k; ax.y += Math.sin(T * 0.83 + 1) * 0.035 * k; this.glint.lerp(ax, 1 - Math.exp(-h * 2.6));
  }
  private optics(aim: number, h: number, look: THREE.Vector3, ck: number) {
    const w = this.walker; // head: the little movements of a man looking at something in his hands, and the push of the shot
    { const s = this.a.copy(this.see).applyMatrix4(this.world).sub(w.eye).applyQuaternion(this.q1.copy(w.eyeQuat).invert()), on = this.act === 'inspect' || this.clipK > 0 ? ck * smooth(this.wantDof, 0, 0.6) * 0.56 : 0, z = Math.max(0.08, -s.z); this.gaze.to(this.lagT.set(clamp(Math.atan2(s.y, z), -0.6, 0.4) * on, -clamp(Math.atan2(s.x, z), -0.6, 0.6) * on, 0), 3.4, 1, h); } // the eyes go to what the hands show them
    w.eyeQuat.multiply(this.q1.setFromEuler(this.e.set(look.x * D + this.gaze.x.x + this.rec.head.x, look.y * D + this.gaze.x.y + this.rec.head.y, look.z * D + this.rec.head.z)));
    if (ck > 0.02 && this.act === 'inspect') { const lo = -0.34, hi = 0.24; if (w.lookPitch < lo) w.lookPitch += (lo - w.lookPitch) * (1 - Math.exp(-h * 3.2)); else if (w.lookPitch > hi) w.lookPitch += (hi - w.lookPitch) * (1 - Math.exp(-h * 3.2)); }
    if (aim > 0.3) w.lookPitch = clamp(w.lookPitch, -1.0, 0.95);
    this.lens = lerp(lerp(62, 40, ck * (this.act === 'inspect' || this.clipK > 0 ? smooth(this.wantDof, 0, 0.8) : 0)), 21.5, smooth(aim, 0.25, 1));
    w.lens = this.lens; w.zoom = aim > 0.02 || this.wantAim ? 14 : 5;
    const e = this.world.elements, c = RU.eyepiece.value as THREE.Vector3; c.set(0, SCOPE_Y / 1000, OCULAR.z / 1000).applyMatrix4(this.world); (RU.axis.value as THREE.Vector3).set(-e[8]!, -e[9]!, -e[10]!).normalize(); (RU.right.value as THREE.Vector3).set(e[0]!, e[1]!, e[2]!).normalize(); (RU.up.value as THREE.Vector3).set(e[4]!, e[5]!, e[6]!).normalize();
    this.a.copy(w.eye).sub(c); const off = this.b.set(this.a.dot(RU.right.value), this.a.dot(RU.up.value), 0); const lined = smooth(0.03 - off.length(), 0, 0.02), s = smooth(aim, 0.72, 0.98) * lined; this.sight = s; this.eyepiece.copy(c); this.eyeRadius = 0.0162 / Math.max(0.03, this.a.length()); RU.pupil.value = this.out >= 1 ? s * 0.0162 : 0; (RU.shadow.value as THREE.Vector2).set(-off.x * 0.9, -off.y * 0.9); RU.glow.value = (0.12 + 0.9 * (U.night.value as number)) * s;
    this.a.copy(this.see).applyMatrix4(this.world); const d = clamp(this.a.distanceTo(w.eye), 0.12, 3); this.focus = this.focS.to(d, 6, 0.95, h); this.dof = clamp(this.dofS.to(this.wantDof, 5, 1, h), 0, 1);
  }
  private weather(dt: number) {
    const down = (RU.down.value as THREE.Vector3).copy(this.walker.up).negate(), i = this.m.copy(this.world).invert(); down.transformDirection(i); const rain = W.rain.value as number; if (dt <= 0) return;
    const out = this.out >= 1 ? 1 : 0.4; this.wetness = clamp(this.wetness + dt * (rain > 0.02 ? (0.045 + 0.09 * rain) * out : -0.016), 0, 1); if (this.shaken > 0) { this.shaken = Math.max(0, this.shaken - dt * 2.5); this.wetness = Math.max(0.35 * Math.min(1, this.wetness * 2), this.wetness - dt * 0.5); } RU.wet.value = this.wetness; RU.lensWet.value = clamp((RU.lensWet.value as number) + dt * (rain > 0.02 ? 0.05 * rain * out : -0.02), 0, 1);
    (RU.flow.value as THREE.Vector3).addScaledVector(down, dt * (2.5 + 9 * this.rot.w.length() + this.shaken * 60) * smooth(this.wetness, 0.1, 0.6));
  }
}
