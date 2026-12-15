// Each model's and texture's fingerprint on the end of its URL (vite.config.js makes them at build time): the
// browser keeps a file it has loaded once (vercel.json) and asks for it again only when it has changed. Every
// three.js loader goes through the default loading manager, so this one hook covers the models, the textures in
// them, the KTX2 transcoder and the textures loaded on their own. Imported first in main.js, before anything loads.
import { DefaultLoadingManager } from 'three';

const V = typeof __ASSET_V__ === 'object' ? __ASSET_V__ : {};
export const versioned = (url) => {
  if (typeof url !== 'string' || url.includes('?') || /^(blob|data):/.test(url)) return url;
  let path = url;
  if (/^https?:/.test(url)) { const u = new URL(url); if (u.origin !== location.origin) return url; path = u.pathname; }
  const v = V[path];
  return v ? `${url}?v=${v}` : url;
};
DefaultLoadingManager.setURLModifier(versioned);
