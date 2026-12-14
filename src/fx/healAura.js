// The glow round a character while a med inject goes in: the upper body's outline (head, shoulders,
// upper arms, fading out down the chest) lit in the medicine's green, like cold flames licking up off the
// shoulders and head, and green drops floating up round it.
// The glow is a shell: each of the body's skinned meshes drawn again, pushed out a little along its
// normals, bright only at its edges (where the surface turns away from the view) and broken into
// tongues that run upwards, added onto what's behind it. aura.set(k): 0 off .. 1 full; aura.update(dt).
import * as THREE from 'three';
import { useDualQuatSkinning } from '../player/dqskin.js';

export const AURA = {
  color: new THREE.Color(0x14d982), // the medicine's green
  push: 0.045, // m the shell stands off the body
  flame: 0.05, // m more at the tongues' tips
  rise: 0.15, // m the tongues stretch upwards off the tops of the shoulders and head
  reach: [0.45, 0.95], // the glow is full within reach[0] x (neck to hips) of the neck, gone past reach[1]
  flare: 0.9, // the pulse as the medicine goes in: this much more glow, dying away over ~flareTime s
  flareTime: 0.45,
  ring: { time: 0.85, radius: 0.48, height: 0.22 }, // the ring rising from the feet to the chest (m, s)
  sparks: 40, // at most at once
  sparkRate: 40, // a second, at full glow
};

function auraMaterial(unit) {
  const m = new THREE.MeshBasicMaterial({ color: AURA.color, transparent: true, depthWrite: false, toneMapped: false }); // (not added on: a bright room would wash it out to white)
  const u = { uT: { value: 0 }, uK: { value: 0 }, uF: { value: 0 }, uPush: { value: AURA.push * unit }, uFlame: { value: AURA.flame * unit }, uRise: { value: AURA.rise }, uNeck: { value: new THREE.Vector3() }, uReach: { value: new THREE.Vector2(0.25, 0.5) } };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    const noise = `
float aHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float aNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(aHash(i), aHash(i + vec2(1, 0)), f.x), mix(aHash(i + vec2(0, 1)), aHash(i + vec2(1, 1)), f.x), f.y); }
uniform float uT; uniform float uK; uniform float uF; uniform float uPush; uniform float uFlame; uniform float uRise;
uniform vec3 uNeck; uniform vec2 uReach;
varying vec3 vAN; varying vec3 vAV; varying vec3 vAW; varying float vUp;
float aMask(vec3 w) { return 1.0 - smoothstep(uReach.x, uReach.y, distance(w, uNeck)); }`;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${noise}`)
      .replace('#include <project_vertex>', `
	{
		vec3 aw = (modelMatrix * vec4(transformed, 1.0)).xyz;
		// tongues: noise across the body, running upwards over time; taller at the shoulders and head
		float tongue = aNoise(vec2(atan(aw.x, aw.z) * 3.0 + aw.x * 4.0, aw.y * 5.0 - uT * 3.5));
		float mask = aMask(aw);
		vec3 wn = normalize(mat3(modelMatrix) * objectNormal);
		vUp = max(wn.y, 0.0);
		transformed += normalize(objectNormal) * (uPush + uFlame * tongue * tongue * (1.0 + uF)) * uK * mask;
		// tongues stretching up off the tops (shoulders, head): straight up in the world
		float lift = uRise * (1.0 + uF) * pow(tongue, 3.0) * smoothstep(-0.1, 0.6, wn.y) * uK * mask;
		transformed += inverse(mat3(modelMatrix)) * vec3(0.0, lift, 0.0);
	}
	#include <project_vertex>
	vAN = normalize(normalMatrix * objectNormal);
	vAV = -mvPosition.xyz;
	vAW = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${noise}`)
      .replace('#include <opaque_fragment>', `
	float rim = 1.0 - abs(dot(normalize(vAN), normalize(vAV)));
	float lick = aNoise(vec2(vAW.x * 9.0 + vAW.z * 9.0, vAW.y * 7.0 - uT * 4.0));
	float edge = smoothstep(0.15, 0.75, rim) * (0.65 + 0.9 * lick) * (0.8 + 0.6 * vUp) + vUp * smoothstep(0.3, 0.9, rim) * 0.4 * lick; // (more along the tops)
	float inner = 0.06 * (0.5 + 0.5 * sin(uT * 9.0)); // a faint wash over the body, pulsing
	diffuseColor.a = clamp(edge * (1.0 + 0.5 * uF) + inner + 0.12 * uF, 0.0, 0.95) * uK * aMask(vAW);
	diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 1.0, 0.88), clamp(smoothstep(0.7, 1.2, edge) * 0.75 + 0.45 * uF, 0.0, 1.0)); // hot (and in the pulse), paler at the tongues' cores
	#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'healAura3';
  useDualQuatSkinning(m);
  return m;
}

