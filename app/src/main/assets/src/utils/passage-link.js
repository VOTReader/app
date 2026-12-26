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
 * @param {unknown} key
 * @returns {string | null} the public address that opens this passage
 */
export function passageLinkFor(key) {
  const k = publicPassageKey(key);
  // Letters and chapters go by their bare name; ten names are both a letter's and a Word To Live By's, so the rest say which.
  return k ? PUBLIC_APP_URL + k.replace(/:[^:]*$/, '').replace(/^(bible|letter):/, '').replace(/:/g, '-').replace('matthew-plain', 'matthew') + '?p=' + k : null;   // PUBLIC_KEY holds nothing an address must escape, so "John 3:16" reads as itself in it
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

