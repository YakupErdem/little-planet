/** Presses the real keys in the real app and checks what each one does.   node tools/controls.mjs [--webgl] [--url ...] */
import { chromium } from 'playwright';
const argv = process.argv.slice(2), webgl = argv.includes('--webgl'), ui = argv.indexOf('--url'), url = ui < 0 ? 'http://localhost:5188/' : argv[ui + 1];
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await b.newPage({ viewport: { width: 960, height: 540 } }), errs = new Set(); let bad = 0;
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.add(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.add('PAGEERROR ' + String(e.stack ?? e).slice(0, 500)));
const ok = (n, c, d = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, d); };
const S = () => page.evaluate(() => { const a = window.__app, s = a.physics.state, q = a.camera.quaternion; return { ...a.debug.pose(), blades: s.bladesOn, spin: s.bladeSpeed, lights: s.headlights, wheel: s.wheelTurn, mode: a.rig.mode, photo: a.rig.photo, attract: a.attract, q: q.toArray(), cam: a.camera.position.toArray(), cap: document.querySelector('.caption')?.textContent, menu: document.querySelector('.menu').classList.contains('open'), hidden: document.getElementById('ui').classList.contains('hidden'), stats: document.querySelector('.stats').textContent, statsOn: document.querySelector('.stats').classList.contains('on'), audio: a.audio?.status, backend: a.backend }; });
const hold = async (k, ms) => { await page.keyboard.down(k); await page.waitForTimeout(ms); }, up = (k) => page.keyboard.up(k), tap = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(150); };
const dist = (a, c) => Math.hypot(a.pos[0] - c.pos[0], a.pos[1] - c.pos[1], a.pos[2] - c.pos[2]);
await page.goto(`${url}?q=low${webgl ? '&webgl' : ''}`); await page.waitForFunction(() => window.__ready, null, { timeout: 55000 });
let s = await S(), p; console.log('backend', s.backend); ok('menu open at start', s.menu && s.attract);
await page.waitForTimeout(900); await page.click('.go'); await page.waitForTimeout(900); s = await S(); ok('start closes the menu, first person', !s.menu && !s.attract && s.mode === 'first'); ok('audio runs', s.audio === 'running', s.audio);
p = s; await hold('w', 2200); s = await S(); ok('W drives forward', s.speed > 1 && dist(s, p) > 0.8, `${s.speed.toFixed(2)} m/s`); const slow = s.speed;
await hold('Shift', 2000); s = await S(); ok('Shift is faster', s.speed > slow + 0.4, `${s.speed.toFixed(2)} m/s`); await up('Shift');
await hold('d', 700); s = await S(); ok('D turns the wheel right', s.wheel > 0.4, s.wheel.toFixed(2)); await up('d'); await hold('a', 1300); s = await S(); ok('A turns the wheel left', s.wheel < -0.4, s.wheel.toFixed(2)); await up('a'); await up('w');
await hold('Space', 1200); s = await S(); ok('Space stops it', Math.abs(s.speed) < 0.12, s.speed.toFixed(3)); await up('Space');
await hold('s', 1800); s = await S(); ok('S reverses', s.speed < -0.5, `${s.speed.toFixed(2)} m/s`); await up('s'); await hold('Space', 900); await up('Space');
await tap('e'); await page.waitForTimeout(1500); s = await S(); ok('E lowers the blades', s.blades && s.spin > 0.5); await hold('w', 2200); p = s; s = await S(); await up('w'); ok('mowing cuts grass', s.mown > p.mown + 0.3, `${s.mown.toFixed(1)} m2`); await tap('e'); ok('E raises them', !(await S()).blades);
await tap('f'); ok('F headlights', (await S()).lights); await tap('f');
for (const m of ['third', 'orbit', 'first']) { await tap('c'); ok(`C -> ${m}`, (await S()).mode === m); }
p = await S(); await page.mouse.move(480, 270); await page.mouse.down(); await page.mouse.move(700, 240, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(400); s = await S(); ok('mouse looks around', Math.abs(s.q[0] * p.q[0] + s.q[1] * p.q[1] + s.q[2] * p.q[2] + s.q[3] * p.q[3]) < 0.999);
await tap('p'); p = await S(); await hold('w', 900); await up('w'); s = await S(); ok('P photo mode, camera flies, mower stays', s.photo && dist(s, p) < 0.02 && Math.hypot(...s.cam.map((x, i) => x - p.cam[i])) > 0.2); await tap('p'); ok('P leaves photo mode', !(await S()).photo);
await tap('h'); ok('H hides captions', (await S()).hidden); await tap('h'); await tap('F3'); await page.waitForTimeout(500); s = await S(); ok('F3 stats', s.statsOn && /fps/.test(s.stats)); console.log(s.stats);
await tap('r'); s = await S(); ok('R recovers upright', s.up > 0.9, `${(Math.acos(Math.min(1, s.up)) * 57.3).toFixed(0)} deg, ground slopes reach 20`); // against the planet's up, so a hillside counts
await tap('Escape'); s = await S(); ok('Escape pauses into the menu', s.menu && s.attract); await page.waitForTimeout(400); await page.click('.go'); await page.waitForTimeout(300); ok('carry on', !(await S()).menu);
for (const e of errs) console.log('CONSOLE', e); console.log(bad ? `${bad} FAILED` : 'all passed'); await b.close(); process.exit(bad ? 1 : 0);
