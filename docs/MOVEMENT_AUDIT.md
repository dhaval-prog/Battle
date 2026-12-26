# Movement and animation: audit and results

This covers the movement work done on one playable character (the hero), whose controller and layers every other body also runs.

The audit that started it is in the appendix. Its line numbers are from before the changes.

## Summary

| Priority | Before | Now |
|---|---|---|
| 1. Directional movement | Speed set instantly from the stick; no weight shift; posture removed 75% of the sideways tilt | Velocity with acceleration, braking and turn limits. Strafes lean, shift and open the hips; backing up twists the hips and shoulders; the legs follow the real velocity |
| 2. Armed vs unarmed | Unarmed clips only for the forward run and sprint; other gaits hung the arms still | Arms swing against the legs from the feet's real positions, and the chest comes upright on the rifle clips. With a gun, the arms stay on it |
| 3. Dash and momentum | No dash; instant stop; no stumble or fall | Dash (9.3 m/s burst). Braking takes time. Stumble tiers for a reversal, a wall hit and a hard landing. Knockdown, then lying, then getting up |
| 4. Jump and landing | Instant take-off; jump_down unused; landing scaled by height only | A 0.06 s push from jump_up's crouch. Standing landings play jump_down at a rate set by impact speed. Moving landings carry the upper body on and use the impact speed |
| 5. Feet | Feet locked only below 2.2 m/s; up to 1.5 m/s slide on the sprint | Feet lock at every pace and while braking. Slide in contact is 0.00–0.12 m/s |

## Deliverables

### Audited animations
All clips in the soldier's set were classified A–E (see appendix §3). These were found unused:
- jump_down;
- the forward-diagonal clips;
- the sprint side and back clips;
- death_from_right and the headshot deaths;
- window_vault;
- rope_swing.

### Broken or weak (fixed)
- **Foot slide at speed:** contact was found by height, and feet locked only below 2.2 m/s. Now the step phase comes from the clip foot's own ground speed, and feet lock at all speeds and while braking (`FOOT_LOCK`).
- **Instant start, stop and turn** (kinematic): fixed by `_drive` and `MOVE_DYN`.
- **No air momentum:** the speed is kept in the air, and the stick only nudges at 5 m/s².
- **Strafe tilt removed by posture:** it is now kept in proportion to sideways speed.
- **Rifle hunch with empty hands** on walk, strafe and backpedal: the chest is brought upright (`BODY_DYN.unarmed`).

### Now used
- `jump_down` for standing landings.
- `jump_up` from its crouch for the take-off.
- `death_from_right`, plus `death_from_left` (its mirror image).
- `death_from_front_headshot`, `death_from_back_headshot`, `death_crouching_headshot_front`.
- `crouch_to_prone` (sped up) for the knockdown fall, and `prone_up` to get up.

### Still missing (not done here)
- **A `stairs_down` clip.** Still none (no source mocap). Done since: going down, each planted foot is put on a tread's middle (`_onTread`, `STAIR_FEET`: feet across a step edge 46% → 0% walking, 33% → 0% running on BLDG 2's flight) and the body sits back, knees giving, head down (`BODY_DYN.stairs`).
- **Ledges above 0.7 m:** done since. The catch, hang, shimmy and climb-up were rebuilt slow and weighted from the old hang clips (`HANG`, `LEDGE` in `controller.js`): about 2.9 s from catch to standing, the arms giving under a falling catch, the legs swinging in, a pull slow off the hang. The fast wall-climb clip and the roll over the top stay out. `window_vault` stays unused at the owner's request; `rope_swing` is still unused.
- **A single centralised state machine object: stage one done.** `src/player/bodyState.js` works out one state for the body from the controller's fields (`stateOf`, in a fixed order), plus what holds it up (`supportOf`: ground, air, lying), and holds the one table of where each busy move may start (`ENTER`: dash, roll, slide, knockdown, stumble, prone, jump push). The start functions ask it (`can`) instead of keeping their own flag lists. `BodyState` follows it frame to frame (time in state, the one before, a hook on each change; `Character.bodyState`). `tests/bodyState.test.mjs` runs every consistent mix of the fields through the old checks and the table: they agree, bar three mixes `update()` never reaches. Still to do: moving the moves' own entry and exit code into it; cover, climbs and prone keep their logic.
- **Grapple / rope:** the grappling rope was removed at the owner's request (PR #259), so there's no swing to join to the body layers. The ascender now hands its speed to the body: let go riding, the body keeps the cable's speed and the swing's and falls into the normal landing (roll, stumble, knockdown); off at the top with the stick held it walks on, the knees taking the step; the swing meets the wall in front, bouncing off it with a jolt (`ASC_OUT`, `tests/ascend.test.mjs`). No cables are on any map now (`ASCENDERS` in `main.js` is empty), so this is ready for when one is placed. `rope_swing` stays unused: it is a 4.6 m swing-across with its own travel, which only fits a rope swing.

