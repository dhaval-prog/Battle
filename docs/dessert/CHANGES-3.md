# Dessert: changes after CHANGES-2

Three things the user asked for, in the suggested order: a team match (5v5, and 3v3 for phones), alleys between the village's buildings, and a town twice the size round the village. Values marked *(est.)* are design choices, not measurements. One building moves (by 0.83 m, for an alley) and two plants move off its new footprint. Nothing is removed.

## 1. Team match (Settings > Mode)

`src/ai/teams.js` (new), `src/ai/enemy.js`, `src/main.js`, `src/ui/results.js`, `src/ui/settingsMenu.js`, `index.html`, `src/styles.css`, `src/settings.js`.

- **Settings > Mode:** Solo (as before), Team 3v3, Team 5v5.
  - In a team match you are Blue with 2 or 4 CPU teammates, against 3 or 5 Red CPU soldiers.
  - Team 3v3 is the lighter one, for phones on Low.
  - Online play is unchanged (offline first).
- **Elimination:** nobody comes back. When one team has nobody standing, the other team wins, even if only one of them is left.
  - If both go down together, the result is "Nobody left standing".
- **Team start** (a setting, because the suggestion left it to the user):
  - **Plane** (default): everyone jumps.
  - **Own side:** Blue round your start, Red round the far soldiers' start, facing each other.
- **Friendly fire** (a setting): off by default. When off, your shots, your grenades and the bots' shots skip teammates.
- **HUD:**
  - an alive counter, "Blue 5 · Red 5";
  - a kill feed, "A ▸ B" in team colours: the last 4 kills, each fading after 5 s *(est.)*.
- **When you die** you watch a living teammate from 3.4 m behind and 2.3 m up *(est.)*. "Next" switches to another living teammate.
- **Results:**
  - the winning team ("Blue team wins!"), and "Last one standing: X" when one was left alone;
  - every player's kills by team, with players who are out struck through;
  - Play again, and Home.
- **Colours:**
  - every soldier (you too) wears an armband on each upper arm in the team colour: Blue #2f7dff, Red #e0352b.
  - The CPU soldiers wear no helmets, so there are no helmet colours. Armbands only.
- **Names and markers:**
  - teammates have their name above their head, drawn through walls (you always know where your team is);
  - enemies are never shown through walls; the existing "hidden when you can't see them" rule still applies to them.
- **Bots:**
  - each picks the nearest enemy it can see. Failing that, it keeps a grudge (whoever shot it in the last 3 s *(est.)*), then the nearest enemy.
  - It re-picks every 0.5 s *(est.)*.
  - Teammates follow you loosely: they come back past 22 m and stop following within 10 m *(est.)*. They fight and take cover on their own as before.
- **Phones:**
  - soldiers far from the camera update their animation less often: every 2nd frame past 35 m and every 3rd past 60 m *(est.)*;
  - they cast no shadow past 35 m.
  - They are the same models, not simpler ones: this is a cheaper update, not a lower-detail mesh.
- **Fixed on the way:** in Solo, a comment had swallowed the line that tells the soldiers whether you are crouched or prone. They now see it again.

## 2. Alleys between the buildings

`tools/dessert/alleys.mjs` (new), `src/world/dessert/masterplan.js` (`ALLEYS`, one placement fix), `roads.js`, `terrain.js`, `sabats.js` (new), `index.js`, `landscapeplan.js`.

The tool looks at every pair of neighbouring buildings and asks whether a walkable side alley fits between them.

- **What an alley needs:**
  - 1.2–1.8 m wide;
  - a run of at least 2.4 m alongside both buildings;
  - clear of other buildings, the lanes, the open spaces, the wells and the trees.
- **Where it moves a building:** where a gap is just too tight (under 1.3 m) and a small move opens it without hitting anything else, the tool moves the building. Otherwise it leaves the pair alone.
- **Result:** 7 alleys and 1 move.

| Alley | Between | Gap (m) | Width (m) | Length (m) |
|---|---|---|---|---|
| AL01 | B06, B21 | 2.79 | 1.2–1.8 | 5.4 |
| AL02 | B11, U23 | 2.56 | 1.2–1.8 | 4.7 |
| AL03 | B12, U26 | 2.49 | 1.2–1.8 | 2.8 |
| AL04 | B16B, U26 | 1.50 | 1.2–1.3 | 4.9 |
| AL05 | U04, U08 | 1.44 | 1.2–1.24 | 6.1 |
| AL06 | U08, U09 | 3.39 | 1.2–1.8 | 2.9 |
| AL07 | U18, U27 | 3.30 | 1.2–1.8 | 4.1 |

### The move, and its knock-on

- **B16B:** moved from (15.23, −21.06) to (15.49, −21.85), 0.83 m.
  - **Why:** the gap to U26 was 0.67 m, too tight to walk. It is now 1.5 m.
  - It is recorded in `PLACEMENT_FIXES` with `phase: 'alleys'` and the reason.
- **Plants V22 and V23** stood where B16B now is. They moved 4.3 m and 2.63 m to the nearest clear ground.

### What didn't open

- Most of the tight gaps in the village could not be opened. Moving either building would hit a third building, a lane or the market.
- The tool reverts any move that doesn't open a passage, so those pairs stay as drawn.

