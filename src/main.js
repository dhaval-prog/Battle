// The soldier on an empty field: browse every animation in the viewer, or
// tap "Walk around" to control them (keyboard + mouse, or touch on phones).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ktx2Loader } from './textures.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createField } from './world/field.js';
import { fieldMaterial, forestGroundMaterial } from './world/ground.js';
import { HOUSES, SPAWN, TOWERS, ROAD, BORDER, borderDistance, insideBorder } from './world/layout.js';
import { Flag } from './world/flag.js';
import { ringSpots, forestBushSpots, plantBushes } from './world/bushes.js';
import { Grass } from './world/grass.js';
import { tallPineSpots, tallPineTrunks, plantTrees, PINES, MAPLE } from './world/tallpines.js';
import { updateFoliage, Motes } from './world/foliage.js';
import { placePoles, placeGuardrail, layPuddles } from './world/props.js';
import { ForestFloor } from './world/forestfloor.js';
import { makeLadder, ladderEntry } from './world/ladder.js';
import { findTowerSpots, levelGround, clearPlants, nearTowers, placeTowers } from './world/towers.js';
import { createTouchControls } from './ui/touch.js';
import { lookCurve } from './ui/touchmath.js';
import { Solids } from './world/solids.js';
import { Shards } from './fx/shards.js';
import { Character } from './player/character.js';
import { PlayerController } from './player/controller.js';
import { Enemy } from './ai/enemy.js';
import { NavGrid, solidsSampler } from './ai/navgrid.js';
import { mergeVertices, deinterleaveGeometry } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { freeImagesAfterUpload, reloadOnContextLoss } from './memory.js';
import { prepareProneClips } from './player/prone.js';
import { skyEnvironment } from './world/skyenv.js';
import { buildRidge, plan as RIDGE, onField } from './world/ridge/index.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { settings, saveSettings, SCOPE_MATCH } from './settings.js';
import { createSettingsMenu } from './ui/settingsMenu.js';
import { applyLayout } from './ui/layout.js';
import { createMaps, bearingOf } from './ui/minimap.js';
import { SafeZone } from './game/zone.js';
import { LootField, rollLoot, ITEMS } from './game/loot.js';
import { pickSpawns, roamGoal, ordinal, chooseTarget } from './game/match.js';
import { Chute, DROP, makeCanopy } from './game/drop.js';
import { makeZoneWall } from './game/zonewall.js';
import { createHud } from './ui/hud.js';
import { Vitals, blastDamage, fallDamage, MAX_HP } from './player/vitals.js';
import { PerformanceManager, perfOverlay } from './perf/PerformanceManager.js';
import { BENCH, benchStep, frameStats, deviceInfo, benchReport } from './perf/bench.js';
import { Online, newRoomCode, stateAt } from './net/online.js';
import { RemotePlayer } from './net/remote.js';
import { GUN, HEAD_MULT, POSTURE } from './net/protocol.js';
import { MP_SERVER } from './net/config.js';
import { CameraHeight, Shoulder, TOO_CLOSE } from './player/camera.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Effects, unlockAudio } from './fx/explosion.js';
import { createRipple } from './fx/ripple.js';
import { play } from './fx/audio.js';
import { Grenades, setSolids as grenadeSolids, setField as grenadeField } from './weapons/grenades.js';
import { Trajectory } from './weapons/trajectory.js';
import { GunFx } from './weapons/gunfx.js';

const canvas = document.getElementById('game');
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
document.body.classList.toggle('touch', isTouch);
// Graphics profiles (Settings > Graphics; the saved values are the old names): 'high' = High (ambient
// occlusion, bloom, two-scale ground; for desktops), 'medium' = Balanced (built for phones: the same full
// textures and models, shadows and anti-aliasing, without the costly screen effects, at a resolution that
// adjusts itself to hold 60 fps) or 'low' = Performance (lighter models and textures).
// Phones start on Medium (once, for phones that were on High or Low before Medium existed).
let toMedium = false;
if (!settings.gfx3) {
  if (isTouch && settings.graphics !== 'medium') { toMedium = true; settings.graphics = 'medium'; }
  settings.gfx3 = true;
  settings.ktx2 = true;
  saveSettings();
}
// If the last load never finished (a phone tab that ran out of memory is silently reloaded), start a step
// lower this time (High -> Medium -> Low) and say so.
const LOAD_KEY = 'battle.loading';
let fellBack = null;
if (localStorage.getItem(LOAD_KEY) && settings.graphics !== 'low') {
  settings.graphics = settings.graphics === 'high' ? 'medium' : 'low';
  saveSettings();
  fellBack = settings.graphics;
}
localStorage.setItem(LOAD_KEY, String(Date.now()));
const GFX = settings.graphics === 'low' ? 'low' : settings.graphics === 'medium' ? 'medium' : 'high';
const HIGH = GFX === 'high', MEDIUM = GFX === 'medium';
const FULL = GFX !== 'low'; // the full textures and models (they stay compressed, KTX2)
// The player's body (Settings > Player). The Rock and the Twin play the soldier's animations
// (tools/pack-character.mjs) (the CPU soldier stays the soldier).
const BODY = ['rock', 'twin'].includes(settings.character) ? settings.character : null;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: FULL || !isTouch });
// Pixels drawn per screen pixel, at most: High on a phone 1.5 (desktop 2), Medium 1.75, Low 1. Medium starts at
// 1.5; on every profile the PerformanceManager (below) moves it to hold the frame rate.
const DPR_MAX = Math.min(devicePixelRatio, HIGH ? (isTouch ? 1.5 : 2) : MEDIUM ? 1.75 : 1);
renderer.setPixelRatio(Math.min(DPR_MAX, MEDIUM ? 1.5 : DPR_MAX));
renderer.setSize(innerWidth, innerHeight);
freeImagesAfterUpload(); // pictures: let the page's copy go once they're on the graphics card (memory.js)
reloadOnContextLoss(canvas, () => toast('Graphics were reset by the phone: restarting…'));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 1500);
// Portrait phones are narrow: widen the view so the whole player fits.
const baseFov = () => (camera.aspect < 1 ? 72 : 55);
const fitFov = () => { camera.fov = baseFov(); camera.updateProjectionMatrix(); };
fitFov();

// Low graphics: the lighter forest and ground. High (phones too): the full ones; with KTX2 textures
// (tools/ktx2.mjs) they fit a phone's memory.
const LITE_MAP = !FULL;
const field = createField(scene, { shadowSize: HIGH && !isTouch ? 4096 : FULL ? 2048 : 1024, shadowExtent: HIGH && !isTouch ? 26 : FULL ? 20 : 15, material: fieldMaterial({ lite: LITE_MAP, single: MEDIUM, renderer }) });

// Soft all-round light + reflections from the outdoor sky (world/skyenv.js): a cool sky above, the ground's
// green-brown below and the sun's glow, so skin, cloth and metal look as they would outside (an indoor
// studio's lights were reflected before).
scene.environment = skyEnvironment(renderer, field.sunDir);
scene.environmentIntensity = 1.2; // (as bright overall as the studio light was at 0.4: the sky is dimmer than its lamps)
// With the composer the sky gets tone-mapped too; a deeper blue lands on the same look.
if (HIGH) { scene.background.set(0x74aae0); scene.fog.color.set(0x97bfd8); }

// High graphics: ambient occlusion (soft shading in creases, under arms,
// where feet meet the ground). Rendered through a composer with MSAA.
let composer = null;
let ripple = null; // explosion shockwave distortion (High only)
let aoPass = null, bloomPass = null; // (turned off by the PerformanceManager when frames are slow)
if (HIGH) {
  const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const ao = aoPass = new GTAOPass(scene, camera, innerWidth, innerHeight);
  ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1, scale: 1 });
  // Overlays (the grenade arc) must not cast ambient occlusion: hide them from the AO pass too.
  const hideForAo = ao._overrideVisibility.bind(ao);
  ao._overrideVisibility = function () {
    hideForAo();
    this.scene.traverse((o) => { if (o.userData.noAO && o.visible) { o.visible = false; this._visibilityCache.push(o); } });
  };
  ao.blendIntensity = 0.9;
  composer.addPass(ao);
  // Bloom: only very bright things glow (fire, muzzle flash, tracers).
  composer.addPass(bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.4, 1.4));
  ripple = createRipple();
  composer.addPass(ripple.pass);
  composer.addPass(new OutputPass());
}

// The PerformanceManager (perf/PerformanceManager.js): frame times are measured while playing, and when
// they're slow the resolution, then the quality level, come down a step at a time (and back up when there's
// time to spare), on every profile. Quality levels, lowest first; the profile starts on its top one:
//  0: 512 shadow map, grass to 60%, full-detail trees to 18 m and none past 95 m;
//  1: 1024 shadow map (or the profile's, if smaller), grass to 80%, full trees to 26 m, none past 115 m;
//  2: the profile's own shadow map and grass; full trees to 34 m (High: 45 m), the haze's end (130 m);
//     High: bloom;
//  3 (High only): ambient occlusion too.
const SHADOW = HIGH && !isTouch ? 4096 : FULL ? 2048 : 1024;
const QUALITY = [
  { shadow: 512, grass: 0.6, fog: 150, trees: { near: 18, far: 135, shadowReach: 12, impostor: 55 } },
  { shadow: Math.min(1024, SHADOW), grass: 0.8, fog: 190, trees: { near: 26, far: 170, shadowReach: 16, impostor: 70 } },
  { shadow: SHADOW, grass: 1, fog: 240, trees: { near: HIGH ? 45 : 34, far: 215, shadowReach: 22, impostor: 90 }, bloom: true },
  { shadow: SHADOW, grass: 1, fog: 260, trees: { near: 45, far: 235, shadowReach: 26, impostor: 110 }, bloom: true, ao: true },
];
// (Verdant Ridge is ten times the old forest: the haze reaches further so districts are seen from afar,
// and recedes with the quality level on slow devices.)
const quality = { grass: 1, trees: QUALITY[2].trees };
function applyQuality(level) {
  const q = QUALITY[level];
  const sh = field.sun.shadow;
  if (sh.mapSize.x !== q.shadow) { sh.mapSize.setScalar(q.shadow); sh.map?.dispose(); sh.map = null; }
  quality.grass = q.grass;
  quality.trees = q.trees;
  scene.fog.near = 28; scene.fog.far = q.fog;
  if (aoPass) aoPass.enabled = !!q.ao;
  if (bloomPass) bloomPass.enabled = !!q.bloom;
}
const perf = new PerformanceManager({
  renderer,
  setDpr(d) {
    renderer.setPixelRatio(d);
    renderer.setSize(innerWidth, innerHeight);
    composer?.setPixelRatio(d);
    composer?.setSize(innerWidth, innerHeight);
  },
  applyQuality,
  dpr: renderer.getPixelRatio(), dprMax: DPR_MAX, dprFloor: 1, dprMin: Math.min(0.75, renderer.getPixelRatio()),
  // High on a phone starts without ambient occlusion (the most costly screen effect a phone can drop) and
  // turns it on only when frames have time to spare; on a computer it starts with it, as before.
  level: HIGH && !isTouch ? 3 : 2, maxLevel: HIGH ? 3 : 2,
});
applyQuality(perf.level);
renderer.info.autoReset = false;
// The device test (?bench, perf/bench.js): the readout is on for it too.
const BENCH_ON = new URLSearchParams(location.search).has('bench');
// When loading reached each stage (s since the page was opened), for the device test's report.
const loadMarks = { playable: null, world: null, nav: null, navWork: 0 }; // (navWork: ms spent building the nav grid)
const overlay = BENCH_ON || new URLSearchParams(location.search).has('perf') || localStorage.getItem('perfOverlay') === '1'
  ? perfOverlay(perf, renderer, () => `trees+bushes ${lods.reduce((a, t) => a + t.drawn, 0)} (${(lods.reduce((a, t) => a + t.tris, 0) / 1000).toFixed(0)}k tris)\n`) : null;

// Soft dark spot under the feet (cheap contact shadow, both qualities).
const blob = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  scene.add(m);
  return m;
})();

// Soft light from the camera side so the player's front is never in shadow.
const fill = new THREE.DirectionalLight(0xffffff, 1.1);
scene.add(fill, fill.target);

// ---- viewer camera ---------------------------------------------------------------
const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
orbit.minDistance = 1.2;
orbit.maxDistance = 25;
orbit.maxPolarAngle = Math.PI / 2 - 0.03;

// ---- animation browser groups -------------------------------------------------------
const GROUPS = [
  ['Idle', /^idle/],
  ['Walk', /^walk_(?!crouching)/],
  ['Run', /^run_/],
  ['Sprint', /^sprint_/],
  ['Crouch', /crouching/],
  ['Jump', /^jump/],
  ['Prone', /prone/],
  ['Combat', /^(?!prone|throw).*(firing|reload|grenade|hit)/],
  ['Turn', /^(?!prone).*turn/],
  ['Death', /^death/],
];
const pretty = (n) => n.replace(/_/g, ' ').replace(/\bfrom the\b/, 'from').replace('crouching ', 'crouch ');

let hero = null; // Character
let ctl = null; // PlayerController
let mode = 'viewer';
let viewerClip = 'idle';

function buildBrowser() {
  const groupsEl = document.getElementById('groups');
  const clipsEl = document.getElementById('clips');
  const names = Object.keys(hero.clips);
  const showGroup = (label) => {
    groupsEl.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.textContent === label));
    const re = GROUPS.find((g) => g[0] === label)[1];
    clipsEl.innerHTML = '';
    for (const n of names.filter((n) => re.test(n)).sort()) {
      const b = document.createElement('button');
      b.textContent = pretty(n);
      b.dataset.clip = n;
      b.classList.toggle('active', n === viewerClip);
      b.onclick = () => previewClip(n);
      clipsEl.appendChild(b);
    }
  };
  for (const [label, re] of GROUPS) {
    if (!names.some((n) => re.test(n))) continue;
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => showGroup(label);
    groupsEl.appendChild(b);
  }
  showGroup('Idle');
}

function previewClip(name) {
  viewerClip = name;
  // Deaths / one-off moves play once and hold the last frame; tap again to replay.
  const once = /^death|reload|grenade|hit|jump_(up|down)|turn|to_prone/.test(name) && !/prone_(left|right)_turn/.test(name);
  hero.play(name, { fade: 0.2, once, restart: true });
  hero.rifleTo(/grenade/.test(name) ? 'left' : 'right');
  // Viewer: plain animation, except the left hand stays on the rifle's grip.
  Object.assign(hero.aimTarget, { yaw: 0, pitch: 0, head: 0, ik: /reload|grenade|death|hit/.test(name) ? 0 : 1 });
  hero.stanceTarget = 0;
  hero.leanTarget = 0;
  hero.aimDir = null;
  document.querySelectorAll('#clips button').forEach((b) => b.classList.toggle('active', b.dataset.clip === name));
}

// Models' textures are KTX2 (tools/ktx2.mjs): they stay compressed on the graphics card, so a phone
// can hold the full-size ones. The transcoder (public/basis/) turns them into whatever this GPU reads.
const loader = new GLTFLoader().setKTX2Loader(ktx2Loader(renderer));
const setPct = (e) => {
  // Compressed downloads don't say their size: show how much has arrived instead.
  document.getElementById('loadPct').textContent = e.total ? Math.round((e.loaded / e.total) * 100) + '%' : (e.loaded / 1e6).toFixed(1) + ' MB';
};
// A short message at the top of the screen.
function toast(text, ms = 7000) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, ms);
}
const effects = new Effects(scene);
effects.onShockwave = (pos) => ripple?.trigger(pos);
const gunFx = new GunFx(scene, effects);
let grenades = null;
let heldGrenade = null;

