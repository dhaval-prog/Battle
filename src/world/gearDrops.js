// Helmets and body armour lying on the ground (public/models/gear/, packed by tools/pack-gear.mjs).
// Walk up to one and a Pick up button shows; tap it and the player wears it at once, with no animation,
// fitted to that character (player/fitprofile.js). Wearing another of the same kind puts the old one down
// where the player stands. Other players online wear what they've picked up too (createWearer).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { detail } from '../player/soldierlod.js';
import { fitGear, characterMeshes, headUnderHelmet } from '../player/fitprofile.js';
import { useDualQuatSkinning } from '../player/dqskin.js';
import { makeInjector } from './injector.js';
import { makeSmokeGrenade } from '../weapons/smokeGrenade.js';
import { makeStickyGrenade } from '../weapons/grenades.js';
import { makeNewGun, NEW_GUNS, makeScope, SCOPE_COLOUR, fileGunsReady, makePistol } from './newGuns.js';

export const GEAR = [
  // (helmets 1, 3, 4, 5, 7 and 9 of the release were taken out; the ids of the others stay as they were)
  ...[2, 6, 8].map((n, i) => ({ id: `helmet${n}`, kind: 'helmet', name: `Helmet ${i + 1}` })),
  // (armour 1 was taken out too)
  ...[2, 3, 4, 5, 6].map((n, i) => ({ id: `armor${n}`, kind: 'armor', name: `Armor ${i + 1}` })),
];
export const GEAR_BY_ID = Object.fromEntries(GEAR.map((g) => [g.id, g]));
// What's put on the ground for a match (the helmets and armour are out of the game for now: still worn by
// anyone online who has one on, but none lie about).
export const ON_GROUND = [];
// The guns can lie on the ground too (the one in the hands is put down to make room for another).
export const GUN_ITEMS = { tommy: { id: 'tommy', kind: 'gun', name: 'Thompson', size: 0.8 }, pistol: { id: 'pistol', kind: 'gun', name: 'Pistol', size: 0.42 },
  // (built in code: world/newGuns.js)
  sniper: { id: 'sniper', kind: 'gun', name: 'Sniper Rifle', size: 1.2 },
  shotgun: { id: 'shotgun', kind: 'gun', name: 'Pump Shotgun', size: 0.95 },
  smg: { id: 'smg', kind: 'gun', name: 'SMG', size: 0.62 },
  toaster: { id: 'toaster', kind: 'gun', name: 'Toastanator', size: 0.55 } }; // (built in code: world/newGuns.js)
// Supplies on the ground at the start of a match (grenades, bandages): picked up, they're added to the
// player's (give: which, n: how many) and gone. model: the game's own model of it (public/models/).
export const SUPPLY = {
  grenades: { id: 'grenades', kind: 'supply', name: 'Sticky Grenades', give: 'grenades', n: 2, model: 'sticky', size: 0.12 },
  smokes: { id: 'smokes', kind: 'supply', name: 'Smoke Grenade', give: 'smokes', n: 2, model: 'smoke', size: 0.16 }, // (built in code: weapons/smokeGrenade.js)
  bandages: { id: 'bandages', kind: 'supply', name: 'Med injects', give: 'bandages', n: 2, model: 'injector', size: 0.2 }, // (built in code: world/injector.js)
};
// Scopes (world/newGuns.js makeScope): fitted to a gun they suit when picked up (main.js), carried spare if none.
export const SCOPE_ITEMS = {
  scope2: { id: 'scope2', kind: 'scope', mag: 2, name: '2× Scope', size: 0.13 },
  scope4: { id: 'scope4', kind: 'scope', mag: 4, name: '4× Scope', size: 0.16 },
  scope8: { id: 'scope8', kind: 'scope', mag: 8, name: '8× Scope', size: 0.21 },
};
const DEF = (id) => GEAR_BY_ID[id] ?? GUN_ITEMS[id] ?? SUPPLY[id] ?? SCOPE_ITEMS[id];
const REACH = 1.7; // m: how close to an item the Pick up button shows
const SIZE = { helmet: 0.3, armor: 0.62 }; // m: the item's largest side, lying on the ground

