#!/usr/bin/env node
/**
 * Offline sound generation through the ElevenLabs Sound Effects API (POST /v1/sound-generation).
 * Runs on a developer machine only. The key is read from the environment, is never printed, and nothing in src/ knows about it.
 *
 *   node tools/audio/generate.mjs --estimate              what the whole library would cost, no request is made
 *   node --env-file=.env tools/audio/generate.mjs --preview      the first take of the weapon sounds only
 *   node --env-file=.env tools/audio/generate.mjs                everything that is not on disk yet, weapon sounds first
 *   ... --only shot,steel   --force   --max-credits 5000
 *
 * Raw takes go to audio-raw/ (not in git, not in the build). tools/audio/master.py then cuts and masters them into public/audio/.
 */
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { CREDITS_PER_SECOND, GROUPS, LIBRARY } from './library.mjs';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? null : process.argv[i + 1] ?? ''; }, flag = (n) => process.argv.includes(`--${n}`);
const OUT = arg('out') ?? 'audio-raw', BASE = process.env.ELEVENLABS_BASE_URL ?? 'https://api.elevenlabs.io', MODEL = 'eleven_text_to_sound_v3', LANES = 3; // Starter allows four at a time
const only = arg('only')?.split(',');

let jobs = LIBRARY.filter((l) => !only || only.includes(l.id)).flatMap((l) => l.text.map((text, i) => ({ file: `${OUT}/${l.id}${l.text.length > 1 ? `_${i + 1}` : ''}.mp3`, text, bus: l.bus, first: i === 0, ...GROUPS[l.group] })));
if (flag('preview')) jobs = jobs.filter((j) => j.first && (j.bus === 'weapon' || j.bus === 'foley'));
for (const j of jobs) if (j.text.length > 450) throw new Error(`prompt too long (${j.text.length}): ${j.file}`);
const todo = jobs.filter((j) => flag('force') || !existsSync(j.file)), seconds = todo.reduce((a, j) => a + j.seconds, 0), credits = Math.round(seconds * CREDITS_PER_SECOND);
console.log(`${jobs.length} takes, ${todo.length} still to make: ${seconds} s of audio, at most about ${credits} credits (${CREDITS_PER_SECOND} per second, published price)`);
if (flag('estimate') || !todo.length) process.exit(0);

const key = process.env.ELEVENLABS_API_KEY;
if (!key) { console.error('ELEVENLABS_API_KEY is not set. Put it in .env (ignored by git) and run: node --env-file=.env tools/audio/generate.mjs\nNothing was generated.'); process.exit(2); }
const cap = Number(arg('max-credits') ?? Infinity); if (credits > cap) { console.error(`That is above --max-credits ${cap}. Nothing was generated.`); process.exit(3); }

mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function make(j) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${BASE}/v1/sound-generation?output_format=mp3_44100_128`, { method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({ text: j.text, model_id: MODEL, duration_seconds: j.seconds, prompt_influence: j.influence, loop: j.loop }) });
    if (res.ok) { const data = Buffer.from(await res.arrayBuffer()); if (data.length < 2000 || !/audio/.test(res.headers.get('content-type') ?? '')) throw new Error(`${j.file}: the answer is not audio`); writeFileSync(`${j.file}.part`, data); renameSync(`${j.file}.part`, j.file); console.log(`${j.file}  ${(data.length / 1024).toFixed(0)} kB`); return; }
    const why = (await res.text()).slice(0, 300);
    if ((res.status === 429 || res.status >= 500) && attempt < 5) { await wait(1500 * 2 ** attempt); continue; }
    throw new Error(`${j.file}: HTTP ${res.status} ${why}`);
  }
}
let failed = 0; const queue = [...todo];
await Promise.all(Array.from({ length: LANES }, async () => { for (let j; (j = queue.shift());) try { await make(j); } catch (e) { failed++; console.error(String(e.message)); if (/HTTP 40[13]/.test(e.message)) queue.length = 0; } }));
console.log(`${todo.length - failed - queue.length} made, ${failed} failed`); process.exit(failed ? 1 : 0);
