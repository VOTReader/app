/* ═══════════════════════════════════════════════════════════════════════
   useRouteFocus: focus follows the reader from screen to screen (lw-check-12, lw-ui-10)
   ═══════════════════════════════════════════════════════════════════════
   Every screen change used to drop keyboard and screen-reader focus to <body>, and Back never gave it to the
   row that opened the page, so such a reader started from the top each time. Sheets already do it right
   (use-focus-trap.js); this does the same for screens, in ONE place: App's screen mount (app.jsx, the keyed
   RouteSlot), never per screen.

   - A page is the screen plus, where a screen draws pages of its own (Settings' group screens), the page it
     names through useRouteSubpage(), plus the reading it shows (its unit: the letter, the book and chapter, the
     study's chapter, the journal's page; routeUnit() below). Every Bible chapter is one screen id, so without the unit Genesis 1 >
     Search > a result in John 4 was taken for Back to Genesis 1 (hub review 12-03). A page turn (a swipe, Next
     letter, the audio moving on) is the same page moved in place: nothing is pushed, and this moves no focus. The
     reader itself gives the new page's heading the focus when the page left behind held it (ui/pager/ReaderPager.jsx).
     Another reading on the same screen, and another place of the page a link led to (`inPage`), is a page of its own:
     Back from it goes to the link; but what still has the focus there keeps it.
   - Open: focus goes to the new page's heading (its top bar's <h1>, given tabindex=-1), else its Back button.
   - Back: to the control that opened the page we left, found again by its name and place among controls of
     the same name, when it is still there; else the heading. "Back" is a return to the page just before
     this one on the tab's page stack, so the bar's Back, the phone's Back (use-android-back.js), the
     browser's Back (use-history-sync.js) and the "Back to ..." pill all land alike; a jump to a page
     further down (a Home tab from deep in) is a new open. navOrigin is one slot and stays as it is.
   - Invisible to a touch or mouse reader: focus({ preventScroll: true }) always, never an input (no keyboard
     pops up), nothing before the reader's first key or touch (boot; after an update's reload the place he was at, backFromUpdate below), and the ring is
     :focus-visible only (app.css), and only after a key: html.by-tap (onInput below). It writes no scrollTop: .screen-scroll keeps its five sanctioned writers
     (use-autoscroll.js, THE SCROLLTOP LEASE).
   - It never takes focus from an open sheet or dialog or from a field being typed in, nor while the tab
     switcher is open. (The pages of its cards are documents of their own: no query here finds them.)
   - A control that goes with its own press gives the focus to what stands in its place (onPress below).
   - Switching tabs moves nothing while focus still sits on something
     alive; only focus that fell to <body> goes to the new tab's heading. Swiping between chapters is not a
     page change here (the screen stays).
   ═══════════════════════════════════════════════════════════════════════ */


export const ROUTE_FOCUSABLE = 'a[href], button, summary, [role="button"], [role="link"], [role="tab"], [role="switch"], '
  + '[role="menuitem"], [role="option"], [role="radio"], [tabindex]:not([tabindex="-1"])';
import { sharedState } from '../utils/shared-state.js';
import { spotOf, pageHeading, focusHeading, focusPlace, isBackFromUpdate, isShown } from '../utils/focus-return.js';
import { useTabsOpen } from '../utils/tab-switcher-state.js';

const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
/** A sheet, a dialog or a popup menu over the page (Quick settings and the More menus are role="menu"). */
const DIALOG = '[role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"]';
/** A screen layout inside any of these is not the live page (a page beside it, a dialog's copy). */
const OFFSTAGE = '[inert], [aria-hidden="true"], ' + DIALOG;
const STACK_CAP = 40;
/** How long to wait for the opener (or a heading) to draw before settling for the heading, in ms. */
const DRAW_MS = 500;
/** How long a sheet or menu that still holds focus (closing as its row opens a screen) is waited for, in ms. */
const HOLD_MS = 1200;
/** After an update's reload: how long the page has to put the reader back where he was, and how long it is waited for, in ms. */
const BACK_MS = 700;
const BACK_CAP_MS = 8000;
/** When a press is looked back on: at once, and again for a row that goes once its record is stored, in ms. */
const PRESS_MS = [60, 250, 700];

