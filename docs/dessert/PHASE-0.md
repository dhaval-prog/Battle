# Dessert: Phase 0, reference analysis and masterplan

Status: done; one decision is waiting for the owner (the site scale, below). Nothing is built in the game
yet. Settings > Map > "Dessert" arrives with Phase 1 (terrain).

## What Phase 0 produced

| Deliverable | Where |
|---|---|
| Masterplan: every building, lane, space, well, tree, pole and object, in one coordinate system | `src/world/dessert/masterplan.js` |
| Fitted places (the drawn places, nudged so the labelled sizes fit) | `src/world/dessert/placement.js` (written by `tools/dessert/plan-fit.mjs`) |
| 1. Building inventory, 2. coordinate map, 4. road network, 5. market and courtyards, 6. wells, 7. environmental objects, 8. measured vs estimated | `docs/dessert/PHASE-0-inventory.md` (written by `tools/dessert/plan-report.mjs`) |
| 3. Site boundary | `SITE_OUTLINE_PX` in the masterplan (traced, rounded, irregular) |
| Plan over the blueprint, plan alone | `docs/dessert/previews/phase0-*.jpg` |
| Checks (overlaps, lanes through buildings, edge, open spaces, wells, lane network joined) | `tools/dessert/plan-check.mjs`, `tests/dessert-plan.test.mjs` |
| Reference images (the master blueprint is 08) | `docs/reference/desert-village/` |

The coordinate system: metres, X east, Y north, Z up, ground Z = 0, the site's middle at the origin. North is
the top of the blueprint.

## How the plan was made

Each item was read off the master blueprint (sheet 08) as a point in its pixels, and turned into metres by a
single site scale. Building sizes are the blueprint's labels where it gives them; otherwise they are
estimated from the drawing (90% of the drawn outline, because this oblique view also shows each building's
south and west walls). Heights come from the elevation sheets (04-07) where a building there can be matched;
the rest are estimated.

With the labelled sizes, some buildings come out larger than they are drawn. So a fitter starts every item
where it is drawn and pushes it only as far as it must to clear its neighbours, the lanes at their full
labelled width, the wells and the site's edge. A spring pulls everything back towards its drawn place.
Lanes give way a little too, and lanes that meet stay joined.

## Inventory in numbers

- 42 buildings: the 16 labelled ones (both BLDG 16s kept, as B16A Edge Dwelling and B16B Well House) and 26
  unlabelled ones with estimated sizes.
- 8 lanes: Lanes 1-5 (Lane 3 has an estimated width; the North Alley's two east arms are drawn but not
  named), the perimeter path and the well access path. They form one connected network.
- The Market Square (12.5 x 11.2 m), the west market cluster, the Central Courtyard (6.8 x 6.2 m) and the
  courtyard inside BLDG 05.
- 2 wells (1.8 m), 5 palms, 4 leafy trees, 4 electricity poles with wires, low walls, stone rings, crates and a
  barrel.

## The decision needed: the site scale

The brief and the plan sheets say the site is 42.5 x 38 m (about 1,280 m²). The labelled sizes don't fit
in that:

- At 42.5 x 38 m, the Courtyard House (10.2 m), North-East Fort (9.2 m), Well House (8.8 m), South Bastion
  (8.2 m) and Market Square (12.5 x 11.2 m) are about twice the size they are drawn. As drawn, 43 pairs of
  buildings overlap and lanes run through buildings 57 times. Even after the fitter moves buildings up to
  12.8 m from where they are drawn, 18 overlaps remain and 15 buildings stand outside the site's edge (see
  `previews/phase0-plan-over-blueprint-42.5x38.jpg`).
- Sheet 02 gives a base of 1.20 x 1.05 m at 1:50, which is 60 x 52.5 m. At that size most labelled buildings
  match their drawn size, and the lane widths match the gaps drawn between buildings. Everything fits with no
  overlaps, no lane through a building and nothing outside the edge. The largest move is 5.2 m (the unlabelled
  U27, beside the market), and most moves are under 3 m (see
  `previews/phase0-plan-over-blueprint-60x52.5.jpg`).
- The 1,280 m² area doesn't hold either: the drawn outline at 42.5 x 38 m has about 1,430 m². At
  60 x 52.5 m it has about 2,790 m².

The masterplan uses 60 x 52.5 m (`SITE.use = 'sheet02'`). Switching to 42.5 x 38 m is one line, but it
would mean shrinking the big labelled buildings or dropping some of the small ones. For comparison, the game's
other desert map ("Desert town") is 64 m square.

## Readings and judgement calls (also noted per item in the masterplan)

- **BLDG 01** is labelled 6.2 x 6.8. It is drawn wider than deep, so 6.8 m is taken east-west.
- **BLDG 02 and BLDG 19** are drawn as one complex. BLDG 19 (9.2 x 7.2) is read as the fortified part, joined
  to the south side of BLDG 02.
- **BLDG 05**: the plan's label reads 10.2 x 9.8 and the brief says 10.2 x 6.8. The brief is used.
- **BLDG 21 and BLDG 22**: their pointers end on open ground (by the east palms, and beside the east pole). No
  building is drawn there, so they are placed at those spots at their labelled sizes.
- **Wells**: the plan's two WELL labels point at a roof and at a path. The wells are put at the two stone rings
  the plan draws (south-west and south-east), which match sheets 03, 04 and 07. The brief puts WELL 01
  "eastern-central"; the south-east ring is the nearest drawn well to that.
- **Lane 1** is drawn in two pieces: a north piece from the North Alley down to Lane 3, and a south piece from
  Lane 3 past the market, between BLDG 09 and BLDG 12, to the south edge. Lane 3's width (2.6 m) is estimated.
- **B03 (Two-Storey)** is 9.8 m high: the elevation sheets give that height for the tall building at the back,
  whose footprint (5.4-5.5 m) matches BLDG 03.
- The scale bar on sheet 08 (20 m) agrees with neither size, so it isn't used.

## Remaining estimates

Every unlabelled building's footprint, most heights, Lane 3's width and the North Alley's east arms, the west
market cluster, the courtyard inside BLDG 05, tree heights, and the low walls, crates and barrel. They are
listed as estimated in the inventory.

## Re-running

```bash
node tools/dessert/plan-fit.mjs
node tools/dessert/plan-check.mjs sheet02 /tmp/plan.json
python3 tools/dessert/plan-overlay.py /tmp/plan.json /tmp/plan.png
node tools/dessert/plan-report.mjs
```
