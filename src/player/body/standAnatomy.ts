/** Joints of the standing figure (right leg, mm, torso space). Shared by the bake and the runtime. */
export type P3 = [number, number, number];
export const HIP_S: P3 = [92, 692, 500], KNEE_S: P3 = [96, 268, 486], ANKLE_S: P3 = [100, -137, 508], SOLE_Y = -245, TOE_OUT_S = 0.14;
export const LEG_BONES = ['pelvis', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'] as const;
