/**
 * U16 — headless render-walk gate for CI.
 *
 * smoke-lite.js (the existing CI check) is Node-only + structural (globals diff,
 * scripture-resolution presence). It renders ZERO screens, so the black-screen
 * class — a screen that builds clean but renders blank because a refactor moved
 * a helper out from under it — can slip every gate. This runs the REAL
 * 13-screen render walk + both annotation round-trips (tools/smoke.js) against
 * the BUILT bundles in headless Chrome, the cheapest enforced coverage over the
 * 83-file ui/ tree without 83 component tests.
 *
 * Flow: serve app/src/main/assets (no-store) → launch headless Chrome → load
 * index.html → wait for app mount → PRE-LOAD the lazy corpora (so the walk's
 * Volumes/Scriptures/Studies screens have their data and don't read as
 * "Loading…") → inject smoke.js via page.evaluate (NOT addScriptTag: the U10
 * hashed CSP blocks inline-script injection, but CDP Runtime.evaluate is
 * CSP-exempt, same as DevTools) → run votSmoke() → exit 0 on PASS, 1 on FAIL.
 * The same attempt finishes with a worst-case reading-toolbar geometry audit
 * at 360x800 so overflow hidden by the app shell cannot silently clip controls.
 *
 * Every uncaught page error raised while the page is open is part of the
 * verdict (foldPageErrors, 2026-09-03). React's ErrorBoundary only sees render;
 * a TypeError thrown from a click handler, a store subscriber, a timer or an
 * async effect during the walk leaves the screen painted and isCrashed() blind,
 * and until 2026-09-03 this harness collected those errors and printed them
 * only after the walk had already failed for another reason — so they passed
 * green. RED-proved: a `setTimeout(() => { throw ... }, 4000)` appended to
 * dist/bundle-b.js exited 0 with a PASS line on the old verdict.
 * Every browser console.error line is part of it too (foldConsoleErrors,
 * 2026-11-01), boot to close, except a failed load from another origin.
 *
 * Local: `npm run smoke:ci`. CI: a step after `npm run build`.
 */

import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixLine, failureReport } from './e2e-walk-lib.mjs';
import { FLOOR_CHROME, NEWER_THAN_FLOOR, applyFloorShim } from './floor-shim.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = resolve(root, 'app/src/main/assets');
const smokeSrc = readFileSync(resolve(root, 'tools/smoke.js'), 'utf8');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm',
};

function startServer() {
  const server = http.createServer((req, res) => {
    let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath === '/' || urlPath === '') urlPath = '/index.html';
    // Resolve + contain to assetsDir (no path traversal).
    const filePath = normalize(resolve(assetsDir, '.' + urlPath));
    if (!filePath.startsWith(assetsDir) || !existsSync(filePath) || !statSync(filePath).isFile()) {
      res.writeHead(404); res.end('not found'); return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(readFileSync(filePath));
  });
  return new Promise((res) => server.listen(0, '127.0.0.1', () => res(server)));
}

