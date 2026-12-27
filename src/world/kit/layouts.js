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
//    'flip': a table knocked over on its side for cover (its legs stick out on its +z side, or +x turned).
//    Tables, flipped tables, crates, boxes and shelving break (kit/assemble.js FURN_KINDS: world/townBreak.js).
//  walls' breach: holes knocked through a partition [u0, u1, y0, y1] (y from the floor), to look and shoot through.
//  passages: the clear space of each corridor [x0, z0, x1, z1] (checked against METRICS.corridor).
//  stairStrip: where the stairs and their landings run (kept clear of props).
//  menuX, posterX: where along the north and south walls the menu board and the poster go; boards: false for neither.
//  levels, midSlab, storeys: a building of more than one storey (each storey its own walls, rooms, rest, props,
//    lamps, stairStrip, passages; the outside doors with the ground floor).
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
    { kind: 'flip', at: [-1.6, 3.6], size: [1.3, 0.3], h: 0.95, cover: 'low' },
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

// BLDG 4: a corner shop. Aisles of shelving down the shop floor (high cover), drinks coolers on the north wall,
// the till by the south door; a back office in the north-east corner (its door off the shop floor, the east door
// opening just south of it). The stairs run up the west wall to the terrace (and the bridge to the wing).
export const BLDG4 = {
  name: 'BLDG 4', hx: 9, hz: 6, wall: 0.3, floor: 0.15, roof: 4.5, slab: 0.4, parapet: 5.5,
  doors: [['s', 3, 1.6, 2.45], ['e', 0, 1.6, 2.45]],
  stairStrip: [-8.7, -5.7, -5.5, 5.7],
  walls: [
    { a: [4.0, -5.7], b: [4.0, -1.5], doors: [[-3.6, -2.2]] }, // the office's west wall and its door
    { a: [4.0, -1.5], b: [8.7, -1.5], breach: [[6.0, 6.9, 0.9, 1.6]] }, // the office's south wall (a hole knocked through it)
  ],
  rooms: [{ name: 'office', box: [4.0, -5.7, 8.7, -1.5], floor: 'wood', lower: 'panel' }],
  rest: { name: 'shop', floor: 'tile', lower: 'panel' },
  menuX: -4.6,
  props: [
    // the shop floor: three aisles of shelving, the coolers, the till, a stack of crates (low cover), boxes
    { kind: 'shelf', at: [-3.4, -1.4], size: [0.6, 3.2], h: 1.9, cover: 'high' },
    { kind: 'shelf', at: [-0.6, -1.4], size: [0.6, 3.2], h: 1.9, cover: 'high' },
    { kind: 'shelf', at: [2.0, -2.2], size: [0.6, 2.4], h: 1.9, cover: 'high' },
    { kind: 'fridge', at: [0.0, -5.3], size: [0.8, 0.7], h: 1.95, cover: 'high' },
    { kind: 'fridge', at: [0.85, -5.3], size: [0.8, 0.7], h: 1.95, cover: 'high' },
    { kind: 'counter', at: [5.0, 3.4], size: [0.6, 1.8], h: 1.05, cover: 'low' },
    { kind: 'crates', at: [-2.0, 3.2], size: [1.2, 0.8], h: 1.1, cover: 'low' },
    { kind: 'boxes', at: [1.2, 1.6], size: [0.9, 0.7], h: 0.8, solid: false },
    { kind: 'flip', at: [-0.4, 3.0], size: [1.3, 0.3], h: 0.95, cover: 'low' }, // (a table knocked over for cover)
    // the office: a desk and chair, a shelf of files (high cover)
    { kind: 'table', at: [6.4, -4.5], size: [1.4, 0.7], h: 0.75 },
    { kind: 'chair', at: [6.4, -3.75], size: [0.45, 0.45], h: 0.9, solid: false, rot: 180 },
    { kind: 'shelf', at: [5.0, -5.4], size: [1.6, 0.45], h: 1.9, cover: 'high' },
  ],
  lamps: [[-4.8, -2.0], [-2.0, -1.4], [0.7, -1.4], [-2.0, 2.8], [2.0, 2.4], [5.6, 2.6], [6.4, -3.6]],
  outside: { awning: ['s', 3], pilasterEvery: 4.5, plinth: 0.55, band: [2.95, 3.1], cornice: 4.35 },
};

