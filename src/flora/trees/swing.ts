/** Tyre swing: laid rope wound round the limb, a knot, and a worn-out car tyre hanging in a loop. A damped 2D pendulum. */
import * as THREE from 'three/webgpu';
import type { FrameInfo } from '../../core/asset.ts';
import { TSL, type N } from '../../core/tsl.ts';
import { bumpNormal, noise3 } from '../../core/shaderLib.ts';
import { merge, setAux, spline, sweep, type Geo, type P3 } from '../../geo/builders.ts';
import type { Vec } from './skeleton.ts';
import { part } from './util.ts';
const { attribute, uv, vec2, vec3, float, mix, smoothstep, sin, cos, abs, fract, clamp, texture, positionGeometry, max, atan } = TSL;

const TYRE_R = 0.305, BORE = 0.182, HALF = 0.09, BOTTOM = 0.45, ROPE_R = 0.0125;

const ropeMaterial = (() => { let m: THREE.MeshStandardNodeMaterial | null = null; return () => {
  if (m) return m; m = new THREE.MeshStandardNodeMaterial();
  const q = uv(), a = attribute('aux', 'vec4'), n = noise3(positionGeometry.mul(2.1)), f = noise3(vec3(q.x.mul(0.6).add(q.y.mul(3.1)), q.y.mul(1.3), 0.4));
  const strand = abs(sin(q.x.mul(3).add(q.y.div(0.078)).mul(Math.PI))), fibre = sin(q.x.mul(24).sub(q.y.mul(260)).add(f.b.mul(4))).mul(0.5).add(0.5);
  let c: N = mix(vec3(0.17, 0.135, 0.09), vec3(0.36, 0.31, 0.235), n.r.mul(0.7).add(f.a.mul(0.35))).mul(mix(0.42, 1, smoothstep(0, 0.55, strand))).mul(fibre.mul(0.25).add(0.85));
  c = mix(c, vec3(0.07, 0.075, 0.045), smoothstep(0.55, 0.72, n.r).mul(0.6)); c = mix(c, vec3(0.05, 0.043, 0.035), a.y.mul(0.75));
  m.colorNode = c; m.roughnessNode = float(0.95); m.normalNode = bumpNormal(smoothstep(0, 0.8, strand).mul(0.0022).add(fibre.mul(0.0005)));
  return m;
}; })();

