// The soldier on an empty field: browse every animation in the viewer, or
// tap "Walk around" to control them (keyboard + mouse, or touch on phones).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ktx2Loader } from './textures.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createField } from './world/field.js';
import { fieldMaterial, forestGroundMaterial } from './world/ground.js';
import { HOUSES, SPAWN, BORDER, borderDistance, insideBorder } from './world/layout.js';
import { Flag } from './world/flag.js';
import { createSky } from './world/sky.js';
import { plantPineRing } from './world/pinering.js';
import { placePoles, placeGuardrail, layPuddles } from './world/props.js';
import { ForestFloor } from './world/forestfloor.js';
import { Felling } from './world/felling.js';
import { wind, windMaterial, swayFrom, gustAt } from './world/wind.js';
import { updateChunks } from './world/chunks.js';
import { createSharpen } from './fx/sharpen.js';
import { createNight } from './fx/night.js';
import { updateAmbience } from './fx/ambience.js';
import { placeCover } from './world/cover.js';
import { makeLadder, ladderEntry } from './world/ladder.js';
import { findTowerSpots, levelGround, clearPlants, nearTowers, placeTowers } from './world/towers.js';
import { createTouchControls } from './ui/touch.js';
import { createInventory } from './ui/inventory.js';
import { Loot } from './world/loot.js';
import { Solids } from './world/solids.js';
import { Shards } from './fx/shards.js';
import { gearPictures } from './player/fitgear.js';
import { Character, SHOTGUN_SIZE } from './player/character.js';
import { PlayerController, deathClip } from './player/controller.js';
import { Enemy, hitBody } from './ai/enemy.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { freeImagesAfterUpload, reloadOnContextLoss } from './memory.js';
import { prepareProneClips } from './player/prone.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { settings, saveSettings } from './settings.js';
import { createSettingsMenu } from './ui/settingsMenu.js';
import { applyLayout } from './ui/layout.js';
import { createHud } from './ui/hud.js';
import { Vitals, blastDamage, fallDamage, MAX_HP, GUN_AMMO } from './player/vitals.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Effects, unlockAudio } from './fx/explosion.js';
import { createRipple } from './fx/ripple.js';
import { play } from './fx/audio.js';
import { Grenades, setSolids as grenadeSolids } from './weapons/grenades.js';
import { Trajectory } from './weapons/trajectory.js';
import { GunFx } from './weapons/gunfx.js';

const canvas = document.getElementById('game');
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
document.body.classList.toggle('touch', isTouch);
// Graphics: 'high' (ambient occlusion, bloom, two-scale ground; for desktops), 'medium' (built for phones:
// the same full textures and models, shadows and anti-aliasing, without the costly screen effects, at a
// resolution that adjusts itself to hold 60 fps) or 'low'.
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
const HD = FULL; // the detailed bag (2048 textures)
const MSAA = FULL || !isTouch; // multisampled (the canvas, or the High-quality composer's target)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: MSAA });
// Pixels drawn per screen pixel: High on a phone 1.5 (desktop 2), Low 1. Medium starts at 1.5 and moves between
// 1 and 1.75 to hold the frame rate (dynamicResolution, below).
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

// The sky (world/sky.js): the dome, the light from it (blue from above, the ground's warmth from below),
// the sun from where it is drawn, and the haze that fades the edge of the map into it.
const sky = createSky(scene, renderer, field, settings.time || 'day', { octaves: HIGH ? 6 : MEDIUM ? 5 : 4 }); // (cloud detail)
// Dusk and night: torches, pole lamps, lit windows (src/fx/night.js).
const night = createNight({ scene });
const setTime = (t) => {
  sky.setTime(t); night.setTime(t);
  document.body.classList.toggle('daytime', t === 'day');
  if (torch) { torch.on = t === 'night'; document.querySelector('[data-act="torch"]')?.classList.toggle('off', !torch.on); } // (on by itself when night falls)
};
for (const h of HOUSES) for (const y of [1.7, 5.0]) night.addWindowLight(h.x, y, h.z);
document.body.classList.toggle('daytime', sky.name === 'day');
let torch = null, enemyTorch = null; // the torches under your gun's barrel and the enemy's

// High graphics: ambient occlusion (soft shading in creases, under arms,
// where feet meet the ground). Rendered through a composer with MSAA.
let composer = null;
// Medium (phones): sharpened while drawn below the screen's own resolution (src/fx/sharpen.js).
const sharpen = MEDIUM ? createSharpen(renderer) : null;
let ripple = null; // explosion shockwave distortion (High only)
if (HIGH) {
  const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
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
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.4, 1.4));
  ripple = createRipple();
  composer.addPass(ripple.pass);
  composer.addPass(new OutputPass());
}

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

// A little light from the camera's side, so the player's front is never black in shadow (the sky does the rest).
const fill = new THREE.DirectionalLight(0xffffff, sky.preset.fill);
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
let mode = 'title';
const titleEl = document.getElementById('title'), titlePlay = document.getElementById('titlePlay'), howEl = document.getElementById('how');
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
  // On the title screen's Play button: a bar (by size if known, else by the soldier's ~12 MB).
  const k = e.total ? e.loaded / e.total : Math.min(0.95, e.loaded / 12e6);
  titleEl.querySelector('.t-bar').style.width = `${Math.round(k * 100)}%`;
  titleEl.querySelector('.t-label').textContent = `Loading ${Math.round(k * 100)}%`;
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
let inventory = null; // the bag panel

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
  // road running out towards the house. The ground and the trunks are solid; leaves and grass aren't.
  // Low graphics gets the lite one (smaller textures, no normal maps).
  [LITE_MAP ? '/models/forest-lite.glb' : '/models/forest.glb', -14.5, 0, -56, 0],
];
const flags = []; // waving, on the houses' roofs
const solids = new Solids();
let forestFloor = null; // the forest's floor (forestfloor.js), once it's loaded
let towers = []; // radio mast, watch towers, water towers (towers.js)
let felling = null; // the forest's pine cards and young trees, which shots and grenades bring down (felling.js)
const _glassAt = new THREE.Vector3();
const shards = new Shards(scene, (x, z, y) => solids.groundAt(x, z, y));
solids.onBreak = (pane, at, dir) => {
  pane.mesh.visible = false;
  shards.burst(pane.box, at, dir);
  play('glass', { volume: 0.9, rate: rand(0.94, 1.06), pos: at, camera, wet: 0.3, echo: 0.25 });
};
grenadeSolids(solids);
// A model used more than once (the two houses) is loaded and prepared once; each copy is a clone that
// shares its geometry and textures (on a phone two separate copies cost over 100 MB of memory).
const mapModels = new Map();
const mapModel = (url, open) => mapModels.get(url) ?? mapModels.set(url, loader.loadAsync(url).then((g) => {
  const m = g.scene;
  for (const b of open) cutOut(m, new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])));
  splitGlass(m);
  return m;
})).get(url);
for (const [url, x, y, z, deg, open = [], ladders = [], flagColor = null] of MAP) {
  mapModel(url, open).then((src) => {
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
    const fm = m.getObjectByName('fell-leaves');
    if (fm) {
      felling = new Felling(fm); m.updateMatrixWorld(true); setupFelling(felling); solids.blockers.push(felling); // (its trees: walked round, not through)
      // Wind: each card sways by its height above its tree's foot.
      const foot = new Float32Array(fm.geometry.attributes.position.count);
      for (const tr of felling.trees) for (const k of tr.v ?? []) foot[k] = tr.y;
      swayFrom(fm.geometry, (v, i) => v.y - foot[i]);
      windMaterial(fm.material, { msaa: MSAA });
    }
    // The bushes and grass sway too (a little: by their height above the ground under them).
    const lvm = /forest/.test(url) && m.getObjectByName('leaves');
    if (lvm) {
      lvm.updateMatrixWorld(true);
      const w = new THREE.Vector3();
      swayFrom(lvm.geometry, (v) => { w.copy(v).applyMatrix4(lvm.matrixWorld); return Math.min(2.5, Math.max(0, w.y - solids.groundAt(w.x, w.z, w.y + 0.2))) * 1.6; });
      windMaterial(lvm.material, { msaa: MSAA, flutter: 0.02 });
    }
    // The forest's floor: stones, pebbles, sticks, pine cones and needles; and what's underfoot for footsteps.
    if (fg) {
      // The towers (world/towers.js): the radio mast, watch towers and water towers where the map marks them.
      // First their spots: the ground there levelled, the bushes, grass and young trees taken away (before
      // anything else stands on the ground: the poles, the rail, the puddles, the forest floor).
      const spots = findTowerSpots(solids, (px, pz) => solids.groundAt(px, pz, 30));
      levelGround(fg, solids, spots);
      const lv = m.getObjectByName('leaves');
      if (lv) clearPlants(lv, spots);
      for (const s of spots) for (const pd of s.pads) felling?.clear(pd.x, pd.z, pd.r + 0.5);
      // Cover along the road and at the towers (logs, boulders, sandbags) and worn paths out to the towers (world/cover.js).
      const cover = placeCover(scene, solids, { spots, felling, ground: (px, pz) => solids.groundAt(px, pz, 30), renderer, lite: LITE_MAP });
      forestFloor = new ForestFloor(x, z);
      forestFloor.paths = cover.paths;
      // No bushes growing through them, and no litter on them.
      if (lv) clearPlants(lv, cover.clear.map((c) => ({ h: c.h, pads: [c] })));
      const onCover = (px, pz) => cover.clear.some((c) => Math.abs(px - c.x) < c.r + 0.3 && Math.abs(pz - c.z) < c.r + 0.3);
      forestFloor.ready.then(() => forestFloor.scatter(scene, (px, pz) => solids.groundAt(px, pz, 30), { lite: LITE_MAP, density: MEDIUM ? 0.6 : undefined, avoid: (px, pz) => nearTowers(spots)(px, pz) || onCover(px, pz) })).catch((e) => console.warn('forest floor', e));
      Promise.all(['radio', 'watch', 'water'].map((k) => loader.loadAsync(`/models/${k}-tower.glb`).then((g) => g.scene).catch((e) => { console.warn('tower', k, e); return null; })))
        .then(([radio, watch, water]) => { towers = placeTowers({ radio, watch, water }, scene, solids, spots); })
        .catch((e) => console.warn('towers', e));
      // Electric poles down the road and the guard rail round the edge stand on its ground (world/props.js).
      const ground = (px, pz) => solids.groundAt(px, pz, 30);
      loader.loadAsync('/models/electric-pole.glb').then((p) => night.addPoles(placePoles(p.scene, scene, solids, ground))).catch((e) => console.warn('poles', e));
      layPuddles(scene, (px, pz) => solids.groundAt(px, pz, 3.2), { lite: LITE_MAP, renderer }); // wet, puddled ground where the forest meets the pine trees
      loader.loadAsync('/models/guardrail.glb').then((p) => placeGuardrail(p.scene, scene, solids, ground)).catch((e) => console.warn('guard rail', e));
    }
    m.updateMatrixWorld(true);
    if (flagColor !== null) addFlag(m, flagColor);
    const W = (a) => m.localToWorld(new THREE.Vector3(...a));
    for (const l of ladders) {
      if (l.more) m.add(makeLadder(l.more)); // (not solid: nothing to bump into on the way up)
      solids.ladders.push(ladderEntry(m, l));
    }
  }).catch((e) => console.warn('map model', url, e));
}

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

