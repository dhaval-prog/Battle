// The desktop app (Mac): the web game itself, the same build as the site (`npm run build`, dist/), in a native
// window. The files are inside the app and served to the window from app://game/ (a private, secure origin, so
// modules, workers, fetch and localStorage all work as on the site); nothing is loaded from the web but online
// play (the multiplayer server) and links opened in the browser. Packed into "D Battle Ground.app" by
// tools/build-mac.mjs (see there); no Electron install needed in the repository.
const { app, BrowserWindow, Menu, protocol, shell, net, session } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, 'dist');
const ORIGIN = 'app://game';
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } }]);
app.commandLine.appendSwitch('ignore-gpu-blocklist'); // (WebGL on every Mac, as Chrome gives it)
app.commandLine.appendSwitch('enable-gpu-rasterization');

const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.html': 'text/html', '.css': 'text/css', '.glb': 'model/gltf-binary', '.ktx2': 'image/ktx2', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

function serve() {
  protocol.handle('app', async (req) => {
    const u = new URL(req.url);
    let rel = decodeURIComponent(u.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(ROOT)) return new Response('no', { status: 403 });
    const res = await net.fetch(pathToFileURL(file).href).catch(() => null);
    if (!res || !res.ok) return new Response('not found', { status: 404 });
    const type = TYPES[path.extname(file).toLowerCase()];
    const headers = new Headers(res.headers);
    if (type) headers.set('content-type', type);
    headers.set('cross-origin-opener-policy', 'same-origin');
    return new Response(res.body, { status: 200, headers });
  });
}

function open() {
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 800, minHeight: 500,
    backgroundColor: '#000000', title: 'D Battle Ground', show: false,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false, spellcheck: false },
  });
  // (The game knows it's in the app: no "Get the app" buttons, and invite links point at the website.)
  win.webContents.setUserAgent(win.webContents.getUserAgent() + ' DBattleGroundApp/' + app.getVersion());
  win.once('ready-to-show', () => win.show());
  // Links out of the game (a release page, share links) open in the browser; the game's own pages stay here.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.loadURL(ORIGIN + '/');
  return win;
}

function menu() {
  const mac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    { role: 'editMenu' }, // (copy and paste: room codes, names)
    { label: 'View', submenu: [{ role: 'togglefullscreen' }, { role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }] },
    { role: 'windowMenu' },
  ]));
}

app.whenReady().then(() => {
  serve();
  menu();
  // The camera (Scan QR, to join a friend's room) and the pointer lock (mouse look) are the game's to use.
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'pointerLock', 'fullscreen', 'clipboard-sanitized-write', 'clipboard-read'].includes(perm)));
  open();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) open(); });
});
app.on('window-all-closed', () => app.quit());
