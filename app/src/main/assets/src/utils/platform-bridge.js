// @ts-check
/* The one interface between the app and what it runs in: the Android app (AppInterface.kt is the contract) or a
   browser. Consumers call its methods, or read `PlatformBridge.isAndroid`; that question is answered only here. What
   only the phone app has is reached by its own modules (native-audio.js, offline-audio.js, snapshot-sink.js,
   plan-reminder.js: grep `AndroidBridge`).

   On the web a file picker or a download must be called within the tap. */

// getCrashLog puts its entries together with the native ones.
import { DiagnosticLog } from './diagnostic-log.js';

/**
 * @typedef {Object} PlatformBridgeShape
 * @property {(light: boolean) => void} setLightStatusBar
 * @property {(cssVar: string | null) => void} setStatusBarTint a dark colour of app.css ('--pl-frame') the bar wears while a frame of that colour stands under it; null: the theme's own
 * @property {(enabled: boolean) => void} setKeepScreenOn
 * @property {() => void} onAppReady
 * @property {(immersive: boolean) => void} setImmersiveMode
 * @property {() => boolean} isImmersive  is the page full screen? Android cannot be asked: it is what it was told last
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

// ── getCrashLog ──
// The native log is a JSON array of { t, lvl, tag, msg }, as DiagnosticLog's entries are: one list, sorted by time. A
// native log that cannot be read leaves the other.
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

// Light or dark from the theme, and a dark tint from a frame that reaches up to the bar (reading in a plan). Kept
// apart, so that neither undoes the other.
let _barLight = false;
let _barTint = /** @type {string | null} */ (null);

// ── Android: each method straight to window.AndroidBridge ──
// The page draws under the bar here, so only the bar's icons follow a tint.
/** The page draws under the bar here, so only the bar's icons follow a tint: light ones on the dark frame, while the navigation bar below keeps the theme's. */
function paintStatusIcons() {
  const b = /** @type {any} */ (window).AndroidBridge;
  b.setLightStatusBar(_barLight);
  if (_barTint && typeof b.setLightStatusIcons === 'function') b.setLightStatusIcons(false);
}

let _immersive = false;

/** @type {PlatformBridgeShape} */
const androidImpl = {
  setLightStatusBar: (light) => { _barLight = light; paintStatusIcons(); },
  setStatusBarTint: (cssVar) => { _barTint = cssVar; paintStatusIcons(); },
  setKeepScreenOn: (enabled) => /** @type {any} */ (window).AndroidBridge.setKeepScreenOn(enabled),
  onAppReady: () => /** @type {any} */ (window).AndroidBridge.onAppReady(),
  setImmersiveMode: (immersive) => { _immersive = !!immersive; /** @type {any} */ (window).AndroidBridge.setImmersiveMode(immersive); },
  isImmersive: () => _immersive,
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
  // A take is kept without the reader's Discard: it stays in recordings/, and its name comes back ("" when nothing was
  // recording), for utils/native-memo-recovery.js.
  nativeRecordKeep: () => String(/** @type {any} */ (window).AndroidBridge.nativeRecordKeep() || ''),
  // lw-data-13: the native take is a file on disk while it records; there is no in-memory copy to snapshot.
  nativeRecordSnapshot: () => null,
  // A JSON array of { name, size, mtime }, or "error:list_failed" when the folder could not be read: not the same as an
  // empty one.
  nativeListRecordings: () => /** @type {any} */ (window).AndroidBridge.nativeListRecordings(),
  nativeReadRecording: (name) => /** @type {any} */ (window).AndroidBridge.nativeReadRecording(name),
  nativeDeleteRecording: (name) => /** @type {any} */ (window).AndroidBridge.nativeDeleteRecording(name),
  // Clear All My Data: every served memo on disk goes (NativeAudioRecorder.clearRecordings).
  nativeClearRecordings: () => /** @type {any} */ (window).AndroidBridge.nativeClearRecordings(),
  saveToFile: (name, content) => /** @type {any} */ (window).AndroidBridge.saveToFile(name, content),
  // For the web only: Android streams through the methods below.
  openExportSink: () => Promise.reject(new Error('openExportSink: web only')),
  pickImportFile: () => Promise.reject(new Error('pickImportFile: web only')),
  // A backup in slices over the bridge, as base64, for the bridge carries only strings. The two that open a picker
  // answer by __onV3ExportReady / __onV3ImportReady; the others at once: "ok" or "error:<reason>", v3ImportBegin
  // "v3:<manifest>" or "legacy:<json>", v3ImportReadChunk base64, "" at the end or "error:". Driven by backup-flow.js.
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
  // The phone's share sheet: the WebView has no navigator.share. False when the text is empty or too long
  // (utils/copy-share.js copies it then).
  shareText: (text) => /** @type {any} */ (window).AndroidBridge.shareText(text),
  // The same with a PNG as base64. False when it is empty or too big.
  shareImage: (b64) => /** @type {any} */ (window).AndroidBridge.shareImage(b64),
};

