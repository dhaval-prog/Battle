// Dessert: every building can be gone into and up (interior.js, buildings.js). Walked with the game's own Solids:
// through every door and doorway, up every stair to its floor or roof, and up every ladder through its hatch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as P from '../src/world/dessert/masterplan.js';
import { buildBuildings } from '../src/world/dessert/buildings.js';
import { design, sideLine } from '../src/world/dessert/architecture.js';
import { sideXY, INTERIOR } from '../src/world/dessert/interior.js';
import { Solids } from '../src/world/solids.js';
import { ladderEntry } from '../src/world/ladder.js';

const BG = new THREE.Group(); BG.name = 'BUILDINGS';
for (const n of ['LABELLED_BUILDINGS', 'UNLABELLED_BUILDINGS']) { const g = new THREE.Group(); g.name = n; BG.add(g); }
const B = buildBuildings(BG);
BG.updateMatrixWorld(true);
const solids = new Solids();
solids.add(BG);

// a building's plan point (x, y) at height z, in the world
const W = (id, [x, y], z = 0) => B.groups[id].localToWorld(new THREE.Vector3(x, z, -y));

// Walks a body from `from` to `to` (world, feet), as the controller does: steps up onto what is within a step,
// pushed out of the walls. Returns where it ends up.
function walk(from, to) {
  const p = from.clone(), d = to.clone().sub(from).setY(0), n = Math.ceil(d.length() / 0.04);
  p.y = solids.ground(p.x, p.z, p.y);
  for (let i = 0; i < n; i++) {
    p.x += d.x / n; p.z += d.z / n;
    p.y = solids.ground(p.x, p.z, p.y);
    solids.push(p);
  }
  return p;
}

test('every door and doorway on the ground is open and can be walked through', () => {
  let n = 0;
  for (const b of P.BUILDINGS) {
    const d = design(b);
    for (const o of d.openings) {
      if (!(o.kind === 'door' || o.kind === 'gate' || o.kind === 'passage') || o.z0 > 0) continue;
      assert.ok(o.open, `${b.id} ${o.side} door open`);
      const bl = d.blocks[o.b], F = sideXY(bl, o.side);
      const a = walk(W(b.id, F(o.at, -0.6)), W(b.id, F(o.at, bl.T + 0.7)));
      const goal = W(b.id, F(o.at, bl.T + 0.7));
      assert.ok(Math.hypot(a.x - goal.x, a.z - goal.z) < 0.12, `${b.id} ${o.kind} ${o.side} at ${o.at}: stopped ${Math.hypot(a.x - goal.x, a.z - goal.z).toFixed(2)} m short`);
      n++;
    }
  }
  assert.ok(n >= 55, `${n} doorways`);
});

test('every stair climbs, a step at a time, to the floor or roof above', () => {
  let n = 0;
  for (const b of P.BUILDINGS) {
    const d = design(b);
    for (const a of d.access.filter((q) => q.kind === 'stair')) {
      const bl = d.blocks[a.b], F = sideXY(bl, a.side), w = bl.T + a.width / 2;
      // (on from the room's side at its foot, then up along it)
      const [t0, t1] = a.dir > 0 ? [a.lo + 0.12, a.hi + 0.45] : [a.hi - 0.12, a.lo - 0.45];
      const start = W(b.id, F(t0, bl.T + a.width + 0.5), a.zf), foot = W(b.id, F(t0, w), a.zf), end = W(b.id, F(t1, w), a.zf);
      start.y = a.zf + 0.05;
      const p = walk(walk(start, foot), end);
      assert.ok(Math.abs(p.y - a.zt) < 0.05, `${b.id} stair ${a.side}: up at ${p.y.toFixed(2)} (to ${a.zt})`);
      assert.ok(Math.hypot(p.x - end.x, p.z - end.z) < 0.12, `${b.id} stair ${a.side}: off at the top`);
      assert.ok(a.rise <= INTERIOR.stair.maxRise + 1e-6 && a.rise < 0.55, 'each step within a step');
      n++;
    }
  }
  assert.ok(n >= 5, `${n} stairs`);
});

test('every ladder goes up through an open hatch onto the floor or roof above', () => {
  let n = 0;
  for (const b of P.BUILDINGS) {
    const g = B.groups[b.id];
    for (const spec of g.userData.ladders) {
      const l = ladderEntry(g, spec);
      // standing at its foot on the floor; clear overhead up through the hatch; a floor where it lets you off
      assert.ok(Math.abs(solids.ground(l.stand.x, l.stand.z, l.y0 + 0.1) - l.y0) < 0.05, `${b.id} ladder foot`);
      const up = l.standAt(l.top - 0.5);
      assert.ok(solids.ceilingAt(up.x, up.z, l.y0 + 0.3) > l.top + 0.5, `${b.id} ladder: the hatch is open`);
      assert.ok(Math.abs(solids.ground(l.exit.x, l.exit.z, l.top + 0.3) - l.top) < 0.05, `${b.id} ladder: off onto ${l.top.toFixed(2)}`);
      // (the climber faces the wall)
      const into = l.foot.clone().add(l.dir.clone().multiplyScalar(0.25));
      assert.ok(solids.ray(new THREE.Vector3(into.x, l.y0 + 0.4, into.z).addScaledVector(l.dir, -0.3), l.dir, 0.6) < Infinity, `${b.id} ladder against a wall`);
      n++;
    }
  }
  assert.ok(n >= 30, `${n} ladders`);
});

test('nearly every building has a way onto its roof, and every upper floor a way up to it', () => {
  let roofs = 0;
  for (const b of P.BUILDINGS) {
    const d = design(b);
    if (d.access.some((a) => Math.abs(a.zt - d.blocks[a.b].h - 0.012) < 0.02) || d.extras.some((e) => e.kind === 'stair')) roofs++;
    for (const s of d.slabs) assert.ok(d.access.some((a) => a.b === s.b && Math.abs(a.zt - s.z) < 1e-6), `${b.id}: a way up to the floor at ${s.z}`);
  }
  assert.ok(roofs >= P.BUILDINGS.length - 6, `${roofs} of ${P.BUILDINGS.length} roofs`);
});

test('the game puts the ladders in the Solids', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(src, /for \(const l of dessert\.ladders\(\)\) solids\.ladders\.push\(l\)/);
  void sideLine;
});
