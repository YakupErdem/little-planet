/** Keyboard and pointer state. Discrete actions are delivered as events, axes are polled. */
export type Action = 'camera' | 'blades' | 'lights' | 'photo' | 'reset' | 'hud' | 'stats' | 'menu' | 'mount' | 'weather' | 'sun' | 'panel' | 'equip' | 'reload' | 'inspect' | 'lower' | 'mode';
const KEYS: Record<string, Action> = { KeyC: 'camera', KeyE: 'blades', KeyF: 'mount', KeyL: 'lights', KeyV: 'weather', KeyT: 'sun', Tab: 'panel', KeyP: 'photo', Backspace: 'reset', Digit1: 'equip', Numpad1: 'equip', KeyR: 'reload', KeyG: 'inspect', KeyB: 'lower', KeyM: 'mode', KeyH: 'hud', F3: 'stats', Escape: 'menu' };
export class Input {
  private down = new Set<string>(); dx = 0; dy = 0; wheel = 0; onAction: (a: Action) => void = () => {}; onRelease: (code: string) => void = () => {}; /** a mouse button went down or up while playing: 0 left, 2 right */ onButton: (b: number, down: boolean) => void = () => {}; enabled = false; private dragging = false;
  constructor(el: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (e.metaKey) return; const field = (e.target as HTMLElement | null)?.tagName === 'INPUT';
      // crouching is Ctrl, so while it is held no letter may reach the browser as a shortcut
      if (e.code === 'F3' || (this.enabled && (e.code === 'Tab' || (!field && (e.code === 'Space' || e.code.startsWith('Arrow'))) || (e.ctrlKey && e.code !== 'KeyR')))) e.preventDefault();
      if (e.repeat) return; this.down.add(e.code);
      const a = KEYS[e.code]; if (a && (this.enabled || a === 'stats')) this.onAction(a);
    });
    addEventListener('keyup', (e) => { this.down.delete(e.code); this.onRelease(e.code); }); addEventListener('blur', () => { this.down.clear(); this.onRelease('KeyG'); this.onButton(2, false); }); addEventListener('contextmenu', (e) => { if (this.enabled) e.preventDefault(); });
    // Ctrl + W cannot be intercepted on Windows and Linux: ask before the page goes
    addEventListener('beforeunload', (e) => { if (this.enabled && this.key('ControlLeft', 'ControlRight')) e.preventDefault(); });
    el.addEventListener('mousedown', (e) => { if (this.enabled && document.pointerLockElement === el) this.onButton(e.button, true); }); addEventListener('mouseup', (e) => this.onButton(e.button, false));
    el.addEventListener('pointerdown', () => { this.dragging = true; if (this.enabled && document.pointerLockElement !== el) void Promise.resolve(el.requestPointerLock?.()).catch(() => {}); });
    addEventListener('pointerup', () => { this.dragging = false; });
    addEventListener('pointermove', (e) => { if (document.pointerLockElement === el || this.dragging) { this.dx += e.movementX; this.dy += e.movementY; } });
    addEventListener('wheel', (e) => { this.wheel += e.deltaY; }, { passive: true });
  }
  key(...c: string[]) { return c.some((k) => this.down.has(k)); }
  axis(neg: string[], pos: string[]) { return (this.key(...pos) ? 1 : 0) - (this.key(...neg) ? 1 : 0); }
  endFrame() { this.dx = this.dy = this.wheel = 0; }
}
