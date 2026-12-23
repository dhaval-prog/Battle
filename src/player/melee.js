// Melee (V, or the fist button): a rifle-butt strike with a gun in the hands, a punch without one; a second
// strike soon after the first is a harder finisher (a hook the other way, or a swing of the stock). It lunges a
// little at someone near the crosshair, so a strike that's nearly right lands; behind someone, it's a takedown.
// The rules here are plain numbers, the same in the game and on the multiplayer server (server/src/room.js
// _melee); the pose is the character's (character.js _meleePose), the feel the game's (main.js).
export const MELEE = {
  reach: 1.75, // m from chest to chest for a strike to land (after the lunge)
  lunge: 3.2, // m: someone within this, near the crosshair, is lunged at
  cone: 0.62, // rad either side of the aim for that
  lungeMax: 1.7, // m the lunge carries at most
  windup: 0.09, strike: 0.11, recover: 0.3, // s: drawn back, snapped out, back to ready
  finisherK: 1.25, // the finisher's phases this much longer
  cool: 0.5, // s between strikes (the server allows a little less)
  combo: 0.8, // s after a strike for the next to be the finisher
  damage: { butt: 50, punch: 34, finisher: 70 },
  back: 1.0, // rad either side of straight behind someone: a takedown
  takedown: 999,
  knock: { hit: 3.2, finisher: 6.5 }, // m/s the one hit is shoved away
  stagger: { hit: 0.45, finisher: 0.8 }, // s they can't shoot or move
  slack: 1.1, // m the server allows past reach (the lunge and lag)
};

// How long a strike takes, and when it lands (s from the start).
export function meleeTimes(finisher = false) {
  const k = finisher ? MELEE.finisherK : 1;
  const windup = MELEE.windup * k, strike = MELEE.strike * k, recover = MELEE.recover * k;
  return { windup, strike, recover, hitAt: windup + strike * 0.6, dur: windup + strike + recover };
}

// Is the attacker at (ax, az) behind someone at (tx, tz) facing `facing` (forward = (sin f, cos f))?
export function isBehind(facing, tx, tz, ax, az) {
  const a = Math.atan2(ax - tx, az - tz) - facing;
  const w = Math.atan2(Math.sin(a), Math.cos(a));
  return Math.abs(w) > Math.PI - MELEE.back;
}

// The damage of a strike: kind 'butt' | 'punch'; a finisher; from behind.
export function meleeDamage(kind, finisher, behind) {
  if (behind) return MELEE.takedown;
  if (finisher) return MELEE.damage.finisher;
  return MELEE.damage[kind] ?? MELEE.damage.punch;
}

// How a strike shapes the body over its time t (s): -0.35 drawn back at the end of the wind-up, 1 at full
// stretch, easing back to 0 over the recovery.
export function meleeCurve(t, T) {
  if (t <= 0 || t >= T.dur) return 0;
  if (t < T.windup) { const u = t / T.windup; return -0.35 * (u * (2 - u)); }
  if (t < T.windup + T.strike) { const u = (t - T.windup) / T.strike; return -0.35 + 1.35 * (1 - (1 - u) ** 3); }
  const u = (t - T.windup - T.strike) / T.recover;
  return (1 - u) ** 2 * (1 + 2 * u); // (smoothly back)
}
