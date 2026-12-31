/** Plumbing: worklet module loading, a throttled AudioParam wrapper, and emitters that respect the planet's horizon. */
import common from './worklet/common.js?raw';
import mower from './worklet/mower.js?raw';
import air from './worklet/air.js?raw';
import fauna from './worklet/fauna.js?raw';
import wet from './worklet/wet.js?raw';
import rifle from './worklet/rifle.js?raw';
import { PLANET_RADIUS } from '../core/constants.ts';
import type { Rng } from '../core/rng.ts';

/** The sources are inlined strings, so this works the same from the dev server, a sub-path or any static host. */
export async function loadWorklets(ctx: BaseAudioContext) {
  const url = URL.createObjectURL(new Blob([common, mower, air, fauna, wet, rifle].map((s) => s + '\n'), { type: 'text/javascript' }));
  try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
}

/** Smoothed AudioParam that only schedules when the target really moved. */
export class Knob {
  private last = NaN;
  readonly p: AudioParam; private readonly tau: number; private readonly eps: number;
  constructor(p: AudioParam, tau: number, eps: number) { this.p = p; this.tau = tau; this.eps = eps; }
  set(v: number, now: number) {
    if (Math.abs(v - this.last) < this.eps || (v === 0 && this.last === 0)) return;
    if (this.last !== this.last) this.p.value = v; else this.p.setTargetAtTime(v, now, this.tau);
    this.last = v;
  }
}

/** Listener in planet space. The WebAudio listener itself never moves; emitters are placed relative to the head. */
export class Ear {
  x = 0; y = PLANET_RADIUS; z = 0; r = PLANET_RADIUS; ux = 0; uy = 1; uz = 0;
  rx = 1; ry = 0; rz = 0; hx = 0; hy = 1; hz = 0; fx = 0; fy = 0; fz = -1; horizon = 0.3;
  set(p: { x: number; y: number; z: number }, f: { x: number; y: number; z: number }, u: { x: number; y: number; z: number }) {
    this.x = p.x; this.y = p.y; this.z = p.z; const r = this.r = Math.hypot(p.x, p.y, p.z) || 1;
    this.ux = p.x / r; this.uy = p.y / r; this.uz = p.z / r; this.horizon = Math.acos(Math.min(1, PLANET_RADIUS / r));
    const fl = 1 / (Math.hypot(f.x, f.y, f.z) || 1); this.fx = f.x * fl; this.fy = f.y * fl; this.fz = f.z * fl;
    let x = this.fy * u.z - this.fz * u.y, y = this.fz * u.x - this.fx * u.z, z = this.fx * u.y - this.fy * u.x; const l = 1 / (Math.hypot(x, y, z) || 1);
    x *= l; y *= l; z *= l; this.rx = x; this.ry = y; this.rz = z;
    this.hx = y * this.fz - z * this.fy; this.hy = z * this.fx - x * this.fz; this.hz = x * this.fy - y * this.fx;
  }
}

export interface EmitterOpts {
  hrtf?: boolean; /** full level inside this distance (m) */ ref: number; rolloff: number; /** reverb send at ref distance, growing with distance */ send: number;
  /** distance over which the treble falls by 1/e */ air?: number; /** 0..1: how strongly the horizon silences the source (low sources lose more) */ occ?: number; channels?: number;
}