async function auditCompactReadingNav(page) {
  await page.setViewport({ width: 360, height: 800 });
  const clickButton = async (pattern) => {
    let clicked = false;
    for (let i = 0; i < 25 && !clicked; i++) {   // a contents page may still be arriving
      if (i) await new Promise((r) => setTimeout(r, 200));
      clicked = await page.evaluate((source) => {
        const re = new RegExp(source, 'i');
        const button = Array.from(document.querySelectorAll('button')).find((el) => re.test((el.textContent || '').trim()));
        if (!button) return false;
        button.click();
        return true;
      }, pattern.source);
    }
    if (!clicked) {
      const there = await page.evaluate(() => Array.from(document.querySelectorAll('.screen-layout button')).slice(0, 12).map((b) => (b.textContent || '').trim().slice(0, 40)));
      throw new Error(`compact-nav route button not found: ${pattern}; the page has ${JSON.stringify(there)}`);
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 550));
  };

  const onHome = await page.evaluate(() => !!Array.from(document.querySelectorAll('button')).find((el) => /Prophetic Letters/i.test(el.textContent || '')));
  if (!onHome) {
    const clickedHome = await page.evaluate(() => {
      const button = document.querySelector('button[title="Home"]');
      if (!button) return false;
      button.click();
      return true;
    });
    if (!clickedHome) throw new Error('compact-nav Home button not found');
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 550));
  }
  await clickButton(/Prophetic Letters/);
  await clickButton(/^Words To Live By:\s*Part One/);   // the row: a "Continue" card names the collection too, and opens the entry
  // The first entry's row: its number in the left column ("Entry" is there for a screen reader), its name, then
  // its time with nothing between ("Introduction1 min"), so no \b after the name.
  await clickButton(/^Entry\s*1\s*Introduction/);

  return page.evaluate(() => {
    const nav = document.querySelector('.top-nav');
    if (!nav) return { ok: false, error: 'top nav missing' };
    const bounds = nav.getBoundingClientRect();
    const items = Array.from(nav.children).filter((el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    }).map((el) => {
      const rect = el.getBoundingClientRect();
      return {
        label: el.getAttribute('aria-label') || el.getAttribute('title') || el.className || el.tagName,
        left: Math.round(rect.left * 10) / 10,
        right: Math.round(rect.right * 10) / 10,
      };
    });
    const clipped = items.filter((item) => item.left < bounds.left - 1 || item.right > bounds.right + 1);
    const labels = items.map((item) => item.label);
    // C2-C [C3]: this walk ends on a WTLB Part One entry, and the back
    // affordance now names that destination instead of the generic word
    // "Index" — so the live assertion names it too (and is stronger for it:
    // "Back to Index" would have passed on any WTLB-family screen).
    const hasBack = labels.some((label) => /Back to Part One/i.test(String(label)));
    const hasHome = labels.some((label) => /^Home$/i.test(String(label)));
    return { ok: clipped.length === 0 && hasBack && hasHome, clipped, hasBack, hasHome, items };
  });
}

// ── A finger, not a box: every control a phone reader taps is at least 24 px ──
// WCAG 2.2 AA 2.5.8 asks for a 24 x 24 CSS px target. The reader audit of
// 2026-09-22 measured every letter's footnote marker at 18 x 18 and Search's
// BOOK ORDER toggle at 80 x 22 on a 412 px phone. The fix grows the HIT AREA
// (a transparent ring), not the drawing, so the box the eye sees stays 18 px and
// getBoundingClientRect() cannot tell a fixed marker from a broken one. This
// probe asks what a finger actually hits: 8 points on a 24 px circle around the
// control's centre must all land on the control (or inside it). Skipped, as the
// rule allows or as a finger cannot reach: display:inline targets in running text
// (the inline exception), disabled or inert controls, a control whose centre is
// covered by something else (a sheet, the nav), and one whose circle leaves the
// viewport or runs under a fixed or sticky bar it is not part of (ra3: a list card
// scrolled half under the tab bar is off-screen there, not small; a small control
// IN the bar is still judged). Runs IN THE PAGE (page.evaluate), so it may use only page globals.
// `rootSel` (optional) probes only the controls inside that element - the
// read-along e2e uses it for the player bar (ux2, 2026-09-22).
export const TAP_TARGET_MIN_PX = 24;
export function probeTapTargets(minPx, rootSel) {
  var R = minPx / 2 - 0.5;
  var sel = 'button, a[href], [role="button"], [role="link"], [role="tab"], [role="switch"], [role="checkbox"], ' +
    'input:not([type="hidden"]), select, textarea';
  var out = { probed: 0, offenders: [] };
  function lands(el, x, y) { var h = document.elementFromPoint(x, y); return !!h && (h === el || el.contains(h)); }
  function pinned(n) {
    for (; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      var p = getComputedStyle(n).position;
      if (p === 'fixed' || p === 'sticky') return n;
    }
    return null;
  }
  // A point on a bar that scrolled content passes under; a control in a bar itself never scrolls clear of another.
  function underBar(el, h) { var bar = pinned(h); return !!bar && !bar.contains(el) && !pinned(el); }
  var root = rootSel ? document.querySelector(rootSel) : document;
  if (!root) return out;
  var els = root.querySelectorAll(sel);
  for (var i = 0; i < els.length; i++) {
    var el = els[i];
    if (el.disabled || (el.closest && el.closest('[inert], [aria-hidden="true"]'))) continue;
    var s = getComputedStyle(el);
    /* The footnote ring is an inline box as well, but a button drawn as one: it stays measured. */
    if ((s.display === 'inline' && !(el.classList && el.classList.contains('fn-ref'))) || s.display === 'none' || s.visibility === 'hidden' || s.pointerEvents === 'none') continue;
    var r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) continue;
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (cx - R < 0 || cy - R < 0 || cx + R > innerWidth || cy + R > innerHeight) continue;
    if (!lands(el, cx, cy)) continue;
    var missed = 0, barred = false;
    for (var k = 0; k < 8; k++) {
      var a = k * Math.PI / 4;
      var h = document.elementFromPoint(cx + R * Math.cos(a), cy + R * Math.sin(a));
      if (h && (h === el || el.contains(h))) continue;
      if (underBar(el, h)) barred = true; else missed++;
    }
    if (barred) continue;
    out.probed++;
    if (missed) {
      out.offenders.push({
        label: String(el.getAttribute('aria-label') || el.textContent || el.className || el.tagName).trim().slice(0, 40),
        w: Math.round(r.width), h: Math.round(r.height), missed: missed,
      });
    }
  }
  return out;
}

