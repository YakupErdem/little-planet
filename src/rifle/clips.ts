/** Hand-authored performances with the rifle. Frame of the eyes: +X right, +Y up, -Z ahead; metres and degrees. */
import { L_HAND, MIDDLE, R_HAND, type Clip } from './motion.ts';
const PLATE = [-15, 0, -72] as const, NUMBER = [-15, 0, 2] as const, SWALLOW = [-15, 1, -80] as const, WOOD = [-22, -18, -250] as const, BUTT = [-23, -40, 215] as const, EYEGLASS = [0, 47, 110] as const, FRONTGLASS = [0, 47, -207] as const, RIGHT = [16, 0, -60] as const;

/** 1. The usual look: up, along the engraving, a thumb over the walnut, round to the bolt side, the glass, and at arm's length. */
const standard: Clip = { name: 'standard', len: 9.4, blend: [0.55, 0.75], keys: [
  { t: 0, at: [0.125, -0.245, -0.262], rot: [3, 6, -2], piv: R_HAND, see: PLATE },
  { t: 0.75, at: [0.152, -0.216, -0.272], rot: [13, 35, -5], slide: 13, see: PLATE, dof: 0.35, head: [0.6, -0.6, 0] },
  { t: 1.75, at: [0.150, -0.176, -0.276], rot: [13, 58, -12], slide: -3, see: PLATE, dof: 0.7, glint: 0.3, head: [-0.8, 1, -0.8] },
  { t: 2.9, at: [0.105, -0.145, -0.266], rot: [12, 63, -18], slide: -43, see: SWALLOW, dof: 0.95, glint: 1, flow: 0.4, head: [-1.6, 1.4, -1.8] },
  { t: 3.9, at: [0.176, -0.140, -0.263], rot: [12, 79, -6], slide: 27, see: SWALLOW, dof: 1, glint: 1, flow: 0.5, head: [-1.4, 0.2, -1.2] },
  { t: 4.75, at: [-0.073, -0.134, -0.314], rot: [15, 74, -14], slide: 29, piv: L_HAND, see: WOOD, dof: 0.95, glint: 0.4, flow: 0.4, head: [-1.4, 3, -1.6] },
  { t: 5.45, at: [0.018, -0.108, -0.379], rot: [41, 40, 11], slide: -1, piv: L_HAND, see: MIDDLE, dof: 0.5, head: [0.4, 1, 0] },
  { t: 6.3, at: [0.024, -0.231, -0.262], rot: [57, -1, 39], slide: 61, piv: R_HAND, see: RIGHT, dof: 0.85, glint: 0.8, flow: 0.35, head: [-0.8, -1.6, 1.6] },
  { t: 7.0, at: [0.039, -0.234, -0.272], rot: [56, -2, 32], slide: 62, see: RIGHT, dof: 0.8, glint: 0.8, flow: 0.6, head: [-0.6, -1, 1.2] },
  { t: 7.75, at: [0.064, -0.169, -0.278], rot: [-1, 25, -9], slide: 42, see: EYEGLASS, dof: 0.75, flow: 0.4, head: [-0.8, -0.8, 0.4] },
  { t: 8.55, at: [0.205, -0.145, -0.335], rot: [13, 66, -8], slide: -9, see: MIDDLE, dof: 0.15, glint: 0.6, flow: 0.3, head: [0.6, 0, -0.6] },
  { t: 9.4, at: [0.13, -0.24, -0.265], rot: [4, 9, -2], see: MIDDLE }],
  hands: [{ t: 0.55, hand: 'L', to: 'fore', dur: 0.55 }, { t: 3.55, hand: 'L', to: 'foreA', dur: 0.4 }, { t: 4.05, hand: 'L', to: 'foreB', dur: 0.75 }, { t: 4.9, hand: 'L', to: 'fore', dur: 0.35 }, { t: 2.3, hand: 'R', to: 'holdA', dur: 0.4 }, { t: 3.1, hand: 'R', to: 'hold', dur: 0.4 }, { t: 6.45, hand: 'R', to: 'holdA', dur: 0.35 }, { t: 7.0, hand: 'R', to: 'hold', dur: 0.35 }, { t: 8.7, hand: 'L', to: 'fore', dur: 0.45 }],
  cues: [[0.05, 'cloth', 0.6], [0.6, 'slide', 0.5], [1.1, 'grip', 0.4], [1.6, 'cloth', 0.4], [3.6, 'thumb', 0.8], [4.15, 'thumb', 1], [5.1, 'cloth', 0.8], [5.9, 'grip', 0.6], [6.6, 'tap', 0.3], [7.3, 'cloth', 0.5], [8.8, 'slide', 0.4], [9.1, 'cloth', 0.6]] };

