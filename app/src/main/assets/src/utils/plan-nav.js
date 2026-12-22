/* ═══════════════════════════════════════════════════════════════════════
   plan-nav — where the reader is inside Reading plans
   ═══════════════════════════════════════════════════════════════════════
   Reading plans is one app screen ('reading-plans') holding a small stack of
   pages. The stack lives here, outside React, so a reader who leaves a
   plan's page to read comes Back to that page.

   The bottom page is 'home', which is whatever helps most: the one plan
   running, the list when there are more, the start page when there is none
   (ui/screens/PlansScreen.jsx). An entry from outside (Library, the More
   menu, Search) starts there, unless a caller set the stack on purpose
   (openPlanNav: Home's plan row, a reading's Open the plan) or the reader is
   coming back from a reading (keepPlanNav).

   Each page keeps its own place while it is in the stack: how far down it
   was, and what stood open on it. A page opened anew starts at its top
   (audit A10, 12-22: one place for all of them opened a plan's page with its
   title cut off). Bundle-d only.
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * @typedef {{ v: 'home' } | { v: 'list' } | { v: 'start' } | { v: 'choose' } | { v: 'plan', id: string } | { v: 'change', id: string } | { v: 'contents', id: string }} PlanView
 *   choose: the start page's own picks; contents: what a running plan reads
 */

/** @type {PlanView[]} */
let _stack = [{ v: 'home' }];
/** What each page of the stack keeps, bottom first. @typedef {{ key: string, top: number, open: Record<string, any> }} Kept @type {Kept[]} */
let _kept = [];
let _keep = false;
let _version = 0;
const _subs = new Set();
/** @param {PlanView[]} next @param {number} [same] how many pages from the bottom stay the pages they were */
const _set = (next, same = 0) => { _stack = next; _kept = _kept.slice(0, same); _version++; for (const f of _subs) f(); };

/** The pages, bottom first. @returns {PlanView[]} */
export const planNavStack = () => _stack;

/** Open Reading plans at these pages on the next mount. @param {PlanView[]} views */
export function openPlanNav(views) { _keep = true; _set(views.length ? views.slice() : [{ v: 'home' }]); }
/**
 * Keep the stack for the next mount (the reader is leaving to read and comes back). The bottom page is whatever helps
 * most, and with the plan's last reading that is another page: so the plan he reads from is named, and he comes back to
 * it finished, not to the start of another. Nothing on screen changes now. @param {string} [id] the plan read from
 */
export function keepPlanNav(id) {
  _keep = true;
  const i = _stack.length - 1;
  if (!id || _stack[i].v !== 'home') return;
  _stack = [..._stack, { v: 'plan', id }];
  if (_kept[i]) _kept[i + 1] = _kept[i];
}
/** Will the next mount find these pages again? */
export const planNavKept = () => _keep;
/**
 * The screen the app shows now (screen-routes, every render): a kept stack is for a trip out to a reading and Back. Any
 * other screen means the trip ended another way, so the next entry starts at the bottom again.
 * @param {boolean} onTrip Reading plans itself, or a reading
 */
export function planNavOnScreen(onTrip) { if (!onTrip) _keep = false; }
/** The screen mounts: an entry from outside starts at the bottom. */
export function planNavMounted() {
  if (_keep) { _keep = false; return; }
  _set([{ v: 'home' }]);
}
/** What the page on top keeps; a page that is not the one it was starts afresh. @param {string} [key] which page it is (PlansScreen) @returns {Kept} */
export function keptHere(key) {
  const i = _stack.length - 1, was = _kept[i];
  if (was && (key === undefined || was.key === key)) return was;
  return (_kept[i] = { key: key || '', top: 0, open: {} });
}
/** State of a page that is still so when the reader comes back from a reading: a list that stood open. @template T @param {string} name @param {T} first @returns {[T, (v: T) => void]} */
export function useKept(name, first) {
  const [at] = React.useState(() => keptHere());
  const [v, set] = React.useState(/** @type {T} */ (name in at.open ? at.open[name] : first));
  return [v, (next) => { at.open[name] = next; set(next); }];
}
/** @param {PlanView} view */
export function pushPlanView(view) { _set([..._stack, view], _stack.length); }
/** Replace everything (a plan just started: Back from its page leaves Reading plans). @param {PlanView[]} views */
export function resetPlanViews(views) { _set(views); }
/** Back one page; false when there is none (the screen's own Back then leaves Reading plans). */
export function popPlanView() {
  if (_stack.length <= 1) return false;
  _set(_stack.slice(0, -1), _stack.length - 1);
  return true;
}

/** The stack, re-rendered on every change. */
export function usePlanNav() {
  React.useSyncExternalStore(React.useCallback((cb) => { _subs.add(cb); return () => { _subs.delete(cb); }; }, []), () => _version);
  return _stack;
}

/** Tests. */
export function _resetPlanNavForTests() { _keep = false; _set([{ v: 'home' }]); }
