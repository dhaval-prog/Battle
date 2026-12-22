// The grappling rope: where its hook can bite and how far the launcher reaches, shared by the game
// (world/ropeSwing.js, player/controller.js grapple) and the multiplayer server (server/src/room.js checks a swing
// against it). Plain numbers only: the server loads this too.
//
// There are no set anchors: the launcher's hook bites into whatever solid it hits (a wall, a roof's edge, a
// container, a tree trunk, the furniture), so long as that's high enough over the feet to swing from.
//
// range: the furthest (m) the launcher shoots the hook (from the hands); minUp: the hook must bite at least this
// far over the feet, and minRope: leave at least this much rope over the hands with the feet clear of the ground
// under it (room to swing); out: the anchor stands this far out of the face it bit (so the rope isn't in it); clear: the
// feet kept this far over the ground under the anchor at the bottom of the swing (the rope taken in to that);
// reel: how fast (m/s) it's taken in (or let out); set: the knees bending on the ground before the leap (s); hop:
// the leap (m/s up: the hands caught at its top; and toward the anchor, carried into the swing); grab: the hands
// coming onto the rope (s); hold: the launcher can't fire again for this long after dropping off onto a floor (s), chain:
// nor this long after letting go in the air (shorter: swing to swing); miss: a shot at
// nothing goes this far (m) and falls back; long: the most rope swung on (m: a longer shot is winched
// in to it, quicker the more there is to take in: `winch` /s more); vmax: the fastest a body swings (m/s). (How the hook flies: world/ropeSwing.js ROPE_LOOK.)
export const GRAPPLE = {
  range: 30, minUp: 3, minRope: 1.2, out: 0.12, clear: 0.45, reel: 4.5, set: 0.24, hop: [3.4, 2.8], grab: 0.26,
  hold: 0.5, chain: 0.3, miss: 18, hands: 2.05, long: 15, winch: 0.5, vmax: 12,
  // (the server: a swinger's position no further than this from the anchor, m; moving up to `speed2` m/s while on
  // it, and `air` s after letting go not held to the ground and jump checks: in flight off the swing; a new
  // anchor taken only with the map's face within `bite` m of it along the line from the body)
  far: 34, speed2: 18, air: 3.5, bite: 0.8,
};

// The rope's state for the network: [phase, tip x, y, z] (phase: ROPE_NET), or null.
export const ROPE_NET = { fly: 1, held: 2, loose: 3, reel: 4 };

// Is a body at pos ([x, y, z], its feet) where hanging from an anchor at `at` could put it?
export function onRope(pos, at) {
  return Math.hypot(pos[0] - at[0], pos[1] - at[1], pos[2] - at[2]) <= GRAPPLE.far;
}
