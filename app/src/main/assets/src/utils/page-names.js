// @ts-check
/* page-names: every page's own address (Corbin 12-29: "all pages to have their own URL, short URL, like TVOT proper does, and also
   studies and where you're actually at on that study").

     …/app/the-wide-path#3               a letter, at a passage of it
     …/app/john-3#16                     a chapter, at a verse
     …/app/more-than-a-man-ch2#2-ot-2    a study, in the card of a prophecy
     …/app/settings  …/app/listen  …/app/matthew      the app's other pages

   One name without a "/": every file of the app is asked for beside index.html. A reading page has the name its links have
   (passage-link.js), so the file a messenger draws its card from is there already (tools/link-pages.mjs). After the "#" stands what
   the passage's key ends in (hl-keys.js), and nothing at the page's top.

   What is the reader's own is never in an address: a journal entry is "journal", a search "search", a plan's page "plans".

   Both ways go by one table, so a name opens the page that has it. Pure: hooks/use-page-address.js writes the address, the head of
   index.html and service-worker.js know a name by its letters alone. */

import { BIBLE_BOOKS } from '../data/canon-books.js';
import { COLLECTIONS, COL_BY_KEY } from '../data/scripture-resolution.js';
import { parseReference } from '../search/ref-parser.js';
import { GARDEN_TOTAL } from './garden.js';
import { entryHlBase, keyIdOf } from './hl-keys.js';
import { passageLinkFor, PUBLIC_APP_URL } from './passage-link.js';
import { MATTHEW_STUDY, placeOfNav, readingOrder } from './reading-order.js';
import { SONGS_SCREEN, decodeSongsRoute, encodeSongsRoute, songsKeyOf } from './songs-route.js';

/** The app's pages that are not for reading, each by its name. */
const SCREENS = {
  yours: 'library', journal: 'journal-home', notes: 'notes-index', highlights: 'highlights-index', bookmarks: 'bookmarks-index',
  links: 'links-index', progress: 'my-progress', history: 'history', plans: 'reading-plans',
  bible: 'scriptures-home', volumes: 'volumes-home', studies: 'studies-home', answers: 'answers-home', garden: 'garden-door',
  'answers-media': 'answers-media', 'answers-saved': 'answers-saved', 'scripture-web': 'scripture-web',
  listen: 'audio-library', 'listen-volumes': 'audio-library-volumes', 'listen-bible': 'audio-library-bible',
  'listen-studies': 'audio-library-studies', 'listen-saved': 'audio-library-saved', 'listen-offline': 'audio-library-offline', songs: SONGS_SCREEN,
  search: 'search', settings: 'settings', about: 'about', feedback: 'write',
};
/** A page inside another, by the name of the page it is in. @type {Record<string, string>} */
const WITHIN = { 'journal-viewer': 'journal', 'journal-editor': 'journal', 'scripture-genre': 'bible', 'plan-end': 'plans', 'matthew-idx': 'matthew-study-bible' };
/** Names two letters have already: the book's page and the study's have another. */
const TAKEN = /** @type {Record<string, string>} */ ({ revelation: 'book-of-revelation', 'grace-and-the-law': 'grace-and-the-law-study' });
/** The Bible's recordings (utils/audio-track.js). */
const BIBLE_AUDIO = ['bible-brm-kjv', 'bible-wop-nkjv', 'bible-web', 'bible-tsot-matthew', 'bible-john-film'];

/** @typedef {{ screen: string, bookId?: string, studyId?: string, letterId?: string, audioColKey?: string }} PageNav */

