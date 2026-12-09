# Dessert: Phase 1, terrain, site edge and base

Status: done. In the game: Settings > Map > **Dessert** (offline; the page reloads).

## What was built

| Part | Where | Notes |
|---|---|---|
| Ground | `src/world/dessert/terrain.js` (`TERRAIN_GROUND`) | One continuous mesh inside the site's edge: 64 rings from the middle out to the edge, 400 points round it (about 0.45 m apart). Solid: the game walks on it. |
| Site edge | `SITE_BOUNDARY` (its `outline`, plan metres) | The traced outline from Phase 0, smoothed (Catmull-Rom), with erosion: a gentle wobble and the odd bite up to about 0.7 m. Rounded and irregular, not a rectangle. |
| Base | `BASE_CLIFF` | Drops 2.8 m (the sheets' "base thickness") from the edge to the desert floor: 28 rows, banded into strata that jut out or are cut back step by step, gullies cut in from the top, and a scree flare at the foot. Seen only. |
| Fallen rocks | `BASE_ROCKS` | 150 rocks round the foot of the base. Seen only. |
| Pebbles | `TERRAIN_PEBBLES` | Up to 700 small stones on the open ground, kept off where buildings and lanes go. Seen only. |
| Scene layout | `src/world/dessert/index.js` | `DESERT_VILLAGE` with the groups every phase adds to: TERRAIN, SITE_BOUNDARY, ROAD_NETWORK, BUILDINGS (LABELLED_BUILDINGS, UNLABELLED_BUILDINGS), MARKET, COURTYARDS, WELLS, LANDSCAPING, ELECTRICAL_INFRASTRUCTURE, ENVIRONMENTAL_OBJECTS. |
| In the game | `src/main.js`, `index.html`, `src/ui/settingsMenu.js` | The map is built at load. The desert floor sits 2.8 m down. You start at the south end of Lane 1 facing the middle; the CPU soldiers start in the north alley, the west alley and on the east path. Loot and landings stay inside the edge. |
| Kept inside | `keepIn` in `src/player/controller.js` | A map whose edge isn't square passes `keepIn`. You (and the CPU soldiers) are moved back to 0.6 m inside the edge after every move, and in the drop once below 41 m. The room and the desert town are unchanged. |

## Elevation (1.2)

- Level (Z = 0) wherever something will stand or be walked on: under every building with a metre round it,
  the lanes (at their widest given width, plus 0.3 m), the market, courtyards and wells. Easing out over 2-2.5 m.
- In between: low sandy humps, up to about 0.2 m and mostly a few centimetres, so the lanes and open spaces
  sit slightly lower than the sand round them.
- Along the edge: a low worn berm (0.06-0.26 m), broken in places like erosion gullies.
- Never below 0 (the game's floor) and never above 0.45 m. No hills.

## Materials (1.3)

The ground is painted at load on a canvas: sandy beige, fine grains, soft darker and paler patches, dry soil
streaks and small stones and pebbles. It tiles every 4 m. Vertex colours add larger worn, darker areas and
pale wind-blown sand. The base is banded sandstone and packed soil strata in seven tones, with fine noise and
cracks. (Phase 6 refines materials and lighting.)

## Validation

| Check | Result |
|---|---|
| Overall size | 60 x 52.5 m (bounding box of the edge, within erosion). |
| Irregular rounded edge | It fills under 93% of its bounding box (a rectangle would fill 100%). |
| North orientation | North is +Y in the plan (three.js -Z): the North Gate is in the north, the South Bastion in the south, the North-East Fort in the east, the Workshop in the west. |
| Continuous terrain | One mesh from the middle to the edge, no holes. |
| No building outside the edge | Every footprint corner is at least 0.5 m inside the walkable edge. Where the eroded edge came too close (the North Gate's corner), it bulges out smoothly to keep 1.4 m clear. |
| Level where things go | Heights are 0 under every footprint, open space, lane and well. |
| Kept inside | A position 60 m out in any direction is moved back inside; one inside is left alone. |
| Game | Loads with Map = Dessert, no page errors; you start on the sand at (-2.7, 18.3) facing north, and walk on the terrain. |

The checks are `tests/dessert-terrain.test.mjs` (with `tests/dessert-plan.test.mjs` from Phase 0). `npm test`: all pass.

## Previews

`docs/dessert/previews/`: `phase1-terrain-top.jpg` (orthographic, north up), `phase1-terrain-top-with-plan.jpg`
(with the 5 m grid, the edge, and the masterplan's footprints, lanes and wells), `phase1-terrain-elevated.jpg`,
`phase1-terrain-south.jpg`, `phase1-terrain-east.jpg`. To redraw them, run the dev server (`npm run dev`) and open
`/tools/dessert/preview.html?view=top&grid=1&plan=1` (views: top, iso, north, south, east, west).

## Left for later phases, and notes

- The perimeter path (Phase 2) runs within about 1-2 m of the east edge; you are kept 0.6 m inside the
  edge, so it stays walkable along its whole width. Phase 2 will confirm.
- Rocks, shrubs and small details along the edge's top are Phase 5; lighting and finer materials are Phase 6.
- The desert floor round the base is the game's field, lowered 2.8 m and tinted sand. The sky is the game's
  plain grey, as for the desert town.