// The middle-left wing: a bike repair shop. The shop at the front (south door), a counter and a rack of parts;
// the workshop behind a partition (its own door from the yard on the east), a workbench, a steel stand (low
// cover), shelving. The stairs run up the west wall to the terrace (the bridge to BLDG 4, the deck to the east).
export const WING = {
  name: 'Middle-left wing', hx: 4.5, hz: 6.5, wall: 0.3, floor: 0.15, roof: 4.5, slab: 0.4, parapet: 5.5,
  doors: [['e', -3, 1.6, 2.45], ['s', 1, 1.6, 2.45]],
  stairStrip: [-4.2, -6.2, -1.0, 6.2],
  walls: [{ a: [-1.0, -0.6], b: [4.2, -0.6], doors: [[1.4, 2.8]] }], // between the workshop and the shop, and its doorway
  rooms: [{ name: 'workshop', box: [-1.0, -6.2, 4.2, -0.6], floor: 'concrete', lower: 'tile' }],
  rest: { name: 'shop', floor: 'wood', lower: 'panel' },
  props: [
    // the shop
    { kind: 'counter', at: [3.4, 1.8], size: [0.6, 1.8], h: 1.05, cover: 'low' },
    { kind: 'crates', at: [0.4, 2.6], size: [1.2, 0.8], h: 1.1, cover: 'low' },
    { kind: 'shelf', at: [3.95, 4.9], size: [0.45, 2.0], h: 1.9, cover: 'high' },
    // the workshop
    { kind: 'table', at: [0.6, -5.6], size: [1.8, 0.7], h: 0.9 },
    { kind: 'island', at: [1.6, -3.0], size: [1.6, 0.8], h: 0.95, cover: 'low' },
    { kind: 'shelf', at: [3.95, -5.3], size: [0.45, 1.6], h: 1.9, cover: 'high' },
    { kind: 'boxes', at: [-0.3, -2.0], size: [0.9, 0.7], h: 0.8, solid: false },
  ],
  lamps: [[1.6, -3.4], [0.6, -5.2], [1.2, 1.6], [1.6, 4.4]],
  outside: { awning: ['s', 1], pilasterEvery: 4, plinth: 0.55, band: [2.95, 3.1], cornice: 4.35 },
};

// The four buildings below were house models (world/houses.js) until they were made from the kit. Their stairs run
// up the east wall (world/town.js: the first flight in the column against it, a second one beside it); the ground
// floor's loot lies in the south-west corner, the one upstairs (the corner block) in the north-west.

