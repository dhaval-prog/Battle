// Dessert: life. A few kites circling high over the village: each its own circle, height and speed, some
// clockwise, flapping and gliding by turns, banked into the turn (BIRDS: one mesh of simple bird shapes, moved on
// the graphics card; seen only, not solid, not picked). (Made in phase 8 step 6; the wind and the dust storm of
// that step were taken out: the birds stay.) The values are design choices (estimated).
import * as THREE from 'three';

export const BIRDS = { count: 6, radius: [9, 24], height: [17, 30], speed: 6.5, span: 0.95, color: [0.07, 0.06, 0.05] };

const clock = { value: 0 };
const withFog = (u) => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...u });

export function buildBirds(B = BIRDS) {
  if (!B.count) return null;
  const pos = [], bird = [];
  let s = 5; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // one bird, flying along +z: body, tail, two wings (x out), as triangles; wing: how far out along the wing
  const shape = [
    [[0, 0, 0.32], [0.05, 0, -0.1], [-0.05, 0, -0.1], 0], [[0.05, 0, -0.1], [0, 0, -0.42], [-0.05, 0, -0.1], 0],
    [[0, 0, -0.32], [0.12, 0, -0.5], [-0.12, 0, -0.5], 0],
  ];
  for (const sd of [-1, 1]) {
    // (inner wing a quad, outer a point; they share their edge, so the wing bends in one piece)
    const a = [0.04 * sd, 0, 0.12], b = [0.5 * sd, 0, 0.06], c = [0.5 * sd, 0, -0.12], d = [0.04 * sd, 0, -0.14];
    shape.push([a, b, c, 1], [a, c, d, 1], [b, [1 * sd, 0, -0.18], c, 1]);
  }
  for (let b = 0; b < B.count; b++) {
    const r = B.radius[0] + rnd() * (B.radius[1] - B.radius[0]), h = B.height[0] + rnd() * (B.height[1] - B.height[0]), ph = rnd() * Math.PI * 2, dir = rnd() > 0.4 ? 1 : -1;
    for (const [a, c, d, wing] of shape) for (const v of [a, c, d]) {
      pos.push(v[0] * B.span, v[1], v[2] * B.span);
      bird.push(r * dir, h, ph, wing ? Math.abs(v[0]) : 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('bird', new THREE.Float32BufferAttribute(bird, 4));
  const m = new THREE.ShaderMaterial({
    uniforms: withFog({ uTime: clock, uSpeed: { value: B.speed }, uColor: { value: new THREE.Vector3(...B.color) } }),
    vertexShader: /* glsl */ `
      uniform float uTime, uSpeed;
      attribute vec4 bird;
      #include <fog_pars_vertex>
      void main() {
        float r = abs( bird.x ), dir = sign( bird.x ), t = uTime, a = bird.z + dir * t * uSpeed / r;
        // where it is on its circle (drifting slowly downwind and back), and which way it faces
        vec3 c = vec3( sin( t * 0.03 + bird.z ) * 6.0, bird.y + sin( t * 0.4 + bird.z * 3.0 ) * 0.8, cos( t * 0.025 + bird.z ) * 6.0 );
        vec3 at = c + vec3( cos( a ), 0.0, sin( a ) ) * r;
        vec3 fwd = dir * vec3( - sin( a ), 0.0, cos( a ) ), up = vec3( 0, 1, 0 ), rt = normalize( cross( up, fwd ) );
        // flapping, then gliding a while; banked into the turn
        float flap = smoothstep( -0.2, 0.4, sin( t * 0.35 + bird.z * 5.0 ) );
        float wing = bird.w;
        float lift = wing * wing * ( flap * 0.42 * sin( t * 9.0 + bird.z * 11.0 ) + ( 1.0 - flap ) * 0.08 );
        vec3 loc = position + vec3( 0.0, lift, 0.0 );
        float bank = -0.35 * dir;
        vec3 rt2 = rt * cos( bank ) + up * sin( bank ), up2 = cross( fwd, rt2 );
        vec3 p = at + rt2 * loc.x + up2 * loc.y + fwd * loc.z;
        vec4 mvPosition = viewMatrix * vec4( p, 1.0 );
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4( uColor, 1.0 );
        #include <fog_fragment>
      }`,
    side: THREE.DoubleSide, fog: true,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'BIRDS';
  mesh.frustumCulled = false; mesh.raycast = () => {};
  mesh.userData = { ghost: true, noAO: true, phase: 8, step: 'life' };
  mesh.onBeforeRender = () => { clock.value = performance.now() / 1000; };
  return mesh;
}
