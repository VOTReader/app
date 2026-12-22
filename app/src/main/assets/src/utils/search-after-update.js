/* An open search comes back after an app update's reload (2026-12-22).
   A new build reloads the open page on its own (sw-register.js) and the app's restore puts the reader back in a letter
   or a chapter; Search was not among them. On the S22 the first open after a release reloaded 5.4 s in, while the
   reader typed, and came back on Home with the words gone. use-search.js keeps the search here as the reload starts
   and opens it again on the page that follows. sessionStorage: this tab's own, gone when it closes. No state here: the
   hook and the screen are in two bundles, each with its own copy of this file (tools/check-bundle-state.js). */
const KEY = 'vot:search-after-update';
const BACK_KEY = 'vot:search-came-back';
/** An older record is no reload of this moment. */
const FRESH_MS = 60 * 1000;

/** @param {{ q: string, origin: any, scope: any, context: any }} search */
export function keepSearch(search) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ ...search, at: Date.now() })); } catch { /* no storage: Home, as before */ }
}

/** The search kept by the reload just made, once; null when there is none. @returns {{ q: string, origin: any, scope: any, context: any } | null} */
export function takeSearch() {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    const r = JSON.parse(raw);
    const age = Date.now() - Number(r && r.at);
    if (!r || typeof r.q !== 'string' || !(age >= 0 && age < FRESH_MS)) return null;
    sessionStorage.setItem(BACK_KEY, '1');
    return { q: r.q, origin: r.origin || null, scope: r.scope || null, context: r.context || null };
  } catch { return null; }
}

/** Whether Search opens as the one an update interrupted (its tab stays as it was); true once. */
export function searchCameBack() {
  try {
    const was = sessionStorage.getItem(BACK_KEY) === '1';
    if (was) sessionStorage.removeItem(BACK_KEY);
    return was;
  } catch { return false; }
}
