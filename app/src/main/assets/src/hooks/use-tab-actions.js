/* ═══════════════════════════════════════════════════════════════════════
   useTabActions — what can be done with tabs: open, switch, close, undo, move
   ═══════════════════════════════════════════════════════════════════════
   Global-scope module. Bundled into dist/bundle-b.js.

   The verbs on the tab list; useTabs owns the list itself. A LATE hook: it
   must be called after useReadingDwell (it needs cancelDwell).

   EVERY CLOSE CAN BE UNDONE (2026-12-22): one tab, the last one, the others,
   all of them, the duplicates. So nothing asks first, and a notice names what
   went and offers Undo for a few seconds. The closes stack up, five deep
   (n170); each Undo brings back the newest still held, every tab in its old
   place, and the tab that was on screen goes back on screen if nothing else
   was opened since.

   THE LAST TAB: closing it leaves a new one on Home in its place, which Undo
   takes away again. (It used to count the tries and offer to switch tabs off;
   Settings has that switch.)

   A TAB JUST OPENED, still on Home: Back closes it and returns to the tab it
   was opened from (leaveNewTab, asked by useAndroidBack). Home is the bottom
   of every other tab, where Back leaves the app; in a tab opened by mistake it
   did that too. Once anything was opened in it, or another tab was looked at,
   it is a tab like any other.

   PARAMS:
     tabState     the whole return of useTabs. Its useState setters are
                    identity-stable, so the callbacks leave them out of their
                    deps.
     cancelDwell  from useReadingDwell: a tab that leaves the screen stops
                    counting towards today's reading, at once.

   WINDOW: none.
   ═══════════════════════════════════════════════════════════════════════ */

import { newTab, studyNotesOf } from './use-tabs.js';
import { withPlacesOf } from './use-scroll-memory.js';
import { showToast, showUndoToast, hideToast } from '../utils/toast.js';
import { noteTabAction } from './use-navigate-to-link.js';
import { useRefMirror } from './use-ref-mirror.js';

/** Far beyond any reading, and said out loud when reached (Wave 0: at 999 "New tab" did nothing and said nothing). */
const MAX_TABS = 50;
/** n170: how many closes Undo can bring back, newest first. */
const CLOSED_UNDO_DEPTH = 5;
const UNDO_MS = 7000;
export const UNDO_TOAST = 'vot-toast-undo';

const _tabCapToast = () => showToast({
  id: 'vot-toast-tab-cap',
  className: 'vot-toast',
  text: `That is ${MAX_TABS} tabs, the most there can be. Close one to open another.`,
});

/** A tab nobody has done anything in. @param {any} t */
const untouched = (t) => !!t && (t.screen || 'home') === 'home' && !t.pinned && !t.customTitle;

/** What went, and an Undo beside it. @param {string} text @param {string} label @param {() => void} run */
const undoToast = (text, label, run) => showUndoToast(UNDO_TOAST, text, run, { label, durationMs: UNDO_MS });

/**
 * @typedef {{ tabs: Array<{ tab: any, idx: number }>, active: string | null, then: string | null, stand: string | null }} Closed
 *   what one close took: the tabs and their places; `active` the one that was on screen, if it went; `then` the one that
 *   came on screen for it; `stand` the Home put in place of the last tab
 */

/**
 * @param {{ tabState: any, cancelDwell: () => void, withLivePlace?: (tab: any) => any }} args  withLivePlace: use-scroll-memory.js
 * @returns {{
 *   openNewTab: () => void,
 *   switchToTab: (idx: number) => void,
 *   closeTab: (idx: number) => void,
 *   closeOtherTabs: (keepIdx: number) => void,
 *   closeAllTabs: () => void,
 *   deduplicateTabs: () => void,
 *   reorderTabs: (from: number, to: number) => void,
 *   renameTab: (idx: number, title: string) => void,
 *   togglePinTab: (idx: number) => void,
 *   restoreClosedTab: () => void,
 *   leaveNewTab: () => string | null,
 *   MAX_TABS: number
 * }}
 */
