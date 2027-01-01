/* Read / Listen / Yours at the foot. Which one lights, and whether the bar shows, is utils/app-sections.js's.
   body.tabbar-on lifts the bottom dock above it (app.css BOTTOM DOCK: --dock-tabbar); at 1024 px and wider it is a rail
   at the left.
   body.nav-tabbed marks every screen that has the bar, whether it is up or not, so the keyboard never reshapes the top
   bar (app.css ONE TOP-BAR RULE). */

import { useStoreVersion } from '../../hooks/use-store-version.js';
import { TABS, TAB_LABELS, TAB_ROOTS, sectionOf, barShown, tabTap, litTab } from '../../utils/app-sections.js';
import { navHandoff } from '../../utils/nav-handoff.js';
import { UiIcon } from './UiIcon.jsx';

/** A class on <html>, kept live. @param {string} name @returns {boolean} */
function useRootClass(name) {
  return React.useSyncExternalStore(
    React.useCallback((/** @type {() => void} */ cb) => {
      if (typeof MutationObserver === 'undefined') return () => {};
      const mo = new MutationObserver(cb);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      return () => mo.disconnect();
    }, []),
    () => document.documentElement.classList.contains(name),
  );
}

/** Scroll the page's scroller to the top (the lit tab, tapped again on its root). */
function scrollPageTop() {
  const el = typeof __scrollEl !== 'undefined' ? /** @type {any} */ (__scrollEl) : null;
  if (!el || typeof el.scrollTo !== 'function') return;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
}

/**
 * The bar with `lit` on and nothing else, for a tab's picture (TabStage.jsx).
 * @param {{ lit: string | null, onTab?: (tab: 'read' | 'listen' | 'library') => void }} props
 */
export function TabBarView({ lit, onTab = () => {} }) {
  return (
    <nav className="tabbar" aria-label="Sections">
      {TABS.map((tab) => (
        <button key={tab} type="button" className={'tabbar-tab' + (tab === lit ? ' is-on' : '')} aria-current={tab === lit ? 'page' : undefined}
          onClick={() => onTab(tab)}>
          {/* the lit icon is solid (UiIcon PLACE_ICONS); a page and a pen for Yours, as the ribbon means only "bookmark" */}
          <UiIcon name={tab === lit ? tab + '-on' : tab} />
          <span className="tabbar-label">{TAB_LABELS[tab]}</span>
        </button>
      ))}
    </nav>
  );
}

/**
 * @param {{ screen: string, onOpen: (tab: 'read' | 'listen' | 'library', root: string) => void }} props
 */
export function TabBar({ screen, onOpen }) {
  const about = typeof AboutSeenFlagStore !== 'undefined' ? AboutSeenFlagStore : null;
  useStoreVersion(about);
  const keyboardUp = useRootClass('kb-up');
  const firstRunAbout = screen === 'about' && !!about && typeof about.is === 'function' && !about.is();
  const shown = barShown({ screen, firstRunAbout, keyboardUp });
  const tabbed = sectionOf(screen).bar;
  // Search, Settings and About keep the tab you came from lit.
  const lastTab = React.useRef(/** @type {any} */ (null));
  const lit = litTab(screen, lastTab.current);
  React.useEffect(() => { if (lit) lastTab.current = lit; }, [lit]);

  React.useLayoutEffect(() => {
    document.body.classList.toggle('tabbar-on', shown);
    return () => { document.body.classList.remove('tabbar-on'); };
  }, [shown]);
  React.useLayoutEffect(() => {
    document.body.classList.toggle('nav-tabbed', tabbed);
    return () => { document.body.classList.remove('nav-tabbed'); };
  }, [tabbed]);

  if (!shown) return null;
  return <TabBarView lit={lit} onTab={(tab) => { if (tabTap(tab, screen) === 'top') return scrollPageTop(); if (tab === 'read') navHandoff.set('openAtTop', 'home'); onOpen(tab, TAB_ROOTS[tab]); }} />;
}
