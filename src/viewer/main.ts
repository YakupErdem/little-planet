/** Asset viewer under true planet lighting. Driven by tools/shot.mjs through window.__view(). */
import * as THREE from 'three/webgpu';
import { TSL } from '../core/tsl.ts';
import { loadBaked } from '../core/baked.ts';
import { U } from '../core/uniforms.ts';
import { PLANET_RADIUS } from '../core/constants.ts';
import { siteDir, siteFrame } from '../core/sphere.ts';
import { placeOnPlanet, type FrameInfo } from '../core/asset.ts';
import { createSkyEnvironment } from '../materials/environment.ts';
import { noise3, skyRadiance } from '../core/shaderLib.ts';
import { KeyLight } from '../sky/KeyLight.ts';
import { exposureFor } from '../sky/exposure.ts';
import { registry } from './registry.ts';

const q = new URLSearchParams(location.search);
await loadBaked();
const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: q.has('webgl') });
await renderer.init();
renderer.setPixelRatio(devicePixelRatio); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
document.body.append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.02, 200);
(scene as THREE.Scene & { environmentNode: unknown }).environmentNode = createSkyEnvironment();
(scene as THREE.Scene & { backgroundNode: unknown }).backgroundNode = skyRadiance(TSL.positionWorldDirection, U.camUp, U.camDip);
const key = new KeyLight(scene, { near: 2048, far: 2048, taps: 10, farEvery: 1 });
const gm = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
gm.colorNode = TSL.mix(TSL.vec3(0.075, 0.1, 0.03), TSL.vec3(0.16, 0.15, 0.06), noise3(TSL.positionWorld.mul(0.6)).r);
const ground = new THREE.Mesh(new THREE.SphereGeometry(PLANET_RADIUS, 256, 128), gm); ground.receiveShadow = true; scene.add(ground);

const asset = await registry[q.get('asset') ?? 'test']!();
scene.add(asset.object);
let elev = 40, heading = 0, exposure = 1;
const target = new THREE.Vector3(), offs = new THREE.Vector3();
let view = { az: 35, el: 15, dist: 4, tx: 0, ty: 0.5, tz: 0, fov: 35 };
const t0 = performance.now();
let last = t0, frames = 0;
const place = () => { const d = siteDir(elev, 0); placeOnPlanet(asset.object, siteFrame(d, heading), PLANET_RADIUS); };
place();
function frame() {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  U.time.value = (now - t0) / 1000; U.frame.value++;
  const a = THREE.MathUtils.degToRad(view.az), e = THREE.MathUtils.degToRad(view.el);
  target.set(view.tx, view.ty, view.tz).applyMatrix4(asset.object.matrixWorld);
  offs.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).multiplyScalar(view.dist).applyQuaternion(asset.object.quaternion);
  camera.position.copy(target).add(offs); camera.up.copy(asset.object.position).normalize(); camera.lookAt(target); camera.fov = view.fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  U.camPos.value.copy(camera.position); U.camUp.value.copy(camera.position).normalize();
  U.camDip.value = Math.acos(Math.min(1, PLANET_RADIUS / camera.position.length()));
  U.night.value = THREE.MathUtils.smoothstep(-elev, 5, 25);
  key.update(asset.object.position);
  asset.update?.({ time: U.time.value, dt, camera, playerPos: new THREE.Vector3(...siteDir(elev + 12, 0)).multiplyScalar(PLANET_RADIUS), playerVel: new THREE.Vector3(), sunElevation: elev, night: U.night.value, gust: 0.4 } satisfies FrameInfo);
  renderer.toneMappingExposure = exposure * exposureFor(camera.position);
  renderer.render(scene, camera); frames++;
}
renderer.setAnimationLoop(frame);
Object.assign(window, {
  /** az 0 = looking at the front (-Z side), 90 = right side; el/az/fov degrees, dist/t* metres; elev sun elevation; heading deg. */
  __view: async (v: Partial<typeof view> & { elev?: number; heading?: number; exp?: number }, settle = 8) => {
    view = { ...view, ...v }; elev = v.elev ?? elev; heading = v.heading ?? heading; exposure = v.exp ?? exposure; place();
    const f0 = frames; while (frames < f0 + settle) await new Promise((r) => setTimeout(r, 16));
  },
  __info: () => ({ tris: renderer.info.render.triangles, draws: renderer.info.render.drawCalls, backend: (renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2' }),
  __ready: true,
});
