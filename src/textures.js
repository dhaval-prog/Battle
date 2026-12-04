// Loading pictures that are KTX2 (compressed on the graphics card, tools/ktx2.mjs). One KTX2 loader for the
// whole game; the transcoder (public/basis/) turns the files into whatever this GPU reads.
import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';

let ktx2 = null;
export function ktx2Loader(renderer) {
  if (!ktx2) {
    ktx2 = new KTX2Loader().setTranscoderPath('/basis/');
    if (renderer) ktx2.detectSupport(renderer);
  }
  return ktx2;
}

// Like TextureLoader.load: hands back a texture straight away (its settings can be set now) and fills it in
// when the file has arrived. A .ktx2 file comes in compressed; any other picture as usual.
export function loadTexture(url, renderer) {
  if (!/\.ktx2$/i.test(url)) return new THREE.TextureLoader().load(url);
  const t = new THREE.CompressedTexture([], 0, 0);
  ktx2Loader(renderer).load(url, (k) => {
    const keep = { wrapS: t.wrapS, wrapT: t.wrapT, anisotropy: t.anisotropy, repeat: t.repeat.clone(), offset: t.offset.clone(), flipY: t.flipY, userData: t.userData };
    t.image = k.image;
    t.mipmaps = k.mipmaps;
    t.format = k.format;
    t.type = k.type;
    t.colorSpace = k.colorSpace;
    t.minFilter = k.minFilter;
    t.magFilter = k.magFilter;
    t.generateMipmaps = false;
    Object.assign(t, keep);
    t.needsUpdate = true;
    k.dispose();
  }, undefined, (e) => console.warn('texture', url, e));
  return t;
}