export function useTabActions({ tabState, cancelDwell, withLivePlace = (tab) => tab }) {
  const { tabs, activeTabIdx } = tabState;
  // W39: a tab action drops a Bible jump still waiting for its corpus (closing the
  // only tab swaps in a fresh Home tab no index or place check can tell apart).
  // Fresh each render but stale-safe: they call only noteTabAction and the
  // stable useState setters, so the [] callbacks below may keep the first ones.
  const setTabs = (/** @type {any} */ v) => { noteTabAction(); tabState.setTabs(v); };
  const setActiveTabIdx = (/** @type {any} */ v) => { noteTabAction(); tabState.setActiveTabIdx(v); };
  const tabsRef = useRefMirror(tabs);
  const activeRef = useRefMirror(activeTabIdx);

  const closedRef = React.useRef(/** @type {Closed[]} */ ([]));
  const restoreRef = React.useRef(/** @type {() => void} */ (() => {}));
  /** The tab just opened and the one it was opened from. */
  const freshRef = React.useRef(/** @type {{ id: string, from: string } | null} */ (null));
  React.useEffect(() => {
    const f = freshRef.current; const a = tabs[activeTabIdx];
    if (f && a && (a.id !== f.id || a.screen !== 'home')) freshRef.current = null;
  }, [tabs, activeTabIdx]);

  // Every useCallback below leaves the setters out of its deps: they are useState's own (stable), and cancelDwell only
  // writes refs. React may run an updater twice, so what it notes is noted in an object made outside it.
  //
  // Sweep v098: a close that changes the tab on screen cancels its dwell, as switchToTab does, or the closed page's
  // streak timer runs on and records a reading day for a page no longer open. A close that leaves the tab on screen
  // alone must NOT cancel (that tab's dwell is still honest, and only a new setActiveReadKey re-arms it). So the check
  // runs inside the active-index updater, where `cur` is current; cancelDwell is idempotent.

  /**
   * Take the tabs `keep` refuses out of the list, and remember them for Undo.
   * @param {(t: any, i: number, all: any[]) => boolean} keep
   * @param {(gone: any[]) => string} say the notice
   * @param {((prev: any[], next: any[], cur: number) => number) | null} [land] the place on screen after it; without it the
   *   tab on screen if it stays, else its neighbour
   */
  const take = (keep, say, land = null) => {
    /** @type {Closed} */ const entry = { tabs: [], active: null, then: null, stand: null };
    const spare = newTab();
    const onScreen = tabsRef.current[activeRef.current];
    const placed = withLivePlace(onScreen);   // Undo puts it back where he left it
    setTabs((/** @type {any[]} */ prev) => {
      const gone = prev.filter((t, i) => !keep(t, i, prev));
      if (!gone.length) return prev;
      const left = prev.filter((t, i) => keep(t, i, prev));
      const next = left.length ? left : [{ ...spare, ...studyNotesOf(prev[activeRef.current] || prev[0]) }];
      entry.tabs = gone.map((tab) => ({ tab: tab === onScreen ? placed : tab, idx: prev.indexOf(tab) }));
      entry.stand = left.length ? null : spare.id;
      setActiveTabIdx((/** @type {number} */ cur) => {
        const was = prev[cur];
        const stays = next.indexOf(was);
        const at = land ? land(prev, next, cur) : stays >= 0 ? stays : Math.min(prev.slice(0, cur).filter((t) => next.includes(t)).length, next.length - 1);
        if (next[at] !== was) { cancelDwell(); if (stays < 0 && was) { entry.active = was.id; entry.then = next[at].id; } }
        return at;
      });
      const stack = closedRef.current;
      if (!stack.includes(entry)) { stack.push(entry); if (stack.length > CLOSED_UNDO_DEPTH) stack.shift(); }
      // What was read in them opens where it was left, whichever tab it is opened in (use-scroll-memory.js lastPlace).
      return [withPlacesOf(next[0], entry.tabs.map((t) => t.tab)), ...next.slice(1)];
    });
    // The macrotask runs once React has flushed the updater above, so the close is on the stack.
    setTimeout(() => { if (entry.tabs.length && closedRef.current.includes(entry)) undoToast(say(entry.tabs.map((t) => t.tab)), 'Undo', () => restoreRef.current()); }, 0);
  };

  const restoreClosedTab = React.useCallback(() => {
    const entry = closedRef.current.pop();
    hideToast(UNDO_TOAST);
    if (!entry) return;
    let refused = false;
    setTabs((/** @type {any[]} */ prev) => {
      const base = entry.stand ? prev.filter((t) => !(t.id === entry.stand && untouched(t))) : prev;
      if (base.length + entry.tabs.length > MAX_TABS) {
        refused = true;
        // lw-data-20: the notice says close a tab first; what was asked back waits for that, not dropped.
        if (!closedRef.current.includes(entry)) closedRef.current.push(entry);
        _tabCapToast();
        return prev;
      }
      const next = base.slice();
      for (const { tab, idx } of entry.tabs) next.splice(Math.max(0, Math.min(idx, next.length)), 0, tab);
      setActiveTabIdx((/** @type {number} */ cur) => {
        const was = prev[cur];
        const back = entry.active && was && was.id === entry.then ? next.findIndex((t) => t.id === entry.active) : -1;
        if (back >= 0) { cancelDwell(); return back; }
        return Math.max(0, next.indexOf(was));
      });
      return next;
    });
    setTimeout(() => {
      if (!refused && closedRef.current.length) undoToast(entry.tabs.length > 1 ? 'Tabs reopened.' : 'Tab reopened.', 'Reopen another', () => restoreRef.current());
    }, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters and cancelDwell: see above
  }, []);
  restoreRef.current = restoreClosedTab;

  const openNewTab = React.useCallback(() => {
    const t = newTab();
    setTabs((/** @type {any[]} */ prev) => {
      if (prev.length >= MAX_TABS) { _tabCapToast(); return prev; }
      setActiveTabIdx((/** @type {number} */ cur) => {
        const was = prev[cur];
        if (was) freshRef.current = { id: t.id, from: was.id };
        return prev.length;
      });
      return [...prev, { ...t, ...studyNotesOf(prev[activeRef.current]) }];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters: see above
  }, []);

  /** Back in a tab just opened: close it, and the tab it came from is on screen again. Returns that tab's screen, or null
   *  when Back is not its to answer. */
  const leaveNewTab = React.useCallback(() => {
    const f = freshRef.current; const list = tabsRef.current;
    const at = f ? list.findIndex((/** @type {any} */ t) => t.id === f.id) : -1;
    const from = f ? list.find((/** @type {any} */ t) => t.id === f.from) : null;
    if (!f || !from || at < 0 || at !== activeRef.current || !untouched(list[at])) return null;
    freshRef.current = null;
    cancelDwell();
    const next = list.filter((/** @type {any} */ t) => t.id !== f.id);
    setTabs(next.map((/** @type {any} */ t) => (t === from ? withPlacesOf(t, [list[at]]) : t))); setActiveTabIdx(next.indexOf(from));
    return from.screen || 'home';
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs and setters: see above
  }, []);

  const switchToTab = React.useCallback((/** @type {number} */ idx) => {
    // Cancel any in-flight dwell timer BEFORE flipping tabs — otherwise the
    // previous tab's streak-dwell timer keeps running and credits a reading
    // day off time actually spent on the newly-active tab. (Mark-as-read is
    // NOT at stake here anymore — the read tracker is per-visit/placeKey.)
    cancelDwell();
    setActiveTabIdx(() => Math.max(0, Math.min(idx, tabs.length - 1)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters and cancelDwell: see above
  }, [tabs.length]);

  const closeTab = React.useCallback((/** @type {number} */ idx) => {
    take((_t, i) => i !== idx, (gone) => `“${tabLabel(gone[0]).title}” closed.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters and cancelDwell: see above
  }, []);
  // [7] PINNED TABS survive every BULK close. The × on one tab still closes a pinned tab: that is one tab, by name.
  const closeOtherTabs = React.useCallback((/** @type {number} */ keepIdx) => {
    take((t, i) => i === keepIdx || !!t.pinned, (gone) => (gone.length === 1 ? `“${tabLabel(gone[0]).title}” closed.` : `${gone.length} tabs closed.`),
      (prev, next) => Math.max(0, next.indexOf(prev[keepIdx])));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters and cancelDwell: see above
  }, []);
  const closeAllTabs = React.useCallback(() => {
    take((t) => !!t.pinned, (gone) => (gone.length === 1 ? 'Tab closed.' : `${gone.length} tabs closed.`));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters and cancelDwell: see above
  }, []);
  // One tab for each page. A dropped copy's pin and name go to the one that stays (its own name wins); the tab on screen
  // is the one that stays when it is among the copies, so nothing moves under the reader.
  const deduplicateTabs = React.useCallback(() => {
    const before = tabsRef.current.slice();
    const onScreen = before[activeRef.current];
    /** @type {Map<string, any>} */ const first = new Map();
    for (const t of before) { const k = tabContentKey(t); if (!first.has(k) || t === onScreen) first.set(k, t); }
    take((t) => first.get(tabContentKey(t)) === t, (gone) => (gone.length === 1 ? 'One duplicate closed.' : `${gone.length} duplicates closed.`));
    setTabs((/** @type {any[]} */ prev) => prev.map((t) => {
      if (first.get(tabContentKey(t)) !== t) return t;
      const copies = before.filter((/** @type {any} */ c) => c !== t && tabContentKey(c) === tabContentKey(t));
      const pinned = !t.pinned && copies.some((/** @type {any} */ c) => c.pinned);
      const named = t.customTitle ? null : copies.find((/** @type {any} */ c) => c.customTitle);
      return pinned || named ? { ...t, ...(pinned ? { pinned: true } : {}), ...(named ? { customTitle: named.customTitle } : {}) } : t;
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs, setters and cancelDwell: see above
  }, []);

  // [7] A name of the reader's own, in place of the page's everywhere it shows. Empty takes it off.
  const renameTab = React.useCallback((/** @type {number} */ idx, /** @type {string} */ title) => {
    setTabs((/** @type {any[]} */ prev) => {
      if (!prev[idx]) return prev;
      const next = prev.slice();
      const t = { ...next[idx] };
      const v = (title || '').trim();
      if (v) t.customTitle = v; else delete t.customTitle;
      next[idx] = t;
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters: see above
  }, []);
  // [7] Pinning MOVES the tab to the end of the pinned ones at the front; unpinning leaves it where it is.
  const togglePinTab = React.useCallback((/** @type {number} */ idx) => {
    setTabs((/** @type {any[]} */ prev) => {
      const t = prev[idx];
      if (!t) return prev;
      const next = prev.slice();
      if (t.pinned) { next[idx] = { ...t, pinned: false }; return next; }
      next.splice(idx, 1);
      let insertAt = 0;
      while (insertAt < next.length && next[insertAt].pinned) insertAt++;
      next.splice(insertAt, 0, { ...t, pinned: true });
      setActiveTabIdx((/** @type {number} */ cur) => {
        if (cur === idx) return insertAt;
        if (idx < cur && insertAt >= cur) return cur - 1;
        if (idx > cur && insertAt <= cur) return cur + 1;
        return cur;
      });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters: see above
  }, []);
  // ORDER is the array index, so the splice IS the move; usePersistedState writes it. The tab on screen stays on screen.
  const reorderTabs = React.useCallback((/** @type {number} */ from, /** @type {number} */ to) => {
    if (from === to) return;
    setTabs((/** @type {any[]} */ prev) => {
      if (from < 0 || to < 0 || from >= prev.length || to >= prev.length) return prev;
      const next = prev.slice();
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      setActiveTabIdx((/** @type {number} */ cur) => {
        if (cur === from) return to;
        if (from < to) return (cur > from && cur <= to) ? cur - 1 : cur;
        return (cur >= to && cur < from) ? cur + 1 : cur;
      });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters: see above
  }, []);

  return {
    openNewTab, switchToTab, closeTab, closeOtherTabs, closeAllTabs, deduplicateTabs, reorderTabs,
    renameTab, togglePinTab, restoreClosedTab, leaveNewTab, MAX_TABS,
  };
}
