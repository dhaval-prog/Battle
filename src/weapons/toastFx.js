// The Toastanator's look (main.js GUNS.toaster; the heat itself is net/protocol.js TOAST, the same on the server).
// Each shot pops a slice of toast out of the front slot: a flat picture of a slice (public/fx/toast-*.webp: golden
// when the gun is cold, buttery when hot, burnt black when it's nearly overheating) tumbling through the air with a
// cartoon comet of flame and puffs of smoke behind it, crumbs spraying from the slot. It lands with a crunch and a
// spray of crumbs (a burnt one in a burst of embers and black smoke), and a slice that hits a wall sticks there a
// moment before it drops. The gun in the hands shows its heat too: the slots glow from orange to red, smoke curls
// out of the top slot, and when it overheats it jams in a shower of sparks and a whistle of steam.
import * as THREE from 'three';
import { play } from '../fx/audio.js';
import { TILE } from '../fx/pop.js';
import { TOAST } from '../net/protocol.js';

const rand = (a, b) => a + Math.random() * (b - a);
// speed: how fast a slice flies (m/s: slow enough to see it go); size: its width (m); spin: its tumble (rad/s);
// stick: s a slice stays stuck where it hit a wall; trail: flame puffs a second behind it, by stage.
export const TOAST_FX = { speed: 65, size: 0.3, spin: 9, stick: 2.2, max: 48, trail: [22, 34, 50],
  flame: [[1, 0.82, 0.25], [1, 0.6, 0.12], [1, 0.32, 0.06]], // the flame's colour, by stage (yellow, orange, red-orange)
  crumb: [[0.85, 0.6, 0.28], [0.62, 0.38, 0.16], [0.18, 0.12, 0.08]], // crumbs, by stage
  smoke: [[0.92, 0.9, 0.88], [0.7, 0.66, 0.62], [0.2, 0.19, 0.19]], // smoke, by stage (light, grey, black)
  glow: { cold: new THREE.Color(1, 0.55, 0.15), hot: new THREE.Color(1, 0.12, 0.02) } };
const STAGES = ['cold', 'hot', 'burnt'];

