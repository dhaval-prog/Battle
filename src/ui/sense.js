// Where things are happening round you, on a ring about the crosshair (straight up = straight ahead, the
// right = to your right; each mark turns with the camera, so it keeps pointing at the place):
//  - damage(from, amount): you were shot from there: a solid red crescent with a burst in the middle; thicker and
//    wider the harder the hit (hits from the same place add up), and pulsing when it came from behind you.
//  - gunfire(from, key): someone else's shot you can hear: a red arc that crackles like a live current,
//    with the burst in the middle.
//  - update(): anyone moving close by (sources: { key, pos, dead }): white footprints on a faint,
//    smoky arc; someone you can already see gets the footprints over their head instead.
import * as THREE from 'three';

const NS = 'http://www.w3.org/2000/svg';
const DMG_LIFE = 1.5, GUN_LIFE = 1.6, STEP_LIFE = 0.9; // s each mark lasts after its last refresh
const GUN_RANGE = 160, STEP_RANGE = 26; // m
const STEP_SPEED = 1.6; // m/s: slower (sneaking, crawling) makes no sound
const SPAN = { dmg: 26, gun: 22, step: 16 }; // degrees each side of the middle
const _f = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3();

const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent?.appendChild(e);
  return e;
};

// A crescent pointing up, centred on (0, -R): thick in the middle, tapering to points (local units: px).
function crescent(R, span, w) {
  const a = (span * Math.PI) / 180, n = 28, out = [], inn = [];
  for (let i = 0; i <= n; i++) {
    const t = -a + (2 * a * i) / n, k = Math.max(0, Math.cos(((t / a) * Math.PI) / 2)) ** 1.3; // (max: a hair below 0 at the ends would be NaN)
    out.push([Math.sin(t) * (R + w * k), -Math.cos(t) * (R + w * k)]);
    inn.push([Math.sin(t) * (R - w * 0.6 * k), -Math.cos(t) * (R - w * 0.6 * k)]);
  }
  const pts = out.concat(inn.reverse());
  return 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z';
}
// The crackling arc: points along it pushed in and out at random, sharpest in the middle.
function current(R, span, amp) {
  const a = (span * Math.PI) / 180, n = 64;
  let d = '';
  for (let i = 0; i <= n; i++) {
    const t = -a + (2 * a * i) / n, fade = Math.cos(((t / a) * Math.PI) / 2);
    const r = R + (Math.random() * 2 - 1) * amp * fade;
    d += (i ? 'L' : 'M') + (Math.sin(t) * r).toFixed(1) + ' ' + (-Math.cos(t) * r).toFixed(1);
  }
  return d;
}

const ICONS = `
<defs>
  <linearGradient id="snDmg" gradientUnits="userSpaceOnUse" x1="-100" x2="100" y1="0" y2="0"><stop offset="0" stop-color="#ff2a1a" stop-opacity="0"/><stop offset=".28" stop-color="#ff3a22" stop-opacity=".45"/><stop offset=".5" stop-color="#ff6a4a"/><stop offset=".72" stop-color="#ff3a22" stop-opacity=".45"/><stop offset="1" stop-color="#ff2a1a" stop-opacity="0"/></linearGradient>
  <linearGradient id="snStep" gradientUnits="userSpaceOnUse" x1="-100" x2="100" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <radialGradient id="snFlash"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#ffe2b0"/><stop offset=".7" stop-color="#ff6a2a" stop-opacity=".55"/><stop offset="1" stop-color="#ff3a10" stop-opacity="0"/></radialGradient>
  <filter id="snSoft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>
  <g id="snBurst" fill="none" stroke="#fff" stroke-width="1.7" stroke-linejoin="miter" stroke-miterlimit="6">
    <path d="M-8.5 8.5V-1.5L-10.5-9.5-4.8-4.6-2.6-11 1.1-5 5.6-10.2 5.1-2.6 10.8-5.6 6.6 1.4 10.6 3.4 4.2 4.8 7.2 8.5Z"/>
  </g>
  <g id="snFeet" fill="rgba(255,255,255,.92)">
    <g transform="translate(-4 2.4) rotate(-12) scale(.72)">
      <path d="M0-9.5c3.4 0 4.6 3 4.3 6.4-.3 3-1.6 4.6-1.6 6.4H-2.7c0-1.8-1.6-3.4-1.8-6.4C-4.7-6.5-3.4-9.5 0-9.5z"/>
      <path d="M-2.6 5h5.2v2.6c0 1.6-1.2 2.6-2.6 2.6S-2.6 9.2-2.6 7.6z"/>
    </g>
    <g transform="translate(4 -2.4) rotate(12) scale(.72)">
      <path d="M0-9.5c3.4 0 4.6 3 4.3 6.4-.3 3-1.6 4.6-1.6 6.4H-2.7c0-1.8-1.6-3.4-1.8-6.4C-4.7-6.5-3.4-9.5 0-9.5z"/>
      <path d="M-2.6 5h5.2v2.6c0 1.6-1.2 2.6-2.6 2.6S-2.6 9.2-2.6 7.6z"/>
    </g>
  </g>
</defs>`;

