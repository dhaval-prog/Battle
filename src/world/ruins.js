// The ruined houses on the field ("destroyed buildings" by gelmi, CC BY 4.0; built by
// tools/map.mjs): 22 houses spread over about 150 x 150 m with open ground between them, the
// same layout every time. They are solid: a simplified copy of each house (ruins-col.glb) goes
// into one collision mesh with a BVH, used to keep the player out of walls and on the floors,
// and to stop shots, the aim line, the camera and grenades.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import STAIRS from './stairs.json'; // found by tools/stairs.mjs
import { makeBuildings, doorMaterials } from './buildings.js';
import { Doors } from './doors.js';
import { placeClutter, clutterMaterials } from './clutter.js';

const AREA = 75; // houses stand within ±75 m of the middle
const CLEAR = 14; // nothing within 14 m of the start (the player starts in the open)
const GAP = 6; // at least 6 m of open ground between two houses
const SEED = 7;

// Standing on things: steps up to 0.45 m are walked up (base slabs, rubble, a stair); a floor up
// to 0.4 m lower is walked down onto; further down, the player falls.
export const STEP_UP = 0.45, STEP_DOWN = 0.4;

const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const _ray = new THREE.Ray(), _v = new THREE.Vector3(), _box = new THREE.Box3();
const _seg = new THREE.Line3(), _tp = new THREE.Vector3(), _cp = new THREE.Vector3(), _n = new THREE.Vector3();

const _m = new THREE.Matrix4();
// Just the positions of a geometry, as floats (the file stores them as small whole numbers),
// moved by the matrix m.
function worldPositions(geo, m) {
  const src = geo.attributes.position, n = src.count, a = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) v.fromBufferAttribute(src, i).applyMatrix4(m).toArray(a, i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  if (geo.index) g.setIndex(Array.from(geo.index.array));
  return g;
}

