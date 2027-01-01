/* The sheet a voice memo is recorded on: its stages, its clock and the save. The recording itself is PlatformBridge's,
   for the web and Android alike. Two callbacks, put on window at mount and taken off at unmount:
     __onMicPermissionResult(granted, why?): why (web) is the browser's name for what went wrong.
     __onNativeRecordingComplete(base64|null, durMs, mime, blob?, url?, hasMoreParts?): the web gives the Blob, Android
     the address of a served file. */

/* PlatformBridge is read as a global, not imported: an import would put a SECOND copy of it into this bundle, with a
   state of its own. It is there before any journal screen can mount. */

/** Bars kept of a memo's waveform; as many as are shown. */
const WAVE_STORE_BARS = 48;

/** The longest recording, in seconds: it stops by itself. */
const MAX_RECORDING_SECONDS = 300; // 5 min
// Seconds the scrubber's arrow keys move.
const SCRUB_STEP_SECONDS = 5;
// no Try again with this: there is no take to fetch, only a new one to record
import { createMemoDraft, holdTake, letTakeGo, saveWhenRoom } from '../../utils/memo-draft.js';
// recoverNativeMemos is read as bundle-b's global: one copy is enough.
import { claimServedMemo } from '../../utils/native-memo-recovery.js';
import { IconFrame } from '../components/UiIcon.jsx';

const NOTHING_RECORDED = 'Nothing was recorded. Record again, and speak once the timer starts.';

/**
 * The loudest of each group, so the whole clip keeps its shape in `buckets` bars. Shorter ones come back unchanged.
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

/**
 * A microphone that isn't there, or is held by a call, was not refused.
 * @param {string} [why] the browser's name for it (NotFoundError, NotReadableError, ...); Android gives none
 */
function _noMicText(why) {
  if (why === 'NotFoundError') return 'No microphone was found. Connect one, then tap Try again.';
  return !why || why === 'NotAllowedError' || why === 'SecurityError' ? _micDeniedText() : NOT_STARTED;
}

