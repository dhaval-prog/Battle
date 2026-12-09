# Dessert: Phase 4, market, courtyards, wells and public spaces

The public spaces are now furnished, at their Phase 0 places:
- the Market Square and its west cluster;
- the Central Courtyard and the courtyard of BLDG 05;
- both wells and the well access path.

Every stall, table, crate stack, plant and well is its own object. Buildings, lanes and the market's position are unchanged. Two placements were corrected: the Central Courtyard's (see "Changes to earlier phases" below) and the unfitted point of B05's court, which now follows the house.

## What was built

The work is split into two files, as in Phase 3:

- **`src/world/dessert/publicplan.js`**: the layout, as pure data. Each object has an id, a kind, its place in its space's frame and a turn.
- **`src/world/dessert/public.js`**: builds the layout into meshes and collision.

### Scene

```
MARKET
  MARKET_SQUARE   12.5 x 11.2: MKT_S01-S07 (stalls), MKT_RUG1, MKT_BARRELS, MKT_JARS, MKT_CRATES, MKT_SACKS, MKT_BENCH
  MARKET_WEST     5 x 5: MKW_T1-T3 (tables with stools), MKW_CRATES, MKW_SACKS, MKW_JARS
COURTYARDS
  COURT_C         6.8 x 6.2: ground, two worn tracks, four dry shrubs, grass tufts, stones, two boulders, a stool, a bucket
  COURT_B05       the court of BLDG 05: ground, a bench, jars, a potted plant, a stone basin, tufts
WELLS
  WELL01, WELL02  WALL, RIM, SHAFT, PAVING, DETAILS, and an unseen LID
```

Each object is a group named by its id. Inside it, each part is its own component, for example:
- `MKT_S01_COUNTER`, `MKT_S01_CANOPY`, `MKT_S01_GOODS`, `MKT_S01_SEAT`;
- `WELL01_WALL`, `WELL01_SHAFT`.

### Market Square (12.5 x 11.2 m)

The square holds open-air stalls, not a building. The arrangement follows the reference:

- **A cluster of four canopy stalls** west of the middle (S01-S04), back to back in pairs. Between the pairs runs an aisle of about 1.7 m, and about 1 m separates the two stalls of each pair. They sell fruit, pots, cloth and baskets of grain.
- **Two lean-to stalls along the walled compound** (U17) on the north side (S05 spices, S06 pots), with barrels and storage jars beside them.
- **A stall in front of the Market Block** (U20) in the north-west corner (S07, bread).
- **A rug of pots and baskets** laid out between the cluster and the north stalls, crates and sacks by the west side, and a bench on the south side.
- **The east half is left open**, as the reference draws it.

Each stall is built from the same parts:
- a plank counter with a boarded front and a shelf;
- four posts, taller at the back;
- a sagging cloth canopy with a scalloped valance, in one of three cloth colours;
- the seller's stool behind the counter;
- goods on the counter;
- a crate or jar of stock.

### Market west cluster (the plan's "MARKET 11.2m" label)

This is the area under the Market Hall's balcony (U19), beside the square: three small tables with stools, a tray, teapot and cups on each, plus crates, sacks and a jar.

### Central Courtyard (6.8 x 6.2 m)

The courtyard is open sand with a pale worn ground patch. It has:
- dry shrubs, tufts of grass, scattered stones and two boulders along its sides;
- a stool and a bucket;
- worn tracks: one north to the West Alley's end, between U22 and the edge, and one south to the South-West Passage.

The middle is left open for the big tree, which comes in Phase 5.

### Residential courtyard (BLDG 05)

The court inside the Courtyard House has a bench on its west side, two jars in the north-east corner, a potted plant and a stone basin in the south-east. The north door and the passage mouth stay clear. The house itself (Phase 3) is unchanged.

### Wells (1.8 m across)

Each well is its own object, built from these parts:

- **Wall:** five courses of 12 stones each. Each course is offset half a stone, every stone its own bevelled, slightly uneven shape, with dark mortar showing in the joints. The wall leans inwards a little.
- **Rim:** ten cap stones raised 0.1 m above the wall and set a little proud of it. The rim stands 0.8 m above the ground.
- **Opening and shaft:** a 1.12 m opening onto a shaft lined with blocks. The shaft darkens with depth down to still, dark water 2.6 m below the ground, and goes 3.0 m down in all.
  - The ground and the lanes are cut open over the shaft (`holes.js`), so the depth is real, not painted.
  - The well's paving bed covers the cut.
- **Paving:** a bed of packed earth fading into the sand, with a ring of individual flat paving stones out to 1.8 m. This is the plan's stone ring, R01 and R02.
- **Details:** a wooden bucket and a coil of rope on the rim.

Each well has 70 stones (60 in the wall and 10 in the rim).

The wells are where Phase 0 put them, at the two stone rings the plan draws:
- **WELL01** in the south-east, at the end of the 2.0 m well path;
- **WELL02** in the south-west, on the South-West Passage.

The brief calls WELL01 "eastern-central" and WELL02 "southern/south-eastern". The plan's two WELL labels point at a roof and at a path, so Phase 0 used the drawn rings, which match sheets 03, 04 and 07. That decision is unchanged.

### Collision

- **Solid:** counters, posts, seats, tables, crates, sacks, barrels, jars, benches, boulders, the basin and the wells' walls.
- **Seen only:** cloth, goods, plants, small stones, paving stones and ground marks.
- **Well lids:** each well has an unseen solid lid at the rim, so you can stand on the well but not fall into the shaft.
- **Spawning:** loot and landings keep off the stalls and the wells (`publicSpaces.blocks`).

