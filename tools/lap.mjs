/** Drives once round the planet with the blades down and checks that the first metres of the trail are still there. node tools/lap.mjs [out.png] */
import { chromium } from 'playwright';
const out = process.argv[2] ?? 'shots/main/lap.png';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)));
await p.goto(`http://localhost:5188/?test&q=${process.argv[3] ?? "low"}`); await p.waitForFunction(() => window.__ready, null, { timeout: 55000 });
const r = await p.evaluate(async () => {
  const a = window.__app, P = a.physics; a.attract = false; a.debug.freeze(true); a.debug.teleport(10, -60, 0); a.rig.set({ mode: 'third' });
  const start = P.pos.clone().normalize(), axis = start.clone().cross(P.fwd).normalize(), from = P.fwd.clone(); P.state.bladesOn = true;
  // the simulation runs at a fixed step; the picture is only drawn now and then, the cut mask every step
  const render = a.pipe.render.bind(a.pipe); let k = 0; a.pipe.render = (c) => { if (k++ % 60 === 0) render(c); };
  let turned = 0, steps = 0, stuck = 0, minUp = 1, last = start.clone(); const t0 = performance.now();
  while (turned < 2 * Math.PI && steps < 9000 && performance.now() - t0 < 48000) {
    // steer back onto the great circle, around whatever is in the way
    const n = P.pos.clone().normalize(), off = n.dot(axis), head = P.fwd.dot(axis), ahead = stuck > 40;
    a.script = { throttle: ahead ? -1 : 1, steer: ahead ? 1 : Math.max(-1, Math.min(1, (off * 3 + head * 2.2))), brake: false, boost: true };
    await a.debug.step(4, 1 / 30); steps += 4; const m = P.pos.clone().normalize(), d = m.angleTo(last); turned += d * Math.sign(m.clone().sub(last).dot(P.fwd) || 1); last = m; minUp = Math.min(minUp, P.up.dot(m)); stuck = d < 0.0004 ? stuck + 4 : Math.max(0, stuck - 1);
  }
  a.pipe.render = render; a.script = null; P.state.bladesOn = false;
  // stand beside the first metres and look along the strip
  P.place(start.clone().applyAxisAngle(axis, 0.0).toArray(), 0); return { turnedDeg: turned * 57.3, steps, minUp, mown: a.cut.mownArea, secs: (performance.now() - t0) / 1000, err: null };
});
console.log(JSON.stringify(r));
await p.evaluate(async () => { const a = window.__app; a.debug.teleport(10, -60, 0); a.rig.set({ mode: 'third' }); a.rig.set({ oyaw: 0, opitch: 22, dist: 6 }); await a.debug.step(50); });
await p.screenshot({ path: out }); await b.close();
