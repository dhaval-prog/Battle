// Battle royale loot (src/game/loot.js) and armour (src/player/vitals.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { rollLoot, reachable, ITEMS, PICK_RANGE } from '../src/game/loot.js';
import { Vitals, ARMOR, GUN_AMMO, MAX_HP } from '../src/player/vitals.js';

const spots = Array.from({ length: 300 }, (_, i) => ({ x: i * 3, y: 0, z: 0, district: ['base', 'village', 'market'][i % 3] }));

test('loot: same seed, same items; every kind turns up; the base has more armour than the village', () => {
  const a = rollLoot(spots, { seed: 4 }), b = rollLoot(spots, { seed: 4 });
  assert.deepEqual(a, b);
  for (const k of Object.keys(ITEMS)) assert.ok(a.some((it) => it.kind === k), k);
  assert.ok(a.length > 200 && a.length < 400);
  const many = (d, kinds) => {
    let n = 0, all = 0;
    for (let s = 1; s < 30; s++) for (const it of rollLoot(spots.filter((p) => p.district === d), { seed: s })) { all++; n += kinds.includes(it.kind); }
    return n / all;
  };
  assert.ok(many('base', ['vest', 'helmet']) > many('village', ['vest', 'helmet']) * 1.5);
});

test('pickup reach: near, on the same floor; the nearest usable one', () => {
  const items = [{ x: 0, y: 0, z: 0, kind: 'vest' }, { x: 1, y: 0, z: 0, kind: 'grenade' }, { x: 0.3, y: 3.2, z: 0, kind: 'medkit' }];
  assert.equal(reachable(items, 0.1, 0, 0, () => true), 0);
  assert.equal(reachable(items, 0.1, 0, 0, (k) => k !== 'vest'), 1);
  assert.equal(reachable(items, 0.3, 0, 0, (k) => k === 'medkit'), -1); // (on the floor above)
  assert.equal(reachable(items, PICK_RANGE + 1.1, 0, 0, () => true), -1);
  items[0].taken = true;
  assert.equal(reachable(items, 0, 0, 0, () => true), 1);
});

test('items: taken only when of use', () => {
  const v = new Vitals();
  assert.equal(ITEMS.medkit.apply(v), false); // full health
  v.hp = 30; assert.equal(ITEMS.medkit.apply(v), true); assert.equal(v.hp, 90);
  assert.equal(ITEMS.vest.apply(v), true); assert.equal(v.armor, ARMOR.vest); assert.equal(ITEMS.vest.apply(v), false);
  assert.equal(ITEMS.helmet.apply(v), true); assert.equal(ITEMS.helmet.apply(v), false);
  const r = v.reserve; assert.equal(ITEMS.tommyAmmo.apply(v), true); assert.equal(v.reserve, r + 50);
  v.reserve = GUN_AMMO.tommy.reserve * 2; assert.equal(ITEMS.tommyAmmo.apply(v), false); // full
  assert.equal(ITEMS.pistolAmmo.apply(v), true); assert.equal(v.stash.pistol.reserve, GUN_AMMO.pistol.reserve + 24);
  v.useGun('pistol'); assert.equal(v.reserve, GUN_AMMO.pistol.reserve + 24);
  v.grenades = 8; assert.equal(ITEMS.grenade.apply(v), false);
});

test('armour: the vest soaks bullets until it is spent; helmet halves head hits; blasts and falls pierce', () => {
  const v = new Vitals();
  v.armor = 20;
  assert.equal(v.damage(20, { pierce: false }), 20 - 20 * ARMOR.soak);
  assert.ok(Math.abs(v.armor - (20 - 20 * ARMOR.soak)) < 1e-9);
  v.hp = MAX_HP; v.damage(40, { pierce: false }); // the vest's last 9 points, then health
  assert.equal(v.armor, 0); assert.equal(v.hp, MAX_HP - (40 - 9));
  v.hp = MAX_HP; v.helmet = true; v.damage(30, { pierce: false, head: true });
  assert.equal(v.hp, MAX_HP - 15);
  v.hp = MAX_HP; v.armor = 100; v.damage(30, { pierce: true });
  assert.equal(v.hp, MAX_HP - 30); assert.equal(v.armor, 100);
  v.hp = MAX_HP; v.damage(30); // (default: straight to health)
  assert.equal(v.hp, MAX_HP - 30);
});
