// Dessert, Phase 8 step 3: the sand. Nothing is moved or reshaped; this adds to how the ground and the things
// standing on it are drawn, and lays loose sand against the walls:
//   - wind ripples on the open ground, their crests across the prevailing wind (SAND.wind), the gentle slope
//     to windward and the steep one to leeward, in patches, bent by the wind's eddies; none against the walls
//     and wells (where the drifts and dust are) and none where they would shimmer (finer than a pixel);
//   - the sand's texture no longer tiles: a second, turned copy of it is mixed in by a slow noise, fine grain
//     from a third, smaller copy, and broad colour variation over tens of metres;
//   - grains that glint: a few in every hundred catch the sun when you look along their reflection, only in
//     sunlight (not in shadow), and only near you;
//   - drifts: loose sand piled against every wall that faces into the wind (concave, like a fillet, highest
//     at the wall), heaped higher in the corners where a wall runs into its neighbour, gapped in front of the
//     doors; one mesh, seen only (TERRAIN > TERRAIN_DRIFTS, userData.ghost: walked through, as loose sand is);
//   - sand settled on everything else: a sand line round the foot of every wall, crate, well, trunk and pole
//     (uneven, a few centimetres to a hand high above the ground), and a dusting on what faces up (sills,
//     steps, ledges, crate tops, well rims; a little on the roofs).
// The values are design choices (estimated, not measured from the drawings).
import * as THREE from 'three';
import * as P from './masterplan.js';
import { sunDirection, doorsOf } from './look.js';

export const SAND = {
  wind: { from: 30 }, // compass bearing the prevailing wind blows from (north-north-east: near the sun's, so the ripples' faces catch the light)
  ripple: { wavelength: 0.38, height: 0.028, warp: 0.55, patch: 0.14, far: 45 }, // (m)
  tiling: { turn: 30, macro: 0.035, macroStrength: 0.32, detail: 1.7, detailStrength: 0.7 }, // (per m)
  glint: { cells: 40, share: 0.08, strength: 8, far: 16 }, // cells per m; the share of grains that glint
  drift: { height: 0.3, reach: 0.95, corner: 1.5, step: 0.33, facing: 0.15 }, // (m); facing: how square into the wind
  dust: { up: 0.55, base: 0.15, amount: 0.5, roof: 0.16, color: [0.86, 0.75, 0.55] }, // sand colour (sRGB)
  open: [1.0, 2.6], // the ripples start this far from walls and wells (m)
};

// The wind's direction (where it blows to) in plan (x east, y north).
export function windTo(S = SAND) {
  const a = (S.wind.from * Math.PI) / 180;
  return [-Math.sin(a), -Math.cos(a)];
}

const NOISE = /* glsl */ `
float sandHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float sandNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ), u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( sandHash( i ), sandHash( i + vec2( 1.0, 0.0 ) ), u.x ), mix( sandHash( i + vec2( 0.0, 1.0 ) ), sandHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
`;

// ---- The ground ---------------------------------------------------------------------------------------------------

// The ripples' height (0..1) at a world point (x, z): s runs along the wind, one per wavelength; the crests
// are bent by two noises; each ripple rises gently over three quarters of it and drops over the last quarter.
const RIPPLE = /* glsl */ `
uniform vec2 uWind;
uniform vec4 uRipple; // wavelength, height, warp, far
uniform vec4 uTiling; // turned copy's scale, macro scale, macro strength, (unused)
uniform vec2 uDetail; // scale, strength
uniform vec4 uGlint; // cells per m, share, strength, far
uniform vec3 uSun;
uniform float uPatch;
varying vec3 vSandW;
varying float vSandOpen;
${NOISE}
float rippleS( vec2 p ) {
  return dot( p, uWind ) / uRipple.x + ( sandNoise( p * 0.33 ) - 0.5 ) * uRipple.z * 4.0 + ( sandNoise( p * 1.4 + 5.0 ) - 0.5 ) * 0.5;
}
float rippleProfile( float s ) {
  float f = fract( s );
  return f < 0.68 ? smoothstep( 0.0, 0.68, f ) : 1.0 - smoothstep( 0.68, 1.0, f );
}
// two sets: the main one, and a finer one a little across it (where the wind veered), weaker
float rippleH( vec2 p ) {
  vec2 w2 = vec2( uWind.x * 0.978 - uWind.y * 0.208, uWind.x * 0.208 + uWind.y * 0.978 );
  float s2 = dot( p, w2 ) / ( uRipple.x * 0.55 ) + ( sandNoise( p * 0.5 + 9.0 ) - 0.5 ) * 2.0;
  return rippleProfile( rippleS( p ) ) + 0.35 * rippleProfile( s2 ) * sandNoise( p * 0.4 - 4.0 );
}
`;

