/** What boots and tyres do to wet ground: rings and splashes in puddles, mud from bare soil, fine spray from wet grass, and the dirt that stays on them. */
import * as THREE from 'three/webgpu';
import { ecologyAt, pondDepthAt } from '../core/baked.ts';
import { W } from '../core/uniforms.ts';
import { Rng } from '../core/rng.ts';
import type { MowerPhysics } from '../vehicle/MowerPhysics.ts';
import type { StepEvent } from '../player/walk/Walker.ts';
import type { Footfall } from '../audio/index.ts';
import type { Fx } from './Fx.ts';
import { disturb } from './puddles.ts';

const S = THREE.MathUtils.smoothstep, C = THREE.MathUtils.clamp, REAR_R = 0.22;
export class Wade {
  /** water thrown by the tyres 0..1, for the ear */ spray = 0;
  private fx: Fx; private rng = new Rng(5); private up = new THREE.Vector3(); private d = new THREE.Vector3(); private p = new THREE.Vector3(); private v = new THREE.Vector3();
  private owed = [0, 0, 0, 0]; private rings = [0, 0, 0, 0]; private wasIn = [false, false, false, false]; private mud = 0; private boots = 0;
  constructor(fx: Fx) { this.fx = fx; }

  step(e: StepEvent, vel: THREE.Vector3, run: boolean): Footfall {
    const up = this.up.copy(e.pos).normalize(), land = e.kind === 'land', hard = land ? 1 : run ? 0.6 : 0.15, k = (land ? 1.5 : 1) * (0.6 + 0.5 * e.speed), wetSoil = W.wetSoil.value as number, wetGrass = W.wetGrass.value as number, bare = e.soil * (1 - e.gravel);
    this.d.copy(vel).multiplyScalar(0.25); this.p.copy(e.pos).addScaledVector(up, 0.02 + Math.max(0, e.water));
    if (e.water > 0.003) { const deep = S(e.water, 0.003, 0.05); disturb(this.p, 0.25 + 0.5 * deep + 0.2 * hard); this.fx.burst(this.p, up, this.d, Math.round((16 + 44 * deep) * Math.min(2, k)), 0.7 + 0.75 * k * (0.4 + 0.6 * deep), 1.5, 0.25 * bare); }
    else if (wetSoil * bare > 0.2) { this.fx.burst(this.p, up, this.d, Math.round(9 * wetSoil * bare * k), 0.55 + 0.4 * k, 1.2, 0.85); this.boots = Math.min(1, this.boots + 0.07 * wetSoil * bare); }
    else if (wetGrass > 0.25) this.fx.burst(this.p, up, this.d, Math.round(6 * wetGrass * k), 0.45 + 0.35 * k, 1.3, 0);
    if (e.water > 0.02) this.boots *= 0.75;
    return { side: e.side, strength: C(e.strength, 0.2, 1.2), run, hard, water: Math.max(0, e.water), gravel: e.gravel, soil: bare, wet: C(wetGrass * (1 - bare) + wetSoil * bare, 0, 1) };
  }

