import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../src/room.js';
import { MAX_PLAYERS, GUN, HEAD_MULT, POSTURE, MODES, bodyHit } from '../../src/net/protocol.js';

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
  assert.deepEqual(b.welcome.players.map(([, , c]) => c), ['cyborg', 'cyborg']);
  assert.equal(r.join('Bo', 'nini').player.body, 'cyborg'); // (Nini is gone)
  assert.equal(r.join('Di', '', '', 'mohawk.1c1410.<b>tank').player.look, 'mohawk.1c1410.btank');
  assert.equal(r.join('Cy', 'soldier').player.body, 'cyborg');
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
  assert.equal(r.receive(p.id, st([s0[0] + 0.68, 2.3, s0[2]])).reply.length, 0); // the sprint: 7.6 m/s
  r.tick(50);
  assert.equal(r.receive(p.id, st([s0[0] + 0.3, 2.3, s0[2]])).reply.length, 0); // (back: 7.6 m/s)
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

// ---- with a map (server/test/scene.mjs: a wall across z = -10, a platform 3 m up at x 10..14, a climb path at x 20)
import { scene } from './scene.mjs';
function mroom() {
  let t = 1000;
  const r = new Room({ now: () => t, random: () => 0, map: scene() });
  r.tick = (ms) => { t += ms; };
  return r;
}
function mput(r, id, x, y, z) {
  put(r, id, x, z);
  const p = r.players.get(id);
  p.pos[1] = y; p.history[0].pos[1] = y; p.groundY = y; p.lastGround = [x, y, z]; p.air = 0;
}

test('room + map: a wall stops the shot (whatever the shooter says), and a gun through a wall hits nothing', () => {
  const r = mroom(), a = r.join().player, b = r.join().player;
  mput(r, a.id, 0, 0, 0); mput(r, b.id, 0, 0, -20);
  const out = r.receive(a.id, { t: 'shot', from: [0, 1.4, -0.6], dir: [0, 0, -1], g: 'tommy', wall: 300, hit: b.id, head: false });
  assert.equal(b.hp, 100);
  assert.ok(Math.abs(out.all.find((m) => m.t === 'shot').end - 9.4) < 0.01); // (the tracer ends at the wall)
  r.tick(200);
  // B on this side of the wall: hit.
  mput(r, b.id, 0, 0, -8);
  r.receive(a.id, { t: 'shot', from: [0, 1.4, -0.6], dir: [0, 0, -1], g: 'tommy', hit: b.id, head: false });
  assert.equal(b.hp, 100 - GUN.tommy.damage);
  r.tick(200);
  // A against the wall with the muzzle poked through it, at B behind it.
  mput(r, a.id, 0, 0, -9.8); mput(r, b.id, 0, 0, -20);
  r.receive(a.id, { t: 'shot', from: [0, 1.4, -10.4], dir: [0, 0, -1], g: 'tommy', hit: b.id, head: false });
  assert.equal(b.hp, 100 - GUN.tommy.damage); // (unchanged)
});

