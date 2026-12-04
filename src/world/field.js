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
  // (The sky, the fog and the colours of these lights are set by world/sky.js, for the time of day.)
  scene.background = new THREE.Color(0x9cc4e4);
  scene.fog = new THREE.Fog(0x9cc4e4, 30, 210);

  const hemi = new THREE.HemisphereLight(0xe4f0ff, 0x6b7a4a, 0.8);
  scene.add(hemi);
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
  const sunOffset = new THREE.Vector3(18, 30, 12); // from the player towards the sun (40 m)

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
    sun,
    // The sun from the direction dir (towards it), its colour and strength; the sky's light.
    setSun(dir, color, intensity) { sunOffset.copy(dir).normalize().multiplyScalar(40); sun.color.set(color); sun.intensity = intensity; },
    setSkyLight(sky, ground, intensity) { hemi.color.set(sky); hemi.groundColor.set(ground); hemi.intensity = intensity; },
    // Keep the shadow area centred on the player.
    follow(pos) {
      sun.position.copy(pos).add(sunOffset);
      sun.target.position.copy(pos);
    },
  };
}