// Pine trees all round the forest (world/pinering.js), taken from the pine wood model.
loader.loadAsync(LITE_MAP ? '/models/pine-forest-lite.glb' : '/models/pine-forest.glb')
  .then((g) => {
    const ims = plantPineRing(g.scene, scene, solids);
    // Wind in their needles: the templates stand with their foot at 0, so a vertex's height is its y.
    scene.traverse((o) => { if (o.isInstancedMesh && o.name === 'pine ring leaves' && !o.geometry.attributes.aSway) { swayFrom(o.geometry, (v) => v.y); windMaterial(o.material, { msaa: MSAA }); } });
    return ims;
  })
  .catch((e) => console.warn('pine ring', e));

// The edge of the play area (world/layout.js): an invisible wall along the border that stops you (shots and
// the view go over it).
{
  const pos = [];
  for (let i = 0; i < BORDER.length; i++) {
    const [ax, az] = BORDER[i], [bx, bz] = BORDER[(i + 1) % BORDER.length];
    pos.push(ax, -1, az, bx, -1, bz, bx, 8, bz, ax, -1, az, bx, 8, bz, ax, 8, az);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const wall = new THREE.Mesh(g);
  wall.name = 'map border';
  wall.visible = false;
  wall.userData.see = true;
  solids.add(wall);
}

Promise.all([
  loader.loadAsync(FULL ? '/models/soldier.glb' : '/models/soldier-lite.glb', setPct),
  // M416 (falls back to the simple box rifle if it can't load).
  loader.loadAsync('/models/m416.glb').then((g) => g.scene.getObjectByName('m416') || g.scene).catch(() => null),
  loader.loadAsync('/models/grenade.glb').then((g) => g.scene.getObjectByName('grenade') || g.scene).catch(() => null),
  // Bag on the back and a red dot on the rifle (left off if they can't load).
  loader.loadAsync(HD ? '/models/bag-hd.glb' : '/models/bag.glb').then((g) => g.scene.getObjectByName('bag') || g.scene).catch(() => null),
  loader.loadAsync('/models/scope.glb').then((g) => g.scene.getObjectByName('scope') || g.scene).catch(() => null),
  // A 4x scope (switch with the sight button or V), helmet, and the bandage roll for healing.
  ...['scope4x', 'helmet', 'bandage'].map((n) => loader.loadAsync(`/models/${n}.glb`).then((g) => g.scene.getObjectByName(n) || g.scene).catch(() => null)),
  // Body armour, fitted to the soldier: the vest (level 1), plus combat gloves (level 2).
  loader.loadAsync('/models/armour.glb').then((g) => g.scene).catch(() => null),
  // The second gun, carried on the back.
  loader.loadAsync('/models/shotgun.glb').then((g) => { const m = g.scene.getObjectByName('shotgun') || g.scene; m.scale.multiplyScalar(SHOTGUN_SIZE); return m; }).catch(() => null),
  // Lying down (prone): its clips, added to the soldier's (player/prone.js).
  loader.loadAsync('/models/prone.glb').then((g) => g.animations).catch(() => []),
]).then(([gltf, gun, grenadeModel, bag, scope, scope4x, helmet, bandage, armour, shotgun, proneClips]) => {
  gltf.animations.push(...prepareProneClips(proneClips));
  // The CPU soldier's body: a copy of the soldier taken before the player's gear goes on, with its own
  // materials (its wounds are its own).
  const enemyBody = cloneSkinned(gltf.scene);
  enemyBody.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone(); });
  hero = new Character(gltf, { gun, bag, scope, scope4x, helmet, bandage, armour, shotgun, quality: FULL ? 'high' : 'low' });
  torch = night.addTorch(() => hero.muzzle, { shadow: HIGH });
  torch.on = sky.name === 'night'; // (on by itself at night; T or the torch button)
  document.querySelector('[data-act="torch"]')?.classList.toggle('off', !torch.on);
  night.flashLights.push(hero.flashLight);
  night.setTime(sky.name);
  const armourPics = armour ? gearPictures(armour) : {};
  // What a dropped item looks like on the ground.
  lootModels = { helmet, gun, shotgun, grenade: grenadeModel, bandage, red: scope, '4x': scope4x, arm1: armourPics.vest, arm2: armourPics.vest && armourPics.gloves ? (() => {
    const g = new THREE.Group();
    g.add(armourPics.vest.clone());
    const vs = new THREE.Box3().setFromObject(armourPics.vest).getSize(new THREE.Vector3());
    const gl = armourPics.gloves.clone();
    gl.position.set(vs.x * 0.75, 0, 0); // the gloves beside the vest
    g.add(gl);
    return g;
  })() : null };
  setSight(settings.sight);
  // The helmet button only if the helmet loaded.
  document.body.classList.toggle('no-helmet', !hero.canToggleHelmet);
  grenades = new Grenades(scene, grenadeModel, effects);
  inventory = createInventory({
    renderer,
    models: { gun, shotgun, grenade: grenadeModel, helmet, scope, scope4x, armor: armourPics.vest, gloves: armourPics.gloves },
    state: () => ({
      cash: vitals.cash, helmet: vitals.helmet, helmetOn: hero.helmetOn, hasHelmet: hero.canToggleHelmet,
      armour: vitals.armour, armourLevel: hero.armourLevel, spareArmour: armourBag.spare, ammo: vitals.mag + vitals.reserve, grenades: vitals.grenades, bandages: vitals.bandages, sight, spareSight,
      guns: { m416: gunInfo('m416'), shotgun: gunInfo('shotgun') },
    }),
    act: {
      helmet: () => toggleHelmet(),
      sight: () => swapSight(),
      // Wear the level in the backpack (the one worn, if any, goes into the backpack).
      armour: () => {
        if (!armourBag.spare) return;
        const worn = hero.armourLevel;
        vitals.armourLevel = hero.setArmourLevel(armourBag.spare);
        armourBag.spare = worn;
        play('click', { volume: 0.4, rate: 0.7, wet: 0.05, echo: 0 });
        buzz(12);
      },
      gun1: () => gunTap('m416'),
      gun2: () => gunTap('shotgun'),
      grenade: () => grenadeFromBag(),
      bandage: () => { toggleHeal(); return !!ctl?.healing; },
      drop: (slot) => dropFromBag(slot),
    },
  });
  armourBag.spare = hero.vest && hero.gloves?.length ? 2 : 0; // wearing level 1, level 2 in the backpack
  loot = new Loot(scene);
  inventory.onHide = () => { if (mode === 'play' && !isTouch && !paused) canvas.requestPointerLock?.(); };
  scene.add(hero.root);
  // Start in front of the blue house, facing up the road.
  hero.root.position.set(SPAWN.x, 0, SPAWN.z);
  hero.root.rotation.y = SPAWN.facing;
  hero.mixer.update(0);
  hero.getCenter(focus);
  viewerHome();
  ctl = new PlayerController(hero, { bounds: field.size / 2 - 2 });
  ctl.solids = solids;
  ctl.vitals = vitals;
  ctl.onHealDone = () => { vitals.bandages--; vitals.heal(HEAL_HP); hero.wounds?.clearBlood(); buzz(25); }; // blood gone, the tears stay
  ctl.onHealCancel = () => hero.cancelBandage();
  ctl.onDryFire = () => { play('click', { volume: 0.5, rate: 1.2, wet: 0.03, echo: 0 }); buzz(8); }; // shotgun empty: click
  ctl.onShortStroke = () => { play('click', { volume: 0.35, rate: 1.5, wet: 0.03, echo: 0 }); buzz(6); }; // trigger pressed mid-pump: dry
  // The shotgun: a shell pushed in (+1 on the reload button), and the pump working (the spent
  // shell flies out when it is all the way back).
  ctl.onShell = () => { play('shellIn', { volume: 0.5, rate: rand(0.95, 1.05), wet: 0.05, echo: 0 }); buzz(10); hud.shellIn(); };
  hero.onCycle = (stage, eject) => {
    hero.muzzle.getWorldPosition(muzzlePos);
    // Pulled back: a quieter slide; driven forward: it slams home, louder.
    play(stage === 'back' ? 'rackBack' : 'rackFwd', { volume: stage === 'back' ? 0.45 : 0.8, rate: rand(0.96, 1.04), pos: muzzlePos, camera, wet: 0.08, echo: 0 });
    if (stage === 'back' && eject) gunFx.eject(hero.rifle, GUNS.shotgun.port, { shell: true });
    buzz(stage === 'back' ? 8 : 12);
  };
  ctl.onLand = (h) => { if (h > 0.4) camFeel.dipV -= Math.min(2.4, 0.5 + h * 0.45); const d = fallDamage(h); if (d > 0) hurt(d, { why: 'fall', pierce: true }); };
  // The CPU soldier (ai/enemy.js): starts at the red house, at the far end of the road, and comes for you.
  enemy = new Enemy({ scene: enemyBody, animations: gltf.animations }, { gun, helmet, bandage }, {
    scene, camera, solids, felling: () => felling, grenades: () => grenades, home: ENEMY_HOME, bounds: field.size / 2 - 2,
    light: () => Math.min(1, (SEE[sky.name] ?? 1) + (torch?.on && night.level ? 0.4 : 0)), // (your torch gives you away)
    onShot: enemyShot,
    onDeath: () => toast(`Enemy down. Another one comes from the red house in a few seconds.`, 3500),
  });
  enemy.setDifficulty(settings.difficulty);
  enemyTorch = night.addTorch(() => enemy.c.muzzle);
  night.flashLights.push(enemy.c.flashLight);
  night.setTime(sky.name);
  scene.add(enemy.root);
  grenades.onExplode = (at, owner) => {
    felling?.blast(at); blast(at, owner);
    enemy?.hear(at, 90);
    if (enemy && !enemy.dead) { const d = blastDamage(enemy.chest(_hitV).distanceTo(at)); if (d > 0) enemy.damage(d, at.clone()); }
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
  localStorage.removeItem(LOAD_KEY); // loaded fine
  if (fellBack) laterToast = (`Graphics set to ${fellBack === 'medium' ? 'Medium' : 'Low'}: the last load did not finish (not enough memory?). You can switch back in Settings.`);
  else if (toMedium) laterToast = 'Graphics set to Medium, made for phones: full textures and shadows, smooth 60 fps. High and Low are in Settings.';
  // Ready: the title screen's Play button comes alive, over the scene.
  titleEl.classList.remove('loading');
  titlePlay.disabled = false;
  titlePlay.querySelector('.t-label').textContent = 'PLAY';
  setMode('title');
}).catch((err) => {
  localStorage.removeItem(LOAD_KEY); // an error, not a crash
  document.getElementById('titleNote').textContent = 'Could not load the character: ' + err.message;
  titlePlay.querySelector('.t-label').textContent = 'Could not load';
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
  titleEl.classList.toggle('hidden', m !== 'title');
  document.body.classList.toggle('title-screen', m === 'title');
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
  if (inventory?.open) inventory.hide();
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
    hero.root.position.y = 0;
    previewClip('idle');
    viewerHome();
    if (m === 'title') titleHome();
  }
}

