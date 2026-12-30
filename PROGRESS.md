# Little Planet: progress

Run: `npm run dev` (http://localhost:5188). Build: `npm run build`, then `npm run preview`. The `dist` folder is static and uses relative paths. Tables: `npm run bake`.
Rules for asset code: `docs/CONTRACT.md`. World layout: `src/world/layout.ts`. Visual checklist: `docs/VISUAL_QA.md`.

| Tool | Purpose |
|---|---|
| `node tools/play.mjs <out> --sheet "cam:elev,az,heading,height,pitch,fov"` | screenshots |
| `node tools/controls.mjs [--webgl] [--url …]` | presses every key and checks the effect |
| `node tools/perf.mjs [--vsync] [--q preset] "elev,az,heading,mode,drive"` | frame, CPU and GPU time |
| `node tools/lap.mjs` | full lap, checks the mown trail is still there |

## State (30 Dec 2026): playable, all systems in the world
Terrain, sky, clouds, night, grass, mowing, clippings, mower, driver and arms, farmhouse, yard props, trees, ground cover, animals, audio, menu, three cameras, photo mode, five presets, WebGL2 path.

## Measured on an M1 Pro, 16 GB, 1920x1080, Chrome, mower driving
| Preset | fps, display sync on | fps, sync off |
|---|---|---|
| Low | not measured | 138 to 151 |
| Medium | 60, no late frames | 92 to 100 |
| High | 60, up to 0.8 % late frames | 60 to 72 |
| Ultra | not measured | 43 to 51 |
| Cinematic | 15 to 29 | not measured |

"Late" = longer than 20 ms. The sync-off figures predate the last clippings, ambient and terrain changes; the sync-on figures do not.

## Loading
- Chrome: 8 to 15 s. Safari's engine (WebKit): about 95 s with nothing cached, about 12 s on later visits.
- Safari compiles shaders one by one, about 1 s each. Asking for all at once stalled it for good, so `src/core/compileQueue.ts` feeds them singly and shows a count.
- Scene shaders are compiled through the real scene pass. Compiling the bare scene builds variants that are never drawn.
- `breathe()` uses a message, not a timer: background tabs slow timers down until loading stops.

## Tested
All controls on WebGPU and WebGL2; reset at 99 places (none tipped over; 1 of 99 missed the strict slope or wheel-contact limit); full lap with the first strip still visible.

## Not tested
Nobody has judged the sound by ear. Firefox, Windows, phones. Long sessions.

## Known faults
- Faint woven pattern in the dead grass between blades below about 0.4 m.
- Fine serrated edges on the nearest blades.
- Cinematic is for photo mode; too slow to drive.
- Ground cover uses 570k to 765k triangles, over its 350k budget.
- Farmhouse gable is flat from 10 m; climbing leaves are angular within 1 m; headlights look like eyes from afar.

## Next
1. Adjust sound after listening. 2. Fewer unique materials, to shorten the first Safari load. 3. Faults above.
