/** Test bench behind audio-test.html: manual sliders, plus the scripted scenarios tools/audio-render.mjs renders offline. Not part of the game bundle. */
import * as THREE from 'three/webgpu';
import { Soundscape, LAYERS, type AudioFrame, type Layer } from './index.ts';
import { createMowerState, MOWER } from '../vehicle/spec.ts';
import { SITES } from '../world/layout.ts';
import { siteDir, siteFrame, dot, SUN_DIR, type V3 } from '../core/sphere.ts';
import { PLANET_RADIUS } from '../core/constants.ts';

const sites = { oak: SITES.oak.dir, house: SITES.house.dir, clothesline: SITES.clothesline.dir, trees: [SITES.oak, SITES.apple, SITES.birchA, SITES.birchB, SITES.birchC, SITES.pineA, SITES.pineB, SITES.pineC, SITES.deadTree, SITES.thornA, SITES.thornB].map((s) => s.dir) };
interface Ctl { rpm: number; throttle: number; load: number; blade: number; cut: number; speed: number; gravel: number; soil: number; gust: number; elev: number; az: number; heading: number; fp: number; rough: number; tpDist: number; rain: number; puddle: number; drip: number; spray: number; exert: number }
const base: Ctl = { rpm: 0, throttle: 0, load: 0, blade: 0, cut: 0, speed: 0, gravel: 0, soil: 0, gust: 0.35, elev: 17, az: -40, heading: 74, fp: 1, rough: 0.4, tpDist: 4.5, rain: 0, puddle: 0, drip: 0, spray: 0, exert: 0 };
const makeFrame = (): AudioFrame => ({ state: createMowerState(), dt: 1 / 60, time: 0, listenerPos: new THREE.Vector3(), listenerForward: new THREE.Vector3(), listenerUp: new THREE.Vector3(), mowerPos: new THREE.Vector3(), mowerFwd: new THREE.Vector3(), mowerUp: new THREE.Vector3(), sunElevation: 0, gust: 0, cutting: 0, surface: { gravel: 0, soil: 0 }, firstPerson: true, sky: { rain: 0, puddle: 0, leaf: 0, drip: 0, calm: 1, spray: 0 }, self: { exertion: 0, flow: 0 } });

function pose(f: AudioFrame, c: Ctl, t: number, dt: number) {
  const s = f.state, dir = siteDir(c.elev, c.az), fr = siteFrame(dir, c.heading), v = (a: V3) => new THREE.Vector3(...a);
  f.dt = dt; f.time = t; s.rpm = c.rpm; s.throttle = c.throttle; s.load = c.load; s.bladeSpeed = c.blade; s.speed = c.speed; s.onGravel = c.gravel; f.cutting = c.cut; f.surface.gravel = c.gravel; f.surface.soil = c.soil; f.gust = c.gust; f.firstPerson = c.fp > 0.5;
  Object.assign(f.sky, { rain: c.rain, puddle: c.puddle, drip: c.drip, spray: c.spray, calm: c.rain > 0.05 ? 0 : 1 }); f.self.exertion = c.exert; f.self.flow = Math.sin(t * (1.45 + 2.4 * c.exert));
  const w = c.speed * c.rough; for (let i = 0; i < 4; i++) s.susp[i] = 0.012 * w * (Math.sin(t * (7.3 + i * 1.7) + i * 2) * 0.6 + Math.sin(t * (13.1 + i) + i)) * 0.5;
  f.mowerPos.copy(v(dir)).multiplyScalar(PLANET_RADIUS); f.mowerUp.copy(v(dir)); f.mowerFwd.copy(v(fr.back)).negate(); f.listenerForward.copy(f.mowerFwd); f.listenerUp.copy(f.mowerUp);
  if (f.firstPerson) f.listenerPos.copy(f.mowerPos).addScaledVector(f.mowerUp, MOWER.eye[1]).addScaledVector(f.mowerFwd, -MOWER.eye[2]);
  else f.listenerPos.copy(f.mowerPos).addScaledVector(f.mowerUp, 1.9).addScaledVector(f.mowerFwd, -c.tpDist);
  const l = f.listenerPos, d = Math.hypot(l.x, l.y, l.z); f.sunElevation = Math.asin(dot([l.x / d, l.y / d, l.z / d], SUN_DIR)) * 180 / Math.PI;
}

