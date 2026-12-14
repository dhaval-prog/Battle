// Loot boxes: a crate on the floor with two guns, grenades, Red Smoke and two lots of bandages inside, chosen at
// random (the guns from every gun in the game, so a box can hold two Thompsons, two pistols or one of each).
// It's made in code (a dark green box with steel corners, a hinged lid and a glowing band round it, so it reads
// as loot from across the room). Anyone walking up to it (you or a CPU soldier) opens it: the lid swings back
// and its items lie inside, picked up one at a time with the Pick up button (world/gearDrops.js) as anything on
// the ground is. A CPU soldier takes what it needs straight out of it (take). Solid: nobody walks through it
// (a blocker in world/solids.js; shots and grenades still pass, and it isn't part of the server's map).
//   createLootBoxes({ scene, solids, gearDrops, onOpen }) -> { boxes, place(spots), clear(), update(dt, people),
//                                                              stock(box), take(box, id) }
import * as THREE from 'three';

export const LOOT_BOX = {
  size: [1.3, 0.55, 0.62], // m: length, height, depth
  open: 2.2, // m: anyone this near (and level with it) opens it
  lid: 0.45, // s the lid takes to swing open
  guns: ['tommy', 'pistol', 'laser'], // every gun there is (world/gearDrops.js GUN_ITEMS)
  wall: 0.05, // m: the sides' thickness
};
// What a box holds: two guns at random, a lot of grenades, a lot of Red Smoke, two of bandages.
export function boxContents(rnd = Math.random) {
  const g = LOOT_BOX.guns, gun = () => g[Math.floor(rnd() * g.length) % g.length];
  return [gun(), gun(), 'grenades', 'smokes', 'bandages', 'bandages'];
}
// Where each of the six lies inside, in the box's own frame (x along its length, z across), and which way.
const SLOTS = [[-0.17, -0.13, 'gun'], [-0.17, 0.13, 'gun'], [0.36, -0.14], [0.36, 0.14], [0.53, -0.14], [0.53, 0.14]];

// The crate's look, shared by every box.
let parts = null;
function crateParts() {
  if (parts) return parts;
  const body = new THREE.MeshStandardMaterial({ color: 0x3d5a2e, roughness: 0.75, metalness: 0.05 });
  const inner = new THREE.MeshStandardMaterial({ color: 0x24331b, roughness: 0.9 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xa7adb2, roughness: 0.35, metalness: 0.8 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xffc23a, emissive: 0xffa416, emissiveIntensity: 1.4, roughness: 0.5 });
  parts = { body, inner, steel, glow };
  return parts;
}
function makeCrate() {
  const [L, H, D] = LOOT_BOX.size, w = LOOT_BOX.wall, P = crateParts();
  const g = new THREE.Group();
  const box = (sx, sy, sz, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const h = H - 0.06; // (the walls; the lid on top)
  box(L, 0.06, D, P.body, 0, 0.03, 0); // floor
  box(L - 2 * w, 0.01, D - 2 * w, P.inner, 0, 0.065, 0); // the inside's darker floor
  box(L, h, w, P.body, 0, h / 2, -D / 2 + w / 2); box(L, h, w, P.body, 0, h / 2, D / 2 - w / 2); // long sides
  box(w, h, D - 2 * w, P.body, -L / 2 + w / 2, h / 2, 0); box(w, h, D - 2 * w, P.body, L / 2 - w / 2, h / 2, 0); // ends
  // The glowing band round the outside (four strips: a slab would fill the box).
  const by = h * 0.62, t = 0.006, bh = 0.045;
  for (const sz of [-1, 1]) box(L + 2 * t, bh, t, P.glow, 0, by, sz * (D / 2 + t / 2)).castShadow = false;
  for (const sx of [-1, 1]) box(t, bh, D, P.glow, sx * (L / 2 + t / 2), by, 0).castShadow = false;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.07, h + 0.01, 0.07, P.steel, sx * (L / 2 - 0.03), h / 2, sz * (D / 2 - 0.03)); // corners
  for (const sx of [-1, 1]) box(0.05, 0.04, 0.16, P.steel, sx * (L / 2 + 0.02), h * 0.8, 0); // handles
  // The lid: hinged along the back edge (a pivot there), closed flat on top.
  const pivot = new THREE.Group();
  pivot.position.set(0, h, -D / 2);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(L + 0.02, 0.06, D + 0.02), P.body);
  lid.position.set(0, 0.03, D / 2);
  lid.castShadow = lid.receiveShadow = true;
  pivot.add(lid);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(L * 0.7, 0.012, 0.08), P.glow);
  strip.position.set(0, 0.066, D / 2);
  pivot.add(strip);
  g.add(pivot);
  return { group: g, lid: pivot };
}

export function createLootBoxes({ scene, solids, gearDrops, onOpen = () => {} }) {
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
  function fill(b) {
    b.contents.forEach((c, i) => {
      if (c.taken) return;
      const [sx, sz] = SLOTS[i], [x, z] = local(b, sx, sz);
      gearDrops.place(c.id, x, z, b.pos.y + 0.07, b.yaw + Math.PI / 2).then((it) => {
        if (c.taken || !boxes.includes(b)) { gearDrops.take(it); return; } // (taken meanwhile, or the box is gone)
        c.it = it; it.box = b;
      });
    });
  }
  const left = (c) => !c.taken && !(c.it && !gearDrops.items.includes(c.it)); // (picked up by the player: gone from the ground)

  return {
    boxes,
    // spots: [[x, z, y (the floor under, or undefined), yaw (or random)], ...]; y: the height the box stands at.
    place(spots, groundAt) {
      for (const [x, z, y, yaw] of spots) {
        const { group, lid } = makeCrate();
        const b = { pos: new THREE.Vector3(x, groundAt(x, z, y ?? 5), z), yaw: yaw ?? Math.random() * Math.PI * 2, group, lid, open: 0, opened: false, contents: boxContents().map((id) => ({ id, it: null, taken: false })) };
        group.position.copy(b.pos);
        group.rotation.y = b.yaw;
        scene.add(group);
        boxes.push(b);
      }
    },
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
          b.lid.rotation.x = -1.95 * k;
        }
      }
    },
    openBox(b) { if (b.opened) return; b.opened = true; fill(b); onOpen(b); },
    // What's left in a box: { tommy, pistol, laser, grenades, smokes, bandages } (counts).
    stock(b) {
      const s = { tommy: 0, pistol: 0, laser: 0, grenades: 0, smokes: 0, bandages: 0 };
      for (const c of b.contents) if (left(c)) s[c.id]++;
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
