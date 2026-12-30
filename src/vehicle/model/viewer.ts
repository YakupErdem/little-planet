/** Viewer wrapper: gives the mower a plausible static state. `?pose=drive|night` picks a pose; `window.__mower` exposes the state. */
import type { Asset } from '../../core/asset.ts';
import { createMowerState } from '../spec.ts';
import { createMower } from './index.ts';
export function createMowerPreview(): Asset {
  const t0 = performance.now(), m = createMower(), s = createMowerState(); console.info('mower build ms', Math.round(performance.now() - t0));
  Object.assign(window, { __mower: s, __mowerAsset: m });
  const k = { v: false }; s.rpm = 0; if (location.search.includes('pose=turn')) Object.assign(s, { wheelTurn: 1.9, steer: 0.62, susp: [0.045, -0.035, 0.01, 0], brake: 1, rpm: 2400, speed: 1.8, roll: -0.03 }); for (let i = 0; i < 60; i++) m.apply(s, 0.05);
  return { ...m, update: (f) => { const night = f.sunElevation < -20; if (night !== k.v) { k.v = night; s.headlights = night; } m.apply(s, f.dt); } };
}
