// The Toastanator's look (main.js GUNS.toaster; its heat and its slices' flight are net/protocol.js TOAST and
// TOAST_FLY, the same on the server). Each shot pops a real slice of toast out of the front slot: a thick slice cut
// to the outline of your toast pictures (weapons/toastShape.js), the picture on both faces (public/fx/toast-*.webp:
// golden when the gun is cold, buttery when hot, burnt black near overheating) and crust round its edge. It flies
// (TOAST_FLY.speed m/s, dropping a little) flipping end over end with a wobble (a burnt one faster and wilder),
// leaving a quiet trail: crumbs when cold, a wisp of steam and a shimmer of heat when hot, a thin line of smoke and
// embers when burnt. It really travels: it hits whoever or whatever it reaches (main.js decides what a hit does).
// On someone it squashes, then bounces off or sticks a moment, in a burst of crumbs; a hot or burnt one leaves a
// butter or soot mark on them for a few seconds. On a wall it sticks or bounces; on the ground it lies there a few
// seconds (a burnt one smoking) and shrinks away. The gun in the hands shows its heat too: its slots glow orange to
// red from inside, smoke curls out of the top slot, and when it overheats it jams in sparks and a gush of steam.
import * as THREE from 'three';
import { play } from '../fx/audio.js';
import { TILE } from '../fx/pop.js';
import { GUN, TOAST, TOAST_FLY, toastAt } from '../net/protocol.js';
import { TOAST_SHAPE } from './toastShape.js';
import { ToasterRig } from './toasterRig.js';
import { SLAP } from './gunAnim.js';

const rand = (a, b) => a + Math.random() * (b - a);
// size: a slice's width (m); thick: its thickness (m); spin: its flips a second, by stage; wobble: rad, by stage;
// grow: m out of the slot before it's full size; stick: s on a wall (on someone: stickBody), chance by stage;
// lie: s on the ground before it shrinks away; mark: s a butter or soot mark stays; trail: puffs a second by stage.
export const TOAST_FX = { size: 0.26, thick: 0.014, spin: [13, 16, 23], wobble: [0.18, 0.24, 0.42], grow: 0.5,
  stick: 2, stickBody: 0.9, stickChance: [0.3, 0.45, 0.55], lie: 4, mark: 4, max: 48, trail: [16, 22, 34],
  crust: [0xb07a3a, 0x8a5424, 0x241610], // the crust round its edge, by stage
  crumb: [[0.85, 0.62, 0.3], [0.68, 0.42, 0.18], [0.16, 0.11, 0.08]], // crumbs, by stage
  glow: { cold: new THREE.Color(1, 0.55, 0.15), hot: new THREE.Color(1, 0.12, 0.02) } };
const STAGES = ['cold', 'hot', 'burnt'];
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
const _p = [0, 0, 0], UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);

// A soft round glow (the slots lit from inside).
function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
// A mark left on someone: melted butter (glossy yellow, a drip) or soot (a dark smudge with flecks).
function markTex(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const blob = (x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  if (kind === 'butter') {
    for (let i = 0; i < 7; i++) blob(64 + rand(-22, 22), 56 + rand(-18, 18), rand(16, 30), 'rgba(255,214,80,0.85)');
    g.fillStyle = 'rgba(255,205,70,0.8)'; g.fillRect(60, 64, 7, 40); blob(63, 104, 7, 'rgba(255,205,70,0.9)'); // (a drip)
    for (let i = 0; i < 4; i++) blob(52 + rand(-12, 20), 46 + rand(-10, 14), rand(3, 7), 'rgba(255,255,230,0.9)'); // (its shine)
  } else {
    for (let i = 0; i < 9; i++) blob(64 + rand(-26, 26), 64 + rand(-22, 22), rand(14, 30), 'rgba(25,20,18,0.7)');
    for (let i = 0; i < 30; i++) blob(64 + rand(-40, 40), 64 + rand(-40, 40), rand(1.5, 3.5), 'rgba(10,8,6,0.9)');
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// A slice's mesh for a stage: its picture's outline, extruded to its thickness; the picture on both faces (group 0),
// the crust round the edge (group 1). Centred, its face along +z, the top of the picture up +y.
function sliceGeo(stage) {
  const pts = TOAST_SHAPE[STAGES[stage]], shape = new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v)));
  const D = TOAST_FX.thick / TOAST_FX.size;
  const g = new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: true, bevelThickness: D * 0.25, bevelSize: 0.008, bevelSegments: 1, curveSegments: 1 });
  // (the caps' uv are the shape's own u, v: the picture lines up with its outline)
  g.translate(-0.5, -0.5, -D / 2); g.scale(TOAST_FX.size, TOAST_FX.size, TOAST_FX.size);
  g.computeVertexNormals();
  return g;
}

