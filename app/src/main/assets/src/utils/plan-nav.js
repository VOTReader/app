/* ═══════════════════════════════════════════════════════════════════════
   plan-nav — where the reader is inside Reading plans
   ═══════════════════════════════════════════════════════════════════════
   Reading plans is one app screen ('reading-plans') holding a small stack of
   pages. The stack is the tab's (its `plansAt`), so whatever takes the page
   away gives it back: a reading and Back, Settings and Back, another tab, an
   update's reload, Chrome dropping the page while the phone is locked. Until
   12-22 it was this file's alone, and all but the first of those ended on the
   list of plans. This file holds the pages of the tab on screen and writes
   every change to it.

   The bottom page is 'home', the list of plans, always (Corbin 12-27: the
   door led to three different pages, by how many plans were running). An entry
   from outside (Yours, the More menu, Search) starts there, unless a caller
   set the stack on purpose (openPlanNav: Home's plan row, a reading's Open the
   plan, a link's plan). The tab drops its copy as soon as no way back leads
   here any more (plansLeft, asked by hooks/use-page-turns.js), so the next
   entry starts at the bottom again. A new plan he was putting together then
   is kept (plansAfter), and New goes on with it: a tap on a bottom tab, to
   put a song on, threw away every chapter he had chosen. So is what he was
   changing in a plan, under its Change.

   Each page keeps its own place while it is in the stack: how far down it
   was, and what stood open on it. A page opened anew starts at its top
   (audit A10, 12-22: one place for all of them opened a plan's page with its
   title cut off), Where you are at the reading chosen on it. A plan being put
   together comes back too (keepDraft).
   Bundle-d only.
   ═══════════════════════════════════════════════════════════════════════ */
import { readingHost, tabNow } from './reading-list.js';
import { FRESH, leadsBackTo } from './tab-view.js';

/**
 * @typedef {{ v: 'home' | 'list' } | { v: 'plan' | 'days', id: string } | { v: 'change' | 'what' | 'place' | 'pace' | 'week' | 'breaks', id: string }
 *   | { v: 'add', id: string, shelf?: string, work?: string }} PlanView
 *   days: every day of a plan; change: its settings, and under it what it reads, where the reader is, the pace, the week and the breaks; add: what
 *   there is to read, a shelf of it, a work's pages. The settings of a plan not started yet are of the id 'new'
 */
/** The pages a build before 12-28 left in a tab, as they are now. @type {Record<string, (x: any) => any>} */
const OLD_PAGES = { start: () => ({ v: 'add', id: 'new' }), choose: () => ({ v: 'add', id: 'new' }), begin: () => ({ v: 'add', id: 'new' }), contents: (x) => ({ v: 'what', id: x.id }) };

/** @type {PlanView[]} */
let _stack = [{ v: 'home' }];
/** What each page of the stack keeps, bottom first: how far down he was, and by which row (scroll-place.js), for the text can have another size by then.
 *  @typedef {{ key: string, top: number, by?: any, open: Record<string, any> }} Kept @type {Kept[]} */
let _kept = [];
/** A plan being put together, not started yet. @type {any} */
let _draft = null;
/** What he was putting together, and what he was changing, when he left for good: the draft of a new plan and of one he has. @type {any[]} */
let _left = [];
/** The tab these pages are of. */
let _tab = '';
let _version = 0;
/** Which visit these pages are of: every opening from outside is a new one. */
let _visit = 0;
/** The screen's key, so one already on screen takes the pages and the plan it was opened with. It is the tab's own word: the
 *  tab hears of an opening a render or two later, and a key ahead of it mounted the screen on the pages from before. */
export const planNavOpens = () => { const t = tabNow(); return Number(t && t.plansAt && t.plansAt.visit) || 0; };
const _subs = new Set();
/** @param {PlanView[]} next @param {number} [same] how many pages from the bottom stay the pages they were */
const _set = (next, same = 0) => { _stack = next; _kept = _kept.slice(0, same); _version++; _save(); for (const f of _subs) f(); };

