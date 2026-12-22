// The player's locomotion decisions, kept apart from the page so they can be tested (tests/locomotion.test.mjs):
//  - pickGait: walk / run (or crouch / prone) from the stick, with hysteresis (there is no sprint): a thumb resting near
//    a boundary doesn't flip the gait (and the clip, and the speed) back and forth every few frames.
//  - pickDir: which of the 8 directions the move is, relative to where the body faces, with hysteresis
//    for the same reason (forward-right vs right, and so on).
//  - locomotionClip: which clip the legs play for a state (standing, moving, in the air), and how fast.
// PlayerController (controller.js) calls these each frame; the rest of its update (climbing, prone,
// one-shots, shooting, posture) is unchanged.

export const DIRS = ['forward', 'forward_right', 'right', 'backward_right', 'backward', 'backward_left', 'left', 'forward_left'];

// Stick amounts (0..1) where the gait changes. Going up needs a little more than coming down.
export const GAIT_EDGE = {
  walkRun: 0.55, // the old single threshold, now the middle of the band
  walkRunBand: 0.05, // walk -> run above 0.60, run -> walk below 0.50
};
// A direction is kept until the move is this far past the edge of its 45° sector (radians, 10°).
export const DIR_HYST = 10 * Math.PI / 180;

// gait: the gait last frame (null at first). s: { amount, aim, walk, crouched, prone, fire,
// forward (stick forward part), busy (reloading / healing), peek, handsEmpty, runToss }.
export function pickGait(prev, s) {
  if (s.runToss) return 'run'; // throwing on the run: keeps running whatever else
  if (s.prone) return 'prone';
  if (s.crouched) return 'crouch';
  let gait;
  if (s.aim || s.walk) gait = 'walk';
  else {
    const runAt = GAIT_EDGE.walkRun + (prev === 'run' ? -GAIT_EDGE.walkRunBand : GAIT_EDGE.walkRunBand);
    gait = s.amount < runAt ? 'walk' : 'run';
  }
  return gait;
}

// prev: last frame's direction index (0..7, or null when not moving). ang: the move's angle relative to
// where the body faces (radians, 0 = forward, + = right). Returns the index into DIRS.
export function pickDir(prev, ang) {
  const step = Math.PI / 4;
  const raw = ((Math.round(ang / step) % 8) + 8) % 8;
  if (prev === null || prev === undefined || prev === raw) return raw;
  const off = Math.abs(Math.atan2(Math.sin(ang - prev * step), Math.cos(ang - prev * step)));
  return off <= step / 2 + DIR_HYST ? prev : raw;
}

// The walk and run clips were made for 1.9 and 4.6 m/s (run_empty, running with nothing in the hands, 6); the
// paces are SPEED in controller.js. (No sprint: the sprint clips are only played in the air, a running jump.)
export const SPEED = { walk: 1.71, run: 4.2, crouch: 1.7 };
// A gun in the hands slows every gait by this share (1: not at all). The clips are played slower to match
// (clipScale), so the feet don't slide.
export const PACE = { armed: 1 };
// A gait's pace with or without a gun in the hands.
export const paceFor = (gait, handsEmpty) => SPEED[gait] * (handsEmpty ? 1 : PACE.armed);
const CLIP_SPEED = { walk: 1.9, run: 4.6, sprint: 6.6 };
const EMPTY_RUN = 5.97;
// Played slower to match the pace, so the feet don't slide.
export const clipScale = (clip) => { const k = clip.split('_')[0]; return CLIP_SPEED[k] && SPEED[k] && !clip.includes('crouch') ? SPEED[k] / CLIP_SPEED[k] : clip.includes('crouch') ? SPEED.crouch / 1.7 : 1; };
// Walking straight sideways while aiming or shooting: the shouldered strafes, at a slower pace. The clips
// step 1.41 m/s (left) and 0.76 m/s (right); played at the pace's speed.
// The run's clip in the air (a running jump) at this share of the run's pace: the strides long and slow.
const AIR_RUN = 0.7;
export const AIM_STRAFE = { speed: 1.3, left: 1.13, right: 0.81 }; // (both stepping about every 0.45 s: the right clip's own pace is much slower than the left's)