### Physics added
| Constant (`src/player/controller.js`) | Values |
|---|---|
| `MOVE_DYN` | accel walk 9, run 13, sprint 11, crouch 9 m/s²; brake 20; turn 24; air 5; coast from 0.9 m/s; pivot when cos < 0.1 above 2.2 m/s |
| `DASH` | 9.3 m/s; push 0.16 s; 0.45 s long; cooldown 0.9 s. Under the server's 10.5 + 1.5 m/s cap |
| `STUMBLE` | reversal: step at 6.2, stumble at 8.4. Wall: step 4.4, stumble 7.6, knock 8.8. Landing: 5.5 m/s. Blast: 5 m/s knocks down |
| `JUMP_WIND`, `JUMP_UP`, `JUMP_DOWN` | the push before a jump, and the landing clip's timing |

The body springs are in `src/player/bodyDyn.js` (`BODY_DYN`):
- the lean (pitch and roll) and the knee drop;
- the dash gather and lean;
- stumble kicks and arms out for balance;
- strafe lean, hip shift and hip yaw;
- the braking sink;
- the jump push;
- the landing carry;
- the upright chest with empty hands.

### State handling
`PlayerController.update` is a priority chain:

dead > sky > dodge > slide > scripted move > **fall/knockdown** > cover > prone > jump (with its **wind-up**) > reload, grenade, melee > movement (**`_drive`**) > vertical > animation.

New states fit into that chain without reordering anything:
- `_dash`, `_stumble` (step, stumble or knock tier, with control scaling);
- `_fall` (busy `'fall'` → `'down'` → get up);
- `_wind` (the jump push);
- `_landClip` (the standing landing).

A rewrite into one state-machine object in one go was not done: it would touch every working mechanic (cover, rope, vault, prone, online clip replay). It is being done in stages instead: stage one (`bodyState.js`, above) names the state and owns the transition table, with the old behaviour checked by test.

### Armed and unarmed
Unarmed:
- `run_empty` and the ARMS_RUN free arms for the run and sprint;
- elsewhere, the rifle clips with the arms IK-hung (`_hangArms`), which now swing from the feet;
- the chest held upright;
- arms out for balance in a stumble.

Armed: the gun layers are unchanged (grip IK, sway, recoil). The lean, twist and knee layers apply to both.

### Files modified
- `src/player/controller.js`: velocity model, dash, stumble, knockdown, coast and pivot leg choice, the pace sync, jump wind-up, landing clips, `deathClip`.
- `src/player/bodyDyn.js` (new): the body springs and layers.
- `src/player/character.js`: the layer passes, `FOOT_LOCK` at every pace, the arm swing, and the allocation-free arm IK and `rotateWorld`.
- `src/player/runStyle.js`: the backpedal twist; no allocations.
- `src/player/action.js`: no allocation in `rotateWorld`.
- `src/player/spine.js`: strafe tilt kept.
- `src/ai/enemy.js`, `src/main.js`: directional deaths; the mirrored `death_from_left`; Dash input (key, double-tap Sprint, Roll-button flick).
- `src/net/remote.js`: online players' movement drives the same body layers.
- `src/ui/keybinds.js`: the Dash binding.
- `tests/movement.test.mjs` (new), `README.md` (Movement section).

### Performance
- **Allocations removed** from the hot path: `_armIK` (11 objects per arm per frame), `rotateWorld` in three files (one per bone turn), and two in `runStyle`.
- **New per-frame work** for a full-detail body: a few spring updates and about 6–10 bone turns. That is smaller than the allocations removed.
- **Lite (far-away) soldiers** skip all the new layers and foot IK, as before. Mobile budgets are unchanged.

