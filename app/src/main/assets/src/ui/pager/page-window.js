/* page-window — which pages are in the DOM, and where on the strip each one stands. Pure: the pager keeps one of these in state.

   { epoch, open, count, at, nav, sent, pages: [{ id, key, slot, page }] }
     open   which strip this is: it changes when a new one starts; count: how often its slots were counted anew
     slot   a page's place on the strip, whole numbers left to right; it never changes while the page is mounted
     at     the slot being read, or slid to
     nav    the key of the page the app last said it shows; sent: keys the pager told it to go to and has not heard back
     id     the mounted page itself (React's key): the same id is the same DOM, whatever it is, neighbour or current
   The app's nav fields stay the truth for "which page is this". A turn moves `at` and tells the app; when the app shows a page
   the pager did not send it to (a link, Back, another tab), a new strip starts with that page alone. */

/** @typedef {import('../../utils/reading-list.js').Page} Page */
/** @typedef {{ id: string, key: string, slot: number, page: Page }} Mounted */
/** @typedef {{ epoch: string, open: string, count: number, at: number, nav: string, sent: string[], pages: Mounted[] }} Win */

let _n = 0;
/** A name for a page about to be mounted. */
export const newId = () => 'p' + (++_n);

/** A strip with one page on it. @param {Page} page @param {string} key @param {string} epoch @returns {Win} */
export function openWindow(page, key, epoch) { const id = newId(); return { epoch, open: id, count: 0, at: 0, nav: key, sent: [], pages: [{ id, key, slot: 0, page }] }; }

/** The app shows `key` now: the page it was sent to, or one it went to by itself. @param {Win} w @param {Page} page @param {string} key @param {string} epoch @returns {Win} */
export function follow(w, page, key, epoch) {
  const i = w.epoch === epoch ? w.sent.indexOf(key) : -1;
  return i < 0 ? openWindow(page, key, epoch) : { ...w, nav: key, sent: w.sent.slice(i + 1) };
}

/** @param {Win} w @param {number} slot @returns {Mounted | null} */
export function pageAt(w, slot) { return w.pages.find((p) => p.slot === slot) || null; }

/** Mount a page (at the end of the list: moving a node loses its scroll place), in place of another one waiting there. @param {Win} w @param {Mounted} m @returns {Win} */
export function mounted(w, m) {
  const was = pageAt(w, m.slot);
  return was && (was.key === m.key || was.slot === w.at) ? w : { ...w, pages: [...w.pages.filter((p) => p !== was), m] };
}

/** The strip heads for `slot`, and the app is told so. @param {Win} w @param {number} slot @param {string} key @returns {Win} */
export function turned(w, slot, key) { return { ...w, at: slot, sent: key === w.nav && !w.sent.length ? w.sent : [...w.sent, key] }; }

/** At rest: only the page being read and the two beside it stay. @param {Win} w @returns {Win} */
export function trimmed(w) { const keep = w.pages.filter((p) => Math.abs(p.slot - w.at) <= 1); return keep.length === w.pages.length ? w : { ...w, pages: keep }; }

/** Count the slots from the page being read again (a long run of turns walks the strip far out). @param {Win} w @returns {Win} */
export function recounted(w) { return w.at ? { ...w, at: 0, count: w.count + 1, pages: w.pages.map((p) => ({ ...p, slot: p.slot - w.at })) } : w; }
