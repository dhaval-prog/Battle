import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../src/room.js';
import { Forest } from '../src/forest.js';
import { MapCollision } from '../src/map.js';
import { packMap } from '../../src/net/mapdata.js';
import { GUN, POSTURE } from '../../src/net/protocol.js';
import { FOREST_RULES, forestBlast, shotDamage } from '../../src/world/forestRules.js';

// A made-up map: one tree's trunk, a square post 0.8 m wide and 4 m high at (0, -10). Its 8 triangles are all the
// map's, so they're 0..7 in the file.
function world() {
  const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
  const x0 = -0.4, x1 = 0.4, z0 = -10.4, z1 = -9.6, h = 4;
  const pos = [
    ...quad([x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1]), ...quad([x0, 0, z0], [x1, 0, z0], [x1, h, z0], [x0, h, z0]),
    ...quad([x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0]), ...quad([x1, 0, z0], [x1, 0, z1], [x1, h, z1], [x1, h, z0]),
  ];
  const map = new MapCollision(packMap({ pos, see: new Array(8).fill(0) }));
  const table = { hash: map.hash, items: [{ k: 'tree', hp: FOREST_RULES.hp.tree, p: [0, 0, -10], r: 0.4, h: 18, t: [0, 1, 2, 3, 4, 5, 6, 7] }] };
  let t = 1000;
  const r = new Room({ now: () => t, random: () => 0, map, forest: new Forest(table, map) });
  r.tick = (ms) => { t += ms; };
  return { r, map };
}
function put(r, id, x, z) {
  const p = r.players.get(id);
  p.pos = [x, 0, z]; p.placed = true; p.history = [{ t: r.now(), pos: [x, 0, z], k: POSTURE.stand }];
}
const shot = (dir, o = {}) => ({ t: 'shot', from: [0, 1.5, 0], dir, g: 'tommy', hit: null, head: false, tree: 0, ...o });
const trees = (out) => out.all.filter((m) => m.t === 'tree');

test('forest: a shot into a tree hurts it for everyone; enough fell it and it stops nothing', () => {
  const { r, map } = world(), { player: a } = r.join('A');
  put(r, a.id, 0, 0);
  let out = r.receive(a.id, shot([0, 0, -1]));
  assert.deepEqual(trees(out)[0].d, [[0, FOREST_RULES.hp.tree - GUN.tommy.damage]]);
  assert.ok(out.reply.some((m) => m.t === 'tree')); // (the shooter's game too)
  assert.ok(!map.clear([0, 1.5, 0], [0, 1.5, -12], 'shot'));
  // A shot that says so but doesn't go near it: nothing.
  r.tick(1000);
  assert.equal(trees(r.receive(a.id, shot([1, 0, 0]))).length, 0);
  for (let n = 1; ; n++) {
    r.tick(200);
    out = r.receive(a.id, shot([0, 0, -1]));
    const d = trees(out)[0].d[0];
    if (d[1] === 0) break;
    assert.ok(n < 200);
  }
  assert.ok(map.clear([0, 1.5, 0], [0, 1.5, -12], 'shot'));
  assert.ok(map.clear([0, 0.95, 0], [0, 0.95, -12], 'body'));
  r.tick(200);
  assert.equal(trees(r.receive(a.id, shot([0, 0, -1]))).length, 0); // (already down)
  // Joining now: told it's down.
  assert.deepEqual(r.join('B').welcome.trees, [[0, 0]]);
});

