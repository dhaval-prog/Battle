// Battle royale match helpers (pure, tested in tests/match.test.mjs): where everyone starts, where a
// roaming soldier goes next, and how the match stands.
//
// Everyone starts spread over the districts (no two closer than `apart`), in turn round the districts so
// each gets its share; a roaming CPU soldier heads for a building spot inside the safe zone (the next
// circle once it is known), as a player looting their way in would.

function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// spots: [{ x, y, z, district }] (loot spots: inside buildings and in the open). Returns n of them, the
// first for the player, the rest for the soldiers, each facing a random way.
export function pickSpawns(spots, n, { seed = 1, apart = 38 } = {}) {
  const r = rng(seed), byD = {};
  for (const s of spots) (byD[s.district] ??= []).push(s);
  const ds = Object.keys(byD);
  for (let i = ds.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ds[i], ds[j]] = [ds[j], ds[i]]; }
  const out = [];
  for (let gap = apart; out.length < n && gap > 4; gap *= 0.7) {
    for (let round = 0; round < 40 && out.length < n; round++) {
      let added = false;
      for (const d of ds) {
        if (out.length >= n) break;
        const list = byD[d];
        for (let k = 0; k < 12; k++) {
          const s = list[Math.floor(r() * list.length)];
          if (out.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < gap)) continue;
          out.push({ x: s.x, y: s.y, z: s.z, district: d, facing: r() * Math.PI * 2 });
          added = true;
          break;
        }
      }
      if (!added) break;
    }
  }
  return out;
}

// A spot to go to next: one of `spots` inside `circle` (shrunk by `margin`), not too near `from`; or the
// circle's middle if none is.
export function roamGoal(spots, circle, from, { margin = 12, r = Math.random } = {}) {
  const inside = spots.filter((s) => Math.hypot(s.x - circle.x, s.z - circle.z) < Math.max(4, circle.r - margin) && Math.hypot(s.x - from.x, s.z - from.z) > 15);
  if (!inside.length) return { x: circle.x, y: from.y, z: circle.z };
  const s = inside[Math.floor(r() * inside.length)];
  return { x: s.x, y: s.y, z: s.z };
}

// Your place when you go down (1: the winner): the soldiers still standing, plus you.
export const placeOf = (alive) => alive + 1;
export const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');

// Whom a soldier goes for (re-chosen a couple of times a second). me: { pos }; cands: [{ pos, alive }]
// (the player and the other soldiers; `me` among them is skipped). attacker: the one who hit it last, if
// recently: it turns on them while they stand. Else the nearest it can see (`sees` is a sight ray, so only
// the nearest `checks` are tried), else simply the nearest (it hears them, or roams). null: nobody left.
export function chooseTarget(me, cands, { attacker = null, sees = () => false, checks = 2 } = {}) {
  const live = [];
  for (const c of cands) if (c !== me && c.alive) live.push({ c, d: Math.hypot(c.pos.x - me.pos.x, c.pos.z - me.pos.z) });
  if (!live.length) return null;
  if (attacker && live.some((l) => l.c === attacker)) return attacker;
  live.sort((a, b) => a.d - b.d);
  for (let i = 0; i < Math.min(checks, live.length); i++) if (sees(live[i].c)) return live[i].c;
  return live[0].c;
}
