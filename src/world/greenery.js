// Greenery and rainwater pipes for a town building that asks for them (world/town.js BUILDINGS: `dress`):
//  - planter boxes on the terrace, along the parapets away from the stair hatches, and either side of each
//    ground-floor door, each with a bush or two in it (world/bushes.js bushGeometry). The boxes are solid
//    (knee high: hopped onto); the plants are only seen;
//  - ivy hanging over the parapet in a few patches: strands of leaves falling down the outside walls from a
//    clump on the coping, longer in the middle of each patch, kept clear of the windows. Every leaf is only seen;
//  - gutters under the coping on the long faces with brackets, and downpipes from them to the ground (a
//    swan neck out from the gutter, clips up the wall, a shoe kicked out at the foot), between the windows.
// The leaves and bushes sway in the wind like the forest's: the shared foliage shader (world/foliage.js),
// its time run by this module's own clock (updateGreenery), so the bushes stay still at their feet and the
// ivy hangs still at the coping and swings more towards its ends.
import * as THREE from 'three';
import { PAL, PlantBuilder, leafCard, leafMass, foliageMaterial, rng } from './foliage.js';
import { bushGeometry } from './bushes.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const IVY = { step: 0.085, out: 0.1, leaf: [0.12, 0.19], maxLen: 2.6, perM: 7 };
const PLANTER = { h: 0.55, d: 0.5, rim: 0.05, soil: 0.08 };
const PIPE = { r: 0.05, off: 0.09, clip: 1.4, gutter: { w: 0.14, h: 0.1 } };

export const greeneryTime = { value: 0 };
export function updateGreenery(dt) { greeneryTime.value += dt; }

let _mat = null;
function plantMaterial() {
  if (_mat) return _mat;
  _mat = foliageMaterial({ wind: 0.07, wrap: 0.6, rim: 0.35 });
  const compile = _mat.onBeforeCompile;
  _mat.onBeforeCompile = (sh, r) => { compile(sh, r); sh.uniforms.fTime = greeneryTime; };
  _mat.customProgramCacheKey = () => 'greenery';
  return _mat;
}
let _pm = null;
function mats(M) {
  if (_pm) return _pm;
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o });
  _pm = {
    planter: std({ map: M.concrete, color: 0xb8ada0 }),
    cap: std({ color: 0x6b6158 }),
    soil: std({ color: 0x3a2a1d, roughness: 1 }),
    pipe: std({ color: 0x5d6466, roughness: 0.45, metalness: 0.55 }),
  };
  return _pm;
}

// The faces (n s e w): a point on the outside at u along it, height y, `out` off the wall (building space).
function faceFrame(f, hx, hz) {
  return {
    n: { p: (u, y, o) => new THREE.Vector3(u, y, -hz - o), n: new THREE.Vector3(0, 0, -1), s: new THREE.Vector3(1, 0, 0) },
    s: { p: (u, y, o) => new THREE.Vector3(u, y, hz + o), n: new THREE.Vector3(0, 0, 1), s: new THREE.Vector3(1, 0, 0) },
    w: { p: (u, y, o) => new THREE.Vector3(-hx - o, y, u), n: new THREE.Vector3(-1, 0, 0), s: new THREE.Vector3(0, 0, 1) },
    e: { p: (u, y, o) => new THREE.Vector3(hx + o, y, u), n: new THREE.Vector3(1, 0, 0), s: new THREE.Vector3(0, 0, 1) },
  }[f];
}

