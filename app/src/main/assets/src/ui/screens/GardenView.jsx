/* ═══════════════════════════════════════════════════════════════════════
   GardenView — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { useNoAudioHere } from '../components/AudioPlayerBar.jsx';
import { ActionSheet, SelectSheet } from '../components/SelectField.jsx';
import { EmptyState, UiButton, ValueTool } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { deviceCopy } from '../../utils/device-word.js';
import { createPageEngine } from '../pager/page-engine.js';
import { prefersReducedMotion } from '../../utils/reduced-motion.js';
import { gardenMayCrawl, gardenSizes, gardenSizesNote, getGardenTier } from '../../utils/garden.js';

/** The − and + buttons (WS6, mock g-page): one step of zoom about the picture's centre. */
const ZOOM_STEP = 1.5;

export const GARDEN_CRAWL_DELAY = 500;
const MAX_ZOOM = 5;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_ZOOM = 2.5;
/** How long after a turn its page is said (Android drops words that come in the moment of the press). */
const SAY_MS = 400;

/** One picture on the strip: itself, "Loading page N…" until it is there, and a way to ask again when it did not come.
 *  @param {{ page: number, slot: number, tier: string, on: boolean, imgRef: any, onFailed: (failed: boolean) => void }} props
 *    on: the picture being looked at; the others stand beside it, out of view and out of a screen reader's way */