test('room + map: a move through a wall, into a floor, or up into the air is put back; a climb path is climbed', () => {
  const r = mroom(), p = r.join().player;
  mput(r, p.id, 0, 0, -9.6);
  const move = (pos, o) => { r.tick(50); return r.receive(p.id, st(pos, o)).reply[0]; };
  assert.equal(move([0, 0, -9.8]), undefined); // up to the wall: fine
  assert.deepEqual(move([0, 0, -10.2]).p, [0, 0, -9.8]); // through it: back
  assert.deepEqual(move([0, 0, -10.2], { k: POSTURE.prone }).p, [0, 0, -9.8]); // lying down too
  // A low wall (1.5 m: climbed over) is fine; a high one (3 m) isn't.
  mput(r, p.id, 0, 0, -14.6);
  assert.equal(move([0, 0, -14.8]), undefined);
  assert.equal(move([0, 0.8, -15.2]), undefined);
  mput(r, p.id, 0, 0, -9.8);
  assert.deepEqual(move([0, 0.8, -10.2]).p, [0, 0, -9.8]);
  // Standing on the platform: on the ground (a jump from there is measured from it).
  mput(r, p.id, 12, 3, 0);
  assert.equal(move([12.2, 3, 0]), undefined);
  assert.equal(p.groundY, 3);
  // Off the ground: a jump (1.6 m) is fine, and so is being carried up 3.8 m catching a ledge out of one and
  // climbing it; rising 4.4 m isn't (back to the floor last stood on).
  mput(r, p.id, 30, 0, 0);
  for (const y of [0.5, 1.0, 1.4, 1.6, 1.4, 1.0, 0.5, 0]) assert.equal(move([30, y, 0]), undefined);
  for (const y of [0.6, 1.2, 1.6, 1.7, 2.4, 3.1, 3.8, 3.1, 2.0, 0.8, 0]) assert.equal(move([30, y, 0]), undefined);
  let back;
  for (let y = 0.4; y <= 4.4 && !back; y += 0.4) back = move([30, y, 0]);
  assert.deepEqual(back.p, [30, 0, 0]);
  // Hanging 1 m up for over 4 s: back down.
  mput(r, p.id, 30, 0, 0);
  move([30, 1, 0]);
  let fixed = null;
  for (let i = 0; i < 100 && !fixed; i++) fixed = move([30, 1, 0]);
  assert.ok(fixed && r.now() > 4000);
  // Up the climb (6 m) and off at the top: fine.
  mput(r, p.id, 20, 0, 0);
  for (let y = 0.05; y <= 6; y += 0.06) assert.equal(move([20, y, 0]), undefined);
  assert.equal(move([20, 6, 0.5]), undefined);
  // Under the field: back.
  mput(r, p.id, 30, 0, 0);
  assert.deepEqual(move([30, -2.5, 0]).p, [30, 0, 0]);
});

test('room: what a player wears is checked and shared in the snapshot', () => {
  const r = room(), { player: p } = r.join();
  const s0 = [p.pos[0] + 1, 0, p.pos[2]];
  r.receive(p.id, st(s0, { hm: 'helmet6', ar: 'armor6' }));
  assert.deepEqual(r.snapshot().pl[0].slice(13, 15), ['helmet6', 'armor6']);
  r.tick(50);
  r.receive(p.id, st(s0, { hm: 'helmet3', ar: 'armor1' }));
  assert.deepEqual(r.snapshot().pl[0].slice(13, 15), [null, null]);
  r.tick(50);
  r.receive(p.id, st(s0, { hm: 'helmet8' }));
  assert.deepEqual(r.snapshot().pl[0].slice(13, 15), ['helmet8', null]);
});

test('room: the scope on a player\'s gun is checked and shared in the snapshot', () => {
  const r = room(), { player: p } = r.join();
  const s0 = [p.pos[0] + 1, 0, p.pos[2]];
  r.receive(p.id, st(s0, { o: 8 }));
  assert.equal(r.snapshot().pl[0][16], 8);
  r.tick(50);
  r.receive(p.id, st(s0, { o: 3 })); // (no such scope)
  assert.equal(r.snapshot().pl[0][16], 0);
  r.tick(50);
  r.receive(p.id, st(s0, {}));
  assert.equal(r.snapshot().pl[0][16], 0);
});

