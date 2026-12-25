// Deeper rig layers on the standard 65-bone skeleton, all in code (no new bones), laid over the clips by
// character.js:
//  - breathing through the whole chain (breathe): the in-breath quicker than the out, lifting the chest more
//    than the belly (Spine a little, Spine1 more, Spine2 most), the neck and head turned back against it so the
//    gaze stays put; deeper standing still (idle, cover) and when out of breath (breathRate up after a sprint);
//  - recoil taken up by the arm (recoilArm): the gun's kick no longer just slides the gun in a still hand; the
//    hand goes back and up with it (RIG.recoilArm of the kick), the elbow giving, so the grip stays locked on
//    the gun through each shot (the left hand's IK then follows it);
//  - finger life (setupHands, fingerLife): a hand not holding anything rests with the fingers in a natural
//    cascade (the index least curled, the little finger most), slightly spread, rippling now and then; braced
//    against a wall or landing hard, they splay open and flat. Each finger's bend and spread axes are worked out
//    from the hand's own shape at rest (the palm's normal from the knuckles and which hand), so either hand;
//  - hit reactions by body part (hitPart, partSprings, hitLimbs): a shot's point on the body picks the part it
//    hit; that part reacts on its own spring over whatever the clips are doing: the head snaps, an arm is thrown
//    back the way the shot pushed it (the gun with it, the other hand following), a leg gives at the knee with
//    the body dipping to that side; the torso's own spring (character.js hitKick) as before.
import * as THREE from 'three';

export const RIG = {
  breath: { chain: [['Spine', 0.25], ['Spine1', 0.5], ['Spine2', 0.8]], neck: 0.55, head: 0.3, still: 1.35, base: 0.012, pant: 0.022 },
  recoilArm: 0.7, // share of the gun's kick the arm takes (the rest: the gun moving in the hand)
  hand: {
    mix: 0.25, // how much of the resting pose is laid over a clip's own finger keys (a clip without them: all of it)
    curl: { Index: [0.22, 0.3, 0.2], Middle: [0.3, 0.38, 0.25], Ring: [0.38, 0.45, 0.3], Pinky: [0.46, 0.5, 0.32], Thumb: [0.12, 0.16, 0.1] },
    spread: { Index: 0.06, Middle: 0, Ring: -0.05, Pinky: -0.13, Thumb: 0.05 },
    ripple: 0.05, splayCurl: 0.12, splaySpread: 2.4, ease: 8,
  },
  hit: { k: 150, zeta: 0.45, v: 5.5, head: 0.6, arm: 1.8, fore: 0.7, knee: 1.2, dip: 0.25 },
};

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _mW = new THREE.Matrix4();

const _r1 = new THREE.Quaternion(), _r2 = new THREE.Quaternion();
function rotateWorld(bone, qWorld) {
  const parentQ = bone.parent.getWorldQuaternion(_r2);
  const cur = _r1.copy(parentQ).multiply(bone.quaternion);
  cur.premultiply(qWorld);
  bone.quaternion.copy(parentQ.invert().multiply(cur));
  bone.updateMatrixWorld(true);
}

// ---- breathing ----
// phase: the breath's angle (rad); pant 0..1 (out of breath); still 0..1 (standing still). Turns are local X
// (each spine bone's own side-to-side axis, as the clips bend them).
export function breathe(B, phase, pant, still) {
  const R = RIG.breath, s = Math.sin(phase) + 0.25 * Math.sin(2 * phase); // (quicker in, slower out)
  const amp = (R.base + R.pant * pant) * (1 + (R.still - 1) * still);
  let sum = 0;
  for (const [n, k] of R.chain) if (B[n]) { B[n].rotateX(-s * amp * k); sum += s * amp * k; }
  if (B.Neck) B.Neck.rotateX(sum * R.neck);
  if (B.Head) B.Head.rotateX(sum * R.head);
}

