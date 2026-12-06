// Runtime: gear fitted ahead of time (tools/convert.mjs armour-fit) is bound to the character's
// skeleton by bone name (attachFitted). The fitting itself, below, runs in the converter.
// Fits loose (unrigged) gear to a Mixamo character and rigs it to the character's skeleton,
// so it moves and bends with the body:
//   fitVest   - a plate carrier round the chest, weighted like the nearest bit of torso
//   fitGloves - a pair of gloves on the hands, each part following the nearest hand / finger bone
// Everything is done once, in the skeleton's rest pose (a T-pose), in the body's bind space
// (centimetres on the Mixamo characters). Parts of the gear that end up inside the body are
// pushed out to just above the skin.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const boneKey = (n) => n.replace(/^mixamorig\d*/, '').replace(/_\d+$/, '');

// Spatial hash for nearest-point queries (numeric cell keys; searches outwards ring by ring).
class Grid {
  constructor(pts, idx, cell) {
    this.p = pts; this.cell = cell; this.map = new Map();
    for (const i of idx) {
      const k = this._key(Math.floor(pts[i * 3] / cell), Math.floor(pts[i * 3 + 1] / cell), Math.floor(pts[i * 3 + 2] / cell));
      let a = this.map.get(k);
      if (!a) this.map.set(k, (a = []));
      a.push(i);
    }
  }
  _key(x, y, z) { return ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512); }
  // Nearest point within r (index, or -1).
  nearest(x, y, z, r) {
    const c = this.cell, N = Math.ceil(r / c), cx = Math.floor(x / c), cy = Math.floor(y / c), cz = Math.floor(z / c);
    let best = -1, bd = r * r;
    for (let ring = 0; ring <= N; ring++) {
      for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) for (let k = -ring; k <= ring; k++) {
        if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== ring) continue; // the shell only
        const a = this.map.get(this._key(cx + i, cy + j, cz + k));
        if (!a) continue;
        for (const q of a) {
          const dx = this.p[q * 3] - x, dy = this.p[q * 3 + 1] - y, dz = this.p[q * 3 + 2] - z;
          const d = dx * dx + dy * dy + dz * dz;
          if (d < bd) { bd = d; best = q; }
        }
      }
      // Anything in a further ring is at least `ring` cells away.
      if (best >= 0 && bd <= (ring * c) ** 2) break;
    }
    return best;
  }
}

// The body in its bind pose: positions, normals, main bone per vertex, bone positions by name.
function bodyData(body) {
  const g = body.geometry, n = g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), main = new Uint16Array(n);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(body.bindMatrix);
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(body.bindMatrix);
    pos.set([v.x, v.y, v.z], i * 3);
    v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(nm).normalize();
    nor.set([v.x, v.y, v.z], i * 3);
    let bw = -1;
    for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); if (w > bw) { bw = w; main[i] = si.getComponent(i, j); } }
  }
  const sk = body.skeleton, bones = {}, at = {};
  sk.bones.forEach((b, i) => {
    const k = boneKey(b.name);
    bones[k] = i;
    at[k] = new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert());
  });
  const name = sk.bones.map((b) => boneKey(b.name));
  return { n, pos, nor, main, bones, at, name, si, sw };
}

// One mesh's geometry in the gear's own space (non-indexed, so it can be split and rebuilt).
function gearGeometry(gear) {
  gear.updateMatrixWorld(true);
  const inv = gear.matrixWorld.clone().invert();
  let mesh = null;
  gear.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  if (!mesh) return null;
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
  return { geo: g, material: mesh.material };
}

// Push points that are inside (or just under) the skin out to `margin` above it.
function pushOut(P, count, D, grid, margin, reach) {
  for (let i = 0; i < count; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    const q = grid.nearest(x, y, z, reach);
    if (q < 0) continue;
    const nx = D.nor[q * 3], ny = D.nor[q * 3 + 1], nz = D.nor[q * 3 + 2];
    const d = (x - D.pos[q * 3]) * nx + (y - D.pos[q * 3 + 1]) * ny + (z - D.pos[q * 3 + 2]) * nz;
    if (d < margin) { const k = margin - d; P[i * 3] += nx * k; P[i * 3 + 1] += ny * k; P[i * 3 + 2] += nz * k; }
  }
}

