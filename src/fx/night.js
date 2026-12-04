// Lights for dusk and night:
//  - a torch under each gun's barrel (yours: T, or the torch button; the enemy's comes on by itself): a spot
//    light from the muzzle, a faint beam through the haze and a bright lens you can see from far off;
//  - a lamp on each electric pole (an arm out over the road, a shade, a warm bulb with a halo);
//  - the houses' windows glowing warm from inside;
//  - the muzzle flash reaching further, so a shot lights the trees round it.
// Real lights are what costs: there are only three point lights for the lamps and windows, given each frame
// to the ones nearest the camera (and faded across when they move on, so nothing pops); the rest show
// their bulbs and halos only. By day all of it is off and out of the scene's lighting.
import * as THREE from 'three';
import { nearestOnRoad } from '../world/cover.js';

const POOL = 3;
const ON = { day: 0, dusk: 0.55, night: 1 }; // how much the lamps and windows are on

let haloTex = null;
function halo() {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.18, 'rgba(255,255,255,0.55)'); r.addColorStop(0.5, 'rgba(255,255,255,0.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  haloTex = new THREE.CanvasTexture(c);
  haloTex.colorSpace = THREE.SRGBColorSpace;
  return haloTex;
}
const glowSprite = (color, size, opacity) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity, fog: false }));
  s.scale.setScalar(size);
  s.renderOrder = 5;
  s.userData.noAO = true; // (a glow: no ambient occlusion from it)
  return s;
};

