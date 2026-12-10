// Dessert, Phase 8 step 5: the air. Nothing in the village changes; this adds what hangs between things:
//   - ground fog: a thin haze lying low, thickest at the ground and thinning with height (it fills the lanes and
//     the low ground, and lies thick on the desert floor below the site's base), uneven, as if it had pooled; added
//     to three.js's own fog code (every material, every graphics setting, the step 1 haze included), so it costs
//     a few instructions a pixel and no pass;
//   - dust motes: fine dust drifting on the wind round you (TERRAIN > AIR_DUST, one draw: points that wrap round the
//     camera, so there is always dust near you and never a hard edge), faint in shade and bright when you look
//     towards the sun (light scattered forwards), the motes near the line to the sun glinting and twinkling so the
//     air sparkles, fading out near and far;
//   - light shafts (High only, a post pass after the ambient occlusion): marching along each view ray through the
//     sun's shadow map, the light the dusty air scatters towards you where the sun reaches it and none where a
//     building shades it, so beams show between the buildings and stop at walls.
// The values are design choices (estimated, not measured from the drawings).
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { sunDirection } from './look.js';
import { windTo } from './sand.js';

export const AIR = {
  fog: { density: 0.011, height: 0.9, base: 0.0, cap: 9, patch: 0.45 }, // per m at the base; thins by e per `height` m; cap: x at most below
  dust: { count: 2600, box: [26, 7, 26], size: 0.007, speed: 0.55, shade: 0.12, sun: 1.0, glint: 4.0, twinkle: 0.7, color: [1.0, 0.92, 0.78], opacity: 0.55 },
  shafts: { steps: 28, far: 42, strength: 0.1, g: 0.55, color: [1.0, 0.9, 0.74] },
};

const f = (v) => (Number.isInteger(v) ? `${v}.0` : `${v}`);

// ---- Ground fog -------------------------------------------------------------------------------------------------

// The fog's density at a height (per m), as the shader has it (for the tests and the shafts).
export function fogDensityAt(y, A = AIR) {
  return A.fog.density * Math.min(Math.exp(-(y - A.fog.base) / A.fog.height), A.fog.cap);
}

// GLSL: how much ground fog lies between the camera c and a point p (0..1): the density, averaged over six
// points along the ray, times its length; uneven across the ground (pools).
export function groundFogGLSL(A = AIR) {
  return /* glsl */ `
float dessertFogAt( vec3 q ) {
  float pool = 1.0 + ${f(A.fog.patch)} * sin( q.x * 0.21 + q.z * 0.13 ) * sin( q.z * 0.27 - q.x * 0.11 + 1.3 );
  return ${f(A.fog.density)} * min( exp( - ( q.y - ${f(A.fog.base)} ) / ${f(A.fog.height)} ), ${f(A.fog.cap)} ) * pool;
}
float dessertGroundFog( vec3 c, vec3 p ) {
  float L = length( p - c ), s = 0.0;
  for ( int i = 0; i < 6; i ++ ) s += dessertFogAt( mix( c, p, ( float( i ) + 0.5 ) / 6.0 ) );
  return 1.0 - exp( - s / 6.0 * L );
}
`;
}

// Puts the ground fog into three.js's fog code (once; the Dessert only: main.js and the preview call it before
// anything is drawn). The fog's world position comes from the view position (the view matrix is rigid).
let _fog = false;
export function installGroundFog(A = AIR) {
  if (_fog) return;
  _fog = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = C.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vFogWorld;');
  C.fog_vertex = C.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\n\tvFogWorld = transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz - viewMatrix[ 3 ].xyz );');
  C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;', `varying float vFogDepth;\n\tvarying vec3 vFogWorld;\n${groundFogGLSL(A)}`);
  C.fog_fragment = C.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',
    'fogFactor = 1.0 - ( 1.0 - fogFactor ) * ( 1.0 - dessertGroundFog( cameraPosition, vFogWorld ) );\n\tgl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );');
}

// ---- Dust motes -------------------------------------------------------------------------------------------------