// The houses' outside ladder carried on up from the top of the gable wall (6.2 m) to above the ridge (7.9 m),
// standing out from the wall on brackets so it clears the roof's edge board; wood, the model's rung spacing.
const HOUSE_LADDER = {
  x0: 0.425, x1: 0.925, front: -4.62, back: -4.55, wall: -4.4, y0: 5.85, y1: 8.95,
  rungs: Array.from({ length: 6 }, (_, k) => 0.115 + 0.4035 * (16 + k)), brackets: [6.05, 7.3, 8.55],
  material: new THREE.MeshStandardMaterial({ color: 0x6e5c48, roughness: 0.95 }),
};
// Buildings on the map: [model, x, y, z, facing in degrees (as the coordinates readout shows it),
// boxes in the model's own space whose faces are taken out (a closed door left open), ladders, flag colour].
// The layout (where the houses stand, the border, the spawn) is in world/layout.js.
const MAP = [
  // "Old | House | Wooden | Enterable | Rusty" by YadroGames, CC-BY-4.0; its front door and balcony door opened.
  // The ladder up its outside wall lets you off onto the balcony through a gap cut in the fence.
  // One at each end of the forest's dirt road, its door to the road: a blue flag on the south one, red on the north.
  ...HOUSES.map((h) => ['/models/oldhouse1.glb', h.x, 0, h.z, h.deg, [[-2.36, 0.12, -4.12, -1.14, 2.36, -3.8], [1.47, 3.45, -1.94, 1.61, 5.75, -0.54], [1.62, 3.45, -4.25, 2.3, 5.8, -3.82]],
    // Ladder (world/ladder.js ladderEntry): the front of its rungs going up ([y, x, z]: the model's ladder
    // to the top of the gable wall, then the one added on up to the ridge stands a little out, clear of the
    // roof's edge), the way into the wall, the first rung's height less one rung, rung spacing, the floor
    // it lets you off onto (the roof, at its ridge), and the way off over the top (via points to exit).
    [{ front: [[5.9, 0.68, -4.43], [6.3, 0.68, -4.62]], dir: [0, 0, 1], y0: 0.115, rung: 0.4035, top: 7.9, via: [[0.68, 8.6, -4.85], [0.68, 8.35, -4.2]], exit: [0.68, 7.95, -3.7], more: HOUSE_LADDER }], h.flag]),
  // "A forest 3 with a road" (tools/pack-forest.mjs): 96 m of pine-covered hills north of the house, its dirt
  // road running out towards the house. Its tall pines are the Towering Pine model (world/tallpines.js).
  // The ground and the trunks are solid; leaves and grass aren't.
  // Low graphics gets the lite one (smaller textures, no normal maps).
  [LITE_MAP ? '/models/forest-lite.glb' : '/models/forest.glb', -14.5, 0, -56, 0],
];
const flags = []; // waving, on the houses' roofs
const solids = new Solids();
let forestFloor = null; // the forest's floor (forestfloor.js), once it's loaded
let towers = []; // radio mast, watch towers, water towers (towers.js)
let grass = null; // the grass over the ground (world/grass.js)
const grassReach = LITE_MAP ? 35 : MEDIUM ? 50 : 70;
const lods = []; // the trees and bushes, each drawn or not by distance and view (world/instlod.js)
// Pollen drifting in the light round the camera (world/foliage.js); none on Low graphics.
const motes = LITE_MAP ? null : new Motes(scene, MEDIUM ? 120 : 220);
const _gs = {};
const UP_V = new THREE.Vector3(0, 1, 0);
const _glassAt = new THREE.Vector3();
const shards = new Shards(scene, (x, z, y) => solids.groundAt(x, z, y));
solids.onBreak = (pane, at, dir) => {
  pane.mesh.visible = false;
  shards.burst(pane.box, at, dir);
  play('glass', { volume: 0.9, rate: rand(0.94, 1.06), pos: at, camera, wet: 0.3, echo: 0.25 });
};
grenadeSolids(solids);
// VERDANT RIDGE (world/ridge/): the terrain, river, five districts round the forest, their buildings and props,
// all solid. Built in code (no download), before the forest so its trees and bushes can join the forest's.
const ridge = buildRidge(scene, solids, { lite: LITE_MAP, single: MEDIUM, renderer });
// The forest keeps its flat field at y = 0 (no mesh: its own floor is drawn there); everywhere else the
// floor is the terrain mesh, which goes below 0 (the quarry pit, the river bed).
solids.base = (x, z) => (onField(x, z) ? 0 : -200);
grenadeField(onField);
// Minimap, compass and full map (ui/minimap.js), in the play HUD under the buttons (so a button moved over the
// minimap in a custom layout still gets the tap). Opening the full map lets go of the mouse without pausing.
const playHudEl = document.getElementById('playHud');
const maps = createMaps({
  trees: ridge.trees, root: playHudEl,
  onOpen: (open) => {
    resetInput?.();
    if (open) document.exitPointerLock?.();
    else if (!isTouch && mode === 'play' && !paused) canvas.requestPointerLock?.();
  },
});
for (const e of [...playHudEl.querySelectorAll(':scope > .minimap, :scope > .compass')].reverse()) playHudEl.prepend(e);
field.ground.visible = false; // (the terrain replaces the flat field)
console.info(`Verdant Ridge built in ${ridge.ms.toFixed(0)} ms`);
// A model used more than once (the two houses) is loaded and prepared once; each copy is a clone that
// shares its geometry and textures (on a phone two separate copies cost over 100 MB of memory).
const mapModels = new Map();
// What the loading screen waits for (the character, its guns and clips) and the ground you stand on (the
// houses, the forest) load first. The rest of the world (the trees, towers, poles and guard rail) waits until
// the character is in, so it doesn't share the connection with it, and comes in behind the menu.
let characterIn;
const characterReady = new Promise((r) => { characterIn = r; });
const afterCharacter = (url) => characterReady.then(() => loader.loadAsync(url));

const mapModel = (url, open) => mapModels.get(url) ?? mapModels.set(url, loader.loadAsync(url).then((g) => {
  const m = g.scene;
  for (const b of open) cutOut(m, new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])));
  splitGlass(m);
  return m;
})).get(url);
// (What the soldiers' walkable grid waits for: every map model, and what's placed on the forest's ground.)
const mapLoads = [], mapExtras = [];
for (const [url, x, y, z, deg, open = [], ladders = [], flagColor = null] of MAP) {
  mapLoads.push(mapModel(url, open).then((src) => {
    const m = MAP.filter((e) => e[0] === url).length > 1 ? src.clone() : src;
    // A forest's ground gets the detailed ground (sharp textures, road, banks, shade, grass at its edges).
    const fg = /forest/.test(url) && m.getObjectByName('ground');
    if (fg) {
      m.position.set(x, y, z); m.rotation.y = THREE.MathUtils.degToRad(deg); m.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(fg); // world metres (its vertices are stored compressed)
      fg.material = forestGroundMaterial(fg.material, { lite: LITE_MAP, single: MEDIUM, renderer, half: [(b.max.x - b.min.x) / 2, (b.max.z - b.min.z) / 2], mid: [(b.max.x + b.min.x) / 2, (b.max.z + b.min.z) / 2] });
    }
    m.position.set(x, y, z);
    m.rotation.y = THREE.MathUtils.degToRad(deg);
    m.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.material.transparent) o.castShadow = false; } });
    scene.add(m);
    solids.add(m);
    // The forest's floor: stones, pebbles, sticks, pine cones and needles; and what's underfoot for footsteps.
    if (fg) {
      // The towers (world/towers.js): the radio mast, watch towers and water towers where the map marks them.
      // First their spots: the ground there levelled, the bushes and grass taken away (before
      // anything else stands on the ground: the poles, the rail, the puddles, the forest floor).
      // The tall pines (world/tallpines.js): their trunks are solid now, before the towers look for clear ground.
      const pines = tallPineSpots(m, fg);
      // Verdant Ridge's own trees round the districts (world/ridge/plan.js treeSpots) join the forest's.
      // (Only the pine model with a light far model: the ridge's trees are mostly seen from afar, and the
      // other two would be drawn at full detail out to the haze.)
      for (const t of ridge.trees) pines.push({ ...t, model: t.broad ? undefined : 0, ridge: true });
      const trunks = tallPineTrunks(pines, solids);
      maps.setTrees(pines); // (the map picture with the forest's trees too)
      const spots = findTowerSpots(solids, (px, pz) => solids.groundAt(px, pz, 30));
      levelGround(fg, solids, spots);
      const lv = m.getObjectByName('leaves');
      if (lv) { clearPlants(lv, spots); lv.visible = false; } // its photo-textured shrubs and ferns: the stylized bushes and grass stand in for them
      const onPad = (px, pz) => spots.some((s) => s.pads.some((pd) => Math.hypot(px - pd.x, pz - pd.z) < pd.r + 0.5));
      // The trees (world/tallpines.js): the pine model, and stylized broadleaf trees made in code.
      // Three pine models, a third of the pines each (PINES); pine-b's full one is heavy: High graphics only.
      // The broadleaf trees are the maple (MAPLE): its full model on High only.
      // Further away, the tall pine and the maple are drawn from lighter models (world/instlod.js).
      const FAR = ['tall-pine', 'maple'];
      mapExtras.push(Promise.all([...[...PINES, MAPLE].map(({ name }) => `${name}${LITE_MAP || ((name === 'pine-b' || name === 'maple') && !HIGH) ? '-lite' : ''}`), ...FAR.map((n) => `${n}-far`)]
        .map((f) => afterCharacter(`/models/${f}.glb`)))
        .then((gs) => {
          const far = Object.fromEntries(FAR.map((n, i) => [n, gs[PINES.length + 1 + i].scene]));
          lods.push(...plantTrees(scene, gs.slice(0, PINES.length).map((g) => g.scene), gs[PINES.length].scene, pines, trunks, solids, onPad, { lite: LITE_MAP || MEDIUM, far, impostor: { renderer, cell: HIGH && !isTouch ? [256, 512] : [128, 256] } }));
        })
        .catch((e) => console.warn('tall pines:', e)));
      // Bushes (world/bushes.js) where the forest's pine cards and young trees stood, and in a ring round the
      // forest where the pine trees were.
      const bushAt = [
        ...forestBushSpots(m, fg).filter((p) => !onPad(p.x, p.z)),
        ...ringSpots().map(([px, pz]) => ({ x: px, y: solids.groundAt(px, pz, 30), z: pz, big: true })).filter((p) => !RIDGE.clearAt(p.x, p.z)),
        ...ridge.bushes,
      ];
      lods.push(...plantBushes(scene, bushAt, solids, { lite: LITE_MAP || MEDIUM }));
      forestFloor = new ForestFloor(x, z);
      forestFloor.ready.then(() => {
        forestFloor.scatter(scene, (px, pz) => solids.groundAt(px, pz, 30), { lite: LITE_MAP, density: MEDIUM ? 0.6 : undefined, avoid: nearTowers(spots) });
        // Grass over the ground, but not on the sand road, in the mud or on the towers' pads (world/grass.js).
        grass = new Grass(scene, {
          ground: (px, pz) => solids.groundAt(px, pz, 30), surface: (px, pz) => forestFloor.surface(px, pz), avoid: nearTowers(spots),
          chance: (px, pz) => { const f = forestFloor.sample(px, pz, _gs); return !f.inside || f.edge < 6 ? 1 : 0.75 - 0.4 * Math.min(1, f.shade); }, // thinner on the needles under the trees
          density: LITE_MAP ? 0.7 : MEDIUM ? 1.3 : 1.8, reach: grassReach, blades: LITE_MAP ? 6 : MEDIUM ? 10 : 15,
        });
      }).catch((e) => console.warn('forest floor', e));
      mapExtras.push(Promise.all(['radio', 'watch', 'water'].map((k) => afterCharacter(`/models/${k}-tower.glb`).then((g) => g.scene).catch((e) => { console.warn('tower', k, e); return null; })))
        .then(([radio, watch, water]) => { towers = placeTowers({ radio, watch, water }, scene, solids, spots); })
        .catch((e) => console.warn('towers', e)));
      // Electric poles down the road and the guard rail round the edge stand on its ground (world/props.js).
      const ground = (px, pz) => solids.groundAt(px, pz, 30);
      mapExtras.push(afterCharacter('/models/electric-pole.glb').then((p) => placePoles(p.scene, scene, solids, ground)).catch((e) => console.warn('poles', e)));
      layPuddles(scene, (px, pz) => solids.groundAt(px, pz, 3.2), { lite: LITE_MAP, renderer }); // wet, puddled ground where the forest meets the pine trees
      // (The guard rail round the old forest-only map is gone: the forest opens onto Verdant Ridge.)
    }
    m.updateMatrixWorld(true);
    if (flagColor !== null) addFlag(m, flagColor);
    const W = (a) => m.localToWorld(new THREE.Vector3(...a));
    for (const l of ladders) {
      if (l.more) m.add(makeLadder(l.more)); // (not solid: nothing to bump into on the way up)
      solids.ladders.push(ladderEntry(m, l));
    }
  }).catch((e) => console.warn('map model', url, e)));
}
// (mapExtras is filled as each model arrives, so it's read once they all have.)
Promise.allSettled(mapLoads).then(() => Promise.allSettled(mapExtras)).then(() => startNav());

// A flag on the house's roof: on the highest point near its middle.
function addFlag(house, color) {
  const b = new THREE.Box3().setFromObject(house), c = b.getCenter(new THREE.Vector3());
  const rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
  let top = null;
  for (let dx = -3; dx <= 3; dx += 0.5) for (let dz = -3; dz <= 3; dz += 0.5) {
    rc.set(new THREE.Vector3(c.x + dx, b.max.y + 5, c.z + dz), down);
    const h = rc.intersectObject(house, true)[0];
    if (h && (!top || h.point.y > top.y)) top = h.point.clone();
  }
  const f = new Flag(color);
  f.group.position.copy(top ?? c.setY(b.max.y)).y -= 0.05;
  f.group.rotation.y = 0.6; // flying with the wind
  scene.add(f.group);
  flags.push(f);
}

// (The edge of the play area is Verdant Ridge's border now: world/ridge/index.js.)

