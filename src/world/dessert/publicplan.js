// Dessert, Phase 4: what stands in the public spaces, as data (public.js builds it). Every entry is its own
// object, placed in its space's frame: u along the space's width (east before its turn), v along its depth
// (north), rot in degrees anticlockwise; an object's front (a stall's counter side) faces -v before its turn.
// Sizes in metres. The arrangement follows the reference drawing (08-top-down-full-plan-building-ids.png):
// a cluster of four canopy stalls west of the square's middle, lean-to stalls along the walled compound on
// its north side with barrels and jars, a stall in front of the Market Block, tables and stools under the
// Market Hall's balcony (the west cluster), and the east half of the square left open.
//
// kinds: stall { w, depth, cloth (0-2), goods, lean } ; table { stools: [[x, y]] } ; crates { stack: [[x, y,
// level, rot]] } ; sacks { n } ; barrels { pts } ; jars { pts } ; rug { w, d, cloth } ; bench { w }
// courtyards: patch { r } ; track { pts (plan metres, world) } ; shrub { r } ; tuft ; stone { r } ; stool ;
// bucket ; (a court's items are placed like the market's).

export const MARKET_ITEMS = {
  // The Market Square, 12.5 x 11.2 (u -6.25..6.25, v -5.6..5.6).
  MARKET: [
    { id: 'MKT_S01', kind: 'stall', at: [-3.8, 1.0], rot: 184, w: 1.7, depth: 1.4, cloth: 1, goods: 'fruit' },
    { id: 'MKT_S02', kind: 'stall', at: [-1.1, 1.25], rot: 174, w: 1.7, depth: 1.4, cloth: 0, goods: 'pots' },
    { id: 'MKT_S03', kind: 'stall', at: [-3.6, -2.15], rot: -5, w: 1.7, depth: 1.4, cloth: 2, goods: 'cloth' },
    { id: 'MKT_S04', kind: 'stall', at: [-0.9, -1.85], rot: 7, w: 1.7, depth: 1.4, cloth: 0, goods: 'baskets' },
    { id: 'MKT_S05', kind: 'stall', at: [1.8, 4.7], rot: 0, w: 2.0, depth: 1.3, cloth: 2, goods: 'spice', lean: true },
    { id: 'MKT_S06', kind: 'stall', at: [4.6, 4.65], rot: -2, w: 1.8, depth: 1.3, cloth: 1, goods: 'pots', lean: true },
    { id: 'MKT_S07', kind: 'stall', at: [-4.5, 4.5], rot: 3, w: 1.6, depth: 1.3, cloth: 0, goods: 'bread', lean: true },
    { id: 'MKT_RUG1', kind: 'rug', at: [1.6, 1.4], rot: 12, w: 1.6, d: 1.1, cloth: 1 },
    { id: 'MKT_BARRELS', kind: 'barrels', at: [5.85, 4.4], rot: 0, pts: [[0, 0.45], [0.1, -0.2]] },
    { id: 'MKT_JARS', kind: 'jars', at: [0.15, 4.85], rot: 0, pts: [[-0.3, 0.1], [0.25, 0.15]] },
    { id: 'MKT_CRATES', kind: 'crates', at: [-5.55, -4.55], rot: 12, stack: [[0, 0, 0, 0], [0.55, 0.05, 0, 8], [0.25, 0, 1, -6]] },
    { id: 'MKT_SACKS', kind: 'sacks', at: [-2.2, -4.35], rot: 20, n: 4 },
    { id: 'MKT_BENCH', kind: 'bench', at: [4.4, -5.05], rot: 0, w: 1.8 },
  ],
  // The west cluster (the plan's "MARKET 11.2m" label), 5 x 5, under the Market Hall's balcony.
  MARKET_W: [
    { id: 'MKW_T1', kind: 'table', at: [-0.9, 0.95], rot: 10, stools: [[-0.65, 0], [0.65, 0.05]] },
    { id: 'MKW_T2', kind: 'table', at: [1.05, 0.35], rot: -12, stools: [[0, 0.62], [0.68, -0.05], [-0.1, -0.62]] },
    { id: 'MKW_T3', kind: 'table', at: [-0.25, -1.3], rot: 25, stools: [[-0.66, 0.05], [0.64, 0]] },
    { id: 'MKW_CRATES', kind: 'crates', at: [-1.95, -0.6], rot: 5, stack: [[0, 0, 0, 0], [0, 0.48, 0, 4], [0.05, 0.2, 1, -8]] },
    { id: 'MKW_SACKS', kind: 'sacks', at: [1.85, -1.75], rot: -30, n: 3 },
    { id: 'MKW_JARS', kind: 'jars', at: [2.0, 1.9], rot: 0, pts: [[0, 0]] },
  ],
};

