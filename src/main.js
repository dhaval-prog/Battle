// The soldier on an empty field: browse every animation in the viewer, or
// tap "Walk around" to control them (keyboard + mouse, or touch on phones).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createField } from './world/field.js';
import { Village } from './world/village.js';
import { createTouchControls } from './ui/touch.js';
import { createInventory } from './ui/inventory.js';
import { Loot } from './world/loot.js';
import { gearPictures } from './player/fitgear.js';
import { Character, SHOTGUN_SIZE } from './player/character.js';
import { PlayerController } from './player/controller.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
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
import { play, setIndoor, setCoverFn } from './fx/audio.js';
import { buildCover, coverAt, coverScene } from './world/cover.js';
import { Grenades, setGrenadeWorld } from './weapons/grenades.js';
import { Trajectory } from './weapons/trajectory.js';
import { GunFx } from './weapons/gunfx.js';

const canvas = document.getElementById('game');
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
document.body.classList.toggle('touch', isTouch);
// If the last load never finished (a phone tab that ran out of memory is
// silently reloaded), start on Low graphics this time and say so.
const LOAD_KEY = 'battle.loading';
let fellBack = false;
if (localStorage.getItem(LOAD_KEY) && settings.graphics !== 'low') {
  settings.graphics = 'low';
  saveSettings();
  fellBack = true;
}
localStorage.setItem(LOAD_KEY, String(Date.now()));
const HIGH = settings.graphics !== 'low';
// The detailed bag (2048 textures) only on desktops; a phone's memory can't take it.
const HD = HIGH && !isTouch;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: HIGH || !isTouch });
// Cap the pixel ratio so phones aren't drawing 3x the pixels.
renderer.setPixelRatio(Math.min(devicePixelRatio, HIGH ? (isTouch ? 1.5 : 2) : 1));
renderer.setSize(innerWidth, innerHeight);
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

const field = createField(scene, { shadowSize: HIGH ? (isTouch ? 2048 : 4096) : 1024 });

// Soft all-round studio light + reflections, so skin and cloth look real.
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.4;
// With the composer the sky gets tone-mapped too; a deeper blue lands on the same look.
if (HIGH) { scene.background.set(0x74aae0); scene.fog.color.set(0x8fb8de); }

// High graphics: ambient occlusion (soft shading in creases, under arms,
// where feet meet the ground). Rendered through a composer with MSAA.
let composer = null;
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
  ['Combat', /firing|reload|grenade|hit/],
  ['Turn', /turn/],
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
  const once = /^death|reload|grenade|hit|jump_(up|down)|turn/.test(name);
  hero.play(name, { fade: 0.2, once, restart: true });
  hero.rifleTo(name === 'toss_grenade' ? 'left' : 'right');
  // Viewer: plain animation, except the left hand stays on the rifle's grip.
  Object.assign(hero.aimTarget, { yaw: 0, pitch: 0, head: 0, ik: /reload|grenade|death|hit/.test(name) ? 0 : 1 });
  hero.stanceTarget = 0;
  hero.leanTarget = 0;
  hero.aimDir = null;
  document.querySelectorAll('#clips button').forEach((b) => b.classList.toggle('active', b.dataset.clip === name));
}

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
let ruins = null; // the village (solid): its houses, walls and yards, or null if it failed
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
let inventory = null; // the bag panel

