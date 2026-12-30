/**
 * The single shadow-casting key light. By day it is the sun, whose colour is evaluated per surface
 * point; deep in the night it becomes the moon. Swapping happens while neither reaches the view.
 * Two fixed-orientation shadow cascades: a detailed box around the player and one for the whole planet.
 */
import * as THREE from 'three/webgpu';
import { SHADOW_LAYER } from '../core/shadowProxy.ts';
import { TSL, type N } from '../core/tsl.ts';
import { U, W } from '../core/uniforms.ts';
import { sun } from './sun.ts';
import { sunColorAt } from '../core/shaderLib.ts';
import { cloudShadow } from './Clouds.ts';
import { SUN_DIR, dot, type V3 } from '../core/sphere.ts';
const { Fn, shadow, positionWorld, normalWorld, vec2, vec3, float, mix, smoothstep, abs, max, dot: tdot, normalize, screenCoordinate, interleavedGradientNoise, texture, ivec2, select, vogelDiskSample, clamp } = TSL;

const WHOLE = 31; // half-extent of the planet cascade, covers treetops

/** Percentage-closer soft shadows: contact-hard, opening with blocker distance like a 0.53 degree sun. */
const pcss = (extent: number, depthRange: number, size: number, taps: number, webgl: boolean) => ({ depthTexture, shadowCoord }: N): N => {
  const rot = interleavedGradientNoise(screenCoordinate.xy.add(U.frame.mod(16).mul(5.588238))).mul(6.2831853);
  const search = float(0.12 / (extent * 2)), z = shadowCoord.z;
  let gap: N = float(0); // metres to the average blocker; stays 0 (crisp edge) when none is found
  if (webgl) {
    // GLSL cannot read raw depth through a shadow sampler: bracket the distance with comparisons moved towards the light
    const steps = [0.05, 0.4, 1.6, 5, 13];
    steps.forEach((m, i) => {
      const lit = texture(depthTexture, shadowCoord.xy.add(vogelDiskSample(i, steps.length, rot).mul(search))).compare(z.sub(m / depthRange));
      gap = gap.add(lit.oneMinus().mul(m - (steps[i - 1] ?? 0)));
    });
  } else {
    let sum: N = float(0), cnt: N = float(0);
    for (let i = 0; i < 4; i++) {
      const p = shadowCoord.xy.add(vogelDiskSample(i, 4, rot).mul(search));
      const d = texture(depthTexture).load(ivec2(clamp(p, 0, 0.9999).mul(size))).r;
      const hit = select(d.lessThan(z.sub(0.0004)), 1, 0);
      sum = sum.add(d.mul(hit)); cnt = cnt.add(hit);
    }
    gap = max(z.sub(sum.div(max(cnt, 1))), 0).mul(cnt.min(1)).mul(depthRange);
  }
  const radius = clamp(gap.mul(0.0115), 0.0035, 0.16).div(extent * 2).max(1.1 / size);
  let s: N = float(0);
  for (let i = 0; i < taps; i++) s = s.add(texture(depthTexture, shadowCoord.xy.add(vogelDiskSample(i, taps, rot).mul(radius))).compare(z));
  return s.div(taps);
};

class CascadeLight extends THREE.Object3D {
  target = new THREE.Object3D();
  castShadow = true;
  shadow: THREE.DirectionalLightShadow;
  constructor(shadowTemplate: THREE.DirectionalLightShadow) { super(); this.shadow = shadowTemplate; }
}

class DualShadowNode extends (THREE as N).ShadowBaseNode {
  static get type() { return 'DualShadowNode'; }
  near: CascadeLight; far: CascadeLight; nearHalf: number; nearNode: N; farNode: N; center: N;
  constructor(light: THREE.DirectionalLight, nearSize: number, farSize: number, nearHalf: number, taps: number, webgl: boolean) {
    super(light);
    const mk = (half: number, size: number) => {
      const s = light.shadow.clone();
      Object.assign(s.camera, { left: -half, right: half, top: half, bottom: -half, near: 0.1, far: 90 });
      s.camera.layers.enable(1); s.camera.layers.enable(SHADOW_LAYER); s.camera.updateProjectionMatrix(); s.mapSize.set(size, size);
      s.bias = 0; s.normalBias = 0;
      (s as N).filterNode = pcss(half, 90, size, taps, webgl); (s as N).shadowNode = undefined;
      return new CascadeLight(s);
    };
    this.nearHalf = nearHalf;
    this.near = mk(nearHalf, nearSize); this.far = mk(WHOLE, farSize);
    this.near.shadow.bias = -0.00005; this.near.shadow.normalBias = 2 * (2 * nearHalf / nearSize); // two texels: a plane must not shadow itself across the filter
    this.far.shadow.bias = -0.00016; this.far.shadow.normalBias = 1.3 * (2 * WHOLE / farSize);
    this.nearNode = shadow(this.near, this.near.shadow); this.farNode = shadow(this.far, this.far.shadow);
    this.center = TSL.uniform(new THREE.Vector3());
  }
  setup(): N {
    return Fn((builder: N) => {
      this.setupShadowPosition(builder);
      const d = positionWorld.sub(this.center).length();
      const k = smoothstep(this.nearHalf * 0.8, this.nearHalf * 0.97, d);
      const out = float(1).toVar();
      TSL.If(k.lessThan(0.001), () => { out.assign(this.nearNode); }).ElseIf(k.greaterThan(0.999), () => { out.assign(this.farNode); }).Else(() => { out.assign(mix(this.nearNode, this.farNode, k)); });
      return out;
    })();
  }
}

