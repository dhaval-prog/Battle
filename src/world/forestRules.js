// The forest's damage rules that the game (world/forestBreak.js) and the multiplayer server (server/src/forest.js)
// share: plain JavaScript, no three.js. Online, the server keeps each tree's, stump's, log's and rock's health and
// tells everyone (net/protocol.js 'tree'), so the forest breaks the same for every player.
export const FOREST_RULES = {
  hp: { tree: 640, young: 90, stump: 240, log: 420, rock: 110, plank: 14 }, // (a rock: times its size, 0.5..1.9)
  blast: { full: 2.5, none: 9, damage: 360 }, // m: a grenade's damage to them, full within `full`, none past `none`
  // The light pine boards across the TV unit's lower compartments (world/tvUnitDecor.js buildTvPlanks): one bullet
  // breaks a piece out (a hole), a grenade blows out what's near it, but not across the room (`blastKind`).
  blastKind: { plank: { full: 1.4, none: 3.4, damage: 360 } },
};

// A grenade at `at` ({x, y, z}): its damage to item `it` ({ kind, pos: {x, y, z}, r, h }), 0 if out of reach (a
// plank's pos is its middle).
export function forestBlast(it, at) {
  const B = FOREST_RULES.blastKind[it.kind] ?? FOREST_RULES.blast;
  const top = it.pos.y + (it.kind === 'tree' ? Math.min(it.h * 0.4, 6) : it.kind === 'plank' ? 0 : 1.5);
  const dy = Math.max(0, it.pos.y - at.y, at.y - top);
  const d = Math.max(0, Math.hypot(it.pos.x - at.x, it.pos.z - at.z, dy) - (it.r ?? 0.5));
  return d >= B.none ? 0 : B.damage * Math.min(1, (B.none - d) / (B.none - B.full));
}

// The way a broken tree falls, turned from straight away from what broke it by this much (rad): the same on every
// player's screen (from the item's number, not chance).
export const fallTurn = (i) => (((Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1 + 1) % 1 - 0.5) * 0.7;
