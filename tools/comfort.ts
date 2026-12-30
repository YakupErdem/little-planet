/**
 * Checks every performance for arms a person could have: node tools/comfort.ts [clip ...] [--fix]
 * --fix nudges the keys (hands, reach, angle, sliding of the front hand) towards relaxed wrists while keeping what the eyes see, and prints them.
 */
import * as THREE from 'three/webgpu';
import * as C from '../src/rifle/clips.ts';
import { grips, place, bestPole, wrist } from '../src/rifle/hold.ts';
import type { Clip, Key, T3 } from '../src/rifle/motion.ts';
import { R_HAND, MIDDLE } from '../src/rifle/motion.ts';
import { createBodyPose } from '../src/player/pose.ts';
import { MOWER } from '../src/vehicle/spec.ts';
const D = Math.PI / 180, fix = process.argv.includes('--fix'), names = process.argv.slice(2).filter((x) => !x.startsWith('--')), all: Record<string, Clip> = { ...C.INSPECT, reload: C.reload, free: C.FREE };
const pose = createBodyPose(), rifle = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), o = new THREE.Vector3(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), sh = [0, 1].map(() => new THREE.Vector3()), t = new THREE.Vector3(), see = new THREE.Vector3(), out = [0, 0, 0, 0];
const shoulders = (tw: number) => { for (const i of [0, 1]) { const b = MOWER.shoulders[i as 0 | 1]; sh[i]!.set(b[0], b[1], b[2] - 0.5).applyAxisAngle(new THREE.Vector3(0, 1, 0), tw); sh[i]!.z += 0.5; if (i) sh[i]!.x *= -1; } };
type G = { L: string; R: string; slide: number };
/** Pain of a pose; fills `rep`. */
function pain(at: readonly number[], rot: readonly number[], piv: T3, g: G, rep: number[][] | null) {
  q.setFromEuler(e.set(rot[0]! * D, rot[1]! * D, rot[2]! * D, 'YXZ')); o.set(piv[0] / 1000, piv[1] / 1000, piv[2] / 1000).applyQuaternion(q); p.set(at[0]!, 1.33 + at[1]!, 0.4 + at[2]!).sub(o); rifle.compose(p, q, one); let c = 0;
  for (const i of [0, 1] as const) { const gr = (grips as Record<string, typeof grips.hold>)[i ? g.R : g.L]!, z = gr.p.z; if (!i) gr.p.z += g.slide / 1000; place(pose.hands[i], i, rifle, gr); gr.p.z = z; let s = 0.6; for (let k = 0; k < 4; k++) s = bestPole(sh[i]!, pose.hands[i], s, t); wrist(sh[i]!, pose.hands[i], s, out); if (rep) rep[i] = [...out]; const [r, sd, bd] = out as [number, number, number, number]; c += ((sd - 2) / 20) ** 2 + ((bd < 0 ? bd / 48 : bd / 45)) ** 2 + Math.max(0, Math.abs(sd) - 24) ** 2 * 0.03 + Math.max(0, Math.abs(bd) - 58) ** 2 * 0.012 + Math.max(0, r - 0.55) ** 2 * 9000 + Math.max(0, 0.3 - r) ** 2 * 900; } return c;
}
const seen = (at: readonly number[], rot: readonly number[], piv: T3, s: T3, w: THREE.Vector3) => { q.setFromEuler(e.set(rot[0]! * D, rot[1]! * D, rot[2]! * D, 'YXZ')); return w.set((s[0] - piv[0]) / 1000, (s[1] - piv[1]) / 1000, (s[2] - piv[2]) / 1000).applyQuaternion(q).add(t.set(at[0]!, at[1]!, at[2]!)); };
for (const [n, c] of Object.entries(all)) {
  if (names.length && !names.includes(n)) continue; console.log(`\n${n}`); const inspect = n !== 'reload'; let piv = R_HAND, sp = MIDDLE;
  c.keys.forEach((k: Key, i) => {
    piv = k.piv ?? piv; sp = k.see ?? sp; const T = n === 'free' ? 99 : k.t, cue = (h: string, d: string) => { let g = { to: d, slide: 0 }; for (const x of c.hands) if (x.hand === h && x.t + x.dur * 0.6 <= T) g = { to: x.to, slide: x.slide ?? 0 }; return g; }, l = cue('L', 'fore'), r = cue('R', 'hold'), g: G = { L: l.to, R: r.to, slide: l.to.startsWith('fore') ? k.slide ?? 0 : l.slide };
    const edge = i === 0 || i === c.keys.length - 1; shoulders(inspect && !(edge && n !== 'free') ? 0.14 : -0.36); const rep: number[][] = [[], []], c0 = pain(k.at, k.rot, piv, g, rep), txt = (r: number[][]) => r.map((v, s) => `${'LR'[s]} ${v[0]!.toFixed(2)} ${v[1]!.toFixed(0)}/${v[2]!.toFixed(0)}`).join('  ');
    let line = `t ${k.t.toFixed(2)} pain ${c0.toFixed(1).padStart(5)}  ${txt(rep)}  ${g.L}+${g.slide} ${g.R}`;
    if (fix && !(edge && n !== 'free')) {
      const s0 = seen(k.at, k.rot, piv, sp, new THREE.Vector3()).clone(), q0 = q.clone(); let x = [...k.at, ...k.rot, g.slide];
      const cost = (v: number[]) => { const s1 = seen(v, v.slice(3), piv, sp, see), dq = q.angleTo(q0) / D, dx = Math.hypot(s1.x - s0.x, s1.y - s0.y) / 0.028, dz = (s1.z - s0.z) / 0.05; return pain(v, v.slice(3), piv, { ...g, slide: v[6]! }, null) + (dx * dx + dz * dz) * 0.8 + (dq / 11) ** 2 + ((v[6]! - 0) / 60) ** 2 + Math.max(0, Math.abs(v[6]!) - 62) ** 2; };
      let best = cost(x), h = 1; const st = [0.03, 0.03, 0.03, 8, 8, 8, 20]; while (h > 0.04) { let hit = false; for (let j = 0; j < 7; j++) for (const d of [h, -h]) { const y = [...x]; y[j]! += d * st[j]!; const b = cost(y); if (b < best) { best = b; x = y; hit = true; } } if (!hit) h *= 0.6; }
      const c1 = pain(x, x.slice(3), piv, { ...g, slide: x[6]! }, rep); line += `\n      -> ${c1.toFixed(1).padStart(5)}  ${txt(rep)}  at [${x.slice(0, 3).map((v) => v.toFixed(3)).join(', ')}] rot [${x.slice(3, 6).map((v) => v.toFixed(0)).join(', ')}] slide ${x[6]!.toFixed(0)}`;
    } console.log(line);
  });
}
