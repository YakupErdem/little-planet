/** The fixed views the picture is judged by, always the same place, light and moment.   node tools/review.mjs <dir under shots/refine> [--only 1,5,7] [--size 1920x1080] [--q high] [--webgl]
 * With --ab <dir> also writes <n>_ab.jpg: that older picture left, the new one right. */
import { chromium } from 'playwright'; import { execFileSync } from 'node:child_process'; import { mkdirSync, existsSync } from 'node:fs';
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv[i + 1]; }, out = `shots/refine/${argv[0]}`, only = opt('only', '').split(',').filter(Boolean).map(Number), [w, h] = opt('size', '1920x1080').split('x').map(Number), ab = opt('ab', ''); mkdirSync(out, { recursive: true });
/** cam: elev, az, heading, height, pitch, fov */
export const VIEWS = {
  1: ['mower, third person, morning', `D.teleport(17,-40,74); a.rig.set({mode:'third',yaw:28,pitch:-6}); await D.step(50)`],
  2: ['driver eye, lane', `D.teleport(24,-31,40); a.rig.set({mode:'first',yaw:0,pitch:-12}); await D.step(50)`],
  3: ['farmhouse from the gate', `cam(23,-17,78,1.6,4,50)`],
  4: ['porch close', `cam(26.5,-8.2,62,1.5,-2,42)`],
  5: ['oak against the low sun', `cam(6,22,75,1.5,6,52)`],
  6: ['meadow at knee height', `cam(14,-28,120,0.38,-6,40)`],
  7: ['vegetable garden', `cam(38.5,8,38,1.35,-20,48)`],
  8: ['bench at dusk', `cam(-23,18,140,1.3,-8,50)`],
  9: ['the planet from above', `cam(10,-55,80,9,-26,55)`],
  10: ['shooting range', `cam(18.5,76,84,1.6,-2,52)`],
  11: ['heavy rain by the mower', `D.teleport(17,-40,74); D.weather('heavyRain', 1); await D.step(30); cam(15.5,-43.5,60,1.0,-9,46); await D.step(120)`],
  12: ['birches, high sun', `cam(59,112,25,1.5,8,55)`],
  13: ['golden hour, washing line', `cam(9,2,30,1.5,-3,50); await D.step(2); D.sun('golden'); await D.step(40)`],
  15: ['the driver from behind', `D.teleport(17,-40,74); await D.step(20); cam(15.9,-43,60,1.2,0,32); await D.step(20)`],
  14: ['moonlight, house', `cam(22,-14,75,1.6,3,52); await D.step(2); D.sun('night'); await D.step(40)`],
};
const ids = only.length ? only : Object.keys(VIEWS).map(Number), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] }), page = await b.newPage({ viewport: { width: w, height: h } }), errs = new Map(); setTimeout(() => { console.log('LIMIT'); process.exit(1); }, 170000);
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { const s = m.text().slice(0, 400); if (!s.includes('404')) errs.set(s, (errs.get(s) ?? 0) + 1); } }); page.on('pageerror', (e) => errs.set('PAGEERROR ' + String(e.stack ?? e).slice(0, 700), 1));
await page.goto(`http://localhost:5188/?test&q=${opt('q', 'high')}${argv.includes('--webgl') ? '&webgl' : ''}`); await page.waitForFunction(() => window.__ready || document.querySelector('.fatal'), null, { timeout: 100000 }); await page.addStyleTag({ content: '#ui{display:none!important}' });
await page.evaluate(() => { const a = window.__app; a.dynamicResolution = false; a.debug.freeze(true); a.attract = false; });
for (const i of ids) {
  await page.evaluate(async (js) => { const a = window.__app, D = a.debug; a.rig.photo = false; D.weather('partly', 0); D.sun('home'); await new (Object.getPrototypeOf(async () => {}).constructor)('a', 'D', 'cam', js)(a, D, (...n) => D.freeCam(...n)); await D.step(32); }, VIEWS[i][1]);
  const f = `${out}/${String(i).padStart(2, '0')}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 93 }); const o = `shots/refine/${ab}/${String(i).padStart(2, '0')}.jpg`;
  if (ab && existsSync(o)) execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', o, '-i', f, '-filter_complex', 'vstack', '-q:v', '3', f.replace('.jpg', '_ab.jpg')]);
}
for (const [e, n] of errs) console.log(`CONSOLE x${n}`, e); console.log(out, ids.length, 'views'); await b.close(); process.exit(0);
