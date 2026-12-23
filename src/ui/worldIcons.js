// The in-world icons for cover and the rope (main.js updateCoverMarks / updateHookMarks), drawn on canvases in the
// HUD's own ink (ui/hudPro.css): white outlines, slanted, a navy shadow under them. Cover is always a shield, the
// rope always a hook (a three-pronged claw), so the two are never mixed up. Each is cached by its look.
import * as THREE from 'three';

export const ICON_INK = { navy: '#10172a', white: '#ffffff', skew: -0.18 };
// The colours: cover (full: green, half: yellow, flanked: red), the rope (clean swing: cyan, a pull up a wall:
// orange, blocked: red, out of reach: grey), the dash chevrons (blue).
export const ICON_COL = { full: '#4ade80', half: '#facc15', flank: '#ff4d4d', clean: '#38e1ff', pull: '#ffa53a', blocked: '#ff4d4d', far: '#9aa3b2', dash: '#8fd4ff', next: '#c6f6ff' };

const cache = new Map();
function make(key, w, h, draw) {
  let t = cache.get(key);
  if (t) return t;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  g.lineJoin = 'round'; g.lineCap = 'round';
  draw(g, w, h);
  t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
  cache.set(key, t);
  return t;
}
// A shape drawn three times: the navy shadow (offset), the white outline, then the fill.
function inked(g, path, fill, lw = 7) {
  g.save(); g.translate(4, 5); path(g); g.lineWidth = lw + 4; g.strokeStyle = ICON_INK.navy; g.stroke(); g.fillStyle = ICON_INK.navy; g.fill(); g.restore();
  path(g); g.lineWidth = lw; g.strokeStyle = ICON_INK.white; g.stroke(); g.fillStyle = fill; g.fill();
}
function label(g, text, x, y, size = 30) {
  g.font = `italic 800 ${size}px 'HudSaira', system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 7; g.strokeStyle = ICON_INK.navy; g.strokeText(text, x, y); g.fillStyle = ICON_INK.white; g.fillText(text, x, y);
}
const slant = (g, cx, cy) => { g.translate(cx, cy); g.transform(1, 0, ICON_INK.skew, 1, 0, 0); g.translate(-cx, -cy); };

// Cover: a shield with one wall bar (half cover: crouch behind it) or two stacked (full cover: stands you up).
export function shieldIcon(color, bars, text = '') {
  return make(`shield|${color}|${bars}|${text}`, 128, 168, (g) => {
    g.save(); slant(g, 64, 64);
    inked(g, (c) => { c.beginPath(); c.moveTo(64, 10); c.lineTo(108, 24); c.quadraticCurveTo(108, 92, 64, 118); c.quadraticCurveTo(20, 92, 20, 24); c.closePath(); }, color);
    // (the wall bars, navy on the shield)
    g.fillStyle = ICON_INK.navy;
    if (bars >= 2) { g.fillRect(40, 44, 48, 13); g.fillRect(40, 64, 48, 13); } else g.fillRect(40, 64, 48, 13);
    g.restore();
    if (text) label(g, text, 64, 146);
  });
}
// Cover's softer look (the in-world shield, main.js updateCoverIcon): a see-through shield, a fine light outline
// and a soft glow round it in its colour, no ink shadow or slant: it sits in the scene rather than on it.
export function softShieldIcon(color, bars, text = '') {
  return make(`sshield|${color}|${bars}|${text}`, 128, 168, (g) => {
    const path = (c) => { c.beginPath(); c.moveTo(64, 14); c.lineTo(104, 26); c.quadraticCurveTo(104, 90, 64, 114); c.quadraticCurveTo(24, 90, 24, 26); c.closePath(); };
    g.save(); g.shadowColor = color; g.shadowBlur = 18; path(g); g.fillStyle = hexA(color, 0.28); g.fill(); g.restore();
    const gr = g.createLinearGradient(0, 14, 0, 114); gr.addColorStop(0, hexA(color, 0.55)); gr.addColorStop(1, hexA(color, 0.18));
    path(g); g.fillStyle = gr; g.fill();
    path(g); g.lineWidth = 3.5; g.strokeStyle = 'rgba(255,255,255,.85)'; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.8)';
    const bar = (y) => { g.beginPath(); g.roundRect?.(42, y, 44, 9, 4) ?? g.rect(42, y, 44, 9); g.fill(); };
    if (bars >= 2) { bar(46); bar(64); } else bar(64);
    if (text) { g.font = "italic 700 24px 'HudSaira', system-ui, sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 6; g.fillStyle = '#fff'; g.fillText(text, 64, 146); }
  });
}
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
// The rope: a grappling hook, a shank and three tines. lock: out of reach (a padlock on it); up: a pull up a wall
// (an arrow up beside it); next: the next hook to chain to, mid-swing.
export function hookIcon(color, { text = '', lock = false, up = false, next = false } = {}) {
  return make(`hook|${color}|${text}|${lock}|${up}|${next}`, 128, 168, (g) => {
    g.save(); slant(g, 64, 64);
    // (a disc behind it, so it reads over leaves and walls)
    inked(g, (c) => { c.beginPath(); c.arc(64, 62, 46, 0, Math.PI * 2); }, 'rgba(16,23,42,.55)', 6);
    g.strokeStyle = ICON_INK.navy; g.lineWidth = 15; claw(g); g.stroke();
    g.strokeStyle = color; g.lineWidth = 8; claw(g); g.stroke();
    if (lock) {
      g.fillStyle = ICON_INK.navy; g.fillRect(70, 62, 36, 30); g.fillStyle = '#e5e7eb'; g.fillRect(74, 66, 28, 22);
      g.strokeStyle = '#e5e7eb'; g.lineWidth = 5; g.beginPath(); g.arc(88, 62, 9, Math.PI, 0); g.stroke();
    }
    if (up) { inked(g, (c) => { c.beginPath(); c.moveTo(100, 30); c.lineTo(118, 52); c.lineTo(108, 52); c.lineTo(108, 74); c.lineTo(92, 74); c.lineTo(92, 52); c.lineTo(82, 52); c.closePath(); }, ICON_COL.pull, 4); }
    g.restore();
    if (next) label(g, 'NEXT', 64, 146, 26);
    else if (text) label(g, text, 64, 146);
  });
}
function claw(g) {
  g.beginPath();
  g.moveTo(64, 26); g.lineTo(64, 84); // the shank
  g.moveTo(64, 84); g.quadraticCurveTo(36, 86, 34, 60); // left tine
  g.moveTo(64, 84); g.quadraticCurveTo(92, 86, 94, 60); // right tine
  g.moveTo(64, 84); g.lineTo(64, 96); // the middle one, toward the viewer
  g.moveTo(54, 30); g.lineTo(74, 30); // the eye's bar
}
// In cover: a chevron to the next cover left (‹) or right (›), its distance under it.
export function chevronIcon(dir, text) {
  return make(`chev|${dir}|${text}`, 128, 150, (g) => {
    g.save(); slant(g, 64, 56);
    const s = dir < 0 ? -1 : 1;
    for (const ox of [-14, 14]) inked(g, (c) => { c.beginPath(); c.moveTo(64 + ox - 14 * s, 22); c.lineTo(64 + ox + 16 * s, 56); c.lineTo(64 + ox - 14 * s, 90); c.lineTo(64 + ox - 26 * s, 90); c.lineTo(64 + ox + 4 * s, 56); c.lineTo(64 + ox - 26 * s, 22); c.closePath(); }, ICON_COL.dash, 5);
    g.restore();
    label(g, text, 64, 126, 28);
  });
}
// Where the swing lets you down: a circle on the floor with an arrow down into it.
export function landIcon(color) {
  return make(`land|${color}`, 128, 128, (g) => {
    g.lineWidth = 12; g.strokeStyle = ICON_INK.navy; g.beginPath(); g.arc(64, 64, 50, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 7; g.strokeStyle = color; g.beginPath(); g.arc(64, 64, 50, 0, Math.PI * 2); g.stroke();
    inked(g, (c) => { c.beginPath(); c.moveTo(64, 92); c.lineTo(88, 62); c.lineTo(72, 62); c.lineTo(72, 30); c.lineTo(56, 30); c.lineTo(56, 62); c.lineTo(40, 62); c.closePath(); }, color, 5);
  });
}
// The floor chevron at the end of the path to a cover (a flat arrow head, drawn on the floor).
export function floorArrowIcon(color) {
  return make(`farrow|${color}`, 128, 128, (g) => {
    inked(g, (c) => { c.beginPath(); c.moveTo(64, 14); c.lineTo(112, 92); c.lineTo(64, 70); c.lineTo(16, 92); c.closePath(); }, color, 6);
  });
}
// A lock-on ring that closes in on an icon (drawn scaled from 2x down to 1x over LOCK.t s).
export function lockRingTex() {
  return make('lockring', 128, 128, (g) => {
    g.lineWidth = 10; g.strokeStyle = ICON_INK.navy; g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 5; g.strokeStyle = ICON_INK.white; g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2); g.stroke();
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; g.beginPath(); g.moveTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44); g.lineTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62); g.stroke(); }
  });
}
// A sprite for one of these, drawn over everything and kept a steady size on screen by the caller.
export function iconSprite(tex, center = [0.5, 0.62]) {
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
  m.center.set(center[0], center[1]); m.renderOrder = 8; m.visible = false;
  return m;
}
export function setIcon(sprite, tex) { if (sprite.material.map !== tex) { sprite.material.map = tex; sprite.material.needsUpdate = true; } }
