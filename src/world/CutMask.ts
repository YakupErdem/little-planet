/**
 * Persistent mowing state of the whole planet in one octahedral texture.
 *   R cut amount, G tyre compression (recovers slowly), BA lay direction in the surface tangent basis.
 * Each frame the swept footprint of the deck and the four tyres is stamped by a ping-pong pass that
 * evaluates true 3D distances per texel, so strokes are continuous across the octahedral folds.
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { CUT_SIZE, PLANET_RADIUS } from '../core/constants.ts';
import { octDir, octUv } from '../core/shaderLib.ts';
import { MOWER } from '../vehicle/spec.ts';
import { octEncode } from '../core/sphere.ts';
const { Fn, uniform, uniformArray, texture, uv, vec2, vec4, float, dot, clamp, max, smoothstep, normalize, cross, vec3, mix } = TSL;

/** Tangent basis used to store lay directions. */
export const layBasis = (dir: N): { t: N; b: N } => { const t = normalize(cross(dir, vec3(0.31, 0.2, 0.93))); return { t, b: cross(dir, t) }; };

const GRID = 512; // coarse CPU copy: how much uncut grass is under the deck right now

export class CutMask {
  private a: THREE.RenderTarget; private b: THREE.RenderTarget; private quad: THREE.QuadMesh; private src: N;
  /** TextureNode; its value always points at the latest state. */
  readonly node: N;
  private seg = Array.from({ length: 14 }, () => new THREE.Vector4());
  private uSeg = uniformArray(this.seg); private uFwd = uniform(new THREE.Vector3()); private uCut = uniform(0); private uStep = uniform(new THREE.Vector3(0, 0, -1)); private uFoot = uniform(new THREE.Vector2()); private uDecay = uniform(0);
  private acc = 0; private first = true; private coarse = new Uint8Array(GRID * GRID);
  /** Uncut coverage under the deck this frame, 0..1, and total mown area in m^2. */
  fresh = 0; mownArea = 0;

