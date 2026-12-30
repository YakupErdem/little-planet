/**
 * Hand engraving, drawn stroke by stroke at load time into one atlas. Red = depth of cut, green = gold inlay, blue = matted ground.
 * The makers Alder & Wren of Hollowmere and everything on the plates are invented.
 */
import * as THREE from 'three/webgpu';
import { Rng } from '../core/rng.ts';
/** Pixels per millimetre and the plates: x, y in the atlas and size in millimetres. */
export const PX = 14, ATLAS = [2560, 800] as const;
export const PLATES = { left: { x: 4, y: 4, w: 168, h: 14.4 }, right: { x: 4, y: 214, w: 168, h: 14.4 }, floor: { x: 4, y: 424, w: 63, h: 23 }, butt: { x: 900, y: 424, w: 32, h: 18 }, barrel: { x: 1360, y: 424, w: 84, h: 9 }, sight: { x: 1360, y: 560, w: 27, h: 11 }, bolt: { x: 1860, y: 560, w: 14, h: 6 } } as const;
type C = CanvasRenderingContext2D;
let g: C; const rng = new Rng(447);
const cut = (w: number, d: number, f: () => void) => { for (const [k, a] of [[2.1, 0.28], [1.35, 0.5], [0.7, 1]] as const) { g.strokeStyle = `rgba(${Math.round(255 * d)},0,0,${a})`; g.lineWidth = w * k; g.beginPath(); f(); g.stroke(); } };
const gold = (f: () => void) => { g.fillStyle = 'rgb(0,255,0)'; g.beginPath(); f(); g.fill(); };
/** Tapered cut: the graver goes in, digs and lifts out. */
const taper = (pts: [number, number][], w: number, d = 0.8) => { for (let i = 1; i < pts.length; i++) { const t = i / pts.length, k = Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.12)) ** 0.7; cut(Math.max(0.05, w * k), d, () => { g.moveTo(...pts[i - 1]!); g.lineTo(...pts[i]!); }); } };
const arc = (cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, n = 26) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, a = a0 + (a1 - a0) * t, r = r0 + (r1 - r0) * t; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as [number, number]; });
/** The ground between the ornament is cut away and blackened; `bare` leaves metal standing in it. */
const sunk = (f: () => void, d = 0.74) => { g.fillStyle = `rgb(${Math.round(255 * d)},0,190)`; g.beginPath(); f(); g.fill('evenodd'); };
const bare = (f: () => void, line = 0) => { g.globalCompositeOperation = 'source-over'; g.beginPath(); f(); if (line) { g.strokeStyle = '#000'; g.lineWidth = line; g.stroke(); } else { g.fillStyle = '#000'; g.fill(); } g.globalCompositeOperation = 'lighten'; };
/** Acanthus leaf: outline, midrib and shading strokes. */
function leaf(x: number, y: number, a: number, l: number, s: number) {
  const c = Math.cos(a), n = Math.sin(a), at = (u: number, v: number): [number, number] => [x + c * u * l - n * v * l * s, y + n * u * l + c * v * l * s], side = (k: number) => Array.from({ length: 13 }, (_, i) => { const t = i / 12; return at(t, k * Math.sin(Math.PI * t ** 0.75) * 0.34 * (1 + 0.16 * Math.sin(t * 15))); });
  const A = side(1), B = side(-0.7); bare(() => { g.moveTo(...A[0]!); for (const q of A) g.lineTo(...q); for (const q of [...B].reverse()) g.lineTo(...q); }); taper(A, 0.1); taper(B, 0.09); taper([at(0, 0), at(0.4, 0.05), at(0.8, 0.04), at(0.96, 0)], 0.09, 0.7); for (let i = 1; i < 6; i++) { const t = 0.12 + i * 0.13; taper([at(t, 0.05), at(t + 0.07, 0.13), at(t + 0.1, 0.24 * Math.sin(Math.PI * t))], 0.055, 0.55); }
}
/** English scroll: a tightening spiral with leaves thrown off its back. */
function scroll(cx: number, cy: number, r: number, a0: number, dir: number, turns = 1.55) {
  const a1 = a0 + dir * turns * Math.PI * 2, p = arc(cx, cy, r, r * 0.1, a0, a1, 54), q = arc(cx, cy, r * 0.86, r * 0.06, a0, a1, 54); bare(() => { g.moveTo(...p[0]!); for (const v of p) g.lineTo(...v); }, r * 0.17);
  for (let i = 1; i < 42; i += 4) { const [x, y] = p[i]!, a = a0 + ((a1 - a0) * i) / 54; leaf(x, y, a + dir * 0.75, r * (0.86 - i * 0.013), dir); } taper(p, 0.12, 0.95); taper(q, 0.09, 0.8); for (let i = 2; i < 44; i += 1.6) { const a = a0 + ((a1 - a0) * i) / 54, k = r + (r * 0.1 - r) * (i / 54); taper([[cx + Math.cos(a) * k * 0.95, cy + Math.sin(a) * k * 0.95], [cx + Math.cos(a + dir * 0.09) * k * 0.78, cy + Math.sin(a + dir * 0.09) * k * 0.78]], 0.05, 0.5); }
  bare(() => g.arc(cx, cy, r * 0.17, 0, 7)); gold(() => g.arc(cx, cy, r * 0.13, 0, 7)); cut(0.06, 0.9, () => g.arc(cx, cy, r * 0.17, 0, 7));
}
const ground = (x: number, y: number, w: number, h: number, inside: (x: number, y: number) => boolean) => { for (let i = 0; i < w * h * 22; i++) { const a = x + rng.next() * w, b = y + rng.next() * h; if (!inside(a, b)) continue; g.fillStyle = `rgba(${90 + rng.next() * 80},0,255,0.75)`; g.beginPath(); g.arc(a, b, 0.045 + rng.next() * 0.03, 0, 7); g.fill(); } };
const frame = (w: number, h: number) => { cut(0.16, 0.9, () => g.rect(0.55, 0.55, w - 1.1, h - 1.1)); cut(0.07, 0.6, () => g.rect(1.0, 1.0, w - 2, h - 2)); for (let x = 1.2; x < w - 1; x += 0.42) for (const y of [0.78, h - 0.78]) cut(0.05, 0.6, () => { g.moveTo(x, y - 0.13); g.lineTo(x + 0.16, y + 0.13); }); };
/** A swallow, wings spread. Inlaid in gold, feathers cut afterwards. */
function swallow(x: number, y: number, s: number, a: number, flip = 1) {
  g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s * flip);
  const wing = (k: number) => () => { g.moveTo(-0.05, 0.1 * k); g.bezierCurveTo(0.35, 0.55 * k, 0.1, 1.35 * k, -0.75, 1.95 * k); g.bezierCurveTo(-0.45, 1.3 * k, -0.5, 0.8 * k, -0.62, 0.16 * k); };
  const body = () => { g.moveTo(1.02, 0.02); g.bezierCurveTo(0.7, 0.3, 0.1, 0.32, -0.7, 0.13); g.lineTo(-1.75, 0.52); g.lineTo(-1.12, 0.03); g.lineTo(-1.75, -0.44); g.lineTo(-0.7, -0.1); g.bezierCurveTo(0.1, -0.26, 0.7, -0.22, 1.02, 0.02); }; gold(body); gold(wing(1)); gold(wing(-1)); cut(0.06, 0.8, body); cut(0.06, 0.8, wing(1)); cut(0.06, 0.8, wing(-1));
  for (const k of [1, -1]) for (let i = 0; i < 6; i++) cut(0.035, 0.6, () => { g.moveTo(-0.05 - i * 0.08, (0.3 + i * 0.13) * k); g.quadraticCurveTo(-0.25 - i * 0.07, (0.6 + i * 0.16) * k, -0.5 - i * 0.04, (0.75 + i * 0.19) * k); }); g.restore();
}
/** Oak spray with acorns. */
function oak(x: number, y: number, a: number, l: number) {
  g.save(); g.translate(x, y); g.rotate(a); taper([[0, 0], [l * 0.3, -0.35], [l * 0.65, 0.3], [l, 0]], 0.2, 1);
  for (let i = 0; i < 6; i++) { const u = l * (0.1 + i * 0.165), k = i % 2 ? 1 : -1, r = 3.5 - i * 0.24; g.save(); g.translate(u, 0); g.rotate(k * 0.85); const o = Array.from({ length: 41 }, (_, j) => { const t = j / 40, s = t < 0.5 ? t * 2 : 2 - t * 2, w = Math.sin(Math.PI * s ** 0.85) * 0.34 * (1 + 0.34 * Math.cos(s * 22)) * (t < 0.5 ? 1 : -1); return [s * r, w * r] as [number, number]; }); bare(() => { for (const q of o) g.lineTo(...q); }); taper(o, 0.1, 0.95); taper([[0, 0], [r * 0.9, 0]], 0.09, 0.8); for (let j = 1; j < 5; j++) for (const q of [1, -1]) taper([[r * j * 0.17, 0], [r * (j * 0.17 + 0.12), q * r * 0.17]], 0.05, 0.6); g.restore(); }
  for (const u of [0.28, 0.6]) { g.save(); g.translate(l * u, 1.6); g.rotate(0.9); gold(() => g.ellipse(0.95, 0, 0.85, 0.52, 0, 0, 7)); cut(0.08, 0.9, () => g.ellipse(0.95, 0, 0.85, 0.52, 0, 0, 7)); cut(0.12, 1, () => g.ellipse(0.25, 0, 0.42, 0.66, 0, 0, 7)); for (let i = -2; i < 3; i++) cut(0.04, 0.7, () => { g.moveTo(0.05, i * 0.2); g.lineTo(0.55, i * 0.2 + 0.1); }); g.restore(); } g.restore();
}
/** The little planet: hills, a house, an oak, and a sun that never moves. */
function planet(x: number, y: number, r: number) {
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2, k = i % 2 ? 1.34 : 1.55; taper([[x + Math.cos(a) * r * 1.13, y + Math.sin(a) * r * 1.13], [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k]], 0.09, 0.8); }
  cut(0.14, 1, () => g.arc(x, y, r, 0, 7)); cut(0.06, 0.6, () => g.arc(x, y, r * 1.06, 0, 7)); for (let i = 0; i < 9; i++) { const t = -0.8 + i * 0.2; taper(Array.from({ length: 14 }, (_, j) => { const u = -1 + j / 6.5, w = Math.sqrt(Math.max(0, 0.93 - t * t)); return [x + u * w * r, y + (t + 0.05 * Math.sin(u * 5 + i * 2)) * r] as [number, number]; }), 0.06, 0.6); }
  const on = (a: number, f: () => void) => { g.save(); g.translate(x + Math.cos(a) * r, y + Math.sin(a) * r); g.rotate(a + Math.PI / 2); f(); g.restore(); };
  on(-1.35, () => { gold(() => { g.moveTo(-0.65, 0.05); g.lineTo(-0.65, -0.62); g.lineTo(0, -1.1); g.lineTo(0.65, -0.62); g.lineTo(0.65, 0.05); }); cut(0.05, 0.8, () => { g.moveTo(-0.75, -0.55); g.lineTo(0, -1.1); g.lineTo(0.75, -0.55); g.rect(-0.12, -0.35, 0.24, 0.35); }); });
  on(-2.2, () => { taper([[0, 0], [0.03, -0.7]], 0.17, 1); for (let i = 0; i < 9; i++) cut(0.06, 0.8, () => g.arc(Math.cos(i * 0.7) * 0.42, -1.15 + Math.sin(i * 0.7) * 0.35, 0.3, 0, 7)); }); on(-0.35, () => { for (const k of [0, 0.5, 0.95]) cut(0.06, 0.9, () => { g.moveTo(-0.42 + k * 0.28, -0.2 - k * 0.8); g.lineTo(0, -0.85 - k * 0.8); g.lineTo(0.42 - k * 0.28, -0.2 - k * 0.8); }); });
}
const text = (s: string, x: number, y: number, size: number, o: { gold?: boolean; sp?: number; align?: CanvasTextAlign; it?: boolean } = {}) => {
  g.font = `${o.it ? 'italic ' : ''}600 ${size}px Georgia, "Times New Roman", serif`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; const sp = (o.sp ?? 0.12) * size, w = [...s].reduce((a, c) => a + g.measureText(c).width + sp, -sp); let u = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
  for (const c of s) { if (o.gold) { g.fillStyle = 'rgb(0,255,0)'; g.fillText(c, u, y); } for (const [k, a] of [[0.07, 0.4], [0.025, 1]] as const) { g.strokeStyle = `rgba(${o.gold ? 130 : 255},0,0,${a})`; g.lineWidth = size * k; g.strokeText(c, u, y); } if (!o.gold) { g.fillStyle = 'rgba(210,0,0,1)'; g.fillText(c, u, y); } u += g.measureText(c).width + sp; }
};
let done: THREE.CanvasTexture | null = null;
export function engravingAtlas(): THREE.Texture {
  if (done) return done; const cv = document.createElement('canvas'); [cv.width, cv.height] = ATLAS; g = cv.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, ...ATLAS); g.lineCap = 'round'; g.lineJoin = 'round';
  const on = (k: keyof typeof PLATES, f: (w: number, h: number) => void) => { const p = PLATES[k]; g.save(); g.beginPath(); g.rect(p.x, p.y, p.w * PX, p.h * PX); g.clip(); g.translate(p.x, p.y); g.scale(PX, PX); g.globalCompositeOperation = 'lighten'; f(p.w, p.h); g.restore(); };
  // left: swallows over a rising sun between scrolls; the number at the rear
  on('left', (w, h) => {
    const m = h / 2; sunk(() => { g.rect(1.3, 1.3, 128.6, h - 2.6); g.ellipse(66, m, 23, 6.1, 0, 0, 7); }); sunk(() => g.ellipse(66, m, 22.7, 5.9, 0, 0, 7), 0.34); sunk(() => g.rect(131.6, 1.9, w - 133.6, h - 3.8), 0.9); ground(1.2, 1.2, 128, h - 2.4, (x, y) => Math.abs(x - 66) > 23 || Math.hypot((x - 66) / 23, (y - m) / 6) > 1);
    for (let i = 0; i < 5; i++) { scroll(8 + i * 8.7, m + (i % 2 ? 1.3 : -1.3), 4.9, i % 2 ? 2.6 : -2.6, i % 2 ? 1 : -1); scroll(124 - i * 8.7, m + (i % 2 ? 1.3 : -1.3), 4.9, i % 2 ? 0.5 : -0.5, i % 2 ? -1 : 1); }
    for (let i = 0; i <= 26; i++) { const a = -Math.PI * (i / 26); taper([[66 + Math.cos(a) * 3.4, m + 4.9 + Math.sin(a) * 3.4], [66 + Math.cos(a) * (i % 2 ? 9 : 14) * (0.6 + Math.abs(Math.cos(a)) * 0.9), m + 4.9 + Math.sin(a) * (i % 2 ? 7 : 9.4)]], 0.1, 0.75); } gold(() => g.arc(66, m + 4.9, 2.9, Math.PI, 0)); cut(0.09, 0.9, () => g.arc(66, m + 4.9, 2.9, Math.PI, 0));
    taper(Array.from({ length: 30 }, (_, i) => [45 + i * 1.45, m + 4.9 + Math.sin(i * 0.5) * 0.5] as [number, number]), 0.13, 0.9); taper(Array.from({ length: 30 }, (_, i) => [47 + i * 1.32, m + 5.6 + Math.sin(i * 0.42 + 2) * 0.35] as [number, number]), 0.09, 0.7);
    swallow(54, m - 1.2, 2.5, -0.35); swallow(77.5, m - 2.3, 1.75, -2.75, -1); swallow(66.5, m - 3.6, 1.1, -0.1);
    cut(0.13, 0.9, () => { g.moveTo(130.5, 1.2); g.lineTo(130.5, h - 1.2); }); text('ALDER & WREN', 148.6, 5.2, 3.0, { align: 'center', gold: true }); text('Hollowmere', 148.6, 7.95, 1.95, { align: 'center', it: true, sp: 0.04, gold: true }); text('No. LP–0447', 148.6, 10.75, 1.95, { align: 'center', gold: true }); frame(w, h);
  });
  // right: oak spray below and behind the port
  on('right', (w, h) => { sunk(() => { g.rect(1.3, 1.3, 43, h - 2.6); g.rect(w - 41, 1.3, 39.7, h - 2.6); }); ground(1.2, 1.2, w - 2.4, h - 2.4, (x) => x < 44 || x > 128); const m = h / 2; oak(7, m + 0.4, 0.02, 32); for (let i = 0; i < 4; i++) scroll(w - 7 - i * 8.6, m + (i % 2 ? 1.3 : -1.3), 4.9, i % 2 ? 0.5 : -0.5, i % 2 ? -1 : 1); for (let i = 0; i < 26; i++) leaf(47 + i * 3.05, h - 2.5, -0.45 + (i % 2) * 0.35, 3.1, i % 2 ? 1 : -1); frame(w, h); });
  on('floor', (w, h) => { sunk(() => { g.rect(1.4, 1.4, w - 2.8, h - 2.8); g.ellipse(w / 2, h / 2, 10.3, 10.3, 0, 0, 7); }); ground(1.4, 1.4, w - 2.8, h - 2.8, (x, y) => Math.hypot(x - w / 2, y - h / 2) > 10.4 && !(Math.abs(y - h / 2) < 1.9 && Math.abs(x - w / 2) > 22)); planet(w / 2, h / 2, 6.1); cut(0.13, 0.9, () => g.arc(w / 2, h / 2, 10.2, 0, 7)); for (const s of [0, 1]) for (const v of [-1, 1]) { const f = (x: number) => (s ? w - x : x); scroll(f(16.4), h / 2 + v * 5.1, 4.3, s ? 0.4 : 2.7, (s ? -1 : 1) * v); scroll(f(7), h / 2 + v * 5.1, 4.1, s ? 3 : 0.1, (s ? 1 : -1) * v); } frame(w, h); });
  on('butt', (w, h) => { cut(0.13, 0.9, () => g.ellipse(w / 2, h / 2, 14.6, 7.6, 0, 0, 7)); cut(0.06, 0.6, () => g.ellipse(w / 2, h / 2, 14, 7, 0, 0, 7)); text('A', w / 2 - 3.1, h / 2 + 2.5, 7.4, { align: 'center' }); text('W', w / 2 + 2.7, h / 2 + 2.5, 7.4, { align: 'center' }); text('&', w / 2, h / 2 + 0.9, 2.6, { align: 'center', it: true }); for (const s of [1, -1]) leaf(w / 2 + s * 7.6, h / 2 + 0.2, s > 0 ? 0.15 : Math.PI - 0.15, 5.2, s); });
  on('barrel', (w, h) => { text('ALDER & WREN · MAKERS · HOLLOWMERE', w / 2, h / 2 + 1.0, 2.7, { align: 'center', gold: true }); for (const s of [1, -1]) leaf(w / 2 + s * 38, h / 2 + 0.2, s > 0 ? 0 : Math.PI, 4.2, s); });
  on('sight', (w, h) => { text('ALDER & WREN', w / 2, h / 2 - 0.5, 2.25, { align: 'center', gold: true }); text('SWIFT 4 × 32', w / 2, h / 2 + 2.6, 1.8, { align: 'center' }); }); on('bolt', (w, h) => text('0447', w / 2, h / 2 + 1.2, 3.3, { align: 'center' }));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.flipY = false; t.name = 'engraving'; return (done = t);
}
