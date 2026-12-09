# Dessert: Phase 3, buildings

All 42 structures from the Phase 0 inventory are built at their Phase 0/2 positions, sizes and turns: 16 labelled (B01 to B22, including both BLDG 16s) and 26 unlabelled (U01 to U27, including U11a). No building was moved, resized or removed.

## What was built

The buildings are split into two files:

- **`src/world/dessert/architecture.js`**: the design of each building, as pure data. You can edit it without touching any geometry code.
- **`src/world/dessert/buildings.js`**: turns each design into meshes and collision.

A building's design, in its own frame (x along its width, y along its depth), has three parts:

- **Blocks** that tile the footprint exactly. Each block has its own:
  - height and number of floors;
  - wall thickness and batter (the inward lean of the walls);
  - roof slab thickness;
  - parapet height, and whether it is crenellated;
  - flags for an open yard, a sloped or eaved roof, and a raised block (`zb`) such as a roof hut or turret.
- **Openings**: doors, gates, windows and arrow slits. Each opening records its block, side, position along the wall, width, sill and head heights, whether it is arched, its number of leaves, and whether it stands open.
- **Extras**: outside stairs, balconies, plank awnings, a porch canopy, water spouts, a roof vent and storage jars.

The special buildings have their own recipes:

| Building | Size | How it is built |
|---|---|---|
| B03 Two-Storey | 5.5 x 5.0 | Two floors (9.8 m) with a string course (a horizontal band) between them and a window row per floor. A roof hut takes it to 12.0 m. It is the tallest building by more than 2 m. |
| B05 Courtyard House | 10.2 x 6.8 | Five wings round an open courtyard with a crenellated parapet. A 1.4 m passage runs through the south range, with arched doors into both south rooms. An arched street gate on the north lane leads through the north hall to the court. |
| B06 Granary | 6.0 x 4.5 | A walled yard with 0.6 m perimeter walls. The raised north block (4.4 m) has 0.75 m crenellated walls and arrow slits. An open arched gate faces the nearest lane. Storage jars stand inside. |
| B11 Workshop | 5.2 x 4.8 | A 2.2 m double door with a timber lintel, a plank awning over it, an eaved roof and a roof vent. |
| B12 South Bastion | 8.2 x 6.4 | An L of thick walls (west and south wings) round a small yard, with a 6.6 m crenellated tower and arrow slits. |
| B16B Well House | 8.8 x 5.2 | Stepped west, middle and store blocks with a canopy porch on the east. It is a separate asset from B16A, the Edge Dwelling. |
| B19 North-East Fort | 9.2 x 7.2 | A 7.2 m keep and a 6.0 m wing, both crenellated, with an 8.6 m corner turret and a timber balcony on the west. |

The other 35 buildings are built by a general recipe, driven by the features in the masterplan and a per-building seed. The recipe picks from:

- an annex;
- a stepped, notched or two-height layout;
- an outside stair;
- a balcony;
- a raised inner block or a roof hut;
- shop fronts and awnings;
- arched openings.

The same rules apply to every building:

- **Walls and roofs:**
  - Walls are 0.45 m thick by default (thicker on the forts), with a slight batter and a gentle surface waviness.
  - Each building has its own plaster tint, darker and patchier near the ground.
  - Roofs are flat slabs of varied thickness with low parapets and copings. Some parapets are crenellated, and roof huts sit on top.
- **Doors and windows:**
  - Doors face a lane: the side asked for if it is free, otherwise the free side nearest a lane.
  - Wooden doors are set back in the wall, some arched, with a step, a lintel and a rail.
  - Windows are small and recessed, with sills and lintels and a row per floor. They are left off party walls (a neighbour within 0.7 m) and walls covered by the building's own taller blocks.

### Components

Each building is one group, named by its id (for example `B12`), in `LABELLED_BUILDINGS` or `UNLABELLED_BUILDINGS`. Inside it are separate component groups:

