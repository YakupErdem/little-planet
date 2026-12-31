/** Owns the renderer, the world and the frame loop. */
import * as THREE from 'three/webgpu';
import { loadBaked } from './core/baked.ts';
import { PLANET_RADIUS as R } from './core/constants.ts';
import { Input } from './core/Input.ts';
import { breathe } from './core/breathe.ts';
import { CompileQueue, isWebKit } from './core/compileQueue.ts';
import { PRESETS, type PresetName, type Quality } from './core/quality.ts';
import { siteDir, type V3 } from './core/sphere.ts';
import { U, W } from './core/uniforms.ts';
import { GrassSystem } from './grass/GrassSystem.ts';
import { createSkyEnvironment } from './materials/environment.ts';
import { CameraRig } from './player/CameraRig.ts';
import { Pipeline } from './post/Pipeline.ts';
import { Clouds } from './sky/Clouds.ts';
import { KeyLight } from './sky/KeyLight.ts';
import { createSkyDome } from './sky/SkyDome.ts';
import { exposureFor, sunElevationAt } from './sky/exposure.ts';
import { MowerPhysics, setGrassLoad, type DriveInput } from './vehicle/MowerPhysics.ts';
import { CutMask } from './world/CutMask.ts';
import { SITES } from './world/layout.ts';
import { createTerrain } from './world/Terrain.ts';
import type { WalkInput } from './player/walk/Walker.ts';
import { World } from './world/World.ts';
import { Soundscape, type AudioFrame } from './audio/index.ts';
import { ecologyAt } from './core/baked.ts';
import { gustAt } from './core/wind.ts';
import { PerfMonitor } from './core/PerfMonitor.ts';
import { Fx } from './weather/Fx.ts';
import { Wade } from './weather/Wade.ts';
import { WeatherManager, type Preset, type Solar } from './weather/WeatherManager.ts';

export type Progress = (label: string, k: number) => void;

