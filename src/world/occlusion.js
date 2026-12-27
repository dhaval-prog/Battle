// Occlusion culling for the whole map: what's hidden behind a building, a container or a sofa, and what's too small
// on screen to matter, isn't drawn. On a phone the GPU and its driver are slow per draw call, and from the street
// most of the town's hundreds of small pieces (signs, AC units, crates, pipes, the watercolour dressing, the
// furniture inside the buildings) are behind something.
//
// How (a software occlusion buffer, as Intel's Masked Occlusion Culling or Umbra do it, made small):
//  1. Each frame, before the frame is drawn, the big solid shapes in front of the camera (the occluders: boxes)
//     are drawn on the CPU into a tiny depth buffer (OCC.w pixels across): each box's faces that face the camera,
//     clipped at the near plane, as triangles, keeping the nearest depth in each pixel (the distance along the view).
//  2. The buffer is made conservative: each pixel takes the farthest depth of itself and its 8 neighbours (so a
//     pixel only counts as covered if the shape covers it whole, and no sliver at an edge is lost), then a pyramid
//     of farthest depths is built (a hierarchical depth buffer, HiZ).
//  3. Each piece of the map registered here (an occludee: its box in the world) is tested: its eight corners
//     projected give a rectangle on screen and its nearest depth; if every pixel of the pyramid under that
//     rectangle has something nearer than the piece, the piece is hidden. Pieces near each other are grouped in
//     cells (OCC.cell m): a cell found hidden hides all its pieces with one test.
//  4. A piece whose on-screen radius is under OCC.tinyPx[quality] pixels isn't drawn either (its outline already
//     under OCC.outlinePx), with a margin to come back (no flicker at the edge).
// The answer is used the same frame (no read-back, no frame of lag), so nothing pops in late.
//
// What's an occluder (solid, and only while it can't be seen through):
//  - a kit building's walls, from its foot to under its parapet (shrunk a little), only while its insides aren't
//    drawn (world/kit/building.js: past KIT_LOD.inside m, its windows show the painted rooms, solid) and the
//    camera isn't in it;
//  - a closed container;
//  - the sofas' and the TV unit's solid collision boxes, each only while that piece isn't faded (the furniture
//    between the camera and the player fades: main.js makeFades), no blast hole is near it and the camera isn't
//    in it (the left sofa and the TV unit have rooms inside).
//
// How a piece is hidden: its layers (not .visible, which other code sets for its own reasons: the kit buildings'
// insides by distance, pieces that break). Hidden behind something: layer OCC_LAYER only, which the lights'
// shadow cameras still see (it still casts its shadow onto what is seen). Too small: TINY_LAYER, which nothing
// draws. The raycasts still find both (patchRaycaster). Put back as it was whenever it's seen again.
//
//   const occ = new Occlusion({ quality });
//   occ.addOccluder({ box, active: () => bool, name })   (a box in the world; active: whether it counts now)
//   occ.addOccludees(root, { skip })                     (every plain mesh under root)
//   occ.finish(scene)                                    then each frame, before drawing: occ.update(camera, renderer)
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const OCC_LAYER = 29; // hidden behind something: still casts its shadow
export const TINY_LAYER = 28; // too small to see: not drawn at all

export const OCC = {
  w: 128, h: 64, // the depth buffer (h follows the view's shape: OCC.w across, between hMin and hMax down)
  hMin: 40, hMax: 128,
  cell: 10, // m: pieces grouped in cells this wide (tested as one first)
  maxR: 40, // m: a piece bigger than this isn't managed (it spans the town: never all behind one thing)
  pad: 0.08, // m: each piece's box grown by this (a frame's movement)
  shrink: 0.35, // m: each building's occluder box shrunk by this on every side (its walls' relief, the outlines)
  parapet: 1.3, // m: taken off a building's top (its parapet breaks; the terrace stands on what's under)
  minSide: 0.6, // m: an occluder thinner than this (after shrinking) isn't used
  // pixels (on the drawing buffer's height): under this radius on screen a piece isn't drawn; an outline sooner
  tinyPx: { high: 0.9, medium: 1.4, low: 2.0, verylow: 2.8 },
  outlinePx: { high: 4, medium: 6, low: 8, verylow: 10 },
  back: 1.3, // a piece hidden for being small comes back at this many times the size (no flicker)
};

