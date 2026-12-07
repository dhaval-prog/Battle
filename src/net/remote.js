// Another player in an online room: in the body they picked (a copy of that character, with a Thompson),
// moved to where the server says that player was INTERP_MS ago (net/online.js stateAt), turned the way they
// face, playing the clip their own game plays for their legs (at the speed that matches the pace), their
// upper-body clip (reload, grenade, hit), aiming where they aim, and falling when they die. Their name floats
// over their head. Shots at them are tested against the same body as the server's (protocol.js bodyHit).
import * as THREE from 'three';
import { Character } from '../player/character.js';
import { clipScale } from '../player/locomotion.js';
import { POSTURE, bodyHit } from './protocol.js';
import { createWearer } from '../world/gearDrops.js';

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
  // load(id) → promise of a gear model }.
  constructor(gltf, gear, id, name) {
    this.id = id;
    this.c = new Character(gltf, { gun: gear.gun, quality: 'low', ...gear.look });
    this.c.root.name = 'remote player';
    this.tag = nameTag(name);
    this.c.root.add(this.tag);
    this.tag.position.y = 2.1;
    this.state = null;
    this.clip = null; this.upper = null;
    this.alive = true;
    // What they wear, fitted to their body when it changes; the models load once and are shared.
    this.load = gear.load;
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
      r.visible = s.sky !== 1; // (in the plane: not seen)
      if (!s.alive) {
        if (this.alive) { this.alive = false; this.c.play('death_from_the_front', { once: true, fade: 0.2 }); this.clip = null; }
      } else {
        if (!this.alive) { this.alive = true; this.clip = null; }
        if (s.c !== this.clip && this.c.has(s.c)) {
          this.clip = s.c;
          this.c.play(s.c, { fade: 0.2, timeScale: clipScale(s.c) });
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
    this.c.update(dt);
  }

  // Your shot from `from` along dir (Vector3s), within max: { t, head } or null.
  hitTest(from, dir, max) {
    if (!this.alive || !this.state) return null;
    const p = this.c.root.position;
    return bodyHit([p.x, p.y, p.z], this.state.k ?? POSTURE.stand, [from.x, from.y, from.z], [dir.x, dir.y, dir.z], max);
  }

  dispose(scene) {
    this.gone = true;
    scene.remove(this.c.root);
    this.tag.material.map.dispose(); this.tag.material.dispose();
  }
}
