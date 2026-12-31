/** Procedural soundscape: machine, moving air, animals. No samples; see worklet/*.js for the synthesis. */
import type * as THREE from 'three/webgpu';
import { MOWER, type MowerState } from '../vehicle/spec.ts';
import { SITES } from '../world/layout.ts';
import { effectiveSunElevation, dot, norm, type V3 } from '../core/sphere.ts';
import { sun as sunNow } from '../sky/sun.ts';
import { PLANET_RADIUS } from '../core/constants.ts';
import { Rng } from '../core/rng.ts';
import { Ear, Emitter, Knob, loadWorklets, outdoorImpulse, type EmitterOpts } from './graph.ts';
import { Phrase, SPECIES, type Species } from './birds.ts';

export interface AudioFrame {
  state: MowerState; dt: number; time: number;
  listenerPos: THREE.Vector3; listenerForward: THREE.Vector3; listenerUp: THREE.Vector3;
  mowerPos: THREE.Vector3; mowerFwd: THREE.Vector3; mowerUp: THREE.Vector3;
  /** degrees at the listener */ sunElevation: number;
  /** 0..1.3 */ gust: number;
  /** 0..1: how much uncut grass is being cut right now */ cutting: number;
  surface: { gravel: number; soil: number };
  firstPerson: boolean;
  /** all 0..1; `calm` is 1 when animals are out and about */ sky: { rain: number; puddle: number; leaf: number; drip: number; calm: number; spray: number };
  /** the listener's own body */ self: { exertion: number; flow: number };
}
export interface Footfall { side: 0 | 1; strength: number; run: boolean; hard: number; /** metres */ water: number; gravel: number; soil: number; wet: number }
/** Directions or world positions; anything shorter than 2 m is treated as a direction from the planet's centre. */
export interface SoundSites { oak: V3; house: V3; trees: V3[]; clothesline: V3 }
export interface SoundOptions { /** render into this context instead of a live one (offline tests) */ context?: BaseAudioContext; seed?: number }

export const LAYERS = ['exhaust', 'engine', 'deck', 'gear', 'wind', 'leaves', 'cloth', 'house', 'birds', 'bee', 'insects', 'choir', 'rain', 'metal', 'roof', 'drops', 'thunder', 'self', 'rifle', 'range'] as const;
export type Layer = (typeof LAYERS)[number];

/** Mix. Linear gains; measured levels are in the comments of tools/audio-render.mjs output. */
const MIX: Record<Layer, number> = { exhaust: 0.52, engine: 0.33, deck: 0.25, gear: 0.34, wind: 0.8, leaves: 0.9, cloth: 0.35, house: 0.7, birds: 0.20, bee: 0.06, insects: 0.11, choir: 0.024, rain: 0.85, metal: 0.8, roof: 0.8, drops: 1, thunder: 0.95, self: 1.25, rifle: 1.15, range: 1 };
const VOICES = 5, BUGS = 3, DEG = 180 / Math.PI;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

interface Tree { dir: V3; h: number; type: number }
/** One individual bird: keeps its perch, pitch and rhythm for a whole bout, then moves on. */
interface Singer { sp: Species; next: number; left: number; pitch: number; mood: number; x: number; y: number; z: number; reply: number }

export class Soundscape {
  /** 'idle' until start(), 'failed' when AudioWorklet is unavailable (insecure origin): everything becomes a no-op. */
  status: 'idle' | 'loading' | 'running' | 'failed' = 'idle';
  context: BaseAudioContext | null = null;
  private readonly rng: Rng; private readonly seed: number; private readonly opts: SoundOptions;
  private readonly trees: Tree[] = []; private readonly houseDir: V3; private readonly lineDir: V3;
  private readonly ear = new Ear(); private readonly phrase = new Phrase();
  private mower!: AudioWorkletNode; private air!: AudioWorkletNode; private fauna!: AudioWorkletNode; private wet!: AudioWorkletNode; private hoodRain!: Emitter; private roofRain!: Emitter; private crownRain!: Emitter; private calm = 1;
  private readonly k: Record<string, Knob> = {};
  private exhaust!: Emitter; private body!: Emitter; private deck!: Emitter; private gear!: Emitter; private cloth!: Emitter; private house!: Emitter; private bee!: Emitter;
  private readonly crowns: Emitter[] = []; private readonly crownTree = [-1, -1, -1]; private readonly crownFade = [0, 0, 0]; private readonly onKeys = ['on0', 'on1', 'on2']; private readonly typeKeys = ['type0', 'type1', 'type2'];
  private readonly voices: Emitter[] = []; private readonly voiceFree = new Float64Array(VOICES); private readonly voiceLevel = new Float64Array(VOICES);
  private readonly bugs: Emitter[] = []; private readonly bugHush = new Float64Array(BUGS); private readonly bugMove = new Float64Array(BUGS); private readonly nearKeys = ['near0', 'near1', 'near2'];
  private readonly singers: Singer[] = [];
  private gun!: AudioWorkletNode; private readonly hits: Emitter[] = []; private rail!: Emitter; private hitAt = 0; private fright = 0; private air0: GainNode | null = null;
  private master!: GainNode; private readonly solos: Record<string, number> = {};
  private muted = false; private ignitionOn: boolean | null = null; private fp = 1; private day = 1; private lift = 0; private lastBump = 1; private lastHit = 0; private readonly susp = [0, 0, 0, 0];
  private beeT = 0; private beeDur = 0; private beeWait = 9; private readonly beeA = new Float64Array(3); private readonly beeB = new Float64Array(3); private beeHz = 200;