test('match: the owner Ready starts it (2+ players), kills count, it ends on time or when one is left', () => {
  const r = room();
  const a = r.join('Ann', 'cyborg', 'time').player;
  const w = r.join('Bo').welcome, b = [...r.players.values()][1];
  assert.equal(w.owner, a.id);
  assert.equal(w.match, null); // (not until Ready)
  let out = r.receive(b.id, { t: 'start' });
  assert.equal(r.match ?? null, null); // (only the owner)
  out = r.receive(a.id, { t: 'start' });
  assert.ok(out.all.some((m) => m.t === 'go') && out.reply.some((m) => m.t === 'go'));
  assert.equal(r.matchInfo().left, MODES.time.ms);
  // Everyone may come in by plane now: high up, through walls, fast.
  r.tick(100);
  assert.equal(r.receive(b.id, { t: 'st', p: [10, 20, 10], sky: 1 }).reply.length, 0);
  assert.equal(b.sky, 1);
  r.tick(100);
  r.receive(b.id, { t: 'st', p: [10.5, 19, 10], sky: 2 });
  assert.deepEqual(b.pos, [10.5, 19, 10]);
  // A slow fall goes on after the drop's time, but only down.
  r.tick(40000);
  r.receive(b.id, { t: 'st', p: [10.6, 12, 10], sky: 2 });
  assert.equal(b.pos[1], 12);
  assert.equal(r.receive(b.id, { t: 'st', p: [10.6, 15, 10], sky: 2 }).reply[0]?.t, 'fix'); // (up: no)
  r.receive(b.id, { t: 'st', p: [10.6, 0, 10] }); // down
  assert.equal(b.sky, 0); assert.equal(b.landing, false);
  // A kills B twice.
  r._damage(b, 1000, a, {}, { all: [], reply: [] });
  b.alive = true; b.hp = 100;
  r._damage(b, 1000, a, {}, { all: [], reply: [] });
  r._damage(a, 1000, a, {}, { all: [], reply: [] }); // (yourself: no kill)
  assert.equal(a.kills, 2); assert.equal(b.kills, 0);
  const c = r.join('Cy');
  assert.ok(c.player.drop > r.now()); // (joining a match: by plane)
  assert.deepEqual(r.board().map(([, n, k]) => [n, k]), [['Ann', 2], ['Bo', 0], ['Cy', 0]]);
  assert.equal(r.checkMatch(), null);
  r.tick(MODES.time.ms);
  const over = r.checkMatch();
  assert.equal(over.why, 'time'); assert.equal(over.board[0][1], 'Ann');
  assert.equal(r.checkMatch(), null);
  // The owner leaves: the next one owns the room; a new match, then one is left: over.
  assert.deepEqual(r.leave(a.id), [{ t: 'owner', id: b.id }]);
  r.receive(b.id, { t: 'start' });
  assert.ok(r.match);
  assert.equal(r.leave(c.player.id).find((m) => m.t === 'over').why, 'alone');
});

test('room: a Red Smoke is passed on to everyone else, hurts nobody, at most one every 2 s', () => {
  const r = room(), a = r.join().player, b = r.join().player;
  put(r, a.id, 0, 0); put(r, b.id, 3, 0);
  const out = r.receive(a.id, { t: 'smoke', at: [1.5, 0.05, 0] });
  assert.ok(out.all.some((m) => m.t === 'smoke' && m.id === a.id && m.at[0] === 1.5));
  assert.ok(a.hp === 100 && b.hp === 100);
  assert.equal(r.receive(a.id, { t: 'smoke', at: [1, 0, 0] }).all.length, 0); // too soon
  assert.equal(r.receive(b.id, { t: 'smoke', at: [400, 0, 0] }).all.length, 0); // out of reach
  r.tick(2100);
  assert.equal(r.receive(a.id, { t: 'smoke', at: [1, 0, 0] }).all.length, 1);
});

test('room: the sniper hits hard; there is no rocket launcher', () => {
  const r = room(), a = r.join().player, b = r.join().player, c = r.join().player;
  put(r, a.id, 0, 0); put(r, b.id, 0, -10); put(r, c.id, 0, -40);
  const shot = (o) => r.receive(a.id, { t: 'shot', from: [0, 1.4, 0], dir: [0, 0, -1], wall: 300, head: false, ...o });
  shot({ g: 'sniper', hit: b.id });
  assert.equal(b.hp, 100 - GUN.sniper.damage);
  r.tick(2000);
  b.hp = 100;
  const out = r.receive(a.id, { t: 'rocket', at: [0, 0.5, -15.5] }); // (an old game's rocket: ignored)
  assert.equal(b.hp, 100);
  assert.equal(c.hp, 100);
  assert.ok(!out.all.some((m) => m.t === 'boom'));
  assert.equal(GUN.rocket, undefined);
});