// Each item's model, loaded once (and shared by the ground copies and everyone who wears it).
const models = new Map();
export function loadGear(loader, id) {
  if (!models.has(id) && SCOPE_ITEMS[id]) models.set(id, Promise.resolve(makeScope(SCOPE_ITEMS[id].mag)));
  if (!models.has(id) && NEW_GUNS.includes(id)) models.set(id, fileGunsReady().then(() => makeNewGun(id)));
  if (!models.has(id) && id === 'pistol') models.set(id, fileGunsReady().then(() => makePistol() ?? new THREE.Group()));
  if (!models.has(id) && GUN_ITEMS[id]) models.set(id, loader.loadAsync(`/models/${id}.glb`).then((g) => g.scene.getObjectByName(id) || g.scene));
  if (!models.has(id) && SUPPLY[id]?.model === 'smoke') models.set(id, Promise.resolve(makeSmokeGrenade()));
  if (!models.has(id) && SUPPLY[id]?.model === 'sticky') models.set(id, Promise.resolve(makeStickyGrenade()));
  if (!models.has(id) && SUPPLY[id]?.model === 'injector') models.set(id, Promise.resolve(makeInjector()));
  if (!models.has(id) && SUPPLY[id]) { const m = SUPPLY[id].model; models.set(id, loader.loadAsync(`/models/${m}.glb`).then((g) => g.scene.getObjectByName(m) || g.scene)); }
  if (!models.has(id)) models.set(id, loader.loadAsync(`/models/gear/${id}.glb`).then((g) => g.scene));
  return models.get(id);
}

// What a character (player/character.js; charId: its body, 'cyborg' | 'soldier') wears, and putting it on.
export function createWearer(character, charId) {
  const worn = { helmet: null, armor: null }; // { id, mesh }
  const heads = (character._headMeshes ?? []).slice(); // the head's own meshes (face, eyes, hair)
  const meshes = characterMeshes(character.model).all; // (every mesh of the body: the head may be in any)
  const draw = (m, geo) => {
    m.userData.baseGeometry ??= m.geometry;
    if (m.geometry === geo) return;
    m.geometry = geo;
    for (const c of m.children) if (c.userData.outline) c.geometry = geo; // (its outline draws the same)
  };
  const shown = () => {
    // The head under the helmet: by default only what the shell covers (or what would poke through it) is
    // left out, so the face, hair and neck it leaves open still show (fitprofile.js headUnderHelmet); a
    // helmet whose profile says 'hide' hides the whole head. The helmet itself is hidden from inside the
    // head (first person), like the face.
    const h = worn.helmet?.mesh, how = h?.userData.head ?? 'keep';
    for (const m of meshes) draw(m, h && how === 'cut' ? headUnderHelmet(m, h.userData.fit) : m.userData.baseGeometry ?? m.geometry);
    const under = how === 'hide' ? heads : [];
    character._headMeshes = heads.filter((m) => !under.includes(m)).concat(h ? [h] : []);
    for (const m of heads) m.visible = !under.includes(m) && !character._fp;
    if (h) h.visible = !character._fp;
  };
  return {
    worn,
    // Puts on item id (its loaded model), replacing what was worn of that kind. Returns the id taken off
    // (null for none), or undefined if it couldn't be put on.
    wear(id, scene) {
      const kind = GEAR_BY_ID[id]?.kind;
      if (!kind) return undefined;
      const mesh = fitGear(charId, character.model, id, kind, scene);
      if (!mesh) return undefined;
      for (const m of [].concat(mesh.material)) useDualQuatSkinning(m);
      const old = worn[kind];
      if (old) { character.removeGearSpring?.(old.mesh); old.mesh.removeFromParent(); }
      worn[kind] = { id, mesh };
      if (kind === 'armor') character.addGearSpring?.(mesh); // (its front swings: player/character.js)
      if (kind === 'helmet') shown();
      return old?.id ?? null;
    },
    take(kind) {
      const old = worn[kind];
      if (!old) return null;
      character.removeGearSpring?.(old.mesh);
      old.mesh.removeFromParent();
      worn[kind] = null;
      if (kind === 'helmet') shown();
      return old.id;
    },
  };
}

