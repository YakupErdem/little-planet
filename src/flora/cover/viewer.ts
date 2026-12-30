/** Viewer entries. `cover-kit` (&sp=clover,daisy &lod=1 &gap=.3) and `cover` (&azs=<azimuth> &mow=1 &press=1). */
import * as THREE from 'three/webgpu';
import type { Asset, FrameInfo } from '../../core/asset.ts';
import { placeOnPlanet } from '../../core/asset.ts';
import { PLANET_RADIUS } from '../../core/constants.ts';
import { terrainHeight } from '../../core/baked.ts';
import { noise3, surfaceB } from '../../core/shaderLib.ts';
import { siteDir, siteFrame } from '../../core/sphere.ts';
import { TSL, type N } from '../../core/tsl.ts';
import { U } from '../../core/uniforms.ts';
import { SPECIES } from './catalog.ts';
import { buildCover, createGroundCover } from './GroundCover.ts';
import type { Instance } from './scatter.ts';
import { pixelScale } from './plantMaterial.ts';

const qs = () => new URLSearchParams(location.search);

export function createCoverKit(): Asset {
  const q = qs(), only = q.get('sp')?.split(','), lod = Number(q.get('lod') ?? 0), list: Instance[] = [], gap = Number(q.get('gap') ?? 0);
  let row = 0;
  SPECIES.forEach((sp, si) => {
    if (only ? !only.includes(sp.id) : sp.id === 'boulder') return;
    const g = gap || (sp.stone && sp.id === 'rock' ? 0.3 : sp.id === 'boulder' ? 1.1 : sp.height < 0.05 ? 0.16 : 0.32);
    for (let v = 0; v < sp.variants; v++) {
      const x = (v - (sp.variants - 1) / 2) * g, z = only ? row * 0.35 : (row - 8) * 0.34, y = Math.sqrt(PLANET_RADIUS ** 2 - x * x - z * z) - PLANET_RADIUS;
      list.push({ species: si, variant: v, pos: [x, y - (sp.height < 0.05 ? -0.001 : 0.004), z], quat: [0, 0, 0, 1], scale: sp.id === 'rock' ? 0.09 + v * 0.028 : sp.id === 'boulder' ? 0.8 : 1, r1: (v * 0.37 + si * 0.13) % 1, r2: (v * 0.53 + 0.4) % 1, r3: sp.stone ? 0.7 : 0.15 + ((v * 0.31) % 0.5), far: 60 });
    }
    row++;
  });
  const c = buildCover(list, SPECIES, { lodFixed: lod });
  return { object: c.object, update: (f: FrameInfo) => { pixelScale.value = (2 * Math.tan((f.camera.fov * Math.PI) / 360)) / innerHeight; } };
}

export function createCoverWorld(): Asset {
  const q = qs(), az = Number(q.get('azs') ?? 0), mow = q.has('mow'), press = q.has('press');
  const t0 = performance.now(), cover = createGroundCover({ density: Number(q.get('density') ?? 1), cutNode: mow ? (_d: N) => TSL.float(1) : undefined }), loadMs = performance.now() - t0;
  const outer = new THREE.Group(), world = new THREE.Group(); world.matrixAutoUpdate = false; world.matrixWorldAutoUpdate = false; world.add(cover.object);
  world.updateMatrixWorld = function (force) { this.matrixWorld.identity(); for (const c of this.children) c.updateMatrixWorld(force); };
  // stand-in terrain with the real displacement so roots meet the ground
  const g = new THREE.IcosahedronGeometry(1, 220), P = g.attributes.position!; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), l = Math.hypot(x, y, z), h = PLANET_RADIUS + terrainHeight(x, y, z); P.setXYZ(i, (x / l) * h, (y / l) * h, (z / l) * h); }
  const nrmA = g.attributes.normal!; for (let i = 0; i < P.count; i++) { const l = Math.hypot(P.getX(i), P.getY(i), P.getZ(i)); nrmA.setXYZ(i, P.getX(i) / l, P.getY(i) / l, P.getZ(i) / l); }
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1 }), n = noise3(TSL.positionWorld.mul(1.7)), eco = surfaceB(TSL.normalize(TSL.positionWorld));
  m.colorNode = TSL.mix(TSL.mix(TSL.vec3(0.05, 0.075, 0.02), TSL.vec3(0.12, 0.12, 0.045), n.r), TSL.vec3(0.1, 0.07, 0.045), eco.x).mul(noise3(TSL.positionWorld.mul(9)).r.add(0.5));
  const ground = new THREE.Mesh(g, m); ground.receiveShadow = true; world.add(ground); outer.add(world);
  let hidden = false;
  (window as unknown as { __cover: unknown }).__cover = { stats: cover.stats, loadMs, breakdown: cover.breakdown };
  return { object: outer, update(f) {
    if (!hidden) { hidden = true; outer.parent?.children.forEach((o) => { if (o instanceof THREE.Mesh && o.geometry.type === 'SphereGeometry') o.visible = false; }); }
    const d = siteDir(f.sunElevation, az); placeOnPlanet(outer, siteFrame(d, Number(q.get('h') ?? 0)), PLANET_RADIUS + terrainHeight(...d));
    if (press) U.mowerPos.value.copy(outer.position);
    cover.update(f);
  } };
}
