/* ═══════════════════════════════════════════════════════════════════════
   useTabActions — tab open/close/switch operations (P6k Commit B)
   ═══════════════════════════════════════════════════════════════════════
   Global-scope module. Bundled into dist/bundle-b.js.

   The OPERATIONS on the tab state machine — the counterpart to useTabs
   (P6k Commit A), which owns the STATE. This is a LATE hook: it must be
   called after useReadingDwell (it needs cancelDwell) and useThumbnails
   (setTabThumbnails). useTabs runs near the top of App() to provide
   tabField; useTabActions runs ~480 lines later, once its cross-hook
   deps exist — which is why these operations are a separate hook, not
   part of useTabs. They receive their deps as plain params; no ref
   plumbing, no two-phase init.

   OWNS:
     - openNewTab / switchToTab / closeTab / closeOtherTabs /
       closeTabsToTheRight / closeAllTabs / deduplicateTabs / reorderTabs
     - tabActionIdx        long-press target for TabActionSheet
     - disableTabsPromptOpen   the "disable tabs?" dialog gate (raised by
                                the closeTab 3-strike path)
     - lastTabCloseStrikes ref — 3-strike counter; the render resets it
                            on normal tab use, so the ref is RETURNED

   DOES NOT OWN:
     - tabs / activeTabIdx / setTabs / setActiveTabIdx — useTabs (Commit
       A); received here inside the `tabState` param.
     - DEFAULT_TAB — imported directly from use-tabs.js.
     - tabsOverviewOpen + goTabs — stay in App(). tabsOverviewOpen is
       consumed by useThumbnails (a param) which runs BEFORE this hook
       could be called, so it cannot live here; goTabs only touches
       App()-available values (tabsOverviewOpen, flushScrollToActiveTab,
       captureActiveTabThumbnail, settings.tabsEnabled) so it stays
       inline next to that state.
     - tabContentKey — module global from src/utils/tabs.js; bare name.

   PARAMS:
     tabState — the whole useTabs() return; tabs / activeTabIdx /
       setTabs / setActiveTabIdx are pulled from it. Every action writes
       through the two setters wrapped below, which first tell a Bible jump
       still waiting for its corpus that its tab may be gone (W39,
       use-navigate-to-link.js noteTabAction).
     cancelDwell — useReadingDwell (P6f); switchToTab cancels an in-flight
       dwell timer BEFORE flipping tabs so the previous tab's reading-streak
       day-record timer can't credit time spent on the newly-active tab.
       Every close that takes the tab on screen away cancels it too (sweep
       v098); nothing else cancels the dwell on an active-tab change.
       (Mark-as-read itself is per-visit in use-read-tracker.js, keyed on
       placeKey — a tab flip remounts its state and needs no cancel here.)
     setTabThumbnails — useThumbnails (P6d); closeAllTabs clears them.

   RETURNS: { openNewTab, switchToTab, closeTab, closeOtherTabs,
              closeTabsToTheRight, closeAllTabs, deduplicateTabs, reorderTabs,
              restoreClosedTab,
              tabActionIdx, setTabActionIdx,
              disableTabsPromptOpen, setDisableTabsPromptOpen,
              lastTabCloseStrikes }

   STORAGE: none.

   WINDOW: none.
   ═══════════════════════════════════════════════════════════════════════ */

import { DEFAULT_TAB } from './use-tabs.js';
import { showToast, hideToast } from '../utils/toast.js';
import { noteTabAction } from './use-navigate-to-link.js';

// Wave 0 tab cap: a HUMANE bound (was 999) with EXPLICIT feedback at the cap
// instead of a silent no-op — at 999 nothing happened on "new tab" and the
// user got no explanation. 50 is far beyond any real reading session (the
// Tabs overview is a card grid; past ~20 it's already unwieldy) while still
// generous. Both silent-fail sites (openNewTab, restoreClosedTab) toast.
const MAX_TABS = 50;
// n170: how many closed tabs the Undo toast can bring back, newest first.
const CLOSED_UNDO_DEPTH = 5;

