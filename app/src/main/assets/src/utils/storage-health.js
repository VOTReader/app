/* How safe the reader's data is in this browser or phone: the platform, the quota, whether the storage is kept, a tier
   (healthy, caution, warning, critical, readonly) and its risks, for the banner (useStorageHealth) and Settings. In
   bundle-b, through _entry-b.js.

   Looked at when the app starts, every five minutes in view, on coming back, and after a failed write. The stores tell
   it of failed and landed writes; it never imports a store. `subscribe` and `getVersion` are for useSyncExternalStore. */

// A tier that gets worse goes into the diagnostic log.
import { isEnded } from '../stores/storage-door.js';
import { DiagnosticLog } from './diagnostic-log.js';
import { PlatformBridge } from './platform-bridge.js';
import { showToast, hideToast } from './toast.js';
import { openYourData } from './your-data-link.js';
import { storeLabel } from './store-labels.js';
import { deviceCopy } from './device-word.js';
import { isQuotaError, spaceCount } from './disk-full.js';

/* ─── Constants ─────────────────────────────────────────────────────── */

const REFRESH_INTERVAL_MS = 300000;
const STALE_THRESHOLD_MS = 60000;
const CAUTION_PERCENT = 0.50;
const WARNING_PERCENT = 0.80;
const CRITICAL_PERCENT = 0.95;
const LOW_QUOTA_BYTES = 100 * 1024 * 1024;
// Free space this low is critical. Not the 50 MB limit of an import, which only happens to be the same number.
const CRITICAL_QUOTA_BYTES = 50 * 1024 * 1024;
const PRIVATE_SAFARI_QUOTA_HEURISTIC = 120 * 1024 * 1024;

/** @enum {string} */
const TIER = Object.freeze({
  HEALTHY:  'healthy',
  CAUTION:  'caution',
  WARNING:  'warning',
  CRITICAL: 'critical',
  READONLY: 'readonly',
});

/** @enum {string} */
const PLATFORM = Object.freeze({
  ANDROID_WEBVIEW: 'android-webview',
  SAFARI_TAB:      'safari-tab',
  SAFARI_PWA:      'safari-pwa',
  FIREFOX:         'firefox',
  CHROME:          'chrome',
  EDGE:            'edge',
  UNKNOWN:         'unknown',
});

/** @enum {string} */
const RISK = Object.freeze({
  SAFARI_7DAY:     'safari-7day',
  IOS_PWA_ISOLATE: 'ios-pwa-isolate',
  LOW_QUOTA:       'low-quota',
  CRITICAL_QUOTA:  'critical-quota',
  NOT_PERSISTED:   'not-persisted',
  PRIVATE_MODE:    'private-mode',
  WRITE_FAILED:    'write-failed',
  QUOTA_DECLINING: 'quota-declining',
});

/* ─── Types ─────────────────────────────────────────────────────────── */

/**
 * @typedef {{
 * tier: string,
 * platform: string,
 * quota: number | null,
 * usage: number | null,
 * persisted: boolean | null,
 * percentUsed: number | null,
 * remaining: number | null,
 * risks: string[],
 * privateModeLikely: boolean,
 * lastAssessedAt: number,
 * writeFailedThisSession: boolean,
 * writeFailKind: 'full' | 'closed' | 'other' | null,
 * safariGateBlocked: boolean,
 * storesDegraded: boolean,
 * versionTooNew: boolean,
 * dataMissing: { name: string, at: number, then: any, now: any, coming?: boolean } | null,
 * libraryElsewhere: 'changing' | 'changed' | null,
 * }} StorageHealthReport
 */

/** @type {StorageHealthReport} */
const _DEFAULT_REPORT = Object.freeze({
  tier: TIER.HEALTHY,
  platform: PLATFORM.UNKNOWN,
  quota: null,
  usage: null,
  persisted: null,
  percentUsed: null,
  remaining: null,
  risks: [],
  privateModeLikely: false,
  lastAssessedAt: 0,
  writeFailedThisSession: false,
  writeFailKind: null,
  safariGateBlocked: false,
  storesDegraded: false,
  versionTooNew: false,
  dataMissing: null,
  libraryElsewhere: null,
});

/* ─── Module state ──────────────────────────────────────────────────── */

/** @type {StorageHealthReport | null} */
let _report = null;
let _version = 0;
/** @type {Set<() => void> | null} */
let _listeners = null;
/** @type {string | null} */
let _platform = null;
let _writeFailedThisSession = false;
/**
 * Why the last write failed, so that the reader hears the true cause: 'full', 'closed' (the browser closed or cleared
 * the database: nothing saves until the app is opened again), 'other'.
 * @type {'full' | 'closed' | 'other' | null}
 */
