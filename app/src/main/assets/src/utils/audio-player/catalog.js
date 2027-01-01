// @ts-check
/* What has a recording: an item's tracks and readings, the reader chosen, a collection's items, and where a stored
   recording belongs. Reads the lazy manifests and keeps nothing but the chosen reader. */

import { audioReaderLabel, isSongKey } from '../audio-track.js';
import { songTrack } from '../song-catalog.js';
import { neutralSections, relabelOrNull } from '../section-labels.js';
import { audioSyncSectionsSettled } from '../sync-loaders.js';
import {
  _alternates,
  _assetUrlFor,
  _bibleManifest,
  _g,
  _isBibleVol,
  _mapFor,
  _sections,
  trackUrl,
} from './core.js';
import { chapterName } from '../chapter-name.js';
import { collectionOf, lettersOfKey, openingOf, pagesIn } from '../collection-pages.js';

/** @typedef {import('../audio-player.js').Track} Track */
/** @typedef {import('../audio-player.js').Rendition} Rendition */

/** volKey → has-any-audio. The manifest is immutable once loaded. */
const _volHasAudio = new Map();

/**
 * From "Chapter N", as bible-audio-manifest.js names every part; 0 for an old recording of a whole book.
 * @param {unknown} partLabel
 * @returns {number}
 */
function _chapterOfLabel(partLabel) {
  const match = typeof partLabel === 'string' ? partLabel.match(/^Chapter (\d+)$/) : null;
  return match ? Number(match[1]) : 0;
}

/** @param {Track | null | undefined} track @returns {number} */
export function _chapterOfTrack(track) {
  return _chapterOfLabel(track && track.partLabel);
}

/**
 * 0 when the track is no chapter of the Bible. Read-along asks here too: a book's queue can play Genesis 1 while
 * Genesis 3 is on the screen.
 * @param {Track | null | undefined} track
 * @returns {number}
 */
export function bibleChapterOfTrack(track) {
  return _chapterOfTrack(track);
}

/**
 * "6 of 67", as the collection's own list numbers it and not the queue; a Bible chapter in its book, a study's in its
 * study. `at` is 0 for a preface. Null while the corpus is not loaded, and for songs and compilations.
 * @param {Track | null | undefined} track
 * @returns {{ at: number, of: number } | null}
 */
export function placeOf(track) {
  const key = track && typeof track.key === 'string' ? track.key : '';
  const volKey = _volKeyOf(key);
  if (!volKey) return null;
  const chapter = _chapterOfTrack(track);
  if (chapter > 0) {
    const parts = (_bibleManifest() || {})[key];
    return Array.isArray(parts) && parts.length >= chapter ? { at: chapter, of: parts.length } : null;
  }
  const id = key.slice(volKey.length + 1);
  const items = _collectionItems(volKey, id) || [];
  const i = items.findIndex((it) => it && it.id === id);
  if (i < 0) return null;
  // A study is no entry of COL_BY_KEY: its preface is its own chapter 0 (The Lamb of God said "4 of 16" on its Part 3).
  const prefaced = volKey === 'study' ? items[0].num === 0 : openingOf(collectionOf(volKey));
  const before = prefaced ? 1 : 0;
  return { at: i + 1 - before, of: items.length - before };
}

/* ── manifest queries ─────────────────────────────────────────────────── */

/**
 * Does this letter have a recording?
 *
 * @param {string} volKey
 * @param {string} letterId
 * @returns {boolean}
 */
export function hasAudio(volKey, letterId) {
  const m = _mapFor(volKey);
  return !!(m && m[volKey + ':' + letterId]);
}

/**
 * Kept for each volKey once it is known, for the manifest does not change.
 * @param {string} volKey
 * @returns {boolean}
 */
export function collectionHasAudio(volKey) {
  if (_volHasAudio.has(volKey)) return _volHasAudio.get(volKey);
  const m = _mapFor(volKey);
  // Do NOT cache a pre-corpus "no": the manifest arrives lazily, and a poisoned
  // false would hide the play button for the rest of the session.
  if (!m) return false;
  const prefix = volKey + ':';
  let found = false;
  for (const k in m) {
    if (k.lastIndexOf(prefix, 0) === 0) { found = true; break; }
  }
  _volHasAudio.set(volKey, found);
  return found;
}

/**
 * Where a chapter begins in a recording of the whole book, in seconds; 0 when that is not known.
 * @param {string} volKey
 * @param {string} bookId
 * @param {number | null | undefined} chapterNum
 * @returns {number}
 */