export const COURT_ITEMS = {
  // The Central Courtyard, 6.8 x 6.2: open sand for the big west tree (the tree is phase 5), a worn track in
  // from the West Alley's end (north, between U22 and the edge) and one out to the South-West Passage, dry
  // plants and stones along its sides. (Its place: masterplan.js PLACEMENT_FIXES.)
  COURT_C: [
    { id: 'CC_GROUND', kind: 'patch', at: [0, 0], r: 3.0 },
    { id: 'CC_TRACK1', kind: 'track', pts: [[-25.9, -11.0], [-26.3, -9.0], [-26.6, -6.8], [-26.8, -4.4]] },
    { id: 'CC_TRACK2', kind: 'track', pts: [[-25.3, -14.4], [-25.0, -16.6], [-24.5, -18.6]] },
    { id: 'CC_SHRUB1', kind: 'shrub', at: [-2.75, 2.35], r: 0.45 },
    { id: 'CC_SHRUB2', kind: 'shrub', at: [2.85, -2.45], r: 0.35 },
    { id: 'CC_SHRUB3', kind: 'shrub', at: [2.6, 2.3], r: 0.4 },
    { id: 'CC_SHRUB4', kind: 'shrub', at: [-3.0, -1.9], r: 0.3 },
    { id: 'CC_TUFTS', kind: 'tufts', pts: [[-2.2, 2.8], [-3.1, 1.2], [-2.6, -2.7], [-1.4, -2.9], [1.6, -2.8], [3.1, -1.2], [3.0, 1.3], [1.9, 2.9], [0.2, 2.95], [-3.2, 0.2]] },
    { id: 'CC_STONES', kind: 'stones', n: 26, r: 3.1, seed: 5 },
    { id: 'CC_ROCK1', kind: 'rock', at: [-2.85, 2.6], r: 0.32 },
    { id: 'CC_ROCK2', kind: 'rock', at: [2.95, -2.6], r: 0.26 },
    { id: 'CC_STOOL', kind: 'stool', at: [0.95, -1.35], rot: 20 },
    { id: 'CC_BUCKET', kind: 'bucket', at: [1.35, -1.0], rot: 0 },
  ],
  // The courtyard of BLDG 05, in the house's own frame (its court is u -2.1..2.1, v -1.2..1.2): a bench on
  // the west side, jars in the north-east corner, a planted pot and a basin in the south-east; the north door
  // and the passage mouth (middle of the north and south sides) are left clear.
  COURT_B05: [
    { id: 'CB_GROUND', kind: 'patch', at: [0, 0], r: 1.2 },
    { id: 'CB_BENCH', kind: 'bench', at: [-1.82, 0], rot: 90, w: 1.6 },
    { id: 'CB_JARS', kind: 'jars', at: [1.72, 0.78], rot: 0, pts: [[0, 0], [-0.5, 0.06]] },
    { id: 'CB_PLANT', kind: 'plant', at: [1.75, -0.8], rot: 0 },
    { id: 'CB_BASIN', kind: 'basin', at: [1.1, -0.85], rot: 0 },
    { id: 'CB_TUFTS', kind: 'tufts', pts: [[-1.9, 1.0], [1.9, -0.2], [-1.2, -1.0]] },
  ],
};

// The wells: a ring of stone courses with a raised rim, an open shaft, and a ring of paving stones round it.
export const WELL_DESIGN = { rIn: 0.56, courses: 5, course: 0.14, rim: 0.1, rimOver: 0.05, shaft: 3.0, water: 2.6, paveOut: 1.8 };
