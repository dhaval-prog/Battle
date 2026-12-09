# Dessert: Phase 6, materials, textures, lighting and presentation

Phase 6 dresses the finished village; it does not reshape it. It adds materials and textures, a daylight preset and the six presentation cameras.

Only the following were changed:
- materials;
- textures;
- vertex colours;
- two new scene groups (LIGHTING and CAMERAS).

No vertex was moved and no mesh was added or removed. A test checks this against a fingerprint of every group's geometry taken before the phase (see Checks, test 1).

## What was built

All the Phase 6 work is in one new file, `src/world/dessert/look.js`. It runs once the village is built (`index.js`), and again for any building that is rebuilt. Phase 0-5 files are unchanged except for the wiring:
- `index.js` calls it;
- `field.js` exposes its fill light and lets a map move the sun;
- `main.js` applies the Dessert's daylight;
- `tools/dessert/preview.html` uses the village's own lights, ambient occlusion and cameras.

### Scene

```
DESERT_VILLAGE
  ... (phases 1-5, unchanged)
  LIGHTING   the daylight preset (userData.preset); with { rig: true }: SUN (directional, shadows) and SKY (hemisphere)
  CAMERAS    CAM_ISO, CAM_TOP, CAM_NORTH, CAM_SOUTH, CAM_EAST, CAM_WEST (orthographic, each fitted to the settlement)
```

### 6.1 Architectural materials

The whole village uses one palette, and each building gets its own tint from Phase 3:

| Finish | Used on | Look |
|---|---|---|
| Sandy beige plaster | most houses (27) | mud plaster: trowel sweeps, stains, hairline cracks, grit |
| Weathered mud-brick | about a quarter of the houses (10, chosen by id) | plaster fallen away in patches, showing brick courses (0.36 × 0.12 m) |
| Warm sandstone | the fortified buildings: B01 gatehouse, B06 granary, B12 bastion, B19 fort, U17 walled compound | coursed blocks 0.4-0.75 m long in 0.31 m courses, sunk mortar joints, a tone per block, worn edges, chips, cracks |

- **Roofs:** slightly darker than the walls, with patches (repairs, wash, dust).
- **Doors:** aged, sun-bleached timber with dark joints and iron studs.
- **Mesh names** follow the finish, e.g. `B12_WALLS_sandstone`, and each building records its finish in `userData.finish`.

### 6.2 Ground

- The sand and the lanes get relief: their textures are reused as bump maps.
- Pale dust drifts against the foot of every wall, out to 0.8 m.
- The ground in front of every door is darker and worn.

The fine sand, compact earth, footprints, small rocks and erosion were already in place from Phases 1, 2 and 5. Phase 6 keeps them.

### 6.3 Surface detailing

- **Wall imperfections and plaster damage:** cracks, stains and the mud-brick's bare patches, all given relief by bump maps.
- **Masonry joints:** on the sandstone walls.
- **Roof variation:** the patchy roof colours above.
- **Weathering round the entrances:** the wall is darker low down either side of each door and on its frame, up to 1.9 m high and 0.9 m to either side.
- **Wear on paths:** the lanes' worn tracks (Phase 2) and the worn doorsteps above.

Every texture is scaled to real sizes (a 2.5 m tile on the walls), so the detail stays in proportion to the buildings.

### 6.4 Lighting (`LIGHT` in look.js)

| Setting | Value |
|---|---|
| Sun | from the north-east (bearing 50°), 52° high, warm white (`#fff0d6`), intensity 2.7 |
| Sky fill | warm sky above, sand-coloured bounce below (hemisphere, 1.15) |
| Background | pale haze, like the drawings' paper |
| Shadows | soft (radius 3) |
| Ambient occlusion | GTAO with a 0.5 m radius: shading in corners, at the foot of walls and under objects |
| Exposure | 1.0 (ACES tone mapping) |

The sun comes from the north-east because the reference draws every shadow falling to the south-west. There is no fog, bloom or other cinematic effect, so the layout stays clear.

- **In the game:** the existing lights take these values (`applyLight`), so their shadows still follow the player and the performance manager still scales them. Ambient occlusion runs on High, as on the other maps.
- **In the preview:** the village's own SUN and SKY light it, with ambient occlusion.

### 6.5 Final presentation

| Camera | View |
|---|---|
| CAM_ISO | the complete elevated isometric view, from the south-west |
| CAM_TOP | exact orthographic top-down view, north up and east right. This is the primary comparison view (`previews/phase6-compare.jpg`). |
| CAM_NORTH, CAM_SOUTH, CAM_EAST, CAM_WEST | the elevations, each seen from its own side |

- **Framing:** each camera is fitted so the whole settlement is in frame with a 4% margin: the edge's outline from the foot of the base up to the tallest roof. `look.fit(aspect)` refits all six for any frame shape.
- **Preview tool:** `tools/dessert/preview.html?view=iso|top|north|south|east|west` renders through these cameras.

## Checks (tests/dessert-look.test.mjs, 6 tests)

1. **Geometry:** every group's geometry fingerprint is unchanged from Phase 5, and no mesh was added or removed.
2. **Scene groups:** LIGHTING and CAMERAS sit in the scene hierarchy with the six named cameras. The light rig is there only when asked for.
3. **Lighting:**
   - the sun comes from the north-east at 40-65°, warm;
   - shadows are soft, ambient occlusion is set and exposure is balanced;
   - the game's own lights take the preset.
4. **Cameras:**
   - At 16:9, 4:3 and 1:1, every point of the settlement is in frame in all six views, and the settlement fills most of the frame.
   - The top view looks straight down, north up and east right.
   - Each elevation stands on its own side, looking at that face.
   - The isometric view is elevated.
5. **Palette:**
   - every fortified building is sandstone, and all three finishes are used (mud-brick on 5-16 houses);
   - every wall mesh uses its building's finish, and doors are aged wood;
   - roofs are darker than walls.
6. **Weathering:**
   - grime by the doors;
   - more than half the ground within 0.3 m of a wall is paler than Phase 1 laid it (dust);
   - the ground at the doors is darker;
   - a rebuilt building is dressed again.

**Results:**
- **Tests:** all 120 pass with `npm test`.
- **In the game:** the Dessert map loads and plays with no page errors, under the warm haze and the north-east sun.

## Previews (`docs/dessert/previews/`)

- **The six views:** `phase6-view-iso.jpg`, `phase6-view-top.jpg`, `phase6-view-north.jpg`, `phase6-view-south.jpg`, `phase6-view-east.jpg`, `phase6-view-west.jpg`.
- **Comparison:** `phase6-compare.jpg`, the reference beside CAM_TOP.
- **Materials:**
  - `phase6-sandstone-bastion.jpg`: B12's sandstone and aged door;
  - `phase6-mudbrick-house.jpg`: B16B;
  - `phase6-plaster-roofs.jpg`: plaster walls and darker roofs;
  - `phase6-entrance-ground.jpg`: grime, a worn doorstep and dust at the walls.

## Still estimated, or left for later

- **Estimated:**
  - the sun's bearing and height (from the reference's shadow direction);
  - the light colours and intensities;
  - block, brick and plank sizes;
  - which houses are mud-brick (by id, not from the reference, which does not distinguish them);
  - the strength of the weathering.
- **Not done:** the textures are painted at load (canvas), with bump maps from the same textures. There are no separate normal or roughness maps; Phase 7 can bake them if needed.
- **Phase 7:** the dimensional, spatial and visual audit, and optimisation (instancing the small vegetation and rocks, texture sizes, levels of detail).