const GardenSlide = React.memo(function GardenSlide(/** @type {any} */ { page, slot, tier, on, imgRef, onFailed }) {
  const [state, setState] = React.useState(() => (gardenIsCached(page, tier) ? 'shown' : 'loading'));
  // UX: retry counter on the <img> key, so a retry REMOUNTS the img and the browser issues a fresh request for the same URL.
  const [tick, setTick] = React.useState(0);
  // UX: Garden is the app's ONE network feature — a failed page must not dead-end. The retry first evicts the stale FAILED
  // preload entry (gardenPreload no-ops while it lingers, so neither the crawl nor the look-ahead would ever fetch it again).
  const retry = () => {
    delete gardenImageCache[gardenCacheKey(page, tier)];
    setState('loading');
    setTick((t) => t + 1);
  };
  // One that failed while it stood beside is asked for again when the reader comes to it.
  const was = React.useRef(on);
  React.useEffect(() => {
    if (on && !was.current && state === 'failed') retry();
    was.current = on;
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps -- arriving is what asks again, not failing
  React.useEffect(() => { if (on) onFailed(state === 'failed'); }, [on, state, onFailed]);
  return (
    <div className={'garden-slide' + (on ? ' is-on' : '')} style={{ left: slot * 100 + '%' }} aria-hidden={on ? undefined : true}>
      {state === 'shown' ? null : (
        <div className="garden-loading">
          {on && state === 'failed' ? (
            // WS6 (mock g-fail): the one failed-page state, an empty state with Try again; the bars stay.
            <EmptyState icon="img" title={`Page ${page} didn’t load`}
              text={PlatformBridge.isAndroid ? deviceCopy("Check your connection, then try again. The pages you have seen stay on this phone.") : 'The photographs come from the internet. Check your connection, then try again.'}
              action={{ label: "Try again", onClick: retry }} />
          ) : (
            <div className="garden-loading-text">{`Loading page ${page}…`}</div>
          )}
        </div>
      )}
      <img
        ref={on ? imgRef : null}
        key={tick}
        src={gardenUrl(page, tier)}
        alt={`Garden page ${page}`}
        className="garden-page-img"
        style={{ opacity: state === 'shown' ? 1 : 0, transition: "opacity 0.3s" }}
        onLoad={() => setState('shown')}
        onError={() => setState('failed')}
      />
    </div>
  );
});

/**
 * @param {{ page: number, onPageChange: (page: number) => void, onBack: () => void, tier: string, onTier?: (tier: string) => void,
 *   after?: import('../pager/page-ends.js').End | null }} props
 *   after  on the last picture: the page the reading order goes on to
 */
export function GardenView({ page, onPageChange, onBack, tier, onTier, after = null }) {
  // No audio in the Garden (Corbin 2026-10-22 23:5x): entering pauses the player where it is.
  useNoAudioHere();
  const [failed, setFailed] = React.useState(false);   // the picture being looked at did not load: nothing to zoom
  const [jumpMode, setJumpMode] = React.useState(false);
  const [sizing, setSizing] = React.useState(false);   // the image sizes, from the pages sheet
  const [jumpInput, setJumpInput] = React.useState("");
  const jumpRef = React.useRef(null);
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
     The pictures stand side by side on a strip, picture `base` at its start; the finger, the arrows and the keys all end
     in the engine, which slides the strip and then says where the reader is (turned). A page the app itself goes to
     ("Go to a page", the remembered page) starts the strip anew at that picture. After the last picture stands the name of
     what the reading order goes on to. */
  const stripRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const [strip, setStrip] = React.useState({ base: page });
  const [headed, setHeaded] = React.useState(page);   // where a quick run of turns has got to, ahead of `page`
  const last = GARDEN_TOTAL + (after ? 1 : 0);
  const lo = Math.max(1, Math.min(page, headed) - 1);
  const hi = Math.min(last, Math.max(page, headed) + 1);
  const now = React.useRef({ base: strip.base, lo, hi, last });
  now.current = { base: strip.base, lo, hi, last };
  const sent = React.useRef(/** @type {number[]} */ ([]));   // the pages the engine has told the app of
  const [engine] = React.useState(() => createPageEngine({
    strip: () => stripRef.current,
    width: () => (stripRef.current ? stripRef.current.getBoundingClientRect().width : window.innerWidth),
    instant: prefersReducedMotion,
    selecting: () => false,
    mount(slot) {
      const p = now.current.base + slot;
      if (p < 1 || p > now.current.last) return false;
      if (p < now.current.lo || p > now.current.hi) ReactDOM.flushSync(() => setHeaded(p));
      return true;
    },
    turned(slot) {
      const p = now.current.base + slot;
      if (p > GARDEN_TOTAL) { if (afterRef.current) afterRef.current.onClick(); return; }
      sent.current.push(p);
      onPageChangeRef.current(p);
    },
    rested(slot) {
      setHeaded(now.current.base + slot);
      // A picture left while it was zoomed goes back to its whole self once it is out of view.
      if (stripRef.current) for (const el of /** @type {NodeListOf<HTMLElement>} */ (stripRef.current.querySelectorAll('.garden-slide:not(.is-on) .garden-page-img'))) { el.style.transform = ''; el.style.willChange = ''; }
    },
    moving(on) { if (stripRef.current) stripRef.current.classList.toggle('is-moving', on); },
  }));
  const shownRef = React.useRef(page);
  React.useLayoutEffect(() => {
    if (shownRef.current === page) return;
    shownRef.current = page;
    const i = sent.current.indexOf(page);
    if (i >= 0) { sent.current.splice(0, i + 1); return; }
    sent.current = [];
    setStrip({ base: page });
    setHeaded(page);
  }, [page]);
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
    tapStartX: 0, tapStartY: 0,
    lastTapTime: 0, lastTapX: 0, lastTapY: 0,
  });

  const applyZoom = React.useCallback(() => {
    const el = imgElRef.current;
    if (!el) return;
    const { scale, tx, ty } = zoomState.current;
    if (scale <= 1) {
      el.style.transform = '';
      el.style.willChange = '';
    } else {
      el.style.willChange = 'transform';
      el.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    }
  }, []);

  const clampZoom = React.useCallback(() => {
    const z = zoomState.current;
    const container = imgAreaRef.current;
    const img = imgElRef.current;
    if (!container || !img || z.scale <= 1) { z.tx = 0; z.ty = 0; return; }
    const cw = container.clientWidth;
    const ch = container.clientHeight;
    const ew = img.clientWidth;
    const eh = img.clientHeight;
    if (!ew || !eh) return;
    const maxTx = Math.max(0, (ew * z.scale - cw) / 2);
    const maxTy = Math.max(0, (eh * z.scale - ch) / 2);
    z.tx = Math.max(-maxTx, Math.min(maxTx, z.tx));
    z.ty = Math.max(-maxTy, Math.min(maxTy, z.ty));
  }, []);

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
    const z = zoomState.current;
    z.scale = 1; z.tx = 0; z.ty = 0;
    gestureState.current.active = false;
    gestureState.current.type = null;
    applyZoom();
  }, [page, tier, applyZoom]);

  // Priority preload: current page + a per-tier look-ahead (immediate, no throttle).
  // PERF-2: the ahead count scales DOWN for higher-res tiers so a burst of huge Ultra
  // decodes can't spike memory; it's bounded so the priority window fits the LRU cap.
  React.useEffect(() => {
    gardenPreload(page, tier);
    const ahead = gardenTierLimits(tier).ahead;
    for (let i = page + 1; i <= Math.min(page + ahead, GARDEN_TOTAL); i++) {
      gardenPreload(i, tier);
    }
  }, [page, tier]);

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

  // Focus jump input when it opens
  React.useEffect(() => {
    if (jumpMode && jumpRef.current) jumpRef.current.focus();
  }, [jumpMode]);

  const goNext = () => { engine.turn('next'); };
  const goPrev = () => { engine.turn('prev'); };
  // The arrow keys turn the page here too (the reading pages' are hooks/use-desktop-keyboard.js), but not under an open sheet.
  React.useEffect(() => {
    if (jumpMode || sizing) return undefined;
    const onKey = (/** @type {KeyboardEvent} */ e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') engine.turn(e.key === 'ArrowRight' ? 'next' : 'prev');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, jumpMode, sizing]);

  // WS6 (mock g-jump): "Go to a page" is a labelled sheet; it opens on this page and closes by Go, its x, Back or the scrim.
  const openJump = () => { setJumpInput(String(page)); setJumpMode(true); };
  const closeJump = React.useCallback(() => { setJumpMode(false); setJumpInput(""); }, []);
  // Full screen (mock g-page): the bars step aside for the picture; one small button brings them back.
  const [bare, setBare] = React.useState(false);
  // The button that was pressed goes with its bar: the one that takes it back has the focus then, and the other way about.
  const fullRef = React.useRef(/** @type {HTMLButtonElement | null} */ (null));
  const unbareRef = React.useRef(/** @type {HTMLButtonElement | null} */ (null));
  const wasBare = React.useRef(false);
  React.useLayoutEffect(() => {
    if (wasBare.current === bare) return;
    wasBare.current = bare;
    const to = bare ? unbareRef.current : fullRef.current;
    if (to) to.focus({ preventScroll: true });
  }, [bare]);

  // A turned page is said ("Page 2 of 209"), a beat after the press, when the voice has done with the button, and gone
  // again so it is no stop of its own. Not while the page pill has the focus: that says it by its name.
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
    const say = setTimeout(() => { if (document.activeElement !== pillRef.current) setSaid(`Page ${page} of ${GARDEN_TOTAL}`); }, SAY_MS);
    const unsay = setTimeout(() => setSaid(''), SAY_MS + 3000);
    return () => { clearTimeout(say); clearTimeout(unsay); };
  }, [page]);

  const handleJump = () => {
    const n = parseInt(jumpInput, 10);
    if (n >= 1 && n <= GARDEN_TOTAL) onPageChange(n);
    setJumpMode(false);
    setJumpInput("");
  };

  // Pinch-zoom, pan, double-tap, and wheel zoom — all via CSS transform.
  // Replaces the old WebView zoom (setZoomEnabled/resetZoom bridge calls)
  // which couldn't reliably reset scale on page navigation.
  React.useEffect(() => {
    const area = imgAreaRef.current;
    if (!area) return;

    const onTouchStart = (e) => {
      const g = gestureState.current;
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
        const rect = area.getBoundingClientRect();
        g.midX = (a.clientX + b.clientX) / 2 - rect.left - rect.width / 2;
        g.midY = (a.clientY + b.clientY) / 2 - rect.top - rect.height / 2;
      } else if (e.touches.length === 1) {
        g.tapStartX = e.touches[0].clientX;
        g.tapStartY = e.touches[0].clientY;
        if (zoomState.current.scale > 1) {
          e.preventDefault();
          g.active = true;
          g.type = 'pan';
          g.panStartX = e.touches[0].clientX;
          g.panStartY = e.touches[0].clientY;
          g.startTx = zoomState.current.tx;
          g.startTy = zoomState.current.ty;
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
        const rect = area.getBoundingClientRect();
        const midX = (a.clientX + b.clientX) / 2 - rect.left - rect.width / 2;
        const midY = (a.clientY + b.clientY) / 2 - rect.top - rect.height / 2;
        const newScale = Math.max(1, Math.min(MAX_ZOOM, g.startScale * (dist / g.startDist)));
        z.tx = midX - (g.midX - g.startTx) * (newScale / g.startScale);
        z.ty = midY - (g.midY - g.startTy) * (newScale / g.startScale);
        z.scale = newScale;
        clampZoom();
        applyZoom();
      } else if (g.type === 'pan' && e.touches.length === 1) {
        e.preventDefault();
        z.tx = g.startTx + (e.touches[0].clientX - g.panStartX);
        z.ty = g.startTy + (e.touches[0].clientY - g.panStartY);
        clampZoom();
        applyZoom();
      }
    };

    const onTouchEnd = (e) => {
      const g = gestureState.current;
      const z = zoomState.current;
      engine.end(e);

      if (g.type === 'pinch' && z.scale < 1.05) {
        z.scale = 1; z.tx = 0; z.ty = 0;
        applyZoom();
      }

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
              if (z.scale > 1) {
                z.scale = 1; z.tx = 0; z.ty = 0;
              } else {
                const rect = area.getBoundingClientRect();
                const pcx = t.clientX - rect.left - rect.width / 2;
                const pcy = t.clientY - rect.top - rect.height / 2;
                z.scale = DOUBLE_TAP_ZOOM;
                z.tx = pcx * (1 - DOUBLE_TAP_ZOOM);
                z.ty = pcy * (1 - DOUBLE_TAP_ZOOM);
                clampZoom();
              }
              applyZoom();
              g.lastTapTime = 0;
            } else {
              g.lastTapTime = now;
              g.lastTapX = t.clientX;
              g.lastTapY = t.clientY;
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
        if (z.scale > 1) {
          g.type = 'pan';
          g.panStartX = e.touches[0].clientX;
          g.panStartY = e.touches[0].clientY;
          g.startTx = z.tx;
          g.startTy = z.ty;
        }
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

    const onWheel = (e) => {
      e.preventDefault();
      const z = zoomState.current;
      const rect = area.getBoundingClientRect();
      const pcx = e.clientX - rect.left - rect.width / 2;
      const pcy = e.clientY - rect.top - rect.height / 2;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const newScale = Math.max(1, Math.min(MAX_ZOOM, z.scale * factor));
      if (newScale !== z.scale) {
        z.tx = pcx - (pcx - z.tx) * (newScale / z.scale);
        z.ty = pcy - (pcy - z.ty) * (newScale / z.scale);
        z.scale = newScale;
      }
      if (z.scale < 1.02) { z.scale = 1; z.tx = 0; z.ty = 0; }
      clampZoom();
      applyZoom();
    };

    area.addEventListener('touchstart', onTouchStart, { passive: false });
    area.addEventListener('touchmove', onTouchMove, { passive: false });
    area.addEventListener('touchend', onTouchEnd);
    area.addEventListener('touchcancel', onTouchCancel);
    area.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      area.removeEventListener('touchstart', onTouchStart);
      area.removeEventListener('touchmove', onTouchMove);
      area.removeEventListener('touchend', onTouchEnd);
      area.removeEventListener('touchcancel', onTouchCancel);
      area.removeEventListener('wheel', onWheel);
    };
  }, [applyZoom, clampZoom, engine]);

  // The − and + buttons: the pinch's own zoom, about the centre, in steps.
  const zoomBy = (/** @type {number} */ f) => {
    const z = zoomState.current;
    const ns = Math.max(1, Math.min(MAX_ZOOM, z.scale * f));
    if (ns === z.scale) return;
    z.tx *= ns / z.scale; z.ty *= ns / z.scale; z.scale = ns < 1.02 ? 1 : ns;
    clampZoom();
    applyZoom();
  };
  const scrubValue = jumpInput === "" ? page : Math.min(GARDEN_TOTAL, Math.max(1, parseInt(jumpInput, 10) || page));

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
          {Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map((p) => (p > GARDEN_TOTAL ? (
            <div key="after" className="garden-slide garden-slide-after" style={{ left: (p - strip.base) * 100 + '%' }} aria-hidden="true">
              {after ? <p><span>{after.label}</span>{after.title}</p> : null}
            </div>
          ) : (
            <GardenSlide key={tier + '-' + p} page={p} slot={p - strip.base} tier={tier} on={p === page} imgRef={imgElRef} onFailed={setFailed} />
          )))}
        </div>
      </div>

      <div className="ws1-sr-only" aria-live="polite">{said}</div>
      <div className="garden-bottom-bar">
        {after ? <button type="button" className="garden-after" onClick={after.onClick}><span className="garden-after-words"><small>{after.label}</small>{after.title}</span><UiIcon name="chev" size="sm" /></button> : null}
        <div className="garden-ctl">
          <button className="garden-arrow-btn" onClick={goPrev} disabled={page <= 1} title="Previous page" aria-label="Previous page">
            <UiIcon name="back" />
          </button>
          <button ref={pillRef} className="garden-page-counter" onClick={openJump} aria-label={`Page ${page} of ${GARDEN_TOTAL}: go to a page`}>
            {`Page ${page} of ${GARDEN_TOTAL}`}
            <UiIcon name="down" size="sm" className="garden-page-chevron" />
          </button>
          <button className="garden-arrow-btn" onClick={goNext} disabled={page >= GARDEN_TOTAL && !after} title="Next page" aria-label="Next page">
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

      <ActionSheet open={jumpMode} onClose={closeJump} title="Go to a page" className="garden-jump-sheet">
        <form className="garden-jump-form" onSubmit={(e) => {e.preventDefault();handleJump();}}>
          <div className="garden-jump-row">
            <label className="ui-field is-square garden-jump-field">
              <input
                ref={jumpRef}
                type="number"
                min="1"
                max={GARDEN_TOTAL}
                className="garden-jump-input"
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                placeholder={String(page)}
                aria-label="Go to page"
              />
              <span className="garden-jump-hint">of {GARDEN_TOTAL}</span>
            </label>
            <UiButton kind="primary" type="submit" className="garden-jump-go">Go</UiButton>
          </div>
          {/* The scrubber (10-22 sweep, Discovery views 2): drag across the 209 pages and the number follows;
              Go goes there, so a drag fetches no page on the way. */}
          <input type="range" className="garden-jump-scrub" min="1" max={GARDEN_TOTAL} step="1"
            value={scrubValue}
            onChange={(e) => setJumpInput(e.target.value)}
            onKeyDown={(e) => {if (e.key === "Enter") {e.preventDefault();handleJump();}}}
            aria-label="Page" aria-valuetext={`Page ${scrubValue} of ${GARDEN_TOTAL}`} />
          <div className="garden-jump-ends" aria-hidden="true"><span>1</span><span>Drag to flip through</span><span>{GARDEN_TOTAL}</span></div>
        </form>
        {onTier ? (
          <div className="garden-size">
            <span>Image size</span>
            <ValueTool name="Image size" value={getGardenTier(tier).label} onClick={() => { closeJump(); setSizing(true); }} />
          </div>
        ) : null}
      </ActionSheet>
      {onTier ? (
        <SelectSheet open={sizing} onClose={() => setSizing(false)} title="Image size" value={tier} options={gardenSizes()}
          sub={gardenSizesNote(PlatformBridge.isAndroid)} onChange={onTier} />
      ) : null}
    </div>
  );
}