Promise.all([
  loader.loadAsync(HIGH ? '/models/soldier.glb' : '/models/soldier-lite.glb', setPct),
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
  // The map: the village, built here (its textures stream in). Without it the field stays empty.
  Promise.resolve().then(() => new Village(scene, { hd: HD })).catch((e) => { console.warn('village', e); return null; }),
]).then(([gltf, gun, grenadeModel, bag, scope, scope4x, helmet, bandage, armour, shotgun, map]) => {
  ruins = map;
  if (ruins) {
    buildCover(ruins);
    setCoverFn((p) => coverAt(p.x, p.y, p.z));
    effects.world = ruins;
    ruins.doors.camera = camera;
  }
  gunFx.setWorld(ruins);
  setGrenadeWorld(ruins);
  hero = new Character(gltf, { gun, bag, scope, scope4x, helmet, bandage, armour, shotgun, quality: HIGH ? 'high' : 'low' });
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
  if (ruins) scatterLoot();
  inventory.onHide = () => { if (mode === 'play' && !isTouch && !paused) canvas.requestPointerLock?.(); };
  scene.add(hero.root);
  hero.mixer.update(0);
  hero.getCenter(focus);
  viewerHome();
  ctl = new PlayerController(hero, { bounds: field.size / 2 - 2 });
  ctl.vitals = vitals;
  ctl.world = ruins;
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
  ctl.onRung = () => play('step_metal', { volume: 0.32, rate: rand(0.9, 1.1), pos: hero.root.position, camera, wet: 0.1, echo: 0 });
  ctl.onClimb = () => play('step_' + surfaceUnder(hero.root.position), { volume: 0.4, rate: 0.85, pos: hero.root.position, camera, wet: 0.1, echo: 0 });
  ctl.onLand = (h) => {
    const d = fallDamage(h);
    if (d > 0) hurt(d, { why: 'fall', pierce: true });
    if (h > 0.25) {
      play('land', { volume: Math.min(0.9, 0.25 + h * 0.2), pos: hero.root.position, camera, wet: 0.12, echo: 0 });
      play('step_' + surfaceUnder(hero.root.position), { volume: 0.5, pos: hero.root.position, camera, wet: 0.12, echo: 0 });
    }
  };
  grenades.onExplode = (at) => blast(at);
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
  if (fellBack) toast('Graphics set to Low: the last load did not finish (not enough memory?). You can switch back in Settings.');
  document.getElementById('panel').classList.remove('hidden');
}).catch((err) => {
  localStorage.removeItem(LOAD_KEY); // an error, not a crash
  document.getElementById('loading').textContent = 'Could not load the character: ' + err.message;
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
  if (inventory?.open) inventory.hide();
  if (m === 'play') {
    yaw = hero.root.rotation.y + Math.PI;
    pitch = 0.03;
    ctl.facing = hero.root.rotation.y;
    ctl.busy = null;
    hero.play('idle');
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
const press = { Space: 'jump', KeyC: 'crouch', ControlLeft: 'crouch', KeyR: 'reload' };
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
    else if (act === 'grenade') { if (grenadeDown()) btn.classList.add('on'); }
    else if (act === 'heal') toggleHeal();
    else if (act === 'peekL' || act === 'peekR') { const d = act === 'peekL' ? -1 : 1; peek = settings.peekMode === 'hold' ? d : peek === d ? 0 : d; }
    else if (act === 'sight') swapSight();
    else if (act === 'eye') setFreeLook(!freeLook); // tap on, drag to look round, tap off
    else if (act === 'helmet') toggleHelmet();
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
      if (act === 'grenade') cancelBtn.classList.toggle('hot', overCancel(t.clientX, t.clientY));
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
    if (act === 'grenade') {
      btn.classList.remove('on');
      // Let go over the X (or the touch was cancelled): put the grenade away.
      grenadeUp(e.type === 'touchcancel' || overCancel(t.clientX, t.clientY));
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
  bullet: 'You were shot.',
};
const _hitV = new THREE.Vector3(), _hitFrom = new THREE.Vector3();

// A grenade went off at `at`: full damage within 2 m, none past 7 m.
function blast(at) {
  if (!ctl || ctl.dead || mode !== 'play') return;
  const chest = hero.root.position.clone().setY(hero.root.position.y + (ctl.crouched ? 0.7 : 1.1));
  // A wall between the blast and the player takes most of it.
  const d = blastDamage(chest.distanceTo(at)) * (ruins && !ruins.clear(at, chest) ? 0.25 : 1);
  if (d > 0) hurt(d, { why: 'grenade', from: at });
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
    // Fall the way the blast pushes you.
    const behind = ang !== null && Math.abs(ang) > Math.PI / 2;
    ctl.die(behind ? 'death_from_the_back' : 'death_from_the_front');
    resetInput();
    document.getElementById('deathWhy').textContent = WHY[why] || 'You died.';
    setTimeout(() => { if (ctl.dead && mode === 'play') deathEl.classList.remove('hidden'); }, 1600);
    return;
  }
  buzz(40);
  // Flinch (upper body), unless the hands are busy.
  if (!ctl.reloading && !ctl.busy && !ctl.healing) hero.playUpper('hit_reaction', { timeScale: 1.4, fade: 0.15 });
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
const NAMES = { helmet: 'Helmet', armour: 'Body armour', gun1: 'M416', gun2: 'M3 Super 90', grenades: 'Grenades', bandage: 'Bandages', sight: 'Sight', m416: '5.56 rounds', shotgun: '12 gauge shells' };
function dropAt() {
  // In front of the character, a little to one side, so things don't land on each other.
  const ry = hero.root.rotation.y, n = loot.near(hero.root.position, 1.2).length;
  const fwd = 0.7 + (n % 3) * 0.12, side = ((n % 2) ? 1 : -1) * (0.15 + 0.12 * n);
  const p = hero.root.position;
  const at = new THREE.Vector3(p.x + Math.sin(ry) * fwd + Math.cos(ry) * side, 0, p.z + Math.cos(ry) * fwd - Math.sin(ry) * side);
  if (ruins) {
    // Not through a wall: then it drops at the feet. It lies on the floor there (or the field).
    const chest = p.clone().setY(p.y + 0.8);
    if (!ruins.clear(chest, at.clone().setY(p.y + 0.8))) at.set(p.x, 0, p.z);
    at.y = ruins.groundAt(at.x, at.z, p.y + 0.5);
  }
  return at;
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
  else if (it.kind === 'ammo') {
    if (vitals.gun === d.gun) vitals.reserve += d.n;
    else { const st = vitals.stash[d.gun] ?? { ...GUN_AMMO[d.gun] }; st.reserve += d.n; vitals.stash[d.gun] = st; }
  }
  play('click', { volume: 0.45, rate: 0.75, wet: 0.05, echo: 0 });
  buzz(15);
  shownPickups = null;
}
// Things to find in the buildings: on every floor you can stand on, a little on the ground floors
// and more, and better, upstairs and on the roofs (bigger stacks, body armour).
function scatterLoot() {
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const ammoBox = (() => {
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.17, 0.13), new THREE.MeshStandardMaterial({ color: 0x4b5534, roughness: 0.6, metalness: 0.4 }));
    box.position.y = 0.085;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.015, 0.03), new THREE.MeshStandardMaterial({ color: 0x2c3022, roughness: 0.5, metalness: 0.6 }));
    lid.position.y = 0.18;
    g.add(box, lid);
    return g;
  })();
  const down = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3();
  let armour = 0;
  for (const f of ruins.footprints) {
    // The floors here: flat spots with room to stand, from the top down.
    const floors = [];
    for (let k = 0; k < 40; k++) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * f.r * 0.75;
      const x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d;
      let top = 25;
      for (let n = 0; n < 6; n++) {
        const hit = ruins.raycast(o.set(x, top, z), down, top);
        if (!hit) break;
        const y = hit.point.y;
        top = y - 0.05;
        if (hit.normal.y < 0.97 || hit.door) continue;
        if (ruins.ceilingAt(x, z, y + 0.05) - y < 1.9) continue;
        if ([[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].some(([dx, dz]) => Math.abs(ruins.groundAt(x + dx, z + dz, y + 0.2) - y) > 0.06)) continue;
        floors.push(new THREE.Vector3(x, y, z));
      }
    }
    const ground = floors.filter((p) => p.y < 1.2), up = floors.filter((p) => p.y >= 2.2);
    const put = (at, kind, label, data, model, size) => loot.drop({ kind, label, data, model, at, yaw: rnd() * 6.28, size });
    const item = (at, rich) => {
      const r = rnd();
      if (rich && armour < 3 && r < 0.18) { armour++; return put(at, 'armour', `${NAMES.armour} Lv 2`, { level: 2 }, lootModels.arm2, 0.75); }
      if (r < 0.4) { const gun = rnd() < 0.6 ? 'm416' : 'shotgun', n = gun === 'm416' ? (rich ? 90 : 30) : (rich ? 21 : 7); return put(at, 'ammo', `${NAMES[gun]} ×${n}`, { gun, n }, ammoBox); }
      if (r < 0.7) { const n = rich ? 3 : 1; return put(at, 'bandage', `${NAMES.bandage} ×${n}`, { n }, lootModels.bandage); }
      const n = rich ? 2 : 1;
      return put(at, 'grenades', `${NAMES.grenades} ×${n}`, { n }, lootModels.grenade);
    };
    if (ground.length && rnd() < 0.7) item(ground[Math.floor(rnd() * ground.length)], false);
    for (let k = 0, n = Math.min(up.length, 1 + Math.floor(rnd() * 2)); k < n; k++) item(up.splice(Math.floor(rnd() * up.length), 1)[0], true);
  }
}

