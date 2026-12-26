// The ascender (src/player/controller.js _updateAscend, ASC_OUT): off the cable into the body's own movement.
// Let go riding, the body keeps the cable's speed and the swing's; swung off at the top with the stick held, it
// goes on walking; the swing stops short of a wall in front, bouncing back off it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PlayerController, ASC_OUT } from '../src/player/controller.js';

// On a cable at the origin going up +y, the platform along +z; `wallAt`: a wall that far ahead of the body.
function rider({ phase = 'up', v = 5, wallAt = null } = {}) {
  const ctl = Object.create(PlayerController.prototype);
  const root = new THREE.Object3D(), lands = [], trips = [], plays = [];
  const a = { foot: new THREE.Vector3(0, 0, 0), dir: new THREE.Vector3(0, 0, 1), deck: 3, exit: new THREE.Vector3(0, 3, 0.8), rig: { hold() {} } };
  root.position.set(0, 1, -0.24);
  Object.assign(ctl, {
    c: { root, land: (sp, mv) => lands.push([sp, mv]), stumble: (t) => trips.push(t), play: (n) => plays.push(n), holster: () => false, armed: false, has: () => false },
    input: { jump: false, moveX: 0, moveY: 0 }, vel: { x: 0, z: 0 }, vy: 0, grounded: true,
    solids: wallAt === null ? null : { raycast: () => ({ distance: wallAt, normal: new THREE.Vector3(0, 0, -1) }), groundAt: () => 3 },
    move: { kind: 'ascend', a, phase, t: 0, v, from: root.position.clone(), topY: 3.18, sway: 0, swayV: 0 },
  });
  return { ctl, root, lands, trips, plays };
}

test('let go riding up: on up at the cable\'s speed (ASC_OUT.keep), and the swing\'s along the way it faces', () => {
  const { ctl } = rider({ phase: 'up', v: 6 });
  ctl.move.swayV = 0.8;
  ctl.input.jump = true;
  assert.equal(ctl._updateAscend(1 / 60), false);
  assert.equal(ctl.move, null);
  assert.equal(ctl.grounded, false);
  assert.ok(Math.abs(ctl.vy - 6 * ASC_OUT.keep) < 1e-9, `vy ${ctl.vy}`);
  assert.ok(Math.abs(ctl.vel.z - 0.8 * ASC_OUT.keep) < 1e-9 && ctl.vel.x === 0, `vel ${ctl.vel.z}`);
});

test('let go riding down: falling on at the cable\'s speed, not from a standstill', () => {
  const { ctl } = rider({ phase: 'down', v: 5 });
  ctl.input.jump = true;
  ctl._updateAscend(1 / 60);
  assert.ok(ctl.vy < -4, `vy ${ctl.vy}`);
});

test('swung off at the top with the stick held: on at a walk, the knees taking the step down', () => {
  const { ctl, lands } = rider({ phase: 'off' });
  ctl.input.moveY = 1;
  ctl.move.t = 10; // (past the swing's end)
  assert.equal(ctl._updateAscend(1 / 60), false);
  assert.ok(Math.abs(ctl.vel.z - ASC_OUT.carry) < 1e-9, `vel ${ctl.vel.z}`);
  assert.deepEqual(lands, [[ASC_OUT.step, true]]);
});

test('the swing meets a wall in front: stopped short of it, bounced back, a jolt from a hard swing', () => {
  const { ctl, trips } = rider({ phase: 'up', v: 0.5, wallAt: 0.3 });
  ctl.move.sway = 0.2; ctl.move.swayV = 1.2;
  ctl._updateAscend(1 / 60);
  assert.ok(ctl.move.sway <= 0.3 - ASC_OUT.gap + 1e-9, `sway ${ctl.move.sway}`);
  assert.ok(ctl.move.swayV < 0, `bounced: ${ctl.move.swayV}`);
  assert.deepEqual(trips, ['step']);
});
