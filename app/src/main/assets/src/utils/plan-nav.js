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
   coming back from a reading (keepPlanNav). Bundle-d only.
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * @typedef {{ v: 'home' } | { v: 'list' } | { v: 'start' } | { v: 'choose' } | { v: 'plan', id: string } | { v: 'change', id: string } | { v: 'contents', id: string }} PlanView
 *   choose: the start page's own picks; contents: what a running plan reads
 */

/** @type {PlanView[]} */
let _stack = [{ v: 'home' }];
let _keep = false;
let _version = 0;
const _subs = new Set();
const _set = (/** @type {PlanView[]} */ next) => { _stack = next; _version++; for (const f of _subs) f(); };

/** The pages, bottom first. @returns {PlanView[]} */
export const planNavStack = () => _stack;

/** Open Reading plans at these pages on the next mount. @param {PlanView[]} views */
export function openPlanNav(views) { _keep = true; _set(views.length ? views.slice() : [{ v: 'home' }]); }
/** Keep the stack for the next mount (the reader is leaving to read and comes back). */
export function keepPlanNav() { _keep = true; }
/**
 * The screen the app shows now (screen-routes, every render): a kept stack is for a trip out to a reading and Back. Any
 * other screen means the trip ended another way, so the next entry starts at the bottom again.
 * @param {boolean} onTrip Reading plans itself, or a reading
 */
export function planNavOnScreen(onTrip) { if (!onTrip) _keep = false; }
/** The screen mounts: an entry from outside starts at the bottom. */
export function planNavMounted() {
  if (_keep) { _keep = false; return; }
  if (_stack.length !== 1 || _stack[0].v !== 'home') _set([{ v: 'home' }]);
}
/** @param {PlanView} view */
export function pushPlanView(view) { _set([..._stack, view]); }
/** Replace everything (a plan just started: Back from its page leaves Reading plans). @param {PlanView[]} views */
export function resetPlanViews(views) { _set(views); }
/** Back one page; false when there is none (the screen's own Back then leaves Reading plans). */
export function popPlanView() {
  if (_stack.length <= 1) return false;
  _set(_stack.slice(0, -1));
  return true;
}

/** The stack, re-rendered on every change. */
export function usePlanNav() {
  React.useSyncExternalStore(React.useCallback((cb) => { _subs.add(cb); return () => { _subs.delete(cb); }; }, []), () => _version);
  return _stack;
}

/** Tests. */
export function _resetPlanNavForTests() { _keep = false; _set([{ v: 'home' }]); }