interface Scenario { dur: number; layers?: Layer[]; at(t: number, c: Ctl, s: Soundscape, once: (id: string) => boolean): void }
const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));
const gusty = (t: number) => 0.35 + 0.35 * Math.sin(t * 0.55) + 0.2 * Math.sin(t * 1.31 + 1) + 0.12 * Math.sin(t * 2.9);
const solo = (layer: Layer, set: Partial<Ctl>, dur = 12): Scenario => ({ dur, layers: [layer], at: (_t, c, s, once) => { Object.assign(c, set); if ((set.rpm ?? 0) > 0 && once('ign')) s.ignition(true); } });
const steps = (wet: number, soil: number, gravel: number, water: number, run = false): Scenario => ({ dur: 8, layers: ['self'], at(t, c, s, once) { c.exert = run ? Math.min(1, t / 6) : 0; const n = Math.floor(t * (run ? 2.7 : 1.85)); if (once('s' + n)) s.footstep({ side: (n % 2) as 0 | 1, strength: run ? 0.9 : 0.55, run, hard: run ? 0.6 : 0.2, water, gravel, soil, wet }); } });
const drive = { rpm: 3100, throttle: 0.9, load: 0.5, blade: 1, cut: 0.8, speed: 2.4 } satisfies Partial<Ctl>;
const SCENES: Record<string, Scenario> = {
  // whole-mix scenes
  startstop: { dur: 14, at(t, c, s, once) { c.gust = 0.3; if (t > 1 && once('on')) s.ignition(true); if (t > 9 && once('off')) s.ignition(false); c.rpm = t > 2.2 && t < 9 ? (t > 5 && t < 7.5 ? lerp(1200, 3200, (t - 5) * 1.5) : 1200) : 0; if (t >= 7.5 && t < 9) c.rpm = lerp(3200, 1200, (t - 7.5) * 1.2); c.throttle = t > 5 && t < 7.5 ? 1 : 0; } },
  idle: { dur: 16, at(t, c, s, once) { if (once('on')) s.ignition(true); c.rpm = 1200; c.gust = gusty(t); } },
  mowing: { dur: 20, at(t, c, s, once) { if (once('on')) s.ignition(true); Object.assign(c, drive); c.blade = lerp(0, 1, (t - 3) / 1.6); c.cut = t > 5 ? 0.6 + 0.35 * Math.sin(t * 0.9) : 0; c.load = 0.15 + 0.6 * c.cut; c.rpm = 3150 - 250 * c.load; c.gust = gusty(t); if (t > 14 && once('b')) s.bump(0.8); } },
  gravel: { dur: 12, at(t, c, s, once) { if (once('on')) s.ignition(true); Object.assign(c, drive, { blade: 0, cut: 0, load: 0.2, gravel: 1, rpm: 2600 }); c.speed = 1.4 + 0.8 * Math.sin(t * 0.6); } },
  third: { dur: 12, at(t, c, s, once) { if (once('on')) s.ignition(true); Object.assign(c, drive, { fp: 0 }); c.gust = gusty(t); } },
  parkedDay: { dur: 45, at(t, c) { c.elev = 30; c.az = 20; c.gust = gusty(t) * 0.8; } },
  parkedOak: { dur: 24, at(t, c) { c.elev = 9; c.az = 25; c.gust = gusty(t); } },
  dawn: { dur: 45, at(t, c) { c.elev = -9; c.az = 40; c.gust = gusty(t) * 0.5; } },
  parkedNight: { dur: 45, at(t, c) { c.elev = -45; c.az = 20; c.gust = gusty(t) * 0.5; } },
  porch: { dur: 24, layers: ['house', 'cloth'], at(t, c) { c.elev = 22; c.az = 3; c.gust = gusty(t); } },
  // weather and walking
  rainLight: { dur: 14, at(t, c) { c.rain = 0.3; c.drip = 0.5; c.gust = gusty(t); } }, rainHeavy: { dur: 14, at(t, c) { c.rain = 0.8; c.puddle = 0.7; c.drip = 1; c.gust = gusty(t); } }, rainOak: { dur: 12, at(t, c) { c.elev = 9; c.az = 25; c.rain = 0.6; c.drip = 1; c.gust = gusty(t); } },
  storm: { dur: 24, at(t, c, s, once) { c.rain = 1; c.puddle = 1; c.drip = 1; c.gust = 0.7 + 0.5 * Math.sin(t * 0.9); const d = new THREE.Vector3(1, 0, 0); if (t > 2 && once('a')) s.thunder({ dir: d, dist: 420, power: 0.8 }); if (t > 9 && once('b')) s.thunder({ dir: d, dist: 2300, power: 0.3 }); } },
  after: { dur: 14, at(t, c) { c.elev = 9; c.az = 25; c.drip = 0.9; c.puddle = 0.8; c.gust = gusty(t); } }, wetDrive: { dur: 12, at(t, c, s, once) { if (once('on')) s.ignition(true); Object.assign(c, drive, { rain: 0.6, spray: 0.7, drip: 1 }); c.gust = gusty(t); } },
  walkDry: steps(0, 0, 0, 0), walkWet: steps(1, 0, 0, 0), walkMud: steps(1, 1, 0, 0), walkGravel: steps(0, 0, 1, 0), walkPuddle: steps(1, 1, 0, 0.05), runDry: steps(0, 0, 0, 0, true), getOff: { dur: 5, layers: ['self'], at(t, _c, s, once) { for (const [a, w] of [[0.6, 'release'], [1, 'push'], [1.5, 'plate']] as const) if (t > a && once(w)) s.mount(w); if (t > 3 && once('sit')) s.mount('sit'); } },
  // single layers at their working point
  l_exhaust_idle: solo('exhaust', { rpm: 1200 }), l_exhaust_1800: solo('exhaust', { rpm: 1800, throttle: 0.4, speed: 1 }), l_exhaust_full: solo('exhaust', { ...drive }), l_engine_idle: solo('engine', { rpm: 1200 }), l_engine_full: solo('engine', { ...drive }),
  l_deck_free: solo('deck', { ...drive, cut: 0 }), l_deck_cut: solo('deck', { ...drive, cut: 1 }), l_gear_grass: solo('gear', { ...drive }), l_gear_gravel: solo('gear', { ...drive, gravel: 1 }), l_gear_soil: solo('gear', { ...drive, soil: 1 }),
  l_wind_calm: solo('wind', { gust: 0.2 }), l_wind_gust: solo('wind', { gust: 1.1 }), l_leaves: { dur: 14, layers: ['leaves'], at(t, c) { c.elev = 9; c.az = 25; c.gust = gusty(t); } }, l_pines: { dur: 14, layers: ['leaves'], at(t, c) { c.elev = -20; c.az = -66; c.gust = gusty(t); } },
  l_cloth: { dur: 14, layers: ['cloth'], at(t, c) { c.elev = 13; c.az = 12; c.gust = 0.3 + 0.8 * Math.max(0, Math.sin(t)); } }, l_house: { dur: 20, layers: ['house'], at(_t, c) { c.elev = 24; c.az = 4; c.gust = 0.75; } },
  l_birds: { dur: 40, layers: ['birds'], at(_t, c) { c.elev = 9; c.az = 20; } }, l_bee: { dur: 40, layers: ['bee'], at(_t, c) { c.elev = 40; c.az = 20; } }, l_insects_day: { dur: 20, layers: ['insects', 'choir'], at(_t, c) { c.elev = 45; c.az = 60; } }, l_insects_night: { dur: 20, layers: ['insects', 'choir'], at(_t, c) { c.elev = -45; c.az = 60; } },
  l_owl: { dur: 40, layers: ['birds'], at(_t, c) { c.elev = -45; c.az = 60; } },
  sweep: { dur: 16, layers: ['exhaust', 'engine'], at(t, c, s, once) { if (once('on')) s.ignition(true); c.rpm = lerp(1200, 3300, (t - 3) / 11); c.throttle = lerp(0, 1, (t - 3) / 11); c.load = 0.4 * c.throttle; } },
  g_shot: { dur: 7, at(t, c, s, once) { c.elev = 20; c.az = 80; if (t > 0.5 && once('a')) s.shot(false); [['boltUp', 0.95], ['boltBack', 1.1], ['case', 1.6], ['boltFwd', 1.45], ['boltDown', 1.62]].forEach(([n, w]) => { if (t > (w as number) && once('q' + n)) s.cue(n as string); }); if (t > 0.52 && once('r')) s.hit('ring', new THREE.Vector3(...siteDir(20, 98)).multiplyScalar(23.1), 1, 0.17); if (t > 4 && once('b')) { c.elev = 30; c.az = 10; s.shot(false); } } },
  g_foley: { dur: 18, layers: ['rifle'], at(t, _c, s, once) { ['draw', 'cloth', 'slide', 'grip', 'thumb', 'tap', 'trace', 'wipe', 'shake', 'catch', 'dry', 'boltUp', 'boltBack', 'boltFwd', 'boltDown', 'magClick', 'magOut', 'magIn', 'magSet', 'case'].forEach((n, i) => { if (t > 0.3 + i * 0.85 && once(n)) s.cue(n); }); } },
  g_hits: { dur: 21, layers: ['range'], at(t, c, s, once) { c.elev = 20; c.az = 80; ['ring', 'ring', 'thud', 'splinter', 'paper', 'glass', 'clay', 'bitsGlass', 'bitsClay', 'bitsWood', 'rise', 'fall', 'count', 'go', 'end', 'soil', 'stone', 'hay', 'water'].forEach((n, i) => { if (t > 0.3 + i * 1.05 && once(n + i)) s.hit(n, new THREE.Vector3(...siteDir(20, 97)).multiplyScalar(23), 1, i ? 0.085 : 0.17); }); } },
  orbit: { dur: 30, layers: ['leaves', 'cloth', 'house'], at(t, c) { c.elev = 14; c.az = -140 + t * 9; c.heading = 90; c.gust = 0.7; } },
};

