// Character × equipment fitting (src/player/fitprofile.js) on made-up bodies: slim, bulky, tall, short,
// small and big heads. The gear is a box-shaped shell; the body a cylinder torso and an egg-shaped head.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { placeHelmet, placeArmor, bounded, shellCells, coveredPoints, fitProfile, FIT_DEFAULTS, CHARACTER_FIT, GEAR_FIT, PAIR_FIT } from '../src/player/fitprofile.js';

const BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftArm', 'RightArm'];
const attr = (a) => ({ getComponent: (i, j) => a[i * 4 + j] });

// A body: torso an elliptic cylinder (width w, depth d) from the hips to the neck; head an egg of width hw.
function body({ w = 34, d = 22, hips = 100, neck = 150, hw = 16, hh = 24 }) {
  const pos = [], nor = [], si = [], sw = [], main = [];
  const b = (n) => BONES.indexOf(n);
  for (let y = hips; y <= neck; y += 2) for (let a = 0; a < 64; a++) {
    const t = (a / 64) * Math.PI * 2, x = Math.cos(t) * w / 2, z = Math.sin(t) * d / 2, n = new THREE.Vector3(x / (w / 2) ** 2, 0, z / (d / 2) ** 2).normalize();
    pos.push(x, y, z); nor.push(n.x, n.y, n.z);
    const bone = y < hips + (neck - hips) * 0.33 ? 'Spine' : y < hips + (neck - hips) * 0.66 ? 'Spine1' : 'Spine2';
    si.push(b(bone), 0, 0, 0); sw.push(1, 0, 0, 0); main.push(b(bone));
  }
  const at = { Hips: new THREE.Vector3(0, hips, 0), Spine2: new THREE.Vector3(0, hips + (neck - hips) * 0.7, 0), Neck: new THREE.Vector3(0, neck, 0),
    LeftArm: new THREE.Vector3(w / 2 + 4, neck - 6, 0), RightArm: new THREE.Vector3(-w / 2 - 4, neck - 6, 0) };
  const hp = [], hn = [];
  const hc = new THREE.Vector3(0, neck + 4 + hh / 2, 0), r = new THREE.Vector3(hw / 2, hh / 2, hw * 0.6);
  for (let i = 0; i < 24; i++) for (let j = 0; j < 48; j++) {
    const u = (i / 23) * Math.PI, v = (j / 48) * Math.PI * 2;
    const p = new THREE.Vector3(Math.sin(u) * Math.cos(v) * r.x, Math.cos(u) * r.y, Math.sin(u) * Math.sin(v) * r.z);
    const n = new THREE.Vector3(p.x / r.x ** 2, p.y / r.y ** 2, p.z / r.z ** 2).normalize();
    hp.push(p.x + hc.x, p.y + hc.y, p.z + hc.z); hn.push(n.x, n.y, n.z);
  }
  const D = { n: main.length, pos: new Float32Array(pos), nor: new Float32Array(nor), si: attr(si), sw: attr(sw), main, name: BONES,
    bones: Object.fromEntries(BONES.map((n, i) => [n, i])), at };
  const top = hc.y + r.y;
  return {
    D, hc, r,
    head: { top, neckY: neck, h: top - neck, w: hw, d: hw * 1.2, c: new THREE.Vector3(0, 0, 0), pts: new Float32Array(hp), nor: new Float32Array(hn) },
    torso: { chestY: at.Spine2.y, chestW: w, chestD: d, chestCz: 0, shoulderW: w + 8, h: neck - hips, neckY: neck, hipsY: hips, idx: main.map((_, i) => i), arms: [] },
  };
}
// A shell: points on a box's surface, bottom at y = 0 (its own size: 1 x 1.2 x 1.1).
function shell(sx = 1, sy = 1.2, sz = 1.1) {
  const P = [];
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
    const a = i / 10, b = j / 10;
    P.push((a - 0.5) * sx, b * sy, -sz / 2, (a - 0.5) * sx, b * sy, sz / 2, -sx / 2, b * sy, (a - 0.5) * sz, sx / 2, b * sy, (a - 0.5) * sz, (a - 0.5) * sx, sy, (b - 0.5) * sz);
  }
  const P0 = new Float32Array(P), bb = new THREE.Box3().setFromArray(P0);
  return { P0, bb, size: bb.getSize(new THREE.Vector3()) };
}
const box = (P) => new THREE.Box3().setFromArray(P);
const helm = (o = {}) => ({ ...FIT_DEFAULTS.helmet, ...o });
const vest = (o = {}) => ({ ...FIT_DEFAULTS.armor, ...o });

test('gear fit: the three scales stay within aniso of their average', () => {
  const k = bounded([1, 2, 4], 0.1), avg = Math.cbrt(8);
  for (const v of k) assert.ok(v >= avg * 0.9 - 1e-9 && v <= avg * 1.1 + 1e-9);
  assert.deepEqual(bounded([2, 2, 2], 0.1), [2, 2, 2]);
});

