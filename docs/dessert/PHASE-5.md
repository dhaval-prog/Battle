# Dessert: Phase 5, landscaping, vegetation, poles and environmental details

Phase 5 adds the landscape to the village:

- the nine trees;
- sparse desert planting;
- the four electricity poles and their wires;
- the small objects by the doors;
- the low walls;
- the details along the edge.

Each tree, plant, pole, wire span, object and edge detail is its own group. No building, lane, public space or well was moved, and the site is still 60 × 52.5 m inside its irregular edge.

## What was built

| File | What it holds |
|---|---|
| `src/world/dessert/landscapeplan.js` | Data only. The tree and pole designs, and where each plant (`VEGETATION`), small object (`DECOR`) and edge detail (`PERIMETER`) goes. |
| `src/world/dessert/landscape.js` | Builds the meshes and the collision. |
| `src/world/dessert/masterplan.js` | Keeps the trees, poles, wires and its own objects (`TREES`, `POLES`, `WIRES`, `OBJECTS`). Phase 5's corrections are added to `PLACEMENT_FIXES`, each with its reason. |
| `src/world/dessert/public.js` | Its geometry helpers are now exported for reuse. It also gained a few materials: bark, frond, weathered pole wood, ceramic and wire. |

### Scene

```
LANDSCAPING
  TREES        T01-T05 palms: TRUNK, CROWN, FRONDS, DEAD_FRONDS, DATES, GROUND
               T06-T09 leafy trees: TRUNK, BRANCHES, CANOPY, GROUND (+ TUFTS)
  VEGETATION   V01-V23: 11 agaves, 5 dry shrubs, 3 bushes, 4 clumps of dry grass
  PERIMETER    PE01-PE38: 14 rock clusters, 10 dry-plant clumps, 14 eroded runnels
ELECTRICAL_INFRASTRUCTURE
  P01-P04      POLE, CROSSARM (with braces), INSULATORS
  WIRES        WIRE_P01_P02, WIRE_P03_P04: three wires each
ENVIRONMENTAL_OBJECTS
  W01, W02     low dry-stone walls (WALL)
  C01, C02     the masterplan's crates (by BLDG 11) and barrel (by the market)
  E01-E09      a bench, jars, crates, barrels and a bucket, each set against a wall
  S01          a scatter of stones
```

### 5.1 Trees

**Palms (T01-T05)**
- **Height:** 8-11.5 m, the masterplan's height to the tips of the highest fronds. Each palm leans 3-9° in its own direction.
- **Trunk:** a curved, tapering trunk with a flared foot. It has ringed leaf scars in both shape and colour, with a bark texture.
- **Crown:** a heart of leaf bases, and 18 fronds spiralling round it. Each frond is a midrib with leaflets down both sides, folded into a V. The young fronds stand up and the old ones droop and turn yellow.
- **Details:** a skirt of five dead brown fronds hangs down the trunk, and three bunches of dates hang under the crown.

**Leafy trees (T06-T09)**
- **Height:** 6-6.5 m.
- **Trunk and branches:** a short, thick trunk with a flared foot forks at 1.7-2.3 m. Four or five limbs leave it at different heights, and each carries two branches.
- **Canopy:** about 40 leaf clumps, at the branch tips and over the crown, with a few lower down. Each clump is a lumpy core of leaves, darker underneath, with loose leaves lying on it to break its outline. The colours are muted olive and sage, not lawn green.

**All trees**
- Each tree stands on a darker patch of shaded or litter-strewn sand.
- Each tree casts its own shadow: trunk, fronds and canopy.
- Trunks are solid and go 0.3 m into the ground. Leaves, fronds and branches are seen only, so you walk under the canopy.

### 5.2 Desert vegetation

There are 23 plants in total, each where sheet 08 draws one:

- agaves (rosettes of thick, channelled, blue-grey leaves, with dead leaves lying round them);
- dry twiggy shrubs;
- rounded grey-green bushes;
- clumps of dry grass.

