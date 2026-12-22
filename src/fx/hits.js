// How a character shows it was hit, cartoon style, without words: its body flashes white (warm yellow for a
// head shot), it squashes and leans away from the shot and springs back, a bar over its head shows what's
// left (what the hit took stays white for a moment, then drains), and a kill pops it in a cloud with dizzy
// stars and freezes the game for a split second. The damage pops up as a blue number, a burst of light
// flares where the bullet went in, and a blue arc sweeps over the head.
// The switches are in fx/style.js.
import * as THREE from 'three';
import { HIT_STYLE } from './style.js';
import { TILE } from './pop.js';

const FLASH = 0.12; // s the flash takes to fade
const FLASH_GAP = 0.2; // s: a full flash at most this often (no strobing under automatic fire)
const FLINCH = 0.18; // s
const BAR_SHOW = 2.2; // s the bar stays after a hit
const LAG_DELAY = 0.35; // s before the white part drains
const STOP = 0.033; // s the game freezes on a kill (two frames)
const ARC_TIME = 0.55; // s the blue arc over the head stays
const WHITE = new THREE.Color(1, 1, 1), GOLD = new THREE.Color(1, 0.86, 0.3);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Vector3();

// The flash: every material of the body gets a colour it is mixed towards (amount in w).
function prepFlash(root) {
  if (root.userData.hitFlash) return root.userData.hitFlash; // (done already: its state was let go, see update)
  const u = root.userData.hitFlash = { value: new THREE.Vector4(1, 1, 1, 0) };
  root.traverse((o) => {
    if (!o.isMesh || o.userData.outline) return;
    for (const m of [].concat(o.material)) {
      if (m.userData.hitFlash) continue;
      m.userData.hitFlash = u;
      const before = m.onBeforeCompile, key = m.customProgramCacheKey;
      m.onBeforeCompile = (sh, r) => {
        before?.call(m, sh, r);
        sh.uniforms.uHit = m.userData.hitFlash;
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec4 uHit;')
          .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, uHit.rgb, uHit.a);');
      };
      m.customProgramCacheKey = () => key.call(m) + 'hit';
      m.needsUpdate = true;
    }
  });
  return u;
}

export class HitFx {
  constructor(pops, layer = document.body, smoke = null) {
    this.pops = pops;
    this.smoke = smoke; // (soft smoke, for a kill's cloud)
    this.layer = layer;
    this.on = new Map(); // target -> state
    this.stop = 0; // s of hit-stop left (main.js slows the game while > 0)
    this.stars = []; // dizzy stars: { at, t, life }
  }

  _state(target) {
    let s = this.on.get(target);
    if (!s) {
      s = { u: prepFlash(target.c.root), flash: 0, lastFlash: -9, flinch: 1, dir: new THREE.Vector3(), base: target.c.root.scale.clone(), max: 0, hp: 0, lag: 0, lagWait: 0, show: 0, bar: null, t: 0 };
      this.on.set(target, s);
    }
    return s;
  }

  // Puts the hit flash into a new target's materials before it is first drawn (a material changed after that is
  // compiled again: a stall). Returns the target.
  prep(target) { this._state(target); return target; }

  // A bullet reached the target: at (world), dir (its flight), head, amount (hp it took), hpBefore, kill.
  hit(target, { at, dir, head = false, amount = 0, hpBefore = 100, kill = false, camera }) {
    const S = HIT_STYLE, s = this._state(target);
    s.max = Math.max(s.max, hpBefore, 1);
    if (S.flash) {
      const strong = s.t - s.lastFlash > FLASH_GAP || kill;
      s.flash = strong ? 1 : Math.max(s.flash, 0.45); // (between full flashes, a softer one)
      if (strong) s.lastFlash = s.t;
      s.u.value.set(...(head ? GOLD : WHITE).toArray(), 0);
    }
    if (S.flinch) { s.flinch = 0; s.dir.copy(dir).setY(0).normalize(); s.amp = head ? 1.4 : 1; }
    if (S.healthBar) {
      s.lag = s.show <= 0 ? hpBefore : Math.max(s.lag, hpBefore); // (a fresh bar starts from the health before the hit)
      s.hp = Math.max(0, hpBefore - amount);
      s.lagWait = LAG_DELAY;
      s.show = BAR_SHOW;
      s.shake = 0.15;
    }
    if (S.numbers && camera) this._number(at, Math.round(amount), head, camera, kill);
    if (S.boom && camera) this._boom(at, camera);
    else if (S.glow && camera) this._glow(at, head, camera);
    if (S.arc && camera) { s.arcT = 0; s.arcHead = head; s.arcKill = kill; }
    if (kill && S.kill) {
      this.stop = STOP;
      const chest = target.c.root.position.clone().add(_v.set(0, 1, 0));
      (this.smoke ?? this.pops).puffs(chest, { n: 7, size: 0.5, speed: 2, up: 1, life: 1.3, spread: 0.4, alpha: 0.85, grow: 2.6 });
      this.stars.push({ at: target.c.root.position.clone(), t: 0, life: 2.4, target });
    }
  }

