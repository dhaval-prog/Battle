// Runs player/simplify.js off the main thread (player/soldierlod.js asks; one mesh at a time).
import { simplify } from './simplify.js';

self.onmessage = ({ data: { id, pos, uv, index, target } }) => {
  let out = null;
  try { out = simplify(pos, uv, index, target); } catch (e) { console.warn('simplify', e); }
  self.postMessage({ id, out }, out ? [out.buffer] : []);
};
