// The play HUD in the slanted white-ink style: a match bar at the top (players left, the clock, a box per
// player round the emblem: yours blue, theirs red), a round minimap that turns with the view (north marker,
// loot boxes, guns on the ground by rarity, team mates and enemies), your portrait with the health number
// and one solid bar (the part just lost shows white for a moment, then drains), and on desktop the ammo count
// over the gun's outline with the heal (H), grenade (G) tiles. On phones the buttons
// keep the bottom right; the minimap and the health block are placed by the button layout (Settings >
// Layout can move, resize, fade or hide them) and the inventory slots become slanted tiles with the icons.
// It only reads the game (vitals, hero, enemies, loot): hud.js still runs the old pieces it hides.
import './hudPro.css';

const ICON = { tommy: '/hud/tommy.png', pistol: '/hud/pistol.png', sniper: '/hud/sniper.png', shotgun: '/hud/shotgun.png', heal: '/hud/heal.png', grenade: '/hud/grenade.png', smoke: '/icons/red-smoke.svg', shield: '/hud/shield.svg' };
const PORTRAIT = { cyborg: '/hud/portrait-cyborg.png' };
const RARITY = { tommy: '#a855f7', pistol: '#3b9bff' }; // guns on the minimap
const BLUE = '#5fd3ff', RED = '#ff5a4a';
const TEAM_SIZE = { team3: 3, team5: 5 }; // boxes a side in the top bar
const SPAN = 44; // m across the minimap
const DRAIN = { wait: 0.35, rate: 70 }; // the white "just lost" part: s before it drains, then hp per s

