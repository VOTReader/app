/* ═══════════════════════════════════════════════════════════════════════
   search-places — the app's own pages, by the names a reader types for them (2026-12-23)
   ═══════════════════════════════════════════════════════════════════════
   "volume 3", "bookmarks" and "settings" name a page, not words in a text. The box offers it while it is typed
   (search/suggest.js) and the page offers it over the results once it is typed whole. `also` holds the names that count
   only then: "translation" begins like "transfigured", and who types "tra" looks for a text. `go` is the screen it
   opens, or the player: screen-routes' _openFromSearch opens it and brings Back to the results.
   ═══════════════════════════════════════════════════════════════════════ */

import { COLLECTIONS } from '../../data/scripture-resolution.js';
import { translationName, translationOptions, translationShortName } from '../../data/translations.js';
import { IN_PLAYER } from '../components/player-open.js';

/**
 * names: the others it goes by, none: it is not offered while it is typed; also: those known only when typed whole;
 * asked: whether what was typed asks for it in other words; page: the page of Settings it is; where: the line under its
 * name; side: the texts it holds, if one side's.
 * @typedef {{ label: string, names: string, also?: string, asked?: (q: string) => boolean, go: string, page?: string, where?: string, side?: string }} Place
 */

const NUMBER = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'];
/** What a collection is called besides its label. @type {Record<string, string>} */
const ALSO = {
  rebuke: 'rebuke,lords rebuke', wtlb1: 'wtlb', wtlb2: 'wtlb', blessed: 'blessed', flock: 'little flock,lords little flock',
  timothy: 'timothy letters,letters of timothy', holydays: 'holy days',
};

const plain = (/** @type {string} */ s) => String(s || '').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** One and many are one name: "reading plan", "reading plans". @param {string} s */
const one = (s) => plain(s).replace(/s$/, '');
/** @param {string[]} names @param {string} q */
const called = (names, q) => names.some((n) => one(n) === one(q));

/** "Where should I start reading", "how do I begin", "what to read first", of the texts that `of` names. @param {string} of */
const beginning = (of) => {
  const asks = new RegExp('^(?:(?:where|how|what|which book)(?: do| should| can| to)?(?: i| we| you)? (?:start|begin|read)|(?:start|begin)(?= reading))(?: reading| to read)?(?: first)?' + of + '$');
  return (/** @type {string} */ q) => asks.test(q);
};
/** A Bible by its letters or its name, without the year; "web" and "net" are words of a text. @param {string} q */
const isBible = (q) => !/^(?:web|net)$/.test(q)
  && translationOptions().some((/** @type {any} */ o) => called([o.label, translationName(o.id).replace(/ (?:\d{4}|Classic).*$/, ''), translationShortName(o.id)], q));

