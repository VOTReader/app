/* useRouteFocus: the focus of a keyboard or screen reader goes along from screen to screen, as use-focus-trap.js does
   it for sheets. In ONE place, App's screen mount (the keyed RouteSlot), never in a screen.

   - A page is the screen, a page of its own that it names (useRouteSubpage), and what it shows to read (routeUnit). A
   page turn is the same page: the reader gives the new heading the focus itself (ReaderPager.jsx). Another place of the
   page a link led to (`inPage`) is a page.
   - Open: to the new page's heading (<h1>, tabindex=-1), else its Back button. Continue and a row of History open a page
   where he left it: to the verse or paragraph there.
   - Back: to the control that opened the page left, found by its name and its place among those of the same name; else
   the heading. Back is a return to the page just before this one on the tab's stack, by whatever road; a jump further
   down is an open.
   - Nobody else sees it: focus({ preventScroll: true }), never an input, nothing before the first key or touch, a ring
   only after a key (:focus-visible, html.by-tap). It writes no scrollTop.
   - It never takes the focus from an open sheet, a field being typed in, or while the tab switcher is open.
   - A control that goes with its own press gives the focus to what stands in its place (onPress).
   - A tab switch moves nothing while the focus is on something alive. */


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

/* How a screen was opened decides whether it is a return, not the stack: the door that opens it afresh says so here
   (goSearch), and the next landing within FRESH_MS is an open. In sharedState, for the bundles may each have a copy. */
const FRESH_MS = 2000;
const fresh = sharedState('use-route-focus', () => ({ screen: '', at: 0, moved: 0 }));
/** A page turn says so: whatever screen the next page is, it is the same page moved in place (a chapter turned to a letter). */
export function movedInPlace() { fresh.moved = Date.now(); }
/** The door that opens `screen` as a new page (not Back to it) says so first. @param {string} screen */
export function openRouteFresh(screen) { fresh.screen = screen || ''; fresh.at = Date.now(); }
const RESUMED = '*';
/** Continue, a row of History: whatever screen comes, he goes on reading there. It is no Back, though the page under this one may be the same. */
export function resumeRoute() { openRouteFresh(RESUMED); }
/** Whether a door said so just now: `s` is being opened, not come back to (Back, another tab, a reload). @param {string} s */
export const isFresh = (s) => !!s && fresh.screen === s && Date.now() - fresh.at < FRESH_MS;

/**
 * What a screen shows to read, null for one that shows nothing. The tab keeps every field as last set, so only those
 * this screen reads count.
 * @param {{ screen: string, isLetterScreen?: boolean, bookId?: string | null, chapterNum?: number | null,
 * letterId?: string | null, studyId?: string | null, studyChapterId?: string | null, journalEntryId?: string | null, inPage?: number }} nav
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

/**
 * Every screen's layout, and the pages without one: the Garden and the Scripture Web. focus-return.js has the same
 * list.
 */
const PAGES = '.screen-layout, .garden-fullscreen, .sw-root, .sw-fallback';

/** The live screen's layout: the first page that is not drawn off stage. @param {Document} doc */
export function liveRouteRoot(doc) {
  const all = doc.querySelectorAll(PAGES);
  for (let i = 0; i < all.length; i++) if (!all[i].closest(OFFSTAGE)) return all[i];
  return null;
}

/**
 * A control as it was left: its name, which of that name it is, and where it stands on the page. @typedef {{ sig: string, n: number, at?: number }} Opener
 */

/**
 * Known by its name and its place among controls of that name. Never a field.
 * @param {Element | null} el @param {Element | null} root @returns {Opener | null}
 */
export function describeOpener(el, root) {
  if (!el || !root || el === root || !root.contains(el) || el.matches(EDITABLE)) return null;
  const sig = signature(el);
  const all = [...root.getElementsByTagName(el.tagName)].filter(isLive);
  const at = all.indexOf(el);
  return at < 0 ? null : { sig, n: all.slice(0, at).filter((e) => signature(e) === sig).length, at };
}

/** @param {Opener | null} desc @param {Element | null} root @returns {HTMLElement | null} */
export function findOpener(desc, root) {
  if (!desc || !root) return null;
  const tag = desc.sig.slice(0, desc.sig.indexOf('|'));
  const all = /** @type {HTMLElement[]} */ ([...root.getElementsByTagName(tag)].filter(isLive)), sigs = all.map(signature);
  const same = all.filter((_e, i) => sigs[i] === desc.sig);
  if (same[desc.n]) return same[desc.n];
  // A row's name can have changed meanwhile ("· 40% read", "Pace, 3 letters a day"): the one of the same kind with the
  // longest common start, when it stands where the row stood, or when that start is long and only one has it.
  const kind = desc.sig.slice(0, desc.sig.indexOf('|', tag.length + 1) + 1);
  const old = desc.sig.slice(kind.length);
  const alike = sigs.map((sig) => { let k = 0; if (sig.startsWith(kind)) while (k < old.length && sig[kind.length + k] === old[k]) k++; return k; });
  const most = alike.reduce((a, b) => Math.max(a, b), 0), likest = all.filter((_e, i) => alike[i] === most);
  const there = desc.at == null ? undefined : all[desc.at];
  if (most > 2 && there && likest.includes(there)) return there;
  return most > 0 && most >= Math.min(24, old.length) && likest.length === 1 ? likest[0] : null;
}