let _writeFailKind = null;
/* A write failed as UnknownError: in Chrome that can be a full disk. The reader is told 'other', but the search index
   may give way for it (cached-store _giveWayForRoom). Not in the phone app, which knows its free space. */
let _unknownWriteFailure = false;
/** lw-data-9: the browser closed the database and it did not open again (data-safety's onBrowserClose listener). */
let _dbClosed = false;
/**
 * Who has a failed write not yet saved, by storage key ('' for what no store owns, a photo or memo). By name, or any
 * store's landed save would lift the banner while another's is still only in memory.
 * @type {Set<string>}
 */
let _failedWriters = new Set();
/** lw-data-7: the toast for a change refused because its store cannot be read. */
const UNREADABLE_TOAST_ID = 'vot-toast-unreadable';
/** @type {Set<string>} */
let _sessionDismissals = new Set();
/** @type {ReturnType<typeof setInterval> | null} */
let _refreshIntervalId = null;
let _lastAssessedAt = 0;
let _safariWarningShownThisSession = false;
let _safariGateBlocked = false;
/** The gesture the Safari gate held back; run when the warning is answered. @type {(() => void) | null} */
let _safariResume = null;
// A store could not be read yet and shows defaults: the banner says that the storage is slow.
let _storesDegraded = false;
/** review 12-03 data #5: a store's read was REFUSED (not just slow) since the stores last all loaded. */
let _storeOpenRefused = false;
/** data-3: the stores whose record is broken (cannot be read at all), by store name. @type {string[]} */
let _storesUnreadable = [];
/** lw-data-7: when each unreadable store last said a change there was refused (the toast's cooldown, per store). */
/** @type {Record<string, number>} */
let _lastUnreadableToastAt = {};
// A newer VOTReader upgraded the database: this build can never open it. Never clears in a session.
let _versionTooNew = false;
/** datasafe 10-05: the library looks much smaller than its newest automatic snapshot
 *  (utils/data-safety.js) - { name, at, then, now } - or null. */
/** @type {{ name: string, at: number, then: any, now: any } | null} */
let _dataMissing = null;
/**
 * Another tab is changing or has changed the library: this one's saves are held, and it should reload
 * (utils/other-tabs.js).
 */
/** @type {'changing' | 'changed' | null} */
let _libraryElsewhere = null;
/** @type {Promise<StorageHealthReport> | null} */
let _assessInFlight = null;
/** The assessment under way has read the flags already: who comes now must start a new one, or the banner stays up. */
let _assessPublished = false;
/** @type {(() => void) | null} */
let _visibilityHandler = null;

/**
 * For tests, in place of navigator.storage.
 * @type {{ estimate?: () => Promise<any>, persisted?: () => Promise<boolean>, persist?: () => Promise<boolean> } | null}
 */
let _storageApiOverride = null;

/**
 * Test-only override for the installed-PWA / standalone check. null = detect
 * for real (display-mode media query + navigator.standalone).
 * @type {boolean | null}
 */
let _standaloneOverride = null;

/**
 * Guards _ensurePersistence so concurrent assess/resume cycles don't fire
 * overlapping persist() calls. Self-clears in a finally.
 */
let _persistInFlight = false;

/* ─── Internal helpers ──────────────────────────────────────────────── */

function _bump() {
  _version += 1;
  if (!_listeners) return;
  for (const cb of _listeners) {
    try { cb(); } catch (e) { console.warn('StorageHealth subscriber threw', e); }
  }
}

function _getStorageApi() {
  if (_storageApiOverride) return _storageApiOverride;
  var nav = (typeof navigator !== 'undefined') ? navigator : null;
  return (nav && nav.storage) || null;
}

/**
 * Asked once a session.
 * @param {string} [uaOverride]  test-only UA string injection
 * @returns {string}
 */