/** 2. Close to the eyes: the walnut, the number, the swallows, the cheekpiece. */
const material: Clip = { name: 'material', len: 9.8, blend: [0.6, 0.8], keys: [
  { t: 0, at: [0.125, -0.245, -0.262], rot: [3, 6, -2], piv: R_HAND, see: NUMBER },
  { t: 1.1, at: [0.116, -0.139, -0.257], rot: [13, 59, -12], slide: -12, see: NUMBER, dof: 0.7, head: [-1, 0.6, -1] },
  { t: 2.1, at: [0.047, -0.111, -0.254], rot: [14, 64, -21], slide: -58, see: NUMBER, dof: 1, glint: 0.8, flow: 0.25, head: [-2, 0, -1.6] },
  { t: 3.9, at: [0.158, -0.130, -0.268], rot: [14, 84, -6], slide: 45, see: [-15, 1, -110], dof: 1, glint: 1, flow: 0.6, head: [-1.8, 2, -1.4] },
  { t: 5.0, at: [-0.030, -0.106, -0.261], rot: [17, 80, -11], slide: 34, piv: L_HAND, see: WOOD, dof: 1, glint: 0.5, flow: 0.25, head: [-1.6, 1, -1.8] },
  { t: 6.4, at: [-0.002, -0.106, -0.241], rot: [17, 80, -6], slide: 17, piv: L_HAND, see: WOOD, dof: 1, glint: 0.5, flow: 0.4, head: [-1.4, 0, -1] },
  { t: 7.6, at: [-0.071, -0.139, -0.283], rot: [2, 58, -24], slide: -14, piv: R_HAND, see: BUTT, dof: 1, glint: 0.6, flow: 0.3, head: [-1.6, -1.8, 0.8] },
  { t: 8.5, at: [0.030, -0.167, -0.288], rot: [7, 40, -12], slide: -8, see: PLATE, dof: 0.6, head: [-0.5, -0.4, 0.2] },
  { t: 9.8, at: [0.13, -0.24, -0.265], rot: [4, 8, -2], see: MIDDLE }],
  hands: [{ t: 0.6, hand: 'L', to: 'fore', dur: 0.5 }, { t: 4.6, hand: 'L', to: 'foreA', dur: 0.4 }, { t: 5.1, hand: 'L', to: 'foreB', dur: 0.9 }, { t: 6.0, hand: 'L', to: 'foreA', dur: 0.7 }, { t: 6.8, hand: 'L', to: 'fore', dur: 0.4 }, { t: 7.5, hand: 'R', to: 'holdA', dur: 0.45 }, { t: 8.2, hand: 'R', to: 'hold', dur: 0.4 }, { t: 9.0, hand: 'L', to: 'fore', dur: 0.4 }],
  cues: [[0.05, 'cloth', 0.6], [0.65, 'slide', 0.5], [1.9, 'grip', 0.3], [4.65, 'thumb', 0.8], [5.2, 'thumb', 1], [6.1, 'thumb', 0.9], [6.9, 'cloth', 0.5], [7.6, 'thumb', 0.5], [8.4, 'cloth', 0.6], [9.1, 'slide', 0.4]] };

