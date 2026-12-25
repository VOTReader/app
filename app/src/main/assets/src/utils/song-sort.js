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
   A catalog published before it had them is filled in from song-sort-table.js,
   and a song neither knows is read from the older fields: its basis and the
   style tags of the folder it came from.
   ═══════════════════════════════════════════════════════════════════════ */

import { SORTED_FROM, SORTED_GENRES, SORTED_WORDS } from './song-sort-table.js';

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

/* The table names a song by the first six figures of its id, written as four letters. */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** @param {string} id @returns {string} */
export function shortId(id) {
  const n = Number.parseInt(id.slice(0, 6), 16);
  return LETTERS[(n >> 18) & 63] + LETTERS[(n >> 12) & 63] + LETTERS[(n >> 6) & 63] + LETTERS[n & 63];
}
/** @param {Readonly<Record<string, string>>} table label -> short ids, end to end @returns {Map<string, string>} short id -> label */
function read(table) {
  const out = new Map();
  for (const label of Object.keys(table)) for (let i = 0; i < table[label].length; i += 4) out.set(table[label].slice(i, i + 4), label);
  return out;
}
/** @type {{ words: Map<string, string>, genres: Map<string, string> } | null} */
let _table = null;
const table = () => (_table || (_table = { words: read(SORTED_WORDS), genres: read(SORTED_GENRES) }));

/**
 * A song's sorting, from its raw catalog row.
 * @param {any} raw @param {string[]} tags its style tags
 * @returns {{ w: string, k: string, g: string, g2: string, from: string, heard: boolean }} '' for what nothing says; heard: the
 *   sound (or that there is none) came from the song itself, not from its old tags
 */
export function songSort(raw, tags) {
  const id = String(raw.id);
  const known = shortId(id);
  let w = WORDS.indexOf(raw.w) >= 0 ? raw.w : '';
  let k = w && KINDS.indexOf(raw.k) >= 0 ? raw.k : '';
  if (!w) { const t = (table().words.get(known) || '').split(':'); w = t[0]; k = t[1] || ''; }
  // Read aloud with no music at all: no sound to name, whatever its row, the table or an old tag says.
  if (raw.dv === 'spoken') return { w, k, g: '', g2: '', from: SORTED_FROM[id] || '', heard: true };
  let g = isGenre(raw.g) ? raw.g : '';
  let g2 = g && isGenre(raw.g2) && raw.g2 !== g ? raw.g2 : '';
  if (!g) { const t = (table().genres.get(known) || '').split(':'); g = t[0]; g2 = t[1] || ''; }
  const heard = !!g;
  if (!g) {
    const all = tags.map((t) => (isGenre(t) ? t : TAGS[t] || '')).filter(Boolean);
    g = all[0] || '';
    g2 = all.find((x) => x !== g) || '';
  }
  return { w, k, g, g2, from: SORTED_FROM[id] || '', heard };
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