// Turns a MeshStandardMaterial (the ground's) into the sand: see the header. Its geometry needs the attribute
// sandOpen (0 against walls, 1 on open ground). { lane: true }: for the lanes' packed earth, only the texture's
// repeat broken (the second copy slid along the lane, not turned, so the worn tracks keep their direction; finer
// grain; no ripples, no glints).
export function sandMaterial(mat, S = SAND, { lane = false } = {}) {
  const [wx, wy] = windTo(S), t = (S.tiling.turn * Math.PI) / 180;
  const u = {
    uWind: { value: new THREE.Vector2(wx, -wy) }, // (three.js x, z)
    uRipple: { value: new THREE.Vector4(S.ripple.wavelength, S.ripple.height, S.ripple.warp, S.ripple.far) },
    uTiling: { value: new THREE.Vector4(0.77, S.tiling.macro, S.tiling.macroStrength, t) },
    uDetail: { value: new THREE.Vector2(S.tiling.detail, S.tiling.detailStrength * (lane ? 0.5 : 1)) },
    uGlint: { value: new THREE.Vector4(S.glint.cells, S.glint.share, S.glint.strength, S.glint.far) },
    uSun: { value: sunDirection() },
    uPatch: { value: S.ripple.patch },
  };
  mat.userData.sand = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${lane ? '' : 'attribute float sandOpen;'}\nvarying vec3 vSandW;\nvarying float vSandOpen;`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvSandW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\nvSandOpen = ${lane ? '0.0' : 'sandOpen'};`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${RIPPLE}`)
      .replace('#include <map_fragment>', /* glsl */ `
float sandWetK = 0.0; // (how wet: phase 8 step 4 sets it, mud.js; wet sand has no ripples and no glints)
#ifdef USE_MAP
  vec2 sw = vSandW.xz;
  // two copies of the texture, the second turned and scaled, mixed by a slow noise: no repeat to see
  float sMix = smoothstep( 0.3, 0.7, sandNoise( sw * 0.09 + 7.3 ) );
  float sc = cos( uTiling.w ), ss = sin( uTiling.w );
  vec4 sampledDiffuseColor = mix( texture2D( map, vMapUv ), texture2D( map, ${lane ? 'vMapUv * vec2( 1.0, 0.61 ) + vec2( 0.0, 0.43 )' : 'mat2( sc, -ss, ss, sc ) * vMapUv * uTiling.x + vec2( 0.31, 0.57 )'} ), sMix );
  // fine grain: a small copy, as a ratio to its own average (so it only adds grain, not colour)
  vec2 uvD = mat2( 0.6, -0.8, 0.8, 0.6 ) * sw * uDetail.x;
  vec3 dFine = texture2D( map, uvD ).rgb, dMean = texture2D( map, uvD, 9.0 ).rgb;
  sampledDiffuseColor.rgb *= mix( vec3( 1.0 ), dFine / max( dMean, vec3( 0.02 ) ), uDetail.y );
  // broad variation over tens of metres: warmer and paler, cooler and greyer
  float sBig = sandNoise( sw * uTiling.y ) * 0.6 + sandNoise( sw * uTiling.y * 2.7 + 3.1 ) * 0.4;
  sampledDiffuseColor.rgb *= 1.0 + ( sBig - 0.5 ) * uTiling.z * vec3( 1.0, 0.92, 0.78 );
  diffuseColor *= sampledDiffuseColor;
#endif
// (mud)`)
      .replace('#include <normal_fragment_maps>', lane ? '#include <normal_fragment_maps>' : /* glsl */ `#include <normal_fragment_maps>
{
  // ripples: in patches, on open ground, faded out where they would be finer than a pixel and far away
  vec2 rp = vSandW.xz;
  float rk = ( 1.0 - sandWetK ) * vSandOpen * smoothstep( 0.3, 0.62, sandNoise( rp * uPatch + 11.0 ) );
  rk *= 1.0 - smoothstep( 0.25, 0.5, fwidth( rippleS( rp ) ) );
  rk *= 1.0 - smoothstep( uRipple.w * 0.6, uRipple.w, length( vViewPosition ) );
  if ( rk > 0.001 ) {
    float e = 0.012, h0 = rippleH( rp );
    vec2 g = vec2( rippleH( rp + vec2( e, 0.0 ) ) - h0, rippleH( rp + vec2( 0.0, e ) ) - h0 ) / e * uRipple.y * rk;
    normal = normalize( normal + ( viewMatrix * vec4( -g.x, 0.0, -g.y, 0.0 ) ).xyz );
    diffuseColor.rgb *= 1.0 + ( h0 - 0.6 ) * 0.06 * rk; // crests a touch paler (finer, sorted grains)
  }
}`)
      .replace('#include <lights_fragment_end>', lane ? '#include <lights_fragment_end>' : /* glsl */ `#include <lights_fragment_end>
{
  // glints: a few grains, each a tilted facet, catch the sun towards you; only where the sun reaches
  vec2 gc = floor( vSandW.xz * uGlint.x );
  if ( sandHash( gc ) > 1.0 - uGlint.y ) {
    vec3 fn = normalize( ( viewMatrix * vec4( sandHash( gc + 1.7 ) - 0.5, 1.4, sandHash( gc + 3.1 ) - 0.5, 0.0 ) ).xyz );
    vec3 sl = normalize( ( viewMatrix * vec4( uSun, 0.0 ) ).xyz );
    float sp = pow( max( dot( reflect( -sl, fn ), normalize( vViewPosition ) ), 0.0 ), 24.0 );
    float lit = dot( reflectedLight.directDiffuse, vec3( 1.0 ) ) / max( dot( diffuseColor.rgb, vec3( 1.0 ) ), 0.05 );
    float near = ( 1.0 - sandWetK ) * ( 1.0 - smoothstep( uGlint.w * 0.5, uGlint.w, length( vViewPosition ) ) ) * ( 1.0 - smoothstep( 0.4, 1.0, fwidth( vSandW.x * uGlint.x ) ) );
    reflectedLight.directSpecular += sp * lit * near * uGlint.z * vec3( 1.0, 0.96, 0.88 );
  }
}`);
  };
  mat.customProgramCacheKey = () => (lane ? 'dessert-lane' : 'dessert-sand');
  mat.needsUpdate = true;
  return mat;
}