export class App {
  readonly renderer: THREE.WebGPURenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.05, 260);
  readonly physics = new MowerPhysics(); readonly input: Input; readonly rig: CameraRig; readonly perf = new PerfMonitor();
  quality: Quality; readonly weather = new WeatherManager(); fx!: Fx; private camPrev = new THREE.Vector3(); private camVel = new THREE.Vector3(); world!: World; cut!: CutMask; grass!: GrassSystem;
  audio: Soundscape | null = null; private af!: AudioFrame; private aDir = new THREE.Vector3();
  private key!: KeyLight; private clouds!: Clouds; private pipe!: Pipeline; private sky!: THREE.Mesh;
  private snap = 0; private last = 0; private exposure = -1; private drive: DriveInput = { throttle: 0, steer: 0, brake: false, boost: false }; private focus = new THREE.Vector3(); private vp = new THREE.Matrix4();
  /** Menu state: the world runs, the player does not. */
  attract = true; paused = false; dynamicResolution = true; onFrame: (dt: number) => void = () => {};
  /** Scripted input for automated tests; null = real keyboard. */
  script: Partial<DriveInput> | null = null; walkScript: Partial<WalkInput> | null = null; private walkIn: WalkInput = { x: 0, z: 0, run: false, crouch: false, jump: false };
  /** Tracks of the boots for the mowing mask: heel, toe, pressure. */
  private wade!: Wade;
  private soles = [0, 1].map(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), w: 0, fwd: new THREE.Vector3() }));
  private fixedDt = 0; /** seconds G has been down; -1 once that has been answered */ gHeld = 0;

  constructor(canvasParent: HTMLElement, preset: PresetName) {
    const q = new URLSearchParams(location.search);
    this.quality = { ...PRESETS[preset] };
    this.renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL: q.has('webgl'), powerPreference: 'high-performance' });
    canvasParent.append(this.renderer.domElement); this.input = new Input(this.renderer.domElement); this.rig = new CameraRig(this.camera);
  }
  /** Internal resolution relative to the output. */
  get scale() { return this.pipe?.getScale() ?? 1; }
  get backend() { return (this.renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL2'; }

  async init(progress: Progress) {
    progress('Reading the land', 0.05); await Promise.all([loadBaked(), this.renderer.init()]);
    const r = this.renderer; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false; this.resize(); addEventListener('resize', () => this.resize());
    (this.scene as THREE.Scene & { environmentNode: unknown }).environmentNode = createSkyEnvironment();
    const q = this.quality;
    this.key = new KeyLight(this.scene, { near: q.shadowNear, far: q.shadowFar, taps: q.shadowTaps, farEvery: q.shadowFarEvery, webgl: this.backend === 'WebGL2' });
    this.cut = new CutMask(r); this.clouds = new Clouds(q.cloudScale, q.cloudSteps); this.sky = createSkyDome(this.clouds); this.scene.add(this.sky);
    progress('Shaping hills', 0.12); await breathe(); this.scene.add(createTerrain(this.cut));
    progress('Sowing grass', 0.2); await breathe(); this.grass = new GrassSystem(this.cut, q); this.scene.add(this.grass.group);
    this.world = new World(this.scene, this.cut, q, this.physics); await this.world.build((l, k) => progress(l, 0.25 + k * 0.5));
    this.fx = new Fx(q); this.fx.shot = this.world.shots; this.wade = new Wade(this.fx); this.world.dressWeather(this.fx); this.weather.onStrike = (s) => { this.fx.strike(s, this.camera.position); this.audio?.thunder(s); };
    const trees = [SITES.apple, SITES.birchA, SITES.birchB, SITES.birchC, SITES.pineA, SITES.pineB, SITES.pineC, SITES.deadTree].map((x) => x.dir), p = this.physics;
    this.audio = new Soundscape({ oak: SITES.oak.dir, house: SITES.house.dir, trees, clothesline: SITES.clothesline.dir }); p.onBump = (k) => this.audio?.bump(k); this.wireRifle();
    this.af = { state: p.state, dt: 0, time: 0, listenerPos: this.camera.position, listenerForward: this.aDir, listenerUp: U.camUp.value, mowerPos: p.pos, mowerFwd: p.fwd, mowerUp: p.up, sunElevation: 0, gust: 0, cutting: 0, surface: { gravel: 0, soil: 0 }, firstPerson: true, sky: { rain: 0, puddle: 0, leaf: 0, drip: 0, calm: 1, spray: 0 }, self: { exertion: 0, flow: 0 } };
    this.physics.colliders = this.world.walker.colliders = this.world.colliders; this.wireWalker(); this.physics.place(SITES.start.dir, SITES.start.heading);
    this.rig.set({ mode: 'orbit', shot: 0 }); this.tick(1 / 60, true);
    progress('Waiting for the light', 0.8); await breathe();
    const device = (r.backend as unknown as { device?: GPUDevice }).device, queue = new CompileQueue(device, Number(new URLSearchParams(location.search).get('lanes') ?? (isWebKit() ? 1 : 0)));
    queue.onProgress = (n, of) => progress(`Waiting for the light, ${n} of ${of}`, 0.8 + 0.13 * (n / of));
    // One lit stand-in creates the shadow maps, which the haze pass samples. Compiling the scene itself here would be wasted: outside its pass every shader comes out different.
    const seed = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), new THREE.MeshStandardNodeMaterial()); seed.receiveShadow = true; seed.frustumCulled = false;
    const away = this.scene.children.filter((o) => o.visible && !(o as THREE.Light).isLight && !o.getObjectByProperty('isLight', true)); for (const o of away) o.visible = false;
    this.scene.add(seed); await queue.watch(r.compileAsync(this.scene, this.camera), 45000); this.scene.remove(seed); for (const o of away) o.visible = true;
    this.pipe = new Pipeline(r, this.scene, this.camera, this.key, q, this.fx);
    const undo = this.showAll(); await queue.watch(this.pipe.compile(r), 45000);
    progress('Waiting for the light', 0.93); await breathe();
    // Drivers finish compiling when a pipeline is first used, so the veil only lifts once the GPU has really drawn all of it
    const settled = () => atMost(20000, device?.queue.onSubmittedWorkDone() ?? breathe());
    nodeFrame(r).update(); r.info.reset(); this.pipe.render(this.camera); undo(); await settled(); for (let i = 0; i < 8; i++) { nodeFrame(r).update(); this.frame(1 / 60); await (i % 3 === 2 ? settled() : breathe()); }
    progress('', 1); this.last = performance.now(); r.setAnimationLoop(() => this.loop());
  }

  /** Makes everything draw, hidden or not, so that no shader has to compile in the middle of a drive. Returns the way back. */
  private showAll() {
    const undo: (() => void)[] = [];
    const visit = (o: THREE.Object3D) => {
      const { visible, frustumCulled } = o, mask = o.layers.mask, g = (o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry | undefined, n = g?.instanceCount;
      if (g && !g.attributes?.position) return;
      undo.push(() => { o.visible = visible; o.frustumCulled = frustumCulled; o.layers.mask = mask; if (g && n === 0) g.instanceCount = 0; });
      if ((o as THREE.Light).isLight) return; // the set of lights is part of every shader: leave it as it is in play
      o.visible = true; o.frustumCulled = false; if (mask === 2) o.layers.set(0); if (g && n === 0) g.instanceCount = 1;
    }; this.scene.traverse(visit); this.fx.show(true);
    return () => { for (const f of undo) f(); this.fx.show(false); };
  }

  /** Output size is capped by the preset; TAAU fills the gap to the internal resolution. */
  resize() {
    const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, this.quality.maxOutputHeight / h);
    this.renderer.setPixelRatio(Math.max(0.5, dpr)); this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  private loop() {
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    if (this.fixedDt < 0) return;
    this.perf.begin(this.renderer); this.frame(dt); this.perf.end(this.renderer, dt);
    if (this.dynamicResolution && !this.rig.photo) { const s = this.perf.suggestScale(this.pipe.getScale(), this.quality); if (s) this.pipe.setScale(s); }
  }
  /** One simulation + render step. */
  frame(dt: number) { this.tick(dt, false); this.renderer.info.reset(); this.clouds.update(this.renderer, this.camera, this.renderer.domElement.width, this.renderer.domElement.height, this.rig.cut); this.pipe.render(this.camera); this.input.endFrame(); }

  private tick(dt: number, warm: boolean) {
    const p = this.physics, i = this.input, s = p.state, photo = this.rig.photo, d = this.drive, slow = this.world.range?.slow ?? 1, sim = photo || this.paused ? 0 : dt * slow;
    U.dt.value = photo ? dt * 0.12 : dt * slow; U.time.value += U.dt.value; U.frame.value = (U.frame.value + 1) % 4096;
    this.weather.update(photo ? dt * 0.12 : dt, this.camera.position);
    const live = !this.attract && !photo && i.enabled;
    d.throttle = live ? i.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) : 0; d.steer = live ? i.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) : 0; d.brake = live ? i.key('Space') : this.attract; d.boost = live && i.key('ShiftLeft', 'ShiftRight');
    if (this.script && !photo) Object.assign(d, this.script);
    const wk = this.world.walker, wi = this.walkIn, foot = !wk.seated; if (wk.mode !== 'seat') { d.throttle = 0; d.steer = 0; d.brake = true; d.boost = false; s.bladesOn = false; }
    wi.x = live ? i.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) : 0; wi.z = live ? i.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) : 0; wi.run = live && i.key('ShiftLeft', 'ShiftRight'); wi.crouch = live && i.key('ControlLeft', 'ControlRight', 'KeyX'); wi.jump = live && i.key('Space'); if (this.walkScript && !photo) Object.assign(wi, this.walkScript);
    { const w = this.world.weapon; if (w) { if (live && i.key('KeyG')) { if (this.gHeld >= 0) this.gHeld += dt; if (this.gHeld > 0.32) { this.gHeld = -1; w.hold(true); } } else this.gHeld = 0; if (w.free) { w.look(i.dx, i.dy, i.wheel); i.dx = i.dy = i.wheel = 0; } } }
    if (sim > 0) p.update(sim, d);
    this.cut.update(this.renderer, p.stamps, p.fwd, s.bladesOn && p.engineOn && s.bladeSpeed > 0.45 ? 1 : 0, sim, foot ? this.tracks() : undefined);
    const cutting = this.cut.fresh; setGrassLoad(cutting);
    let camYaw: number | null = null; if (foot && this.rig.mode !== 'first') { this.camera.getWorldDirection(this.aDir); camYaw = wk.angleOf(this.aDir); }
    this.world.preCamera(sim, dt, wi, this.rig.yaw * (Math.PI / 180), this.rig.pitch * (Math.PI / 180), camYaw); if (foot && wk.seated) this.rig.adopt(wk.lookYaw, wk.lookPitch);
    this.rig.update(dt, p, i, wk);
    const c = this.camera; c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    U.camPos.value.copy(c.position); U.camUp.value.copy(c.position).normalize(); U.camDip.value = Math.acos(Math.min(1, (R - 0.1) / c.position.length()));
    this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); U.prevViewProj.value.copy(warm || this.rig.cut ? this.vp : U.viewProj.value); U.viewProj.value.copy(this.vp);
    U.mowerPos.value.copy(p.pos); U.mowerFwd.value.copy(p.fwd); U.mowerRight.value.copy(p.right); U.mowerVel.value.copy(p.vel); U.bladeSpin.value = s.bladeSpeed;
    const e = sunElevationAt(c.position) * (180 / Math.PI); U.night.value = THREE.MathUtils.smoothstep(-e, 4, 24);
    this.focus.copy(foot ? wk.pos : p.pos); if (c.position.distanceTo(this.focus) > 6) this.focus.copy(c.position).setLength(R); this.key.update(this.focus);
    if (dt > 0 && !this.rig.cut && !warm) this.camVel.copy(c.position).sub(this.camPrev).divideScalar(dt); else this.camVel.set(0, 0, 0); if (this.camVel.lengthSq() > 900) this.camVel.set(0, 0, 0); this.camPrev.copy(c.position);
    this.sky.position.copy(c.position); this.sky.updateMatrixWorld(); this.grass.update(c);
    this.world.update(sim, dt, c, e, cutting, this.rig.mode === 'first' && !photo);
    // exposure: eye-like adaptation, faster to brightness than to darkness
    const base = exposureFor(c.position) * this.world.exposureBias(c); if (this.rig.cut) { this.snap = 0.5; this.pipe?.resetMeter(); } this.snap -= dt;
    // the place sets the exposure, the light meter bends it: up in deep shade, down against the sun
    const dark = (W.storm.value as number) * (1 - (U.night.value as number)); // nor does the meter brighten a storm
    const m = this.pipe?.metered ?? 0, bend = m > 0 ? THREE.MathUtils.clamp((0.155 * (1 - 0.7 * dark) * (1 - 0.62 * (U.night.value as number)) / (m * base)) ** 0.42, 0.72 - 0.26 * dark, 2.1) : 1, bright = this.pipe?.meteredMean ?? 0, guard = bright > 0 ? THREE.MathUtils.clamp((0.82 * (1 - 0.4 * dark) / (bright * base * bend)) ** 0.85, 0.06, 1) : 1, held = this.world.weapon?.dof ?? 0, target = Math.log(base * bend * guard) + (held > 0 && this.rig.mode === 'first' ? held * (0.16 + 0.42 * THREE.MathUtils.clamp(this.camera.getWorldDirection(this.aDir).dot(U.sunDir.value as THREE.Vector3) + 0.35, 0, 1) * (1 - (U.night.value as number))) : 0); if (this.exposure < -90 || warm || this.rig.cut) this.exposure = target; else this.exposure += (target - this.exposure) * (1 - Math.exp(-dt * (this.snap > 0 ? 14 : target < this.exposure ? 2.4 : held > 0.1 ? 1.8 : 0.9)));
    if (this.pipe) { const w = this.world.weapon, s = this.pipe.sight.value as THREE.Vector4, first = this.rig.mode === 'first' && !photo; this.pipe.dofK.value = first && w ? w.dof : 0; this.pipe.dofF.value = w?.focus ?? 1; s.w = first && w ? w.sight : 0; if (s.w > 0) { this.aDir.copy(w!.eyepiece).applyMatrix4(this.vp); s.x = this.aDir.x * 0.5 + 0.5; s.y = 0.5 - this.aDir.y * 0.5; s.z = w!.eyeRadius / (2 * Math.tan(c.fov * Math.PI / 360)); } const h = this.pipe.shimmer.value as THREE.Vector4; h.w = w && w.out >= 1 ? Math.min(1, w.warmth * 1.6) * (1 - 0.6 * w.sight) : 0; if (h.w > 0) { w!.muzzle(this.aDir); const d = this.aDir.distanceTo(c.position); this.pipe.shimmerD.value = d * 1.02; this.aDir.applyMatrix4(this.vp); h.x = this.aDir.x * 0.5 + 0.5; h.y = 0.5 - this.aDir.y * 0.5; h.z = 0.075 / (d * 2 * Math.tan(c.fov * Math.PI / 360)); if (this.aDir.z > 1) h.w = 0; } }
    if (this.pipe) { const nd = 1 - 0.42 * THREE.MathUtils.smoothstep(38 - e, 0, 38); this.pipe.skyND.value = nd; this.pipe.exposure.value = Math.exp(this.exposure) * (1 + (1 / nd - 1) * 0.75); this.pipe.blurAmount.value = photo ? 0 : Math.min(1.4, 1 / 60 / Math.max(dt, 1e-3)) ; this.pipe.shutter.value = 0.5; }
    this.wade.update(sim, p, foot ? wk.feet : null, wk.vel);
    this.fx.update(U.dt.value, 2 / (c.projectionMatrix.elements[5]! * this.renderer.domElement.height), c.position, this.camVel, this.world.hullMatrix, Math.exp(Math.max(-20, this.exposure)), this.weather.reducedFlashing);
    if (this.audio && !warm) {
      const rg = this.world.range; if (rg) { this.audio.rails(rg.rail, rg.parts.centre); rg.rail = 0; }
      const f = this.af, m = p.pos, l = m.length(); f.dt = dt; f.time = U.time.value; this.camera.getWorldDirection(this.aDir); f.sunElevation = e; f.gust = gustAt(c.position, f.time); f.cutting = s.bladeSpeed > 0.45 ? cutting : 0;
      f.surface.gravel = s.onGravel; f.surface.soil = ecologyAt(m.x / l, m.y / l, m.z / l, 0); f.firstPerson = this.rig.mode === 'first' && !photo; const q = f.sky; q.rain = W.rain.value; q.puddle = W.puddle.value; q.drip = W.drip.value; q.leaf = W.wetLeaf.value; q.calm = this.weather.calm; q.spray = this.wade.spray; f.self.exertion = wk.exertion; f.self.flow = Math.cos(wk.pose.breath * 1.45 + 0.3) * (0.4 + 0.6 * wk.exertion); this.audio.update(f);
    }
    if (!warm) this.onFrame(dt);
  }

  private tracks() {
    this.world.walker.feet.forEach((f, i) => { const s = this.soles[i]!; s.a.copy(f.p).addScaledVector(f.fwd, -0.035); s.b.copy(f.p).addScaledVector(f.fwd, 0.105); s.fwd.copy(f.fwd); s.w = f.w * (1 - Math.min(1, f.lift * 14)); }); return this.soles;
  }
  /** Get off the machine, or back on. Returns what happened, for the caption. */
  mount(): 'off' | 'on' | 'blocked' | 'far' | 'busy' { const w = this.world.walker; if (w.seated) return w.mode === 'halt' ? 'busy' : w.leave(this.physics) ? 'off' : 'blocked'; if (w.busy) return 'busy'; return w.enter(this.physics) ? 'on' : 'far'; }
  private wireWalker() {
    const w = this.world.walker, p = this.physics;
    w.onStep = (e) => { this.audio?.footstep(this.wade.step(e, w.vel, w.speed > 2.1)); }; w.onJump = () => this.audio?.mount('jump');
    w.onMount = (what, side) => { this.audio?.mount(what); if (what === 'leave') { p.engineOn = false; this.audio?.ignition(false); } else if (what === 'push') p.nudge(-0.05, side * -0.12); else if (what === 'ground') p.nudge(-0.1, side * -0.05); else if (what === 'plate') p.nudge(0.07, side * 0.22); else if (what === 'sit') p.nudge(0.13, side * -0.08); else if (what === 'seated') { p.engineOn = true; this.audio?.ignition(true); } };
  }

  /** What the rifle and the range do is heard here. */
  private wireRifle() {
    const W = this.world, g = W.weapon, r = W.range, a = this.audio!; if (!g) return; g.onCue = (n, s) => a.cue(n, s); W.onShot = () => a.shot(); if (W.shots) W.shots.onCase = (at, k) => { if (at.distanceTo(this.camera.position) < 6) a.cue('case', k); };
    W.onImpact = (at, what, target) => { if (target) return; a.hit(what === 'steel' ? 'stone' : what === 'wood' ? 'splinter' : what === 'cloth' || what === 'leaf' ? 'hay' : what, at, 0.55); };
    if (r) r.onSound = (k, at, stuff, s) => { if (k === 'ring') a.hit('ring', at, 1, s); else if (k === 'shatter') a.hit(stuff === 'glass' ? 'glass' : stuff === 'wood' ? 'thud' : 'clay', at, 1); else if (k === 'bits') a.hit(stuff === 'glass' ? 'bitsGlass' : stuff === 'wood' ? 'bitsWood' : 'bitsClay', at, s); else a.hit(k, at, s); };
  }

  /** Test hooks used by tools/play.mjs. */
  readonly debug = {
    /** On foot at a place, rifle in hand. */
    arm: async (elev: number, az: number, heading: number) => { this.debug.teleport(elev, az, heading); this.rig.set({ mode: 'first', yaw: 0, pitch: -8 }); await this.debug.step(4); this.mount(); await this.debug.step(190); this.world.walker.lookPitch = -0.06; this.world.weapon!.drawIt(); await this.debug.step(110); },
    /** Points the eyes at a place. */
    aimAt: (p: THREE.Vector3) => { const w = this.world.walker, d = p.clone().sub(w.eye).normalize(); w.lookYaw = w.angleOf(d); w.lookPitch = Math.asin(THREE.MathUtils.clamp(d.dot(w.up), -1, 1)); },
    freeze: (on: boolean) => { this.fixedDt = on ? -1 : 0; this.last = performance.now(); },
    step: async (n: number, dt = 1 / 60) => { for (let i = 0; i < n; i++) { nodeFrame(this.renderer).update(); this.frame(dt); if (i % 4 === 3) await breathe(); } },
    teleport: (elev: number, az: number, heading: number) => { this.physics.place(siteDir(elev, az), heading); this.rig.set({}); },
    weather: (w: Preset, wet?: number) => this.weather.jump(w, wet), sun: (s: Solar) => { const c = this.camera; c.getWorldDirection(this.aDir); this.weather.jumpSun(s, c.position, this.aDir.clone()); this.exposure = -100; },
    /** Lightning straight ahead. */
    strike: (dist = 420) => { const c = this.camera, u = c.position.clone().normalize(), d = c.getWorldDirection(new THREE.Vector3()), z = new THREE.Vector3(0.3, 1, 0.2).cross(u).normalize(), y = u.clone().cross(z); this.weather.strike(u, dist, Math.atan2(d.dot(y), d.dot(z)) + 0.12); },
    pose: () => ({ pos: this.physics.pos.toArray(), speed: this.physics.state.speed, elev: sunElevationAt(this.physics.pos) * 57.2958, contact: [...this.physics.state.contact], up: this.physics.up.dot(this.physics.pos.clone().normalize()), rpm: this.physics.state.rpm, mown: this.cut.mownArea, metered: (this.pipe?.metered ?? 0) * Math.exp(this.exposure), bright: (this.pipe?.meteredMean ?? 0) * Math.exp(this.exposure) }),
    freeCam: (elev: number, az: number, heading: number, height: number, pitch: number, fov: number) => { this.rig.photo = false; this.rig.togglePhoto(); this.rig.placePhoto(siteDir(elev, az) as V3, heading, height, pitch, fov); },
  };
}
/** Per-frame nodes (passes, temporal filters) only advance on animation ticks; manual stepping must do it explicitly. */
const nodeFrame = (r: THREE.WebGPURenderer) => (r as unknown as { _nodes: { nodeFrame: { update(): void } } })._nodes.nodeFrame;
/** Some browsers never settle a GPU promise. Loading must go on without it: the work is then done at first use. */
const atMost = (ms: number, p: Promise<unknown>) => Promise.race([p.catch(() => {}), new Promise<void>((r) => setTimeout(r, ms))]);
// three yields between shaders with scheduler.yield(), or with requestAnimationFrame where that is missing (Safari). The latter stops in a covered window.
const sch = ((globalThis as unknown as { scheduler?: { yield?: () => Promise<void> } }).scheduler ??= {}); sch.yield ??= breathe;
