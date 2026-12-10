// Dessert (Settings > Map): the desert village rebuilt from the reference drawings in
// docs/reference/desert-village/ (the master blueprint is 08-top-down-full-plan-building-ids.png).
//
// PHASE 0: the masterplan. Pure data, no three.js: every later phase builds from this file, so a building,
// lane, well, tree or pole is moved or resized here and nowhere else.
//
// How positions are kept. Each item is placed where the master blueprint draws it, as a point in that
// picture's pixels (`px`: the middle of its footprint, read off the 2688 x 1512 image), and turned to metres by
// one site scale (SITE below). So the whole layout keeps the drawing's arrangement whatever the scale is, and
// changing the scale is one number. Sizes are in metres: the blueprint's labels where it gives them
// (`measured: true`), otherwise estimated from the drawing at the chosen scale (`measured: false`).
//
// World frame (fixed for every phase): metres, X east, Y north, Z up, ground Z = 0, the site's middle at the
// origin. three.js is Y-up, so a builder maps (x, y, z) -> three (x, z, -y). Rotations are degrees
// counter-clockwise seen from above (north up), about the footprint's middle; a footprint's `w` runs along
// its own X (east-west before turning) and `d` along its own Y.

// The site scale. The drawings disagree: the plan's own arrows say 42.5 x 38 m, but at that size the labelled
// buildings (Courtyard House 10.2 m, North-East Fort 9.2 m, Well House 8.8 m, Market Square 12.5 x 11.2 m)
// come out about twice the size they are drawn and overlap their neighbours. Sheet 02 (1:50, base 1.20 x
// 1.05 m) gives 60 x 52.5 m, at which the labelled sizes and lane widths match the drawing. Both are kept;
// SITE.use picks one (see docs/dessert/PHASE-0.md).
import { PLACEMENT } from './placement.js';

export const SCALES = {
  labelled: { w: 42.5, d: 38.0, note: 'the plan sheets\' "base diameter" arrows' },
  sheet02: { w: 60.0, d: 52.5, note: 'sheet 02: base 1.20 x 1.05 m at 1:50' },
};
export const SITE = {
  use: 'sheet02',
  // The site outline's bounding box in the blueprint's pixels (traced: SITE_OUTLINE_PX).
  px: { x0: 578, x1: 2100, y0: 162, y1: 1357 },
};

