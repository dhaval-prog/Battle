# Dessert: the Phase 7 audit

Written by `node tools/dessert/audit.mjs --write` from the built scene (the game's own `buildDessert()`): every number below is measured on what was built, not read back from the masterplan. Sizes are metres, plan frame (x east, y north).

## 7.1 Dimensional audit

### The site

| | Width | Depth | Area |
|---|---|---|---|
| Brief (the plan sheets’ arrows) | 42.5 | 38 | ≈ 1280 m² |
| Built (scale `sheet02`, sheet 02: 60 × 52.5) | 60.13 | 53.53 | 2863 m² |
| The traced blueprint outline at that scale | 60 | 52.5 | 2792 m² |
| The built outline brought to the brief’s scale | 42.59 | 38.75 | 1468 m² |

**Known deviation, approved by the user.** The brief gives 42.5 × 38 m (≈ 1,280 m²), but at that size the labelled buildings (Courtyard House 10.2 m, North-East Fort 9.2 m, Well House 8.8 m) and the 12.5 × 11.2 m Market Square come out about twice the size the blueprint draws them and overlap their neighbours (PHASE-0.md). Sheet 02 (1:50, base 1.20 × 1.05 m) gives 60 × 52.5 m, at which every labelled size fits as drawn; the user chose it ("Go with 60 × 52.5 m"). Everything else in the brief (footprints, lanes, market, courtyard, wells) is built to its stated metres at this scale. The settlement’s shape does not depend on the scale: brought back to the brief’s scale the built outline is 42.59 × 38.75 m, 0.21% and 1.97% over the brief’s box (the edge bulges round the edge buildings and the Central Courtyard). The brief’s area (1,280 m²) fills 79% of its own box; the blueprint’s traced outline fills 89% of its box, so at the brief’s scale the drawing itself gives about 1431 m²: the 1,280 is the brief’s estimate, not the drawing’s outline.

### Labelled and unlabelled footprints (the walls’ ground course with any outside stair or balcony, in each building’s own frame)

| ID | Name | Size from | Plan w × d | Built w × d | Δw | Δd | Walls alone (stair / balcony strip) | Rotation (plan / built) |
|---|---|---|---|---|---|---|---|---|
| B01 | North Gate | label | 6.8 × 6.2 | 6.84 × 6.24 | 0.04 | 0.04 |  | 5° / 5° |
| B02 | Residential | label | 5.2 × 4.8 | 5.23 × 4.81 | 0.03 | 0.01 |  | 16° / 16° |
| B03 | Two-Storey | label | 5.5 × 5 | 5.53 × 5.01 | 0.03 | 0.01 |  | 14° / 14° |
| B05 | Courtyard House | label | 10.2 × 6.8 | 10.25 × 6.83 | 0.05 | 0.03 |  | 10° / 10° |
| B06 | Granary | label | 6 × 4.5 | 6.01 × 4.53 | 0.01 | 0.03 |  | 19° / 19° |
| B09 | Terroster Home | label | 7.8 × 6.2 | 7.82 × 6.22 | 0.02 | 0.02 | 6.83 × 6.22 (stair) | 8° / 8° |
| B11 | Workshop | label | 5.2 × 4.8 | 5.23 × 4.81 | 0.03 | 0.01 |  | 6° / 6° |
| B12 | South Bastion | label | 8.2 × 6.4 | 8.23 × 6.42 | 0.03 | 0.02 |  | 12° / 12° |
| B14 | East Residence | label | 7 × 6.5 | 7.04 × 6.53 | 0.04 | 0.03 |  | 16° / 16° |
| B15 | Small House | label | 4.5 × 5.3 | 4.51 × 5.32 | 0.01 | 0.02 |  | 10° / 10° |
| B16A | Edge Dwelling | label | 5.1 × 5.2 | 5.12 × 5.23 | 0.02 | 0.03 |  | 18° / 18° |
| B16B | Well House | label | 8.8 × 5.2 | 8.82 × 5.22 | 0.02 | 0.02 |  | 18° / 18° |
| B19 | North-East Fort | label | 9.2 × 7.2 | 9.32 × 7.2 | 0.12 | 0 | 8.21 × 7.2 (balcony) | 16° / 16° |
| B20 | Quarter House | label | 5.8 × 5.2 | 5.83 × 5.2 | 0.03 | 0 |  | 8° / 8° |
| B21 | Alley Home | label | 4.8 × 4 | 4.82 × 4.01 | 0.02 | 0.01 |  | 10° / 10° |
| B22 | Small Shed | label | 3.2 × 3.5 | 3.21 × 3.54 | 0.01 | 0.04 |  | 10° / 10° |
| U01 | North House | est. | 4.1 × 3.8 | 4.12 × 3.83 | 0.02 | 0.03 |  | 8° / 8° |
| U02 | North Lane House | est. | 5 × 3.8 | 5.01 × 3.83 | 0.01 | 0.03 |  | 5° / 5° |
| U03 | North-West House | est. | 4.3 × 3.8 | 4.3 × 3.83 | 0 | 0.03 |  | 22° / 22° |
| U04 | West House | est. | 5.8 × 5 | 5.84 × 5.02 | 0.04 | 0.02 |  | 20° / 20° |
| U05 | West Lean-to | est. | 1.6 × 1.6 | 1.6 × 1.62 | 0 | 0.02 |  | 20° / 20° |
| U06 | Store Cube | est. | 1.8 × 1.8 | 1.82 × 1.8 | 0.02 | 0 |  | 8° / 8° |
| U07 | Stepped House | est. | 5.2 × 4.5 | 5.22 × 4.52 | 0.02 | 0.02 |  | 8° / 8° |
| U08 | Arched House | est. | 4.5 × 5 | 4.5 × 5.04 | 0 | 0.04 |  | 10° / 10° |
| U09 | Awning House | est. | 4.5 × 5 | 4.53 × 5.01 | 0.03 | 0.01 |  | 12° / 12° |
| U10 | Small Block | est. | 2.2 × 2.2 | 2.22 × 2.21 | 0.02 | 0.01 |  | 10° / 10° |
| U11 | Lane Cube | est. | 4.1 × 4 | 4.12 × 4.02 | 0.02 | 0.02 |  | 15° / 15° |
| U11a | Lane Cube Annex | est. | 2 × 2 | 2.02 × 2.02 | 0.02 | 0.02 |  | 15° / 15° |
| U13 | Crenellated House | est. | 4.7 × 5.2 | 4.74 × 5.22 | 0.04 | 0.02 |  | 15° / 15° |
| U14 | Balcony House | est. | 5 × 5 | 5.1 × 5.02 | 0.1 | 0.02 | 4.12 × 5.02 (balcony) | 15° / 15° |
| U15 | Twin House (rear) | est. | 3.6 × 3.4 | 3.63 × 3.41 | 0.03 | 0.01 |  | 15° / 15° |
| U16 | Twin House (front) | est. | 4 × 3.8 | 4 × 3.82 | 0 | 0.02 |  | 15° / 15° |
| U17 | Walled Compound | est. | 8 × 6.4 | 8.02 × 6.44 | 0.02 | 0.04 |  | 20° / 20° |
| U18 | Well Lane House | est. | 5 × 4.5 | 5.03 × 4.52 | 0.03 | 0.02 |  | 18° / 18° |
| U19 | Market Hall | est. | 4.7 × 5 | 4.71 × 5 | 0.01 | 0 | 4.71 × 4.1 (balcony) | 10° / 10° |
| U20 | Market Block | est. | 4 × 4 | 4.02 × 4.02 | 0.02 | 0.02 |  | 10° / 10° |
| U22 | Courtyard Pair | est. | 5.4 × 5.4 | 5.44 × 5.42 | 0.04 | 0.02 |  | 8° / 8° |
| U23 | Market West House | est. | 4.7 × 4.5 | 4.72 × 4.52 | 0.02 | 0.02 |  | 8° / 8° |
| U24 | Long Low House | est. | 5.6 × 2.7 | 5.62 × 2.72 | 0.02 | 0.02 |  | 8° / 8° |
| U25 | South-West House | est. | 4.9 × 4.9 | 4.91 × 4.93 | 0.01 | 0.03 |  | 8° / 8° |
| U26 | South Long House | est. | 6.5 × 4 | 6.53 × 4.04 | 0.03 | 0.04 |  | 12° / 12° |
| U27 | Market South House | est. | 5.4 × 4.1 | 5.43 × 4.12 | 0.03 | 0.02 | 4.44 × 4.12 (stair) | 12° / 12° |

All 42 footprints are built at their planned rotation. On the 16 labelled buildings the largest differences are B19 0.12 m, B05 0.05 m, B01 0.04 m; the North-East Fort’s is its west balcony’s rail, which stands 0.12 m past the 9.2 m wall line (a projection, as drawn; the Balcony House’s, unlabelled, stands 0.1 m past). A footprint with an outside stair or a balcony keeps it on a strip inside the label (phase 3), so its walls alone are smaller.

### Lanes (core width: the walked strip, without the faded edges)

| Lane | Brief | Built core (min–max) | With wandering edges | Share within the brief | Length |
|---|---|---|---|---|---|
| LANE1 Main Central Lane | 3.5–4.2  | 3.5–4.05 | 3.61–4.32 | 100% | 40.55 m |
| LANE2 North Alley | 2.4  | 2.4–2.4 | 2.51–2.82 | 100% | 26.9 m |
| LANE2B North Alley (east arms) | 2.4 (est.) | 2.4–2.4 | 2.43–2.76 | 100% | 35.22 m |
| LANE3 Central Connecting Passage | 2.6 (est.) | 2.6–2.6 | 2.66–2.98 | 100% | 44.45 m |
| LANE4 South-West Passage | 2.1  | 2.1–2.1 | 2.21–2.52 | 100% | 21.72 m |
| LANE5 West Alley | 1.8–2.2  | 1.85–2.15 | 2.08–2.48 | 100% | 16.34 m |
| PERIM Perimeter Circulation Path | 1.8  | 1.8–1.8 | 1.86–2.13 | 100% | 37.99 m |
| WELLPATH Well Access Path | 2  | 2–2 | 2.11–2.4 | 100% | 17.24 m |

### Market, courtyards and wells

| Space | Brief | Built | Clear of buildings | Items (stalls) |
|---|---|---|---|---|
| MARKET Market Square | 12.5 × 11.2 | 12.5 × 11.2 | 100% | 13 (7) |
| MARKET_W Market (west cluster) | est. | 5 × 5 | 100% | 6 (0) |
| COURT_C Central Courtyard | 6.8 × 6.2 | 6.8 × 6.2 | 100% | 13 (0) |
| COURT_B05 Courtyard of BLDG 05 | est. | 4.2 × 2.4 | inside BLDG 05 (its open middle) | 6 (0) |

| Well | Brief diameter | Built (outer stone) | Reached by |
|---|---|---|---|
| WELL01 South-East Well | 1.8 | 1.81 | PERIM, WELLPATH |
| WELL02 South-West Well | 1.8 | 1.81 | LANE4 |

## 7.2 Spatial audit

- Building footprints overlapping (other than the pairs drawn wall to wall: B02+B19, B12+U26, U11+U11a, U04+U05): none — pass
- Gap from each building to its nearest neighbour: min 0.09, median 0.1, max 3.6 m (pairs under 1.2 m: B01+U01 0.1; B01+U02 0.1; B02+B19 0.09 joined; B05+B11 0.37; B05+U22 0.11; B05+U23 0.1; B06+U17 0.71; B06+U18 0.1; B09+U24 0.1; B09+U25 0.1; B11+U22 0.1; B11+U25 0.11; B12+B15 0.1; B14+B16A 0.09; B14+B22 0.1; B14+U18 0.52; B14+U27 0.1; B15+B16B 0.09; B15+U26 0.11; B16A+U27 0.11; B16B+U26 0.67; B19+B20 0.11; B21+B22 0.09; U02+U03 0.11; U03+U04 0.1; U04+U05 0.1 joined; U06+U07 0.69; U07+U09 0.1; U07+U11 0.11; U08+U10 0.25; U09+U10 1.04; U09+U11a 0.3; U11+U11a 0.1 joined; U13+U14 0.1; U14+U15 0.1; U14+U16 1.17; U15+U16 0.09; U17+U18 0.44; U17+U20 0.12; U19+U20 0.42; U23+U24 0.1)
- Every building inside the site edge: pass; the closest to the edge: B02 1.19 m, B01 1.34 m, B16B 1.35 m, B03 1.37 m, B15 1.37 m
- Lane centre lines inside a building: none — pass
- Road network in one piece: pass (LANE1 → LANE2, LANE2B, LANE3, LANE4; LANE2 → LANE1, LANE2B; LANE2B → LANE1, LANE2, LANE3; LANE3 → LANE1, LANE2B, LANE5, PERIM; LANE4 → LANE1; LANE5 → LANE3; PERIM → LANE3, WELLPATH; WELLPATH → PERIM)
- Lane ends that meet nothing and stop short of the edge: LANE2/1 end, WELLPATH/1 start (the blueprint draws both so: the North Alley’s west end stops among the north-west houses, and the Well Access Path starts in the open ground south-east of the market)

| Tree / pole | Kind | Built at | Drawn at | Moved | Nearest wall | Inside |
|---|---|---|---|---|---|---|
| T01 | palm | -4.71, 24.56 | -5.68, 23.7 | 1.3 (phase 5 fix) | 0.84 | yes |
| T02 | palm | -19.48, 14.6 | -18.49, 14.7 | 1 (phase 5 fix) | 0.82 | yes |
| T03 | palm | 14.23, 24.34 | 14.23, 26.34 | 2 (phase 5 fix) | 0.84 | yes |
| T04 | palm | 11.8, -2.33 | 10.88, -3.1 | 1.2 (phase 5 fix) | 0.82 | yes |
| T05 | palm | 16.6, -16.98 | 15.41, -19.57 | 2.85 (phase 5 fix) | 0.86 | yes |
| T06 | leafy | -27.16, 5.47 | -27.16, 5.47 | 0 | 2.34 | yes |
| T07 | leafy | -17.61, 5.91 | -17.11, 5.91 | 0.5 (phase 5 fix) | 1.03 | yes |
| T08 | leafy | -25.5, -12.73 | -25.19, -8.59 | 4.15 (phase 5 fix) | 3.32 | yes |
| T09 | leafy | 19.86, -2.51 | 18.37, -3.76 | 1.94 (phase 5 fix) | 1 | yes |
| P01 | pole | -22.58, 19.64 | -23.02, 20.19 | 0.7 (phase 5 fix) | 1.45 | yes |
| P02 | pole | -27.12, 13.3 | -27.75, 13.6 | 0.7 (phase 5 fix) | 2.09 | yes |
| P03 | pole | 21.98, 0.45 | 24.09, 3.05 | 3.35 (phase 5 fix) | 0.6 | yes |
| P04 | pole | 26.19, -9.12 | 26.06, -8.59 | 0.55 (phase 5 fix) | 0.6 | yes |

A tree or pole that moved was moved in phase 5 (masterplan.js PLACEMENT_FIXES, each with its reason) because the fit had put a building, a lane or a doorway on its drawn spot.

## 7.3 Visual audit (counts, silhouette, open space)

- Buildings: 16 labelled + 26 unlabelled = 42 (masterplan 42) — pass
- Lane pieces: 10 (masterplan 10) — pass
- Market: 7 stalls, 19 items in all; wells 2; trees 9; poles 4 with 2 wire spans; plants 24; edge details 39; objects 13
- Silhouette: the built edge is on average 0.4 m off the traced blueprint outline (93% of it within 1 m); it bulges out at most 4.36 m (round the edge buildings and the Central Courtyard, phase 1/4) and in at most 0.31 m.
- Open space: 38% of the site is under a building as built, 38% with every footprint at its drawn place (open 62% vs 62%): the density is the drawing’s.

