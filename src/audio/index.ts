/**
 * The soundscape: weapon, hands, feet, machine, weather, animals. Every sound is a recording made offline with ElevenLabs Sound Effects
 * (tools/audio, public/audio); Web Audio only plays, places, filters and mixes them.
 */
import type * as THREE from 'three/webgpu';
import { MOWER, type MowerState } from '../vehicle/spec.ts';
import { SITES } from '../world/layout.ts';
import { effectiveSunElevation, dot, norm, type V3 } from '../core/sphere.ts';
import { sun as sunNow } from '../sky/sun.ts';
import { PLANET_RADIUS } from '../core/constants.ts';
import { Rng } from '../core/rng.ts';
import { Ear, Emitter, Knob, loadWorklets, type EmitterOpts } from './graph.ts';
import { SPECIES, type Species } from './birds.ts';
import { Bank } from './bank.ts';
import { Loop, Mixer, type Bus } from './mixer.ts';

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

/** Layer levels, on top of the bus faders in mixer.ts. The recordings are levelled alike, so these are true relations. */
const MIX: Record<Layer, number> = { exhaust: 1.0, engine: 0.55, deck: 0.42, gear: 0.6, wind: 0.42, leaves: 0.9, cloth: 0.5, house: 0.3, birds: 0.32, bee: 0.12, insects: 0.16, choir: 0.09, rain: 0.36, metal: 0.4, roof: 0.45, drops: 0.42, thunder: 1.9, self: 0.5, rifle: 1, range: 1.5 };
const VOICES = 5, BUGS = 3, HITS = 6, DEG = 180 / Math.PI, IDLE = 1200, WORK = 3100;
/** What a hand on the rifle sounds like: [recording, level, pitch, delay]. Several layers make one gesture. */
const CUES: Record<string, [string, number, number?, number?][]> = {
  cloth: [['cloth', 0.34]], slide: [['skin', 0.3, 0.92], ['cloth', 0.12, 0.9, 0.05]], grip: [['wood', 0.2, 0.9], ['skin', 0.2, 1, 0.02], ['cloth', 0.1, 1, 0.05]], thumb: [['skin', 0.24, 1.15], ['inspect', 0.2]], tap: [['wood', 0.32, 1.15]], trace: [['inspect', 0.3, 1.05]],
  wipe: [['cloth', 0.36, 1.2], ['skin', 0.14, 1.3, 0.06]], shake: [['cloth', 0.36], ['click', 0.07, 1.1, 0.07], ['click', 0.05, 1.2, 0.16]], draw: [['draw', 0.75]], stow: [['holster', 0.7]], catch: [['wood', 0.5, 0.84], ['click', 0.1, 0.9, 0.012], ['skin', 0.2, 1, 0.03]],
  dry: [['dry', 0.42]], boltUp: [['click', 0.42, 0.86], ['skin', 0.12]], boltBack: [['bolt', 0.6, 0.97]], boltFwd: [['bolt', 0.52, 1.05]], boltDown: [['bolt', 0.42, 0.88], ['wood', 0.24, 0.8, 0.004]],
  magClick: [['click', 0.42, 1.1]], magOut: [['inspect', 0.4, 0.95], ['cloth', 0.14, 1, 0.08]], magIn: [['bolt', 0.24, 1.12], ['skin', 0.16]], magSet: [['bolt', 0.5, 0.94], ['wood', 0.34, 0.86, 0.003]], case: [['casing', 0.3]],
};
/** What the range answers with. */
const HITS_BY: Record<string, [string, number, number?, number?][]> = {
  ring: [['steel', 0.95]], thud: [['plank', 0.62, 0.86], ['turf', 0.3]], splinter: [['plank', 0.8]], paper: [['paper', 0.62]], glass: [['glass', 0.85]], clay: [['ceramic', 0.85]], bitsGlass: [['shards', 0.36]], bitsClay: [['sherds', 0.36]], bitsWood: [['tick', 0.22, 0.8]],
  rise: [['servo', 0.5, 1.03]], fall: [['servo', 0.42, 0.88], ['turf', 0.22, 1.1, 0.12]], count: [['tick', 0.6]], go: [['bell', 0.5]], end: [['bell', 0.5], ['bell', 0.45, 1, 0.24]], soil: [['dirt', 0.8]], stone: [['stone', 0.7]], hay: [['turf', 0.75, 1.06]], water: [['splash', 0.7]],
};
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
  private readonly ear = new Ear(); private readonly bank: Bank; private mix!: Mixer; private readonly loops: Record<string, Loop> = {}; private calm = 1;
  private exhaust!: Emitter; private body!: Emitter; private deck!: Emitter; private gear!: Emitter; private cloth!: Emitter; private house!: Emitter; private bee!: Emitter; private hoodRain!: Emitter; private roofRain!: Emitter; private crownRain!: Emitter; private rail!: Emitter;
  private readonly port = new Map<Emitter, GainNode>(); private smoke!: Knob; private earWind!: Knob; private far!: GainNode;
  private readonly crowns: Emitter[] = []; private readonly crownTree = [-1, -1, -1]; private readonly crownFade = [0, 0, 0];
  private readonly voices: Emitter[] = []; private readonly voiceFree = new Float64Array(VOICES); private readonly voiceLevel = new Float64Array(VOICES);
  private readonly bugs: Emitter[] = []; private readonly bugHush = new Float64Array(BUGS); private readonly bugMove = new Float64Array(BUGS);
  private readonly singers: Singer[] = [];
  private readonly hits: Emitter[] = []; private readonly hitUntil = new Float64Array(HITS); private hitAt = 0; private fright = 0; private rainNow = 0; private wetNow = 0;
  private master!: GainNode; private readonly solos: Record<string, number> = {};
  private muted = false; private ignitionOn: boolean | null = null; private turn = 0; private turnAt = -9; private fp = 1; private day = 1; private lift = 0; private lastBump = 1; private lastHit = 0; private readonly susp = [0, 0, 0, 0]; private jitter = 0;
  private beeT = 0; private beeDur = 0; private beeWait = 9; private readonly beeA = new Float64Array(3); private readonly beeB = new Float64Array(3); private breathT = 0; private flow = 0;

  constructor(sites: SoundSites, opts: SoundOptions = {}) {
    this.opts = opts; this.seed = opts.seed ?? (Date.now() & 0xffffff); this.rng = new Rng(this.seed); this.bank = new Bank(new Rng(this.seed ^ 0x5bd1)); if (!opts.context) void this.bank.prefetch().catch(() => {}); // start() reports it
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
      await Promise.all([loadWorklets(ctx), this.bank.open(ctx, !!this.opts.context)]); this.build(ctx); await resumed; this.status = 'running';
      if (this.ignitionOn) this.key(true, false);
      if (!this.opts.context) document.addEventListener('visibilitychange', this.onVisibility);
    } catch (e) { this.status = 'failed'; console.warn('Soundscape disabled:', e); }
  }
  private async resume() { const c = this.context; if (c instanceof AudioContext && c.state !== 'running') await c.resume(); }
  private readonly onVisibility = () => { const c = this.context; if (c instanceof AudioContext) void (document.hidden ? c.suspend() : c.resume()); };

  setMuted(b: boolean): void { this.muted = b; if (this.status === 'running') this.master.gain.setTargetAtTime(b ? 0 : 1, this.context!.currentTime, 0.06); }
  ignition(on: boolean): void { if (this.ignitionOn === on) return; this.ignitionOn = on; if (this.status === 'running') this.key(on, false); }
  /** The starter turns for a second and a half before the running engine takes over; switched off, it shudders to a stop. */
  private key(on: boolean, instant: boolean) {
    const now = this.context!.currentTime; this.turnAt = instant ? now - 9 : now; if (instant) { this.turn = 1; return; }
    const to = this.port.get(this.exhaust)!; if (on) this.mix.play('engineStart', to, { gain: 1.15, hold: 3.1 }); else if (this.turn > 0.3) this.mix.play('engineStop', to, { gain: 1.0 });
  }
  /** strength about 0.2 (tussock) .. 1 (hard landing) */
  bump(strength: number): void { if (this.status !== 'running' || strength < 0.03 || (this.lastBump < 0.12 && strength < this.lastHit * 1.4)) return; // one jolt often reports for several physics steps
    this.lastBump = 0; this.lastHit = strength; this.mix.play('rattle', this.port.get(this.gear)!, { gain: Math.min(1.3, 0.25 + strength * 1.1), rate: 1.12 - 0.2 * Math.min(1, strength), lowpass: 2600 + 9000 * strength }); }
  /** One boot on whatever lies under it: the two strongest surfaces are layered. */
  footstep(s: Footfall): void {
    if (this.status !== 'running') return; const to = this.self, pan = s.side ? 0.13 : -0.13, g = (0.3 + 0.55 * s.strength) * (s.run ? 1.25 : 1), rate = s.run ? 1.05 : 0.98, mud = s.soil * smooth(0.25, 0.8, s.wet);
    const water = smooth(0.004, 0.03, s.water), rest = (1 - water) * (1 - 0.85 * s.gravel), grass = rest * (1 - 0.8 * mud), w: [string, number][] = [['stepWater', water], ['stepGravel', (1 - water) * s.gravel], ['stepMud', rest * mud], ['stepWet', grass * s.wet], ['stepDry', grass * (1 - s.wet)]];
    w.sort((a, b) => b[1] - a[1]); for (let i = 0; i < 2; i++) if (w[i]![1] > 0.08) this.mix.play(w[i]![0], to, { gain: g * Math.sqrt(w[i]![1]), rate: rate * (s.soil > 0.5 && w[i]![0] === 'stepDry' ? 0.93 : 1), pan, send: 0.05 });
    if (s.hard > 0.25) this.mix.play('land', to, { gain: 0.35 + 0.7 * s.hard, send: 0.08 }); if (s.run || s.hard > 0.25) this.mix.play('cloth', this.own, { gain: 0.1 + 0.08 * s.strength, delay: 0.05 });
  }
  /** Climbing on and off: boot on the step plate, seat springs, hands, cloth. */
  mount(what: string): void {
    if (this.status !== 'running') return; const p = (id: string, gain: number, rate = 1, delay = 0) => this.mix.play(id, this.own, { gain, rate, delay, send: 0.04 });
    if (what === 'release' || what === 'grab') { p('skin', 0.5); p('wood', 0.22, 0.9); p('cloth', 0.35, 1, 0.05); } else if (what === 'push') { p('seat', 0.6, 1.06); p('cloth', 0.5, 1, 0.05); } else if (what === 'plate') p('plate', 0.6); else if (what === 'sit') { p('seat', 0.95, 0.96); p('cloth', 0.55, 0.95, 0.04); } else if (what === 'jump') p('cloth', 0.5, 1.05);
  }
  /** Hands, cloth and steel of the rifle. */
  cue(name: string, strength = 1): void {
    if (this.status !== 'running') return; const side = name === 'case' ? 0.35 : name.startsWith('bolt') ? 0.12 : 0;
    for (const [id, gain, rate, delay] of CUES[name] ?? []) this.mix.play(id, id === 'cloth' || id === 'draw' || id === 'holster' ? this.ownRifle : this.hands, { gain: gain * (0.35 + 0.65 * strength), rate, delay, pan: side, send: 0.045 });
  }
  /**
   * A shot by the listener: the rifle itself, a trace of its action, the first reflections from the house and the nearest trees at their true
   * distance and direction, and the echo of the open country. Rain swallows some of it; everything that sings falls silent for a while.
   */
  shot(): void {
    if (this.status !== 'running') return; const e = this.ear, now = this.context!.currentTime, r = this.rng, damp = 1 - 0.45 * this.rainNow, S = MIX.rifle * this.solos.rifle!;
    this.mix.play('shot', this.gun, { gain: 1.4 * S, rate: 1 + r.gauss() * 0.012, send: 0.3 * damp }); this.mix.play('click', this.hands, { gain: 0.13, rate: 0.8, delay: 0.014 });
    this.mix.play('tail', this.gun, { gain: 0.6 * S * damp, rate: r.range(0.93, 1.04), delay: r.range(0.09, 0.17), lowpass: 9000 - 5500 * this.rainNow, send: 0.12 });
    const wall = (d: V3, k: number) => { const c = Math.min(1, d[0] * e.ux + d[1] * e.uy + d[2] * e.uz), m = Math.acos(c) * PLANET_RADIUS, g = k * Math.exp(-m / 9) * damp; if (g < 0.02 || m < 1.2) return; const x = (d[0] * e.rx + d[1] * e.ry + d[2] * e.rz) / Math.max(0.03, Math.sqrt(1 - c * c)); this.mix.play('shot', this.gun, { gain: g * S, rate: 0.97, delay: 2 * m / 343 + 0.006, pan: Math.max(-0.85, Math.min(0.85, x)), lowpass: 700 + 2600 * Math.exp(-m / 12), highpass: 140, hold: 0.7, send: 0.35 }); };
    wall(this.houseDir, 0.55); let n = 0; for (const t of [...this.trees].sort((a, b) => dot(b.dir, [e.ux, e.uy, e.uz]) - dot(a.dir, [e.ux, e.uy, e.uz]))) if (n++ < 2) wall(t.dir, t.type === 3 ? 0.1 : 0.2);
    this.mix.duck(now, 0.62, 0.7); this.fright = 1; for (const b of this.singers) { b.left = 0; b.next = Math.max(b.next, 9 + r.next() * 26); } for (let v = 0; v < VOICES; v++) this.voiceFree[v] = Math.min(this.voiceFree[v]!, now + 0.12);
  }
  /** Something is struck, breaks, rises or falls at a place in the world. The sound takes its time to arrive. */
  hit(kind: string, at: { x: number; y: number; z: number }, strength = 1, size = 0.15): void {
    if (this.status !== 'running') return; const now = this.context!.currentTime, i = this.hitAt; this.hitAt = (i + 1) % HITS; const em = this.hits[i]!; em.at(at.x, at.y, at.z); em.mix = MIX.range * this.solos.range!; em.place(this.ear, now);
    const late = Math.min(0.4, em.dist / 343), big = kind === 'ring' ? Math.max(0.72, Math.min(1.5, (0.14 / Math.max(0.03, size)) ** 0.4)) : 1; let last = 0;
    for (const [id, gain, rate, delay] of HITS_BY[kind] ?? []) last = Math.max(last, late + (delay ?? 0) + this.mix.play(id, this.port.get(em)!, { gain: gain * (0.3 + 0.7 * Math.min(1.2, strength)), rate: (rate ?? 1) * big, delay: late + (delay ?? 0) })); this.hitUntil[i] = now + last + 0.3;
  }
  /** Trolleys on their rails: speed in m/s and where. */
  rails(v: number, at: { x: number; y: number; z: number }): void { if (this.status !== 'running') return; const now = this.context!.currentTime; this.rail.at(at.x, at.y, at.z); this.rail.mix = v > 0.02 ? 0.55 * this.solos.range! : 0; this.rail.place(this.ear, now); this.loops.rail!.set(this.rail.gain > 0.004 ? Math.min(1, 0.25 + v * 0.7) : 0, 0.75 + 0.3 * Math.min(1.6, v), now); }
  /** Light arrives at once, sound at 343 metres a second; distance takes the crack and leaves the roll. */
  thunder(s: { dir: THREE.Vector3; dist: number; power: number }): void {
    if (this.status !== 'running') return; const e = this.ear, near = Math.exp(-s.dist / 700), delay = s.dist / 343; this.sky.gain.value = MIX.thunder * this.solos.thunder!;
    this.mix.play('thunder', this.sky, { delay, gain: (0.45 + 0.65 * s.power) * (0.4 + 0.85 * near), rate: 0.86 + 0.18 * near, lowpass: 420 + 9000 * near * near, pan: 0.55 * (s.dir.x * e.rx + s.dir.y * e.ry + s.dir.z * e.rz), send: 0.25 });
  }
  private gun!: GainNode; private hands!: GainNode; private own!: GainNode; private ownRifle!: GainNode; private self!: GainNode; private sky!: GainNode;
  /** Test aid: hear only the given layers, or everything with null. */
  solo(layers: Layer[] | null): void { for (const l of LAYERS) this.solos[l] = !layers || layers.includes(l) ? 1 : 0; }

  private build(ctx: BaseAudioContext) {
    const limiter = new AudioWorkletNode(ctx, 'lp-master', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
    limiter.port.onmessage = () => console.warn('Soundscape: non-finite sample reached the master bus');
    const master = this.master = ctx.createGain(); master.gain.value = this.muted ? 0 : 1; limiter.connect(master); master.connect(ctx.destination);
    const m = this.mix = new Mixer(ctx, limiter, this.bank, new Rng(this.seed ^ 0x77), new Rng(77)), L = this.loops, lr = new Rng(this.seed ^ 0x3f1);
    const gain = (to: AudioNode, v = 1) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const mk = (bus: Bus, o: EmitterOpts) => { const g = ctx.createGain(), em = new Emitter(ctx, g, 0, m.bus[bus], m.reverb, o); this.port.set(em, g); return em; };
    const loop = (key: string, id: string, to: AudioNode, tau?: number) => { L[key] = new Loop(ctx, this.bank, lr, id, to, tau); };
    this.gun = gain(m.bus.weapon); this.hands = gain(m.bus.foley); this.own = gain(m.bus.character); this.ownRifle = gain(m.bus.character); this.self = gain(m.bus.footsteps); this.sky = gain(m.bus.weather);

    // the engine is one recording heard from two places: the muffler low and round, the iron block bright
    const at = { ref: 1.3, rolloff: 0.5, air: 34, occ: 0.75 }; this.exhaust = mk('machine', { ...at, send: 0.13 }); this.body = mk('machine', { ...at, rolloff: 0.7, send: 0.07 }); this.deck = mk('machine', { ...at, rolloff: 0.6, send: 0.08 }); this.gear = mk('machine', { ...at, rolloff: 0.9, send: 0.04 });
    const motor = ctx.createGain(), low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter(); low.type = 'lowpass'; high.type = 'highpass'; low.Q.value = high.Q.value = -3; low.frequency.value = 900; high.frequency.value = 650; motor.connect(low); motor.connect(high); low.connect(this.port.get(this.exhaust)!); high.connect(this.port.get(this.body)!); this.smoke = new Knob(low.frequency, 0.08, 10);
    loop('idle', 'engineIdle', motor, 0.06); loop('work', 'engineRun', motor, 0.06); loop('blades', 'deckWhirr', this.port.get(this.deck)!, 0.08); loop('cut', 'cutting', this.port.get(this.deck)!, 0.08); loop('rollGrass', 'rollGrass', this.port.get(this.gear)!, 0.08); loop('rollGravel', 'rollGravel', this.port.get(this.gear)!, 0.08);

    for (let i = 0; i < 3; i++) { const c = mk('environment', { ref: 3.6, rolloff: 1.3, send: 0.12, air: 38, occ: 0.95 }), to = this.port.get(c)!; this.crowns.push(c); loop(`leaves${i}`, 'leaves', to, 0.35); loop(`pines${i}`, 'pines', to, 0.35); }
    this.cloth = mk('environment', { ref: 2, rolloff: 1.2, send: 0.2, occ: 0.95 }); loop('laundry', 'laundry', this.port.get(this.cloth)!); this.house = mk('environment', { ref: 2.6, rolloff: 1.0, send: 0.3, occ: 0.95 }); loop('chimes', 'chimes', this.port.get(this.house)!, 0.6);
    const breeze = ctx.createBiquadFilter(); breeze.type = 'lowpass'; breeze.Q.value = -3; breeze.frequency.value = 2400; breeze.connect(m.bus.environment); this.earWind = new Knob(breeze.frequency, 0.2, 20); loop('wind', 'windSoft', breeze, 0.3); loop('gale', 'windTrees', m.bus.environment, 0.5);
    this.far = gain(m.bus.environment); loop('birds', 'birds', this.far, 1.2); loop('country', 'country', this.far, 1.2); loop('night', 'night', this.far, 1.2);

    for (let i = 0; i < VOICES; i++) this.voices.push(mk('environment', { hrtf: true, ref: 5, rolloff: 0.75, send: 0.42, air: 55, occ: 0.7 }));
    this.bee = mk('environment', { hrtf: true, ref: 0.45, rolloff: 1.0, send: 0.03 });
    for (let i = 0; i < BUGS; i++) { const b = mk('environment', { ref: 2.2, rolloff: 1.1, send: 0.15 }), to = this.port.get(b)!; this.bugs.push(b); loop(`bugDay${i}`, 'insects', to, 0.4); loop(`bugNight${i}`, 'night', to, 0.4); }

    loop('rain', 'rainGrass', m.bus.weather, 0.5); loop('pour', 'rainHeavy', m.bus.weather, 0.5); this.hoodRain = mk('weather', { ref: 1.4, rolloff: 0.9, send: 0.05, air: 34, occ: 0.85 }); this.roofRain = mk('weather', { ref: 3, rolloff: 1.1, send: 0.12, air: 40, occ: 0.95 }); this.crownRain = mk('weather', { ref: 3, rolloff: 1.3, send: 0.1, air: 40, occ: 0.95 });
    loop('hood', 'rainMetal', this.port.get(this.hoodRain)!); loop('roof', 'rainWood', this.port.get(this.roofRain)!); loop('drops', 'rainGrass', this.port.get(this.crownRain)!); loop('drips', 'drips', this.port.get(this.crownRain)!);
    for (let i = 0; i < HITS; i++) this.hits.push(mk('impact', { hrtf: true, ref: 4, rolloff: 0.55, send: 0.4, air: 60, occ: 0.6 })); this.rail = mk('impact', { ref: 2.5, rolloff: 1, send: 0.12, air: 40, occ: 0.8 }); loop('rail', 'rail', this.port.get(this.rail)!, 0.1);
  }

  update(f: AudioFrame): void {
    if (this.status !== 'running') return;
    const ctx = this.context!, now = ctx.currentTime, s = f.state, S = this.solos, L = this.loops, e = this.ear, dt = Math.min(0.1, f.dt), r = this.rng, W = f.sky;
    if (this.ignitionOn === null && s.rpm > 700) { this.ignitionOn = true; this.key(true, true); } // running before anyone touched the key
    e.set(f.listenerPos, f.listenerForward, f.listenerUp); this.rainNow = W.rain; this.wetNow += (Math.min(1, W.rain + 0.4 * W.leaf) - this.wetNow) * Math.min(1, dt); e.haze = this.wetNow; this.mix.air(this.wetNow, f.gust, now);
    this.fp += ((f.firstPerson ? 1 : 0) - this.fp) * Math.min(1, dt * 6); const fp = this.fp;
    const engineOn = this.ignitionOn === true, spd = Math.abs(s.speed), since = now - this.turnAt;
    this.lift += ((engineOn ? 1 : 0) - this.lift) * Math.min(1, dt * 0.7); const lift = 1 + 0.45 * this.lift; // ears lean into the world once the motor masks it

    // ---- machine -------------------------------------------------------------------------
    this.turn = engineOn ? Math.max(this.turn, smooth(1.5, 2.9, since)) : Math.max(0, this.turn - dt * 7); this.jitter += (r.gauss() * 0.012 - this.jitter) * Math.min(1, dt * 5);
    const rpm = Math.max(700, s.rpm) * (1 + this.jitter), up = smooth(1450, 2550, rpm), push = 0.72 + 0.2 * s.load + 0.18 * Math.abs(s.throttle);
    L.idle!.set(this.turn * Math.cos(up * Math.PI / 2) * push, Math.min(1.75, Math.max(0.65, rpm / IDLE)), now); L.work!.set(this.turn * Math.sin(up * Math.PI / 2) * push, Math.min(1.2, Math.max(0.5, rpm / WORK)), now); this.smoke.set(620 + 900 * Math.abs(s.throttle) + 700 * s.load, now);
    const b = s.bladeSpeed, cut = f.cutting * smooth(0.05, 0.5, spd); L.blades!.set(b > 0.02 ? 0.75 * b ** 1.4 : 0, 0.45 + 0.55 * b, now); L.cut!.set(cut * 1.15, 0.92 + 0.12 * Math.min(1, spd / 3), now); // blades only find new grass while rolling
    const grav = Math.max(f.surface.gravel, s.onGravel), roll = smooth(0.05, 2.6, spd); L.rollGrass!.set(roll * (1 - 0.8 * grav), 0.75 + 0.13 * spd, now); L.rollGravel!.set(roll * grav * 1.2, 0.7 + 0.14 * spd, now);
    this.lastBump += dt; let jolt = 0; for (let i = 0; i < 4; i++) { const v = s.susp[i]!; jolt = Math.max(jolt, Math.abs(v - this.susp[i]!) / Math.max(dt, 0.004)); this.susp[i] = v; }
    if (jolt > 0.4 && this.lastBump > 0.22) this.bump(Math.min(0.5, 0.35 * (jolt - 0.25)));
    const X = MOWER.exhaustTip, C = MOWER.deck.chute, H = MOWER.hood;
    this.part(f, now, this.exhaust, X[0], X[1], X[2], MIX.exhaust * S.exhaust! * (1.12 - 0.17 * fp)); // from the seat the hood shields the muffler and the iron is closer
    this.part(f, now, this.body, -0.06, H.topY * 0.75, (H.frontZ + H.rearZ) / 2, MIX.engine * S.engine! * (0.75 + 0.35 * fp));
    this.part(f, now, this.deck, C[0] * 0.6, C[1], C[2], MIX.deck * S.deck!); this.part(f, now, this.gear, 0, 0.3, 0.1, MIX.gear * S.gear! * (0.8 + 0.3 * fp));

    // ---- air -----------------------------------------------------------------------------
    const eff = effectiveSunElevation(f.sunElevation / DEG) * DEG, g = f.gust, rush = fp * Math.min(1, spd / 4.5);
    L.wind!.set(MIX.wind * S.wind! * (0.3 + 0.75 * g + 0.5 * rush), 0.94 + 0.1 * g, now); this.earWind.set(900 + 2600 * g + 1800 * rush, now); L.gale!.set(MIX.wind * S.wind! * 1.1 * smooth(0.45, 1.2, g) ** 1.3, 0.96 + 0.06 * g, now);
    this.placeCrowns(now, dt, S.leaves! * MIX.leaves * lift, g);
    const hd = this.houseDir, ld = this.lineDir, R = PLANET_RADIUS;
    this.cloth.at(ld[0] * (R + 1.5), ld[1] * (R + 1.5), ld[2] * (R + 1.5)); this.cloth.mix = MIX.cloth * S.cloth! * lift; this.cloth.place(e, now); L.laundry!.set(this.cloth.gain > 0.005 ? 0.15 + 0.95 * smooth(0.1, 1, g) : 0, 0.9 + 0.15 * g, now);
    this.house.at(hd[0] * (R + 2.2), hd[1] * (R + 2.2), hd[2] * (R + 2.2)); this.house.mix = MIX.house * S.house! * lift; this.house.place(e, now); L.chimes!.set(this.house.gain > 0.005 ? smooth(0.12, 0.85, g) : 0, 1, now);

    // ---- weather and the man himself ------------------------------------------------------
    this.fright = Math.max(0, this.fright - dt / 22); this.calm = W.calm * (1 - smooth(0.25, 0.9, this.fright)); const fpk = 0.35 + 0.65 * fp;
    this.hands.gain.value = this.ownRifle.gain.value = S.rifle! * fpk; this.self.gain.value = MIX.self * S.self! * (0.45 + 0.55 * fp); this.own.gain.value = S.self! * (0.45 + 0.55 * fp);
    for (let i = 0; i < HITS; i++) { const em = this.hits[i]!; if (this.hitUntil[i]! < now) em.mix = 0; em.place(e, now); }
    const pour = smooth(0.35, 0.95, W.rain); L.rain!.set(MIX.rain * S.rain! * Math.min(1, W.rain * 2.2) ** 0.8 * (1 - 0.35 * pour), 1, now); L.pour!.set(MIX.rain * S.rain! * (pour * 1.05 + 0.12 * W.puddle * smooth(0.02, 0.3, W.rain)), 1, now);
    this.part(f, now, this.hoodRain, 0, H.topY, H.frontZ * 0.5 + H.rearZ * 0.5, MIX.metal * S.metal!); L.hood!.set(this.hoodRain.gain > 0.004 ? Math.min(1.2, Math.sqrt(W.rain) + 0.5 * W.spray) : 0, 1, now);
    const hh = PLANET_RADIUS + 3.1; this.roofRain.at(hd[0] * hh, hd[1] * hh, hd[2] * hh); this.roofRain.mix = MIX.roof * S.roof!; this.roofRain.place(e, now); L.roof!.set(this.roofRain.gain > 0.005 ? Math.sqrt(W.rain) : 0, 1, now);
    let bt = 0, bd = -2; for (let i = 0; i < this.trees.length; i++) { const d = this.trees[i]!.dir, c = d[0] * e.ux + d[1] * e.uy + d[2] * e.uz; if (c > bd && this.trees[i]!.type !== 3) { bd = c; bt = i; } }
    const tr = this.trees[bt]!, th = PLANET_RADIUS + tr.h * 0.8; this.crownRain.at(tr.dir[0] * th, tr.dir[1] * th, tr.dir[2] * th); this.crownRain.mix = MIX.drops * S.drops!; this.crownRain.place(e, now); const by = this.crownRain.gain > 0.005 ? 1 : 0; L.drops!.set(by * Math.sqrt(W.rain) * 0.8, 1.06, now); L.drips!.set(by * W.drip * (1 - 0.5 * pour), 1, now);
    const fl = f.self.flow, ex = f.self.exertion; this.breathT -= dt; if (fl > 0 && this.flow <= 0 && ex > 0.22 && this.breathT <= 0) this.breathT = 0.55 * this.mix.play('breath', this.own, { gain: 0.1 + 0.3 * ex, rate: 0.95 + 0.28 * ex, hold: 1.5 }); this.flow = fl; // out of breath after running, silent at rest

    // ---- animals -------------------------------------------------------------------------
    this.day = smooth(6, 26, eff); const crickets = 1 - smooth(-7, 9, eff), ch = MIX.choir * S.choir! * lift;
    L.birds!.set(ch * smooth(-6, 8, eff) * this.calm, 1, now); L.country!.set(ch * 1.2 * smooth(-4, 14, eff) * (1 - 0.6 * W.rain), 1, now); L.night!.set(ch * 1.1 * crickets * this.calm, 1, now);
    this.sing(f, eff, now, dt, r, S.birds! * MIX.birds * lift, engineOn);
    this.groundInsects(f, now, dt, r, S.insects! * MIX.insects * lift, engineOn, crickets);
    this.flyBy(f, now, dt, r, S.bee! * MIX.bee * lift, spd);
  }

  /** Mower-local anchor (metres, -Z forward) to world. */
  private part(f: AudioFrame, now: number, em: Emitter, x: number, y: number, z: number, mix: number) {
    const P = f.mowerPos, F = f.mowerFwd, U = f.mowerUp, rx = F.y * U.z - F.z * U.y, ry = F.z * U.x - F.x * U.z, rz = F.x * U.y - F.y * U.x;
    em.at(P.x + rx * x + U.x * y - F.x * z, P.y + ry * x + U.y * y - F.y * z, P.z + rz * x + U.z * y - F.z * z); em.mix = mix; em.place(this.ear, now);
  }

  /** The oak always has its own voice; two more crowns follow the listener to the nearest trees. */
  private placeCrowns(now: number, dt: number, mix: number, gust: number) {
    const e = this.ear, T = this.trees; let a = -1, b = -1, da = -2, db = -2;
    for (let i = 1; i < T.length; i++) { const d = T[i]!.dir, c = d[0] * e.ux + d[1] * e.uy + d[2] * e.uz; if (c > da) { b = a; db = da; a = i; da = c; } else if (c > db) { b = i; db = c; } }
    for (let i = 0; i < 3; i++) {
      const cur = this.crownTree[i]!; let want = i === 0 ? 0 : cur;
      if (i > 0 && cur !== a && cur !== b) want = this.crownTree[3 - i] === a ? b : a;
      if (want < 0) { if (cur < 0) continue; want = cur; }
      const em = this.crowns[i]!;
      if (want !== cur) { this.crownFade[i]! -= dt * 1.6; if (this.crownFade[i]! <= 0 || cur < 0) { this.crownFade[i] = 0; this.crownTree[i] = want; } } else this.crownFade[i] = Math.min(1, this.crownFade[i]! + dt * 1.2);
      const t = T[this.crownTree[i]!]!, h = PLANET_RADIUS + t.h; em.at(t.dir[0] * h, t.dir[1] * h, t.dir[2] * h); em.level = i === 0 ? 1.25 : 0.85; em.mix = mix * this.crownFade[i]!; em.place(e, now);
      const on = em.gain > 0.005 ? 0.1 + 0.9 * smooth(0.05, 1.05, gust) ** 1.2 : 0, pine = t.type === 2; this.loops[`leaves${i}`]!.set(pine ? 0 : on * (t.type === 3 ? 0.15 : 1), (t.type === 1 ? 1.12 : 0.96) + 0.06 * gust, now); this.loops[`pines${i}`]!.set(pine ? on : 0, 0.95 + 0.1 * gust, now);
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
      const em = this.voices[slot]!, len = this.mix.play(d.clip, this.port.get(em)!, { rate: b.pitch }); if (!len) { b.next = 2 + r.next() * 3; continue; }
      em.at(b.x, b.y, b.z); this.voiceLevel[slot] = d.level * r.range(0.75, 1.1); em.level = this.voiceLevel[slot]!; em.mix = mix;
      this.voiceFree[slot] = now + len + 0.7; em.place(this.ear, now);
      b.left--; const pace = 1 + 0.5 * (1 - dawn);
      b.next = b.left > 0 ? len + r.range(d.gap[0], d.gap[1]) * pace : len + d.rest * (0.35 - Math.log(1 - r.next() * 0.98) * 0.65);
      if (r.next() < d.answer) { const rival = i % 2 === 0 || b.sp === 'dove' || b.sp === 'crow' ? i + 1 : i - 1, q = this.singers[rival]; if (q && q.sp === b.sp && q.left <= 0) { q.next = len + r.range(0.3, 2.2); q.reply = r.int(1, 2); } }
    }
    for (let v = 0; v < VOICES; v++) { const em = this.voices[v]!; em.mix = this.voiceFree[v]! > now ? mix * (engineOn ? 1.1 : 1) : 0; if (em.mix > 0 || em.gain > 0 || this.voiceFree[v]! > now - 2) em.place(this.ear, now); }
  }
  private groundInsects(f: AudioFrame, now: number, dt: number, r: Rng, mix: number, engineOn: boolean, crickets: number) {
    const P = f.mowerPos;
    for (let i = 0; i < BUGS; i++) {
      const em = this.bugs[i]!, dm = Math.hypot(em.x - P.x, em.y - P.y, em.z - P.z), scared = engineOn && Math.abs(f.state.speed) > 0.3 && dm < 3.2;
      const lost = em.dist > 11 || em.gain === 0 && em.x === 0;
      if (lost && this.bugHush[i]! < 0.05) { this.around(em, r.range(3.2, 8), r.range(0, 6.283), 0.12); this.bugMove[i] = r.range(1, 4); } // someone else starts up nearer by
      this.bugMove[i] = scared ? r.range(4, 9) : Math.max(0, this.bugMove[i]! - dt);
      const want = this.calm < 0.5 || lost || this.bugMove[i]! > 0 ? 0 : 1; this.bugHush[i]! += (want - this.bugHush[i]!) * Math.min(1, dt * (want ? 0.6 : 7));
      em.mix = mix; em.place(this.ear, now); const h = this.bugHush[i]! < 0.02 ? 0 : this.bugHush[i]!; this.loops[`bugDay${i}`]!.set(h * this.day, 1 + 0.03 * (i - 1), now); this.loops[`bugNight${i}`]!.set(h * crickets * 0.8, 1 + 0.035 * (i - 1), now);
    }
  }
  /** Now and then a bee or fly comes past the driver's head. */
  private flyBy(f: AudioFrame, now: number, dt: number, r: Rng, mix: number, spd: number) {
    const e = this.ear, em = this.bee, A = this.beeA, B = this.beeB;
    if (this.beeDur <= 0) {
      em.mix = 0; em.place(e, now); this.beeWait -= dt * this.day * this.calm * (spd > 1.2 ? 0.35 : 1); if (this.beeWait > 0) return;
      this.beeWait = 6 + 22 * -Math.log(1 - r.next() * 0.98); this.beeT = 0; this.beeDur = Math.max(1.2, this.mix.play('bee', this.port.get(em)!, { rate: r.next() < 0.6 ? r.range(0.92, 1.1) : r.range(0.72, 0.82) }));
      const az = r.range(0, 6.283), c = Math.cos(az), s = Math.sin(az), miss = r.range(0.35, 1.3) * r.sign(), len = r.range(3, 5);
      for (let k = 0; k < 3; k++) { // straight chord that misses the head by `miss` metres
        const X = k === 0 ? e.rx : k === 1 ? e.ry : e.rz, Z = k === 0 ? e.fx : k === 1 ? e.fy : e.fz, U = k === 0 ? e.ux : k === 1 ? e.uy : e.uz, O = k === 0 ? e.x : k === 1 ? e.y : e.z;
        A[k] = O + (X * c + Z * s) * len + (-X * s + Z * c) * miss + U * r.range(-0.7, 0.1); B[k] = O - (X * c + Z * s) * len + (-X * s + Z * c) * miss + U * r.range(-0.6, 0.5);
      }
    }
    this.beeT += dt; const u = this.beeT / this.beeDur; if (u >= 1) { this.beeDur = 0; return; }
    // hesitates near the head, wobbling, then leaves
    const w = u + 0.10 * Math.sin(u * 6.283 * 1.0), q = 0.12 * Math.sin(f.time * 5.1) + 0.08 * Math.sin(f.time * 8.7 + 1);
    em.at(A[0]! + (B[0]! - A[0]!) * w + e.ux * q, A[1]! + (B[1]! - A[1]!) * w + e.uy * q, A[2]! + (B[2]! - A[2]!) * w + e.uz * q);
    em.mix = mix; em.place(e, now);
  }
}

/** The leaves of a pine sigh, birches patter: identify the crown by the layout site it stands on. */
function treeType(dir: V3): number {
  let best = 0.999, type = 0;
  for (const [name, s] of Object.entries(SITES)) { const c = dot(dir, s.dir); if (c > best) { best = c; type = name.startsWith('pine') ? 2 : name.startsWith('birch') ? 1 : name === 'deadTree' ? 3 : 0; } }
  return type;
}
