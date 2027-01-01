/* ═══════════════════════════════════════════════════════════════════════
   copy-share — what happened when a reader copied or shared a passage
   ═══════════════════════════════════════════════════════════════════════
   Pure outcome helpers (inlined into bundle-d; SelectionToolbar and
   NoteSheet are the callers). Until A15 (2026-09-22) both callers fired
   navigator.clipboard.writeText / navigator.share, swallowed the promise
   with `.catch(() => {})` and cleared the selection in the same tick. A
   browser that denies clipboard access (an iframe without clipboard-write,
   an insecure origin, a WebView without the async Clipboard API, a denied
   permission prompt) therefore lost the reader's quote in silence: the
   toolbar closed and nothing reached the clipboard.

   These helpers never reject. They resolve one word the caller acts on:

     'copied'          the text is on the clipboard          -> say "Copied"
     'copied-instead'  no share target, so it was copied     -> say so, and
                                                                 to paste it
     'shared'          the native share sheet completed      -> quiet (the
                                                                 sheet was the
                                                                 feedback)
     'cancelled'       the reader closed the share sheet     -> quiet: an
                       (AbortError)                             intentional
                                                                 cancel is not
                                                                 an error
     'failed'          nothing reached the clipboard or a    -> keep the text
                       share target                             on screen with
                                                                 a retry
                                                                 (CopyFallbackSheet)

   copyFromSelection() is the retry path: it runs synchronously inside the
   reader's tap on "Try again", with the fallback sheet's textarea
   selected, so the legacy execCommand('copy') can succeed where the async
   API was refused, and the async API gets a fresh user activation.

   sh1 (Corbin 2026-09-27): the Android app's WebView has no
   navigator.share, so until now Share there always copied instead. The
   phone's own share sheet (Messages, WhatsApp, email…) now comes through
   the bridge (PlatformBridge.shareText, AppInterface.shareText) and is
   tried first. Android cannot say whether the reader then shared or
   closed the sheet, so its answer is 'shared' (quiet, as a cancel is); a
   text it refuses (empty, or too long for one share) is copied instead.
   ═══════════════════════════════════════════════════════════════════════ */

/** @typedef {'copied' | 'failed'} CopyOutcome */
/** @typedef {'shared' | 'cancelled' | 'copied-instead' | 'failed'} ShareOutcome */

/** How long the async Clipboard API gets to answer before the copy counts as failed. */
export const COPY_WAIT_MS = 2000;

/**
 * Put `text` on the clipboard with the async Clipboard API. A browser that never answers (some inside other apps) has
 * failed after `waitMs`, so every Copy says how it went.
 * @param {string} text
 * @param {number} [waitMs]
 * @returns {Promise<CopyOutcome>}
 */
export function copyText(text, waitMs = COPY_WAIT_MS) {
  return new Promise((resolve) => {
    /** @type {any} */ let timer = null;
    const say = (/** @type {CopyOutcome} */ outcome) => { clearTimeout(timer); resolve(outcome); };
    try {
      const cb = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
      if (!cb || typeof cb.writeText !== 'function') { say('failed'); return; }
      timer = setTimeout(() => say('failed'), waitMs);
      Promise.resolve(cb.writeText(text)).then(() => say('copied'), () => say('failed'));
    } catch (_e) {
      say('failed');   // a getter or writeText itself can throw at once in exotic hosts
    }
  });
}

/**
 * Put `text` on the clipboard from inside the reader's tap, with the passage
 * still selected (a reader's report, 2026-11-20: "I hit copy and nothing
 * happens. Then the highlighted area is deselected", on two Answers topics).
 * The Copy button had one way to the clipboard, the async API, and showed its
 * answer only once that promise settled: a browser that never settles it (an
 * in-app browser, a web view with the API half there) said nothing at all, no
 * "Copied" and no retry sheet, while the selection had already been cleared.
 *
 * So the copy goes the way the phone's own Copy does first: execCommand('copy')
 * inside the tap raises a `copy` event, and a listener for that one event puts
 * `text` on it. That needs no permission and no promise. Only when the browser
 * refuses it (or raises no event) is the async API tried, and it is given
 * COPY_WAIT_MS: no answer by then is 'failed', and the retry sheet keeps the
 * words on screen. Call it BEFORE clearing the selection: Safari raises the
 * event only with something selected. Never rejects.
 * @param {string} text
 * @param {number} [waitMs]
 * @returns {Promise<CopyOutcome>}
 */
