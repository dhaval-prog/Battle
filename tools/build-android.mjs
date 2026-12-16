// Builds the Android app: the whole web game (the same build as the site) in a full-screen WebView
// (android/src/.../MainActivity.java), as build/android/D-Battle-Ground-Android.apk.
//
//   node tools/build-android.mjs [--no-build]
//
// It builds the game (vite build, with VITE_MP_SERVER / VITE_WEB_URL as for the site, so online play works),
// puts it in the APK as assets/game/ (models, textures and sounds stored uncompressed: they're compressed already,
// and the app reads them straight out of the APK), compiles the activity against the platform's android.jar and
// signs the APK. No Gradle and no libraries: the Android SDK's build tools only.
//   ANDROID_HOME          the SDK (build-tools/<newest> and platforms/android-36/android.jar in it), or
//   ANDROID_BUILD_TOOLS   a build-tools folder (aapt2, d8, zipalign, apksigner) and
//   ANDROID_JAR           an android.jar (platform 36).
//   ANDROID_KEYSTORE      the signing key (a .jks); ANDROID_KEYSTORE_PASS its password (default "dbattleground"),
//                         ANDROID_KEY_ALIAS its key (default "dbattleground"). Without one, a new key is made at
//                         .android-keystore/dbattleground.jks (not in git). Keep it: an update to the app must be
//                         signed with the same key, or phones refuse to install it over the old one.
// The version is desktop/package.json's (the Mac app's), versionCode major*10000 + minor*100 + patch.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SRC = path.join(ROOT, 'android');
const OUT = path.join(ROOT, 'build', 'android');
const args = process.argv.slice(2);
const run = (cmd, a, opts = {}) => execFileSync(cmd, a, { stdio: 'inherit', ...opts });

// The SDK's tools.
function sdk() {
  let bt = process.env.ANDROID_BUILD_TOOLS, jar = process.env.ANDROID_JAR;
  const home = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!bt && home) {
    const dir = path.join(home, 'build-tools');
    const v = fs.existsSync(dir) ? fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop() : null;
    if (v) bt = path.join(dir, v);
  }
  if (!jar && home) jar = path.join(home, 'platforms', 'android-36', 'android.jar');
  if (!bt || !fs.existsSync(path.join(bt, 'aapt2'))) throw new Error('no Android build tools: set ANDROID_HOME or ANDROID_BUILD_TOOLS');
  if (!jar || !fs.existsSync(jar)) throw new Error('no android.jar (platform 36): set ANDROID_HOME or ANDROID_JAR');
  return { bt, jar, tool: (n) => path.join(bt, n) };
}
const { jar, tool } = sdk();

const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8')).version;
const [maj, min, pat] = version.split('.').map((n) => parseInt(n, 10) || 0);
const code = maj * 10000 + min * 100 + pat;

if (!args.includes('--no-build')) run('npx', ['vite', 'build'], { cwd: ROOT });
const dist = path.join(ROOT, 'dist');
if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('no dist/: run the build first');

fs.rmSync(OUT, { recursive: true, force: true });
const W = (...p) => path.join(OUT, 'work', ...p);
fs.mkdirSync(W('res', 'mipmap-xxxhdpi'), { recursive: true });
// Resources: android/res, and the icon (native/icon.png, the same as the Mac app's).
fs.cpSync(path.join(SRC, 'res'), W('res'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'native', 'icon.png'), W('res', 'mipmap-xxxhdpi', 'icon.png'));
run(tool('aapt2'), ['compile', '--dir', W('res'), '-o', W('res.zip')]);
// The game: assets/game/.
fs.mkdirSync(W('assets'), { recursive: true });
fs.cpSync(dist, W('assets', 'game'), { recursive: true });
const stored = ['glb', 'ktx2', 'png', 'jpg', 'jpeg', 'webp', 'wasm', 'mp3', 'ogg', 'woff2'].flatMap((e) => ['-0', e]);
run(tool('aapt2'), ['link', '-o', W('base.apk'), '-I', jar, '--manifest', path.join(SRC, 'AndroidManifest.xml'),
  '--version-code', String(code), '--version-name', version, '--min-sdk-version', '26', '--target-sdk-version', '36',
  '-A', W('assets'), ...stored, W('res.zip')]);
// The activity: Java against android.jar, then dex.
const java = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (p.endsWith('.java')) java.push(p); } })(path.join(SRC, 'src'));
fs.mkdirSync(W('classes'), { recursive: true });
run('javac', ['-nowarn', '-Xlint:-options', '-source', '8', '-target', '8', '-encoding', 'UTF-8', '-bootclasspath', jar, '-classpath', jar, '-d', W('classes'), ...java]);
const classes = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (p.endsWith('.class')) classes.push(p); } })(W('classes'));
fs.mkdirSync(W('dex'), { recursive: true });
run(tool('d8'), ['--release', '--min-api', '26', '--lib', jar, '--output', W('dex'), ...classes]);
run('zip', ['-qj', W('base.apk'), W('dex', 'classes.dex')]);
run(tool('zipalign'), ['-P', '16', '-f', '4', W('base.apk'), W('aligned.apk')]); // (-P 16: native libs on 16 KB pages; none here)
// Signing.
let ks = process.env.ANDROID_KEYSTORE;
const pass = process.env.ANDROID_KEYSTORE_PASS || 'dbattleground', alias = process.env.ANDROID_KEY_ALIAS || 'dbattleground';
if (!ks) {
  ks = path.join(ROOT, '.android-keystore', 'dbattleground.jks');
  if (!fs.existsSync(ks)) {
    fs.mkdirSync(path.dirname(ks), { recursive: true });
    run('keytool', ['-genkeypair', '-keystore', ks, '-storepass', pass, '-keypass', pass, '-alias', alias, '-keyalg', 'RSA', '-keysize', '4096',
      '-validity', '10000', '-dname', 'CN=D Battle Ground'], { stdio: ['ignore', 'ignore', 'inherit'] });
    console.log(`made a new signing key: ${path.relative(ROOT, ks)} (keep it for updates)`);
  }
}
const apk = path.join(OUT, 'D-Battle-Ground-Android.apk');
run(tool('apksigner'), ['sign', '--ks', ks, '--ks-pass', `pass:${pass}`, '--key-pass', `pass:${pass}`, '--ks-key-alias', alias, '--out', apk, W('aligned.apk')]);
fs.rmSync(apk + '.idsig', { force: true });
console.log(`${path.relative(ROOT, apk)}: ${(fs.statSync(apk).size / 1048576).toFixed(0)} MB, version ${version} (${code})`);
