/**
 * Everything that lives between the grass blades, over the whole planet, in world space (object at identity).
 * One mesh per species variant and level of detail; each frame the visible instance ids are compacted from ~2 m cells.
 */
import * as THREE from 'three/webgpu';
import type { Asset, FrameInfo, WorldCollider } from '../../core/asset.ts';
import type { N } from '../../core/tsl.ts';
import { PLANET_RADIUS } from '../../core/constants.ts';
import { octEncode } from '../../core/sphere.ts';
import { sun } from '../../sky/sun.ts';
import { SPECIES, type Species } from './catalog.ts';
import { coverPlacement, DATA_WIDTH, pixelScale, plantMaterial } from './plantMaterial.ts';
import { rockMaterial } from './rocks.ts';
import { scatter, type Instance } from './scatter.ts';

export interface GroundCoverOptions { density: number; cutNode?: (dirNode: N) => N }
export type GroundCover = Asset & { update(f: FrameInfo): void; colliders: WorldCollider[]; stats: { instances: number; visible: number; triangles: number; draws: number; cpuMs: number }; breakdown(): string[] };

const GRID = 46; // octahedral cells per side, about 2.9 m^2 each
interface Slot { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; ids: Float32Array; attr: THREE.InstancedBufferAttribute; n: number; tris: number }

