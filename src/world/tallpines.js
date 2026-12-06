// The forest's tall trees, planted where each of the forest's own tall pines stood (tools/pack-forest.html
// leaves those out and lists each one's foot and height in the ground's userData.tall), at that height:
//  - pines (most of them): the Meshy AI pine model (packed by tools/simplify/pack-tallpine.sh into
//    public/models/tall-pine.glb and tall-pine-lite.glb: 1 m tall, foot at the origin), each one
//    different: full, medium, sparse (whole branches thinned out, the lower ones first) or dead and bare
//    (PINE_KINDS; the dead ones get dry branches made in code), taller or shorter, wider or narrower, turned and
//    leaning a little; and young pines (saplings) a few metres from some of them;
//  - broadleaf trees (about one in four of the shorter ones): the maple model (MAPLE), each with its own
//    leaf colour, green, gold or orange-red.
//  Each shape is one instanced mesh, lit by the foliage shader: they sway in the wind and dissolve close to
//  the camera, so a branch between the camera and the player doesn't fill the screen.
//  - tallPineTrunks(): solid posts for the trunks, at once (before the towers look for clear ground).
//  - plantTrees(): the trees themselves; none where a tower's pad was cleared (and their posts go too).
import * as THREE from 'three';
import { InstancedLOD } from './instlod.js';
import { bakeImpostor, impostorQuad, impostorMaterial } from './impostor.js';
import { bakedGeometry } from './geom.js';
import { PAL, PlantBuilder, foliageMaterial, foliagePatch, rng, THIN_GLSL_SRC } from './foliage.js';

const TRUNK = 0.022; // trunk radius, as a share of the tree's height (measured on the model)
// The three pine models, a third of the pines each (main.js loads them in this order): the Meshy AI pine,
// thinned into full, medium, sparse and dead ones (PINE_KINDS); and the two Sketchfab pines, needles and
// bark apart (tools/pack-pines.py). trunk: radius as a share of the height; wide: spread of the branches.
export const PINES = [
  { name: 'tall-pine', trunk: TRUNK, kinds: true },
  { name: 'pine-a', trunk: 0.02, wide: [0.9, 1.2], tall: [0.9, 1.1] },
  { name: 'pine-b', trunk: 0.014, wide: [1.0, 1.35], tall: [0.85, 1.05] },
];
// The broadleaf trees (about one in four of the shorter spots): the maple model (tools/simplify/pack-maple.sh),
// 0.72 of the spot's height (about 7-13 m). Each has its own leaf colour (iTint): about half late-summer
// green, a third gold (the model's own) and the rest orange-red, so the forest stays in one season with a
// few warm accents. trunk: radius as a share of the spot's height.
export const MAPLE = { name: 'maple', trunk: 0.025, scale: 0.72, wide: [0.85, 1.15], tall: [0.85, 1.12], tints: [[0.5, 0], [0.33, 1], [0.17, 2]] };
const SINK = 0.25;  // metres the foot goes into the ground, so the roots stay in it on a slope


// The pines in world space: [{ x, y, z, h }]. forest: the forest model (placed); ground: its ground mesh.
export function tallPineSpots(forest, ground) {
  forest.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const r = rng(11);
  const spots = (ground.userData.tall ?? []).map(([x, y, z, h]) => {
    forest.localToWorld(v.set(x, y, z));
    return { x: v.x, y: v.y, z: v.z, h, broad: r() < 0.27 && h < 16 };
  });
  // The pines: a third each of the three pine models (PINES), mixed at random.
  const pines = spots.filter((p) => !p.broad), order = pines.map((_, i) => i % PINES.length);
  for (let i = order.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [order[i], order[k]] = [order[k], order[i]]; }
  pines.forEach((p, i) => { p.model = order[i]; });
  return spots;
}

// Invisible posts, one per trunk, so you walk round them and shots stop on them. Returns the group.
export function tallPineTrunks(spots, solids) {
  const group = new THREE.Group();
  group.name = 'tall pine trunks';
  for (const p of spots) {
    const r = (p.broad ? MAPLE.trunk : PINES[p.model].trunk) * p.h;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r, 5, 8, 1, true).translate(0, 2.5 - SINK, 0)); // open: no top to stand on
    m.position.set(p.x, p.y, p.z);
    m.visible = false;
    group.add(m);
  }
  group.updateMatrixWorld(true);
  solids.add(group);
  return group;
}

