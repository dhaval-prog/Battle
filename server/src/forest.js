// The forest online (world/forestBreak.js in the game): the server keeps the health of every tree, stump, log and
// rock, so it breaks the same for every player. Its table (server/map/forest.json, from tools/export-map.cjs, with
// the game's own numbers) lists each piece: what it is, its health, where it stands, and its triangles in the map
// file (server/map/collision.bin). Broken, its triangles are taken out of the server's map too: shots and players
// pass where it stood. Plain JavaScript (no Cloudflare APIs), tested in server/test/forest.test.mjs.
import { forestBlast } from '../../src/world/forestRules.js';
import { findWallHole } from '../../src/world/wallHole.js';

const WALLED = new Set(['house', 'station', 'tower']); // (the pieces a grenade blows holes in)

const NEAR = 0.6; // m: a shot the server's map stops this near a piece's triangles counts as on it (the file's rounding)

export class Forest {
  // table: forest.json ({ hash, items: [{ k, hp, p: [x, y, z], r, h, t: [triangle ids] }] }); map: map.js MapCollision, or null.
  constructor(table, map = null) {
    this.map = map;
    // (the town's pieces too: foot, their footprint [half x, half z, yaw]; on, the piece one stands on: it comes down with it)
    this.items = table.items.map((o) => ({ kind: o.k, max: o.hp, hp: o.hp, pos: { x: o.p[0], y: o.p[1], z: o.p[2] }, r: o.r, h: o.h, tris: o.t, box: null, foot: o.f ?? null, on: Number.isInteger(o.s) ? o.s : -1 }));
    for (const it of this.items) it.tris0 = it.tris.length; // (past it: faces a hole made, gone each match)
    this.byTri = new Map();
    for (const [i, it] of this.items.entries()) for (const id of it.tris) this.byTri.set(id, i);
    // (each piece's bounds, from its triangles, when the map is here)
    if (map) for (const it of this.items) {
      if (!it.tris.length) continue; // (young trees: nothing solid, only a blast reaches them)
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], P = map.solids.pos;
      for (const id of it.tris) for (let v = 0; v < 3; v++) for (let j = 0; j < 3; j++) { const c = P[id * 9 + v * 3 + j]; b[j] = Math.min(b[j], c); b[j + 3] = Math.max(b[j + 3], c); }
      it.box = b;
    }
  }

  // Did a shot that the map stopped at triangle `id`, at point `end`, land on piece i?
  shotOn(i, id, end) {
    const it = this.items[i];
    if (!it || it.hp <= 0) return false;
    if (this.byTri.get(id) === i) return true;
    const b = it.box;
    return !!b && !!end && end[0] > b[0] - NEAR && end[0] < b[3] + NEAR && end[1] > b[1] - NEAR && end[1] < b[4] + NEAR && end[2] > b[2] - NEAR && end[2] < b[5] + NEAR;
  }

  // Damage to piece i: [i, its health now] (0: broken; its triangles out of the map), or null; broken, with what
  // stood on it: [[i, 0], [j, 0], ...].
  damage(i, dmg) {
    const it = this.items[i];
    if (!it || it.hp <= 0 || !(dmg > 0)) return null;
    it.hp = Math.max(0, it.hp - dmg);
    if (it.hp > 0) return [i, Math.round(it.hp * 10) / 10];
    this.map?.hide(it.tris);
    const out = [[i, 0]];
    for (const [j, o] of this.items.entries()) if (o.on === i && o.hp > 0) { const d = this.damage(j, o.hp); if (d) out.push(...(Array.isArray(d[0]) ? d : [d])); }
    return out.length > 1 ? out : out[0];
  }

  // A grenade at `at` ([x, y, z]) (or a bigger blast: B, as FOREST_RULES.blast): [[i, health now], ...] for every
  // piece it hurt.
  blast(at, B) {
    const p = { x: at[0], y: at[1], z: at[2] }, out = [];
    for (const [i, it] of this.items.entries()) {
      if (it.hp <= 0) continue;
      const d = this.damage(i, forestBlast(it, p, B));
      if (d) out.push(...(Array.isArray(d[0]) ? d : [d]));
    }
    return out;
  }

  // A grenade at `at` against a building's wall (world/wallHole.js): a hole through it in the map, as each
  // player's game cuts it (its new faces the building's from now on). Returns true if it made one.
  hole(at) {
    const S = this.map?.solids;
    if (!S) return false;
    const owner = (id) => { const i = this.byTri.get(id); return i !== undefined && WALLED.has(this.items[i].kind) && this.items[i].hp > 0 ? this.items[i] : null; };
    const h = findWallHole(S, at, owner);
    if (!h) return false;
    const it = h.owner, i = this.items.indexOf(it);
    const ids = S.punch(h.planes, h.c, h.r + 0.3, (id) => S.kind[id] === 0 && owner(id) === it);
    for (const id of ids) { it.tris.push(id); this.byTri.set(id, i); }
    return true;
  }

  // Every piece hurt so far: [[i, health], ...] (for those who join a match under way).
  state() {
    const out = [];
    for (const [i, it] of this.items.entries()) if (it.hp < it.max) out.push([i, Math.round(it.hp * 10) / 10]);
    return out;
  }

  // All whole again (a new match).
  reset() {
    for (const it of this.items) { it.hp = it.max; if (it.tris0 !== undefined) { for (const id of it.tris.splice(it.tris0)) this.byTri.delete(id); } }
    this.map?.unhide();
  }
}
