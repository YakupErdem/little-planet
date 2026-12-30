/** Uniforms shared by every shader. App updates `.value` once per frame; everyone else only reads. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from './tsl.ts';
import { MOON_DIR, SUN_DIR } from './sphere.ts';
const { uniform, renderGroup } = TSL;
const u = (v: unknown): N => uniform(v).setGroup(renderGroup);

export const U = {
  time: u(0),
  /** Seconds of world time since the last frame, for motion vectors of shader-driven movement. */
  dt: u(1 / 60),
  /** Increments every frame; offsets stochastic patterns so TAA resolves them. */
  frame: u(0),
  sunDir: u(new THREE.Vector3(...SUN_DIR)),
  moonDir: u(new THREE.Vector3(...MOON_DIR)),
  camPos: u(new THREE.Vector3(0, 23, 0)),
  camUp: u(new THREE.Vector3(0, 1, 0)),
  /** Geometric horizon dip at the camera, radians. */
  camDip: u(0.26),
  /** Illuminance scales. */
  sunE: u(11),
  moonE: u(0.16),
  /** Key light is the sun by day and the moon once the sun has left the visible world. */
  keyIsMoon: u(0),
  keyFade: u(1),
  wind: u(1),
  /** Mower world frame, for grass interaction. */
  mowerPos: u(new THREE.Vector3(0, 22, 0)),
  mowerFwd: u(new THREE.Vector3(0, 0, -1)),
  mowerRight: u(new THREE.Vector3(1, 0, 0)),
  mowerVel: u(new THREE.Vector3()),
  /** 0..1 blade spin, drives the downwash around the deck. */
  bladeSpin: u(0),
  /** Night factor 0..1 at the camera, for lamps, insects, stars. */
  night: u(0),
  /** Unjittered view-projection of this and the previous frame, for motion vectors of shader-placed geometry. */
  viewProj: u(new THREE.Matrix4()),
  prevViewProj: u(new THREE.Matrix4()),
  headlight: u(0),
};
