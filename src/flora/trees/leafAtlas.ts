/**
 * Leaf atlas, drawn in code. Channels: R tone (0.5 neutral), G vein mask, B blemish (browning, spots), A coverage.
 * Colour comes from per-leaf vertex tints, so one atlas and one material serve every species.
 * Mip levels are built by hand so that alpha-tested coverage stays constant with distance.
 */
import * as THREE from 'three/webgpu';
import { Rng } from '../../core/rng.ts';

export const CELL = 256, COLS = 4, ROWS = 8, AW = CELL * COLS, AH = CELL * ROWS;
/** Cell rectangles in pixels: x, y, w, h (y measured from the top of the canvas; base of the leaf at the bottom). */
export type CellId = 'oak0' | 'oak1' | 'oak2' | 'oak3' | 'birch0' | 'birch1' | 'apple0' | 'apple1' | 'thorn0' | 'thorn1' | 'elder0' | 'elder1' | 'fern0' | 'fern1' | 'blossom' | 'umbel' | 'pine0' | 'pine1' | 'burst' | 'oakSpray' | 'fern2' | 'lichen';
const c = (i: number, j: number, w = 1, h = 1): [number, number, number, number] => [i * CELL, j * CELL, w * CELL, h * CELL];
export const CELLS: Record<CellId, [number, number, number, number]> = {
  oak0: c(0, 0), oak1: c(1, 0), oak2: c(2, 0), oak3: c(3, 0), birch0: c(0, 1), birch1: c(1, 1), apple0: c(2, 1), apple1: c(3, 1),
  thorn0: c(0, 2), thorn1: c(1, 2), elder0: c(2, 2), elder1: c(3, 2), fern0: c(0, 3), fern1: c(1, 3), blossom: c(2, 3), umbel: c(3, 3),
  pine0: c(0, 4, 2, 2), pine1: c(2, 4, 2, 2), burst: c(0, 6, 2, 2), oakSpray: c(2, 6), fern2: c(3, 6), lichen: c(2, 7),
};
type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];
interface Draw { col: Ctx; msk: Ctx; rng: Rng }

/** Half-width profiles, t from base 0 to tip 1, as a fraction of leaf length. */
const outline = (w: (t: number, side: number) => number, fwd = 0, n = 90): Pt[] => {
  const p: Pt[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n; p.push([w(t, 1), t + fwd * w(t, 1)]); }
  for (let i = n; i >= 0; i--) { const t = i / n; p.push([-w(t, -1), t + fwd * w(t, -1)]); }
  return p;
};
const poly = (g: Ctx, pts: Pt[]) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };

