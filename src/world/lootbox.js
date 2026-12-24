// Loot boxes: a supply crate on the floor with two guns, grenades, Red Smoke and two lots of bandages inside,
// chosen at random (the guns from every gun in the game, so a box can hold two Thompsons, two pistols or one of each).
// The crate is a model (public/models/supply-crate.glb, packed by tools/pack-crate.mjs: its base and its lid, hinged
// along the back edge); a dark lining inside hides the walls' outer faces. Anyone walking up to it (you or a CPU
// soldier) opens it: the lid swings back and its items lie inside, picked up one at a time with the Pick up button
// (world/gearDrops.js) as anything on the ground is. A CPU soldier takes what it needs straight out of it (take).
// Solid: nobody walks through it (a blocker in world/solids.js; shots and grenades still pass, and it isn't part of
// the server's map).
//   createLootBoxes({ scene, solids, gearDrops, loader, onOpen }) -> { boxes, place(spots), clear(), update(dt, people),
//                                                                     stock(box), take(box, id) }
import * as THREE from 'three';
import { lightGeometry } from '../player/soldierlod.js';

// The model, in its own units: 1.90 long, 0.78 high (the lid's seam at 0.589), 1.31 deep, its floor at 0, the
// front (+z) with the stencil; scaled down to the box's size in the game.
export const CRATE_MODEL = {
  url: '/models/supply-crate.glb',
  scale: 0.72,
  hinge: [0, 0.589, -0.652], // the lid turns about the back edge of its seam
  outer: { x: 0.915, z: 0.615 }, // half length and depth of the walls at the seam (the rim's outer edge)
  swing: 1.78, // rad the lid opens (a little past upright: it leans back on its hinge)
  lining: { x: 0.82, z: 0.53, y0: 0.08, y1: 0.585 }, // the dark inside: half length, half depth, floor and top
};
export const LOOT_BOX = {
  size: [1.903 * CRATE_MODEL.scale, 0.777 * CRATE_MODEL.scale, 1.312 * CRATE_MODEL.scale], // m: length, height, depth
  open: 2.2, // m: anyone this near (and level with it) opens it
  lid: 0.45, // s the lid takes to swing open
  guns: ['tommy', 'pistol', 'sniper', 'shotgun', 'smg'], // every gun there is (world/gearDrops.js GUN_ITEMS)
  // How often each gun is picked for a box, relative to the others.
  odds: { tommy: 10, pistol: 7, sniper: 6, shotgun: 7, smg: 9 },
  wall: 0.05, // m: the sides' thickness
  scope: 1, // the chance a box has a scope in it (world/newGuns.js makeScope): every box
  scopeOdds: { scope2: 45, scope4: 35, scope8: 20 }, // which one, relative to the others
};
// What a box holds: two guns at random (by LOOT_BOX.odds), a lot of grenades, a lot of Red Smoke, two of bandages (and maybe a scope).
// extra: one more thing to put in it (or null): Crimson's Arc Shield, for one (main.js), in a slot of its own.
export function boxContents(rnd = Math.random, extra = null) {
  const g = LOOT_BOX.guns, w = g.map((k) => LOOT_BOX.odds[k] ?? 1), sum = w.reduce((a, b) => a + b, 0);
  const gun = () => { let r = rnd() * sum; for (let i = 0; i < g.length; i++) if ((r -= w[i]) < 0) return g[i]; return g[0]; };
  const out = [gun(), gun(), 'grenades', 'smokes', 'bandages', 'bandages'];
  // Every box has a scope too, picked at random: a 2x often, a 4x sometimes, an 8x now and then.
  if (rnd() < LOOT_BOX.scope) { const o = Object.entries(LOOT_BOX.scopeOdds), t = o.reduce((a, [, w]) => a + w, 0); let r = rnd() * t, k = o[0][0]; for (const [id, w] of o) if ((r -= w) < 0) { k = id; break; } out.push(k); }
  if (extra) { while (out.length < 7) out.push(null); out.push(extra); }
  return out;
}
// Where each of the six lies inside, in the box's own frame (x along its length, z across), and which way.
const SLOTS = [[-0.17, -0.13, 'gun'], [-0.17, 0.13, 'gun'], [0.36, -0.14], [0.36, 0.14], [0.53, -0.14], [0.53, 0.14], [0.15, 0], [0.15, 0.2]];

