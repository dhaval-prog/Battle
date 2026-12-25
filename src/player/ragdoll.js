// Ragdoll deaths: the body goes limp and falls as a body does, under gravity, onto whatever is under it (a slope,
// a step, a crate's edge), against walls, the way the shot or the blast pushed it and the way it was going.
//
// A Verlet particle body (no physics engine): a point at each joint (hips, spine, chest, neck, the top of the
// head, shoulders, elbows, wrists, fingers, hips, knees, ankles, toes), held together by distance constraints made
// from the pose at the moment of death:
//  - rigid ones along the bones, and cross-braced ones that keep the pelvis, the ribcage and the head solid;
//  - ranges (a least and a most) that are the joints' limits: the spine bends a little, the neck some, a knee
//    or an elbow folds only so far and doesn't open past straight, a hand and a foot are fixed on their wrist and
//    ankle; a knee only bends forward (kept in front of its hip-to-ankle line).
// Each point is a small ball that can't go into the ground (Character.groundAt) or through a wall
// (Character.wallRay), with friction where it touches. The bones are then turned to lie along the points: each
// bone's way from its joint to the next, and its roll from a second line (across the hips, across the
// shoulders, the bend of the limb), so the skinned body follows. Once it has stopped moving it sleeps.
import * as THREE from 'three';

export const RAGDOLL = {
  gravity: 9.8,
  sub: 2, // steps a frame
  carry: 0.6, // share of the way it was going the body keeps (the legs stop driving it: the feet catch, it pitches over)
  iter: 10, // constraint passes a step
  air: 0.995, // velocity kept a step in the air
  friction: 0.7, // share of the along-the-ground velocity lost a step touching it
  r: 0.06, // ball size (m, at 1.8 m tall): most points
  rBig: 0.11, // the hips, chest and head
  spine: [0.88, 1.03], // hips to chest: how much shorter/longer than standing
  neck: [0.85, 1.02], // chest to the head's top
  fold: 0.32, // a knee folds until its ends are this share of the leg's length apart
  foldArm: 0.2, // an elbow folds further (the hand to the shoulder)
  side: [0.86, 1.05], // a shoulder to the hip below it: how far the spine bends sideways
  twist: [0.9, 1.06], // a shoulder to the other hip: how far the spine twists
  sleep: { still: 0.003, after: 0.6 }, // m a step, s: asleep
  most: 4, // ragdolls awake at once (the oldest falls asleep first)
  life: 12, // s: asleep anyway
};

