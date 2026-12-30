/** Everything printed on the machine (dials, decals, badges, data plate), drawn in code into one atlas. "Harlan" is an invented maker. */
import * as THREE from 'three/webgpu';

const W = 2048, H = 1024;
/** Pixel rectangles: x, y, w, h (y down). */
export const REG = {
  speed: [0, 0, 512, 512], amps: [512, 0, 512, 512], stripe: [1024, 0, 1024, 176], danger: [1024, 184, 500, 250], oil: [1536, 184, 500, 250],
  badge: [0, 520, 320, 320], throttle: [336, 520, 170, 400], plate: [520, 520, 440, 280], cap: [976, 520, 256, 256], labels: [1248, 444, 780, 90], tag: [1248, 548, 220, 330],
  eight: [1480, 548, 300, 200], warnFoot: [1480, 760, 540, 160], ruler: [520, 810, 440, 90],
} as const;
export type Region = keyof typeof REG;
export const regionUv = (r: Region, u: number, v: number): [number, number] => { const [x, y, w, h] = REG[r]; return [(x + 2 + u * (w - 4)) / W, 1 - (y + 2 + (1 - v) * (h - 4)) / H]; };

export function createAtlas(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d')!;
  c.clearRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  const grot = (px: number, w = 700) => `${w} ${px}px "Helvetica Neue", Helvetica, Arial, sans-serif`, cond = (px: number) => `700 ${px}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`, script = (px: number) => `italic 700 ${px}px "Snell Roundhand", "Brush Script MT", Georgia, serif`, slab = (px: number) => `italic 900 ${px}px Rockwell, "Arial Black", Georgia, serif`;
  const INK = '#d9cfb4', DARK = '#1b1a18', RED = '#8e1d14', CREAM = '#dccfa8';
  const fit = (s: string, x: number, y: number, max: number, sp = 0) => { (c as unknown as { letterSpacing: string }).letterSpacing = `${sp}px`; c.fillText(s, x, y, max); (c as unknown as { letterSpacing: string }).letterSpacing = '0px'; };
  const rr = (x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.roundRect(x, y, w, h, r); };

  // --- dials: zero at 225 deg, sweep 270 deg (see needle code in cockpit.ts) ---
  const face = (cx: number, cy: number) => {
    c.save(); c.beginPath(); c.arc(cx, cy, 250, 0, 7); c.clip();
    const g = c.createRadialGradient(cx - 40, cy - 60, 30, cx, cy, 256); g.addColorStop(0, '#24231f'); g.addColorStop(0.8, '#1a1917'); g.addColorStop(1, '#121110'); c.fillStyle = g; c.fillRect(cx - 256, cy - 256, 512, 512);
    c.strokeStyle = 'rgba(217,207,180,.55)'; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, 236, 0, 7); c.stroke(); c.restore();
  };
  const pt = (cx: number, cy: number, a: number, r: number): [number, number] => [cx + Math.sin(a) * r, cy - Math.cos(a) * r];
  const tick = (cx: number, cy: number, a: number, r0: number, r1: number, w: number, col = INK) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(...pt(cx, cy, a, r0)); c.lineTo(...pt(cx, cy, a, r1)); c.stroke(); };
  face(256, 256);
  for (let i = 0; i <= 40; i++) { const a = -2.356 + (i / 40) * 4.712; tick(256, 256, a, i % 4 ? 206 : 188, 226, i % 4 ? 4 : 9); }
  c.fillStyle = INK; c.font = grot(56, 600); for (let i = 0; i <= 10; i += 2) { const [x, y] = pt(256, 256, -2.356 + (i / 10) * 4.712, 146); c.fillText(String(i), x, y); }
  c.font = grot(24, 600); fit('MILES PER HOUR', 256, 172, 150, 1.5); c.font = script(40); c.fillText('Harlan', 256, 334);
  c.fillStyle = '#0c0c0b'; rr(180, 372, 152, 44, 5); c.fill(); c.strokeStyle = 'rgba(217,207,180,.4)'; c.lineWidth = 2; c.stroke();
  c.font = `700 36px "Courier New", monospace`; ['0', '2', '8', '4', '7'].forEach((d, i) => { c.fillStyle = i === 4 ? '#c9b98f' : '#0c0c0b'; if (i === 4) c.fillRect(303, 374, 27, 40); c.fillStyle = i === 4 ? '#5d1710' : '#d4cbb2'; c.fillText(d, 195 + i * 30.5, 396); });
  c.fillStyle = INK; c.font = grot(20, 600); fit('HOURS', 256, 436, 90, 2);
  face(768, 256);
  for (let i = 0; i <= 24; i++) { const a = -1.05 + (i / 24) * 2.1; tick(768, 256, a, i % 4 ? 204 : 186, 224, i % 4 ? 4 : 8, i < 4 ? '#a8372a' : INK); }
  c.fillStyle = INK; c.font = grot(46, 600); [['30', -1.05], ['15', -0.525], ['0', 0], ['15', 0.525], ['30', 1.05]].forEach(([s, a]) => { const [x, y] = pt(768, 256, a as number, 148); c.fillText(s as string, x, y); });
  c.font = grot(30, 700); fit('AMPERES', 768, 196, 150, 2); c.font = grot(54, 500); c.fillText('−', 640, 250); c.fillText('+', 896, 250);
  c.font = grot(20, 600); fit('DISCHARGE      CHARGE', 768, 300, 250, 1);
  // fuel scale in the lower half of the same instrument
  c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.arc(768, 256, 206, Math.PI * 0.5 - 0.7, Math.PI * 0.5 + 0.7); c.stroke();
  for (let i = 0; i <= 4; i++) { const a = Math.PI + 0.7 - (i / 4) * 1.4; tick(768, 256, a, 188, 224, i % 2 ? 4 : 8, i ? INK : '#a8372a'); }
  c.fillStyle = INK; c.font = grot(38, 700); c.fillText('E', 768 - 122, 256 + 112); c.fillText('F', 768 + 122, 256 + 112); c.font = grot(24, 700); fit('FUEL', 768, 256 + 138, 90, 2);

  // --- hood stripe: cream band, brand in red, speed line ---
  { const x = 1024, h = 176; c.save(); c.beginPath(); c.moveTo(x + 4, 40); c.lineTo(x + 1000, 14); c.quadraticCurveTo(x + 1020, 16, x + 1012, 34); c.lineTo(x + 968, h - 26); c.quadraticCurveTo(x + 960, h - 14, x + 940, h - 14); c.lineTo(x + 4, h - 34); c.closePath(); c.fillStyle = CREAM; c.fill(); c.clip();
    c.fillStyle = DARK; c.fillRect(x, h - 48, 1024, 8); c.fillStyle = RED; c.font = slab(98); c.textAlign = 'left'; fit('HARLAN', x + 330, 86, 430, 12); c.font = script(66); c.fillStyle = DARK; c.fillText('Yardmaster', x + 40, 84, 260); c.textAlign = 'center'; c.fillStyle = DARK; c.font = slab(104); c.fillText('8', x + 880, 86); c.restore(); }
  // --- safety decals ---
  { const [x, y, w, h] = REG.danger; rr(x + 6, y + 6, w - 12, h - 12, 14); c.fillStyle = '#d8cda9'; c.fill(); c.lineWidth = 5; c.strokeStyle = DARK; c.stroke();
    rr(x + 22, y + 22, w - 44, 74, 8); c.fillStyle = '#9c2417'; c.fill(); c.fillStyle = '#eee5cb'; c.font = grot(62, 900); fit('DANGER', x + w / 2, y + 61, 400, 8);
    c.fillStyle = DARK; c.font = cond(33); c.fillText('KEEP HANDS AND FEET', x + w / 2, y + 128, 440); c.fillText('FROM UNDER DECK', x + w / 2, y + 164, 440); c.font = cond(24); c.fillText('STOP ENGINE BEFORE CLEARING CHUTE', x + w / 2, y + 208, 440); }
  { const [x, y, w, h] = REG.oil; rr(x + 6, y + 6, w - 12, h - 12, 10); c.fillStyle = '#c99a2c'; c.fill(); c.lineWidth = 5; c.strokeStyle = DARK; c.stroke(); c.fillStyle = DARK; c.font = grot(46, 900); fit('CHECK OIL', x + w / 2, y + 50, 420, 3); c.fillRect(x + 24, y + 80, w - 48, 4);
    c.font = cond(27); ['BEFORE EACH USE. S.A.E. 30 ABOVE 40° F.', 'BLOW CHAFF FROM COOLING FINS', 'EVERY 25 HOURS. GREASE SPINDLES', 'AND KINGPINS EVERY 10 HOURS.'].forEach((s, i) => c.fillText(s, x + w / 2, y + 108 + i * 34, w - 50)); }
  { const [x, y, w, h] = REG.warnFoot; rr(x + 5, y + 5, w - 10, h - 10, 8); c.fillStyle = '#cdbf97'; c.fill(); c.fillStyle = DARK; c.font = cond(34); c.fillText('DISENGAGE BLADES AND SET BRAKE', x + w / 2, y + 42, w - 40); c.fillText('BEFORE LEAVING SEAT', x + w / 2, y + 82, w - 40); c.fillStyle = '#8e1d14'; c.font = cond(26); c.fillText('NOT A PASSENGER VEHICLE', x + w / 2, y + 124, w - 40); }
  // --- round nose badge: enamel shield ---
  { const [x, y, w] = REG.badge, cx = x + w / 2, cy = y + w / 2; c.fillStyle = '#b9b7b0'; c.beginPath(); c.arc(cx, cy, 158, 0, 7); c.fill(); c.fillStyle = '#7d1810'; c.beginPath(); c.arc(cx, cy, 142, 0, 7); c.fill(); c.fillStyle = '#1c1b1a'; c.beginPath(); c.arc(cx, cy, 98, 0, 7); c.fill(); c.strokeStyle = '#c9c4b2'; c.lineWidth = 5; c.stroke();
    c.fillStyle = '#dfd5b8'; c.font = slab(150); c.fillText('8', cx - 4, cy + 6); c.font = grot(27, 800); const arc = (s: string, r: number, a0: number, da: number, flip: boolean) => [...s].forEach((ch, i) => { const a = a0 + (i - (s.length - 1) / 2) * da; c.save(); c.translate(cx + Math.sin(a) * r, cy - Math.cos(a) * r); c.rotate(flip ? a + Math.PI : a); c.fillText(ch, 0, 0); c.restore(); }); arc('HARLAN', 120, 0, 0.25, false); arc('.OIHO ,ESORLEM', 120, Math.PI, 0.17, true); }
  { const [x, y, w, h] = REG.throttle; rr(x + 4, y + 4, w - 8, h - 8, 22); c.fillStyle = '#a9a69c'; c.fill(); rr(x + 12, y + 12, w - 24, h - 24, 16); c.fillStyle = '#23211f'; c.fill(); c.fillStyle = INK; c.font = grot(24, 700); c.textAlign = 'left'; ([['START', 52], ['FAST', 112], ['SLOW', 300], ['STOP', 352]] as const).forEach(([s, yy]) => { c.fillText(s, x + 76, y + yy, 80); c.fillRect(x + 58, y + yy - 2, 12, 4); }); c.beginPath(); c.moveTo(x + 84, y + 140); c.lineTo(x + 130, y + 140); c.lineTo(x + 88, y + 272); c.closePath(); c.fill(); c.textAlign = 'center'; }
  { const [x, y, w, h] = REG.plate; rr(x + 3, y + 3, w - 6, h - 6, 12); c.fillStyle = '#a7a396'; c.fill(); rr(x + 12, y + 12, w - 24, h - 24, 8); c.fillStyle = '#2a2826'; c.fill(); c.fillStyle = '#c9c3b0'; c.font = script(54); c.fillText('Harlan', x + w / 2, y + 48); c.font = grot(17, 600); fit('HARLAN IMPLEMENT WORKS · MELROSE, OHIO', x + w / 2, y + 86, w - 50);
    ([['MODEL', 'YM-8'], ['SERIAL', '8-04417'], ['H.P.', '8 @ 3600']] as const).forEach(([a, b], i) => { const yy = y + 122 + i * 44; c.font = grot(20, 700); c.textAlign = 'left'; c.fillStyle = '#c9c3b0'; c.fillText(a, x + 34, yy); c.fillStyle = '#aaa698'; c.fillRect(x + 132, yy - 16, 270, 32); c.fillStyle = '#23211e'; c.font = `700 27px "Courier New", monospace`; c.fillText(b, x + 146, yy + (i % 2 ? 2 : -1)); }); c.textAlign = 'center'; }
  { const [x, y, w] = REG.cap, cx = x + w / 2, cy = y + w / 2; c.fillStyle = '#17161a'; c.fillRect(x, y, w, w); c.fillStyle = '#6f1610'; c.beginPath(); c.arc(cx, cy, 104, 0, 7); c.fill(); c.strokeStyle = '#c4beaa'; c.lineWidth = 5; c.stroke(); c.fillStyle = '#d8cfb3'; c.font = script(118); c.fillText('H', cx - 4, cy + 4); }
  { const [x, y, w, h] = REG.labels; c.fillStyle = DARK; c.fillRect(x, y, w, h); c.fillStyle = INK; c.font = grot(36, 700); ['IGNITION', 'LIGHTS', 'BLADES', 'CHOKE'].forEach((s, i) => fit(s, x + 98 + i * 195, y + 46, 176, 3)); }
  { const [x, y, w, h] = REG.tag; c.beginPath(); c.moveTo(x + 60, y + 4); c.lineTo(x + w - 60, y + 4); c.lineTo(x + w - 5, y + 60); c.lineTo(x + w - 5, y + h - 5); c.lineTo(x + 5, y + h - 5); c.lineTo(x + 5, y + 60); c.closePath(); c.fillStyle = '#a88d5c'; c.fill(); c.fillStyle = '#3d2b1a'; c.beginPath(); c.arc(x + w / 2, y + 42, 17, 0, 7); c.fill(); c.font = `italic 600 60px "Bradley Hand", "Snell Roundhand", cursive`; c.fillStyle = '#2c3350'; c.fillText('mower', x + w / 2, y + 140, 190); c.font = `italic 500 34px "Bradley Hand", cursive`; c.fillText('spare in', x + w / 2, y + 208, 180); c.fillText('barn', x + w / 2, y + 252, 180); }
  { const [x, y, w, h] = REG.eight; c.fillStyle = CREAM; c.font = slab(190); c.fillText('8', x + 80, y + h / 2 + 6); c.font = slab(54); c.fillText('H.P.', x + 212, y + h / 2 + 44); }
  { const [x, y, w, h] = REG.ruler; c.fillStyle = '#9b988d'; c.fillRect(x, y, w, h); c.fillStyle = DARK; for (let i = 0; i < 8; i++) { c.fillRect(x + 30 + i * 54, y + 10, 5, 34); } c.font = grot(32, 700); ['1', '1½', '2', '2½', '3', '3½', '4'].forEach((s, i) => c.fillText(s, x + 32 + i * 54 + 27, y + 66)); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
