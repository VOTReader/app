/* ═══════════════════════════════════════════════════════════════════════
   GardenView — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { useNoAudioHere } from '../components/AudioPlayerBar.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { EmptyState, UiButton } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { deviceCopy } from '../../utils/device-word.js';

/** The − and + buttons (WS6, mock g-page): one step of zoom about the picture's centre. */
const ZOOM_STEP = 1.5;

export const GARDEN_PRELOAD_AHEAD = 5; // default; the EFFECTIVE per-tier value is gardenTierLimits(tier).ahead (PERF-2)
export const GARDEN_CRAWL_DELAY = 500;
const MAX_ZOOM = 5;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_ZOOM = 2.5;
// UX4 — horizontal swipe flips the page (only when not zoomed). A real page
// flip needs a clear horizontal intent; the dy gate keeps a vertical drag or a
// diagonal pan from triggering it.
const SWIPE_MIN_DX = 60;
const SWIPE_MAX_DY = 45;
// Returns +1 (next), -1 (prev), or 0 (not a horizontal swipe). Exported for
// unit tests; the full GardenView render needs ~10 free globals, so the swipe
// decision is the unit worth pinning directly.
export function gardenSwipeDir(dx, dy) {
  if (Math.abs(dx) > SWIPE_MIN_DX && Math.abs(dy) < SWIPE_MAX_DY) return dx < 0 ? 1 : -1;
  return 0;
}

/**
 * @param {{ page: number, onPageChange: (page: number) => void, onBack: () => void, theme?: any, onThemeChange?: any, tier: string,
 *   after?: import('../pager/page-ends.js').End | null }} props
 *   after  on the last picture: the page the reading order goes on to
 */