  constructor(renderer: THREE.WebGPURenderer) {
    const mk = () => { const rt = new THREE.RenderTarget(CUT_SIZE, CUT_SIZE, { depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); rt.texture.name = 'CutMask'; return rt; };
    this.a = mk(); this.b = mk();
    this.src = texture(this.a.texture); this.node = texture(this.a.texture);
    const mat = new THREE.NodeMaterial();
    mat.fragmentNode = Fn(() => {
      const old = this.src.sample(uv()).level(0).toVar(), dir = octDir(uv(), CUT_SIZE), p = dir.mul(PLANET_RADIUS);
      const segDist = (i: number) => { const s = this.uSeg.element(i * 2), e = this.uSeg.element(i * 2 + 1), ab = e.xyz.sub(s.xyz), h = clamp(dot(p.sub(s.xyz), ab).div(max(dot(ab, ab), 1e-7)), 0, 1); return p.sub(s.xyz).sub(ab.mul(h)).length(); };
      const dk = segDist(0);
      const cut = smoothstep(0.515, 0.455, dk).mul(this.uCut);
      let press: N = float(0);
      for (let i = 1; i <= 4; i++) press = max(press, smoothstep(i < 3 ? 0.1 : 0.13, i < 3 ? 0.055 : 0.085, segDist(i)));
      // soles: heel to toe, broader at the ball
      const foot = max(smoothstep(0.075, 0.035, segDist(5)).mul(this.uFoot.x), smoothstep(0.075, 0.035, segDist(6)).mul(this.uFoot.y)), fwd = mix(this.uFwd, this.uStep, foot.greaterThan(press)); press = max(press, foot);
      const { t, b } = layBasis(dir), lay = vec2(dot(fwd, t), dot(fwd, b)).mul(0.5).add(0.5), k = max(cut, press);
      return vec4(max(old.r, cut), max(old.g.sub(this.uDecay), press), mix(old.ba, lay, k));
    })();
    mat.depthTest = mat.depthWrite = false;
    this.quad = new THREE.QuadMesh(mat);
    for (const rt of [this.a, this.b]) { const c = renderer.getClearColor(new THREE.Color()), al = renderer.getClearAlpha(); renderer.setRenderTarget(rt); renderer.setClearColor(new THREE.Color(0, 0, 0.5), 0.5); renderer.clear(); renderer.setClearColor(c, al); }
    renderer.setRenderTarget(null);
  }

  /** Cut state at a unit direction: x cut, y press, zw lay. */
  sample(dir: N): N { return this.node.sample(octUv(dir, CUT_SIZE)).level(0); }

  /** `points`: deck centre then the four tyre contacts, world space. */
  update(renderer: THREE.WebGPURenderer, points: readonly THREE.Vector3[], fwd: THREE.Vector3, cutting: number, dt: number, feet?: { a: THREE.Vector3; b: THREE.Vector3; w: number; fwd: THREE.Vector3 }[]) {
    let moved = 0;
    for (let i = 0; i < 5; i++) {
      const p = points[i]!, s = this.seg[i * 2]!, e = this.seg[i * 2 + 1]!, l = PLANET_RADIUS / p.length();
      if (this.first) e.set(p.x * l, p.y * l, p.z * l, 0);
      s.copy(e); e.set(p.x * l, p.y * l, p.z * l, 0);
      moved = Math.max(moved, Math.hypot(e.x - s.x, e.y - s.y, e.z - s.z));
    }
    this.first = false; this.acc += dt;
    // share of fresh grass along the last ~0.3 m of travel (single frames only cross a new cell now and then)
    if (moved > 1e-4) { const k = Math.exp(-moved / 0.3); this.gain *= k; this.path = this.path * k + moved; } else this.fresh *= Math.exp(-dt * 6);
    let tread = false; this.uFoot.value.set(0, 0);
    if (feet) for (let i = 0; i < 2; i++) { const f = feet[i]!; if (f.w < 0.25) continue; tread = true; this.uFoot.value.setComponent(i, Math.min(1, f.w * 1.4)); this.uStep.value.copy(f.fwd); const s = this.seg[10 + i * 2]!, e = this.seg[11 + i * 2]!, la = PLANET_RADIUS / f.a.length(), lb = PLANET_RADIUS / f.b.length(); s.set(f.a.x * la, f.a.y * la, f.a.z * la, 0); e.set(f.b.x * lb, f.b.y * lb, f.b.z * lb, 0); }
    if (!tread && moved < 1e-5 && this.acc < 0.5 && !(cutting > 0.5 && this.uCut.value < 0.5)) return;
    // a teleport (reset) must not draw a line across the world
    if (moved > 1.5) for (let i = 0; i < 5; i++) this.seg[i * 2]!.copy(this.seg[i * 2 + 1]!);
    this.uFwd.value.copy(fwd); this.uCut.value = cutting > 0.5 ? 1 : 0;
    const steps = Math.floor(this.acc / 0.35); this.uDecay.value = steps / 255; this.acc -= steps * 0.35;
    if (cutting > 0.5) this.stampCoarse(points[0]!, fwd);
    this.src.value = this.a.texture;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.b); this.quad.render(renderer); renderer.setRenderTarget(prev);
    [this.a, this.b] = [this.b, this.a];
    this.node.value = this.a.texture;
  }
  private gain = 0; private path = 1e-3;
  private stampCoarse(c: THREE.Vector3, f: THREE.Vector3) {
    const l = c.length(), rx = (f.y * c.z - f.z * c.y) / l, ry = (f.z * c.x - f.x * c.z) / l, rz = (f.x * c.y - f.y * c.x) / l;
    const cell = (4 * Math.PI * PLANET_RADIUS ** 2) / (GRID * GRID);
    for (let i = -4; i <= 4; i++) for (let j = 0; j < 2; j++) {
      const s = i * 0.11, q = 0.3 - j * 0.15, [u, v] = octEncode(c.x + rx * s + f.x * q, c.y + ry * s + f.y * q, c.z + rz * s + f.z * q), o = Math.min(GRID - 1, (v * GRID) | 0) * GRID + Math.min(GRID - 1, (u * GRID) | 0);
      if (!this.coarse[o]) { this.coarse[o] = 1; this.gain += cell; this.mownArea += cell; }
    }
    this.fresh = Math.min(1, this.gain / (this.path * 0.95));
  }
}
void MOWER;
