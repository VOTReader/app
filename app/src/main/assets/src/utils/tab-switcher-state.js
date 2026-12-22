/* tab-switcher-state - is the tab switcher open? (lane tabs, 2026-12-22)
   It lived in App's own state, so every opening and closing drew the whole app again before anything could move
   (about 80 ms on a slowed phone). Now only the parts that ask are drawn: the switcher itself (TabSwitcher.jsx) and
   the keeper of focus (hooks/use-route-focus.js). */

import { sharedState } from './shared-state.js';

/** Bundles b and d each carry a copy of this file (use-route-focus.js rides both): one state for the two. */
const st = sharedState('tab-switcher', () => ({ open: false, subs: /** @type {Set<() => void>} */ (new Set()) }));

export const tabsOpen = () => st.open;
/** @param {boolean} on */
export function setTabsOpen(on) {
  if (st.open === !!on) return;
  st.open = !!on;
  for (const f of [...st.subs]) f();
}
/** @param {() => void} f */
export function subscribeTabsOpen(f) { st.subs.add(f); return () => { st.subs.delete(f); }; }
export const useTabsOpen = () => React.useSyncExternalStore(subscribeTabsOpen, tabsOpen);
