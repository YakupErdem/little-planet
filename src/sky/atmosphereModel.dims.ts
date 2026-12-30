/** Table dimensions and parameterisation shared by the offline model and the shaders. */
export const SKY_DIM = { az: 24, view: 64, sun: 48 } as const;
export const IRR_DIM = { az: 12, n: 16, sun: 48 } as const;
export const TRANS_DIM = 256;
export const SUN_MIN = (-20 * Math.PI) / 180;
export const MIE_G = 0.78;
export const SUN_U0 = Math.sqrt(-SUN_MIN / (Math.PI / 2));
export const sunToU = (e: number) => (Math.sign(e) * Math.sqrt(Math.abs(e) / (Math.PI / 2)) + SUN_U0) / (1 + SUN_U0);
export const uToSun = (u: number) => { const s = u * (1 + SUN_U0) - SUN_U0; return Math.sign(s) * s * s * (Math.PI / 2); };
