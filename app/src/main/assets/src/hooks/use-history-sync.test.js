/* W1.5(b) — useHistorySync tests.
   ──────────────────────────────────
   Focus: the suppress mechanism + initial-mount guard + dep-change push.
   What we're NOT testing here (per PLAN.txt): popstate dispatching —
   jsdom's history implementation doesn't fire popstate reliably across
   programmatic pushState calls. That's validated via preview_eval against
   real browsers (Chrome/Firefox/Edge) in W1.6.

   The bugs this catches:
     - Initial mount pushing a redundant entry (would double-up the
       bootstrap state, requiring an extra back press to exit)
     - StrictMode setup-cleanup-setup pushing a spurious entry
     - Nav-key change failing to push (would defeat the entire layer)
     - suppress flag failing to consume (would block legitimate pushes)
     - suppress flag stranding after a "false" return (would silently
       skip the next legitimate user nav)
     - Android guard failing (would push history inside the APK shell
       where Kotlin handles back via window.handleAndroidBack — overhead
       at best, behavioral interference at worst)
     - __historyReady flag never set (would break Firefox's
       popstate-on-load guard in W1.5(d))
*/

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  useHistorySync,
  suppressNextHistoryPush,
  clearSuppressNextHistoryPush,
  isHistoryPushSuppressed,
  noteHistoryPop,
  noteOwnBack,
  _resetHistoryEntries,
} from './use-history-sync.js';
import { PlatformBridge } from '../utils/platform-bridge.js';

const _origPushState = history.pushState;
let _pushCalls = [];

beforeEach(() => {
  _pushCalls = [];
  // Spy on pushState — jsdom implements it but lets us count calls.
  history.pushState = function(state, title, url) {
    _pushCalls.push({ state, title, url });
    return _origPushState.call(history, state, title, url);
  };
  // Clear the Android guard between tests (U14: the hook now reads
  // PlatformBridge.isAndroid, not window.AndroidBridge — default to web).
  PlatformBridge.isAndroid = false;
  delete window.AndroidBridge;
  delete window.__historyReady;
  // Defensively clear any stranded suppress flag from a prior test, and the
  // W38 entry count + once-per-page boot seed.
  clearSuppressNextHistoryPush();
  _resetHistoryEntries();
});

/** Build a standard nav-key with sensible defaults. */
function nav(overrides) {
  return {
    screen: 'home',
    bookId: null,
    chapterNum: null,
    letterId: null,
    studyId: null,
    studyChapterId: null,
    genreId: null,
    gardenPage: null,
    journalEntryId: null,
    ...overrides,
  };
}

describe('the page a link opened (newcomer, 12-22)', () => {
  it('keeps the link\'s address; the next page has the app\'s plain one, and Back finds the link\'s again', () => {
    const real = location.pathname + location.search;
    history.replaceState({}, '', '/app/?p=letter%3Athe-wide-path%3A3');
    const { rerender } = renderHook((k) => useHistorySync(k), { initialProps: nav({ letterId: 'the-wide-path' }) });
    expect(location.search).toBe('?p=letter%3Athe-wide-path%3A3');
    rerender(nav({ letterId: 'the-seventh-day' }));
    expect(location.pathname + location.search).toBe('/app/');
    expect(_pushCalls).toHaveLength(1);
    history.replaceState(null, '', real);
  });
});

describe('useHistorySync — initial mount', () => {
  it('does NOT push on first mount (bootstrap state is already the current entry)', () => {
    renderHook(() => useHistorySync(nav({ screen: 'home' })));
    expect(_pushCalls).toEqual([]);
  });

  it('W38: a first mount on a restored (non-home) screen seeds exactly one entry for its Back', () => {
    renderHook(() => useHistorySync(nav({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 })));
    expect(_pushCalls.length).toBe(1);
  });

  it('sets window.__historyReady = true after first mount (Firefox guard)', () => {
    renderHook(() => useHistorySync(nav({ screen: 'home' })));
    expect(window.__historyReady).toBe(true);
  });
});

