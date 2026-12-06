// Helmets and body armour lying on the ground (public/models/gear/, packed by tools/pack-gear.mjs).
// Walk up to one and a Pick up button shows; tap it and the player wears it at once, with no animation,
// fitted to that character (player/fitprofile.js). Wearing another of the same kind puts the old one down
// where the player stands. Other players online wear what they've picked up too (createWearer).
import * as THREE from 'three';
import { fitGear, characterMeshes, headUnderHelmet } from '../player/fitprofile.js';
import { useDualQuatSkinning } from '../player/dqskin.js';
import { makeJetpack, attachJetpack } from './jetpack.js';

export const GEAR = [
  // (helmets 1, 3, 4, 5, 7 and 9 of the release were taken out; the ids of the others stay as they were)
  ...[2, 6, 8].map((n, i) => ({ id: `helmet${n}`, kind: 'helmet', name: `Helmet ${i + 1}` })),
  // (armour 1 was taken out too)
  ...[2, 3, 4, 5, 6].map((n, i) => ({ id: `armor${n}`, kind: 'armor', name: `Armor ${i + 1}` })),
  { id: 'jetpack', kind: 'jetpack', name: 'Jetpack' }, // (world/jetpack.js: made in code, not a model file)
];
export const GEAR_BY_ID = Object.fromEntries(GEAR.map((g) => [g.id, g]));
const REACH = 1.7; // m: how close to an item the Pick up button shows
const SIZE = { helmet: 0.3, armor: 0.62, jetpack: 0.56 }; // m: the item's largest side, lying on the ground

// Each item's model, loaded once (and shared by the ground copies and everyone who wears it).
const models = new Map();
export function loadGear(loader, id) {
  if (!models.has(id) && id === 'jetpack') models.set(id, Promise.resolve(makeJetpack()));
  if (!models.has(id)) models.set(id, loader.loadAsync(`/models/gear/${id}.glb`).then((g) => g.scene));
  return models.get(id);
}

// What a character (player/character.js; charId: its body, 'cyborg' | 'sayan' | 'soldier') wears, and putting it on.
export function createWearer(character, charId) {
  const worn = { helmet: null, armor: null, jetpack: null }; // { id, mesh }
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
      const mesh = kind === 'jetpack' ? attachJetpack(charId, character.model, scene) : fitGear(charId, character.model, id, kind, scene);
      if (!mesh) return undefined;
      if (kind !== 'jetpack') for (const m of [].concat(mesh.material)) useDualQuatSkinning(m);
      const old = worn[kind];
      old?.mesh.removeFromParent();
      worn[kind] = { id, mesh };
      if (kind === 'helmet') shown();
      return old?.id ?? null;
    },
    take(kind) {
      const old = worn[kind];
      if (!old) return null;
      old.mesh.removeFromParent();
      worn[kind] = null;
      if (kind === 'helmet') shown();
      return old.id;
    },
  };
}

// scene, loader (GLTFLoader with KTX2), groundAt(x, z), hero (player/character.js), charId (its body),
// places: [[x, z], ...] (one per item, in GEAR's order), button: the Pick up button.
export function createGearDrops({ scene, loader, groundAt, hero, charId, places, button }) {
  const items = []; // { def, gear (its model), ground (its copy on the ground) or null when worn, at }
  const wearer = createWearer(hero, charId);
  let near = null;

  // The model on the ground: its largest side SIZE, upright, on the ground, a random turn.
  const putDown = (it, x, z) => {
    const g = it.gear.clone();
    const box = new THREE.Box3().setFromObject(g), s = box.getSize(new THREE.Vector3());
    g.scale.setScalar(SIZE[it.def.kind] / Math.max(s.x, s.y, s.z));
    g.position.set(x, groundAt(x, z) + 0.01 - (it.def.kind === 'jetpack' ? box.min.y * g.scale.x : 0), z); // (the jetpack's middle is its origin)
    g.rotation.y = Math.random() * Math.PI * 2;
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
    it.ground = g;
    it.at = new THREE.Vector2(x, z);
  };

  GEAR.forEach((def, i) => {
    loadGear(loader, def.id).then((gear) => {
      const it = { def, gear, ground: null, at: null };
      items.push(it);
      putDown(it, places[i][0], places[i][1]);
    }).catch((e) => console.warn('gear', def.id, e));
  });

  function wear(it) {
    const off = wearer.wear(it.def.id, it.gear);
    if (off === undefined) return;
    scene.remove(it.ground);
    it.ground = null;
    // What was worn of that kind goes down at the player's feet.
    const old = off && items.find((x) => x.def.id === off);
    if (old) {
      const p = hero.root.position, a = Math.random() * Math.PI * 2;
      putDown(old, p.x + Math.cos(a) * 0.6, p.z + Math.sin(a) * 0.6);
    }
  }

  button.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (near) { const it = near; near = null; button.classList.remove('show'); wear(it); }
  });

  const label = button.querySelector('.pk-name'), icon = button.querySelector('.pk-ico');
  return {
    items,
    worn: wearer.worn,
    // The ids worn now (for other players online): [helmet, armour], null for none.
    wornIds: () => [wearer.worn.helmet?.id ?? null, wearer.worn.armor?.id ?? null],
    // Wears item id from the ground (tests, tools); false if it isn't lying anywhere.
    wearId(id) { const it = items.find((x) => x.def.id === id && x.ground); if (it) wear(it); return !!it; },
    // Shows the Pick up button for the nearest item within reach.
    update(dead = false) {
      const p = hero.root.position;
      let best = null, bd = REACH * REACH;
      if (!dead) for (const it of items) {
        if (!it.ground) continue;
        const d = (it.at.x - p.x) ** 2 + (it.at.y - p.z) ** 2;
        if (d < bd) { bd = d; best = it; }
      }
      if (best !== near) {
        near = best;
        button.classList.toggle('show', !!best);
        if (best) { label.textContent = best.def.name; icon.dataset.kind = best.def.kind; }
      }
    },
  };
}
