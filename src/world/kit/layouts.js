// Kit buildings as data: what world/kit/assemble.js builds, and what world/kit/metrics.js checks.
// Building metres from its middle on the ground (x east, z south). The outside walls, doors, windows, floor, roof
// and stairs follow world/town.js's numbers for the building (its collision is still made there: plain boxes,
// hidden); everything here adds to it: rooms and their partitions (solid), props (solid unless `solid: false`),
// ceiling lamps, and how the outside is dressed.
//  walls: partitions, a straight line from a to b (x or z the same), 0.15 m thick, floor to ceiling; doors [u0, u1]
//    and hatches [u0, u1, y0, y1] along it (u: z for a wall along z, x for one along x).
//  rooms: name, box [x0, z0, x1, z1], floor ('wood' 'tile' 'concrete'), lower wall finish ('panel' to 1.05 m,
//    'tile' to 1.5 m) — the first room whose box holds a point is its room; `rest` the room for anything else.
//  props: kind, at [x, z] (its middle), size [w, d] (before turning), h, rot (0 / 90), cover ('low' / 'high': checked).
//  passages: the clear space of each corridor [x0, z0, x1, z1] (checked against METRICS.corridor).
//  stairStrip: where the stairs and their landings run (kept clear of props).
export const BLDG2 = {
  name: 'BLDG 2', hx: 8, hz: 7, wall: 0.3, floor: 0.15, roof: 4.5, slab: 0.4, parapet: 5.5,
  doors: [['n', 2, 1.6, 2.45], ['s', -2, 1.6, 2.45]],
  stairStrip: [-7.7, -6.7, -5.25, 6.7],
  walls: [
    { a: [3.6, -6.7], b: [3.6, 1.0], doors: [[-3.4, -2.0]], hatches: [[-0.4, 0.8, 1.05, 1.95]] }, // kitchen's west wall: its door, the serving hatch
    { a: [3.6, 1.0], b: [7.7, 1.0] }, // kitchen's south wall
    { a: [4.6, 3.7], b: [7.7, 3.7] }, // store room's north wall
    { a: [4.6, 3.7], b: [4.6, 6.7], doors: [[4.5, 5.8]] }, // store room's west wall and its door
  ],
  rooms: [
    { name: 'kitchen', box: [3.6, -6.7, 7.7, 1.0], floor: 'tile', lower: 'tile' },
    { name: 'store', box: [4.6, 3.7, 7.7, 6.7], floor: 'concrete' },
    { name: 'corridor', box: [3.6, 1.0, 7.7, 3.7], floor: 'concrete' },
  ],
  rest: { name: 'dining', floor: 'wood', lower: 'panel' },
  passages: [[3.675, 1.075, 7.7, 3.625]],
  props: [
    // the dining room: four tables with chairs, two booths against the south wall, the serving counter by the hatch,
    // a stack of delivery crates in the middle (cover), the menu board
    { kind: 'table', at: [-3.4, -3.2], size: [1.2, 0.8], h: 0.75 },
    { kind: 'table', at: [0.2, -3.2], size: [1.2, 0.8], h: 0.75 },
    { kind: 'table', at: [-3.4, 1.4], size: [1.2, 0.8], h: 0.75 },
    { kind: 'table', at: [0.4, 2.2], size: [1.2, 0.8], h: 0.75, rot: 90 },
    { kind: 'booth', at: [-4.2, 6.2], size: [1.8, 0.6], h: 1.0, cover: 'low' },
    { kind: 'booth', at: [1.6, 6.2], size: [1.8, 0.6], h: 1.0, cover: 'low' },
    { kind: 'table', at: [-4.2, 5.35], size: [1.4, 0.7], h: 0.75 },
    { kind: 'table', at: [1.6, 5.35], size: [1.4, 0.7], h: 0.75 },
    { kind: 'counter', at: [3.2, 0.2], size: [0.6, 1.8], h: 1.05, cover: 'low' },
    { kind: 'crates', at: [-1.4, -0.6], size: [1.2, 0.8], h: 1.1, cover: 'low' },
    // the kitchen: a run of counters and the stove along the east wall, a steel prep island (cover), the fridge
    { kind: 'kcounter', at: [7.35, -3.75], size: [0.7, 4.3], h: 0.9 },
    { kind: 'island', at: [5.6, -3.2], size: [0.8, 1.6], h: 0.95, cover: 'low' },
    { kind: 'fridge', at: [4.5, -6.3], size: [0.8, 0.7], h: 1.95, cover: 'high' },
    // the store room: shelving along two walls (high cover), boxes
    { kind: 'shelf', at: [7.45, 5.2], size: [0.45, 2.6], h: 1.9, cover: 'high' },
    { kind: 'shelf', at: [5.85, 6.45], size: [1.9, 0.45], h: 1.9, cover: 'high' },
    { kind: 'boxes', at: [5.3, 4.3], size: [0.9, 0.7], h: 0.8, solid: false },
    // chairs (seen only: soldiers walk through them)
    ...[[-3.4, -3.2], [0.2, -3.2], [-3.4, 1.4]].flatMap(([x, z]) => [{ kind: 'chair', at: [x - 0.35, z - 0.7], size: [0.45, 0.45], h: 0.9, solid: false, rot: 0 }, { kind: 'chair', at: [x + 0.35, z + 0.7], size: [0.45, 0.45], h: 0.9, solid: false, rot: 180 }]),
    { kind: 'chair', at: [-0.3, 2.2], size: [0.45, 0.45], h: 0.9, solid: false, rot: 90 }, { kind: 'chair', at: [1.1, 2.2], size: [0.45, 0.45], h: 0.9, solid: false, rot: 270 },
  ],
  lamps: [[-3.4, -3.2], [0.2, -3.2], [-3.4, 1.4], [0.4, 2.2], [-1.4, 5.2], [5.6, -3.2], [6.2, 2.35], [6.2, 5.2]],
  outside: { awning: ['n', 2], pilasterEvery: 4, plinth: 0.55, band: [2.95, 3.1], cornice: 4.35 },
};

export const KIT_LAYOUTS = { 'BLDG 2': BLDG2 };