### Editing

To change an object, edit its entry in `publicplan.js`, then call `rebuild(id)` on the result of `buildPublic`. The id can be an object or a well. Only that object is rebuilt.

## Changes to earlier phases (with reasons)

- **The Central Courtyard is moved 5.1 m and the site edge bulges round it.**
  - **Why:** the Phase 0 fit had placed the court so that 86% of it lay past the site's edge: it was west of the Courtyard Pair (U22), which the fit had moved onto the drawn courtyard. A courtyard you can't stand on fails "public spaces must match their original positions" in spirit. Also, the reference tree T08's plan point falls inside U22's footprint.
  - **Search:** I searched the whole west side for a place for the measured 6.8 x 6.2 m court. Within about 7 m of the drawn court, every position that clears all buildings lies largely outside the edge. Only near the central lanes, 20 m away, is there one wholly inside.
  - **The move:** the nearest position that clears every building and keeps the site 60 m wide is just south of U22 and west of BLDG 11, at (-25.5, -12.85).
  - **The edge:** it now bulges out round the court (`terrain.js`), the same way it already bulges round buildings, keeping 0.9 m clear.
  - **The record:** the correction is in `masterplan.js` (`PLACEMENT_FIXES`), with the old position. `placement.js`, which the fitter writes, is untouched.
  - **The result:** the site's bounding box is still 60.1 x 53.5 m. The court is wholly on the site, and 98% of it is inside the walkable edge.
- **The courtyard of BLDG 05 stands where the house does.** It had no fitted place and was drawn 3.8 m off the house. It is also recorded in `PLACEMENT_FIXES`.
- **The ground and the lanes are cut open over the wells** (`holes.js`, used by `terrain.js` and `roads.js`). The cut stays inside each well's 1.8 m paving ring.
- **`buildings.js` exports its materials**, so the market's wood and clay match the buildings'.
- **The preview tool:**
  - see-through ground marks no longer cast shadows, as in the game;
  - `&at=x,y&span=m` crops the top view;
  - the plan overlay draws the public spaces.

## Validation (Phase 4)

| Check | Result |
|---|---|
| Market Square dimensions match | 12.5 x 11.2 m, at its fitted place and turn. Every object of every space lies inside its space. |
| Independent stalls, not one building | 7 canopy stalls, each with its own counter, canopy, goods and seat, plus 3 tables in the west cluster and separate crates, sacks, barrels, jars, a rug and a bench. |
| Stalls don't block circulation | On a 0.25 m grid, a body pushed by the real collision walks in from Lane 1. The square is 82% open ground (the rest is stalls and goods), and 99.8% of that can be reached. The west cluster is 74% open, all of it reachable. You reach the middle third of each of the square's four sides, and the customer's side of every counter. |
| Both wells exist independently | WELL01 and WELL02 are separate groups at their Phase 0 points. Each is 1.8 m across (wall and rim) with a rim at 0.8 m, 70 stones and a shaft over 2.5 m deep. No ground or lane is left over the opening. Its wall stops you, and its lid is at the rim. |
| Well access | Walking from Lane 1 without crossing any building or well wall, you reach the paving of both wells. The 2.0 m well path passes within 1 m of WELL01's centre. |
| Courtyards remain open | The Central Courtyard is wholly on the site, 98-99.6% inside the walkable edge (depending on the grid) and 99.8% open ground. B05's court is 89% open, with its north door, south side and passage mouth clear. |
| Public spaces at their positions | The market and its west cluster are at their fitted places (unchanged). The wells are at their drawn points. The two courts are at the corrected places above, and only those two are corrected. |
| No object in a building | No solid market or courtyard object reaches into a building's footprint. |
| In the game | Map: Dessert, Deploy. No page errors. |

The checks are in `tests/dessert-public.test.mjs`. `npm test` passes 107 of 107: the Phase 0-3 tests still pass, unchanged.

Phase 4 adds about 33,000 triangles and 115 meshes.

## Previews

The previews are in `docs/dessert/previews/`:

| File | Shows |
|---|---|
| `phase4-public-top.jpg` | The top-down public-space preview: the whole village from above, north up. |
| `phase4-public-top-plan.jpg` | The same, with the plan overlay: footprints (red and orange), lanes (blue), public spaces (green), wells. |
| `phase4-market.jpg` | The market stalls from the south-east. |
| `phase4-well.jpg` | WELL01 close up. |
| `phase4-central-courtyard.jpg` | The Central Courtyard. |

## Estimated, and notes

- **Measured:** the Market Square (12.5 x 11.2), the Central Courtyard (6.8 x 6.2), the wells' 1.8 m diameter and the 2.0 m well path.
- **Estimated or chosen:**
  - the west cluster's 5 x 5 m;
  - every stall, table and object position, size and turn (read from the drawing's arrangement, not measured);
  - stall heights (2.05 m at the front, 2.25 to 2.5 m at the back);
  - the well's rim height (0.8 m), its shaft depth (3 m) and its water level (2.6 m).
- **Lanes over the wells:** the fitted lanes run onto both wells. The well path ends on WELL01, and the South-West Passage passes over WELL02. The lanes are unchanged; each well's paved ring is a small square you walk round.
- **For Phase 5:**
  - The big west tree (T08) is drawn inside the Courtyard Pair's (U22's) footprint. Phase 5 should stand it in the Central Courtyard.
  - The crates by BLDG 11 (C01), the barrel by the market (C02), the stone rings R01 and R02 (built here as the wells' paving), and the trees, shrubs and poles are Phase 5's.