/** 3. Up into the light, turned slowly about its own length so that the glare runs from the muzzle to the bolt. */
const sun: Clip = { name: 'sun', len: 8.8, blend: [0.6, 0.8], keys: [
  { t: 0, at: [0.125, -0.245, -0.262], rot: [3, 6, -2], piv: R_HAND, see: MIDDLE },
  { t: 1.2, at: [0.170, -0.120, -0.299], rot: [16, 53, -12], slide: -8, see: PLATE, dof: 0.4, glint: 0.6, head: [1.4, 0, -0.6] },
  { t: 2.3, at: [0.145, -0.132, -0.326], rot: [27, 65, -28], slide: -18, see: [0, 12, -300], dof: 0.55, glint: 1, flow: 0.3, head: [2, 1.6, -1] },
  { t: 3.7, at: [0.168, -0.092, -0.288], rot: [26, 66, -1], slide: -5, see: [0, 14, -150], dof: 0.55, glint: 1, flow: 0.6, head: [2, 0.8, -0.4] },
  { t: 5.0, at: [0.177, -0.085, -0.277], rot: [20, 70, 24], slide: -4, see: [0, 52, -40], dof: 0.6, glint: 1, flow: 0.3, head: [1.6, 0, 0.6] },
  { t: 6.1, at: [0.164, -0.142, -0.306], rot: [20, 78, -11], slide: 31, see: SWALLOW, dof: 0.85, glint: 1, flow: 0.3, head: [0, 0.6, -1] },
  { t: 7.4, at: [0.191, -0.142, -0.318], rot: [23, 58, -11], slide: -6, see: MIDDLE, dof: 0.2, glint: 0.8, flow: 0.3, head: [1, 0, -0.4] },
  { t: 8.8, at: [0.13, -0.24, -0.265], rot: [4, 9, -2], see: MIDDLE }],
  hands: [{ t: 0.8, hand: 'L', to: 'fore', dur: 0.5 }, { t: 2.8, hand: 'R', to: 'holdA', dur: 0.5 }, { t: 4.6, hand: 'R', to: 'hold', dur: 0.5 }, { t: 5.6, hand: 'L', to: 'foreA', dur: 0.5 }, { t: 6.5, hand: 'L', to: 'fore', dur: 0.4 }, { t: 7.9, hand: 'L', to: 'fore', dur: 0.45 }],
  cues: [[0.05, 'cloth', 0.7], [0.85, 'slide', 0.5], [2.4, 'cloth', 0.35], [3.8, 'grip', 0.4], [5.0, 'cloth', 0.4], [5.7, 'thumb', 0.5], [7.0, 'cloth', 0.5], [8.0, 'slide', 0.4]] };

/** 4. In the rain: tipped so the water runs off, the front lens wiped with a thumb, a shake, and a look at the beads on the oil. */
const rain: Clip = { name: 'rain', len: 9.6, blend: [0.55, 0.8], keys: [
  { t: 0, at: [0.125, -0.245, -0.262], rot: [3, 6, -2], piv: R_HAND, see: MIDDLE },
  { t: 1.1, at: [0.137, -0.160, -0.262], rot: [14, 55, -20], slide: -12, see: PLATE, dof: 0.75, glint: 0.4, head: [-1, 0.8, -1] },
  { t: 2.4, at: [0.112, -0.160, -0.298], rot: [31, 66, -27], slide: -49, see: [-10, 6, -170], dof: 0.95, glint: 0.5, flow: 0.4, head: [-1, 1.8, -2] },
  { t: 3.6, at: [0.135, -0.165, -0.246], rot: [4, 71, -2], slide: 2, see: SWALLOW, dof: 0.95, glint: 0.5, flow: 0.4, head: [-1.2, 0, 0.4] },
  { t: 4.6, at: [0.185, -0.206, -0.215], rot: [14, 89, -16], slide: -28, see: FRONTGLASS, dof: 0.9, flow: 0.15, head: [-0.6, 2.6, -0.6] },
  { t: 6.1, at: [0.182, -0.192, -0.217], rot: [12, 87, -11], slide: -32, see: FRONTGLASS, dof: 0.95, flow: 0.15, head: [-0.8, 2.8, -0.8] },
  { t: 6.9, at: [0.130, -0.182, -0.300], rot: [-9, 48, -22], slide: -12, see: MIDDLE, dof: 0.4, flow: 0.2, head: [-1, 0, -0.6] }, { t: 7.08, at: [0.121, -0.209, -0.284], rot: [-9, 40, -12], slide: -16, see: MIDDLE, dof: 0.4, flow: 0, head: [-1.6, 0, 0.4] }, { t: 7.26, at: [0.117, -0.182, -0.300], rot: [-7, 44, -23], slide: -13, see: MIDDLE, dof: 0.4, flow: 0, head: [-0.6, 0, -0.8] },
  { t: 8.2, at: [0.153, -0.158, -0.275], rot: [13, 57, -16], slide: -8, see: PLATE, dof: 0.7, glint: 0.7, flow: 0.4, head: [-0.4, 0.4, -0.6] },
  { t: 9.6, at: [0.13, -0.24, -0.265], rot: [4, 9, -2], see: MIDDLE }],
  hands: [{ t: 0.6, hand: 'L', to: 'fore', dur: 0.5 }, { t: 4.05, hand: 'L', to: 'wipe', dur: 0.6 }, { t: 4.75, hand: 'L', to: 'wipeA', dur: 0.3 }, { t: 5.08, hand: 'L', to: 'wipeB', dur: 0.32 }, { t: 5.42, hand: 'L', to: 'wipeA', dur: 0.3 }, { t: 5.74, hand: 'L', to: 'wipe', dur: 0.25 }, { t: 6.05, hand: 'L', to: 'fore', dur: 0.6 }],
  cues: [[0.05, 'cloth', 0.8], [0.7, 'slide', 0.4], [4.1, 'cloth', 0.5], [4.8, 'wipe', 1], [5.1, 'wipe', 1], [5.45, 'wipe', 1], [6.4, 'grip', 0.6], [7.0, 'shake', 1], [8.6, 'cloth', 0.6]] };

