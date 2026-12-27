// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   PlatformBridge — single source of truth for platform-conditional behavior
   ═══════════════════════════════════════════════════════════════════════
   Two shells (Android APK, desktop PWA), one JS codebase. PlatformBridge
   is the shared interface for the AppInterface calls the web also answers.
   Consumers call its methods, or read `PlatformBridge.isAndroid` for the
   platform flag. (U14, 2026-06-01, moved storage-health, use-history-sync
   and use-android-back onto it.) Native-only subsystems added since own
   their bridge reads directly, guarded at call time: native-audio.js,
   offline-audio.js, snapshot-sink.js, plan-reminder.js and others
   (grep `AndroidBridge` for the current list).

   Mirrors the AppInterface.kt methods the web shares (the Android side;
   AppInterface.kt is the authoritative contract).

   ── W1 sequence (from 2026-05-26, all landed) ────────────────────────────────────
   W1.1: interface + Android passthrough + web placeholders.
   W1.2: call sites in use-settings, use-thumbnails, GardenView,
     JournalRecordingSheet and SettingsScreen migrated here, plus the real
     web impls (webImpl, Category 3): Tier B.1 wake lock, Tier B.2 file I/O (saveToFile via
     <input type="file"> / Blob URL; call them from a user-gesture callstack,
     since browsers block programmatic .click() outside one), Tier B.3
     fullscreen (the zoom trio and the base64 import picker are retired, dead-code-docs-n1), Tier C recording (MediaRecorder + AnalyserNode,
     the JournalRecordingSheet code consolidated here; mime webm/opus →
     ogg/opus → mp4, in Safari mp4 first, no wav fallback).
   Web back-nav (planned as W1.5) lives in use-android-back.js and the
   modal registry's Escape dispatcher, not here. Still a placeholder:
   haptic (Category 4).

   ── Detection ───────────────────────────────────────────────────────────
   The isAndroid expression appears in exactly ONE place: this file.
   Matches the existing pattern at JournalRecordingSheet.jsx:214.
   Anywhere else is a regression (W1.2 removed the old duplicate
   detection variants: `_abc`, `_ab`, `_ab2`, `AB`, raw `isAndroid` locals).
   ═══════════════════════════════════════════════════════════════════════ */

// W7.4: getCrashLog merges the JS-side DiagnosticLog with the native log.
// diagnostic-log.js is a zero-dependency leaf in the same bundle (bundle-b),
// so this import is a clean one-way edge — no cycle.
import { DiagnosticLog } from './diagnostic-log.js';

/**
 * @typedef {Object} PlatformBridgeShape
 * @property {(light: boolean) => void} setLightStatusBar
 * @property {(cssVar: string | null) => void} setStatusBarTint a dark colour of app.css ('--pl-frame') the bar wears while a frame of that colour stands under it; null: the theme's own
 * @property {(enabled: boolean) => void} setKeepScreenOn
 * @property {() => void} onAppReady
 * @property {(immersive: boolean) => void} setImmersiveMode
 * @property {(style: number) => void} haptic
 * @property {() => void} startAudioSession
 * @property {() => void} endAudioSession
 * @property {() => void} requestMicPermission
 * @property {() => string} nativeRecordStart
 * @property {() => string} nativeRecordPause
 * @property {() => string} nativeRecordResume
 * @property {() => number} nativeRecordAmplitude
 * @property {() => void} nativeRecordStop
 * @property {() => void} nativeRecordCancel
 * @property {() => string} nativeRecordKeep
 * @property {() => ({ blob: Blob, durMs: number, mime: string } | null)} nativeRecordSnapshot
 * @property {() => string} nativeListRecordings
 * @property {(name: string) => string | null} nativeReadRecording
 * @property {(name: string) => boolean} nativeDeleteRecording
 * @property {() => void} nativeClearRecordings
 * @property {(suggestedName: string, content: string | Blob) => void} saveToFile
 * @property {(suggestedName: string, opts?: { onSlow?: (escape: () => void) => void }) => Promise<{ write: (chunk: Uint8Array) => Promise<void>, close: () => Promise<void>, abort: () => Promise<void> } | null>} openExportSink
 * @property {() => Promise<Blob | null>} pickImportFile
 * @property {(suggestedName: string) => void} v3ExportOpen
 * @property {(manifestJson: string) => string} v3ExportBegin
 * @property {(sizeStr: string) => string} v3ExportWriteBlob
 * @property {(base64Chunk: string) => string} v3ExportChunk
 * @property {(commit: boolean) => string} v3ExportFinish
 * @property {() => void} v3ImportOpen
 * @property {() => string} v3ImportBegin
 * @property {() => string} v3ImportNextBlob
 * @property {(maxBytes: number) => string} v3ImportReadChunk
 * @property {() => string} v3ImportVerify
 * @property {() => void} v3ImportClose
 * @property {() => string} getCrashLog
 * @property {() => void} clearGardenCache
 * @property {(text: string) => boolean} shareText
 * @property {(pngBase64: string) => boolean} shareImage
 */

/**
 * @typedef {PlatformBridgeShape & { isAndroid: boolean, holdScreenOn: (on: boolean) => void }} PlatformBridgeExport
 */

// ── Detection ── only place this expression appears in the codebase ───
const isAndroid = !!(typeof window !== 'undefined' && /** @type {any} */ (window).AndroidBridge);

// ── getCrashLog merge (W7.4) ──────────────────────────────────────────
// On Android, window.AndroidBridge.getCrashLog() returns the Kotlin
// BoundedLogTree as a JSON array string. We parse it, concat the JS-side
// DiagnosticLog entries, and sort by timestamp so the export reads as one
// chronological stream. Both sides emit the same { t, lvl, tag, msg } shape
// (see diagnostic-log.js / BoundedLogTree.kt) — no per-entry reshaping. A
// malformed native log falls back to JS-only rather than throwing.
/**
 * @param {string} nativeJson  the Kotlin BoundedLogTree JSON array string
 * @returns {string} merged JSON array string, sorted ascending by `t`
 */
function mergeCrashLog(nativeJson) {
  let native = [];
  try {
    const parsed = JSON.parse(nativeJson || '[]');
    if (Array.isArray(parsed)) native = parsed;
  } catch (_e) { /* malformed native log — fall back to JS-only */ }
  const merged = native.concat(DiagnosticLog.entries());
  merged.sort((a, b) => ((a && a.t) || 0) - ((b && b.t) || 0));
  return JSON.stringify(merged);
}

// The status bar: the theme says light or dark, and a frame that reaches up to it (reading inside a plan) lays its own
// dark tint over that while it stands. Both callers keep their own half, so neither undoes the other's.
let _barLight = false;
let _barTint = /** @type {string | null} */ (null);

