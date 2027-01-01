// @ts-check
/* ═════════════════════════════════════════════════════════════════════
   song-lines — what every song sings, so that Find knows a song by a line of it (bundle-d)
   ═════════════════════════════════════════════════════════════════════
   The publisher puts the lines of every song in one file beside the catalog (words.json: { schema, id, words: { <song>: "line\nline" } }),
   and the catalog says which one goes with it (`words`). It is 730 KB: asked for when a line is first looked for, kept on this
   phone, and asked for again only when the catalog names another. A song is a family here: its versions' lines, each once. */

import { SONGS_HOST, SongCatalog, fetchSongsFile, keepLastGood, readLastGood } from './song-catalog.js';

const KEPT = 'songs-words';
const FETCH_MS = 60000;
/** An ask that got nothing, or a copy older than the catalog, is not made again at every key. */
const RETRY_MS = 60000;
/** How long the lines are made ready at a time: a key pressed meanwhile is answered. */
const SHARE_MS = 12;
/** Words this many letters apart are of no one line: some songs came as one long paragraph. */
const NEAR = 160;

/** A song's lines: as they are written; in a row, as they are compared; and where each begins in that.
 *  @typedef {{ raw: string, flat: string, from: number[] }} Sung */
/** @type {Map<string, Sung>} */
let _songs = new Map();
let _id = '';
let _version = 0;
let _triedAt = 0;
/** @type {Promise<boolean> | null} */
let _ask = null;
/** @type {Set<() => void>} */
const _listeners = new Set();

/**
 * n3-07: what Find compares - lowercase, every apostrophe the straight one
 * (the live catalog writes "God’s Glory"; a keyboard types '), accents gone.
 * @param {string} s @returns {string}
 */
function foldSongText(s) {
  return String(s || '').toLocaleLowerCase().replace(/[‘’ʼ`´]/g, "'")
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Words alone, a space on either side: a line is found whatever its commas and line breaks. @param {string} s */
export const wordsOf = (s) => ' ' + foldSongText(s).replace(/'/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';

/** What is typed as a line: two words or more, the last as far as it is typed; '' for less. @param {string} typed */
export function lineOf(typed) {
  const line = wordsOf(typed).trimEnd();
  return line.length > 8 && line.indexOf(' ', 1) > 0 ? line : '';
}

/** @param {any} file @returns {Promise<boolean>} */
async function adopt(file) {
  const words = file && Number(file.schema) === 1 && typeof file.id === 'string' ? file.words : null;
  if (!words || typeof words !== 'object') return false;
  /** @type {Map<string, Sung>} */
  const songs = new Map();
  let began = Date.now();
  for (const id of Object.keys(words)) {
    if (typeof words[id] !== 'string') continue;
    let flat = ' ';
    /** @type {number[]} */
    const from = [];
    for (const l of words[id].split('\n')) { from.push(flat.length - 1); flat += wordsOf(l).trimStart(); }
    songs.set(id, { raw: words[id], flat, from });
    if (Date.now() - began > SHARE_MS) { await new Promise((r) => { setTimeout(r); }); began = Date.now(); }
  }
  _songs = songs;
  _id = file.id;
  return true;
}

/** Have the lines at hand: the copy on this phone, and the publisher's where the catalog names another. @returns {Promise<boolean>} */
function load() {
  const want = SongCatalog.wordsId(), good = () => !!_id && (!want || _id === want);
  if (_ask) return _ask;
  if (good() || Date.now() - _triedAt < RETRY_MS) return Promise.resolve(!!_id);
  _ask = (async () => {
    if (!_id) await adopt(await readLastGood(KEPT));
    if (!good()) {
      _triedAt = Date.now();
      const file = await fetchSongsFile(SONGS_HOST.wordsUrl, FETCH_MS);
      if (file && await adopt(file.raw)) keepLastGood(KEPT, file.raw);
    }
    return !!_id;
  })().catch(() => !!_id).finally(() => {
    _ask = null;
    _version++;
    for (const cb of _listeners) cb();
  });
  return _ask;
}

/** Which of a song's lines a place in it is in. @param {Sung} song @param {number} at */
const lineAt = (song, at) => { let n = 0; while (n + 1 < song.from.length && song.from[n + 1] <= at) n++; return n; };
/** Its lines from one to another, as they are written. @param {Sung} song @param {number} a @param {number} z */
const written = (song, a, z) => song.raw.split('\n').slice(a, z + 1).filter(Boolean).join(' / ');

/** The line, or the two next to each other, with every word typed, the last as far as it is typed; '' for none. @param {Sung} song @param {string[]} words */
function holding(song, words) {
  const says = (/** @type {string} */ t) => words.every((w, i) => t.indexOf(' ' + w + (i < words.length - 1 ? ' ' : '')) >= 0);
  if (!says(song.flat)) return '';
  const { from, flat } = song;
  for (const more of [0, 1]) for (let n = 0; n < from.length; n++) {
    const end = n + more + 1 < from.length ? from[n + more + 1] + 1 : flat.length;
    if (end - from[n] <= NEAR && says(flat.slice(from[n], end))) return written(song, n, n + more);
  }
  return '';
}

/**
 * The songs that sing what is typed, and the line as they have it: with its words in a row, or else, of three words or more, with all
 * of them in one line or two ("left ninety nine").
 * @param {string} line what lineOf gives for it @param {{ id: string }[]} fams of these songs @param {boolean} inARow @returns {Map<string, string>}
 */
function singing(line, fams, inARow) {
  /** @type {Map<string, string>} */
  const out = new Map();
  const words = line.trim().split(' ');
  for (const { id } of line && (inARow || words.length > 2) ? fams : []) {
    const song = _songs.get(id), at = song && inARow ? song.flat.indexOf(line) : -1;
    const said = !song ? '' : !inARow ? holding(song, words) : at >= 0 ? written(song, lineAt(song, at), lineAt(song, at + line.length - 1)) : '';
    if (said) out.set(id, said);
  }
  return out;
}

/** The store: its version moves when the lines are in, or an ask for them ended. */
export const SongLines = {
  /** @param {() => void} cb @returns {() => void} */
  subscribe(cb) { _listeners.add(cb); return () => { _listeners.delete(cb); }; },
  getVersion() { return _version; },
  get loaded() { return !!_id; },
  get loading() { return !!_ask; },
  load,
  singing,
};

/** Test seam: forget the lines. */
export function _resetSongLinesForTests() { _songs = new Map(); _id = ''; _triedAt = 0; _ask = null; _version++; _listeners.clear(); }
