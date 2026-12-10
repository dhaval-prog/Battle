# Dessert: changes after phase 8

A list of changes the user asked for after phase 8. Values marked *(est.)* are design choices, not taken from the drawings.

## 1. The Desert Town map is removed

- `src/world/town.js` is deleted.
- Its choice in Settings > Map is gone, along with every branch for it in `src/main.js` (bounds, spawns, enemy homes, loot, the plane's run).
- A saved `map: 'town'` falls back to the room (`src/settings.js`).

## 2 and 4. The dust storm and the wind are removed from the Dessert

- `src/world/dessert/wind.js` and its tests are deleted. That removes:
  - the swaying trees, plants, cloths and wires;
  - the blowing sand;
  - the Dessert weather setting (a saved `weather` is dropped);
  - the storm.
- The kites stay, in `src/world/dessert/birds.js`.
- Step 3's ripples (still, shading only) and step 5's dust motes are kept. They are not wind effects.

## 3. Warm late-afternoon light (clear weather)

The brief was "ENVIRONMENT LIGHTING TRANSFORMATION – WARM DESERT AFTERNOON". The change is lighting, sky, atmosphere and grade only: no geometry and no textures change. The camera and field of view are unchanged.

| | before (midday) | now (about 4:30 pm) *(est.)* |
|---|---|---|
| sun (`LIGHT.sun`, look.js) | from 50° (NE), 52° up, 0xfff0d6, 2.7 | from 245° (WSW), 27° up, pale gold 0xffe6c2, 3.2 |
| sky fill (`LIGHT.sky`) | 0xfdf3e2 / 0xb99c72, 1.15 | 0xf8e9d0 / 0xb4905f (warmer bounce), 1.2 |
| shadows | radius 3 | radius 4.5: long and soft-edged, but visible |
| sky (`SKY`, sky.js) | turbidity 4.2, rayleigh 2.4 (blue) | turbidity 9, rayleigh 0.85: pale and hazy, no dark blue |
| clouds | coverage 0.3, density 0.32 | 0.14, 0.16 (very faint) |
| haze | 0xe3d4ba, 0.0055, up to 0.16 of the sky | warm cream 0xebe2c4, 0.0058, up to 0.85 of the sky (the distance goes lighter, softer and less saturated) |
| sky light / fill | 0.2 / 0.45 | 0.15 / 0.55 (warmer shade, less cool light from the sky) |
| grade (`GRADE`, grade.js) | saturation 1.14, contrast 0.22, teal shadows, vignette 0.32 | saturation 0.97 (muted, no orange filter), contrast 0.17, neutral-to-warm shadows, cream highlights, lift 0.018, vignette 0.22 |
| bloom (High) | 0.5, threshold 1.4 | 0.25, threshold 1.8 on the Dessert (no glow) |
| sand ripples (sand.js) | height 0.04 m | 0.028 m |

About the table:
- **The ripple height** is the one shading value changed outside lighting. The low, grazing sun made the ripples read as hard stripes.
- **The sun's bearing** moves from the north-east to the west. A late-afternoon sun is in the west, so the shadows now fall east, not south-west as the reference drew them. This is a deliberate change for the brief.

Previews (`docs/dessert/previews/afternoon-*.jpg`, before | after):
- `afternoon-street.jpg`: the market at eye height;
- `afternoon-market.jpg`: over the market;
- `afternoon-iso.jpg`: the long shadows from above;
- `afternoon-sky.jpg`: the pale cream sky away from the sun.

## 5. Lower, more realistic movement on the Dessert

- `src/player/locomotion.js`: each map now has its own set of paces (`PACES`), chosen by `setPace(name)`. `src/main.js` sets `'dessert'` on the Dessert and `'standard'` elsewhere. The CPU soldiers use the same controller, so they move at the same paces.
- With a gun in the hands, every gait is a little slower again (`armed`).

| m/s | room (unchanged) | Dessert, empty hands *(est.)* | Dessert, gun in hands *(est.)* |
|---|---|---|---|
| walk | 1.71 | 1.40 | 1.29 |
| run (jog) | 4.2 | 3.4 | 3.13 |
| sprint | 7.6 | 5.6 | 5.15 |
| crouch | 1.7 | 1.25 | 1.15 |

- The animations slow down with the pace. Each clip's playback rate is its pace divided by the pace the clip was made for, times the gun share. The stride stays the same length and the feet don't slide.
- At the same stick input, the cadence drops by the same share as the speed: walk 0.82, run 0.81, sprint 0.74 of the room's.
- Test: `tests/locomotion.test.mjs`, "the Dessert's paces".