// ── Android impl: pure passthrough to window.AndroidBridge ────────────
// Each method delegates 1:1 to the native bridge.
// The /** @type {any} */ cast on window is needed because TS doesn't know
// about AndroidBridge until lint:globals regenerates globals.generated.d.ts;
// inside this file we accept the cast because we ARE the detection layer.
/** The page draws under the bar here, so only the bar's icons follow a tint: light ones on the dark frame, while the navigation bar below keeps the theme's. */
function paintStatusIcons() {
  const b = /** @type {any} */ (window).AndroidBridge;
  b.setLightStatusBar(_barLight);
  if (_barTint && typeof b.setLightStatusIcons === 'function') b.setLightStatusIcons(false);
}

/** @type {PlatformBridgeShape} */
const androidImpl = {
  setLightStatusBar: (light) => { _barLight = light; paintStatusIcons(); },
  setStatusBarTint: (cssVar) => { _barTint = cssVar; paintStatusIcons(); },
  setKeepScreenOn: (enabled) => /** @type {any} */ (window).AndroidBridge.setKeepScreenOn(enabled),
  onAppReady: () => /** @type {any} */ (window).AndroidBridge.onAppReady(),
  setImmersiveMode: (immersive) => /** @type {any} */ (window).AndroidBridge.setImmersiveMode(immersive),
  haptic: (style) => /** @type {any} */ (window).AndroidBridge.haptic(style),
  startAudioSession: () => /** @type {any} */ (window).AndroidBridge.startAudioSession(),
  endAudioSession: () => /** @type {any} */ (window).AndroidBridge.endAudioSession(),
  requestMicPermission: () => /** @type {any} */ (window).AndroidBridge.requestMicPermission(),
  nativeRecordStart: () => /** @type {any} */ (window).AndroidBridge.nativeRecordStart(),
  nativeRecordPause: () => /** @type {any} */ (window).AndroidBridge.nativeRecordPause(),
  nativeRecordResume: () => /** @type {any} */ (window).AndroidBridge.nativeRecordResume(),
  nativeRecordAmplitude: () => /** @type {any} */ (window).AndroidBridge.nativeRecordAmplitude(),
  nativeRecordStop: () => /** @type {any} */ (window).AndroidBridge.nativeRecordStop(),
  nativeRecordCancel: () => /** @type {any} */ (window).AndroidBridge.nativeRecordCancel(),
  // MED 4: let a take go WITHOUT the reader's Discard: native keeps it in recordings/ and returns its served name
  // ("" when nothing was recording), for utils/native-memo-recovery.js to put in the journal's media.
  nativeRecordKeep: () => String(/** @type {any} */ (window).AndroidBridge.nativeRecordKeep() || ''),
  // lw-data-13: the native take is a file on disk while it records; there is no in-memory copy to snapshot.
  nativeRecordSnapshot: () => null,
  // Always a String, never null: a JSON array of {name, size, mtime} rows, or
  // the sentinel "error:list_failed" when the directory could not be READ at
  // all. That sentinel is deliberately not "[]" — could-not-enumerate is not
  // nothing-to-recover, and a caller that folds them together turns "I cannot
  // tell" into "there is nothing there".
  nativeListRecordings: () => /** @type {any} */ (window).AndroidBridge.nativeListRecordings(),
  nativeReadRecording: (name) => /** @type {any} */ (window).AndroidBridge.nativeReadRecording(name),
  nativeDeleteRecording: (name) => /** @type {any} */ (window).AndroidBridge.nativeDeleteRecording(name),
  // Clear All My Data: every served memo on disk goes (NativeAudioRecorder.clearRecordings).
  nativeClearRecordings: () => /** @type {any} */ (window).AndroidBridge.nativeClearRecordings(),
  saveToFile: (name, content) => /** @type {any} */ (window).AndroidBridge.saveToFile(name, content),
  // openExportSink/pickImportFile are the WEB v3 file primitives (FS Access API
  // / sliceable Blob). They are NOT the Android path: a SAF import can't expose a
  // GB file as a lazy random-access Blob, so Android streams through the native
  // chunked bridge below instead (native owns the framing — see backup-container.js /
  // StorageManager.kt). SettingsScreen branches on isAndroid and never calls
  // these two on Android; they reject loudly if something ever does.
  openExportSink: () => Promise.reject(new Error('openExportSink: web-only — Android uses the v3 chunked bridge (v3Export*)')),
  pickImportFile: () => Promise.reject(new Error('pickImportFile: web-only — Android uses the v3 chunked bridge (v3Import*)')),
  // v3 streaming backup — native chunked bridge (P3). The framing is in Kotlin
  // (StorageManager); these are 1:1 passthroughs. base64 is the transient bridge
  // encoding only (the string bridge can't carry raw bytes). v3ExportOpen/
  // v3ImportOpen launch the async SAF picker and settle via __onV3ExportReady /
  // __onV3ImportReady; the rest are synchronous and return "ok"/"error:<reason>"
  // (or "v3:<manifest>"/"legacy:<json>" for v3ImportBegin, base64/""/"error:" for
  // v3ImportReadChunk). Driven by SettingsScreen._exportV3Android/_importV3Android.
  v3ExportOpen: (name) => /** @type {any} */ (window).AndroidBridge.v3ExportOpen(name),
  v3ExportBegin: (manifestJson) => /** @type {any} */ (window).AndroidBridge.v3ExportBegin(manifestJson),
  v3ExportWriteBlob: (sizeStr) => /** @type {any} */ (window).AndroidBridge.v3ExportWriteBlob(sizeStr),
  v3ExportChunk: (b64) => /** @type {any} */ (window).AndroidBridge.v3ExportChunk(b64),
  v3ExportFinish: (commit) => /** @type {any} */ (window).AndroidBridge.v3ExportFinish(commit),
  v3ImportOpen: () => /** @type {any} */ (window).AndroidBridge.v3ImportOpen(),
  v3ImportBegin: () => /** @type {any} */ (window).AndroidBridge.v3ImportBegin(),
  v3ImportNextBlob: () => /** @type {any} */ (window).AndroidBridge.v3ImportNextBlob(),
  v3ImportReadChunk: (n) => /** @type {any} */ (window).AndroidBridge.v3ImportReadChunk(n),
  v3ImportVerify: () => /** @type {any} */ (window).AndroidBridge.v3ImportVerify(),
  v3ImportClose: () => /** @type {any} */ (window).AndroidBridge.v3ImportClose(),
  // Merge the Kotlin BoundedLogTree with the JS DiagnosticLog (W7.4).
  getCrashLog: () => mergeCrashLog(/** @type {any} */ (window).AndroidBridge.getCrashLog()),
  // NTV3: wipe the native Garden image disk cache (cacheDir/garden, up to 800 MB).
  // Called from "Clear All My Data" so the native cache doesn't survive the wipe.
  clearGardenCache: () => /** @type {any} */ (window).AndroidBridge.clearGardenCache(),
  // sh1: the phone's share sheet (the WebView has no navigator.share). True when
  // it took the text; false for an empty one or one too long for a single share
  // (utils/copy-share.js then copies it instead).
  shareText: (text) => /** @type {any} */ (window).AndroidBridge.shareText(text),
  // The Answers share card (O6): the phone's share sheet with a PNG drawn on the device (base64 over the
  // bridge). True when it took the image; false for an empty or oversized one (utils/copy-share.js says so).
  shareImage: (b64) => /** @type {any} */ (window).AndroidBridge.shareImage(b64),
};

