/* What was read. Two hooks, in bundle-b:
   - useMarkAsRead(enabled, onMarkRead, trackKey): each of the four reading views sets window.__onReadingComplete with
   it, which the read tracker calls.
   - useReadProgress: App's own map of what was read, and its helpers. */

/**
 * While `enabled`, window.__onReadingComplete is `onMarkRead`. WHEN a page is read, use-read-tracker.js decides.
 * @param {boolean} enabled    true iff THIS consumer is the active reading view
 * @param {() => void} onMarkRead  callback to invoke on completion
 * @returns {void}
 */
export function useMarkAsRead(enabled, onMarkRead, trackKey) {
  React.useEffect(() => {
    if (!enabled) return;
    window.__onReadingComplete = onMarkRead;
    // The SAME key that useReadProgress writes, so that a completion clears the frontier of this visit; and whether the
    // page was read before.
    window.__readTrackerMeta = trackKey ? { key: trackKey, read: !!StateStore.get().readItems?.[trackKey] } : null;
    return () => { window.__onReadingComplete = null; window.__readTrackerMeta = null; };
  }, [enabled, onMarkRead, trackKey]);
}

/* useReadProgress: readItems, a count for each page ("v1:<bookOrVolumeId>:<chapterOrLetterId>"; an old `true` counts as
   1). It is saved with vot-state (usePersistedState). With settings.markAsRead off nothing new is added, and what is
   there stays. setReadItems is not returned: changes go through the helpers. */

import { useRefMirror } from './use-ref-mirror.js';
import { readUndone } from './use-read-tracker.js';
import { COL_BY_KEY } from '../data/scripture-resolution.js';
import { ReadingStreakStore } from '../stores/reading-streak-store.js';
import { allowProgressClear } from '../stores/store-merge.js';
import { ReadingPlanStore } from '../stores/reading-plan-store.js';
import { HistoryStore } from '../stores/history-store.js';
import { StateStore } from '../stores/state-store.js';

/**
 * The reading plans hear of each read, full listen and mark by hand, whatever the setting says: a plan keeps its own
 * days and decides itself (reading-plan-store.js). So does the History. Never throws.
 * @param {string} bid @param {string | number} cid @param {any} [run] heard in this plan's own Listen, so it counts there
 */
function notePlans(bid, cid, run) {
  try { ReadingPlanStore.noteRead(bid, cid, undefined, { run }); }
  catch (e) { console.warn('reading-plan tick failed', e); }
  HistoryStore.finish(bid, cid);
}

/**
 * The tracker then writes no frontier over this page on this visit. Only for the page on the screen. @param {string}
 * key
 */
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
 * A mark made, taken back or cleared in one window shows in the others at once. What was heard from another is not told
 * again (`told`).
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
 * See above.
 * @param {{
 * savedReadItems: Record<string, number | true> | undefined,
 * markAsReadEnabled: boolean
 * }} args
 * @returns {{
 * readItems: Record<string, number | true>,
 * isRead: (bid: string, cid: string | number) => boolean,
 * markRead: (bid: string, cid: string | number, payload?: { words: number, activeMs: number }) => void,
 * unmarkRead: (bid: string, cid: string | number) => void,
 * clearAllProgress: () => void,
 * clearReadForBook: (bid: string) => void,
 * getReadKey: (bid: string, cid: string | number) => string
 * }}
 */
export function useReadProgress({ savedReadItems, markAsReadEnabled }) {
  const [readItems, setReadItems] = React.useState(savedReadItems || {});
  useMarksOfOtherWindows(readItems, setReadItems);
  // Mirror the markAsRead gate so markRead's closure sees the latest
  // value without recreating the function each render.
  const enabledRef = useRefMirror(markAsReadEnabled);

  // Marked without being measured, in this run of the app: the tracker's completion measures that same read, and must
  // not count it a second time.
  const claimedRef = React.useRef(/** @type {Set<string>} */ (new Set()));
  // The page read while a recording played, with that recording's key: when it is the page's own, its end is the same
  // read.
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
    // A measured completion counts one more, for reading again is real; a mark by hand only sets the first.
    if (payload) {
      const sameRead = !!prev && claimedRef.current.delete(key);
      const now = playing();
      if (now.on) heardRef.current = key + ' ' + now.key;
      if (!sameRead) setReadItems((p) => ({ ...p, [key]: (Number(p[key]) || 0) + 1 }));
      // Only what was measured: a mark by hand is a claim.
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
      // A read page is a day of reading too: a short letter is done before the 20 seconds of the dwell.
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

  // A recording heard to its end counts like a read, except where the page has counted already. Not in the stats, which
  // hold measured reading.
  // Two kinds of key: a letter's through COL_BY_KEY; a Bible chapter's ('bible-*' is not in there) is
  // BibleChapterView's own, `v1:<bookId>:<chapter>`, for the manifest's book ids are the corpus's.
  React.useEffect(() => {
    const credit = (key) => {
      const same = claimedRef.current.delete(key) || heardRef.current === key + ' ' + playing().key;
      heardRef.current = '';
      claimVisit(key);
      setReadItems((p) => (same && p[key] ? p : { ...p, [key]: (Number(p[key]) || 0) + 1 }));
      // It is finished, so "93% read" from an earlier visit goes.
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
          // An old recording of a whole book names no chapter: none is marked.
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
    // "I haven't read this" leaves no partial read behind.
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

  // For the routes, which hand the SAME key to the tracker (readTrackKey).
  return { readItems, isRead, markRead, unmarkRead, clearAllProgress, clearReadForBook, getReadKey };
}