// Fold the tap-target audit into the verdict. Pure; pinned by tools/smoke-ci.test.js.
export function foldTapTargets(report, audit) {
  report.tapTargets = audit;
  if (!audit || audit.error) {
    report.ok = false;
    report.summary += ` | TAP TARGETS audit failed: ${audit && audit.error}`;
  } else if (audit.offenders.length) {
    report.ok = false;
    report.summary += ` | TAP TARGETS under ${TAP_TARGET_MIN_PX}px: ` +
      audit.offenders.map((o) => `${o.screen}:${o.label} ${o.w}x${o.h}`).join('; ');
  } else {
    report.summary += ` | tap targets ok (${audit.probed} probed at 360x800)`;
  }
  return report;
}

// The screens a phone reader taps small things on: a letter with a footnote
// marker, and Search with verse results (its sort toggle).
async function auditPhoneTapTargets(page) {
  await page.setViewport({ width: 360, height: 800 });
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const clickText = async (pattern) => {
    const ok = await page.evaluate((source) => {
      const re = new RegExp(source, 'i');
      const el = Array.from(document.querySelectorAll('button, [role="button"]')).find((b) => re.test((b.textContent || '').trim()));
      if (!el) return false;
      el.click();
      return true;
    }, pattern.source);
    if (!ok) throw new Error(`tap-target walk: ${pattern} not found`);
    await pause(600);
  };
  const goHome = async () => {
    for (let i = 0; i < 5; i++) {
      const home = await page.evaluate(() => !!document.querySelector('.home-shortcuts, .home-root'));
      if (home) return;
      await page.evaluate(() => {
        // The three tabs (2026-11-10): the Read tab is the way home wherever the bar shows; readers keep Home.
        const tab = Array.from(document.querySelectorAll('.tabbar-tab')).find((x) => (x.textContent || '').trim() === 'Read');
        const b = tab || document.querySelector('button[title="Home"]') ||
          Array.from(document.querySelectorAll('button')).find((x) => /back/i.test(x.getAttribute('aria-label') || ''));
        if (b) b.click(); else history.back();
      });
      await pause(550);
    }
    throw new Error('tap-target walk: could not return Home');
  };
  const audit = { probed: 0, offenders: [] };
  const take = async (screen) => {
    const r = await page.evaluate(probeTapTargets, TAP_TARGET_MIN_PX);
    audit.probed += r.probed;
    for (const o of r.offenders) audit.offenders.push({ screen, ...o });
    return r;
  };

  await goHome();
  await clickText(/Prophetic Letters/);
  await clickText(/^Volume One/);
  await clickText(/A Word of Warning/);
  const fn = await page.evaluate(() => {
    const el = document.querySelector('.fn-ref');
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    return true;
  });
  if (!fn) throw new Error('tap-target walk: no footnote marker on A Word of Warning');
  await pause(500);
  const letter = await take('letter');
  if (!letter.probed) throw new Error('tap-target walk: probed nothing on the letter');

  await goHome();
  // Home's search is the bar's own button now: a glass, named "Search" for a screen reader.
  const searching = await page.evaluate(() => { const b = document.querySelector('.nav-search-btn'); if (b) b.click(); return !!b; });
  if (!searching) throw new Error('tap-target walk: no Search button in the bar');
  await pause(600);
  const typed = await page.evaluate(() => {
    const box = document.querySelector('input[type="search"], .srch-input, input');
    if (!box) return false;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(box, 'love one another');
    box.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  });
  if (!typed) throw new Error('tap-target walk: no search box');
  for (let i = 0; i < 40; i++) {
    if (await page.evaluate(() => !!document.querySelector('.srch-sort-btn'))) break;
    await pause(250);
  }
  if (!(await page.evaluate(() => !!document.querySelector('.srch-sort-btn')))) {
    throw new Error('tap-target walk: the sort toggle never appeared');
  }
  await take('search');
  await goHome();
  return audit;
}