// ── Web impl ────────────────────────────────────────────────────────────
// Four categories (Category 3, the real web impls, is listed in webImpl):
//   1. Genuine no-ops — Android-specific UI knobs where the browser
//      handles the concern natively (theme via CSS, audio session via
//      browser).
//   2. Safe defaults — getters with sensible web answers (getCrashLog
//      returns "[]" matching the Android
//      debug-build path).
//   3. Real web impls (screenshots, wake lock, file I/O, recording).
//      Recording methods use the "error:<reason>" string contract matching
//      Kotlin's NativeAudioRecorder.Result.Failure → JS string shape.
//   4. notYetImplemented warnings — surface the gap clearly when called
//      (haptic only).

const NYI_TAG = '[PlatformBridge]';
/**
 * @param {string} name
 * @returns {(...args: any[]) => void}
 */
const notYetImplemented = (name) => () => {
  if (typeof console !== 'undefined' && console.warn) {
    console.warn(`${NYI_TAG} ${name}() web impl pending`);
  }
};

/**
 * The v3 native chunked-bridge methods exist only on Android — on web, the v3
 * container is streamed via openExportSink + writeContainer / pickImportFile +
 * readContainer (SettingsScreen branches on isAndroid and never calls these on
 * web). They throw rather than silently no-op so a wiring mistake surfaces.
 * @param {string} name
 * @returns {(...args: any[]) => never}
 */
const v3AndroidOnly = (name) => () => {
  throw new Error(`${name}: Android-only (web v3 backup uses openExportSink/writeContainer + pickImportFile/readContainer)`);
};

// Web WakeLock — keepScreenOn impl (W1.2 Tier B.1). Per [[explicit-async-decision]]
// this is FIRE-AND-FORGET (return void): caller fires from a settings-toggle
// effect; UI shouldn't block on wake-lock requests, and a request failure
// isn't worth surfacing to the user. Internal Promise rejection is caught,
// recorded to the DiagnosticLog (W7.4), and logged via console.warn.
//
// Semantic note: Android's setKeepScreenOn sets a window flag the OS respects
// until the app is backgrounded. The Web WakeLock API auto-releases the
// sentinel when the document is hidden (tab switch, minimize), so the wanted
// state is kept here and the lock is asked for again each time the page is
// shown (W47: it used to stop for good after the first hide). A sentinel that
// arrives after the setting was turned off is released at once.
//
// De-dup: the consuming useSettings effect fires on every [theme, settings]
// change. If WakeLock keeps failing for the same reason (e.g. iframe / not
// visible / http context), log ONCE per failure session. Reset the flag on
// any successful acquire or any release call. This keeps prod-environment
// log noise minimal without hiding genuinely-changing failures.
/** @type {any} */ let _webWakeLockSentinel = null;
/** @type {boolean} */ let _webWakeLockRequestInFlight = false;
/** @type {string | null} */ let _webWakeLockLastWarnedReason = null;
function _warnWakeLock(/** @type {string} */ tag, /** @type {any} */ e) {
  const reason = (e && e.message) || String(e);
  if (reason === _webWakeLockLastWarnedReason) return;  // de-dup repeat failures
  _webWakeLockLastWarnedReason = reason;
  DiagnosticLog.warn('wakelock', `setKeepScreenOn(${tag}) failed: ${reason}`);
  if (typeof console !== 'undefined' && console.warn) {
    console.warn(`[PlatformBridge] setKeepScreenOn(${tag}) failed:`, reason);
  }
}
/** @type {boolean} */ let _webWakeLockWanted = false;
/** @type {boolean} */ let _webWakeLockWatchingVisibility = false;
/** @param {any} wakeLock */
function _requestWebWakeLock(wakeLock) {
  if (_webWakeLockSentinel && !_webWakeLockSentinel.released) return;  // already held
  if (_webWakeLockRequestInFlight) return;  // request pending; don't pile up
  _webWakeLockRequestInFlight = true;
  wakeLock.request('screen').then((/** @type {any} */ sentinel) => {
    if (!_webWakeLockWanted) {  // turned off while the request was pending
      try {
        const p = sentinel.release();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch { /* already gone */ }
      return;
    }
    _webWakeLockSentinel = sentinel;
    _webWakeLockLastWarnedReason = null;  // success → reset the de-dup flag
    // Browsers without the `released` flag still fire 'release' on hide.
    if (typeof sentinel.addEventListener === 'function') {
      sentinel.addEventListener('release', () => {
        if (_webWakeLockSentinel === sentinel) _webWakeLockSentinel = null;
      });
    }
  }).catch((/** @type {any} */ e) => {
    _warnWakeLock('true', e);
  }).finally(() => {
    _webWakeLockRequestInFlight = false;
  });
}
function _onWakeLockVisibility() {
  if (!_webWakeLockWanted || document.visibilityState !== 'visible') return;
  const wakeLock = /** @type {any} */ (navigator).wakeLock;
  if (wakeLock && typeof wakeLock.request === 'function') _requestWebWakeLock(wakeLock);
}
/** @param {boolean} enabled */
function webSetKeepScreenOn(enabled) {
  try {
    const wakeLock = /** @type {any} */ (navigator).wakeLock;
    if (!wakeLock || typeof wakeLock.request !== 'function') return;  // API absent
    _webWakeLockWanted = !!enabled;
    if (enabled) {
      if (!_webWakeLockWatchingVisibility && typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', _onWakeLockVisibility);
        _webWakeLockWatchingVisibility = true;
      }
      _requestWebWakeLock(wakeLock);
    } else if (_webWakeLockSentinel) {
      const s = _webWakeLockSentinel;
      _webWakeLockSentinel = null;
      _webWakeLockLastWarnedReason = null;  // explicit disable → reset the de-dup flag
      try {
        const p = s.release();
        if (p && typeof p.catch === 'function') {
          p.catch((/** @type {any} */ e) => _warnWakeLock('false', e));
        }
      } catch (e) {
        _warnWakeLock('false', e);
      }
    }
  } catch (e) {
    _warnWakeLock('unexpected', e);
  }
}

// Web immersive mode — Fullscreen API (W1.2 Tier B.3). GardenView and the
// Scripture Web (use-forced-landscape.js) call setImmersiveMode(true) from a
// mount-time useEffect, outside the tap's own handler. What a browser checks
// is transient user activation (Chromium: a few seconds after a tap), so a
// screen a tap just opened still goes fullscreen; one opened with no tap
// behind it (a restored history entry, a reload, a driven walk) is refused
// ("Permissions check failed", plus Chromium's own "user gesture" error).
// Where the browser reports activation (navigator.userActivation), a request
// it would refuse is not made at all (#59/#60's finds, 2026-11-01); without
// that API it is asked as before and a refusal is swallowed with a warn
// (best-effort; on Android this works natively). Either way a refused screen
// stays in-page with the browser chrome visible, as it always did.
/** @returns {boolean} false only when the browser says no tap is behind this call */
function _mayRequestFullscreen() {
  const ua = typeof navigator !== 'undefined' ? /** @type {any} */ (navigator).userActivation : null;
  return !ua || typeof ua.isActive !== 'boolean' || ua.isActive;
}
/** @param {boolean} immersive */
function webSetImmersiveMode(immersive) {
  try {
    if (immersive) {
      const elem = /** @type {any} */ (document).documentElement;
      if (elem && typeof elem.requestFullscreen === 'function' && _mayRequestFullscreen()) {
        const result = elem.requestFullscreen();
        if (result && typeof result.catch === 'function') {
          result.catch((/** @type {any} */ e) => {
            if (typeof console !== 'undefined' && console.warn) {
              console.warn('[PlatformBridge] setImmersiveMode(true) requestFullscreen blocked:', e && e.message || e);
            }
          });
        }
      }
    } else {
      const doc = /** @type {any} */ (document);
      if (typeof doc.exitFullscreen === 'function' && doc.fullscreenElement) {
        const result = doc.exitFullscreen();
        if (result && typeof result.catch === 'function') {
          result.catch((/** @type {any} */ e) => {
            if (typeof console !== 'undefined' && console.warn) {
              console.warn('[PlatformBridge] setImmersiveMode(false) exitFullscreen failed:', e && e.message || e);
            }
          });
        }
      }
    }
  } catch (e) {
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[PlatformBridge] setImmersiveMode failed:', /** @type {any} */ (e).message || e);
    }
  }
}

