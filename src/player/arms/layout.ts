/** Binary layout of public/baked/arms.bin, shared by the baker and the loader. */
export const MAGIC = 0x41524d31;
/** Forearm radius profile: rows of NA angles from T0 in steps of DT (mm from the wrist). */
export const PROF = { t0: 5, dt: 5, nt: 47, na: 64 } as const;
/** Distance from the wrist joint (mm along the forearm) of the watch centre and of the distal edge of the rolled cuff. */
export const WATCH_T = 31, CUFF_T = 178;
export interface ArmHeader { verts: number; index: number; profile: number[] }
export const ALBEDO_CHANNELS = 'aCol = ao, redness, tan, dirt; aInf = crease coordinate, crease weight, palmar, vein';