### Test results
Unit tests:
- `npm test`: 144 pass, including the new `tests/movement.test.mjs`:
  - start ramp and braking time;
  - air momentum;
  - reversal stumble;
  - wall stagger, stumble and knockdown by speed;
  - dash under the server cap;
  - death clip direction for front, back, both sides and head hits.
- Server tests: 31 pass. `vite build`: OK.

In-game (headless browser, batched steps):

| Case | Result |
|---|---|
| Braking from a run | 20 m/s²; the legs step run → walk → idle |
| Dash | 9.3 m/s for 0.16 s, 4.68 m covered; a side dash rolls 0.16 rad into it |
| Dash, then pulling back | stumble, legs on momentum |
| Jump | keeps 3.36 m/s with the stick released |
| Blast | fall → down → prone_up → idle |
| Strafe | roll ±0.087 rad, hips shift ±2.6 cm |
| Standing jump | jump_up crouch on the ground, then jump_down on landing (hips 0.81 m at the bottom) |
| Running landing | pitch forward 0.03, knee drop 1.1 cm |
| Unarmed walk spine lean | 12° (23° before) |
| Page errors | none |

Foot slide while in contact (m/s). The "Before" figures come from a run with the old settings; walking was not measured then.

| Case | Before | Now |
|---|---|---|
| idle | 0 | 0.000 |
| walk forward / right / left / back | – | 0.031 / 0.048 / 0.073 / 0.054 |
| run forward | 0.19 | 0.034 |
| run right | 0.38 | 0.009 |
| run back | 0.22 | 0.003 |
| forward diagonal | – | 0.027 |
| back diagonal | 0.32 | 0.006 |
| sprint | 1.52 | 0.119 |
| stop from a run | 0.45 | 0.117 |

## Appendix: Phase 1 audit


All paths are relative to the repository root. "Unverified" means I read the code but did not run the game.

### 1. Architecture

**There is no formal state machine.** Movement "state" is a priority chain of if-blocks inside `PlayerController.update(dt, camYaw)` (src/player/controller.js:910-1381):
- Order of the chain: dead (925) > sky (951) > dodge/roll (953-954) > slide (956) > scripted move (vault, ascend, zip; 957) > cover > prone > jump trigger (1011-1033) > reload, grenade, melee > movement (1082-1207) > vertical (1209-1291) > shooting (1294) > posture targets (1312-1347) > animation (1349-1380).
- The legs' clip comes from a pure function, `locomotionClip()` (src/player/locomotion.js:87-133), called at controller.js:1356.
- Cover clips, the turn-step clip and the off-edge carry can override that choice (1362-1373).
- The clip is set with `c.play(clip, {fade})` (1378). One-shots use `busy` and `_oneShot` (2041).
- `this.state` is only a debug/net string (1380).

**Blending.**
- `Character.play()` (src/player/character.js:757) crossfades into a weight map `this._blend`, normalised every frame by `_applyBlend` (800).
- Gait-to-gait switches keep the step phase (775-776).
- Upper-body overlays use separate mixers: `playUpper` for reload, hit and grenade (830, `_updateUpper` 900); `ARMS_RUN` free arms (849); `GUN_OVER` gun torso over free-armed clips (879); slime gun.
- These are slerped over the leg pose. A spine counter-rotation keeps the torso at the clip's own angle.

