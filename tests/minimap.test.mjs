// The maps' pure parts (src/ui/minimap.js): bearings and compass names in the game's axes (x east, north -z),
// and the map picture covering the whole play area. (Drawing needs a canvas: checked in the browser.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { bearingOf, dirName, MAP_BOX } from '../src/ui/minimap.js';
import { PLAY, DISTRICTS } from '../src/world/ridge/plan.js';

const deg = (r) => Math.round((r * 180) / Math.PI);

test('bearings: north is -z, east +x, clockwise', () => {
  assert.equal(deg(bearingOf(0, -1)), 0);
  assert.equal(deg(bearingOf(1, 0)), 90);
  assert.equal(deg(bearingOf(0, 1)), 180);
  assert.equal(deg(bearingOf(-1, 0)), 270);
  assert.equal(deg(bearingOf(1, -1)), 45);
});

test('compass names', () => {
  assert.equal(dirName(0), 'N');
  assert.equal(dirName(Math.PI / 2), 'E');
  assert.equal(dirName(Math.PI), 'S');
  assert.equal(dirName((3 * Math.PI) / 2), 'W');
  assert.equal(dirName((7 * Math.PI) / 4 + 0.1), 'NW');
  assert.equal(dirName(2 * Math.PI - 0.05), 'N');
  assert.equal(dirName(-Math.PI / 2), 'W');
});

test('the map covers the play area and every district', () => {
  assert.ok(MAP_BOX.x0 < PLAY.x0 && MAP_BOX.x1 > PLAY.x1 && MAP_BOX.z0 < PLAY.z0 && MAP_BOX.z1 > PLAY.z1);
  for (const d of DISTRICTS) assert.ok(d.cx > MAP_BOX.x0 && d.cx < MAP_BOX.x1 && d.cz > MAP_BOX.z0 && d.cz < MAP_BOX.z1, d.id);
});

test('districts sit where the compass says: village south, base north-east, quarry north-west', () => {
  const at = (id) => DISTRICTS.find((d) => d.id === id), forest = at('forest');
  const dir = (id) => dirName(bearingOf(at(id).cx - forest.cx, at(id).cz - forest.cz));
  assert.equal(dir('village'), 'S');
  assert.equal(dir('base'), 'NE');
  assert.equal(dir('quarry'), 'NW');
  assert.equal(dir('riverside'), 'W');
  assert.equal(dir('market'), 'E');
});
