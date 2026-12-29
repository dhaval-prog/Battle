// The soldier: model + animation mixer + rifle + muzzle flash, plus the
// procedural touches on top of the Mixamo animations:
//  - upper body turns so the rifle points at the crosshair, head looks there too
//  - left hand stays on the rifle's front grip (two-bone IK)
//  - legs stand less sideways when standing still
//  - breathing, leaning into turns, bouncing hair, rifle recoil
//  - feet planted on uneven ground (foot IK: hips down to the lower foot, each foot up or down to the floor under
//    it and tilted to its slope), the body swaying with its own momentum (speeding up, stopping, turning), and the
//    head looking round where the camera looks when not aiming
//  - spring bones (player/springBones.js): the hair (made here: the models' hair is part of the head) and worn
//    armour's front swing and settle with the body's moves
import * as THREE from 'three';
import { makeNewGun, NEW_GUNS, makeScope, scopeFits, fitSniper8, SCOPE_COLOUR, hasFileGun } from '../world/newGuns.js';
import { rollShape } from './roll.js';
import { tintPants } from './pants.js';
import { dressUp } from './look.js';
import { cartoon } from './cartoon.js';
import { contactShadow, BAKED } from '../fx/bakedAO.js';
import { dualQuatSkinning } from './dqskin.js';
import { addSpringBone, weightIn } from './springBones.js';
import { steadyHead, shoulders } from './headShoulders.js';
import { spine, newSpineState, posture, newPostureState } from './spine.js';
import { FOOT_SPEED, WARP, cadenceOf } from './gaitFit.js';
import { STRAFE_JUMP } from './locomotion.js';
import { Ragdoll } from './ragdoll.js';
import { fingerChains, restTurns, solveGrip, gripKey } from './handGrip.js';
import { buildRifle } from './rifle.js';
import { createMuzzleFlash, FLASH_TIME } from '../fx/muzzle.js';
import { GUN_STYLE } from '../fx/style.js';
import { makeInjector, setDose, INJECTOR } from '../world/injector.js';
import { createHealAura } from '../fx/healAura.js';
import { flashLights } from '../fx/flashlights.js';
import { PRONE_TOSS } from './prone.js';
import { TURN_CLIPS, stripTurnYaw } from './turnStep.js';
import { meleeTimes, meleeCurve } from './melee.js';
import { makeRig } from './rigExtras.js';
import { newActionState, clipBoost, readyBody, scan, gunSway, stopKick } from './action.js';
import { newBodyDyn, dashKick, stumbleKick, windKick, landCarryKick, dynHips, dynUpper, dynArms } from './bodyDyn.js';
import { runStyle, newRunStyleState } from './runStyle.js';
import { GRIP, marksNow, reloadAt, limitWrist, pushOut, clearBody } from './gunGrip.js';
import { sampleLegs, bestStart, legsNow } from './poseMatch.js';
const PUSH_EVERY = 3; // (the palms kept out of the gun: worked out every this many frames: _clearGun, _leftArmTo)
import { breathe, recoilArm, setupHands, fingerLife, hitPart, partSprings, kickPart, hitLimbs } from './rigLife.js';

export const HAIR_COLOUR = 0xbdae8c;

const DEG = Math.PI / 180;
// Barrel direction relative to the body in the firing pose (Mixamo's rifle
// stance has the body turned ~40° right; the gun points just right of ahead).
const RIFLE_YAW = -12 * DEG;
// The gun's front grip, in gun space (origin at the pistol grip, barrel +Z), if its model doesn't mark it ("gripL").
const FRONT_GRIP = new THREE.Vector3(0, 0.01, 0.23);
// The gun's kick you can see (each shot, x the gun's kick and less through the sight: main.js recoilScale): m back
// into the hand and up, radians the muzzle rises, twists and rolls (each shot its own way), how fast it settles
// (/s), and a buzz while held shaking (m).
export const GUN_KICK = { back: 0.095, up: 0.01, pitch: 0.1, twist: 0.03, roll: 0.05, settle: 15, buzz: 0.0035 };
const PEEK_ANGLE = 37 * Math.PI / 180; // sideways lean when peeking (at the chest and head)
// How it's shared down the spine: more of it low, so a deep lean bends the whole back, not just the chest.
const SPINE_SHARE = [['Spine', 0.3], ['Spine1', 0.35], ['Spine2', 0.35]];
// A melee strike's pose (_meleePose): the upper body's turn and lean (rad), a punch's and a rifle-butt strike's;
// the gun thrust out (m, gun space: buttOut forward, buttUp up) and tipped (rad, buttTip: the stock leading).
const MELEE_POSE = { twist: 0.75, lean: 0.22, buttTwist: 0.6, buttLean: 0.3, buttOut: 0.5, buttUp: 0.16, buttTip: 0.2 };
const _mpF = new THREE.Vector3(), _mpR = new THREE.Vector3(), _mpU = new THREE.Vector3(), _mpA = new THREE.Vector3(), _mpB = new THREE.Vector3();

// Feet on uneven ground (_footIK): each foot at most `up` m up or `down` m down from where the clip has it; the hips
// down by at most `drop` m (to the lower foot); a foot tilted to the floor's slope by at most `tilt` rad; a foot this
// far (m) above its rest height counts as lifted (a step), and is lifted with the floor but not tilted.
export const FOOT_IK = { up: 0.35, down: 0.3, drop: 0.28, tilt: 0.45, lifted: 0.14, ease: 14, gap: 0.1, reach: 0.06, toe: 0.7 };
// Far soldiers' feet (Character.lite: _footLite): the floor under each foot looked up only every `every` updates
// (their updates are already every 2nd to 4th frame), each foot reaching it with a two-bone leg solve, the hips
// lowered to the lower foot. No foot locking, stride fitting or toe tilt: a slope or a step reads right from afar.
export const FOOT_LITE = { every: 3, ease: 10 };
// Standing still: the weight shifts from foot to foot over `period` s, the hips `side` m over, the pelvis tipped by
// `tip` rad a metre of it.
export const IDLE_SHIFT = { period: 9, side: 0.018, tip: 1.6 };
// Dead: the body tipped to lie along the slope under it (rad most) from `from` to `to` of the fall, the ground
// measured `span` m round the hips; killed lying down, the neck and head down by so much (rad), the arms slack.
export const DEAD_POSE = { from: 0.45, to: 0.95, span: 0.45, most: 0.6, neck: 0.25, head: 0.35, arms: 0.15 };
// Hit: the chest's give (rad/s at the start), the turn and the tip as shares of it, the spring (stiffness, damping).
// In the air on a plain jump or fall (_airLife): the jump's clip (jump_loop) is one held pose, the same going up
// as coming down. A person's knees come up on the way up (tuck, rad at the hip and the knee) and the chest leans in
// (lean); coming down the chest straightens (back) and the head looks down for the ground (look); falling longer
// than `long` s, free arms come up and out for balance (arms, rad), moving a little (flail, rad at `rate` Hz).
// Run off an edge (offEdge): no tuck (it didn't jump), the body leaning on forward (carry, rad, at a sprint's pace)
// for the first part of the fall. Falling past `mill` s, the free arms going round slowly for balance (millAmt rad
// forward and back, out with it, at millRate Hz). The last `prep` s before touching down: getting ready for the
// ground, the free arms forward (prepArms rad), the head down (prepLook) and the chest over (prepLean); the legs
// reach down for it (_updateFall).
export const AIR_LIFE = { tuck: 0.32, knee: 0.5, lean: 0.08, back: 0.05, look: 0.3, long: 0.45, arms: 0.75, flail: 0.12, rate: 1.6,
  carry: 0.16, mill: 1.0, millAmt: 0.85, millRate: 0.85, prep: 0.22, prepArms: 0.7, prepLook: 0.18, prepLean: 0.06 };
// Landing from a height (landPose, from the controller's FALL_LAND): the hips down `depth` m (the knees taking it,
// the feet where they touched down, standing `stagger` m one ahead of the other), the chest over `pitch` rad, the
// head nodding on (nod rad) and back, free arms forward (arms rad) and out (out); down in `down` s, up by `dur` s;
// on the move `moving` of it. hard (standing still, from 2.5 m): down onto one hand, further down (hand m) and over
// (handPitch), tipped to the hand's side (tip rad), the hand `reach` m ahead of the hips and out to its side; held `hold` s (holdHigh from 5 m), up
// by durHard (durHigh). With a gun in the hands, the arms keep it (only the other hand goes down).
// Falling down a wall face (_wallPose; the controller's WALL_SLIDE): the hands flat on it (both with empty hands;
// with a gun, the other hand), `handUp` m over the shoulders and `handOut` m out to each side, `palm` m off it;
// one foot braced against it (brace: of the leg's length below the hip; `toe` m off it), the other leg hanging
// (hang, `away` m off it); the chest leaning back off it (back, rad) and the head looking down past the shoulder
// (look, rad). Eased in at `in`/s, out at `out`/s, and let go `land` s before the ground (the legs then meet it).
// The in-air clip (jump_loop) held still on one frame (s into its 1 s loop), as the layers over it expect: played
// on, it looped through a fold of the body sideways at the waist near its loop point (the head down to the hips'
// height in a long fall).
export const JUMP_HOLD = 0.42;
// A hand on a wall (Character._wallTouch): `up` m over the shoulder, `ahead` of it along the wall, the palm `palm` m
// off it; no further than `reach` from the shoulder; the side hand at `weight` (resting on it, not pressed flat), both
// out `spread` m apart when braced on one ahead. Rates in, slapped out to one ahead, and off.
export const WALL_HAND = { up: -0.05, ahead: 0.2, palm: 0.035, reach: 0.68, weight: 0.85, spread: 0.24, in: 6, slap: 22, out: 5 };
export const WALL_POSE = { handUp: 0.12, handOut: 0.2, palm: 0.04, brace: 0.62, toe: 0.07, hang: 0.9, away: 0.14, back: 0.12, look: 0.35, turn: 0.25, in: 9, out: 6, land: 0.2 };
export const LAND_POSE = { down: 0.08, dur: 0.45, depth: 0.24, pitch: 0.35, nod: 0.2, arms: 0.75, out: 0.3, stagger: 0.09, moving: 0.65,
  hand: 0.56, handPitch: 1.2, hold: 0.28, holdHigh: 0.55, durHard: 0.8, durHigh: 1.1, reach: [0.42, 0.17], tip: 0.3 };
// Lying still (_proneLife): the prone clip barely moves. The weight rolls slowly from side to side (roll, rad, over
// `period` s), a lower leg lifts off the ground now and then (lift, rad at the knee, every `every` s or so, for
// `hold` s), and the head looks round a little (look, rad) when not aiming.
export const PRONE_LIFE = { roll: 0.045, period: 7.5, lift: 0.55, every: 9, hold: 3.5, look: 0.12 };
// Killed: how fast (m/s) the body is pushed the way the shot went (at the chest) or a blast (at the hips, and up).
export const RAG_PUSH = { shot: 2.2, blast: 3.5 };
export const HIT_KICK = { v: 4, turn: 0.8, tip: 0.5, k: 170, zeta: 0.55 };
// Planted feet kept where they were put down (_footIK): a foot planted past `plant` with the body going slower
// than `speed` (m/s) stays where it landed while the clip's foot slides (a blend, a stop, a turn on the spot),
// until it lifts (under `lift`) or the clip's foot is `slip` m away; `on`/`off`: how fast it holds and lets go.
// The stride centred (_footIK): going faster than `from` m/s (fully by `from` + `full`), each foot's average place
// along the way it goes (over `avg` s) is moved to the two feet's average, at most `most` m.
// Facing straight (_straight): in these clips, on its feet and not aiming, the shoulders' average turn off the body's
// way (over `avg` s) is twisted back out, at most `most` rad, eased in and out at `ease` /s.
export const STRAIGHT = { clips: /^(idle|walk_|run_)/, avg: 0.8, most: 0.7, ease: 5 };
export const STRIDE_EVEN = { from: 1, full: 1.5, avg: 0.6, most: 0.15 };
// On a flight of stairs (the controller's c.stairOn): each foot put down on a step is moved along the flight to the
// middle of that step (the floor looked at every `scan` m, up to `look` m each way, for where it changes by more than
// `edge` m; moved at most `most` m), so no heel or toe hangs over an edge; and the foot is set at the floor's height
// where it's held, not where the clip's foot would be.
export const STAIR_FEET = { scan: 0.03, look: 0.36, edge: 0.04, most: 0.22 };
// Turning on the spot (aiming, or standing): a planted foot keeps pointing the way it was put down while the body
// turns over it (up to `twist` rad), and when the turn pulls it too far it steps (lifted `lift` m over `time` s)
// to where the clip has it, rather than sliding over the floor; one foot at a time (the other waits, up to `wait`
// times its slip), so the feet shuffle round. Only below `speed` m/s.
export const TURN_FEET = { twist: 0.6, lift: 0.07, time: 0.22, wait: 1.8, speed: 0.6 };
export const FOOT_LOCK = { plant: 0.9, lift: 0.5, speed: 2.2, slip: 0.14, on: 22, off: 12,
  // On the move too (Character.lockAll): each foot held where it touched down for as long as it's down, at any pace
  // up to `fast` m/s, so it never slides under the body however the clip's stride and the body's speed differ: put
  // down past `plantFast` (a running foot doesn't sink as low as a standing one), let go as it lifts, or once the
  // clip's foot is `slip` + `slipPer` x the speed away (a clip far off the pace); held at `onFast` /s.
  // (`fastFrom`: below this the walking rules, a walking foot being put down slowly, heel then toe.) Faster, a foot
  // counts as down by its step's phase, not only its height: low (past `plantFast`) and the clip's foot all but still
  // over the ground (under `still` x the body's speed + `stillAdd` m/s: a foot in the air moves at about twice the
  // body's speed); it's up again under `liftFast`.
  fast: 9.5, fastFrom: 2.0, brakeFrom: 3, plantFast: 0.45, liftFast: 0.25, still: 0.45, stillAdd: 0.3, slipPer: 0.035, onFast: 45 };
// The body's own momentum (_momentum): a spring that leans the chest into speeding up and back on stopping,
// sideways on a quick change of way, overshooting a little; the head steadied against it.
// The hair's springs (_makeHairSprings): the top of the hair from `top` (of the head's height over its joint:
// from..to), the back from `back` and behind the middle by `behind` (of the head's half depth); the most of a
// vertex they take.
export const HAIR_SPRING = { top: [0.6, 0.98], back: [0.3, 0.78], behind: [0.15, 0.75], most: 0.45 };
// Worn armour's spring (addGearSpring): its lower part (from `low` of its height up from the bottom: weight full
// at low[0], none at low[1]), in front (`front`, of its half depth), pivoting `pivot` of the way up; the most of
// a vertex it takes.
export const GEAR_SPRING = { low: [0.05, 0.45], front: [0.1, 0.7], pivot: 0.55, most: 0.6 };
export const MOMENTUM = { pitch: 0.015, roll: 0.011, max: 0.2, k: 90, c: 11, head: 0.6 };

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3(); // the turn axis (_turnAxis)
const _sq = { p: new THREE.Quaternion(), l: new THREE.Quaternion() };
const _hv6 = new THREE.Vector3(), _v7 = new THREE.Vector3(), _hm = { a: new THREE.Matrix4(), b: new THREE.Matrix4() }; // (_handTo)
// Clips made with the arms free (no rifle held): with empty hands the arms are left to them (_updateHolster).
const FREE_ARMS = new Set(['run_empty', 'skydive', 'skydive_2', 'roll', 'dive_roll', 'run_jump', 'hang_push', 'hang_idle', 'rope_hang', 'stairs_up', 'stairs_down']);
// (Lying down the prone clips move the arms too: crawling on the elbows, also with empty hands.)
// Running with empty hands (locomotion.js `arms`): the legs play the gun run (`legs`), the same pace, step and
// stance as with a gun, and the arms (and chest) swing free over it from `clip`, kept in step with the legs:
// `offset` is where in `clip` the left foot is furthest forward less where it is in `legs` (cycle fractions).
const ARMS_RUN = { clip: 'run_empty', legs: 'run_forward', offset: 0.234 - 0.328, fade: 10 };
const _m1 = new THREE.Matrix4();
const _flashP = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _q4 = new THREE.Quaternion();
const _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _t3 = new THREE.Vector3(), _t4 = new THREE.Vector3();
const _lg = { axis: new THREE.Vector3(), k: new THREE.Vector3(), t: new THREE.Vector3(), w: new THREE.Vector3() };
const TWIST_SHARE = 0.8; // how much of the hand's twist the forearm takes (a real forearm takes most of it)
const TWIST_WRIST = 0.45; // the most twist (rad) left at the wrist itself: past it the forearm takes the rest
// Joint limits for the arm IK: the arm never reaches out quite straight (a locked elbow snaps), and the
// elbow never folds tighter than this (the forearm would go into the upper arm).
const REACH = 0.96, ELBOW_MIN = 32 * DEG; // (an arm never locked quite straight: a locked arm reads as stretched)
// Empty hands hanging at rest (_hangArms): how far the hand reaches (of the arm's length: a little bent at the
// elbow), out from the shoulder (of the arm's length, plus `hips` of the hip joints' width) and forward.
// Standing still with empty hands (_hangArms), and crouched still the same: the arms up in an L, a loose guard. Each upper arm down by the
// side, the elbow bent about square and pointing down, the forearm tilted up (tilt, deg above level) and closed in
// towards the middle (close: of the arm's length, inward from the shoulder line), the hand a loose fist (curl),
// the palm facing in. in (/s): how fast it comes and goes.
// The running jump's clip (run_jump): its leaps in the air, [from, to] (s), where the hips' height is put on a
// straight line from where it leaves the ground to where it touches down (the jump itself lifts the body).
// Clips made empty-handed that, with a gun in the hands, get the upper body of a gun clip over them (_updateJumpGun):
// the running jump (the gun jump's arms), running up and down stairs (the gun run's).
const GUN_OVER = { run_jump: 'jump_loop', stairs_up: 'run_forward', stairs_down: 'run_forward' };
const RUN_JUMP_LEAPS = [[0.45, 1.13], [1.33, 1.767]];
function flatLeaps(t, leaps) {
  const T = t.times, v = t.values, at = (x) => { let i = 0; while (i < T.length - 1 && T[i + 1] < x) i++; const u = T[i + 1] > T[i] ? Math.min(1, Math.max(0, (x - T[i]) / (T[i + 1] - T[i]))) : 0; return v[i * 3 + 1] + (v[(i + 1) * 3 + 1] - v[i * 3 + 1]) * u; };
  for (const [a, b] of leaps) {
    const ya = at(a), yb = at(Math.min(b, T[T.length - 1]));
    for (let i = 0; i < T.length; i++) if (T[i] > a && T[i] < b) v[i * 3 + 1] = ya + (yb - ya) * (T[i] - a) / (b - a);
  }
}
const GUARD = { tilt: 55, close: 0.1, fwd: 0.42, out: 0.04, curl: 0.6, in: 6 };
const _gd = { f: new THREE.Vector3(), n: new THREE.Vector3() };
const _ik = { qa: new THREE.Quaternion(), qb: new THREE.Quaternion(), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), dir: new THREE.Vector3(), pd: new THREE.Vector3(), elbow: new THREE.Vector3(), reach: new THREE.Vector3(), u: new THREE.Vector3(), v: new THREE.Vector3() };
const HANG = { reach: 0.94, out: 0.12, hips: 0.12, fwd: 0.06, knee: [0.1, 0.06, 0.03], // knee: crouched, the hand ahead of / above / out from the knee (m)
  // Moving with empty hands (walking, strafing, backing up: the clips made for a rifle): each arm swings against the
  // leg on its side, from where the feet actually are (the arm across from the foot ahead goes forward), so it's in
  // step with any clip at any pace: `swing` of the feet's gap along the body's way, at most `most` of the arm's
  // length, from `from` m/s (fully by `full` more); swung forward, the hand rises (`lift` of the swing: the elbow
  // bends) and swung back, it goes a little out (`back`).
  swing: 0.55, most: 0.32, from: 0.3, full: 1, lift: 0.35, back: 0.15 };
// Falling (character._updateFall): the legs' weight from `from` to `to` seconds coming down; how far down they
// reach (of their length), how far apart (m), how far one foot is ahead of the other and both ahead of the hips.
const FALL_LEGS = { from: 0.08, to: 0.4, w: 0.85, reach: 0.9, wide: 0.07, split: 0.09, ahead: 0.04 };
// The same coming down off a jump on the sprint (airRun): sooner, out from the running cycle, both feet reaching a
// little out in front for the ground (knees soft, to take it and go into the roll).
const AIR_LEGS = { from: 0.04, to: 0.26, w: 0.75, reach: 0.86, wide: 0.08, split: 0.07, ahead: 0.2 };
// In the air on a running jump (_airCycle): the arms and legs going round and round, alternating, like pedalling a
// bicycle in the air (each foot up and forward, down and back; each arm half a turn from its own side's
// leg, as running). in (s): eased in from the take-off; rate: turns a second; w: how much; the legs (of their
// length): the middle of each foot's circle below the hip (down) and ahead of it (fwd), its size forward-back (rf)
// and up-down (ru), the feet apart (wide, m); the arms (hands free): one swing over the whole jump, timed from
// the take-off to the landing (p, from the height and the fall), each arm through its keys (lead, trail):
//  1. launch and upward reach: the lead arm slightly back (-15) and the other bent forward, both a little out (10);
//  2. apex: the lead arm reaching forward to about shoulder height, the other back and down, both a little out
//     for balance;
//  3. downward swing: the lead arm coming down and back past the hip, the other forward;
//  4. before landing: both 15 forward and 10 out, settled for the ground.
// Coming into it from the jump's own arms over `ease` s; the chest turned with the arms (twist: deg, the lead
// arm's shoulder forward with it), the shoulder up with the arm overhead (shrug: deg); the hands trailing the way
// they go (lag: deg at most). land (s): this long before touching down, the legs' circles ease into reaching for
// the ground (AIR_LEGS); out (/s): how fast it lets go once down.
const AIR_CYCLE = {
  in: 0.12, rate: 2.3, w: 0.9,
  leg: { down: 0.7, fwd: 0.12, rf: 0.3, ru: 0.2, wide: 0.08 },
  arm: {
    ease: 0.12, lag: 14, w: 1, twist: 10, shrug: 10,
    // Over the jump, p from 0 (the take-off) to 1 (touching down): [p, forward (deg from straight down; - behind),
    // out to the side (deg, as seen from behind), the elbow's inside angle (deg), the hand closed (0 open .. 1 a fist)],
    // for the arm that reaches forward at the top (lead: the left) and the other (trail: the right).
    // Each hand goes round anticlockwise seen from the right: up (or forward) with the arm long, down (or back) near
    // the body with the elbow bent.
    lead: [[0, -15, 8, 150, 0.8], [0.16, -10, 8, 150, 0.75], [0.32, 50, 10, 160, 0.65], [0.46, 95, 15, 150, 0.6], [0.6, 55, 15, 95, 0.7], [0.76, -20, 15, 115, 0.7], [1, 15, 8, 150, 0.7]],
    trail: [[0, 40, 8, 95, 0.85], [0.16, 30, 8, 100, 0.8], [0.44, -30, 12, 90, 0.75], [0.74, 15, 15, 155, 0.7], [1, 15, 8, 150, 0.7]],
  },
  land: 0.18, out: 14,
};
const _ac = { d: new THREE.Vector3(), b: new THREE.Vector3(), t: new THREE.Vector3(), r: new THREE.Vector3(), p: new THREE.Vector3(), v: new THREE.Vector3(), f: new THREE.Vector3(), ax: new THREE.Vector3(), sh: new THREE.Vector3(), e: new THREE.Vector3(), h: new THREE.Vector3(), q: new THREE.Quaternion() };
const _wpv = { t: new THREE.Vector3(), p: new THREE.Vector3(), h: new THREE.Vector3(), k: new THREE.Vector3(), f: new THREE.Vector3() };
const _lpv = { h: new THREE.Vector3(), t: new THREE.Vector3(), p: new THREE.Vector3() };
const _ld = { feet: [new THREE.Vector3(), new THREE.Vector3()], a: new THREE.Vector3(), h: new THREE.Vector3(), pole: new THREE.Vector3() };
const _fl = { a: new THREE.Vector3(), fwd: new THREE.Vector3(), side: new THREE.Vector3(), hip: new THREE.Vector3(), knee: new THREE.Vector3(), foot: new THREE.Vector3(), t: new THREE.Vector3(), pole: new THREE.Vector3(), up: new THREE.Vector3() };
// Landing (character._updateLand): the hips drop as the knees bend, the feet staying where they touched down;
// `depth` m of drop for each unit of the landing spring (about 0.15 m at most, a quarter of a second, no clip
// to wait for); running on, `moving` of it.
const LAND = { depth: 1.7, max: 0.17, moving: 0.45, heavy: 0.7, deeper: 0.6 }; // (heavy: a hard landing's extra push, deeper: its extra depth)
// On an ascender (character._updateClimb): degrees the chest leans in to the cable and the head looks up riding
// up at full pull, and back out and down riding down at full speed; metres the feet tuck up (and forward) riding
// up, reach down (and back) riding down, and, within `landAt` m of the floor, come forward and up as the knees
// give for the landing.
// Running into cover and the arrival (the controller's _coverMove: lowRunTarget, slideTarget, coverHit, coverWall,
// glanceDir; the same from a remote player's state). Low: the hips `drop` m down and the spine `lean`° forward, the
// knees giving (the foot IK keeps the feet on the ground). The knee slide (crouched already): the hips `slideDrop` m down, the spine
// `slideBack`° back, the front leg out ahead (`legOut` m) and the back knee down under the body (`kneeBack` m behind).
// The back hitting high cover: a spring (`hitK`, `hitDamp`) that rocks the spine `hitBack`° back into the wall and
// drops the hips `hitDrop` m, and the free hand slapped flat on it for `slap` s. At the wall, still and hands free:
// one hand put on it (`palm`: up the wall, m; `palmOut`: along it) (high cover only); eased in at `plantRate`.
const COVER_POSE = { drop: 0.2, lean: 22, slideDrop: 0.1, slideBack: 24, legOut: 0.62, kneeBack: 0.28, hitK: 160, hitDamp: 11, hitBack: 9, hitDrop: 0.05, slap: 0.45, palm: 1.25, palmOut: 0.34, plantRate: 6 };
const _cv = { a: new THREE.Vector3(), h: new THREE.Vector3(), side: new THREE.Vector3(), f: new THREE.Vector3(), r: new THREE.Vector3(), up: new THREE.Vector3(), t: new THREE.Vector3(), pole: new THREE.Vector3() };
const ASC_POSE = { chestIn: 9, lookUp: 30, backOut: 6, lookDown: 24, tuck: 0.2, tuckFwd: 0.14, reach: 0.06, reachBack: 0.03, landAt: 1.2, landBend: 0.16, landFwd: 0.08 };
// Hanging from a ledge (_hangPose): tilt (deg): the whole body tilted back as one straight line from the hands
// (the head in towards the wall, the feet out from it; the legs going on in line with the back, not bent at the
// hips), less as it pulls up; the spine's lean in (deg) hanging, more pulling up, more over the top; the head up
// at the edge (deg); the legs' swing (m).
// Shooting one-handed hanging from a ledge (controller LEDGE, climbPose.shoot): turn, the chest opened round to the
// right as the aim goes out behind (rad, at full); hips, the share of it in the hips (the rest up the spine);
// reach, the right arm this much of its length out along the aim; drop (m), the hand that much below the aim line.
const HANG_SHOOT = { turn: 1.15, hips: 0.35, reach: 0.9, drop: 0.04 };
const HANG_POSE = { tilt: 14, lean: 0, pullLean: 22, overLean: 18, lookUp: 36, sway: 0.07, roll: { from: 0, lean: 58, nod: 34 } };
// (roll: going on into a roll over the top (controller MANTLE_ROLL): from `from` of the bend forward, the chest
// tips this much further forward (deg) and the head nods down (deg), into the roll.)
// The hands on the edge (_hangPose; where each goes: the controller's HANG). reachT (s): each hand's last bit to
// the edge; settle, settleT: how far (m) and how long it gives as the weight comes on; hookUp: the wrist this
// high over the top hooked (m), hookTip: the fingers tipped down over the lip, hookCurl: the fingers' curl
// (0..1 of a fist); pressFrom, pressTo: the shoulder this far over the top (m) from hooking to pressing; heel:
// the wrist above the top pressing (m), turnIn: the fingers turned in pressing, pressCurl; plantFrom, plantTo:
// the knee's side hand moved on over this part of the knee coming up, plantArc (m) high; peel: lifted this
// much letting go (m), palmBack: tipped up.
const HANG_HANDS = {
  reachT: 0.1, settle: 0.022, settleT: 0.14, hookUp: 0.012, hookTip: 0.12, hookCurl: 0.45,
  pressFrom: -0.12, pressTo: 0.18, heel: 0.03, turnIn: 0.65, pressCurl: 0.12,
  plantFrom: 0.08, plantTo: 0.45, plantArc: 0.08, peel: 0.07, palmBack: 0.5,
};
// The tuck vault's pose (_vaultPose): reachEarly, the hands on the top this much (of the way) before the feet get to
// it; letGo, offT: off again this much before the feet are past the far side, over this long; tuckEarly, untuckT: the
// knees coming up and going down again; lean, lookUp (deg): the chest in over the hands, the head up; handIn, handOut,
// wrist (m): the hands in past the edge, out from the middle, the wrist over the top; wide, wideDrop (m): the arms out
// to the sides off it; tuck: the feet drawn up this share of the legs' length; feetFwd, legsIn, clear (m).
const VAULT_POSE = { reachEarly: 0.1, letGo: 0.06, offT: 0.2, tuckEarly: 0.18, untuckT: 0.18, lean: 32, lookUp: 12, handIn: 0.12, handOut: 0.19, wrist: 0.05, wide: 0.55, wideDrop: 0.25, tuck: 0.5, feetFwd: 0.28, legsIn: 0.03, clear: 0.07 };
const CLIMB_REACH = 0.999, CLIMB_FOLD = 8 * DEG; // climbing: the joint limits (only a straightening guard)
// Looping gaits whose cycles line up (each starts on the same foot): blending from one to another keeps
// the step's phase, so the legs don't pass through each other mid-blend.
const GAIT = /^(walk|run|sprint)_|^walk_crouching_/;
const UP = new THREE.Vector3(0, 1, 0);
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Rotate a bone by a world-space rotation q, keeping its children attached.
// A bone's length in the world (Mixamo bones point along their own +Y, towards the next bone), turned
// to point up: the axis to twist it about.
function boneAxis(bone, out) {
  out.set(0, 1, 0).applyQuaternion(bone.getWorldQuaternion(_qa));
  return out.y < 0 ? out.negate() : out;
}
const _qa = new THREE.Quaternion();
const _gq = new THREE.Quaternion(), _gs = new THREE.Vector3(), _gs2 = new THREE.Vector3();
const GRIPS = new Map(); // the hands' grips worked out (handGrip.js gripKey -> grip, or null), shared by everyone

const _qRW = new THREE.Quaternion();
function rotateWorld(bone, q) {
  bone.parent.getWorldQuaternion(_q2);
  const inv = _qRW.copy(_q2).invert(); // (no new object: every frame, for every bone turned)
  bone.quaternion.premultiply(inv.multiply(q).multiply(_q2));
  bone.updateMatrixWorld(true);
}
function setWorldQuat(bone, qw) {
  bone.parent.getWorldQuaternion(_q2);
  bone.quaternion.copy(_q2.invert().multiply(qw));
  bone.updateMatrixWorld(true);
}

// The top of the gun's receiver, where the scopes sit (gun space, metres), if its model doesn't mark it
// ("rail"); a scope's middle stands this far forward of it.
const RAIL = new THREE.Vector3(0, 0.113, 0.112);
// The eye behind the red dot: above the rail and back along the barrel (metres); and behind the rear iron sight.
const SIGHT_EYE = { up: 0.046, back: 0.25 };
const IRON_EYE = new THREE.Vector3(0, 0.15, -0.12);
// The 4x scope: its size (share of the 16 cm model) and how far its mount sinks into the rail (m).
const SCOPE4X = { scale: 1, sink: 0.003 }; // (full size: about 16 cm, easy to see on the gun)
// Guns are never worn on the back: a gun not in the hands is put away (hidden). Putting one away,
// it travels from the hands back over the right shoulder and is gone once it gets there; taking one
// out, it comes from there into the hands. BACK_SLOT: where that is (grip, in the upper spine's
// frame; metres, +X is the left side): just behind the shoulders.
const BACK_SLOT = { tommy: new THREE.Vector3(-0.12, 0.08, -0.16), pistol: new THREE.Vector3(-0.12, 0.05, -0.16) };
// How far along the way there (0..1) a gun disappears.
const PUT_AWAY = 0.85;
// Drawing a gun or putting it away: the upper body leans a little towards the right shoulder.
const DRAW_LEAN = 5 * Math.PI / 180;
// A gun on the back lags behind the body: a spring per axis (stiff, damp), how far each m/s² of
// the upper back's acceleration tips it (gain, radians), and the most it tips (max).
const SWAY = { stiff: 150, damp: 9, gain: 0.006, max: 0.22 };
// The pistol, held in both hands: pushed out in front of the face, away from where the rifle pose
// has the right hand (from the right shoulder joint, in the upper spine's frame: forward, in towards
// the middle, up; metres), the elbows a little bent.
const PISTOL_HOLD = { fwd: 0.5, inward: 0.13, up: 0.05 };
const _c1 = new THREE.Vector3(), _c2 = new THREE.Vector3(), _c3 = new THREE.Vector3(), _c4 = new THREE.Vector3();
const _c5 = new THREE.Vector3(), _c6 = new THREE.Vector3(), _c7 = new THREE.Vector3(), _c8 = new THREE.Vector3();
const _cq1 = new THREE.Quaternion(), _cq2 = new THREE.Quaternion(), _cq3 = new THREE.Quaternion();
// How far each joint of the left fingers bends round the gun's front grip (radians, joints 1-3).
const FINGER_CURL = { Index: [0.75, 0.8, 0.5], Middle: [0.85, 0.85, 0.5], Ring: [0.9, 0.85, 0.5], Pinky: [0.95, 0.8, 0.5], Thumb: [0.1, 0.35, 0.3] };
// Bandaging, in the upper spine's frame (metres; +X is the left side).
// Injecting (healing): see _updateInject. Spine2-frame metres; times are fractions of the whole.
const INJ = {
  at: { pouch: 0.16, grab: 0.2, ready: 0.36, jab: 0.4, in: 0.46, out: 0.66, pull: 0.72, toss: 0.75, rifle: 0.8 },
  pouch: new THREE.Vector3(-0.2, -0.4, -0.05), // right hand back to a pouch on the right hip
  pouchPole: new THREE.Vector3(-1, 0, -0.6), // elbow out and back
  pole: new THREE.Vector3(-1, -0.45, -0.25), // the right elbow while injecting: out to the right and down
  // The left forearm held up across the front of the body, palm up, the inside of the forearm turned up to
  // the needle; the head bowed to watch it.
  armHand: new THREE.Vector3(-0.03, -0.16, 0.38), // the left wrist: in front of the lower chest, near the middle
  armPole: new THREE.Vector3(0.8, -0.6, 0.05), // the left elbow: down and out to the left
  onArm: 0.55, // where on the forearm (elbow 0 .. wrist 1)
  armR: 0.035, // the forearm's thickness there if it can't be measured (m, bone to skin)
  toElbow: 0.45, // the needle leans this much back towards the elbow (the injector's body on the wrist side, in reach of the right hand)
  up: new THREE.Vector3(-0.3, 0.2, 1), // the vial's thumb side: away from the chest (square-ish to the needle)
  look: 0.3, // rad the neck and the head each bow to look at it
  flinch: 0.015, // m the forearm gives as the needle goes in
  depth: 0.008, // how far the needle goes in
  back: 0.14, // ready: this far off the skin
  gripFingers: new THREE.Vector3(0.35, -0.15, 1), // a hand gripping the handle (injector's frame): fingers forward round it
  gripThumb: new THREE.Vector3(0, 1, 0.1), // thumb up
  wristBack: 0.07, // the wrist this far back from the grip along the fingers
  palmOff: 0.03, // and this far off it, out from the palm
  flick: new THREE.Vector3(-0.8, 0.1, 0.6), // thrown away out to the right and forward
  flickSpeed: 2.2,
  lie: 5, // s the empty injector lies on the floor
};
const BAND = {
  slingPos: new THREE.Vector3(-0.12, 0.08, -0.16), // where the gun goes while injecting (BACK_SLOT)
  slingLean: new THREE.Vector3(0, 0, -0.04), // barrel straight up at the sky (world up), tipped a touch off the back
};
const _b1 = new THREE.Vector3(), _b2 = new THREE.Vector3(), _b3 = new THREE.Vector3(), _b4 = new THREE.Vector3(), _b5 = new THREE.Vector3();
const _b6 = new THREE.Vector3(), _b7 = new THREE.Vector3(), _b8 = new THREE.Vector3(), _b9 = new THREE.Vector3();
const _bq = new THREE.Vector3(), _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3(), _bw = new THREE.Vector3(), _bv = new THREE.Vector3(), _bu = new THREE.Vector3(), _bt = new THREE.Vector3(), _bs = new THREE.Vector3();
let _dropMat = null, _dropGeo = null;
const _bm = new THREE.Matrix4(), _qi = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _qd = new THREE.Quaternion(), _qe = new THREE.Quaternion();
const _upQ = new THREE.Quaternion(), _hipsLegs = new THREE.Quaternion();

// The slime gun's own clips (public/models/slime-anims.glb, tools/pack-slime-anims.mjs: made on the Cyborg's own
// rig with the gun in his right hand, turned onto the game's skeleton): held with the right hand on the grip and
// the robot (left) hand on the slime tank. While the slime gun is in the hands they move the upper body: aim
// (aiming), idle / walk / run (held ready, not aiming: in step with the legs' clip), fire (one blob), rapid (shot after shot), charged (a charged shot) and reload (the tank pulled
// off, taken to the hip and locked back in). Each also moves the gun's own parts (the tank, the trigger, the
// dials), and the gun sits in the hand where the clips hold it (hold).
// (The pump shotgun has none: it is held like a rifle, the butt in the shoulder and the left hand on its pump.)
const CLIP_SETS = {}; // gun -> { clips (by the slime_* kinds), hold, fire: { rate, rapidGap, rapidHold } }
function readClips(gltf, holdName, names) {
  const hold = gltf.scene.getObjectByName(holdName);
  const clips = {};
  for (const c of gltf.animations) {
    const body = c.tracks.filter((t) => /^mixamorig1(Hips|.*(Spine|Neck|Head|Shoulder|Arm|Hand)[^.]*)\.quaternion$/.test(t.name));
    const gun = c.tracks.filter((t) => !t.name.startsWith('mixamorig1'));
    clips[names?.[c.name] ?? c.name] = { body: new THREE.AnimationClip(c.name + '_body', c.duration, body), gun: new THREE.AnimationClip(c.name + '_gun', c.duration, gun), dur: c.duration };
  }
  return { clips, hold: hold && { pos: hold.position.clone(), quat: hold.quaternion.clone() } };
}
export function setSlimeClips(gltf) {
  CLIP_SETS.pistol = { ...readClips(gltf, 'slime_hold'), fire: { rate: 1.6, rapidGap: 0.45, rapidHold: 0.35 } };
}
const SLIME_KINDS = ['slime_idle', 'slime_walk', 'slime_run', 'slime_aim', 'slime_fire', 'slime_rapid', 'slime_charged', 'slime_reload'];
const SLIME_OFF = /^(rope_hang|hang_push|hang_idle|wall_climb|skydive|dive_roll|roll|prone)/; // (clips that pose the arms their own way)