// BLDG 1: a pharmacy. The counter across the front by the north door, shelves of stock on the north wall, a waiting
// corner with a low table by the west door, a consulting room (exam table, desk, cabinet) in the middle of the south side.
export const BLDG1 = {
  name: 'BLDG 1', hx: 7.5, hz: 6, wall: 0.3, floor: 0.15, roof: 4.5, slab: 0.4, parapet: 5.5,
  doors: [['n', -2, 1.6, 2.45], ['w', 1, 1.6, 2.45]],
  stairStrip: [4.0, -5.7, 7.2, 5.7],
  walls: [
    { a: [-2.0, 1.6], b: [3.2, 1.6], doors: [[0.4, 1.8]] }, // the consulting room's north wall and door
    { a: [-2.0, 1.6], b: [-2.0, 5.7] },
    { a: [3.2, 1.6], b: [3.2, 5.7], breach: [[4.0, 4.8, 0.9, 1.6]] },
  ],
  rooms: [{ name: 'consulting', box: [-2.0, 1.6, 3.2, 5.7], floor: 'tile', lower: 'tile' }],
  rest: { name: 'pharmacy', floor: 'wood', lower: 'panel' },
  menuX: 3.55, posterX: -2.4,
  props: [
    { kind: 'counter', at: [-2.0, -1.2], size: [2.4, 0.6], h: 1.05, cover: 'low' },
    { kind: 'shelf', at: [-3.6, -5.45], size: [0.9, 0.45], h: 1.9, cover: 'high' },
    { kind: 'shelf', at: [1.8, -5.45], size: [2.0, 0.45], h: 1.9, cover: 'high' },
    { kind: 'table', at: [-5.0, -2.6], size: [0.8, 0.8], h: 0.45 },
    { kind: 'chair', at: [-5.0, -3.4], size: [0.45, 0.45], h: 0.9, solid: false, rot: 0 },
    { kind: 'chair', at: [-5.0, -1.8], size: [0.45, 0.45], h: 0.9, solid: false, rot: 180 },
    { kind: 'chair', at: [-5.8, -2.6], size: [0.45, 0.45], h: 0.9, solid: false, rot: 90 },
    { kind: 'crates', at: [-5.2, 3.0], size: [1.2, 0.8], h: 1.1, cover: 'low' },
    { kind: 'flip', at: [-4.8, 0.4], size: [1.3, 0.3], h: 0.95, cover: 'low' },
    { kind: 'boxes', at: [-0.6, -3.4], size: [0.9, 0.7], h: 0.8, solid: false },
    // the consulting room
    { kind: 'island', at: [0.6, 3.0], size: [1.8, 0.7], h: 0.95, cover: 'low' },
    { kind: 'table', at: [1.6, 4.9], size: [1.4, 0.7], h: 0.75 },
    { kind: 'chair', at: [1.6, 4.2], size: [0.45, 0.45], h: 0.9, solid: false, rot: 0 },
    { kind: 'shelf', at: [-1.6, 3.8], size: [0.45, 1.4], h: 1.9, cover: 'high' },
  ],
  lamps: [[-4.8, -2.6], [-1.6, -2.4], [1.8, -3.2], [-4.6, 2.6], [0.6, 3.8], [5.2, 0]],
  outside: { awning: ['n', -2], pilasterEvery: 4, plinth: 0.55, band: [2.95, 3.1], cornice: 4.35 },
};

// BLDG 3: a bar. The bar counter across the room with the bottles' shelf and a drinks fridge behind it, tables,
// a stack of kegs and crates by the south door (low cover), a store room in the north-west corner.
export const BLDG3 = {
  name: 'BLDG 3', hx: 7.5, hz: 5, wall: 0.3, floor: 0.15, roof: 4.5, slab: 0.4, parapet: 5.5,
  doors: [['w', 1.5, 1.6, 2.45], ['s', 2, 1.6, 2.45]],
  stairStrip: [4.0, -4.7, 7.2, 4.7],
  walls: [
    { a: [-3.6, -4.7], b: [-3.6, -1.2] }, // the store room's east wall
    { a: [-7.2, -1.2], b: [-3.6, -1.2], doors: [[-6.0, -4.6]] }, // its south wall and door
  ],
  rooms: [{ name: 'store', box: [-7.2, -4.7, -3.6, -1.2], floor: 'concrete' }],
  rest: { name: 'bar', floor: 'wood', lower: 'panel' },
  menuX: 2.9, posterX: -1.2,
  props: [
    { kind: 'counter', at: [-1.0, -3.2], size: [4.0, 0.6], h: 1.05, cover: 'low' },
    { kind: 'shelf', at: [-2.0, -4.45], size: [1.8, 0.45], h: 1.9, cover: 'high' },
    { kind: 'fridge', at: [1.6, -4.35], size: [0.8, 0.7], h: 1.95, cover: 'high' },
    { kind: 'table', at: [-4.6, 1.4], size: [1.2, 0.8], h: 0.75 },
    { kind: 'table', at: [-1.6, 1.0], size: [1.2, 0.8], h: 0.75 },
    { kind: 'table', at: [1.4, 0.4], size: [1.2, 0.8], h: 0.75 },
    ...[[-4.6, 1.4], [-1.6, 1.0], [1.4, 0.4]].flatMap(([x, z]) => [{ kind: 'chair', at: [x - 0.35, z - 0.7], size: [0.45, 0.45], h: 0.9, solid: false, rot: 0 }, { kind: 'chair', at: [x + 0.35, z + 0.7], size: [0.45, 0.45], h: 0.9, solid: false, rot: 180 }]),
    { kind: 'crates', at: [-2.6, 3.6], size: [1.2, 0.8], h: 1.1, cover: 'low' },
    { kind: 'flip', at: [0.4, 3.2], size: [1.3, 0.3], h: 0.95, cover: 'low' },
    // the store room
    { kind: 'shelf', at: [-3.9, -3.0], size: [0.45, 2.4], h: 1.9, cover: 'high' },
    { kind: 'boxes', at: [-6.3, -3.6], size: [0.9, 0.7], h: 0.8, solid: false },
  ],
  lamps: [[-1.0, -2.6], [-4.6, 1.4], [-1.6, 1.0], [1.4, 0.4], [-5.4, -3.0], [2.4, 3.2]],
  outside: { awning: ['s', 2], pilasterEvery: 4, plinth: 0.55, band: [2.95, 3.1], cornice: 4.35 },
};