Nothing else was planted. Plants and tree canopies together cover under 12% of the site; this is a test.

### 5.3 Electricity poles

Each of the four poles has the following parts:

| Part | Detail |
|---|---|
| Pole | Weathered wood: a grey, sun-split, knotted texture. 10.5 m tall, tapering 0.14 → 0.11 m in radius, sunk 0.3 m into the ground. |
| Cap | A rain cap on top. |
| Cross-arm | 1.8 m wide, 0.4 m below the top, square to the wires, with two diagonal braces and a bolt. |
| Insulators | Three ceramic insulators on pins. |

- **Wires:** three per span, insulator to insulator, each hanging in a sag of about 2% of its span. They run in order, never crossing, and stay above 9 m, clear of every roof.
- **Spans:** the same pairs as the masterplan (P01-P02 in the north-west, P03-P04 in the east).
- **Collision:** poles and cross-arms are solid; wires and insulators are seen only.

### 5.4 Decorative objects

- **Small objects by the doors:** each is set square against the wall it is drawn by, and none stands in front of a door. Benches, jars and pots, crates, barrels and a bucket are solid; the bucket and small stones are not.
- **C01 and C02:** the masterplan's crates and barrel.
- **Low walls (W01, W02):** dry-stone walls of 1.5 m and 0.9 m. Each is built in courses of rough blocks on a packed core, with cap stones; they are solid.
- **Stone scatter (S01):** a scatter of stones in the north-west open ground.
- **Circular stone arrangements:** the plan's two circular stone arrangements are the wells' paving rings (R01 and R02). They were built with the wells in Phase 4 and are left as they are.

### 5.5 Perimeter details

The edge details run all the way round the 198 m edge, every 2-3 m. They stop only where a building, lane or doorway comes close to the edge.

- **Rock clusters:** 2-5 rocks on the berm, sometimes with a tuft of grass.
- **Dry plants:** small shrubs or young agaves with grass.
- **Eroded runnels:** dark streaks fanning out over the edge where sand washes down, with grit in them.

These details add to Phase 1's erosion bites, berm and fallen rocks; they do not replace them.

## Placement: measured and estimated