  constructor(sites: SoundSites, opts: SoundOptions = {}) {
    this.opts = opts; this.seed = opts.seed ?? (Date.now() & 0xffffff); this.rng = new Rng(this.seed);
    this.houseDir = norm(sites.house); this.lineDir = norm(sites.clothesline);
    const oak = norm(sites.oak); this.trees.push({ dir: oak, h: 4.6, type: 0 });
    for (const t of sites.trees) { const dir = norm(t); if (dot(dir, oak) < 0.9995) this.trees.push({ dir, h: 3.2, type: treeType(dir) }); }
    for (const l of LAYERS) this.solos[l] = 1;
    // who lives here; rivals of the same species answer each other
    const cast: Species[] = ['robin', 'robin', 'cardinal', 'cardinal', 'chickadee', 'chickadee', 'songSparrow', 'songSparrow', 'dove', 'meadowlark', 'meadowlark', 'houseSparrow', 'houseSparrow', 'crow', 'crow', 'owl', 'owl'];
    for (const sp of cast) this.singers.push({ sp, next: this.rng.next() * (sp === 'owl' ? 14 : 0.45 * SPECIES[sp].rest) + 0.5, left: 0, pitch: 1, mood: 0, x: 0, y: PLANET_RADIUS, z: 0, reply: 0 });
  }

  /** Call from a user gesture. Safe to call again (resumes a suspended context). */
  async start(): Promise<void> {
    if (this.status === 'running') { await this.resume(); return; }
    if (this.status !== 'idle') return;
    this.status = 'loading';
    try {
      const ctx = this.context = this.opts.context ?? new AudioContext({ latencyHint: 'balanced' });
      const resumed = this.resume(); // must be requested inside the gesture, before the first await
      await loadWorklets(ctx); this.build(ctx); await resumed; this.status = 'running';
      if (this.ignitionOn) this.mower.port.postMessage({ t: 'ign', on: true });
      if (!this.opts.context) document.addEventListener('visibilitychange', this.onVisibility);
    } catch (e) { this.status = 'failed'; console.warn('Soundscape disabled:', e); }
  }
  private async resume() { const c = this.context; if (c instanceof AudioContext && c.state !== 'running') await c.resume(); }
  private readonly onVisibility = () => { const c = this.context; if (c instanceof AudioContext) void (document.hidden ? c.suspend() : c.resume()); };

