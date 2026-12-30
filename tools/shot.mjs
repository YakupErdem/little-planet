/**
 * Asset screenshots:  node tools/shot.mjs <asset> <outPrefix> "<view>" "<view>" ...
 * view = key=val,key=val  with az el dist tx ty tz fov elev heading exp (see src/viewer/main.ts)
 * Options: --size 1280x800  --scale 1  --sheet (tile all views into <outPrefix>.png, 2 columns)  --settle 8  --webgl
 * Needs the dev server (npm run dev, port 5188).
 */
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf('--' + n); if (i < 0) return d; const v = argv.splice(i, 2)[1]; return v; };
const flag = (n) => { const i = argv.indexOf('--' + n); if (i < 0) return false; argv.splice(i, 1); return true; };
const sheet = flag('sheet'), webgl = flag('webgl'), [w, h] = opt('size', sheet ? '960x640' : '1280x800').split('x').map(Number), scale = Number(opt('scale', '1')), settle = Number(opt('settle', '8'));
const hash = opt('hash', ''), [asset, out, ...views] = argv;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
const errs = new Set();
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.add(m.text().slice(0, 600)); });
page.on('pageerror', (e) => errs.add('PAGEERROR ' + String(e.stack ?? e).slice(0, 900)));
let code = 0;
try {
  await page.goto(`http://localhost:5188/viewer.html?asset=${asset}${webgl ? '&webgl' : ''}${hash ? '#' + hash : ''}`);
  await page.waitForFunction(() => window.__ready, null, { timeout: 25000 });
  const files = [];
  for (let i = 0; i < Math.max(1, views.length); i++) {
    const v = Object.fromEntries((views[i] ?? '').split(',').filter(Boolean).map((s) => { const [k, x] = s.split('='); return [k, Number(x)]; }));
    await page.evaluate(([v, s]) => window.__view(v, s), [v, i === 0 ? settle + 12 : settle]);
    const f = `${out}_${i}.png`; await page.screenshot({ path: f }); files.push(f);
  }
  console.log(JSON.stringify(await page.evaluate(() => window.__info())), files.join(' '));
  if (sheet && files.length > 1) {
    const n = files.length, lay = files.map((_, i) => `${(i % 2) * w}_${Math.floor(i / 2) * h}`).join('|');
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', `xstack=inputs=${n}:layout=${lay}:fill=black`, '-frames:v', '1', `${out}.png`]);
    console.log('sheet', `${out}.png`);
  }
} catch (e) { console.log('FAIL', String(e).slice(0, 400)); code = 1; }
for (const e of errs) console.log('CONSOLE', e);
await browser.close(); process.exit(code);