// Pixels -> metres for a scale (default: SITE.use).
export function toWorld([px, py], scale = SCALES[SITE.use]) {
  const { x0, x1, y0, y1 } = SITE.px;
  const kx = scale.w / (x1 - x0), ky = scale.d / (y1 - y0);
  return [+((px - (x0 + x1) / 2) * kx).toFixed(2), +(((y0 + y1) / 2 - py) * ky).toFixed(2)];
}
// Where an item stands, in metres: its fitted place (placement.js, written by tools/dessert/plan-fit.mjs: the
// drawn place nudged only as far as the labelled sizes need) or else where it is drawn.
export function placed(item, scaleName = SITE.use) {
  return PLACEMENT_FIXES[scaleName]?.[item.id]?.at ?? PLACEMENT[scaleName]?.[item.id] ?? toWorld(item.px, SCALES[scaleName]);
}
// Corrections to the fit, made by a later phase and kept here with the reason (placement.js is written by the
// fitter, so it is not edited by hand).
export const PLACEMENT_FIXES = {
  sheet02: {
    // Phase 4: the fit had put the Central Courtyard 86% past the site's edge (west of the Courtyard Pair, U22,
    // which the fit had moved onto the drawn courtyard). It is moved 5.1 m, to the nearest place that is clear
    // of every building (U22 to the north, BLDG 11 to the east) and keeps the site 60 m wide; the edge bulges
    // out round it (terrain.js), as it does round the buildings.
    COURT_C: { at: [-25.5, -12.85], was: [-29.17, -9.37], phase: 4 },
    // Phase 4: the Courtyard House's court is the open middle of BLDG 05, so it stands where the house does (it
    // had no fitted place, so it was drawn at its unfitted point, 3.8 m off the house).
    COURT_B05: { at: [-15.18, -4.2], was: [-11.59, -3.1], phase: 4 },
    // Phase 5: trees, poles and small objects are drawn, not fitted, so where the fit moved a building onto one
    // (or a lane, a doorway or the edge runs through it) it goes to the nearest place that is clear: a trunk
    // 0.8 m (palm) or 1.0 m (leafy tree) off every building, 0.5-0.6 m off every lane, 1.6 m off every
    // doorway and inside the edge; a pole 0.6 m off buildings and 0.4 m off lanes. `was` is where it is drawn.
    T01: { at: [-4.71, 24.56], was: [-5.68, 23.7], phase: 5, why: 'in U01 (fitted)' },
    T02: { at: [-19.48, 14.6], was: [-18.49, 14.7], phase: 5, why: 'too close to U02 and a doorway' },
    T03: { at: [14.23, 24.34], was: [14.23, 26.34], phase: 5, why: 'past the north edge' },
    T04: { at: [11.8, -2.33], was: [10.88, -3.1], phase: 5, why: 'among the market\'s stalls' },
    T05: { at: [16.6, -16.98], was: [15.41, -19.57], phase: 5, why: 'in BLDG 16B (fitted)' },
    T07: { at: [-17.61, 5.91], was: [-17.11, 5.91], phase: 5, why: 'against U09' },
    // (the court's tree: it moves with the Central Courtyard it stands in, keeping its place in it)
    T08: { at: [-25.5, -12.73], was: [-25.19, -8.59], phase: 5, why: 'in U22 (fitted); the Central Courtyard moved' },
    T09: { at: [19.86, -2.51], was: [18.37, -3.76], phase: 5, why: 'against U18' },
    P01: { at: [-22.58, 19.64], was: [-23.02, 20.19], phase: 5, why: 'just past the north-west edge' },
    P02: { at: [-27.12, 13.3], was: [-27.75, 13.6], phase: 5, why: 'just past the west edge' },
    P03: { at: [21.98, 0.45], was: [24.09, 3.05], phase: 5, why: 'in BLDG 21 (fitted)' },
    P04: { at: [26.19, -9.12], was: [26.06, -8.59], phase: 5, why: 'on the Perimeter Circulation Path' },
    W01: { at: [0.98, 8.15], was: [0.24, 6.13], phase: 5, why: 'across the Main Road' },
    // (no place for all 5.6 m of it nearer: it is moved to the far side of the South-West Passage and laid
    // square to the grid, 0.4 m inside the edge, 0.3 m off the lanes and 1 m off the doorways)
    W02: { at: [-9.64, -24.99], rot: 0, was: [-5.87, -21.55], phase: 5, why: 'across the Main Road\'s end and the South-West Passage' },
    C01: { at: [-21.48, -14.38], was: [-20.85, -14.08], phase: 5, why: 'in BLDG 11\'s wall' },
    // Alleys (docs/dessert/CHANGES-3.md): where two buildings faced each other along a wall with a gap too narrow
    // to walk (or none), one was moved straight away from the other until the gap is 1.5 m, clear of every other
    // building, lane, open space, well and trunk (tools/dessert/alleys.mjs, which writes these). Nothing removed.
    B16B: { at: [15.49, -21.85], was: [15.23, -21.06], phase: 'alleys', why: 'an alley to U26 (the gap was 0.67 m)' },
  },
};
// An item's turn (degrees): its fix's, if it was turned, or as drawn.
export function placedRot(item, scaleName = SITE.use) {
  return PLACEMENT_FIXES[scaleName]?.[item.id]?.rot ?? item.rot ?? 0;
}
// A lane's centre lines in metres: fitted, or as drawn. Lanes that meet share their meeting point.
export const PLACEMENT_IDS = new Set(Object.keys(PLACEMENT[SITE.use] ?? {}));
export function lanePaths(lane, scaleName = SITE.use) {
  if (lane.m) return lane.m; // (an alley: in metres already)
  return PLACEMENT[scaleName]?.lanes?.[lane.id] ?? lane.paths.map((p) => p.map((q) => toWorld(q, SCALES[scaleName])));
}
export function metresPerPixel(scale = SCALES[SITE.use]) {
  const { x0, x1, y0, y1 } = SITE.px;
  return { x: scale.w / (x1 - x0), y: scale.d / (y1 - y0) };
}

