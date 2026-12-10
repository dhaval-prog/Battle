// Dessert, Phase 6: materials, lighting and presentation. Nothing moves or changes shape (every group's geometry
// is as phase 5 left it); the walls, roofs, doors and ground are in the desert palette; the daylight comes from
// one direction; the six presentation cameras each hold the whole settlement in frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as P from '../src/world/dessert/masterplan.js';
import { buildDessert, BASE } from '../src/world/dessert/index.js';
import { LIGHT, sunDirection, applyLight, finishOf, VIEWS } from '../src/world/dessert/look.js';
import { buildTerrain } from '../src/world/dessert/terrain.js';

const scene = new THREE.Scene();
const V = buildDessert(scene);
V.root.updateMatrixWorld(true);
const get = (name) => V.root.getObjectByName(name);

test('no geometry changed: every group is exactly as phase 5 built it', () => {
  // (a weighted sum of every vertex's world position, per top-level group, taken before phase 6)
  const PHASE5 = { TERRAIN: -31315.7, ROAD_NETWORK: 18397, BUILDINGS: 1090804.5, MARKET: 566883.6, COURTYARDS: -357654, WELLS: 920936.4, LANDSCAPING: 1055449.8, ELECTRICAL_INFRASTRUCTURE: 294924.6, ENVIRONMENTAL_OBJECTS: 54879.7 };
  const per = {}, v = new THREE.Vector3();
  V.root.traverse((m) => {
    if (!m.isMesh || m.userData.phase === 8) return; // (phase 8 adds loose sand, seen only: sand.js; it moves nothing)
    const p = m.geometry.attributes.position; let s = 0;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); s += v.x * 1.3 + v.y * 2.7 + v.z * 0.9; }
    let top = m; while (top.parent && top.parent !== V.root) top = top.parent;
    per[top.name] = (per[top.name] ?? 0) + s;
  });
  // (the buildings were rebuilt on purpose after phase 8: insides, ways up and softer forms; docs/dessert/CHANGES-1.md)
  // (and the alleys, CHANGES-3: new alley meshes in the road network, the ground levelled under them and round
  // BLDG 16B, moved 0.83 m to open one)
  for (const [k, s] of Object.entries(PHASE5)) if (!['BUILDINGS', 'TERRAIN', 'ROAD_NETWORK', 'LANDSCAPING'].includes(k)) assert.ok(Math.abs(per[k] - s) < 0.5, `${k}: ${per[k]?.toFixed(1)} (phase 5: ${s})`);
  assert.deepEqual(Object.keys(per).sort(), Object.keys(PHASE5).sort(), 'no new meshes');
});

test('the scene has its LIGHTING and CAMERAS, each camera named for its view', () => {
  assert.deepEqual(V.root.children.map((c) => c.name), ['TERRAIN', 'SITE_BOUNDARY', 'ROAD_NETWORK', 'BUILDINGS', 'MARKET', 'COURTYARDS', 'WELLS', 'LANDSCAPING', 'ELECTRICAL_INFRASTRUCTURE', 'ENVIRONMENTAL_OBJECTS', 'LIGHTING', 'CAMERAS'].filter((n) => V.root.getObjectByName(n)));
  assert.ok(get('LIGHTING') && get('CAMERAS'));
  assert.deepEqual(get('CAMERAS').children.map((c) => c.name).sort(), ['CAM_EAST', 'CAM_ISO', 'CAM_NORTH', 'CAM_SOUTH', 'CAM_TOP', 'CAM_WEST']);
  assert.equal(get('LIGHTING').children.length, 0, 'in the game the lights are its own (set from the preset)');
  const lit = buildDessert(new THREE.Scene(), { rig: true }), L = lit.root.getObjectByName('LIGHTING');
  const sun = L.getObjectByName('SUN');
  assert.ok(sun.isDirectionalLight && sun.castShadow && L.getObjectByName('SKY').isHemisphereLight, 'a viewer with no lights gets the sun and sky');
  assert.ok(sun.position.clone().normalize().distanceTo(sunDirection()) < 1e-6);
});

