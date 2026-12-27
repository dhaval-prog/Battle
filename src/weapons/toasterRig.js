// The Toastanator's moving parts, in the gun's own frame (that of its marks: world/newGuns.js FILE_GUNS.toaster;
// +Z the barrel, +Y up, +X its left side). The model has its own parts (nodes, split off in Blender): 'knob' on its
// top, 'hatch' its left side panel, 'cavity' the box behind it and 'elements' the heating rods in that; an older
// one-piece model gets them made here instead (a lever on its right side, the panel's triangles copied):
//  - the knob on top (the lever): snapped down as each slice pops, springing back up (fluttering in a fast burst,
//    never quite getting back up); pushed down by the left hand at the end of a reload;
//  - the side hatch on its left on a hinge at its bottom edge, opened in a reload onto the dark inside, its heating
//    elements glowing with the heat; the crust tray slid out of it and tipped (the old crusts fall and lie on the
//    ground), a new loaf put in, the hatch slapped shut;
//  - the heat dial on its right side (hidden now: the model has its own gauge): a needle over a face of its own, rising with the heat, shaking near the
//    top, spun when the jam is slapped clear, bounced when it's tapped (inspect);
//  - the core's rings: a glow over its copper coils, brighter and pulsing faster as it heats, flickering jammed;
//  - its metal tinted by the heat: chrome turning golden, then blue-purple, cooling back;
//  - the kick in the hands: a rattle sideways with each slice and a buzz that grows with the heat (pose: added
//    to the gun's pose, weapons/gunAnim.js extra).
import * as THREE from 'three';
import { TOAST } from '../net/protocol.js';

export const TOASTER = {
  lever: { x: -0.1035, z: 0.19, top: 0.236, bottom: 0.14, back: 0.075 }, // its slot (m), how long it takes to spring up (s) (an old model)
  knob: { travel: 0.011 }, // how far the knob on top goes down (m)
  dial: { at: [-0.0952, 0.185, -0.005], r: 0.0285, from: -2.25, to: 2.25 }, // the face; the needle's sweep (rad, cold to overheated)
  hatch: { x: 0.088, y0: 0.052, y1: 0.267, z0: 0.006, z1: 0.208, open: 1.75 }, // its left side panel (its hinge: x, y0); how far it opens (rad)
  rings: { z: [-0.084, -0.104, -0.124], y: 0.205, r: 0.057 },
  tint: { gold: new THREE.Color(0xe0a84a), blue: new THREE.Color(0x5b4fb4) },
  crust: 0x8a5426, loaf: 0xd9a35c,
};
const L = TOASTER.lever;
const ease = (x) => x * x * (3 - 2 * x);
const seg = (p, a, b) => (p <= a ? 0 : p >= b ? 1 : ease((p - a) / (b - a)));
const rand = (a, b) => a + Math.random() * (b - a);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4();

// The dial's face: a cream card, green, amber and red bands round its edge, ticks.
let FACE = null;
function dialFace() {
  if (FACE) return FACE;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), R = 60, a0 = -Math.PI / 2 + TOASTER.dial.from, a1 = -Math.PI / 2 + TOASTER.dial.to;
  x.fillStyle = '#20201e'; x.beginPath(); x.arc(64, 64, 64, 0, 7); x.fill();
  x.fillStyle = '#efe6cf'; x.beginPath(); x.arc(64, 64, R, 0, 7); x.fill();
  const band = (f0, f1, col) => { x.strokeStyle = col; x.lineWidth = 12; x.beginPath(); x.arc(64, 64, R - 9, a0 + (a1 - a0) * f0, a0 + (a1 - a0) * f1); x.stroke(); };
  band(0, TOAST.hot, '#4f9a3c'); band(TOAST.hot, TOAST.burnt, '#e0a12a'); band(TOAST.burnt, 1, '#c8321e');
  x.strokeStyle = '#2a2520'; x.lineWidth = 2.5;
  for (let i = 0; i <= 10; i++) { const a = a0 + (a1 - a0) * i / 10, r0 = i % 5 ? R - 16 : R - 22; x.beginPath(); x.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0); x.lineTo(64 + Math.cos(a) * (R - 3), 64 + Math.sin(a) * (R - 3)); x.stroke(); }
  x.fillStyle = '#2a2520'; x.font = 'bold 15px sans-serif'; x.textAlign = 'center'; x.fillText('HEAT', 64, 92);
  FACE = new THREE.CanvasTexture(c); FACE.colorSpace = THREE.SRGBColorSpace; FACE.anisotropy = 4;
  return FACE;
}

