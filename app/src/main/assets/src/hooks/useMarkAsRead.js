/* ═══════════════════════════════════════════════════════════════════════
   useMarkAsRead + useReadProgress — mark-as-read domain
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-b.js. Two exports, same
   domain, distinct responsibilities:

     - useMarkAsRead(enabled, onMarkRead)   per-reading-view bridge.
                                            Called from each of the 4
                                            reading views (LetterView,
                                            WtlbEntryView, BibleChapterView,
                                            ChapterView). Wires the
                                            window.__onReadingComplete
                                            bridge so the view's dwell/
                                            scroll trigger reaches App().
                                            ORIGINAL hook (P6 warmup).

     - useReadProgress({ savedReadItems,    App-level state container
                         markAsReadEnabled }) for the per-collection read
                                            cursor map. Owns readItems +
                                            VERSION_ID + getReadKey +
                                            isRead/markRead/unmarkRead +
                                            clearReadForBook +
                                            clearAllProgress. Called ONCE
                                            from App(). Added P7g.

   OWNS:
     - the window.__onReadingComplete bridge effect — binds onMarkRead onto
       window while `enabled` is true; clears it on unmount or when
       `enabled` flips false. Called from each of the 4 reading views
       (LetterView, WtlbEntryView, BibleChapterView, ChapterView).

   DOES NOT OWN:
     - the actual mark-as-read writes (per-collection markRead /
       setLastReadForVol etc.) — those live in App() and the reading
       views; this hook only owns the bridge wiring.
     - the decision of WHEN reading is "complete" — the reading view, via
       its dwell/scroll check, is what fires window.__onReadingComplete.

   PARAMS:
     enabled    — boolean; whether THIS consumer is the active reading
                  view. Each of the 4 reading views passes its own
                  `markAsReadEnabled` prop (App() → sharedViewProps).
     onMarkRead — callback invoked when the reading view reports completion.

   RETURNS: nothing — pure side-effect hook.

   STORAGE: none.

   WINDOW:
     __onReadingComplete — set to `onMarkRead` while `enabled` is true;
       cleanup sets it back to null (runs on unmount and whenever
       `enabled` / `onMarkRead` change).
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * Wire the `window.__onReadingComplete` bridge for one of the 4 reading
 * views (LetterView, WtlbEntryView, BibleChapterView, ChapterView). When
 * `enabled` is true, sets the bridge to `onMarkRead`; cleanup clears the
 * bridge on unmount or when either param changes.
 *
 * The decision of WHEN reading is "complete" lives in the reading view's
 * dwell/scroll logic — this hook only owns the bridge wiring, not the
 * "fire mark-read" trigger.
 *
 * @param {boolean} enabled    true iff THIS consumer is the active reading view
 * @param {() => void} onMarkRead  callback to invoke on completion
 * @returns {void}
 */
export function useMarkAsRead(enabled, onMarkRead, trackKey) {
  React.useEffect(() => {
    if (!enabled) return;
    window.__onReadingComplete = onMarkRead;
    // Identity for the read tracker's frontier reporting: the SAME key
    // useReadProgress writes (routes build it with getReadKey), so a
    // completion's ReadingStatsStore record clears exactly the frontier
    // this visit accumulated. And whether the page is one he has read.
    window.__readTrackerMeta = trackKey ? { key: trackKey, read: !!StateStore.get().readItems?.[trackKey] } : null;
    return () => { window.__onReadingComplete = null; window.__readTrackerMeta = null; };
  }, [enabled, onMarkRead, trackKey]);
}

/* ═══════════════════════════════════════════════════════════════════════
   useReadProgress — App-level per-collection read-cursor state (P7g)
   ═══════════════════════════════════════════════════════════════════════
   OWNS:
     - readItems state (Record<string, number> read COUNTS since
       2026-08-03 — legacy `true` values read as 1 via Number coercion
       and are never migrated in place; persisted via vot-state
       through usePersistedState)
     - VERSION_ID constant — currently "v1"; future format changes get
       their own version
     - getReadKey, isRead helpers (pure lookups)
     - markRead, unmarkRead (state mutators; markRead respects the
       markAsReadEnabled gate — when settings.markAsRead is false, we
       never ADD new marks, but existing ones survive)
     - clearAllProgress — wipe-all helper
     - clearReadForBook(bid) — selective wipe scoped to a single bookId
       (folded in from the inline `onClearBook` arrow at the consumer
       site so VERSION_ID stays internal to the hook)

   PARAMS:
     savedReadItems     hydrate from useSavedState's restored payload
     markAsReadEnabled  settings.markAsRead — the gate that controls
                        whether new marks get ADDED. Mirrored via a ref
                        so markRead's closure always sees the latest
                        value without recreating the function each
                        render.

   RETURNS: { readItems, isRead, markRead, unmarkRead, clearAllProgress,
              clearReadForBook }
            (setReadItems intentionally NOT returned — encapsulated.
             Consumers go through the named helpers or clearReadForBook.)

   STORAGE: localStorage 'vot-state' (via usePersistedState; readItems
            is one slot of the App-level saved state).

   WINDOW: none.

   KEY FORMAT: "v1:<bookOrVolumeId>:<chapterOrLetterId>"
   ═══════════════════════════════════════════════════════════════════════ */