export function bibleChapterStart(volKey, bookId, chapterNum) {
  const n = Number(chapterNum);
  if (!Number.isInteger(n) || n < 2) return 0;   // ch1 = book start (keep the book intro)
  const map = _g().BIBLE_AUDIO_CHAPTERS;
  const secs = map && map[volKey + ':' + bookId];
  const at = Array.isArray(secs) ? Number(secs[n - 1]) : NaN;
  return Number.isFinite(at) && at > 0 ? at : 0;
}

/**
 * Range-compilation tracks for a collection (WTLB parts 1-7), or null.
 *
 * @param {string} volKey
 * @returns {Array<any[]> | null}
 */
export function sectionsFor(volKey) {
  const s = _sections();
  const raw = (s && s[volKey]) || null;
  return raw ? syncedSections(raw) : null;
}

/** The last relabelling per hand-labelled list, so a caller gets the same array until the timings change. */
const _relabelled = new WeakMap();
/**
 * The compilations named by their timings once those are there, else as AUDIO_SECTIONS has them. The same list and
 * timings give the same object.
 * @param {ReadonlyArray<any[]>} raw
 * @returns {Array<any[]>}
 */
export function syncedSections(raw) {
  return /** @type {any} */ (_syncedOrNull(raw) || raw);
}

/**
 * The same, but null while the names cannot be worked out. Only a worked-out list is kept.
 * @param {ReadonlyArray<any[]>} raw
 * @returns {Array<any[]> | null}
 */
function _syncedOrNull(raw) {
  const table = _g().AUDIO_SYNC_SECTIONS || null;
  if (!table) return null;
  const hit = _relabelled.get(raw);
  if (hit && hit.table === table) return hit.out;
  const out = /** @type {any} */ (relabelOrNull(raw, table, lettersOfKey));
  if (out) _relabelled.set(raw, { table, out });
  return out;
}

/**
 * For playSection and for a download alike, so that both name the same files. One track a file, with key null.
 * @param {string} volKey
 * @param {string | null} [collectionLabel]
 * @returns {Track[]}
 */
export function sectionTracks(volKey, collectionLabel) {
  const secs = sectionsFor(volKey) || [];
  // The title is copied into the queue and the snapshot: until the timings are here it is the file's name only, and
  // sections.js puts the right one in.
  const shown = _g().AUDIO_SYNC_SECTIONS || audioSyncSectionsSettled() ? secs : neutralSections(secs);
  return shown.map((s) => ({
    key: null,
    title: s[0] || '',
    sub: collectionLabel || null,
    url: trackUrl(s[1]),
    readerCode: s[2] || '',
    partLabel: null,
  }));
}

/** Where each compilation file sits, by its URL, per AUDIO_SECTIONS object (it is replaced whole, never edited). */
const _sectionAt = new WeakMap();
/** @param {Record<string, any[][]>} all @returns {Map<string, { volKey: string, at: number }>} */
function _sectionIndex(all) {
  let byUrl = _sectionAt.get(all);
  if (byUrl) return byUrl;
  byUrl = new Map();
  for (const vk of Object.keys(all)) {
    const raw = all[vk];
    if (!Array.isArray(raw)) continue;
    raw.forEach((s, at) => { const u = s ? trackUrl(s[1]) : ''; if (u) byUrl.set(u, { volKey: vk, at }); });
  }
  _sectionAt.set(all, byUrl);
  return byUrl;
}

/** @param {string} url @returns {boolean} the URL is a range-compilation file (AUDIO_SECTIONS) */
export function isSectionUrl(url) {
  const all = _sections();
  return !!all && typeof url === 'string' && _sectionIndex(all).has(url);
}

/**
 * What a compilation file is called now, for a download asked for under an older name. Null while the timings or the
 * entries are on their way, so that the caller keeps the name it has; null for any other address.
 * @param {string} url
 * @returns {string | null}
 */
export function sectionTitleOf(url) {
  const all = _sections();
  const hit = all && typeof url === 'string' ? _sectionIndex(all).get(url) : null;
  if (!all || !hit) return null;
  const raw = all[hit.volKey];
  const g = _g();
  let secs = null;
  if (g.AUDIO_SYNC_SECTIONS) {
    const vc = g.__votCorpus;
    secs = _syncedOrNull(raw) || (vc && !vc.loaded && !vc.error ? null : raw);
  } else if (audioSyncSectionsSettled()) {
    secs = raw;
  }
  const name = secs && secs[hit.at] ? String(secs[hit.at][0] || '') : '';
  return name || null;
}

