// Helmets and body armour lying on the ground (public/models/gear/, packed by tools/pack-gear.mjs).
// Walk up to one and a Pick up button shows; tap it and the player wears it at once (fitted to the body
// on the spot: player/fitgear.js), with no animation. Wearing another of the same kind puts the old one
// down where the player stands.
import * as THREE from 'three';
import { fitHelmet, fitArmor } from '../player/fitgear.js';
import { useDualQuatSkinning } from '../player/dqskin.js';

export const GEAR = [
  // (full: it closes over the face as well; all but helmet 5, which leaves the face open)
  ...Array.from({ length: 9 }, (_, i) => ({ id: `helmet${i + 1}`, kind: 'helmet', name: `Helmet ${i + 1}`, full: i + 1 !== 5 })),
  ...Array.from({ length: 6 }, (_, i) => ({ id: `armor${i + 1}`, kind: 'armor', name: `Armor ${i + 1}` })),
];
const REACH = 1.7; // m: how close to an item the Pick up button shows
const SIZE = { helmet: 0.3, armor: 0.62 }; // m: the item's largest side, lying on the ground

// scene, loader (GLTFLoader with KTX2), groundAt(x, z), hero (player/character.js), places: [[x, z], ...]
// (one per item, in GEAR's order), button: the Pick up button.
export function createGearDrops({ scene, loader, groundAt, hero, places, button }) {
  const items = []; // { def, gear (the loaded model), ground (its copy on the ground) or null when worn }
  const worn = { helmet: null, armor: null }; // { item, mesh }
  let near = null;
  let heads = null; // the head's own meshes (face, eyes, hair), as the character had them

  // The model on the ground: its largest side SIZE, upright, on the ground, a random turn.
  const putDown = (it, x, z) => {
    const g = it.gear.clone();
    const box = new THREE.Box3().setFromObject(g), s = box.getSize(new THREE.Vector3());
    g.scale.setScalar(SIZE[it.def.kind] / Math.max(s.x, s.y, s.z));
    g.position.set(x, groundAt(x, z) + 0.01, z);
    g.rotation.y = Math.random() * Math.PI * 2;
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
    it.ground = g;
    it.at = new THREE.Vector2(x, z);
  };

  GEAR.forEach((def, i) => {
    loader.loadAsync(`/models/gear/${def.id}.glb`).then((gltf) => {
      const it = { def, gear: gltf.scene, ground: null, at: null };
      items.push(it);
      putDown(it, places[i][0], places[i][1]);
    }).catch((e) => console.warn('gear', def.id, e));
  });

  // The body's skinned meshes (not their outlines): the body itself and what carries the head.
  const meshes = () => {
    const all = [];
    hero.model.traverse((o) => { if (o.isSkinnedMesh && !o.userData.outline && !o.userData.gear) all.push(o); });
    const body = all.find((o) => /body/i.test(o.name)) ?? all[0];
    return { body, all };
  };

  function wear(it) {
    const kind = it.def.kind, { body, all } = meshes();
    if (!body) return;
    // (the gear's own space: upright, facing +Z, bottom at y = 0, as packed)
    const src = it.gear.clone();
    src.position.set(0, 0, 0); src.rotation.set(0, 0, 0); src.scale.setScalar(1);
    const mesh = kind === 'helmet' ? fitHelmet(body, all, src, { full: it.def.full }) : fitArmor(body, src);
    if (!mesh) return;
    mesh.userData.gear = true;
    for (const m of [].concat(mesh.material)) useDualQuatSkinning(m);
    // Off with what was worn of that kind: it goes down at the player's feet.
    const old = worn[kind];
    if (old) {
      old.mesh.removeFromParent();
      const p = hero.root.position, a = Math.random() * Math.PI * 2;
      putDown(old.item, p.x + Math.cos(a) * 0.6, p.z + Math.sin(a) * 0.6);
    }
    scene.remove(it.ground);
    it.ground = null;
    worn[kind] = { item: it, mesh };
    if (kind === 'helmet') {
      // The head under it: a helmet that closes over the face hides the whole head (face, eyes, hair);
      // an open one only the hair. The helmet itself is hidden from inside the head (first person).
      if (!heads) heads = (hero._headMeshes ?? []).slice();
      const under = heads.filter((m) => it.def.full || /hair/i.test(m.name));
      hero._headMeshes = heads.filter((m) => !under.includes(m)).concat(mesh);
      for (const m of heads) m.visible = !under.includes(m) && !hero._fp;
      mesh.visible = !hero._fp;
    }
  }

  button.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (near) { const it = near; near = null; button.classList.remove('show'); wear(it); }
  });

  const label = button.querySelector('.pk-name'), icon = button.querySelector('.pk-ico');
  return {
    worn,
    items,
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
