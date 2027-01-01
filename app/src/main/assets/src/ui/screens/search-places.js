/* ═══════════════════════════════════════════════════════════════════════
   search-places — the app's own pages, by the names a reader types for them (2026-12-23)
   ═══════════════════════════════════════════════════════════════════════
   "volume 3", "bookmarks" and "settings" name a page, not words in a text. The box offers it while it is typed
   (search/suggest.js) and the page offers it over the results once it is typed whole. `go` is the screen it opens:
   screen-routes' _openFromSearch opens it and brings Back to the results.
   ═══════════════════════════════════════════════════════════════════════ */

import { COLLECTIONS } from '../../data/scripture-resolution.js';

/** @typedef {{ label: string, names: string, go: string, page?: string, side?: string }} Place  (names: the others it goes by; page: the page of Settings it is; side: the texts it holds, if one side's) */

const NUMBER = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'];
/** What a collection is called besides its label. @type {Record<string, string>} */
const ALSO = {
  rebuke: 'rebuke,lords rebuke', wtlb1: 'wtlb', wtlb2: 'wtlb', blessed: 'blessed', flock: 'little flock,lords little flock',
  timothy: 'timothy letters,letters of timothy', holydays: 'holy days',
};

/** @type {Place[]} */
const PAGES = [
  { label: 'Bookmarks', names: 'my bookmarks,saved places', go: 'bookmarks-index' },
  { label: 'Notes', names: 'my notes,notebooks', go: 'notes-index' },
  { label: 'Highlights', names: 'my highlights', go: 'highlights-index' },
  { label: 'Journal', names: 'my journal', go: 'journal-home' },
  { label: 'Links', names: 'my links', go: 'links-index' },
  { label: 'History', names: 'reading history,recently read', go: 'history' },
  { label: 'Progress', names: 'my progress,reading progress,streak', go: 'my-progress' },
  { label: 'Reading plans', names: 'plans,bible plan,daily reading', go: 'reading-plans' },
  { label: 'Settings', names: 'preferences,options', go: 'settings' },
  { label: 'Appearance', names: 'text size,font size,font,line spacing,dark mode,light mode,theme', go: 'settings', page: 'appearance' },
  { label: 'Your data', names: 'backup,back up,restore,storage,new phone', go: 'settings', page: 'data' },
  { label: 'Listen', names: 'audio,audio bible,recordings', go: 'audio-library' },
  { label: 'Downloads', names: 'offline', go: 'audio-library-offline' },
  { label: 'Songs of The Volumes of Truth', names: 'songs,music,hymns,songs of the letters', go: 'audio-library-songs' },
  { label: 'The Bible', names: 'bible,scriptures', go: 'scriptures-home', side: 'scriptures' },
  { label: 'The Volumes of Truth', names: 'volumes,volumes of truth,letters', go: 'volumes-home', side: 'volumes' },
  { label: 'Answers', names: 'answers only god can give', go: 'answers-home', side: 'volumes' },
  { label: 'Studies', names: 'bible studies', go: 'studies-home', side: 'volumes' },
  { label: 'Matthew Study Bible', names: 'study bible,matthew study,study edition,scriptures of truth,the scriptures of truth,tsot', go: 'matthew-idx' },
  { label: 'The Scripture Web', names: 'scripture web', go: 'scripture-web' },
  { label: 'The Garden', names: 'garden,a return to the garden', go: 'garden' },
  { label: 'About', names: 'about votreader,about this app', go: 'about' },
  { label: 'Send feedback', names: 'feedback,contact,report a problem,report a mistake', go: 'write' },
];

const volumeNames = (/** @type {string} */ k) => { const n = NUMBER.indexOf(k) + 1; return n ? ['volume ' + n, 'vol ' + n, 'vol ' + k, 'v' + n].join(',') : ALSO[k] || ''; };

/** Every place, the collections first ("volume 3" is Volume Three). @type {Place[]} */
export const SEARCH_PLACES = COLLECTIONS.filter((c) => c.indexScreen && c.volKey !== 'answers').map((c) => /** @type {Place} */ ({
  label: c.label, names: volumeNames(c.volKey), go: /** @type {string} */ (c.indexScreen), side: 'volumes',
})).concat(PAGES);

const plain = (/** @type {string} */ s) => String(s || '').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The place a search names whole, or null. @param {string} query @param {Place[]} [places] */
export function placeNamed(query, places = SEARCH_PLACES) {
  const q = plain(query);
  return (q && places.find((p) => [p.label, ...p.names.split(',')].some((n) => plain(n) === q))) || null;
}
