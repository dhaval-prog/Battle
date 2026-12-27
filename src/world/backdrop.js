// The town's skyline, framed: the room is the town's backdrop (it's a model town on the living-room floor), so the
// city past its edge is a big framed print on the room's back wall above it: a hazy far range, the city's towers,
// one landmark (a needle with a disc near its top), the nearer rooftops with water tanks and aerials, lit windows,
// birds; painted in the town's watercolour way. Its frame is wood, a little light falls on it from above. Seen
// only (the walls are already solid).
//   buildSkylinePrint(scene, { x, y, z, w, h, yaw, dusk }) -> THREE.Group (its foot-middle at x, y, z; facing +z
//   turned by yaw)
import * as THREE from 'three';

export const SKYLINE = { px: 2048, aspect: 2.2, frame: 0.045, mat: 0.06, seed: 23 }; // (frame and mat: of its width)

function seeded(s) { return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

export function skylineCanvas({ dusk = 0, px = SKYLINE.px } = {}) {
  const W = px, H = Math.round(px / SKYLINE.aspect), c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), rnd = seeded(SKYLINE.seed), k = W / 2048;
  // the sky: warm low, cooler high (deeper at dusk), a soft sun low on the left
  const sky = x.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, dusk ? '#6c78b8' : '#9cc0e8'); sky.addColorStop(0.55, dusk ? '#e8a27a' : '#f2dcc0'); sky.addColorStop(1, dusk ? '#f6c890' : '#f8ead6');
  x.fillStyle = sky; x.fillRect(0, 0, W, H);
  const sun = x.createRadialGradient(W * 0.2, H * 0.62, 0, W * 0.2, H * 0.62, H * 0.5); sun.addColorStop(0, 'rgba(255,240,210,0.9)'); sun.addColorStop(0.15, 'rgba(255,220,170,0.45)'); sun.addColorStop(1, 'rgba(255,220,170,0)');
  x.fillStyle = sun; x.fillRect(0, 0, W, H);
  // clouds: soft streaks
  for (let i = 0; i < 14; i++) { const cx = rnd() * W, cy = H * (0.08 + rnd() * 0.35), g = x.createRadialGradient(cx, cy, 0, cx, cy, 160 * k); g.addColorStop(0, 'rgba(255,250,245,0.35)'); g.addColorStop(1, 'rgba(255,250,245,0)'); x.save(); x.translate(cx, cy); x.scale(3, 0.5); x.translate(-cx, -cy); x.fillStyle = g; x.fillRect(cx - 160 * k, cy - 160 * k, 320 * k, 320 * k); x.restore(); }
  // a layer of towers along a baseline: each a box (some stepped, some with a spire), windows lit or not
  const layer = (base, hMin, hMax, wMin, wMax, col, lit, haze) => {
    let px0 = -20 * k;
    while (px0 < W + 20 * k) {
      const w = (wMin + rnd() * (wMax - wMin)) * k, h = (hMin + rnd() * (hMax - hMin)) * k, top = base - h;
      x.fillStyle = col; x.fillRect(px0, top, w, h + 2);
      if (rnd() < 0.35) { const sw = w * (0.4 + rnd() * 0.3), sh = h * (0.1 + rnd() * 0.15); x.fillRect(px0 + (w - sw) / 2, top - sh, sw, sh + 1); }
      if (rnd() < 0.2) x.fillRect(px0 + w / 2 - 1.5 * k, top - 40 * k, 3 * k, 40 * k);
      if (lit) for (let yy = top + 8 * k; yy < base - 6 * k; yy += 11 * k) for (let xx = px0 + 5 * k; xx < px0 + w - 6 * k; xx += 9 * k) {
        if (rnd() < lit) { x.fillStyle = dusk ? `rgba(255,${200 + rnd() * 40},${120 + rnd() * 60},${0.6 + rnd() * 0.4})` : `rgba(255,255,255,${0.12 + rnd() * 0.15})`; x.fillRect(xx, yy, 4 * k, 6 * k); }
      }
      x.fillStyle = col;
      px0 += w + (rnd() < 0.3 ? rnd() * 20 * k : 0);
    }
    if (haze) { const g = x.createLinearGradient(0, base - hMax * k, 0, base); g.addColorStop(0, 'rgba(255,240,220,0)'); g.addColorStop(1, `rgba(255,236,214,${haze})`); x.fillStyle = g; x.fillRect(0, base - hMax * k, W, hMax * k); }
  };
  // the far hills
  x.fillStyle = dusk ? '#8a8ab0' : '#a9b8cc'; x.beginPath(); x.moveTo(0, H * 0.7);
  for (let i = 0; i <= 40; i++) x.lineTo((i / 40) * W, H * (0.58 + 0.06 * Math.sin(i * 0.7) + 0.03 * Math.sin(i * 2.3)));
  x.lineTo(W, H); x.lineTo(0, H); x.fill();
  layer(H * 0.78, 80, 260, 40, 110, dusk ? '#7e7ea6' : '#a4b2c6', dusk ? 0.25 : 0, 0.35);
  // the landmark: a needle with a disc near its top (an original tower)
  { const tx = W * 0.63, base = H * 0.8, top = H * 0.08;
    x.fillStyle = dusk ? '#5c5c84' : '#7c8aa4';
    x.beginPath(); x.moveTo(tx - 26 * k, base); x.lineTo(tx - 7 * k, top + 120 * k); x.lineTo(tx + 7 * k, top + 120 * k); x.lineTo(tx + 26 * k, base); x.fill();
    x.beginPath(); x.ellipse(tx, top + 130 * k, 60 * k, 18 * k, 0, 0, 7); x.fill(); x.fillRect(tx - 34 * k, top + 112 * k, 68 * k, 16 * k);
    x.fillRect(tx - 3 * k, top, 6 * k, 120 * k);
    x.fillStyle = dusk ? '#ffd890' : 'rgba(255,255,255,0.4)'; for (let i = -4; i <= 4; i++) x.fillRect(tx + i * 12 * k - 3 * k, top + 126 * k, 6 * k, 5 * k);
    x.fillStyle = '#ff5040'; x.beginPath(); x.arc(tx, top, 5 * k, 0, 7); x.fill(); }
  layer(H * 0.86, 120, 330, 50, 130, dusk ? '#5e5a7a' : '#8a92a6', dusk ? 0.35 : 0.05, 0.25);
  // the near rooftops: lower blocks, water tanks and aerials on them
  { let px0 = -10 * k; const base = H; x.fillStyle = dusk ? '#3e3646' : '#5e6070';
    while (px0 < W) {
      const w = (70 + rnd() * 120) * k, h = (90 + rnd() * 110) * k, top = base - h; x.fillRect(px0, top, w, h);
      if (rnd() < 0.5) { x.fillRect(px0 + w * 0.2, top - 26 * k, 30 * k, 22 * k); x.fillRect(px0 + w * 0.2 + 4 * k, top - 6 * k, 3 * k, 6 * k); x.fillRect(px0 + w * 0.2 + 23 * k, top - 6 * k, 3 * k, 6 * k); }
      if (rnd() < 0.5) { x.fillRect(px0 + w * 0.7, top - 50 * k, 2 * k, 50 * k); x.fillRect(px0 + w * 0.7 - 14 * k, top - 40 * k, 30 * k, 2 * k); x.fillRect(px0 + w * 0.7 - 10 * k, top - 30 * k, 22 * k, 2 * k); }
      for (let yy = top + 14 * k; yy < base - 10 * k; yy += 22 * k) for (let xx = px0 + 10 * k; xx < px0 + w - 14 * k; xx += 20 * k) { if (rnd() < (dusk ? 0.45 : 0.1)) { x.fillStyle = dusk ? 'rgba(255,214,150,0.9)' : 'rgba(220,230,240,0.35)'; x.fillRect(xx, yy, 8 * k, 11 * k); x.fillStyle = dusk ? '#3e3646' : '#5e6070'; } }
      px0 += w;
    } }
  // power lines across the front, birds
  x.strokeStyle = 'rgba(30,26,30,0.7)'; x.lineWidth = 2 * k;
  for (const yy of [0.72, 0.75]) { x.beginPath(); x.moveTo(0, H * yy); x.quadraticCurveTo(W / 2, H * (yy + 0.06), W, H * yy); x.stroke(); }
  x.strokeStyle = 'rgba(40,36,40,0.8)'; x.lineWidth = 2.5 * k;
  for (let i = 0; i < 9; i++) { const bx = W * (0.35 + rnd() * 0.4), by = H * (0.15 + rnd() * 0.2), s = (6 + rnd() * 6) * k; x.beginPath(); x.moveTo(bx - s, by - s * 0.4); x.quadraticCurveTo(bx - s * 0.4, by - s * 0.6, bx, by); x.quadraticCurveTo(bx + s * 0.4, by - s * 0.6, bx + s, by - s * 0.4); x.stroke(); }
  // paper grain: speckle and a soft vignette (watercolour paper)
  for (let i = 0; i < 9000 * k; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? 255 : 120},${rnd() < 0.5 ? 250 : 110},${rnd() < 0.5 ? 240 : 100},0.05)`; x.fillRect(rnd() * W, rnd() * H, 2 * k, 2 * k); }
  const v = x.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.62); v.addColorStop(0, 'rgba(80,60,40,0)'); v.addColorStop(1, 'rgba(80,60,40,0.25)'); x.fillStyle = v; x.fillRect(0, 0, W, H);
  return c;
}

export function buildSkylinePrint(scene, { x = 0, y = 0, z = 0, w = 40, yaw = 0, dusk = 0, px = SKYLINE.px } = {}) {
  const S = SKYLINE, h = w / S.aspect, fr = w * S.frame, mt = w * S.mat, g = new THREE.Group(); g.name = 'skyline_print';
  const tex = new THREE.CanvasTexture(skylineCanvas({ dusk, px })); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const print = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.92, 0.9, 0.88) }));
  print.position.set(0, h / 2 + mt + fr, 0.06 * w / 40); g.add(print);
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(w + mt * 2, h + mt * 2), new THREE.MeshToonMaterial({ color: 0xf2ece0 }));
  mat.position.set(0, h / 2 + mt + fr, 0.04 * w / 40); g.add(mat);
  const wood = new THREE.MeshToonMaterial({ color: 0x5a3c26 }), W2 = w + mt * 2 + fr * 2, H2 = h + mt * 2 + fr * 2, d = fr * 0.8;
  for (const [bw, bh, bx, by] of [[W2, fr, 0, fr / 2], [W2, fr, 0, H2 - fr / 2], [fr, H2, -W2 / 2 + fr / 2, H2 / 2], [fr, H2, W2 / 2 - fr / 2, H2 / 2]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, d), wood); b.position.set(bx, by, d / 2); b.castShadow = true; g.add(b);
  }
  // a little picture light over it
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(fr * 0.25, fr * 0.25, w * 0.3, 12), new THREE.MeshToonMaterial({ color: 0x8a7a50 }));
  lamp.rotation.z = Math.PI / 2; lamp.position.set(0, H2 + fr * 0.6, fr * 1.6); g.add(lamp);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, h * 0.7), new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.08 + 0.12 * dusk, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.set(0, H2 - h * 0.35 - fr, 0.08 * w / 40); g.add(glow);
  g.position.set(x, y, z); g.rotation.y = yaw;
  g.traverse((o) => { o.userData.ghost = true; });
  scene.add(g);
  return g;
}