test('room: no Arc Shield (removed): a client saying it is up is still hit', () => {
  const r = room(), a = r.join('A').player, b = r.join('B').player;
  put(r, a.id, 0, 0); put(r, b.id, 0, -20);
  r.receive(b.id, st([0, 0, -20], { f: 0, sh: 1 }));
  const out = r.receive(a.id, { t: 'shot', from: [0, 1.4, 0], dir: [0, 0, -1], g: 'tommy', wall: 300, hit: b.id, head: false });
  assert.equal(b.hp, 100 - GUN.tommy.damage);
  assert.ok(!out.all.some((m) => m.t === 'shield'));
});

test('room + map: there is no grappling rope: a rope sent along changes nothing (held to the ground, not shown)', () => {
  const r = mroom(), p = r.join().player;
  const move = (pos, o) => { r.tick(50); return r.receive(p.id, st(pos, o)).reply[0]; };
  mput(r, p.id, 30, 0, 0);
  let back;
  for (let y = 0.5; y <= 5 && !back; y += 0.5) back = move([30, y, 0], { rp: [2, 30, 6, 0.5, 1], c: 'rope_hang' });
  assert.ok(back);
  assert.equal(r.snapshot().pl[0].length, 20); // (the Toastanator's working state, none here, then the lean)
  assert.equal(r.snapshot().pl[0][18], null);
});

test('room: melee lands within reach, not through a wall, not too often; from behind it is a takedown', async () => {
  const { MELEE } = await import('../../src/player/melee.js');
  const r = mroom(), a = r.join().player, b = r.join().player;
  // B faces +z (f 0); A in front of it (at +z), 1.2 m away: a hit.
  mput(r, a.id, 0, 0, 1.2); mput(r, b.id, 0, 0, 0); b.f = 0;
  let out = r.receive(a.id, { t: 'melee', kind: 'punch', fin: false, hit: b.id });
  assert.equal(out.all.find((m) => m.t === 'melee').kind, 'punch');
  assert.equal(b.hp, 100 - MELEE.damage.punch);
  assert.equal(out.all.find((m) => m.t === 'hit').why, 'melee');
  // Again at once: too soon.
  r.receive(a.id, { t: 'melee', kind: 'punch', hit: b.id });
  assert.equal(b.hp, 100 - MELEE.damage.punch);
  // Out of reach.
  r.tick(600); mput(r, a.id, 0, 0, 5);
  r.receive(a.id, { t: 'melee', kind: 'butt', hit: b.id });
  assert.equal(b.hp, 100 - MELEE.damage.punch);
  // Through the wall at z = -10: nothing.
  r.tick(600); mput(r, a.id, 0, 0, -10.8); mput(r, b.id, 0, 0, -9.4);
  r.receive(a.id, { t: 'melee', kind: 'butt', hit: b.id });
  assert.equal(b.hp, 100 - MELEE.damage.punch);
  // From behind (B faces +z, A at -z): a takedown, whatever health is left.
  r.tick(600); mput(r, a.id, 0, 0, -1.2); mput(r, b.id, 0, 0, 0); b.f = 0;
  out = r.receive(a.id, { t: 'melee', kind: 'punch', hit: b.id });
  assert.equal(b.hp, 0); assert.equal(b.alive, false);
  assert.equal(out.all.find((m) => m.t === 'hit').fin, 2);
  assert.ok(out.all.find((m) => m.t === 'kill' && m.why === 'melee'));
});