// The points: [name, bone, size]
const P = [
  ['hips', 'Hips', 1], ['spine', 'Spine', 0], ['chest', 'Spine2', 1], ['neck', 'Neck', 0], ['head', 'HeadTop_End', 1],
  ['lSh', 'LeftArm', 0], ['lEl', 'LeftForeArm', 0], ['lHa', 'LeftHand', 0], ['lFi', 'LeftHandMiddle1', 0],
  ['rSh', 'RightArm', 0], ['rEl', 'RightForeArm', 0], ['rHa', 'RightHand', 0], ['rFi', 'RightHandMiddle1', 0],
  ['lHp', 'LeftUpLeg', 0], ['lKn', 'LeftLeg', 0], ['lAn', 'LeftFoot', 0], ['lTo', 'LeftToeBase', 0],
  ['rHp', 'RightUpLeg', 0], ['rKn', 'RightLeg', 0], ['rAn', 'RightFoot', 0], ['rTo', 'RightToeBase', 0],
];
const I = Object.fromEntries(P.map((p, i) => [p[0], i]));
// rigid pairs
const RIGID = [
  ['hips', 'spine'], ['spine', 'chest'], ['chest', 'neck'],
  ['chest', 'lSh'], ['chest', 'rSh'], ['lSh', 'rSh'], ['neck', 'lSh'], ['neck', 'rSh'], ['spine', 'lSh'], ['spine', 'rSh'],
  ['hips', 'lHp'], ['hips', 'rHp'], ['lHp', 'rHp'], ['spine', 'lHp'], ['spine', 'rHp'],
  ['neck', 'head'],
  ['lSh', 'lEl'], ['lEl', 'lHa'], ['lHa', 'lFi'], ['lEl', 'lFi'],
  ['rSh', 'rEl'], ['rEl', 'rHa'], ['rHa', 'rFi'], ['rEl', 'rFi'],
  ['lHp', 'lKn'], ['lKn', 'lAn'], ['lAn', 'lTo'], ['lKn', 'lTo'],
  ['rHp', 'rKn'], ['rKn', 'rAn'], ['rAn', 'rTo'], ['rKn', 'rTo'],
];
// the bones turned to the points: [bone, from, to, roll from (a, b): the line across, or a limb's bend]
const DRIVE = [
  ['Hips', 'hips', 'spine', ['lHp', 'rHp']],
  ['Spine', 'spine', 'chest', ['lHp', 'rHp']],
  ['Spine2', 'chest', 'neck', ['lSh', 'rSh']],
  ['Neck', 'neck', 'head', ['lSh', 'rSh']],
  ['LeftArm', 'lSh', 'lEl', ['lHa', 'lEl', 'sh']], ['LeftForeArm', 'lEl', 'lHa', ['lSh', 'lEl', 'sh']],
  ['RightArm', 'rSh', 'rEl', ['rHa', 'rEl', 'sh']], ['RightForeArm', 'rEl', 'rHa', ['rSh', 'rEl', 'sh']],
  ['LeftUpLeg', 'lHp', 'lKn', ['lAn', 'lKn', 'hp']], ['LeftLeg', 'lKn', 'lAn', ['lHp', 'lKn', 'hp']],
  ['RightUpLeg', 'rHp', 'rKn', ['rAn', 'rKn', 'hp']], ['RightLeg', 'rKn', 'rAn', ['rHp', 'rKn', 'hp']],
];
// (a limb's roll is from its bend; 'sh'/'hp': the line across the shoulders/hips helps a straight one out)

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _m0 = new THREE.Matrix4(), _m1 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _pq = new THREE.Quaternion();
const awake = new Set();

