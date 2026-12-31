/**
 * What moves a rifle that somebody carries, each on its own springs: breathing, footfalls, wandering muscles, the turn of the body,
 * the blow of a shot. Nothing here is a running sine: every breath, step and shot is thrown anew.
 */
import * as THREE from 'three/webgpu';
import { Sway, SwayV } from './motion.ts';
const V = () => new THREE.Vector3(), rnd = (a = 1) => (Math.random() * 2 - 1) * a, about = (x: number, s = 0.14) => x * (1 + rnd(s));

/** Wandering of a tired muscle: a new aim at irregular moments, reached with inertia. Never repeats, stays within about ±1. */
export class Drift { x = 0; private y = 0; private v = 0; private t = 0; private to = 0; private readonly every: number; constructor(every: number) { this.every = every; this.t = Math.random() * every; } step(dt: number) { this.t -= dt; if (this.t <= 0) { this.t = this.every * (0.45 + Math.random() * 1.2); this.to = rnd() * 0.7 + rnd() * 0.5; } const w = 2.6 / this.every, n = Math.max(1, Math.ceil(dt * w * 4)), h = dt / n; for (let i = 0; i < n; i++) { this.y += (this.to - this.y) * (1 - Math.exp(-w * 1.6 * h)); this.v += (w * w * 4 * (this.y - this.x) - 3.4 * w * this.v) * h; this.x += this.v * h; } return this.x; } }

export interface Moment { dt: number; /** 0..1 */ aim: number; run: number; clip: number; /** m/s */ speed: number; phase: number; steps: number; stepSide: number; stepForce: number; breath: number; depth: number; gust: number; /** hands are free of any task */ idle: boolean; turn: number }

/** The body under the rifle. `p` in metres and `r` in radians (pitch, yaw, roll) in the frame of the eyes. */
export class Carry {
  readonly p = V(); readonly r = V(); /** 0..1: a finger or two find a better place */ regrip = 0; /** 0..1 he lets the weight sink */ rest = 0;
  private foot = new SwayV(); private footR = new SwayV(); private zero = V(); private steps = -1; private amp = 0; private n = [new Drift(1.9), new Drift(2.3), new Drift(2.9), new Drift(0.55), new Drift(0.6), new Drift(3.7), new Drift(4.3)]; private deep = 1; private lastB = 0; private calmT = 0; private restS = new Sway(); private gripT = 5; private gripS = new Sway(); private side = 1;
  step(m: Moment) {
    const { dt, aim, run, clip } = m, [a, b, c, d, e, f, g] = this.n.map((x) => x.step(dt)) as [number, number, number, number, number, number, number], still = 1 - Math.min(1, m.speed / 1.2), calm = (1 - 0.68 * aim) * (1 - 0.35 * clip);
    // ---- footfalls: the weight drops into the arms, sways over the standing leg and rolls out ----
    if (this.steps < 0) this.steps = m.steps; if (m.steps !== this.steps) { this.steps = m.steps; const s = m.stepSide ? 1 : -1, k = about(Math.min(1.7, 0.45 + 0.42 * m.speed) * Math.min(1.4, m.stepForce + 0.35), 0.2) * (1 - 0.84 * aim) * (1 - 0.4 * clip), q = 1 + run * 0.9; this.foot.v.x += s * 0.042 * k * q + rnd(0.006); this.foot.v.y -= 0.088 * k * q; this.foot.v.z += (0.03 + rnd(0.012)) * k; this.footR.v.x -= about(0.15, 0.3) * k * q; this.footR.v.y += -s * about(0.12, 0.3) * k * q; this.footR.v.z += -s * about(0.2, 0.25) * k * q; }
    this.foot.to(this.zero, 11 + 3 * run, 0.42, dt); this.footR.to(this.zero, 9.5 + 3 * run, 0.4, dt); this.amp += (Math.min(1, m.speed / 1.3) * (1 - 0.85 * aim) * (1 - 0.45 * clip) - this.amp) * (1 - Math.exp(-dt * 6));
    const ph = m.phase * Math.PI * 2 + a * 0.22, sw = Math.sin(ph), A = this.amp * (1 + 0.25 * b); // the hips carry it from leg to leg, slower than the blows
    // ---- breathing: in quicker than out, a rest at the bottom, no two alike ----
    const u = (m.breath * 1.45 / (Math.PI * 2)) % 1; if (u < this.lastB) this.deep = about(1, 0.28); this.lastB = u; const sm = (x: number) => x * x * (3 - 2 * x), br = (u < 0.36 ? sm(u / 0.36) : u < 0.84 ? 1 - sm((u - 0.36) / 0.48) : 0) * this.deep * m.depth;
    // ---- standing about: after a while the arms sink, and now and then the hands settle anew ----
    this.calmT = m.idle && m.speed < 0.1 && aim < 0.05 && Math.abs(m.turn) < 0.5 ? this.calmT + dt : 0; this.rest = this.restS.to(this.calmT > 3.5 ? 1 : 0, this.calmT > 0 ? 1.5 : 5, 1, dt); this.gripT -= dt * (m.idle ? 1 : 0.2); if (this.gripT <= 0) { this.gripT = 6 + Math.random() * 9; this.gripS.v += 7; this.side = Math.random() < 0.5 ? -1 : 1; } const gr = this.gripS.to(0, 5.2, 0.8, dt); this.regrip = Math.max(0, Math.min(1, gr * 1.6)); const j = gr * (1 - aim);
    const gust = m.gust * (1 - 0.6 * aim), slow = still * 0.55 + 0.45;
    this.p.copy(this.foot.x); this.p.x += sw * (0.0045 + 0.012 * run) * A + (c * 0.0024 + f * 0.0018) * slow * calm + j * 0.003 * this.side; this.p.y += -Math.abs(sw) * (0.003 + 0.007 * run) * A + br * 0.0031 * (1 - 0.7 * aim) + a * 0.0013 * calm - this.rest * 0.013 + j * 0.0045; this.p.z += g * 0.002 * calm + br * 0.0012 * calm - j * 0.002;
    this.r.copy(this.footR.x); this.r.x += -br * 0.0062 * (1 - 0.72 * aim) + (a * 0.0052 + d * 0.0011) * calm * (1 - 0.35 * aim) - this.rest * 0.045 + j * 0.02; this.r.y += (b * 0.0058 + e * 0.0012) * calm * (1 - 0.35 * aim) + sw * (0.006 + 0.03 * run) * A + d * gust * 0.004 - this.rest * 0.012; this.r.z += c * 0.008 * calm + Math.sin(ph + 0.8) * (0.007 + 0.03 * run) * A + e * gust * 0.006 + this.rest * 0.02 + j * 0.03 * this.side;
  }
  settle() { this.foot.snap(this.zero); this.footR.snap(this.zero); this.rest = this.restS.x = this.restS.v = 0; this.calmT = 0; }
}

