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

   A page also has an address of its own, the block after the "?" (12-23):
     …/app/letter/the-wide-path?3    …/app/bible/john/3?16    …/app/bible/psalms/23
   A messenger draws its card from the file at that address and runs no
   script, so each page has a small file of its own there, written at the
   deploy (tools/link-pages.mjs): the page's name, where it is from, its
   opening words. The file sends a reader on to …/app/?p=<key>, which is what
   the app opens; ?p= links open for good.

   Copy and Share still give ?p= (passageLinkFor): a phone whose worker is
   from before 12-23 opens a page's own address online, but with no signal it
   answers it with its index.html one folder too deep, and the app never
   loads. Once the worker that knows these addresses has been out a while,
   passageLinkFor becomes pageLinkFor.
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
  const k = key.replace(/:\d+-\d+$/, '');
  return PUBLIC_KEY.test(k) ? k : null;
}

/**
 * @param {unknown} key
 * @returns {string | null} the public address that opens this passage
 */
export function passageLinkFor(key) {
  const k = publicPassageKey(key);
  return k ? PUBLIC_APP_URL + '?p=' + k : null;   // PUBLIC_KEY holds nothing an address must escape, so "John 3:16" reads as itself in it
}

/**
 * The page's own address for a passage: what tools/link-pages.mjs names its files by, and the link to be.
 * @param {unknown} key
 * @returns {string | null}
 */
export function pageLinkFor(key) {
  const m = /^((bible|study)?.*):(.*)$/.exec(publicPassageKey(key) || '');
  // A page's first block is the page itself: its address alone, as every other link to a page looks.
  return m && PUBLIC_APP_URL + m[1].replace(/:/g, '/') + (m[3] === (m[2] ? '1' : '0') ? '' : '?' + m[3]);
}

/**
 * What a page's address asks the app for: `letter/the-wide-path`, `?3` -> `?p=letter:the-wide-path:3`; '' for any other
 * address. A messenger may write "?3=" or add its own "&fbclid=..." after it; with no block it is the page's first.
 * Not in the bundles: the deploy's 404.html carries this very function, the service worker and SharedLink.kt their own
 * copy (passage-link.test.js holds them together).
 * @param {string} path  after /app/
 * @param {string} search
 * @returns {string}
 */
export function linkAsk(path, search) {
  const at = path.replace(/(\.html)?\/?$/, '');
  if (!/^(bible\/[a-z0-9-]+\/\d+|study\/[a-z0-9-]+|(letter|wtlb|blessed|holy-days)\/[\w.-]+)$/.test(at)) return '';
  const b = /^\?([a-z0-9-]{1,16})=?(&|$)/.exec(search);
  return '?p=' + at.replace(/\//g, ':') + ':' + (b ? b[1] : /^(bible|study)/.test(at) ? 1 : 0);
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