Promise.all([
  loader.loadAsync(FULL ? '/models/soldier.glb' : '/models/soldier-lite.glb', BODY ? undefined : setPct),
  // The Thompson submachine gun (falls back to the simple box rifle if it can't load).
  loader.loadAsync('/models/tommy.glb').then((g) => g.scene.getObjectByName('tommy') || g.scene).catch(() => null),
  loader.loadAsync('/models/grenade.glb').then((g) => g.scene.getObjectByName('grenade') || g.scene).catch(() => null),
  // A red dot on the rifle (left off if it can't load).
  loader.loadAsync('/models/scope.glb').then((g) => g.scene.getObjectByName('scope') || g.scene).catch(() => null),
  // A 4x scope (switch with the sight button or V), and the bandage roll for healing.
  ...['scope4x', 'bandage'].map((n) => loader.loadAsync(`/models/${n}.glb`).then((g) => g.scene.getObjectByName(n) || g.scene).catch(() => null)),
  // The second gun, the plasma pistol (put away until you change to it).
  loader.loadAsync('/models/pistol.glb').then((g) => g.scene.getObjectByName('pistol') || g.scene).catch(() => null),
  // Lying down (prone): its clips, added to the soldier's (player/prone.js).
  loader.loadAsync('/models/prone.glb').then((g) => g.animations).catch(() => []),
  BODY ? loader.loadAsync(`/models/${BODY}${FULL ? '' : '-lite'}.glb`, setPct) : null,
  loader.loadAsync('/models/rifle2.glb').then((g) => g.animations).catch(() => []),
]).then(([gltf, gun, grenadeModel, scope, scope4x, bandage, pistol, proneClips, body, rifle2]) => {
  // The characters' meshes come with every triangle's corners stored apart (3 vertices a triangle, none
  // shared): join the ones that are the same in every way (position, normal, texture, bones, weights), so
  // each is skinned once a frame instead of up to six times. It looks exactly the same.
  for (const root of [gltf.scene, body?.scene]) root?.traverse((o) => {
    if (!o.isSkinnedMesh || o.geometry.index) return;
    deinterleaveGeometry(o.geometry); // (mergeVertices can't read interleaved attributes)
    o.geometry = mergeVertices(o.geometry);
  });
  gltf.animations.push(...prepareProneClips(proneClips));
  // The 60 fps rifle clips (public/models/rifle2.glb): smoother versions of the soldier's own, which they
  // replace by name, and the shouldered strafes for walking sideways while aiming.
  for (const c of rifle2) {
    const i = gltf.animations.findIndex((a) => a.name === c.name);
    if (i >= 0) gltf.animations[i] = c; else gltf.animations.push(c);
  }
  // The CPU soldiers' bodies: copies of the soldier taken before the player's gear goes on (one kept
  // aside, each soldier's copied from it with its own materials).
  const enemyTemplate = cloneSkinned(gltf.scene);
  const enemyBody = () => {
    const b = cloneSkinned(enemyTemplate);
    b.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone(); });
    return b;
  };
  hero = BODY
    ? new Character({ scene: body.scene, animations: gltf.animations }, { gun, scope, scope4x, bandage, pistol, sheen: 0, quality: FULL ? 'high' : 'low' })
    : new Character(gltf, { gun, scope, scope4x, bandage, pistol, quality: FULL ? 'high' : 'low' });
  setSight(settings.sight);
  grenades = new Grenades(scene, grenadeModel, effects);
  scene.add(hero.root);
  // Start in front of the blue house, facing up the road.
  hero.root.position.set(SPAWN.x, 0, SPAWN.z);
  hero.root.rotation.y = SPAWN.facing;
  hero.mixer.update(0);
  hero.getCenter(focus);
  viewerHome();
  ctl = new PlayerController(hero, { bounds: 320 });
  ctl.solids = solids;
  ctl.vitals = vitals;
  ctl.onHealDone = () => { vitals.bandages--; vitals.heal(HEAL_HP); buzz(25); if (online) { online.send({ t: 'heal' }); healedAt = performance.now(); } };
  ctl.onHealCancel = () => hero.cancelBandage();
  ctl.onLand = (h) => { const d = fallDamage(h); if (d > 0) hurt(d, { why: 'fall', pierce: true }); };
  // The CPU soldiers (ai/enemy.js): the first starts at the red house, at the far end of the road, the
  // others (Settings: Enemy soldiers) at the far side of the forest; they come for you.
  makeEnemy = (home) => new Enemy({ scene: enemyBody(), animations: gltf.animations }, { gun }, {
    solids, home, bounds: 320, nav,
    onShot: enemyShot,
    onDeath: (e) => { if (match) matchKill(e); else toast(`Enemy down. Another one comes from ${e.o.home.name} in a few seconds.`, 3500); },
  });
  setEnemyCount(settings.bots);
  makeRemote = (id, name) => new RemotePlayer({ scene: enemyBody(), animations: gltf.animations }, { gun }, id, name);
  if (ROOM_AT_START) startOnline(ROOM_AT_START);
  grenades.onExplode = (at) => {
    if (online) online.send({ t: 'boom', at: [at.x, at.y, at.z].map((n) => Math.round(n * 100) / 100) }); // (the server works out who it hurts)
    blast(at);
    for (const e of enemies) if (!e.dead) { const d = blastDamage(e.chest(_hitV).distanceTo(at)); if (d > 0) e.damage(d, at.clone()); }
  };
  // Grenade throw: rifle to the left hand, grenade in the right, let go at the top of the swing.
  // (With the rifle on the back it comes to the hands first; with no rifle the right hand just throws.)
  ctl.onGrenadeStart = () => {
    hero.handsBusy = true;
    if (hero.rifleGone) return;
    hero.drawNow();
    hero.rifleTo('left');
  };
  ctl.onGrenadeGrab = () => {
    heldGrenade = grenades.makeMesh();
    hero.holdInRightHand(heldGrenade);
  };
  ctl.onGrenadeRelease = () => {
    if (!heldGrenade) return;
    // Launch along the arc that was shown (or, for a quick tap, where the camera looks now).
    if (!gren.thrown) throwVelocity(gren.vel);
    const from = hero.root.localToWorld(hero.throwOrigin.clone());
    // The fuse has been burning since the pin came out.
    grenades.throw(heldGrenade, gren.vel, { fuse: Math.max(0.3, GREN_MAX - gren.cook), from });
    vitals.grenades = Math.max(0, vitals.grenades - 1);
    gren.thrown = false;
    gren.active = false;
    heldGrenade = null;
  };
  ctl.onGrenadeEnd = () => {
    hero.handsBusy = false;
    if (!hero.rifleGone) hero.rifleTo('right');
    if (heldGrenade) { heldGrenade.removeFromParent(); heldGrenade = null; }
  };
  buildBrowser();
  // Compile every shader the first grenade blast needs now, not mid-fight: the blast's lights,
  // clods and particles, and the shockwave ripple pass.
  effects.warmup(true);
  renderer.compile(scene, camera);
  if (ripple) { ripple.pass.enabled = true; composer.render(); ripple.pass.enabled = false; }
  effects.warmup(false);
  document.getElementById('loading').classList.add('hidden');
  loadMarks.playable = performance.now() / 1000;
  if (BENCH_ON) benchOffer();
  localStorage.removeItem(LOAD_KEY); // loaded fine
  if (fellBack) toast(`Graphics set to ${fellBack === 'medium' ? 'Balanced' : 'Performance'}: the last load did not finish (not enough memory?). You can switch back in Settings.`);
  else if (toMedium) toast('Graphics set to Balanced, made for phones: full textures and shadows, smooth 60 fps. High and Performance are in Settings.');
  if (mode !== 'play') document.getElementById('panel').classList.remove('hidden'); // (an invite link has started online play already)
  characterIn();
}).catch((err) => {
  characterIn(); // (the world still loads)
  localStorage.removeItem(LOAD_KEY); // an error, not a crash
  document.getElementById('loading').textContent = 'Could not load the character: ' + err.message;
  console.error(err);
});

// ---- modes ------------------------------------------------------------------------------
let yaw = Math.PI; // camera yaw: camera looks along (-sin yaw, -cos yaw)
let pitch = 0.03; // + = looking down
// Free look (eye button / hold X): the camera orbits the player all the way round
// while the player keeps aiming where they were; it swings back when it ends.
let freeLook = false, freeYaw = 0, freePitch = 0, freeK = 0;

function setMode(m) {
  if (!hero) return;
  mode = m;
  document.body.classList.toggle('playing', m === 'play');
  setPaused(false);
  document.getElementById('panel').classList.toggle('hidden', m !== 'viewer');
  document.getElementById('playHud').classList.toggle('hidden', m !== 'play');
  orbit.enabled = m === 'viewer';
  // Out of the sight view whenever the mode changes.
  adsT = ads = 0;
  wasAim = false;
  thirdFov = baseFov();
  hero.setFirstPerson(false);
  hero.hideRifle(false);
  hero.recoilScale = 1;
  document.body.classList.remove('ads');
  sightEl.style.opacity = 0;
  sightBlurEl.style.opacity = 0;
  camera.near = 0.1;
  setFreeLook(false);
  freeYaw = freePitch = freeK = 0;
  if (m === 'play') {
    yaw = hero.root.rotation.y + Math.PI;
    pitch = 0.03;
    ctl.facing = hero.root.rotation.y;
    ctl.busy = null;
    if (ctl.reloading === 'prone_reloading') ctl.reloading = null; // (the magazine wasn't changed)
    hero.play(ctl.prone ? 'prone_idle' : 'idle');
    if (isTouch) { goFullscreen(); touch.idle(); }
    else canvas.requestPointerLock?.();
  } else {
    document.exitPointerLock?.();
    keys.clear();
    touch.reset();
    resetInput();
    ctl.cancel();
    if (ctl.dead) respawn();
    fitFov();
    if (match) endMatch();
    hero.root.position.y = solids.groundAt(hero.root.position.x, hero.root.position.z, hero.root.position.y + 1.5);
    previewClip('idle');
    viewerHome();
  }
}

// Viewer camera: behind the player's back at head height. In portrait the
// menu covers the bottom of the screen, so step back and show the whole body above it.
function viewerHome() {
  const p = hero ? hero.getCenter(new THREE.Vector3()) : new THREE.Vector3();
  const ry = hero ? hero.root.rotation.y : 0;
  const portrait = camera.aspect < 1;
  const d = portrait ? 3.6 : 1.45;
  orbit.target.set(p.x, portrait ? 0.35 : 1.72, p.z);
  camera.position.set(p.x - Math.sin(ry) * d, portrait ? 1.9 : 1.8, p.z - Math.cos(ry) * d);
}
viewerHome();
document.getElementById('playBtn').addEventListener('click', () => setMode('play'));
// ---- pause menu -----------------------------------------------------------------------------
// The pause button (top left, or Esc on desktop) stops the game. Exit needs a
// second tap, so a stray touch never throws you out of a match.
let paused = false;
const pauseEl = document.getElementById('pause');
const exitBtn = document.getElementById('exitBtn');
const exitNote = document.getElementById('exitNote');
let exitArmed = 0;
function setPaused(on) {
  paused = on;
  pauseEl.classList.toggle('hidden', !on);
  exitBtn.classList.remove('confirm');
  exitBtn.textContent = 'Exit to menu';
  exitNote.textContent = '';
  clearTimeout(exitArmed);
  if (on) {
    resetInput();
    touch.reset();
    document.exitPointerLock?.();
  } else if (mode === 'play' && isTouch) touch.idle();
  clock.getDelta(); // don't jump ahead by the time spent paused
}
document.getElementById('pauseBtn').addEventListener('click', () => { if (mode === 'play') setPaused(true); });
document.getElementById('resumeBtn').addEventListener('click', () => {
  setPaused(false);
  if (!isTouch) canvas.requestPointerLock?.();
});
exitBtn.addEventListener('click', () => {
  if (!exitBtn.classList.contains('confirm')) {
    exitBtn.classList.add('confirm');
    exitBtn.textContent = 'Tap again to exit';
    exitNote.textContent = 'Leaves the match.';
    exitArmed = setTimeout(() => { exitBtn.classList.remove('confirm'); exitBtn.textContent = 'Exit to menu'; exitNote.textContent = ''; }, 3000);
    return;
  }
  setPaused(false);
  setMode('viewer');
});

for (const ev of ['pointerdown', 'touchstart', 'keydown']) addEventListener(ev, unlockAudio, { capture: true, passive: true });

// ---- input: keyboard + mouse --------------------------------------------------------
const keys = new Set();
const look = (dx, dy, k) => {
  if (freeLook) {
    freeYaw -= dx * k;
    freePitch = THREE.MathUtils.clamp(freePitch + dy * k, -0.6 - pitch, 1.2 - pitch);
    return;
  }
  yaw -= dx * k;
  pitch = THREE.MathUtils.clamp(pitch + dy * k, -0.6, 0.9);
};
function setFreeLook(on) {
  if (freeLook === on) return;
  freeLook = on;
  if (!on) freeYaw = Math.atan2(Math.sin(freeYaw), Math.cos(freeYaw)); // swing back the short way
  document.body.classList.toggle('freelook', on);
  document.querySelector('[data-act="eye"]')?.classList.toggle('on', on);
}
const press = { Space: 'jump', KeyC: 'crouch', ControlLeft: 'crouch', KeyZ: 'prone', KeyR: 'reload' };
const PEEK_KEYS = { KeyQ: -1, KeyE: 1 }; // hold to peek
addEventListener('keydown', (e) => {
  if (mode !== 'play' || !ctl || paused) return;
  if (!keys.has(e.code) && (e.code === 'KeyM' || (e.code === 'Escape' && maps.open))) { maps.toggle(); e.preventDefault(); }
  if (e.code === 'AltLeft' || e.code === 'Space') e.preventDefault();
  if (!keys.has(e.code) && press[e.code]) ctl.input[press[e.code]] = true;
  if (!keys.has(e.code) && e.code === 'KeyG') grenadeDown(); // hold G to aim, let go to throw
  if (!keys.has(e.code) && e.code === 'KeyH') toggleHeal();
  if (!keys.has(e.code) && e.code === 'KeyV') swapSight();
  if (!keys.has(e.code) && e.code === 'KeyT') switchShoulder();
  if (!keys.has(e.code) && e.code === 'KeyX') setFreeLook(true); // hold X to look around
  if (!keys.has(e.code) && e.code === 'Digit1') gunTap('tommy');
  if (!keys.has(e.code) && e.code === 'Digit2') gunTap('pistol');
  if (!keys.has(e.code) && e.code === 'Digit3') changeGun(); // the other gun
  if (PEEK_KEYS[e.code] && !keys.has(e.code)) {
    const d = PEEK_KEYS[e.code];
    peek = settings.peekMode === 'hold' ? d : peek === d ? 0 : d; // hold: lean while held; tap: on / off
  }
  keys.add(e.code);
});
addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'KeyG' && mode === 'play') grenadeUp(false);
  if (e.code === 'KeyX') setFreeLook(false);
  if (settings.peekMode === 'hold' && PEEK_KEYS[e.code] && peek === PEEK_KEYS[e.code]) peek = keys.has('KeyQ') ? -1 : keys.has('KeyE') ? 1 : 0;
});
// The page put away (another app, a call, the notification shade, a locked screen): let everything go, as a
// finger lifted then may never be reported, which would leave the stick pushed or a button held.
const letGo = () => { keys.clear(); touch.reset(); resetInput(); };
addEventListener('blur', letGo);
addEventListener('pagehide', letGo);
const comeBack = () => { if (mode === 'play' && isTouch && !paused) touch.idle(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); else comeBack(); });
addEventListener('focus', comeBack);

canvas.addEventListener('mousedown', (e) => {
  if (mode !== 'play' || isTouch || paused) return;
  if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); return; }
  if (e.button === 2 && gren.down) { grenadeUp(true); return; } // right click cancels the grenade
  if (e.button === 0 && handsEmpty()) { toggleHolster(); return; }
  if (ctl.dead) return;
  if (e.button === 0) ctl.input.fire = true;
  if (e.button === 2) ctl.input.aim = aimHold() ? true : !ctl.input.aim;
});
addEventListener('mouseup', (e) => {
  if (!ctl || isTouch) return;
  if (e.button === 0) ctl.input.fire = false;
  if (e.button === 2 && aimHold()) ctl.input.aim = false;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  // Esc on desktop releases the mouse: that pauses the game.
  if (!locked && mode === 'play' && !paused && ctl && !ctl.dead && !maps.open && settingsSheet.classList.contains('hidden')) setPaused(true);
  document.getElementById('clickToLook').classList.toggle('hidden', mode !== 'play' || locked || paused || maps.open);
});
const settingsSheet = document.getElementById('settings');
addEventListener('mousemove', (e) => {
  if (mode !== 'play' || document.pointerLockElement !== canvas) return;
  look(e.movementX, e.movementY, 0.0025 * lookScale());
});

// Aim: 'tap' turns it on and off, 'hold' aims while held. Default: tap on phones, hold on a mouse.
const aimHold = () => (settings.aimMode ?? (isTouch ? 'tap' : 'hold')) === 'hold';
// Turning speed (Settings: look sensitivity), slower while aiming (Settings: aim sensitivity).
// Aiming: the aim sensitivity; looking down the 4x scope: the scope's own (Settings > Aiming), which by
// default is the aim sensitivity slowed to match the zoom.
const scopeSens = () => settings.scopeSens ?? settings.aimSens * SCOPE_MATCH;
const lookScale = () => (settings.lookSens ?? 1) * (!ctl?.input.aim ? 1 : ads > 0.5 && viewSight() === '4x' ? scopeSens() : settings.aimSens * (ads > 0.5 ? SIGHTS[viewSight()].sens : 1));
// A finger turning the camera (the empty right side, or one holding a button): quick flicks turn further
// than slow drags (Settings: look acceleration; ui/touchmath.js), each finger measured on its own.
const fingerLook = () => {
  const c = lookCurve();
  return {
    start: () => c.reset(),
    move(dx, dy, t) {
      const [a, b] = settings.lookAccel ? c.move(dx, dy, t) : [dx, dy];
      look(a, b, 0.006 * lookScale());
    },
  };
};
const screenLook = fingerLook();

