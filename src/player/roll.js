// The rolls (the Roll button: player/controller.js DODGE): their pace, where they meet the ground and their
// shape, shared by the controller (moving the body), Character._rollBody (posing it) and net/remote.js.
const smooth = (a, b, v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

// The forward roll, a real one (public/models/roll.glb: a Mixamo "Running Dive Roll", tools/convert.mjs roll):
// how far its hips go forward (cm) every 0.05 s of it. The game takes that off the clip and moves the body itself
// at the same pace (rollAlong), so it rolls exactly as far as the clip does, and stops at walls.
const DIVE_Z = [1, 17, 30, 44, 64, 86, 109, 133, 157, 181, 206, 231, 256, 281, 307, 332, 358, 380, 391, 398, 401, 405,
  409, 417, 427, 435, 442, 447, 451, 455, 459, 464, 468, 471, 475, 478, 481, 483, 486, 489, 490, 491];
const diveZ = (t) => {
  const f = Math.max(0, t / 0.05), i = Math.min(DIVE_Z.length - 2, Math.floor(f)), k = Math.min(1, f - i);
  return DIVE_Z[i] + (DIVE_Z[i + 1] - DIVE_Z[i]) * k;
};
// The part of it each dive roll plays (s of the clip): from `from` to `to`, the dive (up to the hands touching
// down, `hands`) at `dive` times the clip's speed and the roll after at `rate`. Standing all of it (the push off,
// a long dive, the hands, the shoulder, over, up on the feet), the dive a little quicker than the clip; crouched
// from late in the dive (a short one), the body held `sink` m lower until the hands are down (a low dive).
export const ROLL_CLIP = {
  name: 'dive_roll', hands: 0.78,
  stand: { from: 0.05, to: 1.75, dive: 1.45, rate: 1.25, sink: 0 },
  crouch: { from: 0.5, to: 1.5, dive: 1.0, rate: 1.05, sink: 0.26 },
  // Landing from a jump on the sprint: from just before the hands touch down (the knees bent, taking it), over the
  // shoulder and up, quicker, carrying the run's speed on (player/controller.js _startLandRoll).
  land: { from: 0.7, to: 1.75, dive: 1.5, rate: 1.5, sink: 0 },
  // Up over an edge (player/controller.js _startMantleRoll): from the body tipping forward over the knee onto the
  // hands, over the shoulder on the top and up on the feet.
  mantle: { from: 0.66, to: 1.75, dive: 1.2, rate: 1.35, sink: 0 },
};
// Landing from the drop: only a roll, the standing one's (the dive roll from the hands touching down, over the
// shoulder, up on the feet), at `rate`; from `free` (s of the clip, coming up) the stick or Jump takes you out of
// it into a run or a jump (player/controller.js _skyLand).
export const LAND_ROLL = { from: 0.72, to: 1.75, rate: 1.25, free: 1.45 };
// How long each takes (s), and where in the clip it is at u (0..1 through it); and back (clip time -> u).
export const rollClipLen = (kind) => { const C = ROLL_CLIP[kind]; return (ROLL_CLIP.hands - C.from) / C.dive + (C.to - ROLL_CLIP.hands) / C.rate; };
export function rollClipTime(kind, u) {
  const C = ROLL_CLIP[kind], t = u * rollClipLen(kind), d = (ROLL_CLIP.hands - C.from) / C.dive;
  return t < d ? C.from + t * C.dive : ROLL_CLIP.hands + (t - d) * C.rate;
}
const clipU = (kind, ct) => {
  const C = ROLL_CLIP[kind], d = (ROLL_CLIP.hands - C.from) / C.dive;
  return (ct < ROLL_CLIP.hands ? (ct - C.from) / C.dive : d + (ct - ROLL_CLIP.hands) / C.rate) / rollClipLen(kind);
};

// How far along its way a roll has gone (0..1) at u (0..1 through it): each its own pace. The forward rolls with
// the clip (clip true) by the clip's own; standing back or sideways off quickly, slower over the top, down
// sharply; crouched evenly; lying down forward or back in three short shoves, sideways steadily.
export function rollAlong(kind, dir, u, clip = false) {
  const S = smooth;
  // Landing from a running jump: on at the sprint's own speed as it touches down, easing a little as it comes up
  // (not the dive's lurch: it's already moving).
  if (kind === 'land') return 0.85 * u + 0.15 * (1 - (1 - u) ** 2);
  if (clip && dir === 'f' && ROLL_CLIP[kind]) {
    const C = ROLL_CLIP[kind];
    return (diveZ(rollClipTime(kind, u)) - diveZ(C.from)) / (diveZ(C.to) - diveZ(C.from));
  }
  if (kind === 'prone') {
    if (dir === 'l' || dir === 'r') return S(0, 1, u);
    const k = Math.min(2, Math.floor(u * 3));
    return (k + S(0.05, 0.7, u * 3 - k)) / 3;
  }
  if (kind === 'crouch') return 0.8 * u + 0.2 * S(0, 1, u);
  if (dir === 'f') return 1 - (1 - u) ** 2.2;
  return 0.55 * (1 - (1 - u) ** 2) + 0.45 * S(0, 1, u);
}

// When a roll meets the ground (u, and how hard: 0..1): the hands, the shoulder, the feet (or, lying down, each
// shove, each turn onto the back and front). For the dust, the thud and the camera's dip (main.js onRollHit).
export function rollContacts(kind, dir, clip = false) {
  if (kind === 'prone') return dir === 'l' || dir === 'r' ? [[0.32, 0.35], [0.6, 0.35], [0.88, 0.3]] : [[0.05, 0.25], [0.38, 0.25], [0.71, 0.25]];
  if (clip && dir === 'f') { const k = kind === 'crouch' ? 0.7 : 1; return [[0.78, 0.6 * k], [0.95, k], [1.4, 0.8 * k]].map(([t, h]) => [clipU(kind, t), h]); } // (the hands, the shoulder, the feet)
  const k = kind === 'crouch' ? 0.7 : 1;
  if (dir === 'f') return [[0.2, 0.6 * k], [0.36, k], [0.8, 0.8 * k]];
  if (dir === 'b') return [[kind === 'crouch' ? 0.12 : 0.2, 0.7 * k], [0.5, k], [0.82, 0.8 * k]];
  return [[0.24, 0.6 * k], [0.4, k], [0.8, 0.8 * k]];
}

// The shape of a roll at u (0..1 through it), for kind ('stand' | 'crouch' | 'prone') and dir ('f' | 'b' | 'l' |
// 'r', relative to where the body faces, which doesn't change). (dx, dz): the way it goes in the body's frame.
// `angle` (rad): the body turned about its middle, head over heels the way it goes (lying down sideways: about
// its own length, a log roll); `yaw` (rad): first turned this much about the up axis, so the roll goes over one
// shoulder and across the back to the other hip, not over the head (sideways: turned most of the way round to
// the side, a shoulder roll that way, turned back coming up); `tuck` (0..1: curled up), `dive` (0..1: stretched
// out flying, arms ahead), `arc` (m: off the ground), `heave` (lying down: the chest pushed up, + / the hips
// shifted back, -), `plant` (0..1: a hand down on the ground as the shoulder goes down), `kneel` (0..1: up on one
// knee coming out of it), `log` (0..1: lying down rolling over, the arms in to the chest, legs together), `gun`
// (0..1: the gun held in to the chest), `clip` (the forward roll's own clip moves the body: only kept on the
// ground). Each roll a little the other way first (the wind-up), and a little past at the end (the recovery).
export function rollShape(kind, dir, u, clip = false) {
  const S = smooth, side = dir === 'l' || dir === 'r';
  const bump = (a, b) => Math.sin(Math.PI * S(a, b, u));
  const dx = dir === 'l' ? 1 : dir === 'r' ? -1 : 0, dz = dir === 'f' ? 1 : dir === 'b' ? -1 : 0;
  const out = { dx, dz, angle: 0, yaw: 0, tuck: 0, dive: 0, arc: 0, heave: 0, plant: 0, kneel: 0, log: 0, gun: 0, clip: false, sink: 0 };
  if (kind === 'prone') {
    if (side) { out.angle = 2 * Math.PI * S(0.06, 0.9, u); out.log = S(0, 0.1, u) * (1 - S(0.88, 1, u)); }
    else { const k = Math.min(2, Math.floor(u * 3)); out.heave = dz * Math.sin(Math.PI * S(0, 0.8, u * 3 - k)); }
    return out;
  }
  out.gun = S(0, 0.12, u) * (1 - S(0.8, 1, u));
  if (clip && dir === 'f') { out.clip = true; const h = clipU(kind, ROLL_CLIP.hands); out.sink = ROLL_CLIP[kind].sink * (1 - S(0.6 * h, 1.3 * h, u)); return out; }
  const crouch = kind === 'crouch', back = dir === 'b';
  if (!crouch && dir === 'f') {
    // (Without the clip: a dive, pushed off, flying low, arms reaching; the hands, the shoulder, over, up.)
    out.dive = S(0, 0.12, u) * (1 - S(0.22, 0.38, u));
    out.arc = 0.32 * Math.sin(Math.PI * Math.min(1, u / 0.3));
    out.angle = 1.1 * S(0, 0.2, u) + (2 * Math.PI - 1.1) * S(0.22, 0.78, u) + 0.14 * bump(0.74, 1);
    out.tuck = S(0.2, 0.34, u) * (1 - S(0.74, 0.98, u));
    out.yaw = 0.45 * S(0.16, 0.32, u) * (1 - S(0.7, 0.92, u));
    out.plant = bump(0.16, 0.36);
    out.kneel = S(0.72, 0.84, u) * (1 - S(0.88, 1, u));
    return out;
  }
  const a0 = crouch ? (back ? 0.1 : 0.14) : 0.2, a1 = crouch ? 0.76 : 0.8;
  out.angle = 2 * Math.PI * S(a0, a1, u) - (crouch ? 0.12 : 0.2) * bump(0, a0) + (crouch ? 0.08 : 0.16) * bump(a1 - 0.04, 1);
  out.tuck = S(0, a0 + 0.08, u) * (1 - S(a1 - 0.02, 1, u));
  out.yaw = (side ? dx * (crouch ? 1.0 : 1.2) : back ? 0.5 : 0.45) * S(0, a0 + 0.06, u) * (1 - S(a1 - 0.06, 0.98, u));
  out.plant = back ? bump(a0 + 0.12, a0 + 0.36) : bump(a0 - 0.04, a0 + 0.16);
  out.kneel = S(a1 - 0.08, a1 + 0.06, u) * (1 - S(crouch ? 0.9 : a1 + 0.1, 1, u));
  if (!crouch && side) out.arc = 0.08 * bump(0, a0 + 0.1); // (a little hop into the dip)
  return out;
}
