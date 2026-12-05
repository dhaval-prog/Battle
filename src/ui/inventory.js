// The bag: an inventory panel over a blurred game. Three groups of tiles:
//   RESOURCES       cash
//   LOADOUT ITEMS   rifle and second gun (tap: into the hands / back into the bag; a gun not in
//                   the hands is packed in the bag) · grenades (hold the grenade button to
//                   throw one) · two empty slots
//   SMALL BACKPACK  bandages (tap: put one on) · the sight not on the rifle (tap: swap) · two empty
// Long press any item and flick it out of the panel (or drag it out): it is dropped on the
// ground. Tapping anywhere outside the panel closes it.
// Gun, sight and grenade tiles show pictures rendered from the game's own models.
import * as THREE from 'three';

// Hand-drawn icons (white / tinted, on the coloured tiles).
const ICON = {
  cash: `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="invCash" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#cfd3d6"/><stop offset="1" stop-color="#8d9297"/></linearGradient></defs>
    <path d="M35 6h-6v6.2c-7.6 1-12.8 5.8-12.8 12.4 0 7.7 6.3 10.6 13.4 12.4l5.6 1.4c4 1 5.6 2.4 5.6 4.6 0 2.8-2.9 4.6-7.4 4.6-4.9 0-8.1-2-8.6-5.8h-9.4c.4 7.5 5.9 12.5 13.6 13.5V58h6v-6.2c8.2-1 13.4-6 13.4-12.9 0-7.6-5.7-10.4-13.3-12.2l-5.4-1.3c-3.7-.9-5.5-2.2-5.5-4.4 0-2.7 2.6-4.4 6.8-4.4 4.1 0 6.8 1.8 7.4 5.1h9.2c-.4-6.9-5.4-11.6-12.6-12.6z" fill="url(#invCash)" stroke="#2b2d30" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  plus: `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="22" fill="none" stroke="#f4f4f4" stroke-width="5"/><circle cx="32" cy="32" r="22" fill="none" stroke="#2b2d30" stroke-width="1" opacity=".5"/>
    <path d="M32 19v26M19 32h26" stroke="#f4f4f4" stroke-width="7" stroke-linecap="round"/></svg>`,
  bullets: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9c0-3 1-5 2-6 1 1 2 3 2 6v12H5zM10 9c0-3 1-5 2-6 1 1 2 3 2 6v12h-4zM15 9c0-3 1-5 2-6 1 1 2 3 2 6v12h-4z" fill="currentColor"/></svg>`,
};

// Contour-line pattern for the coloured tiles (drawn once as an SVG).
const TOPO = (() => {
  let d = '';
  for (let k = 0; k < 9; k++) {
    const y0 = 8 + k * 15;
    let p = `M-10 ${y0}`;
    for (let x = 0; x <= 210; x += 30) p += ` Q${x + 15} ${y0 + (((k + x / 30) % 3) - 1) * 9} ${x + 30} ${y0 + Math.sin(k + x / 40) * 5}`;
    d += `<path d="${p}"/>`;
  }
  d += '<ellipse cx="150" cy="40" rx="18" ry="11"/><ellipse cx="150" cy="40" rx="30" ry="20"/><ellipse cx="45" cy="105" rx="14" ry="9"/><ellipse cx="45" cy="105" rx="26" ry="17"/>';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="140" viewBox="0 0 200 140"><g fill="none" stroke="black" stroke-opacity=".22" stroke-width="1.4">${d}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
})();