import { useRefMirror } from './use-ref-mirror.js';
import { readUndone } from './use-read-tracker.js';
import { COL_BY_KEY } from '../data/scripture-resolution.js';
import { ReadingStreakStore } from '../stores/reading-streak-store.js';
import { allowProgressClear } from '../stores/store-merge.js';
import { ReadingPlanStore } from '../stores/reading-plan-store.js';
import { HistoryStore } from '../stores/history-store.js';
import { StateStore } from '../stores/state-store.js';

/**
 * A read, a full listen or a manual mark is told to the reading plans, whatever the Mark-as-read switch says: a plan
 * keeps its own days (mw18, Corbin's call 3b) and decides itself what counts (reading-plan-store.js). The read record
 * below is the app's own, and follows the switch alone (12-22: a plan and the rest of the app do not write each
 * other's record). So is the History, whose newest visit there is then a finished one, and Continue moves on.
 * Never throws into the read path.
 * @param {string} bid @param {string | number} cid @param {any} [run] heard in this plan's own Listen, so it counts there
 */
function notePlans(bid, cid, run) {
  try { ReadingPlanStore.noteRead(bid, cid, undefined, { run }); }
  catch (e) { console.warn('reading-plan tick failed', e); }
  HistoryStore.finish(bid, cid);
}

/** The read tracker writes no frontier over this page on this visit. Only the page on the screen: what is marked beside it (a plan's day sheet), or a recording of something else ending, took the claim from it. @param {string} key */
function claimVisit(key) {
  if (window.__readTrackerMeta && window.__readTrackerMeta.key === key) window.__readClaimed = key;
}

/** A finished or unmarked item keeps no partial-read frontier. Never throws into the read path. @param {string} key */
function dropFrontier(key) {
  if (typeof ReadingStatsStore === 'undefined' || !ReadingStatsStore) return;
  try { ReadingStatsStore.clearProgress(key); }
  catch (e) { console.warn('reading-stats frontier clear failed', e); }
}

/** What plays: its track's key, and whether it sounds now. @returns {{ key: string, on: boolean }} */
function playing() {
  const s = /** @type {any} */ (window).AudioPlayer?.getState(), track = s && s.queue[s.qi];
  return { key: String(track && track.key), on: !!track && (s.status === 'playing' || s.status === 'loading') };
}

/**
 * A mark made, taken back or cleared in one window shows in the app's other windows at once: they learned of it after a reload.
 * Each tells what changed; what it heard itself it does not tell again (`told`). The stores' merge keeps the marks as before.
 * @param {Record<string, any>} readItems @param {(change: (p: Record<string, any>) => Record<string, any>) => void} setReadItems
 */
function useMarksOfOtherWindows(readItems, setReadItems) {
  const told = React.useRef(readItems);
  const line = React.useRef(/** @type {BroadcastChannel | null} */ (null));
  React.useEffect(() => {
    if (typeof BroadcastChannel !== 'function') return undefined;
    const ch = line.current = new BroadcastChannel('votreader-read');
    ch.onmessage = ({ data }) => {
      const take = (/** @type {Record<string, any>} */ p) => {
        const next = { ...p, ...data.now };
        for (const k of data.gone) delete next[k];
        return next;
      };
      told.current = take(told.current);
      setReadItems(take);
    };
    return () => { line.current = null; ch.close(); };
  }, [setReadItems]);
  React.useEffect(() => {
    const was = told.current;
    told.current = readItems;
    const now = Object.fromEntries(Object.entries(readItems).filter(([k, n]) => was[k] !== n));
    const gone = Object.keys(was).filter((k) => !(k in readItems));
    if (line.current && (gone.length || Object.keys(now).length)) line.current.postMessage({ now, gone });
  }, [readItems]);
}

