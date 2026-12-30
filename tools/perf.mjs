/** Real-time performance probe with GPU timestamps: node tools/perf.mjs [--q high] [--size 1920x1080] [--sec 6] [--url ...] "elev,az,heading,mode[,drive]" ... */
import { chromium } from 'playwright';
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv.splice(i, 2)[1]; };
const q = opt('q', 'high'), [w, h] = opt('size', '1920x1080').split('x').map(Number), sec = Number(opt('sec', '3')), setup = opt('js', ''), url = opt('url', 'http://localhost:5188/'), extra = opt('page', ''), vsync = argv.includes('--vsync') && argv.splice(argv.indexOf('--vsync'), 1).length > 0;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', ...(vsync ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync']), '--mute-audio'] });
const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 }); p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)));
await p.goto(`${url}?test&perf&q=${q}${extra ? '&' + extra : ''}`); await p.waitForFunction(() => window.__ready, null, { timeout: 55000 });
if (setup) await p.evaluate((c) => { const app = window.__app; new Function('app', c)(app); }, setup);
for (const s of argv.length ? argv : ['17,-40,74,first,drive']) {
  const r = await p.evaluate(async ([s, sec]) => {
    const a = window.__app, [e, z, hd, mode, dr] = s.split(','); a.attract = false; a.dynamicResolution = false; a.rig.photo = false; a.debug.teleport(+e, +z, +hd); a.rig.set({ mode });
    a.script = dr ? { throttle: 1, steer: 0.12, brake: false } : null; a.physics.state.bladesOn = !!dr;
    await new Promise((r) => setTimeout(r, 700)); const cpu = [], ft = []; let last = performance.now(); a.perf.gpu = 0;
    const old = a.onFrame; a.onFrame = (d) => { const n = performance.now(); ft.push(n - last); last = n; old(d); };
    const f0 = performance.now(); while (performance.now() - f0 < sec * 1000) { await new Promise((r) => setTimeout(r, 50)); cpu.push(a.perf.cpu); } a.onFrame = old;
    ft.sort((x, y) => x - y); const pc = (k) => ft[Math.floor(ft.length * k)];
    return { view: s, frames: ft.length, fps: +(1000 / (ft.reduce((x, y) => x + y, 0) / ft.length)).toFixed(1), p50: +pc(0.5).toFixed(1), p95: +pc(0.95).toFixed(1), p99: +pc(0.99).toFixed(1), late: +(100 * ft.filter((x) => x > 20).length / ft.length).toFixed(1), cpuMs: +(cpu.reduce((x, y) => x + y, 0) / cpu.length).toFixed(2), gpuMs: +a.perf.gpu.toFixed(2), draws: a.perf.draws, Mtris: +(a.perf.tris / 1e6).toFixed(2), blades: a.grass.visibleBlades, total: a.grass.totalBlades };
  }, [s, sec]); console.log(JSON.stringify(r));
}
await b.close();
