/**
 * Geometry toolkit. Every builder returns indexed-or-not BufferGeometry with position/normal/uv in metres.
 * `merge` normalises attributes so parts with different sources can be batched into one draw call.
 *
 * Vertex attribute `aux` (vec4) is the weathering contract used by material shaders:
 *   x edge wear 0..1 (exposed convex edges), y cavity/dirt 0..1, z per-part random 0..1, w free (part id / tint).
 */
import * as THREE from 'three/webgpu';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type Geo = THREE.BufferGeometry;
export type P3 = readonly [number, number, number];

/** Set the weathering attribute, constant or per-vertex from position/normal. */
export function setAux(g: Geo, f: P4 | ((p: THREE.Vector3, n: THREE.Vector3, i: number) => P4)): Geo {
  const pos = g.attributes.position!, nor = g.attributes.normal, a = new Float32Array(pos.count * 4), p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    let v: P4;
    if (typeof f === 'function') { p.fromBufferAttribute(pos, i); if (nor) n.fromBufferAttribute(nor, i); v = f(p, n, i); } else v = f;
    a.set(v, i * 4);
  }
  g.setAttribute('aux', new THREE.BufferAttribute(a, 4));
  return g;
}
export type P4 = readonly [number, number, number, number];

/** Merge into one non-indexed-safe geometry; fills in missing uv/aux. Optionally keeps extra attributes present on all parts. */
export function merge(parts: Geo[]): Geo {
  const norm = parts.map((g) => {
    const o = g.index ? g : mergeVertices(g, 1e-5);
    if (!o.attributes.normal) o.computeVertexNormals();
    if (!o.attributes.uv) o.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(o.attributes.position!.count * 2), 2));
    if (!o.attributes.aux) setAux(o, [0, 0, 0, 0]);
    return o;
  });
  const keep = Object.keys(norm[0]!.attributes).filter((k) => norm.every((g) => g.attributes[k]));
  for (const g of norm) for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
  const m = mergeGeometries(norm, false);
  if (!m) throw new Error('merge failed: incompatible attributes');
  return m;
}

/** Box with rounded edges. `r` is the bevel radius in metres; `aux.x` marks the bevels as wear zones. */
export function roundedBox(w: number, h: number, d: number, r = 0.006, seg = 2): Geo {
  const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
  return setAux(g, (_p, n) => [Math.min(1, (1 - Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z))) * 4), 0, 0, 0]);
}

/** Tube along a curve with variable radius and optional elliptical flattening. */
export function sweep(curve: THREE.Curve<THREE.Vector3>, radius: number | ((t: number, ang: number) => number), segs = 32, radial = 12, caps = true): Geo {
  const fr = curve.computeFrenetFrames(segs, false), rf = typeof radius === 'number' ? () => radius : radius;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], len = curve.getLength(), c = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs; curve.getPointAt(t, c); const N = fr.normals[i]!, B = fr.binormals[i]!;
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, r = rf(t, a), x = Math.cos(a) * r, y = Math.sin(a) * r;
      pos.push(c.x + N.x * x + B.x * y, c.y + N.y * x + B.y * y, c.z + N.z * x + B.z * y); uv.push(j / radial, t * len);
    }
  }
  const w = radial + 1;
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) { const a = i * w + j; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  if (caps) for (const e of [0, segs]) {
    curve.getPointAt(e / segs, c); const k = pos.length / 3; pos.push(c.x, c.y, c.z); uv.push(0.5, 0.5);
    for (let j = 0; j < radial; j++) { const a = e * w + j; if (e === 0) idx.push(k, a + 1, a); else idx.push(k, a, a + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // weld the radial seam normals
  const n = g.attributes.normal!;
  for (let i = 0; i <= segs; i++) { const a = i * w, b = a + radial, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); }
  return g;
}

/** Surface of revolution round Y from [radius, y] profile points; sharp corners get creased normals. */
export function lathe(profile: readonly (readonly [number, number])[], segs = 48, crease = 0.6): Geo {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-5), y)), segs);
  g.computeVertexNormals();
  return crease > 0 ? toCreasedNormals(g, crease) : g;
}

/** Extruded shape with a real bevel, centred on Z. */
export function extrude(shape: THREE.Shape, depth: number, bevel = 0.003, bevelSegs = 2, curveSegs = 16): Geo {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(depth - 2 * bevel, 1e-4), bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: bevelSegs, curveSegments: curveSegs });
  g.translate(0, 0, -depth / 2 + bevel);
  return toCreasedNormals(g, 0.7);
}

/** Place a geometry: translate, rotate (XYZ Euler, radians), scale. Mutates and returns it. */
export function at(g: Geo, t: P3 = [0, 0, 0], r: P3 = [0, 0, 0], s: number | P3 = 1): Geo {
  const sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
  return g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...t), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), sc));
}
export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const spline = (pts: readonly P3[], closed = false) => new THREE.CatmullRomCurve3(pts.map((p) => v3(...p)), closed, 'centripetal');
export { mergeVertices, toCreasedNormals };
