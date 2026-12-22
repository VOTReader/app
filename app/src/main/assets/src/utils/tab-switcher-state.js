/* tab-switcher-state - is the tab switcher open? (lane tabs, 2026-12-22; bundle-d only)
   It lived in App's own state, so every opening and closing drew the whole app again before anything could move
   (about 80 ms on a slowed phone). Now only the parts that ask are drawn: the switcher itself (TabSwitcher.jsx) and
   the keeper of focus (hooks/use-route-focus.js). */

let open = false;
/** @type {Set<() => void>} */ const subs = new Set();

export const tabsOpen = () => open;
/** @param {boolean} on */
export function setTabsOpen(on) {
  if (open === !!on) return;
  open = !!on;
  for (const f of [...subs]) f();
}
/** @param {() => void} f */
export function subscribeTabsOpen(f) { subs.add(f); return () => { subs.delete(f); }; }
export const useTabsOpen = () => React.useSyncExternalStore(subscribeTabsOpen, tabsOpen);