**Per-frame pass order: `Character.update(dt)` (character.js:953).**
1. Undo last frame's hips and roll offsets (956-959). If ragdoll: `Ragdoll.update`, springs, then return (963-969).
2. `_applyBlend`, gait cadence fit (`cadenceOf`, 973-974), `mixer.update` (975).
3. `clipBoost` (976, action.js), `_coverBody` (977), `_updateArmsRun`, `_updateJumpGun`, `_updateUpper`, `_updateSlime`, `_fixLegs` (982, knees over toes), `_skyBody`, `runStyle` (984).
4. Whole-model tweaks: `model.rotation.y` stance/hipTwist (990) and `model.rotation.z` turn bank (991). Then `_rollBody` (992) and breathing (1000).
5. `readyBody` (1005): stance, tactical walk, speed lean, start/stop spring.
6. **`_footIK` (1007).**
7. `posture` (1015, spine.js:106), `steadyHead`, `shoulders` (headShoulders.js), `spine` (1022: turn twist, slope lean, landing give).
8. `_deadLayer`, `_hitLayer`, `_airLife`, `_proneLife` (1025).
9. `_aimUpperBody` and `_lookHead` (1028), hipTwist counter-twist (1035-1039), `_straight` (1041), head travel and free look, `scan`.
10. `_settle` and `_momentum` (1057), peek, `_meleePose`, `gunSway` (1067), `_applyRecoil` (1068), `_holdPistol`, `hitLimbs`.
11. `_leftHandIK` (1072), `_reloadHand`, `_gripHands`, inject, sway, holster/hang arms, carry, posing, melee arms, hair, outfit.
12. `_updateClimb`, `_updateFall` (1085, leg IK reaching down), `_landTick`, `_updateLand` (1087, hips dip plus leg IK), `_landPose`, `_airCarry`, `_wallPose`, fingers, forearm twist, `_skyLate`, face rig.
13. Spring bones last (1094-1099), then the muzzle flash.

**How physics reaches the character.** The controller does not pass velocity or acceleration.
- The character works out its own velocity from root-position deltas in `_momentum` (character.js:1999-2030, `this._mo.v` smoothed at rate 8). `_footIK` does the same for vy and ground speed (1660-1662, 1676-1678), and so does `_airLife` (1855).
- Values the controller does push: `aimTarget`, `stanceTarget`, `hipTwistTarget`, `leanTarget`, `peekTarget`, `headTravelTarget`, `trigger`, `breathRate` (1312-1347); `fallT`, `airT`, `airLand` (time to impact), `airRun`, `offEdge`, `airLean` (1020-1021, 1221, 1235-1246); `land(fell, moving)` (1269); `landPose(drop, moving, hard)` (1286); `stopKick(speed)` (1166); `rollPose`, `climbPose`, `wallSlide`, `lowRunTarget`, `slideTarget`, `armsRun`, `stillCrouch`.

**Who uses the same pipeline.**
- CPU soldiers (src/ai/enemy.js:80-82) use the same `Character` and `PlayerController` (quality 'low'). `ctl.update` runs every frame (332), but `c.update` only every `lod+1` frames with dt saved up (342).
- Online remotes (src/net/remote.js:45) replay the clip name sent over the network, through the same `Character`.

### 2. Clip inventory

Loaded in src/main.js:1418-1468. Later sets replace same-named clips; `fixLoops` (gaitFit.js:51) evens out loop ends.

- **soldier-anims.glb (54 clips, all rifle-held Mixamo):**
  - idle, idle_aiming, idle_crouching, idle_crouching_aiming, firing_rifle, hit_reaction, reloading, crouch_reload, toss_grenade.
  - jump_up, jump_loop, jump_down.
  - turn_90_left/right, crouching_turn_90_left/right.
  - 8-way walk_*, run_*, sprint_*, walk_crouching_*.
  - death_from_the_front, death_from_the_back, death_from_right, death_from_front_headshot, death_from_back_headshot, death_crouching_headshot_front.
- **rifle2.glb (60 fps replacements):** idle_aiming, firing_rifle, sprint_forward, idle_crouching, reloading, toss_grenade, jump_loop, strafe_aim_left/right, run_throw_grenade.
- **moves.glb:** walk_crouching_left/right, strafe_aim_left/right, strafe_pistol_left/right, strafe_jump_left (mirrored to _right), window_vault.
- **Others:** unarmed.glb run_empty; skydive.glb skydive, skydive_2, roll; roll.glb dive_roll; jump.glb run_jump; zip.glb rope_hang, rope_swing; stairs.glb stairs_up; prone.glb (10: crouch_to_prone, prone_idle/forward/turns/firing/reloading, throw_grenade); cover.glb (26 cover_*, some mirrored with `_m`).
- **Mirroring:** `mirrorClip` (src/player/mirrorClip.js) is used for the cover clips (main.js:1462) and for any moves.glb `_left` clip with no `_right` (1463).