test('one warm late-afternoon sun, low in the west, long soft shadows', () => {
  const d = sunDirection();
  assert.ok(d.x < 0, 'from the west (late afternoon: shadows fall east)');
  const el = (Math.asin(d.y) * 180) / Math.PI;
  assert.ok(el > 18 && el < 35, `low but not near the horizon: elevation ${el.toFixed(0)}°`);
  const c = new THREE.Color(LIGHT.sun.color);
  assert.ok(c.r >= c.g && c.g > c.b, 'warm');
  assert.ok(LIGHT.shadow.radius >= 2, 'soft shadows');
  assert.ok(LIGHT.ao.radius > 0 && LIGHT.ao.blend > 0, 'ambient occlusion (and contact shadows)');
  assert.ok(LIGHT.exposure > 0.8 && LIGHT.exposure < 1.2, 'balanced');
  // the game's own lights take the preset
  const field = { sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(), offset: null, setSunOffset(v) { this.offset = v; } }, renderer = { toneMappingExposure: 0 }, s = new THREE.Scene();
  applyLight(field, s, renderer);
  assert.equal(field.sun.color.getHex(), LIGHT.sun.color);
  assert.equal(field.hemi.groundColor.getHex(), LIGHT.sky.ground);
  assert.ok(field.offset.clone().normalize().distanceTo(d) < 1e-6);
  assert.equal(s.background.getHex(), LIGHT.background);
});

test('each of the six views holds the whole settlement in frame, and looks the way its name says', () => {
  const top = new THREE.Box3().setFromObject(get('BUILDINGS')).max.y;
  const pts = V.terrain.outline.flatMap(([x, y]) => [new THREE.Vector3(x, -BASE, -y), new THREE.Vector3(x, top, -y)]);
  for (const aspect of [16 / 9, 4 / 3, 1]) {
    V.look.fit(aspect);
    for (const cam of get('CAMERAS').children) {
      assert.ok(cam.isOrthographicCamera, cam.name);
      assert.ok(Math.abs((cam.right - cam.left) / (cam.top - cam.bottom) - aspect) < 1e-6, `${cam.name} aspect`);
      const b = new THREE.Box3();
      for (const p of pts) { const q = p.clone().project(cam); assert.ok(Math.abs(q.x) <= 1 && Math.abs(q.y) <= 1 && q.z > -1 && q.z < 1, `${cam.name} (${aspect.toFixed(2)}): all in frame`); b.expandByPoint(q); }
      assert.ok(Math.max(b.max.x - b.min.x, b.max.y - b.min.y) > 1.7, `${cam.name}: the settlement fills its frame`);
    }
  }
  const dir = (name) => get(name).getWorldDirection(new THREE.Vector3());
  assert.ok(dir('CAM_TOP').distanceTo(new THREE.Vector3(0, -1, 0)) < 1e-6, 'top: straight down');
  const north = new THREE.Vector3(0, 0, -10).project(get('CAM_TOP')), south = new THREE.Vector3(0, 0, 10).project(get('CAM_TOP')), east = new THREE.Vector3(10, 0, 0).project(get('CAM_TOP'));
  assert.ok(north.y > south.y && east.x > 0, 'top: north up, east right (as the reference plan)');
  for (const [name, side] of [['CAM_NORTH', [0, 0, -1]], ['CAM_SOUTH', [0, 0, 1]], ['CAM_EAST', [1, 0, 0]], ['CAM_WEST', [-1, 0, 0]]]) {
    const s = new THREE.Vector3(...side), d = dir(name);
    assert.ok(d.dot(s) < -0.99, `${name} looks at the ${name.slice(4).toLowerCase()} face, from that side`);
    assert.ok(get(name).position.dot(s) > 0, `${name} stands on that side`);
  }
  const iso = dir('CAM_ISO');
  assert.ok(iso.y < -0.4 && iso.y > -0.8, 'iso: elevated');
  assert.equal(Object.keys(VIEWS).length, 6);
});

