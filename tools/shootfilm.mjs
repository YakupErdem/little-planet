/** Films a scripted scene at 30 fps, frame by frame.   node tools/shootfilm.mjs inspect|reload|range [--sun golden] [--size 960x540] [--weather rain_heavy] -> kayitlar/<scene>.mp4 and shots/rifle/film_<scene>.jpg (every 12th frame) */
import { chromium } from 'playwright'; import { spawn, execFileSync } from 'node:child_process'; import { mkdirSync } from 'node:fs';
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv[i + 1]; }, scene = argv[0], [w, h] = opt('size', '960x540').split('x').map(Number), sun = opt('sun', ''), weather = opt('weather', ''), name = opt('name', scene); mkdirSync('kayitlar', { recursive: true });
/** Each scene: where, and what happens at frame f. Runs in the page; `s` keeps state. */
const SCENES = {
  inspect: { at: [30, 75, -20], n: 285, on: `if (f === 6) G.inspect('${opt('kind', 'standard')}');` },
  reload: { at: [30, 75, -20], n: 150, on: `if (f === 0) G.ammo = 1; if (f === 6) G.fire(); if (f === 45) G.reload();` },
  range: { at: [20, 69.5, 90], n: 420, pre: `W.pos.set(...R.debug.dir(0.6, -0.2)).multiplyScalar(22);`, on: `
    const list = [[14, 25, 0], [0, 95, 0], [12, 165, 1], [18, 235, 1], [16, 305, 0], [1, 370, 1]]; const c = list.find((x) => f < x[1] + 12) ?? list[5]; G.ammo = Math.max(G.ammo, 2);
    const t = R.debug.targets()[c[0]].at.clone().sub(W.eye).normalize(), y = W.angleOf(t), p = Math.asin(Math.max(-1, Math.min(1, t.dot(W.up)))), k = f > c[1] - 6 ? 0.6 : 0.16; if (f < c[1]) { W.lookYaw += Math.atan2(Math.sin(y - W.lookYaw), Math.cos(y - W.lookYaw)) * k; W.lookPitch += (p - W.lookPitch) * k; }
    G.setAim(!!c[2] && f > c[1] - 45); if (f === c[1]) { s.shots = (s.shots ?? 0) + (G.fire() ? 1 : 0); }` },
};
const S = SCENES[scene], b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'] }), page = await b.newPage({ viewport: { width: w, height: h } }); setTimeout(() => { console.log('LIMIT'); process.exit(1); }, 280000);
page.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300))); page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) console.log(m.text().slice(0, 250)); });
await page.goto('http://localhost:5188/?test&q=high'); await page.waitForFunction(() => window.__ready, null, { timeout: 80000 });
await page.evaluate(async ([S, sun, weather]) => { const a = window.__app, W = a.world.walker, G = a.world.weapon, R = a.world.range; a.debug.freeze(true); a.dynamicResolution = false; a.attract = false; document.querySelector('.menu')?.classList.remove('open'); if (weather) a.debug.weather(weather); await a.debug.arm(...S.at); if (sun) a.debug.sun(sun); if (S.pre) new Function('a', 'W', 'G', 'R', S.pre)(a, W, G, R); await a.debug.step(60); const s = {}, on = new Function('f', 's', 'a', 'W', 'G', 'R', S.on); window.__s = s; window.__film = async (f) => { on(f, s, a, W, G, R); await a.debug.step(2); }; }, [S, sun, weather]);
const out = `kayitlar/${name}.mp4`, ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', out]);
for (let f = 0; f < S.n; f++) { await page.evaluate((f) => window.__film(f), f); ff.stdin.write(await page.screenshot({ type: 'jpeg', quality: 94 })); }
ff.stdin.end(); await new Promise((r) => ff.on('close', r)); console.log(out, JSON.stringify(await page.evaluate(() => ({ ...window.__s, hits: window.__app.world.range.hits })))); await b.close();
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', out, '-vf', `select=not(mod(n\\,${Math.ceil(S.n / 24)})),scale=640:-1,tile=4x6`, '-frames:v', '1', `shots/rifle/film_${name}.jpg`]); process.exit(0);