/** Paint one leaf in the current transform: unit length along +y, base at the origin. `veins` pairs of laterals. */
function leaf(d: Draw, w: (t: number, side: number) => number, o: { fwd?: number; veins: number; ang: number; stalk?: number; holes?: number; tone?: number; edge?: number; veinW?: number; plain?: boolean }) {
  const { col, msk, rng } = d, pts = outline(w, o.fwd ?? 0), tone = o.tone ?? 128, vw = o.veinW ?? 1;
  msk.fillStyle = msk.strokeStyle = '#fff'; poly(msk, pts); msk.fill();
  if (o.stalk) { msk.lineWidth = 0.026; msk.beginPath(); msk.moveTo(0, -o.stalk); msk.lineTo(0, 0.1); msk.stroke(); }
  col.save(); col.beginPath(); col.rect(-0.7, -0.4, 1.4, 1.6); col.clip();
  col.fillStyle = `rgb(${tone},0,0)`; col.fillRect(-0.7, -0.4, 1.4, 1.6);
  for (let k = 0; k < (o.plain ? 3 : 40); k++) { // mottled lamina
    const x = rng.gauss() * 0.16, y = rng.next(), r = rng.range(0.03, 0.12), v = rng.next() < 0.5 ? 255 : 0;
    const gr = col.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${v},0,0,0.1)`); gr.addColorStop(1, `rgba(${v},0,0,0)`); col.fillStyle = gr; col.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // quilted blade: each panel between laterals is lit differently on its two halves
  const vein = (x0: number, y0: number, x1: number, y1: number, bend: number, lw: number, a: number) => {
    col.strokeStyle = `rgba(205,${Math.round(255 * a)},0,${a})`; col.lineWidth = lw * vw; col.beginPath(); col.moveTo(x0, y0); col.quadraticCurveTo((x0 + x1) / 2 + bend * 0.2, (y0 + y1) / 2 - Math.abs(bend), x1, y1); col.stroke();
  };
  for (let k = 0; k < o.veins; k++) for (const s of [-1, 1]) {
    const t = 0.05 + (0.86 * (k + 0.35 + (s > 0 ? 0.16 : 0) + rng.range(-0.1, 0.1))) / o.veins, L = Math.max(0.02, w(Math.min(1, t + 0.1), s)) * 1.02, dy = L * o.ang, x1 = s * L, y1 = t + dy;
    col.strokeStyle = 'rgba(60,0,0,0.3)'; col.lineWidth = 0.03; col.beginPath(); col.moveTo(0, t + 0.022); col.quadraticCurveTo(x1 / 2, t + dy / 2 + 0.004, x1, y1 + 0.022); col.stroke();
    vein(0, t, x1, y1, 0.018, 0.0105, 0.75);
    if (!o.plain) for (let j = 1; j <= 3; j++) { const f = j / 3.6, bx = x1 * f, by = t + dy * f * 0.92; vein(bx, by, bx + s * 0.05, by + 0.075 * (1.1 - f), 0, 0.0045, 0.4); vein(bx, by, bx + s * 0.06, by - 0.03, 0, 0.004, 0.32); }
  }
  vein(0, -0.2, 0, 0.97, 0, 0.019, 1); vein(0, -0.2, 0, 0.6, 0, 0.026, 0.8);
  // browning: from the margin inwards, plus spots
  col.globalCompositeOperation = 'lighter';
  poly(col, pts); col.strokeStyle = `rgba(0,0,255,${o.edge ?? 0.35})`; col.lineWidth = 0.018; col.stroke(); col.strokeStyle = `rgba(0,0,255,${(o.edge ?? 0.35) * 0.4})`; col.lineWidth = 0.05; col.stroke();
  for (let k = 0; k < (o.plain ? 1 : 9); k++) { const x = rng.gauss() * 0.13, y = rng.range(0.1, 0.95), r = rng.range(0.008, 0.035) * (k < 2 ? 2 : 1); const gr = col.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(0,0,255,0.9)'); gr.addColorStop(0.55, 'rgba(0,0,255,0.55)'); gr.addColorStop(1, 'rgba(0,0,255,0)'); col.fillStyle = gr; col.fillRect(x - r, y - r, 2 * r, 2 * r); }
  col.restore();
  for (let k = 0; k < (o.holes ?? 0); k++) { // insect damage, browned rim
    const x = rng.sign() * rng.range(0.05, 0.22), y = rng.range(0.25, 0.9), r = rng.range(0.012, 0.032), e = rng.range(0.6, 1.5), a = rng.next() * 3;
    msk.globalCompositeOperation = 'destination-out'; msk.beginPath(); msk.ellipse(x, y, r, r * e, a, 0, 7); msk.fill(); msk.globalCompositeOperation = 'source-over';
    col.save(); col.globalCompositeOperation = 'lighter'; col.strokeStyle = 'rgba(0,0,255,0.8)'; col.lineWidth = 0.014; col.beginPath(); col.ellipse(x, y, r + 0.006, r * e + 0.006, a, 0, 7); col.stroke(); col.restore();
  }
}

const oakW = (seed: number) => {
  const r = new Rng(seed), n = r.range(3.9, 4.7), ph = [r.range(0.02, 0.1), r.range(0.02, 0.1)], dp = r.range(0.4, 0.52), wd = r.range(0.3, 0.335);
  return (t: number, s: number) => {
    const env = wd * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(t, 1.32) * 0.93 + 0.012)), 0.72) * (0.35 + 0.65 * Math.min(1, t * 1.9));
    const q = Math.cos(2 * Math.PI * (n * t - ph[s > 0 ? 0 : 1]!)), lobe = Math.pow(0.5 - 0.5 * q, 0.62), end = Math.max(0, (t - 0.86) / 0.14);
    return env * (1 - dp * (1 - lobe) * (1 - end) * Math.min(1, t * 4)) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, t - 0.9) / 0.1, 2)));
  };
};
const serrate = (w: number, belly: number, teeth: number, depth: number, tip = 1) => (t: number, s: number) => {
  const e = w * Math.pow(Math.sin(Math.PI * Math.pow(t, belly)), tip), f = (t * teeth + (s > 0 ? 0 : 0.4)) % 1, f2 = (t * teeth * 2.6) % 1;
  return Math.max(0, e * (1 - depth * f - depth * 0.45 * f2)) * (t > 0.995 ? 0 : 1);
};

/** Needle-bearing shoot seen from the side; `n` needles of `len` cell units. */
function needles(d: Draw, n: number, len: number, seed: number, burst: boolean) {
  const r = new Rng(seed), { col, msk } = d;
  for (let k = 0; k < n; k++) {
    const t = Math.pow(k / n, 0.8), dep = r.next();
    let x0 = 0, y0 = 0.04 + t * 0.6, a = r.sign() * (0.95 - 0.55 * t) * r.range(0.55, 1.15);
    if (burst) { a = r.next() * 6.283; x0 = Math.sin(a) * 0.02; y0 = 0.5 + Math.cos(a) * 0.02; }
    const L = len * r.range(0.72, 1.08) * (burst ? r.range(0.45, 1) : 1), curve = r.range(-0.16, 0.16), w = r.range(0.0072, 0.0098) * 0.9;
    for (let j = 0; j < 2; j++) { // needles in pairs
      const b = a + (j ? 0.1 : -0.06), ex = x0 + Math.sin(b) * L, ey = y0 + Math.cos(b) * L, mx = (x0 + ex) / 2 + Math.cos(b) * curve * L, my = (y0 + ey) / 2 - Math.sin(b) * curve * L;
      for (const g of [msk, col]) {
        g.strokeStyle = g === msk ? '#fff' : `rgb(${Math.round(70 + dep * 120)},${r.next() < 0.2 ? 90 : 20},${r.next() < 0.06 ? 200 : 25})`;
        g.lineWidth = g === msk ? w : w * 1.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
      }
    }
  }
  if (!burst) for (const g of [msk, col]) { g.strokeStyle = g === msk ? '#fff' : 'rgb(110,0,235)'; g.lineWidth = 0.02; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 0.64); g.stroke(); }
}

let atlas: THREE.DataTexture | null = null;
export function leafAtlas(): THREE.DataTexture {
  if (atlas) return atlas;
  const mk = () => { const cv = document.createElement('canvas'); cv.width = AW; cv.height = AH; return cv.getContext('2d', { willReadFrequently: true })!; };
  const col = mk(), msk = mk(), rng = new Rng(5); col.fillStyle = 'rgb(128,0,0)'; col.fillRect(0, 0, AW, AH);
  const cell = (id: CellId, f: (d: Draw) => void, len = 0.84, lift = 0.02) => {
    const [x, y, w, h] = CELLS[id];
    for (const g of [col, msk]) { g.save(); g.beginPath(); g.rect(x + 1, y + 1, w - 2, h - 2); g.clip(); g.translate(x + w / 2, y + h * (1 - lift)); g.scale(h * len, -h * len); }
    f({ col, msk, rng });
    for (const g of [col, msk]) g.restore();
  };
  const sub = (d: Draw, x: number, y: number, rot: number, s: number, sx: number, f: () => void) => { for (const g of [d.col, d.msk]) { g.save(); g.translate(x, y); g.rotate(-rot); g.scale(s * sx, s); } f(); for (const g of [d.col, d.msk]) g.restore(); };
  const stem = (d: Draw, pts: Pt[], lw: number) => { for (const g of [d.msk, d.col]) { g.strokeStyle = g === d.msk ? '#fff' : 'rgb(105,40,215)'; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); } };
  // small leaves drawn on a spray need clipping to their own outline so neighbours survive
  const small = (d: Draw, w: (t: number, s: number) => number, o: Parameters<typeof leaf>[2]) => {
    d.col.save(); poly(d.col, outline(w, o.fwd ?? 0)); d.col.clip(); leaf(d, w, { ...o, plain: true }); d.col.restore();
    d.col.strokeStyle = 'rgba(40,0,0,0.35)'; d.col.lineWidth = 0.03; poly(d.col, outline(w, o.fwd ?? 0)); d.col.stroke();
  };

  (['oak0', 'oak1', 'oak2', 'oak3'] as const).forEach((id, i) => cell(id, (d) => leaf(d, oakW(40 + i * 7), { fwd: 0.16, veins: 6, ang: 0.95, stalk: 0.03, holes: i === 1 ? 3 : i === 3 ? 7 : 1, edge: i === 3 ? 0.7 : 0.3 })));
  (['birch0', 'birch1'] as const).forEach((id, i) => cell(id, (d) => leaf(d, serrate(0.36, 0.62, 13, 0.16, 1.15), { veins: 7, ang: 0.75, holes: i * 3, edge: 0.3 + i * 0.3 })));
  (['apple0', 'apple1'] as const).forEach((id, i) => cell(id, (d) => leaf(d, serrate(0.31, 0.86, 24, 0.07, 0.8), { veins: 7, ang: 0.6, stalk: 0.02, holes: i * 4, edge: 0.3 + i * 0.35 })));
  const thornLeaf = (k: number) => (t: number, s: number) => { // three deep forward-pointing lobes a side, wedge base
    const e = 0.4 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(t, 0.86) * 0.97 + 0.01)), 0.72) * Math.min(1, 0.25 + t * 2.4), q = 0.5 + 0.5 * Math.cos(2 * Math.PI * (2.75 * t - 0.92 + (s > 0 ? 0.06 : -0.04) * k));
    return t > 0.995 ? 0 : e * (0.42 + 0.58 * Math.pow(q, 0.75)) * (1 - 0.06 * ((t * 17) % 1));
  };
  (['thorn0', 'thorn1'] as const).forEach((id, i) => cell(id, (d) => leaf(d, thornLeaf(1 + i), { fwd: 0.3, veins: 4, ang: 1, stalk: 0.03, holes: i * 3, edge: 0.25 + i * 0.3 })));
  (['elder0', 'elder1'] as const).forEach((id, i) => cell(id, (d) => {
    stem(d, [[0, 0], [0.01, 0.62]], 0.018);
    const el = serrate(0.23, 0.8, 15, 0.12, 0.85), pairs = 2 + i;
    for (let k = 0; k < pairs; k++) for (const s of [-1, 1]) sub(d, 0, 0.16 + (k * 0.46) / pairs + (s > 0 ? 0.012 : 0), s * (1.15 - k * 0.14 + rng.range(-0.1, 0.1)), 0.43 - k * 0.02, 1, () => small(d, el, { veins: 8, ang: 0.7, stalk: 0.05, tone: Math.round(112 + rng.next() * 32), edge: 0.2, veinW: 1.4 }));
    sub(d, 0.005, 0.58, 0.04, 0.42, 1, () => small(d, el, { veins: 8, ang: 0.7, stalk: 0.05, edge: 0.2, veinW: 1.4 }));
  }, 1, 0.01));
  (['fern0', 'fern1', 'fern2'] as const).forEach((id, i) => cell(id, (d) => { // one pinna with its pinnules
    stem(d, [[0, 0], [0, 0.97]], 0.012); const n = 19;
    for (let k = 0; k < n; k++) for (const s of [-1, 1]) { const t = (k + (s > 0 ? 0.4 : 0)) / n, L = 0.215 * Math.pow(Math.sin(Math.PI * (0.27 + 0.71 * t)), 0.8) * (0.75 + 0.25 * Math.min(1, t * 6)) * rng.range(0.88, 1.08); if (i === 2 && rng.next() < 0.12) continue; sub(d, 0, 0.02 + t * 0.95, s * (1.12 - 0.35 * t), L, 1, () => small(d, (q) => 0.135 * Math.pow(Math.sin(Math.PI * Math.pow(q, 0.62)), 0.6) * (0.86 + 0.14 * Math.cos(q * 44)), { veins: 2, ang: 1, tone: Math.round(110 + rng.next() * 36), edge: 0.12 + i * 0.12, veinW: 2 })); }
  }, 0.99, 0.004));
  const flower = (d: Draw, x: number, y: number, r: number) => { for (const g of [d.msk, d.col]) for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283 + x * 40, px = x + Math.cos(a) * r * 0.6, py = y + Math.sin(a) * r * 0.6; g.fillStyle = g === d.msk ? '#fff' : `rgb(${150 + Math.round(rng.next() * 90)},0,0)`; g.beginPath(); g.ellipse(px, py, r * 0.56, r * 0.46, a, 0, 7); g.fill(); } d.col.fillStyle = 'rgb(120,0,150)'; d.col.beginPath(); d.col.arc(x, y, r * 0.24, 0, 7); d.col.fill(); };
  for (const id of ['blossom', 'umbel'] as const) cell(id, (d) => {
    const n = id === 'blossom' ? 16 : 120, R = id === 'blossom' ? 0.34 : 0.43;
    const pts: Pt[] = Array.from({ length: n }, (_, k) => { const a = k * 2.39996, q = Math.sqrt((k + 0.4) / n) * R * rng.range(0.88, 1.06); return [Math.cos(a) * q, 0.5 + Math.sin(a) * q]; });
    for (const p of pts) stem(d, [[0, 0.5], p], 0.007);
    for (const [x, y] of pts) flower(d, x, y, id === 'blossom' ? 0.088 : 0.036);
  }, 1, 0);
  cell('pine0', (d) => needles(d, 78, 0.38, 3, false), 1, 0.01); cell('pine1', (d) => needles(d, 64, 0.35, 9, false), 1, 0.01); cell('burst', (d) => needles(d, 110, 0.46, 15, true), 1, 0);

  // compose, flip so v runs up, build coverage-preserving mips
  const ci = col.getImageData(0, 0, AW, AH).data, mi = msk.getImageData(0, 0, AW, AH).data, base = new Uint8Array(AW * AH * 4);
  for (let y = 0; y < AH; y++) for (let x = 0, s = (AH - 1 - y) * AW * 4, o = y * AW * 4; x < AW; x++, s += 4, o += 4) { base[o] = ci[s]!; base[o + 1] = ci[s + 1]!; base[o + 2] = ci[s + 2]!; base[o + 3] = mi[s + 3]!; }
  const t = new THREE.DataTexture(base, AW, AH, THREE.RGBAFormat, THREE.UnsignedByteType), mips: { data: Uint8Array; width: number; height: number }[] = [{ data: base, width: AW, height: AH }];
  const cov = new Float32Array(COLS * ROWS), hist = new Uint32Array(COLS * ROWS * 256), gain = new Float32Array(COLS * ROWS);
  for (let w = AW, h = AH, lv = 0, src = base; w > 1 && h > 1; lv++) {
    const cs = Math.max(1, CELL >> lv), cellOf = (x: number, y: number) => Math.min(ROWS - 1, (y / cs) | 0) * COLS + Math.min(COLS - 1, (x / cs) | 0);
    if (lv === 0) { for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (src[i]! > 127) cov[cellOf(x, y)]!++; for (let k = 0; k < cov.length; k++) cov[k]! /= cs * cs; }
    const nw = w >> 1, nh = h >> 1, dst = new Uint8Array(nw * nh * 4), ncs = Math.max(1, cs >> 1);
    for (let y = 0, o = 0; y < nh; y++) for (let x = 0; x < nw; x++, o += 4) {
      const a = (y * 2 * w + x * 2) * 4, b = a + w * 4;
      for (let k = 0; k < 4; k++) dst[o + k] = (src[a + k]! + src[a + 4 + k]! + src[b + k]! + src[b + 4 + k]! + 2) >> 2;
    }
    if (ncs >= 8) { // find the gain that keeps coverage at the 0.5 threshold
      hist.fill(0); for (let y = 0, i = 3; y < nh; y++) for (let x = 0; x < nw; x++, i += 4) { const k = Math.min(ROWS - 1, (y / ncs) | 0) * COLS + Math.min(COLS - 1, (x / ncs) | 0); hist[k * 256 + dst[i]!]!++; }
      for (let k = 0; k < cov.length; k++) { let need = cov[k]! * ncs * ncs, v = 255; while (v > 8 && need > 0) { need -= hist[k * 256 + v]!; v--; } gain[k] = cov[k]! > 0 && k >= 16 ? Math.min(4, 128 / (v + 1)) : 1; }
    }
    // the gain is applied to a copy so that it does not compound down the chain
    const out = new Uint8Array(dst); for (let y = 0, i = 3; y < nh; y++) for (let x = 0; x < nw; x++, i += 4) out[i] = Math.min(255, dst[i]! * gain[Math.min(ROWS - 1, (y / ncs) | 0) * COLS + Math.min(COLS - 1, (x / ncs) | 0)]!);
    mips.push({ data: out, width: nw, height: nh }); src = dst; w = nw; h = nh;
  }
  (t as unknown as { mipmaps: unknown[] }).mipmaps = mips; t.generateMipmaps = false; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return (atlas = t);
}
/** Atlas cell -> [u0, v0, du, dv]; v0 is the leaf base. */
export const cellUv = (id: CellId): [number, number, number, number] => { const [x, y, w, h] = CELLS[id]; return [x / AW, 1 - (y + h) / AH, w / AW, h / AH]; };