/** A page key without its reading: the screen and its own page. @param {string | null} k */
const bareKey = (k) => String(k || '').split('#')[0];
/** The screen alone. @param {string | null} k */
const screenOf = (k) => bareKey(k).split('/')[0];

/* lw-check-fix-8 (review 12-03, MED 1): a screen opened afresh is not a return, wherever it sits on the stack.
   Search reopened from a result's bar (goSearch) found [home, search, chapter] and was taken for Back to the
   results: the box got no focus, so a keyboard reader's typing went nowhere. How a screen was opened decides, not
   the stack: the door that opens it says so here, and the next landing on that screen (within FRESH_MS) is a new
   open. Kept in sharedState: goSearch (bundle b) and the route focus may be separate bundled copies. */
const FRESH_MS = 2000;
const fresh = sharedState('use-route-focus', () => ({ screen: '', at: 0, moved: 0 }));
/** A page turn says so: whatever screen the next page is, it is the same page moved in place (a chapter turned to a letter). */
export function movedInPlace() { fresh.moved = Date.now(); }
/** The door that opens `screen` as a new page (not Back to it) says so first. @param {string} screen */
export function openRouteFresh(screen) { fresh.screen = screen || ''; fresh.at = Date.now(); }
/** Whether a door said so just now: `s` is being opened, not come back to (Back, another tab, a reload). @param {string} s */
export const isFresh = (s) => !!s && fresh.screen === s && Date.now() - fresh.at < FRESH_MS;

/**
 * The reading a screen shows, as part of its page (null for a screen that shows none). The tab keeps every
 * field as it was last set, so only the fields this screen reads count: a Search opened from a letter, then
 * Back to it, is the same page whatever chapter a result opened meanwhile.
 * @param {{ screen: string, isLetterScreen?: boolean, bookId?: string | null, chapterNum?: number | null,
 *   letterId?: string | null, studyId?: string | null, studyChapterId?: string | null, journalEntryId?: string | null, inPage?: number }} nav
 * @returns {string | null}
 */
export function routeUnit(nav) {
  const u = unitOf(nav);
  return nav.inPage ? u + '~' + nav.inPage : u;
}
/** @param {Parameters<typeof routeUnit>[0]} nav @returns {string | null} */
function unitOf(nav) {
  const s = nav.screen;
  const ch = nav.chapterNum == null ? '' : String(nav.chapterNum);
  if (s === 'bible-ch') return (nav.bookId || '') + ':' + ch;
  if (s === 'matthew-ch') return 'matthew:' + ch; // the Matthew Study Bible reads no bookId
  if (s === 'bible-study-chapter') return (nav.studyId || '') + ':' + (nav.studyChapterId || '');
  if (s === 'journal-viewer') return nav.journalEntryId || null;
  if (nav.isLetterScreen) return nav.letterId || null;
  return null;
}

