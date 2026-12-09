// Dessert, Phase 8 step 6: wind and life. The trees, plants, cloth and wires move on the graphics card (each of
// their corners carries how far it moves: windA), with what earlier steps put in their materials, their shadows
// moving with them, and nothing solid moving where you could touch it; sand blows along the open ground, birds
// circle high; a dust storm is the same, stronger, in a brown haze. Nothing is added to what is solid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildDessert } from '../src/world/dessert/index.js';
import { WIND, weatherFor, windMaterial, windDepthMaterial } from '../src/world/dessert/wind.js';
import { AIR } from '../src/world/dessert/air.js';
import { SKY } from '../src/world/dessert/sky.js';
import { LIGHT } from '../src/world/dessert/look.js';

const V = buildDessert(new THREE.Scene());
V.root.updateMatrixWorld(true);
const meshes = (o) => { const a = []; o?.traverse((m) => m.isMesh && a.push(m)); return a; };
const at = (m, i) => new THREE.Vector3().fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld);
const A = (m, i) => Array.from({ length: 4 }, (_, k) => m.geometry.attributes.windA.array[i * 4 + k]);
const most = 1.14 * 1.3; // (the most the swing and the gusts take a bend: see WIND_GLSL)

test('what moves: the trees, plants, stall cloths, awnings and wires; nothing else', () => {
  const moved = V.wind.moved, names = moved.map((m) => m.name).join(' ');
  for (const k of ['_TRUNK_bark', '_FRONDS_frond', '_CANOPY_leaf', 'VEGETATION_BATCH_leaf', 'PERIMETER_BATCH_leaf', '_CANOPY_cloth', '_DETAILS_cloth', 'WIRES_wire', 'SHRUB_leaf']) assert.ok(names.includes(k), `${k} moves`);
  for (const m of moved) {
    assert.ok(m.geometry.attributes.windA?.count === m.geometry.attributes.position.count, `${m.name}: a weight per corner`);
    assert.ok(m.material.userData.wind && m.customDepthMaterial === windDepthMaterial(), `${m.name}: moving, and its shadow too`);
  }
  // nothing else carries the wind: the buildings, the ground, the lanes, the market's counters
  const set = new Set(moved);
  for (const m of meshes(V.root)) if (!set.has(m)) assert.ok(!m.geometry.attributes.windA && !m.material.userData.wind, `${m.name} stays still`);
  assert.equal(meshes(V.root.getObjectByName('BUILDINGS')).filter((m) => m.userData.wind).length, 2, 'of the buildings, only the two cloth awnings');
});

test('nothing solid moves where you can touch it; the moving parts stay joined', () => {
  for (const m of V.wind.moved.filter((q) => !q.userData.ghost)) {
    assert.match(m.name, /_TRUNK_bark$/, `${m.name}: the only solid thing that moves is a trunk`);
    const foot = m.parent.parent.getWorldPosition(new THREE.Vector3()).y;
    for (let i = 0; i < m.geometry.attributes.position.count; i++) if (at(m, i).y < foot + 2.2) assert.ok(A(m, i)[0] * most * WIND.strength < 0.02, `${m.name}: within 2 cm up to head height`);
  }
  // a palm: its crown goes with its trunk's top; its fronds flutter most at their tips; its foot stays
  const palm = V.root.getObjectByName('T01'), part = (c) => meshes(palm).find((m) => m.parent.userData.component === c);
  const trunk = part('TRUNK'), fronds = part('FRONDS'), crown = part('CROWN');
  const topBend = Math.max(...Array.from({ length: trunk.geometry.attributes.position.count }, (_, i) => A(trunk, i)[0]));
  assert.ok(Math.abs(A(crown, 0)[0] - topBend) < 0.02 && topBend > 0.1 && topBend * most < 0.4, `the crown bends with the trunk's top (${topBend.toFixed(2)} m)`);
  const fl = Array.from({ length: fronds.geometry.attributes.position.count }, (_, i) => A(fronds, i)[1]);
  assert.ok(Math.min(...fl) < 0.01 && Math.max(...fl) > 0.08, 'fronds still at the crown, fluttering at the tips');
  // the wires: still at the poles, swinging most in the middle
  for (const w of meshes(V.root.getObjectByName('WIRES'))) {
    const b = Array.from({ length: w.geometry.attributes.position.count }, (_, i) => A(w, i)[0]);
    assert.ok(Math.min(...b) < 0.005 && Math.abs(Math.max(...b) - WIND.wires.swing) < 0.005, `${w.name}: fixed at the insulators`);
  }
  // a stall's cloth: still along the frame, billowing in the middle, the valance flapping at its hem
  const cloth = meshes(V.root.getObjectByName('MARKET')).find((m) => /_CANOPY_cloth/.test(m.name));
  const f = Array.from({ length: cloth.geometry.attributes.position.count }, (_, i) => A(cloth, i)[1]);
  assert.ok(f.filter((x) => x < 1e-4).length > 20 && Math.abs(Math.max(...f) - WIND.cloth.valance) < 1e-6, 'cloth fixed at the frame, the valance free');
  // the plants: still at their feet
  const veg = V.root.getObjectByName('VEGETATION_BATCH').children.find((m) => /leaf/.test(m.name));
  const low = Array.from({ length: veg.geometry.attributes.position.count }, (_, i) => i).filter((i) => A(veg, i)[1] === 0).length;
  assert.ok(low > 10, 'plants rooted');
});

