// The grappling rope: where it can hook on and how far it reaches, shared by the game (world/ropeSwing.js,
// player/controller.js startGrapple) and the multiplayer server (server/src/room.js checks a swing against it).
// Plain numbers only: the server loads this too.
//
// Each anchor: a steel ring under the beam of a timber A-frame, `at` (game metres), the frame's beam across
// `dir` (level, unit: the way the swing goes under it) and the ground under it `floor`.
// Room metres: the first hangs over the gap between two of the forest's shipping containers (FOREST_CONTAINERS
// [2] and [0]), 12 m up, so a swing carries from one roof to the other.
export const ANCHORS = [
  { at: [48.71, 12, 37.26], dir: [-0.297, 0.955], floor: 0 },
];

// range: the furthest (m, level) an anchor can be thrown to from the hands; reach: the most rope (m, the hands to
// the ring) a throw pays out; cone: how far round from where the camera looks (cos of the angle) it still picks
// one; clear: the feet kept this far over the ground under the anchor at the bottom of the swing (the rope taken
// in to that); reel: how fast (m/s) it's taken in (or let out); set: the knees bending on the ground before the
// leap (s); hop: the leap (m/s up: the hands caught at its top; and toward the anchor, carried into the swing);
// grab: the hands coming onto the rope (s); hold: the rope can't be thrown again for this long after letting go
// (s); miss: a throw at nothing goes this far (m) and falls back. (How the rope flies: world/ropeSwing.js ROPE_LOOK.)
export const GRAPPLE = {
  range: 13, reach: 14.5, cone: 0.42, clear: 0.45, reel: 3.2, set: 0.24, hop: [3.4, 2.8], grab: 0.26,
  hold: 0.5, miss: 11, hands: 2.05,
  // (the server: a swinger's position no further than this from the anchor, m; moving up to `speed2` m/s while on
  // it, and `air` s after letting go not held to the ground and jump checks: in flight off the swing)
  far: 17, speed2: 16, air: 3.5,
};

// The anchor at (or within `tol` m of) p ([x, y, z]), its index; -1 if none.
export function anchorAt(p, tol = 0.6) {
  for (let i = 0; i < ANCHORS.length; i++) {
    const a = ANCHORS[i].at;
    if (Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]) <= tol) return i;
  }
  return -1;
}

// Is a body at pos ([x, y, z], its feet) where hanging from anchor i could put it?
export function onRope(pos, i) {
  const a = ANCHORS[i]?.at;
  return !!a && Math.hypot(pos[0] - a[0], pos[1] - a[1], pos[2] - a[2]) <= GRAPPLE.far;
}

// The rope's state for the network: [phase, tip x, y, z, anchor index] (phase: ROPE_NET), or null.
export const ROPE_NET = { fly: 1, held: 2, loose: 3, reel: 4 };