// ---- Sand on everything else ----------------------------------------------------------------------------------------

// The ground's height as a texture (for the sand line at the foot of things): box [x0, z0, 1/size, hmax].
export function heightTexture(terrain, size = 256) {
  const R = Math.ceil(Math.max(...terrain.outline.map(([x, y]) => Math.hypot(x, y)))) + 1, hmax = 1.0, data = new Uint8Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = -R + ((i + 0.5) / size) * 2 * R, z = -R + ((j + 0.5) / size) * 2 * R;
    data[j * size + i] = Math.round(Math.min(1, Math.max(0, terrain.heightAt(x, -z) / hmax)) * 255);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  t.userData.box = [-R, -R, 1 / (2 * R), hmax];
  return t;
}

// Adds the sand line and the dusting to a material (MeshStandardMaterial). amount: how much of what faces up.
export function dustMaterial(mat, heights, { amount = SAND.dust.amount, S = SAND } = {}) {
  const c = new THREE.Color().setRGB(...S.dust.color, THREE.SRGBColorSpace);
  const u = {
    uDustHeight: { value: heights },
    uDustBox: { value: new THREE.Vector4(...heights.userData.box) },
    uDust: { value: new THREE.Vector4(S.dust.up, S.dust.base, amount, 0.85) },
    uDustColor: { value: c },
  };
  mat.userData.dust = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDustW;\nvarying vec3 vDustN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDustW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\nvDustN = normalize( mat3( modelMatrix ) * objectNormal );');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D uDustHeight;\nuniform vec4 uDustBox;\nuniform vec4 uDust;\nuniform vec3 uDustColor;\nvarying vec3 vDustW;\nvarying vec3 vDustN;\n${NOISE}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
{
  float hG = texture2D( uDustHeight, ( vDustW.xz - uDustBox.xy ) * uDustBox.z ).r * uDustBox.w;
  float above = vDustW.y - hG, n = sandNoise( vDustW.xz * 2.6 + vDustW.y * 1.7 ), n2 = sandNoise( vDustW.xz * 0.7 - 3.0 );
  float line = uDust.y * ( 0.3 + 0.9 * n * n2 + 0.3 * n2 );
  float foot = ( 1.0 - smoothstep( line, line + 0.06, above ) ) * step( -0.04, above );
  float up = smoothstep( uDust.x, 0.95, normalize( vDustN ).y ) * smoothstep( 0.2, 0.7, sandNoise( vDustW.xz * 1.9 + vDustW.y * 3.0 ) * 0.7 + n * 0.3 );
  float k = max( foot * uDust.w, up * uDust.z );
  diffuseColor.rgb = mix( diffuseColor.rgb, uDustColor * ( 0.92 + 0.16 * n ), k );
}
// (damp)`);
  };
  mat.customProgramCacheKey = () => 'dessert-dust';
  mat.needsUpdate = true;
  return mat;
}