// ── A shared passage link opens there (A8, 2026-09-22) ─────────────────────
// Someone taps a link a reader shared: a FRESH profile (no saved route, first
// run) opens https://…/app/?p=bible:john:3:16. John 3 must mount with verse 16's
// container on the page, the opening page over it gone (index.html, utils/opening.js),
// and the entry marked as opened, so that a reload does not replay it. Folded like the other audits; pure fold pinned in
// tools/smoke-ci.test.js.
export const SHARED_LINK_KEY = 'bible:john:3:16';
export function foldSharedLink(report, audit) {
  report.sharedLink = audit;
  if (audit && audit.ok) report.summary += ' | shared link opens John 3:16';
  else {
    report.ok = false;
    report.summary += ` | SHARED LINK FAIL ${JSON.stringify(audit)}`;
  }
  return report;
}
async function auditSharedLink(browser, url) {
  const ctx = await browser.createBrowserContext();
  try {
    const page = await ctx.newPage();
    await page.setViewport({ width: 360, height: 800 });
    await page.goto(url + '?p=' + encodeURIComponent(SHARED_LINK_KEY), { waitUntil: 'domcontentloaded' });
    let at = { verse: false, open: false, opened: false, search: '' };
    const there = () => at.verse && at.open && at.opened;
    for (let i = 0; i < 120 && !there(); i++) {
      at = await page.evaluate((k) => ({ verse: !!document.querySelector('[data-hl-key="' + k + '"]'), open: !document.getElementById('opening'), opened: !!history.state, search: location.search }), SHARED_LINK_KEY);
      if (!there()) await new Promise((r) => setTimeout(r, 250));
    }
    return { ok: there(), verseOnPage: at.verse, uncovered: at.open, search: at.search };
  } finally {
    await ctx.close();
  }
}

// Fold the page's uncaught errors into the walk's verdict. Exported for
// tools/smoke-ci.test.js; pure, so the verdict rule is pinned without a browser.
/**
 * One fix line per failing part of a smoke report (hub 11-20: "screens 0 crashed, 1 unreached" named no screen).
 * @param {any} report  votSmoke()'s report
 * @returns {string[]}
 */
export function smokeFixes(report) {
  if (!report || report.ok) return [];
  const out = [];
  const screens = Array.isArray(report.screens) ? report.screens : [];
  if (report.floor && !report.floor.ok) {
    out.push(fixLine(`at the chrome${FLOOR_CHROME} floor the app threw (report.floor): code reached for a built-in newer than the floor (tools/floor-shim.js lists them); guard it (typeof x === 'function' ? x(...) : fallback) or write it without`));
  }
  for (const s of screens.filter((x) => x.crashed)) {
    out.push(fixLine(`screen "${s.name}" crashed on open (${String(s.detail || '').slice(0, 80)}): the component it draws threw; its error is in the report and pageerrors above`));
  }
  const un = screens.filter((x) => !x.reached && !x.crashed);
  if (un.length) {
    const s = un[0];
    out.push(fixLine(`screen "${s.name}" not reached (${String(s.detail || '').slice(0, 70)})${un.length > 1 ? ` (+${un.length - 1} more: ${un.slice(1, 4).map((x) => x.name).join(', ')})` : ''}:`
      + ` if it fails alone too, the door tools/smoke.js walks for it changed: update its step there; if it passes alone, the page was still loading`));
  }
  if (report.globals && !report.globals.ok) out.push(fixLine(`globals missing: ${(report.globals.missing || []).slice(0, 6).join(', ')}: a bundle no longer exports them to window; restore the export or drop the name from smoke.js's list`));
  if (report.dataWiring && !report.dataWiring.ok) out.push(fixLine(`data empty: ${(report.dataWiring.emptyCollections || []).join(', ')}: the corpus loader for it did not fill the store; check the data file and its loader`));
  if (report.resourceErrors && report.resourceErrors.total) out.push(fixLine(`${report.resourceErrors.total} resource(s) failed to load (${(report.resourceErrors.samples || []).slice(0, 2).join(', ')}): the build is missing the file or a path in the code is wrong`));
  if (report.console && report.console.errorsSeen) out.push(fixLine(`${report.console.errorsSeen} console.error(s) during the walk (samples in the report above): fix the code that logs them, or the walk counts them as a failure`));
  if (report.lazyArrival && report.lazyArrival !== 'skipped' && !report.lazyArrival.ok) {
    out.push(fixLine(`lazy screens did not arrive: ${(report.lazyArrival.legs || []).filter((l) => !l.arrived).map((l) => l.screen).join(', ')}: their lazy chunk did not load or did not register`));
  }
  return out;
}

