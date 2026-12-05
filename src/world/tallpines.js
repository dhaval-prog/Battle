// The forest's tall trees, made in code in the forest's stylized look (world/foliage.js), planted where
// each of the forest's own tall pines stood (tools/pack-forest.html leaves those out and lists each one's
// foot and height in the ground's userData.tall), at that height:
//  - firs (most of them): a trunk flaring into root buttresses, painted bark (dark at the foot, warmer up
//    the trunk, grooves, a little moss), under whorls of feathery, drooping frond cards (a painted needle
//    branch, folded along its stem), dark and dense inside, olive to yellow-green at the tips, the lower
//    whorls longer and droopier; two neat tiered shapes and one fuller, bushier one;
//  - broadleaf trees (about one in four): a shorter trunk with a few big branches under a round canopy of
//    lumpy leaf masses shaded as one cloud and fringed with big leaves.
//  Three fir shapes and two broadleaf ones, each one instanced mesh; they sway in the wind and dissolve
//  close to the camera, so a branch between the camera and the player doesn't fill the screen.
//  - tallPineTrunks(): solid posts for the trunks, at once (before the towers look for clear ground).
//  - plantTrees(): the trees themselves; none where a tower's pad was cleared (and their posts go too).
import * as THREE from 'three';
import { PAL, PlantBuilder, foliageMaterial, frondTexture, leafMass, leafCard, rng } from './foliage.js';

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

// One frond: a feathery branch card from `base` out along azimuth `a`, `L` long, rising a little then
// drooping by `droop` (shares of L), folded down along its stem like a roof so it has some body; tinted
// from `inner` at its base to `outer` at its tip. Normals lean out from the trunk and up, so the whole
// tree shades as one soft cone.
function frond(b, base, a, L, droop, inner, outer, rows, r) {
  const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), s = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
  const curl = (r() - 0.5) * 0.5, roll = (r() - 0.5) * 0.4, hw = L * 0.34, up = new THREE.Vector3(0, 1, 0);
  const row = [], c = new THREE.Color();
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, yaw = curl * t;
    const dir = d.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(s, Math.sin(yaw));
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const ctr = base.clone().addScaledVector(dir, L * t).addScaledVector(up, L * (0.18 * t - droop * t * t));
    const fold = hw * (0.3 + 0.15 * t);
    const left = ctr.clone().addScaledVector(side, -hw).addScaledVector(up, -fold + roll * hw);
    const right = ctr.clone().addScaledVector(side, hw).addScaledVector(up, -fold - roll * hw);
    const n = dir.clone().multiplyScalar(0.55).addScaledVector(up, 0.85).normalize();
    const col = c.copy(inner).lerp(outer, Math.pow(t, 0.8)).clone();
    row.push([[left, ctr, right], n, col, t]);
  }
  for (let i = 0; i < rows; i++) {
    const [p0, n0, c0, t0] = row[i], [p1, n1, c1, t1] = row[i + 1];
    for (let h = 0; h < 2; h++) {
      const q = [[p0[h], n0, c0, [h * 0.5, t0]], [p0[h + 1], n0, c0, [h * 0.5 + 0.5, t0]], [p1[h + 1], n1, c1, [h * 0.5 + 0.5, t1]], [p1[h], n1, c1, [h * 0.5, t1]]];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const [p, n, col, uv] = q[k];
        b.v(p, n, col, uv, p.y * p.y * (1 + 0.6 * uv[1]));
      }
    }
  }
}

// A branch: a spray of frond cards along a drooping stem from `base` out along azimuth `a`, `L` long:
// one long frond down the end and smaller ones off both sides, combed forward and drooping more, so it
// reads as a feathery clump. Tinted from the dark inside of the tree to `outer` towards its end.
function branch(b, base, a, L, droop, outer, r, lite) {
  const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
  const at = (t) => base.clone().addScaledVector(d, L * t).add(new THREE.Vector3(0, L * (0.12 * t - droop * 0.6 * t * t), 0));
  const c = new THREE.Color(), deep = PAL.frondDeep, rows = lite ? 2 : 3;
  const shade = (t) => c.copy(deep).lerp(outer, Math.min(1, 0.15 + t)).clone();
  frond(b, at(0), a, L, droop, shade(0), outer, rows, r);
  const sides = lite ? [0.35, 0.6] : [0.22, 0.42, 0.62];
  sides.forEach((t, i) => {
    for (const sgn of lite ? [i % 2 ? 1 : -1] : [-1, 1]) {
      const ang = a + sgn * (0.65 + r() * 0.3), len = L * (0.62 - t * 0.35) * (0.85 + r() * 0.3);
      frond(b, at(t).add(new THREE.Vector3(0, -0.004, 0)), ang, len, droop + 0.3, shade(t * 0.6), c.copy(outer).multiplyScalar(0.88 + r() * 0.2).clone(), 2, r);
    }
  });
}