// The model's triangles inside a box (in frame F), facing +X: a copy, in F's frame (the hatch: its own panel).
function copyPanel(F, box) {
  F.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(F.matrixWorld).invert(), out = [];
  F.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.userData.toasterPart || !o.geometry?.attributes.position) return;
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, I = g.index;
    const rel = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), nm = new THREE.Matrix3().getNormalMatrix(rel);
    const pos = [], nor = [], uv = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], n = new THREE.Vector3();
    const tri = (I ? I.count : P.count) / 3;
    for (let t = 0; t < tri; t++) {
      const ids = [0, 1, 2].map((k) => (I ? I.getX(t * 3 + k) : t * 3 + k));
      let ok = true;
      for (let k = 0; k < 3; k++) { v[k].fromBufferAttribute(P, ids[k]).applyMatrix4(rel); const p = v[k]; if (p.x < box.x - 0.0015 || p.y < box.y0 || p.y > box.y1 || p.z < box.z0 || p.z > box.z1) { ok = false; break; } }
      if (!ok) continue;
      if (N) { n.set(0, 0, 0); for (let k = 0; k < 3; k++) n.add(_b.fromBufferAttribute(N, ids[k]).applyMatrix3(nm)); n.normalize(); } // (its own normals: the winding may be either way)
      else n.subVectors(v[1], v[0]).cross(_a.subVectors(v[2], v[0])).normalize();
      if (n.x < 0.35) continue;
      for (let k = 0; k < 3; k++) {
        pos.push(v[k].x, v[k].y, v[k].z);
        if (N) { _b.fromBufferAttribute(N, ids[k]).applyMatrix3(nm).normalize(); nor.push(_b.x, _b.y, _b.z); }
        if (U) uv.push(U.getX(ids[k]), U.getY(ids[k]));
      }
    }
    if (!pos.length) return;
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (nor.length) ng.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); else ng.computeVertexNormals();
    if (uv.length) ng.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const m = new THREE.Mesh(ng, o.material);
    m.userData.toasterPart = true; m.castShadow = true;
    out.push(m);
  });
  return out;
}

