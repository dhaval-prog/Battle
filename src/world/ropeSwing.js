// The grappling rope (player/controller.js startGrapple, 'rope' moves; net/grapple.js the anchors and limits).
//
// HookLauncher: the grappling hook launcher held in the right hand: it shoots the hook out to where it aims.
//
// GrappleRope: one player's rope, shot from the launcher to whatever the hook bit (or at nothing) and back. A chain of points (verlet:
// each kept its share of the rope's length from the next, pulled down, a little drag), its two ends pinned as
// the rope is used:
//   fly   the hook flies from the launcher's muzzle to where it was shot, nearly straight, the rope paying out;
//   held  hooked on: from where it bit to the hands, taut (a twang along it as it bites, dying away);
//   loose let go: hanging from the hook, the free end swinging and falling (missed: the hook falls too);
//   reel  the hook pulled back to the hand, the rope coming in after it; then put away (off).
// Drawn as a tube round the points (a braided texture along it), its vertices rewritten in place each frame: no
// new geometry, nothing made per frame. A small steel hook at the tip, and a puff of dust where it bites.
//
// swingStep: the swing itself, a pendulum (the hands kept the rope's length from the anchor).
import * as THREE from 'three';

const _d = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _bn = new THREE.Vector3();

// One step of a pendulum on a rope: pos (the bob) held no further than R from pivot (a rope pulls, it never
// pushes: nearer than R, as when thrown up over the pivot or bounced off a wall, it's slack and the bob falls
// free till it's taut again), vel its velocity, force (m/s², besides gravity) pushing it, damp the drag (/s). Both
// vectors changed in place.
export function swingStep(pos, vel, pivot, R, force, damp, dt, g = 9.8) {
  vel.x += force.x * dt; vel.y += (force.y - g) * dt; vel.z += force.z * dt;
  vel.multiplyScalar(Math.exp(-damp * dt));
  pos.addScaledVector(vel, dt);
  _d.subVectors(pos, pivot);
  const l = _d.length() || 1;
  if (l < R) return pos; // (slack)
  _d.multiplyScalar(1 / l);
  pos.copy(pivot).addScaledVector(_d, R);
  const out = vel.dot(_d);
  if (out > 0) vel.addScaledVector(_d, -out); // (taut: none of it going on out along the rope)
  return pos;
}

// The swing's path ahead, for the preview before firing: `n` points `dt` s apart of a bob let go at `hands` with
// velocity `vel` on a rope of length R from pivot (taken in toward `Rgoal` at `reel` m/s), no pushing, `damp` drag.
// Into `out` (an array of Vector3, reused; grown as needed); returns how many it filled.
export function swingArc(out, pivot, hands, vel, R, Rgoal = R, { n = 48, dt = 1 / 30, reel = 4.5, damp = 0.04 } = {}) {
  const pos = _arcP.copy(hands), v = _arcV.copy(vel), none = _arcF.set(0, 0, 0);
  let r = R;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 4; k++) { r = Math.max(Rgoal, r - reel * dt / 4); swingStep(pos, v, pivot, r, none, damp, dt / 4); }
    (out[i] ??= new THREE.Vector3()).copy(pos);
  }
  return n;
}
const _arcP = new THREE.Vector3(), _arcV = new THREE.Vector3(), _arcF = new THREE.Vector3();

// The swing's angle from hanging straight down (rad), for a bob at pos.
export function swingAngle(pos, pivot) {
  _d.subVectors(pos, pivot);
  return Math.acos(Math.max(-1, Math.min(1, -_d.y / (_d.length() || 1))));
}

// ---- the launcher ----------------------------------------------------------------------------------------------
const steel = new THREE.MeshStandardMaterial({ color: 0x8e959c, roughness: 0.35, metalness: 0.8 });
const gunmetal = new THREE.MeshStandardMaterial({ color: 0x2f3438, roughness: 0.5, metalness: 0.6 });
const orange = new THREE.MeshStandardMaterial({ color: 0xd8742a, roughness: 0.55, metalness: 0.1 });
const gripMat = new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.9 });

