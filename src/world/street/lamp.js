// A modern street lamp (world/town.js LAMPS), only seen (town.js keeps the post's box solid): a cast concrete
// footing with a steel base plate and its bolts, a tapered round graphite pole with a collar and a service hatch,
// a curved arm out to a slim LED head (a dark aluminium body, cooling fins on top, a glowing diffuser under it),
// a faint cone of light under the head and a warm pool of light on the ground. Geometry and materials are shared by
// every lamp; the arm reaches +x from the pole, as the old box lamp's did.
//   streetLamp(x, y, z, h) -> THREE.Group
import * as THREE from 'three';
import { LIGHTS } from '../timeOfDay.js';

export const STREET_LAMP = {
  footing: { r: 0.34, h: 0.18 }, plate: { r: 0.24, h: 0.04 }, bolt: { r: 0.022, h: 0.05, n: 4, at: 0.18 },
  pole: { r0: 0.13, r1: 0.075 }, collar: { at: 0.42, h: 0.08, over: 0.025 }, hatch: { at: 0.55, w: 0.11, h: 0.28 },
  arm: { reach: 1.35, rise: 0.38, r: 0.045 },
  head: { w: 0.7, d: 0.26, h: 0.09, fins: 6 },
  light: { colour: 0xfff1d6, cone: 0.045, pool: 4.2, poolA: 0.22 },
};

let shared = null;
function parts() {
  if (shared) return shared;
  const S = STREET_LAMP, metal = new THREE.MeshStandardMaterial({ color: 0x2c3034, roughness: 0.42, metalness: 0.75 });
  const alu = new THREE.MeshStandardMaterial({ color: 0x3b4045, roughness: 0.32, metalness: 0.85 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0x9c978e, roughness: 0.92, metalness: 0 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8a8f94, roughness: 0.3, metalness: 0.9 });
  const glow = new THREE.MeshBasicMaterial({ color: S.light.colour, toneMapped: false });
  const cone = new THREE.MeshBasicMaterial({ color: S.light.colour, transparent: true, opacity: S.light.cone * (1 + 2.5 * LIGHTS.k), depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  // the pool: a soft radial falloff, added over the ground
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,236,200,1)'); gr.addColorStop(0.45, 'rgba(255,226,180,0.45)'); gr.addColorStop(1, 'rgba(255,220,170,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const poolTex = new THREE.CanvasTexture(c); poolTex.colorSpace = THREE.SRGBColorSpace;
  const pool = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: Math.min(0.75, S.light.poolA * (1 + 1.8 * LIGHTS.k)), depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  shared = { metal, alu, concrete, steel, glow, cone, pool, geo: {} };
  return shared;
}

export function streetLamp(x, y, z, h) {
  const S = STREET_LAMP, P = parts(), G = P.geo, grp = new THREE.Group();
  grp.name = 'street_lamp'; grp.position.set(x, y, z);
  const add = (geo, mat, px, py, pz, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = shadow; m.receiveShadow = true; m.userData.ghost = true; grp.add(m); return m; };
  const key = (k, make) => (G[k + h] ??= make());
  // footing, plate, bolts
  add(key('foot', () => new THREE.CylinderGeometry(S.footing.r * 0.9, S.footing.r, S.footing.h, 16)), P.concrete, 0, S.footing.h / 2, 0);
  add(key('plate', () => new THREE.CylinderGeometry(S.plate.r, S.plate.r, S.plate.h, 16)), P.metal, 0, S.footing.h + S.plate.h / 2, 0);
  const bolt = key('bolt', () => new THREE.CylinderGeometry(S.bolt.r, S.bolt.r, S.bolt.h, 6));
  for (let i = 0; i < S.bolt.n; i++) { const a = (i / S.bolt.n) * Math.PI * 2 + Math.PI / 4; add(bolt, P.steel, Math.cos(a) * S.bolt.at, S.footing.h + S.plate.h + S.bolt.h / 2 - 0.01, Math.sin(a) * S.bolt.at, false); }
  // the pole (tapering), its collar and hatch
  const base = S.footing.h + S.plate.h, ph = h - base;
  add(key('pole', () => new THREE.CylinderGeometry(S.pole.r1, S.pole.r0, ph, 18)), P.metal, 0, base + ph / 2, 0);
  const rc = S.pole.r0 + (S.pole.r1 - S.pole.r0) * S.collar.at + S.collar.over;
  add(key('collar', () => new THREE.CylinderGeometry(rc, rc, S.collar.h, 18)), P.alu, 0, base + ph * S.collar.at, 0, false);
  add(key('hatch', () => new THREE.BoxGeometry(S.hatch.w, S.hatch.h, 0.02)), P.alu, 0, base + S.hatch.at, S.pole.r0 - 0.012, false);
  // the arm: a curve up and out from the pole's top to the head
  const arm = key('arm', () => {
    const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, h - 0.5, 0), new THREE.Vector3(0.05, h + S.arm.rise, 0), new THREE.Vector3(S.arm.reach, h + S.arm.rise * 0.7, 0));
    return new THREE.TubeGeometry(c, 16, S.arm.r, 10, false);
  });
  add(arm, P.metal, 0, 0, 0);
  add(key('cap', () => new THREE.SphereGeometry(S.pole.r1 * 1.05, 12, 8)), P.metal, 0, h - 0.5, 0, false);
  // the head: tilted a touch down at its tip; fins on top, the diffuser under
  const hx = S.arm.reach + S.head.w * 0.42, hy = h + S.arm.rise * 0.7 - 0.02, head = new THREE.Group();
  head.position.set(hx, hy, 0); head.rotation.z = -0.06; grp.add(head);
  const body = new THREE.Mesh(key('head', () => { const g = new THREE.CapsuleGeometry(S.head.d / 2, S.head.w - S.head.d, 4, 12).rotateZ(Math.PI / 2); g.scale(1, S.head.h / S.head.d, 1); return g; }), P.alu);
  body.castShadow = true; body.userData.ghost = true; head.add(body);
  const fin = key('fin', () => new THREE.BoxGeometry(0.012, 0.03, S.head.d * 0.75));
  for (let i = 0; i < S.head.fins; i++) { const m = new THREE.Mesh(fin, P.metal); m.position.set(-S.head.w * 0.3 + (i / (S.head.fins - 1)) * S.head.w * 0.6, S.head.h / 2 + 0.01, 0); head.add(m); }
  const diff = new THREE.Mesh(key('diff', () => new THREE.BoxGeometry(S.head.w * 0.78, 0.012, S.head.d * 0.62)), P.glow); diff.position.y = -S.head.h / 2; head.add(diff);
  // the light: a faint cone down from the head, a warm pool on the ground
  const coneH = hy - 0.05;
  const cn = new THREE.Mesh(key('cone', () => new THREE.ConeGeometry(S.light.pool * 0.42, coneH, 24, 1, true).translate(0, -coneH / 2, 0)), P.cone);
  cn.position.set(hx, hy - S.head.h / 2, 0); cn.renderOrder = 3; cn.userData.ghost = true; cn.raycast = () => {}; grp.add(cn);
  const pl = new THREE.Mesh(key('pool', () => new THREE.PlaneGeometry(S.light.pool, S.light.pool).rotateX(-Math.PI / 2)), P.pool);
  pl.position.set(hx, 0.012, 0); pl.renderOrder = 2; pl.userData.ghost = true; pl.raycast = () => {}; grp.add(pl);
  return grp;
}