// Concrete for the stairs: grey with a little grain and stains.
let concreteTex = null;
function concrete() {
  if (concreteTex) return concreteTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#8d8a84';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1600; i++) {
    const v = 110 + Math.random() * 60;
    g.fillStyle = `rgba(${v},${v - 3},${v - 8},${0.25 + Math.random() * 0.3})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  for (let i = 0; i < 6; i++) {
    g.fillStyle = 'rgba(60,55,48,0.12)';
    g.beginPath();
    g.arc(Math.random() * 128, Math.random() * 128, 6 + Math.random() * 18, 0, Math.PI * 2);
    g.fill();
  }
  concreteTex = new THREE.CanvasTexture(c);
  concreteTex.colorSpace = THREE.SRGBColorSpace;
  concreteTex.wrapS = concreteTex.wrapT = THREE.RepeatWrapping;
  return concreteTex;
}
const STAIR_DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
// The stairs of one house (its own frame): solid concrete steps, and a pipe handrail along the
// side away from the house. Returns { solid, rail } geometries (or null).
function stairGeometry(flights, houseSize) {
  const solid = [], rail = [];
  for (const f of flights) {
    if (f.ladder) continue;
    const [dx, dz] = STAIR_DIRS[f.dir];
    for (let i = 0; i < f.steps; i++) {
      const a = (i + 0.5) * f.run, top = f.y0 + (f.rise ? (i + 1) * f.rise : 0) + (f.rise ? 0 : 0.0001);
      const h = Math.max(0.05, top);
      const box = new THREE.BoxGeometry(dx ? f.run : f.width, h, dz ? f.run : f.width);
      // World-sized texture: 1 repeat per metre.
      const uv = box.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (dx ? f.run : f.width), uv.getY(k) * h);
      box.translate(f.x + dx * a, h / 2, f.z + dz * a);
      solid.push(box);
    }
    if (f.landing) continue;
    // Handrail on the side further from the middle of the house, 0.9 m above the steps.
    const sx = dz, sz = dx; // a side of the flight
    const len = f.steps * f.run;
    const midX = f.x + dx * len / 2, midZ = f.z + dz * len / 2;
    const sgn = (midX + sx * 0.5) ** 2 + (midZ + sz * 0.5) ** 2 > (midX - sx * 0.5) ** 2 + (midZ - sz * 0.5) ** 2 ? 1 : -1;
    const ox = sx * sgn * (f.width / 2 - 0.04), oz = sz * sgn * (f.width / 2 - 0.04);
    const p0 = new THREE.Vector3(f.x + ox, f.y0 + 0.9, f.z + oz);
    const p1 = new THREE.Vector3(f.x + dx * len + ox, f.y0 + f.steps * f.rise + 0.9, f.z + dz * len + oz);
    const pipe = (a, b, r) => {
      const d = b.clone().sub(a), l = d.length();
      const c = new THREE.CylinderGeometry(r, r, l, 6);
      c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
      c.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      for (const k of Object.keys(c.attributes)) if (k !== 'position' && k !== 'normal') c.deleteAttribute(k);
      rail.push(c);
    };
    pipe(p0, p1, 0.022);
    for (let i = 0; i <= f.steps; i += 4) {
      const t = Math.min(i, f.steps) / f.steps;
      const top = p0.clone().lerp(p1, t);
      pipe(top.clone().setY(top.y - 0.9), top, 0.016);
    }
  }
  if (!solid.length) return null;
  return { solid: mergeGeometries(solid), rail: rail.length ? mergeGeometries(rail) : null };
}

// A steel ladder against a wall (its own frame): two rails 0.45 m apart, 4 cm off the wall,
// rungs every 30 cm, running 1 m above the top so there is something to hold stepping off.
export const RUNG = 0.3;
function ladderGeometry(l) {
  const [dx, dz] = STAIR_DIRS[l.dir], px = dz, pz = dx;
  const top = l.y1 + l.over + 1.0, h = top - l.y0, parts = [];
  const bx = l.x - dx * 0.07, bz = l.z - dz * 0.07; // the rails' line, off the wall
  for (const s of [-0.225, 0.225]) {
    const r = new THREE.BoxGeometry(0.05, h, 0.05);
    r.translate(bx + px * s, l.y0 + h / 2, bz + pz * s);
    parts.push(r);
  }
  for (let y = l.y0 + RUNG; y < top - 0.05; y += RUNG) {
    const r = new THREE.CylinderGeometry(0.016, 0.016, 0.45, 6);
    r.rotateZ(Math.PI / 2);
    if (dx) r.rotateY(Math.PI / 2);
    r.translate(bx, y, bz);
    parts.push(r);
  }
  // Two brackets fixing the top to the wall.
  for (const s of [-0.225, 0.225]) {
    const k = new THREE.BoxGeometry(dx ? 0.1 : 0.04, 0.04, dz ? 0.1 : 0.04);
    k.translate(l.x - dx * 0.03 + px * s, l.y1 + l.over - 0.2, l.z - dz * 0.03 + pz * s);
    parts.push(k);
  }
  for (const g of parts) for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Where each house stands: { x, z, yaw }, biggest houses placed first, each turned a quarter turn
// at random (and a little off square).
function layout(sizes) {
  const rand = rng(SEED), placed = [];
  const order = sizes.map((s, i) => [i, Math.hypot(s[0], s[2]) / 2]).sort((a, b) => b[1] - a[1]);
  const out = [];
  for (const [i, r] of order) {
    let best = null;
    for (let tries = 0; tries < 2000 && !best; tries++) {
      const x = (rand() * 2 - 1) * (AREA - r), z = (rand() * 2 - 1) * (AREA - r);
      if (Math.hypot(x, z) < CLEAR + r) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r + GAP)) continue;
      best = { x, z, r };
    }
    if (!best) continue; // no room left (does not happen with these sizes)
    placed.push(best);
    out[i] = { x: best.x, z: best.z, yaw: Math.floor(rand() * 4) * (Math.PI / 2) + (rand() - 0.5) * 0.3 };
  }
  return out;
}

export class Ruins {
  // visual: the ruins.glb (or ruins-hd.glb) scene; collision: the ruins-col.glb scene (or null).
  constructor(scene, visual, collision) {
    this.group = new THREE.Group();
    this.group.name = 'ruins';
    const houses = visual.children.filter((n) => n.isMesh || n.isGroup);
    // The intact buildings stand among the ruins, placed by the same layout.
    const buildings = makeBuildings();
    const sizes = houses.map((h) => h.userData.size ?? [8, 8, 8]).concat(buildings.map((b) => b.size));
    this.places = layout(sizes);
    this.doors = new Doors();
    const geos = [];
    this.ladders = []; // { foot (at the wall, on the ground), dir (into the wall), y0, top (floor), over (parapet) }
    const stairMat = new THREE.MeshStandardMaterial({ map: concrete(), roughness: 0.95, metalness: 0 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 0.6, metalness: 0.6 });
    const addLadder = (holder, l) => {
      const mesh = new THREE.Mesh(ladderGeometry(l), railMat);
      mesh.castShadow = true;
      holder.add(mesh);
      const [dx, dz] = STAIR_DIRS[l.dir];
      const foot = new THREE.Vector3(l.x, l.y0, l.z).applyMatrix4(holder.matrixWorld);
      const dir = new THREE.Vector3(dx, 0, dz).transformDirection(holder.matrixWorld).setY(0).normalize();
      this.ladders.push({ foot, dir, y0: l.y0, top: l.y1, over: l.over });
    };
    const thin = []; // plaster partitions, which bullets go through
    buildings.forEach((b, j) => {
      const at = this.places[houses.length + j];
      if (!at) return;
      const holder = new THREE.Group();
      holder.name = b.name;
      holder.position.set(at.x, 0, at.z);
      holder.rotation.set(0, at.yaw, 0);
      holder.add(...b.meshes);
      this.group.add(holder);
      holder.updateMatrixWorld(true);
      geos.push(worldPositions(b.solid, holder.matrixWorld));
      if (b.thin) thin.push(worldPositions(b.thin, holder.matrixWorld));
      for (const d of b.doors) this.doors.add(holder, d, doorMaterials());
      for (const l of b.ladders) addLadder(holder, l);
    });
    houses.forEach((h, i) => {
      const at = this.places[i];
      if (!at) return;
      // A holder at the house's place: the house node keeps its own transform (the compressed
      // file stores its offset and scale there).
      const holder = new THREE.Group();
      holder.name = h.name;
      holder.position.set(at.x, 0, at.z);
      holder.rotation.set(0, at.yaw, 0);
      holder.add(h);
      h.traverse((o) => {
        if (!o.isMesh) return;
        if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
        o.castShadow = o.receiveShadow = true;
        const m = o.material;
        m.metalness = 0; // concrete and plaster
        m.roughness = 0.95;
      });
      this.group.add(holder);
      holder.updateMatrixWorld(true);
      // The same house's collision copy, put in the same place, in world space.
      const c = collision?.getObjectByName(h.name);
      const src = c?.isMesh ? c : c?.getObjectByProperty('isMesh', true);
      const from = src ?? (h.isMesh ? h : h.getObjectByProperty('isMesh', true));
      from.updateWorldMatrix(true, false);
      _m.copy(from.matrixWorld);
      if (src) _m.premultiply(holder.matrixWorld); // the collision scene isn't in the world
      geos.push(worldPositions(from.geometry, _m));
      // Its stairs (and entry steps), solid too.
      const st = STAIRS[h.name]?.some((f) => !f.ladder) ? stairGeometry(STAIRS[h.name], sizes[i]) : null;
      // Ladders: not solid (you climb them), listed in world space for the player.
      for (const l of STAIRS[h.name]?.filter((f) => f.ladder) ?? []) addLadder(holder, l);
      if (st) {
        const steps = new THREE.Mesh(st.solid, stairMat);
        steps.castShadow = steps.receiveShadow = true;
        holder.add(steps);
        if (st.rail) holder.add(new THREE.Mesh(st.rail, railMat));
        holder.updateMatrixWorld(true);
        geos.push(worldPositions(st.solid, holder.matrixWorld));
      }
    });
    scene.add(this.group);
    this.group.updateMatrixWorld(true);
    this.footprints = this.places.map((p, i) => p && { x: p.x, z: p.z, r: Math.hypot(sizes[i][0], sizes[i][2]) / 2 }).filter(Boolean);
    const merge = (list) => mergeGeometries(list.some((g) => !g.index) ? list.map((g) => (g.index ? g.toNonIndexed() : g)) : list, false);
    // Cover on the field, where it is clear of the houses, ladders, doors and the start.
    const houseBvh = new MeshBVH(merge(geos));
    const taken = [];
    const free = (box, x, z) => {
      if (Math.hypot(x, z) < CLEAR || houseBvh.intersectsBox(box, new THREE.Matrix4())) return false;
      if (this.ladders.some((l) => Math.hypot(l.foot.x - x, l.foot.z - z) < 2.5)) return false;
      if (this.doors.list.some((d) => Math.hypot(d.hinge.x - x, d.hinge.z - z) < 3)) return false;
      if (taken.some((b) => b.intersectsBox(box))) return false;
      taken.push(box);
      return true;
    };
    const clutter = placeClutter(rng(SEED + 1), this.footprints, AREA - 5, free);
    const cmats = clutterMaterials(doorMaterials().crate);
    for (const [kind, g] of Object.entries(clutter)) {
      const m = new THREE.Mesh(g, cmats[kind]);
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
      const c = new THREE.BufferGeometry();
      c.setAttribute('position', g.attributes.position);
      geos.push(c);
    }
    // One collision mesh for everything.
    this.geometry = merge(geos);
    this.geometry.computeBoundingBox();
    this.bvh = new MeshBVH(this.geometry);
    this.thinBvh = thin.length ? new MeshBVH(merge(thin)) : null;
    this.mesh = new THREE.Mesh(this.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  }

  // The first wall or floor along a ray (dir normalised), within `far` metres:
  // { point, normal, distance } (normal facing the ray), or null.
  raycast(origin, dir, far = Infinity) {
    _ray.set(origin, dir);
    const hit = this.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, far);
    const door = this.doors.list.length ? this.doors.raycast(origin, dir, hit ? hit.distance : far) : null;
    if (door) return { ...door, thin: true }; // wood: a bullet goes through
    if (!hit) return null;
    const normal = hit.face.normal.clone();
    if (normal.dot(dir) > 0) normal.negate();
    // A plaster partition (not the outer walls, not the concrete ruins)?
    const thin = !!this.thinBvh?.raycastFirst(_ray, THREE.DoubleSide, Math.max(0, hit.distance - 0.02), hit.distance + 0.02);
    return { point: hit.point.clone(), normal, distance: hit.distance, thin };
  }

  // The top of the highest floor (or the field, 0) under (x, z) that is no higher than `top`.
  groundAt(x, z, top) {
    const hit = this.raycast(_v.set(x, top, z), DOWN, top + 1);
    return hit ? Math.max(0, hit.point.y) : 0;
  }

  // The lowest ceiling over (x, z) above `from`, or Infinity.
  ceilingAt(x, z, from) {
    const hit = this.raycast(_v.set(x, from, z), UP, 50);
    return hit ? hit.point.y : Infinity;
  }

  // Pushes an upright body (feet at `pos`, a vertical capsule of `radius`, standing `height` tall,
  // its lowest STEP_UP left out so it walks up steps) out of walls, sideways only. Floors and
  // ceilings (faces within 45° of flat) don't push. Doors push too (and with `opener`, walking
  // into a shut one opens it). Returns true if it touched a wall.
  pushOut(pos, radius, height, opener = false) {
    let touched = this.doors.pushOut(pos, radius, height, opener);
    for (let pass = 0; pass < 3; pass++) {
      _seg.start.set(pos.x, pos.y + STEP_UP + radius, pos.z);
      _seg.end.set(pos.x, pos.y + Math.max(STEP_UP + radius, height - radius), pos.z);
      _box.makeEmpty().expandByPoint(_seg.start).expandByPoint(_seg.end).expandByScalar(radius);
      let moved = false;
      this.bvh.shapecast({
        intersectsBounds: (box) => box.intersectsBox(_box),
        intersectsTriangle: (tri) => {
          tri.getNormal(_n);
          if (Math.abs(_n.y) > 0.7) return false;
          tri.closestPointToSegment(_seg, _tp, _cp);
          const d = _tp.distanceTo(_cp);
          if (d >= radius) return false;
          // Out along the ground, away from the wall.
          _v.subVectors(_cp, _tp).setY(0);
          if (_v.lengthSq() < 1e-10) _v.set(_n.x, 0, _n.z);
          if (_v.lengthSq() < 1e-10) return false;
          _v.normalize().multiplyScalar(radius - d + 1e-4);
          pos.x += _v.x; pos.z += _v.z;
          _seg.start.x += _v.x; _seg.start.z += _v.z; _seg.end.x += _v.x; _seg.end.z += _v.z;
          moved = touched = true;
          return false;
        },
      });
      if (!moved) break;
    }
    if (touched) this.doors.pushOut(pos, radius, height, false); // the wall may have pushed it into a leaf
    return touched;
  }

  // Is the line from a to b clear of walls?
  clear(a, b) {
    _v.subVectors(b, a);
    const len = _v.length();
    if (len < 1e-6) return true;
    return !this.raycast(a, _v.divideScalar(len).clone(), len);
  }
}