// One player's box in the top bar: a slanted frame, filled while they're alive.
function slotSvg(lean, fill, alive) {
  const w = 30, h = 46, k = 7;
  const P = (i) => (lean < 0
    ? `${i},${i} ${w - k - i * 0.6},${i} ${w - i},${h - i} ${k + i * 0.6},${h - i}`
    : `${k + i * 0.6},${i} ${w - i},${i} ${w - k - i * 0.6},${h - i} ${i},${h - i}`);
  return `<svg viewBox="0 0 30 46" class="${alive ? '' : 'out'}"><polygon points="${P(1.5)}" fill="none" stroke="#fff" stroke-width="3"/><polygon points="${P(5.5)}" fill="${alive ? fill : 'none'}" stroke="#fff" stroke-width="1.6"/></svg>`;
}

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// g: getters into the game: THREE, camera, settings, vitals, hero(), ctl(), solids(), enemies(), lootBoxes(),
// gearDrops(), nadeKind(), match() → { left: ms | null } while an online match runs (else the clock counts up),
// others() → remote players [{ x, z, alive }] online.
export function createHudPro(g) {
  document.body.classList.add('hudpro');
  const root = document.createElement('div');
  root.id = 'hudPro';
  root.innerHTML = `
  <div class="top"><div class="hd"><span class="lb">1 PLAYER LEFT</span><b class="t">0:00</b></div><div class="rule"></div><div class="row"><div class="side l"></div><img class="em" src="/hud/emblem.png" alt=""><div class="side r"></div></div></div>
  <div class="br">
    <div class="ammo"><div class="num hp-sk hp-ink"><b class="mag">0</b><span class="res">/0</span></div><div class="gun"></div></div>
    <div class="abil">
      <div class="ab heal"><div class="tile"><img class="ic" src="${ICON.heal}" alt=""></div><div class="dots"></div><div class="k">H</div></div>
      <div class="ab nade"><div class="tile"><img class="ic" src="${ICON.grenade}" alt=""></div><div class="dots"></div><div class="k">G</div></div>
      <div class="ab shield"><div class="tile"><img class="ic" src="${ICON.shield}" alt=""><b class="sec">8s</b></div><div class="bar"><i></i></div><div class="k">K</div></div>
    </div>
  </div>`;
  const map = document.createElement('div');
  map.className = 'hp-map';
  map.dataset.act = 'map';
  map.innerHTML = '<div class="disc"><canvas width="356" height="356"></canvas></div><div class="me"></div><div class="n">N</div>';
  const me = document.createElement('div');
  me.className = 'hp-me';
  me.dataset.act = 'hp';
  me.innerHTML = '<img class="fp" alt=""><div class="card"><div class="name hp-sk hp-ink">YOU</div><div class="hpnum hp-sk hp-ink"><b class="hv">100</b><span>/100</span></div><div class="hbar"><i class="gh"></i><i class="fl"></i></div></div>';
  root.append(map, me);
  (document.getElementById('playHud') ?? document.body).appendChild(root);
  const $ = (s) => root.querySelector(s);
  const out = {
    lb: $('.top .lb'), t: $('.top .t'), row: $('.top .row'), l: $('.side.l'), r: $('.side.r'),
    hv: me.querySelector('.hv'), fl: me.querySelector('.fl'), gh: me.querySelector('.gh'), name: me.querySelector('.name'), fp: me.querySelector('.fp'),
    ammo: $('.ammo'), num: $('.ammo .num'), mag: $('.mag'), res: $('.res'), gun: $('.ammo .gun'),
    heal: $('.ab.heal'), nade: $('.ab.nade'), nadeIc: $('.ab.nade .ic'), shield: $('.ab.shield'), shSec: $('.ab.shield .sec'), shBar: $('.ab.shield .bar i'),
    n: map.querySelector('.n'),
  };
  const cv = map.querySelector('canvas'), cx = cv.getContext('2d');
  const last = {};
  const set = (key, el, fn, v) => { if (last[key] !== v) { last[key] = v; fn(el, v); } };
  const text = (key, el, v) => set(key, el, (e, x) => { e.textContent = x; }, v);

  // The floor seen from above, sampled once: its heights as colours, a 4 m grid and the room's edge.
  let floor = null, box = null;
  const buildFloor = () => {
    const solids = g.solids();
    if (!solids?.box) return;
    box = solids.box;
    const W = Math.ceil(box.max.x - box.min.x), D = Math.ceil(box.max.z - box.min.z);
    const res = Math.max(1, Math.min(4, Math.floor(1400 / Math.max(W, D)))); // px per m (bigger maps: fewer)
    floor = document.createElement('canvas');
    floor.width = W * res; floor.height = D * res;
    const m = floor.getContext('2d'), img = m.createImageData(floor.width, floor.height);
    for (let j = 0; j < floor.height; j++) for (let i = 0; i < floor.width; i++) {
      const x = box.min.x + (i + 0.5) / res, z = box.min.z + (j + 0.5) / res, y = solids.ground(x, z, 100);
      const c = y < 0.4 ? [226, 214, 190] : y < 3 ? [196, 160, 112] : y < 7 ? [64, 84, 130] : y < 13 ? [140, 96, 64] : [96, 70, 52];
      const sh = 1 - Math.min(0.25, y * 0.012), o = (j * floor.width + i) * 4;
      img.data[o] = c[0] * sh; img.data[o + 1] = c[1] * sh; img.data[o + 2] = c[2] * sh; img.data[o + 3] = 255;
    }
    m.putImageData(img, 0, 0);
    m.strokeStyle = 'rgba(16,23,42,.13)'; m.lineWidth = 1.5;
    for (let x = 0; x < floor.width; x += 4 * res) { m.beginPath(); m.moveTo(x, 0); m.lineTo(x, floor.height); m.stroke(); }
    for (let y = 0; y < floor.height; y += 4 * res) { m.beginPath(); m.moveTo(0, y); m.lineTo(floor.width, y); m.stroke(); }
    m.strokeStyle = '#10172a'; m.lineWidth = 6; m.strokeRect(0, 0, floor.width, floor.height);
  };
  const icon = (x, y, kind, col) => {
    cx.save(); cx.translate(x, y);
    cx.lineWidth = 3; cx.strokeStyle = '#10172a'; cx.fillStyle = col;
    if (kind === 'enemy') { cx.rotate(Math.PI / 4); cx.fillRect(-7, -7, 14, 14); cx.strokeRect(-7, -7, 14, 14); }
    else if (kind === 'mate') { cx.beginPath(); cx.arc(0, 0, 8, 0, 7); cx.fill(); cx.stroke(); }
    else if (kind === 'box') { cx.fillRect(-9, -7, 18, 14); cx.strokeRect(-9, -7, 18, 14); cx.fillStyle = '#10172a'; cx.fillRect(-9, -2, 18, 3); }
    else { cx.beginPath(); cx.moveTo(0, -9); cx.lineTo(9, 0); cx.lineTo(0, 9); cx.lineTo(-9, 0); cx.closePath(); cx.fill(); cx.stroke(); cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(0, 0, 3, 0, 7); cx.fill(); }
    cx.restore();
  };
  const fwd = new g.THREE.Vector3();
  const drawMap = (p) => {
    if (!floor) buildFloor();
    g.camera.getWorldDirection(fwd);
    const yaw = Math.atan2(fwd.x, fwd.z), c = Math.cos(yaw), s = Math.sin(yaw);
    const S = cv.width, k = S / SPAN;
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#22304d'; cx.fillRect(0, 0, S, S);
    if (floor) {
      cx.translate(S / 2, S / 2); cx.rotate(yaw + Math.PI); cx.scale(-1, 1);
      cx.drawImage(floor, (box.min.x - p.x) * k, (box.min.z - p.z) * k, (box.max.x - box.min.x) * k, (box.max.z - box.min.z) * k);
      cx.setTransform(1, 0, 0, 1, 0, 0);
    }
    // (right of and ahead of the view: up on the map is where you look)
    const view = (x, z) => { const dx = x - p.x, dz = z - p.z; return [-(dx * c - dz * s), dx * s + dz * c]; };
    const put = (x, z, kind, col) => {
      const [right, ahead] = view(x, z);
      let mx = right * k, my = -ahead * k; const r = Math.hypot(mx, my), R = S / 2 - 14;
      if (r > R) { if (kind === 'box' || kind === 'gun') return; mx *= R / r; my *= R / r; } // (people stay on the rim)
      icon(S / 2 + mx, S / 2 + my, kind, col);
    };
    // A battle royale's safe zone: the circle now (blue) and the next one (white, dashed).
    const z = g.zone?.();
    if (z) {
      const ring = (x, zz, r, col, dash) => { const [rx, ra] = view(x, zz); cx.beginPath(); cx.setLineDash(dash); cx.strokeStyle = col; cx.lineWidth = 2; cx.arc(S / 2 + rx * k, S / 2 - ra * k, r * k, 0, Math.PI * 2); cx.stroke(); };
      ring(z.nx, z.nz, z.nr, 'rgba(255,255,255,.85)', [5, 4]);
      ring(z.x, z.z, z.r, '#3aa8ff', []);
      cx.setLineDash([]);
    }
    for (const b of g.lootBoxes()?.boxes ?? []) if (!b.opened) put(b.pos.x, b.pos.z, 'box', '#ffd23a');
    for (const it of g.gearDrops()?.items ?? []) if (it.ground && it.def.kind === 'gun') put(it.ground.position.x, it.ground.position.z, 'gun', RARITY[it.def.id] ?? '#fff');
    const team = teamMode();
    for (const e of g.enemies()) if (!e.dead && e.root.visible !== false) { const mate = team && e.team === 'blue'; put(e.root.position.x, e.root.position.z, mate ? 'mate' : 'enemy', mate ? BLUE : '#ff4a3d'); }
    for (const o of g.others()) if (o.alive) put(o.x, o.z, 'enemy', '#ff4a3d');
    const [nr, na] = view(p.x, p.z - 1), a = Math.atan2(nr, na), R = map.offsetWidth / 2;
    out.n.style.transform = `translate(${(Math.sin(a) * R).toFixed(1)}px, ${(-Math.cos(a) * R).toFixed(1)}px)`;
  };
  const teamMode = () => g.settings.mode && g.settings.mode !== 'solo';

  let t0 = performance.now();
  const H = { ghost: 100, last: 100, hit: 0 };
  // Phones: the inventory slots get the white icons.
  const slots = [...document.querySelectorAll('#inv .slot')];
  const slotIcon = (el) => (el.classList.contains('nade') ? (g.nadeKind() === 'smoke' ? ICON.smoke : ICON.grenade) : el.classList.contains('med') ? ICON.heal : el.classList.contains('shield') ? ICON.shield : ICON[el.dataset.gun] ?? '');
  const dots = (n, max) => Array.from({ length: max }, (_, i) => `<i class="${i < n ? '' : 'off'}"></i>`).join('');

  return {
    el: root,
    // A new match or a respawn: the clock from 0, the health trail full.
    reset() { t0 = performance.now(); H.ghost = H.last = 100; H.hit = 0; },
    update(dt) {
      const v = g.vitals, hero = g.hero(), ctl = g.ctl();
      if (!hero) return;
      drawMap(hero.root.position);
      // top: players left, the clock (an online match's time left), a box per player
      const enemies = g.enemies(), others = g.others(), team = teamMode(), m = g.match();
      const meDead = !!ctl?.dead;
      // (a team match: as many boxes a side as the mode's team size, 3v3 or 5v5; on your own, you and up to 6 others)
      const size = team ? TEAM_SIZE[g.settings.mode] ?? null : null;
      const fit = (list, n) => (n ? [...list.slice(0, n), ...Array.from({ length: Math.max(0, n - list.length) }, () => ({ dead: false }))] : list);
      // (a battle royale: no boxes, just how many are left)
      const mine = m?.royale ? [] : fit([{ dead: meDead }, ...(team ? enemies.filter((e) => e.team === 'blue') : [])], size);
      const foes = m?.royale ? [] : fit([...(team ? enemies.filter((e) => e.team !== 'blue') : enemies), ...others.map((o) => ({ dead: !o.alive }))], size).slice(0, size ?? 6);
      const alive = (meDead ? 0 : 1) + enemies.filter((e) => !e.dead).length + others.filter((o) => o.alive).length;
      text('lb', out.lb, m?.label ?? `${alive} PLAYER${alive === 1 ? '' : 'S'} LEFT`);
      const left = m?.left;
      text('t', out.t, left != null ? clock(Math.ceil(left / 1000)) : clock((performance.now() - t0) / 1000));
      set('tl', out.t, (e, x) => e.classList.toggle('low', x), left != null && left < 30000);
      const key = mine.map((m) => +!m.dead).join('') + '|' + foes.map((m) => +!m.dead).join('');
      set('row', out.row, () => {
        out.l.innerHTML = mine.map((m) => slotSvg(-1, BLUE, !m.dead)).join('');
        out.r.innerHTML = foes.map((m) => slotSvg(1, RED, !m.dead)).join('');
      }, key);
      // you: portrait, name, health and the draining white part
      const hp = Math.max(0, Math.round(v.hp));
      if (hp < H.last) H.hit = performance.now();
      H.last = hp;
      if (hp > H.ghost) H.ghost = hp;
      else if (performance.now() - H.hit > DRAIN.wait * 1000) H.ghost = Math.max(hp, H.ghost - DRAIN.rate * Math.min(0.1, dt));
      text('hv', out.hv, String(hp));
      out.fl.style.width = `${hp}%`;
      out.gh.style.width = `${Math.min(100, H.ghost).toFixed(1)}%`;
      set('low', me, (e, x) => e.classList.toggle('low', x), hp <= 30);
      text('name', out.name, (g.settings.name || 'You').toUpperCase());
      set('fp', out.fp, (e, x) => { e.src = x; }, g.portrait?.() ?? PORTRAIT.cyborg);
      // ammo over the gun's outline
      const gun = hero.rifle?.userData.gun, armed = hero.armed && !hero.holstered && !hero.rifleGone;
      set('armed', out.ammo, (e, x) => { e.style.visibility = x ? 'visible' : 'hidden'; }, !!armed);
      const mag = armed ? hero.rifle.userData.opticMag ?? 0 : 0; // (its scope: a badge on the picture)
      set('gun', out.gun, (e, x) => { const [k, m] = x.split(':'); e.innerHTML = ICON[k] ? `<img src="${ICON[k]}" alt="">${+m ? `<b class="opt" data-m="${m}">${m}×</b>` : ''}` : ''; }, armed ? `${gun}:${mag}` : '');
      text('mag', out.mag, String(v.mag));
      text('res', out.res, `/${v.reserve}`);
      set('magLow', out.num, (e, x) => e.classList.toggle('low', x), v.mag <= Math.max(3, (v.magSize ?? 30) * 0.2));
      // heal / grenade
      const smoke = g.nadeKind() === 'smoke', nades = smoke ? v.smokes : v.grenades;
      set('nadeIc', out.nadeIc, (e, x) => { e.src = x; e.classList.toggle('mask', x === ICON.smoke); }, smoke ? ICON.smoke : ICON.grenade);
      set('nadeN', out.nade.querySelector('.dots'), (e, x) => { e.innerHTML = dots(x, 4); }, Math.min(4, nades ?? 0));
      set('nadeE', out.nade, (e, x) => e.classList.toggle('empty', x), !nades);
      set('healN', out.heal.querySelector('.dots'), (e, x) => { e.innerHTML = dots(x, 4); }, Math.min(4, v.bandages ?? 0));
      set('healE', out.heal, (e, x) => e.classList.toggle('empty', x), !v.bandages);
      // Crimson's Arc Shield (K): only with some left; the seconds and a bar, glowing while it's up
      const sh = g.shield?.();
      set('shHas', out.shield, (e, x) => e.classList.toggle('has', x), !!sh);
      if (sh) {
        set('shOn', out.shield, (e, x) => e.classList.toggle('on', x), sh.on);
        text('shSec', out.shSec, `${Math.ceil(sh.left)}s`);
        const str = Math.min(sh.left / sh.max, sh.hp);
        out.shBar.style.width = `${(str * 100).toFixed(1)}%`;
        set('shWeak', out.shield, (e, x) => e.classList.toggle('weak', x), str < 0.35);
      }
      // phones: the icons on the inventory slots
      for (const el of slots) {
        let i = el.querySelector('.hpi');
        if (!i) { i = document.createElement('img'); i.className = 'hpi'; i.alt = ''; el.appendChild(i); }
        const u = slotIcon(el);
        if (i.dataset.u !== u) { i.dataset.u = u; if (u) i.src = u; i.style.display = u ? '' : 'none'; }
      }
    },
  };
}
