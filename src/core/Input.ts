/** Keyboard and pointer state. Discrete actions are delivered as events, axes are polled. */
export type Action = 'camera' | 'blades' | 'lights' | 'photo' | 'reset' | 'hud' | 'stats' | 'menu';
const KEYS: Record<string, Action> = { KeyC: 'camera', KeyE: 'blades', KeyF: 'lights', KeyP: 'photo', KeyR: 'reset', KeyH: 'hud', F3: 'stats', Escape: 'menu' };
export class Input {
  private down = new Set<string>(); dx = 0; dy = 0; wheel = 0; onAction: (a: Action) => void = () => {}; enabled = false; private dragging = false;
  constructor(el: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (e.code === 'F3' || (this.enabled && (e.code === 'Space' || e.code.startsWith('Arrow')))) e.preventDefault();
      if (e.repeat || e.metaKey || e.ctrlKey) return; this.down.add(e.code);
      const a = KEYS[e.code]; if (a && (this.enabled || a === 'stats')) this.onAction(a);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code)); addEventListener('blur', () => this.down.clear());
    el.addEventListener('pointerdown', () => { this.dragging = true; if (this.enabled && document.pointerLockElement !== el) void Promise.resolve(el.requestPointerLock?.()).catch(() => {}); });
    addEventListener('pointerup', () => { this.dragging = false; });
    addEventListener('pointermove', (e) => { if (document.pointerLockElement === el || this.dragging) { this.dx += e.movementX; this.dy += e.movementY; } });
    addEventListener('wheel', (e) => { this.wheel += e.deltaY; }, { passive: true });
  }
  key(...c: string[]) { return c.some((k) => this.down.has(k)); }
  axis(neg: string[], pos: string[]) { return (this.key(...pos) ? 1 : 0) - (this.key(...neg) ? 1 : 0); }
  endFrame() { this.dx = this.dy = this.wheel = 0; }
}