/**
 * The blow of a shot, in the order it goes through a body: the rifle jumps back at once, the wrists give, the shoulder takes it and is
 * pushed, the arms come after, the head last. Every one returns in its own time.
 */
export class Recoil {
  /** metres back, radians: pitch, yaw, roll */ back = 0; readonly r = V(); /** the shoulder, metres back */ shoulder = 0; /** elbows, radians outwards */ elbow = 0; /** hands on the wood, 0..1 */ squeeze = 0; readonly head = V();
  private z = new Sway(); private zs = new Sway(); private p = new Sway(); private ps = new Sway(); private y = new Sway(); private o = new Sway(); private sh = new Sway(); private el = new Sway(); private hp = new Sway(); private hy = new Sway(); private hr = new Sway(); private q = new Sway(); private wait: { t: number; f: () => void }[] = []; private pull = 1;
  shot(aim: number) {
    const k = about(1 - 0.3 * aim, 0.1), side = rnd() + 0.3; this.pull = Math.random() < 0.5 ? -1 : 1; this.z.v += 1.95 * k; this.p.v += about(2.6, 0.16) * k; this.y.v += side * -0.85 * k; this.o.v += about(1.5, 0.4) * k * (Math.random() < 0.78 ? 1 : -0.6); this.q.v += 14;
    this.wait.push({ t: 0.012 + Math.random() * 0.006, f: () => { this.sh.v += about(0.62, 0.15) * k; this.zs.v += about(0.3, 0.2) * k; this.ps.v += about(0.42, 0.25) * k; } }, { t: 0.03 + Math.random() * 0.014, f: () => { this.el.v += about(2.6, 0.2) * k; } }, { t: 0.02 + Math.random() * 0.01, f: () => { this.hp.v += about(0.5, 0.18) * (1 - 0.35 * aim); this.hy.v += side * -0.12; this.hr.v += rnd(0.16) + 0.06 * this.pull; } });
  }
  /** the small knocks of working the bolt and the magazine */
  knock(back: number, pitch: number, roll: number) { const k = about(1, 0.25); this.z.v += back * k; this.p.v += pitch * k; this.o.v += roll * k; }
  step(dt: number) {
    if (this.wait.length) { for (const w of this.wait) { w.t -= dt; if (w.t <= 0) w.f(); } this.wait = this.wait.filter((w) => w.t > 0); }
    this.back = this.z.to(0, 25, 0.62, dt) + this.zs.to(0, 7.5, 0.95, dt); this.r.set(this.p.to(0, 19, 0.55, dt) + this.ps.to(0, 5.6, 0.92, dt), this.y.to(0, 15, 0.5, dt), this.o.to(0, 14, 0.42, dt)); this.shoulder = this.sh.to(0, 13, 0.7, dt); this.elbow = this.el.to(0, 9.5, 0.55, dt); this.squeeze = Math.max(0, Math.min(1, this.q.to(0, 9, 0.9, dt)));
    this.head.set(this.hp.to(0, 10.5, 0.78, dt), this.hy.to(0, 9, 0.75, dt), this.hr.to(0, 8, 0.6, dt));
  }
}