/** @param {Element} el */
const nameOf = (el) => ((el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 160);
/** @param {Element} el */
const signature = (el) => el.tagName + '|' + (el.getAttribute('role') || '') + '|' + nameOf(el);
/** The reader's pages beside the one being read come and go: none of theirs is counted. @param {Element} el */
const isLive = (el) => !el.closest('[inert]');

/** Every screen's layout, and the pages drawn without it: the Garden and the Scripture Web (2026-12-22: both opened with
 *  the voice and the keyboard on nothing, the web's own keys dead until somebody tapped it). focus-return.js holds the same list. */
const PAGES = '.screen-layout, .garden-fullscreen, .sw-root, .sw-fallback';

/** The live screen's layout: the first page that is not drawn off stage. @param {Document} doc */
export function liveRouteRoot(doc) {
  const all = doc.querySelectorAll(PAGES);
  for (let i = 0; i < all.length; i++) if (!all[i].closest(OFFSTAGE)) return all[i];
  return null;
}

/** A focused control, told apart from others of its name by its place among them. Fields are never kept.
 * @param {Element | null} el @param {Element | null} root @returns {{ sig: string, n: number } | null} */
export function describeOpener(el, root) {
  if (!el || !root || el === root || !root.contains(el) || el.matches(EDITABLE)) return null;
  const sig = signature(el);
  const same = [...root.getElementsByTagName(el.tagName)].filter((e) => signature(e) === sig && isLive(e));
  const n = same.indexOf(el);
  return n < 0 ? null : { sig, n };
}

/** @param {{ sig: string, n: number } | null} desc @param {Element | null} root @returns {HTMLElement | null} */
export function findOpener(desc, root) {
  if (!desc || !root) return null;
  const tag = desc.sig.slice(0, desc.sig.indexOf('|'));
  const all = [...root.getElementsByTagName(tag)];
  const same = all.filter((e) => signature(e) === desc.sig && isLive(e));
  if (same[desc.n]) return /** @type {HTMLElement} */ (same[desc.n]);
  // A row's name can carry live meta that changed while the reader was away ("· 40% read"): take the control
  // of the same kind whose name shares the longest start with the old one, when that start is long and only one has it.
  const kind = desc.sig.slice(0, desc.sig.indexOf('|', tag.length + 1) + 1);
  const old = desc.sig.slice(kind.length);
  const need = Math.min(24, old.length);
  let best = null; let bestLen = 0; let tie = false;
  for (const e of all) {
    const sig = signature(e);
    if (!sig.startsWith(kind) || !isLive(e)) continue;
    const name = sig.slice(kind.length);
    let k = 0; while (k < name.length && k < old.length && name[k] === old[k]) k++;
    if (k > bestLen) { best = e; bestLen = k; tie = false; } else if (k === bestLen && k > 0) tie = true;
  }
  return /** @type {HTMLElement | null} */ (best && bestLen >= need && !tie ? best : null);
}

/** The page's heading (its top bar's named <h1>, else the first named <h1>), else its Back button. The Scripture Web is
 *  its own: it carries its name and its help, and its keys are its keys only while it has the focus itself.
 * @param {Element | null} root @returns {HTMLElement | null} */
export function routeHeading(root) {
  if (!root) return null;
  if (root.matches('.sw-root')) return /** @type {HTMLElement} */ (root);
  const nav = root.querySelector('.top-nav');
  for (const scope of [nav, root]) {
    if (!scope) continue;
    const h = scope.querySelector('h1');
    if (h && nameOf(h)) return /** @type {HTMLElement} */ (h);
  }
  return /** @type {HTMLElement | null} */ (root.querySelector('.bar-back, .top-nav [aria-label^="Back"]'));
}

/** The first verse or paragraph that begins on the glass of a page read part way (else the one that runs through it);
 *  null at a page's top, and on a page that is not a reading. @param {Element} root @returns {HTMLElement | null} */
export function placeOnGlass(root) {
  const col = [...root.querySelectorAll('.screen-scroll')].find((c) => !c.closest(OFFSTAGE) && c.querySelector('[data-hl-key]'));
  if (!col || col.scrollTop < 1) return null;
  const bar = root.querySelector('.top-nav');
  const top = Math.max(col.getBoundingClientRect().top, bar ? bar.getBoundingClientRect().bottom : 0);
  const seen = /** @type {HTMLElement[]} */ ([...col.querySelectorAll('[data-hl-key]')]).filter((el) => {
    const b = el.getBoundingClientRect();
    return b.height > 0 && b.bottom > top + 1 && b.top < window.innerHeight && isShown(el, col);
  });
  return seen.find((el) => el.getBoundingClientRect().top >= top - 1) || seen[0] || null;
}

/** Focus without moving anything: no scroll, and a heading takes focus only by script (tabindex -1).
 * @param {HTMLElement} el */
export function focusQuietly(el) {
  if (!el.matches(ROUTE_FOCUSABLE) && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  try { el.focus({ preventScroll: true }); } catch (_e) { /* best-effort */ }
}

/**
 * The manager behind the hook (plain object, testable without React).
 * @param {Document} doc
 */
export function createRouteFocus(doc) {
  const raf = (/** @type {() => void} */ cb) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : setTimeout(cb, 16));
  /** @type {Map<string, Array<{ key: string, opener: { sig: string, n: number } | null }>>} */
  const stacks = new Map();
  let screen = ''; let tab = ''; let overlay = false; /** @type {string | null} */ let sub = null; let unit = '';
  /** @type {string | null} */ let lastKey = null; let lastTab = '';
  /** What last had focus on the live page: { key, n, desc } (n: which focus it was; desc null: focus left the page for the bar, the player). */
  /** @type {{ key: string, n: number, desc: { sig: string, n: number } | null } | null} */ let lastFocus = null; let heard = 0;
  let interacted = false; let scheduled = false; let gen = 0; let attached = false; let pressed = 0;
  /** Where focus was as App named the change (its layout effect, before the new page's own effects run): a
   *  page that gives focus to a place of its own as it opens (an Answers entry at a section) moved it since. */
  /** @type {Element | null} */ let focusAtChange = null;
  /** The live page's layout as of the last settle. @type {Element | null} */ let pageRoot = null;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  const pageKey = () => screen + (sub ? '/' + sub : '') + (unit ? '#' + unit : '');

  /** @param {Event} e */
  const onFocusIn = (e) => {
    const t = /** @type {Element | null} */ (e.target instanceof Element ? e.target : null);
    if (!t || lastKey === null) return;
    if (t.closest(DIALOG)) return; // a sheet over the page: keep what opened it
    const root = liveRouteRoot(doc);
    const key = lastKey; const tb = lastTab;
    const rec = { key, n: ++heard, desc: root && root.contains(t) ? describeOpener(t, root) : null };
    if ((!pageRoot || root === pageRoot) && t.matches(ROUTE_FOCUSABLE)) { lastFocus = rec; return; }
    // A layout drawn since the last settle: a field the new page focused on open (Search) fires here before App
    // says the screen changed, and must not stand as the old page's opener. The same for a title: the reader keeps one
    // layout, and the sheet whose link opened the page gives the new one's the focus. A frame later it is known: no page
    // change came (the same screen drew its layout anew), or the control went with the old page (a focus and
    // its click in one frame, as a screen reader's double tap): either way it was this page's.
    raf(() => {
      if (lastKey !== key || lastTab !== tb || (lastFocus && lastFocus.n > rec.n)) return;
      const same = pageKey() === key && tab === tb;
      if (same) pageRoot = liveRouteRoot(doc);
      if (same || !t.isConnected) lastFocus = rec;
    });
  };
  /** Which came last, a tap or a key: after a tap no ring is drawn (html.by-tap, app.css). Safari 16 gives a tapped button no
   *  focus and takes what a script focuses next for the keyboard's, so every page opened by a tap stood with a gold frame round
   *  its title, and every sheet with one round its first row (12-23). Letters typed in a field say nothing of how he goes about,
   *  an on-screen keyboard has them too. A class on the root has the whole page styled again (32 to 127 ms on a slow phone), and
   *  the first touch is mostly the start of a scroll: a touch screen has it before its first page is drawn, so only a key changes it.
   *  @param {boolean} tap */
  const byTap = (tap) => { const on = doc.documentElement.classList; if (on.contains('by-tap') !== tap) on.toggle('by-tap', tap); };
  if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) byTap(true);
  /** @param {Event} e */
  const onInput = (e) => {
    interacted = true;
    if (e.type === 'pointerdown') byTap(true);
    else if (/** @type {KeyboardEvent} */ (e).key === 'Tab' || !(e.target instanceof Element && e.target.matches(EDITABLE))) byTap(false);
  };

  /** A press that takes its own control away ("Show all", the last check of a plan's day, a row put away) left a keyboard
   *  and a voice on nothing, at the top of everything (2026-12-22). What stands in its place has the focus then, or what the
   *  page itself gave it to; a sheet that opened has its own. Not after a mouse, whose reader sees where they are; on a phone a
   *  'mouse' is TalkBack's double tap (Chrome 159 on the S22, 12-23). @param {Event} e */
  const onPress = (e) => {
    interacted = true;
    const el = /** @type {HTMLElement | null} */ (doc.activeElement);
    if (!el || el === doc.body || el.matches(EDITABLE) || (/** @type {any} */ (e).pointerType === 'mouse' && !/Android/.test(navigator.userAgent)) || !el.contains(/** @type {Node} */ (e.target))) return;
    const spot = spotOf(el); const key = lastKey; const tb = lastTab; const my = ++pressed;
    PRESS_MS.forEach((ms) => setTimeout(() => {
      if (my !== pressed || !attached || !focusLost() || lastKey !== key || lastTab !== tb || pageKey() !== key || overlay) return;
      if (doc.querySelector('[aria-modal="true"]') || (spot && spot.focus())) return;
      focusHeading(pageHeading(doc));
    }, ms));
  };

  /** True while focus sits where it must not be taken from: a sheet, a dialog, a field. */
  const focusHeld = () => {
    const a = doc.activeElement;
    return !!(a && a !== doc.body && a.isConnected && (a.matches(EDITABLE) || a.closest(DIALOG)));
  };
  const focusLost = () => { const a = doc.activeElement; return !a || a === doc.body || !a.isConnected; };

  /** Give focus to the opener (when one is named and draws in time), else the heading. */
  const land = (/** @type {{ sig: string, n: number } | null} */ opener) => {
    const my = ++gen;
    const before = focusAtChange && focusAtChange.isConnected ? focusAtChange : doc.body;
    const until = now() + DRAW_MS;
    const holdUntil = now() + HOLD_MS;
    const attempt = () => {
      if (my !== gen || !attached) return;
      const cur = doc.activeElement;
      if (cur && cur !== doc.body && cur.isConnected) {
        if (cur.matches(EDITABLE)) return; // a field being typed in: never
        // A sheet or menu still holding focus: wait while it closes (Quick settings > Settings), never take it.
        if (cur.closest(DIALOG)) { if (now() < holdUntil) raf(attempt); return; }
        if (cur !== before) return; // the reader (or the page) moved it
      }
      const root = liveRouteRoot(doc);
      const found = opener ? findOpener(opener, root) : null;
      const last = now() >= until;
      // Its Back button stands in for a heading only once the page has had its time to draw: a plan's page names itself
      // in its body, a moment after its bar.
      const head = !opener || last ? routeHeading(root) : null;
      const target = found || (head && (last || head === root || head.tagName === 'H1') ? head : null);
      if (target) { focusQuietly(target); return; }
      if (!last) raf(attempt);
    };
    attempt();
  };

  /** An update reloads the page under the reader, and a screen reader was left on nothing: it said "0 percent" of the
   *  loading page and then no word more, though the page stood there again (TalkBack on the S22, 2026-12-23). It has the
   *  verse he was at, or the page's title, once the page has put him back; no ring, and never after his own first touch. */
  const backFromUpdate = () => {
    const until = now() + BACK_CAP_MS;
    const attempt = () => {
      if (!attached || interacted || overlay || !focusLost()) return;
      const root = liveRouteRoot(doc);
      const to = root && (placeOnGlass(root) || routeHeading(root));
      if (to) focusPlace(to, true); else if (now() < until) setTimeout(attempt, BACK_MS);
    };
    setTimeout(attempt, BACK_MS);
  };

  const settle = () => {
    scheduled = false;
    if (!attached) return;
    const key = pageKey();
    if (lastKey === null) {
      lastKey = key; lastTab = tab; pageRoot = liveRouteRoot(doc); stacks.set(tab, [{ key, opener: null }]);
      if (isBackFromUpdate()) backFromUpdate();
      return;
    }
    if (overlay) return; // the tab switcher owns focus; the change counts once it closes
    if (key === lastKey && tab === lastTab) return;
    const stack = stacks.get(tab) || [];
    const moved = Date.now() - fresh.moved < FRESH_MS; fresh.moved = 0;
    if (tab === lastTab && moved) {
      // The same page moved to another reading in place (a chapter turn): it keeps its place on the stack.
      const top = stack[stack.length - 1];
      if (top && top.key === lastKey) top.key = key;
      if (lastFocus && lastFocus.key === lastKey) lastFocus = { ...lastFocus, key };
      lastKey = key;
      return;
    }
    if (tab !== lastTab) {
      // A tab switch: the tab keeps its own stack; focus stays where it is unless it fell to <body>.
      if (!stack.length || stack[stack.length - 1].key !== key) stack.push({ key, opener: null });
      stacks.set(tab, stack.slice(-STACK_CAP));
      lastKey = key; lastTab = tab; pageRoot = liveRouteRoot(doc);
      if (interacted && focusLost() && !focusHeld()) land(null);
      return;
    }
    if (!stack.length || stack[stack.length - 1].key !== lastKey) stack.push({ key: lastKey, opener: null });
    const top = stack[stack.length - 1];
    top.opener = lastFocus && lastFocus.key === lastKey ? lastFocus.desc : null;
    // Back is a return to the page just before this one. The same screen further down is a new open: the first
    // run leaves a letter there, and Home > Volumes > that letter is not a Back to it.
    const opened = isFresh(bareKey(key));
    if (opened) fresh.screen = ''; // taken once
    // A screen's own pages may lie between (Library > Start a plan > the plan it started): left from any of them, the
    // page the screen was opened from is still the one just before it.
    let under = stack.length - 2;
    while (under > 0 && screenOf(stack[under].key) === screenOf(lastKey) && stack[under].key !== key) under--;
    const at = !opened && under >= 0 && stack[under].key === key ? under : -1;
    /** @type {{ sig: string, n: number } | null} */ let opener = null;
    if (at >= 0) { stack.length = at + 1; opener = stack[at].opener; } // a return: Back by any road
    else stack.push({ key, opener: null });
    stacks.set(tab, stack.length > STACK_CAP ? stack.slice(-STACK_CAP) : stack);
    pageRoot = liveRouteRoot(doc);
    // Another reading on the same screen: the bar and its buttons stayed, and the title has it where a sheet opened the page.
    const kept = bareKey(key) === bareKey(lastKey) && !focusLost() && (!opener || doc.activeElement === routeHeading(pageRoot));
    lastFocus = kept ? { key, n: heard, desc: describeOpener(doc.activeElement, pageRoot) } : null;
    lastKey = key;
    if (interacted && !kept) land(opener);
  };
  const schedule = () => { if (!scheduled) { scheduled = true; focusAtChange = doc.activeElement; raf(settle); } };

  return {
    /** Called by App on every commit. @param {string} s @param {string} t @param {boolean} o @param {string | null} [u] the reading shown */
    note(s, t, o, u) {
      const changed = s !== screen || t !== tab || o !== overlay || (u || '') !== unit;
      screen = s || ''; tab = t || ''; overlay = !!o; unit = u || '';
      if (changed || lastKey === null) schedule();
    },
    /** A screen's own page (Settings' group screen), or null for the screen itself. @param {string | null} p */
    setSub(p) { const v = p || null; if (v !== sub) { sub = v; schedule(); } },
    attach() {
      attached = true;
      doc.addEventListener('focusin', onFocusIn, true);
      doc.addEventListener('keydown', onInput, true);
      doc.addEventListener('pointerdown', onInput, true);
      doc.addEventListener('click', onPress, true); // a screen reader's double tap may come as a click alone
      schedule(); // the first page, should the frame have come before this
      return () => {
        attached = false; gen++; // a landing still waiting for its page stops here
        doc.removeEventListener('focusin', onFocusIn, true);
        doc.removeEventListener('keydown', onInput, true);
        doc.removeEventListener('pointerdown', onInput, true);
        doc.removeEventListener('click', onPress, true);
      };
    },
    /** Whether opening screen `s` now is a return to the page just before the live one (Back by any road).
     *  Asked by a screen as it first draws, before App names it. @param {string} s */
    isReturn(s) {
      if (isFresh(s)) return false; // opened by its door, not by Back (lw-check-fix-8)
      const st = stacks.get(tab) || [];
      let i = st.length && st[st.length - 1].key === lastKey ? st.length - 2 : st.length - 1;
      while (i > 0 && bareKey(st[i].key) !== s && screenOf(st[i].key) === screenOf(lastKey)) i--;   // readings gone through on the way
      return lastKey !== null && bareKey(lastKey) !== s && i >= 0 && bareKey(st[i].key) === s;
    },
    /** For tests: what the tab's page stack holds. @param {string} t */
    _stack(t) { return (stacks.get(t || '') || []).map((e) => e.key); },
  };
}

