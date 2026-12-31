/** Buses, one-shot voices and loops. Everything that sounds goes through one of the named buses, then the master limiter. */
import { Knob, outdoorImpulse } from './graph.ts';
import type { Bank } from './bank.ts';
import type { Rng } from '../core/rng.ts';

export const BUSES = ['weapon', 'foley', 'character', 'footsteps', 'environment', 'weather', 'impact', 'machine'] as const;
export type Bus = (typeof BUSES)[number];
/** Fader positions. Near things are intimate, the country lies under them. */
const FADER: Record<Bus, number> = { weapon: 1, foley: 0.8, character: 0.75, footsteps: 0.8, environment: 0.85, weather: 0.9, impact: 0.95, machine: 0.9 };
export interface Play { gain?: number; rate?: number; /** s */ delay?: number; pan?: number; lowpass?: number; highpass?: number; /** share sent to the reverb */ send?: number; /** cut short after this many seconds */ hold?: number }

export class Mixer {
  readonly out: GainNode; readonly reverb: GainNode; readonly bus = {} as Record<Bus, GainNode>;
  private readonly duckers = {} as Record<Bus, GainNode>; private readonly room: Knob; private readonly ctx: BaseAudioContext; private readonly bank: Bank; private readonly rng: Rng;
  constructor(ctx: BaseAudioContext, limiter: AudioNode, bank: Bank, rng: Rng, ir: Rng) {
    this.ctx = ctx; this.bank = bank; this.rng = rng; this.out = ctx.createGain(); this.out.connect(limiter);
    for (const b of BUSES) { const g = this.bus[b] = ctx.createGain(), d = this.duckers[b] = ctx.createGain(); g.gain.value = FADER[b]; g.connect(d); d.connect(this.out); }
    const wet = this.reverb = ctx.createGain(), hp = ctx.createBiquadFilter(), conv = ctx.createConvolver(), ret = ctx.createGain(); hp.type = 'highpass'; hp.frequency.value = 170; conv.normalize = false; conv.buffer = outdoorImpulse(ctx, ir); ret.gain.value = 0.5; wet.connect(hp); hp.connect(conv); conv.connect(ret); ret.connect(this.out);
    this.room = new Knob(ret.gain, 0.6, 0.01);
  }
  /** Rain and wet leaves swallow the reflections of a dry, still day. */
  air(rain: number, wind: number, now: number) { this.room.set(0.5 * (1 - 0.55 * rain) * (1 - 0.2 * Math.min(1, wind)), now); }
  /** The ear closes for a moment after something very loud, and the country comes back slowly. */
  duck(now: number, depth: number, back: number) {
    for (const b of ['environment', 'weather', 'machine', 'footsteps'] as const) { const g = this.duckers[b].gain; g.cancelScheduledValues(now); g.setTargetAtTime(1 - depth, now, 0.008); g.setTargetAtTime(1, now + 0.16, back); }
  }
  /** Plays one variation of a sound; returns how long it lasts, 0 when it is not there (yet). */
  play(id: string, to: AudioNode, o: Play = {}): number {
    const t = this.bank.take(id), gain = o.gain ?? 1; if (!t || gain < 0.002) return 0; const ctx = this.ctx, r = this.rng, rate = (o.rate ?? 1) * (1 + r.gauss() * 0.018), when = ctx.currentTime + (o.delay ?? 0);
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = t.buf; s.playbackRate.value = rate; g.gain.value = gain * (1 + r.gauss() * 0.06); let last: AudioNode = s;
    for (const [type, f] of [['lowpass', o.lowpass], ['highpass', o.highpass]] as const) if (f) { const q = ctx.createBiquadFilter(); q.type = type; q.frequency.value = f; q.Q.value = -3; last.connect(q); last = q; }
    last.connect(g); let end: AudioNode = g; if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); g.connect(p); end = p; } end.connect(to);
    if (o.send) { const w = ctx.createGain(); w.gain.value = o.send; end.connect(w); w.connect(this.reverb); }
    const dur = Math.min(t.dur, o.hold ?? 99); if (dur < t.dur) { const e = when + dur / rate; g.gain.setTargetAtTime(0, Math.max(when, e - 0.12), 0.04); }
    s.start(when, t.at, dur); return dur / rate;
  }
}

/** An endless bed. It only runs while it can be heard and starts somewhere else every time. */
export class Loop {
  readonly gain: GainNode; private src: AudioBufferSourceNode | null = null; private quiet = 0; private readonly kg: Knob; private kr: Knob | null = null; private readonly id: string; private readonly ctx: BaseAudioContext; private readonly bank: Bank; private readonly rng: Rng;
  constructor(ctx: BaseAudioContext, bank: Bank, rng: Rng, id: string, to: AudioNode, tau = 0.25) { this.ctx = ctx; this.bank = bank; this.rng = rng; this.id = id; this.gain = ctx.createGain(); this.gain.gain.value = 0; this.gain.connect(to); this.kg = new Knob(this.gain.gain, tau, 1e-3); this.kg.set(0, 0); }
  set(gain: number, rate: number, now: number) {
    if (gain < 1e-3) { this.kg.set(0, now); if (this.src && now - this.quiet > 3) { this.src.stop(); this.src.disconnect(); this.src = null; } return; }
    this.quiet = now;
    if (!this.src) { const b = this.bank.bed(this.id); if (!b) return; const s = this.src = this.ctx.createBufferSource(); s.buffer = b.buf; s.loop = true; s.loopStart = b.start; s.loopEnd = b.start + b.len; s.connect(this.gain); this.kr = new Knob(s.playbackRate, 0.05, 1e-3); this.kr.set(rate, now); s.start(0, b.start + this.rng.next() * b.len); }
    this.kr!.set(rate, now); this.kg.set(gain, now);
  }
}