// scene, loader (GLTFLoader with KTX2), groundAt(x, z), hero (player/character.js), charId (its body),
// places: [[x, z], ...] (one per item, in ON_GROUND's order), button: the Pick up button. swap(def): asked before
// an item is picked up; false keeps it on the ground (the guns trade places in the hands' slot).
// A gun on the ground glows in its rarity colour (a soft pool of light on the floor under it and a faint column
// over it, pulsing) and, lying loose, turns slowly round, bobbing a little (spin(dt) each frame).
const _up = new THREE.Vector3(0, 1, 0);
export const GUN_RARITY = { tommy: 0xa855f7, pistol: 0x3b9bff, sniper: 0xf5b70a, shotgun: 0xa855f7, smg: 0x3b9bff, toaster: 0xf5b70a };
let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return (glowTex = new THREE.CanvasTexture(c));
}
// The copy lying on the ground: the model's parts joined into one mesh for each material (it never moves a part), so
// a smoke grenade is 3 draws instead of 28 and a medkit 2 instead of 21: with 20-odd loot boxes of 6 items each
// that is hundreds of draws fewer a frame. Worked out once for each model; a model it can't join is copied as it is.
const flats = new WeakMap();
function flatCopy(gear) {
  let f = flats.get(gear);
  if (f === undefined) {
    f = null;
    try {
      const src = gear.clone(); src.position.set(0, 0, 0); src.quaternion.identity(); src.scale.setScalar(1); src.updateMatrixWorld(true);
      const byMat = new Map(); let ok = true, n = 0;
      src.traverse((o) => {
        if (!o.isMesh) return;
        if (o.isSkinnedMesh || o.isInstancedMesh || Array.isArray(o.material) || o.morphTargetInfluences) { ok = false; return; }
        let vis = o.name !== 'flame'; for (let p = o; p; p = p.parent) if (!p.visible) vis = false;
        if (!vis) return;
        const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
        g.morphAttributes = {};
        (byMat.get(o.material) ?? byMat.set(o.material, []).get(o.material)).push(g); n++;
      });
      if (ok && n > byMat.size) {
        const grp = new THREE.Group(); grp.name = gear.name;
        for (const [mat, gs] of byMat) {
          const keys = (g) => Object.keys(g.attributes).sort().join();
          const sets = new Map(); for (const g of gs) { if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); (sets.get(keys(g)) ?? sets.set(keys(g), []).get(keys(g))).push(g); }
          for (const list of sets.values()) { const m = new THREE.Mesh(mergeGeometries(list), mat); m.name = gear.name + '_part'; grp.add(m); }
        }
        f = grp;
      }
    } catch (e) { console.warn('loot join', gear.name, e); f = null; }
    flats.set(gear, f);
  }
  return (f ?? gear).clone();
}
function gunGlow(g, id) {
  const col = new THREE.Color(GUN_RARITY[id] ?? SCOPE_COLOUR[SCOPE_ITEMS[id]?.mag] ?? 0xffffff);
  const mat = () => new THREE.MeshBasicMaterial({ map: glowTexture(), color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat());
  pool.rotation.x = -Math.PI / 2;
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat());
  beam.material.opacity = 0.35;
  const o = new THREE.Group();
  o.add(pool, beam);
  o.userData = { pool, beam, ghost: true, t: Math.random() * 6 };
  o.renderOrder = 3;
  // (in the world, not under the gun: the gun is scaled and turned on its side)
  g.parent?.add(o);
  g.userData.glow = o;
  return o;
}