export function foldPageErrors(report, pageErrors) {
  if (!pageErrors || pageErrors.length === 0) return report;
  const n = pageErrors.length;
  const first = String(pageErrors[0]).split('\n')[0];
  report.ok = false;
  report.pageErrors = pageErrors.slice();
  report.summary += ` | ${n} UNCAUGHT PAGE ERROR${n === 1 ? '' : 'S'} — first: ${first}`;
  return report;
}

// Console errors are part of the verdict too (console-clean, 2026-11-01). smoke.js counts console.error only while
// votSmoke() runs, and only the calls the app makes itself; the browser's own error lines (a 404, a CSP refusal, a
// React error logged before the walk, anything during the compact-nav / tap-target / shared-link audits after it)
// never pass through that wrapper. This is the CDP view of the whole page lifetime, boot to close.
// One carve-out: a resource that failed to load from ANOTHER origin (the GitHub-hosted audio and images) is the
// network's weather on the runner, not a defect in the app, and failing the walk on it would be a flake. A failed
// load from the app's own origin still counts, as does every other error line.
// msg: { type, text, url } — url is the message's source location (for a resource error, the resource itself).
export function isAppConsoleError(msg, appOrigin) {
  if (!msg || msg.type !== 'error') return false;
  if (/^Failed to load resource\b/.test(String(msg.text || ''))) {
    let origin = '';
    try { origin = new URL(String(msg.url || '')).origin; } catch { /* no URL: count it */ }
    if (origin && appOrigin && origin !== appOrigin) return false;
  }
  return true;
}
// Pure, exported for tools/smoke-ci.test.js, like foldPageErrors.
export function foldConsoleErrors(report, consoleErrors) {
  if (!consoleErrors || consoleErrors.length === 0) {
    report.summary += ' | browser console.error 0';
    return report;
  }
  const n = consoleErrors.length;
  const first = String(consoleErrors[0].text || consoleErrors[0]).split('\n')[0];
  report.ok = false;
  report.consoleErrors = consoleErrors.slice();
  report.summary += ` | ${n} BROWSER CONSOLE ERROR${n === 1 ? '' : 'S'} — first: ${first}`;
  return report;
}

// One full smoke attempt against a FRESH browser: load → wait for mount →
// pre-load corpora → inject smoke.js → run votSmoke → return { report, pageErrors }.
// THROWS on a HARNESS error (CDP timeout / launch failure / wedged runner) — those
// are retried by main(). A RETURNED report is authoritative (pass OR genuine fail)
// and is never retried. The browser is always closed before returning/throwing so
// a wedged attempt can't leak a Chrome process into the next one.
/**
 * pipeline-8: the app at its browser floor. A fresh context removes every built-in newer than the build's chrome108
 * floor (tools/floor-shim.js) before the first script runs, then boots, loads the corpora and runs the same render
 * walk. Anything that reaches for a removed built-in without a fallback throws there: a page error, a console
 * error or a crashed screen fails the leg.
 * @returns {Promise<{ ok: boolean, removed: number, pageErrors: string[], consoleErrors: any[], crashed: string[], error?: string }>}
 */
