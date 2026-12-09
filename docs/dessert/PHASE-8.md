# Dessert: Phase 8, realism (steps 1-3 of 6: sky, sky light and haze; tone curve and colour grade; sand)

Phase 8 turns the finished, validated village (Phases 0-7) towards photographic realism, one step at a time, in the order agreed:
1. **sky, sky light and haze** (done);
2. **tone mapping and colour grade** (done);
3. sand: ripples, detail texture and wind drifts;
4. mud and wet ground round the wells, and damp mud-brick bases;
5. dust in the air, height fog and light shafts;
6. wind animation and signs of life, then a dust-storm mode.

Nothing is moved, resized or removed: every step changes only how the village is lit and drawn. The Phase 5 geometry fingerprint and the Phase 7 audit still pass.

![Before and after](previews/phase8-sky-before-after.jpg)

## What was wrong

The sky was one flat cream colour (`0xece3d3`, the colour of the drawings' paper), the same value as the sand and the walls. With no haze, nothing separated near from far, and nothing marked where the desert ends. Shade was only a darker beige, because the only fill light was a warm hemisphere light.

## What step 1 does (`src/world/dessert/sky.js`)

- **A physical sky.**
  - It uses three.js's atmospheric-scattering sky (`Sky.js`: the Preetham model, Rayleigh and Mie scattering), set for dusty desert air: deep blue overhead, paler and warmer towards the horizon, a bright glow round the sun, and thin, sparse, high cloud.
  - Its sun is the map's sun (`look.js` LIGHT: from the north-east, 52° up), so the glow in the sky, the light on the walls and the shadows all agree. A test checks this.
- **Light from the sky.**
  - The sky is drawn once into a cube at load: the background, plus a blurred copy that becomes `scene.environment`, the light every material takes from the sky.
  - Shade now turns cool blue-grey under the open sky while sunlit walls stay warm. That warm-light, cool-shade split is the signature of real desert light.
  - The warm hemisphere fill is turned down (1.15 → 0.45) to make room. The sky light is set at 0.45, so the walls keep their Phase 6 warmth.
- **Haze that melts into the sky.**
  - Exponential fog (`FogExp2`) in a dusty beige (`0xe3d4ba`).
  - The sky has a band of exactly that colour at the horizon and below it, so the desert floor fades seamlessly into the sky. It does not stop at an edge.
  - The colours match to the pixel: three.js mixes fog in after tone mapping, as a plain screen colour. So the sky shader does its own tone mapping (the game's own ACES filmic curve) and its haze band in screen colours, and the cube is stored as sRGB so it is not tone mapped twice. Rendered, the horizon reads (227, 212, 186), which is `0xe3d4ba` exactly.
  - The density (0.0055) leaves the village clear and buries the floor's far edge:

    | Distance | Haze |
    |---|---|
    | 30 m (across the village) | 3% |
    | 90 m (from the plane) | 22% |
    | 400 m | over 99% |

| | |
|---|---|
| ![Overhead](previews/phase8-sky-overhead.jpg) | ![The horizon from the edge](previews/phase8-horizon.jpg) |
| Overhead: blue sky, high thin cloud | The edge: the desert melts into the haze band |
| ![Aerial](previews/phase8-aerial-haze.jpg) | ![In the game](previews/phase8-in-game.jpg) |
| From 70 m out: aerial haze | In the game |

### Cost

- The sky is drawn once, when the map loads: one 512² cube and its blur. It adds nothing per frame except the background and the per-pixel sky light.
- In the software renderer used for checks, the game's frame went from about 530 to 590 ms (+10%). On a real GPU the cost is negligible.
- The draw calls do not change.

## Changes outside the new file

| File | Change |
|---|---|
| `src/main.js` | Applies the sky on the Dessert only, after its daylight (`applyDessertSky`). |
| `src/fx/particles.js` | The particle shader (smoke, dust, blasts) handled only linear fog. It now handles the exponential haze too. It had never met fog before, and without this fix it failed to compile on the Dessert. |
| `tools/dessert/preview.html` | Uses the sky. Haze applies only for a perspective camera (the orthographic presentation views look from far off). `&sky=0` shows the Phase 7 backdrop for comparison. The desert floor is now 3 km across, like the game's. |

Note for the preview tool: its ambient-occlusion pass darkens the distant floor at grazing angles. Use `&ao=0` for horizon shots. The game excludes its floor from ambient occlusion (`userData.noAO`), so this does not happen in play.

## Tuning (`SKY` in sky.js)

| Setting | Value | What it does |
|---|---|---|
| turbidity / rayleigh / mieCoefficient / mieDirectionalG | 4.2 / 2.4 / 0.005 / 0.84 | The air: the blue overhead, the whiteness near the horizon, the glow round the sun. |
| exposure | 0.3 | The sky's own brightness. |
| clouds | coverage 0.3, density 0.32 | Thin high cloud. |
| haze | `0xe3d4ba`, density 0.0055, band to sin 0.16 (about 9° up) | The fog and the horizon band. |
| environment / fill | 0.45 / 0.45 | The light from the sky, and the warm fill turned down to make room. |

## Checks

- `npm test`: all tests pass, including 4 new ones in `tests/dessert-sky.test.mjs`:
  - the sky shader's ending;
  - the haze band and the fog are one colour;
  - the sky's sun is the map's sun;
  - the haze distances;
  - the game wiring.
- The Phase 5 geometry fingerprint and the Phase 7 audit are unchanged.
- In the game, the Dessert loads, deploys and walks with no page errors or shader errors.

## Step 2: tone curve and colour grade (`src/world/dessert/grade.js`)

![Step 1 and step 2](previews/phase8-grade-before-after.jpg)

### One curve and one grade, everywhere

The game draws in three ways, depending on the graphics setting:
- High draws through post-processing: the scene goes into a buffer of light and is tone mapped in an output pass.
- Low without antialiasing also uses an output pass.
- Medium, and Low with antialiasing, draw straight to the screen: each material tone maps itself.

A colour grade done as an extra full-screen pass would cost every frame on phones, and would miss the straight-to-screen path. So the curve and the grade are written as one function and installed as three.js's **CustomToneMapping**. It runs wherever three.js tone maps: in every material, in the background (the sky), and in the output pass. The whole picture, sky included, gets the same curve and grade on every setting, at no extra cost. The vignette is a CSS overlay above the canvas, below the HUD, so it costs no GPU time.

### The curve: ACES, after trying AgX

![The curves compared](previews/phase8-curves.jpg)

- **AgX** is the more neutral curve, with less hue shift in bright light. On this village, though, it greys the sand and the plaster: the warmth that makes it a desert is the first thing it takes away.
- **ACES filmic** (the game's curve) keeps the warm sand and gives the shade depth. It is kept, with an exposure of 0.88. Just under 1 keeps the sunlit plaster off the curve's shoulder, where ACES bleaches it white.

### The grade (`GRADE` in grade.js), in screen values after the curve

| Setting | Value | Effect |
|---|---|---|
| contrast | 0.22 | A gentle S-curve round mid grey: deeper shade, brighter sun. |
| saturation | 1.14 | A little more colour in the sand, wood and cloth. |
| shadows | (−0.020, +0.004, +0.024) | Dark tones lean teal: cool shade under the open sky. |
| highlights | (+0.030, +0.012, −0.026) | Bright tones lean warm: sunlight. |
| lift | 0.012 | The black point raised a touch: dusty air never lets shade go fully black. |
| vignette | 32% at the corners, from 62% out | The eye is held in the middle of the frame. |

`&grade=0` in the preview shows plain ACES (step 1), and `&curve=agx` the other curve.

### The sky and haze, reworked for the grade

In step 1 the sky was stored as finished screen colours. That was right for drawing straight to the screen, but on High the output pass would have tone mapped it a second time. Now:
- **The sky is stored as light** (a half-float cube), and is graded on screen like everything else.
- **The horizon band** is one light, `hazeLight`: the light the grade turns into the haze's screen colour (`0xe3d4ba`). It is found by inverting the grade (`lightFor`).
- **The fog** is given in whichever form the render path needs:
  - as that light, when an output pass grades the frame (High);
  - as the screen colour itself, when the game draws straight to the screen (three.js mixes fog in after tone mapping there).

  Either way the far desert and the horizon end as the same pixel. Measured: (227, 212, 186) on both, which is `0xe3d4ba`.
- **The sun's disc is clamped** at 64 in the cube. The physical sky makes it so bright that a half-float cube overflows to infinity, and blurring that into the sky light turned every surface black.
- **The sky light** was rebalanced for the cube now holding light rather than screen colours: environment 0.45 → 0.2.

![In the game: Low (left) and High (right)](previews/phase8-grade-in-game.jpg)

In the game, Low (drawing straight to the screen) and High (post-processing, ambient occlusion) give the same picture.

### Checks (step 2)

- `npm test`: 140 tests pass, including:
  - `tests/dessert-grade.test.mjs` (5 tests): the GLSL; plain ACES equals three.js's ACES; the grade's behaviour (black lifted and teal, white held, cool shadows, warm highlights, more contrast and colour); the inversion; installing it on the Dessert only;
  - the sky tests, updated: the sky stored as light, the sun disc clamped, the band graded to exactly the haze colour.
- In the game: Low deploys and walks with no page errors; High renders with no errors.

## Step 3: sand (`src/world/dessert/sand.js`)

Nothing moved or was reshaped. No building, lane, space or well changed. The phase 5 geometry fingerprint still holds for every phase 1-7 mesh, and the audit still passes.

Step 3 changes how the ground and the things standing on it are drawn. It adds one mesh: loose sand against the walls.

### What it does

- **Wind ripples** on open ground:
  - The crests run across the prevailing wind. Each ripple has a gentle windward slope and a steeper leeward one.
  - A second, finer set runs a little across the first, where the wind veered.
  - Two noises bend the crests, and the ripples come in patches about 7 m across.
  - Ripples start 1 m from walls and wells and are full from 2.6 m: the drifts and the dust are there instead. The ground carries a `sandOpen` attribute for this, worked out from the footprints.
  - They fade out where a ripple would be finer than a pixel, so they never shimmer, and beyond 45 m.
  - They are drawn as shading (a normal perturbation), not geometry, and the crests are a touch paler.
- **No repeat:**
  - The sand texture tiled every 4 m. A second copy, turned 30 degrees and scaled, is now mixed in by a slow noise.
  - Fine grain comes from a third, smaller copy, applied as a ratio to its own average, so it adds grain but no colour.
  - Broad warm/cool variation runs over tens of metres.
  - The lanes get the same treatment, except their second copy is only slid and stretched along the lane, never turned or mirrored. This keeps the worn tracks running along the lane; the lane texture is clamped across its width, so mirroring smeared its edge.
- **Glints:**
  - About 8% of 2.5 cm "grains" each have a tilted facet that flashes when it reflects the sun towards you.
  - Glints appear only where the sun reaches: they are scaled by the direct light, shadow included.
  - They show only within 16 m, and fade where a grain is smaller than a pixel.
- **Drifts** (`TERRAIN > TERRAIN_DRIFTS`, one mesh, `userData.ghost`, so you walk through loose sand):
  - Sand piles against every wall that faces into the wind. The profile is concave, like a fillet: up to 0.3 m high at the wall, about a metre out.
  - Drifts heap up to 0.5 m where a wall runs into its neighbour (a concave corner) and taper at free ends.
  - They are smoothed, and stay clear of doorways.
  - A drift is pulled back short of any other building, well or stall, and of the edge.
  - Drifts use the ground's own material, a little paler (fresh sand). They receive shadows but do not cast them.
- **Sand on everything else:** walls, roofs, wood, stone, wells, trunks and poles (any rough, opaque, non-metal material; not glass, cloth, leaves or water).
  - A sand line runs round every foot. It is uneven, from a few centimetres to a hand's height above the ground, found from a 256 x 256 height texture of the ground.
  - A dusting lies on everything that faces up: sills, steps, ledges, crate tops and well rims.
  - Roofs get a lighter dusting (0.16 against 0.5) so they keep phase 6's patchy look.
  - The materials are shared, so a rebuilt building keeps its sand.

### The wind

The prevailing wind blows from the north-north-east (bearing 30 degrees), close to the sun's bearing (50). This is an estimate: the drawings do not show the wind.

I tried a north-west wind first. Its crests ran almost parallel to the sunlight and barely showed (`phase8-sand-wind.jpg`). With the wind near the sun's bearing, the ripples' faces turn towards and away from the light.

The windward walls are therefore those facing north and east.

### Tuning (`SAND` in sand.js)

All values are estimates (design choices), not measured from the drawings:

| | |
|---|---|
| `wind.from` | 30 degrees |
| `ripple` | wavelength 0.38 m, height 0.04 m, warp 0.55, patch 0.14 /m, fades by 45 m |
| `tiling` | turn 30 degrees; broad variation 0.035 /m at 0.32; grain 1.7 /m at 0.7 (half on the lanes) |
| `glint` | 40 cells /m, 8% glint, strength 8, within 16 m |
| `drift` | height 0.3 m, reach 0.95 m, corners x1.5, rows every 0.33 m; walls at least 0.15 into the wind |
| `dust` | faces steeper than 0.55 up, foot line 0.15 m, amount 0.5 (roofs 0.16), colour (0.86, 0.75, 0.55) |
| `open` | ripples from 1.0 m, full from 2.6 m |

`buildDessert(scene, { sand: false })` (in the preview: `&sand=0`) builds without step 3, for comparison.

### Cost

Overview: 1282 draw calls, 615 k triangles before; 1284 and 626 k after. In the street: 742 and 472 k before; 744 and 484 k after. The drifts are 5.8 k triangles, and step 3 adds one 64 KB texture.

The village stays under the phase 7 budget of 320 k triangles in a plain frame.

The shading adds a few texture reads and noise lookups to the ground, lanes and dusted materials. It needs no extra pass and no new render target.

Building the village takes about 0.25 s more (the drifts, the open-ground attribute and the height texture).

In the software renderer used for these checks, going from Deploy to the first frame took 31.7 s against 25.4 s without the sand. Most of the difference is compiling the new shader variants, which takes a fraction of a second on a real GPU.

### Checks (step 3)

- `npm test`: 144 tests pass.
  - New: `tests/dessert-sand.test.mjs` (4 tests):
    - ripples only on open ground; the hooks every shader edit needs are present in three's shaders; no repeat on the ground and lanes; glints;
    - drifts: windward walls only, at most 3 cm into their own wall, never into another building, clear of doorways, heaped in corners, facing up;
    - the sand line and dusting on walls, roofs, wood, wells and trees, but not on glass, cloth or water; less on roofs; the height texture matches the ground; a rebuilt building keeps its sand;
    - `sand: false` gives the phase 7 village.
  - `tests/dessert-look.test.mjs`: the phase 5 fingerprint now skips meshes marked `userData.phase === 8`. They are additions, and nothing old changed.
- The audit passes unchanged.
- Previews (`docs/dessert/previews/`), each before and after:
  - `phase8-sand-drifts.jpg`: drifts in a corner and at a doorway;
  - `phase8-sand-ripples.jpg`: open ground;
  - `phase8-sand-top.jpg`: lanes and drifts from above;
  - `phase8-sand-in-game.jpg`.
- In the game: Low deploys and walks with no page errors; High renders with no page errors.

## Next: step 4

Step 4 adds mud and wet ground:
- dark, damp ground round the two wells, with puddle sheen and spilled-water stains;
- damp mud-brick bases, darker at the foot of the walls;
- mud tracks where the lanes meet the wells.