export class ToasterRig {
  // F: the gun's frame (its marks' parent). o: { scene, pops, smoke, play(name, opts), floorAt(x, z, y), tile }
  constructor(F, o) {
    this.F = F; this.o = o;
    this.lv = 0; this.lvHold = 0; this.flutter = 0; // the lever: how far down (0..1)
    this.needle = 0; this.spin = 0; this.bounce = 0; // the dial: the needle's angle now, its spin, a tap's bounce
    this.rattle = 0; this.rSide = 1; this.t = 0;
    this.pose = { pos: new THREE.Vector3(), rot: new THREE.Quaternion() };
    this.crusts = []; // fallen crusts: { m, v, spin, t, rest }
    this.dumped = false; this.loafIn = false;
    const add = (obj, par = F) => { obj.userData.toasterPart = true; obj.traverse((c) => { c.userData.toasterPart = true; c.userData.noAO = true; }); par.add(obj); return obj; };
    const chrome = new THREE.MeshStandardMaterial({ color: 0xc9ccd2, metalness: 0.85, roughness: 0.28 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x141312, roughness: 0.9 });
    const red = new THREE.MeshStandardMaterial({ color: 0x8a2a18, roughness: 0.45 });
    const part = (n) => { const o2 = F.getObjectByName(n); return o2 && !o2.userData.toasterPart ? o2 : null; };
    this.parts = { knob: part('knob'), hatch: part('hatch'), elements: part('elements'), cavity: part('cavity') };
    if (this.parts.knob) this.knob = this._mover(this.parts.knob);
    // The lever (an old model): its slot, and the lever in it (a stem out of the slot, a red knob).
    const slot = add(new THREE.Mesh(new THREE.BoxGeometry(0.003, L.top - L.bottom + 0.014, 0.0075), dark));
    slot.position.set(L.x - 0.0005, (L.top + L.bottom) / 2, L.z);
    this.lever = add(new THREE.Group());
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.006, 0.006), chrome); stem.position.x = -0.008; this.lever.add(stem);
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.03), red); knob.position.x = -0.019; this.lever.add(knob);
    this.lever.position.set(L.x, L.top, L.z);
    if (this.knob) { slot.visible = false; this.lever.visible = false; }
    // The dial: its face and needle (with a cap).
    const D = TOASTER.dial;
    this.dial = add(new THREE.Group());
    this.dial.position.fromArray(D.at); this.dial.rotation.y = -Math.PI / 2; // (facing out of its right side, -X)
    const face = new THREE.Mesh(new THREE.CircleGeometry(D.r, 32), new THREE.MeshStandardMaterial({ map: dialFace(), roughness: 0.35, metalness: 0 }));
    this.dial.add(face);
    this.needleObj = new THREE.Group(); this.needleObj.position.z = 0.0012; this.dial.add(this.needleObj);
    this.dial.visible = false; // (left off: the model's own gauge shows, not a face and needle laid over it)
    const nd = new THREE.Mesh(new THREE.BoxGeometry(0.0022, D.r * 0.86, 0.0012), new THREE.MeshStandardMaterial({ color: 0xb01d10, roughness: 0.4 }));
    nd.position.y = D.r * 0.35; this.needleObj.add(nd);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.003, 12), dark); cap.rotation.x = Math.PI / 2; this.needleObj.add(cap);
    // The hatch: a hinge at the panel's bottom edge, the panel copied onto it; the dark inside behind it.
    const H = TOASTER.hatch, hz = (H.z0 + H.z1) / 2;
    this.hinge = add(new THREE.Group()); this.hinge.position.set(H.x + 0.0009, H.y0, hz);
    if (this.parts.hatch) this.hatch = this._mover(this.parts.hatch, [H.x, H.y0, hz]);
    else {
      for (const m of copyPanel(F, H)) { m.position.set(-H.x, -H.y0, -hz); this.hinge.add(m); }
      const skin = new THREE.Mesh(new THREE.BoxGeometry(0.003, H.y1 - H.y0 - 0.004, H.z1 - H.z0 - 0.004), new THREE.MeshStandardMaterial({ color: 0x5b5e63, metalness: 0.7, roughness: 0.45 }));
      skin.position.set(-0.0022, (H.y1 - H.y0) / 2, 0); this.hinge.add(skin); // (its inner side, seen as it hangs open)
    }
    // Its heating elements (their own glow, by the heat) and the dark box they're in (an old model: a glowing plane).
    this.glowMats = [];
    this.parts.elements?.traverse((m) => { if (!m.isMesh) return; m.material = m.material.clone(); m.material.emissive = new THREE.Color(0xff4a10); m.material.emissiveIntensity = 0; this.glowMats.push(m.material); });
    const inside = new THREE.Mesh(new THREE.PlaneGeometry(H.z1 - H.z0 - 0.012, H.y1 - H.y0 - 0.012), new THREE.MeshStandardMaterial({ color: 0x15100c, roughness: 1, emissive: 0xff5a14, emissiveIntensity: 0 }));
    inside.rotation.y = Math.PI / 2; inside.position.set(H.x + 0.0004, (H.y0 + H.y1) / 2, hz); inside.visible = false;
    this.inside = add(inside);
    if (this.parts.cavity) this.inside.removeFromParent();
    // The crust tray (inside, slid out through the hatch): a chrome base and lip; the crusts in it; the loaf.
    this.tray = add(new THREE.Group()); this.tray.position.set(H.x - 0.03, H.y0 + 0.03, hz); this.tray.visible = false;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.004, 0.12), chrome); this.tray.add(base);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.016, 0.12), chrome); lip.position.set(0.025, 0.008, 0); this.tray.add(lip);
    const crustMat = new THREE.MeshStandardMaterial({ color: TOASTER.crust, roughness: 0.85 });
    this.crustMat = crustMat;
    this.trayCrusts = [];
    for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.01, rand(0.05, 0.09)), crustMat); c.position.set(rand(-0.012, 0.012), 0.008, rand(-0.03, 0.03)); c.rotation.y = rand(-0.5, 0.5); this.tray.add(c); this.trayCrusts.push(c); }
    // The loaf: four slices stacked (carried in the left hand from the belt, put in through the hatch).
    this.loaf = new THREE.Group(); this.loaf.visible = false; this.loaf.userData.toasterPart = true;
    const lm = new THREE.MeshStandardMaterial({ color: TOASTER.loaf, roughness: 0.8 }), cm = new THREE.MeshStandardMaterial({ color: 0xa8662c, roughness: 0.8 });
    for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.095, 0.1), [cm, cm, cm, cm, lm, lm]); s.position.x = (i - 1.5) * 0.0125; s.rotation.x = rand(-0.04, 0.04); this.loaf.add(s); }
    o.scene.add(this.loaf);
    // The core's rings: a glow over each copper coil (round the barrel, along Z).
    const R = TOASTER.rings;
    this.rings = R.z.map((z) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(R.r, 0.0045, 6, 28), new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.position.set(0.006, R.y, z); m.renderOrder = 5; m.visible = false; return add(m);
    });
    // Its metal (its own copies of the chrome and the rim), tinted with the heat.
    this.metal = [];
    F.traverse((o2) => {
      if (!o2.isMesh || o2.userData.toasterPart) return;
      const ms = Array.isArray(o2.material) ? o2.material : [o2.material];
      ms.forEach((m, i) => {
        if (!m || !/^(chrome|rim)$/.test(m.name) || !m.color) return;
        const c = m.clone(); this.metal.push({ m: c, base: m.color.clone() });
        if (Array.isArray(o2.material)) o2.material[i] = c; else o2.material = c;
        this.hinge.traverse((h) => { if (h.isMesh && h.material === m) h.material = c; });
      });
    });
  }

  // One of the model's own parts, moved in the gun's frame: where it is (its position and turn in its parent) and,
  // to move it, the frame's axes in its parent (per metre); pivot: a point in the frame it turns about.
  _mover(o, pivot = null) {
    const F = this.F, par = o.parent;
    F.updateWorldMatrix(true, true);
    const toPar = (x, y, z) => par.worldToLocal(F.localToWorld(new THREE.Vector3(x, y, z)));
    const at = toPar(0, 0, 0), k = toPar(1, 0, 0).sub(at).length(); // (its parent's metres)
    const ax = (x, y, z) => toPar(x, y, z).sub(at).normalize();
    return { o, pos: o.position.clone(), rot: o.quaternion.clone(), up: ax(0, 1, 0).multiplyScalar(k), z: ax(0, 0, 1), pivot: pivot ? toPar(...pivot) : null };
  }
  // Turn a part about the frame's z axis through its pivot (rad); slide it down (m).
  _turn(m, a) {
    _q.setFromAxisAngle(m.z, a);
    m.o.quaternion.copy(_q).multiply(m.rot);
    m.o.position.copy(m.pos).sub(m.pivot).applyQuaternion(_q).add(m.pivot);
  }
  _down(m, d) { m.o.position.copy(m.pos).addScaledVector(m.up, -d); }

  // A slice popped: the lever snapped down, the kick's rattle.
  shot(stage) {
    this.lv = 1; this.flutter = Math.min(1, this.flutter + 0.35);
    this.rattle = 1; this.rSide = Math.random() < 0.5 ? -1 : 1;
  }
  // The palm slapped onto its side (the jam): the dial spins.
  slapped() { this.spin = rand(18, 26); }

  // Each frame. h: its heat 0..1 (jammed: 1); reload: { p, tactical } or null; inspect: 0..1 or -1;
  // hand: the left hand's bone (the loaf rides on it).
  update(dt, { h = 0, jammed = false, reload = null, inspect = -1, hand = null } = {}) {
    this.t += dt;
    const p = reload ? reload.p : -1, tac = !!reload?.tactical;
    // The lever: back up on its spring (slower the more it's been worked: a flutter in a fast burst); held down
    // by the left hand at the end of a reload, until the core hums up.
    this.flutter = Math.max(0, this.flutter - dt * 2.2);
    this.lv = Math.max(0, this.lv - dt / (L.back * (1 + this.flutter * 1.4)));
    let lv = this.lv > 0 ? ease(this.lv) + Math.sin(this.t * 70) * 0.06 * this.flutter * this.lv : 0;
    if (p >= 0 && !tac) lv = Math.max(lv, seg(p, 0.67, 0.71) * (1 - seg(p, 0.8, 0.83)));
    lv = Math.max(0, Math.min(1, lv));
    if (this.knob) this._down(this.knob, TOASTER.knob.travel * lv);
    else this.lever.position.y = L.top - (L.top - L.bottom) * lv;
    // The dial: towards the heat (a little behind it), shaking near the top, pinned and buzzing jammed; a slap
    // spins it right round; a tap bounces it.
    const D = TOASTER.dial, want = D.from + (D.to - D.from) * Math.min(1, h);
    this.needle += (want - this.needle) * Math.min(1, dt * 8);
    if (this.spin > 0.5) { this.needle -= this.spin * dt; this.spin *= Math.exp(-dt * 2.2); if (this.needle < D.from - 0.4) this.needle += Math.PI * 2; }
    if (inspect >= 0.8 && inspect < 0.82 && this.bounce <= 0) this.bounce = 1;
    this.bounce = Math.max(0, this.bounce - dt * 2.5);
    const shake = (h > TOAST.burnt ? (h - TOAST.burnt) / (1 - TOAST.burnt) * 0.12 : 0) + (jammed ? 0.08 : 0);
    this.needleObj.rotation.z = -(this.needle + Math.sin(this.t * 53) * shake + Math.sin(this.t * 31) * shake * 0.6 + Math.sin(this.bounce * 18) * this.bounce * 0.35);
    // The hatch: open from the start of a reload until it's slapped shut; the tray out and tipped (an empty one).
    const H = TOASTER.hatch;
    const open = p >= 0 ? seg(p, 0.04, 0.1) * (1 - seg(p, 0.585, 0.605)) : 0;
    if (this.hatch) this._turn(this.hatch, -H.open * open);
    else this.hinge.rotation.z = -H.open * open;
    this.inside.visible = !this.parts.cavity && open > 0.01;
    if (this.inside.visible) this.inside.material.emissiveIntensity = 0.04 + h * 0.3; // (a dull glow from the elements inside)
    const glow = jammed ? 1.6 + Math.random() * 0.6 : Math.max(0, h - 0.05) * 1.8 + (open > 0.01 ? 0.15 : 0);
    for (const m of this.glowMats) m.emissiveIntensity = glow; // (the elements inside: red-hot with the heat)
    const out = p >= 0 && !tac ? seg(p, 0.15, 0.22) * (1 - seg(p, 0.3, 0.36)) : 0, tip = p >= 0 && !tac ? seg(p, 0.23, 0.28) * (1 - seg(p, 0.3, 0.34)) : 0;
    this.tray.visible = out > 0.01;
    this.tray.position.x = H.x - 0.03 + out * 0.07;
    this.tray.rotation.z = -tip * 1.1;
    if (p < 0) { this.dumped = false; this.loafIn = false; for (const c of this.trayCrusts) c.visible = true; }
    if (p >= 0.27 && !this.dumped && !tac) { this.dumped = true; this._dump(); }
    // The loaf: in the left hand from the belt to the hatch, then in.
    const carry = p >= 0.35 && p < 0.47 && hand;
    this.loaf.visible = !!carry;
    if (carry) {
      hand.updateWorldMatrix(true, false);
      this.F.getWorldQuaternion(_q);
      this.loaf.quaternion.copy(_q);
      this.loaf.position.copy(hand.getWorldPosition(_a)).add(_b.set(0.03, -0.02, 0.0).applyQuaternion(_q));
    }
    // The core's rings: their glow by the heat, pulsing faster as it heats; flickering jammed.
    const k = jammed ? 0.7 + Math.random() * 0.5 : Math.max(0, h - 0.08) / 0.92, rate = 1.5 + h * 7;
    this.rings.forEach((m, i) => {
      const pulse = 0.65 + 0.35 * Math.sin(this.t * rate * 6.283 - i * 1.3);
      m.material.opacity = Math.min(1, k * pulse * 0.95); m.visible = m.material.opacity > 0.02;
      m.material.color.setRGB(1, 0.35 + 0.3 * (1 - h), 0.12);
    });
    // Its metal by the heat: golden, then blue-purple (and back as it cools).
    const g = Math.max(0, Math.min(1, (h - 0.25) / 0.4)), b = Math.max(0, Math.min(1, (h - 0.7) / 0.3)) || (jammed ? 1 : 0);
    for (const M of this.metal) M.m.color.copy(M.base).lerp(TOASTER.tint.gold, g * 0.55).lerp(TOASTER.tint.blue, b * 0.5);
    // The kick in the hands: a rattle sideways with each slice, a buzz that grows with the heat.
    this.rattle = Math.max(0, this.rattle - dt * 9);
    const r = this.rattle * this.rattle, buzz = h * h * 0.0012 + (jammed ? 0.0018 : 0);
    this.pose.pos.set(r * 0.004 * this.rSide + Math.sin(this.t * 91) * buzz, Math.sin(this.t * 77) * buzz, 0);
    this.pose.rot.setFromEuler(_e.set(Math.sin(this.t * 83) * buzz * 4, r * 0.02 * this.rSide, r * 0.035 * this.rSide));
    this._fall(dt);
  }

  // The old crusts tipped out of the tray: copies fall from where they are and lie on the ground a while.
  _dump() {
    this.o.play?.('crusts', { volume: 0.45, rate: rand(0.9, 1.1) });
    for (const c of this.trayCrusts) {
      c.visible = false;
      c.updateWorldMatrix(true, false);
      const m = new THREE.Mesh(c.geometry, this.crustMat.clone());
      c.matrixWorld.decompose(m.position, m.quaternion, m.scale);
      this.o.scene.add(m);
      const v = _a.set(rand(0.4, 0.9), rand(-0.2, 0.3), rand(-0.3, 0.3)).applyQuaternion(this.F.getWorldQuaternion(_q)).clone();
      this.crusts.push({ m, v, spin: new THREE.Vector3(rand(-10, 10), rand(-6, 6), rand(-10, 10)), t: 0, rest: false });
    }
  }
  _fall(dt) {
    for (let i = this.crusts.length - 1; i >= 0; i--) {
      const c = this.crusts[i];
      c.t += dt;
      if (c.t > 6) { c.m.removeFromParent(); c.m.material.dispose(); this.crusts.splice(i, 1); continue; }
      if (c.rest) { if (c.t > 5) { c.m.material.transparent = true; c.m.material.opacity = Math.max(0, (6 - c.t)); } continue; }
      c.v.y -= 9.8 * dt;
      c.m.position.addScaledVector(c.v, dt);
      c.m.quaternion.multiply(_q.setFromEuler(_e.set(c.spin.x * dt, c.spin.y * dt, c.spin.z * dt))).normalize();
      const floor = (this.o.floorAt?.(c.m.position.x, c.m.position.z, c.m.position.y + 0.3) ?? 0) + 0.006;
      if (c.m.position.y < floor) {
        c.m.position.y = floor;
        if (c.v.y < -1.2) { c.v.y *= -0.25; c.v.x *= 0.4; c.v.z *= 0.4; c.spin.multiplyScalar(0.3); }
        else { c.rest = true; _e.setFromQuaternion(c.m.quaternion, 'YXZ'); c.m.quaternion.setFromEuler(_e.set(0, _e.y, 0, 'YXZ')); } // (lying flat)
      }
    }
  }

  dispose() {
    this.loaf.removeFromParent();
    for (const c of this.crusts) c.m.removeFromParent();
    this.crusts.length = 0;
  }
}