test('gear fit: a helmet is sized to the head: bigger head, bigger helmet; top just over the head', () => {
  const G = shell();
  const small = body({ hw: 14, hh: 21 }), big = body({ hw: 19, hh: 27 });
  const a = box(placeHelmet(small, G, G.P0, helm()).P), b = box(placeHelmet(big, G, G.P0, helm()).P);
  const wa = a.max.x - a.min.x, wb = b.max.x - b.min.x;
  assert.ok(wb / wa > 1.2 && wb / wa < 1.5, `width ratio ${wb / wa}`); // the heads differ by 19 / 14 = 1.36
  for (const [B, M] of [[a, small], [b, big]]) {
    assert.ok(B.max.y > M.head.top && B.max.y < M.head.top + M.head.h * 0.08, 'top just over the head (not floating)');
    assert.ok(B.max.x - B.min.x > M.head.w, 'wider than the head');
    const s = B.getSize(new THREE.Vector3()), k = [s.x / G.size.x, s.y / G.size.y, s.z / G.size.z], avg = Math.cbrt(k[0] * k[1] * k[2]);
    for (const v of k) assert.ok(Math.abs(v / avg - 1) <= FIT_DEFAULTS.helmet.aniso + 0.01, 'not stretched');
  }
});

test('gear fit: an open helmet is kept off the face (nothing inside the head)', () => {
  const G = shell(0.8, 1.0, 0.9), M = body({ hw: 18, hh: 24 });
  const { P } = placeHelmet(M, G, G.P0, helm({ push: true, ease: [0.9, 0.9, 0.9] })); // (made too small on purpose)
  let inside = 0;
  for (let i = 0; i < P.length; i += 3) {
    const x = (P[i] - M.hc.x) / M.r.x, y = (P[i + 1] - M.hc.y) / M.r.y, z = (P[i + 2] - M.hc.z) / M.r.z;
    if (x * x + y * y + z * z < 0.97) inside++;
  }
  assert.ok(inside / (P.length / 3) < 0.03, `${inside} points inside the head`);
});

test('gear fit: armour follows the build: slim, bulky, tall, short', () => {
  const G = shell(1.4, 1.9, 1.3);
  const fit = (o) => { const M = body(o); return { M, B: box(placeArmor(M, G, G.P0, vest()).P) }; };
  const slim = fit({ w: 28, d: 18 }), bulky = fit({ w: 44, d: 30 }), tall = fit({ hips: 100, neck: 165 }), short = fit({ hips: 80, neck: 118, w: 40, d: 27 });
  const W = (f) => f.B.max.x - f.B.min.x, H = (f) => f.B.max.y - f.B.min.y;
  assert.ok(W(bulky) > W(slim) * 1.25, 'bulky: wider armour');
  assert.ok(H(tall) > H(short) * 1.1, 'tall: taller armour');
  for (const f of [slim, bulky, tall, short]) {
    const T = f.M.torso;
    assert.ok(Math.abs(f.B.max.y - (T.neckY + T.h * FIT_DEFAULTS.armor.top)) < 0.5, 'top at the base of the neck');
    assert.ok(W(f) >= T.chestW, 'at least as wide as the chest');
    // Nothing inside the torso.
    const P = placeArmor(f.M, G, G.P0, vest()).P;
    let inside = 0;
    for (let i = 0; i < P.length; i += 3) {
      if (P[i + 1] < T.hipsY || P[i + 1] > T.neckY) continue;
      const x = P[i] / (T.chestW / 2), z = P[i + 2] / (T.chestD / 2);
      if (x * x + z * z < 0.95) inside++;
    }
    assert.equal(inside, 0);
    const s = f.B.getSize(new THREE.Vector3()), k = [s.x / G.size.x, s.y / G.size.y, s.z / G.size.z], avg = Math.cbrt(k[0] * k[1] * k[2]);
    for (const v of k) assert.ok(Math.abs(v / avg - 1) <= FIT_DEFAULTS.armor.aniso + 0.06, `not stretched (${k.map((x) => x.toFixed(3))})`);
  }
});

test('gear fit: armour is skinned to the torso only', () => {
  const G = shell(1.4, 1.9, 1.3), M = body({});
  const { SI, SW } = placeArmor(M, G, G.P0, vest());
  for (let i = 0; i < SW.length; i += 4) {
    assert.ok(Math.abs(SW[i] + SW[i + 1] + SW[i + 2] + SW[i + 3] - 1) < 1e-5);
    for (let j = 0; j < 4; j++) if (SW[i + j] > 0) assert.ok(!/Arm/.test(BONES[SI[i + j]]));
  }
});

test('gear fit: profiles layer: defaults, then character, then item, then the pair', () => {
  CHARACTER_FIT.testbody = { helmet: { gap: 0.05 } };
  GEAR_FIT.testhelm = { helmet: { gap: 0.07, head: 'hide' } };
  assert.equal(fitProfile('testbody', 'helmet1', 'helmet').gap, 0.05);
  assert.equal(fitProfile('testbody', 'testhelm', 'helmet').gap, 0.07);
  PAIR_FIT['testbody|testhelm'] = { helmet: { gap: 0.09 } };
  const p = fitProfile('testbody', 'testhelm', 'helmet');
  assert.equal(p.gap, 0.09); assert.equal(p.head, 'hide'); assert.deepEqual(p.ease, FIT_DEFAULTS.helmet.ease);
  assert.equal(fitProfile('soldier', 'helmet5', 'helmet').push, true);
  assert.equal(fitProfile('soldier', 'helmet1', 'helmet').head, 'cut');
  delete CHARACTER_FIT.testbody; delete GEAR_FIT.testhelm; delete PAIR_FIT['testbody|testhelm'];
});

