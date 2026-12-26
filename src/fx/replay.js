// Highlight replays. The last few seconds of every soldier (their place, their turn, every bone's rotation, the
// hips' height and whether they're shown) are kept in a ring, REPLAY.hz times a second. When you kill someone the
// seconds around it are cut out of the ring (REPLAY.before before the kill, REPLAY.after after it, so the fall is
// in it) and kept as a highlight, if it scores higher than the one kept already (a kill streak, a head shot,
// distance). The highlight then plays back on demand: the game stops, the soldiers are posed frame by frame
// (blended between the kept frames), a camera circles in on the one killed and slows right down through the
// moment of the kill. Then everything is put back as it was and the game goes on.
//
// Kept only for the soldiers' bodies: the shots' tracers, flashes and sounds aren't replayed.
import * as THREE from 'three';

export const REPLAY = { hz: 30, before: 3, after: 1.4, slow: 0.3, slowSpan: 0.7, orbit: 0.55, dist: 3.4, height: 1.3, fov: 50 };

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

// Where one soldier's data sits in a frame: root position 3, root turn 4, shown 1, hips position 3, then each bone's turn 4.
const HEAD = 11;
function layout(char) {
  if (char._rpBones) return char._rpBones;
  const bones = [];
  char.model.traverse((o) => { if (o.isBone) bones.push(o); });
  const hips = bones.find((b) => /Hips$/.test(b.name)) ?? bones[0];
  return (char._rpBones = { bones, hips, stride: HEAD + bones.length * 4 });
}
function write(char, out, o) {
  const { bones, hips } = layout(char), r = char.root;
  out[o] = r.position.x; out[o + 1] = r.position.y; out[o + 2] = r.position.z;
  out[o + 3] = r.quaternion.x; out[o + 4] = r.quaternion.y; out[o + 5] = r.quaternion.z; out[o + 6] = r.quaternion.w;
  out[o + 7] = r.visible && !!r.parent ? 1 : 0;
  if (hips) { out[o + 8] = hips.position.x; out[o + 9] = hips.position.y; out[o + 10] = hips.position.z; }
  for (let i = 0, k = o + HEAD; i < bones.length; i++, k += 4) { const q = bones[i].quaternion; out[k] = q.x; out[k + 1] = q.y; out[k + 2] = q.z; out[k + 3] = q.w; }
}
// Poses char from two frames a and b (Float32Arrays, offsets oa, ob), t of the way from a to b.
function apply(char, a, oa, b, ob, t) {
  const { bones, hips } = layout(char), r = char.root;
  r.position.set(a[oa] + (b[ob] - a[oa]) * t, a[oa + 1] + (b[ob + 1] - a[oa + 1]) * t, a[oa + 2] + (b[ob + 2] - a[oa + 2]) * t);
  r.quaternion.set(a[oa + 3], a[oa + 4], a[oa + 5], a[oa + 6]).slerp(_q.set(b[ob + 3], b[ob + 4], b[ob + 5], b[ob + 6]), t);
  r.visible = (t < 0.5 ? a[oa + 7] : b[ob + 7]) > 0.5;
  if (hips) hips.position.set(a[oa + 8] + (b[ob + 8] - a[oa + 8]) * t, a[oa + 9] + (b[ob + 9] - a[oa + 9]) * t, a[oa + 10] + (b[ob + 10] - a[oa + 10]) * t);
  for (let i = 0, ka = oa + HEAD, kb = ob + HEAD; i < bones.length; i++, ka += 4, kb += 4) {
    bones[i].quaternion.set(a[ka], a[ka + 1], a[ka + 2], a[ka + 3]).slerp(_q2.set(b[kb], b[kb + 1], b[kb + 2], b[kb + 3]), t);
  }
}

// How good a kill is to keep: { streak, head, dist }.
export function killScore({ streak = 1, head = false, dist = 0 } = {}) { return streak * 15 + (head ? 6 : 0) + Math.min(dist, 120) / 10; }

