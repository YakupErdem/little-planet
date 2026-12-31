import { chromium } from 'playwright'; import { execFileSync } from 'node:child_process';
setTimeout(() => { console.log('LIMIT'); process.exit(1); }, 110000);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'] }), page = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto('http://localhost:5188/?test&q=high'); await page.waitForFunction(() => window.__ready, null, { timeout: 100000 }); await page.addStyleTag({ content: '#ui{display:none!important}' });
await page.evaluate(() => { const a = window.__app; a.dynamicResolution = false; a.debug.freeze(true); a.attract = false; });
const F = [];
for (const [v, cam, clip] of [['w', '26.5,-8.2,62,1.5,-2,42', { x: 900, y: 420, width: 420, height: 300 }], ['s', '38.5,8,38,1.35,-20,48', { x: 1400, y: 780, width: 420, height: 300 }]]) {
  await page.evaluate(async (c) => { const a = window.__app; a.debug.freeCam(...c.split(',').map(Number)); await a.debug.step(40); }, cam);
  for (const [n, js] of [['base', ''], ['noAO', 'P.aoPass.scale.value=0'], ['noSSS', 'P.aoPass.scale.value=1.15; P.sssPass.maxDistance.value=0'], ['neither', 'P.aoPass.scale.value=0']]) {
    await page.evaluate(async (js) => { const a = window.__app, P = a.pipe; new Function('P', js)(P); await a.debug.step(40); }, js); const f = `shots/refine/_${v}_${n}.png`; await page.screenshot({ path: f, clip }); F.push(f);
  }
  await page.evaluate(() => { const P = window.__app.pipe; P.aoPass.scale.value = 1.15; P.sssPass.maxDistance.value = 0.11; });
}
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...F.flatMap((f) => ['-i', f]), '-filter_complex', 'xstack=inputs=8:layout=0_0|420_0|840_0|1260_0|0_300|420_300|840_300|1260_300,scale=2520:-1:flags=neighbor', '-frames:v', '1', 'shots/refine/_t.png']);
await b.close(); process.exit(0);
