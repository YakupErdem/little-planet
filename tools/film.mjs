/** Plays a scripted scene frame by frame and writes a video.   node tools/film.mjs <scene ...> [--q high] [--size 1280x720] [--fps 30] */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv.splice(i, 2)[1]; }, q = opt('q', 'high'), [w, h] = opt('size', '1280x720').split('x').map(Number), fps = Number(opt('fps', '30')), out = opt('out', 'shots/film');
// each scene: setup, then beats of [seconds, js run at its start]; `a` is the app, `W` the walker
const SCENES = {
  off_and_on: ["a.debug.teleport(17,-40,74); a.rig.set({mode:'first',yaw:0,pitch:-13})", [[1.6, "a.script={throttle:1}"], [1.4, "a.script={brake:true}"], [2.8, "a.mount()"], [1.4, "a.walkScript={z:0};W.turn(-1.2,-0.25)"], [1.6, "a.walkScript={z:1}"], [0.6, "a.walkScript={z:0}"], [1, "W.turn(0,-0.9)"], [0.8, "W.turn(0,0.9);a.debug.beside(-1)"], [3.4, "a.mount()"], [1.6, "a.script={throttle:1}"]]],
  meadow_walk: ["a.debug.teleport(30,60,20); a.rig.set({mode:'first',yaw:0,pitch:-13}); a.mount()", [[2.6, ''], [4, "a.walkScript={z:1}"], [2.5, "a.walkScript={z:1,run:true}"], [0.4, "a.walkScript={z:1,run:true,jump:true}"], [2, "a.walkScript={z:1}"], [1.8, "W.turn(0,-0.8);a.walkScript={z:1}"]]],
  rain_arrives: ["a.debug.teleport(24.7,115.8,0); a.rig.set({mode:'third',oyaw:35,opitch:9,dist:3.4}); a.weather.set('storm',13); a.script={brake:true}", [[16, ''], [4, "a.script={throttle:0.8}"]]],
  puddle_walk: ["a.debug.weather('heavyRain',1); a.debug.teleport(24.7,115.8,0); a.rig.set({mode:'first',yaw:0,pitch:-13}); a.mount()", [[2.8, ''], [1.2, "W.turn(0,-0.45)"], [2.5, "a.walkScript={z:0.8}"], [1.5, "a.walkScript={z:-0.8}"], [0.8, "a.walkScript={z:0};a.debug.beside(-1)"], [3.4, 'a.mount()'], [3, "a.script={throttle:1}"]]],
  storm: ["a.debug.weather('storm',1); a.debug.teleport(9,25,0); a.rig.set({mode:'third',oyaw:20,opitch:4,dist:5}); a.script={brake:true}", [[2, ''], [4, 'a.debug.strike(500)'], [4, 'a.debug.strike(1500)']]],
  clearing: ["a.debug.weather('storm',1); a.debug.teleport(1.6,-98.2,150); a.rig.set({mode:'third',oyaw:25,opitch:6,dist:4}); a.script={brake:true}; a.weather.set('after',11)", [[14, ''], [3, "a.script={throttle:0.7}"]]],
  sunset_walk: ["a.debug.weather('after',0.9); a.debug.teleport(24.7,115.8,0); a.rig.set({mode:'first',yaw:0,pitch:-8}); a.debug.sun('golden')", [[1.5, ''], [2.8, 'a.mount()'], [4, "a.walkScript={z:0.9}"], [5, "a.walkScript={z:0};a.camera.getWorldDirection(a.film);a.weather.setSolar('sunset',a.camera.position,a.film,5)"]]],
};
if (!argv.length) { console.log(Object.keys(SCENES).join(' ')); process.exit(); } mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'] });
for (const name of argv) {
  const [setup, beats] = SCENES[name], page = await b.newPage({ viewport: { width: w, height: h } }), errs = new Set(); page.on('console', (m) => { if (m.type() === 'error') errs.add(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.add(String(e).slice(0, 300)));
  await page.goto(`http://localhost:5188/?test&q=${q}`); await page.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  const run = (js) => page.evaluate((c) => { const a = window.__app; new Function('a', 'W', c)(a, a.world.walker); }, js);
  await page.evaluate(() => { const a = window.__app; a.debug.freeze(true); a.dynamicResolution = false; a.attract = false; document.querySelector('.menu')?.classList.remove('open'); a.film = a.camera.position.clone(); a.debug.beside = (s) => { const p = a.physics, w = a.world.walker; const d = w.pos.distanceTo(p.pos); if (d > 1.6) { w.pos.copy(p.pos).addScaledVector(p.right, s * 0.95).addScaledVector(p.fwd, 0.1).setLength(22); w.vel.set(0, 0, 0); } }; });
  await run(setup); await page.evaluate(() => window.__app.debug.step(20)); const t0 = Date.now(), ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '21', '-movflags', '+faststart', `${out}/${name}.mp4`]), sub = Math.round(60 / fps); let n = 0;
  for (const [sec, js] of beats) { if (js) await run(js); for (let i = 0; i < sec * fps; i++) { await page.evaluate((k) => window.__app.debug.step(k), sub); ff.stdin.write(await page.screenshot({ type: 'jpeg', quality: 92 })); n++; } }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); console.log(name, `${n} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`, [...errs].join(' | ')); await page.close();
}
await b.close();