/**
 * From AUDIO_READERS (audio-track.js); null when unknown.
 * @param {string} code - 'B' | 'T' | 'V' | 'M'
 * @returns {string | null}
 */
export function readerLabel(code) {
  return audioReaderLabel(code);
}

/* ── The chosen reader (settings.letterReader) ──
   'auto': the manifest's own choice. Else every letter that reader has read plays in that voice, what comes next too,
   and the others as before. App sets it by AudioPlayer.setPreferredReader. @type {string} '' = automatic. */

/** @type {string} '' = automatic. */
let _preferredReader = '';

/**
 * @param {unknown} code - a reader code, or 'auto'/'' for the manifest primary
 * @returns {void}
 */
export function setPreferredReader(code) {
  const next = typeof code === 'string' && code !== 'auto' && readerLabel(code) ? code : '';
  _preferredReader = next;
}

/** @returns {string} the chosen reader's code, '' = automatic */
export function preferredReader() { return _preferredReader; }

/**
 * The chosen reader, where this item has a reading by them; null: the manifest's own.
 * @param {string} volKey
 * @param {{ id?: string, title?: string } | null | undefined} item
 * @param {string | null | undefined} collectionLabel
 * @returns {string | null}
 */
export function _preferredReaderFor(volKey, item, collectionLabel) {
  if (!_preferredReader || !item) return null;
  return _renditionByReader(volKey, item, collectionLabel, _preferredReader) ? _preferredReader : null;
}

/**
 * [] when the item has no recording.
 * @param {string} volKey
 * @param {{ id?: string, title?: string } | null | undefined} item
 * @param {string | null | undefined} collectionLabel
 * @returns {Track[]}
 */
export function _tracksFor(volKey, item, collectionLabel) {
  const m = _mapFor(volKey);
  if (!m || !item || !item.id) return [];
  const key = volKey + ':' + item.id;
  const parts = m[key];
  if (!parts || !parts.length) return [];
  // A chapter's track is called "Psalm 117" and not "Psalms". The number also stays in partLabel, for the jump to the
  // text and the read mark.
  const byChapter = _isBibleVol(volKey) && parts.length > 1;
  const title = item.title || '';
  return parts.map((p) => {
    const partLabel = p[2] || null;
    const chapter = byChapter ? _chapterOfLabel(partLabel) : 0;
    return {
      key,
      title: chapter ? chapterName(title, chapter) : title,
      sub: collectionLabel || null,
      url: _assetUrlFor(volKey, p[0]),
      readerCode: p[1] || '',
      partLabel,
    };
  });
}

/**
 * Every reading of a letter, the manifest's own first, then AUDIO_ALTERNATES. Each is a queue of its own, never mixed.
 * A Bible edition has one. Empty without a recording.
 * @param {string} volKey
 * @param {{ id?: string, title?: string } | null | undefined} item
 * @param {string | null | undefined} collectionLabel
 * @returns {Rendition[]}
 */
export function renditionsFor(volKey, item, collectionLabel) {
  const primary = _tracksFor(volKey, item, collectionLabel);
  if (!primary.length) return [];
  /** @type {Rendition[]} */
  const out = [{ reader: primary[0].readerCode || '', tracks: primary }];
  if (_isBibleVol(volKey)) return out;
  const alternates = _alternates();
  const key = volKey + ':' + (item && item.id);
  const pairs = alternates && item && item.id ? alternates[key] : null;
  if (!Array.isArray(pairs)) return out;
  for (const pair of pairs) {
    const reader = pair && pair[0];
    const rows = pair && pair[1];
    if (!reader || !Array.isArray(rows) || !rows.length) continue;
    out.push({
      reader,
      note: pair[2],
      tracks: rows.map((row) => ({
        key,
        title: (item && item.title) || '',
        sub: collectionLabel || null,
        url: trackUrl(row[0]),
        readerCode: reader,
        partLabel: row[1] || null,
      })),
    });
  }
  return out;
}

/**
 * What a row's Play starts, and what a download saves: in the chosen voice where there is one, else the manifest's own.
 * `voice`: the one picked in the player for this run, which goes first. [] without a recording.
 * @param {string} volKey
 * @param {{ id?: string, title?: string } | null | undefined} item
 * @param {string | null | undefined} collectionLabel
 * @param {string | null} [voice]
 * @returns {Track[]}
 */
