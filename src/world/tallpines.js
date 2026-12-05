// The forest's tall trees, planted where each of the forest's own tall pines stood (tools/pack-forest.html
// leaves those out and lists each one's foot and height in the ground's userData.tall), at that height:
//  - pines (most of them): the painted AI pine model (Aipine_tree_3d.glb, Anime_Assets release, packed by
//    tools/pack-tallpine.mjs into public/models/tall-pine.glb and tall-pine-lite.glb: 1 m tall, foot at
//    the origin), each one different: full, medium, sparse (its needle clumps thinned out, the lower
//    branches first) or dead and bare (PINE_KINDS), taller or shorter, wider or narrower, turned and
//    leaning a little;
//  - broadleaf trees (about one in four of the shorter ones), made in code in the forest's stylized look
//    (world/foliage.js): a trunk with a few big branches under a round canopy of lumpy leaf masses shaded
//    as one cloud and fringed with big leaves.
//  Each shape is one instanced mesh, lit by the foliage shader: they sway in the wind and dissolve close to
//  the camera, so a branch between the camera and the player doesn't fill the screen.
//  - tallPineTrunks(): solid posts for the trunks, at once (before the towers look for clear ground).
//  - plantTrees(): the trees themselves; none where a tower's pad was cleared (and their posts go too).
import * as THREE from 'three';
import { bakedGeometry } from './geom.js';
import { PAL, PlantBuilder, foliageMaterial, foliagePatch, leafMass, leafCard, rng, THIN_GLSL_SRC } from './foliage.js';

const TRUNK = 0.03; // trunk radius, as a share of the tree's height (measured on the model)
const SINK = 0.25;  // metres the foot goes into the ground, so the roots stay in it on a slope


// The pines in world space: [{ x, y, z, h }]. forest: the forest model (placed); ground: its ground mesh.
export function tallPineSpots(forest, ground) {
  forest.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  return (ground.userData.tall ?? []).map(([x, y, z, h]) => {
    forest.localToWorld(v.set(x, y, z));
    return { x: v.x, y: v.y, z: v.z, h };
  });
}

// Invisible posts, one per trunk, so you walk round them and shots stop on them. Returns the group.
export function tallPineTrunks(spots, solids) {
  const group = new THREE.Group();
  group.name = 'tall pine trunks';
  for (const p of spots) {
    const r = TRUNK * p.h;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r, 5, 8, 1, true).translate(0, 2.5 - SINK, 0)); // open: no top to stand on
    m.position.set(p.x, p.y, p.z);
    m.visible = false;
    group.add(m);
  }
  group.updateMatrixWorld(true);
  solids.add(group);
  return group;
}

// A trunk from y0 to y1 (tree heights, 1 = the tree), radius rad(y), painted bark; sway by height.
function trunk(b, rad, y0, y1, segs, rows, swayK, r, roots = 0) {
  const c = new THREE.Color(), ph = r() * 10;
  const at = (k, j) => {
    const a = (k / segs) * Math.PI * 2, y = y0 + (y1 - y0) * Math.pow(j / rows, 1.3);
    const groove = Math.cos(a * 7 + ph + y * 30);
    const lobe = roots ? Math.pow(Math.max(0, Math.cos(a * roots + ph)), 2) * 0.9 * Math.exp(-(y - y0) / 0.035) : 0;
    const rr = rad(y) * (1 + 0.07 * groove + lobe);
    const p = new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr);
    const n = new THREE.Vector3(Math.cos(a), 0.15, Math.sin(a)).normalize();
    c.copy(PAL.barkDark).lerp(PAL.barkLight, Math.pow((y - y0) / (y1 - y0), 0.6) * 0.85).multiplyScalar(0.86 + 0.14 * groove);
    if (Math.sin(a) < -0.3 && y < y0 + 0.25) c.lerp(PAL.moss, 0.4 * (1 - (y - y0) / 0.25)); // moss on the shady side, low down
    return [p, n, c.clone(), Math.pow(y, 2) * swayK];
  };
  for (let j = 0; j < rows; j++) for (let k = 0; k < segs; k++) {
    const q = [at(k, j), at(k + 1, j), at(k + 1, j + 1), at(k, j + 1)];
    for (const i of [0, 2, 1, 0, 3, 2]) b.v(q[i][0], q[i][1], q[i][2], [0.5, 0.5], q[i][3]);
  }
}

