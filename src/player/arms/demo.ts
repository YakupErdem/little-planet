/** Viewer entry: arms on a stand-in steering wheel. Freeze a pose with `#turn=0.6` in the URL or window.__armsTurn = 0.6. */
import * as THREE from 'three/webgpu';
import type { Asset } from '../../core/asset.ts';
import { TSL } from '../../core/tsl.ts';
import { noise3 } from '../../core/shaderLib.ts';
import { at, lathe, merge, spline, sweep, v3 } from '../../geo/builders.ts';
import { createMowerState, MOWER } from '../../vehicle/spec.ts';
import { createArms, preloadArms } from './index.ts';

export async function createArmsDemo(): Promise<Asset> {
  await preloadArms();
  const arms = createArms(), object = new THREE.Group(), S = MOWER.steering, wheel = new THREE.Group(), tilt = new THREE.Group();
  const rubber = new THREE.MeshStandardNodeMaterial({ roughness: 0.62 }), steel = new THREE.MeshStandardNodeMaterial({ metalness: 0.8, color: 0x8b8a86, roughness: 0.42 });
  rubber.colorNode = TSL.mix(TSL.vec3(0.018), TSL.vec3(0.04, 0.037, 0.032), noise3(TSL.positionGeometry.mul(9)).r);
  const ring: THREE.Vector3[] = []; for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; ring.push(v3(Math.sin(a) * S.radius, 0, -Math.cos(a) * S.radius)); }
  const rim = sweep(new THREE.CatmullRomCurve3(ring, true), S.rimRadius, 160, 20, false);
  const spokes = [0, 1, 2].map((i) => at(sweep(spline([[0, -0.045, 0.03], [0, -0.035, 0.07], [0, -0.01, 0.135], [0, 0, S.radius]]), (t) => 0.008 - t * 0.001, 24, 12), [0, 0, 0], [0, (i * Math.PI * 2) / 3, 0]));
  const hub = at(lathe([[0, -0.34], [0.014, -0.34], [0.016, -0.075], [0.03, -0.07], [0.038, -0.05], [0.036, -0.036], [0.03, -0.031], [0, -0.03]], 40), [0, 0, 0]);
  const rm = new THREE.Mesh(merge([rim]), rubber), sm = new THREE.Mesh(merge([...spokes, hub, at(lathe([[0, -0.03], [0.022, -0.03], [0.023, -0.027], [0.012, -0.024], [0, -0.0235]], 32))]), steel);
  for (const m of [rm, sm]) m.castShadow = m.receiveShadow = true;
  wheel.add(rm, sm); tilt.add(wheel); tilt.position.set(...S.center); tilt.rotation.x = S.tilt; object.add(tilt, arms.object);
  const state = createMowerState(), w = window as unknown as { __armsTurn?: number };
  const hash = () => { const m = /turn=(-?[\d.]+)/.exec(location.hash); return w.__armsTurn ?? (m ? Number(m[1]) : undefined); };
  let last = 0, shown = 0;
  return { object, update(f) {
    // software rendering is slow: step in small increments of real time so motion stays continuous
    const h = hash(), dt = Math.max(0.001, Math.min(0.05, f.time - last)); last = f.time;
    const target = h ?? Math.sin(f.time * 0.42) * 1.9; shown += Math.max(-dt * 3, Math.min(dt * 3, target - shown)); state.wheelTurn = shown;
    state.shake[0] = Math.sin(f.time * 71) * 0.0004; state.shake[1] = Math.sin(f.time * 93) * 0.0006;
    wheel.rotation.y = -state.wheelTurn; arms.pose(state, dt, f.time);
  } };
}