**Loaded but never triggered (none of these are referenced in src):**
- jump_down.
- run/walk/sprint `forward_left`/`forward_right`: forward diagonals fold to `forward` plus hip twist (controller.js:1206).
- sprint_left/right/backward*: sprint is forward-only (locomotion.js:42).
- death_from_right and all three headshot deaths: only front/back are chosen (main.js:3145, enemy.js:272).
- window_vault, rope_swing.
- There is **no stairs_down** clip, although character.js:136,162,416 refer to one.

**Armed vs unarmed.** Every locomotion clip is a rifle clip. Unarmed variants exist only for:
- Sprint forward (`run_empty`, locomotion.js:127).
- Run forward: rifle legs plus run_empty arms overlay, `ARMS_RUN` (128, character.js:141, 849).
- Everything else unarmed (walk, back, strafe, crouch, idle) is the rifle clip with the arms overwritten by `_hangArms` / guard IK (character.js:3248-3338): arms hanging still, no swing. `clipBoost`'s arm swing (action.js:66-74) runs before `_hangArms` and is overwritten by it.
- Pistol has only `strafe_pistol_*`; otherwise it is a rifle clip plus `_holdPistol`.
- `PACE.armed = 1` (locomotion.js:61): no speed difference.

### 3. Classification

A = works; B = works, needs improvement; C = broken or wrongly triggered; D = missing; E = needs new implementation.

**Basic locomotion**
- **Idle: A.** Random phase, combat stance (action.js `READY`), foot-to-foot weight shift with pelvis tip (character.js:1757-1763), breathing, scan glances.
- **Walk: B.** Has 8-way clips, cadence fit and stride warp. Armed is fine; unarmed has static arms.
- **Run: B.** run_forward plus runStyle (heel kick, arm tuck, hip/chest twist) and clipBoost. Velocity is instant (see 4c).
- **Sprint: A/B.** Clip unchanged (keep it). Speed lean then partly taken back by `posture` (spine.js:112). Starts and stops at full speed instantly.
- **Forward: A.**
- **Backward: B.** Real clips; the run backpedals at 0.72× speed (controller.js:1190). A forward-to-back reversal changes velocity in one frame.
- **Strafe left / right: B.** Real sidestep clips (walk_/run_left/right; strafe_aim_* when walking and aiming). No added lateral weight shift; the clip's sideways tilt is partly removed by `posture`.
- **Diagonal: B.** Back diagonals use clips. Forward diagonals use the forward clip with hips twisted up to 45° and the spine counter-twisted 85% (1206, 1035-1039); dedicated clips are unused.
- **Sudden direction change: C/E.** `pickDir` switches the clip (0.2 s crossfade) while velocity flips instantly. There is no plant/pivot or decel phase. The only reactions are the visual `_momentum` lean spring and `leanTarget` bank.

**Jumping and falling**
- **Jump takeoff: B/C.** `vy = 7.6` is set on the press frame (1017) and jump_up plays as a one-shot at 1.4× while the body is already rising. There is no anticipation. jump_up's own hips motion is not flattened (only run_jump and strafe_jump are, character.js:412-414), so the lift may be doubled (unverified).
- **Airborne: B.** jump_loop is frozen at `JUMP_HOLD`. `_airLife` adds knee tuck on the rise, chest lean, head down, arms flailing in long falls. Running jump uses run_jump timed to the flight (1249). `_airCycle` pedals the limbs.
- **Falling: B.** `_updateFall` (character.js:3411) has the legs reach down, with `airLand`-based prep. Off-edge carry exists (`OFF_EDGE`). Wall slide exists.
- **Landing by height: B.**
  - Under 1 m: spring dip (`land` 1513, `_updateLand` 3624).
  - 1 m and over: `LAND_POSE` deep landing plus slow-down (`_landSlow`).
  - 2.5 m and over while moving: roll. 2.5 m and over standing: three-point landing.
  - Procedural and continuous, but scaled by height rather than impact velocity, and jump_down is unused.

**Stances and evasion**
- **Crouch: A/B.** 8-way crouch clips. Stand↔crouch is a crossfade only.
- **Prone: A/B.** Dedicated clips plus `_proneLife`.
- **Roll: A/B.** dive_roll for forward (standing/crouched); procedural side/back/prone rolls (roll.js); carries speed (`ROLL_RUN`).
- **Slide: B.** Crouch while sprinting (`_startSlide`, 835): plays idle_crouching plus procedural slide pose (`_coverBody`); speed eases 5.5 → 3.2 m/s.
- **Dash (forward/side): D.** No dash mechanic. The closest things are roll (N, double-tap, flick; main.js:1999-2312) and cover-to-cover dash.
- **Dash stop / stumble / fall from momentum: D.** Only `STOP_SKID` (1162: 0.28 s carry at 55% speed when the stick is released above 3.5 m/s) plus the `stopKick` spring. No stumble, trip or fall.

