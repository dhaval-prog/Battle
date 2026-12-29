// The empty battlefield: a plain grey floor under a plain grey backdrop, no sky or haze. Lit by a cool fill
// from all round and a warm, low sun (it casts the shadows): world/look.js LOOK.sun and LOOK.sky.
import * as THREE from 'three';
import { LOOK } from './look.js';

export function createField(scene, { size = 3000, shadowSize = 2048, shadowExtent = 15, material = null } = {}) {
  scene.background = new THREE.Color(0xc8c8c8);
  scene.fog = null;
  const hemi = new THREE.HemisphereLight(LOOK.sky.color, LOOK.sky.ground, LOOK.sky.intensity);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(LOOK.sun.color, LOOK.sun.intensity); // (the key light)
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(shadowSize);
  sun.shadow.radius = 1.5;
  const sc = sun.shadow.camera;
  // The shadows cover this far round the player.
  sc.left = sc.bottom = -shadowExtent;
  sc.right = sc.top = shadowExtent;
  sc.near = 1;
  sc.far = 80;
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const sunDir = new THREE.Vector3(...LOOK.sun.offset).normalize();
  let cover = null; // { center, extent }: the shadows cover this area, wherever the player is (cover())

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
    hemi,
    sunDir, // towards the sun
    // The shadows over the whole of an area (the room: every wall's long shadow is in, with no edge to them as
    // you move), not round the player. (extent: half the shadow map's side, m)
    // around: instead of the whole area, the shadows cover this far round the player (a phone: the shadow pass
    // then draws only what's near, not the whole map a second time each frame), lit from as far off as the
    // whole area's would be, so the tall walls near you still cast.
    cover(center, extent, around = 0) {
      cover = { center: center.clone(), extent, around };
      const e = around || extent;
      sc.left = sc.bottom = -e;
      sc.right = sc.top = e;
      sc.far = extent * 4;
      sc.updateProjectionMatrix();
    },
    // The graphics profile's shadow area round the player (0: the whole area covered, as cover() set it).
    around(e) {
      if (cover) this.cover(cover.center, cover.extent, e);
      else if (e) { sc.left = sc.bottom = -e; sc.right = sc.top = e; sc.updateProjectionMatrix(); }
    },
    // Keep the shadow area centred on the player (or on the area covered).
    follow(pos) {
      const c = cover && !cover.around ? cover.center : pos, d = cover ? cover.extent * 2 : 30;
      sun.position.copy(c).addScaledVector(sunDir, d);
      sun.target.position.copy(c);
    },
  };
}
