/** Title screen, captions and the F3 read-out. Plain DOM; nothing here runs per frame except the stats text. */
import './style.css';
import type { PresetName } from '../core/quality.ts';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const KEYS = [['W A S D', 'drive, walk'], ['Mouse', 'look around'], ['F', 'climb off and on'], ['Shift', 'full throttle, run'], ['Space', 'brake, jump'], ['Ctrl', 'crouch'], ['E', 'blades'], ['L', 'headlights'], ['Tab', 'weather and light'], ['V', 'next weather'], ['T', 'next light'], ['C', 'change camera'], ['P', 'photo mode'], ['1', 'rifle in hand, on the back'], ['Left, right', 'shoot, aim'], ['R', 'reload'], ['G', 'look it over, hold to turn it'], ['B', 'lower it'], ['M', 'games at the range'], ['Backspace', 'back on its wheels'], ['H', 'hide all words'], ['F3', 'performance']] as const;
const QUALITY: [PresetName, string, string][] = [
  ['low', 'Low', 'For integrated graphics.'], ['medium', 'Medium', 'Lighter grass and shadows.'], ['high', 'High', 'The intended look at 1080p.'],
  ['ultra', 'Ultra', 'Denser meadow, sharper image. Wants a strong GPU.'], ['cinematic', 'Cinematic', 'For photographs. Not meant to run smoothly.'],
];

export class Interface {
  readonly root = el('div'); private veil = el('div', 'veil'); private load = el('div', 'loading'); private loadText = el('span'); private bar = el('i');
  private menu = el('section', 'menu'); private go = el('button', 'go', 'Start the engine'); private lead = el('p', '', 'One mower, one very small world. Drive far enough and the evening comes to you.'); private note = el('div', 'note'); private cap = el('div', 'caption'); private stats = el('pre', 'stats');
  private hintEl = el('div', 'hint'); private timer = 0; private queue: string[] = []; statsOn = false; captionsOn = true;
  onStart = () => {}; onQuality: (q: PresetName) => void = () => {}; onSound: (on: boolean) => void = () => {};

  constructor(quality: PresetName, sound: boolean) {
    this.root.id = 'ui'; this.load.append(this.loadText, this.bar); this.cap.setAttribute('role', 'status');
    const col = el('div', 'col'), dl = el('dl'); this.menu.setAttribute('aria-label', 'Little Planet');
    const row = (name: string, items: { label: string; hint: string; on: boolean; pick: () => void }[]) => {
      const dd = el('dd'), bs = items.map((it) => { const b = el('button', '', it.label); b.setAttribute('aria-pressed', String(it.on)); b.addEventListener('mouseenter', () => { this.note.textContent = it.hint; }); b.addEventListener('mouseleave', () => { this.note.textContent = ''; }); b.addEventListener('click', () => { bs.forEach((x) => x.setAttribute('aria-pressed', String(x === b))); it.pick(); }); return b; });
      dd.append(...bs); dl.append(el('dt', '', name), dd);
    };
    row('Picture', QUALITY.map(([id, label, hint]) => ({ label, hint: id === quality ? hint : `${hint} Reloads the meadow.`, on: id === quality, pick: () => { if (id !== quality) this.onQuality(id); } })));
    row('Sound', [{ label: 'On', hint: '', on: sound, pick: () => this.onSound(true) }, { label: 'Off', hint: '', on: !sound, pick: () => this.onSound(false) }]);
    col.append(el('h1', '', 'Little Planet'), this.lead, this.go, dl, this.note);
    const keys = el('div', 'keys'); for (const [k, v] of KEYS) keys.append(el('b', '', k), el('span', '', v));
    this.menu.append(col, keys); this.go.addEventListener('click', () => this.onStart());
    this.root.append(this.veil, this.menu, this.hintEl, this.cap, this.stats, this.load); document.body.append(this.root);
  }
  progress(label: string, k: number) { if (label) this.loadText.textContent = label; this.bar.style.transform = `scaleX(${k})`; }
  ready() { this.load.classList.add('gone'); this.veil.classList.add('gone'); this.openMenu(false); }
  openMenu(resume: boolean) { if (resume) { this.go.textContent = 'Carry on'; this.lead.textContent = 'The engine idles. Nothing here is in a hurry.'; } this.menu.classList.add('open'); this.cap.classList.remove('on'); clearTimeout(this.timer); this.queue.length = 0; this.go.focus({ preventScroll: true }); }
  closeMenu() { this.menu.classList.remove('open'); this.go.blur(); }
  /** Show a line for a moment; several lines play one after another. */
  say(...lines: string[]) { clearTimeout(this.timer); this.queue = lines; this.next(); }
  private next() { const l = this.queue.shift(); if (!l) { this.cap.classList.remove('on'); return; } this.cap.textContent = l; this.cap.classList.add('on'); this.timer = window.setTimeout(() => { this.cap.classList.remove('on'); this.timer = window.setTimeout(() => this.next(), 700); }, 1500 + l.length * 42); }
  /** A quiet standing line: what F would do here. Empty hides it. */
  hint(t: string) { if (t) this.hintEl.textContent = t; this.hintEl.classList.toggle('on', !!t); }
  toggleCaptions() { this.captionsOn = !this.captionsOn; this.root.classList.toggle('hidden', !this.captionsOn); }
  toggleStats() { this.statsOn = !this.statsOn; this.stats.classList.toggle('on', this.statsOn); }
  setStats(t: string) { this.stats.textContent = t; }
  fatal(msg: string) { this.load.remove(); this.root.append(el('div', 'fatal', msg)); }
}
