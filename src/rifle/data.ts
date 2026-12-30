/** Loads the baked rifle (public/baked/rifle.bin). Metres, rifle space (see shape.ts). */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RIFLE_MAGIC, type RiflePart } from './parts.ts';
let cache: Promise<Record<string, THREE.BufferGeometry>> | null = null;
/** One geometry per moving group, plus 'stock' for the wood. */
export const loadRifle = () => (cache ??= fetch(`${import.meta.env.BASE_URL}baked/rifle.bin`).then((r) => { if (!r.ok) throw new Error('baked/rifle.bin missing: run "node src/rifle/bake.ts"'); return r.arrayBuffer(); }).then(parse));
function parse(buf: ArrayBuffer) {
  const dv = new DataView(buf); if (dv.getUint32(0, true) !== RIFLE_MAGIC) throw new Error('rifle.bin: bad header');
  const hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))) as RiflePart[], sets: Record<string, THREE.BufferGeometry[]> = {}; let o = 8 + hl; const take = (b: number) => { const s = o; o += Math.ceil(b / 4) * 4; return s; };
  for (const h of head) {
    const n = h.verts, P = new Int16Array(buf, take(n * 8), n * 4), N = new Int16Array(buf, take(n * 8), n * 4), A = new Uint8Array(buf, take(n * 4), n * 4), idx = new Uint16Array(buf, take(h.index * 2), h.index).slice(), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), aux = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = P[i * 4 + k]! * 2e-5; nor[i * 3 + k] = N[i * 4 + k]! / 32767; aux[i * 4 + k] = A[i * 4 + k]! / 255; } aux[i * 4 + 3] = P[i * 4 + 3]!; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1)); (sets[h.wood ? 'stock' : h.group] ??= []).push(g);
  }
  return Object.fromEntries(Object.entries(sets).map(([k, g]) => [k, g.length > 1 ? mergeGeometries(g) : g[0]!]));
}
