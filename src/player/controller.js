// Turns player input into movement + the right animation.
//
// Input (filled by keyboard/mouse or touch each frame):
//   moveX, moveY  -1..1 (right, forward; relative to the camera)
//   walk, aim, fire  (held)
//   jump, crouch, prone, reload, grenade  (one-press triggers, cleared after use)
//   peek  -1 / 0 / 1 (lean left / upright / right)
import * as THREE from 'three';
import { PRONE, PRONE_TOSS } from './prone.js';
import { ROLL_CLIP, LAND_ROLL, rollAlong, rollContacts, rollClipLen, rollClipTime } from './roll.js';
import { WALL_CLIMB, wallClimbFrom } from './climbclip.js';
import { DIRS, SPEED, PACE, AIM_STRAFE, pickGait, pickDir, locomotionClip } from './locomotion.js';
import { COVER, findCover, snapTo, coverSides, tangentOf, seekCover } from './cover.js';
// In cover, the wall going on past a gap (controller _gapCover): looked for from `min` m past the edge to `max`
// (every `step`), the spot `into` m past the gap; the camera looking along the wall at least `look` to pick it.
const GAP = { min: 0.35, max: 5, step: 0.2, into: 0.6, look: 0.35 };
const _gpA = new THREE.Vector3(), _gpD = new THREE.Vector3(), _gpO = new THREE.Vector3();
import { COVER_ANIM, COVER_PLAY, sided } from './coverAnim.js';
import { TURN, pickTurn, turnAt } from './turnStep.js';
import { swingStep, swingAngle, swingArc } from '../world/ropeSwing.js';
import { GRAPPLE, ROPE_NET } from '../net/grapple.js';


// Moving forward at an angle (up to 45° either side), the legs and hips turn into the way you go
// and the chest twists back to where you look (see Character.hipTwist).
const TWIST_MAX = Math.PI / 4;
const GRAVITY = 18;
const JUMP_SPEED = 7.6; // m/s up: about 1.6 m high, 0.84 s in the air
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
  mantle: { f: [rollClipLen('mantle'), 1.9] }, // (up over an edge, rolling on onto the top: _startMantleRoll; shorter with less room)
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
const SWING_CLIP = 'rope_swing'; // (on the grappling rope)
// A zip-line (none on the map now): the jump up to it (s), gathering speed down it at `acc` up to `max` m/s,
// braking at `brake` to come in at `min` m/s.
const ZIP = { grab: 0.3, acc: 7, max: 12, brake: 6, min: 2.5 };
// The grappling rope's swing (world/ropeSwing.js, net/grapple.js GRAPPLE; _startRope, _updateRope): hands this far
// above the feet. The stick pumps the swing: along the way it goes at `pump` m/s² (to `start` from still), steering
// across it at `steer`, less past `maxAngle` (rad) out; `drag` (/s). Letting go: up by `hop` m/s (less going down),
// the swing's own speed carried on; faster than `rollSpeed` m/s it lands in a roll. Dropping onto a floor more than
// `land` m over the swing's bottom stands on it. The body hangs from the hands its own way (straight down at first),
// coming round to lie along the rope at `follow` /s: it lags the swing.
const ROPE = { hands: 2.05, follow: 5, pump: 3.0, start: 2.0, steer: 0.9, maxAngle: 1.15, drag: 0.04, hop: 0.8, land: 0.8, rollSpeed: 4.5 };
// Playing the rope (_updateRope; the game sets input.reel and autoPump): the rope reeled in or out at `reel` m/s
// (input.reel -1 in .. 1 out), no shorter than GRAPPLE.minRope, no longer than the feet clearing the ground allows.
// The release window (move.sweet): past the bottom on the way up, out ahead of the hook, faster than `sweet` m/s.
// A wall ahead within `brace` m of the chest as it swings at it: the legs come up to meet it (move.brace 0..1),
// and hitting it so braced pushes off it at `kick` m/s. Aim assist (grappleTarget's assist, on a touch screen):
// rays round the aim `assist` rad out, two rings of eight.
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
export const COVER_AUTO = { snapReach: 1.1, snapDot: 0.45, snapHold: 0.12, threatFor: 3.5, seek: 12, every: 0.25, still: 0.45, full: 9, cool: 0.8 };
const ROPE_PLAY = { reel: 3.2, sweet: 4, brace: 1.6, kick: 1.6, assist: [0.035, 0.075] };
// A real rope (ROPE_REAL): its length kept once it bites (taken in at most `give` m by itself, for the feet to clear
// the ground: more only by hand, input.reel); the swing driven by the speed it's taken at and by gravity, the pump
// a person adds only `pump` of what it was; the stick bends it round at `steer` (left and right, live). Hitting a
// wall with the feet up to it: planted and pushed off (`push` m/s out, `lift` up). Off the rope, a landing rolls
// only faster than `roll` m/s or from higher than `fall` m; slower, it lands on its feet and goes on.
// The rope round a corner (_ropeWrap): its new bend `out` m off the face, kept at least `min` m of rope from the
// hands, `skin` m clear of the ends when looking for walls on it, at most `most` bends.
const ROPE_WRAP = { out: 0.08, min: 1, skin: 0.25, most: 3 };
const ROPE_GROUND = { from: 3, clear: 0.12 }; // (arcTouchesGround: points skipped at the take-off; m the feet must clear)
export const ROPE_REAL = { give: 1, pump: 0.4, steer: 1.6, push: 4.2, lift: 2.2, roll: 5, fall: 2.5 };
// Firing the launcher (grapple): the arm up and on the anchor for `aim` s (less in the air), then it fires; turning
// to the anchor at `turn` /s; the knees' dip before the leap
// (Character.land), and the hands met on the rope `lift` m higher than standing (the arms reaching up).
// The hook's targets round the aim (grappleScan): rays at these angles (degrees) off it, across (yaw) and up
// (pitch); a wall's face hit less than `edgeUp` m under its top taken up to its edge; scored best at `near`..`far` m,
// an edge `edge` better, an underside `under`, the last best `stick`, a swing walls get in the way of `blocked`
// worse; `keep` kept, at least `apart` m apart; a swing on less than `goodRope` m of rope is only 'ok'.
export const HOOK_SCAN = { yaw: [-5, 0, 5, -12, 12, -20, 20, -28, 28], pitch: [-6, 1, 8, 15, 21], edgeUp: 1.6, near: 7, far: 18, edge: 0.3, under: 0.12, stick: 0.25, blocked: 0.6, keep: 3, apart: 2.5, goodRope: 3.5, curve: 0.2, longest: 12, rope: 9, span: 14 };
// (short swings only: no hook further than `longest` m, no rope longer than `rope` m, no swing reaching more than `span` m
// off from where it starts; every swing it can make is a curve, left or right, when there's room for one)
// A swing played for you (a tap on the hook: _updateRope): pumped at `pump` of a full push; let go once the throw
// is `past` m off its best, if that was at least `least` m (else swung again), or anyway after `most` s.
// A curve along a wall (a hook with a wall under it and room to swing along it): set off at `curveKick` m/s along
// it and `curveOut` out from it, pushed out at `curvePush` m/s² while nearer its plane than `curveRoom` m.
// Up a wall (a hook with a wall under it: pull): the rope in at `pull` m/s; within `near` m of the shortest rope, a
// vault: [forward, up] m/s.
// How far (m, along the ground) a body let go at horizontal speed hs and vertical vy (m/s), h m over the floor,
// flies before it comes down.
export const throwLength = (hs, vy, h, g = 9.8) => hs * (vy + Math.sqrt(vy * vy + 2 * g * h)) / g;
export const AUTO_SWING = { pump: 0.85, past: 0.05, least: 5, most: 6, pull: 7, near: 0.4, vault: [2.6, 8.2], fast: 7, curveKick: 3.5, curveOut: 1.2, curveRoom: 1.2, curvePush: 3, curveLeast: 1, curveLet: 0.45, curveTries: [[1.2, 3.5], [2.5, 3.5], [2.5, 5], [4, 5]] };
// Shooting on the rope with the free (left) hand (_ropeShoot): the arm out at `in` /s (back at `out`), shots once
// it's `ready` of the way up; put away `keep` s after the last aim or shot. Wilder than standing (main.js: LEDGE.spread).
const ROPE_SHOOT = { in: 6, out: 4, ready: 0.75, keep: 0.8 };
const GRAP = { aim: 0.24, turn: 12, dip: 0.7, lift: 0.35 };
// Killed going faster than `min` m/s: it slides on, slowing by `slow` /s (a sprint: about 2 m); faster than
// `forward` going forwards, it falls forwards.
const DEATH_SLIDE = { min: 1.2, slow: 3.5, forward: 3 };
const BACKPEDAL = 0.72; // running backwards (and backwards at a slant): this share of the run's speed
const ASCEND = { hands: 2.05, back: 0.24, up: 7.5, acc: 16, down: 6, grab: 0.22, off: 0.55, onto: 0.45, again: 1.5, pull: 0.24 };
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
// Up over an edge with room on top: at the end of the knee the body and head tip forward (character.js
// HANG_POSE.roll), and it rolls forward over the shoulder onto the top and up (no standing straight up first).
// room (m): flat floor needed past where it comes over (within `flat` of the top's height); else it stands.
// at: of the way through the knee coming up (the hips about level with the edge, the chest over it) it stops
// going up and bends forward from there instead: over `tip` s, the chest and head down, the body `fwd` m on over
// the edge, then into the roll from that height (eased up onto the top over the roll's first `rise` s).
// The running jump (a jump on the sprint): its own clip (public/models/jump.glb, `run_jump`: a Mixamo "Running
// Jump", a leap and a land, twice), one leap of it played over the flight: from `from` (s, the push off the ground)
// to `to` (the feet touching down), timed from the take-off to the landing (from the height and the fall), so it
// lands as the body does; eased in over `fade` s from the sprint. Its own rise and fall of the hips is taken out
// (character.js): the jump itself lifts the body.
export const RUN_JUMP = { from: 0.42, to: 1.13, fade: 0.1 };
// Catching an edge (_startHang): the 'Hang and Push with Foot' clip under the hang (the hands still put on the edge
// by the arms' IK): feet, about when (s) its feet are on the wall, crouched under the hands.
const HANG_CLIP = { name: 'hang_push', feet: 0.62, fade: 0.1 };
// Hanging from a ledge (a jump straight up at a wall, the stick let go: _startHang with l.hang; _ledgeHold):
//   speed: shimmying along it (m/s, the stick pushed all the way); ahead: the edge must go on this far past the
//     body's middle to shimmy on (m); stride, stepT: each hand moves on this far (m), taking this long (s), the
//     one in the way it goes first; arc: the hand lifting off the top as it moves (m); bob: the body's dip with
//     each hand's step (m);
//   push, pushT: the stick pushed into the wall (climbing up) or away from it (letting go) this far, this long (s);
//   aimIn, aimOut: the free hand coming off the top for the gun (a weight a second) and back onto it;
//   turn: aiming, the chest opened this far round to the free (right) side when the aim is straight out
//     behind (rad); spread: the shots hanging, this much wilder (main.js fire: k times, plus add).
export const LEDGE = { speed: 0.75, ahead: 0.22, stride: 0.3, stepT: 0.2, arc: 0.06, bob: 0.018, push: 0.6, pushT: 0.18, aimIn: 5, aimOut: 4, turn: 1.15, spread: { k: 1.8, add: 0.012 } };
export const MANTLE_ROLL = { room: 1.5, flat: 0.12, at: 0.32, tip: 0.26, fwd: 0.14, rise: 0.2 };
// The mantle as one flowing movement (_updateHang): how much each part of the posture starts before the last ends
// (of the press's time: lift, the arms still bending as the press starts; over, the knee coming up before the press
// is done; of the pull's: press, the hands turning to push before the chest is all the way up; of the knee's: up,
// standing up as the knee is still coming on, pressOn: still pushing as the knee comes up); rollOver: how far
// the knee comes up onto the top tipping into a roll; dip (m): the hips sinking a touch as it tips forward.
export const MANTLE_FLOW = { lift: 0.8, press: 0.3, pressOn: 0.3, over: 0.6, up: 0.35, rollOver: 0.5, dip: 0.03 };
// A smooth curve through keys [[t, a, b], ...] at time t (cubic Hermite, monotone: no overshoot; the speed carried
// on through each key, still at the first, and at the last unless `go` (going on at the last key's speed)). [a, b].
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
  reach: 2.2, low: 1.2, d: 0.62, face: 0.3, room: 1.2, depth: 0.5, catch: 0.16, hold: 0.32, pull: 0.5, press: 0.16, knee: 0.42, stand: 0.32,
  hands: 0.23, pressHands: 0.18, hook: -0.015, pressIn: 0.09, plant: 0.26, stagger: 0.1, seat: 0.12,
};
const LAND_ROLL_MIN = 0.4; // m: a jump on the sprint coming down at least this far lands in a roll (not onto something as high)
const LAND_CLIP = 3; // m: a fall standing still from higher than this plays the landing clip (shorter: the knees only)
const LOW_ROOF = 1.8; // m: under a ceiling lower than this you crouch (and can't stand up)
// Walking into a wall: below `stand` of the move let through (eased at `ease`), the legs stand still; below
// `walk`, a run slows to a walk.
const BLOCKED = { stand: 0.15, walk: 0.5, ease: 10 };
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
const _gs = { v: new THREE.Vector3(), from: new THREE.Vector3(), dir: new THREE.Vector3(), d: new THREE.Vector3(), n: new THREE.Vector3(), pt: new THREE.Vector3(), q: new THREE.Vector3(), down: new THREE.Vector3(0, -1, 0) }; // (grappleScan's)
const _ga = { from: new THREE.Vector3(), dir: new THREE.Vector3(), d: new THREE.Vector3(), side: new THREE.Vector3(), up: new THREE.Vector3() }; // (grappleTarget's)
const _cs = new THREE.Vector3(), _cs2 = new THREE.Vector3(), _cs3 = new THREE.Vector3(), _cs4 = new THREE.Vector3(), _cs5 = new THREE.Vector3();

