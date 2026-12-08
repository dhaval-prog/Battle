// The mantle clip: a Mixamo "Sprint To Wall Climb" (public/models/climb.glb, clip `wall_climb`, packed by
// `node tools/convert.mjs climb`): two running steps, a foot up the wall, both hands onto the top, then the body
// pulled and pushed up over them and the feet onto the top, crouched. Its hips' moves are the movement itself, so
// they come out of the clip (wallClimbPath) and the controller moves the body along them instead (_startWallClimb,
// _updateWallClimb), fitted to the wall that's really there.
//
// In the clip (cm, forward from the hips at the start, up from the floor): the top is 243 up, its face 300 on;
// the foot goes onto the wall at `plant` (s), the hands are on the top by `hands`, the feet up on it by `rise[1]`;
// a lower edge (down to `low` m above the feet) is taken up later on, as far on as `late`; it's done (crouched on the top, still) by `done`. The body's own lift (the root's height) is taken as rising
// smoothly over `rise`; what the hips do on top of that stays in the clip.
export const WALL_CLIMB = { name: 'wall_climb', top: 243, face: 300, plant: 0.37, hands: 0.62, rise: [0.33, 1.45], late: 1.0, low: 0.7, done: 1.62, fade: 0.12, out: 0.3 };

const smooth = (a, b, v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

// The lift the clip's body gets at time t (cm).
export const wallClimbLift = (t) => WALL_CLIMB.top * smooth(WALL_CLIMB.rise[0], WALL_CLIMB.rise[1], t);

// Out of the clip's hips track (x, y, z values; times): its path { times, fwd, up } (cm), and the track left with
// the hips over the spot (x and z as at the start) and the lift taken off their height.
export function wallClimbPath(track) {
  const v = track.values, times = Array.from(track.times), fwd = [], up = [];
  for (let i = 0; i < times.length; i++) {
    const lift = wallClimbLift(times[i]);
    fwd.push(v[i * 3 + 2] - v[2]);
    up.push(lift);
    v[i * 3 + 1] -= lift;
  }
  return { times, fwd, up };
}

// Where the path is at time t: { fwd, up } (cm).
export function wallClimbAt(path, t) {
  const T = path.times, n = T.length;
  if (t <= T[0]) return { fwd: path.fwd[0], up: path.up[0] };
  if (t >= T[n - 1]) return { fwd: path.fwd[n - 1], up: path.up[n - 1] };
  let i = 1;
  while (T[i] < t) i++;
  const k = (t - T[i - 1]) / (T[i] - T[i - 1]);
  return { fwd: path.fwd[i - 1] + (path.fwd[i] - path.fwd[i - 1]) * k, up: path.up[i - 1] + (path.up[i] - path.up[i - 1]) * k };
}

// The time on the climb with `rise` (cm) of it still to go up: from the foot onto the wall; a lower edge, the hands
// already on the top, on into the pull up (as late as `late`).
export function wallClimbFrom(rise) {
  const W = WALL_CLIMB;
  let t = W.plant;
  while (t < W.late && W.top - wallClimbLift(t) > rise) t += 1 / 120;
  return Math.min(t, W.late);
}