  update(dt: number, m: MowerPhysics, boots: readonly { p: THREE.Vector3; planted: boolean; lift: number }[] | null, walkVel: THREE.Vector3) {
    const speed = Math.abs(m.state.speed), dir = Math.sign(m.state.speed) || 1, wetSoil = W.wetSoil.value as number, wetGrass = W.wetGrass.value as number, r = this.rng; let hear = 0;
    for (let i = 0; i < 4 && dt > 0; i++) {
      const q = m.stamps[i + 1]!, l = q.length(), x = q.x / l, y = q.y / l, z = q.z / l; if (!m.state.contact[i]) continue;
      const depth = pondDepthAt(x, y, z, W.puddle.value as number), up = this.up.set(x, y, z), rear = i > 1, inside = depth > 0.004;
      if (inside) {
        this.rings[i]! -= dt * (0.4 + speed); if (this.rings[i]! <= 0 && speed > 0.08) { this.rings[i] = 0.42; this.p.copy(q).setLength(l + depth); disturb(this.p, 0.25 + 0.3 * Math.min(1, speed / 2)); }
        if (!this.wasIn[i] && speed > 0.5) { this.p.copy(q).setLength(l + depth); this.d.copy(m.vel).multiplyScalar(0.4); this.fx.burst(this.p, up, this.d, Math.round(34 + 26 * speed), 0.8 + 0.5 * speed, 1.5, 0.3); }
      }
      this.wasIn[i] = inside; if (speed < 0.35) continue;
      const soil = ecologyAt(x, y, z, 0), gravel = ecologyAt(x, y, z, 2), bare = Math.max(soil * (1 - gravel), gravel * 0.35), go = S(speed, 0.35, 3), puddle = inside ? S(depth, 0.004, 0.05) + 0.3 : 0, mudK = wetSoil * wetSoil * bare, grass = wetGrass * (1 - bare) * 0.5;
      const rate = go * (560 * puddle + 210 * mudK + 95 * grass) * (rear ? 1 : 0.6); hear += go * (puddle * 0.5 + mudK * 0.14 + grass * 0.22); this.mud = Math.min(1, this.mud + dt * go * mudK * 0.12); if (puddle > 0) this.mud = Math.max(0.15, this.mud - dt * go * 0.03);
      for (this.owed[i]! += Math.min(rate * dt, 24); this.owed[i]! >= 1; this.owed[i]!--) {
        // drops let go of the tread on its way up behind the wheel, at the speed of the rim there; in a puddle a sheet also leaves sideways
        const side = i % 2 ? 1 : -1, sheet = puddle > 0 && r.next() < 0.55, a = r.range(0.15, 1.1), R = rear ? REAR_R : 0.16, vr = speed * r.range(0.75, 1.15), out = side * (sheet ? r.range(0.5, 1.5) * (0.4 + 0.4 * speed) : r.gauss() * 0.14);
        this.p.copy(q).addScaledVector(up, sheet ? depth + 0.01 : R * (1 - Math.cos(a)) + 0.01).addScaledVector(m.fwd, sheet ? r.range(-0.05, 0.08) : -dir * R * Math.sin(a)).addScaledVector(m.right, r.gauss() * 0.035 + (sheet ? side * 0.05 : 0));
        if (sheet) this.v.copy(m.vel).multiplyScalar(0.45).addScaledVector(up, r.range(0.5, 1.3) * (0.4 + 0.35 * speed)); else this.v.copy(m.vel).addScaledVector(m.fwd, -dir * vr * Math.cos(a) * 1.15).addScaledVector(up, vr * Math.sin(a) * 1.25);
        this.v.addScaledVector(m.right, out); this.fx.emit(this.p, this.v, r.next() ** 2 * (sheet ? 1 : 0.8), r.next() < (puddle > 0 ? 0.25 : mudK / (mudK + grass + 0.01)));
      }
    }
    // boots pushed through standing water draw a wake of their own
    if (boots) for (const f of boots) { const l = f.p.length(), dep = pondDepthAt(f.p.x / l, f.p.y / l, f.p.z / l, W.puddle.value as number); if (dep > 0.004 && !f.planted && f.lift < dep && walkVel.lengthSq() > 0.05 && r.next() < dt * 7) { this.p.copy(f.p).setLength(l + dep); disturb(this.p, 0.22); } }
    this.spray += (Math.min(1, hear) - this.spray) * Math.min(1, dt * 6);
    // rain rinses, sun and miles of dry grass rub the rest off
    const rain = W.rain.value as number; this.mud = Math.max(0, this.mud - dt * (rain * 0.004 + speed * 0.0012)); this.boots = Math.max(0, this.boots - dt * (rain * 0.004 + 0.0008)); W.tyreMud.value = this.mud; W.bootMud.value = this.boots;
  }
}
