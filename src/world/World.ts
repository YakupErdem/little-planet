/**
 * Everything standing on the planet: builds the assets, sets them on the terrain, registers their
 * colliders, drives their animation, and hides whatever is below the horizon.
 */
import { breathe } from '../core/breathe.ts';
import * as THREE from 'three/webgpu';
import { mergeShadowCasters } from '../core/shadowProxy.ts';
import { U } from '../core/uniforms.ts';
import { terrainHeight } from '../core/baked.ts';
import { PLANET_RADIUS as R } from '../core/constants.ts';
import { siteDir, siteFrame, type V3 } from '../core/sphere.ts';
import { placeOnPlanet, type Asset, type FrameInfo, type WorldCollider } from '../core/asset.ts';
import type { Quality } from '../core/quality.ts';
import type { MowerPhysics } from '../vehicle/MowerPhysics.ts';
import type { MowerState } from '../vehicle/spec.ts';
import type { BodyPose } from '../player/pose.ts';
import { Walker, type WalkInput } from '../player/walk/Walker.ts';
import type { Weapon } from '../rifle/Weapon.ts';
import type { Range } from '../range/Range.ts';
import type { Stuff } from '../range/build.ts';
import { ShotFx } from '../rifle/ShotFx.ts';
import type { Shot } from '../rifle/Weapon.ts';
import { pondDepthAt } from '../core/baked.ts';
import { Clippings } from '../grass/Clippings.ts';
import { gustAt } from '../core/wind.ts';
import { TSL, type N } from '../core/tsl.ts';
import type { CutMask } from './CutMask.ts';
import { PATHS, SITES, type Site } from './layout.ts';
import { W } from '../core/uniforms.ts';
import type { Fx } from '../weather/Fx.ts';
import { surfacePoints, dripPoints } from '../weather/places.ts';
import { wetten, type WetKind } from '../weather/wetness.ts';

type Mod = Record<string, (...a: never[]) => unknown>;
type MowerAsset = Asset & { apply(s: MowerState, dt: number): void };
type PosedAsset = Asset & { holding?(on: boolean): void; pose(s: MowerState, dt: number, time: number, body?: BodyPose | null): void; setView?(first: boolean): void };
interface Placed { asset: Asset; meshes: THREE.Object3D[]; c: THREE.Vector3; r: number; hidden: boolean }
const modules = import.meta.glob(['../props/*/index.ts', '../flora/trees/index.ts', '../flora/cover/GroundCover.ts', '../life/index.ts', '../vehicle/model/index.ts', '../player/arms/index.ts', '../player/body/index.ts']) as Record<string, () => Promise<Mod>>;

export class World {
  colliders: WorldCollider[] = []; readonly info: FrameInfo; mower: MowerAsset | null = null; arms: PosedAsset | null = null; driver: PosedAsset | null = null;
  /** The driver once he is on his feet; his arms and body move from the seat into `figure` meanwhile. */
  readonly walker = new Walker(); private figure = new THREE.Group(); private seat: THREE.Object3D | null = null; private player = new THREE.Vector3();
  private placed: Placed[] = []; private free: Asset[] = []; private clippings: Clippings; private scene: THREE.Scene; private p: MowerPhysics; private q: Quality; private cut: CutMask;
  private beam = new THREE.SpotLight(0xffe2b8, 0, 26, 0.62, 0.75, 1.7); private lamp = new THREE.PointLight(0xffb266, 0, 9, 1.8); private lamps: THREE.Vector3[] = []; private lampOn = TSL.uniform(new THREE.Vector4()); private lampI: N; private beamK = 0; private v = new THREE.Vector3(); private n = new THREE.Vector3();
  constructor(scene: THREE.Scene, cut: CutMask, q: Quality, p: MowerPhysics) {
    { // a flame is not a point: its light stops growing within a hand's breadth, and the oil tank under it throws a shadow
      const q: N = this.lampOn, r: N = TSL.positionWorld.sub(q.xyz), d2: N = r.dot(r), down: N = r.normalize().dot(q.xyz.normalize()), near: N = d2.div(d2.add(0.2));
      this.lampI = TSL.uniform(0); (this.lamp as N).colorNode = TSL.vec3(1, 0.447, 0.133).mul(this.lampI).mul(near).mul(TSL.mix(1, TSL.smoothstep(-0.95, -0.72, down).mul(0.85).add(0.15), q.w));
    }
    this.figure.name = 'figure'; this.figure.matrixAutoUpdate = false; scene.add(this.figure); this.scene = scene; this.q = q; this.cut = cut; this.clippings = new Clippings(q.clippings, cut); scene.add(this.clippings.mesh, this.beam, this.beam.target, this.lamp); this.p = p;
    this.info = { time: 0, dt: 0, camera: null as unknown as THREE.PerspectiveCamera, playerPos: this.player, playerVel: p.vel, sunElevation: 0, night: 0, gust: 0 };
  }

