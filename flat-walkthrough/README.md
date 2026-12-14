# Sukoon Stay — Flat 303 walkthrough film (three.js)

A cinematic 16:9 walkthrough of the flat. The rooms are rebuilt in three.js from the reference photos.

**Film:** `out/sukoon-stay-walkthrough.mp4` (1920×1080, 30 fps)

## Shots
Entrance (the grill doors open) → living room reveal → reading shelf (shallow depth of field) → living room, wide → mural wall → through the beaded curtain into the dining area → kitchen → bedroom → arched LED mirror → second bedroom → bathroom → balcony at night → Sukoon Stay end card.

## How it's made
- `src/scene.js` builds the architecture, furniture and lights. Every room is a "set".
- `src/textures.js` generates the procedural textures: wood-vinyl floor, wood slats, tufted leather, marble, fabrics, tablecloths, city lights.
- `assets/` holds two crops from the photos: the mural and the Sukoon Stay sign.
- Lighting: tube lights as rect-area lights, soft shadow spotlights, a warm lamp, the LED arch, window daylight, and an image-based fill.
- Post-processing: ground-truth ambient occlusion (GTAO), bloom, depth of field on the detail shot, and a filmic grade (warm highlights, vignette, grain, slight chromatic aberration).
- `src/shots.js` holds the camera choreography: slow eased dollies with a subtle steadicam float.

## Re-render
```bash
npm install                     # three.js
node render.mjs 4 1920 1080     # 4 parallel headless-Chromium workers -> out/parts/*.mp4
node assemble.mjs               # join chunks + 1 s dissolves -> out/sukoon-stay-walkthrough.mp4
node stills.mjs <dir> 960 540   # quick preview stills of every shot
```
Playwright and Chromium must be installed. `render.mjs` can resume: chunks that are already rendered are skipped.
