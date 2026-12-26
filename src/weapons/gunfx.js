// Everything a rifle shot leaves behind: brass casings flying out of the
// right side, tracer streaks, dust puffs and holes where bullets land, gas
// at the muzzle and a smoke wisp from the barrel after a burst. Done for real:
// the bullets are thin glowing streaks, hot white at the head fading to orange
// down the tail, the brass is life-size, and a body hit is a puff of dark red
// mist out of the far side (BODY_MIST).
import * as THREE from 'three';
import { play } from '../fx/audio.js';
import { Pops, TILE } from '../fx/pop.js';
import { Impacts } from '../fx/impacts.js';
import { GUN_STYLE, HIT_STYLE } from '../fx/style.js';
import { MuzzleBeams } from '../fx/muzzleBeam.js';
import { FX_LOOK } from '../fx/fxLook.js';
import { ToastFx, TOAST_FX } from './toastFx.js';

const MAX_CASINGS = 60;
const CASING_R = 0.0048, CASING_L = 0.045; // 5.56 mm brass
const MAX_TRACERS = 32;
const TRACER_SPEED = 220; // m/s (much slower than a real bullet so the eye can follow it)
const TRACER_LEN = 2.4; // m: a thin glowing streak
// Your own rounds (own): every one of a rifle's (OWN_TRACER.guns) draws a full streak, `bold` times as wide and
// `len` m long, so you see where the burst goes.
const OWN_TRACER = { guns: ['tommy', 'smg', 'pistol'], bold: 1.6, len: 3.2 };
// Buckshot has no tracer: each pellet only shows as a faint 2.5 m blur out of the muzzle, flying
// faster than a tracer round.
const PELLET_SPEED = 400, PELLET_BLUR = 2.5;
const CASING_LIFE = 12, SHELL_LIFE = 40;
// The sound of a round going into what has none of its own (audio.js hit_<kind>): rock cracks like a wall, earth and grass thud.
// The player's barrel: each shot heats it `shot`, it cools `cool`/s; hot over `from` (a long burst), the air over it shimmers.
export const BARREL_HEAT = { shot: 0.045, cool: 0.09, from: 0.55 };
const HIT_SOUND = { stone: 'wall', dirt: 'fabric', grass: 'fabric' };
// A casing down on its side rolls on across its length: `keep` of its speed that way, slowing by `drag`/s, still
// under `stop` m/s.
const CASING_ROLL = { keep: 0.9, drag: 2.2, stop: 0.04 };
// The sound and the bounce of a casing landing, by what it lands on (main.js groundKind: the footsteps' surfaces).
const CASING_SOUND = {
  tile: { snd: 'tink', vol: 1, rate: 1, bounce: 1, roll: 1 }, metal: { snd: 'tink', vol: 1.1, rate: 1.12, bounce: 1, roll: 1 },
  wood: { snd: 'tink', vol: 0.7, rate: 0.78, bounce: 0.8, roll: 0.8 }, fabric: { snd: 'tink', vol: 0, rate: 1, bounce: 0.2, roll: 0.1 },
  grass: { snd: 'shellTap', vol: 0.35, rate: 1.3, bounce: 0.25, roll: 0.1 }, needles: { snd: 'shellTap', vol: 0.45, rate: 1.2, bounce: 0.35, roll: 0.25 },
};
// A burst lasts while shots come under a second apart.
const BURST_GAP = 0.18, HEAVY_GAP = 1;
// Ejection port on the Thompson, in gun space (origin at the pistol grip, barrel +Z, right = -X).
const EJECT_PORT = new THREE.Vector3(-0.028, 0.085, 0.07);
// A spent 12 gauge shell: red hull on a brass head, scaled from the 5.56 casing (about 2 x 1.6 the size).
const SHELL_SCALE = new THREE.Vector3(2.2, 1.55, 2.2);
const BRASS = new THREE.Color(0xe8b64c), HULL = new THREE.Color(0xa8231c);
const rand = (a, b) => a + Math.random() * (b - a);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1);
const Y = new THREE.Vector3(0, 1, 0);
const ROUND = [1, 0.74, 0.2], PLASMA = [0.45, 1, 0.12], WHITE = [1, 0.85, 0.7]; // (WHITE: the sniper's long streak) // bullet colours (the glow; the head is white-hot)
const DUST = [0.96, 0.88, 0.72], SMOKE = [1, 1, 1], DIRT = [0.62, 0.48, 0.33];
const TOON_CASING = 1.4; // cartoon casings: this much bigger
const BIG_BRASS = 1; // the brass at its real size
// Each gun's mark where its rounds go in: a glowing hole in its colour (fx/impacts.js glow).
export const HIT_GLOW = { tommy: { c: [1, 0.45, 0.08], size: 0.11 }, slime: { c: [0.5, 1, 0.15], size: 0.2 }, sniper: { c: [1, 0.6, 0.2], size: 0.15 } };
// A body hit's mist (_mist): how many puffs, their size (m), speed (m/s) and life (s), and colour.
const BODY_MIST = { n: 4, size: 0.13, speed: [1.2, 2.6], life: [0.28, 0.5], color: [0.32, 0.03, 0.03], alpha: 0.75 };
// Smoke building up over a burst (SMOKE_BUILD): each shot's puff grows bigger and thicker the longer the trigger
// is held (to full after `full` shots), and a burst of `haze` shots or more leaves a slow cloud hanging where the
// muzzle was, drifting off. (Not aiming down the sight: that stays clear.)
const SMOKE_BUILD = { full: 16, size: 1.3, alpha: 0.6, extra: 2, haze: 6 };
const LONG_BURST = 7; // shots: a burst this long leaves a curling wisp of smoke over the barrel
const _ts = new THREE.Vector3();
const SHORT_LEN = 0.45; // m: the bullets between two full streaks (GUN_STYLE.tracerEvery)
const WORDS = [TILE.POW, TILE.BAM];
// The slime gun's acid (acidMuzzle, acidBody): its green, a hotter yellow-green, the vapour's pale green; sizzle: s.
const ACID = { c: [0.45, 1, 0.1], hot: [0.8, 1, 0.3], vapour: [0.4, 0.9, 0.18], sizzle: 1.4 };

