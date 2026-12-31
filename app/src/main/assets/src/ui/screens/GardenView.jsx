/* ═══════════════════════════════════════════════════════════════════════
   GardenView — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { useNoAudioHere } from '../components/AudioPlayerBar.jsx';
import { GardenPages } from '../components/GardenPages.jsx';
import { SelectSheet } from '../components/SelectField.jsx';
import { EmptyState } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { createPageEngine } from '../pager/page-engine.js';
import { prefersReducedMotion } from '../../utils/reduced-motion.js';
import { shareAndSay } from '../../utils/copy-share.js';
import { PUBLIC_APP_URL } from '../../utils/passage-link.js';
import { useFullscreenExit } from '../../hooks/use-fullscreen-exit.js';
import { useInnerBack } from '../../hooks/use-inner-back.js';
import { COL_BY_KEY } from '../../data/scripture-resolution.js';
import { gardenLetterAt, gardenLetters, gardenMayCrawl, gardenSizes, gardenSizesNote, gardenSmall, getGardenTier } from '../../utils/garden.js';

/** The − and + buttons (WS6, mock g-page): one step of zoom about the picture's centre. */
const ZOOM_STEP = 1.5;

export const GARDEN_CRAWL_DELAY = 500;
const MAX_ZOOM = 5;
const DOUBLE_TAP_MS = 300;
const HOLD_MS = 500;   // a finger that rests longer is no tap
const DOUBLE_TAP_ZOOM = 2.5;
/** How long after a turn its page is said (Android drops words that come in the moment of the press). */
const SAY_MS = 400;

/* A screen this wide has room for the book as it lies open: the photograph and the words beside it (app.css asks the same). */
const WIDE = '(min-aspect-ratio: 6/5)';
const wideNow = () => typeof window.matchMedia === 'function' && window.matchMedia(WIDE).matches;
const onWide = (/** @type {() => void} */ cb) => {
  if (typeof window.matchMedia !== 'function') return () => {};
  const m = window.matchMedia(WIDE);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};

/** "Page 9", or "Pages 9 and 10". */
const named = (/** @type {number[]} */ pages) => (pages.length > 1 ? 'Pages ' : 'Page ') + pages.join(' and ');
/** The pages in view with this one: itself, or the opening it is in (the last page has none beside it). */
const inView = (/** @type {number} */ page, /** @type {boolean} */ two) => {
  const left = two ? 2 * Math.ceil(page / 2) - 1 : page;
  return two && left < GARDEN_TOTAL ? [left, left + 1] : [left];
};

/** What a voice can tell of a page of words: its letter, and the words it begins with. @param {import('../../utils/garden.js').GardenLetter[]} letters @param {number} page */
const wordsOn = (letters, page) => letters.filter((l) => l.page === page).map((l) => `, ${l.title}: ${l.at}…`).join('');

/** One place on the strip, a page or an opening: each picture's small copy until it is there, and a way to ask again when
 *  one did not come.
 *  @param {{ page: number, two: boolean, slot: number, tier: string, on: boolean, wait: boolean, letters: import('../../utils/garden.js').GardenLetter[], imgRef: any, onCame: (page: number, how: string) => void }} props
 *    page: the first one; on: the place being looked at; the others stand beside it, out of view and out of a screen reader's way
 *    wait: what is being looked at is still on its way, and has the line to itself: a place beside asks for nothing yet */