// The site's edge, traced round the blueprint's outline (clockwise from the north-west). Rounded and
// irregular: never a rectangle.
export const SITE_OUTLINE_PX = [
  [720, 320], [800, 250], [900, 205], [1000, 185], [1200, 170], [1400, 162], [1600, 170], [1800, 185],
  [1900, 205], [1950, 250], [1990, 320], [2020, 380], [2055, 450], [2075, 550], [2090, 700], [2098, 850],
  [2100, 1000], [2095, 1150], [2070, 1240], [2010, 1290], [1900, 1330], [1750, 1345], [1500, 1355],
  [1250, 1357], [1000, 1350], [900, 1320], [800, 1260], [730, 1180], [690, 1100], [650, 1000], [620, 900],
  [590, 800], [578, 700], [580, 600], [600, 500], [650, 400],
];

// BUILDINGS. id, name, px (footprint middle), rot, w x d (m), h (m, to the roof slab; parapets on top),
// measured (w and d from a label), type, roof, features, and where the label's numbers came from.
// Heights come from the elevation sheets (04-07) where a building there can be matched, else estimated.
export const BUILDINGS = [
  // Labelled on the master blueprint (08). Its BLDG 16 is used twice: both are kept, as 16A and 16B.
  { id: 'B01', name: 'North Gate', px: [1072, 255], rot: 5, w: 6.8, d: 6.2, h: 5.6, measured: true, type: 'gatehouse', roof: 'flat, stepped (low west block, taller east block)', features: ['two blocks', 'parapet', 'doorway south'], note: 'label 6.2 x 6.8: drawn wider than deep, so 6.8 east-west' },
  { id: 'B02', name: 'Residential', px: [1765, 245], rot: 16, w: 5.2, d: 4.8, h: 5.4, measured: true, type: 'house', roof: 'flat, parapet', features: ['doorway west', 'the north block of the fort complex: B19 adjoins its south side'] },
  { id: 'B03', name: 'Two-Storey', px: [1520, 262], rot: 14, w: 5.5, d: 5.0, h: 9.8, measured: true, type: 'house, two storeys', roof: 'flat, parapet', features: ['two floors', 'tallest building (sheets 04-07: 9.8 m)'] },
  { id: 'B05', name: 'Courtyard House', px: [1045, 830], rot: 10, w: 10.2, d: 6.8, h: 4.8, measured: true, type: 'courtyard house', roof: 'flat ring round an open courtyard, crenellated parapet', features: ['open courtyard in the middle', 'arched windows', 'sheet 07 "courtyard wing" 4.8 m high, 10.2 m long'], note: 'plan label reads 10.2 x 9.8; the brief says 10.2 x 6.8, used here' },
  { id: 'B06', name: 'Granary', px: [1772, 600], rot: 19, w: 6.0, d: 4.5, h: 3.2, measured: true, type: 'granary (walled yard)', roof: 'open walled enclosure, crenellated', features: ['thick perimeter walls', 'raised wall with crenellations'] },
  { id: 'B09', name: 'Terroster Home', px: [1160, 1140], rot: 8, w: 7.8, d: 6.2, h: 4.2, measured: true, type: 'house', roof: 'flat, parapet', features: ['outside stair (east)', 'doorway south'] },
  { id: 'B11', name: 'Workshop', px: [872, 1100], rot: 6, w: 5.2, d: 4.8, h: 3.8, measured: true, type: 'workshop', roof: 'flat', features: ['wide doorway', 'crates by the west wall'] },
  { id: 'B12', name: 'South Bastion', px: [1375, 1165], rot: 12, w: 8.2, d: 6.4, h: 5.0, measured: true, type: 'bastion', roof: 'flat, crenellated parapet', features: ['thick walls', 'fortified look', 'L-shaped (west and south wings)'] },
  { id: 'B14', name: 'East Residence', px: [1850, 930], rot: 16, w: 7.0, d: 6.5, h: 5.2, measured: true, type: 'house', roof: 'flat, parapet', features: ['small annex west', 'sheet 07: 5.2 m'] },
  { id: 'B15', name: 'Small House', px: [1560, 1225], rot: 10, w: 4.5, d: 5.3, h: 3.8, measured: true, type: 'house', roof: 'flat', features: ['doorway west', 'sheet 07 "foreground right house" 3.8 m'] },
  { id: 'B16A', name: 'Edge Dwelling', px: [1845, 1050], rot: 18, w: 5.1, d: 5.2, h: 4.4, measured: true, type: 'house', roof: 'flat, parapet', features: ['blueprint BLDG 16 (the north one)'] },
  { id: 'B16B', name: 'Well House', px: [1830, 1180], rot: 18, w: 8.8, d: 5.2, h: 4.0, measured: true, type: 'house, stepped blocks', roof: 'flat, stepped', features: ['blueprint BLDG 16 (the south one)', 'porch with a canopy', 'by the south-east well'] },
  { id: 'B19', name: 'North-East Fort', px: [1800, 390], rot: 16, w: 9.2, d: 7.2, h: 7.2, measured: true, type: 'fort', roof: 'flat, crenellated parapet', features: ['wooden balcony (west)', 'crenellations', 'sheet 06 "terrace complex" 7.2 m'], note: 'drawn as one complex with B02; 9.2 x 7.2 read as the whole fortified part south of B02' },
  { id: 'B20', name: 'Quarter House', px: [1945, 500], rot: 8, w: 5.8, d: 5.2, h: 4.4, measured: true, type: 'house', roof: 'flat', features: ['small annex west'] },
  { id: 'B21', name: 'Alley Home', px: [1960, 625], rot: 10, w: 4.8, d: 4.0, h: 3.8, measured: true, type: 'house', roof: 'flat', features: ['the label points at open ground by the east palms: placed there'] },
  { id: 'B22', name: 'Small Shed', px: [1975, 770], rot: 10, w: 3.2, d: 3.5, h: 2.6, measured: true, type: 'shed', roof: 'flat', features: ['the label points beside the east pole: placed there'] },

  // Not labelled: sized from the drawing (estimates): 90% of the drawn outline, which in this oblique view also
  // shows the south and west walls.
  { id: 'U01', name: 'North House', px: [1280, 290], rot: 8, w: 4.1, d: 3.8, h: 5.0, measured: false, type: 'house', roof: 'flat, stepped', features: ['arched windows', 'west annex', 'doorway south'] },
  { id: 'U02', name: 'North Lane House', px: [1022, 378], rot: 5, w: 5.0, d: 3.8, h: 4.4, measured: false, type: 'house', roof: 'flat', features: ['doorway south'] },
  { id: 'U03', name: 'North-West House', px: [845, 345], rot: 22, w: 4.3, d: 3.8, h: 4.0, measured: false, type: 'house', roof: 'flat', features: ['doorway south'] },
  { id: 'U04', name: 'West House', px: [755, 520], rot: 20, w: 5.8, d: 5.0, h: 4.8, measured: false, type: 'house, two blocks', roof: 'flat, stepped', features: ['rear block north-east', 'windows west'] },
  { id: 'U05', name: 'West Lean-to', px: [840, 528], rot: 20, w: 1.6, d: 1.6, h: 2.4, measured: false, type: 'lean-to', roof: 'sloped boards', features: [] },
  { id: 'U06', name: 'Store Cube', px: [975, 505], rot: 8, w: 1.8, d: 1.8, h: 2.8, measured: false, type: 'store', roof: 'flat', features: [] },
  { id: 'U07', name: 'Stepped House', px: [1110, 540], rot: 8, w: 5.2, d: 4.5, h: 4.6, measured: false, type: 'house', roof: 'flat, notched corner', features: ['doorway south', 'door shelter'] },
  { id: 'U08', name: 'Arched House', px: [790, 700], rot: 10, w: 4.5, d: 5.0, h: 5.4, measured: false, type: 'house, two storeys', roof: 'flat', features: ['arched openings south', 'awning'] },
  { id: 'U09', name: 'Awning House', px: [990, 630], rot: 12, w: 4.5, d: 5.0, h: 4.6, measured: false, type: 'house', roof: 'flat', features: ['awning south', 'arched door'] },
  { id: 'U10', name: 'Small Block', px: [930, 742], rot: 10, w: 2.2, d: 2.2, h: 2.8, measured: false, type: 'store', roof: 'flat', features: ['arched doorway'] },
  { id: 'U11', name: 'Lane Cube', px: [1235, 630], rot: 15, w: 4.1, d: 4.0, h: 4.0, measured: false, type: 'house', roof: 'flat', features: ['annex west (U11a)'] },
  { id: 'U11a', name: 'Lane Cube Annex', px: [1160, 655], rot: 15, w: 2.0, d: 2.0, h: 2.6, measured: false, type: 'annex', roof: 'flat', features: [] },
  { id: 'U13', name: 'Crenellated House', px: [1318, 475], rot: 15, w: 4.7, d: 5.2, h: 5.0, measured: false, type: 'house', roof: 'flat, crenellated parapet', features: ['inner raised block'] },
  { id: 'U14', name: 'Balcony House', px: [1450, 515], rot: 15, w: 5.0, d: 5.0, h: 5.6, measured: false, type: 'house, two storeys', roof: 'flat', features: ['wooden balcony west', 'canopy'] },
  { id: 'U15', name: 'Twin House (rear)', px: [1600, 385], rot: 15, w: 3.6, d: 3.4, h: 4.0, measured: false, type: 'house', roof: 'flat', features: [] },
  { id: 'U16', name: 'Twin House (front)', px: [1665, 450], rot: 15, w: 4.0, d: 3.8, h: 4.6, measured: false, type: 'house', roof: 'flat', features: ['doorway south'] },
  { id: 'U17', name: 'Walled Compound', px: [1530, 700], rot: 20, w: 8.0, d: 6.4, h: 2.6, measured: false, type: 'walled yard with a house', roof: 'crenellated perimeter wall; inner house flat roof (4.4 m)', features: ['long crenellated walls', 'inner house'] },
  { id: 'U18', name: 'Well Lane House', px: [1735, 795], rot: 18, w: 5.0, d: 4.5, h: 4.4, measured: false, type: 'house', roof: 'flat', features: ['the plan\'s first WELL label points at this roof'] },
  { id: 'U19', name: 'Market Hall', px: [1235, 850], rot: 10, w: 4.7, d: 5.0, h: 6.0, measured: false, type: 'house, two storeys', roof: 'flat', features: ['wooden balcony south', 'shop front'] },
  { id: 'U20', name: 'Market Block', px: [1360, 805], rot: 10, w: 4.0, d: 4.0, h: 5.0, measured: false, type: 'house', roof: 'flat', features: ['hut south (market)'] },
  { id: 'U22', name: 'Courtyard Pair', px: [885, 960], rot: 8, w: 5.4, d: 5.4, h: 4.2, measured: false, type: 'house, two blocks', roof: 'flat, stepped', features: ['annex east'] },
  { id: 'U23', name: 'Market West House', px: [1120, 930], rot: 8, w: 4.7, d: 4.5, h: 4.0, measured: false, type: 'house', roof: 'flat', features: [] },
  { id: 'U24', name: 'Long Low House', px: [1080, 1035], rot: 8, w: 5.6, d: 2.7, h: 2.8, measured: false, type: 'house', roof: 'flat', features: [] },
  { id: 'U25', name: 'South-West House', px: [1025, 1195], rot: 8, w: 4.9, d: 4.9, h: 4.0, measured: false, type: 'house', roof: 'flat', features: ['windows west'] },
  { id: 'U26', name: 'South Long House', px: [1500, 1080], rot: 12, w: 6.5, d: 4.0, h: 3.6, measured: false, type: 'house', roof: 'flat', features: ['joins B12 on its west'] },
  { id: 'U27', name: 'Market South House', px: [1630, 1010], rot: 12, w: 5.4, d: 4.1, h: 4.2, measured: false, type: 'house', roof: 'flat', features: ['outside stair east'] },
];