/** @type {Place[]} */
const PAGES = [
  { label: 'Bookmarks', names: 'my bookmarks,saved places', also: 'favorites,favourites,my favorites,read later', go: 'bookmarks-index' },
  { label: 'Notes', names: 'my notes,notebooks', go: 'notes-index' },
  { label: 'Highlights', names: 'my highlights', go: 'highlights-index' },
  { label: 'Journal', names: 'my journal', also: 'diary,my diary', go: 'journal-home' },
  { label: 'Links', names: 'my links', go: 'links-index' },
  { label: 'History', names: 'reading history,recently read', go: 'history' },
  { label: 'Progress', names: 'my progress,reading progress,streak', also: 'statistics,stats', go: 'my-progress' },
  { label: 'Reading plans', names: 'plans,bible plan,daily reading', asked: beginning('(?: (?:in |with )?the (?:bible|scriptures))?'), go: 'reading-plans',
    also: 'bible in a year,bible in one year,one year bible,read the bible in a year,read the bible in one year,devotional,daily devotional' },
  { label: 'Settings', names: 'preferences,options', go: 'settings' },
  { label: 'Appearance', names: 'text size,font size,font,line spacing,dark mode,light mode,theme', also: 'night mode,bigger text,larger text,large print', go: 'settings', page: 'appearance' },
  { label: 'Bible translation', names: '', also: 'translation,change translation,bible version,version,king james bible,niv,esv,nlt,nasb', asked: isBible, go: 'settings', page: 'reading' },
  { label: 'Reading', names: '', also: 'verse numbers,section headings,chapter titles,verses in paragraphs,paragraphs,restored names,keep screen on,full screen', go: 'settings', page: 'reading' },
  { label: 'Auto-scroll', names: '', also: 'autoscroll,auto scrolling', go: 'settings', page: 'autoscroll' },
  { label: 'Listening', names: '', also: 'speed,playback speed,audio speed,bible voice,letter voice', go: 'settings', page: 'listening' },
  { label: 'Search, tabs and history', names: '', also: 'tabs,search history,clear history,delete history', go: 'settings', page: 'features' },
  { label: 'Sharing', names: '', also: 'share links', go: 'settings', page: 'share' },
  { label: 'Your data', names: 'backup,back up,restore,storage,new phone', also: 'export,import,sync,move to a new phone,delete my data,delete all my data', go: 'settings', page: 'data' },
  { label: 'Help', names: '', go: 'settings', page: 'help',
    also: 'tour,tutorial,show me around,getting started,how to use this app,how does this app work,what you can do,install,install the app,install app,install votreader,add to home screen' },
  { label: 'Listen', names: 'audio,audio bible,recordings', also: 'audiobook,audio book', go: 'audio-library' },
  { label: 'Sleep timer', names: '', where: IN_PLAYER, go: 'player' },
  { label: 'Up next', names: '', also: 'queue,playlist,play queue', where: IN_PLAYER, go: 'player' },
  { label: 'Downloads', names: 'offline', go: 'audio-library-offline' },
  { label: 'Songs of The Volumes of Truth', names: 'songs,music,hymns,songs of the letters', go: 'audio-library-songs' },
  { label: 'The Bible', names: 'bible,scriptures', go: 'scriptures-home', side: 'scriptures' },
  { label: 'The Volumes of Truth', names: 'volumes,volumes of truth,letters', asked: beginning(' (?:in |with )?the (?:volumes(?: of truth)?|letters)'), go: 'volumes-home', side: 'volumes' },
  { label: 'Answers', names: 'answers only god can give', also: 'topics,questions,questions and answers', go: 'answers-home', side: 'volumes' },
  { label: 'Studies', names: 'bible studies', go: 'studies-home', side: 'volumes' },
  { label: 'Matthew Study Bible', names: 'study bible,matthew study,study edition,scriptures of truth,the scriptures of truth,tsot', go: 'matthew-idx' },
  { label: 'The Scripture Web', names: 'scripture web', also: 'cross references', go: 'scripture-web' },
  { label: 'The Garden', names: 'garden,a return to the garden', go: 'garden' },
  { label: 'About', names: 'about votreader,about this app', also: "what's new,updates,check for updates,app version,credits,privacy,privacy policy", go: 'about' },
  { label: 'Send feedback', names: 'feedback,contact,report a problem,report a mistake', also: 'report a bug', go: 'write' },
];

const volumeNames = (/** @type {string} */ k) => { const n = NUMBER.indexOf(k) + 1; return n ? ['volume ' + n, 'vol ' + n, 'vol ' + k, 'v' + n].join(',') : ALSO[k] || ''; };

/** Every place, the collections first ("volume 3" is Volume Three). @type {Place[]} */
export const SEARCH_PLACES = COLLECTIONS.filter((c) => c.indexScreen && c.volKey !== 'answers').map((c) => /** @type {Place} */ ({
  label: c.label, names: volumeNames(c.volKey), go: /** @type {string} */ (c.indexScreen), side: 'volumes',
})).concat(PAGES);

/** The place a search names whole, or null. @param {string} query @param {Place[]} [places] */
export function placeNamed(query, places = SEARCH_PLACES) {
  const q = plain(query);
  return (one(q) && places.find((p) => called([p.label, ...p.names.split(','), ...(p.also || '').split(',')], q) || !!(p.asked && p.asked(q)))) || null;
}