// A fir, 1 tall, foot at the origin, made of branches in whorls round a flared, rooted trunk. full: the
// bushier shape (more, longer, droopier branches, fuller in the middle); otherwise neat tiers with the
// trunk showing between them.
function pineGeometry(seed, lite, full = false) {
  const b = new PlantBuilder(), r = rng(seed), c = new THREE.Color();
  const flare = (y) => 0.026 * (1 - y * 0.8) + 0.034 * Math.exp(-y / 0.03);
  trunk(b, flare, -0.02, 0.9, lite ? 7 : 10, lite ? 5 : 8, 0.25, r, 5);
  const y0 = full ? 0.17 : 0.22, whorls = Math.round((full ? 14 : 11) * (lite ? 0.75 : 1));
  for (let i = 0; i < whorls; i++) {
    const k = i / (whorls - 1), y = y0 + (0.94 - y0) * Math.pow(k, 0.95);
    const reach = full ? 0.3 * Math.pow(1 - k, 0.7) * (0.85 + 0.25 * Math.sin(Math.PI * Math.min(1, k * 1.7))) + 0.03 : 0.31 * Math.pow(1 - k, 0.9) + 0.03;
    const n = Math.max(4, Math.round((full ? 8 : 6) + 3 * (1 - k) - (lite ? 1 : 0)));
    const droop = (full ? 0.5 : 0.38) + 0.3 * (1 - k);
    const tip = c.copy(PAL.frondLight).lerp(PAL.frondTip, 0.1 + 0.8 * k).clone();
    const off = r() * Math.PI * 2, ring = flare(y) * 0.6;
    for (let j = 0; j < n; j++) {
      const a = off + (j / n) * Math.PI * 2 + (r() - 0.5) * 0.45, L = reach * (0.85 + r() * 0.3);
      const base = new THREE.Vector3(Math.cos(a) * ring, y + (r() - 0.5) * 0.012, Math.sin(a) * ring);
      // Some branches darker and more olive, some lighter: the painted patchwork of the reference look.
      const outer = tip.clone().lerp(PAL.frondMid, r() * 0.45).multiplyScalar(0.9 + r() * 0.2);
      branch(b, base, a, L, droop, outer, r, lite);
    }
    // The dense, shadowy inside: short dark sprays round the trunk between the whorls.
    if (!lite) for (let j = 0; j < 4; j++) {
      const a = off + (j / 4 + 0.12) * Math.PI * 2;
      frond(b, new THREE.Vector3(0, y - 0.02, 0), a, reach * 0.45, droop + 0.5, PAL.frondDeep, PAL.frondMid, 2, r);
    }
  }
  // The leader: a pointed tip, two crossed upright frond cards, over a last tiny whorl round it.
  for (let j = 0; j < 5; j++) {
    const a = (j / 5) * Math.PI * 2 + r();
    frond(b, new THREE.Vector3(0, 0.935, 0), a, 0.035, 0.25, PAL.frondMid, PAL.frondTip, 2, r);
  }
  for (const a of [0, Math.PI / 2]) {
    const sd = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.016), n = new THREE.Vector3(-Math.sin(a), 0.3, Math.cos(a)).normalize();
    const lo = new THREE.Vector3(0, 0.92, 0), hi = new THREE.Vector3(0, 1.0, 0);
    const q = [[lo.clone().sub(sd), [0, 0], PAL.frondMid], [lo.clone().add(sd), [1, 0], PAL.frondMid], [hi.clone().add(sd), [1, 1], PAL.frondTip], [hi.clone().sub(sd), [0, 1], PAL.frondTip]];
    for (const k of [0, 1, 2, 0, 2, 3]) b.v(q[k][0], n, q[k][2], q[k][1], q[k][0].y * q[k][0].y * 1.3);
  }
  return b.geometry();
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

// The trees. cleared(x, z): true where none may stand (a tower's pads). lite: lighter shapes (phones).
export function plantTrees(scene, spots, trunks, solids, cleared = () => false, { lite = false } = {}) {
  const posts = [...trunks.children];
  const keep = spots.filter((p, i) => {
    if (!cleared(p.x, p.z)) return true;
    solids.remove(posts[i]); posts[i].removeFromParent(); // its trunk post goes too
    return false;
  });
  const pineMat = foliageMaterial({ wind: 0.16, wrap: 0.55, rim: 0.3, map: frondTexture(), alphaTest: 0.45, nearFade: 2.6 });
  const leafMat = foliageMaterial({ wind: 0.16, wrap: 0.5, rim: 0.35, nearFade: 2.6 });
  const shapes = [
    { geo: pineGeometry(5, lite), mat: pineMat, at: [], scale: 1 },
    { geo: pineGeometry(23, lite), mat: pineMat, at: [], scale: 1 },
    { geo: pineGeometry(41, lite, true), mat: pineMat, at: [], scale: 1 },
    ...[7, 19].map((s) => ({ geo: broadleafGeometry(s, lite), mat: leafMat, at: [], scale: 0.72 })),
  ];
  const r = rng(11);
  for (const p of keep) {
    const broad = r() < 0.27 && p.h < 16;
    shapes[broad ? 3 + Math.floor(r() * 2) : Math.floor(r() * 3)].at.push(p);
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const group = new THREE.Group();
  group.name = 'tall pines';
  for (const sh of shapes) {
    if (!sh.at.length) continue;
    const im = new THREE.InstancedMesh(sh.geo, sh.mat, sh.at.length);
    sh.at.forEach((p, i) => {
      const h = (p.h + SINK) * sh.scale, wide = 0.92 + r() * 0.2;
      im.setMatrixAt(i, M.compose(P.set(p.x, p.y - SINK, p.z), Q.setFromAxisAngle(UP, r() * Math.PI * 2), S.set(h * wide, h, h * wide)));
    });
    im.castShadow = im.receiveShadow = true;
    im.computeBoundingSphere();
    im.userData.ghost = true; // (the trunk posts are what's solid)
    group.add(im);
  }
  scene.add(group);
  return keep.length;
}