const INF = 1e9;

// three's raycasts only see objects on the raycaster's layers: these put the culled layers on it too, so a shot,
// a pick or a ground test still finds a piece that isn't being drawn.
let patched = false;
export function patchRaycaster() {
  if (patched) return; patched = true;
  const R = THREE.Raycaster.prototype, one = R.intersectObject, many = R.intersectObjects;
  R.intersectObject = function (o, rec, out) { this.layers.enable(OCC_LAYER); this.layers.enable(TINY_LAYER); return one.call(this, o, rec, out); };
  R.intersectObjects = function (o, rec, out) { this.layers.enable(OCC_LAYER); this.layers.enable(TINY_LAYER); return many.call(this, o, rec, out); };
}

// A box's 8 corners into a flat array (x, y, z each)
function corners(b, out) {
  let k = 0;
  for (let i = 0; i < 8; i++) { out[k++] = i & 1 ? b.max.x : b.min.x; out[k++] = i & 2 ? b.max.y : b.min.y; out[k++] = i & 4 ? b.max.z : b.min.z; }
  return out;
}
// a box's faces: corner indices, each in order round it (which way round doesn't matter: each face is tested for
// facing the camera by where it is from the box's middle)
const FACES = [[0, 2, 6, 4], [1, 5, 7, 3], [0, 4, 5, 1], [2, 3, 7, 6], [0, 1, 3, 2], [4, 6, 7, 5]];

// a mask as its owner set it (never this culler's own layers: those are put back to layer 0)
const own = (m) => (m & ~((1 << OCC_LAYER) | (1 << TINY_LAYER))) || 1;

export class Occlusion {
  constructor({ quality = 'high' } = {}) {
    this.quality = quality;
    this.occluders = []; this.items = []; this.cells = []; this.batched = []; this._has = new Set();
    this.stats = { managed: 0, occluders: 0, active: 0, tested: 0, behind: 0, tiny: 0, outlines: 0, cellsBehind: 0, ms: 0, msAvg: 0 };
    this.enabled = true; this.tiny = true; this.batching = true; // (tiny: the small pieces left out too; batching: the batches drawn, else every piece itself)
    this._resize(OCC.w, OCC.h);
    this._c = new Float32Array(24); this._v = new Float32Array(24);
    this._fr = new THREE.Frustum(); this._pm = new THREE.Matrix4(); this._s = new THREE.Sphere(); this._cam = new THREE.Vector3();
    this._poly = Array.from({ length: 8 }, () => new Float32Array(3)); this._clip = Array.from({ length: 8 }, () => new Float32Array(3));
  }

  _resize(w, h) {
    this.W = w; this.H = h;
    this.depth = new Float32Array(w * h);
    this.cons = new Float32Array(w * h);
    // the pyramid: level 0 is the conservative buffer, each next level half the size, each texel the farthest of 4
    this.levels = [{ w, h, d: this.cons }];
    for (let lw = w, lh = h; lw > 1 || lh > 1;) { lw = Math.max(1, Math.ceil(lw / 2)); lh = Math.max(1, Math.ceil(lh / 2)); this.levels.push({ w: lw, h: lh, d: new Float32Array(lw * lh) }); }
  }

  // box: a THREE.Box3 in the world, or matrix + size: a box turned and placed (its own x, y, z sizes, centred on
  // the matrix's origin); active(camPos): whether it counts this frame (default always)
  addOccluder({ box = null, matrix = null, size = null, active = null, name = '' }) {
    let c;
    if (box) {
      const s = box.getSize(new THREE.Vector3());
      if (box.isEmpty() || Math.min(s.x, s.y, s.z) < OCC.minSide) return null;
      c = corners(box, new Float32Array(24));
    } else {
      if (Math.min(size.x, size.y, size.z) < OCC.minSide) return null;
      c = corners(new THREE.Box3(size.clone().multiplyScalar(-0.5), size.clone().multiplyScalar(0.5)), new Float32Array(24));
      const v = new THREE.Vector3();
      for (let i = 0; i < 8; i++) { v.fromArray(c, i * 3).applyMatrix4(matrix); v.toArray(c, i * 3); }
    }
    const b = new THREE.Box3();
    for (let i = 0; i < 8; i++) b.expandByPoint(new THREE.Vector3().fromArray(c, i * 3));
    const o = { box: b, active, name, c, turned: !box };
    this.occluders.push(o);
    return o;
  }