// Web save-to-downloads — Blob + URL.createObjectURL + anchor click (W1.2
// Tier B.2). The browser's download manager IS the destination picker
// (the user's download settings choose the folder, or a "save as" dialog
// prompts), so this mirrors the SAF flow's outcome. Asynchronous to match
// the Android saveToFile contract: fires window.__onExportComplete with
// "ok" / "error:<reason>" instead of returning a value.
/**
 * How long a download's object URL stays alive after the click (W12, sweep
 * 2026-10-13). The browser starts the download asynchronously; WebKit in
 * particular can still be reading the Blob after click() returns, so revoking at
 * 0 ms could fail the file after 'ok' was already reported. A minute is far past
 * any download start and frees the Blob soon after.
 */
const DOWNLOAD_URL_TTL_MS = 60_000;

/**
 * Hand [blob] to the browser's download manager as [name]: an object URL on a
 * clicked <a download>, revoked DOWNLOAD_URL_TTL_MS later. Throws what Blob URL
 * creation throws; the callers report it.
 * @param {Blob} blob
 * @param {string} name
 * @returns {void}
 */
function webDownloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    try { URL.revokeObjectURL(url); a.remove(); } catch (_e) { /* DOM teardown best-effort */ }
  }, DOWNLOAD_URL_TTL_MS);
}

/**
 * @param {string} suggestedName
 * @param {string | Blob} content
 * @returns {void}
 */
function webSaveToFile(suggestedName, content) {
  /** @param {string} result */
  const report = (result) => {
    const cb = /** @type {any} */ (window).__onExportComplete;
    if (typeof cb === 'function') cb(result);
  };
  try {
    // The type follows the name (W12): the notes export is a .md file, not JSON.
    // A PNG (the Answers share card, O6) arrives as a Blob and keeps its own type.
    const type = /\.png$/i.test(suggestedName) ? 'image/png' : /\.md$/i.test(suggestedName) ? 'text/markdown' : 'application/json';
    webDownloadBlob(new Blob([content], { type }), suggestedName);
    report('ok');
  } catch (e) {
    report('error:' + (/** @type {any} */ (e) && /** @type {any} */ (e).message || e));
  }
}

// ── v3 streaming backup I/O (P2 — web side) ─────────────────────────────
// The bridge provides format-AGNOSTIC file primitives; SettingsScreen layers the
// container codec (writeContainer/readContainer) on top. The File System Access
// API (showSaveFilePicker/createWritable, Chromium/Edge) streams straight to disk
// so a GB-scale backup never sits whole in memory. Where it's absent
// (Firefox/Safari/most mobile web) we fall back to a Blob download — best-effort,
// bounded by available memory. The Android equivalents stream through the native
// chunked bridge (P3) and implement the SAME { write, close } / File contract.

/**
 * How long the destination picker may go unanswered before the reader is
 * OFFERED a way out. Measured (Verifier, fresh headless-Chromium profile):
 * `showSaveFilePicker` exists, opens a dialog that can never be shown, and its
 * promise NEVER settles — 30 s under a synthetic click and 30 s under a real
 * trusted page.mouse.click(), both leaving the reader on the export screen with
 * no error, no retry and no way forward. Four seconds is past where a picker
 * that is going to resolve has resolved, and short enough that nobody is left
 * staring at a dead screen.
 */
const PICKER_SLOW_MS = 4000;

/**
 * The Blob-download export sink. This is NOT an error path: WebKit has never
 * shipped the File System Access API, so every iOS reader takes it by default
 * and a large part of the flock exports this way every time. It is also what
 * the escape below hands back, so there is exactly ONE definition of "download
 * the backup" rather than a fallback and a near-copy of it.
 *
 * No streaming-to-disk here, so it is memory-bounded (best-effort for moderate
 * sizes; the GB-scale web path is the FS Access API / the Android native bridge).
 * @param {string} suggestedName
 * @returns {{ write: (chunk: Uint8Array) => Promise<void>, close: () => Promise<void>, abort: () => Promise<void>, kind?: 'download' }}
 */
function webBlobExportSink(suggestedName) {
  /** @type {Uint8Array[]} */
  const chunks = [];
  return {
    // lw-data-18: close() only STARTS a browser download; a caller must not take it as a file known to be saved.
    kind: 'download',
    write: (chunk) => { chunks.push(chunk.slice()); return Promise.resolve(); },
    // BAK5: nothing is written to disk until close() triggers the download, so
    // abort just drops the buffered chunks — no partial file can exist on this path.
    abort: () => { chunks.length = 0; return Promise.resolve(); },
    close: () => {
      try {
        // Cast: TS lib types Uint8Array as Uint8Array<ArrayBufferLike>, which it
        // won't accept as a BlobPart (wants ArrayBuffer-backed) — a runtime no-op.
        webDownloadBlob(new Blob(/** @type {any} */ (chunks), { type: 'application/octet-stream' }), suggestedName);
      } catch (e) { return Promise.reject(e); }
      return Promise.resolve();
    },
  };
}

