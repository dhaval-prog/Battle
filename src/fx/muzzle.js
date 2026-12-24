// Muzzle flash: light, not a drawing. A small soft glow at the muzzle (a hot white middle fading out through
// warm yellow, round, no petals or streaks: the painted star of flame is gone) and a warm point light that
// lights the gun, the hands and what's near (player/character.js), both gone within a few frames.
// (paintSide and the side planes are kept for REAL_FLASH.streaks: off.)
import * as THREE from 'three';
import { GUN_STYLE } from './style.js';

const N = 4; // variants per atlas
const S = 128; // pixels per variant
export const FLASH_TIME = 0.09; // s on screen per shot
// size: the glow's width (m); core: the white-hot middle's width (m) and colour (a touch of violet, as a camera
// sees a rifle's flash); streaks: the old fan of flame seen from the side (off).
export const REAL_FLASH = { size: 0.22, core: 0.085, coreColor: 0xf2ecff, streaks: false };

function atlas(paint) {
  const c = document.createElement('canvas');
  c.width = S * N;
  c.height = S;
  const g = c.getContext('2d');
  for (let i = 0; i < N; i++) {
    g.save();
    g.beginPath();
    g.rect(i * S, 0, S, S);
    g.clip();
    paint(g, i * S, i);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const rnd = (a, b) => a + Math.random() * (b - a);

// A tapered petal from (0,0) out along +x, filled with a hot-to-cool gradient.
function petal(g, len, w, stops) {
  const gr = g.createLinearGradient(0, 0, len, 0);
  for (const [k, c] of stops) gr.addColorStop(k, c);
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(0, -w);
  g.quadraticCurveTo(len * 0.5, -w * 0.9, len, 0);
  g.quadraticCurveTo(len * 0.5, w * 0.9, 0, w);
  g.closePath();
  g.fill();
}
const FLAME = [[0, 'rgba(255,255,230,1)'], [0.25, 'rgba(255,222,80,1)'], [0.65, 'rgba(255,146,30,0.8)'], [1, 'rgba(255,100,10,0)']];

// Front: a soft round glow, white-hot in the middle (each variant a little off round, so it flickers).
function paintFront(g, x0, i) {
  const cx = x0 + S / 2 + rnd(-2, 2), cy = S / 2 + rnd(-2, 2), r = S * (0.44 + 0.04 * (i % 2));
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  glow.addColorStop(0, 'rgba(255,255,245,1)'); glow.addColorStop(0.12, 'rgba(255,246,210,0.95)');
  glow.addColorStop(0.35, 'rgba(255,214,130,0.45)'); glow.addColorStop(0.7, 'rgba(255,170,70,0.12)'); glow.addColorStop(1, 'rgba(255,150,50,0)');
  g.fillStyle = glow; g.fillRect(x0, 0, S, S);
}

// Side: a fan of flame streaks spreading out of the barrel (left edge), over a soft glow at its base.
function paintSide(g, x0) {
  const cy = S / 2;
  const glow = g.createRadialGradient(x0 + S * 0.18, cy, 0, x0 + S * 0.18, cy, S * 0.4);
  glow.addColorStop(0, 'rgba(255,236,160,0.85)'); glow.addColorStop(1, 'rgba(255,150,40,0)');
  g.fillStyle = glow; g.fillRect(x0, 0, S, S);
  g.filter = 'blur(1.2px)';
  const n = 5 + Math.floor(rnd(0, 3));
  for (let k = 0; k < n; k++) {
    g.save(); g.translate(x0 + 3, cy); g.rotate(((k / (n - 1)) - 0.5) * 0.9 + rnd(-0.08, 0.08));
    petal(g, S * rnd(0.6, 0.97), S * rnd(0.06, 0.09), FLAME);
    g.restore();
  }
  g.save(); g.translate(x0 + 2, cy); petal(g, S * 0.5, S * 0.12, [[0, 'rgba(255,255,245,1)'], [0.6, 'rgba(255,240,170,0.8)'], [1, 'rgba(255,200,90,0)']]); g.restore();
  g.filter = 'none';
}

let FRONT = null, SIDE = null;

// A flash group for a muzzle (barrel along +Z). Call .fire() each shot and .tick(dt) every frame.
export function createMuzzleFlash() {
  FRONT ??= atlas(paintFront);
  SIDE ??= atlas(paintSide);
  const mat = (tex) => {
    const map = tex.clone();
    map.repeat.set(1 / N, 1);
    // (added light: a glow, brightening what's behind it)
    return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false, blending: THREE.AdditiveBlending });
  };
  const group = new THREE.Group();
  // (the glow faces the camera from every side: a sprite, a little out past the muzzle)
  const fm = FRONT.clone(); fm.repeat.set(1 / N, 1);
  const frontMat = new THREE.SpriteMaterial({ map: fm, transparent: true, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending });
  const front = new THREE.Sprite(frontMat);
  front.scale.setScalar(REAL_FLASH.size);
  front.renderOrder = 2;
  front.position.z = 0.03;
  const sideMat = mat(SIDE);
  const sideGeo = new THREE.PlaneGeometry(0.42, 0.26).translate(0.21, 0, 0).rotateY(-Math.PI / 2);
  const sideA = new THREE.Mesh(sideGeo, sideMat);
  const sideB = new THREE.Mesh(sideGeo, sideMat);
  sideB.rotation.z = Math.PI / 2;
  group.add(front);
  // (the white-hot middle: a smaller, brighter glow over it, so it reads as a burst and blooms)
  const cm = FRONT.clone(); cm.repeat.set(1 / N, 1);
  const coreMat = new THREE.SpriteMaterial({ map: cm, color: REAL_FLASH.coreColor, transparent: true, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending });
  const core = new THREE.Sprite(coreMat);
  core.scale.setScalar(REAL_FLASH.core);
  core.renderOrder = 3;
  core.position.z = 0.025;
  group.add(core);
  if (REAL_FLASH.streaks) group.add(sideA, sideB);
  for (const m of group.children) m.userData.noAO = true;
  group.visible = false;
  let age = 1, base = 1, deep = 1, turn = 0;
  const pose = () => {
    const k = Math.min(1, age / FLASH_TIME);
    // Pop: up to 1.25 of its size in the first third, then shrink away.
    const s = k < 0.3 ? 0.55 + (1.25 - 0.55) * (k / 0.3) : 1.25 * (1 - Math.pow((k - 0.3) / 0.7, 2));
    group.scale.set(base * s, base * s, deep * s);
  };
  return {
    group,
    // wide: a short round ball of fire about twice as wide as a rifle's.
    // first: the first shot of a burst (with GUN_STYLE.flashCycle: a longer, stretched "smear" flash).
    fire({ wide = false, first = false } = {}) {
      if (GUN_STYLE.flashCycle) {
        // The drawings in turn, the way a hand-drawn loop of gunfire runs, turned a fixed step each shot.
        turn = (turn + 1) % 3;
        frontMat.map.offset.x = sideMat.map.offset.x = turn / N;
        group.rotation.z = turn * 2.1;
        base = (first ? 1.15 : 1) * (wide ? 2.1 : 1);
        deep = (first ? 1.8 : 1) * (wide ? 0.75 : 1);
      } else {
        frontMat.map.offset.x = Math.floor(Math.random() * N) / N;
        frontMat.rotation = Math.random() * Math.PI * 2;
        coreMat.map.offset.x = Math.floor(Math.random() * N) / N; coreMat.rotation = Math.random() * Math.PI * 2;
        sideMat.map.offset.x = Math.floor(Math.random() * N) / N;
        group.rotation.z = Math.random() * Math.PI * 2;
        base = rnd(0.85, 1.15) * (wide ? 2.1 : 1);
        deep = rnd(0.8, 1.2) * (wide ? 0.75 : 1);
      }
      age = 0;
      pose();
      group.visible = true;
    },
    tick(dt) { age += dt; pose(); },
  };
}
