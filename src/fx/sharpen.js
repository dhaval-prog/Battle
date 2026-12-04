// Sharpening for phones (Medium graphics). A phone draws the game at less than its screen's own resolution
// (1x to 1.75x against a screen of 2x or 3x) and the browser stretches it up, which softens it. Here the
// frame is drawn into a picture of the canvas's size, then copied to the screen through a light
// contrast-adaptive sharpen (after AMD's CAS): each pixel is pushed away from its four neighbours, more
// where the local contrast is low and less where it's already high, so edges and texture come back
// without halos or crawling noise.
// The picture holds the finished colours (tone mapped and sRGB, as the canvas would): three.js treats a
// target flagged as an XR one like the screen, and the RGBA8 format stores those bytes as they are.
import * as THREE from 'three';

export function createSharpen(renderer, { amount = 0.55 } = {}) {
  const rt = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  rt.isXRRenderTarget = true; // (tone mapping and sRGB output in the materials, as for the canvas)
  rt.texture.internalFormat = 'RGBA8'; // (keep the sRGB bytes as they are: no second conversion)
  const mat = new THREE.ShaderMaterial({
    uniforms: { tex: { value: rt.texture }, texel: { value: new THREE.Vector2() }, amount: { value: amount } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D tex; uniform vec2 texel; uniform float amount; varying vec2 vUv;
      void main() {
        vec3 a = texture2D(tex, vUv + vec2(0.0, -texel.y)).rgb;
        vec3 b = texture2D(tex, vUv + vec2(-texel.x, 0.0)).rgb;
        vec3 c = texture2D(tex, vUv).rgb;
        vec3 d = texture2D(tex, vUv + vec2(texel.x, 0.0)).rgb;
        vec3 e = texture2D(tex, vUv + vec2(0.0, texel.y)).rgb;
        vec3 mn = min(min(min(a, b), min(d, e)), c), mx = max(max(max(a, b), max(d, e)), c);
        vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
        vec3 w = amp * (-1.0 / mix(8.0, 5.0, amount));
        gl_FragColor = vec4(clamp((c + (a + b + d + e) * w) / (1.0 + 4.0 * w), 0.0, 1.0), 1.0);
      }`,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), size = new THREE.Vector2();
  return {
    // Worth it while the game is drawn below the screen's own resolution.
    get on() { return renderer.getPixelRatio() < devicePixelRatio - 0.01; },
    render(scene, camera) {
      renderer.getDrawingBufferSize(size);
      if (rt.width !== size.x || rt.height !== size.y) { rt.setSize(size.x, size.y); mat.uniforms.texel.value.set(1 / size.x, 1 / size.y); }
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(quad, cam);
    },
  };
}