// The legs' clip (not prone, not a one-shot). s: { grounded, vy, current (the clip playing), moving, gait,
// dir (a DIRS name, forward diagonals already folded into 'forward'), crouched, aim, fire, shooting, turning,
// turnRate, has (name -> bool), handsEmpty (no gun in the hands) }. Returns { clip, timeScale }.
// Running up or down stairs (the controller's _stairs: `stairs` 'up' or 'down', `climb` the body's rise or drop in
// m/s): the stairs clips, going forward on foot, played so they climb or drop as fast as the body does (their own
// rates: `up`, `down`, m/s), within `min` and `max` of their own pace.
export const STAIRS = { up: 0.81, down: 1.22, min: 0.8, max: 3 };

export function locomotionClip(s) {
  let clip;
  if (s.grounded && s.moving && s.stairs && s.gait !== 'crouch' && (s.dir === 'forward' || s.dir === 'forward_left' || s.dir === 'forward_right') && !s.aim && s.has('stairs_' + s.stairs)) {
    const k = Math.min(STAIRS.max, Math.max(STAIRS.min, s.climb / STAIRS[s.stairs]));
    return { clip: 'stairs_' + s.stairs, timeScale: k };
  }
  // In the air off a running jump (airRun): once off the ground, a running clip goes on, slower, the
  // legs and arms cycling as if running on through the air (character.js reaches the legs forward coming down).
  if (!s.grounded && s.airRun && !(s.vy > 1.5 && s.current === 'jump_up')) {
    if (s.has('run_jump')) return { clip: 'run_jump', timeScale: 0 }; // (the running jump's own clip, timed by the controller: RUN_JUMP)
    if (s.handsEmpty && s.has('run_empty')) return { clip: 'run_empty', timeScale: AIR_RUN * SPEED.run / EMPTY_RUN };
    if (s.has('run_forward')) return { clip: 'run_forward', timeScale: AIR_RUN * clipScale('run_forward') };
  }
  if (!s.grounded) clip = s.vy > 1.5 && s.current === 'jump_up' ? 'jump_up' : 'jump_loop';
  else if (!s.moving) {
    if (s.crouched) clip = s.aim || s.shooting ? 'idle_crouching_aiming' : 'idle_crouching';
    else if (s.shooting) clip = 'firing_rifle';
    else clip = s.aim ? 'idle_aiming' : 'idle';
    // Turning on the spot (the camera has looked far away): the feet step round with the body instead of
    // the body spinning on planted feet (a side step the way it turns; + yaw is left).
    if (s.turning && !s.shooting && !s.aim && Math.abs(s.turnRate) > 0.6) {
      const side = s.turnRate > 0 ? 'left' : 'right';
      const step = s.crouched ? `walk_crouching_${side}` : `walk_${side}`;
      if (s.has(step)) clip = step;
    }
  } else {
    clip = s.gait === 'crouch' ? `walk_crouching_${s.dir}` : `${s.gait}_${s.dir}`;
    // Forward with nothing in the hands: running, the legs keep the gun run's clip, so the pace, the step and the
    // stance are the same with a gun or without, and only the arms swing free over it, in step (`arms`:
    // character.js ARMS_RUN).
    const fwd = s.dir === 'forward' || s.dir === 'forward_left' || s.dir === 'forward_right';
    if (s.gait === 'run' && s.handsEmpty && fwd && s.has('run_empty') && clip === 'run_forward') return { clip, timeScale: clipScale(clip), arms: true };
    if (s.gait === 'walk' && (s.aim || s.fire) && (s.dir === 'left' || s.dir === 'right') && s.has('strafe_aim_' + s.dir)) clip = 'strafe_aim_' + s.dir;
  }
  const timeScale = clip.startsWith('strafe_aim_') ? AIM_STRAFE.speed / AIM_STRAFE[clip.slice(11)] : s.moving ? clipScale(clip) * (s.handsEmpty ? 1 : PACE.armed) : clip.startsWith('walk') ? 1.15 : 1;
  return { clip, timeScale };
}
