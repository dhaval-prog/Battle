// Which clip the body plays in cover (the cover clips: public/models/cover.glb, tools/convert.mjs cover). Every
// clip has the wall behind the body as it faces (a low wall too: the body crouches with its back to it); in cover
// the controller faces the body straight out from the wall and the clip turns it the rest of the way.
// Most were made looking (or stepping) one way along the wall only; `look` is that way (1: to the body's left as
// it stands with its back to the wall, the wall's tangent player/cover.js tangentOf; -1 to its right; 0 either):
// for the other side the game plays the clip mirrored (player/mirrorClip.js, named <clip>_m).
export const COVER_ANIM = {
  high: {
    enter: ['cover_stand_to_cover', 1], // walking up to it, turning, the back put to it
    enterGun: ['cover_taking_cover_rifle', -1], // the same with a gun up
    idle: ['cover_cover_idle', 1], // standing against it, looking along it
    idleGun: ['cover_taking_cover_ideal_rifle', -1], // the same with a gun held up at the chest
    look: ['cover_stand_cover_to_look', 1], // now and then: a look round the edge
    turn: ['cover_standing_cover_turn', 1], // from looking one way along it to the other
    left: 'cover_left_cover_sneak', right: 'cover_right_cover_sneak', // stepping along it
    leftGun: 'cover_left_cover_sneak_w_rifle', rightGun: 'cover_right_cover_sneak_w_rifle',
    stride: ['cover_left_cover_sneak_ideal', 1], // the stick pushed all the way, hands free: longer, quicker steps
    dash: ['cover_standing_cover_to_cover_ideal', 1], // a short dash along it to more cover, back to the wall again
    popShot: ['cover_shooting_pistol', 1], // shooting without aiming round the edge: out, a few shots, back
    leave: ['cover_cover_to_stand_4', 1], // stepping away from it
    leaveAim: ['cover_emerging', 0], // out of it from aiming: turning and running on
  },
  low: {
    enter: ['cover_stand_to_cover_2', 1], // walking up to it, turning and crouching with the back to it
    idle: ['cover_cover_idle_2', 0], // crouched with the back to it
    fidget: ['cover_hiding_grab', 0], // now and then: shifting, a hand down
    turn: ['cover_crouch_cover_turn', 0], // from one way along it to the other
    left: 'cover_crouched_sneaking_left', right: 'cover_crouched_sneaking_right', // shuffling along it, crouched
    dash: ['cover_crouch_cover_to_cover_ideal', 1], // a short crouched dash along it
    blind: 'cover_gunplay', // shooting without aiming: up over it, a few shots, down again (looped while firing)
    duck: ['cover_hiding', 0], // shot at: ducking right down, the arms over the head
    leave: ['cover_cover_to_stand', 1], // up and away from it
    leaveAim: ['cover_emerge_from_cover', 0], // out of it from aiming over it: turning and running on
  },
};

// [clip, look] for `side` (1 / -1): the clip, or its mirror image for the other side.
export const sided = ([clip, look], side) => (look && side !== look ? clip + '_m' : clip);
// Every clip that may be played mirrored (made for main.js: their mirror images added to the body's clips).
export const MIRRORED = [...new Set(Object.values(COVER_ANIM).flatMap((s) => Object.values(s)).filter((v) => Array.isArray(v) && v[1]).map((v) => v[0]))];

// How long the one-off clips take (s, at the speed played: the clip's length / COVER_PLAY's rate) and when the
// body may break off them (fraction): the walk up is let through once its turn is done.
export const COVER_PLAY = {
  rate: { enter: 1.35, enterGun: 1.6, leave: 1.3, leaveAim: 1.5, dash: 1.15, turn: 1.3, look: 1, fidget: 1, popShot: 1.2, duck: 1.2 },
  free: { enter: 0.55, enterGun: 0.45, leave: 0.45, leaveAim: 0.4, dash: 1, turn: 0, look: 0, fidget: 0, popShot: 0, duck: 0.6 },
  fidget: [6, 11], // s between the looks round (high) or the shifting (low), standing still in cover
  strideAt: 0.75, // the stick pushed along the wall this far (or further): the long-stride sneak (high cover, hands free)
  // How fast each sneak's feet go along the wall (cm/s of the clip's hips); played faster or slower to match the
  // body's pace, so the feet don't slide.
  sneak: {
    cover_left_cover_sneak: 119.6, cover_right_cover_sneak: 119.6, cover_left_cover_sneak_w_rifle: 119.6, cover_right_cover_sneak_w_rifle: 119.6,
    cover_left_cover_sneak_ideal: 149.2, cover_crouched_sneaking_left: 106.4, cover_crouched_sneaking_right: 113.4,
  },
  dashMax: 3.2, // m: a dash to more cover this near, mostly along the wall, plays the dash clip; further, a sprint
  blindTurn: 0.95, // rad: popping up over a low wall to shoot, the body faces this far left of the camera (the clip turns right)
  flip: 0.45, // the camera looking this far the other way along the wall (as a dot with it): the body turns to look that way
  // The way each clip the body is carried along goes, in its own frame (+z straight out from the wall, +x to the
  // body's left; cm, as the clip's hips move: tools/convert.mjs), and the way its hips face at 0, ¼, ½, ¾ and the
  // end (degrees, + to the left, measured off the clips).
  path: {
    cover_stand_to_cover: { move: [0.5, -121], yaw: [136, 98, 37, 31, 26] },
    cover_taking_cover_rifle: { move: [19.4, -139.4], yaw: [139, 167, -56, -48, -50] },
    cover_stand_to_cover_2: { move: [1, -125.3], yaw: [137, 89, 31, 6, 4] },
    cover_cover_to_stand_4: { move: [-0.2, 102.7], yaw: [26, 71, 111, 133, 136] },
    cover_cover_to_stand: { move: [-1, 101.9], yaw: [4, 80, 131, 145, 137] },
    cover_emerging: { move: [106.2, 322.4], yaw: [130, 56, -24, -37, -26] },
    cover_emerge_from_cover: { move: [-101.4, 255.7], yaw: [172, -89, -22, -17, -19] },
    cover_standing_cover_to_cover_ideal: { move: [205, 0], yaw: [26, 84, -168, -56, -27] },
    cover_crouch_cover_to_cover_ideal: { move: [209, 0], yaw: [4, 91, -163, -31, -4] },
  },
};