  async build(progress: (label: string, k: number) => void) {
    const get = async (path: string): Promise<Mod> => { const f = modules[path]; if (!f) return {}; try { return await f(); } catch (e) { console.error(`world: ${path}`, e); return {}; } };
    let done = 0; const total = 30;
    /** One missing or failing prop must not take the world down; it is reported and skipped. */
    const make = async <T,>(label: string, m: Mod, name: string, ...args: unknown[]): Promise<T | null> => {
      progress(label, Math.min(1, ++done / total)); await breathe(); const f = m[name] as unknown as ((...a: unknown[]) => T) | undefined;
      if (!f) { missing.push(name); return null; } try { return f(...args); } catch (e) { console.error(`world: ${name}`, e); return null; }
    };
    const missing: string[] = [];

    const vm = await get('../vehicle/model/index.ts'); this.mower = await make<MowerAsset>('Wheeling out the mower', vm, 'createMower');
    if (this.mower) { mergeShadowCasters(this.mower.object); this.scene.add(this.mower.object); }
    const arms = await get('../player/arms/index.ts'), body = await get('../player/body/index.ts'); if (arms.preloadArms) await (arms.preloadArms as unknown as () => Promise<void>)();
    this.arms = await make<PosedAsset>('Rolling up sleeves', arms, 'createArms'); if (body.preloadBody) await (body.preloadBody as unknown as () => Promise<void>)(); this.driver = await make<PosedAsset>('Rolling up sleeves', body, 'createDriver');
    const seat = this.mower?.anchors?.chassis ?? this.mower?.object; this.seat = seat ?? null; if (seat) for (const a of [this.arms, this.driver]) if (a) seat.add(a.object);

    const farm = await get('../props/farmhouse/index.ts'), yard = await get('../props/yard/index.ts'), trees = await get('../flora/trees/index.ts'), life = await get('../life/index.ts');
    const house = await make<Asset>('Opening the farmhouse', farm, 'createFarmhouse'); if (house) { this.stand(house, SITES.house, 0, -0.02); house.object.updateMatrixWorld(true); (W.house.value as THREE.Matrix4).copy(house.object.matrixWorld).invert(); this.house = house; }
    const bike = await make<Asset>('Leaning the bicycle', yard, 'createBicycle'); if (bike && house?.anchors?.bikeWall) this.attach(bike, house.anchors.bikeWall, true);
    const cat = await make<Asset>('Leaving the cat asleep', life, 'createCat'); if (cat && house?.anchors?.catSpot) this.attach(cat, house.anchors.catSpot, false);
    for (const [label, name, site, off] of [['Hanging out the washing', 'createClothesline', SITES.clothesline, 0.35], ['Watering the garden', 'createGarden', SITES.garden, 1.2], ['Raising the flag', 'createMailbox', SITES.mailbox, 0.1], ['Setting down a bench', 'createBench', SITES.bench, 0.4], ['Splitting firewood', 'createWoodpile', SITES.woodpile, 0.5]] as const) {
      const a = await make<Asset>(label, yard, name); if (a) { this.stand(a, site, off); if (a.anchors?.lamp) this.lamps.push(a.anchors.lamp.getWorldPosition(new THREE.Vector3())); }
    }
    const can = await make<Asset>('Watering the garden', yard, 'createWateringCan'); if (can) this.stand(can, { dir: siteDir(39.2, 8.4), heading: 118, elev: 0, az: 0 }, 0.08);
    if (house?.anchors?.porchLamp) this.lamps.push(house.anchors.porchLamp.getWorldPosition(new THREE.Vector3()));
    const path = await make<THREE.Object3D>('Laying the footpath', yard, 'createFootpath', PATHS.footpath, 3); if (path) this.add({ object: path });
    for (const [i, f] of [PATHS.fenceWest, PATHS.fenceWest2, PATHS.fenceNight].entries()) { const o = await make<THREE.Object3D & { colliders: WorldCollider[] }>('Mending the fence', yard, 'createFence', f, i + 2); if (o) { this.add({ object: o }); this.colliders.push(...o.colliders); } }

    try { progress('Putting up the targets', 0.6); await breathe(); const { Range } = await import('../range/Range.ts'), g = this.range = new Range(); this.add({ object: g.object }); this.colliders.push(...g.parts.colliders); } catch (e) { console.error('world: range', e); }

    const perches: V3[] = [];
    for (const [name, args, site] of [['createOak', [], SITES.oak], ['createAppleTree', [], SITES.apple], ['createBirch', [1], SITES.birchA], ['createBirch', [2], SITES.birchB], ['createBirch', [3], SITES.birchC], ['createPine', [1], SITES.pineA], ['createPine', [2], SITES.pineB], ['createPine', [3], SITES.pineC], ['createDeadTree', [], SITES.deadTree], ['createShrub', ['hawthorn', 1], SITES.thornA], ['createShrub', ['hawthorn', 2], SITES.thornB]] as const) {
      const a = await make<Asset>(name === 'createOak' ? 'Growing the old oak' : 'Growing trees', trees, name, ...args); if (!a) continue; this.stand(a, site, 0.35, -0.03); this.trees.push(a);
      for (const [k, o] of Object.entries(a.anchors ?? {})) if (k.startsWith('perch')) perches.push(o.getWorldPosition(this.v).toArray() as V3);
    }
    const cover = await make<Asset & { colliders?: WorldCollider[] }>('Scattering clover and daisies', await get('../flora/cover/GroundCover.ts'), 'createGroundCover', { density: this.q.cover, cutNode: (d: N) => TSL.smoothstep(0.35, 0.65, this.cut.sample(d).x) });
    if (cover) { this.scene.add(cover.object); this.free.push(cover); this.colliders.push(...((cover.colliders ?? []) as unknown as WorldCollider[])); }

    const at = (e: number, az: number, h = 0): V3 => { const d = siteDir(e, az), r = R + terrainHeight(...d) + h; return [d[0] * r, d[1] * r, d[2] * r]; };
    if (house?.anchors?.chimneyTop) perches.push(house.anchors.chimneyTop.getWorldPosition(this.v).toArray() as V3);
    for (const [name, args] of [['createButterflies', [14, [at(41, 11), at(36, -28), at(55, 30), at(24, 40), at(18, -55)]]], ['createBees', [[at(41, 13), at(47, 62), at(32, -34)]]], ['createBirds', [perches]], ['createPollen', []], ['createFireflies', []]] as const) {
      const a = await make<Asset>('Waking the bees', life, name, ...args); if (a) { this.scene.add(a.object); this.free.push(a); if ('startle' in a) this.birds = a as unknown as { startle(at: THREE.Vector3): void }; }
    }
    try { progress('Oiling the rifle', 1); await breathe(); const { createRifle } = await import('../rifle/index.ts'), { Weapon } = await import('../rifle/Weapon.ts'); this.weapon = new Weapon(await createRifle(), this.walker); this.weapon.colliders = this.colliders; this.weapon.rifle.object.visible = false; this.figure.add(this.weapon.rifle.object); const s = this.shots = new ShotFx(this.weapon.rifle.hard); for (const c of s.cases) this.scene.add(c); this.weapon.onShot = (x) => this.shoot(x); this.weapon.onEject = (p, v, q) => s.eject(p, v, q); this.weapon.guard = (p, d) => this.creatureAhead(p, d); this.cat = cat?.object.getWorldPosition(new THREE.Vector3()) ?? null; } catch (e) { console.error('world: rifle', e); }
    if (missing.length) console.info('world: not available yet:', [...new Set(missing)].join(', ')); progress('', 1);
  }