// ---- recoil through the arm ----
// The gun has just been placed (with its kick) in the right hand: move the hand most of the way with it and
// put the gun back where it was in the world, so it now moves less in the hand. armIK(A, B, C, target, pole, w).
export function recoilArm(B, rifle, kick, armIK) {
  const hand = B.RightHand, A = B.RightArm, F = B.RightForeArm;
  if (!hand || !A || !F || kick < 1e-3) return;
  rifle.updateMatrixWorld(true);
  const W = _mW.copy(rifle.matrixWorld); // (where the kick put the gun)
  // where the gun's home in the hand is now, and where the kick took it: the hand goes RIG.recoilArm of that
  const home = rifle.userData._homeW; // set by the caller: the gun's world matrix without the kick
  if (!home) return;
  const pK = _a.setFromMatrixPosition(W), pH = _b.setFromMatrixPosition(home);
  const qK = new THREE.Quaternion().setFromRotationMatrix(W), qH = new THREE.Quaternion().setFromRotationMatrix(home);
  const t = RIG.recoilArm;
  const handP = hand.getWorldPosition(new THREE.Vector3()), handQ = hand.getWorldQuaternion(new THREE.Quaternion());
  const target = handP.addScaledVector(_c.subVectors(pK, pH), t);
  const dq = _q.copy(qK).multiply(qH.invert()); // (the kick's turn, world)
  const wantQ = new THREE.Quaternion().slerp(dq, t).multiply(handQ);
  const sh = A.getWorldPosition(new THREE.Vector3()), el = F.getWorldPosition(new THREE.Vector3());
  const pole = el.sub(sh.add(target).multiplyScalar(0.5)).normalize(); // (the elbow kept in its own plane)
  armIK(A, F, hand, target, pole, 1);
  hand.parent.updateMatrixWorld(true);
  const pq = hand.parent.getWorldQuaternion(new THREE.Quaternion());
  hand.quaternion.copy(pq.invert().multiply(wantQ));
  hand.updateMatrixWorld(true);
  // the gun back where the kick put it, now in the moved hand
  _m.copy(hand.matrixWorld).invert().multiply(W);
  _m.decompose(rifle.position, rifle.quaternion, rifle.scale);
  rifle.updateMatrixWorld(true);
}

// ---- fingers ----
// Each hand's fingers: chains (handGrip.js fingerChains), their rest turns (restTurns), worked out once: per
// joint the local axis it curls about, and for the knuckle the axis it spreads about and which way.
export function setupHands(bones, chainsOf, rest) {
  const out = {};
  for (const side of ['Left', 'Right']) {
    const hand = bones[side + 'Hand'];
    if (!hand) continue;
    const chains = chainsOf(hand, side);
    const idx = chains.find((c) => c.f === 'Index'), pin = chains.find((c) => c.f === 'Pinky') ?? chains.find((c) => c.f === 'Ring'), mid = chains.find((c) => c.f === 'Middle');
        if (!idx || !pin || !mid) continue;
    const joints = chains.flatMap((c) => c.js), r = rest(joints), save = joints.map((j) => j.quaternion.clone());
    for (const j of joints) j.quaternion.copy(r.get(j));
    hand.updateMatrixWorld(true);
    const P = hand.getWorldPosition(new THREE.Vector3()), along = mid.js[0].getWorldPosition(new THREE.Vector3()).sub(P);
    const across = idx.js[0].getWorldPosition(new THREE.Vector3()).sub(pin.js[0].getWorldPosition(new THREE.Vector3())).normalize();
    // the palm's way: (index - little finger) x (wrist to knuckles) is the palm on a left hand, the back on a right
    const n = new THREE.Vector3().crossVectors(across, along).normalize();
    if (side === 'Right') n.negate();
    const fingers = chains.map((ch) => {
      const pts = ch.js.map((j) => j.getWorldPosition(new THREE.Vector3()));
      pts.push(ch.tip ? ch.tip.getWorldPosition(new THREE.Vector3()) : pts[pts.length - 1].clone().add(pts[pts.length - 1].clone().sub(pts[pts.length - 2] ?? P).multiplyScalar(0.8)));
      const curlN = ch.f === 'Thumb' ? n.clone().add(along.clone().normalize()).normalize() : n;
      const axes = ch.js.map((j, i) => {
        const d = _a.subVectors(pts[i + 1], pts[i]).normalize(), w = _b.crossVectors(d, curlN);
        if (w.lengthSq() < 1e-10) w.set(1, 0, 0);
        return w.normalize().applyQuaternion(j.getWorldQuaternion(_q).invert()).clone();
      });
      // spread: about the palm's normal, signed so + moves the finger towards the index side
      const d0 = _a.subVectors(pts[1], pts[0]).normalize();
      const sign = _c.crossVectors(n, d0).dot(across) >= 0 ? 1 : -1;
      const spread = n.clone().multiplyScalar(sign).applyQuaternion(ch.js[0].getWorldQuaternion(_q).invert());
      return { f: ch.f, js: ch.js, axes, spread, rest: ch.js.map((j) => r.get(j).clone()) };
    });
    joints.forEach((j, i) => j.quaternion.copy(save[i]));
    hand.updateMatrixWorld(true);
    // the palm's way and its middle, in the hand's own frame (for keeping it out of the gun: gunGrip.js)
    const hq = hand.getWorldQuaternion(new THREE.Quaternion()).invert();
    const palmN = n.clone().applyQuaternion(hq), palmAt = hand.worldToLocal(P.clone().lerp(mid.js[0].getWorldPosition(new THREE.Vector3()), 0.55));
    out[side] = { hand, fingers, w: 0, splay: 0, palmN, palmAt };
  }
  return out;
}
// free: per side how free the hand is (0 holding, 1 empty); splay: per side how braced (0..1); t: time (s).
export function fingerLife(H, free, splay, t, dt) {
  const R = RIG.hand, k = 1 - Math.exp(-R.ease * dt);
  for (const side of ['Left', 'Right']) {
    const h = H[side];
    if (!h) continue;
    h.w += (free[side] - h.w) * k;
    h.splay += (splay[side] - h.splay) * k;
    // (the clip keys these fingers if they've changed since we last set them: a fist guard stays mostly a fist)
    const j0 = h.fingers[0].js[0], keyed = !h.set || !j0.quaternion.equals(h.set);
    const w = Math.max(h.w * (keyed ? R.mix : 1), h.splay);
    if (w < 0.01) { h.set = null; continue; }
    h.fingers.forEach((F, fi) => {
      const c = R.curl[F.f] ?? R.curl.Middle, sp = (R.spread[F.f] ?? 0) * (1 + (R.splaySpread - 1) * h.splay);
      const rip = R.ripple * Math.max(0, Math.sin(t * 0.9 + fi * 0.7 + (side === 'Left' ? 0 : 2))) ** 3;
      F.js.forEach((j, i) => {
        const curl = (c[i] ?? c[c.length - 1]) * (1 - (1 - R.splayCurl) * h.splay) + rip * (1 - h.splay);
        _q.copy(F.rest[i]);
        if (i === 0) _q.multiply(_q2.setFromAxisAngle(F.spread, sp));
        _q.multiply(_q2.setFromAxisAngle(F.axes[i], curl));
        j.quaternion.slerp(_q, w);
      });
    });
    (h.set ??= new THREE.Quaternion()).copy(j0.quaternion);
    h.hand.updateMatrixWorld(true);
  }
}