export function playbackTracks(volKey, item, collectionLabel, voice) {
  const picked = voice ? _renditionByReader(volKey, item, collectionLabel, voice) : null;
  const reader = picked ? null : _preferredReaderFor(volKey, item, collectionLabel);
  const chosen = picked || (reader ? _renditionByReader(volKey, item, collectionLabel, reader) : null);
  return chosen ? chosen.tracks : _tracksFor(volKey, item, collectionLabel);
}

/**
 * Null when that reader has not read this letter.
 * @param {string} volKey
 * @param {{ id?: string, title?: string } | null | undefined} item
 * @param {string | null | undefined} collectionLabel
 * @param {string | null | undefined} reader
 * @returns {Rendition | null}
 */
export function _renditionByReader(volKey, item, collectionLabel, reader) {
  if (!reader) return null;
  return renditionsFor(volKey, item, collectionLabel).find((r) => r.reader === reader) || null;
}

/**
 * Begin the queue at a part of its first item. For playCollection, which chooses the part, and for a restart, which
 * must find it again. `spi` stays within the item's own parts.
 * @param {Track[]} queue
 * @param {string|null|undefined} startKey
 * @param {number|null|undefined} startPartIndex
 * @returns {Track[]}
 */
export function _slicePartHorizon(queue, startKey, startPartIndex) {
  const spi = Math.floor(Number(startPartIndex) || 0);
  if (!(spi > 0) || !startKey) return queue;
  let run = 0;
  while (run < queue.length && queue[run].key === startKey) run++;
  // The item is not at the front: no change, for slice(-1) would keep ONE track.
  if (run === 0) return queue;
  return queue.slice(Math.min(spi, run - 1));
}

/**
 * Null until the studies are loaded, or when unknown.
 * @param {string | null | undefined} chapterId
 * @returns {any}
 */
export function _studyOfChapter(chapterId) {
  const studies = _g().BIBLE_STUDIES;
  if (!chapterId || !Array.isArray(studies)) return null;
  return studies.find((st) => st && Array.isArray(st.chapters) && st.chapters.some((c) => c && c.id === chapterId)) || null;
}

/**
 * A collection's items in order, its preface first; null when its letters are not loaded, and then the caller builds
 * the smaller queue. 'study' is not in COL_BY_KEY: the study that has the chapter `itemId` is the collection, so that
 * listening goes on through it.
 * @param {string} volKey
 * @param {string} [itemId] the letter / chapter the caller holds (studies only)
 * @returns {Array<any> | null}
 */
export function _collectionItems(volKey, itemId) {
  if (volKey === 'study') {
    const study = _studyOfChapter(itemId);
    return study ? study.chapters : null;
  }
  const col = collectionOf(volKey);
  return col ? pagesIn(col) : null;
}

/**
 * Where a stored recording belongs: the item, which reading of it, and the part or chapter. By its address, which never
 * changes, and not by its label. Null when no manifest has it: a queue built around it would play what nobody chose.
 * @param {{ key: string | null, title: string, sub: string | null, url: string }} track
 * @returns {{ volKey: string, id: string, bible: boolean, partIndex: number, reader: string } | null}
 */
export function _locateTrack(track) {
  const key = track && typeof track.key === 'string' ? track.key : '';
  const divider = key.indexOf(':');
  if (divider < 1 || divider >= key.length - 1) return null;
  const volKey = key.slice(0, divider);
  const id = key.slice(divider + 1);
  if (isSongKey(key)) return null;   // songs live in the catalog, not in any manifest (playTrack's song arm)
  if (_isBibleVol(volKey)) {
    const manifest = _bibleManifest();
    const parts = manifest && manifest[key];
    if (!Array.isArray(parts)) return null;
    const at = parts.findIndex((p) => p && _assetUrlFor(volKey, p[0]) === track.url);
    return at < 0 ? null : { volKey, id, bible: true, partIndex: at, reader: '' };
  }
  for (const rendition of renditionsFor(volKey, { id, title: track.title || '' }, track.sub)) {
    const at = rendition.tracks.findIndex((t) => t.url === track.url);
    if (at >= 0) return { volKey, id, bible: false, partIndex: at, reader: rendition.reader || '' };
  }
  return null;
}

/** @param {any[]} songs @returns {Track[]} */
export function _songTracks(songs) {
  /** @type {Track[]} */
  const out = [];
  for (const song of songs) { const t = songTrack(song); if (t) out.push(t); }
  return out;
}
/** volKey of a "volKey:id" track key, or '' (range-compilation sections carry no key). */
export function _volKeyOf(key) {
  if (typeof key !== 'string') return '';
  const at = key.indexOf(':');
  return at > 0 ? key.slice(0, at) : '';
}