export class ToastFx {
  // pops, smoke: gunFx's cartoon pops and soft smoke (fx/pop.js); gun: gunFx (its floorAt and surfaceAt).
  // Set by main.js: world(from, dir, len) -> { t, ground } where a slice's step meets a wall or the ground (t
  // Infinity: nothing); bodies(from, dir, len, slice) -> { who, t, head, limb, at } the first body it meets;
  // landed(slice, at, dir, w): a slice met that wall (w: what world() said), before it bounces off it.
  constructor(scene, pops, smoke, gun) {
    this.scene = scene; this.pops = pops; this.smoke = smoke; this.gun = gun;
    this.world = null; this.bodies = null; this.landed = null;
    const L = new THREE.TextureLoader();
    this.geos = STAGES.map((_, i) => sliceGeo(i));
    this.mats = STAGES.map((s, i) => {
      const t = L.load(`/fx/toast-${s}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      const face = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 0.85, metalness: 0 });
      const crust = new THREE.MeshStandardMaterial({ color: TOAST_FX.crust[i], roughness: 0.9, metalness: 0 });
      return [face, crust];
    });
    this.markMats = { butter: new THREE.MeshBasicMaterial({ map: markTex('butter'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), soot: new THREE.MeshBasicMaterial({ map: markTex('soot'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }) };
    this.markGeo = new THREE.PlaneGeometry(0.13, 0.13);
    this.free = [[], [], []];
    this.slices = [];
    this.marks = [];
    this.glowMap = glowTex();
    this.held = new Map(); // the glows put on each toaster gun (rifle -> { muzzle, top, core, slots, flash })
    this.flashing = new Set();
    this.shimmer = null; // (the hot slice nearest the camera: its air shimmers, main.js haze)
    this.bones = new WeakMap();
  }

  _mesh(stage) {
    const m = this.free[stage].pop() ?? new THREE.Mesh(this.geos[stage], this.mats[stage]);
    m.visible = true; m.scale.setScalar(1); m.castShadow = true; m.userData.noAO = true;
    if (!m.parent) this.scene.add(m);
    return m;
  }
  _drop(s) { s.mesh.visible = false; this.free[s.stage].push(s.mesh); s.dead = true; }

  // A shot: a slice of the stage's toast along unit dir from `from` (its path: TOAST_FLY, as the server reckons it),
  // drawn from `vis` (the muzzle) easing onto that path. own: the player's (they decide its hits: onBody(slice, hit),
  // called once when it reaches someone). shooter: whose (its body is never hit). rifle: the gun (its slot flashes).
  fire({ from, dir, stage = 0, vis = null, range = GUN.toaster.range, own = false, onBody = null, shooter = null, rifle = null, aiming = false, n = null }) {
    if (this.slices.length >= TOAST_FX.max) { const o = this.slices.find((s) => s.mode !== 'fly') ?? this.slices[0]; this._drop(o); this.slices.splice(this.slices.indexOf(o), 1); }
    const m = this._mesh(stage), f = dir.clone().normalize();
    const top = rifle?.getObjectByName?.('topSlot'), muzzle = vis;
    if (top) vis = top.getWorldPosition(new THREE.Vector3()); // (it pops up out of the top slot, then flies)
    const s = { mesh: m, stage, from: [from.x, from.y, from.z], dir: [f.x, f.y, f.z], f, range, t: 0, own, onBody, shooter, n, mode: 'fly',
      off: vis ? vis.clone().sub(from) : new THREE.Vector3(), pop: !!top, prev: from.clone(), pos: from.clone(),
      flip: rand(-0.6, 0.6), spin: TOAST_FX.spin[stage] * rand(0.85, 1.15) * (Math.random() < 0.85 ? 1 : -1), wob: rand(0, 6.28), trail: 0 };
    // (its face to the shooter, the picture's top up: then it flips end over end about its sideways axis)
    const z = f.clone().negate(), y = UP.clone().addScaledVector(z, -UP.dot(z)).normalize(), x = new THREE.Vector3().crossVectors(y, z);
    s.base = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(x, y, z));
    this._place(s);
    this.slices.push(s);
    this._muzzle(muzzle ?? vis ?? from, f, stage, aiming, rifle);
  }

  // Its place and turn in flight.
  _place(s) {
    const m = s.mesh, k = Math.max(0, 1 - s.t / 0.15); // (from the muzzle onto its path over 0.15 s)
    toastAt(s.from, s.dir, s.t, s.range, _p);
    s.pos.set(_p[0], _p[1], _p[2]);
    m.position.copy(s.pos).addScaledVector(s.off, k * k);
    if (s.pop) m.position.y += 0.22 * k * (1 - k); // (up out of the slot first)
    const W = TOAST_FX.wobble[s.stage];
    _e.set(s.flip + s.spin * s.t, Math.sin(s.wob + s.t * 9) * W, Math.sin(s.wob * 1.7 + s.t * 6.5) * W * 0.7);
    m.quaternion.copy(s.base).multiply(_q.setFromEuler(_e));
    m.scale.setScalar(Math.min(1, 0.4 + 0.6 * (s.t * TOAST_FLY.speed) / TOAST_FX.grow)); // (small out of the slot, full size half a metre on)
  }

  // The pop at the slot: no flame, a short orange glow from inside it, a puff of hot air and steam, a few crumbs;
  // hotter, more glow; burnt, a little smoke with each slice.
  _muzzle(p, dir, stage, aiming, rifle) {
    const k = aiming ? 0.45 : 1;
    if (rifle) { const G = this._held(rifle); if (G) { G.flash = Math.min(1.6, 0.8 + stage * 0.35); this.flashing.add(G); G.rig?.shot(stage); G.h = Math.max(G.h ?? 0, [0.2, 0.55, 0.85][stage]); } }
    for (let i = 0; i < Math.round((2 + stage) * k + 1); i++) { // crumbs dropping out of the slot
      const v = dir.clone().multiplyScalar(rand(0.6, 2)).add(new THREE.Vector3(rand(-0.6, 0.6), rand(0, 0.8), rand(-0.6, 0.6)));
      this.pops.spawn({ pos: p.clone(), vel: v, drag: 1.2, gravity: -9, size: rand(0.014, 0.026), life: rand(0.4, 0.7), tile: TILE.CHIP, color: TOAST_FX.crumb[stage], pop: 0.05, hold: 0.85, spin: rand(-12, 12) });
    }
    const steam = [0.95, 0.95, 0.95];
    this.smoke.puffs(p.clone().addScaledVector(dir, 0.04), { n: aiming ? 1 : 2, size: 0.05 + stage * 0.012, speed: 0.35, up: 0.45, life: 0.55 + stage * 0.15, color: steam, spread: 0.02, alpha: (0.22 + stage * 0.06) * k, grow: 3.2, drift: dir.clone().multiplyScalar(0.7) });
    if (stage === 2) this.smoke.puffs(p.clone(), { n: 1, size: 0.06, speed: 0.2, up: 0.5, life: 1, color: [0.32, 0.3, 0.3], spread: 0.02, alpha: 0.35 * k, grow: 3 });
  }

  // The bones of a body (for a mark or a stuck slice to ride on), nearest first to `at`.
  _bone(root, at) {
    if (!root) return null;
    let list = this.bones.get(root);
    if (!list) { list = []; root.traverse((o) => { if (o.isBone) list.push(o); }); this.bones.set(root, list); }
    let best = null, d = Infinity;
    for (const b of list) { const e = b.getWorldPosition(_w).distanceToSquared(at); if (e < d) { d = e; best = b; } }
    return best ?? root;
  }
  // Something riding on obj (its matrix kept relative to it).
  _ride(mesh, obj) { obj.updateWorldMatrix(true, false); mesh.updateMatrixWorld(); return new THREE.Matrix4().copy(obj.matrixWorld).invert().multiply(mesh.matrixWorld); }
  _follow(mesh, obj, local, keepScale = true) {
    _m.multiplyMatrices(obj.matrixWorld, local);
    const sc = mesh.scale.clone();
    _m.decompose(mesh.position, mesh.quaternion, _w);
    if (keepScale) mesh.scale.copy(sc);
  }

  // It reached someone (root: their model, for the mark and a stuck slice).
  _onBody(s, h, camera) {
    const at = h.at.clone(), back = s.f.clone().negate(), root = h.who?.c?.root ?? h.who?.root ?? null;
    if (s.onBody) s.onBody(s, h); // (yours, or a CPU soldier's: what it does to them; another player's: the server says)
    const n = h.head ? 22 : 12 + s.stage * 2; // crumbs bursting off them (a head: a bigger burst)
    for (let i = 0; i < n; i++) {
      const v = back.clone().multiplyScalar(rand(0.4, 2.2)).add(new THREE.Vector3(rand(-1.7, 1.7), rand(0.3, 2.6), rand(-1.7, 1.7)));
      this.pops.spawn({ pos: at.clone(), vel: v, drag: 1, gravity: -9, size: rand(0.016, h.head ? 0.04 : 0.032), life: rand(0.5, 0.9), tile: TILE.CHIP, color: TOAST_FX.crumb[s.stage], pop: 0.05, hold: 0.85, spin: rand(-14, 14) });
    }
    if (s.stage > 0) this.smoke.puffs(at.clone().addScaledVector(back, 0.06), { n: 1 + s.stage, size: 0.07, speed: 0.4, up: 0.5, life: 0.8, color: s.stage === 2 ? [0.3, 0.28, 0.27] : [0.95, 0.95, 0.95], spread: 0.04, alpha: 0.35, grow: 3 });
    play('toastHit', { volume: h.head ? 0.75 : 0.45, rate: (h.head ? 0.85 : 0.8) * rand(0.94, 1.06), pos: at, camera, wet: 0.12, echo: 0.04 }); // (soft on a body: a dull thwack)
    if (h.head) play('toastHit', { volume: 0.45, rate: 0.7, pos: at, camera, wet: 0.15, echo: 0.05, delay: 0.02 });
    // A hot slice leaves melted butter on them, a burnt one soot (riding on the nearest bone, a few seconds).
    const bone = this._bone(root, at);
    if (s.stage > 0 && bone) this._mark(s.stage === 1 ? 'butter' : 'soot', at, back, bone);
    // The slice: squashed against them a moment, then it sticks there briefly or bounces off and falls.
    const m = s.mesh;
    m.position.copy(at).addScaledVector(back, 0.03);
    s.squash = 0.09;
    if (bone && Math.random() < TOAST_FX.stickChance[s.stage] * 0.8) { s.mode = 'stuck'; s.timer = TOAST_FX.stickBody; s.on = bone; s.local = this._ride(m, bone); }
    else this._bounce(s, back, 0.35);
  }
  _mark(kind, at, normal, bone) {
    if (this.marks.length > 14) { const o = this.marks.shift(); o.mesh.removeFromParent(); o.mesh.material.dispose(); }
    const mesh = new THREE.Mesh(this.markGeo, this.markMats[kind].clone());
    mesh.position.copy(at).addScaledVector(normal, 0.01);
    mesh.lookAt(_v.copy(at).addScaledVector(normal, 1)); mesh.rotateZ(rand(0, 6.28)); mesh.scale.setScalar(rand(0.8, 1.15));
    mesh.renderOrder = 3;
    this.scene.add(mesh); mesh.updateMatrixWorld();
    this.marks.push({ mesh, on: bone, local: this._ride(mesh, bone), t: TOAST_FX.mark * rand(0.9, 1.1) });
  }
  // Off whatever it hit, tumbling (normal: away from it; k: how lively).
  _bounce(s, normal, k = 0.3) {
    s.mode = 'fall';
    s.vel = new THREE.Vector3().copy(normal).multiplyScalar(rand(1, 2.2) * (k / 0.3)).add(new THREE.Vector3(rand(-0.6, 0.6), rand(0.8, 2), rand(-0.6, 0.6)));
    s.spinV = new THREE.Vector3(rand(-14, 14), rand(-6, 6), rand(-10, 10));
  }
  // It reached a wall or the ground.
  _onWorld(s, at, ground, camera) {
    const back = s.f.clone().negate();
    const normal = ground ? UP.clone() : (this.gun?.surfaceAt?.(at, s.f)?.normal?.clone() ?? back);
    for (let i = 0; i < 7 + s.stage * 2; i++) {
      const v = normal.clone().multiplyScalar(rand(0.4, 1.8)).add(new THREE.Vector3(rand(-1.2, 1.2), rand(0.3, 2), rand(-1.2, 1.2)));
      this.pops.spawn({ pos: at.clone(), vel: v, drag: 1, gravity: -9, size: rand(0.014, 0.03), life: rand(0.5, 0.8), tile: TILE.CHIP, color: TOAST_FX.crumb[s.stage], pop: 0.05, hold: 0.85, spin: rand(-14, 14) });
    }
    if (s.stage === 2) for (let i = 0; i < 4; i++) this.pops.spawn({ pos: at.clone(), vel: normal.clone().multiplyScalar(rand(0.5, 1.5)).add(new THREE.Vector3(rand(-1, 1), rand(0.5, 2), rand(-1, 1))), drag: 1.5, gravity: -5, size: rand(0.015, 0.03), life: rand(0.4, 0.7), tile: TILE.SPARK, color: [1, 0.55, 0.12], pop: 0.1, hold: 0.7 });
    play('toastWall', { volume: 0.55, rate: rand(0.92, 1.1), pos: at, camera, wet: 0.25, echo: 0.15 }); // (crunchier on a wall: the crust cracking)
    const m = s.mesh;
    if (ground) { m.position.copy(at); this._bounce(s, UP, 0.12); return; }
    m.position.copy(at).addScaledVector(normal, TOAST_FX.thick * 0.6);
    if (Math.random() < TOAST_FX.stickChance[s.stage]) { // (stuck flat on the wall a moment)
      s.mode = 'stuck'; s.timer = TOAST_FX.stick * rand(0.8, 1.2); s.on = null;
      m.lookAt(_v.copy(m.position).add(normal)); m.rotateZ(rand(-0.5, 0.5));
    } else this._bounce(s, normal, 0.3);
  }

  update(dt, camera) {
    let near = null, nd = 30 * 30;
    for (let i = this.slices.length - 1; i >= 0; i--) {
      const s = this.slices[i], m = s.mesh;
      if (s.dead) { this.slices.splice(i, 1); continue; }
      if (s.mode === 'fly') {
        s.prev.copy(s.pos); s.t += dt; s.wob += dt;
        this._place(s);
        const step = _v.subVectors(s.pos, s.prev), len = step.length();
        if (len > 1e-6) {
          step.divideScalar(len);
          const w = this.world ? this.world(s.prev, step, len) : { t: Infinity };
          const b = this.bodies ? this.bodies(s.prev, step, Math.min(len, w.t), s) : null;
          if (b) { b.at = s.prev.clone().addScaledVector(step, b.t); this._onBody(s, b, camera); continue; }
          if (w.t <= len) { const at = s.prev.clone().addScaledVector(step, w.t); this.landed?.(s, at, step, w); this._onWorld(s, at, !!w.ground, camera); continue; }
        }
        if (s.t > TOAST_FLY.life) { this._drop(s); continue; }
        this._trail(s, dt);
        if (s.stage > 0) { const d = m.position.distanceToSquared(camera.position); if (d < nd) { nd = d; near = m.position; } }
        continue;
      }
      if (s.squash > 0) { s.squash -= dt; const k = Math.max(0, s.squash / 0.09); m.scale.set(1 + 0.18 * k, 1 + 0.18 * k, 1 - 0.45 * k); if (s.squash <= 0) m.scale.setScalar(1); }
      if (s.mode === 'stuck') {
        if (s.on) this._follow(m, s.on, s.local);
        if ((s.timer -= dt) <= 0) this._bounce(s, s.f.clone().negate(), 0.1);
      } else if (s.mode === 'fall') {
        s.vel.y -= 9.8 * dt;
        m.position.addScaledVector(s.vel, dt);
        m.quaternion.multiply(_q.setFromEuler(_e.set(s.spinV.x * dt, s.spinV.y * dt, s.spinV.z * dt)));
        const f = this.gun?.floorAt ? this.gun.floorAt(m.position.x, m.position.z, m.position.y + 0.3) : 0, floor = Number.isFinite(f) ? f : 0;
        if (m.position.y < floor + TOAST_FX.thick * 0.5 && s.vel.y < 0) { // (down flat, face up or down, where it fell)
          s.mode = 'lie'; s.timer = TOAST_FX.lie * rand(0.85, 1.15); m.position.y = floor + TOAST_FX.thick * 0.55;
          m.quaternion.setFromAxisAngle(X, Math.random() < 0.6 ? -Math.PI / 2 : Math.PI / 2).premultiply(_q2.setFromAxisAngle(UP, rand(0, 6.28)));
          s.smokeAcc = 0;
        }
        if (m.position.y < floor - 3) this._drop(s);
      } else if (s.mode === 'lie') {
        s.timer -= dt;
        if (s.stage === 2 && s.timer > 0.8) { // (a burnt one keeps smoking)
          s.smokeAcc += dt * 3;
          while (s.smokeAcc > 1) { s.smokeAcc--; this.smoke.spawn({ pos: m.position.clone(), vel: new THREE.Vector3(rand(-0.05, 0.05), rand(0.25, 0.45), rand(-0.05, 0.05)), drag: 0.8, size: rand(0.04, 0.07), life: rand(1.2, 1.8), tile: Math.floor(rand(0, 4)), color: [0.36, 0.34, 0.33], alpha: 0.35, grow: 4 }); }
        }
        if (s.timer < 0.6) m.scale.setScalar(Math.max(0.001, s.timer / 0.6));
        if (s.timer <= 0) this._drop(s);
      }
    }
    this.shimmer = near;
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const k = this.marks[i];
      k.t -= dt;
      if (!k.on.parent && !k.on.isBone) k.t = Math.min(k.t, 0.3);
      this._follow(k.mesh, k.on, k.local, false);
      k.mesh.material.opacity = Math.min(1, k.t / 0.8);
      if (k.t <= 0) { k.mesh.removeFromParent(); k.mesh.material.dispose(); this.marks.splice(i, 1); }
    }
    // Other players' toasters: as their games say (remote(): heat, jam, reload, slap, inspect); with no news for a
    // moment, by the heat of their last slices.
    const now = performance.now();
    for (const [rifle, G] of this.held) {
      if (G.ownHeat || !G.rig) continue;
      if (!rifle.parent) { G.rig.dispose(); this.held.delete(rifle); continue; }
      const st = G.net && now - G.net.at < 600 ? G.net.st : null;
      if (!st) { G.h = Math.max(0, (G.h ?? 0) - dt * 0.3); G.rig.update(dt, { h: G.h }); continue; }
      G.h = st.jam ? 1 : st.h;
      // (a slap: its rattle and puff as the palm lands; once each)
      if (st.slap >= 0) { if (st.slap < (G.slapWas ?? 1)) G.slapDue = true; if (G.slapDue && st.slap >= SLAP.hit / SLAP.dur) { G.slapDue = false; G.rig.slapped(); this.slapFx(rifle); } }
      G.slapWas = st.slap >= 0 ? st.slap : 1;
      if (!this.flashing.has(G)) this._glow(G, G.h, st.jam);
      G.rig.update(dt, { h: G.h, jammed: st.jam, reload: st.reload >= 0 ? { p: st.reload, tactical: st.tactical } : null, inspect: st.inspect, hand: G.net.hand });
      this._heatFx(G, rifle, G.h, st.jam, dt);
    }
    for (const G of this.flashing) { G.flash = Math.max(0, G.flash - dt * 9); if (G.flash <= 0) this.flashing.delete(G); if (!G.ownHeat) this._glow(G, 0, false); }
  }

  // A slice's trail: cold, a few crumbs dropping off it; hot, a thin wisp of steam (its shimmer: main.js haze);
  // burnt, a thin line of grey smoke and a few small embers.
  _trail(s, dt) {
    s.trail += dt * TOAST_FX.trail[s.stage];
    const p = s.mesh.position;
    while (s.trail > 1) {
      s.trail--;
      const at = p.clone().addScaledVector(s.f, -rand(0.03, 0.12));
      if (s.stage === 0) this.pops.spawn({ pos: at, vel: new THREE.Vector3(rand(-0.3, 0.3), rand(-0.2, 0.3), rand(-0.3, 0.3)), gravity: -9, drag: 0.5, size: rand(0.01, 0.018), life: rand(0.35, 0.6), tile: TILE.CHIP, color: TOAST_FX.crumb[0], pop: 0.05, hold: 0.85, spin: rand(-10, 10) });
      else if (s.stage === 1) this.smoke.spawn({ pos: at, vel: new THREE.Vector3(rand(-0.06, 0.06), rand(0.2, 0.45), rand(-0.06, 0.06)), drag: 1.5, size: rand(0.03, 0.05), life: rand(0.45, 0.7), tile: Math.floor(rand(0, 4)), color: [0.97, 0.97, 0.97], alpha: 0.2, grow: 3 });
      else {
        this.smoke.spawn({ pos: at, vel: new THREE.Vector3(rand(-0.04, 0.04), rand(0.1, 0.3), rand(-0.04, 0.04)), drag: 1.2, size: rand(0.03, 0.05), life: rand(0.8, 1.2), tile: Math.floor(rand(0, 4)), color: [0.42, 0.4, 0.39], alpha: 0.32, grow: 3.2 });
        if (Math.random() < 0.22) this.pops.spawn({ pos: at, vel: new THREE.Vector3(rand(-0.4, 0.4), rand(-0.1, 0.5), rand(-0.4, 0.4)), gravity: -3, drag: 1, size: rand(0.012, 0.022), life: rand(0.3, 0.55), tile: TILE.SPARK, color: [1, 0.5, 0.1], pop: 0.1, hold: 0.7 });
      }
    }
  }

  // The glows of a toaster gun (made the first time it's needed): the slots' insides, this gun's own copy of their
  // material, glowing from inside; little glows just out of the front and top slots and on the core.
  _held(rifle) {
    if (!rifle || rifle.userData.gun !== 'toaster') return null;
    let G = this.held.get(rifle);
    if (G) return G;
    const mk = (name, size, off) => {
      const at = rifle.getObjectByName(name); if (!at) return null;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowMap, color: 0xff8030, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      s.scale.setScalar(size); s.position.set(...off); s.renderOrder = 5; s.visible = false; at.add(s); return s;
    };
    const slots = [];
    rifle.traverse((o) => { if (!o.isMesh) return; const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m, i) => { if (m?.name !== 'slot' || !m.emissive) return; const c = m.clone(); slots.push(c); if (Array.isArray(o.material)) o.material[i] = c; else o.material = c; }); });
    const F = rifle.getObjectByName('muzzle')?.parent;
    let rig = null;
    try { rig = F ? new ToasterRig(F, { scene: this.scene, play, floorAt: (x, z, y) => this.gun?.floorAt?.(x, z, y) ?? 0 }) : null; } catch (e) { console.warn('toaster parts', e); }
    G = { rig, muzzle: mk('muzzle', 0.11, [0, 0, 0.025]), top: mk('topSlot', 0.1, [0, 0.025, 0]), core: mk('core', 0.08, [0, 0, 0]), slots, acc: 0, spark: 0, flash: 0, ownHeat: false };
    this.held.set(rifle, G);
    return G;
  }
  _glow(G, h, jammed) {
    const k = Math.min(1.6, (jammed ? 1 : Math.max(0, (h - 0.15) / 0.85)) + G.flash * 0.6);
    const col = TOAST_FX.glow.cold.clone().lerp(TOAST_FX.glow.hot, Math.min(1, Math.max(0, (h - TOAST.hot) / (1 - TOAST.hot)))), flick = 0.85 + 0.15 * Math.sin(performance.now() * 0.03);
    for (const m of G.slots) { m.emissive.copy(col); m.emissiveIntensity = k * flick * 3; }
    for (const s of [G.muzzle, G.top, G.core]) if (s) { s.material.color.copy(col); s.material.opacity = Math.min(1, k * flick * (s === G.core ? 0.7 : 0.9)); s.visible = k > 0.01; }
  }

  // The palm slapped on its side (jammed): a burst of steam out of the slots, a spray of sparks.
  slapFx(rifle) {
    const top = rifle?.getObjectByName('topSlot'), side = rifle?.getObjectByName('muzzle')?.parent;
    if (!top || !side) return;
    const p = top.getWorldPosition(new THREE.Vector3()), q = side.localToWorld(new THREE.Vector3(0.1, 0.2, 0.1));
    this.smoke.puffs(p, { n: 5, size: 0.08, speed: 0.9, up: 1.1, life: 0.9, color: [1, 1, 1], spread: 0.04, alpha: 0.55, grow: 4 });
    for (let i = 0; i < 18; i++) this.pops.spawn({ pos: (i % 2 ? p : q).clone(), vel: new THREE.Vector3(rand(-2.2, 2.2), rand(0.6, 3), rand(-2.2, 2.2)), drag: 1.5, gravity: -7, size: rand(0.02, 0.04), life: rand(0.25, 0.5), tile: TILE.SPARK, color: Math.random() < 0.5 ? [1, 0.85, 0.3] : [1, 0.45, 0.1], pop: 0.1, hold: 0.6 });
  }

  // Another player's toaster (rifle: on their body): its working state as their game says (net/protocol.js
  // unpackToast: { h, jam, reload, tactical, slap, inspect }), and their left hand (it carries the new loaf).
  remote(rifle, st, hand = null) {
    const G = st && this._held(rifle);
    if (G) G.net = { st, hand, at: performance.now() };
  }

  // The gun in the player's hands, each frame: its glows lit by its heat h (0..1; jammed: overheated), smoke from
  // the top slot as it gets hot, sparks and steam while it's jammed.
  // o: { reload, inspect, hand } (toasterRig.js update). Its rig (or null): its kick in the hands is rig.pose.
  heat(rifle, h, jammed, dt, o = {}) {
    if (this._own && this._own !== rifle) { this.held.get(this._own)?.rig?.dispose(); this.held.delete(this._own); }
    this._own = rifle;
    const G = this._held(rifle);
    if (!G) return null;
    G.ownHeat = true;
    this._glow(G, h, jammed);
    G.rig?.update(dt, { h, jammed, ...o });
    this._heatFx(G, rifle, h, jammed, dt);
    return G.rig;
  }
  _heatFx(G, rifle, h, jammed, dt) {
    const top = rifle.getObjectByName('topSlot');
    if (!top) return;
    const p = top.getWorldPosition(new THREE.Vector3());
    // Smoke curling out of the top slot: a wisp when hot, thick and dark when burnt, a gush while jammed.
    G.acc += dt * (jammed ? 26 : h > TOAST.burnt ? 10 : h > TOAST.hot ? 4 : 0);
    while (G.acc > 1) {
      G.acc--;
      const steam = jammed && Math.random() < 0.5;
      this.smoke.spawn({ pos: p.clone().add(new THREE.Vector3(rand(-0.03, 0.03), 0.01, rand(-0.03, 0.03))), vel: new THREE.Vector3(rand(-0.12, 0.12), rand(0.5, steam ? 1.6 : 0.9), rand(-0.12, 0.12)), drag: 1, size: rand(0.04, 0.07) * (steam ? 1.5 : 1), life: rand(0.8, 1.4), tile: Math.floor(rand(0, 4)), color: steam ? [1, 1, 1] : h > TOAST.burnt || jammed ? [0.22, 0.21, 0.2] : [0.6, 0.58, 0.56], alpha: steam ? 0.55 : 0.4, grow: 4 });
    }
    // Overheated: sparks spitting out of the slots and the core.
    if (jammed) {
      G.spark += dt * 24;
      const core = rifle.getObjectByName('coreEnd'), mz = rifle.getObjectByName('muzzle');
      while (G.spark > 1) {
        G.spark--;
        const from = [top, core, mz][Math.floor(Math.random() * 3)] ?? top, q = from.getWorldPosition(new THREE.Vector3());
        this.pops.spawn({ pos: q, vel: new THREE.Vector3(rand(-1.8, 1.8), rand(0.5, 2.8), rand(-1.8, 1.8)), drag: 1.5, gravity: -7, size: rand(0.02, 0.04), life: rand(0.25, 0.45), tile: TILE.SPARK, color: Math.random() < 0.5 ? [1, 0.85, 0.3] : [1, 0.45, 0.1], pop: 0.1, hold: 0.6 });
      }
    }
  }
}