test('a shot rewinds the target to the time the shooter saw (vt), within what its ping allows', () => {
  const r = room(), a = r.join().player, b = r.join().player;
  put(r, a.id, 0, 0); put(r, b.id, 0, -20);
  r.receive(a.id, st([0, 0, 0], { rtt: 200 })); // its ping allows looking back 200/2 + 100 (+80 slack)
  for (let i = 1; i <= 12; i++) { r.tick(50); r.receive(b.id, st([0.4 * i, 0, -20])); }
  // The shooter's screen showed b 240 ms back: further than the 200 ms its ping guesses, within the slack.
  const vt = r.now() - 240, was = r.posAt(b, vt).pos, guess = r.posAt(b, r.now() - 200).pos;
  assert.ok(Math.abs(was[0] - guess[0]) > 0.3); // far enough apart that only the vt one hits
  r.receive(a.id, { t: 'shot', from: [0, 1.2, 0], dir: [was[0] / 20, 0, -1], g: 'tommy', wall: 300, hit: b.id, vt });
  assert.equal(b.hp, 100 - GUN.tommy.damage);
  // A view claimed further back than the ping allows (shooting at where someone used to be) falls back to the guess.
  for (let i = 13; i <= 20; i++) { r.tick(50); r.receive(b.id, st([0.4 * i, 0, -20])); }
  const old = r.now() - 245, there = r.posAt(b, old).pos;
  assert.ok(Math.abs(there[0] - r.posAt(b, r.now() - 110).pos[0]) > 0.8 && Math.abs(there[0] - b.pos[0]) > 0.8);
  r.receive(a.id, st([0, 0, 0], { rtt: 20 })); // now its ping allows 20/2 + 100 + 80 = 190
  r.receive(a.id, { t: 'shot', from: [0, 1.2, 0], dir: [there[0] / 20, 0, -1], g: 'tommy', wall: 300, hit: b.id, vt: old });
  assert.equal(b.hp, 100 - GUN.tommy.damage);
  // A view from the future or not a number: the guess.
  assert.equal(r._rewind(a, r.now() + 50, r.now()), Math.min(250, 20 / 2 + 100));
  assert.equal(r._rewind(a, 'x', r.now()), 110);
  assert.equal(r._rewind(a, r.now() - 150, r.now()), 150);
});

test('the Toastanator: its slices fly and hit when they get there; hotter hits harder; overheated, nothing', async () => {
  const { TOAST, TOAST_FLY, toastDamage } = await import('../../src/net/protocol.js');
  const r = room(), a = r.join().player, b = r.join().player;
  put(r, a.id, 0, 0); put(r, b.id, 0, -20);
  let n = 0;
  const fire = () => r.receive(a.id, { t: 'shot', from: [0, 1.4, 0], dir: [0, 0, -1], g: 'toaster', wall: 300, hit: null, n: ++n });
  const land = (k = n, head = false) => { b.hp = 1e6; b.alive = true; const out = r.receive(a.id, { t: 'toastHit', n: k, hit: b.id, head }); return out.reply.find((m) => m.t === 'hit')?.dmg ?? null; };
  const T = 20 / TOAST_FLY.speed * 1000;
  // fired: everyone sees it, nobody is hurt yet
  let out = fire();
  assert.ok(out.all.some((m) => m.t === 'shot' && m.h === 0));
  assert.equal(out.reply.find((m) => m.t === 'hit'), undefined);
  assert.equal(land(n), null); // (claimed at once: it can't have got there yet - and it's used up)
  fire(); r.tick(T); assert.equal(land(), toastDamage(0)); // cold, on arrival
  assert.equal(land(), null); // (a slice hits once)
  fire(); r.tick(T + (TOAST_FLY.late + 0.5) * 1000); assert.equal(land(), null); // too late: long gone
  // a long burst: hot, then burnt (with its burn), then it jams and fires nothing
  const hits = [];
  let burnt = null;
  for (let i = 0; i < 40; i++) {
    const o = fire(), shot = o.all.find((m) => m.t === 'shot');
    r.tick(75); hits.push(shot ? n : null);
    if (shot?.h === 2 && burnt === null) { r.tick(T - 75); burnt = land(); } // (the first burnt slice, on arrival)
  }
  const fired = hits.filter((x) => x !== null);
  assert.ok(fired.length >= 20 && hits.indexOf(null) > 15); // (then it jammed: shots fired nothing)
  assert.equal(burnt, toastDamage(2) + TOAST.burn);
  for (let i = 0; i < 60 && fire().all.some((m) => m.t === 'shot'); i++) r.tick(75); // (on until it jams again)
  r.tick(a.toast.jam * 1000 - r.now() + 10); // (just past the server's jam)
  out = fire(); assert.equal(out.all.find((m) => m.t === 'shot').h, 1); // cleared: back at hot
  r.tick(T); assert.equal(land(), toastDamage(1));
});

