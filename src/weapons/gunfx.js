// Everything a rifle shot leaves behind: brass casings flying out of the
// right side, tracer streaks, dust puffs and holes where bullets land, gas
// at the muzzle and a smoke wisp from the barrel after a burst.
import * as THREE from 'three';
import { play } from '../fx/audio.js';

const MAX_CASINGS = 60;
const CASING_R = 0.0048, CASING_L = 0.045; // 5.56 mm brass
const MAX_TRACERS = 32;
const TRACER_SPEED = 220; // m/s (much slower than a real bullet so the eye can follow it)
const TRACER_LEN = 4;
// Buckshot has no tracer: each pellet only shows as a faint 2.5 m blur out of the muzzle, flying
// faster than a tracer round. Spent shotgun shells stay on the ground longer than rifle brass.
const PELLET_SPEED = 400, PELLET_BLUR = 2.5;
const CASING_LIFE = 12, SHELL_LIFE = 40;
// A shotgun's shots are slow, so a burst lasts while shots come under a second apart.
const BURST_GAP = 0.18, HEAVY_GAP = 1;
// Ejection port on the M416, in gun space (origin at the pistol grip, barrel +Z, right = -X).
const EJECT_PORT = new THREE.Vector3(-0.028, 0.085, 0.07);
// A spent 12 gauge shell: red hull on a brass head, scaled from the 5.56 casing (about 2 x 1.6 the size).
const SHELL_SCALE = new THREE.Vector3(2.2, 1.55, 2.2);
const BRASS = new THREE.Color(0xd2a24a), HULL = new THREE.Color(0xa8231c);
const rand = (a, b) => a + Math.random() * (b - a);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1);
const Y = new THREE.Vector3(0, 1, 0);

const TRACER_VERT = /* glsl */ `
attribute float aT;
attribute float aS;
varying float vT;
varying float vS;
#include <fog_pars_vertex>
void main() {
  vT = aT; vS = aS;
  vec4 mvPosition = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const TRACER_FRAG = /* glsl */ `
