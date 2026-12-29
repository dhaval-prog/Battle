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
    if (globalThis.__keepImages) return; // (native/tools/export-world.cjs reads every texture back)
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

// Phones: no texture bigger than `max` pixels on a side reaches the graphics card. A compressed (KTX2) texture
// starts from its first mipmap level that fits (they're all in the file, so nothing is decoded again); a picture
// is drawn into a smaller canvas once. On a phone's screen the top level of a 2048 texture is hardly ever used,
// and it is three quarters of the texture's memory.
const shrunk = new WeakSet();
// A picture drawn in code (a canvas: the street's decals, sign faces, the town's walls...) bigger than `max`: what
// goes to the graphics card is a smaller copy, redrawn from it each time it's sent again; and once it has gone
// CANVAS_IDLE ms without being drawn again, the big canvas itself is let go (the copy on the card stays).
// (iPhone 11: 155 MB of these on the card, and as much again in the page, before this.)
export const CANVAS_IDLE = 20000;
const big = new WeakMap(); // the small copy -> { src, t, timer }
// (the copy is drawn once the code that drew the big canvas has finished: a microtask after it's marked for sending,
// before the frame is drawn; and once more just before the big one goes, for anything drawn on it since)
const redraw = (e, c) => { if (e.src.freed || e.src.width < 2) return; const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); g.drawImage(e.src, 0, 0, c.width, c.height); };
function capCanvas(t, img, max) {
  let e = big.get(img), c = img;
  if (!e) {
    if (shrunk.has(img) || img.freed || !(Math.max(img.width, img.height) > max) || t.userData.keepCanvas) return;
    const k = max / Math.max(img.width, img.height);
    c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    c.getContext('2d').imageSmoothingQuality = 'high';
    e = { src: img, t };
    big.set(c, e);
    t.image = c;
  }
  if (e.src.freed || e.quiet) return;
  queueMicrotask(() => redraw(e, c));
  // (and again 0.5 s and 3 s on: a picture can be drawn on its canvas once something else has loaded)
  if (!e.early) {
    e.early = true;
    for (const ms of [500, 3000]) setTimeout(() => { if (big.get(t.image) !== e || e.src.freed) return; redraw(e, c); e.quiet = true; t.needsUpdate = true; e.quiet = false; }, ms);
  }
  clearTimeout(e.timer);
  e.timer = setTimeout(() => {
    if (big.get(t.image) !== e || e.src.freed) return;
    redraw(e, c);
    e.src.freed = true;
    t.needsUpdate = true; // (the last copy goes to the card)
    e.src.width = e.src.height = 1; // (the big canvas's memory is let go)
  }, CANVAS_IDLE);
}
export function capTextures(max) {
  const d = Object.getOwnPropertyDescriptor(THREE.Texture.prototype, 'needsUpdate');
  Object.defineProperty(THREE.Texture.prototype, 'needsUpdate', {
    configurable: true,
    get: d.get,
    set(v) {
      if (v === true && !this.isRenderTargetTexture && !this.isDataTexture && !this.isVideoTexture && !this.userData?.fullSize) cap(this, max);
      d.set.call(this, v);
    },
  });
  // A canvas made here holds the picture in the page too: let it go once it's on the card, as with pictures.
  const free = Object.getOwnPropertyDescriptor(THREE.Texture.prototype, 'onUpdate');
  if (free) Object.defineProperty(THREE.Texture.prototype, 'onUpdate', {
    configurable: true,
    get() {
      if (this._onUpdate) return this._onUpdate;
      const s = this.source, c = s?.data;
      if (!c || !shrunk.has(c)) return free.get.call(this);
      return function () {
        if (this.userData.keepImage || s.userData?.freeing) return;
        s.userData = { ...s.userData, freeing: true };
        setTimeout(() => { if (s.data !== c) return; const { width, height } = c; c.width = c.height = 1; s.data = { width, height, freed: true }; }, 3000);
      };
    },
    set(fn) { this._onUpdate = fn; },
  });
}

function cap(t, max) {
  if (t.isCompressedTexture) {
    const m = t.mipmaps;
    if (!Array.isArray(m) || m.length < 2 || !(m[0]?.width > max) || t.isCompressedArrayTexture) return;
    let i = 0;
    while (i < m.length - 1 && Math.max(m[i].width, m[i].height) > max) i++;
    t.mipmaps = m.slice(i);
    t.image = { ...t.image, width: t.mipmaps[0].width, height: t.mipmaps[0].height };
    return;
  }
  const img = t.image;
  if (img && big.has(img)) return capCanvas(t, img, max);
  if (!img || Array.isArray(img) || shrunk.has(img) || !(Math.max(img.width, img.height) > max)) return;
  const bitmap = typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap;
  const html = typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement;
  const canvasIn = typeof HTMLCanvasElement !== 'undefined' && img instanceof HTMLCanvasElement;
  // (a picture's turn-over on upload, flipY, works on a canvas but not on an ImageBitmap: only bitmaps already the
  // right way up are redrawn; canvases drawn in code are left as they are. A model's picture (GLTFLoader, which
  // reads them as ImageBitmaps in Chrome and in Safari 17 on) is marked for sending before the loader sets its
  // flipY to false: looked at again once the loader is done with it, and sent again smaller if it was sent.)
  if (bitmap && t.flipY && !t.userData.capLater) {
    t.userData.capLater = true;
    setTimeout(() => { if (t.image === img && !t.flipY) { cap(t, max); if (t.image !== img) t.needsUpdate = true; } }, 0);
    return;
  }
  if (canvasIn) return capCanvas(t, img, max);
  if (!(html && img.complete) && !(bitmap && !t.flipY)) return;
  const k = max / Math.max(img.width, img.height), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
  shrunk.add(c);
  if (bitmap) img.close();
  t.image = c;
}