test('the Toastanator: a slap on its side clears a jam sooner, once', async () => {
  const { TOAST_SLAP } = await import('../../src/net/protocol.js');
  const r = room(), a = r.join().player;
  put(r, a.id, 0, 0);
  const fire = () => r.receive(a.id, { t: 'shot', from: [0, 1.4, 0], dir: [0, 0, -1], g: 'toaster', wall: 300, hit: null, n: 1 }).all.some((m) => m.t === 'shot');
  let i = 0;
  while (fire() && i++ < 80) r.tick(75);
  const end = a.toast.jam;
  r.receive(a.id, { t: 'toastSlap' });
  assert.ok(a.toast.jam < end - 0.2 && a.toast.jam >= a.toast.from + TOAST_SLAP.least - 0.31);
  const once = a.toast.jam;
  r.receive(a.id, { t: 'toastSlap' }); assert.equal(a.toast.jam, once);
  r.tick(once * 1000 - r.now() + 10); assert.ok(fire()); // (cleared)
});

test('room: the Toastanator working (heat, jam, reload, slap, inspect) goes to everyone, checked, only with it in hand', () => {
  const r = room(), { player: a } = r.join('A');
  put(r, a.id, 0, 0);
  r.receive(a.id, st([0.1, 0, 0], { g: 'toaster', ts: [0.734, 1, 0.5, 1, -1, 7] }));
  assert.deepEqual(r.snapshot().pl[0][18], [0.73, 1, 0.5, 1, -1, -1]); // (7: no such part of anything)
  r.receive(a.id, st([0.2, 0, 0], { g: 'toaster', ts: ['x', 1, 0, 0, 0, 0] }));
  assert.equal(r.snapshot().pl[0][18], null);
  r.receive(a.id, st([0.3, 0, 0], { g: 'tommy', ts: [0.5, 0, -1, 0, -1, -1] }));
  assert.equal(r.snapshot().pl[0][18], null); // (not holding it)
});

test('room: loose things moved in the rooms are passed on, kept for those who join, and cleared', () => {
  const r = room();
  const a = r.join('a').player.id;
  const out = r.receive(a, { t: 'props', d: [[3, 1.234, 0.9, -2, 0, 0, 0, 1, 0], [7, 0, 0, 0, 0, 0, 0, 1, 3], ['x', 0], [9, 0, 0, 0, 0, 0, 0, 1, 7], [-1, 0, 0, 0, 0, 0, 0, 1, 0]] });
  assert.deepEqual(out.all, [{ t: 'props', d: [[3, 1.23, 0.9, -2, 0, 0, 0, 1, 0], [7, 0, 0, 0, 0, 0, 0, 1, 3]] }]);
  assert.equal(r.receive(a, { t: 'props', d: [[1e6, 0, 0, 0, 0, 0, 0, 1, 0]] }).all.length, 0); // (no such thing)
  r.receive(a, { t: 'props', d: [[3, 2, 0.9, -2, 0, 0, 0, 1, 1]] }); // (moved again: the latest kept)
  const w = r.join('b').welcome;
  assert.deepEqual(w.props.map((e) => [e[0], e[1], e[8]]).sort((x, y) => x[0] - y[0]), [[3, 2, 1], [7, 0, 3]]);
  r.leave(a); r.leave(w.id);
  assert.equal(r.join('c').welcome.props.length, 0); // (an empty room: the rooms tidy again)
});

