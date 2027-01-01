// @ts-nocheck
/* What the app offers by itself: one thing at a time, and not again once answered. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mayShow, claim, markFirstRunSession, WAIT_ORDER, ANSWERS, _resetUnasked } from './unasked.js';
import { installFlow, shouldOffer, dismiss, SNOOZE_DAYS, HAVE_DAYS, attachInstallCapture, hasInstallPrompt, subscribeInstall, promptInstall, _resetInstallCapture, noteShown, earned, DECLINES_TO_STOP, READINGS_TO_EARN } from './install-offer.js';
import { askToKeepStorage } from './keep-storage.js';
import { MADE_STORES, phoneIsEmpty, storesHoldNothing } from './phone-empty.js';

describe('one at a time', () => {
  const ALL = [...WAIT_ORDER, ...ANSWERS];
  let readItems = {};
  beforeEach(() => {
    _resetUnasked();
    readItems = { a: 1 };
    globalThis.StateStore = { get: () => ({ readItems }) };
  });
  afterEach(() => { delete globalThis.StateStore; delete globalThis.HistoryStore; _resetUnasked(); });

  describe('mayShow: the rule', () => {
    const base = { spoke: null, firstRun: false, pause: true, finished: 1, wanting: [] };
    it('one a session: whatever spoke keeps it, nothing else is held to the pause rule after it', () => {
      for (const k of WAIT_ORDER) {
        expect(mayShow(k, { ...base, spoke: k })).toBe(true);
        for (const other of ALL.filter((x) => x !== k)) expect(mayShow(k, { ...base, spoke: other })).toBe(false);
      }
    });
  });

  describe('claim: two can never show in one session', () => {
    /* Every order in which the surfaces could ask, at a pause with a reading finished: the first to claim is the
       only one that shows, and each answering one that shows after it shows alone of the held ones. */
    const perms = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
    it('in every order of asking, at most one held surface shows', () => {
      for (const order of perms([...WAIT_ORDER])) {
        _resetUnasked();
        const shown = order.filter((k) => claim(k, { pause: true }));
        expect(shown, order.join(' > ')).toEqual([order[0]]);
      }
    });
    it('the welcome\'s session: nothing', () => {
      markFirstRunSession();
      for (const k of WAIT_ORDER) expect(claim(k, { pause: true })).toBe(false);
    });
  });
});

