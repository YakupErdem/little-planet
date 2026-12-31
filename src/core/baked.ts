/** Loads the offline-baked tables and exposes them as textures. `await loadBaked()` before building materials. */
import * as THREE from 'three/webgpu';
import { OCT_GUTTER, SURFACE_SIZE } from './constants.ts';
import { octEncode, sampleOct } from './sphere.ts';
import { IRR_DIM, SKY_DIM, TRANS_DIM } from '../sky/atmosphereModel.dims.ts';

export interface Baked {
  /** fine, for relief seen close */ noise3: THREE.Data3DTexture; /** the same field at half the resolution, for everything broad: wind, clouds, tints */ noise3c: THREE.Data3DTexture; skyRay: THREE.Data3DTexture; skyMie: THREE.Data3DTexture; irr: THREE.Data3DTexture;
  trans: THREE.DataTexture; surfA: THREE.DataTexture; surfB: THREE.DataTexture; /** x: fill level at which a point goes under water, y: depth of that hollow when full (m) */ pond: THREE.DataTexture; pondCpu: Uint16Array;
  /** CPU copies: height, grass length factor, grass density, moisture; soil/dry/path/bloom bytes; sun transmittance. */
  height: Float32Array; grass: Float32Array; density: Float32Array; moisture: Float32Array; eco: Uint8Array; transCpu: Float32Array;
}
export const baked = {} as Baked;

async function bin(name: string): Promise<ArrayBuffer> {
  const r = await fetch(`${import.meta.env.BASE_URL}baked/${name}.bin`);
  if (!r.ok) throw new Error(`baked/${name}.bin missing: run "npm run bake"`);
  return r.arrayBuffer();
}
function setup<T extends THREE.Texture>(t: T, wrap: THREE.Wrapping, mips = false): T {
  t.magFilter = THREE.LinearFilter;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.wrapS = t.wrapT = wrap;
  if (t instanceof THREE.Data3DTexture) t.wrapR = wrap;
  t.generateMipmaps = mips; t.unpackAlignment = 1; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}
const tex3 = (b: ArrayBuffer, w: number, h: number, d: number) => {
  const t = new THREE.Data3DTexture(new Uint16Array(b) , w, h, d);
  t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType;
  return setup(t, THREE.ClampToEdgeWrapping);
};

export async function loadBaked(): Promise<Baked> {
  if (baked.noise3) return baked;
  const [noise, coarse, ray, mie, trans, irr, a, b, pd] = await Promise.all(['noise3', 'noise3c', 'skyRay', 'skyMie', 'trans', 'irr', 'surfA', 'surfB', 'pond'].map(bin));
  const n = new THREE.Data3DTexture(new Uint16Array(noise!), 96, 96, 96); n.format = THREE.RGBAFormat; n.type = THREE.HalfFloatType;
  baked.noise3 = setup(n, THREE.RepeatWrapping);
  const nc = new THREE.Data3DTexture(new Uint16Array(coarse!), 64, 64, 64); nc.format = THREE.RGBAFormat; nc.type = THREE.HalfFloatType; baked.noise3c = setup(nc, THREE.RepeatWrapping);
  baked.skyRay = tex3(ray!, SKY_DIM.az, SKY_DIM.view, SKY_DIM.sun);
  baked.skyMie = tex3(mie!, SKY_DIM.az, SKY_DIM.view, SKY_DIM.sun);
  baked.irr = tex3(irr!, IRR_DIM.az, IRR_DIM.n, IRR_DIM.sun);
  baked.trans = setup(new THREE.DataTexture(new Uint16Array(trans!), TRANS_DIM, 1, THREE.RGBAFormat, THREE.HalfFloatType), THREE.ClampToEdgeWrapping);
  const N = SURFACE_SIZE, au = new Uint16Array(a!), bu = new Uint8Array(b!);
  baked.surfA = setup(new THREE.DataTexture(au, N, N, THREE.RGBAFormat, THREE.HalfFloatType), THREE.ClampToEdgeWrapping);
  baked.surfB = setup(new THREE.DataTexture(bu, N, N, THREE.RGBAFormat, THREE.UnsignedByteType), THREE.ClampToEdgeWrapping, true);
  const ch = [0, 1, 2, 3].map(() => new Float32Array(N * N));
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 4; c++) ch[c]![i] = THREE.DataUtils.fromHalfFloat(au[i * 4 + c]!);
  [baked.height, baked.grass, baked.density, baked.moisture] = ch as [Float32Array, Float32Array, Float32Array, Float32Array];
  baked.eco = bu; baked.pondCpu = new Uint16Array(pd!); baked.pond = setup(new THREE.DataTexture(baked.pondCpu, N, N, THREE.RGFormat, THREE.HalfFloatType), THREE.ClampToEdgeWrapping);
  const tu = new Uint16Array(trans!);
  baked.transCpu = Float32Array.from(tu, (v) => THREE.DataUtils.fromHalfFloat(v));
  return baked;
}

/** Terrain displacement (m) above PLANET_RADIUS for any non-zero position vector. */
export const terrainHeight = (x: number, y: number, z: number) => sampleOct(baked.height, SURFACE_SIZE, x, y, z);
/** Nearest lookup of an ecology channel in [0,1]: 0 soil, 1 dry, 2 path, 3 bloom. */
export function ecologyAt(x: number, y: number, z: number, channel: 0 | 1 | 2 | 3): number {
  const [u, v] = octEncode(x, y, z), inner = SURFACE_SIZE - 2 * OCT_GUTTER;
  return baked.eco[(((v * inner + OCT_GUTTER) | 0) * SURFACE_SIZE + ((u * inner + OCT_GUTTER) | 0)) * 4 + channel]! / 255;
}
/** Depth of standing water (m, <= 0 on land) at fill level `level`. Same tables as `pondDepth` in the shaders. */
export function pondDepthAt(x: number, y: number, z: number, level: number): number {
  const [u, v] = octEncode(x, y, z), inner = SURFACE_SIZE - 2 * OCT_GUTTER, o = (((v * inner + OCT_GUTTER) | 0) * SURFACE_SIZE + ((u * inner + OCT_GUTTER) | 0)) * 2;
  return (level - THREE.DataUtils.fromHalfFloat(baked.pondCpu[o]!)) * THREE.DataUtils.fromHalfFloat(baked.pondCpu[o + 1]!);
}
