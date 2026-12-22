/* For tests of the reading views: a page as it stands on the reader's strip (page-context.js). `active={false}` is the page
   beside the one being read: all of it drawn, none of it acting. */
import { PageContext } from './page-context.js';

/** One of the two ways on. @param {string} title @param {string} [label] @param {() => void} [onClick] */
export const end = (title, label = 'Next', onClick = () => {}) => ({ label, title, place: null, onClick });

/** @param {{ active?: boolean, ends?: any, frame?: (parts: any) => void, children?: any }} props */
export function OnStrip({ active = true, ends = null, frame = () => {}, children }) {
  return <PageContext.Provider value={{ active, id: 'here', ends: { unit: 'page', prev: null, next: null, ...ends }, frame, bar: () => null }}>{children}</PageContext.Provider>;
}