**Traversal**
- **Climbing / mantle: B for low, D above 0.7 m.** `ledge()` (558) supports vault (rise below 0.6 m) and hop-up (below `HOP_UP` 0.7 m) on a scripted arc with run legs. Higher walls are explicitly not climbable (599).
- **Hanging: D.** No ledge hang; rope_hang is used only on the ascender.
- **Grapple / rope swing: D/E.** The ascender exists (`_updateAscend`); there are no ziplines on the map and rope_swing is unused.

**Combat**
- **Aiming: A.** Iterative `_aimUpperBody` (2060), head look, strafe_aim.
- **Shooting / recoil: A.** `GUN_KICK`, `_applyRecoil`, shoulder kick, `recoilArm`.
- **Reloading: A/B.** Upper-body reloading / crouch_reload, prone_reloading, `_reloadHand` IK.
- **Weapon switching: B.** `swapGuns` and `holster` are procedural (0.4 s, `_updateHolster` 3248) with a lean; no clip, and the arm path is interpolated rather than animated.
- **Hit reactions: B.** One non-directional hit_reaction upper-body clip, plus a directional `hitKick` spring (1944) and per-limb `hitLimbs`.
- **Knockdown and get-up: D.** Blasts and melee only shove (`blastShove` 904) and stagger (input freeze). Get-up exists only from prone.
- **Death: B.** Verlet ragdoll at full detail (ragdoll.js). Lite soldiers and remotes fall back to front/back clips; right-side and headshot deaths are unused.

**Feet and hands**
- **Foot IK on slopes / stairs: B.** Per-foot ground raycast, ±0.35/0.30 m, pelvis drop up to 0.28 m, slope tilt, toes kept out of the floor. stairs_up clip plus `STAIR_RAMP`/`STAIR_PACE`; no stairs_down clip. Disabled in lite.
- **Foot sliding prevention: B.**
  - Stride warp along velocity (`_strideK`, clamped 0.7–1.32, `FOOT_SPEED` table) and `CADENCE`.
  - `FOOT_LOCK` only below 2.2 m/s; contact is detected by ankle height, not clip contact curves.
  - Lite soldiers: none of this.
- **Hand IK on weapon: A.** `_leftHandIK` (2206), handGrip/gunGrip finger grips, pistol hold.

### 4. The five priorities

**a. Directional movement**
- What exists:
  - 8-way leg clips, so feet do step sideways, with stride warp along the velocity vector.
  - Forward diagonals: hip twist plus spine counter-twist.
  - `_momentum` sideways roll from lateral acceleration (`MOMENTUM.roll`).
  - Whole-model bank from turn rate (`leanTarget`, controller.js:1345 → character.js:991). This tilts the whole model, feet included, so it is a visual offset.
  - runStyle hip/shoulder counter-twist, but only for forward run/sprint (`RUN_STYLE.clips`, runStyle.js:20).
  - readyBody `LEAN` pitches forward only, about the right axis (action.js:107).
- What is missing:
  - No pelvis lateral shift or lean into the strafe direction.
  - No hip/shoulder counter-rotation for strafe or backpedal.
  - `posture` actively removes 75% of slow sideways tilt (spine.js:113-116).

**b. Armed vs unarmed**
- See section 2. Only forward run/sprint have unarmed variants.
- There is no separate unarmed layer for walk, strafe, back, crouch or idle shoulder posture: the rifle clip's torso is kept and the arms are IK-hung, with no arm swing.
- runStyle has a `gun.drop` for sprinting armed, and `clipBoost` skips the arms when a gun is held. There is no rifle-weight effect on balance or pace (`PACE.armed = 1`).

