/** Loads public/baked/body.bin (see bake.ts). */
import * as THREE from 'three/webgpu';
export type BodyParts = Record<'shirt' | 'denim' | 'leather' | 'head', THREE.BufferGeometry>;
let cache: Promise<BodyParts> | null = null; export let bodyParts: BodyParts | null = null; /** Legs and boots of the standing figure (bakeLegs.ts). */ export let legParts: Omit<BodyParts, 'head'> | null = null;
const bin = (f: string) => fetch(`${import.meta.env.BASE_URL}baked/${f}`).then((r) => { if (!r.ok) throw new Error(`baked/${f} missing: run the scripts in src/player/body`); return r.arrayBuffer(); }).then(parse);
/** Attribute names of the three weathering channels per part. */
const NAMES: Record<string, [string, string, string]> = { shirt: ['aCloth', 'aB', 'aC'], denim: ['aA', 'aB', 'aC'], leather: ['aA', 'aB', 'aC'], head: ['aCol', 'aInf', 'aNail'] };
export function preloadBody(): Promise<BodyParts> { return (cache ??= Promise.all([bin('body.bin'), bin('legs.bin')]).then(([b, l]) => { legParts = l; return (bodyParts = b); })); }
function parse(buf: ArrayBuffer): BodyParts {
  const hl = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))) as { name: string; verts: number; index: number }[], out = {} as BodyParts; let o = 4 + hl; const take = (n: number) => { const s = o; o += Math.ceil(n / 4) * 4; return s; };
  for (const h of head) {
    const n = h.verts, P = new Int16Array(buf, take(n * 8), n * 4), Nr = new Int16Array(buf, take(n * 8), n * 4), UV = new Float32Array(buf, take(n * 8), n * 2), ch = [0, 1, 2, 3].map(() => new Uint8Array(buf, take(n * 4), n * 4)), idx = new Uint16Array(buf, take(h.index * 2), h.index), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), sj = new Uint8Array(n * 4), g = new THREE.BufferGeometry();
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { pos[i * 3 + k] = P[i * 4 + k]! * 5e-5; nor[i * 3 + k] = Nr[i * 4 + k]! / 32767; } for (let i = 0; i < n * 4; i++) sj[i] = i & 3;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); if (h.name !== 'head') g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
    const nm = NAMES[h.name]!; ch.forEach((c, i) => { if (i === 3) g.setAttribute('skinWeight', new THREE.BufferAttribute(c, 4, true)); else if (i === 0 || h.name === 'head') g.setAttribute(nm[i]!, new THREE.BufferAttribute(c, 4, true)); });
    g.setAttribute('skinIndex', new THREE.BufferAttribute(sj, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1)); out[h.name as keyof BodyParts] = g;
  }
  return out;
}