// How far round a path turns (rad), as seen from above: its heading at the start to the most it turns from that.
// (up to its forward peak: past the bottom, where it stops rising; that's where it's let go)
function swingPeak(arc, n = arc.length) {
  let lo = 0;
  for (let i = 1; i < n; i++) if (arc[i].y < arc[lo].y) lo = i;
  for (let i = lo + 1; i < n; i++) if (arc[i].y < arc[i - 1].y - 1e-3) return i;
  return n;
}
// The rope a swing keeps (ROPE_REAL.give): its length when it bites, taken in no more than `give` m by itself.
export function ropeGoal(st) { return Math.max(Math.min(st.R, st.most), st.R - ROPE_REAL.give); }
function turnOf(arc, end = swingPeak(arc)) {
  if (end < 3) return 0;
  const h0 = Math.atan2(arc[1].x - arc[0].x, arc[1].z - arc[0].z);
  let most = 0;
  for (let i = 2; i < end; i++) {
    const dx = arc[i].x - arc[i - 1].x, dz = arc[i].z - arc[i - 1].z;
    if (dx * dx + dz * dz < 1e-4) continue;
    let d = Math.atan2(dx, dz) - h0; d = Math.atan2(Math.sin(d), Math.cos(d));
    most = Math.max(most, Math.abs(d));
  }
  return most;
}
const _xcv = new THREE.Vector3(); // (the crosshair cover's search point)
export class PlayerController {
  // bounds: how far from the middle you can go, either way along x and z. roof: the highest the feet go (under
  // a ceiling). skyTop: falling from above this height the bounds open out
  // (SKY.funnel metres a metre higher), so a jump from the plane well off to the side slides in as it comes down.
  constructor(character, { bounds = 190, roof = Infinity, skyTop = Infinity, skyK = 1, glideK = skyK } = {}) {
    this.c = character;
    this.bounds = bounds;
    this.roof = roof;
    this.skyTop = skyTop;
    this.skyK = skyK; // the fall's speeds (SKY) times this: slower in a small room, so the fall is seen
    this.glideK = glideK; // and the glide across (SKY.glide, diveGlide)
    this.input = { dodge: null, moveX: 0, moveY: 0, walk: false, aim: false, fire: false, jump: false, jumpHeld: false, crouch: false, prone: false, reload: false, grenade: false, grenadeHeld: false, peek: 0, cover: false, grapple: false };
    this.crouched = false;
    this.prone = false; // lying down (prone.js); getting down and up are one-shots (busy)
    this._proneIdle = 0; // seconds lying still (a look round now and then)
    this.vy = 0;
    this.grounded = true;
    this._free = 1; // (how much of the last move walls let through: see BLOCKED)
    this.busy = null; // name of a one-shot (grenade, landing, death) blocking locomotion
    this.reloading = null; // reload clip playing on the upper body (the legs keep moving)
    this.dead = false;
    this.healing = null; // { t, dur } while putting on a bandage
    this.vitals = null; // ammo (set by the game); without it the rifle never runs dry
    this._peakY = 0; // highest point of the current jump or fall
    this.fireTimer = 0;
    this.facing = 0; // yaw of the character
    this.state = '';
    this.exert = 0; // 0..1, out of breath after sprinting
    this._turning = false;
    this.solids = null; // houses: walls stop the player, floors and stairs carry them (world/solids.js)
    this.move = null; // climbing over a ledge or out of a window, on an ascender: { kind, ... } (scripted)
    this.ascenders = []; // (world/ascender.js; the player's only) { foot, top, dir, exit, deck, rig }
    this.aim = null; // where the camera aims ({ from, dir }: the game sets it each frame): the grappling hook goes there
    this.launcher = null; // the grappling hook launcher (world/ropeSwing.js HookLauncher), with the rope
    this.rope = null; // this player's rope (world/ropeSwing.js GrappleRope)
    this.grappleState = null; // firing the launcher: { phase: 'aim' | 'fly' | 'set', t, at, hit, ground }
    this.ziplines = []; // (none on the map now) { from, to, point(s), board, dir, length }
    this.terrainSpeed = null; // (pos) -> how fast you go there on foot, 0..1 (the deep snow on the mountains' slopes)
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
    this.autoCover = 'assist';
    this.threat = { at: new THREE.Vector3(), t: 1e9 };
    this.seekTarget = null;
    this._seekT = 0; this._snapT = 0; this._snapCheck = 0; this._stillT = 0; this._coverCool = 0; this._skid = null;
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
    const r = this.bounds + Math.max(0, root.position.y - this.skyTop) * SKY.funnel;
    root.position.x = THREE.MathUtils.clamp(root.position.x + v.x * dt, -r, r);
    root.position.z = THREE.MathUtils.clamp(root.position.z + v.z * dt, -r, r);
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
    if (!this.grounded || this.busy || this.reloading === 'prone_reloading' || this.healing || this.move || this.dodge || this._toss) return false;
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

  // Landing from a jump on the sprint: the roll from the hands touching down (ROLL_CLIP.land), straight on the way
  // it was running, carrying its speed; then (the stick held) back into the sprint.
  _startLandRoll() {
    const c = this.c, kind = 'land', dir = 'f', [len, dist] = DODGE.land.f, way = this.facing;
    this.dodge = { kind, dir, t: 0, len, dist, done: 0, way, way0: way, face0: way, turn: 0, clip: true, hits: rollContacts(kind, dir, true), hit: 0, carry: SPEED.run };
    c.play(ROLL_CLIP.name, { fade: 0.1, once: true, restart: true, timeScale: 0 });
    if (c.actions[ROLL_CLIP.name]) c.actions[ROLL_CLIP.name].time = ROLL_CLIP.land.from;
    c.rollPose = { kind, dir, u: 0, clip: true };
    this.state = 'roll';
    this.onDodge?.(kind, dir);
  }

  // Up over an edge (_updateHang, MANTLE_ROLL): tipped forward over the knee onto the hands, rolling on over the
  // shoulder onto the top, `dist` m, and up (the stick held: straight on into the run).
  _startMantleRoll(dist, low) {
    const c = this.c, kind = 'mantle', dir = 'f', way = this.facing, len = DODGE.mantle.f[0], p = c.root.position;
    const floor = this.solids ? this.solids.groundAt(p.x, p.z, p.y + 1) : p.y;
    this.dodge = { kind, dir, t: 0, len, dist, done: 0, way, way0: way, face0: way, turn: 0, clip: true, hits: rollContacts(kind, dir, true), hit: 0, carry: SPEED.run, below: Math.max(0, floor - low) };
    c.play(ROLL_CLIP.name, { fade: 0.14, once: true, restart: true, timeScale: 0 });
    if (c.actions[ROLL_CLIP.name]) c.actions[ROLL_CLIP.name].time = ROLL_CLIP.mantle.from;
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
    root.position.x = THREE.MathUtils.clamp(root.position.x + Math.sin(d.way) * step, -this.bounds, this.bounds);
    root.position.z = THREE.MathUtils.clamp(root.position.z + Math.cos(d.way) * step, -this.bounds, this.bounds);
    this.solids?.push(root.position, true, true);
    if (this.solids) root.position.y = this.solids.groundAt(root.position.x, root.position.z, root.position.y + 0.3 + (d.below ?? 0));
    if (d.below) root.position.y -= d.below * (1 - smooth01(d.t / MANTLE_ROLL.rise)); // (rolling up onto the top from below its edge)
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
    root.position.x = THREE.MathUtils.clamp(root.position.x + Math.sin(this.facing) * sp * dt, -this.bounds, this.bounds);
    root.position.z = THREE.MathUtils.clamp(root.position.z + Math.cos(this.facing) * sp * dt, -this.bounds, this.bounds);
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
  ledge() {
    const w = this.solids;
    if (!w || !this.grounded || this.busy || this.move || this.dead || this.prone) return null;
    const p = this.c.root.position;
    const f = _f.set(Math.sin(this.facing), 0, Math.cos(this.facing));
    // A wall in front, somewhere between the knees and the chest.
    let d = Infinity;
    for (const h of [0.55, 0.85, 1.15, 1.45]) {
      const hit = w.raycast(_o.set(p.x, p.y + h, p.z), f, 0.95);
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
    if (rise < 0.5 || rise > 1.75) return null;
    for (const h of [0.25, 0.75]) if (w.raycast(_o.set(p.x, top + h, p.z), f, d + 0.7)) return null;
    // Over it and down (a sill or low wall with a drop behind: out of a window), or up onto it.
    const bx = p.x + f.x * (d + 0.95), bz = p.z + f.z * (d + 0.95);
    const beyond = w.groundAt(bx, bz, top + 0.3);
    const room = w.ceilingAt(ax, az, top + 0.05) - top;
    if (top - beyond > 0.4 && !w.raycast(_o.set(p.x, top + 0.3, p.z), f, d + 1.2)) {
      return { kind: 'vault', d, top, to: new THREE.Vector3(bx, beyond, bz) };
    }
    if (room < 1.2) return null; // no room to get up there
    return { kind: 'climb', d, top, to: new THREE.Vector3(p.x + f.x * (d + 0.4), top, p.z + f.z * (d + 0.4)) };
  }

  // A ledge to catch out of a jump, right now: { top, d, n (the wall's face, pointing out), rise } or null.
  // Only once a jump, going at it (on the sprint or the stick held), with the edge in reach of the hands and room
  // on top to stand; a wall too high, a ledge with something over it, or no floor past the edge: nothing.
  _airLedge() {
    const w = this.solids, inp = this.input;
    if (!w || !this._jumped || this._grabbed || this.move || this.dodge || this.dead || this.prone || this.sky) return null;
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
    this._airRun = false; c.airRun = false;
    const f = _f.copy(l.n).negate(); // into the wall
    this.facing = Math.atan2(f.x, f.z);
    const wallClip = c.has(WALL_CLIMB.name) && c.climbPath && !l.hang;
    if (!l.hang && l.rise < HANG.low && !(wallClip && l.rise >= WALL_CLIMB.low)) {
      this._jumped = false;
      return this._startLedge({ kind: 'climb', d: l.d, top: l.top, to: new THREE.Vector3(p.x + f.x * (l.d + 0.4), l.top, p.z + f.z * (l.d + 0.4)) });
    }
    const face = new THREE.Vector3(p.x + f.x * l.d, l.top, p.z + f.z * l.d); // the edge, straight ahead
    if (wallClip) return this._startWallClimb(l, f);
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
    // With the hang clip (HANG_CLIP: hanging, the legs swinging back, the knees up and the feet onto the wall) the
    // hold runs on to where its feet find the wall, the pull up then starting off them (caught high: sooner).
    m.clip = c.has(HANG_CLIP.name);
    if (m.clip) m.hold = Math.max(m.hold, (HANG_CLIP.feet - HANG.catch) * (1 - 0.6 * high));
    // Room on top to roll on over (MANTLE_ROLL): flat floor straight on from where it comes over, and how far.
    if (c.has(ROLL_CLIP.name)) {
      let room = 0;
      for (let d = 0.3; d <= DODGE.mantle.f[1] + 0.25; d += 0.15) {
        const x = face.x + f.x * d, z = face.z + f.z * d, g = this.solids?.groundAt(x, z, l.top + 0.3) ?? l.top;
        if (Math.abs(g - l.top) > MANTLE_ROLL.flat) break;
        room = d;
      }
      m.roll = room >= MANTLE_ROLL.room ? Math.min(DODGE.mantle.f[1], room - 0.35) : 0;
    }
    m.pull = HANG.pull * Math.max(0.45, (l.top - 0.95 - m.hangY) / Math.max(0.3, reach - 0.95));
    this.busy = 'climb';
    this.vy = 0;
    this._fallT = 0; c.fallT = 0;
    // Both hands for the edge: the gun goes onto the back, and comes back once up.
    this._drawAfter = c.armed && c.holster(true);
    if (m.clip) {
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
    if (inp.fire && aim && L.shoot > 0.8 && c.rifleHand === 'right' && !c._hol && this.vitals?.mag > 0 && this.fireTimer <= 0) {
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

  // The mantle with its clip (WALL_CLIMB, player/climbclip.js): taken up from where the body is on it now (as much
  // of the climb as is left to go up: the foot on the wall, or, caught high, the hands already going onto the top),
  // the body moved along the clip's own path, stretched to fit: its feet onto the top where the wall really is.
  _startWallClimb(l, f) {
    const c = this.c, p = c.root.position, W = WALL_CLIMB;
    const u = c.climbAt(W.rise[1]).up / W.top; // (metres a cm of the clip)
    const t0 = wallClimbFrom((l.top - p.y) / u);
    const P0 = c.climbAt(t0), P1 = c.climbAt(W.done);
    const along = Math.max(0.05, P1.fwd - P0.fwd);
    // (on, at the end: as far past the face as in the clip; up: onto the top)
    const kf = Math.max(0.2, (l.d + P1.fwd - W.face * u) / along);
    const ky = (l.top - p.y) / Math.max(0.05, P1.up - P0.up);
    this.move = { kind: 'wall', t: t0, t0, from: p.clone(), dir: f.clone(), P0, kf, ky, top: l.top, hit: false };
    this.busy = 'climb';
    this.vy = 0;
    this._fallT = 0; c.fallT = 0;
    // Both hands for the wall: the gun goes onto the back, and comes back once up.
    this._drawAfter = c.armed && c.holster(true);
    c.play(W.name, { fade: W.fade, once: true, restart: true });
    c.actions[W.name].time = t0;
    this.onClimb?.('hang');
  }

  _updateWallClimb(dt) {
    const m = this.move, c = this.c, p = c.root.position, W = WALL_CLIMB;
    m.t += dt;
    const P = c.climbAt(Math.min(m.t, W.done));
    p.x = m.from.x + m.dir.x * (P.fwd - m.P0.fwd) * m.kf;
    p.z = m.from.z + m.dir.z * (P.fwd - m.P0.fwd) * m.kf;
    p.y = m.from.y + (P.up - m.P0.up) * m.ky;
    c.climbPose = { kind: 'wall', dir: m.dir, s: Math.min(1, (m.t - m.t0) / (W.done - m.t0)) };
    this.moveSpeed = 0;
    // The hands slapping onto the top.
    if (!m.hit && m.t >= Math.min(W.hands - 0.06, m.t0 + 0.05)) { m.hit = true; this.onHang?.('hand', 1); this.onHang?.('hand', -1); }
    if (m.t < W.done) return true;
    // Up: on the floor at the top, and (the stick held) straight on into the run.
    p.y = this.solids ? this.solids.groundAt(p.x, p.z, p.y + STEP_UP) : m.top;
    c.climbPose = null;
    this._jumped = false;
    this._endMove();
    return false;
  }

  _updateHang(dt) {
    const m = this.move, c = this.c, p = c.root.position, H = HANG, inp = this.input;
    m.t += dt;
    const t1 = H.catch, t2 = t1 + m.hold, t3 = t2 + m.pull, tp = t3 + H.press, t4 = tp + H.knee, t5 = t4 + H.stand;
    const t = m.t;
    let grip = 1, lift = 0, over = 0, up = 0, press = 0, phase;
    if (t < t1) { // catching: in under the edge, the rise taken out (a little sag onto the arms at the end)
      phase = 'catch';
      const e = ease(t / t1);
      p.x = m.from.x + (m.at.x - m.from.x) * e;
      p.z = m.from.z + (m.at.z - m.from.z) * e;
      p.y = m.from.y + (m.hangY - m.from.y) * e + m.vy * 0.25 * t1 * Math.sin(Math.PI * t / t1) * 0.5;
      grip = smooth01(t / (t1 * 0.6));
    } else if (t < t2 || m.ledge?.on) { // hanging: a small sag and bounce off the arms, the legs swinging under
      phase = 'hold';
      // Hanging there (LEDGE): the clock held in the hang, the hang clip held with the feet braced on the wall.
      if (m.ledge?.on) {
        m.t = t1 + Math.min(m.t - t1, m.hold * 0.999);
        if (m.clip && c.actions[HANG_CLIP.name] && c.actions[HANG_CLIP.name].time >= HANG_CLIP.feet) c.actions[HANG_CLIP.name].timeScale = 0;
        const r = this._ledgeHold(dt);
        if (r === 'climb') {
          m.ledge.on = false;
          if (c.actions[HANG_CLIP.name]) c.actions[HANG_CLIP.name].timeScale = 1;
          for (const hd of m.hands) { hd.hook = this._edgeSpot(m, hd.sd, HANG.hook); hd.press = this._edgeSpot(m, hd.sd, HANG.pressIn, HANG.pressHands); hd.plant = this._edgeSpot(m, hd.sd, HANG.plant); hd.step = null; }
          m.hold = Math.max(0.01, m.t - t1); m.path = null;
          m.to.set(m.edge.x + m.dir.x * 0.42, m.top, m.edge.z + m.dir.z * 0.42);
          if (c.rifleHand === 'right' && c.holster(true)) this._drawAfter = true;
          return true;
        }
        if (r === 'drop') return this._letGo();
      }
      const u = m.ledge?.on ? 1 : (t - t1) / m.hold;
      p.x = m.at.x; p.z = m.at.z;
      p.y = m.hangY - 0.04 * Math.sin(Math.PI * Math.min(1, u * 1.6)) * (1 - u) + (m.bob ?? 0);
    } else { // pulling up, pressing over the hands, a knee onto the top, up (or tipping into the roll)
      // One continuous movement, not a string of stops: the body along a smooth curve through where it is at
      // the end of each part (Hermite, its speed carried on through each, only still at the start and at the
      // end), and each part of the posture overlapping the next (MANTLE_FLOW).
      const R = MANTLE_ROLL, F = MANTLE_FLOW, tk = tp + R.at * H.knee, tb = tk + R.tip, ek = ease(R.at);
      const yk = m.top - 0.82 + 0.82 * Math.sin(ek * Math.PI / 2), dk = 0.13 + (HANG.face - 0.01) * ek;
      m.path ??= m.roll
        ? [[t2, 0, m.hangY], [t3, 0.08, m.top - 0.95], [tp, 0.13, m.top - 0.82], [tk, dk, yk], [tb, dk + R.fwd, yk - F.dip]]
        : [[t2, 0, m.hangY], [t3, 0.08, m.top - 0.95], [tp, 0.13, m.top - 0.82], [t4, HANG.face + 0.12, m.top], [t5, HANG.face + 0.42 + 0.0, m.top]];
      const [d, y] = hermite(m.path, t, !!m.roll);
      p.x = m.at.x + m.dir.x * d; p.z = m.at.z + m.dir.z * d; p.y = y;
      lift = smooth01((t - t2) / (t3 - t2 + F.lift * H.press));
      press = smooth01((t - (t3 - F.press * m.pull)) / (tp - t3 + F.press * m.pull + F.pressOn * H.knee));
      over = m.roll ? F.rollOver * smooth01((t - (tp - F.over * H.press)) / (tb - tp + F.over * H.press))
        : smooth01((t - (tp - F.over * H.press)) / (t4 - tp + F.over * H.press));
      up = m.roll ? 0 : smooth01((t - (t4 - F.up * H.knee)) / (t5 - t4 + F.up * H.knee));
      if (m.roll) m.bend = Math.min(1, Math.max(0, (t - tk) / R.tip));
      const u = Math.max(0, (t - t4) / H.stand); grip = 1 - smooth01(u / 0.75);
      phase = t < t3 ? 'pull' : t < tp ? 'press' : t < t4 ? 'knee' : 'stand';
    }
    c.climbPose = { kind: 'hang', edge: m.edge, dir: m.dir, top: m.top, grip, lift, over, up, press, knee: m.knee, hands: m.hands, phase, t, roll: m.bend ?? 0, shoot: m.ledge?.shoot ?? 0 };
    // Each hand slapping onto the edge as it catches; the knee's side hand put down again further on.
    for (const hd of m.hands) if (!hd.hit && t >= hd.tc) { hd.hit = true; this.onHang?.('hand', hd.sd); }
    // (The hang clip done with as the knee comes up onto the top: the stand-up from the standing clip again.)
    if (m.clip && over >= 0.25) { m.clip = false; c.play('idle', { fade: 0.35 }); }
    if (!m.planted && over >= 0.5) { m.planted = true; this.onHang?.('plant', m.knee); }
    this.moveSpeed = 0;
    // Over the knee with room on top: tipped forward, on into a roll over the shoulder and up (MANTLE_ROLL).
    if (m.roll && m.bend >= 1) {
      const low = p.y;
      c.climbPose = null;
      this._jumped = false;
      const draw = this._drawAfter; this._drawAfter = false;
      this._endMove();
      this._drawAfter = draw; // (the gun back once up out of the roll)
      this._startMantleRoll(m.roll, low);
      return false;
    }
    if (t < t5) return true;
    // Up: on the floor at the top, and (the stick held) straight on into the run.
    p.y = this.solids ? this.solids.groundAt(p.x, p.z, p.y + STEP_UP) : m.top;
    c.climbPose = null;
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
    this._airRun = false; this.c.airRun = false;
    const p = this.c.root.position;
    const rise = l.top - p.y;
    // Up onto something chest high or more: the mantle clip (WALL_CLIMB), taken up partway (the hands going onto it).
    if (l.kind === 'climb' && rise >= WALL_CLIMB.low && this.c.has(WALL_CLIMB.name) && this.c.climbPath) return this._startWallClimb(l, _f.clone());
    const face = new THREE.Vector3(p.x + _f.x * Math.max(0, l.d - 0.32), 0, p.z + _f.z * Math.max(0, l.d - 0.32));
    const T = l.kind === 'vault' ? 0.5 + rise * 0.15 : 0.45 + rise * 0.35;
    // edge: the top of the wall's face, where the hands go.
    const edge = new THREE.Vector3(p.x + _f.x * l.d, l.top, p.z + _f.z * l.d);
    this.move = { kind: l.kind, t: 0, T, from: p.clone(), face, over: l.top + (l.kind === 'vault' ? 0.12 : 0.04), to: l.to, edge, dir: _f.clone() };
    this.busy = 'climb';
    this.vy = 0;
    this.c.play('jump_up', { fade: 0.08, once: true, timeScale: 1.2 / T });
    this.onClimb?.(l.kind);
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
    const place = (y) => { hang(y); p.set(_o.x + a.dir.x * m.sway, _o.y, _o.z + a.dir.z * m.sway).addScaledVector(side, m.sway * 0.3); };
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
      if (inp.jump) { // let go
        inp.jump = false;
        p.x -= a.dir.x * 0.25; p.z -= a.dir.z * 0.25;
        this.c.climbPose = null;
        a.rig?.hold(null);
        this._endMove();
        this._ascCool = ASCEND.again;
        this.grounded = false; this.vy = 0; this._peakY = p.y;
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
        else { p.y = a.foot.y; a.rig?.hold(null); this.c.climbPose = null; this._endMove(); this._ascCool = ASCEND.again; this.c.play('idle', { fade: 0.25 }); return false; }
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
        this.c.play('idle', { fade: 0.2 });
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

  // ---- the grappling rope (world/ropeSwing.js, net/grapple.js) ------------------------------------------------
  // Where the launcher's hook would bite now, or null: along where the camera aims (this.aim: { from, dir }, the
  // camera's ray, set by the game each frame), the first solid it meets past the body, within the launcher's range
  // of the hands, high enough over the feet and the ground under it to swing from (GRAPPLE minUp, minRope), and
  // with nothing between the chest and it.
  // { at (the anchor: out of the face a little), hit (where it bit), normal }.
  grappleTarget(camYaw = this._camYaw ?? this.facing, assist = 0) {
    this.grappleWhy = null; this.grappleDist = 0;
    if (!this.solids) return null;
    const p = this.c.root.position;
    const from = _ga.from, dir = _ga.dir;
    if (this.aim) { from.copy(this.aim.from); dir.copy(this.aim.dir).normalize(); }
    else { from.set(p.x, p.y + 1.6, p.z); dir.set(Math.sin(camYaw), 0.6, Math.cos(camYaw)).normalize(); }
    // (from where the ray passes the body: nothing between the camera and the body counts)
    const skip = Math.max(0, _o.set(p.x, p.y + 1.4, p.z).sub(from).dot(dir));
    from.addScaledVector(dir, skip);
    const direct = this._grappleRay(from, dir);
    if (direct || !assist) return direct;
    // Aim assist: the nearest spot round the aim it can bite (the inner ring first), the reason and distance kept
    // from the straight line.
    const why = this.grappleWhy, dist = this.grappleDist;
    const side = _ga.side.set(-dir.z, 0, dir.x); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize();
    const up = _ga.up.crossVectors(side, dir).normalize();
    for (const r of ROPE_PLAY.assist) {
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4;
        _ga.d.copy(dir).addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
        const t = this._grappleRay(from, _ga.d);
        if (t) { t.assisted = true; return t; }
      }
    }
    this.grappleWhy = why; this.grappleDist = dist;
    return null;
  }

  // One line for grappleTarget: the target there, or null with this.grappleWhy saying why ('none': nothing there
  // in reach, 'far', 'low': not high enough over the feet, 'close', 'blocked': something between the body and
  // it, 'room': no room under it to swing) and this.grappleDist how far (m, from the chest; 0 if unknown).
  _grappleRay(from, dir) {
    const p = this.c.root.position, G = GRAPPLE;
    const hit = this.solids.raycast(from, dir, G.range + 4);
    const chest = _cs.set(p.x, p.y + 1.45, p.z);
    if (!hit) {
      const far = this.solids.raycast(from, dir, 120);
      this.grappleWhy = far ? 'far' : 'none';
      this.grappleDist = far ? _o.copy(from).addScaledVector(dir, far.distance).distanceTo(chest) : 0;
      return null;
    }
    const n = hit.normal.clone();
    if (n.dot(dir) > 0) n.negate();
    return this._grappleCheck(_o.copy(from).addScaledVector(dir, hit.distance), n);
  }
  // Can the hook bite at `point` (on a face whose normal, toward the body, is n)? The target, or null with
  // grappleWhy and grappleDist set (see _grappleRay).
  _grappleCheck(point, n) {
    const p = this.c.root.position, G = GRAPPLE;
    const chest = _cs.set(p.x, p.y + 1.45, p.z);
    const d = point.clone().sub(chest), l = d.length();
    this.grappleDist = l;
    if (l > G.range) { this.grappleWhy = 'far'; return null; }
    if (point.y < p.y + G.minUp) { this.grappleWhy = 'low'; return null; }
    if (l < 1) { this.grappleWhy = 'close'; return null; }
    d.multiplyScalar(1 / l);
    const back = this.solids.raycast(chest, d, l + 0.5);
    if (!back || Math.abs(back.distance - l) > 0.5) { this.grappleWhy = 'blocked'; return null; } // (something else in the way from the body)
    const at = point.clone().addScaledVector(n, G.out);
    // (room under it to swing: at least `minRope` of rope above the hands with the feet clear of the ground)
    if (at.y - this.solids.ground(at.x, at.z, at.y - 3) - G.hands - G.clear < G.minRope) { this.grappleWhy = 'room'; return null; }
    this.grappleWhy = null;
    return { at, hit: point.clone(), normal: n.clone(), dist: l };
  }

  // The spots round where the camera looks that the hook can bite, best first (at most HOOK_SCAN.keep, each at least
  // `apart` m from the others): a spread of rays over the view (HOOK_SCAN.yaw x pitch, degrees off the aim), each hit
  // checked as a shot there would be (_grappleCheck: so every one shown can be hooked). A wall's face hit just under
  // its top is taken up to the top's edge (a roof's edge, a container's top, a ledge: what a hook catches on). Scored
  // (lower better) on how far off the aim (most), the distance (best `near`..`far` m), the height over the feet, an
  // edge or an underside, and the swing: its path ahead run (swingArc) and checked for walls in the way (blocked:
  // quality 'ok', else 'good'). The last best keeps its place unless another beats it by `stick`.
  // [{ at, hit, normal, dist, edge, quality, score, arc (the swing's points) }]
  grappleScan(camYaw = this._camYaw ?? this.facing) {
    if (!this.solids) return [];
    const S = HOOK_SCAN, p = this.c.root.position;
    const from = _gs.from, dir = _gs.dir;
    if (this.aim) { from.copy(this.aim.from); dir.copy(this.aim.dir).normalize(); }
    else { from.set(p.x, p.y + 1.6, p.z); dir.set(Math.sin(camYaw), 0.6, Math.cos(camYaw)).normalize(); }
    from.addScaledVector(dir, Math.max(0, _o.set(p.x, p.y + 1.4, p.z).sub(from).dot(dir)));
    const yaw0 = Math.atan2(dir.x, dir.z), pitch0 = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    const found = [], DEG = Math.PI / 180, why = this.grappleWhy, dist = this.grappleDist;
    for (const py of S.pitch) for (const yw of S.yaw) {
      const a = yaw0 + yw * DEG, b = THREE.MathUtils.clamp(pitch0 + py * DEG, -1.2, 1.45);
      const d = _gs.d.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b));
      const hit = this.solids.raycast(from, d, GRAPPLE.range + 6);
      if (!hit) continue;
      const n = _gs.n.copy(hit.normal); if (n.dot(d) > 0) n.negate();
      if (n.y > 0.6) continue; // (the top of something, seen from above: nothing to swing under)
      const pt = _gs.pt.copy(from).addScaledVector(d, hit.distance);
      let edge = false;
      if (Math.abs(n.y) < 0.5) { // (a wall's face: its top edge, if near above)
        const probe = _gs.q.copy(pt).addScaledVector(n, -0.25); probe.y += S.edgeUp;
        const top = this.solids.raycast(probe, _gs.down, S.edgeUp + 0.05);
        if (top && top.normal.y > 0.7 && top.distance > 0.02 && top.distance < S.edgeUp - 0.02) {
          pt.y = probe.y - top.distance - 0.04;
          // (an edge to climb onto: a floor going on past it, not a thin wall's top)
          const ty = probe.y - top.distance, deep = _gs.q.copy(pt).addScaledVector(n, -0.9);
          edge = Math.abs(this.solids.ground(deep.x, deep.z, ty + 0.3) - ty) < 0.2;
        }
      }
      const t = this._grappleCheck(pt, n);
      if (!t || t.dist > S.longest) continue; // (a long swing: never suggested)
      const off = t.hit.clone().sub(from).normalize().angleTo(dir);
      let score = off / (S.yaw[S.yaw.length - 1] * DEG);
      if (t.dist < S.near) score += (S.near - t.dist) / S.near * 0.5; else if (t.dist > S.far) score += (t.dist - S.far) / 12 * 0.4;
      score -= Math.min(t.at.y - p.y, 12) / 12 * 0.25;
      if (edge) score -= S.edge; else if (n.y < -0.5) score -= S.under;
      if (this._scanBest && this._scanBest.distanceTo(t.at) < S.apart) score -= S.stick; // (the last best holds its place)
      t.edge = edge; t.score = score; t.off = off;
      found.push(t);
    }
    found.sort((x, y) => x.score - y.score);
    const out = [];
    for (const t of found) {
      if (out.some((o) => o.at.distanceTo(t.at) < S.apart)) continue;
      // the swing it would make: its path ahead, walls in the way of it checked a few points along
      const st = this.swingStart(t.at);
      if (st.R > S.rope) continue;
      // a wall under it (a face's edge, a wall: the body swings into it, no full swing): pulled up it instead
      // (AUTO_SWING: the rope taken in, then a vault up over the top)
      const fx = t.at.x - p.x, fz = t.at.z - p.z, fl = Math.hypot(fx, fz) || 1, fwd = _gs.q.set(fx / fl, 0, fz / fl);
      t.wall = false;
      for (const y of [t.at.y - 1, t.at.y - Math.min(st.R, st.most) - GRAPPLE.hands + 1]) {
        if (y < p.y + 0.4) continue;
        if (this.solids.raycast(_gs.pt.set(t.at.x - fwd.x * 1.2, y, t.at.z - fwd.z * 1.2), fwd, 2.4)) { t.wall = true; break; }
      }
      // (its path ahead, run from `vel`: clear of walls? checked a few points along)
      const arcClear = (arc, vel) => {
        const n = swingArc(arc, t.at, st.hands, vel, st.R, ropeGoal(st), { n: 30, dt: 1 / 20 });
        arc.length = n;
        const peak = swingPeak(arc, n);
        for (let i = 1; i < peak; i++) if (Math.hypot(arc[i].x - arc[0].x, arc[i].z - arc[0].z) > S.span) { long = true; return false; } // (too long a swing)
        // (to its forward peak, where it's let go: not the way back after, which it never swings)
        const end = Math.min(n, peak + 3);
        for (let i = 3; i < end; i += 3) {
          const a = arc[i - 3], b = arc[i], seg = _gs.q.subVectors(b, a), l = seg.length();
          if (l < 0.05) continue;
          if (this.solids.raycast(_gs.pt.copy(a).setY(a.y - GRAPPLE.hands + 1), seg.multiplyScalar(1 / l), l)) return false;
        }
        if (this.arcTouchesGround(arc, end)) return false; // (feet dragging on the ground: not a swing)
        arc.length = end; // (the path shown: to where it's let go)
        return true;
      };
      t.arc = [];
      let long = false, clear = arcClear(t.arc, st.vel);
      const straightLong = long;
      // A wall under it: a curve instead, swung sideways along the wall (a half circle at most round under the hook,
      // kept off the wall), the way the camera looks along it first; else pulled up it (an edge) as before.
      t.curve = 0;
      // (left or right, as the camera sees it: right = the camera's right)
      const cy = camYaw, rx = -Math.cos(cy), rz = Math.sin(cy);
      if (t.wall) {
        const nn = _gs.n.set(t.normal.x, 0, t.normal.z); if (nn.lengthSq() < 1e-4) nn.set(-fwd.x, 0, -fwd.z); nn.normalize();
        const tx = -nn.z, tz = nn.x, look = Math.sign((this.aim?.dir.x ?? fwd.x) * tx + (this.aim?.dir.z ?? fwd.z) * tz) || 1;
        // (set off further out from the wall, and harder along it, until one clears: the gentlest that does)
        tries: for (const [ko, kk] of AUTO_SWING.curveTries) for (const sd of [look, -look]) {
          const v = _gs.v.copy(st.vel).addScaledVector(nn, ko); v.x += tx * sd * kk; v.z += tz * sd * kk;
          const arc = [];
          if (arcClear(arc, v) && turnOf(arc) <= Math.PI) { t.curve = sd; t.arc = arc; t.side = { x: tx * sd, z: tz * sd }; t.out = { x: nn.x, z: nn.z }; t.kick = [ko, kk]; clear = true; break tries; }
        }
      } else {
        // In the open: a curve too, round under the hook to the left or the right (half a circle at most), the side
        // the hook is off the middle of the view first (straight ahead: to the right), the other if that's blocked.
        const tx = -fwd.z, tz = fwd.x, first = Math.sign((t.at.x - from.x) * rx + (t.at.z - from.z) * rz) * Math.sign(tx * rx + tz * rz) || Math.sign(tx * rx + tz * rz) || 1;
        for (const sd of [first, -first]) {
          const v = _gs.v.copy(st.vel); v.x += tx * sd * AUTO_SWING.curveKick; v.z += tz * sd * AUTO_SWING.curveKick;
          const arc = [];
          if (arcClear(arc, v) && turnOf(arc) <= Math.PI) {
            // (let go the way it's heading at the top of the curve)
            const k = swingPeak(arc), a = arc[Math.max(0, k - 4)], b = arc[Math.max(1, k - 1)], lx = b.x - a.x, lz = b.z - a.z, ll = Math.hypot(lx, lz) || 1;
            t.curve = sd; t.arc = arc; t.side = { x: tx * sd, z: tz * sd }; t.out = { x: 0, z: 0 }; t.leave = { x: lx / ll, z: lz / ll }; clear = true; break;
          }
        }
      }
      if (t.curve) t.arcSide = t.side.x * rx + t.side.z * rz > 0 ? 'right' : 'left';
      else if (straightLong) continue; // (only a long swing from it: not suggested)
      // A swing that would drag the feet along the ground (or a floor) is never offered (a pull up a wall is no swing).
      if (!(t.wall && !t.curve) && t.arc.length && this.arcTouchesGround(t.arc, Math.min(t.arc.length, swingPeak(t.arc, t.arc.length) + 3))) continue;
      // good: a full swing with nothing in its way (straight under it, or a curve along a wall), or a pull up a wall
      // onto the top of it
      t.quality = t.curve || (!t.wall && clear && st.R >= S.goodRope) || (t.wall && t.edge) ? 'good' : 'ok';
      t.blocked = !clear; // (something in the swing's way: main.js draws it red, and not at all on a phone)
      if (!clear) t.score += S.blocked;
      if (t.curve) t.score -= S.curve;
      out.push(t);
      if (out.length >= S.keep + 1) break;
    }
    out.sort((x, y) => x.score - y.score);
    out.length = Math.min(out.length, S.keep);
    this._scanBest = out[0] ? (this._scanBest ?? new THREE.Vector3()).copy(out[0].at) : null;
    this.grappleWhy = out.length ? null : why; this.grappleDist = out.length ? out[0].dist : dist;
    return out;
  }

  // Fire the launcher (the Grapple key or the rope button): its hook at where the camera aims (the hook bites
  // there), or, with nothing there it can bite, out that way to fall back. While swinging: let go. Returns true
  // if it did something.
  // o: { target (a spot from grappleScan: the hook goes there; checked again), auto (the whole swing played for
  // you, let go at the longest throw: _updateRope) }.
  grapple(camYaw = this._camYaw ?? this.facing, o = {}) {
    if (this.move?.kind === 'rope') { if (this.move.t > 0.2) this._ropeLetGo(null, false); return true; }
    const g = this.grappleState;
    if (g) { if (g.phase === 'aim' || g.phase === 'fly') { this._grappleEnd(true); return true; } return false; }
    // (the last rope still out, hanging or coming back: dropped, so it fires again straight away, swing to swing)
    const again = this.rope && (this.rope.state === 'loose' || this.rope.state === 'reel');
    if (!this.rope || (this.rope.busy && !again) || this.dead || this.sky || this.prone || this.dodge || this.move || this.healing || this._toss || (this._ropeCool ?? 0) > 0) return false;
    if (this.busy) return false;
    this.leaveCover?.();
    const p = this.c.root.position;
    const tgt = (o.target && this._grappleCheck(o.target.hit.clone(), o.target.normal) && { ...o.target }) || this.grappleTarget(camYaw, this.aimAssist ? 1 : 0);
    this._ropeAuto = o.auto && tgt ? (tgt.curve ? 'curve' : tgt.wall ? 'pull' : 'swing') : false;
    this._ropeCurve = tgt?.curve ? { side: tgt.side, out: tgt.out, leave: tgt.leave, kick: tgt.kick } : null;
    if (again) this.rope.off();
    let at;
    if (tgt) at = tgt.at;
    else {
      // (nothing to bite: out where the camera aims, as far as the launcher shoots it, or to what's there)
      const dir = this.aim ? _f.copy(this.aim.dir).normalize() : _f.set(Math.sin(camYaw), 0.5, Math.cos(camYaw)).normalize();
      if (dir.y < 0.15) { dir.y = 0.15; dir.normalize(); }
      const from = _t.set(p.x, p.y + 1.5, p.z);
      at = from.clone().addScaledVector(dir, GRAPPLE.miss);
      if (this.solids) {
        const hit = this.solids.raycast(from, dir, GRAPPLE.miss);
        if (hit) at.copy(from).addScaledVector(dir, Math.max(0.5, hit.distance - 0.2));
      }
    }
    this.crouched = false;
    this.grappleState = { phase: 'aim', t: 0, at, hit: !!tgt, ground: this.grounded, why: tgt ? null : this.grappleWhy };
    this.busy = 'grapple';
    this._drawAfter = this.c.armed && this.c.holster(true); // (the gun away: the launcher in the hand)
    if (this.grounded) this.c.play('idle', { fade: 0.15 }); // (standing to aim; the arms are the character's: ropeAim)
    this.launcher?.show(true);
    this.c.ropeAim = 1;
    this.onRope?.('throw', p);
    return true;
  }

  // Aiming and firing the launcher, the hook's flight, and (on the ground) the leap up to the rope, before the
  // swing ('rope' move).
  _updateGrapple(dt) {
    const g = this.grappleState, c = this.c, p = c.root.position, rope = this.rope;
    g.t += dt;
    // Facing the anchor (turning quickly), the head to it.
    const want = Math.atan2(g.at.x - p.x, g.at.z - p.z);
    if (Math.hypot(g.at.x - p.x, g.at.z - p.z) > 0.6) this.facing += wrap(want - this.facing) * (1 - Math.exp(-GRAP.turn * dt));
    c.ropeLook = g.at;
    if (g.phase === 'aim') {
      // (the arm up and on the anchor; then it fires: a kick back up the arm)
      if (g.t >= (g.ground ? GRAP.aim : GRAP.aim * 0.6)) {
        g.phase = 'fly';
        const muzzle = this.launcher ? this.launcher.muzzle(_cs) : c.bones.RightHand ? c.bones.RightHand.getWorldPosition(_cs) : _cs.set(p.x, p.y + 1.6, p.z);
        rope.throwTo(muzzle, g.at, g.hit);
        this.launcher?.fire();
        c.ropeRecoil = 1;
        this.onRope?.('fly', muzzle);
      }
      return false;
    }
    if (g.phase === 'fly') {
      const ev = rope.lastEvent;
      if (ev === 'miss') { this._grappleEnd(false); return false; }
      if (ev === 'attach') {
        c.ropeKick = 1; // (the arm jerked as it bites)
        this.onRope?.('attach', g.at);
        if (!this.grounded) { this._grappleSwing(); return true; }
        g.phase = 'set'; g.t = 0;
        c.land?.(GRAP.dip, false); // (the knees bend, gathering for the leap)
      }
      return false;
    }
    if (g.phase === 'set') {
      // Reaching up for the rope as the knees take the weight; then off the ground.
      c.ropeReach = Math.min(1, g.t / GRAPPLE.set);
      if (g.t >= GRAPPLE.set) { this._grappleSwing(); return true; }
    }
    return false;
  }

  // Done throwing without a swing: the rope pulled back (cancelled: it was let go of), the gun back in the hands.
  _grappleEnd(cancel) {
    if (cancel) this.rope?.reel();
    this.grappleState = null; this.busy = null; this.c.ropeLook = null; this.c.ropeReach = 0; this.c.ropeAim = 0;
    // (the gun back once the rope's reeled into the launcher)
    this._gunAfterRope = this._gunAfterRope || this._drawAfter; this._drawAfter = false;
    this._ropeCool = GRAPPLE.hold;
  }

  // Onto the rope: the hands to where they meet it (on the ground, a leap up and toward the anchor; in the air, as
  // the body goes), the swing from there.
  _grappleSwing() {
    const g = this.grappleState;
    const st = this.swingStart(g.at);
    this.grappleState = null; this.c.ropeLook = null; this.c.ropeReach = 0; this.c.ropeAim = 0;
    this._startRope({ pivot: g.at, grip: st.hands, vel: st.vel, R: st.R, Rgoal: ropeGoal(st), most: st.most, leap: g.ground && this.grounded });
  }

  // How a swing from `pivot` would start from here, now: { hands (where they take the rope), vel, R (the rope's
  // length then), most (the most rope there can be: the feet clearing the ground under it, no more than `long`) }.
  // (_grappleSwing, and the game's preview of the swing before firing.)
  swingStart(pivot) {
    const p = this.c.root.position, G = GRAPPLE;
    // (the most rope there can be for the feet to clear the ground under the anchor at the bottom)
    const ground = this.solids ? this.solids.ground(pivot.x, pivot.z, pivot.y - 3) : 0;
    // (and no more than `long`: a long shot winches the body in toward the anchor as it swings)
    const most = Math.min(G.long, Math.max(1, pivot.y - ground - G.hands - G.clear));
    const v = this.c._mo?.v ?? _t.set(0, 0, 0);
    const vel = new THREE.Vector3(v.x, this.grounded ? 0 : Math.max(-8, this.vy), v.z);
    // (on the ground: caught at the top of the leap, the arms reaching up: the hands that much higher)
    const hands = new THREE.Vector3(p.x, p.y + G.hands + (this.grounded ? GRAP.lift + G.hop[0] * G.hop[0] / (2 * GRAVITY) : 0), p.z);
    if (this.grounded) {
      // The leap: off the ground toward the anchor (what's left of it when the hands take hold: going on across).
      const dx = pivot.x - p.x, dz = pivot.z - p.z, l = Math.hypot(dx, dz) || 1;
      vel.x += dx / l * G.hop[1]; vel.z += dz / l * G.hop[1];
    }
    return { hands, vel, R: Math.max(G.hands, hands.distanceTo(pivot)), most };
  }

  _startRope({ pivot, grip, vel, R, Rgoal, most = Rgoal, leap }) {
    const p = this.c.root.position;
    this.move = { kind: 'rope', pivot: pivot.clone(), R, Rgoal, most: Math.max(Rgoal, most), pos: grip.clone(), vel: vel.clone(), from: p.clone(), t: 0, body: new THREE.Vector3(0, -1, 0), grab: leap ? GRAPPLE.grab : GRAPPLE.grab * 0.6, acc: new THREE.Vector3(), lastV: vel.clone(), sweet: false, brace: 0, wall: new THREE.Vector3(), auto: !!this._ropeAuto, autoLet: !this.input.ropeHold || this.ropeRelease === 'auto', pull: this._ropeAuto === 'pull', fwd: new THREE.Vector3(pivot.x - p.x, 0, pivot.z - p.z).normalize(), bestD: 0, throwT: 0 };
    if (this.move.auto && this._ropeAuto === 'curve' && this._ropeCurve) {
      // (a curve along the wall: off sideways along it, pushed out from it, released the way it goes along it)
      const C = this._ropeCurve;
      this.move.fwd.set(C.leave?.x ?? C.side.x, 0, C.leave?.z ?? C.side.z); this.move.out = new THREE.Vector3(C.out.x, 0, C.out.z);
      const [ko, kk0] = C.kick ?? [AUTO_SWING.curveOut, AUTO_SWING.curveKick];
      // (as hard as it was going: a sprint swings wide, a standing start gentler)
      const kk = kk0 * (0.6 + 0.4 * Math.min(1, Math.hypot(vel.x, vel.z) / SPEED.run));
      this.move.vel.x += C.side.x * kk + C.out.x * ko; this.move.vel.z += C.side.z * kk + C.out.z * ko;
    }
    this._ropeAuto = false; this._ropeCurve = null;
    // (none of the speed along the rope: only across it, as the hands take the weight)
    const u = _t.subVectors(grip, pivot).normalize();
    this.move.vel.addScaledVector(u, -this.move.vel.dot(u));
    this.busy = 'rope';
    this.grounded = false;
    this.crouched = false;
    this.vy = 0;
    this._fling = null;
    this.c.play(this.c.has(SWING_CLIP) ? SWING_CLIP : this.c.has(ZIP_CLIP) ? ZIP_CLIP : 'idle', { fade: 0.2 }); // (the swing clip, put to the swing: character.js _scrubRopeSwing)
    if (this.c.upper && !this.c.upper.ending) this.c.upper.action.fadeOut?.(0.15);
    this.onRope?.('grab', grip);
  }

  _ropeWrap(m) {
    const W = ROPE_WRAP, d = _cs.subVectors(m.pos, m.pivot), l = d.length();
    m.wraps ??= [];
    if (m.wraps.length) {
      // (unwrapped: the last bend clear between the one before it and the hands, swung back round past it)
      const prev = m.wraps[m.wraps.length - 1], d2 = _cs2.subVectors(m.pos, prev.at), l2 = d2.length();
      if (l2 > W.min && !this.solids.raycast(_cs3.copy(prev.at), d2.multiplyScalar(1 / l2), l2 - W.skin)) {
        const crossNow = (m.pivot.x - prev.at.x) * (m.pos.z - prev.at.z) - (m.pivot.z - prev.at.z) * (m.pos.x - prev.at.x);
        if (Math.sign(crossNow) !== prev.side) { m.wraps.pop(); m.R = l2; m.Rgoal = Math.min(prev.Rgoal, l2); m.pivot.copy(prev.at); this.rope?.bendAt(m.wraps.length ? m.pivot : null); return; }
      }
    }
    if (l < W.min * 2 || m.wraps.length >= W.most) return;
    const hit = this.solids.raycast(_cs3.copy(m.pivot).addScaledVector(d, W.skin / l), d.multiplyScalar(1 / l), l - W.skin * 2);
    if (!hit) return;
    const at = _cs3.addScaledVector(d, hit.distance).addScaledVector(hit.normal, W.out);
    const side = Math.sign((at.x - m.pivot.x) * (m.pos.z - m.pivot.z) - (at.z - m.pivot.z) * (m.pos.x - m.pivot.x)) || 1;
    m.wraps.push({ at: m.pivot.clone(), Rgoal: m.Rgoal, side });
    const left = m.pos.distanceTo(at);
    if (left < W.min) { m.wraps.pop(); return; }
    m.Rgoal = Math.max(GRAPPLE.minRope, m.Rgoal - m.pivot.distanceTo(at)); m.R = left; m.pivot.copy(at);
    this.rope?.bendAt(m.pivot);
    this.onRope?.('wrap', at);
  }

  // Swinging on the rope: the stick pumps (on the way it's already going) and steers it round; jump (or the
  // Grapple key) lets go. Returns true while it lasts.
  _updateRope(dt) {
    const m = this.move, p = this.c.root.position, inp = this.input, R = ROPE;
    m.t += dt;
    // Round a corner (ROPE_WRAP): the line from the hook to the hands cut by a wall, the rope bends round its edge
    // there: that's where it swings from now, the rope that much shorter; clear of it again, back to the last.
    if (this.solids && m.t > m.grab) this._ropeWrap(m);
    const pivot = m.pivot;
    const camYaw = this._camYaw ?? this.facing;
    // The rope taken in, till the feet clear the ground at the bottom (a long one winched in quicker at first).
    if (m.R > m.Rgoal) m.R = Math.max(m.Rgoal, m.R - (GRAPPLE.reel + (m.R - m.Rgoal) * GRAPPLE.winch) * dt);
    // Reeled in or out by hand (input.reel): shorter swings faster and lifts the body, longer drops it lower.
    if (inp.reel && m.t > m.grab) {
      // (no longer than the feet clearing the ground allows: a long shot still being winched in only comes in, and
      // goes on being winched in to that)
      const d = THREE.MathUtils.clamp(inp.reel, -1, 1) * ROPE_PLAY.reel * dt;
      if (d < 0) m.R = Math.max(GRAPPLE.minRope, m.R + d);
      else if (m.R < m.most) m.R = Math.min(m.most, m.R + d);
      m.Rgoal = Math.min(m.R, m.most);
    }
    // The stick, in the world (as the camera turns it).
    const mx = inp.moveX, my = inp.moveY, amount = Math.min(1, Math.hypot(mx, my));
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const F = _f.set(0, 0, 0);
    if (m.auto && m.t > m.grab) {
      // Played for you (a tap on the hook: AUTO_SWING): pushed along the way it swings, both ways, in time (as a
      // person pumps a swing); from still, off toward and under the hook. The stick still steers across.
      const v = m.vel, sp = Math.hypot(v.x, v.z), A = AUTO_SWING;
      const out = 1 - THREE.MathUtils.smoothstep(swingAngle(m.pos, pivot), R.maxAngle - 0.25, R.maxAngle);
      if (sp < 1 || m.pull) F.set(m.fwd.x, 0, m.fwd.z).multiplyScalar(R.start * out); // (up a wall: in toward it)
      else {
        const hx = v.x / sp, hz = v.z / sp;
        F.set(hx, 0, hz).multiplyScalar(R.pump * A.pump * ROPE_REAL.pump * out);
        // (the stick bends the curve round, left or right, as it goes)
        if (amount > 0.2) { const sx = -fz * mx, sz = fx * mx, al = sx * hx + sz * hz; F.x += (sx - al * hx) * ROPE_REAL.steer; F.z += (sz - al * hz) * ROPE_REAL.steer; }
      }
      // (a curve along a wall: held out from it, the body nearer the wall's plane than `curveRoom` m)
      if (m.out && (m.pos.x - pivot.x) * m.out.x + (m.pos.z - pivot.z) * m.out.z < A.curveRoom) { F.x += m.out.x * A.curvePush; F.z += m.out.z * A.curvePush; }
    } else if (amount > 0.2 && m.t > m.grab) {
      const wx = (fx * my - fz * mx) / amount, wz = (fz * my + fx * mx) / amount;
      const v = m.vel, sp = Math.hypot(v.x, v.z);
      const out = 1 - THREE.MathUtils.smoothstep(swingAngle(m.pos, pivot), R.maxAngle - 0.25, R.maxAngle);
      if (sp < 1) F.set(wx, 0, wz).multiplyScalar(R.start * amount * out);
      else if (this.autoPump && my > 0.3) {
        // Pumping for you (autoPump: a touch screen): the stick held forward pushes along the way it swings, both
        // ways, in time; left and right still steer.
        const hx = v.x / sp, hz = v.z / sp;
        F.set(hx, 0, hz).multiplyScalar(R.pump * Math.min(1, my) * out);
        const sx = -fz * mx, sz = fx * mx, al = sx * hx + sz * hz;
        F.x += (sx - al * hx) * R.steer; F.z += (sz - al * hz) * R.steer;
      } else {
        // Pumping: a push along the way it swings when the stick is that way (forward going forward, back going
        // back: the legs and hips thrown into it), nothing against it but a little drag; steering across.
        const hx = v.x / sp, hz = v.z / sp, along = wx * hx + wz * hz;
        if (along > 0) F.set(hx, 0, hz).multiplyScalar(R.pump * along * amount * out);
        else F.set(hx, 0, hz).multiplyScalar(R.pump * 0.25 * along * amount);
        F.x += (wx - along * hx) * R.steer * amount; F.z += (wz - along * hz) * R.steer * amount;
      }
    }
    m.lastV.copy(m.vel);
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    for (let i = 0; i < n; i++) swingStep(m.pos, m.vel, pivot, m.R, F, R.drag, dt / n);
    // (no faster than `vmax`: the air, and the rope's give, take the rest)
    const vs = m.vel.length();
    if (vs > GRAPPLE.vmax) m.vel.multiplyScalar(GRAPPLE.vmax / vs);
    if (dt > 0) m.acc.subVectors(m.vel, m.lastV).multiplyScalar(1 / dt);
    // The body: hanging under the hands along the rope (the character turns it that way about the hands); its root
    // straight under them.
    const u = _t.subVectors(m.pos, pivot).normalize();
    m.body.lerp(u, 1 - Math.exp(-R.follow * dt)).normalize(); // (the body coming round to lie along the rope)
    const feet = _o.copy(m.pos).addScaledVector(m.body, R.hands);
    let hands = 1;
    if (m.t < m.grab) {
      const e = ease(m.t / m.grab);
      p.lerpVectors(m.from, _c.set(m.pos.x, m.pos.y - R.hands, m.pos.z), e);
      hands = e;
    } else p.set(m.pos.x, m.pos.y - R.hands, m.pos.z);
    if (this.solids && m.t > m.grab) {
      // A floor under the feet: higher than the swing's bottom, stood on (swung onto a roof).
      const gnd = this.solids.ground(feet.x, feet.z, feet.y + 1.2);
      const bottom = pivot.y - m.R - R.hands;
      // (only swinging out over it, not the floor it swung off)
      const outward = (feet.x - pivot.x) * m.vel.x + (feet.z - pivot.z) * m.vel.z > 0;
      // (the lowest of the body: the feet along the rope, or right under the hands, a long rope dragging it low)
      const low = Math.min(feet.y, m.pos.y - R.hands);
      if (low < gnd && gnd > bottom + R.land && outward) return this._ropeLetGo(feet.setY(gnd), true);
      // (the feet on a floor it swings across, the one it left: running along it, the rope taken in to keep them
      // on it; off its edge, let out again to its length, sliding through the hands)
      if (low < gnd) { m.pos.y += gnd - low; m.R = Math.max(R.hands, m.pos.distanceTo(pivot)); swingStep(m.pos, m.vel, pivot, m.R, _c.set(0, 0, 0), 0, 0); }
      else if (m.R < m.Rgoal && low > gnd + 0.3) m.R = Math.min(m.Rgoal, m.R + GRAPPLE.reel * dt);
      // A wall in the way of the body: pushed back out of it, the swing losing what went into the wall.
      const chest = _c.set(feet.x, feet.y + 0.9, feet.z), x0 = chest.x, z0 = chest.z;
      if (this.solids.push(chest, false)) {
        const nx = chest.x - x0, nz = chest.z - z0, l = Math.hypot(nx, nz);
        if (l > 1e-4) {
          const into = (m.vel.x * nx + m.vel.z * nz) / l;
          if (into < 0) {
            m.vel.x -= into * nx / l * 1.3; m.vel.z -= into * nz / l * 1.3;
            // (the thud: a real hit, not resting against it, and not again straight away)
            if (into < -0.8 && m.t - (m.bumpAt ?? -1) > 0.3) { m.bumpAt = m.t; this.onRope?.('bump', chest, { hard: -into }); }
            if (into < -2) m.vel.multiplyScalar(Math.max(0.35, 1 + into * 0.08)); // (a hard hit takes the swing out of it)
            if (m.brace > 0.3 && into < -0.8) { const k = Math.min(1, m.brace * 1.4); m.vel.x += nx / l * ROPE_REAL.push * k; m.vel.z += nz / l * ROPE_REAL.push * k; m.vel.y += ROPE_REAL.lift * k; m.plant = 0.25; this.onRope?.('kick', chest); } // (the feet planted on it: a push off, out and up)
          }
          m.pos.x += nx; m.pos.z += nz; swingStep(m.pos, m.vel, pivot, m.R, _c.set(0, 0, 0), 0, 0);
        }
      }
    }
    // The release window: past the bottom, on the way up, out ahead of the hook, going well.
    { const hs = Math.hypot(m.vel.x, m.vel.z);
      m.sweet = m.t > m.grab && m.vel.length() > ROPE_PLAY.sweet && m.vel.y > 0.3 && (m.pos.x - pivot.x) * m.vel.x + (m.pos.z - pivot.z) * m.vel.z > 0;
      // A wall coming at the body: how near ahead of the chest (the legs come up to meet it).
      let br = 0;
      if (this.solids && hs > 2 && m.t > m.grab) {
        const ch = _cs4.set(p.x, p.y + 0.9, p.z), d = _cs5.set(m.vel.x / hs, 0, m.vel.z / hs);
        const hit = this.solids.raycast(ch, d, ROPE_PLAY.brace);
        if (hit) { br = 1 - hit.distance / ROPE_PLAY.brace; m.wall.copy(d); }
      }
      m.brace += (br - m.brace) * (1 - Math.exp(-(br > m.brace ? 10 : 4) * dt)); }
    // Played for you: let go where the throw goes furthest. On the way up past the bottom, going forward (away from
    // where it started, out ahead of the hook), the throw from here is worked out (how far it would fly before
    // coming down to the floor under it); it grows as the body rises, then falls off past the best angle: let go
    // there, its best. A throw too short (`least` m) swings again for more (not past `most` s: then let go at the
    // next best anyway).
    if (m.out) m.peakF = Math.max(m.peakF ?? 0, m.vel.x * m.fwd.x + m.vel.z * m.fwd.z); // (a curve's fastest along it, from the start)
    if (m.auto && m.pull && m.t > m.grab) {
      // Pulled up a wall (a hook on its face or its top edge): the rope taken in fast, the body drawn up to the hook
      // (the feet on the wall: brace), and near it a vault, up and over the top (or catching the edge: the climb).
      const A = AUTO_SWING;
      m.Rgoal = GRAPPLE.minRope;
      m.R = Math.max(GRAPPLE.minRope, m.R - A.pull * dt);
      const vs = m.vel.length(); if (vs > A.fast) m.vel.multiplyScalar(A.fast / vs); // (drawn in, not flung at the wall)
      if (m.pos.distanceTo(pivot) < GRAPPLE.minRope + A.near || m.t > A.most) {
        m.vel.set(m.fwd.x * A.vault[0], A.vault[1], m.fwd.z * A.vault[0]);
        this._ropeLetGo(null, false);
        // (facing the wall, a jump: the edge caught on the way up and climbed over, _airLedge; not hung from)
        this.facing = Math.atan2(m.fwd.x, m.fwd.z); this._jumped = true; this._grabbed = false; this._vault = true;
        return false;
      }
    } else if (m.autoLet && m.t > m.grab + 0.15) {
      const A = AUTO_SWING, v = m.vel, fwd = v.x * m.fwd.x + v.z * m.fwd.z, ahead = (m.pos.x - pivot.x) * m.fwd.x + (m.pos.z - pivot.z) * m.fwd.z;
      // A curve: let go at the end of its first sweep round (past the hook, slowed to `curveLet` of its fastest
      // along it), on its way out: never swung back the way it came.
      if (m.out) {
        if (m.peakF > 1.5 && ahead > 0 && fwd < m.peakF * A.curveLet) { m.throwD = Math.max(m.bestD, 1); return this._ropeLetGo(null, false); }
      }
      if (fwd > 0.5 && (ahead > 0 || m.t > A.most) && v.y > -0.2) {
        const feetY = m.pos.y - R.hands, g = this.solids ? this.solids.ground(m.pos.x, m.pos.z, feetY) : feetY - 2;
        const D = throwLength(Math.hypot(v.x, v.z), v.y, Math.max(0, feetY - (Number.isFinite(g) ? g : feetY - 2)));
        if (D > m.bestD) { m.bestD = D; m.throwT = m.t; }
        else if (D < m.bestD - A.past && (m.bestD >= (m.out ? A.curveLeast : A.least) || m.t > A.most)) { m.throwD = m.bestD; return this._ropeLetGo(null, false); } // (a curve: let go at the top of its first sweep)
      } else if (m.bestD > 0 && m.t - m.throwT > 0.2) m.bestD = 0; // (swung back: the next time up)
      if (m.t > A.most + 3) return this._ropeLetGo(null, false); // (never a good moment: let go)
    }
    // Shooting with the free hand (ROPE_SHOOT): aiming or the trigger, the gun comes off the back into the left
    // hand, that hand off the rope and out along the aim (Character._ropePose, climbPose.shoot); shots once it's up.
    this._ropeShoot(dt, m);
    // Held on (the Grapple key or the rope button kept down): let go the moment it's let go of. A tap (let go of
    // before the hands took the rope) plays it all, let go by itself (autoLet).
    if (!m.autoLet && !m.pull && !inp.ropeHold && m.t > m.grab + 0.05) return this._ropeLetGo(null, false);
    // Jump (or the Grapple key) lets go.
    if (inp.jump && m.t > m.grab + 0.1) { inp.jump = false; return this._ropeLetGo(null, false); }
    inp.jump = false;
    // (facing the way the camera looks, turning on the rope, slower the faster it swings)
    this.facing += wrap(camYaw - this.facing) * (1 - Math.exp(-4 * dt));
    const cp = this._ropePoseObj ?? (this._ropePoseObj = { kind: 'rope', grip: new THREE.Vector3(), u: new THREE.Vector3(), w: 0, v: new THREE.Vector3(), a: new THREE.Vector3(), pivot: new THREE.Vector3(), R: 0, t: 0 });
    cp.grip.copy(m.pos); cp.u.copy(m.body); cp.w = hands; cp.v.copy(m.vel); cp.a.copy(m.acc); cp.pivot.copy(pivot); cp.R = m.R; cp.t = m.t;
    cp.brace = m.brace; (cp.wall ??= new THREE.Vector3()).copy(m.wall); cp.shoot = m.shoot ?? 0;
    this.c.climbPose = cp;
    return true;
  }

  // Off the rope: onto the floor at `stand` (swung onto it), or into the air, going on as it swung (its actual
  // speed: nothing added but a little lift from the arms).
  _ropeShoot(dt, m) {
    const c = this.c, inp = this.input, S = ROPE_SHOOT;
    const gun = !c.rifleGone && !!c.rifle && !c._hol;
    const want = gun && m.t > m.grab && !!(inp.aim || inp.fire);
    if (want && c.rifleHand === 'holster') c.gunToLeft(); // (off the back into the free hand)
    if (want) m.shootIdle = 0; else m.shootIdle = (m.shootIdle ?? 0) + dt;
    const up = want && c.rifleHand === 'left';
    m.shoot = Math.max(0, Math.min(1, (m.shoot ?? 0) + (up ? S.in : -S.out) * dt));
    c.ropeShoot = m.shoot > 0 || up;
    // (put away again a moment after: onto the back, the hand back on the rope)
    if (!want && m.shoot <= 0 && c.rifleHand === 'left' && m.shootIdle > S.keep) { c.rifleTo('right'); c.holster(true); c.ropeShoot = false; }
    this.fireTimer -= dt;
    if (inp.fire && up && m.shoot > S.ready && this.vitals?.mag > 0 && this.fireTimer <= 0) {
      this.fireTimer = this.fireInterval ?? FIRE_INTERVAL;
      this._lastShot = 0;
      this.vitals.mag--;
      c.muzzleFlash();
      this.shotFired = true;
    }
  }
  // Off the rope with the gun in the left hand: back into the right (armed, for the landing).
  _ropeGunBack() {
    const c = this.c;
    if (c.rifleHand === 'left' && c.ropeShoot !== undefined) { c.rifleTo('right'); c.ropeShoot = false; this._gunAfterRope = false; }
  }

  _ropeLetGo(stand, onto) {
    const m = this.move, p = this.c.root.position, v = m.vel;
    this._ropeGunBack();
    this.rope?.letGo();
    this.c.climbPose = null;
    // (the gun back once the rope's reeled into the launcher, not now)
    this._gunAfterRope = this._gunAfterRope || this._drawAfter; this._drawAfter = false;
    this._endMove();
    this._ropeCool = onto ? GRAPPLE.hold : GRAPPLE.chain; // (in the air: soon ready to fire again, swing to swing)
    const sp = Math.hypot(v.x, v.z);
    if (sp > 0.5) this.facing = Math.atan2(v.x, v.z); // (the way it goes: the roll the same way)
    if (onto) {
      p.copy(stand);
      this.c.land?.(Math.min(1.2, sp * 0.15), true);
      // (every landing off the rope rolls: onto a roof straight into one, unless a wall's right ahead)
      const fw = _f.set(Math.sin(this.facing), 0, Math.cos(this.facing));
      if (sp > ROPE_REAL.roll && this.c.has(ROLL_CLIP.name) && !this.solids?.raycast(_o.set(p.x, p.y + 0.5, p.z), fw, 1.8)) { this.grounded = true; this._startLandRoll(); }
      else { this._fling = { x: v.x * 0.35, z: v.z * 0.35, t: 0.25 }; this.c.play('idle', { fade: 0.2 }); } // (a step or two on with it)
    } else {
      this.grounded = false;
      this.vy = v.y + (v.y > -1 ? ROPE.hop : ROPE.hop * 0.4);
      this._peakY = p.y;
      this._fling = { x: v.x, z: v.z, t: 6 };
      this._airRun = true; this._ropeRoll = true; // (it lands in a roll, however fast: ROPE_LAND)
      this.c.airRun = this._airRun;
      this.c.ropeAir = { t: 0, v: v.clone() }; // (the release: the arms coming off the rope, character.js)
      // (the swing clip's own let-go, arms up, a moment, then the fall: character.js _scrubRopeSwing)
      if (!this.c.has(SWING_CLIP) || this.c.currentName !== SWING_CLIP) this.c.play(this.c.has('jump_loop') ? 'jump_loop' : 'idle', { fade: 0.15 });
    }
    this.onRope?.(onto ? 'land' : 'go', p, { sweet: m.sweet, speed: v.length() });
    return false;
  }

  // The rope for the network (net/grapple.js ROPE_NET): [phase, x, y, z, bit (1: the hook bit there)] or null.
  ropeNet() {
    const r = this.rope;
    if (!r || r.state === 'off') return null;
    const g = this.grappleState, m = this.move?.kind === 'rope' ? this.move : null;
    if (g && g.phase === 'aim') return null;
    const at = m ? m.pivot : g ? g.at : r.hit ? r.anchor : r.tip;
    const phase = r.state === 'fly' ? ROPE_NET.fly : r.state === 'held' ? ROPE_NET.held : r.state === 'loose' ? ROPE_NET.loose : ROPE_NET.reel;
    return [phase, Math.round(at.x * 100) / 100, Math.round(at.y * 100) / 100, Math.round(at.z * 100) / 100, r.hit ? 1 : 0];
  }

  _endMove() {
    this.move = null; this.busy = null; this.grounded = true; this._peakY = 0;
    if (this._drawAfter) { this._drawAfter = false; this.c.holster(false); }
  }

  // Scripted movement while climbing. Returns true while it lasts.
  _updateMove(dt) {
    const m = this.move, root = this.c.root, p = root.position, inp = this.input, w = this.solids;
    if (m.kind === 'ascend') return this._updateAscend(dt);
    if (m.kind === 'zip') return this._updateZip(dt);
    if (m.kind === 'rope') return this._updateRope(dt);
    if (m.kind === 'hang') return this._updateHang(dt);
    if (m.kind === 'wall') return this._updateWallClimb(dt);
    m.t += dt;
    const s = Math.min(1, m.t / m.T), k = 0.55; // up to the top by k of the way, then over
    this.c.climbPose = { kind: m.kind, edge: m.edge, dir: m.dir, s };
    if (s < k) {
      const e = ease(s / k);
      p.x = m.from.x + (m.face.x - m.from.x) * e;
      p.z = m.from.z + (m.face.z - m.from.z) * e;
      p.y = m.from.y + (m.over - m.from.y) * Math.sin(e * Math.PI / 2);
    } else {
      const e = ease((s - k) / (1 - k));
      p.x = m.face.x + (m.to.x - m.face.x) * e;
      p.z = m.face.z + (m.to.z - m.face.z) * e;
      // Out of a window with a long drop below: over the sill, then a real fall.
      if (m.kind === 'vault' && m.over - m.to.y > 1.2) {
        p.y = m.over + 0.05 * Math.sin(e * Math.PI);
        if (s >= 0.8) {
          this.move = null; this.busy = null; this.grounded = false; this.vy = 0; this._peakY = p.y;
          const v = 2.2 / Math.max(0.05, m.T * (1 - k)); // keep going out
          this._fling = { x: m.dir.x * Math.min(v, 2.5), z: m.dir.z * Math.min(v, 2.5), t: 0.35 };
          return false;
        }
      } else p.y = m.over + (m.to.y - m.over) * (m.kind === 'vault' ? e * e : e);
    }
    if (s >= 1) {
      p.y = w.groundAt(p.x, p.z, p.y + STEP_UP);
      this._endMove();
      if (m.kind === 'vault' && m.from.y - p.y > 0.6) this.onLand?.(Math.max(0, m.over - p.y));
      return false;
    }
    return true;
  }

  // camYaw: direction the camera looks, as a character yaw (0 = +Z).
  update(dt, camYaw) {
    this._camYaw = camYaw;
    // (Just off an ascender: not straight back on it while the stick is still held, since the camera turned on
    // the ride and the same push now points the other way; let go of the stick, or after a moment, it's free.)
    if (this._ropeCool > 0) this._ropeCool -= dt;
    if (this._ascCool > 0) this._ascCool = Math.hypot(this.input.moveX, this.input.moveY) < 0.1 ? 0 : this._ascCool - dt;
    // How long it's been coming down in a plain fall (for the legs reaching for the ground: character.js);
    // 0 unless the fall part below says otherwise this frame.
    const fallT = this._fallT ?? 0;
    this._fallT = 0; this.c.fallT = 0;
    const c = this.c;
    const inp = this.input;
    const root = c.root;
    c.climbPose = null;
    // The grappling rope: thrown (the Grapple key), flying, held, let go, coming back.
    if (this.rope) {
      const held = this.move?.kind === 'rope' && this.move.t > 0, L = this.launcher;
      // The launcher in the right hand, pointing at the anchor (aiming, the hook flying) or up the rope.
      if (L && L.group.visible) {
        const rh = c.bones.RightHand ? c.bones.RightHand.getWorldPosition(_cs2) : _cs2.set(root.position.x, root.position.y + 1.5, root.position.z);
        const g = this.grappleState, to = held ? this.move.pivot : g ? g.at : this.rope.busy ? this.rope.tip : null;
        const dir = _cs3.set(Math.sin(this.facing), 0, Math.cos(this.facing));
        if (to) dir.subVectors(to, rh);
        if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
        L.place(rh, dir.normalize(), !this.rope.busy, dt);
        c.ropeGripL = L.gripL ?? null;
      }
      const hand = held ? this.move.pos : L && L.group.visible ? L.muzzle(_cs2) : c.bones.RightHand ? c.bones.RightHand.getWorldPosition(_cs2) : _cs2.set(root.position.x, root.position.y + 1.5, root.position.z);
      this.rope.lastEvent = this.rope.update(dt, hand);
      if (this.rope.lastEvent === 'done' && !this.grappleState && this.move?.kind !== 'rope') {
        L?.show(false);
        if (this._gunAfterRope) { this._gunAfterRope = false; if (!this.dead) c.holster(false); }
      }
    }
    if (this.grappleState && (this.sky || this.dodge)) this._grappleEnd(true);
    if (this.input.grapple) { const o = { target: this.input.grappleTarget, auto: this.input.grappleAuto }; this.input.grapple = false; this.input.grappleTarget = null; this.input.grappleAuto = false; if (!this.dead && !this.sky) this.grapple(camYaw, o); }
    if (this.cover && (this.dead || this.sky || this.move || this.prone || !this.grounded)) this.leaveCover();
    if (this._covSeq && !this.cover && (this.dead || this.sky || this.move || this.prone || !this.grounded || this.dodge)) this._covSeq = null;
    if (this.dead) {
      this.state = 'dead'; this.move = null;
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
    if (inp.dodge) { const f = inp.dodge; inp.dodge = null; this.leaveCover(); this._startDodge(camYaw, typeof f === 'number' || (f && typeof f === 'object') ? f : 0); }
    if (this.dodge) { this._updateDodge(dt, camYaw); return; }
    if (this.move) {
      if (this._updateMove(dt)) {
        root.rotation.y = this.facing;
        Object.assign(c.aimTarget, { yaw: 0, pitch: 0, ik: this.move.kind === 'ascend' || this.move.kind === 'hang' || this.move.kind === 'wall' || this.move.kind === 'rope' ? 0 : 1, head: 0.5 });
        c.stanceTarget = 0; c.peekTarget = 0; c.hipTwistTarget = 0;
        this.state = this.move.kind;
        return;
      }
      root.rotation.y = this.facing;
      if (this.dodge) return; // (up over an edge into a roll: it has the body from here)
    }
    if (this.grappleState && this._updateGrapple(dt)) { root.rotation.y = this.facing; return; } // (onto the rope: the swing has the body from here)
    // The Cover button (player/cover.js): into cover, a dash to the next, or out; and cover by itself (_coverThink).
    if (inp.cover) { inp.cover = false; this.takeCover(camYaw); }
    else this._coverThink(dt, camYaw);

    // ---- triggers ------------------------------------------------------------------
    // Prone: Z lies down, and from lying down gets up into a crouch; Crouch gets up into a crouch too,
    // Jump all the way up.
    // Under something too low to stand (an open compartment of the TV unit): crouched, and you can't stand up.
    if (this.grounded && !this.crouched && !this.prone && !this.busy && this._lowRoof()) this.crouched = true;
    if (inp.prone) {
      inp.prone = false;
      this.leaveCover();
      if (this.prone) this._getUp(true);
      else this._goProne();
    }
    if (inp.crouch) {
      inp.crouch = false;
      if (this.cover && !this.cover.high && !this.cover.run) {} // (behind a low wall it's crouched already)
      else if (this.prone) this._getUp(true);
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
    if (inp.jump) {
      inp.jump = false;
      const l = this.ledge();
      if (l) { this._startLedge(l); return; }
      if (this.grounded && !this.busy) {
        if (this.crouched) { if (!this._lowRoof()) this.crouched = false; } else {
          this.vy = JUMP_SPEED;
          this.grounded = false;
          this._jumped = true; this._grabbed = false; // (a ledge may be caught on the way: _airLedge)
          this._airT = 0; c.airT = 0; // (time in the air: the arms and legs cycling, character._airCycle)
          // Running forward: a running jump (knees bent, pushed up, arms forward), running on in the air, and down
          // into a roll (_startLandRoll), straight back into the run.
          this._airRun = this._gaitNow === 'run' && this._dir === 'forward' && Math.hypot(inp.moveX, inp.moveY) > 0.5;
          if (this._airRun && c.has('run_jump')) { c.play('run_jump', { fade: RUN_JUMP.fade, timeScale: 0 }); c.actions.run_jump.time = RUN_JUMP.from; }
          else c.play('jump_up', { fade: this._airRun ? 0.12 : 0.08, once: true, timeScale: this._airRun ? 1.6 : 1.4 });
        }
      }
    }
    if (inp.reload) {
      inp.reload = false;
      // Reloading plays on the upper body only, so you can keep walking
      // (or crouch-walking) while you reload.
      if (!this.busy && !this.reloading && !this.healing && this.c.armed !== false && (!this.vitals || this.vitals.canReload())) {
        if (this.prone) {
          // Lying down the whole body reloads (the clip rolls onto its side).
          if (!this.busy && c.play('prone_reloading', { fade: 0.25, once: true, timeScale: 2, restart: true, onDone: () => { this.reloading = null; this.vitals?.finishReload(); this.onReloaded?.(); } })) this.reloading = 'prone_reloading';
        } else {
          const name = this.crouched && c.has('crouch_reload') ? 'crouch_reload' : 'reloading';
          if (c.playUpper(name, { timeScale: name === 'crouch_reload' ? 2.4 : 1.15, fade: 0.25, onDone: () => { this.reloading = null; this.vitals?.finishReload(); this.onReloaded?.(); } })) this.reloading = name;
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

    // ---- movement ------------------------------------------------------------------
    let mx = inp.moveX, my = inp.moveY;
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
    let moving = amount > 0;

    // Walk / run (with hysteresis: see locomotion.js; there is no sprint).
    let gait = this._gaitNow = pickGait(this._gaitNow ?? null, {
      amount, aim: inp.aim, walk: inp.walk, crouched: this.crouched, prone: this.prone, runToss,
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
      const still = !moving && this.grounded && !inp.aim && !inp.fire && !this._toss && !this.busy && !this.sky;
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
        if (moving || inp.aim || inp.fire || this._toss || this._turning) {
          this.facing += d * (1 - Math.exp(-(this._turning && !moving ? 8 : 14) * dt));
        }
      }
    }
    if (!moving) this._dirIdx = null;
    if (!moving) this._free = 1;
    root.rotation.y = this.facing;
    const turnRate = dt > 0 ? Math.atan2(Math.sin(this.facing - prevFacing), Math.cos(this.facing - prevFacing)) / dt : 0;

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
      const x0 = root.position.x, z0 = root.position.z;
      root.position.x = THREE.MathUtils.clamp(root.position.x + wx * speed * dt, -this.bounds, this.bounds);
      root.position.z = THREE.MathUtils.clamp(root.position.z + wz * speed * dt, -this.bounds, this.bounds);
      this.solids?.push(root.position, this.crouched, true);
      // How much of the move a wall let through (eased): pushing into it, the legs don't run on the spot.
      const free = speed * dt > 1e-5 ? Math.hypot(root.position.x - x0, root.position.z - z0) / (speed * dt) : 1;
      this._free += (Math.min(1, free) - this._free) * (1 - Math.exp(-BLOCKED.ease * dt));
      // Forward and forward-left / forward-right: the forward clip with the hips turned that way.
      const a = Math.atan2(Math.sin(ang), Math.cos(ang));
      if (dirName.startsWith('forward')) { twist = THREE.MathUtils.clamp(-a, -TWIST_MAX, TWIST_MAX); dirName = 'forward'; }
    }

    // ---- vertical --------------------------------------------------------------------
    // On a floor: up a step, down a step, or off the edge.
    if (this.grounded && this.solids) {
      const g = this.solids.ground(root.position.x, root.position.z, root.position.y);
      // (going down stairs: down each step, not a little fall off every one)
      if (g >= root.position.y - (this._stairOn === 'down' ? STEP_UP + 0.05 : 0.3)) root.position.y = this._stairOn ? this._stairRamp(g, dt) : g;
      else { this.grounded = false; this.vy = 0; this._peakY = root.position.y; }
    }
    if (this._skid) { // pulled up short of cover: sliding to a stop
      const S = this._skid;
      if ((S.t -= dt) <= 0 || !this.grounded) this._skid = null;
      else { const k = S.t / S.dur; root.position.x += S.x * k * dt; root.position.z += S.z * k * dt; this.solids?.push(root.position, false, true); }
    }
    if (this._fling) { // carried on out of a window
      if (this.grounded || (this._fling.t -= dt) <= 0) this._fling = null;
      else { root.position.x += this._fling.x * dt; root.position.z += this._fling.z * dt; this.solids?.push(root.position, false, true); (this._landV ??= { x: 0, z: 0 }).x = this._fling.x; this._landV.z = this._fling.z; }
    }
    if (!this.grounded) {
      // A ledge in reach of the hands: caught (mantling).
      const hl = this._airLedge();
      if (hl) { this._startHang(hl); return; }
      const floor = this.solids ? this.solids.ground(root.position.x, root.position.z, root.position.y) : 0;
      if (this.vy < 0 && !this.move && !this.prone) this.c.fallT = this._fallT = fallT + dt;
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
      this.vy -= GRAVITY * dt;
      root.position.y += this.vy * dt;
      if (root.position.y > this.roof) { root.position.y = this.roof; this.vy = Math.min(0, this.vy); } // (head under the ceiling)
      this._peakY = Math.max(this._peakY, root.position.y);
      if (root.position.y <= floor) {
        root.position.y = floor;
        this.vy = 0;
        this.grounded = true;
        const fell = this._peakY - floor;
        this._peakY = 0;
        this.c.ropeAir = null; // (off the rope: down)
        this.onLand?.(fell); // how far it fell (fall damage)
        this.c.land?.(fell, moving); // the body dips and springs back
        if (this.dead) return;
        // A jump on the sprint: the knees take it and it goes straight on into a forward roll, and up running.
        const airRun = this._airRun;
        this._airRun = false; c.airRun = false; this._jumped = false; this._vault = false; c.airT = 0;
        // (Not into a wall close ahead, as after jumping at one too high to catch: it just lands.)
        const fw = _f.set(Math.sin(this.facing), 0, Math.cos(this.facing));
        let wall = this.solids?.raycast(_o.set(root.position.x, root.position.y + 0.5, root.position.z), fw, 1.8);
        const ropeRoll = this._ropeRoll; this._ropeRoll = false;
        const landV = this._landV; this._landV = null;
        // (off the rope at a wall (up one and back down): rolled the other way, away from it)
        if (ropeRoll && wall) { this.facing = wrap(this.facing + Math.PI); fw.negate(); wall = this.solids?.raycast(_o.set(root.position.x, root.position.y + 0.5, root.position.z), fw, 1.8); }
        const ropeFast = ropeRoll && (Math.hypot(landV?.x ?? 0, landV?.z ?? 0) > ROPE_REAL.roll || fell > ROPE_REAL.fall); // (off the rope: a roll only coming in fast or from high)
        if (airRun && (fell > LAND_ROLL_MIN || ropeFast) && !wall && !this.prone && c.has(ROLL_CLIP.name)) { this._startLandRoll(); return; }
        // (a short drop: the knees take it (Character.land), nothing else stops; only a big one plays the clip)
        if (!moving && fell > LAND_CLIP) this._oneShot('jump_down', 0.08, 2);
      }
    }

    // ---- shooting ----------------------------------------------------------------------
    this.fireTimer -= dt;
    const empty = this.vitals && this.vitals.mag <= 0;
    // Magazine empty: pulling the trigger reloads instead.
    const armed = this.c.armed !== false; // not with the rifle on the back
    // Both guns fire while the trigger is held (the pistol at its own, slower rate: fireInterval).
    const semi = c.rifle?.userData.gun === 'pistol'; // (only for its prone firing clip)
    this._prevFire = inp.fire;
    if (inp.fire && empty && armed && !this.reloading && !this.busy && !this.healing && this.vitals.canReload()) inp.reload = true;
    const shooting = inp.fire && armed && !empty && !this.busy && !this.reloading && !this.healing && !(this.prone && moving) && !(this.cover && !this.cover.run && this.cover.popClear === false);
    if (shooting && this.fireTimer <= 0) {
      this.fireTimer = this.fireInterval ?? FIRE_INTERVAL;
      this._lastShot = 0;
      if (this.vitals) this.vitals.mag--;
      c.muzzleFlash();
      this.shotFired = true; // read by main.js for camera kick
    }

    // ---- procedural posture -------------------------------------------------------------
    const t = c.aimTarget;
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
    c.trigger = !!(inp.aim || shooting) && !this.reloading; // (the index finger on the trigger: aiming or shooting)
    if (this.reloading) Object.assign(t, { yaw: 0.5, pitch: 0, ik: 0, head: 0.6 });
    else if (this.healing) Object.assign(t, { yaw: 0.4, pitch: 0, ik: 1, head: 0.3 });
    else if (this._toss) Object.assign(t, { yaw: 0, pitch: 0, ik: 0, head: 0.6 });
    else if (!this.grounded) Object.assign(t, { yaw: 1, pitch: 0.5, ik: 1, head: 1 });
    else if (this.cover && !this.cover.run && !inp.aim && !shooting) Object.assign(t, { yaw: 0, pitch: 0.2, ik: 1, head: 0.35 }); // (in cover: the body stays put, the head only glances round: the camera may be looking at the wall behind it)
    else Object.assign(t, { yaw: 1, pitch: inp.aim || shooting ? 1 : 0.75, ik: 1, head: 1 });
    c.stanceTarget = !moving && this.grounded && !this.busy && !this.reloading && !(this.cover && !this.cover.run) && !this._covSeq ? STANCE : 0;
    c.hipTwistTarget = this.grounded && !this.busy ? twist : 0;
    c.headTravelTarget = inp.aim || shooting ? 0 : 1;
    // Peeking round a corner: lean the upper body (not while jumping or busy).
    c.peekTarget = this.grounded && !this.busy ? inp.peek || this._coverLean() : 0;
    const speedK = moving ? Math.min(1, SPEED[gait] / 4.6) : 0;
    c.leanTarget = THREE.MathUtils.clamp(-turnRate * 0.05, -0.14, 0.14) * speedK;
    this.exert = THREE.MathUtils.clamp(this.exert - 0.06 * dt, 0, 1);
    c.breathRate = 0.28 + this.exert * 0.55;

    // ---- animation ---------------------------------------------------------------------
    this._moving = moving; this._gait = gait; this._dir = dirName; // for startGrenade (a throw on the run)
    if (this.busy) return;
    if (c.ropeLetGoPose) { this.state = 'rope let go'; return; } // (the swing clip's own let-go a moment: character.js)
    // (Against a wall: standing, pushing straight into it; walking, sliding slowly along it.)
    const animMoving = moving && (!this.grounded || this._free > BLOCKED.stand);
    const animGait = this.grounded && this._free < BLOCKED.walk && gait === 'run' ? 'walk' : gait;
    const st = this._stairs(dt, animMoving && this.grounded ? SPEED[animGait] * (this._stairK ?? 1) : 0);
    let { clip, timeScale: scale, arms } = locomotionClip({
      stairs: st.on, climb: st.climb,
      grounded: this.grounded, vy: this.vy, current: c.currentName, moving: animMoving, gait: animGait, dir: dirName, crouched: this.crouched,
      aim: inp.aim, fire: inp.fire, shooting, turning: this._turning, turnRate, has: (n) => c.has(n), handsEmpty: !!(c.rifleGone || c.holstered || c._rifleHidden), airRun: !!this._airRun,
    });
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
    else if (clip !== c.currentName) c.play(clip, { fade: clip.startsWith('jump') ? 0.1 : clip.startsWith('stairs') ? 0.15 : 0.2, timeScale: scale });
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
  // Cover by itself (Settings › Auto cover; COVER_AUTO): the cover that shields from a shooter looked for; running
  // straight at a wall takes cover at it (assist and full); standing still under fire runs to cover (full).
  _coverThink(dt, camYaw) {
    const A = COVER_AUTO, inp = this.input, p = this.c.root.position;
    this.threat.t += dt; this._coverCool = Math.max(0, this._coverCool - dt);
    const free = this.solids && this.grounded && !this.cover && !this.busy && !this.move && !this.dodge && !this.dead && !this.prone && !this.sky && !this.grappleState && !this.healing && !this._toss && !this._covSeq;
    if ((this._seekT -= dt) <= 0) {
      this._seekT = A.every;
      this.seekTarget = free && this.underFire ? seekCover(this.solids, p, this.threat.at, A.seek) : null;
    }
    const mode = this.autoCover;
    if (mode !== 'assist' && mode !== 'full') { this._snapT = 0; this._stillT = 0; return; }
    const ok = free && this._coverCool <= 0 && !inp.aim && !inp.fire && !this.reloading;
    const mx = inp.moveX, my = inp.moveY, amount = Math.min(1, Math.hypot(mx, my));
    // Running straight at a wall a step off: into cover at it.
    if (ok && amount > 0.6) {
      if ((this._snapCheck -= dt) <= 0) {
        const fx = Math.sin(camYaw), fz = Math.cos(camYaw), wx = (fx * my - fz * mx) / amount, wz = (fz * my + fx * mx) / amount;
        // (looked for further out the faster it goes, so the hold is done about snapReach out)
        const v = this.c._mo ? Math.hypot(this.c._mo.v.x, this.c._mo.v.z) : 0;
        const c = findCover(this.solids, p, wx, wz, A.snapReach + v * A.snapHold, this.underFire ? this.threat.at : null);
        const into = c ? -(c.n.x * wx + c.n.z * wz) : 0;
        this._snapHit = into >= A.snapDot ? c : null;
        this._snapCheck = 0.06;
        if (!this._snapHit) this._snapT = 0;
      }
      if (this._snapHit && (this._snapT += dt) >= A.snapHold) {
        const c = this._snapHit; this._snapHit = null; this._snapT = 0;
        const v = this.c._mo ? Math.hypot(this.c._mo.v.x, this.c._mo.v.z) : 0, ok = this._takeCoverAt(c, camYaw), R = this.cover?.run;
        // (the run carried on into it: as fast as it was going, so a full run still slides or hits the wall)
        if (R) { R.sp = v; R.t = COVER_RUN.slideRun; if (v >= SPEED.run * 0.9) R.fastT = COVER_RUN.hitRun; }
        return ok;
      }
    } else { this._snapT = 0; this._snapHit = null; }
    // Full: shot at and standing still: off to the cover that shields (never out at the shooter: seekCover).
    if (mode === 'full' && ok && amount < 0.1 && this.seekTarget && this.seekTarget.dist <= A.full) {
      if ((this._stillT += dt) >= A.still) { this._stillT = 0; this.onCover?.('auto', p); return this._takeCoverAt(this.seekTarget, camYaw); }
    } else this._stillT = 0;
    return false;
  }
  // The Cover button: into cover (running to it if it's a step or more away), from cover a dash to the next one,
  // or out of cover.
  takeCover(camYaw) {
    const A = this.coverAction(camYaw);
    if (!A) return false;
    if (A.kind === 'leave') { this.leaveCover(true); return false; }
    const ok = this._takeCoverAt(A.c, camYaw);
    if (ok && A.kind === 'swap' && this.cover?.run) { this.cover.run.via = A.via; this.cover.run.dash = true; this.onCover?.('swap', this.c.root.position); }
    return ok;
  }
  // A swing's path (the hands' points, swingArc) that brings the feet down to the ground (or a floor) on the way:
  // past the first few points (the take-off), the feet closer than ROPE_GROUND.clear above what's under them.
  arcTouchesGround(arc, n = arc.length) {
    if (!this.solids) return false;
    for (let i = ROPE_GROUND.from; i < n; i++) {
      const p = arc[i], feet = p.y - GRAPPLE.hands;
      if (feet - this.solids.ground(p.x, p.z, feet + 0.5) < ROPE_GROUND.clear) return true;
    }
    return false;
  }
  // Take (or, in cover, dash to) a given cover: a ring tapped on a phone (main.js worldTap).
  coverTo(c, camYaw) {
    if (!c || this.dead) return false;
    const was = !!this.cover, ok = this._takeCoverAt(c, camYaw);
    if (ok && was && this.cover?.run) this.cover.run.dash = true;
    return ok;
  }
  // What the Cover button does now (its label: main.js): { kind, c (the cover it goes to), label }:
  // out of cover 'take' (the cover ahead, or at the crosshair) or 'seek' (shot at: the cover that shields);
  // in cover 'swap' (at an edge, looking round it: to the face beyond the corner), 'dash' (to the cover the camera
  // points at) or 'leave'; null: nothing (running to cover, or no cover).
  coverAction(camYaw) {
    const C = this.cover;
    if (C?.run) return null;
    if (!C) {
      const c = this.coverAhead(camYaw);
      if (this.seekTarget && (!c || !c.safe)) return { kind: 'seek', c: this.seekTarget, label: 'Cover from fire' };
      return c ? { kind: 'take', c, label: c.high ? 'Take cover' : 'Take cover (low)' } : null;
    }
    const gp = this._gapCover(camYaw, true);
    if (gp) return { kind: 'dash', c: gp, label: 'Dash across the gap' };
    const sw = this._cornerCover(camYaw);
    if (sw) return { kind: 'swap', c: sw.c, via: sw.via, label: 'Swap corner' };
    const c = this.coverAhead(camYaw);
    if (c) return { kind: 'dash', c, label: 'Dash to cover' };
    return { kind: 'leave', label: 'Leave cover' };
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
    this._coverCool = COVER_AUTO.cool; this._snapT = 0; this._stillT = 0;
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
        if (v > 1 && d > 0.01) { this._skid = { x: dx / d * v, z: dz / d * v, t: COVER_RUN.skid, dur: COVER_RUN.skid }; this.c.land?.(Math.min(0.6, v * 0.2), true); this.onCover?.('skid', p, { speed: R.sp }); }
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
    this.solids.push(p, this.crouched, true);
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
    if (!this.grounded || this.busy || this.move || this.reloading || this.healing || this.dead) return false;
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
      root.position.x = THREE.MathUtils.clamp(root.position.x + Math.sin(this.facing) * v, -this.bounds, this.bounds);
      root.position.z = THREE.MathUtils.clamp(root.position.z + Math.cos(this.facing) * v, -this.bounds, this.bounds);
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
  startGrenade() {
    if (!this.grounded || this.busy || this.reloading || this.healing || this.dead) return false;
    // Lying down: thrown from the ground. Running (or sprinting) forwards: thrown on the run.
    const onRun = !this.prone && !this.crouched && this._moving && this._dir === 'forward' && this._gait === 'run' && this.c.has('run_throw_grenade');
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
    // (on the rope, or throwing it: it's let go of)
    if (this.move?.kind === 'rope') { this._ropeGunBack(); this.rope?.letGo(); this.c.climbPose = null; this.move = null; this.grounded = false; }
    if (this.grappleState) { this.grappleState = null; this.busy = null; this.rope?.reel(); this.c.ropeLook = null; this.c.ropeReach = 0; this.c.ropeAim = 0; }
    const wasProne = this.prone;
    // Going at a run: the body carries on a little the way it went as it falls (DEATH_SLIDE), and falls forwards.
    const v = this.c._mo?.v, sp = v ? Math.hypot(v.x, v.z) : 0;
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
    if (this.c.startRagdoll({ from, power, back: clip === 'death_from_the_back', vel: this._deadV ? new THREE.Vector3(this._deadV.x, 0, this._deadV.z) : undefined })) { this._deadV = null; this.c.play(this.c.has(clip) ? clip : 'death_from_the_back', { fade: 0.15, once: true }); return; }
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
    this.c.stopRagdoll?.();
    this._deadV = null;
    if (this.c.deadProne) { this.c.deadProne = false; this.c.prone = false; }
    if (this.sky) { this.sky = null; this.c.skyPose = 0; this.onSky?.('off'); }
    this.busy = null;
    this.state = 'idle';
    this.c.play('idle', { fade: 0.3 });
  }
}