export class Ragdoll {
  // model: the character's model; bone(name): its bone; opts: { vel (world m/s), push ({ dir (world, unit), at
  // ('chest'|'hips'|...), speed (m/s) }), ground(x, z, top), wall(from, dir, max) -> distance or null, height }
  constructor(model, bone, opts = {}) {
    this.model = model;
    model.updateMatrixWorld(true);
    const k = (opts.height ?? 1.8) / 1.8;
    this.k = k;
    this.ground = opts.ground; this.wall = opts.wall;
    this.bones = {};
    this.p = []; this.o = []; this.rad = [];
    for (const [name, bn, big] of P) {
      let b = bone(bn), pos;
      if (!b && bn === 'HeadTop_End') { // (no head-top bone: a head's height above the head's joint, along it)
        const h = bone('Head'); if (!h) throw new Error('ragdoll: no head');
        pos = h.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.2 * k, 0).applyQuaternion(h.getWorldQuaternion(_q)));
      } else if (!b) {
        // (missing a finger or a toe: just past the hand or the foot)
        const par = bone(bn.startsWith('Left') ? (bn.includes('Hand') ? 'LeftHand' : 'LeftFoot') : (bn.includes('Hand') ? 'RightHand' : 'RightFoot'));
        if (!par) throw new Error('ragdoll: missing ' + bn);
        pos = par.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.08 * k, 0).applyQuaternion(par.getWorldQuaternion(_q)));
      } else pos = b.getWorldPosition(new THREE.Vector3());
      this.p.push(pos); this.o.push(pos.clone()); this.rad.push((big ? RAGDOLL.rBig : RAGDOLL.r) * k);
    }
    // the way it was going, and the push
    const dt0 = 1 / 60 / RAGDOLL.sub; // (one step: the speed a step at 60 frames a second)
    if (opts.vel) for (const o of this.o) o.addScaledVector(opts.vel, -dt0 * RAGDOLL.carry);
    if (opts.push) {
      const { dir, speed = 2.5, at = 'chest' } = opts.push, c = this.p[I[at]];
      // (each point pushed less the further it is from where it was hit: the body turns about it as it goes)
      for (let i = 0; i < this.p.length; i++) {
        const f = Math.max(0.25, 1 - this.p[i].distanceTo(c) / (1.2 * k));
        this.o[i].addScaledVector(dir, -speed * f * dt0);
      }
    }
    // a pinch of turn (no two the same)
    const tw = (Math.random() - 0.5) * 0.6;
    for (let i = 0; i < this.p.length; i++) { const p = this.p[i], h = this.p[0]; this.o[i].x -= -(p.z - h.z) * tw * dt0; this.o[i].z -= (p.x - h.x) * tw * dt0; }
    // constraints
    this.c = [];
    const d = (a, b) => this.p[I[a]].distanceTo(this.p[I[b]]);
    for (const [a, b] of RIGID) this.c.push([I[a], I[b], d(a, b), d(a, b)]);
    const range = (a, b, lo, hi) => { const r = d(a, b); this.c.push([I[a], I[b], r * lo, r * hi]); };
    range('hips', 'chest', ...RAGDOLL.spine);
    range('chest', 'head', ...RAGDOLL.neck);
    range('lSh', 'head', 0.8, 1.15); range('rSh', 'head', 0.8, 1.15); // (the head's roll)
    // a limb folds only so far and opens only to straight
    const limb = (a, m, e, f) => { const L = d(a, m) + d(m, e); this.c.push([I[a], I[e], L * f, L * 0.999]); };
    limb('lSh', 'lEl', 'lHa', RAGDOLL.foldArm); limb('rSh', 'rEl', 'rHa', RAGDOLL.foldArm); limb('lHp', 'lKn', 'lAn', RAGDOLL.fold); limb('rHp', 'rKn', 'rAn', RAGDOLL.fold);
    // the spine's own limits: bending sideways (a shoulder to the hip under it) and twisting (to the other hip)
    range('lSh', 'lHp', ...RAGDOLL.side); range('rSh', 'rHp', ...RAGDOLL.side);
    range('lSh', 'rHp', ...RAGDOLL.twist); range('rSh', 'lHp', ...RAGDOLL.twist);
    // an elbow bends only one way: the way it was bent at the moment of death (its bend's side kept, _elbows)
    this.elbow = [[I.lSh, I.lEl, I.lHa], [I.rSh, I.rEl, I.rHa]].map(([s, e, h]) => ({ s, e, h, n: this._bendSide(s, e, h) }));
    // the legs not through the body, the arms not through the chest
    const apart = (a, b, m) => this.c.push([I[a], I[b], m * k, Infinity]);
    apart('lKn', 'chest', 0.3); apart('rKn', 'chest', 0.3); apart('lKn', 'rKn', 0.08); apart('lAn', 'rAn', 0.08);
    apart('lHa', 'chest', 0.14); apart('rHa', 'chest', 0.14); apart('lEl', 'hips', 0.12); apart('rEl', 'hips', 0.12);
    apart('lKn', 'lSh', 0.35); apart('rKn', 'rSh', 0.35);
    // the bones, as they are now against the points
    this.drive = [];
    for (const [bn, a, b, roll] of DRIVE) {
      const bone_ = bone(bn); if (!bone_) continue;
      const q0 = bone_.getWorldQuaternion(new THREE.Quaternion());
      const basis = this._basis(I[a], I[b], roll, new THREE.Matrix4());
      this.drive.push({ bone: bone_, a: I[a], b: I[b], roll, q0, inv: basis.clone().invert(), last: new THREE.Vector3(), hips: bn === 'Hips' });
    }
    this.still = 0; this.t = 0; this.asleep = false;
    awake.add(this);
    if (awake.size > RAGDOLL.most) { const oldest = awake.values().next().value; oldest.sleep(); }
  }

  sleep() { this.asleep = true; awake.delete(this); }
  dispose() { awake.delete(this); }

  // A frame: the body moved on (unless asleep) and the bones put along it.
  update(dt) {
    if (!this.asleep) {
      dt = Math.min(dt, 1 / 30);
      const h = dt / RAGDOLL.sub;
      let moved = 0;
      for (let s = 0; s < RAGDOLL.sub; s++) moved = Math.max(moved, this._step(h));
      this.t += dt;
      this.still = moved < RAGDOLL.sleep.still * this.k ? this.still + dt : 0;
      if (this.still > RAGDOLL.sleep.after || this.t > RAGDOLL.life) this.sleep();
    }
    this._pose();
  }

  _step(h) {
    const { p, o, rad } = this, g = RAGDOLL.gravity * h * h;
    let moved = 0;
    for (let i = 0; i < p.length; i++) {
      const x = p[i], v = _a.subVectors(x, o[i]).multiplyScalar(RAGDOLL.air);
      o[i].copy(x);
      x.add(v); x.y -= g;
      // through a wall: stopped at it
      if (this.wall) {
        const len = Math.hypot(v.x, v.z);
        if (len > 1e-4) {
          _b.set(v.x / len, 0, v.z / len);
          const hit = this.wall(_c.set(o[i].x, o[i].y, o[i].z), _b, len + rad[i]);
          if (hit !== null && hit !== undefined) { const keep = Math.max(0, hit - rad[i]); x.x = o[i].x + _b.x * keep; x.z = o[i].z + _b.z * keep; o[i].x = x.x; o[i].z = x.z; }
        }
      }
    }
    for (let it = 0; it < RAGDOLL.iter; it++) {
      for (const [a, b, lo, hi] of this.c) {
        const pa = p[a], pb = p[b], dx = pb.x - pa.x, dy = pb.y - pa.y, dz = pb.z - pa.z;
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const want = len < lo ? lo : len > hi ? hi : len;
        if (want === len) continue;
        const f = (len - want) / len * 0.5;
        pa.x += dx * f; pa.y += dy * f; pa.z += dz * f; pb.x -= dx * f; pb.y -= dy * f; pb.z -= dz * f;
      }
      this._knees();
      this._elbows();
      this._floor();
    }
    this._floor(true);
    for (let i = 0; i < p.length; i++) moved = Math.max(moved, p[i].distanceTo(o[i]));
    // nearly still: settled the rest of the way (the solver's own small shiver taken out)
    if (moved < RAGDOLL.sleep.still * 3 * this.k) for (let i = 0; i < p.length; i++) o[i].lerp(p[i], 0.5);
    return moved;
  }

  // A knee bends only forward: kept in front of its hip-to-ankle line (in front: the way the pelvis faces).
  _knees() {
    const p = this.p, side = _a.subVectors(p[I.lHp], p[I.rHp]), up = _b.subVectors(p[I.spine], p[I.hips]);
    const fwd = _c.crossVectors(side, up); // (left x up: forward)
    const fl = fwd.length(); if (fl < 1e-6) return; fwd.multiplyScalar(1 / fl);
    for (const [h, kn, an] of [[I.lHp, I.lKn, I.lAn], [I.rHp, I.rKn, I.rAn]]) {
      const mid = _d.addVectors(p[h], p[an]).multiplyScalar(0.5), off = _a.subVectors(p[kn], mid).dot(fwd);
      if (off < 0.01 * this.k) { const f = 0.01 * this.k - off; p[kn].addScaledVector(fwd, f * 0.67); p[h].addScaledVector(fwd, -f * 0.165); p[an].addScaledVector(fwd, -f * 0.165); }
    }
  }

  // An elbow's bend, in the chest's own frame (left, up, forward): which side of the shoulder-to-wrist line the
  // elbow sits on (null if the arm is straight: either way then).
  _chestFrame() {
    const p = this.p, l = _a.subVectors(p[I.lSh], p[I.rSh]).normalize(), u = _b.subVectors(p[I.neck], p[I.hips]);
    u.addScaledVector(l, -u.dot(l)).normalize();
    return [l.clone(), u.clone(), _c.crossVectors(l, u).clone()];
  }
  _bendSide(s, e, h) {
    const p = this.p, mid = _d.addVectors(p[s], p[h]).multiplyScalar(0.5), off = new THREE.Vector3().subVectors(p[e], mid);
    if (off.length() < 0.02 * this.k) return null;
    const [l, u, f] = this._chestFrame();
    off.normalize();
    return new THREE.Vector3(off.dot(l), off.dot(u), off.dot(f));
  }
  // Kept on that side: an elbow pushed through to the other (bending backwards) is put back on the line.
  _elbows() {
    const p = this.p;
    let F = null;
    for (const E of this.elbow) {
      if (!E.n) continue;
      F ??= this._chestFrame();
      const n = _d.set(0, 0, 0).addScaledVector(F[0], E.n.x).addScaledVector(F[1], E.n.y).addScaledVector(F[2], E.n.z);
      const mid = _a.addVectors(p[E.s], p[E.h]).multiplyScalar(0.5), off = _b.subVectors(p[E.e], mid).dot(n);
      if (off < 0) { p[E.e].addScaledVector(n, -off * 0.67); p[E.s].addScaledVector(n, off * 0.165); p[E.h].addScaledVector(n, off * 0.165); }
    }
  }

  // Out of the ground (each pass); with friction (once a step, `rub`) where a point touches it.
  _floor(rub = false) {
    if (!this.ground) return;
    const { p, o, rad } = this;
    for (let i = 0; i < p.length; i++) {
      const x = p[i], gy = this.ground(x.x, x.z, Math.max(x.y, o[i].y) + 0.3) + rad[i];
      if (!Number.isFinite(gy) || gy - x.y > 0.5) continue; // (far below a floor: a ledge's side, not its top)
      if (x.y < gy) x.y = gy;
      if (!rub || x.y > gy + 0.01 * this.k) continue;
      // friction: the along-the-ground velocity mostly lost; a bounce kept small
      const f = RAGDOLL.friction;
      o[i].x += (x.x - o[i].x) * f; o[i].z += (x.z - o[i].z) * f;
      if (o[i].y < x.y - 0.03) o[i].y = x.y - 0.03;
    }
  }

  // A basis from a bone's way (from -> to) and its roll line, into m.
  _basis(a, b, roll, m) {
    const p = this.p, dir = _a.subVectors(p[b], p[a]).normalize();
    const s = _b.subVectors(p[I[roll[0]]], p[I[roll[1]]]);
    if (roll[2]) { // (a limb: its bend, with a little of the line across the body so a straight one has a roll)
      const across = roll[2] === 'sh' ? _c.subVectors(p[I.lSh], p[I.rSh]) : _c.subVectors(p[I.lHp], p[I.rHp]);
      s.addScaledVector(across.normalize(), 0.25 * s.length() + 0.02);
    }
    s.addScaledVector(dir, -s.dot(dir));
    if (s.lengthSq() < 1e-8) s.set(1, 0, 0).addScaledVector(dir, -dir.x);
    s.normalize();
    return m.makeBasis(dir, s, _d.crossVectors(dir, s));
  }

  _pose() {
    for (const D of this.drive) {
      const m = this._basis(D.a, D.b, D.roll, _m0);
      // the bone's turn in the world now: what the points turned by since, on what it was
      _m1.multiplyMatrices(m, D.inv);
      _q.setFromRotationMatrix(_m1).multiply(D.q0);
      const par = D.bone.parent;
      par.getWorldQuaternion(_pq);
      D.bone.quaternion.copy(_pq.invert().multiply(_q));
      if (D.hips) D.bone.position.copy(par.worldToLocal(_c.copy(this.p[D.a])));
      D.bone.updateMatrixWorld(true);
    }
  }

  // Where the body lies (the hips), into out.
  center(out) { return out.copy(this.p[I.hips]); }
}
