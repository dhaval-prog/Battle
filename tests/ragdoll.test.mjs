import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Ragdoll } from '../src/player/ragdoll.js';

// A standing body made of bones (mixamo names, 1.8 m), as the ragdoll finds them.
function body() {
  const root = new THREE.Group(), by = {};
  const add = (name, parent, x, y, z) => { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); (parent ? by[parent] : root).add(b); by[name] = b; return b; };
  add('Hips', null, 0, 0.95, 0); add('Spine', 'Hips', 0, 0.1, 0); add('Spine1', 'Spine', 0, 0.12, 0); add('Spine2', 'Spine1', 0, 0.12, 0);
  add('Neck', 'Spine2', 0, 0.16, 0); add('Head', 'Neck', 0, 0.1, 0); add('HeadTop_End', 'Head', 0, 0.2, 0);
  for (const [s, sx] of [['Left', 1], ['Right', -1]]) {
    add(s + 'Shoulder', 'Spine2', sx * 0.06, 0.12, 0); add(s + 'Arm', s + 'Shoulder', sx * 0.12, 0, 0); add(s + 'ForeArm', s + 'Arm', 0, -0.28, 0);
    add(s + 'Hand', s + 'ForeArm', 0, -0.25, 0.02); add(s + 'HandMiddle1', s + 'Hand', 0, -0.09, 0);
    add(s + 'UpLeg', 'Hips', sx * 0.09, -0.05, 0); add(s + 'Leg', s + 'UpLeg', 0, -0.44, 0.01); add(s + 'Foot', s + 'Leg', 0, -0.42, -0.02); add(s + 'ToeBase', s + 'Foot', 0, -0.05, 0.13);
  }
  root.updateMatrixWorld(true);
  return { root, by };
}

test('ragdoll: falls, lands on the ground, keeps its bones, sleeps', () => {
  const { root, by } = body();
  const len = (a, b) => by[a].getWorldPosition(new THREE.Vector3()).distanceTo(by[b].getWorldPosition(new THREE.Vector3()));
  const l0 = [len('LeftUpLeg', 'LeftLeg'), len('LeftLeg', 'LeftFoot'), len('RightArm', 'RightForeArm'), len('Spine', 'Spine2')];
  const r = new Ragdoll(root, (n) => by[n], { ground: () => 0, push: { dir: new THREE.Vector3(0, 0, -1), speed: 2.2, at: 'chest' } });
  for (let i = 0; i < 60 * 6 && !r.asleep; i++) r.update(1 / 60);
  root.updateMatrixWorld(true);
  assert.ok(r.asleep, 'comes to rest');
  const hips = by.Hips.getWorldPosition(new THREE.Vector3()), head = by.Head.getWorldPosition(new THREE.Vector3());
  assert.ok(hips.y < 0.35 && head.y < 0.35, `lying down (hips ${hips.y.toFixed(2)}, head ${head.y.toFixed(2)})`);
  assert.ok(hips.z < 0, 'pushed the way the shot went');
  for (const p of r.p) assert.ok(p.y >= 0.05 && Number.isFinite(p.x), 'not into the ground');
  const l1 = [len('LeftUpLeg', 'LeftLeg'), len('LeftLeg', 'LeftFoot'), len('RightArm', 'RightForeArm'), len('Spine', 'Spine2')];
  l1.forEach((v, i) => assert.ok(Math.abs(v / l0[i] - 1) < 0.03, `bone ${i} keeps its length (${(v / l0[i]).toFixed(3)})`));
  r.dispose();
});