// LANES: centre lines (pixels; `paths` when a lane is in more than one piece), width in metres (a range where
// the plan gives one; buildings keep clear of the narrower), measured or estimated. All compacted earth.
export const LANES = [
  { id: 'LANE1', name: 'Main Central Lane', width: [3.5, 4.2], measured: true, note: 'north piece from the North Alley down to LANE3 by the low wall; south piece from LANE3 west of the market, south between BLDG 09 and BLDG 12 to the edge',
    paths: [[[1205, 405], [1215, 470], [1270, 560], [1330, 648]], [[1150, 690], [1165, 800], [1170, 900], [1195, 1000], [1240, 1090], [1270, 1180], [1300, 1300]]] },
  { id: 'LANE2', name: 'North Alley', width: [2.4, 2.4], measured: true, paths: [[[1395, 195], [1400, 290], [1370, 345], [1260, 385], [1205, 405], [1150, 425], [1040, 452], [950, 465]]] },
  { id: 'LANE2B', name: 'North Alley (east arms)', width: [2.4, 2.4], measured: false, note: 'the plan\'s 9.3 m and 9.9 m runs: past BLDG 03 to the north edge, and down the fort\'s west side',
    paths: [[[1400, 290], [1500, 352], [1640, 330], [1660, 250], [1660, 185]], [[1640, 330], [1700, 380], [1735, 450], [1745, 500]]] },
  { id: 'LANE3', name: 'Central Connecting Passage', width: [2.6, 2.6], measured: false, note: 'the plan\'s 5.5 m and 4.8 m runs, from the West Alley across the middle to the perimeter path',
    paths: [[[950, 745], [1040, 715], [1150, 690], [1330, 648], [1440, 625], [1560, 560], [1680, 515], [1745, 500], [1880, 545], [2050, 560]]] },
  { id: 'LANE4', name: 'South-West Passage', width: [2.1, 2.1], measured: true, paths: [[[730, 1180], [860, 1200], [930, 1300], [1080, 1315], [1220, 1290], [1300, 1300]]] },
  { id: 'LANE5', name: 'West Alley', width: [1.8, 2.2], measured: true, paths: [[[630, 935], [760, 880], [870, 810], [950, 745]]] },
  { id: 'PERIM', name: 'Perimeter Circulation Path', width: [1.8, 1.8], measured: true, paths: [[[1985, 300], [2030, 420], [2050, 560], [2060, 720], [2058, 880], [2045, 1000], [2050, 1120], [2035, 1240]]] },
  { id: 'WELLPATH', name: 'Well Access Path', width: [2.0, 2.0], measured: true, paths: [[[1680, 1110], [1740, 1070], [1830, 1110], [1930, 1112], [1990, 1115], [2050, 1120]]] },
];

