// The materials the town's code-built structures share (the bridge, the deck, the water tower, the courtyard's
// walls and what's in it, the wing's roof): one toon material coloured per vertex, with, in its shader, a fine
// grain from where each point is in the world (so no two stones, boards or plates are quite the same shade) and
// grime near the ground (dark at the foot of everything that stands on the pad); a textured one for the brick
// and rendered walls (the same grain and grime over a canvas texture); and a glow for lamps.
import * as THREE from 'three';
import { toonRamp } from '../look.js';

export const STRUCT_LOOK = {
  grain: 0.16, // how much the world grain changes a colour (either way)
  grime: { y0: 0.06, y1: 0.75, dark: 0.68 }, // world y: fully dark at y0, clean above y1; how dark
  lift: 0.18, // emissive lift of the base colour (keeps the shade side readable, like the street's props)
};

const NOISE = `
float sHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float sNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sHash(i), sHash(i + vec3(1, 0, 0)), f.x), mix(sHash(i + vec3(0, 1, 0)), sHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(sHash(i + vec3(0, 0, 1)), sHash(i + vec3(1, 0, 1)), f.x), mix(sHash(i + vec3(0, 1, 1)), sHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

function patch(m, key) {
  const L = STRUCT_LOOK;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSW;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvSW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSW;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float n = sNoise(vSW * 1.9) * 0.6 + sNoise(vSW * 7.3) * 0.4;
  diffuseColor.rgb *= 1.0 + ${L.grain.toFixed(3)} * (n - 0.5) * 2.0;
  diffuseColor.rgb *= mix(${L.grime.dark.toFixed(3)}, 1.0, smoothstep(${L.grime.y0.toFixed(3)}, ${L.grime.y1.toFixed(3)}, vSW.y + sNoise(vSW * 3.1) * 0.25));
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ${L.lift.toFixed(3)};`);
  };
  if (m.map) {
    // (the atlas: uv.x is cell * 64 + metres along the face, wrapped inside its cell here; uv.y metres up, repeating)
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      prev(sh, r);
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP
  float cellI = floor(vMapUv.x / 64.0), uu = vMapUv.x - cellI * 64.0;
  vec2 gq = vec2(uu * ${(1 / ATLAS.cells).toFixed(4)}, vMapUv.y);
  vec4 sampledDiffuseColor = textureGrad(map, vec2((cellI + 0.004 + fract(uu) * 0.992) * ${(1 / ATLAS.cells).toFixed(4)}, vMapUv.y), dFdx(gq), dFdy(gq));
  diffuseColor *= sampledDiffuseColor;
#endif`);
    };
  }
  m.customProgramCacheKey = () => key;
  return m;
}

let shared = null;
export function structMaterials() {
  if (shared) return shared;
  const plain = patch(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() }), 'struct-plain');
  const textured = patch(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp(), map: wallAtlas() }), 'struct-tex');
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.82, 0.5).multiplyScalar(1.6), toneMapped: true });
  const hidden = new THREE.MeshBasicMaterial({ visible: false });
  shared = { plain, textured, glow, hidden };
  return shared;
}