test('walls, roofs and doors are in the desert palette, a little different from building to building', () => {
  const finishes = new Set();
  for (const b of P.BUILDINGS) {
    const g = V.buildings.groups[b.id], f = finishOf(b);
    finishes.add(f);
    assert.equal(g.userData.finish, f);
    if (/fort|bastion|granary|gatehouse|walled yard/.test(b.type)) assert.equal(f, 'sandstone', `${b.id} is fortified: sandstone`);
    let walls = 0;
    g.traverse((m) => {
      if (!m.isMesh) return;
      assert.ok(!/_plaster/.test(m.name) || f === 'plaster', `${m.name} renamed for its finish`);
      if (/_WALLS_/.test(m.name) && !m.userData.ghost) { walls++; assert.equal(m.material, V.look.materials[f], `${m.name}: ${f}`); }
      if (/_DOORS_wood/.test(m.name)) assert.equal(m.material, V.look.materials.agedWood, `${m.name}: aged wood`);
    });
    assert.ok(walls > 0, b.id);
    // roofs slightly darker than the walls (the granary is an open yard, the lean-to roofed in boards)
    // (walls away from the ground, where they are not darkened by dust and grime)
    const mean = (re, z0 = -1) => { let s = 0, n = 0; g.traverse((m) => { if (m.isMesh && re.test(m.name)) { const c = m.geometry.attributes.color, p = m.geometry.attributes.position; for (let i = 0; i < c.count; i++) if (p.getY(i) > z0) { s += c.getX(i) + c.getY(i) + c.getZ(i); n++; } } }); return s / n; };
    if (g.getObjectByName(`${b.id}_ROOF_roof`)) assert.ok(mean(/_ROOF_roof/) < mean(/_WALLS_/, 1.2) * 0.99, `${b.id}: roof darker than walls`);
  }
  assert.deepEqual([...finishes].sort(), ['mudbrick', 'plaster', 'sandstone']);
  const n = P.BUILDINGS.filter((b) => finishOf(b) === 'mudbrick').length;
  assert.ok(n >= 5 && n <= 16, `${n} mud-brick houses`);
});

test('weathering: grime round the entrances, dust against the walls, worn ground at the doors', () => {
  // a building's walls are darker low beside its doors than high up away from them
  const g = V.buildings.groups.B09, walls = g.getObjectByName('B09_WALLS').children.find((m) => /_WALLS_/.test(m.name) && !m.userData.ghost);
  const c = walls.geometry.attributes.color, p = walls.geometry.attributes.position;
  let low = 1, n = 0;
  for (let i = 0; i < c.count; i++) if (p.getY(i) < 0.3) { low = Math.min(low, c.getX(i)); n++; }
  let high = 0; for (let i = 0; i < c.count; i++) if (p.getY(i) > 2.5) high = Math.max(high, c.getX(i));
  assert.ok(n && low < high * 0.75, 'grime at the doors');
  // the ground: against the walls paler than it was laid in phase 1, in front of the doors darker
  const before = buildTerrain().ground.geometry.attributes.color, after = V.terrain.ground.geometry.attributes.color, q = V.terrain.ground.geometry.attributes.position;
  const rects = P.BUILDINGS.map((b) => { const [cx, cy] = P.placed(b), a = (b.rot * Math.PI) / 180; return { cx, cy, c: Math.cos(a), s: Math.sin(a), hw: b.w / 2, hd: b.d / 2 }; });
  let paler = 0, near = 0, darker = 0;
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i), y = -q.getZ(i), d = Math.min(...rects.map((r) => { const dx = x - r.cx, dy = y - r.cy, u = Math.abs(dx * r.c + dy * r.s) - r.hw, v = Math.abs(-dx * r.s + dy * r.c) - r.hd; return Math.max(u, v); }));
    const lum = (c) => c.getX(i) + c.getY(i) + c.getZ(i);
    if (d > 0 && d < 0.3) { near++; if (lum(after) > lum(before)) paler++; }
    if (lum(after) < lum(before) - 0.05) darker++;
  }
  assert.ok(near > 50 && paler / near > 0.5, `dust against the walls (${paler}/${near})`);
  assert.ok(darker > 30, `worn ground at the doors (${darker} points)`);
  // rebuilding a building dresses it again
  V.buildings.rebuild('B12');
  assert.equal(V.buildings.groups.B12.userData.finish, 'sandstone');
  assert.ok(V.buildings.groups.B12.getObjectByName('B12_WALLS').children.some((m) => /_sandstone/.test(m.name)));
});
