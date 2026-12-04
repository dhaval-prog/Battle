// The soldier: model + animation mixer + rifle + muzzle flash, plus the
// procedural touches on top of the Mixamo animations:
//  - upper body turns so the rifle points at the crosshair, head looks there too
//  - left hand stays on the rifle's front grip (two-bone IK)
//  - legs stand less sideways when standing still
//  - breathing, leaning into turns, bouncing hair, rifle recoil
import * as THREE from 'three';
import { buildRifle } from './rifle.js';
import { Wounds } from './wounds.js';
import { attachFitted } from './fitgear.js';
import { createMuzzleFlash } from '../fx/muzzle.js';
import { PRONE_TOSS } from './prone.js';

export const HAIR_COLOUR = 0xbdae8c;

const DEG = Math.PI / 180;
// Barrel direction relative to the body in the firing pose (Mixamo's rifle
// stance has the body turned ~40° right; the gun points just right of ahead).
const RIFLE_YAW = -12 * DEG;
// Front grip on the M416, in gun space (origin at the pistol grip, barrel +Z).
const FRONT_GRIP = new THREE.Vector3(0, 0.045, 0.29);
const PEEK_ANGLE = 0.38; // radians of sideways lean when peeking
const SPINE_SHARE = [['Spine', 0.25], ['Spine1', 0.35], ['Spine2', 0.4]];

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _m1 = new THREE.Matrix4();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Rotate a bone by a world-space rotation q, keeping its children attached.
function rotateWorld(bone, q) {
  bone.parent.getWorldQuaternion(_q2);
  const inv = _q2.clone().invert();
  bone.quaternion.premultiply(inv.multiply(q).multiply(_q2));
  bone.updateMatrixWorld(true);
}
function setWorldQuat(bone, qw) {
  bone.parent.getWorldQuaternion(_q2);
  bone.quaternion.copy(_q2.invert().multiply(qw));
  bone.updateMatrixWorld(true);
}

// Where shots land on the body: bone, weight. A spot is partway from the bone to its child.
const WOUND_SPOTS = [
  ['Spine', 3], ['Spine1', 3], ['Spine2', 3], ['Hips', 1.5],
  ['LeftArm', 1], ['LeftForeArm', 0.7], ['RightArm', 1], ['RightForeArm', 0.7],
  ['LeftUpLeg', 1.6], ['LeftLeg', 1.2], ['RightUpLeg', 1.6], ['RightLeg', 1.2],
];
const LEG_SPOTS = /Leg|Hips/;
// Eye positions behind the red dot / the rear iron sight, in the rifle's frame (metres).
const SIGHT_EYE = new THREE.Vector3(0, 0.183, -0.1);
const IRON_EYE = new THREE.Vector3(0, 0.17, -0.12);
// The 4x scope: its size (share of the 16 cm model) and how far its mount sinks into the rail (m).
const SCOPE4X = { scale: 0.72, sink: 0.003 };
// Helmet in the head bone's frame: size factor on the 30 cm model and offset (metres).
const HELMET = { scale: 1.12, pos: new THREE.Vector3(-0.004, 0.083, -0.012) };
// A removed helmet hangs from the right of the belt, in the hips' frame (metres; +X is the left
// side). helmetPos / helmetQuat: the helmet under the strap, dome outwards, opening against the leg.
const HELMET_HOOK = {
  pos: new THREE.Vector3(-0.128, 0.1, -0.03), // on the belt, against the right hip, just under the vest
  strap: 0.06,
  helmetPos: new THREE.Vector3(-0.017, -0.17, 0), // hangs out past the thigh
  helmetQuat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2),
};
// The second gun (shotgun, 1 m long, its middle at the origin): which way its barrel points
// and where its grip is from the middle (metres, after turning), so it hangs like the rifle.
// In the held frame (grip at the origin, barrel +Z, top +Y, metres): the muzzle, the left hand under
// the fore-end (a little to its left, so the closed fingers wrap its side and clear the barrel), and the eye behind the bead along the top of the receiver.
// One gun place on the back: on the right, straight up, right beside the bag and set into the back.
// Grip position in the upper spine's frame (metres; +X is the left side): the shotgun hangs lower,
// so its muzzle doesn't stand up past the head. With the place taken (the gun of the hands put
// away), the second gun is packed in the bag: hidden, shown only in the bag panel.
// Grip position in the upper spine's frame: just right of the bag (its right edge is 14.5 cm out)
// and flat against the back, the grip pressed into the vest.
const BACK_SLOT = { m416: new THREE.Vector3(-0.215, -0.1, 0.035), shotgun: new THREE.Vector3(-0.2, -0.24, 0.035) };
// The shotgun model is drawn this much smaller than its file: 80 cm long (the file is 1 m).
export const SHOTGUN_SIZE = 0.8;
// Drawing a gun or putting it away: the upper body leans a little towards the right shoulder.
const DRAW_LEAN = 5 * Math.PI / 180;
// The shotgun's pump after each shot (seconds): the kick, then the left hand and the bolt go back
// (the spent shell flies out at the back), then forward again. travel: how far (metres).
// The gun dips and comes back a little with the pull (dip: radians, pull: metres).
// The hand and the fore-end move together (travel); the bolt only as far as the receiver lets it.
// rise: driving the fore-end home lifts the muzzle a little, then it settles back on target.
export const PUMP = { back0: 0.16, back1: 0.4, fwd1: 0.58, travel: 0.085, bolt: 0.07, dip: 0.035, pull: 0.015, rise: 0.03 };
// Loading shells one at a time: the gun rolls onto its side so the loading port under it faces the
// left hand; the hand takes a shell from the belt pouch (upper spine frame, metres, +X left) and
// pushes it into the port (gun frame). push: the point of each shell's cycle where it goes in.
// The shells come from the side saddle on the receiver (SADDLE). From empty, the first one goes in
// through the ejection port on the right with the action open (eject, held frame; portRoll: the
// gun turns the other way, port up).
export const SHELL_LOAD = { roll: 30 * Math.PI / 180, port: new THREE.Vector3(0, 0.055, 0.11), eject: new THREE.Vector3(-0.03, 0.095, 0.13), portRoll: -0.6, push: 0.7 };
// Side saddle: spare shells standing in a row on the left of the receiver (held frame of the
// full-size model: first shell's centre, spacing along the barrel; up to `n`).
const SADDLE = { at: new THREE.Vector3(0.037, 0.088, 0.075), step: 0.0285, n: 6 };
// The shotgun's kick into the right shoulder: spring (stiff, damp), how hard a shot hits it
// (impulse), how far that turns the upper body (yaw), leans it back (lean) and pulls the collarbone
// back (clavicle), all in radians at x = 1; then a quick shake for shakeT seconds.
// delay: the muzzle climbs first, the shoulder takes the push this much later (s).
const KICK = { delay: 0.04, stiff: 380, damp: 13, impulse: 22, yaw: 0.12, lean: 0.06, clavicle: 0.5, shake: 0.05, shakeT: 0.18 };
// The fore-end, in the held frame of the full-size model (metres): its length along the barrel
// (z0..z1), the magazine tube's axis (ax, ay) and radius (tube), and what counts as the fore-end:
// further than r from that axis and below ymax (the barrel is above).
const FORE_END = { z0: 0.25, z1: 0.456, ax: 0.0081, ay: 0.0775, r: 0.01625, ymax: 0.1025, tube: 0.013 };
// Shouldering the shotgun: the butt (held frame, full-size model) goes into the pocket inside the
// right shoulder (from the shoulder joint: forward, in towards the chest, down; metres), and the
// head comes down onto the stock (cheek: radians down, roll: radians towards it).
const SHOULDER = { butt: new THREE.Vector3(0, 0.0125, -0.294), fwd: 0.08, inward: 0.045, down: 0.035, max: 0.22, cheek: 0.16, roll: 0.12 };
// Sprinting with the shotgun: carried diagonally across the chest, muzzle down to the left (radians
// in the held frame: down, across).
const CARRY = { down: 0.75, across: 0.55, roll: 0.35 };
// A gun on the back lags behind the body: a spring per axis (stiff, damp), how far each m/s² of
// the upper back's acceleration tips it (gain, radians), and the most it tips (max).
const SWAY = { stiff: 150, damp: 9, gain: 0.006, max: 0.22 };
// The right index finger comes off the trigger while the action is worked or shells go in.
const TRIGGER_OFF = [-0.55, -0.3, -0.1];
const SHOTGUN = { flip: true, grip: new THREE.Vector3(0, 0.05, 0.2), muzzle: new THREE.Vector3(0, 0.13, 0.7), gripL: new THREE.Vector3(0.017, 0.026, 0.4), eye: new THREE.Vector3(0, 0.175, -0.1) };
for (const k of ['grip', 'muzzle', 'gripL', 'eye']) SHOTGUN[k].multiplyScalar(SHOTGUN_SIZE);
// How far each joint of the left fingers bends round the fore-end (radians, joints 1-3).
const FINGER_CURL = { Index: [0.75, 0.8, 0.5], Middle: [0.85, 0.85, 0.5], Ring: [0.9, 0.85, 0.5], Pinky: [0.95, 0.8, 0.5], Thumb: [0.1, 0.35, 0.3] };
// Bandaging, in the upper spine's frame (metres; +X is the left side).
const BAND = {
  bag: new THREE.Vector3(-0.07, 0.22, -0.14), // right hand over the shoulder, into the top of the bag
  bagPole: new THREE.Vector3(-1, 0.7, 0.2), // elbow up and out
  front: new THREE.Vector3(-0.06, 0.0, 0.3), // roll in front of the chest
  frontPole: new THREE.Vector3(-1, -0.9, -0.2), // elbow down and out
  leftHand: new THREE.Vector3(-0.07, 0.04, 0.33), // left forearm across the chest
  leftPole: new THREE.Vector3(1, -0.8, 0),
  radius: 0.1, // the right wrist circles the forearm this far out
  slingPos: new THREE.Vector3(-0.2, -0.1, -0.13), // grip, right beside the bag (its right edge is 14.5 cm out)
  slingLean: new THREE.Vector3(0, 0, -0.04), // barrel straight up at the sky (world up), tipped a touch off the back
  leftRest: new THREE.Vector3(0.2, -0.33, 0.06), // left hand down by the side while the right one reaches
  leftRestPole: new THREE.Vector3(0.3, 0, -1),
};
// The wrap's radius at the elbow and wrist end (metres).
const WRAP = { rElbow: 0.041, rWrist: 0.034 };
// Bag size on the back, in metres (the model is 31 x 38 x 20 cm and is stretched to fit).
const BAG_SIZE = { width: 0.29, height: 0.38, depth: 0.15 };
// Left shoulder strap of the bag, in the upper spine's frame (metres; the right one is mirrored).
// It runs just outside the body: bag top, over the shoulder, down the chest, under the arm, bag corner.
const STRAP_PATH = [
  [0.085, 0.07, -0.085], [0.095, 0.135, -0.06], [0.1, 0.153, -0.005], [0.102, 0.122, 0.065],
  [0.108, 0.055, 0.118], [0.125, -0.01, 0.16], [0.165, -0.06, 0.085], [0.15, -0.13, -0.03], [0.12, -0.17, -0.08],
];
// A 12 gauge shell (real size): red hull, brass head. Its axis is +Y, the brass at -Y.
function makeShell() {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.0104, 0.0104, 0.055, 12), new THREE.MeshStandardMaterial({ color: 0xa8231c, roughness: 0.55 }));
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.0108, 0.0108, 0.016, 12), new THREE.MeshStandardMaterial({ color: 0xd2a24a, metalness: 0.9, roughness: 0.3 }));
  hull.position.y = 0.008;
  head.position.y = -0.0275;
  g.add(hull, head);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
