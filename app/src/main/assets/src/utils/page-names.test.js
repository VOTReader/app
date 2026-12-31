// @ts-nocheck -- reads the site's own files through node's fs
/* Every page has a name of its own, and the name opens that page (utils/page-names.js). */
import { describe, it, expect } from 'vitest';
import { readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { askOfPage, keyBaseOf, namedPages, pageKeyBase, pageName, placeOfKeyIn } from './page-names.js';
import { navOfPlace, readingOrder, placeOfNav } from './reading-order.js';
import { publicPassageKey } from './passage-link.js';
import { decodeSongsRoute, encodeSongsRoute } from './songs-route.js';
import { GARDEN_TOTAL } from './garden.js';
import '../search/search-tables.fixture.js';

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const reading = readingOrder().filter((p) => p.kind !== 'garden-door');
/** A tab as it comes to a page: fields of pages before it still in it. */
const tab = (/** @type {any} */ nav) => ({ bookId: 'john', chapterNum: 3, letterId: 'the-wide-path', studyId: 'purity', studyChapterId: 'purity-ch1', audioColKey: 'one', gardenPage: 7, ...nav });

describe('a page and its name', () => {
  it('every reading page: its name asks for that page, at its top and at a passage', () => {
    expect(reading.length).toBeGreaterThan(2000);
    for (const place of reading) {
      const name = pageName(tab(navOfPlace(place))), base = keyBaseOf(place);
      expect(name, JSON.stringify(place)).toMatch(/^[\w.-]+$/);
      const top = askOfPage(name), at = askOfPage(name, '12');
      expect(new URLSearchParams(top.search).get('p').replace(/:\d+$/, '')).toBe(base);
      expect(new URLSearchParams(top.search).get('page')).toBe(name.toLowerCase());
      expect(at.search).toBe('?p=' + base + ':12');
      expect(publicPassageKey(base + ':12')).toBe(base + ':12');
    }
  });
  it('one name is one text: only a letter the Holy Days gather shares its own', () => {
    const by = new Map();
    for (const place of reading) by.set(pageName(navOfPlace(place)), (by.get(pageName(navOfPlace(place))) || []).concat(place.col || place.kind));
    for (const [name, on] of by) if (on.length > 1) expect(on, name).toContain('holydays');
  });
  it('every other page: its name opens it, and no reading page has that name', () => {
    const names = new Set(reading.map((p) => pageName(navOfPlace(p)).toLowerCase()));
    expect(namedPages().size).toBeGreaterThan(150);
    for (const [name, nav] of namedPages()) {
      expect(name).toMatch(/^[a-z0-9-]+$/);
      expect(names.has(name), name).toBe(false);
      expect(askOfPage(name)).toEqual({ nav });
      expect(pageName(tab(nav)), name).toBe(name);
    }
  });
  it('no name is a file or a folder of the site', () => {
    const own = readdirSync(SITE).map((f) => f.replace(/\.html$/, ''));
    expect(own).toEqual(expect.arrayContaining(['privacy', 'offline', 'install', 'dist']));
    for (const name of [...namedPages().keys(), 'garden-1', ...reading.map((p) => pageName(navOfPlace(p)))]) expect(own.includes(name), name).toBe(false);
  });
});

describe('the names readers see', () => {
  const NAMES = [
    [{ screen: 'home' }, ''], [{ screen: 'bible-ch', bookId: 'john', chapterNum: 3 }, 'john-3'], [{ screen: 'bible-ch', bookId: 'matthew-plain', chapterNum: 5 }, 'matthew-5'],
    [{ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 5 }, 'study-matthew-5'], [{ screen: 'bible-idx', bookId: 'matthew-plain' }, 'matthew'],
    [{ screen: 'bible-study-chapter', studyId: 'purity', studyChapterId: 'purity-ch1' }, 'purity-ch1'], [{ screen: 'bible-study-index', studyId: 'purity' }, 'purity'],
    [{ screen: 'vot-one-index' }, 'volume-one'], [{ screen: 'bible-idx', bookId: 'revelation' }, 'book-of-revelation'], [{ screen: 'vot-flock-letter', letterId: 'revelation' }, 'revelation'],
    [{ screen: 'bible-study-index', studyId: 'grace-and-the-law' }, 'grace-and-the-law-study'], [{ screen: 'garden-door' }, 'garden'], [{ screen: 'garden-view', gardenPage: 12 }, 'garden-12'],
    [{ screen: 'library' }, 'yours'], [{ screen: 'settings' }, 'settings'], [{ screen: 'write' }, 'feedback'], [{ screen: 'scripture-genre', genreId: 'gospels' }, 'bible'],
    [{ screen: 'answers-group', letterId: '3' }, 'answers-3'], [{ screen: 'audio-library-collection', audioColKey: 'study:purity' }, 'listen-study-purity'],
  ];
  it.each(NAMES)('%j is %s', (nav, name) => { expect(pageName(nav)).toBe(name); });
  it('what is his own is not in it', () => {
    expect(pageName({ screen: 'journal-viewer', journalEntryId: 'mfx81k' })).toBe('journal');
    expect(pageName({ screen: 'journal-editor', journalEntryId: 'mfx81k' })).toBe('journal');
    expect(pageName({ screen: 'search', searchQuery: 'afraid' })).toBe('search');
    expect(pageName({ screen: 'plan-end', letterId: 'plan-end:r7:3' })).toBe('plans');
    expect(pageName({ screen: 'plan-garden', letterId: 'plan-garden:31' })).toBe('garden-31');
  });
  it('a list of songs goes by what its Share link asks for; his own lists do not', () => {
    const at = (/** @type {any[]} */ ...frames) => pageName({ screen: 'audio-library-songs', audioColKey: encodeSongsRoute([{ k: 'hub' }, ...frames]) });
    expect(at()).toBe('songs');
    expect(at({ k: 'list', v: 'set:words' })).toBe('songs?songs=words');
    expect(at({ k: 'list', v: 'col:two', sp: 'about' })).toBe('songs?songs=col:two:about');
    expect(at({ k: 'list', v: 'set:maker:A & B' })).toBe('songs?songs=maker:A%20%26%20B');
    expect(at({ k: 'list', v: 'liked' })).toBe('songs');
    expect(at({ k: 'list', v: 'set:words', by: 'Someone' })).toBe('songs');
    expect(at({ k: 'find', q: 'afraid' })).toBe('songs');
  });
  it('a screen without a name has none', () => {
    expect(pageName({ screen: 'no-such-screen' })).toBe(null);
    expect(pageName({ screen: 'bible-study-index', studyId: 'gone' })).toBe(null);
    expect(pageName(null)).toBe(null);
  });
});

describe('a name somebody types', () => {
  it('as the Letters’ website writes it, or in capitals, it is the same page', () => {
    for (const typed of ['The_Wide_Path', 'the-wide-path', 'The-Wide-Path', 'the_wide_path.html']) expect(askOfPage(typed).search).toBe('?p=letter:the-wide-path:0&page=the-wide-path');
    expect(askOfPage('John_3', '16').search).toBe('?p=bible:john:3:16');
    expect(askOfPage('SETTINGS')).toEqual({ nav: { screen: 'settings' } });
    expect(askOfPage('home')).toEqual({ nav: { screen: 'home' } });
  });
  it('a chapter, a verse or a book as people write one', () => {
    const WRITTEN = {
      'psalm-121': '?p=bible:psalms:121:1&page=psalms-121', Psalm_121: '?p=bible:psalms:121:1&page=psalms-121', '1-john-3': '?p=bible:1john:3:1&page=1john-3', 'i-samuel-3': '?p=bible:1samuel:3:1&page=1samuel-3',
      'rev-21': '?p=bible:revelation:21:1&page=revelation-21', 'matt-5': '?p=bible:matthew-plain:5:1&page=matthew-5', 'song-of-solomon-2': '?p=bible:songofsolomon:2:1&page=songofsolomon-2',
      'john-3-16': '?p=bible:john:3:16', 'jude-3': '?p=bible:jude:1:3',
    };
    for (const [typed, asks] of Object.entries(WRITTEN)) expect(askOfPage(typed).search, typed).toBe(asks);
    expect(askOfPage('psalm-121', '7').search).toBe('?p=bible:psalms:121:7');
    expect(askOfPage('1-john')).toEqual({ nav: { screen: 'bible-idx', bookId: '1john' } });
    expect(askOfPage('song-of-solomon')).toEqual({ nav: { screen: 'bible-idx', bookId: 'songofsolomon' } });
    for (const none of ['psalm-151', 'jn-22', 'the-lords-prayer', 'wide-path-3']) expect(askOfPage(none), none).toBe(null);
  });
  it('a song and a plan by the names of their links', () => {
    expect(decodeSongsRoute(askOfPage('song-the-wide-path').nav.audioColKey)).toEqual([{ k: 'hub' }, { k: 'song', v: 'the-wide-path' }]);
    expect(askOfPage('plan-psalms').search).toBe('?plan=psalms');
    expect(askOfPage('plan-psalms', '60').search).toBe('?plan=psalms:60');
  });
  it('a name no page has asks for nothing', () => {
    for (const typed of ['', 'no-such-page', 'john-22', 'garden-0', 'garden-' + (GARDEN_TOTAL + 1), 'constructor', '__proto__']) expect(askOfPage(typed)).toBe(null);
  });
  it('what stands after the "#" and names no passage opens the page at its top', () => {
    for (const at of ['', 'x', '12345', '3-', '2-xx-1', '-1']) expect(askOfPage('john-3', at).search).toBe('?p=bible:john:3:1&page=john-3');
  });
});

describe('the place on the page', () => {
  it('is what the passage’s key ends in, and back', () => {
    expect(placeOfKeyIn('bible:john:3:16', 'bible:john:3')).toBe('16');
    expect(placeOfKeyIn('letter:more-than-a-man-ch2:2:ot:2', 'letter:more-than-a-man-ch2')).toBe('2-ot-2');
    expect(askOfPage('more-than-a-man-ch2', '2-ot-2').search).toBe('?p=letter:more-than-a-man-ch2:2:ot:2');
    expect(publicPassageKey('letter:more-than-a-man-ch2:2:ot:1')).toBe('letter:more-than-a-man-ch2:2:ot:1');
  });
  it('a key of another page, or of a note beside a verse, names none', () => {
    expect(placeOfKeyIn('bible:john:31:6', 'bible:john:3')).toBe('');
    expect(placeOfKeyIn('study:matthew-5:12-s0', 'study:matthew-5')).toBe('');
    expect(placeOfKeyIn('study:matthew-5:panel-s0', 'study:matthew-5')).toBe('');
  });
  it('the page’s keys begin with its base', () => {
    expect(pageKeyBase({ screen: 'wtlb-two-entry', letterId: 'introduction' })).toBe('wtlb:wtlb2-introduction');
    expect(pageKeyBase({ screen: 'settings' })).toBe('');
    expect(placeOfNav({ screen: 'settings' })).toBe(null);
  });
});