// lite (Very Low graphics): what's on the ground in its light version (player/soldierlod.js), and not drawn at all
// beyond LITE_FAR m from the camera.
const LITE_FAR = 30;
export function createGearDrops({ scene, loader, groundAt, hero, charId, places, button, swap = () => true, lite = false }) {
  const items = []; // { def, gear (its model), ground (its copy on the ground) or null when worn, at }
  const wearer = createWearer(hero, charId);
  let near = null;

  // The model on the ground: its largest side SIZE, on the ground (a helmet or vest upright, a gun on its
  // side), a random turn.
  // (y: a height to look down from for the floor, so loot in a low compartment isn't put on the shelf above.)
  // (base: the height it lies at, instead of the floor under it, and yaw: its turn, instead of a random one: in a
  // loot box, world/lootbox.js.)
  const putDown = (it, x, z, y, base = null, yaw = null) => {
    const g = flatCopy(it.gear), kind = it.def.kind;
    g.position.set(0, 0, 0); g.scale.setScalar(1);
    g.quaternion.setFromEuler(new THREE.Euler(0, yaw ?? Math.random() * Math.PI * 2, kind === 'gun' ? Math.PI / 2 : 0, 'YXZ'));
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g), s = box.getSize(new THREE.Vector3());
    g.scale.setScalar((it.def.size ?? SIZE[kind]) / Math.max(s.x, s.y, s.z));
    // (helmets and armour stand on their own origin; the guns have theirs in the middle)
    const lift = kind === 'gun' || kind === 'supply' || kind === 'scope' ? -box.min.y * g.scale.x : 0;
    const floorY = base ?? groundAt(x, z, y);
    g.position.set(x, floorY + 0.01 + lift, z);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.visible = o.visible && o.name !== 'flame'; } });
    scene.add(g);
    it.ground = g;
    it.at = new THREE.Vector2(x, z);
    if (lite) { it.lod = detail(g); it.lod.set(true); }
    if (kind === 'gun' || kind === 'scope') { it.spin = base === null; it.glow = gunGlow(g, it.def.id); it.base = g.position.y; it.floorY = floorY; } // (in a loot box: it glows, but lies still)
  };
  // Something put down at the player's feet, a little to one side.
  const atFeet = (it) => {
    const p = hero.root.position, a = Math.random() * Math.PI * 2;
    putDown(it, p.x + Math.cos(a) * 0.7, p.z + Math.sin(a) * 0.7, p.y + 1);
  };

  ON_GROUND.forEach((def, i) => {
    loadGear(loader, def.id).then((gear) => {
      const it = { def, gear, ground: null, at: null };
      items.push(it);
      putDown(it, places[i][0], places[i][1]);
    }).catch((e) => console.warn('gear', def.id, e));
  });

  function wear(it) {
    if (swap(it.def) === false) return;
    if (it.def.kind === 'gun') { scene.remove(it.ground); it.ground = null; items.splice(items.indexOf(it), 1); return; } // (back in the hands' slot: swap() did that)
    if (it.def.kind === 'supply' || it.def.kind === 'scope') { scene.remove(it.ground); it.ground = null; items.splice(items.indexOf(it), 1); return; } // (added by swap())
    const off = wearer.wear(it.def.id, it.gear);
    if (off === undefined) return;
    scene.remove(it.ground);
    it.ground = null;
    // What was worn of that kind goes down at the player's feet.
    const old = off && items.find((x) => x.def.id === off);
    if (old) atFeet(old);
  }
  // Item id (a gun, supplies, or something worn) put down at the player's feet; loaded first if it never was.
  // A gun or supplies is a new one on the ground each time (there can be many of each); n: how many supplies.
  function drop(id, n = 0) {
    let def = DEF(id);
    if (!def) return;
    if (def.kind === 'gun' || def.kind === 'supply' || def.kind === 'scope') {
      if (n && def.kind === 'supply') def = { ...def, n };
      loadGear(loader, id).then((gear) => { const it = { def, gear, ground: null, at: null }; items.push(it); atFeet(it); }).catch((e) => console.warn('drop', id, e));
      return;
    }
    let it = items.find((x) => x.def.id === id);
    if (it?.ground) return;
    if (it) { atFeet(it); return; }
    loadGear(loader, id).then((gear) => { if (items.some((x) => x.def.id === id)) return; it = { def, gear, ground: null, at: null }; items.push(it); atFeet(it); })
      .catch((e) => console.warn('drop', id, e));
  }

  // The nearest item in reach (the button's), or, from the key, the nearest a little further off (reach m).
  const pickNear = (reach = 0) => {
    let it = near;
    if (!it && reach) {
      const p = hero.root.position;
      let bd = reach * reach;
      for (const x of items) {
        if (!x.ground || !x.at || Math.abs(x.ground.position.y - p.y) > 1.5) continue;
        const d = (x.at.x - p.x) ** 2 + (x.at.y - p.z) ** 2;
        if (d < bd) { bd = d; it = x; }
      }
    }
    if (!it) return false;
    near = null; button.classList.remove('show'); wear(it); return true;
  };
  button.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); pickNear(); });

  const label = button.querySelector('.pk-name'), icon = button.querySelector('.pk-ico');
  return {
    items,
    pickNear, // (the Pick up key: the nearest item in reach, as the button does)
    worn: wearer.worn,
    // The ids worn now (for other players online): [helmet, armour], null for none.
    wornIds: () => [wearer.worn.helmet?.id ?? null, wearer.worn.armor?.id ?? null],
    // Wears item id from the ground (tests, tools); false if it isn't lying anywhere.
    drop,
    // Takes off what's worn of that kind and puts it down at the player's feet.
    takeOff(kind) { const id = wearer.take(kind); if (id) drop(id); return id; },
    // Takes off what's worn of that kind and doesn't put it down anywhere (used up).
    // (A new match puts it back where it started: reset.)
    discard(kind) { return wearer.take(kind); },
    // A new match: everything worn is taken off and back where it started, the supplies cleared away.
    reset() {
      for (const kind of Object.keys(wearer.worn)) wearer.take(kind);
      for (const it of items.slice()) {
        if (it.def.kind === 'supply' || it.def.kind === 'gun' || it.def.kind === 'scope') { if (it.ground) scene.remove(it.ground); items.splice(items.indexOf(it), 1); continue; }
        const i = ON_GROUND.indexOf(it.def);
        if (i < 0) { if (it.ground) scene.remove(it.ground); it.ground = null; continue; }
        if (it.ground) scene.remove(it.ground);
        putDown(it, places[i][0], places[i][1]);
      }
    },
    // Puts items down where given: [[id, x, z], ...] (each gun or supply a new one).
    scatter(list) {
      for (const [id, x, z, y] of list) { // (y: optional, see putDown)
        const def = DEF(id);
        if (!def) continue;
        loadGear(loader, id).then((gear) => {
          const it = { def, gear, ground: null, at: null };
          items.push(it);
          putDown(it, x, z, y);
        }).catch((e) => console.warn('loot', id, e));
      }
    },
    // Item id put down at (x, z), lying at height base, turned yaw (a gun or supplies): resolves to the item.
    place(id, x, z, base, yaw) {
      const def = DEF(id);
      if (!def) return Promise.reject(new Error('no item ' + id));
      return loadGear(loader, id).then((gear) => { const it = { def, gear, ground: null, at: null }; items.push(it); putDown(it, x, z, undefined, base, yaw); return it; });
    },
    // Takes item `it` off the ground without anyone wearing it (a CPU soldier took it from a loot box).
    take(it) {
      const i = items.indexOf(it);
      if (i < 0) return false;
      if (it.ground) scene.remove(it.ground);
      it.ground = null;
      items.splice(i, 1);
      if (near === it) { near = null; button.classList.remove('show'); }
      return true;
    },
    wearId(id) { const it = items.find((x) => x.def.id === id && x.ground); if (it) wear(it); return !!it; },
    // The guns on the ground: turning, bobbing and glowing.
    spin(dt, camera) {
      if (lite && camera) for (const it of items) {
        const g = it.ground;
        if (!g || it.sealed) continue;
        if (it.lod && !it.lod.low) it.lod.set(true); // (until its light version is ready)
        const near = Math.hypot(g.position.x - camera.position.x, g.position.z - camera.position.z) < LITE_FAR;
        if (g.visible !== near) { g.visible = near; if (it.glow) it.glow.visible = near; }
      }
      for (const it of items) {
        const g = it.ground, o = it.glow;
        if (!g || !o) continue;
        if (!g.parent) { o.removeFromParent(); it.glow = null; continue; }
        if (o.parent !== g.parent) g.parent.add(o);
        const u = (o.userData.t += dt);
        if (it.spin) { g.rotateOnWorldAxis(_up, dt * 0.9); g.position.y = it.base + 0.04 + Math.sin(u * 2.2) * 0.03; }
        const s = (it.def.size ?? 0.6) * 1.5, pulse = 0.75 + 0.25 * Math.sin(u * 3);
        o.userData.pool.position.set(g.position.x, it.floorY + 0.02, g.position.z);
        o.userData.pool.scale.setScalar(s * pulse);
        o.userData.pool.material.opacity = 0.55 * pulse;
        const b = o.userData.beam;
        b.position.set(g.position.x, it.floorY + s * 0.45, g.position.z);
        b.scale.set(s * 0.35, s * 0.9, 1);
        if (camera) { b.rotation.y = Math.atan2(camera.position.x - b.position.x, camera.position.z - b.position.z); }
        b.material.opacity = 0.22 * pulse;
      }
      // Thrown up by a blast (hop): a jump and a turn, landing back where it lay.
      for (const it of items) {
        const h = it.hop, g = it.ground;
        if (!h) continue;
        if (!g) { it.hop = null; continue; }
        if (h.y0 === undefined) h.y0 = g.position.y;
        h.t += dt;
        const u = Math.min(1, h.t / h.dur);
        if (!it.spin) g.position.y = h.y0;
        g.position.y += h.up * 4 * u * (1 - u);
        g.rotateOnWorldAxis(_up, h.turn * dt * (1 - u));
        if (u >= 1) { if (!it.spin) g.position.y = h.y0; it.hop = null; }
      }
    },
    // A blast at `at`: what's lying within r m jumps, higher the nearer (main.js blastFeel; seen only, it lands
    // back in its place, so online everyone still agrees where it lies).
    hop(at, r = 6) {
      for (const it of items) {
        const g = it.ground;
        if (!g || it.sealed || it.hop) continue;
        const d = Math.hypot(g.position.x - at.x, g.position.z - at.z);
        if (d > r) continue;
        const k = 1 - d / r;
        it.hop = { t: 0, dur: 0.35 + 0.35 * k, up: 0.15 + 0.6 * k, turn: (Math.random() - 0.5) * 14 * k };
      }
    },
    // Shows the Pick up button for the nearest item within reach.
    update(dead = false) {
      const p = hero.root.position;
      let best = null, bd = REACH * REACH;
      if (!dead) for (const it of items) {
        if (!it.ground || it.sealed || Math.abs(it.ground.position.y - p.y) > 1.5) continue; // (not from up in the air, nor in a shut box)
        const d = (it.at.x - p.x) ** 2 + (it.at.y - p.z) ** 2;
        if (d < bd) { bd = d; best = it; }
      }
      if (best !== near) {
        near = best;
        button.classList.toggle('show', !!best);
        if (best) { label.textContent = best.def.name + (best.def.n ? (best.def.unit ? ` ${best.def.n}${best.def.unit}` : ` ×${best.def.n}`) : ''); icon.dataset.kind = best.def.model ?? best.def.kind; }
      }
    },
  };
}