export function copyNow(text, waitMs = COPY_WAIT_MS) {
  let put = false;
  const onCopy = (/** @type {any} */ e) => {
    if (!e || !e.clipboardData || typeof e.clipboardData.setData !== 'function') return;
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
    e.stopImmediatePropagation();   // this copy's words are `text`; the reading page's own listener would re-derive them
    put = true;
  };
  try {
    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      document.addEventListener('copy', onCopy, true);
      let ok = false;
      try { ok = document.execCommand('copy') === true; } finally { document.removeEventListener('copy', onCopy, true); }
      if (ok && put) return Promise.resolve(/** @type {CopyOutcome} */ ('copied'));
    }
  } catch (_e) {
    // execCommand throws in some hosts; the async API below still gets its try.
  }
  return copyText(text, waitMs);
}

/**
 * The Android app's share sheet (sh1): true when the phone took the text.
 * False on the web (no bridge), and when the bridge refuses or throws.
 * @param {string} text
 * @returns {boolean}
 */
function appShareSheet(text) {
  try {
    return typeof PlatformBridge !== 'undefined' && !!PlatformBridge && PlatformBridge.isAndroid === true
      && typeof PlatformBridge.shareText === 'function' && PlatformBridge.shareText(text) === true;
  } catch (_e) {
    return false;
  }
}

/** @type {Set<(up: boolean) => void>} */
const _watchers = new Set();
/** Hear the phone's own share sheet come up over the page (true) and go (false). @param {(up: boolean) => void} cb @returns {() => void} the way to stop */
export function watchShareSheet(cb) { _watchers.add(cb); return () => { _watchers.delete(cb); }; }

/**
 * Share `text` through the native share sheet; without one, or when the
 * share fails for any reason other than the reader cancelling, copy it.
 * @param {string} text
 * @returns {Promise<ShareOutcome>}
 */
export function shareText(text) {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const copyInstead = () => copyText(text).then(
    (r) => /** @type {ShareOutcome} */ (r === 'copied' ? 'copied-instead' : 'failed'),
  );
  if (appShareSheet(text)) return Promise.resolve(/** @type {ShareOutcome} */ ('shared'));
  if (!nav || typeof nav.share !== 'function') return copyInstead();
  /** @type {Promise<void>} */
  let pending;
  try {
    pending = Promise.resolve(nav.share({ text }));
  } catch (e) {
    pending = Promise.reject(e);
  }
  const say = (/** @type {boolean} */ up) => _watchers.forEach((cb) => cb(up));
  say(true);
  return pending.finally(() => say(false)).then(
    () => /** @type {ShareOutcome} */ ('shared'),
    (err) => (err && err.name === 'AbortError'
      ? /** @type {ShareOutcome} */ ('cancelled')
      : copyInstead()),
  );
}

/**
 * lw-data-3: whether Share can reach a share sheet here: the Android app's (sh1) or the browser's Web Share API.
 * Where neither exists shareText() can only copy, so a Share row that would copy is hidden instead.
 * @returns {boolean}
 */
export function canShareText() {
  try {
    if (typeof PlatformBridge !== 'undefined' && !!PlatformBridge && PlatformBridge.isAndroid === true
      && typeof PlatformBridge.shareText === 'function') return true;
    return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  } catch (_e) {
    return false;
  }
}

/** Can this phone's share sheet take these files? (The Android app's web view has none.) @param {File[]} files */
export function canShareFiles(files) {
  try { return files.length > 0 && typeof navigator.share === 'function' && navigator.canShare({ files }); } catch (_e) { return false; }
}

/** Words and files in one share. Call it in the tap itself, the files at hand. @param {string} text @param {File[]} files @returns {Promise<ShareOutcome>} */
export function shareWithFiles(text, files) {
  let pending;
  try { pending = Promise.resolve(navigator.share({ text, files })); } catch (e) { pending = Promise.reject(e); }
  return pending.then(() => 'shared', (err) => (err && err.name === 'AbortError' ? 'cancelled' : 'failed'));
}