/** 5. Seldom seen: the bolt drawn back and closed again, a finger along the engraving, both sides, and a long look at the whole. */
const long: Clip = { name: 'long', len: 15.4, blend: [0.6, 0.9], keys: [
  { t: 0, at: [0.125, -0.245, -0.262], rot: [3, 6, -2], piv: R_HAND, see: PLATE },
  { t: 1.2, at: [0.145, -0.168, -0.270], rot: [8, 34, 14], slide: 26, see: [10, 6, -40], dof: 0.6, head: [-0.8, -0.8, 0.6] },
  { t: 2.2, at: [-0.036, -0.115, -0.403], rot: [8, 38, 29], slide: -1, piv: L_HAND, see: [14, 4, -30], dof: 0.85, glint: 0.4, flow: 0.2, head: [-1, -1.2, 1.4] },
  { t: 4.2, at: [-0.032, -0.126, -0.394], rot: [5, 40, 27], slide: -6, piv: L_HAND, see: [14, 4, -60], dof: 0.9, glint: 0.6, flow: 0.2, head: [-1.2, -0.8, 1.2] },
  { t: 5.4, at: [0.150, -0.166, -0.262], rot: [13, 59, -13], slide: -7, piv: R_HAND, see: PLATE, dof: 0.8, glint: 0.8, head: [-0.8, 0.8, -0.8] },
  { t: 6.6, at: [0.114, -0.137, -0.224], rot: [11, 74, -25], slide: -2, see: PLATE, dof: 1, glint: 1, flow: 0.15, head: [-1.6, 1.4, -1.8] },
  { t: 8.6, at: [0.118, -0.136, -0.223], rot: [12, 74, -22], slide: -3, see: PLATE, dof: 1, glint: 1, flow: 0.2, head: [-1.5, 0.8, -1.5] },
  { t: 9.8, at: [0.025, -0.116, -0.384], rot: [41, 37, 13], slide: -1, piv: L_HAND, see: MIDDLE, dof: 0.5, head: [0.4, 0.6, 0] },
  { t: 10.9, at: [0.022, -0.229, -0.260], rot: [58, -1, 41], slide: 62, piv: R_HAND, see: RIGHT, dof: 0.85, glint: 0.9, flow: 0.2, head: [-0.8, -1.6, 1.6] },
  { t: 12.1, at: [0.045, -0.218, -0.279], rot: [54, 4, 28], slide: 61, see: [20, -30, 20], dof: 0.8, glint: 0.6, flow: 0.5, head: [-1, -0.6, 1] },
  { t: 13.3, at: [0.195, -0.144, -0.324], rot: [22, 63, -13], slide: -6, see: MIDDLE, dof: 0.1, glint: 1, flow: 0.15, head: [1, 0, -0.6] },
  { t: 14.4, at: [0.192, -0.150, -0.318], rot: [19, 59, -5], slide: -5, see: MIDDLE, dof: 0.1, glint: 1, flow: 0.4, head: [0.8, 0, -0.2] },
  { t: 15.4, at: [0.13, -0.24, -0.265], rot: [4, 9, -2], see: MIDDLE }],
  hands: [{ t: 1.5, hand: 'R', to: 'knob', dur: 0.5 }, { t: 4.3, hand: 'R', to: 'hold', dur: 0.5 }, { t: 6.0, hand: 'L', to: 'trace', dur: 0.75, slide: 52 }, { t: 6.8, hand: 'L', to: 'trace', dur: 1.5, slide: -40 }, { t: 8.45, hand: 'L', to: 'fore', dur: 0.65 }, { t: 11.2, hand: 'R', to: 'holdA', dur: 0.4 }, { t: 12, hand: 'R', to: 'hold', dur: 0.4 }, { t: 14.6, hand: 'L', to: 'fore', dur: 0.45 }],
  cues: [[0.05, 'cloth', 0.7], [1.6, 'grip', 0.4], [2.15, 'boltUp', 0.7], [2.5, 'boltBack', 0.7], [3.35, 'boltFwd', 0.7], [3.75, 'boltDown', 0.8], [4.5, 'cloth', 0.4], [6.7, 'trace', 1], [8.6, 'grip', 0.5], [9.2, 'cloth', 0.7], [11.3, 'thumb', 0.5], [12.6, 'cloth', 0.6], [14.7, 'slide', 0.4]] };

