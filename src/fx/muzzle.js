// Muzzle flash, cartoon style: a flat star seen from the front plus two crossed flame tongues seen from the
// side, in yellow and orange with a black outline (4 painted variants each, one picked at random every
// shot). It pops out bigger than its size and shrinks back to nothing within a few frames.
import * as THREE from 'three';
import { GUN_STYLE } from './style.js';

const N = 4; // variants per atlas
const S = 128; // pixels per variant
const INK = '#141414';
export const FLASH_TIME = 0.09; // s on screen per shot

function atlas(paint) {
  const c = document.createElement('canvas');
  c.width = S * N;
  c.height = S;
  const g = c.getContext('2d');
  g.lineJoin = 'round';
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

function starPath(g, cx, cy, n, r0, r1, rot) {
  g.beginPath();
  for (let k = 0; k < n * 2; k++) {
    const a = rot + (k / (n * 2)) * Math.PI * 2;
    const r = (k % 2 ? r0 : r1) * (k % 2 ? 1 : rnd(0.8, 1.05));
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    k ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.closePath();
}

// Front: an orange star with a yellow star and a pale core inside it.
function paintFront(g, x0, i) {
  const cx = x0 + S / 2, cy = S / 2, n = 6 + (i % 3), rot = rnd(0, Math.PI);
  starPath(g, cx, cy, n, S * 0.2, S * 0.43, rot);
  g.fillStyle = '#ff7a00'; g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
  starPath(g, cx, cy, n, S * 0.13, S * 0.29, rot + Math.PI / n);
  g.fillStyle = '#ffd60a'; g.fill(); g.lineWidth = 3; g.stroke();
  g.beginPath(); g.arc(cx, cy, S * 0.1, 0, Math.PI * 2); g.fillStyle = '#fff8d6'; g.fill();
}

// Side: a flame tongue leaving the barrel (left edge), in three flat layers with an outline.
function paintSide(g, x0) {
  const cy = S / 2;
  const tongue = (len, w) => {
    g.beginPath();
    g.moveTo(x0 + 4, cy - w * 0.5);
    g.quadraticCurveTo(x0 + len * 0.45, cy - w * 1.15, x0 + len, cy + rnd(-4, 4));
    g.quadraticCurveTo(x0 + len * 0.45, cy + w * 1.15, x0 + 4, cy + w * 0.5);
    g.closePath();
  };
  const len = rnd(0.82, 0.96) * S, w = S * rnd(0.26, 0.32);
  tongue(len, w); g.fillStyle = '#ff7a00'; g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
  tongue(len * 0.72, w * 0.62); g.fillStyle = '#ffd60a'; g.fill(); g.lineWidth = 3; g.stroke();
  tongue(len * 0.38, w * 0.32); g.fillStyle = '#fff8d6'; g.fill();
}

let FRONT = null, SIDE = null;

// A flash group for a muzzle (barrel along +Z). Call .fire() each shot and .tick(dt) every frame.
export function createMuzzleFlash() {
  FRONT ??= atlas(paintFront);
  SIDE ??= atlas(paintSide);
  const mat = (tex) => {
    const map = tex.clone();
    map.repeat.set(1 / N, 1);
    return new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: false, fog: false });
  };
  const group = new THREE.Group();
  const frontMat = mat(FRONT);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), frontMat);
  front.position.z = 0.01;
  const sideMat = mat(SIDE);
  const sideGeo = new THREE.PlaneGeometry(0.36, 0.13).translate(0.18, 0, 0).rotateY(-Math.PI / 2);
  const sideA = new THREE.Mesh(sideGeo, sideMat);
  const sideB = new THREE.Mesh(sideGeo, sideMat);
  sideB.rotation.z = Math.PI / 2;
  group.add(front, sideA, sideB);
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
    // wide: a shotgun's blast, a short round ball of fire about twice as wide as a rifle's.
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