// A small soft green dot (the sparks), drawn once.
let sparkTex = null;
function sparkTexture() {
  if (sparkTex) return sparkTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  // a drop, point up: a crisp pale-centred drop in a soft green glow
  x.beginPath(); x.moveTo(16, 3); x.bezierCurveTo(19, 10, 24, 15, 24, 21); x.arc(16, 21, 8, 0, Math.PI); x.bezierCurveTo(8, 15, 13, 10, 16, 3); x.closePath();
  x.shadowColor = 'rgba(40,230,140,1)'; x.shadowBlur = 6;
  const g = x.createLinearGradient(0, 4, 0, 29);
  g.addColorStop(0, 'rgba(120,255,190,1)'); g.addColorStop(1, 'rgba(225,255,240,1)');
  x.fillStyle = g; x.fill();
  sparkTex = new THREE.CanvasTexture(c);
  return sparkTex;
}

// character: player/character.js (its model and bones). Returns { set(k), update(dt) }.
export function createHealAura(character) {
  const model = character.model, shells = [];
  const list = [];
  model.traverse((o) => { if (o.isSkinnedMesh && !o.userData.outline && o.name !== 'silhouette' && [].concat(o.material).every((m) => m.side !== THREE.BackSide && !m.transparent)) list.push(o); });
  const _s = new THREE.Vector3();
  for (const o of list) {
    const unit = 1 / Math.max(1e-6, o.getWorldScale(_s).x); // (metres to the mesh's own units)
    const mat = auraMaterial(unit);
    const s = new THREE.SkinnedMesh(o.geometry, mat);
    s.bind(o.skeleton, o.bindMatrix);
    s.frustumCulled = false; s.castShadow = s.receiveShadow = false;
    s.raycast = () => {};
    s.userData.outline = true; // (left alone by the cartoon look, and not hit by shots)
    s.renderOrder = 5;
    s.visible = false;
    o.add(s);
    shells.push(s);
  }
  // Sparks: points rising from round the body, drifting and fading.
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(AURA.sparks * 3), alpha = new Float32Array(AURA.sparks);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  const pm = new THREE.ShaderMaterial({
    uniforms: { map: { value: sparkTexture() }, size: { value: 0.085 } },
    vertexShader: 'attribute float alpha; varying float vA; uniform float size; void main() { vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = size * projectionMatrix[1][1] * 400.0 / max(-mv.z, 0.1); }',
    fragmentShader: 'uniform sampler2D map; varying float vA; void main() { vec4 c = texture2D(map, gl_PointCoord); gl_FragColor = vec4(mix(vec3(0.05, 0.8, 0.45), c.rgb, 0.5), c.a * vA); }',
    transparent: true, depthWrite: false,
  });
  const points = new THREE.Points(geo, pm);
  points.frustumCulled = false;
  points.visible = false;
  points.renderOrder = 6;
  const sparks = Array.from({ length: AURA.sparks }, () => ({ live: false, p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, life: 1 }));
  let k = 0, t = 0, spawn = 0, scene = null, flare = 0, ringT = -1;
  // The ring: an open band round the body, soft at its top and bottom edges, rising from the feet to the chest.
  const ringMat = new THREE.ShaderMaterial({
    uniforms: { uA: { value: 0 }, uC: { value: AURA.color } },
    vertexShader: 'varying float vV; void main() { vV = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uA; uniform vec3 uC; varying float vV; void main() { float e = 1.0 - abs(vV * 2.0 - 1.0); float a = e * (0.35 + 0.65 * e * e); gl_FragColor = vec4(mix(uC, vec3(0.85, 1.0, 0.92), e * e * e * 0.7), a * uA); }',
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 40, 1, true), ringMat);
  ring.frustumCulled = false; ring.visible = false; ring.renderOrder = 6;
  const chestBone = character.bones.Spine2, _r = new THREE.Vector3();
  const bones = ['Spine2', 'Neck', 'Head', 'RightShoulder', 'LeftArm', 'RightArm'].map((n) => character.bones[n]).filter(Boolean);
  const neckBone = character.bones.Neck ?? character.bones.Spine2, hipBone = character.bones.Hips;
  const neck = new THREE.Vector3(), reach = new THREE.Vector2(0.25, 0.5), _h = new THREE.Vector3();

  return {
    get level() { return k; },
    set(v) { k = v; },
    // The medicine going in: the glow flares and settles, and the ring starts up from the feet.
    pulse() { flare = 1; ringT = 0; },
    update(dt) {
      t += dt;
      const on = k > 0.005;
      // Where the glow reaches: round the neck, by the body's size (so it fits every character and pose).
      if (on && neckBone) {
        neckBone.getWorldPosition(neck);
        const L = hipBone ? Math.max(0.3, neck.distanceTo(hipBone.getWorldPosition(_h))) : 0.55;
        reach.set(AURA.reach[0] * L, AURA.reach[1] * L);
      }
      flare = Math.max(0, flare - dt / AURA.flareTime);
      const f = AURA.flare * flare * flare * (3 - 2 * flare); // (eased: a quick flash, settling smoothly)
      for (const s of shells) {
        s.visible = on;
        const u = s.material.userData.u;
        u.uT.value = t; u.uK.value = k; u.uF.value = f;
        u.uNeck.value.copy(neck); u.uReach.value.copy(reach);
      }
      // Sparks: born at a bone of the upper body, a little out from it, rising.
      if (!scene) { let top = model; while (top.parent) top = top.parent; if (top.isScene) { scene = top; scene.add(points); scene.add(ring); } }
      // The ring: feet to chest, easing out, slightly narrowing, fading in fast and out at the top.
      if (ringT >= 0) {
        ringT += dt / AURA.ring.time;
        if (ringT >= 1 || !character.root) { ringT = -1; ring.visible = false; }
        else {
          const R = AURA.ring, e = 1 - (1 - ringT) ** 2;
          const foot = character.root.position.y, top = chestBone ? chestBone.getWorldPosition(_r).y : foot + 1.3;
          const c = chestBone ? _r : character.root.getWorldPosition(_r);
          ring.position.set(c.x, foot + (top - foot) * e, c.z);
          ring.scale.set(R.radius * (1 - 0.25 * e), R.height, R.radius * (1 - 0.25 * e));
          ringMat.uniforms.uA.value = Math.min(1, ringT * 8) * (1 - ringT) ** 1.2;
          ring.visible = character.root.visible !== false;
        }
      }
      if (on && bones.length) {
        spawn += dt * AURA.sparkRate * k * (1 + 0.8 * f); // (more in the pulse)
        while (spawn >= 1) {
          spawn -= 1;
          const s = sparks.find((x) => !x.live);
          if (!s) break;
          const b = bones[Math.floor(Math.random() * bones.length)];
          b.getWorldPosition(s.p);
          const a = Math.random() * Math.PI * 2, r = 0.2 + Math.random() * 0.25;
          s.p.x += Math.cos(a) * r; s.p.z += Math.sin(a) * r; s.p.y += (Math.random() - 0.2) * 0.3;
          s.v.set(Math.cos(a) * 0.08, 0.25 + Math.random() * 0.35, Math.sin(a) * 0.08); // floating up, slowly
          s.t = 0; s.life = 0.8 + Math.random() * 0.8; s.live = true;
        }
      }
      let any = false;
      for (let i = 0; i < sparks.length; i++) {
        const s = sparks[i];
        if (s.live) {
          s.t += dt;
          if (s.t >= s.life) s.live = false;
          s.p.addScaledVector(s.v, dt);
          s.v.multiplyScalar(Math.exp(-dt * 0.8));
        }
        pos[i * 3] = s.p.x; pos[i * 3 + 1] = s.p.y; pos[i * 3 + 2] = s.p.z;
        const f = s.live ? s.t / s.life : 1;
        alpha[i] = s.live ? Math.min(1, f * 6) * (1 - f) : 0;
        any ||= s.live;
      }
      geo.attributes.position.needsUpdate = geo.attributes.alpha.needsUpdate = true;
      points.visible = any && character.root?.visible !== false;
    },
    dispose() { ring.removeFromParent(); points.removeFromParent(); for (const s of shells) s.removeFromParent(); },
  };
}
