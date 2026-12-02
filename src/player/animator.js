// Procedural animation for the soldier: no keyframes, just maths driven by a
// few state values. That keeps it tiny and lets 20 characters blend smoothly
// between walking, running, crouching and aiming.
import * as THREE from 'three';

const DOWN = new THREE.Vector3(0, -1, 0);
const UPPER_ARM = 0.29;
const FOREARM = 0.28;

// Where the rifle sits relative to the chest for each stance.
const RIFLE_READY = { pos: new THREE.Vector3(-0.12, 0.0, 0.3), rot: new THREE.Euler(0.2, 0.05, 0) };
const RIFLE_AIM = { pos: new THREE.Vector3(-0.1, 0.2, 0.3), rot: new THREE.Euler(0, 0, 0) };
const RIFLE_SPRINT = { pos: new THREE.Vector3(-0.02, 0.02, 0.27), rot: new THREE.Euler(0.55, 0.75, 0.3) };

const lerp = THREE.MathUtils.lerp;
const damp = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));

const _S = new THREE.Vector3();
const _T = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _E = new THREE.Vector3();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _ea = new THREE.Euler();

// Two-bone IK: rotate shoulder + elbow so the wrist lands on `target`
// (given in the shoulder's parent space, i.e. chest space).
function solveArm(shoulder, elbow, target, pole) {
  _S.copy(shoulder.position);
  _dir.subVectors(target, _S);
  const d = THREE.MathUtils.clamp(_dir.length(), 0.05, UPPER_ARM + FOREARM - 0.001);
  _dir.normalize();
  const cosA = (UPPER_ARM * UPPER_ARM + d * d - FOREARM * FOREARM) / (2 * UPPER_ARM * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  _bend.copy(pole).addScaledVector(_dir, -pole.dot(_dir)).normalize();
  _E.copy(_S).addScaledVector(_dir, UPPER_ARM * cosA).addScaledVector(_bend, UPPER_ARM * sinA);
  _v.subVectors(_E, _S).normalize();
  shoulder.quaternion.setFromUnitVectors(DOWN, _v);
  _T.copy(_S).addScaledVector(_dir, d);
  _v.subVectors(_T, _E).normalize();
  _q.copy(shoulder.quaternion).invert();
  _v.applyQuaternion(_q);
  elbow.quaternion.setFromUnitVectors(DOWN, _v);
}

const POLE_R = new THREE.Vector3(-0.8, -1, -0.3);
const POLE_L = new THREE.Vector3(0.6, -1, -0.1);

export class SoldierAnimator {
  constructor(soldier) {
    this.root = soldier;
    this.j = soldier.userData.joints;
    this.time = Math.random() * 10;
    this.phase = 0;
    // Smoothed state.
    this.s = { run: 0, move: 0, crouch: 0, aim: 0, sprint: 0, air: 0, pitch: 0 };
    this.armed = true;
    this._slung = false;
  }

  setArmed(armed) {
    this.armed = armed;
  }

  // input: { speed (m/s, negative = backwards), crouch, aim, sprint, airborne, pitch (rad, + = up) }
  update(dt, input) {
    const j = this.j;
    const s = this.s;
    this.time += dt;
    const speed = Math.abs(input.speed);
    const dirSign = input.speed < 0 ? -1 : 1;

    s.move = damp(s.move, Math.min(1, speed / 1.5), 10, dt);
    s.run = damp(s.run, THREE.MathUtils.clamp((speed - 2) / 3, 0, 1), 8, dt);
    s.crouch = damp(s.crouch, input.crouch ? 1 : 0, 10, dt);
    s.aim = damp(s.aim, input.aim && this.armed ? 1 : 0, 14, dt);
    s.sprint = damp(s.sprint, input.sprint && speed > 4 ? 1 : 0, 8, dt);
    s.air = damp(s.air, input.airborne ? 1 : 0, 12, dt);
    s.pitch = damp(s.pitch, input.pitch ?? 0, 20, dt);

    // Gait phase advances with distance travelled; longer strides when running.
    const stride = lerp(0.75, 1.25, s.run) * lerp(1, 0.7, s.crouch);
    this.phase += ((speed * dt) / stride) * Math.PI * dirSign;
    const p = this.phase;

    // ---- legs ---------------------------------------------------------------
    const legAmp = s.move * lerp(0.45, 0.85, s.run) * lerp(1, 0.6, s.crouch);
    const kneeAmp = s.move * lerp(0.6, 1.4, s.run);
    for (const [side, off] of [['L', 0], ['R', Math.PI]]) {
      const lp = p + off;
      let hip = -Math.sin(lp) * legAmp;
      let knee = Math.max(0, Math.cos(lp)) * kneeAmp + 0.05;
      // crouch base pose
      hip = lerp(hip, hip * 0.6 - 1.05, s.crouch);
      knee = lerp(knee, knee * 0.5 + 1.9, s.crouch);
      // tuck legs in the air
      hip = lerp(hip, -0.7 + (side === 'L' ? -0.2 : 0.3), s.air);
      knee = lerp(knee, 1.1 + (side === 'L' ? 0.2 : -0.2), s.air);
      j['hip' + side].rotation.set(hip, 0, (side === 'L' ? 1 : -1) * 0.04 * (1 - s.crouch));
      j['knee' + side].rotation.set(knee, 0, 0);
      j['ankle' + side].rotation.set(-(hip + knee) * 0.7, 0, 0);
    }

    // ---- hips / torso ---------------------------------------------------------
    const bob = Math.abs(Math.cos(p)) * 0.035 * s.move * lerp(0.6, 1.2, s.run);
    const breath = Math.sin(this.time * 1.6) * 0.012 * (1 - s.move);
    j.hips.position.y = 0.95 - 0.37 * s.crouch - 0.04 * s.run + bob;
    j.hips.rotation.set(0, Math.sin(p) * 0.12 * s.move, 0);
    const lean = 0.08 * s.run + 0.18 * s.sprint + 0.28 * s.crouch - 0.1 * s.aim * s.crouch;
    j.spine.rotation.set(lean + breath, -Math.sin(p) * 0.1 * s.move, 0);
    // Chest + head follow the camera pitch (aiming up / down).
    const pitch = s.pitch;
    j.chest.rotation.set(-pitch * 0.55 - lean * 0.4 + breath, 0, 0);
    j.neck.rotation.set(0, 0, 0);
    j.head.rotation.set(-pitch * 0.35 - lean * 0.4, -0.15 * s.aim, 0);

    // ---- weapon + arms ----------------------------------------------------
    if (this.armed) {
      if (this._slung) this._attachRifle(j.weaponMount, true);
      // Blend ready -> aim -> sprint carry.
      const m = j.weaponMount;
      m.position.copy(RIFLE_READY.pos).lerp(RIFLE_AIM.pos, s.aim).lerp(RIFLE_SPRINT.pos, s.sprint * (1 - s.aim));
      _qa.setFromEuler(RIFLE_READY.rot);
      _qb.setFromEuler(RIFLE_AIM.rot);
      _qa.slerp(_qb, s.aim);
      _qb.setFromEuler(RIFLE_SPRINT.rot);
      _qa.slerp(_qb, s.sprint * (1 - s.aim));
      // Weapon sway while moving.
      _ea.set(Math.sin(p * 2) * 0.03 * s.move * (1 - s.aim), Math.cos(p) * 0.03 * s.move * (1 - s.aim), 0);
      _qb.setFromEuler(_ea);
      m.quaternion.copy(_qa).multiply(_qb);

      this.root.updateMatrixWorld(true);
      solveArm(j.shoulderR, j.elbowR, this._toChest(this.j.rifle.getObjectByName('gripR')), POLE_R);
      solveArm(j.shoulderL, j.elbowL, this._toChest(this.j.rifle.getObjectByName('gripL')), POLE_L);
      j.handR.rotation.set(-1.2, 0, 0);
      j.handL.rotation.set(-1.4, 0, 0.3);
    } else {
      if (!this._slung) this._attachRifle(j.slingMount, false);
      const swing = s.move * lerp(0.5, 0.9, s.run);
      for (const [side, sgn] of [['L', 1], ['R', -1]]) {
        const ap = p + (side === 'L' ? Math.PI : 0);
        j['shoulder' + side].rotation.set(-Math.sin(ap) * swing + 0.05, 0, sgn * (0.12 + 0.1 * s.crouch));
        j['elbow' + side].rotation.set(-0.25 - s.run * 0.9 - Math.max(0, Math.sin(ap)) * 0.3 * s.move, 0, 0);
        j['hand' + side].rotation.set(0, 0, 0);
      }
    }
  }

  _toChest(anchor) {
    const v = new THREE.Vector3();
    anchor.getWorldPosition(v);
    return this.j.chest.worldToLocal(v);
  }

  _attachRifle(mount, armed) {
    const rifle = this.j.rifle;
    mount.add(rifle);
    if (armed) {
      rifle.position.set(0, 0, 0);
      rifle.rotation.set(0, 0, 0);
    } else {
      // Diagonal across the back, muzzle up.
      rifle.position.set(0, 0, 0);
      rifle.rotation.set(-Math.PI / 2 + 0.1, 0, 0.7);
    }
    this._slung = !armed;
  }
}
