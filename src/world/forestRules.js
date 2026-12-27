// The forest's damage rules that the game (world/forestBreak.js) and the multiplayer server (server/src/forest.js)
// share: plain JavaScript, no three.js. Online, the server keeps each tree's, stump's, log's and rock's health and
// tells everyone (net/protocol.js 'tree'), so the forest breaks the same for every player.
export const FOREST_RULES = {
  hp: { tree: 640, young: 90, stump: 240, log: 420, rock: 110, plank: 14 }, // (a rock: times its size, 0.5..1.9)
  blast: { full: 2.5, none: 9, damage: 360 }, // m: a grenade's damage to them, full within `full`, none past `none`
  // The light pine boards across the TV unit's lower compartments (world/tvUnitDecor.js buildTvPlanks): one bullet
  // breaks a piece out (a hole), a grenade blows out what's near it, but not across the room (`blastKind`).
  // The town breaks too (world/townBreak.js): the courtyard's wall panels, the barriers, the houses, the water
  // tower and the fuel stop (which goes up when it breaks). A bullet does only `shot` of its damage to them (a wall
  // soaks up bullets; a house barely notices them); a grenade's blast does it all.
  blastKind: {
    plank: { full: 1.4, none: 3.4, damage: 360 },
    wall: { full: 1.2, none: 4.5, damage: 360 }, barrier: { full: 1.2, none: 4.5, damage: 360 },
    house: { full: 1.5, none: 6, damage: 360 }, station: { full: 1.5, none: 6, damage: 360 }, tower: { full: 1.5, none: 6, damage: 360 },
    parapet: { full: 1.3, none: 4.2, damage: 360 }, unit: { full: 1.4, none: 4.5, damage: 360 },
    furniture: { full: 1.2, none: 3.2, damage: 300 },
  },
  // (and the kit buildings' furniture: tables, overturned tables, crates, boxes, shelving, the store's locked door)
  furniture: { table: 120, flip: 160, crates: 140, boxes: 40, shelf: 200, door: 150 }, // hp
  // (and the roof terraces' parapet sections, one grenade close by knocks one off; their AC units and water tanks)
  town: { wall: 600, barrier: 320, house: 1800, station: 900, tower: 1100, parapet: 340, unit: 240 }, // hp
  shot: { wall: 0.35, barrier: 0.6, house: 0.06, station: 0.25, tower: 0.12, parapet: 0.2, unit: 0.5, furniture: 0.6 }, // of a bullet's damage
  station: { full: 4, none: 12, damage: 900 }, // the fuel stop going up: what it does to the town round it
};
// A bullet's damage `dmg` to item `it` (less to the town's walls and buildings).
export const shotDamage = (it, dmg) => dmg * (FOREST_RULES.shot[it.kind] ?? 1);
// The town's big pieces have a footprint (foot: [half x, half z, yaw]) and stand h m tall: distance to them is
// to their box, not their middle.
const BIG = new Set(['wall', 'barrier', 'house', 'station', 'tower', 'parapet', 'unit', 'furniture']);

// A grenade at `at` ({x, y, z}): its damage to item `it` ({ kind, pos: {x, y, z}, r, h }), 0 if out of reach (a
// plank's pos is its middle).
export function forestBlast(it, at, B = FOREST_RULES.blastKind[it.kind] ?? FOREST_RULES.blast) {
  if (BIG.has(it.kind) && it.foot) {
    const [hx, hz, yaw] = it.foot, dx = at.x - it.pos.x, dz = at.z - it.pos.z, c = Math.cos(yaw), s = Math.sin(yaw);
    const lx = dx * c - dz * s, lz = dx * s + dz * c; // (into its own frame)
    const ox = Math.max(0, Math.abs(lx) - hx), oz = Math.max(0, Math.abs(lz) - hz), oy = Math.max(0, it.pos.y - at.y, at.y - (it.pos.y + (it.h ?? 2)));
    const d = Math.hypot(ox, oy, oz);
    return d >= B.none ? 0 : B.damage * Math.min(1, (B.none - d) / (B.none - B.full));
  }
  const top = it.pos.y + (it.kind === 'tree' ? Math.min(it.h * 0.4, 6) : it.kind === 'plank' ? 0 : 1.5);
  const dy = Math.max(0, it.pos.y - at.y, at.y - top);
  const d = Math.max(0, Math.hypot(it.pos.x - at.x, it.pos.z - at.z, dy) - (it.r ?? 0.5));
  return d >= B.none ? 0 : B.damage * Math.min(1, (B.none - d) / (B.none - B.full));
}

// The way a broken tree falls, turned from straight away from what broke it by this much (rad): the same on every
// player's screen (from the item's number, not chance).
export const fallTurn = (i) => (((Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1 + 1) % 1 - 0.5) * 0.7;
