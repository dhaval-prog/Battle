// The soldier: model + animation mixer + rifle + muzzle flash.
// Knows how to play clips (looping or one-shot) with smooth cross-fades.
import * as THREE from 'three';
import { buildRifle } from './rifle.js';

export const HAIR_COLOUR = 0xbdae8c;

export class Character {
  // opts.gun: a gun model (barrel +Z, origin at the pistol grip, 'muzzle' child).
  constructor(gltf, { gun = null } = {}) {
    this.root = new THREE.Group(); // moved/turned by the controller
    this.model = gltf.scene;
    this.root.add(this.model);
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false; // skinned meshes move outside their bind-pose bounds
      // Materials come ready from tools/convert (PBR + cut-out hair).
      for (const m of [].concat(o.material)) m.color?.setRGB(1, 1, 1);
      // Hair colour (the hair texture is near-white strands, so this tints it).
      if (/hair/i.test(o.name)) {
        o.material = o.material.clone();
        o.material.color.set(HAIR_COLOUR);
        // The texture has pink streaks; greyscale it so the colour is even.
        const map = o.material.map;
        if (map?.image) {
          const img = map.image;
          const c = document.createElement('canvas');
          c.width = img.width;
          c.height = img.height;
          const g = c.getContext('2d');
          g.filter = 'grayscale(1)';
          g.drawImage(img, 0, 0);
          const grey = map.clone();
          grey.image = c;
          grey.needsUpdate = true;
          o.material.map = grey;
        }
      }
    });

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

    this.play('idle', { fade: 0 });
    this.mixer.update(0);
    this._attachRifle(gun);
  }

  // Visual centre of the body (upper spine). The rifle stance shifts and turns
  // the body away from the root, so cameras frame this instead of the root.
  getCenter(target) {
    this.chest ??= this.model.getObjectByName('mixamorig1Spine2') || this.root;
    return this.chest.getWorldPosition(target);
  }

  has(name) {
    return !!this.actions[name];
  }

  // opts: fade (s), once (bool), timeScale, onDone (once only), restart
  play(name, opts = {}) {
    const next = this.actions[name];
    if (!next) return false;
    const { fade = 0.2, once = false, timeScale = 1, onDone = null, restart = false } = opts;
    next.timeScale = timeScale;
    if (next === this.current && !restart) return true;
    next.reset();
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

  update(dt) {
    this.mixer.update(dt);
    if (this.flashTime > 0) {
      this.flashTime -= dt;
      this.flash.visible = this.flashTime > 0;
      this.flashLight.intensity = this.flash.visible ? 6 : 0;
    }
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
    this.flashTime = 0.05;
    this.flash.visible = true;
    this.flash.rotation.z = Math.random() * Math.PI;
    this.flash.scale.setScalar(0.8 + Math.random() * 0.5);
  }

  // Mixamo characters come without a gun. Put the rifle in the right hand,
  // pointing at the left hand as posed in the idle animation; it then
  // follows the hand through every rifle animation.
  _attachRifle(gun) {
    const model = this.model;
    const handR = model.getObjectByName('mixamorig1RightHand');
    const handL = model.getObjectByName('mixamorig1LeftHand');
    const fingersR = model.getObjectByName('mixamorig1RightHandMiddle1');
    const rifle = (this.rifle = gun ? gun.clone() : buildRifle());
    rifle.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    if (!handR || !handL) return;
    model.updateMatrixWorld(true);
    const pR = handR.getWorldPosition(new THREE.Vector3());
    const pL = handL.getWorldPosition(new THREE.Vector3());
    const grip = fingersR ? pR.clone().lerp(fingersR.getWorldPosition(new THREE.Vector3()), 0.5) : pR.clone();

    const fwd = pL.clone().sub(grip).normalize();
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(fwd, -fwd.y).normalize();
    const side = new THREE.Vector3().crossVectors(up, fwd);
    const qWorld = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, fwd));

    rifle.scale.setScalar(1 / handR.getWorldScale(new THREE.Vector3()).x);
    rifle.quaternion.copy(handR.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(qWorld));
    rifle.position.copy(handR.worldToLocal(grip.clone().addScaledVector(up, -0.03)));
    handR.add(rifle);
    this.handR = handR;
    this.handL = handL;
    this._rifleHome = { pos: rifle.position.clone(), quat: rifle.quaternion.clone() };
    this.rifleHand = 'right';

    // Muzzle flash (hidden until firing).
    const muzzle = rifle.getObjectByName('muzzle');
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    this.flash = new THREE.Group();
    const a = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), flashMat);
    const b = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.22, 6, 1, true), flashMat);
    b.rotation.x = Math.PI / 2;
    b.position.z = 0.1;
    this.flash.add(a, b);
    this.flash.visible = false;
    this.flashLight = new THREE.PointLight(0xffc066, 0, 4);
    muzzle.add(this.flash, this.flashLight);
    this.flashTime = 0;
  }
}
