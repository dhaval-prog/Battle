// GPU billboard particles (one draw call per system) with flipbook animation
// and soft edges where they meet the ground. Used for fire, smoke, dust,
// dirt and barrel smoke.
import * as THREE from 'three';
import { SMOKE_UNIFORMS, SMOKE_GLSL } from './sunLit.js';

const VERT = /* glsl */ `
uniform vec3 camRight;
uniform vec3 camUp;
attribute vec3 iPos;
attribute vec2 iSR;   // size, rotation
attribute vec4 iCol;  // colour + alpha
attribute float iFrame;
varying vec2 vUv;
varying vec2 vQ;
varying vec4 vCol;
varying float vFrame;
varying float vY;
varying float vDepth;
#include <fog_pars_vertex>
void main() {
  float c = cos(iSR.y), s = sin(iSR.y);
  vec2 o = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * iSR.x;
  vec3 wp = iPos + camRight * o.x + camUp * o.y;
  vY = wp.y;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vUv = uv;
  vQ = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * 2.0; // (where in the billow, turned with it: its lighting)
  vCol = iCol;
  vFrame = iFrame;
  vDepth = -mvPosition.z;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform sampler2D map;
uniform vec2 grid;
uniform float frames;
uniform float soft;
uniform float intensity;
uniform vec3 camRight;
uniform vec3 camUp;
varying vec2 vUv;
varying vec2 vQ;
varying vec4 vCol;
varying float vFrame;
varying float vY;
varying float vDepth;
#include <fog_pars_fragment>
${SMOKE_GLSL}
vec4 frameTex(float f) {
  f = clamp(f, 0.0, frames - 1.0);
  float col = mod(f, grid.x);
  float row = floor(f / grid.x);
  return texture2D(map, (vec2(col, grid.y - 1.0 - row) + vUv) / grid);
}
void main() {
  float f0 = floor(vFrame);
  vec4 t = mix(frameTex(f0), frameTex(f0 + 1.0), vFrame - f0);
  t.rgb /= max(t.a, 0.004); // flipbooks are stored premultiplied (clean edges when filtered)
  float a = t.a * vCol.a;
  a *= smoothstep(1.0, 0.8, length(vUv * 2.0 - 1.0)); // never show the tile's square edge
  a *= clamp(vY / soft, 0.0, 1.0);                    // fade out where it meets the ground
  a *= smoothstep(0.2, 1.0, vDepth);                  // and right in front of the camera
  a *= softWall(vDepth);                              // and where it meets a wall (High: fx/sunLit.js)
  float fogF = 0.0;
  vec3 fogC = vec3(0.0);
  #ifdef USE_FOG
    fogF = smoothstep(fogNear, fogFar, vFogDepth);
    fogC = fogColor;
  #endif
  #ifdef ADDITIVE
    gl_FragColor = vec4(t.rgb * vCol.rgb * intensity * a * (1.0 - fogF), 1.0);
  #else
    // Thin wisps scatter daylight: pale grey rather than dark against the sky.
    vec3 c = mix(vec3(0.62, 0.63, 0.65), t.rgb * vCol.rgb * intensity, smoothstep(0.05, 0.6, t.a));
    c = smokeLight(c, vQ, camRight, camUp); // (lit by the sun: fx/sunLit.js)
    gl_FragColor = vec4(mix(c, fogC, fogF), a);
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const tmp = new THREE.Vector3();
export const WIND = new THREE.Vector3(0.7, 0, 0.35); // m/s, slow drift for lingering smoke

export class Particles {
  // opts: map, grid [cols, rows], frames, max, additive, soft (m), intensity, renderOrder
  constructor(scene, { map, grid = [8, 8], frames = 64, max = 400, additive = false, soft = 0.4, intensity = 1, renderOrder = 2 } = {}) {
    this.max = max;
    this.additive = additive;
    this.list = [];
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = (this.geo = new THREE.InstancedBufferGeometry());
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('uv', base.getAttribute('uv'));
    const attr = (name, n) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    };
    this.aPos = attr('iPos', 3);
    this.aSR = attr('iSR', 2);
    this.aCol = attr('iCol', 4);
    this.aFrame = attr('iFrame', 1);
    geo.instanceCount = 0;
    this.uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      map: { value: null }, grid: { value: new THREE.Vector2(...grid) }, frames: { value: frames },
      soft: { value: soft }, intensity: { value: intensity },
      camRight: { value: new THREE.Vector3(1, 0, 0) }, camUp: { value: new THREE.Vector3(0, 1, 0) },
    }]);
    this.uniforms.map.value = map;
    Object.assign(this.uniforms, SMOKE_UNIFORMS); // (the sun's light on smoke, the soft edge at walls: shared, fx/sunLit.js; fire's added light isn't lit)
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, fog: true,
      defines: additive ? { ADDITIVE: '' } : {},
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    if (additive) {
      mat.blending = THREE.CustomBlending;
      mat.blendSrc = THREE.OneFactor;
      mat.blendDst = THREE.OneFactor;
    }
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    scene.add(this.mesh);
    this.frames = frames;
  }

  // o: pos, vel, life, size, size1, grow (ease power), rot, spin, drag, gravity,
  //    color [r,g,b], color1, alpha, fadeIn, fadeOut (fractions of life),
  //    frame0, frame1 (flipbook range over the life), delay, wind (0..1)
  spawn(o) {
    // (Particles.density, the graphics profile's: fewer at once on lighter profiles; the oldest go first)
    if (this.list.length >= Math.max(8, this.max * Particles.density)) this.list.shift();
    const p = {
      pos: o.pos.clone(), vel: o.vel ? o.vel.clone() : new THREE.Vector3(),
      life: o.life ?? 1, age: -(o.delay ?? 0),
      size: o.size ?? 1, size1: o.size1 ?? o.size ?? 1, grow: o.grow ?? 0.5,
      rot: o.rot ?? Math.random() * Math.PI * 2, spin: o.spin ?? 0,
      drag: o.drag ?? 0, gravity: o.gravity ?? 0,
      color: o.color ?? [1, 1, 1], color1: o.color1 ?? o.color ?? [1, 1, 1],
      alpha: o.alpha ?? 1, fadeIn: o.fadeIn ?? 0.05, fadeOut: o.fadeOut ?? 0.5,
      frame0: o.frame0 ?? 0, frame1: o.frame1 ?? this.frames - 1,
      wind: o.wind ?? 0, floor: o.floor ?? null,
    };
    this.list.push(p);
    return p;
  }

  update(dt, camera) {
    const e = camera.matrixWorld.elements;
    this.uniforms.camRight.value.set(e[0], e[1], e[2]).normalize();
    this.uniforms.camUp.value.set(e[4], e[5], e[6]).normalize();
    const live = this.list;
    for (let i = live.length - 1; i >= 0; i--) {
      const p = live[i];
      p.age += dt;
      if (p.age >= p.life) { live.splice(i, 1); continue; }
      if (p.age < 0) continue;
      p.vel.multiplyScalar(Math.exp(-p.drag * dt));
      p.vel.y += p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.wind) p.pos.addScaledVector(WIND, p.wind * dt);
      if (p.floor !== null && p.pos.y < p.floor) { p.pos.y = p.floor; p.vel.y = 0; p.vel.multiplyScalar(0.6); }
      p.rot += p.spin * dt;
    }
    // Back-to-front for normal blending.
    let order = live;
    if (!this.additive) {
      const cp = camera.position;
      order = live.filter((p) => p.age >= 0);
      for (const p of order) p._d = tmp.subVectors(p.pos, cp).lengthSq();
      order.sort((a, b) => b._d - a._d);
    }
    let n = 0;
    const P = this.aPos.array, SR = this.aSR.array, C = this.aCol.array, F = this.aFrame.array;
    for (const p of order) {
      if (p.age < 0) continue;
      const t = p.age / p.life;
      const g = 1 - Math.pow(1 - t, 1 / Math.max(0.05, p.grow)); // ease-out growth
      const fade = Math.min(1, t / Math.max(1e-3, p.fadeIn)) * (1 - THREE.MathUtils.smoothstep(t, p.fadeOut, 1));
      P[n * 3] = p.pos.x; P[n * 3 + 1] = p.pos.y; P[n * 3 + 2] = p.pos.z;
      SR[n * 2] = p.size + (p.size1 - p.size) * g;
      SR[n * 2 + 1] = p.rot;
      C[n * 4] = p.color[0] + (p.color1[0] - p.color[0]) * t;
      C[n * 4 + 1] = p.color[1] + (p.color1[1] - p.color[1]) * t;
      C[n * 4 + 2] = p.color[2] + (p.color1[2] - p.color[2]) * t;
      C[n * 4 + 3] = p.alpha * fade;
      F[n] = p.frame0 + (p.frame1 - p.frame0) * t;
      n++;
    }
    this.geo.instanceCount = n;
    for (const a of [this.aPos, this.aSR, this.aCol, this.aFrame]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
Particles.density = 1; // (set by the graphics profile: main.js applyProfile)

// Marks on the ground (scorch, bullet holes) that darken it and fade away.
export class Decals {
  constructor(scene, { map, max = 100, life = 25, fade = 5 }) {
    this.life = life;
    this.fade = fade;
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true, polygonOffset: true, polygonOffsetFactor: -2 });
    // Instance colour (red channel) = how faded the mark is: 0 = full, 1 = gone.
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#ifdef USE_INSTANCING_COLOR\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), vColor.r);\n#endif');
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.items = [];
    this.max = max;
    this._m = new THREE.Matrix4();
    this._c = new THREE.Color();
    scene.add(this.mesh);
  }

  add(pos, size) {
    if (this.items.length >= this.max) this.items.shift();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(pos.x, 0.006 + Math.random() * 0.002, pos.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2),
      new THREE.Vector3(size, 1, size),
    );
    this.items.push({ m, age: 0 });
  }

  update(dt) {
    const it = this.items;
    for (let i = it.length - 1; i >= 0; i--) if ((it[i].age += dt) > this.life) it.splice(i, 1);
    for (let i = 0; i < it.length; i++) {
      this.mesh.setMatrixAt(i, it[i].m);
      const k = THREE.MathUtils.smoothstep(it[i].age, this.life - this.fade, this.life);
      this.mesh.setColorAt(i, this._c.setScalar(k));
    }
    this.mesh.count = it.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