  // Every plain mesh (and line) under root, drawn and culled by three, gets managed: not skinned, not instanced (the
  // forest's copies are culled on the GPU: world/cull.js), not points or sprites (particles), not culled already
  // by other code (frustumCulled false), not spanning the map. Its outline (world/look.js outlineShell) follows it.
  addOccludees(root, { skip = null } = {}) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!(o.isMesh || o.isLine) || o.isSkinnedMesh || o.isInstancedMesh || o.userData.outline) return;
      if (!o.frustumCulled || o.userData.noOcc || o.userData.batch || this._has.has(o) || skip?.(o)) return;
      const g = o.geometry; if (!g?.attributes?.position) return;
      if (!g.boundingBox) g.computeBoundingBox();
      if (g.boundingBox.isEmpty()) return;
      const box = g.boundingBox.clone().applyMatrix4(o.matrixWorld);
      const size = box.getSize(new THREE.Vector3()).length() / 2;
      if (size > OCC.maxR) return;
      const outline = o.children.find((c) => c.userData.outline) ?? null;
      this._has.add(o);
      this.items.push({ o, outline, box: box.expandByScalar(OCC.pad), r: size, m: Float64Array.from(o.matrixWorld.elements), mask: own(o.layers.mask), oMask: outline ? own(outline.layers.mask) : 0, state: 0, tiny: false, oTiny: false, cell: null });
    });
  }

  // Static batching: the plain meshes under root (and their outlines) baked into one mesh per material, per cell
  // (OCC.cell m), so a street of a few hundred small pieces is drawn in a few dozen calls. Each piece stays where it
  // was (its raycasts, its logic), only not drawn itself (TINY_LAYER): its batch draws it. The moment anything moves
  // it, hides it or gives it another material (a crate kicked, a sign falling, an AC unit tipping, a fan turning), its
  // triangles in the batch are folded away and it's drawn on its own again (managed like any other piece); put
  // back as it was (a new match), it goes back into its batch. Not for what's see-through, multi-material, skinned
  // or instanced, or scaled (its outline's width is set for its own scale).
  batch(root, { skip = null } = {}) {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), S = OCC.cell, groups = new Map(), _s = new THREE.Vector3();
    const sig = (g) => Object.keys(g.attributes).sort().map((k) => { const a = g.attributes[k]; return `${k}${a.itemSize}${a.array.constructor.name}${a.normalized ? 'n' : ''}`; }).join(',');
    const matOk = (m) => m && m.visible && !m.transparent;
    const ok = (o) => {
      if (!(o.isMesh) || o.isSkinnedMesh || o.isInstancedMesh || !o.visible || !o.frustumCulled || o.userData.noOcc || o.userData.noBatch || skip?.(o)) return false;
      const g = o.geometry;
      if (!g?.attributes?.position || g.morphAttributes?.position || o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
      // (more than one material: each of its parts batched with its own material's, if none is see-through)
      if (Array.isArray(o.material) ? !g.groups.length || g.groups.some((gr) => !matOk(o.material[gr.materialIndex])) : !matOk(o.material)) return false;
      _s.setFromMatrixScale(o.matrixWorld);
      if (o.userData.outline && (Math.abs(_s.x - 1) > 0.02 || Math.abs(_s.y - 1) > 0.02 || Math.abs(_s.z - 1) > 0.02)) return false;
      return true;
    };
    const chainVisible = (o) => { for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return false; return true; };
    const found = [];
    root.traverse((o) => {
      if (!o.isMesh || o.userData.outline || !ok(o) || !chainVisible(o)) return;
      const shell = o.children.find((c) => c.userData.outline) ?? null;
      if (shell && !ok(shell)) return; // (its outline drawn its own way: both left as they are)
      found.push(o); if (shell) found.push(shell);
    });
    const recs = new Map();
    for (const o of found) {
      const g = o.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      const box = g.boundingBox.clone().applyMatrix4(o.matrixWorld), c = box.getCenter(new THREE.Vector3());
      const r = box.getSize(new THREE.Vector3()).length() / 2;
      if (r > OCC.maxR || box.isEmpty()) continue;
      const cell = `${Math.floor(c.x / S)},${Math.floor(c.z / S)}`, base = `|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${o.userData.noAO ? 1 : 0}|${o.renderOrder}|${sig(g)}`;
      const parts = Array.isArray(o.material) ? g.groups.map((gr) => ({ mat: o.material[gr.materialIndex], gr })) : [{ mat: o.material, gr: null }];
      for (const pt of parts) {
        const key = `${cell}|${pt.mat.uuid}${base}`;
        (groups.get(key) ?? groups.set(key, []).get(key)).push({ o, box, r, gr: pt.gr, mat: pt.mat });
      }
    }
    const m4 = new THREE.Matrix4();
    for (const [key, list] of groups) {
      if (list.length < 2) continue; // (one piece: no batch to be had)
      const geos = [], ranges = [];
      let at = 0;
      for (const { o, gr } of list) {
        let g = o.geometry.clone();
        for (const k of Object.keys(g.morphAttributes)) delete g.morphAttributes[k];
        g.clearGroups();
        if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
        if (gr) { const I = g.index.array, end = Math.min(I.length, gr.start + gr.count); g.setIndex(Array.from(I.subarray(gr.start, end))); } // (only its part)
        g.applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld));
        if (o.matrixWorld.determinant() < 0) { const I = g.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } } // (mirrored: its faces turned back the right way)
        ranges.push([at, at + g.index.count]); at += g.index.count;
        geos.push(g);
      }
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere(); merged.computeBoundingBox();
      const o0 = list[0].o, proxy = new THREE.Mesh(merged, list[0].mat);
      proxy.name = `batch_${root.name}_${key.split('|')[0]}`;
      proxy.castShadow = o0.castShadow; proxy.receiveShadow = o0.receiveShadow; proxy.renderOrder = o0.renderOrder;
      proxy.userData = { batch: true, ghost: true, noAO: !!o0.userData.noAO, outline: !!o0.userData.outline };
      proxy.raycast = () => {}; // (its pieces are what's hit)
      root.add(proxy); proxy.updateMatrixWorld(true);
      const pb = merged.boundingBox.clone().applyMatrix4(proxy.matrixWorld);
      this.items.push({ o: proxy, outline: null, box: pb.expandByScalar(OCC.pad), r: pb.getSize(new THREE.Vector3()).length() / 2, m: Float64Array.from(proxy.matrixWorld.elements), mask: proxy.layers.mask, oMask: 0, state: 0, tiny: false, oTiny: false, cell: null, proxy: true });
      list.forEach(({ o, box, r }, i) => {
        let rec = recs.get(o);
        if (!rec) {
          const it = { o, outline: null, box: box.clone().expandByScalar(OCC.pad), r, m: Float64Array.from(o.matrixWorld.elements), mask: o.layers.mask, oMask: 0, state: 0, tiny: false, oTiny: false, cell: null };
          rec = { o, root, parts: [], snap: Float64Array.from(o.matrixWorld.elements), mat: o.material, mats: Array.isArray(o.material) ? o.material.slice() : null, in: true, it };
          it.batched = rec; this._has.add(o); recs.set(o, rec);
          this.items.push(it); this.batched.push(rec);
        }
        rec.parts.push({ geo: merged, range: ranges[i], keep: null });
      });
    }
    // (a piece of many materials with only some of its parts batched: drawn its own way after all)
    const drop = (rec) => { rec.in = true; this._fold(rec, false); this._has.delete(rec.o); this.items.splice(this.items.indexOf(rec.it), 1); this.batched.splice(this.batched.indexOf(rec), 1); recs.delete(rec.o); };
    for (const rec of [...recs.values()]) if (rec.mats && rec.parts.length < rec.o.geometry.groups.length) drop(rec);
    // (a piece and its outline: batched together or not at all, else the one culled on its own would be
    // drawn without the other, or its outline's layers set by two owners)
    for (let changed = true; changed;) {
      changed = false;
      for (const rec of [...recs.values()]) {
        const o = rec.o, mate = o.userData.outline ? o.parent : o.children.find((c) => c.userData.outline);
        if (mate && !recs.has(mate)) { drop(rec); changed = true; }
      }
    }
    for (const rec of recs.values()) if (this.batched.includes(rec)) rec.o.layers.mask = 1 << TINY_LAYER;
  }

  // a batched piece's triangles folded away in its batches (out) or put back (in)
  _fold(rec, back) {
    for (const p of rec.parts) {
      const I = p.geo.index, [a, z] = p.range;
      if (back) { I.array.set(p.keep, a); p.keep = null; } else { p.keep = I.array.slice(a, z); I.array.fill(I.array[a], a, z); }
      I.addUpdateRange(a, z - a); I.needsUpdate = true;
    }
  }

  // each batched piece: still as it was? (else out of its batch, drawn on its own; back in when it's as it was again)
  _syncBatches() {
    if (this._batchWas !== this.batching) { this._batchWas = this.batching; for (const it of this.items) if (it.proxy) it.o.visible = this.batching; }
    for (const b of this.batched) {
      const o = b.o, e = o.matrixWorld.elements, s = b.snap;
      let same = this.batching && o.material === b.mat;
      if (same && b.mats) for (let i = 0; i < b.mats.length; i++) if (o.material[i] !== b.mats[i]) { same = false; break; }
      if (same) for (let i = 0; i < 16; i++) if (e[i] !== s[i]) { same = false; break; }
      if (same) for (let p = o; p && p !== b.root; p = p.parent) if (!p.visible) { same = false; break; }
      if (same === b.in) continue;
      this._fold(b, same);
      if (!same) { b.in = false; o.layers.mask = b.it.mask; b.it.state = 0; b.it.m.fill(NaN); } // (out: its box worked out again where it is)
      else { b.in = true; o.layers.mask = 1 << TINY_LAYER; } // (back in)
    }
  }

  // Groups the pieces into cells and gets ready. scene: the lights' shadow cameras are told to see OCC_LAYER.
  finish(scene) {
    this.scene = scene; this._cellMap = new Map();
    for (const it of this.items) this._place(it);
    this.stats.occluders = this.occluders.length;
    this._lights();
    patchRaycaster();
    return this;
  }

  // a piece into its cell (by its box's middle); the cell grows round it
  _place(it) {
    const S = OCC.cell, c = it.box.getCenter(this._cam), key = `${Math.floor(c.x / S)},${Math.floor(c.z / S)}`;
    let cell = this._cellMap.get(key);
    if (!cell) { cell = { box: new THREE.Box3(), items: [], c: new Float32Array(24) }; this._cellMap.set(key, cell); this.cells.push(cell); }
    cell.items.push(it); cell.box.union(it.box); corners(cell.box, cell.c); it.cell = cell;
    this.stats.managed = this.items.length;
  }

  // What's added once the game is going (a match's loot boxes): its plain meshes managed too, until it leaves the scene.
  add(root, { batch = false } = {}) {
    const n = this.items.length;
    if (batch) this.batch(root);
    this.addOccludees(root);
    if (this._cellMap) for (let i = n; i < this.items.length; i++) this._place(this.items[i]);
  }

  // the pieces no longer in the scene let go (each second)
  _prune() {
    const gone = (it) => { for (let p = it.o; p; p = p.parent) if (p === this.scene) return false; return true; };
    if (!this.items.some(gone)) return;
    const dead = new Set(this.items.filter(gone));
    for (const it of dead) { this._has.delete(it.o); if (it.proxy) it.o.geometry.dispose(); if (it.cell) it.cell.items = it.cell.items.filter((x) => !dead.has(x)); }
    this.items = this.items.filter((x) => !dead.has(x));
    this.batched = this.batched.filter((b) => !dead.has(b.it));
    this.stats.managed = this.items.length;
  }

  _lights() {
    this._shadowCams = [];
    this.scene?.traverse((o) => { if (o.isLight && o.shadow?.camera) { o.shadow.camera.layers.enable(OCC_LAYER); this._shadowCams.push(o.shadow.camera); } });
  }

  // Every piece drawn again (culling off, or before a picture that must have everything).
  showAll() {
    for (const it of this.items) if (!it.batched?.in) this._set(it, 0, false, false);
  }

  // Each frame, after the camera is placed and before the frame is drawn.
  update(camera, renderer) {
    if (!this.items.length) return;
    if ((this._tick = (this._tick ?? 0) + 1) % 60 === 0) { this._prune(); if (this._tick % 120 === 0) this._lights(); } // (and new lights' shadows see what's hidden)
    this._syncBatches();
    if (!this.enabled) { if (!this._off) { this.showAll(); this._off = true; } return; }
    this._off = false;
    const t0 = performance.now(), st = this.stats;
    camera.updateMatrixWorld();
    // the buffer's shape follows the view's
    const aspect = camera.aspect || 1, w = aspect >= 1 ? OCC.w : Math.round(OCC.w * Math.max(0.45, aspect)), h = THREE.MathUtils.clamp(Math.round(w / aspect), OCC.hMin, OCC.hMax);
    if (w !== this.W || h !== this.H) this._resize(w, h);
    const cam = this._cam.setFromMatrixPosition(camera.matrixWorld);
    this._view = camera.matrixWorldInverse.elements; this._proj = camera.projectionMatrix.elements; this._near = camera.near;
    this._pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this._fr.setFromProjectionMatrix(this._pm);
    // pixels per unit of (radius / distance): how big a piece is on the screen drawn
    const bufH = renderer ? renderer.getDrawingBufferSize(this._dbs ??= new THREE.Vector2()).y : 720;
    this._pxK = bufH / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / (camera.zoom || 1)) / 2);
    const tinyPx = OCC.tinyPx[this.quality] ?? OCC.tinyPx.high, outPx = OCC.outlinePx[this.quality] ?? OCC.outlinePx.high;
    // 1. the occluders into the buffer
    this.depth.fill(INF);
    let active = 0;
    for (const oc of this.occluders) {
      if (oc.active && !oc.active(cam)) continue;
      if (cam.x > oc.box.min.x - 0.3 && cam.x < oc.box.max.x + 0.3 && cam.y > oc.box.min.y - 0.3 && cam.y < oc.box.max.y + 0.3 && cam.z > oc.box.min.z - 0.3 && cam.z < oc.box.max.z + 0.3) continue; // (the camera in it)
      if (!this._fr.intersectsBox(oc.box)) continue;
      this._drawBox(oc.c); active++;
    }
    st.active = active;
    this._conservative();
    // 2. the pieces
    let tested = 0, behind = 0, tiny = 0, outl = 0, cellsBehind = 0;
    const any = active > 0;
    for (const cell of this.cells) {
      if (!this._fr.intersectsBox(cell.box)) { for (const it of cell.items) this._moved(it); continue; } // (off the view: left as it was; three culls it anyway)
      const cellHidden = any && this._hidden(cell.box, cell.c);
      if (cellHidden) cellsBehind++;
      for (const it of cell.items) {
        if (it.batched?.in) continue; // (drawn by its batch)
        const moved = this._moved(it);
        if (!this._drawable(it.o)) continue;
        if (!moved && cellHidden) { this._set(it, 1, it.tiny, it.oTiny); behind++; continue; }
        tested++;
        const r = this._decide(it, cam, any, tinyPx, outPx);
        if (r === 1) behind++; else if (r === 2) tiny++;
        if (it.oTiny && r === 0) outl++;
      }
    }
    Object.assign(st, { tested, behind, tiny, outlines: outl, cellsBehind });
    st.ms = performance.now() - t0; st.msAvg += (st.ms - st.msAvg) * 0.05;
  }

  // (whether the piece and every parent up to the scene are shown: an invisible piece isn't worth testing)
  _drawable(o) {
    for (let p = o; p; p = p.parent) { if (!p.visible) return false; if (p === this.scene) return true; }
    return false;
  }

  // has it moved since last seen? (a kicked crate, a falling sign): its box follows it
  _moved(it) {
    const e = it.o.matrixWorld.elements, m = it.m;
    let diff = false;
    for (let i = 0; i < 16; i++) if (e[i] !== m[i]) { diff = true; break; }
    if (!diff) return false;
    m.set(e);
    const g = it.o.geometry; if (!g.boundingBox) g.computeBoundingBox();
    it.box.copy(g.boundingBox).applyMatrix4(it.o.matrixWorld).expandByScalar(OCC.pad);
    if (it.cell) { it.cell.box.union(it.box); corners(it.cell.box, it.cell.c); } // (its cell grows to hold it: never hides it wrongly)
    return true;
  }

  // 0 drawn, 1 behind something, 2 too small
  _decide(it, cam, any, tinyPx, outPx) {
    const b = it.box, cx = (b.min.x + b.max.x) / 2 - cam.x, cy = (b.min.y + b.max.y) / 2 - cam.y, cz = (b.min.z + b.max.z) / 2 - cam.z;
    const d = Math.max(1e-3, Math.hypot(cx, cy, cz) - it.r), px = it.r / d * this._pxK;
    const small = this.tiny && (it.tiny ? px < tinyPx * OCC.back : px < tinyPx);
    const oSmall = this.tiny && it.outline ? (it.oTiny ? px < outPx * OCC.back : px < outPx) : false;
    if (small) { this._set(it, 2, true, true); return 2; }
    if (any && this._hidden(b, corners(b, this._c))) { this._set(it, 1, false, oSmall); return 1; }
    this._set(it, 0, false, oSmall);
    return 0;
  }

  // state: 0 drawn, 1 behind (casts its shadow still), 2 too small; oTiny: its outline too small
  _set(it, state, tiny, oTiny) {
    it.tiny = tiny; it.oTiny = oTiny;
    const mask = state === 0 ? it.mask : state === 1 ? 1 << OCC_LAYER : 1 << TINY_LAYER;
    if (it.o.layers.mask !== mask) {
      if (state === 0 && it.state === 0 && it.o.layers.mask !== it.mask && !(it.o.layers.mask & ((1 << OCC_LAYER) | (1 << TINY_LAYER)))) it.mask = it.o.layers.mask; // (someone else changed it while drawn: keep theirs)
      it.o.layers.mask = mask;
    }
    if (it.outline) {
      const om = state === 0 && !oTiny ? it.oMask : 1 << TINY_LAYER;
      if (it.outline.layers.mask !== om) it.outline.layers.mask = om;
    }
    it.state = state;
  }

  // ---- the software depth buffer ----

  // a point (world) into view space: [x, y, z(depth, positive ahead)]
  _toView(x, y, z, out, k) {
    const e = this._view;
    out[k] = e[0] * x + e[4] * y + e[8] * z + e[12];
    out[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    out[k + 2] = -(e[2] * x + e[6] * y + e[10] * z + e[14]);
  }

  _drawBox(c) {
    const v = this._v;
    let mx = 0, my = 0, mz = 0;
    for (let i = 0; i < 8; i++) { this._toView(c[i * 3], c[i * 3 + 1], c[i * 3 + 2], v, i * 3); mx += v[i * 3] / 8; my += v[i * 3 + 1] / 8; mz += v[i * 3 + 2] / 8; }
    for (const f of FACES) {
      // facing the camera (at the view's origin): the face's middle, out from the box's middle, away from the camera's side
      const a = f[0] * 3, b = f[1] * 3, cc = f[2] * 3, d = f[3] * 3;
      const fx = (v[a] + v[b] + v[cc] + v[d]) / 4, fy = (v[a + 1] + v[b + 1] + v[cc + 1] + v[d + 1]) / 4, fz = (v[a + 2] + v[b + 2] + v[cc + 2] + v[d + 2]) / 4;
      if ((fx - mx) * fx + (fy - my) * fy + (fz - mz) * fz >= 0) continue;
      const P = this._poly;
      for (let k = 0; k < 4; k++) { const i = f[k] * 3; P[k][0] = v[i]; P[k][1] = v[i + 1]; P[k][2] = v[i + 2]; }
      this._drawPoly(P, 4);
    }
  }

  // a convex polygon in view space: clipped at the near plane, projected, drawn as a fan
  _drawPoly(P, n) {
    const near = this._near, C = this._clip;
    let m = 0;
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n], ain = a[2] >= near, bin = b[2] >= near;
      if (ain) { C[m][0] = a[0]; C[m][1] = a[1]; C[m][2] = a[2]; m++; }
      if (ain !== bin) { const t = (near - a[2]) / (b[2] - a[2]); C[m][0] = a[0] + (b[0] - a[0]) * t; C[m][1] = a[1] + (b[1] - a[1]) * t; C[m][2] = near; m++; }
    }
    if (m < 3) return;
    const p = this._proj, W = this.W, H = this.H;
    // to pixels: x, y, 1/depth
    const sx = this._sx ??= new Float32Array(8), sy = this._sy ??= new Float32Array(8), iz = this._iz ??= new Float32Array(8);
    for (let i = 0; i < m; i++) {
      const x = C[i][0], y = C[i][1], z = C[i][2]; // (view: -z ahead, here z positive)
      const cx = p[0] * x + p[4] * y + p[8] * -z + p[12], cy = p[1] * x + p[5] * y + p[9] * -z + p[13], cw = z;
      sx[i] = (cx / cw * 0.5 + 0.5) * W; sy[i] = (cy / cw * 0.5 + 0.5) * H; iz[i] = 1 / z;
    }
    for (let i = 1; i < m - 1; i++) this._tri(sx[0], sy[0], iz[0], sx[i], sy[i], iz[i], sx[i + 1], sy[i + 1], iz[i + 1]);
  }

  // one triangle: pixel centres inside it get its depth (1/depth interpolated across the screen: right in perspective)
  _tri(x0, y0, z0, x1, y1, z1, x2, y2, z2) {
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 1e-9) return;
    const W = this.W, H = this.H, D = this.depth;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxX = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxY = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
    if (minX > maxX || minY > maxY) return;
    const inv = 1 / area;
    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) * inv;
        const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) * inv;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const d = 1 / (w0 * z0 + w1 * z1 + w2 * z2), k = y * W + x;
        if (d < D[k]) D[k] = d;
      }
    }
  }

  // each pixel the farthest of its 3 x 3 (a pixel only counts as covered when the shape covers round it), then the pyramid
  _conservative() {
    const W = this.W, H = this.H, D = this.depth, C = this.cons;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let m = 0;
      for (let b = y - 1; b <= y + 1; b++) for (let a = x - 1; a <= x + 1; a++) {
        const d = a < 0 || b < 0 || a >= W || b >= H ? INF : D[b * W + a];
        if (d > m) m = d;
      }
      C[y * W + x] = m;
    }
    for (let l = 1; l < this.levels.length; l++) {
      const s = this.levels[l - 1], t = this.levels[l];
      for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
        let m = 0;
        for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
          const sx = x * 2 + a, sy = y * 2 + b;
          const d = sx < s.w && sy < s.h ? s.d[sy * s.w + sx] : 0; // (past the edge: nothing there to make it farther)
          if (d > m) m = d;
        }
        t.d[y * t.w + x] = m;
      }
    }
  }

  // is the box (corners c) wholly behind what's in the buffer?
  _hidden(box, c) {
    const v = this._v, near = this._near, p = this._proj, W = this.W, H = this.H;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, zmin = Infinity;
    for (let i = 0; i < 8; i++) {
      this._toView(c[i * 3], c[i * 3 + 1], c[i * 3 + 2], v, i * 3);
      const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2];
      if (z < near) return false; // (reaches the camera's plane: seen)
      const cx = p[0] * x + p[4] * y + p[8] * -z + p[12], cy = p[1] * x + p[5] * y + p[9] * -z + p[13];
      const sx = (cx / z * 0.5 + 0.5) * W, sy = (cy / z * 0.5 + 0.5) * H;
      if (sx < minX) minX = sx; if (sx > maxX) maxX = sx; if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
      if (z < zmin) zmin = z;
    }
    if (maxX < 0 || maxY < 0 || minX >= W || minY >= H) return false; // (off the buffer: the frustum's business)
    let x0 = Math.max(0, Math.floor(minX)), x1 = Math.min(W - 1, Math.floor(maxX)), y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(H - 1, Math.floor(maxY));
    // the level where the rectangle is a few texels across
    let l = 0;
    while (l < this.levels.length - 1 && Math.max(x1 - x0, y1 - y0) > 4) { l++; x0 >>= 1; x1 >>= 1; y0 >>= 1; y1 >>= 1; }
    const L = this.levels[l];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (L.d[y * L.w + x] >= zmin) return false;
    return true;
  }

  // the buffer as a picture (for checking): near white, far dark, nothing red
  debugImage() {
    const W = this.W, H = this.H, img = new ImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = this.cons[y * W + x], k = ((H - 1 - y) * W + x) * 4;
      if (d >= INF) { img.data[k] = 120; img.data[k + 1] = 0; img.data[k + 2] = 0; }
      else { const g = Math.max(0, 255 - d * 2.2); img.data[k] = img.data[k + 1] = img.data[k + 2] = g; }
      img.data[k + 3] = 255;
    }
    return img;
  }
}