// A picture of a model: lit from the front, viewed side on, longest side across.
function renderThumb(renderer, obj, w, h, { yaw = 0, tilt = 0.12, pad = 1.08, upright = false } = {}) {
  const scene = new THREE.Scene();
  const o = obj.clone(true);
  o.position.set(0, 0, 0);
  o.rotation.set(0, 0, 0);
  o.scale.setScalar(1);
  o.traverse((m) => { if (m.isMesh) { m.castShadow = m.receiveShadow = false; m.visible = true; } });
  const pivot = new THREE.Group();
  pivot.add(o);
  scene.add(pivot);
  // Turn the longest side across the picture and the shortest towards the camera.
  pivot.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
  const axes = [['x', size.x], ['y', size.y], ['z', size.z]].sort((a, b) => b[1] - a[1]);
  const long = axes[0][0], thin = axes[2][0];
  if (upright) { /* as modelled: front towards the camera */ } else if (long === 'z') o.rotation.y = Math.PI / 2;
  else if (long === 'y') o.rotation.z = Math.PI / 2;
  if (!upright && thin === 'x' && long !== 'z') o.rotation.y = Math.PI / 2;
  pivot.rotation.set(tilt, yaw, 0);
  pivot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(pivot);
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  pivot.position.sub(c);
  const aspect = w / h;
  const half = Math.max(s.x / 2, s.y / 2 * aspect) * pad;
  const cam = new THREE.OrthographicCamera(-half, half, half / aspect, -half / aspect, -100, 100);
  cam.position.set(0, 0, 10);
  cam.lookAt(0, 0, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a90, 2.2));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(2, 3, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffe2b0, 1.2);
  rim.position.set(-3, 1, -2);
  scene.add(rim);

  const S = 2; // supersampled, then scaled down by the canvas
  const rt = new THREE.WebGLRenderTarget(w * S, h * S, { samples: 4 });
  const prevRT = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
  const prevShadow = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, cam);
  const px = new Uint8Array(w * S * h * S * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, w * S, h * S, px);
  renderer.setRenderTarget(prevRT);
  renderer.setClearColor(prevClear, prevAlpha);
  renderer.shadowMap.autoUpdate = prevShadow;
  rt.dispose();

  // Render targets hold linear light: to sRGB, and flip (GL rows run bottom-up).
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) { const v = i / 255; lut[i] = 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055); }
  const big = document.createElement('canvas');
  big.width = w * S; big.height = h * S;
  const g = big.getContext('2d'), img = g.createImageData(w * S, h * S);
  const W = w * S, H = h * S;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = ((H - 1 - y) * W + x) * 4, j = (y * W + x) * 4, a = px[i + 3];
      // Premultiplied by the blend: undo it before the curve.
      const un = a ? 255 / a : 0;
      img.data[j] = lut[Math.min(255, px[i] * un) | 0];
      img.data[j + 1] = lut[Math.min(255, px[i + 1] * un) | 0];
      img.data[j + 2] = lut[Math.min(255, px[i + 2] * un) | 0];
      img.data[j + 3] = a;
    }
  }
  g.putImageData(img, 0, 0);
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  out.getContext('2d').drawImage(big, 0, 0, w, h);
  return out.toDataURL();
}