// The walls' texture atlas: 4 cells side by side (u 0..1 split in four; v repeats up a wall), each 1 m wide by
// 1 m high when the uvs are in metres scaled into its cell (atlasUv): brick, rendered with patches off down to the
// brick, cracked concrete block, and plain (white: the vertex colour only).
export const ATLAS = { cells: 4, brick: 0, render: 1, block: 2, plain: 3 };
let atlas = null;
function wallAtlas() {
  if (atlas) return atlas;
  const S = 256, c = document.createElement('canvas'); c.width = S * ATLAS.cells; c.height = S;
  const g = c.getContext('2d');
  let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // brick: 0.215 x 0.065 m bricks, 10 mm joints, stretcher bond (in a 1 m square: about 4.4 across, 13 rows)
  const brick = (x0, light = false) => {
    g.fillStyle = '#b8b0a4'; g.fillRect(x0, 0, S, S);
    const bw = S / 4.4, bh = S / 13;
    for (let row = 0; row < 13; row++) for (let k = -1; k < 6; k++) {
      const x = x0 + k * bw + (row % 2 ? bw / 2 : 0), y = row * bh, v = r();
      const R = 150 + v * 60 | 0, G = 72 + v * 30 + (light ? 30 : 0) | 0, B = 52 + v * 22 + (light ? 25 : 0) | 0;
      g.fillStyle = `rgb(${R},${G},${B})`;
      g.save(); g.beginPath(); g.rect(x0, 0, S, S); g.clip();
      g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x + 1.5, y + bh - 3, bw - 3, 1.5); // (each brick's shaded lower edge)
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x + 1.5, y + 1.5, bw - 3, 1.2);
      g.restore();
    }
  };
  brick(0);
  // render: off-white plaster with soft blotches, and patches fallen off showing the brick under it
  {
    const x0 = S * ATLAS.render;
    brick(x0, true);
    g.save(); g.beginPath(); g.rect(x0, 0, S, S); g.clip();
    g.fillStyle = '#e4dccb';
    // (plaster over all but a few ragged holes)
    g.beginPath(); g.rect(x0, 0, S, S);
    for (let k = 0; k < 3; k++) {
      const cx = x0 + 30 + r() * (S - 60), cy = 30 + r() * (S - 60), rr = 14 + r() * 26;
      g.moveTo(cx + rr, cy);
      for (let a = 0; a <= 12; a++) { const t = (a / 12) * Math.PI * 2, q = rr * (0.6 + r() * 0.5); g.lineTo(cx + Math.cos(t) * q, cy + Math.sin(t) * q * 0.7); }
    }
    g.fill('evenodd');
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${120 + r() * 40 | 0},${110 + r() * 30 | 0},90,${0.04 + r() * 0.05})`; g.beginPath(); g.arc(x0 + r() * S, r() * S, 8 + r() * 30, 0, Math.PI * 2); g.fill(); }
    g.restore();
  }
  // block: 0.39 x 0.19 m concrete blocks (2.5 across, 5 rows), grey, with a crack or two
  {
    const x0 = S * ATLAS.block, bw = S / 2.5, bh = S / 5;
    g.fillStyle = '#8f8c86'; g.fillRect(x0, 0, S, S);
    g.save(); g.beginPath(); g.rect(x0, 0, S, S); g.clip();
    for (let row = 0; row < 5; row++) for (let k = -1; k < 4; k++) {
      const x = x0 + k * bw + (row % 2 ? bw / 2 : 0), v = r();
      g.fillStyle = `rgb(${168 + v * 26 | 0},${165 + v * 24 | 0},${158 + v * 22 | 0})`; g.fillRect(x + 2, row * bh + 2, bw - 4, bh - 4);
      for (let d = 0; d < 30; d++) { g.fillStyle = `rgba(60,60,60,${r() * 0.18})`; g.fillRect(x + 2 + r() * (bw - 6), row * bh + 2 + r() * (bh - 6), 2, 2); }
    }
    g.strokeStyle = 'rgba(40,38,36,0.6)'; g.lineWidth = 1.4;
    for (let k = 0; k < 2; k++) { let x = x0 + 40 + r() * (S - 80), y = 10 + r() * 60; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 8; s++) { x += (r() - 0.5) * 22; y += 10 + r() * 16; g.lineTo(x, y); } g.stroke(); }
    g.restore();
  }
  g.fillStyle = '#ffffff'; g.fillRect(S * ATLAS.plain, 0, S, S);
  atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.SRGBColorSpace; atlas.wrapT = THREE.RepeatWrapping; atlas.anisotropy = 4;
  atlas.magFilter = THREE.LinearFilter; atlas.minFilter = THREE.LinearMipmapLinearFilter;
  return atlas;
}
// A Builder uv function for the textured material: world metres along each face (x or z across a wall, y up;
// x and z on a top), wrapped into 0..60 m and put in atlas cell `cell` (ATLAS). Faces are built in world space.
export function atlasUv(cell) {
  const w = (a) => ((a % 60) + 60) % 60;
  return (p, n) => (Math.abs(n.y) > 0.6 ? [cell * 64 + w(p.x), p.z] : [cell * 64 + w(Math.abs(n.x) > Math.abs(n.z) ? p.z : p.x), p.y]);
}
