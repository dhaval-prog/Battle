// Another player in an online room: in the body they picked (a copy of that character, with a Thompson),
// moved to where the server says that player was INTERP_MS ago (net/online.js stateAt), turned the way they
// face, playing the clip their own game plays for their legs (at the speed that matches the pace), their
// upper-body clip (reload, grenade, hit), aiming where they aim, and falling when they die. Their name floats
// over their head. Shots at them are tested against the same body as the server's (protocol.js bodyHit).
// In the drop: while they ride in their plane (sky 1) the plane is seen flying, they aren't (their position is
// their seat, f the plane's heading); falling (sky 2) the body is tipped face down (head first diving), as theirs is.
// A roll (its clip sent as roll_<kind>_<way>) is played the same way as theirs (Character.rollShape), timed from when it starts.
import * as THREE from 'three';
import { Character } from '../player/character.js';
import { clipScale } from '../player/locomotion.js';
import { POSTURE, bodyHit } from './protocol.js';
import { createWearer } from '../world/gearDrops.js';
import { DROP } from '../world/skydrop.js';
import { DODGE } from '../player/controller.js';
import { ROLL_CLIP as ROLL_ANIM, LAND_ROLL, rollClipTime } from '../player/roll.js';
import { GrappleRope, HookLauncher } from '../world/ropeSwing.js';
import { ROPE_NET } from './grapple.js';

// Their grappling rope (rp: net/grapple.js): drawn from their hand to where they threw it, their body hanging from
// it the way their own game hangs it (Character._ropePose, from how they move); further than ROPE_FAR m away
// it's worked out more roughly, past ROPE_HIDE not at all.
const ROPE_FAR = 40, ROPE_HIDE = 90;
const _rh = new THREE.Vector3(), _rh2 = new THREE.Vector3(), _rh3 = new THREE.Vector3();

const ROLL_CLIP = /^roll_(stand|crouch|prone|land|mantle)_([fblr])$/; // a roll, sent as its kind and way (main.js updateOnline)
const COVER_RUN_CLIP = /^cv([ls])_(.+)$/; // running low into cover (l) or the knee slide (s), before the clip (main.js updateOnline)

// A name tag: the text drawn once on a small canvas, shown as a sprite that always faces the camera.
function nameTag(text) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 48;
  const g = c.getContext('2d');
  g.font = '600 28px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.strokeText(text, 128, 24);
  g.fillStyle = '#fff'; g.fillText(text, 128, 24);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true, fog: false }));
  s.scale.set(1.2, 0.225, 1);
  s.renderOrder = 10;
  return s;
}

export class RemotePlayer {
  // gltf: { scene (its own copy of their character), animations }; gear: { gun, look (Character options), body (its id),
  // load(id) → promise of a gear model, plane() → a copy of the drop's plane (or null while it loads) }.
  constructor(gltf, gear, id, name) {
    this.id = id;
    this.name = name;
    this.c = new Character(gltf, { gun: gear.gun, quality: 'low', sharedFlash: true, ...gear.look });
    this.c.root.name = 'remote player';
    this.tag = nameTag(name);
    this.c.root.add(this.tag);
    this.tag.position.y = 2.1;
    this.state = null;
    this.clip = null; this.upper = null;
    this.alive = true;
    // What they wear, fitted to their body when it changes; the models load once and are shared.
    this.load = gear.load;
    this.makePlane = gear.plane;
    this.plane = null; // their plane, while they're in it
    this.wearer = createWearer(this.c, gear.body ?? 'cyborg');
    this.want = { helmet: null, armor: null };
    this.c.play('idle');
  }

  _dress(kind, id) {
    if (this.want[kind] === id) return;
    this.want[kind] = id;
    if (!id) { this.wearer.take(kind); return; }
    this.load?.(id).then((scene) => { if (this.want[kind] === id && !this.gone) this.wearer.wear(id, scene); }).catch(() => {});
  }

  get root() { return this.c.root; }

  setName(name) {
    this.c.root.remove(this.tag);
    this.tag.material.map.dispose(); this.tag.material.dispose();
    this.tag = nameTag(name);
    this.tag.position.y = 2.1;
    this.c.root.add(this.tag);
  }