**c. Dash and momentum**
- Ground speed is kinematic: `position += dir * SPEED[gait] * dt` (controller.js:1188-1199). There is no velocity state, acceleration or deceleration.
- Stopping: `STOP_SKID` only when the stick is released at a run or sprint, not when reversing. Visual reaction: `stopKick` / `START_STOP` spring (action.js:90-97) and `_momentum` lean.
- **In the air, horizontal motion follows the stick directly: let go mid-jump and horizontal motion stops dead.** The jump does not carry the run's velocity. Only `_fling` (slide or vault off an edge) carries momentum.
- No dash input, no stumble, no momentum fall.

**d. Jump and landing**
- Takeoff is instant (no crouch wind-up); jump_up plays after leaving the ground.
- The airborne pose is driven by `_alVy` (tuck on rise, straighten on fall) and `airLand` prep. That is continuous and good.
- Landing absorption: spring dip scaled by fall height (`land`), `LAND_POSE` tiers, roll, three-point.
- Recovery: `_landSlow` pace reduction. Landing at high horizontal speed without the roll has no forward weight carry beyond the `_momentum` spring.
- jump_down is unused.
- Overall continuity is good apart from the takeoff and the lack of horizontal momentum.

**e. Foot placement and IK**
- What exists: `_footIK` (character.js:1654-1808): ground per foot, pelvis drop and reach, two-bone IK with knee pole from the clip, slope tilt for planted feet, toes up, stride warp, stride centering (`STRIDE_EVEN`), lateral gap, `FOOT_LOCK`, idle weight shift. `_fixLegs` handles knee alignment.
- Gaps:
  - Planting is height-threshold based (`FOOT_IK.lifted` 0.14 m), not driven by clip contact phase.
  - Locking is off above 2.2 m/s, so running and strafe feet can slide whenever the warp clamp (0.7–1.32) is exceeded, e.g. strafe_aim_right is played up to 2.4× (locomotion.js:72).
  - No stairs-down clip.
  - Lite soldiers have no IK, so they float or sink on slopes.
  - IK is disabled whenever the clip name matches `jump` (1666), so takeoff and landing frames rely on `_updateLand`.

### 5. Where the physics lives

- **controller.js:**
  - Constants: `GRAVITY = 18` (25), `JUMP_SPEED = 7.6` (26).
  - Vertical: `this.vy`, `grounded`, `_peakY`, `_offY`; vertical integration at 1258-1259; landing at 1262-1290.
  - Horizontal: `_lastSpeed` / `_lastWay` (1196) and the speed calc (1188).
  - Carry: `_skid` (1224-1227, also `blastShove` knockback 904-908), `_fling` (1229).
  - Collision: `solids.push` (1200); wall pass-through ratio `_free` (1202-1203).
  - `turnRate` (1158), `_fallT`, `_airT`, `airLand` (1237, 1246), `exert`.
  - Movement constants: `SPEED` in locomotion.js:56.
- **character.js:** `_mo.v` eased velocity (2009), and local accelerations aF/aR inside `_momentum` (2010-2012, not stored); `_fik.vy`, `_fik.speed`; `_alVy`; `_land` / `_landV` / `_heavy` landing spring; `_sw.a` chest acceleration (used by gunSway).
- A new layer should get explicit `c.vel`, `c.acc`, `c.vy`, `c.grounded` from the controller instead of re-deriving them. `_mo.v` is stale for lite soldiers because `_momentum` is skipped (1057-1058), and controller.die reads it (2065).
- Ragdoll: src/player/ragdoll.js, Verlet with `Character.groundAt` / `wallRay`.

### 6. Performance

**What lite skips** (soldierlod.js `DETAIL`: lite beyond 13 m or out of view; animated every 2nd frame beyond 13 m, every 3rd beyond 22 m, every 4th out of view):
- All of: clipBoost, `_fixLegs`, runStyle, breathing, readyBody, `_footIK`, posture/spine/headShoulders, dead/hit/air/prone layers, `_straight`, `_settle`, `_momentum`, gunSway, hand grips, hair, springs, finger life, forearm twist, rig.
- Ragdoll is disabled in lite (1918).
- Still run in lite: the aim, `_leftHandIK`, holster/hang arms, `_updateFall`, `_updateLand`, `_updateClimb`.