/** Over the shoulder and into both hands. */
export const draw: Clip = { name: 'draw', len: 1.35, blend: [0, 0.35], keys: [
  { t: 0, at: [0.27, 0.02, 0.2], rot: [-62, -14, -30], piv: R_HAND, see: MIDDLE }, { t: 0.42, at: [0.3, 0.06, 0.08], rot: [-34, 24, -18] }, { t: 0.78, at: [0.2, -0.17, -0.22], rot: [22, 34, -12], flow: 0.7 }, { t: 1.35, at: [0.125, -0.245, -0.262], rot: [3, 6, -2] }],
  hands: [], cues: [[0.02, 'cloth', 1], [0.3, 'draw', 1], [0.86, 'catch', 1], [1.15, 'grip', 0.4]] };
export const INSPECT = { standard, material, sun, rain, long } as const;
export type InspectName = keyof typeof INSPECT;

/** Working the bolt after a shot; the pose stays with whatever he is doing. */
export const cycle: Clip = { name: 'cycle', len: 1.12, keys: [], hands: [{ t: 0.2, hand: 'R', to: 'knob', dur: 0.2 }, { t: 0.88, hand: 'R', to: 'hold', dur: 0.22 }], cues: [[0.4, 'boltUp'], [0.5, 'boltBack'], [0.7, 'boltFwd'], [0.83, 'boltDown']] };
/** A fresh magazine from the pocket of the shirt. */
export const reload: Clip = { name: 'reload', len: 3.35, blend: [0.4, 0.5], keys: [
  { t: 0, at: [0.125, -0.245, -0.262], rot: [3, 6, -2], piv: R_HAND, see: [0, -40, -60] }, { t: 0.5, at: [0.122, -0.204, -0.278], rot: [21, 18, -22], slide: -7, dof: 0.25, head: [-1.4, 0.6, -0.8] }, { t: 1.1, at: [0.120, -0.204, -0.277], rot: [23, 14, -30], slide: -11, dof: 0.25, flow: 0.4, head: [-2.2, 1, -1] }, { t: 1.75, at: [0.118, -0.211, -0.283], rot: [26, 18, -26], slide: -8, dof: 0.25, flow: 0.4, head: [-1.6, 0.6, -0.8] }, { t: 2.15, at: [0.124, -0.218, -0.270], rot: [16, 13, -14], slide: -5, flow: 0.6 }, { t: 2.75, at: [0.123, -0.227, -0.268], rot: [8, 10, 3], slide: 2, flow: 0.5, head: [-0.6, -0.6, 0.4] }, { t: 3.35, at: [0.125, -0.245, -0.262], rot: [3, 6, -2] }],
  hands: [{ t: 0.18, hand: 'L', to: 'mag', dur: 0.34 }, { t: 2.0, hand: 'L', to: 'fore', dur: 0.42 }, { t: 2.12, hand: 'R', to: 'knob', dur: 0.24 }, { t: 2.9, hand: 'R', to: 'hold', dur: 0.26 }],
  cues: [[0.05, 'cloth', 0.6], [0.56, 'magClick', 1], [0.62, 'magOut'], [1.15, 'cloth', 0.9], [1.3, 'magIn'], [1.86, 'magSet', 1], [2.36, 'boltUp'], [2.46, 'boltBack'], [2.66, 'boltFwd'], [2.8, 'boltDown'], [3.0, 'grip', 0.5]] };
/** Held G: the mouse moves along this, from the engraved side over the top to the bolt side. t = 0..1. */
export const FREE: Clip = { name: 'free', len: 1, keys: [
  { t: 0, at: [0.128, -0.148, -0.277], rot: [11, 84, -6], slide: 40, piv: R_HAND, see: PLATE, dof: 0.95, glint: 0.5, head: [-1.4, 1, -1.4] }, { t: 0.3, at: [0.138, -0.147, -0.258], rot: [13, 58, -14], slide: -14, see: PLATE, dof: 0.9, glint: 0.5, head: [-1, 0.8, -1] }, { t: 0.52, at: [0.133, -0.167, -0.279], rot: [22, 38, -2], slide: 20, see: [0, 20, -60], dof: 0.7, glint: 0.4 }, { t: 0.75, at: [0.044, -0.230, -0.284], rot: [54, 3, 25], slide: 62, see: RIGHT, dof: 0.85, glint: 0.4, head: [-0.6, -1, 1] }, { t: 1, at: [0.018, -0.233, -0.250], rot: [57, -4, 40], slide: 62, see: RIGHT, dof: 0.9, glint: 0.4, head: [-0.8, -1.6, 1.6] }], hands: [] };