describe('useHistorySync — nav-key changes', () => {
  it('pushes on screen change', () => {
    const { rerender } = renderHook(({ k }) => useHistorySync(k), {
      initialProps: { k: nav({ screen: 'home' }) },
    });
    expect(_pushCalls).toEqual([]);
    rerender({ k: nav({ screen: 'library' }) });
    expect(_pushCalls.length).toBe(1);
  });

  it('pushes on bookId change', () => {
    const { rerender } = renderHook(({ k }) => useHistorySync(k), {
      initialProps: { k: nav({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 }) },
    });
    rerender({ k: nav({ screen: 'bible-ch', bookId: 'exodus', chapterNum: 1 }) });
    expect(_pushCalls.length).toBe(2); // the W38 boot seed + this nav
  });

  it('pushes on a journal entry-to-entry link (mw17 s03.1: the screen stays journal-viewer)', () => {
    const { rerender } = renderHook(({ k }) => useHistorySync(k), {
      initialProps: { k: nav({ screen: 'journal-viewer', journalEntryId: 'a' }) },
    });
    rerender({ k: nav({ screen: 'journal-viewer', journalEntryId: 'b' }) });
    expect(_pushCalls.length).toBe(2); // the W38 boot seed + this nav
  });

  it('a link to another place of the same page has an entry for its Back, which leaves the page its own', () => {
    const psalm = { screen: 'bible-ch', bookId: 'psalms', chapterNum: 119 };
    const { rerender } = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: nav(psalm) } });
    expect(_pushCalls.length).toBe(1);   // the app opened on it: the W38 boot seed
    rerender({ k: nav({ ...psalm, inPage: 1 }) });
    expect(_pushCalls.length).toBe(2);
    noteHistoryPop(_pushCalls[0].state); suppressNextHistoryPush();   // Back
    rerender({ k: nav(psalm) });
    expect(_pushCalls.length).toBe(2);
    expect(isHistoryPushSuppressed(), 'the next page is not taken for a Back').toBe(false);
  });

  it('pushes on chapterNum change', () => {
    const { rerender } = renderHook(({ k }) => useHistorySync(k), {
      initialProps: { k: nav({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 }) },
    });
    rerender({ k: nav({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 2 }) });
    expect(_pushCalls.length).toBe(2); // the W38 boot seed + this nav
  });

  it('does NOT push when no nav-key field changed (StrictMode safety / re-render no-op)', () => {
    const { rerender } = renderHook(({ k }) => useHistorySync(k), {
      initialProps: { k: nav({ screen: 'home' }) },
    });
    // Re-render with structurally identical key — should not push.
    rerender({ k: nav({ screen: 'home' }) });
    rerender({ k: nav({ screen: 'home' }) });
    expect(_pushCalls).toEqual([]);
  });

  it('an entry holds its number and nothing else (Option B from PLAN.txt + [[root-of-history-pwa]])', () => {
    const { rerender } = renderHook(({ k }) => useHistorySync(k), {
      initialProps: { k: nav({ screen: 'home' }) },
    });
    rerender({ k: nav({ screen: 'library' }) });
    rerender({ k: nav({ screen: 'settings' }) });
    const first = _pushCalls[0].state.n;
    expect(_pushCalls.map((c) => c.state)).toEqual([{ n: first }, { n: first + 1 }]);
  });

  it('accumulates pushes across multiple sequential nav changes', () => {
    const { rerender } = renderHook(({ k }) => useHistorySync(k), {
      initialProps: { k: nav({ screen: 'home' }) },
    });
    rerender({ k: nav({ screen: 'library' }) });
    rerender({ k: nav({ screen: 'notes-index' }) });
    rerender({ k: nav({ screen: 'library' }) });
    rerender({ k: nav({ screen: 'home' }) });
    // 4 nav changes = 4 pushes (this is the "rapid nav inflates back stack"
    // known UX rough edge documented in PLAN.txt; the test asserts the
    // behavior is intentional and consistent).
    expect(_pushCalls.length).toBe(4);
  });
});