// A small steel hook: a shank with three curved tines, an eye at its foot where the rope's tied on (pointing +y).
function makeHook(s = 1) {
  const g = new THREE.Group();
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.018 * s, 0.022 * s, 0.2 * s, 6), steel); shank.position.y = 0.1 * s;
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.03 * s, 0.01 * s, 5, 10), steel); eye.position.y = -0.01 * s;
  g.add(shank, eye);
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI * 2 / 3, tine = new THREE.Mesh(new THREE.TorusGeometry(0.06 * s, 0.012 * s, 5, 8, Math.PI * 0.9), steel);
    tine.position.set(Math.cos(a) * 0.06 * s, 0.2 * s, Math.sin(a) * 0.06 * s);
    tine.rotation.set(0, -a, Math.PI);
    g.add(tine);
  }
  for (const m of g.children) m.castShadow = true;
  return g;
}

// The launcher's model (the project owner's grappling gun, packed by tools/pack-grapple.mjs into
// models/grapple-gun.glb: its grip at the origin, the barrel +z; meshes "grapple-body" and "grapple-head", marks
// "muzzle" and "gripL"), set by main.js once it's loaded. Every launcher and rope takes it up then (the plain
// launcher and hook built here till it comes, or if it never does).
export const LAUNCHER_MODEL = { model: null };

// The hook out of the real launcher's muzzle, for the rope's end: a copy of its head, its foot (where the rope's
// tied on) at the origin, pointing +y like makeHook's.
function modelHook() {
  const m = LAUNCHER_MODEL.model, h = m.getObjectByName('grapple-head').clone();
  h.position.copy(m.getObjectByName('muzzle').position).negate();
  h.castShadow = true;
  const turn = new THREE.Group(); turn.rotation.x = -Math.PI / 2; // (+z up to +y)
  turn.add(h);
  return turn;
}

// LAUNCHER: how it sits in the hand: the grip this far (m) under and behind the barrel's line; the muzzle this far
// ahead of the hand; `kick`: how far it jumps back firing (m), easing back at `settle` /s.
export const LAUNCHER = { drop: 0.07, back: 0.04, muzzle: 0.36, kick: 0.07, settle: 9 };

// The grappling hook launcher: a stubby pistol-gripped launcher (an orange body, a short barrel, a drum of rope
// on its side), the hook sitting in its muzzle till it's fired. Held in the right hand while the rope's out:
// placed each frame at the hand, pointing where it aims (at the anchor; up the rope while swinging). Its barrel
// along +z; the hand holds its grip (the group's origin).
export class HookLauncher {
  constructor(scene) {
    const g = this.group = new THREE.Group(); g.name = 'hook_launcher';
    const L = LAUNCHER, y = L.drop, z = -L.back;
    const add = (geo, mat, x, yy, zz, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, yy, zz); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
    add(new THREE.BoxGeometry(0.035, 0.11, 0.045), gripMat, 0, 0, 0, -0.25); // (the grip, in the hand)
    add(new THREE.BoxGeometry(0.055, 0.065, 0.2), orange, 0, y, z + 0.08); // the body
    add(new THREE.CylinderGeometry(0.024, 0.026, 0.17, 10), gunmetal, 0, y + 0.005, z + 0.25, Math.PI / 2); // the barrel
    add(new THREE.TorusGeometry(0.028, 0.007, 6, 12), gunmetal, 0, y + 0.005, z + 0.335); // its muzzle ring
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 14), gunmetal, -0.045, y - 0.005, z + 0.06).rotation.z = Math.PI / 2; // the rope drum
    add(new THREE.BoxGeometry(0.012, 0.03, 0.03), gunmetal, 0, y - 0.045, z + 0.06); // trigger guard
    this.head = makeHook(0.55); this.head.rotation.x = Math.PI / 2; this.head.position.set(0, y + 0.005, z + 0.34); // (the hook in the muzzle)
    g.add(this.head);
    g.visible = false;
    this.kick = 0;
    this.muzzleLocal = new THREE.Vector3(0, y + 0.005, z + 0.38);
    scene.add(g);
  }

  // The real launcher (LAUNCHER_MODEL) in place of the plain one built above, once it's loaded: its body, the hook
  // in its muzzle (`head`), the muzzle and the left hand's place from its marks.
  _takeModel() {
    const m = LAUNCHER_MODEL.model.clone(true);
    for (const c of [...this.group.children]) this.group.remove(c);
    m.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.group.add(m);
    this.head = m.getObjectByName('grapple-head');
    this.muzzleLocal.copy(m.getObjectByName('muzzle').position);
    this.gripL = m.getObjectByName('gripL').position.clone();
    this.real = true;
  }

  // Each frame: in the hand (`hand`, world) pointing along `dir` (world, unit), the hook in it while `loaded`.
  place(hand, dir, loaded, dt) {
    if (!this.real && LAUNCHER_MODEL.model) this._takeModel();
    const g = this.group;
    this.kick = Math.max(0, this.kick - dt * LAUNCHER.settle * this.kick - dt * 0.2);
    g.position.copy(hand);
    _d.copy(dir);
    g.quaternion.setFromUnitVectors(_z, _d);
    g.position.addScaledVector(_d, -this.kick * LAUNCHER.kick);
    this.head.visible = loaded;
    g.updateMatrixWorld(true);
  }

  fire() { this.kick = 1; }
  muzzle(out) { return out.copy(this.muzzleLocal).applyMatrix4(this.group.matrixWorld); }
  // Where the left hand steadies it (world), or null (the plain one: no place for it).
  leftGrip(out) { return this.gripL ? out.copy(this.gripL).applyMatrix4(this.group.matrixWorld) : null; }
  show(on) { this.group.visible = on; }
  dispose() { this.group.removeFromParent(); }
}
const _z = new THREE.Vector3(0, 0, 1);