// One patch of ivy on face f, centred at u, pw wide: a clump along the coping (top: its top, T: the wall's
// thickness), strands hanging down from it, none lower than `floorY` (the windows' tops below).
function ivyPatch(b, F, u, pw, top, T, floorY, r) {
  const c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  const col = (k) => c.copy(PAL.leafDeep).lerp(PAL.leafMid, 0.25 + r() * 0.5 - k * 0.2).lerp(PAL.leafLight, r() < 0.12 ? 0.35 : 0).clone();
  // The clump over the coping: flat leaf masses from the inside edge to just over the outside one.
  for (let a = -pw / 2; a <= pw / 2 + 1e-3; a += 0.45) {
    const at = F.p(u + a + (r() - 0.5) * 0.2, top + 0.06, -T * 0.35), rad = 0.22 + r() * 0.1;
    leafMass(b, at, rad, at.clone().addScaledVector(up, -0.3), { detail: 1, squash: 0.45, seed: r() * 50, colour: () => col(0), sway: () => 0.05 });
  }
  // The strands: longer in the middle of the patch.
  const n = Math.max(4, Math.round(pw * IVY.perM));
  for (let i = 0; i < n; i++) {
    const du = (r() - 0.5) * pw, bell = 1 - Math.pow((2 * du) / pw, 2);
    const len = Math.min(top - floorY, IVY.maxLen * (0.3 + 0.7 * bell) * (0.7 + r() * 0.3));
    const phase = r() * 6.28, wav = 0.04 + r() * 0.05;
    // over the coping's outer edge first, then down the wall
    for (let k = 0; k < 2; k++) {
      const foot = F.p(u + du, top + 0.03, -0.05 + k * 0.08), dir = F.n.clone().multiplyScalar(0.8).addScaledVector(up, k ? -0.5 : 0.2);
      leafCard(b, foot, dir, IVY.leaf[1], up.clone().lerp(F.n, 0.5).normalize(), col(0), 0.02, r);
    }
    for (let d = 0.06; d < len; d += IVY.step) {
      const y = top - d, t = d / len, sway = Math.pow(t, 1.3);
      for (const side of [-1, 1]) {
        if (r() < 0.15) continue;
        const foot = F.p(u + du + Math.sin(phase + d * 3.1) * wav + side * 0.03, y, IVY.out * (0.7 + r() * 0.5));
        const dir = F.s.clone().multiplyScalar(side * (0.35 + r() * 0.5)).addScaledVector(up, -0.55 - r() * 0.3).addScaledVector(F.n, 0.35);
        const size = (IVY.leaf[0] + r() * (IVY.leaf[1] - IVY.leaf[0])) * (1 - t * 0.3);
        leafCard(b, foot, dir, size, F.n.clone().lerp(up, 0.25).normalize(), col(t), sway, r);
      }
    }
  }
}

// A cylinder between two points (the downpipes), for the kit (seen only).
function pipeGeo(a, b, rad = PIPE.r) {
  const len = a.distanceTo(b), g = new THREE.CylinderGeometry(rad, rad, len, 10, 1, false);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}

