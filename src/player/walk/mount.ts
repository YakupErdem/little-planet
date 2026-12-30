/**
 * Getting off to the left, in chassis space (metres, seconds); the right side is its mirror image and climbing on
 * is the same path the other way round. "Outer" is the side he gets off on: that hand pushes on the fender and that foot
 * reaches the ground first, while the inner foot carries him on the plate and the inner hand keeps hold of the wheel.
 */
import { Track } from './track.ts';
export const LENGTH = 2.1;
/** Where the boots come to rest beside the deck (x outwards, z) and where the body then stands. */
export const OUTER = [-0.75, 0.06] as const, INNER = [-0.92, -0.2] as const, STAND = [-0.86, -0.09] as const, FACE = 1.13;
/** Both boots are down from here on. */
export const DOWN = 1.64;
export const hip = {
  x: new Track([0, 0], [0.22, 0], [0.6, -0.09], [0.85, -0.28], [1.0, -0.39], [1.35, -0.63], [1.7, -0.82], [LENGTH, STAND[0]]),
  y: new Track([0, 0.692], [0.14, 0.69], [0.6, 0.8], [0.84, 0.836], [1.02, 0.8], [1.12, 0.79], [1.42, 0.85], [LENGTH, 0.92]),
  z: new Track([0, 0.5], [0.2, 0.475], [0.6, 0.36], [0.85, 0.25], [1.0, 0.2], [1.35, 0.07], [1.7, -0.06], [LENGTH, STAND[1]]),
  yaw: new Track([0, 0], [0.18, 0.02], [0.6, 0.42], [1.0, 0.85], [1.5, 1.08], [LENGTH, FACE]), roll: new Track([0, 0], [0.4, 0.05], [0.8, 0.09], [1.1, 0.03], [1.45, -0.035], [LENGTH, 0]),
};
export const bend = new Track([0, 0], [0.3, -0.25], [0.75, -0.36], [1.12, -0.25], [1.6, -0.11], [LENGTH, -0.03]);
/** Eyes go to the plate, then to the ground, then up again (radians). */
export const glance = new Track([0, 0], [0.32, -0.3], [0.8, -0.62], [1.2, -0.5], [1.75, -0.12], [LENGTH, 0]);
export const outer = {
  x: new Track([0, -0.317], [0.42, -0.317], [0.64, -0.47], [0.84, -0.67], [1.0, OUTER[0]]), y: new Track([0, 0], [0.4, 0], [0.58, 0.085], [0.76, 0.02], [1.0, -1]),
  z: new Track([0, -0.062], [0.42, -0.062], [0.68, 0.03], [1.0, OUTER[1]]), yaw: new Track([0, 0], [0.42, 0], [0.84, 0.8], [1.0, 0.95]), pitch: new Track([0, 0.17], [0.4, 0.17], [0.56, -0.28], [0.86, -0.22], [1.0, -0.08], [1.1, 0]),
};
export const inner = {
  x: new Track([0, 0.317], [0.98, 0.317], [1.14, 0.2], [1.28, -0.03], [1.44, -0.45], [DOWN, INNER[0]]), y: new Track([0, 0], [0.96, 0], [1.12, 0.12], [1.28, 0.16], [1.43, 0.09], [DOWN, -1]),
  z: new Track([0, -0.062], [0.98, -0.062], [1.15, 0.1], [1.28, 0.16], [1.44, 0.04], [DOWN, INNER[1]]), yaw: new Track([0, 0], [0.98, 0], [1.28, 0.9], [DOWN, FACE]), pitch: new Track([0, 0.17], [0.86, 0.17], [1.0, -0.2], [1.12, -0.5], [1.42, -0.2], [DOWN, 0.1], [DOWN + 0.1, 0]),
};
/** 0 = still on the wheel. */
export const outerFree = new Track([0, 0], [0.06, 0], [0.38, 1]), innerFree = new Track([0, 0], [1.08, 0], [1.42, 1]);
/** Share of the fender in the outer hand's target; the rest is the arm hanging free. */
export const lean = new Track([0, 1], [0.84, 1], [1.18, 0]);
export const FENDER = [-0.37, 0.618, 0.4] as const;
