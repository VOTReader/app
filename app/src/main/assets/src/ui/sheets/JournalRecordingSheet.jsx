/* ═══════════════════════════════════════════════════════════════════════
   JournalRecordingSheet — Cluster B (imported by _entry-b.js)
   ═══════════════════════════════════════════════════════════════════════
   Pure UI shell over PlatformBridge — owns stage state + UI timing + IDB
   save; the recording lifecycle (MediaRecorder + MediaStream + AnalyserNode
   on web, NativeAudioRecorder on Android) lives in PlatformBridge.*.

   Callback contract (per [[preserve-callback-contracts]] +
   [[callback-flow-unification]]):
     window.__onMicPermissionResult(granted: boolean, why?: string)
       Fires after PlatformBridge.requestMicPermission(). why (web): the browser's name for what went wrong.
     window.__onNativeRecordingComplete(base64: string|null, durMs: number, mime: string, blob?: Blob, url?: string, hasMoreParts?: boolean)
       Fires after PlatformBridge.nativeRecordStop() finalizes the recording.
       Web (J3) passes the Blob directly (4th arg); Android passes a served-file
       URL (5th arg, #1 fetch bridge) or base64 (1st arg, fallback).
   The component installs both callbacks at mount, removes them on unmount.
   ═══════════════════════════════════════════════════════════════════════ */

/* PlatformBridge is read as a FREE GLOBAL, not imported — the same contract
   GardenView, SettingsScreen and ScriptureWebScreen keep. It is bundle-b's,
   and an import here would bundle a SECOND copy of platform-bridge.js: two
   module states of one bridge, one of them holding the native recorder's
   session. bundle-b puts the real one on window before any journal screen can
   mount, and every use below is at call time. */

/** Bars stored for a saved voice-memo waveform (JRNL-3). Matches the live
 *  display count; bounds the inline waveform data to a constant size. */
const WAVE_STORE_BARS = 48;

/** Foreground recording-length cap (NTV-1): the seconds tick auto-stops here.
 *  Bounds the native stop() whole-file read (96 kbps × 5 min ≈ 3.6 MB). */
const MAX_RECORDING_SECONDS = 300; // 5 min
// Seconds the scrubber's arrow keys move.
const SCRUB_STEP_SECONDS = 5;
// No Try again goes with this: there is no take to fetch again, only a new one to record (W15).
import { createMemoDraft, holdTake, letTakeGo, saveWhenRoom } from '../../utils/memo-draft.js';
// recoverNativeMemos is read as the bare global bundle-b sets: the boot runs it there, and one copy is enough.
import { claimServedMemo } from '../../utils/native-memo-recovery.js';
import { IconFrame } from '../components/UiIcon.jsx';

const NOTHING_RECORDED = 'Nothing was recorded. Record again, and speak once the timer starts.';

/**
 * Max-pool a raw amplitude array down to `buckets` bars (JRNL-3). Peaks survive
 * (max, not average) so the stored waveform keeps its visual shape; the result
 * represents the WHOLE clip rather than the last N raw samples. Returns the
 * input unchanged when it's already at/under `buckets`, and null/[] passthrough.
 * @param {number[] | null | undefined} arr
 * @param {number} buckets
 * @returns {number[] | null}
 */
export function downsampleWave(arr, buckets) {
  if (!arr || !arr.length) return arr ? arr.slice() : null;
  if (arr.length <= buckets) return arr.slice();
  const out = [];
  const size = arr.length / buckets;
  for (let i = 0; i < buckets; i++) {
    const start = Math.floor(i * size);
    const end = Math.floor((i + 1) * size);
    let peak = 0;
    for (let j = start; j < end && j < arr.length; j++) { if (arr[j] > peak) peak = arr[j]; }
    out.push(peak);
  }
  return out;
}

const NOT_STARTED = 'Couldn’t start recording. Try again.';

/** What a microphone that did not come says. One not there, or held by a call or another app, is not a refused one.
 *  @param {string} [why] the browser's name for it (NotFoundError, NotReadableError, ...); Android gives none */
function _noMicText(why) {
  if (why === 'NotFoundError') return 'No microphone was found. Connect one, then tap Try again.';
  return !why || why === 'NotAllowedError' || why === 'SecurityError' ? _micDeniedText() : NOT_STARTED;
}

/** What a denied microphone says: where to allow it, then Try again (id-datasafe 123). */
function _micDeniedText() {
  return PlatformBridge.isAndroid
    ? 'VOTReader isn’t allowed to use the microphone. In your phone’s settings, open Apps, VOTReader, then Permissions, and allow Microphone. Then tap Try again.'
    : "This site isn’t allowed to use the microphone. Allow it in your browser’s settings for this site, then tap Try again.";
}

/**
 * @param {{ onSave?: (info: { mediaId: string, duration: number, samples: number[] | null }) => void,
 *   onClose?: () => void, draftFor?: string, returnFocus?: () => (HTMLElement | null | undefined) }} props
 *   draftFor: the entry the take is recorded in (lw-data-13). returnFocus: where focus goes as the sheet closes
 *   (the editor's Voice button, drawn again as the sheet goes; lw-check-7).
 */
