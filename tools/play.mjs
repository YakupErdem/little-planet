/**
 * Drives the real app and captures it.   node tools/play.mjs <outPrefix> "<step>" "<step>" ...
 * Steps (run in order; every step ends with a screenshot unless it contains `noshot`):
 *   cam:elev,az,heading,height,pitch,fov     free camera
 *   at:elev,az,heading                       teleport the mower
 *   view:mode=first|third|orbit,yaw=,pitch=,oyaw=,opitch=,dist=,shot=
 *   drive:throttle,steer,seconds[,boost]     scripted driving at fixed dt (blades: add ",cut")
 *   set:headlights=1,bladesOn=1  | js:<expression with app in scope>  | wait:n frames
 *   Join sub-steps with ";". Options: --q high --size 1280x720 --webgl --settle 24 --sheet --ui (keep the menu visible) --page "extra=1" --url http://localhost:5188/
 */
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv.splice(i, 2)[1]; }, flag = (n) => { const i = argv.indexOf('--' + n); if (i < 0) return false; argv.splice(i, 1); return true; };
const ui = flag('ui'), sheet = flag('sheet'), webgl = flag('webgl'), q = opt('q', 'high'), [w, h] = opt('size', '1280x720').split('x').map(Number), settle = Number(opt('settle', '24')), extra = opt('page', ''), url = opt('url', 'http://localhost:5188/');
const [out, ...steps] = argv;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
const errs = new Map(); const add = (s) => errs.set(s, (errs.get(s) ?? 0) + 1);
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') add(m.text().slice(0, 700)); }); page.on('pageerror', (e) => add('PAGEERROR ' + String(e.stack ?? e).slice(0, 900)));
let code = 0; const files = [];
try {
  const t0 = Date.now(); await page.goto(`${url}?test&q=${q}${webgl ? '&webgl' : ''}${extra ? '&' + extra : ''}`);
  await page.waitForFunction(() => window.__ready || document.querySelector('.fatal'), null, { timeout: 55000 }); if (!(await page.evaluate(() => window.__ready))) throw new Error('the app did not start'); console.log('load', Date.now() - t0, 'ms');
  await page.evaluate(() => { const a = window.__app; a.dynamicResolution = false; a.debug.freeze(true); a.attract = false; });
  if (!ui) await page.addStyleTag({ content: '#ui{display:none!important}' });
  let k = 0;
  for (const st of steps) {
    let shot = true;
    for (const sub of st.split(';')) {
      const i = sub.indexOf(':'), c = i < 0 ? sub : sub.slice(0, i), a = i < 0 ? '' : sub.slice(i + 1);
      if (c === 'noshot') { shot = false; continue; }
      const r = await page.evaluate(async ([c, a, settle]) => {
        const app = window.__app, n = a.split(',').map(Number), kv = Object.fromEntries(a.split(',').map((s) => s.split('=')).filter((x) => x.length === 2).map(([k, v]) => [k, isNaN(Number(v)) ? v : Number(v)]));
        if (c === 'cam') { app.debug.freeCam(...n); await app.debug.step(settle); }
        else if (c === 'at') { app.rig.photo = false; app.debug.teleport(...n); await app.debug.step(settle); }
        else if (c === 'view') { app.rig.photo = false; app.rig.set(kv); await app.debug.step(settle); }
        else if (c === 'drive') { app.rig.photo = false; app.physics.state.bladesOn = a.includes('cut'); app.script = { throttle: n[0], steer: n[1], brake: false, boost: a.includes('boost') }; await app.debug.step(Math.round(n[2] * 60)); }
        else if (c === 'stop') { app.script = { throttle: 0, steer: 0, brake: true }; await app.debug.step(40); }
        else if (c === 'set') Object.assign(app.physics.state, kv);
        else if (c === 'js') { const v = await new Function('app', 'return (' + a + ')')(app); return JSON.stringify(v); }
        else if (c === 'wait') await app.debug.step(n[0]);
        return null;
      }, [c, a, settle]);
      if (r) console.log(sub.slice(0, 60), '=>', r);
    }
    if (shot) { const f = `${out}_${k++}.png`; await page.screenshot({ path: f }); files.push(f); }
  }
  console.log(files.join(' '));
  if (sheet && files.length > 1) { const cols = 2, lay = files.map((_, i) => `${(i % cols) * w}_${Math.floor(i / cols) * h}`).join('|'); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', `xstack=inputs=${files.length}:layout=${lay}:fill=black`, '-frames:v', '1', `${out}.png`]); console.log('sheet', `${out}.png`); }
} catch (e) { console.log('FAIL', String(e).slice(0, 500)); code = 1; }
for (const [e, n] of errs) console.log(`CONSOLE x${n}`, e);
await browser.close(); process.exit(code);
