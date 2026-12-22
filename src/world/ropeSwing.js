// The grappling rope (player/controller.js startGrapple, 'rope' moves; net/grapple.js the anchors and limits).
//
// AnchorFrame: a timber A-frame, its beam across the way the swing goes, a steel ring bolted under the beam's
// middle: what the rope's hook catches on. Its legs stop a body (solid).
//
// GrappleRope: one player's rope, thrown from the right hand to an anchor and back. A chain of points (verlet:
// each kept its share of the rope's length from the next, pulled down, a little drag), its two ends pinned as
// the rope is used:
//   fly   the hook flies from the hand to where it was thrown along a shallow arc, the rope paying out behind it;
//   held  hooked on: from the ring to the hands, taut (a twang along it as it bites, dying away);
//   loose let go: hanging from the ring, the free end swinging and falling (missed: the hook falls too);
//   reel  the hook pulled back to the hand, the rope coming in after it; then put away (off).
// Drawn as a tube round the points (a braided texture along it), its vertices rewritten in place each frame: no
// new geometry, nothing made per frame. A small steel hook at the tip, and a puff of dust where it bites.
//
// swingStep: the swing itself, a pendulum (the hands kept the rope's length from the ring).
import * as THREE from 'three';

const _d = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _bn = new THREE.Vector3();

// One step of a pendulum: pos (the bob) kept R from pivot, vel its velocity, force (m/s², besides gravity) pushing
// it, damp the drag (/s). Both vectors changed in place.
export function swingStep(pos, vel, pivot, R, force, damp, dt, g = 9.8) {
  vel.x += force.x * dt; vel.y += (force.y - g) * dt; vel.z += force.z * dt;
  vel.multiplyScalar(Math.exp(-damp * dt));
  pos.addScaledVector(vel, dt);
  _d.subVectors(pos, pivot);
  const l = _d.length() || 1;
  _d.multiplyScalar(1 / l);
  pos.copy(pivot).addScaledVector(_d, R);
  vel.addScaledVector(_d, -vel.dot(_d)); // (along the rope: none)
  return pos;
}

// The swing's angle from hanging straight down (rad), for a bob at pos.
export function swingAngle(pos, pivot) {
  _d.subVectors(pos, pivot);
  return Math.acos(Math.max(-1, Math.min(1, -_d.y / (_d.length() || 1))));
}

// ---- the anchor frame ------------------------------------------------------------------------------------------

// span: from the ring to each A-frame (along the beam); splay: each A-frame's legs apart at the foot, half (along
// the swing); over: the beam this far over the ring.
export const FRAME = { span: 3.6, splay: 2.3, over: 0.42 };
const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.85 });
const woodDark = new THREE.MeshStandardMaterial({ color: 0x5e3b22, roughness: 0.9 });
const steel = new THREE.MeshStandardMaterial({ color: 0x8e959c, roughness: 0.35, metalness: 0.8 });
const lashMat = new THREE.MeshStandardMaterial({ color: 0xb08a55, roughness: 0.95 });

export class AnchorFrame {
  // at: the ring (Vector3); dir: the way the swing goes (level); floor(x, z): the ground's height there.
  constructor(scene, { at, dir, floor = () => 0 }) {
    this.at = at.clone(); this.dir = new THREE.Vector3(dir.x, 0, dir.z).normalize();
    this.group = new THREE.Group(); this.group.name = 'grapple_anchor';
    this.solid = new THREE.Group(); this.solid.name = 'grapple_anchor_frame'; // (the legs: what stops a body)
    this.group.add(this.solid);
    scene.add(this.group);
    const S = FRAME, side = new THREE.Vector3(-this.dir.z, 0, this.dir.x), top = at.y + S.over;
    const up = new THREE.Vector3(0, 1, 0);
    const beam = (a, b, r, mat, solid = false) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.08, a.distanceTo(b), 8), mat);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(up, _d.subVectors(b, a).normalize());
      m.castShadow = true; m.receiveShadow = true;
      (solid ? this.solid : this.group).add(m);
      return m;
    };
    beam(at.clone().addScaledVector(side, S.span + 0.5).setY(top), at.clone().addScaledVector(side, -S.span - 0.5).setY(top), 0.2, wood);
    for (const sd of [1, -1]) {
      const head = at.clone().addScaledVector(side, sd * S.span).setY(top);
      const feet = [1, -1].map((f) => { const v = head.clone().addScaledVector(this.dir, f * S.splay); v.y = floor(v.x, v.z) - 0.3; return v; });
      for (const f of feet) beam(f, head, 0.17, wood, true);
      const mid = feet.map((f) => f.clone().lerp(head, 0.42));
      beam(mid[0], mid[1], 0.1, woodDark);
      // (a brace from each A-frame's head in along the beam: it doesn't rack)
      beam(head.clone().setY(top - 1.3), head.clone().addScaledVector(side, -sd * 1.3).setY(top - 0.05), 0.07, woodDark);
    }
    // The ring: a steel eye on a shank through a plate under the beam, lashed on with rope, hanging open along
    // the swing (what the hook bites into).
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.32), steel);
    plate.position.set(at.x, top - 0.22, at.z); plate.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.dir);
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.03, 8, 18), steel);
    eye.position.set(at.x, at.y + 0.08, at.z); eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), side);
    const sh = top - 0.22 - (at.y + 0.2);
    const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, Math.max(0.05, sh), 6), steel);
    shank.position.set(at.x, at.y + 0.2 + sh / 2, at.z);
    const lash = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 6, 14), lashMat);
    lash.position.set(at.x, top, at.z); lash.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), side);
    for (const m of [plate, eye, shank, lash]) { m.castShadow = true; this.group.add(m); }
    this.ring = eye;
  }
}

// ---- the rope -------------------------------------------------------------------------------------------------

// N: points along it; radius (m); braid: the texture's repeat along it (m); iters: the length kept, passes a step;
// drag (/s); fly: the hook's speed (m/s), arc: its path bowed up (of the distance); twang: how far (m) the middle
// jumps sideways as the hook bites (dying away with the drag); hang: how long (s) a let-go rope hangs from the ring
// before it's pulled back; reel: the hook coming back (m/s); slack: the rope paid out in flight, more than the
// hand to the hook; puff: the dust where it bites (s).
export const ROPE_LOOK = { N: 18, radius: 0.026, sides: 6, braid: 0.11, iters: 6, drag: 1.2, fly: 30, arc: 0.12, twang: 0.22, hang: 0.6, reel: 26, slack: 1.12, puff: 0.45 };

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
    this.hook = new THREE.Group(); this.hook.name = 'grapple_hook';
    const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.2, 6), steel); shank.position.y = 0.1;
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.01, 5, 10), steel); eye.position.y = -0.01;
    this.hook.add(shank, eye);
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI * 2 / 3, tine = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 5, 8, Math.PI * 0.9), steel);
      tine.position.set(Math.cos(a) * 0.06, 0.2, Math.sin(a) * 0.06);
      tine.rotation.set(0, -a, Math.PI);
      this.hook.add(tine);
    }
    for (const m of this.hook.children) m.castShadow = true;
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
  letGo() { if (this.state === 'held' || this.state === 'fly') { this.state = 'loose'; this.t = 0; } }

  // Pull it back now (a missed throw, or cancelled).
  reel() { if (this.state !== 'off' && this.state !== 'reel') { this.state = 'reel'; this.t = 0; } }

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
      this.len = this.hand.distanceTo(this.tip); // (taut: the body's weight on it)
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
