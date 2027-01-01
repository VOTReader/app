/* e2e-faces - run a layout walk in the faces a phone draws, not the ones this machine falls back to.
   ─────────────────────────────────────────────────────────────────────────────────────────────────
   WHY (lw-engine-12, 2026-12-03). The default look (System Serif, 'classic') paints every title, row name and
   reading line in the OS's own serif: Noto Serif (static 400/700 TTFs) on Android, Times New Roman on Windows,
   DejaVu/Liberation on CI's Linux. Noto Serif is the widest of them, so a label that fits on the laptop can be
   word-broken on the phone ("Scrip-tures" at 165 %, lw-check-14) and no walk saw it. The UI face is the shipped
   Atkinson Hyperlegible everywhere, so only the serif stacks differ by OS.

   Two routes, one switch each on the walks that use this module:
     --android <serial>  the true check: drive the Chrome inside an Android emulator (or device) over CDP. adb
                         forwards Chrome's devtools socket to a free port here and reverses the walk's server port,
                         so the app opens as http://localhost:<port>/ (a secure origin there) and paints in the
                         device's own fonts. Fresh storage per run = a fresh phone port (a new origin).
     --fonts-dir <dir>   the keepable check (CI): any Chrome, with the generic `serif` in the app's CSS, HTML and JS
                         served as the family VOTAndroidSerif built from <dir>'s NotoSerif-{Regular,Bold,Italic,
                         BoldItalic}.ttf (weights 400/700 only, as Android declares them in /system/etc/fonts.xml,
                         so a 600 title resolves to the Bold face exactly as on the phone), and Georgia / Times
                         dropped from the stacks (Android has neither). tools/fixtures/android-fonts holds the
                         Android 16 files (OFL 1.1, LICENSE beside them). walk-kit.mjs's `android: true` is this one. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const ANDROID_FONTS = resolve(HERE, 'fixtures', 'android-fonts');

// ── --fonts-dir: rewrite what the server sends ─────────────────────────────────────────────────────────
const FACES = [['Regular', 400, 'normal'], ['Bold', 700, 'normal'], ['Italic', 400, 'italic'], ['BoldItalic', 700, 'italic']];
export const ANDROID_SERIF = 'VOTAndroidSerif';   // an unquoted CSS identifier: safe inside '...' and "..." strings alike

/** The @font-face block for the served faces (urls under /__android-fonts/). */
export function androidFontFaces(fontsDir) {
  return FACES.map(([f, w, s]) => {
    if (!existsSync(resolve(fontsDir, `NotoSerif-${f}.ttf`))) throw new Error(`--fonts-dir: no NotoSerif-${f}.ttf in ${fontsDir}`);
    return `@font-face{font-family:${ANDROID_SERIF};font-weight:${w};font-style:${s};src:url('/__android-fonts/NotoSerif-${f}.ttf') format('truetype');font-display:block}`;
  }).join('\n');
}

/** Rewrite one served text file so the generic serif is the Android one. Exported for its test. */
export function rewriteForAndroid(text, ext, faces) {
  let out = text
    .replace(/(?<![-\w])Georgia\s*,\s*/g, '')
    .replace(/(['"]?)Times New Roman\1\s*,\s*/g, '')
    .replace(/(?<![-\w$.])serif(?![-\w$])/g, ANDROID_SERIF);
  if (ext === '.css') out = faces + '\n' + out;
  if (ext === '.html') out = out.replace(/<head>/i, `<head><style id="vot-android-faces">${faces}</style>`);
  return out;
}

/** A request handler step for the walks' own servers: returns true when it answered. */
export function serveAndroidFaces(fontsDir) {
  const faces = androidFontFaces(fontsDir);
  return {
    font(urlPath, res) {
      const m = /^\/__android-fonts\/(NotoSerif-(?:Regular|Bold|Italic|BoldItalic)\.ttf)$/.exec(urlPath);
      if (!m) return false;
      res.writeHead(200, { 'Content-Type': 'font/ttf', 'Cache-Control': 'no-store' }); res.end(readFileSync(resolve(fontsDir, m[1])));
      return true;
    },
    body(buf, ext) { return ['.css', '.html', '.js'].includes(ext) ? Buffer.from(rewriteForAndroid(buf.toString('utf8'), ext, faces)) : buf; },
  };
}

// ── --android: Chrome inside an emulator over CDP ──────────────────────────────────────────────────────
const ADB = process.env.ADB || (existsSync('D:/platform-tools/adb.exe') ? 'D:/platform-tools/adb.exe' : 'adb');
const adb = (serial, ...a) => execFileSync(ADB, ['-s', serial, ...a], { encoding: 'utf8', windowsHide: true, env: { ...process.env, MSYS_NO_PATHCONV: '1' } }).trim();

/** Connects puppeteer to the device's Chrome. Returns { browser, urlFor(serverPort) -> base url, close() }.
    urlFor maps a fresh device port onto the server each call, so every run starts on an empty origin. */
export async function connectAndroid(puppeteer, serial) {
  if (adb(serial, 'shell', 'getprop', 'sys.boot_completed') !== '1') throw new Error(`${serial}: not booted`);
  adb(serial, 'shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', 'about:blank', 'com.android.chrome');
  const port = Number(adb(serial, 'forward', 'tcp:0', 'localabstract:chrome_devtools_remote'));
  let browser = null;
  for (let i = 0; i < 40 && !browser; i++) {
    try { browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: null, protocolTimeout: 120000 }); }
    catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  if (!browser) throw new Error(`${serial}: Chrome's devtools socket did not answer on tcp:${port}`);
  const reversed = [];
  let next = 41000 + Math.floor(Math.random() * 2000);
  // Each run's origin caches the corpus (IndexedDB + Cache Storage, ~100 MB): clear it when the next run starts, or a
  // phone image with little free space fills up and the app runs on with its storage closed (FILE_ERROR_NO_SPACE).
  const session = await browser.target().createCDPSession();
  const clear = async (p) => { try { await session.send('Storage.clearDataForOrigin', { origin: `http://localhost:${p}`, storageTypes: 'all' }); } catch { /* gone */ } };
  return {
    browser,
    clear,
    urlFor(serverPort) {
      if (reversed.length) clear(reversed[reversed.length - 1]);
      const p = next++;
      adb(serial, 'reverse', `tcp:${p}`, `tcp:${serverPort}`); reversed.push(p);
      return `http://localhost:${p}/index.html`;
    },
    async close() {
      for (const p of reversed) await clear(p);
      try { await browser.disconnect(); } catch { /* gone */ }
      for (const p of reversed) { try { adb(serial, 'reverse', '--remove', `tcp:${p}`); } catch { /* gone */ } }
      try { adb(serial, 'forward', '--remove', `tcp:${port}`); } catch { /* gone */ }
    },
  };
}