/** @type {Map<string, PageNav> | null} */
let _pages = null;
/** Every page that is not a reading page, by its name. @returns {Map<string, PageNav>} */
export function namedPages() {
  if (_pages) return _pages;
  const cols = COLLECTIONS.filter((c) => c.cardId);
  const studies = [...new Set(readingOrder().flatMap((p) => p.kind === 'study' && p.studyId !== MATTHEW_STUDY ? [p.studyId] : []))];
  /** @type {[string, PageNav][]} */
  const all = [
    ...Object.entries(SCREENS).map(([name, screen]) => /** @type {[string, PageNav]} */ ([name, { screen }])),
    ['matthew-study-bible', { screen: 'matthew-idx', bookId: 'matthew' }],
    ...BIBLE_BOOKS.map(([id]) => /** @type {[string, PageNav]} */ ([TAKEN[id] || id.replace('-plain', ''), { screen: 'bible-idx', bookId: id }])),
    ...cols.map((c) => /** @type {[string, PageNav]} */ ([c.cardId, { screen: c.indexScreen }])),
    ...studies.map((id) => /** @type {[string, PageNav]} */ ([TAKEN[id] || id, { screen: 'bible-study-index', studyId: id }])),
    ...[...Array(12).keys(), 'other'].map((n) => typeof n === 'number' ? String(n + 1) : n)
      .map((g) => /** @type {[string, PageNav]} */ (['answers-' + g, { screen: 'answers-group', letterId: g }])),
    ...[...cols.map((c) => c.volKey), ...BIBLE_AUDIO, ...studies.map((id) => 'study:' + id)]
      .map((key) => /** @type {[string, PageNav]} */ (['listen-' + key.replace(':', '-'), { screen: 'audio-library-collection', audioColKey: key }])),
  ];
  return (_pages = new Map(all));
}

/** What the key of every passage on a reading page begins with. @param {import('./reading-order.js').Place} place @returns {string} */
export function keyBaseOf(place) {
  if (place.kind === 'bible') return 'bible:' + place.bookId + ':' + place.chapter;
  if (place.kind === 'study') return place.studyId === MATTHEW_STUDY ? 'study:matthew-' + place.chapterId : 'letter:' + place.chapterId;
  if (place.kind !== 'letter') return '';
  if (place.col === 'holydays') return entryHlBase('holy-days', place.id);
  const col = COL_BY_KEY.get(place.col);
  return (col && col.kind === 'letter' ? 'letter:' : 'wtlb:') + keyIdOf(place.id, place.col);
}

/** The number a page's first passage has. @param {string} base */
const firstOf = (base) => (/^(bible|study):/.test(base) ? '1' : '0');
/** The name in a reading page's links. @param {string} base @returns {string} */
const nameOfBase = (base) => (passageLinkFor(base + ':' + firstOf(base)) || '').slice(PUBLIC_APP_URL.length).split('?')[0];

/** @type {Map<string, string> | null} */
let _bases = null;
/** Every reading page's key base by its name. */
const bases = () => _bases || (_bases = new Map(readingOrder().map(keyBaseOf).filter(Boolean).map((base) => [nameOfBase(base).toLowerCase(), base])));

/** @param {PageNav} nav */
const sameAs = (nav) => [nav.screen, nav.bookId || '', nav.studyId || '', nav.letterId || '', nav.audioColKey || ''].join('|');
/** @type {Map<string, string> | null} */
let _names = null;

/**
 * The name of the page the app's nav fields show: '' for Home, null for one that has none. A list of songs goes on with what its
 * Share link asks for.
 * @param {any} nav @returns {string | null}
 */
export function pageName(nav) {
  if (!nav || !nav.screen) return null;
  if (nav.screen === 'home') return '';
  const place = placeOfNav(nav), garden = place && place.kind === 'garden' ? place.page : (/^plan-garden:(\d+)$/.exec(nav.letterId || '') || [])[1];
  if (garden) return 'garden-' + garden;
  if (place && place.kind !== 'garden-door') return nameOfBase(keyBaseOf(place)) || null;
  if (nav.screen === SONGS_SCREEN) {
    const key = songsKeyOf(/** @type {any} */ (decodeSongsRoute(nav.audioColKey).pop()));
    return 'songs' + (key ? '?songs=' + encodeURIComponent(key).replace(/%3A/g, ':') : '');
  }
  if (WITHIN[nav.screen]) return WITHIN[nav.screen];
  _names = _names || new Map([...namedPages()].map(([name, page]) => [sameAs(page), name]));
  const own = { screen: nav.screen };   // of the fields a tab keeps from page to page, only the ones this page goes by
  const field = /** @type {Record<string, string>} */ ({ 'bible-idx': 'bookId', 'bible-study-index': 'studyId', 'answers-group': 'letterId', 'audio-library-collection': 'audioColKey' })[nav.screen];
  return _names.get(sameAs(field ? { ...own, [field]: String(nav[field] || '') } : own)) || null;
}

