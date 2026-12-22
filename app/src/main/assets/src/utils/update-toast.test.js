// @ts-nocheck
/* RED for Corbin's update toast: "add a brief toast that indicates when a
 * update just happened" — "toast and update should happen no matter what
 * screen user happens to be on".
 *
 * Four answers, three of them silent. The one that matters most is the one
 * nobody asked for: an UNKNOWN version writes nothing and shows nothing,
 * because a null that overwrote the stored build would make the next real
 * read a false "updated" (a null must never impersonate a value).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const SW_VERSION = { value: null };
const APK_VERSION = { value: null };
/* The bridge is a MODULE export (utils/platform-bridge.js), never a global: the
   app has no window.PlatformBridge, so a module that read one would take the web
   arm on every Android boot and never show the toast there. The getter reads the
   holder at call time, the same lazy shape as SW_VERSION above (vi.mock hoists). */
const BRIDGE = { isAndroid: false };
vi.mock('./platform-bridge.js', () => ({ PlatformBridge: { get isAndroid() { return BRIDGE.isAndroid; } } }));
vi.mock('./build-version.js', () => ({
  getBuildVersion: vi.fn(async () => SW_VERSION.value),
  fetchServerBuildVersion: vi.fn(async () => APK_VERSION.value),
}));
/* up1: what the release changed for the reader (utils/whats-new.js reads ./whats-new.json). One item by default, so a
   new build has something to announce; a case sets [] for a release with nothing a reader would notice. */
const NOTES = { value: [{ t: 2, text: 'A change a reader would notice.' }] };
vi.mock('./whats-new.js', () => ({
  takeNewItems: vi.fn(async () => NOTES.value),
  openWhatsNew: vi.fn(async () => {}),
}));
vi.mock('./toast.js', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, showToast: vi.fn(real.showToast) };
});

import { showToast } from './toast.js';
import { openWhatsNew, takeNewItems } from './whats-new.js';
import { announceUpdateIfAny, offerListeningResume, markUpdateReload, _resetUpdateToast, LAST_SEEN_BUILD_KEY, UPDATE_RELOAD_FLAG, UPDATED_TOAST_ID, UPDATED_TOAST_TEXT, UPDATED_TOAST_LISTEN_TEXT } from './update-toast.js';
import { LS_SKIP_LIST } from '../stores/cached-store.js';

const OLD = 'v1.0.2-aaaaaaaaaa', NEW = 'v1.0.2-bbbbbbbbbb', NEWER = 'v1.0.2-cccccccccc';

