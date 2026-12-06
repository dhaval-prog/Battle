import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../src/room.js';
import { MAX_PLAYERS, GUN, HEAD_MULT, POSTURE, bodyHit } from '../../src/net/protocol.js';

// A room on a clock we move by hand.
function room() {
  let t = 1000;
  const r = new Room({ now: () => t, random: () => 0 });
  r.tick = (ms) => { t += ms; };
  return r;
}
// Player at (x, z) on the ground (first state after spawn is placed anywhere near the spawn; then walked).
function put(r, id, x, z) {
  const p = r.players.get(id);
  p.pos = [x, 0, z]; p.placed = true; p.history = [{ t: r.now(), pos: [x, 0, z], k: POSTURE.stand }];
}
const st = (p, o = {}) => ({ t: 'st', p, f: 0, pi: 0, c: 'run_forward', u: null, k: 0, a: 0, g: 'tommy', rtt: 60, ...o });

test('room: join, names, full at MAX_PLAYERS, leave frees the number', () => {
  const r = room();
  const a = r.join('Ann'), b = r.join('');
  assert.equal(a.player.name, 'Ann');
  assert.equal(b.player.name, 'Player 2');
  assert.deepEqual(b.welcome.players.map(([, n]) => n), ['Ann', 'Player 2']);
  assert.equal(r.join('<script>').player.name, 'script');
  for (let i = r.players.size; i < MAX_PLAYERS; i++) assert.ok(r.join());
  assert.equal(r.join(), null);
  r.leave(b.player.id);
  assert.equal(r.join().player.name, 'Player 2');
});

test('room: moves are accepted at running speed, a teleport is put back', () => {
  const r = room(), { player: p } = r.join();
  const s0 = [p.pos[0] + 1, 2.3, p.pos[2]]; // first after spawn: near the spawn point, any height
  r.receive(p.id, st(s0));
  assert.deepEqual(p.pos, s0);
  r.tick(50);
  assert.equal(r.receive(p.id, st([s0[0] + 0.3, 2.3, s0[2]])).reply.length, 0); // 6 m/s
  r.tick(50);
  const far = r.receive(p.id, st([s0[0] + 20, 2.3, s0[2]]));
  assert.equal(far.reply[0].t, 'fix');
  assert.equal(p.pos[0], s0[0] + 0.3);
  // Junk is ignored.
  r.receive(p.id, { t: 'st', p: [1, 'x', 2] });
  r.receive(p.id, st([s0[0] + 0.3, 2.3, s0[2]], { c: 'x'.repeat(200), k: 9, g: 'bazooka' }));
  assert.equal(p.c, 'run_forward'); assert.equal(p.k, 0); assert.equal(p.g, null);
});

test('room: a real hit does the gun damage (head more); a miss or a dead target does nothing', () => {
  const r = room(), a = r.join().player, b = r.join().player;
  put(r, a.id, 0, 0); put(r, b.id, 0, -20);
  const shot = (o = {}) => r.receive(a.id, { t: 'shot', from: [0, 1.4, 0], dir: [0, 0, -1], g: 'tommy', wall: 300, hit: b.id, head: false, ...o });
  let out = shot();
  assert.equal(b.hp, 100 - GUN.tommy.damage);
  assert.ok(out.all.some((m) => m.t === 'shot') && out.reply.some((m) => m.t === 'hit' && m.target === b.id));
  r.tick(200);
  shot({ from: [0, 1.6, 0], dir: [0, 0.008, -1], head: true }); // up at the head
  assert.ok(Math.abs(b.hp - (100 - GUN.tommy.damage * (1 + HEAD_MULT))) < 0.2);
  r.tick(200);
  const hp = b.hp;
  shot({ dir: [1, 0, -1] }); // well wide
  assert.equal(b.hp, hp);
  r.tick(200);
  shot({ wall: 5 }); // the shooter's own game says it stopped at a wall 5 m out
  assert.equal(b.hp, hp);
  b.hp = 1; r.tick(200);
  out = shot();
  assert.equal(b.alive, false);
  assert.ok(out.all.some((m) => m.t === 'kill' && m.target === b.id && m.by === a.id));
  r.tick(200);
  shot();
  assert.equal(b.hp, 0);
});

