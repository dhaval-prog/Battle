// The gait clips fitted to a real person's step (player/character.js _footIK and update).
//  - FOOT_SPEED: how fast each clip's planted foot goes back under the body at its own pace (m/s, measured from
//    the clip). The body moves at the game's speed; the feet are moved along the way it goes (stride warping:
//    the clip's step made longer or shorter, each foot from under the hips) so a planted foot keeps still on the
//    ground whatever pace the clip plays at, instead of sliding.
//  - CADENCE: the pace each gait's clip plays at, as a share of the pace that matches the game's speed, so the
//    steps come as often as a real person's at that speed (a person runs at 4.2 m/s with about 170-180 steps a
//    minute, sprints at 6.6 m/s with about 200, walks at 1.7 m/s with about 120). The clips' own were 219, 240
//    and 108. With the stride warp the steps come out longer (run) or shorter (walk) to suit.
//  Full detail only, and on the ground: far off (no foot IK) the clips play at their own pace as before.

export const FOOT_SPEED = {
  walk_forward: 1.9, walk_forward_left: 1.83, walk_forward_right: 1.74, walk_left: 1.67, walk_right: 1.64,
  walk_backward: 1.93, walk_backward_left: 1.88, walk_backward_right: 1.83,
  run_forward: 4.58, run_forward_left: 3.87, run_forward_right: 4.57, run_left: 4.48, run_right: 4.48,
  run_backward: 4.42, run_backward_left: 4.44, run_backward_right: 4.0,
  sprint_forward: 6.61, sprint_forward_left: 6.67, sprint_forward_right: 6.83, sprint_left: 6.78, sprint_right: 6.73,
  sprint_backward: 7.22, sprint_backward_left: 6.95, sprint_backward_right: 6.66,
  walk_crouching_forward: 2.0, walk_crouching_forward_left: 2.05, walk_crouching_forward_right: 2.11,
  walk_crouching_left: 1.09, walk_crouching_right: 1.05, // (the project owner's clips)
  walk_crouching_backward: 2.05, walk_crouching_backward_left: 2.1, walk_crouching_backward_right: 2.04,
  strafe_aim_left: 1.39, strafe_aim_right: 0.41, strafe_pistol_left: 2.2, strafe_pistol_right: 2.5, run_empty: 5.97,
};

// The pace (x the speed-matched one) by gait: walk a little quicker, run and sprint slower.
export const CADENCE = { walk: 1.11, run: 0.77, sprint: 0.8, crouch: 1, run_empty: 0.86, strafe: 1 }; // (run and sprint: longer, fewer steps)
// The stride warp kept within this (a step at most this much longer or shorter than the clip's).
export const WARP = { min: 0.7, max: 1.32 };

export const gaitOf = (name) => {
  if (!name || !(name in FOOT_SPEED)) return null;
  if (name === 'run_empty') return 'run_empty';
  if (name.startsWith('strafe')) return 'strafe';
  if (name.includes('crouch')) return 'crouch';
  return name.split('_')[0];
};
export const cadenceOf = (name) => CADENCE[gaitOf(name)] ?? 1;

// Loops that don't end where they start (a hitch every lap: walk_backward 10.7°, run_right 9.4°, ...): the
// difference between the last frame and the first spread over the whole clip, each key turned by its share of
// it, so the last frame is the first and nothing jumps. Bone turns and the hips' place alike. Done once, as the
// clips load (main.js).
const LOOPS = /^(walk|run|sprint|idle|strafe)/;
export function fixLoops(clips, THREE) {
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), d = new THREE.Quaternion(), I = new THREE.Quaternion(), q = new THREE.Quaternion();
  const fixed = [];
  for (const c of clips) {
    if (!LOOPS.test(c.name) || c.name === 'run_jump' || c.name === 'run_throw_grenade') continue;
    let worst = 0;
    for (const t of c.tracks) {
      const n = t.times.length, T = t.times, dur = T[n - 1] - T[0];
      if (n < 3 || dur <= 0) continue;
      const v = t.values;
      if (t.name.endsWith('.quaternion')) {
        qa.fromArray(v, 0); qb.fromArray(v, (n - 1) * 4);
        if (qa.dot(qb) < 0) qb.set(-qb.x, -qb.y, -qb.z, -qb.w);
        const ang = qa.angleTo(qb);
        worst = Math.max(worst, ang);
        if (ang < 1e-4) continue;
        d.copy(qa).multiply(qb.invert()); // (takes the last frame back to the first)
        for (let i = 1; i < n; i++) {
          q.fromArray(v, i * 4);
          q.premultiply(I.identity().slerp(d, (T[i] - T[0]) / dur));
          q.toArray(v, i * 4);
        }
      } else if (t.name.endsWith('.position')) {
        for (let k = 0; k < 3; k++) {
          const e = v[k] - v[(n - 1) * 3 + k];
          if (Math.abs(e) < 1e-5) continue;
          for (let i = 1; i < n; i++) v[i * 3 + k] += e * (T[i] - T[0]) / dur;
        }
      }
    }
    if (worst > 0.02) fixed.push([c.name, +(worst * 180 / Math.PI).toFixed(1)]);
  }
  return fixed;
}