// ---- title screen ---------------------------------------------------------------------------
// Play, How to play, Settings (and the animation viewer, with the Developer setting on). The camera
// circles the soldier behind it.
let titleT = 0;
function titleHome() { titleT = 0; titleCamera(0); }
// In front of the soldier, drifting slowly from side to side; he stands right of the menu (on a
// narrow portrait screen, in the middle above it).
const _tc = new THREE.Vector3(), _tr = new THREE.Vector3();
function titleCamera(dt) {
  titleT += dt;
  const p = hero.root.position, ry = hero.root.rotation.y, wide = camera.aspect > 1;
  const a = ry - 1.3 + Math.sin(titleT * 0.12) * 0.22, d = wide ? 3.3 : 4.6;
  camera.position.set(p.x + Math.sin(a) * d, p.y + 1.55 + Math.sin(titleT * 0.09) * 0.08, p.z + Math.cos(a) * d);
  _tr.set(Math.cos(a), 0, -Math.sin(a)); // the camera's right
  _tc.set(p.x, p.y + (wide ? 1.15 : 0.55), p.z).addScaledVector(_tr, wide ? -1.6 : 0);
  camera.lookAt(_tc);
}
// Play: a fresh match (you at the blue house, the enemy at the red one, everything refilled).
function startMatch() {
  if (ctl.dead) respawn(); else { vitals.reset(); hud.reset(); hero.wounds?.clearAll(); }
  hero.root.position.set(SPAWN.x, solids.groundAt(SPAWN.x, SPAWN.z, 5), SPAWN.z);
  hero.root.rotation.y = SPAWN.facing;
  enemy?.spawn();
  setMode('play');
  if (laterToast) { toast(laterToast); laterToast = null; } // (not over the title screen)
}
let laterToast = null;
titlePlay.addEventListener('click', () => { if (!titlePlay.disabled) startMatch(); });
document.getElementById('titleHow').addEventListener('click', () => howEl.classList.remove('hidden'));
document.getElementById('howClose').addEventListener('click', () => howEl.classList.add('hidden'));
howEl.addEventListener('click', (e) => { if (e.target === howEl) howEl.classList.add('hidden'); });
document.getElementById('titleSettings').addEventListener('click', () => document.getElementById('settingsBtn').click());
const titleViewer = document.getElementById('titleViewer');
const showDev = () => titleViewer.classList.toggle('hidden', !settings.dev);
showDev();
titleViewer.addEventListener('click', () => setMode('viewer'));
document.getElementById('viewerBack').addEventListener('click', () => setMode('title'));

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
  setMode('title');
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
  // The bag: B (or Tab) opens and closes it; Esc closes it. Nothing else while it is open.
  if (!e.repeat && (e.code === 'KeyB' || e.code === 'Tab')) { e.preventDefault(); toggleBag(); return; }
  if (inventory?.open) { if (e.code === 'Escape') toggleBag(false); return; }
  if (e.code === 'AltLeft' || e.code === 'Space') e.preventDefault();
  if (!keys.has(e.code) && press[e.code]) ctl.input[press[e.code]] = true;
  if (!keys.has(e.code) && e.code === 'KeyG') grenadeDown(); // hold G to aim, let go to throw
  if (!keys.has(e.code) && e.code === 'KeyH') toggleHeal();
  if (!keys.has(e.code) && e.code === 'KeyV') swapSight();
  if (!keys.has(e.code) && e.code === 'KeyX') setFreeLook(true); // hold X to look around
  if (!keys.has(e.code) && e.code === 'KeyK') toggleHelmet();
  if (!keys.has(e.code) && e.code === 'KeyT' && mode === 'play') toggleTorch();
  if (!keys.has(e.code) && e.code === 'KeyF') pickUpNearest();
  if (!keys.has(e.code) && e.code === 'Digit1') gunTap('m416');
  if (!keys.has(e.code) && e.code === 'Digit2') gunTap('shotgun');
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
addEventListener('blur', () => { keys.clear(); resetInput(); });

canvas.addEventListener('mousedown', (e) => {
  if (mode !== 'play' || isTouch || paused) return;
  if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); return; }
  if (e.button === 2 && gren.down) { grenadeUp(true); return; } // right click cancels the grenade
  if (e.button === 0 && gren.latched) { grenadeUp(false); return; } // left click throws one taken from the bag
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
  if (!locked && mode === 'play' && !paused && ctl && !ctl.dead && settingsSheet.classList.contains('hidden') && !inventory?.open) setPaused(true);
  document.getElementById('clickToLook').classList.toggle('hidden', mode !== 'play' || locked || paused || !!inventory?.open);
});
const settingsSheet = document.getElementById('settings');
addEventListener('mousemove', (e) => {
  if (mode !== 'play' || document.pointerLockElement !== canvas) return;
  look(e.movementX, e.movementY, 0.0025 * lookScale());
});

// Aim: 'tap' turns it on and off, 'hold' aims while held. Default: tap on phones, hold on a mouse.
const aimHold = () => (settings.aimMode ?? (isTouch ? 'tap' : 'hold')) === 'hold';
// Turning is slower while aiming (Settings: aim sensitivity).
const lookScale = () => (ctl?.input.aim ? settings.aimSens * (ads > 0.5 ? SIGHTS[viewSight()].sens : 1) : 1);

