// The touch controls' arithmetic, kept apart from the page so it can be tested (tests/touch.test.mjs).

// The joystick's size for this screen: 15 % of its short side, between 50 and 75 px.
export const stickRadius = (w, h) => Math.round(Math.min(75, Math.max(50, Math.min(w, h) * 0.15)));

// The thumb's offset (dx, dy in px, screen y down) to a move: x right, y forward, -1..1 each, length up to 1.
// Within the dead zone (a share of the radius) it's still; past it the move grows from 0, so there's no jump.
export const DEAD = 0.12;
export function stickVector(dx, dy, radius, dead = DEAD) {
  const len = Math.hypot(dx, dy);
  if (len <= dead * radius) return { x: 0, y: 0 };
  const m = Math.min(1, (len / radius - dead) / (1 - dead));
  return { x: (dx / len) * m, y: (-dy / len) * m };
}

// Run lock: the thumb pulled straight up, past the ring (1.6 radii above the start, and not far sideways).
export const SPRINT_LOCK = 1.6;
export const sprintLockZone = (dx, dy, radius) => -dy > SPRINT_LOCK * radius && Math.abs(dx) < radius * 0.9;

// Turning by finger: how much further a drag turns, by its speed (px per ms). Slow drags (aiming) turn just
// as far as the finger moves; quick flicks up to `max` times as far, rising smoothly between `slow` and `fast`.
export function lookGain(speed, { slow = 0.5, fast = 2.5, max = 1.5 } = {}) {
  if (speed <= slow) return 1;
  const t = Math.min(1, (speed - slow) / (fast - slow));
  return 1 + (max - 1) * t * t * (3 - 2 * t);
}

// One finger's turning: feed it each move (px) and the time (ms); it returns the move to turn by, with the
// gain from the finger's speed (smoothed over a few moves, so one uneven event doesn't jolt the view).
export function lookCurve({ accel = true } = {}) {
  let t0 = null, speed = 0;
  return {
    reset() { t0 = null; speed = 0; },
    move(dx, dy, t) {
      if (!accel) return [dx, dy];
      const dt = t0 === null ? 16 : Math.min(100, Math.max(4, t - t0));
      t0 = t;
      speed = speed * 0.5 + (Math.hypot(dx, dy) / dt) * 0.5;
      const g = lookGain(speed);
      return [dx * g, dy * g];
    },
  };
}