/**
 * App-level read-progress state. Owns readItems (the per-collection
 * cursor map) + the mark/unmark/clear helpers. Returns readItems for
 * consumers (sharedViewProps + the bookmarks sheet) but NOT setReadItems
 * — mutations go through the named helpers.
 *
 * @param {{
 *   savedReadItems: Record<string, number | true> | undefined,
 *   markAsReadEnabled: boolean
 * }} args
 * @returns {{
 *   readItems: Record<string, number | true>,
 *   isRead: (bid: string, cid: string | number) => boolean,
 *   markRead: (bid: string, cid: string | number, payload?: { words: number, activeMs: number }) => void,
 *   unmarkRead: (bid: string, cid: string | number) => void,
 *   clearAllProgress: () => void,
 *   clearReadForBook: (bid: string) => void,
 *   getReadKey: (bid: string, cid: string | number) => string
 * }}
 */
export function useReadProgress({ savedReadItems, markAsReadEnabled }) {
  const [readItems, setReadItems] = React.useState(savedReadItems || {});
  useMarksOfOtherWindows(readItems, setReadItems);
  // Mirror the markAsRead gate so markRead's closure sees the latest
  // value without recreating the function each render.
  const enabledRef = useRefMirror(markAsReadEnabled);

  // Keys whose FIRST mark was a claim with no measurement (a plan session reaching the end panel, a manual mark),
  // made in this run of the app. The read detector's completion for such a key measures that same first read: it
  // must not count a second time through (C4: a first read inside a plan session showed "Read 2 times").
  const claimedRef = React.useRef(/** @type {Set<string>} */ (new Set()));
  // The page its read detector counted while a recording played, with that recording's key: where it is the page's own, its end is the
  // same read. A letter or a chapter heard with its page open said "Read twice" (12-31).
  const heardRef = React.useRef('');
  const VERSION_ID = 'v1';
  const getReadKey = (bid, cid) => `${VERSION_ID}:${bid}:${cid}`;
  const isRead = (bid, cid) => !!readItems[getReadKey(bid, cid)];

  const clearFrontiers = (prefix) => {
    if (typeof ReadingStatsStore === 'undefined' || !ReadingStatsStore) return;
    try {
      if (typeof ReadingStatsStore.clearProgressByPrefix === 'function') {
        ReadingStatsStore.clearProgressByPrefix(prefix);
      }
    } catch (e) { console.warn('reading-stats frontier clear failed', e); }
  };

  const markRead = (bid, cid, payload) => {
    notePlans(bid, cid);
    if (enabledRef.current === false) return;
    const key = getReadKey(bid, cid);
    const prev = readItems[key];
    // Count-valued since 2026-08-03: `true` (legacy) reads as 1 via
    // Number-coercion; every `!!readItems[key]` truthiness check is
    // unaffected. A detector-fired completion INCREMENTS (re-reads are
    // real data); a manual toggle only sets the first mark — tapping
    // "mark read" twice is a UI bounce, not a second read-through.
    if (payload) {
      const sameRead = !!prev && claimedRef.current.delete(key);
      const now = playing();
      if (now.on) heardRef.current = key + ' ' + now.key;
      if (!sameRead) setReadItems((p) => ({ ...p, [key]: (Number(p[key]) || 0) + 1 }));
      // The stats ledger records only DETECTOR-verified completions —
      // payload carries the measured words + visibility-honest time.
      // Manual toggles are a claim, not a measurement, and skip it.
      if (typeof ReadingStatsStore !== 'undefined' && ReadingStatsStore) {
        try {
          ReadingStatsStore.recordCompletion({
            key,
            words: payload.words,
            activeMs: payload.activeMs,
            wasReadBefore: !!prev && !sameRead,
          });
        } catch (e) { console.warn('reading-stats record failed', e); }
      }
      // Streak coherence (2026-08-03 UX walk): a VERIFIED completed read is
      // at least as strong a "read today" signal as the 20-second dwell
      // timer — a short letter completes in ~9s and must not leave the
      // streak claiming the user didn't read. Same-day repeats are
      // store-side no-ops; the dwell path still covers long partial
      // reading that never completes anything.
      try { ReadingStreakStore.recordReadingDay(Date.now()); }
      catch (e) { console.warn('reading-streak record failed', e); }
    } else if (!prev) {
      claimedRef.current.add(key);
      claimVisit(key);
      setReadItems((p) => ({ ...p, [key]: 1 }));
      // A manual "read" claim supersedes any partial-read resume marker.
      // Without this, the index could show both a check and "60% left".
      dropFrontier(key);
    }
  };

  // A finished audio recording counts like a finished read (owner directive
  // 2026-08-09): the item's count increments on EVERY complete listen, same
  // as the detector's re-read increments, but for one its page has counted. No stats-ledger record — the
  // ledger holds measured READING (words + visibility-honest time), and a
  // listen is neither. Respects the markAsRead gate like any new mark.
  //
  // TWO key spaces, because the player notifies for two kinds of recording
  // (2026-08-10): a letter resolves its collection's readKey through
  // COL_BY_KEY, while a Bible edition ('bible-*' volKeys, which COL_BY_KEY has
  // no entry for and never will) lands in the SAME chapter key space
  // BibleChapterView's own mark-as-read writes — `v1:<bookId>:<chapter>` — so
  // a listened chapter shows a check on the chapter index, counts in My
  // Progress, and feeds the streak, exactly like a read
  // one. The audio manifest's book ids ARE the corpus book ids by
  // construction (BIBLE_AUDIO_BOOKS is generated from books.js).
  React.useEffect(() => {
    const credit = (key) => {
      const same = claimedRef.current.delete(key) || heardRef.current === key + ' ' + playing().key;
      heardRef.current = '';
      claimVisit(key);
      setReadItems((p) => (same && p[key] ? p : { ...p, [key]: (Number(p[key]) || 0) + 1 }));
      // A full listen finishes the item, so a partial-read frontier left from an
      // earlier visit is stale: without this the index and History kept
      // showing "93% read" beside a check (n359).
      dropFrontier(key);
      // A full listen is as strong a "was here today" signal as a
      // completed read — keep the streak coherent with it.
      try { ReadingStreakStore.recordReadingDay(Date.now()); }
      catch (e) { console.warn('reading-streak record failed', e); }
    };
    window.__votAudioListened = (volKey, itemId, chapterNum, planRun) => {
      try {
        if (!itemId) return;
        if (typeof volKey === 'string' && volKey.indexOf('bible-') === 0) {
          // A whole-book legacy recording names no single chapter, so there is
          // nothing honest to credit — the completion still counts in the
          // Listening Library, but no chapter is claimed read.
          const chapter = Math.floor(Number(chapterNum) || 0);
          if (chapter > 0) {
            // The recordings have one Matthew and the app two pages of it: The Scriptures of Truth reads the Study Bible's, any other the Bible's.
            const bid = itemId === 'matthew' && volKey !== 'bible-tsot-matthew' ? 'matthew-plain' : itemId;
            notePlans(bid, chapter, planRun);
            if (enabledRef.current !== false) credit(getReadKey(bid, chapter));
          }
          return;
        }
        const col = COL_BY_KEY.get(volKey);
        // A study is no entry in COL_BY_KEY: its chapter names it, and studyReadKey (use-bible-studies.js) is its key.
        const study = volKey === 'study' ? /^(.+)-ch\d+$/.exec(itemId) : null;
        const rk = study ? 'bible-study-' + study[1] : col && col.readKey;
        if (!rk) return;
        notePlans(rk, itemId, planRun);
        if (enabledRef.current === false) return;
        credit(getReadKey(rk, itemId));
      } catch (e) { console.warn('listen count failed', e); }
    };
    return () => { window.__votAudioListened = null; };
    // getReadKey/setReadItems are stable for the App lifetime; the mount-once
    // registration mirrors the other window-bridge effects in this file.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const unmarkRead = (bid, cid) => {
    const key = getReadKey(bid, cid);
    claimedRef.current.delete(key);
    if (window.__readClaimed === key) window.__readClaimed = null;
    readUndone(key);
    HistoryStore.finish(bid, cid, false);   // and Continue stays on the page
    setReadItems((prev) => { const next = { ...prev }; delete next[key]; return next; });
    // Symmetric with markRead's manual claim, which clears the frontier:
    // "I haven't read this" must not leave a stale partial-read record
    // behind for the same key. Every other reset path (clearAllProgress,
    // clearReadForBook, a verified completion) already clears one; this
    // was the single hole.
    dropFrontier(key);
  };

  // Both clears arm StateStore's progress-wipe guard first (store-merge.js):
  // they are the only writes allowed to take a real ledger to nothing.
  const clearAllProgress = () => {
    allowProgressClear();
    setReadItems({});
    clearFrontiers(`${VERSION_ID}:`);
  };

  // Folded in from the inline `onClearBook` arrow at the consumer site so
  // VERSION_ID stays internal to the hook.
  const clearReadForBook = (bid) => {
    allowProgressClear();
    setReadItems((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => { if (k.startsWith(`${VERSION_ID}:${bid}:`)) delete next[k]; });
      return next;
    });
    clearFrontiers(`${VERSION_ID}:${bid}:`);
  };

  // getReadKey is exported (2026-08-03) so routes can hand the SAME key to
  // the read tracker (readTrackKey) that markRead's stats record will use —
  // one key space, or the completion couldn't clear its own frontier.
  return { readItems, isRead, markRead, unmarkRead, clearAllProgress, clearReadForBook, getReadKey };
}
