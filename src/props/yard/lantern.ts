/** Hot-blast hurricane lantern, 0.3 m tall, base at y=0: tank, burner, bellied globe in a wire guard, side tubes, vented cap, bail. */
import * as THREE from 'three/webgpu';
import { Rng } from '../../core/rng.ts';
import { smoothstep } from '../../core/noise.ts';
import { at, setAux, type Geo, type P3, type P4 } from '../../geo/builders.ts';
import { dress, lerp, pipe, rgb, strap, turn, type RGB } from './kit.ts';

export function lanternParts(seed = 3): { metal: Geo[]; glass: Geo[]; flameY: number } {
  const rng = new Rng(seed), metal: Geo[] = [], PAINT = rgb(0x44574c), BRASS: RGB = [0.95, 0.72, 0.4], TIN: RGB = [0.75, 0.75, 0.75];
  const paint = (g: Geo, wear = 0.2, dirt = 0) => { const r = rng.next() * 0.4; metal.push(dress(g, PAINT, (p): P4 => [wear, dirt + 0.6 * smoothstep(0.02, 0, p.y) + 0.5 * smoothstep(0.255, 0.3, p.y) * smoothstep(0.03, 0.05, 0.08 - Math.hypot(p.x, p.z)), r, 1])); };
  const bare = (g: Geo, c: RGB = TIN, wear = 0, dirt = 0.1) => metal.push(dress(g, c, [wear, dirt, rng.next(), 0]));
  // fuel tank with rolled seam, shoulder and filler cap
  paint(turn([[0.03, 0.003], [0.07, 0.003], [0.0735, 0], [0.0762, 0.0015], [0.0765, 0.006], [0.0742, 0.0085], [0.0738, 0.034], [0.0765, 0.0365], [0.0765, 0.0405], [0.074, 0.043], [0.066, 0.0465], [0.045, 0.0525], [0.033, 0.055], [0.029, 0.058], [0.0275, 0.0655], [0.031, 0.067], [0.031, 0.07], [0.02, 0.0705]], 40, 0.6), 0.3);
  bare(at(turn([[0, 0], [0.0125, 0], [0.013, 0.002], [0.013, 0.008], [0.0118, 0.0098], [0, 0.0103]], 16, 0.5, (a, r, y) => [r * (r > 0.012 ? 1 + 0.03 * Math.cos(a * 16) : 1), y]), [0.048, 0.049, -0.022], [-0.1, 0, -0.24]), BRASS, 0.3);
  // burner cone and wick-winder
  bare(turn([[0.022, 0.07], [0.0225, 0.077], [0.019, 0.086], [0.0125, 0.0925], [0.0088, 0.0945], [0.0078, 0.0935], [0.0078, 0.08]], 24, 0.5), BRASS, 0.1, 0.25);
  bare(pipe([[0.012, 0.074, -0.006], [0.056, 0.074, -0.03]], 0.0013, { radial: 6 }), TIN); bare(at(pipe([[0, 0, -0.0015], [0, 0, 0.0015]], 0.0085, { radial: 14 }), [0.0565, 0.074, -0.0305], [0, 1.08, 0]), BRASS, 0.3);
  // globe plate, guard rings, uprights and crossed wires
  paint(turn([[0.028, 0.0955], [0.041, 0.0955], [0.0425, 0.0975], [0.0425, 0.1015], [0.0405, 0.1015], [0.0395, 0.0985], [0.028, 0.0985]], 28, 0.6), 0.3);
  const globe = (y: number) => { const t = (y - 0.0985) / 0.107; return lerp(0.0305, 0.0265, t) + 0.0195 * Math.sin(Math.PI * Math.min(1, t * 0.98) ** 0.86); };
  for (const [y, tilt] of [[0.152, 0.33], [0.152, -0.33]] as const) bare(pipe([...Array(18)].map((_, i): P3 => { const a = (i / 18) * Math.PI * 2, r = 0.0525; return [Math.cos(a) * r, y + Math.sin(a) * r * tilt, Math.sin(a) * r]; }), 0.0015, { closed: true, radial: 6, segs: 40 }), TIN, 0.1, 0.05);
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2, p = (y: number, r: number): P3 => [Math.cos(a) * r, y, Math.sin(a) * r]; bare(pipe([p(0.1, 0.0415), p(0.118, 0.051), p(0.15, 0.0545), p(0.185, 0.051), p(0.206, 0.0385)], 0.0014, { radial: 5, segs: 16 }), TIN, 0.1); }
  // chimney: collar, perforated ring, crown and sooty cap
  paint(turn([[0.03, 0.205], [0.0365, 0.205], [0.038, 0.207], [0.038, 0.213], [0.034, 0.2155], [0.0315, 0.2175], [0.0315, 0.232], [0.0345, 0.2335], [0.0405, 0.2345], [0.0425, 0.2365], [0.0415, 0.2395], [0.033, 0.2475], [0.024, 0.2525], [0.0235, 0.2595], [0.0265, 0.2605], [0.0275, 0.2625], [0.0245, 0.267], [0.013, 0.2725], [0.0001, 0.2742]], 34, 0.6), 0.3, 0.15);
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; bare(at(turn([[0, 0], [0.0021, 0], [0, 0.0004]], 7, 0), [Math.cos(a) * 0.0315, 0.225, Math.sin(a) * 0.0315], [0, -a, -Math.PI / 2]), [0.02, 0.02, 0.02], 0, 1); }
  // side tubes: air returns from the crown to the tank
  for (const s of [-1, 1]) {
    paint(pipe([[s * 0.0305, 0.241, 0], [s * 0.052, 0.2395, 0], [s * 0.0675, 0.225, 0], [s * 0.0705, 0.195, 0], [s * 0.0705, 0.11, 0], [s * 0.0685, 0.076, 0], [s * 0.058, 0.047, 0]], (t) => 0.0078 * (1 + 0.35 * smoothstep(0.9, 1, t)), { radial: 12, segs: 40, flat: 0.72 }), 0.2);
    paint(strap([[s * 0.0635, 0.0985, 0], [s * 0.0415, 0.0985, 0]], [0, 0, 1], 0.014, 0.0016, 2), 0.4);
    bare(at(turn([[0, 0], [0.0055, 0], [0.0052, 0.004], [0, 0.005]], 10), [s * 0.0765, 0.214, 0], [0, 0, -s * Math.PI / 2]), TIN, 0.4);
  }
  // bail fallen to one side
  const bail: P3[] = []; for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI, c = Math.cos(a), sn = Math.sin(a), R = 0.082; bail.push([c * R * (0.96 + 0.1 * sn), 0.214 + sn * 0.098 * 0.42, -sn * 0.098]); }
  bare(pipe(bail, 0.0018, { radial: 6, segs: 40 }), TIN, 0.1);
  // globe with soot licking up one side; flame inside it
  const gp: [number, number][] = []; for (let i = 0; i <= 18; i++) { const y = 0.0985 + (i / 18) * 0.107; gp.push([globe(y), y]); }
  const glass = turn(gp, 32, 0); setAux(glass, (p) => [0, Math.min(1, 0.85 * smoothstep(0.165, 0.206, p.y + 0.012 * Math.cos(Math.atan2(p.z, p.x) - 2)) + 0.1 * smoothstep(0.115, 0.099, p.y)), 0, 0]);
  const flame = turn([[0.0004, 0.0935], [0.0055, 0.0955], [0.0082, 0.101], [0.0086, 0.107], [0.0068, 0.115], [0.0038, 0.124], [0.0012, 0.131], [0.0001, 0.134]], 14, 0); for (let i = 0, P = flame.attributes.position!; i < P.count; i++) P.setZ(i, P.getZ(i) * 0.5);
  setAux(flame, (p) => { const t = (p.y - 0.0935) / 0.04; return [smoothstep(0, 0.22, t) * (1 - 0.65 * smoothstep(0.55, 1, t)), 0, 0, 1]; });
  return { metal, glass: [flame, glass], flameY: 0.108 };
}
