// What the game client and the room server (server/, Cloudflare Durable Objects) agree on: the messages,
// the numbers the server checks against, and the body hit test both sides use. Plain JavaScript with no
// imports from three.js, so the server can use it as it is.
//
// Messages are JSON objects with a type `t`:
//  client -> server
//   { t: 'hello', name? }                          first thing after connecting
//   { t: 'st', p: [x, y, z], f, pi, c, u, k, a, g, rtt }   your state, SEND_HZ times a second:
//        f facing (radians), pi aim pitch, c the legs' clip, u the upper body's clip (or null),
//        k posture (POSTURE), a aiming (0/1), g gun ('tommy' | 'pistol' | 'sniper' | 'shotgun' | 'smg' | 'toaster' | null), rtt your ping in ms,
//        sky 1 in the plane (hidden), 2 falling from it, 0 / none on your feet,
//        ts the Toastanator in your hands, for others to see it work: [heat, jammed, reload, tactical, slap, inspect]
//        (reload, slap, inspect: how far through, 0..1, or -1 not doing it; packToast / cleanToast)
//        pk your lean round a corner (Q / E, the Peek buttons), -1 left .. 1 right (cleanLean)
//   { t: 'shot', from: [x, y, z], dir: [x, y, z], gun, wall, hit: id | null, head, tree?, vt? }   you fired: where from,
//        which way, how far the shot went before the wall / ground it stopped at, and who you hit (if anyone);
//        tree: the forest piece it went into instead (world/forestBreak.js items, server/map/forest.json);
//        vt: the server time your screen showed others at (Online.viewTime), for the server to rewind them to it
//   { t: 'boom', at: [x, y, z] }                   your grenade went off there
//   { t: 'props', d: [[id, x, y, z, qx, qy, qz, qw, s], ...] }  what you moved in the kit buildings' rooms, come to
//        rest (s 0 at rest, 1 hanging crooked, 2 fallen off its wall, 3 broken; 40 at most a message)
//   { t: 'melee', kind: 'butt' | 'punch', fin, hit: id | null }   you struck (player/melee.js): who it landed on, if
//        anyone; the server checks the reach, the wall between, the time since the last and if it was from behind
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
//   { t: 'snap', ts, pl: [[id, x, y, z, f, pi, c, u, k, a, g, hp, alive, helmet, armour, sky, scope, 0 (was the Arc Shield, removed), toaster ts | null, lean pk], ...] }   SNAP_HZ times a second
//   { t: 'shot', id, from, dir, end, gun }         someone else fired (for the flash, the tracer, the sound)
//   { t: 'hit', target, by, dmg, hp, head, from }  a hit the server accepted (hp: the target's health now)
//   { t: 'kill', target, by, head }
//   { t: 'boom', id, at }                          someone's grenade (for the blast)
//   { t: 'props', d }                              what someone else moved in the rooms, where it came to rest; welcome
//        carries props: the same, for everything moved since the match began
//   { t: 'melee', id, kind, fin }                  someone struck (for the pose and the swish); a hit it landed comes
//        as 'hit' with why 'melee' and fin (1 the finisher, 2 a takedown from behind), for the shove and stagger
//   { t: 'tree', d: [[i, hp], ...], from, at?, b? }  forest pieces hurt (hp now; 0 broken) by a shot from `from` into
//        `at`, or (b: 1) a blast at `from`; welcome carries trees: [[i, hp], ...], those hurt before you came
//   { t: 'spawn', id, spawn: [x, z] }              back in the game there, with full health
//   { t: 'hp', hp }                                your health now (after a med inject)
//   { t: 'fix', p: [x, y, z] }                     your position wasn't accepted: you're put back here
//   { t: 'pong', c }
import { spreadZ } from '../world/spread.js'; // (plain JavaScript too)

