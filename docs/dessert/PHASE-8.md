# Dessert: Phase 8, realism (step 1 of 6: sky, sky light and haze)

Phase 8 turns the finished, validated village (Phases 0-7) towards photographic realism, one step at a time, in the order agreed:
1. **sky, sky light and haze** (this step);
2. tone mapping and colour grade;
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

## Next: step 2

The next step is tone mapping and colour grade. That means testing AgX against the current ACES curve at the new sky's exposure, then warm highlights, slightly teal shadows, a gentle contrast curve and a vignette.
