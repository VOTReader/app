/* ===================================================================
   passage-link — a passage as a link that opens there (A8, 2026-09-22)
   ===================================================================
   Pure, no state. Imported by SelectionToolbar (bundle-d: Share adds the
   link under the quote) and by hooks/use-shared-passage-link.js (bundle-b:
   the app opens one at boot); a copy in each bundle is harmless.

   A link carries ONE public corpus key, the canonical hlKey of
   utils/hl-keys.js: bible:<book>:<ch>:<v>, study:<chapter>:<block>, or
   letter|wtlb|blessed|holy-days:<id>:<block>. Never journal (the reader's
   own writing), never a note, a highlight, playback or backup data.
   The address is the public site, because the APK's own origin is not
   reachable from someone else's phone.

   Before the "?" stands the page's name (12-23): …/app/the-wide-path?p=letter:the-wide-path:3, …/app/john-3?p=…
   A messenger draws its card from the file at the address and runs no
   script, and until then every link was one address, so every card said
   "VOTReader". The deploy writes a small file for each name
   (tools/link-pages.mjs): the page's title, where it is from, its opening
   words. It sends a reader on to …/app/?p=<key>. The app itself reads ?p=
   alone, so links without a name open for good. The name has no "/" in it:
   a phone whose worker is from before 12-23, with no signal, answers the
   address with its index.html, and one folder deeper the app never loaded.
   =================================================================== */

export const PUBLIC_APP_URL = 'https://votreader.github.io/app/';

// An entry id is a title slug, and the longest run to 149 characters (Volume
// Seven; the Holy Days "I Shall Remove My Hand..." letter is 139). The cap only
// bounds a hostile ?p=; passage-link.corpus.test.js holds every corpus id under
// it, and holds the APK's copy of this rule (SharedLink.kt) to the same ids.
// A prophecy's cards (YAHUSHUA More Than a Man) hold their passages one step deeper: letter:<id>:<prophecy>:<card>:<passage>.
const PUBLIC_KEY = /^(?:bible:[a-z0-9-]{2,40}:\d{1,3}:\d{1,3}|study:[a-z0-9-]{2,60}:[a-z0-9-]{1,16}|(?:letter|wtlb|blessed|holy-days):[A-Za-z0-9._-]{1,200}:\d{1,4}(?::(?:intro|ot|nt|vot):\d{1,4})?)$/;

/**
 * The key a link may carry, or null. A trailing character range
 * (":<start>-<end>", a selection inside the block) is dropped.
 * @param {unknown} key
 * @returns {string | null}
 */
export function publicPassageKey(key) {
  if (typeof key !== 'string') return null;
  // Matthew in the Bible is "matthew-plain"; a link somebody wrote by hand says "matthew", as John's says "john".
  // The Introductions of Words To Live By had one key until 12-25, and the fourth paragraph and on are only Part Two's (index.html's head knows it too).
  const k = key.replace(/:\d+-\d+$/, '').replace(/^bible:matthew:/, 'bible:matthew-plain:').replace(/^wtlb:(introduction:[3-7])$/, 'wtlb:wtlb2-$1');
  return PUBLIC_KEY.test(k) ? k : null;
}

/**
 * The words picked (Corbin 12-29, "so the shared to person gets the app and the highlighted portion"), beside the key and
 * never in it, so that an older app opens at their first block all the same:
 *   &r=START-LETTERS-SUM  characters of the block's text before them, how many letters they have, and what those add up to.
 *                         Words that go on into other blocks have a sum for the first and one for the last (-SUM-SUM),
 *                         and LETTERS are the last one's
 *   &e=KEY                that last block, on the same page
 *   &t=EDITION            a chapter of the Bible: the one they were picked in (none: the NKJV); in another the same place
 *                         has other words
 * @typedef {{ start: number, letters: number, sums: string[], endKey?: string, ed?: string }} SentWords
 */

/**
 * The letters and figures of a text: where each stands in it, and what any run of them adds up to, four characters at most.
 * Links that are out in the world hold these sums: the arithmetic stays as it is.
 * @param {string} text @returns {{ at: number[], sumOf: (from: number, to: number) => string }}
 */
function lettersIn(text) {
  const at = [], sum = [0], power = [1];
  for (let i = 0; i < text.length; i++) if (/[\p{L}\p{N}]/u.test(text[i])) {
    const n = at.push(i) - 1;
    sum.push((Math.imul(sum[n], 16777619) + text[i].toLowerCase().charCodeAt(0)) | 0);
    power.push(Math.imul(power[n], 16777619));
  }
  return { at, sumOf: (from, to) => (((sum[to] - Math.imul(sum[from], power[to - from])) >>> 0) % 36 ** 4).toString(36) };
}

