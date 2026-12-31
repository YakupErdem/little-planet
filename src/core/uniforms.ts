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
  /** Feet of the walker: xyz ground point, w pressure 0..1. Body: where the shins push through the grass. */
  footL: u(new THREE.Vector4(0, 0, 0, 0)), footR: u(new THREE.Vector4(0, 0, 0, 0)), walker: u(new THREE.Vector4(0, 0, 0, 0)),
  /** The last shot: where the pressure left the muzzle, and what is left of it 1..0. */
  blast: u(new THREE.Vector4(0, 0, 0, 0)),
};

/** Weather as the shaders see it. Written once per frame by src/weather/WeatherManager.ts, nowhere else. At rest every value is neutral: the clear day the planet was lit for. */
export const W = {
  /** 1: animals are out; 0: everything has taken cover from the rain. */ calm: u(1),
  /** Shift of the cloud map (0 = scattered fair-weather clouds), closing of the deck 0..1, and darkness of its water 0..1. */
  cover: u(0), overcast: u(0), storm: u(0), /** clock that carries the clouds, faster in wind */ cloudT: u(0),
  /** Share of direct sun left, and multiplier for the light of the sky. */
  sunAtt: u(1), ambient: u(1),
  /** Haze multiplier, ground mist 0..1, brightness of the light scattered in thick air. */
  haze: u(1), mist: u(0), airlight: u(1.4),
  rain: u(0),
  /** Water on surfaces 0..1, each with its own rate of drying. */
  wetGrass: u(0), wetLeaf: u(0), wetSoil: u(0), wetWood: u(0), wetMetal: u(0), wetCloth: u(0),
  /** Fill level of the hollows 0..1, and water dripping from crowns and eaves 0..1. */
  puddle: u(0), drip: u(0), /** fresh mud on the machine and on the boots */ tyreMud: u(0), bootMud: u(0),
  /** Direction toward the last lightning flash and its present brightness. */
  flashDir: u(new THREE.Vector3(0, 1, 0)), flash: u(0),
  rainbow: u(0), flare: u(0), /** richer dusk colours when the player has moved the sun, 0..1 */ afterglow: u(0), /** strength of the blue hour, 0..1 */ dusk: u(0),
  /** Rotation axis of the wind around the planet, and the integral of that axis over time, which carries the gusts. */
  windAxis: u(new THREE.Vector3(0.35, 0.2, 1).normalize()), windDrift: u(new THREE.Vector3()),
  /** Shelter: planet to house matrix. */
  house: u(new THREE.Matrix4()),
};
