// Sunlight coming in through the windows and doors on the sunny sides of the buildings (world/town.js openings):
// a soft shaft of light from each opening down to the floor along the sun's line (SUN.dir), brightest where it
// comes in and fading towards the floor, soft at its edges (fainter where you see it side-on), gone as the camera
// walks into it; and dust drifting slowly in it, lit warm. All the shafts in one draw, all the dust in another;
// seen only. buildShafts(scene, openings, { dust }) once the town's in; shafts.update(dt, renderer) each frame.
import * as THREE from 'three';
import { SUN } from './sunLit.js';

export const SHAFTS = { strength: 0.16, color: [1, 0.86, 0.62], near: [0.6, 2.2], far: [45, 80], minFace: 0.15, dust: 14, dustSize: [0.012, 0.03], dustOpacity: 0.5 };

const VERT = /* glsl */ `
attribute float t;
varying float vT;
varying vec3 vW;
varying vec3 vN;
void main() {
  vT = t; vN = normal;
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */ `
uniform float uS;
uniform vec3 uC;
uniform vec2 uNear, uFar;
varying float vT;
varying vec3 vW;
varying vec3 vN;
void main() {
  vec3 v = vW - cameraPosition; float d = length(v);
  float side = abs(dot(normalize(vN), v / d)); // (side-on: thin and faint, so its edges are soft)
  float a = uS * (1.0 - vT) * (1.0 - vT * 0.4) * smoothstep(0.0, 0.12, vT + 0.02) * side;
  a *= smoothstep(uNear.x, uNear.y, d) * (1.0 - smoothstep(uFar.x, uFar.y, d));
  gl_FragColor = vec4(uC * a, 1.0);
}`;

// openings: { face: 'n'|'s'|'e'|'w', u0, u1 (along the face), y0, y1, floor (local y), out (the face's outside
// x or z, local), x, y, z (the building's place) }.
export function buildShafts(scene, openings, { dust = true } = {}) {
  const L = new THREE.Vector3(SUN.dir.x, SUN.dir.y, SUN.dir.z).normalize().negate(); // (the way the light goes)
  if (L.y > -0.05) return null;
  const NRM = { n: [0, 0, -1], s: [0, 0, 1], w: [-1, 0, 0], e: [1, 0, 0] };
  const pos = [], tv = [], dpos = [], dsz = [], dseed = [], S = SHAFTS;
  const corner = (o, u, y) => (o.face === 'n' || o.face === 's' ? new THREE.Vector3(o.x + u, o.y + y, o.z + o.out) : new THREE.Vector3(o.x + o.out, o.y + y, o.z + u));
  for (const o of openings) {
    const n = NRM[o.face];
    if (-(n[0] * L.x + n[2] * L.z) < S.minFace) continue; // (the sun isn't coming in this side)
    const floorY = o.y + o.floor, ends = (p) => p.clone().addScaledVector(L, (p.y - floorY) / -L.y);
    const c = [corner(o, o.u0, o.y0), corner(o, o.u1, o.y0), corner(o, o.u1, o.y1), corner(o, o.u0, o.y1)], e = c.map(ends);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, q = [c[i], c[j], e[j], e[i]];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k].x, q[k].y, q[k].z); tv.push(k >= 2 ? 1 : 0); }
    }
    if (dust) for (let k = 0; k < S.dust; k++) { // (somewhere in the shaft: across the opening, then along the light)
      const a = Math.random(), b = Math.random(), f = Math.pow(Math.random(), 1.3) * 0.9;
      const p = c[0].clone().lerp(c[1], a), top = c[3].clone().lerp(c[2], a); p.lerp(top, b);
      p.addScaledVector(L, f * (p.y - floorY) / -L.y);
      dpos.push(p.x, p.y, p.z); dsz.push(S.dustSize[0] + Math.random() * (S.dustSize[1] - S.dustSize[0])); dseed.push(Math.random());
    }
  }
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('t', new THREE.Float32BufferAttribute(tv, 1));
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uS: { value: S.strength }, uC: { value: new THREE.Vector3(...S.color) }, uNear: { value: new THREE.Vector2(...S.near) }, uFar: { value: new THREE.Vector2(...S.far) } },
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.name = 'sun shafts'; mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.userData.noAO = true; mesh.raycast = () => {};
  scene.add(mesh);
  let points = null, dustM = null;
  if (dpos.length) {
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(dpos, 3)); dg.setAttribute('sz', new THREE.Float32BufferAttribute(dsz, 1)); dg.setAttribute('seed', new THREE.Float32BufferAttribute(dseed, 1));
    dustM = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uPx: { value: 900 } },
      vertexShader: /* glsl */ `attribute float sz; attribute float seed; uniform float uT, uPx; varying float vA;
        void main(){ float s = seed * 6.283;
          vec3 p = position + vec3(sin(uT * 0.23 + s * 3.0), sin(uT * 0.15 + s * 5.0) * 1.2, cos(uT * 0.19 + s * 7.0)) * 0.12;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); vA = smoothstep(0.4, 1.5, -mv.z) * (1.0 - smoothstep(25.0, 40.0, -mv.z)) * (0.55 + 0.45 * sin(uT * 1.3 + s * 11.0));
          gl_PointSize = sz * uPx / max(0.5, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `varying float vA; void main(){ float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * vA; gl_FragColor = vec4(vec3(1.0, 0.9, 0.72) * a * ${SHAFTS.dustOpacity.toFixed(3)}, 1.0); }`,
    });
    points = new THREE.Points(dg, dustM); points.name = 'shaft dust'; points.frustumCulled = false; points.renderOrder = 5; points.raycast = () => {};
    scene.add(points);
  }
  let t = 0;
  return {
    mesh, points,
    update(dt, renderer) {
      if (!dustM) return;
      t += dt; dustM.uniforms.uT.value = t;
      if (renderer) { const pr = renderer.getPixelRatio(); dustM.uniforms.uPx.value = 900 * pr * (renderer.domElement.height / pr) / 720; }
    },
  };
}
