/**
 * The one place that knows the weather. A handful of parameters (clouds, storm, rain, wind, fog) describe the sky;
 * everything else, light, haze, water on every surface, puddles, drips, rainbow, lightning and sound, follows from
 * them here and is handed to the shaders as `W`. Nothing jumps: the parameters travel, and water comes and goes at
 * the pace of the material it sits on.
 */
import * as THREE from 'three/webgpu';
import { HORIZON_DIP } from '../core/constants.ts';
import { U, W } from '../core/uniforms.ts';
import { HOME_SUN, setSun, sunAnglesAt, sunFor } from '../sky/sun.ts';
import { Rng } from '../core/rng.ts';

export type Preset = 'sunny' | 'partly' | 'overcast' | 'lightRain' | 'heavyRain' | 'storm' | 'after' | 'mist';
/** Everything 0..1 except `windDir` (radians around the planet's wind axis). */
export interface Weather { clouds: number; storm: number; rain: number; wind: number; fog: number; windDir: number }
const w = (clouds: number, storm: number, rain: number, wind: number, fog: number, windDir = 0): Weather => ({ clouds, storm, rain, wind, fog, windDir });
/** clouds 0.25, wind 0.4 and nothing else is the day the planet was lit for. */
export const WEATHER: Record<Preset, Weather> = {
  sunny: w(0.25, 0, 0, 0.4, 0), partly: w(0.43, 0, 0, 0.46, 0.04), overcast: w(0.86, 0.12, 0, 0.42, 0.16, 0.2), lightRain: w(0.93, 0.3, 0.3, 0.48, 0.28, 0.35),
  heavyRain: w(1, 0.62, 0.8, 0.62, 0.42, 0.55), storm: w(1, 1, 1, 0.92, 0.44, 0.8), after: w(0.44, 0, 0, 0.3, 0.3, 0.45), mist: w(0.3, 0, 0, 0.1, 0.78),
};
export const PRESET_NAMES: Record<Preset, string> = { sunny: 'Sunny', partly: 'Partly cloudy', overcast: 'Overcast', lightRain: 'Light rain', heavyRain: 'Heavy rain', storm: 'Thunderstorm', after: 'After rain', mist: 'Morning mist' };
export const PRESETS = Object.keys(WEATHER) as Preset[];
export type Solar = 'home' | 'noon' | 'golden' | 'sunset' | 'blue' | 'night' | 'sunrise';
/** Height of the sun above the visible horizon, and its bearing from where one is looking (degrees). */
const SOLAR: Record<Exclude<Solar, 'home'>, [number, number]> = { noon: [58, 40], golden: [9, -24], sunset: [1.4, -14], blue: [-10, -12], night: [-42, 150], sunrise: [3.4, 28] };
export const SOLAR_NAMES: Record<Solar, string> = { home: 'The sun stands still again', noon: 'High sun', golden: 'Golden hour', sunset: 'Sunset', blue: 'Blue hour', night: 'Moonlight', sunrise: 'Early sunrise' };
export const SOLARS = Object.keys(SOLAR_NAMES) as Solar[];

export interface Strike { dir: THREE.Vector3; /** metres, for the thunder */ dist: number; /** 0..1 */ power: number; bolt: boolean }
const S = THREE.MathUtils.smoothstep, L = THREE.MathUtils.lerp, C = THREE.MathUtils.clamp, DEG = 180 / Math.PI, DIP = HORIZON_DIP * DEG;
const toTrue = (eff: number) => eff * (90 + DIP) / 90 - DIP, toSeen = (e: number) => (e + DIP) * 90 / (90 + DIP);
/** Order of events: a front brings cloud, then wind, then rain; when it leaves the rain goes first. */
const RISE: Record<keyof Weather, [number, number]> = { clouds: [0, 0.62], storm: [0.08, 0.75], wind: [0.12, 0.8], windDir: [0, 1], rain: [0.42, 1], fog: [0.25, 1] };
const FALL: Record<keyof Weather, [number, number]> = { clouds: [0.24, 1], storm: [0.05, 0.7], wind: [0, 0.8], windDir: [0, 1], rain: [0, 0.5], fog: [0.1, 1] };
const KEYS = Object.keys(RISE) as (keyof Weather)[];
const CYCLE: [Preset, number][] = [['sunny', 100], ['partly', 80], ['overcast', 55], ['lightRain', 60], ['heavyRain', 70], ['storm', 85], ['after', 130], ['mist', 70]];

