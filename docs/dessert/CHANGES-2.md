# Dessert: changes after CHANGES-1

The dust, texture and ladder suggestions the user picked, plus a ladder setting and a Ladder button. Values marked *(est.)* are design choices, not measurements. No coordinates, footprints, lane widths or building sizes change, and nothing is removed.

## 1. Light catching the dust

`src/world/dessert/air.js`: only the dust motes' particle shader changes. There is no new draw and no new pass.

- A mote between you and the sun glows brighter and bigger (up to 2.6× its size) and gets a hot core. The air sparkles when you look towards the sun.
- The glow is `AIR.dust.glint` 4.0 *(est.)* × (view·sun)⁸.
- About 45% of the motes can glint. Each one twinkles at its own rate (`AIR.dust.twinkle` 0.7 *(est.)*), so the sparkle shimmers rather than glowing as a flat sheet.
- Before and after: `previews/dust-sunlit.jpg`.

## 2. Realistic map and building textures

### Photo-scanned CC0 textures

These are in `src/world/dessert/scans.js` and `public/textures/dessert/`.

| Material | ambientCG set | One copy covers *(est.)* |
|---|---|---|
| plaster, roofs, mud-brick houses | Plaster007 | 2.5 m (roofs 3 m) |
| mud brick under the plaster | Bricks044 | 1/1.7 of the plaster's copy |
| sandstone (fort, granary, bastion) | Bricks091 | 2.5 m |
| open sand | Ground093A | the sand's own repeat |
| lanes (packed earth) | Ground104 | 3 m, in world space |
| doors, shutters, beams | Planks039 | 1.1 m |

- **Maps and sizes:** each set has a colour, a relief (normal) and a roughness map.
  - Balanced and High load the 1024 px copies (`hi/`); Low loads 512 px copies (`lo/`).
  - Together they are 4.8 MB, well under the 15–25 MB estimated when this was suggested.
- **Colour:** the colours are tinted to the village's palette (`SCANS.sets[*].tint` *(est.)*).
  - The sandstone and earth photographs were desaturated (to 55% and 60% colour) so they stay in the warm, muted grade.
- **Loading:** a set is put on its materials only once its images have loaded. Until then the painted textures show, so there is never a black or blank wall.
- **Credit:** the sets are credited in Settings > Credits and in `SCANS.credit`.

### More painted detail and mixing by place

All of this is in shaders, with no extra draws.

- **Fallen plaster:** the plaster falls away in noise patches and shows the mud brick under it, with a darker broken edge.
  - Most of it is low down, within 1.4 m of the floor *(est.)*.
  - On the weathered mud-brick houses it falls away all over (`SCANS.fallen` *(est.)*).
  - Each wall vertex carries its height above the block's foot and below its top (`scanWall`, set in `buildings.js`).
- **Rain streaks:** darker runs come down from the parapets and wall tops, of uneven length, up to 2.4 m, about 2 per metre of wall (`SCANS.streaks` *(est.)*).
- **Sand drifts:** the sand line runs higher up the wall bases. `SAND.dust.base` went from 0.15 to 0.24 m *(est.)* in `sand.js`.
- **Hand bands by the doors:** the darker bands are the grime from phase 6 (`look.js`). They are kept under the photographs.
- **Not done: corners.** Plaster turning to mud brick at the corners is not singled out. It turns low down and in patches only.

### Ground

- The lanes take the earth photograph in world space, so its scale is even along every lane.
- **Footprint dents:** heel and ball pressings in a 0.42 m grid *(est.)*.
  - On the lanes about half of the cells hold one. On the walked sand (`scanWorn`, from `look.js`'s worn map) they are thicker near the doorways.
  - They fade out beyond 18 m.
- The pebbles are the phase-1 pebbles on the ground, with the photographs' own grit under them.

### Previews

| File | Shows |
|---|---|
| `previews/scans-walls.jpg` | walls, before and after |
| `previews/scans-iso.jpg` | isometric view, before and after |
| `previews/scans-market.jpg` | the market, before and after |
| `previews/scans-ground.jpg` | the ground, before and after |

### Checks

- `tests/dessert-scans.test.mjs` checks:
  - the files and their sizes (under 8 MB in all);
  - the plan;
  - that more than 30 wall meshes carry `scanWall` and the ground carries `scanWorn`.
- In the game, both Low and High load with the textures and no page errors.

## 3. Ladder climbing animation

The motion is procedural; there is no Mixamo clip. A real Mixamo ladder clip needs a Mixamo login to download. If you download one ("Climbing Ladder"), it can replace the climb's body motion.

### The climb

The climb is in `src/player/controller.js` (`LADDER`) and `src/player/character.js` (`LADDER_POSE`).

- **Getting on:**
  - From the bottom you step on: a 0.4 m *(est.)* step up onto the first rung.
  - From the top you turn and climb over onto the rungs.
- **On the rails:**
  - The body leans in (9° *(est.)*), with the hips back.
  - The head looks up when climbing and down when going down.
  - There is a small bob and sway each rung, and the hands grip the rails.
- **Getting off at a roof hatch:** the climb out starts 1.15 m *(est.)* below the top and takes 2 s *(est.)*.
  1. The hands go onto the edge.
  2. The body pushes up.
  3. A knee (left or right at random) goes onto the roof.
  4. The climber stands and steps away from the hatch.

  This works whichever way the roof lies from the ladder. It applies to ladders over 1.6 m; shorter ones step off as before.
- **Sounds** (`src/audio.js`, synthesised):
  - a knock on the rungs at each step;
  - a creak about one step in three.
- **Camera** (`LADDER_CAM` in `src/main.js` *(est.)*):
  - closer, by 0.55 m, and nearer the middle;
  - it eases round behind the climber, unless you are in free look;
  - it tilts a little up when climbing and down when going down.
- **Jump:** pushes you back off the ladder, 2.2 m/s for 0.4 s *(est.)*, with a small hop when you are over 0.4 m up.
- **Crouch:** holding it (C, Ctrl or the crouch button) slides you down fast, at 3.4 m/s *(est.)*, landing at the foot. On a ladder, Crouch does not crouch or go prone.

### Previews

| File | Shows |
|---|---|
| `previews/ladder-climb.jpg` | climbing |
| `previews/ladder-out.jpg` | hands on the edge and pushing up; the knee onto the roof |

## 4. Auto climb setting and Ladder button

- **Setting:** Settings > Ladders has two choices (`autoLadder` in `src/settings.js`; the default is Auto climb).
  - **Auto climb:** walking into a ladder climbs it, as before.
  - **Button only:** walking into a ladder doesn't climb it.
- **Button:** a Ladder button appears whenever you are within 1 m *(est.)* of a ladder's foot or top, or on one, whatever the setting.
  - At the foot it climbs up; at the top it climbs down. On a ladder it keeps going the way you were heading, or reverses.
  - The keyboard key is L.
  - It climbs by itself until you move the stick.
- **Checks:** a scripted run in the game checked each part:
  - with Button only, walking in does not climb;
  - L climbs to the top, and the button there climbs down;
  - Crouch slides 2.5 m at about 3.3 m/s and lands standing;
  - Jump lands 1 m back;
  - with Auto climb, walking in climbs again.

## What remains

- A real Mixamo ladder clip: it needs your Mixamo login to download.
- Plaster turning to brick at the corners in particular.
