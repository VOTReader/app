/* An open search comes back after an app update's reload (2026-12-22).
   A new build reloads the open page on its own (sw-register.js) and the app's restore puts the reader back in a letter
   or a chapter; Search was not among them. On the S22 the first open after a release reloaded 5.4 s in, while the
   reader typed, and came back on Home with the words gone. use-search.js keeps the search here as the reload starts
   and opens it again on the page that follows. sessionStorage: this tab's own, gone when it closes. No state here: the
   hook and the screen are in two bundles, each with its own copy of this file (tools/check-bundle-state.js). */
const KEY = 'vot:search-kept';
const BACK_KEY = 'vot:search-back';

/** @typedef {any[]} KeptSearch  the words, the origin, the scope, the context (use-search.js openRef) */

/** A store that refuses it throws to the event's caller, which goes on (sw-register.js): Home, as before. @param {KeptSearch} search */
export function keepSearch(search) {
  sessionStorage.setItem(KEY, JSON.stringify(search));
}

/** The search kept by the reload just made, once; null when there is none. @returns {KeptSearch | null} */
export function takeSearch() {
  try {
    const kept = JSON.parse(/** @type {any} */ (sessionStorage.getItem(KEY)));
    sessionStorage.removeItem(KEY);
    if (kept) sessionStorage.setItem(BACK_KEY, '1');
    return kept;
  } catch { return null; }
}

/** Whether Search opens as the one an update interrupted (its tab stays as it was); true once. */
export function searchCameBack() {
  try {
    const was = !!sessionStorage.getItem(BACK_KEY);
    sessionStorage.removeItem(BACK_KEY);
    return was;
  } catch { return false; }
}