export class WeatherManager {
  /** Present state, and where it is heading. */
  readonly now: Weather = { ...WEATHER.sunny }; readonly goal: Weather = { ...WEATHER.sunny };
  preset: Preset | null = 'sunny'; solar: Solar | null = 'home';
  /** Seconds a change of weather takes. */
  duration = 45; auto = false; reducedFlashing = false;
  /** Water on things 0..1. */
  readonly wet = { grass: 0, leaf: 0, soil: 0, wood: 0, metal: 0, cloth: 0, puddle: 0, drip: 0, air: 0 };
  onStrike: (s: Strike) => void = () => {}; onChange: () => void = () => {};
  private from: Weather = { ...WEATHER.sunny }; private t = 1; private span = 45; private rng = new Rng(Date.now() & 0xffff); private cycleT = 0; private cycleI = 0;
  /** how many of the animals are out: they leave quickly and return over a minute */ calm = 1;
  private soak: number | null = null;
  private sunNow = HOME_SUN.clone(); private sunFrom = HOME_SUN.clone(); private sunTo = HOME_SUN.clone(); private sunT = 1; private sunSpan = 8; private angles = { elev: 40, az: 0 };
  private nextFlash = 6; private pulses: { at: number; a: number; tau: number }[] = []; private clock = 0; private sinceStrike = 99; private v = new THREE.Vector3(); private x = new THREE.Vector3(); private z = new THREE.Vector3(); private axis = new THREE.Vector3();

  set(p: Preset, seconds = this.duration) { this.preset = p; this.travel(WEATHER[p], seconds); if (p === 'after' && Math.max(this.wet.soil, this.wet.grass) < 0.35) this.soak = 0.85; this.onChange(); }
  /** One parameter by hand. The rest stays where it was heading. */
  tune(k: 'clouds' | 'rain' | 'wind' | 'fog', v: number) { const g = { ...this.goal, [k]: v }; if (k === 'rain') g.storm = Math.max(v * 0.55, this.goal.clouds > 0.8 ? this.goal.storm : 0); this.preset = null; this.travel(g, 2.5); this.onChange(); }
  /** Wets or dries everything by hand. */
  setWetness(v: number) { this.soak = v; this.onChange(); }
  get wetness() { return this.soak ?? (this.wet.grass + this.wet.soil + this.wet.wood + this.wet.metal) / 4; }
  private travel(to: Weather, seconds: number) { Object.assign(this.from, this.now); Object.assign(this.goal, to); this.t = 0; this.span = Math.max(0.05, seconds); }
  next() { this.auto = false; const i = this.preset ? PRESETS.indexOf(this.preset) : -1; this.set(PRESETS[(i + 1) % PRESETS.length]!); return this.preset!; }

  /** `pos` and `look`: where the player stands and faces; a chosen sun is hung in that sky and then stays put. */
  setSolar(s: Solar, pos: THREE.Vector3, look: THREE.Vector3, seconds = 9) {
    if (s === 'home') this.turn(HOME_SUN, seconds); else { const [e, a] = SOLAR[s]; this.turn(sunFor(pos, toTrue(e), sunAnglesAt(pos, look).az + a, this.v), seconds); }
    this.solar = s; this.onChange();
  }
  nextSolar(pos: THREE.Vector3, look: THREE.Vector3) { const i = this.solar ? SOLARS.indexOf(this.solar) : 0; this.setSolar(SOLARS[(i + 1) % SOLARS.length]!, pos, look); return this.solar!; }
  tuneSun(pos: THREE.Vector3, elev: number, az: number) { this.turn(sunFor(pos, toTrue(elev), az, this.v), 1.2); this.solar = null; this.onChange(); }
  sunAt(pos: THREE.Vector3) { const a = sunAnglesAt(pos, this.sunTo); this.angles.elev = toSeen(a.elev); this.angles.az = a.az; return this.angles; }
  private turn(to: THREE.Vector3, seconds: number) { this.sunFrom.copy(this.sunNow); this.sunTo.copy(to).normalize(); this.sunT = 0; this.sunSpan = Math.max(0.01, seconds); }

