# Dessert: Phase 8, realism (steps 1-4 of 6: sky, sky light and haze; tone curve and colour grade; sand; mud and wet ground)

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

## Step 4: mud and wet ground (`src/world/dessert/mud.js`)

Nothing moved or changed shape, and no mesh was added: the mesh count is the same with and without the mud. Step 4 only changes how surfaces are drawn, from one **wetness map** of the village: a 512 x 512 texture, 0.14 m per texel.

### What it does

- **Round each well**, where water is drawn and spilled:
  - Dark, wet sand runs beyond the paving, out to about 2.7 m from the well's centre. Its edge is ragged.
  - Five tongues of spilled water reach further, to 4.6 m, each well in its own directions.
  - Wet sand is darker and browner (x 0.5, 0.44, 0.38) and less rough (0.68 instead of 0.97). Its relief is partly smoothed out, and it has no ripples and no glints: step 3's shader leaves a `sandWetK` hook for this.
  - Shallow puddles stand in scattered patches of the wettest ground. They are flat, smooth (roughness 0.12) and dark, so they mirror the sky and catch the sun.
- **The ground marks** (the wells' beds of packed earth, and the worn patches and tracks in the market and courts) are transparent layers over the sand. They get wet and darker where the ground under them is, and the beds next to the wells are darker still.
- **Mud tracks:**
  - Where a lane comes within 3.5 m of a well, two worn wet tracks run along it, 0.42 m either side of its middle.
  - The tracks fade over 10 m from the well, and the lane between them is damp.
  - In this village that is the well path and the perimeter path at the south-east well, and Lane 4 at the south-west well.
- **Damp at the foot of things** (every material step 3 dusts):
  - A darker band runs up the foot of every wall, well, crate and post. It is uneven, about 0.2 to 0.6 m high, with a pale tide mark of dried salts along its top.
  - Near the wells it reaches higher and is darker, and the wells' stones and paving are wet-dark.
  - It is strongest on mud-brick (0.6, which wicks water up), then plaster and wood (0.3), then the coursed sandstone (0.15). Roofs get none.
  - The damp is drawn over step 3's sand line, so wet sand reads darker too.

### Also changed in step 3's code

The rule for which materials take sand now accepts plain double-sided surfaces when they are very rough. Before, the well's mortar, the lids and some trim were left untouched, and so were their stones, which looked pale next to wet ground. Cloth is now excluded by name instead (`skip`).

Step 3's tests now accept the extended shader cache keys (`dessert-sand-mud`, `dessert-dust-damp`).

### Tuning (`MUD` in mud.js)

All values are estimates (design choices), not measured from the drawings:

| | |
|---|---|
| `well` | wet to 2.7 m, tongues to 4.6 m (5 per well), puddles where wetness > 0.7 |
| `tracks` | within 3.5 m of a well, 10 m long, 0.42 m either side, 0.32 m wide, lane damp 0.35 between |
| `wet` | tint (0.5, 0.44, 0.38), puddle albedo x 0.35, roughness 0.68 wet / 0.12 puddle |
| `damp` | 0.42 m band (x 0.45-1.35 by noise, x up to 1.8 by wells); mud-brick 0.6, walls 0.3, stone 0.15; darken x 0.7; salt 0.12 |

`buildDessert(scene, { mud: false })` builds without step 4, for comparison; in the preview, add `&mud=0`.

### Checks (step 4)

- `npm test`: 148 tests pass. New: `tests/dessert-mud.test.mjs` (4 tests):
  - soaked just past each well's paving, with tongues and dry ground between them at 3.6 m, and dry ground away from the wells;
  - wet tracks along the well path, beside a damper middle, and dry again past the tracks' length;
  - the texture matches the wetness function and is wet only round the wells;
  - the shaders: wet ground and lanes with puddles and smoother wet; the damp band on every dusted material, most on mud-brick, least on stone, none on roofs; the ground marks patched; no mesh added.
- The audit and the phase 5 fingerprint still pass.
- Previews (`docs/dessert/previews/`), each before (step 3) and after:
  - `phase8-mud-well.jpg`: the south-east well, the wall beside it damp;
  - `phase8-mud-puddles.jpg`: the south-west well's puddles;
  - `phase8-mud-top.jpg`: the wet ground, the spilled tongues and the mud tracks from above.
- In the game:
  - Low deploys and walks with no page errors; High renders with no page errors (about 1.1 s a frame in the software renderer).
  - `phase8-mud-in-game.jpg` shows both.

### Cost (step 4)

- Draw calls and triangles are unchanged (overview 1284 and 626 k; by the south-east well 699 and 467 k). Step 4 adds one 256 KB texture, the wetness map.
- The shaders gain a few texture reads and noise lookups on the ground, lanes and dusted materials, with no extra pass.
- Building the wetness map takes a moment on the CPU: only the texels near the wells are worked out.
- In the software renderer, going from Deploy to the first frame took 35.0 s, against 31.7 s with step 3 alone. The extra time is shader compilation.

## Step 5: the air (`src/world/dessert/air.js`)

Nothing in the village moved, changed shape or changed its look. Step 5 adds only what hangs in the air between things. It has three parts.

### What it does

- **Ground fog.** A thin haze lies low:
  - It is thickest at the ground and thins by e every 0.9 m of height, so it is clear at roof height.
  - Below the site's base it is capped, so the desert floor round the village lies under a pale sheet, while the lanes and low ground hold a little.
  - It is uneven across the ground (pools x 0.55 to 1.45), as if it had settled.
  - It is added to three.js's own fog code, so every material in every graphics setting gets it, with step 1's haze. It costs six density samples per pixel along the view ray and no extra pass.
- **Dust motes.** Fine dust drifts on the wind (step 3's wind, from the NNE) round wherever you are:
  - One draw of 2,600 points (`TERRAIN > AIR_DUST`) wraps round the camera in a 26 x 7 x 26 m box, so there is always dust near you and never an edge.
  - Each mote wanders a little on its own way.
  - The motes are faint in shade and bright when you look towards the sun (light scattered forwards). They fade out closer than 0.4 m and beyond about 10 m.
  - The dust is seen only: it is not solid, casts no shadow, is not picked and is not darkened by the ambient occlusion.
- **Light shafts** (High only). A post pass runs after the ambient occlusion:
  - Along each view ray (up to 42 m, 28 steps, with a dithered start so the steps don't band), it reads the sun's shadow map.
  - It adds the light the dusty air scatters towards you where the sun reaches the air, and none where a building shades it. It is denser where the ground fog is.
  - The result is a warm glow round the sun's side of the view that stops at shaded walls, while the air in shaded lanes stays darker.
  - With the sun at 52 degrees there are no hard beams at street level. The light shows as sunlit haze over the roofs and down lit lanes, against the clear air in shaded ones.
  - The pass follows the ambient occlusion: it is on when that is on, it uses that pass's depth, and the Low setting doesn't run it.

### Tuning (`AIR` in air.js)

All values are estimates (design choices), not measured from the drawings:

| | |
|---|---|
| `fog` | 0.011 per m at the base, thins by e per 0.9 m, capped at x 9 below the base, pools +-45 % |
| `dust` | 2,600 motes, 26 x 7 x 26 m box round the camera, 7 mm, drifting 0.55 m/s on the wind; shade 0.12, sun 1.0 (forward scattering), opacity 0.55 |
| `shafts` | 28 steps, to 42 m, strength 0.1, forward scattering g 0.55, warm white |

`buildDessert(scene, { air: false })` builds without the dust. In the preview, add `&air=0` for no fog, dust or shafts, or `&shafts=<k>` to scale the shafts while tuning.

### Checks (step 5)

- `npm test`: 152 tests pass. New: `tests/dessert-air.test.mjs` (4 tests):
  - the fog code is in three.js's chunks once; the density thins with height, is capped below the base and is clear at roof height;
  - the dust is one seen-only Points object, wrapped round the camera, not picked; with `air: false` there is none; no mesh is added;
  - the shafts pass reads the shadow map along the ray, dithered, denser in the fog;
  - in the game, the fog is in before the village compiles, and the shafts run right after the ambient occlusion and only with it.
- The shafts were checked by drawing their sunlit share of each ray: the shadows of walls and battlements show in it.
- Previews (`docs/dessert/previews/`), each before (step 4) and after:
  - `phase8-air-edge.jpg`: the ground fog on the desert floor at the village's edge;
  - `phase8-air-roofs.jpg`: over the roofs towards the sun, sunlit haze;
  - `phase8-air-lane.jpg`: down Lane 1;
  - `phase8-air-sun.jpg`: from the central open ground towards the sun, with dust motes.
- In the game:
  - Low deploys and walks with no page errors (Deploy to first frame 34.6 s in the software renderer, against 35.0 s at step 4: within run-to-run noise).
  - High renders with no page errors at about 1.0 to 1.7 s a frame in the software renderer (about 1.1 s at step 4). The shafts' 28 shadow reads a pixel are the cost.
  - `phase8-air-in-game.jpg` shows both.

### Cost (step 5)

- The overview: 1285 draw calls with the air, 1284 without. The dust is the one draw; triangles are unchanged (626 k), and no texture is added.
- The ground fog adds six density samples a pixel to every fogged material, with no pass.
- The shafts are one full-screen pass on High only, with 28 shadow-map reads a pixel.
- Building the village takes no extra time: the dust's 2,600 seeds are made once.

## Step 6: wind and life (`src/world/dessert/wind.js`)

Nothing was moved, reshaped at rest or added to what is solid. Step 6 makes the village move, adds sand blowing along the ground and birds in the sky, and adds a dust-storm weather.

### The wind

There is one wind for the whole village: step 3's, from the NNE. It blows steadily, with gusts that roll across the village downwind, so neighbouring trees don't all move in step.

What it moves:
- **Palms** bend from the foot. The bend grows with the cube of the height, so the trunk is stiff low down and bends near the top (about 0.22 m at the crown, more in gusts). The crown goes with the trunk's top. The fronds thrash, most at their tips; the dead fronds and the dates move a little.
- **Broad trees** sway less (0.1 m at the top). Their leaves shiver.
- **Bushes, agaves, shrubs and grass** (the plants, the edge's dry plants, the courts' shrubs and potted plant, the tufts under the trees) tremble and bend, more the higher they are, rooted at the foot. Each plant has its own rhythm.
- **The market's cloths** billow in slow waves, most in the middle (still along the frame). Their scalloped valances flap at the hem (8 cm).
- **The two cloth awnings** lift at their free, lower edge.
- **The wires** swing, still at the insulators and most at mid-span (7 cm).

How it works:
- It all runs on the graphics card. Each of those meshes carries, per corner, how far that corner moves: `windA` = bend, flutter, phase, wave size.
- Each one draws with a moving copy of its material. The copy runs everything the earlier steps put in the material first (the sand line, dust and damp), so nothing is lost.
- Their shadows move with them (a moving depth material).
- Bullets and walking still use the shapes at rest. The trunks are the only solid things that move, and below head height they move under 2 cm on a clear day (tested); in the storm that is under 5 cm.
- The leaves, fronds, cloth and wires that move are all seen-only.

### Life

- **Blowing sand** (`TERRAIN > SAND_STREAKS`, `SAND_GRAINS`):
  - Streaks of sand run along the open ground downwind, in long winding streams that come and go with the gusts.
  - Grains hop along the same streams, a hop every half second or so.
  - Both follow you (a 36 m sheet draped on the ground, 2,200 grains in a 22 m box) and lie only on open ground, from a small map of the site: the ground's height, and whether a spot is inside the edge and off the buildings.
- **Birds** (`TERRAIN > BIRDS`): six kites circle high over the village (17 to 30 m up, on circles 9 to 24 m wide):
  - some fly clockwise, some the other way;
  - they flap a while, then glide, banked into the turn;
  - one mesh, moved on the graphics card.

### The dust storm (Settings > Dessert weather: Clear / Dust storm)

The same village in a dust storm. The game reloads to apply it. Everything the earlier steps set up takes the weather (`weatherFor('storm')`):
- **The haze** (step 1's sky and fog): brown, five times as thick (the far end of a lane is lost), and reaching most of the way up the sky, so the sky is a brown-grey glare.
- **The ground fog** (step 5): four times as thick and three times as deep.
- **The light:** the sun dimmed to about a third and warmer, the sky's fill light doubled, shadows softer.
- **The dust** (step 5): 9,000 motes, finer and duller, driven at 5.5 m/s.
- **The wind:** 2.6 times as strong. The sand runs in denser streaks and grains hop up to 0.9 m. There are no birds.

In the preview, add `&weather=storm`.

### Tuning (`WIND` and `WEATHER` in wind.js)

All values are estimates (design choices), not measured from the drawings:

| | |
|---|---|
| `trees` | palm 0.22 m at the crown, broad tree 0.1 m (bend ~ height cubed); frond tips 0.1 m, leaves 0.025 m, dates 0.012 m |
| `plants` | bend 0.04 m, flutter 0.035 m, per 0.5 m of height |
| `cloth` | billow 0.035 m, valance hem 0.08 m, awning edge 0.06 m |
| `wires` | 0.07 m at mid-span |
| gusts | +-28 %, rolling downwind (about 70 m between gusts, every ~11 s), slowly swelling and easing (+-35 %) |
| `streaks` | 36 m sheet (1 m cells), 0.06 m above the ground, opacity 0.18, 3.2 m/s |
| `grains` | 2,200 in 22 m, hops to 0.22 m, 3.2 m/s |
| `birds` | 6, 17 to 30 m up, 9 to 24 m circles, 6.5 m/s, 0.95 m wingspan |
| `storm` | wind x 2.6; haze 0.03 (from 0.0055), to 1.3 of the sky; ground fog 0.045 per m, 2.6 m deep; sun 1.0 (from 2.7), warmer; fill 0.9; shadow softness 8; dust 9,000; streak opacity 0.5; grains 6,500, hops to 0.9 m; no birds |

`buildDessert(scene, { wind: false })` builds the village still (nothing moves, no blowing sand, no birds). In the preview:
- `&wind=0` builds it still;
- `&t=<s>` fixes the wind's clock;
- `&frames=<n>&dt=<s>` draws n frames, dt apart (for the clips).

### Also changed

- **Settings:** a new **Dessert weather** choice, saved as `settings.weather`, default `clear`. The Dessert's description no longer says "terrain so far".
- **Tests changed:**
  - `tests/dessert-optimise.test.mjs`: the material budget now counts a material and its moving copy once (the copies are a program variant each, at most 12, counted apart).
  - `tests/dessert-sky.test.mjs` and `tests/dessert-air.test.mjs`: the game's calls now pass the weather.

### Checks (step 6)

- `npm test`: 158 tests pass. New: `tests/dessert-wind.test.mjs` (6 tests):
  - only the trees, plants, stall cloths, the two cloth awnings and the wires move, each with a weight per corner and a moving shadow;
  - nothing solid moves within reach (a trunk moves under 2 cm below 2.2 m); a palm's crown goes with its trunk's top; its fronds are still at the crown and flutter at the tips; the wires are fixed at the insulators; the cloth is fixed at the frame; the plants are rooted;
  - the moving materials keep the earlier steps' shader changes, and the shadows use the same motion;
  - the blowing sand and the birds are seen only, not picked, and stay round you; the sand lies on the market square, not inside a building or past the edge; with `wind: false` nothing moves and nothing solid is added;
  - the storm: stronger wind, thicker fog and haze, a dim sun, soft shadows, no birds; the clear day is exactly as before;
  - wired into the game and Settings.
- Previews (`docs/dessert/previews/`):
  - `phase8-wind-palm.jpg`: a palm still and in the wind;
  - `phase8-wind-market.gif`: the market over 2.4 s (palms, cloths, valances, wires; a kite crosses);
  - `phase8-wind-birds.jpg`: the kites overhead;
  - `phase8-wind-storm-market.jpg` and `phase8-wind-storm-roofs.jpg`: clear and dust storm.
- In the game (software renderer), with no page errors in any of these runs:
  - clear on Low: deploys and walks, Deploy to first frame 31.3 s (34.6 s at step 5: within run-to-run noise);
  - clear on High: about 1.1 to 1.9 s a frame (1.0 to 1.7 s at step 5);
  - storm on High: about 1.1 to 3.4 s a frame. The first frames compile the storm's shaders, and in the software renderer the extra dust and grains fill more of the screen.
  - storm on Low: deploys and walks, 33.0 s.
  - `phase8-wind-in-game.jpg` shows High clear and High storm.

### Cost (step 6)

- The overview: 1289 draw calls with the wind, 1285 without. The extra draws are the streaks, the grains and the birds; the moving meshes draw as before. Triangles: 629 k against 626 k (the streak sheet 2.6 k, the birds 0.1 k).
- One small texture is added: the open-ground map, 128 x 128.
- The moving materials are program variants of their own materials. There are 9 of them, plus one shared moving depth material for the shadows.
- The motion is a few instructions per corner of what moves, on the graphics card, with nothing on the CPU per frame. The streaks cost a few noise lookups per pixel of the open ground near you.
- The storm costs more on the graphics card: 9,000 dust motes and 6,500 grains, against 2,600 and 2,200.

## Phase 8: done

All six steps of the realism roadmap are in: sky and haze, tone and grade, sand, mud and wet ground, the air, and the wind, life and weather.