// The crate's model, loaded once and shared by every box (base, lid and the lining).
// lite (Very Low graphics): its base and lid in light versions (about CRATE_LITE triangles; the full ones are
// 27 000 between them, and a battle royale has over 20 crates out), made once before the first crate is put out.
const CRATE_LITE = { base: 1800, lid: 900 };
let model = null, liteCrates = false;
function crateModel(loader) {
  if (model) return model;
  model = loader.loadAsync(CRATE_MODEL.url).then(async (g) => {
    if (liteCrates) for (const [n, t] of Object.entries(CRATE_LITE)) {
      g.scene.getObjectByName(n)?.traverse((o) => { if (o.isMesh && o.geometry.index) o.userData.lite = t; });
      const ms = []; g.scene.getObjectByName(n)?.traverse((o) => { if (o.userData.lite) ms.push(o); });
      for (const o of ms) { const l = await lightGeometry(o.geometry, o.userData.lite).catch(() => null); if (l) o.geometry = l; }
    }
    const part = (n) => { const o = g.scene.getObjectByName(n); o.traverse((m) => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.material.side = THREE.FrontSide; } }); return o; };
    const { x, z, y0, y1 } = CRATE_MODEL.lining;
    const geo = new THREE.BoxGeometry(2 * x, y1 - y0, 2 * z);
    const lining = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x252c1c, roughness: 0.95, side: THREE.BackSide }));
    lining.position.y = (y0 + y1) / 2;
    lining.receiveShadow = true;
    // (the lid's underside: the model's lid is open below, seen through once it swings up)
    const under = new THREE.Mesh(new THREE.PlaneGeometry(2 * x + 0.16, 2 * z + 0.16), lining.material.clone());
    under.material.side = THREE.DoubleSide;
    under.rotation.x = Math.PI / 2;
    under.position.y = y1 + 0.01;
    // (a rim over the walls' tops, from the lining to the outer edge: the walls are thin shells, seen through from above)
    const { outer } = CRATE_MODEL, rim = new THREE.Shape();
    rim.moveTo(-outer.x, -outer.z); rim.lineTo(outer.x, -outer.z); rim.lineTo(outer.x, outer.z); rim.lineTo(-outer.x, outer.z); rim.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-x, -z); hole.lineTo(-x, z); hole.lineTo(x, z); hole.lineTo(x, -z); hole.closePath();
    rim.holes.push(hole);
    const rimMesh = new THREE.Mesh(new THREE.ShapeGeometry(rim), new THREE.MeshStandardMaterial({ color: 0x2a3020, roughness: 0.9, side: THREE.DoubleSide }));
    rimMesh.rotation.x = Math.PI / 2;
    rimMesh.position.y = y1 + 0.002;
    // (a strip along the lid's back edge, turning with it: it closes the gap at the hinge as the lid swings up)
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2 * outer.x, 0.07, 0.08), lining.material.clone());
    return { base: part('base'), lid: part('lid'), lining, under, rim: rimMesh, strip };
  });
  return model;
}
// One crate: its group (scaled to the game's size) and the lid's pivot (at the hinge; turn it on x to open).
function makeCrate(loader) {
  const S = CRATE_MODEL.scale, [hx, hy, hz] = CRATE_MODEL.hinge;
  const g = new THREE.Group(), body = new THREE.Group(), pivot = new THREE.Group();
  body.scale.setScalar(S);
  pivot.position.set(hx, hy, hz);
  body.add(pivot);
  g.add(body);
  crateModel(loader).then((m) => {
    body.add(m.base.clone(), m.lining.clone(), m.rim.clone());
    const lid = m.lid.clone(), under = m.under.clone();
    lid.position.sub(pivot.position); // (its own offset, the floor at 0, kept: now about the hinge)
    under.position.sub(pivot.position);
    const strip = m.strip.clone();
    strip.position.set(0, 0.03, 0.035); // (just inside the hinge, from the seam up into the lid)
    pivot.add(lid, under, strip);
  }).catch(() => {});
  return { group: g, lid: pivot };
}

