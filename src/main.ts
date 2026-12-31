/** Page entry: wires the app, the interface, the controls and the sound together. */
import { Vector3 } from 'three/webgpu';
import { App } from './App.ts';
import { PRESETS, type PresetName } from './core/quality.ts';
import type { Action } from './core/Input.ts';
import { Interface } from './ui/Interface.ts';
import { WeatherPanel } from './ui/WeatherPanel.ts';
import { ShotHud } from './ui/ShotHud.ts';
import { PRESET_NAMES, SOLAR_NAMES } from './weather/WeatherManager.ts';

const q = new URLSearchParams(location.search), store = { get: (k: string) => { try { return localStorage.getItem(`little-planet:${k}`); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(`little-planet:${k}`, v); } catch { /* private window */ } } };
const pick = q.get('q') ?? store.get('quality') ?? ('gpu' in navigator ? 'high' : 'medium'), preset = (pick in PRESETS ? pick : 'high') as PresetName;
let sound = store.get('sound') !== 'off', playing = false;
const ui = new Interface(preset, sound), app = new App(document.getElementById('stage')!, preset);
const panel = new WeatherPanel(ui.root, app, store); Object.assign(window, { __app: app, __ui: ui, __panel: panel });

const CAMERA = { first: 'In the seat', third: 'Following behind', orbit: 'Watching from the meadow' } as const;
function resume() {
  const again = playing; playing = true; ui.closeMenu(); app.attract = false; app.input.enabled = true;
  if (!again) app.rig.set({ mode: 'first', yaw: 0, pitch: -13 });
  void app.audio?.start().then(() => app.audio?.setMuted(!sound)); app.audio?.ignition(app.physics.engineOn); app.renderer.domElement.focus();
  void Promise.resolve(app.renderer.domElement.requestPointerLock?.()).catch(() => {});
  if (!again) ui.say('W to roll forward, mouse to look around', 'E lowers the blades', 'Follow the ruts and the light will change');
}
function pause() { if (!playing || app.attract) return; panel.close(); app.attract = true; app.input.enabled = false; if (document.pointerLockElement) document.exitPointerLock(); ui.openMenu(true); }
const look = new Vector3(); let walked = false, shown = false;
const act: Record<Action, () => void> = {
  camera: () => { if (app.rig.photo) return; app.rig.cycle(); ui.say(CAMERA[app.rig.mode]); },
  blades: () => { if (!app.world.walker.seated) return; const s = app.physics.state; s.bladesOn = !s.bladesOn; ui.say(s.bladesOn ? 'Blades down' : 'Blades up'); },
  lights: () => { const s = app.physics.state; s.headlights = !s.headlights; ui.say(s.headlights ? 'Headlights on' : 'Headlights off'); },
  photo: () => { ui.say(app.rig.togglePhoto() ? 'Photo mode. WASD and Space to move, wheel to zoom, P to return' : CAMERA[app.rig.mode]); },
  equip: () => { const w = app.world.weapon; if (!w || app.rig.photo) return; if (!app.world.walker.onFoot) { ui.say('Climb off the mower first'); return; } w.toggle(); if (w.out > 0 && !shown) { shown = true; ui.say('Left button shoots, right button aims, R reloads', 'G to look it over, hold G to turn it yourself', 'B lowers it, 1 puts it away'); } },
  reload: () => app.world.weapon?.reload(), inspect: () => app.world.weapon?.inspect(), lower: () => app.world.weapon?.lower(), mode: () => { const r = app.world.range, w = app.world.weapon; if (!r || app.rig.photo) return; if (!r.here) { ui.say("The games are played at the old range. Follow the trail behind the woodpile"); return; } if (w && w.out <= 0) w.drawIt(); r.next(); },
  reset: () => { if (!app.world.walker.seated) return; app.physics.recover(); ui.say('Back on its wheels'); },
  mount: () => { if (app.rig.photo) return; const r = app.mount(); if (r === 'blocked') ui.say('No room to step down here'); else if (r === 'far') ui.say('The mower is too far away'); else if (r === 'off' && !walked) { walked = true; ui.say('WASD to walk, Shift to run', 'Space jumps, Ctrl crouches', 'F beside the mower to climb back on'); } },
  weather: () => { ui.say(PRESET_NAMES[app.weather.next()]); },
  sun: () => { app.camera.getWorldDirection(look); ui.say(SOLAR_NAMES[app.weather.nextSolar(app.camera.position, look)]); },
  panel: () => { if (panel.open) { panel.close(); void Promise.resolve(app.renderer.domElement.requestPointerLock?.()).catch(() => {}); } else if (!app.rig.photo) { panel.show(); if (document.pointerLockElement) document.exitPointerLock(); } },
  hud: () => ui.toggleCaptions(), stats: () => ui.toggleStats(), menu: pause,
};
app.input.onAction = (a) => act[a](); app.input.onRelease = (c) => { if (c === 'KeyG') { app.gHeld = -1; app.world.weapon?.hold(false); } };
app.input.onButton = (b, down) => { const w = app.world?.weapon; if (!w || app.rig.photo) return; if (b === 2) w.setAim(down); else if (b === 0 && down) w.fire(); };
// Escape releases the pointer without a key event, so losing the lock also means "pause"
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) panel.close(); else if (document.hasFocus() && !panel.open) pause(); });
ui.onStart = resume;
ui.onSound = (on) => { sound = on; store.set('sound', on ? 'on' : 'off'); app.audio?.setMuted(!on); };
ui.onQuality = (p) => { store.set('quality', p); const u = new URL(location.href); u.searchParams.delete('q'); location.href = u.href; };