// ── Web ──
// What the browser does by itself does nothing here; what has a sensible answer gives it; the rest is done below.
// Recording answers "error:<reason>" as NativeAudioRecorder does.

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
 * On the web a backup goes through openExportSink and pickImportFile. These throw, so that a wrong call shows.
 * @param {string} name
 * @returns {(...args: any[]) => never}
 */
const v3AndroidOnly = (name) => () => {
  throw new Error(`${name}: Android-only`);
};

// The browser lets the lock go whenever the page is hidden, so the wish is kept here and the lock asked for again each
// time the page is shown. One that arrives after the setting was turned off is released. Nobody waits for it, and a
// failure is logged once until it works again.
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

// The Garden and the Scripture Web ask for the whole screen just after the tap that opened them. A browser refuses
// without a recent tap (a reload, Back): where it says so (navigator.userActivation) it is not asked at all. Refused,
// the screen stays in the page.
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
              console.warn('[PlatformBridge] requestFullscreen blocked:', e && e.message || e);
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

// Through the browser's own downloads. Answers by window.__onExportComplete ("ok" or "error:<reason>"), as Android
// does.
/** WebKit can still be reading the blob after click() returns. */
const DOWNLOAD_URL_TTL_MS = 60_000;

/**
 * A blob as a download called [name]. Throws when it cannot.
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

// ── The file of a backup on the web ──
// Written straight to the disk where the browser can (showSaveFilePicker), else as a download, which must fit in
// memory. backup-container.js knows the format, this does not.

/** A picker can open unseen and never settle: after this the reader is offered a way out. */
const PICKER_SLOW_MS = 4000;

/**
 * The backup as a download: the usual way in Safari, which has no save picker, and what `escape` below gives.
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
 * Open what an export writes to: { write, close, abort }, or null when the reader cancelled. abort() leaves no cut file
 * behind.
 * `opts.onSlow(escape)` is called once when the picker has not answered in PICKER_SLOW_MS; `escape()` takes the
 * download instead. Offered and never done by itself: a picker cannot be withdrawn, and a slow one would give a second
 * file. Whichever comes first writes, the other does nothing.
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
    // No timer when the caller has nothing to show.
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
        // The escape may have been taken meanwhile: drop the file createWritable() opened.
        if (!claim()) { try { await writable.abort(); } catch (_e) { /* best-effort cleanup */ } return; }
        cancelOffer();
        resolve({
          write: (/** @type {Uint8Array} */ chunk) => writable.write(chunk),
          close: () => writable.close(),
          // Only close() puts the file in place, so this leaves the old one as it was.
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
 * The picked File, or null. Call it within the tap.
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
      // Else the import would wait for good.
      input.addEventListener('cancel', () => done(null));
      // These have no 'cancel' event: focus back without a file means closed. Not elsewhere: a file from iCloud or
      // Drive comes well after the focus.
      const chromium = /Chrom(?:e|ium)\/(\d+)/.exec(navigator.userAgent || '');
      if (chromium && Number(chromium[1]) < 113) window.addEventListener('focus', onFocus);
      input.click();
    } catch (e) {
      cleanup();
      reject(e);
    }
  });
}

// ── Recording on the web: MediaRecorder, and an AnalyserNode for the level ──
// The session stands here, and the sheet only draws it. Tracks are stopped on every way out, or the microphone stays
// on. The finished take goes to __onNativeRecordingComplete(b64, ms, mime, blob): the blob here, base64 on Android. No
// wav: ten times the size.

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

// End the session: tracks, audio context, pieces. May be called twice.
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

// Calls what JournalRecordingSheet put there before the recording began; an error in it stays there.
/**
 * @param {string | null} b64
 * @param {number} durMs
 * @param {string} mime
 * @param {Blob} [blob] - web only: the recording Blob, passed straight through
 * to skip a base64 round-trip; Android omits it and the consumer uses b64.
 */
function _fireRecordingComplete(b64, durMs, mime, blob) {
  const cb = /** @type {any} */ (window).__onNativeRecordingComplete;
  if (typeof cb === 'function') {
    try { cb(b64, durMs, mime, blob); } catch (e) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[PlatformBridge] recording consumer threw:', /** @type {any} */ (e).message || e);
      }
    }
  }
}

