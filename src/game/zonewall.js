// The safe zone's edge in the world: a tall, see-through blue wall round the circle, with slow rising bands
// fading out towards the top, and fainter far off than near (so far off it is a faint line, close up it is clear).
// One open cylinder, rescaled every frame: one draw call, no textures.
import * as THREE from 'three';

export function makeZoneWall() {
  const geo = new THREE.CylinderGeometry(1, 1, 1, 128, 1, true).translate(0, 0.5, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: { value: 0 }, uR: { value: 100 }, uEye: { value: new THREE.Vector3() } },
    vertexShader: `
      varying vec3 vW; varying float vY;
      void main() {
        vY = position.y;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform float uTime, uR; uniform vec3 uEye;
      varying vec3 vW; varying float vY;
      void main() {
        float bands = 0.5 + 0.5 * sin(vW.y * 0.9 - uTime * 2.2);
        float top = 1.0 - smoothstep(0.55, 1.0, vY);
        float near = 1.0 - smoothstep(25.0, 160.0, distance(vW.xz, uEye.xz));
        float a = (0.14 + 0.18 * bands) * top * (0.35 + 0.65 * near);
        gl_FragColor = vec4(mix(vec3(0.25, 0.5, 1.0), vec3(0.75, 0.88, 1.0), bands * 0.5), a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.visible = false;
  return {
    mesh,
    // circle: { x, z, r } or null (hidden).
    update(dt, circle, eye) {
      mesh.visible = !!circle && circle.r > 0.5;
      if (!mesh.visible) return;
      mat.uniforms.uTime.value += dt;
      mat.uniforms.uEye.value.copy(eye);
      mesh.position.set(circle.x, -25, circle.z);
      mesh.scale.set(circle.r, 140, circle.r);
    },
  };
}
