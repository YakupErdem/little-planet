/**
 * Aged metal. One shader, three histories: painted steel that rusts from chips and seams outward, bare or once-chromed
 * steel, and hot-dip galvanised sheet with spangle and white zinc bloom.
 *
 * Reads `aux` (x edge wear, y cavity/damp, z part random, w paint coverage 0..1) and `tint` (linear rgb) when the
 * geometry has them: paint colour with `paint: 'vertex'`, otherwise a multiplier for the bare metal.
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../core/tsl.ts';
import { bumpNormal, noise3 } from '../core/shaderLib.ts';
const { attribute, positionGeometry, vec3, mix, smoothstep, clamp, float, normalWorld, positionWorld, normalize, dot, max } = TSL;

export interface AgedMetalOptions {
  /** Bare metal reflectance (linear). */ base?: readonly [number, number, number];
  /** 0..1 how far rust has got on bare metal and through the paint. */ rust?: number;
  /** Paint colour (linear), or 'vertex' to take it from the `tint` attribute. Omit for unpainted. */ paint?: readonly [number, number, number] | 'vertex';
  /** 0..1 zinc bloom / spangle: galvanised look. */ zinc?: number;
  /** Bare-metal and paint roughness. */ roughness?: number; paintRoughness?: number;
  /** Pattern size multiplier: 1 suits hand-size objects. */ scale?: number;
  seed?: number;
}
export function createAgedMetal(o: AgedMetalOptions = {}): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), k = o.scale ?? 1, rust = o.rust ?? 0.5, zinc = o.zinc ?? 0; m.name = 'metal';
  const aux = attribute('aux', 'vec4'), tint = attribute('tint', 'vec3'), p = positionGeometry.add(vec3(aux.z.mul(3.1), aux.z.mul(1.7), o.seed ?? 0));
  const a: N = noise3(p.mul(2.1 / k)).toVar(), b: N = noise3(p.mul(9.5 / k)).toVar(); // ~12 cm / 2.5 cm features
  const up = dot(normalWorld, normalize(positionWorld));
  const flow = a.r.mul(0.62).add(b.r.mul(0.38)); // 0..1 about .5
  // rust field: damp crevices, worn edges and noise
  const field = flow.sub(0.5).mul(1.7).add(aux.y.mul(0.5)).add(aux.x.mul(0.22)).add(rust - 0.5).toVar();
  const rusted = smoothstep(-0.05, 0.16, field).toVar(), deep = smoothstep(0.12, 0.5, field);
  const rustCol = mix(mix(vec3(0.2, 0.086, 0.024), vec3(0.092, 0.036, 0.016), smoothstep(0.3, 0.7, b.a.mul(0.6).add(a.r.mul(0.4)))), vec3(0.04, 0.021, 0.015), deep.mul(b.b.mul(0.7).add(0.3)));
  let col: N = vec3(...(o.base ?? [0.56, 0.55, 0.53])).mul(o.paint === 'vertex' ? vec3(1) : tint), rough: N = float(o.roughness ?? 0.42).add(b.r.sub(0.5).mul(0.3)), metal: N = float(1), h: N = float(0);
  if (zinc > 0) {
    // spangle: centimetre crystals, each with its own sheen, dulled by years of carbonate
    const sp = noise3(p.mul(6.5 / k).add(0.31)), cell = smoothstep(0.1, 0.75, sp.g);
    const bloom = clamp(smoothstep(0.4, 0.74, flow.add(b.b.sub(0.5).mul(0.12)).add(aux.y.mul(0.2)).add(up.mul(0.06))).mul(0.62).add(0.3), 0, 1).mul(zinc).toVar();
    col = col.mul(cell.mul(0.2).add(0.74)).mul(vec3(0.985, 1, 1.02));
    col = mix(col, vec3(0.36, 0.37, 0.37).mul(b.r.mul(0.42).add(a.a.mul(0.3)).add(0.62)), bloom);
    rough = mix(rough.add(cell.mul(0.1)), float(0.8), bloom); metal = mix(float(0.95), float(0.05), bloom);
    h = h.add(bloom.mul(b.b).mul(0.00025));
  } else {
    // dull oxide haze on steel before it turns red
    const haze = smoothstep(0.3, 0.62, flow); col = col.mul(mix(float(1), float(0.5), haze)); rough = rough.add(haze.mul(0.2)); metal = metal.sub(haze.mul(0.25));
  }
  const rk = rusted.mul(zinc > 0 ? 0.9 : 1);
  col = mix(col, rustCol, rk); rough = mix(rough, float(0.86).add(b.b.sub(0.5).mul(0.16)), rk); metal = metal.mul(rk.oneMinus());
  h = h.add(rk.mul(b.b.mul(0.55).add(b.r.mul(0.45))).mul(0.0005 * k));
  if (o.paint) {
    const pc: N = o.paint === 'vertex' ? tint : vec3(...o.paint);
    // paint fails at edges and where water sits; chips have a crisp lip, rust bleeds a stain past it
    const chip = field.sub(0.045).add(b.b.sub(0.5).mul(0.28)).add(aux.x.mul(0.34)).toVar(), left = smoothstep(0.17, 0.12, chip).mul(aux.w).toVar();
    const stain = smoothstep(-0.32, 0.15, chip);
    const chalk = clamp(up.mul(0.5).add(0.25), 0, 1).mul(a.a.mul(0.6).add(0.4));
    let c2: N = mix(pc.mul(b.a.mul(0.3).add(0.85)), dot(pc, vec3(0.3, 0.55, 0.15)).mul(0.6).add(pc.mul(0.55)).add(0.035), chalk.mul(0.55));
    c2 = mix(c2, vec3(0.16, 0.062, 0.026), stain.mul(0.62));
    col = mix(col, c2, left); metal = metal.mul(left.oneMinus());
    rough = mix(rough, float(o.paintRoughness ?? 0.42).add(chalk.mul(0.28)).add(stain.mul(0.25)).add(b.r.sub(0.5).mul(0.15)), left);
    h = h.add(left.mul(0.00035));
  }
  // dust and splash settle in crevices and low down
  const dust = clamp(aux.y.mul(b.r.add(0.25)).mul(0.75), 0, 0.8);
  m.colorNode = mix(col, vec3(0.115, 0.088, 0.058), dust); m.roughnessNode = clamp(max(rough, dust.mul(0.95)), 0.27, 1); m.metalnessNode = metal.mul(dust.oneMinus());
  m.normalNode = bumpNormal(h);
  return m;
}