function webRequestMicPermission() {
  // The answer comes by window.__onMicPermissionResult, and the stream waits here for nativeRecordStart.
  const cbName = '__onMicPermissionResult';
  /** @param {[granted: boolean, why?: string]} answer */
  const fire = (...answer) => {
    const cb = /** @type {any} */ (window)[cbName];
    if (typeof cb === 'function') {
      try { cb(...answer); } catch (_e) { /* consumer-side error — best-effort */ }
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
      // Nobody waits any more (the sheet closed): the microphone must not stay on.
      if (typeof (/** @type {any} */ (window))[cbName] !== 'function') { stopStream(stream); return; }
      // A stream from an earlier ask that never started recording is replaced, so stop it first.
      if (_webRecorder.mediaStream && _webRecorder.mediaStream !== stream && !_webRecorder.mediaRecorder) {
        stopStream(_webRecorder.mediaStream);
      }
      // Store the stream for nativeRecordStart to use
      _webRecorder.mediaStream = stream;
      fire(true);
    })
    // Refused, none there or held by another app: NotAllowedError / NotFoundError / NotReadableError / etc.
    .catch((/** @type {any} */ err) => fire(false, String(err && err.name)));
}

/** @returns {string} */
function webNativeRecordStart() {
  if (typeof MediaRecorder === 'undefined') return 'error:no-MediaRecorder';
  if (!_webRecorder.mediaStream) return 'error:no-stream';

  // Safari before 18.4 records only mp4, and no Apple phone should get anything else; elsewhere opus.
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
    // The blob itself: as base64 the whole take would stand in memory once more. It is a copy, so cleanup() cannot harm
    // it.
    const finalMime = _webRecorder.mime || mime;
    const blob = new Blob(_webRecorder.chunks, { type: finalMime });
    // 'recording' still: the browser stopped it by itself (the microphone was taken away)
    const durMs = _webRecorder.accumulatedMs + (_webRecorder.state === 'recording' ? Date.now() - _webRecorder.startTimeMs : 0);
    _fireRecordingComplete(null, durMs, finalMime, blob);
    _webRecorderCleanup();
  };

  // For the level only: without it the wave stays flat.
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
  // On a call or a locked phone Safari takes the microphone away and says only this: the take waits, as on Android.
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
 * In Android's 0-32767. The buffer is used again at every call.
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
 * The take so far, while it goes on: the pieces of one recorder make a playable file. Null with nothing yet.
 * @returns {{ blob: Blob, durMs: number, mime: string } | null}
 */
function webNativeRecordSnapshot() {
  const r = _webRecorder;
  if (!r.mediaRecorder || !r.chunks || !r.chunks.length) return null;
  const durMs = r.accumulatedMs + (r.state === 'recording' ? Date.now() - r.startTimeMs : 0);
  return { blob: new Blob(r.chunks, { type: r.mime }), durMs, mime: r.mime };
}

function webNativeRecordCancel() {
  // Thrown away, and nobody is told.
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
  // An installed app's bars take their color from meta theme-color.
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
  isImmersive: () => !!document.fullscreenElement,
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
  // Nothing is kept on the web, so there is nothing to find again.
  nativeListRecordings: () => '[]',
  nativeReadRecording: () => null,
  nativeDeleteRecording: () => false,
  // Web keeps no voice memos on the device, so there is nothing for Clear All to remove here.
  nativeClearRecordings: () => {},

  // Category 4 — not-yet-implemented warnings (void returns only)
  haptic: notYetImplemented('haptic'),                       // future; haptic JS wiring not yet present
};

/**
 * Chosen once, at load.
 * @type {PlatformBridgeExport}
 */
export const PlatformBridge = /** @type {PlatformBridgeExport} */ (isAndroid ? androidImpl : webImpl);
PlatformBridge.isAndroid = isAndroid;

// ── Who keeps the screen on ──
// The reader's setting and a running autoscroll each have a hold of their own, and the platform gets either one: with
// one flag the last to write would win, and the phone lock under a running autoscroll.
const _applyKeepScreenOn = PlatformBridge.setKeepScreenOn;
const _screenOnHolds = { setting: false, autoscroll: false };
const _applyScreenOnHolds = () => _applyKeepScreenOn(_screenOnHolds.setting || _screenOnHolds.autoscroll);
/** The reader's setting. */
PlatformBridge.setKeepScreenOn = (enabled) => { _screenOnHolds.setting = !!enabled; _applyScreenOnHolds(); };
/** A running autoscroll's hold, independent of the setting. */
PlatformBridge.holdScreenOn = (on) => { _screenOnHolds.autoscroll = !!on; _applyScreenOnHolds(); };