// ALLEYS between buildings (tools/dessert/alleys.mjs writes these): a centre line down the middle of each gap,
// in metres (m), stopping short of the buildings round its ends; the width never more than the gap leaves. Built,
// levelled and walked like the lanes (roads.js, terrain.js), but kept out of LANES: they are not the plan's
// road network, and a building's doors don't turn to face them.
export const ALLEYS = [
  { id: 'AL01', name: 'Alley (B06 | B21)', width: [1.2, 1.80], measured: false, between: ['B06','B21'], gap: 2.79, paths: [], m: [[[20.19,0.13],[19.26,5.45]]] },
  { id: 'AL02', name: 'Alley (B11 | U23)', width: [1.2, 1.80], measured: false, between: ['B11','U23'], gap: 2.56, paths: [], m: [[[-14.69,-13.01],[-15.35,-8.33]]] },
  { id: 'AL03', name: 'Alley (B12 | U26)', width: [1.2, 1.80], measured: false, between: ['B12','U26'], gap: 2.49, paths: [], m: [[[6.43,-19],[5.84,-16.27]]] },
  { id: 'AL04', name: 'Alley (B16B | U26)', width: [1.2, 1.30], measured: false, between: ['B16B','U26'], gap: 1.5, paths: [], m: [[[15.52,-18.32],[10.84,-19.84]]] },
  { id: 'AL05', name: 'Alley (U04 | U08)', width: [1.2, 1.24], measured: false, between: ['U04','U08'], gap: 1.44, paths: [], m: [[[-25.57,5.56],[-19.8,7.66]]] },
  { id: 'AL06', name: 'Alley (U08 | U09)', width: [1.2, 1.80], measured: false, between: ['U08','U09'], gap: 3.39, paths: [], m: [[[-17.97,4.39],[-18.58,7.26]]] },
  { id: 'AL07', name: 'Alley (U18 | U27)', width: [1.2, 1.80], measured: false, between: ['U18','U27'], gap: 3.3, paths: [], m: [[[13.14,-6.68],[17.19,-5.82]]] },
];