// A broadleaf tree, 1 tall, foot at the origin.
function broadleafGeometry(seed, lite) {
  const b = new PlantBuilder(), r = rng(seed), c = new THREE.Color();
  const rad = (y) => 0.04 * (1 - y * 0.55) + 0.035 * Math.exp(-y / 0.03);
  trunk(b, rad, -0.02, 0.62, lite ? 7 : 10, lite ? 4 : 7, 0.15, r);
  const centre = new THREE.Vector3(0, 0.7, 0);
  const colour = (p, n) => {
    const out = Math.min(1, p.distanceTo(centre) / 0.3), t = THREE.MathUtils.clamp((p.y - 0.45) / 0.5, 0, 1);
    c.copy(PAL.leafDeep).lerp(PAL.leafMid, THREE.MathUtils.smoothstep(out * 0.7 + t * 0.4, 0.2, 0.8));
    return c.lerp(PAL.leafLight, THREE.MathUtils.clamp(n.y * 0.6 + t * 0.3 - 0.2, 0, 1) * out).clone();
  };
  const sway = (p) => Math.pow(THREE.MathUtils.clamp((p.y - 0.3) / 0.7, 0, 1), 2);
  const masses = [[new THREE.Vector3(0, 0.84, 0), 0.2]];
  const n0 = 7 + Math.floor(r() * 3);
  for (let i = 0; i < n0; i++) {
    const a = (i / n0) * Math.PI * 2 + r() * 0.5, up = r();
    masses.push([new THREE.Vector3(Math.cos(a) * (0.18 + r() * 0.08), 0.62 + up * 0.2, Math.sin(a) * (0.18 + r() * 0.08)), 0.13 + r() * 0.06]);
  }
  // Branches from the top of the trunk out to the lower masses.
  for (const [at] of masses.slice(1, 5)) {
    const from = new THREE.Vector3(0, 0.5, 0), dir = at.clone().sub(from), len = dir.length();
    dir.normalize();
    const sideV = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize(), up2 = new THREE.Vector3().crossVectors(sideV, dir);
    for (let k = 0; k < 5; k++) {
      const a0 = (k / 5) * Math.PI * 2, a1 = ((k + 1) / 5) * Math.PI * 2;
      const ring = (a, rr, t) => from.clone().addScaledVector(dir, len * t).addScaledVector(sideV, Math.cos(a) * rr).addScaledVector(up2, Math.sin(a) * rr);
      const nn = (a) => sideV.clone().multiplyScalar(Math.cos(a)).addScaledVector(up2, Math.sin(a));
      const bc = c.copy(PAL.barkLight).multiplyScalar(0.9).clone();
      for (const [a, rr, t] of [[a0, 0.016, 0], [a1, 0.016, 0], [a1, 0.007, 0.85], [a0, 0.016, 0], [a1, 0.007, 0.85], [a0, 0.007, 0.85]]) b.v(ring(a, rr, t), nn(a), bc, [0.5, 0.5], sway(ring(a, rr, t)));
    }
  }
  masses.forEach(([at, rr], i) => leafMass(b, at, rr, centre, { detail: lite ? 1 : 2, squash: 0.82, seed: seed + i * 2.3, colour, sway }));
  const cards = lite ? 60 : 130, nrm = new THREE.Vector3(), foot = new THREE.Vector3(), dir = new THREE.Vector3();
  for (let i = 0; i < cards; i++) {
    const [at, rr] = masses[Math.floor(r() * masses.length)];
    dir.set(r() - 0.5, r() * 1.1 - 0.3, r() - 0.5).normalize();
    foot.copy(at).addScaledVector(dir, rr * (0.8 + r() * 0.1));
    nrm.subVectors(foot, centre).normalize();
    leafCard(b, foot, dir.clone().lerp(nrm, 0.3).add(new THREE.Vector3(0, 0.2, 0)), 0.045 + r() * 0.02, nrm, colour(foot, nrm), sway(foot), r);
  }
  return b.geometry();
}

