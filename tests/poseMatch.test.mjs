import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sampleLegs, bestStart, legsNow, MATCH } from '../src/player/poseMatch.js';

// A walk-like cycle: each thigh swings about X, the two opposite, the knees bending on the back swing.
function walk(dur = 1) {
  const n = 33, times = [], L = [], R = [], LK = [], RK = [];
  const q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * dur, a = Math.sin((t / dur) * Math.PI * 2) * 0.5;
    times.push(t);
    L.push(...q.setFromAxisAngle(X, a).toArray()); R.push(...q.setFromAxisAngle(X, -a).toArray());
    LK.push(...q.setFromAxisAngle(X, Math.max(0, -a) * 1.2).toArray()); RK.push(...q.setFromAxisAngle(X, Math.max(0, a) * 1.2).toArray());
  }
  const tr = (b, v) => new THREE.QuaternionKeyframeTrack(`mixamorig1${b}.quaternion`, times, v);
  return new THREE.AnimationClip('walk_forward', dur, [tr('LeftUpLeg', L), tr('RightUpLeg', R), tr('LeftLeg', LK), tr('RightLeg', RK)]);
}
const pose = (a) => {
  const X = new THREE.Vector3(1, 0, 0);
  return { LeftUpLeg: new THREE.Quaternion().setFromAxisAngle(X, a), RightUpLeg: new THREE.Quaternion().setFromAxisAngle(X, -a), LeftLeg: new THREE.Quaternion().setFromAxisAngle(X, Math.max(0, -a) * 1.2), RightLeg: new THREE.Quaternion().setFromAxisAngle(X, Math.max(0, a) * 1.2) };
};

test('a gait starts where its legs match the pose they are in', () => {
  const clip = walk(1.2), s = sampleLegs(clip);
  assert.equal(s.times.length, MATCH.samples);
  // left leg forward (a quarter of the way through the cycle) -> starts about a quarter through
  const fwd = bestStart(s, pose(0.5));
  assert.ok(Math.abs(fwd.t - 0.3) < 0.06, 'left forward: ' + fwd.t);
  assert.ok(fwd.cost < 0.01);
  // right leg forward -> about three quarters through
  const back = bestStart(s, pose(-0.5));
  assert.ok(Math.abs(back.t - 0.9) < 0.06, 'right forward: ' + back.t);
  // standing, legs together -> where the legs pass (the start or the middle), not mid-stride
  const st = bestStart(s, pose(0));
  assert.ok(Math.min(Math.abs(st.t), Math.abs(st.t - 0.6)) < 0.06, 'together: ' + st.t);
});

test('no leg tracks: no match (the clip starts as before); the pose read from bones', () => {
  assert.equal(sampleLegs(new THREE.AnimationClip('x', 1, [])), null);
  assert.equal(legsNow({}), null);
  const bones = Object.fromEntries(['LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg'].map((n) => [n, new THREE.Bone()]));
  bones.LeftUpLeg.quaternion.set(0, 0, 0.6, 0.8);
  assert.equal(legsNow(bones).LeftUpLeg.z, 0.6);
});
