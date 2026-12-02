/* phone-text-scale.js - the phone's own font size, for the app's first Text size (#24, held4, hub ruling 11-28).

   A reader who has never chosen a Text size starts from the phone's (use-settings.js seeds settings.fontScale
   once, on a profile with no fontScale); after that only the app's own Text size changes it.

   Where each build reads it:
   - Android app: the native side's Configuration.fontScale (AppInterface.getFontScale). The WebView's own text
     zoom stays pinned at 100 (MainActivity a11y-ux-6), so the phone's size reaches the app through this seed only.
   - Safari (iOS/iPadOS): Dynamic Type, through the `-apple-system-body` system font: 17 px at the standard size.
   - Chrome: CSS env(preferred-text-scale), the OS font scale times the browser's own text setting. Read once
     through a probe's width; the page never opts into <meta name="text-scale">, so nothing scales twice.
   - Anything else (Firefox, an older APK without getFontScale): nothing is read and the app starts at 100%. */

const PROBE_ID = 'vot-phone-scale-probe';
const SAFARI_BODY_PX = 17;
const ENV_WIDTH = 'calc(100px * env(preferred-text-scale, 1))';
const MIN = 0.8, MAX = 3, STEP = 0.1;

/** @param {any} w */
function bridgeOf(w) { return w && w.AndroidBridge ? w.AndroidBridge : null; }

/** @param {any} w @param {string} prop @param {string} val */
function supports(w, prop, val) {
  try { return !!(w && w.CSS && typeof w.CSS.supports === 'function' && w.CSS.supports(prop, val)); } catch (_e) { return false; }
}

/** @param {any} w @param {(el: HTMLElement) => void} style @param {(cs: any) => number} read @returns {number | null} */
function probe(w, style, read) {
  const doc = w && w.document;
  if (!doc || !doc.body || typeof w.getComputedStyle !== 'function') return null;
  const el = doc.createElement('div');
  el.id = PROBE_ID;
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;left:-9999px;top:0;height:0;overflow:hidden';
  style(el);
  doc.body.appendChild(el);
  try { return read(w.getComputedStyle(el)); } catch (_e) { return null; } finally { el.remove(); }
}

/** @param {unknown} v @returns {number | null} */
function positive(v) { const n = parseFloat(String(v)); return Number.isFinite(n) && n > 0 ? n : null; }

/**
 * Whether this build can read the phone's font size at all (the Settings note says so only where it can).
 * @param {any} [w]
 */
export function canReadPhoneTextScale(w = typeof window !== 'undefined' ? window : undefined) {
  const b = bridgeOf(w);
  if (b) return typeof b.getFontScale === 'function';
  return supports(w, 'font', '-apple-system-body') || supports(w, 'width', ENV_WIDTH);
}

/**
 * The phone's font scale (1 = standard), or null when this build cannot read it.
 * @param {any} [w]
 * @returns {number | null}
 */
export function phoneTextScale(w = typeof window !== 'undefined' ? window : undefined) {
  const b = bridgeOf(w);
  if (b) {
    if (typeof b.getFontScale !== 'function') return null;
    try { return positive(b.getFontScale()); } catch (_e) { return null; }
  }
  if (supports(w, 'font', '-apple-system-body')) {
    const px = probe(w, (el) => { el.style.font = '-apple-system-body'; }, (cs) => parseFloat(cs.fontSize));
    const p = positive(px);
    return p == null ? null : p / SAFARI_BODY_PX;
  }
  if (supports(w, 'width', ENV_WIDTH)) {
    const px = probe(w, (el) => { el.style.width = ENV_WIDTH; }, (cs) => parseFloat(cs.width));
    const p = positive(px);
    return p == null ? null : p / 100;
  }
  return null;
}

/**
 * A phone scale as the Text size the app would store: clamped to 80-300 %, snapped to the 10 % steps of A-/A+.
 * null when it reads nothing or lands on 100 % (the default needs no seed).
 * @param {unknown} raw
 * @returns {string | null}
 */
export function seedTextScale(raw) {
  const n0 = positive(raw);
  if (n0 == null) return null;
  // The APK's bridge hands over a Kotlin Float: the phone's 1.15 ("Large") arrives as 1.149999976158142, below the
  // half step, and snapped to 110 % instead of the 120 % a 1.15 gets. Read it to three places first (1.15), so a
  // half step rounds up wherever it comes from; the 1e-9 keeps 1.15 / 0.1 = 11.4999... rounding up too.
  const n = Math.round(n0 * 1000) / 1000;
  const snapped = Math.round(Math.min(MAX, Math.max(MIN, n)) / STEP + 1e-9) * STEP;
  const s = String(Math.round(snapped * 100) / 100);
  return s === '1' ? null : s;
}
