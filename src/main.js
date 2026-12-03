// Step 1: show the Mixamo soldier on an empty field, with its two animations,
// and let you run around in third person.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildRifle } from './player/rifle.js';
import { createField } from './world/field.js';
import { createTouchControls } from './ui/touch.js';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
document.body.classList.toggle('touch', isTouch);
// Phones: cap the pixel ratio so the GPU isn't drawing 3x the pixels.
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = isTouch ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 1500);
// Portrait phones are narrow: widen the view so the whole player fits.
const fitFov = () => { camera.fov = camera.aspect < 1 ? 72 : 55; camera.updateProjectionMatrix(); };
fitFov();
// Open behind the player's back at head height (player faces +Z).
camera.position.set(0.1, 1.8, -1.45);

const field = createField(scene, { mobile: isTouch });

// Soft light from the camera side so the player's front is never in shadow.
const fill = new THREE.DirectionalLight(0xffffff, 1.1);
scene.add(fill, fill.target);

// ---- viewer camera -------------------------------------------------------------
const orbit = new OrbitControls(camera, canvas);
orbit.target.set(0, 1.72, 0);
orbit.enableDamping = true;
orbit.minDistance = 1.2;
orbit.maxDistance = 25;
orbit.maxPolarAngle = Math.PI / 2 - 0.03;

// ---- soldier -----------------------------------------------------------------------
const player = new THREE.Group(); // moves + turns; the model sits inside it
scene.add(player);
let mixer = null;
const actions = {};
let current = null;

function play(name, fade = 0.25) {
  const next = actions[name];
  if (!next || next === current) return;
  next.reset().setEffectiveWeight(1).play();
  if (current) current.crossFadeTo(next, fade, false);
  current = next;
  document.querySelectorAll('[data-anim]').forEach((b) => b.classList.toggle('active', b.dataset.anim === name));
}

new GLTFLoader().load(
  '/models/soldier.glb',
  (gltf) => {
    const model = gltf.scene;
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false; // skinned meshes move outside their bind-pose bounds
        // Mixamo exports darken the textures (0.6 tint) - show them at full colour.
        for (const m of [].concat(o.material)) {
          m.color?.setRGB(1, 1, 1);
          if (m.normalScale) m.normalScale.setScalar(0.7);
          m.roughness = 0.75;
        }
      }
    });
    player.add(model);

    mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      // Keep the hips over the spot (in case "In Place" wasn't ticked).
      for (const t of clip.tracks) {
        if (/Hips\.position$/.test(t.name)) {
          const v = t.values;
          for (let i = 0; i < v.length; i += 3) { v[i] = v[0]; v[i + 2] = v[2]; }
        }
      }
      actions[clip.name] = mixer.clipAction(clip);
    }
    play('idle', 0);
    mixer.update(0);
    attachRifle(model);
    document.getElementById('loading').classList.add('hidden');
    document.getElementById('panel').classList.remove('hidden');
  },
  (e) => {
    if (e.total) document.getElementById('loadPct').textContent = Math.round((e.loaded / e.total) * 100) + '%';
  },
  (err) => {
    document.getElementById('loading').textContent = 'Could not load the soldier: ' + err.message;
  },
);

// Mixamo characters come without a gun. Put the rifle in the right hand,
// pointing at the left hand as posed in the idle animation; it then follows
// the hand through every rifle animation.
function attachRifle(model) {
  const handR = model.getObjectByName('mixamorig1RightHand');
  const handL = model.getObjectByName('mixamorig1LeftHand');
  const fingersR = model.getObjectByName('mixamorig1RightHandMiddle1');
  if (!handR || !handL) return;
  model.updateMatrixWorld(true);
  const pR = handR.getWorldPosition(new THREE.Vector3());
  const pL = handL.getWorldPosition(new THREE.Vector3());
  const grip = fingersR ? pR.clone().lerp(fingersR.getWorldPosition(new THREE.Vector3()), 0.5) : pR.clone();

  const fwd = pL.clone().sub(grip).normalize();
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(fwd, -fwd.y).normalize();
  const side = new THREE.Vector3().crossVectors(up, fwd);
  const qWorld = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, fwd));

  const rifle = buildRifle();
  const handScale = handR.getWorldScale(new THREE.Vector3()).x;
  rifle.scale.setScalar(1 / handScale);
  rifle.quaternion.copy(handR.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(qWorld));
  rifle.position.copy(handR.worldToLocal(grip.clone().addScaledVector(up, -0.03)));
  handR.add(rifle);
}

