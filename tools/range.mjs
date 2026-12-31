/** Stills of the shooting range from a free camera.  node tools/range.mjs <out> "x,s,heading,height,pitch,fov" ... [--sun golden] [--weather heavyRain,1] [--js "code run before (a, G, R)"] [--size 960x540] [--cols 2] [--steps 30] [--webgl] [--q high]
 * x metres right of the centre line, s metres down range, heading 90 looks down range, 270 back to the shelter. */
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv.splice(i, 2)[1]; }, flag = (n) => { const i = argv.indexOf('--' + n); if (i < 0) return false; argv.splice(i, 1); return true; };
const sun = opt('sun', ''), weather = opt('weather', ''), js = opt('js', ''), [w, h] = opt('size', '960x540').split('x').map(Number), cols = +opt('cols', 2), steps = +opt('steps', 30), q = opt('q', 'high'), webgl = flag('webgl'), [out, ...cams] = argv; mkdirSync(dirname(out), { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] }), page = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 }), errs = new Map(); let code = 0;
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { const s = m.text().slice(0, 700); errs.set(s, (errs.get(s) ?? 0) + 1); } }); page.on('pageerror', (e) => errs.set('PAGEERROR ' + String(e.stack ?? e).slice(0, 600), 1));
try {
  await page.goto(`http://localhost:5188/?test&q=${q}${webgl ? '&webgl' : ''}`); await page.waitForFunction(() => window.__ready || document.querySelector('.fatal'), null, { timeout: 55000 }); await page.addStyleTag({ content: '#ui{display:none!important}' });
  const run = (c) => page.evaluate(async (c) => { const a = window.__app, r = await new (Object.getPrototypeOf(async () => {}).constructor)('a', 'G', 'R', c)(a, a.world.weapon, a.world.range); return r === undefined ? null : JSON.stringify(r); }, c);
  await run(`a.debug.freeze(true); a.dynamicResolution = false; a.attract = false; const D = a.world.range.debug.dir; a.physics.place(D(-0.6, -4.2), 90); a.rig.set({mode:'first'}); await a.debug.step(4); a.mount(); await a.debug.step(200);`);
  if (weather) await run(`const [w, k] = '${weather}'.split(','); a.debug.weather(w, k === undefined ? undefined : +k)`); const files = [];
  for (const [i, c] of cams.entries()) {
    const [x, s, hd, ht, p, f] = c.split(',').map(Number); await run(`a.rig.photo = false; a.rig.togglePhoto(); a.rig.placePhoto(R.debug.dir(${x}, ${s}), ${hd}, ${ht}, ${p}, ${f}); await a.debug.step(3);`); if (sun && !i) await run(`a.debug.sun('${sun}')`);
    if (js && !i) { const r = await run(js); if (r) console.log('js =>', r); } await run(`await a.debug.step(${steps})`); const o = `${out}_${i}.jpg`; await page.screenshot({ path: o, type: 'jpeg', quality: 93 }); files.push(o);
  }
  if (files.length > 1) execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', `xstack=inputs=${files.length}:layout=${files.map((_, i) => `${(i % cols) * w}_${Math.floor(i / cols) * h}`).join('|')}:fill=black`, '-q:v', '3', `${out}.jpg`]);
  console.log(await run('const g = R.parts.geometry; return { tris: g.index.count / 3, bones: R.parts.offsets.length, solids: R.parts.solids.length, targets: R.parts.targets.length, draws: a.perf.draws }'));
} catch (e) { console.log('FAIL', String(e).slice(0, 600)); code = 1; }
for (const [e, k] of errs) console.log(`CONSOLE x${k}`, e); await b.close(); process.exit(code);