test('room: the sofa tunnel (fan, lights, wheel, tags) passed on and kept for latecomers', () => {
  const r = room();
  const a = r.join('Ann').player;
  assert.deepEqual(r.receive(a.id, { t: 'tun', k: 'fan', v: 1 }).all, [{ t: 'tun', k: 'fan', v: 1, id: a.id }]);
  assert.equal(r.receive(a.id, { t: 'tun', k: 'fan', v: 1 }).all.length, 0); // (already on)
  r.receive(a.id, { t: 'tun', k: 'brk', v: 1 });
  assert.equal(r.receive(a.id, { t: 'tun', k: 'wheel' }).all.length, 1);
  assert.equal(r.receive(a.id, { t: 'tun', k: 'wheel' }).all.length, 0); // (not again within a minute)
  r.tick(61000);
  assert.equal(r.receive(a.id, { t: 'tun', k: 'wheel' }).all.length, 1);
  const tag = r.receive(a.id, { t: 'tun', k: 'tag', p: [-40.123, 1.5, 3], f: 1, c: 0xff4d6d, s: 'Ann<b>' }).all[0];
  assert.deepEqual(tag, { t: 'tun', k: 'tag', id: a.id, p: [-40.12, 1.5, 3], f: 1, c: 0xff4d6d, s: 'Annb' });
  assert.equal(r.receive(a.id, { t: 'tun', k: 'tag', p: [1, 2], f: 1, c: 1 }).all.length, 0); // (bad)
  assert.equal(r.receive(a.id, { t: 'tun', k: 'tag', p: [1, 2, 3], f: 9, c: 1 }).all.length, 0);
  const late = r.join('Bo').welcome.tunnel;
  assert.equal(late.fan, 1); assert.equal(late.brk, 1); assert.equal(late.tags.length, 1);
  r.receive(a.id, { t: 'tun', k: 'tag', p: [-40, 2, 4], f: 1, c: 1, s: 'Ann' });
  assert.equal(r.tunnelState().tags.length, 1); // (one each: the new one in place of the old)
});

test('room: the forest (campfire, traps, chests) passed on and kept for latecomers', () => {
  const r = room();
  const a = r.join('Ann').player;
  assert.deepEqual(r.receive(a.id, { t: 'fl', k: 'camp', v: 1 }).all, [{ t: 'fl', k: 'camp', v: 1, id: a.id }]);
  assert.equal(r.receive(a.id, { t: 'fl', k: 'camp', v: 1 }).all.length, 0); // (already lit)
  assert.equal(r.receive(a.id, { t: 'fl', k: 'open', o: 'lunch' }).all.length, 1);
  assert.equal(r.receive(a.id, { t: 'fl', k: 'open', o: 'lunch' }).all.length, 0); // (once)
  const set = r.receive(a.id, { t: 'fl', k: 'set', kind: 'net', x: 10.123, z: 50, yaw: 1, n: 0 }).all[0];
  assert.deepEqual(set, { t: 'fl', k: 'set', id: `${a.id}-0`, by: a.id, kind: 'net', x: 10.12, z: 50, yaw: 1 });
  assert.equal(r.receive(a.id, { t: 'fl', k: 'set', kind: 'bomb', x: 1, z: 1, yaw: 0, n: 1 }).all.length, 0); // (no such trap)
  for (let n = 1; n < 9; n++) r.receive(a.id, { t: 'fl', k: 'set', kind: 'wire', x: n, z: 1, yaw: 0, n });
  assert.equal(r.woodsState().traps.length, 6); // (six each)
  assert.equal(r.receive(a.id, { t: 'fl', k: 'spring', id: 'w2' }).all.length, 1); // (one of the forest's own)
  assert.equal(r.receive(a.id, { t: 'fl', k: 'spring', id: 'w2' }).all.length, 0);
  assert.equal(r.receive(a.id, { t: 'fl', k: 'take', id: `${a.id}-0` }).all.length, 1);
  assert.equal(r.receive(a.id, { t: 'fl', k: 'take', id: `${a.id}-0` }).all.length, 0);
  const late = r.join('Bo').welcome.woods;
  assert.equal(late.camp, 1);
  assert.equal(late.traps.length, 5);
  assert.ok(late.open.includes('lunch') && late.open.includes('tw2'));
});