// ---- UI ------------------------------------------------------------------------------
document.querySelectorAll('[data-anim]').forEach((b) => b.addEventListener('click', () => play(b.dataset.anim)));

let mode = 'viewer';
const keys = new Set();
let yaw = Math.PI; // camera yaw around the player
let pitch = 0.03; // + = looking down

function setMode(m) {
  mode = m;
  document.getElementById('panel').classList.toggle('hidden', m !== 'viewer');
  document.getElementById('playHud').classList.toggle('hidden', m !== 'play');
  orbit.enabled = m === 'viewer';
  if (m === 'play') {
    yaw = player.rotation.y + Math.PI;
    pitch = 0.03;
    if (isTouch) goFullscreen();
    else canvas.requestPointerLock?.();
  } else {
    document.exitPointerLock?.();
    keys.clear();
    touch.reset();
    play('idle');
    orbit.target.set(player.position.x, 1, player.position.z);
  }
}
document.getElementById('playBtn').addEventListener('click', () => setMode('play'));
document.getElementById('backBtn').addEventListener('click', () => setMode('viewer'));
canvas.addEventListener('click', () => {
  if (mode === 'play' && document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
});
document.addEventListener('pointerlockchange', () => {
  document.getElementById('clickToLook').classList.toggle('hidden', mode !== 'play' || document.pointerLockElement === canvas);
});
addEventListener('mousemove', (e) => {
  if (mode !== 'play' || document.pointerLockElement !== canvas) return;
  look(e.movementX, e.movementY, 0.0025);
});
const look = (dx, dy, k) => {
  yaw -= dx * k;
  pitch = THREE.MathUtils.clamp(pitch + dy * k, -0.6, 0.9);
};
const touch = createTouchControls(canvas, {
  onLook: (dx, dy) => look(dx, dy, 0.006),
  enabled: () => mode === 'play',
});

// On phones, play full screen (and landscape where the browser allows it).
async function goFullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch { /* iOS Safari: not supported, the game still works */ }
}

addEventListener('keydown', (e) => keys.add(e.code));
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

// ---- loop ------------------------------------------------------------------------------
const RUN_SPEED = 5.2;
const move = new THREE.Vector3();
const clock = new THREE.Clock();

function updatePlay(dt) {
  // Camera-relative WASD. Camera looks along -(sin yaw, cos yaw) toward the player.
  const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  move.set(0, 0, 0);
  if (keys.has('KeyW') || keys.has('ArrowUp')) move.add(fwd);
  if (keys.has('KeyS') || keys.has('ArrowDown')) move.sub(fwd);
  if (keys.has('KeyD') || keys.has('ArrowRight')) move.add(right);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) move.sub(right);
  let amount = move.lengthSq() > 0 ? 1 : 0;
  const { stick } = touch;
  const stickLen = Math.hypot(stick.x, stick.y);
  if (stickLen > 0.15) {
    move.copy(fwd).multiplyScalar(stick.y).addScaledVector(right, stick.x);
    amount = Math.min(1, stickLen);
  }

  if (amount > 0) {
    move.normalize();
    player.position.addScaledVector(move, RUN_SPEED * amount * dt);
    if (actions.run) actions.run.timeScale = 0.6 + 0.4 * amount;
    const lim = field.size / 2 - 2;
    player.position.x = THREE.MathUtils.clamp(player.position.x, -lim, lim);
    player.position.z = THREE.MathUtils.clamp(player.position.z, -lim, lim);
    // Turn smoothly toward the direction of travel.
    const target = Math.atan2(move.x, move.z);
    let d = target - player.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    player.rotation.y += d * (1 - Math.exp(-12 * dt));
    play('run', 0.2);
  } else {
    play('idle', 0.25);
  }

  // Close over-the-shoulder camera: just behind the head, a little to the
  // left so the player sits slightly right of centre, looking past them.
  const dist = 1.5;
  const look = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  const pivot = player.position.clone().add(new THREE.Vector3(0, 1.68, 0)).addScaledVector(right, -0.12);
  camera.position.copy(pivot).addScaledVector(look, -dist);
  camera.position.y = Math.max(camera.position.y, 0.3);
  camera.lookAt(pivot.addScaledVector(look, 10));
}

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (mixer) mixer.update(dt);
  if (mode === 'play') updatePlay(dt);
  else orbit.update();
  field.follow(player.position);
  fill.position.copy(camera.position).add(new THREE.Vector3(0, 2, 0));
  fill.target.position.copy(player.position);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  fitFov();
  renderer.setSize(innerWidth, innerHeight);
});

// Handy for debugging from the console.
window.__game = { scene, camera, player, play, setMode };
