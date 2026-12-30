/** Mower dimensions shared by model, physics, camera and arms. Metres, mower-local: ground plane y=0, -Z forward. */
export const MOWER = {
  frontAxleZ: -0.65, rearAxleZ: 0.6,
  front: { radius: 0.19, width: 0.15, halfTrack: 0.36 },
  rear: { radius: 0.255, width: 0.21, halfTrack: 0.36 },
  /** Maximum steering-wheel rotation (rad) and the corresponding road-wheel angle. */
  maxWheelTurn: 1.9, maxSteer: 0.62,
  steering: { center: [0, 0.9, -0.02] as const, radius: 0.185, rimRadius: 0.0135, /** rotation about +X: rim normal = (0, cos, sin) */ tilt: 0.61 },
  eye: [0, 1.33, 0.4] as const,
  shoulders: [[-0.19, 1.09, 0.45], [0.19, 1.09, 0.45]] as const,
  seatTop: [0, 0.6, 0.46] as const,
  deck: { center: [0, 0.13, -0.02] as const, halfWidth: 0.53, halfLength: 0.33, bladeY: 0.075, /** discharge chute on the right side */ chute: [0.56, 0.11, 0.05] as const },
  hood: { topY: 0.82, frontZ: -0.98, rearZ: -0.24, halfWidth: 0.25 },
  exhaustTip: [0.27, 0.42, -0.86] as const,
} as const;

/** Written by physics every frame, consumed by model, arms, camera and audio. Nothing here allocates. */
export interface MowerState {
  /** steering-wheel angle (rad, + = clockwise seen by the driver = right turn), road-wheel angle */
  wheelTurn: number; steer: number;
  /** cumulative wheel spin (rad) and suspension compression (m, + = up into the body), order FL FR RL RR */
  spin: [number, number, number, number]; susp: [number, number, number, number]; contact: [number, number, number, number];
  speed: number; /** m/s, signed */
  rpm: number; throttle: number; brake: number; load: number; /** 0..1 grass load */
  bladesOn: boolean; bladeSpeed: number; /** 0..1 */ headlights: boolean;
  /** body roll/pitch (rad) and heave (m) relative to the wheel plane, plus engine shake offsets */
  roll: number; pitch: number; heave: number; shake: [number, number, number];
  /** longitudinal and lateral acceleration, m/s^2, mower frame */
  accel: [number, number]; onGravel: number;
}
export const createMowerState = (): MowerState => ({
  wheelTurn: 0, steer: 0, spin: [0, 0, 0, 0], susp: [0, 0, 0, 0], contact: [1, 1, 1, 1], speed: 0, rpm: 0, throttle: 0, brake: 0, load: 0,
  bladesOn: false, bladeSpeed: 0, headlights: false, roll: 0, pitch: 0, heave: 0, shake: [0, 0, 0], accel: [0, 0], onGravel: 0,
});
