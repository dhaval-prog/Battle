// What the game client and the room server (server/, Cloudflare Durable Objects) agree on: the messages,
// the numbers the server checks against, and the body hit test both sides use. Plain JavaScript with no
// imports from three.js, so the server can use it as it is.
//
// Messages are JSON objects with a type `t`:
//  client -> server
//   { t: 'hello', name? }                          first thing after connecting
//   { t: 'st', p: [x, y, z], f, pi, c, u, k, a, g, rtt }   your state, SEND_HZ times a second:
//        f facing (radians), pi aim pitch, c the legs' clip, u the upper body's clip (or null),
//        k posture (POSTURE), a aiming (0/1), g gun ('tommy' | 'pistol' | 'sniper' | 'rocket' | null), rtt your ping in ms,
//        sky 1 in the plane (hidden), 2 falling from it, 0 / none on your feet,
//        sh 1 with Crimson's Arc Shield up (SHIELD: shots and blasts from in front stop on it)
//   { t: 'shot', from: [x, y, z], dir: [x, y, z], gun, wall, hit: id | null, head }   you fired: where from,
//        which way, how far the shot went before the wall / ground it stopped at, and who you hit (if anyone)
//   { t: 'boom', at: [x, y, z] }                   your grenade went off there
//   { t: 'rocket', at: [x, y, z] }                 your rocket went off there (GUN.rocket)
//   { t: 'self', dmg, why }                        you hurt yourself (a fall)
//   { t: 'heal' }                                  you finished injecting a med inject
//   { t: 'respawn' }                               you want to come back (after dying)
//   { t: 'start' }                                 Ready (the room's owner): start the match
//   { t: 'ping', c }                               (answered with pong straight away)
//  server -> client
//   { t: 'welcome', id, name, spawn: [x, z], room, players: [[id, name, body], ...] }
//   { t: 'full' }                                  the room has MAX_PLAYERS already
//   { t: 'join', id, name, body } / { t: 'leave', id } / { t: 'owner', id } (the room's new owner: the one before left)
//   welcome carries owner (the id of who made the room: their Ready starts the match) and match: { mode, in (ms
//   to its start), left (ms to its end), start, end (server clock) } or null (not started); its players are [id, name, body, kills]
//   { t: 'go', match }                             the owner pressed Ready: the match is on, everyone drops in by plane
//   { t: 'over', why: 'time' | 'alone', board: [[id, name, kills], ...] }   the match ended (most kills first)
//   { t: 'snap', ts, pl: [[id, x, y, z, f, pi, c, u, k, a, g, hp, alive, helmet, armour, sky, scope, shield], ...] }   SNAP_HZ times a second
//   { t: 'shot', id, from, dir, end, gun }         someone else fired (for the flash, the tracer, the sound)
//   { t: 'hit', target, by, dmg, hp, head, from }  a hit the server accepted (hp: the target's health now)
//   { t: 'shield', target, by, from, dmg, heavy }  a shot (heavy: a blast) that stopped on target's Arc Shield: no hit;
//        the target's game takes dmg off the shield's own health, everyone shows it landing there
//   { t: 'kill', target, by, head }
//   { t: 'boom', id, at }                          someone's grenade (for the blast)
//   { t: 'spawn', id, spawn: [x, z] }              back in the game there, with full health
//   { t: 'hp', hp }                                your health now (after a med inject)
//   { t: 'fix', p: [x, y, z] }                     your position wasn't accepted: you're put back here
//   { t: 'pong', c }

