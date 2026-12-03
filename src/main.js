// The soldier on an empty field: browse every animation in the viewer, or
// tap "Walk around" to control them (keyboard + mouse, or touch on phones).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createField } from './world/field.js';
import { createTouchControls } from './ui/touch.js';
import { Character } from './player/character.js';
import { PlayerController } from './player/controller.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { settings } from './settings.js';
import { createSettingsMenu } from './ui/settingsMenu.js';
import { Effects, unlockAudio } from './fx/explosion.js';
import { Grenades } from './weapons/grenades.js';

const canvas = document.getElementById('game');
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
document.body.classList.toggle('touch', isTouch);
const HIGH = settings.graphics !== 'low';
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
if (HIGH) {
  const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
  ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1, scale: 1 });
  ao.blendIntensity = 0.9;
  composer.addPass(ao);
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
  document.querySelectorAll('#clips button').forEach((b) => b.classList.toggle('active', b.dataset.clip === name));
}

const loader = new GLTFLoader();
const setPct = (e) => {
  if (e.total) document.getElementById('loadPct').textContent = Math.round((e.loaded / e.total) * 100) + '%';
};
const effects = new Effects(scene);
let grenades = null;
let heldGrenade = null;

Promise.all([
  loader.loadAsync(HIGH ? '/models/soldier.glb' : '/models/soldier-lite.glb', setPct),
  // M416 (falls back to the simple box rifle if it can't load).
  loader.loadAsync('/models/m416.glb').then((g) => g.scene.getObjectByName('m416') || g.scene).catch(() => null),
  loader.loadAsync('/models/grenade.glb').then((g) => g.scene.getObjectByName('grenade') || g.scene).catch(() => null),
]).then(([gltf, gun, grenadeModel]) => {
  hero = new Character(gltf, { gun });
  grenades = new Grenades(scene, grenadeModel, effects);
  scene.add(hero.root);
  hero.mixer.update(0);
  hero.getCenter(focus);
  viewerHome();
  ctl = new PlayerController(hero, { bounds: field.size / 2 - 2 });
  // Grenade throw: rifle to the left hand, grenade in the right, let go at the top of the swing.
  ctl.onGrenadeStart = () => hero.rifleTo('left');
  ctl.onGrenadeGrab = () => {
    heldGrenade = grenades.makeMesh();
    hero.holdInRightHand(heldGrenade);
  };
  ctl.onGrenadeRelease = () => {
    if (!heldGrenade) return;
    // Throw where the camera looks, a little upwards for a nice arc.
    const up = THREE.MathUtils.clamp(-pitch + 0.32, -0.25, 1.0);
    const fy = yaw + Math.PI;
    const vel = new THREE.Vector3(Math.sin(fy) * Math.cos(up), Math.sin(up), Math.cos(fy) * Math.cos(up)).multiplyScalar(15);
    grenades.throw(heldGrenade, vel);
    heldGrenade = null;
  };
  ctl.onGrenadeEnd = () => {
    hero.rifleTo('right');
    if (heldGrenade) { heldGrenade.removeFromParent(); heldGrenade = null; }
  };
  buildBrowser();
  document.getElementById('loading').classList.add('hidden');
  document.getElementById('panel').classList.remove('hidden');
}).catch((err) => {
  document.getElementById('loading').textContent = 'Could not load the soldier: ' + err.message;
});

// ---- modes ------------------------------------------------------------------------------
let yaw = Math.PI; // camera yaw: camera looks along (-sin yaw, -cos yaw)
let pitch = 0.03; // + = looking down

