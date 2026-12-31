/** The few signs a shot needs: cartridges left, a dot to aim by, a brief tick for a hit, points that float off the target, and one line for the game. */
import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { Weapon } from '../rifle/Weapon.ts';
import type { Range, Score } from '../range/Range.ts';
const el = (cls: string, text = '') => { const e = document.createElement('div'); e.className = cls; if (text) e.textContent = text; return e; };
interface Tag { e: HTMLElement; at: Vector3; t: number }
export class ShotHud {
  private box = el('shot'); private rounds = el('rounds'); private pips: HTMLElement[] = []; private game = el('game'); private left = el('l'); private right = el('r'); private dot = el('dot'); private tags: Tag[] = []; private next = 0; private v = new Vector3(); private seen = 0; private tickT = 0; private cls = ''; private weapon: Weapon; private range: Range | null;
  constructor(root: HTMLElement, weapon: Weapon, range: Range | null) {
    this.weapon = weapon; this.range = range; for (let i = 0; i < weapon.capacity; i++) { const p = el('pip'); this.pips.push(p); this.rounds.append(p); } this.game.append(this.left, this.right); this.box.append(this.game, this.rounds, this.dot); for (let i = 0; i < 8; i++) { const e = el('pts'); this.box.append(e); this.tags.push({ e, at: new Vector3(), t: 9 }); }
    this.rounds.setAttribute('aria-label', 'cartridges'); root.append(this.box); this.state();
  }
  /** Something about the rifle or the game has changed. */
  state() { this.seen = 5; this.pips.forEach((p, i) => p.classList.toggle('out', i >= this.weapon.ammo)); const s = this.range?.status ?? null; this.game.classList.toggle('on', !!s); if (s) { this.left.textContent = s.left; this.right.textContent = s.right; } }
  score(s: Score) { const t = this.tags[this.next]!; this.next = (this.next + 1) % this.tags.length; t.e.textContent = s.text; t.e.classList.toggle('fine', s.fine); t.at.copy(s.at); t.t = 0; this.tickT = 0.16; }
  update(dt: number, cam: PerspectiveCamera, first: boolean) {
    const w = this.weapon, inHand = w.inHand && first, want = inHand && (w.aim > 0.5 || !!this.range?.here || (this.seen -= dt) > 0), dot = inHand && w.aim < 0.35 && !w.lowered && (w.state === 'idle' || w.state === 'walking' || w.state === 'crouching' || w.state === 'firing'); this.tickT -= dt;
    const c = `shot${want ? ' on' : ''}${dot ? ' aim' : ''}${this.tickT > 0 ? ' hit' : ''}`; if (c !== this.cls) this.box.className = this.cls = c;
    for (const t of this.tags) { if (t.t > 1.5) continue; t.t += dt; const k = t.t / 1.35, d = this.v.copy(t.at).sub(cam.position).length(), up = t.at.length(); this.v.copy(t.at).multiplyScalar((up + 0.1 + 0.022 * d * (1 - (1 - Math.min(1, k)) ** 3)) / up).project(cam); const on = this.v.z < 1 && k < 1; t.e.style.opacity = on ? String(Math.min(1, k * 9) * Math.min(1, (1 - k) * 2.6)) : '0'; if (on) t.e.style.transform = `translate(${((this.v.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((0.5 - this.v.y * 0.5) * innerHeight).toFixed(1)}px) translate(-50%, -100%)`; }
  }
}
