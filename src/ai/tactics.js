// The CPU soldiers' team brain: each side's soldiers don't just each run at the nearest enemy, they play as a
// squad. A few times a second, for each side (a team match's Blue and Red, or the soldiers against you alone),
// planSquad weighs it up and hands each soldier its part (soldier.tac), which ai/enemy.js acts on:
//  - shared eyes: an enemy any of them can see is known to all of them (where, and how long ago);
//  - a focus: the enemy they all go for: the one most of them can see, the most hurt, the nearest (finishing one
//    off beats wounding three);
//  - a stance, from the two sides' strength (how many are standing, how hurt, whether armed): push (ahead:
//    close in fast), hold (even: keep the range, use cover) or regroup (behind: fall back together, heal up and
//    make the enemy come to them);
//  - roles: the nearest to the focus leads (assault: closes in), the healthiest of the rest go round its sides
//    (flank: left and right, so it's caught in a crossfire) and the others hang back and shoot (support);
//  - moving by turns (bounding): holding, only one of them (two in a squad of five) moves up at a time while the
//    rest stay in cover and watch, the mover changing every few seconds; pushing, they all move; with nobody
//    knowing where the enemy is, they all move up, carefully;
//  - the clock (a round about to run out on a side that's behind: state.urgent): they push, whatever the odds.
// Each soldier also thinks for itself (ai/enemy.js): heals with a bandage out of sight, throws a grenade at an
// enemy hiding behind cover, keeps its range, and goes to a loot box for a gun, grenades and bandages.
// The values are design choices (estimated), not measurements.
import { canSee } from './teams.js';

export const TACTICS = {
  every: 0.7, // s between plans
  push: 1.35, // own strength / theirs above this: push
  regroup: 0.65, // below this: regroup (and back to hold after `regroupFor` s, so nobody waits forever)
  regroupFor: 14,
  flank: { r: 12, angle: 1.05, until: 13 }, // m round the focus, rad off the line to it; straight in within `until` m
  band: { assault: [6, 16], flank: [5, 14], support: [14, 28] }, // m: the range each keeps while shooting
  heal: 62, // hp: below this, out of sight, it bandages (with a bandage)
  nade: { min: 7, max: 24, seen: 7, again: 9 }, // m to where it was seen, s since then, s between throws
  shared: 1.5, // s an enemy stays "seen" after the last of them saw it
  bound: 4.5, // s each mover moves up before the next one's turn
  lost: 8, // s with nobody seeing the enemy: everyone moves up
  urgent: 40, // s left in a round: the side that's behind pushes
};

// A soldier's worth in a fight, 0..1.2: its health, and less with no gun.
export const worth = (c) => (c.alive ? Math.max(0.15, (c.hp ?? 100) / 100) * (c.armed === false ? 0.45 : 1) : 0);
export const strength = (list) => list.reduce((s, c) => s + worth(c), 0);