export function createLootBoxes({ scene, solids, gearDrops, loader, onOpen = () => {}, lite = false, extra = () => null }) {
  liteCrates = lite;
  const boxes = [];
  const [L, , D] = LOOT_BOX.size;
  // Nobody walks through a box: pushed out of its footprint (turned with it), unless well above it.
  const blocker = {
    push(pos, r) {
      let hit = false;
      for (const b of boxes) {
        if (pos.y > b.pos.y + LOOT_BOX.size[1] + 0.2 || pos.y < b.pos.y - 1) continue;
        const dx = pos.x - b.pos.x, dz = pos.z - b.pos.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
        const lx = dx * c - dz * s, lz = dx * s + dz * c; // (into the box's frame)
        const hx = L / 2 + r, hz = D / 2 + r;
        if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) continue;
        let nx = lx, nz = lz;
        if (hx - Math.abs(lx) < hz - Math.abs(lz)) nx = Math.sign(lx || 1) * hx; else nz = Math.sign(lz || 1) * hz;
        pos.x = b.pos.x + nx * c + nz * s; pos.z = b.pos.z - nx * s + nz * c; // (back out)
        hit = true;
      }
      return hit;
    },
  };
  solids?.blockers.push(blocker);

  const local = (b, x, z) => [b.pos.x + x * Math.cos(b.yaw) + z * Math.sin(b.yaw), b.pos.z - x * Math.sin(b.yaw) + z * Math.cos(b.yaw)];
  // The items go in as the box is placed, hidden (and not to be picked up) until it opens: put down then, each one's
  // model copied and its glow made right as the lid lifted, and their shaders compiled on the spot, a stall.
  const parts = (it) => [it.ground, it.glow].filter(Boolean);
  const seal = (it, sealed) => { it.sealed = sealed; for (const o of parts(it)) o.visible = !sealed; };
  function fill(b) {
    return Promise.all(b.contents.map((c, i) => {
      if (c.taken) return null;
      const [sx, sz] = SLOTS[i], [x, z] = local(b, sx, sz);
      return gearDrops.place(c.id, x, z, b.pos.y + 0.07, b.yaw + Math.PI / 2).then((it) => {
        if (c.taken || !boxes.includes(b)) { gearDrops.take(it); return; } // (taken meanwhile, or the box is gone)
        c.it = it; it.box = b;
        seal(it, !b.opened);
      }, () => {});
    }));
  }
  const left = (c) => !c.taken && !(c.it && !gearDrops.items.includes(c.it)); // (picked up by the player: gone from the ground)

  return {
    boxes,
    // A building came down (world/townBreak.js): the boxes that stood in it (inside box, a Box3) drop to the ground
    // under them, with what's in them.
    fallIn(box, groundAt) {
      for (const b of boxes) {
        if (b.pos.x < box.min.x || b.pos.x > box.max.x || b.pos.z < box.min.z || b.pos.z > box.max.z) continue;
        const y = groundAt(b.pos.x, b.pos.z, b.pos.y + 0.2), dy = y - b.pos.y;
        if (dy > -0.05) continue;
        b.pos.y = y; b.group.position.y = y;
        for (const c of b.contents) { const it = c.it; if (!it?.ground) continue; it.ground.position.y += dy; if (it.base != null) it.base += dy; if (it.floorY != null) it.floorY += dy; }
      }
    },
    // spots: [[x, z, y (the floor under, or undefined), yaw (or random)], ...]; y: the height the box stands at.
    // Resolves once every box and what's in it is ready (then warm(), below).
    place(spots, groundAt) {
      const ready = [crateModel(loader).catch(() => {})];
      for (const [x, z, y, yaw] of spots) {
        const { group, lid } = makeCrate(loader);
        const b = { pos: new THREE.Vector3(x, groundAt(x, z, y ?? 5), z), yaw: yaw ?? Math.random() * Math.PI * 2, group, lid, open: 0, opened: false, contents: boxContents(Math.random, extra()).map((id) => ({ id, it: null, taken: !id })) };
        group.position.copy(b.pos);
        group.rotation.y = b.yaw;
        scene.add(group);
        boxes.push(b);
        ready.push(fill(b));
      }
      return Promise.all(ready);
    },
    // A fallen soldier's box (main.js FALLEN): what it carried, `ids` in slot order (two guns, null for none, then
    // the rest), already opening, so it's seen at once and anyone can walk up and take from it.
    drop(x, z, y, ids, yaw = Math.random() * Math.PI * 2) {
      const { group, lid } = makeCrate(loader);
      const b = { pos: new THREE.Vector3(x, y, z), yaw, group, lid, open: 0, opened: true, fallen: true, contents: ids.slice(0, SLOTS.length).map((id) => ({ id, it: null, taken: !id })) };
      group.position.copy(b.pos); group.rotation.y = yaw;
      scene.add(group);
      boxes.push(b);
      fill(b);
      return b;
    },
    // Has the renderer compile the shaders of what's in the boxes now (shown for that moment), not as a lid opens.
    warm(renderer, camera) {
      const shown = [];
      for (const b of boxes) for (const c of b.contents) if (c.it?.sealed) for (const o of parts(c.it)) if (!o.visible) { o.visible = true; shown.push(o); }
      if (!shown.length) return;
      try { renderer.compileAsync(scene, camera).catch(() => {}); } // (gathers what to compile at once; builds them on its own threads where it can)
      catch (e) { console.warn('loot warm', e); }
      for (const o of shown) o.visible = false;
    },
    // Takes away the fallen soldiers' boxes (a new round).
    clearFallen() { for (let i = boxes.length - 1; i >= 0; i--) { const b = boxes[i]; if (!b.fallen) continue; scene.remove(b.group); for (const c of b.contents) if (c.it) gearDrops.take(c.it); boxes.splice(i, 1); } },
    clear() { for (const b of boxes) { scene.remove(b.group); for (const c of b.contents) if (c.it) gearDrops.take(c.it); } boxes.length = 0; },
    // people: [{ pos }] (whoever can open a box: alive, on the ground).
    update(dt, people) {
      for (const b of boxes) {
        if (!b.opened) for (const p of people) {
          if (Math.abs(p.pos.y - b.pos.y) < 1.5 && Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z) < LOOT_BOX.open) { this.openBox(b); break; }
        }
        if (b.opened && b.open < 1) {
          b.open = Math.min(1, b.open + dt / LOOT_BOX.lid);
          const k = 1 - (1 - b.open) ** 3; // (eased out: it swings back and settles)
          b.lid.rotation.x = -CRATE_MODEL.swing * k;
        }
      }
    },
    openBox(b) { if (b.opened) return; b.opened = true; for (const c of b.contents) if (c.it && !c.taken) seal(c.it, false); onOpen(b); },
    // What's left in a box: { tommy, pistol, grenades, smokes, bandages } (counts).
    stock(b) {
      const s = { tommy: 0, pistol: 0, grenades: 0, smokes: 0, bandages: 0 };
      for (const c of b.contents) if (left(c)) s[c.id] = (s[c.id] ?? 0) + 1;
      return s;
    },
    // A CPU soldier takes one of `id` out of the box: true if there was one.
    take(b, id) {
      const c = b.contents.find((x) => x.id === id && left(x));
      if (!c) return false;
      c.taken = true;
      if (c.it) gearDrops.take(c.it);
      return true;
    },
  };
}
