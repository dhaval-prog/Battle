// Vite's settings: as its defaults, plus each model's and texture's fingerprint.
// The fingerprints (__ASSET_V__: the first 8 hex digits of each file's SHA-1, by its path under public/) go on the
// end of the URL the game loads it from (src/assetv.js: /models/room.glb?v=1a2b3c4d), so the browser can keep a
// file for good (vercel.json: a year, for a URL with ?v=) and fetches it again only when it has changed.
import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const VERSIONED = ['models', 'textures', 'fx', 'hud', 'icons', 'basis'];
function fingerprints() {
  const out = {};
  const walk = (dir, rel) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name), r = `${rel}/${name}`;
      if (statSync(p).isDirectory()) walk(p, r);
      else out[r] = createHash('sha1').update(readFileSync(p)).digest('hex').slice(0, 8);
    }
  };
  for (const d of VERSIONED) { try { walk(join('public', d), `/${d}`); } catch { /* (not there) */ } }
  return out;
}

export default defineConfig(({ command }) => ({
  define: { __ASSET_V__: JSON.stringify(command === 'build' ? fingerprints() : {}) },
  build: {
    // three.js in a file of its own (about half the code): it only changes when three.js is updated, so after a
    // new version of the game a returning player's browser still has it (vercel.json: /assets kept a year), and
    // it downloads alongside the game's own code.
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] } } },
    chunkSizeWarningLimit: 1000,
  },
}));