Nothing in Phase 5 has a measurement on the plan. Every place below was read off sheet 08 (each entry's `px`) and converted to metres with the masterplan's own `toWorld`, so the coordinate system is unchanged. Sizes are estimated, except the masterplan's tree heights, pole heights and wall dimensions, which are kept.

Trees, poles and the masterplan's objects are drawn, not fitted. Where the Phase 0 fit had since moved a building onto one of them, or a lane, doorway or the edge ran through it, it was moved to the nearest place that is clear:

| Item | Minimum distance |
|---|---|
| Palm trunk | 0.8 m from buildings |
| Leafy trunk | 1.0 m from buildings |
| Tree trunks | 0.5-0.6 m from lanes; 1.6 m from doorways |
| Poles | 0.6 m from buildings; 0.4 m from lanes |
| Walls | 0.25 m from buildings; 0.3 m from lanes; along their whole length |

Each move is recorded in `PLACEMENT_FIXES` with `was`, `phase: 5` and `why`:

| Item | Moved (m) | Why |
|---|---|---|
| T01 palm | 1.3 | in U01 |
| T02 palm | 1.0 | against U02 and a doorway |
| T03 palm | 2.0 | past the north edge |
| T04 palm | 1.2 | among the market's stalls |
| T05 palm | 2.9 | in BLDG 16B |
| T06 leafy | 0 | as drawn |
| T07 leafy | 0.5 | against U09 |
| T08 leafy | 4.1 | in U22; it moves with the Central Courtyard it stands in (Phase 4) and stays at its middle |
| T09 leafy | 2.0 | against U18 |
| P01, P02 | 0.7, 0.7 | just past the north-west and west edge |
| P03 | 3.3 | in BLDG 21 |
| P04 | 0.6 | on the perimeter path |
| W01 | 2.2 | across the Main Road |
| W02 | 5.1 | across the Main Road's end and the South-West Passage. Nowhere nearer fits all 5.6 m, so it is now on the far side of the passage, set square to the grid. |
| C01 | 0.7 | in BLDG 11's wall |
| C02 | 0 | as drawn |

- **Plants and objects:** they were moved the same way, and also kept clear of each other. Each records its `moved` value; the mean is 2.1 m and the maximum 5.2 m.
- **Edge details:** they are spaced along the traced edge, so they have no reference pixel.
- **E06:** the reference draws one more small object by a house north of the market. It could not be identified (perhaps a cart), so it was left out rather than guessed.

## Checks (tests/dessert-landscape.test.mjs, 7 tests)

1. **Grouping:** every tree, plant, edge detail, pole, wire span and object is its own group, in the right parent.
2. **Tree parts:**
   - Every tree has its own trunk, branches or fronds, and canopy.
   - Its height is within 15% of the masterplan's.
   - Its trunk goes into the ground, and trunk and canopy both cast shadows.
3. **Pole parts:**
   - Each pole is 10.5 m, with a cross-arm and insulators.
   - Each span has three wires that sag 1-5% of the span, run in order and stay above 9 m.
4. **Placement:** each item is where it is drawn, or its move is recorded with the reason, `was` equal to its drawn point, and under 5.2 m. Plants' and objects' `moved` values match their actual distance from the drawn point.
5. **Clear ground:**
   - Nothing is in a building, on a lane, in a doorway or off the edge.
   - The walls are clear along their whole length.
   - Every lane's centre line is free of anything solid from this phase.
   - The edge details lie within 2.6 m of the edge.
6. **Collision:**
   - Trunks, poles and walls stop you.
   - Under a leafy tree's canopy, off its trunk, is open ground.
   - Plants are walked through, and wires are seen only.
7. **Sparseness and coverage:**
   - Under 12% of the site is green.
   - There are at most 30 plants, and every kind the brief lists is present.
   - The edge details have no gap longer than about 18 m.
8. **Rebuilding:** a tree, a pole (its wires follow) or an object can be rebuilt on its own.

**Results:**
- **Tests:** all 114 pass with `npm test`. One Phase 4 test now checks only the Phase 4 corrections; it is otherwise unchanged.
- **In the game:** the Dessert map loads with no page errors, and you walk the lanes with the palms and poles in view.
- **Cost:** about 100k triangles in about 210 meshes (trees about 59k; edge details about 20k).

## Compared with the reference

`previews/phase5-compare.jpg` puts sheet 08 next to the top view:

- **North:** palms T01 and T03 along the north edge, and T02 between the north-west houses.
- **West:** the two broad trees (T06, T07).
- **South-west:** the court's tree (T08) in the Central Courtyard.
- **East:** T09 by the eastern houses, the palm T04 north-east of the market, and T05 by BLDG 16.
- **Poles:** the north-west pair with its wires close to the edge, and the eastern pair along the perimeter path.

Agaves and shrubs are scattered thinly, as drawn, so the village stays desert.

Previews (`docs/dessert/previews/`):
- `phase5-landscape-iso.jpg`
- `phase5-landscape-top.jpg`
- `phase5-compare.jpg`
- `phase5-palm.jpg`
- `phase5-court-tree.jpg`
- `phase5-leafy-tree-west.jpg`
- `phase5-poles-east.jpg`
- `phase5-wall-edge.jpg`
- `phase5-nw-top.jpg`

## Still estimated, or left for later

- **Estimated:**
  - plant and object sizes;
  - frond and leaf counts;
  - tree lean and crown widths;
  - pole radius, cross-arm size and wire sag;
  - the edge details' spacing.
- **Phase 6:** materials and lighting. The leaves, fronds, bark and pole wood use simple canvas textures and vertex colours; Phase 6 refines them and adds the camera views. No geometry changes.
- **Phase 7:** an audit and optimisation. For example, instancing the edge rocks and tufts, and lighter levels of detail for the far trees.
