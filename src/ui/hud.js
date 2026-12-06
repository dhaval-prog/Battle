// Play HUD: health bar (white / yellow / red, with the lost part flashing and
// draining away), supply counts, ammo, the red low-health glow,
// hit-direction arcs round the crosshair, and button states (reload and
// bandage progress rings, grenade countdown).
import { MAX_HP, MAG } from '../player/vitals.js';

export function createHud() {
  const q = (s) => document.querySelector(s);
  const qa = (s) => document.querySelectorAll(s);
  const vit = q('#vitals');
  const fill = vit.querySelector('.v-fill'), lost = vit.querySelector('.v-lost');
  const lowHp = q('#lowHp'), hitDirs = q('#hitDirs');
  const healBar = q('#healBar'), hbFill = healBar.querySelector('.hb-fill');
  const ammoHud = q('#ammoHud');
  const btn = (a) => q(`#actions [data-act="${a}"]`);
  const reloadBtn = btn('reload'), grenBtn = btn('grenade'), healBtn = btn('heal');
  const grenCnt = grenBtn.querySelector('.cnt');
  const ghost = vit.querySelector('.v-ghost');
  const ring = (b, p) => { b.querySelector('.ring circle:not(.track)').style.strokeDashoffset = 100 - p * 100; };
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

    // s: { v (Vitals), healP / reloadP (0..1 or null), cook (seconds left or null), aimOn, crouchOn, proneOn, peek }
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
      // Red edges: pulsing below 25 HP, and a quick flash on every hit.
      lowHp.classList.toggle('pulse', v.hp > 0 && v.hp <= 25);
      glow = Math.max(0, glow - dt * 1.6);
      lowHp.style.opacity = glow;

      // Armour (a match): the vest's points as a blue bar under the health, and the helmet.
      const ar = vit.querySelector('.v-armor');
      if (ar) {
        ar.classList.toggle('hidden', !(v.armor > 0 || v.helmet));
        ar.querySelector('.v-arfill').style.width = `${Math.max(0, Math.min(100, v.armor ?? 0))}%`;
        ar.querySelector('.v-helm').classList.toggle('hidden', !v.helmet);
      }
      text('[data-mag]', String(v.mag));
      text('[data-reserve]', `/${v.reserve}`);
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
      if (s.reloadP != null) ring(reloadBtn, s.reloadP);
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