// PUBLIC SPACES: open ground kept clear of buildings (market stalls go in the market in phase 4).
export const SPACES = [
  { id: 'MARKET', name: 'Market Square', px: [1440, 945], rot: 10, w: 12.5, d: 11.2, measured: true, note: 'open-air stalls, not a building' },
  { id: 'MARKET_W', name: 'Market (west cluster)', px: [1290, 950], rot: 10, w: 5.0, d: 5.0, measured: false, note: 'the plan\'s "MARKET S11.2m" label: stalls by the Market Hall' },
  { id: 'COURT_C', name: 'Central Courtyard', px: [700, 960], rot: 0, w: 6.8, d: 6.2, measured: true, note: 'open sand round the big west tree' },
  { id: 'COURT_B05', name: 'Courtyard of BLDG 05', px: [1045, 830], rot: 10, w: 3.4, d: 2.6, measured: false, note: 'the open middle of the Courtyard House' },
];

// WELLS (1.8 m across, stone ring). The plan's two WELL labels point at a roof and at a path, so the wells
// are put at the two stone rings it draws (south-west and south-east), which match sheets 03, 04 and 07.
export const WELLS = [
  { id: 'WELL01', name: 'South-East Well', px: [1990, 1115], dia: 1.8, measured: true },
  { id: 'WELL02', name: 'South-West Well', px: [873, 1235], dia: 1.8, measured: true },
];

