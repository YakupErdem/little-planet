/** Graphics presets. Changing preset rebuilds the page-level systems; `scale` alone is also driven dynamically. */
export type PresetName = 'low' | 'medium' | 'high' | 'ultra' | 'cinematic';
export interface Quality {
  name: PresetName;
  /** Max internal pixels on the short edge x scale; TAAU reconstructs to output size. */
  scale: number; minScale: number; maxOutputHeight: number;
  /** Blades per square metre at the camera, and distance multiplier for thinning. */
  grassDensity: number; grassRange: number;
  shadowNear: number; shadowFar: number; shadowTaps: number; shadowFarEvery: number;
  cloudScale: number; cloudSteps: number; ao: boolean; contact: boolean; shafts: number; clippings: number; cover: number; motionBlur: boolean;
}
export const PRESETS: Record<PresetName, Quality> = {
  low: { name: 'low', scale: 0.5, minScale: 0.4, maxOutputHeight: 900, grassDensity: 2600, grassRange: 0.7, shadowNear: 1024, shadowFar: 2048, shadowTaps: 4, shadowFarEvery: 6, cloudScale: 0.2, cloudSteps: 18, ao: false, contact: false, shafts: 0, clippings: 3500, cover: 0.45, motionBlur: false },
  medium: { name: 'medium', scale: 0.58, minScale: 0.45, maxOutputHeight: 1080, grassDensity: 4200, grassRange: 0.85, shadowNear: 1536, shadowFar: 3072, shadowTaps: 5, shadowFarEvery: 4, cloudScale: 0.25, cloudSteps: 24, ao: true, contact: false, shafts: 8, clippings: 7000, cover: 0.7, motionBlur: false },
  high: { name: 'high', scale: 0.67, minScale: 0.5, maxOutputHeight: 1080, grassDensity: 6500, grassRange: 1, shadowNear: 2048, shadowFar: 4096, shadowTaps: 6, shadowFarEvery: 3, cloudScale: 0.25, cloudSteps: 32, ao: true, contact: true, shafts: 10, clippings: 12000, cover: 1, motionBlur: true },
  ultra: { name: 'ultra', scale: 0.8, minScale: 0.6, maxOutputHeight: 1440, grassDensity: 9000, grassRange: 1.2, shadowNear: 2048, shadowFar: 4096, shadowTaps: 8, shadowFarEvery: 2, cloudScale: 0.33, cloudSteps: 44, ao: true, contact: true, shafts: 14, clippings: 18000, cover: 1.25, motionBlur: true },
  cinematic: { name: 'cinematic', scale: 1, minScale: 1, maxOutputHeight: 2160, grassDensity: 13000, grassRange: 1.6, shadowNear: 4096, shadowFar: 4096, shadowTaps: 14, shadowFarEvery: 1, cloudScale: 0.5, cloudSteps: 72, ao: true, contact: true, shafts: 24, clippings: 24000, cover: 1.4, motionBlur: true },
};