// squad: the side's CPU soldiers (ai/enemy.js, each with .cb, its combatant: { pos, alive, hp, ... });
// foes: the other side's combatants; mates: everyone on the side (squad + you, if you're on it).
// state: kept between plans ({} to start). Sets each soldier's .tac and returns it all (for tests/debug).
export function planSquad(squad, foes, mates, solids, state, dt = TACTICS.every) {
  const live = squad.filter((e) => !e.dead && !e.ctl?.sky);
  const foesUp = foes.filter((f) => f.alive);
  state.seen ??= new Map(); // foe -> { t: s since seen, x, y, z }
  state.regroupT ??= 0;
  // Shared eyes: who of them can each of us see? (the soldier's own check is 8 times a second; this one is
  // for the team, a few times a second.)
  const seenBy = new Map();
  for (const f of foesUp) {
    let n = 0;
    for (const e of live) if (canSee(solids, e.root.position, f.pos, e.ctl.crouched)) n++;
    seenBy.set(f, n);
    const s = state.seen.get(f) ?? { t: 1e9, x: 0, y: 0, z: 0 };
    if (n) { s.t = 0; s.x = f.pos.x; s.y = f.pos.y; s.z = f.pos.z; } else s.t += dt;
    state.seen.set(f, s);
  }
  for (const f of state.seen.keys()) if (!f.alive) state.seen.delete(f);
  // The stance, from the strength on each side.
  const ratio = strength(mates) / Math.max(0.01, strength(foesUp));
  let stance = ratio > TACTICS.push ? 'push' : ratio < TACTICS.regroup ? 'regroup' : 'hold';
  if (stance === 'regroup') { state.regroupT += dt; if (state.regroupT > TACTICS.regroupFor) stance = 'hold'; } else state.regroupT = 0;
  if (!foesUp.length) stance = 'hold'; // (nobody near to weigh up: careful, not pushing at nothing)
  if (state.urgent) stance = 'push'; // (out of time and behind: go and win it)
  // Where they are (the middle of the squad): the rally point when regrouping.
  let cx = 0, cz = 0;
  for (const e of live) { cx += e.root.position.x; cz += e.root.position.z; }
  if (live.length) { cx /= live.length; cz /= live.length; }
  // The focus: seen by the most of us, the most hurt, the nearest to us.
  let focus = null, best = -Infinity;
  for (const f of foesUp) {
    const d = Math.hypot(f.pos.x - cx, f.pos.z - cz);
    const s = seenBy.get(f) * 2 + (1 - (f.hp ?? 100) / 100) * 2.5 - d / 25 + (state.focus === f ? 0.6 : 0); // (sticks to its choice a little)
    if (s > best) { best = s; focus = f; }
  }
  state.focus = focus;
  // Roles: the nearest to the focus leads; the healthiest of the rest flank, one each side; the rest support.
  const lead = (e) => distTo(e, focus) - (e.tac?.role === 'assault' ? 4 : 0); // (the lead stays the lead unless another is clearly nearer)
  const byDist = live.slice().sort((a, b) => lead(a) - lead(b));
  const roles = new Map();
  if (byDist.length) roles.set(byDist[0], 'assault');
  const rest = byDist.slice(1).sort((a, b) => b.hp - a.hp);
  let side = (state.side ??= Math.random() < 0.5 ? 1 : -1);
  rest.forEach((e, i) => {
    if (i < 2 && stance !== 'regroup' && e.hp > 45) { roles.set(e, 'flank'); e._flankSide = e.tac?.role === 'flank' && e.tac.flank ? e.tac.flank : side; side = -e._flankSide; }
    else roles.set(e, 'support');
  });
  // Moving by turns: who moves up now (the others hold in cover and watch).
  const seenF = focus ? state.seen.get(focus) : null, lost = !seenF || seenF.t > TACTICS.lost;
  state.boundT = (state.boundT ?? 0) - dt;
  if (state.boundT <= 0) { state.boundT = TACTICS.bound; state.boundI = (state.boundI ?? 0) + 1; }
  const order = byDist.filter((e) => roles.get(e) !== 'support' || byDist.length < 3);
  const nMove = live.length >= 5 ? 2 : 1, movers = new Set();
  for (let k = 0; k < Math.min(nMove, order.length); k++) movers.add(order[(state.boundI + k) % order.length]);
  for (const e of live) {
    const seen = focus ? state.seen.get(focus) : null;
    e.tac = {
      move: stance === 'push' || lost || live.length < 2 || movers.has(e),
      stance, role: roles.get(e) ?? 'support', focus,
      seenAgo: seen ? seen.t : 1e9, seenAt: seen && seen.t < 1e8 ? { x: seen.x, y: seen.y, z: seen.z } : null,
      flank: roles.get(e) === 'flank' ? e._flankSide : 0,
      rally: { x: cx, z: cz },
    };
  }
  return { stance, focus, ratio, roles, movers };
}
const distTo = (e, f) => (f ? Math.hypot(f.pos.x - e.root.position.x, f.pos.z - e.root.position.z) : 0);

// Where a flanker heads: `r` m from the target, `side` (±1) of the line from the squad to it, `angle` round.
export function flankPoint(target, from, side, r = TACTICS.flank.r, angle = TACTICS.flank.angle) {
  const a = Math.atan2(from.x - target.x, from.z - target.z) + side * angle;
  return { x: target.x + Math.sin(a) * r, z: target.z + Math.cos(a) * r };
}

// A lob that lands at `to` from `from` (gravity g, no drag): the launch velocity { x, y, z }, flying for
// longer the further it goes (a higher arc over cover).
export function lobVelocity(from, to, g = 9.81) {
  const dx = to.x - from.x, dz = to.z - from.z, dy = to.y - from.y, d = Math.hypot(dx, dz);
  const T = 0.75 + d * 0.045;
  return { x: dx / T, y: (dy + 0.5 * g * T * T) / T, z: dz / T };
}