export const MAX_PLAYERS = 20;
// The bodies a player can play as (the character screen); each player's goes with their join, so the others see it.
export const BODIES = ['cyborg', 'explorer', 'islander', 'papa', 'vera', 'clerk', 'chacha', 'chachi', 'lady', 'hiker']; // (the playable characters: ui/characters.js)
// Each player's look (player/look.js packLook): kept to letters, digits and dots, and short.
// A lean as others are told it: -1 (left) to 1 (right), to tenths; anything else none.
export const cleanLean = (v) => (Number.isFinite(v) ? Math.round(Math.max(-1, Math.min(1, v)) * 10) / 10 : 0);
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
export const HEAD_MULT = 2.2;
// Med injects (the field is still called bandages): each heals HEAL.hp, at most HEAL.count a life, one at a
// time (HEAL.time s to take one out and inject; the server takes no more than one each HEAL.gap ms).
export const HEAL = { hp: 15, count: 5, time: 2, gap: 1800 };
// The guns: damage per hit and the shortest time between shots (s), as in the game (main.js GUNS).
export const GUN = {
  tommy: { damage: 22, interval: 0.085 },
  pistol: { damage: 26, interval: 0.2 }, // the pistol (a revolver-style hand gun, in the slime gun's place)
  sniper: { damage: 75, interval: 1.25 }, // the sniper rifle: one heavy round, a bolt worked between
  // The pump shotgun: 12 gauge, 9 pellets a shot (each pellet its own shot message), each 11 a hit, out to
  // 26 m.
  shotgun: { damage: 11, interval: 0.55, pellets: 9, range: 26 },
  smg: { damage: 15, interval: 0.07 }, // the SMG: a quick spray of light rounds, less a hit than the Thompson's
  // The Toastanator: a toaster made a submachine gun, popping slices of toast fast. Its damage is the cold toast's;
  // a hot gun's toast hits harder (TOAST: toastFire), and it reaches 55 m.
  toaster: { damage: 15, interval: 0.075, range: 45 },
};
// The Toastanator's heat (the same here and on the server, so both agree what each slice does). Each shot heats it
// `shot` (0..1); `wait` s after the last shot it cools `cool` a second. The slice fired is cold (golden), hot
// (buttery: over `hot`) or burnt (over `burnt`): damage[stage] a hit, and a burnt slice burns `burn` more. The shot
// that takes it to 1 overheats it: jammed `jam` s (no shots), then it's at `after` again.
export const TOAST = { shot: 0.04, wait: 0.3, cool: 0.5, hot: 0.35, burnt: 0.7, jam: 1.8, after: 0.4, damage: [15, 18, 21], burn: 4 };
// Its heat now (s: seconds, any clock), from st = { h, t, jam } (a new gun: {}): 1 while jammed.
export function toastHeat(st, now) {
  if (now < (st.jam ?? -Infinity)) return 1;
  const idle = now - (st.t ?? now) - (st.cooling ? 0 : TOAST.wait);
  return Math.max(0, (st.h ?? 0) - Math.max(0, idle) * TOAST.cool);
}
// Fires it: the slice's stage (0 cold, 1 hot, 2 burnt), or -1 jammed (nothing fired). `jam` shortens the jam
// (the server's slack for the network: shots still on their way when the player's game let go of it).
export function toastFire(st, now, jam = TOAST.jam) {
  if (now < (st.jam ?? -Infinity)) return -1;
  const h0 = toastHeat(st, now), stage = h0 >= TOAST.burnt ? 2 : h0 >= TOAST.hot ? 1 : 0, h = h0 + TOAST.shot;
  st.t = now;
  if (h >= 1 - 1e-9) { st.jam = now + jam; st.from = now; st.slapped = false; st.h = TOAST.after + TOAST.cool * jam; st.cooling = true; st.over = true; } // (cooling through the jam, down to `after` as it ends)
  else { st.h = h; st.cooling = false; st.over = false; }
  return stage;
}
// A slap on its side while it's jammed (reload pressed): the jam clears sooner - TOAST_SLAP.after s after the slap,
// but never sooner than TOAST_SLAP.least s after it jammed; once per jam. True if it did anything.
export const TOAST_SLAP = { least: 0.8, after: 0.18 };
export function toastSlap(st, now, slack = 0) { // (slack s: the server's, for the network)
  if (!(now < (st.jam ?? -Infinity)) || st.slapped) return false;
  const end = Math.max(now + TOAST_SLAP.after, (st.from ?? now) + TOAST_SLAP.least) - slack;
  if (end >= st.jam) return false;
  // (the heat it had cooled to by the old end, as it is by the new one: it cools for less long)
  st.h -= TOAST.cool * (st.jam - end); st.jam = end; st.slapped = true;
  return true;
}
// The Toastanator's working state as others are told it (t 'st' ts, the snapshot's last): see the message list.
const r2t = (v) => Math.round(v * 100) / 100;
export function packToast({ h = 0, jam = false, reload = -1, tactical = false, slap = -1, inspect = -1 } = {}) {
  const f = (v) => (v >= 0 && v <= 1 ? r2t(v) : -1);
  return [r2t(Math.max(0, Math.min(1, h))), jam ? 1 : 0, f(reload), tactical ? 1 : 0, f(slap), f(inspect)];
}
// What a game sent, checked (null: not valid, or none).
export function cleanToast(a) {
  if (!Array.isArray(a) || a.length !== 6 || !a.every((v) => Number.isFinite(v))) return null;
  const f = (v) => (v >= 0 && v <= 1 ? r2t(v) : -1);
  return [r2t(Math.max(0, Math.min(1, a[0]))), a[1] ? 1 : 0, f(a[2]), a[3] ? 1 : 0, f(a[4]), f(a[5])];
}
export const unpackToast = (a) => (a ? { h: a[0], jam: !!a[1], reload: a[2], tactical: !!a[3], slap: a[4], inspect: a[5] } : null);
export const toastDamage = (stage) => TOAST.damage[Math.max(0, Math.min(2, stage))];
// A slice's flight (the same here and on the server): it really travels, and only hits when it gets there.
// speed m/s along the aim (55: a playtest against a strafing soldier landed about 5 slices in 65 at 35 m, where
// 40 landed 1 and 70 no more than 55); drop: it falls this many m/s² (a slight drop over long shots); past `range` m it drops
// like anything else (fall m/s²); `life` s at most. A hit is claimed by the shooter's game as the slice reaches
// someone (t 'toastHit', n: which slice), and the server checks it flew that far in that time.
export const TOAST_FLY = { speed: 55, drop: 1.2, fall: 9.8, life: 3, pad: 0.3, early: 0.2, late: 1.2 };
// Where a slice fired from `from` along unit `dir` is t s later (into out, an [x, y, z]).
export function toastAt(from, dir, t, range = GUN.toaster.range, out = [0, 0, 0]) {
  const v = TOAST_FLY.speed, tr = range / v, d = Math.min(t, tr) * v + Math.max(0, t - tr) * v * 0.5; // (past its range: slowing as it falls)
  let y = from[1] + dir[1] * d - 0.5 * TOAST_FLY.drop * t * t;
  if (t > tr) { const u = t - tr; y -= 0.5 * (TOAST_FLY.fall - TOAST_FLY.drop) * u * u; }
  out[0] = from[0] + dir[0] * d; out[1] = y; out[2] = from[2] + dir[2] * d;
  return out;
}