export function createNight({ scene, shadows = false }) {
  const sources = []; // { pos, color, intensity, distance, glows: [sprite], bulb? }
  const pool = [];
  for (let i = 0; i < POOL; i++) {
    const l = new THREE.PointLight(0xffc27a, 0, 16, 2);
    l.visible = false;
    l.userData.src = null; l.userData.k = 0;
    scene.add(l);
    pool.push(l);
  }
  const lampGroup = new THREE.Group();
  lampGroup.name = 'pole lamps';
  scene.add(lampGroup);
  const torches = [];
  const glassMats = [];
  let level = 0, name = 'day';

  const bulbMat = new THREE.MeshStandardMaterial({ color: 0x302820, emissive: 0xffc27a, emissiveIntensity: 0, roughness: 0.4 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.55, metalness: 0.6, side: THREE.DoubleSide });

  const night = {
    get level() { return level; },
    _src: sources,
    _torches: torches,
    // A lamp on each pole: out over the road, 6.6 m up.
    addPoles(poles) {
      const arm = new THREE.BoxGeometry(0.05, 0.05, 1.1).translate(0, 0, 0.55);
      const shade = new THREE.ConeGeometry(0.22, 0.16, 12, 1, true).translate(0, -0.08, 0);
      const bulb = new THREE.SphereGeometry(0.075, 10, 6);
      for (const p of poles) {
        const r = nearestOnRoad(p.x, p.z), a = Math.atan2(r.x - p.x, r.z - p.z);
        const g = new THREE.Group();
        g.position.set(p.x + Math.sin(a) * 0.14, p.y + 6.6, p.z + Math.cos(a) * 0.14);
        g.rotation.y = a;
        const armM = new THREE.Mesh(arm, metal), sh = new THREE.Mesh(shade, metal), b = new THREE.Mesh(bulb, bulbMat);
        sh.position.set(0, 0, 1.1); b.position.set(0, -0.12, 1.1);
        g.add(armM, sh, b);
        const glow = glowSprite(0xffc890, 1.6, 0);
        glow.position.set(0, -0.14, 1.1);
        g.add(glow);
        lampGroup.add(g);
        g.updateMatrixWorld(true);
        const pos = b.getWorldPosition(new THREE.Vector3());
        pos.y -= 0.3;
        sources.push({ pos, color: new THREE.Color(0xffbf78), intensity: 55, distance: 20, glows: [glow] });
      }
    },
    // The windows' glass: a copy of its material that glows warm at night (the same copy for every house).
    glass(mat) {
      if (!mat.userData.night) {
        const m = mat.clone();
        m.emissive = new THREE.Color(0xffb062); m.emissiveIntensity = level * 1.4;
        glassMats.push(m);
        mat.userData.night = m;
      }
      return mat.userData.night;
    },
    // A light inside a house (one a floor), for its rooms and the ground under its windows.
    addWindowLight(x, y, z) {
      sources.push({ pos: new THREE.Vector3(x, y, z), color: new THREE.Color(0xffa95c), intensity: 30, distance: 11, glows: [] });
    },
    // A torch under a gun's barrel: `muzzle` is the barrel's end (its +z points along the barrel).
    // muzzle(): the end of the barrel of the gun in the hands now (its +z along the barrel).
    addTorch(muzzle, { shadow = false } = {}) {
      const light = new THREE.SpotLight(0xf4f1ff, 0, 48, 0.36, 0.55, 1.6);
      light.position.set(0, -0.04, -0.12);
      light.target.position.set(0, -0.04, 10);
      light.visible = false;
      if (shadow) { light.castShadow = true; light.shadow.mapSize.setScalar(512); light.shadow.bias = -0.0004; light.shadow.camera.near = 0.3; light.shadow.camera.far = 40; }
      // The beam: a long faint cone through the haze.
      const beamGeo = new THREE.ConeGeometry(2.6, 14, 20, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 7);
      const beamMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { k: { value: 0 } },
        vertexShader: 'varying float vz; varying vec3 vN, vV; void main() { vz = position.z / 14.0; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform float k; varying float vz; varying vec3 vN, vV; void main() { float edge = abs(dot(vN, vV)); gl_FragColor = vec4(vec3(0.9, 0.92, 1.0) * k * 0.05 * (1.0 - vz) * (1.0 - vz) * edge, 1.0); }',
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.copy(light.position);
      beam.frustumCulled = false;
      beam.userData.noAO = true;
      beam.visible = false;
      const lens = glowSprite(0xf0f4ff, 0.5, 0);
      lens.position.copy(light.position).setZ(light.position.z + 0.02);
      muzzle().add(light, light.target, beam, lens);
      const t = { on: false, k: 0, light, beam, lens, shadow, muzzle };
      torches.push(t);
      return t;
    },
    // The muzzle flash's light: further at night, so a shot lights the trees round it.
    flashLights: [],
    setTime(n) {
      name = n;
      level = ON[n] ?? 0;
      const lit = level > 0;
      for (const l of pool) l.visible = lit;
      for (const t of torches) { t.light.visible = lit; t.beam.visible = lit; }
      for (const f of night.flashLights) f.distance = n === 'night' ? 16 : n === 'dusk' ? 10 : 6;
      bulbMat.emissiveIntensity = level * 6;
      for (const m of glassMats) m.emissiveIntensity = level * 1.4;
      for (const s of sources) for (const g of s.glows) g.material.opacity = level * 0.9;
    },
    update(dt, camera) {
      // Torches fade on and off.
      for (const t of torches) {
        const m = t.muzzle();
        if (m && t.light.parent !== m) m.add(t.light, t.light.target, t.beam, t.lens); // (another gun in the hands)
        t.k = THREE.MathUtils.damp(t.k, t.on && t.allow !== false && level > 0 ? 1 : 0, 14, dt);
        t.light.intensity = t.k * 140;
        t.beam.material.uniforms.k.value = t.k * (name === 'night' ? 1 : 0.4);
        // The lens shows only from in front of the torch, and grows with distance (so it reads as a point
        // of light far off).
        t.lens.getWorldPosition(_p);
        _q.set(0, 0, 1).transformDirection(t.lens.parent.matrixWorld);
        _r.copy(camera.position).sub(_p);
        const dist = _r.length(), along = _q.dot(_r.divideScalar(dist || 1)), facing = Math.max(0, along);
        t.lens.material.opacity = t.k * Math.pow(facing, 3);
        // The beam shows from the side; seen end-on (from behind your own gun, or looking into it) it's a
        // flat disc, so it fades out.
        t.beam.material.uniforms.k.value *= 1 - Math.pow(Math.abs(along), 2.5);
        t.lens.scale.setScalar(0.18 + dist * 0.012);
        if (t.shadow) {
          // Its shadow map is only redrawn while the torch is on, but it must have been drawn once: the
          // materials sample it as soon as the light is in the scene, and an empty one stops them drawing.
          t.light.shadow.autoUpdate = t.k > 0.01;
          if (t.light.visible && !t.light.shadow.map) t.light.shadow.needsUpdate = true;
        }
      }
      if (!level) return;
      // The lamps and windows nearest the camera get the real lights.
      const cp = camera.position;
      const want = sources.map((s) => ({ s, d: s.pos.distanceTo(cp) })).sort((a, b) => a.d - b.d).slice(0, POOL).map((e) => e.s);
      for (const l of pool) {
        const keep = want.includes(l.userData.src);
        if (!keep) l.userData.k = Math.max(0, l.userData.k - dt * 3); // fade out, then move on
        else l.userData.k = Math.min(1, l.userData.k + dt * 3);
        if (!keep && l.userData.k === 0) {
          const s = want.find((w) => !pool.some((o) => o.userData.src === w));
          l.userData.src = s ?? null;
          if (s) { l.position.copy(s.pos); l.color.copy(s.color); l.distance = s.distance; }
        }
        const s = l.userData.src;
        l.intensity = s ? s.intensity * level * l.userData.k : 0;
      }
    },
  };
  return night;
}
const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _r = new THREE.Vector3();