// ---- input: touch -------------------------------------------------------------------------
const touch = createTouchControls(canvas, {
  onLook: screenLook.move,
  onLookStart: screenLook.start,
  enabled: () => mode === 'play',
});
// Action buttons. FIRE (either one) is held; AIM and PEEK toggle; GRENADE is
// held to aim (drag the same finger to aim, let go to throw); the rest are taps. Dragging a finger that is pressing any
// button also turns the camera (if that's on in Settings).
applyLayout(); // the player's saved button layout (or the default)
const cancelBtn = document.getElementById('grenadeCancel');
const overCancel = (x, y) => {
  const r = cancelBtn.getBoundingClientRect();
  const pad = 14; // a little forgiving
  return gren.aiming && x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
};
const fireHeld = new Set(); // fire buttons being held (right and left)
let peek = 0; // -1 left, 0 upright, 1 right
const buzz = (ms) => { if (settings.vibrate && isTouch) navigator.vibrate?.(ms); };
const actionsEl = document.getElementById('actions');
const swapLbl = document.querySelector('[data-swapto]');
let lastButtonTouch = 0; // buttons fade a little when they haven't been touched for a while
const buttonRelease = []; // each button's: forget the finger holding it (resetInput)
for (const btn of document.querySelectorAll('[data-act]')) {
  const act = btn.dataset.act;
  let id = null, lx = 0, ly = 0;
  const turn = fingerLook();
  buttonRelease.push(() => { id = null; btn.classList.remove('pressed'); });
  btn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    e.stopPropagation();
    // (Held already, unless that finger's lift never came: it isn't on the screen any more.)
    if (!ctl || (id !== null && [...e.touches].some((d) => d.identifier === id))) return;
    const t = e.changedTouches[0];
    if (ctl.dead || paused) return;
    id = t.identifier; lx = t.clientX; ly = t.clientY;
    turn.start();
    btn.classList.add('pressed');
    lastButtonTouch = performance.now();
    buzz(12);
    if ((act === 'fire' || act === 'fireL') && handsEmpty()) toggleHolster(); // rifle on the back: Fire takes it out
    else if (act === 'fire' || act === 'fireL') { fireHeld.add(act); ctl.input.fire = true; btn.classList.add('on'); }
    else if (act === 'aim') ctl.input.aim = aimHold() ? true : !ctl.input.aim;
    // Grenade: press and hold: the pin comes out and, after a moment, the red arc shows. Drag the
    // same finger to aim, let go to throw; let go on the X (or after only a short tap) to put it away.
    else if (act === 'grenade') { if (grenadeDown()) btn.classList.add('on'); }
    else if (act === 'heal') toggleHeal();
    else if (act === 'peekL' || act === 'peekR') { const d = act === 'peekL' ? -1 : 1; peek = settings.peekMode === 'hold' ? d : peek === d ? 0 : d; }
    else if (act === 'sight') swapSight();
    else if (act === 'shoulder') switchShoulder();
    else if (act === 'eye') setFreeLook(!freeLook); // tap on, drag to look round, tap off
    else if (act === 'swap') changeGun();
    else ctl.input[act] = true;
  }, { passive: false });
  btn.addEventListener('touchmove', (e) => {
    e.preventDefault();
    e.stopPropagation();
    for (const t of e.changedTouches) {
      if (t.identifier !== id) continue;
      // Optional (Settings): a finger holding a button also turns the camera. A finger holding a
      // grenade always does: that is how it is aimed.
      const aimingNade = act === 'grenade' && gren.down;
      if (mode === 'play' && (settings.buttonLook || aimingNade)) turn.move(t.clientX - lx, t.clientY - ly, e.timeStamp);
      if (aimingNade) cancelBtn.classList.toggle('hot', overCancel(t.clientX, t.clientY));
      lx = t.clientX; ly = t.clientY;
    }
  }, { passive: false });
  const up = (e) => {
    e.preventDefault();
    let t = null;
    for (const c of e.changedTouches) if (c.identifier === id) t = c;
    if (!t) return;
    id = null;
    btn.classList.remove('pressed');
    if (!ctl) return;
    lastButtonTouch = performance.now();
    if (act === 'fire' || act === 'fireL') { fireHeld.delete(act); ctl.input.fire = fireHeld.size > 0; btn.classList.remove('on'); }
    if (settings.peekMode === 'hold' && (act === 'peekL' || act === 'peekR') && peek === (act === 'peekL' ? -1 : 1)) peek = 0;
    if (act === 'aim' && aimHold()) ctl.input.aim = false;
    // Grenade let go: thrown along the arc, unless on the X, the touch was cancelled, or it was
    // only a short tap (the arc wasn't showing yet).
    if (act === 'grenade' && gren.down) {
      const putAway = e.type === 'touchcancel' || overCancel(t.clientX, t.clientY) || !gren.aiming;
      grenadeUp(putAway);
      buzz(putAway ? 8 : 15);
    }
  };
  btn.addEventListener('touchend', up);
  btn.addEventListener('touchcancel', up);
}
// The X can also be tapped (or clicked) directly.
cancelBtn.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); grenadeUp(true); }, { passive: false });
cancelBtn.addEventListener('mousedown', (e) => { e.stopPropagation(); grenadeUp(true); });

// ---- grenade aiming ------------------------------------------------------------------------
// Press: the pin comes out and the 5 s fuse starts burning. Hold past a
// moment: aiming mode, with the red arc, the landing ring, the countdown and
// the X to cancel. The wind-up pose waits until you let go; then the throw
// finishes straight away along the chosen arc with whatever fuse is left.
// Still holding when the countdown hits 0: it goes off in your hand.
const GREN_LONG = 0.3; // s before a press counts as a long press
const GREN_MAX = 5; // s of fuse from pulling the pin
const GREN_SPEED = 16; // m/s
const gren = { active: false, down: false, aiming: false, thrown: false, t: 0, cook: 0, vel: new THREE.Vector3() };
const trajectory = new Trajectory(scene);
const arcPts = [];
const timerEl = document.getElementById('grenadeTimer');
const throwFrom = new THREE.Vector3();

// Throw velocity from where the camera looks: aim higher for further.
function throwVelocity(out) {
  const up = THREE.MathUtils.clamp(-pitch + 0.32, -0.25, 0.8);
  const fy = yaw + Math.PI;
  return out.set(Math.sin(fy) * Math.cos(up), Math.sin(up), Math.cos(fy) * Math.cos(up)).multiplyScalar(GREN_SPEED);
}
function showAimUi(on) {
  gren.aiming = on;
  trajectory.visible = on;
  if (on) {
    // The X sits just above the grenade button, wherever that has been placed (beside the
    // countdown at the top if the grenade button is hidden).
    const r = document.querySelector('.act.grenade').getBoundingClientRect();
    if (r.width) {
      cancelBtn.style.left = `${r.left + r.width / 2}px`;
      cancelBtn.style.top = `${Math.max(30, r.top - 34)}px`;
    } else {
      const t = timerEl.getBoundingClientRect();
      cancelBtn.style.left = `${innerWidth / 2 + 120}px`;
      cancelBtn.style.top = `${Math.max(34, t.top + 18)}px`;
    }
  }
  cancelBtn.classList.toggle('hidden', !on);
  cancelBtn.classList.remove('hot');
  timerEl.classList.toggle('hidden', !on);
  document.body.classList.toggle('grenade-aim', on);
}
function grenadeDown() {
  if (mode !== 'play' || !ctl || gren.down || ctl.dead || vitals.grenades <= 0) return false;
  if (!ctl.startGrenade()) return false;
  Object.assign(gren, { active: true, down: true, aiming: false, thrown: false, t: 0, cook: 0 });
  ctl.input.grenadeHeld = true;
  return true;
}
function grenadeUp(cancel) {
  if (!gren.down) return;
  gren.down = false;
  showAimUi(false);
  document.querySelector('.act.grenade')?.classList.remove('on');
  if (cancel && ctl.cancelGrenade()) { gren.active = false; return; }
  throwVelocity(gren.vel);
  gren.thrown = true;
  ctl.input.grenadeHeld = false; // the wind-up carries on into the throw
}
function updateGrenadeAim(dt) {
  if (!gren.active) return;
  if (!ctl._toss) { Object.assign(gren, { active: false, down: false }); showAimUi(false); return; } // interrupted
  gren.cook += dt;
  if (gren.cook >= GREN_MAX) { blowUpInHand(); return; }
  if (!gren.down) return;
  gren.t += dt;
  if (!gren.aiming && gren.t >= GREN_LONG) showAimUi(true);
  if (gren.aiming) {
    hero.root.localToWorld(throwFrom.copy(hero.throwOrigin));
    Grenades.predict(throwFrom, throwVelocity(gren.vel), arcPts);
    trajectory.update(arcPts, camera);
    const left = Math.max(0, GREN_MAX - gren.cook);
    timerEl.textContent = left.toFixed(1);
    timerEl.classList.toggle('low', left < 1.5);
  }
}

// Held too long: the grenade explodes in the hand, which nobody survives.
function blowUpInHand() {
  const at = new THREE.Vector3();
  if (heldGrenade) heldGrenade.getWorldPosition(at);
  else hero.root.localToWorld(at.copy(hero.throwOrigin));
  Object.assign(gren, { active: false, down: false });
  showAimUi(false);
  document.querySelector('.act.grenade')?.classList.remove('on');
  ctl.input.grenadeHeld = false;
  vitals.grenades = Math.max(0, vitals.grenades - 1);
  effects.explode(at, camera);
  hurt(MAX_HP * 10, { why: 'hand', from: at, pierce: true });
}

// ---- health -------------------------------------------------------------------------------
const vitals = new Vitals();
const hud = createHud();
const HEAL_TIME = 4; // s to put on a bandage
const HEAL_HP = 15;
const deathEl = document.getElementById('death');
const WHY = {
  hand: 'Your grenade went off in your hand.',
  grenade: 'Killed by your own grenade.',
  fall: 'You fell from too high.',
  zone: 'Caught outside the safe zone.',
  bullet: 'You were shot.',
};
const _hitV = new THREE.Vector3();

// A grenade went off at `at`: full damage within 2 m, none past 7 m.
function blast(at) {
  if (!ctl || ctl.dead || mode !== 'play' || online) return; // (online: the server's 'hit')
  const chest = hero.root.position.clone().setY(hero.root.position.y + (ctl.prone ? 0.3 : ctl.crouched ? 0.7 : 1.1));
  const d = blastDamage(chest.distanceTo(at));
  if (d > 0) hurt(d, { why: 'grenade', from: at });
}

// Take damage (from a point, if known): health bar, red flash, which-way arc, flinch or death,
// why 'bullet': `from` is where the shot came from.
function hurt(amount, { why = 'grenade', from = null, pierce = false, head = false, server = false } = {}) {
  if (!ctl || ctl.dead) return;
  // Online, only the server changes your health: a fall or a grenade in your hand is told to it, and its
  // answer comes back here (server: true).
  if (online && !server) { if (why === 'fall' || why === 'hand') online.send({ t: 'self', dmg: amount, why: why === 'fall' ? 'fall' : 'self' }); return; }
  const before = vitals.hp;
  const lost = vitals.damage(amount, { pierce: pierce || server, head }); // (online: the server's damage is final)
  if (lost <= 0 && vitals.alive) return;
  hud.damaged(before);
  let ang = null;
  if (from) {
    _hitV.subVectors(from, hero.root.position).setY(0);
    if (_hitV.lengthSq() > 0.25) {
      // Relative to where the camera looks: 0 = ahead, + = right.
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      ang = Math.atan2(_hitV.x * -fz + _hitV.z * fx, _hitV.x * fx + _hitV.z * fz);
      hud.hitFrom(ang);
    }
  }
  if (!vitals.alive) {
    buzz([60, 40, 160]);
    // Fall the way the blast pushes you.
    const behind = ang !== null && Math.abs(ang) > Math.PI / 2;
    ctl.die(behind ? 'death_from_the_back' : 'death_from_the_front');
    resetInput();
    document.getElementById('deathWhy').textContent = WHY[why] || 'You died.';
    if (match) matchOver(false, why);
    else setTimeout(() => { if (ctl.dead && mode === 'play') deathEl.classList.remove('hidden'); }, 1600);
    return;
  }
  buzz(40);
  // Flinch (upper body), unless the hands are busy.
  if (!ctl.reloading && !ctl.busy && !ctl.healing) hero.playUpper('hit_reaction', { timeScale: 1.4, fade: 0.15 });
}

// The CPU soldier fired from `from` along dir (straight at you): rolled for a hit, less likely the further
// away you are, moving, crouched or lying down; a miss goes a little wide. Walls and trees stop it either way.
const enemies = []; // those in the game (1 to 3, Settings)
const enemyPool = []; // made so far (one taken out of the game is kept for later)
let makeEnemy = null;
// Where each starts (and comes back): in front of the red house's door, facing down the road; by the water
// tower at the forest's west side; by the one at its north-west corner. All far from where you start.
const ENEMY_HOMES = [
  { x: HOUSES[1].x + 1.75, z: HOUSES[1].z + 9.5, facing: 0, name: 'the red house' },
  { x: TOWERS[4].x + 4, z: TOWERS[4].z, facing: Math.PI / 2, name: 'the west of the forest' },
  { x: TOWERS[3].x + 4, z: TOWERS[3].z + 3, facing: Math.PI / 4, name: 'the north of the forest' },
];
function setEnemyCount(n) {
  n = online ? 0 : Math.max(1, Math.min(ENEMY_HOMES.length, n | 0)); // (online: no CPU soldiers yet)
  if (!makeEnemy) return;
  while (enemies.length > n) scene.remove(enemies.pop().root);
  while (enemies.length < n) {
    const i = enemies.length, e = enemyPool[i] ?? (enemyPool[i] = makeEnemy(ENEMY_HOMES[i]));
    e.o.nav = nav;
    e.o.respawn = true; e.o.roam = null; // (after a match: back to coming for you)
    e.spawn(ENEMY_HOMES[i]);
    enemies.push(e);
    scene.add(e.root);
  }
}
// Where the soldiers can walk (ai/navgrid.js): worked out once the map is in place, a little each frame
// (NAV_BUDGET ms) so nothing stalls; until it's ready they run straight at you, as before.
let nav = null, navBuild = null;
const NAV_BUDGET = { play: 2, menu: 6 }; // (more while you're not playing yet)
function startNav() {
  loadMarks.world = performance.now() / 1000;
  const b = solids.box, cell = 0.5, x0 = Math.floor(b.min.x) - 1, z0 = Math.floor(b.min.z) - 1;
  nav = new NavGrid({ x0, z0, nx: Math.ceil((b.max.x - x0 + 1) / cell), nz: Math.ceil((b.max.z - z0 + 1) / cell), cell });
  // (Spread from where you and the soldiers start: everywhere a soldier can walk to from there.)
  const seeds = [SPAWN, ...ENEMY_HOMES].map(({ x, z }) => [x, z, solids.groundAt(x, z, 50)]);
  navBuild = nav.build(solidsSampler(solids), { seeds, chunk: 10 });
  for (const e of enemyPool) e.o.nav = nav;
}
function stepNav() {
  const t0 = performance.now();
  const ms = mode === 'play' ? NAV_BUDGET.play : NAV_BUDGET.menu;
  while (performance.now() - t0 < ms) if (navBuild.next().done) { navBuild = null; loadMarks.nav = performance.now() / 1000; break; }
  loadMarks.navWork += performance.now() - t0;
}
const _eDir = new THREE.Vector3(), _eHit = new THREE.Vector3(), _eSide = new THREE.Vector3();
function enemyShot(e, from, dir) {
  if (e.foe) { soldierShot(e, e.foe, from, dir); return; }
  const me = hero.root.position, dist = from.distanceTo(me);
  const moving = Math.hypot(ctl.input.moveX, ctl.input.moveY) > 0.15;
  const chance = THREE.MathUtils.clamp(0.62 - dist * 0.011, 0.1, 0.6) * (moving ? 0.7 : 1) * (ctl.prone ? 0.55 : ctl.crouched ? 0.8 : 1);
  const hit = !ctl.dead && mode === 'play' && Math.random() < chance;
  _eDir.copy(dir);
  if (!hit) { // wide: off to one side and up or down
    _eSide.crossVectors(_eDir, UP_V).normalize();
    _eDir.addScaledVector(_eSide, rand(0.025, 0.07) * Math.sign(Math.random() - 0.5)).addScaledVector(UP_V, rand(-0.03, 0.04)).normalize();
  }
  let t = solids.ray(from, _eDir, 300, 'shot');
  for (const g of solids.panesHit) solids.breakPane(g.pane, _glassAt.copy(from).addScaledVector(_eDir, g.t), _eDir);
  t = Math.min(t, fieldHit(from, _eDir));
  let at = t < 300 ? _eHit.copy(from).addScaledVector(_eDir, t) : null;
  if (hit && t > dist - 0.7) {
    hurt(rand(9, 13), { why: 'bullet', from: from.clone(), head: Math.random() < 0.08 });
    at = null; // (no dust where it hit you)
  }
  gunFx.shot(e.c.rifle, e.c.muzzle, _eDir, at, camera, { casing: true, smoke: false });
  play('gun', { volume: 0.8, rate: rand(0.95, 1.03), pos: from, camera, wet: 0.35, echo: 0.55 });
}

// A soldier's shot at another soldier: the same odds as at you (by distance, and less if it moves,
// crouches or lies down), stopped by whatever is in the way.
const _sChest = new THREE.Vector3();
function soldierShot(e, foe, from, dir) {
  const dist = from.distanceTo(foe.chest(_sChest)), v = foe.asTarget;
  const chance = THREE.MathUtils.clamp(0.62 - dist * 0.011, 0.1, 0.6) * (v.moving ? 0.7 : 1) * (v.prone ? 0.55 : v.crouched ? 0.8 : 1);
  const hit = !foe.dead && Math.random() < chance;
  _eDir.copy(dir);
  if (!hit) {
    _eSide.crossVectors(_eDir, UP_V).normalize();
    _eDir.addScaledVector(_eSide, rand(0.025, 0.07) * Math.sign(Math.random() - 0.5)).addScaledVector(UP_V, rand(-0.03, 0.04)).normalize();
  }
  let t = solids.ray(from, _eDir, 300, 'shot');
  for (const g of solids.panesHit) solids.breakPane(g.pane, _glassAt.copy(from).addScaledVector(_eDir, g.t), _eDir);
  t = Math.min(t, fieldHit(from, _eDir));
  let at = t < 300 ? _eHit.copy(from).addScaledVector(_eDir, t) : null;
  if (hit && t > dist - 0.7) { foe.damage(rand(9, 13) * (Math.random() < 0.08 ? HEAD_MULT : 1), from.clone(), e); at = null; }
  gunFx.shot(e.c.rifle, e.c.muzzle, _eDir, at, camera, { casing: true, smoke: false });
  play('gun', { volume: 0.8, rate: rand(0.95, 1.03), pos: from, camera, wet: 0.35, echo: 0.55 });
}

