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
    const s = this.source, d = s.data;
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
