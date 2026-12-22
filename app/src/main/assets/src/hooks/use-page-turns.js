/* use-page-turns — App's side of page turning: it hands the tab on screen to utils/reading-list.js, where every "which page is
   next" is answered, and ends a list once no way back to its page is left (reading on elsewhere, Home). A layout effect, so a
   list that is over never shows its bar over somebody else's page. Bundled in bundle-d. */
import { listIsOver, readingOf, setReadingHost } from '../utils/reading-list.js';

/**
 * @param {{ activeTab: any, updateActiveTab: (patchOrFn: any) => void }} args
 * @returns {ReturnType<typeof readingOf>} where the tab stands: its page, the list it is read in, the bar over it
 */
export function usePageTurns({ activeTab, updateActiveTab }) {
  const now = React.useRef({ activeTab, updateActiveTab });
  now.current = { activeTab, updateActiveTab };
  React.useLayoutEffect(() => {
    setReadingHost({ tab: () => now.current.activeTab, patch: (p) => now.current.updateActiveTab(p) });
    return () => setReadingHost(null);
  }, []);
  const over = listIsOver(activeTab);
  React.useLayoutEffect(() => { if (over) now.current.updateActiveTab({ listId: null, listAt: null }); }, [over]);
  return readingOf(activeTab);
}
