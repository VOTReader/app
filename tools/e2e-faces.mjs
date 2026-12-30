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
                         Android 16 files (OFL 1.1, LICENSE beside them).
   textCuts() is the in-page detector both routes share: every visible text box that is cut, clipped, spills or
   breaks a word across lines. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const ANDROID_FONTS = resolve(HERE, 'fixtures', 'android-fonts');

/** The face switches from argv: { android: serial|null, fontsDir: abs path|null, label }. */
export function faceArgs(argv) {
  const at = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
  const android = at('--android');
  let fontsDir = at('--fonts-dir');
  if (fontsDir === 'android') fontsDir = ANDROID_FONTS;
  if (fontsDir) fontsDir = resolve(fontsDir);
  if (android && fontsDir) throw new Error('--android and --fonts-dir are two routes to the same faces: pick one');
  return { android, fontsDir, label: android ? `android:${android}` : fontsDir ? 'fonts-dir' : 'host' };
}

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

/** Puppeteer's setViewport for a phone width; 'device' leaves the device's own metrics alone (Android only). */
export async function phoneViewport(page, width, onAndroid) {
  if (width === 'device') {
    if (onAndroid) { const c = await page.createCDPSession(); await c.send('Emulation.clearDeviceMetricsOverride'); await c.detach(); return; }
    width = 412;
  }
  // 'WxH' (lw-ui-17): a phone on its side (800x360) or a tablet (1024x768); a bare width is a phone held upright, 800 high.
  const m = /^(\d+)x(\d+)$/.exec(String(width));
  await page.setViewport({ width: m ? Number(m[1]) : Number(width), height: m ? Number(m[2]) : 800, deviceScaleFactor: onAndroid ? 2.625 : 2, isMobile: true, hasTouch: true });
}

// ── the shared detector (runs in the page) ─────────────────────────────────────────────────────────────
/** Every visible element owning a text run whose words are not all shown whole. Kinds:
      broke  a word drawn on two lines (no hyphen or dash in the source: overflow-wrap / word-break split it);
      clip   an ellipsis or line clamp is hiding text;
      spill  the text runs past its box's right edge (nowrap) or past the screen;
    px is how far it is over (0 for a broken word). Text under svg/aria-hidden and in sideways strips is left out. */
export function textCuts() {
  const vw = window.innerWidth;
  const out = [];
  const name = (e) => {
    const c = typeof e.className === 'string' ? e.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    return e.tagName.toLowerCase() + (c ? '.' + c : '');
  };
  const strip = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const cs = getComputedStyle(p); if (/auto|scroll/.test(cs.overflowX) && p.scrollWidth > p.clientWidth + 1 && p.scrollHeight <= p.clientHeight + 1) return true; } return false; };
  // a row folded into one pixel until the keyboard is on it, or a screen reader steps through it (the selection toolbar's steps)
  const folded = (e) => { for (let p = e; p && p !== document.body; p = p.parentElement) if (p.offsetWidth <= 2 && p.offsetHeight <= 2 && getComputedStyle(p).overflow !== 'visible') return true; return false; };
  for (const el of document.body.querySelectorAll('*')) {
    if (el.closest('svg, script, style, noscript, [aria-hidden="true"], .sr-only, .visually-hidden')) continue;
    const own = [...el.childNodes].filter((c) => c.nodeType === 3 && /\S/.test(c.nodeValue));
    if (!own.length) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
    const r = el.getBoundingClientRect();
    // the whole page, not just the first screen (a tile below the fold is still what a reader scrolls to)
    if (!(r.width > 0 && r.height > 0) || r.right < 0 || r.left > vw) continue;
    if (r.width < 2 || r.height < 2 || folded(el)) continue;
    if (el.offsetWidth <= 4 && /inset\(50%\)/.test(cs.clipPath)) continue;   // a button for a screen reader alone, drawn only when it has the focus
    const text = el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40);
    const fs = parseFloat(cs.fontSize);
    // clipped by ellipsis or clamp (the box itself, or its nearest block when the run is inline)
    const box = /^inline/.test(cs.display) ? el.parentElement : el;
    const bs = getComputedStyle(box);
    if (bs.textOverflow === 'ellipsis' && box.scrollWidth > box.clientWidth + 1) { out.push({ kind: 'clip', el: name(box), text, px: box.scrollWidth - box.clientWidth, fs }); continue; }
    if (bs.webkitLineClamp && bs.webkitLineClamp !== 'none' && box.scrollHeight > box.clientHeight + 1) { out.push({ kind: 'clip', el: name(box), text, px: box.scrollHeight - box.clientHeight, fs }); continue; }
    // a word split across two lines
    let broke = null;
    for (const n of own) {
      for (const m of n.data.matchAll(/[^\s\u00ad\u2014-]+/g)) {
        if (m[0].length < 2) continue;
        const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
        const tops = new Set([...rg.getClientRects()].filter((q) => q.width > 0.5).map((q) => Math.round(q.top)));
        if (tops.size > 1) { broke = m[0]; break; }
      }
      if (broke) break;
    }
    if (broke) { out.push({ kind: 'broke', el: name(el), text, word: broke, px: 0, fs }); continue; }
    // the text's own extent past its box (nowrap spill) or past the screen
    if (strip(el)) continue;
    let right = -Infinity;
    for (const n of own) { const rg = document.createRange(); rg.selectNodeContents(n); for (const q of rg.getClientRects()) if (q.width > 0.5) right = Math.max(right, q.right); }
    const over = Math.max(right - vw, (box.scrollWidth > box.clientWidth + 1 && bs.overflowX !== 'visible') ? box.scrollWidth - box.clientWidth : 0, right - box.getBoundingClientRect().right - 1);
    if (over > 1) out.push({ kind: 'spill', el: name(el), text, px: Math.round(over), fs });
  }
  return out;
}

