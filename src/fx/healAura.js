// The glow round a character while a med inject goes in: its outline lit in the medicine's green, like
// cold flames licking up round the edges, and green sparks drifting up off it.
// The glow is a shell: each of the body's skinned meshes drawn again, pushed out a little along its
// normals, bright only at its edges (where the surface turns away from the view) and broken into
// tongues that run upwards, added onto what's behind it. aura.set(k): 0 off .. 1 full; aura.update(dt).
import * as THREE from 'three';
import { useDualQuatSkinning } from '../player/dqskin.js';

export const AURA = {
  color: new THREE.Color(0x14d982), // the medicine's green
  push: 0.035, // m the shell stands off the body
  flame: 0.04, // m more at the tongues' tips
  sparks: 40, // at most at once
  sparkRate: 60, // a second, at full glow
};

function auraMaterial(unit) {
  const m = new THREE.MeshBasicMaterial({ color: AURA.color, transparent: true, depthWrite: false, toneMapped: false }); // (not added on: a bright room would wash it out to white)
  const u = { uT: { value: 0 }, uK: { value: 0 }, uPush: { value: AURA.push * unit }, uFlame: { value: AURA.flame * unit } };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    const noise = `
float aHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float aNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(aHash(i), aHash(i + vec2(1, 0)), f.x), mix(aHash(i + vec2(0, 1)), aHash(i + vec2(1, 1)), f.x), f.y); }
uniform float uT; uniform float uK; uniform float uPush; uniform float uFlame;
varying vec3 vAN; varying vec3 vAV; varying vec3 vAW;`;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${noise}`)
      .replace('#include <project_vertex>', `
	{
		vec3 aw = (modelMatrix * vec4(transformed, 1.0)).xyz;
		// tongues: noise across the body, running upwards over time; taller at the shoulders and head
		float tongue = aNoise(vec2(atan(aw.x, aw.z) * 3.0 + aw.x * 4.0, aw.y * 5.0 - uT * 3.5));
		transformed += normalize(objectNormal) * (uPush + uFlame * tongue * tongue) * uK;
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
	float edge = smoothstep(0.2, 0.85, rim) * (0.6 + 0.9 * lick);
	float inner = 0.06 * (0.5 + 0.5 * sin(uT * 9.0)); // a faint wash over the body, pulsing
	diffuseColor.a = clamp(edge * 0.95 + inner, 0.0, 0.92) * uK;
	diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 1.0, 0.88), smoothstep(0.8, 1.3, edge) * 0.6); // hot, paler at the tongues' cores
	#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'healAura1';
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
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(220,255,235,1)'); g.addColorStop(0.3, 'rgba(40,230,140,1)'); g.addColorStop(1, 'rgba(10,200,110,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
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
    uniforms: { map: { value: sparkTexture() }, size: { value: 0.09 } },
    vertexShader: 'attribute float alpha; varying float vA; uniform float size; void main() { vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = size * projectionMatrix[1][1] * 400.0 / max(-mv.z, 0.1); }',
    fragmentShader: 'uniform sampler2D map; varying float vA; void main() { vec4 c = texture2D(map, gl_PointCoord); gl_FragColor = vec4(mix(vec3(0.05, 0.8, 0.45), c.rgb, 0.5), c.a * vA); }',
    transparent: true, depthWrite: false,
  });
  const points = new THREE.Points(geo, pm);
  points.frustumCulled = false;
  points.visible = false;
  points.renderOrder = 6;
  const sparks = Array.from({ length: AURA.sparks }, () => ({ live: false, p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, life: 1 }));
  let k = 0, t = 0, spawn = 0, scene = null;
  const bones = ['Spine2', 'Spine1', 'Head', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'Hips'].map((n) => character.bones[n]).filter(Boolean);

  return {
    get level() { return k; },
    set(v) { k = v; },
    update(dt) {
      t += dt;
      const on = k > 0.005;
      for (const s of shells) {
        s.visible = on;
        const u = s.material.userData.u;
        u.uT.value = t; u.uK.value = k;
      }
      // Sparks: born at a bone of the upper body, a little out from it, rising.
      if (!scene) { let top = model; while (top.parent) top = top.parent; if (top.isScene) { scene = top; scene.add(points); } }
      if (on && bones.length) {
        spawn += dt * AURA.sparkRate * k;
        while (spawn >= 1) {
          spawn -= 1;
          const s = sparks.find((x) => !x.live);
          if (!s) break;
          const b = bones[Math.floor(Math.random() * bones.length)];
          b.getWorldPosition(s.p);
          const a = Math.random() * Math.PI * 2, r = 0.15 + Math.random() * 0.15;
          s.p.x += Math.cos(a) * r; s.p.z += Math.sin(a) * r; s.p.y += (Math.random() - 0.3) * 0.25;
          s.v.set(Math.cos(a) * 0.15, 0.5 + Math.random() * 0.6, Math.sin(a) * 0.15);
          s.t = 0; s.life = 0.6 + Math.random() * 0.6; s.live = true;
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
    dispose() { points.removeFromParent(); for (const s of shells) s.removeFromParent(); },
  };
}
