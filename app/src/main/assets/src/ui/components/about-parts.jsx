/* What About, Settings and the What's new sheet share. versionWords is the short form of useBuildInfo; LinkRow is a
   list row that is a real link. */

import { deviceCopy } from '../../utils/device-word.js';
import { UiIcon } from './UiIcon.jsx';

/**
 * The running build and the published one: asked once, again on refresh(true) (Check for updates); the third gets the
 * new one (Update).
 * @returns {[any, (byHand?: boolean) => Promise<void>, () => Promise<void>]}
 */
export function useBuildInfo() {
  const [buildInfo, setBuildInfo] = React.useState(/** @type {any} */ ({ state: 'loading', running: null, server: null }));
  // byHand: he pressed Check for updates: the answer waits CHECK_HOLD_MS, so "Checking…" is seen, and carries
  // checkedAt.
  const refresh = React.useCallback(async (byHand = false) => {
    const t0 = Date.now();
    setBuildInfo((/** @type {any} */ b) => ({ ...b, state: 'loading' }));
    const next = await readBuildInfo();
    if (byHand) {
      const rest = CHECK_HOLD_MS - (Date.now() - t0);
      if (rest > 0) await new Promise((r) => setTimeout(r, rest));
      next.checkedAt = Date.now();
    }
    setBuildInfo(next);
  }, []);
  const update = React.useCallback(async () => {
    setBuildInfo((/** @type {any} */ b) => ({ ...b, updating: true, failed: false }));
    if (!await takeUpdate()) setBuildInfo((/** @type {any} */ b) => ({ ...b, updating: false, failed: true }));
  }, []);
  React.useEffect(() => { void refresh(); }, [refresh]);
  return [buildInfo, refresh, update];
}

const CHECK_HOLD_MS = 600;

/**
 * What this page runs, what the server has, and whether a new worker waits. Only looks; takeUpdate (build-version.js)
 * acts.
 */
async function readBuildInfo() {
  // bundle-b's globals: absent where there are no stores (the tests)
  const running = (typeof getBuildVersion === 'function') ? await getBuildVersion() : null;
  if (!running) {
    // No service worker to ask: the Android WebView, or a first visit. In the APK './service-worker.js' is the
    // INSTALLED build's own, so it goes into `running`; on the web it describes the server, not this page.
    const isAndroid = typeof PlatformBridge !== 'undefined' && !!PlatformBridge && !!PlatformBridge.isAndroid;
    const installed = (isAndroid && typeof fetchServerBuildVersion === 'function')
      ? await fetchServerBuildVersion()
      : null;
    return installed
      ? { state: 'installed', running: installed, server: null }
      : { state: 'no-sw', running: null, server: null };
  }
  const server = (typeof fetchServerBuildVersion === 'function') ? await fetchServerBuildVersion() : null;
  let waiting = false;
  try {
    const reg = (typeof navigator !== 'undefined' && navigator.serviceWorker) ? await navigator.serviceWorker.getRegistration() : null;
    waiting = !!(reg && reg.waiting);
  } catch (_e) { /* no registration to read: no waiting worker to report */ }
  return { state: 'ok', running, server, waiting };
}

/** "Version 1.0.2", the verdict, "Build fceb645278 · corpus c77"; `update`: a newer one is there. @param {any} b */
export function versionWords(b) {
  const isAndroid = typeof PlatformBridge !== 'undefined' && !!PlatformBridge && !!PlatformBridge.isAndroid;
  if (!b || b.state === 'loading') return { title: 'Version', line: 'Checking…', build: '' };
  if (b.state === 'no-sw' || !b.running) {
    return { title: 'Version', build: '',
      line: isAndroid ? 'New versions come as an update you install.' : 'It doesn’t open offline yet.' };
  }
  const m = /^v([\d.]+)-([0-9a-f]+)$/.exec(String(b.running.cacheVersion || ''));
  const title = 'Version ' + (m ? m[1] : String(b.running.cacheVersion || 'unknown'));
  const build = [m ? 'Build ' + m[2] : '', b.running.corpusVersion ? 'corpus ' + b.running.corpusVersion : ''].filter(Boolean).join(' · ');
  let line, update = false;
  // 'Up to date' only when the server answered this time (fetchServerBuildVersion: no-store, null on any failure).
  const fresh = b.checkedAt ? ' · checked just now' : '';
  // Android: the installed build answers for itself, so nothing was checked; the line never says it was (hub 11-15).
  if (b.state === 'installed') line = deviceCopy('Installed on this phone. New versions come as an update you install.');
  else if (b.updating) line = 'Updating…';
  else if (b.failed) { line = 'Couldn’t update. Try again.'; update = true; }
  else if (!b.server && !b.waiting) line = 'Couldn’t check for an update' + (b.checkedAt ? ' · tried just now' : '');
  else if (!b.waiting && b.server.cacheVersion === b.running.cacheVersion) line = 'You have the newest version' + fresh;
  else { line = 'There is an update.'; update = true; }
  return { title, line, build, update };
}

/** At the largest text the site's address takes two lines: it breaks between words, not one letter short. @param {string} t */
export const addressLines = (t) => { const p = t.split(/(?=of ?truth\.com)|(?=truth\.com)/i); return p.length > 1 ? <span className="about-whole">{p.map((w, i) => <React.Fragment key={w}>{i ? <wbr /> : null}{w}</React.Fragment>)}</span> : t; };

/** A list row that is a link out (opens in the browser). @param {{ href: string, title: string, meta?: string }} props */
export function LinkRow({ href, title, meta }) {
  return (
    <div className="ui-row no-lead ws3-link-row">
      <a className="ui-row-main" href={href} target="_blank" rel="noopener noreferrer">
        <span className="ui-row-text">
          <span className="ui-row-title">{addressLines(title)}</span>
          {meta ? <span className="ui-row-meta">{meta}</span> : null}
        </span>
        <UiIcon name="out" className="ui-row-chev" />
      </a>
    </div>
  );
}

/** Where the Volumes come from, in Timothy's words (2026-12-30: "Source: TheVolumesofTruth.com"): the one row that says it. */
export const SourceRow = () => <LinkRow href="https://www.thevolumesoftruth.com" title="TheVolumesofTruth.com" meta="Source" />;

/** FSET (ab-new): the small "Version 1.0.2" under a sheet's title; nothing until the build is known. */
export function VersionLine() {
  const [b] = useBuildInfo();
  const v = versionWords(b);
  return v.title !== 'Version' ? <p className="ui-sheet-sub">{v.title}</p> : null;
}