**Hot-path costs:**
- About 92 `updateMatrixWorld(true)` call sites in character.js, plus calls inside every module's `rotateWorld`. Many full-model matrix passes per frame per full-detail soldier: the main CPU cost.
- Per-frame allocations:
  - `_armIK` allocates about 8 Vector3/Quaternion objects per call (3654-3660); it is called for 2-4 limbs per frame.
  - `rotateWorld` in action.js and runStyle.js does `_q2.clone()` on every call.
  - readyBody: `new THREE.Vector3()` per frame.
  - posture (spine.js:108-123): 5 new Vector3.
  - `_footIK`: `hipsW.clone()`, `hips.position.clone()`, `pole.clone()`.
  - Array literals in loops (`for (const [n, s] of [[...]])`) in `_hitLayer`, `_momentum`, `_airCarry` and others.
- `_footIK` does 3 ground queries per foot plus toe probes per frame.

### 7. Top 10 gaps, ranked, with hooks

1. **No velocity/acceleration model (instant start, stop and turn).** Add `this.vel` (x,z) with per-gait acceleration, braking and turn-rate limits; integrate in the movement block (controller.js:1169-1207). Fold `_skid` into it. Export `c.vel` / `c.acc`.
2. **No horizontal momentum in the air.** In the `!grounded` branch (1233) keep `vel` from takeoff with limited air control instead of stick-driven position. It feeds the landing too (slide/roll by horizontal speed at 1283).
3. **No stumble, trip or fall from momentum.**
   - New controller state (`busy='stumble'`) triggered by: braking or reversal above a threshold (next to 1162), a high-speed wall impact (`_free` drop, 1202), a hard landing at speed without a roll (1285), or `blastShove`.
   - Character layer: a step-catch via foot targets in `_footIK` plus a spine pitch spring, or new stumble/knockdown/get-up clips via tools/convert.mjs.
4. **Strafe and backpedal weight shift and counter-rotation.**
   - Extend `RUN_STYLE.clips` / twist (runStyle.js:20, 26) to left/right/backward.
   - Add a lateral lean from lateral velocity/acceleration in readyBody (action.js:103-118, currently pitch only).
   - Exempt the strafe direction from posture's tilt removal (spine.js:113).
5. **Direction-change pivot.** Detect a `pickDir` jump of 90° or more at speed (1185). Run a short plant-and-pivot: lock the outside foot in `_footIK` regardless of `FOOT_LOCK.speed`, ramp the velocity per gap 1, and use crossfade 0.12 s.
6. **Foot contact by phase, not height.** Precompute per-clip contact intervals (gaitFit.js next to `FOOT_SPEED`). Lock feet during contact at all speeds in `_footIK` (1745-1753). Widen or clamp `timeScale` so no clip plays beyond the warp range (strafe_aim_right up to 2.4×).
7. **Unarmed locomotion layer.** Procedural arm counter-swing synced to the leg phase for walk/strafe/back/crouch in `_hangArms` (character.js:3295), reusing the `ARMS_RUN` phase-offset method (849-874). Better: an unarmed 8-way clip set selected in the locomotionClip handsEmpty branch (locomotion.js:126-128).
8. **Jump takeoff anticipation and landing clip.** Either a 60-100 ms pre-launch crouch (delay `vy` at controller.js:1017, keeping input buffered) or start jump_up at its push frame. Flatten jump_up's hips Y like `flatLeaps` (character.js:412). Blend the unused jump_down when `airLand` drops below about 0.15 s in locomotionClip (locomotion.js:105). Scale `land()` by impact velocity, `-vy` at 1262, not height.
9. **Directional hit reactions, knockdown, get-up and death.** Choose death_from_right and the headshot deaths by hit direction (main.js:3145, enemy.js:272). Add a knockdown state: partial ragdoll or pose blend back to a get-up, triggered from the blast handler (main.js:2861-2865) and melee finisher (2994, 3017).
10. **Feet for far soldiers and stairs down.**
    - A cheap foot IK for lite: pelvis/ground offset only, every Nth frame (gate at character.js:1007).
    - A stairs_down clip (code already expects it: character.js:136, 162, 416; locomotion.js:96).
    - Cut hot-path allocations (`_armIK`, the `rotateWorld` clones) and batch the `updateMatrixWorld` calls, to pay for the new layers on mobile.

Also noted, outside the five priorities: there is no ledge hang or mantle above 0.7 m (`ledge()` 599, `HOP_UP` 139), and window_vault and rope_swing are loaded but never used.