/**
 * Open a streaming WRITE sink for an export. Returns { write, close, abort }, or
 * null if the user cancelled the destination picker. abort() discards a partial
 * write on failure (BAK5) so a mid-stream error can't leave a truncated backup.
 *
 * `opts.onSlow` is called once, with an `escape` function, if the destination
 * picker has neither resolved nor rejected after PICKER_SLOW_MS. Calling
 * `escape()` resolves this promise with the Blob-download sink. The caller owns
 * the affordance; this function owns which path actually writes.
 *
 * WHY AN OFFER AND NOT A TIMEOUT. `showSaveFilePicker` cannot be cancelled —
 * nothing in the File System Access API withdraws it — so a timer that gave up
 * and downloaded on its own would, against a picker that is merely SLOW (a real
 * dialog the reader is still reading), write a SECOND file. Two ways to write
 * one file is how a backup becomes two divergent backups, and this export is
 * the only backup this product has. So exactly one of the two paths claims the
 * export: whichever arrives first wins, and the loser becomes a no-op, checked
 * in every continuation including the one after `createWritable()` resolves.
 *
 * @param {string} suggestedName
 * @param {{ onSlow?: (escape: () => void) => void }} [opts]
 * @returns {Promise<{ write: (chunk: Uint8Array) => Promise<void>, close: () => Promise<void>, abort: () => Promise<void>, kind?: 'download' } | null>}
 */
function webOpenExportSink(suggestedName, opts) {
  const picker = /** @type {any} */ (window).showSaveFilePicker;
  if (typeof picker !== 'function') return Promise.resolve(webBlobExportSink(suggestedName));

  // The single claim on the export. `claim()` returns true to exactly one
  // caller, ever; every other continuation reads false and does nothing.
  let claimed = false;
  const claim = () => (claimed ? false : (claimed = true));

  return new Promise((resolve, reject) => {
    const onSlow = opts && opts.onSlow;
    // No offer is scheduled at all when the caller cannot present one — a timer
    // whose only effect is to call an absent callback is a timer that lies about
    // what this function does.
    /** @type {any} */
    let offer = typeof onSlow === 'function'
      ? setTimeout(() => {
        offer = null;
        onSlow(() => {
          if (!claim()) return;                       // the picker already won
          resolve(webBlobExportSink(suggestedName));
        });
      }, PICKER_SLOW_MS)
      : null;
    const cancelOffer = () => { if (offer != null) { clearTimeout(offer); offer = null; } };

    picker({
      suggestedName,
      types: [{ description: 'VOTReader backup', accept: { 'application/octet-stream': ['.votbak'] } }],
    }).then(
      async (/** @type {any} */ handle) => {
        if (claimed) return;                          // reader escaped; the handle is dropped unopened
        /** @type {any} */
        let writable;
        try { writable = await handle.createWritable(); } catch (e) { if (claim()) { cancelOffer(); reject(e); } return; }
        // The escape can fire DURING that await, which is why the claim is
        // taken here and not before it. createWritable() has already opened a
        // swap file, so losing the race means aborting it rather than leaking it.
        if (!claim()) { try { await writable.abort(); } catch (_e) { /* best-effort cleanup */ } return; }
        cancelOffer();
        resolve({
          write: (/** @type {Uint8Array} */ chunk) => writable.write(chunk),
          close: () => writable.close(),
          // BAK5: createWritable() commits to the target file only on close()
          // (temp-swap), so abort() drops the in-progress data and leaves the user's
          // existing file intact — deterministic cleanup instead of relying on GC of
          // an unclosed stream. The only backup must never leave a truncated .votbak.
          abort: () => writable.abort(),
        });
      },
      (/** @type {any} */ e) => {
        if (e && e.name === 'AbortError') { if (claim()) { cancelOffer(); resolve(null); } return; } // user cancelled
        if (claim()) { cancelOffer(); reject(e); }
      },
    );
  });
}

/**
 * Pick a backup file to import. Returns the File (a Blob the container reader can
 * slice) or null if cancelled. MUST be called synchronously from a user gesture
 * ([[file-input-user-gesture]]) — the caller awaits this from a click handler.
 * @returns {Promise<Blob | null>}
 */
function webPickImportFile() {
  const picker = /** @type {any} */ (window).showOpenFilePicker;
  if (typeof picker === 'function') {
    return picker({ multiple: false })
      .then((/** @type {any[]} */ handles) => (handles && handles[0] ? handles[0].getFile() : null))
      .catch((/** @type {any} */ e) => { if (e && e.name === 'AbortError') return null; throw e; });
  }
  // Fallback: a DOM file input; input.click() runs synchronously in the gesture.
  return new Promise((resolve, reject) => {
    let settled = false;
    let focusTimer = 0;
    /** @type {HTMLInputElement | null} */ let input = null;
    /** @type {() => void} */
    const cleanup = () => {
      if (focusTimer) { clearTimeout(focusTimer); focusTimer = 0; }
      window.removeEventListener('focus', onFocus);
    };
    /** @param {File | null} val */
    const done = (val) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(val);
    };
    const onFocus = () => {
      if (settled || focusTimer) return;
      focusTimer = /** @type {any} */ (setTimeout(() => {
        focusTimer = 0;
        if (!settled && (!input || !input.files || !input.files.length)) done(null);
      }, 1500));
    };
    try {
      input = document.createElement('input');
      input.type = 'file';
      // .txt: a backup sent from the app is named .votbak.txt (backup-flow.js _shareFile).
      input.accept = '.votbak,application/octet-stream,application/json,.json,.txt,text/plain';
      input.onchange = (/** @type {any} */ ev) => {
        const file = ev.target && ev.target.files && ev.target.files[0];
        done(file || null);
      };
      // A dismissed picker fires no change event; without this the await in
      // SettingsScreen's backup mutex never settles and Import stays busy.
      // 'cancel' on <input type=file>: Chromium 113+, Firefox 91+, Safari 16.4+.
      input.addEventListener('cancel', () => done(null));
      // Chromium 108-112 has no 'cancel': there, focus back with no file means it was dismissed. Nowhere else: a file
      // still coming from iCloud or Drive arrives well after the focus does, and would be taken for a dismissal.
      const chromium = /Chrom(?:e|ium)\/(\d+)/.exec(navigator.userAgent || '');
      if (chromium && Number(chromium[1]) < 113) window.addEventListener('focus', onFocus);
      input.click();
    } catch (e) {
      cleanup();
      reject(e);
    }
  });
}