const _idOf = (/** @type {any} */ t) => (t && t.id) || '';
/** @type {ReturnType<typeof setTimeout> | 0} */
let _soon = 0;
const _pages = () => ({ stack: _stack, kept: _kept, draft: _draft, visit: _visit, ...(_left.length ? { left: _left } : null) });
/** Write the pages to their tab. */
function _save() {
  if (_soon) clearTimeout(_soon);
  _soon = 0;
  const h = readingHost(), plansAt = JSON.parse(JSON.stringify(_pages())), id = _tab;
  if (h) h.patch((/** @type {any} */ t) => ((t.id || '') === id ? { plansAt } : {}));
}
/** Once the finger rests: a scroll is many small changes. */
const _saveSoon = () => { if (_soon) clearTimeout(_soon); _soon = setTimeout(_save, 300); };

const PAGES = new Set(['home', 'list', 'plan', 'days', 'change', 'what', 'place', 'pace', 'week', 'breaks', 'add']);
/** The pages a tab has kept, or null: what it holds may be another build's. @param {any} tab @returns {{ stack: PlanView[], kept: Kept[], draft: any, visit: number } | null} */
function _of(tab) {
  const at = tab && tab.plansAt;
  if (!at || !Array.isArray(at.stack) || !at.stack.length) return null;
  const stack = at.stack.map((/** @type {any} */ x) => (x && OLD_PAGES[x.v] ? OLD_PAGES[x.v](x) : x))
    .filter((/** @type {any} */ x, /** @type {number} */ i, /** @type {any[]} */ all) => !i || JSON.stringify(x) !== JSON.stringify(all[i - 1]));   // two old pages, one page now
  if (!stack.every((/** @type {any} */ x) => x && PAGES.has(x.v))) return null;
  const kept = (Array.isArray(at.kept) ? at.kept : []).map((/** @type {any} */ k) => ({ key: String((k && k.key) || ''), top: Number(k && k.top) || 0, ...(k && k.by && { by: k.by }), open: { ...(k && k.open) } }));
  return { stack, kept, draft: at.draft || null, visit: Number(at.visit) || 0 };
}
/** The page a view stands for: the bottom one is the list. @param {any} view @returns {any} */
export const planPageOf = (view) => (view.v === 'home' ? { v: 'list' } : view);
/** Has the reader left Reading plans for good: does no Back of this tab lead there any more? Opened from a screen a visit
 *  starts from it begins at the bottom, whatever led there before. @param {any} tab */
export function plansLeft(tab) {
  if (!tab || !tab.plansAt || !tab.plansAt.stack || tab.screen === 'reading-plans') return false;
  return FRESH.has(tab.screen) || !leadsBackTo(tab, 'reading-plans');
}

const _isNew = (/** @type {any} */ d) => d.id === 'new';
const _leftOf = (/** @type {any} */ tab) => [(tab && tab.plansAt && tab.plansAt.left) || []].flat();   // one alone: an older build's
/** What the tab keeps of them then: a plan whose settings stood open, with anything chosen or set. @param {any} tab */
export function plansAfter(tab) {
  const { stack, draft: d } = tab.plansAt || {};
  const his = d && (stack || []).some((/** @type {any} */ x) => x && x.id === d.id) && (JSON.stringify(d.set) !== d.was || (d.picks || []).length);
  const left = his ? [..._leftOf(tab).filter((x) => _isNew(x) !== _isNew(d)), d] : _leftOf(tab);
  return left.length ? { left } : null;
}
/** That draft, or null: the caller puts it on the page. @param {string} id the plan's, or 'new' */
export function takeLeft(id) { const d = _left.find((x) => x.id === id) || null; _left = _left.filter((x) => x !== d); return d; }

/** The pages, bottom first. @returns {PlanView[]} */
export const planNavStack = () => _stack;

