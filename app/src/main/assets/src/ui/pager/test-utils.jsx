/* For tests of the reading views: a page as it stands on the reader's strip (page-context.js). `active={false}` is the page
   beside the one being read: all of it drawn, none of it acting. */
import { fireEvent } from '@testing-library/react';
import { PageContext } from './page-context.js';

/** One of the two ways on. @param {string} title @param {string} [label] @param {() => void} [onClick] */
export const end = (title, label = 'Next', onClick = () => {}) => ({ label, title, place: null, onClick });

/** A finger's tap as the browser tells it: on what, where and when (utils/tap-guard.js goes by all three).
 * @param {Element} el @param {number} clientX @param {number} clientY */
export function fingerTap(el, clientX, clientY) {
  document.elementFromPoint = () => el;
  const down = new MouseEvent('pointerdown', { clientX, clientY, bubbles: true });
  Object.defineProperty(down, 'timeStamp', { value: performance.now() });
  fireEvent(el, down);
  fireEvent.click(el, { clientX, clientY, detail: 1 });
}

/** @param {{ active?: boolean, ends?: any, frame?: (parts: any) => void, children?: any }} props */
export function OnStrip({ active = true, ends = null, frame = () => {}, children }) {
  return <PageContext.Provider value={{ active, id: 'here', ends: { unit: 'page', prev: null, next: null, ...ends }, frame, bar: () => null }}>{children}</PageContext.Provider>;
}