export function JournalRecordingSheet({ onSave, onClose, draftFor, returnFocus }) {
  var useState = React.useState;
  var useEffect = React.useEffect;
  var useRef = React.useRef;

  // 'requesting' | 'recording' | 'paused' | 'preview' | 'retrieving' | 'error'
  // 'retrieving' = Try again is re-fetching a finished take: no recorder is running (W15).
  var _stage = useState('requesting');
  var stage = _stage[0];
  var setStage = _stage[1];
  // The stage as of the latest render, for code that runs from an older render's closure: the
  // seconds tick (started at capture or resume) calls stopRecording at the 5-minute cap (W15).
  var stageRef = useRef(stage);
  stageRef.current = stage;

  var _err = useState(null);
  var error = _err[0];
  var setError = _err[1];

  var _seconds = useState(0);
  var seconds = _seconds[0];
  var setSeconds = _seconds[1];

  var _waveLive = useState([]);    // live samples during recording (capped at 48 entries)
  var waveLive = _waveLive[0];
  var setWaveLive = _waveLive[1];

  var _waveFinal = useState([]);   // frozen sample array shown in preview
  var waveFinal = _waveFinal[0];
  var setWaveFinal = _waveFinal[1];

  var _progress = useState(0);     // 0..1 during preview playback
  var progress = _progress[0];
  var setProgress = _progress[1];

  var _previewPlaying = useState(false);
  var previewPlaying = _previewPlaying[0];
  var setPreviewPlaying = _previewPlaying[1];

  // Discard is destructive (an in-progress take or a finished recording is
  // gone for good) yet it was reachable INSTANTLY from the backdrop, the
  // header ×, and the preview's × next to Save. requestDiscard() gates it
  // behind a ConfirmStrip whenever real audio is at risk; the confirm resets
  // on any stage change so it can't linger across transitions.
  var _confirmingDiscard = useState(false);
  var confirmingDiscard = _confirmingDiscard[0];
  var setConfirmingDiscard = _confirmingDiscard[1];
  // eslint-disable-next-line react-hooks/exhaustive-deps -- setConfirmingDiscard is a useState setter (identity-stable); only the stage transition should re-fire this reset.
  useEffect(function() { setConfirmingDiscard(false); }, [stage]);

  // W1.5(a.2)/P1-6 — the sheet registers its OWN Escape/Android-back entry
  // (NoteSheet precedent, 2026-07-12): hardware back mid-take must route
  // through requestDiscard — the same discard confirm as the backdrop and
  // the header × — not a bare close dispatched by the parent screen, which
  // destroyed an in-progress take silently. The sheet only exists while
  // mounted, so the registration needs no `active` gate.
  useModalRegistry({ id: 'journal-recording-sheet', dismiss: function() { requestDiscard(); } });
  // [13] focus trap — Tab stays inside the sheet (mounted = open).
  const trapRef = useFocusTrap(true, { returnFocus: returnFocus });
  // lw-check-7 (TalkBack): the stages are swapped whole, so the control holding focus goes with its stage and
  // focus fell to <body> ("Webview") as a take started and as Finish or the 5-minute stop opened Review. A new
  // stage gives focus to its main control whenever focus is no longer inside the sheet.
  // What the stop is said as (an always-mounted live region, so the words are announced as they arrive):
  // Review has no status of its own, and the 5-minute stop otherwise opened it in silence.
  var _stopSaid = useState('');
  var stopSaid = _stopSaid[0];
  var setStopSaid = _stopSaid[1];
  var capHitRef = useRef(false);
  var prevStageRef = useRef(stage);
  useEffect(function() {
    var prev = prevStageRef.current;
    prevStageRef.current = stage;
    // The take ended (Finish, the 5-minute stop, or a stop from outside the sheet): say so as Review opens.
    if (stage === 'preview' && (prev === 'recording' || prev === 'paused')) {
      setStopSaid(capHitRef.current
        ? 'Stopped at ' + Math.round(MAX_RECORDING_SECONDS / 60) + ' minutes. Review your recording.'
        : 'Recording stopped. Review your recording.');
    }
    var root = trapRef.current;
    if (!root) return;
    var cur = document.activeElement;
    if (cur && cur !== document.body && root.contains(cur)) return;
    var el = stage === 'preview' ? root.querySelector('.jrn-rec-pp')
      : (stage === 'recording' || stage === 'paused') ? root.querySelector('.jrn-rec-pause-btn')
        : root.querySelector('button');
    if (el) { try { /** @type {HTMLElement} */ (el).focus({ preventScroll: true }); } catch (_e) { /* best-effort */ } }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- trapRef/refs are identity-stable and setStopSaid is a useState setter; only a stage change acts.
  }, [stage]);

  // Refs the component owns for UI display + IDB save. The bridge owns the
  // recorder + MediaStream + AudioContext + AnalyserNode; nothing about
  // platform branching lives in this file.
  var tickRef = useRef(0);                 // seconds-display interval id
  var ampRef = useRef(0);                  // amplitude-polling interval id
  var samplesAccumRef = useRef([]);        // waveform sample buffer (grows continuously)
  var startTimeRef = useRef(0);            // wall-clock at current segment start
  var accumulatedMsRef = useRef(0);        // total recorded ms across pause/resume
  var previewBlobRef = useRef(null);
  var previewDurationRef = useRef(0);
  var previewUrlRef = useRef(null);
  var previewAudioRef = useRef(null);
  var pendingSaveRef = useRef(false);      // Save tapped before recording finished
  // journal-3 (a): the id of the record committed at finalize(), before the
  // user has seen anything. Save links it; Discard deletes it.
  var committedIdRef = useRef(null);
  // Sweep v028/v029: the reader tapped "Yes, discard". Finish shows the preview before the take is
  // fetched and committed, so a discard can come while no id exists yet; finalize() and the put's
  // .then read this and drop what arrives. Not `cancelled`: an unmount WITHOUT a confirmed discard
  // (Close on the retrieving stage asks nothing) keeps the take, the trade documented at finalize().
  var discardedRef = useRef(false);
  // journal-3: re-runs the fetch that failed, from attempt 0, against the same
  // served url. Set only on the Android fetch path -- the file is still on disk
  // for the TTL window, so this is a real second chance, not a re-record.
  var retryFetchRef = useRef(null);
  // The record of a finished take that could not be saved (no room): only this sheet holds it.
  var unsavedRef = useRef(/** @type {any} */ (null));
  // id-datasafe 123: a microphone that was refused, gave no answer or did not start offers Try again, which asks for it
  // again (a new attempt of the session effect below); a refusal's message names where Android keeps the switch.
  var askAgainRef = useRef(false);
  // lw-data-13: the take so far, written down while it records (utils/memo-draft.js); null when none runs.
  var draftRef = useRef(null);
  var _attempt = useState(0);
  var attempt = _attempt[0]; var setAttempt = _attempt[1];

  // Cleanup helper — releases the bridge's recording resources + clears
  // UI intervals + frees the preview Blob URL. Idempotent; safe from any
  // exit path (cancel, unmount, error). Bridge owns MediaStream cleanup
  // per [[mediastream-track-cleanup]] — nativeRecordCancel stops tracks,
  // closes AudioContext, releases mic (mic indicator goes off).
  // keep (MED 4): the sheet is going without the reader's Discard (a remount, the page going away), so the take in
  // progress is let go KEPT: native files it for utils/native-memo-recovery.js, which puts it in the journal's media
  // for the Hub to offer back. Only the reader's own Discard and the paths that already hold the take cancel.
  function cleanup(keep) {
    PlatformBridge.endAudioSession();   // Android: restore audio mode; web: no-op
    if (keep && typeof PlatformBridge.nativeRecordKeep === 'function') {
      var kept = '';
      try { kept = PlatformBridge.nativeRecordKeep(); } catch (_e) { kept = ''; }
      if (kept) recoverNativeMemos().catch(function() { /* the file stays on the phone for the next boot */ });
    } else {
      PlatformBridge.nativeRecordCancel(); // safe even if already inactive
    }
    try { if (ampRef.current) clearInterval(ampRef.current); } catch (_e) { /* best-effort */ }
    try { if (tickRef.current) clearInterval(tickRef.current); } catch (_e) { /* best-effort */ }
    ampRef.current = 0;
    tickRef.current = 0;
    if (previewUrlRef.current) {
      try { URL.revokeObjectURL(previewUrlRef.current); } catch (_e) { /* best-effort */ }
      previewUrlRef.current = null;
    }
  }

  // Mount: install bridge callbacks → request mic → start recording on grant.
  // Single code path now (per [[callback-flow-unification]] + Tier C
  // consolidation); bridge owns all platform-conditional recording logic.
  useEffect(function() {
    var cancelled = false;
    var permDecided = false;
    var permTimer = 0;

    // __onNativeRecordingComplete: fires when the bridge finalizes the
    // recording (after PlatformBridge.nativeRecordStop). One callback shape for
    // all platforms ([[callback-flow-unification]]): (b64, durMs, mime, blob?, url?).
    //  • Web (J3): passes the Blob DIRECTLY as the 4th arg — no base64 round-trip.
    //  • Android (#1 fetch bridge): passes a `url` (5th arg) to the served .m4a;
    //    we fetch() it through native networking instead of parsing a ~6.7MB
    //    base64 string off the bridge (which can freeze the renderer). b64 is
    //    ALWAYS null on this path (NativeAudioRecorder.stop()'s own contract:
    //    "exactly one of the two is non-null on success"), so a base64 fallback
    //    here would be dead code — the real defense against a transient fetch
    //    blip is a bounded retry with backoff (journal-3). A fetch that still
    //    fails after every retry has no JS-side recovery: the recording is lost
    //    until a native re-read-by-name verb exists (tracked separately).
    //  • Android (legacy/fallback): passes base64 (1st arg) which we decode here.
    // Either way we end with one audio Blob and transition to preview (or auto-
    // save if Save was tapped while still recording).
    // __onNativeRecordingPaused (sweep W14): the phone paused the memo itself as the app left the screen (a locked
    // screen), where Android hands a backgrounded app a silent mic; the sheet shows Paused and Resume carries on.
    window.__onNativeRecordingPaused = function() {
      if (cancelled || stageRef.current !== 'recording') return;
      freezeForPause();
    };

    window.__onNativeRecordingComplete = function(b64, durMs, mime, blob, url, hasMoreParts) {
      if (cancelled) return;
      try { if (ampRef.current) clearInterval(ampRef.current); } catch (_e) { /* best-effort */ }
      try { if (tickRef.current) clearInterval(tickRef.current); } catch (_e) { /* best-effort */ }
      ampRef.current = 0;
      tickRef.current = 0;

      // Takes its input rather than closing over `b64`, so the native re-read
      // below decodes through THIS function instead of a second copy of it.
      function decodeB64(str) {
        var bin = atob(str);
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return new Blob([arr], { type: mime || 'audio/webm' });
      }

      /* THE SERVED NAME — journal-3 clause (d), JS half.
         Native moved the finished memo to recordings/<uuid>.m4a and built the
         url from that name (AppInterface.postNativeComplete), so the name is
         the url's last segment. Requiring the /recordings/ path is a check
         that we are parsing the RIGHT url, not a second copy of native's name
         rule: NativeAudioRecorder.resolveServedRecording re-validates every
         name it is handed (uuid shape AND canonical parent equality), and it
         is the authority. Anything else -- a web blob: url, a shape we do not
         recognise -- leaves this null, and null means no native call and no
         `sourceName` on the record. Absence is the signal; a placeholder name
         would be a value we do not know, stored as if we did. */
      var servedName = null;
      try {
        var nameMatch = /\/recordings\/([^/?#]+)$/.exec(url || '');
        servedName = nameMatch ? nameMatch[1] : null;
      } catch (_e) { servedName = null; }
      claimServedMemo(servedName);   // MED 4: this sheet takes this memo in; the boot recovery leaves it alone
      if (hasMoreParts) {
        // LOW 2: join failed at Finish, so native filed the remaining parts in recordings/ — recover them now.
        recoverNativeMemos().catch(function() { /* the files stay on the phone for the next boot */ });
      }

      // A take the reader discarded while it was still on its way in (sweep v028/v029): discard()
      // found no committed id, so what arrives is dropped here -- the record if the put already
      // wrote one, and native's served file, since the reader said they do not want these bytes.
      function dropDiscarded(id) {
        if (id && JournalMediaStore.delete) JournalMediaStore.delete(id);
        if (servedName) {
          try { PlatformBridge.nativeDeleteRecording(servedName); } catch (_e) { /* housekeeping only */ }
        }
      }

      // Common tail: given the resolved audio Blob, preview it (or auto-save).
      // journal-3 clause (a): COMMIT, THEN PREVIEW. The durability line is
      // JournalMediaStore.put() resolving -- STORE-3 makes it resolve on the
      // transaction commit, not the request's onsuccess, so bytes before that
      // line are volatile and bytes after it are user data.
      //
      // This used to hold the blob in memory through the whole preview stage
      // and only put it when Save was tapped. Everything in between -- review,
      // retry, composing an entry around it -- was a window in which the
      // process dying lost a finished recording outright, with the bytes
      // sitting on disk the entire time.
      //
      // THE TRADE, and it is deliberate: a take the user means to throw away
      // is now written to disk first and deleted on discard, so a crash
      // between those two leaves an unwanted recording in the Hub banner.
      // That is the correct side to err on. User data is paramount here and
      // export/import is the only backup: a visible unwanted recording costs
      // one tap, an invisible lost one is unrecoverable. Do not "optimise"
      // this order back.
      //
      // The record carries `unlinked: true` because no journal entry
      // references it yet -- that marker is what stops the boot sweep pruning
      // it as an orphan before the user has ever been shown it.
      //
      // Each call issues a NEW put, so a failed commit cannot resolve from a
      // cached promise and look durable; the transaction is real every time.
      function finalize(audioBlob) {
        // Before `cancelled`: the confirmed discard is what unmounted the sheet.
        if (discardedRef.current) { dropDiscarded(null); return; }
        // ds5 s28.1: NOT `if (cancelled) return` here. A fetch that lands after the sheet closed
        // without a discard (Close on the retrieving stage) still commits the take, unlinked, for
        // the Hub banner; the put's .then below stops at `cancelled` before any UI.
        if (!audioBlob || audioBlob.size === 0) {
          if (cancelled) return;
          // Nothing to retry: Try again would fetch the same empty file (W15).
          retryFetchRef.current = null;
          setError(NOTHING_RECORDED);
          setStage('error');
          return;
        }
        // The second the clock stopped on is the memo's length everywhere. The recorder counts by itself, off by the
        // moment it took to start; its count stands where the clock had none (it ended by itself) or a wrong one.
        var clock = previewDurationRef.current;
        var d = clock && Math.abs(clock - (durMs || 0) / 1000) < 1.5 ? clock : Math.max(1, Math.floor((durMs || 0) / 1000));
        /** @type {Omit<import('../../stores/journal-media-store.js').MediaRecord, 'id'> & { id?: string }} */
        var record = {
          type: 'audio',
          blob: audioBlob,
          mime: audioBlob.type || 'audio/webm',
          duration: d,
          unlinked: true
        };
        // Only when there IS one. journal-3 2b diffs the files on disk against
        // the sourceNames already in the store to find memos nothing claimed;
        // a key holding a non-name would make an unclaimed file look claimed.
        if (servedName) record.sourceName = servedName;
        // lw-data-13: until Save links it, the finished take names its entry too, which offers it back after a reload.
        if (draftFor) record.draftFor = draftFor;
        // lw-data-13: the finished take goes under the draft's id, so no second record is left behind.
        var draft = draftRef.current;
        draftRef.current = null;
        var draftStopped = draft ? draft.stop() : null;
        var draftId = draft ? draft.idNow() : null;
        if (draftId === undefined) {
          /** @type {Promise<string | null>} */ (draftStopped).then(function(did) {
            if (discardedRef.current) { dropDiscarded(did); return; }
            if (did) record.id = did;
            commit(record, audioBlob, d);
          });
          return;
        }
        if (draftId) record.id = draftId;
        commit(record, audioBlob, d);
      }
      /** Put the finished take, then preview it (or save it, when Save came first). */
      function commit(record, audioBlob, d) {
        unsavedRef.current = null;
        JournalMediaStore.put(record).then(function(id) {
          // Discarded while this commit was in flight: delete what it just wrote (sweep v028/v029).
          if (discardedRef.current) { dropDiscarded(id); return; }
          /* THE HANDSHAKE (clause (d)): native stops holding the bytes because
             JS SAID IT HAS THEM, not because a timer guessed. This and
             dropDiscarded() (the reader threw the take away) are the only
             callers of nativeDeleteRecording; before them, the sole thing that
             ever removed a served file was NativeAudioRecorder's own TTL sweep.

             AFTER the put resolves, never before. put() resolving IS the
             durability line -- STORE-3 makes it resolve on the transaction
             commit, not the request's onsuccess -- so releasing the file any
             earlier opens a window where native has let go and JS has not yet
             got it, and a crash inside that window loses the recording with
             the bytes deleted from under it.

             Best-effort, and deliberately not awaited or surfaced: a delete
             that fails leaves a file the native sweep collects later, which
             costs disk. A delete that BLOCKED the preview would cost the
             reader their recording over a housekeeping call. */
          if (servedName) {
            try { PlatformBridge.nativeDeleteRecording(servedName); } catch (_e) { /* housekeeping only */ }
          }
          if (cancelled) { letTakeGo(id, true); return; }
          committedIdRef.current = id;
          holdTake(id);
          previewBlobRef.current = audioBlob;
          // Keep the local object URL for playback: the bytes are durable
          // either way, so re-reading them out of the store buys nothing.
          try { previewUrlRef.current = URL.createObjectURL(audioBlob); } catch (_e) { /* best-effort */ }
          previewDurationRef.current = d;
          setWaveFinal(samplesAccumRef.current.slice());
          setSeconds(d);
          if (pendingSaveRef.current) {
            pendingSaveRef.current = false;
            persistRecording();
          } else {
            setStage('preview');
          }
        }).catch(function(err) {
          if (cancelled) { if (discardedRef.current) dropDiscarded(record.id); else saveWhenRoom(record); return; }
          // Storage-full now surfaces HERE rather than at save time, which is
          // better: the user learns before composing an entry around it.
          if (typeof StorageHealth !== 'undefined') StorageHealth.onWriteFailure(err);
          unsavedRef.current = record;
          retryFetchRef.current = function() { commit(record, audioBlob, d); };
          var full = typeof StorageHealth !== 'undefined' && StorageHealth.getReport().writeFailKind === 'full';
          setError(full ? 'Your voice note is still here. Free some space, then try again.' : 'Couldn’t save the voice note. Try again.');
          setStage('error');
        });
      }
      function fail(e) {
        console.warn('recording decode failed', e);
        setError('Couldn’t read the voice note. Try again.');
        setStage('error');
      }
      /* Does the device POSITIVELY report this served file as existing and holding
         nothing? Only a row with size 0 answers yes (journal-3 2b).

         A null read cannot answer it. Native returns ONE null for gone, refused,
         over the ceiling and empty, deliberately — so from the read alone "your
         recording held nothing" and "your recording is missing" are the same
         value, and they are very different things to tell someone about their own
         voice note. The listing carries the distinction in one direction only: a
         zero-byte file is LISTED, with "size": 0, while a swept one is absent.
         That asymmetry is why a zero-byte memo is listed at all.

         EVERYTHING ELSE RETURNS FALSE, as one branch and not four. An absent row,
         'error:list_failed', a parse that is not an array, a row with bytes that
         still reads null — none of those is evidence of emptiness, and the
         reader's correct outcome for all of them is the loud failure they already
         saw. A positive match is a fact; a catch-all else is a guess, and an
         "empty-ish" branch for any of them would tell a reader whose file was
         swept that their recording held nothing.

         'error:list_failed' is deliberately not '[]' on the native side, because
         could-not-enumerate is not nothing-to-recover. And the ARRAY is checked
         rather than the parse trusted: JSON.parse('null') returns null instead of
         throwing, so a catch alone would let a non-array through. */
      function servedIsEmpty(name) {
        if (!name) return false;
        var raw = null;
        try { raw = PlatformBridge.nativeListRecordings(); } catch (_e) { return false; }
        var rows = null;
        try { rows = JSON.parse(raw); } catch (_e) { return false; }
        if (!Array.isArray(rows)) return false;
        for (var i = 0; i < rows.length; i++) {
          // === 0, so a string "0" or a missing size is not read as empty either.
          if (rows[i] && rows[i].name === name) return rows[i].size === 0;
        }
        return false;
      }

      try {
        // 1) Web: the Blob is handed to us directly (avoids a redundant base64 copy).
        if (blob && typeof blob.size === 'number') { finalize(blob); return; }
        // 2) Android fetch bridge (#1): stream the served file in via the browser's
        //    networking layer. NativeAudioRecorder.stop() keeps the finished file on
        //    disk for ~60s, so a single transient fetch blip must not cost the whole
        //    recording (JRNL-3/journal-3): retry the same url with a short bounded
        //    backoff before giving up. b64 is always null on this path (native's own
        //    "exactly one of the two" contract), so the fallback below is a no-op
        //    safety net, not the real recovery — the retry IS the recovery. If every
        //    attempt fails (a non-transient error, not a blip) the recording is still
        //    lost here; a durable native re-read-by-name verb is the real backstop
        //    and is tracked separately.
        if (url) {
          var FETCH_RETRY_DELAYS_MS = [500, 1500]; // bounded: 2 retries, well inside the 60s disk window
          var fetchAttempt = function(attempt) {
            return fetch(url)
              .then(function(r) { if (!r.ok) throw new Error('fetch ' + r.status); return r.blob(); })
              .catch(function(e) {
                if (attempt < FETCH_RETRY_DELAYS_MS.length) {
                  return new Promise(function(resolve) { setTimeout(resolve, FETCH_RETRY_DELAYS_MS[attempt]); })
                    .then(function() { return fetchAttempt(attempt + 1); });
                }
                throw e;
              });
          };
          // The `if (b64)` fallback that used to sit in this catch is GONE.
          // It could never run: native's own contract is "exactly one of the
          // two is non-null on success", so on this path b64 is always null.
          // A comment may only claim a guarantee if it can name the code that
          // executes it, and that branch named nothing.
          //
          // Each call here starts a NEW fetch -- no settled promise is held
          // anywhere -- so re-entering at attempt 0 is a genuine retry rather
          // than a re-await of the same rejection. That is what makes the Try
          // again button on the error stage real instead of decorative.
          /* THE SECOND ROUTE (clause (d)), and why it waits.
             ─────────────────────────────────────────────────────────────
             When the fetch keeps failing the bytes are still on disk, and
             nativeReadRecording reads them by name. Before this it existed on
             the bridge with no caller at all, so a non-transient fetch failure
             lost a finished recording that native was still holding.

             It runs only after the reader has taken the offered Try again and
             THAT failed too. The read returns base64 -- ~7.9 MB of string for
             a 5-minute memo, the exact cost the fetch bridge was built to
             avoid, and enough to freeze the renderer while it parses. So the
             cheap path gets its second chance first, and the expensive one
             runs only when the alternative is losing the recording outright.

             A null read is "gone or refused" -- native returns one null for
             both, deliberately, and logs which. Either way there is nothing
             left to recover, so it falls through to the same loud failure the
             reader saw before, rather than a quieter one. */
          var fetchRounds = 0;
          var runFetch = function() {
            fetchRounds++;
            fetchAttempt(0)
              .then(function(fb) { finalize(fb && !fb.type ? new Blob([fb], { type: mime || 'audio/mp4' }) : fb); })
              .catch(function(e) {
                if (fetchRounds < 2 || !servedName) { fail(e); return; }
                var recovered = null;
                try { recovered = PlatformBridge.nativeReadRecording(servedName); } catch (_e) { recovered = null; }
                // MEASURED, not defensive-by-habit: without this guard a null
                // read reaches decodeB64(null), atob() coerces it to the string
                // "null", and that is VALID base64 -- three bytes, [158,233,101].
                // finalize() sees size 3 > 0 and commits them as the reader's
                // recording. A missing file would become a three-byte memo that
                // plays as silence, which is worse than the loss it hides.
                if (!recovered) {
                  /* The null is now asked WHY, once, and only the affirmative
                     answer changes what the reader is told. Before this, a memo
                     that existed and held nothing produced "Could not read the
                     recording from the device." — honest about the outcome and
                     wrong about the cause. The file was read perfectly; there was
                     nothing in it. */
                  if (servedIsEmpty(servedName)) {
                    console.warn('recording recovered as an empty file', servedName);
                    retryFetchRef.current = null;
                    setError('Nothing was recorded. Record again, and speak once the timer starts.');
                    setStage('error');
                    return;
                  }
                  fail(e); return;
                }
                try { finalize(decodeB64(recovered)); } catch (e2) { fail(e2); }
              });
          };
          retryFetchRef.current = runFetch;
          runFetch();
          return;
        }
        // 3) Android legacy/base64 path.
        if (b64) { finalize(decodeB64(b64)); return; }
        // Nothing was delivered.
        finalize(null);
      } catch (e) {
        fail(e);
      }
    };

    // Start the recorder + display tick + amplitude polling. Runs after
    // __onMicPermissionResult(true) fires.
    function startCapture() {
      if (cancelled) return;

      if (typeof StorageHealth !== 'undefined') {
        var check = StorageHealth.checkBeforeWrite(300 * 1024);
        if (!check.ok) {
          setError('Storage is full. Free some space, then record.');
          setStage('error');
          return;
        }
      }

      // A streaming audio letter must not keep reading over the memo (or fight
      // the recorder for audio focus). AudioPlayer is a Cluster-D global
      // (window-exposed by _entry-d) — guarded: this sheet is Cluster B.
      var _audioPlayer = typeof window !== 'undefined' ? /** @type {any} */ (window).AudioPlayer : null;
      if (_audioPlayer) {
        try { _audioPlayer.pauseIfPlaying(); } catch (_e) { /* playback is best-effort chrome */ }
      }
      var res;
      try {
        // Android acquires focus/routing atomically inside nativeRecordStart so
        // MediaRecorder cannot overtake a posted UI task. The browser bridge's
        // no-op session hook stays here for symmetry and future web handling.
        if (!PlatformBridge.isAndroid) PlatformBridge.startAudioSession();
        res = PlatformBridge.nativeRecordStart();
      } catch (_e) { res = 'error:exception'; }
      if (res !== 'ok') {
        PlatformBridge.endAudioSession();
        var cannot = res === 'error:unsupported-codec' || res === 'error:no-MediaRecorder';   // asking again would change nothing
        setError(
          cannot
            ? 'This browser can’t record. Try another browser.'
            : res === 'error:no-stream'
              ? 'The microphone wasn’t allowed. Allow it, then try again.'
              : res === 'error:permission'
                ? _micDeniedText()
                : NOT_STARTED
        );
        askAgainRef.current = !cannot;
        setStage('error');
        return;
      }
      samplesAccumRef.current = [];
      startTimeRef.current = Date.now();
      accumulatedMsRef.current = 0;
      setStage('recording');
      // lw-data-13: write the take down as it records, so a reload or a kill keeps what was said so far.
      if (typeof JournalMediaStore !== 'undefined' && typeof PlatformBridge.nativeRecordSnapshot === 'function') {
        draftRef.current = createMemoDraft({
          store: JournalMediaStore,
          snapshot: function() { return PlatformBridge.nativeRecordSnapshot(); },
          owner: draftFor || '',
        });
        draftRef.current.start();
      }

      // Seconds counter + amplitude/waveform polling. Both are started here,
      // RESTARTED on resume, and CLEARED on pause (see pauseRecording), so paused
      // time is never counted and the waveform doesn't accrete a flat run.
      startSecondsTick();
      startAmpPolling();
    }

    // __onMicPermissionResult: fires from PlatformBridge.requestMicPermission.
    // Android: native permission flow (Activity launcher). Web: getUserMedia
    // resolution. The bridge stores the resulting MediaStream so that
    // nativeRecordStart can reuse it without re-prompting.
    window.__onMicPermissionResult = function(granted, why) {
      if (permDecided || cancelled) return;
      permDecided = true;
      if (permTimer) { clearTimeout(permTimer); permTimer = 0; }
      try { delete window.__onMicPermissionResult; } catch (_e) { window.__onMicPermissionResult = undefined; }
      if (granted) {
        startCapture();
      } else {
        setError(_noMicText(why));
        askAgainRef.current = true;
        setStage('error');
      }
    };

    // 20-second watchdog — handles permission prompts that never settle
    // (Android: hung dialog; web: rare but seen with locked OS-level prompts).
    permTimer = setTimeout(function() {
      if (permDecided || cancelled) return;
      permDecided = true;
      try { delete window.__onMicPermissionResult; } catch (_e) { window.__onMicPermissionResult = undefined; }
      setError('No answer about the microphone. Try again, and tap Allow if you are asked.');
      askAgainRef.current = true;
      setStage('error');
    }, 20000);

    try {
      PlatformBridge.requestMicPermission();
    } catch (_e) {
      permDecided = true;
      if (permTimer) { clearTimeout(permTimer); permTimer = 0; }
      setError('Couldn’t ask for the microphone. Try again.');
      askAgainRef.current = true;
      setStage('error');
    }

    return function() {
      cancelled = true;
      if (permTimer) { clearTimeout(permTimer); permTimer = 0; }
      try { delete window.__onMicPermissionResult; } catch (_e) { window.__onMicPermissionResult = undefined; }
      try { delete window.__onNativeRecordingComplete; } catch (_e) { window.__onNativeRecordingComplete = undefined; }
      try { delete window.__onNativeRecordingPaused; } catch (_e) { window.__onNativeRecordingPaused = undefined; }
      // lw-data-13: gone without a discard (a crash, a remount): write the take down as it stands, before the
      // recorder is let go below.
      var draft = draftRef.current;
      draftRef.current = null;
      if (draft) draft.keep();
      if (committedIdRef.current) letTakeGo(committedIdRef.current, true);
      if (unsavedRef.current && !discardedRef.current) saveWhenRoom(unsavedRef.current);
      cleanup(!discardedRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one recording session per attempt (a new one only after a mic denial's Try again). setError/setSeconds/setStage/setWaveFinal/setWaveLive are useState setters (identity-stable); persistRecording/stopRecording are local functions whose closure reads the same setters + refs that this effect's closure does — same lifecycle, no stale-value risk.
  }, [attempt]);

  // ds2: a take lives in memory until it is saved, so an app update waits while the sheet is open. After the effect
  // above: its cleanup runs first, and holds the update on for a take still to be written.
  useUpdateHold(true, 'recording');

  // Seconds tick — auto-stops at MAX_RECORDING_SECONDS (NTV-1 foreground cap).
  // Started on capture + RESTARTED on resume; CLEARED on pause so paused time is
  // not counted (the fix for "seconds climb while paused, then snap back on
  // resume" — the tick used to keep running against a stale startTimeRef).
  function startSecondsTick() {
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = setInterval(function() {
      var totalMs = accumulatedMsRef.current + (Date.now() - startTimeRef.current);
      var s = Math.floor(totalMs / 1000);
      setSeconds(s);
      if (s >= MAX_RECORDING_SECONDS) {
        previewDurationRef.current = s;
        capHitRef.current = true;
        stopRecording();
      }
    }, 200);
  }

  // Amplitude polling → live waveform. Android: MediaRecorder.getMaxAmplitude
  // (0-32767 peak); web: AnalyserNode RMS mapped to the same range, then to 0-1
  // via the Android-tuned sqrt curve. Started + restarted with the tick; cleared
  // on pause (a paused recorder reads 0, so the wave would otherwise accrete a
  // flat run for the pause duration).
  function startAmpPolling() {
    if (ampRef.current) clearInterval(ampRef.current);
    ampRef.current = setInterval(function() {
      var amp = 0;
      try { amp = PlatformBridge.nativeRecordAmplitude() || 0; } catch (_e) { /* best-effort */ }
      var lvl = Math.min(1, Math.sqrt(amp / 32767) * 1.8);
      samplesAccumRef.current.push(lvl);
      setWaveLive(samplesAccumRef.current.slice(-WAVE_STORE_BARS));
    }, 80);
  }

  function pauseRecording() {
    if (stage !== 'recording') return;
    var res = PlatformBridge.nativeRecordPause();
    if (res !== 'ok') return;
    freezeForPause();
  }

  // Refs and a setter only: the mount effect's __onNativeRecordingPaused calls this from the first render.
  function freezeForPause() {
    accumulatedMsRef.current += (Date.now() - startTimeRef.current);
    // Freeze the UI timers while paused — the recorder is paused, so the seconds
    // counter + waveform must stop too. Both are restarted in resumeRecording.
    if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = 0; }
    if (ampRef.current) { clearInterval(ampRef.current); ampRef.current = 0; }
    if (draftRef.current) draftRef.current.flush();   // lw-data-13: a paused take is written down whole
    setStage('paused');
  }

  function resumeRecording() {
    if (stage !== 'paused') return;
    var res = PlatformBridge.nativeRecordResume();
    if (res !== 'ok') return;
    startTimeRef.current = Date.now();
    startSecondsTick();
    startAmpPolling();
    setStage('recording');
  }

  function stopRecording() {
    // stageRef, not `stage`: the 5-minute auto-stop calls this from the render that started the
    // tick, whose `stage` is stale, and dropped the running segment (a 5-minute take read 0:01).
    var cur = stageRef.current;
    if (cur !== 'recording' && cur !== 'paused') return;   // no recorder is running
    // Snapshot duration BEFORE asking the bridge to stop — its onstop runs
    // async and we want the UI to show the correct elapsed time immediately.
    var totalMs = accumulatedMsRef.current;
    if (cur === 'recording') totalMs += (Date.now() - startTimeRef.current);
    previewDurationRef.current = Math.max(1, Math.floor(totalMs / 1000));
    if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = 0; }
    if (ampRef.current) { clearInterval(ampRef.current); ampRef.current = 0; }
    // Bridge fires window.__onNativeRecordingComplete from its async onstop
    // handler (Android: native callback; web: MediaRecorder.onstop →
    // FileReader.readAsDataURL). Component transitions to preview eagerly;
    // the callback then populates previewBlobRef + may trigger auto-save.
    try {
      PlatformBridge.nativeRecordStop();
    } finally {
      // Stop owns the transition to preview, so it also owns releasing audio
      // focus/routing; waiting for Save/Close leaves other apps paused.
      PlatformBridge.endAudioSession();
    }
    setStage('preview');
  }

  function discard() {
    pendingSaveRef.current = false;
    // journal-3 (a): the take was committed before the user ever saw it, so
    // discarding has to delete it. An explicit user choice made at a confirm
    // gate, not a silent drop -- the second half of the trade documented at
    // finalize().
    var id = committedIdRef.current;
    committedIdRef.current = null;
    if (id && JournalMediaStore.delete) JournalMediaStore.delete(id);
    // lw-data-13: closing a take that is still recording throws its draft away (with seconds recorded, only
    // after the confirm). A close on another stage keeps what was written, for the Hub to offer back.
    var draft = draftRef.current;
    draftRef.current = null;
    if (draft) {
      if (discardedRef.current || stage === 'recording' || stage === 'paused') draft.discard();
      else draft.stop().then(function(did) { letTakeGo(did, true); });
    }
    cleanup();
    onClose && onClose();
  }

  // "Yes, discard" (sweep v028/v029): the reader's confirmed choice to throw the take away, so a
  // fetch or commit still in flight drops what it brings in (finalize). The unconfirmed closes
  // (requesting, error, retrieving) call discard() alone and keep anything that lands later.
  function confirmDiscard() {
    discardedRef.current = true;
    var unsaved = unsavedRef.current;
    if (unsaved && unsaved.id && JournalMediaStore.delete) JournalMediaStore.delete(unsaved.id);
    // The phone's own file of it too: the next start would offer it back.
    if (unsaved && unsaved.sourceName) { try { PlatformBridge.nativeDeleteRecording(unsaved.sourceName); } catch (_e) { /* housekeeping only */ } }
    discard();
  }

  // Confirm-gate the discard whenever real audio would be lost: a take in
  // progress (any recorded seconds) or a finished recording under review.
  // The requesting/error stages hold nothing, so they still close instantly, but for a take there was no room to save.
  function requestDiscard() {
    var atRisk = stage === 'preview' || !!unsavedRef.current || ((stage === 'recording' || stage === 'paused') && seconds > 0);
    if (atRisk) { setConfirmingDiscard(true); return; }
    discard();
  }

  function persistRecording() {
    var blob = previewBlobRef.current;
    if (!blob || !blob.size) {
      retryFetchRef.current = null;
      setError(NOTHING_RECORDED);
      setStage('error');
      return;
    }
    // JRNL-3: the amplitude poll accumulates one sample every 80ms (~3750 floats
    // for a 5-min clip), but the waveform UI only ever renders ~48 bars. Storing
    // the full array inflates EVERY journal autosave (the whole list is one IDB
    // value re-serialized on each _save) + every export with data never displayed
    // at that resolution. Max-pool down to WAVE_STORE_BARS buckets (peaks survive,
    // representing the WHOLE clip) before persisting.
    var rawSamples = (samplesAccumRef.current && samplesAccumRef.current.length)
      ? samplesAccumRef.current
      : (waveFinal && waveFinal.length ? waveFinal : null);
    var samplesOut = downsampleWave(rawSamples, WAVE_STORE_BARS);
    // journal-3 (a): the bytes were committed at finalize(). This links them.
    var id = committedIdRef.current;
    if (!id) {
      setError('Couldn’t save the voice note. Try again.');
      setStage('error');
      return;
    }
    onSave && onSave({
      mediaId: id,
      duration: previewDurationRef.current || seconds,
      samples: samplesOut
    });
    // The marker stays: the editor clears it once the entry holding this
    // recording is on disk (JournalStore.linkMediaWhenSaved). Clearing it here,
    // before that save lands, handed the record to another tab's sweep with
    // nothing on disk protecting it (review 11-26). And it stays in hand until
    // then, or another tab would offer it back, to be deleted or added twice.
    committedIdRef.current = null;
    cleanup();
  }

  function save() {
    if (!previewBlobRef.current) {
      // Recording not yet stopped — flag for auto-save when
      // __onNativeRecordingComplete fires after stopRecording()'s async stop.
      if (stage === 'recording' || stage === 'paused') {
        pendingSaveRef.current = true;
        stopRecording();
        return;
      }
      pendingSaveRef.current = true;
      return;
    }
    persistRecording();
  }

  function togglePreviewPlay() {
    var a = previewAudioRef.current;
    if (!a) return;
    if (a.paused) a.play(); else a.pause();
  }

  function onPreviewTimeUpdate() {
    var a = previewAudioRef.current;
    if (!a) return;
    var dur = previewDurationRef.current || a.duration || 0;
    setProgress(dur > 0 ? Math.min(1, (a.currentTime || 0) / dur) : 0);
  }

  function seekPreviewTo(ratio) {
    var a = previewAudioRef.current;
    if (!a) return;
    var r = Math.max(0, Math.min(1, ratio));
    var dur = previewDurationRef.current || a.duration || 0;
    if (dur > 0) {
      try { a.currentTime = r * dur; } catch (_e) { /* not seekable yet: the bar still moves */ }
      setProgress(r);
    }
  }

  function seekPreviewFromEvent(e) {
    var rect = e.currentTarget.getBoundingClientRect();
    var x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
    seekPreviewTo(x / rect.width);
  }

  // The scrubber's keyboard (W15: role=slider used to have none): arrows step, Home/End jump.
  function onScrubKey(e) {
    var dur = previewDurationRef.current || seconds;
    if (!(dur > 0)) return;
    var at = (progress || 0) * dur;
    var to = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? at + SCRUB_STEP_SECONDS
      : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? at - SCRUB_STEP_SECONDS
        : e.key === 'Home' ? 0
          : e.key === 'End' ? dur
            : null;
    if (to === null) return;
    e.preventDefault();
    seekPreviewTo(to / dur);
  }

  var fmtTime = function(s) {
    var m = Math.floor(s / 60);
    return m + ':' + String(s % 60).padStart(2, '0');
  };

  function renderRecordingWave(samples) {
    var bars = [];
    var count = 48;
    // mock l-jrec: what is recorded fills from the left, one bar a sample (the newest 48), and grey dots stand
    // for the slots still to come
    var src = samples && samples.length ? samples.slice(-count) : [];
    for (var i = 0; i < count; i++) {
      if (i >= src.length) { bars.push(<div key={i} className="bar is-rest" />); continue; }
      var h = Math.max(4, Math.min(56, Math.round(src[i] * 56)));
      bars.push(<div key={i} className="bar" style={{ height: h + 'px' }} />);
    }
    return <div className="jrn-rec-waveform">{bars}</div>;
  }

  function renderScrubWave(samples, prog) {
    var bars = [];
    var count = 48;
    var src = samples && samples.length ? samples : [];
    for (var i = 0; i < count; i++) {
      var v = src.length ? src[Math.min(src.length - 1, Math.floor(i * src.length / count))] : 0.3;
      var h = Math.max(4, Math.min(56, Math.round(v * 56)));
      bars.push(
        <div
          key={i}
          className={'bar' + (prog > 0 && (i / count) <= prog ? ' is-played' : '')}
          style={{ height: h + 'px' }}
        />
      );
    }
    var dur = previewDurationRef.current || seconds;
    var nowS = Math.round((prog || 0) * dur);
    return (
      <div
        className="jrn-rec-waveform is-scrubbable"
        onClick={seekPreviewFromEvent}
        onKeyDown={onScrubKey}
        role="slider"
        tabIndex={0}
        aria-label="Place in the recording"
        aria-valuemin={0}
        aria-valuemax={dur}
        aria-valuenow={nowS}
        aria-valuetext={fmtTime(nowS) + ' of ' + fmtTime(dur)}
      >
        {bars}
      </div>
    );
  }

  function renderContent() {
    var discardStrip = (
      <ConfirmStrip
        className="jrn-rec-discard-confirm"
        question="Discard this voice note?"
        yesLabel="Yes, discard"
        onCancel={function() { setConfirmingDiscard(false); }}
        onConfirm={confirmDiscard}
      />
    );
    if (stage === 'error') {
      // journal-3: "Try again" re-fetches the SAME served file, which native
      // still holds on disk for the TTL window -- a real second chance at the
      // recording that just failed. The old copy read "Please try again",
      // which meant record it again; the two must not be confusable, so the
      // button says what it retries and the message no longer invites a
      // re-record.
      return (
        <div>
          <div className="jrn-rec-error">{error || 'The recording didn’t work. Try again.'}</div>
          {confirmingDiscard ? discardStrip : (
          <div className="jrn-rec-actions">
            <button type="button" className="ui-btn jrn-rec-cancel" onClick={requestDiscard}>Close</button>
            {askAgainRef.current && (
              <button
                className="ui-btn is-primary jrn-rec-confirm-btn"
                onClick={function() { askAgainRef.current = false; setError(''); setStage('requesting'); setAttempt(function(n) { return n + 1; }); }}
              >Try again</button>
            )}
            {!askAgainRef.current && retryFetchRef.current && (
              <button
                className="ui-btn is-primary jrn-rec-confirm-btn"
                onClick={function() { setError(''); setStage('retrieving'); retryFetchRef.current(); }}
              >Try again</button>
            )}
          </div>
          )}
        </div>
      );
    }
    if (stage === 'retrieving') {
      // Try again is fetching the finished take; finalize() moves on to the preview or back to error.
      return (
        <div className="jrn-rec-content">
          <div className="jrn-rec-requesting" role="status">Getting your recording…</div>
          <div className="jrn-rec-actions">
            <button type="button" className="ui-btn jrn-rec-cancel" onClick={discard}>Close</button>
          </div>
        </div>
      );
    }
    if (stage === 'requesting') {
      return (
        <div className="jrn-rec-content">
          <div className="jrn-rec-requesting" role="status">Asking to use the microphone…</div>
          <div className="jrn-rec-actions">
            <button type="button" className="ui-btn jrn-rec-cancel" onClick={discard}>Cancel</button>
          </div>
        </div>
      );
    }
    if (stage === 'recording' || stage === 'paused') {
      var isPaused = stage === 'paused';
      return (
        <div className="jrn-rec-content">
          <div className={"jrn-rec-status" + (isPaused ? ' is-paused' : '')} role="status" aria-live="polite">{isPaused ? 'Paused' : 'Recording'}</div>
          <div className="jrn-rec-time">{fmtTime(seconds)}</div>
          {renderRecordingWave(waveLive)}
          <div className="jrn-rec-cap">{'Up to ' + Math.round(MAX_RECORDING_SECONDS / 60) + ' minutes'}</div>
          {confirmingDiscard ? discardStrip : (
          <div className="jrn-rec-actions">
            {/* mock v2 l-jrec: three worded buttons, Finish the one gold fill */}
            <button type="button" className="ui-btn jrn-rec-cancel" onClick={requestDiscard}>Cancel</button>
            {isPaused ? (
              <button type="button" className="ui-btn jrn-rec-pause-btn" onClick={resumeRecording}><IconFrame solid><path d="M7 4v16l13-8z" /></IconFrame>Continue</button>
            ) : (
              <button type="button" className="ui-btn jrn-rec-pause-btn" onClick={pauseRecording}><IconFrame solid><path d="M7 5h3v14H7zM14 5h3v14h-3z" /></IconFrame>Pause</button>
            )}
            <button type="button" className="ui-btn is-primary jrn-rec-stop-btn" onClick={stopRecording}><IconFrame w="2" round><polyline points="20 6 9 17 4 12" /></IconFrame>Finish</button>
          </div>
          )}
        </div>
      );
    }
    // preview — scrub through real waveform, green ✓ to confirm
    return (
      <div className="jrn-rec-content jrn-rec-preview">
        <div className="jrn-rec-status">Review</div>
        <div className="jrn-rec-time">
          {fmtTime(Math.floor((progress || 0) * (previewDurationRef.current || seconds)))}
          {' '}{/* lw-ui-8: the space sits outside the total, an inline-block that drops its own leading space */}
          <span className="jrn-rec-time-total">{'/ ' + fmtTime(previewDurationRef.current || seconds)}</span>
        </div>
        {renderScrubWave(waveFinal, progress)}
        <div className="jrn-rec-preview-actions">
          <button className="jrn-rec-pp" onClick={togglePreviewPlay} aria-label={previewPlaying ? 'Pause' : 'Play'} title={previewPlaying ? 'Pause' : 'Play'}>
            <IconFrame solid>
              {previewPlaying
                ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
                : <path d="M6 3v18l16-9z" />}
            </IconFrame>
          </button>
        </div>
        {confirmingDiscard ? discardStrip : (
        <div className="jrn-rec-actions jrn-rec-review-actions">
          <button type="button" className="ui-btn jrn-rec-discard-btn" onClick={requestDiscard}>Discard</button>
          <button type="button" className="ui-btn is-primary jrn-rec-confirm-btn" onClick={save}><IconFrame w="2" round><polyline points="20 6 9 17 4 12" /></IconFrame>Save</button>
        </div>
        )}
        {previewUrlRef.current && (
          <audio
            ref={previewAudioRef}
            src={previewUrlRef.current}
            style={{ display: 'none' }}
            onPlay={function() { setPreviewPlaying(true); }}
            onPause={function() { setPreviewPlaying(false); }}
            onEnded={function() { setPreviewPlaying(false); setProgress(0); }}
            onTimeUpdate={onPreviewTimeUpdate}
          />
        )}
      </div>
    );
  }

  return (
    <div className="note-sheet-overlay" onClick={function(e) { if (e.target === e.currentTarget) requestDiscard(); }}>
      <div className="note-sheet jrn-rec-sheet" ref={trapRef} role="dialog" aria-modal="true" aria-labelledby="journal-recording-title" onClick={function(e) { e.stopPropagation(); }}>
        <div className="note-sheet-header">
          <span className="note-sheet-title" id="journal-recording-title" style={{ flex: 1 }}>{stage === 'preview' ? 'Review voice note' : 'Record a voice note'}</span>
        </div>
        {/* Keyed by stage (paused is the recording stage): React reused the take's Pause button as Review's
            Save, so focus sat on Save with nothing said. Each stage draws its own controls. */}
        <React.Fragment key={stage === 'paused' ? 'recording' : stage}>{renderContent()}</React.Fragment>
        {/* Mounted from the take's start, so it is in place before its words arrive; the asking stages have their own status. */}
        {(stage === 'recording' || stage === 'paused' || stage === 'preview') && <div className="sr-only" role="status">{stage === 'preview' ? stopSaid : ''}</div>}
      </div>
    </div>
  );
}
