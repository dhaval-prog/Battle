// Graphics profiles (Settings › Graphics): Auto, Ultra, Balanced, Performance. See docs/GRAPHICS-PROFILES.md.
//
// One table says what each profile does; main.js applies it (applyProfile) to the systems that already exist,
// during play, without reloading. Only two things depend on what was downloaded and set up when the page
// opened, and change at the next launch: the set of models and textures (full or light, `tier` below) and the
// graphics card's own smoothing (antialias, a setting of the WebGL context).
//
// Saved settings: profile ('auto' | 'ultra' | 'balanced' | 'performance'), autoPick (what Auto chose, and
// moved to since), gfxLite (Performance with the least memory: a phone with little memory, or after the phone
// closed the game on Performance), gfxAdapt (Adjust automatically, default on). settings.graphics is still
// what the rest of the game reads at load: the tier, 'high' | 'medium' | 'low' | 'verylow'.

export const PROFILES = ['ultra', 'balanced', 'performance'];
export const PROFILE_NAMES = { auto: 'Auto', ultra: 'Ultra', balanced: 'Balanced', performance: 'Performance' };

// What each profile sets during play. Pixel ratios are the most drawn per screen pixel (phone, desktop); the
// PerformanceManager moves below them to hold the frame rate.
export const PROFILE = {
  ultra: {
    dpr: { phone: [1.5, 1.5], desktop: [2, 2] }, // [highest, start]
    shadow: { phone: 2048, desktop: 4096 }, // the sun's shadow map, pixels a side, at the top quality level
    around: { phone: 22, desktop: 0 }, // the shadows cover this far round the player (0: the whole room)
    casters: 'all', // what casts a shadow: 'all', or 'actors' (characters, their guns, loot)
    post: true, // ambient occlusion, bloom, sun rays, heat haze, blast ripple, sprint blur
    levels: 3, // the PerformanceManager's top quality level (3: ambient occlusion; 2: bloom; 1: 1024 shadows)
    lod: 1, // how far trees, bushes and rocks stay models before their flat pictures (x the map's own)
    particles: 1, // how many smoke, dust and spark particles at once (x)
    bots: { mid: 16, far: 26 }, // other characters animated every frame within mid m, every 2nd within far
  },
  balanced: {
    dpr: { phone: [1.5, 1.25], desktop: [1.75, 1.5] },
    shadow: { phone: 1024, desktop: 2048 },
    around: { phone: 18, desktop: 0 },
    casters: 'all',
    post: false,
    levels: 2,
    lod: 1,
    particles: 0.75,
    bots: { mid: 13, far: 22 },
  },
  performance: {
    dpr: { phone: [1, 1], desktop: [1, 1] },
    shadow: { phone: 1024, desktop: 1024 },
    around: { phone: 12, desktop: 14 },
    casters: 'actors',
    post: false,
    levels: 1,
    lod: 0.7,
    particles: 0.45,
    bots: { mid: 9, far: 16 },
  },
};

// The profile's values for this device: { dprMax, dpr, shadow, around, casters, post, levels, lod, particles, bots }.
export function profileSettings(name, { touch = false } = {}) {
  const p = PROFILE[name] ?? PROFILE.balanced, k = touch ? 'phone' : 'desktop';
  return { ...p, dprMax: p.dpr[k][0], dpr: p.dpr[k][1], shadow: p.shadow[k], around: p.around[k], bots: { ...p.bots } };
}

// The models and textures a profile loads with ('high' full + screen effects, 'medium' full, 'low' light,
// 'verylow' light and the least memory).
export function tierFor(name, lite = false) {
  return name === 'ultra' ? 'high' : name === 'balanced' ? 'medium' : lite ? 'verylow' : 'low';
}

// The profile in use: the one chosen, or Auto's pick.
export function effectiveProfile(s) {
  const p = s.profile === 'auto' ? s.autoPick : s.profile;
  return PROFILES.includes(p) ? p : 'balanced';
}

// From the old saved values (graphics: high / medium / low / verylow) to profiles, once. A choice made before
// stays the choice (High is Ultra now, Very Low is Performance with the least memory).
export function migrate(s, recommend) {
  if (s.gfx5) return false;
  const old = s.graphics;
  if (old && old !== 'high' || s.gfx3) {
    s.profile = { high: 'ultra', medium: 'balanced', low: 'performance', verylow: 'performance' }[old] ?? 'balanced';
    s.gfxLite = old === 'verylow';
  } else {
    s.profile = 'auto'; // (first time: Auto)
  }
  if (!PROFILES.includes(s.autoPick)) { const r = recommend(); s.autoPick = r.profile; if (s.profile === 'auto') s.gfxLite = r.lite; }
  if (s.gfxAdapt == null) s.gfxAdapt = true;
  s.gfx5 = s.gfx6 = true;
  return true;
}