function _detectPlatform(uaOverride) {
  if (typeof window === 'undefined') return PLATFORM.UNKNOWN;
  if (PlatformBridge.isAndroid) return PLATFORM.ANDROID_WEBVIEW;

  var ua = uaOverride || ((typeof navigator !== 'undefined' && navigator.userAgent) || '');

  // Real Safari only: other browsers and in-app views on an iPhone carry "Safari" too, and would get its warning.
  // What is not sure is UNKNOWN, which says nothing.
  var NON_SAFARI = /(Chrome|Chromium|Edg|EdgiOS|CriOS|FxiOS|OPR|OPiOS|OPT|SamsungBrowser|DuckDuckGo|Ddg|YaBrowser|GSA|FBAN|FBAV|FB_IAB|Instagram|Line|MicroMessenger|HuaweiBrowser|MiuiBrowser)/i;
  var isSafari = /AppleWebKit/.test(ua) && /Safari/.test(ua) && !NON_SAFARI.test(ua);
  if (isSafari) {
    if (/** @type {any} */ (navigator).standalone === true) return PLATFORM.SAFARI_PWA;
    return PLATFORM.SAFARI_TAB;
  }

  if (/Edg(iOS)?\//.test(ua)) return PLATFORM.EDGE;
  if (/Firefox\//.test(ua)) return PLATFORM.FIREFOX;
  if (/Chrome\//.test(ua)) return PLATFORM.CHROME;

  return PLATFORM.UNKNOWN;
}

/**
 * Installed (any engine): then the storage is not cleared for being unused. matchMedia can be missing, and
 * navigator.standalone is the iPhone's.
 * @returns {boolean}
 */
function _isStandalone() {
  if (_standaloneOverride !== null) return _standaloneOverride;
  if (typeof window === 'undefined') return false;
  try {
    var mm = window.matchMedia;
    if (typeof mm === 'function') {
      if (mm('(display-mode: standalone)').matches) return true;
      if (mm('(display-mode: window-controls-overlay)').matches) return true;
      if (mm('(display-mode: minimal-ui)').matches) return true;
      if (mm('(display-mode: fullscreen)').matches) return true;
    }
  } catch (_e) { /* matchMedia unavailable/buggy — fall through */ }
  try {
    if (/** @type {any} */ (navigator).standalone === true) return true;
  } catch (_e) { /* navigator.standalone access threw — ignore */ }
  return false;
}

/**
 * Where persist() asks the reader, so that a button helps: Firefox. Chromium decides by itself, and in Safari only the
 * Home Screen helps.
 * @param {string} platform
 * @returns {boolean}
 */
function _persistRequiresPrompt(platform) {
  return platform === PLATFORM.FIREFOX;
}

/**
 * Where persist() never asks, so that it may be tried unseen: Chromium, and Safari's app on the Home Screen or in the
 * Dock, whose storage WebKit then leaves out of its clearing when the phone runs full. Not a Safari tab, where WebKit
 * says no. Not the phone app, where nothing is cleared.
 *
 * SAFARI'S CLEARING (played on iOS 26.5 on 2027-01-01, and so in WebKit's ResourceLoadStatisticsStore.cpp since Safari
 * 16): a site in a tab loses all it stored, the service worker too, after 30 days of Safari use without a tap on it; 7
 * when he came by a marked link (?fbclid=…) from a site Safari takes for a tracker. An open tab is not spared. The app
 * on the Home Screen or in the Dock is.
 * @param {string} platform
 * @returns {boolean}
 */
function _persistIsSilent(platform) {
  return platform === PLATFORM.CHROME || platform === PLATFORM.EDGE || platform === PLATFORM.SAFARI_PWA
    || (platform === PLATFORM.SAFARI_TAB && _isStandalone());
}

/**
 * The tier, from the numbers alone.
 * @param {number | null} quota
 * @param {number | null} usage
 * @param {boolean} persisted
 * @param {string} platform
 * @param {boolean} writeFailed
 * @param {boolean} privateModeLikely
 * @param {boolean} standalone
 * @returns {string}
 */
function _computeTier(quota, usage, persisted, platform, writeFailed, privateModeLikely, standalone) {
  if (writeFailed) return TIER.READONLY;

  var pct = (quota != null && usage != null && quota > 0) ? usage / quota : null;

  if (pct != null && pct >= CRITICAL_PERCENT) return TIER.CRITICAL;
  if (quota != null && quota < CRITICAL_QUOTA_BYTES) return TIER.CRITICAL;
  if (privateModeLikely) return TIER.CRITICAL;

  if (pct != null && pct >= WARNING_PERCENT) return TIER.WARNING;
  if (quota != null && quota < LOW_QUOTA_BYTES) return TIER.WARNING;

  if (pct != null && pct >= CAUTION_PERCENT) return TIER.CAUTION;
  // Only where the reader can do something about it. Safari's caution is the one below.
  if (persisted === false && _persistRequiresPrompt(platform) && !standalone) return TIER.CAUTION;
  if (platform === PLATFORM.SAFARI_TAB && !standalone) return TIER.CAUTION;

  return TIER.HEALTHY;
}

/**
 * The risks, as they stand.
 * @param {string} platform
 * @param {boolean} persisted
 * @param {number | null} quota
 * @param {boolean} writeFailed
 * @param {boolean} privateModeLikely
 * @param {number | null} prevQuota
 * @param {boolean} standalone
 * @returns {string[]}
 */
function _computeRisks(platform, persisted, quota, writeFailed, privateModeLikely, prevQuota, standalone) {
  var risks = [];

  if (platform === PLATFORM.SAFARI_TAB && !standalone) risks.push(RISK.SAFARI_7DAY);
  if (platform === PLATFORM.SAFARI_PWA) risks.push(RISK.IOS_PWA_ISOLATE);
  if (quota != null && quota < LOW_QUOTA_BYTES) risks.push(RISK.LOW_QUOTA);
  if (quota != null && quota < CRITICAL_QUOTA_BYTES) risks.push(RISK.CRITICAL_QUOTA);
  if (persisted === false && _persistRequiresPrompt(platform) && !standalone) risks.push(RISK.NOT_PERSISTED);
  if (privateModeLikely) risks.push(RISK.PRIVATE_MODE);
  if (writeFailed) risks.push(RISK.WRITE_FAILED);
  if (prevQuota != null && quota != null && quota < prevQuota) risks.push(RISK.QUOTA_DECLINING);

  return risks;
}

/**
 * Only when it gets worse, and not again at every look.
 * @param {string | null} prevTier
 * @param {string} newTier
 * @param {number | null} pct
 */
function _logTierTransition(prevTier, newTier, pct) {
  if (newTier === prevTier) return;
  if (newTier !== TIER.WARNING && newTier !== TIER.CRITICAL && newTier !== TIER.READONLY) return;
  DiagnosticLog.warn('quota', 'storage tier → ' + newTier + (pct != null ? ' (' + Math.round(pct * 100) + '% used)' : ''));
}

/* ─── Public functions ──────────────────────────────────────────────── */

/**
 * Look at it all. A second call joins the one under way.
 * @returns {Promise<StorageHealthReport>}
 */
async function _assess() {
  if (_assessInFlight && !_assessPublished) return _assessInFlight;
  _assessPublished = false;
  var p = _assessImpl();
  _assessInFlight = p;
  try { return await p; }
  finally { if (_assessInFlight === p) _assessInFlight = null; }
}

/** @returns {Promise<StorageHealthReport>} */
async function _assessImpl() {
  var storage = _getStorageApi();
  var platform = _getPlatform();
  var prevTier = _report ? _report.tier : null;

  if (!storage || typeof storage.estimate !== 'function') {
    // Safari 16 has no estimate(): its tab still clears what is saved after weeks away.
    var fallbackRisks = _computeRisks(platform, /** @type {any} */ (null), null, _writeFailedThisSession, false, null, _isStandalone());
    var fallback = /** @type {StorageHealthReport} */ ({
      tier: _writeFailedThisSession ? TIER.READONLY : TIER.HEALTHY,
      platform: platform,
      quota: null,
      usage: null,
      persisted: null,
      percentUsed: null,
      remaining: null,
      risks: fallbackRisks,
      privateModeLikely: false,
      lastAssessedAt: Date.now(),
      writeFailedThisSession: _writeFailedThisSession,
      writeFailKind: _writeFailedThisSession ? _writeFailKind : null,
      safariGateBlocked: _safariGateBlocked,
      storesDegraded: _storesDegraded,
      versionTooNew: _versionTooNew,
      dataMissing: _dataMissing,
      libraryElsewhere: _libraryElsewhere,
    });
    _report = fallback;
    _assessPublished = true;
    _lastAssessedAt = Date.now();
    _logTierTransition(prevTier, fallback.tier, null);
    _bump();
    return fallback;
  }

  /** @type {StorageEstimate | null} */
  var estimate = null;
  /** @type {boolean | null} */
  var persisted = null;

  estimate = await spaceCount(5000, storage);
  try {
    persisted = (typeof storage.persisted === 'function')
      ? await storage.persisted()
      : false;
  } catch (_e) { persisted = false; }

  var quota = (estimate && typeof estimate.quota === 'number') ? estimate.quota : null;
  var usage = (estimate && typeof estimate.usage === 'number') ? estimate.usage : null;
  var pct = (quota != null && usage != null && quota > 0) ? usage / quota : null;
  var remaining = (quota != null && usage != null) ? quota - usage : null;
  var persistedBool = persisted === true;
  // The phone app's data is in its private folder and is never cleared, though the API says it may be.
  if (platform === PLATFORM.ANDROID_WEBVIEW) persistedBool = true;

  var privateModeLikely = (
    platform === PLATFORM.SAFARI_TAB || platform === PLATFORM.SAFARI_PWA
  ) && quota != null && quota < PRIVATE_SAFARI_QUOTA_HEURISTIC;

  var standalone = _isStandalone();
  var prevQuota = _report ? _report.quota : null;
  var tier = _computeTier(quota, usage, persistedBool, platform, _writeFailedThisSession, privateModeLikely, standalone);
  var risks = _computeRisks(platform, persistedBool, quota, _writeFailedThisSession, privateModeLikely, prevQuota, standalone);

  /** @type {StorageHealthReport} */
  var report = {
    tier: tier,
    platform: platform,
    quota: quota,
    usage: usage,
    persisted: persistedBool,
    percentUsed: pct,
    remaining: remaining,
    risks: risks,
    privateModeLikely: privateModeLikely,
    lastAssessedAt: Date.now(),
    writeFailedThisSession: _writeFailedThisSession,
    writeFailKind: _writeFailedThisSession ? _writeFailKind : null,
    safariGateBlocked: _safariGateBlocked,
    storesDegraded: _storesDegraded,
    versionTooNew: _versionTooNew,
      dataMissing: _dataMissing,
      libraryElsewhere: _libraryElsewhere,
  };

  _report = report;
  _assessPublished = true;
  _lastAssessedAt = Date.now();
  _logTierTransition(prevTier, tier, pct);
  _bump();
  return report;
}

/** @returns {StorageHealthReport} */
function _getReport() {
  return _report || _DEFAULT_REPORT;
}

/**
 * @param {() => void} callback
 * @returns {() => void}
 */
function _subscribe(callback) {
  if (!_listeners) _listeners = new Set();
  _listeners.add(callback);
  return function () { if (_listeners) _listeners.delete(callback); };
}

/** @returns {number} */
function _getVersion() { return _version; }

/** @returns {string} */
function _getPlatform() {
  if (!_platform) _platform = _detectPlatform();
  return _platform;
}

/**
 * Would this write go past 95%? Against the last numbers; the write itself is not stopped.
 * @param {number} bytes
 * @returns {{ ok: boolean, reason?: string }}
 */
function _checkBeforeWrite(bytes) {
  if (_writeFailedThisSession) return { ok: false, reason: 'write-failed' };
  var r = _report;
  if (!r || r.quota == null || r.usage == null) return { ok: true };
  if (r.quota <= 0) return { ok: false, reason: 'critical' };

  var afterPercent = (r.usage + bytes) / r.quota;
  if (afterPercent >= CRITICAL_PERCENT) return { ok: false, reason: 'critical' };
  if (afterPercent >= WARNING_PERCENT) return { ok: true, reason: 'warning' };
  return { ok: true };
}

/**
 * From the stores, and for a journal photo or memo: READONLY at once, then a fresh look.
 * @param {any} err
 * @param {string} [writer] the store whose write failed (its storage key). A failure with no
 * name (a journal photo or memo: the reader was told, nothing waits in memory) is cleared by
 * any landed save, as before W11.
 * The strip under the bar says it on every page until a save lands (StorageHealthBanner). A toast said the same words over
 * the text, again every eight seconds while reading went on; now it speaks only over an open sheet, which dims the strip,
 * and once until a save lands.
 */
/**
 * lw-data-9: the cause of a refused write, in the three kinds the reader is told apart.
 * @param {any} err @returns {'full' | 'closed' | 'other'}
 */
function _failKind(err) {
  if (isQuotaError(err)) return 'full';
  // A full disk fails as UnknownError in the phone app; only the app knows its free space.
  if (diskNearlyFull()) return 'full';
  if (_dbClosed || isEnded(err)) return 'closed';
  // An iPhone that is itself full ends the write and gives no reason (iOS 18.6 with its disk filled, 01-02): runTx calls it AbortError.
  return err && err.name === 'AbortError' && /^safari/.test(_getPlatform()) ? 'full' : 'other';
}

/** The whole storage of the site was cleared under the page (_setDatabaseClosed): a save that fails is nothing to tell. */
let _cleared = false;
/**
 * The browser closed the database under the app: the next failure says so.
 * @param {boolean} [cleared] with the worker and all (sw-register.js): the page goes on from memory, copied at every leave, and reloads by
 * itself. "Close the app and open it again" would only take it from a reader with no signal.
 */
function _setDatabaseClosed(cleared) {
  _dbClosed = true;
  _cleared = _cleared || !!cleared;
  // A close after a full disk is the full disk: "open the app again" would then open an empty library.
  const kind = _writeFailKind === 'full' || diskNearlyFull() ? 'full' : 'closed';
  if (_writeFailedThisSession && _writeFailKind !== kind) {
    _writeFailKind = kind;
    if (_report) _report = Object.assign({}, _report, { writeFailKind: kind });
    _bump();
  }
}

/** lw-data-10: under this much free space a refused write or an unopenable database is a full disk. */
export const LOW_DISK_BYTES = 64 * 1024 * 1024;

/**
 * The phone app is nearly out of space. False in a browser, whose number cannot be trusted on a full disk.
 * @returns {boolean}
 */
export function diskNearlyFull() {
  const g = /** @type {any} */ (globalThis);
  const oa = g.OfflineAudio;
  if (!g.AndroidBridge || !oa || typeof oa.freeBytes !== 'function') return false;
  try {
    // The mirror is read once at boot; the disk may have filled since.
    if (typeof oa.refresh === 'function') oa.refresh();
    const free = Number(oa.freeBytes());
    return free >= 0 && free < LOW_DISK_BYTES;
  } catch (_e) { return false; }
}

function _onWriteFailure(err, writer) {
  if (_cleared) return;
  _failedWriters.add(writer || '');
  _writeFailedThisSession = true;
  _writeFailKind = _failKind(err);
  if (err && /** @type {any} */ (err).name === 'UnknownError' && !(/** @type {any} */ (globalThis).AndroidBridge)) _unknownWriteFailure = true;
  if (_report) {
    var risks = _report.risks.includes(RISK.WRITE_FAILED)
      ? _report.risks
      : _report.risks.concat(RISK.WRITE_FAILED);
    _report = {
      tier: TIER.READONLY,
      platform: _report.platform,
      quota: _report.quota,
      usage: _report.usage,
      persisted: _report.persisted,
      percentUsed: _report.percentUsed,
      remaining: _report.remaining,
      risks: risks,
      privateModeLikely: _report.privateModeLikely,
      lastAssessedAt: _report.lastAssessedAt,
      writeFailedThisSession: true,
      writeFailKind: _writeFailKind,
      safariGateBlocked: _safariGateBlocked,
      storesDegraded: _storesDegraded,
      versionTooNew: _versionTooNew,
      dataMissing: _dataMissing,
      libraryElsewhere: _libraryElsewhere,
    };
  }
  _bump();
  _assess();
  if (writer && !_told && document.querySelector('[aria-modal="true"]')) {
    _told = true;
    showToast({ id: 'vot-toast-writefail', className: 'vot-toast', text: 'Your last change wasn’t saved.', durationMs: 8000, ariaLive: 'assertive' });
  }
}
let _told = false;

/**
 * A landed save clears its own store's failure, and any without a name; the tier stays READONLY while another has one.
 * @param {string} [writer] the store whose write landed (its storage key)
 */
function _onWriteSuccess(writer) {
  if (!_writeFailedThisSession) return;
  _failedWriters.delete('');
  if (writer) _failedWriters.delete(writer);
  if (_failedWriters.size > 0) return;
  _writeFailedThisSession = false;
  _writeFailKind = null;
  _unknownWriteFailure = false;
  _dbClosed = _told = false;                           // a save landed: the database is open
  return _assess();
}

/**
 * Low-level persist() call. Feature-detects, swallows errors, returns the
 * boolean grant result. Does NOT re-assess — callers decide.
 *
 * @returns {Promise<boolean>}
 */
async function _doPersist() {
  var storage = _getStorageApi();
  if (!storage || typeof storage.persist !== 'function') return false;
  try {
    return !!(await storage.persist());
  } catch (_e) { return false; }
}

/**
 * Ask the browser to keep the storage; true when it does. Only from a tap: Firefox asks the reader.
 * @returns {Promise<boolean>}
 */
async function _requestPersistence() {
  if (_report && _report.persisted === true) return true;
  var granted = await _doPersist();
  if (granted) await _assess();
  return granted;
}

/**
 * The same without a question, where there is none (_persistIsSilent). At the start and on every return: Chromium
 * grants it once the app is used enough.
 * @returns {Promise<void>}
 */
async function _ensurePersistence() {
  if (_persistInFlight) return;
  if (_report && _report.persisted === true) return;
  if (!_persistIsSilent(_getPlatform())) return;
  _persistInFlight = true;
  try {
    var granted = await _doPersist();
    if (granted) await _assess();
  } finally {
    _persistInFlight = false;
  }
}

/**
 * The warning about Safari's clearing, once a session: true when it must be shown first. `resume` (what the reader was
 * doing) runs once it is answered.
 * @param {() => void} [resume]
 * @returns {{ shouldBlock: boolean, reason?: string }}
 */
function _checkFirstDataCreation(resume) {
  var platform = _getPlatform();
  if (platform !== PLATFORM.SAFARI_TAB) return { shouldBlock: false };
  // Installed (Home Screen / Add to Dock) Safari apps are spared from the
  // clearing, so the warning would be a false alarm there.
  if (_isStandalone()) return { shouldBlock: false };
  if (_safariWarningShownThisSession) return { shouldBlock: false };
  if (_sessionDismissals.has('safari-7day')) return { shouldBlock: false };
  if (_safariAnswered(Date.now())) return { shouldBlock: false };
  _safariWarningShownThisSession = true;
  _safariGateBlocked = true;
  _safariResume = typeof resume === 'function' ? resume : null;
  // No report yet (a save right after a cold open): start from the default one, or the warning never shows.
  _report = Object.assign({}, _report || _DEFAULT_REPORT, { safariGateBlocked: true });
  _bump();
  return { shouldBlock: true, reason: 'safari-7day' };
}

/* The reader's answer: "I understand the risk" ends it for good, "Not now" for SAFARI_REST_DAYS. Clear All wipes it, no
   backup carries it. */
export const SAFARI_ANSWER_KEY = 'vot-safari-7day';
export const SAFARI_REST_DAYS = 21;
/** @param {number} now */
function _safariAnswered(now) {
  try {
    var a = JSON.parse(localStorage.getItem(SAFARI_ANSWER_KEY) || 'null');
    return !!a && (a.done === true || (typeof a.until === 'number' && now < a.until));
  } catch (_e) { return false; }
}

/**
 * Put away for this session. For 'safari-7day' `how` is kept: 'understood' or 'later'.
 * @param {string} scenarioId
 * @param {'understood' | 'later'} [how]
 */
function _dismissScenario(scenarioId, how) {
  _sessionDismissals.add(scenarioId);
  if (scenarioId === 'safari-7day' && how) {
    try {
      localStorage.setItem(SAFARI_ANSWER_KEY, JSON.stringify(how === 'understood' ? { done: true } : { until: Date.now() + SAFARI_REST_DAYS * 86400000 }));
    } catch (_e) { /* no storage: the session's answer is all there is */ }
  }
  if (scenarioId === 'safari-7day') {
    _safariGateBlocked = false;
    if (_report) _report = Object.assign({}, _report, { safariGateBlocked: false });
  }
  _bump();
  if (scenarioId === 'safari-7day' && _safariResume) {
    var resume = _safariResume;
    _safariResume = null;
    try { resume(); } catch (e) { console.warn('[StorageHealth] resumed save failed', e); }
  }
}

/**
 * @param {string} scenarioId
 * @returns {boolean}
 */
function _isDismissed(scenarioId) {
  return _sessionDismissals.has(scenarioId);
}

/**
 * From the cached stores, when one cannot be read yet or all are again.
 * @param {boolean} v
 */
/**
 * The database did not open, as against being slow: on a full phone waiting does not help. Cleared when every store has
 * loaded.
 */
function _noteStoreOpenRefused() {
  if (_storeOpenRefused) return;
  _storeOpenRefused = true;
  if (_report) _report = Object.assign({}, _report);   // a new report: the banner re-renders
  _bump();
}

function _setStoresDegraded(v) {
  var b = !!v;
  if (!b) _storeOpenRefused = false;                   // every store loaded: the database opened after all
  if (b === _storesDegraded) return;
  _storesDegraded = b;
  if (_report) _report = Object.assign({}, _report, { storesDegraded: b });
  _bump();
}

/**
 * data-3: the stores whose record could not be read at all (cached-store calls it). The
 * banner names them; a change notifies subscribers.
 * @param {string[]} names
 */
function _setStoresUnreadable(names) {
  var next = Array.isArray(names) ? names.slice().sort() : [];
  if (next.join(',') === _storesUnreadable.join(',')) return;
  _storesUnreadable = next;
  if (_report) _report = Object.assign({}, _report);   // a new report: the banner re-renders
  _bump();
}

/**
 * A change was refused because its store's record cannot be read: say so, with a tap to Your Data.
 * @param {string} name the store's IDB name
 */
function _noteUnreadableWrite(name) {
  DiagnosticLog.warn('data-health', 'refused a change to unreadable store ' + name);
  var now = Date.now();
  // Once a session for each part: writes in the background are refused too.
  if (_lastUnreadableToastAt[name]) return;
  _lastUnreadableToastAt[name] = now;
  showToast({
    id: UNREADABLE_TOAST_ID,
    className: 'vot-toast',
    text: deviceCopy('Not saved: this phone can’t read your ' + storeLabel(name) + ', so changes to them aren’t kept. Back up everything else now.'),
    durationMs: 8000,
    ariaLive: 'assertive',
  });
  var el = typeof document !== 'undefined' ? document.getElementById(UNREADABLE_TOAST_ID) : null;
  if (!el) return;
  el.classList.add('vot-toast-action');
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'vot-toast-link';
  btn.textContent = 'Open Your data';
  btn.addEventListener('click', function () { hideToast(UNREADABLE_TOAST_ID); openYourData(); }, { once: true });
  el.appendChild(document.createTextNode(' '));
  el.appendChild(btn);
}

/**
 * From the cached stores, on a VersionError.
 * @param {boolean} v
 */
function _setVersionTooNew(v) {
  var b = !!v;
  if (b === _versionTooNew) return;
  _versionTooNew = b;
  if (_report) _report = Object.assign({}, _report, { versionTooNew: b });
  _bump();
}

/**
 * The library came back short (utils/data-safety.js). `coming`: the app is mending it itself, so the banner says
 * nothing.
 * @param {{ name: string, at: number, then: any, now: any, coming?: boolean } | null} v
 */
function _setDataMissing(v) {
  _dataMissing = v || null;
  _report = Object.assign({}, _report || _DEFAULT_REPORT, { dataMissing: _dataMissing });
  _bump();
}

/**
 * The library was changed in another tab (utils/other-tabs.js).
 * @param {'changing' | 'changed' | null} v
 */
function _setLibraryElsewhere(v) {
  var next = v || null;
  if (next === _libraryElsewhere) return;
  _libraryElsewhere = next;
  _report = Object.assign({}, _report || _DEFAULT_REPORT, { libraryElsewhere: next });
  _bump();
}

/** From HydrationGate, once the stores are there. */
function _start() {
  if (_refreshIntervalId) return;
  // Silently secure persistence (Chromium) right after the first assessment,
  // so installed/engaged users are protected without ever seeing a prompt.
  _assess().then(_ensurePersistence);

  _refreshIntervalId = setInterval(function () {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    _assess();
  }, REFRESH_INTERVAL_MS);

  if (typeof document !== 'undefined') {
    _visibilityHandler = function () {
      if (document.visibilityState !== 'visible') return;
      // Chromium may grant it by now.
      if (Date.now() - _lastAssessedAt > STALE_THRESHOLD_MS) {
        _assess().then(_ensurePersistence);
      } else {
        _ensurePersistence();
      }
    };
    document.addEventListener('visibilitychange', _visibilityHandler);
  }
}

/**
 * Stop periodic assessment. Clears the interval and removes the
 * visibility listener. Idempotent.
 */
function _stop() {
  if (_refreshIntervalId) {
    clearInterval(_refreshIntervalId);
    _refreshIntervalId = null;
  }
  if (_visibilityHandler && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', _visibilityHandler);
    _visibilityHandler = null;
  }
}

/**
 * For tests only.
 * @param {{ platform?: string, storageApi?: any, standalone?: boolean }} [opts]
 */
function _resetForTests(opts) {
  _stop();
  _report = null;
  _version = 0;
  _listeners = null;
  _platform = (opts && opts.platform) || null;
  _writeFailedThisSession = false;
  _writeFailKind = null;
  _unknownWriteFailure = false;
  _dbClosed = _told = _cleared = false;
  _failedWriters = new Set();
  _sessionDismissals = new Set();
  _lastAssessedAt = 0;
  _safariWarningShownThisSession = false;
  _safariGateBlocked = false;
  _safariResume = null;
  _storesDegraded = false;
  _storeOpenRefused = false;
  _storesUnreadable = [];
  _lastUnreadableToastAt = {};
  _versionTooNew = false;
  _libraryElsewhere = null;
  _assessInFlight = null;
  _assessPublished = false;
  _persistInFlight = false;
  _storageApiOverride = (opts && opts.storageApi) || null;
  _standaloneOverride = (opts && typeof opts.standalone === 'boolean') ? opts.standalone : null;
}

/* ─── Export ─────────────────────────────────────────────────────────── */

export const StorageHealth = {
  assess: _assess,
  getReport: _getReport,
  subscribe: _subscribe,
  getVersion: _getVersion,
  getPlatform: _getPlatform,
  checkBeforeWrite: _checkBeforeWrite,
  onWriteFailure: _onWriteFailure,
  onWriteSuccess: _onWriteSuccess,
  requestPersistence: _requestPersistence,
  ensurePersistence: _ensurePersistence,
  checkFirstDataCreation: _checkFirstDataCreation,
  dismissScenario: _dismissScenario,
  isDismissed: _isDismissed,
  setStoresDegraded: _setStoresDegraded,
  noteStoreOpenRefused: _noteStoreOpenRefused,
  /** review 12-03 data #5: the database refused a read or was closed by the browser (not merely slow). @returns {boolean} */
  storeOpenRefused: function () { return _storeOpenRefused || _dbClosed; },
  setStoresUnreadable: _setStoresUnreadable,
  /** data-3: store names whose record cannot be read. @returns {string[]} */
  getStoresUnreadable: function () { return _storesUnreadable.slice(); },
  diskNearlyFull: diskNearlyFull,
  /** lw-engine-20: a refused write that room may cure (a full disk, or Chrome's UnknownError, see _unknownWriteFailure). @returns {boolean} */
  roomMayHelp: function () { return _writeFailedThisSession && (_writeFailKind === 'full' || _unknownWriteFailure); },
  noteUnreadableWrite: _noteUnreadableWrite,
  setVersionTooNew: _setVersionTooNew,
  setLibraryElsewhere: _setLibraryElsewhere,
  setDataMissing: _setDataMissing,
  setDatabaseClosed: _setDatabaseClosed,
  start: _start,
  stop: _stop,
  _resetForTests: _resetForTests,
  _detectPlatform: _detectPlatform,
  _isStandalone: _isStandalone,
  TIER: TIER,
  PLATFORM: PLATFORM,
  RISK: RISK,
};
