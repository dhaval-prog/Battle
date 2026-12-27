import * as THREE from 'three';
import { LOOK, toonRamp } from './look.js';

// The room's detail and air, on top of the toon look (world/look.js): wear on the floor and dirt low on the
// walls, a wood skirting, a bound edge round the play mat, a poster, a clock and a shelf on the walls, and
// sunbeams through the window and the balcony door with dust drifting in them, and a faint warm haze over
// the far side of the room. None of it is solid: nothing here is walked on or shot.
//
// Sizes are in the room's metres (the room 70.7 across, from wall to wall); DECOR.unit scales them to the room.
export const DECOR = {
  floor: { blot: 0.14, scuff: 0.15, edge: 0.18, skirtShadow: 0.22 }, // (how much each darkens the tiles)
  wall: { dirt: 0.16, height: 7 },
  skirting: { color: 0x5c3f2c, grow: 2.2 },
  rug: { x0: -17.2, x1: 10.2, z0: -20.2, z1: 23.2, width: 0.6, color: 0x2b2f52 },
  beams: { strength: 0.11, door: 0.09, length: 60 },
  dust: { count: 900, opacity: 0.35 },
  haze: { color: 0xe9d6bb, near: 25, far: 125 },
};

const NOISE = `
float dcH(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float dcN(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(dcH(i),dcH(i+vec2(1,0)),f.x), mix(dcH(i+vec2(0,1)),dcH(i+vec2(1,1)),f.x), f.y); }
float dcF(vec2 p){ float a=0.5, s=0.0; for(int k=0;k<5;k++){ s+=a*dcN(p); p=p*2.03+17.1; a*=0.5; } return s; }
`;
// (a copy of a toon material, its colour changed after its texture by body, with the world position vWP)
function patched(mat, key, body, end = '') {
  const m = mat.clone();
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vWP;\n' + NOISE + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n  {' + body + '\n  }').replace('#include <tonemapping_fragment>', '{' + end + '\n}\n#include <tonemapping_fragment>');
  };
  m.customProgramCacheKey = () => key;
  return m;
}
const f = (v) => v.toFixed(3);

