/** Puts pictures of one pass on one sheet:   node tools/sheet.mjs p3 1,4,5   (writes shots/refine/p3/sheet.jpg) */
import { execFileSync } from 'node:child_process';
const [d, l] = process.argv.slice(2), n = (l ?? '1,2,3,4,5,6,7,8,9,10,11,12,13,14').split(','), c = n.length < 5 ? 2 : 3, f = n.map((i) => `shots/refine/${d}/${i.padStart(2, '0')}.jpg`), w = 960, h = 540;
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...f.flatMap((x) => ['-i', x]), '-filter_complex', f.map((_, i) => `[${i}]scale=${w}:${h}[v${i}];`).join('') + f.map((_, i) => `[v${i}]`).join('') + `xstack=inputs=${f.length}:fill=black:layout=` + f.map((_, i) => `${w * (i % c)}_${h * Math.floor(i / c)}`).join('|'), '-frames:v', '1', '-q:v', '3', `shots/refine/${d}/sheet.jpg`]);