describe('useHistorySync — suppressNextHistoryPush', () => {
  // The suppressed (back-induced) navs below land on Home, which W38 never
  // gives an extra entry, so the counts show the suppression alone.
  it('suppresses exactly one push, then resumes normal behavior', () => {
    const { rerender } = renderHook(({ k }) => useHistorySync(k), {
      initialProps: { k: nav({ screen: 'home' }) },
    });
    rerender({ k: nav({ screen: 'library' }) });
    expect(_pushCalls.length).toBe(1);

    suppressNextHistoryPush();
    rerender({ k: nav({ screen: 'home' }) });
    expect(_pushCalls.length).toBe(1); // suppressed

    rerender({ k: nav({ screen: 'notes-index' }) });
    expect(_pushCalls.length).toBe(2); // resumed
  });

  it('suppress is idempotent across multiple calls (still one-shot)', () => {
    const { rerender } = renderHook(({ k }) => useHistorySync(k), {
      initialProps: { k: nav({ screen: 'home' }) },
    });
    rerender({ k: nav({ screen: 'library' }) });
    expect(_pushCalls.length).toBe(1);

    suppressNextHistoryPush();
    suppressNextHistoryPush();
    suppressNextHistoryPush();
    rerender({ k: nav({ screen: 'home' }) });
    expect(_pushCalls.length).toBe(1); // still one push suppressed

    rerender({ k: nav({ screen: 'library' }) });
    expect(_pushCalls.length).toBe(2); // resumed on the next
  });

  it('a link somebody sent: the way to its words adds no entry, so Back goes back to the chat (12-22)', () => {
    /** @type {any} */ (window).__votOpening = { el: document.createElement('div'), after: [] };
    try {
      const { rerender } = renderHook((p) => useHistorySync(p), { initialProps: nav({ screen: 'about' }) });
      rerender(nav({ screen: 'vot-one-letter', letterId: 'the-wide-path' }));
      expect(_pushCalls.length).toBe(0);
      /** @type {any} */ (window).__votOpening.el = null;   // he stands on the words
      rerender(nav({ screen: 'home' }));
      expect(_pushCalls.length).toBe(1);
    } finally { delete /** @type {any} */ (window).__votOpening; }
  });

  it('W38: a suppressed nav that lands on a non-home screen with no entry left adds exactly one', () => {
    const { rerender } = renderHook(({ k }) => useHistorySync(k), {
      initialProps: { k: nav({ screen: 'home' }) },
    });
    suppressNextHistoryPush();
    rerender({ k: nav({ screen: 'library' }) });
    expect(_pushCalls.length).toBe(1); // its Back must reach the app, not leave it
    rerender({ k: nav({ screen: 'notes-index' }) });
    expect(_pushCalls.length).toBe(2); // the flag was consumed: forward pushes resume
  });

  it('clearSuppressNextHistoryPush() prevents stranding when no nav change follows', () => {
    const { rerender } = renderHook(({ k }) => useHistorySync(k), {
      initialProps: { k: nav({ screen: 'home' }) },
    });

    // Simulate the W1.5(c)/(d) "false" return path: suppress + back-nav
    // call that returns "false" + caller calls clear because no state
    // change followed.
    suppressNextHistoryPush();
    // ...handleAndroidBack returns "false" → no state change → no effect ...
    clearSuppressNextHistoryPush();

    // The next legitimate user nav MUST push normally — the flag must
    // not have stranded.
    rerender({ k: nav({ screen: 'library' }) });
    expect(_pushCalls.length).toBe(1);
  });

  it('suppress survives across renders that DID change nav-key but were no-op for the effect', () => {
    // Edge case: suppress called while no nav change is pending. The
    // flag should persist until the NEXT real nav change consumes it.
    suppressNextHistoryPush();

    const { rerender } = renderHook(({ k }) => useHistorySync(k), {
      initialProps: { k: nav({ screen: 'library' }) },
    });
    // Initial mount records the key and pushes only the W38 boot seed
    // (library is not Home) — and CRITICALLY shouldn't consume the
    // suppress flag (the flag is meant for future back-induced navs,
    // not initial mount).
    expect(_pushCalls.length).toBe(1);

    rerender({ k: nav({ screen: 'home' }) });
    // Hmm — what's the right behavior here? The suppress was called
    // BEFORE the hook mounted. The first dep-change push should
    // consume it. This is a defensible design choice; the test pins
    // the behavior so future changes are deliberate.
    expect(_pushCalls.length).toBe(1); // suppress consumed

    rerender({ k: nav({ screen: 'library' }) });
    expect(_pushCalls.length).toBe(2); // resumed
  });
});

describe("useHistorySync: a Back by the app's own button (\"Back to ...\") or Escape", () => {
  const PSALM = nav({ screen: 'bible-ch', bookId: 'psalms', chapterNum: 119 });
  const JOHN = nav({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
  const LINKED = { ...PSALM, inPage: 1 };   // a link to another place of the same page
  /** @type {any} */ let back;
  beforeEach(() => { back = vi.spyOn(history, 'back').mockImplementation(() => {}); });
  afterEach(() => { back.mockRestore(); });
  /** @param {any} first */
  const begin = (first) => {
    const { rerender } = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: first } });
    return (/** @type {any} */ k) => rerender({ k });
  };
  const entry = (/** @type {number} */ i) => _pushCalls[i].state;

  it.each([['another page', JOHN], ['another place of the page', LINKED]])("steps back over the entry of a link to %s, which the browser's Back would have used", (_name, there) => {
    const go = begin(PSALM);   // its own entry, 1: the boot seed
    go(there);
    noteOwnBack(); go(PSALM);
    expect(_pushCalls.length, 'none for the way back').toBe(2);
    expect(back).toHaveBeenCalledTimes(1);
    expect(noteHistoryPop(entry(0)), 'the popstate of it is not a Back').toBe(true);
    expect(noteHistoryPop(null), 'the next one is').toBe(false);
  });

  it('leaves one entry: a page needs it for its Back, and Home to say "Press back again to exit"', () => {
    const go = begin(PSALM);
    noteOwnBack(); go(nav({ screen: 'bible-home' }));
    noteOwnBack(); go(nav());
    expect(back).not.toHaveBeenCalled();
    expect(_pushCalls.length).toBe(1);
  });

  it("the browser's Back, which used its entry, steps over no other", () => {
    const go = begin(PSALM);
    go(JOHN); go(LINKED);
    noteHistoryPop(entry(1)); suppressNextHistoryPush(); noteOwnBack();   // the router's Back is the button's
    go(JOHN);
    expect(back).not.toHaveBeenCalled();
  });

  it.each([['one popstate', [0]], ['two', [1, 0]]])('two at once, answered by %s', (_name, pops) => {
    const go = begin(PSALM);
    go(JOHN); go(LINKED);
    noteOwnBack(); go(JOHN); noteOwnBack(); go(PSALM);
    expect(back).toHaveBeenCalledTimes(2);
    pops.forEach((i) => expect(noteHistoryPop(entry(i))).toBe(true));
    expect(noteHistoryPop(null)).toBe(false);
  });

  it("on the page a chat's link opened, the next Back is to the chat, whichever way he came back to it", () => {
    const w = /** @type {any} */ (window), o = w.__votOpening = { el: document.createElement('div'), after: [] };
    try {
      const go = begin(nav({ screen: 'about' }));
      go(PSALM); o.el = /** @type {any} */ (null);
      go(JOHN);
      noteHistoryPop(null); suppressNextHistoryPush(); go(PSALM);
      expect(_pushCalls.length, "the browser's Back: no entry put under the page").toBe(1);
      go(LINKED);
      noteOwnBack(); go(PSALM);
      expect(back).toHaveBeenCalledTimes(1);
    } finally { delete w.__votOpening; }
  });
});