uniform vec3 color;
varying float vT;
varying float vS;
#include <fog_pars_fragment>
void main() {
  float across = 1.0 - abs(vS);
  float k = vT * vT * across * across;
  float fogF = 0.0;
  #ifdef USE_FOG
    fogF = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor = vec4(color * k * (1.0 - fogF), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// What a hit kicks up: brown earth from the field, grey dust and chips of concrete from the ruins
// (walls and floors). at(d): a point d out from the surface; out(): a speed away from it.
function surface(p, normal) {
  const ground = p.y < 0.02 && normal.y > 0.9;
  const tan1 = new THREE.Vector3(), tan2 = new THREE.Vector3();
  tan1.crossVectors(normal, Math.abs(normal.y) < 0.9 ? Y : new THREE.Vector3(1, 0, 0)).normalize();
  tan2.crossVectors(normal, tan1);
  return {
    at: (d) => p.clone().addScaledVector(normal, d),
    out: (a, b, side) => normal.clone().multiplyScalar(rand(a, b)).addScaledVector(tan1, rand(-side, side)).addScaledVector(tan2, rand(-side, side)).add(new THREE.Vector3(0, ground ? 0 : rand(0.2, 0.8), 0)),
    dust: ground ? [0.5, 0.43, 0.33] : [0.62, 0.6, 0.56], dust1: ground ? [0.62, 0.58, 0.5] : [0.74, 0.72, 0.68],
    chips: ground ? [0.2, 0.16, 0.12] : [0.45, 0.43, 0.4],
    floor: (ground ? 0 : groundBelow(p)) + 0.03,
  };
}
// Height of the floor (or the field) under a point (see GunFx.setWorld).
let groundBelow = () => 0;

export class GunFx {
  constructor(scene, effects) {
    this.scene = scene;
    this.fx = effects;

    // Brass casings (one instanced mesh).
    const geo = new THREE.CylinderGeometry(CASING_R, CASING_R, CASING_L, 8);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.85, roughness: 0.3 });
    this.casingMesh = new THREE.InstancedMesh(geo, mat, MAX_CASINGS);
    this.casingMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CASINGS * 3), 3); // brass, or a red shell
    this.casingMesh.castShadow = true;
    this.casingMesh.count = 0;
    this.casingMesh.frustumCulled = false;
    scene.add(this.casingMesh);
    this.casings = [];

    // Tracers: camera-facing streaks in one dynamic buffer.
    const tg = (this.tracerGeo = new THREE.BufferGeometry());
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_TRACERS * 12), 3).setUsage(THREE.DynamicDrawUsage));
    const aT = new Float32Array(MAX_TRACERS * 4), aS = new Float32Array(MAX_TRACERS * 4), idx = [];
    for (let i = 0; i < MAX_TRACERS; i++) {
      aT.set([0, 0, 1, 1], i * 4);
      aS.set([-1, 1, -1, 1], i * 4);
      const b = i * 4;
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    tg.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
    tg.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
    tg.setIndex(idx);
    tg.setDrawRange(0, 0);
    const tm = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { color: { value: new THREE.Color(8, 5, 2.2) } }]),
      vertexShader: TRACER_VERT, fragmentShader: TRACER_FRAG, fog: true,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.tracerMesh = new THREE.Mesh(tg, tm);
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.renderOrder = 4;
    scene.add(this.tracerMesh);
    this.tracers = [];

    this.burst = 0; // shots in the current burst
    this.sinceShot = 99;
    this.wisp = 0; // seconds of barrel smoke left
  }

  // The solid ruins: spent casings land on their floors, chips fall onto them.
  setWorld(world) {
    this.world = world;
    groundBelow = world ? (p) => world.groundAt(p.x, p.z, p.y + 0.05) : () => 0;
  }

  // A shot: from the muzzle (world) along dir, landing at `hit` (or null = sky).
  // opts: casing / smoke false for the extra pellets of a shotgun shot; port: the gun's ejection port.
  // pellet: one buckshot pellet (no tracer, a small impact; the first one of a shot counts it,
  // makes the sound and the big cloud of smoke).
  // normal: which way the surface hit faces (up for the ground).
  // through: { exit, exitNormal, hit, normal } when it goes through a thin wall or a door and on.
  shot(rifle, muzzle, dir, hit, camera, { casing = true, smoke = true, port: portAt = EJECT_PORT, pellet = false, normal = Y, through = null } = {}) {
    if (casing || (pellet && smoke)) this.burst++;
    this.heavy = pellet;
    this.sinceShot = 0;
    this.wisp = 0;
    const start = muzzle.getWorldPosition(new THREE.Vector3());
    // Tracer.
    if (this.tracers.length >= MAX_TRACERS) this.tracers.shift();
    const dist = hit ? hit.distanceTo(start) : 300;
    this.tracers.push({ start, dir: dir.clone(), dist, traveled: 0.6, hit: hit ? hit.clone() : null, normal: normal.clone(), pellet, loud: !pellet || smoke, through });
    // Buckshot: a wide grey cloud rolls out of the muzzle and hangs for a second and a half.
    if (pellet && smoke) {
      for (let i = 0; i < 5; i++) this.fx.smoke.spawn({
        pos: start.clone().addScaledVector(dir, rand(0.1, 0.5)), vel: dir.clone().multiplyScalar(rand(2, 5)).add(new THREE.Vector3(rand(-0.6, 0.6), rand(-0.2, 0.6), rand(-0.6, 0.6))),
        drag: 3.5, gravity: 0.15, size: 0.15, size1: rand(0.8, 1.2), life: rand(1.3, 1.8), frame0: 16, frame1: 63,
        color: [0.72, 0.71, 0.69], alpha: 0.3, fadeIn: 0.04, fadeOut: 0.55, wind: 0.35, spin: rand(-0.6, 0.6),
      });
    } else if (smoke) this.fx.smoke.spawn({
      pos: start.clone().addScaledVector(dir, 0.1), vel: dir.clone().multiplyScalar(rand(1.5, 3)), drag: 6, gravity: 0.3,
      size: 0.08, size1: rand(0.35, 0.5), life: rand(0.35, 0.55), frame0: 20, frame1: 63,
      color: [0.75, 0.74, 0.72], alpha: 0.28, fadeIn: 0.05, fadeOut: 0.3,
    });
    if (casing) this.eject(rifle, portAt);
  }

  // A casing out of the ejection port, to the right, up and slightly back (a shotgun's pump or
  // bolt throws its spent shell: shell true).
  eject(rifle, portAt = EJECT_PORT, { shell = false } = {}) {
    rifle.updateMatrixWorld(true);
    const port = rifle.localToWorld(portAt.clone());
    const rq = rifle.getWorldQuaternion(new THREE.Quaternion());
    const vel = new THREE.Vector3(rand(-3.2, -2.3), rand(1.2, 2.2), rand(-0.6, 0.1)).applyQuaternion(rq);
    if (this.casings.length >= MAX_CASINGS) this.casings.shift();
    this.casings.push({
      pos: port, vel, q: rq.clone().multiply(_q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)),
      spin: new THREE.Vector3(rand(-30, 30), rand(-30, 30), rand(-30, 30)).multiplyScalar(shell ? 0.5 : 1), age: 0, rest: false, bounces: 0, shell,
    });
  }

  // Firing stopped (or a pause in the burst): let the barrel smoke.
  _endBurst() {
    if (this.burst >= 3) this.wisp = this.heavy ? 2.2 : Math.min(1.6, 0.5 + this.burst * 0.06);
    this.burst = 0;
  }

  // A pellet: a small puff and fleck of dirt, a small hole; only one of a shot's pellets is heard.
  _pelletImpact(p, camera, loud, normal = Y) {
    const fx = this.fx, s = surface(p, normal);
    fx.smoke.spawn({
      pos: s.at(0.08), vel: s.out(0.6, 1.3, 0.4), drag: 2.5, gravity: -0.3,
      size: rand(0.06, 0.1), size1: rand(0.3, 0.45), life: rand(0.6, 1), frame0: 6, frame1: 63,
      color: s.dust, color1: s.dust1, alpha: 0.6, fadeIn: 0.03, fadeOut: 0.4, wind: 0.3,
    });
    fx.smoke.spawn({
      pos: s.at(0.04), vel: s.out(1.5, 2.8, 0.8), gravity: -9.8,
      size: rand(0.025, 0.045), life: rand(0.3, 0.5), frame0: 0, frame1: 6, color: s.chips, alpha: 1, fadeIn: 0.01, fadeOut: 0.8, floor: s.floor,
    });
    fx.holes.add(p, rand(0.035, 0.055), normal);
    if (loud) play('hit', { volume: 0.55, rate: 0.85, pos: p, camera, wet: 0.2, echo: 0.1 });
  }

  _impact(p, camera, normal = Y) {
    const fx = this.fx, s = surface(p, normal);
    for (let i = 0; i < 3; i++) {
      fx.smoke.spawn({
        pos: s.at(0.12), vel: s.out(0.8, 1.8, 0.6), drag: 2.2, gravity: -0.4,
        size: rand(0.12, 0.2), size1: rand(0.6, 0.9), life: rand(0.8, 1.3), frame0: 6, frame1: 63,
        color: s.dust, color1: s.dust1, alpha: 0.7, fadeIn: 0.03, fadeOut: 0.4, wind: 0.3,
      });
    }
    for (let i = 0; i < 4; i++) {
      fx.smoke.spawn({
        pos: s.at(0.05), vel: s.out(2, 3.5, 1), gravity: -9.8,
        size: rand(0.04, 0.07), life: rand(0.4, 0.6), frame0: 0, frame1: 6, color: s.chips, alpha: 1, fadeIn: 0.01, fadeOut: 0.8, floor: s.floor,
      });
    }
    fx.holes.add(p, rand(0.08, 0.13), normal);
    play('hit', { volume: 0.5, pos: p, camera, wet: 0.2, echo: 0.1 });
  }

  update(dt, camera, muzzle) {
    // Burst ended?
    this.sinceShot += dt;
    if (this.burst && this.sinceShot > (this.heavy ? HEAVY_GAP : BURST_GAP)) this._endBurst();

    // Barrel smoke wisp: thin smoke curling up from the muzzle.
    if (this.wisp > 0 && muzzle) {
      this.wisp -= dt;
      this._wispAcc = (this._wispAcc || 0) + dt * 28 * Math.min(1, this.wisp);
      const mp = muzzle.getWorldPosition(_v);
      while (this._wispAcc > 1) {
        this._wispAcc -= 1;
        this.fx.smoke.spawn({
          pos: mp.clone(), vel: new THREE.Vector3(rand(-0.05, 0.05), rand(0.25, 0.5), rand(-0.05, 0.05)), drag: 0.6, gravity: 0.15,
          size: 0.04, size1: rand(0.25, 0.4), life: rand(1.2, 1.8), frame0: 24, frame1: 63,
          color: [0.85, 0.85, 0.85], alpha: 0.22, fadeIn: 0.1, fadeOut: 0.4, wind: 0.2, spin: rand(-1, 1),
        });
      }
    }

    // Casings: fly, bounce with a clink, then lie on their side.
    const cs = this.casings;
    for (let i = cs.length - 1; i >= 0; i--) {
      const c = cs[i];
      c.age += dt;
      if (c.age > (c.shell ? SHELL_LIFE : CASING_LIFE)) { cs.splice(i, 1); continue; }
      if (c.rest) continue;
      c.vel.y -= 9.8 * dt;
      c.pos.addScaledVector(c.vel, dt);
      c.q.multiply(_q.setFromEuler(new THREE.Euler(c.spin.x * dt, c.spin.y * dt, c.spin.z * dt))).normalize();
      const r = c.shell ? CASING_R * SHELL_SCALE.x : CASING_R;
      const floor = this.world ? this.world.groundAt(c.pos.x, c.pos.z, c.pos.y + 0.3) : 0; // the field, or a floor of the ruins
      if (c.pos.y < floor + r) {
        c.pos.y = floor + r;
        if (c.bounces < 3 && Math.abs(c.vel.y) > 0.5) {
          if (c.shell) play('shellTap', { volume: Math.min(0.4, Math.abs(c.vel.y) * 0.14), rate: rand(0.92, 1.08), pos: c.pos, camera, wet: 0.12, echo: 0 }); // plastic: a dull tap
          else play('tink', { volume: Math.min(0.35, Math.abs(c.vel.y) * 0.12), rate: rand(0.95, 1.1), pos: c.pos, camera, wet: 0.15, echo: 0 });
        }
        c.bounces++;
        if (Math.abs(c.vel.y) > 0.6) {
          c.vel.y = -c.vel.y * 0.35;
          c.vel.x *= 0.5;
          c.vel.z *= 0.5;
          c.spin.multiplyScalar(0.5);
        } else {
          // Lie flat: cylinder axis horizontal, keep its heading.
          c.rest = true;
          const ax = _v.set(0, 1, 0).applyQuaternion(c.q).setY(0);
          const yaw = ax.lengthSq() > 1e-6 ? Math.atan2(ax.x, ax.z) : rand(0, Math.PI * 2);
          c.q.setFromAxisAngle(Y, yaw).multiply(_q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
        }
      }
    }
    for (let i = 0; i < cs.length; i++) {
      this.casingMesh.setMatrixAt(i, _m.compose(cs[i].pos, cs[i].q, cs[i].shell ? SHELL_SCALE : _s));
      this.casingMesh.setColorAt(i, cs[i].shell ? HULL : BRASS);
    }
    this.casingMesh.count = cs.length;
    this.casingMesh.instanceMatrix.needsUpdate = true;
    this.casingMesh.instanceColor.needsUpdate = true;

    // Tracers.
    const pos = this.tracerGeo.getAttribute('position');
    const P = pos.array;
    const camPos = camera.position;
    let n = 0;
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.traveled += (t.pellet ? PELLET_SPEED : TRACER_SPEED) * dt;
      if (!t.landed && t.traveled >= t.dist) {
        t.landed = true;
        if (t.hit) t.pellet ? this._pelletImpact(t.hit, camera, t.loud, t.normal) : this._impact(t.hit, camera, t.normal);
        // Through the wall: a hole and a puff of plaster on the far side, and on it goes.
        const th = t.through;
        if (th) {
          this._pelletImpact(th.exit, camera, false, th.exitNormal);
          const dist = th.hit ? th.hit.distanceTo(th.exit) : 300;
          if (this.tracers.length < MAX_TRACERS) this.tracers.push({ start: th.exit.clone(), dir: t.dir, dist, traveled: 0, hit: th.hit, normal: th.normal ?? Y, pellet: t.pellet, loud: false, drawn: t.pellet ? 9 : 0, through: null });
        }
      }
      // The streak slides into the impact point, then is gone.
      if (t.traveled - (t.pellet ? 0 : TRACER_LEN) >= t.dist) this.tracers.splice(i, 1);
    }
    for (const t of this.tracers) {
      // Buckshot: only a thin blur out of the muzzle, for the first two frames.
      if (t.pellet && (t.drawn = (t.drawn || 0) + 1) > 2) continue;
      const reach = t.pellet ? Math.min(t.dist, PELLET_BLUR) : Math.min(t.traveled, t.dist);
      const head = _v.copy(t.start).addScaledVector(t.dir, reach);
      const tail = _v2.copy(t.start).addScaledVector(t.dir, t.pellet ? 0.4 : Math.min(t.dist, Math.max(0.5, t.traveled - TRACER_LEN)));
      const width = t.pellet ? 0.006 : 0.022 + head.distanceTo(camPos) * 0.0015; // stays visible far away
      const side = new THREE.Vector3().crossVectors(t.dir, new THREE.Vector3().subVectors(camPos, head)).normalize().multiplyScalar(width);
      const o = n * 12;
      P[o] = tail.x - side.x; P[o + 1] = tail.y - side.y; P[o + 2] = tail.z - side.z;
      P[o + 3] = tail.x + side.x; P[o + 4] = tail.y + side.y; P[o + 5] = tail.z + side.z;
      P[o + 6] = head.x - side.x; P[o + 7] = head.y - side.y; P[o + 8] = head.z - side.z;
      P[o + 9] = head.x + side.x; P[o + 10] = head.y + side.y; P[o + 11] = head.z + side.z;
      n++;
    }
    pos.needsUpdate = true;
    this.tracerGeo.setDrawRange(0, n * 6);
  }
}