  setMuted(b: boolean): void { this.muted = b; if (this.status === 'running') this.master.gain.setTargetAtTime(b ? 0 : 1, this.context!.currentTime, 0.06); }
  ignition(on: boolean): void { if (this.ignitionOn === on) return; this.ignitionOn = on; if (this.status === 'running') this.mower.port.postMessage({ t: 'ign', on }); }
  /** strength about 0.2 (tussock) .. 1 (hard landing) */
  bump(strength: number): void { if (this.status !== 'running' || strength < 0.03 || (this.lastBump < 0.12 && strength < this.lastHit * 1.4)) return; // one jolt often reports for several physics steps
    this.lastBump = 0; this.lastHit = strength; this.mower.port.postMessage({ t: 'bump', s: strength }); }
  footstep(s: Footfall): void { if (this.status === 'running') this.wet.port.postMessage({ t: 'step', side: s.side, s: s.strength, run: s.run, hard: s.hard, water: s.water, gravel: s.gravel, soil: s.soil, wet: s.wet }); }
  /** Climbing on and off: boot on the step plate, seat springs, hands, cloth. */
  mount(what: string): void {
    if (this.status !== 'running') return; const p = (m: object) => this.wet.port.postMessage(m);
    if (what === 'release' || what === 'grab') { p({ t: 'pat', a: 0.35 }); p({ t: 'cloth', a: 0.7, d: 0.35 }); } else if (what === 'push') { p({ t: 'spring', a: 0.55, d: 0.42 }); p({ t: 'cloth', a: 1, d: 0.6 }); } else if (what === 'plate') p({ t: 'plate', a: 0.5 }); else if (what === 'sit') { p({ t: 'spring', a: 1, d: 0.5 }); p({ t: 'cloth', a: 1.2, d: 0.7 }); } else if (what === 'jump') p({ t: 'cloth', a: 1, d: 0.3 });
  }
  /** Hands, cloth and steel of the rifle. */
  cue(name: string, strength = 1): void { if (this.status === 'running') this.gun.port.postMessage({ t: 'cue', n: name, a: strength }); }
  /** A shot by the listener. The house and the trees nearby answer it, rain swallows some of it, and everything that sings falls silent for a while. */
  shot(aimed: boolean): void {
    if (this.status !== 'running') return; const e = this.ear, near = (d: V3, k: number) => { const c = Math.min(1, d[0] * e.ux + d[1] * e.uy + d[2] * e.uz); return Math.exp(-Math.acos(c) * PLANET_RADIUS / k); }; let w = near(this.houseDir, 9) * 0.8; for (const t of this.trees) w += near(t.dir, 6) * 0.3;
    this.gun.port.postMessage({ t: 'shot', near: Math.min(1, w), wet: this.rainNow, aimed: aimed ? 1 : 0 }); this.fright = 1; for (const b of this.singers) { b.left = 0; b.next = Math.max(b.next, 9 + this.rng.next() * 26); } for (let v = 0; v < VOICES; v++) this.voiceFree[v] = Math.min(this.voiceFree[v]!, this.context!.currentTime + 0.12);
  }
  private rainNow = 0; private sizeK = 0;
  /** Something is struck, breaks, rises or falls at a place in the world. */
  hit(kind: string, at: { x: number; y: number; z: number }, strength = 1, size = 0.15): void {
    if (this.status !== 'running') return; const i = this.hitAt; this.hitAt = (i + 1) % this.hits.length; const em = this.hits[i]!; em.at(at.x, at.y, at.z); em.mix = MIX.range * this.solos.range!; em.place(this.ear, this.context!.currentTime); this.gun.port.postMessage({ t: 'hit', slot: i, k: kind, a: strength, s: size }); this.hitUntil[i] = this.context!.currentTime + 4; void this.sizeK;
  }
  private readonly hitUntil = [0, 0, 0, 0];
  /** Trolleys on their rails: speed in m/s and where. */
  rails(v: number, at: { x: number; y: number; z: number }): void { if (this.status !== 'running') return; const now = this.context!.currentTime; this.rail.at(at.x, at.y, at.z); this.rail.mix = v > 0.02 ? 0.5 * this.solos.range! : 0; this.rail.place(this.ear, now); this.k.rail!.set(this.rail.gain > 0.004 ? Math.min(1.5, v) : 0, now); }
  /** Light arrives at once, sound at 343 metres a second. */
  thunder(s: { dir: THREE.Vector3; dist: number; power: number }): void { if (this.status !== 'running') return; const e = this.ear; this.wet.port.postMessage({ t: 'thunder', delay: s.dist / 343, dist: s.dist, power: 0.45 + 0.75 * s.power, pan: 0.5 + 0.3 * (s.dir.x * e.rx + s.dir.y * e.ry + s.dir.z * e.rz) }); }
  /** Test aid: hear only the given layers, or everything with null. */
  solo(layers: Layer[] | null): void { for (const l of LAYERS) this.solos[l] = !layers || layers.includes(l) ? 1 : 0; }