// Bandage: tap to start (if hurt and you have one), tap again to stop.
function toggleHeal() {
  if (!ctl || ctl.dead || mode !== 'play') return;
  if (ctl.healing) { ctl.cancelHeal(); return; }
  if (vitals.bandages <= 0 || vitals.hp >= MAX_HP) return;
  if (ctl.startHeal(HEAL_TIME)) hero.startBandage(HEAL_TIME);
}

// ---- the guns: one in the hands, the other put away (Change gun, or 1 / 2 / 3) --------------------
// Nothing in the hands, but a gun to take: Fire takes it out.
const handsEmpty = () => (hero.holstered && !hero.rifleGone) || (hero.rifleGone && hero.hasBackGun);
// A gun by name: the one of the hands is put away or comes out; the other one is swapped in (the
// one in the hands is put away).
function gunTap(name) {
  if (!ctl || ctl.dead || mode !== 'play') return false;
  const at = hero.gunPlace(name);
  if (at === 'hand') return toggleHolster();
  if (at !== 'back') return false; // ('back': the second gun, put away)
  if (ctl.busy || ctl.reloading || ctl.healing || gren.active) return false;
  ctl.input.aim = false;
  ctl.input.fire = false;
  if (!hero.swapGuns()) return false;
  syncGun();
  play('click', { volume: 0.4, rate: 0.75, wet: 0.05, echo: 0 });
  buzz(12);
  return true;
}
// The Change gun button (and 3): the other gun into the hands.
function changeGun() {
  const other = hero?.backGun?.userData.gun;
  return other && hero.hasBackGun ? gunTap(other) : toggleHolster();
}
function toggleHolster() {
  if (!ctl || ctl.dead || mode !== 'play') return false;
  if (hero.rifleGone) return hero.hasBackGun ? gunTap(hero.backGun.userData.gun) : false;
  if (hero.armed) {
    if (ctl.busy || ctl.reloading || ctl.healing || gren.active) return false;
    ctl.input.aim = false;
    ctl.input.fire = false;
    if (!hero.holster(true)) return false;
  } else if (!hero.holster(false)) return false;
  play('click', { volume: 0.4, rate: 0.85, wet: 0.05, echo: 0 });
  buzz(10);
  return true;
}

// ---------------------------------------------------------------------------------------------------------
// Battle royale (offline, against CPU soldiers): everyone starts spread over the districts with only their
// guns, loot lies in the buildings (game/loot.js), the safe zone closes in (game/zone.js), nobody comes back;
// the last one standing wins. The soldiers roam from building to building inside the zone and fight whoever
// they come across (you: they don't fight each other yet). Online matches need the server's side of this:
// see docs/VERDANT-RIDGE.md.
const loot = new LootField(scene, { lite: LITE_MAP });
const zoneWall = makeZoneWall();
scene.add(zoneWall.mesh);
const brHud = document.getElementById('brHud'), brZone = document.getElementById('brZone'), resultEl = document.getElementById('result');
// Players in a match (you and the soldiers): fewer on phones.
const BR_SIZES = isTouch ? [6, 8, 10] : [8, 12, 16];
let brSize = BR_SIZES.includes(+settings.brSize) ? +settings.brSize : BR_SIZES[1];
let match = null; // { zone, kills, t, over, seed, size }
const matchSpots = () => ridge.loot.filter((s) => RIDGE.insidePlay(s.x, s.z, 6));
function startMatch() {
  if (!hero || !makeEnemy || online) return;
  const seed = (Math.random() * 2 ** 31) | 0;
  if (ctl.dead) ctl.revive();
  setMode('play');
  const zone = new SafeZone({ area: RIDGE.PLAY, seed, land: (x, z) => !RIDGE.inWater(x, z) && RIDGE.heightAt(x, z) < 14 });
  match = { zone, kills: 0, t: 0, over: false, seed, size: brSize, zoneHurt: 0 };
  const spots = matchSpots(), starts = pickSpawns(spots, brSize, { seed });
  loot.set(rollLoot(ridge.loot, { seed }));
  // You.
  deathEl.classList.add('hidden'); resultEl.classList.add('hidden');
  vitals.reset();
  vitals.reserve = 100; vitals.grenades = 1; vitals.bandages = 1; // (light: the rest is found)
  gunInHands = null; hud.reset();
  const me = starts[0];
  hero.root.position.set(me.x, solids.groundAt(me.x, me.z, me.y + 1), me.z);
  ctl.vy = 0; ctl.facing = hero.root.rotation.y = me.facing; yaw = me.facing + Math.PI;
  // The soldiers: one at each of the other starts.
  while (enemies.length) scene.remove(enemies.pop().root);
  for (let i = 1; i < starts.length; i++) {
    const s = starts[i], e = enemyPool[i - 1] ?? (enemyPool[i - 1] = makeEnemy({ ...s, name: s.district }));
    e.o.nav = nav; e.o.respawn = false;
    e.o.roam = (e) => { const g = roamGoal(spots, zone.next.r > 0 ? zone.next : zone.cur, e.root.position); g.stale = () => zone.outside(g.x, g.z) > -2; return g; };
    e.spawn({ x: s.x, z: s.z, facing: s.facing, name: s.district });
    enemies.push(e); scene.add(e.root);
  }
  // The drop-in: everyone hangs high over their start for the countdown, then falls and steers in
  // (game/drop.js). The soldiers aim for open ground near their start (not a roof).
  const lift = (root, c, extra) => { root.position.y += DROP.height + extra; c.grounded = false; c.vy = 0; c.chute = new Chute(); };
  lift(hero.root, ctl, 0);
  if (hero.armed) hero.holster(true); // (the gun on the back for the drop: Fire takes it out once down)
  pitch = 0.75; // looking down at the map, to pick where to land
  enemies.forEach((e) => { e.dropTo = openGroundNear(e.root.position.x, e.root.position.z); lift(e.root, e.ctl, rand(-6, 6)); });
  match.phase = 'countdown'; match.count = COUNTDOWN;
  brHud.classList.remove('hidden'); brZone.classList.remove('hidden');
  updateMatchHud();
  toast(`Battle royale: ${brSize} players. Steer your drop with the move controls; Jump opens the canopy early. Find ammo, armour and first aid in the buildings; stay inside the blue circle. Last one standing wins.`, 7000);
}
const COUNTDOWN = 5; // s before the drop
const brCount = document.getElementById('brCount');
// Open ground (no roof, no water) near (x, z): where a soldier aims to land (in the old forest, anywhere).
function openGroundNear(x, z) {
  for (let r = 0; r <= 40; r += 4) {
    for (let k = 0, n = r ? 12 : 1; k < n; k++) {
      const a = (k / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (!RIDGE.insidePlay(px, pz) || RIDGE.inWater(px, pz)) continue;
      if (onField(px, pz) || Math.abs(solids.groundAt(px, pz, 200) - RIDGE.heightAt(px, pz)) < 0.3) return { x: px, z: pz }; // (the forest's ground is its own: any spot there; a soldier on a roof walks off it)
    }
  }
  return { x, z };
}
let heroCanopy = null;
// The canopies: shown over whoever is under one.
function updateCanopies() {
  if (!heroCanopy) hero.root.add(heroCanopy = makeCanopy());
  heroCanopy.userData.open(ctl.chute?.opened ? ctl.chute.openT : 0);
  for (const e of enemies) {
    if (!e.canopy) e.root.add(e.canopy = makeCanopy());
    e.canopy.userData.open(e.ctl.chute?.opened ? e.ctl.chute.openT : 0);
  }
}
const aliveCount = () => enemies.filter((e) => !e.dead).length + (ctl?.dead ? 0 : 1);
function matchKill(e) {
  if (!match || match.over) return;
  if (e.lastBy) toast(`A soldier was taken out by another in ${districtName(e.root.position)}. ${aliveCount()} left.`, 2600);
  else if (e.lastFrom) { match.kills++; toast(`You took out a soldier in ${districtName(e.root.position)}. ${aliveCount()} left.`, 2600); }
  else toast(`A soldier fell to the zone. ${aliveCount()} left.`, 2600);
  updateMatchHud();
  if (!ctl.dead && enemies.every((x) => x.dead)) matchOver(true);
}
const districtName = (p) => RIDGE.districtAt(p.x, p.z)?.name ?? 'the open';
function matchOver(won, why) {
  if (!match || match.over) return;
  match.over = true;
  const place = won ? 1 : aliveCount() + 1, t = match.t, mm = Math.floor(t / 60), ss = String(Math.floor(t % 60)).padStart(2, '0');
  document.getElementById('resultTitle').textContent = won ? 'Victory' : `${ordinal(place)} place`;
  document.getElementById('resultSub').textContent = won ? 'Last one standing on Verdant Ridge.' : (WHY[why] || 'You were taken out.');
  document.getElementById('resultStats').innerHTML = `<span><b>${ordinal(place)}</b>of ${match.size}</span><span><b>${match.kills}</b>kills</span><span><b>${mm}:${ss}</b>survived</span>`;
  resultEl.classList.toggle('lost', !won);
  setTimeout(() => { if (match?.over) { resultEl.classList.remove('hidden'); document.exitPointerLock?.(); } }, won ? 600 : 1800);
  if (won) { play('click', { volume: 0.6 }); buzz([30, 60, 30]); }
}
function endMatch() {
  if (!match) return;
  match = null;
  loot.clear();
  maps.setZone(null);
  zoneWall.update(0, null);
  brHud.classList.add('hidden'); brZone.classList.add('hidden'); resultEl.classList.add('hidden'); brCount.classList.add('hidden');
  ctl.chute = null; heroCanopy?.userData.open(0);
  while (enemies.length) scene.remove(enemies.pop().root);
  setEnemyCount(settings.bots);
  vitals.reset(); gunInHands = null; hud.reset();
}
let _hudAlive = -1, _hudKills = -1, _hudZone = '';
function updateMatchHud() {
  if (!match) return;
  const a = aliveCount();
  if (a !== _hudAlive) brHud.querySelector('[data-alive]').textContent = _hudAlive = a;
  if (match.kills !== _hudKills) brHud.querySelector('[data-kills]').textContent = _hudKills = match.kills;
}
function updateMatch(dt) {
  const z = match.zone, p = hero.root.position;
  updateCanopies();
  // The countdown (everyone hanging still), then the drop; the zone's clock starts with the drop.
  if (match.phase === 'countdown') {
    match.count -= dt;
    const n = Math.ceil(match.count);
    if (brCount.dataset.n !== String(n)) {
      brCount.dataset.n = n; brCount.classList.remove('hidden');
      brCount.innerHTML = n > 0 ? `<b>${n}</b><span>Drop in: steer with the move controls · Jump opens the canopy</span>` : '<b>GO</b>';
      if (n > 0) play('click', { volume: 0.4, rate: 0.9 });
    }
    if (match.count <= 0) {
      match.phase = 'drop';
      ctl.chute?.release();
      for (const e of enemies) e.ctl.chute?.release();
      play('click', { volume: 0.6, rate: 1.3 }); buzz(20);
      setTimeout(() => { if (match?.phase !== 'countdown') brCount.classList.add('hidden'); }, 900);
    }
  }
  if (match.phase !== 'countdown') {
    if (!match.over) match.t += dt;
    z.update(dt);
  }
  maps.setZone({ cur: z.cur, next: z.done ? null : z.next });
  zoneWall.update(dt, z.cur, camera.position);
  // Outside: health lost every second (blue edge on the screen meanwhile).
  const out = z.outside(p.x, p.z) > 0;
  if (out && !ctl.dead) {
    match.zoneHurt += dt;
    if (match.zoneHurt >= 1) { match.zoneHurt -= 1; hurt(z.dps, { why: 'zone', pierce: true }); }
  } else match.zoneHurt = 0;
  for (const e of enemies) if (!e.dead && z.outside(e.root.position.x, e.root.position.z) > 0) e.damage(z.dps * dt, null);
  // Loot: walk over it.
  const got = ctl.dead ? null : loot.update(dt, p, vitals);
  if (got) { toast(`+ ${ITEMS[got.kind].name}`, 1600); play('click', { volume: 0.5, rate: 1.4 }); buzz(12); }
  // The zone's line.
  const left = Math.ceil(z.timeLeft), txt = z.done ? 'Final zone' : `${z.shrinking ? 'Zone closing' : 'Zone shrinks in'} ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}${out ? ' · OUTSIDE: get in!' : ''}`;
  if (txt !== _hudZone) { brZone.textContent = _hudZone = txt; brZone.classList.toggle('closing', z.shrinking); brZone.classList.toggle('outside', out); }
  updateMatchHud();
}
document.getElementById('brBtn').addEventListener('click', startMatch);
document.getElementById('againBtn').addEventListener('click', () => { endMatch(); startMatch(); });
document.getElementById('resultMenu').addEventListener('click', () => { endMatch(); setMode('viewer'); });
{
  const el = document.getElementById('brSize');
  el.innerHTML = '<span>Players</span>' + BR_SIZES.map((n) => `<button data-n="${n}">${n}</button>`).join('');
  const mark = () => el.querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.n === brSize));
  el.addEventListener('click', (e) => { const n = +e.target.dataset?.n; if (n) { brSize = n; settings.brSize = n; saveSettings(); mark(); } });
  mark();
}

function respawn() {
  // Online: ask the server (it says where, with 'spawn'); it waits RESPAWN_MS after a death.
  if (online) { if (ctl?.dead) { online.send({ t: 'respawn' }); setTimeout(() => { if (ctl.dead) online?.send({ t: 'respawn' }); }, 3200); } return; }
  deathEl.classList.add('hidden');
  for (const e of enemies) e.spawn(); // back where they started too
  vitals.reset();
  gunInHands = null; // (the refilled ammo is the Thompson's: matched to the gun in the hands next frame)
  hud.reset();
  if (!ctl?.dead) return;
  ctl.revive();
}
document.getElementById('respawnBtn').addEventListener('click', respawn);

function resetInput() {
  if (!ctl) return;
  if (gren.down) grenadeUp(true);
  Object.assign(ctl.input, { moveX: 0, moveY: 0, walk: false, sprint: false, aim: false, fire: false, peek: 0 });
  peek = 0;
  setFreeLook(false);
  fireHeld.clear();
  for (const release of buttonRelease) release(); // (a finger still down must press again)
  touch.unlock();
  document.querySelectorAll('.act.on, .act.pressed').forEach((b) => b.classList.remove('on', 'pressed'));
}

// On phones, play full screen (and landscape where the browser allows it).
async function goFullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch { /* iOS Safari: not supported, the game still works */ }
}

// ---- loop ------------------------------------------------------------------------------------
const clock = new THREE.Clock();
// ---- sights: red dot or 4x scope ------------------------------------------------------------
let sight = 'red';
const sightBtnTxt = document.querySelector('#actions [data-act="sight"] .sw-txt');
// The other sight, if it is in the backpack.
function swapSight() { setSight(sight === 'red' ? '4x' : 'red'); }
function setSight(name) {
  if (!hero) return;
  sight = hero.setSight(name === '4x' ? '4x' : 'red');
  if (settings.sight !== sight) { settings.sight = sight; saveSettings(); }
  if (sightBtnTxt) sightBtnTxt.textContent = sight === '4x' ? '4×' : '1×';
  if (mode === 'play') { play('click', { volume: 0.35, rate: 1.3, wet: 0.05, echo: 0 }); buzz(8); }
}
const SIGHTS = {
  // A red dot barely magnifies; the eye also sits back, up and right of the sight, so the
  // shoulder stays in view and the surroundings are easy to watch.
  red: { zoom: 1.1, sway: 1, sens: 1, back: 0.5, up: 0.12, right: 0.17 },
  '4x': { zoom: 4, sway: 1.6, sens: SCOPE_MATCH },
  // The pistol's own sights (the scopes are on the Thompson's receiver).
  iron: { zoom: 1.1, sway: 1, sens: 1, back: 0.5, up: 0.12, right: 0.17 },
};
// The sight in use: the Thompson's red dot or 4x, or the pistol's own sights.
const viewSight = () => (hero?.rifle.userData.gun === 'pistol' ? 'iron' : sight);