test('forest: a grenade hurts trees near it by how near; a new match puts them back', () => {
  const { r, map } = world(), { player: a } = r.join('A'), { player: b } = r.join('B');
  put(r, a.id, 0, -2); put(r, b.id, 30, 30);
  const out = r.receive(a.id, { t: 'boom', at: [0, 0.2, -6] });
  const m = trees(out)[0];
  assert.equal(m.b, 1);
  const want = forestBlast({ kind: 'tree', pos: { x: 0, y: 0, z: -10 }, r: 0.4, h: 18 }, { x: 0, y: 0.2, z: -6 });
  assert.ok(want > 0);
  assert.equal(m.d[0][1], Math.round((FOREST_RULES.hp.tree - want) * 10) / 10);
  assert.equal(trees(r.receive(a.id, { t: 'boom', at: [0, 0.2, 30] })).length, 0); // (far off)
  // Felled, then a new match: whole again, and solid.
  r.forest.damage(0, 1e4);
  assert.ok(map.clear([0, 1.5, 0], [0, 1.5, -12], 'shot'));
  r.receive(a.id, { t: 'start' });
  assert.equal(r.forest.items[0].hp, FOREST_RULES.hp.tree);
  assert.ok(!map.clear([0, 1.5, 0], [0, 1.5, -12], 'shot'));
  assert.deepEqual(r.join('C').welcome.trees, []);
});

test('forest: the real table matches the real map', async () => {
  const { readFileSync } = await import('node:fs');
  const bytes = readFileSync(new URL('../map/collision.bin', import.meta.url));
  const table = JSON.parse(readFileSync(new URL('../map/forest.json', import.meta.url), 'utf8'));
  const map = new MapCollision(bytes);
  assert.equal(table.hash, map.hash);
  const f = new Forest(table, map);
  assert.ok(f.items.length > 50);
  const trunks = f.items.filter((it) => it.kind === 'tree' && it.tris.length); // (young trees have nothing solid)
  assert.ok(trunks.length > 40 && trunks.every((it) => it.box));
  assert.ok(f.items.filter((it) => it.kind === 'rock').every((it) => it.tris.length));
  // (each tree's triangles stand where the tree does)
  for (const it of trunks) assert.ok(Math.hypot((it.box[0] + it.box[3]) / 2 - it.pos.x, (it.box[2] + it.box[5]) / 2 - it.pos.z) < it.r + 1.5);
});

test('forest: the TV unit\'s boards: one shot breaks a piece, a grenade only those near it', async () => {
  const { readFileSync } = await import('node:fs');
  const table = JSON.parse(readFileSync(new URL('../map/forest.json', import.meta.url), 'utf8'));
  const planks = table.items.filter((o) => o.k === 'plank');
  assert.ok(planks.length > 100);
  assert.ok(planks.every((o) => o.hp === FOREST_RULES.hp.plank && o.t.length === 12)); // (each a box: 12 triangles)
  assert.ok(Object.values(GUN).filter((g) => g.damage && !g.pellets).every((g) => g.damage >= FOREST_RULES.hp.plank)); // (a single bullet)
  const f = new Forest(table), i = table.items.indexOf(planks[0]);
  assert.equal(f.damage(i, GUN.tommy.damage)[1], 0);
  const p = planks[200].p, out = f.blast([p[0] - 1, p[1], p[2]]).filter(([j]) => table.items[j].k === 'plank'); // (a tree near it may be hurt too)
  assert.ok(out.length > 5 && out.length < planks.length / 3);
});

