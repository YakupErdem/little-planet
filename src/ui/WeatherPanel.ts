/** Weather and light by hand. Lives behind Tab, reads and writes the WeatherManager only. The world keeps running underneath, and the keys keep driving. */
import { Vector3 } from 'three/webgpu';
import type { App } from '../App.ts';
import { PRESET_NAMES, PRESETS, SOLARS, type Solar } from '../weather/WeatherManager.ts';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const LIGHT: Record<Solar, string> = { home: 'As it was', noon: 'High sun', golden: 'Golden hour', sunset: 'Sunset', blue: 'Blue hour', night: 'Moonlight', sunrise: 'Sunrise' };
interface Slider { input: HTMLInputElement; out: HTMLElement; get: () => number; text: (v: number) => string; held: boolean }
const pct = (v: number) => `${Math.round(v * 100)}`, wrap = (a: number) => ((a % 360) + 360) % 360;

export class WeatherPanel {
  open = false; private rangeButtons: HTMLButtonElement[] = [];
  private root = el('aside', 'weather'); private app: App; private sliders: Slider[] = []; private look = new Vector3(); private presetButtons: HTMLButtonElement[] = []; private solarButtons: HTMLButtonElement[] = []; private toggles: { b: HTMLButtonElement; get: () => boolean }[] = [];
  constructor(ui: HTMLElement, app: App, store: { get(k: string): string | null; set(k: string, v: string): void }) {
    this.app = app; const w = app.weather, pos = app.camera.position, r = this.root; r.setAttribute('aria-label', 'Weather and light'); r.inert = true;
    w.reducedFlashing = (store.get('flashing') ?? (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'soft' : 'full')) === 'soft'; const span = Number(store.get('span')); if (span >= 3 && span <= 180) w.duration = span;
    const choices = (title: string, names: string[], pick: (i: number) => void) => { const box = el('div', 'pick'), bs = names.map((n, i) => { const b = el('button', '', n); b.addEventListener('click', () => { pick(i); b.blur(); this.refresh(); }); return b; }); box.append(...bs); r.append(el('h2', '', title), box); return bs; };
    const slider = (label: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void, text: (v: number) => string) => {
      const l = el('label'), input = el('input'), out = el('output'); input.type = 'range'; input.min = String(min); input.max = String(max); input.step = String(step); const s: Slider = { input, out, get, text, held: false };
      input.addEventListener('pointerdown', () => { s.held = true; }); addEventListener('pointerup', () => { s.held = false; }); input.addEventListener('change', () => { s.held = false; input.blur(); });
      input.addEventListener('input', () => { const v = Number(input.value); set(v); this.paint(s, v); }); l.append(el('span', '', label), input, out); r.append(l); this.sliders.push(s);
    };
    const toggle = (label: string, get: () => boolean, set: (v: boolean) => void) => { const b = el('button', 'toggle', label); b.addEventListener('click', () => { set(!get()); b.blur(); this.refresh(); }); this.toggles.push({ b, get }); return b; };
    this.presetButtons = choices('Weather', PRESETS.map((p) => PRESET_NAMES[p]), (i) => { w.auto = false; w.set(PRESETS[i]!); });
    slider('Clouds', 0, 1, 0.01, () => w.goal.clouds, (v) => w.tune('clouds', v), pct); slider('Rain', 0, 1, 0.01, () => w.goal.rain, (v) => w.tune('rain', v), pct); slider('Wind', 0, 1, 0.01, () => w.goal.wind, (v) => w.tune('wind', v), pct); slider('Fog', 0, 1, 0.01, () => w.goal.fog, (v) => w.tune('fog', v), pct); slider('Wetness', 0, 1, 0.01, () => w.wetness, (v) => w.setWetness(v), pct);
    this.solarButtons = choices('Light', SOLARS.map((s) => LIGHT[s]), (i) => { app.camera.getWorldDirection(this.look); w.setSolar(SOLARS[i]!, pos, this.look); });
    slider('Sun height', -60, 88, 0.5, () => w.sunAt(pos).elev, (v) => w.tuneSun(pos, v, w.sunAt(pos).az), (v) => `${Math.round(v)}\u00b0`); slider('Sun bearing', 0, 360, 1, () => wrap(w.sunAt(pos).az), (v) => w.tuneSun(pos, w.sunAt(pos).elev, v), (v) => `${Math.round(v)}\u00b0`);
    r.append(el('h2', '', 'Change')); slider('Takes', 3, 180, 1, () => w.duration, (v) => { w.duration = v; store.set('span', String(v)); }, (v) => `${Math.round(v)} s`);
    const box = el('div', 'pick'); box.append(toggle('Weather moves on by itself', () => w.auto, (v) => { w.auto = v; }), toggle('Softer lightning', () => w.reducedFlashing, (v) => { w.reducedFlashing = v; store.set('flashing', v ? 'soft' : 'full'); })); r.append(box);
    const D = ['Gentle', 'Steady', 'Brisk'], set = (i: number) => { store.set('difficulty', String(i)); if (app.world?.range) app.world.range.difficulty = i; }; this.rangeButtons = choices('The range', D, set);
    const more = el('div', 'pick'); more.append(toggle('Time slows for a fine hit', () => store.get('slowmo') !== 'off', (v) => { store.set('slowmo', v ? 'on' : 'off'); if (app.world?.range) app.world.range.slowMotion = v; })); r.append(more);
    ui.append(r);
  }
  show() { this.open = true; this.root.inert = false; this.root.classList.add('open'); this.refresh(true); }
  close() { if (!this.open) return; this.open = false; this.root.inert = true; this.root.classList.remove('open'); if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); }
  private paint(s: Slider, v: number) { const a = Number(s.input.min), b = Number(s.input.max); s.out.textContent = s.text(v); s.input.style.setProperty('--k', `${((v - a) / (b - a)) * 100}%`); }
  /** Follows the weather while nobody holds a slider. */
  refresh(force = false) {
    if (!this.open && !force) return; const w = this.app.weather;
    { const d = this.app.world?.range?.difficulty ?? 1; this.rangeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(d === i))); }
    this.presetButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(w.preset === PRESETS[i]))); this.solarButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(w.solar === SOLARS[i]))); for (const t of this.toggles) t.b.setAttribute('aria-pressed', String(t.get()));
    for (const s of this.sliders) if (!s.held) { const v = s.get(); s.input.value = String(v); this.paint(s, v); }
  }
}