// ---- aiming through the sight ----------------------------------------------------------------
// ads: 0 = normal camera, 1 = looking through the red dot (eased). The camera
// moves to the eye behind the sight; the red dot is drawn where the rifle
// actually points, so recoil and sway move it, and shots go there.
let adsT = 0, ads = 0, wasAim = false, swayT = 0;
let thirdFov = 55;
const thirdPos = new THREE.Vector3(), viewDir = new THREE.Vector3(), rayFrom = new THREE.Vector3();
const sightEye = new THREE.Vector3(), lastEye = new THREE.Vector3(), sightFwd = new THREE.Vector3();
const dotPoint = new THREE.Vector3(), dotNdc = new THREE.Vector3();
const sightFov = () => THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(baseFov()) / 2) / SIGHTS[viewSight()].zoom));
const DOT_COLOURS = { red: '#ff2b2b', green: '#3dff5c', yellow: '#ffe53a' };
const sightEl = document.getElementById('sight');
const sightBlurEl = document.getElementById('sightBlur');
const sightAmmo = sightEl.querySelector('.s-ammo');
const hitMarkEl = document.getElementById('hitMark');
const crossEl = document.getElementById('crosshair');
let dotX = 0, dotY = 0;
// Where the ray from `from` along `dir` meets the ground (or 250 m away).
// The see-through material (TilesGlass in the old house) holds the windows' glass and the chain-mesh
// grilles: each pane of glass (a thin box, 12 faces) becomes a mesh of its own that can break; what
// is left is grille (bullets and the view go through its holes, the player and grenades don't).
function splitGlass(model) {
  const meshes = [];
  model.traverse((o) => { if (o.isMesh && /glass/i.test(o.material.name || o.name)) meshes.push(o); });
  for (const o of meshes) {
    const g = o.geometry, P = g.attributes.position, I = g.index;
    if (!I) continue;
    // Faces joined by shared corners (positions to the millimetre).
    const ids = new Map(), vid = new Int32Array(P.count);
    for (let i = 0; i < P.count; i++) {
      const k = `${Math.round(P.getX(i) * 1000)},${Math.round(P.getY(i) * 1000)},${Math.round(P.getZ(i) * 1000)}`;
      if (!ids.has(k)) ids.set(k, ids.size);
      vid[i] = ids.get(k);
    }
    const up = new Int32Array(ids.size).map((_, i) => i);
    const root = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
    for (let i = 0; i < I.count; i += 3) { const a = root(vid[I.getX(i)]); up[root(vid[I.getX(i + 1)])] = a; up[root(vid[I.getX(i + 2)])] = a; }
    const parts = new Map();
    for (let i = 0; i < I.count; i += 3) { const r = root(vid[I.getX(i)]); (parts.get(r) || parts.set(r, []).get(r)).push(I.getX(i), I.getX(i + 1), I.getX(i + 2)); }
    const keep = [], box = new THREE.Box3(), v = new THREE.Vector3(), size = new THREE.Vector3();
    o.updateMatrixWorld(true);
    const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert().multiply(o.matrixWorld);
    for (const idx of parts.values()) {
      box.makeEmpty();
      for (const i of idx) box.expandByPoint(v.fromBufferAttribute(P, i).applyMatrix4(toModel));
      box.getSize(size);
      const dims = [size.x, size.y, size.z].sort((a, b) => a - b);
      if (idx.length === 36 && dims[0] < 0.03 && dims[1] > 0.4) {
        const pg = new THREE.BufferGeometry();
        for (const [name, attr] of Object.entries(g.attributes)) pg.setAttribute(name, attr);
        pg.setIndex(idx);
        const pane = new THREE.Mesh(pg, o.material);
        pane.name = 'glass pane';
        pane.position.copy(o.position); pane.quaternion.copy(o.quaternion); pane.scale.copy(o.scale);
        pane.userData.glass = true;
        o.parent.add(pane);
      } else keep.push(...idx);
    }
    g.setIndex(keep);
    o.userData.see = true;
  }
}

// Takes out the faces of a model whose centres lie inside `box` (in the model's own space).
function cutOut(model, box) {
  model.updateMatrixWorld(true);
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert(), v = new THREE.Vector3(), c = new THREE.Vector3();
  model.traverse((o) => {
    if (!o.isMesh || !o.geometry.index) return;
    const P = o.geometry.attributes.position, I = o.geometry.index, m = new THREE.Matrix4().multiplyMatrices(toModel, o.matrixWorld), keep = [];
    const add = (i) => c.add(v.fromBufferAttribute(P, i).applyMatrix4(m));
    for (let i = 0; i < I.count; i += 3) {
      c.set(0, 0, 0); add(I.getX(i)); add(I.getX(i + 1)); add(I.getX(i + 2));
      if (!box.containsPoint(c.divideScalar(3))) keep.push(I.getX(i), I.getX(i + 1), I.getX(i + 2));
    }
    if (keep.length < I.count) o.geometry.setIndex(keep);
  });
}
// A wall between the player's head and the camera: the camera comes in front of it. Three rays side by side
// (a hand's width apart) and the middle one of their distances: a thin post or brace (a tower's lattice, a
// railing) that only crosses one of them doesn't count, so the camera doesn't jump in and out round it. It
// comes in at once, and eases back out (each caller, by its key, keeps its own distance).
const _camDir = new THREE.Vector3(), _camSide = new THREE.Vector3(), _camFrom = new THREE.Vector3();
const camRoom = {};
let camDt = 1 / 60;
const CAM_PROBES = [[-0.22, 0], [0.22, 0], [0, 0.16], [0, -0.16]], _camHits = new Float64Array(4), _camUp = new THREE.Vector3();
function keepCamOut(from, cam, key = 'aim') {
  _camDir.subVectors(cam, from);
  const len = _camDir.length();
  if (len < 1e-4) return;
  _camDir.divideScalar(len);
  _camSide.set(-_camDir.z, 0, _camDir.x);
  if (_camSide.lengthSq() < 1e-6) _camSide.set(1, 0, 0); else _camSide.normalize();
  _camUp.crossVectors(_camSide, _camDir);
  // Four rays the shape of the view's edges: left, right, above and below (three side by side before: a low
  // ceiling, stairs overhead or a ledge under the camera went unseen). The camera stops short of the nearest hit,
  // before the view's edge goes into it.
  for (let i = 0; i < 4; i++) {
    const [sx, sy] = CAM_PROBES[i];
    _camFrom.copy(from).addScaledVector(_camSide, sx).addScaledVector(_camUp, sy);
    _camHits[i] = solids.ray(_camFrom, _camDir, len + 0.25, 'cam');
  }
  const want = Math.min(len, Math.max(0.1, Math.min(..._camHits) - 0.25));
  const prev = camRoom[key] ?? want;
  const d = camRoom[key] = want < prev ? want : prev + (want - prev) * (1 - Math.exp(-5 * camDt));
  if (d < len) cam.copy(from).addScaledVector(_camDir, d);
  pushOffWalls(cam, from);
}
// Walls beside, above, below or behind the camera that the rays from the head don't meet (the camera sliding
// along a wall, a ceiling just over it): step it away from them, so the view's near edge (0.1 m from the eye,
// about 0.11 m to each side) doesn't cut into them. Only where the head can still see the new spot.
const CAM_ROOM = 0.18, _camPush = new THREE.Vector3(), _camTry = new THREE.Vector3();
function pushOffWalls(cam, from) {
  _camPush.set(0, 0, 0);
  if (!solids.roomFor(cam, CAM_ROOM, _camPush)) return;
  // (Faces on more than one side add up: no more than the room itself.)
  if (_camPush.lengthSq() > CAM_ROOM * CAM_ROOM) _camPush.setLength(CAM_ROOM);
  _camTry.copy(cam).add(_camPush);
  // (Not through another wall: the head must still see the new spot.)
  _camDir.subVectors(_camTry, from);
  const len = _camDir.length();
  if (len < 1e-4) return;
  if (solids.ray(from, _camDir.divideScalar(len), len + 0.05, 'cam') > len + 0.04) cam.copy(_camTry);
}
// Where a ray going down meets the forest's own floor (y = 0, not in solids: the terrain mesh has a hole
// there), or Infinity. Elsewhere the Verdant Ridge terrain is in solids, so its rays already stop on it.
function fieldHit(from, dir) {
  if (dir.y > -1e-3) return Infinity;
  const t = -from.y / dir.y;
  return onField(from.x + dir.x * t, from.z + dir.z * t) ? t : Infinity;
}
function rayTarget(out, from, dir) {
  let d = Math.min(250, solids.ray(from, dir, 250, 'see'));
  d = Math.min(d, fieldHit(from, dir));
  return out.copy(from).addScaledVector(dir, d);
}
// A short X on the aim point when a shot hits someone (a bigger X for more hits at once).
function hitMark(pellets = 1) {
  hitMarkEl.style.setProperty('--hm', String(1 + Math.min(8, pellets - 1) * 0.12));
  hitMarkEl.style.scale = String(1 + Math.min(8, pellets - 1) * 0.06);
  const r = ads > 0.5 ? null : crossEl.getBoundingClientRect();
  hitMarkEl.style.left = `${r ? r.left + r.width / 2 : dotX}px`;
  hitMarkEl.style.top = `${r ? r.top + r.height / 2 : dotY}px`;
  hitMarkEl.classList.remove('show');
  void hitMarkEl.offsetWidth; // restart the animation
  hitMarkEl.classList.add('show');
  play('mark', { volume: 0.6, wet: 0, echo: 0 });
  buzz(15);
}

// Runs after the character has moved (so the camera sits exactly behind the sight this frame).
let camHugsHead = false;
function placeCamera() {
  const vs = viewSight(), S = SIGHTS[vs];
  // (Also when a wall has pushed the camera up against the head: rather than a view of the inside of the head.
  // A little apart to come back, so it doesn't flicker at the edge.)
  const near = thirdPos.distanceTo(orbitCentre);
  camHugsHead = ads < 0.3 && near < (camHugsHead ? TOO_CLOSE + 0.1 : TOO_CLOSE);
  hero.setFirstPerson((ads > 0.55 && !S.back) || camHugsHead); // the red-dot view sits behind the head
  // Looking down the 4x scope: the scope picture replaces the rifle.
  const scoped = vs === '4x' && ads > 0.85;
  hero.hideRifle(scoped);
  sightEl.classList.toggle('x4', vs === '4x');
  hero.recoilScale = (1 - 0.6 * ads) * gunNow().kick;
  hero.rifle.updateMatrixWorld(true);
  hero.sightEye(sightEye);
  lastEye.copy(sightEye);
  if (ads > 0) {
    // The view's eye: behind the sight (pulled back over the shoulder for the red dot).
    rayFrom.copy(sightEye);
    // (Lying down the head is lower and further back behind the sight: the eye goes further back, up and right, over the head.)
    if (S.back) { const pk = ctl.prone ? 1 : 0; rayFrom.addScaledVector(viewDir, -(S.back + pk * 0.3)).addScaledVector(right, S.right + pk * 0.3).y += S.up + pk * 0.2; }
    camera.position.lerpVectors(thirdPos, rayFrom, ads);
    camera.lookAt(rayFrom.copy(camera.position).add(viewDir));
    camera.rotateZ(-hero.peek * 0.22 * ads); // peeking tilts the view too
  }
  camera.fov = THREE.MathUtils.lerp(thirdFov, sightFov(), ads) + fovPunch * (1 - 0.6 * ads);
  camera.near = ads > 0.01 ? 0.02 : 0.1;
  camera.updateProjectionMatrix();
  if (effects.shake > 0.01) {
    const k = effects.shake * 0.06;
    camera.rotation.x += (Math.random() - 0.5) * k;
    camera.rotation.y += (Math.random() - 0.5) * k;
  }
  camera.updateMatrixWorld();

  // The red dot: where the rifle points, far away, on screen.
  hero.sightDir(sightFwd);
  rayTarget(dotPoint, sightEye, sightFwd);
  dotNdc.copy(sightEye).addScaledVector(sightFwd, 300).project(camera);
  dotX = (dotNdc.x * 0.5 + 0.5) * innerWidth;
  dotY = (-dotNdc.y * 0.5 + 0.5) * innerHeight;
  const on = ads > 0.5;
  document.body.classList.toggle('ads', on);
  sightEl.style.opacity = Math.max(0, Math.min(1, vs === '4x' ? (ads - 0.7) * 6 : (ads - 0.5) * 2.5));
  sightEl.style.setProperty('--x', `${dotX}px`);
  sightEl.style.setProperty('--y', `${dotY}px`);
  // 4x: everything outside the scope is blurred (more than the red dot's soft edge).
  sightBlurEl.style.opacity = vs === '4x' ? sightEl.style.opacity : 0;
  sightBlurEl.style.setProperty('--x', `${dotX}px`);
  sightBlurEl.style.setProperty('--y', `${dotY}px`);
  sightEl.style.setProperty('--dot', DOT_COLOURS[settings.dotColor] || DOT_COLOURS.red);
  // Low ammo shows right under the dot, so you never look away from the sight.
  const m = vitals.mag;
  const txt = m === 0 ? 'RELOAD' : m <= gunNow().low ? String(m) : '';
  if (sightAmmo.textContent !== txt) sightAmmo.textContent = txt;
  sightAmmo.classList.toggle('empty', m === 0);
}

let kick = 0; // small visual camera jolt per shot
let fovPunch = 0; // degrees the view widens for a moment after a heavy shot
let recoilDebt = 0; // part of the recoil climb that recovers after the burst
const muzzlePos = new THREE.Vector3();
const shotDir = new THREE.Vector3();
const shotHit = new THREE.Vector3();
const rand = (a, b) => a + Math.random() * (b - a);
const stateEl = document.getElementById('state');
if (/[?&]debug\b/.test(location.search)) stateEl.classList.remove('hidden'); // animation state, for development
const lookDir = new THREE.Vector3();
const right = new THREE.Vector3();
const pivot = new THREE.Vector3();
const aimRay = new THREE.Vector3();
const orbitCentre = new THREE.Vector3(), aimFromCam = new THREE.Vector3(), camDir = new THREE.Vector3();
const aimPoint = new THREE.Vector3();
const aimFrom = new THREE.Vector3();
let sideOffset = 0;
let camUp = 0; // how far above the head the camera's pivot is (eased)
// Camera angles (Settings > Camera): how far behind the player (m), how far to the right of them (m), how
// far above the head the camera looks from (m, eased out while aiming), and how much closer aiming brings it.
// pubg: the classic battle-royale third person: well back and above, the player low and left of the
// crosshair, with a wide view of the ground ahead.
const CAMERAS = {
  pubg: { dist: 2.75, side: 0.55, up: 0.32, aimIn: 1.15 },
  shoulder: { dist: 1.5, side: 0.42, up: 0, aimIn: 0.3 },
  centre: { dist: 1.5, side: 0, up: 0, aimIn: 0.3 },
};
let stanceDrop = 0; // how much lower the camera is: crouched, lying down
const _fwdFlat = new THREE.Vector3();
// Smoothed body centre, so the camera keeps the player in the middle of the screen.
const focus = new THREE.Vector3();
const focusTarget = new THREE.Vector3();
function updateFocus(dt) {
  hero.getCenter(focusTarget);
  focus.x += (focusTarget.x - focus.x) * (1 - Math.exp(-10 * dt));
  focus.z += (focusTarget.z - focus.z) * (1 - Math.exp(-10 * dt));
  // The height eases (stairs, jumps) and dips a little on a hard landing; climbing and falls are followed closely.
  focus.y = ctl && mode === 'play'
    ? camHeight.update(dt, hero.root.position.y, { grounded: ctl.grounded, climbing: !!ctl.move, vy: ctl.vy })
    : (camHeight.reset(hero.root.position.y), hero.root.position.y);
}
const camHeight = new CameraHeight();
// Which shoulder the camera looks over (T, or the shoulder button): the player stands left of the
// crosshair (right shoulder, as usual) or right of it, to look round a corner on the left.
const shoulder = new Shoulder();
const shoulderEl = document.querySelector('[data-act="shoulder"] .sw-txt');
function switchShoulder() {
  shoulder.toggle();
  if (shoulderEl) shoulderEl.textContent = shoulder.want > 0 ? 'R' : 'L';
}

// Where the player stands, at the top centre: X, height Y, Z (metres) and the way they face
// (0° = +Z, 90° = +X). Tap it to copy "x, y, z".
const coordsEl = document.getElementById('coords');
let coordsText = '';
function showCoords() {
  const p = hero.root.position, f = (v) => (v < 0 ? '' : ' ') + v.toFixed(1);
  const deg = ((Math.round(THREE.MathUtils.radToDeg(ctl.facing)) % 360) + 360) % 360;
  const t = `X${f(p.x)}  Y${f(p.y)}  Z${f(p.z)}  ${String(deg).padStart(3)}°`;
  if (t !== coordsText) coordsEl.textContent = coordsText = t;
}
const copyCoords = (e) => {
  e.preventDefault(); e.stopPropagation();
  const p = hero?.root.position;
  if (!p) return;
  const text = `${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}`;
  navigator.clipboard?.writeText(text).then(() => toast(`Copied ${text}`, 1500), () => toast(text, 3000));
};
coordsEl.addEventListener('click', copyCoords);
coordsEl.addEventListener('touchstart', copyCoords, { passive: false });

