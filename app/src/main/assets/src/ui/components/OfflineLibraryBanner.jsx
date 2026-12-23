/* ═══════════════════════════════════════════════════════════════════════
   OfflineLibraryBanner — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   "Not everything opens offline yet", with a Try again that
   downloads only what is missing (B5, 2026-09-22). Subscribes to
   OfflineLibrary (utils/offline-library.js) through useSyncExternalStore
   and starts its once-per-load check on mount. The app fetches what is
   missing by itself, so the strip comes only when that did not work with
   the connection there (12-23: it stood over a newcomer's first letter
   with "91 files didn't download").

   It shares the top strip with StorageHealthBanner, which renders it only
   when it has no storage scenario of its own: data danger comes first.
   Same .sh-banner look (Codex mockup variant B, lanes/docs/out/b5-mockups.html),
   but role="status": a missing offline file is news, not an alarm.

   b5l (2026-09-23): variant B puts the strip IN the page, between the nav
   and the content. Fixed and unspaced, it covered the top 44 px of every
   page and the chapter arrows. Like the player bar and TourPrompt it now
   declares itself - body.offline-strip-open and its measured height in
   --offline-strip-h - and app.css opens that much room under the nav and
   moves the arrows below it.
   ═══════════════════════════════════════════════════════════════════════ */

import { OfflineLibrary } from '../../utils/offline-library.js';
import { Notice } from './UiParts.jsx';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { deviceCopy } from '../../utils/device-word.js';

/**
 * A strip under the top nav takes layout room while it shows: it declares body.offline-strip-open and its measured
 * height in --offline-strip-h, and app.css opens that much room under the page's nav. Shared with the storage banner
 * (cz3, 2026-10-05), which used to sit fixed over the nav and hide Back and Home; the two never show together.
 * @param {boolean} shown
 */
export function useTopStrip(shown) {
  const ref = React.useRef(/** @type {HTMLDivElement|null} */ (null));
  React.useLayoutEffect(() => {
    if (!shown) return undefined;
    const root = document.documentElement;
    const measure = () => { const el = ref.current; const h = el ? el.getBoundingClientRect().height : 0; if (h) root.style.setProperty('--offline-strip-h', Math.ceil(h * 10) / 10 + 'px'); };
    document.body.classList.add('offline-strip-open');
    measure();
    const ro = typeof ResizeObserver !== 'undefined' && ref.current ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(ref.current);
    return () => { if (ro) ro.disconnect(); document.body.classList.remove('offline-strip-open'); root.style.removeProperty('--offline-strip-h'); };
  }, [shown]);
  return ref;
}

/** Both reasons a file stays away with the connection there: the line, and a full phone. */
const TRY = deviceCopy('Check your connection and the free space on this phone.');

/**
 * U09.5 (UX wave 3): what Settings > Your Data says of the offline library, standing (the banner only appears after a
 * download run, so a reader could not see whether the books would open on a plane).
 * @param {string} phase @returns {string}
 */
export function offlineLibraryWords(phase) {
  if (phase === 'complete' || phase === 'fixed') return 'Ready. Everything there is to read opens offline.';
  if (phase === 'filling' || phase === 'retrying') return deviceCopy('Being saved on this phone now. Leave the app open a little longer.');
  if (phase === 'incomplete' || phase === 'still' || phase === 'dismissed') return deviceCopy('Not all of it is saved on this phone yet.');
  // intuit-fix #6: the worker has not answered yet (still saving on a first visit, or none here): say why and what follows
  return deviceCopy('Not checked yet. While it is online, the app saves everything there is to read on this phone.');
}

/** The Settings line, with Retry while files are missing. */
export function OfflineLibraryStatus() {
  useStoreVersion(OfflineLibrary);
  React.useEffect(() => { OfflineLibrary.start(); }, []);
  const { phase } = OfflineLibrary.getState();
  const retry = phase === 'incomplete' || phase === 'still' || phase === 'dismissed';
  return (
    <span className="offline-library-status">
      {phase === 'complete' || phase === 'fixed' ? 'Everything there is to read opens offline.' : offlineLibraryWords(phase)}
      {retry ? <>{' '}<button type="button" className="settings-clear-btn" onClick={() => { OfflineLibrary.retry(); }}>Try again</button></> : null}
    </span>
  );
}

/** FSET (st-data2): "Ready" as a pill at the Settings row's right, once every book is kept. */
export function OfflineLibraryReady() {
  useStoreVersion(OfflineLibrary);
  const { phase } = OfflineLibrary.getState();
  return phase === 'complete' || phase === 'fixed' ? <span className="ws3-pill is-ready">Ready</span> : null;
}

export function OfflineLibraryBanner() {
  useStoreVersion(OfflineLibrary);
  React.useEffect(() => { OfflineLibrary.start(); }, []);
  const { phase } = OfflineLibrary.getState();

  /** @type {{ lead: string, detail: string, retry: boolean, close: boolean } | null} */
  let view = null;
  if (phase === 'retrying') {
    view = { lead: 'Downloading the rest…', detail: '', retry: false, close: true };
  } else if (phase === 'fixed') {
    view = { lead: 'Everything there is to read opens offline now.', detail: '', retry: false, close: false };
  } else if (phase === 'still') {
    view = { lead: 'Not everything opens offline yet.', detail: TRY, retry: true, close: true };
  }
  const ref = useTopStrip(!!view);
  if (!view) return null;

  return (
    // WS6 (mock sy-notices): the one notice style, Retry at its right, the x only while it can go.
    <div className="sh-banner sh-banner-gold offline-library-banner" ref={ref}>
      <Notice icon="dl" inline title={view.lead.replace(/\.$/, '')} text={view.detail}
        actions={view.retry ? [{ label: 'Try again', onClick: () => { OfflineLibrary.retry(); } }] : []}
        onDismiss={view.close ? () => OfflineLibrary.dismiss() : undefined} />
    </div>
  );
}
