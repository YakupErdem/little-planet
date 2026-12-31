/** The shooting range at work: what the targets do, what a shot hits, and the five quiet games one can play here. */
import * as THREE from 'three/webgpu';
import { PLANET_RADIUS as R } from '../core/constants.ts';
import { terrainHeight } from '../core/baked.ts';
import { U } from '../core/uniforms.ts';
import { gustAt } from '../core/wind.ts';
import { rangeDir, rangeXY } from '../world/layout.ts';
import type { V3 } from '../core/sphere.ts';
import { buildRange, type Kind, type RangeParts, type Solid, type Stuff, type TargetDef } from './build.ts';
import { Marks, MARK } from './Marks.ts';
import { createRangeMaterial } from './material.ts';
import { Print } from './print.ts';

export type Mode = 'free' | 'time' | 'precision' | 'reaction' | 'combo';
export const MODES: Record<Mode, { name: string; note: string }> = {
  free: { name: 'Free practice', note: 'As long as you like' }, time: { name: 'Time trial', note: 'Sixty seconds, anything that stands' }, precision: { name: 'Precision', note: 'Ten shots, paper only' },
  reaction: { name: 'Reaction', note: 'They come up quicker and quicker. Three may get away' }, combo: { name: 'Combo', note: 'Every hit in a row is worth more. Three misses end it' },
};
const ORDER = Object.keys(MODES) as Mode[], V = () => new THREE.Vector3(), M = () => new THREE.Matrix4(), clamp = THREE.MathUtils.clamp;
export interface Hit { t: number; p: THREE.Vector3; n: THREE.Vector3; stuff: Stuff; target: number; bone: number; lp: THREE.Vector3; ln: THREE.Vector3 }
export interface Score { points: number; at: THREE.Vector3; kind: Kind; text: string; fine: boolean }
interface Shard { p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; w: THREE.Vector3; rest: boolean; ticks: number }
interface Live { def: TargetDef; inv: THREE.Matrix4; cur: THREE.Matrix4; curInv: THREE.Matrix4; bones: number[]; a: number; v: number; tw: number; tv: number; up: boolean; wait: number; whole: boolean; grow: number; flying: number; shards: Shard[]; near: Solid[]; u: number; du: number; want: number; pat: number; phase: number; still: boolean; seen: number }
export type RangeSound = 'ring' | 'thud' | 'paper' | 'shatter' | 'bits' | 'rise' | 'fall' | 'rail' | 'count' | 'go' | 'end' | 'splinter';

