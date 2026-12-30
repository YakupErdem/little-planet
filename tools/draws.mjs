/** Lists what is drawn, per pass and per top-level object: node tools/draws.mjs [--q high] "elev,az,heading,mode" */
import { chromium } from 'playwright';
const argv = process.argv.slice(2), i = argv.indexOf('--q'), q = i < 0 ? 'high' : argv.splice(i, 2)[1];
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto(`http://localhost:5188/?test&q=${q}`); await p.waitForFunction(() => window.__ready, null, { timeout: 55000 });
for (const v of argv.length ? argv : ['17,-40,74,first']) {
  const r = await p.evaluate(async (v) => {
    const a = window.__app, [e, z, h, mode] = v.split(','); a.attract = false; a.debug.teleport(+e, +z, +h); a.rig.set({ mode }); await new Promise((r) => setTimeout(r, 900));
    const r = a.renderer, B = r.backend, old = B.draw, m = {}, name = (o) => { const path = []; for (let x = o; x && x.parent; x = x.parent) path.unshift(x.name || x.type); return path.slice(0, 1).join('/'); };
    let n = 0; const of = a.onFrame; await new Promise((res) => { a.onFrame = (d) => { if (n++ === 1) { B.draw = old; a.onFrame = of; res(); } else if (n === 1) B.draw = function (ro, info) { const w = ro.context?.width, k = `${ro.camera?.isOrthographicCamera ? 'shadow/quad ' + w : 'main ' + w} | ${name(ro.object)}`, g = ro.getDrawParameters?.(), t = g ? (g.vertexCount * g.instanceCount) / 3 : 0; const c = (m[k] ??= [0, 0]); c[0]++; c[1] += t; return old.call(this, ro, info); }; of(d); }; });
    return Object.entries(m).sort((x, y) => y[1][0] - x[1][0]).slice(0, 45).map(([k, c]) => `${String(c[0]).padStart(4)} ${(c[1] / 1e3).toFixed(0).padStart(6)}k  ${k}`);
  }, v); console.log(v + '\n' + r.join('\n'));
}
await b.close();
