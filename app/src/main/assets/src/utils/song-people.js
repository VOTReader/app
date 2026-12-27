// @ts-check
/* Who made a song, and where its words come from, in the few words every songs page says it with: the song's own page
   (SongPlayer), the letter's card on Songs, a list's rows. One place, so the pages can never say it two ways.
   (Corbin 2026-12-24: "understanding that there may be many people who have all done their own take on a specific letter") */

import { bookTitle } from '../data/plan-catalog.js';
import { itemNoun } from './item-noun.js';
import { basisOf, isSpokenSong, isVerbatimSong, songMixLabel, songSound, songTitle } from './song-catalog.js';

/** @typedef {import('./song-catalog.js').Song} Song */
/** @typedef {{ name: string, songs: Song[] }} SongPerson `name` '': nobody knows who made these */

/** What stands where a name would, for a recording that came without one. Never a guess. */
export const NAME_UNKNOWN = 'Name not known';

/** @param {SongPerson | { name: string }} person @returns {string} */
export const personName = (person) => person.name || NAME_UNKNOWN;

/**
 * The people who made these versions of a song, each with their own, in the order their first one stands (the catalog has
 * those with a name first; the ones without go together).
 * @param {Song[]} versions @returns {SongPerson[]}
 */
export function songPeople(versions) {
  /** @type {Map<string, Song[]>} */
  const by = new Map();
  for (const s of versions) { const n = s.cr || ''; const own = by.get(n); if (own) own.push(s); else by.set(n, [s]); }
  return [...by].map(([name, songs]) => ({ name, songs }));
}

/** @type {Map<string, string>} */
const _plain = new Map();
/** A title as it is compared; a song's page asks for every title there is, so each is worked out once. @param {string} t @returns {string} */
export function plainTitle(t) {
  let p = _plain.get(t);
  if (p === undefined) _plain.set(t, p = t.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, ''));
  return p;
}

/**
 * The takes a card shows, a cover each: a person's own stand together, but one by another name than the card's has its own.
 * @param {Song[]} versions @param {string} title the card's @returns {(SongPerson & { key: string, title: string })[]} title: '' where it is the card's
 */
export function songFaces(versions, title) {
  /** @type {Map<string, SongPerson & { key: string, title: string }>} */
  const by = new Map();
  for (const s of versions) {
    const own = songTitle(s), t = plainTitle(own) === plainTitle(title) ? '' : own, key = (s.cr || '') + '|' + plainTitle(t), face = by.get(key);
    if (face) face.songs.push(s); else by.set(key, { key, name: s.cr || '', title: t, songs: [s] });
  }
  return [...by.values()];
}

/** The language of a song that is not in English, '' for one that is. @param {Song} s */
export const songTongue = (s) => (s.lang === 'es' ? 'Spanish' : s.lang === 'fr' ? 'French' : '');

/** Read aloud, or how it sounds. @param {Song} s */
export const soundWord = (s) => (isSpokenSong(s) ? 'Spoken' : songSound(s));

/** A version told from the person's others: its language where that is not English, read aloud, or its sound. @param {Song} s */
export function versionWord(s) {
  return songTongue(s) || soundWord(s);
}

/**
 * A length in seconds as the pictures print it: 4:12 (1:02:05 past an hour).
 * @param {unknown} value @returns {string}
 */
export function songClock(value) {
  // Fix list 46: no length in the catalog prints nothing ('Collection · 0:00' read as a song of no length).
  if (!(Number(value) > 0)) return '';
  const total = Math.max(0, Math.round(Number(value) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = (s < 10 ? '0' : '') + s;
  return h ? h + ':' + (m < 10 ? '0' : '') + m + ':' + ss : m + ':' + ss;
}

/** What the pages call the text a song is from: a letter, an entry, a chapter. @param {Song} s @returns {string} */
export function songUnit(s) {
  const cols = /** @type {any} */ (globalThis).COL_BY_KEY;
  return s.src.k === 'bible' ? 'chapter' : itemNoun(cols && cols.get(s.src.id.split(':')[0]), 1);
}

/** "Part of the letter", where it is measured that a version leaves some of it out; '' for the whole of it. @param {Song} s */
export const songPart = (s) => (s.pt ? 'Part of the ' + songUnit(s) : '');

/** The line under a person's name: how many they made, or what the one is. @param {SongPerson} person @param {(s: Song) => string} [word] @returns {string} */
export function personWord(person, word = versionWord) {
  return person.songs.length > 1 ? person.songs.length + ' versions' : word(person.songs[0]);
}

/**
 * The letter, entry or chapter a song is linked with (medium or high confidence only), as a place: "Volume One · 19",
 * "Words To Live By: Part One · 2", "Psalm 146". `key` opens a letter; a chapter's is ''. Null when it has none, or the
 * letters have not loaded.
 * @param {{ src?: { k?: string, id?: string, c?: string } } | null | undefined} song @returns {{ key: string, line: string, title: string } | null}
 */
export function songPlace(song) {
  const src = song && song.src;
  if (!src || !src.id || (src.c !== 'h' && src.c !== 'm')) return null;
  const cut = src.id.indexOf(':'), head = src.id.slice(0, cut), id = src.id.slice(cut + 1);
  if (cut < 1) return null;
  if (src.k === 'bible') {
    const book = bookTitle(head);
    return book ? { key: '', line: (book === 'Psalms' ? 'Psalm' : book) + ' ' + id, title: '' } : null;
  }
  if (src.k !== 'letter') return null;
  const g = /** @type {any} */ (globalThis);
  const col = g.COL_BY_KEY && typeof g.COL_BY_KEY.get === 'function' ? g.COL_BY_KEY.get(head) : null;
  const letters = col && typeof g.colLetterArr === 'function' ? g.colLetterArr(col) || [] : [];
  const at = letters.findIndex((/** @type {any} */ l) => l && l.id === id);
  const opening = at < 0 && col && typeof g.colPreface === 'function' ? g.colPreface(col) : null;
  if (opening && opening.id === id) return { key: src.id, line: col.label + ' · Preface', title: opening.title || '' };
  if (at < 0) return null;
  const n = Number(letters[at].num) > 0 ? Number(letters[at].num) : at + 1;
  return { key: src.id, line: col.label + ' · ' + n, title: letters[at].title || '' };
}

/**
 * The same place, saying what the song has of it: alone for a song that sings its words, "With words from ..." for one
 * that quotes it, "Inspired by ..." for one about it. '' when there is no place, or nobody has said yet what the words are.
 * @param {Song | null | undefined} song @returns {string}
 */
export function songFromLine(song) {
  const place = song ? songPlace(song) : null;
  if (!song || !place) return '';
  if (songMixLabel(song)) return 'With words from ' + place.line;
  const b = basisOf(song);
  if (b === 'letter-words' || b === 'bible-words' || isVerbatimSong(song)) return place.line;
  return b === 'unsorted' ? '' : 'Inspired by ' + place.line;
}