// A skinned mesh on the body's skeleton from bind-space positions and skin data.
// (Non-indexed input; flip: the fit mirrored it, so the triangles' winding is turned back.)
function skinned(body, geo, P, SI, SW, material, flip = false) {
  let g = new THREE.BufferGeometry();
  const inv = body.bindMatrix.clone().invert(); // (the gear binds with its own inverse of bindMatrix)
  const v = new THREE.Vector3(), out = new Float32Array(P.length);
  for (let i = 0; i < P.length / 3; i++) { v.fromArray(P, i * 3).applyMatrix4(inv); v.toArray(out, i * 3); }
  const uv = geo.attributes.uv ? new Float32Array(geo.attributes.uv.array) : null;
  if (flip) {
    const swap = (a, size) => { for (let t = 0; t < a.length / size; t += 3) for (let j = 0; j < size; j++) { const x = a[(t + 1) * size + j]; a[(t + 1) * size + j] = a[(t + 2) * size + j]; a[(t + 2) * size + j] = x; } };
    swap(out, 3); swap(SI, 4); swap(SW, 4); if (uv) swap(uv, 2);
  }
  g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  g = mergeVertices(g, 1e-3); // shared corners again: smooth shading
  g.computeVertexNormals();
  const m = new THREE.SkinnedMesh(g, material);
  m.castShadow = true;
  m.receiveShadow = true;
  m.frustumCulled = false;
  body.parent.add(m);
  m.position.copy(body.position); m.quaternion.copy(body.quaternion); m.scale.copy(body.scale);
  m.updateMatrixWorld(true);
  m.bind(body.skeleton, body.bindMatrix);
  return m;
}

// ---- vest --------------------------------------------------------------------------------------
// Returns { mesh, backOffset }: backOffset (bind units) is how far the vest's back stands off
// the body's back at chest height (things worn over it, like a bag, move back by this much).
export function fitVest(body, gear, { wide = 1.2, deep = 1.32, margin = 0.9 } = {}) {
  const G = gearGeometry(gear);
  if (!G) return null;
  const D = bodyData(body), at = D.at;
  if (!at.Spine || !at.Spine1 || !at.Spine2 || !at.Neck) return null;
  const torsoBones = new Set(['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'LeftShoulder', 'RightShoulder'].map((k) => D.bones[k]).filter((x) => x !== undefined));
  const torso = [];
  for (let i = 0; i < D.n; i++) if (torsoBones.has(D.main[i])) torso.push(i);
  // Chest band: width and depth of the torso between the lower and upper chest.
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const i of torso) {
    const y = D.pos[i * 3 + 1];
    if (y < at.Spine1.y || y > at.Spine2.y + 8) continue;
    x0 = Math.min(x0, D.pos[i * 3]); x1 = Math.max(x1, D.pos[i * 3]);
    z0 = Math.min(z0, D.pos[i * 3 + 2]); z1 = Math.max(z1, D.pos[i * 3 + 2]);
  }
  const g = G.geo, pa = g.attributes.position, n = pa.count;
  g.computeBoundingBox();
  const bb = g.boundingBox, gs = bb.getSize(new THREE.Vector3());
  // Bottom at the lower back, shoulder straps over the shoulders; a little wider and deeper than the chest.
  const bottom = at.Spine.y - 3, top = at.Neck.y + 4;
  const sx = ((x1 - x0) * wide) / gs.x, sy = (top - bottom) / gs.y, sz = ((z1 - z0) * deep) / gs.z;
  const cz = (z0 + z1) / 2;
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    P[i * 3] = (pa.getX(i) - (bb.min.x + bb.max.x) / 2) * sx;
    P[i * 3 + 1] = bottom + (pa.getY(i) - bb.min.y) * sy;
    P[i * 3 + 2] = cz + (pa.getZ(i) - (bb.min.z + bb.max.z) / 2) * sz;
  }
  const grid = new Grid(D.pos, torso, 3);
  pushOut(P, n, D, grid, margin, 7 + margin);
  // Skin weights: copied from the nearest bit of torso.
  const SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
  const spine2 = D.bones.Spine2;
  for (let i = 0; i < n; i++) {
    const q = grid.nearest(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], 18);
    if (q < 0) { SI[i * 4] = spine2; SW[i * 4] = 1; continue; }
    for (let j = 0; j < 4; j++) { SI[i * 4 + j] = D.si.getComponent(q, j); SW[i * 4 + j] = D.sw.getComponent(q, j); }
  }
  // How far the vest's back stands off the body's back at chest height.
  let bodyBack = Infinity, vestBack = Infinity;
  const yb = at.Spine2.y;
  for (const i of torso) if (Math.abs(D.pos[i * 3 + 1] - yb) < 6 && Math.abs(D.pos[i * 3]) < 6) bodyBack = Math.min(bodyBack, D.pos[i * 3 + 2]);
  for (let i = 0; i < n; i++) if (Math.abs(P[i * 3 + 1] - yb) < 6 && Math.abs(P[i * 3]) < 6) vestBack = Math.min(vestBack, P[i * 3 + 2]);
  const mesh = skinned(body, g, P, SI, SW, G.material);
  mesh.name = 'vest';
  return { mesh, backOffset: Number.isFinite(bodyBack + vestBack) ? Math.max(0, bodyBack - vestBack) : 0 };
}