// Cap-hit feedback via the standard toast primitive (utils/toast.js); the
// plain 'vot-toast' class is the existing neutral-toast styling (same class
// notes-export uses). text (not html) — SEC-2 safe path; default 3 s,
// aria-live polite per the toast live-region convention.
const _tabCapToast = () => showToast({
  id: 'vot-toast-tab-cap',
  className: 'vot-toast',
  text: `Tab limit reached (${MAX_TABS}). Close a tab to open a new one.`,
});

/**
 * Tab operations (open/close/switch + close-other variants + the long-
 * press action sheet + the "are-you-sure?" / clear-all stages). Splits
 * from useTabs (P6k-A) which owns the state; this hook is the verbs.
 * Runs AFTER useReadingDwell + useThumbnails because it needs
 * cancelDwell + setTabThumbnails.
 *
 * @param {{ tabState: any, cancelDwell: () => void, setTabThumbnails: (val: any) => void }} args
 * @returns {{
 *   openNewTab: () => void,
 *   switchToTab: (idx: number) => void,
 *   closeTab: (idx: number) => void,
 *   closeOtherTabs: (keepIdx: number) => void,
 *   closeTabsToTheRight: (keepIdx: number) => void,
 *   closeAllTabs: () => void,
 *   deduplicateTabs: () => void,
 *   reorderTabs: (from: number, to: number) => void,
 *   renameTab: (idx: number, title: string) => void,
 *   togglePinTab: (idx: number) => void,
 *   restoreClosedTab: () => void,
 *   tabActionIdx: number | null,
 *   setTabActionIdx: (val: any) => void,
 *   disableTabsPromptOpen: boolean,
 *   setDisableTabsPromptOpen: (val: any) => void,
 *   lastTabCloseStrikes: { current: number },
 *   MAX_TABS: number
 * }}
 */