test('room: no firing faster than the gun, or from somewhere else', () => {
  const r = room(), a = r.join().player, b = r.join().player;
  put(r, a.id, 0, 0); put(r, b.id, 0, -20);
  for (let i = 0; i < 40; i++) r.receive(a.id, { t: 'shot', from: [0, 1.4, 0], dir: [0, 0, -1], g: 'pistol', wall: 300, hit: b.id }); // all in the same instant
  const most = Math.ceil(1 / GUN.pistol.interval * 1.15) + 1;
  assert.ok(b.hp >= 100 - most * GUN.pistol.damage - 1e-9 && b.hp < 100);
  r.tick(2000);
  const hp = b.hp;
  r.receive(a.id, { t: 'shot', from: [10, 1.4, -10], dir: [-1, 0, -1], g: 'tommy', wall: 300, hit: b.id }); // not where a is
  assert.equal(b.hp, hp);
});

test('room: lag compensation: a hit where the target was on the shooter\'s screen counts', () => {
  const r = room(), a = r.join().player, b = r.join().player;
  put(r, a.id, 0, 0); put(r, b.id, 0, -20);
  r.receive(a.id, st([0, 0, 0], { rtt: 100 }));
  // b runs sideways 6 m/s; the shooter (100 ms ping, sees others 100 ms behind) shoots where b was 150 ms ago.
  for (let i = 1; i <= 10; i++) { r.tick(50); r.receive(b.id, st([0.3 * i, 0, -20])); }
  const was = r.posAt(b, r.now() - 150).pos;
  assert.ok(Math.abs(was[0] - 2.1) < 0.01);
  r.receive(a.id, { t: 'shot', from: [0, 1.2, 0], dir: [was[0] / 20, 0, -1], g: 'tommy', wall: 300, hit: b.id });
  assert.equal(b.hp, 100 - GUN.tommy.damage);
});

test('room: grenades hurt everyone near (the thrower too), 4 a life; falls hurt; respawn after a wait', () => {
  const r = room(), a = r.join().player, b = r.join().player, c = r.join().player;
  put(r, a.id, 0, 0); put(r, b.id, 3, 0); put(r, c.id, 40, 0);
  const out = r.receive(a.id, { t: 'boom', at: [1.5, 0.2, 0] });
  assert.ok(a.hp < 100 && b.hp < 100 && c.hp === 100);
  assert.ok(out.reply.some((m) => m.t === 'hit' && m.target === a.id), 'the thrower hears of its own damage');
  for (let i = 0; i < 5; i++) r.receive(a.id, { t: 'boom', at: [30, 0, 0] });
  assert.equal(a.grenades, 0);
  r.receive(a.id, { t: 'boom', at: [400, 0, 0] }); // out of reach anyway
  r.receive(b.id, { t: 'self', dmg: 500, why: 'fall' });
  assert.equal(b.alive, false);
  assert.equal(r.receive(b.id, { t: 'respawn' }).reply.length, 0); // too soon
  r.tick(3100);
  const back = r.receive(b.id, { t: 'respawn' });
  assert.ok(b.alive && b.hp === 100 && back.reply[0].t === 'spawn' && back.all[0].t === 'spawn');
  r.receive(b.id, { t: 'self', dmg: -50 });
  assert.equal(b.hp, 100);
});

test('room: snapshot and the shared body test', () => {
  const r = room(), a = r.join('A').player;
  put(r, a.id, 1.234, -5.678);
  const s = r.snapshot();
  assert.deepEqual(s.pl[0].slice(0, 4), [a.id, 1.23, 0, -5.68]);
  // Prone: low and wide; a shot at chest height passes over.
  assert.equal(bodyHit([0, 0, -10], POSTURE.prone, [0, 1.2, 0], [0, 0, -1], 100), null);
  assert.ok(bodyHit([0, 0, -10], POSTURE.prone, [0, 0.3, 0], [0, 0, -1], 100));
});

test('room: bandages heal, one at a time, 5 a life, never over full', () => {
  const r = room(), a = r.join().player;
  a.hp = 50;
  assert.equal(r.receive(a.id, { t: 'heal' }).reply[0].hp, 65);
  assert.equal(r.receive(a.id, { t: 'heal' }).reply.length, 0); // (too soon)
  for (let i = 0; i < 6; i++) { r.tick(4000); r.receive(a.id, { t: 'heal' }); }
  assert.equal(a.hp, 100);
  assert.equal(a.bandages, 0);
});