// Body armour (a plate carrier, y up, facing +Z): the vest fit, as a mesh beside the body (or null).
export function fitArmor(body, gear) {
  // (looser than the soldier's own vest, and kept further off the skin: these are bulkier, with bigger
  // triangles, so the body would show between them)
  const v = fitVest(body, gear, { wide: 1.3, deep: 1.5, margin: 2.4 });
  return v ? v.mesh : null;
}

// ---- helmet ------------------------------------------------------------------------------------
// A helmet over the head: `heads` are the body's skinned meshes that carry the head (the face, the hair);
// the helmet (y up, facing +Z, bottom at y = 0) is scaled evenly so it's a little wider than the head,
// its top a little over the top of the head, anything that ends up inside the head pushed out, and it
// follows the head bone. full: it closes over the face too (the head is hidden under it by the caller), so
// it's sized to the head and nothing is pushed out (that would crumple the face guard over the nose).
// Returns the mesh (added beside the body), or null.
export function fitHelmet(body, heads, gear, { full = false } = {}) {
  const G = gearGeometry(gear);
  if (!G) return null;
  const D = bodyData(body);
  const headBone = D.bones.Head;
  if (headBone === undefined) return null;
  // The head's points (in the body's bind space), from every mesh that has some.
  const pts = [], nrm = [];
  for (const h of heads) {
    const H = h === body ? D : bodyData(h);
    for (let i = 0; i < H.n; i++) {
      if (H.name[H.main[i]] !== 'Head' && H.name[H.main[i]] !== 'HeadTop_End') continue;
      pts.push(H.pos[i * 3], H.pos[i * 3 + 1], H.pos[i * 3 + 2]);
      nrm.push(H.nor[i * 3], H.nor[i * 3 + 1], H.nor[i * 3 + 2]);
    }
  }
  if (pts.length < 30) return null;
  let x0 = Infinity, x1 = -Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y1 = Math.max(y1, pts[i + 1]);
    z0 = Math.min(z0, pts[i + 2]); z1 = Math.max(z1, pts[i + 2]);
  }
  const g = G.geo, pa = g.attributes.position, n = pa.count;
  g.computeBoundingBox();
  const bb = g.boundingBox, gs = bb.getSize(new THREE.Vector3());
  const k = full ? Math.max(((x1 - x0) * 1.1) / gs.x, ((z1 - z0) * 1.04) / gs.z) : Math.max(((x1 - x0) * 1.14) / gs.x, ((z1 - z0) * 1.1) / gs.z);
  const top = y1 + (x1 - x0) * 0.07, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    P[i * 3] = cx + (pa.getX(i) - (bb.min.x + bb.max.x) / 2) * k;
    P[i * 3 + 1] = top - (bb.max.y - pa.getY(i)) * k;
    P[i * 3 + 2] = cz + (pa.getZ(i) - (bb.min.z + bb.max.z) / 2) * k;
  }
  const HD = { pos: new Float32Array(pts), nor: new Float32Array(nrm) };
  const idx = Array.from({ length: pts.length / 3 }, (_, i) => i);
  if (!full) pushOut(P, n, HD, new Grid(HD.pos, idx, (x1 - x0) / 10), (x1 - x0) * 0.03, (x1 - x0) * 0.4);
  const SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { SI[i * 4] = headBone; SW[i * 4] = 1; }
  const mesh = skinned(body, g, P, SI, SW, G.material);
  mesh.name = 'helmet';
  return mesh;
}