export interface ShadowQuality { webgl?: boolean; near: number; far: number; taps: number; farEvery: number }

export class KeyLight {
  readonly light = new THREE.DirectionalLight(0xffffff, 1);
  private node: DualShadowNode & N;
  private dir = new THREE.Vector3(); private m = new THREE.Matrix4(); private inv = new THREE.Matrix4(); private v = new THREE.Vector3();
  private tick = 0; private isMoon = false; private turn = 0;
  private farEvery: number;
  constructor(scene: THREE.Scene, q: ShadowQuality, nearHalf = 5.2) {
    this.farEvery = q.farEvery;
    const l = this.light;
    l.castShadow = true; l.position.set(...SUN_DIR).multiplyScalar(60);
    const moon = vec3(0.62, 0.78, 1).mul(U.moonE).mul(smoothstep(-0.12, 0.05, tdot(normalize(positionWorld), U.moonDir)));
    (l as N).colorNode = mix(sunColorAt(positionWorld).mul(cloudShadow(positionWorld)), moon, U.keyIsMoon).mul(U.keyFade).mul(W.sunAtt);
    this.node = new DualShadowNode(l, q.near, q.far, nearHalf, q.taps, q.webgl ?? false) as N;
    (l.shadow as N).shadowNode = this.node;
    this.node.far.shadow.autoUpdate = false; this.node.far.shadow.needsUpdate = true;
    scene.add(l, l.target, this.node.near, this.node.near.target, this.node.far, this.node.far.target);
    this.setDirection(SUN_DIR);
    void abs; void normalWorld; void vec2;
  }
  /** Binary far-cascade visibility at a world position, for the haze pass. Only valid once the shadow map exists. */
  sampleFar(p: N): N {
    const s = this.node.far.shadow, map = (s.map as N)?.depthTexture;
    if (!map) return float(1);
    const c = this.farMatrix.mul(TSL.vec4(p, 1));
    return texture(map, vec2(c.x, c.y.oneMinus())).compare(c.z.sub(0.0004)).x;
  }
  private farMatrix = TSL.uniform(new THREE.Matrix4());
  private setDirection(d: V3) {
    this.dir.set(...d); this.light.position.copy(this.dir).multiplyScalar(60); this.light.target.position.set(0, 0, 0);
    this.m.lookAt(this.dir, new THREE.Vector3(), new THREE.Vector3(0, 0, 1)); this.inv.copy(this.m).invert();
    this.place(this.node.far, new THREE.Vector3()); this.node.far.shadow.needsUpdate = true;
  }
  private place(c: CascadeLight, center: THREE.Vector3) {
    const cam = c.shadow.camera as THREE.OrthographicCamera, texel = (cam.right - cam.left) / c.shadow.mapSize.x;
    this.v.copy(center).applyMatrix4(this.inv);
    this.v.x = Math.floor(this.v.x / texel) * texel; this.v.y = Math.floor(this.v.y / texel) * texel;
    this.v.applyMatrix4(this.m);
    c.up.set(0, 0, 1); c.shadow.camera.up.set(0, 0, 1);
    c.target.position.copy(this.v); c.position.copy(this.v).addScaledVector(this.dir, 45);
    c.updateMatrixWorld(); c.target.updateMatrixWorld();
  }
  /** `focus` is the player position; also decides which body lights the visible world. */
  update(focus: THREE.Vector3) {
    const e = Math.asin(dot([focus.x, focus.y, focus.z], sun.dir) / focus.length()) * (180 / Math.PI);
    if (!this.isMoon && e < -47) this.isMoon = true; else if (this.isMoon && e > -43) this.isMoon = false;
    const want = this.isMoon ? sun.moon : sun.dir; if (Math.abs(dot(want, this.dir.toArray() as V3)) < 0.9999999) { if (++this.turn % 2 === 0 || dot(want, this.dir.toArray() as V3) < 0.999) this.setDirection(want); }
    U.keyIsMoon.value = this.isMoon ? 1 : 0;
    U.keyFade.value = this.isMoon ? THREE.MathUtils.smoothstep(-e, 43, 56) : THREE.MathUtils.smoothstep(e, -47, -40);
    this.farMatrix.value.copy(this.node.far.shadow.matrix); this.node.center.value.copy(focus);
    this.place(this.node.near, focus);
    if (this.tick++ % this.farEvery === 0) this.node.far.shadow.needsUpdate = true;
  }
}