const GardenSlide = React.memo(function GardenSlide(/** @type {any} */ { page, two, slot, tier, on, wait, letters, imgRef, onCame }) {
  const pages = inView(page, two);
  const [state, setState] = React.useState(/** @returns {string[]} */ () => pages.map((p) => (gardenIsCached(p, tier) ? 'shown' : 'loading')));
  const mark = (/** @type {number} */ i, /** @type {string} */ to) => setState((s) => s.map((x, j) => (j === i ? to : x)));
  // UX: retry counter on the <img> key, so a retry REMOUNTS the img and the browser issues a fresh request for the same URL.
  const [ticks, setTicks] = React.useState(() => pages.map(() => 0));
  const failed = pages.filter((_, i) => state[i] === 'failed');
  const none = failed.length === pages.length;
  // UX: Garden is the app's ONE network feature — a failed page must not dead-end. The retry first evicts the stale FAILED
  // preload entry (gardenPreload no-ops while it lingers, so neither the crawl nor the look-ahead would ever fetch it again).
  const retry = () => {
    for (const p of failed) delete gardenImageCache[gardenCacheKey(p, tier)];
    setTicks((t) => t.map((n, i) => (state[i] === 'failed' ? n + 1 : n)));
    setState((s) => s.map((x) => (x === 'failed' ? 'loading' : x)));
  };
  // One that failed while it stood beside is asked for again when the reader comes to it.
  const was = React.useRef(on);
  React.useEffect(() => {
    if (on && !was.current && failed.length) retry();
    was.current = on;
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps -- arriving is what asks again, not failing
  // And when the network is back, twice more if need be: a phone says "online" before the first name resolves.
  const more = React.useRef(0);
  React.useEffect(() => {
    if (!failed.length) return undefined;
    const back = () => { more.current = 2; retry(); };
    const t = more.current ? setTimeout(() => { more.current--; retry(); }, 1500) : 0;
    window.addEventListener('online', back);
    return () => { clearTimeout(t); window.removeEventListener('online', back); };
  }, [failed.length]); // eslint-disable-line react-hooks/exhaustive-deps -- asked for as it stood when it failed
  const how = none ? 'failed' : state.includes('loading') ? 'loading' : 'shown';
  React.useEffect(() => { if (on) onCame(page, how); }, [on, page, how, onCame]);
  const said = on && failed.length ? failed : pages.filter((_, i) => state[i] !== 'shown');
  return (
    <div className={'garden-slide' + (on ? ' is-on' : '')} style={{ left: slot * 100 + '%' }} aria-hidden={on ? undefined : true}>
      <div className={'garden-spread' + (pages.length > 1 ? ' is-two' : '')} ref={on ? imgRef : null}>
        {pages.map((p, i) => (
          <div key={p} className="garden-pic">
            <div className={'garden-small' + ({ failed: ' is-dim', shown: ' is-done' }[state[i]] || '')} style={gardenSmall(p)} />
            <img key={ticks[i]} src={on || !wait || state[i] !== 'loading' ? gardenUrl(p, tier) : undefined} alt={`Garden page ${p}` + wordsOn(letters, p)} className="garden-page-img"
              style={{ opacity: state[i] === 'shown' ? 1 : 0, transition: "opacity 0.3s" }}
              onLoad={() => mark(i, 'shown')} onError={() => mark(i, 'failed')} />
          </div>
        ))}
      </div>
      {said.length ? (
        <div className={'garden-loading' + (said.length === pages.length ? '' : said[0] === page ? ' is-left' : ' is-right')}>
          {on && failed.length ? (
            // WS6 (mock g-fail): the one failed-page state, an empty state with Try again; the bars stay.
            <EmptyState icon="img" title={`${named(failed)} didn’t load`}
              text="Check your connection, then try again."
              action={{ label: "Try again", onClick: retry }} />
          ) : (
            <div className="garden-loading-text">{`Loading ${named(said).toLowerCase()}…`}</div>
          )}
        </div>
      ) : null}
    </div>
  );
});

/** A row over the controls that leaves the Garden: to the letter a page is from, to what the reading order has next.
 *  @param {{ label: string, title: string, onClick: () => void }} props */
const GoesTo = ({ label, title, onClick }) => (
  <button type="button" className="garden-after" onClick={onClick}>
    <span className="garden-after-words"><small>{label}</small><span>{title}</span></span><UiIcon name="chev" size="sm" />
  </button>
);

/**
 * @param {{ page: number, onPageChange: (page: number) => void, onBack: () => void, tier: string, onTier?: (tier: string) => void,
 *   onRead?: (letter: import('../../utils/garden.js').GardenLetter) => void, after?: import('../pager/page-ends.js').End | null }} props
 *   onRead  opens the letter a page's words are from, at those words
 *   after   on the last picture: the page the reading order goes on to
 */
export function GardenView({ page, onPageChange, onBack, tier, onTier, onRead, after = null }) {
  // No audio in the Garden (Corbin 2026-10-22 23:5x): entering pauses the player where it is.
  useNoAudioHere();
  // How the place being looked at is doing ('loading', 'shown', 'failed'), and the page it was said of.
  const [came, setCame] = React.useState({ page: 0, how: 'loading' });
  const onCame = React.useCallback((/** @type {number} */ p, /** @type {string} */ how) => setCame((c) => (c.page === p && c.how === how ? c : { page: p, how })), []);
  const [pagesOpen, setPagesOpen] = React.useState(false);
  const [letters, setLetters] = React.useState(/** @type {import('../../utils/garden.js').GardenLetter[]} */ ([]));
  React.useEffect(() => {
    let live = true;
    gardenLetters().then((l) => { if (live && l.length) setLetters(l); });
    return () => { live = false; };
  }, []);
  const [sizing, setSizing] = React.useState(false);   // the image sizes, from the pages sheet
  const crawlRef = React.useRef(null);
  const pageRef = React.useRef(page);
  pageRef.current = page;
  // The touch effect below attaches once (deps are stable callbacks), so it
  // would capture a stale `page`/`onPageChange`. Mirror both into refs the
  // swipe handler reads at gesture time. (Mirrors the crawl effect's pageRef.)
  const onPageChangeRef = React.useRef(onPageChange);
  onPageChangeRef.current = onPageChange;
  const afterRef = React.useRef(after);
  afterRef.current = after;

  const imgAreaRef = React.useRef(null);
  const imgElRef = React.useRef(null);
  const zoomState = React.useRef({ scale: 1, tx: 0, ty: 0 });

  /* ── The page turn: the reading pages' own engine (ui/pager/page-engine.js) ──
     The pictures stand side by side on a strip, one to a place, or an opening to a place on a wide screen (`two`); a place
     is counted from 1 as a page is, and `at` is the one `page` is in. Place `base` is at the strip's start; the finger, the arrows and the keys all end
     in the engine, which slides the strip and then says where the reader is (turned). A page the app itself goes to
     (from the pages sheet, the remembered page) starts the strip anew at that picture. After the last picture stands the name of
     what the reading order goes on to. */
  const stripRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const two = React.useSyncExternalStore(onWide, wideNow);
  const at = two ? Math.ceil(page / 2) : page;
  const places = two ? Math.ceil(GARDEN_TOTAL / 2) : GARDEN_TOTAL;
  const [strip, setStrip] = React.useState({ base: at, two });
  const [run, setRun] = React.useState({ to: at, two });   // where a quick run of turns has got to, ahead of `at`
  // Turned on its side, the screen counts its places anew: what was counted the other way is not read again.
  const base = strip.two === two ? strip.base : at;
  const headed = run.two === two ? run.to : at;
  const last = places + (after ? 1 : 0);
  const lo = Math.max(1, Math.min(at, headed) - 1);
  const hi = Math.min(last, Math.max(at, headed) + 1);
  const how = came.page === inView(page, two)[0] ? came.how : 'loading';
  const failed = how === 'failed';   // nothing to zoom
  const wait = how === 'loading';
  const waitRef = React.useRef(wait);
  waitRef.current = wait;
  const now = React.useRef({ base, lo, hi, last, two, places });
  now.current = { base, lo, hi, last, two, places };
  const sent = React.useRef(/** @type {number[]} */ ([]));   // the places the engine has told the app of
  const [engine] = React.useState(() => createPageEngine({
    strip: () => stripRef.current,
    width: () => (stripRef.current ? stripRef.current.getBoundingClientRect().width : window.innerWidth),
    instant: prefersReducedMotion,
    selecting: () => false,
    mount(slot) {
      const p = now.current.base + slot;
      if (p < 1 || p > now.current.last) return false;
      if (p < now.current.lo || p > now.current.hi) ReactDOM.flushSync(() => setRun({ to: p, two: now.current.two }));
      return true;
    },
    turned(slot) {
      const p = now.current.base + slot;
      if (p > now.current.places) { if (afterRef.current) afterRef.current.onClick(); return; }
      sent.current.push(p);
      onPageChangeRef.current(now.current.two ? 2 * p - 1 : p);
    },
    rested(slot) {
      setRun({ to: now.current.base + slot, two: now.current.two });
      // A picture left while it was zoomed goes back to its whole self once it is out of view.
      if (stripRef.current) for (const el of /** @type {NodeListOf<HTMLElement>} */ (stripRef.current.querySelectorAll('.garden-slide:not(.is-on) .garden-spread'))) { el.style.transform = ''; el.style.willChange = ''; }
    },
    moving(on) { if (stripRef.current) stripRef.current.classList.toggle('is-moving', on); },
  }));
  const shownRef = React.useRef({ at, two });
  React.useLayoutEffect(() => {
    const was = shownRef.current;
    if (was.at === at && was.two === two) return;
    shownRef.current = { at, two };
    const i = was.two === two ? sent.current.indexOf(at) : -1;
    if (i >= 0) { sent.current.splice(0, i + 1); return; }
    sent.current = [];
    setStrip({ base: at, two });
    setRun({ to: at, two });
  }, [at, two]);
  React.useLayoutEffect(() => { engine.reset(); }, [engine, strip]);
  React.useEffect(() => {
    const resized = () => engine.resized();
    window.addEventListener('resize', resized);
    return () => { window.removeEventListener('resize', resized); engine.dispose(); };
  }, [engine]);
  const gestureState = React.useRef({
    active: false, type: null,
    // gap-garden-viewer-and-image-cache-5: true from the moment a 2nd finger
    // lands until the LAST finger lifts. tapStartX/Y is only ever written by
    // the single-finger touchstart branch, so once a pinch begins it goes
    // stale; without this flag, lifting the fingers one at a time (instead of
    // together) read as a tap at the FIRST finger's touch-down point. (The
    // page turn never sees a pinch: the engine is let go when a 2nd finger lands.)
    wasMultiTouch: false,
    startDist: 0, startScale: 1, startTx: 0, startTy: 0,
    midX: 0, midY: 0,
    panStartX: 0, panStartY: 0,
    tapStartTime: 0, tapStartX: 0, tapStartY: 0,
    lastTapTime: 0, lastTapX: 0, lastTapY: 0,
  });

  /** Draw the picture where the zoom has it, which goes no further than its edges. */
  const applyZoom = React.useCallback(() => {
    const el = imgElRef.current, area = imgAreaRef.current, z = zoomState.current;
    if (!area || !el || z.scale <= 1) z.tx = z.ty = 0;
    else if (el.clientWidth && el.clientHeight) {
      const maxTx = Math.max(0, (el.clientWidth * z.scale - area.clientWidth) / 2);
      const maxTy = Math.max(0, (el.clientHeight * z.scale - area.clientHeight) / 2);
      z.tx = Math.max(-maxTx, Math.min(maxTx, z.tx));
      z.ty = Math.max(-maxTy, Math.min(maxTy, z.ty));
    }
    if (area) area.style.cursor = z.scale > 1 ? 'grab' : '';
    if (!el) return;
    el.style.willChange = z.scale > 1 ? 'transform' : '';
    el.style.transform = z.scale > 1 ? `translate(${z.tx}px, ${z.ty}px) scale(${z.scale})` : '';
  }, []);

  /** Zoom, and what is under a point stays under it. @param {number} to @param {number} [x] from the middle of the picture's place @param {number} [y] */
  const zoomTo = React.useCallback((to, x = 0, y = 0) => {
    const z = zoomState.current, scale = Math.max(1, Math.min(MAX_ZOOM, to));
    z.tx = x - (x - z.tx) * (scale / z.scale);
    z.ty = y - (y - z.ty) * (scale / z.scale);
    z.scale = to < z.scale && scale < 1.02 ? 1 : scale;
    applyZoom();
  }, [applyZoom]);

  // Enter immersive mode on mount, exit on unmount
  React.useEffect(() => {
    PlatformBridge.setImmersiveMode(true);
    return () => { PlatformBridge.setImmersiveMode(false); };
  }, []);

  // ── Durable page memory (GardenPosStore) ─────────────────────────────
  // RECORD: write-through every real page CHANGE to IDB immediately —
  // the per-tab gardenPage rides the debounced vot-state flush, which an
  // Android background kill can eat (no guaranteed pagehide). The mount
  // value is deliberately NOT recorded: recording the default page 1 on
  // mount would clobber the memory before the heal below can read it.
  const didRecordMountRef = React.useRef(false);
  React.useEffect(() => {
    if (!didRecordMountRef.current) { didRecordMountRef.current = true; return; }
    if (typeof GardenPosStore !== 'undefined') GardenPosStore.set(page);
  }, [page]);

  // HEAL: a Garden that opens on the default page 1 (fresh tab, or tab
  // state lost to a background kill) jumps to the remembered page once
  // the store hydrates. A deliberate return to page 1 is remembered as
  // lastPage 1, so the heal never fights intentional navigation; any
  // page turn before hydration lands (pageRef !== 1) wins over the heal.
  React.useEffect(() => {
    if (typeof GardenPosStore === 'undefined') return;
    let unsub = null;
    const tryHeal = () => {
      if (GardenPosStore.getState() !== 'loaded') return false;
      const remembered = GardenPosStore.get();
      if (remembered > 1 && pageRef.current === 1) onPageChangeRef.current(remembered);
      return true;
    };
    if (!tryHeal()) {
      unsub = GardenPosStore.subscribe(() => {
        if (tryHeal() && unsub) { unsub(); unsub = null; }
      });
    }
    return () => { if (unsub) unsub(); };
  }, []);

  // Reset zoom on page/tier change
  React.useEffect(() => {
    gestureState.current.active = false;
    gestureState.current.type = null;
    zoomTo(1);
  }, [at, two, tier, zoomTo]);

  // Priority preload: what is in view, and once that is there a per-tier look-ahead (no throttle). Asked for all at once,
  // a page of 1.2 MB shared a slow line with ten others and took a minute to come (12-23).
  // PERF-2: the ahead count scales DOWN for higher-res tiers so a burst of huge Ultra
  // decodes can't spike memory; it's bounded so the priority window fits the LRU cap.
  React.useEffect(() => {
    const seen = inView(page, two);
    for (const p of seen) gardenPreload(p, tier);
    if (wait) return;
    const end = seen[seen.length - 1];
    for (let i = end + 1; i <= Math.min(end + gardenTierLimits(tier).ahead, GARDEN_TOTAL); i++) gardenPreload(i, tier);
  }, [page, two, tier, wait]);

  // Background sequential crawl: fills in all pages from 1 forward, throttled.
  // Restarts when tier changes (because all existing cached pages are for a
  // different tier now). Only the Android app has somewhere to keep them: in a
  // browser it spent up to 180 MB of a reader's data for pages the browser asked
  // for again anyway (12-23). The page in view and the few after it (above) load
  // everywhere; far pages then load when they are come to.
  React.useEffect(() => {
    if (!gardenMayCrawl(PlatformBridge.isAndroid)) return;

    let cancelled = false;
    let crawlPage = 1;

    const crawlNext = () => {
      if (cancelled) return;
      if (waitRef.current) { crawlRef.current = setTimeout(crawlNext, GARDEN_CRAWL_DELAY); return; }   // the page in view first
      // PF5: the done-marker is the gardenCrawled Set (survives LRU eviction of the
      // decoded bitmap), NOT the live-image cache — otherwise an evicted page would
      // be re-crawled forever, and the live refs would never be freed.
      while (crawlPage <= GARDEN_TOTAL && gardenCrawled.has(gardenCacheKey(crawlPage, tier))) crawlPage++;
      if (crawlPage > GARDEN_TOTAL) return;

      const cur = pageRef.current;
      if (crawlPage >= cur && crawlPage <= cur + gardenTierLimits(tier).ahead) {
        crawlPage++;
      }

      if (crawlPage <= GARDEN_TOTAL && !gardenCrawled.has(gardenCacheKey(crawlPage, tier))) {
        gardenPreload(crawlPage, tier);
        crawlPage++;
      }

      crawlRef.current = setTimeout(crawlNext, GARDEN_CRAWL_DELAY);
    };

    crawlRef.current = setTimeout(crawlNext, 1500);

    return () => {
      cancelled = true;
      if (crawlRef.current) clearTimeout(crawlRef.current);
    };
  }, [tier]);

  const letter = onRead ? gardenLetterAt(letters, page) : null;
  const letterRef = React.useRef(letter);
  letterRef.current = letter;
  const goNext = () => { engine.turn('next'); };
  const goPrev = () => { engine.turn('prev'); };
  // The arrow keys turn the page here too (the reading pages' are hooks/use-desktop-keyboard.js), but not under an open sheet.
  React.useEffect(() => {
    if (pagesOpen || sizing) return undefined;
    const onKey = (/** @type {KeyboardEvent} */ e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const on = document.activeElement;
      if (on && on.matches('.garden-title')) on.setAttribute('data-turned', '');   // no ring round the title for a page turned (app.css), as in the reader
      engine.turn(e.key === 'ArrowRight' ? 'next' : 'prev');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, pagesOpen, sizing]);

  const closePages = React.useCallback(() => setPagesOpen(false), []);
  // Full screen (mock g-page): the bars step aside for the picture; a tap on it does the same, and brings them back.
  const [bare, setBare] = React.useState(false);
  // The button that was pressed goes with its bar: the one that takes it back has the focus then, and the other way about.
  // A tap on the picture pressed no button, and moves no focus (it drew a ring round the one in the corner).
  const byTap = React.useRef(false);
  const fullRef = React.useRef(/** @type {HTMLButtonElement | null} */ (null));
  const unbareRef = React.useRef(/** @type {HTMLButtonElement | null} */ (null));
  const wasBare = React.useRef(false);
  React.useLayoutEffect(() => {
    if (wasBare.current === bare) return;
    wasBare.current = bare;
    const to = byTap.current ? null : bare ? unbareRef.current : fullRef.current;
    byTap.current = false;
    if (to) to.focus({ preventScroll: true });
  }, [bare]);
  // Chrome on a phone spends the first Back on leaving full screen: it does what Back means here, and closes what is open
  // first. Only there: an iPad leaves full screen by a swipe down as well, and a computer says itself what its Esc does.
  useFullscreenExit(() => {
    if (!/Android/.test(navigator.userAgent)) return;
    const top = typeof modalRegistry !== 'undefined' && modalRegistry.isAnyOpen() ? modalRegistry.peek() : null;
    if (top) top.dismiss('back'); else if (bare) setBare(false); else onBack();
  });
  // Every other Back, and Escape, went out from under the hidden bars: they bring them back first too.
  useInnerBack(bare ? () => setBare(false) : null, 0);

  // A turned page is said ("Page 8 of 209, I AM GOD": the letter its words are from is all of it a voice can tell), a beat
  // after the press, when the voice has done with the button, and gone again so it is no stop of its own. Not while the
  // page pill has the focus: that says it by its name.
  const pillRef = React.useRef(/** @type {HTMLButtonElement | null} */ (null));
  const [said, setSaid] = React.useState('');
  const saidPage = React.useRef(page);
  React.useLayoutEffect(() => {
    if (saidPage.current === page) return undefined;
    saidPage.current = page;
    // Previous on the first page and Next on the last go out under the reader's finger: the pill has the focus then.
    const on = document.activeElement;
    if (on instanceof HTMLButtonElement && on.disabled && pillRef.current) pillRef.current.focus({ preventScroll: true });
    setSaid('');
    const say = setTimeout(() => { if (document.activeElement !== pillRef.current) setSaid(`${named(inView(page, two))} of ${GARDEN_TOTAL}` + (letterRef.current ? ', ' + letterRef.current.title : '')); }, SAY_MS);
    const unsay = setTimeout(() => setSaid(''), SAY_MS + 3000);
    return () => { clearTimeout(say); clearTimeout(unsay); };
  }, [page, two]);

  // Pinch-zoom, pan, double-tap, and wheel zoom — all via CSS transform.
  // Replaces the old WebView zoom (setZoomEnabled/resetZoom bridge calls)
  // which couldn't reliably reset scale on page navigation.
  React.useEffect(() => {
    const area = imgAreaRef.current;
    if (!area) return;
    let tapped = 0;   // a tap that may yet be the first of two
    /** A finger's, or two fingers', place from the middle of the area. @param {{ clientX: number, clientY: number }} a @returns {[number, number]} */
    const fromMiddle = (a, b = a) => {
      const rect = area.getBoundingClientRect();
      return [(a.clientX + b.clientX) / 2 - rect.left - rect.width / 2, (a.clientY + b.clientY) / 2 - rect.top - rect.height / 2];
    };
    /** One finger moves the picture from here. @param {any} g @param {Touch} t */
    const panFrom = (g, t) => {
      g.type = 'pan';
      g.panStartX = t.clientX;
      g.panStartY = t.clientY;
      g.startTx = zoomState.current.tx;
      g.startTy = zoomState.current.ty;
    };

    const onTouchStart = (e) => {
      const g = gestureState.current;
      clearTimeout(tapped);
      g.tapStartTime = Date.now();
      // gap-garden-viewer-and-image-cache-5: latch for the life of the whole
      // gesture (cleared only once every finger has lifted, in onTouchEnd)
      // so a pinch that degrades finger-by-finger can never be mistaken for
      // a plain tap/swipe on its final lift.
      if (e.touches.length >= 2) { g.wasMultiTouch = true; engine.cancel(null); }
      if (e.touches.length === 2) {
        e.preventDefault();
        const [a, b] = e.touches;
        g.active = true;
        g.type = 'pinch';
        g.startDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        g.startScale = zoomState.current.scale;
        g.startTx = zoomState.current.tx;
        g.startTy = zoomState.current.ty;
        [g.midX, g.midY] = fromMiddle(a, b);
      } else if (e.touches.length === 1) {
        g.tapStartX = e.touches[0].clientX;
        g.tapStartY = e.touches[0].clientY;
        if (zoomState.current.scale > 1) {
          e.preventDefault();
          g.active = true;
          panFrom(g, e.touches[0]);
        } else engine.start(e);
      }
    };

    const onTouchMove = (e) => {
      const g = gestureState.current;
      if (!g.active) { engine.move(e); return; }
      const z = zoomState.current;
      if (g.type === 'pinch' && e.touches.length >= 2) {
        e.preventDefault();
        const [a, b] = e.touches;
        const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        const [midX, midY] = fromMiddle(a, b);
        const newScale = Math.max(1, Math.min(MAX_ZOOM, g.startScale * (dist / g.startDist)));
        z.tx = midX - (g.midX - g.startTx) * (newScale / g.startScale);
        z.ty = midY - (g.midY - g.startTy) * (newScale / g.startScale);
        z.scale = newScale;
        applyZoom();
      } else if (g.type === 'pan' && e.touches.length === 1) {
        e.preventDefault();
        z.tx = g.startTx + (e.touches[0].clientX - g.panStartX);
        z.ty = g.startTy + (e.touches[0].clientY - g.panStartY);
        applyZoom();
      }
    };

    const onTouchEnd = (e) => {
      const g = gestureState.current;
      const z = zoomState.current;
      engine.end(e);

      if (g.type === 'pinch' && z.scale < 1.05) zoomTo(1);

      if (e.touches.length === 0) {
        // Read before clearing: a pinch whose fingers lift one at a time is not a tap.
        const wasMultiTouch = g.wasMultiTouch;
        g.active = false;
        g.type = null;
        g.wasMultiTouch = false;

        if (e.changedTouches.length === 1) {
          const t = e.changedTouches[0];
          const moved = Math.hypot(t.clientX - g.tapStartX, t.clientY - g.tapStartY) > 10;
          if (!moved && !wasMultiTouch) {
            const now = Date.now();
            if (now - g.lastTapTime < DOUBLE_TAP_MS && Math.hypot(t.clientX - g.lastTapX, t.clientY - g.lastTapY) < 30) {
              zoomTo(z.scale > 1 ? 1 : DOUBLE_TAP_ZOOM, ...fromMiddle(t));
              g.lastTapTime = 0;
            } else {
              g.lastTapTime = now;
              g.lastTapX = t.clientX;
              g.lastTapY = t.clientY;
              if (now - g.tapStartTime < HOLD_MS && !e.target.closest('button')) tapped = setTimeout(() => { byTap.current = true; setBare((b) => !b); }, DOUBLE_TAP_MS);
            }
          } else {
            g.lastTapTime = 0;
          }
        }
      } else if (e.touches.length === 1) {
        // A pinch degrading to one remaining finger. Re-anchor tapStartX/Y to
        // the SURVIVING touch (gap-garden-viewer-and-image-cache-5) so that if
        // this finger is the one that ends up lifting last, "moved" measures
        // its own travel — not the distance from the other finger's original
        // touch-down point.
        g.tapStartX = e.touches[0].clientX;
        g.tapStartY = e.touches[0].clientY;
        if (z.scale > 1) panFrom(g, e.touches[0]);
      }
    };

    // A cancelled gesture (OS interrupt, system gesture, etc.) is NOT a
    // completed tap/swipe/pinch — it must only reset state, never evaluate
    // one (gap-garden-viewer-and-image-cache-5; touchend used to double as
    // the touchcancel handler and would run the full swipe/double-tap check
    // against whatever gesture data happened to be in flight).
    const onTouchCancel = (e) => {
      engine.cancel(e);
      const g = gestureState.current;
      g.active = false;
      g.type = null;
      g.wasMultiTouch = false;
    };

    // 15 % a notch, and by its part of one: a touch pad sends dozens of small turns (a pinch there comes as a wheel with Ctrl).
    const onWheel = (/** @type {WheelEvent} */ e) => {
      e.preventDefault();
      zoomTo(zoomState.current.scale * 1.15 ** (e.deltaY * (e.deltaMode ? 33 : 1) / (e.ctrlKey ? -10 : -100)), ...fromMiddle(e));
    };

    // A mouse moves an enlarged picture as a finger does.
    let was = /** @type {MouseEvent | null} */ (null);
    const onMouse = (/** @type {MouseEvent} */ e) => {
      const z = zoomState.current;
      if (z.scale > 1 && e.buttons === 1) {
        e.preventDefault();   // the browser's own drag of a picture
        if (was && e.type === 'mousemove') { z.tx += e.clientX - was.clientX; z.ty += e.clientY - was.clientY; applyZoom(); }
      }
      was = e;
    };

    area.addEventListener('touchstart', onTouchStart, { passive: false });
    area.addEventListener('touchmove', onTouchMove, { passive: false });
    area.addEventListener('touchend', onTouchEnd);
    area.addEventListener('touchcancel', onTouchCancel);
    area.addEventListener('wheel', onWheel, { passive: false });
    area.addEventListener('mousedown', onMouse);
    area.addEventListener('mousemove', onMouse);

    return () => {
      clearTimeout(tapped);
      area.removeEventListener('touchstart', onTouchStart);
      area.removeEventListener('touchmove', onTouchMove);
      area.removeEventListener('touchend', onTouchEnd);
      area.removeEventListener('touchcancel', onTouchCancel);
      area.removeEventListener('wheel', onWheel);
      area.removeEventListener('mousedown', onMouse);
      area.removeEventListener('mousemove', onMouse);
    };
  }, [applyZoom, zoomTo, engine]);

  // The − and + buttons: the pinch's own zoom, about the centre, in steps.
  const zoomBy = (/** @type {number} */ f) => zoomTo(zoomState.current.scale * f);

  return (
    /* NOT LibraryNav (documented exception): this is the one screen that bypasses
       ScreenLayout entirely: its own immersive bars over a black page (WS6, mock g-page:
       a titled bar with full screen; the page pill, previous and next, − and + below). */
    <div className={"garden-fullscreen" + (bare ? " is-bare" : "")}>
      <div className="garden-top-bar">
        <button className="garden-back-btn" onClick={onBack} title="Back" aria-label="Back">
          <UiIcon name="back" />
        </button>
        <h1 className="garden-title">A Return to The Garden</h1>
        <button className="garden-back-btn garden-full-btn" onClick={() => shareAndSay(`A Return to The Garden · ${named(inView(page, two))}\n${PUBLIC_APP_URL}garden-${page}?garden=${page}`)} title="Share" aria-label="Share this page">
          <UiIcon name="share" />
        </button>
        <button ref={fullRef} className="garden-back-btn garden-full-btn" onClick={() => setBare(true)} title="Full screen" aria-label="Full screen">
          <UiIcon name="full" />
        </button>
      </div>
      {bare ? (
        <button ref={unbareRef} className="garden-unbare-btn" onClick={() => setBare(false)} title="Leave full screen" aria-label="Leave full screen">
          <UiIcon name="full" size="sm" />
        </button>
      ) : null}

      <div className="garden-image-area" ref={imgAreaRef}>
        <div className="garden-strip" ref={stripRef}>
          {Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map((p) => (p > places ? (
            <div key="after" className="garden-slide garden-slide-after" style={{ left: (p - base) * 100 + '%' }} aria-hidden="true">
              {after ? <p><span>{after.label}</span>{after.title}</p> : null}
            </div>
          ) : (
            <GardenSlide key={tier + (two ? '-two-' : '-') + p} page={two ? 2 * p - 1 : p} two={two} slot={p - base} tier={tier} on={p === at} wait={wait} letters={letters} imgRef={imgElRef} onCame={onCame} />
          )))}
        </div>
      </div>

      <div className="ws1-sr-only" aria-live="polite">{said}</div>
      <div className="garden-bottom-bar">
        <div className="garden-goes">
          {letter ? <GoesTo label={'Read in ' + /** @type {any} */ (COL_BY_KEY.get(letter.vol)).label} title={letter.title} onClick={() => onRead && onRead(letter)} /> : null}
          {after ? <GoesTo {...after} /> : null}
        </div>
        <div className="garden-ctl">
          <button className="garden-arrow-btn" onClick={goPrev} disabled={at <= 1} title={two ? 'Previous pages' : 'Previous page'} aria-label={two ? 'Previous pages' : 'Previous page'}>
            <UiIcon name="back" />
          </button>
          <button ref={pillRef} className="garden-page-counter" onClick={() => setPagesOpen(true)} aria-label={`${named(inView(page, two))} of ${GARDEN_TOTAL}: go to a page`}>
            {`${named(inView(page, two)).replace(' and ', '-')} of ${GARDEN_TOTAL}`}
            <UiIcon name="down" size="sm" className="garden-page-chevron" />
          </button>
          <button className="garden-arrow-btn" onClick={goNext} disabled={at >= places && !after} title={two ? 'Next pages' : 'Next page'} aria-label={two ? 'Next pages' : 'Next page'}>
            <UiIcon name="chev" />
          </button>
          <span className="garden-ctl-gap" />
          <button className="garden-arrow-btn" onClick={() => zoomBy(1 / ZOOM_STEP)} disabled={failed} title="Zoom out" aria-label="Zoom out">
            <UiIcon name="minus" />
          </button>
          <button className="garden-arrow-btn" onClick={() => zoomBy(ZOOM_STEP)} disabled={failed} title="Zoom in" aria-label="Zoom in">
            <UiIcon name="plus" />
          </button>
        </div>
      </div>

      <GardenPages open={pagesOpen} page={page} letters={letters} onClose={closePages} onPick={(p) => { closePages(); onPageChange(p); }}
        size={getGardenTier(tier).label} onSize={onTier ? () => { closePages(); setSizing(true); } : null} />
      {onTier ? (
        <SelectSheet open={sizing} onClose={() => setSizing(false)} title="Image size" value={tier} options={gardenSizes()}
          sub={gardenSizesNote(PlatformBridge.isAndroid)} onChange={onTier} />
      ) : null}
    </div>
  );
}
