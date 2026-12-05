// The empty battlefield: a big grass plain, sky and sunlight.
// Terrain, buildings and loot get added here in later steps.
import * as THREE from 'three';

function grassTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#5d7a3a';
  g.fillRect(0, 0, 256, 256);
  const tones = ['#55712f', '#67853f', '#4e6a2c', '#6f8c46', '#5a7735'];
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = tones[i % tones.length];
    const x = Math.random() * 256, y = Math.random() * 256;
    g.fillRect(x, y, 1 + Math.random() * 2, 2 + Math.random() * 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function createField(scene, { size = 400, shadowSize = 2048, shadowExtent = 15, material = null } = {}) {
  scene.background = new THREE.Color(0x9cc4e4);
  // Haze: near things stay clear; from 10 m on they go soft and cool, the trees across the forest are
  // pale blue-grey shapes and the far edge fades into the sky. It gives the forest its depth.
  scene.fog = new THREE.Fog(0xa4c6dc, 10, 125);

  scene.add(new THREE.HemisphereLight(0xe4f0ff, 0x6b7a4a, 0.8));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(shadowSize);
  sun.shadow.radius = 3;
  const sc = sun.shadow.camera;
  // The sun's shadows cover this far round the player (the forest's tall pines throw long shadows).
  sc.left = sc.bottom = -shadowExtent;
  sc.right = sc.top = shadowExtent;
  sc.near = 1;
  sc.far = 80;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const sunOffset = new THREE.Vector3(18, 30, 12);

  // (material: the photo grass from ground.js; the drawn grass is the fallback.)
  let mat = material;
  if (!mat) { const tex = grassTexture(); tex.repeat.set(size / 4, size / 4); mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }); }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  return {
    size,
    ground,
    sun, // (its shadow map size is changed by the PerformanceManager)
    sunDir: sunOffset.clone().normalize(), // towards the sun
    // Keep the shadow area centred on the player.
    follow(pos) {
      sun.position.copy(pos).add(sunOffset);
      sun.target.position.copy(pos);
    },
  };
}