/**
 * The top bar's <h1>, else the first with a name, else the Back button. The Scripture Web is its own, for its keys work
 * only while it has the focus.
 * @param {Element | null} root @returns {HTMLElement | null}
 */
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

/**
 * The first verse or paragraph that begins on the screen of a page read part way, else the one that runs through; null
 * at the top, and where there is nothing to read. @param {Element} root @returns {HTMLElement | null}
 */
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
  // Opened with the mouse or a finger: the first key after it (an arrow, Escape) draws no ring round the title (app.css).
  if (el.matches('h1') && el.ownerDocument.documentElement.classList.contains('by-tap')) el.setAttribute('data-turned', '');
  try { el.focus({ preventScroll: true }); } catch (_e) { /* best-effort */ }
}

/**
 * The manager behind the hook (plain object, testable without React).
 * @param {Document} doc
 */
export function createRouteFocus(doc) {
  const raf = (/** @type {() => void} */ cb) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : setTimeout(cb, 16));
  /** @type {Map<string, Array<{ key: string, opener: Opener | null }>>} */
  const stacks = new Map();
  let screen = ''; let tab = ''; let overlay = false; /** @type {string | null} */ let sub = null; let unit = '';
  /** @type {string | null} */ let lastKey = null; let lastTab = '';
  /** What last had focus on the live page: { key, n, desc } (n: which focus it was; desc null: focus left the page for the bar, the player). */
  /** @type {{ key: string, n: number, desc: Opener | null } | null} */ let lastFocus = null; let heard = 0;
  let interacted = false; let scheduled = false; let gen = 0; let attached = false; let pressed = 0;
  /** A page that gives its focus to a place of its own as it opens has moved it since. */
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
    // A field the new page focused (Search) is heard before App says that the screen changed, and must not count as the
    // old page's opener. A frame later it is known.
    raf(() => {
      if (lastKey !== key || lastTab !== tb || (lastFocus && lastFocus.n > rec.n)) return;
      const same = pageKey() === key && tab === tb;
      if (same) pageRoot = liveRouteRoot(doc);
      if (same || !t.isConnected) lastFocus = rec;
    });
  };
  /**
   * After a tap no ring is drawn: Safari 16 takes what a script focuses for the keyboard's. Letters typed in a field
   * say nothing. A class on the root styles the whole page anew, so a touch screen has it from the start, and only a
   * key changes it.
   * @param {boolean} tap
   */
  const byTap = (tap) => { const on = doc.documentElement.classList; if (on.contains('by-tap') !== tap) on.toggle('by-tap', tap); };
  if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) byTap(true);
  /** @param {Event} e */
  const onInput = (e) => {
    interacted = true;
    if (/** @type {KeyboardEvent} */ (e).key === 'Escape') pressed++;   // what it closes gives the focus back itself: onPress, still looking back, was there first with the bar's Back
    if (e.type === 'pointerdown') byTap(true);
    else if (/** @type {KeyboardEvent} */ (e).key === 'Tab' || !(e.target instanceof Element && e.target.matches(EDITABLE))) byTap(false);
  };

  /**
   * "Show all", the last check of a day, a row put away: what stands in its place has the focus then. Not after a
   * mouse; but on a phone a 'mouse' is TalkBack's double tap. @param {Event} e
   */
  const onPress = (e) => {
    interacted = true;
    const el = /** @type {HTMLElement | null} */ (doc.activeElement);
    if (!el || el === doc.body || el.matches(EDITABLE) || (/** @type {any} */ (e).pointerType === 'mouse' && !/Android/.test(navigator.userAgent)) || !el.contains(/** @type {Node} */ (e.target))) return;
    const spot = spotOf(el); const key = lastKey; const tb = lastTab; const my = ++pressed;
    PRESS_MS.forEach((ms) => setTimeout(() => {
      if (my !== pressed || !attached || !focusLost() || lastKey !== key || lastTab !== tb || pageKey() !== key || overlay) return;
      if (doc.querySelector('[aria-modal="true"]') || (spot && spot.focus())) return;
      // The player closed: the verse he is at, not the top of the page.
      const root = liveRouteRoot(doc), left = root && placeOnGlass(root);
      if (left) focusPlace(left); else focusHeading(pageHeading(doc));
    }, ms));
  };

  /** True while focus sits where it must not be taken from: a sheet, a dialog, a field. */
  const focusHeld = () => {
    const a = doc.activeElement;
    return !!(a && a !== doc.body && a.isConnected && (a.matches(EDITABLE) || a.closest(DIALOG)));
  };
  const focusLost = () => { const a = doc.activeElement; return !a || a === doc.body || !a.isConnected; };

  /** Give focus to the opener (when one is named and draws in time), else the heading. */
  const land = (/** @type {Opener | null} */ opener, resumed = false) => {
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
        // The reader (or the page) moved it. The title is only what a question that went with the page left ("Don't save") gave.
        if (cur !== before && !(opener && cur === routeHeading(liveRouteRoot(doc)))) return;
      }
      const root = liveRouteRoot(doc);
      const found = opener ? findOpener(opener, root) : null;
      const last = now() >= until;
      const left = resumed && root ? placeOnGlass(root) : null;
      if (left) { focusPlace(left); return; }
      // Its Back button stands in for a heading only once the page has had its time to draw: a plan's page names itself
      // in its body, a moment after its bar.
      const head = !opener || last ? routeHeading(root) : null;
      const target = found || (head && (last || head === root || head.tagName === 'H1') ? head : null);
      if (target) { focusQuietly(target); return; }
      if (!last) raf(attempt);
    };
    attempt();
  };

  /**
   * After an update's reload a screen reader is on nothing: it gets the verse the reader was at, or the title, once the
   * page is back in its place. Without a ring, and never after a first touch.
   */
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
    // The same screen further down the stack is an open.
    const resumed = isFresh(RESUMED), opened = resumed || isFresh(bareKey(key));
    if (opened) fresh.screen = ''; // taken once
    // A screen's own pages may lie between: the page it was opened from is still the one before.
    let under = stack.length - 2;
    while (under > 0 && screenOf(stack[under].key) === screenOf(lastKey) && stack[under].key !== key) under--;
    const at = !opened && under >= 0 && stack[under].key === key ? under : -1;
    /** @type {Opener | null} */ let opener = null;
    if (at >= 0) { stack.length = at + 1; opener = stack[at].opener; } // a return: Back by any road
    else stack.push({ key, opener: null });
    stacks.set(tab, stack.length > STACK_CAP ? stack.slice(-STACK_CAP) : stack);
    pageRoot = liveRouteRoot(doc);
    // Another reading on the same screen: the bar and its buttons stayed, and the title has it where a sheet opened the page.
    const kept = !resumed && bareKey(key) === bareKey(lastKey) && !focusLost() && (!opener || doc.activeElement === routeHeading(pageRoot));
    lastFocus = kept ? { key, n: heard, desc: describeOpener(doc.activeElement, pageRoot) } : null;
    lastKey = key;
    if (interacted && !kept) land(opener, resumed);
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
    /** Would opening `s` now be a return? For a screen as it first draws, before App names it. @param {string} s */
    isReturn(s) {
      if (isFresh(s)) return false; // opened by its door, not by Back (lw-check-fix-8)
      const st = stacks.get(tab) || [];
      let i = st.length && st[st.length - 1].key === lastKey ? st.length - 2 : st.length - 1;
      while (i > 0 && bareKey(st[i].key) !== s && screenOf(st[i].key) === screenOf(lastKey)) i--;   // readings gone through on the way
      return lastKey !== null && bareKey(lastKey) !== s && i >= 0 && bareKey(st[i].key) === s;
    },
  };
}