// Web audio recording — MediaRecorder + AnalyserNode (W1.2 Tier C).
// Consolidates the existing inline MediaRecorder code from
// JournalRecordingSheet.jsx:118-279 per [[consolidate-dont-duplicate]].
// The component (Tier C consumer migration) becomes a pure UI shell with
// no platform branches — ALL recording state + lifecycle lives here.
//
// Architecture (per directives + memories):
// - Module-level _webRecorder holds session state (mediaStream,
//   mediaRecorder, audioContext, analyser, ampBuffer, chunks, timing).
// - Pre-allocated Uint8Array ampBuffer per [[amplitude-buffer-preallocation]] —
//   AnalyserNode.getByteTimeDomainData(buf) reuses the same buffer instance
//   across every amplitude poll (~50ms cadence) to avoid GC pressure.
// - requestMicPermission is fire-and-forget per [[explicit-async-decision]]:
//   getUserMedia + store stream + fire window.__onMicPermissionResult.
// - nativeRecordStop fires __onNativeRecordingComplete(b64, durMs, mime, blob?)
//   — one callback shape for both platforms ([[callback-flow-unification]]):
//   Android passes base64 (string-only bridge), web passes the Blob directly as
//   the 4th arg (J3 — no base64 round-trip) with b64=null; the consumer prefers
//   the blob and falls back to decoding b64.
// - MediaStream tracks are .stop()-ed on every exit path (stop / cancel /
//   error) per [[mediastream-track-cleanup]] — leaked tracks keep the mic
//   indicator active + hardware allocated.
// - Mime negotiation webm/opus → ogg/opus → mp4 (in Safari mp4 first: before
//   18.4 it records nothing else) → 'error:unsupported-codec', per
//   [[mediarecorder-mime-policy]] — NO wav fallback (would 10× per-memo
//   storage size).

const _webRecorder = {
  /** @type {any} */ mediaStream: null,
  /** @type {any} */ mediaRecorder: null,
  /** @type {any} */ audioContext: null,
  /** @type {any} */ analyser: null,
  /** @type {Uint8Array | null} */ ampBuffer: null,
  /** @type {any[]} */ chunks: [],
  /** @type {number} */ startTimeMs: 0,
  /** @type {number} */ accumulatedMs: 0,
  /** @type {string} */ mime: '',
  /** @type {'inactive'|'recording'|'paused'} */ state: 'inactive',
};

// Full session teardown — used by stop's onstop AND cancel AND error paths.
// Stops MediaStream tracks (releases mic + clears OS indicator), closes
// AudioContext, clears chunks. Safe to call multiple times (idempotent).
function _webRecorderCleanup() {
  if (_webRecorder.mediaStream) {
    try { _webRecorder.mediaStream.getTracks().forEach((/** @type {any} */ t) => t.stop()); } catch (_e) { /* best-effort */ }
    _webRecorder.mediaStream = null;
  }
  if (_webRecorder.audioContext) {
    try { _webRecorder.audioContext.close(); } catch (_e) { /* best-effort */ }
    _webRecorder.audioContext = null;
  }
  _webRecorder.analyser = null;
  _webRecorder.ampBuffer = null;
  _webRecorder.chunks = [];
  _webRecorder.mediaRecorder = null;
  _webRecorder.state = 'inactive';
  _webRecorder.startTimeMs = 0;
  _webRecorder.accumulatedMs = 0;
  _webRecorder.mime = '';
}

// Fire __onNativeRecordingComplete(base64, durationMs, mime, blob) — the global
// callback that the consumer (JournalRecordingSheet) installs before recording
// starts. Android passes base64 (its bridge is string-only) and no blob; web
// passes the assembled Blob DIRECTLY as the 4th arg (CLAUDE.md rule 5 — no
// base64 encode/decode round-trip held in heap) and the consumer prefers it.
// Wrapped in try/catch so a consumer-side throw doesn't leak out of the bridge.
/**
 * @param {string | null} b64
 * @param {number} durMs
 * @param {string} mime
 * @param {Blob} [blob] - web only: the recording Blob, passed straight through
 *   to skip a base64 round-trip; Android omits it and the consumer uses b64.
 */
function _fireRecordingComplete(b64, durMs, mime, blob) {
  const cb = /** @type {any} */ (window).__onNativeRecordingComplete;
  if (typeof cb === 'function') {
    try { cb(b64, durMs, mime, blob); } catch (e) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[PlatformBridge] __onNativeRecordingComplete consumer threw:', /** @type {any} */ (e).message || e);
      }
    }
  }
}

function webRequestMicPermission() {
  // Fire-and-forget: getUserMedia is async, but the bridge contract is
  // sync void. Caller installs window.__onMicPermissionResult BEFORE
  // calling; we fire it from the async result. Stream is stored for
  // nativeRecordStart to consume next.
  const cbName = '__onMicPermissionResult';
  /** @param {boolean} granted */
  const fire = (granted) => {
    const cb = /** @type {any} */ (window)[cbName];
    if (typeof cb === 'function') {
      try { cb(granted); } catch (_e) { /* consumer-side error — best-effort */ }
    }
  };
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    fire(false);
    return;
  }
  navigator.mediaDevices.getUserMedia({ audio: true })
    .then((/** @type {any} */ stream) => {
      /** @param {any} s */
      const stopStream = (s) => { try { s.getTracks().forEach((/** @type {any} */ t) => t.stop()); } catch (_e) { /* best-effort */ } };
      // W15: nobody is waiting any more (the sheet closed, or its watchdog gave up, while the
      // browser's prompt was up). Storing the stream left the mic on with no one to stop it.
      if (typeof (/** @type {any} */ (window))[cbName] !== 'function') { stopStream(stream); return; }
      // A stream from an earlier ask that never started recording is replaced, so stop it first.
      if (_webRecorder.mediaStream && _webRecorder.mediaStream !== stream && !_webRecorder.mediaRecorder) {
        stopStream(_webRecorder.mediaStream);
      }
      // Store the stream for nativeRecordStart to use
      _webRecorder.mediaStream = stream;
      fire(true);
    })
    .catch((/** @type {any} */ _err) => {
      // NotAllowedError / NotFoundError / NotReadableError / etc.
      fire(false);
    });
}