/** where to allow it, then Try again */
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
  // 'retrieving': Try again is fetching a finished take; nothing is recording.
  var _stage = useState('requesting');
  var stage = _stage[0];
  var setStage = _stage[1];
  // For code that runs from an older render: the clock stops the recording at 5 minutes.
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

  // Discard asks first when there is a take to lose; the question goes at every change of stage.
  var _confirmingDiscard = useState(false);
  var confirmingDiscard = _confirmingDiscard[0];
  var setConfirmingDiscard = _confirmingDiscard[1];
  // eslint-disable-next-line react-hooks/exhaustive-deps -- setConfirmingDiscard is a useState setter (identity-stable); only the stage transition should re-fire this reset.
  useEffect(function() { setConfirmingDiscard(false); }, [stage]);

  // Registers itself, so Back and Escape ask as the × does, and don't just close it over a take.
  useModalRegistry({ id: 'journal-recording-sheet', dismiss: function() { requestDiscard(); } });
  // [13] focus trap — Tab stays inside the sheet (mounted = open).
  const trapRef = useFocusTrap(true, { returnFocus: returnFocus });
  // Each stage draws its own controls, so the one with the focus goes with its stage: a new stage gives it to its main
  // control when it has left the sheet. The end of a recording is said in a live region that is always there.
  var _stopSaid = useState('');
  var stopSaid = _stopSaid[0];
  var setStopSaid = _stopSaid[1];
  var capHitRef = useRef(false);
  var prevStageRef = useRef(stage);
  useEffect(function() {
    var prev = prevStageRef.current;
    prevStageRef.current = stage;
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

  // What this sheet keeps for its display and the save.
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
  // The record saved at finalize(), before he has seen anything: Save links it, Discard deletes it.
  var committedIdRef = useRef(null);
  // "Yes, discard" can come before the take has arrived: whatever comes later is dropped. An unmount WITHOUT that yes
  // keeps the take.
  var discardedRef = useRef(false);
  // Fetches the finished take again from the start. Only on Android, where the file stays on the phone for a while.
  var retryFetchRef = useRef(null);
  // A finished take that found no room: only this sheet has it.
  var unsavedRef = useRef(/** @type {any} */ (null));
  // A microphone that was refused, didn't answer or didn't start can be asked again (a new `attempt` of the effect
  // below).
  var askAgainRef = useRef(false);
  // the take so far, written down as it records (utils/memo-draft.js); null when none runs
  var draftRef = useRef(null);
  var _attempt = useState(0);
  var attempt = _attempt[0]; var setAttempt = _attempt[1];

  // Lets go of the recorder, the timers and the preview. May be called twice. keep: the sheet goes without his Discard
  // (a remount, the page going away), so Android files the take for utils/native-memo-recovery.js, and the Journal
  // offers it back.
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

  // Put the callbacks on window, ask for the microphone, start when it is granted.
  useEffect(function() {
    var cancelled = false;
    var permDecided = false;
    var permTimer = 0;

    // The recorder has finished: one Blob in the end, by the web's own Blob or Android's served address (base64 is the
    // old way), then the preview, or the save if Save was pressed while recording.
    // __onNativeRecordingPaused: the phone paused it itself, as an app out of sight gets a silent microphone; the sheet
    // shows Paused.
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

      function decodeB64(str) {
        var bin = atob(str);
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return new Blob([arr], { type: mime || 'audio/webm' });
      }

      /* The served file's name, the end of its address (recordings/<uuid>.m4a): the record keeps it, and with it the
         phone is told to let go of the file. Null for any other address: no name is better than a wrong one. */
      var servedName = null;
      try {
        var nameMatch = /\/recordings\/([^/?#]+)$/.exec(url || '');
        servedName = nameMatch ? nameMatch[1] : null;
      } catch (_e) { servedName = null; }
      claimServedMemo(servedName);   // MED 4: this sheet takes this memo in; the boot recovery leaves it alone
      if (hasMoreParts) {
        // Joining the parts failed, and the phone filed the rest: fetched now.
        recoverNativeMemos().catch(function() { /* the files stay on the phone for the next boot */ });
      }

      // He discarded it while it was on its way: what arrives goes, the record and the phone's file.
      function dropDiscarded(id) {
        if (id && JournalMediaStore.delete) JournalMediaStore.delete(id);
        if (servedName) {
          try { PlatformBridge.nativeDeleteRecording(servedName); } catch (_e) { /* housekeeping only */ }
        }
      }

      // SAVE FIRST, then show. Once JournalMediaStore.put() has resolved, the take is safe; shown first, a kill during
      // the review would lose it. The price is that a take he means to discard is saved and deleted again, and a crash
      // in between leaves one too many in the Journal: one tap, against a voice note gone for good. Don't turn this
      // round.
      // `unlinked: true` until an entry holds it keeps the start's sweep from taking it.
      function finalize(audioBlob) {
        // Before `cancelled`: the confirmed discard is what unmounted the sheet.
        if (discardedRef.current) { dropDiscarded(null); return; }
        // Not `if (cancelled) return`: a take that lands after the sheet closed without a discard is still saved, for
        // the Journal to offer.
        if (!audioBlob || audioBlob.size === 0) {
          if (cancelled) return;
          // Nothing to retry: Try again would fetch the same empty file (W15).
          retryFetchRef.current = null;
          setError(NOTHING_RECORDED);
          setStage('error');
          return;
        }
        // The sheet's clock is the memo's length everywhere; the recorder's own count is off by its start, and stands
        // only where the clock had none.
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
        // Only when there is one: a wrong name would make a file nobody claimed look claimed.
        if (servedName) record.sourceName = servedName;
        // Until Save links it, it names its entry, which offers it back after a reload.
        if (draftFor) record.draftFor = draftFor;
        // under the draft's id, so there is no second record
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
          // discarded while it was being saved
          if (discardedRef.current) { dropDiscarded(id); return; }
          /* The phone may let go of its file now, and not before: put() has resolved. Not waited for: if it fails, the
             phone clears the file later by itself. */
          if (servedName) {
            try { PlatformBridge.nativeDeleteRecording(servedName); } catch (_e) { /* housekeeping only */ }
          }
          if (cancelled) { letTakeGo(id, true); return; }
          committedIdRef.current = id;
          holdTake(id);
          previewBlobRef.current = audioBlob;
          // from memory: the saved bytes are the same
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
          // a full phone is said here, before he writes an entry around it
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
      /* Does the phone say that this file is there and holds nothing? Only a row of size 0 does. A missing row, a
         failed list or anything else is no: it must not tell him his recording was empty when it is only missing. The
         array is checked too:
         JSON.parse('null')
         doesn't throw. */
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
        // Android's file, fetched; a few tries, as one failure must not cost the recording.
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
          // Each call fetches anew, so Try again is a real second try.
          /* When fetching keeps failing the phone can still read the file by name. Only after Try again has failed too:
             it comes as some 8 MB of base64 for a 5-minute memo, which can freeze the page. Null means gone or refused:
             the same failure as before. */
          var fetchRounds = 0;
          var runFetch = function() {
            fetchRounds++;
            fetchAttempt(0)
              .then(function(fb) { finalize(fb && !fb.type ? new Blob([fb], { type: mime || 'audio/mp4' }) : fb); })
              .catch(function(e) {
                if (fetchRounds < 2 || !servedName) { fail(e); return; }
                var recovered = null;
                try { recovered = PlatformBridge.nativeReadRecording(servedName); } catch (_e) { recovered = null; }
                // Without this, atob(null) reads the word "null" as base64, and three bytes of nothing would be saved
                // as his recording.
                if (!recovered) {
                  /* The file was read well and was empty: that is said, not "could not read". */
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

    // The recorder, the clock and the waveform, once the microphone is granted.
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

      // A letter being read must not go on over the memo. AudioPlayer is another bundle's global.
      var _audioPlayer = typeof window !== 'undefined' ? /** @type {any} */ (window).AudioPlayer : null;
      if (_audioPlayer) {
        try { _audioPlayer.pauseIfPlaying(); } catch (_e) { /* playback is best-effort chrome */ }
      }
      var res;
      try {
        // Android takes the audio focus itself, in nativeRecordStart.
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
      // written down as it records, so a reload or a kill keeps what was said so far
      if (typeof JournalMediaStore !== 'undefined' && typeof PlatformBridge.nativeRecordSnapshot === 'function') {
        draftRef.current = createMemoDraft({
          store: JournalMediaStore,
          snapshot: function() { return PlatformBridge.nativeRecordSnapshot(); },
          owner: draftFor || '',
        });
        draftRef.current.start();
      }

      // Both stop at a pause and start again with it, so the pause isn't counted.
      startSecondsTick();
      startAmpPolling();
    }

    // Android's own question, or the browser's. The bridge keeps the stream, so recording doesn't ask again.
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

    // 20 s: a question that never gets an answer.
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
      // Gone without a discard: written down as it stands, before the recorder is let go.
      var draft = draftRef.current;
      draftRef.current = null;
      if (draft) draft.keep();
      if (committedIdRef.current) letTakeGo(committedIdRef.current, true);
      if (unsavedRef.current && !discardedRef.current) saveWhenRoom(unsavedRef.current);
      cleanup(!discardedRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one recording session per attempt (a new one only after a mic denial's Try again). setError/setSeconds/setStage/setWaveFinal/setWaveLive are useState setters (identity-stable); persistRecording/stopRecording are local functions whose closure reads the same setters + refs that this effect's closure does — same lifecycle, no stale-value risk.
  }, [attempt]);

  // An update of the app waits while the sheet is open. After the effect above, so that its cleanup runs first and a
  // take still to be written holds the update.
  useUpdateHold(true, 'recording');

  // Stops at MAX_RECORDING_SECONDS. Started again after a pause, which isn't counted.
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

  // The level, 0 to 1, for the live waveform: Android's peak, or the web's mean brought to the same scale.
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

  // Only refs and a setter: __onNativeRecordingPaused calls it from the first render.
  function freezeForPause() {
    accumulatedMsRef.current += (Date.now() - startTimeRef.current);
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
    // stageRef, not `stage`: the 5-minute stop calls this from the render that started the clock.
    var cur = stageRef.current;
    if (cur !== 'recording' && cur !== 'paused') return;   // no recorder is running
    // before the recorder stops, which takes a moment
    var totalMs = accumulatedMsRef.current;
    if (cur === 'recording') totalMs += (Date.now() - startTimeRef.current);
    previewDurationRef.current = Math.max(1, Math.floor(totalMs / 1000));
    if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = 0; }
    if (ampRef.current) { clearInterval(ampRef.current); ampRef.current = 0; }
    // The preview shows at once; __onNativeRecordingComplete brings the take.
    try {
      PlatformBridge.nativeRecordStop();
    } finally {
      // now, not at Save: other apps stay paused until then
      PlatformBridge.endAudioSession();
    }
    setStage('preview');
  }

  function discard() {
    pendingSaveRef.current = false;
    // The take was saved before he saw it, so discarding deletes it.
    var id = committedIdRef.current;
    committedIdRef.current = null;
    if (id && JournalMediaStore.delete) JournalMediaStore.delete(id);
    // Closing while it records throws the draft away (asked first, once there are seconds). From another stage it
    // stays, for the Journal to offer.
    var draft = draftRef.current;
    draftRef.current = null;
    if (draft) {
      if (discardedRef.current || stage === 'recording' || stage === 'paused') draft.discard();
      else draft.stop().then(function(did) { letTakeGo(did, true); });
    }
    cleanup();
    onClose && onClose();
  }

  // His yes: what is still on its way is dropped as it lands. Closing without it (discard() alone) keeps that.
  function confirmDiscard() {
    discardedRef.current = true;
    var unsaved = unsavedRef.current;
    if (unsaved && unsaved.id && JournalMediaStore.delete) JournalMediaStore.delete(unsaved.id);
    // The phone's own file of it too: the next start would offer it back.
    if (unsaved && unsaved.sourceName) { try { PlatformBridge.nativeDeleteRecording(unsaved.sourceName); } catch (_e) { /* housekeeping only */ } }
    discard();
  }

  // Asks first when there is a take to lose, recording or finished; otherwise it closes at once.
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
    // Only as many bars as are shown: the journal is written whole at every save, and 3,750 numbers for a 5-minute memo
    // would go along.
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
    // The `unlinked` mark stays until the entry is on the disk (JournalStore.linkMediaWhenSaved): without it another
    // tab's sweep could take the recording. Until then it also stays in hand, or another tab would offer it.
    committedIdRef.current = null;
    cleanup();
  }

  function save() {
    if (!previewBlobRef.current) {
      // Still recording: saved when the recorder has finished.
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

  // the arrows step, Home and End jump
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
    // fills from the left, a bar a sample; grey dots for what is still to come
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
      // Try again fetches the SAME take, still on the phone; the words must not sound like recording it again.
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
          {' '}{/* outside the total: an inline-block drops its own leading space */}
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
        {/* By stage, so React doesn't make the take's Pause button into the review's Save, with the focus on it. */}
        <React.Fragment key={stage === 'paused' ? 'recording' : stage}>{renderContent()}</React.Fragment>
        {/* there from the start, so the words are heard when they come */}
        {(stage === 'recording' || stage === 'paused' || stage === 'preview') && <div className="sr-only" role="status">{stage === 'preview' ? stopSaid : ''}</div>}
      </div>
    </div>
  );
}