async function render(name: string, seed = 11, hz = 60): Promise<{ sec: number; ms: number; pcm: string; updateUs: number }> {
  const sc = SCENES[name]!, sr = 48000, ctx = new OfflineAudioContext(2, Math.floor(sc.dur * sr), sr), snd = new Soundscape(sites, { context: ctx, seed });
  await snd.start(); if (snd.status !== 'running') throw new Error('soundscape failed'); snd.solo(sc.layers ?? null);
  const f = makeFrame(), c = { ...base }, done = new Set<string>(), once = (id: string) => !done.has(id) && (done.add(id), true); let t = 0, cpu = 0, n = 0; const dt = 1 / hz;
  const step = () => { sc.at(t, c, snd, once); pose(f, c, t, dt); const a = performance.now(); snd.update(f); cpu += performance.now() - a; n++; };
  step();
  const next = () => { t += dt; if (t < sc.dur - 0.02) void ctx.suspend(t).then(() => { step(); next(); void ctx.resume(); }); }; next();
  const a = performance.now(), buf = await ctx.startRendering(), ms = performance.now() - a;
  const L = buf.getChannelData(0), Rr = buf.getChannelData(1), out = new Float32Array(L.length * 2); for (let i = 0; i < L.length; i++) { out[2 * i] = L[i]!; out[2 * i + 1] = Rr[i]!; }
  const u8 = new Uint8Array(out.buffer); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return { sec: sc.dur, ms, pcm: btoa(s), updateUs: cpu / n * 1000 };
}
Object.assign(window, { __render: render, __scenes: Object.keys(SCENES), __ready: true });