/** worklet output -> lowpass (distance, horizon) -> gain -> panner -> dry bus, with a post-gain reverb send. */
export class Emitter {
  x = 0; y = 0; z = 0; level = 1; /** extra gain set by the mixer */ mix = 1;
  /** results of the last place(): path length along the ground (m), 0..1 horizon occlusion, applied gain */
  dist = 0; occluded = 0; gain = 0;
  readonly input: BiquadFilterNode;
  private readonly g: GainNode; private readonly s: GainNode; private readonly pan: PannerNode;
  private readonly kg: Knob; private readonly ks: Knob; private cut = 0; private px = 9; private py = 9; private pz = 9;
  private readonly o: EmitterOpts; private readonly src: AudioNode; private readonly out: number; private linked = false; private hushed = 0;
  constructor(ctx: BaseAudioContext, src: AudioNode, out: number, dry: AudioNode, wet: AudioNode, o: EmitterOpts) {
    this.o = o; this.src = src; this.out = out;
    const f = this.input = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = -3; f.frequency.value = 18000;
    const g = this.g = ctx.createGain(); g.gain.value = 0; const s = this.s = ctx.createGain(); s.gain.value = 0;
    const p = this.pan = ctx.createPanner(); p.panningModel = o.hrtf ? 'HRTF' : 'equalpower'; p.distanceModel = 'linear'; p.rolloffFactor = 0;
    f.connect(g); g.connect(p); p.connect(dry); g.connect(s); s.connect(wet);
    this.kg = new Knob(g.gain, 0.05, 1e-4); this.ks = new Knob(s.gain, 0.2, 5e-3);
  }
  at(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; }
  /** Sound from beyond the horizon arrives bent along the ground, duller and quieter, from the horizon line. */
  place(e: Ear, now: number) {
    const o = this.o, r = Math.hypot(this.x, this.y, this.z) || 1, ex = this.x / r, ey = this.y / r, ez = this.z / r;
    const c = Math.min(1, Math.max(-1, ex * e.ux + ey * e.uy + ez * e.uz)), ang = Math.acos(c);
    const reach = e.horizon + Math.acos(Math.min(1, PLANET_RADIUS / r)), over = Math.max(0, ang - reach), occ = this.occluded = 1 - Math.exp(-over * 2.2);
    let dx = this.x - e.x, dy = this.y - e.y, dz = this.z - e.z; let d = Math.hypot(dx, dy, dz) || 1e-3;
    if (over > 0) {
      const s = 1 / Math.max(1e-3, Math.sqrt(1 - c * c)), tx = (ex - e.ux * c) * s, ty = (ey - e.uy * c) * s, tz = (ez - e.uz * c) * s, ch = Math.cos(e.horizon), sh = Math.sin(e.horizon);
      const w = Math.min(1, over * 6), k = 1 / d;
      dx = dx * k * (1 - w) + (tx * ch - e.ux * sh) * w; dy = dy * k * (1 - w) + (ty * ch - e.uy * sh) * w; dz = dz * k * (1 - w) + (tz * ch - e.uz * sh) * w;
      this.dist = Math.max(d, over * PLANET_RADIUS + reach * PLANET_RADIUS); d = Math.hypot(dx, dy, dz) || 1;
    } else this.dist = d;
    const dd = this.dist, att = o.ref / (o.ref + o.rolloff * Math.max(0, dd - o.ref)) * (1 - (o.occ ?? 0.8) * occ), g = this.gain = att * this.level * this.mix;
    this.kg.set(g, now); this.ks.set(Math.min(1.6, o.send * (0.6 + 0.4 * dd / o.ref) * (1 + occ)), now);
    // unplug inaudible sources so the browser can put their filter and HRTF convolver to sleep
    if (g > 4e-4) { this.hushed = now; if (!this.linked) { this.linked = true; this.src.connect(this.input, this.out); } } else { if (this.linked && now - this.hushed > 0.6) { this.linked = false; this.src.disconnect(this.input, this.out); } return; }
    const cut = Math.max(380, 19000 * Math.exp(-dd / (o.air ?? 60)) * Math.exp(-occ * 2.6));
    if (Math.abs(cut - this.cut) > this.cut * 0.03) { this.cut = cut; this.input.frequency.value = cut; }
    const k = 1 / d, X = (dx * e.rx + dy * e.ry + dz * e.rz) * k, Y = (dx * e.hx + dy * e.hy + dz * e.hz) * k, Z = -(dx * e.fx + dy * e.fy + dz * e.fz) * k;
    if (Math.abs(X - this.px) + Math.abs(Y - this.py) + Math.abs(Z - this.pz) > 0.006) { this.px = X; this.py = Y; this.pz = Z; const p = this.pan; p.positionX.value = X; p.positionY.value = Y; p.positionZ.value = Z; }
  }
}

/** Small outdoor space: a few late slaps from house wall and tree line, then a thin, dark, diffuse tail. */
export function outdoorImpulse(ctx: BaseAudioContext, rng: Rng): AudioBuffer {
  const sr = ctx.sampleRate, n = Math.floor(sr * 0.45), buf = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c); let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, on = Math.min(1, Math.max(0, (t - 0.012) / 0.05)), env = on * (0.75 * Math.exp(-t / 0.085) + 0.25 * Math.exp(-t / 0.26)) * Math.min(1, (0.45 - t) / 0.12), a = 0.16 + 0.6 * Math.exp(-t / 0.10);
      lp += (rng.gauss() * (rng.next() < Math.min(1, 0.05 + t * 7) ? 1 : 0) - lp) * a; d[i] = lp * env;
    }
    for (let k = 0; k < 9; k++) { const t = 0.011 + 0.085 * Math.pow(rng.next(), 1.3), w = Math.floor(sr * rng.range(0.0004, 0.002)), a = rng.range(0.5, 1.6) * Math.exp(-t / 0.05) * rng.sign(), o = Math.floor(t * sr); for (let i = -w * 3; i <= w * 3; i++) d[o + i]! += a * Math.exp(-(i * i) / (w * w)) * (1 - 2 * (i * i) / (w * w)); }
    let e = 0; for (let i = 0; i < n; i++) e += d[i]! * d[i]!; const k = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) d[i]! *= k;
  }
  return buf;
}
