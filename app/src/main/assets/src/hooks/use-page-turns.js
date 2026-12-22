/* use-page-turns — App's side of page turning: it hands the tab on screen to utils/reading-list.js, where every "which page is
   next" is answered, and ends a list once no way back to its page is left (reading on elsewhere, Home). A layout effect, so a
   list that is over never shows its bar over somebody else's page. Bundled in bundle-d. */
import { listIsOver, readingOf, placesUnder, setReadingHost } from '../utils/reading-list.js';
import { readsHere } from '../ui/pager/reader-frame.jsx';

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
  React.useLayoutEffect(() => {
    setReadingHost({ tab: () => now.current.activeTab, patch: (p) => now.current.updateActiveTab(p) });
    return () => setReadingHost(null);
  }, []);
  const over = listIsOver(activeTab);
  React.useLayoutEffect(() => { if (over) now.current.updateActiveTab({ listId: null, listAt: null }); }, [over]);
  // Another tab, or this one renewed? A tab's object is new on every change to it, so a switch is told as use-scroll-memory.js
  // tells it: the shown object was already in the last array, or the one shown before still is.
  const last = React.useRef({ tab: activeTab, tabs, n: 0 });
  if (last.current.tab !== activeTab) {
    const l = last.current; const other = l.tabs.includes(activeTab) || tabs.includes(l.tab);
    last.current = { tab: activeTab, tabs, n: l.n + (other ? 1 : 0) };
  } else last.current.tabs = tabs;
  return { ...readingOf(activeTab), under: placesUnder(activeTab), epoch: activeTabIdx + ':' + last.current.n, reads: readsHere(activeTab) };
}
