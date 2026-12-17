// Life in the jungle (the room forest, world/roomForest.js), round the camera while it's among the trees:
//  - leaves drifting down from the canopy, turning as they fall;
//  - pollen and specks hanging in the warm air, catching the light;
//  - butterflies fluttering low over the undergrowth (orange, lemon and a blue one);
//  - small birds darting across high up in the canopy, flapping and gliding.
// All drawn only (shots and soldiers pass through them), a handful of instanced meshes, their wings flapped in
// the shader; fewer on the lower graphics settings, none of the creatures on the lowest.
import * as THREE from 'three';
import { jungleLeafTexture } from './jungleTrees.js';

const COUNTS = {
  high: { leaves: 70, motes: 260, flies: 14, birds: 6 },
  medium: { leaves: 40, motes: 160, flies: 8, birds: 4 },
  low: { leaves: 16, motes: 80, flies: 0, birds: 0 },
};
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

// A wing pair along x (the body along z): each wing rises and falls about the body by the shader.
function wingGeometry(span, chord, shape) {
  const g = new THREE.BufferGeometry(), P = [], U = [];
  for (const s of [-1, 1]) {
    const q = [[0, -chord * 0.5], [s * span, -chord * 0.5 * shape], [s * span, chord * 0.5 * shape + chord * 0.2], [0, chord * 0.5]];
    const uv = [[0.5, 0], [s > 0 ? 1 : 0, 0], [s > 0 ? 1 : 0, 1], [0.5, 1]];
    for (const k of s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { P.push(q[k][0], 0, q[k][1]); U.push(uv[k][0], uv[k][1]); }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.computeVertexNormals();
  return g;
}
// A butterfly's wings (both halves on one canvas, mirrored): rounded fore and hind wings, dark edges and spots.
function butterflyTexture() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64;
  const g = cv.getContext('2d');
  for (const s of [-1, 1]) {
    g.save(); g.translate(64, 32); g.scale(s, 1);
    g.fillStyle = '#222'; g.beginPath(); g.ellipse(30, -12, 32, 20, -0.3, 0, 6.3); g.ellipse(24, 14, 22, 16, 0.4, 0, 6.3); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(28, -11, 26, 15, -0.3, 0, 6.3); g.ellipse(22, 13, 17, 12, 0.4, 0, 6.3); g.fill();
    g.fillStyle = '#333'; for (const [x, y] of [[44, -16], [36, -4], [26, 18]]) { g.beginPath(); g.arc(x, y, 3, 0, 6.3); g.fill(); }
    g.restore();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// The flap, in the shader: rate (flaps a second), how far, and a glide (birds hold their wings out now and then).
function flapMaterial(base, { rate, amp, glide = 0 }, time) {
  base.onBeforeCompile = (sh) => {
    sh.uniforms.uLifeT = time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uLifeT;\nattribute float aPhase;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float w = abs(position.x), s = sign(position.x), ph = uLifeT * ${rate.toFixed(2)} + aPhase;
  float flap = sin(ph * 6.2832);
  ${glide ? `flap = mix(flap, 0.15, smoothstep(0.3, 0.6, sin(uLifeT * 0.7 + aPhase * 3.0)) * ${glide.toFixed(2)});` : ''}
  float a = flap * ${amp.toFixed(2)} + 0.2;
  transformed.x = s * w * cos(a); transformed.y = position.y + w * sin(a);
}`);
  };
  base.customProgramCacheKey = () => `life-flap-${rate}-${amp}-${glide}`;
  return base;
}

export function createJungleLife({ scene, forest, floorAt, quality = 'high' }) {
  const N = COUNTS[quality] ?? COUNTS.high, r = seeded(2468), time = { value: 0 };
  const root = new THREE.Group(); root.name = 'jungle_life'; root.visible = false;
  scene.add(root);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), E = new THREE.Euler();
  const col = new THREE.Color();

  // ---- falling leaves (in a box round the camera; back to the top when they reach the ground) ----
  const leaves = Array.from({ length: N.leaves }, () => ({ p: new THREE.Vector3(0, -1e4, 0), g: 0, v: 0.5 + r() * 0.6, s: r() * 100, size: 0.35 + r() * 0.35 }));
  const leafMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ map: jungleLeafTexture(), alphaTest: 0.5, side: THREE.DoubleSide }), N.leaves);
  const tones = [0x6a7a2a, 0x8a8a34, 0x7a5a26, 0x9aa040, 0x5a6a26];
  leaves.forEach((_, i) => leafMesh.setColorAt(i, col.set(tones[i % tones.length])));
  leafMesh.frustumCulled = false; leafMesh.name = 'life_leaves';
  root.add(leafMesh);

  // ---- pollen in the warm air ----
  const motePos = new Float32Array(N.motes * 3), moteSeed = Float32Array.from({ length: N.motes }, () => r() * 100);
  for (let i = 0; i < N.motes; i++) motePos[i * 3 + 1] = -1e4;
  const moteGeo = new THREE.BufferGeometry(); moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3).setUsage(THREE.DynamicDrawUsage));
  const dot = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d'), grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, 'rgba(255,250,210,1)'); grd.addColorStop(0.4, 'rgba(255,240,170,0.5)'); grd.addColorStop(1, 'rgba(255,240,170,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  })();
  const moteMat = new THREE.PointsMaterial({ map: dot, size: 4, sizeAttenuation: false, color: 0xfff0b0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const motes = new THREE.Points(moteGeo, moteMat); motes.frustumCulled = false; motes.name = 'life_pollen';
  root.add(motes);

  // ---- butterflies and birds ----
  const flock = (n, geo, mat, name) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(Float32Array.from({ length: Math.max(1, n) }, () => r() * 10), 1));
    m.count = n; m.frustumCulled = false; m.name = name;
    root.add(m);
    return m;
  };
  const flyMesh = flock(N.flies, wingGeometry(0.11, 0.16, 1.2), flapMaterial(new THREE.MeshLambertMaterial({ map: butterflyTexture(), alphaTest: 0.5, side: THREE.DoubleSide }), { rate: 7, amp: 0.9 }, time), 'life_butterflies');
  const flyTones = [0xff8a2a, 0xffd84a, 0xff9a3a, 0x4ab8ff, 0xfff0a0];
  const flies = Array.from({ length: N.flies }, (_, i) => { flyMesh.setColorAt(i, col.set(flyTones[i % flyTones.length])); return { at: null, s: r() * 100, sp: 0.6 + r() * 0.5 }; });
  const birdMesh = flock(N.birds, wingGeometry(0.42, 0.22, 0.5), flapMaterial(new THREE.MeshLambertMaterial({ color: 0x26301e, side: THREE.DoubleSide }), { rate: 5, amp: 0.7, glide: 1 }, time), 'life_birds');
  const birds = Array.from({ length: N.birds }, () => ({ p: null, dir: new THREE.Vector3(), sp: 0, s: r() * 100 }));

  let shown = 0;
  const near = (c, a, b) => { const ang = r() * 6.283, d = a + r() * (b - a); return [c.x + Math.cos(ang) * d, c.z + Math.sin(ang) * d]; };

  return {
    root,
    // (inRoom: the room's air is on, so the camera isn't up in the sky)
    update(dt, camera, inRoom = true) {
      time.value += dt;
      const c = camera.position, want = inRoom ? forest.presence(c) : 0;
      shown += (want - shown) * Math.min(1, dt * 1.5);
      root.visible = shown > 0.02;
      if (!root.visible) return;
      const t = time.value, live = shown > 0.3; // (new ones only appear while well in among the trees)

      // leaves
      leaves.forEach((L, i) => {
        if (L.p.y < L.g + 0.05 || Math.abs(L.p.x - c.x) > 16 || Math.abs(L.p.z - c.z) > 16 || L.p.y > c.y + 22) {
          if (!live) { L.p.y = -1e4; } else { const [x, z] = near(c, 1, 15); L.g = floorAt(x, z); L.p.set(x, c.y + 4 + r() * 14, z); } // (where it lands: found once)
        }
        if (L.p.y > -1e3) {
          L.p.y -= L.v * dt;
          L.p.x += Math.sin(t * 1.3 + L.s) * 0.6 * dt + 0.15 * dt; L.p.z += Math.cos(t * 1.1 + L.s * 1.3) * 0.6 * dt;
        }
        Q.setFromEuler(E.set(Math.sin(t * 2.1 + L.s) * 1.2, t * 0.9 + L.s, Math.cos(t * 1.7 + L.s) * 0.9));
        leafMesh.setMatrixAt(i, M.compose(L.p, Q, S.set(L.size * 0.55, L.size, 1)));
      });
      leafMesh.instanceMatrix.needsUpdate = true;

      // pollen (drifting; wrapped round the camera)
      for (let i = 0; i < N.motes; i++) {
        const s = moteSeed[i], k = i * 3;
        if (motePos[k + 1] < -1e3) { motePos[k] = c.x + (r() - 0.5) * 24; motePos[k + 1] = c.y - 2 + r() * 7; motePos[k + 2] = c.z + (r() - 0.5) * 24; }
        motePos[k] += (0.2 + Math.sin(t * 0.3 + s) * 0.15) * dt; motePos[k + 1] += Math.sin(t * 0.6 + s * 1.7) * 0.1 * dt; motePos[k + 2] += Math.cos(t * 0.4 + s) * 0.12 * dt;
        for (const a of [0, 2]) { const d = motePos[k + a] - c.getComponent(a); if (d > 12) motePos[k + a] -= 24; else if (d < -12) motePos[k + a] += 24; }
        const dy = motePos[k + 1] - c.y; if (dy < -2.5 || dy > 5) motePos[k + 1] = c.y - 2 + ((s * 7.3 + t * 0.1) % 1) * 7;
      }
      moteGeo.attributes.position.needsUpdate = true;
      moteMat.opacity = 0.55 * shown;

      // butterflies: each wanders round a spot low over the plants, a new spot when the camera leaves it behind
      flies.forEach((F, i) => {
        if (!F.at || Math.hypot(F.at.x - c.x, F.at.z - c.z) > 18) {
          if (!live) { F.at = null; flyMesh.setMatrixAt(i, M.makeScale(0, 0, 0)); return; }
          const [x, z] = near(c, 2.5, 12); F.at = new THREE.Vector3(x, floorAt(x, z) + 0.6 + r() * 1.4, z);
        }
        const u = t * F.sp + F.s;
        P.set(F.at.x + Math.sin(u * 0.9) * 1.6 + Math.sin(u * 2.3) * 0.4, F.at.y + Math.sin(u * 1.7) * 0.35 + Math.abs(Math.sin(u * 5.1)) * 0.15, F.at.z + Math.cos(u * 0.7) * 1.6);
        const hx = Math.cos(u * 0.9) * 0.9 * 1.6, hz = -Math.sin(u * 0.7) * 0.7 * 1.6; // (heading: along its path)
        Q.setFromEuler(E.set(-0.3, Math.atan2(hx, hz), 0));
        flyMesh.setMatrixAt(i, M.compose(P, Q, S.setScalar(1.6)));
      });
      if (N.flies) flyMesh.instanceMatrix.needsUpdate = true;

      // birds: across the canopy in a gentle curve, then another from the edge
      birds.forEach((B, i) => {
        if (!B.p || Math.hypot(B.p.x - c.x, B.p.z - c.z) > 45) {
          if (!live) { B.p = null; birdMesh.setMatrixAt(i, M.makeScale(0, 0, 0)); return; }
          const [x, z] = near(c, 25, 38), a = Math.atan2(c.z - z, c.x - x) + (r() - 0.5) * 1.2;
          B.p = new THREE.Vector3(x, c.y + 9 + r() * 9, z); B.dir.set(Math.cos(a), 0, Math.sin(a)); B.sp = 6 + r() * 4;
        }
        B.dir.applyAxisAngle(THREE.Object3D.DEFAULT_UP, Math.sin(t * 0.5 + B.s) * 0.25 * dt);
        B.p.addScaledVector(B.dir, B.sp * dt); B.p.y += Math.sin(t * 1.3 + B.s) * 0.6 * dt;
        Q.setFromEuler(E.set(0, Math.atan2(B.dir.x, B.dir.z), Math.sin(t * 0.5 + B.s) * 0.3));
        birdMesh.setMatrixAt(i, M.compose(B.p, Q, S.setScalar(1.4)));
      });
      if (N.birds) birdMesh.instanceMatrix.needsUpdate = true;
    },
  };
}
