// The town spread out and the forest moved down (game m along z, +z the room's front).
// The room is SPREAD.ext room metres longer at the front than it first was (main.js ROOM.ext); of that, the
// town takes `city` m: everything from its first row of buildings (z0) to the pad's south edge (z1) is pulled
// apart by k (the buildings' middles, the lamps, containers, cover; each building keeps its size, so the lanes and
// yards between them get wider), and everything past the pad (the forest and what's in it) moves down by `city`
// m. What stands against the furniture (the sofas, the TV unit) and the back of the room doesn't move.
// Shared by the game, the multiplayer server (net/protocol.js spawns) and the tools.
export const SPREAD = { ext: 2.4, was: 0.8, z0: -19.5, z1: 35, city: 30 };
SPREAD.k = 1 + SPREAD.city / (SPREAD.z1 - SPREAD.z0);
// A z (game m) on the old map -> where it is now.
export const spreadZ = (z) => (z <= SPREAD.z0 ? z : z <= SPREAD.z1 ? SPREAD.z0 + (z - SPREAD.z0) * SPREAD.k : z + SPREAD.city);
// The room's scale (game m a room metre: main.js ROOM.scale) and how much longer it is at the front now (room m).
export const ROOM_M = (1.75 / 0.22) / (0.54 * 0.6), MORE = SPREAD.ext - SPREAD.was;
// The same for a z in the room's own metres.
export const spreadRoomZ = (z, K = ROOM_M) => spreadZ(z * K) / K;
