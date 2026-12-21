// Play HUD: health bar (white / yellow / red, with the lost part flashing and
// draining away), supply counts, ammo, the red low-health glow,
// hit-direction arcs round the crosshair, and button states (reload and
// med inject progress rings, grenade countdown).
import { MAX_HP, MAG, GUN_AMMO } from '../player/vitals.js';
const RAR = { rocket: 'legendary', sniper: 'legendary', tommy: 'epic', pistol: 'rare' };

export function createHud() {
  const q = (s) => document.querySelector(s);
  const qa = (s) => document.querySelectorAll(s);
  const vit = q('#vitals');
  const fill = vit.querySelector('.v-fill'), lost = vit.querySelector('.v-lost');
  const lowHp = q('#lowHp'), hitDirs = q('#hitDirs');
  const healBar = q('#healBar'), hbFill = healBar.querySelector('.hb-fill');
  const ammoHud = q('#ammoHud');
  const arc = q('#ammoArc'), arcTicks = arc?.querySelector('.ticks'), arcFill = arc?.querySelector('.rl-fill');
  let arcN = 0, arcLit = -1;
  // The ammo arc's ticks: one per round, from straight below (the first) round to straight right (the last).
  const buildArc = (n) => {
    arcN = n; arcLit = -1;
    const NS = 'http://www.w3.org/2000/svg', step = (Math.PI / 2) / n;
    arcTicks.textContent = '';
    // (A gun of one or two rounds, the rocket launcher: no curve; one tick as wide as the quarter circle is a blob.)
    if (n <= 2) return;
    for (let i = 0; i < n; i++) {
      const a = Math.PI / 2 - (i + 0.5) * step, c = Math.cos(a), sn = Math.sin(a);
      const l = document.createElementNS(NS, 'line');
      l.setAttribute('x1', (c * 86).toFixed(2)); l.setAttribute('y1', (sn * 86).toFixed(2));
      l.setAttribute('x2', (c * 98).toFixed(2)); l.setAttribute('y2', (sn * 98).toFixed(2));
      l.setAttribute('stroke-width', Math.min(6, 92 * step * 0.5).toFixed(2));
      // (bright and full at the first rounds, fading toward the last, as the light runs out along the curve)
      l.style.setProperty('--f', (1 - (i / Math.max(1, n - 1)) * 0.62).toFixed(2));
      arcTicks.appendChild(l);
    }
    // A dust of sparks drifting off the bright end.
    for (let i = 0; i < 26; i++) {
      const a = Math.PI / 2 - Math.random() ** 1.6 * (Math.PI / 2) * 0.55, r = 92 + (Math.random() - 0.5) * 26;
      const d = document.createElementNS(NS, 'circle');
      d.setAttribute('cx', (Math.cos(a) * r).toFixed(1)); d.setAttribute('cy', (Math.sin(a) * r).toFixed(1));
      d.setAttribute('r', (0.5 + Math.random() * 0.8).toFixed(2));
      d.style.animationDelay = `${(-Math.random() * 2.4).toFixed(2)}s`;
      d.classList.add('spark');
      arcTicks.appendChild(d);
    }
  };
  // Inventory slots (guns, grenades, first aid) over the health bar.
  const inv = q('#inv'), slots = {};
  inv?.querySelectorAll('.slot').forEach((el) => { slots[el.dataset.slot] = el; });
  const invFill = slots.heal?.querySelector('.fill');
  const btn = (a) => q(`#actions [data-act="${a}"]`);
  const reloadBtn = btn('reload'), grenBtn = btn('grenade'), healBtn = btn('heal');
  const grenCnt = grenBtn.querySelector('.cnt');
  const ghost = vit.querySelector('.v-ghost');
  const ring = (b, p) => { b.querySelector('.ring circle:not(.track)').style.strokeDashoffset = 100 - p * 100; };
  let shown = MAX_HP; // the white part (rises smoothly when healing, drops at once)
  let healGlowT = 0; // s the green shimmer stays on
  let lostHp = MAX_HP; // the red "just lost" part, drains after a moment
  let lostWait = 0, flashT = 0, glow = 0;
  let nadeShown = 'frag';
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
      shown = lostHp = MAX_HP; healGlowT = 0;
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
      // While injecting: a light green part showing the HP it will add.
      ghost.style.width = s.healP != null ? `${(Math.min(MAX_HP, v.hp + (s.healAdd || 0)) / MAX_HP) * 100}%` : '0%';
      text('.vitals .v-num', String(Math.ceil(v.hp)));
      // Healing (injecting, or the bar still filling up from it): the bar shimmers in the medicine's green.
      if (s.healP != null || shown < v.hp - 0.05) healGlowT = 0.4; // (shown only lags behind when rising)
      vit.classList.toggle('healing', (healGlowT -= dt) > 0);
      vit.classList.toggle('mid', v.hp <= 50 && v.hp > 25);
      vit.classList.toggle('low', v.hp <= 25);
      vit.classList.toggle('flash', (flashT -= dt) > 0);
      // Red edges: pulsing below 25 HP, and a quick flash on every hit.
      lowHp.classList.toggle('pulse', v.hp > 0 && v.hp <= 25);
      glow = Math.max(0, glow - dt * 1.6);
      lowHp.style.opacity = glow;

      text('[data-mag]', String(v.mag));
      text('[data-reserve]', `/${v.reserve}`);
      const nade = s.nade ?? { kind: 'frag', n: v.grenades };
      text('[data-gcount]', String(nade.n));
      // The grenade button and slot show the kind picked (frag or Red Smoke).
      if (nade.kind !== nadeShown) {
        nadeShown = nade.kind;
        const src = nade.kind === 'smoke' ? '/icons/red-smoke.svg' : '/icons/grenade.png';
        qa('.gren-img, #inv .slot.nade .art').forEach((e) => { e.src = src; });
        grenBtn.classList.toggle('smoke', nade.kind === 'smoke');
        slots.grenade?.classList.toggle('smoke', nade.kind === 'smoke');
      }
      text('[data-bcount]', String(v.bandages));
      ammoHud.classList.toggle('empty', v.mag === 0);
      if (arc) {
        const n = v.magSize ?? MAG;
        if (n !== arcN) buildArc(n);
        if (v.mag !== arcLit) { arcLit = v.mag; arcTicks.childNodes.forEach((l, i) => i < arcN && l.classList.toggle('on', i < v.mag)); }
        arc.classList.toggle('low', v.mag > 0 && v.mag <= n * 0.3);
        arc.classList.toggle('empty', v.mag === 0);
        arc.classList.toggle('reloading', s.reloadP != null);
        if (s.reloadP != null) arcFill.style.strokeDashoffset = String(100 - s.reloadP * 100);
      }
      reloadBtn.classList.toggle('low', v.mag > 0 && v.mag <= (v.magSize ?? MAG) * 0.3);
      reloadBtn.classList.toggle('empty', v.mag === 0);
      reloadBtn.classList.toggle('used-up', v.reserve === 0 && s.reloadP == null);
      grenBtn.classList.toggle('used-up', nade.n === 0 && s.cook == null);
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
      const cb = btn('crouch');
      cb.classList.toggle('on', !!s.crouchOn || !!s.proneOn);
      cb.classList.toggle('prone', !!s.proneOn);

      // Inventory: the gun in the hands is picked out; a gun's count is all its rounds (magazine and carried).
      if (inv && s.inv) {
        // The two weapon slots: either gun in each.
        for (let i = 0; i < 2; i++) {
          const el = slots[i], g = s.inv.slots[i], gun = GUN_AMMO[g] !== undefined;
          if (el.dataset.gun !== (gun ? g : '')) { el.dataset.gun = gun ? g : ''; el.dataset.rar = RAR[g] ?? 'common'; }
          const a = gun ? v.ammo('s' + i, g) : null;
          text(`[data-ammo="${i}"]`, a ? String(a.mag + a.reserve) : '');
          el.classList.toggle('sel', gun && s.inv.hand === i);
          // Its scope (a loot box's 2x / 4x / 8x): a badge in the scope's colour.
          const o = gun ? s.inv.optics?.[i] ?? 0 : 0;
          if (el.dataset.optic !== String(o)) { el.dataset.optic = String(o); const b = el.querySelector('.optic'); if (b) b.textContent = o ? `${o}×` : ''; }
          el.classList.toggle('gone', !g);
          el.classList.toggle('dry', !!a && a.mag + a.reserve === 0);
          el.classList.toggle('low', !!a && 's' + i === v.key && v.mag > 0 && v.mag <= v.magSize * 0.3);
        }
        slots.grenade.classList.toggle('dry', nade.n === 0);
        slots.grenade.classList.toggle('sel', s.cook != null);
        slots.heal.classList.toggle('dry', v.bandages === 0);
        slots.heal.classList.toggle('sel', s.healP != null);
        invFill.style.transform = `scaleX(${s.healP ?? 0})`;
        // Crimson's Arc Shield: there with some left; its seconds and what's left of it.
        const sh = s.shield, se = slots.shield;
        if (se) {
          se.classList.toggle('has', !!sh);
          if (sh) {
            se.classList.toggle('sel', sh.on);
            text('[data-scount]', `${Math.ceil(sh.left)}s`);
            se.querySelector('.fill').style.transform = `scaleX(${Math.min(sh.left / sh.max, sh.hp).toFixed(3)})`;
            se.classList.toggle('weak', Math.min(sh.left / sh.max, sh.hp) < 0.35);
          }
        }
      }
      btn('peekL').classList.toggle('on', s.peek < 0);
      btn('peekR').classList.toggle('on', s.peek > 0);
      const pb = btn('peek');
      if (pb) { pb.classList.toggle('on', s.peek !== 0); pb.classList.toggle('lean-l', s.peek < 0); pb.classList.toggle('lean-r', s.peek > 0); }
    },
  };
}