/** @typedef {ReturnType<typeof createRouteFocus>} RouteFocus */

/** The live screen's manager; null outside App's screen mount (a page drawn for a tab's card, tests). */
export const RouteFocusContext = React.createContext(/** @type {RouteFocus | null} */ (null));

/**
 * App's half: one manager, told at every commit.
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
 * Around the keyed RouteSlot and nothing else. It listens for the tab switcher itself, so that App is not drawn again
 * for it.
 * @param {{ screen: string, tab: string, unit?: string | null, children?: any }} p
 */
export function RouteFocusScope({ screen, tab, unit = null, children }) {
  const overlayOpen = useTabsOpen();
  const mgr = useRouteFocus({ screen, tab, overlayOpen, unit });
  return React.createElement(RouteFocusContext.Provider, { value: mgr }, children);
}

/**
 * Did this screen open as a return? Read once as it first draws; false outside App's live screen. Search's box takes
 * the focus, but not on a return. @param {string} screen @returns {boolean}
 */
export function useRouteReturn(screen) {
  const mgr = React.useContext(RouteFocusContext);
  const ref = React.useRef(/** @type {boolean | null} */ (null));
  if (ref.current === null) ref.current = !!(mgr && mgr.isReturn(screen));
  return ref.current;
}

/**
 * A screen with pages of its own names the one that shows (null: the screen itself). Does nothing outside App's live
 * screen.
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