// N: points along it; radius (m); braid: the texture's repeat along it (m); iters: the length kept, passes a step;
// drag (/s); fly: the hook's speed out of the launcher (m/s), arc: its path bowed up (of the distance: nearly
// straight); twang: how far (m) the middle
// jumps sideways as the hook bites (dying away with the drag); hang: how long (s) a let-go rope hangs from the ring
// before it's pulled back; reel: the hook coming back (m/s); slack: the rope paid out in flight, more than the
// hand to the hook; puff: the dust where it bites (s). Held, swinging: `bowPer` more rope than taut per m/s of the
// hand (at most `bow`), so it bows back behind the hand as it goes and flexes as it turns.
export const ROPE_LOOK = { N: 18, radius: 0.026, sides: 6, braid: 0.11, iters: 6, drag: 1.2, fly: 60, arc: 0.015, twang: 0.22, hang: 0.6, reel: 26, slack: 1.12, puff: 0.45, bow: 0.035, bowPer: 0.005 };

let braidTex = null;
function braid() {
  if (braidTex || typeof document === 'undefined') return braidTex;
  const c = document.createElement('canvas'); c.width = 32; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#b8935c'; g.fillRect(0, 0, 32, 64);
  // (two strands twisting round: dark grooves on the slant, lighter crowns between)
  for (let i = -2; i < 6; i++) {
    g.strokeStyle = '#7a5a33'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, i * 16); g.lineTo(32, i * 16 + 24); g.stroke();
    g.strokeStyle = '#d6b37a'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, i * 16 + 7); g.lineTo(32, i * 16 + 31); g.stroke();
  }
  braidTex = new THREE.CanvasTexture(c);
  braidTex.wrapS = braidTex.wrapT = THREE.RepeatWrapping;
  braidTex.colorSpace = THREE.SRGBColorSpace;
  return braidTex;
}

