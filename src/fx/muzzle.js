// Muzzle flash: a star seen from the front plus two crossed flame cards seen
// from the side, each picked at random from 4 painted variants every shot.
import * as THREE from 'three';

const N = 4; // variants per atlas
const S = 128; // pixels per variant

function atlas(paint) {
  const c = document.createElement('canvas');
  c.width = S * N;
  c.height = S;
  const g = c.getContext('2d');
  g.globalCompositeOperation = 'lighter';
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

// Front: hot core with 4–6 tapered spikes.
function paintFront(g, x0, i) {
  const cx = x0 + S / 2, cy = S / 2;
  const spikes = 4 + (i % 3);
  const rot0 = rnd(0, Math.PI);
  for (let k = 0; k < spikes; k++) {
    const a = rot0 + (k / spikes) * Math.PI * 2 + rnd(-0.25, 0.25);
    const len = rnd(0.55, 0.95) * (S / 2);
    const w = rnd(0.12, 0.2);
    g.save();
    g.translate(cx, cy);
    g.rotate(a);
    const grd = g.createLinearGradient(0, 0, len, 0);
    grd.addColorStop(0, 'rgba(255,240,200,0.95)');
    grd.addColorStop(0.35, 'rgba(255,180,80,0.7)');
    grd.addColorStop(1, 'rgba(200,80,20,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(0, -len * w);
    g.quadraticCurveTo(len * 0.4, -len * w * 0.5, len, 0);
    g.quadraticCurveTo(len * 0.4, len * w * 0.5, 0, len * w);
    g.closePath();
    g.fill();
    g.restore();
  }
  const core = g.createRadialGradient(cx, cy, 0, cx, cy, S * 0.3);
  core.addColorStop(0, 'rgba(255,255,240,1)');
  core.addColorStop(0.3, 'rgba(255,220,140,0.85)');
  core.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = core;
  g.fillRect(x0, 0, S, S);
}

// Side: a flame tongue leaving the barrel (left edge) with shock-diamond blobs.
function paintSide(g, x0) {
  const cy = S / 2;
  const len = rnd(0.75, 0.98) * S;
  const blob = (x, r, alpha) => {
    const grd = g.createRadialGradient(x, cy, 0, x, cy, r);
    grd.addColorStop(0, `rgba(255,245,210,${alpha})`);
    grd.addColorStop(0.4, `rgba(255,175,70,${alpha * 0.75})`);
    grd.addColorStop(1, 'rgba(200,70,15,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(x, cy, r, r * rnd(0.45, 0.6), 0, 0, Math.PI * 2);
    g.fill();
  };
  const n = 3 + Math.floor(rnd(0, 3));
  for (let k = 0; k < n; k++) {
    const f = k / (n - 1);
    blob(x0 + 6 + f * len * 0.8, (1 - f * 0.55) * S * 0.28 * rnd(0.8, 1.15), 0.9 - f * 0.4);
  }
  // Thin bright core line.
  const grd = g.createLinearGradient(x0, 0, x0 + len, 0);
  grd.addColorStop(0, 'rgba(255,255,235,0.9)');
  grd.addColorStop(1, 'rgba(255,160,60,0)');
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(x0, cy - S * 0.07);
  g.lineTo(x0 + len, cy);
  g.lineTo(x0, cy + S * 0.07);
  g.fill();
}

let FRONT = null, SIDE = null;

// A flash group for a muzzle (barrel along +Z). Call .fire() each shot.
export function createMuzzleFlash() {
  FRONT ??= atlas(paintFront);
  SIDE ??= atlas(paintSide);
  const mat = (tex) => {
    const map = tex.clone();
    map.repeat.set(1 / N, 1);
    const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    m.color.setRGB(3.2, 2.6, 2.0); // brighter than white so it glows (bloom)
    return m;
  };
  const group = new THREE.Group();
  const frontMat = mat(FRONT);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), frontMat);
  front.position.z = 0.01;
  const sideMat = mat(SIDE);
  const sideGeo = new THREE.PlaneGeometry(0.34, 0.1).translate(0.17, 0, 0).rotateY(-Math.PI / 2);
  const sideA = new THREE.Mesh(sideGeo, sideMat);
  const sideB = new THREE.Mesh(sideGeo, sideMat);
  sideB.rotation.z = Math.PI / 2;
  group.add(front, sideA, sideB);
  group.visible = false;
  return {
    group,
    // wide: a shotgun's blast, a short round ball of fire about twice as wide as a rifle's.
    fire({ wide = false } = {}) {
      frontMat.map.offset.x = Math.floor(Math.random() * N) / N;
      sideMat.map.offset.x = Math.floor(Math.random() * N) / N;
      group.rotation.z = Math.random() * Math.PI * 2;
      const s = rnd(0.8, 1.25) * (wide ? 2.1 : 1);
      group.scale.set(s, s, rnd(0.75, 1.3) * (wide ? 0.75 : 1));
      group.visible = true;
    },
  };
}