  // s: stateAt(...) for this player, or null (no news: it stays as it was).
  update(dt, s) {
    if (s) {
      this.state = s;
      const r = this.c.root;
      r.position.set(s.x, s.y, s.z);
      r.rotation.y = s.f;
      r.visible = s.sky !== 1; // (in the plane: not seen; the plane is)
      this._planeAt(s);
      // Falling: face down, or head first in the dive (the clip says which); not in the landing roll.
      this.c.skyPose = s.alive && s.sky === 2 && (s.c === 'skydive' || s.c === 'skydive_2' || s.c === 'jump_loop') ? (s.c === 'skydive_2' ? 2 : 1) : 0;
      if (!s.alive) {
        if (this.alive) { this.alive = false; if (!this.c.startRagdoll?.()) this.c.play('death_from_the_front', { once: true, fade: 0.2 }); this.clip = null; }
      } else {
        if (!this.alive) { this.alive = true; this.clip = null; this.c.stopRagdoll?.(); }
        // Empty hands (in the drop, or no gun picked up yet): the gun goes, the arms hang; back when they have one.
        // Which gun: the ones built in code show as themselves, any other as the Thompson.
        const kind = ['sniper', 'shotgun'].includes(s.g) ? s.g : 'tommy';
        const want = s.g && this.c.rifle.userData.gun !== kind && this.c.gunObj(kind);
        if (want && this.c.backGun !== want && this.c.setRifleCarried(false) && this.c.setGunKind('hand', kind)) this.c.setRifleCarried(true);
        // The scope on their gun (o: 2, 4 or 8; 0 none), as it is on theirs; on the Thompson, in place of the red dot.
        if ((this.c.rifle.userData.opticMag ?? 0) !== (s.o || 0) || this._o !== s.o) { this._o = s.o; this.c.wantSight = s.o ? '4x' : 'red'; this.c.fitOptic(s.o || 0); if (kind === 'tommy') this.c.setSight(s.o ? '4x' : 'red'); }
        if (!s.g && this.c.rifleHand === 'right') this.c.holster(true);
        else if (s.g && this.c.rifleHand === 'holster') this.c.holster(false);
        // (running low into cover or sliding into it: the body's pose, Character.lowRunTarget / slideTarget; then the clip)
        const cv = COVER_RUN_CLIP.exec(s.c);
        this.c.lowRunTarget = cv ? 1 : 0; this.c.slideTarget = cv?.[1] === 's' ? 1 : 0;
        const sc = cv ? cv[2] : s.c;
        const roll = ROLL_CLIP.exec(sc);
        if (roll && s.c !== this.clip) {
          const kind = roll[1], dir = roll[2], clip = dir === 'f' && kind !== 'prone' && this.c.has(ROLL_ANIM.name);
          this.clip = s.c; this._roll = { kind, dir, t: 0, clip };
          if (clip) {
            this.c.play(ROLL_ANIM.name, { fade: 0.12, once: true, restart: true, timeScale: 0 });
            if (this.c.actions[ROLL_ANIM.name]) this.c.actions[ROLL_ANIM.name].time = ROLL_ANIM[kind].from;
          } else this.c.play(kind === 'prone' ? 'prone_idle' : this.c.has('idle_crouching') ? 'idle_crouching' : 'idle', { fade: 0.12 });
        } else if (s.c === 'land_roll' && s.c !== this.clip && this.c.has(ROLL_ANIM.name)) {
          // Landing from the drop: the dive roll from the hands touching down (roll.js LAND_ROLL).
          this._roll = null; this.clip = s.c;
          this.c.play(ROLL_ANIM.name, { fade: 0.1, once: true, restart: true, timeScale: LAND_ROLL.rate });
          this.c.actions[ROLL_ANIM.name].time = LAND_ROLL.from;
        } else if (!roll && sc !== this.clip && this.c.has(sc)) {
          this._roll = null;
          this.clip = sc;
          this.c.play(sc, { fade: 0.2, timeScale: clipScale(sc) });
        }
        if (s.u !== this.upper) {
          this.upper = s.u;
          if (s.u && this.c.has(s.u)) this.c.playUpper(s.u, { fade: 0.2 });
        }
        // Aiming: the upper body points the gun where they look (facing, and the pitch).
        if (s.a) {
          const cp = Math.cos(s.pi);
          this.c.aimDir = (this.c.aimDir || new THREE.Vector3()).set(Math.sin(s.f) * cp, -Math.sin(s.pi), Math.cos(s.f) * cp).normalize();
        } else this.c.aimDir = null;
      }
      this.tag.visible = this.alive;
      if (s.hm !== undefined) { this._dress('helmet', s.hm); this._dress('armor', s.ar); }
    }
    // A roll under way: its shape at the time since it started.
    if (this._roll && this.alive) {
      const R = this._roll, len = DODGE[R.kind][R.dir][0];
      R.t += dt;
      this.c.rollPose = R.t < len ? { kind: R.kind, dir: R.dir, u: R.t / len, clip: R.clip } : null;
      if (R.clip && R.t < len && this.c.actions[ROLL_ANIM.name]) this.c.actions[ROLL_ANIM.name].time = rollClipTime(R.kind, R.t / len);
    } else this.c.rollPose = null;
    this._ropeUpdate(dt);
    this.c.update(dt);
  }

