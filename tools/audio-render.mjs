/**
 * Render soundscape scenarios to shots/audio/<scene>.wav (32-bit float) and optionally analyse them.
 *   node tools/audio-render.mjs [scene ...] [--seed 11] [--analyse] [--live]     (no scene = list them)
 * Uses the dev server on port 5188 (never starts one). --live measures a real AudioContext for 8 s instead.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const argv = process.argv.slice(2), flag = (n) => { const i = argv.indexOf('--' + n); if (i < 0) return false; argv.splice(i, 1); return true; };
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv.splice(i, 2)[1]; };
const analyse = flag('analyse'), live = flag('live'), seed = Number(opt('seed', '11')), url = opt('url', 'http://localhost:5188/audio-test.html');
const wav = (f32) => { const h = Buffer.alloc(44), n = f32.length; h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(384000, 28); h.writeUInt16LE(8, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(n, 40); return Buffer.concat([h, f32]); };
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const page = await browser.newPage(); let code = 0;
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.text().slice(0, 500)); }); page.on('pageerror', (e) => { console.log('PAGEERROR', String(e.stack ?? e).slice(0, 800)); });
try {
  await page.goto(url); await page.waitForFunction(() => window.__ready, null, { timeout: 20000 });
  mkdirSync('shots/audio', { recursive: true });
  if (live) {
    const r = await page.evaluate(async () => {
      const s = window.__snd; await s.start(); s.ignition(true); Object.assign(window.__ctl, { rpm: 3000, throttle: 0.9, load: 0.5, blade: 1, cut: 0.8, speed: 2.4 });
      const c = s.context, an = c.createAnalyser(); an.fftSize = 32768; s.master.connect(an); await new Promise((r) => setTimeout(r, 8000));
      const b = new Float32Array(an.fftSize); an.getFloatTimeDomainData(b); let p = 0, q = 0; for (const v of b) { p = Math.max(p, Math.abs(v)); q += v * v; }
      const ps = c.playbackStats ?? c.playoutStats; return { state: c.state, t: c.currentTime, peak: p, rmsDb: 10 * Math.log10(q / b.length), base: c.baseLatency, stats: ps?.toJSON?.() ?? null };
    }); console.log('LIVE', JSON.stringify(r));
  } else if (!argv.length) console.log((await page.evaluate(() => window.__scenes)).join(' '));
  const files = [];
  for (const name of live ? [] : argv) {
    const r = await page.evaluate(([n, s]) => window.__render(n, s), [name, seed]);
    const f = `shots/audio/${name}.wav`; writeFileSync(f, wav(Buffer.from(r.pcm, 'base64'))); files.push(f);
    console.log(`${name.padEnd(18)} ${r.sec}s rendered in ${(r.ms / 1000).toFixed(2)}s = ${(r.ms / r.sec / 10).toFixed(1)} % of a core, update() ${r.updateUs.toFixed(0)} us`);
  }
  if (analyse && files.length) console.log(execFileSync('python3', ['tools/audio-analyse.py', ...files], { encoding: 'utf8' }));
} catch (e) { console.log('FAIL', String(e).slice(0, 600)); code = 1; }
await browser.close(); process.exit(code);