function setMode(m) {
  if (!hero) return;
  mode = m;
  document.getElementById('panel').classList.toggle('hidden', m !== 'viewer');
  document.getElementById('playHud').classList.toggle('hidden', m !== 'play');
  orbit.enabled = m === 'viewer';
  if (m === 'play') {
    yaw = hero.root.rotation.y + Math.PI;
    pitch = 0.03;
    ctl.facing = hero.root.rotation.y;
    ctl.busy = null;
    hero.play('idle');
    if (isTouch) goFullscreen();
    else canvas.requestPointerLock?.();
  } else {
    document.exitPointerLock?.();
    keys.clear();
    touch.reset();
    resetInput();
    ctl.cancel();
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
document.getElementById('backBtn').addEventListener('click', () => setMode('viewer'));

for (const ev of ['pointerdown', 'touchstart', 'keydown']) addEventListener(ev, unlockAudio, { capture: true, passive: true });

// ---- input: keyboard + mouse --------------------------------------------------------
const keys = new Set();
const look = (dx, dy, k) => {
  yaw -= dx * k;
  pitch = THREE.MathUtils.clamp(pitch + dy * k, -0.6, 0.9);
};
const press = { Space: 'jump', KeyC: 'crouch', ControlLeft: 'crouch', KeyR: 'reload', KeyG: 'grenade' };
addEventListener('keydown', (e) => {
  if (mode !== 'play' || !ctl) return;
  if (e.code === 'AltLeft' || e.code === 'Space') e.preventDefault();
  if (!keys.has(e.code) && press[e.code]) ctl.input[press[e.code]] = true;
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); resetInput(); });

canvas.addEventListener('mousedown', (e) => {
  if (mode !== 'play' || isTouch) return;
  if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); return; }
  if (e.button === 0) ctl.input.fire = true;
  if (e.button === 2) ctl.input.aim = true;
});
addEventListener('mouseup', (e) => {
  if (!ctl || isTouch) return;
  if (e.button === 0) ctl.input.fire = false;
  if (e.button === 2) ctl.input.aim = false;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('pointerlockchange', () => {
  document.getElementById('clickToLook').classList.toggle('hidden', mode !== 'play' || document.pointerLockElement === canvas);
});
addEventListener('mousemove', (e) => {
  if (mode !== 'play' || document.pointerLockElement !== canvas) return;
  look(e.movementX, e.movementY, 0.0025);
});

// ---- input: touch -------------------------------------------------------------------------
const touch = createTouchControls(canvas, {
  onLook: (dx, dy) => look(dx, dy, ctl?.input.aim ? 0.003 : 0.006),
  enabled: () => mode === 'play',
});
// Action buttons. FIRE is held; AIM toggles; the rest are taps.
for (const btn of document.querySelectorAll('[data-act]')) {
  const act = btn.dataset.act;
  btn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!ctl) return;
    if (act === 'fire') { ctl.input.fire = true; btn.classList.add('on'); }
    else if (act === 'aim') { ctl.input.aim = !ctl.input.aim; btn.classList.toggle('on', ctl.input.aim); }
    else ctl.input[act] = true;
  }, { passive: false });
  const up = (e) => {
    e.preventDefault();
    if (act === 'fire' && ctl) { ctl.input.fire = false; btn.classList.remove('on'); }
  };
  btn.addEventListener('touchend', up);
  btn.addEventListener('touchcancel', up);
}

function resetInput() {
  if (!ctl) return;
  Object.assign(ctl.input, { moveX: 0, moveY: 0, walk: false, sprint: false, aim: false, fire: false });
  document.querySelectorAll('.act.on').forEach((b) => b.classList.remove('on'));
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
let kick = 0;
const stateEl = document.getElementById('state');
const lookDir = new THREE.Vector3();
const right = new THREE.Vector3();
const pivot = new THREE.Vector3();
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
  const inp = ctl.input;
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

  ctl.update(dt, yaw + Math.PI);
  stateEl.textContent = (ctl.busy || ctl.state).replace(/_/g, ' ');
  if (ctl.shotFired) { ctl.shotFired = false; kick = Math.min(kick + 0.012, 0.05); }
  kick *= Math.exp(-14 * dt);

  // Close over-the-shoulder camera; zooms in while aiming.
  const aim = inp.aim ? 1 : 0;
  camera.fov += (baseFov() - aim * 15 - camera.fov) * (1 - Math.exp(-10 * dt));
  camera.updateProjectionMatrix();
  const p = pitch - kick;
  const dist = 1.5 - aim * 0.3;
  lookDir.set(-Math.sin(yaw) * Math.cos(p), -Math.sin(p), -Math.cos(yaw) * Math.cos(p));
  right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  const crouchDrop = ctl.crouched ? 0.45 : 0;
  pivot.copy(focus).y += 1.68 - crouchDrop;
  pivot.addScaledVector(right, -aim * 0.3); // aiming: step a little left so the head clears the crosshair
  camera.position.copy(pivot).addScaledVector(lookDir, -dist);
  camera.position.y = Math.max(camera.position.y, 0.3);
  camera.lookAt(pivot.addScaledVector(lookDir, 10));
  if (effects.shake > 0.01) {
    const k = effects.shake * 0.06;
    camera.rotation.x += (Math.random() - 0.5) * k;
    camera.rotation.y += (Math.random() - 0.5) * k;
  }
}

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (hero) {
    updateFocus(dt);
    effects.update(dt);
    grenades?.update(dt, camera.position);
    if (mode === 'play') updatePlay(dt);
    else {
      // Keep the orbit centred on the body as animations shift it.
      const dx = focus.x - orbit.target.x, dz = focus.z - orbit.target.z;
      orbit.target.x += dx; orbit.target.z += dz;
      camera.position.x += dx; camera.position.z += dz;
      orbit.update();
    }
    hero.update(dt);
    field.follow(hero.root.position);
    fill.target.position.copy(hero.root.position);
    const h = hero.root.position.y;
    blob.position.set(hero.root.position.x, 0.01, hero.root.position.z);
    blob.material.opacity = Math.max(0, 1 - h * 0.8);
  }
  fill.position.copy(camera.position).add(new THREE.Vector3(0, 2, 0));
  if (composer) composer.render();
  else renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  fitFov();
  renderer.setSize(innerWidth, innerHeight);
  composer?.setSize(innerWidth, innerHeight);
});

createSettingsMenu({
  onOpen: () => {
    document.exitPointerLock?.();
    if (ctl) resetInput();
  },
});

// Handy for debugging from the console.
window.__game = { THREE, scene, camera, orbit, effects, get grenades() { return grenades; }, get hero() { return hero; }, get ctl() { return ctl; }, setMode, previewClip };