// The garage: a car workshop. A tool bench along the north wall, a steel stand and a pile of tyres in crates
// (low cover), racking; an office in the north-west corner. The roller door (world/town.js) fills the south side.
export const GARAGE = {
  name: 'Garage', hx: 7.5, hz: 5.5, wall: 0.3, floor: 0.15, roof: 4.5, slab: 0.4, parapet: 5.5,
  doors: [['w', 2, 1.6, 2.45]],
  stairStrip: [4.0, -5.2, 7.2, 5.2],
  walls: [
    { a: [-3.4, -5.2], b: [-3.4, -1.6], doors: [[-4.4, -3.0]] }, // the office's east wall and door
    { a: [-7.2, -1.6], b: [-3.4, -1.6] },
  ],
  rooms: [{ name: 'office', box: [-7.2, -5.2, -3.4, -1.6], floor: 'wood', lower: 'panel' }],
  rest: { name: 'workshop', floor: 'concrete', lower: 'tile' },
  boards: false, // (no menu board or poster: the bay and the bench fill the walls)
  props: [
    { kind: 'kcounter', at: [0.0, -4.85], size: [3.2, 0.7], h: 0.9 },
    { kind: 'island', at: [2.2, -1.0], size: [1.6, 0.8], h: 0.95, cover: 'low' },
    { kind: 'crates', at: [-1.6, 0.6], size: [1.2, 0.8], h: 1.1, cover: 'low' },
    { kind: 'shelf', at: [3.0, -4.95], size: [1.6, 0.45], h: 1.9, cover: 'high' },
    { kind: 'boxes', at: [-2.4, 3.2], size: [0.9, 0.7], h: 0.8, solid: false },
    // the office
    { kind: 'table', at: [-5.4, -4.5], size: [1.4, 0.7], h: 0.75 },
    { kind: 'chair', at: [-5.4, -3.75], size: [0.45, 0.45], h: 0.9, solid: false, rot: 180 },
    { kind: 'shelf', at: [-5.6, -1.9], size: [1.6, 0.45], h: 1.9, cover: 'high' },
  ],
  lamps: [[-1.6, -2.4], [1.6, -2.4], [-1.6, 2.2], [1.6, 2.2], [-5.3, -3.4], [5.4, 0]],
  outside: { pilasterEvery: 4, plinth: 0.55, band: [2.95, 3.1], cornice: 4.35 },
};

