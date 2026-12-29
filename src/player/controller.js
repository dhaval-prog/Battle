// Turns player input into movement + the right animation.
//
// Input (filled by keyboard/mouse or touch each frame):
//   moveX, moveY  -1..1 (right, forward; relative to the camera)
//   walk, sprint, aim, fire  (held)
//   jump, crouch, prone, reload, grenade  (one-press triggers, cleared after use)
//   peek  -1 / 0 / 1 (lean left / upright / right)
import * as THREE from 'three';
import { BodyState, can } from './bodyState.js';
import { PRONE, PRONE_TOSS } from './prone.js';
import { ROLL_CLIP, LAND_ROLL, rollAlong, rollContacts, rollClipLen, rollClipTime } from './roll.js';
import { DIRS, SPEED, PACE, AIM_STRAFE, STRAFE_JUMP, pickGait, pickDir, locomotionClip } from './locomotion.js';
import { COVER, findCover, snapTo, coverSides, tangentOf, seekCover } from './cover.js';
// In cover, the wall going on past a gap (controller _gapCover): looked for from `min` m past the edge to `max`
// (every `step`), the spot `into` m past the gap; the camera looking along the wall at least `look` to pick it.
const GAP = { min: 0.35, max: 5, step: 0.2, into: 0.6, look: 0.35 };
const _gpA = new THREE.Vector3(), _gpD = new THREE.Vector3(), _gpO = new THREE.Vector3();
import { COVER_ANIM, COVER_PLAY, sided } from './coverAnim.js';
import { TURN, pickTurn, turnAt } from './turnStep.js';
import { meleeTimes } from './melee.js';
import { TACTICAL } from '../weapons/gunAnim.js';


// Moving forward at an angle (up to 45° either side), the legs and hips turn into the way you go
// and the chest twists back to where you look (see Character.hipTwist).
const TWIST_MAX = Math.PI / 4;
const GRAVITY = 18;
const JUMP_SPEED = 7.6; // m/s up: about 1.6 m high, 0.84 s in the air
// The push before a jump (s): the knees bend and drive the body up (Character.jumpWind) before the feet leave the ground,
// so the jump starts from the legs, not from nothing; short enough not to be felt as a delay.
export const JUMP_WIND = 0.06;
// The plain jump's clip (jump_up: its hips go down 25 cm to 0.13 s, then up as the legs push): started at `from`
// (eased in over `fade`) as the push begins, at `rate`, so its crouch is at the bottom as the feet leave the ground.
export const JUMP_UP = { from: 0.08, rate: 1.6, fade: 0.06 };
// Landing standing still from a plain jump or a small drop: jump_down's knees taking it (its hips go down 19 cm from
// `from` s and back up), at `rate` (quicker the harder it lands: `per` per m/s down), handed back to the legs' clips
// after `dur` s or as soon as the stick moves.
export const JUMP_DOWN = { from: 0.31, rate: 1.25, per: 0.04, dur: 0.32, fade: 0.06 };
// The drop from the plane (world/skydrop.js), face down all the way. fall: the speed down (m/s); glide: how fast
// it slides forward pushing the stick a little; dive: the stick pushed right up, head first: down at up to `dive`
// m/s and forward at up to `diveGlide`. Left / right turns (bank: -1..1, eased in at `bankIn` /s; it turns at up
// to `yaw` rad/s, `diveYaw` diving, and the camera turns with it). Near the ground it flares (`flare` m above it,
// more falling faster: down to `touch` m/s) and lands in a roll and a flip (the clip `roll`), carried forward at
// `rollSpeed` m/s: no harm from it.
// The rolls (the Roll button): by stance and way (relative to where the body faces): [how long (s), how far (m)].
// Their shapes are player/roll.js's (rollShape): standing ones dynamic, crouched ones controlled, lying ones low
// and compact. The forward ones play the real roll (ROLL_CLIP: as long and as far as its part of the clip; the
// rest are without it).
export const DODGE = {
  land: { f: [rollClipLen('land'), 4.7] }, // (a jump on the sprint landing in a roll: _startLandRoll)
  stand: { f: [rollClipLen('stand'), 4.2], b: [1.0, 2.2], l: [0.95, 2.4], r: [0.95, 2.4] },
  crouch: { f: [rollClipLen('crouch'), 1.9], b: [0.9, 1.4], l: [0.8, 1.5], r: [0.8, 1.5] },
  prone: { f: [0.75, 0.8], b: [0.75, 0.6], l: [0.9, 1.0], r: [0.9, 1.0] },
};
// Steering a roll: the stick turns its way this fast (rad/s), up to `max` off where it set out, until `until` of
// it; from `out` of it, the stick held, it ends into a run. Mid-roll (standing or crouched, `low` of it) the body
// is down low and hard to hit.
export const ROLL_STEER = { rate: 0.6, max: 0.22, until: 0.7, out: 0.88, low: [0.18, 0.72] };
// Rolling on the move with the stick still held, it goes on with what it was doing: the roll keeps at least `k`
// of the speed it went in with (sprinting, running or walking; the clip's own roll over the shoulder hardly moves
// forward, so it read as a stop), and once the feet are under it (`up`, s of the roll's clip) it goes straight
// into the run or sprint, no standing up first.
export const ROLL_RUN = { k: 0.62, up: 1.32 };
// The roll (the drop's landing and the dodge button's): only the tuck and roll and the rise out of it, not the
// flip the clip goes on to (from..to, s of the clip; the drop's landing starts at `land`, the body already low
// as the feet touch), at `rate`; from `free` (s of the clip, the body coming up) Jump or the stick takes you out
// of it straight into a run or a jump, blended over `out` s, the roll's speed carried on into the run.
// About 0.75 s in all (a drop's landing), 0.6 s before you can go; it was about 2.5 s with the flip.
export const ROLL = { from: 0, land: 0.25, to: 1.75, rate: 2, free: 1.45, out: 0.15 };
export const SKY = { fall: 20, glide: 13, dive: 46, diveGlide: 22, yaw: 1.1, diveYaw: 1.6, bankIn: 2.4, flare: 9, touch: 7, rollSpeed: 3.4, funnel: 0.6 };
// Parts of the drop's clips (public/models/skydive.glb) held to, played back and forth (s): the head-first
// dive (its first moments level out of the spread).
const SKY_WIN = { skydive_2: [0.8, 4] };
const FIRE_INTERVAL = 0.1; // seconds between shots (~600 rpm)
// Grenade throw timing in the toss animation (clip seconds): the right hand
// reaches the belt at 0.45 s, the arm is drawn back at HOLD, lets go at RELEASE.
const GRAB_T = 0.45, HOLD_T = 1.5, RELEASE_T = 1.82;
// Thrown on the run (run_throw_grenade, rifle2.glb): started 0.6 s in, the right hand reaches the belt at
// 1.2 s and lets go at 1.72 s, the legs running all the while (no waiting with the arm drawn back: holding
// the button only shows the arc). The clip runs 3.27 m/s.
const RUN_TOSS = { grab: 1.2, hold: null, release: 1.72, start: 0.6, speed: 3.27 };
// How fast a throw is played: standing / crouched from TOSS_RATE.from s into the clip (the reach down for it
// starts at once) at TOSS_RATE.stand, about 0.8 s to the release (it was 1.5 s); on the run and lying down at
// TOSS_RATE.run / TOSS_RATE.prone (0.7 s on the run, was 1.1 s); let go after holding: TOSS_RATE.after.
const TOSS_RATE = { from: 0.25, stand: 2, run: 1.6, prone: 1.9, after: 2.6 };
const TOSS = { toss_grenade: { grab: GRAB_T, hold: HOLD_T, release: RELEASE_T }, prone_throw_grenade: PRONE_TOSS, run_throw_grenade: RUN_TOSS };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// The death clip for a hit from `from` (the body falls away from it: the clips' own falls, used where there's no ragdoll,
// far off and online): behind, ahead, from its right or its left (death_from_left: death_from_right's mirror image,
// main.js), a head hit its own (crouched too, ahead). `head`: the hit was at the head.
export function deathClip(ctl, from, head = false) {
  const c = ctl.c, has = (n) => c.has(n);
  if (!from) return 'death_from_the_front';
  const a = wrap(Math.atan2(from.x - c.root.position.x, from.z - c.root.position.z) - ctl.facing); // (+: on its left)
  if (Math.abs(a) > 2.36) return head && has('death_from_back_headshot') ? 'death_from_back_headshot' : 'death_from_the_back';
  if (Math.abs(a) < 0.79) {
    if (head && ctl.crouched && has('death_crouching_headshot_front')) return 'death_crouching_headshot_front';
    return head && has('death_from_front_headshot') ? 'death_from_front_headshot' : 'death_from_the_front';
  }
  const side = a < 0 ? 'death_from_right' : 'death_from_left';
  return has(side) ? side : 'death_from_the_front';
}
const dampAngle = (a, b, k, dt) => wrap(a + wrap(b - a) * (1 - Math.exp(-k * dt)));

// Mixamo clip name suffix for each of the 8 directions, clockwise from forward.
// Standing still, the legs turn this much back towards the camera (Mixamo's
// rifle stance is ~50° sideways; the upper body still aims at the crosshair).
const STANCE = 25 * Math.PI / 180;

// The ascenders (world/ascender.js): hands this far above the feet, hanging this far behind the cable; up at up
// to `up` m/s (gathering speed at `acc`, easing at the top), down at up to `down`; the swing off onto the
// platform and back over its edge onto the cable take `off` and `onto` s.
// The ascender's ride, up and down (_startAscend): the clip it hangs in (public/models/zip.glb).
const ZIP_CLIP = 'rope_hang';
// A zip-line (none on the map now): the jump up to it (s), gathering speed down it at `acc` up to `max` m/s,
// braking at `brake` to come in at `min` m/s.
const ZIP = { grab: 0.3, acc: 7, max: 12, brake: 6, min: 2.5 };
// The run into cover (_coverMove, while cover.run): the body goes low (Character.lowRun: `low` for a low wall,
// `lowHigh` for a high one, eased in over `ramp` s of the run); at a low wall, after `slideRun` s of running at least
// `slideSpeed` m/s, `slideAt` m out (no nearer than `slideMin`) it drops into a knee slide of `slideLen` s the rest of
// the way, turning its back to it; arriving at high cover after `hitRun` s at a full run, its back hits the wall
// (Character.coverHit, main.js: the thud). Arriving fast the turn's clip goes up to `turnFast` times quicker, so the
// turn is in the last strides. Pulled back mid-run: a skid of `skid` s, carried on `skidCarry` of its speed. A dash
// from cover to cover goes at a run, right down, glancing across (Character.glanceDir), and dives into a slide at the
// end when the next cover is a low wall.
export const COVER_RUN = { low: 1, lowHigh: 0.45, ramp: 0.35, slideRun: 0.35, slideSpeed: 3.6, slideAt: 1.9, slideMin: 0.55, slideLen: 0.45, hitRun: 0.5, turnFast: 1.5, skid: 0.3, skidCarry: 0.45 };
// Cover by itself (_coverThink; Settings › Auto cover: 'off' | 'assist' | 'full'). Assist: running straight at a wall
// within `snapReach` m (plus as far as it runs in `snapHold` s; the stick at least `snapDot` into its face) for
// `snapHold` s takes cover at it; shot at
// (threatAt) in the last `threatFor` s, the nearest cover within `seek` m that shields from the shooter is found
// (every `every` s: seekTarget, shown by the game) and the Cover button runs to it. Full: also, shot at and standing
// still `still` s, it runs there by itself if it's within `full` m. After leaving cover, none for `cool` s.
export const COVER_AUTO = { threatFor: 3.5, seek: 12, every: 0.25, cool: 0.8 };
// Killed going faster than `min` m/s: it slides on, slowing by `slow` /s (a sprint: about 2 m); faster than
// `forward` going forwards, it falls forwards.
const DEATH_SLIDE = { min: 1.2, slow: 3.5, forward: 3 };
const BACKPEDAL = 0.72; // running backwards (and backwards at a slant): this share of the run's speed
const ASCEND = { hands: 2.05, back: 0.24, up: 7.5, acc: 16, down: 6, grab: 0.22, off: 0.55, onto: 0.45, again: 1.5, pull: 0.24 };
// Off the cable into the body's own movement (ASC_OUT): let go riding, the body keeps `keep` of the cable's speed (up
// or down) and the swing's speed under it, falling from there (the landing, roll, stumble or knockdown by how it
// comes down: FALL_LAND, STUMBLE); swung off onto the platform with the stick held, it goes on at `carry` m/s, the
// knees taking the step down (`step`, m/s). The swing meets the wall in front (a ray `ray` m up the body): stopped
// `gap` m off it, bounced back with `bounce` of its speed, and a jolt through the body from `jolt` m/s.
// Out of cover or up off a ledge into a run (the stick held): the speed it leaves with (cover: `carry` x the step
// away's own; the ledge: `ledge` m/s along the way it climbed), and the run's clip faded in over `fade` s (longer
// than the usual 0.2, so the stand or step flows into the stride instead of cutting to it).
export const EXIT_BLEND = { carry: 0.9, ledge: 1.6, fade: 0.32 };
export const ASC_OUT = { keep: 0.85, carry: 2.4, step: 1.4, ray: 1.0, gap: 0.2, bounce: 0.35, jolt: 0.35 };
// (pull: going up, the hands come this much nearer the feet at full speed, the elbows bent: the body pulled up
// to the clamp, not hanging off straight arms.)
// Catching a ledge out of a jump and climbing up (mantling: _airLedge, _startHang, _updateHang).
//   reach: the most an edge can be above the feet for the hands to get to it, arms up (m; the body's own reach,
//     Character.hangReach, if less); low: an edge less than this above the feet is climbed straight over (the
//     ground climb's move), not hung from; d: how far ahead (m) a wall is looked for; face: the body's distance
//     from the wall hanging (m); room: headroom needed on top (m); depth: floor needed past the edge (m);
//   the parts' times (s): catch (the hands onto the edge, the body swinging in under it), hold (hanging), pull
//     (elbows bending, the chest up past the edge), press (the shoulders over the hands, the arms pushing down,
//     straightening), knee (one knee up onto the top, the body over it), stand.
//   The hands (m): hands, pressHands: each this far to the side of the middle hanging, and pushing down (a
//     little in, the elbows flared out: from behind, < and >); hook, press, plant: how far in past the edge
//     the wrist is hanging (fingers hooked over the lip), pushing down (the heels of the hands), and the knee's
//     side hand put down again further on as the knee comes up; stagger (s): the second hand catches this much
//     after the first; seat (m): the most a hand's own spot may be off the edge's height (else the edge's).
// Weighted, not quick (the mantle was taken out once for looking fast and light): the parts take about 2.9 s from
// catching to standing. Caught falling, the arms give `sag` m per m/s down (at most `sagMost`) and bounce back off
// it over `sagT` s; the legs swing under by `swing` m per m/s it came in at (character.js HANG_POSE.sway). The pull
// (pullCurve) is slow off the hang: `slow` of the way up by `at` of the pull, quicker through the middle, slow
// again over the top. Up onto the top it stands up (no roll over the shoulder).
// The running jump (a jump on the sprint): its own clip (public/models/jump.glb, `run_jump`: a Mixamo "Running
// Jump", a leap and a land, twice), one leap of it played over the flight: from `from` (s, the push off the ground)
// to `to` (the feet touching down), timed from the take-off to the landing (from the height and the fall), so it
// lands as the body does; eased in over `fade` s from the sprint. Its own rise and fall of the hips is taken out
// (character.js): the jump itself lifts the body.
export const RUN_JUMP = { from: 0.42, to: 1.13, fade: 0.1 };
// Catching an edge (_startHang): the 'Hang and Push with Foot' clip under the hang (the hands still put on the edge
// by the arms' IK): feet, about when (s) its feet are on the wall, crouched under the hands.
const HANG_CLIP = { name: 'hang_push', feet: 0.62, fade: 0.1 };
// Hanging on from the edge (LEDGE): the project owner's "Grab Wall Midair Idle" (hang_idle): the knees up, the feet
// braced on the wall, then letting the legs down into a straight hang, held there; climbing up from it goes on in
// the hang clip from its feet on the wall.
const HANG_IDLE = { name: 'hang_idle', fade: 0.12, back: 0.2 };
const VAULT_DEEP = 1.5, VAULT_PAST = 0.6; // m: the deepest top hopped over; where the hop lands past its far edge
// Over something knee high (a kerb, a low barrier: under `hopMax` m, from `low` m up running at it by itself): a long
// stride over it with the run's own legs (style 'hop') at the pace it came in at (`speed`: at least min, at most max
// m/s; `T` s at the least and the most, no quicker than `hop`), the body's floor `clear` m over the top, straight on
// into the run. Nothing else waist high (a barricade, a low wall) is vaulted: no vault animation, a jump. A window is
// climbed through (WINDOW_THRU).
//  - a drop behind: landing with the knees bent by how far it came down (Character.land); one over `fall` m a real
//    fall, still going at `keep` of the pace it came in at;
//  - auto (the controller's autoVault, Settings › Auto vault): running or sprinting straight at it, over it by
//    itself, taking off from a foot as it comes down (at its lowest, under `contact` m) between `far` and `near` m out
//    (each plus `farPer` / `nearPer` s of the pace), at `near` whatever the feet (looking out `look` m for it);
//  - the way over: one arc from the take-off to the landing, over the top bar (`bar`: its own width, down to
//    `barDrop` m below the top) from `front` m before the near face to `past` m past the far one, at least `lift` m
//    off the floor; slower over the top than at the take-off and the landing (`ease` of the pace); `window`: open air
//    over a top no higher than this is a window (not hopped through).
export const VAULT = { low: 0.3, hopMax: 0.6, speed: { min: 3.4, max: 7.4 }, T: [0.36, 1.1], hop: 0.36, clear: 0.05, window: 1.9, fall: 1.2, keep: 0.75,
  auto: { near: 0.3, nearPer: 0.03, far: 0.35, farPer: 0.06, look: 1.7, every: 1, contact: 0.25 },
  barDrop: 0.12, front: 0.15, past: 0.05, lift: 0.08, ease: 0.4 };