// Bare dry branches for a dead pine (1 tall, foot at the origin, the model's trunk up the middle): whorls of
// thin, tapering limbs sloping down and out, longer low down, with a few twigs; grey-brown bark.
function deadBranchesGeometry(seed, lite) {
  const b = new PlantBuilder(), r = rng(seed), c = new THREE.Color();
  const side = new THREE.Vector3(), up2 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const limb = (from, dir, len, r0, segs) => {
    dir.normalize();
    side.crossVectors(dir, Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : Y).normalize();
    up2.crossVectors(side, dir);
    const S = side.clone(), U = up2.clone();
    const ring = (a, t) => from.clone().addScaledVector(dir, len * t).addScaledVector(S, Math.cos(a) * r0 * (1 - t * 0.85)).addScaledVector(U, Math.sin(a) * r0 * (1 - t * 0.85)).add(new THREE.Vector3(0, -0.04 * len * t * t, 0));
    const nn = (a) => S.clone().multiplyScalar(Math.cos(a)).addScaledVector(U, Math.sin(a));
    const col = c.copy(PAL.barkLight).lerp(new THREE.Color(0x9c7f62), 0.5 + r() * 0.3).clone(); // weathered, sun-bleached
    for (let k = 0; k < segs; k++) {
      const a0 = (k / segs) * Math.PI * 2, a1 = ((k + 1) / segs) * Math.PI * 2;
      for (const [a, t] of [[a0, 0], [a1, 0], [a1, 1], [a0, 0], [a1, 1], [a0, 1]]) { const q = ring(a, t); b.v(q, nn(a), col, [0.5, 0.5], q.y * q.y * 0.3); }
    }
  };
  for (let y = 0.22; y < 0.97; y += 0.045 + r() * 0.03) {
    const n = 3 + Math.floor(r() * 3), a0 = r() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      if (r() < 0.25) continue; // broken off
      const a = a0 + (i / n) * Math.PI * 2 + r() * 0.4;
      const len = (0.06 + 0.26 * Math.pow(1 - y, 1.2)) * (0.5 + r() * 0.6);
      const out = new THREE.Vector3(Math.cos(a), -0.25 - r() * 0.25, Math.sin(a));
      const rt = TRUNK * (1 - y * 0.8);
      const from = new THREE.Vector3(Math.cos(a) * rt * 0.6, y, Math.sin(a) * rt * 0.6);
      limb(from, out.clone(), len, 0.0035 + 0.004 * (1 - y), lite ? 3 : 4);
      if (!lite && len > 0.08) for (let t = 0; t < 2; t++) { // twigs
        const at = from.clone().addScaledVector(out.clone().normalize(), len * (0.4 + r() * 0.4));
        limb(at, out.clone().add(new THREE.Vector3(r() - 0.5, 0.5, r() - 0.5)), len * 0.3, 0.0015, 3);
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

// The trees. pine: the loaded pine model's scene. cleared(x, z): true where none may stand (a tower's
// pads). lite: lighter broadleaf shapes (phones).
export function plantTrees(scene, pine, spots, trunks, solids, cleared = () => false, { lite = false } = {}) {
  const posts = [...trunks.children];
  const keep = spots.filter((p, i) => {
    if (!cleared(p.x, p.z)) return true;
    solids.remove(posts[i]); posts[i].removeFromParent(); // its trunk post goes too
    return false;
  });
  const leafMat = foliageMaterial({ wind: 0.16, wrap: 0.5, rim: 0.35, nearFade: 2.6, nearDark: NEAR_DARK });
  const shapes = [
    { ...pineShape(pine), at: [], scale: 1 },
    ...[7, 19].map((s) => ({ geo: broadleafGeometry(s, lite), mat: leafMat, at: [], scale: 0.72 })),
  ];
  const dead = { geo: deadBranchesGeometry(5, lite), mat: foliageMaterial({ map: null, wind: 0.1, wrap: 0.4, rim: 0.15, nearFade: 2.6, nearDark: NEAR_DARK }), m: [] };
  const r = rng(11);
  for (const p of keep) {
    const broad = r() < 0.27 && p.h < 16;
    shapes[broad ? 1 + Math.floor(r() * 2) : 0].at.push(p);
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const group = new THREE.Group();
  group.name = 'tall pines';
  for (const sh of shapes) {
    if (!sh.at.length) continue;
    const im = new THREE.InstancedMesh(sh.geo, sh.mat, sh.at.length);
    const leaf = sh.depth ? new Float32Array(sh.at.length) : null;
    const lean = new THREE.Quaternion(), ax = new THREE.Vector3(), E = (a) => a[0] + r() * (a[1] - a[0]);
    sh.at.forEach((p, i) => {
      let wide = 0.92 + r() * 0.2, tall = 1;
      if (leaf) {
        // A pine of one kind: full, medium, sparse or dead; then its own width and height.
        let u = r(), k = PINE_KINDS[0];
        for (const kk of PINE_KINDS) { if (u < kk.p) { k = kk; break; } u -= kk.p; }
        leaf[i] = E(k.leaf);
        wide = E(k.wide);
        tall = E(k.tall);
      }
      const h = (p.h * tall + SINK) * sh.scale;
      // A slight lean, a few degrees any way.
      lean.setFromAxisAngle(ax.set(r() - 0.5, 0, r() - 0.5).normalize(), r() * 0.05);
      Q.setFromAxisAngle(UP, r() * Math.PI * 2).premultiply(lean);
      im.setMatrixAt(i, M.compose(P.set(p.x, p.y - SINK, p.z), Q, S.set(h * wide, h, h * wide * (0.9 + r() * 0.2))));
      if (leaf && leaf[i] < 0.02) dead.m.push(M.clone().multiply(new THREE.Matrix4().makeScale(1.25, 1, 1.25))); // its bare branches
    });
    if (leaf) {
      sh.geo.setAttribute('iLeaf', new THREE.InstancedBufferAttribute(leaf, 1));
      im.customDepthMaterial = sh.depth;
      // The ambient-occlusion pass draws everything with one plain material, which would bring the thinned
      // needles back as a haze: the pines stay out of it.
      im.userData.noAO = true;
    }
    im.castShadow = im.receiveShadow = true;
    im.computeBoundingSphere();
    im.userData.ghost = true; // (the trunk posts are what's solid)
    group.add(im);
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
  return keep.length;
}
