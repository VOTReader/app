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
const PUBLIC_KEY = /^(?:bible:[a-z0-9-]{2,40}:\d{1,3}:\d{1,3}|study:[a-z0-9-]{2,60}:[a-z0-9-]{1,16}|(?:letter|wtlb|blessed|holy-days):[A-Za-z0-9._-]{1,200}:\d{1,4})$/;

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
 *   &r=START-END  characters of the block's text, END those of the last block where they go on into others
 *   &e=KEY        that last block, on the same page
 *   &t=EDITION    a chapter of the Bible: the one they were picked in (none: the NKJV); in another the same
 *                 characters are other words
 * @typedef {{ start: number, end: number, endKey?: string, ed?: string }} SentWords
 */

/** The page a key stands on: the key without its block. @param {string} key */
const pageOf = (key) => key.replace(/:[^:]*$/, '');

/** The words, if they are some on the page of `key`; null else. Bounded: an address can say anything.
 * @param {string} key @param {any} words @returns {SentWords | null} */
function wordsOn(key, words) {
  const { start, end, endKey, ed } = words || {}, last = endKey == null || endKey === key ? null : publicPassageKey(endKey);
  const count = (/** @type {any} */ n) => Number.isInteger(n) && n >= 0 && n <= 999999;
  if (!count(start) || !count(end) || (last ? !end || pageOf(last) !== pageOf(key) : end <= start || (endKey != null && endKey !== key))) return null;
  return { start, end, ...(last && { endKey: last }), ...(key.startsWith('bible:') && { ed: ed && /^[a-z0-9-]{2,12}$/.test(ed) ? ed : 'nkjv' }) };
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
    + (w ? '&r=' + w.start + '-' + w.end + (w.endKey ? '&e=' + w.endKey : '') + (w.ed && w.ed !== 'nkjv' ? '&t=' + w.ed : '') : '');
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
  const at = new URLSearchParams(search), m = /^(\d{1,6})-(\d{1,6})$/.exec(at.get('r') || '');
  return m ? wordsOn(key, { start: Number(m[1]), end: Number(m[2]), endKey: at.get('e'), ed: at.get('t') }) : null;
}

