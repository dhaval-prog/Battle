// A vertical ascender: a steel cable from a plate bolted to the floor up to a pulley on a short steel arm
// (a davit), clamped over the edge of a high platform (a sofa's seat, the TV unit's top). Walk into the cable
// to grab its ascender (a clamp with a handle that runs up the cable): it pulls you up fast, and at the top
// you swing off onto the platform (player/controller.js 'ascend'). From the platform, walk back over the
// edge to it to ride down.
//
// The cable is a rope (verlet points between its two anchors, a little slack): it hangs and sways on its own,
// and while someone hangs on it, it runs taut through their hands. Drawn as a thin tube rebuilt from the points
// while it moves (it sleeps once it's still).
import * as THREE from 'three';

const ROPE = { n: 22, slack: 1.004, iters: 14, damping: 0.985, gravity: 9.8, radius: 0.028, sleep: 0.0004 };
const DEVICE = { rest: 1.15, back: 2.2 }; // where the ascender waits up the cable (m), how fast it slides back down it (m/s)

const steel = new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.45, metalness: 0.85 });
const cableMat = new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.6, metalness: 0.5 });
const orange = new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.5, metalness: 0.1 }); // (seen from afar)
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

// foot: the cable's foot on the floor; top: its top, under the pulley; dir: from the cable to the platform
// (level, unit); edge: how far from the cable the platform's edge is, along dir (the davit's clamp is there).
export class Ascender {
  constructor(scene, { foot, top, dir, edge }) {
    this.foot = foot.clone(); this.top = top.clone(); this.dir = dir.clone().setY(0).normalize(); this.edge = edge;
    this.group = new THREE.Group();
    this.group.name = 'ascender';
    scene.add(this.group);
    this._build();
    // The rope: points from the top (pinned) down to the foot (pinned).
    const L = this.top.distanceTo(this.foot) * ROPE.slack;
    this.seg = L / (ROPE.n - 1);
    this.p = Array.from({ length: ROPE.n }, (_, i) => this.top.clone().lerp(this.foot, i / (ROPE.n - 1)));
    this.q = this.p.map((v) => v.clone()); // last step's points (verlet)
    this.curve = new THREE.CatmullRomCurve3(this.p.map((v) => v.clone()));
    this.tube = new THREE.Mesh(new THREE.BufferGeometry(), cableMat);
    this.tube.castShadow = true;
    this.group.add(this.tube);
    this.hand = null; // where a climber's hands hold the cable, or null
    this.deviceY = this.foot.y + DEVICE.rest;
    this.awake = 2; // s it stays awake after something moved it
    this._t = 0;
    this._draw();
  }