// ---- gloves ------------------------------------------------------------------------------------
const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];

// Splits the pair (two separate pieces) by the axis they're spread along.
function splitPair(g) {
  const pa = g.attributes.position;
  g.computeBoundingBox();
  const s = g.boundingBox.getSize(new THREE.Vector3()), c = g.boundingBox.getCenter(new THREE.Vector3());
  // The axis with the biggest gap between the two halves.
  const axis = ['x', 'z'].sort((a, b) => s[b] - s[a])[0];
  const parts = [[], []];
  for (let t = 0; t < pa.count; t += 3) {
    let m = 0;
    for (let k = 0; k < 3; k++) m += axis === 'x' ? pa.getX(t + k) : pa.getZ(t + k);
    parts[m / 3 < c[axis] ? 0 : 1].push(t);
  }
  return parts.map((tris) => {
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'uv']) {
      const a = g.attributes[name];
      if (!a) continue;
      const arr = new Float32Array(tris.length * 3 * a.itemSize);
      let o = 0;
      for (const t of tris) for (let k = 0; k < 3; k++) for (let j = 0; j < a.itemSize; j++) arr[o++] = a.getComponent(t + k, j);
      out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
    }
    return out;
  });
}

// Distance from p to segment ab, squared.
function segD2(px, py, pz, a, b) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((px - a.x) * abx + (py - a.y) * aby + (pz - a.z) * abz) / (abx * abx + aby * aby + abz * abz || 1)));
  const dx = px - a.x - abx * t, dy = py - a.y - aby * t, dz = pz - a.z - abz * t;
  return dx * dx + dy * dy + dz * dz;
}