describe('useHistorySync: a link opened in the window the app already has (break2)', () => {
  const opened = (/** @type {number} */ index) => {
    const w = /** @type {any} */ (window), o = w.__votOpening = { el: document.createElement('div'), after: /** @type {any[]} */ ([]) };
    w.navigation = { currentEntry: { index } };
    try {
      const { rerender } = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: nav({ screen: 'home' }) } });
      rerender({ k: nav({ screen: 'bible-ch' }) });
      expect(_pushCalls.length).toBe(0);   // the words are still on their way: a reload then asks for them again
      o.el = /** @type {any} */ (null); o.after.forEach((fn) => fn());
      return _pushCalls.length;
    } finally { delete w.__votOpening; delete w.navigation; }
  };
  it('the app is behind it: Back has an entry of its own to use', () => { expect(opened(2)).toBe(1); });
  it('a chat is behind it: Back goes back there', () => { expect(opened(0)).toBe(0); });
  // 2026-12-27: Back from the link's words went Home, and a reload there (an update, a page the phone had put away) went
  // to the link's words again, every time. A mark alone would do for that, but then the same link, tapped again from
  // there, did nothing: index.html's head takes the link off a marked address that names one.
  it('the page under the link\'s has the plain address: a reload after Back stays there, and the same link opens again', async () => {
    const real = location.pathname + location.search;
    history.replaceState(null, '', '/app/?p=bible%3Ajohn%3A3%3A16');
    try {
      expect(opened(2)).toBe(1);
      expect(location.search).toBe('');
      await new Promise((r) => { window.addEventListener('popstate', r, { once: true }); history.back(); });
      expect(location.pathname + location.search).toBe('/app/');
    } finally { history.replaceState(null, '', real); }
  });
});

describe('useHistorySync — Android guard', () => {
  it('does NOT push on Android (PlatformBridge.isAndroid)', () => {
    PlatformBridge.isAndroid = true;

    const { rerender } = renderHook(({ k }) => useHistorySync(k), {
      initialProps: { k: nav({ screen: 'home' }) },
    });
    rerender({ k: nav({ screen: 'library' }) });
    rerender({ k: nav({ screen: 'notes-index' }) });
    expect(_pushCalls).toEqual([]);
  });

  it('does NOT set __historyReady on Android (the Firefox guard is web-only)', () => {
    PlatformBridge.isAndroid = true;
    renderHook(() => useHistorySync(nav({ screen: 'home' })));
    expect(window.__historyReady).toBeUndefined();
  });
});

describe('useHistorySync — StrictMode tolerance', () => {
  it('does not push on initial mount under StrictMode (setup-cleanup-setup)', () => {
    renderHook(() => useHistorySync(nav({ screen: 'home' })), {
      wrapper: ({ children }) => React.createElement(React.StrictMode, null, children),
    });
    // Even with the double-invoke, no spurious push.
    expect(_pushCalls).toEqual([]);
  });

  it('pushes ONCE per nav-key change under StrictMode', () => {
    const { rerender } = renderHook(({ k }) => useHistorySync(k), {
      initialProps: { k: nav({ screen: 'home' }) },
      wrapper: ({ children }) => React.createElement(React.StrictMode, null, children),
    });
    rerender({ k: nav({ screen: 'library' }) });
    expect(_pushCalls.length).toBe(1);
  });
});
