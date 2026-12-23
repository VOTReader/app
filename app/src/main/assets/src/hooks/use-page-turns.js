/* use-page-turns — App's side of page turning: it hands the tab on screen to utils/reading-list.js, where every "which page is
   next" is answered, and ends a list once no way back to its page is left (reading on elsewhere, Home). A layout effect, so a
   list that is over never shows its bar over somebody else's page. Bundled in bundle-d. */
import { listIsOver, readingOf, placesUnder, setReadingHost } from '../utils/reading-list.js';
import { plansLeft } from '../utils/plan-nav.js';
import { keepView, viewsOver } from '../utils/tab-view.js';
import { readsHere } from '../ui/pager/reader-frame.jsx';
import { reopenFrom } from './use-from-letter-stack.js';

/**
 * @param {{ activeTab: any, updateActiveTab: (patchOrFn: any) => void, tabs?: any[], activeTabIdx?: number }} args
 * @returns {ReturnType<typeof readingOf> & { under: string, epoch: string, reads: boolean }}
 *   where the tab stands: its page, the list it is read in, the bar over it; under: the list this page is read for, a side trip
 *   included: it keeps the places, and Continue reading and the History do not hear of it; '' in ordinary reading; epoch: a new word each time another tab comes on
 *   screen (the reader starts a new strip); reads: the reader shows this tab's page
 */
export function usePageTurns({ activeTab, updateActiveTab, tabs = [], activeTabIdx = 0 }) {
  const now = React.useRef({ activeTab, updateActiveTab });
  now.current = { activeTab, updateActiveTab };
  // Handed over in the first render too: the screen under App is drawn in it, and a screen that keeps its pages in the tab
  // (Reading plans) asks for them as it mounts.
  const host = React.useRef(/** @type {import('../utils/reading-list.js').Host | null} */ (null));
  if (!host.current) { host.current = { tab: () => now.current.activeTab, patch: (p) => now.current.updateActiveTab(p), reopen: reopenFrom }; setReadingHost(host.current); }
  React.useLayoutEffect(() => {
    setReadingHost(host.current);
    return () => setReadingHost(null);
  }, []);
  const over = listIsOver(activeTab);
  React.useLayoutEffect(() => { if (over) now.current.updateActiveTab({ listId: null, listAt: null }); }, [over]);
  // The pages of Reading plans the tab keeps for the way back there (utils/plan-nav.js) go when no way back is left.
  const left = plansLeft(activeTab);
  React.useLayoutEffect(() => { if (left) now.current.updateActiveTab({ plansAt: null }); }, [left]);
  // What a screen was showing goes the same way once the reader is done with it (utils/tab-view.js).
  const done = viewsOver(activeTab);
  React.useLayoutEffect(() => { for (const s of done.split(' ')) if (s) keepView(s, null); }, [done]);
  // Another tab, or this one renewed? A tab's object is new on every change to it, so a switch is told as use-scroll-memory.js
  // tells it: the shown object was already in the last array, or the one shown before still is.
  const last = React.useRef({ tab: activeTab, tabs, n: 0 });
  if (last.current.tab !== activeTab) {
    const l = last.current; const other = l.tabs.includes(activeTab) || tabs.includes(l.tab);
    last.current = { tab: activeTab, tabs, n: l.n + (other ? 1 : 0) };
  } else last.current.tabs = tabs;
  return { ...readingOf(activeTab), under: placesUnder(activeTab), epoch: activeTabIdx + ':' + last.current.n, reads: readsHere(activeTab) };
}
