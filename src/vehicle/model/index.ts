/** "Harlan Yardmaster 8": assembles the parts, bakes occlusion, and poses everything from MowerState. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import { MOWER, type MowerState } from '../spec.ts';
import { createMowerMaterials } from '../materials/index.ts';
import { VoxelAO, type Occluder } from './ao.ts';
import { buildCowl, buildFenders, buildFootrests, buildGrille, buildHood, lampPos } from './body.ts';
import { GAUGES, PEDAL, THROTTLE, buildColumn, buildDash, buildLevers, buildNeedle, buildPedal, buildSteeringWheel, buildThrottle, dashQuat } from './cockpit.ts';
import { buildDebris } from './debris.ts';
import { SPINDLE_X, buildBlade, buildDeck } from './deck.ts';
import { ENGINE_PIVOT, buildEngine, buildLoom } from './engine.ts';
import { Bin, clamp, merge, type Geo, type MatKey } from './kit.ts';
import { ARM, KINGPIN_X, PIVOT_Y, buildAxle, buildFrame, buildRod, buildSpindle } from './running.ts';
import { buildSeat } from './seat.ts';
import { dash } from './shapes.ts';
import { FRONT, REAR, buildRim, buildTyre } from './wheels.ts';

export interface MowerAsset extends Asset { anchors: Record<string, THREE.Object3D>; apply(state: MowerState, dt: number): void }
const KEYS: MatKey[] = ['paint', 'metal', 'matte', 'vinyl', 'print', 'glass'];
type Merged = Partial<Record<MatKey, Geo>>;

export function createMower(): MowerAsset {
  const { mats, lamp } = createMowerMaterials();
  const make = (seed: number, ...f: ((b: Bin) => void)[]): Merged => { const b = new Bin(seed); const tri = location.search.includes('&tri'), n = () => KEYS.map((k) => b.parts[k].reduce((q, g) => q + g.index!.count / 3, 0)); for (const g of f) { const a = tri ? n() : []; g(b); if (tri) console.info('TRI', g.name || seed, n().map((v, i) => v - a[i]!).join(' ')); } b.applyBleeds(); const o: Merged = {}; for (const k of KEYS) if (b.parts[k].length) o[k] = merge(b.parts[k]); return o; };
  const fz = MOWER.frontAxleZ, rz = MOWER.rearAxleZ, fr = MOWER.front.radius, rr = MOWER.rear.radius, fx = MOWER.front.halfTrack, rx = MOWER.rear.halfTrack;

  const G = {
    chassis: make(11, buildHood, buildGrille, buildCowl, buildDash, buildColumn, buildLevers, buildFenders, buildFootrests, buildSeat, buildDeck, buildFrame, buildLoom, buildDebris),
    engine: make(12, buildEngine), steer: make(13, buildSteeringWheel), wf: make(14, (b) => buildTyre(b, FRONT), (b) => buildRim(b, FRONT)), wr: make(15, (b) => buildTyre(b, REAR), (b) => buildRim(b, REAR)),
    axle: make(16, buildAxle), spL: make(17, (b) => buildSpindle(b, -1)), spR: make(18, (b) => buildSpindle(b, 1)), pedL: make(19, (b) => buildPedal(b, -1)), pedR: make(20, (b) => buildPedal(b, 1)),
    throttle: make(21, buildThrottle), needleS: make(22, (b) => buildNeedle(b, 0.0235, 0.0042)), needleA: make(23, (b) => buildNeedle(b, 0.0235, 0.0046)), blade: make(24, buildBlade),
  };

  // ---- hierarchy ------------------------------------------------------------------------------
  const root = new THREE.Group(), chassis = new THREE.Group(), engine = new THREE.Group(); root.name = 'mower'; chassis.name = 'chassis'; root.add(chassis); chassis.add(engine);
  const mount = (g: Merged, parent: THREE.Object3D, flip = false, shadow = true) => { for (const k of KEYS) { const geo = g[k]; if (!geo) continue; const m = new THREE.Mesh(geo, mats[k]); m.name = k; m.castShadow = shadow && k !== 'print' && k !== 'glass'; m.receiveShadow = true; if (k === 'glass') m.renderOrder = 2; if (flip) m.rotation.y = Math.PI; parent.add(m); } };
  const group = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  mount(G.chassis, chassis); mount(G.engine, engine);
  const tilt = group(chassis, ...MOWER.steering.center); tilt.rotation.x = MOWER.steering.tilt; const steering = group(tilt); mount(G.steer, steering);
  const axle = group(root, 0, PIVOT_Y, fz); mount(G.axle, axle);
  const knuckle = [-1, 1].map((s) => { const k = group(root, s * KINGPIN_X, fr, fz); mount(s < 0 ? G.spL : G.spR, k); return k; });
  const spin = [group(knuckle[0]!, -(fx - KINGPIN_X)), group(knuckle[1]!, fx - KINGPIN_X), group(root, -rx, rr, rz), group(root, rx, rr, rz)];
  spin.forEach((g, i) => mount(i < 2 ? G.wf : G.wr, g, i % 2 === 0));
  const pedals = [-1, 1].map((s) => { const p = group(chassis, s * PEDAL.x, PEDAL.y, PEDAL.z); mount(s < 0 ? G.pedL : G.pedR, p); return p; });
  const thr = group(chassis, ...dash(THROTTLE.x, THROTTLE.v, -THROTTLE.depth + 0.02)); thr.quaternion.copy(dashQuat); const lever = group(thr); mount(G.throttle, lever);
  const needles = GAUGES.map((g, i) => { const m = group(chassis, ...dash(g.x, g.v, 0.005)); m.quaternion.copy(dashQuat); const n = group(m); mount(i ? G.needleA : G.needleS, n, false, false); return n; });
  const blades = [-1, 1].map((s) => { const g = group(chassis, s * SPINDLE_X, MOWER.deck.bladeY, MOWER.deck.center[2]); mount(G.blade, g, false, false); g.rotation.y = s * 0.7; return g; });

  // tie rod (left arm to right arm) and drag link (steering shaft to left arm)
  const tie0 = 2 * (KINGPIN_X + ARM.x), dragB = new THREE.Vector3(-(KINGPIN_X + ARM.x), fr + ARM.y + 0.018, fz + ARM.z), dragA = new THREE.Vector3(-0.02, 0.258, -0.345);
  const rod = (len: number, seed: number) => { const g = group(root); mount(make(seed, (b) => buildRod(b, len, 0.0062)), g); return g; };
  const tie = rod(tie0, 31), drag = rod(dragA.distanceTo(dragB), 32);

  // ---- baked occlusion, assembled at rest -------------------------------------------------------
  root.updateMatrixWorld(true);
  const occ: Occluder[] = [], solid = (o: THREE.Object3D) => o.traverse((m) => { const k = m as THREE.Mesh; if (k.isMesh && k.name !== 'glass' && k.name !== 'print') occ.push({ g: k.geometry, m: k.matrixWorld }); });
  solid(root); const ao = new VoxelAO(occ), done = new Set<Geo>();
  const bakeAll = (o: THREE.Object3D, a: VoxelAO, world: boolean, reach?: number) => o.traverse((m) => { const k = m as THREE.Mesh; if (!k.isMesh || done.has(k.geometry)) return; done.add(k.geometry); a.bake(k.geometry, world ? k.matrixWorld : undefined, reach); });
  // wheels turn, so they only occlude themselves
  for (const g of [G.wf, G.wr]) { const own = new VoxelAO(KEYS.filter((k) => g[k]).map((k) => ({ g: g[k]! })), 0.009); for (const k of KEYS) if (g[k]) { own.bake(g[k]!, undefined, 0.12, 22); done.add(g[k]!); } }
  bakeAll(root, ao, true);

  // ---- anchors ----------------------------------------------------------------------------------
  const anchors: Record<string, THREE.Object3D> = { steering, chassis, eye: group(chassis, ...MOWER.eye), exhaust: group(engine, ...MOWER.exhaustTip), deck: group(chassis, ...MOWER.deck.center), chute: group(chassis, ...MOWER.deck.chute), pedalL: group(pedals[0]!, 0, 0.176, -0.118), pedalR: group(pedals[1]!, 0, 0.176, -0.118), throttle: group(lever, 0.004, 0.098, 0) };
  for (const s of [-1, 1]) { const g = group(chassis, 0, 0, 0); g.position.copy(lampPos(s, 0.015)); g.position.x = s * Math.abs(g.position.x); g.rotation.x = -0.06; anchors[s < 0 ? 'headlightL' : 'headlightR'] = g; }

  // ---- posing -------------------------------------------------------------------------------------
  let t = 0, speedN = 0, ampN = 0, clutch = 0, ang = 0, lampK = 0; const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
  const aim = (g: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) => { g.position.copy(from); g.quaternion.setFromUnitVectors(X, d.copy(to).sub(from).normalize()); };
  const armPoint = (o: THREE.Vector3, i: number, dy: number) => { const s = i ? 1 : -1, k = knuckle[i]!, c = Math.cos(k.rotation.y), n = Math.sin(k.rotation.y), x = s * ARM.x; return o.set(k.position.x + x * c + ARM.z * n, k.position.y + ARM.y + dy, k.position.z - x * n + ARM.z * c); };
  const apply = (s: MowerState, dt: number) => {
    t += dt; const e = (r: number) => 1 - Math.exp(-r * dt), run = clamp(s.rpm / 900);
    chassis.position.set(s.shake[0], s.heave + s.shake[1], s.shake[2]); chassis.rotation.set(s.pitch, 0, s.roll);
    // rubber-mounted single: big lazy shiver at idle, a tight buzz at speed
    const j = run * (0.0012 - 0.0008 * clamp((s.rpm - 1200) / 2000)) * (1 + 0.5 * s.load), w = t * (55 + s.rpm * 0.02);
    engine.position.set(Math.sin(w) * j, Math.sin(w * 1.31 + 1) * j * 0.8, Math.sin(w * 0.77) * j * 0.4); engine.rotation.z = Math.sin(w + 0.6) * j * 1.6;
    steering.rotation.y = -s.wheelTurn;
    const c = s.susp, fa = (c[0] + c[1]) / 2; axle.position.y = PIVOT_Y + fa; axle.rotation.z = Math.atan2(c[1] - c[0], fx * 2);
    for (let i = 0; i < 2; i++) { const side = i ? 1 : -1, k = knuckle[i]!; k.position.y = fr + c[i]!; k.rotation.y = -s.steer * (1 + 0.1 * side * s.steer); spin[i]!.rotation.x = -s.spin[i]!; spin[i + 2]!.position.y = rr + c[i + 2]!; spin[i + 2]!.rotation.x = -s.spin[i + 2]!; }
    aim(tie, armPoint(a, 0, 0), armPoint(b, 1, 0)); armPoint(b, 0, 0.018); a.copy(dragA); a.x += b.x - dragB.x; a.z += (b.z - dragB.z) * 0.6; aim(drag, a, b);
    clutch += ((s.brake > 0.5 || (Math.abs(s.speed) < 0.08 && Math.abs(s.throttle) > 0.02) ? 1 : 0) - clutch) * e(9);
    pedals[0]!.rotation.x = -0.34 * clutch; pedals[1]!.rotation.x = -0.34 * clamp(s.brake);
    lever.rotation.x = THROTTLE.swing * (0.45 - 0.9 * clamp(s.rpm / 3400)) * 0.8;
    speedN += (clamp((Math.abs(s.speed) * 2.237) / 10, 0, 1.02) - speedN) * e(6); needles[0]!.rotation.y = 2.356 - 4.712 * speedN - run * 0.008 * Math.sin(t * 43);
    ampN += ((run > 0.5 ? 0.28 : 0) - (s.headlights ? 0.42 : 0) + run * 0.02 * Math.sin(t * 31) - ampN) * e(5); needles[1]!.rotation.y = -1.05 * ampN;
    ang = (ang + s.bladeSpeed * 210 * dt) % (Math.PI * 2); blades[0]!.rotation.y = ang; blades[1]!.rotation.y = 1.5 - ang;
    lampK += ((s.headlights ? 1 : 0) - lampK) * e(14); lamp.value = lampK * (0.9 + 0.1 * run);
  };
  void ENGINE_PIVOT;
  const asset: MowerAsset = { object: root, anchors, apply };
  return asset;
}