  _build() {
    const g = this.group, f = this.foot, t = this.top, d = this.dir, side = _v.set(-d.z, 0, d.x).clone();
    const add = (geo, mat, at, look) => { const m = new THREE.Mesh(geo, mat); m.position.copy(at); if (look) m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), look); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    // The floor plate, its four bolts, and an orange sleeve on the cable's foot (so it's seen across the room).
    const plate = add(new THREE.BoxGeometry(0.5, 0.05, 0.5), steel, f.clone().setY(f.y + 0.025));
    plate.rotation.y = Math.atan2(d.x, d.z);
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 8), steel, f.clone().addScaledVector(d, a * 0.18).addScaledVector(side, b * 0.18).setY(f.y + 0.06));
    add(new THREE.CylinderGeometry(0.06, 0.07, 0.35, 12), orange, f.clone().setY(f.y + 0.2));
    // The davit: a clamp over the platform's edge, a post up from it, and an arm out over the cable with the pulley.
    // (The post stands to one side of the cable, out of the way of the swing onto the platform.)
    const clampAt = f.clone().addScaledVector(d, this.edge + 0.12).addScaledVector(side, 0.55);
    const postTop = clampAt.clone().setY(t.y + 0.25);
    const deck = t.y - DAVIT_RISE; // (the platform's height)
    const clamp = add(new THREE.BoxGeometry(0.42, 0.22, 0.5), steel, clampAt.clone().setY(deck + 0.05));
    clamp.rotation.y = Math.atan2(d.x, d.z);
    add(new THREE.BoxGeometry(0.4, 0.5, 0.06), steel, f.clone().addScaledVector(d, this.edge - 0.03).addScaledVector(side, 0.55).setY(deck - 0.22)).rotation.y = Math.atan2(d.x, d.z); // (its jaw down the front)
    const post = add(new THREE.CylinderGeometry(0.055, 0.07, postTop.y - deck, 12), steel, clampAt.clone().setY((deck + postTop.y) / 2));
    post.material = orange;
    const armFrom = postTop.clone(), armTo = t.clone().setY(postTop.y);
    const armLen = armFrom.distanceTo(armTo);
    add(new THREE.CylinderGeometry(0.045, 0.045, armLen, 10), steel, armFrom.clone().lerp(armTo, 0.5), _w.subVectors(armTo, armFrom).normalize().clone());
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.25, 8), steel, t.clone().setY((t.y + postTop.y) / 2 + 0.05)); // (the pulley's hanger)
    const pulley = add(new THREE.TorusGeometry(0.1, 0.03, 8, 20), steel, t.clone().setY(t.y + 0.08));
    pulley.rotation.y = Math.atan2(side.x, side.z) + Math.PI / 2;
    // The ascender: a dark clamp on the cable with an orange handle.
    this.device = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.22, 0.07), steel);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.05), orange);
    handle.position.set(0, -0.15, -0.06);
    body.castShadow = handle.castShadow = true;
    this.device.add(body, handle);
    this.device.rotation.y = Math.atan2(d.x, d.z);
    g.add(this.device);
  }

  // A climber's hands on the cable at `at` (or null: let go). The ascender goes with them.
  hold(at) {
    if (at) { this.hand = (this.hand ?? new THREE.Vector3()).copy(at); this.awake = 2; }
    else if (this.hand) {
      // Let go: the cable springs back from where the hands pulled it, and swings.
      const k = (this.top.y - this.hand.y) / (this.top.y - this.foot.y), n = this.p.length;
      for (let i = 1; i < n - 1; i++) {
        const w = Math.max(0, 1 - Math.abs(i / (n - 1) - k) * 3);
        this.q[i].addScaledVector(this.dir, -0.012 * w); // (as if it had been moving back towards the climber)
      }
      this.hand = null; this.awake = 3;
    }
  }

  update(dt) {
    this._t += dt;
    // The ascender: in the hands, or sliding back down the cable to where it waits.
    const rest = this.foot.y + DEVICE.rest;
    if (this.hand) this.deviceY += (this.hand.y - this.deviceY) * Math.min(1, dt * 16);
    else if (this.deviceY !== rest) { this.awake = Math.max(this.awake, 0.5); this.deviceY = this.deviceY > rest ? Math.max(rest, this.deviceY - DEVICE.back * dt) : rest; }
    if (this.awake <= 0) return;
    this.awake -= dt;
    dt = Math.min(dt, 1 / 30);
    const P = this.p, Q = this.q, n = P.length, g = ROPE.gravity * dt * dt;
    // A breath of air in the room: the cable drifts a little.
    const wind = _w.set(Math.sin(this._t * 0.7) * 0.02, 0, Math.cos(this._t * 0.53) * 0.02).multiplyScalar(dt * dt);
    let moved = 0;
    for (let i = 1; i < n - 1; i++) {
      const p = P[i], q = Q[i];
      const vx = (p.x - q.x) * ROPE.damping, vy = (p.y - q.y) * ROPE.damping, vz = (p.z - q.z) * ROPE.damping;
      q.copy(p);
      p.x += vx + wind.x; p.y += vy - g; p.z += vz + wind.z;
      moved = Math.max(moved, vx * vx + vy * vy + vz * vz);
    }
    if (this.hand) {
      // Held: taut, in two straight runs through the hands (no swing of its own; it keeps still between steps).
      const k = (this.top.y - this.hand.y) / (this.top.y - this.foot.y), pin = Math.min(n - 2, Math.max(1, Math.round(k * (n - 1))));
      for (let i = 1; i < n - 1; i++) {
        if (i <= pin) P[i].lerpVectors(this.top, this.hand, i / pin);
        else P[i].lerpVectors(this.hand, this.foot, (i - pin) / (n - 1 - pin));
        Q[i].copy(P[i]);
      }
    } else for (let it = 0; it < ROPE.iters; it++) {
      // Free: each piece kept to its length, the ends fixed.
      P[0].copy(this.top); P[n - 1].copy(this.foot);
      for (let i = 0; i < n - 1; i++) {
        const a = P[i], b = P[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const k = (d - this.seg) / d, fa = i === 0 ? 0 : 1, fb = i + 1 === n - 1 ? 0 : 1, s = fa + fb;
        a.x += dx * k * fa / s; a.y += dy * k * fa / s; a.z += dz * k * fa / s;
        b.x -= dx * k * fb / s; b.y -= dy * k * fb / s; b.z -= dz * k * fb / s;
      }
    }
    if (moved < ROPE.sleep * dt && !this.hand) this.awake = Math.min(this.awake, 0.3);
    this._draw();
  }

  _draw() {
    const pts = this.curve.points;
    for (let i = 0; i < this.p.length; i++) pts[i].copy(this.p[i]);
    this.tube.geometry.dispose();
    this.tube.geometry = new THREE.TubeGeometry(this.curve, 40, ROPE.radius, 6, false);
    // The ascender sits on the cable at its height.
    const k = THREE.MathUtils.clamp((this.top.y - this.deviceY) / (this.top.y - this.foot.y), 0, 1);
    this.curve.getPoint(k, this.device.position);
    this.device.position.y = this.deviceY;
  }
}
// How far the pulley is above the platform it serves (main.js places them).
export const DAVIT_RISE = 2.45;