describe('announceUpdateIfAny — one toast per new build, on any screen', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    _resetUpdateToast();                 // one boot per case: an earlier case's announcement must not fold this one's offer early
    delete /** @type {any} */ (window).__votSwTookOver;
    SW_VERSION.value = { cacheVersion: NEW, corpusVersion: 'c45' };
    APK_VERSION.value = null;
    BRIDGE.isAndroid = false;
    vi.mocked(showToast).mockClear();
    vi.mocked(openWhatsNew).mockClear();
    NOTES.value = [{ t: 2, text: 'A change a reader would notice.' }];
    const stale = document.getElementById(UPDATED_TOAST_ID);
    if (stale) stale.remove();
  });
  afterEach(() => { BRIDGE.isAndroid = false; uncontrol(); });

  /* jsdom has no navigator.serviceWorker at all, which IS the uncontrolled web page
     (a first visit). A CONTROLLED page is stubbed on: the announcer reads only
     `.controller`, and the SW's answer itself comes through the mocked getBuildVersion. */
  const control = () => Object.defineProperty(navigator, 'serviceWorker', { value: { controller: {} }, configurable: true });
  const uncontrol = () => { try { delete /** @type {any} */ (navigator).serviceWorker; } catch (_e) { /* not stubbed */ } };

  it('a stored OLDER build shows the toast once and stores the new build', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    expect(await announceUpdateIfAny()).toBe('shown');
    expect(showToast).toHaveBeenCalledTimes(1);
    const opts = vi.mocked(showToast).mock.calls[0][0];
    expect(opts.text).toBe('Updated · See what’s new');
    expect(opts.durationMs).toBeGreaterThanOrEqual(3000);
    expect(opts.durationMs).toBeLessThanOrEqual(8000);
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEW);
    // Once: a second boot on the same build is silent.
    expect(await announceUpdateIfAny()).toBe('same');
    expect(showToast).toHaveBeenCalledTimes(1);
  });

  it('up1: a release with nothing a reader would notice says nothing, and the build is still recorded', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    NOTES.value = [];
    expect(await announceUpdateIfAny()).toBe('quiet');
    expect(showToast).not.toHaveBeenCalled();
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEW);
  });

  it("up1: one tap on \"Updated · What's new\" opens the list of this release's changes", async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    expect(await announceUpdateIfAny()).toBe('shown');
    const el = document.getElementById(UPDATED_TOAST_ID);
    expect(el.textContent).toBe('Updated · See what’s new');
    expect(el.getAttribute('role')).toBe('button');
    el.click();
    expect(openWhatsNew).toHaveBeenCalledWith([{ t: 2, text: 'A change a reader would notice.' }]);
  });

  /* THE RELOAD FLAG (w-toast-reload-flag, 2026-09-11). The live 90 → 91 crossing: the reloaded
     document read the OLD build in the key before any of its scripts ran and the NEW build
     540 ms later with no write of its own — a sibling document of the origin had crossed first
     and advanced the key — so it took 'same' and stayed silent. The key is a PROFILE fact; the
     reload is a DOCUMENT fact: sw-register's doReload() sets a sessionStorage flag before
     location.reload(), and the document that follows toasts on it, whatever the key says. */
  it('a document reloaded for an update toasts on the flag even when a sibling already advanced the key', async () => {
    control();
    markUpdateReload();                                        // what doReload() does before location.reload()
    expect(sessionStorage.getItem(UPDATE_RELOAD_FLAG), 'the flag is written').not.toBeNull();
    localStorage.setItem(LAST_SEEN_BUILD_KEY, NEW);           // the sibling got there first
    expect(await announceUpdateIfAny()).toBe('shown');
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(document.getElementById(UPDATED_TOAST_ID).textContent).toBe(UPDATED_TOAST_TEXT);
    expect(sessionStorage.getItem(UPDATE_RELOAD_FLAG), 'consumed: the next document in this tab decides for itself').toBeNull();
    expect(await announceUpdateIfAny(), 'control: the same document asked again has no flag and the key agrees').toBe('same');
  });

  it('reloaded for an update: the key follows when the build is known', async () => {
    control();
    markUpdateReload();
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    expect(await announceUpdateIfAny()).toBe('shown');
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEW);
  });

  it('reloaded for an update but the worker is silent: the toast still shows and the key is left alone — a null is not a value', async () => {
    control();
    SW_VERSION.value = null;
    markUpdateReload();
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    expect(await announceUpdateIfAny()).toBe('shown');
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(OLD);
  });

  it('the listening offer rides the flag path: one toast, carrying the tap', async () => {
    control();
    markUpdateReload();
    localStorage.setItem(LAST_SEEN_BUILD_KEY, NEW);
    const onTap = vi.fn();
    offerListeningResume(onTap);
    expect(await announceUpdateIfAny()).toBe('shown');
    const el = document.getElementById(UPDATED_TOAST_ID);
    expect(el.textContent).toBe(UPDATED_TOAST_LISTEN_TEXT);
    expect(el.classList.contains('vot-toast-action')).toBe(true);
    el.click();
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('a page that has already begun its update reload (the takeover flag) decides nothing and leaves the flag for the document that follows', async () => {
    /* The early claim: registerServiceWorker() reloads through doReload() AT registration,
       and announceUpdateIfAny() runs four lines later in the same tick (_entry-b.js, order
       pinned by the wiring case below) — in the dying page. Reading the flag there would
       spend it, and the key path would then ask the NEW worker, write the key and toast in
       a page being torn down; the document that follows would read 'same'. This case SETS
       the precondition (the takeover flag): that doReload() sets it before the announcer
       runs is sw-register.test.js's early-claim case plus the wiring order. */
    control();
    /** @type {any} */ (window).__votSwTookOver = true;
    markUpdateReload();
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    expect(await announceUpdateIfAny()).toBe('reloading');
    expect(showToast).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(UPDATE_RELOAD_FLAG), 'left for the next document').toBe('1');
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY), 'not written').toBe(OLD);
  });

  it('a plain reload of the same build (no flag) shows nothing — the flag is set by doReload() alone', async () => {
    control();
    localStorage.setItem(LAST_SEEN_BUILD_KEY, NEW);
    expect(await announceUpdateIfAny()).toBe('same');
    expect(showToast).not.toHaveBeenCalled();
  });

  it('a stored EQUAL build shows nothing', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, NEW);
    expect(await announceUpdateIfAny()).toBe('same');
    expect(showToast).not.toHaveBeenCalled();
  });

  it('the first ever boot stores silently — nothing to compare, nothing to announce', async () => {
    expect(localStorage.length, 'precondition: a FRESH profile — nothing of the app\'s in storage').toBe(0);
    expect(await announceUpdateIfAny()).toBe('first');
    expect(showToast).not.toHaveBeenCalled();
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEW);
  });

  it('a USED profile with no stored build stores silently: absence is not a crossing (91\'s history rule retired, 2026-09-11)', async () => {
    /* 91 read "used profile, no key" as the first update into the build that
       introduced the key, and toasted. It was cut against a misread of the 89 → 90
       crossing — the key had not been lost, a sibling document had written it — and
       with the reload flag carrying every web crossing the rule is only a
       spurious-toast risk: Chromium commits localStorage 5 s after the first write,
       so a kill in that window leaves a used profile with no key on the SAME build,
       and the rule would have told that reader they were updated. Absence is
       ambiguous (never written / lost); a default must not decide it into a value.
       Android loses one transitional toast (a profile from before the key crosses
       silently once); the key carries every crossing after. */
    localStorage.setItem('vot-state', JSON.stringify({ theme: 'dark', settings: { fontStyle: 'classic' } }));
    expect(await announceUpdateIfAny()).toBe('first');
    expect(showToast).not.toHaveBeenCalled();
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEW);
    // the next update on the same profile: the key path
    _resetUpdateToast(); vi.mocked(showToast).mockClear();
    SW_VERSION.value = { cacheVersion: NEWER, corpusVersion: 'c45' };
    expect(await announceUpdateIfAny()).toBe('shown');
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEWER);
    vi.mocked(showToast).mockClear();
    expect(await announceUpdateIfAny(), 'the same build again: nothing').toBe('same');
    expect(showToast).not.toHaveBeenCalled();
  });

  it('a used profile with no stored build and an UNKNOWN version: still nothing written, nothing shown', async () => {
    // With no build to compare against nothing is written, used profile or not.
    localStorage.setItem('vot-state', '{"theme":"dark"}');
    control(); SW_VERSION.value = null;
    expect(await announceUpdateIfAny()).toBe('unknown');
    expect(showToast).not.toHaveBeenCalled();
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBeNull();
  });

  it('an UNKNOWN version writes nothing and shows nothing — a null must never impersonate a value', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    control(); SW_VERSION.value = null;   // web, controlled by an old SW that never answers
    expect(await announceUpdateIfAny()).toBe('unknown');
    expect(showToast).not.toHaveBeenCalled();
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(OLD);   // untouched
  });

  it('Android: no service worker, so the APK\'s own service-worker.js is the build', async () => {
    BRIDGE.isAndroid = true;
    SW_VERSION.value = null;
    APK_VERSION.value = { cacheVersion: NEW, corpusVersion: 'c45' };
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    expect(await announceUpdateIfAny()).toBe('shown');
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEW);
  });

  it('web, CONTROLLED but the worker is silent: the deployed file is NOT this page\'s build', async () => {
    // A controlled page runs whatever its worker cached; the server's
    // service-worker.js says what is PUBLISHED, which may be ahead of that.
    control(); SW_VERSION.value = null;
    APK_VERSION.value = { cacheVersion: NEW, corpusVersion: 'c45' };
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    expect(await announceUpdateIfAny()).toBe('unknown');
    expect(showToast).not.toHaveBeenCalled();
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(OLD);
  });

  it('web, UNCONTROLLED (a first visit fetched every byte from the network): the deployed file IS this page\'s build', async () => {
    /* Boot 1 of a fresh profile has no controller yet — the worker is installing — so
       the SW cannot answer, and the page came from the network moments ago, so the
       server's service-worker.js is its own build. It must be REMEMBERED here: a fresh
       profile that recorded nothing at boot 1 would arrive at boot 2 (controlled, the
       SW answering) as "a used profile with no stored build" and toast a brand-new
       reader about an update that never happened. */
    expect(navigator.serviceWorker, 'precondition: uncontrolled').toBeUndefined();
    SW_VERSION.value = null;
    APK_VERSION.value = { cacheVersion: NEW, corpusVersion: 'c45' };
    expect(await announceUpdateIfAny()).toBe('first');
    expect(showToast).not.toHaveBeenCalled();
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEW);
    // boot 2: controlled, the worker answers the same build; the profile is used by now
    localStorage.setItem('vot-state', '{"theme":"dark"}');
    control(); SW_VERSION.value = { cacheVersion: NEW, corpusVersion: 'c45' }; APK_VERSION.value = null;
    expect(await announceUpdateIfAny()).toBe('same');
    expect(showToast).not.toHaveBeenCalled();
  });

  it('mounts on document.body — the root layer above every screen and sheet — while a non-Home screen is up', async () => {
    // Whatever is on screen, the toast is not inside it. A Settings screen
    // stands in for "any screen"; the announcer never looks at it.
    const screen = document.createElement('div');
    screen.className = 'screen settings-screen';
    screen.setAttribute('data-screen', 'settings');
    document.body.appendChild(screen);
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    expect(await announceUpdateIfAny()).toBe('shown');
    const el = document.getElementById(UPDATED_TOAST_ID);
    expect(el).not.toBeNull();
    expect(el.parentElement).toBe(document.body);
    expect(el.textContent).toBe(UPDATED_TOAST_TEXT);
    expect(screen.contains(el)).toBe(false);
    screen.remove();
  });

  it('is wired at boot, unconditionally, right after the service worker registers (bundle-b entry)', () => {
    const entry = fs.readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../stores/_entry-b.js'), 'utf8');
    const lines = entry.split(/\r?\n/).map((l) => l.replace(/\/\/.*$/, '').trim()).filter(Boolean);
    const i = lines.indexOf('registerServiceWorker();');
    const j = lines.indexOf('announceUpdateIfAny();');
    expect(i).toBeGreaterThan(-1);
    expect(j).toBeGreaterThan(i);
    // Nothing conditional stands between the two top-level calls.
    expect(lines.slice(i + 1, j).filter((l) => /^(if|else|switch|try)\b|^\}/.test(l))).toEqual([]);
  });

  it('its localStorage key survives the one-time vot-* sweep (LS_SKIP_LIST)', () => {
    expect(LS_SKIP_LIST).toContain(LAST_SEEN_BUILD_KEY);
  });
});

