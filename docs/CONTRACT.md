# Little Planet: contract for everyone writing code here

Photorealistic browser experience: a vintage red riding mower on a 44 m planet. three.js r188 WebGPURenderer + TSL
(WebGL2 fallback), TypeScript, Vite. Target 60 fps at 1080p on an M1 Pro. Look: natural-light nature documentary,
restrained saturation, everything weathered and used. Not a game-y toy look, not low-poly.

## Rules
- Units metres. Asset-local space: origin on the ground, +Y up, **-Z is front/forward**, +X right.
- Return an `Asset` (`src/core/asset.ts`). Real-world dimensions. Nothing floats, nothing interpenetrates visibly.
- Everything procedural. No downloaded models/textures/HDRIs, no new npm packages.
- TSL through `import { TSL, type N } from '../core/tsl.ts'` (deliberately untyped). three from `'three/webgpu'`.
  Relative imports use the `.ts` extension. `erasableSyntaxOnly`: no enums, no constructor parameter properties.
- Lighting is automatic: any `MeshStandardNodeMaterial` / `MeshPhysicalNodeMaterial` gets the position-dependent sky and
  sun. Never add lights, fog, tone mapping or environment maps. Leaves/petals/thin cloth: `src/materials/FoliageMaterial.ts`.
- Noise: `noise3(p)` in `src/core/shaderLib.ts` (baked 3D, period 1; divide feature size accordingly). Avoid TSL `mx_*`
  noise: too slow. `bumpNormal(heightInMetres)` turns a procedural height into a normal for `material.normalNode`.
  Use `positionGeometry`/`positionLocal` as solid texture coordinate so patterns stick to the object, or real uvs in metres.
- Wind: `windAt(positionWorld)` in shaderLib. A shader that moves vertices must stay cheap (one noise fetch or two).
- Geometry helpers in `src/geo/builders.ts` (`roundedBox, sweep, lathe, extrude, merge, at, setAux`). `aux` vec4 attribute =
  edge wear, cavity dirt, per-part random, free. All visible hard edges need a bevel. Never ship a bare box/cylinder/sphere as
  a finished form. Vary bevel widths and proportions: a uniformly chamfered look reads as fake.
- Merge static geometry per material: target the draw-call and triangle budget in your brief. `castShadow`/`receiveShadow`
  on. Tiny details (< 5 mm) should not cast.
- Albedo stays physical: 0.03..0.8 linear, saturation restrained. Roughness must vary. Dirt collects low and in crevices, wear on
  edges and touch points, sun fading on top faces. Think about *why* each mark is there.
- No per-frame allocations in `update()`. Seeded randomness through `Rng`.
- Only create/edit files you own (listed in your brief), plus one line in `src/viewer/registry.ts` (re-read it right before
  editing; others edit it too). If a shared helper is missing something, extend it in your own folder.

## Seeing your work (mandatory)
The dev server already runs on port 5188 (never start or stop one). Register your asset in `src/viewer/registry.ts`, then

    node tools/shot.mjs <asset> shots/<asset>/<name> --sheet "az=35,el=12,dist=3,ty=0.5,elev=38" "az=200,el=5,dist=1,elev=8"

`az` 0 looks at the front (-Z), 90 at the right side; `elev` is sun elevation (38 afternoon, 8 golden hour, -60 moonlight);
`heading` turns the asset relative to the sun. The shadow dither you see is resolved by TAA in the real app; ignore it.
Then **look at the PNG with the Read tool** and compare with what a photograph of the real thing looks like. Name the three
most artificial things, fix them, re-shoot. At least four such rounds, including extreme close-ups at the distance the
player will see. Do not judge from source code. Keep each run short (4 views or fewer at a time).
`npx tsc --noEmit` must be clean for your files. Do not run git, builds, or package installs.

## Report back (short)
Exports and signatures, anchors/colliders, triangle + draw-call + material count, what you verified in images, and what still
looks weakest, honestly.

`noise3(p)` is the fine 96³ table; `noise3c(p)` is the same field in 64³ and cheaper: use it for broad work (wind, clouds, haze, grass, terrain, trees).