/** What may stand after the "#": a passage's number, and in a study's prophecy the card and the passage in it. */
const AT = /^\d{1,4}(-(intro|ot|nt|vot)-\d{1,4})?$/;

/** The part of a passage's key that its address has after the "#"; '' for a key of another page. @param {string} key @param {string} base */
export function placeOfKeyIn(key, base) {
  const at = key.startsWith(base + ':') ? key.slice(base.length + 1).replace(/:/g, '-') : '';
  return AT.test(at) ? at : '';
}

/** The key base of the reading page the nav fields show, '' elsewhere. @param {any} nav */
export function pageKeyBase(nav) { const place = placeOfNav(nav); return place ? keyBaseOf(place) : ''; }

/**
 * The page a book, a chapter or a verse has as people write one (psalm-121, 1-john-3, john-3-16, song-of-solomon-2), read as Search reads it:
 * its name and the verse. @param {string} own @returns {[string, string]} ['', '']: it names none
 */
function asWritten(own) {
  /** @type {any} */ let r = null;
  try { r = parseReference(own.replace(/-/g, ' '), { corpus: 'scriptures' }); } catch (_e) { /* no tables: no such page */ }
  if (!r || (r.kind !== 'ref-bible' && r.kind !== 'ref-book')) return ['', ''];
  const bookId = r.bookId === 'matthew' ? 'matthew-plain' : r.bookId;
  return [r.chapter ? nameOfBase('bible:' + bookId + ':' + r.chapter) : pageName({ screen: 'bible-idx', bookId }) || '', String(r.verseStart || '')];
}

/**
 * What an address asks for: `search`, the ask of a link to that passage (a page's top has `page` beside it: no words of it were
 * picked), or `nav`, one of the app's other pages. Null: no page has this name. Typed by hand, or as the Letters' own website writes
 * it (The_Wide_Path), it is the same name.
 * @param {string} name @param {string} [at] what stands after the "#" @returns {{ search: string, nav?: undefined } | { nav: PageNav, search?: undefined } | null}
 */
export function askOfPage(name, at = '') {
  const own = String(name || '').toLowerCase().replace(/_/g, '-').replace(/[’'",]|\.html$/g, '');
  const nav = namedPages().get(own);
  if (nav) return { nav };
  if (/^(home|index)$/.test(own)) return { nav: { screen: 'home' } };   // whose own address is the app's, with no name
  const garden = /^garden-(\d{1,3})$/.exec(own);
  if (garden) return +garden[1] >= 1 && +garden[1] <= GARDEN_TOTAL ? { search: '?garden=' + +garden[1] } : null;
  const base = bases().get(own);
  if (base) return { search: '?p=' + base + ':' + (AT.test(at) ? at.replace(/-/g, ':') : firstOf(base) + '&page=' + own) };
  const [page, verse] = asWritten(own);
  if (page && page !== own) return askOfPage(page, at || verse);
  const [, kind, one] = /^(song|plan)-([a-z0-9-]+)$/.exec(own) || [];   // the names of their links (song-link.js, plan-link.js)
  if (kind === 'song') return { nav: { screen: SONGS_SCREEN, audioColKey: encodeSongsRoute([{ k: 'hub' }, { k: 'song', v: one }]) } };
  return kind ? { search: '?plan=' + one + (/^\d{1,4}$/.test(at) ? ':' + at : '') } : null;
}