export function useTabActions({ tabState, cancelDwell, setTabThumbnails }) {
  const { tabs, activeTabIdx } = tabState;
  // W39: a tab action drops a Bible jump still waiting for its corpus (closing the
  // only tab swaps in a fresh Home tab no index or place check can tell apart).
  // Fresh each render but stale-safe: they call only noteTabAction and the
  // stable useState setters, so the [] callbacks below may keep the first ones.
  const setTabs = (/** @type {any} */ v) => { noteTabAction(); tabState.setTabs(v); };
  const setActiveTabIdx = (/** @type {any} */ v) => { noteTabAction(); tabState.setActiveTabIdx(v); };

  const [tabActionIdx, setTabActionIdx] = React.useState(null); // long-press target
  const [disableTabsPromptOpen, setDisableTabsPromptOpen] = React.useState(false);
  const lastTabCloseStrikes = React.useRef(0); // 3-strike counter for last-tab close
  // UX7 + n170: the closed tabs, newest last ({ tab, idx } each), at most CLOSED_UNDO_DEPTH.
  const closedTabsRef = React.useRef(/** @type {{ tab: any, idx: number }[]} */ ([]));
  const offerUndoRef = React.useRef(false);     // the last close was a real one (not the last-tab reset)

  // The undo toast; its button calls restoreClosedTab (through a ref: the two refer to each other).
  const restoreRef = React.useRef(/** @type {() => void} */ (() => {}));
  const showUndoToast = (/** @type {string} */ html) => {
    showToast({ id: 'vot-toast-undo', className: 'vot-toast vot-toast-undo', html, durationMs: 6000 });
    const el = (typeof document !== 'undefined') && document.getElementById('vot-toast-undo');
    const btn = el && el.querySelector('.vot-undo-btn');
    if (btn) btn.addEventListener('click', () => restoreRef.current(), { once: true });
  };

  // UX7: re-insert the most-recently closed tab at its original index. Tab close
  // was the one INSTANT, irreversible delete in the app (every other delete
  // confirms); this gives it a brief, non-blocking undo (an "Undo" affordance in
  // a toast) so a misfire is recoverable without adding friction to the common case.
  // n170: the closes stack up (about 5 deep). Each undo reopens the newest still held, and
  // while more are held the toast comes back offering the next.
  const restoreClosedTab = React.useCallback(() => {
    const snap = closedTabsRef.current.pop();
    hideToast('vot-toast-undo');
    if (!snap) return;
    let refused = false;
    setTabs((prev) => {
      if (prev.length >= MAX_TABS) {
        refused = true;
        // lw-data-20: the toast says close a tab first; the one asked back waits for that, not dropped (once: React may run this twice).
        const stack = closedTabsRef.current;
        if (stack[stack.length - 1] !== snap) stack.push(snap);
        _tabCapToast();
        return prev;
      }
      const at = Math.max(0, Math.min(snap.idx, prev.length));
      const next = prev.slice();
      next.splice(at, 0, snap.tab);
      setActiveTabIdx(at);
      return next;
    });
    if (closedTabsRef.current.length) {
      setTimeout(() => {
        if (!refused && closedTabsRef.current.length) showUndoToast('Tab reopened. <button type="button" class="vot-undo-btn">Reopen another</button>');
      }, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters from tabState (useState origin); showUndoToast reads refs only; see header above.
  }, []);
  restoreRef.current = restoreClosedTab;

  // All 7 useCallbacks below intentionally omit setters from their deps. Rationale
  // (one disable per site so the rule still catches new non-setter deps):
  //   setTabs / setActiveTabIdx     useState setters via tabState param (useTabs)
  //   setTabThumbnails              useState setter param (useThumbnails)
  //   setDisableTabsPromptOpen      useState setter local to this hook
  //   cancelDwell                   ref-only function (use-reading-dwell.js:103)
  //                                  — body operates on .current writes, stale
  //                                  identity is safe
  // useState-setter identity stability is a React invariant; ref-only functions
  // are stale-safe by inspection. Including them in deps would either no-op
  // (setters) or destroy useCallback's referential stability (cancelDwell).
  //
  // Sweep v098: a close that changes the tab on screen cancels its dwell, as
  // switchToTab does, or the closed page's streak timer runs on and records a
  // reading day for a page no longer open. A close that leaves the tab on screen
  // alone must NOT cancel (that tab's dwell is still honest, and only a new
  // setActiveReadKey re-arms it). The callbacks keep first-render closures, so the
  // check runs inside the active-index updater, where `cur` is current;
  // cancelDwell is idempotent, so an updater React re-runs is harmless.
  const openNewTab = React.useCallback(() => {
    setTabs((prev) => {
      if (prev.length >= MAX_TABS) { _tabCapToast(); return prev; }
      const next = [...prev, { ...DEFAULT_TAB }];
      setActiveTabIdx(next.length - 1);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters from tabState (useState origin); see header above.
  }, []);
  const switchToTab = React.useCallback((idx) => {
    // Cancel any in-flight dwell timer BEFORE flipping tabs — otherwise the
    // previous tab's streak-dwell timer keeps running and credits a reading
    // day off time actually spent on the newly-active tab. (Mark-as-read is
    // NOT at stake here anymore — the read tracker is per-visit/placeKey.)
    cancelDwell();
    setActiveTabIdx((_prev) => {
      if (idx < 0) return 0;
      return Math.min(idx, tabs.length - 1);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setActiveTabIdx is a useState setter (stable); cancelDwell is a ref-only function (stale-safe); see header above.
  }, [tabs.length]);
  const closeTab = React.useCallback((idx) => {
    setTabs((prev) => {
      if (prev.length <= 1) {
        // 3-strike: user keeps trying to close their last tab → offer to disable tabs entirely
        lastTabCloseStrikes.current += 1;
        if (lastTabCloseStrikes.current >= 3) {
          setDisableTabsPromptOpen(true);
          lastTabCloseStrikes.current = 0;
        }
        // Reset the last tab to home rather than actually closing it. This is NOT
        // a real close (a tab always remains), so no undo snapshot and no toast.
        offerUndoRef.current = false;
        const reset = { ...DEFAULT_TAB };
        cancelDwell(); // the only tab is the one on screen; it goes back to Home
        setActiveTabIdx(0);
        return [reset];
      }
      // Closing a non-last tab — reset the strike counter (user is using tabs normally)
      lastTabCloseStrikes.current = 0;
      // UX7 + n170: push the close for undo (once: React may run this updater twice)
      const stack = closedTabsRef.current;
      const top = stack[stack.length - 1];
      if (!top || top.tab !== prev[idx]) {
        stack.push({ tab: prev[idx], idx });
        if (stack.length > CLOSED_UNDO_DEPTH) stack.shift();
      }
      offerUndoRef.current = true;
      const next = prev.filter((_, i) => i !== idx);
      // Keep activeTabIdx pointing at a valid tab
      setActiveTabIdx((prevIdx) => {
        if (idx < prevIdx) return prevIdx - 1; // shifted left
        if (idx === prevIdx) {
          cancelDwell(); // closed the tab on screen (sweep v098)
          return Math.max(0, Math.min(prevIdx, next.length - 1));
        }
        return prevIdx; // closed tab was to the right; idx unchanged
      });
      return next;
    });
    // UX7: after the close commits, offer a brief recoverable Undo. The macrotask
    // runs once React has flushed the updater above, so the close is on the stack;
    // offerUndoRef is false on the last-tab reset path (no toast there). 6 s window. The toast
    // sits at z-index 9998 (above the tabs overview) and is pointer-events:auto via
    // the .vot-toast-undo class, so the button is tappable over the overview.
    setTimeout(() => {
      if (!offerUndoRef.current || !closedTabsRef.current.length) return;
      showUndoToast('Tab closed. <button type="button" class="vot-undo-btn">Undo</button>');
    }, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters from tabState (useState origin); showUndoToast reads refs only (the button goes through restoreRef); cancelDwell is a ref-only function (stale-safe); see header above.
  }, []);
  // [7] PINNED TABS survive every BULK close (Close-others / Close-to-the-
  //-right / Clear-all). The single per-tab × still closes a pinned tab —
  // that's an explicit, targeted act with its own Undo toast.
  const closeOtherTabs = React.useCallback((keepIdx) => {
    setTabs((prev) => {
      if (prev.length <= 1) return prev;
      const kept = prev[keepIdx];
      if (!kept) return prev;
      const next = prev.filter((t, i) => i === keepIdx || t.pinned);
      if (next.length === prev.length) return prev;
      setActiveTabIdx((cur) => {
        // The kept tab comes on screen; any other tab there loses it, even a
        // pinned one that survives the close (sweep v098).
        if (prev[cur] !== kept) cancelDwell();
        return Math.max(0, next.indexOf(kept));
      });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters from tabState (useState origin); cancelDwell is a ref-only function (stale-safe); see header above.
  }, []);
  const closeTabsToTheRight = React.useCallback((keepIdx) => {
    setTabs((prev) => {
      if (keepIdx >= prev.length - 1) return prev;
      const next = prev.filter((t, i) => i <= keepIdx || t.pinned);
      if (next.length === prev.length) return prev;
      setActiveTabIdx((cur) => {
        const ni = next.indexOf(prev[cur]);
        if (ni >= 0) return ni;
        cancelDwell(); // closed the tab on screen (sweep v098)
        return Math.min(cur, keepIdx);
      });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters from tabState (useState origin); cancelDwell is a ref-only function (stale-safe); see header above.
  }, []);
  // [7] Rename: a persisted custom title that OVERRIDES the remembered
  // describeTab label everywhere it renders. Empty/whitespace clears it.
  const renameTab = React.useCallback((idx, title) => {
    setTabs((prev) => {
      if (!prev[idx]) return prev;
      const next = prev.slice();
      const t = { ...next[idx] };
      const v = (title || '').trim();
      if (v) t.customTitle = v; else delete t.customTitle;
      next[idx] = t;
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters from tabState (useState origin); see header above.
  }, []);
  // [7] Pin/unpin. Pinning MOVES the tab to the end of the pinned prefix
  // (pinned tabs sort first); unpinning just clears the flag in place —
  // the user can drag it wherever afterward. Active tab tracked across
  // the move.
  const togglePinTab = React.useCallback((idx) => {
    setTabs((prev) => {
      const t = prev[idx];
      if (!t) return prev;
      if (t.pinned) {
        const next = prev.slice();
        next[idx] = { ...t, pinned: false };
        return next;
      }
      const next = prev.slice();
      next.splice(idx, 1);
      let insertAt = 0;
      while (insertAt < next.length && next[insertAt].pinned) insertAt++;
      next.splice(insertAt, 0, { ...t, pinned: true });
      setActiveTabIdx((cur) => {
        if (cur === idx) return insertAt;
        if (idx < cur && insertAt >= cur) return cur - 1;
        if (idx > cur && insertAt <= cur) return cur + 1;
        return cur;
      });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters from tabState (useState origin); see header above.
  }, []);
  // Drag-to-reorder (tabs overview): move the tab at `from` to index `to`,
  // keeping the SAME tab active afterward. ORDER is the array index, so the
  // splice IS the move; usePersistedState writes the new order for free.
  const reorderTabs = React.useCallback((from, to) => {
    if (from === to) return;
    setTabs((prev) => {
      if (from < 0 || to < 0 || from >= prev.length || to >= prev.length) return prev;
      const next = prev.slice();
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      // Keep the previously-active tab active across the move.
      setActiveTabIdx((cur) => {
        if (cur === from) return to;
        if (from < to) return (cur > from && cur <= to) ? cur - 1 : cur;
        return (cur >= to && cur < from) ? cur + 1 : cur;
      });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters from tabState (useState origin); see header above.
  }, []);
  const closeAllTabs = React.useCallback(() => {
    setTabs((prev) => {
      // [7] pinned tabs survive Clear All; the thumbnail wipe only happens
      // on the true full reset (the GC effect prunes the rest).
      const pinned = prev.filter((t) => t.pinned);
      const next = pinned.length ? pinned : [{ ...DEFAULT_TAB }];
      setActiveTabIdx((cur) => {
        // Index 0 comes on screen; only the first pinned tab already there
        // stays (sweep v098).
        if (prev[cur] !== next[0]) cancelDwell();
        return 0;
      });
      if (pinned.length === 0) setTabThumbnails({});
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters from tabState + setTabThumbnails param (all useState origin); cancelDwell is a ref-only function (stale-safe); see header above.
  }, []);
  // Merge duplicates: if two tabs have the same content signature, drop later
  // duplicates. A dropped copy's pin and rename carry over to the kept one
  // (the kept copy's own title wins), since every bulk close spares pins.
  const deduplicateTabs = React.useCallback(() => {
    setTabs((prev) => {
      if (prev.length <= 1) return prev;
      const seen = new Map(); // content key -> index in keep
      const keep = [];
      let activeStillInKept = false;
      let newActiveIdx = 0;
      prev.forEach((t, i) => {
        const k = tabContentKey(t);
        if (!seen.has(k)) {
          seen.set(k, keep.length);
          if (i === activeTabIdx) {activeStillInKept = true;newActiveIdx = keep.length;}
          keep.push(t);
          return;
        }
        const j = seen.get(k);
        const kept = keep[j];
        if ((t.pinned && !kept.pinned) || (t.customTitle && !kept.customTitle)) {
          keep[j] = { ...kept, pinned: !!(kept.pinned || t.pinned), customTitle: kept.customTitle || t.customTitle };
          if (!keep[j].pinned) delete keep[j].pinned;
          if (!keep[j].customTitle) delete keep[j].customTitle;
        }
        // Active tab is a duplicate — point at the first kept instance
        if (i === activeTabIdx && !activeStillInKept) newActiveIdx = j;
      });
      setActiveTabIdx(newActiveIdx);
      return keep;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters from tabState (useState origin); see header above.
  }, [activeTabIdx]);

  return {
    openNewTab, switchToTab, closeTab, closeOtherTabs,
    closeTabsToTheRight, closeAllTabs, deduplicateTabs, reorderTabs,
    renameTab, togglePinTab,  // [7] custom titles + pinning
    restoreClosedTab,  // UX7: re-insert the last-closed tab (wired to the undo toast)
    tabActionIdx, setTabActionIdx,
    disableTabsPromptOpen, setDisableTabsPromptOpen,
    lastTabCloseStrikes,
    MAX_TABS,  // re-exported for the TabsOverview render (the cap badge)
  };
}
