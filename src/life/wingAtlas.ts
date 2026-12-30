/** Butterfly wings painted by code. Atlas: columns forewing-above, hindwing-above, forewing-below, hindwing-below; one row per species. */
import * as THREE from 'three/webgpu';
import { clamp, fbm, smoothstep } from '../core/noise.ts';
import { Rng } from '../core/rng.ts';

type P2 = [number, number]; type C3 = [number, number, number];
export interface Species { name: string; span: number; fore: P2[]; hind: P2[]; flap: number; speed: number; perchOpen: [number, number] }
/** Outlines in units of forewing length; root at the origin, +x outward, +y forward. Closed implicitly through the root. */
export const SPECIES: Species[] = [
  { name: 'cabbage white', span: 0.029, flap: 8.6, speed: 1, perchOpen: [1.35, 1.48],
    fore: [[0.10, 0.10], [0.34, 0.31], [0.66, 0.50], [0.90, 0.585], [0.985, 0.56], [0.985, 0.45], [0.93, 0.26], [0.85, 0.07], [0.74, -0.09], [0.52, -0.085], [0.25, -0.06]],
    hind: [[0.12, 0.05], [0.40, 0.045], [0.64, -0.03], [0.765, -0.19], [0.77, -0.38], [0.69, -0.56], [0.55, -0.68], [0.38, -0.725], [0.22, -0.67], [0.12, -0.48], [0.05, -0.22]] },
  { name: 'small tortoiseshell', span: 0.026, flap: 9.4, speed: 1.15, perchOpen: [0.10, 0.62],
    fore: [[0.10, 0.10], [0.33, 0.34], [0.64, 0.53], [0.86, 0.605], [0.955, 0.56], [0.965, 0.455], [0.885, 0.36], [0.845, 0.22], [0.855, 0.10], [0.80, -0.06], [0.70, -0.12], [0.48, -0.09], [0.22, -0.06]],
    hind: [[0.12, 0.05], [0.40, 0.055], [0.62, -0.01], [0.725, -0.15], [0.74, -0.28], [0.79, -0.42], [0.70, -0.45], [0.635, -0.56], [0.50, -0.655], [0.36, -0.67], [0.20, -0.63], [0.11, -0.45], [0.05, -0.22]] },
  { name: 'common blue', span: 0.0165, flap: 11, speed: 0.9, perchOpen: [0.35, 0.95],
    fore: [[0.10, 0.10], [0.32, 0.29], [0.62, 0.465], [0.87, 0.55], [0.955, 0.525], [0.945, 0.41], [0.89, 0.23], [0.81, 0.05], [0.71, -0.09], [0.50, -0.085], [0.24, -0.06]],
    hind: [[0.12, 0.05], [0.40, 0.045], [0.62, -0.03], [0.73, -0.18], [0.74, -0.36], [0.67, -0.53], [0.54, -0.645], [0.38, -0.69], [0.22, -0.64], [0.12, -0.46], [0.05, -0.22]] },
];
export function outline(ctrl: P2[], n: number): P2[] {
  const p: P2[] = [[0, 0], ...ctrl, [0, 0]], c = new THREE.CatmullRomCurve3(p.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
  return Array.from({ length: n + 1 }, (_, i) => { const v = c.getPointAt(i / n); return [v.x, v.y]; });
}
const CELL = 176;
/** Cell mapping used by both the painter and the geometry: x -0.02..1.02, y -0.76..0.64 mapped into a square. */
export const cellUv = (col: number, row: number, x: number, y: number): P2 => [(col + clamp((x + 0.03) / 1.42)) / 4, (row + clamp((y + 0.76) / 1.42)) / 3];

const seg = (px: number, py: number, a: P2, b: P2) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy + 1e-9)); return Math.hypot(px - a[0] - dx * t, py - a[1] - dy * t); };
const mix3 = (a: C3, b: C3, t: number): C3 => { t = clamp(t); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
const spot = (x: number, y: number, cx: number, cy: number, rx: number, ry = rx, soft = 0.25) => smoothstep(1 + soft, 1 - soft, Math.hypot((x - cx) / rx, (y - cy) / ry));

function paint(sp: number, hind: boolean, under: boolean, x: number, y: number, edge: number, vein: number, along: number): C3 {
  const n = fbm(x * 26 + sp * 9, y * 26, under ? 3 : 1, 3), r = Math.hypot(x, y), e = edge + n * 0.012, lun = Math.abs(((along * (hind ? 13 : 12)) % 1) - 0.5) * 2; // lunule phase along the margin
  const outer = smoothstep(0.42, 0.62, r); // margin markings only on the outer edge, not the costa or inner margin
  let c: C3;
  if (sp === 0) {
    c = under ? (hind ? [0.60, 0.56, 0.34] : [0.70, 0.67, 0.55]) : [0.74, 0.72, 0.64];
    c = mix3(c, [0.34, 0.34, 0.32], smoothstep(0.34, 0.02, r + n * 0.12) * (under ? 0.35 : 0.6));
    if (under && hind) c = mix3(c, [0.30, 0.31, 0.22], smoothstep(-0.05, 0.35, n) * 0.35);
    if (!hind) {
      const apex = smoothstep(0.20, 0.13, (0.985 - x) * 0.75 + (0.58 - y) * 0.42 + n * 0.05);
      c = mix3(c, under ? [0.55, 0.50, 0.30] : [0.045, 0.040, 0.036], apex * (under ? 0.8 : 0.95));
      c = mix3(c, [0.05, 0.045, 0.04], Math.max(spot(x, y, 0.655, 0.245, 0.062, 0.055), spot(x, y, 0.60, 0.035, 0.058, 0.052)) * 0.93);
    } else if (!under) c = mix3(c, [0.06, 0.055, 0.05], spot(x, y, 0.44, -0.01, 0.055, 0.04) * 0.85);
    c = mix3(c, [0.42, 0.40, 0.34], vein * (under ? 0.45 : 0.26));
  } else if (sp === 1) {
    if (under) {
      c = hind ? [0.085, 0.060, 0.040] : [0.30, 0.20, 0.10];
      c = mix3(c, [0.24, 0.17, 0.10], smoothstep(0.40, 0.52, r + n * 0.08) * (hind ? 0.85 : 0.5));
      if (!hind) c = mix3(c, [0.05, 0.035, 0.025], Math.max(spot(x, y, 0.36, 0.25, 0.07, 0.05), spot(x, y, 0.58, 0.37, 0.07, 0.06)) * 0.9);
      c = mix3(c, [0.05, 0.035, 0.028], smoothstep(0.07, 0.02, e) * outer * 0.9); c = mix3(c, [0.10, 0.07, 0.05], smoothstep(0, 0.5, n) * 0.4);
    } else {
      c = mix3([0.40, 0.088, 0.014], [0.48, 0.150, 0.026], smoothstep(-0.3, 0.4, n));
      if (hind) c = mix3(c, [0.050, 0.030, 0.020], smoothstep(0.45, 0.33, r - (y + 0.2) * 0.12 + n * 0.05));
      else {
        const cost = smoothstep(0.17, 0.12, Math.abs(y - (0.02 + x * 0.80 - x * x * 0.18)) + n * 0.01); // band under the leading edge
        const bar = (a: number, w: number) => smoothstep(w, w - 0.022, Math.abs(r - a + n * 0.02));
        c = mix3(c, [0.66, 0.42, 0.14], cost * Math.max(bar(0.47, 0.06), bar(0.68, 0.06)));
        c = mix3(c, [0.030, 0.020, 0.016], cost * Math.max(bar(0.36, 0.055), bar(0.575, 0.055), bar(0.80, 0.07)));
        c = mix3(c, [0.72, 0.68, 0.60], spot(x, y, 0.84, 0.50, 0.035, 0.045) * 0.95);
        c = mix3(c, [0.030, 0.020, 0.016], Math.max(spot(x, y, 0.66, 0.20, 0.036), spot(x, y, 0.62, 0.075, 0.036), spot(x, y, 0.40, 0.045, 0.085, 0.055)));
        c = mix3(c, [0.10, 0.06, 0.035], smoothstep(0.22, 0.02, r) * 0.7);
      }
      c = mix3(c, [0.040, 0.027, 0.022], smoothstep(0.095, 0.080, e) * outer);
      c = mix3(c, [0.12, 0.26, 0.50], smoothstep(0.020, 0.010, Math.abs(e - 0.060) + lun * 0.017) * outer);
      c = mix3(c, [0.24, 0.16, 0.10], smoothstep(0.030, 0.018, e) * outer * 0.8);
      c = mix3(c, [0.09, 0.045, 0.025], vein * 0.5);
    }
  } else {
    if (under) {
      c = [0.36, 0.31, 0.245]; c = mix3(c, [0.16, 0.24, 0.32], smoothstep(0.30, 0.04, r) * 0.7);
      const pts: P2[] = hind ? [[0.24, -0.12], [0.30, -0.30], [0.20, -0.40], [0.46, -0.10], [0.52, -0.24], [0.50, -0.38], [0.42, -0.50], [0.30, -0.54]] : [[0.36, 0.17], [0.54, 0.26], [0.70, 0.36], [0.70, 0.24], [0.66, 0.12], [0.60, 0.02], [0.30, 0.05]];
      for (const [a, b] of pts) { c = mix3(c, [0.70, 0.67, 0.60], spot(x, y, a, b, 0.046) * 0.95); c = mix3(c, [0.028, 0.024, 0.022], spot(x, y, a, b, 0.026)); }
      c = mix3(c, [0.62, 0.24, 0.04], smoothstep(0.022, 0.012, Math.abs(e - 0.085) + lun * 0.016) * outer); c = mix3(c, [0.05, 0.04, 0.035], smoothstep(0.014, 0.008, Math.abs(e - 0.050) + lun * 0.011) * outer);
    } else {
      c = mix3([0.070, 0.105, 0.40], [0.120, 0.190, 0.52], smoothstep(-0.4, 0.4, n) * 0.6 + r * 0.3);
      c = mix3(c, [0.045, 0.050, 0.10], smoothstep(0.20, 0.02, r) * 0.65); c = mix3(c, [0.05, 0.06, 0.17], vein * 0.55);
      c = mix3(c, [0.020, 0.020, 0.030], smoothstep(0.044, 0.030, e) * smoothstep(0.3, 0.45, r));
    }
    c = mix3(c, [0.74, 0.72, 0.68], smoothstep(0.026, 0.018, e) * outer);
  }
  const k = 1 + n * 0.12; return [c[0] * k, c[1] * k, c[2] * k];
}

let atlas: THREE.DataTexture | null = null;
export function wingAtlas(): THREE.DataTexture {
  if (atlas) return atlas;
  const W = CELL * 4, H = CELL * 3, d = new Uint8Array(W * H * 4), rng = new Rng(3); void rng;
  for (let s = 0; s < 3; s++) for (let h = 0; h < 2; h++) {
    const o = outline(h ? SPECIES[s]!.hind : SPECIES[s]!.fore, 44);
    // discal cell apex, veins fan from there to the margin
    const cell: P2 = h ? [0.34, -0.24] : [0.50, 0.24], ends = Array.from({ length: 8 }, (_, i) => o[Math.round(12 + i * 3.4)]!);
    for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
      const x = (i + 0.5) / CELL * 1.42 - 0.03, y = (j + 0.5) / CELL * 1.42 - 0.76;
      let edge = 9, along = 0; for (let k = 0; k < o.length - 1; k++) { const q = seg(x, y, o[k]!, o[k + 1]!); if (q < edge) { edge = q; along = k / 44; } }
      if (edge > 0.09 && !inside(o, x, y)) { d.set([128, 128, 128, 255], ((s * CELL + j) * W + h * CELL + i) * 4); d.set([128, 128, 128, 255], ((s * CELL + j) * W + (h + 2) * CELL + i) * 4); continue; }
      if (!inside(o, x, y)) edge = 0; // bleed the margin colour outwards for mipmaps
      let v = Math.min(seg(x, y, [0, 0], [cell[0] * 0.9, cell[1] + 0.07]), seg(x, y, [0, 0], [cell[0] * 0.95, cell[1] - 0.07]), seg(x, y, [cell[0] * 0.9, cell[1] + 0.07], [cell[0] * 0.95, cell[1] - 0.07]));
      ends.forEach((e, k) => { v = Math.min(v, seg(x, y, [cell[0] * 0.93, cell[1] + 0.07 - 0.14 * (k / 7)], e)); });
      const vein = smoothstep(0.009, 0.003, v);
      for (const u of [0, 1]) { const c = paint(s, h === 1, u === 1, x, y, edge, vein, along); d.set([Math.sqrt(clamp(c[0])) * 255, Math.sqrt(clamp(c[1])) * 255, Math.sqrt(clamp(c[2])) * 255, 255], ((s * CELL + j) * W + (h + u * 2) * CELL + i) * 4); }
    }
  }
  atlas = new THREE.DataTexture(d, W, H, THREE.RGBAFormat); atlas.magFilter = THREE.LinearFilter; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.generateMipmaps = true; atlas.anisotropy = 4; atlas.needsUpdate = true;
  return atlas;
}
function inside(o: P2[], x: number, y: number): boolean {
  let c = false; for (let i = 0, j = o.length - 1; i < o.length; j = i++) { const a = o[i]!, b = o[j]!; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c;
}