/** Words for a link. @param {number} start  characters before them in their first block @param {string[]} words  in that block and,
 *  where they go on into others, in the last @param {{ endKey?: string, ed?: string }} [more] @returns {SentWords} */
export function wordsPicked(start, words, more) {
  const all = words.map(lettersIn);
  return { start, letters: all[all.length - 1].at.length, sums: all.map(({ at, sumOf }) => sumOf(0, at.length)), ...more };
}

/** Marks that belong to the word after them, and to the one before. */
const OPENS = /[\p{Ps}\p{Pi}"']/u, CLOSES = /[\p{M}\p{Pe}\p{Pf}\p{Po}]/u;
/**
 * Where a link's words stand in their block today: the letters are corrected now and then, and a link is opened for years.
 * It goes by their letters, so that a comma or a space put in since counts for nothing: at the place it names, else at the
 * nearest one where they add up to its sum, else nowhere: none are lit rather than wrong ones.
 * @param {string} text  the block's @param {string} sum
 * @param {number | null} start  characters before them; null: from its first word on
 * @param {number | null} letters  how many they have; null: to its last
 * @returns {[number, number] | null}
 */
export function wordsNow(text, sum, start, letters) {
  const { at, sumOf } = lettersIn(text), all = at.length, named = start == null ? 0 : at.filter((i) => i < start).length;
  for (let by = 0; by <= (start == null ? 0 : all); by++) for (const a of by ? [named + by, named - by] : [named]) {
    const b = letters == null ? all : a + letters;
    if (a < 0 || b <= a || b > all || sumOf(a, b) !== sum) continue;
    let from = at[a], to = at[b - 1] + 1;
    while (OPENS.test(text[from - 1] || '')) from--;
    while (CLOSES.test(text[to] || '')) to++;
    return [from, to];
  }
  return null;
}

/** The page a key stands on: the key without its passage. @param {string} key */
const pageOf = (key) => key.split(':').slice(0, key.startsWith('bible:') ? 3 : 2).join(':');

/** The words, if they are some on the page of `key`; null else. Bounded: an address can say anything.
 * @param {string} key @param {any} words @returns {SentWords | null} */
function wordsOn(key, words) {
  const { start, letters, sums, endKey, ed } = words || {}, last = endKey == null || endKey === key ? null : publicPassageKey(endKey);
  const count = (/** @type {any} */ n) => Number.isInteger(n) && n >= 0 && n <= 999999;
  if (!count(start) || !count(letters) || !letters || (endKey != null && endKey !== key && (!last || pageOf(last) !== pageOf(key))) || sums.length !== (last ? 2 : 1)) return null;
  return { start, letters, sums, ...(last && { endKey: last }), ...(key.startsWith('bible:') && { ed: ed && /^[a-z0-9-]{2,12}$/.test(ed) ? ed : 'nkjv' }) };
}

/**
 * @param {unknown} key
 * @param {SentWords | null} [words]  the words picked in it
 * @returns {string | null} the public address that opens this passage
 */
export function passageLinkFor(key, words) {
  const k = publicPassageKey(key), w = k && wordsOn(k, words);
  if (!k) return null;
  // Letters and chapters go by their bare name; ten names are both a letter's and a Word To Live By's, so the rest say which.
  const name = pageOf(k).replace(/^(bible|letter):/, '').replace(/:/g, '-').replace('matthew-plain', 'matthew');
  return PUBLIC_APP_URL + name + '?p=' + k   // PUBLIC_KEY holds nothing an address must escape, so "John 3:16" reads as itself in it
    + (w ? '&r=' + [w.start, w.letters, ...w.sums].join('-') + (w.endKey ? '&e=' + w.endKey : '') + (w.ed && w.ed !== 'nkjv' ? '&t=' + w.ed : '') : '');
}

/**
 * The public key an address names (`?p=`), or null.
 * @param {string} search  location.search
 * @returns {string | null}
 */
export function sharedPassageKey(search) {
  let p = null;
  try { p = new URLSearchParams(search || '').get('p'); } catch (_e) { return null; }
  return publicPassageKey(p);
}

/**
 * The words an address names beside its key, or null.
 * @param {string} search  location.search
 * @returns {SentWords | null}
 */
export function sharedPassageWords(search) {
  const key = sharedPassageKey(search);
  if (!key) return null;
  const at = new URLSearchParams(search), m = /^(\d{1,6})-(\d{1,6})((?:-[0-9a-z]{1,4}){1,2})$/.exec(at.get('r') || '');
  return m ? wordsOn(key, { start: Number(m[1]), letters: Number(m[2]), sums: m[3].split('-').slice(1), endKey: at.get('e'), ed: at.get('t') }) : null;
}