// Dresses building b (in its own space: hx, hz half its size, top the terrace, h the parapet's top, T the
// walls' thickness; sx the stair side, -1 west / 1 east; windows: per face, [u0, u1, y0, y1] of each window
// and door). Adds the planters and pipes to the kit; returns the plants (one mesh, seen only).
export function dressBuilding(kit, M, b, { hx, hz, top, h, T, sx, windows }) {
  const P = mats(M), r = rng(b.name.length * 977 + 13), plants = [];
  const coping = h + 0.12;
  // ---- planters ----
  const planter = (x0, z0, x1, z1, y, n) => {
    const R = PLANTER;
    kit.box(P.planter, x0, y, z0, x1, y + R.h - R.rim, z1);
    kit.box(P.cap, x0 - 0.02, y + R.h - R.rim, z0 - 0.02, x1 + 0.02, y + R.h, z1 + 0.02, true);
    kit.box(P.soil, x0 + R.rim, y + R.h - R.soil, z0 + R.rim, x1 - R.rim, y + R.h - 0.02, z1 - R.rim, true);
    const along = x1 - x0 > z1 - z0, L = Math.max(x1 - x0, z1 - z0);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, cx = along ? x0 + L * t : (x0 + x1) / 2, cz = along ? (z0 + z1) / 2 : z0 + L * t;
      const g = bushGeometry({ name: 'planter', h: 0.62 + r() * 0.25, w: 0.42 + r() * 0.12, masses: 5 }, 400 + Math.floor(r() * 9999), { detail: 1, cards: 40 });
      g.rotateY(r() * 6.28); g.translate(cx, y + R.h - 0.1, cz);
      plants.push(g);
    }
  };
  const ix = hx - T - 0.05, iz = hz - T - 0.05, D = PLANTER.d;
  // On the terrace: along the parapet away from the stairs, and along the long sides' far halves.
  const far = -sx; // (the side away from the stairs)
  for (const zc of [-hz * 0.62, -hz * 0.25, hz * 0.25, hz * 0.62]) {
    const x0 = far > 0 ? ix - D : -ix, x1 = far > 0 ? ix : -ix + D;
    planter(x0, zc - 0.8, x1, zc + 0.8, top, 2);
  }
  for (const zs of [-1, 1]) for (const k of [0.05, 0.4, 0.72]) {
    const xc = far * hx * k, z0 = zs < 0 ? -iz : iz - D, z1 = zs < 0 ? -iz + D : iz;
    planter(xc - 0.8, z0, xc + 0.8, z1, top, 2);
  }
  // Either side of each ground-floor door, out on the pavement.
  for (const [f, u] of b.doors ?? []) for (const s of [-1, 1]) {
    const a = u + s * 1.55, w = 0.55, o = 0.05;
    if (f === 'n') planter(a - w, -hz - o - D, a + w, -hz - o, 0, 1);
    if (f === 's') planter(a - w, hz + o, a + w, hz + o + D, 0, 1);
    if (f === 'e') planter(hx + o, a - w, hx + o + D, a + w, 0, 1);
    if (f === 'w') planter(-hx - o - D, a - w, -hx - o, a + w, 0, 1);
  }
  // ---- ivy over the parapet ----
  const ivy = new PlantBuilder();
  const winTop = (f, u0, u1) => Math.max(0.5, ...(windows[f] ?? []).filter((w) => w[0] < u1 + 0.3 && w[1] > u0 - 0.3).map((w) => w[3] + 0.25));
  const patches = [['s', -5.2, 2.6], ['s', 3.6, 3.2], ['n', 4.6, 2.4], ['n', -1.0, 1.8], [far > 0 ? 'e' : 'w', -2.4, 3.0], [far > 0 ? 'e' : 'w', 3.8, 2.0]];
  for (const [f, u, pw] of patches) {
    const len = f === 'n' || f === 's' ? hx : hz - T, uu = THREE.MathUtils.clamp(u, -len + pw / 2 + 0.3, len - pw / 2 - 0.3);
    ivyPatch(ivy, faceFrame(f, hx, hz), uu, pw, coping, T, winTop(f, uu - pw / 2, uu + pw / 2), r);
  }
  plants.push(ivy.geometry());
  // ---- gutters and downpipes, on the long faces (n and s) ----
  for (const f of ['n', 's']) {
    const F = faceFrame(f, hx, hz), G = PIPE.gutter, gy = h - 0.04, zs = f === 'n' ? -1 : 1;
    // the gutter: a channel just under the coping's overhang, the whole face long, with end caps and brackets
    const zin = zs * hz, zout = zs * (hz + G.w);
    const z0 = Math.min(zin, zout), z1 = Math.max(zin, zout);
    kit.box(P.pipe, -hx - 0.05, gy - G.h, z0, hx + 0.05, gy - G.h + 0.015, z1, true);
    kit.box(P.pipe, -hx - 0.05, gy - G.h, f === 'n' ? z0 : z1 - 0.015, hx + 0.05, gy, f === 'n' ? z0 + 0.015 : z1, true);
    for (const ex of [-hx - 0.05, hx + 0.035]) kit.box(P.pipe, ex, gy - G.h, z0, ex + 0.015, gy - 0.02, z1, true);
    for (let x = -hx + 0.4; x <= hx - 0.3; x += 0.9) kit.box(P.pipe, x - 0.015, gy - G.h - 0.02, z0, x + 0.015, gy - G.h + 0.02, z1, true);
    // the downpipes: near each end and one between windows, clear of doors and windows
    const wins = windows[f] ?? [], clear = (u) => !wins.some((w) => u > w[0] - 0.25 && u < w[1] + 0.25);
    const spots = [-hx + 0.75, hx - 0.75, f === 'n' ? -hx / 2 : hx / 2].filter(clear);
    for (const u of spots) {
      const o = G.w / 2, top0 = F.p(u, gy - G.h, o), elbow = F.p(u, gy - G.h - 0.18, o), wallTop = F.p(u, gy - G.h - 0.42, PIPE.off);
      kit.geo(P.pipe, pipeGeo(top0, elbow)); kit.geo(P.pipe, pipeGeo(elbow, wallTop));
      const foot = F.p(u, 0.32, PIPE.off), shoe = F.p(u, 0.12, PIPE.off + 0.16);
      kit.geo(P.pipe, pipeGeo(wallTop, foot)); kit.geo(P.pipe, pipeGeo(foot, shoe));
      for (let y = foot.y + 0.4; y < wallTop.y - 0.2; y += PIPE.clip) {
        const c = F.p(u, y, PIPE.off), a = F.p(u, y, 0);
        kit.geo(P.pipe, pipeGeo(a.clone().addScaledVector(F.s, -0.07), a.clone().addScaledVector(F.s, 0.07), 0.012));
        kit.geo(P.pipe, pipeGeo(c.clone().add(new THREE.Vector3(0, -0.03, 0)), c.clone().add(new THREE.Vector3(0, 0.03, 0)), PIPE.r + 0.012));
      }
    }
  }
  const g = mergeGeometries(plants, false), mesh = new THREE.Mesh(g, plantMaterial());
  mesh.name = 'greenery_' + b.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.ghost = true;
  return mesh;
}
