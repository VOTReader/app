/* ═══════════════════════════════════════════════════════════════════════
   useNewTabClick — Ctrl-click, ⌘-click or the wheel's button opens a place in a new tab, behind this one
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-d.js (app.jsx).

   What every browser does with a link. The app's places are buttons, and what each opens is known only to its own
   handler, so nothing here guesses it: the click runs as it always does, and if the tab on screen went somewhere by it,
   that place moves into a tab of its own and this tab stays as it was. Both happen in one render (React takes them
   together), so the page under the reader never moves. A place that is to open at a certain line (a link's passage, a
   note) waits for the page that comes on screen next (utils/nav-handoff.js), so its tab opens in front. A click that goes nowhere (Play, a menu, a footnote) is only that
   click, and one that opens a tab, closes one or steps to another is left as it went.

   PARAMS:
     tabState     the whole return of useTabs
     switchToTab  from useTabActions, for the notice's "Go to it"
     cancelDwell  from useReadingDwell: this page is left when the new tab opens in front
     withLivePlace  from useScrollMemory: Back in the new tab finds this page where it stands, not where it was last left
     max          the most tabs there can be; at it, the click goes where it goes in this tab
     on           Settings, Tabs

   WINDOW: click, auxclick and mousedown listeners, in the capture phase.
   ═══════════════════════════════════════════════════════════════════════ */

import { navHandoff } from '../utils/nav-handoff.js';
import { showUndoToast } from '../utils/toast.js';
import { tabContentKey, tabLabel } from '../utils/tabs.js';
import { useRefMirror } from './use-ref-mirror.js';
import { clearSuppressNextHistoryPush } from './use-history-sync.js';

/** The new tab's id while a click is sent on for it. What it opens nobody reads yet, so it is no resume place and starts no
    reading day (the Contents page under it gained a "Continue" card of a letter never seen); once that tab is on screen,
    use-reading-position-nav.js arms it as it does any page. */
let aside = '';
/** @template {(...args: any[]) => void} F @param {F} arm useReadingDwell's setActiveReadKey @returns {F} */
export const unlessAside = (arm) => /** @type {F} */ ((...args) => { if (!aside) arm(...args); });
/** For what would wait for a text before it opens (use-navigate-to-link). */
export const isAside = () => !!aside;
/** The tab that what is opened now stands in: the new one while a click is sent on for it. @param {string} tab  the one on screen */
export const tabItOpensIn = (tab) => aside || tab;

/** What a click can open something with. A real link is the browser's own; one without an address is the app's
    (the source of an answer, a letter named in a letter). */
const CONTROL = 'button, [role="button"], [role="link"], a[href="#"]';
/** @param {Event} e @returns {Element | null} */
const controlOf = (e) => {
  const at = /** @type {Element | null} */ (e.target instanceof Element ? e.target : null);
  return at && !at.closest('a[href]:not([href="#"]), [contenteditable="true"]') ? at.closest(CONTROL) : null;
};

/** What waits for the next page: the slots' own map (utils/nav-handoff.js). @returns {Map<string, any>} */
const waiting = () => new Map(/** @type {any} */ (window).__navHandoffSlots || []);

/** @param {{ tabState: any, switchToTab: (idx: number) => void, cancelDwell: () => void, withLivePlace: (tab: any) => any, max: number, on: boolean }} args */
export function useNewTabClick({ tabState, switchToTab, cancelDwell, withLivePlace, max, on }) {
  const now = useRefMirror({ tabState, switchToTab, cancelDwell, withLivePlace, max });
  React.useEffect(() => {
    if (!on) return undefined;
    /** @param {MouseEvent} e */
    const open = (e) => {
      if (e.type === 'click' ? !(e.ctrlKey || e.metaKey) || e.altKey : e.button !== 1) return;
      const at = controlOf(e);
      if (!at) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const { tabState: { tabs, activeTabIdx, setTabs, setActiveTabIdx } } = now.current;
      const was = tabs[activeTabIdx], { scrollPositions } = now.current.withLivePlace(was);
      const id = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      /** @type {any} */ let opened = null;
      // The same click without the key: a handler sees nothing but a click, and this listener lets it pass.
      const before = waiting();
      const room = tabs.length < now.current.max;
      aside = room ? id : '';
      try { /** @type {Element} */ (e.target).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: e.type === 'click' ? e.detail : 1, clientX: e.clientX, clientY: e.clientY })); }
      finally { aside = ''; }
      const top = room && navHandoff.take('openAtTop');   // Home at its top is no line: it opens behind like Listen and Yours
      const front = [...waiting()].some(([k, v]) => v != null && before.get(k) !== v);
      if (front) now.current.cancelDwell();
      setTabs((/** @type {any[]} */ prev) => {
        const i = prev.findIndex((t) => t.id === was.id);
        if (i < 0 || prev.length !== tabs.length || prev.length >= now.current.max || tabContentKey({ ...prev[i], plansAt: was.plansAt }) === tabContentKey(was)) return prev;   // a page inside Reading plans is the screen's own (plan-nav.js)
        opened = { ...prev[i], id, pinned: false, customTitle: null, title: null, subtitle: null };   // what this page was called is not the other's name
        if (prev[i].scrollPositions === was.scrollPositions) opened.scrollPositions = scrollPositions;   // else a turned page's own
        clearSuppressNextHistoryPush();   // a way back opened there is no step back here
        if (top) opened.scrollPositions = { ...opened.scrollPositions, [top]: undefined };
        if (front) setActiveTabIdx(prev.length);
        return [...prev.map((t) => (t === prev[i] ? was : t)), opened];
      });
      setTimeout(() => {
        if (!opened || front) return;
        showUndoToast('vot-toast-new-tab', `“${tabLabel(opened).title}” is open in a new tab.`, () => {
          const idx = now.current.tabState.tabs.findIndex((/** @type {any} */ t) => t.id === id);
          if (idx >= 0) now.current.switchToTab(idx);
        }, { label: 'Go to it' });
      }, 0);
    };
    /** The wheel's button on a button starts no scrolling. @param {MouseEvent} e */
    const still = (e) => { if (e.button === 1 && controlOf(e)) e.preventDefault(); };
    window.addEventListener('click', open, true);
    window.addEventListener('auxclick', open, true);
    window.addEventListener('mousedown', still, true);
    return () => { window.removeEventListener('click', open, true); window.removeEventListener('auxclick', open, true); window.removeEventListener('mousedown', still, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- now is a ref
  }, [on]);
}
