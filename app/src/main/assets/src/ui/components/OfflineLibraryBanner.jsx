/* "Not everything opens offline yet", with a Try again that downloads only what is missing (utils/offline-library.js).
   The app fetches what is missing by itself, so this comes only when that failed with the connection there.
   StorageHealthBanner draws it when it has nothing of its own to say. role="status": news, not an alarm. */

import { OfflineLibrary } from '../../utils/offline-library.js';
import { Notice } from './UiParts.jsx';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { deviceCopy } from '../../utils/device-word.js';

/**
 * A strip under the bar takes room in the page: it sets body.offline-strip-open and its height (--offline-strip-h), and
 * app.css makes that room.
 * The storage banner uses it too; the two never show together.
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
 * What Settings > Your Data says of the offline library.
 * @param {string} phase @returns {string}
 */
export function offlineLibraryWords(phase) {
  if (phase === 'complete' || phase === 'fixed') return '';   // the Ready pill says it
  if (phase === 'filling' || phase === 'retrying') return 'Being saved now. Leave the app open a little longer.';
  if (phase === 'incomplete' || phase === 'still' || phase === 'dismissed') return 'Not all of it is saved yet.';
  // intuit-fix #6: the worker has not answered yet (still saving on a first visit, or none here): say what follows
  return 'Saves by itself while you are online.';
}

/** The Settings line, with Retry while files are missing. */
export function OfflineLibraryStatus() {
  useStoreVersion(OfflineLibrary);
  React.useEffect(() => { OfflineLibrary.start(); }, []);
  const { phase } = OfflineLibrary.getState();
  const retry = phase === 'incomplete' || phase === 'still' || phase === 'dismissed';
  const words = offlineLibraryWords(phase);
  return !words ? null : (
    <span className="offline-library-status">
      {words}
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