let statT = 0, hintT = 0, hud: ShotHud | null = null;
app.onFrame = (dt) => {
  hud?.update(dt, app.camera, app.rig.mode === 'first' && !app.rig.photo && !app.attract);
  if ((hintT += dt) > 0.2) { hintT = 0; const w = app.world.walker, g = app.world.weapon, busy = !!g && (g.state === 'inspecting' || g.free || g.aim > 0.3), r = w.onFoot && !busy && !app.attract && !app.rig.photo ? w.canEnter(app.physics) : 0; ui.hint(r !== 0 ? 'F to climb on' : ''); panel.refresh(); }
  if (!ui.statsOn || (statT += dt) < 0.25) return; statT = 0; const p = app.perf, r = app.renderer.domElement, s = app.scale;
  ui.setStats([`${p.fps.toFixed(0).padStart(4)} fps   ${p.frameMs.toFixed(1)} ms`, `cpu  ${p.cpu.toFixed(1)} ms   gpu ${p.gpu ? `${p.gpu.toFixed(1)} ms` : 'add ?perf'}`, `${r.width}x${r.height} from ${Math.round(r.width * s)}x${Math.round(r.height * s)}`,
    `${p.draws} draws   ${(p.tris / 1e6).toFixed(2)} M triangles`, `${(app.grass.visibleBlades / 1e3).toFixed(0)}k blades of ${(app.grass.totalBlades / 1e6).toFixed(1)} M`, `${app.quality.name}   ${app.backend}`].join('\n'));
};
app.renderer.onDeviceLost = (i) => { console.error('graphics device lost:', i.message); app.renderer.setAnimationLoop(null); ui.fatal('The browser dropped its connection to the graphics card. Reload the page to carry on.'); };
/** The rifle and the range report to the page, the page remembers the best scores. */
function wireRange() {
  const w = app.world.weapon, r = app.world.range; if (!w) return; hud = new ShotHud(ui.root, w, r); w.onAmmo = () => hud!.state(); w.onGuard = () => ui.say('Not toward the cat'); if (!r) return;
  r.difficulty = Number(store.get('difficulty') ?? 1); r.slowMotion = store.get('slowmo') !== 'off'; try { r.bests = JSON.parse(store.get('bests') ?? '{}') as typeof r.bests; } catch { r.bests = {}; } r.board();
  r.onBest = () => store.set('bests', JSON.stringify(r.bests)); r.onSay = (t) => ui.say(t); r.onScore = (s) => hud!.score(s); let welcomed = false; r.onState = () => { w.blocked = r.blocked; hud!.state(); if (r.here && !welcomed && playing) { welcomed = true; ui.say('An old shooting range', 'M for a game, or just stay a while'); } };
}
try { await app.init((l, k) => ui.progress(l, k)); wireRange(); ui.ready(); Object.assign(window, { __ready: true }); }
catch (e) { console.error(e); ui.fatal('This browser could not start the renderer. Little Planet needs WebGPU or WebGL 2; a current Chrome, Edge or Safari will do.'); }