  /** Test aid: arrive at once, with the water that this weather would have left behind. */
  jump(p: Preset, wet?: number) { this.set(p, 0.05); this.t = 1; Object.assign(this.now, this.goal); const k = wet ?? (p === 'after' ? 0.95 : C(this.goal.rain * 1.6, 0, 1)); for (const n of ['grass', 'leaf', 'soil', 'wood', 'metal', 'cloth', 'puddle', 'drip'] as const) this.wet[n] = k; this.wet.air = k; this.soak = null; this.calm = this.goal.rain > 0.03 ? 0 : p === 'after' ? 0.45 : 1; }
  jumpSun(s: Solar, pos: THREE.Vector3, look: THREE.Vector3) { this.setSolar(s, pos, look, 0.01); this.sunT = 1; this.sunNow.copy(this.sunTo); setSun(this.sunNow); W.afterglow.value = s === 'home' ? 0 : 1; }

  update(dt: number, pos: THREE.Vector3) {
    const n = this.now, wet = this.wet; this.clock += dt;
    if (this.auto) { this.cycleT -= dt; if (this.cycleT <= 0) { if (this.preset) { const i = CYCLE.findIndex((c) => c[0] === this.preset); if (i >= 0) this.cycleI = i + 1; } const [p, secs] = CYCLE[this.cycleI % CYCLE.length]!; this.cycleI++; this.cycleT = this.duration + secs * this.rng.range(0.8, 1.3); this.set(p); } } else this.cycleT = 4;
    if (this.t < 1) { this.t = Math.min(1, this.t + dt / this.span); for (const k of KEYS) { const [a, b] = (this.goal[k] >= this.from[k] ? RISE : FALL)[k]; n[k] = L(this.from[k], this.goal[k], S(this.t, a, b)); } }
    // ---- sun ----
    if (this.sunT < 1) {
      this.sunT = Math.min(1, this.sunT + dt / this.sunSpan); const k = S(this.sunT, 0, 1), c = C(this.sunFrom.dot(this.sunTo), -1, 1), a = Math.acos(c), s = Math.sin(a);
      if (s < 1e-3) this.sunNow.copy(this.sunTo); else this.sunNow.copy(this.sunFrom).multiplyScalar(Math.sin((1 - k) * a) / s).addScaledVector(this.sunTo, Math.sin(k * a) / s).normalize(); setSun(this.sunNow);
    }
    const up = this.x.copy(pos).normalize(), sunUp = S(this.sunNow.dot(up), -0.28, 0.3);
    W.afterglow.value += ((this.solar === 'home' ? 0 : 1) - W.afterglow.value) * Math.min(1, dt * 0.5);
    // light that lingers in the high air after sunset, for a chosen dusk only
    const seen = toSeen(Math.asin(C(this.sunNow.dot(up), -1, 1)) * DEG); W.dusk.value = W.afterglow.value * S(-seen, 1, 9) * (1 - S(-seen, 16, 34)) * (1 - 0.6 * n.clouds * n.clouds);
    // ---- light and air ----
    const overcast = S(n.clouds, 0.5, 0.93), storm = n.storm * overcast, open = L(1, 0.07, overcast) * (1 - 0.86 * storm);
    W.cover.value = n.clouds < 0.25 ? (n.clouds - 0.25) * 0.8 : (n.clouds - 0.25) * 0.62; W.overcast.value = overcast; W.storm.value = storm;
    W.sunAtt.value = open; W.ambient.value = L(1, 0.92, overcast) * (1 - 0.56 * storm);
    W.haze.value = 1 + n.fog * n.fog * 13 + n.rain * 5.5; W.mist.value = S(n.fog, 0.12, 0.9) * (1 - 0.75 * S(n.wind, 0.3, 0.8)); W.airlight.value = 1.4 + 1.9 * S(n.fog + n.rain * 0.4, 0.1, 0.7); W.rain.value = n.rain;
    // ---- wind: the axis turns, the integral of the axis carries the gusts along without ever jumping ----
    this.axis.set(0.35, 0.2, 1).normalize(); if (Math.abs(n.windDir) > 1e-4) this.axis.applyAxisAngle(this.z.set(0, 1, 0), n.windDir); W.windAxis.value.copy(this.axis);
    U.wind.value = 0.18 + n.wind * 2.05 * (n.wind > 0.4 ? 1 - 0.25 * S(n.wind, 0.4, 1) : 1); W.windDrift.value.addScaledVector(this.axis, dt * (0.55 + n.wind * 1.125 + storm * 0.9));
    W.cloudT.value += dt * (0.6 + n.wind + storm * 2.2);
    // ---- water ----
    if (dt > 0) {
      const evap = (0.25 + 0.95 * open * sunUp + 0.55 * n.wind) * (1 - 0.62 * n.fog), r = n.rain;
      const flow = (k: 'grass' | 'leaf' | 'soil' | 'wood' | 'metal' | 'cloth', fill: number, dry: number, share = 1) => { wet[k] = C(wet[k] + dt * (r * share > 0.01 ? Math.min(1, r * 1.8) * fill * (1.15 - wet[k]) - dry * evap * 0.1 : -dry * evap * (0.35 + wet[k])), 0, 1); };
      flow('metal', 0.085, 0.013); flow('leaf', 0.07, 0.009); flow('grass', 0.055, 0.0055); flow('cloth', 0.03, 0.006); flow('wood', 0.032, 0.0042); flow('soil', 0.04, 0.0026);
      wet.puddle = C(wet.puddle + dt * (r * 0.017 * S(wet.soil, 0.25, 0.7) - (r > 0.05 ? 0 : 0.0016 * (0.4 + evap))), 0, 1);
      wet.drip = C(wet.drip + dt * (r > 0.02 ? 0.08 * r : -0.0085), 0, 1); wet.air = C(wet.air + dt * (r > 0.02 ? 0.05 * r : -0.0075), 0, 1);
      if (this.soak !== null) { const g = this.soak; let far = 0; for (const k of ['grass', 'leaf', 'soil', 'wood', 'metal', 'cloth', 'puddle', 'drip'] as const) { const d = g - wet[k]; wet[k] += C(d, -dt * 0.3, dt * 0.3); far = Math.max(far, Math.abs(d)); } if (g > 0.5) wet.air = Math.max(wet.air, wet.drip); if (far < 0.02) this.soak = null; }
    }
    W.wetGrass.value = wet.grass; W.wetLeaf.value = wet.leaf; W.wetSoil.value = wet.soil; W.wetWood.value = wet.wood; W.wetMetal.value = wet.metal; W.wetCloth.value = wet.cloth; W.puddle.value = wet.puddle; W.drip.value = wet.drip;
    this.calm = C(this.calm + (n.rain > 0.03 || storm > 0.5 ? -dt / 9 : dt / 55), 0, 1); W.calm.value = this.calm;
    W.rainbow.value = S(wet.air, 0.12, 0.7) * S(open, 0.35, 0.9) * (1 - 0.3 * n.fog); W.flare.value = open * (1 - 0.7 * overcast);
    this.lightning(dt, storm, up);
  }