// Which materials take sand: rough, opaque, not metal, not glass, cloth (skip), leaves or water. (Plain
// double-sided surfaces only when very rough: the wells' paving and mortar, not the leaves.)
const dusty = (m, skip) => m?.isMeshStandardMaterial && !m.transparent && m.metalness < 0.05 && m.roughness >= 0.8 && !(m.side === THREE.DoubleSide && !m.map && m.roughness < 0.92) && !m.userData.sand && !skip.has(m);

// ---- Drifts ------------------------------------------------------------------------------------------------------

// One mesh of drifts against the windward walls. blocked(x, y): a building, a well or a stall stands there.
export function buildDrifts(terrain, blocked, S = SAND) {
  const D = S.drift, [wx, wy] = windTo(S), hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const pos = [], col = [], uv = [], open = [], idx = [];
  const PROF = [0, 0.2, 0.5, 1]; // across the drift: from the wall (0) to its toe (1)
  for (const b of P.BUILDINGS) {
    const [cx, cy] = P.placed(b), a = (b.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), hw = b.w / 2, hd = b.d / 2;
    const toPlan = (u, v) => [cx + u * c - v * s, cy + u * s + v * c];
    const doors = doorsOf(b);
    // the four sides: [start, along, outward normal] in the building's frame
    for (const [u0, v0, du, dv, nu, nv, L] of [[-hw, -hd, 1, 0, 0, -1, b.w], [hw, hd, -1, 0, 0, 1, b.w], [hw, -hd, 0, 1, 1, 0, b.d], [-hw, hd, 0, -1, -1, 0, b.d]]) {
      const n = [nu * c - nv * s, nu * s + nv * c], facing = n[0] * -wx + n[1] * -wy;
      if (facing < D.facing) continue;
      const N = Math.max(2, Math.round(L / D.step)), rows = [];
      // a concave corner at either end: the wall runs on into a neighbour (or another wall) just past it
      const cornerAt = (u, v) => blocked(...toPlan(u + nu * 0.3, v + nv * 0.3));
      const c0 = cornerAt(u0 - du * 0.15, v0 - dv * 0.15), c1 = cornerAt(u0 + du * (L + 0.15), v0 + dv * (L + 0.15));
      for (let k = 0; k <= N; k++) {
        const t = k / N, u = u0 + du * t * L, v = v0 + dv * t * L;
        const out = toPlan(u + nu * 0.25, v + nv * 0.25);
        let f = blocked(...out) || !terrain.inside(...out, 0.3) ? 0 : 1, door = false;
        // gaps in front of the doors
        for (const d of doors) if (d.n[0] === nu && d.n[1] === nv && Math.hypot(u - d.x, v - d.y) < d.w / 2 + 0.35) { f = 0; door = Math.hypot(u - d.x, v - d.y) < d.w / 2 + 0.2; }
        const noise = 0.6 + 0.4 * hash(Math.round(u * 3) + cx, Math.round(v * 3) + cy) + 0.25 * Math.sin(t * L * 1.3 + cx);
        const corner = Math.max(c0 ? Math.max(0, 1 - (t * L) / 1.6) : 0, c1 ? Math.max(0, 1 - ((1 - t) * L) / 1.6) : 0);
        const ends = Math.min(1, (t * L) / 0.5 + (c0 ? 1 : 0), ((1 - t) * L) / 0.5 + (c1 ? 1 : 0)); // taper at free ends
        const k1 = f * Math.min(1, ends) * (0.6 + 0.4 * facing);
        rows.push({ u, v, door, h: D.height * k1 * noise * (1 + (D.corner - 1) * corner), r: D.reach * Math.max(0.35, k1) * (0.7 + 0.5 * noise) * (1 + 0.5 * corner) });
      }
      // smooth the gaps' edges (a pile never stops dead)
      for (let pass = 0; pass < 2; pass++) for (let k = 1; k < rows.length - 1; k++) rows[k].h = (rows[k - 1].h + rows[k].h * 2 + rows[k + 1].h) / 4;
      for (const row of rows) if (row.door) row.h = 0; // (the doorways stay clear)
      // never into another building, a well or a stall (nor off the edge): pulled back short of it
      for (const row of rows) {
        const hits = () => PROF.some((q) => q > 0 && (blocked(...toPlan(row.u + nu * (q * row.r + 0.04), row.v + nv * (q * row.r + 0.04))) || !terrain.inside(...toPlan(row.u + nu * q * row.r, row.v + nv * q * row.r))));
        while (row.r > 0.06 && hits()) { row.r *= 0.8; row.h *= 0.8; }
      }
      for (let k = 0; k < rows.length - 1; k++) {
        if (rows[k].h < 0.02 && rows[k + 1].h < 0.02) continue;
        const base = pos.length / 3;
        for (const row of [rows[k], rows[k + 1]]) PROF.forEach((q) => {
          const [x, y] = toPlan(row.u + nu * (q * row.r - 0.03), row.v + nv * (q * row.r - 0.03));
          const z = terrain.heightAt(x, y) + row.h * (1 - q) ** 1.8 - (q === 1 ? 0.015 : 0);
          pos.push(x, z, -y); uv.push(x / 4, -y / 4); open.push(0);
          const pale = 1.05 + 0.04 * (1 - q); col.push(pale, pale * 0.99 - 0.02 * q, pale * 0.96 - 0.05 * q); // (the toe as the ground's dust beside the walls, look.js)
        });
        const P6 = PROF.length;
        for (let j = 0; j < P6 - 1; j++) {
          const a0 = base + j, a1 = base + j + 1, b0 = base + P6 + j, b1 = base + P6 + j + 1;
          idx.push(a0, a1, b0, b0, a1, b1);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('sandOpen', new THREE.Float32BufferAttribute(open, 1));
  g.setIndex(idx);
  // face up: flip any triangle wound the wrong way (the sides run both ways round the buildings)
  const ix = g.index.array, p = g.attributes.position, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (let i = 0; i < ix.length; i += 3) {
    A.fromBufferAttribute(p, ix[i]); B.fromBufferAttribute(p, ix[i + 1]); C.fromBufferAttribute(p, ix[i + 2]);
    if (B.sub(A).cross(C.sub(A)).y < 0) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  }
  g.computeVertexNormals();
  return g;
}

// ---- Putting it together -------------------------------------------------------------------------------------------

// Lays the sand over the built village (index.js calls it after phase 6's dressing). parts: { terrain, roads,
// buildings, publicSpaces, roofMaterial, skip (materials never to dust: the cloth) }. Returns { drifts (the mesh), heights (the texture), dusted (the materials) }.
export function sandVillage(root, { terrain, roads, buildings, publicSpaces, roofMaterial, skip = [] }, S = SAND) {
  skip = new Set(skip);
  const ground = terrain.ground, gp = ground.geometry.attributes.position;
  const blocked = (x, y, pad = 0) => buildings.inFootprint(x, y, pad) || publicSpaces.blocks(x, y, pad);
  // open ground (for the ripples): 0 against walls and wells, 1 from S.open[1] away
  const open = new Float32Array(gp.count);
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), y = -gp.getZ(i);
    open[i] = blocked(x, y, S.open[0]) ? 0 : blocked(x, y, (S.open[0] + S.open[1]) / 2) ? 0.35 : blocked(x, y, S.open[1]) ? 0.7 : 1;
  }
  ground.geometry.setAttribute('sandOpen', new THREE.BufferAttribute(open, 1));
  sandMaterial(ground.material, S);
  const laneMat = Object.values(roads?.meshes ?? {}).flat()[0]?.material;
  if (laneMat) sandMaterial(laneMat, S, { lane: true });

  const drifts = new THREE.Mesh(buildDrifts(terrain, blocked, S), ground.material);
  drifts.name = 'TERRAIN_DRIFTS';
  drifts.receiveShadow = true;
  drifts.userData = { ghost: true, phase: 8, step: 'sand' };
  terrain.group.add(drifts);

  const heights = heightTexture(terrain), dusted = new Set();
  for (const name of ['BUILDINGS', 'MARKET', 'COURTYARDS', 'WELLS', 'LANDSCAPING', 'ELECTRICAL_INFRASTRUCTURE', 'ENVIRONMENTAL_OBJECTS']) {
    root.getObjectByName(name)?.traverse((m) => {
      for (const mat of [m.material].flat()) if (m.isMesh && dusty(mat, skip) && !dusted.has(mat)) {
        dusted.add(mat);
        dustMaterial(mat, heights, { amount: mat === roofMaterial ? S.dust.roof : S.dust.amount, S });
      }
    });
  }
  return { drifts, heights, dusted: [...dusted] };
}
