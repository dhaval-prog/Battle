// Dessert: the photographed materials (src/world/dessert/scans.js): every set on disk at both sizes, square and the
// size it should be, a modest download; every material in the plan; the walls carry where each point is on the
// wall; the ground where it is walked.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { SCANS, scanVillage } from '../src/world/dessert/scans.js';
import { buildDessert } from '../src/world/dessert/index.js';

// A JPEG's width and height (from its start-of-frame marker).
function jpegSize(file) {
  const b = fs.readFileSync(file);
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1], len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}

test('photographed sets: colour, relief and roughness 1024 wide (hi) and 512 (lo), under 8 MB in all', () => {
  const files = new Set([...Object.values(SCANS.sets).map((s) => s.file), SCANS.brick.file]);
  let bytes = 0;
  for (const [q, size] of [['hi', 1024], ['lo', 512]]) for (const f of files) for (const kind of ['color', 'normal', 'rough']) {
    const p = `public${SCANS.path}/${q}/${f}_${kind}.jpg`;
    assert.ok(fs.existsSync(p), p);
    const [w, h] = jpegSize(p);
    assert.ok(w === size && (h === size || h === size / 2), `${p}: ${w} x ${h}`); // (the planks: twice as long as high)
    bytes += fs.statSync(p).size;
  }
  assert.ok(bytes < 8e6, `${(bytes / 1e6).toFixed(1)} MB`);
  assert.match(SCANS.credit, /ambientCG/);
});

test('the plan: every wall finish, the roofs, the doors, the sand and the lanes; nothing loaded outside a browser', () => {
  const V = buildDessert(new THREE.Scene());
  assert.equal(V.scans.loaded, false);
  for (const k of ['plaster', 'roof', 'mudbrick', 'sandstone', 'wood', 'sand', 'earth']) assert.ok(V.scans.plan[k]?.isMaterial, k);
  assert.equal(V.scans.plan.sand, V.terrain.ground.material);
  const W = buildDessert(new THREE.Scene(), { scans: false });
  assert.equal(W.scans, null);
  assert.equal(scanVillage({ M: {}, base: {} }).loaded, false);
});

test('the walls know where each point is (above the floor, below the top); the ground where it is walked', () => {
  const V = buildDessert(new THREE.Scene());
  let walls = 0;
  V.root.getObjectByName('BUILDINGS').traverse((m) => {
    if (!m.isMesh || !/_WALLS_(plaster|mudbrick|sandstone)/.test(m.name)) return;
    const a = m.geometry.getAttribute('scanWall');
    assert.ok(a, m.name);
    walls++;
    for (let i = 0; i < a.count; i += 7) {
      assert.ok(a.getX(i) >= 0 && a.getY(i) >= 0, m.name);
      assert.ok(a.getX(i) + a.getY(i) > 1.5 && a.getX(i) + a.getY(i) < 16, `${m.name}: a wall ${a.getX(i) + a.getY(i)} m high`);
    }
  });
  assert.ok(walls > 30, `${walls} walls`);
  const w = V.terrain.ground.geometry.getAttribute('scanWorn');
  assert.ok(w);
  let walked = 0;
  for (let i = 0; i < w.count; i++) { assert.ok(w.getX(i) >= 0 && w.getX(i) <= 1); if (w.getX(i) > 0.3) walked++; }
  assert.ok(walked > 20, `${walked} walked points (the doors)`);
});