// Bare dry branches for a dead pine (1 tall, foot at the origin, the model's trunk up the middle): whorls of
// thin limbs that leave the trunk level and droop under their own weight, longer low down, many snapped
// short; each forks into twigs and the twigs into finer ones. Grey, sun-bleached bark.
export function deadBranchesGeometry(seed, lite) {
  const b = new PlantBuilder(), r = rng(seed), c = new THREE.Color(), grey = new THREE.Color(0x9a8f84);
  const side = new THREE.Vector3(), up2 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
  // A tapering limb from `from` along `dir`, bending down by `droop` (share of its length) at the tip.
  // Returns the point at share t along it, for the forks.
  const limb = (from, dir, len, r0, droop, segs, col) => {
    dir = dir.clone().normalize();
    side.crossVectors(dir, Math.abs(dir.y) > 0.9 ? X : Y).normalize();
    up2.crossVectors(side, dir);
    const S = side.clone(), U = up2.clone(), at = (t) => from.clone().addScaledVector(dir, len * t).add(new THREE.Vector3(0, -droop * len * t * t, 0));
    const steps = lite ? 2 : 3;
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps, t1 = (s + 1) / steps;
      for (let k = 0; k < segs; k++) {
        const a0 = (k / segs) * Math.PI * 2, a1 = ((k + 1) / segs) * Math.PI * 2;
        for (const [a, t] of [[a0, t0], [a1, t0], [a1, t1], [a0, t0], [a1, t1], [a0, t1]]) {
          const n = S.clone().multiplyScalar(Math.cos(a)).addScaledVector(U, Math.sin(a));
          const q = at(t).addScaledVector(n, r0 * (1 - t * 0.88));
          b.v(q, n, col, [0.5, 0.5], q.y * q.y * 0.3);
        }
      }
    }
    return at;
  };
  for (let y = 0.2; y < 0.97; y += 0.035 + r() * 0.03) {
    const n = 3 + Math.floor(r() * 4), a0 = r() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      if (r() < 0.2) continue; // gone
      const a = a0 + (i / n) * Math.PI * 2 + r() * 0.5;
      const snapped = r() < 0.35; // broken off short
      const len = (0.05 + 0.24 * Math.pow(1 - y, 1.2)) * (0.55 + r() * 0.6) * (snapped ? 0.3 + r() * 0.25 : 1);
      const out = new THREE.Vector3(Math.cos(a), 0.05 - r() * 0.2, Math.sin(a));
      const rt = TRUNK * (1 - y * 0.7);
      const from = new THREE.Vector3(Math.cos(a) * rt * 0.5, y, Math.sin(a) * rt * 0.5);
      const col = c.copy(PAL.barkLight).lerp(grey, 0.45 + r() * 0.4).clone();
      const at = limb(from, out, len, 0.0022 + 0.0026 * (1 - y), 0.25 + r() * 0.25, lite ? 3 : 4, col);
      if (snapped || len < 0.05) continue;
      const forks = lite ? 2 : 3 + Math.floor(r() * 3);
      for (let t = 0; t < forks; t++) { // twigs, angled out and forward along the limb, drooping too
        const u = 0.3 + r() * 0.6, p0 = at(u);
        const d = out.clone().normalize().add(new THREE.Vector3((r() - 0.5) * 1.6, (r() - 0.3) * 0.6, (r() - 0.5) * 1.6));
        const tl = len * (0.22 + r() * 0.2) * (1 - u * 0.5);
        const at2 = limb(p0, d, tl, 0.0011, 0.3, 3, col);
        if (!lite && tl > 0.03 && r() < 0.6) { // and finer ones off those
          const d2 = d.clone().add(new THREE.Vector3(r() - 0.5, r() * 0.3, r() - 0.5));
          limb(at2(0.5 + r() * 0.3), d2, tl * 0.45, 0.0006, 0.3, 3, col);
        }
      }
    }
  }
  return b.geometry();
}

// The pine model's mesh, ready to instance: its geometry with a wind weight (`sway`, by height) and its
// material with the foliage look.
function pineShape(model) {
  let mesh = null;
  model.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  model.updateMatrixWorld(true);
  const geo = bakedGeometry(mesh); // (its vertices are stored compressed, scaled by its node)
  const P = geo.attributes.position, sway = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) { const y = Math.max(0, P.getY(i)); sway[i] = y * y; }
  geo.setAttribute('sway', new THREE.BufferAttribute(sway, 1));
  const mat = foliagePatch(mesh.material.clone(), { wind: 0.16, wrap: 0.45, rim: 0.25, nearFade: 2.6, tips: 1.0, thin: true, nearDark: NEAR_DARK, key: 'tall-pine' });
  mat.side = THREE.DoubleSide;
  return { geo, mat, depth: thinDepth(mesh.material.map) };
}