// One Pick up box for each thing close by (up to three, nearest first).
let shownPickups = null;
function updatePickups() {
  const near = loot && mode === 'play' && !ctl.dead && !inventory?.open ? loot.near(hero.root.position, 1.6).slice(0, 3) : [];
  const door = inventory?.open ? null : nearDoor()?.door;
  const doorOpen = door ? ruins.doors.isOpen(door) : false;
  const key = near.map((it) => it.id).join(',') + (door ? `|d${ruins.doors.list.indexOf(door)}${doorOpen}` : '');
  if (key === shownPickups) return;
  shownPickups = key;
  pickupsEl.textContent = '';
  if (door) {
    const b = document.createElement('button');
    b.className = 'pickup door';
    b.innerHTML = `<span class="pk-what">${door.gate ? 'Gate' : 'Door'}</span><span class="pk-act">${doorOpen ? 'Close' : 'Open'}</span>`;
    const go = (e) => { e.preventDefault(); e.stopPropagation(); useDoor(door); };
    b.addEventListener('click', go);
    b.addEventListener('touchstart', go, { passive: false });
    pickupsEl.appendChild(b);
  }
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
// F: the nearest of a door (open / close) and anything to pick up.
function pickUpNearest() {
  const it = loot?.near(hero.root.position, 1.6)[0];
  const d = nearDoor();
  if (d && (!it || d.dist < Math.hypot(it.at.x - hero.root.position.x, it.at.z - hero.root.position.z))) return useDoor(d.door);
  if (it) pickUp(it.id);
}
function nearDoor() {
  return ruins && mode === 'play' && !ctl.dead && !ctl.move ? ruins.doors.nearest(hero.root.position, 1.5) : null;
}
// Going up or down a ladder the rifle goes on the back (both hands on the rungs), and comes back
// to the hands at the other end.
let onLadder = false, drawAfterLadder = false;
function ladderGun() {
  const now = ctl.move?.kind === 'ladder';
  if (now && !onLadder && hero.armed && hero.holster(true)) drawAfterLadder = true;
  if (!now && onLadder && drawAfterLadder) { drawAfterLadder = false; hero.holster(false); }
  onLadder = now;
}
function useDoor(door) {
  // The left hand goes to the handle on this side.
  const p = hero.root.position, h = door.pivot.localToWorld(new THREE.Vector3(door.w - 0.12, 1.0, 0.06));
  const h2 = door.pivot.localToWorld(new THREE.Vector3(door.w - 0.12, 1.0, -0.06));
  hero.reachFor(h.distanceToSquared(p) < h2.distanceToSquared(p) ? h : h2);
  ruins.doors.toggle(door, hero.root.position);
  buzz(10);
  shownPickups = null;
}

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
// Where the ray from `from` along `dir` meets the ground or a wall (or 250 m away).
function rayTarget(out, from, dir) {
  let d = 250;
  if (dir.y < -1e-3) d = Math.min(d, -from.y / dir.y);
  const wall = ruins?.raycast(from, dir, d);
  if (wall) d = wall.distance;
  return out.copy(from).addScaledVector(dir, d);
}
// The camera never goes into or behind a wall: if one is between the player's head and where the
// camera would be, it comes in to just in front of the wall.
const _camRay = new THREE.Vector3();
let camClose = false; // a wall pushed the camera right up to the head: the head is hidden
function keepCameraOut(pos, from) {
  if (!ruins) return;
  _camRay.subVectors(pos, from);
  const len = _camRay.length();
  if (len < 1e-3) return;
  const hit = ruins.raycast(from, _camRay.divideScalar(len), len + 0.25);
  if (hit) pos.copy(from).addScaledVector(_camRay, Math.max(0.05, hit.distance - 0.25));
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
  hero.setFirstPerson((ads > 0.55 && !S.back) || camClose); // the red-dot view sits behind the head; so does a camera pushed in by a wall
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
    if (S.back) rayFrom.addScaledVector(viewDir, -S.back).addScaledVector(right, S.right).y += S.up;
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
// Smoothed body centre, so the camera keeps the player in the middle of the screen.
const focus = new THREE.Vector3();
const focusTarget = new THREE.Vector3();
function updateFocus(dt) {
  hero.getCenter(focusTarget);
  focus.x += (focusTarget.x - focus.x) * (1 - Math.exp(-10 * dt));
  focus.z += (focusTarget.z - focus.z) * (1 - Math.exp(-10 * dt));
  focus.y = hero.root.position.y;
}

function updatePlay(dt) {
  syncGun();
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

  _stepFrom.copy(hero.root.position);
  ctl.update(dt, yaw + Math.PI);
  ladderGun();
  footsteps(dt);
  climbPrompt();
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
  // Holding the rifle up: a slow breathing drift, steadier crouched, more when moving.
  swayT += dt;
  const moving = Math.hypot(inp.moveX, inp.moveY) > 0.15;
  const amp = (ctl.crouched ? 0.0012 : 0.0025) * (moving ? 2.5 : 1) * ads * SIGHTS[viewSight()].sway;
  const swayYaw = (Math.sin(swayT * 0.9) + 0.3 * Math.sin(swayT * 2.3)) * amp;
  const swayPitch = Math.sin(swayT * 1.3 + 1) * amp * 0.7;

  // Close over-the-shoulder camera; zooms in while aiming.
  const aim = inp.aim ? 1 : 0;
  thirdFov += (baseFov() - aim * 15 - thirdFov) * (1 - Math.exp(-10 * dt));
  const p = pitch - kick + swayPitch;
  const dist = (1.5 - aim * 0.3) * (1 - 0.28 * indoorAmt); // closer in rooms, so walls don't crowd the view
  const vy = yaw + swayYaw;
  lookDir.set(-Math.sin(vy) * Math.cos(p), -Math.sin(p), -Math.cos(vy) * Math.cos(p)); // where the player aims
  viewDir.copy(lookDir);
  right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  const crouchDrop = ctl.crouched ? 0.45 : 0;
  pivot.copy(focus).y += 1.68 - crouchDrop - 0.08 * indoorAmt;
  orbitCentre.copy(pivot);
  // Over the shoulder: the camera sits to the right, so the player stands left
  // of the crosshair. Aiming always steps a little further right.
  const shoulder = settings.camera === 'shoulder' ? 0.42 : 0;
  sideOffset += (shoulder + aim * 0.3 - sideOffset) * (1 - Math.exp(-10 * dt));
  pivot.addScaledVector(right, sideOffset + hero.peek * 0.45); // peeking moves the camera with the head
  aimFromCam.copy(pivot).addScaledVector(lookDir, -dist);
  aimFromCam.y = Math.max(aimFromCam.y, 0.3);
  keepCameraOut(aimFromCam, orbitCentre);
  // Free look: orbit round the player (centred, a little further out); eases back when it ends.
  freeK += ((freeLook ? 1 : 0) - freeK) * (1 - Math.exp(-8 * dt));
  if (!freeLook) { const e = 1 - Math.exp(-7 * dt); freeYaw -= freeYaw * e; freePitch -= freePitch * e; }
  if (freeK > 1e-3 || Math.abs(freeYaw) > 1e-3 || Math.abs(freePitch) > 1e-3) {
    const cy = vy + freeYaw, cp = THREE.MathUtils.clamp(p + freePitch, -0.6, 1.2);
    camDir.set(-Math.sin(cy) * Math.cos(cp), -Math.sin(cp), -Math.cos(cy) * Math.cos(cp));
    pivot.lerp(orbitCentre, freeK);
    camera.position.copy(pivot).addScaledVector(camDir, -(dist + 1.1 * freeK));
    camera.position.y = Math.max(camera.position.y, 0.3);
    keepCameraOut(camera.position, orbitCentre);
    camera.lookAt(pivot.addScaledVector(camDir, 10));
  } else {
    camera.position.copy(aimFromCam);
    camera.lookAt(pivot.addScaledVector(lookDir, 10));
  }
  thirdPos.copy(camera.position);
  camClose = camera.position.distanceTo(orbitCentre) < 0.6;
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
    reloadP: ctl.shells ? vitals.mag / vitals.magSize : ctl.reloading && up ? Math.min(1, up.action.time / up.action.getClip().duration) : null,
    reloadSegs: ctl.shells ? vitals.magSize : 0, // the shotgun: one segment per shell
    dry: ctl.dryFired,
    cook: gren.active && !gren.thrown ? Math.max(0, GREN_MAX - gren.cook) : null,
    aimOn: inp.aim,
    crouchOn: ctl.crouched,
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
// How far a shot is thrown off the aim (radians): more on the move and in a long burst, less aimed
// or crouched.
function aimSpread(inp, moving) {
  let spread = 0.004 + (moving ? 0.018 : 0) + Math.min(0.02, burstShots * 0.0015);
  if (inp.aim) spread *= 0.5;
  if (ctl.crouched) spread *= 0.7;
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
    // The first thing in the way: a wall or floor of the village, or the field.
    let hit = null, normal = UP_V;
    let far = 300;
    if (shotDir.y < -1e-3) far = Math.min(far, -muzzlePos.y / shotDir.y);
    const wall = ruins?.raycast(muzzlePos, shotDir, far);
    if (wall) { hit = shotHit.copy(wall.point); normal = wall.normal; }
    else if (far < 300) hit = shotHit.copy(muzzlePos).addScaledVector(shotDir, far);
    const through = wall?.thin ? pierce(wall, shotDir) : null;
    gunFx.shot(hero.rifle, hero.muzzle, shotDir, hit, camera, { casing: i === 0 && !G.pump, smoke: i === 0, port: G.port, pellet: G.pellets > 1, normal, through });
  }
  if (G.pump) hero.pump();
  if (G.punch) fovPunch = G.punch;
  if (G.shake) effects.shake = Math.max(effects.shake, G.shake);
  if (G.buzz) buzz(G.buzz);
  if (G.pump) play('shotgun', { volume: G.volume, rate: rand(0.97, 1.03), pos: muzzlePos, camera, wet: 0.45, echo: 0.75 }); // boom, crack, long echo
  else play('gun', { volume: G.volume, rate: rand(0.96, 1.04) * G.rate, pos: muzzlePos, camera, wet: 0.35, echo: 0.5 });
  // Recoil: the aim climbs (and wanders a little sideways); half of it comes back down afterwards.
  const climb = (inp.aim ? 0.0045 : 0.0065) * rand(0.8, 1.2) * (ctl.crouched ? 0.7 : 1) * G.climb;
  pitch = THREE.MathUtils.clamp(pitch - climb, -0.6, 0.9);
  recoilDebt += climb * 0.5;
  yaw += rand(-0.0025, 0.0025) * G.climb;
  kick = Math.min(kick + 0.008 * G.kick, 0.03 * G.kick);
}
// A shot into a plaster partition or a door goes through (concrete and the outer walls stop it):
// where it comes out on the far side, and what it hits next. { exit, exitNormal, hit, normal }.
const _pierceO = new THREE.Vector3(), _pierceBack = new THREE.Vector3();
function pierce(wall, dir) {
  // Come back from 60 cm beyond the face to find the other side.
  const back = ruins.raycast(_pierceO.copy(wall.point).addScaledVector(dir, 0.6), _pierceBack.copy(dir).negate(), 0.6);
  const ok = back && back.distance > 0.01 && 0.6 - back.distance < 0.35; // the wall's own far face
  const exit = ok ? back.point : wall.point.clone().addScaledVector(dir, 0.1);
  const exitNormal = ok ? back.normal : dir.clone();
  const from = exit.clone().addScaledVector(dir, 0.02);
  let far = 300;
  if (dir.y < -1e-3) far = Math.min(far, -from.y / dir.y);
  const next = ruins.raycast(from, dir, far);
  return {
    exit, exitNormal,
    hit: next ? next.point : far < 300 ? from.clone().addScaledVector(dir, far) : null,
    normal: next ? next.normal : UP_V,
  };
}

// ---- footsteps -----------------------------------------------------------------------------
// One footfall every stride, sounding like what is underfoot: grass on the field, concrete on
// floors, slabs and stairs, rubble on broken, sloping heaps, metal on ladders and plates.
const _stepFrom = new THREE.Vector3(), _stepO = new THREE.Vector3(), _stepDown = new THREE.Vector3(0, -1, 0);
let stride = 0;
function surfaceUnder(p) {
  if (!ruins) return 'grass';
  const hit = ruins.raycast(_stepO.set(p.x, p.y + 0.3, p.z), _stepDown, 0.6);
  if (!hit) return ruins.surfaceAt(p.x, p.z);
  if (hit.metal) return 'metal';
  return hit.normal.y < 0.93 ? 'rubble' : 'concrete';
}
function footsteps(dt) {
  if (!ctl.grounded || ctl.dead || dt <= 0) { stride = 0; return; }
  const p = hero.root.position, moved = Math.hypot(p.x - _stepFrom.x, p.z - _stepFrom.z);
  const speed = moved / dt;
  if (speed < 0.3) { stride = Math.min(stride, 0.5); return; }
  const len = ctl.crouched ? 0.55 : speed > 5 ? 1.05 : speed > 3 ? 0.85 : 0.65;
  stride += moved;
  if (stride < len) return;
  stride -= len;
  const vol = ctl.crouched ? 0.14 : speed > 5 ? 0.55 : speed > 3 ? 0.4 : 0.26;
  play('step_' + surfaceUnder(p), { volume: vol * rand(0.85, 1.1), rate: rand(0.92, 1.08), pos: p, camera, wet: 0.12, echo: 0 });
}

// What Jump would do here: climb up onto a ledge or vault over a sill or low wall.
const ctxPromptEl = document.getElementById('ctxPrompt'), jumpBtn = document.querySelector('.act.jump');
let ctxShown = '';
function climbPrompt() {
  const l = ctl.ledge();
  const what = l ? (l.kind === 'vault' ? 'Vault' : 'Climb') : '';
  if (what === ctxShown) return;
  ctxShown = what;
  ctxPromptEl.hidden = !what;
  ctxPromptEl.querySelector('span').textContent = what;
  jumpBtn?.classList.toggle('ctx', !!what);
  const lbl = jumpBtn?.querySelector('.ctx-lbl');
  if (lbl) lbl.textContent = what.toUpperCase();
  jumpBtn?.setAttribute('aria-label', what || 'Jump');
}

// ---- indoors: eyes and ears ----------------------------------------------------------------
// Under a roof the sound turns into a room and the eyes open up (the exposure rises slowly, so a
// room is dark for a moment on the way in, and the daylight dazzles on the way out).
let indoorAmt = 0, eye = 1, coverTimer = 0;
function senses(dt) {
  if (!ruins || !hero) return;
  const p = hero.root.position;
  const inside = coverAt(p.x, p.y + 1.6, p.z);
  indoorAmt += (inside - indoorAmt) * Math.min(1, dt * 4);
  setIndoor(indoorAmt);
  const target = 1 + 0.6 * indoorAmt;
  eye += (target - eye) * Math.min(1, dt * (target > eye ? 0.8 : 2.2));
  renderer.toneMappingExposure = eye;
  fill.intensity = 1.1 * (1 - 0.6 * indoorAmt); // the camera-side fill light doesn't reach in
  if ((coverTimer -= dt) <= 0) { coverTimer = 1; coverScene(scene); } // things added since
  // Which floor: inside a building (under a roof) 1F, 2F...; on top of one, Roof.
  let tag = '';
  if (mode === 'play' && ruins.footprints.some((f) => Math.hypot(p.x - f.x, p.z - f.z) < f.r)) {
    if (inside > 0.5) tag = `${1 + Math.max(0, Math.round((p.y - 0.15) / 3))}F`;
    else if (p.y > 1.2 && ctl.grounded) tag = 'Roof';
  }
  if (tag !== floorShown) { floorShown = tag; floorEl.hidden = !tag; floorEl.textContent = tag; }
}
const floorEl = document.getElementById('floorTag');
let floorShown = '';

const _aimBase = new THREE.Vector3(), _side = new THREE.Vector3(), _up2 = new THREE.Vector3(), UP_V = new THREE.Vector3(0, 1, 0);

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!window.__pause && !paused) tick(dt); // debugging: __pause freezes the game, __game.step() advances it
  requestAnimationFrame(frame);
}