export function createInventory({ renderer, models, state, act }) {
  const root = document.createElement('div');
  root.id = 'inventory';
  root.className = 'hidden';
  root.style.setProperty('--topo', TOPO);
  root.innerHTML = `
    <div class="inv-panel" role="dialog" aria-label="Bag">
      <section class="inv-group"><h3>Resources</h3><div class="inv-row">
        <div class="inv-tile wide gold" data-slot="cash"><div class="inv-img">${ICON.cash}</div><div class="inv-lbl" data-lbl></div></div>
      </div></section>
      <section class="inv-group"><h3>Loadout items</h3><div class="inv-row">
        <button class="inv-tile wide blue" data-slot="gun1" aria-label="M416: into the hands, or back into the bag"><span class="inv-dots"><i></i><i></i><i></i></span><span class="inv-tag" data-tag></span><div class="inv-img"></div><div class="inv-lbl" data-lbl></div></button>
        <button class="inv-tile wide blue" data-slot="gun2" aria-label="M3 Super 90: into the hands, or back into the bag"><span class="inv-dots"><i></i><i></i><i></i></span><span class="inv-tag" data-tag></span><div class="inv-img"></div><div class="inv-lbl" data-lbl></div></button>
        <div class="inv-tile grey" data-slot="grenades" aria-label="Grenades (hold the grenade button to throw one)"><div class="inv-img"></div><div class="inv-lbl" data-lbl></div></div>
        <div class="inv-tile empty"></div>
        <div class="inv-tile empty"></div>
      </div></section>
      <section class="inv-group"><h3>Small backpack</h3><div class="inv-row">
        <button class="inv-tile gold" data-slot="bandage" aria-label="Put on a bandage"><div class="inv-img">${ICON.plus}</div><div class="inv-lbl" data-lbl></div></button>
        <button class="inv-tile grey" data-slot="sight" aria-label="Swap the sight on the rifle"><div class="inv-img"></div><div class="inv-lbl" data-lbl></div></button>
        <div class="inv-tile empty"></div>
        <div class="inv-tile empty"></div>
      </div></section>
    </div>`;
  document.body.appendChild(root);
  const slot = (n) => root.querySelector(`[data-slot="${n}"]`);
  const lbl = (n) => slot(n).querySelector('[data-lbl]');
  const setImg = (n, url) => { if (url) slot(n).querySelector('.inv-img').innerHTML = `<img alt="" draggable="false" src="${url}">`; };
  // No native image dragging (it would cancel the long press drag).
  root.addEventListener('dragstart', (e) => e.preventDefault());

  // Pictures of the models, made the first time the bag opens.
  let pics = null;
  const makePics = () => {
    pics = {};
    const t = (k, obj, w, h, o) => { try { if (obj) pics[k] = renderThumb(renderer, obj, w, h, o); } catch (e) { console.warn('bag picture', k, e); } };
    t('gun', models.gun, 220, 100, { tilt: 0, pad: 1.04 });
    t('shotgun', models.shotgun, 220, 100, { tilt: 0, pad: 1.04 });
    t('grenade', models.grenade, 100, 100, { upright: true, tilt: 0.12, yaw: 0.5, pad: 1.2 }); // standing, as modelled
    t('red', models.scope, 110, 100, { tilt: 0.15, yaw: 0.3, pad: 1.2 });
    t('4x', models.scope4x, 110, 100, { tilt: 0.15, yaw: 0.3, pad: 1.15 });
    setImg('gun1', pics.gun);
    setImg('gun2', pics.shotgun);
    setImg('grenades', pics.grenade);
  };

  let shownSight = null;
  const refresh = () => {
    const s = state();
    lbl('cash').textContent = `$${s.cash}`;
    // Each gun: its rounds, and where it is: IN HANDS (the tile lit) or IN BAG.
    const TAG = { hand: 'IN HANDS', bag: 'IN BAG' };
    for (const [k, g] of [['gun1', s.guns.m416], ['gun2', s.guns.shotgun]]) {
      lbl(k).innerHTML = `${ICON.bullets}<span>${g.ammo}</span>`;
      slot(k).classList.toggle('gone', g.at === 'ground');
      slot(k).querySelector('[data-tag]').textContent = TAG[g.at] ?? '';
      slot(k).classList.toggle('off', g.at === 'bag');
      slot(k).classList.toggle('held', g.at === 'hand');
    }
    slot('grenades').classList.toggle('gone', s.grenades <= 0);
    lbl('grenades').textContent = String(s.grenades);
    lbl('bandage').textContent = String(s.bandages);
    slot('bandage').classList.toggle('gone', s.bandages <= 0);
    slot('sight').classList.toggle('gone', !s.spareSight);
    // The sight in the bag is the one not on the rifle.
    const spare = s.sight === '4x' ? 'red' : '4x';
    if (spare !== shownSight) {
      shownSight = spare;
      setImg('sight', pics?.[spare]);
      lbl('sight').textContent = spare === '4x' ? '4×' : '1×';
      slot('sight').setAttribute('aria-label', spare === '4x' ? 'Put the 4x scope on the rifle' : 'Put the 1x red dot on the rifle');
    }
  };

  const inv = {
    get open() { return !root.classList.contains('hidden'); },
    show() {
      if (!pics) makePics();
      shownSight = null;
      refresh();
      root.classList.remove('hidden');
      document.body.classList.add('bag-open');
    },
    hide() {
      if (!inv.open) return;
      endDrag();
      root.classList.add('hidden');
      document.body.classList.remove('bag-open');
      inv.onHide?.();
    },
    onHide: null,
    toggle() { if (inv.open) inv.hide(); else inv.show(); },
    refresh() { if (inv.open) refresh(); },
  };

  // Long press an item: it lifts and follows the finger; flick it (or drag it) out of the panel
  // and it is dropped on the ground. Let go over the panel and it goes back.
  const LONG = 380; // ms
  let drag = null, suppressClick = false;
  function endDrag() {
    if (!drag) return;
    clearTimeout(drag.timer);
    drag.ghost?.remove();
    drag.el.classList.remove('lifted');
    drag = null;
  }
  for (const el of root.querySelectorAll('[data-slot]')) {
    const name = el.dataset.slot;
    if (name === 'cash') continue;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      endDrag();
      suppressClick = false;
      if (el.classList.contains('gone')) return;
      const d = (drag = { el, name, id: e.pointerId, x0: e.clientX, y0: e.clientY, ghost: null, pts: [] });
      d.timer = setTimeout(() => {
        // Lifted: a copy of the tile follows the finger.
        const r = el.getBoundingClientRect();
        const g = el.cloneNode(true);
        g.classList.add('inv-ghost');
        g.removeAttribute('data-slot');
        Object.assign(g.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
        root.appendChild(g);
        d.ghost = g;
        d.off = { x: e.clientX - r.left, y: e.clientY - r.top };
        el.classList.add('lifted');
        try { el.setPointerCapture(d.id); } catch {}
        navigator.vibrate?.(15);
      }, LONG);
    });
    el.addEventListener('pointermove', (e) => {
      const d = drag;
      if (!d || d.el !== el || e.pointerId !== d.id) return;
      if (!d.ghost) {
        // Moved before the long press: not a lift.
        if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 12) endDrag();
        return;
      }
      d.ghost.style.left = `${e.clientX - d.off.x}px`;
      d.ghost.style.top = `${e.clientY - d.off.y}px`;
      d.pts.push({ x: e.clientX, y: e.clientY, t: performance.now() });
      if (d.pts.length > 6) d.pts.shift();
    });
    const up = (e) => {
      const d = drag;
      if (!d || d.el !== el) return;
      if (d.ghost) {
        suppressClick = true;
        // Out of the panel, or flicked (fast at the end): drop it.
        const pr = root.querySelector('.inv-panel').getBoundingClientRect();
        const out = e.clientX < pr.left || e.clientX > pr.right || e.clientY < pr.top || e.clientY > pr.bottom;
        let fast = false;
        if (d.pts.length >= 2) {
          const a = d.pts[0], b = d.pts[d.pts.length - 1];
          fast = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, b.t - a.t) > 0.6; // px per ms
        }
        const name = d.name;
        endDrag();
        if (e.type !== 'pointercancel' && (out || fast)) { act.drop(name); refresh(); }
      } else endDrag();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  // Taps: the sight and the guns act and the bag stays open; a bandage starts and the bag closes.
  const tap = (el, fn) => el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (suppressClick) { suppressClick = false; return; } // the end of a long press
    if (el.classList.contains('gone')) return;
    fn();
    refresh();
  });
  tap(slot('sight'), () => act.sight());
  tap(slot('gun1'), () => act.gun1());
  tap(slot('gun2'), () => act.gun2());
  tap(slot('bandage'), () => { if (act.bandage()) inv.hide(); });
  // Anywhere outside the panel closes it.
  root.addEventListener('click', (e) => { if (!e.target.closest('.inv-panel')) inv.hide(); });
  // Keep the game's touch handlers off the panel.
  for (const ev of ['touchstart', 'touchmove', 'touchend']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  return inv;
}