/* ── "Tap to continue listening." (Corbin, 2026-09-10) ──
   When the browser refuses the resume after the update's reload, the update toast
   carries the tap. The audio player (bundle-d) reaches this through
   window.__votUpdateToastResume; the two can arrive in either order — the announcer
   may still be waiting on GET_VERSION when the player learns play() was refused —
   and the text must be the same either way, with no flicker between the two. */
describe('offerListeningResume — the update toast carries the tap', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    SW_VERSION.value = { cacheVersion: NEW, corpusVersion: 'c45' };
    vi.mocked(showToast).mockClear();
    _resetUpdateToast();
    const stale = document.getElementById(UPDATED_TOAST_ID);
    if (stale) stale.remove();
  });

  it('after the announcer showed the toast: the text gains the tap, one tap calls back once and closes it', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    expect(await announceUpdateIfAny()).toBe('shown');
    const onTap = vi.fn();
    offerListeningResume(onTap);
    const el = document.getElementById(UPDATED_TOAST_ID);
    expect(el).not.toBeNull();
    expect(el.textContent).toBe(UPDATED_TOAST_LISTEN_TEXT);
    expect(UPDATED_TOAST_LISTEN_TEXT).toBe('Updated · Tap to continue listening');
    expect(el.getAttribute('role')).toBe('button');
    /* app.css: .vot-toast is pointer-events:none (a toast is not a target). A toast that IS the
       target opts in with .vot-toast-action (the export-escape precedent), and showToast sets
       className only when it CREATES the element: the announcer created this one, so the class
       has to be added to the element, not passed. Measured (walk r5, refused policy): the click
       fell through the toast and "sound never came back"; this unit test had passed by calling
       the offer's callback directly. jsdom cannot see the stylesheet, so the class is the
       witness here and app-css.test.js pins the rule it names. */
    expect(el.classList.contains('vot-toast-action'), 'the tap toast must be hittable: .vot-toast alone is pointer-events:none').toBe(true);
    el.click();
    expect(onTap).toHaveBeenCalledTimes(1);
    el.click();
    expect(onTap, 'one offer, one tap').toHaveBeenCalledTimes(1);
    // toast.js keeps one element per id and hides it by class (hideToast); "closed" is that.
    expect(el.classList.contains('show'), 'the toast closes on the tap').toBe(false);
  });

  it('offered BEFORE the announcer decides: the toast appears once, already carrying the tap', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    const onTap = vi.fn();
    offerListeningResume(onTap);
    expect(document.getElementById(UPDATED_TOAST_ID), 'nothing to show yet — no new build known').toBeNull();
    expect(await announceUpdateIfAny()).toBe('shown');
    const el = document.getElementById(UPDATED_TOAST_ID);
    expect(el.textContent).toBe(UPDATED_TOAST_LISTEN_TEXT);
    expect(showToast, 'one toast, not a plain one replaced by a tap one').toHaveBeenCalledTimes(1);
    expect(el.classList.contains('vot-toast-action'), 'created by the offer itself: hittable on this path too').toBe(true);
    el.click();
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  /* W55 (sweep 2026-10-13): the two listeners were each { once: true }, so a click left the Enter one armed,
     and a toast that simply timed out kept both, plus role=button and tabindex=0, on a faded element: a later
     tap or Enter there called late.toggle() and started (or stopped) playback the reader never asked for. */
  it('a click then an Enter on the same toast: one offer, one tap', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    expect(await announceUpdateIfAny()).toBe('shown');
    const onTap = vi.fn();
    offerListeningResume(onTap);
    const el = document.getElementById(UPDATED_TOAST_ID);
    el.click();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('a toast that timed out is no button any more: a tap or Enter on the faded element does nothing', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    expect(await announceUpdateIfAny()).toBe('shown');
    vi.useFakeTimers();
    try {
      const onTap = vi.fn();
      offerListeningResume(onTap);
      const el = document.getElementById(UPDATED_TOAST_ID);
      expect(el.getAttribute('tabindex')).toBe('0');
      vi.advanceTimersByTime(8000);
      expect(el.classList.contains('show'), 'timed out').toBe(false);
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      el.click();
      expect(onTap, 'a faded toast starts or stops nothing').not.toHaveBeenCalled();
      expect(el.classList.contains('vot-toast-action'), 'pointer-events back to none').toBe(false);
      expect(el.getAttribute('role'), 'a status line again, not a button').toBe('status');
      expect(el.hasAttribute('tabindex'), 'out of Tab order').toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('with no new build (same version) an offer shows nothing — the tap rides an update toast or not at all', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, NEW);
    offerListeningResume(vi.fn());
    expect(await announceUpdateIfAny()).toBe('same');
    expect(document.getElementById(UPDATED_TOAST_ID)).toBeNull();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('is published for bundle-d as window.__votUpdateToastResume (the player cannot import bundle-b)', () => {
    // Both sides typed first: `undefined toBe undefined` would pass with the export deleted
    // AND the publication gone — the bite that removes both must redden this case.
    expect(typeof offerListeningResume).toBe('function');
    expect(typeof window.__votUpdateToastResume).toBe('function');
    expect(window.__votUpdateToastResume).toBe(offerListeningResume);
  });
});

describe('update-toast, failure and edge arms', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    _resetUpdateToast();
    delete /** @type {any} */ (window).__votSwTookOver;
    SW_VERSION.value = { cacheVersion: NEW, corpusVersion: 'c45' };
    APK_VERSION.value = null;
    BRIDGE.isAndroid = false;
    vi.mocked(showToast).mockClear();
    vi.mocked(openWhatsNew).mockClear();
    NOTES.value = [{ t: 2, text: 'A change a reader would notice.' }];
    const stale = document.getElementById(UPDATED_TOAST_ID);
    if (stale) stale.remove();
  });
  afterEach(() => {
    BRIDGE.isAndroid = false;
    try { delete /** @type {any} */ (navigator).serviceWorker; } catch (_e) { /* not stubbed */ }
  });
  const control = () => Object.defineProperty(navigator, 'serviceWorker', { value: { controller: {} }, configurable: true });

  it('a non-function listening offer is dropped, and the announcement carries no tap', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    offerListeningResume(/** @type {any} */ (null));
    offerListeningResume(/** @type {any} */ ('resume'));
    expect(await announceUpdateIfAny()).toBe('shown');
    expect(document.getElementById(UPDATED_TOAST_ID).textContent).toBe(UPDATED_TOAST_TEXT);
  });

  it('Space taps the listening toast, any other key leaves it alone', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    expect(await announceUpdateIfAny()).toBe('shown');
    const onTap = vi.fn();
    offerListeningResume(onTap);
    const el = document.getElementById(UPDATED_TOAST_ID);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(onTap).not.toHaveBeenCalled();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('markUpdateReload survives a sessionStorage that refuses the write', () => {
    const orig = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (k, v) { if (k === UPDATE_RELOAD_FLAG) throw new Error('denied'); return orig.call(this, k, v); });
    expect(() => markUpdateReload()).not.toThrow();
    spy.mockRestore();
    expect(sessionStorage.getItem(UPDATE_RELOAD_FLAG)).toBeNull();
  });

  it('a sessionStorage that refuses the flag read falls back to the key path', async () => {
    const orig = Storage.prototype.getItem;
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (k) { if (k === UPDATE_RELOAD_FLAG) throw new Error('denied'); return orig.call(this, k); });
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    expect(await announceUpdateIfAny()).toBe('shown');
    spy.mockRestore();
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEW);
  });

  it('a localStorage that refuses the key read stores silently, as a first boot', async () => {
    const orig = Storage.prototype.getItem;
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (k) { if (k === LAST_SEEN_BUILD_KEY) throw new Error('denied'); return orig.call(this, k); });
    expect(await announceUpdateIfAny()).toBe('first');
    expect(showToast).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('a localStorage that refuses the key write still announces; the next boot repeats', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    const orig = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (k, v) { if (k === LAST_SEEN_BUILD_KEY) throw new Error('private mode'); return orig.call(this, k, v); });
    expect(await announceUpdateIfAny()).toBe('shown');
    expect(showToast).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(OLD);
  });

  it('reloaded for an update with a refusing key write: the toast shows, the key stays', async () => {
    control();
    markUpdateReload();
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    const orig = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (k, v) { if (k === LAST_SEEN_BUILD_KEY) throw new Error('private mode'); return orig.call(this, k, v); });
    expect(await announceUpdateIfAny()).toBe('shown');
    spy.mockRestore();
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(OLD);
  });

  it('reloaded for an update with nothing to tell: quiet, and the key still follows', async () => {
    control();
    markUpdateReload();
    NOTES.value = [];
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    expect(await announceUpdateIfAny()).toBe('quiet');
    expect(showToast).not.toHaveBeenCalled();
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEW);
  });

  it('a worker answer without a version falls through to the deployed file', async () => {
    SW_VERSION.value = { corpusVersion: 'c45' };
    APK_VERSION.value = { cacheVersion: NEW, corpusVersion: 'c45' };
    expect(await announceUpdateIfAny()).toBe('first');
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEW);
  });

  it('a deployed file without a version is no build at all: unknown, nothing stored', async () => {
    BRIDGE.isAndroid = true;
    SW_VERSION.value = { cacheVersion: '' };
    APK_VERSION.value = { corpusVersion: 'c45' };
    expect(await announceUpdateIfAny()).toBe('unknown');
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBeNull();
  });

  it('a service worker without a controller does not control the page', async () => {
    Object.defineProperty(navigator, 'serviceWorker', { value: { controller: null }, configurable: true });
    SW_VERSION.value = null;
    APK_VERSION.value = { cacheVersion: NEW, corpusVersion: 'c45' };
    expect(await announceUpdateIfAny()).toBe('first');
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEW);
  });

  it('a serviceWorker read that throws counts as uncontrolled', async () => {
    Object.defineProperty(navigator, 'serviceWorker', { get() { throw new Error('denied'); }, configurable: true });
    SW_VERSION.value = null;
    APK_VERSION.value = { cacheVersion: NEW, corpusVersion: 'c45' };
    expect(await announceUpdateIfAny()).toBe('first');
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEW);
  });

  it('an empty stored build is a value, not an absence: a new build announces', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, '');
    expect(await announceUpdateIfAny()).toBe('shown');
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEW);
  });

  it('an offer that lands while the whats-new list is read keeps the tap toast', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    let resolveItems = () => {};
    vi.mocked(takeNewItems).mockImplementationOnce(() => new Promise((r) => { resolveItems = r; }));
    const pending = announceUpdateIfAny();
    await new Promise((r) => setTimeout(r, 0));
    const onTap = vi.fn();
    offerListeningResume(onTap);
    resolveItems([{ t: 2, text: 'A change a reader would notice.' }]);
    expect(await pending).toBe('shown');
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(document.getElementById(UPDATED_TOAST_ID).textContent).toBe(UPDATED_TOAST_LISTEN_TEXT);
  });

  it('when no toast element appears, the action wiring stands down quietly', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    vi.mocked(showToast).mockImplementationOnce(() => {});
    expect(await announceUpdateIfAny()).toBe('shown');
    expect(document.getElementById(UPDATED_TOAST_ID)).toBeNull();
    const opts = vi.mocked(showToast).mock.calls[0][0];
    expect(() => opts.onHide()).not.toThrow();
  });
});
