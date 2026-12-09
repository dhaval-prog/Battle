// Dessert (Settings > Map: "Dessert"): the desert village rebuilt phase by phase from the reference
// drawings (see masterplan.js and docs/dessert/). This puts together what the phases built so far.
//
// Scene layout (every phase adds to its own group; nothing is merged across groups, so each building, lane
// and tree stays its own object to select and edit):
//   DESERT_VILLAGE
//     TERRAIN (phase 1)   SITE_BOUNDARY (phase 1)   ROAD_NETWORK (phase 2: a mesh per lane, roads.js)
//     BUILDINGS > LABELLED_BUILDINGS, UNLABELLED_BUILDINGS (phase 3: a group per building, buildings.js)
//     MARKET > MARKET_SQUARE, MARKET_WEST; COURTYARDS > COURT_C, COURT_B05; WELLS > WELL01, WELL02 (phase 4:
//       a group per stall, table, crate stack, plant and well, public.js; laid out in publicplan.js)
//     LANDSCAPING > TREES, VEGETATION, PERIMETER; ELECTRICAL_INFRASTRUCTURE > P01-P04, WIRES; ENVIRONMENTAL_OBJECTS
//       (phase 5: a group per tree, plant, edge detail, pole, wire span and object, landscape.js; laid out in
//       masterplan.js and landscapeplan.js)
//       (phase 7: the plants and edge details drawn as one batch per material: VEGETATION_BATCH, PERIMETER_BATCH)
//     (TERRAIN > TERRAIN_DRIFTS: phase 8 step 3, loose sand against the windward walls; sand.js)
//     (TERRAIN > AIR_DUST: phase 8 step 5, air.js; TERRAIN > SAND_STREAKS, SAND_GRAINS and BIRDS: step 6, wind.js;
//       with the dust, what is in the air round the village)
//     LIGHTING (phase 6: the daylight preset, and with { rig } its sun and sky), CAMERAS (phase 6: CAM_ISO, CAM_TOP,
//       CAM_NORTH, CAM_SOUTH, CAM_EAST, CAM_WEST, each fitted to the whole settlement; look.js)
// (In the game the lights are its own, set from the same preset: look.js applyLight.)
import * as THREE from 'three';
import * as P from './masterplan.js';
import { buildTerrain, BASE } from './terrain.js';
import { buildRoads } from './roads.js';
import { buildBuildings } from './buildings.js';
import { buildPublic } from './public.js';
import { buildLandscape } from './landscape.js';
import { dressVillage } from './look.js';
import { pruneShadows } from './optimise.js';
import { sandVillage } from './sand.js';
import { mudVillage } from './mud.js';
import { buildDust } from './air.js';
import { weatherFor, windVillage, groundTexture, buildStreaks, buildGrains, buildBirds } from './wind.js';
import { lookMaterials } from './look.js';
import { materials as buildingMaterials } from './buildings.js';

export { BASE };
// The site's size (m) at the chosen scale: half its width and depth, for the game's bounds and the drop.
export const DESSERT = { halfW: P.SCALES[P.SITE.use].w / 2, halfD: P.SCALES[P.SITE.use].d / 2, base: BASE };

// A plan point (x east, y north) as a three.js position on the ground.
const toThree = ([x, y], h = 0) => new THREE.Vector3(x, h, -y);

