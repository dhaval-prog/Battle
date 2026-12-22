import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { stripTurnYaw, turnAt, pickTurn, TURN, TURN_CLIPS } from '../src/player/turnStep.js';

// A made-up turn clip: the hips turn 90° left about up over a second, tipped forward 10° throughout.
function turnClip(parentQ) {
  const times = [0, 0.25, 0.5, 0.75, 1], values = [];
  const tip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.17);
  const inv = parentQ.clone().invert();
  for (const t of times) {
    const root = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (Math.PI / 2) * t).multiply(tip);
    values.push(...inv.clone().multiply(root).toArray()); // (in the parent's space)
  }
  return new THREE.AnimationClip('turn_90_left', 1, [new THREE.QuaternionKeyframeTrack('mixamorig1Hips.quaternion', times, values)]);
}

test('turnStep: the turn comes out of the hips and is kept as a curve', () => {
  const parentQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2); // (a Z-up armature)
  const clip = turnClip(parentQ);
  const c = stripTurnYaw(clip, parentQ);
  assert.ok(Math.abs(c.total - Math.PI / 2) < 1e-4);
  assert.ok(Math.abs(turnAt(c, 0.5) - 0.5) < 1e-4);
  assert.equal(turnAt(c, -1), 0);
  assert.equal(turnAt(c, 9), 1);
  // every key now as the first: no turn left in the hips, the tip kept
  const v = clip.tracks[0].values, q0 = new THREE.Quaternion().fromArray(v, 0);
  for (let i = 1; i < 5; i++) { const a = new THREE.Quaternion().fromArray(v, i * 4).angleTo(q0); assert.ok(a < 1e-3, `key ${i}: ${a}`); }
  assert.equal(stripTurnYaw(clip, parentQ), c); // (a shared clip: done once)
});

test('turnStep: which clip, how far, how fast', () => {
  const has = () => true;
  assert.equal(pickTurn(0.3, false, has), null); // (not far enough)
  const l = pickTurn(1.2, false, has), r = pickTurn(-2.5, true, has);
  assert.equal(l.clip, TURN_CLIPS.left);
  assert.ok(Math.abs(l.ang - 1.2) < 1e-9);
  assert.equal(r.clip, TURN_CLIPS.crouchRight);
  assert.ok(Math.abs(r.ang + TURN.max) < 1e-9); // (the most one step turns)
  assert.ok(l.rate > TURN.rate); // (a smaller turn goes quicker)
  assert.equal(pickTurn(1.2, false, () => false), null);
});