const _e1 = new THREE.Euler();

const _cu = new THREE.Vector3();
const smooth = (a, b, v) => { const k = THREE.MathUtils.clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

// How far each joint's surface is from the bone (m): the body is kept above the ground by these (_rollBody).
const ROLL_SKIN = [['Head', 0.11], ['Neck', 0.06], ['Spine2', 0.13], ['Spine1', 0.12], ['Spine', 0.12], ['Hips', 0.12],
  ['LeftArm', 0.07], ['RightArm', 0.07], ['LeftForeArm', 0.05], ['RightForeArm', 0.05], ['LeftHand', 0.04], ['RightHand', 0.04],
  ['LeftUpLeg', 0.09], ['RightUpLeg', 0.09], ['LeftLeg', 0.06], ['RightLeg', 0.06], ['LeftFoot', 0.05], ['RightFoot', 0.05]];
const _rq = new THREE.Quaternion(), _rp = new THREE.Vector3(), _ra = new THREE.Vector3(), _v6 = new THREE.Vector3();
const _cl = { up: new THREE.Vector3(), side: new THREE.Vector3(), t: new THREE.Vector3(), pole: new THREE.Vector3(), sh: new THREE.Vector3(), a: new THREE.Vector3(), f: new THREE.Vector3(), n: new THREE.Vector3() };

export class Character {
  // The floor under (x, z) at most a step above y, for the feet (_footIK): the world's (main.js), shared by all.
  static groundAt = null;
  // opts.gun: a gun model (barrel +Z, origin at the pistol grip, 'muzzle' child).
  // opts.quality: 'high' adds skin/fabric shading.
  // opts.scope: a
  // red-dot sight for the rifle's top rail (barrel along -X, centred).
  // opts.scope4x: a 4x scope for the same rail (barrel along -X, centred);
  // opts.head: names of the meshes hidden in first person (inside the head);
  // opts.sheen: velvet shine of the clothes on high graphics (0 = the model's own materials);
  // opts.style: 'cartoon' (player/cartoon.js), 'outline' (the model's own look with the thin outline) or 'real';
  // opts.sharedFlash: the muzzle flash lights the room with one of the lights shared by all (fx/flashlights.js), not its own.
  constructor(gltf, { gun = null, quality = 'high', scope = null, scope4x = null, pistol = null, head = /face|eye|hair|lash/i, sheen = 0.6, style = 'cartoon', pants = null, outfit = null, limbs = true, sharedFlash = false, gunFit = null } = {}) {
    this.sharedFlash = sharedFlash;
    // gunFit: { scale, palm } for a body whose hands dwarf the guns (Theo's cartoon hands, with no finger bones):
    // every gun this body holds or carries drawn `scale` times bigger, gripped at `palm` (the right hand's own frame,
    // metres) instead of between the wrist and the fingers. Only how it looks: shots, damage and range are the same.
    this.gunFit = gunFit;
    this.gunScale = gunFit?.scale ?? 1;
    this.root = new THREE.Group(); // moved/turned by the controller
    this.root.userData.actor = true; // (still casts a shadow on the Performance profile: main.js applyCasters)
    // A soft contact shadow on the floor under the feet (fx/bakedAO.js), fading and spreading going up (_blobTick).
    this._blob = contactShadow(BAKED.blob.size * 0.5); this.root.add(this._blob); this._blobT = Math.random() * 3 | 0; this._blobY = 0;
    this.model = gltf.scene;
    this.root.add(this.model);
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false; // skinned meshes move outside their bind-pose bounds
      for (const m of [].concat(o.material)) m.color?.setRGB(1, 1, 1);
      if (/hair/i.test(o.name)) this._setupHair(o);
      if (head.test(o.name)) (this._headMeshes ??= []).push(o);
    });
    if (quality === 'high') this._setupShading(sheen);
    dualQuatSkinning(this.model); // joints keep their volume (player/dqskin.js)

    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    this.clips = {};
    for (const clip of gltf.animations) {
      // Root motion off: keep the hips over the spot horizontally (the game
      // moves the character), but keep their height (crouch, jump, fall).
      // (Once per clip: the clips are shared by every character made from the same model, and the mantle's lift
      // taken off again for each one sank the body underground while climbing, by more the more soldiers there were.)
      if (!clip.userData?.fixed) for (const t of clip.tracks) {
        if (/Hips\.position$/.test(t.name)) {
          const v = t.values;
          for (let i = 0; i < v.length; i += 3) { v[i] = v[0]; v[i + 2] = v[2]; }
        }
        // (The running jump: its leaps' own rise and fall of the hips out, the jump lifts the body; the crouch
        // into each push-off and landing kept.)
        if (clip.name === 'run_jump' && /Hips\.position$/.test(t.name)) flatLeaps(t, RUN_JUMP_LEAPS);
        // (The wall grab, hang_idle: made jumping up to the wall and settling into the hang, its hips rising and
        // dropping 0.6 m; here the hands are on the edge already, so the hips kept where they end, hanging.)
        if (clip.name === 'hang_idle' && /Hips\.position$/.test(t.name)) { const v = t.values, y = v[v.length - 2]; for (let i = 1; i < v.length; i += 3) v[i] = y; }
        // (The jumps while strafing: their leap's rise and fall out, the jump itself lifts the body.)
        if (/^strafe_jump_/.test(clip.name) && /Hips\.position$/.test(t.name)) flatLeaps(t, [STRAFE_JUMP.leap]);
        // (The stairs loops: the climb or the drop over each loop out of the hips' height, the stairs move the body.)
        if ((clip.name === 'stairs_up' || clip.name === 'stairs_down') && /Hips\.position$/.test(t.name)) {
          const v = t.values, n = v.length / 3, T = t.times, drop = v[(n - 1) * 3 + 1] - v[1], span = T[n - 1] - T[0];
          for (let i = 0; i < n; i++) v[i * 3 + 1] -= drop * (T[i] - T[0]) / span;
        }
      }
      (clip.userData ??= {}).fixed = true;
      this.clips[clip.name] = clip;
      this.actions[clip.name] = this.mixer.clipAction(clip);
    }
    this.current = null;
    this.currentName = null;
    this._onFinished = null;
    this._blend = new Map(); // clip action -> its blend weight (see play)
    this._blendRate = 5;
    this.mixer.addEventListener('finished', (e) => {
      if (e.action === this.current && this._onFinished) {
        const cb = this._onFinished;
        this._onFinished = null;
        cb();
      }
    });

    const bone = (n) => this.model.getObjectByName('mixamorig1' + n);
    this.bones = {};
    for (const n of ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftHandMiddle1', 'LeftHandThumb1', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'RightHandMiddle1', 'RightHandThumb1', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot']) this.bones[n] = bone(n);
    this._restHead = this._restWorldQuat('Head');
    this.rig = makeRig(this.model, this.bones); // the deeper rig, where the model has one (player/rigExtras.js)
    // Legs: hip, knee, ankle, toe per side, and the knee's rest turn (for lying down).
    this._legs = ['Left', 'Right'].map((s) => {
      const up = bone(s + 'UpLeg'), knee = bone(s + 'Leg'), foot = bone(s + 'Foot'), toe = bone(s + 'ToeBase');
      return up && knee && foot && toe ? { up, knee, foot, toe, kneeRest: knee.quaternion.clone() } : null;
    }).filter(Boolean);
    this._land = 0; this._landV = 0; // landing dip (a spring)
    this._yawLag = 0; this._lastYaw = null; // the head leads a quick turn a little
    // Forearm twist: each hand's rest turn, and the forearm's long axis (in the forearm's frame).
    this._twist = this.rig?.twists.length ? [] : ['Left', 'Right'].map((s) => { // (its own twist bones, if it has them)
      const f = this.bones[s + 'ForeArm'], h = this.bones[s + 'Hand'];
      return f && h ? { f, h, rest: h.quaternion.clone(), axis: h.position.clone().normalize() } : null;
    }).filter(Boolean);

    // ---- procedural state (set by the controller / game each frame) ----
    this.aimDir = null; // world direction to the crosshair target, or null
    this.aimTarget = { yaw: 0, pitch: 0, ik: 0, head: 0 }; // wanted weights 0..1
    this.aimW = { yaw: 0, pitch: 0, ik: 0, head: 0 }; // smoothed
    this.stanceTarget = 0; // extra yaw of the legs (radians)
    this.hipTwistTarget = 0; // legs turned into a diagonal move (radians, + to the left); the chest turns back
    this.hipTwist = 0;
    this.headTravelTarget = 0; // 1: the head looks the way you go on a diagonal (0 while aiming)
    this.leanTarget = 0; // roll into turns (radians)
    this.peekTarget = 0; // -1..1: lean the upper body left / right round a corner
    this.peek = 0;
    this.breathRate = 0.28; // breaths per second
    this._breath = 0;
    this.skyBank = 0; // falling: -1 turning left .. 1 right
    this.rollPose = null; // a roll (the Roll button): { kind, dir, u }, set each frame by the controller (_rollBody)
    this._rollSave = null; // the model's own place and turn under a roll, put back at the start of the next frame
    this.skyPose = 0; // the drop (player/controller.js sky): 1..2 falling face down (2: diving head first)
    this._sky = { fall: 0, dive: 0, bank: 0 }; // eased
    this.recoil = 0;
    this.lookDir = null; // where the head looks when not aiming (the camera's way, for the player), or null
    this._freeW = 0;
    this._fik = { w: 0, vy: 0, lastY: null, hipsSave: null, off: [0, 0] }; // foot IK (_footIK)
    // The turn clips' own turn out of the hips, kept as a curve the controller turns the body along (turnStep.js).
    if (this.bones.Hips?.parent) {
      this.root.updateMatrixWorld(true);
      const pq = this.bones.Hips.parent.getWorldQuaternion(new THREE.Quaternion()).premultiply(this.root.getWorldQuaternion(new THREE.Quaternion()).invert());
      for (const n of Object.values(TURN_CLIPS)) if (this.clips[n]) stripTurnYaw(this.clips[n], pq);
    }
    this._spine = newSpineState(); this._posture = newPostureState();
    this._steady = { q: null }; this._sh = { L: 0, R: 0, Lf: 0, Rf: 0 }; // head steadied, shoulders (headShoulders.js)
    this._act = newActionState(); // the action layer (action.js)
    this._dyn = newBodyDyn(); // the body answering its own momentum: dash, stumble (bodyDyn.js)
    this.paceK = 1; // the gait clips' pace times this: the body's own speed against the gait's (the controller's MOVE_DYN)
    this._mo = { last: null, v: new THREE.Vector3(), s: new THREE.Vector2(), sv: new THREE.Vector2() }; // momentum
    this.recoilScale = 1; // less visible kick while looking through the sight
    this._stow = null; // the gun going from the hands to its place on the back
    this._hold = 0; // 0..1: the pistol held out in front (eased)
    this._sw = null; // the spring for guns on the back

    // Upper-body layer: a second mixer that plays a clip on the spine, arms
    // and head only (e.g. reloading), over whatever the legs are doing.
    this.upperMixer = new THREE.AnimationMixer(this.model);
    this._upperClips = {};
    this.upper = null; // { action, bones, w, fade, onDone, ending }

    this.play('idle', { fade: 0 });
    this.mixer.update(0);
    this._attachRifle(gun);
    if (gun && scope) this._attachScope(scope);
    if (gun && scope4x) this._attachScope4x(scope4x);
    this._setupInject();
    this.setBackGun(pistol);
    this._guns = { [this.rifle.userData.gun]: this.rifle }; // every gun's model by kind (gunObj)
    if (this.backGun?.children.length) this._guns[this.backGun.userData.gun] = this.backGun;
    this._measureHang();
    this._measureThrow();
    // High graphics: sharp textures at glancing angles (cloth).
    if (quality === 'high') {
      this.root.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of [].concat(o.material)) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (m[k]) m[k].anisotropy = 8;
      });
    }
    if (style === 'cartoon' || style === 'outline') cartoon(this.root, { cel: style === 'cartoon' });
    if (style === 'cartoon' || style === 'outline') this.cartoonGun = (g) => cartoon(g, { cel: style === 'cartoon', keep: /^glow/ });
    if (pants) tintPants(this.root, pants); // (opts.pants: player/pants.js)
    // opts.outfit: the look made on the home screen (player/look.js): its robot parts and their finish.
    // opts.limbs: its robot or human limbs can be swapped (only the original cyborg's: main.js bodyLook).
    this.outfit = outfit ? dressUp(this.root, outfit, { model: this.model, limbs }) : null;
    // Hair, lashes and other cut-out cards: soft edges instead of stair-steps (where the picture is
    // smoothed with several samples a pixel, which is most of the time; elsewhere it changes nothing).
    this.root.traverse((o) => {
      if (o.isMesh && !o.userData.outline) for (const m of [].concat(o.material)) if (m.alphaTest > 0 && !m.transparent) m.alphaToCoverage = true;
    });
    this._springs = []; // spring bones (player/springBones.js): the hair's, and worn gear's
    this._gearSprings = new Map(); // worn mesh -> its Spring
    if (this.rig?.springs.length) this._springs.push(...this.rig.springs); // (its own hair bones)
    else this._makeHairSprings();
  }

  // The hair's spring bones: two, under the head (the models' hair is part of the head's mesh, with no bones of its
  // own). Measured on the head's own vertices in the bind pose: the top of the hair (above the brow) follows one,
  // pivoting at the middle of the skull, the back of the hair (behind the ears) the other, hanging back; each
  // vertex given to the one it's more in, at most HAIR_SPRING.most of it (the head keeps the rest: the scalp
  // stays on, only the hair's outer part moves much).
  _makeHairSprings() {
    const B = this.bones, meshes = [];
    if (!B.Head) return;
    this.model.traverse((o) => { if (o.isSkinnedMesh && o.skeleton && !o.userData.gear) meshes.push(o); });
    const body = meshes.find((m) => !m.userData.outline && m.skeleton.bones.includes(B.Head));
    if (!body) return;
    const sk = body.skeleton, hi = sk.bones.indexOf(B.Head);
    // the head in the bind pose: its joint, and its own vertices' bounds
    const g = body.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
    if (!P || !SI || !SW) return;
    const joint = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(sk.boneInverses[hi]).invert());
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      let own = 0;
      for (let c = 0; c < 4; c++) if (SI.getComponent(i, c) === hi) own += SW.getComponent(i, c);
      if (own < 0.5) continue;
      box.expandByPoint(v.fromBufferAttribute(P, i).applyMatrix4(body.bindMatrix));
    }
    if (box.isEmpty()) return;
    const H = box.max.y - joint.y, D = (box.max.z - box.min.z) / 2, cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
    if (!(H > 0) || !(D > 0)) return;
    const S = HAIR_SPRING, sm = THREE.MathUtils.smoothstep;
    const top = (p) => sm((p.y - joint.y) / H, S.top[0], S.top[1]);
    const back = (p) => sm((p.y - joint.y) / H, S.back[0], S.back[1]) * sm(-(p.z - cz) / D, S.behind[0], S.behind[1]);
    const wTop = (p) => { const a = top(p), b = back(p); return a >= b ? a : 0; };
    const wBack = (p) => { const a = top(p), b = back(p); return b > a ? b : 0; };
    const mid = joint.y + H * 0.5;
    const s1 = addSpringBone(meshes, B.Head, new THREE.Vector3(cx, mid, cz), wTop, { kind: 'hair', most: S.most, tag: 'hairTop', tip: new THREE.Vector3(cx, box.max.y, cz) });
    const first = s1?.index ?? null;
    const s2 = addSpringBone(meshes, B.Head, new THREE.Vector3(cx, joint.y + H * 0.62, cz), wBack, { kind: 'hair', most: S.most, tag: 'hairBack', first, tip: new THREE.Vector3(cx, joint.y + H * 0.2, box.min.z) });
    this._hairWeigh = [[s1, wTop, 'hairTop'], [s2, wBack, 'hairBack']].filter(([sp]) => sp);
    for (const [sp] of this._hairWeigh) this._springs.push(sp);
  }
  // A new body geometry (another look's limbs): the hair weighted on it too, for the same bones.
  _reweighHair() {
    for (const [sp, weigh, tag] of this._hairWeigh ?? []) {
      weigh.parent = this.bones.Head; weigh.first = this._hairWeigh[0][0].index;
      this.model.traverse((o) => { if (o.isSkinnedMesh && !o.userData.gear && o.skeleton?.bones[sp.index] === sp.bone) weightIn(o, sp.index, weigh, HAIR_SPRING.most, tag); });
    }
  }

  // Worn armour (world/gearDrops.js wear): its lower front (the pouches, the plate's bottom edge) on a spring bone
  // under the chest, so it bounces with a run and swings with a turn. Its own skeleton (the body's bones and
  // the spring), so the body is left as it is. take: the armour taken off (its spring goes too).
  addGearSpring(mesh) {
    const B = this.bones, parent = B.Spine1 ?? B.Spine;
    if (!parent || !mesh?.isSkinnedMesh || !mesh.skeleton?.bones.includes(parent)) return;
    const g = mesh.geometry, P = g.attributes.position;
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) box.expandByPoint(v.fromBufferAttribute(P, i).applyMatrix4(mesh.bindMatrix));
    const H = box.max.y - box.min.y, D = (box.max.z - box.min.z) / 2, cz = (box.min.z + box.max.z) / 2, cx = (box.min.x + box.max.x) / 2;
    if (!(H > 0) || !(D > 0)) return;
    const S = GEAR_SPRING, sm = THREE.MathUtils.smoothstep;
    const weigh = (p) => sm(-(p.y - box.min.y) / H, -S.low[1], -S.low[0]) * sm((p.z - cz) / D, S.front[0], S.front[1]);
    const pivot = new THREE.Vector3(cx, box.min.y + H * S.pivot, box.max.z - D * 0.3);
    const sp = addSpringBone([mesh], parent, pivot, weigh, { kind: 'gear', most: S.most, tag: 'vest', anyBone: true, first: mesh.skeleton.bones.length, tip: new THREE.Vector3(cx, box.min.y, box.max.z) });
    if (!sp) return;
    this._gearSprings.set(mesh, sp);
    this._springs.push(sp);
  }
  removeGearSpring(mesh) {
    const sp = this._gearSprings.get(mesh);
    if (!sp) return;
    this._gearSprings.delete(mesh);
    this._springs = this._springs.filter((s) => s !== sp);
    sp.bone.removeFromParent();
  }

  // Where the grenade leaves the right hand in the throw, relative to the
  // character (the aiming arc starts here, and so does the real throw).
  // Where the grenade leaves the hand (root space), standing and lying down; and, lying down, how far the
  // rifle points off the way the body faces (the controller turns the body by that much, so the gun
  // points where you look).
  // How high above the feet the hands get to with the arms straight up (catching a ledge: the controller's
  // HANG; the body hangs this far under the edge): the shoulders' height standing, the arm's length, a little
  // for the fingers curled over the top.
  _measureHang() {
    const B = this.bones, a = this.actions.idle;
    this.hangReach = 2.05;
    if (!B.LeftArm || !B.LeftForeArm || !B.LeftHand || !a) return;
    this.play('idle', { fade: 0, restart: true });
    a.time = 0;
    this.mixer.update(0);
    this.root.updateMatrixWorld(true);
    const sh = B.LeftArm.getWorldPosition(new THREE.Vector3()), el = B.LeftForeArm.getWorldPosition(new THREE.Vector3()), h = B.LeftHand.getWorldPosition(new THREE.Vector3());
    this.hangReach = sh.y - this.root.position.y + (sh.distanceTo(el) + el.distanceTo(h)) * 0.97 + 0.06;
  }

  _measureThrow() {
    this._throwStand = new THREE.Vector3(-0.2, 1.75, 0.1);
    this._throwProne = new THREE.Vector3(-0.2, 0.75, 0.4);
    this._throwRun = new THREE.Vector3(-0.2, 1.7, 0.3);
    this.proneAimOffset = 0;
    const hand = this.bones.RightHand;
    if (!hand) return;
    const at = (clip, t, out) => {
      const a = this.actions[clip];
      if (!a) return false;
      this.play(clip, { fade: 0, restart: true });
      a.time = t;
      this.mixer.update(0);
      this.root.updateMatrixWorld(true);
      if (out) { const s = 1 / hand.getWorldScale(new THREE.Vector3()).x; this.root.worldToLocal(hand.localToWorld(out.set(0, 0.085 * s, 0.03 * s))); }
      return true;
    };
    at('toss_grenade', 1.82, this._throwStand);
    at('prone_throw_grenade', PRONE_TOSS.release, this._throwProne);
    at('run_throw_grenade', 1.72, this._throwRun);
    if (at('prone_idle', 0) && this.rifle) {
      const g = this.barrelDir(new THREE.Vector3());
      this.proneAimOffset = Math.atan2(g.x, g.z) - this.root.rotation.y;
    }
    this.play('idle', { fade: 0, restart: true });
    this.mixer.update(0);
  }
  get throwOrigin() { return this.prone ? this._throwProne : this.currentName === 'run_throw_grenade' ? this._throwRun : this._throwStand; }

  // World rotation a bone had in the bind (T) pose, from the skin's inverse bind matrices.
  _restWorldQuat(name) {
    let q = null;
    this.model.traverse((o) => {
      if (q || !o.isSkinnedMesh) return;
      const i = o.skeleton.bones.findIndex((b) => b.name === 'mixamorig1' + name || b.name.startsWith('mixamorig1' + name + '_'));
      if (i >= 0) q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(o.skeleton.boneInverses[i].clone().invert()));
    });
    return q || new THREE.Quaternion();
  }

  // ---- looks ---------------------------------------------------------------------------
  _setupHair(o) {
    o.material = o.material.clone();
    o.material.color.set(HAIR_COLOUR);
    // The texture has pink streaks; greyscale it so the colour is even.
    // (In the shader, so it works whatever the texture is: a compressed KTX2 one can't be drawn on a canvas.)
    if (o.material.map) {
      const before = o.material.onBeforeCompile;
      o.material.onBeforeCompile = (sh, r) => {
        before?.call(o.material, sh, r);
        sh.fragmentShader = sh.fragmentShader.replace('diffuseColor *= sampledDiffuseColor;',
          'sampledDiffuseColor.rgb = vec3(dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));\n\tdiffuseColor *= sampledDiffuseColor;');
      };
      o.material.customProgramCacheKey = () => 'grey-hair';
    }
    // Bounce: hair vertices further down from the crown follow a spring that
    // lags behind the head, plus a little wave while running.
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    const u = (this._hairU = {
      uHairOff: { value: new THREE.Vector3() },
      uHairWave: { value: new THREE.Vector3() },
      uHairTime: { value: 0 },
      uHairTop: { value: bb.max.y },
      uHairLen: { value: Math.max(1e-4, (bb.max.y - bb.min.y) * 0.85) },
    });
    this._hairMesh = o;
    this._hair = { p: null, v: new THREE.Vector3(), last: new THREE.Vector3(), wave: 0 };
    const grey = o.material.onBeforeCompile;
    o.material.onBeforeCompile = (sh, r) => {
      grey?.(sh, r);
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'uniform vec3 uHairOff; uniform vec3 uHairWave; uniform float uHairTime, uHairTop, uHairLen;\n' +
        sh.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>
        {
          float hw = clamp((uHairTop - position.y) / uHairLen, 0.0, 1.0);
          hw = hw * hw;
          transformed += uHairOff * hw;
          transformed += uHairWave * hw * sin(uHairTime * 11.0 + hw * 4.0 + position.x * 0.0);
        }`);
    };
  }

  _setupShading(sheen) {
    const toPhysical = (std, props) => {
      const p = new THREE.MeshPhysicalMaterial();
      THREE.MeshStandardMaterial.prototype.copy.call(p, std);
      p.defines = { STANDARD: '', PHYSICAL: '' };
      Object.assign(p, props);
      for (const t of [p.map, p.normalMap, p.roughnessMap]) if (t) t.anisotropy = 8;
      return p;
    };
    let skin = null, eye = null;
    const suits = new Map(); // one per source material (a character can have several)
    this.model.traverse((o) => {
      if (!o.isMesh || /hair|lash/i.test(o.name)) return;
      const std = o.material;
      if (/^face/i.test(o.name) || /face/i.test(o.name) && !/mask/i.test(o.name)) {
        // Skin: soft reddish light bleeding past the shadow edge (light
        // passing through skin), and a faint velvet rim.
        skin ??= toPhysical(std, { sheen: 0.35, sheenRoughness: 0.55, specularIntensity: 0.6 });
        skin.sheenColor?.setRGB(0.9, 0.45, 0.35);
        skin.onBeforeCompile = (sh) => {
          sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>',
            THREE.ShaderChunk.lights_physical_pars_fragment.replace(
              'vec3 irradiance = dotNL * directLight.color;',
              // Diffuse only (the shine keeps the normal falloff, or it blows up past the edge).
              'vec3 irradiance = dotNL * directLight.color;\n\tvec3 skinWrap = vec3(0.42, 0.2, 0.15);\n\treflectedLight.directDiffuse += (saturate((vec3(dot(geometryNormal, directLight.direction)) + skinWrap) / (1.0 + skinWrap)) * directLight.color - irradiance) * BRDF_Lambert(material.diffuseColor);'));
        };
        o.material = skin;
      } else if (/eye/i.test(o.name)) {
        eye ??= toPhysical(std, { clearcoat: 1, clearcoatRoughness: 0.04 });
        o.material = eye;
      } else {
        // Suit fabric: soft sheen at grazing angles, crisper surface detail.
        if (!sheen) return; // keep the model's own material
        let suit = suits.get(std);
        if (!suit) {
          suit = toPhysical(std, { sheen, sheenRoughness: 0.7 });
          suit.sheenColor?.setRGB(0.4, 0.36, 0.34);
          suit.normalScale?.set(1.4, 1.4);
          suits.set(std, suit);
        }
        o.material = suit;
      }
    });
  }

  // Visual centre of the body (upper spine). The rifle stance shifts and turns
  // the body away from the root, so cameras frame this instead of the root.
  getCenter(target) {
    this.chest ??= this.bones.Spine2 || this.root;
    return this.chest.getWorldPosition(target);
  }

  has(name) {
    return !!this.actions[name];
  }

  // opts: fade (s), once (bool), timeScale, onDone (once only), restart
  //
  // Blending: every clip still sounding has a weight (this._blend). The clip played fades in from the weight
  // it has now (0 if it wasn't playing) while all the others fade out, over `fade` seconds, and the weights
  // are scaled to add up to 1 every frame. So a clip played again while it's still fading out (run, walk,
  // run in quick succession) carries on from where it was instead of snapping to full weight and restarting,
  // and a fade never lets the bind pose show through.
  play(name, opts = {}) {
    const next = this.actions[name];
    if (!next) return false;
    const { fade = 0.2, once = false, timeScale = 1, onDone = null, restart = false, reverse = false } = opts;
    next.timeScale = reverse ? -Math.abs(timeScale) : timeScale;
    next._ts0 = next.timeScale; next._clipName = name; // (its pace as asked: update fits the gait clips' to a person's)
    if (name === 'jump_loop' && !reverse) next.timeScale = next._ts0 = 0; // (held still: JUMP_HOLD)
    if (next === this.current && !restart) return true;
    const from = this.current;
    const w0 = next !== from ? this._blend.get(next) ?? 0 : 0;
    // Still fading out and looping (and not asked to start over): carry on where it is.
    const resume = w0 > 0.01 && !once && !reverse && next.isRunning() && next.loop === THREE.LoopRepeat;
    if (!resume) {
      next.reset();
      if (reverse) next.time = next.getClip().duration; // backwards, from the end
      else if (/^idle/.test(name) && !once && !GAIT.test(this.currentName ?? '')) next.time = Math.random() * next.getClip().duration; // (standing: each character at its own point of the idle, not all in step)
      else if (from && !once && GAIT.test(name) && GAIT.test(this.currentName ?? '') && from.loop === THREE.LoopRepeat) {
        next.time = (from.time / from.getClip().duration) * next.getClip().duration; // same point of the step
      } else if (from && !once && GAIT.test(name) && !this.lite) {
        // (into a gait from anything else: at the point of its cycle whose legs are nearest to where they are: poseMatch.js)
        const clip = next.getClip(), legs = clip.userData.legs === undefined ? (clip.userData.legs = sampleLegs(clip)) : clip.userData.legs;
        const now = legs && legsNow(this.bones);
        if (now) next.time = bestStart(legs, now).t;
      }
    }
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.play();
    if (name === 'jump_loop' && !reverse && !resume) next.time = JUMP_HOLD; // (on its held frame)
    if (from && from !== next && fade > 0) {
      this._blendRate = 1 / fade;
      if (!this._blend.has(from)) this._blend.set(from, 1);
      this._blend.set(next, resume ? w0 : 0);
    } else {
      // No fade (or the same clip from the start): this clip alone, at once.
      for (const a of this._blend.keys()) if (a !== next) a.stop();
      this._blend.clear();
      this._blend.set(next, 1);
    }
    this.current = next;
    this.currentName = name;
    this._onFinished = once ? onDone : null;
    this._applyBlend(0);
    return true;
  }

  // Moves the clip weights on by dt (the one playing up, the rest down) and hands them to the mixer, scaled
  // to add up to 1. Clips that reach 0 stop.
  _applyBlend(dt) {
    const b = this._blend;
    if (!b.size) return;
    const step = dt * this._blendRate;
    let total = 0;
    for (const [a, w] of b) {
      const on = a === this.current, nw = on ? Math.min(1, w + step) : w - step;
      if (nw <= 0 && !on) { a.stop(); b.delete(a); continue; }
      b.set(a, nw);
      total += nw;
    }
    // (Just started, at weight 0, with nothing else left: it has it all.)
    for (const [a, w] of b) a.setEffectiveWeight(total > 0 ? w / total : 1);
  }

  // The clip with only its upper-body rotation tracks, and the bones they move.
  _upperClip(name) {
    if (this._upperClips[name]) return this._upperClips[name];
    const src = this.clips[name];
    if (!src) return null;
    const tracks = src.tracks.filter((t) => /(Spine|Neck|Head|Shoulder|Arm|Hand)[^.]*\.quaternion$/.test(t.name));
    const bones = tracks.map((t) => this.model.getObjectByName(t.name.split('.')[0])).filter(Boolean);
    // The hips track is played too, only to keep the torso at the clip's own
    // angle whatever the legs' hips are doing (see _updateUpper).
    const hipsTrack = src.tracks.find((t) => /Hips\.quaternion$/.test(t.name));
    const clip = new THREE.AnimationClip(name + '_upper', src.duration, hipsTrack ? [...tracks, hipsTrack] : tracks);
    return (this._upperClips[name] = { clip, bones, saved: bones.map(() => new THREE.Quaternion()) });
  }

  // Play a clip on the upper body only. onDone runs as it starts to blend out.
  playUpper(name, { timeScale = 1, fade = 0.25, onDone = null } = {}) {
    const u = this._upperClip(name);
    if (!u) return false;
    if (this.upper && this.upper.action.getClip() !== u.clip) this.upper.action.stop();
    const action = this.upperMixer.clipAction(u.clip);
    action.reset();
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.timeScale = timeScale;
    action.play();
    this.upper = { action, ...u, w: this.upper?.w ?? 0, fade, onDone, ending: false };
    return true;
  }

  stopUpper() {
    if (this.upper) this.upper.ending = true;
  }

  // The free arms over the gun run's legs (ARMS_RUN), on while `armsRun` is set and the legs play that run.
  _updateArmsRun(dt) {
    const on = this.armsRun && this.currentName === ARMS_RUN.legs;
    this._armsW = damp(this._armsW ?? 0, on ? 1 : 0, ARMS_RUN.fade, dt);
    if (this._armsW < 0.005) return;
    const u = this._armsU ?? (this._armsU = this._upperClip(ARMS_RUN.clip));
    const legs = this.actions[ARMS_RUN.legs];
    if (!u || !legs) return;
    if (!this._armsA) {
      this._armsMixer = new THREE.AnimationMixer(this.model);
      this._armsA = this._armsMixer.clipAction(u.clip);
      this._armsA.play();
    }
    const d = u.clip.duration, ph = legs.time / legs.getClip().duration + ARMS_RUN.offset;
    this._armsA.time = (((ph % 1) + 1) % 1) * d;
    const w = this._armsW, hips = this.bones.Hips, spine = this.bones.Spine;
    for (let i = 0; i < u.bones.length; i++) u.saved[i].copy(u.bones[i].quaternion);
    _hipsLegs.copy(hips.quaternion);
    this._armsMixer.update(0);
    // (The torso at the free run's own angle, whatever the legs' hips do: as in _updateUpper.)
    if (spine) spine.quaternion.premultiply(hips.quaternion).premultiply(_upQ.copy(_hipsLegs).invert());
    hips.quaternion.copy(_hipsLegs);
    for (let i = 0; i < u.bones.length; i++) {
      const q = u.bones[i].quaternion;
      _upQ.copy(q);
      q.copy(u.saved[i]).slerp(_upQ, w);
    }
  }

  // The running jump with a gun in the hands: the jump's own clip for the legs and hips, the upper body as the gun
  // jump's (jump_loop: holding the gun), so it isn't swung about with the free arms.
  _updateJumpGun(dt) {
    const gun = this.armed && !this.rifleGone && !this.holstered && !this._rifleHidden;
    // (The clips played free-armed with the gun's own upper body over them: GUN_OVER.)
    const over = GUN_OVER[this.currentName];
    if (over) this._jumpGunName = over;
    this._jumpGunW = damp(this._jumpGunW ?? 0, gun && over ? 1 : 0, 30, dt);
    if (this._jumpGunW < 0.005 || !this._jumpGunName) return;
    const nm = this._jumpGunName, G = (this._gunOver ??= {});
    const g = G[nm] ?? (G[nm] = { u: this._upperClip(nm) });
    const u = g.u;
    if (!u) return;
    if (!g.a) { g.mixer = new THREE.AnimationMixer(this.model); g.a = g.mixer.clipAction(u.clip); g.a.play(); }
    const w = this._jumpGunW, hips = this.bones.Hips, spine = this.bones.Spine;
    for (let i = 0; i < u.bones.length; i++) u.saved[i].copy(u.bones[i].quaternion);
    _hipsLegs.copy(hips.quaternion);
    g.mixer.update(dt);
    if (spine) spine.quaternion.premultiply(hips.quaternion).premultiply(_upQ.copy(_hipsLegs).invert());
    hips.quaternion.copy(_hipsLegs);
    for (let i = 0; i < u.bones.length; i++) { const q = u.bones[i].quaternion; _upQ.copy(q); q.copy(u.saved[i]).slerp(_upQ, w); }
  }

  _updateUpper(dt) {
    const u = this.upper;
    if (!u) return;
    const a = u.action;
    const left = (a.getClip().duration - a.time) / Math.max(1e-3, a.timeScale);
    if (!u.ending && left <= u.fade) {
      u.ending = true;
      const cb = u.onDone;
      u.onDone = null;
      cb?.();
    }
    u.w = THREE.MathUtils.clamp(u.w + (u.ending ? -dt : dt) / u.fade, 0, 1);
    for (let i = 0; i < u.bones.length; i++) u.saved[i].copy(u.bones[i].quaternion);
    const hips = this.bones.Hips, spine = this.bones.Spine;
    _hipsLegs.copy(hips.quaternion);
    this.upperMixer.update(dt);
    if (spine) {
      // spine = legsHips⁻¹ · clipHips · clipSpine: same torso angle as in the clip.
      spine.quaternion.premultiply(hips.quaternion).premultiply(_upQ.copy(_hipsLegs).invert());
    }
    hips.quaternion.copy(_hipsLegs);
    // (a roll mid-reload: the reload is let go of while the body rolls, its clock running on, and comes back after)
    u.hold = THREE.MathUtils.clamp((u.hold ?? 1) + (this.rollPose ? -dt / 0.08 : dt / 0.15), 0, 1);
    const w = u.w * u.hold;
    for (let i = 0; i < u.bones.length; i++) {
      const q = u.bones[i].quaternion;
      _upQ.copy(q);
      q.copy(u.saved[i]).slerp(_upQ, w);
    }
    if (u.ending && u.w <= 0) {
      a.stop();
      this.upper = null;
    }
  }

  // ---- per frame -------------------------------------------------------------------------
  // lite (a CPU soldier far away or out of view, main.js): the fine touches nobody could see from there are
  // left out (the knees' fix, breathing, the head turning the way it goes, the follow-through, the fingers round
  // the grip, the hair, the forearm twist).
  // The contact shadow on the floor under it (the floor found every third frame), dimmer and wider going up off it;
  // gone dead (the ragdoll has its own shadows).
  _blobTick() {
    const b = this._blob, G = Character.groundAt, p = this.root.position;
    if (!b) return;
    if (G && ++this._blobT % 3 === 0) { const y = G(p.x, p.z, p.y + 0.4); this._blobY = Number.isFinite(y) ? y : p.y; }
    const up = Math.max(0, p.y - this._blobY), B = BAKED.blob, k = 1 - Math.min(1, up / B.fade);
    b.visible = k > 0.02 && !this._rag && this.root.visible;
    b.position.set(0, (this._blobY - p.y) / (this.root.scale.y || 1) + 0.02, 0);
    b.material.opacity = B.opacity * k * (0.6 + 0.4 * BAKED.k.value);
    const sc = BAKED.blob.size * 0.5 * (1 + B.spread * (1 - k)) / (this.root.scale.x || 1);
    b.scale.set(sc, 1, sc);
  }

  update(dt) {
    const lite = !!this.lite;
    this._blobTick();
    if (this._rollSave) { this.model.quaternion.copy(this._rollSave.q); this.model.position.copy(this._rollSave.p); this._rollSave = null; }
    if (this._fik.hipsSave) { this.bones.Hips.position.copy(this._fik.hipsSave); this._fik.hipsSave = null; } // (the clip's own, if it has none)
    // (turns laid on bones the clip under them has no track for: put back, or
    // they'd stack up frame on frame and tumble the body)
    if (this._qSave) { for (const [b, q] of this._qSave) b.quaternion.copy(q); this._qSave = null; }
    // Dead and limp (ragdoll.js): the body falls as a body; no clip, nothing laid over it but the hair's and gear's
    // springs.
    if (this._rag) {
      this._rag.update(dt);
      if (this.rig && !lite) this.rig.update(dt, { dead: true });
      this.model.updateMatrixWorld(true);
      if (!lite && this._springs.length) { this.root.updateWorldMatrix(true, false); this.model.updateMatrixWorld(true); for (const sp of this._springs) sp.update(dt); }
      return;
    }
    this._applyBlend(dt);
    // The gait clips at a real person's pace (gaitFit.js CADENCE; full detail on the ground, moving: the stride
    // warp in _footIK keeps the feet from sliding).
    const fitPace = Character.fit !== false && !lite && this._fik.w > 0.5 && Math.hypot(this._mo.v.x, this._mo.v.z) > 0.3;
    for (const [a] of this._blend) if (a._ts0 !== undefined && FOOT_SPEED[a._clipName]) a.timeScale = a._ts0 * (fitPace ? cadenceOf(a._clipName) : 1) * (this.paceK ?? 1);
    this.mixer.update(dt);
    if (!lite) clipBoost(this, this._act, dt); // (the run's bounce and swing, bigger: action.js)
    this._coverBody(dt);
    this._updateArmsRun(dt);
    this._updateJumpGun(dt);
    this._updateUpper(dt);
    this._updateSlime(dt);
    if (!lite) this._fixLegs(dt);
    this._skyBody(dt);
    if (!lite) runStyle(this, this._runStyle ??= newRunStyleState(), dt, this._act.w); // (the run driving forward: runStyle.js)
    const w = this.aimW, t = this.aimTarget;
    for (const k in w) w[k] = damp(w[k], t[k], 8, dt);

    // Legs: stand less sideways when still; lean into turns.
    this.hipTwist = damp(this.hipTwist, this.hipTwistTarget, 9, dt);
    this.model.rotation.y = damp(this.model.rotation.y - this.hipTwist, this.stanceTarget, 5, dt) + this.hipTwist;
    this.model.rotation.z = damp(this.model.rotation.z, this.leanTarget, 6, dt);
    this._rollBody();

    // Breathing (rigLife.js breathe): the whole chain from the belly to the chest rising and falling, the in-breath
    // quicker than the out, the head kept level against it; deeper standing still and out of breath.
    this._breath += dt * this.breathRate * Math.PI * 2;
    if (!lite && !this.deadProne && !/^death/.test(this.currentName ?? '')) {
      const still = Math.hypot(this._mo.v.x, this._mo.v.z) < 0.3 ? 1 : 0;
      this._breathStill = damp(this._breathStill ?? 0, still, 2, dt);
      breathe(this.bones, this._breath, THREE.MathUtils.clamp((this.breathRate - 0.28) * 2, 0, 1), this._breathStill);
    }

    // The combat stance, the tactical walk, the lean into speed, the push-off and the skid (action.js): before the
    // foot IK (which keeps the feet down under the lower hips) and the aim (which keeps the gun on the crosshair).
    if (!lite) readyBody(this, this._act, dt);
    this.model.updateMatrixWorld(true);
    if (!lite) dynHips(this, this._dyn, dt); // (a dash's gather, a stumble's give: bodyDyn.js)
    if (!lite) this._footIK(dt);
    else if (Character.liteFeet !== false) this._footLite(dt);
    // The head kept steady over the step's rock, and the shoulders following the arms, the breath and the kick
    // (headShoulders.js): before the aim and the left hand's IK, which then work on them.
    if (!lite) {
      const free = this.headShoulders !== false && !this.prone && !this.rollPose && !this.climbPose && !(this.skyPose >= 1) && !/^death/.test(this.currentName ?? '');
      this._bodyFree = damp(this._bodyFree ?? 0, free ? 1 : 0, 8, dt);
      const sprintW = this._clipW(/^sprint/);
      this.model.updateMatrixWorld(true);
      if (Character.fit !== false) posture(this._posture, { dt, root: this.root, B: this.bones, free: this._bodyFree, aim: w.yaw, sprint: sprintW, clip: this.currentName, moving: Math.hypot(this._mo.v.x, this._mo.v.z) > 0.5, strafe: this.dyn ? Math.abs(this.dyn.vx * -Math.cos(this.root.rotation.y) + this.dyn.vz * Math.sin(this.root.rotation.y)) / 3 : 0 });
      steadyHead(this._steady, this.bones, this.root, dt, this._bodyFree, sprintW);
      const ry = this.root.rotation.y;
      shoulders(this._sh, this.bones, _v4.set(Math.sin(ry), 0, Math.cos(ry)), dt, this._bodyFree,
        this.rifleHand === 'right' ? this.recoil * this.recoilScale : 0, Math.sin(this._breath), THREE.MathUtils.clamp((this.breathRate - 0.28) * 2, 0, 1));
      // the waist and the spine: twisting into a turn, leaning into a slope, the landing's give running up it
      // (spine.js); before the aim, which then keeps the gun on the crosshair.
      spine(this._spine, { dt, root: this.root, B: this.bones, free: this._bodyFree, aim: w.yaw, vel: this._mo.v, ground: Character.groundAt, onGround: this._fik.w, land: this._land });
      this.model.updateMatrixWorld(true);
    } else { this._steady.q = null; this._spine.yaw = null; }
    if (!lite) dynUpper(this, this._dyn); // (the lean into a dash, a stumble's carry-on: bodyDyn.js)
    if (!lite) { this._deadLayer(dt); this._hitLayer(dt); this._airLife(dt, w.yaw); this._proneLife(dt, w.yaw); }
    if (this.aimDir && this.rifleHand === 'right') {
      const ready = (this._slimeW ?? 0) * (this._slime?.ready ?? 0); // (the slime gun held low and ready: its clip's own angle kept)
      this._aimUpperBody(this.aimDir, w.yaw, w.pitch * (1 - ready));
      this._lookHead(this.aimDir, w.head);
    }
    // Moving forward at an angle the hips turn into it: the spine turns 85% of it back, so the chest
    // and the gun stay on the crosshair (less as the aim's own yaw takes over), and the head looks
    // the way you go.
    // The turn is a twist about each bone's own length: about the vertical instead, a spine leaning
    // into a run would also tip sideways (the shoulders roll and the head drops).
    if (Math.abs(this.hipTwist) > 1e-3) {
      const back = -this.hipTwist * 0.85 * (1 - w.yaw);
      for (const [n, share] of SPINE_SHARE) if (this.bones[n]) rotateWorld(this.bones[n], _q1.setFromAxisAngle(this._turnAxis(this.bones[n]), back * share));
      this.model.updateMatrixWorld(true);
    }
    if (!lite) this._straight(dt); // (after the aim: straight ahead unless aiming or shooting)
    // ...and the head looks the way you are going (not while aiming or shooting): turned the rest of
    // the way from wherever the aim left it, by the neck and the head.
    this._headTravel = damp(this._headTravel ?? 0, this.headTravelTarget ?? 0, 8, dt);
    if (!lite && this._headTravel > 0.01 && Math.abs(this.hipTwist) > 1e-3 && this.bones.Head) {
      this.bones.Head.getWorldQuaternion(_q1).multiply(_q2.copy(this._restHead).invert());
      const f = _v3.set(0, 0, 1).applyQuaternion(_q1);
      // Only part of the way (a glance, not the whole 45°), about the neck's own length.
      const dy = THREE.MathUtils.clamp(wrap(this.root.rotation.y + this.hipTwist - Math.atan2(f.x, f.z)), -0.9, 0.9) * this._headTravel * 0.45;
      for (const [n, share] of [['Neck', 0.4], ['Head', 0.6]]) if (this.bones[n]) rotateWorld(this.bones[n], _q1.setFromAxisAngle(this._turnAxis(this.bones[n]), dy * share));
      this.model.updateMatrixWorld(true);
    }
    // Not aiming, the head looks round where the camera looks (as far as a neck turns).
    this._freeW = damp(this._freeW, this.lookDir && !lite && !this.prone && !this.rollPose && !(this.skyPose >= 1) ? 1 - w.head : 0, 5, dt);
    if (this._freeW > 0.01 && this.lookDir) { this._lookHead(this.lookDir, this._freeW * 0.8); this.model.updateMatrixWorld(true); }
    if (!lite) scan(this, this._act, dt, !!this.trigger); // (standing ready: a glance round now and then)
    if (!lite) { this._settle(dt); this._momentum(dt, w); }
    else { this._lastYaw = null; this._land = this._landV = 0; if (this._hair) this._hair.p = null; } // (picked up afresh when back to full)
    // Peek: tilt the spine sideways about the way the body faces.
    this.peek = damp(this.peek, this.peekTarget, 10, dt);
    if (Math.abs(this.peek) > 1e-3) {
      const ry = this.root.rotation.y;
      _v4.set(Math.sin(ry), 0, Math.cos(ry));
      for (const [n, share] of SPINE_SHARE) if (this.bones[n]) rotateWorld(this.bones[n], _q1.setFromAxisAngle(_v4, this.peek * PEEK_ANGLE * share));
    }
    if (!lite) this._meleePose(dt);
    if (!lite) gunSway(this, this._act, dt, this.trigger ? 1 : 0); // (the gun lagging a turn, bouncing with the steps: before the left hand's grip)
    this._applyRecoil(dt);
    this._holdPistol(dt);
    if (!lite && this._parts && hitLimbs(this._parts, this.bones, this.root, dt)) { this.model.updateMatrixWorld(true); this.rifle.updateMatrixWorld(true); }
    const ik = w.ik * (1 - (this.gunPose?.ikOff ?? 0)) * (1 - (this._slimeW ?? 0)); // (an inspect or a draw: the left hand lets go; the slime gun's clips hold it themselves)
    if (ik > 0.01 && this.rifleHand === 'right') this._leftHandIK(ik);
    if (!lite) this._reloadHand(dt, ik);
    if (!lite) this._gripHands(dt, ik);
    this._updateInject(dt);
    this._updateSway(dt);
    this._updateHolster(dt);
    this._showRifle();
    this._carryLeft(dt);
    if (!lite) this._posing(dt);
    if (!lite) this._meleeArms();
    if (!lite) dynArms(this, this._dyn); // (empty hands: out for balance in a stumble)
    if (!lite) this._updateHair(dt);
    this.outfit?.update(dt, lite);
    this._updateClimb(dt);
    this._updateFall(dt);
    this._landTick(dt);
    this._updateLand();
    if (!lite) { this._landPose(w.yaw ?? 0); this._airCarry(); this._wallPose(dt, w.yaw ?? 0); this._wallTouch(dt); }
    if (!lite) this._fingerLife(dt, ik);
    if (!lite) this._spreadTwist();
    this._skyLate();
    if (this.rig && !lite) this.rig.update(dt, { breath: this._breath, pant: THREE.MathUtils.clamp((this.breathRate - 0.28) * 2, 0, 1), dead: /^death/.test(this.currentName ?? ''), aim: this.trigger ? 1 : 0, air: this.fallT > 0.15 ? 1 : 0 });
    // The spring bones last, on the body as it ends up (full detail only: far off they rest).
    if (!lite && this._springs.length) {
      // (where the body stands this frame: the root may have been moved since its matrices were last made)
      this.root.updateWorldMatrix(true, false);
      this.model.updateMatrixWorld(true);
      for (const sp of this._springs) sp.update(dt);
    }
    else if (!this._springsStill) for (const sp of this._springs) sp.still();
    this._springsStill = lite;

    this._sinceFlash = (this._sinceFlash ?? 9) + dt;
    if (this.flashTime > 0) {
      this.flashTime -= dt;
      this.flash.tick(dt);
      this.flash.group.visible = this.flashTime > 0;
      // (the light: bright at once, fading out fast, as a real muzzle flash lights its surroundings for an instant)
      const life = 1 - this.flashTime / FLASH_TIME, i = life < 0.75 ? (this._flashI ?? 8) * (1 - life / 0.75) ** 2 : 0;
      if (this.sharedFlash) { if (i > 0) flashLights.flash(this, this.muzzle.localToWorld(_flashP.set(0, 0, 0.05)), i); }
      else {
        this.flashLight.intensity = i;
        if (i > 0) this.muzzle.localToWorld(this.flashLight.position.set(0, 0, 0.05));
      }
    }
    // The flash's light lives in the scene, not on the gun: a gun hidden (holstered, put away, in the plane) would
    // take its light with it, and a light coming or going has every material compiled again (a long stall).
    const host = this.root.parent;
    if (this.flashLight && host && this.flashLight.parent !== host) host.add(this.flashLight);
  }

  // Current barrel direction (world): the bore runs along the rifle's +Z.
  // (Not grip -> muzzle: the muzzle sits above the grip, which would aim
  // the rifle about 10° low.)
  barrelDir(target = new THREE.Vector3()) {
    return target.set(0, 0, 1).transformDirection(this.rifle.matrixWorld);
  }

  // The legs, after the clips: (1) each knee points the way its foot does (a knee over the toes, not
  // knocked in or bowed out: the clips' rest pose and blends between gaits turn the knees inward), by
  // turning the thigh about the hip-ankle line, which leaves the ankle where it was; (2) lying down,
  // the knees mostly straightened so the feet rest on the ground instead of hanging in the air.
  _fixLegs() {
    const n = this.currentName ?? '';
    if (/^death/.test(n)) return;
    const lying = this.prone && /^prone_/.test(n);
    if (!lying && !this.prone) this.model.updateMatrixWorld(true);
    for (const L of this._legs) {
      if (lying) {
        L.knee.quaternion.slerp(L.kneeRest, 0.6);
        // ...and the thigh swung down until the toes touch the ground (never lifted)
        this.model.updateMatrixWorld(true);
        const h = L.up.getWorldPosition(_v1), t = L.toe.getWorldPosition(_v2);
        const d = _lg.axis.subVectors(t, h), len = d.length(), drop = t.y - (this.root.position.y + 0.03);
        if (drop > 0.005 && len > 0.1) {
          const side = _lg.k.crossVectors(d, UP).normalize(); // + turns the leg up
          rotateWorld(L.up, _q1.setFromAxisAngle(side, -Math.asin(Math.min(1, drop / len))));
        }
        continue;
      }
      if (this.prone) continue; // getting down or up
      const h = L.up.getWorldPosition(_v1), k = L.knee.getWorldPosition(_v2), a = L.foot.getWorldPosition(_v3);
      const t = L.toe.getWorldPosition(_v4);
      const axis = _lg.axis.subVectors(a, h);
      const len = axis.length();
      if (len < 1e-4) continue;
      axis.divideScalar(len);
      // Where the knee is off the hip-ankle line, and where it should be: towards the toes (seen along the line).
      const kOff = _lg.k.subVectors(k, h).addScaledVector(axis, -_lg.t.subVectors(k, h).dot(axis));
      const want = _lg.t.subVectors(t, a).addScaledVector(axis, -_lg.w.subVectors(t, a).dot(axis));
      if (kOff.lengthSq() < 1e-5 || want.lengthSq() < 1e-6) continue; // leg straight: nothing to turn
      kOff.normalize(); want.normalize();
      let ang = Math.acos(THREE.MathUtils.clamp(kOff.dot(want), -1, 1));
      if (_lg.w.crossVectors(kOff, want).dot(axis) < 0) ang = -ang;
      ang = THREE.MathUtils.clamp(ang, -0.6, 0.6) * 0.7; // most of the way; never more than ~25°
      const footQ = L.foot.getWorldQuaternion(_q3);
      rotateWorld(L.up, _q1.setFromAxisAngle(axis, ang));
      setWorldQuat(L.foot, footQ); // the foot stays planted as it was
    }
  }

  // A roll (rollPose, from the controller; its shape: rollShape). The forward rolls play their own clip (only kept
  // on the ground here). The others, over the clip (crouching, or lying down): the body curled up (tuck) or
  // stretched out (dive), up on one knee coming out (kneel), the gun held in to the chest; then turned as a whole
  // about its middle (the hips): first round about the up axis (yaw), then head over heels the way it goes, so it
  // goes over one shoulder and across the back (lying down sideways: about its own length, the arms in); then
  // lifted or lowered so its lowest part (ROLL_SKIN) is as far off the ground as in the clip's own pose (plus
  // `arc`): it rolls on the ground, never through it. Last, a hand reaches down to the ground (plant) as the
  // shoulder goes down. A gun in the hands goes round with them.
  _rollBody() {
    const R = this.rollPose;
    if (!R) return;
    const B = this.bones, sh = rollShape(R.kind, R.dir, R.u, R.clip), m = this.model, root = this.root;
    m.updateMatrixWorld(true);
    const ground = root.position.y, sc = root.scale.y || 1;
    const lowest = () => {
      let lo = Infinity;
      for (const [n, r] of ROLL_SKIN) if (B[n]) lo = Math.min(lo, B[n].getWorldPosition(_rp).y - r * sc);
      return lo;
    };
    this._rollSave = { q: m.quaternion.clone(), p: m.position.clone() };
    if (sh.clip) {
      // The clip rolls the body itself: only never through the ground (on a slope, or a short body).
      if (sh.sink > 1e-3) { m.position.y -= sh.sink / sc; m.updateMatrixWorld(true); } // (crouched: a low dive)
      const under = ground - lowest();
      if (under > 0) { m.position.y += under / sc; m.updateMatrixWorld(true); }
      return;
    }
    const clear = lowest() - ground; // the clip's own clearance (lying down, crouched: what it rests on)
    const pivot = root.worldToLocal(B.Hips.getWorldPosition(_ra).clone());
    const empty = !this.armed || this.rifleGone;
    const legs = this._legs;
    const leg = (side) => legs.find((l) => l.up.name.includes(side));
    // The gun held in to the chest: the upper arms down by the ribs, the forearms up across (and out again, to aim,
    // coming up).
    if (!empty && sh.gun > 0.01) {
      const w = sh.gun * 0.85;
      for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
        this._pointBone(B[side + 'Arm'], B[side + 'ForeArm'], _v6.set(sx * 0.3, -0.8, 0.45).normalize(), w);
        this._pointBone(B[side + 'ForeArm'], B[side + 'Hand'], _v6.set(-sx * 0.55, 0.55, 0.6).normalize(), w);
      }
    }
    // Curled up: the back rounded, the chin in, the thighs up to the chest, the heels in; empty hands hug the knees.
    if (sh.tuck > 0.01) {
      const w = sh.tuck;
      const left = _v1.set(1, 0, 0).transformDirection(m.matrixWorld);
      for (const [n, a] of [['Spine', 0.35], ['Spine1', 0.35], ['Spine2', 0.3], ['Neck', 0.35], ['Head', 0.3]]) if (B[n]) rotateWorld(B[n], _q1.setFromAxisAngle(left, a * w));
      m.updateMatrixWorld(true);
      for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
        const L = leg(side);
        if (L) {
          this._pointBone(L.up, L.knee, _v6.set(sx * 0.18, 0.45, 0.88).normalize(), w);
          this._pointBone(L.knee, L.foot, _v6.set(sx * 0.05, -0.8, -0.6).normalize(), w);
        }
        if (empty) {
          this._pointBone(B[side + 'Arm'], B[side + 'ForeArm'], _v6.set(sx * 0.3, -0.4, 0.86).normalize(), w);
          this._pointBone(B[side + 'ForeArm'], B[side + 'Hand'], _v6.set(-sx * 0.75, 0.1, 0.65).normalize(), w);
        }
      }
    }
    // Flying forward: stretched long, the arms reaching ahead past the head, the legs out straight behind.
    if (sh.dive > 0.01) {
      const w = sh.dive;
      for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
        const L = leg(side);
        if (L) {
          this._pointBone(L.up, L.knee, _v6.set(sx * 0.08, -1, -0.12).normalize(), w);
          this._pointBone(L.knee, L.foot, _v6.set(sx * 0.04, -1, -0.22).normalize(), w);
        }
        if (empty) {
          this._pointBone(B[side + 'Arm'], B[side + 'ForeArm'], _v6.set(sx * 0.3, 0.9, 0.3).normalize(), w);
          this._pointBone(B[side + 'ForeArm'], B[side + 'Hand'], _v6.set(sx * 0.15, 0.95, 0.25).normalize(), w);
        }
      }
    }
    // Up on one knee: the right knee down on the ground under the hips, the shin flat behind; the left foot planted
    // ahead, the knee up.
    if (sh.kneel > 0.01) {
      const w = sh.kneel, Lf = leg('Left'), Rb = leg('Right');
      if (Rb) { this._pointBone(Rb.up, Rb.knee, _v6.set(-0.1, -0.92, 0.3).normalize(), w); this._pointBone(Rb.knee, Rb.foot, _v6.set(0, -0.2, -1).normalize(), w); }
      if (Lf) { this._pointBone(Lf.up, Lf.knee, _v6.set(0.12, -0.15, 1).normalize(), w); this._pointBone(Lf.knee, Lf.foot, _v6.set(0, -1, -0.05).normalize(), w); }
    }
    // Lying down, the body's length (hips to neck) in its own frame: it lies along that, not quite the way it faces.
    let len = null;
    if (R.kind === 'prone' && B.Neck) {
      len = _v5.subVectors(B.Neck.getWorldPosition(_rp), B.Hips.getWorldPosition(_v1)).transformDirection(_m1.copy(m.matrixWorld).invert());
      len.y = 0; len.normalize();
    }
    // Rolling over lying down: the arms in to the chest (elbows by the ribs, forearms across under it), the legs
    // straight and together, so it goes over like a log.
    if (sh.log > 0.01 && len) {
      const w = sh.log;
      for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
        this._pointBone(B[side + 'Arm'], B[side + 'ForeArm'], _v6.set(sx * 0.12 - len.x * 0.7, -0.6, -len.z * 0.7).normalize(), w);
        this._pointBone(B[side + 'ForeArm'], B[side + 'Hand'], _v6.set(-sx * 0.8 + len.x * 0.5, -0.15, len.z * 0.5).normalize(), w);
        const L = leg(side);
        if (L) {
          this._pointBone(L.up, L.knee, _v6.set(sx * 0.04 - len.x, -0.08, -len.z).normalize(), w);
          this._pointBone(L.knee, L.foot, _v6.set(sx * 0.02 - len.x, -0.08, -len.z).normalize(), w);
        }
      }
    }
    // Lying down, pushing: forward the chest comes up off the ground; back the hips lift as the weight shifts.
    if (Math.abs(sh.heave) > 0.01) {
      const left = _v1.set(1, 0, 0).transformDirection(m.matrixWorld);
      if (sh.heave > 0) for (const [n, a] of [['Spine1', -0.2], ['Spine2', -0.22], ['Neck', -0.12]]) { if (B[n]) rotateWorld(B[n], _q1.setFromAxisAngle(left, a * sh.heave)); }
      else for (const L of legs) rotateWorld(L.up, _q1.setFromAxisAngle(left, 0.35 * sh.heave));
    }
    // The whole body turned about its middle: round (yaw), then over the way it goes.
    _rq.identity();
    if (Math.abs(sh.yaw) > 1e-4) _rq.setFromAxisAngle(_ra.set(0, 1, 0), sh.yaw);
    if (Math.abs(sh.angle) > 1e-4) {
      _ra.set(sh.dz, 0, -sh.dx); // (up × the way: turning about it takes the head that way)
      // Lying down sideways: about the body's own length, the way that takes it over to that side (seen from
      // behind: rolling right turns it clockwise, left anticlockwise).
      if (len && sh.dx) { const sg = Math.sign(len.dot(_ra)) || 1; _ra.copy(len).multiplyScalar(-sg); }
      _rq.premultiply(_q2.setFromAxisAngle(_ra, sh.angle));
    }
    m.position.sub(pivot).applyQuaternion(_rq).add(pivot);
    m.quaternion.premultiply(_rq);
    // On the ground, not through it (and up off it by `arc`).
    m.updateMatrixWorld(true);
    m.position.y += (clear + sh.arc - (lowest() - ground)) / sc;
    m.updateMatrixWorld(true);
    // A hand down on the ground as the shoulder goes down (both, empty-handed; with a gun the left, the right
    // keeping hold of it): just beyond the shoulder the way it goes, flat on the ground, the elbow out.
    if (sh.plant > 0.01) {
      const way = _v5.set(sh.dx, 0, sh.dz).transformDirection(root.matrixWorld);
      for (const [side, sx] of empty ? [['Left', 1], ['Right', -1]] : [['Left', 1]]) {
        const A = B[side + 'Arm'];
        if (!A) continue;
        const at = A.getWorldPosition(_v6).addScaledVector(way, 0.22 * sc);
        at.y = ground + 0.05 * sc;
        const pole = _v1.set(sx, 0, 0).transformDirection(m.matrixWorld);
        this._armIK(A, B[side + 'ForeArm'], B[side + 'Hand'], at, pole, sh.plant * (side === 'Left' ? 1 : 0.7));
      }
    }
  }

  // The drop: falling face down, arms and legs spread (the whole body tipped forward; head first, steeply,
  // diving). Turning, it rolls about its own length (leanTarget, from the controller) into the turn, the arm on
  // the inside of it dropping, the other lifting. Each limb is turned to point a way in the body's own frame
  // (x: its left, y: up, z: forward), over whatever the clip has (jump_loop).
  _skyBody(dt) {
    const S = this._sky, p = this.skyPose;
    S.fall = damp(S.fall, p >= 1 ? 1 : 0, 5, dt);
    S.dive = damp(S.dive, p >= 1 ? p - 1 : 0, 3, dt);
    S.bank = damp(S.bank, p >= 1 ? this.skyBank : 0, 5, dt);
    // The roll (model.rotation.z) is about the body's length, 1 m up (where the hips are), not the feet.
    const roll = S.fall > 0.01 ? this.model.rotation.z : 0;
    // With the drop's own clips (skydive.glb) they do the rest: the body is turned and posed by them.
    if (this.actions.skydive) {
      // Diving the body tips well down, head first (about the hips), and the wind buffets it: the arms, legs
      // and back shake, faster and harder the faster it goes.
      const tip = S.fall * S.dive * 0.95;
      this.model.rotation.x = tip;
      this.model.position.set(Math.sin(roll), (1 - Math.cos(roll)) + (1 - Math.cos(tip)), -Math.sin(tip));
      // (the arms, the turn and the buffeting: _skyLate, last thing in the frame, over everything else)
      return;
    }
    const tip = S.fall * (1.15 + 0.35 * S.dive);
    // Tipped about the hips (1 m up), so the body stays where it is.
    this.model.rotation.x = tip;
    this.model.position.set(Math.sin(roll), 1 - Math.cos(tip) + (1 - Math.cos(roll)), -Math.sin(tip));
    if (S.fall < 0.01) return;
    this.model.updateMatrixWorld(true);
    const B = this.bones, L = this._legs, f = S.fall, d = S.dive;
    for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
      const leg = L.find((l) => l.up.name.includes(side));
      // Arms out and forward of the head, elbows bent; tucked back along the body diving.
      this._pointBone(B[side + 'Arm'], B[side + 'ForeArm'], _v1.set(sx * (0.85 - 0.45 * d), 0.35 - 0.2 * d, -0.35 - 0.6 * d), f);
      this._pointBone(B[side + 'ForeArm'], B[side + 'Hand'], _v1.set(sx * (0.4 - 0.1 * d), 0.85 - 1.2 * d, -0.2 - 0.3 * d), f);
      if (leg) {
        this._pointBone(leg.up, leg.knee, _v1.set(sx * (0.35 - 0.2 * d), -0.92, -0.15 + 0.1 * d), f);
        this._pointBone(leg.knee, leg.foot, _v1.set(sx * (0.25 - 0.15 * d), -0.5 - 0.4 * d, -0.85 + 0.6 * d), f);
      }
    }
    // Falling, the head looks up, ahead (where you're going), not at the ground.
    if (B.Head) this._pointBone(B.Neck ?? B.Head, B.Head, _v1.set(0, 0.6 - 0.5 * d, 0.8), f * 0.8);
    if (Math.abs(S.bank) > 0.02) this._skyTurn(S.bank * f);
  }

  // Falling with the drop's clips: the arms out (_skyArms), the turn, the wind's buffeting. After everything
  // else in the frame (the carry and holster poses would otherwise pull the arms back in).
  _skyLate() {
    const S = this._sky;
    if (!this.actions.skydive || S.fall < 0.01) return;
    this.model.updateMatrixWorld(true);
    this._skyArms(S.fall, S.dive);
    if (Math.abs(S.bank) > 0.02) this._skyTurn(S.bank * S.fall);
    this._buffet(S.fall * (0.35 + 0.65 * S.dive));
  }

  // Skydiving arms (the "box" position), over whatever the clip has, also head first: both arms out to the
  // sides and a little forward, elbows bent so the forearms point ahead, wrists relaxed and a little down,
  // palms to the ground; they give and settle a little in the wind. In the body's own frame (from the hips,
  // neck and shoulders), so it holds however the body is tipped. w: weight; dive 0..1 sweeps them back a little.
  _skyArms(w, dive) {
    const B = this.bones, t = performance.now() / 1000;
    const hips = B.Hips.getWorldPosition(_b1), neck = (B.Neck ?? B.Head).getWorldPosition(_b2);
    const head = _b3.subVectors(neck, hips).normalize(); // the body's length, towards the head
    const left = _b4.subVectors(B.LeftArm.getWorldPosition(_b5), B.RightArm.getWorldPosition(_b6)).normalize();
    left.addScaledVector(head, -left.dot(head)).normalize();
    const back = _b7.crossVectors(head, left).normalize(); // out of the back (up, face down)
    const dir = (out, l, h, b) => out.set(0, 0, 0).addScaledVector(left, l).addScaledVector(head, h).addScaledVector(back, b).normalize();
    for (const [side, sx, ph] of [['Left', 1, 0], ['Right', -1, 1.7]]) {
      const arm = B[side + 'Arm'], fore = B[side + 'ForeArm'], hand = B[side + 'Hand'];
      if (!arm || !fore || !hand) continue;
      const g = Math.sin(t * 1.3 + ph) * 0.05 + Math.sin(t * 2.9 + ph * 2) * 0.03; // the wind's slow push
      this._pointWorld(arm, fore, dir(_b8, sx * 0.92, 0.36 - 0.1 * dive + g, 0.03 + g * 0.6), w);
      this._pointWorld(fore, hand, dir(_b8, sx * 0.42, 0.86, -0.03 - g * 0.4), w);
      const mid = B[side + 'HandMiddle1'];
      if (mid) this._pointWorld(hand, mid, dir(_b8, sx * 0.22, 0.9, -0.2), w);
      this._palmTo(side, _b9.copy(back).negate(), w);
    }
  }

  // Turn `bone` (in the world) so the way to `child` is the world direction `dir`, by weight w.
  _pointWorld(bone, child, dir, w) {
    const a = bone.getWorldPosition(_v2), now = child.getWorldPosition(_v3).sub(a).normalize();
    _q1.setFromUnitVectors(now, _v4.copy(dir));
    if (w < 1) _q1.slerp(_q3.identity(), 1 - w);
    rotateWorld(bone, _q1);
  }

  // Twist a hand about its own length so its palm faces `want` (world), by weight w.
  _palmTo(side, want, w) {
    const hand = this.bones[side + 'Hand'], m = this.model;
    const idx = m.getObjectByName('mixamorig1' + side + 'HandIndex1'), pin = m.getObjectByName('mixamorig1' + side + 'HandPinky1'), mid = this.bones[side + 'HandMiddle1'];
    if (!hand || !idx || !pin || !mid) return;
    const at = hand.getWorldPosition(_v2);
    const f = mid.getWorldPosition(_v3).sub(at).normalize();
    const across = idx.getWorldPosition(_v4).sub(pin.getWorldPosition(_v5)).normalize(); // pinky -> index
    // The palm's side: fingers x across for the right hand, the other way for the left.
    const palm = _v5.crossVectors(f, across).multiplyScalar(side === 'Left' ? -1 : 1);
    palm.addScaledVector(f, -palm.dot(f)).normalize();
    const tgt = _v4.copy(want).addScaledVector(f, -want.dot(f));
    if (tgt.lengthSq() < 1e-6) return;
    _q1.setFromUnitVectors(palm, tgt.normalize());
    if (w < 1) _q1.slerp(_q3.identity(), 1 - w);
    rotateWorld(hand, _q1);
  }

  // The hips and spine (not the head) turned towards their bind-pose rotations (upright and square to the way the
  // body faces) by w: straightens a standing clip's lean and side bend.
  _squareSpine(w) {
    if (w < 0.005) return;
    if (!this._spineRest) {
      let mesh = null;
      this.model.traverse((o) => { if (!mesh && o.isSkinnedMesh) mesh = o; });
      this._spineRest = { mesh, bones: ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck'].filter((n) => this.bones[n]).map((n) => ({ b: this.bones[n], q: this._restWorldQuat(n) })) };
    }
    const { mesh, bones } = this._spineRest;
    if (!mesh) return;
    mesh.updateMatrixWorld(true);
    const mq = mesh.getWorldQuaternion(_q2);
    for (const { b, q } of bones) {
      b.parent.updateMatrixWorld(true);
      const want = _q3.copy(mq).multiply(q); // the bind pose's world rotation, as the body stands now
      const pw = b.parent.getWorldQuaternion(_sq.p);
      const local = _sq.l.copy(pw).invert().multiply(want);
      b.quaternion.slerp(local, w);
      b.updateMatrixWorld(true);
    }
  }

  // Turn a hand so its fingers point along `fing` and its palm faces `palm` (world), by weight w.
  _handTo(side, fing, palm, w) {
    const hand = this.bones[side + 'Hand'], m = this.model;
    const idx = m.getObjectByName('mixamorig1' + side + 'HandIndex1'), pin = m.getObjectByName('mixamorig1' + side + 'HandPinky1'), mid = this.bones[side + 'HandMiddle1'];
    if (!hand || !idx || !pin || !mid || w < 0.005) return;
    const at = hand.getWorldPosition(_v2);
    const f = mid.getWorldPosition(_v3).sub(at).normalize();
    const across = idx.getWorldPosition(_v4).sub(pin.getWorldPosition(_v5)).normalize();
    const n = _v5.crossVectors(f, across).multiplyScalar(side === 'Left' ? 1 : -1); // (out of the palm)
    n.addScaledVector(f, -n.dot(f)).normalize();
    const cur = _hm.a.makeBasis(f, _v4.crossVectors(n, f), n);
    const tf = _v1.copy(fing).normalize(), tn = _hv6.copy(palm).addScaledVector(tf, -palm.dot(tf));
    if (tn.lengthSq() < 1e-6) return;
    tn.normalize();
    const want = _hm.b.makeBasis(tf, _v7.crossVectors(tn, tf), tn);
    _q1.setFromRotationMatrix(want).multiply(_q2.setFromRotationMatrix(cur).invert());
    if (w < 1) _q1.slerp(_q3.identity(), 1 - w);
    rotateWorld(hand, _q1);
  }
  // Curl a hand's fingers (0: as the clip has them .. 1: a fist), the thumb less, by weight w. A clip without
  // finger keys leaves last frame's bend in place: bent from the clip's own pose each frame.
  _curlHand(side, k, w) {
    const hand = this.bones[side + 'Hand'];
    if (!hand) return;
    const key = '_fingers' + side + 'H';
    if (!this[key]) {
      this[key] = [];
      const pre = hand.name.replace(new RegExp(side + 'Hand$'), '');
      for (const f of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) for (let i = 1; i <= 3; i++) {
        const b = hand.getObjectByName(`${pre}${side}Hand${f}${i}`);
        if (b) this[key].push({ b, a: (f === 'Thumb' ? [0.2, 0.3, 0.2] : [1.3, 1.5, 0.9])[i - 1], base: b.quaternion.clone(), set: new THREE.Quaternion() });
      }
    }
    for (const f of this[key]) {
      if (!f.b.quaternion.equals(f.set)) f.base.copy(f.b.quaternion);
      f.b.quaternion.copy(f.base).multiply(_q1.setFromAxisAngle(_v1.set(1, 0, 0), f.a * k * w));
      f.set.copy(f.b.quaternion);
    }
    hand.updateMatrixWorld(true);
  }

  // Turning in the fall (bank: -1 left .. 1 right): the arm on the inside of the turn drops down past the hip,
  // the outside one reaches out wide; the head turns to look into the turn.
  _skyTurn(bank) {
    const B = this.bones, w = Math.min(1, Math.abs(bank)) * 0.35, inner = bank < 0 ? 'Left' : 'Right', outer = bank < 0 ? 'Right' : 'Left';
    const si = bank < 0 ? 1 : -1; // (the inside's side, x: +1 its left)
    this._pointBone(B[inner + 'Arm'], B[inner + 'ForeArm'], _v1.set(si * 0.55, -0.75, -0.35), w);
    this._pointBone(B[outer + 'Arm'], B[outer + 'ForeArm'], _v1.set(-si * 0.95, 0.15, 0.25), w);
    if (B.Head) this._pointBone(B.Neck ?? B.Head, B.Head, _v1.set(si * 0.35, 0.3, 0.85), w * 0.6);
  }

  // The wind of a fast fall shaking the body (w 0..1): small quick turns of the arms, legs and back.
  _buffet(w) {
    const t = performance.now() / 1000, B = this.bones;
    const n = (k, o) => (Math.sin(t * k + o) * 0.6 + Math.sin(t * k * 2.31 + o * 1.7) * 0.4) * w;
    const ax = _v1;
    for (const [name, k, a] of [['LeftForeArm', 23, 0.09], ['RightForeArm', 21, 0.09], ['LeftArm', 17, 0.05], ['RightArm', 19, 0.05], ['LeftLeg', 15, 0.07], ['RightLeg', 16, 0.07], ['Spine1', 11, 0.025], ['Head', 13, 0.04]]) {
      const b = B[name] ?? this._legs.find((l) => l.knee.name.endsWith(name))?.knee;
      if (!b) continue;
      b.quaternion.multiply(_q1.setFromAxisAngle(ax.set(1, 0.3, 0.2).normalize(), n(k, name.length) * a));
    }
    this.model.updateMatrixWorld(true);
  }

  // Turn `bone` (in the world) so the way to `child` is `dir` (in the body's frame), by weight w.
  _pointBone(bone, child, dir, w) {
    if (!bone || !child) return;
    const a = bone.getWorldPosition(_v2), now = child.getWorldPosition(_v3).sub(a).normalize();
    const want = _v4.copy(dir).transformDirection(this.model.matrixWorld);
    _q1.setFromUnitVectors(now, want);
    if (w < 1) _q1.slerp(_q3.identity(), 1 - w);
    rotateWorld(bone, _q1);
  }

  // Follow-through: a landing dips the chest and nods the head, then springs back; a quick turn of the
  // body leaves the head a moment behind. land(v): called on touching down, v = fall height (m).
  land(v, moving = false) {
    // (a hard landing, from over 3 m: the knees go deeper and it takes longer to come up: _heavy, LAND.heavy)
    this._heavy = Math.max(this._heavy ?? 0, THREE.MathUtils.clamp((v - 3) / 5, 0, 1));
    this._landV -= Math.min(1 + LAND.heavy * this._heavy, 0.25 + v * 0.15) * 2; this._landMoving = moving;
    this._fallW = 0; // (down: the legs no longer reaching for the ground, the knees take it at once)
  }
  // Down from a height (LAND_POSE; the controller's FALL_LAND): fell (m), moving, hard (standing still, from 2.5 m:
  // down onto a hand).
  landPose(fell, moving, hard) {
    const L = LAND_POSE, k = THREE.MathUtils.clamp((fell - 1) / 4, 0, 1), mv = moving ? L.moving : 1, high = fell >= 5;
    this._lp = {
      t: 0, hard, moving, k, hold: hard ? (high ? L.holdHigh : L.hold) : 0,
      dur: hard ? (high ? L.durHigh : L.durHard) : L.dur * (0.85 + 0.5 * k),
      depth: hard ? L.hand : L.depth * (0.75 + 0.5 * k) * mv,
      pitch: hard ? L.handPitch : L.pitch * (0.75 + 0.5 * k) * mv,
      side: Math.random() < 0.5 ? 1 : -1,
    };
    this._fallW = 0;
  }
  // The chest's lean in the air (_airLife: in going up, straight coming down, on forward a moment off an edge on the
  // move, over for the ground), over the whole spine, on the pose as it ends up (put on earlier, the layers after
  // it took it much further over, the longer the fall: a long fall ended folded right back).
  _airCarry() {
    const a = this._alCarry ?? 0, B = this.bones, R = this._alArms, A = AIR_LIFE;
    if (Math.abs(a) < 1e-3 && !R) return;
    const ry = this.root.rotation.y, left = _t1.set(Math.cos(ry), 0, -Math.sin(ry)), fwd = _t2.set(Math.sin(ry), 0, Math.cos(ry));
    if (Math.abs(a) >= 1e-3) for (const [n, sh] of [['Spine', 0.4], ['Spine1', 0.35], ['Spine2', 0.25]]) if (B[n]) rotateWorld(B[n], _q1.setFromAxisAngle(left, a * sh));
    // The free arms: out for balance, going round slowly falling longer, forward for the ground (AIR_LIFE).
    const ww = 1 - (this._wsW ?? 0); // (on a wall face: its hands instead, _wallPose)
    if (R && ww > 0.01) for (const [s, sd] of [['Left', 1], ['Right', -1]]) {
      const b = B[s + 'Arm']; if (!b) continue;
      const ph = R.m + (sd > 0 ? 0 : 0.7);
      rotateWorld(b, _q1.setFromAxisAngle(fwd, sd * ((A.arms + A.flail * Math.sin(R.t + (sd > 0 ? 0 : 2.1))) * R.fall * (1 - 0.6 * R.prep) + 0.3 * Math.cos(ph) * R.mill) * ww));
      if (R.mill > 0.01) rotateWorld(b, _q1.setFromAxisAngle(left, -A.millAmt * Math.sin(ph) * R.mill * ww));
      if (R.pw > 0.01) rotateWorld(b, _q1.setFromAxisAngle(left, -A.prepArms * R.pw * ww));
      if (B[s + 'ForeArm']) rotateWorld(B[s + 'ForeArm'], _q1.setFromAxisAngle(fwd, sd * 0.25 * R.fall * ww));
    }
    this.model.updateMatrixWorld(true);
  }
  // Down a wall face (WALL_POSE): hands flat on it sliding down, one foot braced on it, the other leg hanging, the
  // chest back off it and the head looking down for the ground; let go just before the ground.
  _wallPose(dt, aim) {
    const S = this.wallSlide, B = this.bones, W = WALL_POSE;
    const on = !!S && !(S.land != null && S.land < W.land) && !this.climbPose && !this.rollPose && !this.prone;
    this._wsW = damp(this._wsW ?? 0, on ? 1 : 0, on ? W.in : W.out, dt);
    if (S) { const L = (this._wsAt ??= { n: new THREE.Vector3(), at: new THREE.Vector3(), side: 1 }); if (!this._wsOn) L.side = Math.random() < 0.5 ? 1 : -1; L.n.copy(S.n); L.at.copy(S.at); }
    this._wsOn = !!S;
    const w = this._wsW, P = this._wsAt;
    if (w < 0.01 || !P || !B.Hips) return;
    const ry = this.root.rotation.y, left = _t1.set(Math.cos(ry), 0, -Math.sin(ry)), n = P.n;
    // the chest back off the wall, turned a little to look down past the braced side; the head down
    for (const [b, sh] of [['Spine', 0.3], ['Spine1', 0.35], ['Spine2', 0.35]]) if (B[b]) rotateWorld(B[b], _q1.setFromAxisAngle(left, -W.back * sh * w));
    if (B.Head) { rotateWorld(B.Head, _q1.setFromAxisAngle(left, W.look * w * (1 - aim))); rotateWorld(B.Head, _q1.setFromAxisAngle(UP, P.side * W.turn * w * (1 - aim))); }
    this.model.updateMatrixWorld(true);
    const onWall = (v, off) => v.addScaledVector(n, -(v.clone().sub(P.at).dot(n)) + off); // (onto the wall's face, `off` m out)
    // the hands: flat on it over the shoulders, sliding down with the body
    const free = this._handsFree(), gunHand = this.rifleHand === 'left' ? 'Left' : 'Right';
    for (const [s, sd] of [['Left', 1], ['Right', -1]]) {
      if (!free && s === gunHand) continue;
      const A = B[s + 'Arm'], F = B[s + 'ForeArm'], H = B[s + 'Hand'];
      if (!A || !F || !H) continue;
      const t = onWall(A.getWorldPosition(_wpv.t).addScaledVector(UP, W.handUp).addScaledVector(left, sd * W.handOut), W.palm);
      const pole = _wpv.p.set(0, -1, 0).addScaledVector(left, sd * 0.7).addScaledVector(n, 0.3).normalize();
      this._armIK(A, F, H, t, pole, w);
    }
    // the legs: one foot braced on it (the knee bent up), the other hanging a little off it
    for (const [s, sd] of [['Left', 1], ['Right', -1]]) {
      const U = B[s + 'UpLeg'], K = B[s + 'Leg'], F = B[s + 'Foot'];
      if (!U || !K || !F) continue;
      const hip = U.getWorldPosition(_wpv.h), len = hip.distanceTo(K.getWorldPosition(_wpv.k)) + _wpv.k.distanceTo(F.getWorldPosition(_wpv.f));
      const brace = sd === P.side, t = _wpv.t.copy(hip);
      if (brace) onWall(t.addScaledVector(UP, -len * W.brace), W.toe);
      else t.addScaledVector(UP, -len * W.hang).addScaledVector(n, W.away).addScaledVector(left, sd * 0.05);
      const pole = _wpv.p.copy(n).negate().addScaledVector(UP, 0.4).normalize(); // (the knee towards the wall)
      this._armIK(U, K, F, t, pole, w, CLIMB_REACH, CLIMB_FOLD);
    }
    this.model.updateMatrixWorld(true);
  }
  // Nothing in the hands (no gun, or it's away on the back): the arms are free for balance and to land on.
  // The fingers of a hand holding nothing (rigLife.js fingerLife): a relaxed cascade, a little spread, rippling now
  // and then; splayed open bracing on a wall or landing hard.
  _fingerLife(dt, ik) {
    if (Character.fingerLife === false) return;
    if (!this._handRig()) return;
    const busy = this._band || this.climbPose || this.rollPose || this._meleeNow || /^death/.test(this.currentName ?? '') ? 1 : 0;
    const empty = this._handsFree(), gripR = this._grips?.Right?.w ?? 0;
    const free = {
      Left: busy ? 0 : empty ? 1 : this.rifleHand === 'right' ? 1 - Math.min(1, ik + (this._hold ?? 0)) : 0,
      Right: busy ? 0 : empty ? 1 : 1 - gripR,
    };
    const wall = this._wsW ?? 0, lp = this._lp, land = lp ? (this._lpE ?? 0) * (lp.hard ? 1 : 0.5 * Math.min(1, lp.k ?? 0)) : 0, brace = Math.max(wall, land);
    const gunHand = empty ? null : this.rifleHand === 'left' ? 'Left' : 'Right';
    const splay = { Left: gunHand === 'Left' || (gunHand && ik > 0.5) ? 0 : brace, Right: gunHand === 'Right' ? 0 : brace };
    this._fT = (this._fT ?? Math.random() * 10) + dt;
    fingerLife(this._hands, free, splay, this._fT, dt);
  }
  _handsFree() { return !this.armed || !!(this.rifleGone || this.holstered || this._rifleHidden); }
  // A hand on a wall alongside, or both put out to one run into (the controller's wallTouch, WALL_TOUCH): the free
  // hand (with a gun, only the left, the gun kept in the right) flat on it a little ahead of the shoulder.
  _wallTouch(dt) {
    const T = this.wallTouch, B = this.bones, P = WALL_HAND;
    const on = !!T && !this.climbPose && !this.rollPose && !this.prone && !this.wallSlide && !this.trigger && !this.coverWall;
    this._wtW = damp(this._wtW ?? 0, on ? 1 : 0, on ? (T.front ? P.slap : P.in) : P.out, dt);
    if (T) { const L = (this._wtAt ??= { at: new THREE.Vector3(), n: new THREE.Vector3(), side: 1, front: false }); L.at.copy(T.at); L.n.copy(T.n); L.side = T.side; L.front = T.front; }
    const w = this._wtW, L = this._wtAt;
    if (w < 0.01 || !L || !B.Hips) return;
    this.model.updateMatrixWorld(true);
    const ry = this.root.rotation.y, left = _t1.set(Math.cos(ry), 0, -Math.sin(ry)), fwd = _t2.set(Math.sin(ry), 0, Math.cos(ry));
    const free = this._handsFree();
    for (const [s, sd] of [['Left', 1], ['Right', -1]]) {
      if (!L.front && sd !== L.side) continue;
      if (!free && s !== 'Left') continue; // (the gun stays in the right hand)
      const A = B[s + 'Arm'], F = B[s + 'ForeArm'], H = B[s + 'Hand'];
      if (!A || !F || !H) continue;
      const sh = A.getWorldPosition(_wpv.h);
      const t = _wpv.t.copy(L.at);
      if (L.front) t.addScaledVector(left, sd * P.spread).setY(sh.y + P.up);
      else t.addScaledVector(fwd, P.ahead).setY(sh.y + P.up);
      t.addScaledVector(L.n, P.palm);
      // (out of reach: not stretched for it)
      if (t.distanceTo(sh) > P.reach) continue;
      const pole = _wpv.p.set(0, -1, 0).addScaledVector(left, sd * 0.6).addScaledVector(fwd, -0.3).normalize();
      this._armIK(A, F, H, t, pole, w * (L.front ? 1 : P.weight));
    }
  }
  // How far into the landing (LAND_POSE): 0 to 1 going down, held, back to 0 coming up.
  _landTick(dt) {
    const lp = this._lp, L = LAND_POSE;
    this._lpE = 0;
    if (!lp) return;
    lp.t += dt;
    if (lp.t >= lp.dur || this.prone || this.rollPose || this.climbPose || this._rag) { this._lp = null; return; }
    this._lpE = lp.t < L.down ? smooth(0, L.down, lp.t) : 1 - smooth(L.down + lp.hold, lp.dur, lp.t);
  }
  // The rest of the landing over the hips' drop (_updateLand): the chest over, the head nodding on and back, the
  // free arms out in front; hard, one hand down on the ground.
  _landPose(aim) {
    const lp = this._lp, e = this._lpE ?? 0, B = this.bones, L = LAND_POSE;
    if (!lp || e < 0.005 || !B.Hips) return;
    const ry = this.root.rotation.y, left = _t1.set(Math.cos(ry), 0, -Math.sin(ry)), fwd = _t2.set(Math.sin(ry), 0, Math.cos(ry));
    const free = 1 - aim;
    for (const [n, sh] of [['Spine', 0.45], ['Spine1', 0.35], ['Spine2', 0.2]]) if (B[n]) rotateWorld(B[n], _q1.setFromAxisAngle(left, lp.pitch * sh * e));
    if (B.Head) {
      const nod = L.nod * (0.6 + 0.6 * lp.k) * Math.sin(Math.PI * Math.min(1, lp.t / 0.32));
      rotateWorld(B.Head, _q1.setFromAxisAngle(left, (-0.45 * lp.pitch * e + nod) * free));
    }
    const hands = this._handsFree();
    const down = lp.hard ? (hands ? (lp.side > 0 ? 'Left' : 'Right') : this.rifleHand === 'left' ? 'Right' : 'Left') : null;
    if (hands) for (const [s, sd] of [['Left', 1], ['Right', -1]]) {
      if (s === down || !B[s + 'Arm']) continue;
      rotateWorld(B[s + 'Arm'], _q1.setFromAxisAngle(left, -L.arms * e));
      rotateWorld(B[s + 'Arm'], _q1.setFromAxisAngle(fwd, sd * L.out * e));
    }
    if (down && B[down + 'Arm']) {
      const sd = down === 'Left' ? 1 : -1; // (the body tipped a little to that side, the shoulder down to the hand)
      for (const [n, sh] of [['Spine', 0.5], ['Spine1', 0.3], ['Spine2', 0.2]]) if (B[n]) rotateWorld(B[n], _q1.setFromAxisAngle(fwd, -sd * L.tip * sh * e));
      this.model.updateMatrixWorld(true);
      const hip = B.Hips.getWorldPosition(_lpv.h);
      const t = _lpv.t.set(hip.x, this.root.position.y + 0.03, hip.z).addScaledVector(fwd, L.reach[0]).addScaledVector(left, sd * L.reach[1]);
      const pole = _lpv.p.copy(fwd).multiplyScalar(-0.6).addScaledVector(left, sd).addScaledVector(UP, 0.2).normalize();
      this._armIK(B[down + 'Arm'], B[down + 'ForeArm'], B[down + 'Hand'], t, pole, smooth(0.35, 1, e));
    }
    this.model.updateMatrixWorld(true);
  }
  // Feet on uneven ground (FOOT_IK), on top of the clips: the floor under each foot found (Character.groundAt, the
  // world's: main.js), each foot moved up or down to it from where the clip has it (it was made on flat ground at
  // the body's own height), the hips lowered to the lower foot so the leg reaches, the leg bent to it (two-bone IK,
  // the knee kept pointing where it did), and a foot on the ground turned to the floor's slope. Only standing on
  // something (not in the air, climbing, lying down, rolling or falling from the plane); eased in and out.
  _footIK(dt) {
    const G = Character.groundAt, F = this._fik, B = this.bones, root = this.root.position;
    if (!G || !B.Hips || this._legs.length < 2 || dt <= 0) return;
    // (on the ground: not moving up or down fast, the floor under it right there)
    const vy = F.lastY === null ? 0 : (root.y - F.lastY) / dt;
    F.lastY = root.y;
    F.vy = damp(F.vy, vy, 10, dt);
    const n = this.currentName ?? '';
    const free = !this.prone && !this.rollPose && !this.climbPose && !(this.skyPose >= 1) && !/^(death|hang|climb|jump|run_jump|skydive|rope|wall)/.test(n);
    const on = free && Math.abs(F.vy) < 2.5 && Math.abs(G(root.x, root.z, root.y + 0.05) - root.y) < 0.2;
    F.w = damp(F.w, on ? 1 : 0, on ? 6 : 14, dt);
    if (F.w < 0.01) { F.off[0] = F.off[1] = 0; F.k = 1; F.still = 0; if (this._ikFeet) for (const o of this._ikFeet) { o.locked = false; o.lw = 0; } return; }
    const ry = this.root.rotation.y, right = _v5.set(Math.cos(ry), 0, -Math.sin(ry));
    const feet = this._ikFeet ??= this._legs.map((L) => ({ f: new THREE.Vector3(), t: new THREE.Vector3(), q: new THREE.Quaternion(), g: 0, n: new THREE.Vector3(0, 1, 0), plant: 0, tg: new THREE.Vector3(), lock: new THREE.Vector3(), locked: false, lw: 0, len: L.up.getWorldPosition(new THREE.Vector3()).distanceTo(L.knee.getWorldPosition(new THREE.Vector3())) + L.knee.getWorldPosition(new THREE.Vector3()).distanceTo(L.foot.getWorldPosition(new THREE.Vector3())) }));
    // (how fast the body goes over the ground, for the planted feet)
    const spR = F.lastX === undefined ? 0 : Math.hypot(root.x - F.lastX, root.z - F.lastZ) / dt;
    F.lastX = root.x; F.lastZ = root.z;
    F.speed = spR > 20 ? 99 : damp(F.speed ?? 0, spR, 12, dt); // (put somewhere: let go)
    // How it's going: the body's speed over the ground (eased), the stride warp (gaitFit.js), standing still.
    const v = this._mo.v, sp = Math.hypot(v.x, v.z);
    const fit = Character.fit !== false; // (the fitting to a person's step and stance: off only to compare, in tests)
    F.k = damp(F.k ?? 1, sp > 0.3 && fit ? this._strideK(sp) : 1, 8, dt);
    const still = fit && sp < 0.15 && /^idle/.test(n);
    F.still = damp(F.still ?? 0, still ? 1 : 0, still ? 3 : 12, dt);
    let drop = 0, locks = false;
    for (let i = 0; i < 2; i++) {
      const L = this._legs[i], o = feet[i];
      L.foot.getWorldPosition(o.f); L.toe.getWorldPosition(o.t); L.foot.getWorldQuaternion(o.q);
      // the floor under the ankle (from a step above the body's own floor), and under the toes and to the side
      const top = root.y + FOOT_IK.up;
      const g = G(o.f.x, o.f.z, top), gt = G(o.t.x, o.t.z, top);
      const sx = o.f.x + right.x * 0.12, sz = o.f.z + right.z * 0.12, gs = G(sx, sz, top);
      const want = THREE.MathUtils.clamp(g - root.y, -FOOT_IK.down, FOOT_IK.up);
      F.off[i] = damp(F.off[i], want, FOOT_IK.ease, dt);
      drop = Math.min(drop, F.off[i]);
      // the floor's slope there (its normal), for a foot on it
      const ax = o.t.x - o.f.x, az = o.t.z - o.f.z;
      if (ax * ax + az * az > 0.003) {
        _v1.set(ax, gt - g, az); _v2.set(sx - o.f.x, gs - g, sz - o.f.z);
        o.n.crossVectors(_v1, _v2).normalize(); if (o.n.y < 0) o.n.negate();
        if (o.n.y < Math.cos(FOOT_IK.tilt)) o.n.set(0, 1, 0); // (a ledge's edge, not a slope)
      } else o.n.set(0, 1, 0);
      // planted: the ankle near its standing height over the body's own floor (not in a step)
      o.plant = THREE.MathUtils.clamp(1 - (o.f.y - root.y - (this._ankleH ??= this._measureAnkle())) / FOOT_IK.lifted, 0, 1);
      o.tg.copy(o.f); o.tg.y += F.off[i] * F.w; o.yaw = 0;
    }
    // Where each foot goes across the ground:
    const hips = B.Hips, hipsW = hips.getWorldPosition(_v3).clone();
    let moved = Math.abs(F.k - 1) > 0.01;
    // - the stride warped along the way it goes: each foot's distance ahead of or behind the hips x k
    if (moved && sp > 0.3) {
      const ux = v.x / sp, uz = v.z / sp;
      for (const o of feet) {
        const along = (o.f.x - root.x) * ux + (o.f.z - root.z) * uz; // (from the body's point on the ground, not the hips: they sway along it, side-stepping)
        o.tg.x += ux * along * (F.k - 1) * F.w; o.tg.z += uz * along * (F.k - 1) * F.w;
      }
    }
    // - the stride centred: a clip whose body is a little twisted (the run's) has one foot reach further ahead and
    //   the other trail further behind, so that leg looks to drag; each foot's average place along the way it goes
    //   (over STRIDE_EVEN.avg s) is brought to the two feet's average
    {
      const E = STRIDE_EVEN, on = fit && sp > E.from ? Math.min(1, (sp - E.from) / E.full) : 0;
      if (sp > 0.3) {
        const ux = v.x / sp, uz = v.z / sp, a = 1 - Math.exp(-dt / E.avg);
        for (const o of feet) { o.along = (o.f.x - root.x) * ux + (o.f.z - root.z) * uz; o.avg = (o.avg ?? o.along) + (o.along - (o.avg ?? o.along)) * a; }
        const mid = (feet[0].avg + feet[1].avg) / 2;
        F.even = damp(F.even ?? 0, on, 6, dt);
        if (F.even > 0.01) {
          for (const o of feet) { const d = THREE.MathUtils.clamp(mid - o.avg, -E.most, E.most) * F.even * F.w; o.tg.x += ux * d; o.tg.z += uz * d; }
          moved = true;
        }
      } else { F.even = 0; for (const o of feet) o.avg = undefined; }
    }
    // - the feet kept a foot's width apart sideways (the left on the left), so the legs don't brush or cross
    {
      const [L0, R0] = feet;
      const lat = this._legs[0].up.getWorldPosition(_t1).sub(this._legs[1].up.getWorldPosition(_t2)); // (towards the left leg)
      lat.y = 0; lat.normalize();
      const gap = (L0.tg.x - R0.tg.x) * lat.x + (L0.tg.z - R0.tg.z) * lat.z, need = FOOT_IK.gap - gap;
      // (only while the feet pass each other: a foot well ahead of the other is clear of it)
      const ahead = Math.abs((L0.tg.x - R0.tg.x) * lat.z - (L0.tg.z - R0.tg.z) * lat.x);
      const pass = THREE.MathUtils.clamp(1 - (ahead - 0.12) / 0.2, 0, 1);
      // (going mostly forwards or back: side-stepping, the clip's own crossing step is kept, its stride with it)
      const fore = sp > 0.3 ? Math.abs(v.x * lat.z - v.z * lat.x) / sp : 1;
      const keep = THREE.MathUtils.clamp((fore - 0.75) / 0.15, 0, 1);
      if (fit && need > 0 && pass > 0 && keep > 0) {
        const push = Math.min(need, 0.25) * 0.5 * pass * keep * F.w;
        L0.tg.addScaledVector(lat, push); R0.tg.addScaledVector(lat, -push);
        moved = true;
      }
    }
    // - the planted feet kept where they were put down (a blend, a stop, a turn on the spot: FOOT_LOCK), or let go
    for (const o of feet) {
      const L2 = FOOT_LOCK, slip = o.locked ? Math.hypot(o.tg.x - o.lock.x, o.tg.z - o.lock.z) : 0;
      const all = fit && Character.lockAll !== false, Y = this.dyn;
      // (braking hard to a stop: the feet planted by their step's phase too, the stop taken on them, not slid out)
      const braking = Y && Y.grounded && F.speed > 0.4 && -(Y.ax * Y.vx + Y.az * Y.vz) / Math.max(0.1, Math.hypot(Y.vx, Y.vz)) > L2.brakeFrom;
      const moving = all && (F.speed > L2.fastFrom || braking);
      const most = all ? L2.fast : L2.speed, slipMax = moving ? L2.slip + L2.slipPer * F.speed : L2.slip;
      // (the clip's foot over the ground: how fast it goes, from last frame)
      const fsp = o.prev ? Math.hypot(o.tg.x - o.prev.x, o.tg.z - o.prev.z) / dt : 99;
      (o.prev ??= new THREE.Vector3()).copy(o.tg);
      const lift = moving ? L2.liftFast : L2.lift;
      const down = moving ? o.plant > L2.plantFast && (braking || fsp < L2.still * F.speed + L2.stillAdd) : o.plant > L2.plant;
      if (o.plant < lift) o.lifted = true;
      // (turning on the spot: one foot steps at a time; the other holds a little longer, TURN_FEET)
      const T = TURN_FEET, turning = F.speed < T.speed && fit, other = feet[feet.indexOf(o) ^ 1];
      const waitK = turning && other.step !== undefined && other.step < 1 ? T.wait : 1;
      if (o.locked && (o.plant < lift || F.speed > most || slip > slipMax * waitK || F.w < 0.5)) {
        o.locked = false;
        if (turning && slip > slipMax * waitK && o.plant >= lift) o.step = 0; // (pulled off by the turn: a step, not a slide)
      }
      // (a new step down: held from where it lands, even while the last hold is still letting go)
      else if (!o.locked && down && F.speed < most && F.w > 0.5 && (o.lw < 0.05 || (moving && o.lifted) || (all && o.plant > 0.95 && fsp < 0.3))) { o.locked = true; o.lifted = false; o.lock.copy(o.tg); if (this.stairOn && Character.stairFeet !== false) this._onTread(o, root.y); } // (or flat down and still in the clip: held again at once)
      o.lw = damp(o.lw, o.locked ? 1 : 0, o.locked ? (moving ? L2.onFast : L2.on) : L2.off, dt);
      if (!o.locked && o.lw > 0.001) o.lock.lerp(o.tg, 1 - Math.exp(-L2.off * dt)); // (letting go: drifting back to the clip's foot)
      // (a turn's step: the foot lifted on its way back to the clip's place)
      if (o.step !== undefined) {
        o.step += dt / TURN_FEET.time;
        if (o.step >= 1 || F.speed > TURN_FEET.speed * 2) o.step = undefined;
        else { o.tg.y += Math.sin(Math.PI * o.step) * TURN_FEET.lift * F.w; o.lw = Math.min(o.lw, 1 - o.step); locks = true; }
      }
      // (planted while the body turns: the foot keeps its own heading, TURN_FEET.twist at most)
      if (o.locked && o.lockYaw === undefined) o.lockYaw = ry;
      if (o.lockYaw !== undefined && o.lw > 0.01) { // (eased out with the hold as it lets go)
        o.yaw = THREE.MathUtils.clamp(Math.atan2(Math.sin(o.lockYaw - ry), Math.cos(o.lockYaw - ry)), -TURN_FEET.twist, TURN_FEET.twist) * o.lw * F.w;
        if (Math.abs(o.yaw) > 1e-3) locks = true;
      }
      if (!o.locked && o.lw <= 0.01) o.lockYaw = undefined;
      if (o.lw > 0.01 && Math.hypot(o.tg.x - o.lock.x, o.tg.z - o.lock.z) > 0.002) locks = true;
      if (o.lw > 0.001) {
        const k = o.lw * F.w, gx = o.tg.x, gz = o.tg.z;
        o.tg.x += (o.lock.x - o.tg.x) * k; o.tg.z += (o.lock.z - o.tg.z) * k; // (held where it was put down)
        // (on stairs, held on another step than the clip's foot is over: at that step's height)
        if (this.stairOn || o.onTread) {
          const top = root.y + FOOT_IK.up, dy = G(o.tg.x, o.tg.z, top) - G(gx, gz, top);
          if (Math.abs(dy) > 0.005 && Math.abs(dy) < FOOT_IK.up) o.tg.y += dy;
        }
      }
      if (!o.locked && o.lw < 0.05) o.onTread = false;
    }
    // - standing still: the weight shifts slowly from foot to foot (the hips over one, then the other, as a
    //   person standing does)
    let shift = 0;
    if (F.still > 0.01) {
      const t = (this._shiftT = (this._shiftT ?? Math.random() * 100) + dt);
      shift = (Math.sin(t * 2 * Math.PI / IDLE_SHIFT.period) * 0.8 + Math.sin(t * 2 * Math.PI / (IDLE_SHIFT.period * 0.41) + 1.3) * 0.2) * IDLE_SHIFT.side * F.still * F.w;
      moved = true;
    }
    // - the toes: not into the floor
    let toes = false;
    for (let i = 0; i < 2; i++) {
      const L = this._legs[i], tip = (L.tip ??= L.toe.children.find((c) => c.isBone) ?? null);
      const pt = (tip ?? L.toe).getWorldPosition(_v1);
      if (fit && pt.y < G(pt.x, pt.z, root.y + FOOT_IK.up) - 0.005) toes = true;
    }
    drop = Math.max(drop, -FOOT_IK.drop) * F.w;
    if (!moved && !locks && !toes && Math.abs(drop) < 1e-3 && Math.abs(F.off[0]) < 2e-3 && Math.abs(F.off[1]) < 2e-3 && feet.every((o) => o.n.y > 0.999)) return; // (flat, as the clip has it)
    // - the hips down a little more where a longer step can't otherwise reach
    for (let i = 0; i < 2; i++) {
      const hj = this._legs[i].up.getWorldPosition(_v1); hj.y += drop;
      const over = hj.distanceTo(feet[i].tg) - feet[i].len * 0.985;
      if (over > 0 && feet[i].plant > 0.3) drop -= Math.min(over, FOOT_IK.reach);
    }
    drop = Math.max(drop, -FOOT_IK.drop - FOOT_IK.reach);
    // The hips down (and over to one foot, standing) (in their parent's space; put back at the start of the next frame).
    F.hipsSave = hips.position.clone();
    const hp = hips.getWorldPosition(_v3); hp.y += drop; hp.addScaledVector(right, shift);
    hips.position.copy(hips.parent.worldToLocal(hp));
    if (shift) {
      // the pelvis tips a little with it (the loaded side up), the spine back upright over it
      const fwd = _v2.set(Math.sin(ry), 0, Math.cos(ry));
      rotateWorld(hips, _q1.setFromAxisAngle(fwd, shift * IDLE_SHIFT.tip));
      if (B.Spine) rotateWorld(B.Spine, _q1.setFromAxisAngle(fwd, -shift * IDLE_SHIFT.tip * 1.15));
    }
    this.model.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const L = this._legs[i], o = feet[i];
      const target = _v4.copy(o.tg);
      // the knee kept pointing where the clip has it: off the hip-to-ankle line
      const h = L.up.getWorldPosition(_v1), k = L.knee.getWorldPosition(_v2), a = L.foot.getWorldPosition(_v3);
      const mid = h.add(a).multiplyScalar(0.5), pole = k.sub(mid);
      if (pole.lengthSq() < 1e-6) pole.set(Math.sin(ry), 0, Math.cos(ry));
      if (o.yaw) pole.applyAxisAngle(UP, o.yaw); // (a planted foot turned from the body: its knee with it)
      this._armIK(L.up, L.knee, L.foot, target, pole.clone(), 1, 0.999, 8 * DEG);
      // the foot as the clip turned it (and as it was put down, standing), then tilted to the floor (planted only)
      const tilt = _q2.setFromUnitVectors(UP, o.n);
      _q3.identity().slerp(tilt, o.plant * F.w * 0.85);
      if (o.yaw) _q3.multiply(_q4.setFromAxisAngle(UP, o.yaw));
      setWorldQuat(L.foot, _q1.copy(_q3).multiply(o.q));
      if (fit) this._toesUp(L, root.y);
    }
    this.model.updateMatrixWorld(true);
  }
  // A far soldier's feet on the floor under them (FOOT_LITE): cheap enough for a dozen soldiers far off.
  _footLite(dt) {
    const G = Character.groundAt, B = this.bones, root = this.root.position;
    if (!G || !B.Hips || this._legs.length < 2 || dt <= 0) return;
    const F = (this._fl ??= { off: [0, 0], want: [0, 0], n: FOOT_LITE.every, w: 0 }), n = this.currentName ?? '';
    const free = !this.prone && !this.rollPose && !this.climbPose && !(this.skyPose >= 1) && !/^(death|hang|climb|jump|run_jump|skydive|rope|wall)/.test(n);
    F.w = damp(F.w, free ? 1 : 0, free ? 6 : 14, dt);
    if (F.w < 0.01) { F.off[0] = F.off[1] = 0; return; }
    const top = root.y + FOOT_IK.up;
    if (++F.n >= FOOT_LITE.every) { // (the floor under each foot, now and then)
      F.n = 0;
      for (let i = 0; i < 2; i++) { const f = this._legs[i].foot.getWorldPosition(_v1); F.want[i] = THREE.MathUtils.clamp(G(f.x, f.z, top) - root.y, -FOOT_IK.down, FOOT_IK.up); }
    }
    for (let i = 0; i < 2; i++) F.off[i] = damp(F.off[i], F.want[i], FOOT_LITE.ease, dt);
    const drop = Math.max(Math.min(F.off[0], F.off[1], 0), -FOOT_IK.drop) * F.w;
    if (Math.abs(F.off[0]) < 3e-3 && Math.abs(F.off[1]) < 3e-3) return; // (flat: as the clip has it)
    const tg = [this._legs[0].foot.getWorldPosition(new THREE.Vector3()), this._legs[1].foot.getWorldPosition(new THREE.Vector3())];
    tg[0].y += F.off[0] * F.w; tg[1].y += F.off[1] * F.w;
    const hips = B.Hips;
    this._fik.hipsSave ??= hips.position.clone(); // (put back at the start of the next update, as the full one's)
    const hp = hips.getWorldPosition(_v3); hp.y += drop;
    hips.position.copy(hips.parent.worldToLocal(hp));
    this.model.updateMatrixWorld(true);
    const ry = this.root.rotation.y;
    for (let i = 0; i < 2; i++) {
      const L = this._legs[i], h = L.up.getWorldPosition(_v1), k = L.knee.getWorldPosition(_v2), a = L.foot.getWorldPosition(_v4);
      const pole = k.sub(h.add(a).multiplyScalar(0.5));
      if (pole.lengthSq() < 1e-6) pole.set(Math.sin(ry), 0, Math.cos(ry));
      const q = L.foot.getWorldQuaternion(_q2);
      this._armIK(L.up, L.knee, L.foot, tg[i], pole.clone(), 1, 0.999, 8 * DEG);
      setWorldQuat(L.foot, q); // (the foot kept as the clip turned it)
    }
    this.model.updateMatrixWorld(true);
  }
  // A foot put down on a stair (STAIR_FEET): its held place moved along the flight to the middle of the step under
  // the middle of the foot (between the ankle and the toes).
  _onTread(o, y0) {
    const G = Character.groundAt, S = STAIR_FEET, a = this.stairWay ?? this.root.rotation.y, ux = Math.sin(a), uz = Math.cos(a);
    const mx = (o.lock.x + o.t.x) / 2, mz = (o.lock.z + o.t.z) / 2, top = y0 + FOOT_IK.up, g0 = G(mx, mz, top);
    let fwd = S.look, back = S.look;
    for (let d = S.scan; d <= S.look; d += S.scan) if (Math.abs(G(mx + ux * d, mz + uz * d, top) - g0) > S.edge) { fwd = d - S.scan / 2; break; }
    for (let d = S.scan; d <= S.look; d += S.scan) if (Math.abs(G(mx - ux * d, mz - uz * d, top) - g0) > S.edge) { back = d - S.scan / 2; break; }
    if (fwd >= S.look && back >= S.look) return; // (no step edge near: a landing)
    const m = THREE.MathUtils.clamp((fwd - back) / 2, -S.most, S.most);
    o.lock.x += ux * m; o.lock.z += uz * m; o.onTread = true; o.treadM = m;
  }
  // The toes kept out of the floor: the foot tipped up on its heel if the ball of the foot is under it, then the
  // toes bent up if their tips are (a crouch's toes, a foot on a slope).
  _toesUp(L, y0) {
    const G = Character.groundAt;
    for (const [bone, end] of [[L.foot, L.toe], [L.toe, L.tip]]) {
      if (!end) continue;
      const pe = end.getWorldPosition(_t1), pb = bone.getWorldPosition(_t2);
      const g = G(pe.x, pe.z, y0 + FOOT_IK.up) + 0.004;
      if (pe.y >= g) continue;
      const len = pb.distanceTo(pe);
      if (len < 1e-4) continue;
      const fwd = _t3.subVectors(pe, pb).normalize(), side = _t4.crossVectors(fwd, UP);
      if (side.lengthSq() < 1e-6) continue;
      side.normalize();
      const ang = Math.min(FOOT_IK.toe, Math.asin(Math.min(1, (g - pe.y) / len)));
      rotateWorld(bone, _q1.setFromAxisAngle(side, ang)); // (about the way it points x up: + lifts its end)
    }
  }
  // Dead (DEAD_POSE): the body comes to lie along the ground under it (a slope, not flat through it) as its fall
  // ends; killed lying down it goes limp where it lies (deadProne: controller.die), the head down onto the ground,
  // the shoulders slack.
  _deadLayer(dt) {
    const B = this.bones, G = Character.groundAt, n = this.currentName ?? '';
    const dying = /^death/.test(n);
    this._deadW = damp(this._deadW ?? 0, this.deadProne ? 1 : 0, 3, dt);
    if (this._deadW > 0.01 && B.Head) {
      const ry = this.root.rotation.y, side = _t1.set(Math.cos(ry), 0, -Math.sin(ry));
      if (B.Neck) rotateWorld(B.Neck, _q1.setFromAxisAngle(side, DEAD_POSE.neck * this._deadW));
      rotateWorld(B.Head, _q1.setFromAxisAngle(side, DEAD_POSE.head * this._deadW));
      for (const [k, sg] of [['LeftArm', 1], ['RightArm', -1]]) if (B[k]) rotateWorld(B[k], _q1.setFromAxisAngle(_t2.set(Math.sin(ry), 0, Math.cos(ry)), sg * DEAD_POSE.arms * this._deadW));
    }
    if (!(dying || this.deadProne) || !G || !B.Hips) return;
    const a = this.current, p = a ? a.time / (a.getClip().duration || 1) : 1;
    const w = this.deadProne ? 1 : THREE.MathUtils.smoothstep(p, DEAD_POSE.from, DEAD_POSE.to);
    if (w < 0.01) return;
    const h = B.Hips.getWorldPosition(_t3), y0 = this.root.position.y + 0.6, r = DEAD_POSE.span;
    const gx1 = G(h.x + r, h.z, y0), gx0 = G(h.x - r, h.z, y0), gz1 = G(h.x, h.z + r, y0), gz0 = G(h.x, h.z - r, y0);
    if (![gx1, gx0, gz1, gz0].every(Number.isFinite)) return;
    const nrm = _t4.set(-(gx1 - gx0) / (2 * r), 1, -(gz1 - gz0) / (2 * r)).normalize();
    if (nrm.y < Math.cos(DEAD_POSE.most)) return; // (a wall's edge or a ledge: not a slope)
    rotateWorld(B.Hips, _q2.identity().slerp(_q3.setFromUnitVectors(UP, nrm), w));
  }
  // A plain jump or fall (AIR_LIFE): the knees up on the way up, the chest in; coming down, the chest straight, the
  // head looking for the ground, and on a long fall free arms out for balance. Over the jump's held pose; the legs
  // reaching for the ground (_updateFall) come after and take them on the way down.
  _airLife(dt, aim) {
    const n = this.currentName ?? '', B = this.bones, A = AIR_LIFE;
    const y = this.root.position.y, vy = this._alY === undefined ? 0 : (y - this._alY) / Math.max(dt, 1e-4);
    this._alY = y;
    const on = (n === 'jump_loop' || n === 'jump_up') && !this.airRun && !this.climbPose && !(this.skyPose > 0) && !this.prone && Math.abs(vy) < 40;
    this._alW = damp(this._alW ?? 0, on ? 1 : 0, on ? 8 : 12, dt);
    this._alVy = damp(this._alVy ?? 0, on ? vy : 0, 10, dt);
    if (this._alW < 0.01 || !B.Hips) { this._alT = 0; this._alCarry = 0; this._alArms = null; return; }
    this._alT = on ? (this._alT ?? 0) + dt : 0;
    const w = this._alW, ry = this.root.rotation.y, left = _t1.set(Math.cos(ry), 0, -Math.sin(ry)), fwd = _t2.set(Math.sin(ry), 0, Math.cos(ry));
    const up = THREE.MathUtils.clamp(this._alVy / 3, 0, 1), down = THREE.MathUtils.clamp(-this._alVy / 4, 0, 1);
    // knees up on the way up, the most near the top (eased out as it comes down: the legs then reach for the ground)
    this._alTuck = damp(this._alTuck ?? 0, on && !this.offEdge && this._alVy > -1.5 ? 1 : 0, 7, dt);
    const fT = this.fallT ?? 0, prep = fT > 0.12 && this.airLand != null ? smooth(A.prep, 0, this.airLand) : 0;
    const tk = this._alTuck * w;
    for (const s of ['Left', 'Right']) {
      if (B[s + 'UpLeg']) rotateWorld(B[s + 'UpLeg'], _q1.setFromAxisAngle(left, -A.tuck * tk));
      if (B[s + 'Leg']) rotateWorld(B[s + 'Leg'], _q1.setFromAxisAngle(left, A.knee * tk));
    }
    // the chest in going up, straight coming down; the head down for the ground (not aiming: the aim has the head)
    // (put on last, _airCarry: put on here, the layers after it took it much further over, the longer the fall)
    this._alCarry = (A.lean * up - A.back * down + A.prepLean * prep + A.carry * (this.airLean ?? 0) * (1 - smooth(0.25, 0.8, fT))) * w;
    const free = 1 - aim;
    if (B.Head && down > 0) rotateWorld(B.Head, _q1.setFromAxisAngle(left, (A.look * down + A.prepLook * prep) * w * free));
    // a long fall: free arms up and out, moving a little
    // (longer still: going round slowly; just before the ground: forward, ready for it. Put on last, _airCarry:
    // the empty hands' hang, after this, would put them back down by the sides)
    const fall = THREE.MathUtils.smoothstep(fT, A.long, A.long + 0.5) * w;
    const mill = smooth(A.mill, A.mill + 0.5, fT) * (1 - prep) * w, pw = prep * w;
    this._alArms = (fall > 0.01 || pw > 0.01) && this._handsFree() ? { fall, mill, pw, prep, t: this._alT * A.rate * 2 * Math.PI, m: this._alT * A.millRate * 2 * Math.PI } : null;
    this.model.updateMatrixWorld(true);
  }
  // Lying still (PRONE_LIFE): the weight rolling slowly side to side, a lower leg lifting off the ground now and then,
  // the head looking round a little. Not dead, not crawling, the head and chest left to the aim while aiming.
  _proneLife(dt, aim) {
    const B = this.bones, P = PRONE_LIFE;
    const on = this.prone && !this.deadProne && this.currentName === 'prone_idle';
    this._plW = damp(this._plW ?? 0, on ? 1 : 0, on ? 2 : 10, dt);
    if (this._plW < 0.01 || !B.Hips) return;
    const L = (this._pl ??= { t: Math.random() * 50, seed: Math.random() * 10, leg: -1, legT: 0, next: 2 + Math.random() * P.every, lift: [0, 0] });
    L.t += dt;
    const w = this._plW, ry = this.root.rotation.y, left = _t1.set(Math.cos(ry), 0, -Math.sin(ry)), fwd = _t2.set(Math.sin(ry), 0, Math.cos(ry));
    // the weight rolling from side to side (about the body's length), the shoulders a little behind the hips
    const roll = (Math.sin(L.t * 2 * Math.PI / P.period + L.seed) * 0.75 + Math.sin(L.t * 2 * Math.PI / (P.period * 0.37) + L.seed * 2) * 0.25) * P.roll * w;
    rotateWorld(B.Hips, _q1.setFromAxisAngle(fwd, roll));
    if (B.Spine1) rotateWorld(B.Spine1, _q1.setFromAxisAngle(fwd, -roll * 0.6 * (1 - aim)));
    if (B.Spine2) rotateWorld(B.Spine2, _q1.setFromAxisAngle(fwd, -roll * 0.35 * (1 - aim)));
    // now and then a lower leg lifts off the ground (the knee bending, the foot up), held a while, then down
    if (L.leg < 0 && (L.next -= dt) <= 0) { L.leg = Math.random() < 0.5 ? 0 : 1; L.legT = 0; L.hold = P.hold * (0.6 + Math.random() * 0.8); L.amt = 0.5 + Math.random() * 0.5; }
    if (L.leg >= 0) { L.legT += dt; if (L.legT > L.hold) { L.leg = -1; L.next = P.every * (0.5 + Math.random()); } }
    for (let i = 0; i < 2; i++) {
      L.lift[i] = damp(L.lift[i], L.leg === i ? L.amt : 0, 2.2, dt);
      const knee = B[i ? 'RightLeg' : 'LeftLeg'];
      if (knee && L.lift[i] > 1e-3) rotateWorld(knee, _q1.setFromAxisAngle(left, P.lift * L.lift[i] * w));
    }
    // the head looking round a little (not aiming)
    if (B.Head && aim < 0.99) {
      const look = (Math.sin(L.t * 0.31 + L.seed) * 0.7 + Math.sin(L.t * 0.83 + L.seed * 3) * 0.3) * P.look * w * (1 - aim);
      rotateWorld(B.Head, _q1.setFromAxisAngle(UP, look));
    }
    this.model.updateMatrixWorld(true);
  }
  // Killed: the body goes limp and falls as a body does (ragdoll.js), from the pose it's in, going the way it was
  // going and pushed the way the shot or blast pushed it. o: { from (where it came from, world), power (1 a shot,
  // 2 a blast) }. False (and the death clip plays) far off (light detail), or with Character.ragdoll = false.
  startRagdoll(o = {}) {
    if (this.lite || Character.ragdoll === false || this._rag) return !!this._rag;
    try {
      this.model.updateMatrixWorld(true);
      const B = this.bones, ry = this.root.rotation.y, at = B.Spine2?.getWorldPosition(new THREE.Vector3());
      let dir = null;
      if (o.from && at) { dir = new THREE.Vector3(at.x - o.from.x, 0, at.z - o.from.z); if (dir.lengthSq() < 1e-4) dir = null; else dir.normalize(); }
      if (!dir) dir = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)).multiplyScalar(o.back ? 1 : -1); // (a shot from in front: pushed back)
      const power = o.power ?? 1;
      if (power > 1) dir.y = 0.45; // (a blast: up as well)
      const leg = B.LeftUpLeg && B.LeftLeg && B.LeftFoot ? B.LeftUpLeg.getWorldPosition(new THREE.Vector3()).distanceTo(B.LeftLeg.getWorldPosition(new THREE.Vector3())) + B.LeftLeg.getWorldPosition(new THREE.Vector3()).distanceTo(B.LeftFoot.getWorldPosition(new THREE.Vector3())) : 0.9;
      this._rag = new Ragdoll(this.model, (n) => this.model.getObjectByName('mixamorig1' + n), {
        vel: o.vel ?? this._mo.v.clone(), push: { dir: dir.normalize(), speed: RAG_PUSH[power > 1 ? 'blast' : 'shot'] * Math.min(2, power) * (power > 1 ? 1 : Math.min(2.5, o.shotK ?? 1)), at: power > 1 ? 'hips' : 'chest' },
        ground: Character.groundAt, wall: Character.wallRay, height: leg / 0.503,
      });
      return true;
    } catch (e) { this._rag = null; return false; }
  }
  stopRagdoll() { this._rag?.dispose(); this._rag = null; }
  // Where the body lies (its hips), into out; the root's place if not limp.
  bodyAt(out) { return this._rag ? this._rag.center(out) : out.copy(this.root.position); }
  // Hit (hitKick): the body gives the way the shot pushes it, on a quick spring (HIT_KICK): the chest pushed back
  // from a shot in front, forwards from behind, turned away at the side the shot came in, tipped away from it,
  // the head snapping a little more. Over the clip's own flinch.
  // at: where on the body it hit (a world point) or the part ('head', 'armL', ...): that part also reacts on its own
  // (rigLife.js hitLimbs): the head snaps, an arm is thrown back, a leg gives at the knee.
  hitKick(from, strength = 1, at = null) {
    if (!from) return;
    this.rig?.hurt?.(strength); // (a wince, on a face rigged for it)
    if (at && !this.lite) {
      const part = typeof at === 'string' ? at : (this.model.updateMatrixWorld(true), hitPart(this.bones, at));
      if (part !== 'torso') kickPart(this._parts ??= partSprings(), part, _t3.set(this.root.position.x - from.x, 0, this.root.position.z - from.z), strength);
    }
    const ry = this.root.rotation.y, dx = from.x - this.root.position.x, dz = from.z - this.root.position.z, d = Math.hypot(dx, dz);
    if (d < 1e-3) return;
    const f = (dx * Math.sin(ry) + dz * Math.cos(ry)) / d, l = (dx * Math.cos(ry) - dz * Math.sin(ry)) / d; // (ahead +, the 'left' vector +)
    const H = (this._hk ??= { p: 0, y: 0, r: 0, vp: 0, vy: 0, vr: 0 });
    const k = HIT_KICK.v * Math.min(1.5, strength) * (0.8 + Math.random() * 0.4);
    H.vp += -f * k; H.vy += l * k * HIT_KICK.turn; H.vr += l * k * HIT_KICK.tip;
  }
  _hitLayer(dt) {
    const H = this._hk;
    if (!H || dt <= 0) return;
    const K = HIT_KICK.k, C = 2 * HIT_KICK.zeta * Math.sqrt(K);
    for (const [x, v] of [['p', 'vp'], ['y', 'vy'], ['r', 'vr']]) { H[v] = (H[v] - H[x] * K * dt) / (1 + C * dt + K * dt * dt); H[x] += H[v] * dt; }
    if (Math.abs(H.p) + Math.abs(H.y) + Math.abs(H.r) < 1e-4 && Math.abs(H.vp) + Math.abs(H.vy) + Math.abs(H.vr) < 1e-3) return;
    const B = this.bones, ry = this.root.rotation.y, side = _t1.set(Math.cos(ry), 0, -Math.sin(ry)), fwd = _t2.set(Math.sin(ry), 0, Math.cos(ry));
    for (const [n, s] of [['Spine', 0.25], ['Spine1', 0.35], ['Spine2', 0.4], ['Head', 0.5]]) {
      const b = B[n]; if (!b) continue;
      rotateWorld(b, _q1.setFromAxisAngle(side, H.p * s));
      rotateWorld(b, _q1.setFromAxisAngle(UP, H.y * s));
      rotateWorld(b, _q1.setFromAxisAngle(fwd, H.r * s));
    }
    this.model.updateMatrixWorld(true);
  }
  // How much of the pose the clips matching `re` make now (their blend weights).
  // Pulled up short from a run (the controller's skid): the body's own skid (action.js).
  stopKick(speed) { stopKick(this._act, speed); }
  // The controller's dash and losses of balance (bodyDyn.js): (lx, lz) the way, in the body's frame (right, forward).
  dash(lx, lz) { dashKick(this._dyn, lx, lz); }
  stumble(tier, lx, lz) { stumbleKick(this._dyn, tier, lx, lz); }
  jumpWind() { windKick(this._dyn); }
  landCarry(lx, lz, hs, vy) { landCarryKick(this._dyn, lx, lz, hs, vy); }
  _clipW(re) {
    let w = 0;
    for (const [a] of this._blend) if (re.test(a._clipName ?? a.getClip().name)) w += a.getEffectiveWeight();
    return Math.min(1, w);
  }
  // The stride warp: the body's speed over the ground, over the speed the clip's feet go back at as it plays
  // (gaitFit.js), so a planted foot keeps still.
  _strideK(sp) {
    const a = this.current, fs = FOOT_SPEED[this.currentName];
    if (!a || !fs) return 1;
    return THREE.MathUtils.clamp(sp / (fs * Math.abs(a.timeScale || 1)), WARP.min, WARP.max);
  }
  // The ankle's height over the floor standing (the rest pose), measured once.
  _measureAnkle() {
    const L = this._legs[0];
    this.model.updateMatrixWorld(true);
    const a = L.foot.getWorldPosition(_v1).y - this.root.position.y;
    return THREE.MathUtils.clamp(a, 0.04, 0.2);
  }

  // The body's own momentum (MOMENTUM): from how the body's speed changes (in its own frame: forward and to its
  // right), a damped spring leans the chest forward speeding up and back on stopping (a little past, then
  // back), and sideways changing way; the head steadied against it. Less while aiming (the gun stays on).
  _momentum(dt, w) {
    const M = this._mo, B = this.bones, p = this.root.position;
    if (dt <= 0 || !B.Spine1) return;
    if (!M.last) { M.last = p.clone(); return; }
    let vx = (p.x - M.last.x) / dt, vz = (p.z - M.last.z) / dt;
    M.last.copy(p);
    if (Math.hypot(vx, vz) > 30) { vx = M.v.x; vz = M.v.z; } // (put somewhere: not a move)
    // (the speed eased over a moment, so a sudden stop pushes for a moment, not one frame)
    const k8 = 1 - Math.exp(-8 * dt), nx = M.v.x + (vx - M.v.x) * k8, nz = M.v.z + (vz - M.v.z) * k8;
    const ax = (nx - M.v.x) / dt, az = (nz - M.v.z) / dt;
    M.v.set(nx, 0, nz);
    const ry = this.root.rotation.y, fx = Math.sin(ry), fz = Math.cos(ry);
    const aF = THREE.MathUtils.clamp(ax * fx + az * fz, -40, 40), aR = THREE.MathUtils.clamp(ax * fz - az * fx, -40, 40);
    // the spring towards the lean the push asks for
    const tF = aF * MOMENTUM.pitch, tR = -aR * MOMENTUM.roll; // (into the push: a runner leans into speeding up and into a change of way)
    M.sv.x += ((tF - M.s.x) * MOMENTUM.k - M.sv.x * MOMENTUM.c) * dt;
    M.sv.y += ((tR - M.s.y) * MOMENTUM.k - M.sv.y * MOMENTUM.c) * dt;
    M.s.x = THREE.MathUtils.clamp(M.s.x + M.sv.x * dt, -MOMENTUM.max, MOMENTUM.max);
    M.s.y = THREE.MathUtils.clamp(M.s.y + M.sv.y * dt, -MOMENTUM.max, MOMENTUM.max);
    if (this.prone || this.rollPose || this.climbPose || this.skyPose >= 1) return;
    const k = 1 - 0.35 * Math.max(w.pitch, w.yaw); // (a moment's sway of the gun with it, as a real body's)
    const pitch = M.s.x * k, roll = M.s.y * k;
    if (Math.abs(pitch) + Math.abs(roll) < 1e-3) return;
    const side = _v4.set(fz, 0, -fx), fwd = _v1.set(fx, 0, fz); // the body's right, and forward
    for (const [n, share] of [['Spine', 0.35], ['Spine1', 0.65]]) {
      if (!B[n]) continue;
      rotateWorld(B[n], _q1.setFromAxisAngle(side, pitch * share));
      rotateWorld(B[n], _q1.setFromAxisAngle(fwd, roll * share));
    }
    if (B.Head) { rotateWorld(B.Head, _q1.setFromAxisAngle(side, -pitch * MOMENTUM.head)); rotateWorld(B.Head, _q1.setFromAxisAngle(fwd, -roll * MOMENTUM.head)); }
    this.model.updateMatrixWorld(true);
  }

  _settle(dt) {
    // landing: a damped spring (overshoots a little)
    this._heavy = (this._heavy ?? 0) * Math.exp(-1.5 * dt);
    const soft = 1 - 0.45 * this._heavy; // (a hard landing comes back up slower)
    this._landV += (-this._land * 140 * soft - this._landV * 14 * Math.sqrt(soft)) * dt;
    this._land += this._landV * dt;
    const yaw = this.root.rotation.y;
    if (this._lastYaw !== null && dt > 0) {
      const vel = wrap(yaw - this._lastYaw) / dt;
      this._yawLag = damp(this._yawLag, THREE.MathUtils.clamp(vel * 0.04, -0.15, 0.15), 10, dt); // (the head leads a turn: a person looks where they turn to)
    }
    this._lastYaw = yaw;
    if (this.prone) return;
    const B = this.bones;
    if (Math.abs(this._land) > 1e-3 && B.Spine1) {
      const ry = this.root.rotation.y, side = _v4.set(Math.cos(ry), 0, -Math.sin(ry)); // body's right
      rotateWorld(B.Spine1, _q1.setFromAxisAngle(side, -this._land * 0.5));
      if (B.Head) rotateWorld(B.Head, _q1.setFromAxisAngle(side, -this._land * 0.6));
    }
    if (Math.abs(this._yawLag) > 1e-3 && B.Head && !(this.aimW.head > 0.5)) rotateWorld(B.Head, _q1.setFromAxisAngle(UP, this._yawLag));
    this.model.updateMatrixWorld(true);
  }

  // Turn the spine so the barrel points along `dir`. Turned by twisting each spine bone about its own
  // length: about the vertical, a spine leaning into a run would also tip sideways, rolling the
  // shoulders and dropping the head (lying down the vertical is right). A twist of a leaning spine also
  // tilts the gun a little, so the turn and the raise are worked out together over a few passes, each
  // aiming at the same end: the gun off the aim by (1 - weight) of where the clip had it.
  _aimUpperBody(dir, wYaw, wPitch) {
    if (wYaw < 0.001 && wPitch < 0.001) return;
    const yawErr = () => { const g = this.barrelDir(_v3); return wrap(Math.atan2(dir.x, dir.z) - Math.atan2(g.x, g.z)); };
    const pitchErr = () => { const g = this.barrelDir(_v3); return Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) - Math.asin(THREE.MathUtils.clamp(g.y, -1, 1)); };
    const keepYaw = yawErr() * (1 - wYaw);
    const p0 = pitchErr(), keepPitch = p0 - THREE.MathUtils.clamp(p0, -1.2, 1.2) * wPitch; // raised at most 1.2 rad
    for (let pass = 0; pass < 5; pass++) {
      const dy = wYaw > 0.001 ? yawErr() - keepYaw : 0;
      if (Math.abs(dy) > 0.004) {
        for (const [n, share] of SPINE_SHARE) rotateWorld(this.bones[n], _q1.setFromAxisAngle(this._turnAxis(this.bones[n]), dy * share));
        this.model.updateMatrixWorld(true);
      }
      const dp = wPitch > 0.001 ? pitchErr() - keepPitch : 0;
      if (Math.abs(dp) > 0.004) {
        const axis = _v4.crossVectors(this.barrelDir(_v3), UP).normalize(); // + angle raises the barrel
        for (const [n, share] of SPINE_SHARE) rotateWorld(this.bones[n], _q1.setFromAxisAngle(axis, dp * share));
        this.model.updateMatrixWorld(true);
      }
      if (Math.abs(dy) <= 0.004 && Math.abs(dp) <= 0.004) break;
    }
  }

  // The axis to turn a spine, neck or head bone left or right about: its own length (a twist), or the
  // vertical when lying down.
  _turnAxis(bone) { return this.prone ? UP : boneAxis(bone, _v5); }

  // Head (and neck) turn the rest of the way towards where we aim.
  _lookHead(dir, wHead) {
    if (wHead < 0.01 || !this.bones.Head) return;
    const h = this.bones.Head;
    h.getWorldQuaternion(_q1).multiply(_q2.copy(this._restHead).invert());
    const f = _v3.set(0, 0, 1).applyQuaternion(_q1);
    const dy = THREE.MathUtils.clamp(wrap(Math.atan2(dir.x, dir.z) - Math.atan2(f.x, f.z)), -0.7, 0.7) * wHead;
    const dp = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) - Math.asin(THREE.MathUtils.clamp(f.y, -1, 1)), -0.5, 0.5) * wHead * 0.6;
    rotateWorld(this.bones.Neck, _q1.setFromAxisAngle(this._turnAxis(this.bones.Neck), dy * 0.4));
    rotateWorld(h, _q1.setFromAxisAngle(this._turnAxis(h), dy * 0.6));
    // the nod shared too: the neck bends some of it, the head the rest (a look down isn't a broken neck)
    const axis = _v4.set(f.x, 0, f.z).normalize().cross(UP).normalize();
    rotateWorld(this.bones.Neck, _q1.setFromAxisAngle(axis, dp * 0.35));
    rotateWorld(h, _q1.setFromAxisAngle(axis, dp * 0.65));
  }

  // Kick the rifle back and up after a shot, springing back quickly.
  // The gun's own kick (GUN_KICK): back into the hand and up, with a little twist different every shot; the
  // buzz while shaking (vibrate 0..1); and its pose from weapons/gunAnim.js (gunPose: a reload's
  // tilt, an inspect, a draw).
  // Seen striking (someone else's, online: remote.js) without a controller to time it: plays one through.
  strike(kind, fin = false) { this._strikeOwn = { t: 0, T: meleeTimes(fin), kind, fin }; }
  // A melee strike's pose (MELEE_POSE; its timing: the controller's c.melee, or strike()), on top of the clips:
  // the upper body wound back then whipped round and over, the weight going in. A punch: the arm up in a guard,
  // the fist driven straight out, the elbow locking (a finisher: the other arm, a hook the other way). A rifle-
  // butt strike: the shoulders driving the gun forward and up, stock first, both hands on it.
  _meleePose(dt) {
    if (this._strikeOwn) { this._strikeOwn.t += dt; if (this._strikeOwn.t >= this._strikeOwn.T.dur) this._strikeOwn = null; }
    const M = this.melee ?? this._strikeOwn;
    this._meleeNow = null; this._meleePush = 0;
    if (!M) return;
    const T = M.T, f = meleeCurve(M.t, T), P = MELEE_POSE;
    const e = Math.max(0, Math.min(1, M.t / 0.05, (T.dur - M.t) / (T.recover * 0.7))); // (in and out of it)
    if (e <= 0) return;
    const ry = this.root.rotation.y, B = this.bones, side = M.fin ? -1 : 1, butt = M.kind === 'butt';
    const up = _v4.set(0, 1, 0), right = _mpR.set(-Math.cos(ry), 0, Math.sin(ry)); // (the body's own right)
    // The upper body: turned (the striking shoulder back, then through) and over (leaning into it).
    const twist = (butt ? P.buttTwist : P.twist) * f * side * e, lean = (butt ? P.buttLean : P.lean) * Math.max(0, f) * e;
    for (const [n, share] of SPINE_SHARE) {
      const b = B[n]; if (!b) continue;
      rotateWorld(b, _q1.setFromAxisAngle(up, twist * share));
      rotateWorld(b, _q1.setFromAxisAngle(right, -lean * share)); // (about the right: forward)
    }
    // (the gun: _applyRecoil thrusts it out; a punch's arms: _meleeArms, once the other layers are done)
    if (butt) this._meleePush = Math.max(0, f) * e + Math.min(0, f) * e * 0.5;
    else this._meleeNow = { f, e, side };
  }
  // A punch's arms (aimed in the world: _pointWorld): both up in a guard, fists by the chin, elbows down; the
  // striking one driven straight out at shoulder height (drawn back first), the elbow locking.
  _meleeArms() {
    const N = this._meleeNow; if (!N) return;
    const B = this.bones, ry = this.root.rotation.y, { f, e, side } = N;
    const fw = _mpF.set(Math.sin(ry), 0, Math.cos(ry)), rt = _mpR.set(-Math.cos(ry), 0, Math.sin(ry));
    this.model.updateMatrixWorld(true);
    for (const s of ['Right', 'Left']) {
      const arm = B[s + 'Arm'], fore = B[s + 'ForeArm'], hand = B[s + 'Hand'];
      if (!arm || !fore || !hand) continue;
      const inward = s === 'Right' ? -1 : 1, striking = (s === 'Right') === (side > 0);
      const out = striking ? Math.max(0, f) : 0, back = striking ? Math.max(0, -f) / 0.35 : 0;
      // The upper arm: down and forward in the guard (back a little more drawn back), out level when struck.
      _mpA.set(0, 0, 0).addScaledVector(fw, 0.55 - 0.35 * back).addScaledVector(_mpU.set(0, 1, 0), -0.8).addScaledVector(rt, inward * 0.25);
      _mpB.set(0, 0, 0).addScaledVector(fw, 1).addScaledVector(_mpU.set(0, 1, 0), 0.08).addScaledVector(rt, inward * 0.18);
      _mpA.normalize().lerp(_mpB.normalize(), out).normalize();
      this._pointWorld(arm, fore, _mpA, e);
      // The forearm: up to the chin in the guard, in line with the upper arm when struck.
      _mpA.set(0, 0, 0).addScaledVector(fw, 0.45).addScaledVector(_mpU.set(0, 1, 0), 0.85).addScaledVector(rt, inward * 0.35);
      _mpA.normalize().lerp(_mpB, out).normalize();
      this._pointWorld(fore, hand, _mpA, e);
      this._curlHand?.(s, 1, e);
    }
  }

  _applyRecoil(dt) {
    if (!this._rifleHome || this.rifleHand !== 'right') return;
    this.recoil *= Math.exp(-GUN_KICK.settle * dt);
    const r = this.recoil * this.recoilScale;
    const home = this._homeNow(), gp = this.gunPose;
    // The kick taken up by the arm (rigLife.js recoilArm): the gun placed first without it (where it would sit),
    // then with it; the hand then goes most of the way with the gun, the elbow giving, so the grip holds.
    const armKick = r > 0.003 && !this.lite && Character.rigRecoil !== false && this.rifle.parent === this.bones.RightHand;
    if (armKick) { this._placeGun(home, gp, 0, 0); (this.rifle.userData._homeW ??= new THREE.Matrix4()).copy(this.rifle.matrixWorld); }
    this._placeGun(home, gp, r, this.vibrate ?? 0);
    if (armKick) recoilArm(this.bones, this.rifle, r, (A, B, C, t, pole, w) => this._armIK(A, B, C, t, pole, w));
    if (!this.lite && Character.gunClear !== false && this.rifle.parent === this.bones.RightHand) this._clearGun();
  }
  // The gun kept out of the right palm and out of the chest (gunGrip.js pushOut, clearBody): slid in the hand.
  _clearGun() {
    const B = this.bones, rifle = this.rifle, H = this._handRig()?.Right;
    const wp = rifle.getWorldPosition(new THREE.Vector3());
    let moved = false;
    if (H) {
      const hq = B.RightHand.getWorldQuaternion(_q4), n = _b4.copy(H.palmN).applyQuaternion(hq).normalize();
      if ((this._pushRN = ((this._pushRN ?? -1) + 1) % PUSH_EVERY) === 0) this._pushR = pushOut(rifle, B.RightHand.localToWorld(_v5.copy(H.palmAt)), n, this._bodyK()); // (the grip doesn't move in the hand)
      const push = Math.min(0.03 * this._bodyK(), this._pushR ?? 0);
      if (push > 1e-4) { wp.addScaledVector(n, push); moved = true; }
    }
    if (B.Spine2 && B.LeftArm && B.RightArm) {
      const r = B.LeftArm.getWorldPosition(_v4).distanceTo(B.RightArm.getWorldPosition(_v5)) * GRIP.chest;
      const c = B.Spine2.getWorldPosition(new THREE.Vector3());
      const d = clearBody(rifle, c, r);
      if (d > 1e-4) { wp.addScaledVector(_b4.set(0, 0, 1).transformDirection(rifle.matrixWorld), d); moved = true; }
    }
    if (moved) { rifle.position.copy(rifle.parent.worldToLocal(wp)); rifle.updateMatrixWorld(true); }
  }
  _placeGun(home, gp, r, vib) {
    const K = GUN_KICK, s = this.rifle.scale.x;
    _v1.set(0, K.up * r, -K.back * r);
    if (vib > 0) { const t = performance.now() * 0.001; _v1.x += Math.sin(t * 97) * K.buzz * vib; _v1.y += Math.sin(t * 131 + 1) * K.buzz * vib; _v1.z += Math.sin(t * 83 + 2) * K.buzz * 0.6 * vib; }
    if (gp) _v1.add(gp.pos);
    const mp = this._meleePush ?? 0; // (a rifle-butt strike: thrust out, the stock leading: _meleePose)
    if (mp) { _v1.z += MELEE_POSE.buttOut * mp; _v1.y += MELEE_POSE.buttUp * mp; }
    this.rifle.position.copy(home.pos).addScaledVector(_v1.applyQuaternion(home.quat), s);
    this.rifle.quaternion.copy(home.quat).multiply(_q1.setFromEuler(_e1.set(-K.pitch * r + (vib > 0 ? Math.sin(performance.now() * 0.11) * 0.006 * vib : 0), K.twist * r * (this._kickSide ?? 0), K.roll * r * (this._kickSide ?? 0))));
    if (gp) this.rifle.quaternion.multiply(gp.rot);
    if (mp) this.rifle.quaternion.multiply(_q1.setFromEuler(_e1.set(MELEE_POSE.buttTip * mp, 0, 0)));
    const gR = this._grips?.Right;
    if (gR?.sol?.seat && gR.gun === this.rifle) this.rifle.position.addScaledVector(gR.sol.seat, gR.w); // (seated in the hand: handGrip.js)
    this.rifle.updateMatrixWorld(true);
  }

  // Two-bone IK: put the left palm on the rifle's front grip.
  _leftHandIK(weight, hold = this._leftGrip) {
    const C = this.bones.LeftHand;
    if (!C || !hold) return;
    const { wrist, q } = this._leftOnGun(hold, this.rifle.localToWorld(_v1.copy(hold.point)));
    this._leftArmTo(wrist, q, weight, hold);
  }
  // Where the wrist goes, and the hand's turn, for the palm at a point on the gun (world).
  _leftOnGun(hold, at) {
    const wantQ = this.rifle.getWorldQuaternion(new THREE.Quaternion()).multiply(hold.rel);
    const wrist = at.clone().sub(_v2.copy(hold.palm).applyQuaternion(wantQ));
    const gL = this._grips?.Left;
    if (gL?.sol?.seat && gL.gun === this.rifle) wrist.sub(_gs.copy(gL.sol.seat).applyQuaternion(wantQ).multiplyScalar(this.bones.LeftHand.getWorldScale(_gs2).x)); // (seated: handGrip.js)
    return { wrist, q: wantQ };
  }
  // The left arm to a wrist target, the hand turned to q (by w), done as a body does it (gunGrip.js):
  //  - the elbow out and down (a fixed pole, so it never flips round through an aim or a kick);
  //  - never locked straight: past GRIP.reach of the arm the shoulder (clavicle) comes forward instead;
  //  - the wrist within a wrist's bend and twist (past it the hand is turned back and the arm moved to keep the
  //    palm where it was);
  //  - the palm not inside the gun (moved out along its normal).
  _leftArmTo(target, q, w, hold = this._leftGrip) {
    const B = this.bones, A = B.LeftArm, F = B.LeftForeArm, C = B.LeftHand, S = B.LeftShoulder;
    if (!A || !F || !C) return;
    const handQ = C.getWorldQuaternion(new THREE.Quaternion());
    const tgt = target.clone().lerp(C.getWorldPosition(_v3), 1 - w);
    const sp = B.Spine2;
    sp.updateMatrixWorld(true);
    const left = _b1.set(1, 0, 0).transformDirection(sp.matrixWorld), up = _b2.set(0, 1, 0).transformDirection(sp.matrixWorld);
    const pole = _b3.copy(left).multiplyScalar(GRIP.pole.out).addScaledVector(up, -GRIP.pole.down).normalize();
    const a = A.getWorldPosition(new THREE.Vector3()), L = a.distanceTo(F.getWorldPosition(_v4)) + F.getWorldPosition(_v4).distanceTo(C.getWorldPosition(_v5));
    const far = a.distanceTo(tgt) - L * GRIP.reach;
    if (S && far > 0) {
      const s0 = S.getWorldPosition(_v4), clav = s0.distanceTo(a);
      const ax = _v5.subVectors(a, s0).cross(_b4.subVectors(tgt, s0));
      if (ax.lengthSq() > 1e-10 && clav > 1e-4) rotateWorld(S, _q1.setFromAxisAngle(ax.normalize(), Math.min(GRIP.shoulder, far / clav) * w));
    }
    const place = (wq) => {
      this._armIK(A, F, C, tgt, pole, 1, GRIP.reach);
      setWorldQuat(C, wq);
    };
    const wantQ = handQ.clone().slerp(q, w);
    place(wantQ);
    // the wrist within its reach: turned back, and the wrist moved so the palm stays where it was
    const tw = this._twist.find((t) => t.h === C);
    if (tw && limitWrist(C, tw.rest, tw.axis)) {
      C.updateMatrixWorld(true);
      const nq = C.getWorldQuaternion(new THREE.Quaternion()), palm = hold?.palm;
      if (palm) tgt.add(_v4.copy(palm).applyQuaternion(wantQ)).sub(_v5.copy(palm).applyQuaternion(nq));
      place(nq);
    }
    // out of the gun
    // (a ray at the gun's every triangle: not for far soldiers, where it's under a centimetre nobody sees, and for
    // the rest every PUSH_EVERY frames, kept between; every frame while the hand travels, in a reload)
    const H = this.lite ? null : this._handRig()?.Left;
    if (H && this.rifle?.visible) {
      C.updateMatrixWorld(true);
      const cq = C.getWorldQuaternion(_q4), k = C.getWorldScale(_v4).x / (this._handScale0 ??= C.getWorldScale(new THREE.Vector3()).x || 1);
      const palmW = C.localToWorld(_v5.copy(H.palmAt)), n = _b4.copy(H.palmN).applyQuaternion(cq).normalize();
      if ((this._rlW ?? 0) > 0.01 || (this._pushLN = ((this._pushLN ?? -1) + 1) % PUSH_EVERY) === 0) this._pushL = pushOut(this.rifle, palmW, n, this._bodyK());
      const push = Math.min(0.04 * k, this._pushL ?? 0);
      if (push > 1e-4) { tgt.addScaledVector(n, -push); place(cq.clone()); }
    }
  }
  _bodyK() { return this._bodyK0 ??= (() => { const L = this._legs[0]; if (!L) return 1; this.model.updateMatrixWorld(true); return L.up.getWorldPosition(new THREE.Vector3()).distanceTo(L.foot.getWorldPosition(new THREE.Vector3())) / 0.9; })(); }
  // The finger rig (rigLife.js setupHands), made the first time it's needed.
  _handRig() {
    if (this._hands === undefined) {
      let sk = null;
      this.model.traverse((o) => { if (!sk && o.isSkinnedMesh && o.skeleton.bones.includes(this.bones.RightHand)) sk = o.skeleton; });
      this._hands = sk ? setupHands(this.bones, fingerChains, (js) => restTurns(sk, js)) : null;
    }
    return this._hands;
  }
  // Reloading (the gun's own reload: gunAnim.js gunPose.reload): the left hand follows the reload's path on the
  // gun (gunGrip.js reloadKeys): the magazine well, the belt pouch, back to the well, the charging handle, the grip.
  _reloadHand(dt, ik) {
    const R = this.gunPose?.reload, on = !!R && this.rifleHand === 'right' && !this._hol && !this.lite;
    this._rlW = damp(this._rlW ?? 0, on ? 1 : 0, on ? 14 : 5, dt);
    if (on) this._rlLast = { ...reloadAt(R.keys, R.p), kind: R.kind };
    else if (this._rlLast) this._rlLast = { a: 'grip', b: 'grip', k: 1, kind: this._rlLast.kind }; // (stopped part way: back onto the grip)
    const w = this._rlW * (1 - ik), hold = this._leftGrip;
    if (w < 0.01 || !hold || !this._rlLast) return;
    const at = this._rlLast, B = this.bones, M = marksNow(this.rifle, at.kind, this._rlMarks ??= {});
    const clipQ = B.LeftHand.getWorldQuaternion(new THREE.Quaternion());
    const where = (t) => {
      if (t === 'pouch') { // (on the belt: in front of the left hip)
        const hp = B.Hips.getWorldPosition(new THREE.Vector3()), ry = this.root.rotation.y, k = this._bodyK();
        const wr = hp.addScaledVector(_v4.set(Math.cos(ry), 0, -Math.sin(ry)), 0.15 * k).addScaledVector(_v5.set(Math.sin(ry), 0, Math.cos(ry)), 0.1 * k);
        return { wrist: wr, q: clipQ };
      }
      const pt = t === 'grip' ? hold.point : M[t] ?? M.charge;
      return this._leftOnGun(hold, this.rifle.localToWorld(pt.clone()));
    };
    const a = where(at.a), b = at.a === at.b ? a : where(at.b);
    this._leftArmTo(a.wrist.lerp(b.wrist, at.k), a.q.clone().slerp(b.q, at.k), w, hold);
    this.model.updateMatrixWorld(true);
  }

  // The pistol in both hands: the right arm (IK) pushes the hand out in front of the face, keeping the
  // hand's turn (so the gun still points the same way); the left hand then comes onto it (IK).
  _holdPistol(dt) {
    const want = this.rifle.userData.gun === 'pistol' && this.rifleHand === 'right' && !this._hol && !this.prone && !this.rollPose ? 1 : 0; // (lying down or rolling: as the clip holds it)
    this._hold = damp(this._hold, want, 10, dt);
    const w = this._hold * this.aimW.ik * (1 - (this._slimeW ?? 0)); // (not while the slime gun's own clips hold it)
    if (w < 0.01 || !this.bones.RightArm) return;
    const spine = this.bones.Spine2, R = this.bones.RightArm, hand = this.bones.RightHand;
    spine.updateMatrixWorld(true);
    const fwd = _b1.set(0, 0, 1).transformDirection(spine.matrixWorld);
    const left = _b2.set(1, 0, 0).transformDirection(spine.matrixWorld);
    const up = _b9.set(0, 1, 0).transformDirection(spine.matrixWorld);
    const handQ = hand.getWorldQuaternion(_q3.clone());
    // Out along the way the gun points (so aiming up or down carries the hands with it).
    const aim = this.barrelDir(_b4);
    const shoulder = R.getWorldPosition(_b3);
    const target = shoulder.addScaledVector(aim, PISTOL_HOLD.fwd).addScaledVector(left, PISTOL_HOLD.inward).addScaledVector(up, PISTOL_HOLD.up);
    target.lerp(hand.getWorldPosition(_b5), 1 - w);
    const pole = _b7.copy(left).negate().add(_b8.copy(up).multiplyScalar(-1.2)).normalize(); // elbow out and down
    this._armIK(R, this.bones.RightForeArm, hand, target, pole, 1);
    setWorldQuat(hand, handQ);
    this.rifle.updateMatrixWorld(true);
  }

  // The fingers on the gun (player/handGrip.js): each hand's grip worked out once per body and gun (cached),
  // laid over the animation. Left: round the front grip while the left hand is on it (ik). Right: round the
  // pistol grip while the gun is in that hand, the index along the frame (off the trigger) until aiming or
  // shooting, then on the trigger, squeezing it on each shot. A gun with no grip worked out (nothing near
  // the hand) falls back to the left fingers' fixed curl.
  _gripHands(dt, ik) {
    const gp = this.gunPose; // (the gun where it sits in the hand: no reload's tilt, no inspect, no kick)
    const calm = (!gp || (gp.pos.lengthSq() < 1e-8 && Math.abs(gp.rot.w) > 0.99999 && !(gp.ikOff > 0.01))) && (this.recoil ?? 0) < 0.03;
    if (ik > 0.01 && this.rifleHand === 'right') {
      const g = this._gripOf('Left');
      if (g && calm && ik > 0.98) this._gripFind(g, 'Left');
      if (g?.sol && g.gun === this.rifle) {
        this._gripApply(g, ik, 1, 0);
        // a pistol in both hands: the left thumb laid forward along the frame, under the right one (not wrapped
        // round into the slide)
        if (this.rifle.userData.gun === 'pistol') { for (const c of g.chains) if (c.f === 'Thumb') for (const j of c.js) j.quaternion.slerp(g.rest.get(j), 0.7 * ik); g.hand.updateMatrixWorld(true); }
      } else this._curlLeft(ik);
    }
    const g = this._gripOf('Right');
    if (!g) return;
    const hold = this.rifleHand === 'right' && this.rifle?.visible && this.rifle.parent === g.hand && !this._hol;
    g.w = damp(g.w, hold ? 1 - (this._slimeW ?? 0) : 0, 12, dt); // (the slime gun's clips hold it themselves)
    g.trig = damp(g.trig, hold && (this.trigger || (this._sinceFlash ?? 9) < 1.2) ? 1 : 0, 14, dt);
    if (hold && calm && !(this._slimeW > 0.01)) this._gripFind(g, 'Right');
    if (g.w > 0.01 && g.sol && g.gun === this.rifle) this._gripApply(g, g.w, g.trig, this.flashTime > 0 ? this.flashTime / FLASH_TIME : 0);
  }
  _gripOf(side) {
    const grips = (this._grips ??= {});
    if (side in grips) return grips[side];
    const hand = this.bones[side + 'Hand'];
    let g = null;
    if (hand) {
      const chains = fingerChains(hand, side), joints = chains.flatMap((c) => c.js);
      let sk = null;
      this.model.traverse((o) => { if (!sk && o.isSkinnedMesh && o.skeleton.bones.includes(hand)) sk = o.skeleton; });
      if (joints.length) g = { hand, chains, joints, rest: sk ? restTurns(sk, joints) : new Map(joints.map((j) => [j, j.quaternion.clone()])), sol: null, gun: null, base: joints.map((j) => j.quaternion.clone()), set: joints.map(() => new THREE.Quaternion()), w: 0, trig: 0 };
    }
    return (grips[side] = g);
  }
  // The grip on the gun now in the hands (looked up, or worked out the first time this body holds it so).
  _gripFind(g, side) {
    if (g.gun === this.rifle) return;
    this.model.updateMatrixWorld(true);
    const key = gripKey(side, this.rifle.userData.gun ?? '?', g.hand, this.rifle, g.chains);
    let sol = GRIPS.get(key);
    if (sol === undefined) {
      const s = solveGrip(g.hand, g.chains, g.rest, this.rifle);
      sol = s && { q: s.q, seat: s.seat, through: s.through, tris: s.tris, index: s.index && { from: s.joints.indexOf(s.index.joints[0]), off: s.index.off, on: s.index.on, axes: s.index.axes } };
      GRIPS.set(key, sol);
    }
    g.sol = sol; g.gun = this.rifle;
  }
  // Lay the grip over the clip's fingers by w; the index between off and on the trigger (trig), squeezed.
  _gripApply(g, w, trig, squeeze) {
    const s = g.sol, ix = s.index;
    for (let i = 0; i < g.joints.length; i++) {
      const j = g.joints[i];
      if (!j.quaternion.equals(g.set[i])) g.base[i].copy(j.quaternion); // (a clip without finger keys: from its last pose)
      let want = s.q[i];
      const k = ix ? i - ix.from : -1;
      if (ix && k >= 0 && k < ix.on.length) {
        want = _gq.slerpQuaternions(ix.off[k], ix.on[k], trig);
        if (squeeze > 0 && k > 0) want.multiply(_q1.setFromAxisAngle(ix.axes[k], 0.25 * squeeze * trig));
      }
      j.quaternion.slerpQuaternions(g.base[i], want, w);
      g.set[i].copy(j.quaternion);
    }
    g.hand.updateMatrixWorld(true);
  }

  // The left fingers close round the gun's front grip (the clips hold that hand open, which on a gun reads
  // as a hand floating beside it). Each joint bends about its own X axis; the thumb less.
  _curlLeft(w) {
    if (!this._fingersL) {
      this._fingersL = [];
      for (const f of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) for (let i = 1; i <= 3; i++) {
        const b = this.handL?.getObjectByName(`${this.handL.name.replace(/LeftHand$/, '')}LeftHand${f}${i}`);
        if (b) this._fingersL.push({ b, a: FINGER_CURL[f][i - 1], base: b.quaternion.clone(), set: new THREE.Quaternion() });
      }
    }
    const k = w;
    for (const f of this._fingersL) {
      // A clip without finger keys leaves last frame's bend in place: bend from the clip's pose.
      if (!f.b.quaternion.equals(f.set)) f.base.copy(f.b.quaternion);
      f.b.quaternion.copy(f.base).multiply(_q1.setFromAxisAngle(_v1.set(1, 0, 0), f.a * k));
      f.set.copy(f.b.quaternion);
    }
    if (this._fingersL.length) this.handL.updateMatrixWorld(true);
  }

  _updateHair(dt) {
    const u = this._hairU;
    if (!u || !this.bones.Head || dt <= 0) return;
    const h = this._hair;
    const head = this.bones.Head.getWorldPosition(_v1);
    if (!h.p) { h.p = head.clone(); h.last.copy(head); }
    const headVel = _v2.subVectors(head, h.last).divideScalar(dt);
    h.last.copy(head);
    // Damped spring towards the head, relative to the head's own motion.
    const k = 170, c = 7;
    const acc = _v3.subVectors(head, h.p).multiplyScalar(k).addScaledVector(_v4.subVectors(h.v, headVel), -c);
    h.v.addScaledVector(acc, dt);
    h.p.addScaledVector(h.v, dt);
    const off = _v3.subVectors(h.p, head);
    const speed = Math.hypot(headVel.x, headVel.z, headVel.y * 0.6); // (falling fast: the hair flutters too)
    off.addScaledVector(headVel, -0.004); // a little swept back when running (and up, falling)
    const most = 0.05 + 0.03 * THREE.MathUtils.clamp(-headVel.y / 12, 0, 1);
    if (off.length() > most) { off.setLength(most); h.p.copy(head).add(off); }
    // Into the mesh's own space (includes its scale).
    const m = this._hairMesh.matrixWorld;
    const inv = this._invM ??= new THREE.Matrix3();
    inv.setFromMatrix4(m).invert();
    u.uHairOff.value.copy(off).applyMatrix3(inv);
    h.wave = damp(h.wave, Math.min(1, speed / 5), 4, dt);
    const side = _v4.set(1, 0, 0).applyQuaternion(this.root.quaternion).multiplyScalar(0.008 * h.wave);
    u.uHairWave.value.copy(side).applyMatrix3(inv);
    u.uHairTime.value += dt * (0.6 + h.wave * 0.6);
  }

  // While throwing a grenade the left hand holds the rifle and the right hand
  // throws. 'left' keeps the rifle where it is in the world, now on the left hand.
  rifleTo(hand) {
    if (!this.handR || hand === this.rifleHand) return;
    this.rifleHand = hand;
    if (hand === 'left') {
      this.model.updateMatrixWorld(true);
      this.handL.attach(this.rifle);
    } else {
      this.handR.add(this.rifle);
      this.rifle.position.copy(this._rifleHome.pos);
      this.rifle.quaternion.copy(this._rifleHome.quat);
      this.rifle.scale.setScalar(this.gunScale / this.handR.getWorldScale(new THREE.Vector3()).x);
    }
  }

  // The rifle in the left hand alone (throwing a grenade): carried low by its grip, the barrel down and
  // forward at about 45° and a little out from the body, instead of swinging wherever the throw takes the
  // hand. Turning it about its grip keeps the grip in the palm.
  _carryLeft(dt) {
    const want = this.rifleHand === 'left' && this.rifle.parent === this.handL ? 1 : 0;
    this._carryW = damp(this._carryW ?? 0, want, 8, dt);
    if (!want || this._carryW < 0.01) return;
    const ry = this.root.rotation.y;
    const fwd = _v1.set(Math.sin(ry), 0, Math.cos(ry)), left = _v2.set(Math.cos(ry), 0, -Math.sin(ry));
    const z = _v3.copy(fwd).multiplyScalar(0.68).addScaledVector(left, 0.18).add(_v4.set(0, -0.71, 0)).normalize(); // barrel
    const x = _v4.crossVectors(UP, z).normalize(); // gun's left: level
    const y = _v1.crossVectors(z, x);
    const wantQ = _q3.setFromRotationMatrix(_m1.makeBasis(x, y, z));
    const cur = this.rifle.getWorldQuaternion(_q2);
    this.handL.getWorldQuaternion(_q1);
    this.rifle.quaternion.copy(_q1.invert().multiply(cur.slerp(wantQ, this._carryW)));
    this.rifle.updateMatrixWorld(true);
  }

  // Put an object (grenade) in the right palm.
  holdInRightHand(obj) {
    if (!this.handR) return;
    const s = 1 / this.handR.getWorldScale(new THREE.Vector3()).x;
    obj.scale.setScalar(s);
    obj.position.set(0, 0.085 * s, 0.03 * s);
    obj.rotation.set(0, 0, 0);
    this.handR.add(obj);
  }

  muzzleFlash() {
    const first = (this._sinceFlash ?? 9) > 0.25;
    this._sinceFlash = 0;
    this.flashTime = FLASH_TIME;
    this.flash.fire({ wide: false, first });
    this._flashI = GUN_STYLE.softLight ? 3 : 15; // (soft: a weaker light that doesn't light the shooter up)
    this.recoil = Math.min(1.4, this.recoil + 1);
    this._kickSide = Math.random() * 2 - 1; // (each shot twists it a little its own way)
    if (CLIP_SETS[this.rifle?.userData.gun]) this._slimeShot();
  }

  // ---- a gun's own clips (CLIP_SETS: the slime gun's) ----
  // Where the gun sits in the right hand now: its usual place, eased to where the slime gun's clips hold it.
  _homeNow() {
    const w = this._slimeW ?? 0, h = this._rifleHome, SET = this._slime?.set;
    if (w < 0.001 || !SET?.hold) return h;
    const o = (this._homeMix ??= { pos: new THREE.Vector3(), quat: new THREE.Quaternion() });
    o.pos.lerpVectors(h.pos, SET.hold.pos, w);
    o.quat.slerpQuaternions(h.quat, SET.hold.quat, w);
    return o;
  }
  // A shot: the fire clip from its start, or (shots coming fast) rapid fire, kept up while they keep coming.
  _slimeShot() {
    const S = this._slime;
    if (!S) return;
    const now = S.clock;
    if (S.a.slime_rapid && now - (S.lastShot ?? -9) < S.set.fire.rapidGap) S.rapidUntil = now + S.set.fire.rapidHold;
    else { S.t.slime_fire = 0; S.firing = true; }
    S.lastShot = now;
  }
  // A charged shot (the slime gun's Charged_Shot clip): main.js may call it for a shot held and let go.
  slimeCharged() { if (this._slime?.a.slime_charged) { this._slime.chargeT = 0; this._slime.charging = true; } }
  _updateSlime(dt) {
    const gunKind = this.rifle?.userData.gun;
    let SET = CLIP_SETS[gunKind];
    const on = !!SET && this.rifleHand === 'right' && !this._hol && !this.rifleGone && !this._rifleHidden
      && !this.prone && !this.rollPose && !this.climbPose && !(this.skyPose >= 1) && !this._band && !SLIME_OFF.test(this.currentName ?? '');
    this._slimeW = damp(this._slimeW ?? 0, on ? 1 : 0, 10, dt);
    if (this._slimeW < 0.005) { this._slimeW = 0; return; }
    // One mixer per set (the guns' clips differ), kept for when that gun comes back.
    // (Easing out to a gun with none: the last set's, till it's gone.)
    const sets = (this._slimeSets ??= {});
    if (!SET) { if (!this._slime) { this._slimeW = 0; return; } SET = this._slime.set; }
    let S = SET === CLIP_SETS[gunKind] ? sets[gunKind] : this._slime;
    if (!S) {
      S = sets[gunKind] = { set: SET, clock: 0, mixer: new THREE.AnimationMixer(this.model), a: {}, t: {}, wt: {}, saved: null, bones: null };
      for (const k of SLIME_KINDS) if (SET.clips[k]) { S.a[k] = S.mixer.clipAction(SET.clips[k].body); S.a[k].play(); S.t[k] = 0; S.wt[k] = 0; }
      S.bones = [...new Set(SET.clips.slime_aim.body.tracks.map((t) => this.model.getObjectByName(t.name.split('.')[0])).filter(Boolean))];
      S.saved = S.bones.map(() => new THREE.Quaternion());
    }
    this._slime = S;
    // Which clip, and where in it: a reload follows the reload being played (its progress), a shot plays the
    // fire clip once (rapid fire loops while the shots keep coming), else aim.
    const now = (S.clock += dt), up = this.upper;
    const reloading = up && /reload/.test(up.action.getClip().name) && !up.ending;
    // Not aiming or shooting: held ready, standing, walking or running (in step with the legs' own clip).
    const n = this.currentName ?? '', leg = this.current;
    const gait = /^(run|sprint)_/.test(n) ? 'slime_run' : /^walk/.test(n) ? 'slime_walk' : 'slime_idle';
    let want = this.headTravelTarget > 0.5 && SET.clips[gait] ? gait : 'slime_aim';
    for (const g of ['slime_walk', 'slime_run']) if (S.a[g]) {
      const ph = leg && gait === g ? leg.time / leg.getClip().duration : (S.t[g] + dt) / SET.clips[g].dur;
      S.t[g] = (ph % 1) * SET.clips[g].dur;
    }
    if (S.a.slime_idle) S.t.slime_idle = (S.t.slime_idle + dt) % SET.clips.slime_idle.dur;
    if (reloading) { want = 'slime_reload'; S.t.slime_reload = Math.min(1, up.action.time / up.action.getClip().duration) * SET.clips.slime_reload.dur; }
    else if (S.a.slime_rapid && now < (S.rapidUntil ?? 0)) { want = 'slime_rapid'; S.t.slime_rapid = (S.t.slime_rapid + dt) % SET.clips.slime_rapid.dur; }
    else if (S.charging) { want = 'slime_charged'; S.t.slime_charged += dt; if (S.t.slime_charged >= SET.clips.slime_charged.dur) { S.charging = false; S.t.slime_charged = 0; } }
    else if (S.firing) { want = 'slime_fire'; S.t.slime_fire += dt * SET.fire.rate; if (S.t.slime_fire >= SET.clips.slime_fire.dur) { S.firing = false; S.t.slime_fire = 0; } }
    S.t.slime_aim = (S.t.slime_aim + dt) % SET.clips.slime_aim.dur;
    if (want !== 'slime_rapid') S.t.slime_rapid = 0;
    let total = 0;
    for (const k in S.a) { S.wt[k] = damp(S.wt[k], k === want ? 1 : 0, want === 'slime_fire' || k === 'slime_fire' ? 30 : 12, dt); total += S.wt[k]; }
    for (const k in S.a) { S.a[k].time = S.t[k]; S.a[k].setEffectiveWeight(total > 0 ? S.wt[k] / total : 0); }
    S.want = want;
    S.ready = total > 0 ? ((S.wt.slime_idle ?? 0) + (S.wt.slime_walk ?? 0) + (S.wt.slime_run ?? 0)) / total : 0;
    // The body: over what the other clips posed, by the weight (as _updateJumpGun).
    const w = this._slimeW * (up && !reloading ? 1 - up.w : 1), hips = this.bones.Hips, spine = this.bones.Spine;
    for (let i = 0; i < S.bones.length; i++) S.saved[i].copy(S.bones[i].quaternion);
    _hipsLegs.copy(hips.quaternion);
    S.mixer.update(0);
    if (spine) spine.quaternion.premultiply(hips.quaternion).premultiply(_upQ.copy(_hipsLegs).invert());
    hips.quaternion.copy(_hipsLegs);
    for (let i = 0; i < S.bones.length; i++) { const q = S.bones[i].quaternion; _upQ.copy(q); q.copy(S.saved[i]).slerp(_upQ, w); }
    // The gun's own parts, on the gun in the hands (its own mixer, made again if the gun changes).
    if (S.gunObj !== this.rifle) {
      S.gunObj = this.rifle; S.gunMixer = new THREE.AnimationMixer(this.rifle); S.ga = {};
      for (const k in S.a) { S.ga[k] = S.gunMixer.clipAction(SET.clips[k].gun); S.ga[k].play(); }
    }
    for (const k in S.ga) { S.ga[k].time = S.t[k]; S.ga[k].setEffectiveWeight(total > 0 ? S.wt[k] / total : 0); }
    S.gunMixer.update(0);
  }

  // Mixamo characters come without a gun. Put the rifle in the right hand,
  // pointing straight ahead (slightly right) in the firing pose; it then
  // follows the hand through every rifle animation, and the left hand is
  // placed on its front grip by IK.
  // Looking through the sight: the eye sits behind the sight on its line
  // (rifle space, metres). Without the red dot, the rifle's own rear sight.
  // (useFit: looking through the scope fitted to it, fitOptic, rather than the gun's own sight.)
  sightEye(out) { const ud = this.rifle.userData; return this.rifle.localToWorld(out.copy((this.useFit && ud.gun !== 'tommy' && ud.fitEye) || (ud.eye ?? this._sightEye ?? IRON_EYE))); }
  // Which sight is on the Thompson's rail: 'red' (red dot) or '4x' (the scope fitted to it, fitOptic: a 2x, 4x
  // or 8x; with none fitted, the red dot). Returns the one in use.
  setSight(name) {
    this.wantSight = name;
    const ud = (this.rifle.userData.gun === 'smg' ? this.rifle : this._tommy())?.userData ?? {}, mag = ud.opticMag ?? 0;
    if (name === '4x' && !mag) name = 'red';
    this.sight = name;
    if (this.scope) this.scope.visible = false; // (the Thompson carries no sight: its red dot is never shown)
    if (this.scope4x) this.scope4x.visible = false; // (nor its 4x: the scopes go on the SMG now)
    if (ud.optic) ud.optic.visible = name === '4x';
    this._sightEye = name === '4x' ? ud.fitEye : null;
    return name;
  }
  // The Thompson's model (the one with the rail sights).
  _tommy() { return this.scope?.parent ?? this.scope4x?.parent ?? (this.rifle.userData.gun === 'tommy' || !this.rifle.userData.gun ? this.rifle : null); }
  // A scope found in a loot box (world/newGuns.js makeScope), on the gun in the hands: mag 2, 4 or 8 (0: none;
  // one that doesn't suit the gun counts as none). The Thompson's goes on its rail (its 4x is the scope model the
  // game already has); the sniper's own scope becomes a 4-8x. Each gun keeps
  // its own (userData.opticMag), and its eye and lens for it (fitEye, fitLens: the gun's frame).
  fitOptic(mag) {
    const g = this.rifle, ud = g.userData, kind = ud.gun ?? 'tommy';
    if (!scopeFits(kind, mag)) mag = 0;
    if ((ud.opticMag ?? 0) === mag) return;
    ud.opticMag = mag;
    if (ud.optic) { ud.optic.removeFromParent(); ud.optic = null; }
    ud.fitEye = ud.fitLens = null;
    if (kind === 'sniper') { fitSniper8(g, mag === 8); return; }
    if (mag) {
      if (kind === 'tommy' && mag === 4 && this.scope4x) {
        ud.fitEye = this._scope4xEye.clone();
        ud.fitLens = this._scope4xEye.clone().setZ(this._scope4xEye.z + 0.2);
      } else {
        const s = makeScope(mag), rail = kind === 'tommy' ? this._rail() : (g.getObjectByName('rail')?.position.clone() ?? new THREE.Vector3(0, 0.077, 0.29)); // (others: their rail mark, or forward on the barrel)
        s.position.copy(rail).setY(rail.y - 0.002);
        g.add(s);
        ud.optic = s;
        ud.fitEye = s.position.clone().add(s.getObjectByName('eye').position);
        ud.fitLens = s.position.clone().add(s.getObjectByName('lens').position);
      }
    }
    if (kind === 'tommy') { const w = this.wantSight ?? 'red'; this.setSight(w); this.wantSight = w; } // (kept: a scope fitted later is looked through)
  }
  // A glint off the scope's front lens (strength 0-1: 0 hides it): someone far off aiming a scoped gun your way.
  glint(k) {
    const ud = this.rifle.userData;
    if (!this._glint) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,250,220,.9)'); gr.addColorStop(0.5, 'rgba(255,220,150,.25)'); gr.addColorStop(1, 'rgba(255,200,120,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      x.fillStyle = 'rgba(255,255,240,.85)'; x.fillRect(0, 31, 64, 2); x.fillRect(31, 0, 2, 64); // (the four spikes)
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      this._glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, sizeAttenuation: false, toneMapped: false, fog: false }));
      this._glint.renderOrder = 12;
    }
    const s = this._glint, lens = ud.fitLens ?? this.rifle.getObjectByName('lens')?.position;
    if (!k || !lens || !this.rifle.visible) { s.visible = false; return; }
    if (s.parent !== this.rifle) this.rifle.add(s);
    s.position.copy(lens).setZ(lens.z + 0.03);
    s.visible = true;
    s.material.opacity = Math.min(1, k);
    s.scale.setScalar(0.05 + 0.06 * k);
    s.material.rotation = performance.now() * 0.0004;
  }
  // Looking down the 4x scope, the view is the scope picture: hide the rifle.
  hideRifle(on) { this._rifleHidden = on; this._showRifle(); }
  // The gun of the hands is seen unless it is on the ground, hidden for the scope, or put away
  // (or while bandaging; it disappears near the end of its way over the shoulder).
  get rifleAway() {
    if (this._hol) return this._hol.on && this._hol.t >= 0.4 * PUT_AWAY;
    const b = this._band;
    if (b) return b.abortT < 0 && b.t >= 0.4 * PUT_AWAY && b.t < b.dur - 0.45;
    return this.rifleHand === 'holster' || this.rifleHand === 'sling';
  }
  _showRifle() {
    const on = !this._rifleHidden && !this.rifleGone && !this.rifleAway;
    if (this.rifle.visible !== on) this.rifle.visible = on;
  }
  // Where the rifle points (world direction).
  sightDir(out) { return out.set(0, 0, 1).transformDirection(this.rifle.matrixWorld); }
  // Hide the head (face, eyes, hair) while the camera is inside it.
  // Aiming a launcher from the shoulder: the eye is among the arms, so everything but the gun
  // in the hands is hidden (the meshes are found once per gun).
  hideBody(on) {
    if (this._bodyHidden === on && this._bodyGun === this.rifle) return;
    for (const m of this._bodyHid ?? []) m.visible = true;
    this._bodyHid = null; this._bodyHidden = on; this._bodyGun = this.rifle;
    if (!on) return;
    const keep = new Set(); this.rifle?.traverse((o) => keep.add(o));
    this._bodyHid = [];
    this.model.traverse((o) => { if ((o.isMesh || o.isLine || o.isPoints) && o.visible && !keep.has(o)) { o.visible = false; this._bodyHid.push(o); } });
  }

  setFirstPerson(on) {
    if (this._fp === on) return;
    this._fp = on;
    for (const m of this._headMeshes ?? []) m.visible = !on;
    this.outfit?.setHidden(on);
  }

  // A new look (the home screen's Customize): clothes and hair change in place.
  // A pose over everything else (pose = 'cheer' | 'show' | null): 'cheer', both fists up and pumping (a match won);
  // 'show', standing easy with the arms down (Customize character), instead of the fight guard.
  pose(name) { this.poseName = name || null; if (name) this._poseKind = name; }
  _posing(dt) {
    this._poseW = damp(this._poseW ?? 0, this.poseName ? 1 : 0, 5, dt);
    const w = this._poseW, B = this.bones;
    if (w < 0.01 || !B.Hips || !B.LeftArm || !B.RightArm) return;
    this.model.updateMatrixWorld(true);
    const t = performance.now() / 1000, cheer = this._poseKind === 'cheer';
    const hips = B.Hips.getWorldPosition(_b1), neck = (B.Neck ?? B.Head).getWorldPosition(_b2);
    const up = _b3.subVectors(neck, hips).normalize();
    const left = _b4.subVectors(B.LeftArm.getWorldPosition(_b5), B.RightArm.getWorldPosition(_b6)).normalize();
    left.addScaledVector(up, -left.dot(up)).normalize();
    const fwd = _b7.crossVectors(left, up).normalize();
    const dir = (out, l, h, f) => out.set(0, 0, 0).addScaledVector(left, l).addScaledVector(up, h).addScaledVector(fwd, f).normalize();
    for (const [side, sx, ph] of [['Left', 1, 0], ['Right', -1, Math.PI]]) {
      const arm = B[side + 'Arm'], fore = B[side + 'ForeArm'], hand = B[side + 'Hand'];
      if (!arm || !fore || !hand) continue;
      if (cheer) {
        const pump = Math.max(0, Math.sin(t * 7 + ph)) * 0.35;
        this._pointWorld(arm, fore, dir(_b8, sx * 0.5, 0.82 + pump * 0.2, 0.12), w);
        this._pointWorld(fore, hand, dir(_b8, sx * 0.12, 1, 0.05 - pump), w);
        this._curlHand(side, 1, w);
      } else {
        const sway = Math.sin(t * 1.1 + ph) * 0.03;
        this._pointWorld(arm, fore, dir(_b8, sx * 0.22, -1, 0.06 + sway), w);
        this._pointWorld(fore, hand, dir(_b8, sx * 0.1, -1, 0.22 + sway), w);
      }
    }
    // (the head: up, cheering)
    if (cheer && B.Head) rotateWorld(B.Head, _q1.setFromAxisAngle(left, -0.25 * w));
  }

  setOutfit(look) {
    if (!this.outfit) return;
    this.outfit.set(look);
    this._reweighHair(); // (other limbs: another geometry, its hair on the springs too)
  }

  // Red dot on top of the gun's receiver (its "rail" mark).
  _attachScope(scope) {
    const s = scope.clone();
    const rail = this._rail();
    s.rotation.y = Math.PI / 2; // its -X (the lens end) along the barrel (+Z)
    s.position.set(0, rail.y + 0.029, rail.z); // on the rail + half the sight's height: sits flush
    s.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.rifle.add(s);
    this.scope = s;
    this._redEye = new THREE.Vector3(0, rail.y + SIGHT_EYE.up, rail.z - SIGHT_EYE.back);
    this._sightEye = this._redEye;
  }
  // The top of the receiver (gun space).
  _rail() { return (this.rifle.getObjectByName('rail')?.position ?? RAIL).clone(); }

  // A 4x scope on the same rail (shown instead of the red dot).
  _attachScope4x(scope) {
    const s = scope.clone();
    s.rotation.y = Math.PI / 2; // its -X (the objective) along the barrel (+Z)
    const rail = this._rail();
    s.scale.setScalar(SCOPE4X.scale); // a compact scope: about 11.5 cm long
    s.position.set(0, 0, rail.z);
    s.updateMatrixWorld(true);
    // Its mount sits a few mm down into the rail, so it is clearly fixed to the gun.
    const box = new THREE.Box3().setFromObject(s);
    s.position.y = rail.y - SCOPE4X.sink - box.min.y;
    // The eye on the scope's optical axis (just above the middle of its height).
    this._scope4xEye = new THREE.Vector3(0, s.position.y + (box.min.y + box.max.y) / 2 + 0.01 * SCOPE4X.scale, rail.z - 0.15 * SCOPE4X.scale);
    s.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      // The lenses: dark, see-through glass.
      if (/lens_0|box006/i.test(o.name)) { o.material = o.material.clone(); Object.assign(o.material, { transparent: true, opacity: 0.45, depthWrite: false }); o.castShadow = false; }
    });
    // A purple 4x ring round its tube, near the eyepiece, as the loot's colour.
    s.updateMatrixWorld(true);
    const bx = new THREE.Box3().setFromObject(s), ring = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 28), new THREE.MeshPhysicalMaterial({ color: SCOPE_COLOUR[4], roughness: 0.35, clearcoat: 0.6, emissive: SCOPE_COLOUR[4], emissiveIntensity: 0.25 }));
    const rr = 0.0235; // (just over the tube)
    ring.scale.set(rr, 0.022, rr); ring.rotation.x = Math.PI / 2;
    ring.position.set(0, this._scope4xEye.y - 0.006, bx.max.z - (bx.max.z - bx.min.z) * 0.12);
    ring.name = 'ring4';
    ring.updateMatrix(); ring.applyMatrix4(s.matrixWorld.clone().invert()); s.add(ring); // (from the gun's frame into the scope's)
    this.rifle.add(s);
    this.scope4x = s;
    s.visible = false;
  }

  // ---- injecting (healing) ---------------------------------------------------------------
  // The gun goes on the back; the right hand takes the injector from the pouch on the right hip, holds it
  // ready while the left forearm comes up across the body, palm up, and the head bows to watch; jabs it
  // into the inside of the left forearm and presses it in (the forearm gives a little; the medicine drains
  // from the vial, with a hiss), pulls it out and flicks it away (it falls and lies on the floor a while),
  // the left arm drops, and the gun comes back to the hands. The arms are placed with IK on top of whatever the legs are doing (standing, crouched or walking),
  // and the hand's turn is set too, so it grips the injector's handle. Targets are in the upper spine's frame
  // (metres: +Y up, +Z out of the chest, +X to the left). Times are fractions of the whole (INJ.at).
  _setupInject() {
    this._band = null;
    this._spent = []; // thrown-away injectors: { mesh, v, spin, t, rest }
    const h = this.bones.RightHand, mid = this.bones.RightHandMiddle1, th = this.bones.RightHandThumb1;
    if (!h || !mid || !th || !this.bones.RightArm || !this.bones.Spine2 || !this.bones.LeftForeArm || !this.bones.LeftHand) return;
    const inj = makeInjector();
    inj.visible = false;
    this.injector = inj;
    // The hand's own frame: which way the fingers and thumb go (bone-local), and the same for a hand
    // holding the injector (its frame): fingers forward round the handle, thumb up, palm on its right side.
    const basis = (f, t) => {
      f = f.clone().normalize();
      t = t.clone().addScaledVector(f, -t.dot(f)).normalize();
      const n = new THREE.Vector3().crossVectors(f, t).negate(); // (the palm's way, for a right hand)
      return new THREE.Matrix4().makeBasis(f, t, n);
    };
    const handB = basis(mid.position, th.position);
    const injB = basis(INJ.gripFingers, INJ.gripThumb);
    // The left hand's own frame (fingers, thumb, palm: a left hand, so the palm is the other way), to turn it palm up.
    const lm = this.bones.LeftHandMiddle1, lt = this.bones.LeftHandThumb1;
    if (lm && lt && this.bones.LeftHand && this.bones.LeftForeArm) {
      const f = lm.position.clone().normalize(), t = lt.position.clone().addScaledVector(f, -lt.position.dot(f) / f.lengthSq()).normalize();
      this._injL = new THREE.Matrix4().makeBasis(f, t, new THREE.Vector3().crossVectors(f, t)).transpose(); // (inverse of the rotation)
    }
    this._inj = {
      rel: new THREE.Quaternion().setFromRotationMatrix(injB.multiply(handB.clone().transpose())), // hand = injector * rel
      fingers: INJ.gripFingers.clone().normalize(),
      palm: new THREE.Vector3().crossVectors(INJ.gripFingers, INJ.gripThumb).negate().normalize(),
    };
  }

  // Start; `dur` is how long it all takes (s).
  startInject(dur) {
    if (!this._inj || this._band || this._hol || (this.rifleHand !== 'right' && this.rifleHand !== 'holster')) return;
    const spine = this.bones.Spine2;
    this.model.updateMatrixWorld(true);
    spine.attach(this.rifle); // keeps its place; it now moves with the body (already there if on the back)
    this.rifleHand = 'sling';
    this._band = { t: 0, dur, abortT: -1, hissed: false, armR: null, from: { pos: this.rifle.position.clone(), quat: this.rifle.quaternion.clone(), scale: this.rifle.scale.clone() } };
    setDose(this.injector, 1);
    this._aura ??= createHealAura(this); // (made the first time it's needed)
  }
  // Stopped part way (fire pressed, cancelled, hit): the injector goes back, the gun comes back quickly.
  cancelInject() {
    const b = this._band;
    if (!b || b.abortT >= 0) return;
    b.abortT = b.t;
    b.abortFrom = { pos: this.rifle.position.clone(), quat: this.rifle.quaternion.clone(), scale: this.rifle.scale.clone() };
    this.injector.visible = false;
  }
  get bandaging() { return !!this._band; }
  get injecting() { return !!this._band; }

  _updateInject(dt) {
    this._updateSpent(dt);
    this._updateDrops(dt);
    // The green glow: up while the medicine goes in, then fading.
    if (this._aura) {
      const b = this._band, A = INJ.at;
      const want = b && b.abortT < 0 && b.t >= A.in * b.dur && b.t < (A.out + 0.12) * b.dur ? 1 : 0;
      if (b && b.abortT < 0 && !b.pulsed && b.t >= A.in * b.dur) { b.pulsed = true; this._aura.pulse(); } // (the medicine going in)
      const k = this._aura.level;
      this._aura.set(want > k ? Math.min(1, k + dt / 0.15) : Math.max(0, k - dt / 0.7));
      this._aura.update(dt);
    }
    if (!this._band) return;
    const b = this._band;
    b.t += dt;
    const T = b.t, D = b.dur, A = INJ.at;
    const at = (k) => A[k] * D;
    const ss = (a, c, v) => { const k = THREE.MathUtils.clamp((v - a) / (c - a), 0, 1); return k * k * (3 - 2 * k); };
    const spine = this.bones.Spine2;
    const sc = spine.getWorldScale(_b1).x;
    const P = (v, out) => spine.localToWorld(out.copy(v).divideScalar(sc)); // spine-frame metres -> world
    const Dir = (v, out) => out.copy(v).transformDirection(spine.matrixWorld);
    const aborting = b.abortT >= 0;
    const fade = aborting ? 1 - ss(0, 0.3, T - b.abortT) : 1;

    // Left arm: up across the front of the body, the forearm turned palm up (the inside of the forearm to the
    // needle), held there through the jab, then down again. It gives a little as the needle goes in.
    const wL = Math.min(ss(0.02 * D, 0.28 * D, T), 1 - ss(at('pull'), at('rifle') + 0.05 * D, T)) * fade;
    const inK = ss(at('jab'), at('in'), T) * (1 - ss(at('out'), at('pull'), T)); // 0 ready .. 1 in
    const armAt = P(_b4.copy(INJ.armHand).setY(INJ.armHand.y - INJ.flinch * inK), _b4);
    this._armIK(this.bones.LeftArm, this.bones.LeftForeArm, this.bones.LeftHand, armAt, Dir(INJ.armPole, _b6).normalize(), wL);
    const elbow = this.bones.LeftForeArm.getWorldPosition(_b2), wristL = this.bones.LeftHand.getWorldPosition(_b3);
    const along = _bx.subVectors(wristL, elbow).normalize(); // the forearm, elbow to wrist
    const palmUp = _by.set(0, 1, 0).addScaledVector(along, -along.y).normalize(); // up, square to the forearm
    if (this._injL && wL > 0.001) { // the hand turned palm up, fingers on along the forearm (the twist spread up the forearm later)
      _bm.makeBasis(along, _bz.crossVectors(palmUp, along), palmUp).multiply(this._injL);
      const want = _qe.setFromRotationMatrix(_bm), h = this.bones.LeftHand;
      h.parent.getWorldQuaternion(_qc);
      const cur = h.getWorldQuaternion(_qd).slerp(want, wL);
      h.quaternion.copy(_qc.invert().multiply(cur));
      h.updateMatrixWorld(true);
    }
    // Head and neck bowed to watch the needle go in.
    const wLook = wL * (1 - ss(at('toss'), at('rifle'), T));
    if (wLook > 0.001 && this.bones.Neck && this.bones.Head) {
      const side = Dir(_bt.set(1, 0, 0), _bt).normalize();
      rotateWorld(this.bones.Neck, _qc.setFromAxisAngle(side, INJ.look * wLook));
      rotateWorld(this.bones.Head, _qc.setFromAxisAngle(side, INJ.look * wLook));
    }

    // Right hand: down to the pouch, then the injector held up ready, the jab, held in, out, and the flick.
    const wR = Math.min(ss(0.02 * D, at('pouch'), T), 1 - ss(at('toss') + 0.06 * D, at('rifle') + 0.05 * D, T)) * fade;
    const holding = !aborting && T > at('grab') && T < at('toss');
    // Where the injector is to be (its needle's point and which way it points), in world space: into the inside
    // of the left forearm, leaning back towards the elbow.
    const site = _b5.copy(elbow).lerp(wristL, INJ.onArm); // a point on the forearm's bone
    const dn = _b7.copy(palmUp).negate().addScaledVector(along, -INJ.toElbow).normalize(); // the needle's way (into the forearm)
    if (b.armR == null && T > at('ready')) b.armR = this._skinDepth(site, dn) ?? INJ.armR; // (how far out the skin is that way: measured once the arm is up)
    const skin = _b8.copy(site).addScaledVector(dn, -(b.armR ?? INJ.armR)); // the skin there
    const tip = _b9.copy(skin).addScaledVector(dn, THREE.MathUtils.lerp(-INJ.back, INJ.depth, inK ** 1.6)); // (the jab speeds up)
    // The injector's turn: needle along dn, the vial's thumb side away from the chest.
    const up = Dir(INJ.up, _bq).normalize();
    _bm.lookAt(_bz.set(0, 0, 0), _bx.copy(dn).negate(), up); // (lookAt points -Z at the target: flip)
    const R = _qi.setFromRotationMatrix(_bm);
    // Its grip, and the hand there (the wrist a little back along the fingers, off the palm).
    const origin = _by.copy(INJECTOR.tip).applyQuaternion(R).negate().add(tip);
    const grip = _bw.copy(INJECTOR.grip).applyQuaternion(R).add(origin);
    const wrist = grip.clone().addScaledVector(_bv.copy(this._inj.fingers).applyQuaternion(R), -INJ.wristBack).addScaledVector(_bu.copy(this._inj.palm).applyQuaternion(R), -INJ.palmOff);
    // Before it's in the hand: to the pouch; then from the pouch to the injector's place.
    const pouch = P(INJ.pouch, new THREE.Vector3());
    const toInj = ss(at('grab'), at('ready'), T);
    const target = pouch.lerp(wrist, toInj);
    const pole = Dir(INJ.pouchPole, new THREE.Vector3()).lerp(Dir(INJ.pole, _bt), toInj).normalize();
    this._armIK(this.bones.RightArm, this.bones.RightForeArm, this.bones.RightHand, target, pole, wR);
    // The hand's turn: gripping the handle (eased in from the pouch).
    const hand = this.bones.RightHand;
    const want = _qb.copy(R).multiply(this._inj.rel);
    const k = wR * toInj;
    if (k > 0.001) {
      hand.parent.getWorldQuaternion(_qc);
      const cur = hand.getWorldQuaternion(_qd);
      cur.slerp(want, k);
      hand.quaternion.copy(_qc.invert().multiply(cur));
      hand.updateMatrixWorld(true);
    }
    // The injector: in the hand, where the grip is (follows the hand as it really ended up).
    if (holding) {
      if (this.injector.parent !== hand) hand.add(this.injector);
      const hs = hand.getWorldScale(_bs).x;
      const hq = hand.getWorldQuaternion(_qc);
      // Its turn relative to the hand, and its grip at the palm.
      const q = _qd.copy(hq).invert().multiply(_qb.copy(hq).multiply(_qe.copy(this._inj.rel).invert()));
      this.injector.quaternion.copy(q);
      this.injector.scale.setScalar(1 / hs);
      const palmAt = _bs.copy(this._inj.fingers).multiplyScalar(INJ.wristBack).addScaledVector(this._inj.palm, INJ.palmOff).sub(INJECTOR.grip).applyQuaternion(q); // grip->origin in hand-local metres
      // (the wrist is the hand's origin: the grip is wristBack along the fingers and palmOff off the palm)
      this.injector.position.copy(palmAt).divideScalar(hs);
      setDose(this.injector, 1 - ss(at('in'), at('out') - 0.04 * D, T));
    }
    this.injector.visible = holding;
    // Drops of medicine: a squirt off the needle as it's readied, and drips off it when it comes out.
    if (holding) {
      const tipW = () => this.injector.localToWorld(_bs.copy(INJECTOR.tip));
      if (T > at('grab') + 0.05 * D && !b.primed) { b.primed = true; for (let i = 0; i < 2; i++) this._drop(tipW(), 0.25 + i * 0.12); }
      if (T > at('pull') && (b.drips ?? 0) < 3 && T > at('pull') + (b.drips ?? 0) * 0.025 * D) { b.drips = (b.drips ?? 0) + 1; this._drop(tipW(), 0.02); }
    }
    if (!aborting && T > at('out') && !b.bled) { b.bled = true; this._drop(skin.clone(), 0.05); }
    if (!aborting && !b.hissed && T >= at('in')) { b.hissed = true; this.onInject?.(); }
    // Flicked away: it leaves the hand and falls.
    if (!aborting && !b.tossed && T >= at('toss')) {
      b.tossed = true;
      this._toss(Dir(INJ.flick, new THREE.Vector3()).normalize());
    }

    // Gun: onto the back at the start, back into the hands at the end.
    const sling = this._slingPose(sc);
    if (aborting) this._poseRifle(b.abortFrom, this._rifleInHandPose(), ss(0, 0.3, T - b.abortT));
    else if (T < D - 0.45) this._poseRifle(b.from, sling, ss(0, 0.3, T));
    else this._poseRifle(sling, this._rifleInHandPose(), ss(D - 0.45, D, T));

    if ((aborting && T - b.abortT >= 0.3) || T >= D) {
      this._band = null;
      this.injector.visible = false;
      if (this.rifleGone) this.rifleHand = 'holster'; // no gun to take back: hands stay empty
      else {
        this.rifleHand = 'left'; // so rifleTo puts it back in the right hand
        this.rifleTo('right');
      }
    }
  }

  // How far out from a point inside the body the skin is, going back along -dir (m): a ray from outside
  // onto the body's skinned meshes (as posed now). Null if it misses.
  _skinDepth(at, dir) {
    this._skinMeshes ??= (() => { const a = []; this.model.traverse((o) => { if (o.isSkinnedMesh && o.visible) a.push(o); }); return a; })();
    const ray = (this._skinRay ??= new THREE.Raycaster());
    ray.set(_bs.copy(at).addScaledVector(dir, -0.6), dir);
    ray.far = 0.6;
    const hit = ray.intersectObjects(this._skinMeshes, false)[0];
    return hit ? THREE.MathUtils.clamp(0.6 - hit.distance, 0.03, 0.3) : null;
  }

  // A drop of medicine from `at` (world), thrown a little (speed, m/s, mostly forward and up): it falls
  // to the floor under the character, stretching as it goes, and is gone.
  _drop(at, speed) {
    this._drops ??= [];
    if (this._drops.length > 12) return;
    let top = this.model;
    while (top.parent) top = top.parent;
    _dropMat ??= new THREE.MeshStandardMaterial({ color: 0x0bbf6e, emissive: 0x08a35d, emissiveIntensity: 0.7, roughness: 0.1, transparent: true, opacity: 0.9 });
    _dropGeo ??= new THREE.SphereGeometry(0.013, 8, 6);
    const m = new THREE.Mesh(_dropGeo, _dropMat);
    m.position.copy(at);
    top.add(m);
    const fwd = _bt.set(0, 0, 1).transformDirection(this.model.matrixWorld);
    const v = new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.6, 0).addScaledVector(fwd, 1).multiplyScalar(speed);
    this._drops.push({ m, v, floor: this.model.getWorldPosition(_bs).y + 0.004, t: 0 });
  }
  _updateDrops(dt) {
    const d = this._drops;
    if (!d) return;
    for (let i = d.length - 1; i >= 0; i--) {
      const x = d[i];
      x.t += dt;
      if (x.m.position.y > x.floor) {
        x.v.y -= 9.8 * dt;
        x.m.position.addScaledVector(x.v, dt);
        const s = Math.min(2.2, 1 + Math.abs(x.v.y) * 0.4); // (stretched as it falls)
        x.m.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
        if (x.m.position.y <= x.floor) { x.m.position.y = x.floor; x.m.scale.set(2.2, 0.2, 2.2); x.landed = x.t; } // a splat
      }
      if (x.landed != null && x.t - x.landed > 1.5 || x.t > 4) { x.m.removeFromParent(); d.splice(i, 1); }
    }
  }

  // The used injector, thrown from the hand: a copy falls, spinning, onto the floor under the character
  // (its feet's height) and lies there, then sinks away.
  _toss(dir) {
    let top = this.model;
    while (top.parent) top = top.parent;
    const m = makeInjector();
    setDose(m, 0);
    this.injector.getWorldPosition(m.position);
    this.injector.getWorldQuaternion(m.quaternion);
    top.add(m);
    const floor = this.model.getWorldPosition(_bs).y;
    this._spent.push({ mesh: m, v: dir.multiplyScalar(INJ.flickSpeed).add(_bt.set(0, 1.2, 0)), spin: new THREE.Vector3(8, 3, 5), t: 0, floor, rest: false });
    if (this._spent.length > 3) this._dropSpent(this._spent.shift());
  }
  _dropSpent(s) { s.mesh.removeFromParent(); s.mesh.traverse((o) => o.geometry?.dispose()); }
  _updateSpent(dt) {
    for (let i = this._spent.length - 1; i >= 0; i--) {
      const s = this._spent[i], m = s.mesh;
      s.t += dt;
      if (!s.rest) {
        s.v.y -= 9.8 * dt;
        m.position.addScaledVector(s.v, dt);
        m.rotateX(s.spin.x * dt); m.rotateY(s.spin.y * dt); m.rotateZ(s.spin.z * dt);
        if (m.position.y <= s.floor + 0.022) {
          m.position.y = s.floor + 0.022;
          if (s.v.y < -1.5) { s.v.y *= -0.3; s.v.x *= 0.5; s.v.z *= 0.5; s.spin.multiplyScalar(0.4); } // a bounce
          else {
            s.rest = true; // lies on its side
            const yaw = new THREE.Euler().setFromQuaternion(m.quaternion, 'YXZ').y;
            m.quaternion.setFromEuler(new THREE.Euler(0, yaw, Math.PI / 2, 'YXZ'));
          }
        }
      }
      if (s.t > INJ.lie) m.position.y -= dt * 0.05; // sinks away
      if (s.t > INJ.lie + 1) { this._dropSpent(s); this._spent.splice(i, 1); }
    }
  }

  // Where a gun is put away (BACK_SLOT), barrel up. Default: the gun of the hands.
  _slingPose(sc, gun = this.rifle) {
    const name = gun?.userData.gun;
    // Barrel at the sky: world up seen from the spine (so it stays upright however the body leans);
    // lying down (the spine near flat) it lies along the back instead, barrel towards the feet (out of the sights).
    const spine = this.bones.Spine2;
    const z = _b2.set(0, 1, 0).applyQuaternion(spine.getWorldQuaternion(_q3).invert());
    const flat = THREE.MathUtils.smoothstep(0.75 - z.y, 0, 0.45); // z.y: how upright the spine is
    if (flat > 0) z.lerp(_b4.set(0, -1, 0), flat);
    z.add(BAND.slingLean).normalize();
    const y = _b3.set(0, 0, -1).addScaledVector(z, z.z).normalize(); // top of the rifle faces away from the back
    const x = _b5.crossVectors(y, z);
    const pos = (BACK_SLOT[name] ?? BAND.slingPos).clone();
    return { pos: pos.divideScalar(sc), quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)), scale: new THREE.Vector3().setScalar(this.gunScale / sc) };
  }
  // ---- the second gun, and putting the gun of the hands away --------------------------------
  // The second gun (the pistol) is carried put away (hidden). null takes it away.
  // Its model is in the held frame (grip at the origin, barrel +Z, top +Y), with marks: muzzle, gripL
  // (the left hand), eye (behind its sights).
  setBackGun(model) {
    const spine = this.bones.Spine2;
    if (!spine) return;
    if (!this.backGun) {
      this.backGun = new THREE.Group(); // its frame: grip at the origin, barrel +Z, top +Y (as the rifle)
      spine.add(this.backGun);
    }
    if (model && !this.backGun.children.length) {
      const g = model.clone();
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.backGun.add(g);
      const m = new THREE.Object3D();
      m.name = 'muzzle';
      m.position.copy(g.getObjectByName('muzzle')?.position ?? new THREE.Vector3(0, 0.07, 0.3));
      this.backGun.add(m);
      this.backGun.userData.gun = model.name || 'pistol';
      this.backGun.userData.gripL = (g.getObjectByName('gripL')?.position ?? new THREE.Vector3(0.03, -0.01, 0)).clone();
      this.backGun.userData.eye = (g.getObjectByName('eye')?.position ?? new THREE.Vector3(0, 0.14, -0.1)).clone();
    }
    this._backHas = !!model && this.backGun.children.length > 0; // carried (put away)
    this._poseBackGun();
  }
  get hasBackGun() { return !!this._backHas; }
  // The second gun carried (put away) or not (the inventory decides: main.js).
  setBackCarried(on) { on = !!on && !!this.backGun?.children.length; if (on === !!this._backHas) return; this._backHas = on; this._poseBackGun(); }

  // ---- two guns: one in the hands (or put away with the hands empty), the other put away ----
  // `this.rifle` is the gun of the hands slot, `this.backGun` the other one;
  // they trade places. A gun on the ground leaves its slot empty (rifleGone / backGun hidden).
  get activeGun() { return this.rifleGone ? null : this.rifle.userData.gun; }
  // Where a gun is: 'hand' (in the hands or put on the back with the hands empty), 'back', 'ground'.
  gunPlace(name) {
    if (this.rifle.userData.gun === name) return this.rifleGone ? 'ground' : 'hand';
    if (this.backGun?.userData.gun === name) return this._backHas ? 'back' : 'ground';
    return 'ground';
  }
  // The gun on the back into the hands; the one in the hands (if any) onto the back.
  swapGuns() {
    if (!this._backHas || this._band || this._hol || this.handsBusy) return false;
    const handObj = this.rifle, backObj = this.backGun, had = !this.rifleGone;
    const spine = this.bones.Spine2;
    this.model.updateMatrixWorld(true);
    spine.attach(handObj);
    // The gun of the hands travels to its own shoulder (not snapped there).
    this._stow = had ? { obj: handObj, t: 0, from: { pos: handObj.position.clone(), quat: handObj.quaternion.clone(), scale: handObj.scale.clone() } } : null;
    handObj.visible = had;
    this.backGun = handObj;
    this._backHas = had;
    this.rifle = backObj;
    backObj.visible = true;
    this.rifleGone = false;
    this.rifleHand = 'holster';
    this._useGun();
    this._poseBackGun();
    return this.holster(false); // draw it from the back
  }
  // ---- more kinds of gun than the two models: the ones built in code ------------------------------------
  // Each kind of gun has one model (made the first time it's needed); the hands' place (this.rifle) and the
  // back's (this.backGun) each take whichever the inventory needs. gunObj(kind): that model (null if none).
  gunObj(kind) {
    if (this._guns?.[kind]) return this._guns[kind];
    if ((NEW_GUNS.includes(kind) || (kind === 'pistol' && hasFileGun('pistol'))) && this.bones.Spine2) { // the guns built in code or from files (world/newGuns.js)
      const g = makeNewGun(kind);
      g.userData.gun = kind;
      g.updateMatrixWorld(true);
      g.userData.gripL = g.worldToLocal(g.getObjectByName('gripL').getWorldPosition(new THREE.Vector3()));
      g.userData.eye = g.worldToLocal(g.getObjectByName('eye').getWorldPosition(new THREE.Vector3()));
      g.visible = false;
      this.bones.Spine2.add(g);
      this._guns[kind] = g;
      return g;
    }
    return null;
  }
  // Puts the model of `kind` in the hands' place ('hand': only with the hands' gun on the ground, it
  // then comes back with setRifleCarried) or the back's ('back'). False if it can't.
  setGunKind(where, kind) {
    const obj = this.gunObj(kind);
    if (!obj) return false;
    if (where === 'hand') {
      if (this.rifle === obj) return true;
      if (!this.rifleGone || this._band || this._hol || this.backGun === obj) return false;
      this.rifle.visible = false;
      this.model.updateMatrixWorld(true);
      if (obj.parent !== this.bones.Spine2) this.bones.Spine2.attach(obj);
      this.rifle = obj;
      obj.visible = false;
      this.rifleHand = 'holster';
      this._useGun();
      return true;
    }
    if (this.backGun === obj) return true;
    if (this.rifle === obj) return false;
    if (this.backGun) this.backGun.visible = false;
    this.model.updateMatrixWorld(true);
    if (obj.parent !== this.bones.Spine2) this.bones.Spine2.attach(obj);
    this.backGun = obj;
    this._stow = null;
    this._poseBackGun();
    return true;
  }

  // Muzzle flash, left hand and sight line follow the gun in the hands.
  _useGun() {
    const r = this.rifle;
    this.muzzle = r.getObjectByName('muzzle');
    if (this.flash) this.muzzle.add(this.flash.group);
    if (this._leftGrip) this._leftGrip.point = r.userData.gripL ?? this._leftGrip.point;
  }
  dropGun(name) {
    const at = this.gunPlace(name);
    if (at === 'hand') return this.setRifleCarried(false);
    if (at === 'back') { this._backHas = false; this._poseBackGun(); return true; }
    return false;
  }
  returnGun(name) {
    if (this.rifle.userData.gun === name && this.rifleGone) return this.setRifleCarried(true);
    if (this.backGun?.userData.gun === name && !this._backHas) { this._backHas = true; this._poseBackGun(); return true; }
    return false;
  }
  // How the upper back moves (its acceleration, smoothed, in its own frame) swings the guns on it:
  // speeding up tips the muzzle back, stepping sideways tips it the other way, and the bounce of
  // running and landing rocks it. _swayQ: the extra turn, in the upper spine's frame.
  _updateSway(dt) {
    const spine = this.bones.Spine2;
    if (!spine || dt <= 0) return;
    const p = spine.getWorldPosition(new THREE.Vector3());
    const w = this._sw ??= { last: p.clone(), v: new THREE.Vector3(), a: new THREE.Vector3(), x: 0, z: 0, vx: 0, vz: 0 };
    this._swayQ ??= new THREE.Quaternion();
    const v = p.clone().sub(w.last).divideScalar(dt);
    w.last.copy(p);
    const acc = v.clone().sub(w.v).divideScalar(dt);
    w.v.lerp(v, 1 - Math.exp(-25 * dt));
    w.a.lerp(acc.clampLength(0, 60), 1 - Math.exp(-15 * dt));
    const local = w.a.clone().applyQuaternion(spine.getWorldQuaternion(_q3).invert()); // +X left, +Y up, +Z forward
    const driveX = -(local.z + 0.4 * local.y) * SWAY.gain * SWAY.stiff; // muzzle back
    const driveZ = local.x * SWAY.gain * SWAY.stiff; // muzzle away from the side it moves to
    w.vx += (driveX - SWAY.stiff * w.x - SWAY.damp * w.vx) * dt;
    w.vz += (driveZ - SWAY.stiff * w.z - SWAY.damp * w.vz) * dt;
    w.x = THREE.MathUtils.clamp(w.x + w.vx * dt, -SWAY.max, SWAY.max);
    w.z = THREE.MathUtils.clamp(w.z + w.vz * dt, -SWAY.max, SWAY.max);
    this._swayQ.setFromEuler(_e1.set(w.x, 0, w.z));
  }

  // The second gun: put away (hidden). Only seen while it goes from the hands over the shoulder
  // (swapping guns), until it is most of the way there.
  _poseBackGun(dt = 0) {
    const g = this.backGun;
    if (!g) return;
    const st = this._stow;
    const moving = this._backHas && st && st.obj === g && (st.t += dt) < 0.4 * PUT_AWAY;
    g.visible = !!moving;
    if (!moving) { if (st?.obj === g) this._stow = null; return; }
    const p = this._slingPose(this.bones.Spine2.getWorldScale(_b1).x, g);
    const k = THREE.MathUtils.smoothstep(st.t, 0, 0.4);
    g.position.lerpVectors(st.from.pos, p.pos, k);
    g.quaternion.slerpQuaternions(st.from.quat, p.quat, k);
    g.scale.lerpVectors(st.from.scale, p.scale, k);
  }

  // Rifle onto the back (the free side) with the hands down by the sides, or back into the hands.
  get holstered() { return this.rifleHand === 'holster' || !!this._hol; }
  get armed() { return this.rifleHand === 'right' && !this._hol; }
  holster(on) {
    if (this._band || this._hol || this.rifleGone) return false;
    if (on && this.rifleHand !== 'right') return false;
    if (!on && this.rifleHand !== 'holster') return false;
    this.model.updateMatrixWorld(true);
    if (on) { this.bones.Spine2.attach(this.rifle); this.rifleHand = 'holster'; }
    this._hol = { t: 0, on, from: { pos: this.rifle.position.clone(), quat: this.rifle.quaternion.clone(), scale: this.rifle.scale.clone() } };
    return true;
  }
  // Straight into the hands, no animation (a grenade or a reload needs them now).
  drawNow() {
    if (this.rifleHand !== 'holster' || this.rifleGone) return;
    this._hol = null;
    this.rifleHand = 'left'; // so rifleTo puts it back in the right hand
    this.rifleTo('right');
  }
  _updateHolster(dt) {
    this._poseBackGun(dt);
    const h = this._hol;
    if (this.rifleHand !== 'holster' && !h) return;
    const spine = this.bones.Spine2;
    const ss = (a, c, v) => { const k = THREE.MathUtils.clamp((v - a) / (c - a), 0, 1); return k * k * (3 - 2 * k); };
    const sc = spine.getWorldScale(_b1).x;
    let k = 1; // 1: on the back
    if (h) {
      const D = 0.4;
      // Lean a little towards the shoulder the gun comes from (or goes to), most at mid-way.
      const lean = Math.sin(Math.PI * Math.min(1, h.t / D)) * DRAW_LEAN;
      if (Math.abs(lean) > 1e-4) {
        const ry = this.root.rotation.y;
        _v4.set(Math.sin(ry), 0, Math.cos(ry));
        for (const [n, share] of SPINE_SHARE) if (this.bones[n]) rotateWorld(this.bones[n], _q1.setFromAxisAngle(_v4, lean * share));
      }
      h.t += dt;
      k = ss(0, D, h.t);
      if (h.on) this._poseRifle(h.from, this._slingPose(sc), k);
      else { this._poseRifle(h.from, this._rifleInHandPose(), k); k = 1 - k; }
      if (h.t >= D) {
        this._hol = null;
        if (!h.on) { this.rifleHand = 'left'; this.rifleTo('right'); return; }
      }
    } else {
      this._poseRifle(this._slingPose(sc), this._slingPose(sc), 0);
      if (this._swayQ) { this.rifle.quaternion.premultiply(this._swayQ); this.rifle.updateMatrixWorld(true); }
    }
    // Empty hands: arms down by the sides (not while throwing a grenade), over the clips made for a rifle. The
    // clips made with free arms (FREE_ARMS: running empty-handed, skydiving, the landing roll) move them
    // themselves: eased off over those (and back on after).
    this._freeArms = damp(this._freeArms ?? 0, FREE_ARMS.has(this.currentName) || this.prone || this.rollPose || (this.armsRun && this.currentName === ARMS_RUN.legs) ? 1 : 0, 8, dt);
    k *= 1 - this._freeArms;
    if (this.handsBusy || k < 0.005) return;
    // (crouched still, a side step turning on the spot included: the guard as standing, never the hands on the knees)
    const still = this.currentName === 'idle' || this.currentName === 'idle_crouching' || (this.stillCrouch && /crouch/.test(this.currentName ?? ''));
    this._crouchArms = damp(this._crouchArms ?? 0, /crouch/.test(this.currentName ?? '') && !still ? 1 : 0, 8, dt);
    this._guardArms = damp(this._guardArms ?? 0, still && !this.prone ? 1 : 0, GUARD.in, dt);
    this._hangArms(k);
  }
  // Empty hands at rest: each arm hangs from its shoulder (straight down, whatever the spine does), a little
  // out from the body so it clears the chest, hips and thighs (wider on a bulky body: HANG.out of the hips'
  // width beyond the shoulder line), the elbow a touch bent and pointing back, the hand by the side of the
  // thigh. Measured from the body each frame (shoulders, arm length, hips), so it fits every character.
  // Crouched (_crouchArms) and moving, the forearms rest forward on the thighs instead, the hands over the knees;
  // crouched still, the guard as standing (GUARD).
  _hangArms(k) {
    const B = this.bones;
    // The body's own axes: down along the spine (neck to hips: straight down standing, along the body lying
    // down), forward (out of the chest) square to it and to the shoulders.
    const body = _b1.subVectors(B.Hips.getWorldPosition(_b1), (B.Neck ?? B.Spine2).getWorldPosition(_b2)).normalize();
    const left = _b3.subVectors(B.LeftArm.getWorldPosition(_b3), B.RightArm.getWorldPosition(_b4));
    const fwd = _b2.crossVectors(body, left).normalize();
    const hipW = B.LeftUpLeg && B.RightUpLeg ? B.LeftUpLeg.getWorldPosition(_b3).distanceTo(B.RightUpLeg.getWorldPosition(_b4)) : 0;
    // (moving: how far the right foot is ahead of the left along the way the chest faces, for the arms' swing)
    const Y = this.dyn, vx = Y ? Y.vx : this._mo.v.x, vz = Y ? Y.vz : this._mo.v.z;
    const swingK = THREE.MathUtils.clamp((Math.hypot(vx, vz) - HANG.from) / HANG.full, 0, 1) * (1 - (this._guardArms ?? 0)) * (1 - (this._crouchArms ?? 0) * 0.6);
    let feetGap = 0;
    if (swingK > 0.01 && this._legs.length === 2) {
      const lL = this._legs.find((l) => l.up.name.includes('Left')), lR = this._legs.find((l) => l.up.name.includes('Right'));
      if (lL && lR) { const a = lR.foot.getWorldPosition(_b6), b = lL.foot.getWorldPosition(_b7); feetGap = (a.x - b.x) * fwd.x + (a.y - b.y) * fwd.y + (a.z - b.z) * fwd.z; }
    }
    for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
      const A = B[side + 'Arm'], F = B[side + 'ForeArm'], H = B[side + 'Hand'];
      if (!A || !F || !H) continue;
      const sh = A.getWorldPosition(_b5), len = sh.distanceTo(F.getWorldPosition(_b6)) + F.getWorldPosition(_b6).distanceTo(H.getWorldPosition(_b7));
      const out = _b8.crossVectors(fwd, body).multiplyScalar(sx); // (the body's left, times sx: out to this side)
      const away = HANG.out * len + HANG.hips * hipW;
      const down = Math.sqrt(Math.max(0, (HANG.reach * len) ** 2 - away * away - (HANG.fwd * len) ** 2));
      const t = _b9.copy(sh).addScaledVector(out, away).addScaledVector(fwd, HANG.fwd * len).addScaledVector(body, down);
      if (swingK > 0.01) {
        const sw = THREE.MathUtils.clamp(feetGap * sx * HANG.swing, -HANG.most * len, HANG.most * len) * swingK; // (+: forward; the left arm with the right foot)
        t.addScaledVector(fwd, sw).addScaledVector(body, -Math.max(0, sw) * HANG.lift).addScaledVector(out, Math.max(0, -sw) * HANG.back);
      }
      const cw = this._crouchArms ?? 0, leg = cw > 0.01 && this._legs.find((l) => l.up.name.includes(side));
      if (leg) {
        // Over the knee: a little in front of it and up off it, a touch out to the side.
        const knee = leg.knee.getWorldPosition(_b7), ry = this.root.rotation.y;
        knee.x += Math.sin(ry) * HANG.knee[0] + out.x * HANG.knee[2]; knee.z += Math.cos(ry) * HANG.knee[0] + out.z * HANG.knee[2]; knee.y += HANG.knee[1];
        t.lerp(knee, cw);
      }
      // Standing still: up in the guard (GUARD), the elbow down by the side, the forearm up and in.
      const gw = this._guardArms ?? 0; // (crouched still too: the same guard, with the body)
      if (gw > 0.01) {
        const tilt = GUARD.tilt * DEG, fore = 0.5 * len;
        const g = _b7.copy(sh).addScaledVector(body, 0.5 * len - fore * Math.sin(tilt)).addScaledVector(fwd, GUARD.fwd * len)
          .addScaledVector(out, (GUARD.out - GUARD.close) * len);
        t.lerp(g, gw);
      }
      const pole = _b6.copy(fwd).multiplyScalar(-1 + 0.7 * gw).addScaledVector(out, 0.35 + 0.5 * cw * (1 - gw) - 0.1 * gw).addScaledVector(body, 1.2 * gw).normalize();
      this._armIK(A, F, H, t, pole, k, 1, ELBOW_MIN);
      if (gw > 0.01) {
        // The fist up and in along the forearm, the palm turned in to face the other.
        const fing = _gd.f.subVectors(H.getWorldPosition(_b7), F.getWorldPosition(_b9)).normalize();
        const palm = _gd.n.copy(out).multiplyScalar(-1);
        this._handTo(side, fing, palm, k * gw);
        this._curlHand(side, GUARD.curl, k * gw);
      }
    }
  }
  // Where the rifle sits in the right hand, in the upper spine's frame.
  _rifleInHandPose() {
    const spine = this.bones.Spine2;
    const home = this._rifleHome;
    const s = this.gunScale / this.handR.getWorldScale(_b2).x;
    const m = new THREE.Matrix4().compose(home.pos, home.quat, _b3.setScalar(s));
    m.premultiply(this.handR.matrixWorld).premultiply(new THREE.Matrix4().copy(spine.matrixWorld).invert());
    const out = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: new THREE.Vector3() };
    m.decompose(out.pos, out.quat, out.scale);
    return out;
  }
  _poseRifle(a, b, k) {
    this.rifle.position.lerpVectors(a.pos, b.pos, k);
    this.rifle.quaternion.slerpQuaternions(a.quat, b.quat, k);
    this.rifle.scale.lerpVectors(a.scale, b.scale, k);
    this.rifle.updateMatrixWorld(true);
  }

  // ---- climbing: hands and feet where they hold on -----------------------------------------
  // climbPose (set every frame by the controller while climbing, else null):
  //   { kind: 'climb' | 'vault', edge, dir, s }  over a ledge or through a window: the hands (or,
  //                                      vaulting, the free hand) on the top.
  _updateClimb(dt) {
    const c = this.climbPose;
    const B = this.bones, up = _cl.up.set(0, 1, 0);
    // On an ascender (world/ascender.js): the right hand on its handle, the left on the cable below it, both
    // elbows out; the legs hang together under the body, a little bent, trailing a little at speed. c: { grip, dir, w (hands on: 0..1), sway, v (m/s, + up) }.
    this._ascW = damp(this._ascW ?? 0, c?.kind === 'ascend' ? c.w : 0, 14, dt);
    if (c?.kind === 'ascend') this._lastAsc = c;
    if (this._ascW > 0.01 && this._lastAsc) {
      const a = this._lastAsc, w = this._ascW, root = this.root.position;
      this.model.updateMatrixWorld(true);
      const side = _cl.side.set(-a.dir.z, 0, a.dir.x);
      // The body (ASC_POSE): riding up, pulled up to the clamp, the chest in to the cable and the head up
      // at it, the knees drawn up a little and together (a climber's tuck); riding down, hanging long
      // off the hands, a little back from the cable, looking down at the floor, the legs reaching for it,
      // and the knees giving as it comes (`near`: the metres left).
      const speed = Math.min(1, Math.abs(a.v) / 6), upK = (a.pull ?? 0) * w;
      const downK = a.phase === 'down' ? speed * w : 0, land = a.phase === 'down' ? smooth(ASC_POSE.landAt, 0, a.near ?? 9) * w : 0;
      // (Under the rope hang clip, rope_hang: its own hanging body and legs; the hands still put on the cable, and
      // the legs still reaching for the floor coming down onto it.)
      const cw = this.currentName === 'rope_hang' ? (this.actions.rope_hang?.getEffectiveWeight() ?? 0) : 0;
      const lean = (-ASC_POSE.chestIn * upK + ASC_POSE.backOut * downK) * DEG * (1 - cw);
      if (Math.abs(lean) > 1e-4) for (const [n, share] of SPINE_SHARE) if (B[n]) rotateWorld(B[n], _q1.setFromAxisAngle(side, lean * share));
      const nod = (-ASC_POSE.lookUp * upK + ASC_POSE.lookDown * downK) * DEG * (1 - cw);
      if (Math.abs(nod) > 1e-4) for (const [n, share] of [['Neck', 0.4], ['Head', 0.6]]) if (B[n]) rotateWorld(B[n], _q1.setFromAxisAngle(side, -nod * share));
      this.model.updateMatrixWorld(true);
      for (const [sd, A, F, H, dy] of [[1, B.RightArm, B.RightForeArm, B.RightHand, -0.13], [-1, B.LeftArm, B.LeftForeArm, B.LeftHand, -0.36]]) {
        const t = _cl.t.copy(a.grip).addScaledVector(side, sd * 0.045).addScaledVector(a.dir, -0.06).setY(a.grip.y + dy);
        const pole = _cl.pole.copy(side).multiplyScalar(sd).addScaledVector(a.dir, 0.25).addScaledVector(up, -0.45).normalize();
        this._armIK(A, F, H, t, pole, w, CLIMB_REACH, CLIMB_FOLD);
      }
      for (const [sd, U, L, F] of [[-1, B.LeftUpLeg, B.LeftLeg, B.LeftFoot], [1, B.RightUpLeg, B.RightLeg, B.RightFoot]]) {
        const fwd = 0.07 - a.sway * 0.4 - speed * 0.05 * Math.sign(a.v) + ASC_POSE.tuckFwd * upK - ASC_POSE.reachBack * downK + ASC_POSE.landFwd * land;
        const lift = 0.1 + speed * 0.03 + ASC_POSE.tuck * upK - ASC_POSE.reach * downK + ASC_POSE.landBend * land;
        const t = _cl.t.copy(root).addScaledVector(side, sd * (0.075 + 0.03 * land)).addScaledVector(a.dir, fwd).setY(root.y + lift);
        const pole = _cl.pole.copy(a.dir).addScaledVector(up, 0.3).normalize();
        this._armIK(U, L, F, t, pole, w * (1 - cw * (1 - land)), CLIMB_REACH, CLIMB_FOLD);
      }
    }
    this._coverLimbs(dt);
    // Caught on a ledge out of a jump (the controller's _updateHang): c: { edge, dir, top, grip (hands on: 0..1),
    // lift (pulled up: 0..1), over (a knee on the top and the body over: 0..1), up (standing: 0..1), knee (which
    // goes first: 1 the right), phase, t }. Both hands on the top of the edge (held there: only the arms bend), the
    // body leaning in over it as it comes up, the head up at the edge hanging; the legs hanging together under
    // it, swinging a little, then scrabbling at the wall, one knee up onto the top and the other after it.
    this._hangW = damp(this._hangW ?? 0, c?.kind === 'hang' ? 1 : 0, c?.kind === 'hang' ? 18 : 7, dt);
    if (c?.kind === 'hang') this._lastHang = c;
    if (this._hangW > 0.01 && this._lastHang) this._hangPose(this._lastHang, this._hangW);
    // (a hop over or up onto something: the run's own legs, no pose of its own; over something waist high or through
    // a window, the two-handed tuck vault: _vaultPose)
    const tk = c?.kind === 'vault' && (c.style === 'tuck' || c.style === 'window');
    this._vaultW = damp(this._vaultW ?? 0, tk ? 1 : 0, tk ? 22 : 7, dt);
    if (tk) this._lastVault = c;
    if (this._vaultW > 0.01 && this._lastVault) this._vaultPose(tk ? c : { ...this._lastVault, s: 1 }, this._vaultW);
  }

  // The tuck vault (controller TUCK): both hands planted on the top as it takes off, the body leaning in over them,
  // the knees drawn up to the chest and the feet lifted over the top between the arms; the hands come off out wide as
  // the hips pass them, and the legs reach down for the landing. c: { edge, dir, top, s, s1, s2, bar }.
  _vaultPose(c, W) {
    const B = this.bones, up = _cl.up.set(0, 1, 0), P = VAULT_POSE, s = c.s;
    const side = _cl.side.set(-c.dir.z, 0, c.dir.x);
    const on = smooth(0, Math.max(0.08, c.s1 - P.reachEarly), s); // (the hands onto the top)
    const off = smooth(c.s2 - P.letGo, c.s2 - P.letGo + P.offT, s); // (and off, out wide)
    const tuck = smooth(c.s1 - P.tuckEarly, c.s1 + 0.04, s) * (1 - smooth(c.s2 - 0.04, c.s2 + P.untuckT, s));
    const lean = P.lean * on * (1 - smooth(c.s2, 1, s)) * W * DEG;
    if (lean > 1e-4) for (const [n, share] of SPINE_SHARE) if (B[n]) rotateWorld(B[n], _q1.setFromAxisAngle(side, -lean * share));
    const nod = P.lookUp * on * (1 - off) * W * DEG;
    if (nod > 1e-4) for (const [n, share] of [['Neck', 0.4], ['Head', 0.6]]) if (B[n]) rotateWorld(B[n], _q1.setFromAxisAngle(side, nod * share));
    this.model.updateMatrixWorld(true);
    const into = Math.min(P.handIn, (c.bar ?? 0.3) * 0.5);
    for (const [sd, nm] of [[1, 'Right'], [-1, 'Left']]) {
      const A = B[nm + 'Arm'], F = B[nm + 'ForeArm'], Hd = B[nm + 'Hand'];
      if (!A || !F || !Hd) continue;
      const t = _cl.t.copy(c.edge).addScaledVector(c.dir, into).addScaledVector(side, sd * P.handOut).setY(c.top + P.wrist);
      if (off > 0) { // (off the top: out to the side and a little back, balancing for the landing)
        const sh = A.getWorldPosition(_cl.sh);
        const wide = _cl.a.copy(sh).addScaledVector(side, sd * P.wide).addScaledVector(c.dir, -0.05).addScaledVector(up, -P.wideDrop);
        t.lerp(wide, off);
      }
      const pole = _cl.pole.copy(side).multiplyScalar(sd * 0.9).addScaledVector(c.dir, -0.4).addScaledVector(up, -0.15).normalize();
      const w = on * (1 - smooth(0.82, 1, s)) * W;
      if (w < 0.01) continue;
      this._armIK(A, F, Hd, t, pole, w, CLIMB_REACH, CLIMB_FOLD);
      this.model.updateMatrixWorld(true);
      const pw = w * (1 - off);
      if (pw > 0.01) { this._handTo(nm, _cl.f.copy(c.dir).addScaledVector(side, -sd * 0.35).normalize(), _cl.n.set(0, -1, 0), pw); this._curlHand(nm, 0.25, pw); }
    }
    // The legs: together, the knees up to the chest over the top, the feet never down through it.
    const lw = Math.max(tuck, 0.0) * W;
    if (lw < 0.01) return;
    this.model.updateMatrixWorld(true);
    for (const [sd, U, L, F] of [[1, B.RightUpLeg, B.RightLeg, B.RightFoot], [-1, B.LeftUpLeg, B.LeftLeg, B.LeftFoot]]) {
      if (!U || !L || !F) continue;
      const hip = U.getWorldPosition(_fl.hip), knee = L.getWorldPosition(_fl.knee), foot = F.getWorldPosition(_fl.foot);
      const len = hip.distanceTo(knee) + knee.distanceTo(foot);
      const t = _fl.t.copy(hip).addScaledVector(side, -sd * P.legsIn).addScaledVector(c.dir, P.feetFwd);
      t.y -= len * P.tuck;
      // (over the top: the feet just above it)
      const a = (t.x - c.edge.x) * c.dir.x + (t.z - c.edge.z) * c.dir.z;
      if (a > -0.15 && a < (c.bar ?? 0.3) + 0.15) t.y = Math.max(t.y, c.top + P.clear);
      const pole = _fl.pole.copy(c.dir).addScaledVector(up, 0.6).normalize();
      this._armIK(U, L, F, t, pole, lw, CLIMB_REACH, CLIMB_FOLD);
    }
  }

  // Metres in the world for a cm of the clips' hips moves (the body's size: the cover clips' paths, coverAnim.js).
  cmScale() { return this.bones.Hips.parent.getWorldScale(_cu).y; }

  _hangPose(h, W) {
    const B = this.bones, root = this.root.position, up = _cl.up.set(0, 1, 0), DG = Math.PI / 180;
    const side = _cl.side.set(-h.dir.z, 0, h.dir.x); // the climber's right
    const stand = 1 - h.up;
    // Square and straight first: the idle clip under the hang stands with the hips cocked to one side and the spine
    // curving back over them (a standing pose); hanging there's no weight on the feet, so the hips and spine are put
    // back as in the bind pose (upright, square to the wall, no side bend or twist).
    // (Under the hang clip, hang_push: its own hanging body and legs, so none of the squaring and the tilt, and its
    // legs until the knee comes up onto the top.)
    const cw = this.currentName === 'hang_push' || this.currentName === 'hang_idle' ? (this.actions[this.currentName]?.getEffectiveWeight() ?? 0) : 0;
    this._squareSpine(W * stand * (1 - cw));
    // The whole body tilted back, one straight line (about the hips: the arms' IK puts the hands back on the edge).
    const tilt = HANG_POSE.tilt * (1 - h.lift) * stand * W * DG * (1 - cw);
    if (tilt > 1e-4 && B.Hips) rotateWorld(B.Hips, _q1.setFromAxisAngle(side, -tilt));
    // The chest in over the edge as it comes up (and up straight again standing); the head up at the edge.
    const R = HANG_POSE.roll, tip = smooth(R.from, 1, h.roll ?? 0); // (tipping forward into a roll over the top)
    const lean = (HANG_POSE.lean + HANG_POSE.pullLean * h.lift + HANG_POSE.overLean * h.over + R.lean * tip) * stand * W * DG;
    for (const [n, share] of SPINE_SHARE) if (B[n]) rotateWorld(B[n], _q1.setFromAxisAngle(side, -lean * share));
    const nod = (HANG_POSE.lookUp * (1 - h.lift) - R.nod * tip) * W * DG;
    if (Math.abs(nod) > 1e-4) for (const [n, share] of [['Neck', 0.4], ['Head', 0.6]]) if (B[n]) rotateWorld(B[n], _q1.setFromAxisAngle(side, -nod * share));
    this.model.updateMatrixWorld(true);
    // The hands (HANG_HANDS; their spots from the controller, on the top as it is under each): the lead hand
    // slaps on first, the other a moment later, each settling a little as the weight comes onto it; hanging and
    // pulling, the palms flat on the top, the fingers forward and curled over, the wrist just out over the lip,
    // the elbows out to the sides, then back and down; once the shoulders come up over them, the hands turn
    // in and push down on their heels, the elbows swinging back and up; as the knee comes up, the hand on its
    // side lifts and goes down again further on; standing, the hands peel off, the front one first, the
    // back one pushing off last.
    const P = HANG_HANDS, shoot = (h.shoot ?? 0) * W;
    // Aiming hanging: the chest (and a little the hips) opened round to the right, towards where the aim goes.
    if (shoot > 0.01 && this.aimDir) {
      const ax = this.aimDir.x * h.dir.x + this.aimDir.z * h.dir.z; // (1: into the wall, -1: straight out behind)
      const as = this.aimDir.x * side.x + this.aimDir.z * side.z; // (+: to the climber's right)
      const k = HANG_SHOOT.turn * shoot * smooth(-0.2, 1, (1 - ax) / 2 + Math.max(0, as) * 0.3) * (as < -0.6 ? 0.4 : 1);
      if (B.Hips) rotateWorld(B.Hips, _q1.setFromAxisAngle(up, -k * HANG_SHOOT.hips));
      for (const [n, share] of SPINE_SHARE) if (B[n]) rotateWorld(B[n], _q1.setFromAxisAngle(up, -k * (1 - HANG_SHOOT.hips) * share));
      this.model.updateMatrixWorld(true);
    }
    for (const hd of h.hands ?? []) {
      const sd = hd.sd, nm = sd > 0 ? 'Right' : 'Left', A = B[nm + 'Arm'], F = B[nm + 'ForeArm'], Hd = B[nm + 'Hand'];
      if (sd > 0 && shoot > 0.01) { this._hangAim(A, F, Hd, shoot); if (shoot > 0.99) continue; }
      if (!A || !F || !Hd) continue;
      const t0 = hd.tc - P.reachT, gin = smooth(t0, hd.tc, h.t);
      // The press: by where the shoulder is (the chest come up to the edge), or the controller's press.
      const sh = A.getWorldPosition(_cl.sh);
      const pr = Math.max(h.press ?? 0, smooth(P.pressFrom, P.pressTo, sh.y - h.top));
      const at = _cl.t.copy(hd.hook).lerp(hd.press, pr);
      at.y += pr * P.heel; // (pressing: the wrist above the heel of the hand)
      at.y += P.hookUp * (1 - pr);
      // Settling as it takes the weight.
      at.y -= P.settle * Math.sin(Math.PI * smooth(hd.tc, hd.tc + P.settleT, h.t)) * (h.t > hd.tc ? 1 : 0);
      // The knee's side hand moved on as the knee comes up (an arc up and over).
      const k = sd === h.knee ? smooth(P.plantFrom, P.plantTo, h.over) : 0;
      if (k > 0) { at.lerp(_cl.a.copy(hd.plant).setY(hd.plant.y + P.heel), k); at.y += P.plantArc * Math.sin(Math.PI * k); }
      // Off: the front hand first, the back one pushing off last (up off the top as it lets go).
      const rel = sd === h.knee ? smooth(0, 0.45, h.up) : smooth(0.2, 0.8, h.up);
      at.y += P.peel * rel;
      at.y = Math.max(at.y, (k > 0 ? hd.plant.y : hd.press.y) + 0.01); // (never down through the top)
      const w = gin * (1 - smooth(0.35, 1, rel)) * W * (sd > 0 ? 1 - shoot : 1);
      if (w < 0.01) continue;
      const pull = h.lift * (1 - pr);
      // (Pressing: the elbows flared out to the sides, a little back and up: from behind, < and >.)
      const pole = _cl.pole.copy(side).multiplyScalar(sd * (0.8 - 0.4 * pull + 1.0 * pr)).addScaledVector(h.dir, -0.25 - 0.75 * pull + 0.75 * pr)
        .addScaledVector(up, -0.2 - 0.3 * pull + 0.35 * pr).normalize();
      this._armIK(A, F, Hd, at, pole, w, CLIMB_REACH, CLIMB_FOLD);
      // The hand turned flat on the top, fingers forward; turned in pressing; tipped up peeling off.
      this.model.updateMatrixWorld(true);
      const fing = _cl.f.copy(h.dir).addScaledVector(side, -sd * P.turnIn * pr).normalize();
      fing.addScaledVector(up, -P.hookTip * (1 - pr)).normalize();
      const palm = _cl.n.set(0, -1, 0).addScaledVector(h.dir, P.palmBack * rel).normalize();
      this._handTo(nm, fing, palm, w);
      const curl = P.hookCurl * (1 - pr) + P.pressCurl * pr;
      this._curlHand(nm, curl, w * (1 - 0.6 * rel));
    }
    // The legs.
    const lw = W * stand * (1 - cw * (1 - smooth(0, 0.6, h.over)));
    if (lw < 0.01) return;
    this.model.updateMatrixWorld(true);
    // (a hanging body's own swing: about 3 rad/s for its length, dying away slowly; as big as it came in fast)
    const sway = (h.swing ?? HANG_POSE.sway) * Math.sin(h.t * 3) * Math.exp(-h.t * 1.2) * (1 - h.lift);
    for (const [sd, U, L, F] of [[1, B.RightUpLeg, B.RightLeg, B.RightFoot], [-1, B.LeftUpLeg, B.LeftLeg, B.LeftFoot]]) {
      if (!U || !L || !F) continue;
      const hip = U.getWorldPosition(_fl.hip), knee = L.getWorldPosition(_fl.knee), foot = F.getWorldPosition(_fl.foot);
      const len = hip.distanceTo(knee) + knee.distanceTo(foot);
      // Hanging: straight down under the hips (the body one straight line from the hands down, not bowed with
      // the knees forward to the wall), together, swinging a little.
      const t = _fl.t.copy(hip).addScaledVector(side, sd * 0.02).addScaledVector(h.dir, -Math.sin(tilt / W || 0) * len + sway);
      t.y -= len * Math.cos(tilt / W || 0);
      // Pulling up: the knees giving, the toes finding the wall, a step each.
      const wall = h.edge.clone().addScaledVector(h.dir, -0.1);
      const scrab = h.lift * (1 - h.over);
      if (scrab > 0) {
        const fx = wall.x - hip.x, fz = wall.z - hip.z, a = fx * h.dir.x + fz * h.dir.z; // how far in to the wall
        t.addScaledVector(h.dir, (Math.min(a - 0.04, 0.02) - (t.x - hip.x) * h.dir.x - (t.z - hip.z) * h.dir.z) * scrab);
        t.y += (0.07 + 0.05 * Math.sin(h.t * 14 + (sd > 0 ? 0 : Math.PI))) * scrab;
      }
      // Over: the leading knee up onto the top (the foot on it just past the edge), the other following.
      const lead = sd === h.knee, k = lead ? smooth(0, 0.6, h.over) : smooth(0.45, 1, h.over);
      if (k > 0) {
        const on = _fl.up.copy(h.edge).addScaledVector(h.dir, lead ? 0.12 : 0.02).addScaledVector(side, sd * 0.11).setY(h.top + 0.04);
        t.lerp(on, k);
      }
      const pole = _fl.pole.copy(h.dir).addScaledVector(up, 0.25 + 0.5 * k + 0.8 * scrab).normalize();
      this._armIK(U, L, F, t, pole, lw, CLIMB_REACH, CLIMB_FOLD);
      // Never a knee into the wall (below the top): the foot back from it until the knee clears.
      if (k < 1) {
        U.updateMatrixWorld(true);
        const kn = L.getWorldPosition(_fl.knee), into = (kn.x - h.edge.x) * h.dir.x + (kn.z - h.edge.z) * h.dir.z + 0.08;
        if (into > 0 && kn.y < h.top) { t.addScaledVector(h.dir, -into * 1.5); this._armIK(U, L, F, t, pole, lw, CLIMB_REACH, CLIMB_FOLD); }
      }
    }
  }

  // The right arm out along the aim with the gun, one-handed, hanging (HANG_SHOOT): the hand turned so the barrel
  // points where the aim does; the head looking along it.
  _hangAim(A, F, Hd, w) {
    if (!A || !F || !Hd || !this.aimDir) return;
    const sh = A.getWorldPosition(_cl.sh), el = F.getWorldPosition(_cl.a), hd = Hd.getWorldPosition(_cl.n);
    const len = sh.distanceTo(el) + el.distanceTo(hd);
    const at = _cl.t.copy(sh).addScaledVector(this.aimDir, len * HANG_SHOOT.reach);
    at.y -= HANG_SHOOT.drop;
    const pole = _cl.pole.set(0, -1, 0).addScaledVector(this.aimDir, -0.3).normalize();
    this._armIK(A, F, Hd, at, pole, w, CLIMB_REACH, CLIMB_FOLD);
    this.model.updateMatrixWorld(true);
    // (the barrel: from the hand to the muzzle, turned onto the aim)
    if (this.muzzle && this.rifleHand === 'right' && !this._hol) {
      const h0 = Hd.getWorldPosition(_cl.a), mz = this.muzzle.getWorldPosition(_cl.f), bar = mz.sub(h0).normalize();
      if (bar.lengthSq() > 0.5) rotateWorld(Hd, _q1.setFromUnitVectors(bar, this.aimDir).slerp(_q2.identity(), 1 - w));
      this.model.updateMatrixWorld(true);
    }
    this._lookHead(this.aimDir, w);
  }

  // Two-bone IK with an elbow direction (pole), blended by w.
  // maxReach, fold: the joint limits (default the arms'; climbing passes looser ones: a hand
  // stretches up to a grip and a knee folds tight for a high step).
  // ---- falling: the legs reach down for the ground ----------------------------------------
  // The jump clip keeps the knees tucked up all the way down, which looks odd over a long drop (off a sofa: a
  // second or so). Once past the top of a jump or off an edge (fallT: seconds coming down, from the
  // controller), the legs ease out straight under the hips, knees soft, one foot a little ahead of the other.
  _updateFall(dt) {
    if (this._airCycle(dt)) return;
    const P = this.airRun ? AIR_LEGS : FALL_LEGS;
    const off = !!this.offEdge; // (off an edge, not a jump: no knees-up first, the legs reach down from the start)
    const ready = this.fallT > 0 && this.airLand != null ? smooth(AIR_LIFE.prep + 0.08, 0.04, this.airLand) : 0; // (however short the fall: down for the ground in time)
    const want = this.fallT > 0 && this.currentName !== 'run_jump' ? Math.max(smooth(off ? 0.02 : P.from, off ? 0.3 : P.to, this.fallT), ready) * P.w : 0;
    this._fallW = damp(this._fallW ?? 0, want, 10, dt);
    if (this._fallW < 0.01 || this.climbPose) return;
    const B = this.bones, w = this._fallW, ry = this.root.rotation.y;
    const fwd = _fl.fwd.set(Math.sin(ry), 0, Math.cos(ry)), side = _fl.side.set(fwd.z, 0, -fwd.x);
    this.model.updateMatrixWorld(true);
    for (const [sd, ahead, U, L, F] of [[1, 1, B.LeftUpLeg, B.LeftLeg, B.LeftFoot], [-1, -1, B.RightUpLeg, B.RightLeg, B.RightFoot]]) {
      if (!U || !L || !F) continue;
      const hip = U.getWorldPosition(_fl.hip), knee = L.getWorldPosition(_fl.knee), foot = F.getWorldPosition(_fl.foot);
      const len = hip.distanceTo(knee) + knee.distanceTo(foot);
      // (falling longer: the legs moving a little; just before the ground: a little ahead, the knees softer)
      const prep = this.airLand != null ? smooth(AIR_LIFE.prep, 0, this.airLand) : 0;
      const ped = smooth(0.6, 1.1, this.fallT) * (1 - prep) * 0.05 * Math.sin(this.fallT * 4.2 + (sd > 0 ? 0 : Math.PI));
      const t = _fl.t.copy(hip).addScaledVector(fwd, P.split * ahead + P.ahead + 0.07 * prep + ped).addScaledVector(side, sd * P.wide);
      t.y -= len * P.reach;
      if (prep > 0) t.y = Math.max(hip.y - len * 0.97, t.y + (this.root.position.y + 0.12 - t.y) * prep); // (the soles to the ground's height as it meets it)
      const pole = _fl.pole.copy(fwd).addScaledVector(_fl.up.set(0, 1, 0), 0.2).normalize();
      this._armIK(U, L, F, t, pole, w, CLIMB_REACH, CLIMB_FOLD);
    }
  }
  // The arms and legs cycling in the air on a running jump (AIR_CYCLE), then coming round to meet the ground.
  // true while it has the legs (the plain fall's reach is not done on top).
  _airCycle(dt) {
    const A = AIR_CYCLE, on = this.airRun && (this.airT ?? 0) > 0 && !this.climbPose && this.currentName !== 'run_jump'; // (the running jump's own clip does it all)
    if (on) { this._cyc ??= { t: 0, land: 1 }; this._cyc.t = this.airT; this._cyc.land = this.airLand ?? 1; this._cycW = smooth(0, A.in, this.airT) * A.w; }
    else this._cycW = Math.max(0, (this._cycW ?? 0) - A.out * dt * (this._cycW ?? 0) - dt * 2);
    const w = this._cycW;
    if (w < 0.01 || !this._cyc || this.climbPose) { this._cycW = 0; return false; }
    const B = this.bones, ry = this.root.rotation.y, up = _fl.up.set(0, 1, 0);
    const fwd = _fl.fwd.set(Math.sin(ry), 0, Math.cos(ry)), side = _fl.side.set(fwd.z, 0, -fwd.x); // (side: the left)
    const ph0 = 2 * Math.PI * A.rate * this._cyc.t + Math.PI / 2;
    const reach = on ? smooth(A.land, 0, this._cyc.land) : 1; // (coming round to land)
    this.model.updateMatrixWorld(true);
    // The legs: each foot round a circle beside the hip, the two half a turn apart.
    const L = A.leg, P = AIR_LEGS;
    for (const [sd, U, K, F] of [[1, B.LeftUpLeg, B.LeftLeg, B.LeftFoot], [-1, B.RightUpLeg, B.RightLeg, B.RightFoot]]) {
      if (!U || !K || !F) continue;
      const hip = U.getWorldPosition(_fl.hip), knee = K.getWorldPosition(_fl.knee), foot = F.getWorldPosition(_fl.foot);
      const len = hip.distanceTo(knee) + knee.distanceTo(foot);
      const ph = ph0 + (sd > 0 ? 0 : Math.PI);
      const t = _fl.t.copy(hip).addScaledVector(side, sd * (L.wide - 0.08))
        .addScaledVector(fwd, len * (L.fwd + L.rf * Math.sin(ph))).addScaledVector(up, len * (-L.down + L.ru * Math.cos(ph)));
      if (reach > 0) {
        const r = _fl.a.copy(hip).addScaledVector(fwd, P.split * sd + P.ahead).addScaledVector(side, sd * (P.wide - 0.08));
        r.y -= len * P.reach;
        t.lerp(r, reach);
      }
      const pole = _fl.pole.copy(fwd).addScaledVector(up, 0.3).normalize();
      this._armIK(U, K, F, t, pole, w, CLIMB_REACH, CLIMB_FOLD);
    }
    // The arms (hands free): the windmill (AIR_CYCLE.arm); with a gun in the hands they keep it.
    if (!this.armed || this.rifleGone) this._airArms(on, w, reach, fwd, side, up, dt);
    return true;
  }
  // The arms in the running jump's swing (AIR_CYCLE.arm; see there).
  _airArms(on, w, reach, fwd, side, up, dt) {
    const R = AIR_CYCLE.arm, B = this.bones, A = AIR_CYCLE, c = this._cyc;
    if (on) c.p = Math.min(1, c.t / Math.max(0.05, c.t + c.land));
    const p = c.p ?? 1;
    // A key's value at p, smoothly (Catmull-Rom through the keys, held at the ends).
    const at = (K, k) => {
      let i = 0;
      while (i < K.length - 2 && K[i + 1][0] <= p) i++;
      const u = Math.min(1, Math.max(0, (p - K[i][0]) / (K[i + 1][0] - K[i][0])));
      const v = (j) => K[Math.min(K.length - 1, Math.max(0, j))][k];
      const p0 = v(i - 1), p1 = v(i), p2 = v(i + 1), p3 = v(i + 2);
      return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
    };
    const aw = (on ? 1 : Math.min(1, w / A.w)) * R.w, ease = on ? smooth(0, R.ease, c.t) : 1;
    const arms = [[1, 'Left', R.lead], [-1, 'Right', R.trail]].map(([sd, nm, K]) => ({ sd, nm, th: at(K, 1) * DEG, out: at(K, 2) * DEG, inside: at(K, 3), fist: at(K, 4) }));
    // The chest turned with the arms: the shoulder of the arm further forward forward too.
    const twist = -R.twist * DEG * Math.max(-1, Math.min(1, (arms[0].th - arms[1].th) / Math.PI)) * aw;
    for (const nm of ['Spine1', 'Spine2']) if (B[nm] && twist) rotateWorld(B[nm], _ac.q.setFromAxisAngle(up, twist * 0.5));
    this.model.updateMatrixWorld(true);
    for (const a of arms) {
      const S = B[a.nm + 'Arm'], E = B[a.nm + 'ForeArm'], H = B[a.nm + 'Hand'];
      if (!S || !E || !H) continue;
      // The shoulder up as the arm goes overhead.
      const shrug = R.shrug * DEG * Math.max(0, -Math.cos(a.th)) * aw;
      const clav = S.parent;
      if (clav && clav !== B.Spine2 && shrug > 1e-4) rotateWorld(clav, _ac.q.setFromAxisAngle(fwd, a.sd * shrug));
      const sh = S.getWorldPosition(_ac.sh), el = E.getWorldPosition(_ac.e), hd = H.getWorldPosition(_ac.h);
      const upper = sh.distanceTo(el), fore = el.distanceTo(hd);
      let th = a.th, inside = a.inside, out = a.out;
      if (ease < 1) { // (from the jump's own arms: their angle at the shoulder and the elbow)
        const u = _ac.v.subVectors(el, sh), fa = _ac.f.subVectors(hd, el);
        th += (Math.atan2(u.dot(fwd), -u.dot(up)) - th) * (1 - ease);
        inside += (180 - u.angleTo(fa) / DEG - inside) * (1 - ease);
        out *= ease;
      }
      // The upper arm: forward by th (from straight down), then out to the side by `out`.
      const d = _ac.d.copy(fwd).multiplyScalar(Math.sin(th)).addScaledVector(up, -Math.cos(th)).multiplyScalar(Math.cos(out)).addScaledVector(side, a.sd * Math.sin(out)).normalize();
      // The forearm turned on from it, forward of it (the way the elbow bends), by 180 less the inside angle.
      const b = _ac.b.copy(fwd).multiplyScalar(Math.cos(th)).addScaledVector(up, Math.sin(th));
      b.addScaledVector(d, -b.dot(d));
      if (b.lengthSq() < 1e-6) b.copy(fwd);
      b.normalize();
      const f = Math.PI - inside * DEG;
      const t = _ac.t.copy(sh).addScaledVector(d, upper).addScaledVector(d, fore * Math.cos(f)).addScaledVector(b, fore * Math.sin(f));
      const pole = _ac.p.copy(b).negate().addScaledVector(side, a.sd * 0.2).normalize(); // (the elbow out behind the bend)
      this._armIK(S, E, H, t, pole, aw, CLIMB_REACH, CLIMB_FOLD);
      // The hand trailing the way it goes (a little, more the quicker).
      const prev = (this._armPrev ??= {})[a.nm];
      if (prev && dt > 0 && R.lag) {
        const v = _ac.v.subVectors(t, prev), sp = v.length() / dt;
        if (sp > 0.05) {
          const fing = _ac.f.subVectors(H.getWorldPosition(_ac.h), E.getWorldPosition(_ac.e)).normalize();
          const ax = _ac.ax.crossVectors(fing, v.normalize().negate());
          if (ax.lengthSq() > 1e-6) rotateWorld(H, _ac.q.setFromAxisAngle(ax.normalize(), Math.min(1, sp / 6) * R.lag * DEG * aw));
        }
      }
      (this._armPrev[a.nm] ??= new THREE.Vector3()).copy(t);
      this._curlHand(a.nm, a.fist, aw);
    }
  }
  // The back hitting high cover at a sprint (the controller's _arriveCover; k: 0..1, how hard).
  coverHit(k = 1) { this._hitV = (this._hitV ?? 0) + 6 * k; this._slapT = COVER_POSE.slap; }
  // Running low into cover, the knee slide, the hit on the wall (COVER_POSE): the hips down and the spine leaning,
  // before the legs' own fixes and the foot IK (which keeps the feet on the ground under it).
  _coverBody(dt) {
    const B = this.bones, hips = B.Hips, P = COVER_POSE;
    if (!hips) return;
    if (this._lrAt && hips.position.equals(this._lrAt)) hips.position.sub(this._lrBy); // (last frame's, if no clip set the hips since)
    this._lrAt = null;
    this._lowRun = damp(this._lowRun ?? 0, this.lowRunTarget ?? 0, 9, dt);
    this._slideW = damp(this._slideW ?? 0, this.slideTarget ?? 0, (this.slideTarget ?? 0) > (this._slideW ?? 0) ? 18 : 7, dt);
    // (the hit: a spring kicked by coverHit)
    if (this._hitV || this._hitX) {
      this._hitX = this._hitX ?? 0;
      this._hitV += (-P.hitK * this._hitX - P.hitDamp * this._hitV) * dt;
      this._hitX += this._hitV * dt;
      if (Math.abs(this._hitX) < 1e-4 && Math.abs(this._hitV) < 1e-3) this._hitX = this._hitV = 0;
    }
    const low = this._lowRun, sl = this._slideW, hit = Math.max(0, this._hitX ?? 0);
    if (low < 0.01 && sl < 0.01 && hit < 1e-3) return;
    if (this.prone || this.rollPose || this.climbPose) return;
    this.model.updateMatrixWorld(true);
    const drop = P.drop * low * (1 - sl) + P.slideDrop * sl + P.hitDrop * Math.min(1, hit * 4);
    const before = _cv.a.copy(hips.position), h = hips.getWorldPosition(_cv.h);
    h.y -= drop;
    hips.parent.worldToLocal(h);
    hips.position.copy(h);
    this._lrBy = (this._lrBy ?? new THREE.Vector3()).subVectors(h, before);
    this._lrAt = (this._lrAt0 ??= new THREE.Vector3()).copy(h);
    const ry = this.root.rotation.y, side = _cv.side.set(Math.cos(ry), 0, -Math.sin(ry)); // (about it, + leans forward)
    const lean = (P.lean * low * (1 - sl) - P.slideBack * sl - P.hitBack * Math.min(1, hit * 4)) * DEG;
    if (Math.abs(lean) > 1e-4) for (const [n, share] of SPINE_SHARE) if (B[n]) rotateWorld(B[n], _q1.setFromAxisAngle(side, lean * share));
  }
  // The legs in the knee slide, the hand on the wall, the glance across during a dash: last, on the body as the clip,
  // the foot IK and the aim left it.
  _coverLimbs(dt) {
    const B = this.bones, P = COVER_POSE, root = this.root.position;
    const ry = this.root.rotation.y, f = _cv.f.set(Math.sin(ry), 0, Math.cos(ry)), right = _cv.r.set(-Math.cos(ry), 0, Math.sin(ry));
    const sl = this._slideW ?? 0;
    if (sl > 0.02 && !this.prone && !this.climbPose) {
      this.model.updateMatrixWorld(true);
      const up = _cv.up.set(0, 1, 0);
      // (the right leg out ahead, nearly straight, the heel skimming the ground; the left knee down under the body)
      const t = _cv.t.copy(root).addScaledVector(f, P.legOut).addScaledVector(right, 0.1).setY(root.y + 0.07);
      this._armIK(B.RightUpLeg, B.RightLeg, B.RightFoot, t, _cv.pole.copy(up).addScaledVector(f, 0.4).normalize(), sl, CLIMB_REACH, CLIMB_FOLD);
      const k = _cv.t.copy(root).addScaledVector(f, -P.kneeBack).addScaledVector(right, -0.1).setY(root.y + 0.12);
      this._armIK(B.LeftUpLeg, B.LeftLeg, B.LeftFoot, k, _cv.pole.copy(f).addScaledVector(up, -0.6).normalize(), sl, CLIMB_REACH, CLIMB_FOLD);
    }
    // A hand on the wall: put there standing still at it with the hands free, or slapped on it by the hit.
    const W = this.coverWall;
    this._slapT = Math.max(0, (this._slapT ?? 0) - dt);
    // (high cover only: crouched at a low wall, the hand up on its top raised the arm over the shoulder; it hangs
    // down beside the body like the other one)
    const want = W && W.high && ((W.still && W.free) || (this._slapT > 0 && W.free)) ? 1 : 0;
    this._plantW = damp(this._plantW ?? 0, want, this._slapT > 0 ? 30 : P.plantRate, dt);
    if (W) this._plantLast = W;
    const L = this._plantLast;
    if (this._plantW > 0.01 && L && !this.prone && !this.climbPose) {
      this.model.updateMatrixWorld(true);
      // (body facing out of the wall: tangentOf(n) is the body's left; side +1 that way)
      const tx = L.n.z * L.side, tz = -L.n.x * L.side, left = L.side > 0;
      const t = _cv.t.set(root.x - L.n.x * 0.22 + tx * P.palmOut, L.high ? root.y + P.palm : L.top + 0.03, root.z - L.n.z * 0.22 + tz * P.palmOut);
      if (!L.high) { t.x -= L.n.x * 0.06; t.z -= L.n.z * 0.06; }
      const pole = _cv.pole.set(tx - L.n.x * 0.3, -0.7, tz - L.n.z * 0.3).normalize();
      if (left) this._armIK(B.LeftArm, B.LeftForeArm, B.LeftHand, t, pole, this._plantW, CLIMB_REACH, CLIMB_FOLD);
      else this._armIK(B.RightArm, B.RightForeArm, B.RightHand, t, pole, this._plantW, CLIMB_REACH, CLIMB_FOLD);
    }
    // A glance across, the way the shots would come from, running between covers.
    this._glanceW = damp(this._glanceW ?? 0, this.glanceDir ? 1 : 0, 6, dt);
    if (this.glanceDir) (this._glanceAt ??= new THREE.Vector3()).copy(this.glanceDir);
    if (this._glanceW > 0.02 && this._glanceAt && this.bones.Head) { this.model.updateMatrixWorld(true); this._lookHead(this._glanceAt, 0.75 * this._glanceW); }
  }
  // Facing straight (STRAIGHT): the standing idle and the walk hold the shoulders turned ~27° to the right of the
  // way the body faces and goes, the run doesn't, so the body swung round each time it went from one to the other.
  // On its feet and not aiming or shooting (the aim layer blades them for the gun then), the shoulders' turn off the body's way (averaged over `avg` s, so the stride's own
  // swing stays) is twisted back out along the spine: chest and head straight ahead, standing, walking or running.
  _straight(dt) {
    const B = this.bones, S = STRAIGHT, n = this.currentName ?? '';
    const on = (this._bodyFree ?? 0) > 0.5 && S.clips.test(n) && !this.trigger && !this.prone && !this.rollPose && !this.climbPose && !this.coverWall;
    this._strW = damp(this._strW ?? 0, on ? 1 : 0, S.ease, dt);
    if (!B.LeftArm || !B.RightArm) return;
    const ry = this.root.rotation.y, a = B.LeftArm.getWorldPosition(_v1), b = B.RightArm.getWorldPosition(_v2);
    const dx = a.x - b.x, dz = a.z - b.z, lx = dx * Math.cos(ry) - dz * Math.sin(ry), lz = dx * Math.sin(ry) + dz * Math.cos(ry);
    const twist = Math.atan2(-lz, lx);
    this._strAvg = this._strAvg === undefined ? twist : this._strAvg + (twist - this._strAvg) * (1 - Math.exp(-dt / S.avg));
    const back = THREE.MathUtils.clamp(-this._strAvg, -S.most, S.most) * this._strW;
    if (Math.abs(back) < 1e-3) return;
    for (const [nm, share] of SPINE_SHARE) if (B[nm]) rotateWorld(B[nm], _q1.setFromAxisAngle(this._turnAxis(B[nm]), back * share));
    // (the head had already looked where it looks: the neck turned back as much, so it still does)
    const nk = B.Neck ?? B.Head;
    if (nk) rotateWorld(nk, _q1.setFromAxisAngle(UP, -back));
    this.model.updateMatrixWorld(true);
  }
  _updateLand() {
    const B = this.bones, hips = B.Hips;
    if (!hips) return;
    // (the drop put on last frame comes off first, if no clip has set the hips since)
    if (this._dipAt && hips.position.equals(this._dipAt)) hips.position.sub(this._dipBy);
    this._dipAt = null;
    const lp = this._lp, le = lp ? this._lpE ?? 0 : 0; // (from a height: LAND_POSE)
    const dip = Math.max(lp ? lp.depth * le : 0, Math.min(LAND.max * (1 + LAND.deeper * (this._heavy ?? 0)), Math.max(0, -this._land) * LAND.depth) * (this._landMoving ? LAND.moving : 1));
    if (dip < 0.004 || this.prone || this.rollPose || this.climbPose || (this._fallW ?? 0) > 0.05) return;
    this.model.updateMatrixWorld(true);
    const feet = [B.LeftFoot, B.RightFoot].map((f, i) => f?.getWorldPosition(_ld.feet[i]));
    if (lp && lp.t < 0.22) { // (just down: the feet on the ground, whatever the clip blending in has them doing)
      const k = 1 - smooth(0.1, 0.22, lp.t), gy = this.root.position.y + 0.11;
      for (const f of feet) if (f && f.y > gy) f.y += (gy - f.y) * k;
    }
    if (lp && !lp.moving && le > 0) { // (standing: one foot a little ahead of the other)
      const ry0 = this.root.rotation.y, st = LAND_POSE.stagger * le * lp.side;
      feet[0]?.add(_ld.a.set(Math.sin(ry0) * st, 0, Math.cos(ry0) * st)); feet[1]?.sub(_ld.a);
    }
    const before = _ld.a.copy(hips.position), h = hips.getWorldPosition(_ld.h);
    h.y -= dip;
    hips.parent.worldToLocal(h);
    hips.position.copy(h);
    this._dipBy = (this._dipBy ?? new THREE.Vector3()).subVectors(h, before);
    this._dipAt = (this._dipAt0 ??= new THREE.Vector3()).copy(h);
    hips.updateMatrixWorld(true);
    const ry = this.root.rotation.y, pole = _ld.pole.set(Math.sin(ry), 0.15, Math.cos(ry)).normalize(); // (knees forward)
    if (feet[0]) this._armIK(B.LeftUpLeg, B.LeftLeg, B.LeftFoot, feet[0], pole, 1, CLIMB_REACH, CLIMB_FOLD);
    if (feet[1]) this._armIK(B.RightUpLeg, B.RightLeg, B.RightFoot, feet[1], pole, 1, CLIMB_REACH, CLIMB_FOLD);
  }
  _armIK(A, B, C, target, pole, w, maxReach = REACH, fold = ELBOW_MIN) {
    if (!A || !B || !C || w < 0.005) return;
    // (every frame for every arm: no new objects, the scratch ones in _ik)
    const K = _ik, qa = K.qa.copy(A.quaternion), qb = K.qb.copy(B.quaternion);
    const a = A.getWorldPosition(K.a), b = B.getWorldPosition(K.b), c = C.getWorldPosition(K.c);
    const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
    const dir = K.dir.subVectors(target, a);
    const d = THREE.MathUtils.clamp(dir.length(), Math.sqrt(l1 * l1 + l2 * l2 - 2 * l1 * l2 * Math.cos(fold)), (l1 + l2) * maxReach);
    dir.normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const pd = K.pd.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
    const elbow = K.elbow.copy(a).addScaledVector(dir, x).addScaledVector(pd, h);
    rotateWorld(A, _q1.setFromUnitVectors(K.u.subVectors(b, a).normalize(), K.v.subVectors(elbow, a).normalize()));
    B.getWorldPosition(b);
    C.getWorldPosition(c);
    const reach = K.reach.copy(a).addScaledVector(dir, d);
    rotateWorld(B, _q1.setFromUnitVectors(K.u.subVectors(c, b).normalize(), reach.sub(b).normalize()));
    if (w < 1) {
      A.quaternion.copy(qa.slerp(A.quaternion, w));
      B.quaternion.copy(qb.slerp(B.quaternion, w));
      A.updateMatrixWorld(true);
    }
  }

  // A real forearm turns along its length with the hand (the two bones roll over each other), so a
  // turned wrist doesn't wring the skin at one spot. The skeleton has no twist bones: half of each
  // hand's turn about the forearm's axis is handed to the forearm instead (the hand ends up exactly
  // where it was), so the skin twists from the elbow to the wrist.
  _spreadTwist() {
    for (const t of this._twist) {
      // The hand's turn from its rest, about the forearm's axis (seen from the hand's rest frame).
      const d = _q1.copy(t.rest).invert().multiply(t.h.quaternion);
      const a = _v3.copy(t.axis).applyQuaternion(_q2.copy(t.rest).invert());
      const p = d.x * a.x + d.y * a.y + d.z * a.z;
      if (Math.hypot(p, d.w) < 1e-4) continue;
      const half = Math.atan2(p, d.w); // half the twist angle
      const total = half * 2;
      let fore = total * TWIST_SHARE;
      if (Math.abs(total - fore) > TWIST_WRIST) fore = total - Math.sign(total) * TWIST_WRIST;
      _q3.setFromAxisAngle(t.axis, fore);
      t.f.quaternion.multiply(_q3);
      t.h.quaternion.premultiply(_q3.invert());
    }
    if (this._twist.length) this.model.updateMatrixWorld(true);
  }

  // The rifle dropped on the ground (hands empty, like with it on the back), or given back
  // straight into the hands.
  setRifleCarried(on) {
    if (this._band || this._hol) return false;
    if (!on) {
      if (this.rifleHand === 'right') { this.model.updateMatrixWorld(true); this.bones.Spine2.attach(this.rifle); this.rifleHand = 'holster'; }
      if (this.rifleHand !== 'holster') return false;
      this.rifle.visible = false;
      this.rifleGone = true;
    } else {
      if (!this.rifleGone) return false;
      this.rifleGone = false;
      this.rifle.visible = true;
      this.drawNow();
    }
    return true;
  }
  _attachRifle(gun) {
    const model = this.model;
    const { RightHand: handR, LeftHand: handL, RightHandMiddle1: fingersR, LeftHandMiddle1: fingersL } = this.bones;
    const rifle = (this.rifle = gun ? gun.clone() : buildRifle());
    rifle.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.muzzle = rifle.getObjectByName('muzzle');
    if (!handR || !handL) return;

    // Reference pose: firing (rifle shouldered).
    const ref = this.actions.firing_rifle ? 'firing_rifle' : 'idle';
    this.play(ref, { fade: 0, restart: true });
    this.mixer.update(0.3);
    model.updateMatrixWorld(true);
    const pR = handR.getWorldPosition(new THREE.Vector3());
    const pL = handL.getWorldPosition(new THREE.Vector3());
    const hs0 = handR.getWorldScale(new THREE.Vector3()).x;
    const grip = this.gunFit?.palm ? handR.localToWorld(new THREE.Vector3(...this.gunFit.palm).divideScalar(hs0)) // (in the palm: gunFit)
      : fingersR ? pR.clone().lerp(fingersR.getWorldPosition(new THREE.Vector3()), 0.5) : pR.clone();

    const fwd = new THREE.Vector3(Math.sin(RIFLE_YAW), 0, Math.cos(RIFLE_YAW));
    const side = new THREE.Vector3().crossVectors(UP, fwd);
    const qWorld = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, UP, fwd));

    rifle.scale.setScalar(this.gunScale / hs0);
    rifle.quaternion.copy(handR.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(qWorld));
    rifle.position.copy(handR.worldToLocal(grip.clone().addScaledVector(UP, -0.03)));
    handR.add(rifle);
    rifle.updateMatrixWorld(true);
    this.handR = handR;
    this.handL = handL;
    this._rifleHome = { pos: rifle.position.clone(), quat: rifle.quaternion.clone() };
    this.rifleHand = 'right';

    // Left hand grip: turn the reference hand by the same amount the rifle
    // was turned away from the old hand-to-hand line, then remember it
    // relative to the rifle.
    const oldDir = pL.clone().sub(grip).setY(0).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(oldDir, new THREE.Vector3(fwd.x, 0, fwd.z).normalize());
    const handQ = turn.multiply(handL.getWorldQuaternion(new THREE.Quaternion()));
    const rq = rifle.getWorldQuaternion(new THREE.Quaternion());
    const palmW = fingersL ? fingersL.getWorldPosition(new THREE.Vector3()).lerp(pL, 0.45).sub(pL) : new THREE.Vector3();
    const handQinv = handL.getWorldQuaternion(new THREE.Quaternion()).invert();
    const point = rifle.getObjectByName('gripL') ? rifle.getObjectByName('gripL').position.clone() : FRONT_GRIP.clone();
    this._leftGrip = {
      rel: rq.clone().invert().multiply(handQ), // hand rotation relative to the rifle
      palm: palmW.applyQuaternion(handQinv), // wrist -> palm, in hand space (world scale)
      point,
    };
    rifle.userData.gun = gun?.name || 'tommy';
    rifle.userData.gripL = point.clone();

    this.play('idle', { fade: 0, restart: true });
    this.mixer.update(0);

    // Muzzle flash (hidden until firing).
    this.flash = createMuzzleFlash();
    this.flashLight = this.sharedFlash ? null : new THREE.PointLight(0xffc27a, 0, 7, 1.5);
    this.muzzle.add(this.flash.group); // (the light goes into the scene: update)
    this.flashTime = 0;
  }
}
