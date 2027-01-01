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
import { openWhatsNew } from './whats-new.js';
import { announceUpdateIfAny, offerListeningResume, markUpdateReload, _resetUpdateToast, LAST_SEEN_BUILD_KEY, UPDATE_RELOAD_FLAG, UPDATED_TOAST_ID, UPDATED_TOAST_TEXT, UPDATED_TOAST_LISTEN_TEXT } from './update-toast.js';

const OLD = 'v1.0.2-aaaaaaaaaa', NEW = 'v1.0.2-bbbbbbbbbb';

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

  it('the first ever boot stores silently — nothing to compare, nothing to announce', async () => {
    expect(localStorage.length, 'precondition: a FRESH profile — nothing of the app\'s in storage').toBe(0);
    expect(await announceUpdateIfAny()).toBe('first');
    expect(showToast).not.toHaveBeenCalled();
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(NEW);
  });

  it('an UNKNOWN version writes nothing and shows nothing — a null must never impersonate a value', async () => {
    localStorage.setItem(LAST_SEEN_BUILD_KEY, OLD);
    control(); SW_VERSION.value = null;   // web, controlled by an old SW that never answers
    expect(await announceUpdateIfAny()).toBe('unknown');
    expect(showToast).not.toHaveBeenCalled();
    expect(localStorage.getItem(LAST_SEEN_BUILD_KEY)).toBe(OLD);   // untouched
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
});

