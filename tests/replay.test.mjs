import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Replay, REPLAY, killScore } from '../src/fx/replay.js';

// A stand-in soldier: a root and a model with two bones.
function soldier() {
  const root = new THREE.Group(), model = new THREE.Group(), hips = new THREE.Bone(), spine = new THREE.Bone();
  hips.name = 'mixamorig1Hips'; spine.name = 'mixamorig1Spine'; hips.add(spine); model.add(hips); root.add(model);
  new THREE.Scene().add(root);
  return { root, model, hips, spine };
}
const run = (r, chars, secs, fn) => { for (let i = 0; i < secs * 60; i++) { fn?.(i / 60); r.record(1 / 60); } };

test('a kill is cut out with the seconds before and after it, and played back then put back', () => {
  const a = soldier(), b = soldier(), r = new Replay(() => [a, b]);
  let t0 = 0;
  run(r, null, 4, (t) => { a.root.position.x = t; b.spine.rotation.z = t; t0 = t; });
  assert.ok(r.kill({ victim: b, killer: a, streak: 1, label: 'X' }));
  run(r, null, REPLAY.after + 0.2, (t) => { a.root.position.x = 4 + t; b.root.visible = t < 0.5; });
  assert.ok(r.has);
  const F = r.best.frames;
  assert.ok(F[0].t >= -REPLAY.before - 0.05 && F[0].t <= -REPLAY.before + 0.1, 'starts before: ' + F[0].t);
  assert.ok(F[F.length - 1].t >= REPLAY.after - 0.05, 'runs after: ' + F[F.length - 1].t);
  assert.ok(Math.abs(F.length - (REPLAY.before + REPLAY.after) * REPLAY.hz) < 4);
  // play: posed from the kept frames; the camera moved; at the end put back
  a.root.position.x = 99; b.root.visible = true;
  const cam = new THREE.PerspectiveCamera(70); cam.position.set(5, 5, 5);
  let done = false;
  assert.ok(r.play(cam, () => { done = true; }));
  r.update(0.001);
  assert.ok(a.root.position.x < 2, 'posed from the start: ' + a.root.position.x);
  assert.notEqual(cam.position.x, 5);
  for (let i = 0; i < 600 && r.playing; i++) r.update(1 / 30);
  assert.ok(done && !r.playing);
  assert.equal(a.root.position.x, 99); assert.equal(b.root.visible, true);
  assert.deepEqual(cam.position.toArray(), [5, 5, 5]); assert.equal(cam.fov, 70);
});

test('only a better kill replaces the one kept; slow through the kill', () => {
  assert.ok(killScore({ streak: 2 }) > killScore({ head: true, dist: 60 }));
  assert.ok(killScore({ head: true }) > killScore({}));
  const a = soldier(), b = soldier(), r = new Replay(() => [a, b]);
  run(r, null, 3.5); r.kill({ victim: b, killer: a, streak: 2 }); run(r, null, 2);
  const s = r.best.score;
  assert.equal(r.kill({ victim: b, killer: a, streak: 1 }), false);
  assert.equal(r.best.score, s);
  assert.ok(Replay.speedAt(0) < 0.5 && Replay.speedAt(2) === 1);
  r.reset(); assert.equal(r.has, false);
});