const DUST_VERT = /* glsl */ `
uniform float uTime, uSize, uSpeed, uRes;
uniform vec3 uBox, uWind, uSun;
attribute vec4 seed;
varying float vA, vSpark;
void main() {
  // each mote: its place in the box, carried by the wind (with its own wander), wrapped round the camera
  vec3 drift = uWind * uTime * uSpeed * ( 0.6 + 0.8 * seed.w ) + vec3( sin( uTime * 0.7 + seed.w * 40.0 ), sin( uTime * 0.5 + seed.x * 30.0 ) * 0.4, cos( uTime * 0.6 + seed.z * 35.0 ) ) * 0.35;
  vec3 p = mod( seed.xyz * uBox + drift - cameraPosition + uBox * 0.5, uBox ) + cameraPosition - uBox * 0.5;
  p.y = mod( seed.y * uBox.y + drift.y, uBox.y ) - 0.2; // (from the ground up, not round the camera's height)
  vec4 mv = viewMatrix * vec4( p, 1.0 );
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  // forward scattering: bright towards the sun (a broad Henyey-Greenstein lobe), and a narrow glint for motes
  // close to the line to the sun (the air sparkles when you look towards it), each mote twinkling as it turns
  vec3 v = normalize( p - cameraPosition );
  float g = 0.7, c = dot( v, uSun ), hg = ( 1.0 - g * g ) / pow( 1.0 + g * g - 2.0 * g * c, 1.5 ) * 0.08;
  float tw = 1.0 - ${'TWINKLE'} * ( 0.5 + 0.5 * sin( uTime * ( 2.0 + 5.0 * seed.x ) + seed.z * 60.0 ) );
  float glint = ${'GLINT'} * pow( max( c, 0.0 ), 8.0 ) * tw * step( 0.55, seed.y );
  vSpark = clamp( glint, 0.0, 1.0 );
  gl_PointSize = max( 1.0, uSize * ( 1.0 + vSpark * 1.6 ) * projectionMatrix[ 1 ][ 1 ] * 0.5 * uRes / d );
  vA = ( ${'SHADE'} + ${'SUN'} * hg * ( 0.75 + 0.25 * tw ) + glint ) * smoothstep( 0.4, 1.5, d ) * ( 1.0 - smoothstep( uBox.x * 0.3, uBox.x * 0.5, d ) ) * ( 0.5 + seed.w );
}`;
const DUST_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vA, vSpark;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot( q, q );
  if ( r > 1.0 ) discard;
  // a soft disc; a glinting mote gets a hot, whiter core
  float core = vSpark * exp( - r * 9.0 );
  gl_FragColor = vec4( ( uColor * ( 1.0 - r ) + vec3( 1.0, 0.97, 0.9 ) * core ) * vA * uOpacity, 1.0 );
}`;

// The dust: a Points object (seen only: ghost, no shadows, not picked).
export function buildDust(A = AIR) {
  const D = A.dust, n = D.count, seed = new Float32Array(n * 4);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n * 4; i++) seed[i] = rnd();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const [wx, wy] = windTo();
  const u = {
    uTime: { value: 0 }, uRes: { value: 1080 }, uSize: { value: D.size }, uSpeed: { value: D.speed },
    uBox: { value: new THREE.Vector3(...D.box) }, uWind: { value: new THREE.Vector3(wx, 0, -wy) }, uSun: { value: sunDirection() },
    uColor: { value: new THREE.Color().setRGB(...D.color) }, uOpacity: { value: D.opacity },
  };
  const m = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: DUST_VERT.replace('SHADE', f(D.shade)).replace('SUN', f(D.sun)).replace('GLINT', f(D.glint)).replace('TWINKLE', f(D.twinkle)),
    fragmentShader: DUST_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const p = new THREE.Points(g, m);
  p.name = 'AIR_DUST';
  p.frustumCulled = false;
  p.renderOrder = 3;
  p.raycast = () => {};
  p.userData = { ghost: true, noAO: true, phase: 8, step: 'air' };
  const size = new THREE.Vector2();
  p.onBeforeRender = (renderer) => { u.uTime.value = performance.now() / 1000; u.uRes.value = renderer.getDrawingBufferSize(size).y; };
  return p;
}

// ---- Light shafts -------------------------------------------------------------------------------------------------

const SHAFT_FRAG = /* glsl */ `
#include <common>
uniform sampler2D tDiffuse, tDepth;
uniform sampler2DShadow tShadow;
uniform mat4 projInv, camWorld, shadowMatrix;
uniform vec3 camPos, sunDir, color;
uniform float near, far, strength, maxDist, g, hasShadow;
uniform vec2 res;
varying vec2 vUv;
${groundFogGLSL()}
void main() {
  vec4 base = texture2D( tDiffuse, vUv );
  float depth = texture2D( tDepth, vUv ).x;
  // the view ray, to the surface (or maxDist)
  vec4 ndc = vec4( vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0 );
  vec4 vp = projInv * ndc; vp /= vp.w;
  vec3 wp = ( camWorld * vec4( vp.xyz, 1.0 ) ).xyz;
  vec3 dir = wp - camPos;
  float L = min( length( dir ), maxDist );
  dir = normalize( dir );
  // Henyey-Greenstein: light scattered forwards, towards the eye from round the sun
  float c = dot( dir, sunDir ), phase = ( 1.0 - g * g ) / ( 4.0 * PI * pow( 1.0 + g * g - 2.0 * g * c, 1.5 ) );
  // a dithered start so the steps don't band (interleaved gradient noise)
  float jitter = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  float dt = L / float( STEPS ), lit = 0.0;
  for ( int i = 0; i < STEPS; i ++ ) {
    vec3 q = camPos + dir * ( ( float( i ) + jitter ) * dt );
    vec4 sc = shadowMatrix * vec4( q, 1.0 );
    float sun = 1.0;
    if ( hasShadow > 0.5 && sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0 ) sun = texture( tShadow, vec3( sc.xy, sc.z ) );
    lit += sun * ( 0.004 + dessertFogAt( q ) ) * dt;
  }
  gl_FragColor = vec4( base.rgb + color * lit * phase * strength * 40.0, base.a );
}`;

// The pass: input linear HDR (after the ambient occlusion), the scene's depth from that pass (aoPass.depthTexture),
// the sun (a DirectionalLight with a shadow map). It turns itself off when the depth is missing.
export class LightShaftsPass extends Pass {
  constructor(camera, sun, depthTexture, A = AIR) {
    super();
    this.camera = camera; this.sun = sun; this.depthTexture = depthTexture;
    const S = A.shafts;
    this.material = new THREE.ShaderMaterial({
      defines: { STEPS: S.steps },
      uniforms: {
        tDiffuse: { value: null }, tDepth: { value: depthTexture }, tShadow: { value: null },
        projInv: { value: new THREE.Matrix4() }, camWorld: { value: new THREE.Matrix4() }, shadowMatrix: { value: new THREE.Matrix4() },
        camPos: { value: new THREE.Vector3() }, sunDir: { value: sunDirection() }, color: { value: new THREE.Color().setRGB(...S.color) },
        near: { value: 0.1 }, far: { value: 1000 }, strength: { value: S.strength }, maxDist: { value: S.far }, g: { value: S.g }, hasShadow: { value: 0 },
        res: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: SHAFT_FRAG,
      depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }
  render(renderer, writeBuffer, readBuffer) {
    const u = this.material.uniforms, cam = this.camera, sun = this.sun;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = this.depthTexture;
    u.projInv.value.copy(cam.projectionMatrixInverse);
    u.camWorld.value.copy(cam.matrixWorld);
    u.camPos.value.setFromMatrixPosition(cam.matrixWorld);
    const map = sun?.shadow?.map?.depthTexture;
    u.hasShadow.value = map ? 1 : 0;
    u.tShadow.value = map ?? null;
    if (sun) { u.shadowMatrix.value.copy(sun.shadow.matrix); u.sunDir.value.copy(sun.position).sub(sun.target.position).normalize(); }
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() { this.material.dispose(); this.quad.dispose(); }
}