async function auditFloor(browser, url) {
  const ctx = await browser.createBrowserContext();
  try {
    const page = await ctx.newPage();
    await page.setViewport({ width: 412, height: 915 });
    page.setDefaultTimeout(30000);
    const pageErrors = [];
    const consoleErrors = [];
    const appOrigin = new URL(url).origin;
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('console', (m) => {
      const loc = m.location() || {};
      const msg = { type: m.type(), text: m.text(), url: loc.url || '' };
      if (isAppConsoleError(msg, appOrigin)) consoleErrors.push(msg);
    });
    await page.evaluateOnNewDocument(applyFloorShim, NEWER_THAN_FLOOR.map(([p]) => p));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => { const r = document.getElementById('root'); return !!r && r.children.length > 0; }, { timeout: 30000 });
    const removed = await page.evaluate(() => (window.__floorGone || []).length);
    await page.evaluate(async () => {
      const loaders = ['__loadBibleCorpus', '__loadMatthewCorpus', '__loadVotCorpus', '__loadAnswersCorpus'];
      await Promise.all(loaders.map((n) => (typeof window[n] === 'function' ? window[n]() : null)));
    });
    await page.evaluate(smokeSrc);
    const walk = await page.evaluate(() => window.votSmoke());
    const crashed = ((walk && walk.screens) || []).filter((s) => s && s.crashed).map((s) => s.name);
    return { ok: !pageErrors.length && !consoleErrors.length && !crashed.length && removed > 0, removed, pageErrors, consoleErrors, crashed };
  } finally {
    try { await ctx.close(); } catch { /* wedged context: the browser closes it */ }
  }
}

/** Fold the floor leg into the verdict (pipeline-8). */
export function foldFloor(report, floor) {
  report.floor = floor;
  if (floor && floor.ok) { report.summary += ` | floor chrome${FLOOR_CHROME} ok (${floor.removed} newer built-ins removed)`; return report; }
  report.ok = false;
  const why = !floor ? 'did not run'
    : floor.error ? floor.error
      : floor.removed === 0 ? 'the shim removed nothing (the leg proved nothing)'
        : [...(floor.pageErrors || []), ...(floor.consoleErrors || []).map((m) => m.text), ...(floor.crashed || []).map((n) => 'crashed: ' + n)].slice(0, 3).join(' / ');
  report.summary += ` | FLOOR chrome${FLOOR_CHROME} FAIL: ${why}`;
  return report;
}

async function runAttempt(url) {
  let browser;
  try {
    // Loaded here, not at the top: puppeteer needs ReadableStream, which vitest's vmThreads context does not carry,
    // so a test that imports this module's pure helpers (smoke-ci.test, floor-shim.test) would fail to load there.
    const { default: puppeteer } = await import('puppeteer');
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      // The whole 13-screen walk + 2 annotation round-trips runs as ONE
      // page.evaluate(votSmoke) — ~18s locally. On a loaded/wedged shared CI
      // runner that single CDP call can stall and surface a flaky
      // "Runtime.callFunctionOn timed out" with NO real failure (the walk is
      // bounded by its own sleeps). Raising the ceiling 180→600s did NOT fix it
      // — a hang consumes whatever timeout it's given (600s was hit too) — so the
      // real fix is the retry loop in main(). Keep a per-attempt ceiling generous
      // vs the ~18s walk (≈13×) but bounded so a hung attempt surfaces in minutes,
      // letting the retry recover instead of burning 10 minutes on one hang.
      protocolTimeout: 240000,
    });
    const page = await browser.newPage();
    // Desktop viewport, not Puppeteer's 800x600 default: the app's responsive
    // tiers (768/1100/1600 media queries + the rem-based inner caps) otherwise
    // run the whole walk in a geometry no real desktop uses. 1920x1080 exercises
    // the 1600 tier (--col-max 1040, 20px root) — the least-tested layout.
    await page.setViewport({ width: 1920, height: 1080 });
    page.setDefaultTimeout(30000);
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    const consoleErrors = [];
    const appOrigin = new URL(url).origin;
    page.on('console', (m) => {
      const loc = m.location() || {};
      const msg = { type: m.type(), text: m.text(), url: loc.url || '' };
      if (isAppConsoleError(msg, appOrigin)) consoleErrors.push(msg);
    });

    await page.goto(url, { waitUntil: 'domcontentloaded' });
    // Wait for React to mount the app shell.
    await page.waitForFunction(
      () => { const r = document.getElementById('root'); return !!r && r.children.length > 0; },
      { timeout: 30000 }
    );

    // Pre-load the lazy corpora so the render walk's Volumes/Scriptures/Studies
    // screens have their data (else they show a "Loading…" placeholder and the
    // walk records them as unreached). Each loader is idempotent + returns a
    // promise; tolerate any being absent.
    await page.evaluate(async () => {
      const loaders = ['__loadBibleCorpus', '__loadMatthewCorpus', '__loadVotCorpus', '__loadAnswersCorpus'];
      await Promise.all(loaders.map((n) => (typeof window[n] === 'function' ? window[n]() : null)));
    });

    // Inject smoke.js via CDP eval (CSP-exempt — the U10 hashed CSP would block
    // an injected inline <script>). The IIFE attaches window.votSmoke.
    await page.evaluate(smokeSrc);

    const report = await page.evaluate(() => window.votSmoke());
    // Horizontal-overflow tripwire at the desktop tier: any screen leaking past
    // the viewport width is a layout regression (body is overflow-x:hidden, so
    // this catches document-level leaks; per-element audits stay manual).
    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    if (overflowX > 1) {
      report.ok = false;
      report.summary += ` | HORIZONTAL OVERFLOW ${overflowX}px at 1920x1080`;
    }
    let compactNav;
    try {
      compactNav = await auditCompactReadingNav(page);
    } catch (error) {
      compactNav = { ok: false, error: (error && error.message) || String(error) };
    }
    report.compactReadingNav = compactNav;
    if (!compactNav.ok) {
      report.ok = false;
      report.summary += ` | COMPACT NAV FAIL ${JSON.stringify(compactNav)}`;
    } else {
      report.summary += ' | compact nav ok at 360x800';
    }
    let tapTargets;
    try {
      tapTargets = await auditPhoneTapTargets(page);
    } catch (error) {
      tapTargets = { error: (error && error.message) || String(error) };
    }
    foldTapTargets(report, tapTargets);
    let sharedLink;
    try {
      sharedLink = await auditSharedLink(browser, url);
    } catch (error) {
      sharedLink = { ok: false, error: (error && error.message) || String(error) };
    }
    foldSharedLink(report, sharedLink);
    let floor;
    try {
      floor = await auditFloor(browser, url);
    } catch (error) {
      floor = { ok: false, removed: 0, pageErrors: [], consoleErrors: [], crashed: [], error: (error && error.message) || String(error) };
    }
    foldFloor(report, floor);
    return { report, pageErrors, consoleErrors };
  } finally {
    if (browser) { try { await browser.close(); } catch { /* wedged browser — ignore */ } }
  }
}

