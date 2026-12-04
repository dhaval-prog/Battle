// Play HUD: health bar (white / yellow / red, with the lost part flashing and
// draining away), armour and helmet bars, supply counts, ammo, the red low-health glow,
// hit-direction arcs round the crosshair, and button states (reload and
// bandage progress rings, grenade countdown).
import { MAX_HP, MAX_ARMOUR, MAX_HELMET, MAG } from '../player/vitals.js';

export function createHud() {
  const q = (s) => document.querySelector(s);
  const qa = (s) => document.querySelectorAll(s);
  const vit = q('#vitals');
  const fill = vit.querySelector('.v-fill'), lost = vit.querySelector('.v-lost');
  const afill = vit.querySelector('.v-afill'), hfill = vit.querySelector('.v-hfill');
  const lowHp = q('#lowHp'), hitDirs = q('#hitDirs');
  const healBar = q('#healBar'), hbFill = healBar.querySelector('.hb-fill');
  const ammoHud = q('#ammoHud');
  const pips = [...ammoHud.querySelectorAll('.ah-pips i')], chamberDot = ammoHud.querySelector('.ah-pips u');
  const btn = (a) => q(`#actions [data-act="${a}"]`);
  const reloadBtn = btn('reload'), grenBtn = btn('grenade'), healBtn = btn('heal');
  const grenCnt = grenBtn.querySelector('.cnt');
  const ghost = vit.querySelector('.v-ghost');
  const ring = (b, p) => { b.querySelector('.ring circle:not(.track)').style.strokeDashoffset = 100 - p * 100; };
  // The shotgun's reload: the ring in one segment per shell, the loaded ones lit, over a faint
  // track of all of them; a "+1" rises from the button for each shell pushed in.
  const reloadSvg = reloadBtn.querySelector('.ring'), reloadArc = reloadSvg.querySelector('circle');
  const track = reloadArc.cloneNode();
  track.classList.add('track');
  reloadSvg.insertBefore(track, reloadArc);
  const GAP = 3;
  const dashes = (k, n) => { const seg = 100 / n - GAP; return k > 0 ? `${`${seg} ${GAP} `.repeat(k)}0 100` : '0 100'; };
  let segs = 0, segK = -1;
  const segRing = (k, n) => {
    if (n === segs && k === segK) return;
    if (n !== segs) track.style.strokeDasharray = n ? dashes(n, n) : '';
    segs = n;
    segK = k;
    reloadSvg.classList.toggle('segs', n > 0);
    reloadArc.style.strokeDasharray = n ? dashes(k, n) : '';
    if (n) reloadArc.style.strokeDashoffset = 0;
  };
  const plusAt = [reloadBtn, q('#ammoHud')].filter(Boolean);

  let shown = MAX_HP; // the white part (rises smoothly when healing, drops at once)
  let lostHp = MAX_HP; // the red "just lost" part, drains after a moment
  let lostWait = 0, flashT = 0, glow = 0;
  const last = {};
  const text = (sel, v) => {
    if (last[sel] === v) return;
    last[sel] = v;
    qa(sel).forEach((e) => { e.textContent = v; });
  };

  return {
    // The shotgun: one shell pushed in.
    shellIn() {
      for (const host of plusAt) {
        const el = document.createElement('span');
        el.className = 'plus1';
        el.textContent = '+1';
        host.appendChild(el);
        setTimeout(() => el.remove(), 650);
      }
    },
    // Took a hit: `before` is the HP before it.
    damaged(before) {
      lostHp = Math.max(lostHp, before);
      lostWait = 0.5;
      flashT = 0.35;
      glow = 0.85;
    },
    // A red arc round the crosshair; angle in radians, 0 = in front, + = to the right.
    hitFrom(angle) {
      const el = document.createElement('div');
      el.className = 'hit';
      el.style.transform = `rotate(${angle}rad)`;
      hitDirs.appendChild(el);
      setTimeout(() => el.parentNode?.removeChild(el), 1400);
    },
    reset() {
      shown = lostHp = MAX_HP;
      glow = 0;
      hitDirs.textContent = '';
    },

    // s: { v (Vitals), healP / reloadP (0..1 or null), reloadSegs (shells: segments in the ring, or 0), cook (seconds left or null), aimOn, crouchOn, proneOn, peek,
    //      dry (the shotgun clicked empty: the reload button pulses) }
    update(dt, s) {
      const v = s.v;
      shown = v.hp < shown ? v.hp : Math.min(v.hp, shown + 45 * dt);
      if ((lostWait -= dt) <= 0) lostHp = Math.max(shown, lostHp - 60 * dt);
      fill.style.width = `${(shown / MAX_HP) * 100}%`;
      lost.style.width = `${(lostHp / MAX_HP) * 100}%`;
      // While bandaging: a light green part showing the HP it will add.
      ghost.style.width = s.healP != null ? `${(Math.min(MAX_HP, v.hp + (s.healAdd || 0)) / MAX_HP) * 100}%` : '0%';
      text('.vitals .v-num', String(Math.ceil(v.hp)));
      vit.classList.toggle('mid', v.hp <= 50 && v.hp > 25);
      vit.classList.toggle('low', v.hp <= 25);
      vit.classList.toggle('flash', (flashT -= dt) > 0);
      afill.style.width = `${(v.armour / MAX_ARMOUR) * 100}%`;
      vit.classList.toggle('no-armour', v.armour <= 0);
      hfill.style.width = `${(v.helmet / MAX_HELMET) * 100}%`;
      vit.classList.toggle('no-helmet', v.helmet <= 0 || !v.helmetOn); // broken, or on the belt
      // Red edges: pulsing below 25 HP, and a quick flash on every hit.
      lowHp.classList.toggle('pulse', v.hp > 0 && v.hp <= 25);
      glow = Math.max(0, glow - dt * 1.6);
      lowHp.style.opacity = glow;

      // The shotgun: the tube and the chamber counted apart, "6+1", with a shell icon per round
      // in the tube and a dot for the one in the chamber.
      const pump = v.gun === 'shotgun';
      const tube = Math.max(0, v.mag - 1), chamber = v.mag > 0 ? 1 : 0;
      text('[data-mag]', pump ? `${tube}+${chamber}` : String(v.mag));
      text('[data-reserve]', `/${v.reserve}`);
      ammoHud.classList.toggle('pump', pump);
      if (pump) {
        pips.forEach((p, i) => p.classList.toggle('off', i >= tube));
        chamberDot.classList.toggle('off', !chamber);
      }
      reloadBtn.classList.toggle('pulse', !!s.dry && v.reserve > 0 && s.reloadP == null);
      text('[data-gcount]', String(v.grenades));
      text('[data-bcount]', String(v.bandages));
      ammoHud.classList.toggle('empty', v.mag === 0);
      reloadBtn.classList.toggle('low', v.mag > 0 && v.mag <= (v.magSize ?? MAG) * 0.3);
      reloadBtn.classList.toggle('empty', v.mag === 0);
      reloadBtn.classList.toggle('used-up', v.reserve === 0 && s.reloadP == null);
      grenBtn.classList.toggle('used-up', v.grenades === 0 && s.cook == null);
      healBtn.classList.toggle('used-up', v.bandages === 0 || (v.hp >= MAX_HP && s.healP == null));

      // Progress rings and the grenade countdown on the buttons.
      reloadBtn.classList.toggle('busy', s.reloadP != null);
      segRing(s.reloadSegs ? Math.round(s.reloadP * s.reloadSegs) : 0, s.reloadP != null ? s.reloadSegs || 0 : 0);
      if (s.reloadP != null && !s.reloadSegs) ring(reloadBtn, s.reloadP);
      healBtn.classList.toggle('busy', s.healP != null);
      if (s.healP != null) ring(healBtn, s.healP);
      healBar.classList.toggle('hidden', s.healP == null);
      if (s.healP != null) hbFill.style.width = `${s.healP * 100}%`;
      grenBtn.classList.toggle('cooking', s.cook != null);
      grenBtn.classList.toggle('low', s.cook != null && s.cook < 1.5);
      const g = s.cook != null ? s.cook.toFixed(1) : '';
      if (grenCnt.textContent !== g) grenCnt.textContent = g;

      // Switches that stay on look switched on.
      btn('aim').classList.toggle('on', !!s.aimOn);
      btn('crouch').classList.toggle('on', !!s.crouchOn);
      btn('prone')?.classList.toggle('on', !!s.proneOn);
      btn('peekL').classList.toggle('on', s.peek < 0);
      btn('peekR').classList.toggle('on', s.peek > 0);
    },
  };
}