  // Their rope and their body on it (see ROPE_FAR).
  _ropeUpdate(dt) {
    const s = this.state, rp = this.alive && s ? s.rp : null, r = this.c.root.position;
    if (!rp && !this.rope) return;
    if (!this.rope) { if (!r || !this.c.root.parent) return; this.rope = new GrappleRope(this.c.root.parent); this.launcher = new HookLauncher(this.c.root.parent); }
    const rope = this.rope, cam = this.viewFrom;
    const far = cam ? cam.distanceTo(r) : 0;
    rope.far = far > ROPE_FAR;
    const held = rp && rp[0] === ROPE_NET.held;
    // Their launcher in the right hand while the rope's out, pointing at where the hook is (aiming as it flies).
    const L = this.launcher, show = (!!rp || rope.busy) && far <= ROPE_HIDE;
    L.show(show);
    this.c.ropeAim = rp && rp[0] === ROPE_NET.fly ? 1 : 0;
    this.c.ropeLook = rp && rp[0] !== ROPE_NET.held ? (this._ropeTip ?? (this._ropeTip = new THREE.Vector3())).set(rp[1], rp[2], rp[3]) : null;
    if (show) {
      const rh = this.c.bones.RightHand ? this.c.bones.RightHand.getWorldPosition(_rh2) : _rh2.set(r.x, r.y + 1.5, r.z);
      const to = rp ? _rh3.set(rp[1], rp[2], rp[3]) : rope.tip;
      L.place(rh, _rh3.subVectors(to, rh).normalize(), !rope.busy, dt);
      this.c.ropeGripL = L.gripL ?? null;
    }
    if (rp && rp[0] === ROPE_NET.fly && rope.state !== 'fly') L.fire();
    const hand = held ? _rh.set(r.x, r.y + 2.05, r.z) : show ? L.muzzle(_rh) : this.c.bones.RightHand ? this.c.bones.RightHand.getWorldPosition(_rh) : _rh.set(r.x, r.y + 1.5, r.z);
    rope.net(rp ? rp[0] : 0, rp ? [rp[1], rp[2], rp[3]] : null, !!rp && rp[4] > 0, hand);
    if (far > ROPE_HIDE) { rope.tube.visible = false; rope.hook.visible = false; }
    else if (rope.busy) { rope.tube.visible = true; rope.hook.visible = true; rope.update(dt, hand); }
    // Hanging from it: their body along the rope, its legs and arms as the swing goes (their speed from how they
    // move here).
    const v = this._ropeV ?? (this._ropeV = new THREE.Vector3()), last = this._ropeAt ?? (this._ropeAt = r.clone());
    if (dt > 0) v.lerp(_rh.subVectors(r, last).multiplyScalar(1 / dt), 1 - Math.exp(-8 * dt));
    last.copy(r);
    if (held) {
      const cp = this._ropePoseObj ?? (this._ropePoseObj = { kind: 'rope', grip: new THREE.Vector3(), u: new THREE.Vector3(), w: 1, v: new THREE.Vector3(), a: null, pivot: new THREE.Vector3(), R: 0 });
      cp.pivot.set(rp[1], rp[2], rp[3]); cp.grip.set(r.x, r.y + 2.05, r.z);
      cp.u.subVectors(cp.grip, cp.pivot); cp.R = cp.u.length(); cp.u.normalize();
      cp.v.copy(v);
      this.c.climbPose = cp;
    } else this.c.climbPose = null;
  }

  // Their plane: shown while they sit in it (over their seat, nose along f), gone once they jump.
  _planeAt(s) {
    if (s.sky !== 1 || !s.alive) { if (this.plane) this.plane.visible = false; return; }
    if (!this.plane) {
      this.plane = this.makePlane?.() ?? null;
      if (!this.plane) return;
      this.c.root.parent?.add(this.plane);
    }
    const t = performance.now() / 1000;
    this.plane.visible = true;
    this.plane.position.set(s.x, s.y + DROP.plane * 0.08, s.z);
    this.plane.rotation.set(Math.sin(t * 0.9) * 0.02, s.f, Math.sin(t * 0.5) * 0.04, 'YXZ');
    for (const f of this.plane.userData.flames ?? []) f.scale.z = 1 + (Math.random() - 0.5) * 0.25; // (flickering)
  }

  // Your shot from `from` along dir (Vector3s), within max: { t, head } or null.
  hitTest(from, dir, max) {
    if (!this.alive || !this.state) return null;
    const p = this.c.root.position;
    return bodyHit([p.x, p.y, p.z], this.state.k ?? POSTURE.stand, [from.x, from.y, from.z], [dir.x, dir.y, dir.z], max);
  }

  dispose(scene) {
    this.gone = true;
    this.rope?.dispose(); this.launcher?.dispose();
    scene.remove(this.c.root);
    if (this.plane) this.plane.removeFromParent();
    this.tag.material.map.dispose(); this.tag.material.dispose();
  }
}
