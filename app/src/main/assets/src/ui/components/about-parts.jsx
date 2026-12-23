/* ═══════════════════════════════════════════════════════════════════════
   about-parts — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   WS3 settings (ab-about, ab-new): what About, Settings and the What's new
   sheet share. useBuildInfo asks the running build and the published one
   (moved here from SettingsScreen, unchanged); versionWords is About's
   short form of it; LinkRow is a list row that is a real link. */

import { deviceCopy } from '../../utils/device-word.js';
import { UiIcon } from './UiIcon.jsx';

/** The running build and the published one, asked once per mount and again on refresh(true) (Check for updates). @returns {[any, (byHand?: boolean) => Promise<void>]} */
export function useBuildInfo() {
  const [buildInfo, setBuildInfo] = React.useState(/** @type {any} */ ({ state: 'loading', running: null, server: null }));
  // byHand: the reader pressed Check for updates (hub 11-15: the tap changed nothing a reader could see). The answer
  // waits CHECK_HOLD_MS so "Checking…" is seen, and carries checkedAt so the line says it is fresh.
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
  React.useEffect(() => { void refresh(); }, [refresh]);
  return [buildInfo, refresh];
}

const CHECK_HOLD_MS = 600;

/** What this page runs, what the server publishes, and whether a new worker already waits (read only: nothing here
    asks for, installs or applies an update; sw-register's update path decides that). */
async function readBuildInfo() {
  // typeof guards: these three live in bundle-b and reach bundle-d as ambient globals, so they are absent in any
  // host that renders without the stores bundle (the vitest harness does exactly that).
  const running = (typeof getBuildVersion === 'function') ? await getBuildVersion() : null;
  if (!running) {
    // No service worker to ask: the Android WebView (assets ship inside the APK) or a first visit before the SW
    // has taken control. ANDROID: the APK ships its own assets/service-worker.js, and under WebViewAssetLoader the
    // relative './service-worker.js' that fetchServerBuildVersion fetches resolves to the INSTALLED build's own
    // copy, so it lands in `running`, not `server`. WEB: deliberately not given that fallback: off Android an
    // uncontrolled page is a first visit, and the deployed file describes the server, not this page.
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

/** About's words for a build: "Version 1.0.2", one line of verdict, "Build fceb645278 · corpus c77". @param {any} b */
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
  let line;
  // 'Up to date' only when the server answered this time (fetchServerBuildVersion: no-store, null on any failure).
  const fresh = b.checkedAt ? ' · checked just now' : '';
  // Android: the installed build answers for itself, so nothing was checked; the line never says it was (hub 11-15).
  if (b.state === 'installed') line = deviceCopy('Installed on this phone. New versions come as an update you install.');
  else if (b.waiting) line = 'An update is ready. Close the app and open it again to get it.';
  else if (!b.server) line = 'Couldn’t check for an update' + (b.checkedAt ? ' · tried just now' : '');
  else if (b.server.cacheVersion === b.running.cacheVersion) line = 'You have the newest version' + fresh;
  else line = 'There is an update. Close the app and open it again to get it.';
  return { title, line, build };
}

/** A list row that is a link out (opens in the browser). @param {{ href: string, title: string, meta?: string }} props */
export function LinkRow({ href, title, meta }) {
  return (
    <div className="ui-row no-lead ws3-link-row">
      <a className="ui-row-main" href={href} target="_blank" rel="noopener noreferrer">
        <span className="ui-row-text">
          {/* At the largest text the address takes two lines: it breaks between words, not one letter short. */}
          <span className="ui-row-title">{title.split(/(?=truth\.com)/).map((s, i) => <React.Fragment key={s}>{i ? <wbr /> : null}{s}</React.Fragment>)}</span>
          {meta ? <span className="ui-row-meta">{meta}</span> : null}
        </span>
        <UiIcon name="out" className="ui-row-chev" />
      </a>
    </div>
  );
}

/** FSET (ab-new): "Thirteen stops, about three minutes", the tour's length on its own. */
export function tourLength() {
  const t = typeof TourController !== 'undefined' ? TourController : null;
  if (!(t && typeof t.stopsWord === 'function' && typeof t.minutesWord === 'function')) return 'A short tour of the app';
  const w = String(t.stopsWord());
  return w.charAt(0).toUpperCase() + w.slice(1) + ' stops, about ' + t.minutesWord() + ' minutes';
}

/** FSET (ab-new): the small "Version 1.0.2" over a sheet's title; nothing until the build is known. */
export function VersionKicker() {
  const [b] = useBuildInfo();
  const v = versionWords(b);
  return v.title !== 'Version' ? <p className="ui-label ws3-new-kicker">{v.title}</p> : null;
}

/** The tour's length in words, as the Settings root says it. */
export function tourMeta() {
  const t = typeof TourController !== 'undefined' ? TourController : null;
  return t && typeof t.stopsWord === 'function' && typeof t.minutesWord === 'function'
    ? `A short tour: ${t.stopsWord()} stops, about ${t.minutesWord()} minutes` : 'A short tour of the app';
}
