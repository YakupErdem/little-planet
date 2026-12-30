/**
 * Single entry point for TSL. The published typings model every swizzle and overload and make
 * large procedural shaders unreadable (and slow to check), so shader graphs are deliberately untyped
 * at this boundary. Everything outside shader graphs stays strictly typed.
 *
 *   import { TSL, type N } from '../core/tsl.ts';
 *   const { vec3, float, Fn } = TSL;
 */
import * as raw from 'three/tsl';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type N = any;
export const TSL: N = raw;