// ---- manual bench -------------------------------------------------------------------------
const ui = document.getElementById('ui')!, snd = new Soundscape(sites), ctl = { ...base }, frame = makeFrame();
const button = (t: string, fn: () => void) => { const b = document.createElement('button'); b.textContent = t; b.onclick = fn; ui.append(b); };
let on = false, mute = false;
button('Start audio', () => void snd.start()); button('Ignition on/off', () => { on = !on; ctl.rpm = on ? 1200 : 0; snd.ignition(on); }); button('Bump', () => snd.bump(0.7)); button('Mute', () => { mute = !mute; snd.setMuted(mute); });
const range: Record<keyof Ctl, [number, number]> = { rpm: [0, 3300], throttle: [0, 1], load: [0, 1], blade: [0, 1], cut: [0, 1], speed: [0, 3.5], gravel: [0, 1], soil: [0, 1], gust: [0, 1.3], elev: [-89, 89], az: [-180, 180], heading: [-180, 180], fp: [0, 1], rough: [0, 1], tpDist: [2, 9], rain: [0, 1], puddle: [0, 1], drip: [0, 1], spray: [0, 1], exert: [0, 1] };
for (const key of Object.keys(range) as (keyof Ctl)[]) { const l = document.createElement('label'), i = document.createElement('input'), o = document.createElement('span'); i.type = 'range'; i.min = String(range[key][0]); i.max = String(range[key][1]); i.step = 'any'; i.value = String(ctl[key]); o.textContent = i.value; i.oninput = () => { ctl[key] = Number(i.value); o.textContent = Number(i.value).toFixed(2); }; l.append(key, i, o); ui.append(l); }
const fs = document.createElement('fieldset'); ui.append(fs); const picked = new Set<Layer>();
for (const l of LAYERS) { const lab = document.createElement('label'), i = document.createElement('input'); i.type = 'checkbox'; i.onchange = () => { if (i.checked) picked.add(l); else picked.delete(l); snd.solo(picked.size ? [...picked] : null); }; lab.append('solo ' + l, i); fs.append(lab); }
let last = performance.now(); const loop = (n: number) => { pose(frame, ctl, n / 1000, Math.min(0.1, (n - last) / 1000)); last = n; snd.update(frame); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
Object.assign(window, { __snd: snd, __ctl: ctl });