/** @typedef {ReturnType<typeof createRouteFocus>} RouteFocus */

/** The live screen's manager; null outside App's screen mount (a page drawn for a tab's card, tests). */
export const RouteFocusContext = React.createContext(/** @type {RouteFocus | null} */ (null));

/**
 * App's half: one manager, told the screen, the tab, whether the Tabs overview is open and the reading shown
 * (routeUnit) on every commit.
 * @param {{ screen: string, tab: string, overlayOpen?: boolean, unit?: string | null }} p
 * @returns {RouteFocus}
 */
export function useRouteFocus({ screen, tab, overlayOpen = false, unit = null }) {
  const ref = React.useRef(/** @type {RouteFocus | null} */ (null));
  if (!ref.current) ref.current = createRouteFocus(document);
  const mgr = ref.current;
  React.useEffect(() => mgr.attach(), [mgr]);
  React.useLayoutEffect(() => { mgr.note(screen, tab, overlayOpen, unit); });
  return mgr;
}

/**
 * App's screen mount (app.jsx, around the keyed RouteSlot and nothing else): the manager for the live screen.
 * It listens for the tab switcher itself, so App is not drawn again when that opens.
 * @param {{ screen: string, tab: string, unit?: string | null, children?: any }} p
 */
export function RouteFocusScope({ screen, tab, unit = null, children }) {
  const overlayOpen = useTabsOpen();
  const mgr = useRouteFocus({ screen, tab, overlayOpen, unit });
  return React.createElement(RouteFocusContext.Provider, { value: mgr }, children);
}

/**
 * Whether this screen opened as a return (Back to it), read once as it first draws; false outside App's live screen.
 * Search's box takes focus as it mounts, but not on a return, where the result the reader opened takes it back
 * (lw-check-6). @param {string} screen @returns {boolean}
 */
export function useRouteReturn(screen) {
  const mgr = React.useContext(RouteFocusContext);
  const ref = React.useRef(/** @type {boolean | null} */ (null));
  if (ref.current === null) ref.current = !!(mgr && mgr.isReturn(screen));
  return ref.current;
}

/**
 * A screen with pages of its own names the one showing (null: the screen itself), so opening one moves focus
 * to its heading and Back gives focus to the row that opened it. No-op outside App's live screen.
 * @param {string | null} page
 */
export function useRouteSubpage(page) {
  const mgr = React.useContext(RouteFocusContext);
  React.useLayoutEffect(() => {
    if (!mgr) return undefined;
    mgr.setSub(page);
    return () => mgr.setSub(null);
  }, [mgr, page]);
}
