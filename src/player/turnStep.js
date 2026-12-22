// Turning on the spot with the turn clips (turn_90_left/right, crouching_turn_90_left/right): the feet step
// round as the body turns. Each clip turns the hips 90° itself; that turn is taken out of the hips
// (stripTurnYaw, once per clip) and kept as a curve, and the controller turns the body's facing along it
// instead, scaled to the angle it has to turn (so a 50° look plays the same steps, turning 50°).
import * as THREE from 'three';

// start: how far (rad) the camera must have looked away, standing still, before the feet step round; max: the
// most one step turns (past that, another follows); rate: the clips' speed (1 = as made, 90° in a second);
// quick: how much faster a smaller turn goes (rate × (90°/angle)^quick); fade: the blend into the clip.
export const TURN = { start: 0.75, max: 115 * Math.PI / 180, rate: 1.5, quick: 0.5, fade: 0.15, crouchRate: 1.6 };
export const TURN_CLIPS = { left: 'turn_90_left', right: 'turn_90_right', crouchLeft: 'crouching_turn_90_left', crouchRight: 'crouching_turn_90_right' };
const NAMES = new Set(Object.values(TURN_CLIPS));
export const isTurnClip = (name) => NAMES.has(name);

const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _q0 = new THREE.Quaternion();
// The turn about `up` in q (its twist), in radians.
function twist(q, up) {
  const d = q.x * up.x + q.y * up.y + q.z * up.z;
  return 2 * Math.atan2(d, q.w);
}

// Takes the turn out of a turn clip's hips (their rotation track), keeping it as clip.userData.turnYaw:
// { times, k (0 at the start, 1 at the end), total (rad, + left) }. parentQ: the hips' parent's turn in the
// body root's space (the track is in the parent's space). Does nothing to a clip already done (clips are shared).
export function stripTurnYaw(clip, parentQ) {
  if (!clip || clip.userData?.turnYaw) return clip?.userData?.turnYaw ?? null;
  const tr = clip.tracks.find((t) => /Hips\.quaternion$/.test(t.name));
  if (!tr) return null;
  const v = tr.values, n = tr.times.length;
  const upL = new THREE.Vector3(0, 1, 0).applyQuaternion(parentQ.clone().invert()); // (up, in the parent's space)
  // the hips' turn in root space at each key, relative to the first, unwrapped
  const yaw = new Float32Array(n);
  _q0.fromArray(v, 0).premultiply(parentQ).invert();
  let prev = 0;
  for (let i = 0; i < n; i++) {
    _q.fromArray(v, i * 4).premultiply(parentQ).multiply(_q0); // (from the first key's turn to this one's)
    let a = twist(_q, _v.set(0, 1, 0));
    while (a - prev > Math.PI) a -= 2 * Math.PI;
    while (a - prev < -Math.PI) a += 2 * Math.PI;
    yaw[i] = prev = a;
  }
  // out of the hips: each key turned back about up (in the parent's space) by its own turn
  for (let i = 0; i < n; i++) {
    _r.setFromAxisAngle(upL, -yaw[i]);
    _q.fromArray(v, i * 4).premultiply(_r).toArray(v, i * 4);
  }
  const total = yaw[n - 1] || 1e-6, k = new Float32Array(n);
  for (let i = 0; i < n; i++) k[i] = yaw[i] / total;
  (clip.userData ??= {}).turnYaw = { times: Float32Array.from(tr.times), k, total };
  return clip.userData.turnYaw;
}
const _v = new THREE.Vector3();

// How far through its turn (0..1) the clip is at time t (s, the clip's own).
export function turnAt(curve, t) {
  const T = curve.times, K = curve.k, n = T.length;
  if (t <= T[0]) return 0;
  if (t >= T[n - 1]) return 1;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; }
  const f = (t - T[lo]) / (T[hi] - T[lo]);
  return K[lo] + (K[hi] - K[lo]) * f;
}

// A step round for a look `d` rad away (+ left), crouched or not: { clip, ang, rate } (the clip's speed), or
// null if it isn't far enough or the clip isn't there.
export function pickTurn(d, crouched, has) {
  if (Math.abs(d) < TURN.start) return null;
  const left = d > 0, clip = crouched ? (left ? TURN_CLIPS.crouchLeft : TURN_CLIPS.crouchRight) : (left ? TURN_CLIPS.left : TURN_CLIPS.right);
  if (!has(clip)) return null;
  const ang = Math.sign(d) * Math.min(Math.abs(d), TURN.max);
  const rate = (crouched ? TURN.crouchRate : TURN.rate) * Math.pow(Math.PI / 2 / Math.abs(ang), TURN.quick);
  return { clip, ang, rate };
}