function tick(dt, render = true) {
  if (hero) {
    updateFocus(dt);
    if (mode !== 'play' || !ctl.input.fire) burstShots = 0;
    effects.update(dt, camera);
    ruins?.doors.update(dt);
    gunFx.update(dt, camera, hero.muzzle);
    ripple?.update(dt, camera);
    grenades?.update(dt, camera);
    if (mode === 'play') updatePlay(dt);
    else {
      if (ctxShown) { ctxShown = ''; ctxPromptEl.hidden = true; jumpBtn?.classList.remove('ctx'); }
      // Keep the orbit centred on the body as animations shift it.
      const dx = focus.x - orbit.target.x, dz = focus.z - orbit.target.z;
      orbit.target.x += dx; orbit.target.z += dz;
      camera.position.x += dx; camera.position.z += dz;
      orbit.update();
    }
    hero.update(dt);
    senses(dt);
    if (mode === 'play') placeCamera();
    field.follow(hero.root.position);
    fill.target.position.copy(hero.root.position);
    const h = hero.root.position.y;
    const fy = ctl?.floorY ?? 0; // the blob shadow lies on what's underneath
    blob.position.set(hero.root.position.x, fy + 0.01, hero.root.position.z);
    blob.material.opacity = Math.max(0, 1 - (h - fy) * 0.8);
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
  onOpen: () => {
    document.exitPointerLock?.();
    if (ctl) resetInput();
  },
});

// Handy for debugging from the console.
window.__game = { THREE, scene, camera, renderer, dropFromBag, pickUp, gunTap, get loot() { return loot; }, gunFx, orbit, effects, get grenades() { return grenades; }, get hero() { return hero; }, get ctl() { return ctl; }, gren, grenadeDown, grenadeUp, trajectory, vitals, hurt, blast, toggleHeal, hud, setPeek(v) { peek = v; }, setSight, get sight() { return sight; }, hitMark, get ads() { return ads; }, setMode, previewClip, touch, setPaused, get paused() { return paused; }, composer, step(dt, n = 1) { for (let i = 0; i < n; i++) tick(dt, i === n - 1); }, setLook(y, p) { if (y !== undefined) yaw = y; if (p !== undefined) pitch = p; }, lookBy(dx, dy) { look(dx, dy, 0.006); }, get freeLook() { return freeLook; }, get ruins() { return ruins; }, surfaceUnder, get indoor() { return indoorAmt; } };
