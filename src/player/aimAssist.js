// Aim assist (Settings › Aim assist), for thumbs on a phone and anyone who needs help holding on a target:
//  friction: the view turns slower while the crosshair is over (or just beside) someone you can shoot;
//  pull: while you aim and turn, the view drifts a little towards them, sideways only (never up or down, and never
//    on its own: it only bends a turn you're making, so it can't aim for you).
// Only someone in the open within ASSIST.range, and the nearest to the crosshair. Pure maths: the game passes in
// the camera, the targets and a line-of-sight test.
export const ASSIST = {
  range: 55, // m
  low: { cone: 0.06, friction: 0.35, pull: 0.12 }, // cone: radians off the crosshair it starts; pull: share of a turn bent
  high: { cone: 0.1, friction: 0.5, pull: 0.22 },
};

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// The best target for the crosshair: { err (radians sideways, + = to the left as yaw turns), near (0..1) } or null.
// cam: { position, dir } (dir: the camera's forward, unit); targets: [{ x, y, z }] (chest points); clear(p): line of sight.
export function assistTarget(level, cam, targets, clear) {
  const L = ASSIST[level];
  if (!L) return null;
  const camYaw = Math.atan2(-cam.dir.x, -cam.dir.z), camPitch = Math.asin(Math.max(-1, Math.min(1, cam.dir.y)));
  let best = null, bestOff = Infinity;
  for (const t of targets) {
    const dx = t.x - cam.position.x, dy = t.y - cam.position.y, dz = t.z - cam.position.z, d = Math.hypot(dx, dy, dz);
    if (d < 1 || d > ASSIST.range) continue;
    // (the cone is wider up close in angle terms, held to about a body's width further off)
    const cone = Math.max(L.cone * 0.5, Math.min(L.cone, (0.45 * L.cone / 0.06) / d));
    const err = wrap(Math.atan2(-dx, -dz) - camYaw), up = Math.asin(dy / d) - camPitch;
    const off = Math.hypot(err, up);
    if (off > cone || off >= bestOff) continue;
    if (clear && !clear(t)) continue;
    best = { err, near: 1 - off / cone, target: t }; bestOff = off;
  }
  return best;
}

// The look turn after assist: scale = how much of the player's own turn goes through (friction), plus the bend
// towards the target in proportion to how much they turned (yawTurn: their own turn this frame, radians).
export function assistTurn(level, hit, yawTurn) {
  const L = ASSIST[level];
  if (!L || !hit) return { scale: 1, bend: 0 };
  const scale = 1 - L.friction * hit.near;
  // Bend: a share of the size of their turn, towards the target, never past it.
  const want = Math.sign(hit.err) * Math.min(Math.abs(hit.err), Math.abs(yawTurn) * L.pull * (0.5 + 0.5 * hit.near));
  return { scale, bend: want };
}