export function decorateRoom({ room, scene, half, ext = 0, rug = true }) { // (ext: the room's extra length at the front, world m; rug: the play mat's edge)
  const u = half / 35.35, W = 35.35 * u; // (u: the room's metres to the world's; W: the walls' inner faces)
  const toon = (c, extra = {}) => new THREE.MeshToonMaterial({ color: c, gradientMap: toonRamp(), ...extra });
  const outlineM = new THREE.MeshBasicMaterial({ color: LOOK.outline.color, side: THREE.BackSide });
  const F = DECOR.floor, Wl = DECOR.wall;
  const FLOOR = `
    vec2 p = vWP.xz / ${f(u)};
    float blot = smoothstep(0.52, 0.85, dcF(p*0.07));
    vec2 r1 = mat2(0.8,0.6,-0.6,0.8)*p, r2 = mat2(0.5,-0.87,0.87,0.5)*p;
    float sc = smoothstep(0.66, 0.9, dcF(vec2(r1.x*1.1, r1.y*0.07))) + smoothstep(0.7, 0.92, dcF(vec2(r2.x*1.3, r2.y*0.06)+9.0));
    float dw = min(35.0-abs(p.x), 35.0-abs(p.y));
    float edge = (1.0-smoothstep(0.0, 5.0, dw))*${f(F.edge)} + (1.0-smoothstep(0.0, 1.0, dw))*${f(F.skirtShadow)};
    float wear = blot*${f(F.blot)} + sc*${f(F.scuff)} + edge;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(0.78,0.70,0.60), clamp(wear*2.2, 0.0, 1.0));
    diffuseColor.rgb += (dcF(p*1.7)-0.5)*0.035;
    // (world metres) a path polished paler from the balcony door into the room, scuffed along it
    vec3 W = vWP;
    vec2 pa = W.xz - vec2(30.0, -58.0), ba = vec2(-12.0, 30.0);
    float dp = length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) + (dcF(W.xz * 0.15) - 0.5) * 4.0;
    float path = 1.0 - smoothstep(2.5, 7.0, dp);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.08 + 0.02, path * 0.5);
    diffuseColor.rgb *= 1.0 - path * 0.12 * smoothstep(0.7, 0.9, dcF(vec2(W.x * 2.5, W.z * 0.25)));
    // arcs scratched in the tiles where the TV unit's end was swung out from the wall
    float rr = length(W.xz - vec2(58.5, -33.0)), ang = atan(W.z + 33.0, W.x - 58.5);
    float arcs = smoothstep(0.88, 0.95, dcN(vec2(rr * 7.0, ang * 1.5))) * step(W.z, -33.2) * (1.0 - smoothstep(14.0, 17.0, rr)) * smoothstep(9.0, 11.0, rr);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.25 + 0.04, arcs * 0.6);
    // the floor darker against the back sofa's end, where it stands
    float foot = step(5.3, W.x) * (1.0 - smoothstep(0.0, 2.4, W.x - 5.3)) * step(W.z, -27.8) * step(-52.6, W.z);
    diffuseColor.rgb *= 1.0 - foot * 0.3;`;
  // The glazed tiles mirror the window and the balcony door (a soft reflection, stronger at grazing angles).
  const FLOOR_END = `
    vec3 Vd = normalize(vWP - cameraPosition), R = reflect(Vd, vec3(0.0, 1.0, 0.0));
    if (R.z < -0.05) {
      float t = (-60.6 - vWP.z) / R.z; vec3 H = vWP + R * t;
      float win = smoothstep(-37.3, -35.0, H.x) * (1.0 - smoothstep(8.0, 10.3, H.x)) * smoothstep(20.4, 23.5, H.y) * (1.0 - smoothstep(54.0, 57.0, H.y)) * smoothstep(0.4, 1.1, abs(H.x + 13.5));
      float door = smoothstep(21.6, 24.0, H.x) * (1.0 - smoothstep(36.0, 38.5, H.x)) * smoothstep(0.7, 3.0, H.y) * (1.0 - smoothstep(52.5, 55.7, H.y)) * smoothstep(0.4, 1.1, abs(H.x - 31.0));
      float fres = 0.05 + 0.6 * pow(1.0 - abs(Vd.y), 5.0);
      gl_FragColor.rgb += vec3(1.0, 0.93, 0.82) * max(win, door) * exp(-t * 0.012) * fres * 0.45 * (0.75 + 0.25 * dcN(vWP.xz * 0.6));
    }`;
  const WALL = `
    vec3 q = vWP / ${f(u)};
    float along = q.x + q.z;
    float low = 1.0 - smoothstep(0.0, ${f(Wl.height)}, q.y + (dcF(vec2(along*0.15, 0.0))-0.5)*2.5);
    float d = low*(${f(Wl.dirt)} + 0.12*dcF(vec2(along*0.35, q.y*0.6)));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(0.72,0.64,0.55), clamp(d*2.0, 0.0, 1.0));
    diffuseColor.rgb *= 1.0 - 0.04*smoothstep(0.55, 0.8, dcF(vec2(along, q.y)*0.12));
    // (world metres) darker into the room's corners and up under the ceiling; hand marks round the light switch
    // and by the balcony door's edge
    vec3 W = vWP;
    float dc = min(min(length(W.xz - vec2(-58.9, -58.9)), length(W.xz - vec2(58.9, -58.9))), min(length(W.xz - vec2(-58.9, 78.6)), length(W.xz - vec2(58.9, 78.6))));
    float ao = (1.0 - smoothstep(0.0, 10.0, dc)) * 0.2 + smoothstep(61.0, 68.7, W.y) * 0.12;
    float sw = step(W.x, -58.0) * (1.0 - smoothstep(1.5, 4.0, length(vec2(W.z - 14.7, (W.y - 29.5) * 0.8))));
    float dr = step(W.z, -58.0) * (1.0 - smoothstep(0.0, 2.5, abs(W.x - 41.0))) * (1.0 - smoothstep(3.0, 7.0, abs(W.y - 27.0)));
    float sm = max(sw, dr) * smoothstep(0.42, 0.75, dcF(W.xy * 0.9 + W.zz * 0.9));
    diffuseColor.rgb *= 1.0 - ao - sm * 0.2;`;
  const done = new Map();
  const swap = (o, key, body, end) => { o.material = done.get(o.material) ?? done.set(o.material, patched(o.material, key, body, end)).get(o.material); };
  const skirt = toon(DECOR.skirting.color);
  room.traverse((o) => {
    if (!o.isMesh) return;
    if (/^(tile_|grout_bed)/.test(o.name)) swap(o, 'decor-floor', FLOOR, FLOOR_END);
    else if (/^(left_wall|right_wall|front_wall|back_wall_(left|right|below_window|pier))$/.test(o.name)) swap(o, 'decor-wall', WALL);
    else if (/^skirting_/.test(o.name)) { o.material = skirt; o.scale.y *= DECOR.skirting.grow; o.castShadow = true; }
  });

  const add = (o) => { o.traverse((c) => { if (c.isMesh) c.userData.ghost = true; }); scene.add(o); return o; };
  // The play mat's bound edge, and a soft dark shadow round it on the tiles.
  if (rug) {
    const R = DECOR.rug, bw = R.width * u, g = new THREE.Group(), m = toon(R.color);
    const x0 = R.x0 * u, x1 = R.x1 * u, z0 = R.z0 * u, z1 = R.z1 * u;
    for (const [x, z, w, d] of [[(x0 + x1) / 2, z0, x1 - x0 + bw, bw], [(x0 + x1) / 2, z1, x1 - x0 + bw, bw], [x0, (z0 + z1) / 2, bw, z1 - z0], [x1, (z0 + z1) / 2, bw, z1 - z0]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14 * u, d), m); b.position.set(x, 0.07 * u, z); b.receiveShadow = true; g.add(b);
    }
    const c = document.createElement('canvas'); c.width = 256; c.height = 384; const x = c.getContext('2d');
    x.fillStyle = 'rgba(40,25,15,0.55)'; x.filter = 'blur(6px)'; x.fillRect(8, 8, 240, 368); x.filter = 'none'; x.clearRect(22, 22, 212, 340);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 + 4 * u, z1 - z0 + 4 * u), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.set((x0 + x1) / 2, 0.03 * u, (z0 + z1) / 2); g.add(sh);
    add(g);
  }

  // On the walls: a poster over the side sofa, a clock over the TV, a shelf beside it, a print on the front wall.
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const framed = (w, h, d, tex, frame) => {
    const g = new THREE.Group();
    const fr = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon(frame)); fr.castShadow = true; g.add(fr);
    g.add(new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, h + 0.35, d + 0.2), outlineM));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.88, h * 0.9), toon(0xffffff, { map: tex })); face.position.z = d / 2 + 0.02; g.add(face);
    return g;
  };
  const props = []; // (the things on the walls: culled whole, world/scenery.js)
  const place = (o, x, y, z, ry) => { o.scale.setScalar(u); o.position.set(x * u, y * u, z * u); o.rotation.y = ry; add(o); props.push(o); };
  place(framed(9, 13, 0.4, canvasTex(512, 720, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#f6b26b'); gr.addColorStop(0.55, '#e0685a'); gr.addColorStop(1, '#5b3a6e'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.fillStyle = '#ffe9b8'; x.beginPath(); x.arc(w / 2, h * 0.42, 120, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#3c2a55'; x.beginPath(); x.moveTo(0, h * 0.62); x.lineTo(w * 0.3, h * 0.4); x.lineTo(w * 0.55, h * 0.58); x.lineTo(w * 0.75, h * 0.45); x.lineTo(w, h * 0.6); x.lineTo(w, h); x.lineTo(0, h); x.fill();
    x.fillStyle = '#2a1d3d'; x.beginPath(); x.moveTo(0, h * 0.75); x.lineTo(w * 0.4, h * 0.6); x.lineTo(w, h * 0.78); x.lineTo(w, h); x.lineTo(0, h); x.fill();
    x.fillStyle = '#fff3d6'; x.textAlign = 'center'; x.font = 'bold 64px sans-serif'; x.fillText('SUMMIT', w / 2, h * 0.9); x.font = '28px sans-serif'; x.fillText('EST. 1987', w / 2, h * 0.95);
  }), 0x2b2b2b), -34.75, 24, 6, Math.PI / 2);
  place(framed(14, 10, 0.4, canvasTex(720, 512, (x, w, h) => {
    x.fillStyle = '#2f5d62'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 5; i++) { x.fillStyle = i % 2 ? '#f2e3c6' : '#e9a65a'; x.beginPath(); x.arc(110 + i * 125, h * 0.45, 40 + (i % 2) * 18, 0, Math.PI * 2); x.fill(); }
    x.fillStyle = '#f2e3c6'; x.textAlign = 'center'; x.font = 'bold 56px sans-serif'; x.fillText('PHASES', w / 2, h * 0.85);
  }), 0xd9c4a0), 18, 22, 34.75 + ext / u, Math.PI);
  {
    const clk = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.7, 48), toon(0xb5452f)); rim.rotation.x = Math.PI / 2; rim.castShadow = true; clk.add(rim);
    const ol = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 0.8, 48), outlineM); ol.rotation.x = Math.PI / 2; clk.add(ol);
    const hands = canvasTex(512, 512, (x) => {
      x.fillStyle = '#fbf6ea'; x.fillRect(0, 0, 512, 512); x.strokeStyle = '#2a1c16'; x.lineCap = 'round';
      for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, big = i % 5 === 0, r0 = big ? 190 : 210; x.lineWidth = big ? 12 : 4; x.beginPath(); x.moveTo(256 + Math.sin(a) * r0, 256 - Math.cos(a) * r0); x.lineTo(256 + Math.sin(a) * 232, 256 - Math.cos(a) * 232); x.stroke(); }
    });
    const face = new THREE.Mesh(new THREE.CircleGeometry(3.0, 48), toon(0xffffff, { map: hands })); face.position.z = 0.37; clk.add(face);
    // (the hands: the real time of day, the second hand sweeping)
    const hand = (len, wd, col, z) => { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(wd, len + 0.25, 0.04), new THREE.MeshBasicMaterial({ color: col })); m.position.y = len / 2 - 0.25; g.add(m); g.position.z = z; clk.add(g); return g; };
    clk.userData.hands = [hand(1.4, 0.18, 0x2a1c16, 0.4), hand(2.05, 0.12, 0x2a1c16, 0.43), hand(2.25, 0.05, 0xc0392b, 0.46)];
    const pin = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), new THREE.MeshBasicMaterial({ color: 0x2a1c16 })); pin.position.z = 0.48; clk.add(pin);
    place(clk, 34.6, 30, -5, -Math.PI / 2);
    var clock = clk;
  }
  {
    const sh = new THREE.Group(), wood = toon(0x8a5a36);
    const plank = new THREE.Mesh(new THREE.BoxGeometry(16, 0.6, 3), wood); plank.castShadow = plank.receiveShadow = true; sh.add(plank);
    sh.add(new THREE.Mesh(new THREE.BoxGeometry(16.3, 0.9, 3.3), outlineM));
    for (const x of [-6, 6]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.2, 2.4), toon(0x2b2b2b)); b.position.set(x, -1.3, -0.2); b.castShadow = true; sh.add(b); }
    const cols = [0xc0392b, 0x2e6f95, 0xe2b04a, 0x3f7d4f, 0x7a4b8c, 0xd9d2c2, 0x2b2f52];
    let x = -7.2;
    for (let i = 0; i < 7; i++) {
      const hgt = 2.6 + (i * 37 % 10) / 10 * 1.4, wd = 0.6 + (i * 13 % 5) / 10;
      const bk = new THREE.Mesh(new THREE.BoxGeometry(wd, hgt, 2.2), toon(cols[i])); bk.position.set(x + wd / 2, 0.3 + hgt / 2, 0);
      if (i === 6) { bk.rotation.z = -0.35; bk.position.x += 0.5; bk.position.y -= 0.1; } // (the last one leaning)
      bk.castShadow = true; sh.add(bk); x += wd + 0.08;
    }
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.7, 1.6, 20), toon(0xd8d2c4)); pot.position.set(3.5, 1.1, 0); pot.castShadow = true; sh.add(pot);
    const leafM = toon(0x4f8a4b);
    for (let i = 0; i < 9; i++) {
      const lf = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8), leafM), a = i / 9 * Math.PI * 2;
      lf.scale.set(0.6, 1.4, 0.6); lf.position.set(3.5 + Math.cos(a) * 0.6, 2.6 + (i % 3) * 0.35, Math.sin(a) * 0.6); lf.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6); lf.castShadow = true; sh.add(lf);
    }
    const pic = framed(2.4, 3, 0.3, canvasTex(128, 160, (c, w, h) => { c.fillStyle = '#9cc3d5'; c.fillRect(0, 0, w, h); c.fillStyle = '#f4e3b1'; c.beginPath(); c.arc(64, 60, 26, 0, 7); c.fill(); c.fillStyle = '#4f7a5a'; c.fillRect(0, 110, w, 50); }), 0x2b2b2b);
    pic.position.set(6.2, 1.8, -0.3); pic.rotation.x = -0.12; sh.add(pic);
    place(sh, 33.3, 15, 22, -Math.PI / 2);
  }

  // The sunbeams: from the window and the glass door, along the sun's light (LOOK.sun) to the floor, faint and
  // fading along their length (added on top, so they only ever brighten).
  const L = new THREE.Vector3(...LOOK.sun.offset).negate().normalize();
  const beamM = (s) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uS: { value: s } },
    vertexShader: 'attribute float t; varying float vT; void main(){ vT = t; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uS; varying float vT; void main(){ float a = uS*(1.0-vT)*(1.0-vT)*smoothstep(0.0, 0.08, vT+0.02); gl_FragColor = vec4(vec3(1.0, 0.86, 0.62)*a, 1.0); }',
  });
  const beam = (x0, x1, y0, y1, s) => {
    const z = -35.2 * u, len = DECOR.beams.length * u, c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([a, b]) => [a * u, b * u]);
    const P = (cx, cy, t) => { const k = Math.max(0, cy - 0.05 * u) / -L.y; return new THREE.Vector3(cx, cy, z).addScaledVector(L, Math.min(k, t * len)); };
    const pos = [], tv = [];
    for (let i = 0; i < 4; i++) {
      const a = c[i], b = c[(i + 1) % 4], q = [P(a[0], a[1], 0), P(b[0], b[1], 0), P(b[0], b[1], 1), P(a[0], a[1], 1)];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k].x, q[k].y, q[k].z); tv.push(k >= 2 ? 1 : 0); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('t', new THREE.Float32BufferAttribute(tv, 1));
    const m = new THREE.Mesh(geo, beamM(s)); m.frustumCulled = false; m.renderOrder = 5; m.userData.ghost = true; scene.add(m);
  };
  const B = DECOR.beams;
  beam(-22, -8, 12.5, 34, B.strength); beam(-8, 6, 12.5, 34, B.strength); beam(13.5, 23, 0.5, 33, B.door);

  // Dust in the beams: each mote drifts slowly round its place (in the shader: uT, the time).
  const N = DECOR.dust.count, pos = new Float32Array(N * 3), sz = new Float32Array(N), seed = new Float32Array(N), v = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const door = Math.random() < 0.3;
    const x = door ? 13.5 + Math.random() * 9.5 : -22 + Math.random() * 28, y = door ? 1 + Math.random() * 32 : 12.5 + Math.random() * 21.5;
    v.set(x, y, -35).addScaledVector(L, Math.pow(Math.random(), 1.4) * (y / -L.y) * 0.95);
    v.x += (Math.random() - 0.5) * 1.5; v.y += (Math.random() - 0.5) * 1.5;
    pos.set([v.x * u, v.y * u, v.z * u], i * 3); sz[i] = (0.05 + Math.random() * 0.09) * u; seed[i] = Math.random();
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); dg.setAttribute('sz', new THREE.BufferAttribute(sz, 1)); dg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const dustM = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uU: { value: u }, uPx: { value: 900 } },
    vertexShader: `attribute float sz; attribute float seed; uniform float uT, uU, uPx;
      void main(){ float s = seed*6.283;
        vec3 p = position + vec3(sin(uT*0.21+s*3.0), sin(uT*0.13+s*5.0)*1.3, cos(uT*0.17+s*7.0))*0.8*uU;
        vec4 mv = modelViewMatrix*vec4(p, 1.0); gl_PointSize = sz*uPx/max(1.0, -mv.z); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `void main(){ float a = smoothstep(0.5, 0.0, length(gl_PointCoord-0.5)); gl_FragColor = vec4(vec3(1.0, 0.92, 0.75)*a*${f(DECOR.dust.opacity)}, 1.0); }`,
  });
  const dust = new THREE.Points(dg, dustM); dust.frustumCulled = false; scene.add(dust);

  // The haze: only while the camera is in the room (in the sky, on the drop, there's none; the fog's distances
  // moved out of reach, not the fog taken away, so no material is compiled again).
  const H = DECOR.haze, fog = new THREE.Fog(H.color, H.near * u, H.far * u);
  scene.fog = fog;
  let t = 0;
  return {
    props,
    update(dt, camera, renderer) {
      t += dt; dustM.uniforms.uT.value = t;
      if (renderer) dustM.uniforms.uPx.value = 900 * renderer.getPixelRatio() * (renderer.domElement.height / renderer.getPixelRatio()) / 720;
      const p = camera.position, inside = Math.abs(p.x) < W + 2 && p.z > -W - 2 && p.z < W + ext + 2 && p.y < 41 * u;
      fog.near = inside ? H.near * u : 1e7; fog.far = inside ? H.far * u : 1e7 + 1;
      const d = new Date(), hr = (d.getHours() % 12) + d.getMinutes() / 60, mn = d.getMinutes() + d.getSeconds() / 60, sc = d.getSeconds() + d.getMilliseconds() / 1000;
      const [h, m, s] = clock.userData.hands;
      h.rotation.z = -hr / 12 * Math.PI * 2; m.rotation.z = -mn / 60 * Math.PI * 2; s.rotation.z = -sc / 60 * Math.PI * 2;
    },
  };
}