// Postures.
export const POSTURE = { stand: 0, crouch: 1, prone: 2 };
// The body for shots: an upright cylinder (prone: wider and low).
export const BODY = { radius: 0.3, proneRadius: 0.45, height: [1.78, 1.25, 0.5], head: 0.86, legs: 0.48 }; // head / legs: fractions of the height (legs: what a hit sounds like only, not its damage)
// Movement checks: no faster than this across the ground (the sprint is 6 m/s now, SPEED.sprint in
// player/locomotion.js, and limited by its bar; the dash is the fastest move, 9.3 m/s, DASH in player/controller.js,
// so the limit stays here; the rest is slack for network jitter), and a jump or fall may move this much more in one message.
export const MOVE = { speed: 10.5, slack: 1.5 };
// Where players start and come back (x, z): spread out round the room.
// (In the room, on the tile floor, clear of the furniture: checked with the game's roomFree. Set for the room
// as it was, and spread out with it now it's bigger round the characters: ROOM_GROW, CHARACTER_SIZE in main.js;
// clear of the furniture.)
export const ROOM_GROW = 1 / (0.54 * 0.6);
export const SPAWNS = [
  [1.5, 6.4], [0, 14], [10, 12], [14, 2], [-6, -4], [6, -4], [0, -7.5], [-8.7, -6.4], [11, -8.5], [10.5, 15.5], [6.5, -3],
].map(([x, z]) => [Math.round(x * ROOM_GROW * 100) / 100, Math.round(spreadZ(z * ROOM_GROW) * 100) / 100]); // (moved with the town: world/spread.js)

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
  return { t, head: !prone && y > pos[1] + h * BODY.head, limb: !prone && y < pos[1] + h * BODY.legs };
}

// Is v three finite numbers ([x, y, z])? (A malformed message is dropped, not trusted.)
export const isVec = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