// A Sketchfab pine (tools/pack-pines.py): one part per material (needles, bark), each ready to instance,
// with the foliage look on both (the needles alpha-tested; their shadows too).
function partsShape(model, name) {
  const parts = [];
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (!o.isMesh) return;
    const geo = bakedGeometry(o), P = geo.attributes.position, sway = new Float32Array(P.count);
    for (let i = 0; i < P.count; i++) { const y = Math.max(0, P.getY(i)); sway[i] = y * y; }
    geo.setAttribute('sway', new THREE.BufferAttribute(sway, 1));
    const needles = o.material.alphaTest > 0;
    const mat = foliagePatch(o.material.clone(), { wind: 0.16, wrap: 0.45, rim: 0.25, nearFade: 2.6, tips: needles ? 0.6 : 0, nearDark: NEAR_DARK, key: name + o.name });
    mat.side = THREE.DoubleSide;
    parts.push({ geo, mat });
  });
  return parts;
}

// The maple's leaves recoloured per tree (instance attribute iTint: 0 green, 1 gold as painted, 2 orange-red);
// only the leaves (warm texels), not the blue-grey bark.
function tintLeaves(mat) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float iTint;\nvarying float vTint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = iTint;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTint;')
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec3 c = diffuseColor.rgb;
  float leaf = smoothstep(0.02, 0.08, c.r - c.b);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 green = vec3(0.3, 0.62, 0.12) * l * 1.2 + c * vec3(0.12, 0.08, 0.0);
  vec3 red = c * vec3(1.2, 0.5, 0.32);
  vec3 t = vTint < 1.0 ? mix(green, c, vTint) : mix(c, red, vTint - 1.0);
  diffuseColor.rgb = mix(c, t, leaf);
}`);
  };
  return mat;
}

// The pines' shadows: thinned out the same way (a bare tree throws only its trunk's and branches' shadow).
function thinDepth(map) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float iLeaf;\nvarying float vFLeaf;\nvarying vec3 vFLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFLeaf = iLeaf;\nvFLocal = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFLeaf;\nvarying vec3 vFLocal;\n' + THIN_GLSL_SRC)
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (fThinned(diffuseColor.rgb, vFLocal, vFLeaf)) discard;');
  };
  m.customProgramCacheKey = () => 'tall-pine-depth';
  return m;
}

const NEAR_DARK = 0.3; // near trees this much darker (foliagePatch)
// How the pines differ: how much foliage each keeps (1 full, ~0.65 medium, ~0.35 sparse, 0 dead and bare),
// and its shape: wide (spread of the branches) and tall (a share of its spot's height).
const PINE_KINDS = [
  { p: 0.42, leaf: [1, 1], wide: [0.95, 1.3], tall: [0.95, 1.12] },     // full
  { p: 0.28, leaf: [0.6, 0.75], wide: [0.85, 1.15], tall: [0.85, 1.05] }, // medium
  { p: 0.18, leaf: [0.3, 0.45], wide: [0.75, 1.0], tall: [0.9, 1.1] },    // sparse
  { p: 0.12, leaf: [0, 0], wide: [0.7, 0.9], tall: [0.85, 1.05] },        // dead
];

// The trees. models: the loaded pine models' scenes (in PINES order). cleared(x, z): true where none may stand (a tower's
// pads). maple: the loaded maple. lite: lighter dead branches (phones). far: the lighter models seen from further
// away ({ 'tall-pine': scene, maple: scene }; tools/simplify/pack-far.sh). impostor: { renderer, cell: [w, h] } to
// bake each kind's picture (world/impostor.js) for the furthest trees.
// Returns the trees' InstancedLODs (world/instlod.js): update(camera, player, distances) each frame.
export function plantTrees(scene, models, maple, spots, trunks, solids, cleared = () => false, { lite = false, far = {}, impostor = null } = {}) {
  const posts = [...trunks.children];
  const keep = spots.filter((p, i) => {
    if (!cleared(p.x, p.z)) return true;
    solids.remove(posts[i]); posts[i].removeFromParent(); // its trunk post goes too
    return false;
  });
  const pineShapes = models.map((m, i) => i === 0 ? { ...pineShape(m), at: [], scale: 1, kind: PINES[0], far: far[PINES[0].name] && [pineShape(far[PINES[0].name])] }
    : { parts: partsShape(m, PINES[i].name), at: [], scale: 1, kind: PINES[i] });
  const tinted = (parts) => parts.map((pt) => ({ ...pt, mat: tintLeaves(pt.mat) }));
  const shapes = [
    ...pineShapes,
    { parts: tinted(partsShape(maple, MAPLE.name)), at: [], scale: MAPLE.scale, kind: MAPLE, tint: true, far: far[MAPLE.name] && tinted(partsShape(far[MAPLE.name], MAPLE.name + '-far')) },
  ];
  const dead = { geo: deadBranchesGeometry(5, lite), mat: foliageMaterial({ map: null, wind: 0.1, wrap: 0.4, rim: 0.15, nearFade: 2.6, nearDark: NEAR_DARK }), m: [] };
  const r = rng(11);
  for (const p of keep) {
    const broad = p.broad;
    shapes[broad ? pineShapes.length : p.model].at.push(p);
    // Young pines: now and then one or two saplings a few metres from a big one (no posts: they're small).
    if (!broad) for (let n = r() < 0.45 ? 1 + Math.floor(r() * 2) : 0; n > 0; n--) {
      const a = r() * Math.PI * 2, d = 3.5 + r() * 4, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      const y = solids.groundAt(x, z, p.y + 3);
      if (!cleared(x, z) && Math.abs(y - p.y) < 2.5) shapes[p.ridge ? 0 : Math.floor(r() * pineShapes.length)].at.push({ x, y: y + SINK - 0.08, z, h: 1.6 + r() * 3.4, young: true }); // (Verdant Ridge's: the pine with a far model) // (not on a rock or roof)
    }
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const group = new THREE.Group();
  group.name = 'tall pines';
  const lods = [];
  for (const sh of shapes) {
    if (!sh.at.length) continue;
    const mats = [];
    const leaf = sh.depth ? new Float32Array(sh.at.length) : null;
    const tint = sh.tint ? new Float32Array(sh.at.length) : null;
    const lean = new THREE.Quaternion(), ax = new THREE.Vector3(), E = (a) => a[0] + r() * (a[1] - a[0]);
    sh.at.forEach((p, i) => {
      let wide = 0.92 + r() * 0.2, tall = 1;
      if (leaf) {
        // A pine of one kind: full, medium, sparse or dead; then its own width and height.
        let u = r(), k = PINE_KINDS[0];
        if (!p.young) for (const kk of PINE_KINDS) { if (u < kk.p) { k = kk; break; } u -= kk.p; }
        leaf[i] = E(k.leaf);
        wide = E(k.wide);
        tall = E(k.tall);
      } else if (sh.kind) { wide = E(sh.kind.wide); tall = E(sh.kind.tall); }
      if (tint) { // its leaf colour: green, gold or orange-red, a little each way
        let u = r(), t = 0;
        for (const [pp, tt] of sh.kind.tints) { if (u < pp) { t = tt; break; } u -= pp; }
        tint[i] = Math.min(2, Math.max(0, t + (r() - 0.5) * 0.5));
      }
      const h = (p.h * tall + SINK) * sh.scale;
      // A slight lean, a few degrees any way.
      lean.setFromAxisAngle(ax.set(r() - 0.5, 0, r() - 0.5).normalize(), r() * 0.05);
      Q.setFromAxisAngle(UP, r() * Math.PI * 2).premultiply(lean);
      mats.push(M.compose(P.set(p.x, p.y - SINK, p.z), Q, S.set(h * wide, h, h * wide * (0.9 + r() * 0.2))).clone());
      if (leaf && leaf[i] < 0.02) dead.m.push(M.clone().multiply(new THREE.Matrix4().makeScale(1.2, 1, 1.2))); // its bare branches
    });
    // Each tree drawn on its own terms (world/instlod.js): culled out of view and beyond the haze, the far
    // model further away (where there is one), shadows from the near ones only. (Out of the ambient-
    // occlusion pass, which would bring thinned or alpha-cut needles back as a haze; not solid: the trunk
    // posts are what's solid.)
    const near = sh.parts ?? [sh];
    const levels = [{ parts: near }];
    if (sh.far) levels.push({ parts: sh.far });
    const attrs = {};
    if (tint) attrs.iTint = tint;
    if (leaf) attrs.iLeaf = leaf;
    if (impostor) {
      // Its pictures: one per look (the nearest is used for each tree). Baked from the near model.
      const looks = leaf ? [1, 0.68, 0.38, 0].map((v) => ({ iLeaf: v })) : tint ? [0, 1, 2].map((v) => ({ iTint: v })) : [{}];
      const key = leaf ? 'iLeaf' : tint ? 'iTint' : null, vals = leaf ?? tint;
      const imp = bakeImpostor(impostor.renderer, scene, near, { variants: looks, cell: impostor.cell });
      const cell = new Float32Array(sh.at.length);
      if (key) for (let i = 0; i < cell.length; i++) {
        let best = 0;
        looks.forEach((lk, j) => { if (Math.abs(lk[key] - vals[i]) < Math.abs(looks[best][key] - vals[i])) best = j; });
        cell[i] = best;
      }
      attrs.iCell = cell;
      levels.push({ parts: [{ geo: impostorQuad(), mat: impostorMaterial(imp) }], impostor: true });
    }
    const lod = new InstancedLOD({ levels, matrices: mats, attrs, name: sh.kind?.name ?? 'trees' });
    lods.push(lod);
    group.add(lod.group);
  }
  if (dead.m.length) {
    const im = new THREE.InstancedMesh(dead.geo, dead.mat, dead.m.length);
    dead.m.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = im.receiveShadow = true;
    im.computeBoundingSphere();
    im.userData.ghost = true;
    group.add(im);
  }
  scene.add(group);
  return lods;
}
