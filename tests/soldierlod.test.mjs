import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { simplify } from '../src/player/simplify.js';
import { LOW_TRIS, DETAIL } from '../src/player/soldierlod.js';
import { flashLights } from '../src/fx/flashlights.js';

// A sphere with a texture seam (three's: the seam's vertices are doubled), as an indexed mesh.
const sphere = () => {
  const g = new THREE.SphereGeometry(1, 64, 48);
  return { pos: Float32Array.from(g.attributes.position.array), uv: Float32Array.from(g.attributes.uv.array), index: Uint32Array.from(g.index.array) };
};

test('simplify: down to the target, only the original vertices, no broken faces', () => {
  const { pos, uv, index } = sphere();
  const before = index.length / 3, target = 1200;
  const out = simplify(pos, uv, index, target);
  assert.ok(out.length / 3 <= target && out.length / 3 > target * 0.8, `${before} -> ${out.length / 3}`);
  const nv = pos.length / 3, used = new Set(index);
  for (let t = 0; t < out.length; t += 3) {
    const [a, b, c] = [out[t], out[t + 1], out[t + 2]];
    assert.ok(a < nv && b < nv && c < nv && used.has(a) && used.has(b) && used.has(c));
    assert.ok(a !== b && b !== c && a !== c);
  }
});

test('simplify: keeps the shape (every vertex left still on the sphere, faces facing out)', () => {
  const { pos, uv, index } = sphere();
  const out = simplify(pos, uv, index, 800);
  let out1 = 0;
  for (let t = 0; t < out.length; t += 3) {
    const p = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(pos, out[t + k] * 3));
    const n = new THREE.Vector3().subVectors(p[1], p[0]).cross(new THREE.Vector3().subVectors(p[2], p[0]));
    const mid = p[0].clone().add(p[1]).add(p[2]).divideScalar(3);
    if (n.lengthSq() > 1e-12 && n.dot(mid) > 0) out1++;
  }
  assert.ok(out1 / (out.length / 3) > 0.99, 'faces facing out');
});

test('simplify: a light mesh is left as it is', () => {
  const { pos, uv, index } = sphere();
  assert.deepEqual([...simplify(pos, uv, index, 1e6)], [...index]);
});

test('soldier detail: the far version size and the distances in order', () => {
  assert.equal(LOW_TRIS(51643), 20000); // (the cyborg's body)
  assert.equal(LOW_TRIS(25998), 10399); // (the Thompson)
  assert.equal(LOW_TRIS(8353), 3341); // (the face)
  assert.equal(LOW_TRIS(3000), 1500);
  assert.ok(DETAIL.low < DETAIL.mid && DETAIL.mid < DETAIL.far);
  assert.ok(DETAIL.shadows >= 1 && DETAIL.outline > DETAIL.low);
});

test('shared flash lights: a fixed few, the flashes nearest the camera, off once they end', () => {
  const scene = new THREE.Scene();
  flashLights.attach(scene);
  const n = flashLights.lights.length, lightsIn = () => scene.children.filter((o) => o.isPointLight).length;
  assert.equal(lightsIn(), n);
  const cam = new THREE.Vector3();
  for (let i = 0; i < 6; i++) flashLights.flash({ i }, new THREE.Vector3(i + 1, 0, 0), 8);
  flashLights.update(0.016, cam);
  assert.equal(lightsIn(), n, 'no light added or taken away');
  assert.deepEqual(flashLights.lights.map((l) => l.position.x).sort(), [1, 2].slice(0, n));
  assert.ok(flashLights.lights.every((l) => l.intensity === 8));
  flashLights.update(0.2, cam);
  assert.ok(flashLights.lights.every((l) => l.intensity === 0));
});