const TRACER_VERT = /* glsl */ `
attribute float aT;
attribute float aS;
attribute vec3 aC;
varying float vT;
varying float vS;
varying vec3 vC;
#include <fog_pars_vertex>
void main() {
  vT = aT; vS = aS; vC = aC;
  vec4 mvPosition = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const TRACER_FRAG = /* glsl */ `
varying vec3 vC;
varying float vT;
varying float vS;
#include <fog_pars_fragment>
void main() {
  // A tracer round, real: a thin glowing line, white-hot at its core and head, its colour round the edge,
  // fading away down the tail (added onto what's behind it: light, not paint).
  float across = abs(vS);
  float core = exp(-across * across * 7.0);
  float along = smoothstep(0.0, 0.9, vT) * (1.0 - smoothstep(0.97, 1.0, vT) * 0.5);
  vec3 c = mix(vC, vec3(1.0, 0.96, 0.86), core * core * (0.35 + 0.65 * vT)) * core * along * 1.6;
  gl_FragColor = vec4(c, 1.0);
}`;

export class GunFx {
  constructor(scene, effects) {
    this.scene = scene;
    this.fx = effects;

    // Brass casings (one instanced mesh).
    const geo = new THREE.CylinderGeometry(CASING_R, CASING_R, CASING_L, 8);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.16, emissive: 0x4a3008 }); // (shiny brass: a glint even in the shade)
    this.casingMesh = new THREE.InstancedMesh(geo, mat, MAX_CASINGS);
    this._casingMats = { real: mat, toon: new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x3a2a08 }) };
    this.casingMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CASINGS * 3), 3); // brass, or a red shell
    this.casingMesh.castShadow = true;
    this.casingMesh.count = 0;
    this.casingMesh.frustumCulled = false;
    scene.add(this.casingMesh);
    // Cartoon casings (GUN_STYLE.toonCasings): the same, drawn again a little bigger, inside out, in ink.
    this.casingInk = new THREE.InstancedMesh(geo.clone().scale(1.45, 1.18, 1.45), new THREE.MeshBasicMaterial({ color: 0x141414, side: THREE.BackSide }), MAX_CASINGS);
    this.casingInk.count = 0;
    this.casingInk.frustumCulled = false;
    scene.add(this.casingInk);
    this.casings = [];

    // Tracers: camera-facing streaks in one dynamic buffer.
    const tg = (this.tracerGeo = new THREE.BufferGeometry());
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_TRACERS * 12), 3).setUsage(THREE.DynamicDrawUsage));
    const aT = new Float32Array(MAX_TRACERS * 4), aS = new Float32Array(MAX_TRACERS * 4), idx = [];
    for (let i = 0; i < MAX_TRACERS; i++) {
      aT.set([0, 0, 1, 1], i * 4);
      aS.set([-1, 1, -1, 1], i * 4);
      const b = i * 4;
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    tg.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
    tg.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
    // Each streak's colour: a hot orange round, or the slime gun's green blob.
    tg.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(MAX_TRACERS * 12), 3).setUsage(THREE.DynamicDrawUsage));
    tg.setIndex(idx);
    tg.setDrawRange(0, 0);
    const tm = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
      vertexShader: TRACER_VERT, fragmentShader: TRACER_FRAG, fog: true, side: THREE.DoubleSide,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.tracerMesh = new THREE.Mesh(tg, tm);
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.renderOrder = 4;
    this.tracerMesh.visible = GUN_STYLE.tracers !== false; // (the rounds still fly unseen: their hits land on time)
    scene.add(this.tracerMesh);
    this.tracers = [];
    this.pops = new Pops(scene);
    this.smoke = new Pops(scene, 300, { soft: true }); // (soft, painted smoke and dust)
    this.sizzles = []; // (acid sizzling where the slime gun hit someone: acidBody)
    // Real hits on things (fx/impacts.js, GUN_STYLE.realHits): surfaceAt(p, dir) -> { normal, kind } tells what
    // was hit (main.js sets it); floorAt(x, z, y) where the bits land.
    this.impacts = new Impacts(scene, this.smoke);
    this.toast = new ToastFx(scene, this.pops, this.smoke); // (the Toastanator's slices of toast, flames and heat: weapons/toastFx.js)
    this.beams = new MuzzleBeams(scene); // (the flash's light in the smoke and dust in front of the gun: fx/muzzleBeam.js)
    this.surfaceAt = null;
    this.floorAt = null;
    this.groundKind = null; // (p) -> 'tile' | 'wood' | 'fabric' | 'grass' | 'needles' (main.js: the footsteps' surfaces) for the casings

    this.shots = 0; // bullets fired (every GUN_STYLE.tracerEvery-th one is a full streak)
    this.burst = 0; // shots in the current burst
    this.sinceShot = 99;
    this.wisp = 0; // seconds of barrel smoke left
    this.ads = 0; // how far the player is aiming down the sight (less smoke from their own gun)
    this.heat = 0; // how hot the player's barrel is (0..1: BARREL_HEAT): over `from`, the air over it shimmers (fx/heatHaze.js)
  }

  // A shot: from the muzzle (world) along dir, landing at `hit` (or null = sky).
  // opts: casing / smoke false for extra pellets of one shot; port: the gun's ejection port.
  // pellet: one buckshot pellet (no tracer, a small impact; the first one of a shot counts it,
  // makes the sound and the big cloud of smoke).
  // plasma: the slime gun's shot, a thick green blob and no casing. body: it lands on someone ('me': on you).
  // onLand(): called when the bullet gets there (the hit's reaction: fx/hits.js).
  // gun: whose round it is ('tommy', 'pistol', ...; by default from plasma), for its own mark where it lands.
  shot(rifle, muzzle, dir, hit, camera, { casing = true, smoke = true, port: portAt = EJECT_PORT, pellet = false, plasma = false, body = false, onLand = null, gun = null, own = false, toast = 0 } = {}) {
    gun ??= plasma ? 'slime' : 'tommy';
    // The Toastanator: a slice of toast (its stage: toast) instead of a round, weapons/toastFx.js; an unseen round
    // at the slice's speed still brings the hit's reaction as it lands (onLand).
    if (gun === 'toaster') {
      const start = muzzle.getWorldPosition(new THREE.Vector3()), dist = hit ? hit.distanceTo(start) : 300;
      if (this.tracers.length >= MAX_TRACERS) this.tracers.shift();
      this.tracers.push({ start, dir: dir.clone(), dist, traveled: 0.6, hit: null, onLand, seen: false, speed: TOAST_FX.speed, gun });
      this.toast.shot(start, dir, hit, toast, { body: !!body, aiming: own && this.ads > 0.5 });
      if (own) { this.sinceShot = 0; this.burst++; }
      return;
    }
    // (the barrel smoke after a burst is the player's own gun's: only their own shots count towards it, not
    // the soldiers' or other players' - those used to set the player's barrel smoking when they hadn't fired)
    if (own) {
      if (!plasma) this.heat = Math.min(1, this.heat + BARREL_HEAT.shot); // (the barrel heating up: its haze, main.js)
      if (casing || (pellet && smoke)) this.burst++;
      this.heavy = pellet;
      this.sinceShot = 0;
      this.wisp = 0;
    }
    const start = muzzle.getWorldPosition(new THREE.Vector3());
    // Tracer.
    if (this.tracers.length >= MAX_TRACERS) this.tracers.shift();
    const dist = hit ? hit.distanceTo(start) : 300;
    const every = Math.max(1, GUN_STYLE.tracerEvery | 0), n = (rifle.userData.tracerN = (rifle.userData.tracerN ?? -1) + 1);
    this.shots++;
    // (each gun counts its own rounds, so every third of yours streaks whatever the others fire)
    const white = gun === 'sniper'; // (every sniper round draws a long white streak)
    const mine = own && !pellet && !plasma && OWN_TRACER.guns.includes(gun);
    const short = !white && !pellet && !plasma && !mine && n % every !== 0;
    const seen = white || mine || (!pellet && !short && (GUN_STYLE.tracerGuns ?? [gun]).includes(gun));
    this.tracers.push({ start, dir: dir.clone(), dist, traveled: 0.6, hit: hit ? hit.clone() : null, pellet, plasma, body, onLand, short, seen, white, loud: !pellet || smoke, gun, thin: own && this.ads > 0.5, bold: mine });
    // Smoke: a puff or two popping out of the muzzle; buckshot: a bigger cloud of them. Your own shots while
    // aiming down the sight (this.ads, 0..1, set by the game) make far less, so it doesn't hide the target.
    if (own && this.ads > 0.5) {
      if (smoke && (pellet || (this.shots & 3) === 1)) this.smoke.puffs(start.clone().addScaledVector(dir, 0.3), { n: 1, size: pellet ? 0.12 : 0.07, speed: 0.4, up: 0.5, life: 0.5, color: SMOKE, spread: 0.02, alpha: 0.25, grow: 2, drift: dir.clone().multiplyScalar(-0.4) });
    }
    else if (pellet && smoke) this.smoke.puffs(start.clone().addScaledVector(dir, 0.3), { n: 6, size: 0.3, speed: 2.2, up: 0.4, life: 1.4, color: SMOKE, alpha: 0.6, grow: 3, drift: dir.clone().multiplyScalar(1.2) });
    else if (smoke && GUN_STYLE.lightSmoke) { // one small puff, blown back past the shooter and up (bigger, and every shot, as a burst goes on)
      const h = own ? Math.min(1, this.burst / SMOKE_BUILD.full) : 0;
      if ((this.shots & 1) === 1 || h > 0.3) this.smoke.puffs(start.clone().addScaledVector(dir, 0.1), { n: 1 + Math.round(h * SMOKE_BUILD.extra * 0.5), size: 0.12 * (1 + h * SMOKE_BUILD.size), speed: 0.2, up: 0.35, life: 0.9 * (1 + h * 0.6), color: SMOKE, spread: 0.02 + h * 0.03, alpha: 0.5 * (1 + h * SMOKE_BUILD.alpha), grow: 3, drift: dir.clone().multiplyScalar(-0.9) });
    } else if (smoke) {
      const h = own ? Math.min(1, this.burst / SMOKE_BUILD.full) : 0;
      this.smoke.puffs(start.clone().addScaledVector(dir, 0.15), { n: 2 + Math.round(h * SMOKE_BUILD.extra), size: 0.14 * (1 + h * SMOKE_BUILD.size), speed: 0.6, up: 0.35, life: 1 * (1 + h * 0.6), color: SMOKE, spread: 0.04 + h * 0.04, alpha: 0.55 * (1 + h * SMOKE_BUILD.alpha), grow: 3, drift: dir.clone().multiplyScalar(0.8) });
    }
    if (own) { this._hazeAt = start; this._hazeDir = dir.clone(); this._hazeOk = this.ads <= 0.5 && !plasma; }
    // The flash lighting the air in front of the muzzle: more the more smoke hangs round it (and a burst's own).
    if (!plasma && (!pellet || smoke)) {
      let n = 0; for (const q of this.smoke.list) if (q.age > 0 && q.pos.distanceToSquared(start) < 4) n++;
      const haze = Math.min(1, n / 10 + (own ? Math.min(0.4, this.burst / 15) : 0.1));
      this.beams.flash(start, dir, haze, own && this.ads > 0.5 ? 0.35 : 1);
    }
    if (casing) this.eject(rifle, portAt);
    if (plasma) this.acidMuzzle(start, dir, own && this.ads > 0.5);
  }

  // The slime gun's shot: acid. Drops of green acid dribbling off the muzzle and falling, a spit of droplets out
  // with the blob, and a wisp of sizzling green vapour (less while aiming, so it doesn't hide the target).
  acidMuzzle(p, dir, aiming = false) {
    const at = p.clone().addScaledVector(dir, 0.05), k = aiming ? 0.4 : 1;
    for (let i = 0; i < Math.round(5 * k + Math.random()); i++) { // (dribbling off the barrel and dropping)
      this.pops.spawn({ pos: at.clone().add(new THREE.Vector3(rand(-0.02, 0.02), rand(-0.03, 0), rand(-0.02, 0.02))), vel: dir.clone().multiplyScalar(rand(0.2, 0.8)).add(new THREE.Vector3(rand(-0.2, 0.2), rand(-0.3, 0.2), rand(-0.2, 0.2))), gravity: -9, drag: 0.8, size: rand(0.05, 0.08), life: rand(0.5, 0.8), tile: TILE.BALL, color: ACID.c, pop: 0.1, hold: 0.8, delay: rand(0, 0.15) });
    }
    for (let i = 0; i < Math.round(6 * k); i++) { // (a spit of droplets out with the blob)
      const v = dir.clone().multiplyScalar(rand(4, 7)).add(new THREE.Vector3(rand(-0.9, 0.9), rand(-0.4, 0.9), rand(-0.9, 0.9)));
      this.pops.spawn({ pos: at.clone(), vel: v, gravity: -8, drag: 2.5, size: rand(0.04, 0.065), life: rand(0.3, 0.45), tile: TILE.BALL, color: ACID.hot, pop: 0.1, hold: 0.7 });
    }
    this.smoke.puffs(at, { n: aiming ? 1 : 3, size: aiming ? 0.06 : 0.12, speed: 0.35, up: 0.7, life: 1.1, color: ACID.vapour, spread: 0.04, alpha: aiming ? 0.3 : 0.7, grow: 3, drift: dir.clone().multiplyScalar(0.5) });
  }

  // Acid on someone (the slime gun's blob landing on a body): a burst of green goo, splatter flung out, drops
  // running off and falling, and green vapour sizzling up off the spot for a second or so (this.sizzles).
  acidBody(p, dir) {
    const out = p.clone().addScaledVector(dir, -0.1);
    this.pops.spawn({ pos: out, size: 0.6, life: 0.2, tile: TILE.RING, color: ACID.c, pop: 0.45, hold: 0.5 });
    this.pops.spawn({ pos: out, size: 0.45, life: 0.24, tile: TILE.STAR, rot: rand(0, 6), color: ACID.hot, pop: 0.3, hold: 0.55 });
    this.smoke.puffs(out, { n: 3, size: 0.16, speed: 0.6, up: 0.8, life: 1.1, color: ACID.vapour, spread: 0.06, alpha: 0.75, grow: 2.8 });
    for (let i = 0; i < 12; i++) { // (splatter, flung back out and falling)
      const v = dir.clone().multiplyScalar(-rand(0.5, 2)).add(new THREE.Vector3(rand(-2, 2), rand(0.5, 2.6), rand(-2, 2)));
      this.pops.spawn({ pos: out.clone(), vel: v, gravity: -9, drag: 1.2, size: rand(0.05, 0.1), life: rand(0.4, 0.65), tile: TILE.BALL, color: i % 3 ? ACID.c : ACID.hot, pop: 0.15, hold: 0.7 });
    }
    if (this.sizzles.length >= 12) this.sizzles.shift();
    this.sizzles.push({ p: out, t: ACID.sizzle, acc: 0 });
  }

  // A casing out of the ejection port, to the right, up and slightly back (a pump or
  // bolt throws its spent shell: shell true).
  eject(rifle, portAt = EJECT_PORT, { shell = false } = {}) {
    rifle.updateMatrixWorld(true);
    const port = rifle.localToWorld(portAt.clone());
    const rq = rifle.getWorldQuaternion(new THREE.Quaternion());
    const vel = new THREE.Vector3(rand(-3.2, -2.3), rand(1.2, 2.2), rand(-0.6, 0.1)).applyQuaternion(rq);
    if (this.casings.length >= MAX_CASINGS) this.casings.shift();
    this.casings.push({
      pos: port, vel, q: rq.clone().multiply(_q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)),
      spin: new THREE.Vector3(rand(-30, 30), rand(-30, 30), rand(-30, 30)).multiplyScalar(shell ? 0.5 : 1), age: 0, rest: false, bounces: 0, shell,
    });
  }

  // A blast at `at`: spent casings and shells lying within r m are flung out and up again (main.js blastFeel).
  blastPush(at, r = 6) {
    for (const c of this.casings) {
      const dx = c.pos.x - at.x, dz = c.pos.z - at.z, d = Math.hypot(dx, dz);
      if (d > r) continue;
      const k = 1 - d / r, s = 2 + 7 * k;
      c.vel.set(dx / (d || 1) * s + rand(-0.5, 0.5), 2 + 5 * k * rand(0.6, 1), dz / (d || 1) * s + rand(-0.5, 0.5));
      c.rest = false; c.roll = null; c.bounces = 0; c.age = Math.min(c.age, 1);
      c.spin.set(rand(-30, 30), rand(-30, 30), rand(-30, 30));
    }
  }

  // Firing stopped (or a pause in the burst): let the barrel smoke.
  _endBurst() {
    // A long burst: a slow haze left hanging where the muzzle was, drifting off sideways and up.
    if (this.burst >= SMOKE_BUILD.haze && this._hazeOk && this._hazeAt) {
      const k = Math.min(1, this.burst / SMOKE_BUILD.full), side = new THREE.Vector3(-this._hazeDir.z, 0, this._hazeDir.x).multiplyScalar(0.25);
      this.smoke.puffs(this._hazeAt.clone().addScaledVector(this._hazeDir, 0.4), { n: 2 + Math.round(k * 3), size: 0.25 + k * 0.2, speed: 0.15, up: 0.25, life: 2.6 + k, color: SMOKE, spread: 0.18, alpha: 0.22 + k * 0.12, grow: 3.5, drift: side });
    }
    if (this.burst >= 3) this.wisp = this.heavy ? 2.2 : Math.min(1.6, 0.5 + this.burst * 0.06);
    // A long burst: a thicker wisp that curls up off the hot barrel for a few seconds.
    this.curl = !this.heavy && this.burst >= LONG_BURST ? Math.min(1, 0.55 + (this.burst - LONG_BURST) * 0.04) : 0;
    if (this.curl) { this.wisp = 2.6 + this.curl * 1.4; this._curlT = Math.random() * 6; }
    this.burst = 0;
  }

  // A pellet: a small dust puff and a twinkle, a small hole; only one of a shot's pellets is heard.
  _pelletImpact(p, camera, loud, dir) {
    if (GUN_STYLE.realHits) { const k = this._realHit(p, dir, true); if (loud) play('hit_' + k, { volume: 0.55, rate: 0.9, pos: p, camera, wet: 0.3, echo: 0.1 }); return; }
    const at = new THREE.Vector3(p.x, p.y + 0.06, p.z);
    this.smoke.puffs(at, { n: 2, size: 0.14, speed: 0.8, up: 0.7, life: 0.9, color: DUST, spread: 0.05, alpha: 0.7, grow: 2.6 });
    this.pops.spawn({ pos: at, size: 0.16, life: 0.18, tile: TILE.TWINKLE, rot: rand(0, 1), pop: 0.35, hold: 0.4 });
    if (p.y < 0.05) this.fx.holes.add(p, rand(0.035, 0.055));
    if (loud) play('hit', { volume: 0.55, rate: 0.85, pos: p, camera, wet: 0.2, echo: 0.1 });
  }

  // A bullet into the ground (or a wall): a ring of dust puffs popping out, a small star and a hole.
  _impact(p, camera, dir, gun = 'tommy') {
    if (GUN_STYLE.realHits) { const k = this._realHit(p, dir, false, gun); play('hit_' + k, { volume: 0.55, pos: p, camera, wet: 0.3, echo: 0.1 }); return; }
    const at = new THREE.Vector3(p.x, p.y + 0.1, p.z);
    if (GUN_STYLE.dirtChips) { // chips of dirt arcing out, one quick puff and a ring of dust
      for (let i = 0; i < 5; i++) {
        const a = rand(0, Math.PI * 2), sp = rand(1, 2.4);
        this.pops.spawn({ pos: at, vel: new THREE.Vector3(Math.cos(a) * sp, rand(2.2, 3.8), Math.sin(a) * sp), gravity: -11, size: rand(0.1, 0.15), life: rand(0.5, 0.65), tile: TILE.CHIP, spin: rand(-12, 12), color: DIRT, pop: 0.1, hold: 0.75 });
      }
      this.smoke.puffs(at, { n: 2, size: 0.25, speed: 0.4, up: 0.7, life: 1, color: DUST, spread: 0.04, alpha: 0.75, grow: 2.6 });
      this.pops.spawn({ pos: new THREE.Vector3(p.x, p.y + 0.04, p.z), size: 0.55, life: 0.25, tile: TILE.RING, color: DUST, pop: 0.6, hold: 0.6 });
      if (p.y < 0.05) this.fx.holes.add(p, rand(0.08, 0.13));
      play('hit', { volume: 0.5, pos: p, camera, wet: 0.2, echo: 0.1 });
      return;
    }
    this.smoke.puffs(at, { n: 4, size: 0.3, speed: 1.4, up: 1.1, life: 1.1, color: DUST, alpha: 0.75, grow: 2.6 });
    this.pops.spawn({ pos: at, size: 0.5, life: 0.22, tile: TILE.STAR, rot: rand(0, 6), pop: 0.3, hold: 0.45 });
    if (p.y < 0.05) this.fx.holes.add(p, rand(0.08, 0.13));
    play('hit', { volume: 0.5, pos: p, camera, wet: 0.2, echo: 0.1 });
  }

  // gun: its own mark on top (HIT_GLOW): the Thompson's chunky splinters, the pistol's plasma splash, a glowing hole.
  _realHit(p, dir, small, gun = null) {
    const s = this.surfaceAt?.(p, dir) ?? { normal: new THREE.Vector3(0, 1, 0), kind: 'floor' };
    this.impacts.hit(p, s.normal, s.kind, dir, small, { chunky: gun === 'tommy' || gun === 'smg', thin: this._thin });
    if (gun === 'slime') this.plasmaSplash(p, s.normal); // (no slime gun now: the pistol fires real rounds)
    if (gun === 'slime' && !small) this.impacts.glow(p, s.normal, HIT_GLOW[gun].c, HIT_GLOW[gun].size * rand(0.85, 1.15));
    return HIT_SOUND[s.kind] ?? s.kind; // (for its sound: audio.js hit_<kind>)
  }

  // The slime gun's blob splashing on a surface: a flat ring of green goo and blobs of slime flung out.
  plasmaSplash(p, n) {
    const at = p.clone().addScaledVector(n, 0.04), c = [0.5, 1, 0.15];
    this.pops.spawn({ pos: at, size: 0.55, life: 0.22, tile: TILE.RING, color: c, pop: 0.5, hold: 0.5 });
    this.pops.spawn({ pos: at, size: 0.35, life: 0.16, tile: TILE.STAR, rot: rand(0, 6), color: [0.8, 1, 0.55], pop: 0.3, hold: 0.4 });
    for (let i = 0; i < 6; i++) {
      const v = _v.randomDirection().addScaledVector(n, 1.4).normalize().multiplyScalar(rand(1.8, 3.2));
      this.pops.spawn({ pos: at, vel: v.clone(), gravity: -6, drag: 1.5, size: rand(0.07, 0.11), life: rand(0.3, 0.45), tile: TILE.BALL, color: c, pop: 0.2, hold: 0.6 });
    }
  }

  // A bullet into someone: a star bursting out with a ring and a "POW!" (or "BAM!", the plasma's "ZAP!")
  // bubble that pops up beside it. On you (body 'me'): nothing on the body (the screen's hit marks say so).
  // With HIT_STYLE.spark: instead, a spray of spikes out of the far side, turned the way the bullet flew.
  _bodyImpact(p, plasma, me, dir, camera) {
    if (me) return;
    if (plasma) this.acidBody(p, dir);
    else this._mist(p, dir);
    if (HIT_STYLE.spark) {
      // The bullet's way across the screen, for the spray's angle.
      const a = _v.copy(p).project(camera), b = _v2.copy(p).addScaledVector(dir, 0.5).project(camera);
      const ang = Math.atan2((b.y - a.y) * innerHeight, (b.x - a.x) * innerWidth);
      const out = p.clone().addScaledVector(dir, -0.12); // (on the near side, so the body doesn't hide it)
      this.pops.spawn({ pos: out, size: 0.95, life: 0.16, tile: TILE.SPARK, rot: ang, pop: 0.35, hold: 0.5, color: plasma ? [0.6, 1, 0.3] : [1, 1, 1] });
      for (let i = 0; i < 2; i++) {
        const v = dir.clone().multiplyScalar(rand(2, 3.5)).add(new THREE.Vector3(rand(-1, 1), rand(0.3, 1.5), rand(-1, 1)));
        this.pops.spawn({ pos: out, vel: v, drag: 5, size: 0.16, life: 0.24, tile: TILE.TWINKLE, rot: rand(0, 1), pop: 0.3, hold: 0.4 });
      }
    }
    if (HIT_STYLE.words) this._words(p, plasma);
  }

  // A round into someone, real: a quick puff of dark red mist out of the far side, the way it went, and a little
  // spray back out of the near side; gone in a moment (BODY_MIST).
  _mist(p, dir) {
    const M = BODY_MIST;
    for (let i = 0; i < M.n; i++) {
      const back = i === 0, v = dir.clone().multiplyScalar(back ? -rand(0.4, 0.8) : rand(...M.speed)).add(_v.set(rand(-0.5, 0.5), rand(-0.1, 0.5), rand(-0.5, 0.5)));
      this.smoke.spawn({ pos: p.clone().addScaledVector(dir, back ? -0.08 : 0.12), vel: v, drag: 6, gravity: -1.2, size: M.size * rand(0.7, 1.2) * (back ? 0.7 : 1), life: rand(...M.life), tile: Math.floor(rand(0, 4)), spin: rand(-1, 1), color: M.color, alpha: M.alpha, grow: 2.6 });
    }
  }

  _words(p, plasma) {
    this.pops.spawn({ pos: p, size: 0.6, life: 0.26, tile: TILE.STAR, rot: rand(0, 6), spin: rand(-3, 3), pop: 0.25, hold: 0.4, color: plasma ? [0.6, 1, 0.3] : [1, 1, 1] });
    this.pops.spawn({ pos: p, size: 0.7, life: 0.2, tile: TILE.RING, pop: 0.5, hold: 0.55 });
    this.pops.spawn({
      pos: p.clone().add(new THREE.Vector3(rand(-0.15, 0.15), rand(0.25, 0.4), rand(-0.15, 0.15))), vel: new THREE.Vector3(0, 0.6, 0), drag: 3,
      size: 0.95, life: 0.65, tile: plasma ? TILE.ZAP : WORDS[Math.floor(Math.random() * WORDS.length)], rot: rand(-0.25, 0.25), pop: 0.18, hold: 0.7,
    });
    for (let i = 0; i < 3; i++) {
      const a = rand(0, Math.PI * 2);
      this.pops.spawn({ pos: p, vel: new THREE.Vector3(Math.cos(a) * 2.2, rand(0.5, 2), Math.sin(a) * 2.2), drag: 4, size: 0.14, life: 0.3, tile: TILE.TWINKLE, rot: rand(0, 1), pop: 0.3, hold: 0.4 });
    }
  }

  update(dt, camera, muzzle) {
    this.clock = (this.clock ?? 0) + dt;
    this.beams.update(dt);
    this.toast.update(dt, camera);
    this.heat = Math.max(0, this.heat - BARREL_HEAT.cool * dt);
    // Acid sizzling where the slime gun hit someone: green vapour bubbling up, a drop now and then.
    for (let i = this.sizzles.length - 1; i >= 0; i--) {
      const z = this.sizzles[i];
      z.t -= dt; z.acc += dt * 14 * Math.max(0.2, z.t / ACID.sizzle);
      while (z.acc > 1) {
        z.acc--;
        const at = z.p.clone().add(new THREE.Vector3(rand(-0.08, 0.08), rand(-0.1, 0.06), rand(-0.08, 0.08)));
        if (Math.random() < 0.7) this.smoke.spawn({ pos: at, vel: new THREE.Vector3(rand(-0.15, 0.15), rand(0.5, 0.9), rand(-0.15, 0.15)), drag: 1.5, gravity: 0.3, size: rand(0.07, 0.12), life: rand(0.7, 1), tile: Math.floor(Math.random() * 4), color: ACID.vapour, alpha: 0.7, grow: 2.6 });
        else this.pops.spawn({ pos: at, vel: new THREE.Vector3(0, rand(-0.2, 0), 0), gravity: -7, size: rand(0.03, 0.05), life: 0.5, tile: TILE.BALL, color: ACID.c, pop: 0.1, hold: 0.8 });
      }
      if (z.t <= 0) this.sizzles.splice(i, 1);
    }
    // Burst ended?
    this.sinceShot += dt;
    if (this.burst && this.sinceShot > (this.heavy ? HEAVY_GAP : BURST_GAP)) this._endBurst();

    // Barrel smoke wisp: thin smoke curling up from the muzzle.
    if (this.wisp > 0 && muzzle && this.ads > 0.5) this.wisp = 0; // (none while aiming down the sight)
    if (this.wisp > 0 && muzzle) {
      this.wisp -= dt;
      if (this.wisp <= 0) this.curl = 0;
      this._wispAcc = (this._wispAcc || 0) + dt * (this.curl ? 16 : 12) * Math.min(1, this.wisp);
      const mp = muzzle.getWorldPosition(_v);
      while (this._wispAcc > 1) { // little puffs rising off the barrel
        this._wispAcc -= 1;
        if (this.curl) { // (a long burst: a thicker wisp, its puffs swung round and round so the column curls)
          const a = (this._curlT += 0.55), r = 0.12 + 0.08 * Math.sin(a * 0.37);
          this.smoke.spawn({
            pos: mp.clone(), vel: new THREE.Vector3(Math.cos(a) * r, rand(0.3, 0.45), Math.sin(a) * r), drag: 0.6,
            size: rand(0.07, 0.1) * (0.8 + this.curl * 0.4), life: rand(1.8, 2.4), tile: Math.floor(rand(0, 4)), spin: rand(-0.8, 0.8), color: FX_LOOK.smoke.barrel, alpha: 0.42 + this.curl * 0.15, grow: 4.5,
          });
        } else this.smoke.spawn({
          pos: mp.clone(), vel: new THREE.Vector3(rand(-0.06, 0.06), rand(0.35, 0.6), rand(-0.06, 0.06)), drag: 0.8,
          size: rand(0.06, 0.09), life: rand(1.2, 1.7), tile: Math.floor(rand(0, 4)), spin: rand(-0.6, 0.6), color: FX_LOOK.smoke.barrel, alpha: 0.4, grow: 4,
        });
      }
    }

    // Casings: fly, bounce with a clink, then lie on their side.
    const cs = this.casings;
    for (let i = cs.length - 1; i >= 0; i--) {
      const c = cs[i];
      c.age += dt;
      if (c.age > (c.shell ? SHELL_LIFE : CASING_LIFE)) { cs.splice(i, 1); continue; }
      if (c.rest) continue;
      const r = (c.shell ? CASING_R * SHELL_SCALE.x : CASING_R * BIG_BRASS) * (GUN_STYLE.toonCasings ? TOON_CASING * 1.45 : 1);
      // (the floor under it: the tiles, a building's upper floor, a hill; worked out again as it moves)
      if (c.floor === undefined || Math.abs(c.pos.x - c.fx) + Math.abs(c.pos.z - c.fz) > 0.15) {
        const f = this.floorAt ? this.floorAt(c.pos.x, c.pos.z, c.pos.y + 0.3) : 0;
        c.floor = Number.isFinite(f) ? f : 0; c.fx = c.pos.x; c.fz = c.pos.z;
      }
      // Rolling on its side (CASING_ROLL): across its length, slowing, curving a little (brass is tapered), a faint
      // clink now and then; off an edge it drops again.
      if (c.roll) {
        const R = c.roll, sp = R.v.length();
        c.pos.addScaledVector(R.v, dt);
        R.v.applyAxisAngle(Y, R.curve * dt).multiplyScalar(Math.exp(-CASING_ROLL.drag * dt));
        c.q.premultiply(_q.setFromAxisAngle(R.axis.set(R.v.z, 0, -R.v.x).normalize(), -sp / r * dt));
        if (c.pos.y - r > c.floor + 0.04) { c.vel.copy(R.v); c.roll = null; continue; } // (off the edge)
        c.pos.y = c.floor + r;
        if ((R.tick -= dt) <= 0 && sp > 0.12) { R.tick = rand(0.12, 0.3); if (R.loud) play('tink', { volume: Math.min(0.12, sp * 0.1), rate: rand(1.25, 1.45), pos: c.pos, camera, wet: 0.2, echo: 0 }); }
        if (sp < CASING_ROLL.stop) { c.roll = null; c.rest = true; }
        continue;
      }
      c.vel.y -= 9.8 * dt;
      c.pos.addScaledVector(c.vel, dt);
      c.q.multiply(_q.setFromEuler(new THREE.Euler(c.spin.x * dt, c.spin.y * dt, c.spin.z * dt))).normalize();
      if (c.pos.y < c.floor + r) {
        c.pos.y = c.floor + r;
        // What it lands on (CASING_SOUND): brass rings on tile and metal, knocks on wood, all but silent in grass or on a sofa.
        const kind = this.groundKind ? this.groundKind(c.pos) : 'tile', S = CASING_SOUND[kind] ?? CASING_SOUND.tile;
        if (c.bounces < 4 && Math.abs(c.vel.y) > 0.45 && S.vol > 0) {
          if (c.shell) play('shellTap', { volume: Math.min(0.4, Math.abs(c.vel.y) * 0.14) * S.vol, rate: rand(0.92, 1.08) * S.rate, pos: c.pos, camera, wet: 0.12, echo: 0 }); // plastic: a dull tap
          else play(S.snd, { volume: Math.min(0.5, Math.abs(c.vel.y) * 0.16) * (c.bounces ? 0.65 : 1) * S.vol, rate: rand(0.94, 1.08) * S.rate, pos: c.pos, camera, wet: 0.25, echo: 0 }); // brass on the floor
        }
        c.bounces++;
        if (Math.abs(c.vel.y) > 0.55 && S.bounce > 0) {
          c.vel.y = -c.vel.y * (c.shell ? 0.35 : 0.48) * S.bounce; // (brass: a lively bounce or three on hard floors, hardly any on soft)
          c.vel.x *= c.shell ? 0.5 : 0.62;
          c.vel.z *= c.shell ? 0.5 : 0.62;
          c.spin.multiplyScalar(c.shell ? 0.5 : 0.7);
        } else {
          // Down on its side: cylinder axis level, keeping its heading; then rolling on across its length with what's
          // left of its speed (not a shotgun shell's square rim much, nor in grass), or lying still.
          const ax = _v.set(0, 1, 0).applyQuaternion(c.q).setY(0);
          const yaw = ax.lengthSq() > 1e-6 ? Math.atan2(ax.x, ax.z) : rand(0, Math.PI * 2);
          c.q.setFromAxisAngle(Y, yaw).multiply(_q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
          const across = _v2.set(Math.cos(yaw), 0, -Math.sin(yaw)), v = c.vel.dot(across) * CASING_ROLL.keep * S.roll * (c.shell ? 0.4 : 1) + rand(-0.15, 0.15) * S.roll;
          if (Math.abs(v) > CASING_ROLL.stop * 2) c.roll = { v: across.clone().multiplyScalar(v), axis: new THREE.Vector3(), curve: rand(0.6, 1.6) * (Math.random() < 0.5 ? -1 : 1), tick: 0.1, loud: S.snd === 'tink' };
          else c.rest = true;
        }
      }
    }
    const toon = GUN_STYLE.toonCasings;
    this.casingMesh.material = toon ? this._casingMats.toon : this._casingMats.real;
    for (let i = 0; i < cs.length; i++) {
      _ts.copy(cs[i].shell ? SHELL_SCALE : _s).multiplyScalar((toon ? TOON_CASING : 1) * (cs[i].shell ? 1 : BIG_BRASS));
      this.casingMesh.setMatrixAt(i, _m.compose(cs[i].pos, cs[i].q, _ts));
      if (toon) this.casingInk.setMatrixAt(i, _m);
      this.casingMesh.setColorAt(i, cs[i].shell ? HULL : BRASS);
    }
    this.casingMesh.count = cs.length;
    this.casingInk.count = toon ? cs.length : 0;
    this.casingInk.instanceMatrix.needsUpdate = true;
    this.casingMesh.instanceMatrix.needsUpdate = true;
    this.casingMesh.instanceColor.needsUpdate = true;

    // Tracers.
    const pos = this.tracerGeo.getAttribute('position'), col = this.tracerGeo.getAttribute('aC');
    const P = pos.array, C = col.array;
    const camPos = camera.position;
    let n = 0;
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.traveled += (t.speed ?? (t.pellet ? PELLET_SPEED : TRACER_SPEED)) * dt;
      if (!t.landed && t.traveled >= t.dist) {
        t.landed = true;
        t.onLand?.();
        this._thin = !!t.thin; // (your own shot aimed down the sight: less dust where it lands)
        if (t.hit) t.body ? this._bodyImpact(t.hit, t.plasma, t.body === 'me', t.dir, camera) : t.pellet ? this._pelletImpact(t.hit, camera, t.loud, t.dir) : this._impact(t.hit, camera, t.dir, t.gun);
      }
      // The streak slides into the impact point, then is gone.
      if (t.traveled - (t.pellet ? 0 : t.short ? SHORT_LEN : t.white ? 7 : t.bold ? OWN_TRACER.len : TRACER_LEN) >= t.dist) this.tracers.splice(i, 1);
    }
    for (const t of this.tracers) {
      // Buckshot: only a thin blur out of the muzzle, for the first two frames.
      if (t.pellet && (t.drawn = (t.drawn || 0) + 1) > 2) continue;
      if (!t.seen) continue; // (unseen rounds only land)
      const reach = t.pellet ? Math.min(t.dist, PELLET_BLUR) : Math.min(t.traveled, t.dist);
      const head = _v.copy(t.start).addScaledVector(t.dir, reach);
      const tail = _v2.copy(t.start).addScaledVector(t.dir, t.pellet ? 0.4 : Math.min(t.dist, Math.max(0.5, t.traveled - (t.short ? SHORT_LEN : t.white ? 7 : t.bold ? OWN_TRACER.len : TRACER_LEN))));
      const width = (t.pellet ? 0.008 : 0.028 + head.distanceTo(camPos) * 0.0022) * (t.plasma ? 1.5 : t.short ? 0.6 : t.white ? 0.5 : t.bold ? OWN_TRACER.bold : 1); // stays visible far away
      const c = t.plasma ? PLASMA : t.white ? WHITE : ROUND;
      if (!t.pellet) this.pops.once(head, 0.07 + head.distanceTo(camPos) * 0.004, TILE.BALL, c); // (round from the front too)
      for (let k = 0; k < 4; k++) C.set(c, n * 12 + k * 3);
      const side = new THREE.Vector3().crossVectors(t.dir, new THREE.Vector3().subVectors(camPos, head)).normalize().multiplyScalar(width);
      const o = n * 12;
      P[o] = tail.x - side.x; P[o + 1] = tail.y - side.y; P[o + 2] = tail.z - side.z;
      P[o + 3] = tail.x + side.x; P[o + 4] = tail.y + side.y; P[o + 5] = tail.z + side.z;
      P[o + 6] = head.x - side.x; P[o + 7] = head.y - side.y; P[o + 8] = head.z - side.z;
      P[o + 9] = head.x + side.x; P[o + 10] = head.y + side.y; P[o + 11] = head.z + side.z;
      n++;
    }
    pos.needsUpdate = col.needsUpdate = true;
    this.tracerGeo.setDrawRange(0, n * 6);
    this.pops.update(dt, camera);
    this.impacts.update(dt, this.floorAt);
    this.smoke.update(dt, camera);
  }
}