// ---- input: touch -------------------------------------------------------------------------
const touch = createTouchControls(canvas, {
  onLook: (dx, dy) => look(dx, dy, 0.006 * lookScale()),
  onTap: (x, y) => tapBag(x, y),
  enabled: () => mode === 'play' && !inventory?.open,
});
// Action buttons. FIRE (either one) is held; AIM and PEEK toggle; GRENADE is
// held to aim; the rest are taps. Dragging a finger that is pressing any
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
let lastButtonTouch = 0; // buttons fade a little when they haven't been touched for a while
for (const btn of document.querySelectorAll('[data-act]')) {
  const act = btn.dataset.act;
  let id = null, lx = 0, ly = 0;
  btn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!ctl || id !== null) return;
    const t = e.changedTouches[0];
    if (ctl.dead || paused) return;
    id = t.identifier; lx = t.clientX; ly = t.clientY;
    btn.classList.add('pressed');
    lastButtonTouch = performance.now();
    buzz(12);
    if ((act === 'fire' || act === 'fireL') && gren.latched) grenadeUp(false); // throw the grenade taken from the bag
    else if ((act === 'fire' || act === 'fireL') && handsEmpty()) toggleHolster(); // rifle on the back: Fire takes it out
    else if (act === 'fire' || act === 'fireL') { fireHeld.add(act); ctl.input.fire = true; btn.classList.add('on'); }
    else if (act === 'aim') ctl.input.aim = aimHold() ? true : !ctl.input.aim;
    // Grenade: a tap takes it out, pin pulled, with the red arc showing (no throw yet); Throw, Fire or
    // another tap of the grenade button throws it, the X puts it away.
    else if (act === 'grenade') { if (gren.latched) { grenadeUp(false); buzz(15); } else if (grenadeFromBag()) btn.classList.add('on'); }
    else if (act === 'heal') toggleHeal();
    else if (act === 'peekL' || act === 'peekR') { const d = act === 'peekL' ? -1 : 1; peek = settings.peekMode === 'hold' ? d : peek === d ? 0 : d; }
    else if (act === 'sight') swapSight();
    else if (act === 'eye') setFreeLook(!freeLook); // tap on, drag to look round, tap off
    else if (act === 'helmet') toggleHelmet();
    else if (act === 'torch') toggleTorch();
    else if (act === 'bag') toggleBag();
    else ctl.input[act] = true;
  }, { passive: false });
  btn.addEventListener('touchmove', (e) => {
    e.preventDefault();
    e.stopPropagation();
    for (const t of e.changedTouches) {
      if (t.identifier !== id) continue;
      // Optional (Settings): a finger holding a button also turns the camera.
      if (mode === 'play' && settings.buttonLook) look(t.clientX - lx, t.clientY - ly, 0.006 * lookScale());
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
  // From the bag: a Throw button, above and left of Fire.
  throwBtn.classList.toggle('hidden', !(on && gren.latched));
  if (on && gren.latched) {
    const f = document.querySelector('.act.fire').getBoundingClientRect();
    const fx = f.width ? f.left + f.width / 2 : innerWidth - 110, fy = f.width ? f.top + f.height / 2 : innerHeight - 110;
    throwBtn.style.left = `${fx - 150}px`;
    throwBtn.style.top = `${fy - 170}px`;
  }
  document.body.classList.toggle('grenade-aim', on);
}
function grenadeDown() {
  if (mode !== 'play' || !ctl || gren.down || ctl.dead || vitals.grenades <= 0) return false;
  if (!ctl.startGrenade()) return false;
  Object.assign(gren, { active: true, down: true, latched: false, aiming: false, thrown: false, t: 0, cook: 0 });
  ctl.input.grenadeHeld = true;
  return true;
}
// From the bag: the pin comes out and aiming starts straight away, without holding a button.
// The Throw button (or Fire, or a click) throws, the X puts it away.
const throwBtn = document.getElementById('throwBtn');
const throwNow = (e) => { e.preventDefault(); e.stopPropagation(); if (gren.latched) { grenadeUp(false); buzz(15); } };
throwBtn.addEventListener('touchstart', throwNow, { passive: false });
throwBtn.addEventListener('mousedown', throwNow);
function grenadeFromBag() {
  if (!grenadeDown()) return false;
  gren.latched = true;
  gren.t = GREN_LONG;
  return true;
}
function grenadeUp(cancel) {
  if (!gren.down) return;
  gren.down = false;
  gren.latched = false;
  showAimUi(false);
  document.querySelector('.act.grenade')?.classList.remove('on');
  if (cancel && ctl.cancelGrenade()) { gren.active = false; return; }
  throwVelocity(gren.vel);
  gren.thrown = true;
  ctl.input.grenadeHeld = false; // the wind-up carries on into the throw
}
function updateGrenadeAim(dt) {
  if (!gren.active) return;
  if (!ctl._toss) { Object.assign(gren, { active: false, down: false, latched: false }); showAimUi(false); return; } // interrupted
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
  Object.assign(gren, { active: false, down: false, latched: false });
  showAimUi(false);
  document.querySelector('.act.grenade')?.classList.remove('on');
  ctl.input.grenadeHeld = false;
  vitals.grenades = Math.max(0, vitals.grenades - 1);
  effects.explode(at, camera);
  felling?.blast(at);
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
  enemyGrenade: 'Killed by an enemy grenade.',
  fall: 'You fell from too high.',
  bullet: 'You were shot.',
};
const _hitV = new THREE.Vector3(), _hitFrom = new THREE.Vector3();

// A grenade went off at `at`: full damage within 2 m, none past 7 m.
function blast(at, owner = 'player') {
  if (!ctl || ctl.dead || mode !== 'play') return;
  const chest = hero.root.position.clone().setY(hero.root.position.y + (ctl.prone ? 0.3 : ctl.crouched ? 0.7 : 1.1));
  const d = blastDamage(chest.distanceTo(at));
  if (d > 0) hurt(d, { why: owner === 'enemy' ? 'enemyGrenade' : 'grenade', from: at });
}

// Take damage (from a point, if known): health bar, red flash, which-way arc, flinch or death,
// and torn cloth with blood where it hit. why 'bullet': `from` is where the shot came from.
function hurt(amount, { why = 'grenade', from = null, pierce = false, head = false } = {}) {
  if (!ctl || ctl.dead) return;
  const before = vitals.hp;
  const lost = vitals.damage(amount, { pierce, head });
  if (lost <= 0 && vitals.alive) return;
  hud.damaged(before);
  if (from && why === 'bullet' && !head) hero.wound(from, { kind: 'bullet' });
  if (from && (why === 'bullet' || why === 'grenade')) hero.hitKick(from, Math.min(1.6, amount / 22)); // knocked away from the hit
  else if (from && (why === 'grenade' || why === 'hand')) {
    // Fragments: more of them the closer (the harder) the blast.
    hero.wound(_hitFrom.copy(from).setY(from.y + 0.15), { kind: 'blast', count: Math.max(1, Math.min(6, Math.round(amount / 22))) });
  }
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
    // Fall the way the shot or the blast pushes you.
    ctl.die(deathClip(hero, ctl.facing, hero.root.position, from, head));
    resetInput();
    document.getElementById('deathWhy').textContent = WHY[why] || 'You died.';
    setTimeout(() => { if (ctl.dead && mode === 'play') deathEl.classList.remove('hidden'); }, 1600);
    return;
  }
  buzz(40);
  // Flinch (upper body), unless the hands are busy.
  if (!ctl.reloading && !ctl.busy && !ctl.healing) hero.playUpper('hit_reaction', { timeScale: 1.4, fade: 0.15 });
}

// The CPU soldier fired from `from` along dir (its aim, error and all: ai/enemy.js): traced like your own
// shots. Walls, glass and trees stop it; if it reaches you it hits (head or body, by where it crosses you).
// A miss that passes close cracks past (a snap by your head) and you see its tracer go by.
let enemy = null;
const ENEMY_HOME = { x: HOUSES[1].x + 1.75, z: HOUSES[1].z + 9.5, facing: 0 }; // in front of the red house's door, facing down the road
const SEE = { day: 1, dusk: 0.78, night: 0.5 }; // how far it sees, by time of day
const _eHit = new THREE.Vector3(), _eNear = new THREE.Vector3(), _ePass = new THREE.Vector3();
function enemyShot(e, from, dir) {
  const me = hero.root.position;
  let t = solids.ray(from, dir, 300, 'shot');
  for (const g of solids.panesHit) solids.breakPane(g.pane, _glassAt.copy(from).addScaledVector(dir, g.t), dir);
  if (dir.y < -1e-3) t = Math.min(t, -from.y / dir.y);
  const th = felling?.hit(from, dir, t);
  if (th) { t = th.t; felling.damage(th.tree, 0.5, dir); }
  const live = !ctl.dead && mode === 'play';
  const h = live ? hitBody(me, ctl.prone ? 0.5 : ctl.crouched ? 1.25 : 1.78, ctl.prone ? 0.45 : 0.3, from, dir, t) : null;
  let at = t < 300 ? _eHit.copy(from).addScaledVector(dir, t) : null;
  if (h) {
    hurt(rand(9, 13) * e.level.damage, { why: 'bullet', from: from.clone(), head: h.head });
    at = null; // (no dust where it hit you)
  } else if (live) {
    // Close past your head: the crack of it going by.
    const head = _eNear.set(me.x, me.y + (ctl.prone ? 0.3 : ctl.crouched ? 1.0 : 1.5), me.z);
    const along = _ePass.subVectors(head, from).dot(dir);
    if (along > 0 && along < t) {
      const miss = _ePass.copy(from).addScaledVector(dir, along).distanceTo(head);
      if (miss < 2.5) play('snap', { volume: 0.25 + 0.75 * (1 - miss / 2.5), rate: rand(0.9, 1.1), pos: _ePass, camera, wet: 0.05, echo: 0 });
    }
  }
  gunFx.shot(e.c.rifle, e.c.muzzle, dir, at, camera, { casing: true, smoke: false });
  play('gun', { volume: 0.8, rate: rand(0.95, 1.03), pos: from, camera, wet: 0.35, echo: 0.55 });
}

// Bandage: tap to start (if hurt and you have one), tap again to stop.
function toggleHeal() {
  if (!ctl || ctl.dead || mode !== 'play') return;
  if (ctl.healing) { ctl.cancelHeal(); return; }
  if (vitals.bandages <= 0 || vitals.hp >= MAX_HP) return;
  if (hero.helmetBusy) return;
  if (ctl.startHeal(HEAL_TIME)) hero.startBandage(HEAL_TIME);
}

// ---- helmet: off onto the right hip, or back on ----------------------------------------------
// The helmet button takes it off (onto the belt) or puts it back on, straight away.
// ---- dropping things from the bag, and picking them up again ---------------------------------
// Long press a tile in the bag and flick it out: that item is put down in front of the
// character. Walk up to anything on the ground and a Pick up box shows for it; tapping it
// puts it straight back (worn, in the hands or in the bag).
// Body armour: two sets, level 1 (vest) and level 2 (vest and gloves): one worn
// (hero.armourLevel), one in the backpack (armourBag.spare), or on the ground.
const armourBag = { spare: 2 };
let spareSight = true; // the sight not on the rifle is in the backpack
let loot = null, lootModels = {};
const pickupsEl = document.getElementById('pickups');
const NAMES = { helmet: 'Helmet', armour: 'Body armour', gun1: 'M416', gun2: 'M3 Super 90', grenades: 'Grenades', bandage: 'Bandages', sight: 'Sight' };
function dropAt() {
  // In front of the character, a little to one side, so things don't land on each other.
  const ry = hero.root.rotation.y, n = loot.near(hero.root.position, 1.2).length;
  const fwd = 0.7 + (n % 3) * 0.12, side = ((n % 2) ? 1 : -1) * (0.15 + 0.12 * n);
  return new THREE.Vector3(hero.root.position.x + Math.sin(ry) * fwd + Math.cos(ry) * side, 0, hero.root.position.z + Math.cos(ry) * fwd - Math.sin(ry) * side);
}
function dropFromBag(slot) {
  if (!loot || !ctl || ctl.dead || mode !== 'play') return false;
  const at = dropAt(), yaw = hero.root.rotation.y + (Math.random() - 0.5) * 1.2;
  const put = (kind, label, data, model, size) => loot.drop({ kind, label, data, model, at, yaw, size });
  if (slot === 'helmet') {
    if (!hero.canToggleHelmet || hero.helmetBusy || !hero.setHelmetCarried(false)) return false;
    put('helmet', NAMES.helmet, { hp: vitals.helmet }, lootModels.helmet);
  } else if (slot === 'armour' || slot === 'spareArmour') {
    const level = slot === 'armour' ? hero.armourLevel : armourBag.spare;
    if (!level) return false;
    if (slot === 'armour') vitals.armourLevel = hero.setArmourLevel(0);
    else armourBag.spare = 0;
    put('armour', `${NAMES.armour} Lv ${level}`, { level }, lootModels[`arm${level}`], level === 2 ? 0.75 : 0.55);
  } else if (slot === 'gun1' || slot === 'gun2') {
    const name = slot === 'gun1' ? 'm416' : 'shotgun';
    const inHands = hero.gunPlace(name) === 'hand';
    if (inHands && gren.down) grenadeUp(true);
    if (inHands && (ctl.reloading || hero.bandaging)) return false;
    if (!hero.dropGun(name)) return false;
    if (inHands) ctl.input.aim = false;
    put(slot, NAMES[slot], {}, lootModels[slot === 'gun1' ? 'gun' : 'shotgun']);
  } else if (slot === 'grenades') {
    if (vitals.grenades <= 0 || gren.active) return false;
    put('grenades', `${NAMES.grenades} ×${vitals.grenades}`, { n: vitals.grenades }, lootModels.grenade);
    vitals.grenades = 0;
  } else if (slot === 'bandage') {
    if (vitals.bandages <= 0 || ctl.healing) return false;
    put('bandage', `${NAMES.bandage} ×${vitals.bandages}`, { n: vitals.bandages }, lootModels.bandage);
    vitals.bandages = 0;
  } else if (slot === 'sight') {
    if (!spareSight) return false;
    const which = sight === '4x' ? 'red' : '4x';
    spareSight = false;
    put('sight', which === '4x' ? '4× scope' : '1× red dot', { which }, lootModels[which]);
  } else return false;
  play('click', { volume: 0.4, rate: 0.6, wet: 0.05, echo: 0 });
  buzz(15);
  return true;
}
function pickUp(id) {
  if (!loot || !ctl || ctl.dead) return;
  const it = loot.items.find((x) => x.id === id);
  if (!it) return;
  // Can't take it just now (e.g. the helmet while one is still being handled): leave it there.
  if (it.kind === 'helmet' && (!hero.helmetGone || hero.helmetBusy)) return;
  if (it.kind === 'armour' && hero.armourLevel && armourBag.spare) return;
  if ((it.kind === 'gun1' || it.kind === 'gun2') && (hero.gunPlace(it.kind === 'gun1' ? 'm416' : 'shotgun') !== 'ground' || hero.bandaging)) return;
  if (it.kind === 'sight' && spareSight) return;
  loot.take(id);
  const d = it.data;
  if (it.kind === 'helmet') { hero.setHelmetCarried(true); vitals.helmet = d.hp; }
  else if (it.kind === 'armour') {
    if (!hero.armourLevel) vitals.armourLevel = hero.setArmourLevel(d.level); // worn if nothing is
    else armourBag.spare = d.level; // else into the backpack
  } else if (it.kind === 'gun1' || it.kind === 'gun2') hero.returnGun(it.kind === 'gun1' ? 'm416' : 'shotgun');
  else if (it.kind === 'grenades') vitals.grenades += d.n;
  else if (it.kind === 'bandage') vitals.bandages += d.n;
  else if (it.kind === 'sight') spareSight = true;
  play('click', { volume: 0.45, rate: 0.75, wet: 0.05, echo: 0 });
  buzz(15);
  shownPickups = null;
}
// One Pick up box for each thing close by (up to three, nearest first).
let shownPickups = null;
function updatePickups() {
  const near = loot && mode === 'play' && !ctl.dead && !inventory?.open ? loot.near(hero.root.position, 1.6).slice(0, 3) : [];
  const key = near.map((it) => it.id).join(',');
  if (key === shownPickups) return;
  shownPickups = key;
  pickupsEl.textContent = '';
  for (const it of near) {
    const b = document.createElement('button');
    b.className = 'pickup';
    b.innerHTML = '<span class="pk-what"></span><span class="pk-act">Pick up</span>';
    b.querySelector('.pk-what').textContent = it.label;
    const go = (e) => { e.preventDefault(); e.stopPropagation(); pickUp(it.id); };
    b.addEventListener('click', go);
    b.addEventListener('touchstart', go, { passive: false });
    pickupsEl.appendChild(b);
  }
}
function pickUpNearest() { const it = loot?.near(hero.root.position, 1.6)[0]; if (it) pickUp(it.id); }

// ---- the guns: on the back (tap one in the bag), into the hands, swapped -----------------------
// Where a gun is, for the bag: 'hand', 'back' or 'ground', and its rounds.
function gunInfo(name) {
  let at = hero.gunPlace(name);
  if (at === 'hand' && hero.holstered) at = 'back';
  else if (at === 'back' && hero.backGunInBag) at = 'bag'; // the place on the back is taken: packed in the bag
  const a = name === vitals.gun ? vitals : vitals.stash[name] ?? GUN_AMMO[name];
  return { at, ammo: a.mag + a.reserve };
}
// Nothing in the hands, but a gun to take: Fire takes it out.
const handsEmpty = () => (hero.holstered && !hero.rifleGone) || (hero.rifleGone && hero.hasBackGun);
// Tapping a gun in the bag: the one of the hands goes on the back or comes out; the other one is
// swapped in (the one in the hands goes on the back).
function gunTap(name) {
  if (!ctl || ctl.dead || mode !== 'play') return false;
  const at = hero.gunPlace(name);
  if (at === 'hand') return toggleHolster();
  if (at !== 'back') return false; // (on the back, or packed in the bag)
  if (ctl.busy || ctl.reloading || ctl.healing || gren.active) return false;
  ctl.input.aim = false;
  ctl.input.fire = false;
  if (!hero.swapGuns()) return false;
  syncGun();
  play('click', { volume: 0.4, rate: 0.75, wet: 0.05, echo: 0 });
  buzz(12);
  return true;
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

// The torch under the barrel (T, or the torch button): only at dusk and night, and with a gun in the hands.
function toggleTorch() {
  if (!torch || !night.level) return;
  torch.on = !torch.on;
  play('click', { volume: 0.3, rate: 1.8, wet: 0.02, echo: 0 });
  document.querySelector('[data-act="torch"]')?.classList.toggle('off', !torch.on);
}
function updateTorches() {
  if (torch) torch.allow = !hero.holstered && !hero.rifleGone && ctl.move?.kind !== 'ladder';
  if (enemyTorch && enemy) enemyTorch.on = !enemy.dead && enemy.ctl.move?.kind !== 'ladder';
}
function toggleHelmet() {
  if (!ctl || ctl.dead || ctl.healing || ctl.reloading || ctl.busy || mode !== 'play') return;
  const willWear = !hero.helmetOn;
  if (!hero.toggleHelmet()) return;
  play('click', { volume: 0.4, rate: 0.8, wet: 0.05, echo: 0 });
  buzz(10);
  document.querySelector('[data-act="helmet"]')?.classList.toggle('off', !willWear); // icon shows it's on the belt
}

// ---- the bag: inventory panel over the blurred game -------------------------------------------
function toggleBag(show = !inventory?.open) {
  if (!inventory || (show && (mode !== 'play' || !ctl || ctl.dead || paused))) return;
  if (show) {
    if (gren.down) grenadeUp(true);
    resetInput();
    setFreeLook(false);
    touch.reset();
    inventory.show();
    if (!isTouch) document.exitPointerLock?.();
    play('click', { volume: 0.35, rate: 0.9, wet: 0.05, echo: 0 });
    buzz(10);
  } else if (inventory.open) {
    inventory.hide();
    if (isTouch) touch.idle();
  }
}
// A tap on the bag on the character's back opens it too.
const _tapRay = new THREE.Raycaster(), _tapNdc = new THREE.Vector2();
function tapBag(x, y) {
  if (!hero?.bag || mode !== 'play' || inventory?.open) return;
  _tapNdc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  _tapRay.setFromCamera(_tapNdc, camera);
  if (_tapRay.intersectObject(hero.bag, true).length) toggleBag(true);
}

function respawn() {
  deathEl.classList.add('hidden');
  enemy?.spawn(); // back to its house too
  vitals.reset();
  hud.reset();
  hero?.wounds?.clearAll();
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
function swapSight() { if (spareSight) setSight(sight === 'red' ? '4x' : 'red'); }
function setSight(name) {
  if (!hero) return;
  sight = hero.setSight(name === '4x' ? '4x' : 'red');
  if (settings.sight !== sight) { settings.sight = sight; saveSettings(); }
  if (sightBtnTxt) sightBtnTxt.textContent = sight === '4x' ? '4×' : '1×';
  if (mode === 'play') { play('click', { volume: 0.35, rate: 1.3, wet: 0.05, echo: 0 }); buzz(8); }
}
const SIGHTS = {
  // A red dot barely magnifies; the eye also sits back, up and right of the sight, so the
  // helmet and shoulder stay in view and the surroundings are easy to watch.
  red: { zoom: 1.1, sway: 1, sens: 1, back: 0.5, up: 0.12, right: 0.17 },
  '4x': { zoom: 4, sway: 1.6, sens: 0.45 },
  // The shotgun's bead (the scopes are on the M416's rail).
  iron: { zoom: 1.1, sway: 1, sens: 1, back: 0.5, up: 0.12, right: 0.17 },
};
// The sight in use: the M416's red dot or 4x, or the shotgun's bead.
const viewSight = () => (hero?.rifle.userData.gun === 'shotgun' ? 'iron' : sight);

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
        const pane = new THREE.Mesh(pg, night.glass(o.material));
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
function keepCamOut(from, cam, key = 'aim') {
  _camDir.subVectors(cam, from);
  const len = _camDir.length();
  if (len < 1e-4) return;
  _camDir.divideScalar(len);
  _camSide.set(-_camDir.z, 0, _camDir.x);
  if (_camSide.lengthSq() < 1e-6) _camSide.set(1, 0, 0); else _camSide.normalize();
  const t3 = [-0.22, 0, 0.22].map((o) => solids.ray(_camFrom.copy(from).addScaledVector(_camSide, o), _camDir, len + 0.25, 'cam')).sort((x, y) => x - y);
  const want = Math.min(len, Math.max(0.1, t3[1] - 0.25));
  const prev = camRoom[key] ?? want;
  const d = camRoom[key] = want < prev ? want : prev + (want - prev) * (1 - Math.exp(-5 * camDt));
  if (d < len) cam.copy(from).addScaledVector(_camDir, d);
}
function rayTarget(out, from, dir) {
  let d = Math.min(250, solids.ray(from, dir, 250, 'see'));
  if (dir.y < -1e-3) d = Math.min(d, -from.y / dir.y);
  return out.copy(from).addScaledVector(dir, d);
}
// A short X on the aim point when a shot hits someone; pellets: how many of a shotgun's pellets hit
// (more pellets, a bigger, longer X).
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
function placeCamera() {
  const vs = viewSight(), S = SIGHTS[vs];
  hero.setFirstPerson(ads > 0.55 && !S.back); // the red-dot view sits behind the head
  // Looking down the 4x scope: the scope picture replaces the rifle.
  const scoped = vs === '4x' && ads > 0.85;
  hero.hideRifle(scoped);
  sightEl.classList.toggle('x4', vs === '4x');
  hero.recoilScale = (1 - 0.6 * ads) * gunNow().kick;
  hero.aimLag = 20 + 25 * ads; // through the sight the gun trails less
  hero.rifle.updateMatrixWorld(true);
  hero.sightEye(sightEye);
  lastEye.copy(sightEye);
  if (ads > 0) {
    // The view's eye: behind the sight (pulled back over the shoulder for the red dot).
    rayFrom.copy(sightEye);
    // (Lying down the head is lower and further back behind the sight: the eye goes further back, up and right, over the helmet.)
    if (S.back) { const pk = ctl.prone ? 1 : 0; rayFrom.addScaledVector(viewDir, -(S.back + pk * 0.3)).addScaledVector(right, S.right + pk * 0.3).y += S.up + pk * 0.2; }
    camera.position.lerpVectors(thirdPos, rayFrom, ads);
    camera.lookAt(rayFrom.copy(camera.position).add(viewDir));
    camera.rotateZ(-hero.peek * 0.22 * ads); // peeking tilts the view too
    camera.rotateX(-hero.pumpK * 0.017 * ads); // working the pump: the view dips 1° so the action shows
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
let stanceDrop = 0; // how much lower the camera is: crouched, lying down
const _fwdFlat = new THREE.Vector3();
// Smoothed body centre, so the camera keeps the player in the middle of the screen.
const focus = new THREE.Vector3();
const focusTarget = new THREE.Vector3();
// The camera's height follows the body's eased (up a step, a ladder's top), a little dip on landing
// (more after a longer fall) and a gentle bob while running and sprinting.
const camFeel = { y: null, dip: 0, dipV: 0, bob: 0, phase: 0 };
function updateFocus(dt) {
  hero.getCenter(focusTarget);
  focus.x += (focusTarget.x - focus.x) * (1 - Math.exp(-10 * dt));
  focus.z += (focusTarget.z - focus.z) * (1 - Math.exp(-10 * dt));
  const ty = hero.root.position.y, f = camFeel;
  if (f.y === null || mode !== 'play') f.y = ty;
  else {
    f.y += (ty - f.y) * (1 - Math.exp(-(ctl?.grounded ? 12 : 30) * dt));
    if (Math.abs(ty - f.y) > 0.35) f.y = ty - Math.sign(ty - f.y) * 0.35;
  }
  f.dipV += (-90 * f.dip - 15 * f.dipV) * dt;
  f.dip += f.dipV * dt;
  const st = ctl?.state ?? '', sp = ctl ? Math.hypot(ctl._vx, ctl._vz) : 0;
  f.bob += ((st.startsWith('sprint') ? 1 : st.startsWith('run') ? 0.45 : 0) - f.bob) * (1 - Math.exp(-6 * dt));
  f.phase += sp * dt * 1.25;
  focus.y = f.y + f.dip + Math.sin(f.phase * 2) * 0.03 * f.bob;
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

  ctl.step(dt, yaw + Math.PI);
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
  const dist = 1.5 - aim * 0.3 + proneK * (0.45 - aim * 0.25); // lying down: a little further back, to see over the body
  const vy = yaw + swayYaw;
  lookDir.set(-Math.sin(vy) * Math.cos(p), -Math.sin(p), -Math.cos(vy) * Math.cos(p)); // where the player aims
  viewDir.copy(lookDir);
  right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  // Lower crouched, and close to the ground lying down (eased, so getting down and up is smooth).
  stanceDrop += ((ctl.prone ? 0.8 : ctl.crouched ? 0.45 : 0) - stanceDrop) * (1 - Math.exp(-(ctl.prone || stanceDrop > 0.5 ? 4 : 30) * dt));
  pivot.copy(focus).y += 1.68 - stanceDrop;
  // Lying down, the camera looks over the head and shoulders rather than down the length of the body.
  if (proneK > 0) pivot.addScaledVector(_fwdFlat.set(lookDir.x, 0, lookDir.z).normalize(), 0.45 * proneK);
  orbitCentre.copy(pivot);
  // Over the shoulder: the camera sits to the right, so the player stands left
  // of the crosshair. Aiming always steps a little further right.
  const shoulder = settings.camera === 'shoulder' ? 0.42 : 0;
  sideOffset += (shoulder + aim * 0.3 - sideOffset) * (1 - Math.exp(-10 * dt));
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
  // The shotgun's side saddle shows its spare shells.
  hero.saddleCount = vitals.gun === 'shotgun' ? vitals.reserve : (vitals.stash.shotgun ?? GUN_AMMO.shotgun).reserve;
  vitals.helmetOn = hero.helmetOn; // a helmet on the belt protects nothing
  vitals.armourLevel = hero.armourLevel;
  updatePickups();
  inventory?.refresh(); // live counts while the bag is open
  hero.wounds?.setBlood(Math.min(1, 0.3 + (1 - vitals.hp / MAX_HP) * 0.8)); // more health lost, more blood
  hud.update(dt, {
    v: vitals,
    healP: ctl.healing ? ctl.healing.t / ctl.healing.dur : null,
    reloadP: ctl.shells ? vitals.mag / vitals.magSize : ctl.reloading === 'prone_reloading' ? Math.min(1, hero.actions.prone_reloading.time / hero.clips.prone_reloading.duration) : ctl.reloading && up ? Math.min(1, up.action.time / up.action.getClip().duration) : null,
    reloadSegs: ctl.shells ? vitals.magSize : 0, // the shotgun: one segment per shell
    dry: ctl.dryFired,
    cook: gren.active && !gren.thrown ? Math.max(0, GREN_MAX - gren.cook) : null,
    aimOn: inp.aim,
    crouchOn: ctl.crouched,
    proneOn: ctl.prone,
    peek,
    healAdd: HEAL_HP,
  });
  spreadCross(inp);
  actionsEl.classList.toggle('idle', performance.now() - lastButtonTouch > 3000);
}

// One bullet: tracer from the muzzle towards the crosshair (with a little
// spread), sound, casing, recoil.
let burstShots = 0;
// The two guns. interval: seconds between shots; pellets per shot, spread over `cone` (radians);
// climb: how hard the aim kicks up; kick: how far the gun jumps back in the hands.
// low: rounds left at which the count shows under the sight. punch: the view jumps this many degrees
// wider for a moment (a heavy shot); shake: a short camera shake.
// pump: each shot is followed by the pump (boom, chk-chk), which throws out the spent shell.
const GUNS = {
  m416: { interval: 0.1, pellets: 1, cone: 0, climb: 1, kick: 1, rate: 1, volume: 0.85, low: 9 },
  // 12 gauge: 8 buckshot pellets, a slow heavy kick, a deeper boom, then the pump (0.65 s a shot).
  shotgun: { interval: 0.65, pellets: 8, cone: 0.032, climb: 3.2, kick: 1.9, rate: 0.68, volume: 1, low: 2, punch: 2.5, shake: 0.2, pump: true, buzz: 35, port: new THREE.Vector3(-0.03, 0.1, 0.12) },
};
const gunNow = () => GUNS[hero.rifle.userData.gun] ?? GUNS.m416;
// Keep the ammo, fire rate and sight in step with the gun in the hands.
let gunInHands = 'm416';
function syncGun() {
  const g = hero.rifle.userData.gun ?? 'm416';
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
// The shotgun's crosshair: a circle round the pellet pattern (its cone plus the spread, wider still
// while the pump is worked), white while the aim point is in range, grey beyond.
const SHOTGUN_RANGE = 15;
function spreadCross(inp) {
  const G = gunNow();
  const on = !!G.pump && hero.rifleHand === 'right';
  crossEl.classList.toggle('pump', on);
  if (!on) return;
  const moving = Math.hypot(inp.moveX, inp.moveY) > 0.15;
  const ang = G.cone + aimSpread(inp, moving) * 1.4 + (hero.pumping ? 0.012 : 0);
  const focal = innerHeight / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const r = THREE.MathUtils.clamp(Math.tan(ang) * focal, 8, 90);
  crossEl._r = crossEl._r ? crossEl._r + (r - crossEl._r) * 0.25 : r;
  crossEl.style.setProperty('--r', `${crossEl._r.toFixed(1)}px`);
  crossEl.classList.toggle('far', aimPoint.distanceTo(hero.root.position) > SHOTGUN_RANGE);
}
function fire(inp) {
  const G = gunNow();
  hero.muzzle.getWorldPosition(muzzlePos);
  const moving = Math.hypot(inp.moveX, inp.moveY) > 0.15;
  const spread = aimSpread(inp, moving);
  burstShots++;
  enemy?.hear(muzzlePos, G.pump ? 120 : 110); // a gunshot carries
  let eHits = 0, eHead = false; // pellets that hit the CPU soldier
  // Through the sight, the shot goes where the red dot is.
  const aimAt = ads > 0.5 ? dotPoint : aimPoint;
  const base = _aimBase.copy(aimAt).sub(muzzlePos).normalize();
  base.x += rand(-spread, spread);
  base.y += rand(-spread, spread);
  base.z += rand(-spread, spread);
  base.normalize();
  for (let i = 0; i < G.pellets; i++) {
    shotDir.copy(base);
    if (G.cone) {
      // Buckshot: each pellet a little off the line, spread over a round pattern.
      const a = Math.random() * Math.PI * 2, r = G.cone * Math.sqrt(Math.random());
      _side.crossVectors(base, UP_V).normalize();
      _up2.crossVectors(_side, base);
      shotDir.addScaledVector(_side, Math.cos(a) * r).addScaledVector(_up2, Math.sin(a) * r).normalize();
    }
    let hit = null, t = solids.ray(muzzlePos, shotDir, 300, 'shot'); // walls first, then the ground
    for (const g of solids.panesHit) solids.breakPane(g.pane, _glassAt.copy(muzzlePos).addScaledVector(shotDir, g.t), shotDir); // through the glass
    if (shotDir.y < -1e-3) t = Math.min(t, -muzzlePos.y / shotDir.y);
    // A tree in the way takes the shot (and falls once it has taken enough).
    const th = felling?.hit(muzzlePos, shotDir, t);
    if (th) {
      t = th.t;
      felling.damage(th.tree, G.pellets > 1 ? 0.34 : 1, shotDir);
      if (i === 0) play('woodHit', { volume: 0.5, rate: rand(0.9, 1.1), pos: _glassAt.copy(muzzlePos).addScaledVector(shotDir, t), camera, wet: 0.2, echo: 0.1 });
      if (i < 2) leafPuff(_glassAt.copy(muzzlePos).addScaledVector(shotDir, t), 3);
    }
    const eh = enemy?.hitTest(muzzlePos, shotDir, t);
    if (eh) { t = eh.t; eHits++; eHead ||= eh.head; }
    if (t < 300) hit = shotHit.copy(muzzlePos).addScaledVector(shotDir, t);
    gunFx.shot(hero.rifle, hero.muzzle, shotDir, hit, camera, { casing: i === 0 && !G.pump, smoke: i === 0, port: G.port, pellet: G.pellets > 1 });
  }
  if (eHits) {
    const d = G.pellets > 1 ? 11 * eHits : 24; // a rifle round; buckshot by the pellet
    enemy.damage(eHead ? d * 2.2 : d, muzzlePos.clone(), eHead);
    hitMark(eHits);
  }
  if (G.pump) hero.pump();
  if (G.punch) fovPunch = G.punch;
  if (G.shake) effects.shake = Math.max(effects.shake, G.shake);
  if (G.buzz) buzz(G.buzz);
  if (G.pump) play('shotgun', { volume: G.volume, rate: rand(0.97, 1.03), pos: muzzlePos, camera, wet: 0.45, echo: 0.75 }); // boom, crack, long echo
  else play('gun', { volume: G.volume, rate: rand(0.96, 1.04) * G.rate, pos: muzzlePos, camera, wet: 0.35, echo: 0.5 });
  // Recoil: the aim climbs (and wanders a little sideways); half of it comes back down afterwards.
  const climb = (inp.aim ? 0.0045 : 0.0065) * rand(0.8, 1.2) * (ctl.prone ? 0.55 : ctl.crouched ? 0.7 : 1) * G.climb;
  pitch = THREE.MathUtils.clamp(pitch - climb, -0.6, 0.9);
  recoilDebt += climb * 0.5;
  yaw += rand(-0.0025, 0.0025) * G.climb;
  kick = Math.min(kick + 0.008 * G.kick, 0.03 * G.kick);
}
const _aimBase = new THREE.Vector3(), _side = new THREE.Vector3(), _up2 = new THREE.Vector3(), UP_V = new THREE.Vector3(0, 1, 0);

// Frame timing: the browser's frame times wobble by a millisecond or two around the screen's refresh even
// when no frame is missed, which shows as a fine judder in the camera and moving things. Each frame's time is
// the average of the last five while it stays close to it (a real hitch is taken as it is, up to 50 ms).
const frameTimes = [];
function smoothDt(raw) {
  const avg = frameTimes.length ? frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length : raw;
  frameTimes.push(raw);
  if (frameTimes.length > 5) frameTimes.shift();
  if (raw > avg * 1.35 || raw < avg * 0.65) { frameTimes.length = 0; frameTimes.push(raw); return raw; }
  return (avg * 4 + raw) / 5;
}
function frame() {
  const dt = smoothDt(Math.min(clock.getDelta(), 0.05));
  if (!window.__pause && !paused) tick(dt); // debugging: __pause freezes the game, __game.step() advances it
  dynamicResolution();
  requestAnimationFrame(frame);
}

// Medium graphics: the resolution looks after the frame rate. Each second the frames are counted: two slow
// seconds in a row (under 50 fps) take the resolution down a step (to 1x the screen at least); after eight
// smooth seconds (57 fps or more), and half a minute since it last had to come down, it goes up a step again
// (to 1.75x at most). So a phone plays smoothly in a fight and looks sharper when it has power to spare.
const dynRes = MEDIUM ? { dpr: renderer.getPixelRatio(), last: 0, start: 0, n: 0, slow: 0, fast: 0, dropped: -1e9 } : null;
function dynamicResolution() {
  const d = dynRes;
  if (!d || paused || window.__pause || mode !== 'play') { if (d) d.start = 0; return; }
  const now = performance.now();
  if (!d.start) { d.start = now; d.n = 0; return; }
  d.n++;
  if (now - d.start < 1000) return;
  const fps = (d.n * 1000) / (now - d.start);
  d.start = now; d.n = 0;
  if (fps < 50) { d.slow++; d.fast = 0; } else if (fps >= 57) { d.fast++; d.slow = 0; } else d.slow = d.fast = 0;
  let next = d.dpr;
  if (d.slow >= 2) { next = Math.max(1, d.dpr - 0.125); d.slow = 0; d.dropped = now; } else if (d.fast >= 8 && now - d.dropped > 30000) { next = Math.min(DPR_MAX, d.dpr + 0.125); d.fast = 0; }
  if (next !== d.dpr) {
    d.dpr = next;
    renderer.setPixelRatio(next);
    renderer.setSize(innerWidth, innerHeight);
  }
}

// Falling trees: the trunk cracks as one starts to go; it lands with a crash, a burst of needles and dust,
// and a shake of the camera if it came down close.
function setupFelling(f) {
  f.onFall = (tree, foot) => play('treeCrack', { volume: tree.kind ? 0.6 : 0.85, rate: rand(0.92, 1.08) * (tree.kind ? 1.15 : 1), pos: foot, camera, wet: 0.3, echo: 0.35 });
  f.onLand = (tree, foot, top) => {
    play('treeFall', { volume: tree.kind ? 0.6 : 0.9, rate: rand(0.92, 1.08) * (tree.kind ? 1.2 : 1), pos: top, camera, wet: 0.35, echo: 0.4 });
    for (let k = 0; k < (tree.kind ? 5 : 9); k++) {
      const p = foot.clone().lerp(top, (k + 0.5) / (tree.kind ? 5 : 9) * 1.2);
      p.y = (hero ? solids.groundAt(p.x, p.z, p.y + 3) : p.y) + 0.2;
      effects.smoke.spawn({
        pos: p, vel: new THREE.Vector3(rand(-0.8, 0.8), rand(0.3, 0.9), rand(-0.8, 0.8)),
        drag: 1.4, gravity: 0.04, size: rand(0.5, 0.8), size1: rand(1.6, 2.6), grow: 0.5, life: rand(1.6, 2.4), frame0: 8, frame1: 50,
        color: [0.42, 0.38, 0.3], color1: [0.6, 0.56, 0.48], alpha: 0.35, fadeIn: 0.06, fadeOut: 0.8, wind: 0.3, spin: rand(-0.6, 0.6),
      });
      leafPuff(p.setY(p.y + 0.6), 2);
    }
    if (hero) {
      const d = hero.root.position.distanceTo(top);
      if (d < 14) effects.shake = Math.max(effects.shake, (tree.kind ? 0.06 : 0.12) * (1 - d / 14));
    }
  };
}
// A few bits of needle and leaf knocked off at p.
function leafPuff(p, n) {
  for (let k = 0; k < n; k++) {
    effects.smoke.spawn({
      pos: p.clone(), vel: new THREE.Vector3(rand(-1, 1), rand(-0.2, 0.8), rand(-1, 1)),
      drag: 2.2, gravity: 0.5, size: rand(0.08, 0.16), size1: rand(0.2, 0.35), grow: 0.2, life: rand(0.8, 1.4), frame0: 8, frame1: 50,
      color: [0.2, 0.27, 0.12], color1: [0.3, 0.32, 0.2], alpha: 0.6, fadeIn: 0.02, fadeOut: 0.5, wind: 0.5, spin: rand(-2, 2),
    });
  }
}

// Footsteps: one every stride while walking or running on the ground, sounding like what's underfoot
// (sand on the forest road, needles under its trees, grass, the house's boards); sprinting on the sand road
// kicks up a little dust.
let stepAcc = 0, stepAt = null;
const surfaceAt = (p) => forestFloor?.surface(p.x, p.z) ?? (p.y > 0.08 ? 'wood' : 'grass');
// Coming up to the guard rail at the edge: say it's the end of the map (once each time you come up to it).
let atEdge = false;
function updateEdge() {
  const p = hero.root.position, near = insideBorder(p.x, p.z) && borderDistance(p.x, p.z) < 3.2;
  if (near && !atEdge) toast('End of the map area', 2500);
  if (!near && insideBorder(p.x, p.z) && borderDistance(p.x, p.z) > 6) atEdge = false;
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

const enemyView = { pos: null, alive: true, crouched: false, prone: false, moving: false, sprinting: false, firing: false };
function tick(dt, render = true) {
  if (hero) {
    updateFocus(dt);
    if (mode !== 'play' || !ctl.input.fire) burstShots = 0;
    effects.update(dt, camera);
    shards.update(dt);
    gunFx.update(dt, camera, hero.muzzle);
    ripple?.update(dt, camera);
    grenades?.update(dt, camera);
    felling?.update(dt);
    wind.time.value += dt;
    updateChunks(camera);
    updateTorches();
    night.update(dt, camera);
    updateAmbience(dt, { camera, time: sky.name, towers, on: mode === 'play' && !paused, gust: gustAt(camera.position.x) });
    for (const f of flags) f.update(dt);
    if (mode === 'play') { updatePlay(dt); updateSteps(dt); updateEdge(); }
    else {
      if (mode === 'title') titleCamera(dt);
      else {
      // Keep the orbit centred on the body as animations shift it.
      const dx = focus.x - orbit.target.x, dz = focus.z - orbit.target.z;
      orbit.target.x += dx; orbit.target.z += dz;
      camera.position.x += dx; camera.position.z += dz;
      orbit.update();
      }
    }
    hero.update(dt);
    if (enemy) {
      const ip = ctl.input;
      enemyView.pos = hero.root.position; enemyView.alive = !ctl.dead; enemyView.crouched = ctl.crouched; enemyView.prone = ctl.prone;
      enemyView.moving = Math.hypot(ip.moveX, ip.moveY) > 0.15;
      enemyView.sprinting = enemyView.moving && (ctl.state ?? '').startsWith('sprint');
      enemyView.firing = burstShots > 0;
      enemy.update(dt, enemyView, mode === 'play');
    }
    if (mode === 'play') placeCamera();
    field.follow(hero.root.position);
    fill.target.position.copy(hero.root.position);
    const h = hero.root.position.y;
    const gy = solids.groundAt(hero.root.position.x, hero.root.position.z, h + 0.3); // (hills, floors)
    blob.position.set(hero.root.position.x, gy + 0.01, hero.root.position.z);
    blob.material.opacity = Math.max(0, 1 - (h - gy) * 0.8);
  }
  fill.position.copy(camera.position).add(new THREE.Vector3(0, 2, 0));
  sky.update(dt, camera);
  if (!render) return;
  if (composer) composer.render();
  else if (sharpen && (sharpen.on || window.__sharpen)) sharpen.render(scene, camera);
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
  onDev: () => showDev(),
  onDifficulty: (d) => enemy?.setDifficulty(d),
  onTime: (t) => setTime(t),
  onOpen: () => {
    document.exitPointerLock?.();
    if (ctl) resetInput();
  },
});

// Handy for debugging from the console.
window.__game = { THREE, scene, camera, renderer, get forestFloor() { return forestFloor; }, get felling() { return felling; }, get towers() { return towers; }, flags, BORDER, solids, dropFromBag, pickUp, gunTap, get loot() { return loot; }, gunFx, orbit, effects, get grenades() { return grenades; }, get hero() { return hero; }, get ctl() { return ctl; }, gren, grenadeDown, grenadeUp, trajectory, vitals, hurt, blast, toggleHeal, hud, setPeek(v) { peek = v; }, setSight, get sight() { return sight; }, hitMark, get ads() { return ads; }, setMode, previewClip, touch, setPaused, get paused() { return paused; }, composer, step(dt, n = 1) { for (let i = 0; i < n; i++) tick(dt, i === n - 1); }, setLook(y, p) { if (y !== undefined) yaw = y; if (p !== undefined) pitch = p; }, lookBy(dx, dy) { look(dx, dy, 0.006); }, get freeLook() { return freeLook; }, get dpr() { return renderer.getPixelRatio(); }, GFX, respawn, get enemy() { return enemy; }, sky, night, setTime, get torch() { return torch; } };
