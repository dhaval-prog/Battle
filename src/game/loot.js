// Loot for a battle royale match: what lies where, what each thing gives you, and how it looks.
//
// rollLoot() deals items onto the map's loot spots (world/ridge: on floors, shelves and tables inside the
// buildings, plus a few in the open), from a seed, with more armour and grenades at the military base and
// more first aid in the village. Pure, so it is tested on its own (tests/loot.test.mjs).
//
// LootField draws them (one instanced mesh per kind of item: a few draw calls for all of them, each slowly
// turning over a soft glow on the floor) and picks one up when you walk over it, if it is any use to you.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GUN_AMMO, MAX_HP, ARMOR } from '../player/vitals.js';

// What each kind gives (apply(vitals): true if it was taken), its name, and its glow (rarer: warmer).
export const ITEMS = {
  tommyAmmo: { name: 'Tommy drum ammo', glow: 0xbfd8ff, apply: (v) => v.addAmmo('tommy', 50) > 0 },
  pistolAmmo: { name: 'Pistol rounds', glow: 0xbfd8ff, apply: (v) => v.addAmmo('pistol', 24) > 0 },
  bandage: { name: 'Bandages', glow: 0x9dffa8, apply: (v) => (v.bandages < 9 ? ((v.bandages = Math.min(9, v.bandages + 2)), true) : false) },
  medkit: { name: 'First aid kit', glow: 0x9dffa8, apply: (v) => (v.hp < MAX_HP ? (v.heal(60), true) : false) },
  grenade: { name: 'Grenade', glow: 0xffd36b, apply: (v) => (v.grenades < 8 ? (v.grenades++, true) : false) },
  vest: { name: 'Armour vest', glow: 0xb48cff, apply: (v) => (v.armor < ARMOR.vest ? ((v.armor = ARMOR.vest), true) : false) },
  helmet: { name: 'Helmet', glow: 0xb48cff, apply: (v) => (!v.helmet ? ((v.helmet = true), true) : false) },
};
// How likely each kind is, by district (weights).
const ODDS = {
  default: { tommyAmmo: 30, pistolAmmo: 16, bandage: 20, medkit: 8, grenade: 12, vest: 7, helmet: 7 },
  base: { tommyAmmo: 30, pistolAmmo: 10, bandage: 10, medkit: 6, grenade: 22, vest: 12, helmet: 10 },
  village: { tommyAmmo: 24, pistolAmmo: 18, bandage: 26, medkit: 14, grenade: 8, vest: 5, helmet: 5 },
};
export const PICK_RANGE = 1.5; // m, across
const PICK_UP = 1.9; // m, up or down (the floor you stand on and the table beside you, not the floor above)

function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// spots: [{ x, y, z, district }]. fill: share of spots that get something. Returns [{ x, y, z, kind }].
export function rollLoot(spots, { seed = 1, fill = 0.8 } = {}) {
  const r = rng(seed), out = [];
  for (const s of spots) {
    if (r() > fill) continue;
    const odds = ODDS[s.district] ?? ODDS.default;
    const sum = Object.values(odds).reduce((a, b) => a + b, 0);
    let x = r() * sum, kind = 'tommyAmmo';
    for (const [k, w] of Object.entries(odds)) { if ((x -= w) < 0) { kind = k; break; } }
    out.push({ x: s.x, y: s.y, z: s.z, kind });
    // Ammo comes with a little more now and then.
    if (kind === 'tommyAmmo' && r() < 0.3) out.push({ x: s.x + 0.45, y: s.y, z: s.z + 0.2, kind: r() < 0.5 ? 'bandage' : 'pistolAmmo' });
  }
  return out;
}

// The nearest item within reach of (x, y, z) that is any use to v (checked with a copy), or -1.
export function reachable(items, x, y, z, usable) {
  let best = -1, bd = PICK_RANGE * PICK_RANGE;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.taken || Math.abs(it.y - y) > PICK_UP) continue;
    const d = (it.x - x) ** 2 + (it.z - z) ** 2;
    if (d < bd && usable(it.kind)) { bd = d; best = i; }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------------------
