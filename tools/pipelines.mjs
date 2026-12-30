/** Lists GPU pipelines that are still created after the app says it is ready (each one can stall a frame). node tools/pipelines.mjs [q] */
import { chromium } from 'playwright';
const q = process.argv[2] ?? 'medium';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.addInitScript(() => { window.__pl = []; const D = GPUDevice.prototype; for (const k of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createComputePipelineAsync']) { const o = D[k]; D[k] = function (d) { window.__pl.push([window.__ready ? (window.__stage ?? 'idle') : 'load', d.label ?? '', d.fragment?.targets?.length ?? 0, d.depthStencil?.format ?? '-', d.primitive?.cullMode ?? '', d.primitive?.topology ?? '']); return o.call(this, d); }; } });
await p.goto(`http://localhost:5188/?test&q=${q}`); await p.waitForFunction(() => window.__ready, null, { timeout: 55000 });
const r = await p.evaluate(async () => {
  const a = window.__app, go = async (name, f, ms = 900) => { window.__stage = name; f(); await new Promise((r) => setTimeout(r, ms)); }; a.attract = false;
  await go('first', () => { a.debug.teleport(17, -40, 74); a.rig.set({ mode: 'first' }); });
  await go('mow', () => { a.script = { throttle: 1, steer: 0.1, brake: false }; a.physics.state.bladesOn = true; }, 1600);
  await go('third', () => { a.debug.teleport(14, -52, 150); a.rig.set({ mode: 'third' }); });
  await go('oak', () => { a.debug.teleport(3, 16, 80); });
  await go('night', () => { a.debug.teleport(-40, 18, 80); a.physics.state.headlights = true; });
  await go('yard', () => { a.debug.teleport(33, 8, 200); });
  return window.__pl;
});
const by = {}; for (const x of r) (by[x[0]] ??= []).push(x.slice(1).join('|')); for (const [k, v] of Object.entries(by)) console.log(k, v.length, k === 'load' ? '' : [...new Set(v)].slice(0, 14).join('\n     '));
await b.close();