describe('Install', () => {
  const UA = {
    androidChrome: 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Mobile Safari/537.36',
    samsung: 'Mozilla/5.0 (Linux; Android 14; SM-S901B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
    iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1',
    iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/154.0 Mobile/15E148 Safari/604.1',
    macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15',
    winChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36',
    winEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36 Edg/154.0.0.0',
    winFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0',
    facebook: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0 Mobile Safari/537.36 [FBAN/EMA;FBAV/400.0]',
    // Any other app's in-app browser built on the system Android WebView: the '; wv)' token, no app name.
    webview: 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.230 Mobile Safari/537.36',
    // A link tapped in Messenger opens in Messenger's own browser.
    messengerAndroid: 'Mozilla/5.0 (Linux; Android 14; SM-S901U Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/480.0.0.0.0;]',
    firefoxAndroid: 'Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0',
    oldMacSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15',
    messengerIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/500.0.0;FBDV/iPhone15,2;FBSN/iOS;FBSV/18.5]',
  };

  describe('installFlow', () => {
    it('never inside the APK or an installed app', () => {
      expect(installFlow(UA.androidChrome, { isApk: true, hasPrompt: true })).toBeNull();
      expect(installFlow(UA.iphoneSafari, { standalone: true })).toBeNull();
    });
    it('a real Install button only when the browser handed over its prompt', () => {
      expect(installFlow(UA.androidChrome, { hasPrompt: true })).toBe('prompt');
      expect(installFlow(UA.winEdge, { hasPrompt: true })).toBe('prompt');
      expect(installFlow(UA.androidChrome, {})).toBe('android-chrome');
      expect(installFlow(UA.winChrome, {})).toBe('desktop');
      expect(installFlow(UA.winEdge, {})).toBe('desktop');
    });
    it('picture steps for Samsung Internet and iPhone Safari, iPad-as-Mac included', () => {
      expect(installFlow(UA.samsung, {})).toBe('samsung');
      expect(installFlow(UA.iphoneSafari, {})).toBe('ios-safari');
      expect(installFlow(UA.macSafari, { touchMac: true })).toBe('ios-safari');
    });
  });

  describe('shouldOffer + dismiss', () => {
    const now = Date.UTC(2026, 8, 24);
    const ctx = { flow: 'prompt', engaged: true, shownThisSession: false, now };
    it('after a sign of engagement, once a session', () => {
      expect(shouldOffer(null, ctx)).toBe(true);
      expect(shouldOffer(null, { ...ctx, engaged: false })).toBe(false);
      expect(shouldOffer(null, { ...ctx, shownThisSession: true })).toBe(false);
      expect(shouldOffer(null, { ...ctx, flow: null })).toBe(false);
    });
    /* newcomer (Corbin 2026-11-27, "I agree with your takes"): a showing counts when it shows; 21 days' rest after
       it; two showings not ended by an install end the offer (the Settings row stays). It replaced 11-21's "reoffers it
       every so often", under which no count ever ended it. */
    it('a showing rests it 21 days; after two showings it is not offered again', () => {
      let s = noteShown(null, now);
      expect(s).toMatchObject({ dismissals: 1, pending: true });
      expect(shouldOffer(s, { ...ctx, now: now + (SNOOZE_DAYS - 1) * 86400000 })).toBe(false);
      expect(shouldOffer(s, { ...ctx, now: now + SNOOZE_DAYS * 86400000 })).toBe(true);
      s = dismiss(s, 'later', now);                         // its Not now: the same decline, not a second
      expect(s.dismissals).toBe(1);
      expect(s.pending).toBeUndefined();
      s = noteShown(s, now + SNOOZE_DAYS * 86400000);
      expect(s.dismissals).toBe(DECLINES_TO_STOP);
      expect(shouldOffer(s, { ...ctx, now: now + 400 * 86400000 })).toBe(false);
    });
  });

  /* newcomer: earned by what the reader keeps, not by a clock. */
  describe('earned', () => {
    it('never in the first session; then three finished readings, or one and a later day', () => {
      expect(earned({ firstRun: true, finished: 9, laterDay: true })).toBe(false);
      expect(earned({ firstRun: false, finished: READINGS_TO_EARN, laterDay: false })).toBe(true);
      expect(earned({ firstRun: false, finished: READINGS_TO_EARN - 1, laterDay: false })).toBe(false);
      expect(earned({ firstRun: false, finished: 1, laterDay: true })).toBe(true);
      expect(earned({ firstRun: false, finished: 0, laterDay: true })).toBe(false);
    });
  });

  describe('capture', () => {
    // A fresh target per test: the capture's listeners cannot be removed, so on the shared window every earlier
    // test's listeners would also fire (3 calls instead of 1 when this file runs shuffled).
    /** @type {any} */ let win;
    beforeEach(() => { _resetInstallCapture(); win = new EventTarget(); });

    it('keeps the browser\'s event, keeps Chrome\'s own banner from doubling ours, then prompts once', async () => {
      attachInstallCapture(win);
      attachInstallCapture(win);                      // idempotent
      const seen = vi.fn(); subscribeInstall(seen);
      const ev = /** @type {any} */ (new Event('beforeinstallprompt', { cancelable: true }));
      ev.prompt = vi.fn(() => Promise.resolve());
      ev.userChoice = Promise.resolve({ outcome: 'accepted' });
      win.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(true);
      expect(hasInstallPrompt()).toBe(true);
      expect(seen).toHaveBeenCalledTimes(1);
      expect(await promptInstall()).toBe('accepted');
      expect(ev.prompt).toHaveBeenCalledTimes(1);
      expect(hasInstallPrompt()).toBe(false);
      expect(await promptInstall()).toBe('unavailable');
    });
  });

  /* Corbin 2026-11-21: "Be careful with firefox and safari, we don't want to install over a preexisting pwa". Safari and
     Firefox tell a page nothing about an installed app (no getInstalledRelatedApps, no install event; an iPhone's
     home-screen app does not even share storage with Safari), so there the reader is the only one who knows. */
  describe('the reader says the app is here already', () => {
    const now = 1800000000000;
    const DAY = 86400000;
    const ctx = { flow: 'ios-safari', engaged: true, shownThisSession: false, now };
    it('"I already have it" is written down and holds the offer back 180 days, not 21', () => {
      expect(HAVE_DAYS).toBe(180);
      const s = dismiss({ dismissals: 1 }, 'have', now);
      expect(s).toEqual({ dismissals: 1, haveAt: now, snoozeUntil: now + HAVE_DAYS * DAY });
      expect(shouldOffer(s, { ...ctx, now: now + 22 * DAY })).toBe(false);
      expect(shouldOffer(s, { ...ctx, now: now + 179 * DAY })).toBe(false);
      expect(shouldOffer(s, { ...ctx, now: now + 180 * DAY })).toBe(true);
    });
  });
});