// Returns [left, right] skinned meshes (either may be null).
export function fitGloves(body, gear) {
  const G = gearGeometry(gear);
  if (!G) return [null, null];
  const D = bodyData(body), at = D.at;
  const pieces = splitPair(G.geo).map((g) => {
    g.computeBoundingBox();
    const bb = g.boundingBox;
    const len = { x: bb.max.x - bb.min.x, y: bb.max.y - bb.min.y, z: bb.max.z - bb.min.z };
    // The fingers run along the longest side; the cuff is at the wider end of it.
    const long = Object.keys(len).sort((a, b) => len[b] - len[a])[0];
    const pa = g.attributes.position, mid = (bb.min[long] + bb.max[long]) / 2;
    const others = ['x', 'y', 'z'].filter((k) => k !== long);
    const spread = [0, 0], cnt = [0, 0];
    for (let i = 0; i < pa.count; i++) {
      const v = pa[`get${long.toUpperCase()}`](i), h = v < mid ? 0 : 1;
      spread[h] += Math.abs(pa[`get${others[0].toUpperCase()}`](i) - (bb.min[others[0]] + bb.max[others[0]]) / 2) + Math.abs(pa[`get${others[1].toUpperCase()}`](i) - (bb.min[others[1]] + bb.max[others[1]]) / 2);
      cnt[h]++;
    }
    // The finger end is the narrower half on average (fingers are thin, the cuff is a tube).
    const tipLow = spread[0] / cnt[0] < spread[1] / cnt[1];
    const F = new THREE.Vector3(); F[long] = tipLow ? -1 : 1; // towards the fingertips
    // The across / thickness axes: the wider of the other two is across the palm.
    const [ax, th] = others.sort((a, b) => len[b] - len[a]);
    const S = new THREE.Vector3(); S[ax] = 1;
    const N = new THREE.Vector3(); N[th] = 1;
    const tip = bb.getCenter(new THREE.Vector3()); tip[long] = tipLow ? bb.min[long] : bb.max[long];
    return { g, F, S, N, tip, length: len[long] };
  });

  const out = [null, null];
  ['Left', 'Right'].forEach((side, si) => {
    const h = at[side + 'Hand'], tipB = at[side + 'HandMiddle4'] || at[side + 'HandMiddle3'], i1 = at[side + 'HandIndex1'], p1 = at[side + 'HandPinky1'];
    if (!h || !tipB || !i1 || !p1 || !pieces.length) return;
    const Fh = tipB.clone().sub(h).normalize();
    const Sh = i1.clone().sub(p1); Sh.addScaledVector(Fh, -Fh.dot(Sh)).normalize();
    const Nh = new THREE.Vector3().crossVectors(Fh, Sh);
    // The hand's skin (and the wrist end of the forearm, for the cuff).
    const handIdx = [], wristIdx = [];
    for (let i = 0; i < D.n; i++) {
      const b = D.name[D.main[i]];
      if (b.startsWith(side + 'Hand')) handIdx.push(i);
      else if (b === side + 'ForeArm') {
        const dx = D.pos[i * 3] - h.x, dy = D.pos[i * 3 + 1] - h.y, dz = D.pos[i * 3 + 2] - h.z;
        if (dx * Fh.x + dy * Fh.y + dz * Fh.z > -9) wristIdx.push(i);
      }
    }
    const grid = new Grid(D.pos, handIdx.concat(wristIdx), 2);
    const target = tipB.clone().addScaledVector(Fh, 1.0); // fingertip end of the glove
    const handLen = tipB.distanceTo(h) + 1 + 5.5; // past the fingertips, cuff over the wrist

    // Try both pieces, palm either way and thumb either side (mirroring allowed): keep the
    // fit whose surface lies closest round the hand.
    let best = null;
    const tmp = new THREE.Vector3();
    for (const pc of pieces) for (const sS of [1, -1]) for (const sN of [1, -1]) for (const ks of [1]) {
      const s = (handLen / pc.length) * ks;
      const Sg = pc.S.clone().multiplyScalar(sS), Ng = pc.N.clone().multiplyScalar(sN);
      // Glove space -> bind space: (F, S, N) -> (Fh, Sh, Nh), scaled.
      const M = new THREE.Matrix4().makeBasis(Fh, Sh, Nh).multiply(new THREE.Matrix4().makeBasis(pc.F, Sg, Ng).transpose()).scale(new THREE.Vector3(s, s, s));
      const off = target.clone().sub(tmp.copy(pc.tip).applyMatrix4(M));
      M.setPosition(off);
      // Score: glove points' distance to the nearest skin (sampled), plus how much skin is far from the glove.
      const pa = pc.g.attributes.position, step = Math.max(1, Math.floor(pa.count / 400));
      let err = 0, k = 0;
      const gp = [];
      for (let i = 0; i < pa.count; i += step) {
        tmp.fromBufferAttribute(pa, i).applyMatrix4(M);
        gp.push(tmp.x, tmp.y, tmp.z);
        const q = grid.nearest(tmp.x, tmp.y, tmp.z, 6);
        err += q < 0 ? 36 : (tmp.x - D.pos[q * 3]) ** 2 + (tmp.y - D.pos[q * 3 + 1]) ** 2 + (tmp.z - D.pos[q * 3 + 2]) ** 2;
        k++;
      }
      const gGrid = new Grid(new Float32Array(gp), [...Array(gp.length / 3).keys()], 2);
      let cov = 0, kc = 0;
      for (let j = 0; j < handIdx.length; j += 8) {
        const i = handIdx[j], q = gGrid.nearest(D.pos[i * 3], D.pos[i * 3 + 1], D.pos[i * 3 + 2], 6);
        cov += q < 0 ? 36 : (D.pos[i * 3] - gp[q * 3]) ** 2 + (D.pos[i * 3 + 1] - gp[q * 3 + 1]) ** 2 + (D.pos[i * 3 + 2] - gp[q * 3 + 2]) ** 2;
        kc++;
      }
      const score = err / k + cov / kc;
      if (!best || score < best.score) best = { score, pc, M };
    }
    const { pc, M } = best;
    const pa = pc.g.attributes.position, n = pa.count;
    const P = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) tmp.fromBufferAttribute(pa, i).applyMatrix4(M).toArray(P, i * 3);
    pushOut(P, n, D, grid, 0.25, 3);

    // Skin weights: the two nearest hand / finger / forearm bones (by distance to the bone).
    const segs = [[side + 'ForeArm', side + 'Hand'], [side + 'Hand', side + 'HandMiddle1']];
    for (const f of FINGERS) for (let j = 1; j <= 3; j++) segs.push([`${side}Hand${f}${j}`, `${side}Hand${f}${j + 1}`]);
    const S = segs.filter(([a, b]) => at[a] && at[b] && D.bones[a] !== undefined).map(([a, b]) => ({ bone: D.bones[a], a: at[a], b: at[b] }));
    const SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      let b1 = 0, d1 = Infinity, b2 = 0, d2 = Infinity;
      for (const sg of S) {
        const d = segD2(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], sg.a, sg.b);
        if (d < d1) { b2 = b1; d2 = d1; b1 = sg.bone; d1 = d; } else if (d < d2) { b2 = sg.bone; d2 = d; }
      }
      // Sharp falloff: a finger follows its own bone, joints blend.
      const w1 = 1 / (d1 + 0.05) ** 3, w2 = d2 < Infinity ? 1 / (d2 + 0.05) ** 3 : 0;
      SI[i * 4] = b1; SW[i * 4] = w1 / (w1 + w2);
      SI[i * 4 + 1] = b2; SW[i * 4 + 1] = w2 / (w1 + w2);
    }
    const mesh = skinned(body, pc.g, P, SI, SW, G.material, M.determinant() < 0);
    mesh.name = side.toLowerCase() + 'Glove';
    out[si] = mesh;
  });
  return out;
}