export function GardenView({ page, onPageChange, onBack, theme: _theme, onThemeChange: _onThemeChange, tier, after = null }) {
  // No audio in the Garden (Corbin 2026-10-22 23:5x): entering pauses the player where it is.
  useNoAudioHere();
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState(false);
  // UX: retry counter, suffixed onto the <img> key so a retry REMOUNTS the
  // img and the browser issues a fresh request for the same URL.
  const [retryTick, setRetryTick] = React.useState(0);
  const [jumpMode, setJumpMode] = React.useState(false);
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
  const gestureState = React.useRef({
    active: false, type: null,
    // gap-garden-viewer-and-image-cache-5: true from the moment a 2nd finger
    // lands until the LAST finger lifts. tapStartX/Y is only ever written by
    // the single-finger touchstart branch, so once a pinch begins it goes
    // stale; without this flag, lifting the fingers one at a time (instead of
    // together) fell through to the swipe test with a real page still
    // registered as 'pinch', which then compared the last finger's lift
    // position against the FIRST finger's original touch-down point.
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

  // Reset error + zoom on page/tier change
  React.useEffect(() => {
    setError(false);
    setLoading(!gardenIsCached(page, tier));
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
  // different tier now).
  React.useEffect(() => {
    // PF5: skip the aggressive 209-page background warm on a metered / slow link
    // (Save-Data or 2g). The priority preload of current + ahead (above) still
    // runs, so the page in view is always loaded; far pages then load on demand.
    const conn = (typeof navigator !== 'undefined') && /** @type {any} */ (navigator).connection;
    if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))) return;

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

  const goNext = () => {if (page < GARDEN_TOTAL) onPageChange(page + 1); else if (after) after.onClick();};
  const goPrev = () => {if (page > 1) onPageChange(page - 1);};

  // UX: Garden is the app's ONE network feature — a failed page must not
  // dead-end on "Failed to load". The retry first evicts the stale FAILED
  // preload entry (gardenPreload no-ops while it lingers, so neither the
  // crawl nor the look-ahead would ever re-fetch this page), then remounts
  // the <img> via retryTick on its key to force a fresh request.
  const retryImage = () => {
    delete gardenImageCache[gardenCacheKey(page, tier)];
    setError(false);
    setLoading(true);
    setRetryTick((t) => t + 1);
  };

  // WS6 (mock g-jump): "Go to a page" is a labelled sheet; it opens on this page and closes by Go, its x, Back or the scrim.
  const openJump = () => { setJumpInput(String(page)); setJumpMode(true); };
  const closeJump = React.useCallback(() => { setJumpMode(false); setJumpInput(""); }, []);
  // Full screen (mock g-page): the bars step aside for the picture; one small button brings them back.
  const [bare, setBare] = React.useState(false);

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
      if (e.touches.length >= 2) g.wasMultiTouch = true;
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
        }
      }
    };

    const onTouchMove = (e) => {
      const g = gestureState.current;
      if (!g.active) return;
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

      if (g.type === 'pinch' && z.scale < 1.05) {
        z.scale = 1; z.tx = 0; z.ty = 0;
        applyZoom();
      }

      if (e.touches.length === 0) {
        // Read before clearing — this IS the "was this gesture ever a pinch"
        // check the swipe branch below gates on.
        const wasMultiTouch = g.wasMultiTouch;
        g.active = false;
        g.type = null;
        g.wasMultiTouch = false;

        if (e.changedTouches.length === 1) {
          const t = e.changedTouches[0];
          const moved = Math.hypot(t.clientX - g.tapStartX, t.clientY - g.tapStartY) > 10;
          if (!moved) {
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
            // UX4: a horizontal drag at scale 1 flips the page. Read pageRef +
            // the onPageChange ref (this effect attached once with a stale
            // closure). Clamp to [1, GARDEN_TOTAL] like the arrow buttons do.
            // gap-garden-viewer-and-image-cache-5: never a swipe candidate if
            // a second finger was ever involved (wasMultiTouch) — a pinch
            // whose fingers lift one at a time is not a swipe, however far
            // the last finger ended up from the stale tapStartX/Y.
            if (!wasMultiTouch && z.scale === 1) {
              const dir = gardenSwipeDir(t.clientX - g.tapStartX, t.clientY - g.tapStartY);
              if (dir) {
                const nx = pageRef.current + dir;
                if (nx >= 1 && nx <= GARDEN_TOTAL) onPageChangeRef.current(nx);
                else if (nx > GARDEN_TOTAL && afterRef.current) afterRef.current.onClick();
              }
            }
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
    const onTouchCancel = () => {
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
  }, [applyZoom, clampZoom]);

  // The − and + buttons: the pinch's own zoom, about the centre, in steps.
  const zoomBy = (/** @type {number} */ f) => {
    const z = zoomState.current;
    const ns = Math.max(1, Math.min(MAX_ZOOM, z.scale * f));
    if (ns === z.scale) return;
    z.tx *= ns / z.scale; z.ty *= ns / z.scale; z.scale = ns < 1.02 ? 1 : ns;
    clampZoom();
    applyZoom();
  };
  const failed = loading && error;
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
        <button className="garden-back-btn garden-full-btn" onClick={() => setBare(true)} title="Full screen" aria-label="Full screen">
          <UiIcon name="full" />
        </button>
      </div>
      {bare ? (
        <button className="garden-unbare-btn" onClick={() => setBare(false)} title="Leave full screen" aria-label="Leave full screen">
          <UiIcon name="full" size="sm" />
        </button>
      ) : null}

      <div className="garden-image-area" ref={imgAreaRef}>
        {loading && (
          <div className="garden-loading">
            {error ? (
              // WS6 (mock g-fail): the one failed-page state, an empty state with Try again; the bars stay.
              <EmptyState icon="img" title={`Page ${page} didn’t load`}
                text={PlatformBridge.isAndroid ? deviceCopy("Check your connection, then try again. The pages you have seen stay on this phone.") : 'Check your connection, then try again.'}
                action={{ label: "Try again", onClick: retryImage }} />
            ) : (
              <div className="garden-loading-text">{`Loading page ${page}…`}</div>
            )}
          </div>
        )}
        <img
          ref={imgElRef}
          key={`${tier}-${page}-${retryTick}`}
          src={gardenUrl(page, tier)}
          alt={`Garden page ${page}`}
          className="garden-page-img"
          style={{ opacity: loading ? 0 : 1, transition: "opacity 0.3s" }}
          onLoad={() => setLoading(false)}
          onError={() => {setLoading(true);setError(true);}}
        />
      </div>

      <div className="garden-bottom-bar">
        {after ? <button type="button" className="garden-after" onClick={after.onClick}><span>{after.label}</span>{after.title}<UiIcon name="chev" size="sm" /></button> : null}
        <div className="garden-ctl">
          <button className="garden-arrow-btn" onClick={goPrev} disabled={page <= 1} title="Previous page" aria-label="Previous page">
            <UiIcon name="back" />
          </button>
          <button className="garden-page-counter" onClick={openJump} aria-label={`Page ${page} of ${GARDEN_TOTAL}: go to a page`}>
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
      </ActionSheet>
    </div>
  );
}