  /** Irregular and physically timed. Never more than three pulses a second; far strikes only light the cloud. */
  private lightning(dt: number, storm: number, up: THREE.Vector3) {
    this.sinceStrike += dt;
    if (storm > 0.72) {
      this.nextFlash -= dt * S(storm, 0.7, 1);
      if (this.nextFlash <= 0 && this.sinceStrike > (this.reducedFlashing ? 9 : 3.2)) { this.nextFlash = 2.5 - 11 * Math.log(1 - this.rng.next() * 0.96); this.strike(up); }
    }
    let f = 0; for (const p of this.pulses) { const a = this.clock - p.at; if (a > 0) f += p.a * Math.min(1, a / (this.reducedFlashing ? 0.22 : 0.018)) * Math.exp(-a / p.tau); } this.pulses = this.pulses.filter((p) => this.clock - p.at < p.tau * 8);
    W.flash.value = f * (1 - 0.86 * (U.night.value as number));
  }
  strike(up: THREE.Vector3, dist = 260 * Math.exp(this.rng.next() * 2.9), az = this.rng.next() * 6.283) {
    this.sinceStrike = 0; this.x.copy(up); this.z.set(0.3, 1, 0.2).cross(this.x).normalize(); const y = this.v.crossVectors(this.x, this.z), el = L(0.5, 0.12, S(dist, 300, 3500));
    const dir = new THREE.Vector3().copy(this.z).multiplyScalar(Math.cos(az) * Math.cos(el)).addScaledVector(y, Math.sin(az) * Math.cos(el)).addScaledVector(this.x, Math.sin(el)); W.flashDir.value.copy(dir);
    const power = 1 / (1 + (dist / 1100) ** 1.3), t = this.clock, r = this.rng;
    if (this.reducedFlashing) this.pulses.push({ at: t, a: 0.2 * power, tau: 0.7 });
    else { this.pulses.push({ at: t, a: 0.55 * power, tau: 0.07 }, { at: t, a: 0.2 * power, tau: 0.34 }); if (r.next() < 0.7) this.pulses.push({ at: t + r.range(0.34, 0.46), a: 0.45 * power, tau: 0.09 }); }
    this.onStrike({ dir, dist, power, bolt: dist < 2600 });
  }
}
