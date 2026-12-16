// Builds the Mac app: the whole web game (the same build as the site) in a native window (desktop/main.js), as
// "D Battle Ground.app", one zip per kind of Mac: Apple silicon (arm64) and Intel (x64).
//
//   node tools/build-mac.mjs [--arch arm64,x64] [--no-build]
//
// It builds the game (vite build, with VITE_MP_SERVER / VITE_WEB_URL as for the site, so online play works),
// takes Electron's own macOS app (its release zip from GitHub, kept in .cache/electron), puts the game in it
// (Contents/Resources/app: desktop/main.js, desktop/package.json and dist/), names it and gives it its icon
// (native/icon.png), then signs it ad hoc (macOS on Apple silicon runs nothing unsigned) with rcodesign
// (https://github.com/indygreg/apple-platform-rs, runs on Linux too: RCODESIGN=/path/to/rcodesign, or on PATH;
// on a Mac, `codesign` is used if rcodesign isn't there). Not notarised: macOS calls a downloaded
// copy "damaged" until the player runs xattr -cr on it (the home page shows how). Writes build/mac/D-Battle-Ground-mac-<arch>.zip.
// Needs curl, unzip and zip.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ELECTRON = process.env.ELECTRON_VERSION || '45.8.0';
const NAME = 'D Battle Ground';
const ID = 'com.battle.desktop';
const args = process.argv.slice(2);
const archArg = args.includes('--arch') ? args[args.indexOf('--arch') + 1] : 'arm64,x64';
const ARCHS = archArg.split(',').map((s) => s.trim()).filter(Boolean);
const OUT = path.join(ROOT, 'build', 'mac');
const CACHE = path.join(ROOT, '.cache', 'electron');
const run = (cmd, a, opts = {}) => execFileSync(cmd, a, { stdio: 'inherit', ...opts });
const has = (cmd) => { try { execFileSync('sh', ['-c', `command -v "${cmd}"`], { stdio: 'ignore' }); return true; } catch { return false; } };

const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8')).version;
if (!args.includes('--no-build')) run('npx', ['vite', 'build'], { cwd: ROOT });
const dist = path.join(ROOT, 'dist');
if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('no dist/: run the build first');

// The app's icon: an .icns holding the 512 px PNG (macOS scales it for the Dock and Finder).
function icns(png) {
  const data = fs.readFileSync(png);
  const entry = Buffer.alloc(8); entry.write('ic09', 0, 'ascii'); entry.writeUInt32BE(8 + data.length, 4);
  const head = Buffer.alloc(8); head.write('icns', 0, 'ascii'); head.writeUInt32BE(16 + data.length, 4);
  return Buffer.concat([head, entry, data]);
}
// Info.plist: Electron's, renamed, with what the game asks of the Mac (the camera, for Scan QR).
function plist(file) {
  let s = fs.readFileSync(file, 'utf8');
  const set = (key, value) => {
    const re = new RegExp(`(<key>${key}</key>\\s*<string>)[^<]*(</string>)`);
    s = re.test(s) ? s.replace(re, `$1${value}$2`) : s.replace(/<\/dict>\s*<\/plist>\s*$/, `\t<key>${key}</key>\n\t<string>${value}</string>\n</dict>\n</plist>\n`);
  };
  set('CFBundleName', NAME);
  set('CFBundleDisplayName', NAME);
  set('CFBundleIdentifier', ID);
  set('CFBundleShortVersionString', version);
  set('CFBundleVersion', version);
  set('NSCameraUsageDescription', 'Scan QR uses the camera to read a friend’s room code.');
  set('NSMicrophoneUsageDescription', 'The game does not record sound.');
  set('LSApplicationCategoryType', 'public.app-category.action-games');
  s = s.replace(/\s*<key>ElectronAsarIntegrity<\/key>\s*<dict>[\s\S]*?<\/dict>\s*<\/dict>/, ''); // (it vouched for the default app, now gone)
  fs.writeFileSync(file, s);
}
function sign(app) {
  const rc = process.env.RCODESIGN || (has('rcodesign') ? 'rcodesign' : null);
  if (rc) { run(rc, ['sign', app], { stdio: ['ignore', 'ignore', 'inherit'] }); return 'rcodesign (ad hoc)'; }
  if (has('codesign')) { run('codesign', ['--force', '--deep', '--sign', '-', app]); return 'codesign (ad hoc)'; }
  console.warn('!! not signed: set RCODESIGN (or put rcodesign on PATH). Apple silicon Macs will call it damaged.');
  return 'unsigned';
}

fs.mkdirSync(CACHE, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
for (const arch of ARCHS) {
  const zipName = `electron-v${ELECTRON}-darwin-${arch}.zip`, zip = path.join(CACHE, zipName);
  if (!fs.existsSync(zip)) {
    console.log(`downloading Electron ${ELECTRON} for ${arch}…`);
    run('curl', ['-fsSL', '-o', zip + '.part', `https://github.com/electron/electron/releases/download/v${ELECTRON}/${zipName}`]);
    fs.renameSync(zip + '.part', zip);
  }
  const dir = path.join(OUT, arch);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  run('unzip', ['-q', zip, '-d', dir]); // (keeps the frameworks' symlinks)
  const app = path.join(dir, `${NAME}.app`);
  fs.renameSync(path.join(dir, 'Electron.app'), app);
  const res = path.join(app, 'Contents', 'Resources');
  plist(path.join(app, 'Contents', 'Info.plist'));
  fs.writeFileSync(path.join(res, 'electron.icns'), icns(path.join(ROOT, 'native', 'icon.png')));
  fs.rmSync(path.join(res, 'default_app.asar'), { force: true });
  const appDir = path.join(res, 'app');
  fs.mkdirSync(appDir, { recursive: true });
  for (const f of ['main.js', 'package.json']) fs.copyFileSync(path.join(ROOT, 'desktop', f), path.join(appDir, f));
  fs.cpSync(dist, path.join(appDir, 'dist'), { recursive: true });
  const how = sign(app);
  const out = path.join(OUT, `D-Battle-Ground-mac-${arch}.zip`);
  fs.rmSync(out, { force: true });
  run('zip', ['-qry', '-X', out, `${NAME}.app`], { cwd: dir }); // (-y: symlinks as symlinks, as the frameworks need)
  console.log(`${path.relative(ROOT, out)}: ${(fs.statSync(out).size / 1048576).toFixed(0)} MB, ${arch}, signed: ${how}`);
}
