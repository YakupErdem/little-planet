# Little Planet: progress

Run: `npm run dev` (http://localhost:5188). Build: `npm run build`, then `npm run preview`. The `dist` folder is static and uses relative paths. Tables: `npm run bake`.
Rules for asset code: `docs/CONTRACT.md`. World layout: `src/world/layout.ts`. Visual checklist: `docs/VISUAL_QA.md`.

| Tool | Purpose |
|---|---|
| `node tools/play.mjs <out> --sheet "cam:elev,az,heading,height,pitch,fov"` | screenshots |
| `node tools/controls.mjs [--webgl] [--url …]` | presses every key and checks the effect |
| `node tools/perf.mjs [--vsync] [--q preset] "elev,az,heading,mode,drive"` | frame, CPU and GPU time |
| `node tools/walk.mjs` | climbing off and on, foot slide, jump, lap on foot |
| `node tools/accept.mjs` | hemmed-in exit, collisions, cameras on foot, mown grass kept, weather continuity |
| `node tools/film.mjs <scene …>` | scripted scenes as video |
| `node tools/shootfilm.mjs inspect\|reload\|range` | rifle and range as video |
| `node tools/games.mjs [targets\|time …] [--webgl]` | shoots every target, plays the games |
| `node tools/poses.mjs <out> "js" …` | runs small scripts and photographs each |
| `node tools/lap.mjs` | full lap, checks the mown trail is still there |

## State (30 Dec 2026): playable, all systems in the world
Terrain, sky, clouds, night, grass, mowing, clippings, mower, driver and arms, farmhouse, yard props, trees, ground cover, animals, audio, menu, three cameras, photo mode, five presets, WebGL2 path.

## Added 31 Dec 2026
- Walking (`src/player/walk`): F climbs off and on, walk, run, crouch, jump; own body, feet placed on the ground, grass pressed down.
- Weather (`src/weather`): one WeatherManager drives clouds, rain, puddles, wetness and drying, wind, fog, lightning, rainbow, animals and sound. Panel on Tab, V next weather, T next light.
- Movable sun: high, golden hour, sunset, blue hour, moonlight, sunrise. "As it was" returns the fixed sun.
- Headlights moved to L.
- Git tag `before-weather` marks the state before this work.

M1 Pro, 1920x1080, Chrome, sync off, 3 s samples: High 61 driving dry, 61 on foot, 56 parked in a storm; Medium 76 and Low 117 in the storm. Safari's engine, High, with automatic resolution: 57 driving, 60 on foot, 52 in a storm.

## Phase 3: the rifle and the range (tag `before-rifle` marks the state before)
- `src/rifle/`: a fictional sporting rifle, modelled as distance fields, baked by `node src/rifle/bake.ts` to `public/baked/rifle.bin` (176k triangles). Engraving, walnut, wear and water are procedural. `clips.ts` holds the five inspections, draw, reload and bolt; `Weapon.ts` is the state machine and the body behind it; `solveGrips.ts` finds finger poses that touch the surface.
- `src/range/`: Hollowmere Range, one skinned mesh of 115 bones, 25 targets, 5 games. Follow the trail behind the woodpile. Best scores live in local storage.
- `src/rifle/ShotFx.ts`: flash, smoke, sparks, chips, cases. sounds: see phase 5.
- `src/player/arms/live.ts`: muscles harden, veins rise, sleeves follow late.
- Keys: 1 rifle, left button shoot, right button aim, R reload, G look it over (hold to turn it with the mouse), B lower, M games, Backspace rights the mower (was R).
- A shot toward the cat is refused. Birds take fright and come back within a minute.
- Tests: `tools/controls.mjs` (keys), `tools/games.mjs` (targets and games), `tools/poses.mjs`, `tools/rifle.mjs`, `tools/range.mjs` (pictures).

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
- Chrome: 8 to 15 s. Safari's engine (WebKit): 79 s with new shaders (95 s before the weather work), 11 s on later visits.
- Safari compiles shaders one by one, about 1 s each. Asking for all at once stalled it for good, so `src/core/compileQueue.ts` feeds them singly and shows a count.
- Scene shaders are compiled through the real scene pass. Compiling the bare scene builds variants that are never drawn.
- `breathe()` uses a message, not a timer: background tabs slow timers down until loading stops.

## Tested
All controls on WebGPU and WebGL2; reset at 99 places (none tipped over; 1 of 99 missed the strict slope or wheel-contact limit); full lap with the first strip still visible.

## Not tested
Speed at the range on an idle machine: measured only while the graphics chip was shared, where the new build ran as fast as the old one (17 and 17 fps in Safari's engine, 38 and 37 in Chrome).
Nobody has judged the sound by ear. Sound in Safari during rain and on foot. Birds and insects coming back after rain was checked in code only. Firefox, Windows, phones. Long sessions.

## Known faults
- From some places a board stands in front of the star or the small house; a step aside clears the shot.
- A few dark dots in the grass for a frame where the rifle swings past quickly.
- Ground spray and foot splashes are modest. Wet shirt looks slightly blotchy close up.
- High drops a little below 60 in a storm; automatic resolution makes up part of it.
- The shirt on the washing line: its two layers cut into each other along a hard edge.
- Oak crown is still thin at the tips; see docs/REFINEMENT.md for the state of all 30 faults.
- Seams of foreground objects show fine dark specks for a frame when lightning flashes.
- Faint woven pattern in the dead grass between blades below about 0.4 m.
- Fine serrated edges on the nearest blades.
- Cinematic is for photo mode; too slow to drive.
- Ground cover uses 570k to 765k triangles, over its 350k budget.
- Farmhouse gable is flat from 10 m; climbing leaves are angular within 1 m; headlights look like eyes from afar.

## Next
1. Adjust sound after listening. 2. Fewer unique materials, to shorten the first Safari load. 3. Faults above.

## Visual refinement (6 passes)
Faults, state and passes: docs/REFINEMENT.md. Cost, back to back on High 1080p with the graphics chip shared: about 62 fps before, 51 to 57 after. Medium measured 71 before the last cloth changes. Checked after the last change: controls (WebGPU, WebGL2), range games, start in the WebKit engine. Walking and acceptance tests ran just before the final bonnet, washing and birch edits.

## Phase 5: hands, shot effects, sound (tag `before-hands` marks the state before)
- Hands on the rifle are their own meshes, modelled in their grip: `tools/hands.sh <out>` bakes `public/baked/hand-fore.bin` and `hand-hold.bin` and photographs them. Any change of the `fore` or `hold` grip in `src/rifle/gripData` needs a new bake. The wheel keeps the old pair (`arms.bin`); `Arms.holding()` swaps them.
- `src/player/arms/skin.ts`: light through thin flesh, flush, sweat, rain film and drops (`src/core/drops.ts`, shared with the rifle).
- `src/rifle/layers.ts`: drift, carry and recoil as separate springs. `src/rifle/ShotFx.ts`: torn flash, smoke, plumes per surface, grass blast; heat shimmer in the pipeline.
- Sound: every sound is an ElevenLabs Sound Effects v3 take, stored in `public/audio` (29 files, 7.7 MB), nothing is fetched while playing. Prompts: `tools/audio/library.mjs`. Cutting and levels: `tools/audio/master.py`. Player: `src/audio/{bank,mixer,index}.ts`.
- The takes in the project were made through the connected ElevenLabs account, not by `tools/audio/generate.mjs`. That script has never been run against the real service. To use it: put `ELEVENLABS_API_KEY=...` in `.env` (ignored by git), then `node --env-file=.env tools/audio/generate.mjs --estimate`, then without `--estimate`, then `python3 tools/audio/master.py`. Raw takes lie in `audio-raw` (not in git).
- Crow and owl have 2 variations instead of 3.

Checked 31 Dec 2026 on the final build: controls (WebGPU, WebGL2), games, walking, acceptance, load in Chrome 7 of 7 and in Safari's engine (26 s, no errors, sound running). Speed with the rifle, High 1080p, back to back, graphics chip shared: old 47 to 52, new 47 to 49; Safari's engine 41 at 960x600. Nobody has judged the sound by ear.
