/* Every open tab's picture, by the tab's id (use-tabs.js), with the page's key beside it: a tab gone on to another page
   has none until one is taken. Taken as the switcher opens (TabSwitcher.jsx), the only way a tab is left, so nothing is
   copied while he reads; tabs without one are drawn off screen by TabStage.jsx. Not App state, or a new picture would
   draw the whole app again.
   It no longer fits with another page (`key`), stylesheet (`styles`), text size, font or translation (`look`), or
   width; the theme is applied as it is drawn.
   On disk in IndexedDB `vot-thumbs` (stores/thumb-store.js), written when idle and when the app is put away. An older
   build's rows are removed as they are met, those of closed tabs once a session, never before his own tabs have loaded,
   or a start on defaults would read as "all closed". */

import { pictureRow, readPicture, stylesName, takePicture } from './page-picture.js';
import { tabContentKey } from './tabs.js';
import { idbAllKeys, idbDelete, idbPut, idbReadAll } from '../stores/thumb-store.js';
import { onIdle } from './on-idle.js';

/** @type {Map<string, any>} */ const kept = new Map();
/** @type {Set<() => void>} */ const subs = new Set();
/** Tabs whose picture is not on disk yet. @type {Set<string>} */ const owed = new Set();
let version = 0;
/** @type {null | (() => void)} */ let cancelSave = null;
/** @type {Promise<void> | null} */ let loading = null;
/** A height that differs by a browser's own bar is the same screen. */
const SAME_HEIGHT = 90;

const changed = () => { version++; for (const f of [...subs]) f(); };
/** @param {() => void} f */
export function subscribePictures(f) { subs.add(f); return () => { subs.delete(f); }; }
export const picturesVersion = () => version;

/** What the reader has set that changes how a page is laid out. @param {any} s settings */
export const lookOf = (s) => [s.fontStyle, s.fontScale, s.translation + (s.bibleBefore || ''), s.arrowLayout, s.searchEnabled !== false, s.historyEnabled !== false, s.showBookmarkNav !== false,
  s.showChapterTitle, s.showSectionHeadings, s.restoredNames, s.poemLines, s.bibleParagraphs, s.verseNumbers, s.redLetters, s.addedItalics, s.bibleNotes, s.twoBibles && s.secondBible + s.twoBibles, s.showInlineEchoes, s.showLetterSongs].join('|');

/** The tab's picture of the page it is on, or null. @param {any} tab */
export function pictureOf(tab) {
  const p = tab && kept.get(tab.id);
  return p && p.key === tabContentKey(tab) ? p : null;
}

/** Is its markup of the stylesheet in use? @param {any} p */
export const sameStyles = (p) => !!p && (!p.styles || !stylesName() || p.styles === stylesName());

/** Was it taken under the rules and the settings of now? @param {any} p @param {string} look */
export function fits(p, look) {
  return sameStyles(p) && p.look === look
    && p.w === document.documentElement.clientWidth && Math.abs(p.h - window.innerHeight) <= SAME_HEIGHT;
}

/** @param {any} tab @param {any} picture @param {string} look */
export function keepPicture(tab, picture, look) {
  if (!tab || !tab.id || !picture) return;
  kept.set(tab.id, { ...picture, key: tabContentKey(tab), look, styles: stylesName() });
  owed.add(tab.id);
  if (!cancelSave) cancelSave = onIdle(savePictures, { timeout: 4000, fallbackDelay: 400 });
  changed();
}

/** Take the page on screen for `tab`. @param {any} tab @param {string} look @returns {any} the picture, or null */
export function takeLive(tab, look) {
  let p = null;
  try { p = takePicture(); } catch (e) { try { console.warn('[tabs] no picture', e); } catch (_e) { /* ignore */ } }
  if (p) keepPicture(tab, p, look);
  return tab ? pictureOf(tab) : null;
}

/** Write what is owed now. */
export function savePictures() {
  if (cancelSave) { cancelSave(); cancelSave = null; }
  for (const id of [...owed]) {
    const row = pictureRow(kept.get(id));
    if (row) { kept.set(id, row); idbPut(id, row); }
  }
  owed.clear();
}

/**
 * Before 12-27 a picture's key held more, and not the page of Reading plans: one of the page the tab is on goes by
 * today's key, or an update would take it from every card not drawn off screen. @param {any} p @param {any} t
 */
function underTodaysKey(p, t) {
  const now = tabContentKey(t), left = ['bookId', 'chapterNum', 'letterId', 'studyId', 'studyChapterId', 'genreId', 'gardenPage'].map((f) => t[f] ?? '');
  const then = [t.screen || 'home', ...left, ...(t.screen === 'reading-plans' ? [t.listId].filter(Boolean) : now.split('|').slice(8))].join('|');
  return p.key === then ? { ...p, key: now } : p;
}

/** Read the open tabs' pictures, once a session. @param {any[]} tabs */
export function loadPictures(tabs) {
  if (!loading) {
    loading = idbReadAll(tabs.map((t) => t.id)).then((rows) => {
      for (const id of Object.keys(rows || {})) {
        if (kept.has(id)) continue;
        const p = readPicture(rows[id]);
        if (p) kept.set(id, underTodaysKey(p, tabs.find((t) => t.id === id))); else idbDelete(id);
      }
      changed();
    }, () => {});
  }
  return loading;
}

/** Remove the rows of tabs that are gone. @param {any[]} tabs the reader's own, once loaded */
export function sweepPictures(tabs) {
  const live = new Set(tabs.map((t) => t.id));
  return idbAllKeys().then((keys) => { for (const k of keys) if (!live.has(k) && !kept.has(k)) idbDelete(k); }, () => {});
}