test('town: walls, barriers and buildings break; a wall piece comes down with the one under it; the fuel stop goes up', async () => {
  const { readFileSync } = await import('node:fs');
  const bytes = readFileSync(new URL('../map/collision.bin', import.meta.url));
  const table = JSON.parse(readFileSync(new URL('../map/forest.json', import.meta.url), 'utf8'));
  const map = new MapCollision(bytes), forest = new Forest(table, map);
  const kinds = (k) => forest.items.map((it, i) => [it, i]).filter(([it]) => it.kind === k);
  for (const k of ['wall', 'barrier', 'house', 'station']) assert.ok(kinds(k).length, k);
  for (const [it] of [...kinds('wall'), ...kinds('barrier'), ...kinds('house')]) assert.ok(it.tris.length && it.foot && it.hp === FOREST_RULES.town[it.kind]);
  // A bullet does a part of its damage to them (the room scales it: shotDamage).
  const [bar, bi] = kinds('barrier')[0];
  assert.deepEqual(forest.damage(bi, shotDamage(bar, GUN.tommy.damage)), [bi, Math.round((bar.max - shotDamage(bar, GUN.tommy.damage)) * 10) / 10]);
  // A stacked wall piece falls with the one under it.
  const [top, ti] = forest.items.map((it, i) => [it, i]).find(([it]) => it.on >= 0);
  const d = forest.damage(top.on, 1e4);
  assert.ok(Array.isArray(d[0]) && d.some(([j, hp]) => j === ti && hp === 0));
  // A grenade beside a house hurts it; next to the fuel stop, the room blows it up: the blast hurts the one near it.
  const [st, si] = kinds('station')[0];
  let t = 1000;
  const r = new Room({ now: () => t, random: () => 0, map, forest });
  const { player: a } = r.join('A'), { player: b } = r.join('B');
  put(r, a.id, st.pos.x + st.foot[0] + 20, st.pos.z); put(r, b.id, st.pos.x + st.foot[0] + 3, st.pos.z);
  r.players.get(a.id).grenades = 9;
  st.hp = 10;
  const out = r.receive(a.id, { t: 'boom', at: [st.pos.x + st.foot[0] + 0.5, 0.3, st.pos.z] });
  assert.ok(trees(out).some((m) => m.d.some(([j, hp]) => j === si && hp === 0)));
  assert.equal(out.all.filter((m) => m.t === 'boom').length, 2); // (the grenade, then the fuel stop)
  assert.ok(r.players.get(b.id).hp < 100);
});

// A house: a wall 6 m wide, 3 m high and 0.3 m thick across z = -5 (its faces cut in two triangles each: 12).
function house() {
  const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
  const x0 = -3, x1 = 3, z0 = -5.15, z1 = -4.85, h = 3;
  const pos = [
    ...quad([x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1]), ...quad([x0, 0, z0], [x1, 0, z0], [x1, h, z0], [x0, h, z0]),
    ...quad([x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0]), ...quad([x1, 0, z0], [x1, 0, z1], [x1, h, z1], [x1, h, z0]),
    ...quad([x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]), ...quad([x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]),
  ];
  const map = new MapCollision(packMap({ pos, see: new Array(12).fill(0) }));
  const table = { hash: map.hash, items: [{ k: 'house', hp: 1e6, p: [0, 0, -5], r: 3, h: 3, t: [...Array(12).keys()], f: [3, 0.15, 0] }] };
  let t = 1000;
  const r = new Room({ now: () => t, random: () => 0, map, forest: new Forest(table, map) });
  return { r, map };
}

test('a grenade against a house wall blows a hole through it, there to walk and shoot through; whole again next match', () => {
  const { r, map } = house(), { player: a } = r.join('A');
  r.join('B');
  put(r, a.id, 0, 0);
  const through = () => map.clear([0, 0.9, -3], [0, 0.9, -7], 'shot');
  assert.ok(!through());
  r.receive(a.id, { t: 'boom', at: [0, 0.1, -4.4] }); // (on the ground, 0.45 m in front of it)
  assert.ok(through(), 'the hole: a shot goes through');
  assert.ok(!map.clear([2.7, 0.9, -3], [2.7, 0.9, -7], 'shot'), 'the wall beside it still stands');
  assert.ok(!map.clear([0, 2.8, -3], [0, 2.8, -7], 'shot'), 'and over it');
  const hole = r.forest.items[0].tris.length;
  assert.ok(hole > 12, 'the pieces round the hole are the house');
  // Far from the wall: no hole.
  r.receive(a.id, { t: 'boom', at: [2, 0.1, -1] });
  assert.equal(r.forest.items[0].tris.length, hole);
  // A new match: whole again.
  r.match = null; r._start(a, { all: [], reply: [] });
  assert.ok(!through());
  assert.equal(r.forest.items[0].tris.length, 12);
});