const lettering = () => {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 96; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 96); g.fillStyle = '#fff'; g.textBaseline = 'middle';
  g.font = '700 74px Arial, sans-serif'; g.fillText('HARROW', 60, 50); g.fillText('HARROW', 1090, 50); g.font = '700 40px Arial, sans-serif'; g.fillText('165 SR 13  RADIAL  TUBELESS', 440, 50); g.fillText('FIELD & LANE   82S', 1480, 50);
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return t;
};
const rubberMaterial = (() => { let m: THREE.MeshStandardNodeMaterial | null = null; return () => {
  if (m) return m; m = new THREE.MeshStandardNodeMaterial();
  // aux: x wear, y cavity, z across tread -1..1 packed, w zone (0 tread, .5 sidewall, 1 liner). uv.x = angle / 2pi, uv.y = radius
  const a = attribute('aux', 'vec4'), q = uv(), p = positionGeometry, n = noise3(p.mul(1.7)), f = noise3(p.mul(7.3));
  const tread = smoothstep(0.25, 0.2, a.w), liner = smoothstep(0.8, 0.85, a.w), wall = float(1).sub(tread).sub(liner).max(0);
  const z = a.z.mul(2).sub(1), lat = abs(fract(q.x.mul(58).add(abs(z).mul(0.85)).add(z.greaterThan(0).select(0.5, 0))).sub(0.5)).mul(2), sipe = smoothstep(0.2, 0.36, lat);
  const letter = texture(lettering(), vec2(q.x.mul(p.z.greaterThan(0).select(1, -1)), smoothstep(0.222, 0.252, q.y))).r, ribs = sin(q.y.mul(2200)).mul(0.5).add(0.5).mul(smoothstep(0.268, 0.272, q.y).add(smoothstep(0.208, 0.204, q.y)).clamp(0, 1));
  const h = tread.mul(sipe.mul(0.0042).mul(smoothstep(0.1, 0.35, abs(z)).mul(0.6).add(0.4))).add(wall.mul(letter.mul(0.0011).add(ribs.mul(0.0005)))).add(f.b.sub(0.5).mul(0.0009)).sub(smoothstep(0.62, 0.7, f.r).mul(wall).mul(0.0008));
  let c: N = mix(vec3(0.011, 0.0108, 0.0105), vec3(0.027, 0.0258, 0.0242), n.r.mul(0.8).add(a.x.mul(0.35)));
  c = mix(c, vec3(0.07, 0.063, 0.052), smoothstep(0.5, 0.8, n.a.mul(0.6).add(f.r.mul(0.4))).mul(0.3).add(sipe.oneMinus().mul(tread).mul(0.3)).add(a.y.mul(0.25)).clamp(0, 0.6));
  c = mix(c, vec3(0.06, 0.058, 0.055), letter.mul(wall).mul(0.55));
  // rain collects in the lower carcass: tide line, algae below, pale mineral streak where it slops over the bead
  const lvl = p.y.add(n.r.sub(0.5).mul(0.03)), tide = smoothstep(0.012, 0.0, abs(lvl.add(0.198))).mul(liner.mul(0.8).add(wall.mul(0.45)));
  c = mix(c, vec3(0.05, 0.058, 0.022), smoothstep(-0.17, -0.235, lvl).mul(liner.mul(0.8).add(0.18))); c = mix(c, vec3(0.13, 0.12, 0.1), tide.mul(0.55));
  c = mix(c, vec3(0.19, 0.175, 0.14), wall.mul(smoothstep(0.56, 0.7, noise3(vec3(atan(p.x, p.y.negate()).mul(0.5), q.y.mul(0.5), 0.2)).r)).mul(smoothstep(-0.1, -0.2, p.y)).mul(0.16));
  m.colorNode = c; m.roughnessNode = clamp(mix(0.88, 0.66, a.x).add(n.r.sub(0.5).mul(0.25)), 0.5, 1); m.normalNode = bumpNormal(h); m.aoNode = max(float(1).sub(a.y.mul(0.75)).sub(liner.mul(0.35)), 0.1);
  void cos; return m;
}; })();

