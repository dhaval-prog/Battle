// The muzzle flash's light seen in the air: a short, faint cone of light out of the barrel for a split second
// with each shot, the way a flash lights up smoke and dust hanging in front of the gun: hardly there in clear
// air, brighter the more smoke and dust there is round the muzzle (`haze`, 0..1: fx/../weapons/gunfx.js counts
// the smoke near it). A few cones, reused; added on top (only ever brightens).
import * as THREE from 'three';

export const MUZZLE_BEAM = { max: 8, life: 0.055, len: [1.1, 2.2], radius: 0.22, strength: [0.1, 0.45], color: [1, 0.78, 0.45] };

const VERT = /* glsl */ `
varying float vT;
varying vec3 vN;
varying vec3 vW;
void main() {
  vT = position.z; // (0 at the muzzle, 1 at the far end)
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */ `
uniform float uA;
uniform vec3 uC;
varying float vT;
varying vec3 vN;
varying vec3 vW;
void main() {
  float side = abs(dot(vN, normalize(vW - cameraPosition)));
  float a = uA * pow(1.0 - vT, 1.6) * smoothstep(0.0, 0.08, vT) * side * side;
  gl_FragColor = vec4(uC * a, 1.0);
}`;

export class MuzzleBeams {
  constructor(scene) {
    // An open cone along +z from its tip (0) to 1, its far end MUZZLE_BEAM.radius wide (scaled by the length).
    const g = new THREE.CylinderGeometry(1, 0.02, 1, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.list = [];
    for (let i = 0; i < MUZZLE_BEAM.max; i++) {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uA: { value: 0 }, uC: { value: new THREE.Vector3(...MUZZLE_BEAM.color) } },
      }));
      m.visible = false; m.frustumCulled = false; m.renderOrder = 4; m.userData.noAO = true; m.raycast = () => {};
      scene.add(m);
      this.list.push({ m, t: 0 });
    }
    this.next = 0;
  }
  // at: the muzzle (world), dir: the barrel's way (unit), haze 0..1, k: how much of it (less aiming down the sight).
  flash(at, dir, haze = 0, k = 1) {
    const B = MUZZLE_BEAM, b = this.list[this.next++ % B.max], len = B.len[0] + (B.len[1] - B.len[0]) * haze;
    b.m.position.copy(at); b.m.lookAt(_v.copy(at).add(dir));
    const r = B.radius * len * (0.85 + Math.random() * 0.3); b.m.scale.set(r, r, len);
    b.a = (B.strength[0] + (B.strength[1] - B.strength[0]) * haze) * k; b.t = B.life; b.m.visible = true;
    b.m.material.uniforms.uA.value = b.a;
  }
  update(dt) {
    for (const b of this.list) {
      if (!b.m.visible) continue;
      b.t -= dt;
      if (b.t <= 0) { b.m.visible = false; continue; }
      b.m.material.uniforms.uA.value = b.a * (b.t / MUZZLE_BEAM.life);
    }
  }
}
const _v = new THREE.Vector3();
