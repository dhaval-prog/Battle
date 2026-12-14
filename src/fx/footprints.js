// Footprints: walk through something that sticks to the boots (the dust and bits a blast threw about, a scorch
// mark, the Red Smoke's red residue on the floor) and the next few steps leave faint prints of it, each fainter
// than the last, every print fading away after FOOTPRINTS.life seconds.
//   const fp = new Footprints(scene); fp.step(at, yaw, foot, dirt); fp.update(dt)
// dirt: what's underfoot this step ('dust', 'scorch', 'red') or null.
import * as THREE from 'three';

export const FOOTPRINTS = {
  life: 6, // s a print lasts (the last third fading)
  steps: 8, // prints the boots carry after stepping out of it
  max: 64, // prints at once (the oldest go first)
  size: [0.13, 0.27], // m: a print's width and length
  color: { dust: [0.62, 0.55, 0.45], scorch: [0.07, 0.05, 0.04], red: [0.62, 0.06, 0.07] },
  alpha: { dust: 0.55, scorch: 0.6, red: 0.6 },
};

// A boot's sole: the ball of the foot and the heel, with the tread across them (white: tinted per print).
function soleTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.beginPath(); x.ellipse(32, 42, 21, 36, 0, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.ellipse(32, 103, 16, 21, 0, 0, Math.PI * 2); x.fill();
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 7; i++) x.fillRect(6, 14 + i * 9, 52, 3);
  for (let i = 0; i < 3; i++) x.fillRect(12, 92 + i * 9, 40, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const VERT = `
attribute float aBorn; attribute float aAlpha; attribute vec3 aColor;
varying vec2 vUv; varying float vA; varying vec3 vC;
uniform float uTime, uLife;
void main() {
  vUv = uv; vC = aColor;
  float age = uTime - aBorn;
  vA = aAlpha * (1.0 - smoothstep(uLife * 0.6, uLife, age)) * smoothstep(0.0, 0.08, age);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const FRAG = `
uniform sampler2D uMap;
varying vec2 vUv; varying float vA; varying vec3 vC;
void main() { float a = texture2D(uMap, vUv).a * vA; if (a < 0.01) discard; gl_FragColor = vec4(vC, a); }`;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
const _rx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

export class Footprints {
  constructor(scene) {
    const N = FOOTPRINTS.max, geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('aBorn', new THREE.InstancedBufferAttribute(new Float32Array(N).fill(-1e9), 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.uniforms = { uTime: { value: 0 }, uLife: { value: FOOTPRINTS.life }, uMap: { value: soleTexture() } };
    const mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.mesh = new THREE.InstancedMesh(geo, mat, N);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.userData.ghost = true;
    this.mesh.name = 'footprints';
    scene.add(this.mesh);
    this.next = 0;
    this.time = 0;
    this.stain = null; // { kind, left }
  }

  // A foot came down at `at` (on the floor), the body going towards yaw; foot 0 left, 1 right.
  step(at, yaw, foot, dirt) {
    if (dirt) this.stain = { kind: dirt, left: FOOTPRINTS.steps };
    const S = this.stain;
    if (!S || S.left <= 0) return;
    const k = dirt ? 1 : S.left / FOOTPRINTS.steps; // (fainter with each step out of it)
    S.left -= dirt ? 0 : 1;
    this.print(at, yaw, foot, S.kind, k);
  }

  print(at, yaw, foot, kind, strength = 1) {
    const i = this.next, [w, l] = FOOTPRINTS.size;
    this.next = (i + 1) % FOOTPRINTS.max;
    _q.setFromAxisAngle(Y, yaw + (foot ? -0.08 : 0.08)).multiply(_rx);
    _s.set(foot ? -w : w, l, 1); // (the right foot mirrored)
    this.mesh.setMatrixAt(i, _m.compose(_p.copy(at).setY(at.y + 0.012), _q, _s));
    const g = this.mesh.geometry.attributes, c = FOOTPRINTS.color[kind] ?? FOOTPRINTS.color.dust;
    g.aBorn.setX(i, this.time);
    g.aAlpha.setX(i, (FOOTPRINTS.alpha[kind] ?? 0.5) * strength);
    g.aColor.setXYZ(i, c[0], c[1], c[2]);
    g.aBorn.needsUpdate = g.aAlpha.needsUpdate = g.aColor.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
  }

  update(dt) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
  }

  clear() {
    this.stain = null; this.mesh.count = 0; this.next = 0;
    this.mesh.geometry.attributes.aBorn.array.fill(-1e9);
    this.mesh.geometry.attributes.aBorn.needsUpdate = true;
  }
}