/** Carcass lofted from a hollow cross-section, distorted by years of hanging. */
function tyreGeometry(): Geo {
  const prof: [number, number, number, number, number][] = []; // radius, z, zone, cavity, wear
  const P = (r: number, z: number, zone: number, cav = 0, wear = 0) => prof.push([r, z, zone, cav, wear]);
  const side = (s: number) => { const w: [number, number, number][] = [[BORE, 0.064, 0.4], [BORE + 0.004, 0.076, 0.1], [BORE + 0.016, 0.08, 0], [BORE + 0.03, 0.0845, 0], [BORE + 0.036, 0.087, 0], [BORE + 0.055, HALF, 0], [BORE + 0.078, 0.0905, 0], [BORE + 0.094, 0.0875, 0], [BORE + 0.105, 0.081, 0]]; for (const [r, z, c] of s < 0 ? w : w.reverse()) P(r, s * z, 0.5, c, 0.2); };
  side(-1);
  const tread: [number, number][] = [[-0.0745, 0], [-0.068, 0], [-0.045, 0], [-0.0435, 1], [-0.0365, 1], [-0.035, 0], [-0.0125, 0], [-0.011, 1], [-0.0045, 1], [-0.003, 0], [0.0135, 0], [0.015, 1], [0.0215, 1], [0.023, 0], [0.0435, 0], [0.045, 1], [0.051, 1], [0.0525, 0], [0.068, 0], [0.0745, 0]];
  for (const [z, g] of tread) P(TYRE_R - 1.05 * z * z - (Math.abs(z) > 0.07 ? 0.006 : 0) - g * 0.0062, z, 0, g, Math.abs(z) > 0.06 ? 1 : 0.4 * (1 - g));
  side(1);
  for (const [r, z] of [[BORE + 0.003, 0.05], [BORE + 0.025, 0.066], [BORE + 0.055, 0.0755], [BORE + 0.085, 0.07], [BORE + 0.103, 0.045], [BORE + 0.108, 0], [BORE + 0.103, -0.045], [BORE + 0.085, -0.07], [BORE + 0.055, -0.0755], [BORE + 0.025, -0.066], [BORE + 0.003, -0.05], [BORE, -0.064]] as const) P(r, z, 1, 0.8, 0);
  const seg = 120, w = prof.length, pos: number[] = [], uvs: number[] = [], aux: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.sin(a), s = Math.cos(a), top = Math.exp(-(((a > Math.PI ? a - 2 * Math.PI : a) / 0.3) ** 2)), bot = Math.exp(-(((a - Math.PI) / 0.8) ** 2));
    for (const [r, z, zone, cav, wear] of prof) { const R = r * (1 + 0.012 * Math.sin(a * 2 + 0.6)), y = s * R * 1.035 + top * 0.012 - bot * 0.004; pos.push(c * R * 0.975, y, z * (1 - 0.17 * top + 0.05 * bot) + Math.sin(a + 0.8) * 0.006); uvs.push(i / seg, r); aux.push(wear, cav, (z / HALF) * 0.5 + 0.5, zone); }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 4)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal!; for (let j = 0; j < w; j++) { const b = seg * w + j; const v = new THREE.Vector3().fromBufferAttribute(n, j).add(new THREE.Vector3().fromBufferAttribute(n, b)).normalize(); n.setXYZ(j, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  return g;
}
const rope = (pts: P3[], perM: number, dirt: number, radial = 9, closed = false): Geo => {
  const c = spline(pts, closed), L = c.getLength();
  return setAux(sweep(c, (t, a) => ROPE_R * (0.86 + 0.2 * Math.abs(Math.sin((a * 3) / 2 + ((t * L) / 0.078) * Math.PI))), Math.max(6, Math.round(L * perM)), radial, true), () => [0, dirt, 0, 0]);
};
/** Trefoil pulled tight: reads as an overhand knot. */
const knot = (y: number, s: number): Geo => rope(Array.from({ length: 22 }, (_, i): P3 => { const t = (i / 22) * Math.PI * 2; return [(Math.sin(t) + 1.7 * Math.sin(2 * t)) * s, y - Math.sin(3 * t) * s * 1.1, (Math.cos(t) - 1.7 * Math.cos(2 * t)) * s]; }), 90, 0.25, 8, true);

export function createSwing(anchor: Vec, limbR: number): { object: THREE.Group; tyre: THREE.Group; update: (f: FrameInfo) => void } {
  const pivot = new THREE.Group(), tyre = new THREE.Group(), R = limbR + ROPE_R * 0.75; pivot.name = 'swing'; tyre.name = 'tyre'; pivot.position.set(...anchor);
  const tyreY = BOTTOM + TYRE_R * 1.035 - anchor[1], topY = tyreY + TYRE_R * 1.035 + 0.012, knotY = topY + 0.13;
  const wind: P3[] = []; for (let i = 0; i <= 44; i++) { const t = i / 44, a = -Math.PI / 2 + t * Math.PI * 2 * 3; wind.push([(t - 0.5) * 0.082 + Math.sin(i * 1.7) * 0.0015, Math.sin(a) * R, Math.cos(a) * R]); }
  const hang: P3[] = [[0.0, -R - 0.012, 0], [0.004, -R - 0.09, 0.003], [-0.002, (knotY - R) / 2, -0.003], [0, knotY, 0]];
  const upper = merge([rope(wind, 46, 0.15, 7), rope(hang, 85, 0), knot(-R - 0.03, 0.0125), rope([[0.012, -R - 0.03, 0.01], [0.034, -R - 0.05, 0.03], [0.04, -R - 0.1, 0.034]], 60, 0.1, 7)]);
  const loop: P3[] = [[0, knotY, 0], [0.003, topY + 0.055, 0.052], [0, topY - 0.006, 0.09], [0, topY - 0.075, 0.094], [0, topY - 0.142, 0.066], [0, topY - 0.153, 0], [0, topY - 0.142, -0.066], [0, topY - 0.075, -0.094], [0, topY - 0.006, -0.09], [-0.003, topY + 0.055, -0.052], [0, knotY, 0]];
  const lower = merge([rope(loop, 62, 0.45, 8), knot(knotY, 0.0135), rope([[0.01, knotY, 0], [0.03, knotY + 0.02, -0.022], [0.052, knotY - 0.03, -0.03], [0.05, knotY - 0.085, -0.026]], 60, 0.1, 7)]);
  const body = tyreGeometry(); body.translate(0, 0, 0); const tm = part(body, rubberMaterial(), 'tyre'); tm.position.y = tyreY;
  tyre.add(part(lower, ropeMaterial(), 'rope-loop'), tm); pivot.add(part(upper, ropeMaterial(), 'rope'), tyre);

  let ax = 0.03, az = 0.02, va = 0, vz = 0, yaw = 0.35, vy = 0; const len = -tyreY + 0.05, w2 = 9.81 / len, p = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Quaternion(), inv = new THREE.Matrix4();
  const update = (f: FrameInfo) => {
    const dt = Math.min(f.dt, 0.033), par = pivot.parent; if (!par || dt <= 0) return;
    inv.copy(par.matrixWorld).invert(); p.copy(f.playerPos).applyMatrix4(inv); q.setFromRotationMatrix(inv); v.copy(f.playerVel).applyQuaternion(q);
    let fx = Math.sin(f.time * 0.9) * 0.1 + Math.sin(f.time * 2.17 + 1) * 0.05, fz = Math.cos(f.time * 0.73) * 0.12; const g = 0.25 + f.gust; fx *= g; fz *= g; // drive along +x / +z, m/s2
    const dx = anchor[0] + Math.sin(az) * len - p.x, dz = anchor[2] - Math.sin(ax) * len - p.z, d = Math.hypot(dx, dz) || 1e-3, near = Math.max(0, 1 - d / 1.35);
    if (near > 0 && Math.abs(p.y) < 2) { const sp = Math.min(4, Math.hypot(v.x, v.z)), k = near * (1.2 * sp + 14 * near); fx += (dx / d) * k + v.x * near * 1.4; fz += (dz / d) * k + v.z * near * 1.4; vy += near * sp * dt * (dx * v.z - dz * v.x > 0 ? 1.4 : -1.4); }
    // az tips the rope toward +x, ax toward -z
    vz += (-w2 * Math.sin(az) + (fx / len) * Math.cos(az) - vz * 0.22) * dt; va += (-w2 * Math.sin(ax) - (fz / len) * Math.cos(ax) - va * 0.22) * dt; vy += (-(yaw - 0.35) * 0.55 - vy * 0.3 + Math.sin(f.time * 0.31) * 0.04 * g) * dt;
    az = THREE.MathUtils.clamp(az + vz * dt, -0.9, 0.9); ax = THREE.MathUtils.clamp(ax + va * dt, -0.9, 0.9); yaw += vy * dt;
    pivot.rotation.set(ax, 0, az); tyre.rotation.y = yaw;
  };
  return { object: pivot, tyre, update };
}