// A box-shaped helmet as triangles, open at the bottom; with a window in the front (the face) if `visor`.
function boxHelmet(c, half, bottom, top, visor) {
  const T = [], N = 12, q = (a, b, cc, d) => T.push(...a, ...b, ...cc, ...a, ...cc, ...d);
  const [hx, hz] = half;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const u0 = i / N, u1 = (i + 1) / N, v0 = j / N, v1 = (j + 1) / N, y = (v) => bottom + (top - bottom) * v, xs = (u) => c.x - hx + 2 * hx * u, zs = (u) => c.z - hz + 2 * hz * u;
    const open = visor && u0 >= 0.25 && u1 <= 0.75 && v1 <= 0.55;
    if (!open) q([xs(u0), y(v0), c.z + hz], [xs(u1), y(v0), c.z + hz], [xs(u1), y(v1), c.z + hz], [xs(u0), y(v1), c.z + hz]);
    q([xs(u0), y(v0), c.z - hz], [xs(u1), y(v0), c.z - hz], [xs(u1), y(v1), c.z - hz], [xs(u0), y(v1), c.z - hz]);
    q([c.x - hx, y(v0), zs(u0)], [c.x - hx, y(v0), zs(u1)], [c.x - hx, y(v1), zs(u1)], [c.x - hx, y(v1), zs(u0)]);
    q([c.x + hx, y(v0), zs(u0)], [c.x + hx, y(v0), zs(u1)], [c.x + hx, y(v1), zs(u1)], [c.x + hx, y(v1), zs(u0)]);
    q([xs(u0), top, zs(v0)], [xs(u1), top, zs(v0)], [xs(u1), top, zs(v1)], [xs(u0), top, zs(v1)]);
  }
  return new Float32Array(T);
}
const at = (M, x, y, z) => { // (a point of the made-up head at unit-sphere direction x, y, z)
  const v = new THREE.Vector3(x, y, z).normalize();
  return [M.hc.x + v.x * M.r.x, M.hc.y + v.y * M.r.y, M.hc.z + v.z * M.r.z];
};

test('gear fit: under a helmet, only what it covers is left out: the face in a visor, the neck below it show', () => {
  const M = body({ hw: 16, hh: 24 }), H = M.head, p = FIT_DEFAULTS.helmet;
  const pts = [
    at(M, 0, 1, 0), // the crown: under the shell
    at(M, -1, 0.3, 0), // the side of the head
    at(M, 0, -0.1, 1), // the face, in the window
    at(M, 0, -0.95, -0.3), // under the chin and the nape, below the rim
  ];
  const pos = new Float32Array(pts.flat());
  const half = [M.r.x * 1.15, M.r.z * 1.15], bottom = M.hc.y - M.r.y * 0.35, top = H.top + H.h * 0.04;
  const open = coveredPoints(pos, pts.length, H, shellCells(boxHelmet(M.hc, half, bottom, top, true), H.w / 48), p);
  assert.deepEqual([...open], [1, 1, 0, 0], 'open-faced: the face and the neck show');
  const closed = coveredPoints(pos, pts.length, H, shellCells(boxHelmet(M.hc, half, bottom, top, false), H.w / 48), p);
  assert.deepEqual([...closed], [1, 1, 1, 0], 'closed: the face is covered, the neck still shows');
});

test('gear fit: what pokes through a helmet is left out; hair hanging below it stays', () => {
  const M = body({ hw: 16, hh: 24 }), H = M.head, p = FIT_DEFAULTS.helmet;
  const half = [M.r.x * 1.1, M.r.z * 1.1], bottom = M.hc.y - M.r.y * 0.2, top = H.top + H.h * 0.04;
  const cells = shellCells(boxHelmet(M.hc, half, bottom, top, false), H.w / 48);
  const side = M.hc.x - half[0];
  const pts = [
    [side - H.h * 0.02, bottom + H.h * 0.1, M.hc.z], // skin just outside the side of the shell (pokes through)
    [side - H.h * 0.2, bottom - H.h * 0.2, M.hc.z], // further out below the rim (a jaw under a short helmet): stays
    [side - H.h * 0.3, M.hc.y + M.r.y * 0.4, M.hc.z], // a hair tuft well outside the dome: goes
    [M.hc.x, M.hc.y - M.r.y * 0.9, M.hc.z - M.r.z * 1.05], // hair hanging at the back, below the rim: stays
  ];
  const r = coveredPoints(new Float32Array(pts.flat()), 4, H, cells, p);
  assert.deepEqual([...r], [1, 0, 1, 0]);
});
