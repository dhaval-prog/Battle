// Mobile controls: a floating joystick on the left half of the screen to move,
// and dragging anywhere on the right half to turn the camera.
export function createTouchControls(el, { onLook, onTap, enabled = () => true }) {
  const stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
  let lookId = null, lx = 0, ly = 0;
  const taps = new Map(); // id -> { x, y, t, moved }: a short touch that barely moves is a tap
  const RADIUS = 55;

  const base = document.createElement('div');
  base.className = 'joy-base hidden';
  const knob = document.createElement('div');
  knob.className = 'joy-knob';
  base.appendChild(knob);
  document.body.appendChild(base);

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
    knob.style.transform = '';
  };

  el.addEventListener('touchstart', (e) => {
    if (!enabled()) return;
    for (const t of e.changedTouches) {
      taps.set(t.identifier, { x: t.clientX, y: t.clientY, t: performance.now(), moved: 0 });
      if (t.clientX < innerWidth * 0.45 && stick.id === null) {
        stick.id = t.identifier;
        stick.ox = t.clientX;
        stick.oy = t.clientY;
        showStick(t.clientX, t.clientY);
      } else if (lookId === null) {
        lookId = t.identifier;
        lx = t.clientX;
        ly = t.clientY;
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
        let dx = t.clientX - stick.ox, dy = t.clientY - stick.oy;
        const len = Math.hypot(dx, dy);
        if (len > RADIUS) { dx *= RADIUS / len; dy *= RADIUS / len; }
        stick.x = dx / RADIUS;
        stick.y = -dy / RADIUS;
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
      } else if (t.identifier === lookId) {
        onLook(t.clientX - lx, t.clientY - ly);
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
        stick.x = stick.y = 0;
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
    stick, // x: right, y: forward, both -1..1
    reset() {
      taps.clear();
      stick.id = lookId = null;
      stick.x = stick.y = 0;
      base.classList.add('hidden');
    },
    idle, // show the faint resting ring (entering play)
  };
}
