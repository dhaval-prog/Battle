// Things that fly instead of hitting at once: the rocket launcher's rockets. A rocket flies straight and fairly
// slowly (ROCKET.speed), its motor glowing, leaving a thick trail of smoke; it goes off on the first thing it meets
// (a wall, the floor, someone) or at the end of its range.
// Each is checked along the way it moved this frame: the room (solids.ray), the floor, then the people
// (targets(): objects with hitTest(from, dir, max) -> { t, head } or null, as for the bullets).
// spawn(kind, from, dir, { owner, visual }) - visual: someone else's (online), only to be seen: it hurts nobody
// here and goes off silently (their game sends the blast).
// Hook: onBoom(at, p) (a rocket went off).
import * as THREE from 'three';
import { rocketMaterials } from '../world/newGuns.js';

export const ROCKET = { speed: 26, range: 150, radius: 0.08 };
const TRAIL = [0.85, 0.83, 0.79]; // (the rocket's smoke)

const glowTex = (() => {
  let t = null;
  return () => {
    if (t) return t;
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,220,150,.8)'); g.addColorStop(1, 'rgba(255,120,30,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return (t = new THREE.CanvasTexture(c));
  };
})();

function rocketMesh() {
  const M = rocketMaterials(), g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.34, 16), M.oliveDark); body.rotation.x = Math.PI / 2; g.add(body);
  const nose = new THREE.Mesh(new THREE.LatheGeometry([[0.04, 0], [0.036, 0.06], [0.022, 0.12], [0.0, 0.16]].map(([r, y]) => new THREE.Vector2(r, y)), 16), M.warhead);
  nose.rotation.x = Math.PI / 2; nose.position.z = 0.17; g.add(nose);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.041, 0.015, 16), M.yellow); band.rotation.x = Math.PI / 2; band.position.z = 0.16; g.add(band);
  for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.07, 0.07), M.gunmetal); const a = (k * Math.PI) / 2; f.position.set(Math.cos(a) * 0.055, Math.sin(a) * 0.055, -0.15); f.rotation.z = a; g.add(f); }
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffb060, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
  flame.scale.setScalar(0.45); flame.position.z = -0.24; g.add(flame);
  g.userData.flame = flame;
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export function createProjectiles(opts) {
  const { scene, targets, puff, onBoom } = opts; // (opts.solids read each time: the room may be built later)
  const list = [];
  const _d = new THREE.Vector3(), _n = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1);
  function spawn(kind, from, dir, { owner = null, visual = false, thin = false } = {}) {
    const mesh = rocketMesh();
    const p = { kind, pos: from.clone(), vel: dir.clone().normalize().multiplyScalar(ROCKET.speed), owner, visual, mesh, t: 0, went: 0, trail: 0, thin };
    mesh.position.copy(from);
    mesh.quaternion.setFromUnitVectors(_z, _d.copy(p.vel).normalize());
    scene.add(mesh);
    list.push(p);
    return p;
  }
  function end(p) { p.mesh.removeFromParent(); p.dead = true; }
  function update(dt) {
    for (const p of list) {
      if (p.dead) continue;
      p.t += dt;
      const step = p.vel.length() * dt;
      _d.copy(p.vel).normalize();
      // the room, then the floor, then the people
      let t = opts.solids.ray(p.pos, _d, step + 0.02, 'shot');
      if (_d.y < -1e-4 && p.pos.y + _d.y * step < 0) t = Math.min(t, -p.pos.y / _d.y);
      if (!p.visual) for (const x of targets(p)) { const h = x.hitTest(p.pos, _d, Math.min(t, step + 0.02)); if (h && h.t < t) t = h.t; }
      if (t <= step + 0.02) {
        onBoom?.(p.pos.clone().addScaledVector(_d, Math.max(0, t - 0.05)), p);
        end(p);
        continue;
      }
      p.pos.addScaledVector(_d, step);
      p.went += step;
      p.mesh.position.copy(p.pos);
      {
        p.mesh.quaternion.setFromUnitVectors(_z, _d);
        p.mesh.userData.flame.scale.setScalar(0.38 + Math.random() * 0.15);
        // the trail: a puff every few centimetres, bigger and slower behind
        p.trail += step;
        // (thin: fired by you aiming down the sight; a faint, short-lived trail, none in the first 4 m, so it
        // doesn't hang between you and the target)
        while (p.trail > 0.22) { p.trail -= 0.22; if (p.thin && p.went < 4) continue; puff?.(_n.copy(p.pos).addScaledVector(_d, -0.3 - p.trail), p.thin ? { n: 1, size: 0.1, speed: 0.1, up: 0.12, life: 0.7, color: TRAIL, spread: 0.02, alpha: 0.22, grow: 2.5 } : { n: 1, size: 0.2, speed: 0.15, up: 0.12, life: 2.2, color: TRAIL, spread: 0.03, alpha: 0.7, grow: 4.5 }); }
        if (p.went > ROCKET.range) { onBoom?.(p.pos.clone(), p); end(p); }
      }
    }
    for (let i = list.length - 1; i >= 0; i--) if (list[i].dead) list.splice(i, 1);
  }
  function clear() { for (const p of list) end(p); list.length = 0; }
  return { spawn, update, clear, list };
}
