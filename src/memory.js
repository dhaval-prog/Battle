// Phone memory. A picture (a model's texture, a ground photo) is held twice: decoded in the page's memory
// and again on the graphics card. Once it is on the card the page's copy isn't needed, so it is let go a
// moment after it is sent (the moment lets other users of the same picture be sent too). That halves what
// the pictures cost a phone, with no change to how anything looks.
// Pictures drawn in code (canvas), videos and data stay, since they're sent again when they change.
import * as THREE from 'three';

const isBitmap = (d) => typeof ImageBitmap !== 'undefined' && d instanceof ImageBitmap;
const isImg = (d) => typeof HTMLImageElement !== 'undefined' && d instanceof HTMLImageElement;

export function freeImagesAfterUpload(delay = 3000) {
  // (Every texture sets onUpdate = null when made, so it goes in as a property: a texture's own
  // onUpdate, if it has one, is used instead.)
  function free() {
    // A compressed (KTX2) texture keeps its levels in mipmaps: the same, once they're on the card.
    if (this.isCompressedTexture) {
      if (!this.mipmaps?.length) console.warn('memory.js: texture sent again after its data was let go', this.name, this.uuid);
      if (this.userData.keepImage || this.userData.freeing || !this.mipmaps?.length) return;
      this.userData.freeing = true;
      setTimeout(() => { this.mipmaps = []; }, delay);
      return;
    }
    const s = this.source, d = s.data;
    if (d?.freed) console.warn('memory.js: texture sent again after its picture was let go', this.name, d.width, d.height, new Error().stack.split('\n').slice(2, 6).join(' | '));
    if (!d || this.userData.keepImage || s.userData?.freeing || !(isBitmap(d) || isImg(d))) return;
    s.userData = { ...s.userData, freeing: true };
    setTimeout(() => {
      if (s.data !== d) return;
      const { width, height } = d;
      if (isBitmap(d)) d.close();
      s.data = { width, height, freed: true }; // size only, for code that asks how big it was
    }, delay);
  }
  Object.defineProperty(THREE.Texture.prototype, 'onUpdate', {
    configurable: true,
    get() { return this._onUpdate ?? free; },
    set(fn) { this._onUpdate = fn; },
  });
}

// If the graphics card is lost (a phone under memory pressure can drop it), the pictures can't be sent
// again from here: start the game afresh once it comes back.
export function reloadOnContextLoss(canvas, say) {
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); say?.(); });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
}