// opts: { rig } (add the preset's own sun and sky: for a viewer with no lights of its own), { aspect } (of the
// presentation cameras' frames), { sand: false } (without phase 8's sand and mud), { mud: false } (without its mud), { air: false } (without its dust),
// { wind: false } (still: nothing moves, no blowing sand, no birds): for comparison; { weather: 'storm' } (a dust storm: wind.js WEATHER).
export function buildDessert(scene, { rig = false, aspect = 16 / 9, sand: withSand = true, mud: withMud = true, air: withAir = true, wind: withWind = true, weather = 'clear' } = {}) {
  const W = weatherFor(weather);
  const root = new THREE.Group();
  root.name = 'DESERT_VILLAGE';
  const terrain = buildTerrain();
  root.add(terrain.group, terrain.boundary);
  for (const name of ['ROAD_NETWORK', 'BUILDINGS', 'MARKET', 'COURTYARDS', 'WELLS', 'LANDSCAPING', 'ELECTRICAL_INFRASTRUCTURE', 'ENVIRONMENTAL_OBJECTS']) {
    const g = new THREE.Group();
    g.name = name;
    root.add(g);
  }
  for (const name of ['LABELLED_BUILDINGS', 'UNLABELLED_BUILDINGS']) {
    const g = new THREE.Group();
    g.name = name;
    root.getObjectByName('BUILDINGS').add(g);
  }
  const roads = buildRoads(root.getObjectByName('ROAD_NETWORK'), terrain);
  const buildings = buildBuildings(root.getObjectByName('BUILDINGS'));
  const publicSpaces = buildPublic(root, terrain);
  const landscape = buildLandscape(root, terrain);
  // phase 6: materials, lighting and the presentation cameras (look.js); a rebuilt building is dressed again
  const look = dressVillage(root, { terrain, roads, buildings, baseMaterials: buildingMaterials() }, { rig, aspect });
  // phase 8 step 3: the sand (ripples, glints, no tiling), drifts against the windward walls (TERRAIN_DRIFTS, seen
  // only) and sand settled at the foot of things and on what faces up (sand.js)
  const sand = withSand ? sandVillage(root, { terrain, roads, buildings, publicSpaces, roofMaterial: buildingMaterials().roof.mat, skip: ['cloth0', 'cloth1', 'cloth2'].map((k) => buildingMaterials()[k].mat) }) : null;
  // phase 8 step 4: wet ground, puddles and mud tracks round the wells, damp at the foot of things (mud.js)
  const mud = sand && withMud ? mudVillage({ root, terrain, roads, sand, finishes: lookMaterials(buildingMaterials()) }) : null;
  // phase 8 step 5: dust motes drifting on the wind (TERRAIN > AIR_DUST; the ground fog and the light shafts are
  // the renderer's: air.js)
  const dust = withAir ? buildDust(W.air) : null;
  if (dust) terrain.group.add(dust);
  // phase 8 step 6: the wind (the trees, plants, cloth and wires move on the graphics card), sand blowing along
  // the open ground, birds circling high; in the weather's strength (wind.js)
  let wind = null;
  if (withWind) {
    const ground = groundTexture(terrain, buildings);
    wind = { weather: W.name, moved: windVillage(root, W.wind), ground, streaks: buildStreaks(ground, W.wind), grains: buildGrains(ground, W.wind), birds: buildBirds(W.wind) };
    terrain.group.add(wind.streaks, wind.grains);
    if (wind.birds) terrain.group.add(wind.birds);
  }
  if (rig && W.name !== 'clear') {
    const sun = root.getObjectByName('SUN'), sky = root.getObjectByName('SKY');
    sun.color.set(W.light.sun.color); sun.intensity = W.light.sun.intensity; sun.shadow.radius = W.light.shadow.radius;
    sky.color.set(W.light.sky.color); sky.groundColor.set(W.light.sky.ground); 
  }
  const rebuildBuilding = buildings.rebuild;
  buildings.rebuild = (id) => { rebuildBuilding(id); look.dress(id); root.updateMatrixWorld(true); pruneShadows(buildings.groups[id], terrain.heightAt); };
  scene.add(root);
  root.updateMatrixWorld(true);
  // phase 7: only what can be seen to cast a shadow is drawn into the shadow map (optimise.js); and again after a
  // rebuild
  const shadows = pruneShadows(root, terrain.heightAt);
  for (const part of [landscape, publicSpaces]) {
    const rebuild = part.rebuild;
    part.rebuild = (id) => { const g = rebuild(id); root.updateMatrixWorld(true); pruneShadows(root, terrain.heightAt); if (wind) wind.moved = windVillage(root, W.wind); return g; };
  }

  // Where you start and where the CPU soldiers start: on the lanes, facing the middle.
  const facingIn = (p) => Math.atan2(-p.x, -p.z);
  const lane = (id) => P.lanePaths(P.LANES.find((l) => l.id === id));
  const spot = (pt) => { const p = toThree(pt); p.y = terrain.heightAt(...pt); return { x: p.x, z: p.z, facing: facingIn(p) }; };
  const lane1 = lane('LANE1')[1], lane2 = lane('LANE2')[0], lane5 = lane('LANE5')[0], perim = lane('PERIM')[0];
  const spawn = spot(lane1.at(-2));
  const homes = [
    { ...spot(lane2[1]), name: 'the north alley' },
    { ...spot(lane5[1]), name: 'the west alley' },
    { ...spot(perim[Math.floor(perim.length / 2)]), name: 'the east path' },
  ];

  return {
    root,
    terrain,
    roads,
    buildings,
    publicSpaces,
    landscape,
    look,
    shadows,
    sand,
    mud,
    dust,
    wind,
    weather: W,
    // Everything solid (walked on, stops you and shots): the whole village; what's only seen (the cliff, rocks,
    // pebbles) is marked userData.ghost, which the game's Solids skips.
    solid: root,
    keepIn: terrain.keepIn,
    // Clear for loot and landings: inside the edge, off the buildings, the market's stalls, the wells, the
    // trunks, poles, walls and objects.
    free: (x, z, pad = 1.2) => terrain.inside(x, -z, pad) && !buildings.inFootprint(x, -z, pad) && !publicSpaces.blocks(x, -z, pad) && !landscape.blocks(x, -z, pad),
    spawn,
    homes,
    story: [], // (no fixed loot yet: it is scattered at random)
  };
}
