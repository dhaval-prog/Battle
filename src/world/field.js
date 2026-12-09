// The empty battlefield: a plain grey floor under a plain grey backdrop, no sky, sun or haze. Lit by a
// soft fill from all round and one white key light from above (it casts the shadows).
import * as THREE from 'three';

export function createField(scene, { size = 3000, shadowSize = 2048, shadowExtent = 15, material = null } = {}) {
  scene.background = new THREE.Color(0xc8c8c8);
  scene.fog = null;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 1.3);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); // (the key light: called sun for the code that moves its shadow)
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(shadowSize);
  sun.shadow.radius = 3;
  const sc = sun.shadow.camera;
  // The shadows cover this far round the player.
  sc.left = sc.bottom = -shadowExtent;
  sc.right = sc.top = shadowExtent;
  sc.near = 1;
  sc.far = 80;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const sunOffset = new THREE.Vector3(18, 30, 12);

  // The floor: one flat grey, unlit (the same everywhere, out to the horizon), with the shadows laid over it.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material ?? new THREE.MeshBasicMaterial({ color: 0x9a9a9a, toneMapped: false }));
  ground.rotation.x = -Math.PI / 2;
  ground.userData.noAO = true; // (ambient occlusion would darken a flat floor towards the horizon)
  scene.add(ground);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShadowMaterial({ opacity: 0.28 }));
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.002;
  shade.receiveShadow = true;
  shade.userData.noAO = true;
  scene.add(shade);

  return {
    size,
    ground,
    shade, // (the shadows laid over it: moved with it)
    sun, // (its shadow map size is changed by the PerformanceManager)
    hemi, // (the fill: a map can set its colours, as the Dessert does)
    sunDir: sunOffset.clone().normalize(), // towards the sun
    // Moves the sun (a map's own daylight: the Dessert's): v is towards it, its length how far.
    setSunOffset(v) { sunOffset.copy(v); this.sunDir.copy(v).normalize(); },
    // Keep the shadow area centred on the player.
    follow(pos) {
      sun.position.copy(pos).add(sunOffset);
      sun.target.position.copy(pos);
    },
  };
}
