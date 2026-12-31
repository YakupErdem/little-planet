/** Offline bake: `npm run bake`. Deterministic; writes public/baked/*.bin. No external assets are read. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { OCT_GUTTER, PLANET_RADIUS as R, SURFACE_SIZE as N } from '../src/core/constants.ts';
import { clamp, fbm, perlin, worley } from '../src/core/noise.ts';
import { cross, dot, norm, sampleOct, octEncode, texelDir, type V3 } from '../src/core/sphere.ts';
import { baseHeight, ecology } from '../src/world/surfaceField.ts';
import { bakeAtmosphere } from '../src/sky/atmosphereModel.ts';
import { Rng } from '../src/core/rng.ts';

const out = resolve(import.meta.dirname, '../public/baked');
mkdirSync(out, { recursive: true });
const save = (n: string, a: ArrayBufferView) => { writeFileSync(`${out}/${n}.bin`, new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); console.log(n, (a.byteLength / 1024) | 0, 'KB'); };
const only = process.argv[2];
const time = (n: string, f: () => void) => { if (only && only !== n) return; const t = performance.now(); f(); console.log(`  [${n}] ${((performance.now() - t) / 1000).toFixed(1)}s`); };

time('atmosphere', () => { const a = bakeAtmosphere(); save('skyRay', a.skyRay); save('skyMie', a.skyMie); save('trans', a.trans); save('irr', a.irr); });

time('noise', () => {
  for (const [name, S] of [['noise3', 96], ['noise3c', 64]] as const) { const d = new Float16Array(S * S * S * 4); // half floats: reliefs are differentiated, and 8 bits show as terraces
  for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, w = z / S, o = ((z * S + y) * S + x) * 4;
    d[o] = clamp(0.5 + 0.85 * fbm(u * 4, v * 4, w * 4, 4, 4)); // R: fbm
    d[o + 1] = clamp(worley(u * 7, v * 7, w * 7, 7)[0]); // G: worley F1 (0 at cell centre)
    d[o + 2] = clamp(0.5 + 0.85 * perlin(u * 16 + 0.37, v * 16 + 0.11, w * 16 + 0.71, 16)); // B: fine
    d[o + 3] = clamp(0.5 + 0.8 * perlin(u * 8, v * 8 + 0.5, w * 8, 8)); // A: medium, decorrelated
  }
  save(name, d); }
});

time('surface', () => {
  const h = new Float32Array(N * N), flow = new Float32Array(N * N), dirs: V3[] = new Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const d = texelDir(i, j, N); dirs[j * N + i] = d; h[j * N + i] = baseHeight(d); }
  // droplet erosion directly on the sphere
  const rng = new Rng(77), inner = N - 2 * OCT_GUTTER, eps = 0.06 / R;
  const add = (m: Float32Array, d: V3, v: number) => {
    const [u, w] = octEncode(...d), fx = u * inner + OCT_GUTTER - 0.5, fy = w * inner + OCT_GUTTER - 0.5, x = fx | 0, y = fy | 0, a = fx - x, b = fy - y, o = y * N + x;
    m[o]! += v * (1 - a) * (1 - b); m[o + 1]! += v * a * (1 - b); m[o + N]! += v * (1 - a) * b; m[o + N + 1]! += v * a * b;
  };
  for (let k = 0; k < 70000; k++) {
    let p = norm([rng.gauss(), rng.gauss(), rng.gauss()]), vel: V3 = [0, 0, 0], sed = 0, water = 1, speed = 0.3;
    for (let s = 0; s < 46; s++) {
      const a = norm(cross(p, Math.abs(p[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), b = cross(p, a), H = sampleOct(h, N, ...p);
      const at = (t: V3) => sampleOct(h, N, p[0] + t[0] * eps, p[1] + t[1] * eps, p[2] + t[2] * eps);
      const ga = (at(a) - H) / 0.06, gb = (at(b) - H) / 0.06;
      vel = norm([0.35 * vel[0] - ga * a[0] - gb * b[0], 0.35 * vel[1] - ga * a[1] - gb * b[1], 0.35 * vel[2] - ga * a[2] - gb * b[2]]);
      const q = norm([p[0] + vel[0] * eps, p[1] + vel[1] * eps, p[2] + vel[2] * eps]), dh = sampleOct(h, N, ...q) - H;
      const cap = Math.max(-dh, 0.002) * speed * water * 1.4;
      if (dh > 0 || sed > cap) { const dep = dh > 0 ? Math.min(dh, sed) : (sed - cap) * 0.3; sed -= dep; add(h, p, dep); }
      else { const er = Math.min((cap - sed) * 0.3, -dh * 0.5); sed += er; add(h, p, -er); }
      add(flow, p, water); speed = Math.sqrt(Math.max(0.02, speed * speed - dh * 4)); water *= 0.97; p = q;
      if (water < 0.3) break;
    }
  }
  const A = new Float16Array(N * N * 4), B = new Uint8Array(N * N * 4), F = new Float32Array(N * N);
  let lo = 9, hi = -9;
  for (let o = 0; o < N * N; o++) {
    const d = dirs[o]!, a = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), b = cross(d, a), e = 0.15 / R, H = sampleOct(h, N, ...d);
    const s = (t: V3) => (sampleOct(h, N, d[0] + t[0] * e, d[1] + t[1] * e, d[2] + t[2] * e) - H) / 0.15;
    const c = ecology(d, H, clamp(Math.log1p(sampleOct(flow, N, ...d)) / 5), Math.hypot(s(a), s(b)));
    F[o] = c.height; lo = Math.min(lo, c.height); hi = Math.max(hi, c.height);
    A.set([c.height, c.grass, c.density, c.moisture], o * 4);
    B.set([c.soil * 255, c.dry * 255, c.path * 255, c.bloom * 255], o * 4);
  }
  void dot;
  console.log('  height range', lo.toFixed(2), hi.toFixed(2));
  save('surfA', A); save('surfB', B);
});
