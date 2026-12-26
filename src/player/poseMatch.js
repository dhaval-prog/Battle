// Pose-matched starts: a gait clip (walk, run, sprint, crouch walk) begun from anything that isn't a gait (standing,
// landing, leaving cover or a ledge) starts at the point of its cycle whose legs are closest to where the legs are
// now, instead of at its first frame. So the first step is taken with the foot that's already free, and the hips
// don't snap through half a stride in the fade. It's motion matching over the clips there are: each gait clip's
// leg-joint rotations are sampled once (MATCH.samples points through its cycle), and a start picks the best.
//
// The pose compared: the hip and knee rotations of both legs (local, as the clip sets them), each by how far apart
// two rotations are (1 - |dot|, 0 the same), the hips (thighs) counting more than the knees.
import * as THREE from 'three';

export const MATCH = { samples: 24, joints: { LeftUpLeg: 1, RightUpLeg: 1, LeftLeg: 0.6, RightLeg: 0.6 } };
const JOINTS = Object.keys(MATCH.joints);

// A clip's sampled leg poses: { times, q: Float32Array(samples * joints * 4) }, or null without leg tracks.
// prefix: the bones' name prefix in the tracks ('mixamorig1').
export function sampleLegs(clip, prefix = 'mixamorig1', n = MATCH.samples) {
  const tracks = JOINTS.map((j) => clip.tracks.find((t) => t.name === `${prefix}${j}.quaternion`));
  if (tracks.some((t) => !t)) return null;
  const times = new Float32Array(n), q = new Float32Array(n * JOINTS.length * 4);
  const ints = tracks.map((t) => t.createInterpolant());
  for (let i = 0; i < n; i++) {
    const t = (i / n) * clip.duration;
    times[i] = t;
    for (let j = 0; j < JOINTS.length; j++) {
      const v = ints[j].evaluate(t), o = (i * JOINTS.length + j) * 4;
      const len = Math.hypot(v[0], v[1], v[2], v[3]) || 1;
      q[o] = v[0] / len; q[o + 1] = v[1] / len; q[o + 2] = v[2] / len; q[o + 3] = v[3] / len;
    }
  }
  return { times, q };
}

// The time in the sampled clip whose legs best match `now` ({ LeftUpLeg: Quaternion, ... }: the bones' local
// rotations). Returns { t, cost } (cost: the weighted distance, 0 a perfect match).
export function bestStart(samples, now) {
  let best = 0, bestCost = Infinity;
  const n = samples.times.length;
  for (let i = 0; i < n; i++) {
    let cost = 0;
    for (let j = 0; j < JOINTS.length; j++) {
      const b = now[JOINTS[j]], o = (i * JOINTS.length + j) * 4, s = samples.q;
      cost += MATCH.joints[JOINTS[j]] * (1 - Math.abs(s[o] * b.x + s[o + 1] * b.y + s[o + 2] * b.z + s[o + 3] * b.w));
      if (cost >= bestCost) break;
    }
    if (cost < bestCost) { bestCost = cost; best = i; }
  }
  return { t: samples.times[best], cost: bestCost };
}

// The legs' local rotations now, from the character's bones ({ LeftUpLeg: bone, ... }).
const _now = Object.fromEntries(JOINTS.map((j) => [j, new THREE.Quaternion()]));
export function legsNow(bones) {
  for (const j of JOINTS) { if (!bones[j]) return null; _now[j].copy(bones[j].quaternion); }
  return _now;
}