test('the moving materials keep what earlier steps put in them', () => {
  const leaf = V.wind.moved.find((m) => /_CANOPY_leaf/.test(m.name)).material, src = leaf.userData.windOf;
  assert.ok(src && src !== leaf && windMaterial(src) === leaf, 'one moving copy per material');
  assert.equal(leaf.customProgramCacheKey(), `${src.customProgramCacheKey()}-wind`);
  const L = THREE.ShaderLib.physical, sh = { uniforms: THREE.UniformsUtils.clone(L.uniforms), vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
  leaf.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /dessertWind\( wP, windA \)/);
  if (src.userData.dust) assert.ok(sh.uniforms.uDustHeight, 'the sand line and the dusting still on');
  const D = THREE.ShaderLib.depth, dsh = { uniforms: {}, vertexShader: D.vertexShader, fragmentShader: D.fragmentShader };
  windDepthMaterial().onBeforeCompile(dsh);
  assert.match(dsh.vertexShader, /dessertWind/, 'the shadows move the same way');
});

test('blowing sand and birds: seen only, round you; sand only on the open ground', () => {
  for (const o of [V.wind.streaks, V.wind.grains, V.wind.birds]) {
    assert.deepEqual({ ghost: o.userData.ghost, noAO: o.userData.noAO, phase: o.userData.phase }, { ghost: true, noAO: true, phase: 8 }, o.name);
    assert.equal(o.frustumCulled, false);
    const hits = []; o.raycast(new THREE.Raycaster(), hits); assert.equal(hits.length, 0, `${o.name}: not picked`);
  }
  assert.equal(V.wind.grains.geometry.getAttribute('seed').count, WIND.grains.count);
  // the open-ground map: open on the market square, closed in a building and past the edge
  const t = V.wind.ground, [x0, z0, inv] = t.userData.box, S = t.image.width;
  const open = (x, y) => t.image.data[(Math.floor((-y - z0) * inv * S) * S + Math.floor((x - x0) * inv * S)) * 4 + 1] > 127;
  const mk = V.publicSpaces ? V.root.getObjectByName('MARKET_SQUARE').getWorldPosition(new THREE.Vector3()) : null;
  assert.ok(open(mk.x, -mk.z), 'the market square is open ground');
  const b = V.root.getObjectByName('BUILDINGS').getObjectsByProperty('isGroup', true).find((g) => /^B\d\d$/.test(g.name)).getWorldPosition(new THREE.Vector3());
  assert.ok(!open(b.x, -b.z), 'not inside a building');
  assert.ok(!open(x0 + 0.5, -z0 - 0.5), 'not past the edge');
  // still: no wind
  const still = buildDessert(new THREE.Scene(), { wind: false });
  assert.equal(still.wind, null);
  assert.ok(meshes(still.root).every((m) => !m.geometry.attributes.windA), 'nothing moves');
  assert.equal(meshes(still.root).filter((m) => m.userData.ghost !== true).length, meshes(V.root).filter((m) => m.userData.ghost !== true).length, 'nothing solid added');
});

test('a dust storm: the same, stronger, in a brown haze; the clear day as before', () => {
  const clear = weatherFor('clear'), storm = weatherFor('storm');
  assert.deepEqual(clear, { name: 'clear', wind: WIND, air: AIR, sky: SKY, light: LIGHT });
  assert.equal(weatherFor('hail').name, 'clear');
  assert.ok(storm.wind.strength > 2 && storm.wind.grains.count > WIND.grains.count && storm.wind.streaks.alpha > WIND.streaks.alpha, 'stronger wind, more sand');
  assert.equal(storm.wind.birds.count, 0, 'no birds');
  assert.ok(storm.air.fog.density > AIR.fog.density * 3 && storm.air.fog.height > AIR.fog.height, 'thicker, deeper ground fog');
  assert.ok(storm.sky.haze.density > SKY.haze.density * 4 && storm.sky.haze.top > SKY.haze.top, 'the haze swallows the distance and most of the sky');
  assert.ok(storm.light.sun.intensity < LIGHT.sun.intensity / 2 && storm.light.shadow.radius > LIGHT.shadow.radius, 'a dim sun, soft shadows');
  assert.equal(storm.wind.trees.palm, WIND.trees.palm, '(the rest as the clear day)');
  const S = buildDessert(new THREE.Scene(), { weather: 'storm' });
  assert.equal(S.wind.birds, null);
  assert.equal(S.dust.geometry.getAttribute('seed').count, storm.air.dust.count);
});

test('wired into the game: Settings > Dessert weather, read at load, in the fog, light, sky and shafts', () => {
  const m = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(m, /dessertWeatherFor\(settings\.weather === 'storm' \? 'storm' : 'clear'\)/);
  assert.match(m, /buildDessert\(scene, \{ weather: DESSERT_WEATHER\.name \}\)/);
  assert.match(m, /applyDessertLight\(field, scene, renderer, DESSERT_WEATHER\.light\)/);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /data-weather="clear"/); assert.match(html, /data-weather="storm"/);
  assert.match(readFileSync(new URL('../src/settings.js', import.meta.url), 'utf8'), /weather: 'clear'/);
  assert.match(readFileSync(new URL('../src/ui/settingsMenu.js', import.meta.url), 'utf8'), /\[data-weather\]/);
});