// TREES: palm (10.5-12 m on sheets 06-07) or broad leafy tree.
export const TREES = [
  { id: 'T01', kind: 'palm', px: [1195, 220], h: 11.0 },
  { id: 'T02', kind: 'palm', px: [870, 425], h: 7.5 },
  { id: 'T03', kind: 'palm', px: [1700, 160], h: 11.5 },
  { id: 'T04', kind: 'palm', px: [1615, 830], h: 10.5 },
  { id: 'T05', kind: 'palm', px: [1730, 1205], h: 8.0 },
  { id: 'T06', kind: 'leafy', px: [650, 635], h: 6.0 },
  { id: 'T07', kind: 'leafy', px: [905, 625], h: 6.5 },
  { id: 'T08', kind: 'leafy', px: [700, 955], h: 6.5 },
  { id: 'T09', kind: 'leafy', px: [1805, 845], h: 6.0 },
];

// POLES: wooden electricity poles with cross-arms (10.5 m), wires between neighbours.
export const POLES = [
  { id: 'P01', px: [755, 300], h: 10.5 },
  { id: 'P02', px: [635, 450], h: 10.5 },
  { id: 'P03', px: [1950, 690], h: 10.5 },
  { id: 'P04', px: [2000, 955], h: 10.5 },
];
export const WIRES = [['P01', 'P02'], ['P03', 'P04']];

// Small things (phase 5): shrubs, low walls, crates, barrels, stone rings.
export const OBJECTS = [
  { id: 'W01', kind: 'low wall', px: [1345, 620], rot: 75, w: 2.2, d: 0.4, h: 1.5 },
  { id: 'W02', kind: 'low wall', px: [1190, 1250], rot: 8, w: 5.6, d: 0.4, h: 0.9 },
  { id: 'R01', kind: 'stone path ring', px: [873, 1235], dia: 3.6 },
  { id: 'R02', kind: 'stone path ring', px: [1990, 1115], dia: 3.6 },
  { id: 'C01', kind: 'crates', px: [810, 1080] },
  { id: 'C02', kind: 'barrel', px: [1425, 835] },
];
