// Dessert, Phase 8 step 4: mud and wet ground. Wet round the wells (ragged, with spilled tongues), dry away from
// them; mud tracks along the lanes that reach a well, fading with distance; the wetness map is what the shaders
// read; the ground, lanes and ground marks get wet and puddles, everything standing gets a damp band (most on
// mud-brick, none on roofs); no mesh is added or moved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as P from '../src/world/dessert/masterplan.js';
import { buildDessert } from '../src/world/dessert/index.js';
import { MUD, wells, wetAt } from '../src/world/dessert/mud.js';
import { lookMaterials } from '../src/world/dessert/look.js';
import { materials as buildingMaterials } from '../src/world/dessert/buildings.js';

const V = buildDessert(new THREE.Scene());
const W = wells();

function compiled(mat) {
  const L = THREE.ShaderLib.physical, sh = { uniforms: THREE.UniformsUtils.clone(L.uniforms), vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
  mat.onBeforeCompile(sh);
  return sh;
}

test('wet round the wells: soaked by the paving, a ragged edge with spilled tongues, dry further out', () => {
  assert.equal(W.length, 2);
  for (const q of W) {
    const at = (d, a) => wetAt(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d);
    const ring = (d) => Array.from({ length: 72 }, (_, i) => at(d, (i / 72) * Math.PI * 2));
    assert.ok(ring(q.pave + 0.1).every((w) => w > 0.9), `${q.id}: soaked just past the paving`);
    const mid = ring(3.6), wetSome = mid.filter((w) => w > 0.3).length, drySome = mid.filter((w) => w < 0.05).length;
    assert.ok(wetSome > 3 && drySome > 10, `${q.id}: tongues of spilled water at 3.6 m (${wetSome} wet, ${drySome} dry)`);
  }
  // away from the wells and their lanes: dry
  for (const [x, y] of [[0, 0], [10, 10], [-10, 5], [5, -8]]) assert.equal(wetAt(x, y), 0);
});

test('mud tracks: along the lane from a well, two wet tracks, fading over the length', () => {
  // the well path ends at WELL01: walk back along it
  const path = P.lanePaths(P.LANES.find((l) => l.id === 'WELLPATH'))[0], q = W[0];
  const near = path.reduce((b, p, i) => (Math.hypot(p[0] - q.x, p[1] - q.y) < Math.hypot(path[b][0] - q.x, path[b][1] - q.y) ? i : b), 0);
  // a point d metres back along the path from the well, and the path's direction there
  const back = (d) => {
    let left = d, i = near;
    while (i > 0) {
      const [ax, ay] = path[i], [bx, by] = path[i - 1], L = Math.hypot(bx - ax, by - ay);
      if (left <= L) { const t = left / L; return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, nx: -(by - ay) / L, ny: (bx - ax) / L }; }
      left -= L; i--;
    }
    return null;
  };
  const p = back(MUD.well.spill + 1.2), o = MUD.tracks.offset;
  assert.ok(p, 'the path runs back from the well');
  const track = wetAt(p.x + p.nx * o, p.y + p.ny * o), between = wetAt(p.x, p.y);
  assert.ok(track > 0.4 && track > between + 0.15, `a wet track (${track.toFixed(2)}) beside a damper middle (${between.toFixed(2)})`);
  assert.ok(between > 0.1, 'the lane damp between the tracks');
  const far = back(MUD.tracks.length + 1.5);
  if (far) assert.ok(wetAt(far.x + far.nx * o, far.y + far.ny * o) < 0.05, 'dry again further along');
});

test('the wetness map is the wetness the shaders read', () => {
  const t = V.mud.wet, [x0, z0, inv] = t.userData.box, S = t.image.width;
  assert.equal(S, MUD.texture);
  for (const q of W) for (const [dx, dy] of [[2.2, 0], [0, -2.2], [-3, 1], [6, 6]]) {
    const x = q.x + dx, y = q.y + dy, i = Math.floor((x - x0) * inv * S), j = Math.floor((-y - z0) * inv * S);
    assert.ok(Math.abs(t.image.data[j * S + i] / 255 - wetAt(x, y)) < 0.12, `${q.id} +${dx},${dy}`);
  }
  let wet = 0; for (const v of t.image.data) if (v > 0) wet++;
  assert.ok(wet > 0 && wet / t.image.data.length < 0.08, 'wet only round the wells');
});

test('the shaders: wet ground and lanes with puddles; damp feet, most on mud-brick, none on roofs; nothing added', () => {
  const g = V.terrain.ground.material, lane = Object.values(V.roads.meshes).flat()[0].material;
  for (const m of [g, lane]) {
    assert.ok(m.customProgramCacheKey().endsWith('-mud'));
    const sh = compiled(m);
    assert.ok(sh.fragmentShader.includes('sandWetK = smoothstep') && sh.fragmentShader.includes('mudPuddle') && sh.uniforms.uWet.value === V.mud.wet);
    assert.ok(/roughnessFactor = mix\( mix\( roughnessFactor/.test(sh.fragmentShader), 'wet is smoother');
  }
  const F = lookMaterials(buildingMaterials()), amount = (m) => m.userData.damp.uDamp.value.y;
  assert.equal(amount(F.roof), 0);
  assert.ok(amount(F.mudbrick) > amount(F.plaster) && amount(F.plaster) > amount(F.sandstone), 'mud-brick wicks most, stone least');
  for (const m of V.sand.dusted) {
    assert.ok(m.userData.damp && m.customProgramCacheKey().endsWith('-damp'));
    assert.ok(compiled(m).fragmentShader.includes('the tide mark'));
  }
  assert.ok(V.mud.marks.length > 0 && V.mud.marks.every((m) => m.transparent && m.customProgramCacheKey() === 'dessert-mark-mud'), 'the ground marks get wet');
  // no new meshes: the same count as without the mud
  const count = (root) => { let n = 0; root.traverse((m) => { if (m.isMesh) n++; }); return n; };
  assert.equal(count(V.root), count(buildDessert(new THREE.Scene(), { mud: false }).root));
});