export const MAX_PLAYERS = 20;
// The bodies a player can play as (the character screen); each player's goes with their join, so the others see it.
export const BODIES = ['cyborg', 'cyborgboy', 'crimson', 'tattoo', 'sentinel']; // (the playable characters: ui/characters.js)
// Each player's look (player/look.js packLook): kept to letters, digits and dots, and short.
export const cleanLook = (s) => String(s ?? '').replace(/[^a-z0-9.]/gi, '').slice(0, 160);
// Match types (the lobby's Match Type; the room takes its first player's). Only 'time' is playable yet: a match
// of `ms`, started by the room's owner (who made it) pressing Ready with at least MIN_START players in; whoever
// has the most kills wins. It also ends when only one player is left.
export const MODES = { time: { ms: 6 * 60 * 1000 }, '2v2': null, '4v4': null, br10: null, br15: null };
export const MIN_START = 2;
// Everyone comes in by plane (at the start, joining a match, after a respawn): for this long the server lets a
// player fly with the plane and fall (state messages with sky: 1 in the plane, 2 falling), unchecked for walls.
export const DROP_MS = 30000;
export const SEND_HZ = 20; // client state messages a second
export const SNAP_HZ = 20; // server snapshots a second
export const INTERP_MS = 100; // other players are shown this far in the past, eased between snapshots
export const MAX_REWIND_MS = 250; // the server looks back at most this far to check a hit (lag compensation)
export const RESPAWN_MS = 3000; // dead at least this long before coming back
export const MAX_HP = 100;
// Crimson's Arc Shield (player/arcShield.js): while a player says it's up (st sh: 1), a shot or a blast from in
// front of them (within `az` radians of the way they face, and further than `near` m from them) stops on it.
// The shield's time and health are kept by the player's own game; the server lets it be up only for Crimson and
// for at most `perLife` s a life (a few loot boxes' worth).
export const SHIELD = { body: 'crimson', az: 0.8, near: 0.35, perLife: 40 };
export function shieldCovers(pos, f, from) {
  const dx = from[0] - pos[0], dz = from[2] - pos[2], d = Math.hypot(dx, dz);
  if (!(d > SHIELD.near) || !Number.isFinite(f)) return false;
  const c = (dx * Math.sin(f) + dz * Math.cos(f)) / d; // (the cosine of the angle off the way they face)
  return c > Math.cos(SHIELD.az);
}
export const HEAD_MULT = 2.2;
// Med injects (the field is still called bandages): each heals HEAL.hp, at most HEAL.count a life, one at a
// time (HEAL.time s to take one out and inject; the server takes no more than one each HEAL.gap ms).
export const HEAL = { hp: 15, count: 5, time: 2, gap: 1800 };
// The guns: damage per hit and the shortest time between shots (s), as in the game (main.js GUNS).
export const GUN = {
  tommy: { damage: 22, interval: 0.085 },
  pistol: { damage: 28, interval: 0.18 },
  sniper: { damage: 75, interval: 1.25 }, // the sniper rifle: one heavy round, a bolt worked between
  // The rocket launcher: its shot message is only for the others to see it go (damage 0); the blast is its own
  // message ({ t: 'rocket', at }), hurting everyone near like a grenade's.
  rocket: { damage: 0, interval: 2.2 },
};
// Postures.
export const POSTURE = { stand: 0, crouch: 1, prone: 2 };
// The body for shots: an upright cylinder (prone: wider and low).
export const BODY = { radius: 0.3, proneRadius: 0.45, height: [1.78, 1.25, 0.5], head: 0.86 };
// Movement checks: no faster than this across the ground (the sprint is 6.6 m/s, SPEED.sprint in
// player/locomotion.js, and a sprint jump keeps it through the air; the rest, about a third more, is slack for
// network jitter), and a jump or fall may move this much more in one message.
export const MOVE = { speed: 10.5, slack: 1.5 };
// Where players start and come back (x, z): spread out round the room.
// (In the room, on the tile floor, clear of the furniture: checked with the game's roomFree. Set for the room
// as it was, and spread out with it now it's bigger round the characters: ROOM_GROW, CHARACTER_SIZE in main.js;
// clear of the furniture.)
export const ROOM_GROW = 1 / (0.54 * 0.6);
export const SPAWNS = [
  [0, 6.4], [0, 14], [10, 12], [12, 2], [-6, -4], [6, -4], [0, -7.5], [-8.7, -6.4], [11, -8.5], [10.5, 15.5], [6.5, -3],
].map(([x, z]) => [Math.round(x * ROOM_GROW * 100) / 100, Math.round(z * ROOM_GROW * 100) / 100]);

const sq = (x) => x * x;

// Does the shot from `from` along `dir` (unit length) within `max` metres hit a body standing at `pos`
// (its feet) in posture k? { t, head } or null. `pad` widens the body (the server's tolerance).
export function bodyHit(pos, k, from, dir, max, pad = 0) {
  const prone = k === POSTURE.prone, h = BODY.height[k] ?? BODY.height[0];
  const ox = from[0] - pos[0], oz = from[2] - pos[2], a = sq(dir[0]) + sq(dir[2]);
  if (a < 1e-8) return null;
  const r = (prone ? BODY.proneRadius : BODY.radius) + pad;
  const b = 2 * (ox * dir[0] + oz * dir[2]), c = ox * ox + oz * oz - r * r, disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  let t0 = (-b - Math.sqrt(disc)) / (2 * a), t1 = (-b + Math.sqrt(disc)) / (2 * a);
  const y0 = pos[1] - pad, y1 = pos[1] + h + pad;
  if (Math.abs(dir[1]) > 1e-6) {
    let a0 = (y0 - from[1]) / dir[1], a1 = (y1 - from[1]) / dir[1];
    if (a0 > a1) [a0, a1] = [a1, a0];
    t0 = Math.max(t0, a0); t1 = Math.min(t1, a1);
  } else if (from[1] < y0 || from[1] > y1) return null;
  if (t0 > t1 || t1 < 0 || t0 > max) return null;
  const t = Math.max(0, t0), y = from[1] + dir[1] * t;
  return { t, head: !prone && y > pos[1] + h * BODY.head };
}

// Is v three finite numbers ([x, y, z])? (A malformed message is dropped, not trusted.)
export const isVec = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
