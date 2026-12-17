// The jungle's air: while the camera is in among the forest's trees (world/roomForest.js presence), the whole
// picture turns humid and green-gold, faded in and out over a second or so as you walk in and out:
//  - the haze: the room's warm haze (world/decor.js) closer and green-gold, so a few metres off things soften
//    and the room's far walls are lost in it;
//  - the light: the sky fill a pale yellow-green from above and a deep green from below (the shade green, not
//    grey), the sun a little softer and yellower, the exposure a touch up;
//  - the grade: one full-screen pass over everything drawn (two cheap blended triangles, every graphics level):
//    the shadows lifted towards a teal-green (screen), the whole tinted yellow-green (multiply);
//  - on High, the bloom a little stronger, so the sky between the leaves and the sun shafts glow.
import * as THREE from 'three';

export const JUNGLE = {
  fog: { color: 0xbccb7c, near: 3, far: 40 }, // m (clear close by, the far trees and the room's walls lost in it)
  sky: { color: 0xd8eaa0, ground: 0x1f4426, intensity: 0.95 },
  sun: { color: 0xffe2a0, intensity: 0.85 }, // (the sun's intensity: x its own)
  exposure: 1.0, // (x the renderer's own)
  lift: 0x0c1e14, // the shadows lifted towards this (screen): only a little, the foreground stays deep
  tint: [0.9, 1.0, 0.74], // the whole picture multiplied by this
  bloom: 0.25, // added to the bloom's strength (High)
  fade: 1.2, // s: in and out
};

const quad = (blending) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color() } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform vec3 uColor; void main() { gl_FragColor = vec4(uColor, 1.0); }',
    transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, ...blending,
  }));
  m.frustumCulled = false; m.renderOrder = 1e6; m.visible = false; m.name = 'jungle_grade';
  return m;
};

// scene, renderer, hemi and sun (world/field.js), forest (world/roomForest.js), bloom (the bloom pass or null).
export function createJungleAir({ scene, renderer, hemi, sun, forest, bloom = null }) {
  const base = {
    sky: hemi.color.clone(), ground: hemi.groundColor.clone(), hemiI: hemi.intensity,
    sun: sun.color.clone(), sunI: sun.intensity, exposure: renderer.toneMappingExposure, bloom: bloom?.strength ?? 0,
    fog: scene.fog?.color.clone() ?? null,
  };
  const J = JUNGLE, jFog = new THREE.Color(J.fog.color), jSky = new THREE.Color(J.sky.color), jGround = new THREE.Color(J.sky.ground), jSun = new THREE.Color(J.sun.color);
  // (screen: out = src + dst (1 - src); multiply: out = dst x src)
  const lift = quad({ blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, blendEquation: THREE.AddEquation });
  const tint = quad({ blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendEquation: THREE.AddEquation });
  tint.renderOrder = 1e6 + 1;
  scene.add(lift, tint);
  const liftC = new THREE.Color(J.lift), tintC = new THREE.Color(...J.tint), white = new THREE.Color(1, 1, 1), black = new THREE.Color(0, 0, 0);
  let k = 0;
  const api = {
    get amount() { return k; },
    // Each frame, after the room's haze is set (world/decor.js): inRoom false (the sky, the drop) turns it off.
    update(dt, camera, inRoom = true) {
      const want = inRoom && forest ? forest.presence(camera.position) : 0;
      k += (want - k) * Math.min(1, dt / J.fade * 3);
      if (Math.abs(want - k) < 1e-3) k = want;
      const e = k * k * (3 - 2 * k); // (eased)
      hemi.color.copy(base.sky).lerp(jSky, e); hemi.groundColor.copy(base.ground).lerp(jGround, e);
      hemi.intensity = THREE.MathUtils.lerp(base.hemiI, J.sky.intensity, e);
      sun.color.copy(base.sun).lerp(jSun, e); sun.intensity = base.sunI * THREE.MathUtils.lerp(1, J.sun.intensity, e);
      renderer.toneMappingExposure = base.exposure * THREE.MathUtils.lerp(1, J.exposure, e);
      if (bloom) bloom.strength = base.bloom + J.bloom * e;
      const f = scene.fog;
      if (f && base.fog && f.near < 1e6) { // (in the room: decor.js has just set its own distances)
        f.color.copy(base.fog).lerp(jFog, e);
        f.near = THREE.MathUtils.lerp(f.near, J.fog.near, e); f.far = THREE.MathUtils.lerp(f.far, J.fog.far, e);
      }
      lift.visible = tint.visible = e > 0.005;
      lift.material.uniforms.uColor.value.copy(black).lerp(liftC, e);
      tint.material.uniforms.uColor.value.copy(white).lerp(tintC, e);
    },
  };
  return api;
}