### The rest of the design

- **Covered passages (sabats):** where an alley is 1.3–3.0 m across and both walls are tall enough, a covered passage bridges it at first-floor height.
  - Each one is a plaster slab on 3 timber beams (a cover overhead, not a room you can go into), resting 0.2 m into each wall, with at least 2.6 m headroom *(est.)*.
  - There are 3: AL05 (top at 4.45 m), AL04 and AL02. Each is checked to rest on both walls.
- **Dead ends and doglegs:**
  - alleys that don't come out the far side end blind against a wall (dead ends).
  - There are no true doglegs. Every alley is a straight run between two buildings, because a bent alley would need a building moved further than the "small move" rule allows.
- **Look:** the same packed earth, footprints and sand drifts as the lanes. The alleys are built by the lanes' own code and levelled into the ground the same way.
- **Checks** (`tests/teams-alleys.test.mjs`): every alley is walkable (≥ 1.2 m), passes through no building, overlaps no other alley, and the move is recorded.
  - The existing plan check still finds no overlaps and no building on a lane, a space or a well.

## 3. The town (Settings > Dessert size: Town)

`src/world/dessert/town.js` (new), `architecture.js`, `terrain.js`, `index.js`, `main.js`, `settings.js`, `index.html`, `ui/settingsMenu.js`.

**Village** stays the default and is unchanged. **Town** keeps the village exactly as drawn, in the middle, and doubles the site's width and depth: the outline scaled 2× about its middle, about 120 × 105 m.

### Roads

- A ring road (3.0–3.4 m *(est.)*) just outside the village's old edge.
- Each village lane that reaches the old edge, carried out to the ring (10 links).
- A second, outer ring street half way out.
- Two roads out in each quarter, from the ring to the new edge.

### Buildings

51 new buildings *(est. sizes)*, placed along the roads with a set-back, square to the road, with a party wall or an alley between neighbours. They use the village's own building types; nothing is stretched.

| Quarter | Count | What |
|---|---|---|
| North | 13 | two-storey houses in terraces, with narrow alleys (1.4–1.9 m) |
| East (fort quarter) | 14 | 1 fort, 5 bastions (one of them a gate tower at the road out), 4 walled granaries, 4 crenellated houses; 16 stretches of wall (2.2 m) along the outer edge |
| South (farmsteads) | 10 | 6 low houses, 4 with a walled yard beside them; a palm grove; WELL03, the third well; a threshing floor (6 × 6 m) ringed with a stone kerb |
| West (ruined edge) | 14 | roofless shells with walls down to two heights, some rubble, and a walled cemetery (9 × 7 m walls, two rows of headstones) |

- **No new market.** The open ground is a threshing floor, a cemetery, yards and groves.
- **Trees:** 24 more trees (17 palms, most of them in the south).
- **Ruins and walled yards** are new in `architecture.js`:
  - an open, roofless enclosure with a gate (yards, the granary);
  - or two open shells whose walls stand at two heights, a gap for a doorway in each (ruins).
- Everything is seeded, so the town is the same every time.

### The game in the town

- **Ground:** the ground mesh has 1.5× the rings.
- **Plane and bounds:** the plane's run, the bounds, where loot is scattered and the landing spots all scale with the site's half-width.
- **Walking map:** the soldiers' walking map covers 4× the area. It is built in the background as before, so it takes about 4× as long.
- **Soldiers' starts:** they start out in the new quarters. The north one is the first, so it is Red's side in a team match.

### Phones

- In the town, a building's inside (floors, stairs, ladders) is drawn only within 30 m of the camera, and its small details within 48 m.
- Only buildings within 42 m cast shadows *(est.)*.
- It is checked every 0.4 s. Collision doesn't change: hidden parts are still solid.
- **Measured:** one whole frame on Low (shadow pass included), standing at the start, looking north, east, south and west. Counted in this environment's software renderer, so these are counts, not phone timings.

| | Draw calls | Triangles |
|---|---|---|
| Village | 766 / 543 / 360 / 449 | 789k / 693k / 629k / 672k |
| Town | 969 / 782 / 534 / 584 | 983k / 939k / 804k / 827k |

  The town costs 26–48% more draw calls and 23–36% more triangles than the village, for 4× the ground.

## Previews

`docs/dessert/previews/`:

- `town-top.jpg` and `town-village-top.jpg`: the town and the village from above, at the same scale.
- `town-ruins.jpg`, `town-fort.jpg`, `town-cemetery.jpg`, `town-threshing.jpg`: the new quarters close up.
- `alley-al05.jpg` and `alley-al04-sabat.jpg`: two of the alleys, one under its covered passage.
- `team-spectate.jpg` and `team-results.jpg`: a 3v3 match, watching a teammate after dying, and the results.

## What's left

- **Online:** team matches and the town are offline only.
- **5v5 in this cloud browser:** 5v5 runs out of memory compiling shaders in the headless software renderer used here. The GL counts stay flat, so this looks like the test environment, not a leak. 3v3 was run end to end. 5v5 still needs a look on a real device.
- **Frame time on Low:** not measured on a phone. This environment has no GPU, so frame times here say nothing about a phone.
- **Only one gate tower:** the fort quarter's gate has one tower; the second didn't fit beside the road.