export class GrappleRope {
  constructor(scene) {
    const L = ROPE_LOOK, N = L.N, S = L.sides + 1;
    this.state = 'off';
    this.p = new Float32Array(N * 3); this.q = new Float32Array(N * 3); // (now, and a step ago)
    this.len = 1; // the rope out, m
    this.hand = new THREE.Vector3(); this.tip = new THREE.Vector3(); this.anchor = new THREE.Vector3();
    this.from = new THREE.Vector3(); this.to = new THREE.Vector3();
    this.s = 0; this.dist = 1; this.hit = false; this.t = 0; this.kick = false; this.puffT = 0;
    this.far = false; // (a far player's rope: fewer passes)
    // The tube: N rings of `sides` (+1 for the seam) vertices, rewritten in place.
    const pos = new Float32Array(N * S * 3), nor = new Float32Array(N * S * 3), uv = new Float32Array(N * S * 2), idx = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) uv[(i * S + j) * 2] = j / L.sides;
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < L.sides; j++) {
      const a = i * S + j, b = a + S;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(idx);
    this.tube = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, map: braid(), roughness: 0.95 }));
    this.tube.name = 'grapple_rope'; this.tube.castShadow = true; this.tube.frustumCulled = false; this.tube.visible = false;
    // The hook: a steel shank with three curved tines, an eye at its foot where the rope's tied on.
    this.hook = makeHook(); this.hook.name = 'grapple_hook';
    this.hook.visible = false;
    // The puff: a soft ball of dust, growing and fading.
    this.puff = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), new THREE.MeshBasicMaterial({ color: 0xcdb48e, transparent: true, opacity: 0, depthWrite: false }));
    this.puff.visible = false;
    scene.add(this.tube, this.hook, this.puff);
  }

  get busy() { return this.state !== 'off'; }

  // Throw from the hand at `from` to `to`; hit: it bites there (an anchor), else it falls back.
  throwTo(from, to, hit) {
    this.state = 'fly'; this.t = 0; this.s = 0; this.hit = hit;
    this.from.copy(from); this.to.copy(to); this.dist = Math.max(0.5, from.distanceTo(to));
    this.hand.copy(from); this.tip.copy(from);
    this.len = 0.2;
    this._fill(from);
    this.tube.visible = true; this.hook.visible = true;
  }

  // Let go of it (hooked on): it hangs from the ring, then comes back.
  letGo() { this._bendOn = false; if (this.state === 'held' || this.state === 'fly') { this.state = 'loose'; this.t = 0; } }

  // Pull it back now (a missed throw, or cancelled).
  reel() { if (this.state !== 'off' && this.state !== 'reel') { this.state = 'reel'; this.t = 0; } }
  // Bent round a corner (the controller's _ropeWrap): the rope held at `at` on its way to the hook, or straight (null).
  bendAt(at) { if (at) (this.bend ??= new THREE.Vector3()).copy(at); else this.bend = null; this._bendOn = !!at; }

  // Put away at once.
  off() { this.state = 'off'; this.tube.visible = false; this.hook.visible = false; }

  dispose() { this.off(); this.tube.removeFromParent(); this.hook.removeFromParent(); this.puff.removeFromParent(); this.tube.geometry.dispose(); }

  _fill(at) {
    const p = this.p, q = this.q;
    for (let i = 0; i < p.length; i += 3) { p[i] = q[i] = at.x; p[i + 1] = q[i + 1] = at.y; p[i + 2] = q[i + 2] = at.z; }
  }

  // The rope's state each frame: hand: where the hand holding it is now (the right hand throwing, the grip on it
  // hanging). Returns 'attach' or 'miss' the frame the hook gets there, 'done' when it's put away, else null.
  update(dt, hand) {
    if (!this.realHook && LAUNCHER_MODEL.model) { // (the real launcher's hook, once it's loaded)
      for (const c of [...this.hook.children]) this.hook.remove(c);
      this.hook.add(modelHook()); this.realHook = true;
    }
    if (this.state === 'off') return null;
    const L = ROPE_LOOK, N = L.N, p = this.p;
    let ev = null;
    this.t += dt;
    if (hand) this.hand.copy(hand);
    let pinA = true, pinB = true; // (the hand's end, the hook's end)
    if (this.state === 'fly') {
      this.s = Math.min(1, this.s + (dt * L.fly) / this.dist);
      // (the hook's path: from where it left the hand to the ring, bowed up, quicker at first)
      const s = this.s, e = 1 - (1 - s) * (1 - s) * 0.35 - 0.65 * (1 - s);
      this.tip.lerpVectors(this.from, this.to, e);
      this.tip.y += Math.sin(Math.PI * e) * this.dist * L.arc;
      this.len = this.hand.distanceTo(this.tip) * L.slack;
      if (this.s >= 1) {
        if (this.hit) { this.state = 'held'; this.anchor.copy(this.to); this.tip.copy(this.to); this.kick = true; this.puffT = L.puff; ev = 'attach'; }
        else { this.state = 'loose'; this.t = L.hang * 0.4; ev = 'miss'; }
      }
    } else if (this.state === 'held') {
      this.tip.copy(this.anchor);
      // (taut: the body's weight on it; a little give at speed, so it bows back behind the hand)
      const hs = this._hand0 && dt > 0 ? this._hand0.distanceTo(this.hand) / dt : 0;
      this._hs = (this._hs ?? 0) + (Math.min(20, hs) - (this._hs ?? 0)) * (1 - Math.exp(-6 * dt));
      this.len = (this._bendOn ? this.hand.distanceTo(this.bend) + this.bend.distanceTo(this.tip) : this.hand.distanceTo(this.tip)) * (1 + Math.min(L.bow, this._hs * L.bowPer));
    } else if (this.state === 'loose') {
      // (hooked on, it hangs from the ring; missed, the hook falls with it)
      pinA = false; pinB = this.hit;
      if (this.t > L.hang) { this.state = 'reel'; this.t = 0; }
    }
    if (this.state === 'reel') {
      // The hook pulled back to the hand, the rope gathered in behind it.
      _a.set(p[(N - 1) * 3], p[(N - 1) * 3 + 1], p[(N - 1) * 3 + 2]);
      _d.subVectors(this.hand, _a);
      const l = _d.length(), step = L.reel * dt;
      if (l <= step + 0.15) { this.off(); return 'done'; }
      this.tip.copy(_a).addScaledVector(_d, step / l);
      this.len = Math.max(0.2, this.hand.distanceTo(this.tip) * 1.05);
      pinA = true; pinB = true;
    }
    this._step(dt, pinA, pinB);
    (this._hand0 ??= new THREE.Vector3()).copy(this.hand);
    this._draw();
    // The puff where it bit.
    if (this.puffT > 0 || this.puff.visible) {
      this.puffT -= dt;
      const u = Math.min(1, 1 - this.puffT / L.puff);
      this.puff.visible = this.puffT > 0;
      this.puff.position.copy(this.anchor);
      this.puff.scale.setScalar(0.4 + u * 1.6);
      this.puff.material.opacity = 0.55 * (1 - u) * (1 - u);
    }
    return ev;
  }

  // Verlet: each point moves on as it was going (less drag), pulled down; the ends pinned; then each pair of
  // neighbours pulled back to their share of the length, a few times over.
  _step(dt, pinA, pinB) {
    const L = ROPE_LOOK, N = L.N, p = this.p, q = this.q, h = Math.min(dt, 1 / 30);
    const keep = Math.exp(-L.drag * h), g = 9.8 * h * h;
    for (let i = 0; i < N; i++) {
      const k = i * 3;
      const vx = (p[k] - q[k]) * keep, vy = (p[k + 1] - q[k + 1]) * keep, vz = (p[k + 2] - q[k + 2]) * keep;
      q[k] = p[k]; q[k + 1] = p[k + 1]; q[k + 2] = p[k + 2];
      p[k] += vx; p[k + 1] += vy - g; p[k + 2] += vz;
    }
    // The bite: the middle kicked out sideways (across the rope), once.
    if (this.state === 'held' && this.kick) {
      _d.subVectors(this.tip, this.hand).normalize();
      _n.set(-_d.z, 0, _d.x); if (_n.lengthSq() < 1e-4) _n.set(1, 0, 0); _n.normalize();
      for (let i = 1; i < N - 1; i++) {
        const w = Math.sin(Math.PI * i / (N - 1)) * L.twang * 0.5, k = i * 3;
        q[k] -= _n.x * w; q[k + 1] += w * 0.5; q[k + 2] -= _n.z * w;
      }
      this.kick = false;
    }
    const seg = this.len / (N - 1), last = (N - 1) * 3, iters = this.far ? 2 : L.iters;
    for (let it = 0; it < iters; it++) {
      if (pinA) { p[0] = this.hand.x; p[1] = this.hand.y; p[2] = this.hand.z; }
      if (pinB) { p[last] = this.tip.x; p[last + 1] = this.tip.y; p[last + 2] = this.tip.z; }
      for (let i = 0; i < N - 1; i++) {
        const a = i * 3, b = a + 3;
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        // (a rope pulls, it doesn't push: only a stretched pair is pulled together)
        if (l <= seg) continue;
        const wa = (i === 0 && pinA) ? 0 : 1, wb = (i === N - 2 && pinB) ? 0 : 1, ws = wa + wb;
        if (!ws) continue;
        const f = (l - seg) / l / ws;
        p[a] += dx * f * wa; p[a + 1] += dy * f * wa; p[a + 2] += dz * f * wa;
        p[b] -= dx * f * wb; p[b + 1] -= dy * f * wb; p[b + 2] -= dz * f * wb;
      }
    }
    if (pinA) { p[0] = this.hand.x; p[1] = this.hand.y; p[2] = this.hand.z; }
    if (pinB) { p[last] = this.tip.x; p[last + 1] = this.tip.y; p[last + 2] = this.tip.z; }
    else this.tip.set(p[last], p[last + 1], p[last + 2]);
    // (round a corner: the point that far along it held at the bend; the rest pulled straight to it)
    if (this._bendOn && this.state === 'held') {
      const a = this.hand.distanceTo(this.bend), b = this.bend.distanceTo(this.tip), k = Math.max(1, Math.min(N - 2, Math.round((N - 1) * a / (a + b || 1))));
      for (let i = 1; i < N - 1; i++) {
        const j = i * 3, u = i <= k ? i / k : (i - k) / (N - 1 - k), A = i <= k ? this.hand : this.bend, B = i <= k ? this.bend : this.tip;
        p[j] = A.x + (B.x - A.x) * u; p[j + 1] = A.y + (B.y - A.y) * u; p[j + 2] = A.z + (B.z - A.z) * u;
        q[j] = p[j]; q[j + 1] = p[j + 1]; q[j + 2] = p[j + 2]; // (no speed left in it from being held)
      }
    }
  }

  // The tube round the points: each ring square to the rope there (the frame carried along from the last ring,
  // so it doesn't twist), the texture's v the length along it.
  _draw() {
    const L = ROPE_LOOK, N = L.N, S = L.sides + 1, p = this.p, R = L.radius;
    const geo = this.tube.geometry, pos = geo.attributes.position.array, nor = geo.attributes.normal.array, uv = geo.attributes.uv.array;
    let v = 0;
    for (let i = 0; i < N; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(N - 1, i + 1) * 3;
      _d.set(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]);
      if (_d.lengthSq() < 1e-10) _d.set(0, 1, 0);
      _d.normalize();
      if (i === 0) { _n.set(0, 1, 0); if (Math.abs(_d.y) > 0.9) _n.set(1, 0, 0); }
      _n.addScaledVector(_d, -_n.dot(_d));
      if (_n.lengthSq() < 1e-8) _n.set(_d.y, -_d.x, 0);
      _n.normalize(); // (carried on, square to the rope here)
      _bn.crossVectors(_d, _n);
      if (i > 0) { const k = i * 3; v += Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2], p[k + 2] - p[k - 1]) / L.braid; }
      const cx = p[i * 3], cy = p[i * 3 + 1], cz = p[i * 3 + 2];
      for (let j = 0; j < S; j++) {
        const t = (j / L.sides) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), o = (i * S + j) * 3;
        const nx = _n.x * c + _bn.x * s, ny = _n.y * c + _bn.y * s, nz = _n.z * c + _bn.z * s;
        nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
        pos[o] = cx + nx * R; pos[o + 1] = cy + ny * R; pos[o + 2] = cz + nz * R;
        uv[(i * S + j) * 2 + 1] = v;
      }
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true; geo.attributes.uv.needsUpdate = true;
    // The hook at the tip, pointing on along the rope (once hooked: its tines over the ring).
    const k = (N - 1) * 3, k2 = (N - 2) * 3;
    _d.set(p[k] - p[k2], p[k + 1] - p[k2 + 1], p[k + 2] - p[k2 + 2]);
    if (_d.lengthSq() < 1e-10) _d.set(0, 1, 0);
    this.hook.position.set(p[k], p[k + 1], p[k + 2]);
    this.hook.quaternion.setFromUnitVectors(_b.set(0, 1, 0), _d.normalize());
  }

  // Another player's rope, from what the network says (phase: net/grapple.js ROPE_NET, 0 none; tip [x, y, z]:
  // where it was thrown; hit: at an anchor; hand: their right hand, or their grip on it, now).
  net(phase, tip, hit, hand) {
    if (!phase) { this.reel(); return; }
    if (phase === 1) { if (this.state !== 'fly') this.throwTo(hand, _a.set(tip[0], tip[1], tip[2]), hit); }
    else if (phase === 2) {
      if (this.state === 'off' || this.state === 'reel') { this.throwTo(hand, _a.set(tip[0], tip[1], tip[2]), true); this._fill(_a); }
      if (this.state !== 'held') { this.state = 'held'; this.hit = true; this.anchor.set(tip[0], tip[1], tip[2]); this.kick = true; this.puffT = ROPE_LOOK.puff; }
    } else if (phase === 3) this.letGo();
    else if (phase === 4) this.reel();
  }
}
