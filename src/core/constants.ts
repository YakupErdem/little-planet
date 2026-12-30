/** World-wide physical constants. Units are metres, seconds, radians. */
export const PLANET_RADIUS = 22; // exactly 44 m in diameter
export const GRAVITY = 9.81;
/** Horizon dip used to remap sun elevation. On a 22 m planet the horizon sits visibly below eye level. */
export const HORIZON_DIP = (15 * Math.PI) / 180;
/** Side of the octahedral surface maps and the gutter that makes them seamless. */
export const SURFACE_SIZE = 1024;
export const CUT_SIZE = 2048;
export const OCT_GUTTER = 8;
/** Range that terrain displacement is guaranteed to stay in. */
export const TERRAIN_MIN = -1.0;
export const TERRAIN_MAX = 1.4;