// ---- hit reactions by part ----
// The part of the body nearest a world point: 'head', 'armL', 'armR', 'legL', 'legR' or 'torso'.
export function hitPart(B, at) {
  if (!at) return 'torso';
  const parts = [['head', ['Head']], ['torso', ['Spine', 'Spine1', 'Spine2', 'Neck', 'Hips']],
    ['armL', ['LeftArm', 'LeftForeArm', 'LeftHand']], ['armR', ['RightArm', 'RightForeArm', 'RightHand']],
    ['legL', ['LeftUpLeg', 'LeftLeg', 'LeftFoot']], ['legR', ['RightUpLeg', 'RightLeg', 'RightFoot']]];
  let best = 'torso', bd = Infinity;
  for (const [p, names] of parts) for (const n of names) {
    const b = B[n]; if (!b) continue;
    const d = b.getWorldPosition(_a).distanceTo(at) * (p === 'torso' ? 0.9 : 1); // (a little in the torso's favour)
    if (d < bd) { bd = d; best = p; }
  }
  // (between a joint and the next: the arm or leg it's along, not the torso it's nearer the root of)
  for (const [p, a, b] of [['armL', 'LeftArm', 'LeftForeArm'], ['armR', 'RightArm', 'RightForeArm'], ['armL', 'LeftForeArm', 'LeftHand'], ['armR', 'RightForeArm', 'RightHand'],
    ['legL', 'LeftUpLeg', 'LeftLeg'], ['legR', 'RightUpLeg', 'RightLeg'], ['legL', 'LeftLeg', 'LeftFoot'], ['legR', 'RightLeg', 'RightFoot']]) {
    if (!B[a] || !B[b]) continue;
    const p0 = B[a].getWorldPosition(_a), p1 = B[b].getWorldPosition(_b), seg = _c.subVectors(p1, p0), L = seg.lengthSq();
    const t = THREE.MathUtils.clamp(_d.subVectors(at, p0).dot(seg) / L, 0, 1), d = _d.copy(p0).addScaledVector(seg, t).distanceTo(at);
    if (d < bd && d < 0.09) { bd = d; best = p; }
  }
  return best;
}
// The springs: one per part, kicked by a hit there (dir: the way the shot pushed, world; s: how hard).
export function partSprings() { return { head: { x: 0, v: 0 }, armL: { x: 0, v: 0 }, armR: { x: 0, v: 0 }, legL: { x: 0, v: 0 }, legR: { x: 0, v: 0 }, dir: { armL: new THREE.Vector3(), armR: new THREE.Vector3(), head: new THREE.Vector3(), legL: new THREE.Vector3(), legR: new THREE.Vector3() } }; }
export function kickPart(S, part, dir, s) {
  if (!S[part]) return;
  S[part].v += RIG.hit.v * Math.min(1.5, s) * (0.8 + Math.random() * 0.4);
  S.dir[part].copy(dir).setY(0).normalize();
}
// Step the springs and lay them over the pose (after the aim: an arm's jerk shows on the gun too). root: the
// body's root (its facing).
export function hitLimbs(S, B, root, dt) {
  if (!S || dt <= 0) return false;
  const H = RIG.hit, C = 2 * H.zeta * Math.sqrt(H.k);
  let any = false;
  for (const p of ['head', 'armL', 'armR', 'legL', 'legR']) {
    const s = S[p];
    s.v = (s.v - s.x * H.k * dt) / (1 + C * dt + H.k * dt * dt); s.x += s.v * dt;
    if (Math.abs(s.x) < 1e-4 && Math.abs(s.v) < 1e-3) { s.x = s.v = 0; continue; }
    any = true;
    const d = S.dir[p], x = s.x;
    if (p === 'head' && B.Head && B.Neck) {
      const axis = _a.crossVectors(UP, d).normalize(); // (the head knocked back along the shot)
      rotateWorld(B.Neck, _q.setFromAxisAngle(axis, x * H.head * 0.4));
      rotateWorld(B.Head, _q.setFromAxisAngle(axis, x * H.head * 0.6));
    } else if (p === 'armL' || p === 'armR') {
      const s0 = p === 'armL' ? 'Left' : 'Right', A = B[s0 + 'Arm'], F = B[s0 + 'ForeArm'], Hd = B[s0 + 'Hand'];
      if (!A || !F) continue;
      const armDir = _b.subVectors(F.getWorldPosition(_b), A.getWorldPosition(_c)).normalize(), axis = _a.crossVectors(armDir, d);
      if (axis.lengthSq() < 1e-6) continue;
      axis.normalize();
      rotateWorld(A, _q.setFromAxisAngle(axis, x * H.arm * 0.35)); // (thrown the way the shot went)
      if (Hd) { const fd = _b.subVectors(Hd.getWorldPosition(_b), F.getWorldPosition(_c)).normalize(), ax2 = _a.crossVectors(fd, d); if (ax2.lengthSq() > 1e-6) rotateWorld(F, _q.setFromAxisAngle(ax2.normalize(), x * H.fore * 0.35)); }
      if (B[s0 + 'Shoulder']) rotateWorld(B[s0 + 'Shoulder'], _q.setFromAxisAngle(axis, x * H.arm * 0.12));
    } else {
      const s0 = p === 'legL' ? 'Left' : 'Right', U = B[s0 + 'UpLeg'], K = B[s0 + 'Leg'];
      if (!U || !K) continue;
      const ry = root.rotation.y, side = _a.set(Math.cos(ry), 0, -Math.sin(ry)), fwd = _b.set(Math.sin(ry), 0, Math.cos(ry));
      rotateWorld(U, _q.setFromAxisAngle(side, x * H.knee * 0.5)); // (the knee gives: thigh forward, shin back)
      rotateWorld(K, _q.setFromAxisAngle(side, -x * H.knee));
      const lean = (p === 'legL' ? 1 : -1) * x * H.dip; // (the body dips over to the hurt side, and forward)
      for (const [n, k] of [['Spine', 0.4], ['Spine1', 0.35], ['Spine2', 0.25]]) if (B[n]) { rotateWorld(B[n], _q.setFromAxisAngle(fwd, -lean * k)); rotateWorld(B[n], _q.setFromAxisAngle(side, x * H.dip * 0.6 * k)); }
    }
  }
  return any;
}