export class Replay {
  // chars(): the soldiers to keep (Characters: .root, .model); hero: the one whose kills are kept.
  constructor(chars) {
    this.chars = chars;
    this.n = Math.ceil((REPLAY.before + REPLAY.after) * REPLAY.hz) + 2; // frames in the ring
    this.times = new Float64Array(this.n); this.head = -1; this.count = 0;
    this.t = 0; this._acc = 0;
    this.pending = []; // kills waiting for their after-seconds: { at, victim, killer, score }
    this.best = null; // the highlight kept: { frames: [{ t, data: Map(char -> Float32Array) }], at, victim, killer, score, label }
    this.playing = null;
  }
  reset() { this.head = -1; this.count = 0; this.pending.length = 0; this.best = null; this.t = 0; this._acc = 0; }
  // Each tick of play.
  record(dt) {
    this.t += dt; this._acc += dt;
    if (this._acc < 1 / REPLAY.hz) return;
    this._acc %= 1 / REPLAY.hz;
    this.head = (this.head + 1) % this.n; this.count = Math.min(this.count + 1, this.n);
    this.times[this.head] = this.t;
    for (const c of this.chars()) {
      if (!c?.model || !c.root) continue;
      const L = layout(c);
      if (!c._rpRing || c._rpRing.length !== this.n * L.stride) { c._rpRing = new Float32Array(this.n * L.stride); c._rpFrom = this.t; }
      write(c, c._rpRing, this.head * L.stride);
    }
    for (let i = this.pending.length - 1; i >= 0; i--) if (this.t >= this.pending[i].at + REPLAY.after) this._cut(this.pending.splice(i, 1)[0]);
  }
  // A kill to keep, if it's the best so far: o { victim, killer (Characters), streak, head, dist, label }.
  kill(o) {
    const score = killScore(o);
    if (this.best && this.best.score > score) return false;
    this.pending.push({ ...o, at: this.t, score });
    return true;
  }
  _cut(k) {
    if (this.best && this.best.score > k.score) return;
    const frames = [], from = k.at - REPLAY.before;
    for (let j = this.count - 1; j >= 0; j--) {
      const i = (this.head - j + this.n) % this.n, t = this.times[i];
      if (t < from) continue;
      const data = new Map();
      for (const c of this.chars()) {
        if (!c?._rpRing || c._rpFrom > t) continue;
        const s = layout(c).stride;
        data.set(c, c._rpRing.slice(i * s, (i + 1) * s));
      }
      frames.push({ t: t - k.at, data });
    }
    if (frames.length >= 2) this.best = { frames, victim: k.victim, killer: k.killer, score: k.score, label: k.label ?? '' };
  }
  get has() { return !!this.best; }

  // Plays the highlight: camera (moved, put back after), onDone(). Each frame after: update(dt) (true while playing).
  play(camera, onDone) {
    if (!this.best || this.playing) return false;
    const saved = new Map();
    for (const c of this.best.frames[0].data.keys()) { const s = new Float32Array(layout(c).stride); write(c, s, 0); saved.set(c, s); }
    for (const c of this.chars()) if (c?.root && !saved.has(c)) { saved.set(c, null); c._rpWas = c.root.visible; c.root.visible = false; } // (not in it: hidden)
    this.playing = { t: this.best.frames[0].t, camera, onDone, saved, cam: { p: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov } };
    return true;
  }
  stop() {
    const P = this.playing;
    if (!P) return;
    for (const [c, s] of P.saved) { if (s) apply(c, s, 0, s, 0, 0); else c.root.visible = c._rpWas ?? true; c.root.updateMatrixWorld(true); }
    P.camera.position.copy(P.cam.p); P.camera.quaternion.copy(P.cam.q); P.camera.fov = P.cam.fov; P.camera.updateProjectionMatrix();
    this.playing = null;
    P.onDone?.();
  }
  // The speed at highlight time t (s from the kill): slow through the kill itself.
  static speedAt(t) { const d = Math.abs(t) / REPLAY.slowSpan; return d >= 1 ? 1 : REPLAY.slow + (1 - REPLAY.slow) * d * d; }
  update(dt) {
    const P = this.playing;
    if (!P) return false;
    const F = this.best.frames, end = F[F.length - 1].t;
    P.t += dt * Replay.speedAt(P.t);
    if (P.t >= end) { this.stop(); return false; }
    let i = 0;
    while (i < F.length - 2 && F[i + 1].t < P.t) i++;
    const a = F[i], b = F[i + 1], k = THREE.MathUtils.clamp((P.t - a.t) / Math.max(1e-6, b.t - a.t), 0, 1);
    for (const [c, da] of a.data) { const db = b.data.get(c) ?? da; apply(c, da, 0, db, 0, k); c.root.updateMatrixWorld(true); }
    // The camera: circling the one killed (its hips), from behind the killer's side, closing in a little.
    const v = this.best.victim, kr = this.best.killer;
    const at = v?.model ? (layout(v).hips ?? v.root).getWorldPosition(_v) : _v.set(0, 1, 0);
    const from = kr?.root ? _v2.copy(kr.root.position).sub(at).setY(0) : _v2.set(1, 0, 0);
    if (from.lengthSq() < 1e-4) from.set(1, 0, 0);
    const base = Math.atan2(from.x, from.z) + 0.9, s = (P.t - F[0].t) / (end - F[0].t);
    const ang = base + (s - 0.5) * REPLAY.orbit * Math.PI, dist = REPLAY.dist * (1.15 - 0.3 * s);
    P.camera.position.set(at.x + Math.sin(ang) * dist, at.y + REPLAY.height * (0.9 - 0.3 * s), at.z + Math.cos(ang) * dist);
    P.camera.lookAt(at);
    if (P.camera.fov !== REPLAY.fov) { P.camera.fov = REPLAY.fov; P.camera.updateProjectionMatrix(); }
    return true;
  }
}