/** Open Reading plans at these pages, here or on its next mount; with settings to be saved, a link's plan's (utils/plan-link.js), those are on the page. @param {PlanView[]} views @param {any} [draft] */
export function openPlanNav(views, draft = null) { _tab = _idOf(tabNow()); _left = _leftOf(tabNow()); _draft = draft; _visit++; _set(views.length ? views.slice() : [{ v: 'home' }]); }
/** The tab's pages as they are now, or null: a plan a link brings comes over them, and Back puts them back (putPlanNav). */
export function planNavNow() {
  const t = tabNow();
  if (!t || !t.plansAt) return null;
  return JSON.parse(JSON.stringify(_tab === _idOf(t) && t.plansAt.stack ? _pages() : t.plansAt));
}
/** The pages held here are a tab's. @param {any} tab */
function _hold(tab) {
  const at = _of(tab);
  _stack = at ? at.stack : [{ v: 'home' }]; _kept = at ? at.kept : []; _draft = at ? at.draft : null; _visit = at ? at.visit : 0; _left = _leftOf(tab);
  _version++;
}
/** @param {any} plansAt what planNavNow gave */
export function putPlanNav(plansAt) {
  if (_soon) clearTimeout(_soon);   // the link's page has nothing more to note
  _soon = 0;
  const h = readingHost();
  if (h) h.patch(() => ({ plansAt }));
  _hold({ plansAt });   // or the next link takes this one's pages for his own
}
/** The reader is leaving to read and comes back. */
export const keepPlanNav = () => _save();
/** Will the next mount find the tab's pages again? */
export const planNavKept = () => !!_of(tabNow());
/** The screen mounts: at the pages its tab kept, or, an entry from outside, at the bottom one. */
export function planNavMounted() {
  const t = tabNow();
  _tab = _idOf(t);
  _hold(t);
}
/** The screen goes: what was still to be noted is. */
export function planNavGone() { if (_soon) _save(); }
/** The plan being put together, as it was left, or null. */
export const keptDraft = () => _draft;
/** @param {any} draft */
export function keepDraft(draft) { _draft = draft; _saveSoon(); }
/** What the page on top keeps; a page that is not the one it was starts afresh. @param {string} [key] which page it is (PlansScreen) @returns {Kept} */
export function keptHere(key) {
  const i = _stack.length - 1, was = _kept[i];
  if (was && (key === undefined || was.key === key)) return was;
  return (_kept[i] = { key: key || '', top: 0, open: {} });
}
/** The page on top was scrolled. @param {Kept} page @param {number} top @param {any} [by] captureAnchor's */
export function keepTop(page, top, by) { page.top = top; page.by = by; _saveSoon(); }
/** State of a page that is still so when the reader comes back to it: a list that stood open. @template T @param {string} name @param {T} first @returns {[T, (v: T | ((was: T) => T)) => void]} */
export function useKept(name, first) {
  const [at] = React.useState(() => keptHere());
  const [v, set] = React.useState(/** @type {T} */ (name in at.open ? at.open[name] : first));
  return [v, (next) => { const to = typeof next === 'function' ? /** @type {any} */ (next)(name in at.open ? at.open[name] : first) : next; at.open[name] = to; _saveSoon(); set(to); }];
}
/** @param {PlanView} view */
export function pushPlanView(view) { _set([..._stack, view], _stack.length); }
/** Go to these pages; the ones from the bottom that stay keep their places. @param {PlanView[]} views */
export function goPlanViews(views) {
  let same = 0;
  while (same < views.length && same < _stack.length && JSON.stringify(views[same]) === JSON.stringify(_stack[same])) same++;
  _set(views, same);
}
/** Replace everything (a plan just started: Back from its page leaves Reading plans). @param {PlanView[]} views */
export function resetPlanViews(views) { _set(views); }
/** Back one page, or `n` that are one page by now; false when nothing is under them (the screen's own Back then leaves Reading plans). */
export function popPlanView(n = 1) {
  if (_stack.length <= n) return false;
  _set(_stack.slice(0, -n), _stack.length - n);
  return true;
}

/** The stack, re-rendered on every change. */
export function usePlanNav() {
  React.useSyncExternalStore(React.useCallback((cb) => { _subs.add(cb); return () => { _subs.delete(cb); }; }, []), () => _version);
  return _stack;
}

/** Tests. */
export function _resetPlanNavForTests() { _draft = null; _left = []; _visit = 0; _set([{ v: 'home' }]); }