function updatePlay(dt) {
  syncGun();
  showCoords();
  const inp = ctl.input;
  if (hero.holstered || hero.rifleGone) inp.aim = false; // nothing to aim with the rifle on the back or on the ground
  // Keyboard or joystick -> camera-relative move input.
  let mx = 0, my = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) my += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) my -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
  if (mx || my) {
    const l = Math.hypot(mx, my) / 0.9; // keyboard = run; Shift sprints, Alt walks
    mx /= l; my /= l;
  } else {
    mx = touch.stick.x; // phone: push the stick all the way up to sprint
    my = touch.stick.y;
  }
  inp.moveX = mx;
  inp.moveY = my;
  inp.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  inp.walk = keys.has('AltLeft') || keys.has('AltRight');
  inp.peek = peek;
  if (bench?.running) driveBench(dt, inp);

  ctl.update(dt, yaw + Math.PI);
  stateEl.textContent = (ctl.busy || ctl.state).replace(/_/g, ' ');
  kick *= Math.exp(-14 * dt);
  fovPunch *= Math.exp(-12 * dt);
  // Recoil recovery: once the trigger is released, the aim settles back down part of the way.
  if (!inp.fire && recoilDebt > 0) {
    const r = recoilDebt * (1 - Math.exp(-7 * dt));
    pitch += r;
    recoilDebt -= r;
  }

  // Aiming: a click and a light buzz, then the view moves into the sight
  // (0.18 s in, 0.12 s out). Not while reloading, throwing, bandaging or in the air;
  // the sight comes back up afterwards if aim is still on.
  if (inp.aim && !wasAim) { play('click', { volume: 0.5, wet: 0.05, echo: 0 }); buzz(8); }
  wasAim = inp.aim;
  const sightView = settings.aimView !== 'shoulder';
  const adsWanted = sightView && inp.aim && !freeLook && !ctl.dead && !ctl.reloading && !ctl.healing && !ctl.busy && !gren.active;
  adsT = adsWanted ? Math.min(1, adsT + dt / 0.18) : Math.max(0, adsT - dt / 0.12);
  ads = adsT * adsT * (3 - 2 * adsT);
  // Holding the rifle up: a slow breathing drift, steadier crouched, steadier still lying down, more when moving.
  swayT += dt;
  const moving = Math.hypot(inp.moveX, inp.moveY) > 0.15;
  const amp = (ctl.prone ? 0.0006 : ctl.crouched ? 0.0012 : 0.0025) * (moving ? 2.5 : 1) * ads * SIGHTS[viewSight()].sway;
  const swayYaw = (Math.sin(swayT * 0.9) + 0.3 * Math.sin(swayT * 2.3)) * amp;
  const swayPitch = Math.sin(swayT * 1.3 + 1) * amp * 0.7;

  // Close over-the-shoulder camera; zooms in while aiming.
  const aim = inp.aim ? 1 : 0;
  camDt = dt;
  thirdFov += (baseFov() - aim * 15 - thirdFov) * (1 - Math.exp(-10 * dt));
  const p = pitch - kick + swayPitch;
  const proneK = Math.min(1, Math.max(0, (stanceDrop - 0.45) / 0.35)); // 0 crouched or up, 1 lying down
  const CAM = CAMERAS[settings.camera] ?? CAMERAS.pubg;
  const dist = CAM.dist - aim * CAM.aimIn + proneK * (0.45 - aim * 0.25); // lying down: a little further back, to see over the body
  const vy = yaw + swayYaw;
  lookDir.set(-Math.sin(vy) * Math.cos(p), -Math.sin(p), -Math.cos(vy) * Math.cos(p)); // where the player aims
  viewDir.copy(lookDir);
  right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  // Lower crouched, and close to the ground lying down (eased, so getting down and up is smooth).
  stanceDrop += ((ctl.prone ? 0.8 : ctl.crouched ? 0.45 : 0) - stanceDrop) * (1 - Math.exp(-(ctl.prone || stanceDrop > 0.5 ? 4 : 30) * dt));
  camUp += (CAM.up * (1 - aim) - camUp) * (1 - Math.exp(-10 * dt));
  pivot.copy(focus).y += 1.68 - stanceDrop + camUp;
  // Lying down, the camera looks over the head and shoulders rather than down the length of the body.
  if (proneK > 0) pivot.addScaledVector(_fwdFlat.set(lookDir.x, 0, lookDir.z).normalize(), 0.45 * proneK);
  orbitCentre.copy(pivot);
  // Over the shoulder: the camera sits to the right, so the player stands left
  // of the crosshair. Aiming always steps a little further right.
  sideOffset += ((CAM.side + aim * 0.3) * shoulder.update(dt) - sideOffset) * (1 - Math.exp(-10 * dt));
  pivot.addScaledVector(right, sideOffset + hero.peek * 0.45); // peeking moves the camera with the head
  aimFromCam.copy(pivot).addScaledVector(lookDir, -dist);
  aimFromCam.y = Math.max(aimFromCam.y, 0.3);
  keepCamOut(orbitCentre, aimFromCam);
  // Free look: orbit round the player (centred, a little further out); eases back when it ends.
  freeK += ((freeLook ? 1 : 0) - freeK) * (1 - Math.exp(-8 * dt));
  if (!freeLook) { const e = 1 - Math.exp(-7 * dt); freeYaw -= freeYaw * e; freePitch -= freePitch * e; }
  if (freeK > 1e-3 || Math.abs(freeYaw) > 1e-3 || Math.abs(freePitch) > 1e-3) {
    const cy = vy + freeYaw, cp = THREE.MathUtils.clamp(p + freePitch, -0.6, 1.2);
    camDir.set(-Math.sin(cy) * Math.cos(cp), -Math.sin(cp), -Math.cos(cy) * Math.cos(cp));
    pivot.lerp(orbitCentre, freeK);
    camera.position.copy(pivot).addScaledVector(camDir, -(dist + 1.1 * freeK));
    camera.position.y = Math.max(camera.position.y, 0.3);
    keepCamOut(orbitCentre, camera.position, 'free');
    camera.lookAt(pivot.addScaledVector(camDir, 10));
  } else {
    camera.position.copy(aimFromCam);
    camera.lookAt(pivot.addScaledVector(lookDir, 10));
  }
  thirdPos.copy(camera.position);
  // Where the crosshair points: the ground, or far away into the sky (seen
  // from the eye behind the sight when aiming through it).
  rayTarget(aimPoint, rayFrom.lerpVectors(aimFromCam, lastEye, ads), aimRay.copy(lookDir));
  hero.aimDir = (hero.aimDir || new THREE.Vector3()).copy(aimPoint).sub(hero.rifle.getWorldPosition(aimFrom)).normalize();
  if (ctl.shotFired) { ctl.shotFired = false; fire(inp); }
  updateGrenadeAim(dt);
  const up = hero.upper;
  // The Change gun button names the gun it changes to.
  const swapTo = hero.backGun?.userData.gun === 'pistol' ? 'Pistol' : 'Thompson';
  if (swapLbl && swapLbl.textContent !== swapTo) swapLbl.textContent = swapTo;
  hud.update(dt, {
    v: vitals,
    healP: ctl.healing ? ctl.healing.t / ctl.healing.dur : null,
    reloadP: ctl.reloading === 'prone_reloading' ? Math.min(1, hero.actions.prone_reloading.time / hero.clips.prone_reloading.duration) : ctl.reloading && up ? Math.min(1, up.action.time / up.action.getClip().duration) : null,
    cook: gren.active && !gren.thrown ? Math.max(0, GREN_MAX - gren.cook) : null,
    aimOn: inp.aim,
    crouchOn: ctl.crouched,
    proneOn: ctl.prone,
    peek,
    healAdd: HEAL_HP,
  });
  actionsEl.classList.toggle('idle', performance.now() - lastButtonTouch > 3000);
}

// One bullet: tracer from the muzzle towards the crosshair (with a little
// spread), sound, casing, recoil.
let burstShots = 0;
// The two guns. interval: seconds between shots; climb: how hard the aim kicks up; kick: how far the
// gun jumps back in the hands; low: rounds left at which the count shows under the sight; damage per
// hit (twice that to the head). The pistol is semi-automatic (a shot per pull of the trigger).
const GUNS = {
  // .45 submachine gun: fast, heavy rounds, a deep thud.
  tommy: { interval: GUN.tommy.interval, climb: 1.15, kick: 1.1, rate: 0.85, volume: 0.85, low: 12, damage: GUN.tommy.damage },
  // Plasma pistol: a bright, sharp bolt, a hard kick in one hand.
  pistol: { interval: GUN.pistol.interval, climb: 1.6, kick: 1.3, rate: 1.35, volume: 0.75, low: 4, damage: GUN.pistol.damage, plasma: true },
};
const gunNow = () => GUNS[hero.rifle.userData.gun] ?? GUNS.tommy;
// Keep the ammo, fire rate and sight in step with the gun in the hands.
let gunInHands = null; // (null: set on the first frame)
function syncGun() {
  const g = GUNS[hero.rifle.userData.gun] ? hero.rifle.userData.gun : 'tommy';
  if (g === gunInHands) return;
  gunInHands = g;
  vitals.useGun(g);
  ctl.fireInterval = GUNS[g].interval;
}
// How far a shot is thrown off the aim (radians): more on the move and in a long burst, less aimed,
// crouched or lying down.
function aimSpread(inp, moving) {
  let spread = 0.004 + (moving ? 0.018 : 0) + Math.min(0.02, burstShots * 0.0015);
  if (inp.aim) spread *= 0.5;
  if (ctl.crouched) spread *= 0.7;
  if (ctl.prone) spread *= 0.5;
  return spread;
}
function fire(inp) {
  const G = gunNow();
  hero.muzzle.getWorldPosition(muzzlePos);
  const moving = Math.hypot(inp.moveX, inp.moveY) > 0.15;
  const spread = aimSpread(inp, moving);
  burstShots++;
  // Through the sight, the shot goes where the red dot is.
  const aimAt = ads > 0.5 ? dotPoint : aimPoint;
  shotDir.copy(aimAt).sub(muzzlePos).normalize();
  shotDir.x += rand(-spread, spread);
  shotDir.y += rand(-spread, spread);
  shotDir.z += rand(-spread, spread);
  shotDir.normalize();
  let hit = null, t = solids.ray(muzzlePos, shotDir, 300, 'shot'); // walls first, then the ground
  for (const g of solids.panesHit) solids.breakPane(g.pane, _glassAt.copy(muzzlePos).addScaledVector(shotDir, g.t), shotDir); // through the glass
  t = Math.min(t, fieldHit(muzzlePos, shotDir));
  const wall = t; // (how far the shot goes before a wall or the ground: the server checks hits within it)
  let eh = null, hitEnemy = null; // the nearest soldier (or online, player) the shot meets before anything else
  for (const e of enemies) { const h = e.hitTest(muzzlePos, shotDir, t); if (h && h.t < t) { eh = h; t = h.t; hitEnemy = e; } }
  for (const r of remotes.values()) { const h = r.hitTest(muzzlePos, shotDir, t); if (h && h.t < t) { eh = h; t = h.t; hitEnemy = r; } }
  if (t < 300) hit = shotHit.copy(muzzlePos).addScaledVector(shotDir, t);
  gunFx.shot(hero.rifle, hero.muzzle, shotDir, hit, camera, { casing: !G.plasma, smoke: true, plasma: !!G.plasma });
  if (online) {
    // Online: the server decides the hit (and shows the hit mark when it does: netMessage 'hit').
    const v = (a) => [a.x, a.y, a.z].map((n) => Math.round(n * 1000) / 1000);
    online.send({ t: 'shot', from: v(muzzlePos), dir: v(shotDir), g: gunInHands ?? 'tommy', wall: Math.round(wall * 100) / 100, hit: eh ? hitEnemy.id : null, head: !!eh?.head });
  } else if (eh) {
    hitEnemy.damage(eh.head ? G.damage * HEAD_MULT : G.damage, muzzlePos.clone());
    hitMark();
  }
  if (G.punch) fovPunch = G.punch;
  if (G.shake) effects.shake = Math.max(effects.shake, G.shake);
  if (G.buzz) buzz(G.buzz);
  play('gun', { volume: G.volume, rate: rand(0.96, 1.04) * G.rate, pos: muzzlePos, camera, wet: 0.35, echo: 0.5 });
  // Recoil: the aim climbs (and wanders a little sideways); half of it comes back down afterwards.
  const climb = (inp.aim ? 0.0045 : 0.0065) * rand(0.8, 1.2) * (ctl.prone ? 0.55 : ctl.crouched ? 0.7 : 1) * G.climb;
  pitch = THREE.MathUtils.clamp(pitch - climb, -0.6, 0.9);
  recoilDebt += climb * 0.5;
  yaw += rand(-0.0025, 0.0025) * G.climb;
  kick = Math.min(kick + 0.008 * G.kick, 0.03 * G.kick);
}

// ---- online play (net/: a room on the multiplayer server, server/) ------------------------------------------
// ?room=CODE in the address joins that room once the game has loaded; Play online makes a new one.
let online = null, makeRemote = null, healedAt = -1e9;
const remotes = new Map(); // id -> RemotePlayer
const ROOM_AT_START = (new URLSearchParams(location.search).get('room') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16).toUpperCase() || null;
const SERVER = (new URLSearchParams(location.search).get('server') || MP_SERVER || '').replace(/\/$/, '');
const onlineEl = document.getElementById('onlineHud');
const onlineInfo = onlineEl.querySelector('.info');
function startOnline(code) {
  if (online || !hero) return;
  if (!SERVER) { toast('Online play isn’t switched on yet: the multiplayer server isn’t set up.', 5000); return; }
  online = new Online({ server: SERVER, room: code, name: settings.name || '', onMessage: netMessage, onStatus: (s) => { onlineStatus = s; } });
  setEnemyCount(0);
  const u = new URL(location.href);
  u.searchParams.set('room', online.room);
  history.replaceState(null, '', u);
  onlineEl.classList.remove('hidden');
  document.body.classList.add('online');
  setMode('play');
}
function leaveOnline() {
  if (!online) return;
  online.close();
  online = null;
  for (const r of remotes.values()) r.dispose(scene);
  remotes.clear();
  onlineEl.classList.add('hidden');
  document.body.classList.remove('online');
  const u = new URL(location.href);
  u.searchParams.delete('room');
  history.replaceState(null, '', u);
  setEnemyCount(settings.bots);
  if (ctl.dead) respawn();
}
let onlineStatus = 'Connecting…', infoT = 0;
const nameOf = (id) => (id === online?.id ? 'You' : online?.names.get(id) ?? 'Someone');
// Put you at a spawn point the server chose, alive and whole.
function placeAt([x, z]) {
  deathEl.classList.add('hidden');
  vitals.reset();
  gunInHands = null;
  hud.reset();
  if (ctl.dead) ctl.revive();
  hero.root.position.set(x, solids.groundAt(x, z, 60), z);
  ctl.vy = 0;
}
function netMessage(m) {
  const me = online.id;
  switch (m.t) {
    case 'welcome': placeAt(m.spawn); toast(`Online, room ${online.room}. Invite friends with the link (Invite).`, 4000); break;
    case 'full': toast('That room is full (20 players). Try another.', 5000); leaveOnline(); break;
    case 'lost': toast('Lost the connection to the server.', 5000); leaveOnline(); break;
    case 'join': if (m.id !== me) toast(`${m.name} joined`, 2000); break;
    case 'leave': { const r = remotes.get(m.id); if (r) { r.dispose(scene); remotes.delete(m.id); } break; }
    case 'hit':
      if (m.by === me && m.target !== me) hitMark();
      if (m.target === me) {
        const from = m.from ? new THREE.Vector3(...m.from) : null;
        const lose = Math.max(0, vitals.hp - m.hp);
        if (lose > 0) hurt(lose, { why: m.why === 'grenade' ? 'grenade' : m.why === 'fall' ? 'fall' : 'bullet', from, head: m.head, server: true });
        vitals.hp = m.hp;
      }
      break;
    case 'kill':
      if (m.target !== me || m.by !== me) toast(m.by === null || m.by === m.target ? `${nameOf(m.target)} died` : `${nameOf(m.by)} shot ${nameOf(m.target)}${m.head ? ' (head)' : ''}`, 2500);
      break;
    case 'shot': {
      const r = remotes.get(m.id);
      if (!r) break;
      const from = new THREE.Vector3(...m.from), dir = new THREE.Vector3(...m.dir);
      const at = m.end < 300 ? from.clone().addScaledVector(dir, m.end) : null;
      const G = GUNS[m.gun] ?? GUNS.tommy;
      gunFx.shot(r.c.rifle, r.c.muzzle, dir, at, camera, { casing: !G.plasma, smoke: false, plasma: !!G.plasma });
      play('gun', { volume: G.volume * 0.8, rate: rand(0.96, 1.04) * G.rate, pos: from, camera, wet: 0.35, echo: 0.55 });
      break;
    }
    case 'boom': effects.explode(new THREE.Vector3(...m.at), camera); break;
    case 'spawn': if (m.id === me) placeAt(m.spawn); break;
    case 'fix': hero.root.position.set(...m.p); ctl.vy = 0; break;
    case 'hp': vitals.hp = m.hp; break;
    default: break;
  }
}
// Each frame online: send your state, move the others, keep your health in step with the server's.
const _onSt = { p: [0, 0, 0], f: 0, pi: 0, c: 'idle', u: null, k: 0, a: 0, g: 'tommy' };
function updateOnline(dt) {
  const p = hero.root.position, up = hero.upper && !hero.upper.ending ? hero.upper.action.getClip().name : null;
  Object.assign(_onSt, {
    p: [p.x, p.y, p.z].map((n) => Math.round(n * 100) / 100), f: Math.round(ctl.facing * 100) / 100, pi: Math.round(pitch * 100) / 100,
    c: hero.currentName || 'idle', u: up, k: ctl.prone ? POSTURE.prone : ctl.crouched ? POSTURE.crouch : POSTURE.stand,
    a: ctl.input.aim || ctl.input.fire ? 1 : 0, g: hero.holstered || hero.rifleGone ? null : gunInHands ?? 'tommy',
  });
  online.update(dt, _onSt); // (dead, the server keeps you where you fell)
  // The others: made when they first show up in a snapshot, gone when they leave.
  const t = online.viewTime(), seen = new Set();
  for (const id of online.others()) {
    seen.add(id);
    let r = remotes.get(id);
    if (!r) { r = makeRemote(id, online.names.get(id) ?? `Player ${id}`); remotes.set(id, r); scene.add(r.root); }
    r.update(dt, stateAt(online.snaps, id, t));
  }
  for (const [id, r] of remotes) if (!seen.has(id)) { r.dispose(scene); remotes.delete(id); }
  // Health: the server's (unless you've just put on a bandage and its answer is on the way).
  const mine = online.mine();
  if (mine && performance.now() - healedAt > 1500 && mine[12] && Math.abs(mine[11] - vitals.hp) >= 1 && !ctl.dead) vitals.hp = mine[11];
  infoT -= dt;
  if (infoT <= 0) {
    infoT = 0.5;
    onlineInfo.textContent = online.connected ? `Room ${online.room} · ${remotes.size + 1} player${remotes.size ? 's' : ''} · ${Math.round(online.rtt)} ms` : onlineStatus;
  }
}
document.getElementById('onlineBtn').addEventListener('click', () => startOnline(newRoomCode()));
onlineEl.querySelector('[data-o="invite"]').addEventListener('click', () => {
  const link = location.href;
  const done = () => toast('Link copied: send it to friends to play in this room.', 3000);
  if (navigator.share && isTouch) navigator.share({ title: 'D Battle Ground', text: `Join my room ${online?.room}`, url: link }).catch(() => {});
  else navigator.clipboard?.writeText(link).then(done, () => toast(link, 6000));
});
onlineEl.querySelector('[data-o="leave"]').addEventListener('click', leaveOnline);

