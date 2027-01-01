/* How a bar button's menu behaves (MoreMenu.jsx, GearMenu.jsx): in the modal registry while open, so Back and Escape
   close it and never leave the screen; a press outside or Tab closes it; arrows, Home and End move; the focus goes to
   the first item, and back to the button. */

import { usePressOutside } from '../../hooks/use-press-outside.js';
import { useUnderButton } from './near.js';

const ITEM_SELECTOR = '[role="menuitem"], [role="menuitemradio"]';

/**
 * Draw the menu while `place` isn't null: it is its inline style (near.js). `close(true)` gives the button the focus;
 * `go(fn)`, for an item that leaves the screen, closes first, as the next screen owns the focus.
 * @param {string} id its name in the modal registry
 */
export function useBarMenu(id) {
  const [open, setOpen] = React.useState(false);
  const btnRef = React.useRef(/** @type {HTMLButtonElement|null} */ (null));
  const menuRef = React.useRef(/** @type {HTMLDivElement|null} */ (null));
  const under = useUnderButton(btnRef, open);
  const place = open ? under : null;

  const close = React.useCallback((/** @type {boolean} */ refocus) => {
    setOpen(false);
    if (refocus && btnRef.current) btnRef.current.focus();
  }, []);

  // The free global, never an import: bundle-b's registry is the one the app's Back reads. A screen's unit test may
  // run without it; the app always has it, so the call is stable either way.
  const useRegistry = typeof useModalRegistry === 'function' ? useModalRegistry : () => {};
  useRegistry({ id, dismiss: () => close(true), active: open });

  // The menu mounts one commit after `open` (it waits for the button's position), so the focus waits for that too.
  const placed = place != null;
  React.useEffect(() => {
    if (!placed) return;
    const first = menuRef.current && menuRef.current.querySelector(ITEM_SELECTOR);
    if (first) /** @type {HTMLElement} */ (first).focus();
  }, [placed]);

  usePressOutside(open, [menuRef, btnRef], () => close(false));

  const onKeyDown = (/** @type {any} */ e) => {
    // A step button at its limit is aria-disabled, not disabled: it keeps the focus that just pressed it, so it stays
    // a stop (as menu items that are unavailable do).
    const items = menuRef.current
      ? /** @type {HTMLElement[]} */ ([...menuRef.current.querySelectorAll(ITEM_SELECTOR)])
          .filter((el) => !(/** @type {HTMLButtonElement} */ (el)).disabled)
      : [];
    if (!items.length) return;
    const at = items.indexOf(/** @type {HTMLElement} */ (document.activeElement));
    let to = -1;
    if (e.key === 'ArrowDown') to = at < 0 ? 0 : (at + 1) % items.length;
    else if (e.key === 'ArrowUp') to = at < 0 ? items.length - 1 : (at - 1 + items.length) % items.length;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = items.length - 1;
    else if (e.key === 'Tab') { close(false); return; }
    if (to >= 0) { e.preventDefault(); items[to].focus(); }
  };

  const go = (/** @type {() => void} */ fn) => () => { close(false); if (typeof fn === 'function') fn(); };

  return { open, setOpen, btnRef, menuRef, place, close, onKeyDown, go };
}
