// quick sky sheet: node tools/_sky.mjs out.jpg
import { chromium } from 'playwright'; import { execFileSync } from 'node:child_process';
setTimeout(() => { console.log('LIMIT'); process.exit(1); }, 100000);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'] }), page = await b.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 300)));
await page.goto('http://localhost:5188/?test&q=high'); await page.waitForFunction(() => window.__ready, null, { timeout: 80000 }); await page.addStyleTag({ content: '#ui{display:none!important}' });
await page.evaluate(() => { const a = window.__app; a.dynamicResolution = false; a.debug.freeze(true); a.attract = false; });
const V = [['sunny', 'home', '26,-20,0,1.7,22,60'], ['sunny', 'home', '26,-20,180,1.7,18,60'], ['partly', 'home', '30,20,90,1.7,20,60'], ['partly', 'golden', '8,60,200,1.7,14,60'], ['sunny', 'night', '30,20,90,1.7,22,60'], ['overcast', 'home', '30,20,90,1.7,20,60']], F = [];
for (const [i, [w, s, c]] of V.entries()) { await page.evaluate(async ([w, s, c]) => { const a = window.__app; a.debug.weather(w); a.debug.sun(s); a.debug.freeCam(...c.split(',').map(Number)); await a.debug.step(60); }, [w, s, c]); const f = `shots/refine/_s${i}.png`; await page.screenshot({ path: f }); F.push(f); }
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...F.flatMap((f) => ['-i', f]), '-filter_complex', 'xstack=inputs=6:layout=0_0|1280_0|0_720|1280_720|0_1440|1280_1440', '-frames:v', '1', process.argv[2]]);
await b.close(); process.exit(0);