// Phones and tablets that were put on a profile by the game (not by a choice in Settings) go to Auto, with the
// device scored again (iPads now start on Performance: Safari doesn't say how much memory one has, and the
// ones with 3-4 GB closed the game on Balanced). Once.
export function migrateTouch(s, { touch, recommend }) {
  if (s.gfx6) return false;
  s.gfx6 = true;
  if (!touch || s.gfxChosen) return false;
  const r = recommend();
  s.profile = 'auto'; s.autoPick = r.profile; s.gfxLite = r.lite || !!s.gfxLite;
  return true;
}

// One step lighter (after the phone closed the game, or Auto finding the frames too slow there): Ultra →
// Balanced → Performance → Performance with the least memory. Returns the new profile, or null if there's
// nowhere lower.
export function stepDown(s, { lite = true } = {}) {
  const p = effectiveProfile(s);
  const i = PROFILES.indexOf(p);
  let next = p;
  if (i < PROFILES.length - 1) next = PROFILES[i + 1];
  else if (lite && !s.gfxLite) s.gfxLite = true;
  else return null;
  if (s.profile === 'auto') s.autoPick = next; else s.profile = next;
  return next;
}
export function stepUp(s) {
  if (s.profile !== 'auto') return null;
  const i = PROFILES.indexOf(effectiveProfile(s));
  // (never above what the device was scored for: Auto moving an iPad up to Ultra's screen effects mid-match is
  // what runs it out of memory)
  const top = Math.max(0, PROFILES.indexOf(s.gfxRec?.profile ?? 'ultra'));
  if (i <= top) return null;
  s.autoPick = PROFILES[i - 1];
  return s.autoPick;
}

// The device's score (0-100) from what the browser tells about it, and the profile for it. info:
// { touch, memory (GB, Android Chrome and desktop Chrome only), cores, maxTexture, webgl2, gpu (the renderer
// string, a hint only: Safari reports "Apple GPU"), pixels (the screen's, device pixels), weakPhone }.
export function scoreDevice(info) {
  const { touch = false, memory, cores, maxTexture = 8192, webgl2 = true, gpu = '', pixels = 0, weakPhone = false } = info;
  const why = [];
  let s = touch ? 50 : 70;
  const add = (n, w) => { s += n; why.push(`${n > 0 ? '+' : ''}${n} ${w}`); };
  if (memory != null) { if (memory >= 8) add(12, 'memory'); else if (memory <= 2) add(-35, 'memory'); else if (memory <= 4) add(-20, 'memory'); }
  if (cores != null) { if (cores >= 8) add(8, 'cores'); else if (cores <= 2) add(-20, 'cores'); else if (cores <= 4) add(-8, 'cores'); }
  if (!webgl2) add(-30, 'no WebGL 2');
  if (maxTexture < 8192) add(-10, 'texture size');
  if (/SwiftShader|llvmpipe|Software|Basic Render/i.test(gpu)) add(-45, 'software rendering');
  else if (/RTX|Radeon RX|GeForce (GTX|RTX)|Apple M\d|Radeon Pro/i.test(gpu)) add(15, 'fast graphics');
  else if (/Adreno.{0,8}(7\d\d|6[5-9]\d)|Mali-G7[1-9]|Mali-G[6-9]\d\d|Immortalis/i.test(gpu)) add(10, 'fast phone graphics');
  else if (/Adreno.{0,8}([1-5]\d\d|6[0-2]\d)|Mali-[4T]|Mali-G[5-6][0-9]\b|PowerVR/i.test(gpu)) add(-12, 'older phone graphics');
  else if (/Intel.{0,20}(HD|UHD) Graphics/i.test(gpu)) add(-10, 'built-in graphics');
  if (touch && pixels > 3.5e6) add(-5, 'many pixels');
  if (info.tablet) add(-15, 'tablet (memory not told)');
  const lite = !!weakPhone;
  if (lite) add(-25, 'little memory for a page');
  s = Math.max(0, Math.min(100, s));
  // (Auto never picks Ultra on a phone or tablet: its screen effects heat one up over a match. It can be chosen.)
  const profile = lite || s < 40 ? 'performance' : s >= 75 && !touch ? 'ultra' : 'balanced';
  return { score: s, profile, lite: lite || s < 20, why };
}

// What the browser tells about this device (for scoreDevice).
export function deviceInfo(gl, { touch, weakPhone } = {}) {
  let gpu = '';
  try { const e = gl?.getExtension('WEBGL_debug_renderer_info'); gpu = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER) ?? ''; } catch { /* (not told) */ }
  const nav = typeof navigator === 'undefined' ? {} : navigator;
  return {
    touch, weakPhone,
    // (an iPad's Safari says it's a Mac; the touch screen gives it away)
    tablet: !!touch && (/iPad/.test(nav.userAgent ?? '') || (/Macintosh/.test(nav.userAgent ?? '') && nav.maxTouchPoints > 1)),
    memory: nav.deviceMemory, cores: nav.hardwareConcurrency,
    maxTexture: gl?.getParameter(gl.MAX_TEXTURE_SIZE) ?? 4096,
    webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext,
    gpu: String(gpu),
    pixels: typeof screen === 'undefined' ? 0 : screen.width * screen.height * (globalThis.devicePixelRatio || 1) ** 2,
  };
}