async function main() {
  const server = await startServer();
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/index.html`;
  // Retry a HARNESS error (the flaky CDP hang) with a fresh browser; never retry
  // a genuine render failure. 3 attempts at a 240s ceiling bounds the worst case
  // while auto-recovering from the transient runner hang that used to need a
  // manual CI re-run.
  const MAX_ATTEMPTS = 3;
  let exitCode = 1;
  try {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      console.log(`[smoke-ci] attempt ${attempt}/${MAX_ATTEMPTS} — loading ${url}`);
      let result;
      try {
        result = await runAttempt(url);
      } catch (e) {
        // HARNESS error (CDP timeout / launch failure / wedged runner), NOT a
        // render failure — retry with a fresh browser.
        console.error(`[smoke-ci] harness error on attempt ${attempt}/${MAX_ATTEMPTS}: ` + failureReport(e, 'smoke-ci'));
        if (attempt < MAX_ATTEMPTS) { console.error('[smoke-ci] retrying with a fresh browser…'); continue; }
        console.error('[smoke-ci] giving up after', MAX_ATTEMPTS, 'attempts (runner likely wedged).');
        break;
      }
      // A real report is AUTHORITATIVE: a genuine render failure (ok === false)
      // must NOT be retried (that would mask a real regression). Done either way.
      const { report, pageErrors, consoleErrors } = result;
      // A pageerror is a genuine failure, not a wedged runner: fold it into the
      // verdict here, on the authoritative (never retried) report.
      foldPageErrors(report, pageErrors);
      foldConsoleErrors(report, consoleErrors);
      console.log('[smoke-ci] ' + report.summary);
      if (report.ok) {
        exitCode = 0;
      } else {
        console.error('[smoke-ci] FAIL — full report:');
        console.error(JSON.stringify(report, null, 2));
        if (pageErrors.length) console.error('[smoke-ci] pageerrors:', pageErrors);
        if (consoleErrors.length) console.error('[smoke-ci] browser console errors:', consoleErrors);
        for (const f of smokeFixes(report)) console.error('[smoke-ci] ' + f);
      }
      break;
    }
  } finally {
    server.close();
  }
  process.exit(exitCode);
}

// Run only when invoked as a script; the unit test imports foldPageErrors.
const invokedDirectly = !!process.argv[1]
  && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (invokedDirectly) main();