// The corner block: two storeys. A café on the ground floor (counter, a cake fridge, tables, booths along the
// south wall), and a flat upstairs (a living room with a sofa, a kitchenette and dining table, a bedroom). The
// first flight runs up the east wall, the second beside it, up through the roof.
export const CORNER = {
  name: 'Corner block', hx: 6, hz: 6, wall: 0.3, floor: 0.15, roof: 7.5, slab: 0.4, parapet: 8.5,
  levels: [0, 4.25], midSlab: 0.3,
  doors: [['n', -2.1, 1.6, 2.45], ['w', 2, 1.6, 2.45]],
  storeys: [
    {
      stairStrip: [2.98, -5.7, 5.7, 5.7],
      rest: { name: 'café', floor: 'wood', lower: 'panel' },
      menuX: 1.36, posterX: -1.02,
      props: [
        { kind: 'counter', at: [0.85, -1.0], size: [0.6, 2.4], h: 1.05, cover: 'low' },
        { kind: 'fridge', at: [2.21, -5.3], size: [0.8, 0.7], h: 1.95, cover: 'high' },
        { kind: 'table', at: [-4.08, -1.8], size: [1.2, 0.8], h: 0.75 },
        { kind: 'table', at: [-1.53, -1.2], size: [1.2, 0.8], h: 0.75 },
        { kind: 'table', at: [-3.91, 1.6], size: [1.2, 0.8], h: 0.75 },
        ...[[-4.08, -1.8], [-1.53, -1.2], [-3.91, 1.6]].flatMap(([x, z]) => [{ kind: 'chair', at: [x - 0.35, z - 0.7], size: [0.45, 0.45], h: 0.9, solid: false, rot: 0 }, { kind: 'chair', at: [x + 0.35, z + 0.7], size: [0.45, 0.45], h: 0.9, solid: false, rot: 180 }]),
        { kind: 'booth', at: [-1.36, 5.4], size: [1.8, 0.6], h: 1.0, cover: 'low' },
        { kind: 'table', at: [-1.36, 4.55], size: [1.4, 0.7], h: 0.75 },
        { kind: 'crates', at: [1.36, 3.0], size: [1.2, 0.8], h: 1.1, cover: 'low' },
      ],
      lamps: [[-4.08, -1.8], [-1.53, -1.2], [-3.91, 1.6], [-1.36, 4.4], [0.85, -1.0], [1.36, 3.0]],
    },
    {
      stairStrip: [1.11, -5.7, 5.7, 5.7],
      walls: [
        { a: [-5.7, 1.0], b: [-1.35, 1.0], doors: [[-3.8, -2.4]] }, // the bedroom's north wall and door
        { a: [-1.35, 1.0], b: [-1.35, 5.7] },
      ],
      rooms: [{ name: 'bedroom', box: [-5.7, 1.0, -1.35, 5.7], floor: 'wood' }],
      rest: { name: 'living', floor: 'wood', lower: 'panel' },
      props: [
        { kind: 'booth', at: [-4.8, 0.62], size: [1.6, 0.6], h: 1.0, cover: 'low' }, // (the sofa, against the bedroom wall)
        { kind: 'table', at: [-4.8, -0.4], size: [1.0, 0.6], h: 0.45 },
        { kind: 'kcounter', at: [-1.96, -5.35], size: [2.6, 0.7], h: 0.9 },
        { kind: 'table', at: [-0.85, -2.6], size: [1.2, 0.8], h: 0.75 },
        { kind: 'chair', at: [-1.15, -3.3], size: [0.45, 0.45], h: 0.9, solid: false, rot: 0 },
        { kind: 'chair', at: [-0.55, -1.9], size: [0.45, 0.45], h: 0.9, solid: false, rot: 180 },
        { kind: 'crates', at: [0.17, -0.4], size: [1.2, 0.8], h: 1.1, cover: 'low' },
        // the bedroom
        { kind: 'bed', at: [-3.4, 4.6], size: [1.6, 2.0], h: 0.55 },
        { kind: 'shelf', at: [-1.79, 2.2], size: [0.45, 1.6], h: 1.9, cover: 'high' },
      ],
      lamps: [[-4.25, -1.6], [-0.85, -2.6], [-1.96, -4.6], [-3.4, 3.4], [0.17, 0.6]],
    },
  ],
  outside: { awning: ['n', -2.1], pilasterEvery: 4.5, plinth: 0.55, band: [4.0, 4.2], cornice: 7.35 },
};

export const KIT_LAYOUTS = { 'BLDG 2': BLDG2, 'BLDG 4': BLDG4, 'Middle-left wing': WING, 'BLDG 1': BLDG1, 'BLDG 3': BLDG3, Garage: GARAGE, 'Corner block': CORNER };