// Through a window (VAULT: open air over the sill lower than `window`; its glass doesn't stop you: it shatters as you
// go through, main.js kitGlass.touch): Jump in front of it, a sill `sill` m up (from the feet) with at least `room` m of opening over it, and no more than `drop` m down
// the other side: the body ducks through, bent double (the crouch-walk), over the sill at `pace` m/s (T s at the least
// and the most), and on. Never by itself (the auto vault).
export const WINDOW_THRU = { sill: [0.45, 1.35], room: 0.8, drop: 2.2, pace: 3.0, T: [0.6, 0.95] };
// The two-handed tuck vault (style 'tuck', and through a window, 'window': Jump in front of something waist high, from
// VAULT.hopMax up to `max` m, with a drop behind, or a window): the gun onto the back, both hands planted on the top,
// the knees pulled up to the chest and the legs swung through between the arms, over, and down on the far side with
// the arms coming off out wide, the gun back as it lands. The body's floor goes `sink` m under the top (the tucked
// feet clear it: character.js _vaultPose lifts them over), at `pace` m/s (T s at the least and the most).
export const TUCK = { max: 1.35, sink: 0.42, pace: 3.4, T: [0.55, 0.85] };
// Up onto a ledge: under HOP_UP m above the feet a hop up onto it at the run's pace (_startVault, style 'hop'; the auto
// vault too, on the sprint). Higher, up to the hands' reach: a jump catches the edge and climbs up it (HANG).
export const HOP_UP = 0.7;
// Hanging from a ledge (a jump straight up at a wall, the stick let go: _startHang with l.hang; _ledgeHold):
//   speed: shimmying along it (m/s, the stick pushed all the way); ahead: the edge must go on this far past the
//     body's middle to shimmy on (m); stride, stepT: each hand moves on this far (m), taking this long (s), the
//     one in the way it goes first; arc: the hand lifting off the top as it moves (m); bob: the body's dip with
//     each hand's step (m);
//   push, pushT: the stick pushed into the wall (climbing up) or away from it (letting go) this far, this long (s);
//   aimIn, aimOut: the free hand coming off the top for the gun (a weight a second) and back onto it;
//   turn: aiming, the chest opened this far round to the free (right) side when the aim is straight out
//     behind (rad); spread: the shots hanging, this much wilder (main.js fire: k times, plus add).
export const LEDGE = { speed: 0.75, ahead: 0.22, stride: 0.3, stepT: 0.2, arc: 0.06, bob: 0.018, push: 0.6, pushT: 0.18, aimIn: 5, aimOut: 4, turn: 1.15, spread: { k: 1.8, add: 0.012 }, peek: 0.5 };
// The mantle as one flowing movement (_updateHang): how much each part of the posture starts before the last ends
// (of the press's time: lift, the arms still bending as the press starts; over, the knee coming up before the press
// is done; of the pull's: press, the hands turning to push before the chest is all the way up; of the knee's: up,
// standing up as the knee is still coming on, pressOn: still pushing as the knee comes up); rollOver: how far
// the knee comes up onto the top tipping into a roll; dip (m): the hips sinking a touch as it tips forward.
export const MANTLE_FLOW = { lift: 0.8, press: 0.3, pressOn: 0.3, over: 0.6, up: 0.35, rollOver: 0.5, dip: 0.03 };
// A smooth curve through keys [[t, a, b], ...] at time t (cubic Hermite, monotone: no overshoot; the speed carried
// on through each key, still at the first, and at the last unless `go` (going on at the last key's speed)). [a, b].
// The vault's way along (of the way, at time s of it): quickest at the take-off and the landing, slowest over the top (VAULT.ease).
function vaultX(s) { return s + (VAULT.ease / (1 + VAULT.ease)) * Math.sin(2 * Math.PI * s) / (2 * Math.PI); }
function hermite(K, t, go = false) {
  const n = K.length;
  if (t <= K[0][0]) return [K[0][1], K[0][2]];
  if (t >= K[n - 1][0]) return [K[n - 1][1], K[n - 1][2]];
  let i = 0;
  while (t > K[i + 1][0]) i++;
  const h = K[i + 1][0] - K[i][0], u = (t - K[i][0]) / h, out = [];
  for (const c of [1, 2]) {
    const sl = (j) => (K[j + 1][c] - K[j][c]) / (K[j + 1][0] - K[j][0]);
    const tan = (j) => {
      if (j === 0) return 0;
      if (j === n - 1) return go ? sl(n - 2) : 0;
      const a = sl(j - 1), b = sl(j);
      return a * b <= 0 ? 0 : 2 / (1 / a + 1 / b); // (harmonic mean: monotone)
    };
    const p0 = K[i][c], p1 = K[i + 1][c], m0 = tan(i) * h, m1 = tan(i + 1) * h, u2 = u * u, u3 = u2 * u;
    out.push((2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1);
  }
  return out;
}
export const HANG = {
  reach: 2.2, low: HOP_UP, d: 0.62, face: 0.3, room: 1.2, depth: 0.5, catch: 0.22, hold: 0.45, pull: 0.85, press: 0.3, knee: 0.6, stand: 0.45,
  sag: 0.022, sagMost: 0.11, sagT: 0.45, swing: 0.02, pullCurve: { at: 0.4, slow: 0.22 },
  hands: 0.23, pressHands: 0.18, hook: -0.015, pressIn: 0.09, plant: 0.26, stagger: 0.1, seat: 0.12,
};
// Climbing up at a run (a jump at the wall going at it, not hanging from it: _startHang, m.fast): the quick
// clamber, no hang: the hands slap onto the top, the arms pull and press the body straight up over them, a knee
// onto it and up, on into the run, about `total` s from the catch. Each part's time is HANG's times `k` (catch,
// pull, press, knee, stand); no hold (the hang clip's swing isn't played), and out at `carry` m/s along the way.
export const CLIMB_RUN = { catch: 0.5, pull: 0.32, press: 0.45, knee: 0.38, stand: 0.36, carry: 3.6 };
// The sprint slide (_startSlide, _updateSlide): Crouch pressed while sprinting forwards drops the body into a knee
// slide (Character's slide pose, as into cover) for `dur` s, the speed it went in with (at least `min` m/s) easing
// down to `end` m/s (about 3 m in all); the stick steers it a little (`steer` rad/s). It ends early against a wall
// (less than `blocked` of the move let through) and off an edge (carried on into the fall). At the end, with the
// stick held, it's up and running (into the sprint); let go of, it stays crouched. Jump during it jumps out of it;
// another can't start for `cool` s.
// Letting go of the stick above `from` m/s: carried on at `carry` of the speed, easing to a stop over `dur` s
// (about 0.5 m from a sprint); a skid's sound and dust above `sound` m/s.
export const STOP_SKID = { from: 3.5, carry: 0.55, dur: 0.28, sound: 5.5 };
export const SLIDE = { dur: 0.7, min: 5.5, end: 3.2, steer: 1.2, blocked: 0.35, cool: 0.4 };
const LAND_ROLL_MIN = 0.4; // m: a jump on the sprint coming down at least this far lands in a roll (not onto something as high)
// Coming down from a height (FALL_LAND), by how far it fell (m): under `soft` the knees only (Character.land); from
// there a deep landing (Character.landPose: the knees well bent, the chest over, the arms out in front), slowed to
// `slow` of the pace and back to it over `back` s (more for a bigger drop) with the stick held; from `roll` on the
// move, the forward roll (LAND_ROLL); from `roll` standing still, down onto one hand (three-point), still for
// `hold` s (`holdHigh` from `high` m) before it can move, then up.
export const FALL_LAND = { soft: 1, roll: 2.5, high: 5, slow: 0.45, back: 0.4, hold: 0.28, holdHigh: 0.55 };
// Running off an edge (not a jump): the run's own clip kept going `keep` s into the air (the last stride carried
// on), not the jump's tucked pose at once.
export const OFF_EDGE = { keep: 0.22 };
// Falling down a wall face (_wallSlide): coming down faster than `from` m/s with a wall within `reach` m ahead at
// chest height (`at` m up; facing it, or the way it moves) and more than `above` m over the floor: turned to face
// it (at `turn`/s), kept `gap` m off it, and the hands and feet on it take `grip` of the fall's pull (a person
// pressed against a wall slows only a little). Character._wallPose has the body; main.js the scrape and dust.
export const WALL_SLIDE = { from: -1.5, reach: 0.7, at: 1.0, above: 0.9, turn: 10, gap: 0.36, grip: 0.18 };
const LOW_ROOF = 1.8; // m: under a ceiling lower than this you crouch (and can't stand up)
// Walking into a wall: below `stand` of the move let through (eased at `ease`), the legs stand still; below
// `walk`, a run slows to a walk.
const BLOCKED = { stand: 0.15, walk: 0.5, ease: 10 };
// The body's way across the ground as a velocity (m/s), not a pace set afresh each frame: it speeds up, brakes and
// changes way at a person's rates (m/s²), so it can't start, stop or turn round in a frame.
//  - accel: speeding up, by gait; brake: slowing (letting go, or pushing back against the way it's going);
//    turn: the part of the change across the way it's going (a curve, not a corner).
//  - air: in the air the body keeps the way it left the ground (a running jump carries on), and the stick only
//    nudges it at this rate.
//  - stepFrom: still carried along faster than this after letting go (braking, a dash, a stumble), the legs keep
//    stepping the way the body goes, at its pace (no sliding to a stop on still feet).
//  - pace: the legs' clip played at the body's own speed against the gait's (within these), as it speeds up and slows.
//  - pivot: turning sharply at speed (faster than pivotFrom, the stick's way further than this cosine off the body's),
//    the legs go on stepping the way the body still goes while it brakes, then step off the new way.
export const MOVE_DYN = { accel: { walk: 9, run: 13, sprint: 11, crouch: 9 }, brake: 20, turn: 24, air: 5, stepFrom: 0.9, pace: [0.65, 1.3], pivot: 0.1, pivotFrom: 2.2 };
// The dash (input.dash): a burst the way the stick points (straight ahead without it), from wherever the body is
// going. `push` s held at `speed` (no braking, no steering), then slowing at `brake` (less than a stop's: it runs
// out) until `dur`; again after `cool`. The body drops and leans into it (Character.dash, bodyDyn.js).
// The sprint's bar (this.stamina, 0..1): it lasts `drain` s of sprinting from full and fills again in `refill` s
// from empty when not sprinting. Sprinting is allowed whenever there is some left (a half bar: a 1.5 s sprint), but once
// emptied it has to come back to `min` first, and the sprint asked for again (Shift let go of and pressed, the stick eased off
// and pushed again): held on, it stays a run, no flicker of short sprints. Empty, it eases into the run.
// The CPU soldiers run on the same controller: the same bar.
export const STAMINA = { drain: 3, refill: 4, min: 0.1 };
export const DASH = { speed: 9.3, push: 0.16, dur: 0.45, brake: 8, cool: 0.9, steer: 0.5 };
// Momentum that the legs can't take (STUMBLE): what it costs, by how hard.
//  - reverse: pushing back against the way it's going this fast (a dash, a sprint): `step` a catch step, `stumble`
//    a stumble (the stick only partly heard for a moment).
//  - wall: running into a wall, by the speed straight into it: a bump, a stumble back, knocked off balance.
//  - land: coming down from a soft drop (FALL_LAND.soft) this fast across the ground, no roll: a stumble forward.
//  - dur: how long each lasts; ctl: the share of the stick's push heard meanwhile; brake: the feet's grip
//    meanwhile (less: it skids on).
//  - fall: knocked down (a blast, landing from a height where it can't roll): the body pitches over onto the
//    ground the way it was thrown (crouch_to_prone, quick), lies a moment (`hold`), and gets up.
export const STUMBLE = { reverse: { step: 6.2, stumble: 8.4 }, wall: { step: 4.4, stumble: 7.6, knock: 8.8 }, land: 5.5,
  dur: { step: 0.3, stumble: 0.6, knock: 0.9 }, ctl: { step: 1, stumble: 0.3, knock: 0 }, brake: 11,
  fall: { rate: 1.9, hold: 0.55, blast: 5, turn: 9 } };
// ---- More moves (player-move batch) ----
// Falling with the stick held (off an edge, not a jump): a ledge in reach of the hands is caught too (_airLedge),
// once falling faster than `fall` m/s and the stick pushed past `stick`.
export const AIR_CATCH = { stick: 0.5, fall: 0.6 };
// The wall jump (_wallJump): Jump in the air with a wall within `reach` m (ahead, or the way the body goes, or the
// wall it slides down): kicked off it, `up` m/s up and `out` m/s away from it, `along` of the speed along it kept.
// Once a jump (again after landing); not in the first `minAir` s of a jump.
export const WALL_JUMP = { reach: 0.8, at: 1.0, up: 6.2, out: 4.4, along: 0.7, minAir: 0.1, tired: 0.12 };
// A landing roll on cue: Crouch pressed in the last `window` s before landing from `from` m or more: down into
// the forward roll (even from standing), not the hard landing, the knock-down or the stumble.
export const ROLL_CUE = { window: 0.4, from: 1.4 };
// Climbing down (_climbDown): walking (or crouched) off an edge with `drop` m or more below: turned round to the
// wall and lowered onto the hands, hanging from the edge (LEDGE: let go to drop, Jump to climb back up). `dur` s to
// get down there.
export const CLIMB_DOWN = { drop: 1.3, dur: 0.55, face: 0.3 };
// The dive (Prone on the sprint or the run, faster than `from` m/s): out forward onto the front, carried on at
// `carry` of the speed (slowing to `end` m/s) over `dur` s, then lying down. The body: the dive roll's own leap
// (ROLL_CLIP, from `clip` s of it at `rate`) up to the hands touching down, then into the lying clip over `fade` s.
// The trigger still works through it and the slide (_shootTick).
export const DIVE = { from: 4.4, dur: 0.62, carry: 0.95, end: 0.6, clip: 0.3, rate: 1.25, fade: 0.2 };
// The gun rested on something (aiming, still, a ledge, sill or wall top just under the gun, within `ahead` m):
// steadier, `sway` of the drift and `recoil` of the kick (main.js). The gun's height above the feet: standing,
// crouched; the top between `below` m under it and `gap` m under it.
export const MOUNT = { ahead: [0.35, 0.6], gun: { stand: 1.38, crouch: 0.98 }, below: 0.42, gap: 0.04, sway: 0.3, recoil: 0.55, every: 4 };
// The tactical sprint (input.tacSprint: Sprint tapped twice going forward; on a phone the stick pushed to its edge
// twice): `k` times the sprint's pace for `dur` s, the bar going `drain` times as fast; again after `cool` s.
export const TAC_SPRINT = { k: 1.22, dur: 2.4, drain: 1.6, cool: 5, tap: 0.4, min: 0.25 };
// A hand on the wall (_wallTouchScan): walking or running past a wall within `reach` m at the side (or stopped at
// one in front), the free hand on it (Character._wallTouch). Running into one face on: both hands out to it, `brace` s.
export const WALL_TOUCH = { reach: 0.62, front: 0.75, at: 1.25, brace: 0.45, every: 3 };
// Hit hard while sprinting or running (hitStagger: main.js on a hit): `dmg` or more at `from` m/s or more: a catch step;
// twice that: a stumble.
export const HIT_STUMBLE = { dmg: 16, from: 4.2 };
// Tired (this.exert, the breathing): a climb up adds `climb`, a wall jump `wallJump`; main.js sways the gun more by it.
export const TIRED = { climb: 0.28, vault: 0.05 };
const STEP_UP = 0.68; // as world/solids.js (the sofa stairwell's steps and the snow cliff's are about 0.2 m)
// Stairs ahead (_stairs): the floor looked at `near` and `far` m ahead; each a step up (or down) of more than `min`
// and less than `step` m.
// Pace on stairs: the move's speed times this going up or down (eased at `ease`), so each step's foot lands.
const STAIR_PACE = { up: 0.55, down: 0.65, ease: 8 };
const STAIR_RAMP = { reach: 0.3, n: 9, hold: 0.16, ease: 16 };
const STAIR_LOOK = { near: 0.5, far: 1.15, min: 0.06, step: 0.72, hold: 0.25 }; // (far: about four of the sofa stairwell's 0.26 m deep steps)
const ease = (x) => x * x * (3 - 2 * x);
const smooth01 = (x) => ease(Math.min(1, Math.max(0, x)));
// Along the points a, ...via, b (e 0..1, the same time for each leg).
const along = (out, a, via, b, e) => {
  const pts = [a, ...via, b], n = pts.length - 1, i = Math.min(n - 1, Math.floor(e * n));
  return out.lerpVectors(pts[i], pts[i + 1], e * n - i);
};
const _c = new THREE.Vector3(), _o = new THREE.Vector3(), _f = new THREE.Vector3(), _t = new THREE.Vector3(), _hn = new THREE.Vector3(), _cv = new THREE.Vector3();
const _cs = new THREE.Vector3(), _cs2 = new THREE.Vector3(), _cs3 = new THREE.Vector3(), _cs4 = new THREE.Vector3(), _cs5 = new THREE.Vector3();

const _xcv = new THREE.Vector3(); // (the crosshair cover's search point)
export class PlayerController {
  // bounds: how far from the middle you can go, either way along x and z (a number), or a box { x0, x1, z0, z1 }
  // (the room is longer than it is wide). roof: the highest the feet go (under
  // a ceiling). skyTop: falling from above this height the bounds open out
  // (SKY.funnel metres a metre higher), so a jump from the plane well off to the side slides in as it comes down.
  constructor(character, { bounds = 190, roof = Infinity, skyTop = Infinity, skyK = 1, glideK = skyK } = {}) {
    this.c = character;
    this.bounds = bounds;
    this.box = typeof bounds === 'number' ? { x0: -bounds, x1: bounds, z0: -bounds, z1: bounds } : bounds;
    this.roof = roof;
    this.skyTop = skyTop;
    this.skyK = skyK; // the fall's speeds (SKY) times this: slower in a small room, so the fall is seen
    this.glideK = glideK; // and the glide across (SKY.glide, diveGlide)
    this.input = { dodge: null, moveX: 0, moveY: 0, walk: false, sprint: false, aim: false, fire: false, jump: false, jumpHeld: false, dash: false, crouch: false, prone: false, reload: false, grenade: false, grenadeHeld: false, peek: 0, cover: false };
    this.crouched = false;
    this.prone = false; // lying down (prone.js); getting down and up are one-shots (busy)
    this._proneIdle = 0; // seconds lying still (a look round now and then)
    this.vy = 0;
    this.grounded = true;
    this._free = 1; // (how much of the last move walls let through: see BLOCKED)
    this.busy = null; // name of a one-shot (grenade, landing, death) blocking locomotion
    this.body = new BodyState(); // what the body is doing, as one state (bodyState.js; Character.bodyState)
    this.reloading = null; // reload clip playing on the upper body (the legs keep moving)
    this.dead = false;
    this.healing = null; // { t, dur } while putting on a bandage
    this.vitals = null; // ammo (set by the game); without it the rifle never runs dry
    this._peakY = 0; // highest point of the current jump or fall
    this.fireTimer = 0;
    this.facing = 0; // yaw of the character
    this.state = '';
    this.exert = 0; // 0..1, out of breath after sprinting
    this.stamina = 1; this.sprintOut = false; this._sprintAgain = false; // the sprint's bar (STAMINA), whether it ran out, and whether it's waiting for the sprint to be asked for again
    this._turning = false;
    this.solids = null; // houses: walls stop the player, floors and stairs carry them (world/solids.js)
    this.move = null; // climbing over a ledge or out of a window, on an ascender: { kind, ... } (scripted)
    this.ascenders = []; // (world/ascender.js; the player's only) { foot, top, dir, exit, deck, rig }
    this.aim = null; // where the camera aims ({ from, dir }: the game sets it each frame): the Cover button's + (_crossCover)
    this.ziplines = []; // (none on the map now) { from, to, point(s), board, dir, length }
    this.terrainSpeed = null; // (pos) -> how fast you go there on foot, 0..1 (the deep snow on the mountains' slopes)
    this.terrainGrip = null; // (pos) -> how well the feet hold there, 0..1 (wet slime in the sofa's gutter: slower to start, turn and stop)
    this.terrainDrift = null; // (pos) -> { x, z } m/s the ground carries you along there, or null (a surge of water in the gutter)
    // The drop at the start of a match: { phase: 'plane' | 'fall' | 'roll', vel }, null once on your feet.
    // 'plane': riding in it (the game puts you at its seat); 'fall': face down; 'roll': landing, rolling over.
    this.sky = null;
    // Behind cover (player/cover.js, takeCover): null, or { n (the wall's face, pointing out at the body), anchor (where
    // the feet are against it), top, high, side (the way along it last moved: +1 right as seen facing the wall),
    // run (running into it: its spot), pop (0..1 stood up over a low wall or stepped out past an edge, aiming),
    // off (how far stepped out), edges ({ left, right }: how far the wall goes on), blind (shooting from behind
    // it without aiming), shot (where those shots come out: over its top or round its edge) }.
    this.cover = null;
    // Cover by itself (_coverThink): the setting, where the last shots at the body came from and how long ago (s), the
    // cover that would shield from them (or null), and the timers.
    this.threat = { at: new THREE.Vector3(), t: 1e9 };
    this.seekTarget = null;
    this._seekT = 0; this._coverCool = 0; this._skid = null;
    this.vel = { x: 0, z: 0 }; // the body's way across the ground, m/s (MOVE_DYN)
    this._dash = null; this._dashCool = 0; this._stumble = null; this._fall = null; this._tdir = [0, 0];
  }

  // ---- the drop from the plane ------------------------------------------------------------------------
  boardPlane() {
    this.dodge = null; this.c.rollPose = null;
    this.cancel();
    this.crouched = this.prone = false; this.c.prone = false; this.c.deadProne = false;
    this.busy = null; this.move = null;
    this.grounded = false; this.vy = 0;
    this.sky = { phase: 'plane', vel: new THREE.Vector3(), bank: 0, dYaw: 0, dive: 0 }; // (dive: 0..1, eased) // (dYaw: how far it turned, for the camera)
  }

  // Out of the plane, at `vel` (its speed: it falls behind as the air slows it).
  jumpOut(vel) {
    if (this.sky?.phase !== 'plane') return false;
    this.sky.phase = 'fall';
    this.sky.vel.copy(vel);
    this._skyClip(this.c.has('skydive') ? 'skydive' : 'jump_loop', 0.3);
    this.onSky?.('fall');
    return true;
  }

  _skyClip(name, fade, win = null) {
    this.c.play(name, { fade, restart: true });
    this._skyWin = win;
  }

  _updateSky(dt, camYaw) {
    const c = this.c, inp = this.input, root = c.root, s = this.sky;
    Object.assign(c.aimTarget, { yaw: 0, pitch: 0, ik: 0, head: 0 });
    c.stanceTarget = 0; c.peekTarget = 0; c.hipTwistTarget = 0; c.headTravelTarget = 0;
    if (s.phase === 'roll' && inp.jump) s.wantJump = true; // (Jump while landing: you jump as you come up)
    inp.jump = inp.crouch = inp.prone = inp.reload = inp.grenade = false;
    this.state = 'sky ' + s.phase;
    if (s.phase === 'plane') { c.skyPose = 0; return; }
    const v = s.vel, k = (r) => 1 - Math.exp(-r * dt);
    if (s.phase === 'roll') { this._skyRoll(dt); return; }
    // Left / right: bank and turn that way (the camera turns with it: dYaw), harder diving. Forward: head first,
    // faster down and forward (dive); back: spread out flat, slowing a little. The body faces where you look.
    const dive = Math.max(0, inp.moveY);
    s.dive += (dive - s.dive) * k(2);
    s.bank += (THREE.MathUtils.clamp(inp.moveX, -1, 1) - s.bank) * k(SKY.bankIn);
    const yaw = -s.bank * (SKY.yaw + (SKY.diveYaw - SKY.yaw) * s.dive) * dt;
    s.dYaw += yaw;
    const before = this.facing;
    const turn = wrap(camYaw + yaw - this.facing);
    this.facing = wrap(this.facing + Math.sign(turn) * Math.min(Math.abs(turn), 4 * dt));
    const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
    const K = this.skyK, fwd = this.glideK * (inp.moveY >= 0 ? SKY.glide * Math.min(1, inp.moveY * 3) * (1 - s.dive) + SKY.diveGlide * s.dive : SKY.glide * 0.35 * inp.moveY);
    // (turning, it carves sideways into the turn a little)
    const tx = fx * fwd - fz * s.bank * 3, tz = fz * fwd + fx * s.bank * 3;
    const ty = -K * (SKY.fall + (SKY.dive - SKY.fall) * s.dive) * (1 - 0.12 * Math.min(0, inp.moveY));
    v.x += (tx - v.x) * k(1.2); v.z += (tz - v.z) * k(1.2); v.y += (ty - v.y) * k(1.1);
    c.skyPose = 1 + s.dive; // 1: spread out, 2: head down
    c.skyBank = s.bank;
    // Flat and spread out (skydive); pushed forward, head first (skydive_2).
    const want = s.dive > 0.45 && c.has('skydive_2') ? 'skydive_2' : c.has('skydive') ? 'skydive' : null;
    if (want && c.currentName !== want) this._skyClip(want, 0.5, SKY_WIN[want]);
    // A clip held to part of itself (SKY_WIN): it plays back and forth between the two times.
    const w = this._skyWin, act = c.actions[c.currentName];
    if (w && act) {
      if (act.time > w[1] && act.timeScale > 0) act.timeScale = -act.timeScale;
      else if (act.time < w[0] && act.timeScale < 0) act.timeScale = -act.timeScale;
    }
    // Rolled into the turn (and a little into a quick turn of the camera).
    c.leanTarget = THREE.MathUtils.clamp(-s.bank * 0.75 - wrap(this.facing - before) / Math.max(dt, 1e-3) * 0.12, -0.9, 0.9);
    root.rotation.y = this.facing;
    const r = Math.max(0, root.position.y - this.skyTop) * SKY.funnel, b = this.box;
    root.position.x = THREE.MathUtils.clamp(root.position.x + v.x * dt, b.x0 - r, b.x1 + r);
    root.position.z = THREE.MathUtils.clamp(root.position.z + v.z * dt, b.z0 - r, b.z1 + r);
    root.position.y += v.y * dt;
    const floor = this.solids ? this.solids.ground(root.position.x, root.position.z, root.position.y + 0.5) : 0;
    const h = root.position.y - floor;
    // Close to the ground: flare (out of the dive, slowing hard) and start the roll as the feet come down.
    // (From higher up the faster it falls: about 3 g to come out of a full dive.)
    if (h < SKY.flare * K + -v.y * 0.55) {
      v.y += (-(SKY.touch * K + h * 1.1 * K) - v.y) * k(5);
      s.dive += (0 - s.dive) * k(4);
      if (h < Math.max(0.5, -v.y * 0.14)) this._skyLand();
    }
  }

  // A roll the way the stick points (relative to the camera, camYaw), or forward with the stick at rest: forward,
  // back, left or right of where the body faces (which it keeps), standing, crouched or lying down, each its
  // own movement (Character.rollShape). Only on the ground, and not while busy with something else (a reload goes on).
  // Lying down only left or right (`flick`: -1 / 1, the Roll button held and flicked that way on the screen; on a
  // keyboard the stick held left or right): never forward or back.
  // flick: lying down, -1 / 1 (a flick left / right); or { x, y } (Jump and Roll merged: the flick's way on the
  // screen, as the stick: y up is forward), which lying down only counts sideways.
  _startDodge(camYaw, flick = 0) {
    const c = this.c, inp = this.input;
    // (reloading standing or crouched is fine: the reload carries on through the roll, character.js _updateUpper;
    // lying down the whole body reloads)
    if (!can(this, 'roll') || this.reloading === 'prone_reloading' || this.healing || this._toss) return false; // (bodyState.js ENTER.roll)
    let mx = inp.moveX, my = inp.moveY;
    if (typeof flick === 'object') {
      if (this.prone) { if (Math.abs(flick.x) <= Math.abs(flick.y)) return false; flick = Math.sign(flick.x); }
      else { mx = flick.x; my = flick.y; flick = 0; }
    }
    if (flick) { mx = flick; my = 0; }
    if (this.prone && !flick && !(Math.abs(mx) > 0.5 && Math.abs(mx) > Math.abs(my))) return false;
    let dir = 'f', rel = 0;
    if (Math.hypot(mx, my) > 0.2) {
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -fz, rz = fx;
      rel = wrap(Math.atan2(fx * my + rx * mx, fz * my + rz * mx) - this.facing);
      dir = Math.abs(rel) < Math.PI / 4 ? 'f' : Math.abs(rel) > (3 * Math.PI) / 4 ? 'b' : rel > 0 ? 'l' : 'r';
    }
    if (this.prone && (dir === 'f' || dir === 'b')) dir = rel >= 0 ? 'l' : 'r'; // (the nearer side)
    const kind = this.prone ? 'prone' : this.crouched ? 'crouch' : 'stand';
    // Standing or crouched, any way but back (left, right, or anywhere between, just as the stick points): the body
    // turns that way as it pushes off and dives (crouched a short, low dive), then rolls, as the forward roll does
    // (and turns back to the view after).
    const turn = kind !== 'prone' && dir !== 'b' && c.has(ROLL_CLIP.name) ? rel : 0;
    if (turn) dir = 'f';
    const [len, dist] = DODGE[kind][dir];
    const way = this.facing + turn + { f: 0, b: Math.PI, l: Math.PI / 2, r: -Math.PI / 2 }[dir];
    // Forward, standing or crouched: the real roll (its part of the clip, at its rate); otherwise over the
    // crouching (or lying) clip, posed in code.
    const clip = dir === 'f' && kind !== 'prone' && c.has(ROLL_CLIP.name);
    const carry = this._moving && kind !== 'prone' && dir === 'f' ? SPEED[this._gaitNow] ?? 0 : 0; // (the speed it goes in with)
    this.dodge = { kind, dir, t: 0, len, dist, done: 0, way, way0: way, face0: this.facing, turn, clip, hits: rollContacts(kind, dir, clip), hit: 0, carry };
    if (clip) {
      const C = ROLL_CLIP[kind];
      // (Its time set each frame (rollClipTime: the dive quicker than the roll), not run on by the mixer.)
      c.play(ROLL_CLIP.name, { fade: kind === 'stand' ? 0.1 : 0.12, once: true, restart: true, timeScale: 0 });
      if (c.actions[ROLL_CLIP.name]) c.actions[ROLL_CLIP.name].time = C.from;
    } else if (kind === 'prone') c.play('prone_idle', { fade: 0.15 });
    else c.play(c.has('idle_crouching') ? 'idle_crouching' : 'idle', { fade: 0.12 });
    c.rollPose = { kind, dir, u: 0, clip };
    this.state = 'roll';
    this.onDodge?.(kind, dir);
    return true;
  }

  // Down a wall face (WALL_SLIDE): true while on it. c.wallSlide: { n (the wall's normal), at (a point on it),
  // t (s on it), land (s to the ground) } for the body (Character._wallPose).
  get wallSliding() { return !!this._ws; }
  _wallSlide(dt, floor) {
    const W = WALL_SLIDE, c = this.c, p = c.root.position, S = this._ws;
    let hit = null;
    if (this.solids && this.vy < W.from && !this.move && !this.sky && !this.prone && !this.dead && p.y - floor > W.above) {
      const ways = S ? [Math.atan2(-S.n.x, -S.n.z), this.facing] : [this.facing];
      if (this._lastWay && this._moving) ways.push(Math.atan2(this._lastWay[0], this._lastWay[1]));
      for (const a of ways) {
        const f = _f.set(Math.sin(a), 0, Math.cos(a));
        const r = this.solids.raycast(_o.set(p.x, p.y + W.at, p.z), f, W.reach);
        if (r && Math.abs(r.normal.y) < 0.35 && f.dot(r.normal) < -0.5) { hit = { d: r.distance, n: r.normal, at: _o.addScaledVector(f, r.distance) }; break; }
      }
    }
    if (!hit) {
      if (S) { this._ws = null; c.wallSlide = null; this.onWallSlide?.('end', null, -this.vy); }
      return false;
    }
    const s = this._ws ??= { t: 0, n: new THREE.Vector3(), at: new THREE.Vector3(), fresh: true };
    s.t += dt; s.d = hit.d;
    s.n.set(hit.n.x, 0, hit.n.z).normalize(); s.at.copy(hit.at);
    this.vy += GRAVITY * W.grip * dt; // (the hands and feet on it: a little of the pull taken)
    // turned to face it, and kept just off it
    this.facing += wrap(Math.atan2(-s.n.x, -s.n.z) - this.facing) * (1 - Math.exp(-W.turn * dt));
    c.root.rotation.y = this.facing;
    if (hit.d < W.gap) { p.x += s.n.x * (W.gap - hit.d); p.z += s.n.z * (W.gap - hit.d); }
    c.wallSlide = { n: s.n, at: s.at, t: s.t, land: c.airLand };
    if (s.fresh) { s.fresh = false; this.onWallSlide?.('start', s.at, -this.vy); }
    return true;
  }

  // The pace kept just after a landing from a height (FALL_LAND): `k` of it at first, back to all of it over `back` s.
  _landK() {
    const L = this._landSlow;
    if (!L) return 1;
    const u = THREE.MathUtils.clamp((L.t - L.hold) / L.back, 0, 1);
    return L.k + (1 - L.k) * u * u * (3 - 2 * u);
  }

  // Landing from a jump on the sprint: the roll from the hands touching down (ROLL_CLIP.land), straight on the way
  // it was running, carrying its speed; then (the stick held) back into the sprint.
  _startLandRoll() {
    const c = this.c, kind = 'land', dir = 'f', [len, dist] = DODGE.land.f, way = this.facing;
    const pace = THREE.MathUtils.clamp((this._lastSpeed ?? SPEED.sprint) / SPEED.sprint, 0.6, 1); // (a run's roll is shorter than a sprint's)
    this.dodge = { kind, dir, t: 0, len, dist: dist * pace, done: 0, way, way0: way, face0: way, turn: 0, clip: true, hits: rollContacts(kind, dir, true), hit: 0, carry: Math.max(SPEED.run, this._lastSpeed ?? SPEED.sprint) }; // (the pace it came in at)
    c.play(ROLL_CLIP.name, { fade: 0.1, once: true, restart: true, timeScale: 0 });
    if (c.actions[ROLL_CLIP.name]) c.actions[ROLL_CLIP.name].time = ROLL_CLIP.land.from;
    c.rollPose = { kind, dir, u: 0, clip: true };
    this.state = 'roll';
    this.onDodge?.(kind, dir);
  }

  _updateDodge(dt, camYaw) {
    const c = this.c, d = this.dodge, root = c.root, inp = this.input;
    d.t += dt;
    const u = Math.min(1, d.t / d.len);
    const stick = Math.hypot(inp.moveX, inp.moveY) > 0.3;
    // Steered a little by the stick (not lying down): its way turns towards where the stick points, the body with it.
    if (stick && d.kind !== 'prone' && u < ROLL_STEER.until) {
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -fz, rz = fx;
      const want = Math.atan2(fx * inp.moveY + rx * inp.moveX, fz * inp.moveY + rz * inp.moveX);
      const off = wrap(want - d.way);
      if (Math.abs(off) < Math.PI / 2) {
        const turn = THREE.MathUtils.clamp(off, -ROLL_STEER.rate * dt, ROLL_STEER.rate * dt);
        d.way = d.way0 + THREE.MathUtils.clamp(wrap(d.way + turn - d.way0), -ROLL_STEER.max, ROLL_STEER.max);
      }
    }
    // The body faces where it set out to (turned the way of a dive as it pushes off), and as it's steered.
    this.facing = d.face0 + d.turn * smooth01(u / 0.12) + wrap(d.way - d.way0);
    // How far along: each roll at its own pace (roll.js rollAlong).
    const along = rollAlong(d.kind, d.dir, u, d.clip);
    let step = (along - d.done) * d.dist;
    d.done = along;
    if (stick && d.carry) step = Math.max(step, d.carry * ROLL_RUN.k * dt); // (going on: the speed kept)
    root.position.x = THREE.MathUtils.clamp(root.position.x + Math.sin(d.way) * step, this.box.x0, this.box.x1);
    root.position.z = THREE.MathUtils.clamp(root.position.z + Math.cos(d.way) * step, this.box.z0, this.box.z1);
    this.solids?.push(root.position, true, true);
    if (this.solids) {
      const g = this.solids.groundAt(root.position.x, root.position.z, root.position.y + 0.3);
      // (rolled off an edge: not down to the ground below in one go, but falling from here, out of the roll)
      if (g < root.position.y - 0.45) {
        this.dodge = null; c.rollPose = null; this.state = ''; this.crouched = false;
        this.grounded = false; this.vy = 0; this._peakY = root.position.y; this._offEdge = { t: 0 }; c.offEdge = true;
        if (this._drawAfter) { this._drawAfter = false; c.holster(false); }
        return;
      }
      root.position.y = g;
    }
    root.rotation.y = this.facing;
    c.rollPose.u = u;
    if (d.clip && c.actions[ROLL_CLIP.name]) c.actions[ROLL_CLIP.name].time = rollClipTime(d.kind, u);
    // Meeting the ground (the hands, the shoulder, the feet): dust, a thud, the camera dips (main.js).
    while (d.hit < d.hits.length && u >= d.hits[d.hit][0]) { const i = d.hit++; this.onRollHit?.(d.hits[i][1], d.kind, i); }
    Object.assign(c.aimTarget, { yaw: 0, pitch: 0, ik: 0, head: 0 });
    c.stanceTarget = 0; c.peekTarget = 0; c.hipTwistTarget = 0; c.leanTarget = 0;
    this.moveSpeed = dt > 0 ? Math.abs(step) / dt : 0;
    // Out of it: at the end, or (standing or crouched, the stick held) a little early, straight into a run.
    const runOn = stick && d.kind !== 'prone' && (u >= ROLL_STEER.out || (d.clip && rollClipTime(d.kind, u) >= ROLL_RUN.up));
    if (u < 1 && !runOn) return;
    // Up out of it: standing again, crouched, or still lying down (the clips blend on into a move; with the stick
    // held the run's clip takes over from here, not the standing one first).
    this.dodge = null;
    c.rollPose = null;
    if (this._drawAfter) { this._drawAfter = false; c.holster(false); } // (up out of a roll over an edge: the gun back)
    if (d.kind === 'prone') c.play('prone_idle', { fade: 0.2 });
    else if (d.kind === 'crouch') { this.crouched = true; if (!stick) c.play(c.has('idle_crouching') ? 'idle_crouching' : 'idle', { fade: 0.25 }); }
    else { this.crouched = false; if (!stick) c.play('idle', { fade: 0.3 }); }
  }

  // Down low mid-roll (standing or crouched): hard to hit (main.js: the CPU soldiers' shots; online, sent as lying).
  get rollLow() {
    const d = this.dodge;
    if (!d || d.kind === 'prone') return false;
    const u = d.t / d.len;
    return u > ROLL_STEER.low[0] && u < ROLL_STEER.low[1];
  }

  // The roll clip from `from` (s of the clip) to ROLL.to at ROLL.rate; returns how long that takes.
  _playRoll(from, fade) {
    const c = this.c;
    c.play('roll', { fade, once: true, restart: true, timeScale: ROLL.rate });
    const a = c.actions.roll;
    if (a) a.time = from;
    return (Math.min(ROLL.to, c.clips.roll.duration) - from) / ROLL.rate;
  }

  // Out of a roll early: Jump pressed, or the stick held (run straight on out of it).
  _rollOut() {
    const inp = this.input;
    return !!(inp.jump || Math.hypot(inp.moveX, inp.moveY) > 0.3);
  }

  // Landing: a roll (LAND_ROLL), carried on forward over the ground (or, without the clip, a plain landing).
  _skyLand() {
    const c = this.c, s = this.sky;
    s.phase = 'roll'; s.t = 0;
    c.skyPose = 0; c.skyBank = 0; c.leanTarget = 0;
    s.bank = 0; s.dive = 0;
    this._skyWin = null;
    // Only a roll, as standing (LAND_ROLL: the dive roll from the hands touching down); without that clip, the old
    // landing roll and flip's roll; without either, a plain landing.
    if (c.has(ROLL_CLIP.name)) {
      c.play(ROLL_CLIP.name, { fade: 0.1, once: true, restart: true, timeScale: LAND_ROLL.rate });
      c.actions[ROLL_CLIP.name].time = LAND_ROLL.from;
      s.len = (LAND_ROLL.to - LAND_ROLL.from) / LAND_ROLL.rate; s.free = (LAND_ROLL.free - LAND_ROLL.from) / LAND_ROLL.rate;
    } else if (c.has('roll')) { s.len = this._playRoll(ROLL.land, 0.1); s.free = (ROLL.free - ROLL.land) / ROLL.rate; }
    else { c.play('idle', { fade: 0.25 }); c.land(1.2); s.len = 0; }
    this.onSky?.('roll');
  }

  _skyRoll(dt) {
    const c = this.c, s = this.sky, root = c.root, v = s.vel;
    s.t += dt;
    // Down onto the ground first, then rolling along it, slowing at the end of the flip.
    const floor = this.solids ? this.solids.ground(root.position.x, root.position.z, root.position.y + 0.5) : 0;
    v.y = root.position.y > floor ? Math.min(0, v.y - 30 * dt) : 0;
    root.position.y = Math.max(floor, root.position.y + v.y * dt);
    const go = s.wantJump || this._rollOut();
    const sp = SKY.rollSpeed * (s.len ? (go ? 1 : THREE.MathUtils.clamp((s.len + 0.2 - s.t) / 0.5, 0.3, 1)) : 0);
    root.position.x = THREE.MathUtils.clamp(root.position.x + Math.sin(this.facing) * sp * dt, this.box.x0, this.box.x1);
    root.position.z = THREE.MathUtils.clamp(root.position.z + Math.cos(this.facing) * sp * dt, this.box.z0, this.box.z1);
    this.solids?.push(root.position, true, true);
    root.rotation.y = this.facing;
    if (root.position.y > floor + 0.05 || (s.t < s.len && !(s.t >= (s.free ?? s.len) && go))) return;
    // On your feet, ready (early, going straight on into a run or a jump).
    root.position.y = floor;
    this.sky = null;
    c.skyPose = 0; c.leanTarget = 0;
    this.grounded = true; this.vy = 0; this._peakY = 0;
    if (s.wantJump) this.input.jump = true; // (the jump pressed during the roll: taken now)
    c.play('idle', { fade: go ? ROLL.out : 0.3 });
    this.onSky?.('landed');
  }

  // Too little room over the head to stand (LOW_ROOF m from the feet up to a ceiling).
  _lowRoof() {
    const w = this.solids, p = this.c.root.position;
    return !!w && w.ceilingAt(p.x, p.z, p.y + 0.3) - p.y < LOW_ROOF;
  }

  // ---- climbing ---------------------------------------------------------------------------
  // What Jump would do right now in front of the character: { kind: 'climb' | 'vault', ... } for a
  // ledge, low wall or window sill 0.5-1.75 m high within reach, or null (an ordinary jump).
  ledge(low = false) {
    const w = this.solids;
    if (!w || !this.grounded || this.busy || this.move || this.dead || this.prone) return null;
    const p = this.c.root.position;
    const f = _f.set(Math.sin(this.facing), 0, Math.cos(this.facing));
    // A wall in front, somewhere between the knees and the chest.
    let d = Infinity;
    for (const h of low ? [0.3, 0.55, 0.85, 1.15, 1.45] : [0.55, 0.85, 1.15, 1.45]) {
      const hit = w.raycast(_o.set(p.x, p.y + h, p.z), f, low ? VAULT.auto.look : 0.95);
      if (hit && Math.abs(hit.normal.y) < 0.5) d = Math.min(d, hit.distance);
    }
    if (d === Infinity) return null;
    // Its top, just past the face; and open air above it (a window, or nothing).
    // (A window sill can be only a few cm deep, so look at a few depths and take the highest.)
    let top = -Infinity, ax = 0, az = 0;
    for (const k of [0.04, 0.1, 0.2]) {
      const x = p.x + f.x * (d + k), z = p.z + f.z * (d + k), y = w.groundAt(x, z, p.y + 1.95);
      if (y > top + 0.01) { top = y; ax = x; az = z; }
    }
    const rise = top - p.y;
    if (rise < (low ? VAULT.low : 0.5) || rise > 1.75) return null;
    for (const h of [0.25, 0.75]) if (w.raycast(_o.set(p.x, top + h, p.z), f, d + 0.7)) return null;
    // Over it and down (a sill, a low wall, a barrier or barricade with a drop behind: out of a window, over the
    // top), or up onto it. Its far edge: where the floor first drops away past the face (VAULT_DEEP at most, a barricade's splayed legs: past
    // that it's a top to stand on); the landing VAULT_PAST beyond it.
    const room = w.ceilingAt(ax, az, top + 0.05) - top;
    for (let k = 0.15; k <= VAULT_DEEP + 1e-6; k += 0.1) {
      const y = w.groundAt(p.x + f.x * (d + k), p.z + f.z * (d + k), top + 0.3);
      if (y > top - 0.4 && y < top + 0.3) continue;
      const bx = p.x + f.x * (d + k + VAULT_PAST), bz = p.z + f.z * (d + k + VAULT_PAST), beyond = w.groundAt(bx, bz, top + 0.3);
      if (top - beyond > 0.4 && !w.raycast(_o.set(p.x, top + 0.3, p.z), f, d + k + VAULT_PAST + 0.25)) {
        // (the top bar's own width, where the floor first goes a little below the top: a barricade's splayed legs under it don't count)
        // Through a window (open air over the sill lower than VAULT.window; any glass in it shatters as you go): Jump
        // only, ducking through it (WINDOW_THRU). Over anything else waist high (a barricade, a low wall): a jump.
        const thru = room < VAULT.window;
        if (thru && (low || room < WINDOW_THRU.room || rise < WINDOW_THRU.sill[0] || rise > WINDOW_THRU.sill[1] || top - beyond > WINDOW_THRU.drop)) return null;
        if (!thru && (low ? rise >= VAULT.hopMax : rise > TUCK.max)) return null; // (waist high: Jump only, the tuck vault)
        let bar = 0.04;
        while (bar < k && w.groundAt(p.x + f.x * (d + bar + 0.05), p.z + f.z * (d + bar + 0.05), top + 0.3) > top - VAULT.barDrop) bar += 0.05;
        return { kind: 'vault', d, top, deep: k, bar: Math.min(bar, k), to: new THREE.Vector3(bx, beyond, bz), window: thru, tuck: !thru && rise >= VAULT.hopMax };
      }
      break;
    }
    if (room < 1.2 || rise < 0.5 || rise >= HOP_UP) return null; // no room to get up there, too low (a step), or higher than a hop up (a jump: the hands catch it, _airLedge)
    return { kind: 'climb', d, top, to: new THREE.Vector3(p.x + f.x * (d + 0.4), top, p.z + f.z * (d + 0.4)) };
  }

  // A ledge to catch out of a jump, right now: { top, d, n (the wall's face, pointing out), rise } or null.
  // Only once a jump, going at it (on the sprint or the stick held), with the edge in reach of the hands and room
  // on top to stand; a wall too high, a ledge with something over it, or no floor past the edge: nothing.
  _airLedge() {
    const w = this.solids, inp = this.input;
    // (or falling with the stick held, off an edge: a ledge ahead caught on the way down, AIR_CATCH)
    const falling = !this._jumped && this.vy < -AIR_CATCH.fall && Math.hypot(inp.moveX, inp.moveY) > AIR_CATCH.stick;
    if (!w || !(this._jumped || falling) || this._grabbed || this.move || this.dodge || this.dead || this.prone || this.sky) return null;
    // (the stick let go, a jump straight up at a wall close ahead: hanging from its top, LEDGE)
    const hang = !this._vault && !this._airRun && Math.hypot(inp.moveX, inp.moveY) < 0.3;
    const p = this.c.root.position, f = _f.set(Math.sin(this.facing), 0, Math.cos(this.facing));
    const reach = Math.min(HANG.reach, this.c.hangReach ?? 2.05);
    let d = Infinity;
    const n = _hn;
    for (const h of [0.7, 1.05, 1.4, 1.75]) {
      const hit = w.raycast(_o.set(p.x, p.y + h, p.z), f, HANG.d);
      if (hit && Math.abs(hit.normal.y) < 0.5 && hit.distance < d) { d = hit.distance; n.copy(hit.normal).setY(0).normalize(); }
    }
    if (d === Infinity || (hang && d > HANG.d * 0.8)) return null;
    if (n.dot(f) > 0) n.negate();
    if (n.dot(f) > -0.6) return null; // (a wall met side-on: no)
    // Its top, just past the face, no higher than the hands reach.
    let top = -Infinity;
    for (const k of [0.06, 0.14, 0.26]) {
      const y = w.groundAt(p.x + f.x * (d + k), p.z + f.z * (d + k), p.y + reach + 0.3);
      top = Math.max(top, y);
    }
    const rise = top - p.y;
    if (rise < (hang ? HANG.low : 0.45) || rise > reach) return null;
    // A floor to stand on past the edge, headroom over it, and nothing in the way of the body going over
    // (hanging, not needed: then it can't climb up from there, only shimmy, shoot and let go).
    const ok = this._roomOnTop(p, f, d, top);
    if (!ok && !hang) return null;
    return { top, d, n: n.clone(), rise, hang, canClimb: ok };
  }
  _roomOnTop(p, f, d, top) {
    const w = this.solids, ex = p.x + f.x * (d + HANG.depth), ez = p.z + f.z * (d + HANG.depth);
    if (Math.abs(w.groundAt(ex, ez, top + 0.3) - top) > 0.15) return false;
    if (w.ceilingAt(ex, ez, top + 0.05) - top < HANG.room) return false;
    for (const h of [0.3, 1.0]) if (w.raycast(_o.set(p.x, top + h, p.z), f, d + HANG.depth + 0.3)) return false;
    return true;
  }

  // Caught: the hands onto the edge and the body in under it, facing the wall; then (_updateHang) hanging a
  // moment, pulling up, a knee onto the top, over and up, and on (into the sprint with the stick held).
  // A low edge (under HANG.low above the feet) is climbed straight over instead.
  _startHang(l) {
    const c = this.c, p = c.root.position;
    this._grabbed = true; this._vault = false;
    this._airRun = false; c.airRun = false; this._sideJump = null;
    const f = _f.copy(l.n).negate(); // into the wall
    this.facing = Math.atan2(f.x, f.z);
    if (!l.hang && l.rise < HANG.low) {
      this._jumped = false;
      return this._startLedge({ kind: 'climb', d: l.d, top: l.top, to: new THREE.Vector3(p.x + f.x * (l.d + 0.4), l.top, p.z + f.z * (l.d + 0.4)) });
    }
    const face = new THREE.Vector3(p.x + f.x * l.d, l.top, p.z + f.z * l.d); // the edge, straight ahead
    const reach = Math.min(HANG.reach, c.hangReach ?? 2.05);
    this.move = {
      kind: 'hang', t: 0, from: p.clone(), vy: this.vy, edge: face, dir: f.clone(), top: l.top,
      // the feet hanging, arms up; or, caught with the edge lower than that (about the chest), only a little sag
      // onto bent arms and straight on up; never down into a floor close below
      hangY: Math.max(l.top - reach, p.y - 0.12, (this.solids?.groundAt(p.x, p.z, p.y + 0.3) ?? 0) + 0.2),
      at: new THREE.Vector3(face.x - f.x * HANG.face, 0, face.z - f.z * HANG.face),
      to: new THREE.Vector3(face.x + f.x * 0.42, l.top, face.z + f.z * 0.42),
      knee: Math.random() < 0.5 ? 1 : -1, // which knee goes up first (1: the right)
      // hanging there (LEDGE): until the stick or Jump says otherwise
      ledge: l.hang ? { on: true, climb: !!l.canClimb, push: 0, back: 0, shoot: 0, step: null, bobT: 0 } : null,
    };
    // Where each hand goes (sd 1: the right), on the top as it really is under it (an uneven top: each hand
    // its own height); the knee's side catches first.
    const m0 = this.move, spot = (sd, inn, wide) => this._edgeSpot(m0, sd, inn, wide);
    m0.hands = [1, -1].map((sd) => ({ sd, hook: spot(sd, HANG.hook), press: spot(sd, HANG.pressIn, HANG.pressHands), plant: spot(sd, HANG.plant), tc: HANG.catch * 0.6 + (sd === m0.knee ? 0 : HANG.stagger), hit: false }));
    // (Caught high, arms already bent: hardly a hang, and a shorter pull.)
    const m = this.move, high = smooth01((m.hangY - (l.top - reach)) / 0.5);
    m.hold = HANG.hold * (1 - 0.75 * high);
    // (at a run: the quick clamber, CLIMB_RUN; else the slow, weighted climb)
    m.fast = !l.hang;
    const R = m.fast ? CLIMB_RUN : null;
    m.tm = { catch: HANG.catch * (R?.catch ?? 1), press: HANG.press * (R?.press ?? 1), knee: HANG.knee * (R?.knee ?? 1), stand: HANG.stand * (R?.stand ?? 1) };
    if (R) for (const hd of m.hands) hd.tc = m.tm.catch * 0.6 + (hd.sd === m.knee ? 0 : HANG.stagger * 0.4);
    // With the hang clip (HANG_CLIP: hanging, the legs swinging back, the knees up and the feet onto the wall) the
    // hold runs on to where its feet find the wall, the pull up then starting off them (caught high: sooner).
    m.clip = !m.fast && c.has(HANG_CLIP.name);
    if (m.clip) m.hold = Math.max(m.hold, (HANG_CLIP.feet - HANG.catch) * (1 - 0.6 * high));
    m.pull = HANG.pull * Math.max(0.45, (l.top - 0.95 - m.hangY) / Math.max(0.3, reach - 0.95));
    if (m.fast) { m.hold = 0.02; m.pull *= CLIMB_RUN.pull; m.sag *= 0.4; }
    // (the weight it came in with: the arms' give by how fast it was coming down, the legs' swing by how fast it came at the wall)
    m.sag = THREE.MathUtils.clamp(Math.max(0, -this.vy) * HANG.sag + 0.015, 0.015, HANG.sagMost);
    m.swing = THREE.MathUtils.clamp(Math.hypot(this.vel.x, this.vel.z) * HANG.swing + 0.02, 0.02, 0.12);
    this.vel.x = this.vel.z = 0;
    this.busy = 'climb';
    this.vy = 0;
    this._fallT = 0; c.fallT = 0;
    // Both hands for the edge: the gun goes onto the back, and comes back once up.
    this._drawAfter = c.armed && c.holster(true);
    if (l.hang && c.has(HANG_IDLE.name)) { m.idle = true; c.play(HANG_IDLE.name, { fade: HANG_IDLE.fade, once: true, restart: true }); }
    else if (m.clip) {
      c.play(HANG_CLIP.name, { fade: HANG_CLIP.fade, once: true, restart: true });
      // (caught high: on into it, past the long hang)
      c.actions[HANG_CLIP.name].time = HANG_CLIP.feet * 0.6 * high;
    } else c.play('idle', { fade: 0.15 });
    this.onClimb?.('hang');
  }

  // A spot on the edge being hung from (m.edge, m.top, m.dir): off = how far to the climber's right of the middle,
  // inn = how far in over the top (on the top as it really is under it: an uneven top, each hand its own height).
  _edgeSpot(m, sd, inn, wide = HANG.hands, off = sd * wide) {
    const f = m.dir, q = m.edge.clone().addScaledVector(_cs5.set(-f.z, 0, f.x), off).addScaledVector(f, Math.max(0.03, inn));
    const g = this.solids?.groundAt(q.x, q.z, m.top + HANG.seat);
    q.y = g != null && Math.abs(g - m.top) < HANG.seat ? g : m.top;
    if (inn < 0.03) q.addScaledVector(f, inn - 0.03); // (hooked: the wrist just out over the lip)
    return q;
  }

  // Hanging from the ledge (LEDGE): the stick along it shimmies, into it (or Jump) climbs up, away from it (or
  // Crouch) lets go; aiming, the right hand comes off the top with the gun and shoots one-handed. Returns 'climb'
  // (on into the pull up), 'drop' (let go) or nothing (still hanging).
  _ledgeHold(dt) {
    const m = this.move, L = m.ledge, c = this.c, p = c.root.position, inp = this.input, f = m.dir, side = _cs.set(-f.z, 0, f.x);
    const cy = this._camYaw ?? this.facing, fx = Math.sin(cy), fz = Math.cos(cy);
    const amount = Math.hypot(inp.moveX, inp.moveY), l = amount || 1;
    const wx = (fx * inp.moveY - fz * inp.moveX) / l, wz = (fz * inp.moveY + fx * inp.moveX) / l;
    const along = amount > 0.3 ? wx * side.x + wz * side.z : 0, into = amount > 0.3 ? wx * f.x + wz * f.z : 0;
    // Aiming: the gun into the right hand (off the back), the hand off the top.
    const gun = !c.rifleGone && !!c.rifle;
    const aim = !!inp.aim && gun;
    if (aim && c.rifleHand === 'holster') c.holster(false);
    L.shoot = Math.max(0, Math.min(1, L.shoot + (aim && c.rifleHand === 'right' ? LEDGE.aimIn : -LEDGE.aimOut) * dt));
    if (!aim && L.shoot <= 0 && c.rifleHand === 'right' && !c._hol) { c.holster(true); this._drawAfter = true; }
    // Shooting one-handed (main.js fire reads shotFired; wilder hanging: LEDGE.spread).
    this.fireTimer -= dt;
    if (inp.fire && aim && L.shoot > 0.8 && c.rifleHand === 'right' && !c._hol && this.vitals?.mag > 0 && this.fireTimer <= 0 && !this.jammed) {
      this.fireTimer = this.fireInterval ?? FIRE_INTERVAL;
      this._lastShot = 0;
      this.vitals.mag--;
      c.muzzleFlash();
      this.shotFired = true;
    }
    // Up: Jump, or the stick held into the wall a moment (not with the gun out).
    L.push = into > LEDGE.push ? L.push + dt : 0;
    L.back = into < -LEDGE.push ? L.back + dt : 0;
    if ((inp.jump || L.push > LEDGE.pushT) && L.climb && L.shoot <= 0 && !L.step) { inp.jump = false; return 'climb'; }
    if (inp.crouch || L.back > LEDGE.pushT) { inp.crouch = inp.jump = false; return 'drop'; }
    inp.jump = false;
    // Along it, while the edge goes on (and nothing's in the way beside the body).
    let moved = 0;
    if (Math.abs(along) > 0.35 && L.shoot < 0.2) {
      const sd = Math.sign(along), step = LEDGE.speed * Math.min(1, Math.abs(along) * 1.3) * dt;
      const e = this._edgeAt(m, sd * (step + LEDGE.ahead));
      if (e && !this.solids.raycast(_o.set(p.x, m.top - 0.55, p.z), _cs2.copy(side).multiplyScalar(sd), step + 0.3)) {
        const e2 = this._edgeAt(m, sd * step);
        if (e2) {
          const dy = e2.top - m.top;
          m.edge.copy(e2.edge); m.top = e2.top; m.hangY += dy;
          m.at.set(m.edge.x - f.x * HANG.face, 0, m.edge.z - f.z * HANG.face);
          L.climb = this._roomOnTop(_cs3.set(m.at.x, m.hangY, m.at.z), f, HANG.face, m.top);
          moved = sd;
        }
      }
    }
    // The hands: each on the edge where it was put, moved on by turns as the body goes (the one in the way first).
    for (const hd of m.hands) {
      const S = hd.step;
      if (S) {
        S.k = Math.min(1, S.k + dt / LEDGE.stepT);
        hd.hook = this._edgeSpot(m, hd.sd, HANG.hook, HANG.hands, S.off0 + (S.off1 - S.off0) * smooth01(S.k));
        hd.hook.y += LEDGE.arc * Math.sin(Math.PI * S.k);
        if (S.k >= 1) { hd.step = null; hd.off = S.off1; this.onHang?.('hand', hd.sd); }
        continue;
      }
      hd.off ??= hd.sd * HANG.hands;
      // (kept where it was on the edge: its offset from the middle shifts as the middle moves)
      if (moved) hd.off -= moved * LEDGE.speed * Math.min(1, Math.abs(along) * 1.3) * dt;
      hd.hook = this._edgeSpot(m, hd.sd, HANG.hook, HANG.hands, hd.off);
      const rest = hd.sd * HANG.hands, lag = (rest - hd.off) * (moved || 0), other = m.hands.find((h) => h !== hd);
      const lead = hd.sd === moved;
      if (moved && !other.step && lag > LEDGE.stride * (lead ? 0.25 : 0.5)) hd.step = { k: 0, off0: hd.off, off1: rest + moved * LEDGE.stride * 0.5 };
    }
    // (stopped: the hands back where they hang)
    if (!moved) for (const hd of m.hands) if (!hd.step && Math.abs(hd.off - hd.sd * HANG.hands) > 0.04 && !m.hands.some((h) => h.step)) hd.step = { k: 0, off0: hd.off, off1: hd.sd * HANG.hands };
    L.bobT += moved ? dt : 0;
    const stepping = m.hands.find((h) => h.step);
    m.bob = stepping ? -LEDGE.bob * Math.sin(Math.PI * stepping.step.k) : 0;
    return null;
  }
  // The edge `off` m along it (to the climber's right) from the middle of where it hangs: { edge, top } or null
  // (no wall face there, or its top too far up or down from this one's).
  _edgeAt(m, off) {
    const f = m.dir, side = _cs4.set(-f.z, 0, f.x), w = this.solids;
    const bx = m.at.x + side.x * off, bz = m.at.z + side.z * off;
    const hit = w.raycast(_o.set(bx - f.x * 0.1, m.top - 0.2, bz - f.z * 0.1), f, HANG.face + 0.45);
    if (!hit || Math.abs(hit.normal.y) > 0.5) return null;
    const d = hit.distance - 0.1;
    let top = -Infinity;
    for (const k of [0.05, 0.12, 0.22]) top = Math.max(top, w.groundAt(bx + f.x * (d + k), bz + f.z * (d + k), m.top + 0.3));
    if (!(Math.abs(top - m.top) < 0.2)) return null;
    // (headroom for the hands over the top)
    if (w.ceilingAt(bx + f.x * (d + 0.1), bz + f.z * (d + 0.1), top + 0.02) - top < 0.12) return null;
    return { edge: new THREE.Vector3(bx + f.x * d, top, bz + f.z * d), top };
  }

  _updateHang(dt) {
    const m = this.move, c = this.c, p = c.root.position, H = HANG, inp = this.input;
    m.t += dt;
    const TM = m.tm ?? H; // (each part's time: the quick clamber's own, CLIMB_RUN)
    const t1 = TM.catch, t2 = t1 + m.hold, t3 = t2 + m.pull, tp = t3 + TM.press, t4 = tp + TM.knee, t5 = t4 + TM.stand;
    const t = m.t;
    let grip = 1, lift = 0, over = 0, up = 0, press = 0, phase;
    if (t < t1) { // catching: in under the edge, the rise taken out (a little sag onto the arms at the end)
      phase = 'catch';
      const e = ease(t / t1);
      if (m.down && t + dt >= t1) this.facing = m.down.to;
      p.x = m.from.x + (m.at.x - m.from.x) * e;
      p.z = m.from.z + (m.at.z - m.from.z) * e;
      p.y = m.from.y + (m.hangY - m.from.y) * e + m.vy * 0.25 * t1 * Math.sin(Math.PI * t / t1) * 0.5;
      grip = smooth01(t / (t1 * 0.6));
      // (climbing down: turned round to the wall as it lowers, the knees bending first: CLIMB_DOWN)
      if (m.down) {
        const k = smooth01(t / (t1 * 0.6));
        this.facing = m.down.from + wrap(m.down.to - m.down.from) * k;
        p.y = m.from.y + (m.hangY - m.from.y) * (e * e);
        grip = smooth01((t - t1 * 0.3) / (t1 * 0.5));
      }
    } else if (t < t2 || m.ledge?.on) { // hanging: a small sag and bounce off the arms, the legs swinging under
      phase = 'hold';
      // Hanging there (LEDGE): the clock held in the hang, the hang clip held with the feet braced on the wall.
      if (m.ledge?.on) {
        m.t = t1 + Math.min(m.t - t1, m.hold * 0.999);
        if (m.clip && c.actions[HANG_CLIP.name] && c.actions[HANG_CLIP.name].time >= HANG_CLIP.feet) c.actions[HANG_CLIP.name].timeScale = 0;
        const r = this._ledgeHold(dt);
        if (r === 'climb') {
          m.ledge.on = false;
          if (m.idle && m.clip) { m.idle = false; c.play(HANG_CLIP.name, { fade: HANG_IDLE.back, once: true, restart: true }); c.actions[HANG_CLIP.name].time = HANG_CLIP.feet; }
          if (c.actions[HANG_CLIP.name]) c.actions[HANG_CLIP.name].timeScale = 1;
          for (const hd of m.hands) { hd.hook = this._edgeSpot(m, hd.sd, HANG.hook); hd.press = this._edgeSpot(m, hd.sd, HANG.pressIn, HANG.pressHands); hd.plant = this._edgeSpot(m, hd.sd, HANG.plant); hd.step = null; }
          m.hold = Math.max(0.01, m.t - t1); m.path = null;
          m.to.set(m.edge.x + m.dir.x * 0.42, m.top, m.edge.z + m.dir.z * 0.42);
          if (c.rifleHand === 'right' && c.holster(true)) this._drawAfter = true;
          return true;
        }
        if (r === 'drop') return this._letGo();
      }
      // (the arms giving under the weight it came down with, and springing back: HANG.sag)
      const tt = t - t1, w = Math.PI / (H.sagT * 0.6);
      p.x = m.at.x; p.z = m.at.z;
      // (aiming from the hang: pulled up on the arms so the eyes and the gun clear the top, LEDGE.peek)
      m.peek = THREE.MathUtils.damp(m.peek ?? 0, (m.ledge?.shoot ?? 0) > 0.05 ? 1 : 0, 6, dt);
      p.y = m.hangY - m.sag * Math.sin(w * tt) * Math.exp(-6 * tt) + (m.bob ?? 0) + m.peek * Math.max(0, Math.min(LEDGE.peek, m.top - 1.55 - m.hangY));
    } else { // pulling up, pressing over the hands, a knee onto the top, up (or tipping into the roll)
      // One continuous movement, not a string of stops: the body along a smooth curve through where it is at
      // the end of each part (Hermite, its speed carried on through each, only still at the start and at the
      // end), and each part of the posture overlapping the next (MANTLE_FLOW).
      // (the weight: slow off the hang while the arms take the load, `PULL.slow` of the way up by `PULL.at` of the pull,
      // quicker through the middle, slow again over the top as the arms turn to press)
      const F = MANTLE_FLOW, P = HANG.pullCurve, y3 = m.top - 0.95;
      m.path ??= [[t2, 0, m.hangY], [t2 + P.at * m.pull, 0.02, m.hangY + (y3 - m.hangY) * P.slow], [t3, 0.08, y3], [tp, 0.13, m.top - 0.82], [t4, HANG.face + 0.12, m.top], [t5, HANG.face + 0.42, m.top]];
      const [d, y] = hermite(m.path, t);
      // (the hang clip's push with the feet stretched over the slower pull: its part from the feet on the wall to its end)
      const hc = m.clip && c.actions[HANG_CLIP.name];
      if (hc && hc.timeScale > 0) hc.timeScale = Math.min(1, (hc.getClip().duration - HANG_CLIP.feet) / (m.pull + TM.press));
      p.x = m.at.x + m.dir.x * d; p.z = m.at.z + m.dir.z * d; p.y = y;
      lift = smooth01((t - t2) / (t3 - t2 + F.lift * TM.press));
      press = smooth01((t - (t3 - F.press * m.pull)) / (tp - t3 + F.press * m.pull + F.pressOn * TM.knee));
      over = smooth01((t - (tp - F.over * TM.press)) / (t4 - tp + F.over * TM.press));
      up = smooth01((t - (t4 - F.up * TM.knee)) / (t5 - t4 + F.up * TM.knee));
      const u = Math.max(0, (t - t4) / TM.stand); grip = 1 - smooth01(u / 0.75);
      phase = t < t3 ? 'pull' : t < tp ? 'press' : t < t4 ? 'knee' : 'stand';
    }
    c.climbPose = { kind: 'hang', edge: m.edge, dir: m.dir, top: m.top, grip, lift, over, up, press, knee: m.knee, hands: m.hands, phase, t, roll: 0, swing: m.swing, shoot: m.ledge?.shoot ?? 0 };
    // Each hand slapping onto the edge as it catches; the knee's side hand put down again further on.
    for (const hd of m.hands) if (!hd.hit && t >= hd.tc) { hd.hit = true; this.onHang?.('hand', hd.sd); }
    // (The hang clip done with as the knee comes up onto the top: the stand-up from the standing clip again.)
    if (m.clip && over >= 0.25) { m.clip = false; c.play('idle', { fade: 0.35 }); }
    if (!m.planted && over >= 0.5) { m.planted = true; this.onHang?.('plant', m.knee); }
    this.moveSpeed = 0;
    if (t < t5) return true;
    // Up: on the floor at the top, and (the stick held) straight on into the run: a first step's speed along the
    // way it climbed, the run eased in over the stand (EXIT_BLEND).
    p.y = this.solids ? this.solids.groundAt(p.x, p.z, p.y + STEP_UP) : m.top;
    c.climbPose = null;
    this.exert = Math.min(1, this.exert + TIRED.climb * (m.fast ? 0.6 : 1)); // (a climb leaves it breathing hard: TIRED)
    if (Math.hypot(this.input.moveX ?? 0, this.input.moveY ?? 0) > 0.3) { const v = m.fast ? CLIMB_RUN.carry : EXIT_BLEND.ledge; this.vel.x = m.dir.x * v; this.vel.z = m.dir.z * v; this._exitFade = EXIT_BLEND.fade; }
    this._jumped = false;
    this._endMove();
    return false;
  }

  // Letting go of the ledge: a short fall from under it (not caught again until the next jump).
  _letGo() {
    const m = this.move, p = this.c.root.position;
    p.x -= m.dir.x * 0.08; p.z -= m.dir.z * 0.08;
    if (this.c.actions[HANG_CLIP.name]) this.c.actions[HANG_CLIP.name].timeScale = 1;
    this.c.climbPose = null;
    this.move = null; this.busy = null; this.grounded = false; this.vy = 0; this._peakY = p.y;
    this._jumped = false; this._grabbed = true;
    if (this._drawAfter) { this._drawAfter = false; this.c.holster(false); }
    this.c.play('idle', { fade: 0.2 });
    return false;
  }

  _startLedge(l) {
    this._airRun = false; this.c.airRun = false; this._sideJump = null;
    return this._startVault(l, l.top - this.c.root.position.y, l.kind === 'climb'); // (a hop over it, or up onto it, at the run's pace)
  }

  // Over something knee high (VAULT, under hopMax) or up onto a low ledge (HOP_UP): a long stride at the pace it
  // came in at, with the run's own legs, straight on into the run.
  _startVault(l, rise, climb = false) {
    const p = this.c.root.position, dir = new THREE.Vector3(l.to.x - p.x, 0, l.to.z - p.z).normalize();
    const v0 = THREE.MathUtils.clamp(this._lastSpeed ?? 0, VAULT.speed.min, VAULT.speed.max);
    const D = Math.max(0.5, Math.hypot(l.to.x - p.x, l.to.z - p.z));
    // (at the run's own pace, slower over the top by `ease`, no quicker than VAULT.hop)
    const tuck = !climb && (l.window || l.tuck); // (two hands on the top, the knees up through: TUCK)
    const T = l.window ? THREE.MathUtils.clamp(D / WINDOW_THRU.pace, WINDOW_THRU.T[0], WINDOW_THRU.T[1]) // (through a window)
      : tuck ? THREE.MathUtils.clamp(D / TUCK.pace, TUCK.T[0], TUCK.T[1])
      : THREE.MathUtils.clamp(Math.max(VAULT.hop, D * (1 + VAULT.ease) / v0), VAULT.T[0], VAULT.T[1]);
    // (the body's floor just over the top: the run's own legs step over; tucked, under it, the feet drawn up over it)
    const over = l.top + VAULT.clear - (tuck ? Math.min(TUCK.sink, Math.max(0, l.top - p.y - 0.25)) : 0);
    // (the stretch the feet are over the top bar: from just before the near face to just past the far one)
    const bar = climb ? D : l.bar ?? l.deep ?? 0.3; // (up onto it: over the top to the end)
    const s1 = THREE.MathUtils.clamp((l.d - VAULT.front) / D, 0.05, 0.7), s2 = THREE.MathUtils.clamp((l.d + bar + VAULT.past) / D, s1 + 0.06, 0.92);
    // One arc: y = from + (to - from) s + K s (1 - s), K the least that keeps it over the top all the way from s1 to s2.
    const y0 = p.y, y1 = l.to.y;
    let K = 0;
    for (let i = 0; i <= 8; i++) { const u = s1 + (s2 - s1) * i / 8; K = Math.max(K, (over - y0 - (y1 - y0) * u) / (u * (1 - u))); }
    K = Math.max(K, VAULT.lift * 4); // (always a little lift off the floor: `lift` m at the top of the arc)
    const edge = new THREE.Vector3(p.x + dir.x * l.d, l.top, p.z + dir.z * l.d);
    // Tucked: both hands for the top, the gun onto the back (and back once over).
    if (tuck && this.c.armed && this.c.holster?.(true)) this._drawAfter = true;
    this.move = { kind: 'vault', style: l.window ? 'window' : tuck ? 'tuck' : 'hop', t: 0, T, from: p.clone(), to: l.to.clone(), over, top: l.top, s1, s2, K, edge, dir, deep: l.deep ?? 0.3, bar, v: D / T, vIn: this._lastSpeed ?? v0 };
    this.busy = 'climb'; this.vy = 0;
    this.onClimb?.('vault');
  }

  // A foot coming down onto the floor just now (the auto vault takes off from it).
  _footDown() {
    // (the foot at its lowest: it was going down and now isn't, low over the floor)
    const B = this.c.bones, y0 = this.c.root.position.y, F = this._feetY ?? (this._feetY = [[0, 0], [0, 0]]);
    let down = false;
    [B?.LeftFoot, B?.RightFoot].forEach((b, i) => {
      if (!b) return;
      const y = b.getWorldPosition(_o).y - y0, [py, pv] = F[i], v = y - py;
      if (pv < 0 && v >= 0 && y < VAULT.auto.contact) down = true;
      F[i] = [y, v];
    });
    return down;
  }

  // The hop's way over (_startVault): on at its pace, up to just over the top by s1, along it to s2, then down
  // (a long drop: a real fall from there on).
  _updateVault(dt) {
    const m = this.move, p = this.c.root.position, w = this.solids;
    m.t += dt;
    const s = Math.min(1, m.t / m.T);
    // on: quickest at the take-off and the landing, slowest over the top (VAULT.ease)
    const sx = vaultX(s);
    p.x = m.from.x + (m.to.x - m.from.x) * sx;
    p.z = m.from.z + (m.to.z - m.from.z) * sx;
    const dy = m.to.y - m.from.y;
    p.y = m.from.y + dy * s + m.K * s * (1 - s);
    if (s >= m.s2 && m.from.y - m.to.y > VAULT.fall) { // (a long drop behind, below where it set off: off the top, falling, still going)
      this.move = null; this.busy = null; this.grounded = false; this._peakY = p.y;
      if (this._drawAfter) { this._drawAfter = false; this.c.holster(false); }
      this.vy = (dy + m.K * (1 - 2 * s)) / m.T; // (going down as fast as the arc was)
      const fv = Math.max(m.v, VAULT.keep * (m.vIn ?? m.v)); // (on off the top at the pace it kept)
      this._fling = { x: m.dir.x * fv, z: m.dir.z * fv, t: 0.5 };
      return false;
    }
    this.c.climbPose = { kind: 'vault', style: m.style, edge: m.edge, dir: m.dir, top: m.top, s, s1: m.s1, s2: m.s2, T: m.T, deep: m.deep, bar: m.bar };
    this.moveSpeed = m.v;
    if (s < 1) return true;
    p.y = w ? w.groundAt(p.x, p.z, p.y + STEP_UP) : p.y;
    this._endMove();
    // Landing: the knees take it, by how far it came down (a hop's hardly at all).
    const h = Math.max(0, m.over - p.y);
    this.c.land?.(Math.sqrt(2 * GRAVITY * h) * 0.5, true);
    this.onVault?.('land', p, m);
    if (h > 0.3) this.onLand?.(h);
    return false;
  }

  // An ascender to take from here, given the way you're moving (wx, wz): { a, down } or null. At the foot,
  // walking into the cable; up on its platform, near where it lets you off, walking back towards the cable.
  _ascenderAt(wx, wz) {
    const p = this.c.root.position;
    for (const a of this.ascenders) {
      const dx = a.foot.x - p.x, dz = a.foot.z - p.z, d = Math.hypot(dx, dz);
      if (Math.abs(p.y - a.foot.y) < 0.6 && d < 0.9 && d > 1e-3 && (wx * dx + wz * dz) / d > 0.5) return { a, down: false };
      if (Math.abs(p.y - a.deck) < 0.6 && Math.hypot(a.exit.x - p.x, a.exit.z - p.z) < 1.1 && -(wx * a.dir.x + wz * a.dir.z) > 0.6) return { a, down: true };
    }
    return null;
  }

  // Where you hang with your hands at height y on ascender a.
  _hangAt(a, y, out) { return out.set(a.foot.x - a.dir.x * ASCEND.back, y - ASCEND.hands, a.foot.z - a.dir.z * ASCEND.back); }

  _startAscend({ a, down }) {
    const p = this.c.root.position;
    // (topY: the feet's height at the top, just over the platform's edge.)
    this.move = { kind: 'ascend', a, phase: down ? 'onto' : 'grab', t: 0, v: 0, from: p.clone(), topY: a.deck + 0.18, sway: 0, swayV: 0 };
    this.busy = 'ascend';
    this.crouched = false;
    this.vy = 0;
    this.facing = Math.atan2(a.dir.x, a.dir.z);
    this._drawAfter = this.c.armed && this.c.holster(true); // (both hands on the cable)
    // Hanging off the cable: the 'Rope Hang Idle' clip (ZIP_CLIP) under the hands on it, else upright (the hands and
    // legs placed on it).
    this.c.play(this.c.has(ZIP_CLIP) ? ZIP_CLIP : 'idle', { fade: 0.2 });
    this.onAscend?.(down ? 'down' : 'grab');
  }

  // The ascender: grab, ride up (or down), swing off. Returns true while it lasts.
  _updateAscend(dt) {
    const m = this.move, a = m.a, p = this.c.root.position, inp = this.input, A = ASCEND;
    m.t += dt;
    const hang = (y) => this._hangAt(a, y, _o);
    // The body swings a little under the hands (a damped pendulum, pushed by changes of speed).
    const pushSway = (acc) => { m.swayV += (-m.sway * 18 - m.swayV * 3 - acc * 0.012) * dt; m.sway += m.swayV * dt; };
    const side = _t.set(-a.dir.z, 0, a.dir.x);
    const place = (y) => {
      hang(y);
      // (the swing into whatever is in front of the body: stopped short of it, bounced back off it, a jolt through the body)
      if (m.sway > 0 && this.solids) {
        const room = (this.solids.raycast(_c.set(_o.x, y - ASCEND.hands + ASC_OUT.ray, _o.z), a.dir, 1)?.distance ?? 9) - ASC_OUT.gap;
        if (m.sway > room) {
          m.sway = Math.max(0, room);
          if (m.swayV > 0) {
            if (m.swayV > ASC_OUT.jolt) { this.c.stumble?.('step', -a.dir.x, -a.dir.z); this.onCover?.('impact', p, { hit: Math.min(1, m.swayV) * 0.5 }); }
            m.swayV *= -ASC_OUT.bounce;
          }
        }
      }
      p.set(_o.x + a.dir.x * m.sway, _o.y, _o.z + a.dir.z * m.sway).addScaledVector(side, m.sway * 0.3);
    };
    let hands = 1; // (how firmly the hands are on the cable: 0 letting go, 1 holding)
    if (m.phase === 'grab' || m.phase === 'onto') {
      const T = m.phase === 'grab' ? A.grab : A.onto, e = ease(Math.min(1, m.t / T));
      const y = m.phase === 'grab' ? m.from.y + 0.12 : m.topY;
      hang(y + A.hands);
      if (m.phase === 'grab') p.lerpVectors(m.from, _o, e);
      else along(p, m.from, [_f.set(a.foot.x + a.dir.x * 0.3, a.deck + 0.25, a.foot.z + a.dir.z * 0.3)], _o, e);
      hands = m.phase === 'grab' ? e : smooth01(e * 1.4 - 0.4);
      if (m.t >= T) { m.phase = m.phase === 'grab' ? 'up' : 'down'; m.t = 0; m.v = 0; }
    } else if (m.phase === 'up' || m.phase === 'down') {
      if (inp.jump) { // let go: on from here at the cable's speed and the swing's (ASC_OUT), falling
        inp.jump = false;
        p.x -= a.dir.x * 0.25; p.z -= a.dir.z * 0.25;
        this.c.climbPose = null;
        a.rig?.hold(null);
        this._endMove();
        this._ascCool = ASCEND.again;
        const sv = m.swayV * ASC_OUT.keep;
        this.vel.x = a.dir.x * sv; this.vel.z = a.dir.z * sv;
        this.grounded = false; this.vy = (m.phase === 'up' ? m.v : -m.v) * ASC_OUT.keep; this._peakY = p.y;
        this.onAscend?.('let');
        return false;
      }
      const up = m.phase === 'up', goal = up ? m.topY : a.foot.y, left = Math.abs(goal - p.y);
      const v0 = m.v;
      // Gathering speed, then easing in to the end (never quite stopping short of it).
      m.v = Math.min(m.v + A.acc * dt, up ? A.up : A.down, Math.sqrt(2 * A.acc * left) + 0.6);
      pushSway((m.v - v0) / Math.max(dt, 1e-4) * (up ? 1 : -1));
      const y = up ? Math.min(goal, p.y + m.v * dt) : Math.max(goal, p.y - m.v * dt);
      place(y + A.hands);
      if (Math.abs(goal - y) < 1e-3) {
        if (up) { m.phase = 'off'; m.t = 0; m.from = p.clone(); this.onAscend?.('top'); }
        else { // down: the feet onto the floor at the speed it came in at, the knees taking it
          p.y = a.foot.y; a.rig?.hold(null); this.c.climbPose = null; this._endMove(); this._ascCool = ASCEND.again;
          this.vel.x = this.vel.z = 0; this.c.play('idle', { fade: 0.25 }); this.c.land?.(m.v, false); return false;
        }
      }
    } else { // 'off': swing forward over the edge onto the platform
      const e = ease(Math.min(1, m.t / A.off));
      along(p, m.from, [_f.set(a.foot.x + a.dir.x * 0.35, m.topY + 0.2, a.foot.z + a.dir.z * 0.35)], a.exit, e);
      hands = 1 - smooth01(e * 1.6 - 0.3);
      if (m.t >= A.off) {
        p.y = this.solids ? this.solids.groundAt(p.x, p.z, p.y + STEP_UP) : a.deck;
        a.rig?.hold(null);
        this.c.climbPose = null;
        this._endMove();
        this._ascCool = ASCEND.again;
        // (onto the platform: the knees take the step down; the stick held, on at a walk's pace, no stop first)
        const go = Math.hypot(inp.moveX, inp.moveY) > 0.3 ? ASC_OUT.carry : 0;
        this.vel.x = a.dir.x * go; this.vel.z = a.dir.z * go;
        this.c.land?.(ASC_OUT.step, go > 0);
        if (!go) this.c.play('idle', { fade: 0.2 });
        return false;
      }
    }
    // The hands on the cable (the ascender in them): over the head, a little up from where they'd hang still.
    m.pull = (m.pull ?? 0) + ((m.phase === 'up' ? Math.min(1, m.v / A.up * 1.6) : 0) - (m.pull ?? 0)) * (1 - Math.exp(-8 * dt));
    const grip = _f.set(a.foot.x, (m.phase === 'off' ? m.topY : p.y) + A.hands + 0.02 - m.pull * A.pull, a.foot.z);
    if (m.phase === 'off' || m.phase === 'onto') grip.y = m.topY + A.hands;
    a.rig?.hold(hands > 0.3 ? grip : null);
    // (near: how far is left to the floor riding down, for the legs to reach for it and take the landing.)
    this.c.climbPose = { kind: 'ascend', grip: grip.clone(), dir: a.dir, w: hands, sway: m.sway, v: m.phase === 'up' ? m.v : m.phase === 'down' ? -m.v : 0, phase: m.phase, pull: m.pull, near: m.phase === 'down' ? p.y - a.foot.y : 9 };
    return true;
  }

  // A zip-line to take from here: standing by its start (`board`), moving the way it goes.
  _zipAt(wx, wz) {
    const p = this.c.root.position;
    for (const z of this.ziplines) {
      if (Math.abs(p.y - z.board.y) < 0.9 && Math.hypot(z.board.x - p.x, z.board.z - p.z) < 1.5 && wx * z.dir.x + wz * z.dir.z > 0.4) return z;
    }
    return null;
  }

  _startZip(z) {
    const p = this.c.root.position;
    this.move = { kind: 'zip', z, phase: 'grab', t: 0, s: 0.015, v: 0, from: p.clone(), sway: 0, swayV: 0 };
    this.busy = 'zip';
    this.crouched = false;
    this.vy = 0;
    this.facing = Math.atan2(z.dir.x, z.dir.z);
    this._drawAfter = this.c.armed && this.c.holster(true); // (both hands on the trolley's handle)
    this.c.play(this.c.has(ZIP_CLIP) ? ZIP_CLIP : 'idle', { fade: 0.2 });
    this.onZip?.('start');
  }

  // The zip-line: jump up to the trolley, ride down the cable gathering speed (easing at the end), drop off onto
  // the far end's ground. Jump lets go. Returns true while it lasts.
  _updateZip(dt) {
    const m = this.move, z = m.z, p = this.c.root.position, inp = this.input, A = ASCEND, Z = ZIP;
    m.t += dt;
    const grip = z.point(m.s, _f);
    let hands = 1;
    const end = (fall) => {
      this.c.climbPose = null;
      this._endMove();
      this._ascCool = ASCEND.again;
      if (fall) { this.grounded = false; this.vy = 0; this._peakY = p.y; } else this.c.play('idle', { fade: 0.25 });
      this.onZip?.('end');
      return false;
    };
    if (m.phase === 'grab') {
      const e = ease(Math.min(1, m.t / Z.grab));
      _o.set(grip.x, grip.y - A.hands, grip.z);
      p.lerpVectors(m.from, _o, e);
      hands = e;
      if (m.t >= Z.grab) { m.phase = 'ride'; m.t = 0; }
    } else {
      if (inp.jump) { inp.jump = false; return end(true); }
      const left = (1 - m.s) * z.length, v0 = m.v;
      m.v = Math.min(m.v + Z.acc * dt, Z.max, Math.sqrt(2 * Z.brake * left) + Z.min);
      m.swayV += (-m.sway * 14 - m.swayV * 2.5 - (m.v - v0) / Math.max(dt, 1e-4) * 0.01) * dt; m.sway += m.swayV * dt;
      m.s = Math.min(1, m.s + m.v * dt / z.length);
      z.point(m.s, grip);
      p.set(grip.x - z.dir.x * m.sway * 0.6, grip.y - A.hands, grip.z - z.dir.z * m.sway * 0.6);
      const g = this.solids ? this.solids.groundAt(p.x, p.z, p.y + 0.5) : -1e9;
      if (m.s > 0.6 && p.y - g < 0.2) { p.y = Math.max(p.y, g); return end(false); } // (down onto the far end)
      if (m.s >= 0.995) return end(true);
    }
    this.c.climbPose = { kind: 'ascend', grip: grip.clone(), dir: z.dir, w: hands, sway: m.sway, v: 0, phase: 'zip', pull: 0, near: 9 };
    return true;
  }

  // ---- the sprint slide (SLIDE) ---------------------------------------------------------------------------
  get sliding() { return !!this._slide; }
  _canSlide() {
    return can(this, 'slide') && !this.crouched && !this._toss // (bodyState.js ENTER.slide)
      && !this.reloading && !this.healing && !(this._slideCool > 0) && this._moving && this._gaitNow === 'sprint' && this._dir === 'forward'
      && Math.hypot(this.input.moveX, this.input.moveY) > 0.5;
  }
  _startSlide() {
    const v0 = Math.max(SLIDE.min, this._lastSpeed ?? SPEED.sprint);
    this._slide = { t: 0, v0, v: v0, way: this.facing };
    this.crouched = true;
    this.c.play(this.c.has('idle_crouching') ? 'idle_crouching' : 'idle', { fade: 0.12 });
    this.onCover?.('slide', this.c.root.position, { speed: v0 });
  }
  _endSlide(up = false) {
    if (!this._slide) return;
    this._slide = null; this._slideCool = SLIDE.cool;
    this.c.slideTarget = 0; this.c.lowRunTarget = 0;
    if (up && !this._lowRoof()) this.crouched = false;
  }
  // A frame of the slide: true while it has the body (false: it's over, and the rest of update goes on this frame).
  _updateSlide(dt, camYaw) {
    const S = this._slide, c = this.c, root = c.root, p = root.position, inp = this.input;
    const held = Math.hypot(inp.moveX, inp.moveY) > 0.3;
    if (this.dead || this.sky || this.cover || this.move || this.prone || !this.grounded) { this._endSlide(); return false; }
    if (inp.jump) { this._endSlide(true); return false; } // (jumped out of it: the jump goes this frame, at its speed)
    S.t += dt;
    const f = Math.min(1, S.t / SLIDE.dur), e = 1 - (1 - f) * (1 - f);
    S.v = S.v0 + (SLIDE.end - S.v0) * e;
    // (steered a little toward where the stick points)
    if (held) {
      const want = camYaw + Math.atan2(-inp.moveX, inp.moveY), d = wrap(want - S.way);
      S.way += THREE.MathUtils.clamp(d, -SLIDE.steer * dt, SLIDE.steer * dt);
    }
    const wx = Math.sin(S.way), wz = Math.cos(S.way), x0 = p.x, z0 = p.z;
    p.x = THREE.MathUtils.clamp(p.x + wx * S.v * dt, this.box.x0, this.box.x1);
    p.z = THREE.MathUtils.clamp(p.z + wz * S.v * dt, this.box.z0, this.box.z1);
    this.solids?.push(p, true, true);
    const free = Math.hypot(p.x - x0, p.z - z0) / Math.max(1e-5, S.v * dt);
    this.facing = dampAngle(this.facing, S.way, 12, dt); root.rotation.y = this.facing;
    if (this.solids) {
      const g = this.solids.ground(p.x, p.z, p.y + 0.3);
      if (g >= p.y - 0.3) p.y = g;
      else { // (off an edge: carried on into the fall)
        this.grounded = false; this.vy = 0; this._peakY = p.y;
        this._fling = { x: wx * S.v, z: wz * S.v, t: 0.4 };
        this._endSlide(true); return false;
      }
    }
    c.slideTarget = f < 0.8 ? 1 : 0; c.lowRunTarget = f < 0.8 ? 1 : 1 - f;
    c.stanceTarget = 0; c.peekTarget = 0; c.hipTwistTarget = 0; c.leanTarget = 0;
    Object.assign(c.aimTarget, { yaw: 1, pitch: 0.75, ik: 1, head: 1 });
    this._shootTick(dt); // (firing on through the slide)
    this._dirIdx = 0; this._free = 1;
    this.state = 'slide';
    // (into a barrier or a low wall: up and over it, the slide's speed carried into the vault)
    if (S.t > 0.08 && (this._svTick = ((this._svTick ?? 0) + 1) % 2) === 0) {
      const l = this.ledge();
      if (l?.kind === 'vault' && l.d < 0.35 + S.v * 0.12) { this._lastSpeed = Math.max(this._lastSpeed ?? 0, S.v + 1); this._endSlide(true); this.crouched = false; this._startLedge(l); return true; }
    }
    if (free < SLIDE.blocked && S.t > 0.1) { this._endSlide(held); return true; } // (into a wall)
    if (f >= 1) { this._endSlide(held); }
    return true;
  }

  // ---- more moves --------------------------------------------------------------------------
  // The trigger in a move that has the body (the slide, the dive): shots as the main shooting fires them (main.js reads
  // shotFired), at the gun's rate. True if one went.
  _shootTick(dt) {
    const inp = this.input, c = this.c;
    this.fireTimer -= dt;
    const armed = c.armed !== false && !c.holstered && !c.rifleGone;
    const empty = this.vitals && this.vitals.mag <= 0;
    c.trigger = !!(inp.aim || inp.fire) && armed;
    if (!inp.fire || !armed || empty || this.reloading || this.healing || this.jammed || this.fireTimer > 0) return false;
    this.fireTimer = this.fireInterval ?? FIRE_INTERVAL;
    this._lastShot = 0;
    if (this.vitals) this.vitals.mag--;
    c.muzzleFlash();
    this.shotFired = true;
    return true;
  }

  // The wall jump (WALL_JUMP): kicked off a wall close by in the air. True if it went.
  _wallJump() {
    const W = WALL_JUMP, p = this.c.root.position, w = this.solids, c = this.c;
    if (!w || this.grounded || this.move || this.prone || this.sky || this.dodge || this._wallJumped || this.dead) return false;
    if (this._jumped && this.vy > JUMP_SPEED - GRAVITY * W.minAir && !this._ws) return false; // (not straight off the ground)
    const ways = [];
    if (this._ws) ways.push(Math.atan2(-this._ws.n.x, -this._ws.n.z));
    ways.push(this.facing);
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs > 0.5) ways.push(Math.atan2(this.vel.x, this.vel.z));
    let n = null, at = null;
    for (const a of ways) {
      const f = _f.set(Math.sin(a), 0, Math.cos(a));
      for (const h of [W.at, W.at * 0.5]) {
        const r = w.raycast(_o.set(p.x, p.y + h, p.z), f, W.reach);
        if (r && Math.abs(r.normal.y) < 0.4 && f.dot(r.normal) < -0.3) { n = _hn.set(r.normal.x, 0, r.normal.z).normalize(); at = _o.clone().addScaledVector(f, r.distance); break; }
      }
      if (n) break;
    }
    if (!n) return false;
    // away from it, keeping some of the speed along it (round a corner: on the way it was going)
    const V = this.vel, into = V.x * n.x + V.z * n.z, ax = V.x - into * n.x, az = V.z - into * n.z;
    V.x = n.x * W.out + ax * W.along; V.z = n.z * W.out + az * W.along;
    this.vy = W.up;
    this._wallJumped = true; this._jumped = true; this._grabbed = false; this._airT = 0; this._peakY = p.y;
    this._airRun = false; c.airRun = false; this._sideJump = null; this._offEdge = null; c.offEdge = false;
    if (this._ws) { this._ws = null; c.wallSlide = null; this.onWallSlide?.('end', null, 0); }
    this.facing = Math.atan2(V.x, V.z); c.root.rotation.y = this.facing;
    c.airLean = Math.min(1, Math.hypot(V.x, V.z) / 6);
    c.wallKick?.(n.x, n.z);
    if (c.has('jump_up')) { c.play('jump_up', { fade: 0.06, once: true, restart: true, timeScale: JUMP_UP.rate * 1.2 }); c.actions.jump_up.time = JUMP_UP.from + 0.06; }
    this.exert = Math.min(1, this.exert + TIRED.climb * 0.4);
    this.onWallJump?.(at, n);
    return true;
  }

  // Climbing down (CLIMB_DOWN): walked off an edge slowly; turned round, lowered onto the hands from the edge. True
  // if it took the body.
  _climbDown(top) {
    const w = this.solids, p = this.c.root.position, c = this.c;
    if (!w || !this._lastWay || this.move || this.busy || this.dead || this.prone || this.sky || this.cover) return false;
    const below = w.groundAt(p.x, p.z, p.y);
    if (top - below < CLIMB_DOWN.drop) return false;
    const reach = Math.min(HANG.reach, c.hangReach ?? 2.05);
    const wx = this._lastWay[0], wz = this._lastWay[1];
    // The face under the edge, looked for back from out past it.
    const r = w.raycast(_o.set(p.x + wx * 0.5, top - 0.25, p.z + wz * 0.5), _f.set(-wx, 0, -wz), 0.9);
    if (!r || Math.abs(r.normal.y) > 0.4) return false;
    const n = _hn.set(r.normal.x, 0, r.normal.z).normalize();
    if (n.x * wx + n.z * wz < 0.5) return false; // (not a face across the way it went)
    const F = r.point ?? _o.clone().addScaledVector(_f, r.distance);
    // (room to hang: nothing in the way down the face, and not into the floor below)
    if (top - reach < below + 0.15 && top - below < CLIMB_DOWN.drop) return false;
    const face0 = this.facing;
    const at = _cv.set(F.x + n.x * CLIMB_DOWN.face, top, F.z + n.z * CLIMB_DOWN.face);
    p.x = at.x; p.z = at.z; p.y = top;
    this._jumped = false; this._grabbed = false; this.vy = 0;
    this._startHang({ top, d: CLIMB_DOWN.face, n: n.clone(), rise: reach, hang: true, canClimb: true });
    const m = this.move;
    if (!m || m.kind !== 'hang') return false;
    m.down = { from: face0, to: this.facing };
    // (hanging at full stretch, as from a jump: _startHang took the edge for one caught high, the body still up at it)
    m.hangY = Math.max(top - reach, below + 0.2);
    m.hold = HANG.hold; m.pull = HANG.pull * Math.max(0.45, (top - 0.95 - m.hangY) / Math.max(0.3, reach - 0.95));
    m.from.set(at.x - n.x * 0.12, top, at.z - n.z * 0.12);
    m.tm = { ...(m.tm ?? HANG), catch: CLIMB_DOWN.dur };
    for (const hd of m.hands) hd.tc = CLIMB_DOWN.dur * (hd.sd === m.knee ? 0.55 : 0.75);
    m.sag = 0.03;
    this.facing = face0; c.root.rotation.y = face0;
    this.onClimb?.('down');
    return true;
  }

  // The dive (DIVE): out forward onto the front from a sprint or a run.
  _startDive() {
    const c = this.c, hs = Math.hypot(this.vel.x, this.vel.z);
    if (!this.grounded || hs < DIVE.from || this.busy || this.move || this.cover || !can(this, 'prone') || this.reloading || this.healing || !c.has('crouch_to_prone')) return false;
    this._endSlide();
    this.crouched = false;
    const way = Math.atan2(this.vel.x, this.vel.z);
    this._dive = { t: 0, v0: hs * DIVE.carry, way, x: Math.sin(way), z: Math.cos(way) };
    this.facing = way; c.root.rotation.y = way;
    // (the dive roll's leap, up to the hands touching down; else the lying-down clip, quick)
    this._dive.clip = c.has(ROLL_CLIP.name);
    if (this._dive.clip) { c.play(ROLL_CLIP.name, { fade: 0.08, once: true, restart: true, timeScale: DIVE.rate }); c.actions[ROLL_CLIP.name].time = DIVE.clip; }
    else c.play('crouch_to_prone', { fade: 0.08, once: true, restart: true, timeScale: 2 });
    c.dive = 0;
    this.state = 'dive';
    this.onDive?.('start', c.root.position, hs);
    return true;
  }
  // A frame of the dive: true while it has the body.
  _updateDive(dt) {
    const D = this._dive, c = this.c, p = c.root.position;
    if (this.dead || this.sky || this.move) { this._dive = null; c.dive = 0; return false; }
    D.t += dt;
    const u = Math.min(1, D.t / DIVE.dur), v = D.v0 + (DIVE.end - D.v0) * u * u;
    const x0 = p.x, z0 = p.z;
    p.x = THREE.MathUtils.clamp(p.x + D.x * v * dt, this.box.x0, this.box.x1);
    p.z = THREE.MathUtils.clamp(p.z + D.z * v * dt, this.box.z0, this.box.z1);
    this.solids?.push(p, true, true);
    if (this.solids) { const g = this.solids.ground(p.x, p.z, p.y + 0.3); if (g >= p.y - 0.6) p.y = g; }
    this.vel.x = (p.x - x0) / Math.max(dt, 1e-4); this.vel.z = (p.z - z0) / Math.max(dt, 1e-4);
    c.dive = u;
    // (the hands down: into lying flat, the gun brought round)
    if (D.clip && !D.down && (c.actions[ROLL_CLIP.name]?.time ?? 9) >= ROLL_CLIP.hands) { D.down = true; c.play(c.has('prone_idle') ? 'prone_idle' : 'crouch_to_prone', { fade: DIVE.fade }); this.onDive?.('hands', p, v); }
    c.stanceTarget = 0; c.peekTarget = 0; c.hipTwistTarget = 0; c.leanTarget = 0;
    Object.assign(c.aimTarget, { yaw: this.input.aim || this.input.fire ? 0.8 : 0, pitch: 0.4, ik: 1, head: 1 });
    // the trigger held through it, once the gun's come round (the second half)
    if (u > 0.45) this._shootTick(dt); else this.fireTimer -= dt;
    this.state = 'dive';
    if (u >= 1) {
      this._dive = null; c.dive = 0;
      this.prone = true; c.prone = true; this._proneIdle = 0;
      this.onProne?.(true);
      if (!D.down) this.onDive?.('hands', p, v);
      return false;
    }
    return true;
  }

  // The gun rested on something (MOUNT): looked for every few frames while aiming, still, on the feet.
  _mountScan() {
    const w = this.solids, p = this.c.root.position, M = MOUNT;
    if (!w) return false;
    const g = p.y + (this.crouched ? M.gun.crouch : M.gun.stand) * (this.c.heightK ?? 1);
    const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
    for (const k of M.ahead) {
      const x = p.x + fx * k, z = p.z + fz * k, top = w.groundAt(x, z, g + 0.05);
      if (top <= g - M.gap && top >= g - M.below && top > p.y + 0.45) return true;
    }
    return false;
  }

  // A wall beside the body (or close in front) for a free hand (WALL_TOUCH): { side, at, n, front } or null.
  _wallTouchScan() {
    const w = this.solids, p = this.c.root.position, W = WALL_TOUCH;
    if (!w) return null;
    const f = this.facing, fx = Math.sin(f), fz = Math.cos(f), y = p.y + W.at * (this.c.heightK ?? 1);
    let best = null;
    for (const side of [1, -1]) { // 1: the body's left
      const d = _f.set(fz * side, 0, -fx * side);
      const r = w.raycast(_o.set(p.x, y, p.z), d, W.reach);
      if (r && Math.abs(r.normal.y) < 0.4 && (!best || r.distance < best.d)) best = { side, d: r.distance, at: _o.clone().addScaledVector(d, r.distance), n: new THREE.Vector3(r.normal.x, 0, r.normal.z).normalize(), front: false };
    }
    if (!best && this._moving) {
      const r = w.raycast(_o.set(p.x, y, p.z), _f.set(fx, 0, fz), W.front);
      if (r && Math.abs(r.normal.y) < 0.4) best = { side: 0, d: r.distance, at: _o.clone().addScaledVector(_f, r.distance), n: new THREE.Vector3(r.normal.x, 0, r.normal.z).normalize(), front: true };
    }
    return best;
  }

  // Hit by a shot (main.js): hard enough at a run or a sprint, a catch step or a stumble away from it.
  hitStagger(dmg, fromX, fromZ) {
    if (this.dead || !this.grounded || this.move || this.prone || this.dodge || this.cover) return false;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs < HIT_STUMBLE.from || dmg < HIT_STUMBLE.dmg) return false;
    const p = this.c.root.position, dx = p.x - fromX, dz = p.z - fromZ, l = Math.hypot(dx, dz) || 1;
    // (the way it goes, pushed a little off it by the hit)
    return this._trip(dmg >= HIT_STUMBLE.dmg * 2 ? 'stumble' : 'step', this.vel.x / hs + dx / l * 0.6, this.vel.z / hs + dz / l * 0.6);
  }

  _endMove() {
    this.move = null; this.busy = null; this.grounded = true; this._peakY = 0;
    if (this._drawAfter) { this._drawAfter = false; this.c.holster(false); }
  }

  // Scripted movement while climbing. Returns true while it lasts.
  _updateMove(dt) {
    const m = this.move;
    if (m.kind === 'ascend') return this._updateAscend(dt);
    if (m.kind === 'zip') return this._updateZip(dt);
    if (m.kind === 'hang') return this._updateHang(dt);
    if (m.kind === 'vault') return this._updateVault(dt);
    return false;
  }

  // camYaw: direction the camera looks, as a character yaw (0 = +Z).
  // Thrown by a blast: carried along (x, z m/s, slowing over dur s), walls stopping it (main.js blastFeel).
  // The push goes into the body's own velocity (MOVE_DYN): strong enough, it knocks the body down the way it's thrown
  // (knockDown); less, a stumble that way (_trip). `dur` is kept for the callers (the old carried skid's length).
  blastShove(x, z, dur) {
    if (this.dead || this.sky || this.move || !this.grounded) return;
    if (this.cover) this.leaveCover();
    const v = Math.hypot(x, z);
    if (v < 1e-3) return;
    const along = this.vel.x * x / v + this.vel.z * z / v; // (what it's already going that way is not added again)
    const add = Math.max(0, v - Math.max(0, along));
    this.vel.x += x / v * add; this.vel.z += z / v * add;
    if (v >= STUMBLE.fall.blast && this.knockDown(x, z)) return;
    this._trip(v >= STUMBLE.reverse.step * 0.4 ? 'stumble' : 'step', x, z, dur);
  }

  // A loss of balance (STUMBLE): `tier` 'step' (a catch step, still in control), 'stumble' (the stick only partly
  // heard for a moment, the feet skidding on), 'knock' (thrown off balance: no control for a moment); (x, z) the way
  // the body is thrown (the upper body goes on that way while the feet catch up: Character.stumble).
  _trip(tier, x, z, dur = 0) {
    if (!can(this, 'trip')) return false; // (bodyState.js ENTER.trip)
    const S = this._stumble, rank = { step: 1, stumble: 2, knock: 3 };
    if (S && rank[S.tier] > rank[tier]) return false; // (already worse)
    const l = Math.hypot(x, z) || 1, f = this.facing, fx = Math.sin(f), fz = Math.cos(f);
    const lz = (x * fx + z * fz) / l, lx = (x * -fz + z * fx) / l; // (in the body's own frame: forward, right)
    this._stumble = { tier, t: 0, dur: Math.max(STUMBLE.dur[tier], dur), ctl: STUMBLE.ctl[tier], lx, lz };
    if (tier !== 'step' && this._slide) this._endSlide();
    this.c.stumble?.(tier, lx, lz);
    this.onCover?.(tier === 'step' ? 'skid' : 'impact', this.c.root.position, { hit: tier === 'knock' ? 1 : tier === 'stumble' ? 0.6 : 0.3 });
    return true;
  }

  // Knocked down (STUMBLE.fall): the body pitches over onto the ground the way it's thrown, turning to meet it
  // (a person falls onto their hands and front), lies a moment, and gets up (_getUp: the same clip backwards).
  knockDown(x, z) {
    if (!can(this, 'fall') || !this.c.has('crouch_to_prone')) return false; // (bodyState.js ENTER.fall)
    this.cancel(); this.leaveCover(); this._endSlide();
    if (this.dodge) { this.dodge = null; this.c.rollPose = null; }
    this.crouched = false; this._dash = null; this.c.dashPose = null; this._stumble = null; this.c.stumblePose = null;
    this._fall = { t: 0, face: Math.atan2(x, z), down: false, hold: 0 };
    this.busy = 'fall';
    this.c.play('crouch_to_prone', { fade: 0.12, once: true, timeScale: STUMBLE.fall.rate, restart: true, onDone: () => {
      if (!this._fall) return;
      this._fall.down = true; this.busy = 'down';
      this.prone = true; this.c.prone = true; this._proneIdle = 0;
    } });
    this.c.stumble?.('fall', 0, 1);
    this.onCover?.('impact', this.c.root.position, { hit: 1 });
    this.onProne?.(true);
    return true;
  }

  // While knocked down: turned to face the way it fell, then (down) a moment lying, then up.
  _updateFall(dt) {
    const F = this._fall;
    F.t += dt;
    if (!F.down) { this.facing = dampAngle(this.facing, F.face, STUMBLE.fall.turn, dt); this.c.root.rotation.y = this.facing; }
    else if ((F.hold += dt) >= STUMBLE.fall.hold) {
      this._fall = null; this.busy = null;
      this._getUp(false);
    }
    if (F.t > 4) { this._fall = null; if (this.busy === 'fall' || this.busy === 'down') this.busy = null; } // (never stuck down)
    return false;
  }

  // Off the ground: the jump itself (after its push, JUMP_WIND).
  _launch() {
    const c = this.c, inp = this.input;
    this.vy = JUMP_SPEED;
    this.grounded = false;
    this._jumped = true; this._grabbed = false; // (a ledge may be caught on the way: _airLedge)
    this._offEdge = null; c.offEdge = false; c.airLean = Math.min(1, (this._moving ? this._lastSpeed ?? 0 : 0) / 6);
    this._airT = 0; c.airT = 0; // (time in the air: the arms and legs cycling, character._airCycle)
    // On the sprint: a running jump (knees bent, pushed up, arms forward), running on in the air, and down
    // into a roll (_startLandRoll), straight back into the sprint.
    this._airRun = this._gaitNow === 'sprint' && Math.hypot(inp.moveX, inp.moveY) > 0.5;
    // Moving straight sideways (not on the sprint): the jump while strafing, that way.
    const side = DIRS[this._dirIdx] === 'left' || DIRS[this._dirIdx] === 'right' ? DIRS[this._dirIdx] : null;
    this._sideJump = !this._airRun && side && Math.hypot(inp.moveX, inp.moveY) > 0.5 && c.has('strafe_jump_' + side) ? side : null;
    if (this._airRun && c.has('run_jump')) { c.play('run_jump', { fade: RUN_JUMP.fade, timeScale: 0 }); c.actions.run_jump.time = RUN_JUMP.from; }
    else if (this._sideJump) { const n = 'strafe_jump_' + side; c.play(n, { fade: STRAFE_JUMP.fade, timeScale: 0 }); c.actions[n].time = STRAFE_JUMP.leap[0]; }
    else if (c.currentName !== 'jump_up') c.play('jump_up', { fade: 0.08, once: true, timeScale: JUMP_UP.rate });
  }

  // The dash (DASH): input.dash.
  // (`flick`: a way to go, { x right, y forward } of the camera, when the stick is idle: a flick on a phone's button.)
  _startDash(camYaw, flick = null) {
    if (!can(this, 'dash') || this._dashCool > 0 || this.healing) return false; // (bodyState.js ENTER.dash)
    const inp = this.input;
    let mx = inp.moveX, my = inp.moveY;
    if (Math.hypot(mx, my) < 0.2) { if (flick && typeof flick === 'object') { mx = flick.x; my = flick.y; } else { mx = 0; my = 1; } }
    const l = Math.hypot(mx, my) || 1, fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -fz, rz = fx;
    const wx = (fx * my + rx * mx) / l, wz = (fz * my + rz * mx) / l;
    const V = this.vel, along = V.x * wx + V.z * wz, sp = Math.max(DASH.speed, along);
    V.x = wx * sp; V.z = wz * sp;
    const f = this.facing, ffx = Math.sin(f), ffz = Math.cos(f);
    const lz = wx * ffx + wz * ffz, lx = wx * -ffz + wz * ffx;
    this.crouched = false;
    this._dash = { t: 0, lx, lz, wx, wz };
    this._dashCool = DASH.cool;
    this.c.dash?.(lx, lz);
    this.onCover?.('skid', this.c.root.position, { speed: sp });
    return true;
  }

  // The body's velocity towards (tx, tz) (the stick's way at the gait's pace; 0 to stop) at a person's rates
  // (MOVE_DYN), then moved by it, walls taking what they stop (and a hard enough hit on one: _trip). Returns how much
  // of the move the walls let through (0..1).
  _drive(dt, tx, tz, gait) {
    const V = this.vel, M = MOVE_DYN, root = this.c.root, D = this._dash, S = this._stumble;
    this._velOwned = true;
    const vx0 = V.x, vz0 = V.z;
    let sp = Math.hypot(V.x, V.z);
    if (this.grounded) {
      let acc = M.accel[gait] ?? M.accel.run, brake = M.brake, turn = M.turn;
      if (D) { if (D.t < DASH.push) acc = brake = turn = 0; else { brake = DASH.brake; turn *= DASH.steer; acc = Math.min(acc, 4); } }
      if (S) { acc *= S.ctl; turn *= S.ctl; brake = Math.min(brake, STUMBLE.brake); }
      if (this._fall) { acc = turn = 0; brake = STUMBLE.brake; }
      if (this.terrainGrip) { const g = this.terrainGrip(root.position); if (g < 1) { acc *= g; brake *= g; turn *= g; } }
      // (pushing back hard against a dash or a sprint: more than the legs can take)
      const tl = Math.hypot(tx, tz);
      if (!S && !this._fall && tl > 0.5 && sp > STUMBLE.reverse.step && (tx * V.x + tz * V.z) / (tl * sp) < -0.5) {
        this._trip(sp > STUMBLE.reverse.stumble ? 'stumble' : 'step', V.x, V.z);
        if (this._stumble?.tier === 'stumble') { acc *= STUMBLE.ctl.stumble; turn *= STUMBLE.ctl.stumble; brake = STUMBLE.brake; }
      }
      let ux, uz;
      if (sp > 0.05) { ux = V.x / sp; uz = V.z / sp; }
      else if (tl > 1e-4) { ux = tx / tl; uz = tz / tl; }
      else { V.x = V.z = 0; ux = 0; uz = 0; }
      if (ux || uz) {
        const dx = tx - V.x, dz = tz - V.z, along = dx * ux + dz * uz;
        const cx = dx - along * ux, cz = dz - along * uz, cl = Math.hypot(cx, cz);
        const a1 = along > 0 ? Math.min(along, acc * dt) : Math.max(along, -brake * dt);
        const c1 = cl > 1e-6 ? Math.min(cl, turn * dt) / cl : 0;
        V.x += a1 * ux + cx * c1; V.z += a1 * uz + cz * c1;
      }
    } else {
      // In the air: the way it left the ground, the stick only nudging it.
      const dx = tx - V.x, dz = tz - V.z, dl = Math.hypot(dx, dz);
      if (Math.hypot(tx, tz) > 0.01 && dl > 1e-6) { const m = Math.min(dl, M.air * dt) / dl; V.x += dx * m; V.z += dz * m; }
    }
    sp = Math.hypot(V.x, V.z);
    let free = 1;
    if (sp > 1e-4) {
      const x0 = root.position.x, z0 = root.position.z;
      root.position.x = THREE.MathUtils.clamp(x0 + V.x * dt, this.box.x0, this.box.x1);
      root.position.z = THREE.MathUtils.clamp(z0 + V.z * dt, this.box.z0, this.box.z1);
      this.solids?.push(root.position, this.crouched, true);
      const gx = (root.position.x - x0) / dt, gz = (root.position.z - z0) / dt, gs = Math.hypot(gx, gz);
      free = Math.min(1, gs / sp);
      // A wall took some of it: what it stopped is the speed straight into it; the body slides on along it.
      if (gs < sp - 0.05) {
        const ix = V.x - gx, iz = V.z - gz, hit = Math.hypot(ix, iz);
        const W = STUMBLE.wall;
        if (this.grounded && hit >= W.step && !this._fall) this._trip(hit >= W.knock ? 'knock' : hit >= W.stumble ? 'stumble' : 'step', -ix, -iz);
        // (into it at a run or more: the hands put out to it, WALL_TOUCH.brace)
        if (this.grounded && hit >= 2.6 && hit < W.knock && !this._brace) {
          const p = root.position, l = hit, nx = -ix / l, nz = -iz / l, r = this.solids?.raycast?.(_o.set(p.x, p.y + WALL_TOUCH.at, p.z), _f.set(-nx, 0, -nz), 1);
          if (r) this._brace = { t: WALL_TOUCH.brace, at: _o.clone().addScaledVector(_f, r.distance), n: new THREE.Vector3(nx, 0, nz) };
        }
        V.x = gx; V.z = gz;
        if (hit >= W.knock) { V.x -= ix / hit * 1.2; V.z -= iz / hit * 1.2; } // (bounced off it a little)
      }
    }
    const k = dt > 0 ? 1 / dt : 0, Y = this.c.dyn;
    if (Y) {
      const kk = 1 - Math.exp(-12 * dt);
      Y.ax += ((V.x - vx0) * k - Y.ax) * kk; Y.az += ((V.z - vz0) * k - Y.az) * kk;
      Y.vx = V.x; Y.vz = V.z; Y.grounded = this.grounded;
    }
    this._lastSpeed = Math.hypot(V.x, V.z);
    if (this._lastSpeed > 0.3) this._lastWay = [V.x / this._lastSpeed, V.z / this._lastSpeed];
    return free;
  }

  update(dt, camYaw) {
    this._camYaw = camYaw;
    this.c.bodyState = (this.body ??= new BodyState()).sync(this, dt); // (as it came out of last frame)
    // The body's velocity on the frames something else moved it (a roll, a slide, cover, a vault, the ascender): how far
    // it went last frame, so it carries that on when the stick has it again (a roll out into a run, not from still).
    this.c.dyn = this.c.dyn ?? { vx: 0, vz: 0, ax: 0, az: 0, grounded: true };
    { const p = this.c.root.position, P0 = this._p0 ?? (this._p0 = p.clone());
      if (!this._velOwned && dt > 0) {
        const vx = (p.x - P0.x) / dt, vz = (p.z - P0.z) / dt, sp = Math.hypot(vx, vz);
        if (sp < 12) { this.vel.x = vx; this.vel.z = vz; } else this.vel.x = this.vel.z = 0; // (put somewhere: no move)
      }
      const Y = this.c.dyn;
      if (!this._velOwned && Y) { Y.vx = this.vel.x; Y.vz = this.vel.z; Y.ax *= 0.8; Y.az *= 0.8; Y.grounded = this.grounded; }
      this._velOwned = false; P0.copy(p);
      if (this._dashCool > 0) this._dashCool -= dt;
      if (this._tacCool > 0) this._tacCool -= dt;
      if (this._rollCue > 0) this._rollCue -= dt;
      if (this._dash && (this._dash.t += dt) >= DASH.dur) { this._dash = null; this.c.dashPose = null; }
      if (this._stumble && (this._stumble.t += dt) >= this._stumble.dur) { this._stumble = null; this.c.stumblePose = null; }
    }
    if (this._fall && !this.dead) { if (this._updateFall(dt)) return; }
    // (Just off an ascender: not straight back on it while the stick is still held, since the camera turned on
    // the ride and the same push now points the other way; let go of the stick, or after a moment, it's free.)
    if (this._ascCool > 0) this._ascCool = Math.hypot(this.input.moveX, this.input.moveY) < 0.1 ? 0 : this._ascCool - dt;
    // How long it's been coming down in a plain fall (for the legs reaching for the ground: character.js);
    // 0 unless the fall part below says otherwise this frame.
    const fallT = this._fallT ?? 0;
    this._fallT = 0; this.c.fallT = 0;
    const c = this.c;
    const inp = this.input;
    const root = c.root;
    c.climbPose = null;
    if (this.cover && (this.dead || this.sky || this.move || this.prone || !this.grounded)) this.leaveCover();
    if (this._covSeq && !this.cover && (this.dead || this.sky || this.move || this.prone || !this.grounded || this.dodge)) this._covSeq = null;
    if (this.dead) {
      this.state = 'dead'; this.move = null;
      if (this.melee) { this.melee = null; c.melee = null; }
      if (this.dodge) { this.dodge = null; c.rollPose = null; } // (killed mid-roll)
      // Killed at a run: it carries on a little as it falls, slowing, stopped by walls.
      if (this._deadV) {
        const D = this._deadV, k = Math.exp(-DEATH_SLIDE.slow * dt), x0 = root.position.x, z0 = root.position.z;
        root.position.x += D.x * dt; root.position.z += D.z * dt;
        this.solids?.push(root.position, false, true);
        if (this.grounded && this.solids) {
          const g = this.solids.ground(root.position.x, root.position.z, root.position.y + 0.3);
          if (g >= root.position.y - 0.3) root.position.y = g;
          else { root.position.x = x0; root.position.z = z0; D.x = D.z = 0; } // (not off a ledge: it stops at the edge)
        }
        D.x *= k; D.z *= k;
        if (Math.hypot(D.x, D.z) < 0.05) this._deadV = null;
      }
      // Killed in the air (flying, or mid-jump): the body falls to the ground.
      if (!this.grounded) {
        const floor = this.solids ? this.solids.ground(root.position.x, root.position.z, root.position.y) : 0;
        this.vy -= GRAVITY * dt;
        root.position.y = Math.max(floor, root.position.y + this.vy * dt);
        if (root.position.y <= floor) { this.vy = 0; this.grounded = true; this._peakY = 0; }
      }
      return;
    }
    if (this.sky) { this._updateSky(dt, camYaw); return; }
    // A roll (input.dodge), the way the stick points (straight ahead without it).
    if (inp.dodge) { const f = inp.dodge; inp.dodge = null; this.leaveCover(); this._endSlide(); this._startDodge(camYaw, typeof f === 'number' || (f && typeof f === 'object') ? f : 0); }
    if (this.dodge) { this._updateDodge(dt, camYaw); return; }
    if (this._dive && this._updateDive(dt)) return;
    if (this._slideCool > 0) this._slideCool -= dt;
    if (this._slide && this._updateSlide(dt, camYaw)) return;
    if (this.move) {
      if (this._updateMove(dt)) {
        root.rotation.y = this.facing;
        Object.assign(c.aimTarget, { yaw: 0, pitch: 0, ik: this.move.kind === 'ascend' || this.move.kind === 'hang' ? 0 : 1, head: 0.5 });
        c.stanceTarget = 0; c.peekTarget = 0; c.hipTwistTarget = 0;
        this.state = this.move.kind;
        return;
      }
      root.rotation.y = this.facing;
      if (this.dodge) return; // (up over an edge into a roll: it has the body from here)
    }
    // The Cover button (player/cover.js): into cover, a dash to the next, or out (never by itself: _coverThink only
    // looks for the cover that shields).
    if (inp.cover) { inp.cover = false; this.takeCover(camYaw); }
    else this._coverThink(dt);

    // ---- triggers ------------------------------------------------------------------
    // Prone: Z lies down, and from lying down gets up into a crouch; Crouch gets up into a crouch too,
    // Jump all the way up.
    // Under something too low to stand (an open compartment of the TV unit): crouched, and you can't stand up.
    if (this.grounded && !this.crouched && !this.prone && !this.busy && this._lowRoof()) this.crouched = true;
    if (inp.prone) {
      inp.prone = false;
      this.leaveCover();
      if (this.prone) this._getUp(true);
      // (on the sprint or the run: the dive, out onto the front: DIVE)
      else if (!(this._moving && (this._gait === 'sprint' || this._gait === 'run') && this._startDive())) this._goProne();
      if (this._dive) return; // (out in the dive: it has the body from here, _updateDive)
    }
    if (inp.crouch) {
      inp.crouch = false;
      if (this.cover && !this.cover.high && !this.cover.run) {} // (behind a low wall it's crouched already)
      else if (this.prone) this._getUp(true);
      else if (!this.grounded && !this.move && !this.sky) this._rollCue = ROLL_CUE.window; // (coming down: roll on landing, ROLL_CUE)
      else if (this._canSlide()) this._startSlide();
      else if (this.grounded && !(this.crouched && this._lowRoof())) this.crouched = !this.crouched;
    }
    if (inp.jump && this.prone) { inp.jump = false; this._getUp(false); }
    // In cover, Jump goes over a low wall (vaulting it, or up onto it), else just leaves cover.
    if (inp.jump && this.cover) {
      inp.jump = false;
      const C = this.cover;
      if (!C.run && !C.high) {
        this.facing = Math.atan2(-C.n.x, -C.n.z); root.rotation.y = this.facing;
        this.leaveCover();
        const l = this.ledge();
        if (l) { this._startLedge(l); return; }
      } else this.leaveCover();
    }
    // Auto vault (VAULT.auto): running or sprinting straight at a barrier or a low wall, over it by itself.
    if (!inp.jump && this.autoVault !== false && this.grounded && !this.busy && !this.move && !this.cover && !this.crouched && !this.prone
      && this._moving && this._dir === 'forward' && (this._gait === 'run' || this._gait === 'sprint') && (this._lastSpeed ?? 0) > 2.5
      && (this._avTick = ((this._avTick ?? 0) + 1) % VAULT.auto.every) === 0) {
      const fd = this._footDown(), l = this.ledge(true), A = VAULT.auto, v = this._lastSpeed;
      const up = l?.kind === 'climb' && this._gait === 'sprint';
      if ((l?.kind === 'vault' || up) && l.d < A.far + v * A.farPer && (l.d < A.near + v * A.nearPer || fd)) { this._startLedge(l); return; }
    }
    // In the air, a wall close by: kicked off it (WALL_JUMP).
    if (inp.jump && !this.grounded && !this.move) { inp.jump = false; this._wallJump(); }
    if (inp.jump) {
      inp.jump = false;
      const l = this.ledge();
      if (l) { this._startLedge(l); return; }
      if (can(this, 'wind')) { // (bodyState.js ENTER.wind)
        if (this.crouched) { if (!this._lowRoof()) this.crouched = false; }
        // The push off the ground first (JUMP_WIND): the knees bend and drive it up, then it leaves the ground.
        else if (!this._wind) {
          this._wind = { t: 0 };
          // A plain jump: its own clip from its crouch (JUMP_UP), so the knees bend on the ground and straighten as it
          // leaves it; a running or a sideways jump has its own clip from the take-off, the body's push laid on.
          const run = this._gaitNow === 'sprint' && Math.hypot(inp.moveX, inp.moveY) > 0.5, side = DIRS[this._dirIdx] === 'left' || DIRS[this._dirIdx] === 'right';
          if (!run && !(side && Math.hypot(inp.moveX, inp.moveY) > 0.5) && c.has('jump_up')) { c.play('jump_up', { fade: JUMP_UP.fade, once: true, timeScale: JUMP_UP.rate, restart: true }); c.actions.jump_up.time = JUMP_UP.from; }
          else c.jumpWind?.();
        }
      }
    }
    // The dash (DASH): a burst the way the stick points.
    if (inp.dash) { const d = inp.dash; inp.dash = false; this._startDash(camYaw, d); }
    // The tactical sprint (TAC_SPRINT): asked for (two taps of Sprint going forward; a phone's stick pushed to its edge
    // twice), from the sprint or the run forward with enough of the bar.
    if (this.analogStick) {
      const a = Math.hypot(inp.moveX, inp.moveY), was = this._stickEdge ?? false, now = this._stickEdge = a > 0.97 ? true : a < 0.9 ? false : was;
      if (now && !was) { const T = performance.now() / 1000; if (T - (this._edgeAt ?? -9) < TAC_SPRINT.tap && inp.moveY > 0.7) inp.tacSprint = true; this._edgeAt = T; }
    }
    if (inp.tacSprint) {
      inp.tacSprint = false;
      if (!this._tac && !(this._tacCool > 0) && this.grounded && !this.busy && !this.crouched && !this.prone && this.stamina > TAC_SPRINT.min && this._dir === 'forward') {
        this._tac = { t: 0 }; this._sprintAgain = false; this.sprintOut = false;
        this.onTacSprint?.(true);
      }
    }
    if (this._tac && ((this._tac.t += dt) > TAC_SPRINT.dur || inp.aim || inp.fire || this.busy || this.crouched || this.prone || this.stamina <= 0
      || (this._tac.t > 0.3 && this._gaitNow !== 'sprint'))) { this._tac = null; this._tacCool = TAC_SPRINT.cool; this.onTacSprint?.(false); }
    this.c.tacSprint = this._tac ? 1 : 0;
    if (inp.reload && this.jammed) { inp.reload = false; this.onJamSlap?.(); } // (the Toastanator overheated: slapped, not reloaded)
    if (inp.reload) {
      inp.reload = false;
      // Reloading plays on the upper body only, so you can keep walking
      // (or crouch-walking) while you reload.
      if (!this.busy && !this.reloading && !this.healing && this.c.armed !== false && (!this.vitals || this.vitals.canReload())) {
        // With rounds left in it, a tactical reload (weapons/gunAnim.js reloadSteps): nothing to chamber, quicker.
        this.reloadKind = this.vitals && this.vitals.mag > 0 ? 'tactical' : 'empty';
        const quick = this.reloadKind === 'tactical' ? TACTICAL.rate : 1;
        if (this.prone) {
          // Lying down the whole body reloads (the clip rolls onto its side).
          if (!this.busy && c.play('prone_reloading', { fade: 0.25, once: true, timeScale: 2 * quick, restart: true, onDone: () => { this.reloading = null; this.vitals?.finishReload(); this.onReloaded?.(); } })) this.reloading = 'prone_reloading';
        } else {
          const name = this.crouched && c.has('crouch_reload') ? 'crouch_reload' : 'reloading';
          if (c.playUpper(name, { timeScale: (name === 'crouch_reload' ? 2.4 : 1.15) * quick, fade: 0.25, onDone: () => { this.reloading = null; this.vitals?.finishReload(); this.onReloaded?.(); } })) this.reloading = name;
        }
      }
    }
    if (inp.grenade) {
      inp.grenade = false;
      this.startGrenade();
    }
    // While the grenade button is held the throw waits with the arm drawn
    // back; letting go finishes the throw (a little faster).
    if (this._toss && this.busy === this._toss.clip) {
      const a = c.actions[this._toss.clip], T = TOSS[this._toss.clip];
      const t = a.time;
      if (!this._toss.grabbed && t >= T.grab) { this._toss.grabbed = true; this.onGrenadeGrab?.(); }
      if (!this._toss.released) {
        if (inp.grenadeHeld && T.hold !== null && t >= T.hold) a.paused = true;
        else if (a.paused && !inp.grenadeHeld) { a.paused = false; a.timeScale = TOSS_RATE.after; }
      }
      if (!this._toss.released && t >= T.release) { this._toss.released = true; this.onGrenadeRelease?.(); }
    }

    // A melee strike (startMelee): turned to it, lunging in at the snap, landing at hitAt (onMeleeHit), standing
    // its ground otherwise.
    if (this.melee) {
      const M = this.melee, T = M.T, t0 = M.t;
      M.t += dt;
      if (M.face !== null) { const d = Math.atan2(Math.sin(M.face - this.facing), Math.cos(M.face - this.facing)); this.facing += d * Math.min(1, dt * 30); root.rotation.y = this.facing; }
      const a = T.windup * 0.4, b = T.windup + T.strike;
      if (M.dist > 0 && M.t > a && t0 < b) {
        const span = Math.min(M.t, b) - Math.max(t0, a), k = M.dist * span / (b - a);
        root.position.x += M.lx * k; root.position.z += M.lz * k;
        this.solids?.push(root.position, false, true);
      }
      if (!M.hit && M.t >= T.hitAt) { M.hit = true; this.onMeleeHit?.(M); }
      if (M.t >= T.dur || this.busy || !this.grounded) this.melee = null;
    }
    c.melee = this.melee ? { t: this.melee.t, T: this.melee.T, kind: this.melee.kind, fin: this.melee.fin } : null;

    // ---- movement ------------------------------------------------------------------
    let mx = inp.moveX, my = inp.moveY;
    if (this.melee) { mx = 0; my = 0; }
    // Throwing on the run: keep running straight ahead until the throw is over.
    const runToss = this._toss?.clip === 'run_throw_grenade' && this.busy === 'run_throw_grenade';
    if (runToss) { mx = 0; my = 1; }
    let amount = Math.min(1, Math.hypot(mx, my));
    // Bandaging: slow, and pulling the trigger stops it.
    if (this.healing) {
      if (inp.fire) this.cancelHeal();
      else if ((this.healing.t += dt) >= this.healing.dur) { this.healing = null; this.onHealDone?.(); }
    }
    if (amount < 0.15 || (this.busy && !runToss)) amount = 0;
    // (just down from a height: still while down on the hand, then slowed, back to the pace: FALL_LAND)
    const LS = this._landSlow;
    if (LS && ((LS.t += dt) >= LS.hold + LS.back || !this.grounded)) this._landSlow = null;
    if (this._landSlow && LS.t < LS.hold) amount = 0;
    let moving = amount > 0;

    // Walk / run / sprint (with hysteresis: see locomotion.js).
    let gait = this._gaitNow = pickGait(this._gaitNow ?? null, {
      amount, aim: inp.aim, walk: inp.walk, sprint: inp.sprint || !!this._tac, tired: this.sprintOut || this._sprintAgain, crouched: this.crouched, prone: this.prone, runToss,
      fire: inp.fire, forward: my, busy: !!(this.reloading || this.healing), peek: inp.peek, handsEmpty: !!(this.c.rifleGone || this.c.holstered),
    });

    // The character faces where the camera looks while moving, aiming or
    // shooting (strafing uses the 8-way clips). Standing still the upper body
    // follows the camera, and the feet only turn once it has looked far away.
    const prevFacing = this.facing;
    let dirName = 'forward', twist = 0, crawl = 0, turn = 0;
    // In cover: it moves the body along the wall and turns it (_coverMove); null if it just left cover.
    c.lowRunTarget = 0; c.slideTarget = 0; c.glanceDir = this.cover?.run?.dash && !this.cover.run.clip ? c.glanceDir : null; // (the run into cover sets them: _coverMove)
    // At the wall, still: the free hand put on it (Character._coverHand); not moving along it, aiming, shooting or busy.
    { const C = this.cover;
      if (C?.arrived && !C.run) {
        const W = c.coverWall ?? (c.coverWall = { anchor: new THREE.Vector3(), n: { x: 0, z: 1 }, top: 1, high: false, side: 1, still: false, free: false });
        W.anchor.copy(C.anchor); W.n.x = C.n.x; W.n.z = C.n.z; W.top = C.top; W.high = C.high; W.side = C.side;
        W.still = !(this.cover?.arrived && Math.hypot(inp.moveX, inp.moveY) > 0.15) && !inp.aim && !inp.fire && !C.blind && C.pop < 0.1 && !this._covSeq && !this.reloading && !this.healing && !this._toss;
        W.free = !!(c.rifleGone || c.holstered || c._rifleHidden);
      } else if (c.coverWall) c.coverWall = null; }
    const cov = this.cover && this.grounded ? this._coverMove(dt, camYaw, mx, my, amount) : this._covSeq?.out && this.grounded ? this._coverOut(dt, amount) : null;
    if (cov) { moving = cov.moving; dirName = cov.dirName; gait = this._gaitNow = cov.gait; this._turning = false; this._free = 1; }
    else if (this.prone) {
      ({ crawl, turn } = this._proneMove(dt, camYaw, amount, mx, my));
      moving = crawl !== 0;
    } else {
      const d = wrap(camYaw - this.facing);
      // Still, nothing in hand to point: the feet step round with a turn clip (turnStep.js), the body turned
      // along the clip's own turn, as far as the look asks. Moving, aiming or shooting: straight round.
      const still = !moving && this.grounded && !inp.aim && !inp.fire && !this._toss && !this.busy && !this.sky && Math.hypot(this.vel.x, this.vel.z) < MOVE_DYN.stepFrom;
      let T = this._turnStep;
      if (T && (!still || T.crouched !== this.crouched)) T = this._turnStep = null;
      if (!T && still) {
        const pick = pickTurn(d, this.crouched, (n) => c.has(n) && !!c.clips[n]?.userData?.turnYaw);
        if (pick) T = this._turnStep = { ...pick, from: this.facing, t: 0, fresh: true, crouched: this.crouched, curve: c.clips[pick.clip].userData.turnYaw };
      }
      if (T) {
        // (the look moved on the same way while turning: as far as that, up to the most one step turns)
        const want = wrap(camYaw - T.from);
        if (Math.sign(want) === Math.sign(T.ang) && Math.abs(want) > Math.abs(T.ang)) T.ang = Math.sign(want) * Math.min(Math.abs(want), TURN.max);
        T.t += dt * T.rate;
        const dur = T.curve.times[T.curve.times.length - 1];
        this.facing = wrap(T.from + T.ang * turnAt(T.curve, T.t));
        if (T.t >= dur) this._turnStep = null; // (done: another if the look is still far off)
        this._turning = false;
      } else {
        if (Math.abs(d) > 0.75) this._turning = true;
        else if (Math.abs(d) < 0.1) this._turning = false;
        if ((moving || inp.aim || inp.fire || this._toss || this._turning) && !this._fall) {
          this.facing += d * (1 - Math.exp(-(this._turning && !moving ? 8 : 14) * dt));
        }
      }
    }
    if (!moving) this._dirIdx = null;
    if (!moving) this._free = 1;
    root.rotation.y = this.facing;
    const turnRate = dt > 0 ? Math.atan2(Math.sin(this.facing - prevFacing), Math.cos(this.facing - prevFacing)) / dt : 0;

    // Letting go at a run or a sprint: the body brakes to a stop (MOVE_DYN, _drive), the legs stepping it down, with
    // the body's own skid (action.js stopKick) and its scuff.
    if (!moving && this._moving && this.grounded && !this.busy && !this.cover && !this.prone && !this.crouched && (this._lastSpeed ?? 0) > STOP_SKID.from) {
      if (this._lastSpeed > STOP_SKID.sound) this.onCover?.('skid', root.position, { speed: this._lastSpeed });
      this.c.stopKick?.(this._lastSpeed);
    }
    if (moving) this._skid = this._skid?.cover ? this._skid : null; // (moving again: the skid's over)
    let tx = 0, tz = 0;
    if (moving && !this.prone && !cov) {
      // World move direction from camera-relative input.
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
      const rx = -fz, rz = fx; // right of the camera
      const wx = (fx * my + rx * mx) / Math.hypot(mx, my);
      const wz = (fz * my + rz * mx) / Math.hypot(mx, my);
      if (this.grounded && !this.busy && this.ascenders.length && !(this._ascCool > 0)) {
        const asc = this._ascenderAt(wx, wz);
        if (asc) { this._startAscend(asc); return; }
      }
      if (this.grounded && !this.busy && this.ziplines.length && !(this._ascCool > 0)) {
        const z = this._zipAt(wx, wz);
        if (z) { this._startZip(z); return; }
      }
      // Direction relative to where the character faces -> which 8-way clip.
      const ang = Math.atan2(mx, my) + (this.facing - camYaw);
      this._dirIdx = pickDir(this._dirIdx ?? null, Math.atan2(Math.sin(ang), Math.cos(ang)));
      dirName = DIRS[this._dirIdx];
      const aimSide = gait === 'walk' && (inp.aim || inp.fire) && (dirName === 'left' || dirName === 'right') && this.c.has('strafe_aim_' + dirName);
      let speed = runToss ? RUN_TOSS.speed : (aimSide ? AIM_STRAFE.speed : SPEED[gait] * (this.c.rifleGone || this.c.holstered ? 1 : PACE.armed)) * (gait === 'walk' || gait === 'crouch' ? 1 : Math.max(0.6, amount)) * (this.healing ? 0.5 : 1);
      // Backing up at a run: a person backpedals at about 3 m/s, not at a forward run's pace.
      if (gait === 'run' && dirName.startsWith('backward')) speed *= BACKPEDAL;
      if (this.grounded && this.terrainSpeed) speed *= this.terrainSpeed(root.position);
      // On stairs, slower: up more than down, eased in and out so the change isn't a jolt (STAIR_PACE).
      this._stairK = THREE.MathUtils.damp(this._stairK ?? 1, this.grounded && this._stairOn ? STAIR_PACE[this._stairOn] : 1, STAIR_PACE.ease, dt);
      speed *= this._stairK;
      speed *= this._landK();
      if (this._tac && gait === 'sprint') speed *= TAC_SPRINT.k;
      tx = wx * speed; tz = wz * speed;
      this._tdir[0] = tx; this._tdir[1] = tz;
      this._target = speed;
      // Forward and forward-left / forward-right: the forward clip with the hips turned that way.
      const a = Math.atan2(Math.sin(ang), Math.cos(ang));
      if (dirName.startsWith('forward')) { twist = THREE.MathUtils.clamp(-a, -TWIST_MAX, TWIST_MAX); dirName = 'forward'; }
    } else { this._target = 0; this._tdir[0] = this._tdir[1] = 0; }
    // The body carried by its velocity towards that (or braking to a stop), walls taking what they stop.
    if (!this.prone && !cov) {
      const free = this._drive(dt, tx, tz, gait);
      // (how much of the move a wall let through, eased: pushing into it, the legs don't run on the spot)
      if (moving) this._free += (free - this._free) * (1 - Math.exp(-BLOCKED.ease * dt));
    }
    // (the push before a jump: off the ground once it's done, if still on it and free)
    if (this._wind && (this._wind.t += dt) >= JUMP_WIND) { this._wind = null; if (this.grounded && !this.busy && !this.prone && !this.move && !this._fall) this._launch(); }
    // ---- vertical --------------------------------------------------------------------
    // On a floor: up a step, down a step, or off the edge.
    if (this.grounded) this._offY = root.position.y; // (where it last stood: a fall is measured from there, FALL_LAND)
    if (this.grounded && this.solids) {
      const g = this.solids.ground(root.position.x, root.position.z, root.position.y);
      // (going down stairs: down each step, not a little fall off every one)
      if (g >= root.position.y - (this._stairOn === 'down' ? STEP_UP + 0.05 : 0.3)) root.position.y = this._stairOn ? this._stairRamp(g, dt) : g;
      // (walking or crouched off an edge with a drop below: turned round and lowered onto the hands, CLIMB_DOWN)
      else if (moving && (gait === 'walk' || gait === 'crouch') && this.climbDownOK && !this._slide && !cov && this._climbDown(root.position.y)) { root.rotation.y = this.facing; return; }
      else {
        this.grounded = false; this.vy = 0; this._peakY = root.position.y;
        // (off the edge on the run: the stride carried on into the air for a moment, OFF_EDGE)
        const cur = c.currentName ?? '', run = moving && (gait === 'run' || gait === 'sprint') && /^(run|sprint)/.test(cur);
        this._offEdge = { t: 0, clip: run ? cur : null, ts: run ? c.actions[cur]?.timeScale ?? 1 : 1 };
        c.offEdge = run ? 'run' : true; c.airLean = Math.min(1, (moving ? this._lastSpeed ?? 0 : 0) / 6);
      }
    }
    if (this._skid) { // pulled up short of cover: sliding to a stop
      const S = this._skid;
      if ((S.t -= dt) <= 0 || !this.grounded) this._skid = null;
      else { const k = S.t / S.dur; root.position.x += S.x * k * dt; root.position.z += S.z * k * dt; this.solids?.push(root.position, false, true); }
    }
    if (this._fling) { // carried on out of a window
      if (this.grounded || (this._fling.t -= dt) <= 0) this._fling = null;
      else { root.position.x += this._fling.x * dt; root.position.z += this._fling.z * dt; this.solids?.push(root.position, false, true); }
    }
    if (this.terrainDrift && this.grounded && !this.move) { // (carried along by the ground: the gutter's surge)
      const d = this.terrainDrift(root.position);
      if (d) { root.position.x += d.x * dt; root.position.z += d.z * dt; this.solids?.push(root.position, false, true); }
    }
    if (!this.grounded) {
      // A ledge in reach of the hands: caught (mantling).
      const hl = this._airLedge();
      if (hl) { this._startHang(hl); return; }
      const floor = this.solids ? this.solids.ground(root.position.x, root.position.z, root.position.y) : 0;
      if (this.vy < 0 && !this.move && !this.prone) this.c.fallT = this._fallT = fallT + dt;
      // (about how long until it lands, any fall: the legs and arms getting ready for the ground, character._airLife)
      { const hh = Math.max(0, root.position.y - floor); this.c.airLand = (this.vy + Math.sqrt(this.vy * this.vy + 2 * GRAVITY * hh)) / GRAVITY; }
      if (this._offEdge) this._offEdge.t += dt;
      this._wallSlide(dt, floor);
      this.c.airRun = !!this._airRun;
      // How long it's been in the air on a running jump, and about how long until it lands (for the arms and legs
      // cycling, and coming round to meet the ground: character._airCycle).
      if (this.c.airRun) {
        this._airT = (this._airT ?? 0) + dt; this.c.airT = this._airT;
        const hh = Math.max(0, root.position.y - floor);
        this.c.airLand = (this.vy + Math.sqrt(this.vy * this.vy + 2 * GRAVITY * hh)) / GRAVITY;
        // The running jump's clip (RUN_JUMP), from its push off the ground to its feet touching down over the flight.
        const rj = this.c.actions.run_jump;
        if (rj && this.c.currentName === 'run_jump') rj.time = RUN_JUMP.from + (RUN_JUMP.to - RUN_JUMP.from) * Math.min(1, this._airT / Math.max(0.05, this._airT + this.c.airLand));
      }
      // The jump while strafing (STRAFE_JUMP): its leap over the flight, from the take-off to the landing.
      if (this._sideJump) {
        this._sideT = (this._sideT ?? 0) + dt;
        const hh = Math.max(0, root.position.y - floor), land = (this.vy + Math.sqrt(this.vy * this.vy + 2 * GRAVITY * hh)) / GRAVITY;
        const sj = this.c.actions['strafe_jump_' + this._sideJump], [a, b] = STRAFE_JUMP.leap;
        if (sj && this.c.currentName === 'strafe_jump_' + this._sideJump) sj.time = a + (b - a) * Math.min(1, this._sideT / Math.max(0.05, this._sideT + land));
      } else this._sideT = 0;
      this.vy -= GRAVITY * dt;
      root.position.y += this.vy * dt;
      if (root.position.y > this.roof) { root.position.y = this.roof; this.vy = Math.min(0, this.vy); } // (head under the ceiling)
      this._peakY = Math.max(this._peakY, root.position.y);
      if (root.position.y <= floor) {
        root.position.y = floor;
        const vDown = Math.max(0, -this.vy); // (how fast it came down)
        this.vy = 0;
        this.grounded = true;
        const fell = this._peakY - floor;
        this._peakY = 0;
        this.onLand?.(fell); // how far it fell (fall damage)
        // Standing still from a jump or a small drop: jump_down's knees take it (JUMP_DOWN), and the spring dips only
        // a little over it; otherwise the body's own dip, by how far it fell.
        const still = !moving && Math.hypot(this.vel.x, this.vel.z) < 1.5 && !this.prone && fell < FALL_LAND.roll && c.has('jump_down');
        if (still) { const vd = vDown; c.play('jump_down', { fade: JUMP_DOWN.fade, once: true, timeScale: JUMP_DOWN.rate + vd * JUMP_DOWN.per, restart: true }); c.actions.jump_down.time = JUMP_DOWN.from; this._landClip = JUMP_DOWN.dur; }
        this.c.land?.(still ? fell * 0.4 : fell, moving); // the body dips and springs back
        // (and down across the ground: the upper body carries on that way a moment over the planted feet)
        { const hs = Math.hypot(this.vel.x, this.vel.z), f = this.facing;
          if (hs > 1) this.c.landCarry?.((this.vel.x * -Math.cos(f) + this.vel.z * Math.sin(f)) / hs, (this.vel.x * Math.sin(f) + this.vel.z * Math.cos(f)) / hs, hs, vDown); }
        if (this.dead) return;
        // A jump on the sprint: the knees take it and it goes straight on into a forward roll, and up running.
        const airRun = this._airRun;
        this._airRun = false; c.airRun = false; this._jumped = false; this._vault = false; c.airT = 0; this._sideJump = null;
        this._wallJumped = false; this._grabbed = false;
        const cue = this._rollCue > 0; this._rollCue = 0;
        // (Not into a wall close ahead, as after jumping at one too high to catch: it just lands.)
        const fw = _f.set(Math.sin(this.facing), 0, Math.cos(this.facing));
        const wall = this.solids?.raycast(_o.set(root.position.x, root.position.y + 0.5, root.position.z), fw, 1.8);
        this._offEdge = null; c.offEdge = false; this._fallT = 0; c.fallT = 0; c.airLand = null; // (down: no longer falling, this frame too)
        if (this._ws) { this._ws = null; c.wallSlide = null; this.onWallSlide?.('end', null, 0); }
        // On the move from a height, or a jump on the sprint: the forward roll. Standing still from a height: down
        // onto a hand. Otherwise, from a metre or so: a deep landing, slowed a moment (FALL_LAND).
        // (by how far below where it left the ground it came down: a plain jump's own height is no fall)
        const F = FALL_LAND, drop = Math.max((this._offY ?? floor) - floor, fell - JUMP_SPEED * JUMP_SPEED / (2 * GRAVITY));
        if (!wall && !this.prone && c.has(ROLL_CLIP.name) && ((airRun && fell > LAND_ROLL_MIN) || (moving && drop >= F.roll))) { this._startLandRoll(); return; }
        // (Crouch just before landing from a height: the roll, standing still too; ROLL_CUE)
        if (cue && !this.prone && drop >= ROLL_CUE.from) {
          this.onRollCue?.(drop);
          if (!wall && c.has(ROLL_CLIP.name)) { this._startLandRoll(); return; }
          c.landPose?.(Math.min(drop, F.roll - 0.1), moving, false); this._landSlow = { t: 0, hold: 0, back: F.back, k: 0.7 }; return;
        }
        // Down fast across the ground with no roll (let go of the stick, or a wall ahead): from a height the legs can't
        // take it and the body goes over (knockDown); from a soft drop, a stumble on (STUMBLE.land).
        { const hs = Math.hypot(this.vel.x, this.vel.z);
          if (!this.prone && hs > STUMBLE.land && drop >= F.roll && this.knockDown(this.vel.x, this.vel.z)) return;
          if (!this.prone && hs > STUMBLE.land && drop >= F.soft) this._trip('stumble', this.vel.x, this.vel.z); }
        if (drop >= F.soft && !this.prone) {
          const hard = !moving && drop >= F.roll;
          c.landPose?.(drop, moving, hard);
          this._landSlow = hard ? { t: 0, hold: drop >= F.high ? F.holdHigh : F.hold, back: F.back * 1.4, k: 0.3 }
            : { t: 0, hold: 0, back: F.back * Math.min(1.6, 0.6 + drop / 4), k: F.slow };
        }
      }
    }

    // ---- shooting ----------------------------------------------------------------------
    this.fireTimer -= dt;
    const empty = this.vitals && this.vitals.mag <= 0;
    // Magazine empty: pulling the trigger reloads instead.
    const armed = this.c.armed !== false; // not with the rifle on the back
    // Both guns fire while the trigger is held (the pistol at its own, slower rate: fireInterval).
    const semi = c.rifle?.userData.gun === 'pistol'; // (only for its prone firing clip)
    if (inp.fire && !this._prevFire && empty && armed && !this.busy && !this.reloading) this.dryFired = true; // (the trigger pulled on nothing: main.js clicks)
    this._prevFire = inp.fire;
    if (inp.fire && empty && armed && !this.reloading && !this.busy && !this.healing && this.vitals.canReload()) inp.reload = true;
    const shooting = inp.fire && armed && !empty && !this.busy && !this.melee && !this.reloading && !this.healing && gait !== 'sprint' && !(this.prone && moving) && !(this.cover && !this.cover.run && this.cover.popClear === false);
    if (shooting && this.fireTimer <= 0 && !this.jammed) { // (jammed: the Toastanator overheated, main.js toastTick)
      this.fireTimer = this.fireInterval ?? FIRE_INTERVAL;
      this._lastShot = 0;
      if (this.vitals) this.vitals.mag--;
      c.muzzleFlash();
      this.shotFired = true; // read by main.js for camera kick
    }

    // ---- procedural posture -------------------------------------------------------------
    const t = c.aimTarget;
    const sprinting = moving && gait === 'sprint';
    // The sprint's bar: down while sprinting, back up otherwise (STAMINA)
    if (!(inp.sprint || amount > 0.93)) this._sprintAgain = false; // (let go of: the next push sprints again)
    if (sprinting) { this.stamina = Math.max(0, this.stamina - dt * (this._tac ? TAC_SPRINT.drain : 1) / STAMINA.drain); if (this.stamina <= 0) this.sprintOut = this._sprintAgain = true; }
    else { this.stamina = Math.min(1, this.stamina + dt / STAMINA.refill); if (this.sprintOut && this.stamina >= STAMINA.min) this.sprintOut = false; }
    this.exert = Math.max(this.exert, (1 - this.stamina) * 0.85); // (the breathing follows it: out of breath when it's empty)
    this._lastShot = (this._lastShot ?? 9) + dt;
    c.prone = this.prone;
    if (this.prone) {
      // Lying down: the clips hold the gun; the body (not the spine) turns to aim, only a little
      // correction on top, and none while crawling, reloading or throwing.
      c.trigger = !!(inp.aim || shooting) && !this.reloading && !this.busy;
      if (this.busy || this.reloading) Object.assign(t, { yaw: 0, pitch: 0, ik: 0, head: 0.3 });
      else if (inp.aim || shooting) Object.assign(t, { yaw: 1, pitch: 0.55, ik: 1, head: 1 });
      else if (moving) Object.assign(t, { yaw: 0, pitch: 0, ik: 1, head: 0.5 });
      else Object.assign(t, { yaw: 0.3, pitch: 0.2, ik: 1, head: 0.9 });
      c.stanceTarget = 0; c.hipTwistTarget = 0; c.headTravelTarget = 0; c.peekTarget = 0; c.leanTarget = 0;
      c.breathRate = 0.28 + this.exert * 0.55;
      this.exert = THREE.MathUtils.clamp(this.exert - 0.06 * dt, 0, 1);
      if (!this.busy) this._proneAnim(dt, crawl, turn, shooting, inp.aim, semi);
      return;
    }
    c.trigger = !!(inp.aim || shooting) && !this.reloading && !sprinting; // (the index finger on the trigger: aiming or shooting)
    if (this.reloading) Object.assign(t, { yaw: 0.5, pitch: 0, ik: 0, head: 0.6 });
    else if (this.healing) Object.assign(t, { yaw: 0.4, pitch: 0, ik: 1, head: 0.3 });
    else if (this._toss) Object.assign(t, { yaw: 0, pitch: 0, ik: 0, head: 0.6 });
    else if (sprinting) Object.assign(t, { yaw: 0, pitch: 0, ik: 1, head: 0.7 });
    else if (!this.grounded) Object.assign(t, { yaw: 1, pitch: 0.5, ik: 1, head: 1 });
    else if (this.cover && !this.cover.run && !inp.aim && !shooting) Object.assign(t, { yaw: 0, pitch: 0.2, ik: 1, head: 0.35 }); // (in cover: the body stays put, the head only glances round: the camera may be looking at the wall behind it)
    else Object.assign(t, { yaw: 1, pitch: inp.aim || shooting ? 1 : 0.75, ik: 1, head: 1 });
    c.stanceTarget = !moving && this.grounded && !this.busy && !this.reloading && !(this.cover && !this.cover.run) && !this._covSeq ? STANCE : 0;
    c.hipTwistTarget = this.grounded && !this.busy ? twist : 0;
    c.headTravelTarget = inp.aim || shooting ? 0 : 1;
    // Peeking round a corner: lean the upper body (not while sprinting, jumping or busy).
    c.peekTarget = !sprinting && this.grounded && !this.busy ? inp.peek || this._coverLean() : 0;
    // The gun rested on a ledge, a sill or a wall top just under it (MOUNT): aiming, still, on the feet.
    { const can = this.grounded && !moving && !this.busy && !this.cover && !this.reloading && (inp.aim || shooting) && !inp.peek;
      if (!can) this.mounted = false;
      else if ((this._mountTick = ((this._mountTick ?? 0) + 1) % MOUNT.every) === 0 || this.mounted === undefined) {
        const was = this.mounted; this.mounted = this._mountScan();
        if (this.mounted && !was) this.onMount?.(true);
      }
      c.mountTarget = this.mounted ? 1 : 0; }
    // A free hand on a wall alongside, or both put out to one run into (WALL_TOUCH; Character._wallTouch).
    { const can = this.grounded && !this.busy && !this.cover && !this.prone && !inp.aim && !shooting && !this.reloading && !this.healing && !this._toss;
      if (this._brace && (this._brace.t -= dt) <= 0) this._brace = null;
      if (!can) c.wallTouch = null;
      else if ((this._touchTick = ((this._touchTick ?? 0) + 1) % WALL_TOUCH.every) === 0) {
        const T = this._brace ? null : this._wallTouchScan();
        c.wallTouch = this._brace ? { side: 0, front: true, at: this._brace.at, n: this._brace.n } : T && !T.front ? T : null;
      } }
    const speedK = moving ? Math.min(1, SPEED[gait] / 4.6) : 0;
    c.leanTarget = THREE.MathUtils.clamp(-turnRate * 0.08, -0.22, 0.22) * speedK; // (banking into a turn: more the faster)
    this.exert = THREE.MathUtils.clamp(this.exert + (sprinting ? 0.2 : -0.06) * dt, 0, 1);
    c.breathRate = 0.28 + this.exert * 0.55;

    // ---- animation ---------------------------------------------------------------------
    this._moving = moving; this._gait = gait; this._dir = dirName; // for startGrenade (a throw on the run)
    if (this.busy) return;
    // (Against a wall: standing, pushing straight into it; walking, sliding slowly along it.)
    let animMoving = moving && (!this.grounded || this._free > BLOCKED.stand);
    let animGait = this.grounded && this._free < BLOCKED.walk && (gait === 'run' || gait === 'sprint') ? 'walk' : gait;
    // Carried along by the body's own momentum (braking after letting go, a dash, a stumble: MOVE_DYN.stepFrom): the
    // legs step the way the body actually goes, at its pace, not the stick's (no gliding on still or wrong feet).
    // And always the clip at the body's own speed against the gait's (speeding up from still, slowing down): pace.
    let pace = 1;
    { const V = this.vel, hs = Math.hypot(V.x, V.z), S = this._stumble;
      // (and turning sharply at speed: the body still going the old way for a moment, the legs plant and brake it
      // that way before they step off the new way, instead of running the new way while sliding the old)
      const tl = Math.hypot(this._tdir[0], this._tdir[1]), off = moving && tl > 0.1 && hs > MOVE_DYN.pivotFrom ? (V.x * this._tdir[0] + V.z * this._tdir[1]) / (hs * tl) : 1;
      const coast = this.grounded && !cov && !this.prone && hs > MOVE_DYN.stepFrom && (!moving || this._dash || (S && S.tier !== 'step') || off < MOVE_DYN.pivot);
      // (a sharp turn at speed: the foot planted and the body pushed off it the new way, the skid's own kick)
      const piv = moving && off < MOVE_DYN.pivot && hs > MOVE_DYN.pivotFrom + 1;
      if (piv && !this._pivoting) { c.stopKick?.(hs * 0.7); if (hs > STOP_SKID.sound) this.onCover?.('skid', root.position, { speed: hs * 0.6 }); }
      this._pivoting = piv;
      if (coast) {
        const f = this.facing, fx = Math.sin(f), fz = Math.cos(f);
        const ang = Math.atan2(V.x * -fz + V.z * fx, V.x * fx + V.z * fz);
        this._coastDir = pickDir(this._coastDir ?? null, ang);
        dirName = DIRS[this._coastDir];
        if (dirName.startsWith('forward')) { c.hipTwistTarget = THREE.MathUtils.clamp(-ang, -TWIST_MAX, TWIST_MAX); dirName = 'forward'; }
        else c.hipTwistTarget = 0;
        animGait = this.crouched ? 'crouch' : hs > 5.4 && dirName === 'forward' ? 'sprint' : hs > 2.4 ? 'run' : 'walk';
        animMoving = true;
        pace = hs / SPEED[animGait];
      } else {
        this._coastDir = null;
        if (animMoving && this.grounded && this._target > 0.3) pace = hs / this._target;
      }
      pace = THREE.MathUtils.clamp(pace, MOVE_DYN.pace[0], this._dash ? 1.6 : MOVE_DYN.pace[1]);
    }
    c.paceK = animMoving && this.grounded ? pace : 1;
    const st = this._stairs(dt, animMoving && this.grounded ? SPEED[animGait] * (this._stairK ?? 1) : 0);
    c.stairOn = this.grounded ? st.on : null; c.stairWay = this.facing; // (on a flight: the feet put down on its steps, the body going down them, character.js STAIR_FEET, bodyDyn.js)
    let { clip, timeScale: scale, arms } = locomotionClip({
      stairs: st.on, climb: st.climb,
      grounded: this.grounded, vy: this.vy, current: c.currentName, moving: animMoving, gait: animGait, dir: dirName, crouched: this.crouched, sideJump: this._sideJump, pistol: c.rifle?.userData.gun === 'pistol' && !(c.rifleGone || c.holstered || c._rifleHidden),
      aim: inp.aim, fire: inp.fire, shooting, turning: this._turning, turnRate, has: (n) => c.has(n), handsEmpty: !!(c.rifleGone || c.holstered || c._rifleHidden), airRun: !!this._airRun,
    });
    // (off an edge on the run: the stride carried on a moment, OFF_EDGE; slowed after a landing: the legs too)
    const OE = this._offEdge;
    if (!this.grounded && OE?.clip && OE.t < OFF_EDGE.keep && c.has(OE.clip)) { clip = OE.clip; scale = OE.ts; arms = false; }
    if (this._landSlow && this.grounded) scale *= Math.max(0.6, this._landK());
    // (pushing off for a jump: its clip's crouch, not the legs' clip, while still on the ground)
    if (this._wind && c.currentName === 'jump_up') { clip = 'jump_up'; scale = JUMP_UP.rate; arms = false; }
    // (just down, standing: the landing's own clip a moment, JUMP_DOWN, until the stick moves)
    if (this._landClip > 0) { this._landClip -= dt; if (this.grounded && !animMoving && c.currentName === 'jump_down') { clip = 'jump_down'; scale = c.actions.jump_down.timeScale; arms = false; } else this._landClip = 0; }
    // (in cover, or stepping out of it: its own clips, player/coverAnim.js)
    const cc = this._coverClip(dt, inp, cov);
    if (cc) { clip = cc.clip; scale = cc.ts; arms = false; }
    // (stepping round on the spot: the turn clip, from its start for each step)
    const ts = !cc && this.grounded && !animMoving ? this._turnStep : null;
    if (ts) {
      clip = ts.clip; scale = ts.rate; arms = false;
      if (ts.fresh) { ts.fresh = false; c.play(clip, { fade: TURN.fade, timeScale: scale, restart: true }); }
    }
    c.armsRun = !!arms;
    c.stillCrouch = !cc && this.grounded && this.crouched && !this.prone && !animMoving; // (crouched still, turning on the spot too: character.js keeps the guard)
    if (cc && (clip !== c.currentName || cc.restart)) c.play(clip, { fade: cc.fade, timeScale: scale, once: !!cc.once, restart: !!cc.restart });
    else if (cc?.pace) c.actions[clip].timeScale = scale; // (a sneak: kept at the body's pace)
    else if (clip !== c.currentName) { c.play(clip, { fade: clip.startsWith('jump') ? 0.1 : this._exitFade ?? (clip.startsWith('stairs') ? 0.15 : 0.2), timeScale: scale }); this._exitFade = null; }
    else if (clip.startsWith('stairs')) c.actions[clip].timeScale = scale;
    this.state = this.reloading ? this.reloading : clip;
  }

  // ---- cover (player/cover.js) ----------------------------------------------------------------
  // What cover the Cover button would take now: the wall the stick points at (running at it: further), else the
  // one the camera looks at; from cover, another one the camera looks at further off (a dash to it). Or null.
  coverAhead(camYaw, cross = true) {
    if (!this.solids || !this.grounded || this.busy || this.move || this.dodge || this.dead || this.prone || this.sky) return null;
    const p = this.c.root.position, inp = this.input;
    if (this.cover?.run) return null;
    // First the cover the crosshair is on, if it's within COVER.crosshair m: the suggestion and the Cover button go
    // there; further off (or none there), the cover found round the body as before.
    const X = cross ? this._crossCover(p) : null;
    if (X) return X;
    if (this.cover) {
      const c = findCover(this.solids, p, Math.sin(camYaw), Math.cos(camYaw), COVER.dash);
      // (not the wall it's at: a dash goes somewhere else, a few metres off or another face)
      if (!c) return null;
      const d = c.spot.distanceTo(this.cover.anchor), same = c.n.x * this.cover.n.x + c.n.z * this.cover.n.z > 0.95;
      return d > 2.5 || (d > 1.2 && !same) ? c : null;
    }
    const amount = Math.hypot(inp.moveX, inp.moveY), th = this.underFire ? this.threat.at : null; // (shot at: one between the body and the shooter first)
    if (amount > 0.3) {
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw), wx = fx * inp.moveY - fz * inp.moveX, wz = fz * inp.moveY + fx * inp.moveX;
      const c = findCover(this.solids, p, wx, wz, COVER.reachMove, th);
      if (c) return c;
    }
    return findCover(this.solids, p, Math.sin(camYaw), Math.cos(camYaw), COVER.reach, th)
      ?? findCover(this.solids, p, Math.sin(this.facing), Math.cos(this.facing), COVER.reach, th);
  }
  // The cover where the crosshair is (coverAhead): the line from the camera through it meets something within
  // COVER.crosshair m of the body; the cover the body would take going that way (not the wall it's already at).
  _crossCover(p) {
    const A = this.aim;
    if (!A?.from || !A.dir) return null;
    const h = this.solids.raycast(A.from, A.dir, COVER.crosshair + 8);
    if (!h) return null;
    const hx = A.from.x + A.dir.x * h.distance, hz = A.from.z + A.dir.z * h.distance;
    const dx = hx - p.x, dz = hz - p.z, d = Math.hypot(dx, dz);
    if (d > COVER.crosshair || d < 0.8) return null;
    // Looked for from just short of the + (at the feet's height): ahead, to either side and back, the one nearest it.
    const ux = dx / d, uz = dz / d, back = Math.min(1.2, d * 0.5), from = _xcv.set(hx - ux * back, p.y, hz - uz * back);
    const th = this.underFire ? this.threat.at : null;
    let best = null, bd = COVER.crossNear;
    for (const [ax, az] of [[ux, uz], [-uz, ux], [uz, -ux], [-ux, -uz]]) {
      const c = findCover(this.solids, from, ax, az, back + COVER.crossNear, th);
      if (!c) continue;
      const e = Math.hypot(c.spot.x - hx, c.spot.z - hz);
      if (e < bd && Math.hypot(c.spot.x - p.x, c.spot.z - p.z) <= COVER.crosshair) { bd = e; best = c; }
    }
    if (!best) return null;
    if (this.cover) { const dd = best.spot.distanceTo(this.cover.anchor), same = best.n.x * this.cover.n.x + best.n.z * this.cover.n.z > 0.95; if (!(dd > 2.5 || (dd > 1.2 && !same))) return null; }
    best.crosshair = true;
    return best;
  }
  // Shot at from `from` (main.js: a hit, or a CPU soldier's shot at the body): kept as the threat a while (COVER_AUTO).
  threatAt(from) { if (from) { this.threat.at.set(from.x, from.y ?? 0, from.z); this.threat.t = 0; } }
  get underFire() { return this.threat.t < COVER_AUTO.threatFor; }
  // The cover that shields from a shooter, looked for while shot at (COVER_AUTO; main.js marks it). Never taken by
  // itself: cover is only ever the Cover button's (no auto cover).
  _coverThink(dt) {
    const A = COVER_AUTO, p = this.c.root.position;
    this.threat.t += dt; this._coverCool = Math.max(0, this._coverCool - dt);
    const free = this.solids && this.grounded && !this.cover && !this.busy && !this.move && !this.dodge && !this.dead && !this.prone && !this.sky && !this.healing && !this._toss && !this._covSeq;
    if ((this._seekT -= dt) <= 0) {
      this._seekT = A.every;
      this.seekTarget = free && this.underFire ? seekCover(this.solids, p, this.threat.at, A.seek) : null;
    }
    return false;
  }
  // The Cover button: into the cover at the crosshair's + (running to it if it's a step or more away), from cover a
  // dash to the cover at the +, or out of cover.
  takeCover(camYaw) {
    const A = this.coverAction(camYaw);
    if (!A) return false;
    if (A.kind === 'leave') { this.leaveCover(true); return false; }
    const ok = this._takeCoverAt(A.c, camYaw);
    if (ok && A.kind === 'dash' && this.cover?.run) this.cover.run.dash = true;
    return ok;
  }
  // Take (or, in cover, dash to) a given cover: a ring tapped on a phone (main.js worldTap).
  coverTo(c, camYaw) {
    if (!c || this.dead) return false;
    const was = !!this.cover, ok = this._takeCoverAt(c, camYaw);
    if (ok && was && this.cover?.run) this.cover.run.dash = true;
    return ok;
  }
  // What the Cover button does now: { kind, c (the cover it goes to) }: out of cover 'take', the cover at the
  // crosshair's + (within COVER.crosshair m; none there, nothing); in cover 'dash' to the cover at the + (another
  // wall), else 'leave'. Null while running to cover. Nothing is suggested or marked: the + is where you aim it.
  coverAction(camYaw) {
    const C = this.cover;
    if (C?.run) return null;
    if (!this.solids || !this.grounded || this.busy || this.move || this.dodge || this.dead || this.prone || this.sky) return C ? { kind: 'leave' } : null;
    const c = this._crossCover(this.c.root.position);
    if (!C) return c ? { kind: 'take', c } : null;
    return c ? { kind: 'dash', c } : { kind: 'leave' };
  }
  // In cover: the other covers round the camera's view a dash could go to (marked: main.js), up to COVER.options,
  // nearest the camera's line first (the first is where a press dashes).
  coverOptions(camYaw) {
    const C = this.cover;
    if (!C || C.run || !C.arrived || !this.solids) return [];
    const p = this.c.root.position, out = [];
    // (first, the wall going on past a gap along the same line either side: a window, a doorway, a space between)
    for (const s of [1, -1]) { const g = this._gapCover(camYaw, false, s); if (g) { g.look = 0; out.push(g); } }
    for (const da of [0, -0.3, 0.3, -0.6, 0.6, -0.95, 0.95]) {
      const a = camYaw + da, c = findCover(this.solids, p, Math.sin(a), Math.cos(a), COVER.dash);
      if (!c) continue;
      const dd = c.spot.distanceTo(C.anchor), same = c.n.x * C.n.x + c.n.z * C.n.z > 0.95;
      if (!(dd > 2.5 || (dd > 1.2 && !same))) continue;
      if (out.some((o) => o.spot.distanceTo(c.spot) < 2)) continue;
      c.look = Math.abs(da); out.push(c);
      if (out.length >= COVER.options) break;
    }
    return out;
  }
  // In cover, the wall it's at ending at a gap (a window, a doorway, a space between two walls) and going on again
  // past it along the same line, facing the same way: that wall's spot just past the gap (GAP: the gap no wider
  // than `max` m; the way along it clear at chest height). look: only the side the camera looks along the wall
  // (at least GAP.look); else side `s`.
  _gapCover(camYaw, look, s = 0) {
    const C = this.cover;
    if (!C || C.run || !C.arrived || !this.solids) return null;
    const t = tangentOf(C.n);
    if (look) { const l = Math.sin(camYaw) * t.x + Math.cos(camYaw) * t.z; if (Math.abs(l) < GAP.look) return null; s = Math.sign(l); }
    const e = C.edges[s > 0 ? 'right' : 'left'];
    if (!(e < COVER.sideMax - 0.05)) return null; // (the wall goes on: no edge near)
    const a = C.anchor, at = _gpA;
    for (let d = e + GAP.min; d <= e + GAP.max; d += GAP.step) {
      at.set(a.x + t.x * s * d, a.y, a.z + t.z * s * d);
      const w = snapTo(this.solids, at, C.n);
      if (!w || w.n.x * C.n.x + w.n.z * C.n.z < 0.9) continue;
      // (into it a little, past its end, so the body isn't right at the edge of it)
      const sd = d + GAP.into, sp = new THREE.Vector3(a.x + t.x * s * sd, a.y, a.z + t.z * s * sd);
      const w2 = snapTo(this.solids, sp, C.n) ?? w;
      // (the way there, along the wall at chest height, mustn't be blocked by anything)
      _gpD.set(t.x * s, 0, t.z * s); _gpO.set(a.x + C.n.x * 0.05, a.y + 1.1, a.z + C.n.z * 0.05);
      if (this.solids.ray(_gpO, _gpD, d, 'wall') < d - 0.3) return null;
      return { spot: w2.spot, n: w2.n, top: w2.top, high: w2.top >= COVER.high, dist: w2.spot.distanceTo(this.c.root.position), safe: true, gap: d - e };
    }
    return null;
  }
  // At an edge of the cover it's in (COVER.corner), the camera looking round it: the face beyond the corner (an
  // outside corner: a wall's end, a container's side), { c, via (round the corner's tip, so the run doesn't cut
  // through it) } or null.
  _cornerCover(camYaw) {
    const C = this.cover;
    if (!C || C.run || !C.arrived || !this.solids) return null;
    const t = tangentOf(C.n), look = Math.sin(camYaw) * t.x + Math.cos(camYaw) * t.z;
    if (Math.abs(look) < COVER.cornerLook) return null;
    const s = Math.sign(look), e = C.edges[s > 0 ? 'right' : 'left'];
    if (e > COVER.corner) return null;
    const a = C.anchor, g = COVER.gap, out = e + g + 0.45;
    const from = _xcv.set(a.x + t.x * s * out - C.n.x * (g + 0.5), a.y, a.z + t.z * s * out - C.n.z * (g + 0.5));
    const c = findCover(this.solids, from, -t.x * s, -t.z * s, 1.4);
    if (!c || c.n.x * t.x * s + c.n.z * t.z * s < 0.8) return null;
    const via = new THREE.Vector3(a.x + t.x * s * out + C.n.x * 0.1, a.y, a.z + t.z * s * out + C.n.z * 0.1);
    // (the body must fit round the corner, and the way there and on to the spot be clear: not the map's edge)
    const fit = _cs4.copy(via); this.solids.push(fit, false, true);
    if (fit.distanceTo(via) > 0.12) return null;
    for (const [A, B] of [[a, via], [via, c.spot]]) {
      const d = _cs5.subVectors(B, A).setY(0), l = d.length();
      if (l > 0.05 && this.solids.raycast(_cs4.set(A.x, A.y + 0.9, A.z), d.multiplyScalar(1 / l), l)) return null;
    }
    return { c, via };
  }
  // Into cover c (findCover's): running to it (from cover, a dash).
  _takeCoverAt(c, camYaw) {
    const C = this.cover ?? (this.cover = { wasCrouched: this.crouched, side: 1, pop: 0, off: 0, edges: { left: 0, right: 0 }, edgeT: 0, away: 0, blind: false, shot: new THREE.Vector3(), anchor: new THREE.Vector3() });
    C.run = { to: c.spot, n: c.n, top: c.top, high: c.high, t: 0, stuck: 0, dash: !!C.arrived };
    // Which way along it to face first: the side the camera looks towards.
    const t = tangentOf(c.n);
    C.side = Math.sin(camYaw) * t.x + Math.cos(camYaw) * t.z >= 0 ? 1 : -1;
    C.pop = 0; C.off = 0; C.blind = false;
    // From cover to more cover a few steps along the same wall: the dash clip (player/coverAnim.js dash).
    if (C.arrived && this.c.has('cover_cover_idle')) {
      const p = this.c.root.position, ox = c.spot.x - p.x, oz = c.spot.z - p.z, ct = tangentOf(C.n), al = ox * ct.x + oz * ct.z;
      if (Math.hypot(ox, oz) <= COVER_PLAY.dashMax && Math.abs(ox * C.n.x + oz * C.n.z) < 0.5 && c.n.x * C.n.x + c.n.z * C.n.z > 0.9 && Math.abs(al) > 1) {
        C.side = Math.sign(al);
        const A = C.high ? COVER_ANIM.high : COVER_ANIM.low, q = this._covStart('dash', A.dash, C.side, { dash: true });
        if (q) { C.run.clip = { t: 0, dur: q.dur, x0: p.x, z0: p.z }; C.run.dashClip = true; }
      }
    }
    return true;
  }
  // anim: stepping away with the cover clip for it (player/coverAnim.js leave; from aiming, leaveAim), the body
  // carried along the clip's own way; else (a roll, a jump, lying down...) just out.
  leaveCover(anim = false) {
    const C = this.cover;
    if (!C) return;
    this.cover = null;
    this._coverCool = COVER_AUTO.cool;
    this._covSeq = null;
    if (anim && C.arrived && !C.run && this.c.has('cover_cover_idle')) {
      const A = C.high ? COVER_ANIM.high : COVER_ANIM.low, key = this.input.aim && C.pop > 0.5 ? 'leaveAim' : 'leave';
      const clip = sided(A[key], C.side), P = COVER_PLAY.path[A[key][0]], m = clip.endsWith('_m') ? -1 : 1;
      // (the clip's frame: straight out from the wall; from aiming, turned so that it starts facing as the body does)
      const F = key === 'leaveAim' ? this.facing - (P.yaw[0] * m * Math.PI) / 180 : Math.atan2(C.n.x, C.n.z);
      const u = this.c.cmScale(), c = Math.cos(F), s = Math.sin(F), mx = P.move[0] * m * u, mz = P.move[1] * u;
      this._covStart(key, A[key], C.side, { out: true, F, m, yaw: P.yaw, dx: mx * c + mz * s, dz: -mx * s + mz * c });
      this.facing = F;
      this.crouched = false;
    } else if (!C.run || C.arrived) this.crouched = this.prone ? false : C.wasCrouched && !this._lowRoof() ? true : this._lowRoof();
    this.c.peekTarget = 0;
  }
  // A one-off cover clip (key: COVER_PLAY's; entry: [clip, look]) for side; extra: its own (out: stepping away,
  // carried along { dx, dz } over it; dash: carried to the next cover). Returns what to play now, or null.
  _covStart(key, entry, side, extra = {}, rate = 1) {
    const clip = sided(entry, side);
    if (!this.c.has(clip)) return null;
    const ts = (COVER_PLAY.rate[key] ?? 1) * rate, dur = this.c.clips[clip].duration / ts;
    this._covSeq = { key, clip, t: 0, dur, ts, free: COVER_PLAY.free[key] ?? 0, fade: 0.15, first: true, ...extra };
    return this._covSeq;
  }
  // Behind a low wall, shot at (main.js hurt): ducking right down, unless aiming, shooting or busy. True if it did.
  coverDuck() {
    const C = this.cover, inp = this.input;
    if (!C || C.run || C.high || inp.aim || inp.fire || this.busy || this.reloading || this._covSeq || C.pop > 0.3) return false;
    return !!this._covStart('duck', COVER_ANIM.low.duck, C.side);
  }
  // Stepping away from cover with its clip: the body carried along the clip's way, facing as the clip began (the
  // clip turns it); once far enough in, the stick breaks off it. When it ends the body faces as the clip did.
  _coverOut(dt, amount) {
    const S = this._covSeq, p = this.c.root.position, f = Math.min(1, S.t / S.dur), step = Math.min(dt, Math.max(0, S.dur - S.t)) / S.dur;
    p.x += S.dx * step; p.z += S.dz * step;
    this.solids?.push(p, false, true);
    const g = this.solids?.ground(p.x, p.z, p.y + 0.5);
    if (g !== undefined && g > p.y - 0.4) p.y = g;
    if (f >= 1 || (amount > 0.3 && f >= S.free)) {
      const k = f * 4, i = Math.min(3, Math.floor(k)), y = S.yaw[i] + (S.yaw[i + 1] - S.yaw[i]) * (k - i);
      this.facing = wrap(S.F + (y * S.m * Math.PI) / 180);
      this._covSeq = null;
      // (off into a run, the stick held: the step's own speed carried on, and the run eased in over it: EXIT_BLEND)
      if (amount > 0.3) { const v = Math.hypot(S.dx, S.dz) / Math.max(0.1, S.dur) * EXIT_BLEND.carry; this.vel.x = S.dx / Math.max(1e-3, Math.hypot(S.dx, S.dz)) * v; this.vel.z = S.dz / Math.max(1e-3, Math.hypot(S.dx, S.dz)) * v; this._exitFade = EXIT_BLEND.fade; }
      return null;
    }
    this.facing = S.F;
    this._dirIdx = 0;
    return { moving: false, dirName: 'forward', amount: 0, gait: 'walk' };
  }
  // The clip in cover (player/coverAnim.js), or null for the usual ones (aiming, running to it): a one-off
  // playing (walking up to it, turning, a look round, ducking, a dash, stepping away), else moving along it,
  // shooting without aiming, or still against it (now and then a look round or a shift).
  _coverClip(dt, inp, cov) {
    const c = this.c, S = this._covSeq, C = this.cover;
    if (S) {
      const busyNow = !C?.run && !!(cov?.moving || inp.aim || (C && C.blind && S.key !== 'popShot'));
      if (S.t >= S.dur || (!S.out && !S.dash && busyNow && S.t >= S.dur * S.free)) this._covSeq = null;
      else {
        S.t += dt;
        const first = S.first; S.first = false;
        return { clip: S.clip, ts: S.ts, fade: S.fade, once: true, restart: first };
      }
    }
    if (!C || C.run || !cov || !c.has('cover_cover_idle')) return null;
    const A = C.high ? COVER_ANIM.high : COVER_ANIM.low, gun = !(c.rifleGone || c.holstered || c._rifleHidden);
    const an = C.anim ?? (C.anim = { side: C.side, idleT: COVER_PLAY.fidget[0] });
    if (C.blind === 'over' && !C.high) return { clip: A.blind, ts: 1.15, fade: 0.15 };
    if (C.blind === 'round' && C.high) { const q = this._covStart('popShot', A.popShot, C.blindSide); if (q) return this._coverClip(0, inp, cov); }
    if (inp.aim || C.blind || C.pop > 0.3) return null;
    if (cov.moving) {
      an.side = C.side; an.idleT = Math.max(an.idleT, 2);
      // (high cover, hands free, the stick all the way: the long-stride sneak; played at the body's pace)
      const clip = C.high && !gun && C.push >= COVER_PLAY.strideAt && c.has(sided(A.stride, C.side)) ? sided(A.stride, C.side) : A[(C.side > 0 ? 'left' : 'right') + (gun && C.high ? 'Gun' : '')];
      const v = COVER_PLAY.sneak[clip.replace(/_m$/, '')];
      return { clip, ts: v ? THREE.MathUtils.clamp((C.pace ?? 1) / (v * c.cmScale()), 0.55, 1.4) : 1, fade: 0.2, pace: true };
    }
    if (an.side !== C.side) { const from = an.side; an.side = C.side; if (this._covStart('turn', A.turn, from)) return this._coverClip(0, inp, cov); }
    if ((an.idleT -= dt) <= 0) {
      const [a, b] = COVER_PLAY.fidget; an.idleT = a + Math.random() * (b - a);
      if (C.high ? !gun : true) { const key = C.high ? 'look' : 'fidget'; if (this._covStart(key, A[key], C.side)) return this._coverClip(0, inp, cov); }
    }
    return { clip: sided(gun && C.high ? A.idleGun : A.idle, C.side), ts: 1, fade: 0.25 };
  }
  // In it: arrived at the spot (the body set against the wall, how far it goes on measured).
  _arriveCover(R) {
    const C = this.cover;
    C.run = null; C.arrived = true;
    C.n = { x: R.n.x, z: R.n.z }; C.top = R.top; C.high = R.high;
    C.anchor.copy(R.to);
    if (C.high) this.crouched = this._lowRoof(); // (standing with the back to a high wall: C crouches)
    C.edges = coverSides(this.solids, C.anchor, C.n); C.edgeT = 0;
    // (walked up to it: the clip turning the body round with its back to it; after a dash clip, already there)
    if (!R.entered && !R.dashClip && this.c.has('cover_cover_idle')) {
      const A = C.high ? COVER_ANIM.high : COVER_ANIM.low, gun = !(this.c.rifleGone || this.c.holstered || this.c._rifleHidden);
      const key = C.high && gun ? 'enterGun' : 'enter';
      if (this._covStart(key, A[key], C.side)) this.facing = Math.atan2(C.n.x, C.n.z);
    }
    C.anim = { side: C.side, idleT: COVER_PLAY.fidget[0] };
    // (into high cover at a full run: the back hits the wall; the free hand slaps flat on it)
    const hit = C.high && (R.fastT ?? 0) >= COVER_RUN.hitRun ? Math.min(1, 0.5 + R.fastT) : 0;
    if (hit) this.c.coverHit?.(hit);
    this.onCover?.(hit ? 'impact' : 'arrive', this.c.root.position, { hit, high: C.high, slid: !!R.slide });
  }
  // A frame in cover: running into it, or against it (moving along it, stepping out past an edge or standing up
  // over it to aim). Moves the body; returns { moving, dirName, amount } for the rest of update(), or null if it
  // left cover (pulled away from it, or it ended under the feet).
  _coverMove(dt, camYaw, mx, my, amount) {
    const C = this.cover, root = this.c.root, p = root.position, inp = this.input;
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const l = Math.hypot(mx, my) || 1, wx = (fx * my - fz * mx) / l, wz = (fz * my + fx * mx) / l;
    if (C.run && C.run.slide) {
      // The knee slide into a low wall: carried the rest of the way, slowing (eased out), the body down low and
      // leaning back, turning its back to the wall as it comes to a stop (crouched).
      const R = C.run, S = R.slide;
      S.t = Math.min(S.dur, S.t + dt);
      const f = S.t / S.dur, e = 1 - (1 - f) * (1 - f);
      p.x = S.x0 + (R.to.x - S.x0) * e; p.z = S.z0 + (R.to.z - S.z0) * e;
      this.solids.push(p, false, true);
      const g = this.solids.ground(p.x, p.z, p.y + 0.5);
      if (g > p.y - 0.3) p.y = g;
      this.crouched = true;
      if (f > 0.45) this.facing = dampAngle(this.facing, Math.atan2(R.n.x, R.n.z), 14, dt);
      this.c.slideTarget = f < 0.75 ? 1 : 0; this.c.lowRunTarget = 1 - f;
      if (f >= 1) { R.to.set(p.x, p.y, p.z); R.entered = true; this._arriveCover(R); }
      else { this._dirIdx = 0; return { moving: false, dirName: 'forward', amount: 0, gait: 'walk' }; }
    }
    if (C.run && C.run.clip) {
      // The last steps to it, or a short dash along it, with the clip for them (player/coverAnim.js): carried
      // the rest of the way over the clip, facing straight out from where it ends up (the clip turns the body).
      const R = C.run, K = R.clip;
      K.t = Math.min(K.dur, K.t + dt);
      const f = K.t / K.dur, e = f * f * (3 - 2 * f), k = R.dash ? e : f;
      p.x = K.x0 + (R.to.x - K.x0) * k; p.z = K.z0 + (R.to.z - K.z0) * k;
      this.solids.push(p, false, true);
      const g = this.solids.ground(p.x, p.z, p.y + 0.5);
      if (g > p.y - 0.3) p.y = g;
      this.facing = dampAngle(this.facing, Math.atan2(R.n.x, R.n.z), 20, dt);
      if (f >= 1) { R.to.set(p.x, p.y, p.z); this._arriveCover(R); }
      else { this._dirIdx = 0; return { moving: false, dirName: 'forward', amount: 0, gait: 'walk' }; }
    }
    if (C.run) {
      // Running to it: straight there, at a run, facing the way; the stick pulled back stops it.
      const R = C.run;
      if (R.via && Math.hypot(R.via.x - p.x, R.via.z - p.z) < 0.15) R.via = null; // (round the corner: past it)
      const goal = R.via ?? R.to, dx = goal.x - p.x, dz = goal.z - p.z, d = R.via ? Math.hypot(dx, dz) + R.via.distanceTo(R.to) : Math.hypot(dx, dz);
      R.t += dt;
      // (running low: right down for a low wall or a dash, half way for a high one; eased in)
      this.c.lowRunTarget = (R.high && !R.dash ? COVER_RUN.lowHigh : COVER_RUN.low) * Math.min(1, R.t / COVER_RUN.ramp);
      if ((R.sp ?? 0) >= SPEED.run * 0.9) R.fastT = (R.fastT ?? 0) + dt;
      // (a low wall coming up fast after a run at it: down into a knee slide the rest of the way)
      if (!R.high && (R.t > COVER_RUN.slideRun || R.dash) && (R.sp ?? 0) >= COVER_RUN.slideSpeed && d <= COVER_RUN.slideAt && d >= COVER_RUN.slideMin) {
        R.slide = { t: 0, dur: COVER_RUN.slideLen, x0: p.x, z0: p.z };
        this.onCover?.('slide', p, { speed: R.sp });
        return this._coverMove(dt, camYaw, mx, my, amount);
      }
      // (near enough: the last steps with the clip for them, turning the back to it; quicker coming in fast)
      if (!R.dash && this.c.has('cover_cover_idle')) {
        const A = R.high ? COVER_ANIM.high : COVER_ANIM.low, gun = !(this.c.rifleGone || this.c.holstered || this.c._rifleHidden);
        const key = R.high && gun ? 'enterGun' : 'enter', P = COVER_PLAY.path[A[key][0]];
        const fast = THREE.MathUtils.clamp(((R.sp ?? 0) - SPEED.walk) / (SPEED.run - SPEED.walk), 0, 1);
        if (d <= Math.hypot(P.move[0], P.move[1]) * this.c.cmScale() * (1 + 0.15 * fast)) {
          const q = this._covStart(key, A[key], C.side, {}, 1 + (COVER_RUN.turnFast - 1) * fast);
          if (q) { R.clip = { t: 0, dur: q.dur, x0: p.x, z0: p.z }; R.entered = true; q.fade = 0.12; this.crouched = false; this.facing = Math.atan2(R.n.x, R.n.z); return this._coverMove(dt, camYaw, mx, my, amount); }
        }
      }
      if (amount > 0.3 && wx * dx + wz * dz < -0.5 * d) {
        // (pulled back: a skid to a stop, the knees giving, then free to go the other way)
        const v = (R.sp ?? 0) * COVER_RUN.skidCarry;
        if (v > 1 && d > 0.01) { this._skid = { x: dx / d * v, z: dz / d * v, t: COVER_RUN.skid, dur: COVER_RUN.skid, cover: true }; this.c.land?.(Math.min(0.6, v * 0.2), true); this.onCover?.('skid', p, { speed: R.sp }); }
        this.leaveCover(); return null;
      }
      if (d < 0.06) { this._arriveCover(R); }
      else {
        const sp = Math.min(d / dt, SPEED.run);
        R.sp = sp;
        // (a dash between covers: a glance across the open, the way the shots would come from)
        if (R.dash) {
          const g = this.c.glanceDir ?? (this.c.glanceDir = new THREE.Vector3());
          if (this.underFire) g.set(this.threat.at.x - p.x, 0, this.threat.at.z - p.z).normalize(); else g.set(-R.n.x, 0, -R.n.z);
        }
        const x0 = p.x, z0 = p.z;
        const dl = Math.hypot(dx, dz) || 1;
        p.x += dx / dl * sp * dt; p.z += dz / dl * sp * dt;
        this.solids.push(p, false, true);
        const got = Math.hypot(p.x - x0, p.z - z0);
        R.stuck = got < sp * dt * 0.3 ? R.stuck + dt : 0;
        // Held off a little by what it's against (a container's ribs, a bumpy rock): there, as near as it goes.
        if (R.stuck > 0.1 && d < COVER.near) { R.to.set(p.x, p.y, p.z); this._arriveCover(R); }
        else if (R.stuck > 0.25 || R.t > 4) { this.leaveCover(); return null; } // (something in the way)
        const g = this.solids.ground(p.x, p.z, p.y + 0.5);
        if (g > p.y - 0.3) p.y = g;
        if (C.run) {
          this.facing = dampAngle(this.facing, Math.atan2(dx, dz), 16, dt);
          this.crouched = false;
          this._dirIdx = 0;
          return { moving: true, dirName: 'forward', amount: 1, gait: 'run' };
        }
      }
    }
    const n = C.n, t = tangentOf(n);
    const along = amount > 0 ? wx * t.x + wz * t.z : 0, away = amount > 0 ? wx * n.x + wz * n.z : 0;
    // Pulled straight back from it a moment: out of cover.
    if (away > COVER.leaveAway && Math.abs(along) < COVER.leaveAlong) { if ((C.away += dt) > COVER.leaveFor) { this.leaveCover(true); return null; } } else C.away = 0;
    // How far the wall goes on each side (now and then, and after a move).
    if ((C.edgeT -= dt) <= 0) { C.edges = coverSides(this.solids, C.anchor, n); C.edgeT = 0.2; }
    // Aiming: over a low wall, stand up; at high cover near an edge, step out past it (the way it last moved if
    // that edge is near, else the other); in the middle of a high wall, aim from where it stands.
    // Shooting is aiming too (COVER.fireOut): up over it or out past the edge, a clear line to shoot down (the shots
    // held till the body's out: popClear).
    const firing = !!inp.fire && COVER.fireOut && !this.c.rifleGone && !this.c.holstered;
    const aiming = !!(inp.aim || firing) && !this.reloading && !this.busy && !this.healing && !this._toss;
    let stepTo = 0;
    // (the side out of it: the one the crosshair is towards, looking along the wall; else the way it last moved)
    const camAl = fx * t.x + fz * t.z, lookSide = Math.abs(camAl) > COVER.sideLook ? Math.sign(camAl) : C.side;
    const sideKey = (s) => (s > 0 ? 'right' : 'left');
    if (aiming && C.high) {
      if (C.edges[sideKey(lookSide)] <= COVER.edgeOut) { C.side = lookSide; stepTo = C.side; }
      else if (C.edges[sideKey(-lookSide)] <= COVER.edgeOut) { C.side = -lookSide; stepTo = C.side; }
    } else if (aiming && Math.abs(camAl) > COVER.lowSide && C.edges[sideKey(lookSide)] <= COVER.edgeOut) { C.side = lookSide; stepTo = C.side; } // (a low wall, aimed along it: out round its edge)
    const popWant = aiming && (!C.high || stepTo) ? 1 : 0;
    C.pop = THREE.MathUtils.damp(C.pop, popWant, popWant ? 20 : 10, dt);
    const offWant = stepTo ? C.edges[stepTo > 0 ? 'right' : 'left'] + COVER.stepOut : 0;
    C.off = THREE.MathUtils.damp(C.off, offWant, offWant ? 18 : 9, dt);
    // (out far enough to shoot clear of it: stood up over a low wall, or stepped most of the way past the edge)
    C.popClear = !popWant || (C.pop > COVER.clearPop && (!offWant || C.off > offWant * COVER.clearPop));
    // Moving along it, not while stepped out: the wall must go on past the body (an edge stops it).
    let moving = false, dirName = 'forward';
    if (Math.abs(along) > 0.3 && C.pop < 0.5) {
      const s = Math.sign(along);
      C.side = s;
      const pace = (C.high && !this.crouched ? SPEED.walk : SPEED.crouch) * COVER.pace * Math.min(1, Math.abs(along) * 1.2), step = pace * dt;
      C.pace = pace; C.push = Math.abs(along);
      _cv.set(C.anchor.x + t.x * s * (step + COVER.ahead), C.anchor.y, C.anchor.z + t.z * s * (step + COVER.ahead));
      if (snapTo(this.solids, _cv, n, true)) {
        _cv.set(C.anchor.x + t.x * s * step, C.anchor.y, C.anchor.z + t.z * s * step);
        const sn = snapTo(this.solids, _cv, n);
        if (sn) {
          C.anchor.copy(sn.spot);
          // (round a gentle bend: the normal follows the wall)
          const k = 1 - Math.exp(-10 * dt), nx = n.x + (sn.n.x - n.x) * k, nz = n.z + (sn.n.z - n.z) * k, nl = Math.hypot(nx, nz) || 1;
          const wasHigh = C.high;
          C.n = { x: nx / nl, z: nz / nl }; C.top = sn.top; C.high = sn.top >= COVER.high;
          if (C.high && !wasHigh) this.crouched = this._lowRoof(); // (from a low wall on along a high one: up)
          C.edgeT = Math.min(C.edgeT, 0.05);
          moving = true;
        }
      }
    }
    // Where the body is: against the wall, stepped out along it (pushed off anything in the way).
    const t2 = tangentOf(C.n), ox = t2.x * C.side * C.off, oz = t2.z * C.side * C.off;
    p.x = C.anchor.x + ox; p.z = C.anchor.z + oz;
    this.solids.push(p, this.crouched, true, this.coarse); // (coarse: a far soldier's cheaper push, set by ai/enemy.js)
    const g = this.solids.ground(p.x, p.z, C.anchor.y + 0.5);
    p.y = Math.abs(g - C.anchor.y) < 0.4 ? g : C.anchor.y;
    // Crouched behind a low wall (standing up over it to aim).
    if (!C.high) this.crouched = C.pop < 0.5;
    // Which way it faces: aiming (or shooting blind), the camera's way; else a low wall in front (crouched, facing
    // it), a high one at its back (facing out from it); turned a little towards the way along it, the head looking.
    const blind = !!inp.fire && !aiming && C.pop < 0.3;
    // (with the cover clips: the body faces straight out from the wall, a low one too, and the clip turns it; the
    // pop up over a low wall to shoot faces the way the camera looks, a little to its left (the clip turns right as
    // it comes up); the shots round a high wall's edge are the clip's own turn out)
    const clips = this.c.has('cover_cover_idle'), out = Math.atan2(C.n.x, C.n.z);
    let want;
    if (clips && blind && C.high) want = out;
    else if (clips && blind) want = camYaw + COVER_PLAY.blindTurn;
    else if (aiming || blind || this._toss) want = camYaw;
    else if (clips) want = out;
    else if (!C.high) want = Math.atan2(-C.n.x, -C.n.z);
    else want = out + (moving ? 0 : COVER.turn * C.side); // (+yaw turns left: facing out, the way along it, t, is to the left)
    this.facing = dampAngle(this.facing, want, aiming || blind ? 18 : 10, dt);
    // Still against it, the camera looking the other way along it a moment: the body turns to look that way.
    const camAlong = fx * t2.x + fz * t2.z;
    if (clips && !moving && !aiming && !blind && C.pop < 0.3 && Math.abs(camAlong) > COVER_PLAY.flip && Math.sign(camAlong) !== C.side) {
      if ((C.flipT = (C.flipT ?? 0) + dt) > 0.35) { C.side = -C.side; C.flipT = 0; }
    } else C.flipT = 0;
    // Shooting from behind it without aiming: out over its top (a low wall), or round the edge near it (a high
    // one; in the middle of a high wall over the top if it isn't too tall, else nowhere: shots go into the wall).
    C.blind = false;
    if (blind) {
      const near = C.edges[C.side > 0 ? 'right' : 'left'] <= 0.7 ? C.side : C.edges[C.side > 0 ? 'left' : 'right'] <= 0.7 ? -C.side : 0;
      if (!C.high || (!near && C.top < COVER.blindTop)) {
        C.shot.set(C.anchor.x - C.n.x * (COVER.gap - 0.05), C.anchor.y + C.top + 0.12, C.anchor.z - C.n.z * (COVER.gap - 0.05));
        C.blind = 'over';
      } else if (near) {
        const e = C.edges[near > 0 ? 'right' : 'left'] + 0.18;
        C.shot.set(C.anchor.x + t2.x * near * e - C.n.x * 0.05, C.anchor.y + 1.35, C.anchor.z + t2.z * near * e - C.n.z * 0.05);
        C.blind = 'round'; C.blindSide = near;
      }
    }
    if (moving) {
      const ang = wrap(Math.atan2(t2.x * C.side, t2.z * C.side) - this.facing);
      this._dirIdx = pickDir(this._dirIdx ?? null, ang);
      dirName = DIRS[this._dirIdx];
      if (dirName.startsWith('forward')) dirName = 'forward';
    } else this._dirIdx = null;
    return { moving, dirName, amount: moving ? 1 : 0, gait: this.crouched ? 'crouch' : 'walk' };
  }
  // The lean in cover (Character.peekTarget, -1 left .. 1 right as the body faces): stepped out or shooting blind
  // round an edge, leaning out past it.
  _coverLean() {
    const C = this.cover;
    if (!C || C.run) return 0;
    const s = C.blind === 'round' ? C.blindSide : C.off > 0.15 ? C.side : 0;
    if (!s) return 0;
    const t = tangentOf(C.n), rx = -Math.cos(this.facing), rz = Math.sin(this.facing); // (the body's right)
    return Math.sign((t.x * rx + t.z * rz) * s) * (C.blind ? 1 : 0.55);
  }

  // On a flight of stairs the body rises (or sinks) along a smooth ramp, not a step at a time: the floor averaged
  // over STAIR_RAMP.reach m before and behind the feet along the way it faces (n samples), kept within `hold` m of
  // the step under the feet and eased at `ease`. Snapping onto each step jerked the body up 0.2 m in one frame
  // while the climb clip's hips went on down, so the body bobbed at every step. g: the floor under the feet.
  _stairRamp(g, dt) {
    const p = this.c.root.position, R = STAIR_RAMP, fx = Math.sin(this.facing), fz = Math.cos(this.facing);
    let sum = 0;
    for (let i = 0; i < R.n; i++) { const t = (i / (R.n - 1) * 2 - 1) * R.reach; sum += this.solids.ground(p.x + fx * t, p.z + fz * t, p.y); }
    const want = THREE.MathUtils.clamp(sum / R.n, g - R.hold, g + R.hold);
    return THREE.MathUtils.clamp(p.y + (want - p.y) * (1 - Math.exp(-R.ease * dt)), g - R.hold, g + R.hold);
  }

  // On stairs, going forward at `speed` (m/s, 0 standing): { on: 'up' | 'down' | null, climb (m/s up or down) }.
  // The floor ahead looked at (STAIR_LOOK): two steps up (or down) within reach, each no more than a step, is a
  // flight of stairs; a single kerb or a drop off an edge isn't. Held on a moment (STAIR_LOOK.hold) so a landing
  // half way or the top step doesn't flick it off and on.
  _stairs(dt, speed) {
    const w = this.solids, L = STAIR_LOOK, p = this.c.root.position;
    let on = null, slope = 0;
    if (w && speed > 0) {
      const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
      const a = w.groundAt(p.x + fx * L.near, p.z + fz * L.near, p.y + L.step) - p.y;
      const b = w.groundAt(p.x + fx * L.far, p.z + fz * L.far, p.y + a + L.step) - p.y - a;
      if (a > L.min && b > L.min && a < L.step && b < L.step) on = 'up';
      else if (a < -L.min && b < -L.min && a > -L.step && b > -L.step) on = 'down';
      slope = Math.abs(a + b) / L.far;
    }
    if (on) { this._stairOn = on; this._stairT = L.hold; this._stairSlope = slope; }
    else if ((this._stairT = (this._stairT ?? 0) - dt) <= 0 || speed <= 0) this._stairOn = null;
    return { on: this._stairOn ?? null, climb: speed * (this._stairSlope ?? 0) };
  }

  // ---- prone ------------------------------------------------------------------------------------
  // Lie down: from standing or crouching, through the crouch-to-prone clip.
  _goProne() {
    if (!can(this, 'prone') || this.reloading || this.healing) return false; // (bodyState.js ENTER.prone)
    this.crouched = false;
    this.prone = true;
    this._proneIdle = 0;
    this._oneShot('crouch_to_prone', 0.3, 1.3);
    this.onProne?.(true);
    return true;
  }

  // Get up (into a crouch, or all the way up): the same clip backwards.
  _getUp(crouch) {
    if (!this.prone || this.busy || this.reloading || this.dead) return false;
    this.busy = 'prone_up';
    this.c.play('crouch_to_prone', { fade: 0.2, once: true, timeScale: 1.5, reverse: true, restart: true, onDone: () => {
      this.busy = null;
      this.prone = false;
      this.c.prone = false;
      this.crouched = crouch;
    } });
    this.onProne?.(false);
    return true;
  }

  // Lying down: turn the body and crawl. Returns { crawl: 1 forwards / -1 backwards / 0, turn: 1 left / -1 right / 0 }.
  // Still, the body turns to where you look only once you look well away (or aim or shoot), slowly, as
  // you'd shuffle round on your elbows; crawling, it turns into the way you go (backwards: it crawls back).
  _proneMove(dt, camYaw, amount, mx, my) {
    const inp = this.input, root = this.c.root;
    const aimYaw = camYaw - (this.c.proneAimOffset || 0); // facing that puts the rifle on the crosshair
    const still = inp.aim || inp.fire || this.reloading || this.busy || this.healing || this._toss;
    let want = this.facing, crawl = 0;
    if (amount > 0 && !still) {
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw), wx = fx * my - fz * mx, wz = fz * my + fx * mx;
      const moveYaw = Math.atan2(wx, wz);
      crawl = Math.abs(wrap(moveYaw - camYaw)) > 1.9 ? -1 : 1;
      want = crawl > 0 ? moveYaw : moveYaw + Math.PI;
      this._turning = false;
    } else {
      const d = wrap(aimYaw - this.facing);
      if (inp.aim || inp.fire || this._toss || Math.abs(d) > 0.6) this._turning = true;
      else if (Math.abs(d) < 0.04) this._turning = false;
      if (this._turning && !this.reloading && this.busy !== 'prone_up') want = aimYaw;
    }
    const dd = wrap(want - this.facing), step = THREE.MathUtils.clamp(dd, -PRONE.turnRate * dt, PRONE.turnRate * dt);
    this.facing += step;
    // Crawl only once lined up with the way you go (pivot first).
    if (crawl && Math.abs(dd) < 0.5) {
      const v = crawl * PRONE.crawl * (this.healing ? 0.5 : 1) * dt;
      root.position.x = THREE.MathUtils.clamp(root.position.x + Math.sin(this.facing) * v, this.box.x0, this.box.x1);
      root.position.z = THREE.MathUtils.clamp(root.position.z + Math.cos(this.facing) * v, this.box.z0, this.box.z1);
      this.solids?.push(root.position, true, true);
    } else crawl = 0;
    return { crawl, turn: !crawl && Math.abs(dd) > 0.02 ? Math.sign(dd) : 0 };
  }

  // Lying down: which clip.
  _proneAnim(dt, crawl, turn, shooting, aim, semi) {
    const c = this.c;
    if (this.reloading === 'prone_reloading') { this.state = 'prone_reloading'; return; }
    let clip = 'prone_idle', ts = 1;
    if (crawl) { clip = 'prone_forward'; ts = crawl * (PRONE.crawl / PRONE.clipCrawl); }
    else if (turn) clip = turn > 0 ? 'prone_left_turn' : 'prone_right_turn';
    else if (shooting || this._lastShot < 0.35) clip = semi ? 'prone_firing_rifle_2' : 'prone_firing_rifle';
    // A look round now and then while lying still, not aiming.
    if (clip === 'prone_idle' && !aim) {
      this._proneIdle += dt;
      if (this._proneIdle > PRONE.lookEvery) this._proneIdle = -(c.clips.prone_lookaround_left_turn?.duration ?? 1);
      if (this._proneIdle < 0) clip = 'prone_lookaround_left_turn';
    } else this._proneIdle = 0;
    if (clip !== c.currentName) c.play(clip, { fade: 0.25, timeScale: ts });
    else c.actions[clip].timeScale = ts;
    this.state = this.reloading ? this.reloading : clip;
  }

  // Pull out a grenade (returns false if the player can't right now).
  // A melee strike (player/melee.js): o { kind 'butt' | 'punch', fin (the finisher), lx, lz (the lunge's way,
  // unit), dist (m), face (the way to turn, or null) }. Not lying down, rolling, climbing, busy or in the air.
  startMelee(o) {
    if (this.dead || this.sky || this.move || this.busy || this.reloading || this.healing || this.prone || this.dodge || !this.grounded) return false;
    if (this.melee && this.melee.t < this.melee.T.dur - this.melee.T.recover * 0.5) return false; // (chained: from halfway through the recovery)
    if (this.cover) this.leaveCover();
    this._skid = null;
    this.melee = { t: 0, T: meleeTimes(o.fin), kind: o.kind, fin: !!o.fin, lx: o.lx ?? 0, lz: o.lz ?? 0, dist: o.dist ?? 0, face: o.face ?? null, hit: false, target: o.target ?? null, behind: !!o.behind };
    return true;
  }

  startGrenade() {
    if (!this.grounded || this.busy || this.melee || this.reloading || this.healing || this.dead) return false;
    // Lying down: thrown from the ground. Running (or sprinting) forwards: thrown on the run.
    const onRun = !this.prone && !this.crouched && this._moving && this._dir === 'forward' && (this._gait === 'run' || this._gait === 'sprint') && this.c.has('run_throw_grenade');
    const clip = this.prone && this.c.has('prone_throw_grenade') ? 'prone_throw_grenade' : onRun ? 'run_throw_grenade' : 'toss_grenade';
    if (!this.prone) this.crouched = false;
    this._toss = { clip, grabbed: false, released: false };
    // Hand the rifle to the left hand now, while both hands are still on it.
    this.onGrenadeStart?.();
    const rate = onRun ? TOSS_RATE.run : clip === 'prone_throw_grenade' ? TOSS_RATE.prone : TOSS_RATE.stand;
    this._oneShot(clip, 0.12, rate, () => { this._toss = null; this.onGrenadeEnd?.(); });
    if (onRun) this.c.actions[clip].time = RUN_TOSS.start;
    else if (clip === 'toss_grenade') this.c.actions[clip].time = TOSS_RATE.from;
    return true;
  }

  // Start putting on a bandage (takes `dur` seconds; you can walk slowly).
  startHeal(dur) {
    if (this.dead || this.busy || this.reloading || this.healing || !this.grounded) return false;
    this.healing = { t: 0, dur };
    return true;
  }

  cancelHeal() {
    if (!this.healing) return;
    this.healing = null;
    this.onHealCancel?.();
  }

  // Put the grenade away without throwing; the rifle goes back in both hands.
  cancelGrenade() {
    if (!this._toss || this._toss.released) return false;
    this.c.actions[this._toss.clip].paused = false;
    this.c._onFinished = null;
    this._toss = null;
    this.busy = null;
    this.input.grenadeHeld = false;
    this.onGrenadeEnd?.();
    return true;
  }

  _oneShot(name, fade, timeScale, done) {
    this.busy = name;
    this.c.play(name, {
      fade, once: true, timeScale, restart: true,
      onDone: () => { this.busy = null; done?.(); },
    });
  }

  // Abandon any one-shot (e.g. leaving play mode mid-throw).
  cancel() {
    if (this._toss) { this.c.actions[this._toss.clip].paused = false; this._toss = null; this.onGrenadeEnd?.(); }
    this.busy = null;
    this.reloading = null;
    this.cancelHeal();
    this.c.stopUpper();
  }

  // Killed (e.g. a grenade going off in the hand): fall down and stay down.
  die(clip = 'death_from_the_front', from = null, power = 1) {
    if (this.dead) return;
    this._endSlide();
    const wasProne = this.prone;
    // Going at a run: the body carries on a little the way it went as it falls (DEATH_SLIDE), and falls forwards.
    const v = this.vel, sp = Math.hypot(v.x, v.z); // (the body's own velocity: right for far soldiers too)
    this._deadV = !wasProne && sp > DEATH_SLIDE.min ? { x: v.x, z: v.z } : null;
    if (sp > DEATH_SLIDE.forward && !wasProne) {
      const fwd = (v.x * Math.sin(this.c.root.rotation.y) + v.z * Math.cos(this.c.root.rotation.y)) / sp;
      if (fwd > 0.5) clip = 'death_from_the_back'; // (the clip that falls forwards)
    }
    this.cancel();
    this.dead = true;
    if (this.sky) { this.sky = null; this.c.skyPose = 0; this.onSky?.('dead'); }
    this.crouched = false;
    this.prone = false;
    this.c.prone = false;
    this.vy = 0;
    this.busy = 'dead';
    Object.assign(this.c.aimTarget, { yaw: 0, pitch: 0, ik: 0, head: 0 });
    this.c.stanceTarget = 0;
    this.c.leanTarget = 0;
    this.c.peekTarget = 0;
    // Limp: the body falls as a body does (character.js startRagdoll; the clip below only if it can't)
    const shotK = this._shotK ?? 1; this._shotK = null; // (how hard the killing shot pushes: main.js KILL_MOMENT.push)
    if (this.c.startRagdoll({ from, power, shotK, back: clip === 'death_from_the_back', vel: this._deadV ? new THREE.Vector3(this._deadV.x, 0, this._deadV.z) : undefined })) { this._deadV = null; this.c.play(this.c.has(clip) ? clip : 'death_from_the_back', { fade: 0.15, once: true }); return; }
    // Lying down already: it doesn't get up to fall: it stays down and goes limp (character.js deadProne).
    if (wasProne && this.c.has('prone_idle')) {
      this.c.prone = true; this.c.deadProne = true;
      this.c.play('prone_idle', { fade: 0.3, timeScale: 0 });
      return;
    }
    this.c.play(this.c.has(clip) ? clip : 'death_from_the_back', { fade: 0.15, once: true });
  }

  revive() {
    this.dead = false;
    this.stamina = 1; this.sprintOut = this._sprintAgain = false; // (the sprint's bar full again)
    this.c.stopRagdoll?.();
    this._deadV = null;
    if (this.c.deadProne) { this.c.deadProne = false; this.c.prone = false; }
    if (this.sky) { this.sky = null; this.c.skyPose = 0; this.onSky?.('off'); }
    this.busy = null;
    this.state = 'idle';
    this.c.play('idle', { fade: 0.3 });
  }
}