`B12_WALLS`, `B12_ROOF`, `B12_PARAPET`, `B12_DOORS`, `B12_WINDOWS`, `B12_STAIRS`, `B12_DETAILS`

Each component holds one mesh per material, for example `B12_WALLS_plaster`. Trim that doesn't block you (sills, lintels, spouts, awnings) is in `_trim` meshes, which collision skips.

The building group's `userData` has the id, name, size, height, the measured flag and the type.

Interiors are not modelled: doors are closed except the open yard gates (B06, B12 and U17), and you can't go in. B05's courtyard and passage, and the open yards, are real open ground you can walk into.

### Editing

To change a building, edit its entry in `RECIPES` in `architecture.js`, or its masterplan features for a general one. Then call `rebuild(id)` on the object `buildBuildings` returns. It rebuilds that building alone and leaves the rest untouched.

### Collision

Walls, parapets, roof slabs, stairs and balconies are solid; you can stand on the roofs. Spawning and the free-ground test now also keep out of every footprint (`inFootprint`).

## Validation (3.5)

| Check | Result |
|---|---|
| Every labelled building exists | 16 of 16, in `LABELLED_BUILDINGS`. |
| Both BLDG 16s exist | B16A (Edge Dwelling) and B16B (Well House) are separate groups and separate designs. |
| All unlabelled buildings | 26 of 26, in `UNLABELLED_BUILDINGS`. |
| Footprints match | Each building's solid ground-level bounds equal its w x d within 0.02 m, at its placed position and turn. |
| No overlaps | Within each building, the ground blocks tile the footprint without overlap. Between buildings, the Phase 0/2 footprints are unchanged and already clear each other. |
| Heights | Each building has a block at its masterplan height, nothing rises more than 3.2 m above it, B03 is the tallest by more than 1 m, and no two buildings have the same block layout. |
| Separate components | Every building has walls, parapets where it has them, doors and windows. Every building with a closed room has a roof. |
| Collision | You stand on the roofs at their height (B09, B15, U25), and B14's south wall pushes you out. |
| Courtyard open | B05's courtyard and passage are open to the sky, with nothing to stand on above the ground. |
| Roads still accessible | Walking on the ground from Lane 1 (a 0.4 m grid, walls and yard walls blocking), you reach at least one door or gate of every building. |
| Positions unchanged | The Phase 0-2 tests pass unchanged: placements, site size 60 x 52.5 m, lanes clear of every footprint. |
| In the game | Map: Dessert, Deploy: the village stands round you and you walk Lane 1 between the buildings. No page errors. |

The checks are in `tests/dessert-buildings.test.mjs`. `npm test` passes 99 of 99.

All 42 buildings come to about 67,000 triangles and 408 meshes, and build in about 0.3 s.

## Previews

The previews are in `docs/dessert/previews/`:

| File | Shows |
|---|---|
| `phase3-buildings-top.jpg` | The full top-down architectural view, north up. |
| `phase3-buildings-iso.jpg` | The isometric building view. |
| `phase3-buildings-south.jpg` | The view from the south. |

To redraw them, open `/tools/dessert/preview.html?view=top` or `?view=iso`. For a close-up, use `?cam=x,y,z&look=x,y,z`.

## Estimated, and notes

- **Measured:** the footprints (w x d) of the labelled buildings; B03's 9.8 m height; the heights matched on sheets 04-07 (B05 4.8 m, B14 5.2 m, B15 3.8 m).
- **Estimated:** all other heights; the block arrangement of every unlabelled building; wall thicknesses; and roof huts, turrets and the B03 hut.
- **Design choices, not read from the drawings:**
  - the positions of doors, windows and slits;
  - B05's street gate on the north lane. B05's south passage opens onto ground its neighbours close in, so the house needs a way in from a lane.
  - which side B06's gate is on.
- **Not built yet:** interiors; B11's crates and the U20 market stall details (Phase 4); trees, landscaping and market objects (Phases 4 and 5); final material and lighting tuning (Phase 6).