// A flat band along a curve, facing away from the middle of the chest.
function strapGeometry(curve, width) {
  const n = 48, pos = [], idx = [], uv = [];
  const p = new THREE.Vector3(), t = new THREE.Vector3(), out = new THREE.Vector3(), side = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    curve.getPointAt(i / n, p);
    curve.getTangentAt(i / n, t);
    out.set(p.x * 0.6, p.y + 0.02, p.z - 0.02).normalize();
    out.addScaledVector(t, -out.dot(t)).normalize();
    side.crossVectors(t, out).multiplyScalar(width / 2);
    pos.push(p.x + side.x, p.y + side.y, p.z + side.z, p.x - side.x, p.y - side.y, p.z - side.z);
    // u across the strap, v along it (one texture repeat per strap width).
    const v = (i / n) * curve.getLength() / width;
    uv.push(0, v, 1, v);
    if (i < n) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// Nylon webbing: a fine weave along the strap, darker hemmed edges and a line
// of stitching near each edge (colour map + a matching bump map).
let _webbing = null;
function webbingTextures() {
  if (_webbing) return _webbing;
  const make = (draw) => {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    draw(c.getContext('2d'));
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  const weave = (x, dark, light, edge, stitch) => {
    x.fillStyle = dark; x.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 64; i += 2) { x.fillStyle = (i / 2) % 2 ? light : dark; x.fillRect(4, i, 56, 1); } // weft ribs
    for (let i = 6; i < 58; i += 3) { x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(i, 0, 1, 64); } // warp threads
    x.fillStyle = edge; x.fillRect(0, 0, 4, 64); x.fillRect(60, 0, 4, 64); // hemmed edges
    x.fillStyle = stitch;
    for (let i = 0; i < 64; i += 8) { x.fillRect(7, i + 1, 2, 5); x.fillRect(55, i + 1, 2, 5); } // stitching
  };
  const map = make((x) => weave(x, '#3a3126', '#463b2e', '#2a231b', '#8a7b62'));
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = make((x) => weave(x, '#606060', '#9a9a9a', '#404040', '#c8c8c8'));
  return (_webbing = { map, bump });
}
const _b1 = new THREE.Vector3(), _b2 = new THREE.Vector3(), _b3 = new THREE.Vector3(), _b4 = new THREE.Vector3(), _b5 = new THREE.Vector3();
const _b6 = new THREE.Vector3(), _b7 = new THREE.Vector3(), _b8 = new THREE.Vector3(), _b9 = new THREE.Vector3();
const _upQ = new THREE.Quaternion(), _hipsLegs = new THREE.Quaternion();
const _e1 = new THREE.Euler();

const smooth = (a, b, v) => { const k = THREE.MathUtils.clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const _cl = { up: new THREE.Vector3(), side: new THREE.Vector3(), rail: new THREE.Vector3(), t: new THREE.Vector3(), pole: new THREE.Vector3() };

export class Character {
  // opts.gun: a gun model (barrel +Z, origin at the pistol grip, 'muzzle' child).
  // opts.quality: 'high' adds skin/fabric shading.
  // opts.bag: a bag model worn on the back (front +Z, centred); opts.scope: a
  // red-dot sight for the rifle's top rail (barrel along -X, centred).
  // opts.scope4x: a 4x scope for the same rail (barrel along -X, centred);
  // opts.helmet: worn on the head (front +Z); opts.bandage: the roll used when healing.
  // opts.head: names of the meshes hidden in first person (inside the head);
  // opts.sheen: velvet shine of the clothes on high graphics (0 = the model's own materials);
  constructor(gltf, { gun = null, quality = 'high', bag = null, scope = null, scope4x = null, helmet = null, bandage = null, armour = null, shotgun = null, head = /face|eye|hair|lash/i, sheen = 0.6 } = {}) {
    this.root = new THREE.Group(); // moved/turned by the controller
    this.model = gltf.scene;
    this.root.add(this.model);
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false; // skinned meshes move outside their bind-pose bounds
      for (const m of [].concat(o.material)) m.color?.setRGB(1, 1, 1);
      if (/hair/i.test(o.name)) this._setupHair(o);
      if (head.test(o.name)) (this._headMeshes ??= []).push(o);
    });
    if (quality === 'high') this._setupShading(sheen);

    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    this.clips = {};
    for (const clip of gltf.animations) {
      // Root motion off: keep the hips over the spot horizontally (the game
      // moves the character), but keep their height (crouch, jump, fall).
      for (const t of clip.tracks) {
        if (/Hips\.position$/.test(t.name)) {
          const v = t.values;
          for (let i = 0; i < v.length; i += 3) { v[i] = v[0]; v[i + 2] = v[2]; }
        }
      }
      this.clips[clip.name] = clip;
      this.actions[clip.name] = this.mixer.clipAction(clip);
    }
    this.current = null;
    this.currentName = null;
    this._onFinished = null;
    this.mixer.addEventListener('finished', (e) => {
      if (e.action === this.current && this._onFinished) {
        const cb = this._onFinished;
        this._onFinished = null;
        cb();
      }
    });

    const bone = (n) => this.model.getObjectByName('mixamorig1' + n);
    this.bones = {};
    for (const n of ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftHandMiddle1', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'RightHandMiddle1', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot']) this.bones[n] = bone(n);
    this._restHead = this._restWorldQuat('Head');

    // Wounds (torn cloth and blood) on the body: the biggest skinned mesh that isn't head or hair.
    let body = null;
    this.model.traverse((o) => {
      if (o.isSkinnedMesh && !head.test(o.name) && !/hair/i.test(o.name) && o.material?.map && o.geometry.attributes.uv
        && (!body || o.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = o;
    });
    this._body = body;
    if (body) this.wounds = new Wounds(body, { size: quality === 'high' ? 1024 : 512 });
    this._woundBones = WOUND_SPOTS.map(([n, w]) => [bone(n), bone(n)?.children.find((c) => c.isBone), w]).filter((b) => b[0]);

    // ---- procedural state (set by the controller / game each frame) ----
    this.aimDir = null; // world direction to the crosshair target, or null
    this.aimTarget = { yaw: 0, pitch: 0, ik: 0, head: 0 }; // wanted weights 0..1
    this.aimW = { yaw: 0, pitch: 0, ik: 0, head: 0 }; // smoothed
    this.stanceTarget = 0; // extra yaw of the legs (radians)
    this.hipTwistTarget = 0; // legs turned into a diagonal move (radians, + to the left); the chest turns back
    this.hipTwist = 0;
    this.headTravelTarget = 0; // 1: the head looks the way you go on a diagonal (0 while aiming)
    this.leanTarget = 0; // roll into turns (radians)
    this.peekTarget = 0; // -1..1: lean the upper body left / right round a corner
    this.peek = 0;
    this.breathRate = 0.28; // breaths per second
    this._breath = 0;
    this.recoil = 0;
    this.recoilScale = 1; // less visible kick while looking through the sight
    this._pump = null; // the shotgun's pump in progress
    this.pumpK = 0; // 0..1: how far back the pump is
    this._gripOff = new THREE.Vector3(); // the left hand moves with the pump (gun frame)
    this.shellLoad = null; // set by the controller while loading shells: { phase: 'start' | 'shell' | 'end', p: 0..1 }
    this._roll = 0; // 0..1: the gun rolled onto its side for loading
    this._lo = { pos: new THREE.Vector3(), w: 0 }; // where the left hand goes instead of the fore-end
    this._stow = null; // the gun going from the hands to its place on the back
    this._kick = { x: 0, v: 0, shake: 0, wait: 0 }; // the shotgun's shoulder kick
    this.pocketTarget = 0; // 0..1: the shotgun pulled into the shoulder (set by the controller)
    this._pocket = 0;
    this._pumpRise = 0;
    this._trigOff = 0;
    this.carryTarget = 0; // 1 while sprinting (set by the controller)
    this._carry = 0;
    this._sw = null; // the spring for guns on the back
    // Feet on the ground (set by the controller): ground(x, z, y) gives the floor's height there (the
    // highest no more than a step above y); footIK: standing, walking or running on it; dead: lying.
    this.ground = null;
    this.footIK = false;
    this.dead = false;
    this._footW = 0;
    this._drop = 0; // the hips lowered so the lower foot reaches its ground (metres)
    this._fo = [0, 0]; // each foot's ground, above or below the body's
    this._tilt = 0; // lying dead: the body tilted along the slope or the stairs

    // Upper-body layer: a second mixer that plays a clip on the spine, arms
    // and head only (e.g. reloading), over whatever the legs are doing.
    this.upperMixer = new THREE.AnimationMixer(this.model);
    this._upperClips = {};
    this.upper = null; // { action, bones, w, fade, onDone, ending }

    this.play('idle', { fade: 0 });
    this.mixer.update(0);
    this._attachRifle(gun);
    if (gun && scope) this._attachScope(scope);
    if (gun && scope4x) this._attachScope4x(scope4x);
    if (bag) this._attachBag(bag);
    if (helmet) this._attachHelmet(helmet);
    this._attachArmour(armour);
    this._setupBandage(bandage);
    this.setBackGun(shotgun);
    this._measureThrow();
    // High graphics: sharp textures at glancing angles (cloth, bag, helmet).
    if (quality === 'high') {
      this.root.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of [].concat(o.material)) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (m[k]) m[k].anisotropy = 8;
      });
    }
  }

  // Where the grenade leaves the right hand in the throw, relative to the
  // character (the aiming arc starts here, and so does the real throw).
  // Where the grenade leaves the hand (root space), standing and lying down; and, lying down, how far the
  // rifle points off the way the body faces (the controller turns the body by that much, so the gun
  // points where you look).
  _measureThrow() {
    this._throwStand = new THREE.Vector3(-0.2, 1.75, 0.1);
    this._throwProne = new THREE.Vector3(-0.2, 0.75, 0.4);
    this.proneAimOffset = 0;
    const hand = this.bones.RightHand;
    if (!hand) return;
    const at = (clip, t, out) => {
      const a = this.actions[clip];
      if (!a) return false;
      this.play(clip, { fade: 0, restart: true });
      a.time = t;
      this.mixer.update(0);
      this.root.updateMatrixWorld(true);
      if (out) { const s = 1 / hand.getWorldScale(new THREE.Vector3()).x; this.root.worldToLocal(hand.localToWorld(out.set(0, 0.085 * s, 0.03 * s))); }
      return true;
    };
    at('toss_grenade', 1.82, this._throwStand);
    at('prone_throw_grenade', PRONE_TOSS.release, this._throwProne);
    if (at('prone_idle', 0) && this.rifle) {
      const g = this.barrelDir(new THREE.Vector3());
      this.proneAimOffset = Math.atan2(g.x, g.z) - this.root.rotation.y;
    }
    this.play('idle', { fade: 0, restart: true });
    this.mixer.update(0);
  }
  get throwOrigin() { return this.prone ? this._throwProne : this._throwStand; }

  // World rotation a bone had in the bind (T) pose, from the skin's inverse bind matrices.
  _restWorldQuat(name) {
    let q = null;
    this.model.traverse((o) => {
      if (q || !o.isSkinnedMesh) return;
      const i = o.skeleton.bones.findIndex((b) => b.name === 'mixamorig1' + name || b.name.startsWith('mixamorig1' + name + '_'));
      if (i >= 0) q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(o.skeleton.boneInverses[i].clone().invert()));
    });
    return q || new THREE.Quaternion();
  }

  // ---- looks ---------------------------------------------------------------------------
  _setupHair(o) {
    o.material = o.material.clone();
    o.material.color.set(HAIR_COLOUR);
    // The texture has pink streaks; greyscale it so the colour is even.
    // (In the shader, so it works whatever the texture is: a compressed KTX2 one can't be drawn on a canvas.)
    if (o.material.map) {
      const before = o.material.onBeforeCompile;
      o.material.onBeforeCompile = (sh, r) => {
        before?.call(o.material, sh, r);
        sh.fragmentShader = sh.fragmentShader.replace('diffuseColor *= sampledDiffuseColor;',
          'sampledDiffuseColor.rgb = vec3(dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));\n\tdiffuseColor *= sampledDiffuseColor;');
      };
      o.material.customProgramCacheKey = () => 'grey-hair';
    }
    // Bounce: hair vertices further down from the crown follow a spring that
    // lags behind the head, plus a little wave while running.
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    const u = (this._hairU = {
      uHairOff: { value: new THREE.Vector3() },
      uHairWave: { value: new THREE.Vector3() },
      uHairTime: { value: 0 },
      uHairTop: { value: bb.max.y },
      uHairLen: { value: Math.max(1e-4, (bb.max.y - bb.min.y) * 0.85) },
    });
    this._hairMesh = o;
    this._hair = { p: null, v: new THREE.Vector3(), last: new THREE.Vector3(), wave: 0 };
    const grey = o.material.onBeforeCompile;
    o.material.onBeforeCompile = (sh, r) => {
      grey?.(sh, r);
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'uniform vec3 uHairOff; uniform vec3 uHairWave; uniform float uHairTime, uHairTop, uHairLen;\n' +
        sh.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>
        {
          float hw = clamp((uHairTop - position.y) / uHairLen, 0.0, 1.0);
          hw = hw * hw;
          transformed += uHairOff * hw;
          transformed += uHairWave * hw * sin(uHairTime * 11.0 + hw * 4.0 + position.x * 0.0);
        }`);
    };
  }

  _setupShading(sheen) {
    const toPhysical = (std, props) => {
      const p = new THREE.MeshPhysicalMaterial();
      THREE.MeshStandardMaterial.prototype.copy.call(p, std);
      p.defines = { STANDARD: '', PHYSICAL: '' };
      Object.assign(p, props);
      for (const t of [p.map, p.normalMap, p.roughnessMap]) if (t) t.anisotropy = 8;
      return p;
    };
    let skin = null, eye = null;
    const suits = new Map(); // one per source material (a character can have several)
    this.model.traverse((o) => {
      if (!o.isMesh || /hair|lash/i.test(o.name)) return;
      const std = o.material;
      if (/^face/i.test(o.name) || /face/i.test(o.name) && !/mask/i.test(o.name)) {
        // Skin: soft reddish light bleeding past the shadow edge (light
        // passing through skin), and a faint velvet rim.
        skin ??= toPhysical(std, { sheen: 0.35, sheenRoughness: 0.55, specularIntensity: 0.6 });
        skin.sheenColor?.setRGB(0.9, 0.45, 0.35);
        skin.onBeforeCompile = (sh) => {
          sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>',
            THREE.ShaderChunk.lights_physical_pars_fragment.replace(
              'vec3 irradiance = dotNL * directLight.color;',
              // Diffuse only (the shine keeps the normal falloff, or it blows up past the edge).
              'vec3 irradiance = dotNL * directLight.color;\n\tvec3 skinWrap = vec3(0.42, 0.2, 0.15);\n\treflectedLight.directDiffuse += (saturate((vec3(dot(geometryNormal, directLight.direction)) + skinWrap) / (1.0 + skinWrap)) * directLight.color - irradiance) * BRDF_Lambert(material.diffuseColor);'));
        };
        o.material = skin;
      } else if (/eye/i.test(o.name)) {
        eye ??= toPhysical(std, { clearcoat: 1, clearcoatRoughness: 0.04 });
        o.material = eye;
      } else {
        // Suit fabric: soft sheen at grazing angles, crisper surface detail.
        if (!sheen) return; // keep the model's own material
        let suit = suits.get(std);
        if (!suit) {
          suit = toPhysical(std, { sheen, sheenRoughness: 0.7 });
          suit.sheenColor?.setRGB(0.4, 0.36, 0.34);
          suit.normalScale?.set(1.4, 1.4);
          suits.set(std, suit);
        }
        o.material = suit;
      }
    });
  }

  // Visual centre of the body (upper spine). The rifle stance shifts and turns
  // the body away from the root, so cameras frame this instead of the root.
  getCenter(target) {
    this.chest ??= this.bones.Spine2 || this.root;
    return this.chest.getWorldPosition(target);
  }

  has(name) {
    return !!this.actions[name];
  }

  // opts: fade (s), once (bool), timeScale, onDone (once only), restart
  play(name, opts = {}) {
    const next = this.actions[name];
    if (!next) return false;
    const { fade = 0.2, once = false, timeScale = 1, onDone = null, restart = false, reverse = false } = opts;
    next.timeScale = reverse ? -Math.abs(timeScale) : timeScale;
    if (next === this.current && !restart) return true;
    next.reset();
    if (reverse) next.time = next.getClip().duration; // backwards, from the end
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.setEffectiveWeight(1).play();
    if (this.current && this.current !== next && fade > 0) this.current.crossFadeTo(next, fade, false);
    else if (this.current && this.current !== next) this.current.stop();
    this.current = next;
    this.currentName = name;
    this._onFinished = once ? onDone : null;
    return true;
  }

  // The clip with only its upper-body rotation tracks, and the bones they move.
  _upperClip(name) {
    if (this._upperClips[name]) return this._upperClips[name];
    const src = this.clips[name];
    if (!src) return null;
    const tracks = src.tracks.filter((t) => /(Spine|Neck|Head|Shoulder|Arm|Hand)[^.]*\.quaternion$/.test(t.name));
    const bones = tracks.map((t) => this.model.getObjectByName(t.name.split('.')[0])).filter(Boolean);
    // The hips track is played too, only to keep the torso at the clip's own
    // angle whatever the legs' hips are doing (see _updateUpper).
    const hipsTrack = src.tracks.find((t) => /Hips\.quaternion$/.test(t.name));
    const clip = new THREE.AnimationClip(name + '_upper', src.duration, hipsTrack ? [...tracks, hipsTrack] : tracks);
    return (this._upperClips[name] = { clip, bones, saved: bones.map(() => new THREE.Quaternion()) });
  }

  // Play a clip on the upper body only. onDone runs as it starts to blend out.
  playUpper(name, { timeScale = 1, fade = 0.25, onDone = null } = {}) {
    const u = this._upperClip(name);
    if (!u) return false;
    if (this.upper && this.upper.action.getClip() !== u.clip) this.upper.action.stop();
    const action = this.upperMixer.clipAction(u.clip);
    action.reset();
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.timeScale = timeScale;
    action.play();
    this.upper = { action, ...u, w: this.upper?.w ?? 0, fade, onDone, ending: false };
    return true;
  }

  stopUpper() {
    if (this.upper) this.upper.ending = true;
  }

  _updateUpper(dt) {
    const u = this.upper;
    if (!u) return;
    const a = u.action;
    const left = (a.getClip().duration - a.time) / Math.max(1e-3, a.timeScale);
    if (!u.ending && left <= u.fade) {
      u.ending = true;
      const cb = u.onDone;
      u.onDone = null;
      cb?.();
    }
    u.w = THREE.MathUtils.clamp(u.w + (u.ending ? -dt : dt) / u.fade, 0, 1);
    for (let i = 0; i < u.bones.length; i++) u.saved[i].copy(u.bones[i].quaternion);
    const hips = this.bones.Hips, spine = this.bones.Spine;
    _hipsLegs.copy(hips.quaternion);
    this.upperMixer.update(dt);
    if (spine) {
      // spine = legsHips⁻¹ · clipHips · clipSpine: same torso angle as in the clip.
      spine.quaternion.premultiply(hips.quaternion).premultiply(_upQ.copy(_hipsLegs).invert());
    }
    hips.quaternion.copy(_hipsLegs);
    for (let i = 0; i < u.bones.length; i++) {
      const q = u.bones[i].quaternion;
      _upQ.copy(q);
      q.copy(u.saved[i]).slerp(_upQ, u.w);
    }
    if (u.ending && u.w <= 0) {
      a.stop();
      this.upper = null;
    }
  }

  // ---- per frame -------------------------------------------------------------------------
  update(dt) {
    this.mixer.update(dt);
    this._updateUpper(dt);
    const w = this.aimW, t = this.aimTarget;
    for (const k in w) w[k] = damp(w[k], t[k], 8, dt);

    // Legs: stand less sideways when still; lean into turns.
    this.hipTwist = damp(this.hipTwist, this.hipTwistTarget, 9, dt);
    this.model.rotation.y = damp(this.model.rotation.y - this.hipTwist, this.stanceTarget, 5, dt) + this.hipTwist;
    this.model.rotation.z = damp(this.model.rotation.z, this.leanTarget, 6, dt);

    // Breathing: chest rises and falls a little.
    this._breath += dt * this.breathRate * Math.PI * 2;
    const b = Math.sin(this._breath) * (0.012 + 0.02 * Math.min(1, (this.breathRate - 0.28) * 2));
    if (this.bones.Spine1) this.bones.Spine1.rotateX(-b * 0.5);
    if (this.bones.Spine2) this.bones.Spine2.rotateX(-b);

    this.model.updateMatrixWorld(true);
    this._updateFeet(dt);
    // The gun trails a fast turn a little and settles (the head looks straight where you look).
    if (this.aimDir) {
      if (!this._aimS) this._aimS = this.aimDir.clone();
      else this._aimS.lerp(this.aimDir, 1 - Math.exp(-(this.aimLag ?? 20) * dt)).normalize();
    } else this._aimS = null;
    if (this.aimDir && this.rifleHand === 'right') {
      this._aimUpperBody(this._aimS, w.yaw, w.pitch);
      this._lookHead(this.aimDir, w.head);
    }
    this._updateHitKick(dt);
    // Moving forward at an angle the hips turn into it: the spine turns 85% of it back, so the chest
    // and the gun stay on the crosshair (less as the aim's own yaw takes over), and the head looks
    // the way you go.
    if (Math.abs(this.hipTwist) > 1e-3) {
      const back = -this.hipTwist * 0.85 * (1 - w.yaw);
      for (const [n, share] of SPINE_SHARE) if (this.bones[n]) rotateWorld(this.bones[n], _q1.setFromAxisAngle(UP, back * share));
      this.model.updateMatrixWorld(true);
    }
    // ...and the head looks the way you are going (not while aiming or shooting): turned the rest of
    // the way from wherever the aim left it, by the neck and the head.
    this._headTravel = damp(this._headTravel ?? 0, this.headTravelTarget ?? 0, 8, dt);
    if (this._headTravel > 0.01 && Math.abs(this.hipTwist) > 1e-3 && this.bones.Head) {
      this.bones.Head.getWorldQuaternion(_q1).multiply(_q2.copy(this._restHead).invert());
      const f = _v3.set(0, 0, 1).applyQuaternion(_q1);
      const dy = THREE.MathUtils.clamp(wrap(this.root.rotation.y + this.hipTwist - Math.atan2(f.x, f.z)), -0.9, 0.9) * this._headTravel;
      for (const [n, share] of [['Neck', 0.4], ['Head', 0.6]]) if (this.bones[n]) rotateWorld(this.bones[n], _q1.setFromAxisAngle(UP, dy * share));
      this.model.updateMatrixWorld(true);
    }
    // Peek: tilt the spine sideways about the way the body faces.
    this.peek = damp(this.peek, this.peekTarget, 10, dt);
    if (Math.abs(this.peek) > 1e-3) {
      const ry = this.root.rotation.y;
      _v4.set(Math.sin(ry), 0, Math.cos(ry));
      for (const [n, share] of SPINE_SHARE) if (this.bones[n]) rotateWorld(this.bones[n], _q1.setFromAxisAngle(_v4, this.peek * PEEK_ANGLE * share));
    }
    this._updateKick(dt);
    this._updatePump(dt);
    this._applyRecoil(dt);
    this._shoulderGun(dt);
    this._updateShellLoad(dt);
    if (w.ik > 0.01 && this.rifleHand === 'right') { this._leftHandIK(w.ik); this._curlLeft(w.ik); }
    this._triggerFinger(dt);
    this._updateBandage(dt);
    this._updateHelmet(dt);
    this._updateSway(dt);
    this._updateHolster(dt);
    this._updateHair(dt);
    this._updateClimb(dt);

    if (this.flashTime > 0) {
      this.flashTime -= dt;
      this.flash.group.visible = this.flashTime > 0;
      this.flashLight.intensity = this.flash.group.visible ? this._flashI ?? 8 : 0;
    }
  }

  // Current barrel direction (world): the bore runs along the rifle's +Z.
  // (Not grip -> muzzle: the muzzle sits above the grip, which would aim
  // the rifle about 10° low.)
  barrelDir(target = new THREE.Vector3()) {
    return target.set(0, 0, 1).transformDirection(this.rifle.matrixWorld);
  }

  // Turn the spine so the barrel points along `dir` (yaw first, then pitch).
  _aimUpperBody(dir, wYaw, wPitch) {
    if (wYaw > 0.001) {
      const g = this.barrelDir(_v3);
      const dy = wrap(Math.atan2(dir.x, dir.z) - Math.atan2(g.x, g.z)) * wYaw;
      for (const [n, share] of SPINE_SHARE) rotateWorld(this.bones[n], _q1.setFromAxisAngle(UP, dy * share));
    }
    if (wPitch > 0.001) {
      const g = this.barrelDir(_v3);
      const dp = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) - Math.asin(THREE.MathUtils.clamp(g.y, -1, 1)), -1.2, 1.2) * wPitch;
      const axis = _v4.crossVectors(g, UP).normalize(); // + angle raises the barrel
      for (const [n, share] of SPINE_SHARE) rotateWorld(this.bones[n], _q1.setFromAxisAngle(axis, dp * share));
    }
  }

  // Head (and neck) turn the rest of the way towards where we aim.
  _lookHead(dir, wHead) {
    if (wHead < 0.01 || !this.bones.Head) return;
    const h = this.bones.Head;
    h.getWorldQuaternion(_q1).multiply(_q2.copy(this._restHead).invert());
    const f = _v3.set(0, 0, 1).applyQuaternion(_q1);
    const dy = THREE.MathUtils.clamp(wrap(Math.atan2(dir.x, dir.z) - Math.atan2(f.x, f.z)), -0.7, 0.7) * wHead;
    const dp = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) - Math.asin(THREE.MathUtils.clamp(f.y, -1, 1)), -0.5, 0.5) * wHead * 0.6;
    rotateWorld(this.bones.Neck, _q1.setFromAxisAngle(UP, dy * 0.4));
    rotateWorld(h, _q1.setFromAxisAngle(UP, dy * 0.6));
    const axis = _v4.set(f.x, 0, f.z).normalize().cross(UP).normalize();
    rotateWorld(h, _q1.setFromAxisAngle(axis, dp));
  }

  // Kick the rifle back and up after a shot, springing back quickly.
  _applyRecoil(dt) {
    this._carry = damp(this._carry, this.rifle.userData.gun === 'shotgun' && this.rifleHand === 'right' ? this.carryTarget : 0, 8, dt);
    if (!this._rifleHome || this.rifleHand !== 'right') return;
    this.recoil *= Math.exp(-16 * dt);
    const r = this.recoil * this.recoilScale;
    const s = this.rifle.scale.x;
    const home = this._rifleHome;
    this.rifle.position.copy(home.pos).addScaledVector(_v1.set(0, 0, -1).applyQuaternion(home.quat), 0.035 * r * s);
    // Working the pump: the gun comes back towards the body and dips a little with the pull.
    if (this.pumpK > 1e-3) this.rifle.position.addScaledVector(_v1.set(0, 0, -1).applyQuaternion(home.quat), PUMP.pull * this.pumpK * s);
    this.rifle.quaternion.copy(home.quat).multiply(_q1.setFromAxisAngle(_v1.set(1, 0, 0), -0.07 * r + PUMP.dip * this.pumpK - PUMP.rise * this._pumpRise));
    // Sprinting: the shotgun across the chest, muzzle down to the left.
    if (this._carry > 1e-3) this.rifle.quaternion.multiply(_q1.setFromEuler(_e1.set(CARRY.down * this._carry, CARRY.across * this._carry, CARRY.roll * this._carry, 'YXZ')));
    // Loading shells: rolled onto its side about the barrel, the port turned towards the left hand.
    if (this._roll > 1e-3) this.rifle.quaternion.multiply(_q1.setFromAxisAngle(_v1.set(0, 0, 1), this._roll * SHELL_LOAD.roll));
    this.rifle.updateMatrixWorld(true);
  }

  // Two-bone IK: put the left palm on the rifle's front grip.
  _leftHandIK(weight) {
    const { LeftArm: A, LeftForeArm: B, LeftHand: C } = this.bones;
    if (!A || !B || !C || !this._leftGrip) return;
    // Where the hand should be, and how it should be turned (fixed relative to the rifle).
    const rq = this.rifle.getWorldQuaternion(new THREE.Quaternion());
    const wantQ = rq.multiply(this._leftGrip.rel);
    const grip = this.rifle.localToWorld(_v1.copy(this._leftGrip.point).add(this._gripOff));
    if (this._lo.w > 1e-3) grip.lerp(this._lo.pos, this._lo.w); // off the fore-end (loading shells)
    const palm = _v2.copy(this._leftGrip.palm).applyQuaternion(wantQ);
    const curC = C.getWorldPosition(new THREE.Vector3());
    const target = grip.sub(palm).lerp(curC, 1 - weight);

    const a = A.getWorldPosition(new THREE.Vector3());
    const bp = B.getWorldPosition(new THREE.Vector3());
    const c = curC;
    const lab = a.distanceTo(bp), lcb = bp.distanceTo(c);
    const lat = THREE.MathUtils.clamp(a.distanceTo(target), 0.01, lab + lcb - 0.002);
    const ac = _v3.subVectors(c, a).normalize();
    const ab = _v4.subVectors(bp, a).normalize();
    const ba = new THREE.Vector3().subVectors(a, bp).normalize();
    const bc = new THREE.Vector3().subVectors(c, bp).normalize();
    const acab0 = Math.acos(THREE.MathUtils.clamp(ac.dot(ab), -1, 1));
    const babc0 = Math.acos(THREE.MathUtils.clamp(ba.dot(bc), -1, 1));
    const acab1 = Math.acos(THREE.MathUtils.clamp((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat), -1, 1));
    const babc1 = Math.acos(THREE.MathUtils.clamp((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb), -1, 1));
    const axis0 = new THREE.Vector3().crossVectors(ac, ab);
    if (axis0.lengthSq() < 1e-8) return;
    axis0.normalize();
    const handQ = C.getWorldQuaternion(new THREE.Quaternion());
    rotateWorld(A, _q1.setFromAxisAngle(axis0, acab1 - acab0));
    rotateWorld(B, _q1.setFromAxisAngle(axis0, babc1 - babc0));
    // Swing the whole arm so the wrist lands on the target.
    A.getWorldPosition(a);
    C.getWorldPosition(c);
    const from = _v3.subVectors(c, a).normalize();
    const to = _v4.subVectors(target, a).normalize();
    rotateWorld(A, _q1.setFromUnitVectors(from, to));
    // Hand: turned to grip the rifle (blended with the animation's own turn).
    setWorldQuat(C, handQ.slerp(wantQ, weight));
  }

  // The shotgun into the shoulder: the right arm (IK) moves the hand so the butt sits in the
  // pocket inside the shoulder, keeping the hand's turn (so the gun still points the same way);
  // the head comes down onto the stock.
  _shoulderGun(dt) {
    const want = this.rifle.userData.gun === 'shotgun' && this.rifleHand === 'right' && !this.shellLoad ? this.pocketTarget : 0;
    this._pocket = damp(this._pocket, want, 10, dt);
    const w = this._pocket * this.aimW.ik;
    if (w < 0.01 || !this.bones.RightArm) return;
    const spine = this.bones.Spine2, R = this.bones.RightArm, hand = this.bones.RightHand;
    spine.updateMatrixWorld(true);
    const fwd = _b1.set(0, 0, 1).transformDirection(spine.matrixWorld);
    const left = _b2.set(1, 0, 0).transformDirection(spine.matrixWorld);
    const pocket = R.getWorldPosition(_b3).addScaledVector(fwd, SHOULDER.fwd).addScaledVector(left, SHOULDER.inward);
    pocket.y -= SHOULDER.down;
    const butt = this.rifle.localToWorld(_b4.copy(SHOULDER.butt).multiplyScalar(SHOTGUN_SIZE));
    const delta = pocket.sub(butt);
    if (delta.length() > SHOULDER.max) delta.setLength(SHOULDER.max);
    const handQ = hand.getWorldQuaternion(_q3.clone());
    const target = hand.getWorldPosition(_b5).addScaledVector(delta, w);
    const right = _b6.copy(left).negate();
    const pole = _b7.copy(right).add(_b8.set(0, -0.9, 0)).addScaledVector(fwd, -0.3).normalize(); // elbow out and down
    this._armIK(R, this.bones.RightForeArm, hand, target, pole, 1);
    setWorldQuat(hand, handQ);
    this.rifle.updateMatrixWorld(true);
    // Cheek on the stock.
    const head = this.bones.Head;
    if (head) {
      rotateWorld(head, _q1.setFromAxisAngle(left, SHOULDER.cheek * w)); // chin down
      rotateWorld(head, _q1.setFromAxisAngle(fwd, SHOULDER.roll * w)); // tilted onto the stock (right)
    }
  }
  // The right index finger off the trigger while working the pump or loading shells.
  _triggerFinger(dt) {
    const off = this.rifle.userData.gun === 'shotgun' && this.rifleHand === 'right' && (this._pump || this.shellLoad) ? 1 : 0;
    this._trigOff = damp(this._trigOff, off, 16, dt);
    if (!this._indexR) {
      this._indexR = [];
      const pre = this.handR?.name.replace(/RightHand$/, '') ?? '';
      for (let i = 1; i <= 3; i++) { const b = this.handR?.getObjectByName(`${pre}RightHandIndex${i}`); if (b) this._indexR.push({ b, a: TRIGGER_OFF[i - 1], base: b.quaternion.clone(), set: new THREE.Quaternion() }); }
    }
    for (const f of this._indexR) {
      if (!f.b.quaternion.equals(f.set)) f.base.copy(f.b.quaternion);
      f.b.quaternion.copy(f.base).multiply(_q1.setFromAxisAngle(_v1.set(1, 0, 0), f.a * this._trigOff));
      f.set.copy(f.b.quaternion);
    }
  }

  // The left fingers close round the fore-end (the clips hold that hand open, which on a gun reads
  // as a hand floating beside it). Each joint bends about its own X axis; the thumb less.
  _curlLeft(w) {
    if (!this._fingersL) {
      this._fingersL = [];
      for (const f of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) for (let i = 1; i <= 3; i++) {
        const b = this.handL?.getObjectByName(`${this.handL.name.replace(/LeftHand$/, '')}LeftHand${f}${i}`);
        if (b) this._fingersL.push({ b, a: FINGER_CURL[f][i - 1], base: b.quaternion.clone(), set: new THREE.Quaternion() });
      }
    }
    const k = w * (1 - 0.6 * this._lo.w); // looser while fetching a shell
    for (const f of this._fingersL) {
      // A clip without finger keys leaves last frame's bend in place: bend from the clip's pose.
      if (!f.b.quaternion.equals(f.set)) f.base.copy(f.b.quaternion);
      f.b.quaternion.copy(f.base).multiply(_q1.setFromAxisAngle(_v1.set(1, 0, 0), f.a * k));
      f.set.copy(f.b.quaternion);
    }
    if (this._fingersL.length) this.handL.updateMatrixWorld(true);
  }

  _updateHair(dt) {
    const u = this._hairU;
    if (!u || !this.bones.Head || dt <= 0) return;
    const h = this._hair;
    const head = this.bones.Head.getWorldPosition(_v1);
    if (!h.p) { h.p = head.clone(); h.last.copy(head); }
    const headVel = _v2.subVectors(head, h.last).divideScalar(dt);
    h.last.copy(head);
    // Damped spring towards the head, relative to the head's own motion.
    const k = 170, c = 7;
    const acc = _v3.subVectors(head, h.p).multiplyScalar(k).addScaledVector(_v4.subVectors(h.v, headVel), -c);
    h.v.addScaledVector(acc, dt);
    h.p.addScaledVector(h.v, dt);
    const off = _v3.subVectors(h.p, head);
    const speed = Math.hypot(headVel.x, headVel.z);
    off.addScaledVector(headVel, -0.004); // a little swept back when running
    if (off.length() > 0.05) { off.setLength(0.05); h.p.copy(head).add(off); }
    // Into the mesh's own space (includes its scale).
    const m = this._hairMesh.matrixWorld;
    const inv = this._invM ??= new THREE.Matrix3();
    inv.setFromMatrix4(m).invert();
    u.uHairOff.value.copy(off).applyMatrix3(inv);
    h.wave = damp(h.wave, Math.min(1, speed / 5), 4, dt);
    const side = _v4.set(1, 0, 0).applyQuaternion(this.root.quaternion).multiplyScalar(0.008 * h.wave);
    u.uHairWave.value.copy(side).applyMatrix3(inv);
    u.uHairTime.value += dt * (0.6 + h.wave * 0.6);
  }

  // While throwing a grenade the left hand holds the rifle and the right hand
  // throws. 'left' keeps the rifle where it is in the world, now on the left hand.
  rifleTo(hand) {
    if (!this.handR || hand === this.rifleHand) return;
    this.rifleHand = hand;
    if (hand === 'left') {
      this.model.updateMatrixWorld(true);
      this.handL.attach(this.rifle);
    } else {
      this.handR.add(this.rifle);
      this.rifle.position.copy(this._rifleHome.pos);
      this.rifle.quaternion.copy(this._rifleHome.quat);
      this.rifle.scale.setScalar(1 / this.handR.getWorldScale(new THREE.Vector3()).x);
    }
  }

  // Put an object (grenade) in the right palm.
  holdInRightHand(obj) {
    if (!this.handR) return;
    const s = 1 / this.handR.getWorldScale(new THREE.Vector3()).x;
    obj.scale.setScalar(s);
    obj.position.set(0, 0.085 * s, 0.03 * s);
    obj.rotation.set(0, 0, 0);
    this.handR.add(obj);
  }

  muzzleFlash() {
    const sg = this.rifle.userData.gun === 'shotgun';
    this.flashTime = sg ? 0.06 : 0.045;
    this.flash.fire({ wide: sg });
    this._flashI = sg ? 16 : 8;
    this.recoil = Math.min(1.4, this.recoil + 1);
    // A 12 gauge punches the right shoulder back; it springs forward again with a shake.
    if (this.rifle.userData.gun === 'shotgun') this._kick.wait = KICK.delay;
  }

  // The shoulder kick: a damped spring (x: 0 at rest, about 1 at the peak) turning the upper body so
  // the right shoulder goes back, leaning it back a little, and a short shake on top.
  _updateKick(dt) {
    const k = this._kick;
    if (k.wait > 0 && (k.wait -= dt) <= 0) { k.v += KICK.impulse; k.shake = KICK.shakeT; }
    if (Math.abs(k.x) < 1e-4 && Math.abs(k.v) < 1e-3 && k.shake <= 0) { k.x = k.v = 0; return; }
    k.v += (-KICK.stiff * k.x - KICK.damp * k.v) * dt;
    k.x += k.v * dt;
    k.shake = Math.max(0, k.shake - dt);
    const j = (k.shake / KICK.shakeT) ** 2 * KICK.shake;
    const yaw = -(k.x * KICK.yaw + (Math.random() - 0.5) * j);
    const back = k.x * KICK.lean + (Math.random() - 0.5) * j * 0.6;
    const ry = this.root.rotation.y;
    const fwd = _v4.set(Math.sin(ry), 0, Math.cos(ry));
    const side = _v3.crossVectors(fwd, UP).normalize(); // the body's right
    for (const [n, share] of SPINE_SHARE) {
      if (!this.bones[n]) continue;
      rotateWorld(this.bones[n], _q1.setFromAxisAngle(UP, yaw * share));
      rotateWorld(this.bones[n], _q1.setFromAxisAngle(side, back * share));
    }
    const sh = this.bones.RightShoulder;
    if (sh) rotateWorld(sh, _q1.setFromAxisAngle(UP, yaw * KICK.clavicle));
  }

  // Mixamo characters come without a gun. Put the rifle in the right hand,
  // pointing straight ahead (slightly right) in the firing pose; it then
  // follows the hand through every rifle animation, and the left hand is
  // placed on its front grip by IK.
  // Looking through the sight: the eye sits behind the sight on its line
  // (rifle space, metres). Without the red dot, the rifle's own rear sight.
  sightEye(out) { return this.rifle.localToWorld(out.copy(this.rifle.userData.eye ?? this._sightEye ?? IRON_EYE)); }
  // Which sight is on the rail: 'red' (red dot) or '4x'. Returns the one in use.
  setSight(name) {
    if (name === '4x' && !this.scope4x) name = 'red';
    this.sight = name;
    if (this.scope) this.scope.visible = name === 'red';
    if (this.scope4x) this.scope4x.visible = name === '4x';
    this._sightEye = name === '4x' ? this._scope4xEye : this.scope ? SIGHT_EYE : null;
    return name;
  }
  // Looking down the 4x scope, the view is the scope picture: hide the rifle.
  hideRifle(on) { this.rifle.visible = !on && !this.rifleGone; }
  // Where the rifle points (world direction).
  sightDir(out) { return out.set(0, 0, 1).transformDirection(this.rifle.matrixWorld); }
  // Hide the head (face, eyes, hair) while the camera is inside it.
  // Body armour, fitted and rigged to the body ahead of time (armour.glb): level 1 the vest,
  // level 2 the vest and gloves.
  _attachArmour(armour) {
    this.armourLevel = 0;
    const body = this._body;
    if (body && armour) {
      try {
        const a = attachFitted(body, armour);
        this.vest = a.vest;
        this.gloves = a.gloves;
        // The bag sits on the vest's back (and back on the body without it).
        if (this.vest && this._bagModel) this._bagVest = { z0: this._bagModel.position.z, off: a.backOffset * body.getWorldScale(_v1).x };
      } catch (e) {
        console.warn('armour failed', e);
      }
    }
    this.setArmourLevel(this.vest ? 1 : 0);
  }

  // 0: none; 1: vest only; 2: vest and combat gloves. Returns the level worn.
  setArmourLevel(level) {
    if (!this.vest) return (this.armourLevel = 0);
    this.armourLevel = level <= 0 ? 0 : level >= 2 && this.gloves?.length ? 2 : 1;
    this.vest.visible = this.armourLevel > 0;
    for (const g of this.gloves ?? []) g.visible = this.armourLevel === 2;
    this._bagOnVest(this.armourLevel > 0 ? 1 : 0);
    return this.armourLevel;
  }
  // The bag moves back by the vest's thickness when it is worn (k 0..1).
  _bagOnVest(k) {
    if (this._bagVest) this._bagModel.position.z = this._bagVest.z0 - this._bagVest.off * k;
  }

  // A random spot on the body (world), weighted; lowDown favours the legs (grenade fragments).
  _woundSpot(out, lowDown = false) {
    const list = this._woundBones;
    const wt = ([b, , w]) => w * (lowDown && LEG_SPOTS.test(b.name) ? 3 : 1);
    let r = Math.random() * list.reduce((s, x) => s + wt(x), 0);
    let pick = list[0];
    for (const x of list) if ((r -= wt(x)) <= 0) { pick = x; break; }
    const [b, child] = pick;
    b.getWorldPosition(out);
    if (child) out.lerp(child.getWorldPosition(_v4), 0.25 + Math.random() * 0.5);
    return out;
  }

  // Hit by something from `from` (world): torn cloth and blood where it lands. kind 'bullet':
  // one wound; 'blast': `count` fragment wounds on the side facing it.
  // Only spots that can be seen count (not under the vest or the bag): a few tries each.
  // A bullet goes through: an exit wound on the far side too (on the back, for a shot from in
  // front), so blood shows from behind as well as from the front.
  wound(from, { kind = 'bullet', count = 1 } = {}) {
    if (!this.wounds || !this._woundBones.length) return;
    this.wounds.begin();
    const ok = this._coverTest();
    const type = kind === 'blast' ? 'shrapnel' : 'bullet';
    for (let i = 0; i < count; i++) {
      for (let tries = 0; tries < 8; tries++) {
        const to = this._woundSpot(_v3, kind === 'blast');
        const at = this.wounds.hit(from, to, { kind: type, ok });
        if (!at) continue;
        if (kind === 'bullet') {
          // Out through the far side: the first spot met coming back along the same line
          // (through the whole body, else just through the limb it went in).
          const d = _v4.subVectors(to, from).normalize();
          for (const depth of [0.9, 0.3, 0.18, 0.11]) {
            const back = d.clone().multiplyScalar(depth).add(at);
            if (this.wounds.hit(back, at.clone().addScaledVector(d, 0.03), { kind: 'bullet', ok })) break;
          }
        }
        break;
      }
    }
    this.wounds.end();
  }

  // Whether a body point (world) shows: not within a few cm of the worn vest, nor inside the bag.
  _coverTest() {
    const cell = 0.025; // a body point within 2.5-5 cm of the vest is under it
    const key = (x, y, z) => ((Math.floor(x / cell) + 512) * 1024 + Math.floor(y / cell) + 512) * 1024 + Math.floor(z / cell) + 512;
    const vestCells = new Set();
    const vest = this.vest?.visible ? this.vest : null;
    if (vest) {
      vest.updateMatrixWorld(true);
      const v = new THREE.Vector3(), n = vest.geometry.attributes.position.count;
      for (let i = 0; i < n; i += 3) {
        vest.getVertexPosition(i, v);
        v.applyMatrix4(vest.matrixWorld);
        vestCells.add(key(v.x, v.y, v.z));
      }
    }
    let bagBox = null, bagInv = null;
    if (this.bag?.visible) {
      this.bag.updateMatrixWorld(true);
      bagInv = this.bag.matrixWorld.clone().invert();
      bagBox = new THREE.Box3();
      this.bag.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); bagBox.union(o.geometry.boundingBox.clone().applyMatrix4(_m1.copy(bagInv).multiply(o.matrixWorld))); } });
      bagBox.expandByScalar(bagBox.getSize(new THREE.Vector3()).length() * 0.03);
    }
    const p = new THREE.Vector3();
    return (x, y, z) => {
      if (vestCells.size) {
        const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
          if (!vestCells.has(((cx + a + 512) * 1024 + cy + b + 512) * 1024 + cz + c + 512)) continue;
          return false;
        }
      }
      if (bagBox && bagBox.containsPoint(p.set(x, y, z).applyMatrix4(bagInv))) return false;
      return true;
    };
  }

  setFirstPerson(on) {
    if (this._fp === on) return;
    this._fp = on;
    for (const m of this._headMeshes ?? []) m.visible = !on && !(this.helmetOn && m.userData.underHelmet);
    if (this.helmet) this.helmet.visible = !(on && this.helmetOn);
  }

  // Red dot on the M416's top rail, a little ahead of the rear sight.
  _attachScope(scope) {
    const s = scope.clone();
    s.rotation.y = Math.PI / 2; // its -X (the lens end) along the barrel (+Z)
    s.position.set(0, 0.137 + 0.029, 0.15); // rail top (0.137) + half the sight's height: sits flush
    s.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.rifle.add(s);
    this.scope = s;
    this._sightEye = SIGHT_EYE;
  }

  // A 4x scope on the same rail (shown instead of the red dot).
  _attachScope4x(scope) {
    const s = scope.clone();
    s.rotation.y = Math.PI / 2; // its -X (the objective) along the barrel (+Z)
    s.scale.setScalar(SCOPE4X.scale); // a compact scope: about 11.5 cm long
    s.position.set(0, 0, 0.15);
    s.updateMatrixWorld(true);
    // Its mount sits a few mm down into the rail (top at 0.137), so it is clearly fixed to the rifle.
    const box = new THREE.Box3().setFromObject(s);
    s.position.y = 0.137 - SCOPE4X.sink - box.min.y;
    // The eye on the scope's optical axis (just above the middle of its height).
    this._scope4xEye = new THREE.Vector3(0, s.position.y + (box.min.y + box.max.y) / 2 + 0.01 * SCOPE4X.scale, 0.15 - 0.15 * SCOPE4X.scale);
    s.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      // The lenses: dark, see-through glass.
      if (/lens_0|box006/i.test(o.name)) { o.material = o.material.clone(); Object.assign(o.material, { transparent: true, opacity: 0.45, depthWrite: false }); o.castShadow = false; }
    });
    this.rifle.add(s);
    this.scope4x = s;
    s.visible = false;
  }

  // ---- bandaging ------------------------------------------------------------------------
  // The rifle goes on the back, the right hand reaches over the shoulder into
  // the bag for a roll, the left forearm comes up and the roll is wound round
  // it, then the rifle comes back to the hands. Arms are placed with IK on top
  // of whatever the legs are doing. Targets are in the upper spine's frame
  // (metres: +Y up, +Z out of the chest, +X to the left).
  _setupBandage(model) {
    this._band = null;
    const fa = this.bones.LeftForeArm, hand = this.bones.LeftHand;
    if (!fa || !hand || !this.bones.RightArm || !this.bones.Spine2) return;
    const roll = model ? model.clone() : new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.075, 16).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xeeeae0, roughness: 1 }));
    roll.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    roll.visible = false;
    this.bandageRoll = roll;

    // The wrap on the forearm: a white sleeve that grows from the wrist as it is wound on.
    const sc = fa.getWorldScale(new THREE.Vector3()).x;
    const handLocal = hand.position.clone().multiplyScalar(sc); // wrist, in metres along the forearm
    const len = handLocal.length();
    const g = new THREE.Group();
    g.scale.setScalar(1 / sc);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), handLocal.clone().normalize().negate()); // +Y: wrist -> elbow
    g.position.copy(hand.position).multiplyScalar(0.94); // just above the wrist (bone units)
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = '#efebe2'; x.fillRect(0, 0, 64, 64);
    x.strokeStyle = 'rgba(150,140,125,.55)'; x.lineWidth = 2;
    for (let i = -64; i < 128; i += 16) { x.beginPath(); x.moveTo(i, 64); x.lineTo(i + 24, 0); x.stroke(); } // the turns of the bandage
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(WRAP.rElbow, WRAP.rWrist, 1, 24, 1, true).translate(0, 0.5, 0),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 1, side: THREE.DoubleSide }),
    );
    sleeve.castShadow = true;
    sleeve.visible = false;
    g.add(sleeve);
    fa.add(g);
    this._wrap = { sleeve, len, hold: 0 };
  }

  // Start the animation; `dur` is how long the bandage takes (s).
  startBandage(dur) {
    if (!this._wrap || this._band || this._helm || this._hol || (this.rifleHand !== 'right' && this.rifleHand !== 'holster')) return;
    const spine = this.bones.Spine2;
    this.model.updateMatrixWorld(true);
    spine.attach(this.rifle); // keeps its place; it now moves with the body (already there if on the back)
    this.rifleHand = 'sling';
    const bagAt = BAND.bag, bagPole = BAND.bagPole;
    this._band = { t: 0, dur, abortT: -1, bagAt, bagPole, from: { pos: this.rifle.position.clone(), quat: this.rifle.quaternion.clone(), scale: this.rifle.scale.clone() } };
    this._wrap.sleeve.visible = false;
    this._wrap.hold = 0;
  }
  // Stopped part way (fire pressed, cancelled, hit): put things back quickly.
  cancelBandage() {
    const b = this._band;
    if (!b || b.abortT >= 0) return;
    b.abortT = b.t;
    b.abortFrom = { pos: this.rifle.position.clone(), quat: this.rifle.quaternion.clone(), scale: this.rifle.scale.clone() };
    this.bandageRoll.visible = false;
    this._wrap.sleeve.visible = false;
  }
  get bandaging() { return !!this._band; }

  _updateBandage(dt) {
    const wrap = this._wrap;
    if (!wrap) return;
    // A finished wrap stays on the arm for a while.
    if (!this._band) {
      if (wrap.hold > 0 && (wrap.hold -= dt) <= 0) wrap.sleeve.visible = false;
      return;
    }
    const b = this._band;
    b.t += dt;
    const T = b.t, D = b.dur;
    const ss = (a, c, v) => { const k = THREE.MathUtils.clamp((v - a) / (c - a), 0, 1); return k * k * (3 - 2 * k); };
    const spine = this.bones.Spine2;
    const sc = spine.getWorldScale(_b1).x;
    const P = (v, out) => spine.localToWorld(out.copy(v).divideScalar(sc)); // spine-frame metres -> world
    const Dir = (v, out) => out.copy(v).transformDirection(spine.matrixWorld);
    const aborting = b.abortT >= 0;
    const fade = aborting ? 1 - ss(0, 0.3, T - b.abortT) : 1; // everything eases back when cancelled

    // Key times (s): reach into the bag, bring the roll round, wind, put the arms down.
    const wrapStart = 1.3, wrapEnd = D - 0.65;
    const wR = Math.min(ss(0.1, 0.45, T), 1 - ss(D - 0.55, D - 0.2, T)) * fade;
    const wL = Math.min(ss(0.05, 0.35, T), 1 - ss(D - 0.55, D - 0.15, T)) * fade;
    const p = ss(wrapStart, wrapEnd, T) ** 0.85; // how much is wound on

    // Left hand: down by the side once it lets go of the rifle, then the forearm comes up across the chest.
    const lift = ss(0.75, 1.2, T);
    const lt = _b4.lerpVectors(P(BAND.leftRest, _b2), P(BAND.leftHand, _b5), lift);
    const lp = _b6.lerpVectors(Dir(BAND.leftRestPole, _b2), Dir(BAND.leftPole, _b5), lift).normalize();
    this._armIK(this.bones.LeftArm, this.bones.LeftForeArm, this.bones.LeftHand, lt, lp, wL);

    // Right hand: into the bag, out to the front, then round and round the left forearm.
    const reach = ss(0.8, 1.3, T);
    const target = _b4.lerpVectors(P(b.bagAt, _b2), P(BAND.front, _b5), reach);
    const pole = _b6.lerpVectors(Dir(b.bagPole, _b2), Dir(BAND.frontPole, _b5), reach).normalize();
    const winding = ss(wrapStart - 0.15, wrapStart + 0.1, T) * (1 - ss(wrapEnd, wrapEnd + 0.2, T));
    if (winding > 0) {
      const e = this.bones.LeftForeArm.getWorldPosition(_b2), w = this.bones.LeftHand.getWorldPosition(_b5);
      const u = _b7.subVectors(w, e).normalize();
      const m = e.lerp(w, THREE.MathUtils.lerp(0.85, 0.4, p)); // works from the wrist up to the elbow
      const e1 = Dir(_b8.set(0, 1, 0), _b8);
      e1.addScaledVector(u, -e1.dot(u)).normalize();
      const e2 = _b9.crossVectors(u, e1);
      const phi = (T - wrapStart) * Math.PI * 2 * 1.6; // 1.6 turns a second
      m.addScaledVector(e1, Math.cos(phi) * BAND.radius).addScaledVector(e2, Math.sin(phi) * BAND.radius);
      target.lerp(m, winding);
    }
    this._armIK(this.bones.RightArm, this.bones.RightForeArm, this.bones.RightHand, target, pole, wR);

    // The roll: in the right hand from the bag until it is used up.
    const holding = !aborting && T > 0.78 && T < wrapEnd + 0.05;
    if (holding && this.bandageRoll.parent !== this.handR) this.holdInRightHand(this.bandageRoll);
    this.bandageRoll.visible = holding;
    if (holding) this.bandageRoll.scale.setScalar((1 - 0.45 * p) / this.handR.getWorldScale(_b2).x);
    // The wrap grows on the forearm.
    wrap.sleeve.visible = !aborting && p > 0.01;
    wrap.sleeve.scale.y = Math.max(0.001, p * wrap.len * 0.62);

    // Rifle: onto the back at the start, back into the hands at the end.
    const sling = this._slingPose(sc);
    if (aborting) this._poseRifle(b.abortFrom, this._rifleInHandPose(), ss(0, 0.3, T - b.abortT));
    else if (T < D - 0.45) this._poseRifle(b.from, sling, ss(0, 0.4, T));
    else this._poseRifle(sling, this._rifleInHandPose(), ss(D - 0.45, D, T));

    if ((aborting && T - b.abortT >= 0.3) || T >= D) {
      if (!aborting) wrap.hold = 12; // the wrap stays on for a while
      this._band = null;
      this.bandageRoll.visible = false;
      if (this.rifleGone) this.rifleHand = 'holster'; // no rifle to take back: hands stay empty
      else {
        this.rifleHand = 'left'; // so rifleTo puts it back in the right hand
        this.rifleTo('right');
      }
    }
  }

  // A gun on the back, on the right (BACK_SLOT), barrel straight up. Default: the gun of the hands.
  _slingPose(sc, gun = this.rifle) {
    const name = gun?.userData.gun;
    // Barrel at the sky: world up seen from the spine (so it stays upright however the body leans);
    // lying down (the spine near flat) it lies along the back instead, barrel towards the feet (out of the sights).
    const spine = this.bones.Spine2;
    const z = _b2.set(0, 1, 0).applyQuaternion(spine.getWorldQuaternion(_q3).invert());
    const flat = THREE.MathUtils.smoothstep(0.75 - z.y, 0, 0.45); // z.y: how upright the spine is
    if (flat > 0) z.lerp(_b4.set(0, -1, 0), flat);
    z.add(BAND.slingLean).normalize();
    const y = _b3.set(0, 0, -1).addScaledVector(z, z.z).normalize(); // top of the rifle faces away from the back
    const x = _b5.crossVectors(y, z);
    const pos = (BACK_SLOT[name] ?? BAND.slingPos).clone();
    return { pos: pos.divideScalar(sc), quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)), scale: new THREE.Vector3().setScalar(1 / sc) };
  }
  // ---- the second gun on the back, and putting the rifle on the back ------------------------
  // The second gun (shotgun) is carried on the left of the back, barrel up, like the rifle
  // while bandaging. null takes it away.
  setBackGun(model) {
    const spine = this.bones.Spine2;
    if (!spine) return;
    if (!this.backGun) {
      this.backGun = new THREE.Group(); // its frame: grip at the origin, barrel +Z, top +Y (as the rifle)
      spine.add(this.backGun);
    }
    if (model && !this.backGun.children.length) {
      const g = model.clone();
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      // Modelled with the barrel towards -Z and its middle at the origin: turned round, grip at the origin.
      g.rotation.y = SHOTGUN.flip ? Math.PI : 0;
      g.position.copy(SHOTGUN.grip);
      this.backGun.add(g);
      const m = new THREE.Object3D();
      m.name = 'muzzle';
      m.position.copy(SHOTGUN.muzzle);
      this.backGun.add(m);
      this.backGun.userData.gun = 'shotgun';
      this.backGun.userData.gripL = SHOTGUN.gripL.clone();
      this.backGun.userData.eye = SHOTGUN.eye.clone();
      // The parts the pump moves: the bolt, and the fore-end cut out of the body (below).
      const bolt = g.getObjectByName('bolt');
      if (bolt) this.backGun.userData.bolt = this._slider(bolt);
      const fore = this._cutForeEnd(g);
      if (fore) this.backGun.userData.fore = this._slider(fore);
      this.backGun.userData.saddle = this._buildSaddle(this.backGun);
    }
    this._backHas = !!model && this.backGun.children.length > 0; // carried (on the back or in the bag)
    this._poseBackGun();
  }
  get hasBackGun() { return !!this._backHas; }

  // The side saddle: a plate on the left of the receiver with shells standing in it, brass down.
  _buildSaddle(gun) {
    const k = SHOTGUN_SIZE, shells = [];
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.04, SADDLE.step * SADDLE.n * k + 0.01), new THREE.MeshStandardMaterial({ color: 0x202022, roughness: 0.7 }));
    plate.position.set(SADDLE.at.x * k - 0.012, SADDLE.at.y * k, (SADDLE.at.z + SADDLE.step * (SADDLE.n - 1) / 2) * k);
    plate.castShadow = true;
    gun.add(plate);
    for (let i = 0; i < SADDLE.n; i++) {
      const sh = makeShell();
      sh.scale.setScalar(k); // to the gun's scale, so they stand no higher than the receiver
      sh.position.set(SADDLE.at.x * k, SADDLE.at.y * k, (SADDLE.at.z + SADDLE.step * i) * k);
      gun.add(sh);
      shells.push(sh);
    }
    return shells;
  }
  // Show as many saddle shells as there are spare (less the one in the hand).
  _updateSaddle() {
    for (const gun of [this.rifle, this.backGun]) {
      const list = gun?.userData.saddle;
      if (!list) continue;
      const n = Math.min(SADDLE.n, this.saddleCount ?? SADDLE.n) - (gun === this.rifle && this._shellInHand ? 1 : 0);
      list.forEach((sh, i) => { sh.visible = i < n; });
    }
  }
  // Where the hand takes the next saddle shell (held frame).
  _saddleNext(out) {
    const n = Math.max(1, Math.min(SADDLE.n, this.saddleCount ?? SADDLE.n));
    const k = SHOTGUN_SIZE;
    return out.set(SADDLE.at.x * k + 0.01, SADDLE.at.y * k - 0.01, (SADDLE.at.z + SADDLE.step * (n - 1)) * k);
  }

  // A part of the shotgun that slides along the barrel: where it rests, and one metre back along
  // the barrel in its parent's frame.
  _slider(node) {
    const m = new THREE.Matrix4();
    for (let o = node.parent; o && o !== this.backGun; o = o.parent) { o.updateMatrix(); m.premultiply(o.matrix); }
    const back = new THREE.Vector3(0, 0, -1).applyMatrix3(new THREE.Matrix3().setFromMatrix4(m).invert());
    return { node, rest: node.position.clone(), back };
  }
  // The model is a semi-automatic with a fixed fore-end; to make it a pump gun, the fore-end's
  // triangles (FORE_END: within its length, outside the magazine tube, below the barrel) become
  // their own mesh that the pump slides. A plain tube fills the part it uncovers.
  _cutForeEnd(g) {
    let body = null;
    g.traverse((o) => { if (!body && o.isMesh && /benelli_m4_/.test(o.name)) body = o; });
    if (!body?.geometry.index) return null;
    const m = new THREE.Matrix4();
    for (let o = body; o && o !== this.backGun; o = o.parent) { o.updateMatrix(); m.premultiply(o.matrix); }
    const F = FORE_END, k = SHOTGUN_SIZE;
    const geo = body.geometry, pos = geo.attributes.position, idx = geo.index.array;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const fore = [], rest = [];
    for (let t = 0; t < idx.length; t += 3) {
      a.fromBufferAttribute(pos, idx[t]).applyMatrix4(m);
      b.fromBufferAttribute(pos, idx[t + 1]).applyMatrix4(m);
      c.fromBufferAttribute(pos, idx[t + 2]).applyMatrix4(m);
      const inside = [a, b, c].every((v) => v.z > F.z0 * k && v.z < F.z1 * k);
      const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3;
      const isFore = inside && cy < F.ymax * k && Math.hypot(cx - F.ax * k, cy - F.ay * k) > F.r * k;
      (isFore ? fore : rest).push(idx[t], idx[t + 1], idx[t + 2]);
    }
    if (!fore.length) return null;
    const restGeo = geo.clone(); restGeo.setIndex(rest);
    const foreGeo = geo.clone(); foreGeo.setIndex(fore);
    body.geometry = restGeo;
    const part = new THREE.Mesh(foreGeo, body.material);
    part.name = 'fore_end';
    part.position.copy(body.position); part.quaternion.copy(body.quaternion); part.scale.copy(body.scale);
    part.castShadow = part.receiveShadow = true;
    body.parent.add(part);
    // The magazine tube under the barrel (held frame).
    const len = (F.z1 - F.z0) * k;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(F.tube * k, F.tube * k, len, 16).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1a1a1c, metalness: 0.7, roughness: 0.45 }));
    tube.position.set(F.ax * k, F.ay * k, (F.z0 * k + len / 2));
    tube.castShadow = true;
    this.backGun.add(tube);
    return part;
  }
  // The second gun is packed in the bag while the gun of the hands takes the place on the back
  // (put away, or slung while bandaging).
  get backGunInBag() { return this.hasBackGun && (this.rifleHand === 'holster' || this.rifleHand === 'sling' || !!this._hol?.on); }

  // ---- two guns: one in the hands (or on the back with the hands empty), one on the back ------
  // `this.rifle` is the gun of the hands slot, `this.backGun` the one on the right of the back;
  // they trade places. A gun on the ground leaves its slot empty (rifleGone / backGun hidden).
  get activeGun() { return this.rifleGone ? null : this.rifle.userData.gun; }
  // Where a gun is: 'hand' (in the hands or put on the back with the hands empty), 'back', 'ground'.
  gunPlace(name) {
    if (this.rifle.userData.gun === name) return this.rifleGone ? 'ground' : 'hand';
    if (this.backGun?.userData.gun === name) return this._backHas ? 'back' : 'ground';
    return 'ground';
  }
  // The gun on the back into the hands; the one in the hands (if any) onto the back.
  swapGuns() {
    if (!this._backHas || this._band || this._helm || this._hol || this.handsBusy) return false;
    this.cancelPump();
    const handObj = this.rifle, backObj = this.backGun, had = !this.rifleGone;
    const spine = this.bones.Spine2;
    this.model.updateMatrixWorld(true);
    spine.attach(handObj);
    // The gun of the hands travels to its own shoulder (not snapped there).
    this._stow = had ? { obj: handObj, t: 0, from: { pos: handObj.position.clone(), quat: handObj.quaternion.clone(), scale: handObj.scale.clone() } } : null;
    handObj.visible = had;
    this.backGun = handObj;
    this._backHas = had;
    this.rifle = backObj;
    backObj.visible = true;
    this.rifleGone = false;
    this.rifleHand = 'holster';
    this._useGun();
    this._poseBackGun();
    return this.holster(false); // draw it from the back
  }
  // Muzzle flash, left hand and sight line follow the gun in the hands.
  _useGun() {
    const r = this.rifle;
    this.muzzle = r.getObjectByName('muzzle');
    if (this.flash) this.muzzle.add(this.flash.group, this.flashLight);
    if (this._leftGrip) this._leftGrip.point = r.userData.gripL ?? this._leftGrip.point;
  }
  dropGun(name) {
    const at = this.gunPlace(name);
    if (at === 'hand') return this.setRifleCarried(false);
    if (at === 'back') { this._backHas = false; this._poseBackGun(); return true; }
    return false;
  }
  returnGun(name) {
    if (this.rifle.userData.gun === name && this.rifleGone) return this.setRifleCarried(true);
    if (this.backGun?.userData.gun === name && !this._backHas) { this._backHas = true; this._poseBackGun(); return true; }
    return false;
  }
  // How the upper back moves (its acceleration, smoothed, in its own frame) swings the guns on it:
  // speeding up tips the muzzle back, stepping sideways tips it the other way, and the bounce of
  // running and landing rocks it. _swayQ: the extra turn, in the upper spine's frame.
  _updateSway(dt) {
    const spine = this.bones.Spine2;
    if (!spine || dt <= 0) return;
    const p = spine.getWorldPosition(new THREE.Vector3());
    const w = this._sw ??= { last: p.clone(), v: new THREE.Vector3(), a: new THREE.Vector3(), x: 0, z: 0, vx: 0, vz: 0 };
    this._swayQ ??= new THREE.Quaternion();
    const v = p.clone().sub(w.last).divideScalar(dt);
    w.last.copy(p);
    const acc = v.clone().sub(w.v).divideScalar(dt);
    w.v.lerp(v, 1 - Math.exp(-25 * dt));
    w.a.lerp(acc.clampLength(0, 60), 1 - Math.exp(-15 * dt));
    const local = w.a.clone().applyQuaternion(spine.getWorldQuaternion(_q3).invert()); // +X left, +Y up, +Z forward
    const driveX = -(local.z + 0.4 * local.y) * SWAY.gain * SWAY.stiff; // muzzle back
    const driveZ = local.x * SWAY.gain * SWAY.stiff; // muzzle away from the side it moves to
    w.vx += (driveX - SWAY.stiff * w.x - SWAY.damp * w.vx) * dt;
    w.vz += (driveZ - SWAY.stiff * w.z - SWAY.damp * w.vz) * dt;
    w.x = THREE.MathUtils.clamp(w.x + w.vx * dt, -SWAY.max, SWAY.max);
    w.z = THREE.MathUtils.clamp(w.z + w.vz * dt, -SWAY.max, SWAY.max);
    this._swayQ.setFromEuler(_e1.set(w.x, 0, w.z));
  }

  _poseBackGun(dt = 0) {
    const g = this.backGun;
    if (!g) return;
    g.visible = this._backHas && !this.backGunInBag;
    if (!g.visible) { if (this._stow?.obj === g) this._stow = null; return; }
    const p = this._slingPose(this.bones.Spine2.getWorldScale(_b1).x, g);
    const st = this._stow;
    if (st && st.obj === g && (st.t += dt) < 0.4) {
      const k = THREE.MathUtils.smoothstep(st.t, 0, 0.4);
      g.position.lerpVectors(st.from.pos, p.pos, k);
      g.quaternion.slerpQuaternions(st.from.quat, p.quat, k);
      g.scale.lerpVectors(st.from.scale, p.scale, k);
      return;
    }
    this._stow = null;
    g.position.copy(p.pos);
    g.quaternion.copy(p.quat);
    if (this._swayQ) g.quaternion.premultiply(this._swayQ);
    g.scale.copy(p.scale);
  }

  // ---- the shotgun's pump ------------------------------------------------------------------
  // After each shot (and to chamber a shell after loading an empty gun: eject false, from: the
  // moment the hand starts back). onCycle('back', eject) / onCycle('forward') let the game play
  // the sounds and throw out the spent shell.
  pump({ eject = true, from = 0 } = {}) {
    if (!this.rifle.userData.bolt || this.rifleHand !== 'right') return false;
    this._pump = { t: from, eject, back: false, fwd: false };
    return true;
  }
  cancelPump() {
    this._pump = null;
    this.pumpK = 0;
    this._pumpRise = 0;
    this._gripOff.set(0, 0, 0);
    const b = this.rifle.userData.bolt;
    if (b) b.node.position.copy(b.rest);
    const f = this.rifle.userData.fore;
    if (f) f.node.position.copy(f.rest);
  }
  get pumping() { return !!this._pump; }
  _updatePump(dt) {
    const p = this._pump;
    // Loading through the ejection port: the hand holds the action open (pumpHold 0..1).
    if (!p && this.pumpHold != null && this.rifleHand === 'right') { this._setAction(this.pumpHold); return; }
    if (!p) { if (this.pumpK > 0) this._setAction(0); return; }
    if (this.rifleHand !== 'right') { this.cancelPump(); return; }
    p.t += dt;
    const ss = THREE.MathUtils.smoothstep;
    const k = p.t < PUMP.back1 ? ss(p.t, PUMP.back0, PUMP.back1) : 1 - ss(p.t, PUMP.back1, PUMP.fwd1);
    if (!p.back && p.t >= PUMP.back1 - 0.03) { p.back = true; this.onCycle?.('back', p.eject); }
    if (!p.fwd && p.t >= PUMP.fwd1 - 0.02) { p.fwd = true; this.onCycle?.('forward'); }
    this.pumpK = k;
    this._pumpRise = p.t > PUMP.back1 ? Math.sin(Math.PI * THREE.MathUtils.clamp((p.t - PUMP.back1) / (PUMP.fwd1 - PUMP.back1 + 0.12), 0, 1)) : 0;
    this._setAction(k);
    if (p.t >= PUMP.fwd1) this.cancelPump();
  }
  // The action k of the way open: the fore-end and the hand on it back, the bolt back.
  _setAction(k) {
    this.pumpK = k;
    this._gripOff.set(0, 0, -PUMP.travel * k);
    const b = this.rifle.userData.bolt;
    if (b) b.node.position.copy(b.rest).addScaledVector(b.back, PUMP.bolt * k);
    const f = this.rifle.userData.fore;
    if (f) f.node.position.copy(f.rest).addScaledVector(f.back, PUMP.travel * k);
  }

  // ---- loading shells -----------------------------------------------------------------------
  // The controller times it (this.shellLoad); here the gun rolls onto its side and the left hand
  // goes port -> belt pouch -> port with a shell, which it pushes in.
  _updateShellLoad(dt) {
    const s = this.rifleHand === 'right' ? this.shellLoad : null;
    this._roll = damp(this._roll, !s || s.phase === 'end' ? 0 : s.phase === 'port' ? SHELL_LOAD.portRoll : 1, 12, dt);
    const shell = this._shellMesh;
    if (shell) shell.visible = false;
    this._shellInHand = false;
    this.pumpHold = null;
    if (!s) { this._lo.w = damp(this._lo.w, 0, 14, dt); this._updateSaddle(); return; }
    const ss = THREE.MathUtils.smoothstep;
    const r = this.rifle;
    const saddle = r.localToWorld(this._saddleNext(_b3));
    let w = 1, target;
    if (s.phase === 'start') { w = ss(s.p, 0, 1); target = r.localToWorld(_b2.copy(SHELL_LOAD.port)); }
    else if (s.phase === 'end') { w = 1 - ss(s.p, 0, 1); target = r.localToWorld(_b2.copy(SHELL_LOAD.port)); }
    else if (s.phase === 'port') {
      // Empty: action back, a shell from the saddle dropped in through the ejection port, action closed.
      const p = s.p;
      this.pumpHold = p < 0.2 ? ss(p, 0, 0.2) : p < 0.82 ? 1 : 1 - ss(p, 0.82, 1);
      w = Math.min(ss(p, 0.2, 0.3), 1 - ss(p, 0.7, 0.82));
      const eject = r.localToWorld(_b2.copy(SHELL_LOAD.eject));
      target = saddle.clone().lerp(eject, ss(p, 0.42, 0.6));
      if (p > 0.32 && p < 0.64) this._showShell();
    } else {
      // A shell from the saddle into the loading port under the gun; the thumb pushes it home.
      const push = SHELL_LOAD.push;
      const k = s.p < 0.3 ? ss(s.p, 0, 0.3) : 1 - ss(s.p, 0.3, push - 0.12); // 1 at the saddle
      const port = r.localToWorld(_b2.copy(SHELL_LOAD.port));
      port.addScaledVector(_b4.set(0, 1, 0).transformDirection(r.matrixWorld), -0.035 * (1 - ss(s.p, push - 0.12, push)));
      target = port.lerp(saddle, k);
      if (s.p > 0.24 && s.p < push) this._showShell();
    }
    this._lo.pos.copy(target);
    this._lo.w = w;
    this._updateSaddle();
  }
  // A 12 gauge shell in the left fingers (made on first use).
  _showShell() {
    if (!this._shellMesh && this.handL && this._leftGrip) {
      const g = makeShell();
      const s = this.handL.getWorldScale(_b5).x;
      g.scale.setScalar(1 / s);
      // Out towards the fingertips, so it shows between thumb and fingers.
      g.position.copy(this._leftGrip.palm).multiplyScalar(1.5).divideScalar(s);
      this.handL.add(g);
      this._shellMesh = g;
    }
    const g = this._shellMesh;
    if (!g) return;
    g.visible = true;
    this._shellInHand = true;
    // Lying along the barrel, brass towards the shooter, as it goes into the gun.
    const want = this.rifle.getWorldQuaternion(_q3).multiply(_q1.setFromAxisAngle(_v1.set(1, 0, 0), Math.PI / 2));
    g.quaternion.copy(this.handL.getWorldQuaternion(_q1).invert().multiply(want));
  }

  // Rifle onto the back (the free side) with the hands down by the sides, or back into the hands.
  get holstered() { return this.rifleHand === 'holster' || !!this._hol; }
  get armed() { return this.rifleHand === 'right' && !this._hol; }
  holster(on) {
    if (this._band || this._helm || this._hol || this.rifleGone) return false;
    if (on && this.rifleHand !== 'right') return false;
    if (!on && this.rifleHand !== 'holster') return false;
    this.model.updateMatrixWorld(true);
    if (on) { this.bones.Spine2.attach(this.rifle); this.rifleHand = 'holster'; }
    this._hol = { t: 0, on, from: { pos: this.rifle.position.clone(), quat: this.rifle.quaternion.clone(), scale: this.rifle.scale.clone() } };
    return true;
  }
  // Straight into the hands, no animation (a grenade or a reload needs them now).
  drawNow() {
    if (this.rifleHand !== 'holster' || this.rifleGone) return;
    this._hol = null;
    this.rifleHand = 'left'; // so rifleTo puts it back in the right hand
    this.rifleTo('right');
  }
  _updateHolster(dt) {
    this._poseBackGun(dt);
    const h = this._hol;
    if (this.rifleHand !== 'holster' && !h) return;
    const spine = this.bones.Spine2;
    const ss = (a, c, v) => { const k = THREE.MathUtils.clamp((v - a) / (c - a), 0, 1); return k * k * (3 - 2 * k); };
    const sc = spine.getWorldScale(_b1).x;
    let k = 1; // 1: on the back
    if (h) {
      const D = 0.4;
      // Lean a little towards the shoulder the gun comes from (or goes to), most at mid-way.
      const lean = Math.sin(Math.PI * Math.min(1, h.t / D)) * DRAW_LEAN;
      if (Math.abs(lean) > 1e-4) {
        const ry = this.root.rotation.y;
        _v4.set(Math.sin(ry), 0, Math.cos(ry));
        for (const [n, share] of SPINE_SHARE) if (this.bones[n]) rotateWorld(this.bones[n], _q1.setFromAxisAngle(_v4, lean * share));
      }
      h.t += dt;
      k = ss(0, D, h.t);
      if (h.on) this._poseRifle(h.from, this._slingPose(sc), k);
      else { this._poseRifle(h.from, this._rifleInHandPose(), k); k = 1 - k; }
      if (h.t >= D) {
        this._hol = null;
        if (!h.on) { this.rifleHand = 'left'; this.rifleTo('right'); return; }
      }
    } else {
      this._poseRifle(this._slingPose(sc), this._slingPose(sc), 0);
      if (this._swayQ) { this.rifle.quaternion.premultiply(this._swayQ); this.rifle.updateMatrixWorld(true); }
    }
    // Empty hands: arms down by the sides (not while throwing a grenade).
    if (this.handsBusy) return;
    const P = (v, out) => spine.localToWorld(out.copy(v).divideScalar(sc));
    const Dir = (v, out) => out.copy(v).transformDirection(spine.matrixWorld);
    this._armIK(this.bones.LeftArm, this.bones.LeftForeArm, this.bones.LeftHand, P(BAND.leftRest, _b2), Dir(BAND.leftRestPole, _b3).normalize(), k);
    this._armIK(this.bones.RightArm, this.bones.RightForeArm, this.bones.RightHand, P(_b4.copy(BAND.leftRest).multiply(_b5.set(-1, 1, 1)), _b6), Dir(_b7.copy(BAND.leftRestPole).multiply(_b5.set(-1, 1, 1)), _b8).normalize(), k);
  }
  // Where the rifle sits in the right hand, in the upper spine's frame.
  _rifleInHandPose() {
    const spine = this.bones.Spine2;
    const home = this._rifleHome;
    const s = 1 / this.handR.getWorldScale(_b2).x;
    const m = new THREE.Matrix4().compose(home.pos, home.quat, _b3.setScalar(s));
    m.premultiply(this.handR.matrixWorld).premultiply(new THREE.Matrix4().copy(spine.matrixWorld).invert());
    const out = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: new THREE.Vector3() };
    m.decompose(out.pos, out.quat, out.scale);
    return out;
  }
  _poseRifle(a, b, k) {
    this.rifle.position.lerpVectors(a.pos, b.pos, k);
    this.rifle.quaternion.slerpQuaternions(a.quat, b.quat, k);
    this.rifle.scale.lerpVectors(a.scale, b.scale, k);
    this.rifle.updateMatrixWorld(true);
  }

  // ---- climbing: hands and feet where they hold on -----------------------------------------
  // climbPose (set every frame by the controller while climbing, else null):
  //   { kind: 'ladder', foot, dir, y0, rung }  on a ladder: the hands take the rungs in turn, a hand
  //                                      and the foot on the other side moving together, two rungs a go;
  //   { kind: 'climb' | 'vault', edge, dir, s }  over a ledge or through a window: the hands (or,
  //                                      vaulting, the free hand) on the top.
  _updateClimb(dt) {
    const c = this.climbPose;
    this._climbW = damp(this._climbW ?? 0, c?.kind === 'ladder' ? 1 : 0, 10, dt);
    if (c?.kind === 'ladder') this._lastLadder = c;
    const B = this.bones, up = _cl.up.set(0, 1, 0);
    if (this._climbW > 0.01 && this._lastLadder) {
      const l = this._lastLadder, w = this._climbW, p = this.root.position, R = l.rung;
      const side = _cl.side.set(-l.dir.z, 0, l.dir.x); // the climber's right
      const s = (p.y - l.y0) / R;
      // Height of a hand or foot: on a rung (y0 + a whole number of rungs), moving up two rungs once
      // every two rungs climbed (`off` puts the two sides half a cycle apart).
      const hold = (off, base) => {
        const u = (s + off) / 2, n = Math.floor(u), e = smooth(0.5, 1, u - n);
        return { y: l.y0 + R * (2 * (n + e) - off + base), lift: Math.sin(Math.PI * e) };
      };
      this.model.updateMatrixWorld(true);
      // The front of the rungs at a height (a ladder can lean, or step out round an eave).
      const railAt = (y) => (l.footAt ? l.footAt(y, _cl.rail) : _cl.rail.copy(l.foot)).addScaledVector(l.dir, -0.07);
      for (const [sd, off, A, F, H] of [[-1, 0, B.LeftArm, B.LeftForeArm, B.LeftHand], [1, 1, B.RightArm, B.RightForeArm, B.RightHand]]) {
        const h = hold(off, 4);
        const t = _cl.t.copy(railAt(h.y)).addScaledVector(side, sd * 0.2).addScaledVector(l.dir, -0.04 - h.lift * 0.08).setY(h.y + 0.02);
        const pole = _cl.pole.copy(side).multiplyScalar(sd).addScaledVector(up, -0.6).addScaledVector(l.dir, -0.4).normalize();
        this._armIK(A, F, H, t, pole, w);
      }
      for (const [sd, off, U, L, F] of [[-1, 1, B.LeftUpLeg, B.LeftLeg, B.LeftFoot], [1, 0, B.RightUpLeg, B.RightLeg, B.RightFoot]]) {
        const h = hold(off, 1);
        const t = _cl.t.copy(railAt(h.y)).addScaledVector(side, sd * 0.14).addScaledVector(l.dir, -0.13 - h.lift * 0.1).setY(h.y + 0.08 + h.lift * 0.05);
        const pole = _cl.pole.copy(l.dir).addScaledVector(side, sd * 0.3).addScaledVector(up, 0.2).normalize();
        this._armIK(U, L, F, t, pole, w);
      }
    }
    if (c && c.kind !== 'ladder') {
      // On for most of the way up, letting go as the body comes over.
      const w = smooth(0.02, 0.15, c.s) * (1 - smooth(c.kind === 'vault' ? 0.5 : 0.62, c.kind === 'vault' ? 0.8 : 0.9, c.s));
      if (w < 0.01) return;
      this.model.updateMatrixWorld(true);
      const side = _cl.side.set(-c.dir.z, 0, c.dir.x);
      const hands = [[-1, B.LeftArm, B.LeftForeArm, B.LeftHand], [1, B.RightArm, B.RightForeArm, B.RightHand]].filter(([sd]) => {
        const free = sd < 0 ? this.rifleHand !== 'left' : this.rifleHand !== 'right' || this._hol;
        return free && (c.kind !== 'vault' || sd === (this.rifleHand === 'left' ? 1 : -1));
      });
      for (const [sd, A, F, H] of hands) {
        const t = _cl.t.copy(c.edge).addScaledVector(c.dir, 0.12).addScaledVector(side, sd * (c.kind === 'vault' ? 0.1 : 0.24)).setY(c.edge.y + 0.04);
        const pole = _cl.pole.copy(side).multiplyScalar(sd).addScaledVector(c.dir, -0.6).addScaledVector(up, -0.3).normalize();
        this._armIK(A, F, H, t, pole, w);
      }
    }
  }

  // ---- hit reactions -------------------------------------------------------------------------
  // A hit from `from` (world) knocks the chest away from it: a quick spring on the spine, the way the
  // shot pushed it (a hit from the side twists the body round, from the front bends it back).
  hitKick(from, strength = 1) {
    const p = this.root.position, k = (this._hk ??= { axis: new THREE.Vector3(), a: 0, v: 0 });
    const away = _v1.set(p.x - from.x, 0, p.z - from.z);
    if (away.lengthSq() < 1e-4) return;
    away.normalize();
    k.axis.crossVectors(UP, away).normalize(); // tipping away from the shot
    k.v += 11 * strength;
  }
  _updateHitKick(dt) {
    const k = this._hk;
    if (!k || (Math.abs(k.a) < 1e-4 && Math.abs(k.v) < 1e-3)) return;
    k.v += (-160 * k.a - 13 * k.v) * dt;
    k.a += k.v * dt;
    const a = THREE.MathUtils.clamp(k.a, -0.35, 0.35);
    for (const [n, share] of [['Spine', 0.25], ['Spine1', 0.35], ['Spine2', 0.4]]) if (this.bones[n]) rotateWorld(this.bones[n], _q1.setFromAxisAngle(k.axis, a * share));
    this.model.updateMatrixWorld(true);
  }

  // ---- feet on the ground ---------------------------------------------------------------------
  // The clips are made on flat ground. On a slope or stairs each foot is lifted onto (or lowered to) the
  // ground under it: the hips come down by as much as the lower foot needs, the other leg bends to keep
  // its foot on its own ground, and each foot turns to lie along the slope. Lying dead, the body is
  // tilted along the ground from its feet to its head and laid on it.
  _updateFeet(dt) {
    const B = this.bones, g = this.ground, root = this.root.position;
    if (!g || !B.LeftFoot || !B.RightFoot || !B.LeftUpLeg) return;
    if (this.dead) {
      // From the feet to the head, in the body's own space (it lies along its z).
      this._footW = 0;
      this.model.updateMatrixWorld(true);
      const head = B.Head.getWorldPosition(_v1), feet = B.LeftFoot.getWorldPosition(_v2).add(B.RightFoot.getWorldPosition(_v3)).multiplyScalar(0.5);
      const gh = g(head.x, head.z, root.y + 0.6), gf = g(feet.x, feet.z, root.y + 0.6), hips = B.Hips.getWorldPosition(_v3), gm = g(hips.x, hips.z, root.y + 0.6);
      this.root.worldToLocal(head); this.root.worldToLocal(feet);
      const along = head.z - feet.z;
      const want = Math.abs(along) > 0.6 ? THREE.MathUtils.clamp(-Math.atan2(gh - gf, along), -0.6, 0.6) : 0;
      this._tilt = damp(this._tilt, want, 6, dt);
      this.model.rotation.x = this._tilt;
      this._drop = damp(this._drop, THREE.MathUtils.clamp(gm - root.y, -0.8, 0.8), 6, dt);
      this.model.position.y = this._drop;
      this.model.updateMatrixWorld(true);
      return;
    }
    if (this._tilt) { this._tilt = damp(this._tilt, 0, 8, dt); if (Math.abs(this._tilt) < 1e-3) this._tilt = 0; this.model.rotation.x = this._tilt; }
    const on = this.footIK && !this.climbPose && !this.prone;
    this._footW = damp(this._footW, on ? 1 : 0, 8, dt);
    if (this._footW < 0.01) {
      if (this._drop) { this._drop = damp(this._drop, 0, 10, dt); if (Math.abs(this._drop) < 1e-3) this._drop = 0; this.model.position.y = this._drop; this.model.updateMatrixWorld(true); }
      return;
    }
    const w = this._footW, legs = [[B.LeftUpLeg, B.LeftLeg, B.LeftFoot], [B.RightUpLeg, B.RightLeg, B.RightFoot]];
    // Each foot's ground (under the foot as the clip puts it), relative to the body's.
    let low = 0;
    for (let i = 0; i < 2; i++) {
      const f = legs[i][2].getWorldPosition(_v1);
      const o = THREE.MathUtils.clamp(g(f.x, f.z, root.y - 0.2) - root.y, -0.5, 0.35); // (no higher than a step: not the stair's side or a rail)
      this._fo[i] = damp(this._fo[i], o, 16, dt);
      low = Math.min(low, this._fo[i]);
    }
    this._drop = damp(this._drop, low * w, 14, dt);
    this.model.position.y = this._drop;
    this.model.updateMatrixWorld(true);
    const fwd = _v4.set(Math.sin(this.root.rotation.y), 0, Math.cos(this.root.rotation.y));
    for (let i = 0; i < 2; i++) {
      const [U, L, F] = legs[i];
      const raise = (this._fo[i] - this._drop) * w;
      const f = F.getWorldPosition(_v1);
      if (raise > 0.004) {
        // The knee bends forward (the way it already points, or the body's front).
        const hip = U.getWorldPosition(_v2), knee = L.getWorldPosition(_v3);
        const pole = knee.sub(hip.add(f).multiplyScalar(0.5));
        if (pole.lengthSq() < 1e-6) pole.copy(fwd); else pole.normalize().addScaledVector(fwd, 0.5).normalize();
        this._armIK(U, L, F, F.getWorldPosition(_v1).setY(f.y + raise), pole.clone(), 1);
      }
      // The foot along the slope (up to 22°): from the ground's height a little round it.
      const p = F.getWorldPosition(_v1), y0 = root.y + this._fo[i] - 0.3, e = 0.14;
      const gx = g(p.x + e, p.z, y0) - g(p.x - e, p.z, y0), gz = g(p.x, p.z + e, y0) - g(p.x, p.z - e, y0);
      const n = _v2.set(-gx / (2 * e), 1, -gz / (2 * e)).normalize();
      if (n.y < 0.93) n.lerp(UP, 1 - 0.93 / Math.max(n.y, 0.01)).normalize();
      if (n.y < 0.999) rotateWorld(F, _q1.setFromUnitVectors(UP, n).slerp(_q2.identity(), 1 - w * 0.8));
    }
  }

  // Two-bone IK with an elbow direction (pole), blended by w.
  _armIK(A, B, C, target, pole, w) {
    if (!A || !B || !C || w < 0.005) return;
    const qa = A.quaternion.clone(), qb = B.quaternion.clone();
    const a = A.getWorldPosition(new THREE.Vector3()), b = B.getWorldPosition(new THREE.Vector3()), c = C.getWorldPosition(new THREE.Vector3());
    const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
    const dir = new THREE.Vector3().subVectors(target, a);
    const d = THREE.MathUtils.clamp(dir.length(), 0.03, l1 + l2 - 1e-3);
    dir.normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const pd = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const elbow = a.clone().addScaledVector(dir, x).addScaledVector(pd, h);
    rotateWorld(A, _q1.setFromUnitVectors(b.clone().sub(a).normalize(), elbow.clone().sub(a).normalize()));
    B.getWorldPosition(b);
    C.getWorldPosition(c);
    const reach = a.clone().addScaledVector(dir, d);
    rotateWorld(B, _q1.setFromUnitVectors(c.clone().sub(b).normalize(), reach.sub(b).normalize()));
    if (w < 1) {
      A.quaternion.copy(qa.slerp(A.quaternion, w));
      B.quaternion.copy(qb.slerp(B.quaternion, w));
      A.updateMatrixWorld(true);
    }
  }

  // Helmet on the head (in the head bone's frame, metres: +Y up, +Z forward).
  _attachHelmet(helmet) {
    const head = this.bones.Head;
    if (!head) return;
    const g = new THREE.Group();
    g.scale.setScalar(1 / head.getWorldScale(new THREE.Vector3()).x);
    const h = helmet.clone();
    h.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    h.scale.setScalar(HELMET.scale);
    h.position.copy(HELMET.pos);
    g.add(h);
    head.add(g);
    this.helmet = g;
    this.helmetOn = true;
    this._helmetHome = { pos: g.position.clone(), quat: g.quaternion.clone() };
    this.helmetGone = false;
    // The hair would poke through the shell.
    for (const m of this._headMeshes ?? []) if (/hair/i.test(m.name)) { m.userData.underHelmet = true; m.visible = false; }
    this._setupHelmetHook();
  }

  // Where a removed helmet hangs: a carabiner on the right of the belt and a
  // short strap; the helmet swings under it like a keychain.
  _setupHelmetHook() {
    const hips = this.bones.Hips;
    if (!hips) return;
    const sc = hips.getWorldScale(new THREE.Vector3()).x;
    const hook = new THREE.Group();
    hook.scale.setScalar(1 / sc);
    hook.position.copy(HELMET_HOOK.pos).divideScalar(sc);
    hips.add(hook);
    const swing = new THREE.Group(); // turned every frame: hangs down, swings with the body's movement
    hook.add(swing);
    const metal = new THREE.MeshStandardMaterial({ color: 0x8a8a86, roughness: 0.3, metalness: 0.9 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.0028, 8, 20), metal);
    ring.scale.y = 1.5;
    const web = webbingTextures();
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.016, HELMET_HOOK.strap, 0.003).translate(0, -HELMET_HOOK.strap / 2 - 0.015, 0),
      new THREE.MeshStandardMaterial({ map: web.map, roughness: 0.92 }));
    for (const o of [ring, strap]) { o.castShadow = true; o.visible = false; swing.add(o); }
    this._hook = { hook, swing, parts: [ring, strap], ang: new THREE.Vector2(), vel: new THREE.Vector2(), lastPos: null, lastVel: new THREE.Vector3() };
  }

  get canToggleHelmet() { return !!this.helmet && !this.helmetGone; }
  // Helmet dropped on the ground (gone from the head and the belt), or straight back on the head.
  setHelmetCarried(on) {
    const g = this.helmet;
    if (!g || this._helm || on === !this.helmetGone) return false;
    this.helmetGone = !on;
    if (on) {
      const head = this.bones.Head;
      head.add(g);
      g.scale.setScalar(1 / head.getWorldScale(_b1).x);
      g.position.copy(this._helmetHome.pos);
      g.quaternion.copy(this._helmetHome.quat);
      this.helmetOn = true;
      this._setHairUnderHelmet(true);
      g.visible = !this._fp;
    } else {
      g.visible = false;
      this.helmetOn = false;
      this._setHairUnderHelmet(false);
      for (const o of this._hook?.parts ?? []) o.visible = false; // nothing left on the belt hook
    }
    return true;
  }

  // The rifle dropped on the ground (hands empty, like with it on the back), or given back
  // straight into the hands.
  setRifleCarried(on) {
    if (this._band || this._helm || this._hol) return false;
    if (!on) {
      if (this.rifleHand === 'right') { this.model.updateMatrixWorld(true); this.bones.Spine2.attach(this.rifle); this.rifleHand = 'holster'; }
      if (this.rifleHand !== 'holster') return false;
      this.rifle.visible = false;
      this.rifleGone = true;
    } else {
      if (!this.rifleGone) return false;
      this.rifleGone = false;
      this.rifle.visible = true;
      this.drawNow();
    }
    return true;
  }
  get helmetBusy() { return !!this._helm; }
  // Take the helmet off (onto the hip) or put it back on, with the left hand. Returns false if it can't now.
  toggleHelmet() {
    if (!this.helmet || this._helm || this._band || this.rifleHand !== 'right') return false;
    this._helm = { t: 0, off: this.helmetOn, held: false, placed: false, from: null };
    return true;
  }

  _updateHelmet(dt) {
    const hk = this._hook;
    if (!hk) return;
    // The hanging strap: a damped pendulum pushed by the hips' acceleration.
    const pos = hk.hook.getWorldPosition(_b1);
    if (hk.lastPos && dt > 0) {
      const v = _b2.subVectors(pos, hk.lastPos).divideScalar(dt);
      const a = _b3.subVectors(v, hk.lastVel).divideScalar(dt);
      hk.lastVel.copy(v);
      // Into the hips' yaw frame: forward / sideways acceleration tilts it back / out.
      const hq = this.bones.Hips.getWorldQuaternion(_q3);
      const f = _b4.set(0, 0, 1).applyQuaternion(hq).setY(0).normalize();
      const r = _b5.crossVectors(UP, f);
      const tx = THREE.MathUtils.clamp(-a.dot(f) / 9.8, -0.6, 0.6), tz = THREE.MathUtils.clamp(a.dot(r) / 9.8, -0.6, 0.6);
      for (const [i, tgt] of [[0, tx], [1, tz]]) {
        const acc = -45 * (hk.ang.getComponent(i) - tgt) - 3.5 * hk.vel.getComponent(i);
        hk.vel.setComponent(i, hk.vel.getComponent(i) + acc * dt);
        hk.ang.setComponent(i, THREE.MathUtils.clamp(hk.ang.getComponent(i) + hk.vel.getComponent(i) * dt, -0.9, 0.9));
      }
      // Hang straight down in the world (only following the body's heading), then swing.
      const yawQ = _q1.setFromUnitVectors(_b6.set(0, 0, 1), f);
      const want = yawQ.multiply(_q2.setFromEuler(_e1.set(hk.ang.x, 0, hk.ang.y)));
      hk.swing.quaternion.copy(hk.hook.getWorldQuaternion(_q2).invert().multiply(want));
    } else hk.lastVel.set(0, 0, 0);
    hk.lastPos = (hk.lastPos || new THREE.Vector3()).copy(pos);
    hk.swing.updateMatrixWorld(true);

    const h = this._helm;
    if (!h) return;
    h.t += dt;
    const T = h.t;
    const ss = (a, c, v) => { const k = THREE.MathUtils.clamp((v - a) / (c - a), 0, 1); return k * k * (3 - 2 * k); };
    const spine = this.bones.Spine2;
    const Dir = (v, out) => out.copy(v).transformDirection(spine.matrixWorld);
    const g = this.helmet;
    // Points the hand goes to: the top of the helmet on the head, and the hook.
    const headTop = this.bones.Head.localToWorld(_b7.set(0, 0, 0)).add(_b8.set(0, 0.17, 0));
    const hookAt = hk.swing.localToWorld(_b8.set(-0.05, -0.17, 0));
    const [from, to] = h.off ? [headTop, hookAt] : [hookAt, headTop];
    // 0-0.35 s reach, 0.35-0.85 s carry, 0.85-1.0 s settle, hand back to the rifle by 1.2 s.
    const carry = ss(0.35, 0.85, T);
    const target = _b9.lerpVectors(from, to, carry);
    target.addScaledVector(Dir(_b6.set(-0.25, 0.1, 0.5), _b6), Math.sin(Math.PI * carry) * 0.35); // round the front of the body
    const w = Math.min(ss(0, 0.3, T), 1 - ss(0.95, 1.2, T));
    this._armIK(this.bones.LeftArm, this.bones.LeftForeArm, this.bones.LeftHand, target, Dir(_b5.set(1, -0.6, 0.2), _b5).normalize(), w);
    if (!h.held && T >= 0.35) {
      // Grab it: it now moves with the hand.
      h.held = true;
      this.bones.LeftHand.updateMatrixWorld(true);
      this.bones.LeftHand.attach(g);
      if (h.off) this._setHairUnderHelmet(false);
      for (const o of hk.parts) o.visible = true; // the hook is always on the belt once used
    }
    if (h.held && !h.placed && T >= 0.85) {
      h.placed = true;
      (h.off ? hk.swing : this.bones.Head).attach(g);
      h.from = { pos: g.position.clone(), quat: g.quaternion.clone() };
    }
    if (h.placed) {
      // Settle into place on the hook / on the head.
      const k = ss(0.85, 1.0, T);
      g.position.lerpVectors(h.from.pos, h.off ? HELMET_HOOK.helmetPos : this._helmetHome.pos, k);
      g.quaternion.slerpQuaternions(h.from.quat, h.off ? HELMET_HOOK.helmetQuat : this._helmetHome.quat, k);
      if (!h.off && T >= 0.95) this._setHairUnderHelmet(true);
    }
    if (T >= 1.2) {
      this.helmetOn = !h.off;
      this._helm = null;
    }
  }
  _setHairUnderHelmet(under) {
    for (const m of this._headMeshes ?? []) if (m.userData.underHelmet) m.visible = !under && !this._fp;
  }

  // The bag sits on the upper back, flap outwards, worn on both shoulders,
  // and follows the spine. Everything here is in the upper spine bone's own
  // frame, in metres: +Y up the spine, +Z out of the chest, +X to the left.
  _attachBag(bag) {
    const spine = this.bones.Spine2;
    if (!spine) return;
    this.play('idle', { fade: 0, restart: true });
    this.mixer.update(0);
    this.root.updateMatrixWorld(true);
    const pack = new THREE.Group();
    pack.scale.setScalar(1 / spine.getWorldScale(new THREE.Vector3()).x);
    spine.add(pack);

    const b = bag.clone();
    b.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // Flap to the back, top leaning back a little to follow the shoulder blades.
    b.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.2).multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI));
    const box = new THREE.Box3().setFromObject(bag);
    const size = box.getSize(new THREE.Vector3());
    b.scale.set(BAG_SIZE.width / size.x, BAG_SIZE.height / size.y, BAG_SIZE.depth / size.z);
    // Back panel 2.5 cm behind the shoulder blades' line, whatever the depth.
    b.position.set(0, -0.07, -0.055 - BAG_SIZE.depth / 2);
    pack.add(b);
    this._bagModel = b;

    // Two padded straps: from the top of the bag over each shoulder, down the
    // chest, and back under the arm to the bag's lower corner.
    const web = webbingTextures();
    const mat = new THREE.MeshStandardMaterial({ map: web.map, bumpMap: web.bump, bumpScale: 1.5, roughness: 0.92, side: THREE.DoubleSide });
    // Plastic side-release buckle on the chest, and a metal slider lower down.
    const buckleMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1a, roughness: 0.55 });
    const sliderMat = new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 0.35, metalness: 0.8 });
    const buckleGeo = new THREE.BoxGeometry(0.05, 0.034, 0.009);
    const sliderGeo = new THREE.BoxGeometry(0.05, 0.012, 0.006);
    for (const sx of [1, -1]) {
      const pts = STRAP_PATH.map(([x, y, z]) => new THREE.Vector3(x * sx, y, z));
      const curve = new THREE.CatmullRomCurve3(pts);
      const strap = new THREE.Mesh(strapGeometry(curve, 0.042), mat);
      strap.castShadow = true;
      pack.add(strap);
      for (const [at, geo, m] of [[0.47, buckleGeo, buckleMat], [0.6, sliderGeo, sliderMat]]) {
        const piece = new THREE.Mesh(geo, m);
        const p = curve.getPointAt(at), t = curve.getTangentAt(at);
        const out = new THREE.Vector3(p.x * 0.6, p.y + 0.02, p.z - 0.02).normalize();
        out.addScaledVector(t, -out.dot(t)).normalize();
        piece.position.copy(p).addScaledVector(out, 0.004);
        piece.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(t, out), t, out));
        piece.castShadow = true;
        pack.add(piece);
      }
    }
    this.bag = pack;
  }

  _attachRifle(gun) {
    const model = this.model;
    const { RightHand: handR, LeftHand: handL, RightHandMiddle1: fingersR, LeftHandMiddle1: fingersL } = this.bones;
    const rifle = (this.rifle = gun ? gun.clone() : buildRifle());
    rifle.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.muzzle = rifle.getObjectByName('muzzle');
    if (!handR || !handL) return;

    // Reference pose: firing (rifle shouldered).
    const ref = this.actions.firing_rifle ? 'firing_rifle' : 'idle';
    this.play(ref, { fade: 0, restart: true });
    this.mixer.update(0.3);
    model.updateMatrixWorld(true);
    const pR = handR.getWorldPosition(new THREE.Vector3());
    const pL = handL.getWorldPosition(new THREE.Vector3());
    const grip = fingersR ? pR.clone().lerp(fingersR.getWorldPosition(new THREE.Vector3()), 0.5) : pR.clone();

    const fwd = new THREE.Vector3(Math.sin(RIFLE_YAW), 0, Math.cos(RIFLE_YAW));
    const side = new THREE.Vector3().crossVectors(UP, fwd);
    const qWorld = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, UP, fwd));

    rifle.scale.setScalar(1 / handR.getWorldScale(new THREE.Vector3()).x);
    rifle.quaternion.copy(handR.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(qWorld));
    rifle.position.copy(handR.worldToLocal(grip.clone().addScaledVector(UP, -0.03)));
    handR.add(rifle);
    rifle.updateMatrixWorld(true);
    this.handR = handR;
    this.handL = handL;
    this._rifleHome = { pos: rifle.position.clone(), quat: rifle.quaternion.clone() };
    this.rifleHand = 'right';

    // Left hand grip: turn the reference hand by the same amount the rifle
    // was turned away from the old hand-to-hand line, then remember it
    // relative to the rifle.
    const oldDir = pL.clone().sub(grip).setY(0).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(oldDir, new THREE.Vector3(fwd.x, 0, fwd.z).normalize());
    const handQ = turn.multiply(handL.getWorldQuaternion(new THREE.Quaternion()));
    const rq = rifle.getWorldQuaternion(new THREE.Quaternion());
    const palmW = fingersL ? fingersL.getWorldPosition(new THREE.Vector3()).lerp(pL, 0.45).sub(pL) : new THREE.Vector3();
    const handQinv = handL.getWorldQuaternion(new THREE.Quaternion()).invert();
    const point = rifle.getObjectByName('gripL') ? rifle.getObjectByName('gripL').position.clone() : FRONT_GRIP.clone();
    this._leftGrip = {
      rel: rq.clone().invert().multiply(handQ), // hand rotation relative to the rifle
      palm: palmW.applyQuaternion(handQinv), // wrist -> palm, in hand space (world scale)
      point,
    };
    rifle.userData.gun = 'm416';
    rifle.userData.gripL = point.clone();

    this.play('idle', { fade: 0, restart: true });
    this.mixer.update(0);

    // Muzzle flash (hidden until firing).
    this.flash = createMuzzleFlash();
    this.flashLight = new THREE.PointLight(0xffb060, 0, 6, 1.5);
    this.muzzle.add(this.flash.group, this.flashLight);
    this.flashLight.position.z = 0.05;
    this.flashTime = 0;
  }
}