// ---- the device test (?bench; perf/bench.js) --------------------------------------------------------------
let bench = null;
const benchEl = document.createElement('div');
benchEl.id = 'bench';
benchEl.className = 'hidden';
document.body.appendChild(benchEl);
const benchPanel = (html) => { benchEl.innerHTML = `<div class="sheet">${html}</div>`; benchEl.classList.remove('hidden'); };
// After loading: what the test does, and Start.
function benchOffer() {
  benchPanel(`<div class="sheet-head"><span>Device test</span></div>
    <p>About 75 seconds. The game plays by itself: up the road with three enemy soldiers about, a look round at the red house, and back. Keep the phone still and the screen on.</p>
    <p class="note">At the end you can copy the report and paste it in a message. Nothing is sent anywhere.</p>
    <button data-b="start" class="primary">Start</button>`);
  benchEl.querySelector('[data-b="start"]').onclick = startBench;
}
function startBench() {
  benchEl.classList.add('hidden');
  setMode('play');
  respawn();
  hero.root.position.set(SPAWN.x, 0, SPAWN.z);
  ctl.vy = 0;
  bench = { running: true, s: { phase: 'north', i: 0, t: 0 }, ms: [], parts: { north: [], look: [], back: [] }, peak: { calls: 0, tris: 0 }, bots: enemies.length, skipped: 0 };
  setEnemyCount(BENCH.bots);
  for (const e of enemies) e.spawn();
}
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function driveBench(dt, inp) {
  const o = benchStep(ROAD, bench.s, hero.root.position, dt);
  if (o.done) { finishBench(); return; }
  bench.phase = o.phase;
  if (o.yaw !== null) yaw += wrapAngle(o.yaw - yaw) * Math.min(1, dt * (o.phase === 'look' ? 20 : 5));
  pitch = 0.04;
  inp.moveX = 0; inp.moveY = o.move * 0.9; inp.sprint = inp.walk = false;
  inp.fire = o.fire;
  vitals.hp = MAX_HP; // (nobody dies during the test)
}
function benchFrame(ms) {
  if (bench.s.t < 1) return; // (the first second: things settling)
  if (ms > 1000) { bench.skipped++; return; } // (the page was hidden: not a real frame)
  bench.ms.push(ms);
  bench.parts[bench.phase]?.push(ms);
  const r = renderer.info.render;
  if (r.calls > bench.peak.calls) bench.peak.calls = r.calls;
  if (r.triangles > bench.peak.tris) bench.peak.tris = r.triangles;
}
function finishBench() {
  bench.running = false;
  ctl.input.fire = false; ctl.input.moveY = 0;
  setEnemyCount(bench.bots);
  const names = { north: 'up the road', look: 'look round', back: 'back' };
  const phases = Object.entries(bench.parts).filter(([, a]) => a.length).map(([k, a]) => ({ name: names[k], ...frameStats(a) }));
  const report = benchReport({
    device: deviceInfo(renderer),
    profile: { high: 'High', medium: 'Balanced', low: 'Performance' }[settings.graphics] ?? settings.graphics,
    bots: BENCH.bots,
    load: loadMarks,
    stats: frameStats(bench.ms),
    phases,
    perf,
    peak: bench.peak,
    heap: performance.memory?.usedJSHeapSize,
    build: new URL(import.meta.url).pathname.split('/').pop(),
  }) + (bench.skipped ? `\nInterrupted: the page was hidden ${bench.skipped} time(s)` : '');
  benchPanel(`<div class="sheet-head"><span>Device test: done</span></div>
    <textarea readonly rows="12"></textarea>
    <div class="row"><button data-b="copy" class="primary">Copy report</button><button data-b="again">Run again</button><button data-b="close">Close</button></div>`);
  const ta = benchEl.querySelector('textarea');
  ta.value = report;
  benchEl.querySelector('[data-b="copy"]').onclick = (e) => {
    const done = () => { e.target.textContent = 'Copied'; };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(report).then(done, () => { ta.select(); document.execCommand('copy'); done(); });
    else { ta.select(); document.execCommand('copy'); done(); }
  };
  benchEl.querySelector('[data-b="again"]').onclick = startBench;
  benchEl.querySelector('[data-b="close"]').onclick = () => benchEl.classList.add('hidden');
  console.log(report);
  window.__benchReport = report;
}

function frame() {
  const raw = clock.getDelta(), dt = Math.min(raw, 0.05);
  renderer.info.reset(); // (counted over the whole frame: the composer renders several passes)
  if (!window.__pause && !paused) tick(dt); // debugging: __pause freezes the game, __game.step() advances it
  perf.sample(raw * 1000, !paused && !window.__pause && mode === 'play');
  if (bench?.running) benchFrame(raw * 1000);
  overlay?.update();
  requestAnimationFrame(frame);
}

// Footsteps: one every stride while walking or running on the ground, sounding like what's underfoot
// (sand on the forest road, needles under its trees, grass, the house's boards); sprinting on the sand road
// kicks up a little dust.
let stepAcc = 0, stepAt = null;
const RIDGE_STEP = { asphalt: 'concrete', dirt: 'sand', gravel: 'gravel', water: 'water', grass: 'grass', rock: 'gravel' };
const surfaceAt = (p) => {
  const f = forestFloor?.surface(p.x, p.z);
  if (f) return f;
  const g = RIDGE.heightAt(p.x, p.z);
  if (p.y > g + 0.12) return solids.lastFloorKind?.(p) ?? 'wood'; // on a building's floor
  return RIDGE_STEP[RIDGE.surfaceAt(p.x, p.z, p.y)] ?? 'grass';
};
// Coming up to the guard rail at the edge: say it's the end of the map (once each time you come up to it).
let atEdge = false;
function updateEdge() {
  const p = hero.root.position, near = !RIDGE.insidePlay(p.x, p.z, 3.2);
  if (near && !atEdge) toast('End of the map area', 2500);
  if (!near && RIDGE.insidePlay(p.x, p.z, 6)) atEdge = false;
  else if (near) atEdge = true;
}
function updateSteps(dt) {
  const p = hero.root.position;
  if (!stepAt) { stepAt = p.clone(); return; }
  const dist = Math.hypot(p.x - stepAt.x, p.z - stepAt.z);
  stepAt.copy(p);
  if (!ctl.grounded || ctl.move || dt <= 0 || dist > 1.5) return;
  const speed = dist / dt;
  if (speed < 0.3) { stepAcc = Math.min(stepAcc, 0.25); return; }
  stepAcc += dist;
  const stride = 0.6 + speed * 0.11;
  if (stepAcc < stride) return;
  stepAcc = 0;
  const kind = surfaceAt(p);
  play('step_' + kind, { volume: Math.min(1, 0.2 + speed * 0.09) * (ctl.prone ? 0.25 : ctl.crouched ? 0.45 : 0.6), rate: rand(ctl.prone ? 0.7 : 0.92, ctl.prone ? 0.8 : 1.08), wet: 0.04, echo: 0.02 }); // crawling: a soft, low shuffle
  if (kind === 'sand' && speed > 4.5) {
    for (let i = 0; i < 2; i++) {
      effects.smoke.spawn({
        pos: new THREE.Vector3(p.x + rand(-0.2, 0.2), p.y + 0.12, p.z + rand(-0.2, 0.2)), vel: new THREE.Vector3(rand(-0.4, 0.4), rand(0.25, 0.6), rand(-0.4, 0.4)),
        drag: 1.6, gravity: 0.05, size: rand(0.22, 0.32), size1: rand(1.0, 1.5), grow: 0.4, life: rand(1.2, 1.8), frame0: 8, frame1: 50,
        color: [0.6, 0.53, 0.43], color1: [0.7, 0.65, 0.57], alpha: 0.3, fadeIn: 0.08, fadeOut: 0.6, wind: 0.3, spin: rand(-0.6, 0.6),
      });
    }
  }
}

const enemyView = { pos: null, alive: true, crouched: false, prone: false, moving: false };
// In a match the soldiers fight each other as well as you: each one re-picks whom it goes for about twice
// a second, staggered (game/match.js chooseTarget: whoever hit it last, else the nearest it can see, else
// the nearest). foe: the soldier it goes for (null: you).
const _youCand = { pos: null, alive: true };
const _cands = [];
function pickFoes(dt) {
  _youCand.pos = hero.root.position; _youCand.alive = !ctl.dead;
  _cands.length = 0;
  _cands.push(_youCand);
  for (const e of enemies) {
    e._cand ??= { pos: e.root.position, alive: true, e };
    e._cand.alive = !e.dead;
    _cands.push(e._cand);
  }
  for (const e of enemies) {
    if (e.dead) { e.foe = null; continue; }
    if (e.foe?.dead) e.pickT = 0;
    if ((e.pickT = (e.pickT ?? Math.random() * 0.5) - dt) > 0) continue;
    e.pickT = 0.45 + Math.random() * 0.2;
    const attacker = e.hitT < 3 && e.lastFrom ? (e.lastBy ? e.lastBy._cand : _youCand) : null;
    const t = chooseTarget(e._cand, _cands, { attacker, sees: (c) => e.sees(c.pos) });
    const foe = t?.e ?? null;
    if (foe !== e.foe) { e.foe = foe; e.retarget(); }
  }
}
const _mapDir = new THREE.Vector3();
function tick(dt, render = true) {
  if (hero) {
    updateFocus(dt);
    if (mode !== 'play' || !ctl.input.fire) burstShots = 0;
    effects.update(dt, camera);
    shards.update(dt);
    gunFx.update(dt, camera, hero.muzzle);
    ripple?.update(dt, camera);
    grenades?.update(dt, camera);
    if (grass) { grass.reach = grassReach * quality.grass; grass.update(camera); }
    if (hero) for (const t of lods) t.update(camera, hero.root.position, quality.trees);
    updateFoliage(dt);
    ridge.update(dt);
    motes?.update(dt, camera);
    for (const f of flags) f.update(dt);
    if (mode === 'play') { updatePlay(dt); updateSteps(dt); updateEdge(); if (match) updateMatch(dt); }
    else {
      // Keep the orbit centred on the body as animations shift it.
      const dx = focus.x - orbit.target.x, dz = focus.z - orbit.target.z;
      orbit.target.x += dx; orbit.target.z += dz;
      camera.position.x += dx; camera.position.z += dz;
      orbit.update();
    }
    hero.update(dt);
    if (enemies.length) {
      const ip = ctl.input;
      enemyView.pos = hero.root.position; enemyView.alive = !ctl.dead; enemyView.crouched = ctl.crouched; enemyView.prone = ctl.prone;
      enemyView.moving = Math.hypot(ip.moveX, ip.moveY) > 0.15;
      if (match && !match.over) pickFoes(dt);
      for (const e of enemies) e.update(dt, e.foe ? e.foe.asTarget : enemyView, mode === 'play');
    }
    if (online) updateOnline(dt);
    if (navBuild) stepNav();
    if (mode === 'play') {
      placeCamera();
      camera.getWorldDirection(_mapDir);
      maps.update(dt, hero.root.position.x, hero.root.position.z, bearingOf(_mapDir.x, _mapDir.z));
    } else if (maps.open) maps.setOpen(false);
    field.follow(hero.root.position);
    fill.target.position.copy(hero.root.position);
    const h = hero.root.position.y;
    const gy = solids.groundAt(hero.root.position.x, hero.root.position.z, h + 0.3); // (hills, floors)
    blob.position.set(hero.root.position.x, gy + 0.01, hero.root.position.z);
    blob.material.opacity = Math.max(0, 1 - (h - gy) * 0.8);
  }
  fill.position.copy(camera.position).add(new THREE.Vector3(0, 2, 0));
  if (!render) return;
  if (composer) composer.render();
  else renderer.render(scene, camera);
}
frame();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  fitFov();
  renderer.setSize(innerWidth, innerHeight);
  composer?.setSize(innerWidth, innerHeight);
});

createSettingsMenu({
  onPeekMode: () => { peek = 0; },
  onBots: (n) => setEnemyCount(n),
  onOpen: () => {
    document.exitPointerLock?.();
    if (ctl) resetInput();
  },
});

// Handy for debugging from the console.
window.__game = { ridge, RIDGE, maps, loot, zoneWall, get match() { return match; }, startMatch, endMatch, THREE, scene, camera, renderer, get forestFloor() { return forestFloor; }, get grass() { return grass; }, get towers() { return towers; }, flags, BORDER, solids, gunTap, gunFx, orbit, effects, get grenades() { return grenades; }, get hero() { return hero; }, get ctl() { return ctl; }, gren, grenadeDown, grenadeUp, trajectory, vitals, hurt, blast, toggleHeal, hud, setPeek(v) { peek = v; }, setSight, get sight() { return sight; }, hitMark, get ads() { return ads; }, setMode, previewClip, touch, setPaused, get paused() { return paused; }, composer, step(dt, n = 1) { for (let i = 0; i < n; i++) tick(dt, i === n - 1); }, setLook(y, p) { if (y !== undefined) yaw = y; if (p !== undefined) pitch = p; }, lookBy(dx, dy) { look(dx, dy, 0.006); }, get freeLook() { return freeLook; }, get dpr() { return renderer.getPixelRatio(); }, settings, perf, get lods() { return lods; }, quality, GFX, respawn, get enemy() { return enemies[0]; }, enemies, setEnemyCount, get nav() { return nav; }, finishNav() { const t = performance.now(); if (navBuild) { while (!navBuild.next().done); navBuild = null; loadMarks.nav = performance.now() / 1000; } return performance.now() - t; }, startBench, get bench() { return bench; }, loadMarks, get online() { return online; }, remotes, startOnline, leaveOnline };
