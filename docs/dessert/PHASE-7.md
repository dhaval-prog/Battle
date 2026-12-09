# Dessert: Phase 7, validation and optimisation

Phase 7 checks the finished village against the brief and the master blueprint (`08-top-down-full-plan-building-ids.png`), then makes it cheaper to draw without changing what is drawn. Nothing was moved, resized or removed. The full measured results are in **[AUDIT.md](AUDIT.md)**, which is written from the built scene by `node tools/dessert/audit.mjs --write`.

## What was added

| File | What it does |
|---|---|
| `tools/dessert/audit.mjs` | Builds the village as the game does and measures it: the site, every footprint (wall ground course plus any stair or balcony, in the building's own frame), lane widths from the road cross-sections, the market, courtyards and wells, building spacing and edge clearance, lanes through buildings, road connectivity, the trees and poles, counts, silhouette and open space. `runAudit()` returns the numbers; `--write` writes AUDIT.md. |
| `src/world/dessert/optimise.js` | The shadow rule (`casts`, `pruneShadows`). |
| `src/world/dessert/landscape.js` | Batches VEGETATION and PERIMETER (below). |
| `src/world/dessert/index.js` | Applies the shadow rule after the build and after any rebuild. |
| `tools/dessert/preview.html` | Reports `window.stats` (draw calls and triangles of one frame). |
| `tests/dessert-audit.test.mjs`, `tests/dessert-optimise.test.mjs` | Keep the audit and the optimisation true. |

## 7.1 Dimensional audit: results

| Item | Brief | Built | |
|---|---|---|---|
| Site | 42.5 × 38 m, ≈ 1,280 m² | 60.1 × 53.5 m, 2,863 m² (sheet 02 scale) | **known deviation, approved by the user** (below) |
| Labelled footprints (16) | their labels | within 0.05 m; B19's balcony rail 0.12 m past its wall line | pass |
| Unlabelled footprints (26) | estimates | within 0.05 m of the masterplan | pass |
| Main Central Lane | 3.5–4.2 m | 3.50–4.05 m core, all along | pass |
| North Alley | 2.4 m | 2.4 m | pass |
| West Alley | 1.8–2.2 m | 1.85–2.15 m | pass |
| South-West Passage | 2.1 m | 2.1 m | pass |
| Perimeter circulation | 1.8 m | 1.8 m | pass |
| Market Square | 12.5 × 11.2 m | 12.5 × 11.2 m, 100% clear of buildings | pass |
| Central Courtyard | 6.8 × 6.2 m | 6.8 × 6.2 m, 100% clear | pass |
| Wells | Ø 1.8 m | Ø 1.81 m (outer stone), both | pass |
| Well access path | 2.0 m | 2.0 m, reaching the south-east well | pass |

**The site size: a known deviation, approved by the user.** The brief's 42.5 × 38 m comes from the plan sheets' arrows. At that scale the labelled buildings and the market come out about twice the size the blueprint draws them, and they overlap (PHASE-0.md). Sheet 02 (base 1.20 × 1.05 m at 1:50) gives 60 × 52.5 m, at which every labelled size fits as drawn. The user chose it in Phase 1 ("Go with 60 × 52.5 m").

The shape does not depend on the scale. Brought back to the brief's scale, the built outline measures 42.6 × 38.8 m, within 2% of the brief's box. The 1,280 m² is the brief's own estimate. The drawing's outline at that scale encloses about 1,400 m². The built edge also bulges round the edge buildings and the Central Courtyard (Phases 1 and 4).

## 7.2 Spatial audit: results

- **Placement:** all 42 buildings are at their planned positions and rotations (rotation built equals rotation planned, exactly). No footprints overlap, other than the four pairs the drawing shows wall to wall (B02+B19, B12+U26, U11+U11a, U04+U05). The median gap to the nearest neighbour is 0.1 m: the dense, wall-to-wall cluster the blueprint draws.
- **Lanes:** no lane runs through a building (no centre-line point lies in any footprint). The eight lanes form one connected network. The only lane ends that stop short of the edge without meeting another lane are the two the blueprint draws that way: the North Alley's west end and the Well Access Path's start.
- **Market, courtyard and wells:** all are where the masterplan puts them. The wells are reached by the South-West Passage, the Perimeter Path and the Well Access Path.
- **Edge clearance:** every building is inside the edge, the closest 1.19 m from it (B02).
- **Trees and poles:** all are inside the edge, 0.6 m or more from any wall. T06 is exactly where it is drawn. The other 12 moved 0.5–4.2 m in Phase 5, each with its reason recorded in `masterplan.js` PLACEMENT_FIXES, because the fit had put a building, lane or doorway on the drawn spot.

## 7.3 Visual audit

![Reference, built and overlaid](previews/phase7-compare.jpg)

- **Nothing missing.** The scene has:
  - 42 buildings (16 labelled, 26 unlabelled) and 10 lane pieces, as in the masterplan;
  - 7 market stalls with goods, tables, crates, barrels, jars and a rug;
  - 2 wells, 9 trees, 4 poles with 2 wire spans;
  - 23 plants, 38 edge details and 13 objects.
- **Silhouette.** The built edge is on average 0.4 m off the traced blueprint outline, with 93% of it within 1 m. It never cuts in by more than 0.31 m. It bulges out at most 4.4 m, round the Central Courtyard, which Phase 4 moved onto the site. It is rounded and irregular, never a rectangle.
- **Footprints and roofs.** The overlay shows each built block on its drawn block. The roof arrangements (flat with parapets, stepped, crenellated, the B05 ring round its court, B03's second storey) follow Phase 3.
- **Open space.** 38% of the site is under a roof as built, and 38% with every footprint at its drawn place. The open space is the drawing's, neither more nor less.

## 7.4 Technical optimisation

The rule throughout was to change only how things are drawn, never what is drawn. The Phase 5 geometry fingerprint test (`dessert-look.test.mjs`) still passes unchanged: every vertex is where Phase 5 left it. A pixel comparison of the Phase 6 and Phase 7 iso and top views differs only by JPEG noise (mean 2/255; 0.016% of pixels over 24/255).

### Changes

1. **Plants and edge details batched.**
   - The 23 plants and 38 edge details were about 110 small seen-only meshes. They are now one mesh per material per holder: `VEGETATION > VEGETATION_BATCH` and `PERIMETER > PERIMETER_BATCH`, five meshes in all.
   - Each item keeps its own group (its place, turn and data). The batch records which triangles belong to which item (`userData.ranges`).
   - `landscape.itemAt(mesh, faceIndex)` turns a picked triangle back into its item, and `rebuild(id)` rebuilds the item and its batch. Items stay individually selectable and editable.
   - These plants are each different (random leaves, rocks and runnels), so merging them keeps the look exactly. True instancing (one shape repeated) is used where shapes do repeat: the terrain's fallen rocks and pebbles are InstancedMeshes (Phase 1).
2. **Shadow casters pruned** (`optimise.js`).
   - A seen-only mesh is left out of the shadow map if it lies flat on the ground (marks, rugs, paving, thresholds), is under 0.22 m across, or sits down a well's shaft. 47 meshes are dropped.
   - These meshes still receive shadows and are drawn as before.
   - Everything solid casts, and so does a flat row of window sills up a wall.
3. **Materials and textures checked, nothing to change.**
   - The whole village uses 30 shared materials.
   - The canvas textures are 512² (walls, sand, sandstone, mud-brick) or 256² (wood, cloth, roofs, details), each made once. The bump maps reuse the colour maps, so no extra textures are added.
   - This is enough for desktop and mobile; the game's quality levels take the shadow map from 4096 down to 512.

### Before and after (one frame, shadows included; `tools/dessert/preview.html` window.stats)

| | Draw calls | Triangles | Meshes | Shadow casters |
|---|---|---|---|---|
| Phase 6, overview (CAM_ISO) | 1,487 | 614,611 | 750 | 707 |
| **Phase 7, overview** | **1,281 (−14%)** | 614,611 (same) | 647 | 570 |
| Phase 6, street level | 1,149 | 527,149 | | |
| **Phase 7, street level** | **1,019 (−11%)** | 545,085 | | |

At street level a few more triangles reach the GPU, because a batch is culled as a whole rather than plant by plant. This is about 18k triangles in exchange for 130 fewer draw calls, the better trade on a phone. In the game the shadow camera covers only about 30 m round the player, so the shadow pass is smaller still.

### Considered and not done

- **Tree LOD.** The nine trees are about 6.6k triangles each, and the village is 60 m across, so in play almost every tree is within any sensible switch distance. LOD would add a second model per tree, with no saving in draw calls.
- **Merging each building's trims across components.** This would save about 50 more meshes, but at the cost of the Phase 3 component structure (DOORS, WINDOWS and so on) that editing a building relies on. Not worth it.

## 7.5 Hierarchy

```
DESERT_VILLAGE
  TERRAIN                     ground, base cliff, rocks, pebbles
  SITE_BOUNDARY               (userData.outline)
  ROAD_NETWORK                LANE1_1 … WELLPATH (10 meshes, one per lane piece)
  BUILDINGS
    LABELLED_BUILDINGS        B01 … B22 (16 groups)
    UNLABELLED_BUILDINGS      U01 … U27 (26 groups)
  MARKET                      MARKET_SQUARE (13 items), MARKET_WEST (6)
  COURTYARDS                  COURT_C (13), COURT_B05 (6)
  WELLS                       WELL01, WELL02
  LANDSCAPING                 TREES (9), VEGETATION (23 + VEGETATION_BATCH), PERIMETER (38 + PERIMETER_BATCH)
  ELECTRICAL_INFRASTRUCTURE   P01 … P04, WIRES (2 spans)
  ENVIRONMENTAL_OBJECTS       W01, W02, C01, C02, E01 … E09, S01
  LIGHTING                    the daylight preset (SUN, SKY with { rig })
  CAMERAS                     CAM_ISO, CAM_TOP, CAM_NORTH, CAM_SOUTH, CAM_EAST, CAM_WEST
```

Every building is its own group with WALLS, ROOF, PARAPET, DOORS, WINDOWS, STAIRS and DETAILS. `buildings.rebuild(id)` remakes one building, and it is dressed and shadow-ruled again.

## Measured and estimated

- **Measured, from labels, and built to them:**
  - the 16 labelled footprints;
  - the Main Central Lane, North Alley, West Alley, South-West Passage, Perimeter Path and Well Access Path widths;
  - the market square, central courtyard, well diameters and the building heights read from sheets 04–07.
- **Estimated, from the drawing:**
  - the 26 unlabelled footprints (90% of the drawn outline) and their heights;
  - the widths of the Central Connecting Passage (2.6 m) and the North Alley's east arms (2.4 m);
  - the market's west cluster and the Courtyard House's court;
  - every tree, pole, plant and object size;
  - the site's scale itself (sheet 02, chosen over the arrows' 42.5 × 38 m).

## Checks

- `npm test` passes all 131 tests, including the 11 new ones:
  - `dessert-audit`: dimensions, footprints, lanes, spaces, wells, spacing, edge, network, trees and poles, counts, silhouette, density;
  - `dessert-optimise`: batches cover and find every item, batch rebuild, the shadow rule, the draw budget.
- The Phase 5 geometry fingerprint is unchanged.
- In the game, the Dessert map loads, deploys and walks with no page errors.
