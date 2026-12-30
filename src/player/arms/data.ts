/** Loads the baked arm meshes (public/baked/arms.bin). */
import * as THREE from 'three/webgpu';
import { MAGIC, type ArmHeader } from './layout.ts';
export interface ArmData { header: ArmHeader; geometry: THREE.BufferGeometry; /** left hand space, millimetres */ profile: Float32Array }
let cache: Promise<ArmData[]> | null = null;
export let armData: ArmData[] | null = null;
export function preloadArms(): Promise<ArmData[]> {
  return (cache ??= fetch(`${import.meta.env.BASE_URL}baked/arms.bin`).then((r) => { if (!r.ok) throw new Error('baked/arms.bin missing: run "node src/player/arms/bake.ts"'); return r.arrayBuffer(); }).then((b) => (armData = parse(b))));
}
function parse(buf: ArrayBuffer): ArmData[] {
  const dv = new DataView(buf); if (dv.getUint32(0, true) !== MAGIC) throw new Error('arms.bin: bad header');
  const hl = dv.getUint32(4, true), headers = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))) as ArmHeader[]; let o = 8 + hl;
  const take = (bytes: number) => { const s = o; o += Math.ceil(bytes / 4) * 4; return s; };
  return headers.map((h, side) => {
    const n = h.verts, P = new Int16Array(buf, take(n * 8), n * 4), Nr = new Int16Array(buf, take(n * 8), n * 4), J = new Uint8Array(buf, take(n * 4), n * 4), W = new Uint8Array(buf, take(n * 4), n * 4), C = new Uint8Array(buf, take(n * 4), n * 4), I = new Uint8Array(buf, take(n * 4), n * 4), idx = new Uint16Array(buf, take(h.index * 2), h.index).slice();
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), m = side ? -1 : 1;
    for (let i = 0; i < n; i++) { const a = i * 4, b = i * 3; pos[b] = P[a]! * 1e-5; pos[b + 1] = P[a + 1]! * 1e-5; pos[b + 2] = P[a + 2]! * 1e-5 * m; nor[b] = Nr[a]! / 32767; nor[b + 1] = Nr[a + 1]! / 32767; nor[b + 2] = (Nr[a + 2]! / 32767) * m; }
    if (side) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4, true));
    g.setAttribute('aCol', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aInf', new THREE.BufferAttribute(I, 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    return { header: h, geometry: g, profile: Float32Array.from(h.profile) };
  });
}
