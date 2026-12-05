// Mobile controls: a floating joystick on the left of the screen to move, and dragging anywhere on the
// right to turn the camera. Each finger is followed by its own touch id, from where it came down to where
// it lifts, so moving and turning (and the buttons, in main.js) work at the same time.
//  - The joystick (src/ui/touchmath.js): sized to the screen, with a small dead zone so a resting thumb
//    doesn't creep; pushed to the ring it runs, all the way it sprints.
//  - Run lock: drag the stick straight up past its ring (a "Lock" tag lights) and let go: you keep going
//    forwards at full speed with your thumb off (running, or sprinting with the gun on your back, as a
//    full push does). Touch the stick again to stop.
//  - Turning: onLook(dx, dy, time) for each move of the turning finger.
import { stickRadius, stickVector, sprintLockZone } from './touchmath.js';

export function createTouchControls(el, { onLook, onLookStart, onTap, enabled = () => true }) {
  const stick = { x: 0, y: 0, id: null, ox: 0, oy: 0, locked: false };
  let lookId = null, lx = 0, ly = 0;
  const taps = new Map(); // id -> { x, y, t, moved }: a short touch that barely moves is a tap
  let R = 55, inLock = false;

  const base = document.createElement('div');
  base.className = 'joy-base hidden';
  const knob = document.createElement('div');
  knob.className = 'joy-knob';
  base.appendChild(knob);
  const lockTag = document.createElement('div');
  lockTag.className = 'joy-lock';
  lockTag.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>Lock';
  base.appendChild(lockTag);
  document.body.appendChild(base);

  const size = () => {
    R = stickRadius(innerWidth, innerHeight);
    const d = 2 * R + 10;
    Object.assign(base.style, { width: d + 'px', height: d + 'px', margin: `${-d / 2}px 0 0 ${-d / 2}px` });
    lockTag.style.top = `${-(0.6 * R + 26)}px`; // (just below where the lock starts: 1.6 radii above the middle)
  };
  size();
  addEventListener('resize', size);

  const showStick = (x, y) => {
    base.style.left = x + 'px';
    base.style.top = y + 'px';
    base.classList.remove('hidden', 'idle');
  };
  // Not in use: a faint ring stays where it last was (or bottom left at first).
  let last = null;
  const idle = () => {
    const p = last || { x: 124, y: innerHeight - 110 };
    showStick(p.x, p.y);
    base.classList.add('idle');
    base.classList.toggle('locked', stick.locked);
    knob.style.transform = stick.locked ? `translate(0, ${-R}px)` : '';
  };
  const unlock = () => {
    if (!stick.locked) return;
    stick.locked = false;
    stick.x = stick.y = 0;
    base.classList.remove('locked');
  };

  // A finger whose lift never came (it happens) isn't on the screen any more: let its part go, so the stick
  // or the turning side answers the next finger.
  const dropStale = (e) => {
    const down = new Set([...e.touches].map((t) => t.identifier));
    if (stick.id !== null && !down.has(stick.id)) {
      stick.id = null;
      stick.x = stick.y = 0;
      inLock = false;
      base.classList.remove('lock-hint', 'lock-ready');
    }
    if (lookId !== null && !down.has(lookId)) lookId = null;
  };

  el.addEventListener('touchstart', (e) => {
    if (!enabled()) return;
    dropStale(e);
    for (const t of e.changedTouches) {
      taps.set(t.identifier, { x: t.clientX, y: t.clientY, t: performance.now(), moved: 0 });
      if (t.clientX < innerWidth * 0.45 && stick.id === null) {
        unlock(); // (touching the stick again ends a run lock)
        stick.id = t.identifier;
        stick.ox = t.clientX;
        stick.oy = t.clientY;
        showStick(t.clientX, t.clientY);
      } else if (lookId === null) {
        lookId = t.identifier;
        lx = t.clientX;
        ly = t.clientY;
        onLookStart?.();
      }
    }
    e.preventDefault();
  }, { passive: false });

  el.addEventListener('touchmove', (e) => {
    if (!enabled()) return;
    for (const t of e.changedTouches) {
      const tp = taps.get(t.identifier);
      if (tp) tp.moved = Math.max(tp.moved, Math.hypot(t.clientX - tp.x, t.clientY - tp.y));
      if (t.identifier === stick.id) {
        const dx = t.clientX - stick.ox, dy = t.clientY - stick.oy;
        const v = stickVector(dx, dy, R);
        stick.x = v.x;
        stick.y = v.y;
        const len = Math.hypot(dx, dy), k = len > R ? R / len : 1;
        knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
        inLock = sprintLockZone(dx, dy, R);
        base.classList.toggle('lock-hint', v.y > 0.9);
        base.classList.toggle('lock-ready', inLock);
      } else if (t.identifier === lookId) {
        onLook(t.clientX - lx, t.clientY - ly, e.timeStamp);
        lx = t.clientX;
        ly = t.clientY;
      }
    }
    e.preventDefault();
  }, { passive: false });

  const end = (e) => {
    for (const t of e.changedTouches) {
      const tp = taps.get(t.identifier);
      taps.delete(t.identifier);
      if (tp && e.type === 'touchend' && tp.moved < 12 && performance.now() - tp.t < 350) onTap?.(t.clientX, t.clientY);
      if (t.identifier === stick.id) {
        stick.id = null;
        // Let go up past the ring: keep going forwards at full speed.
        stick.locked = inLock && e.type === 'touchend';
        stick.x = 0;
        stick.y = stick.locked ? 1 : 0;
        inLock = false;
        base.classList.remove('lock-hint', 'lock-ready');
        last = { x: stick.ox, y: stick.oy };
        idle();
      } else if (t.identifier === lookId) {
        lookId = null;
      }
    }
  };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);

  return {
    stick, // x: right, y: forward, both -1..1; locked: run lock on
    // Everything let go (pause, the page hidden, a menu): no finger is followed any more, the stick is
    // centred and the run lock is off.
    reset() {
      taps.clear();
      stick.id = lookId = null;
      stick.x = stick.y = 0;
      stick.locked = inLock = false;
      base.classList.remove('locked', 'lock-hint', 'lock-ready');
      base.classList.add('hidden');
    },
    unlock() { unlock(); if (stick.id === null && !base.classList.contains('hidden')) idle(); },
    idle, // show the faint resting ring (entering play)
    get radius() { return R; },
  };
}