// The models: small, made in code, coloured per vertex (one material for all).
function colored(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(hex), n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}
const box = (w, h, d, x, y, z, hex) => colored(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const cyl = (r1, r2, h, x, y, z, hex, n = 12) => colored(new THREE.CylinderGeometry(r1, r2, h, n).translate(x, y, z), hex);
function models() {
  const OLIVE = 0x56633a, DARK = 0x2f3526, BRASS = 0xc9a24a;
  return {
    // An olive ammo can with a hinged lid, a carry handle and a yellow band.
    tommyAmmo: mergeGeometries([box(0.36, 0.2, 0.17, 0, 0.1, 0, OLIVE), box(0.37, 0.035, 0.18, 0, 0.215, 0, DARK), box(0.2, 0.025, 0.03, 0, 0.245, 0, 0x777777), box(0.362, 0.035, 0.172, 0, 0.08, 0, 0xd9b43a)]),
    // A small box of rounds, lid open: brass tips showing.
    pistolAmmo: mergeGeometries([box(0.2, 0.09, 0.13, 0, 0.045, 0, 0x7a4a2a), box(0.18, 0.02, 0.11, 0, 0.095, 0, BRASS), box(0.2, 0.13, 0.012, 0, 0.12, -0.07, 0x8a5a36)]),
    // Two rolled bandages on a strip.
    bandage: mergeGeometries([colored(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 14).rotateZ(Math.PI / 2).translate(-0.07, 0.06, 0), 0xf2efe6), colored(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 14).rotateZ(Math.PI / 2).translate(0.07, 0.06, 0.02), 0xf2efe6), box(0.32, 0.012, 0.07, 0, 0.006, -0.05, 0xe8e2d4)]),
    // A white case with a red cross on the lid.
    medkit: mergeGeometries([box(0.34, 0.14, 0.24, 0, 0.07, 0, 0xf4f4f0), box(0.12, 0.012, 0.035, 0, 0.146, 0, 0xd8262a), box(0.035, 0.012, 0.12, 0, 0.146, 0, 0xd8262a), box(0.1, 0.03, 0.02, 0, 0.16, -0.08, 0x9a9a9a)]),
    // A frag grenade: body, fuse and lever.
    grenade: mergeGeometries([colored(new THREE.SphereGeometry(0.07, 14, 10).scale(1, 1.15, 1).translate(0, 0.08, 0), OLIVE), cyl(0.025, 0.03, 0.05, 0, 0.17, 0, 0x8a8a80), box(0.02, 0.1, 0.03, 0.035, 0.13, 0, 0x8a8a80), colored(new THREE.TorusGeometry(0.022, 0.005, 6, 12).translate(-0.03, 0.19, 0), 0xb0b0a8)]),
    // A plate carrier lying flat, with pouches.
    vest: mergeGeometries([box(0.44, 0.08, 0.52, 0, 0.04, 0, 0x3e4a3a), box(0.4, 0.04, 0.18, 0, 0.1, -0.12, 0x4d5b45), box(0.11, 0.06, 0.12, -0.13, 0.11, 0.12, 0x56663f), box(0.11, 0.06, 0.12, 0, 0.11, 0.12, 0x56663f), box(0.11, 0.06, 0.12, 0.13, 0.11, 0.12, 0x56663f)]),
    // A combat helmet, upside up, with its brim and strap.
    helmet: mergeGeometries([colored(new THREE.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.82, 1.1).translate(0, 0.03, 0), 0x4b5a35), cyl(0.172, 0.18, 0.02, 0, 0.03, 0, 0x3d4a2b, 18), box(0.02, 0.01, 0.22, 0.12, 0.02, 0, 0x2a2a22)]),
  };
}

export class LootField {
  constructor(scene, { lite = false } = {}) {
    this.scene = scene;
    this.items = [];
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 });
    this.geo = models();
    this.meshes = {};
    this.lite = lite;
    // The glow on the floor under each item (additive, one mesh for all; coloured per item).
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,255,255,0.9)'); rg.addColorStop(0.45, 'rgba(255,255,255,0.35)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    this.glowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -2 });
    this.glowGeo = new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2);
    this.t = 0;
  }

  // Lay out a new set of items (removing the old).
  set(items) {
    for (const m of Object.values(this.meshes)) { this.scene.remove(m); m.dispose(); }
    this.meshes = {};
    this.items = items.map((it, i) => ({ ...it, taken: false, spin: (i * 2.39996) % (Math.PI * 2) }));
    const byKind = {};
    this.items.forEach((it, i) => (byKind[it.kind] ??= []).push(i));
    for (const [kind, list] of Object.entries(byKind)) {
      const m = new THREE.InstancedMesh(this.geo[kind], this.mat, list.length);
      m.userData.list = list; m.castShadow = !this.lite; m.frustumCulled = false;
      this.meshes[kind] = m; this.scene.add(m);
    }
    const glow = new THREE.InstancedMesh(this.glowGeo, this.glowMat, Math.max(1, this.items.length));
    glow.frustumCulled = false; glow.renderOrder = 2;
    const col = new THREE.Color();
    this.items.forEach((it, i) => glow.setColorAt(i, col.set(ITEMS[it.kind].glow)));
    this.meshes._glow = glow; this.scene.add(glow);
    this._place(true);
  }

  _place(all) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const [kind, mesh] of Object.entries(this.meshes)) {
      if (kind === '_glow') continue;
      mesh.userData.list.forEach((i, j) => {
        const it = this.items[i];
        s.setScalar(it.taken ? 0 : 1);
        q.setFromAxisAngle(up, it.spin + this.t * 0.6);
        m4.compose(p.set(it.x, it.y + 0.06 + 0.04 * Math.sin(this.t * 2 + it.spin), it.z), q, s);
        mesh.setMatrixAt(j, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (all || this._glowDirty) {
      const glow = this.meshes._glow;
      this.items.forEach((it, i) => { m4.compose(p.set(it.x, it.y + 0.015, it.z), q.identity(), s.setScalar(it.taken ? 0 : 1)); glow.setMatrixAt(i, m4); });
      glow.instanceMatrix.needsUpdate = true;
      this._glowDirty = false;
    }
  }

  // Every frame: turn the items; pick up what you walk over, if it's of use. Returns the item taken, or null.
  update(dt, pos, vitals) {
    if (!this.items.length) return null;
    this.t += dt;
    this._place(false);
    if (!pos || !vitals) return null;
    const i = reachable(this.items, pos.x, pos.y, pos.z, (k) => ITEMS[k].apply(Object.assign(Object.create(Object.getPrototypeOf(vitals)), structuredClone({ ...vitals }))));
    if (i < 0) return null;
    const it = this.items[i];
    if (!ITEMS[it.kind].apply(vitals)) return null;
    it.taken = true; this._glowDirty = true;
    return it;
  }

  get left() { return this.items.filter((i) => !i.taken).length; }
  clear() { this.set([]); }
}

export { GUN_AMMO };