/** @returns {string} */
function webNativeRecordStart() {
  if (typeof MediaRecorder === 'undefined') return 'error:no-MediaRecorder';
  if (!_webRecorder.mediaStream) return 'error:no-stream';

  // Safari before 18.4 records mp4 and nothing else, and one that knows webm still plays mp4 on every Apple phone the
  // note may move to: there it is mp4 (AAC, as the Android app records), elsewhere opus.
  const opus = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus'];
  const candidates = /^Apple/.test(navigator.vendor || '') ? ['audio/mp4', ...opus] : [...opus, 'audio/mp4'];
  let mime = '';
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(c)) { mime = c; break; }
  }
  if (!mime) {
    // None of them — surface clean error, DO NOT fall back to wav
    _webRecorderCleanup();
    return 'error:unsupported-codec';
  }

  /** @type {any} */ let rec;
  try {
    rec = new MediaRecorder(_webRecorder.mediaStream, mime === 'audio/mp4' ? { mimeType: mime, audioBitsPerSecond: 96000 } : { mimeType: mime });
  } catch (e) {
    _webRecorderCleanup();
    return 'error:' + ((/** @type {any} */ (e) && /** @type {any} */ (e).message) || e);
  }

  _webRecorder.mediaRecorder = rec;
  _webRecorder.chunks = [];
  _webRecorder.mime = mime;

  rec.ondataavailable = (/** @type {any} */ e) => {
    if (!(e.data && e.data.size > 0)) return;
    // Kept as bytes: when iOS ends its storage process every Blob in the page is dead (storage-door.js), and new Blob()
    // leaves dead pieces out without a word.
    const own = _webRecorder.chunks, i = own.push(e.data) - 1;
    e.data.arrayBuffer().then((/** @type {ArrayBuffer} */ b) => { own[i] = b; }, () => {});
  };
  rec.onstop = () => {
    // J3: hand the assembled Blob STRAIGHT to the consumer — no base64 round
    // trip. readAsDataURL held the whole recording as a ~1.33x base64 string in
    // heap (CLAUDE.md rule 5); the web consumer already wants a Blob, so pass it
    // as the 4th arg and skip both the encode here and the atob in the consumer.
    // b64 is null on web; the consumer prefers the blob. Android still passes
    // base64 (its string-only native bridge can't carry a Blob). Building the
    // Blob copies the chunks' data, so the immediate cleanup() (which clears
    // _webRecorder.chunks) cannot invalidate it.
    const finalMime = _webRecorder.mime || mime;
    const blob = new Blob(_webRecorder.chunks, { type: finalMime });
    // 'recording' still: the browser stopped it by itself (the microphone was taken away)
    const durMs = _webRecorder.accumulatedMs + (_webRecorder.state === 'recording' ? Date.now() - _webRecorder.startTimeMs : 0);
    _fireRecordingComplete(null, durMs, finalMime, blob);
    _webRecorderCleanup();
  };

  // AnalyserNode for amplitude polling. Optional — if AudioContext isn't
  // available (rare), amplitude returns 0 and the waveform displays as
  // baseline. Pre-allocated buffer per [[amplitude-buffer-preallocation]].
  try {
    const AudioCtx = /** @type {any} */ (window).AudioContext || /** @type {any} */ (window).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      _webRecorder.audioContext = ctx;
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(() => {});   // Safari: the tap is spent on the microphone's question
      const source = ctx.createMediaStreamSource(_webRecorder.mediaStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      _webRecorder.analyser = analyser;
      _webRecorder.ampBuffer = new Uint8Array(analyser.frequencyBinCount);
    }
  } catch (_e) { /* analyser is optional */ }

  // ds5 s36.2: a throwing start keeps the bridge's 'error:<reason>' contract and lets go of the mic
  // and the AudioContext, like every other failure above.
  try {
    rec.start(250);  // 250 ms chunk interval — preserved from production code
  } catch (e) {
    _webRecorderCleanup();
    return 'error:' + ((/** @type {any} */ (e) && /** @type {any} */ (e).message) || e);
  }
  _webRecorder.startTimeMs = Date.now();
  _webRecorder.accumulatedMs = 0;
  _webRecorder.state = 'recording';
  // A call comes in, the phone locks: Safari takes the microphone away and says no more than this, and the time ran on
  // over silence. The take waits instead, as it does on Android (sweep W14).
  const mic = _webRecorder.mediaStream.getTracks()[0];
  if (mic) mic.onmute = () => {
    const cb = /** @type {any} */ (window).__onNativeRecordingPaused;
    if (webNativeRecordPause() === 'ok' && cb) cb();
  };
  return 'ok';
}

/** @returns {string} */
function webNativeRecordPause() {
  if (!_webRecorder.mediaRecorder || _webRecorder.state !== 'recording') return 'error:not-recording';
  try {
    _webRecorder.mediaRecorder.pause();
  } catch (e) {
    return 'error:' + ((/** @type {any} */ (e) && /** @type {any} */ (e).message) || e);
  }
  _webRecorder.accumulatedMs += Date.now() - _webRecorder.startTimeMs;
  _webRecorder.state = 'paused';
  return 'ok';
}

/** @returns {string} */
function webNativeRecordResume() {
  if (!_webRecorder.mediaRecorder || _webRecorder.state !== 'paused') return 'error:not-paused';
  try {
    _webRecorder.mediaRecorder.resume();
  } catch (e) {
    return 'error:' + ((/** @type {any} */ (e) && /** @type {any} */ (e).message) || e);
  }
  const ctx = _webRecorder.audioContext;
  if (ctx && ctx.resume && ctx.state !== 'running') ctx.resume().catch(() => {});   // Safari leaves it interrupted: a flat wave
  _webRecorder.startTimeMs = Date.now();
  _webRecorder.state = 'recording';
  return 'ok';
}

/**
 * Per [[amplitude-buffer-preallocation]], reuses the pre-allocated
 * ampBuffer (never allocates per-call). Computes RMS from time-domain
 * data (matches the existing production code's tuning) and maps to
 * Android's 0-32767 contract for getMaxAmplitude parity.
 * @returns {number}
 */
function webNativeRecordAmplitude() {
  if (!_webRecorder.analyser || !_webRecorder.ampBuffer) return 0;
  _webRecorder.analyser.getByteTimeDomainData(_webRecorder.ampBuffer);
  const buf = _webRecorder.ampBuffer;
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = (buf[i] - 128) / 128;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / buf.length);
  return Math.round(rms * 32767);  // map RMS [0,1] → amp [0,32767]
}

function webNativeRecordStop() {
  if (!_webRecorder.mediaRecorder) return;
  // Snapshot duration BEFORE stopping (onstop runs async and reads accumulatedMs)
  if (_webRecorder.state === 'recording') {
    _webRecorder.accumulatedMs += Date.now() - _webRecorder.startTimeMs;
  }
  _webRecorder.state = 'inactive';
  try {
    _webRecorder.mediaRecorder.stop();  // triggers onstop → fires __onNativeRecordingComplete
  } catch (_e) {
    // Stop failed — fire callback with null to unblock the consumer
    _fireRecordingComplete(null, 0, _webRecorder.mime);
    _webRecorderCleanup();
  }
}

/**
 * The take so far, still recording (lw-data-13): the chunks MediaRecorder has handed over (every 250 ms) as one
 * Blob, and the time recorded. Stitched chunks of one recorder are one playable file. Null with nothing yet.
 * @returns {{ blob: Blob, durMs: number, mime: string } | null}
 */
function webNativeRecordSnapshot() {
  const r = _webRecorder;
  if (!r.mediaRecorder || !r.chunks || !r.chunks.length) return null;
  const durMs = r.accumulatedMs + (r.state === 'recording' ? Date.now() - r.startTimeMs : 0);
  return { blob: new Blob(r.chunks, { type: r.mime }), durMs, mime: r.mime };
}