  weapon: Weapon | null = null; range: Range | null = null; shots: ShotFx | null = null; private cat: THREE.Vector3 | null = null; private birds: { startle(at: THREE.Vector3): void } | null = null; private ray = new THREE.Raycaster(); private gp = new THREE.Vector3(); private gn = new THREE.Vector3();
  /** A shot went off; what it met, how far away, and which thing it was. */
  onShot: (s: Shot) => void = () => {}; onImpact: (at: THREE.Vector3, what: Stuff, target: boolean) => void = () => {};
  /** Nobody shoots toward the cat. */
  private creatureAhead(p: THREE.Vector3, d: THREE.Vector3) { const c = this.cat; if (!c) return false; const v = this.gp.copy(c).sub(p), t = v.dot(d); return t > 0 && t < 40 && v.addScaledVector(d, -t).length() < 0.55 + t * 0.03; }
  /** Finds what stands in the way: a target, the ground, or anything that was built or has grown here. Leaves and living things are not asked. */
  private shoot(s: Shot) {
    const range = this.range, o = s.from, d = s.dir; this.shots?.muzzle(s.muzzle, d, this.walker.vel); this.birds?.startle(s.from); this.onShot(s); const h = range?.cast(o, d) ?? null; let t = h?.t ?? 60, what: Stuff | null = h?.stuff ?? null, ours = !!h, fixed = true; const p = this.gp, n = this.gn;
    const deep = (k: number) => { p.copy(o).addScaledVector(d, k); const l = p.length(), g = R + terrainHeight(p.x / l, p.y / l, p.z / l), w = pondDepthAt(p.x / l, p.y / l, p.z / l, W.puddle.value as number); return g + Math.max(0, w) - l; };
    for (let k = 0.2; k < t; k += 0.2) if (deep(k) > 0) { let a = k - 0.2, b = k; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (deep(m) > 0) b = m; else a = m; } t = b; ours = false; deep(b); const l = p.length(); what = pondDepthAt(p.x / l, p.y / l, p.z / l, W.puddle.value as number) > 0.004 ? 'water' : 'soil'; n.copy(p).normalize(); break; }
    this.ray.set(o, d); this.ray.near = 0.3;
    for (const q of this.placed) {
      if (q.hidden || q.asset.object === range?.object || (this.cat && q.c.distanceTo(this.cat) < 0.3)) continue; const v = p.copy(q.c).sub(o), a = v.dot(d); if (a < -q.r || a - q.r > t || v.addScaledVector(d, -a).length() > q.r) continue;
      for (const m of q.meshes as THREE.Mesh[]) { const mt = m.material as THREE.Material & { translucencyNode?: unknown }; if (!m.visible || (m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh || (m as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh || Array.isArray(mt) || mt.transparent || mt.translucencyNode !== undefined || !m.geometry.attributes.position) continue; this.ray.far = t; const x = this.ray.intersectObject(m, false)[0]; if (x && x.distance < t) { t = x.distance; ours = false; what = /metal|steel|tin/.test(mt.name) ? 'steel' : /rock|stone|plaster|brick|roof/.test(mt.name) ? 'stone' : 'wood'; if (x.face) n.copy(x.face.normal).transformDirection(m.matrixWorld); if (n.dot(d) > 0) n.negate(); fixed = q.asset.object !== this.mower?.object; } }
    }
    if (what) { p.copy(o).addScaledVector(d, t); if (ours && h) { p.copy(h.p); n.copy(h.n); } this.shots?.impact(p, n, d, what); if (!ours && fixed) range?.mark(what, 0, p, n); this.onImpact(p, what, ours && h!.target >= 0); }
    range?.shot(ours ? h : null, d);
  }
  private house: Asset | null = null; private trees: Asset[] = []; private none = new THREE.Matrix4();
  get hullMatrix() { return (this.mower?.anchors?.chassis ?? this.mower?.object)?.matrixWorld ?? this.none; }
  /** Teaches every material on the planet to get wet, and tells the rain where drops burst and drip. */
  dressWeather(fx: Fx) {
    const m = this.mower; if (m) { m.object.updateMatrixWorld(true); fx.setHull(surfacePoints(m.object, this.hullMatrix)); }
    fx.setDrips(dripPoints(this.trees.map((t) => t.object), this.house?.object ?? null));
    const dress = (o: THREE.Object3D | undefined, pick: (m: THREE.Material) => WetKind | null) => o?.traverse((x) => { const mm = (x as THREE.Mesh).material; for (const q of Array.isArray(mm) ? mm : mm ? [mm] : []) { const k = pick(q); if (k) wetten(q, k); } });
    const body = (q: THREE.Material): WetKind | null => (q.name === 'skin' ? 'skin' : q.name === 'hair' || q.name === 'watch' ? null : 'cloth');
    if (m) for (const a of [this.arms, this.driver]) dress(a?.object, body);
    dress(m?.object, (q) => (q.name === 'vinyl' || q.name === 'matte' ? 'sealed' : 'sealed'));
    for (const p of this.placed) dress(p.asset.object, (q) => ((q as THREE.Material & { translucencyNode?: unknown }).translucencyNode !== undefined ? 'leaf' : q.transparent ? null : q.name === 'metal' ? 'sealed' : 'porous'));
    for (const a of this.free) dress(a.object, (q) => ((q as THREE.Material & { translucencyNode?: unknown }).translucencyNode !== undefined ? 'leaf' : q.name === 'rock' ? 'porous' : null));
  }

  /** Set an asset on the terrain. `foot` = footprint radius: it settles to the mean height below it so nothing hovers. */
  private stand(a: Asset, s: Site, foot = 0, sink = -0.01) {
    const f = siteFrame(s.dir, s.heading); let h = terrainHeight(...s.dir);
    if (foot > 0) { let sum = h, low = h; for (let i = 0; i < 8; i++) { const c = Math.cos(i * 0.785) * foot / R, k = Math.sin(i * 0.785) * foot / R, t = terrainHeight(s.dir[0] + f.right[0] * c + f.back[0] * k, s.dir[1] + f.right[1] * c + f.back[1] * k, s.dir[2] + f.right[2] * c + f.back[2] * k); sum += t; low = Math.min(low, t); } h = (sum / 9 + low) / 2; }
    placeOnPlanet(a.object, f, R + h + sink); this.add(a);
  }
  /** Parent to an anchor. `ground` keeps the anchor's position but drops the object onto the real terrain. */
  private attach(a: Asset, anchor: THREE.Object3D, ground: boolean) {
    anchor.updateWorldMatrix(true, false); anchor.matrixWorld.decompose(a.object.position, a.object.quaternion, a.object.scale);
    if (ground) { const p = a.object.position, l = p.length(); p.setLength(Math.min(l + 0.2, R + terrainHeight(p.x / l, p.y / l, p.z / l))); } this.add(a);
  }
  private add(a: Asset) {
    const o = a.object; this.scene.add(o); o.updateMatrixWorld(true);
    for (const c of (a.colliders ?? []).filter((x) => 'x' in x)) { const w = (x: number, z: number): V3 => o.localToWorld(this.v.set(x, 0, z)).normalize().toArray() as V3; this.colliders.push({ a: w(c.x, c.z), b: w(c.x2 ?? c.x, c.z2 ?? c.z), r: c.r }); }
    const s = new THREE.Box3().setFromObject(o).getBoundingSphere(new THREE.Sphere()), meshes: THREE.Object3D[] = []; o.traverse((m) => { if ((m as THREE.Mesh).isMesh) meshes.push(m); });
    this.placed.push({ asset: a, meshes, c: s.center, r: Math.min(s.radius, 12), hidden: false });
  }

  /** Before the camera moves: the vehicle and its driver. */
  preCamera(sim: number, _dt: number, walk: WalkInput, yaw: number, pitch: number, camYaw: number | null) {
    const m = this.mower, s = this.p.state; if (!m) return; m.object.position.copy(this.p.pos); m.object.quaternion.copy(this.p.quat); m.apply(s, sim); m.object.updateMatrixWorld(true);
    const w = this.walker; this.weapon?.filter(walk); w.update(sim, this.p, this.hullMatrix, walk, yaw, pitch, camYaw); this.player.copy(w.seated ? this.p.pos : w.pos); this.weapon?.update(sim);
    const to = w.seated ? this.seat : this.figure; if (to && to !== this.arms?.object.parent) for (const a of [this.arms, this.driver]) if (a) to.add(a.object);
    if (!w.seated) { this.figure.matrix.copy(w.matrix); this.figure.updateMatrixWorld(true); }
    const pose = w.seated ? null : w.pose; this.arms?.holding?.(!!pose && this.weapon!.out > 0.02); this.arms?.pose(s, sim, U.time.value, pose); this.driver?.pose(s, sim, U.time.value, pose);
  }
  update(sim: number, dt: number, camera: THREE.PerspectiveCamera, elev: number, cutting: number, first: boolean) {
    const f = this.info, cp = camera.position; f.time = U.time.value; f.dt = dt; f.camera = camera; f.sunElevation = elev; f.night = U.night.value; f.gust = gustAt(cp, f.time);
    if (this.driver) { this.driver.setView?.(first); this.driver.object.visible = true; } if (this.arms) this.arms.object.visible = first || !!this.driver;
    this.clippings.update(this.p, cutting, sim, f.time);
    const cl = cp.length(), low = R - 0.45, hc = Math.acos(Math.min(1, low / cl));
    for (const o of this.placed) {
      const ol = o.c.length(), ang = Math.acos(THREE.MathUtils.clamp(cp.dot(o.c) / (cl * ol), -1, 1)), hidden = ang - o.r / R > hc + Math.acos(Math.min(1, low / (ol + o.r)));
      // layer 1 is seen by the shadow cameras only: a tree beyond the horizon still throws its evening shadow
      if (hidden !== o.hidden) { o.hidden = hidden; for (const m of o.meshes) m.layers.set(hidden ? 1 : 0); }
      if (!hidden) o.asset.update?.(f);
    }
    for (const a of this.free) a.update?.(f);
    this.range?.update(sim, this.player, this.walker.onFoot);
    this.lights(dt, cp, f.night);
  }
  private lights(dt: number, cp: THREE.Vector3, night: number) {
    const p = this.p, on = p.state.headlights ? 1 : 0; this.beamK += (on - this.beamK) * (1 - Math.exp(-dt * 11)); U.headlight.value = this.beamK;
    this.beam.intensity = 3.4 * this.beamK; this.beam.position.copy(p.pos).addScaledVector(p.up, 0.62).addScaledVector(p.fwd, 1.02); this.beam.target.position.copy(p.pos).addScaledVector(p.fwd, 5.2).addScaledVector(p.up, -0.75); this.beam.target.updateMatrixWorld(); this.beam.updateMatrixWorld();
    let best = 1e9; for (const l of this.lamps) { const d = l.distanceTo(cp); if (d < best) { best = d; this.lamp.position.copy(l); } }
    const flick = 0.94 + 0.06 * Math.sin(U.time.value * 7.3) * Math.sin(U.time.value * 11.9 + 1); let glow = night * 0.95 * flick * THREE.MathUtils.smoothstep(16 - best, 0, 5);
    const f = this.shots?.flash ?? 0; if (f > 0) { this.lamp.position.copy(this.shots!.at); glow = Math.max(glow, f * f * this.shots!.power * (1 + 11 * this.shots!.dark)); } this.lampI.value = this.lamp.intensity = glow; const q = this.lampOn.value as THREE.Vector4; q.set(this.lamp.position.x, this.lamp.position.y, this.lamp.position.z, f > 0 ? 0 : 1); this.lamp.updateMatrixWorld();
  }
  /** The eye closes a little when lamps are in play. */
  exposureBias(_c: THREE.PerspectiveCamera) { return 1 - 0.28 * this.beamK * U.night.value; }
}
