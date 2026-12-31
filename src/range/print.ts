/** Hand-painted lettering: the sign, the distance stakes, the crates and the scoreboard. One canvas, redrawn only when the score changes. */
import * as THREE from 'three/webgpu';
import { ATLAS } from './material.ts';
import { PRINT } from './build.ts';
const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif', CREAM = '#cfc5a6', GREEN = '#2c3b30', OCHRE = '#c39a4a';
export interface Board { mode: string; line: string; rows: [string, string, boolean][] }
export class Print {
  readonly texture: THREE.CanvasTexture; private g: CanvasRenderingContext2D; private last = '';
  constructor() {
    const c = document.createElement('canvas'); c.width = c.height = ATLAS; this.g = c.getContext('2d')!; const g = this.g; g.fillStyle = CREAM; g.fillRect(0, 0, ATLAS, ATLAS); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    { const [x, y, w, h] = PRINT.sign; g.fillStyle = GREEN; g.fillRect(x, y, w, h); g.strokeStyle = CREAM; g.lineWidth = 5; g.strokeRect(x + 16, y + 14, w - 32, h - 28); g.fillStyle = CREAM; g.font = `600 82px ${SERIF}`; g.fillText('HOLLOWMERE RANGE', x + w / 2, y + 100); g.fillStyle = OCHRE; g.font = `italic 43px ${SERIF}`; g.fillText('tin, clay and paper only. The hares are friends.', x + w / 2, y + 156); }
    (['m0', 'm1', 'm2'] as const).forEach((k, i) => { const [x, y, w, h] = PRINT[k]; g.fillStyle = CREAM; g.fillRect(x, y, w, h); g.fillStyle = '#26221d'; g.font = `600 190px ${SERIF}`; g.fillText(String((i + 1) * 4), x + w / 2, y + 184); });
    { const [x, y, w, h] = PRINT.crate; g.fillStyle = '#8f7a58'; g.fillRect(x, y, w, h); g.fillStyle = '#2a211a'; g.font = `600 37px ${SERIF}`; g.fillText('ALDER & WREN', x + w / 2, y + 48); g.font = `italic 25px ${SERIF}`; g.fillText('clay discs · with care', x + w / 2, y + 86); }
    this.texture = new THREE.CanvasTexture(c); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 8; this.draw({ mode: 'Free practice', line: '', rows: [] });
  }
  draw(b: Board) {
    const key = JSON.stringify(b); if (key === this.last) return; this.last = key; const g = this.g, [x, y, w, h] = PRINT.board; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = GREEN; g.fillRect(x, y, w, h); g.strokeStyle = CREAM; g.lineWidth = 3; g.strokeRect(x + 20, y + 20, w - 40, h - 40);
    g.fillStyle = CREAM; g.textAlign = 'center'; g.font = `600 70px ${SERIF}`; g.fillText(b.mode, x + w / 2, y + 100); g.fillStyle = OCHRE; g.font = `italic 44px ${SERIF}`; g.fillText(b.line || 'best of all days', x + w / 2, y + 156); g.fillRect(x + w / 2 - 150, y + 180, 300, 2.5);
    b.rows.forEach(([n, v, on], i) => { const Y = y + 252 + i * 72; g.fillStyle = on ? OCHRE : CREAM; g.font = `${on ? 'italic ' : ''}48px ${SERIF}`; g.textAlign = 'left'; g.fillText(n, x + 96, Y); g.textAlign = 'right'; g.fillText(v, x + w - 96, Y); g.globalAlpha = 0.35; g.fillRect(x + 96, Y + 16, w - 192, 1.5); g.globalAlpha = 1; });
    g.restore(); g.textAlign = 'center'; this.texture.needsUpdate = true;
  }
}
