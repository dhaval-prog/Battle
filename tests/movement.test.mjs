// The body's movement with weight (src/player/controller.js _drive, MOVE_DYN, DASH, STUMBLE, deathClip): speeding up
// and braking over time, keeping speed in the air, stumbling against a wall or a hard reversal, and the death clip
// falling away from the hit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PlayerController, MOVE_DYN, DASH, STUMBLE, deathClip } from '../src/player/controller.js';
import { MOVE } from '../src/net/protocol.js';

// A controller with just what _drive needs; `wall`: x past which nothing goes.
function body({ wall = Infinity, grounded = true } = {}) {
  const ctl = Object.create(PlayerController.prototype);
  const root = new THREE.Object3D();
  const trips = [];
  Object.assign(ctl, {
    c: { root, dyn: { vx: 0, vz: 0, ax: 0, az: 0, grounded: true } },
    vel: { x: 0, z: 0 }, grounded, box: { x0: -1e4, x1: 1e4, z0: -1e4, z1: 1e4 },
    _dash: null, _stumble: null, _fall: null,
    solids: { push: (p) => { if (p.x > wall) p.x = wall; } },
    _trip: (tier) => { trips.push(tier); ctl._stumble = { tier, ctl: STUMBLE.ctl[tier] }; },
  });
  return { ctl, root, trips };
}
const run = (ctl, s, tx, tz, gait = 'run') => { for (let i = 0; i < Math.round(s * 60); i++) ctl._drive(1 / 60, tx, tz, gait); };

test('starting: speeds up over time, not at once, and reaches the pace', () => {
  const { ctl } = body();
  ctl._drive(1 / 60, 0, 4.2, 'run');
  assert.ok(ctl.vel.z > 0 && ctl.vel.z < 0.5, `one frame in: ${ctl.vel.z}`);
  run(ctl, 0.6, 0, 4.2);
  assert.ok(Math.abs(ctl.vel.z - 4.2) < 1e-6, `at the pace: ${ctl.vel.z}`);
});

test('stopping: brakes at MOVE_DYN.brake, so a run takes about 0.2 s to stop', () => {
  const { ctl } = body();
  ctl.vel.z = 4.2;
  run(ctl, 0.1, 0, 0);
  assert.ok(ctl.vel.z > 1.5 && ctl.vel.z < 2.6, `still going after 0.1 s: ${ctl.vel.z}`);
  run(ctl, 0.2, 0, 0);
  assert.equal(Math.hypot(ctl.vel.x, ctl.vel.z), 0);
});

test('in the air: the speed it left with stays; the stick only nudges it', () => {
  const { ctl } = body({ grounded: false });
  ctl.vel.z = 4;
  run(ctl, 0.5, 0, 0);
  assert.equal(ctl.vel.z, 4);
  run(ctl, 0.2, 4, 4);
  assert.ok(ctl.vel.x > 0.5 && ctl.vel.x < MOVE_DYN.air * 0.2 + 1e-6, `nudged: ${ctl.vel.x}`);
});

test('a hard reversal from a dash stumbles; from a run it doesn\'t', () => {
  const a = body(); a.ctl.vel.z = 9; a.ctl._drive(1 / 60, 0, -4.2, 'run');
  assert.deepEqual(a.trips, ['stumble']);
  const b = body(); b.ctl.vel.z = 4.2; b.ctl._drive(1 / 60, 0, -4.2, 'run');
  assert.deepEqual(b.trips, []);
});

test('a wall takes the speed into it: by how fast, a stagger, a stumble or a knockdown', () => {
  for (const [speed, want] of [[3, []], [5, ['step']], [8, ['stumble']], [9.3, ['knock']]]) {
    const { ctl, root, trips } = body({ wall: 0 }); // (right against it: all the speed into it)
    root.position.x = 0; ctl.vel.x = speed;
    ctl._drive(1 / 60, speed, 0, 'sprint');
    assert.deepEqual(trips, want, `at ${speed} m/s`);
    assert.ok(ctl.vel.x < 1, `stopped by it: ${ctl.vel.x}`);
  }
});

test('the dash stays under what the server lets a body go', () => {
  assert.ok(DASH.speed < MOVE.speed + MOVE.slack);
});

test('the death clip: away from the hit, the head its own', () => {
  const has = new Set(['death_from_the_front', 'death_from_the_back', 'death_from_right', 'death_from_left', 'death_from_front_headshot', 'death_from_back_headshot', 'death_crouching_headshot_front']);
  const root = new THREE.Object3D();
  const ctl = { facing: 0, crouched: false, c: { root, has: (n) => has.has(n) } }; // (facing +z; its right is -x)
  const at = (x, z) => new THREE.Vector3(x, 0, z);
  assert.equal(deathClip(ctl, at(0, 5)), 'death_from_the_front');
  assert.equal(deathClip(ctl, at(0, -5)), 'death_from_the_back');
  assert.equal(deathClip(ctl, at(-5, 0)), 'death_from_right');
  assert.equal(deathClip(ctl, at(5, 0)), 'death_from_left');
  assert.equal(deathClip(ctl, at(0, 5), true), 'death_from_front_headshot');
  assert.equal(deathClip(ctl, at(0, -5), true), 'death_from_back_headshot');
  ctl.crouched = true;
  assert.equal(deathClip(ctl, at(0, 5), true), 'death_crouching_headshot_front');
  assert.equal(deathClip(ctl, null), 'death_from_the_front');
  has.delete('death_from_left');
  assert.equal(deathClip(ctl, at(5, 0)), 'death_from_the_front'); // (no clip for it: the plain one)
});
