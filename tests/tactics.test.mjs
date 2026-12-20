import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { planSquad, lobVelocity, flankPoint, strength } from '../src/ai/tactics.js';

// An open room: nothing blocks sight.
const open = { ray: () => Infinity };
const bot = (x, z, hp = 100) => ({ root: { position: new THREE.Vector3(x, 0, z) }, ctl: { crouched: false, sky: null }, dead: false, hp, armed: true,
  get cb() { return { pos: this.root.position, alive: true, hp: this.hp, armed: true }; } });
const foe = (x, z, hp = 100) => ({ pos: new THREE.Vector3(x, 0, z), alive: true, hp });

test('tactics: focus on the most hurt enemy, roles and stance', () => {
  const squad = [bot(0, 0), bot(2, 0), bot(-2, 0)];
  const foes = [foe(0, 20, 100), foe(4, 22, 30)];
  const r = planSquad(squad, foes, squad.map((b) => b.cb), open, {});
  assert.equal(r.focus, foes[1], 'the hurt one');
  assert.equal(r.stance, 'push', '3 whole against 1.3');
  const roles = squad.map((b) => b.tac.role).sort();
  assert.deepEqual(roles, ['assault', 'flank', 'flank']);
  const flanks = squad.filter((b) => b.tac.role === 'flank').map((b) => b.tac.flank).sort();
  assert.deepEqual(flanks, [-1, 1], 'one each side');
});

test('tactics: outnumbered, they regroup (and not forever)', () => {
  const squad = [bot(0, 0, 40)];
  const foes = [foe(0, 20), foe(3, 20), foe(-3, 20)];
  const st = {};
  assert.equal(planSquad(squad, foes, squad.map((b) => b.cb), open, st).stance, 'regroup');
  let s;
  for (let i = 0; i < 30; i++) s = planSquad(squad, foes, squad.map((b) => b.cb), open, st, 0.7).stance;
  assert.equal(s, 'hold');
  assert.ok(strength(foes) > strength(squad.map((b) => b.cb)));
});

test('tactics: shared eyes remember where an enemy was last seen', () => {
  const squad = [bot(0, 0)], f = foe(5, 10), st = {};
  planSquad(squad, [f], squad.map((b) => b.cb), open, st);
  assert.deepEqual([squad[0].tac.seenAt.x, squad[0].tac.seenAt.z], [5, 10]);
  f.pos.set(9, 0, 9);
  planSquad(squad, [f], squad.map((b) => b.cb), { ray: () => 0 }, st, 0.7); // (now out of sight)
  assert.deepEqual([squad[0].tac.seenAt.x, squad[0].tac.seenAt.z], [5, 10]);
  assert.ok(squad[0].tac.seenAgo >= 0.7);
});

test('tactics: a lob lands where it was aimed', () => {
  const from = { x: 0, y: 1.5, z: 0 }, to = { x: 12, y: 0.2, z: -5 }, v = lobVelocity(from, to);
  const d = Math.hypot(to.x, to.z), T = d / Math.hypot(v.x, v.z);
  assert.ok(Math.abs(from.y + v.y * T - 0.5 * 9.81 * T * T - to.y) < 1e-9);
  assert.ok(v.y > 0, 'an arc, up first');
});

test('tactics: flank points lie either side, at the range', () => {
  const t = { x: 0, z: 0 }, from = { x: 0, z: -20 };
  const a = flankPoint(t, from, 1, 10), b = flankPoint(t, from, -1, 10);
  assert.ok(Math.abs(Math.hypot(a.x, a.z) - 10) < 1e-9);
  assert.ok(a.x * b.x < 0, 'opposite sides');
  assert.ok(a.z < 0 && b.z < 0, 'still on the squad\'s side of it');
});

test('tactics: holding, they move up by turns; pushing or out of time, all of them', () => {
  const squad = [bot(0, 0), bot(2, 0), bot(-2, 0)];
  const foes = [foe(0, 20), foe(3, 20), foe(-3, 20)];
  const st = {};
  const movers = new Set();
  for (let i = 0; i < 12; i++) {
    const r = planSquad(squad, foes, squad.map((b) => b.cb), open, st, 0.7);
    assert.equal(r.stance, 'hold');
    const now = squad.filter((b) => b.tac.move);
    assert.equal(now.length, 1, 'one moves at a time');
    movers.add(now[0]);
  }
  assert.ok(movers.size >= 2, 'the turn passes on');
  st.urgent = true;
  const r = planSquad(squad, foes, squad.map((b) => b.cb), open, st, 0.7);
  assert.equal(r.stance, 'push', 'the clock: they go and win it');
  assert.ok(squad.every((b) => b.tac.move));
});