// A soft round glow (the slots lit from inside).
function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class ToastFx {
  // pops, smoke: gunFx's cartoon pops and soft smoke (fx/pop.js).
  constructor(scene, pops, smoke) {
    this.scene = scene; this.pops = pops; this.smoke = smoke;
    const L = new THREE.TextureLoader();
    this.mats = STAGES.map((s) => {
      const t = L.load(`/fx/toast-${s}.webp`); t.colorSpace = THREE.SRGBColorSpace;
      return new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, depthWrite: true, fog: true });
    });
    this.geo = new THREE.PlaneGeometry(TOAST_FX.size, TOAST_FX.size);
    this.free = [];
    this.flying = [];
    this.stuck = [];
    this.glowMap = glowTex();
    this.held = new WeakMap(); // the glows put on each toaster gun (rifle -> { muzzle, top, core })
  }

  _mesh(stage) {
    const m = this.free.pop() ?? new THREE.Mesh(this.geo, this.mats[0]);
    m.material = this.mats[stage]; m.visible = true; m.scale.setScalar(1); m.renderOrder = 2;
    m.userData.noAO = true;
    if (!m.parent) this.scene.add(m);
    return m;
  }
  _drop(m) { m.visible = false; this.free.push(m); }

  // A shot: a slice of the stage's toast out of the slot at `start` along dir, landing `dist` m on (at `hit`, or
  // null for the sky: it flies on and drops out of sight). body: it hits someone (no sticking). aiming: down the
  // sight (less flame and smoke in the way).
  shot(start, dir, hit, stage = 0, { body = false, aiming = false } = {}) {
    if (this.flying.length >= TOAST_FX.max) { const o = this.flying.shift(); this._drop(o.mesh); }
    const m = this._mesh(stage);
    m.position.copy(start);
    const dist = hit ? hit.distanceTo(start) : 140;
    this.flying.push({ mesh: m, start: start.clone(), dir: dir.clone(), dist, gone: 0, hit: hit ? hit.clone() : null, stage, body, rot: rand(0, 6.28), spin: rand(0.7, 1.3) * TOAST_FX.spin * (Math.random() < 0.5 ? -1 : 1), trail: 0, wob: rand(0, 6.28) });
    this._muzzle(start, dir, stage, aiming);
  }

  // The pop at the slot: a cartoon tongue of flame licking out, crumbs and a puff of smoke.
  _muzzle(p, dir, stage, aiming) {
    const k = aiming ? 0.45 : 1, F = TOAST_FX.flame[stage], up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < Math.round((4 + stage * 2) * k); i++) { // the flame: hot balls blown out along the slot, shrinking
      const v = dir.clone().multiplyScalar(rand(2.5, 6) * (1 + stage * 0.25)).addScaledVector(up, rand(0.2, 1.2)).add(new THREE.Vector3(rand(-0.6, 0.6), 0, rand(-0.6, 0.6)));
      this.pops.spawn({ pos: p.clone().addScaledVector(dir, 0.03), vel: v, drag: 9, gravity: 1.5, size: rand(0.13, 0.22) * (1 + stage * 0.35) * k, life: rand(0.14, 0.24), tile: TILE.BALL, color: i % 3 ? F : [1, 0.95, 0.6], pop: 0.15, hold: 0.25 });
    }
    for (let i = 0; i < Math.round((5 + stage * 2) * k); i++) { // crumbs spraying out and falling
      const v = dir.clone().multiplyScalar(rand(1, 3.5)).add(new THREE.Vector3(rand(-1.2, 1.2), rand(0, 1.6), rand(-1.2, 1.2)));
      this.pops.spawn({ pos: p.clone(), vel: v, drag: 1.2, gravity: -9, size: rand(0.018, 0.035), life: rand(0.45, 0.8), tile: TILE.CHIP, color: TOAST_FX.crumb[stage], pop: 0.05, hold: 0.85, spin: rand(-12, 12) });
    }
    if (stage === 2 && !aiming) for (let i = 0; i < 4; i++) this.pops.spawn({ pos: p.clone(), vel: dir.clone().multiplyScalar(rand(2, 5)).add(new THREE.Vector3(rand(-1.5, 1.5), rand(0, 2), rand(-1.5, 1.5))), drag: 2, gravity: -6, size: rand(0.03, 0.05), life: rand(0.3, 0.5), tile: TILE.SPARK, color: [1, 0.7, 0.2], pop: 0.1, hold: 0.6 });
    this.smoke.puffs(p.clone().addScaledVector(dir, 0.08), { n: aiming ? 1 : 1 + stage, size: (0.08 + stage * 0.03) * k, speed: 0.4, up: 0.5, life: 0.8 + stage * 0.3, color: TOAST_FX.smoke[stage], spread: 0.03, alpha: (0.35 + stage * 0.15) * k, grow: 3, drift: dir.clone().multiplyScalar(0.6) });
  }

  // Where a slice lands: a crunch and a spray of crumbs, a puff (a burnt one: embers and black smoke).
  _land(o, camera) {
    const p = o.hit, s = o.stage, back = o.dir.clone().negate();
    for (let i = 0; i < 10 + s * 3; i++) {
      const v = back.clone().multiplyScalar(rand(0.5, 2.5)).add(new THREE.Vector3(rand(-1.6, 1.6), rand(0.4, 2.6), rand(-1.6, 1.6)));
      this.pops.spawn({ pos: p.clone(), vel: v, drag: 1, gravity: -9, size: rand(0.02, 0.045), life: rand(0.5, 0.9), tile: TILE.CHIP, color: TOAST_FX.crumb[s], pop: 0.05, hold: 0.85, spin: rand(-14, 14) });
    }
    this.pops.spawn({ pos: p.clone().addScaledVector(back, 0.05), size: 0.22 + s * 0.06, life: 0.22, tile: TILE.STAR, color: TOAST_FX.flame[s], pop: 0.3, hold: 0.3 });
    this.smoke.puffs(p.clone().addScaledVector(back, 0.08), { n: 2 + s, size: 0.1 + s * 0.04, speed: 0.6, up: 0.6, life: 0.9 + s * 0.4, color: TOAST_FX.smoke[s], spread: 0.05, alpha: 0.45 + s * 0.15, grow: 3 });
    if (s === 2) for (let i = 0; i < 7; i++) this.pops.spawn({ pos: p.clone(), vel: back.clone().multiplyScalar(rand(0.5, 2)).add(new THREE.Vector3(rand(-1.5, 1.5), rand(0.5, 3), rand(-1.5, 1.5))), drag: 1.5, gravity: -5, size: rand(0.025, 0.045), life: rand(0.4, 0.8), tile: TILE.SPARK, color: [1, 0.55, 0.1], pop: 0.1, hold: 0.7 });
    play('toastHit', { volume: o.body ? 0.55 : 0.4, rate: rand(0.9, 1.1) * (s === 2 ? 0.85 : 1), pos: p, camera, wet: 0.2, echo: 0.1 });
    // On a wall, the slice sticks there a moment (facing back out of it), then drops off; on someone it's gone.
    if (o.body) { this._drop(o.mesh); return; }
    const m = o.mesh;
    m.position.copy(p).addScaledVector(back, 0.015);
    m.lookAt(p.clone().addScaledVector(back, 1)); m.rotateZ(o.rot);
    this.stuck.push({ mesh: m, t: TOAST_FX.stick * rand(0.8, 1.2), vy: 0, fall: false, back });
    if (this.stuck.length > 16) this._drop(this.stuck.shift().mesh);
  }

  update(dt, camera) {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const o = this.flying[i], m = o.mesh;
      o.gone += TOAST_FX.speed * dt; o.rot += o.spin * dt; o.wob += dt * 11;
      const d = Math.min(o.gone, o.dist);
      m.position.copy(o.start).addScaledVector(o.dir, d);
      m.position.y -= 0.0006 * d * d * 0.2; // (a slight drop over a long flight)
      // Face the camera, tumbling (a slight wobble too, so it reads as a flat slice turning over).
      m.quaternion.copy(camera.quaternion); m.rotateZ(o.rot); m.rotateX(Math.sin(o.wob) * 0.6);
      const grow = Math.min(1, 0.35 + o.gone / 1.2); m.scale.setScalar(grow); // (out of the slot small, full size a metre on)
      // The comet of flame and smoke behind it (a hotter slice: a longer, redder tail).
      o.trail += dt * TOAST_FX.trail[o.stage];
      while (o.trail > 1) {
        o.trail--;
        const at = m.position.clone().addScaledVector(o.dir, -rand(0.05, 0.25));
        this.pops.spawn({ pos: at, vel: o.dir.clone().multiplyScalar(-rand(0.5, 2)).add(new THREE.Vector3(0, rand(0.2, 0.8), 0)), drag: 4, gravity: 0.8, size: rand(0.1, 0.17) * (1 + o.stage * 0.3), life: rand(0.12, 0.22), tile: TILE.BALL, color: TOAST_FX.flame[o.stage], pop: 0.1, hold: 0.2 });
        if (Math.random() < 0.35 + o.stage * 0.2) this.smoke.spawn({ pos: at, vel: new THREE.Vector3(rand(-0.15, 0.15), rand(0.3, 0.6), rand(-0.15, 0.15)), drag: 1.2, size: rand(0.08, 0.13), life: rand(0.5, 0.9), tile: Math.floor(rand(0, 4)), color: TOAST_FX.smoke[o.stage], alpha: 0.35 + o.stage * 0.15, grow: 3 });
      }
      if (o.gone >= o.dist) {
        this.flying.splice(i, 1);
        if (o.hit) this._land(o, camera); else this._drop(m);
      }
    }
    for (let i = this.stuck.length - 1; i >= 0; i--) {
      const s = this.stuck[i];
      s.t -= dt;
      if (s.t <= 0) s.fall = true;
      if (s.fall) { s.vy -= 9.8 * dt; s.mesh.position.y += s.vy * dt; s.mesh.rotateX(dt * 4); if (s.t < -1.2) { this._drop(s.mesh); this.stuck.splice(i, 1); } }
    }
  }

  // The gun in the hands, each frame: its glows lit by its heat h (0..1; jammed: overheated), smoke from the top
  // slot as it gets hot, sparks and steam while it's jammed. own: the player's (remote players' guns: off).
  heat(rifle, h, jammed, dt) {
    if (!rifle || rifle.userData.gun !== 'toaster') return;
    let G = this.held.get(rifle);
    if (!G) {
      const mk = (name, size, off) => {
        const at = rifle.getObjectByName(name); if (!at) return null;
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowMap, color: 0xff8030, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
        s.scale.setScalar(size); s.position.set(...off); s.renderOrder = 5; at.add(s); return s;
      };
      // (the slots' dark insides, this gun's own copy of their material: they glow from inside as it heats)
      const slots = [];
      rifle.traverse((o) => { if (!o.isMesh) return; const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m, i) => { if (m?.name !== 'slot' || !m.emissive) return; const c = m.clone(); slots.push(c); if (Array.isArray(o.material)) o.material[i] = c; else o.material = c; }); });
      G = { muzzle: mk('muzzle', 0.11, [0, 0, 0.025]), top: mk('topSlot', 0.1, [0, 0.025, 0]), core: mk('core', 0.08, [0, 0, 0]), slots, acc: 0, spark: 0 };
      this.held.set(rifle, G);
    }
    const k = jammed ? 1 : Math.max(0, (h - 0.15) / 0.85), col = TOAST_FX.glow.cold.clone().lerp(TOAST_FX.glow.hot, Math.min(1, Math.max(0, (h - TOAST.hot) / (1 - TOAST.hot)))), flick = 0.85 + 0.15 * Math.sin(performance.now() * 0.03);
    for (const m of G.slots) { m.emissive.copy(col); m.emissiveIntensity = k * flick * 3; }
    for (const s of [G.muzzle, G.top, G.core]) if (s) { s.material.color.copy(col); s.material.opacity = k * flick * (s === G.core ? 0.7 : 0.9); s.visible = k > 0.01; }
    const top = rifle.getObjectByName('topSlot');
    if (!top) return;
    const p = top.getWorldPosition(new THREE.Vector3());
    // Smoke curling out of the top slot: a wisp when hot, thick and dark when burnt, a gush while jammed.
    G.acc += dt * (jammed ? 26 : h > TOAST.burnt ? 10 : h > TOAST.hot ? 4 : 0);
    while (G.acc > 1) {
      G.acc--;
      const steam = jammed && Math.random() < 0.5;
      this.smoke.spawn({ pos: p.clone().add(new THREE.Vector3(rand(-0.03, 0.03), 0.01, rand(-0.03, 0.03))), vel: new THREE.Vector3(rand(-0.12, 0.12), rand(0.5, steam ? 1.6 : 0.9), rand(-0.12, 0.12)), drag: 1, size: rand(0.04, 0.07) * (steam ? 1.5 : 1), life: rand(0.8, 1.4), tile: Math.floor(rand(0, 4)), color: steam ? [1, 1, 1] : h > TOAST.burnt || jammed ? TOAST_FX.smoke[2] : TOAST_FX.smoke[1], alpha: steam ? 0.55 : 0.4, grow: 4 });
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
