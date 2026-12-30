/**
 * Contact sheets of the rifle in the game.   node tools/rifle.mjs <out> "<js setup>" "<js action>" --from 0 --to 9 --n 12 [--at 24.7,115.8,0] [--sun golden] [--weather clear,0] [--size 960x540] [--cols 3] [--video] [--crop w:h:x:y]
 * `W` walker, `G` weapon, `a` app. Prints reach and wrist angles over the whole action (limits: reach 0.549+0.05, sideways about -28..22, up-down about -60..65).
 */
import { chromium } from 'playwright';
import { execFileSync, spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv.splice(i, 2)[1]; }, flag = (n) => { const i = argv.indexOf('--' + n); if (i < 0) return false; argv.splice(i, 1); return true; };
const video = flag('video'), ui = flag('ui'), webgl = flag('webgl'), from = +opt('from', 0), to = +opt('to', 9), n = +opt('n', 12), at = opt('at', '30,60,20'), sun = opt('sun', ''), weather = opt('weather', ''), [w, h] = opt('size', '960x540').split('x').map(Number), cols = +opt('cols', 3), q = opt('q', 'high'), pre = opt('pre', '');
const [out, setup = '', action = ''] = argv; mkdirSync(dirname(out), { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] }), page = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 }), errs = new Map(); let code = 0;
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { const s = m.text().slice(0, 500); errs.set(s, (errs.get(s) ?? 0) + 1); } }); page.on('pageerror', (e) => errs.set('PAGEERROR ' + String(e.stack ?? e).slice(0, 600), 1));
try {
  await page.goto(`http://localhost:5188/?test&q=${q}${webgl ? '&webgl' : ''}`); await page.waitForFunction(() => window.__ready || document.querySelector('.fatal'), null, { timeout: 55000 });
  const run = (js) => page.evaluate(async (c) => { const a = window.__app; const r = await new (Object.getPrototypeOf(async () => {}).constructor)('a', 'W', 'G', c)(a, a.world.walker, a.world.weapon); return r === undefined ? null : JSON.stringify(r); }, js);
  await page.evaluate(() => { const a = window.__app; a.debug.freeze(true); a.dynamicResolution = false; a.attract = false; }); if (!ui) await page.addStyleTag({ content: '#ui{display:none!important}' }); else await page.evaluate(() => document.querySelector('.menu')?.classList.remove('open'));
  if (pre) await run(pre); if (weather) await run(`const [w, k] = '${weather}'.split(','); a.debug.weather(w, k === undefined ? undefined : +k)`); await run(`await a.debug.arm(${at})`); if (sun) await run(`a.debug.sun('${sun}'); await a.debug.step(20)`);
  if (setup) { const r = await run(setup); if (r) console.log('setup =>', r); } if (action) { const r = await run(action); if (r) console.log('action =>', r); }
  const files = [], fr = Math.round(to * 60), marks = Array.from({ length: n }, (_, i) => Math.round((from + ((to - from) * i) / Math.max(1, n - 1)) * 60)), D = [[1e9, -1e9, 1e9, -1e9, 1e9, -1e9], [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]], bad = [];
  let ff; if (video) ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '19', '-movflags', '+faststart', `${out}.mp4`]);
  for (let f = 0; f <= fr;) {
    if (marks.includes(f)) { const p = `${out}_${String(files.length).padStart(2, '0')}.jpg`; await page.screenshot({ path: p, type: 'jpeg', quality: 92 }); files.push(p); }
    if (video && f % 2 === 0) ff.stdin.write(await page.screenshot({ type: 'jpeg', quality: 93 })); const next = video ? f + 2 : Math.min(...marks.filter((m) => m > f), fr + 1), d = await page.evaluate(async (k) => { const a = window.__app, o = []; for (let i = 0; i < k; i++) { await a.debug.step(1); o.push(a.world.weapon.diag.map((x) => [...x])); } return o; }, next - f);
    d.forEach((x, i) => x.forEach((v, s) => { for (let j = 0; j < 3; j++) { D[s][j * 2] = Math.min(D[s][j * 2], v[j]); D[s][j * 2 + 1] = Math.max(D[s][j * 2 + 1], v[j]); } if ((v[0] > 0.565 || v[1] < -32 || v[1] > 34 || Math.abs(v[2]) > 68) && (f + i) % 12 === 0) bad.push(`${((f + i) / 60).toFixed(1)}s ${'LR'[s]} reach ${v[0].toFixed(2)} side ${v[1].toFixed(0)} bend ${v[2].toFixed(0)}`); })); f = next;
  }
  if (video) { ff.stdin.end(); await new Promise((r) => ff.on('close', r)); console.log(`${out}.mp4`); }
  D.forEach((d, s) => console.log('LR'[s], 'reach', d[0].toFixed(2), d[1].toFixed(2), ' side', d[2].toFixed(0), d[3].toFixed(0), ' bend', d[4].toFixed(0), d[5].toFixed(0))); if (bad.length) console.log(bad.slice(0, 40).join('\n'));
  if (files.length > 1) { const lay = files.map((_, i) => `${(i % cols) * w}_${Math.floor(i / cols) * h}`).join('|'); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', `xstack=inputs=${files.length}:layout=${lay}:fill=black`, '-frames:v', '1', '-q:v', '3', `${out}.jpg`]); console.log(`${out}.jpg`); }
  const st = await run('return {state: G.state, ammo: G.ammo, out: G.out}'); console.log(st); void writeFileSync;
} catch (e) { console.log('FAIL', String(e).slice(0, 600)); code = 1; }
for (const [e, k] of errs) console.log(`CONSOLE x${k}`, e); await b.close(); process.exit(code);
