// QR codes for the online lobby: qrSvg(text) draws one (an <svg>, black on white), and scanQR() opens the
// camera full screen and gives back the first code it reads (or null: closed, no camera, refused).
// Reading uses the browser's BarcodeDetector where there is one (Chrome on Android); elsewhere (iPhone
// Safari) jsQR, loaded only when the scanner first opens.
import qrcode from 'qrcode-generator';

export function qrSvg(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

// A room code from what a QR code says: a game link (…?room=CODE) or the bare code.
export function roomFrom(text) {
  let code = null;
  try { code = new URL(text).searchParams.get('room'); } catch { code = /^[A-Za-z0-9]{3,16}$/.test(text.trim()) ? text.trim() : null; }
  return code ? code.replace(/[^A-Za-z0-9]/g, '').slice(0, 16).toUpperCase() || null : null;
}

export function scanQR() {
  return new Promise((done) => {
    const el = document.createElement('div');
    el.id = 'qrScan';
    el.innerHTML = '<video playsinline muted></video><div class="qs-frame"></div><p class="qs-note">Point the camera at a room’s QR code</p><button type="button" class="qs-close">Cancel</button>';
    document.body.appendChild(el);
    const video = el.querySelector('video'), note = el.querySelector('.qs-note');
    let stream = null, over = false;
    const finish = (v) => {
      if (over) return;
      over = true;
      stream?.getTracks().forEach((t) => t.stop());
      el.remove();
      done(v);
    };
    el.querySelector('.qs-close').addEventListener('click', () => finish(null));
    if (!navigator.mediaDevices?.getUserMedia) { note.textContent = 'This browser can’t use the camera here.'; return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(async (s) => {
      if (over) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      video.srcObject = s;
      await video.play().catch(() => {});
      let read;
      if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats?.().catch(() => []))?.includes('qr_code')) {
        const bd = new BarcodeDetector({ formats: ['qr_code'] });
        read = async () => (await bd.detect(video).catch(() => []))[0]?.rawValue ?? null;
      } else {
        const jsQR = (await import('jsqr')).default;
        const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
        read = async () => {
          const w = video.videoWidth, h = video.videoHeight;
          if (!w || !h) return null;
          const k = Math.min(1, 640 / Math.max(w, h));
          cv.width = Math.round(w * k); cv.height = Math.round(h * k);
          g.drawImage(video, 0, 0, cv.width, cv.height);
          return jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
        };
      }
      const loop = async () => {
        if (over) return;
        const text = await read();
        if (text) {
          if (roomFrom(text)) return finish(text);
          note.textContent = 'That QR code isn’t a room link.';
        }
        setTimeout(loop, 120);
      };
      loop();
    }, () => { note.textContent = 'No camera: allow camera access to scan.'; });
  });
}