// ---- runtime: bind gear fitted ahead of time -------------------------------------------------
// `scene`: the loaded armour.glb (skinned meshes on a copy of the character's bones). Returns
// { vest, gloves: [left, right], backOffset } bound to `body`'s skeleton.
export function attachFitted(body, scene) {
  const index = {};
  body.skeleton.bones.forEach((b, i) => { index[boneKey(b.name)] = i; });
  const take = (name) => {
    let src = null;
    scene.traverse((o) => { if (o.isSkinnedMesh && o.name === name) src = o; });
    if (!src) return null;
    const g = src.geometry.clone();
    // Its joints -> the character's bones (by name).
    const map = src.skeleton.bones.map((b) => index[boneKey(b.name)] ?? 0);
    const si = g.attributes.skinIndex;
    for (let i = 0; i < si.count; i++) for (let j = 0; j < 4; j++) si.setComponent(i, j, map[si.getComponent(i, j)]);
    const m = new THREE.SkinnedMesh(g, src.material);
    m.name = name;
    m.userData = { ...src.userData };
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    body.parent.add(m);
    m.position.copy(body.position); m.quaternion.copy(body.quaternion); m.scale.copy(body.scale);
    m.updateMatrixWorld(true);
    m.bind(body.skeleton, body.bindMatrix);
    return m;
  };
  const vest = take('vest');
  return { vest, gloves: [take('leftGlove'), take('rightGlove')].filter(Boolean), backOffset: vest?.userData.backOffset ?? 0 };
}

// Plain (unskinned) copies for pictures: the vest upright, and the pair of gloves side by side.
export function gearPictures(scene) {
  const plain = (name) => {
    let src = null;
    scene.traverse((o) => { if (o.isSkinnedMesh && o.name === name) src = o; });
    if (!src) return null;
    const m = new THREE.Mesh(src.geometry, src.material);
    src.geometry.computeBoundingBox();
    m.position.copy(src.geometry.boundingBox.getCenter(new THREE.Vector3())).negate();
    const g = new THREE.Group();
    g.add(m);
    return g;
  };
  const vest = plain('vest');
  const l = plain('leftGlove'), r = plain('rightGlove');
  let gloves = null;
  if (l && r) {
    gloves = new THREE.Group();
    // T-pose gloves point along x; stand them up, fingers down, backs to the front.
    for (const [g, x] of [[l, 6], [r, -6]]) {
      const w = new THREE.Group();
      w.add(g);
      w.rotation.z = x > 0 ? -Math.PI / 2 : Math.PI / 2;
      w.position.x = x;
      gloves.add(w);
    }
  }
  return { vest, gloves };
}