/** Can the page be printed from here? Not in the Android app: its web view has no print. */
function canPrint() {
  return typeof window.print === 'function' && !(typeof PlatformBridge !== 'undefined' && PlatformBridge && PlatformBridge.isAndroid === true);
}

/** How long an iPhone gets to begin printing before the reader is told that it will not. */
const PRINT_WAIT_MS = 2000;

/** Print the page on the screen; a PDF saved from there is named `name`. From the Home Screen, iOS 27 prints nothing and
 *  says nothing, no event either (WebKit bug 327504; iOS 26, and Safari itself, do print): `onNothing` is called then.
 *  @param {string} name @param {() => void} onNothing */
function printPage(name, onNothing) {
  const was = document.title;
  let began = /** @type {any} */ (navigator).standalone !== true;
  window.addEventListener('beforeprint', () => { began = true; }, { once: true });
  window.addEventListener('afterprint', () => { document.title = was; }, { once: true });
  document.title = name;
  window.print();
  setTimeout(() => { if (!began) { document.title = was; onNothing(); } }, PRINT_WAIT_MS);
}

/** The row of a page's ⋯ that prints it, or null where nothing prints. What is printed is the page on the screen, so the
 *  menu has to be off it first. @param {string} name what a PDF saved from there is called */
export function printItem(name) {
  const cannot = () => { if (typeof showToast === 'function') showToast({ id: 'vot-toast-copy', className: 'vot-toast', text: 'Couldn’t print here. Share it, and print it from there.' }); };
  return canPrint() ? { id: 'print', icon: 'pdf', label: 'Print or save as PDF', onSelect: () => { setTimeout(() => printPage(name, cannot), 80); } } : null;
}

/** What the reader calls each link (Settings > Sharing > Links open). */
export const LINK_NAME = { site: 'website', app: 'VOTReader' };
const OTHER_LINK_TOAST = 'vot-toast-share-link';
/** FEAT1 (st-share): after a note's Share the reader closed again, or one that could only copy, a toast names the link it
    carries and offers the other one by its name for this one share (the share sheet itself is the phone's, so the
    offer sits under it, in the app). A share that went out says nothing: it is done. The sentence is one of these fixed
    strings, never passage text (showToast's html is trusted markup only). Chosen words offer both links before (the
    selection's sheet).
    @param {'app' | 'site'} which @param {string} outcome @param {() => void} useOther */
export function offerOtherLink(which, outcome, useOther) {
  if (typeof showToast !== 'function' || outcome === 'shared') return;
  const sent = outcome === 'copied-instead' ? 'Copied with the ' + LINK_NAME[which] + ' link. Paste it where you want to share it.'
    : 'Not shared. Share sends the ' + LINK_NAME[which] + ' link.';
  showToast({
    id: OTHER_LINK_TOAST, className: 'vot-toast vot-toast-action', durationMs: 8000,
    html: sent + ' <button type="button" class="vot-escape-btn">Use the ' + LINK_NAME[which === 'site' ? 'app' : 'site'] + ' link</button>',
  });
  const el = typeof document !== 'undefined' ? document.getElementById(OTHER_LINK_TOAST) : null;
  const btn = el && el.querySelector('button');
  if (btn) btn.addEventListener('click', () => { if (typeof hideToast === 'function') hideToast(OTHER_LINK_TOAST); useOther(); }, { once: true });
}

/** Share `text`, and say what became of it where the phone's own sheet did not. @param {string} text @returns {Promise<ShareOutcome>} */
export function shareAndSay(text) {
  return shareText(text).then((r) => {
    const said = r === 'copied-instead' ? 'Copied. Paste it where you want to share it.' : r === 'failed' ? 'Couldn’t share' : '';
    if (said && typeof showToast === 'function') showToast({ id: 'vot-toast-copy', className: 'vot-toast', text: said });
    return r;
  });
}

/** @typedef {'shared' | 'cancelled' | 'saved' | 'failed'} ImageShareOutcome */