export function createSense(camera, layer = document.body) {
  const svg = el('svg', { id: 'sense', 'aria-hidden': 'true' });
  svg.innerHTML = ICONS;
  layer.appendChild(svg);
  let W = 0, H = 0, cx = 0, cy = 0, R = 0;
  const shapes = {};
  const size = () => {
    W = innerWidth; H = innerHeight; cx = W / 2; cy = H * 0.45;
    R = Math.min(W * 0.27, H * 0.4);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    shapes.dmg = crescent(R, SPAN.dmg, 4.5);
    shapes.step = crescent(R, SPAN.step, 3.5);
    // (the fades along each arc run across its width, in the arc's own frame)
    for (const [id, k] of [['snDmg', 'dmg'], ['snStep', 'step']]) {
      const w = Math.sin((SPAN[k] * Math.PI) / 180) * (R + 6), gr = svg.querySelector('#' + id);
      gr.setAttribute('x1', -w); gr.setAttribute('x2', w);
    }
    for (const m of marks.values()) if (m.kind !== 'gun') m.arc.setAttribute('d', m.kind === 'dmg' ? dmgShape(m.hard) : shapes[m.kind]);
  };
  // A hit's crescent: how hard it was (0 a scratch .. 1 a third of your health or more) makes it thicker and wider.
  const dmgShape = (hard = 0) => crescent(R, SPAN.dmg * (1 + 0.35 * hard), 4.5 * (1 + 0.9 * hard));
  const hardOf = (amount) => Math.min(1, Math.max(0, (amount ?? 10) - 6) / 30);
  const marks = new Map(); // key -> mark
  const last = new Map(); // footsteps: key -> { pos, t } (to measure speed)
  let n = 0;

  function mark(kind, key, pos) {
    let m = marks.get(key);
    if (!m) {
      const g = el('g', { class: 'sn ' + kind }, svg);
      const turn = el('g', {}, g);
      let glow = null;
      if (kind === 'gun') glow = el('path', { class: 'glow' }, turn);
      if (kind === 'step') el('path', { class: 'smoke', d: shapes.step, filter: 'url(#snSoft)' }, turn);
      const arc = el('path', { class: 'arc', d: kind === 'gun' ? '' : shapes[kind], ...(kind === 'dmg' ? { fill: 'url(#snDmg)' } : kind === 'step' ? { fill: 'url(#snStep)' } : {}) }, turn);
      const icon = el('use', { href: kind === 'step' ? '#snFeet' : '#snBurst' }, g);
      m = { kind, g, turn, arc, glow, icon, pos: new THREE.Vector3(), life: 0, max: 0, t: 0, flick: 0, born: 0 };
      marks.set(key, m);
    }
    m.pos.copy(pos);
    return m;
  }
  const drop = (key) => { const m = marks.get(key); if (m) { m.g.remove(); marks.delete(key); } };

  size();
  addEventListener('resize', size);

  return {
    // You were shot from `from`.
    damage(from, amount) {
      let m = null;
      for (const o of marks.values()) if (o.kind === 'dmg' && o.pos.distanceToSquared(from) < 9) m = o;
      // (more hits from the same place add up: the crescent grows, then eases back as it fades)
      const hard = Math.min(1, (m?.life > 0 ? m.hard * Math.min(1, m.life / DMG_LIFE) : 0) + hardOf(amount));
      if (!m) m = mark('dmg', 'dmg' + n++, from);
      m.hard = hard;
      m.arc.setAttribute('d', dmgShape(hard));
      m.life = m.max = DMG_LIFE; m.born = 0;
    },
    // A shot you can hear (not yours), fired from `from` by `key`.
    gunfire(from, key) {
      if (_d.subVectors(from, camera.position).lengthSq() > GUN_RANGE * GUN_RANGE) return;
      const m = mark('gun', 'gun' + key, from);
      if (m.life <= 0) m.born = 0;
      m.life = m.max = GUN_LIFE;
    },
    reset() { for (const k of [...marks.keys()]) drop(k); last.clear(); },

    // sources: [{ key, pos, dead }], everyone else on the map; me: where you stand.
    update(dt, sources, me) {
      // Footsteps: anyone close and moving faster than a sneak.
      for (const s of sources) {
        const l = last.get(s.key);
        if (!l) { last.set(s.key, { pos: s.pos.clone(), v: 0 }); continue; }
        const v = dt > 0 ? Math.hypot(s.pos.x - l.pos.x, s.pos.z - l.pos.z) / dt : 0;
        l.v += (v - l.v) * Math.min(1, dt * 8);
        l.pos.copy(s.pos);
        const d = Math.hypot(s.pos.x - me.x, s.pos.z - me.z);
        if (!s.dead && l.v > STEP_SPEED && d < STEP_RANGE && d > 1) {
          const m = mark('step', 'step' + s.key, s.pos);
          m.life = m.max = STEP_LIFE;
          m.near = 1 - d / STEP_RANGE;
        }
      }

      camera.getWorldDirection(_f); _f.y = 0; _f.normalize();
      for (const [key, m] of marks) {
        m.life -= dt; m.born += dt; m.t += dt;
        if (m.life <= 0) { drop(key); continue; }
        _d.subVectors(m.pos, me).setY(0);
        const ang = Math.atan2(_d.x * -_f.z + _d.z * _f.x, _d.x * _f.x + _d.z * _f.z); // 0 ahead, + right
        // (a shot from the same place as one that hit you shows as the hit)
        let hide = false;
        if (m.kind === 'gun') for (const o of marks.values()) if (o.kind === 'dmg' && o.pos.distanceToSquared(m.pos) < 16) hide = true;
        const fade = Math.min(1, m.life / 0.45) * Math.min(1, m.born / 0.08);
        let op = hide ? 0 : fade;
        if (m.kind === 'step') op *= 0.45 + 0.55 * (m.near ?? 1);
        m.g.style.opacity = op.toFixed(3);
        if (op <= 0) continue;

        // Footsteps of someone in view: over their head, no arc.
        let onScreen = false;
        if (m.kind === 'step') {
          _p.copy(m.pos); _p.y += 2.75; _p.project(camera);
          onScreen = _p.z < 1 && Math.abs(_p.x) < 0.9 && Math.abs(_p.y) < 0.9;
        }
        m.turn.style.display = onScreen ? 'none' : '';
        const deg = (ang * 180) / Math.PI;
        if (m.kind === 'dmg') m.g.classList.toggle('behind', Math.abs(deg) > 110); // (out of sight: it pulses)
        m.turn.setAttribute('transform', `translate(${cx} ${cy}) rotate(${deg.toFixed(2)})`);
        // A hit lands with a punch: the crescent swells out and settles.
        const pop = m.kind === 'dmg' ? 1 + 0.12 * Math.max(0, 1 - m.born / 0.18) : 1;
        if (m.kind === 'dmg') m.turn.setAttribute('transform', `translate(${cx} ${cy}) rotate(${deg.toFixed(2)}) scale(${pop.toFixed(3)})`);
        if (m.kind === 'gun' && (m.flick -= dt) <= 0) {
          m.flick = 0.05;
          const d = current(R, SPAN.gun, 3.2);
          m.arc.setAttribute('d', d);
          m.glow.setAttribute('d', d);
        }
        // The icon: in the middle of the arc, upright (outside the ring a little), or over the head.
        let ix, iy;
        if (onScreen) { ix = (_p.x * 0.5 + 0.5) * W; iy = (-_p.y * 0.5 + 0.5) * H; }
        else { const r = R + (m.kind === 'step' ? 4 : 2); ix = cx + Math.sin(ang) * r; iy = cy - Math.cos(ang) * r; }
        const sc = (m.kind === 'step' ? 1 : 0.95) * (m.kind === 'dmg' ? pop * 1.08 : 1) * (m.kind === 'gun' ? 0.92 + 0.1 * Math.random() : 1);
        m.icon.setAttribute('transform', `translate(${ix.toFixed(1)} ${iy.toFixed(1)}) scale(${sc.toFixed(3)})`);
      }
    },
  };
}
