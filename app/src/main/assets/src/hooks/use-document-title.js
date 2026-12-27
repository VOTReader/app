/* ═══════════════════════════════════════════════════════════════════════
   useDocumentTitle — keep the tab/window title in sync with the screen (W4.6)
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-b.js.

   The app is a single-URL SPA, so document.title was always just "VOTReader"
   — unhelpful for browser tabs, history, and PWA window identification on
   desktop. This derives a per-screen title from describeTab (the canonical
   screen→label function reused from the tab cards / history), giving e.g.
   "Genesis 1 — VOTReader", "The Wide Path — VOTReader". Home and any
   screen describeTab doesn't label fall back to the bare app name.

   describeTab is a cross-bundle global (set by bundle-d); it's available by
   the time App() runs. It reads lazy corpus globals, so the call is guarded.

   PARAMS: activeTab — the active tab's state object (App()'s tabState.activeTab).
   RETURNS: nothing.
   ═══════════════════════════════════════════════════════════════════════ */

const APP_NAME = 'VOTReader';

/**
 * @param {{ activeTab: any }} args
 * @returns {void}
 */
export function useDocumentTitle({ activeTab }) {
  let title = APP_NAME;
  try {
    const d = describeTab(activeTab || { screen: 'home' });
    // Prefer the live label; if its corpus isn't loaded yet (resolved:false),
    // fall back to the label remembered on the tab (useTabTitleMemo) so the
    // window title doesn't flash a generic "Reading" on a cold boot.
    // [7] a user-set custom tab name outranks the automatic label.
    const own = activeTab && activeTab.customTitle;
    const at = d && !d.resolved && activeTab && activeTab.title ? activeTab : d;
    let label = own || (at && at.title);
    // A preface says whose it is ("The Blessed: Introduction").
    if (!own && at && at.subtitle && /^(Preface|Introduction)$/.test(label)) label = at.subtitle + ': ' + label;
    // describeTab's Read (default) label → just the app name; otherwise prefix it.
    if (label && label !== 'Read') title = `${label} — ${APP_NAME}`;
  } catch (_e) { /* describeTab reads lazy corpus globals; fall back to app name */ }

  // Effect keyed on the resolved string, so it only writes when the title
  // actually changes (not on every render), and after a Back that moved no page (it closed a sheet): the browser stands on
  // the entry of the page before then, and shows that one's name. The same words again it would not take.
  React.useEffect(() => {
    let timer = 0;
    const again = () => { timer = setTimeout(() => { document.title = ''; document.title = title; }, 100); };
    document.title = title;
    window.addEventListener('popstate', again);
    return () => { clearTimeout(timer); window.removeEventListener('popstate', again); };
  }, [title]);
}
