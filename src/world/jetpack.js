// The jetpack: an original twin-tank pack, made here from simple shapes (no model file). It lies on the ground
// near the start like the helmets and armour (world/gearDrops.js); picked up, it sits on the wearer's back,
// fixed to the chest bone (Spine2) and sized to that body (player/fitprofile.js measureBody), and shows a
// flame under each nozzle while it thrusts. The flying itself, and the fuel, are in player/controller.js.
import * as THREE from 'three';
import { measureBody } from '../player/fitprofile.js';

// Its size, in metres (the model's own units): width, height, depth (out from the back).
export const PACK = { w: 0.46, h: 0.56, d: 0.24 };

// The model: the back plate at z = 0, the rest towards -z (away from the wearer), the nozzles at the bottom.
// Each flame is a child of its nozzle, named 'flame' (hidden until it thrusts).
export function makeJetpack() {
  const g = new THREE.Group();
  g.name = 'jetpack';
  const metal = new THREE.MeshStandardMaterial({ color: 0x3b4249, metalness: 0.65, roughness: 0.42 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d2126, metalness: 0.5, roughness: 0.6 });
  const tank = new THREE.MeshStandardMaterial({ color: 0x2f8f8a, metalness: 0.35, roughness: 0.38 }); // teal tanks
  const band = new THREE.MeshStandardMaterial({ color: 0xf2a33a, metalness: 0.3, roughness: 0.45 }); // amber bands
  const glow = new THREE.MeshStandardMaterial({ color: 0x9ff3ff, emissive: 0x47d8ff, emissiveIntensity: 1.6 });
  const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m; };

  // Back plate (rounded) and the frame between the tanks.
  const plate = new THREE.Shape();
  const pw = PACK.w * 0.4, ph = PACK.h * 0.46, r = 0.05;
  plate.moveTo(-pw + r, -ph); plate.lineTo(pw - r, -ph); plate.quadraticCurveTo(pw, -ph, pw, -ph + r);
  plate.lineTo(pw, ph - r); plate.quadraticCurveTo(pw, ph, pw - r, ph); plate.lineTo(-pw + r, ph);
  plate.quadraticCurveTo(-pw, ph, -pw, ph - r); plate.lineTo(-pw, -ph + r); plate.quadraticCurveTo(-pw, -ph, -pw + r, -ph);
  const plateGeo = new THREE.ExtrudeGeometry(plate, { depth: 0.035, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 6 });
  add(plateGeo, dark, 0, 0, -0.045);
  add(new THREE.BoxGeometry(0.11, PACK.h * 0.78, 0.09), metal, 0, 0.01, -0.1);
  // The fuel gauge strip on the frame.
  add(new THREE.BoxGeometry(0.035, 0.2, 0.012), glow, 0, 0.05, -0.148);

  // Two tanks, each a capsule with amber bands, a cap and a nozzle.
  const tankR = 0.085, tankL = PACK.h * 0.6, tx = PACK.w / 2 - tankR, tz = -0.125;
  const capsule = new THREE.CapsuleGeometry(tankR, tankL, 6, 18);
  const ring = new THREE.CylinderGeometry(tankR * 1.04, tankR * 1.04, 0.03, 20);
  const nozzleGeo = new THREE.CylinderGeometry(0.045, 0.07, 0.09, 18, 1, true);
  const throatGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.04, 18);
  // The flame: wide at the nozzle and coming to a point below it (the cone turned over), pale yellow at the
  // nozzle fading through orange to nothing at the tip; a brighter, shorter core inside, and a glow at the nozzle.
  const flameGeo = new THREE.ConeGeometry(0.058, 0.5, 16, 1, true);
  flameGeo.rotateX(Math.PI); // (its point down)
  flameGeo.translate(0, -0.25, 0); // (its wide end at the nozzle)
  const fade = (stops) => {
    const c = document.createElement('canvas'); c.width = 4; c.height = 128;
    const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 128);
    for (const [at, col] of stops) gr.addColorStop(at, col);
    x.fillStyle = gr; x.fillRect(0, 0, 4, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  // (on the turned cone, v = 1 at the nozzle and 0 at the tip: the canvas's top is v = 1)
  const flameMat = new THREE.MeshBasicMaterial({ map: fade([[0, 'rgba(255,250,215,1)'], [0.25, 'rgba(255,200,90,.95)'], [0.6, 'rgba(255,120,30,.6)'], [1, 'rgba(255,70,10,0)']]), transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const coreMat = new THREE.MeshBasicMaterial({ map: fade([[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(200,240,255,.9)'], [1, 'rgba(120,200,255,0)']]), transparent: true, depthWrite: false, toneMapped: false });
  const glowMat = new THREE.SpriteMaterial({ map: (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,220,140,.9)'); gr.addColorStop(0.4, 'rgba(255,150,50,.35)'); gr.addColorStop(1, 'rgba(255,120,30,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  for (const s of [-1, 1]) {
    const x = s * tx;
    add(capsule, tank, x, 0.02, tz);
    add(ring, band, x, 0.02 + tankL * 0.3, tz);
    add(ring, band, x, 0.02 - tankL * 0.3, tz);
    add(new THREE.CylinderGeometry(0.03, 0.04, 0.04, 14), metal, x, 0.02 + tankL / 2 + tankR + 0.005, tz); // cap
    add(new THREE.BoxGeometry(0.05, 0.03, 0.06), metal, s * (tx - tankR * 0.7), 0.02, tz + 0.05); // strap to the frame
    const yN = 0.02 - tankL / 2 - tankR;
    add(throatGeo, dark, x, yN - 0.005, tz);
    const nozzle = add(nozzleGeo, metal, x, yN - 0.05, tz);
    nozzle.material = metal.clone(); nozzle.material.side = THREE.DoubleSide;
    // The flame: an amber cone with a pale core, and a small glow, all hidden until it thrusts.
    const flame = new THREE.Group();
    flame.name = 'flame';
    flame.position.set(0, -0.045, 0);
    flame.add(new THREE.Mesh(flameGeo, flameMat));
    const core = new THREE.Mesh(flameGeo, coreMat);
    core.scale.set(0.55, 0.45, 0.55);
    core.renderOrder = 1;
    flame.add(core);
    const glowS = new THREE.Sprite(glowMat);
    glowS.scale.setScalar(0.3);
    glowS.position.y = -0.04;
    glowS.userData.glow = true;
    flame.add(glowS);
    flame.visible = false;
    nozzle.add(flame);
  }
  // Shoulder straps (they come over the top of the plate towards the wearer).
  for (const s of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.014, 6, 14, Math.PI * 0.75), dark);
    strap.position.set(s * 0.12, PACK.h * 0.42, -0.005);
    strap.rotation.set(0, Math.PI / 2, Math.PI * 0.12);
    g.add(strap);
  }
  g.traverse((o) => { if (o.isMesh && o.parent.name !== 'flame') { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// Puts a copy of `model` (makeJetpack()) on the back of character model `model3d`, fixed to its chest bone,
// sized to its chest. Returns the copy (its flames: userData.flames), or null if the body has no chest bone.
export function attachJetpack(charId, model3d, model) {
  const M = measureBody(charId, model3d);
  const sk = M.body.skeleton, i = sk.bones.findIndex((b) => /spine2$/i.test(b.name));
  if (i < 0) return null;
  const T = M.torso;
  // In the body's bind space (its own units): as wide as most of the chest, its top a little under the neck,
  // flat on the back, a hair off it.
  const s = (T.chestW * 0.92) / PACK.w;
  const y = T.neckY - T.h * 0.08 - (PACK.h / 2) * s;
  const z = T.chestCz - T.chestD / 2 - T.chestD * 0.04;
  const place = new THREE.Matrix4().compose(new THREE.Vector3(0, y, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
  const pack = model.clone();
  pack.name = 'jetpack';
  pack.userData.gear = true;
  // A child of the bone, so it goes where the chest goes: from the bone's space into bind space, then placed.
  const local = sk.boneInverses[i].clone().multiply(place);
  local.decompose(pack.position, pack.quaternion, pack.scale);
  sk.bones[i].add(pack);
  pack.userData.flames = [];
  pack.traverse((o) => { if (o.name === 'flame') pack.userData.flames.push(o); });
  return pack;
}

// The flames of a worn pack: thrust 0 (off) to 1, flickering, always pointing straight down (however the
// wearer leans).
const _q = new THREE.Quaternion();
export function setFlames(pack, thrust, time) {
  for (const [k, f] of (pack?.userData.flames ?? []).entries()) {
    f.visible = thrust > 0.02;
    if (!f.visible) continue;
    f.parent.getWorldQuaternion(_q);
    f.quaternion.copy(_q.invert());
    const flick = 0.85 + 0.15 * Math.sin(time * 61 + k * 2.1) + 0.08 * Math.sin(time * 137 + k);
    f.scale.set(0.75 + 0.25 * thrust, (0.35 + 0.8 * thrust) * flick, 0.75 + 0.25 * thrust);
  }
}