/** Builds meshes and the GPU instance table. `lodFixed` pins a level and disables culling (kit viewer). */
export function buildCover(instances: Instance[], species: Species[], opts: { cutNode?: (d: N) => N; lodFixed?: number } = {}) {
  const count = instances.length, rows = Math.max(1, Math.ceil((count * 3) / DATA_WIDTH)), data = new Float32Array(DATA_WIDTH * rows * 4);
  const cellOf = (p: readonly number[]) => { const [u, v] = octEncode(p[0]!, p[1]!, p[2]!); return Math.min(GRID - 1, (v * GRID) | 0) * GRID + Math.min(GRID - 1, (u * GRID) | 0); };
  // sort by cell so a cell is one contiguous id range
  const order = opts.lodFixed === undefined ? instances.map((ins, i) => [cellOf(ins.pos), i] as const).sort((a, b) => a[0] - b[0]).map((x) => instances[x[1]]!) : instances;
  const slotBase: number[] = []; let ns = 0; for (const s of species) { slotBase.push(ns); ns += s.variants; }
  const slotOf = new Uint16Array(count), farOf = new Uint16Array(count), midOf = new Uint16Array(count), mid2 = new Float32Array(count), near2 = new Float32Array(count), far2 = new Float32Array(count), xyz = new Float32Array(count * 3), perSlot = new Uint32Array(ns), perFar = new Uint32Array(ns), perMid = new Uint32Array(ns);
  order.forEach((ins, i) => {
    data.set([...ins.pos, ins.scale, ...ins.quat, ins.r1, ins.r2, ins.r3, ins.far], i * 12);
    const sp = species[ins.species]!, s = slotBase[ins.species]! + ins.variant; slotOf[i] = s; perSlot[s]!++; const f = slotBase[ins.species]! + (sp.light?.[ins.variant] ?? ins.variant); farOf[i] = ns + f; perFar[f]!++;
    const g = slotBase[ins.species]! + (sp.sparse?.[ins.variant] ?? 0); midOf[i] = sp.mid ? ns * 2 + g : farOf[i]!; mid2[i] = sp.mid ? sp.mid * sp.mid : 1e9; if (sp.mid) perMid[g]!++;
    const nr = sp.near * (sp.id === 'rock' ? Math.min(1.6, 0.4 + ins.scale * 9) : 1); near2[i] = nr * nr; far2[i] = ins.far * ins.far; xyz.set(ins.pos, i * 3);
  });
  const tex = new THREE.DataTexture(data, DATA_WIDTH, rows, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true; tex.generateMipmaps = false; tex.minFilter = tex.magFilter = THREE.NearestFilter;
  const plant = plantMaterial(coverPlacement(tex, true, opts.cutNode)), stone = rockMaterial(coverPlacement(tex, false));
  const object = new THREE.Group(); object.name = 'groundCover';
  const slots: Slot[] = [];
  for (const lod of [0, 1, 2]) species.forEach((sp, si) => {
    for (let v = 0; v < sp.variants; v++) {
      const used = [perSlot, perFar, perMid][lod]![slotBase[si]! + v]!, cap = Math.max(1, used), geo = used ? sp.make(v, lod) : new THREE.InstancedBufferGeometry(), ids = new Float32Array(cap), attr = new THREE.InstancedBufferAttribute(ids, 1);
      attr.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iid', attr); geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, sp.stone ? stone : plant); mesh.frustumCulled = false; mesh.visible = false; mesh.receiveShadow = true; mesh.castShadow = lod < 2 && sp.cast[lod]!; mesh.name = `${sp.id}${v}.${lod}`; mesh.matrixAutoUpdate = false;
      // small plants never matter in the planet-wide shadow cascade
      if (sp.id !== 'boulder') {
        mesh.onBeforeShadow = (_r, _o, _c, sc) => { const o = sc as THREE.OrthographicCamera; if (o.right - o.left > 40) geo.instanceCount = 0; };
        mesh.onAfterShadow = () => { geo.instanceCount = slots[idx]!.n; };
      }
      const idx = slots.length; slots.push({ mesh, geo, ids, attr, n: 0, tris: (geo.index?.count ?? 0) / 3 }); object.add(mesh);
    }
  });
  const commit = () => { for (const s of slots) { s.geo.instanceCount = s.n; s.mesh.visible = s.n > 0; if (s.n) { s.attr.clearUpdateRanges(); s.attr.addUpdateRange(0, s.n); s.attr.needsUpdate = true; } } };
  if (opts.lodFixed !== undefined) { for (let i = 0; i < count; i++) { const s = slots[[slotOf, farOf, midOf][opts.lodFixed]![i]!]!; s.ids[s.n++] = i; } commit(); }

  // tight bounding sphere per cell
  const start = new Uint32Array(GRID * GRID + 1), bounds = new Float32Array(GRID * GRID * 4);
  if (opts.lodFixed === undefined) {
    let i = 0;
    for (let c = 0; c < GRID * GRID; c++) {
      start[c] = i; let mx = 0, my = 0, mz = 0; const i0 = i;
      while (i < count && cellOf(order[i]!.pos) === c) { mx += xyz[i * 3]!; my += xyz[i * 3 + 1]!; mz += xyz[i * 3 + 2]!; i++; }
      const k = Math.max(1, i - i0); mx /= k; my /= k; mz /= k; let rr = 0;
      for (let j = i0; j < i; j++) { const o = order[j]!, sp = species[o.species]!; rr = Math.max(rr, Math.hypot(xyz[j * 3]! - mx, xyz[j * 3 + 1]! - my, xyz[j * 3 + 2]! - mz) + sp.height * o.scale); }
      bounds.set([mx, my, mz, rr], c * 4);
    }
    start[GRID * GRID] = count;
  }
  return { object, slots, farOf, midOf, mid2, slotOf, near2, far2, xyz, start, bounds, commit, tex };
}

export function createGroundCover(q: GroundCoverOptions): GroundCover {
  const { instances, colliders } = scatter(SPECIES, q.density), c = buildCover(instances, SPECIES, { cutNode: q.cutNode });
  const stats = { instances: instances.length, visible: 0, triangles: 0, draws: 0, cpuMs: 0 };
  const fr = new THREE.Frustum(), pv = new THREE.Matrix4(), sph = new THREE.Sphere(), lastP = new THREE.Vector3(1e9, 0, 0), lastQ = new THREE.Quaternion(), camQ = new THREE.Quaternion(), camP = new THREE.Vector3(); let lastFov = 0;
  const { slots, farOf, midOf, mid2, slotOf, near2, far2, xyz, start, bounds } = c;
  const update = (f: FrameInfo) => {
    const cam = f.camera; camP.setFromMatrixPosition(cam.matrixWorld); camQ.setFromRotationMatrix(cam.matrixWorld);
    if (camP.distanceToSquared(lastP) < 0.0016 && Math.abs(camQ.dot(lastQ)) > 0.99999 && cam.fov === lastFov) return;
    const t0 = performance.now(); lastP.copy(camP); lastQ.copy(camQ); lastFov = cam.fov;
    pixelScale.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, typeof innerHeight === 'number' ? innerHeight : 1080);
    fr.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const s of slots) s.n = 0;
    // horizon: the solid planet hides anything below the tangent cone, plants add up to ~0.8 m above it
    const camR = camP.length(), rh = PLANET_RADIUS - 0.45, reach = Math.acos(Math.min(1, rh / camR)) + Math.acos(rh / (PLANET_RADIUS + 1.35)), cx = camP.x, cy = camP.y, cz = camP.z;
    // long evening shadows reach into view from cells behind the frame edge
    const zoom = THREE.MathUtils.clamp(0.577 / Math.tan((cam.fov * Math.PI) / 360), 0.75, 2.2), nk = 1 / (zoom * zoom);
    // view cone around the frustum corners, for single plants of cells that straddle the frame edge
    const me = cam.matrixWorld.elements, fx = -me[8]!, fy = -me[9]!, fz = -me[10]!, th = Math.tan((cam.fov * Math.PI) / 360), cone = Math.cos(Math.atan(th * Math.hypot(1, cam.aspect)) + 0.03);
    const e = Math.max(0.12, f.sunElevation * 0.01745), sh = f.sunElevation > -15 ? Math.min(2.6, 0.5 / Math.tan(e)) : 0; let vis = 0;
    for (let k = 0; k < GRID * GRID; k++) {
      const a = start[k]!, b = start[k + 1]!; if (a === b) continue;
      const x = bounds[k * 4]!, y = bounds[k * 4 + 1]!, z = bounds[k * 4 + 2]!, r = bounds[k * 4 + 3]!, l = Math.sqrt(x * x + y * y + z * z);
      if ((x * cx + y * cy + z * cz) / (l * camR) < Math.cos(Math.min(3.1, reach + r / l))) continue;
      sph.center.set(x, y, z); sph.radius = r + 0.12; let shadowOnly = false;
      if (!fr.intersectsSphere(sph)) {
        const dx = x - cx, dy = y - cy, dz = z - cz; if (sh === 0 || dx * dx + dy * dy + dz * dz > 42) continue;
        sph.center.set(x - sun.dir[0] * sh, y - sun.dir[1] * sh, z - sun.dir[2] * sh); if (!fr.intersectsSphere(sph)) continue; shadowOnly = true;
      }
      for (let i = a; i < b; i++) {
        const dx = xyz[i * 3]! - cx, dy = xyz[i * 3 + 1]! - cy, dz = xyz[i * 3 + 2]! - cz, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > far2[i]!) continue;
        // a plant outside the view cone only matters for the shadow it throws, and only when it is close
        let off = shadowOnly;
        if (!off && d2 > 0.3) { const l = Math.sqrt(d2); off = dx * fx + dy * fy + dz * fz < cone * l - (d2 > 3 ? 0.8 : 0.55); if (off && d2 > 12) continue; }
        const k2 = d2 * nk, s = slots[(off || k2 > mid2[i]! ? midOf : k2 > near2[i]! ? farOf : slotOf)[i]!]!;
        if (off && !s.mesh.castShadow) continue;
        s.ids[s.n++] = i; vis++;
      }
    }
    c.commit();
    let tri = 0, dr = 0; for (const s of slots) if (s.n) { tri += s.n * s.tris; dr++; }
    stats.visible = vis; stats.triangles = tri; stats.draws = dr; stats.cpuMs = stats.cpuMs * 0.9 + (performance.now() - t0) * 0.1;
  };
  return { object: c.object, colliders: colliders as never, update, stats, breakdown: () => slots.filter((s) => s.n).map((s) => `${s.mesh.name} n=${s.n} tri=${s.tris} total=${s.n * s.tris}`) };
}