function webNativeRecordCancel() {
  // Discard recording WITHOUT firing __onNativeRecordingComplete. Per
  // [[mediastream-track-cleanup]] this must stop all tracks so the mic
  // indicator goes off + the hardware is released.
  if (_webRecorder.mediaRecorder) {
    try {
      _webRecorder.mediaRecorder.onstop = null;  // suppress the callback fire
      if (_webRecorder.mediaRecorder.state !== 'inactive') {
        _webRecorder.mediaRecorder.stop();
      }
    } catch (_e) { /* best-effort */ }
  }
  _webRecorderCleanup();
}

function paintThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  const tint = _barTint ? getComputedStyle(document.body).getPropertyValue(_barTint).trim() : '';
  meta.setAttribute('content', tint || (_barLight ? '#f5ecdb' : '#000000'));
}

/** @type {PlatformBridgeShape} */
const webImpl = {
  // Category 1 — genuine no-ops on web
  // pwa-bars: CSS body.light paints the page; an installed PWA paints the phone's status + gesture bars from
  // meta theme-color, so keep it in step (the bar black on dark, the light theme's --bg on light).
  setLightStatusBar: (light) => { _barLight = light; paintThemeColor(); },
  setStatusBarTint: (cssVar) => { _barTint = cssVar; paintThemeColor(); },
  onAppReady: () => {},          // #1: web has no native splash to release
  startAudioSession: () => {},   // Browser handles audio session natively
  endAudioSession: () => {},

  // Category 2 — safe defaults
  // W7.4: the JS DiagnosticLog IS the web crash log (no native log to merge).
  getCrashLog: () => DiagnosticLog.toJSON(),
  // NTV3: web has no app-managed Garden cache (Garden <img>s are browser
  // HTTP-cached); "Clear All" deletes the IDB data, so this is a genuine no-op.
  clearGardenCache: () => {},
  // sh1: the web's share sheet is navigator.share, which utils/copy-share.js
  // calls itself; there is no second one to reach, so the text is never taken.
  shareText: () => false,
  // The share card (O6) likewise: copy-share.js shareCanvasImage hands the web navigator.share the file.
  shareImage: () => false,

  // Category 3 — real web impls
  setKeepScreenOn: webSetKeepScreenOn,       // Tier B.1 (WakeLock + de-dup)
  saveToFile: webSaveToFile,                 // Tier B.2 (Blob + URL.createObjectURL + anchor → __onExportComplete)
  openExportSink: webOpenExportSink,         // P2 (FS Access API writable / Blob-download fallback)
  pickImportFile: webPickImportFile,         // P2 (FS Access API open / DOM input → File)
  // v3 native chunked bridge — Android-only (web uses openExportSink/pickImportFile above)
  v3ExportOpen: v3AndroidOnly('v3ExportOpen'),
  v3ExportBegin: v3AndroidOnly('v3ExportBegin'),
  v3ExportWriteBlob: v3AndroidOnly('v3ExportWriteBlob'),
  v3ExportChunk: v3AndroidOnly('v3ExportChunk'),
  v3ExportFinish: v3AndroidOnly('v3ExportFinish'),
  v3ImportOpen: v3AndroidOnly('v3ImportOpen'),
  v3ImportBegin: v3AndroidOnly('v3ImportBegin'),
  v3ImportNextBlob: v3AndroidOnly('v3ImportNextBlob'),
  v3ImportReadChunk: v3AndroidOnly('v3ImportReadChunk'),
  v3ImportVerify: v3AndroidOnly('v3ImportVerify'),
  v3ImportClose: v3AndroidOnly('v3ImportClose'),
  setImmersiveMode: webSetImmersiveMode,     // Tier B.3 (Fullscreen API, best-effort)
  // Tier C (W1.4): MediaRecorder + AnalyserNode recording flow
  requestMicPermission: webRequestMicPermission,
  nativeRecordStart: webNativeRecordStart,
  nativeRecordPause: webNativeRecordPause,
  nativeRecordResume: webNativeRecordResume,
  nativeRecordAmplitude: webNativeRecordAmplitude,
  nativeRecordStop: webNativeRecordStop,
  nativeRecordCancel: webNativeRecordCancel,
  // The web's take is already in its memo draft (lw-data-13), written before the sheet lets the recorder go.
  nativeRecordKeep: () => { webNativeRecordCancel(); return ''; },
  nativeRecordSnapshot: webNativeRecordSnapshot,
  // Web has no served-file dir: webNativeRecordStop hands the Blob straight to
  // __onNativeRecordingComplete, so there is never a second route to fall back to
  // and never a native copy to release. Inert, not unimplemented.
  // '[]' rather than the error sentinel: on web the answer is genuinely "I
  // looked and there is nothing", not "I could not look". Inert, not broken.
  nativeListRecordings: () => '[]',
  nativeReadRecording: () => null,
  nativeDeleteRecording: () => false,
  // Web keeps no voice memos on the device, so there is nothing for Clear All to remove here.
  nativeClearRecordings: () => {},

  // Category 4 — not-yet-implemented warnings (void returns only)
  haptic: notYetImplemented('haptic'),                       // future; haptic JS wiring not yet present
};

/**
 * The platform bridge. Selects between Android and Web impls at module
 * load time based on `window.AndroidBridge` presence. Consumers always
 * see the same shape (PlatformBridgeShape).
 *
 * @type {PlatformBridgeExport}
 */
export const PlatformBridge = /** @type {PlatformBridgeExport} */ (isAndroid ? androidImpl : webImpl);
PlatformBridge.isAndroid = isAndroid;

// ── The screen-on holder (audio2-1) ──────────────────────────────────────
// Two writers want the screen on: the reader's "Keep screen on" setting (useSettings) and a running autoscroll
// (use-autoscroll). They shared one flag, so the last write won: with the setting off, the settings effect wrote
// false mid-run (a speed tap re-ran it) and the phone locked under a running autoscroll. Each writer now owns its
// own hold and the platform gets `setting OR autoscroll`, on Android (the window flag) and on the web (the Wake
// Lock, which the web impl takes again each time the page is shown).
const _applyKeepScreenOn = PlatformBridge.setKeepScreenOn;
const _screenOnHolds = { setting: false, autoscroll: false };
const _applyScreenOnHolds = () => _applyKeepScreenOn(_screenOnHolds.setting || _screenOnHolds.autoscroll);
/** The reader's setting. */
PlatformBridge.setKeepScreenOn = (enabled) => { _screenOnHolds.setting = !!enabled; _applyScreenOnHolds(); };
/** A running autoscroll's hold, independent of the setting. */
PlatformBridge.holdScreenOn = (on) => { _screenOnHolds.autoscroll = !!on; _applyScreenOnHolds(); };