  private build(ctx: BaseAudioContext) {
    const node = (name: string, channels: number[]) => new AudioWorkletNode(ctx, name, { numberOfInputs: 0, numberOfOutputs: channels.length, outputChannelCount: channels, processorOptions: { seed: this.seed & 0xffff } });
    const mower = this.mower = node('lp-mower', [1, 1, 1, 2]), air = this.air = node('lp-air', [2, 1, 1, 1, 1, 1]), fauna = this.fauna = node('lp-fauna', [1, 1, 1, 1, 1, 1, 1, 1, 1, 2]);
    const wetn = this.wet = node('lp-wet', [2, 1, 1, 1, 2, 2]);
    const limiter = new AudioWorkletNode(ctx, 'lp-master', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
    limiter.port.onmessage = () => console.warn('Soundscape: non-finite sample reached the master bus');
    const master = this.master = ctx.createGain(); master.gain.value = this.muted ? 0 : 1; limiter.connect(master); master.connect(ctx.destination);
    const wet = ctx.createGain(), hp = ctx.createBiquadFilter(), conv = ctx.createConvolver(), ret = ctx.createGain();
    hp.type = 'highpass'; hp.frequency.value = 170; conv.normalize = false; conv.buffer = outdoorImpulse(ctx, new Rng(77)); ret.gain.value = 0.5; wet.connect(hp); hp.connect(conv); conv.connect(ret); ret.connect(limiter);

    const mk = (from: AudioWorkletNode, out: number, o: EmitterOpts) => new Emitter(ctx, from, out, limiter, wet, o);
    const machine = { ref: 1.3, rolloff: 0.5, air: 34, occ: 0.75 };
    this.exhaust = mk(mower, 0, { ...machine, send: 0.13 }); this.body = mk(mower, 1, { ...machine, rolloff: 0.7, send: 0.07 });
    this.deck = mk(mower, 2, { ...machine, rolloff: 0.6, send: 0.08 }); this.gear = mk(mower, 3, { ...machine, rolloff: 0.9, send: 0.04 });
    for (let i = 0; i < 3; i++) this.crowns.push(mk(air, 1 + i, { ref: 3.6, rolloff: 1.3, send: 0.12, air: 38, occ: 0.95 }));
    this.cloth = mk(air, 4, { ref: 2, rolloff: 1.2, send: 0.2, occ: 0.95 }); this.house = mk(air, 5, { ref: 2.6, rolloff: 1.0, send: 0.45, occ: 0.95 });
    for (let i = 0; i < VOICES; i++) this.voices.push(mk(fauna, i, { hrtf: true, ref: 5, rolloff: 0.75, send: 0.42, air: 55, occ: 0.7 }));
    this.bee = mk(fauna, 5, { hrtf: true, ref: 0.45, rolloff: 1.0, send: 0.03 });
    for (let i = 0; i < BUGS; i++) this.bugs.push(mk(fauna, 6 + i, { ref: 2.2, rolloff: 1.1, send: 0.15 }));
    const wind = ctx.createGain(), choir = ctx.createGain(); wind.gain.value = MIX.wind; choir.gain.value = MIX.choir; air.connect(wind, 0); fauna.connect(choir, 9); wind.connect(limiter); choir.connect(limiter);
    for (const [o, l, name] of [[0, 'rain', 'gRain'], [4, 'thunder', 'gThunder'], [5, 'self', 'gSelf']] as const) { const g = ctx.createGain(); g.gain.value = MIX[l]; wetn.connect(g, o); g.connect(limiter); if (o === 4) g.connect(wet); this.k[name] = new Knob(g.gain, 0.1, 1e-3); }
    this.hoodRain = mk(wetn, 1, { ref: 1.4, rolloff: 0.9, send: 0.05, air: 34, occ: 0.85 }); this.roofRain = mk(wetn, 2, { ref: 3, rolloff: 1.1, send: 0.12, air: 40, occ: 0.95 }); this.crownRain = mk(wetn, 3, { ref: 3, rolloff: 1.3, send: 0.1, air: 40, occ: 0.95 });
    const gun = this.gun = node('lp-rifle', [2, 2, 1, 1, 1, 1, 1]), gh = ctx.createGain(), gs = ctx.createGain(); gh.gain.value = gs.gain.value = MIX.rifle; gun.connect(gh, 0); gun.connect(gs, 1); gh.connect(limiter); gs.connect(limiter); const send = ctx.createGain(); send.gain.value = 0.55; gs.connect(send); send.connect(wet); const hs = ctx.createGain(); hs.gain.value = 0.05; gh.connect(hs); hs.connect(wet); this.air0 = gs; this.k.gHand = new Knob(gh.gain, 0.05, 1e-3); this.k.gShot = new Knob(gs.gain, 0.05, 1e-3);
    for (let i = 0; i < 4; i++) { const em = mk(gun, 2 + i, { hrtf: true, ref: 4, rolloff: 0.55, send: 0.4, air: 60, occ: 0.6 }); this.hits.push(em); } this.rail = mk(gun, 6, { ref: 2.5, rolloff: 1, send: 0.12, air: 40, occ: 0.8 }); this.k.rail = new Knob(gun.parameters.get('rail')!, 0.1, 0.01);
    this.k.wind = new Knob(wind.gain, 0.1, 1e-3); this.k.choir = new Knob(choir.gain, 0.4, 1e-3);

    const knob = (n: AudioWorkletNode, name: string, tau: number, eps: number, key = name) => { this.k[key] = new Knob(n.parameters.get(name)!, tau, eps); };
    knob(mower, 'rpm', 0.03, 2); knob(mower, 'throttle', 0.03, 0.004); knob(mower, 'load', 0.05, 0.004); knob(mower, 'blade', 0.03, 0.002); knob(mower, 'cut', 0.05, 0.004);
    knob(mower, 'speed', 0.04, 0.008); knob(mower, 'gravel', 0.05, 0.01); knob(mower, 'soil', 0.05, 0.01); knob(mower, 'ride', 0.012, 2e-4);
    knob(air, 'gust', 0.2, 0.004); knob(air, 'ear', 0.15, 0.03); knob(air, 'night', 0.5, 0.01, 'dark'); for (let i = 0; i < 5; i++) knob(air, `on${i}`, 0.001, 0.5); for (let i = 0; i < 3; i++) knob(air, `type${i}`, 0.0001, 0.5);
    knob(fauna, 'day', 0.5, 0.005); knob(fauna, 'night', 0.5, 0.005, 'crickets'); knob(fauna, 'bee', 0.06, 0.004); knob(fauna, 'beeF', 0.05, 0.5); for (const n of this.nearKeys) knob(fauna, n, 0.25, 0.01);
    for (const n of ['rain', 'puddle', 'leaf', 'drip', 'gust', 'spray', 'exert']) knob(wetn, n, 0.25, 0.003, `w_${n}`); knob(wetn, 'flow', 0.06, 0.02, 'w_flow'); for (const n of ['onM', 'onH', 'onT']) knob(wetn, n, 0.001, 0.5, `w_${n}`);
    for (let i = 0; i < 3; i++) { this.k[`type${i}`]!.set(0, 0); this.k[`on${i}`]!.set(0, 0); }
  }

  update(f: AudioFrame): void {
    if (this.status !== 'running') return;
    const ctx = this.context!, now = ctx.currentTime, s = f.state, k = this.k, S = this.solos, e = this.ear, dt = Math.min(0.1, f.dt), r = this.rng;
    if (this.ignitionOn === null && s.rpm > 700) { this.ignitionOn = true; this.mower.port.postMessage({ t: 'ign', on: true, instant: true }); } // running before anyone touched the key
    e.set(f.listenerPos, f.listenerForward, f.listenerUp);
    this.fp += ((f.firstPerson ? 1 : 0) - this.fp) * Math.min(1, dt * 6); const fp = this.fp;
    const engineOn = this.ignitionOn === true, spd = Math.abs(s.speed);
    this.lift += ((engineOn ? 1 : 0) - this.lift) * Math.min(1, dt * 0.7); const lift = 1 + 0.45 * this.lift; // ears lean into the world once the motor masks it

    // ---- machine -------------------------------------------------------------------------
    k.rpm!.set(s.rpm, now); k.throttle!.set(Math.abs(s.throttle), now); k.load!.set(s.load, now); k.blade!.set(s.bladeSpeed, now); k.cut!.set(f.cutting * smooth(0.05, 0.5, spd), now); // blades only find new grass while rolling
    k.speed!.set(spd, now); k.gravel!.set(Math.max(f.surface.gravel, s.onGravel), now); k.soil!.set(f.surface.soil, now); k.ride!.set(s.heave + (s.susp[2] + s.susp[3]) * 0.5, now);
    this.lastBump += dt; let jolt = 0; for (let i = 0; i < 4; i++) { const v = s.susp[i]!; jolt = Math.max(jolt, Math.abs(v - this.susp[i]!) / Math.max(dt, 0.004)); this.susp[i] = v; }
    if (jolt > 0.4 && this.lastBump > 0.22) this.bump(Math.min(0.5, 0.35 * (jolt - 0.25)));
    const X = MOWER.exhaustTip, C = MOWER.deck.chute, H = MOWER.hood;
    this.part(f, now, this.exhaust, X[0], X[1], X[2], MIX.exhaust * S.exhaust! * (1.12 - 0.17 * fp)); // from the seat the hood shields the muffler and the iron is closer
    this.part(f, now, this.body, -0.06, H.topY * 0.75, (H.frontZ + H.rearZ) / 2, MIX.engine * S.engine! * (0.75 + 0.35 * fp));
    this.part(f, now, this.deck, C[0] * 0.6, C[1], C[2], MIX.deck * S.deck!); this.part(f, now, this.gear, 0, 0.3, 0.1, MIX.gear * S.gear! * (0.8 + 0.3 * fp));

    // ---- air -----------------------------------------------------------------------------
    const eff = effectiveSunElevation(f.sunElevation / DEG) * DEG, night = 1 - smooth(-9, 6, eff);
    k.gust!.set(f.gust, now); k.ear!.set(fp * spd, now); k.dark!.set(night, now); k.wind!.set(MIX.wind * S.wind!, now);
    this.placeCrowns(now, dt, S.leaves! * MIX.leaves * lift);
    const hd = this.houseDir, ld = this.lineDir, R = PLANET_RADIUS;
    this.cloth.at(ld[0] * (R + 1.5), ld[1] * (R + 1.5), ld[2] * (R + 1.5)); this.cloth.mix = MIX.cloth * S.cloth! * lift; this.cloth.place(e, now); k.on3!.set(this.cloth.gain > 0.005 ? 1 : 0, now);
    this.house.at(hd[0] * (R + 2.2), hd[1] * (R + 2.2), hd[2] * (R + 2.2)); this.house.mix = MIX.house * S.house! * lift; this.house.place(e, now); k.on4!.set(this.house.gain > 0.005 ? 1 : 0, now);

    // ---- weather and the man himself ------------------------------------------------------
    const W = f.sky; this.rainNow = W.rain; this.fright = Math.max(0, this.fright - dt / 22); this.calm = W.calm * (1 - smooth(0.25, 0.9, this.fright)); const fpk = 0.35 + 0.65 * fp; k.gHand!.set(MIX.rifle * S.rifle! * fpk, now); k.gShot!.set(MIX.rifle * S.rifle! * (0.7 + 0.3 * fp), now); for (let i = 0; i < 4; i++) { const em = this.hits[i]!; if (this.hitUntil[i]! < now) em.mix = 0; em.place(e, now); } k.gRain!.set(MIX.rain * S.rain!, now); k.gThunder!.set(MIX.thunder * S.thunder!, now); k.gSelf!.set(MIX.self * S.self! * (0.45 + 0.55 * fp), now);
    k.w_rain!.set(W.rain, now); k.w_puddle!.set(W.puddle, now); k.w_leaf!.set(1, now); k.w_drip!.set(W.drip, now); k.w_gust!.set(f.gust, now); k.w_spray!.set(W.spray, now); k.w_exert!.set(f.self.exertion, now); k.w_flow!.set(f.self.flow, now);
    this.part(f, now, this.hoodRain, 0, H.topY, H.frontZ * 0.5 + H.rearZ * 0.5, MIX.metal * S.metal!); k.w_onM!.set(this.hoodRain.gain > 0.004 && (W.rain > 0.004 || W.spray > 0.004) ? 1 : 0, now);
    const hh = PLANET_RADIUS + 3.1; this.roofRain.at(hd[0] * hh, hd[1] * hh, hd[2] * hh); this.roofRain.mix = MIX.roof * S.roof!; this.roofRain.place(e, now); k.w_onH!.set(this.roofRain.gain > 0.005 && W.rain > 0.004 ? 1 : 0, now);
    let bt = 0, bd = -2; for (let i = 0; i < this.trees.length; i++) { const d = this.trees[i]!.dir, c = d[0] * e.ux + d[1] * e.uy + d[2] * e.uz; if (c > bd && this.trees[i]!.type !== 3) { bd = c; bt = i; } }
    const tr = this.trees[bt]!, th = PLANET_RADIUS + tr.h * 0.8; this.crownRain.at(tr.dir[0] * th, tr.dir[1] * th, tr.dir[2] * th); this.crownRain.mix = MIX.drops * S.drops!; this.crownRain.place(e, now); k.w_onT!.set(this.crownRain.gain > 0.005 && (W.rain > 0.004 || W.drip > 0.01) ? 1 : 0, now);

    // ---- animals -------------------------------------------------------------------------
    this.day = smooth(6, 26, eff); const crickets = 1 - smooth(-7, 9, eff);
    k.day!.set(this.day * this.calm, now); k.crickets!.set(crickets * this.calm, now); k.choir!.set(MIX.choir * S.choir! * lift, now);
    this.sing(f, eff, now, dt, r, S.birds! * MIX.birds * lift, engineOn);
    this.groundInsects(f, now, dt, r, S.insects! * MIX.insects * lift, engineOn);
    this.flyBy(f, now, dt, r, S.bee! * MIX.bee * lift, spd);
  }

  /** Mower-local anchor (metres, -Z forward) to world. */
  private part(f: AudioFrame, now: number, em: Emitter, x: number, y: number, z: number, mix: number) {
    const P = f.mowerPos, F = f.mowerFwd, U = f.mowerUp, rx = F.y * U.z - F.z * U.y, ry = F.z * U.x - F.x * U.z, rz = F.x * U.y - F.y * U.x;
    em.at(P.x + rx * x + U.x * y - F.x * z, P.y + ry * x + U.y * y - F.y * z, P.z + rz * x + U.z * y - F.z * z); em.mix = mix; em.place(this.ear, now);
  }

  /** The oak always has its own voice; two more crowns follow the listener to the nearest trees. */
  private placeCrowns(now: number, dt: number, mix: number) {
    const e = this.ear, T = this.trees; let a = -1, b = -1, da = -2, db = -2;
    for (let i = 1; i < T.length; i++) { const d = T[i]!.dir, c = d[0] * e.ux + d[1] * e.uy + d[2] * e.uz; if (c > da) { b = a; db = da; a = i; da = c; } else if (c > db) { b = i; db = c; } }
    for (let i = 0; i < 3; i++) {
      const cur = this.crownTree[i]!; let want = i === 0 ? 0 : cur;
      if (i > 0 && cur !== a && cur !== b) want = this.crownTree[3 - i] === a ? b : a;
      if (want < 0) { if (cur < 0) continue; want = cur; }
      const em = this.crowns[i]!;
      if (want !== cur) { this.crownFade[i]! -= dt * 1.6; if (this.crownFade[i]! <= 0 || cur < 0) { this.crownFade[i] = 0; this.crownTree[i] = want; } } else this.crownFade[i] = Math.min(1, this.crownFade[i]! + dt * 1.2);
      const t = T[this.crownTree[i]!]!, h = PLANET_RADIUS + t.h; em.at(t.dir[0] * h, t.dir[1] * h, t.dir[2] * h); em.level = i === 0 ? 1.25 : 0.85; em.mix = mix * this.crownFade[i]!; em.place(e, now);
      this.k[this.typeKeys[i]!]!.set(t.type, now); this.k[this.onKeys[i]!]!.set(em.gain > 0.005 ? 1 : 0, now);
    }
  }

  /** Moves (x,y,z) to a point `arc` metres along the ground from the listener in direction `az`, `h` above the ground. */
  private around(o: { x: number; y: number; z: number }, arc: number, az: number, h: number) {
    const e = this.ear, a = arc / PLANET_RADIUS, s = Math.sin(a), c = Math.cos(a), R = PLANET_RADIUS + h;
    // any tangent pair works: azimuth is random
    let tx = e.uy * 0.31 - e.uz * 0.95, ty = e.uz * 0.05 - e.ux * 0.31, tz = e.ux * 0.95 - e.uy * 0.05; const l = 1 / (Math.hypot(tx, ty, tz) || 1); tx *= l; ty *= l; tz *= l;
    const bx = e.uy * tz - e.uz * ty, by = e.uz * tx - e.ux * tz, bz = e.ux * ty - e.uy * tx, ca = Math.cos(az), sa = Math.sin(az);
    o.x = (e.ux * c + (tx * ca + bx * sa) * s) * R; o.y = (e.uy * c + (ty * ca + by * sa) * s) * R; o.z = (e.uz * c + (tz * ca + bz * sa) * s) * R;
  }
  private perch(b: Singer, f: AudioFrame, r: Rng) {
    const d = SPECIES[b.sp], kind = d.perch, P = f.mowerPos;
    for (let tries = 0; tries < 8; tries++) {
      if (kind === 'house') { const h = this.houseDir, R = PLANET_RADIUS + r.range(3.2, 5.2); b.x = h[0] * R + r.range(-2, 2); b.y = h[1] * R + r.range(-2, 2); b.z = h[2] * R + r.range(-2, 2); }
      else if (kind === 'canopy' && r.next() < 0.75) { const t = r.pick(this.trees), R = PLANET_RADIUS + t.h * r.range(0.7, 1.25); b.x = t.dir[0] * R + r.range(-1, 1); b.y = t.dir[1] * R + r.range(-1, 1); b.z = t.dir[2] * R + r.range(-1, 1); }
      else if (kind === 'far') this.around(b, r.range(18, 30), r.range(0, 6.283), r.range(9, 16));
      else this.around(b, r.range(7, 19), r.range(0, 6.283), kind === 'canopy' ? r.range(3, 5) : r.range(0.6, 1.8));
      const l = Math.hypot(b.x, b.y, b.z), c = (b.x * this.ear.ux + b.y * this.ear.uy + b.z * this.ear.uz) / l, sun = Math.asin((b.x * sunNow.dir[0] + b.y * sunNow.dir[1] + b.z * sunNow.dir[2]) / l) * DEG;
      const near = Math.hypot(b.x - P.x, b.y - P.y, b.z - P.z) < 4; // nobody sings right next to a running mower
      if (!near && c > -0.1 && (d.night ? sun < 2 : sun > -24)) return true;
    }
    return false;
  }
  private sing(f: AudioFrame, eff: number, now: number, dt: number, r: Rng, mix: number, engineOn: boolean) {
    // the chorus peaks while the sun sits on the horizon and settles through the day
    const dawn = Math.exp(-Math.pow((eff - 6) / (eff > 6 ? 16 : 8), 2)), daylight = smooth(-7, 3, eff), dark = 1 - smooth(-14, -3, eff);
    for (let i = 0; i < this.singers.length; i++) {
      const b = this.singers[i]!, d = SPECIES[b.sp], active = (d.night ? dark : daylight * (0.55 + 0.9 * d.dawn * dawn)) * this.calm;
      b.next -= dt * (b.left > 0 ? 1 : active); if (b.next > 0) continue;
      if (active < 0.08) { b.next = 2 + r.next() * 4; b.left = 0; continue; }
      if (b.left <= 0) { // new bout: new perch, slightly different individual
        if (!this.perch(b, f, r)) { b.next = 3 + r.next() * 8; continue; }
        b.left = b.reply > 0 ? b.reply : r.int(d.bout[0], d.bout[1]); b.pitch = 1 + r.gauss() * 0.035; b.mood = r.next(); b.reply = 0;
      }
      let slot = -1; for (let v = 0; v < VOICES; v++) if (this.voiceFree[v]! < now) { slot = v; break; }
      if (slot < 0) { b.next = 0.6 + r.next(); continue; }
      const p = this.phrase.reset(); d.sing(p, r, b.pitch * (1 + r.gauss() * 0.006), b.mood); const len = p.t;
      const em = this.voices[slot]!; em.at(b.x, b.y, b.z); this.voiceLevel[slot] = d.level * r.range(0.75, 1.1); em.level = this.voiceLevel[slot]!; em.mix = mix;
      this.voiceFree[slot] = now + len + 0.7; em.place(this.ear, now);
      const data = p.data(); this.fauna.port.postMessage({ slot, data }, [data.buffer]);
      b.left--; const pace = 1 + 0.5 * (1 - dawn);
      b.next = b.left > 0 ? len + r.range(d.gap[0], d.gap[1]) * pace : len + d.rest * (0.35 - Math.log(1 - r.next() * 0.98) * 0.65);
      if (r.next() < d.answer) { const rival = i % 2 === 0 || b.sp === 'dove' || b.sp === 'crow' ? i + 1 : i - 1, q = this.singers[rival]; if (q && q.sp === b.sp && q.left <= 0) { q.next = len + r.range(0.3, 2.2); q.reply = r.int(1, 2); } }
    }
    for (let v = 0; v < VOICES; v++) { const em = this.voices[v]!; em.mix = this.voiceFree[v]! > now ? mix * (engineOn ? 1.1 : 1) : 0; if (em.mix > 0 || em.gain > 0 || this.voiceFree[v]! > now - 2) em.place(this.ear, now); }
  }
  private groundInsects(f: AudioFrame, now: number, dt: number, r: Rng, mix: number, engineOn: boolean) {
    const P = f.mowerPos;
    for (let i = 0; i < BUGS; i++) {
      const em = this.bugs[i]!, dm = Math.hypot(em.x - P.x, em.y - P.y, em.z - P.z), scared = engineOn && Math.abs(f.state.speed) > 0.3 && dm < 3.2;
      const lost = em.dist > 11 || em.gain === 0 && em.x === 0;
      if (lost && this.bugHush[i]! < 0.05) { this.around(em, r.range(3.2, 8), r.range(0, 6.283), 0.12); this.bugMove[i] = r.range(1, 4); } // someone else starts up nearer by
      this.bugMove[i] = scared ? r.range(4, 9) : Math.max(0, this.bugMove[i]! - dt);
      const want = this.calm < 0.5 || lost || this.bugMove[i]! > 0 ? 0 : 1; this.bugHush[i]! += (want - this.bugHush[i]!) * Math.min(1, dt * (want ? 0.6 : 7));
      em.mix = mix; em.place(this.ear, now); this.k[this.nearKeys[i]!]!.set(this.bugHush[i]! < 0.02 ? 0 : this.bugHush[i]!, now);
    }
  }
  /** Now and then a bee or fly comes past the driver's head. */
  private flyBy(f: AudioFrame, now: number, dt: number, r: Rng, mix: number, spd: number) {
    const e = this.ear, em = this.bee, A = this.beeA, B = this.beeB;
    if (this.beeDur <= 0) {
      this.k.bee!.set(0, now); em.mix = 0; em.place(e, now); this.beeWait -= dt * this.day * this.calm * (spd > 1.2 ? 0.35 : 1); if (this.beeWait > 0) return;
      this.beeWait = 6 + 22 * -Math.log(1 - r.next() * 0.98); this.beeDur = r.range(2.2, 6); this.beeT = 0; this.beeHz = r.next() < 0.6 ? r.range(195, 245) : r.range(125, 160);
      const az = r.range(0, 6.283), c = Math.cos(az), s = Math.sin(az), miss = r.range(0.35, 1.3) * r.sign(), len = r.range(3, 5);
      for (let k = 0; k < 3; k++) { // straight chord that misses the head by `miss` metres
        const X = k === 0 ? e.rx : k === 1 ? e.ry : e.rz, Z = k === 0 ? e.fx : k === 1 ? e.fy : e.fz, U = k === 0 ? e.ux : k === 1 ? e.uy : e.uz, O = k === 0 ? e.x : k === 1 ? e.y : e.z;
        A[k] = O + (X * c + Z * s) * len + (-X * s + Z * c) * miss + U * r.range(-0.7, 0.1); B[k] = O - (X * c + Z * s) * len + (-X * s + Z * c) * miss + U * r.range(-0.6, 0.5);
      }
    }
    this.beeT += dt; const u = this.beeT / this.beeDur; if (u >= 1) { this.beeDur = 0; return; }
    // hesitates near the head, wobbling, then leaves
    const w = u + 0.10 * Math.sin(u * 6.283 * 1.0), q = 0.12 * Math.sin(f.time * 5.1) + 0.08 * Math.sin(f.time * 8.7 + 1);
    const ox = em.dist; em.at(A[0]! + (B[0]! - A[0]!) * w + e.ux * q, A[1]! + (B[1]! - A[1]!) * w + e.uy * q, A[2]! + (B[2]! - A[2]!) * w + e.uz * q);
    em.mix = mix; em.place(e, now); const v = Math.max(-6, Math.min(6, (em.dist - ox) / Math.max(dt, 0.004)));
    this.k.beeF!.set(this.beeHz * (1 - v / 343 * 1.6) * (1 + 0.02 * Math.sin(f.time * 3.3)), now); this.k.bee!.set(Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 0.5, now);
  }
}

/** The leaves of a pine sigh, birches patter: identify the crown by the layout site it stands on. */
function treeType(dir: V3): number {
  let best = 0.999, type = 0;
  for (const [name, s] of Object.entries(SITES)) { const c = dot(dir, s.dir); if (c > best) { best = c; type = name.startsWith('pine') ? 2 : name.startsWith('birch') ? 1 : name === 'deadTree' ? 3 : 0; } }
  return type;
}
