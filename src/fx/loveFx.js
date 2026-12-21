// The Love Shotgun's effects (weapons/gunfx.js uses them for every 'shotgun' shot, yours and others'), from the
// pack's own effect parts (public/models/shotgun-fx.glb, the LoveShotgun_FX_Parts.glb as it came):
//  - bursts: Burst_<Colour>, a glowing flower that opens into a ring, stretches into dashes and breaks apart with
//    sparks, played by its own 0.5 s clip of the same name. It lies in its own XY plane, so each copy is turned
//    to face the camera. At the muzzle: one at scale 0.6 and two smaller ones in other colours, a moment later
//    and a few cm off. Where a shot lands on someone: one at full size (about a 0.28 m ring) and three smaller;
//    on anything else: a small one.
//  - pellets: Pellet_<Colour>, little glowing slugs (their +X along the flight), flown out from the muzzle.
// Nothing is shown until the file has loaded (load()); copies are made as needed and kept for reuse.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const LOVE_COLOURS = ['Cyan', 'Lime', 'Yellow', 'Magenta', 'Violet', 'Orange'];
const BURST_LIFE = 0.55; // s
const PELLET_SPEED = 60; // m/s
const MAX_BURSTS = 40, MAX_PELLETS = 60;
const _q = new THREE.Quaternion(), _x = new THREE.Vector3(1, 0, 0), _v = new THREE.Vector3();
const pick = (a) => a[(Math.random() * a.length) | 0];

export class LoveFx {
  constructor(scene) {
    this.scene = scene;
    this.src = null; // { bursts: {colour: Object3D}, pellets: {colour: Object3D}, clips: {colour: AnimationClip} }
    this.free = { burst: {}, pellet: {} };
    this.bursts = []; // { obj, mixer, colour, t, delay, at, scale }
    this.pellets = []; // { obj, colour, pos, dir, left }
  }
  load(loader = new GLTFLoader()) {
    return (this._p ??= loader.loadAsync('/models/shotgun-fx.glb').then((g) => {
      const S = { bursts: {}, pellets: {}, clips: {} };
      for (const c of LOVE_COLOURS) {
        S.bursts[c] = g.scene.getObjectByName('Burst_' + c);
        S.pellets[c] = g.scene.getObjectByName('Pellet_' + c);
        S.clips[c] = g.animations.find((a) => a.name === 'Burst_' + c);
      }
      // Glowing: bright, not darkened by the light or the tone mapping, no shadows.
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = false;
        o.frustumCulled = false;
        for (const m of [].concat(o.material)) { m.toneMapped = false; if (m.emissive) m.emissiveIntensity = 1.6; }
      });
      this.src = S;
    }).catch((e) => { console.warn('love fx', e); }));
  }
  // A burst at `at` (world), `scale` 1 = a 0.28 m ring, of `colour` (random if not given), after `delay` s.
  burst(at, scale = 1, colour = null, delay = 0) {
    if (!this.src) return;
    if (this.bursts.length >= MAX_BURSTS) this._endBurst(this.bursts.shift());
    colour ??= pick(LOVE_COLOURS);
    let b = this.free.burst[colour]?.pop();
    if (!b) {
      const obj = this.src.bursts[colour]?.clone(true);
      if (!obj) return;
      const mixer = new THREE.AnimationMixer(obj), clip = this.src.clips[colour];
      b = { obj, mixer, action: clip ? mixer.clipAction(clip) : null, colour };
      if (b.action) { b.action.setLoop(THREE.LoopOnce, 1); b.action.clampWhenFinished = true; }
    }
    b.t = 0; b.delay = delay; b.at = at.clone(); b.scale = scale;
    b.obj.visible = false;
    this.scene.add(b.obj);
    this.bursts.push(b);
  }
  // The muzzle's: a burst and two smaller ones in other colours, a moment later and a little off.
  muzzle(at, dir) {
    const first = pick(LOVE_COLOURS);
    this.burst(_v.copy(at).addScaledVector(dir, 0.08), 0.6, first);
    for (let i = 0; i < 2; i++) {
      const c = pick(LOVE_COLOURS.filter((x) => x !== first));
      const off = new THREE.Vector3((Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.08);
      this.burst(off.add(at).addScaledVector(dir, 0.1 + i * 0.05), 0.3 + Math.random() * 0.1, c, 0.05 + Math.random() * 0.1);
    }
  }
  // A hit: on someone, a big burst and three smaller round it; on anything else, one small one.
  hit(at, onBody) {
    if (!onBody) { this.burst(at, 0.3 + Math.random() * 0.15); return; }
    const first = pick(LOVE_COLOURS);
    this.burst(at, 1, first);
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.07 + Math.random() * 0.05;
      const p = at.clone().add(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, (Math.random() - 0.5) * r));
      this.burst(p, 0.4 + Math.random() * 0.15, pick(LOVE_COLOURS.filter((x) => x !== first)), 0.05 + Math.random() * 0.12);
    }
  }
  // A pellet from `start` along `dir`, `dist` m (to what it hits).
  pellet(start, dir, dist) {
    if (!this.src) return;
    if (this.pellets.length >= MAX_PELLETS) this._endPellet(this.pellets.shift());
    const colour = pick(LOVE_COLOURS);
    const obj = this.free.pellet[colour]?.pop() ?? this.src.pellets[colour]?.clone(true);
    if (!obj) return;
    obj.quaternion.setFromUnitVectors(_x, dir);
    obj.position.copy(start);
    obj.visible = true;
    this.scene.add(obj);
    this.pellets.push({ obj, colour, pos: start.clone(), dir: dir.clone(), left: Math.min(dist, 60) });
  }
  update(dt, camera) {
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      if (b.delay > 0) { b.delay -= dt; continue; }
      if (b.t === 0) { b.obj.visible = true; b.action?.reset().play(); }
      b.t += dt;
      b.mixer.update(dt);
      b.obj.position.copy(b.at);
      b.obj.scale.setScalar(b.scale);
      b.obj.quaternion.copy(camera.quaternion); // (its XY plane facing the camera)
      if (b.t >= BURST_LIFE) { this.bursts.splice(i, 1); this._endBurst(b); }
    }
    for (let i = this.pellets.length - 1; i >= 0; i--) {
      const p = this.pellets[i], step = Math.min(p.left, PELLET_SPEED * dt);
      p.pos.addScaledVector(p.dir, step);
      p.left -= step;
      p.obj.position.copy(p.pos);
      if (p.left <= 0) { this.pellets.splice(i, 1); this._endPellet(p); }
    }
  }
  _endBurst(b) { b.obj.removeFromParent(); b.action?.stop(); (this.free.burst[b.colour] ??= []).push(b); }
  _endPellet(p) { p.obj.removeFromParent(); (this.free.pellet[p.colour] ??= []).push(p.obj); }
}
