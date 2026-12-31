/** Bakes the hands that hold the rifle, each modelled closed round it: `node src/player/arms/bakeHands.ts --side 0 hand-fore` and `--side 1 hand-hold` (add --fast for a draft). */
import { GRIPS } from '../../rifle/gripData.ts';
import { touch } from '../../rifle/shape.ts';
const side = +process.argv[process.argv.indexOf('--side') + 1]!, g = side ? GRIPS.hold : GRIPS.fore, [x, y, z, w] = g.q as unknown as [number, number, number, number], p = g.p, sx = side ? -1 : 1;
const R = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)] as const;
(globalThis as { __bind?: unknown }).__bind = { q: [...g.f], solid: (h: readonly number[]) => touch(sx * (R[0] * h[0]! + R[1] * h[1]! + R[2] * h[2]! + p[0] * 1000), R[3] * h[0]! + R[4] * h[1]! + R[5] * h[2]! + p[1] * 1000, R[6] * h[0]! + R[7] * h[1]! + R[8] * h[2]! + p[2] * 1000) };
await import('./bake.ts');
