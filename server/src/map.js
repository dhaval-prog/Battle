// The map's collision on the server: the triangles the game's own world/solids.js holds once the map has
// loaded, exported by tools/export-map.cjs into server/map/collision.bin (format: src/net/mapdata.js), loaded
// into the same Solids class the game uses, so a wall stops a shot or a body on the server exactly where it
// does in the game (to the centimetre the file keeps).
import { Vector3 } from 'three';
import { Solids } from '../../src/world/solids.js';
import { unpackMap, mapHash } from '../../src/net/mapdata.js';

const _a = new Vector3(), _d = new Vector3();
const GRAZE = 0.06; // (sine of the angle: about 3.4 degrees)

export class MapCollision {
  // bytes: the file (ArrayBuffer or Uint8Array).
  constructor(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    this.hash = mapHash(u8);
    const { pos, see, furn, paths } = unpackMap(u8);
    this.solids = new Solids();
    this.solids.addTriangles(pos, see, furn);
    this.triangles = see.length;
    this.paths = paths; // [[[x, y, z], ...]]: the ways up and down the climbs (the ascenders)
  }

  // Triangles (ids in the file) taken out, as a broken tree's (they stop nothing more), and all put back.
  hide(ids) { for (const id of ids) this.solids.hideId(id); }
  unhide() { this.solids.unhide(); }

  // How far a shot from `from` along dir ([x, y, z], length 1) goes before a wall or the ground, as the
  // game's fire() works it out (shots pass grilles and glass), up to 300 m: { t, graze }. graze: the shot
  // only skims what stopped it (under GRAZE): there, the centimetre the file rounds to can move where it
  // stops by a metre, so the server doesn't hold a hit beyond it against the shooter.
  shotRange(from, dir) {
    _a.set(from[0], from[1], from[2]); _d.set(dir[0], dir[1], dir[2]);
    let t = this.solids.ray(_a, _d, 300, 'shot'), dot = t < Infinity ? Math.abs(_d.dot(this.solids.lastNormal)) : 1, id = t < Infinity ? this.solids.lastId : -1;
    if (dir[1] < -1e-3 && -from[1] / dir[1] < t) { t = -from[1] / dir[1]; dot = -dir[1]; id = -1; }
    return { t, graze: dot < GRAZE, id }; // (id: the triangle it stopped at, -1 the field)
  }

  // Is the straight line from a to b free of the faces `mode` meets (Solids.ray: 'body', 'wall', 'shot')?
  clear(a, b, mode) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return true;
    _a.set(a[0], a[1], a[2]); _d.set(dx / len, dy / len, dz / len);
    return this.solids.ray(_a, _d, len, mode) >= len;
  }

  // How far along dir ([x, y, z], length 1) from `from` the first solid face is (any: grilles and glass too, as
  // the grappling hook bites them), up to max; Infinity if none.
  firstHit(from, dir, max) {
    _a.set(from[0], from[1], from[2]); _d.set(dir[0], dir[1], dir[2]);
    return this.solids.ray(_a, _d, max);
  }

  // The floor under (x, z): the highest at most a step above y (0, the field, if none), as the game's.
  ground(x, z, y) { return this.solids.ground(x, z, y); }

  // Within r of a climb's way up (where a climber is off the ground and goes up and over edges)?
  nearPath(p, r = 1.5) {
    for (const path of this.paths) {
      for (let i = 0; i < path.length; i++) {
        const a = path[i], b = path[Math.min(i + 1, path.length - 1)];
        if (segDist(p, a, b) < r) return true;
      }
    }
    return false;
  }
}

// Distance from point p to the segment a-b (3D).
function segDist(p, a, b) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const l2 = abx * abx + aby * aby + abz * abz;
  let u = l2 > 0 ? ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby + (p[2] - a[2]) * abz) / l2 : 0;
  u = Math.max(0, Math.min(1, u));
  return Math.hypot(p[0] - a[0] - abx * u, p[1] - a[1] - aby * u, p[2] - a[2] - abz * u);
}
