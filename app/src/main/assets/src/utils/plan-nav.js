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

   The bottom page is 'home', which is whatever helps most: the one plan
   running, the list when there are more, the start page when there is none
   (ui/screens/PlansScreen.jsx). An entry from outside (Library, the More
   menu, Search) starts there, unless a caller set the stack on purpose
   (openPlanNav: Home's plan row, a reading's Open the plan). The tab drops its
   copy as soon as no way back leads here any more (plansLeft, asked by
   hooks/use-page-turns.js), so the next entry starts at the bottom again.

   Each page keeps its own place while it is in the stack: how far down it
   was, and what stood open on it. A page opened anew starts at its top
   (audit A10, 12-22: one place for all of them opened a plan's page with its
   title cut off). A plan being put together comes back too (keepDraft).
   Bundle-d only.
   ═══════════════════════════════════════════════════════════════════════ */
import { readingHost } from './reading-list.js';
import { FRESH, leadsBackTo } from './tab-view.js';

/**
 * @typedef {{ v: 'home' } | { v: 'list' } | { v: 'start' } | { v: 'choose' } | { v: 'plan', id: string } | { v: 'change', id: string } | { v: 'contents', id: string }} PlanView
 *   choose: the start page's own picks; contents: what a running plan reads
 */

/** @type {PlanView[]} */
let _stack = [{ v: 'home' }];
/** What each page of the stack keeps, bottom first. @typedef {{ key: string, top: number, open: Record<string, any> }} Kept @type {Kept[]} */
let _kept = [];
/** A plan being put together, not started yet. @type {any} */
let _draft = null;
/** The tab these pages are of. */
let _tab = '';
let _version = 0;
/** Which visit these pages are of: every opening from outside is a new one. */
let _visit = 0;
/** The screen's key, so one already on screen takes the pages and the plan it was opened with. It is the tab's own word: the
 *  tab hears of an opening a render or two later, and a key ahead of it mounted the screen on the pages from before. */
export const planNavOpens = () => { const t = _tabNow(); return Number(t && t.plansAt && t.plansAt.visit) || 0; };
const _subs = new Set();
/** @param {PlanView[]} next @param {number} [same] how many pages from the bottom stay the pages they were */
const _set = (next, same = 0) => { _stack = next; _kept = _kept.slice(0, same); _version++; _save(); for (const f of _subs) f(); };

const _idOf = (/** @type {any} */ t) => (t && t.id) || '';
const _tabNow = () => { const h = readingHost(); return h ? h.tab() : null; };
/** @type {ReturnType<typeof setTimeout> | 0} */
let _soon = 0;
const _pages = () => ({ stack: _stack, kept: _kept, draft: _draft, visit: _visit });
/** Write the pages to their tab. */
function _save() {
  if (_soon) clearTimeout(_soon);
  _soon = 0;
  const h = readingHost(), plansAt = JSON.parse(JSON.stringify(_pages())), id = _tab;
  if (h) h.patch((/** @type {any} */ t) => ((t.id || '') === id ? { plansAt } : {}));
}
/** Once the finger rests: a scroll is many small changes. */
const _saveSoon = () => { if (_soon) clearTimeout(_soon); _soon = setTimeout(_save, 300); };

const PAGES = new Set(['home', 'list', 'start', 'choose', 'plan', 'change', 'contents']);
/** The pages a tab has kept, or null: what it holds may be another build's. @param {any} tab @returns {{ stack: PlanView[], kept: Kept[], draft: any, visit: number } | null} */
function _of(tab) {
  const at = tab && tab.plansAt;
  if (!at || !Array.isArray(at.stack) || !at.stack.length || !at.stack.every((/** @type {any} */ x) => x && PAGES.has(x.v))) return null;
  const kept = (Array.isArray(at.kept) ? at.kept : []).map((/** @type {any} */ k) => ({ key: String((k && k.key) || ''), top: Number(k && k.top) || 0, open: { ...(k && k.open) } }));
  return { stack: at.stack.slice(), kept, draft: at.draft || null, visit: Number(at.visit) || 0 };
}
/** The page a view stands for: the bottom one is whatever helps most (the header). @param {any} view @param {{ id: string }[]} running @returns {any} */
export const planPageOf = (view, running) => (view.v !== 'home' ? view : running.length === 1 ? { v: 'plan', id: running[0].id } : { v: running.length ? 'list' : 'start' });
/** Has the reader left Reading plans for good: does no Back of this tab lead there any more? Opened from a screen a visit
 *  starts from it begins at the bottom, whatever led there before. @param {any} tab */
export function plansLeft(tab) {
  if (!tab || !tab.plansAt || tab.screen === 'reading-plans') return false;
  return FRESH.has(tab.screen) || !leadsBackTo(tab, 'reading-plans');
}

/** The pages, bottom first. @returns {PlanView[]} */
export const planNavStack = () => _stack;

/** Open Reading plans at these pages, here or on its next mount; with a plan to be started, a link's (utils/plan-link.js), that one is chosen. @param {PlanView[]} views @param {any} [draft] */
export function openPlanNav(views, draft = null) { _tab = _idOf(_tabNow()); _draft = draft && { draft }; _visit++; _set(views.length ? views.slice() : [{ v: 'home' }]); }
/** The tab's pages as they are now, or null: a plan a link brings comes over them, and Back puts them back (putPlanNav). */
export function planNavNow() {
  const t = _tabNow();
  if (!t || !t.plansAt) return null;
  return JSON.parse(JSON.stringify(_tab === _idOf(t) ? _pages() : t.plansAt));
}
/** The pages held here are a tab's. @param {any} tab */
function _hold(tab) {
  const at = _of(tab);
  _stack = at ? at.stack : [{ v: 'home' }]; _kept = at ? at.kept : []; _draft = at ? at.draft : null; _visit = at ? at.visit : 0;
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
/**
 * The reader is leaving to read and comes back. The bottom page is whatever helps
 * most, and with the plan's last reading that is another page: so the plan he reads from is named, and he comes back to
 * it finished, not to the start of another. Nothing on screen changes now. @param {string} [id] the plan read from
 */
export function keepPlanNav(id) {
  const i = _stack.length - 1;
  if (id && _stack[i].v === 'home') {
    _stack = [..._stack, { v: 'plan', id }];
    if (_kept[i]) _kept[i + 1] = _kept[i];
  }
  _save();
}
/** Will the next mount find the tab's pages again? */
export const planNavKept = () => !!_of(_tabNow());
/** The screen mounts: at the pages its tab kept, or, an entry from outside, at the bottom one. */
export function planNavMounted() {
  const t = _tabNow();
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
/** The page on top was scrolled. @param {Kept} page @param {number} top */
export function keepTop(page, top) { page.top = top; _saveSoon(); }
/** State of a page that is still so when the reader comes back to it: a list that stood open. @template T @param {string} name @param {T} first @returns {[T, (v: T | ((was: T) => T)) => void]} */
export function useKept(name, first) {
  const [at] = React.useState(() => keptHere());
  const [v, set] = React.useState(/** @type {T} */ (name in at.open ? at.open[name] : first));
  return [v, (next) => { const to = typeof next === 'function' ? /** @type {any} */ (next)(name in at.open ? at.open[name] : first) : next; at.open[name] = to; _saveSoon(); set(to); }];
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
export function _resetPlanNavForTests() { _draft = null; _visit = 0; _set([{ v: 'home' }]); }
