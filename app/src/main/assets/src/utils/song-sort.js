// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   song-sort — what a song is: whose words it says, and how it sounds (bundle-d)
   ═══════════════════════════════════════════════════════════════════════
   The catalog's own fields say it (tools/song-sort works them out for every
   song, from its words and from the recording):
     w  'only'  every word is the Lord's, a Letter's or Scripture's, nothing added
        'part'  the maker's own song, quoting whole lines of a Letter or of Scripture
        'own'   the maker's own words
     k  whose the words are: 'letter', 'bible', or 'both'
     g, g2  what it sounds like, and what it sounds like next (GENRES); a reading with no music in it has neither
     pt 0 when it sings the whole of its text, [40, 25] when it sings 40 hundredths of it and begins a quarter of the way in
   What the published catalog does not say yet is filled in from
   song-sort-table.js, and a song neither knows is read from the older
   fields: its basis and the style tags of the folder it came from.
   ═══════════════════════════════════════════════════════════════════════ */

import { SORTED_FROM, SORTED_PARTS } from './song-sort-table.js';

/** The sounds a song can have, by key. The keys are the older style tags where there was one, so a queue or a page
 *  saved with one still opens. @type {Readonly<Record<string, string>>} */
export const GENRES = Object.freeze({
  worship: 'Worship', folk: 'Folk', country: 'Country', rock: 'Rock', metal: 'Metal', pop: 'Pop', 'hip-hop': 'Hip-hop',
  rnb: 'R&B and soul', dance: 'Electronic', ambient: 'Calm', cinematic: 'Cinematic', world: 'World', latin: 'Latin',
  reggae: 'Reggae', 'a-cappella': 'Voices only',
});

/** Is this a sound this build names? @param {unknown} key @returns {boolean} */
export const isGenre = (key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(GENRES, key);

/** An older tag that meant one of the sounds. @type {Record<string, string>} */
const TAGS = { blues: 'rnb', spanish: '', retro: '', spoken: '', instrumental: '' };
const WORDS = ['only', 'part', 'own'];
const KINDS = ['letter', 'bible', 'both'];

/* The table names a song by the first six figures of its id, written as four letters; two more say how much of its text it
   sings and where that begins, in 63rds. */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** @param {string} id */
function shortId(id) {
  const n = Number.parseInt(id.slice(0, 6), 16);
  return LETTERS[(n >> 18) & 63] + LETTERS[(n >> 12) & 63] + LETTERS[(n >> 6) & 63] + LETTERS[n & 63];
}
/** @param {string} id @param {[number, number]} pt @returns {string} */
export const shortPart = (id, pt) => shortId(id) + pt.map((x) => LETTERS[Math.round((x * 63) / 100)]).join('');
/** @type {Map<string, [number, number]> | null} */
let _parts = null;
/** @param {string} id @returns {[number, number] | null} */
function knownPart(id) {
  if (!_parts) {
    _parts = new Map();
    const at = (/** @type {number} */ i) => Math.round((LETTERS.indexOf(SORTED_PARTS[i]) * 100) / 63);
    for (let i = 0; i < SORTED_PARTS.length; i += 6) _parts.set(SORTED_PARTS.slice(i, i + 4), [at(i + 4), at(i + 5)]);
  }
  return _parts.get(shortId(id)) || null;
}

/**
 * A song's sorting, from its raw catalog row.
 * @param {any} raw @param {string[]} tags its style tags
 * @returns {{ w: string, k: string, g: string, g2: string, from: string, heard: boolean, pt: [number, number] | null }} '' for what
 *   nothing says; heard: the sound (or that there is none) came from the song itself, not from its old tags; pt: null for a song
 *   that sings all of its text, and for one nobody has measured
 */
export function songSort(raw, tags) {
  const id = String(raw.id);
  const w = WORDS.indexOf(raw.w) >= 0 ? raw.w : '';
  const k = w && KINDS.indexOf(raw.k) >= 0 ? raw.k : '';
  const pt = Array.isArray(raw.pt) ? raw.pt.slice(0, 2).map(Number) : raw.pt === undefined ? knownPart(id) : null;
  const all = { w, k, from: SORTED_FROM[id] || '', pt: pt && pt[0] > 0 && pt[0] < 100 && pt[1] >= 0 && pt[1] < 100 ? /** @type {[number, number]} */ (pt) : null };
  // Read aloud with no music at all: no sound to name, whatever its row or an old tag says.
  if (raw.dv === 'spoken') return { ...all, g: '', g2: '', heard: true };
  if (isGenre(raw.g)) return { ...all, g: raw.g, g2: isGenre(raw.g2) && raw.g2 !== raw.g ? raw.g2 : '', heard: true };
  const old = tags.map((t) => (isGenre(t) ? t : TAGS[t] || '')).filter(Boolean), g = old[0] || '';
  return { ...all, g, g2: old.find((x) => x !== g) || '', heard: false };
}

/** The style names a catalog puts in a version's name. */
const OLD_NAMES = ['pop', 'hip-hop', 'worship', 'cinematic', 'folk', 'rock', 'r&b', 'dance', 'world', 'country', 'reggae', 'a cappella', 'blues'];
/**
 * A version's name with the sound it has, where the catalog put the style of its folder: "Main version · Hip-hop · Taylor"
 * of a song that sounds like rock is "Main version · Rock · Taylor"; of one with no sound, "Main version · Taylor".
 * @param {string} name @param {string} g @param {string} g2 @returns {string}
 */
export function versionName(name, g, g2) {
  const parts = name.split(' · ');
  const old = (/** @type {string} */ p) => OLD_NAMES.indexOf(p.toLowerCase()) >= 0;
  const at = parts.findIndex(old);
  if (at < 0) return name;
  const sounds = [g, g2].filter(isGenre).map((k) => GENRES[k]);
  return parts.slice(0, at).concat(sounds, parts.slice(at).filter((p) => !old(p))).join(' · ');
}

const isWord = (/** @type {string} */ b) => b === 'letter-words' || b === 'bible-words';

/**
 * The song's two bases once its words have been proved: what it was sorted as gives way to what it says.
 * @param {string} w @param {string} k @param {string} bs @param {string} bs2 @param {number | null} vb the older share of its words found in a text
 * @returns {{ bs: string, bs2: string }}
 */
export function basesOf(w, k, bs, bs2, vb) {
  const word = k === 'bible' ? 'bible-words' : 'letter-words';
  const own = [bs, bs2].find((b) => b && b !== 'unsorted' && !isWord(b)) || 'inspired';
  if (w === 'only') return { bs: word, bs2: k === 'both' ? 'bible-words' : '' };
  if (w === 'part') return { bs: word, bs2: own };
  if (w === 'own' && (isWord(bs) || isWord(bs2))) return { bs: own, bs2: '' };
  // Nobody has proved it, and the older measure found a good part of its words nowhere: it makes no claim to be the Word only.
  if (!w && bs === 'letter-words' && !bs2 && vb !== null && vb < 0.8) return { bs, bs2: 'inspired' };
  return { bs, bs2 };
}