export class Range {
  readonly object = new THREE.Group(); readonly parts: RangeParts; readonly marks: Marks; readonly print = new Print();
  private bones: THREE.Bone[] = []; private live: Live[] = []; private m = M(); private m2 = M(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private a = V(); private b = V(); private c = V(); private d = V(); private one = new THREE.Vector3(1, 1, 1); private s = V();
  // ---- the game ----
  mode: Mode = 'free'; phase: 'idle' | 'count' | 'run' | 'done' = 'idle'; score = 0; shots = 0; hits = 0; combo = 0; best = 0; time = 0; left = 0; misses = 0; bests: Partial<Record<Mode, number>> = {}; /** 0 gentle, 1 steady, 2 brisk */ difficulty = 1; slowMotion = true;
  /** speed of the world, below 1 for a moment after a special hit */ slow = 1; private slowT = 0;
  /** 0..1: the player is at the range */ here = false; private count = 0; private tick = 0; private last = 0; private doneT = 0; private nextPop = 1; private order: number[] = [];
  onScore: (s: Score) => void = () => {}; onState: () => void = () => {}; onSay: (t: string) => void = () => {}; onSound: (k: RangeSound, at: THREE.Vector3, stuff: Stuff, strength: number) => void = () => {}; onBest: (m: Mode, v: number) => void = () => {}; onBits: (at: THREE.Vector3, stuff: Stuff) => void = () => {};

  constructor() {
    const P = this.parts = buildRange(); this.object.name = 'range'; this.bones = P.offsets.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; this.object.add(b); return b; });
    const sk = new THREE.Skeleton(this.bones, this.bones.map(() => M())), mesh = new THREE.SkinnedMesh(P.geometry, createRangeMaterial(this.print.texture)); mesh.name = 'range'; mesh.bind(sk, M()); mesh.castShadow = mesh.receiveShadow = true; mesh.boundingSphere = new THREE.Sphere(P.centre.clone(), 10.5); mesh.boundingBox = new THREE.Box3().setFromCenterAndSize(P.centre, new THREE.Vector3(18, 18, 18)); this.object.add(mesh);
    this.marks = new Marks(sk, P.offsets); this.marks.mesh.boundingBox = mesh.boundingBox; this.marks.mesh.boundingSphere = mesh.boundingSphere; this.object.add(this.marks.mesh);
    for (const def of P.targets) {
      const n = def.kind === 'breakable' ? def.shards.length : 1, at = V().setFromMatrixPosition(def.base), l: Live = { def, inv: def.base.clone().invert(), cur: def.base.clone(), curInv: def.base.clone().invert(), bones: Array.from({ length: n }, (_, i) => def.bone + i), a: 0, v: 0, tw: 0, tv: 0, up: def.kind !== 'popup', wait: Math.random() * 3, whole: true, grow: 1, flying: 0, near: [], u: (Math.random() - 0.5) * def.track, du: 0, want: 1, pat: 0, phase: Math.random() * 9, still: false, seen: 0, shards: def.shards.map((s) => ({ p: s.c.clone(), v: V(), q: new THREE.Quaternion(), w: V(), rest: true, ticks: 0 })) };
      if (def.kind === 'popup') l.a = 1; if (def.kind === 'breakable') l.near = P.solids.filter((s) => this.a.copy(s.lo).add(s.hi).multiplyScalar(0.5).applyMatrix4(s.m).distanceTo(at) < 0.4 + this.b.copy(s.hi).sub(s.lo).length() * 0.5); this.live.push(l); this.place(l);
    }
    this.board();
  }
  /** Bone matrix = where the part is, less the offset that keeps textures of neighbouring parts apart. */
  private set(i: number, m: THREE.Matrix4) { const b = this.bones[i]!, o = this.parts.offsets[i]!; b.matrix.copy(m).multiply(this.m2.makeTranslation(-o.x, -o.y, -o.z)); b.matrixWorldNeedsUpdate = true; }
  private place(l: Live) {
    const d = l.def, m = l.cur;
    if (d.kind === 'metal') m.copy(d.base).multiply(this.m.makeRotationFromEuler(this.e.set(l.a, l.tw, 0, 'XYZ')));
    else if (d.kind === 'popup') m.copy(d.base).multiply(this.m.makeRotationX(-1.52 * l.a));
    else if (d.kind === 'moving') {
      const R0 = 0.095; m.copy(d.base).multiply(this.m.makeTranslation(l.u, 0, 0)); this.set(d.pulley[0]!, m); for (const k of [1, 3]) this.set(d.pulley[k]!, this.c0.copy(d.base).multiply(this.m.makeTranslation(d.pulley[k + 1]!, -0.03, 0)).multiply(this.m.makeRotationZ(-l.u / R0)));
      m.multiply(this.m.makeTranslation(0, 0.04, 0)).multiply(this.m.makeRotationX(-1.5 * l.a)).multiply(this.m.makeRotationZ(-l.tw));
    } else if (d.kind === 'breakable') {
      if (l.whole) { const k = l.grow; m.copy(d.base); if (k < 1) m.multiply(this.m.makeScale(k, k, k)); for (const b of l.bones) this.set(b, m); return; }
      l.shards.forEach((s, i) => { const c = d.shards[i]!.c; this.set(l.bones[i]!, this.c0.compose(s.p, s.q, this.s.setScalar(Math.max(1e-4, l.grow))).multiply(this.m.makeTranslation(-c.x, -c.y, -c.z))); }); return;
    }
    l.curInv.copy(m).invert(); this.set(d.bone, m);
  }
  private c0 = M();

  // ==================================== what a shot meets ====================================
  private ro = V(); private rd = V(); private best0: Hit = { t: 1e9, p: V(), n: V(), stuff: 'soil', target: -1, bone: 0, lp: V(), ln: V() };
  cast(from: THREE.Vector3, dir: THREE.Vector3): Hit | null {
    const H = this.best0, o = this.ro, r = this.rd; H.t = 60; H.target = -1; H.bone = 0; let any = false;
    const take = (t: number, stuff: Stuff, i: number, nx: number, ny: number, nz: number) => { H.t = t; H.stuff = stuff; H.target = i; H.bone = i < 0 ? 0 : this.live[i]!.def.bone; H.lp.copy(o).addScaledVector(r, t); H.ln.set(nx, ny, nz); any = true; };
    this.live.forEach((l, i) => {
      if (l.def.kind === 'breakable' ? !l.whole || l.grow < 0.9 : l.def.kind !== 'metal' && l.def.kind !== 'paper' && l.a > 0.75) return; const inv = l.def.kind === 'breakable' ? l.inv : l.curInv; o.copy(from).applyMatrix4(inv); r.copy(dir).transformDirection(inv); const s = l.def.shape;
      if (s.k === 'cyl') { const A = r.x * r.x + r.z * r.z, B = o.x * r.x + o.z * r.z, C = o.x * o.x + o.z * o.z - s.r * s.r, D = B * B - A * C; if (D < 0) return; const t = (-B - Math.sqrt(D)) / A, y = o.y + r.y * t; if (t > 0 && t < H.t && y > 0 && y < s.h) take(t, l.def.stuff, i, o.x + r.x * t, 0, o.z + r.z * t); return; }
      if (s.k === 'box' && l.def.kind !== 'paper') { const t = slab(o, r, this.a.set(-s.x, 0, -s.z), this.b.set(s.x, s.y, s.z), this.c); if (t > 0 && t < H.t) take(t, l.def.stuff, i, this.c.x, this.c.y, this.c.z); return; }
      const t = -o.z / r.z; if (!(t > 0) || t >= H.t) return; const x = o.x + r.x * t, y = o.y + r.y * t; if (s.k === 'disc' ? Math.hypot(x, y - s.y) > s.r : s.k === 'box' ? Math.abs(x) > s.x || Math.abs(y) > s.y : !inside(s.p, x, y)) return; take(t, l.def.stuff, i, 0, 0, -Math.sign(r.z));
    });
    for (const s of this.parts.solids) { o.copy(from).applyMatrix4(s.inv); r.copy(dir).transformDirection(s.inv); const t = slab(o, r, s.lo, s.hi, this.c); if (t > 0.05 && t < H.t - (H.target >= 0 && this.live[H.target]!.def.kind === 'paper' ? 0.035 : 0)) { take(t, s.stuff, -1, 0, 0, 0); H.lp.copy(from).addScaledVector(dir, t); H.ln.copy(this.c).transformDirection(s.m); } }
    if (!any) return null; H.p.copy(from).addScaledVector(dir, H.t); if (H.target >= 0) H.n.copy(H.ln).transformDirection(this.live[H.target]!.cur); else H.n.copy(H.ln); return H;
  }

  /** Tell the range that a shot was fired and what it met (null: nothing of the range). */
  shot(h: Hit | null, dir: THREE.Vector3) {
    const l = h && h.target >= 0 ? this.live[h.target]! : null, playing = this.phase === 'run'; if (this.here || l) this.shots++; if (h) this.leave(h);
    let pts = 0, text = '', fine = false; const at = h ? h.p.clone() : V();
    if (l && h) {
      const d = l.def, x = h.lp.x, y = h.lp.y; pts = d.points;
      if (d.kind === 'metal') { const cy = d.shape.k === 'disc' ? d.shape.y : -d.hang, arm = clamp(-(y) / d.hang, 0.5, 1.35); l.v += 5.4 * arm; l.tv += clamp((x / 0.17), -1, 1) * -9; l.still = false; const c = Math.hypot(x, y - cy) / (d.shape.k === 'disc' ? d.shape.r : 0.2); if (c < 0.36 && d.shape.k === 'disc') { pts = Math.round(pts * 1.5); fine = true; } this.onSound('ring', at, 'steel', d.shape.k === 'disc' ? d.shape.r : 0.19); }
      else if (d.kind === 'paper' && d.shape.k === 'box') { const S = d.shape.x * 2, ring = Math.hypot(x, y) / (0.47 * S), n = Math.max(0, 10 - Math.floor(ring * 10)), far = S > 0.62 ? 2 : S > 0.55 ? 1.5 : 1; pts = Math.round(n * far); text = n ? String(n) : 'edge'; fine = n >= 9; this.onSound('paper', at, 'paper', 1); }
      else if (d.kind === 'popup' || d.kind === 'moving') { l.up = false; l.v = 5.5; l.wait = (d.kind === 'moving' ? 2.2 : 2.6) + Math.random() * 2.5; l.still = false; if (this.mode === 'reaction' && playing) pts += Math.round(20 * clamp(1 - l.seen / 2.4, 0, 1)); this.onSound('thud', at, 'wood', 1); }
      else if (d.kind === 'breakable') { this.break(l, h.p, dir); this.onSound('shatter', at, d.stuff, 1); }
      if (this.slowMotion && (d.points >= 30 || (fine && d.kind === 'paper' && d.shape.k === 'box' && d.shape.x > 0.32)) && playing === playing) { this.slowT = 0.55; }
    }
    const counts = !!l && (this.mode !== 'precision' || !playing || l.def.kind === 'paper') && (this.mode !== 'reaction' || !playing || l.def.kind === 'popup' || l.def.kind === 'moving') && pts > 0;
    if (counts) { this.hits++; this.combo++; if (this.mode === 'combo' && playing) { const k = Math.min(8, this.combo); pts *= k; if (k > 1) text = `${pts}  ×${k}`; } } else { this.combo = 0; if (this.here && playing) this.misses++; }
    if (counts) { if (playing) this.score += pts; this.onScore({ points: pts, at, kind: l!.def.kind, text: text || String(pts), fine }); }
    if (playing) { if (this.mode === 'precision' && this.shots >= 10) this.finish(); if (this.mode === 'combo' && this.misses >= 3) this.finish(); } this.onState();
  }
  private leave(h: Hit) {
    const s = h.stuff; if (h.target >= 0 && this.live[h.target]!.def.kind === 'breakable') return;
    this.mark(s, h.bone, h.lp, h.ln);
  }
  mark(s: Stuff, bone: number, p: THREE.Vector3, n: THREE.Vector3) { const k = s === 'paper' ? MARK.paper : s === 'steel' ? MARK.metal : s === 'wood' ? MARK.wood : s === 'soil' || s === 'stone' ? MARK.ground : -1; if (k >= 0) this.marks.add(k, bone, p, n, [0.0088, 0.021, 0.0165, 0.045][k]! * (0.85 + Math.random() * 0.35)); }
  private break(l: Live, p: THREE.Vector3, dir: THREE.Vector3) {
    l.whole = false; l.flying = 0; l.grow = 1; l.wait = this.phase === 'run' ? 3.2 : 9; const up = this.d.copy(p).normalize();
    l.shards.forEach((s, i) => { const c = l.def.shards[i]!.c; s.p.copy(c).applyMatrix4(l.def.base); s.q.setFromRotationMatrix(l.def.base); const o = this.a.copy(s.p).sub(p), k = Math.exp(-o.length() * 9); s.v.copy(o).normalize().multiplyScalar(0.8 + Math.random() * 1.6 + k * 1.4).addScaledVector(dir, 0.6 + k * 3.2 * Math.random()).addScaledVector(up, 0.5 + Math.random() * 1.5).add(this.b.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)); s.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(26); s.rest = false; s.ticks = 0; });
  }

  // ==================================== every frame ====================================
  update(dt: number, player: THREE.Vector3, onFoot: boolean) {
    this.slowT = Math.max(0, this.slowT - dt / Math.max(0.25, this.slow)); this.slow += ((this.slowT > 0 ? 0.24 : 1) - this.slow) * (1 - Math.exp(-dt / Math.max(0.25, this.slow) * (this.slowT > 0 ? 26 : 5)));
    const l0 = player.length(), [x, s] = rangeXY([player.x / l0, player.y / l0, player.z / l0]), was = this.here; this.here = onFoot && Math.abs(x) < 5.5 && s > -5 && s < 7 && player.dot(this.parts.centre) > 0;
    if (!this.here && was && this.phase !== 'idle') { this.phase = 'idle'; this.mode = 'free'; this.board(); this.onState(); } if (was !== this.here) this.onState(); if (dt <= 0 || player.dot(this.parts.centre) < 0 || Math.hypot(x, s) > 32) return;
    this.game(dt); const T = U.time.value as number, g = gustAt(this.parts.centre, T) * (U.wind.value as number), run = this.phase === 'run', near = this.here || Math.hypot(x, s - 6) < 13; for (const l of this.live) this.step(l, dt, g, T, run, near);
  }
  private step(l: Live, dt: number, gust: number, T: number, run: boolean, near: boolean) {
    const d = l.def, D = this.difficulty;
    if (d.kind === 'metal') { const w2 = 9.81 / (d.hang * 1.05), push = gust * 0.5 * (0.6 + Math.sin(T * 1.7 + l.phase * 7)); l.v += (-w2 * Math.sin(l.a) + push) * dt; l.v *= Math.exp(-dt * (0.42 + Math.abs(l.v) * 0.05)); l.a += l.v * dt; if (Math.abs(l.a) > 1.5) { l.a = Math.sign(l.a) * 1.5; l.v *= -0.3; } l.tv += (-l.tw * 38 + gust * 0.8 * Math.sin(T * 1.1 + l.phase)) * dt; l.tv *= Math.exp(-dt * 0.9); l.tw += l.tv * dt; this.place(l); return; }
    if (d.kind === 'popup') {
      if (l.up) { l.v += (-l.a * 210 - l.v * 15) * dt; l.a += l.v * dt; l.seen += dt; } else if (l.a < 1) { l.v += (4 + 26 * l.a) * dt; l.a += l.v * dt; if (l.a >= 1) { l.a = 1; if (l.v > 1.6) { this.onSound('fall', this.a.setFromMatrixPosition(d.base), 'wood', Math.min(1, l.v / 9)); l.v *= -0.22; l.a = 0.999; } else l.v = 0; } }
      l.a = clamp(l.a, -0.1, 1); if (!(run && this.mode === 'reaction')) { l.wait -= dt; if (l.wait < 0) { if (l.up) { if (near) { l.up = false; l.v = 0.4; l.wait = run ? 0.8 + Math.random() * 2.2 : 2 + Math.random() * 6; } } else if (near && this.phase !== 'count') this.rise(l, run ? [4.2, 3, 2.1][D]! : 6 + Math.random() * 7); } } this.place(l); return;
    }
    if (d.kind === 'moving') {
      const on = near && (this.phase !== 'count'), L = d.track, V0 = on ? [0.55, 0.95, 1.5][D]! * (run ? 1.15 : 0.8) * (this.mode === 'reaction' && run ? 1 + this.time * 0.012 : 1) : 0;
      l.phase -= dt; if (l.phase < 0) { l.pat = Math.floor(Math.random() * 4); l.phase = 2.5 + Math.random() * 4; } // steady, swaying, stop and go, darting
      if (l.pat === 3 && Math.random() < dt * 0.9 && Math.abs(l.u) < L * 0.7) l.want *= -1; if (l.u > L * 0.94) l.want = -1; if (l.u < -L * 0.94) l.want = 1;
      const k = l.pat === 1 ? 0.55 + 0.75 * Math.abs(Math.cos((l.u / L) * 1.45)) : l.pat === 2 ? (Math.sin(T * 2.1 + d.bone) > -0.2 ? 1.15 : 0) : l.pat === 3 ? 1.45 : 1, dv = l.want * V0 * k * (l.up ? 1 : 0.35) - l.du; l.du += clamp(dv, -4.5 * dt, 4.5 * dt); l.u = clamp(l.u + l.du * dt, -L, L); l.tv += (-l.tw * 160 + (dv > 0.02 ? 1 : dv < -0.02 ? -1 : 0) * 4.5 - l.tv * 5) * dt; l.tw += l.tv * dt;
      if (l.up) { l.v += (-l.a * 190 - l.v * 15) * dt; l.a += l.v * dt; l.seen += dt; } else { if (l.a < 1) { l.v += (4 + 26 * l.a) * dt; l.a += l.v * dt; if (l.a >= 1) { l.a = 1; if (l.v > 1.6) { this.onSound('fall', this.a.setFromMatrixPosition(d.base), 'wood', 0.8); l.v *= -0.22; l.a = 0.999; } else l.v = 0; } } l.wait -= dt; if (l.wait < 0 && near && !(run && this.mode === 'reaction')) { l.up = true; l.v = 0; l.seen = 0; } }
      l.a = clamp(l.a, -0.12, 1); if (on && Math.abs(l.du) > 0.1) this.rail = Math.max(this.rail, Math.abs(l.du)); this.place(l); return;
    }
    if (d.kind === 'breakable') {
      if (l.whole) { if (l.grow < 1) { l.grow = Math.min(1, l.grow + dt * 3.2); this.place(l); } return; }
      l.flying += dt; let moving = false;
      l.shards.forEach((s, i) => {
        if (s.rest) return; moving = true; const r = d.shards[i]!.r * 0.33, up = this.a.copy(s.p).normalize(); s.v.addScaledVector(up, -9.81 * dt); s.v.multiplyScalar(Math.exp(-dt * 0.35)); s.p.addScaledVector(s.v, dt); const wl = s.w.length(); if (wl > 0.01) s.q.premultiply(this.q.setFromAxisAngle(this.b.copy(s.w).multiplyScalar(1 / wl), wl * dt));
        const bounce = (n: THREE.Vector3) => { const vn = s.v.dot(n); if (vn >= 0) return; if (vn < -0.7 && s.ticks++ < 2) { this.onSound('bits', s.p, d.stuff, Math.min(1, -vn / 5)); } s.v.addScaledVector(n, -vn * (d.stuff === 'wood' ? 1.38 : 1.24)); s.v.multiplyScalar(0.62); s.w.multiplyScalar(0.5); if (s.v.length() < 0.35 && l.flying > 0.3) { s.rest = true; } };
        const g = R + terrainHeight(up.x, up.y, up.z) + r, h = s.p.length(); if (h < g) { s.p.setLength(g); bounce(up); return; }
        if (l.flying < 2.5) for (const o of l.near) { const c = this.c.copy(s.p).applyMatrix4(o.inv); if (c.x < o.lo.x - r || c.y < o.lo.y - r || c.z < o.lo.z - r || c.x > o.hi.x + r || c.y > o.hi.y + r || c.z > o.hi.z + r) continue; // out by the nearest face
          let k = 0, best = 1e9, sg = 1; for (let a = 0; a < 3; a++) { const lo = c.getComponent(a) - o.lo.getComponent(a) + r, hi = o.hi.getComponent(a) + r - c.getComponent(a); if (lo < best) { best = lo; k = a; sg = -1; } if (hi < best) { best = hi; k = a; sg = 1; } } if (best > 0.05) continue; const n = this.d.set(0, 0, 0).setComponent(k, sg).transformDirection(o.m); s.p.addScaledVector(n, best); bounce(n); }
      });
      l.wait -= dt; if (l.wait < 0.5) l.grow = Math.max(0, l.wait * 2); if (l.wait < 0) { l.whole = true; l.grow = 0.02; } if (moving || l.wait < 0.5) this.place(l);
    }
  }
  /** Loudest wheel on the rails since it was last asked for. */ rail = 0;
  private rise(l: Live, stay: number) { l.up = true; l.v = -0.5; l.a = Math.min(l.a, 0.99); l.wait = stay; l.seen = 0; this.onSound('rise', this.a.setFromMatrixPosition(l.def.base), 'wood', 1); }

  // ==================================== the games ====================================
  next() { const i = ORDER.indexOf(this.mode); this.choose(ORDER[(i + 1) % ORDER.length]!); }
  choose(m: Mode) { this.mode = m; this.score = this.shots = this.hits = this.combo = this.misses = this.time = 0; this.best = this.bests[m] ?? 0; this.phase = m === 'free' ? 'idle' : 'count'; this.count = 4.2; this.last = 9; this.onSay(`${MODES[m].name}. ${MODES[m].note}`); this.board(); this.onState(); }
  get blocked() { return this.phase === 'count'; }
  /** What stands next to the count of cartridges. */
  get status(): { left: string; right: string } | null {
    if (this.phase === 'count') return { left: MODES[this.mode].name, right: this.count > 3 ? '' : String(Math.ceil(this.count)) }; if (this.phase === 'done') return { left: this.record ? 'A new best' : MODES[this.mode].name, right: String(this.score) }; if (this.phase !== 'run') return null;
    const s = String(this.score); return this.mode === 'time' ? { left: `${Math.max(0, Math.ceil(this.left))} s`, right: s } : this.mode === 'precision' ? { left: `${10 - this.shots} left`, right: s } : { left: ['●●●', '●●○', '●○○', '○○○'][Math.min(3, this.misses)]!, right: s };
  }
  private record = false;
  private game(dt: number) {
    if (this.phase === 'count') { this.count -= dt; const n = Math.ceil(this.count); if (n !== this.last) { this.last = n; if (n <= 3 && n > 0) this.onSound('count', this.parts.board, 'wood', 1); this.onState(); } if (this.count <= 0) { this.phase = 'run'; this.time = 0; this.left = 60; this.nextPop = 0.6; this.order.length = 0; this.shots = this.hits = this.combo = this.misses = this.score = 0; for (const l of this.live) { if (l.def.kind === 'paper') this.marks.clear(MARK.paper, l.def.bone); if (this.mode === 'reaction' && (l.def.kind === 'popup' || l.def.kind === 'moving')) { l.up = false; l.wait = 1e9; } else if (l.def.kind === 'popup') l.wait = Math.random() * 2; } this.onSound('go', this.parts.board, 'wood', 1); this.onState(); } return; }
    if (this.phase === 'done') { this.doneT -= dt; if (this.doneT < 0) { this.phase = 'idle'; this.mode = 'free'; this.board(); this.onState(); } return; } if (this.phase !== 'run') return;
    this.time += dt; if (this.mode === 'time') { const s = Math.ceil(this.left); this.left -= dt; if (Math.ceil(this.left) !== s) { if (s <= 4) this.onSound('count', this.parts.board, 'wood', 0.6); this.onState(); } if (this.left <= 0) this.finish(); }
    if (this.mode === 'reaction') {
      const D = this.difficulty, stay = Math.max([1.5, 1.05, 0.8][D]!, [4, 3.1, 2.4][D]! * Math.exp(-this.time * 0.016)); for (const l of this.live) if (l.up && l.wait < 1e8 && l.seen > stay && (l.def.kind === 'popup' || l.def.kind === 'moving')) { l.up = false; l.v = 0.4; l.wait = 1e9; this.misses++; this.combo = 0; this.onState(); if (this.misses >= 3) { this.finish(); return; } }
      this.nextPop -= dt; if (this.nextPop < 0) { const c = this.live.map((l, i) => ({ l, i })).filter((q) => (q.l.def.kind === 'popup' || q.l.def.kind === 'moving') && !q.l.up && q.l.a > 0.9 && q.i !== this.tick); if (c.length) { const q = c[Math.floor(Math.random() * c.length)]!; this.tick = q.i; this.rise(q.l, 1e7); } this.nextPop = stay * (0.75 + Math.random() * 0.5); }
    }
  }
  private finish() {
    this.phase = 'done'; this.doneT = 7; const b = this.bests[this.mode] ?? 0; this.record = this.score > b; if (this.record) { this.bests[this.mode] = this.score; this.onBest(this.mode, this.score); } for (const l of this.live) if (l.wait > 1e6) l.wait = 1 + Math.random() * 3; this.onSound('end', this.parts.board, 'wood', this.record ? 1 : 0.6); this.board(); this.onState();
    this.onSay(this.record ? `${this.score}. The best yet` : `${this.score}. The best is still ${b}`);
  }
  board() { this.print.draw({ mode: MODES[this.mode].name, line: this.phase === 'done' ? `${this.score} points` : '', rows: (['time', 'precision', 'reaction', 'combo'] as const).map((m) => [MODES[m].name, String(this.bests[m] ?? '—'), m === this.mode]) }); }
  /** For photographs and tests. */
  readonly debug = { targets: () => this.live.map((l, i) => { const p = V().setFromMatrixPosition(l.cur), s = l.def.shape; if (s.k === 'disc') p.copy(V().set(0, s.y, 0).applyMatrix4(l.cur)); else if (s.k === 'poly') { const y = s.p.reduce((a, q) => a + q[1], 0) / s.p.length; p.copy(V().set(inside(s.p, 0, y) ? 0 : -0.1, y, 0).applyMatrix4(l.cur)); } else if (s.k === 'cyl') p.copy(V().set(0, s.h * 0.45, 0).applyMatrix4(l.cur)); else if (l.def.kind === 'breakable') p.copy(V().set(0, 0.08, 0).applyMatrix4(l.cur)); return { i, kind: l.def.kind, stuff: l.def.stuff, points: l.def.points, up: l.up && l.a < 0.3, whole: l.whole, at: p }; }), raise: () => { for (const l of this.live) if (l.def.kind === 'popup') this.rise(l, 1e6); }, dir: (x: number, s: number): V3 => rangeDir(x, s) };
}
void V;

/** Ray against a box; the normal of the face goes into `n`. Negative: missed. */
function slab(o: THREE.Vector3, r: THREE.Vector3, lo: THREE.Vector3, hi: THREE.Vector3, n: THREE.Vector3): number {
  let a = -1e9, b = 1e9, k = 0, s = 1; for (let i = 0; i < 3; i++) { const d = r.getComponent(i), p = o.getComponent(i), l = lo.getComponent(i), h = hi.getComponent(i); if (Math.abs(d) < 1e-9) { if (p < l || p > h) return -1; continue; } let t0 = (l - p) / d, t1 = (h - p) / d, g = -1; if (t0 > t1) { const q = t0; t0 = t1; t1 = q; g = 1; } if (t0 > a) { a = t0; k = i; s = g; } b = Math.min(b, t1); } if (a > b || b < 0) return -1; n.set(0, 0, 0).setComponent(k, s); return a;
}
function inside(p: [number, number][], x: number, y: number) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i]!, [d, e] = p[j]!; if (b > y !== e > y && x < ((d - a) * (y - b)) / (e - b) + a) c = !c; } return c; }