describe('Keep my data', () => {
  const G = /** @type {any} */ (globalThis);
  const storage = (/** @type {any} */ v) => Object.defineProperty(window.navigator, 'storage', { configurable: true, value: v });
  const on = (/** @type {string} */ p) => { G.StorageHealth = { getPlatform: () => p }; };
  afterEach(() => { delete G.StorageHealth; storage(undefined); });

  describe('askToKeepStorage', () => {
    it('asks on Chrome, Edge, a Home Screen iPhone and a browser it cannot name', async () => {
      for (const p of ['chrome', 'edge', 'safari-pwa', 'unknown']) {
        const persist = vi.fn(async () => true); storage({ persist }); on(p);
        expect(await askToKeepStorage(), p).toBe(true);
        expect(persist, p).toHaveBeenCalledTimes(1);
      }
    });
    it('never asks in a Safari tab (the 7 days still apply) or on Firefox (a prompt)', async () => {
      for (const p of ['safari-tab', 'firefox']) {
        const persist = vi.fn(async () => true); storage({ persist }); on(p);
        expect(await askToKeepStorage(), p).toBeNull();
        expect(persist, p).not.toHaveBeenCalled();
      }
    });
  });
});

describe('an empty phone', () => {
  /** What a phone holds after the first start and one letter (dumped from Chrome, 2026-12-22). */
  const fresh = () => ({
    'vot-annotations': {}, 'vot-notes': {}, 'vot-bookmarks': [], 'vot-links': [], 'vot-reading-plans': [], 'vot-notebooks': { list: [] },
    'vot-journal': { list: [] }, 'vot-journal-notebooks': { list: [] }, 'vot-journal-index': {}, 'vot-journal-stats': {}, 'vot-audio-library': {},
    'vot-history': [{ key: 'lt:chosen-by-god' }], 'vot-state': { readItems: {}, lastReadLetterMap: { one: 'chosen-by-god' }, tabs: [{}], settings: { fontScale: '1.3' } },
  });

  describe('storesHoldNothing', () => {
    it('a phone after its first letter holds nothing the reader made', () => {
      expect(storesHoldNothing(fresh())).toBe(true);
    });

    it('one thing in any store the reader fills, and it does', () => {
      const one = { 'vot-annotations': { 'John 3:16': [{ id: 'a' }] }, 'vot-notes': { n: { body: 'x' } }, 'vot-notebooks': { list: [{}] }, 'vot-journal': { list: [{}] },
        'vot-journal-notebooks': { list: [{}] }, 'vot-audio-library': { songSaved: ['s'] } };
      for (const k of MADE_STORES) expect(storesHoldNothing({ ...fresh(), [k]: one[k] || [{}] }), k).toBe(false);
      const read = fresh(); read['vot-state'].readItems = { 'vol:one:chosen-by-god': 1 };
      expect(storesHoldNothing(read)).toBe(false);
    });
  });

  describe('phoneIsEmpty', () => {
    const NAMES = ['AnnotationStore', 'BookmarkStore', 'JournalStore', 'NoteStore', 'LinkStore', 'StateStore'];
    const saved = {};
    const store = (v, ready = true) => ({ raw: () => v, get: () => v, isReady: () => ready });
    beforeEach(() => {
      for (const n of NAMES) saved[n] = globalThis[n];
      Object.assign(globalThis, { AnnotationStore: store({}), BookmarkStore: store([]), JournalStore: store({ list: [] }), NoteStore: store({}), LinkStore: store([]), StateStore: store({ readItems: {} }) });
    });
    afterEach(() => { for (const n of NAMES) { if (saved[n] === undefined) delete globalThis[n]; else globalThis[n] = saved[n]; } });

    it('not with a link, a read mark, or a store still loading', () => {
      globalThis.LinkStore = store([{}]); expect(phoneIsEmpty()).toBe(false);
      globalThis.LinkStore = store([]); globalThis.StateStore = store({ readItems: { a: 1 } }); expect(phoneIsEmpty()).toBe(false);
      globalThis.StateStore = store({}, false); expect(phoneIsEmpty()).toBe(false);
      globalThis.StateStore = store({}); globalThis.NoteStore = store({}, false); expect(phoneIsEmpty()).toBe(false);
    });
  });
});
