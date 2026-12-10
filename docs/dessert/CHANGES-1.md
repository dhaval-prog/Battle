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

## 6. Every building can be gone into and up

A new module, `src/world/dessert/interior.js` (`interiorise(design)`, run at the end of `design()` in architecture.js), adds the insides. `buildings.js` builds them into a new `INTERIOR` component, beside each building's other components. No footprint, height or wall moved. Every value is an estimate *(est.)*.

- **Doors:** every door and gate is open. Its leaves are swung back into the room against the reveal (seen only), with the step and lintel as before.
- **Doorways between blocks:** 0.9 x 2.1 m, added wherever a block had no door of its own, until every room is reached. 20 in all. A window or slit in that stretch of the wall gives way to the doorway.
- **Roof-top blocks:** a door is added to any raised block on a roof that had none and is tall enough to walk into.
- **Upper floors:** the two-storey blocks get a 0.2 m slab at each storey (B01, B02, B03, B19, U08, U14, U19). The upper doors and balconies are now reached from inside.
- **Ways up:** every storey of every roofed room gets one, and the last goes onto the roof.
  - **A straight stair** along a wall where the room is long enough: 0.9 m wide, rises of 0.22 m or less, 0.27 m treads, a 0.75 m landing at the top, and a rail. The upper slab is cut away over the flight, leaving 2 m of headroom. 6 stairs.
  - **Otherwise a wooden ladder** up the wall, through a 0.9 x 1.0 m hatch (0.7 x 0.75 m in a room under 1.7 m), off at the top beside the hatch. The rails stand 0.9 m above the roof. They are climbed with the controller's ladder climbing (`dessert.ladders()` goes into `solids.ladders` in main.js). 52 ladders.
  - **Placement:** each way up is kept clear of the doors (1 m in front), of what stands on the roof (raised blocks, huts and the ground in front of their doors, jars, vents), and of the hole below it. Walls of its own are preferred, and walls with windows avoided.
- **Not given a way up of their own:**
  - small annexes and same-height wings whose roofs are reached from the main roof next to them: B16B store, B20, U01, U07 front and notch, U11, U22;
  - the 1.2 m shed U06;
  - U13, whose roof is filled by its raised block;
  - B19's turret above its first floor;
  - B06's raised wall.
  The ground-level rooms of all of these can still be walked into.
- **Tests:** `tests/dessert-interior.test.mjs` uses the game's own `Solids`:
  - every door and doorway can be walked through;
  - every stair can be walked up, a step at a time, to its floor or roof;
  - every ladder has its foot on the floor, an open hatch above it, a floor where it lets you off, and the wall behind it;
  - 36 of 42 buildings have a way onto the roof, and every upper floor has a way up to it.
- **Two problems the walk tests found and fixed:**
  - a 2 cm seam between the top step and the slab, which you dropped through;
  - stairs steeper than the body can climb (0.26 m rises caught the body on the riser two steps up).
- **Test and budget changes:**
  - The phase 6 "no geometry changed" check now leaves the buildings out, since they were rebuilt on purpose.
  - The triangle budget rises from 320 k to 380 k.

Previews: `docs/dessert/previews/inside-roofs.jpg` (hatches and ladders on the roofs) and `inside-ladder.jpg` (a ladder up to its hatch, inside).

## 7. Less boxy buildings

The buildings keep their footprints, heights, blocks and openings. Only their surfaces change, in `buildings.js` (`FORM`), all *(est.)*:

- **Rounded corners:** every outside corner of a block is worn round, where both of its walls stand and no other block of the building butts against it. The curve runs through the walls, parapet, coping and roof edge.
  - Each building has its own radius, 0.17 to 0.32 m, never more than its wall thickness less 5 cm.
  - The walls, parapets and copings are cut along the curve, both along the wall and through its thickness, so the corner is a true quarter circle.
  - The coping is now built like the parapet, so it follows the curve.
- **Sagging parapets and copings:** they dip by up to 6 cm here and there, like hand-laid mud, so no roof line is ruler-straight.
- **Wall faces:** they bulge by up to 6.5 cm (was 5 cm), on top of the batter they already had.

With item 6, the open doors, ladders above the roofs and roof hatches also break up the plain boxes.

Previews (`docs/dessert/previews/forms-*.jpg`, before | after): `forms-street.jpg`, `forms-market.jpg` and `forms-iso.jpg`.

Tests:
- `tests/dessert-buildings.test.mjs`: the "no two alike" signature now includes a sum of each building's vertex positions. The old signature (triangle, block and opening counts) collided once by chance.
- The triangle budget rises to 400 k.

## Checks

- `npm test`: 158 tests pass (the five new ones are in `tests/dessert-interior.test.mjs`). `npm run build` succeeds.
- In the game (software renderer), with no page errors:
  - Low: deploys and walks, Deploy to first frame 32.8 s (31.3 s before).
  - High: about 1.2 to 1.5 s a frame (1.1 to 1.9 s before).
  - `docs/dessert/previews/changes-in-game.png` shows High.
EOF