  // How many pixels a metre is at `p` (for marks drawn over the scene that should keep its size).
  _ppm(p, camera) {
    const d = Math.max(0.5, -_c.copy(p).applyMatrix4(camera.matrixWorldInverse).z);
    return innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * d);
  }

  // A flare of light where the bullet went in: a white core and a blue ring opening out.
  _glow(at, head, camera) {
    _v.copy(at).project(camera);
    if (_v.z > 1) return;
    const px = THREE.MathUtils.clamp(this._ppm(at, camera) * 0.55, 26, 120);
    const el = this._el('hitGlow', (e, el) => e.target === el);
    el.className = 'hitGlow' + (head ? ' head' : '');
    el.style.left = `${(_v.x * 0.5 + 0.5) * innerWidth}px`;
    el.style.top = `${(-_v.y * 0.5 + 0.5) * innerHeight}px`;
    el.style.width = el.style.height = `${px}px`;
    if (!el.firstChild) el.innerHTML = '<i class="core"></i><i class="ring"></i>';
    this.layer.appendChild(el);
  }

  // The player's explosion picture, played where the bullet went in: a flash, a puff of fire, then smoke
  // that breaks up (nine frames in /icons/hit-boom.png).
  _boom(at, camera) {
    _v.copy(at).project(camera);
    if (_v.z > 1) return;
    const px = THREE.MathUtils.clamp(this._ppm(at, camera) * 1.3, 56, 220);
    const el = this._el('hitBoom', (e) => e.animationName === 'hbFade');
    el.className = 'hitBoom';
    el.style.left = `${(_v.x * 0.5 + 0.5) * innerWidth}px`;
    el.style.top = `${(-_v.y * 0.5 + 0.5) * innerHeight}px`;
    el.style.width = el.style.height = `${px}px`;
    el.style.rotate = `${Math.round((Math.random() - 0.5) * 50)}deg`; // (not the same twice)
    this.layer.appendChild(el);
  }

  _arc(s) {
    if (!s.arc) {
      s.arc = document.createElement('div');
      s.arc.className = 'hitArc';
      const id = 'ha' + Math.random().toString(36).slice(2, 8);
      s.arc.innerHTML = `<svg viewBox="-60 -30 120 40" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" style="stop-color:var(--c);stop-opacity:0"/><stop offset=".5" style="stop-color:var(--c)"/><stop offset="1" style="stop-color:var(--c);stop-opacity:0"/></linearGradient></defs><path class="glow" d="M-48 4 Q0 -34 48 4" style="stroke:url(#${id})"/><path class="main" d="M-48 4 Q0 -34 48 4" pathLength="100" style="stroke:url(#${id})"/></svg>`;
      this.layer.appendChild(s.arc);
    }
    return s.arc;
  }

  _number(at, n, head, camera, kill) {
    _v.copy(at).project(camera);
    if (_v.z > 1) return;
    const el = this._el('dmgNum', () => true);
    el.className = 'dmgNum' + (head ? ' head' : '') + (kill ? ' kill' : '');
    el.textContent = n;
    // (up and to the right of the hit, as if knocked off it, a little apart each time)
    // Hits close together climb in a short stair instead of landing on one another.
    const now = performance.now();
    this._numK = now - (this._numT ?? 0) < 450 ? ((this._numK ?? 0) + 1) % 4 : 0;
    this._numT = now;
    el.style.left = `${(_v.x * 0.5 + 0.5) * innerWidth + 30 + this._numK * 10 + Math.random() * 8}px`;
    el.style.top = `${(-_v.y * 0.5 + 0.5) * innerHeight - 4 - this._numK * 20 - Math.random() * 6}px`;
    el.style.setProperty('--dx', `${8 + Math.random() * 18}px`);
    this.layer.appendChild(el);
  }

  // A mark's element: one that finished its animation (`done(event, el)`: the end of the whole of it), taken off the
  // page and kept for the next hit, or a new one. (Put back on the page, its animation plays from the start.)
  _el(kind, done) {
    const free = ((this._free ??= {})[kind] ??= []);
    const el = free.pop();
    if (el) return el;
    const n = document.createElement('div');
    n.addEventListener('animationend', (e) => { if (n.isConnected && done(e, n)) { n.remove(); if (free.length < 24) free.push(n); } });
    return n;
  }

  _bar(s) {
    if (!s.bar) {
      s.bar = document.createElement('div');
      s.bar.className = 'ehp';
      s.bar.innerHTML = '<i class="lag"></i><i class="cur"></i>';
      this.layer.appendChild(s.bar);
    }
    return s.bar;
  }

  update(dt, camera) {
    for (const [target, s] of this.on) {
      // (a soldier taken out of the game: let go of; made again from its materials if it comes back)
      if (!target.c.root.parent && s.flash <= 0 && s.show <= 0 && !s.bar) { s.u.value.w = 0; this.on.delete(target); continue; }
      s.t += dt;
      // Flash.
      if (s.flash > 0) s.flash = Math.max(0, s.flash - dt / FLASH);
      s.u.value.w = s.flash * s.flash;
      // Flinch: squash and lean away, then a springy settle (on top of whatever the body is doing).
      const root = target.c.root;
      if (s.flinch < 1) {
        s.flinch = Math.min(1, s.flinch + dt / (HIT_STYLE.squash ? FLINCH : FLINCH * 1.6));
        // (cartoon: out and back with a little overshoot; real: a sharp jolt back, a slower recovery)
        const k = s.flinch, e = (HIT_STYLE.squash ? Math.sin(k * Math.PI) * (1 - k * 0.6) : k < 0.15 ? k / 0.15 : (1 - (k - 0.15) / 0.85) ** 2) * s.amp;
        const sq = HIT_STYLE.squash ? 0.1 * e : 0;
        if (sq) root.scale.set(s.base.x * (1 + sq * 0.5), s.base.y * (1 - sq), s.base.z * (1 + sq * 0.5));
        // Lean: the body tips away from the shot (in its own frame).
        const lx = s.dir.x, lz = s.dir.z, c = Math.cos(root.rotation.y), sn = Math.sin(root.rotation.y);
        const fx = c * lx - sn * lz, fz = sn * lx + c * lz;
        const lean = HIT_STYLE.squash ? 0.2 : 0.12; // (a jolt, not a wobble)
        root.rotation.x = fz * lean * e;
        root.rotation.z = -fx * lean * e;
        if (k >= 1) { root.scale.copy(s.base); root.rotation.x = root.rotation.z = 0; }
      }
      // The blue arc over the head: sweeps across, holds, fades (sized to the distance).
      if (s.arcT !== undefined && s.arcT < ARC_TIME) {
        s.arcT += dt;
        const el = this._arc(s);
        _w.copy(root.position).add(_v.set(0, 2.2, 0));
        const w = THREE.MathUtils.clamp(this._ppm(_w, camera) * 1.0, 46, 170);
        _w.project(camera);
        const k = s.arcT / ARC_TIME, gone = k >= 1 || _w.z > 1;
        el.style.opacity = gone ? '0' : String(Math.min(1, (1 - k) / 0.35));
        if (!gone) {
          el.style.width = `${w}px`;
          el.style.transform = `translate(${(_w.x * 0.5 + 0.5) * innerWidth - w / 2}px, ${(-_w.y * 0.5 + 0.5) * innerHeight - w / 3}px) scale(${1 + 0.18 * Math.max(0, 1 - k * 5)})`;
          el.style.setProperty('--sweep', String(Math.max(0, 100 - k * 100 * 6)));
          el.classList.toggle('head', !!s.arcHead);
          el.classList.toggle('kill', !!s.arcKill);
        }
      }
      // Health bar over the head.
      if (s.show > 0 || s.bar) {
        s.show -= dt;
        if (s.lagWait > 0) s.lagWait -= dt;
        else s.lag = Math.max(s.hp, s.lag - s.max * dt * 1.6);
        if (s.shake > 0) s.shake -= dt;
        const bar = this._bar(s);
        const dead = target.dead;
        _w.copy(root.position).add(_v.set(0, 2.05, 0)).project(camera);
        const off = s.show <= 0 || _w.z > 1 || (dead && s.lag <= s.hp);
        bar.style.opacity = off ? '0' : String(Math.min(1, s.show / 0.3));
        if (!off) {
          const j = s.shake > 0 ? (Math.random() - 0.5) * 5 : 0;
          bar.style.transform = `translate(${(_w.x * 0.5 + 0.5) * innerWidth - 32 + j}px, ${(-_w.y * 0.5 + 0.5) * innerHeight + j * 0.5}px)`;
          bar.children[0].style.width = `${(100 * s.lag) / s.max}%`;
          bar.children[1].style.width = `${(100 * s.hp) / s.max}%`;
          bar.classList.toggle('low', s.hp / s.max < 0.3);
        }
        if (s.show <= -1 && !dead) s.max = 0; // (a fresh life starts a fresh bar)
      }
    }
    // Dizzy stars circling where the head lies.
    for (let i = this.stars.length - 1; i >= 0; i--) {
      const st = this.stars[i];
      st.t += dt;
      if (st.t > st.life || !st.target.dead) { this.stars.splice(i, 1); continue; }
      const grow = Math.min(1, st.t / 0.3) * (1 - Math.max(0, (st.t - st.life + 0.4) / 0.4));
      const head = st.target.c.bones?.Head;
      const c = head ? head.getWorldPosition(_w) : _w.copy(st.target.c.root.position).setY(st.target.c.root.position.y + 0.3);
      for (let k = 0; k < 3; k++) {
        const a = st.t * 4 + (k / 3) * Math.PI * 2;
        this.pops.once(_v.set(c.x + Math.cos(a) * 0.3, c.y + 0.28 + Math.sin(a * 2) * 0.04, c.z + Math.sin(a) * 0.3), 0.17 * grow, TILE.DIZZY, [1, 1, 1], a);
      }
    }
    if (this.stop > 0) this.stop -= dt;
  }
}