// ── unreachable (lw-ui-17, runs in the page) ──────────────────────────────────────────────────────────────
/** Controls inside a fixed layer (a sheet, a bar, the player; not the top nav or the tab bar) that no scroll can bring
    24 px of on screen: a scrolling box around the control must be able to show it inside the part of that box the screen
    shows, else the control must already be on screen. The page's own rows scroll with the document and are not looked at.
    On a phone on its side a sheet taller than 360 px that does not scroll hides its Save. Returns their labels. */
export function unreachable() {
  const vw = window.innerWidth, H = window.innerHeight;
  const label = (e) => (e.getAttribute('aria-label') || e.textContent.trim().replace(/\s+/g, ' ')).slice(0, 26) || e.tagName.toLowerCase();
  const shownLayer = (e) => {
    for (let p = e; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.visibility === 'hidden' || cs.display === 'none' || p.inert || p.getAttribute('aria-hidden') === 'true') return null;
      if (cs.position === 'fixed') { const r = p.getBoundingClientRect(); return r.bottom > 0 && r.top < H && r.right > 0 && r.left < vw && r.width > 0 && r.height > 0 ? p : null; }
    }
    return null;
  };
  const reachable = (e, layer) => {
    const r = e.getBoundingClientRect(); const h = Math.min(r.height, 24);
    if (r.top >= -1 && r.top + h <= H + 1) return true;
    for (let p = e.parentElement; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/auto|scroll/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 1) {
        const sr = p.getBoundingClientRect();
        const vtop = Math.max(0, sr.top) - sr.top, vbot = Math.min(H, sr.bottom) - sr.top;   // the part of the box on screen
        const c = r.top - sr.top + p.scrollTop; const maxS = p.scrollHeight - p.clientHeight;
        if (vbot - vtop >= h && Math.max(0, c + h - vbot) <= Math.min(maxS, c - vtop) + 1) return true;
      }
      if (p === layer) break;
    }
    return false;
  };
  return [...document.querySelectorAll('button,[role=button],a[href],input,select,textarea,[role=switch],[role=menuitem]')]
    .filter((e) => { const r = e.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0) || e.disabled) return false; const layer = shownLayer(e); return !!layer && !layer.matches('.tabbar, .top-nav') && !reachable(e, layer); })
    .map(label);
}