/**
 * A card drawn on the device (AnswersCardSheet) to the phone's share sheet, and only there or to the
 * reader's downloads: nothing is sent anywhere else. The Android app takes the PNG through the bridge
 * (PlatformBridge.shareImage); a browser that can share files gets navigator.share with it; one that
 * cannot, or whose share fails for any reason but the reader closing it, saves the PNG instead
 * (PlatformBridge.saveToFile, the app's one download path). Never rejects.
 * Pass the PNG made when the card was painted (`ready`) so navigator.share runs inside the tap
 * itself: a share called after toBlob's callback can outlive the tap's activation (a slow phone,
 * Safari) and be refused with NotAllowedError, which would save the PNG instead of sharing it.
 * @param {HTMLCanvasElement} canvas
 * @param {string} name the file's name
 * @param {Blob | null} [ready] the canvas's PNG, made ahead
 * @returns {Promise<ImageShareOutcome>}
 */
export function shareCanvasImage(canvas, name, ready) {
  const PB = typeof PlatformBridge !== 'undefined' ? PlatformBridge : null;
  if (PB && PB.isAndroid === true) {
    try {
      const url = canvas.toDataURL('image/png');
      const ok = typeof PB.shareImage === 'function' && PB.shareImage(url.slice(url.indexOf(',') + 1)) === true;
      return Promise.resolve(ok ? 'shared' : 'failed');
    } catch (_e) {
      return Promise.resolve('failed');
    }
  }
  /** @param {Blob} blob @returns {Promise<ImageShareOutcome>} */
  const saveInstead = (blob) => new Promise((resolve) => {
    if (!PB || typeof PB.saveToFile !== 'function') { resolve('failed'); return; }
    const w = /** @type {any} */ (window);
    w.__onExportComplete = (/** @type {string} */ r) => { w.__onExportComplete = null; resolve(r === 'ok' ? 'saved' : 'failed'); };
    try { PB.saveToFile(name, blob); } catch (_e) { w.__onExportComplete = null; resolve('failed'); }
  });
  /** @param {Blob | null} blob @returns {Promise<ImageShareOutcome>} */
  const withBlob = (blob) => {
    if (!blob) return Promise.resolve(/** @type {ImageShareOutcome} */ ('failed'));
    const nav = typeof navigator !== 'undefined' ? /** @type {any} */ (navigator) : null;
    let file = null;
    try { file = new File([/** @type {Blob} */ (blob)], name, { type: 'image/png' }); } catch (_e) { file = null; }
    let can = false;
    try { can = !!(file && nav && typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })); } catch (_e) { can = false; }
    if (!can) return saveInstead(/** @type {Blob} */ (blob));
    /** @type {Promise<void>} */
    let pending;
    try { pending = Promise.resolve(nav.share({ files: [file] })); } catch (e) { pending = Promise.reject(e); }
    return pending.then(
      () => /** @type {ImageShareOutcome} */ ('shared'),
      (err) => (err && err.name === 'AbortError' ? /** @type {ImageShareOutcome} */ ('cancelled') : saveInstead(/** @type {Blob} */ (blob))),
    );
  };
  if (ready) return withBlob(ready);
  return new Promise((resolve) => {
    try { canvas.toBlob((b) => resolve(b), 'image/png'); } catch (_e) { resolve(null); }
  }).then((blob) => withBlob(/** @type {Blob | null} */ (blob)));
}

/**
 * The "Try again" path. Call it synchronously from the tap handler with
 * `field`'s text selected: execCommand('copy') copies the live selection
 * inside the gesture; when that is refused, the async API is tried again.
 * @param {HTMLTextAreaElement | null} field
 * @param {string} text
 * @returns {Promise<CopyOutcome>}
 */
export function copyFromSelection(field, text) {
  try {
    if (field) {
      field.focus();
      field.select();
    }
    if (typeof document !== 'undefined' && typeof document.execCommand === 'function'
        && document.execCommand('copy')) {
      return Promise.resolve('copied');
    }
  } catch (_e) {
    // execCommand throws in some hosts; the async API below still gets a try.
  }
  return copyText(text);
}
