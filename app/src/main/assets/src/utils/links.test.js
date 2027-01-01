// @ts-nocheck
/* A link opens the page and the words it was made from, whoever wrote it and however. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_APP_URL, publicPassageKey, passageLinkFor, sharedPassageKey, sharedPassageWords, wordsNow, wordsPicked } from './passage-link.js';
import { letterHlKey, wtlbHlKey, entryHlBase } from './hl-keys.js';
import { verseBegins, versePieces } from './passage-verses.js';
import { askOfPage, keyBaseOf, namedPages, pageName, placeOfKeyIn } from './page-names.js';
import { navOfPlace, readingOrder } from './reading-order.js';
import { GARDEN_TOTAL } from './garden.js';
import '../search/search-tables.fixture.js';
import * as resolution from '../data/scripture-resolution.js';
import { buildDocs } from '../search/index-builder.js';
import { bookCategory } from './book-category.js';
import { contentDocToNavItem, navItemToEndpoint } from './nav-index.js';

describe('passage-link: which keys may travel', () => {
  it('accepts the canonical public keys (utils/hl-keys.js)', () => {
    for (const k of ['bible:john:3:16', 'bible:1-john:4:7', 'study:matthew-5:12', 'study:matthew-5:12-s0',
      'letter:the-wide-path:3', 'wtlb:charity:0', 'blessed:introduction:2', 'holy-days:passover:1']) {
      expect(publicPassageKey(k), k).toBe(k);
    }
  });

  it('a passage in the card of a prophecy keeps its place in the card', () => {
    for (const k of ['letter:more-than-a-man-ch2:2:ot:1', 'letter:more-than-a-man-ch5:24:nt:38', 'letter:more-than-a-man-ch2:2:intro:0', 'letter:more-than-a-man-ch2:2:vot:5']) {
      expect(publicPassageKey(k), k).toBe(k);
      expect(publicPassageKey(k + ':3-9'), k).toBe(k);
      const link = passageLinkFor(k) || '';
      expect(link).toBe(PUBLIC_APP_URL + k.split(':')[1] + '?p=' + k);
      expect(sharedPassageKey(link.slice(link.indexOf('?')))).toBe(k);
    }
    for (const k of ['letter:a:2:xx:1', 'letter:a:2:ot', 'letter:a:2:ot:12345', 'bible:john:3:16:ot:1']) expect((publicPassageKey(k) || '').includes('ot:') || (publicPassageKey(k) || '').includes('xx'), k).toBe(false);
  });

  it('refuses the reader’s own writing and anything malformed or hostile', () => {
    for (const k of ['journal:abc123:0', 'note:x', 'bible:john:x:1', 'bible:john:3', 'bible:JOHN:3:16', 'javascript:alert(1)',
      'letter:../../etc:1', 'letter:a b:1', 'bible:john:3:16\nhttps://evil', '', null, undefined, 42]) {
      expect(publicPassageKey(/** @type {any} */ (k)), String(k)).toBeNull();
    }
  });
});

describe('passage-link: the address', () => {
  it('points at the public site, whatever origin the app runs on', () => {
    expect(passageLinkFor('bible:john:3:16')).toBe(PUBLIC_APP_URL + 'john-3?p=bible:john:3:16');
    expect(PUBLIC_APP_URL).toBe('https://votreader.github.io/app/');
  });

  it('round-trips every public key through the address the app reads at boot', () => {
    for (const k of ['bible:john:3:16', 'study:matthew-5:12-s0', 'letter:the-wide-path:3', 'wtlb:charity:0']) {
      const link = /** @type {string} */ (passageLinkFor(k));
      expect(sharedPassageKey(new URL(link).search)).toBe(k);
    }
  });
});

describe('passage-link: the words picked in the passage', () => {
  const at = { start: 10, letters: 17, sums: ['a1b2'] }, W = PUBLIC_APP_URL + 'the-wide-path?p=letter:the-wide-path:3';
  it('carries them beside the key, so an older app still opens the block', () => {
    const link = passageLinkFor('letter:the-wide-path:3', at);
    expect(link).toBe(W + '&r=10-17-a1b2');
    expect(sharedPassageKey(new URL(link).search)).toBe('letter:the-wide-path:3');
    expect(sharedPassageWords(new URL(link).search)).toEqual(at);
    expect(passageLinkFor('letter:the-wide-path:3', { ...at, endKey: 'letter:the-wide-path:3' }), 'their last block is their first').toBe(link);
  });

  it('carries none that are no words, and reads none from an address made up by hand', () => {
    for (const r of [null, undefined, { ...at, letters: 0 }, { ...at, start: -1 }, { ...at, start: 0.5 }, { ...at, sums: [] }, { ...at, sums: ['a', 'b'] }]) {
      expect(passageLinkFor('letter:the-wide-path:3', r)).toBe(W);
    }
    for (const s of ['', '?p=letter:x:1', '?r=1-4-a', ...['1', '1-4', '-1-4-a', '0-0-a', '0-999999999-a', '1-2x-a', '1-4-', '1-4-a1b2c', '1-4-A', '1-4-%3C', '1-4-a-b', '1-4-a-b-c', '1-4-a&e=letter:x:4']
      .map((r) => '?p=letter:x:1&r=' + r)]) expect(sharedPassageWords(s), s).toBeNull();
  });

  it('carries the last block of words that go on into others, and only one of the same page', () => {
    const more = { start: 10, letters: 5, sums: ['a1b2', 'z'], endKey: 'letter:the-wide-path:5' };
    const link = passageLinkFor('letter:the-wide-path:3', more);
    expect(link).toBe(W + '&r=10-5-a1b2-z&e=letter:the-wide-path:5');
    expect(sharedPassageWords(new URL(link).search)).toEqual(more);
    for (const endKey of ['letter:another:5', 'journal:x:1', 'bible:john:3:4']) {
      expect(passageLinkFor('letter:the-wide-path:3', { ...more, endKey }), endKey).toBe(W);
      expect(sharedPassageWords('?p=letter:x:1&r=1-2-a-b&e=' + endKey), endKey).toBeNull();   // the words end where nobody can say
    }
  });

  it('a verse\'s words say which Bible they are of; the NKJV goes without saying', () => {
    const J = PUBLIC_APP_URL + 'john-3?p=bible:john:3:16&r=10-17-a1b2';
    expect(passageLinkFor('bible:john:3:16', { ...at, ed: 'bsb' })).toBe(J + '&t=bsb');
    expect(passageLinkFor('bible:john:3:16', { ...at, ed: 'nkjv' })).toBe(J);
    expect(sharedPassageWords(new URL(J + '&t=bsb').search)).toEqual({ ...at, ed: 'bsb' });
    expect(sharedPassageWords(new URL(J).search)).toEqual({ ...at, ed: 'nkjv' });
    expect(sharedPassageWords(new URL(J + '&t=%3Cb%3E').search)).toEqual({ ...at, ed: 'nkjv' });
    expect(passageLinkFor('letter:the-wide-path:3', { ...at, ed: 'bsb' }), 'a letter has one text').not.toContain('&t=');
  });
});

/* A link stays in a chat for years, and the letters are corrected now and then (the website's, every week). */
describe('passage-link: the same words in a text corrected since', () => {
  const WAS = 'For God so loved the world that He gave His only begotten Son';
  /** What is lit of a text by a link to `words`, made where they stood in WAS. */
  const now = (/** @type {string} */ text, /** @type {string} */ words = 'loved the world', start = WAS.indexOf(words)) => {
    const { sums, letters } = wordsPicked(start, [words]), found = wordsNow(text, sums[0], start, letters);
    return found && text.slice(...found);
  };

  it('what they add up to never changes: links that are out hold it', () => {
    expect(['loved the world', 'God so loved the world', 'בְּרֵאשִׁית', 'Ἐν ἀρχῇ', '40 days'].map((w) => wordsPicked(0, [w]))).toEqual([
      [13, 'vy8z'], [18, 'swiz'], [6, 'mmjl'], [6, 'mn02'], [6, 'y40f']].map(([letters, sum]) => ({ start: 0, letters, sums: [sum] })));
  });

  it('they stand where the link says, or where they went', () => {
    expect(now(WAS)).toBe('loved the world');
    expect(now('For God (the Father) so loved the world, that He gave')).toBe('loved the world,');
    expect(now('God so loved the world')).toBe('loved the world');
    expect(now('For God so “loved, the\n World” that He gave'), 'a comma, a mark, a space, a capital: the same words').toBe('“loved, the\n World”');
    const twice = 'So loved the world, so He loved the world', { sums, letters } = wordsPicked(0, ['loved the world']);
    expect([4, 22].map((start) => wordsNow(twice, sums[0], start, letters)?.[0]), 'of words said twice, those nearer to it').toEqual([3, 26]);
  });

  it('or nowhere: words that are others by now are not lit', () => {
    for (const text of ['For God so loved the word that He gave', 'For God', '']) expect(now(text), text).toBeNull();
  });
});

describe('to every page there is', () => {
  const HERE = dirname(fileURLToPath(import.meta.url));
  const DATA = resolve(HERE, '..', 'data');
  const SHARED_LINK_KT = resolve(HERE, '..', '..', '..', 'java', 'com', 'votreader', 'sacredui', 'SharedLink.kt');

  function globalsOf(file) {
    const ctx = {};
    runInNewContext(readFileSync(resolve(DATA, file), 'utf8'), ctx);
    return ctx;
  }

  /** Every `id` of a corpus global: an array of entries, or one entry (a preface). */
  function idsOf(value) {
    const items = Array.isArray(value) ? value : [value];
    return items.filter((it) => it && typeof it.id === 'string').map((it) => it.id);
  }

  // LetterView keys a block letter:<id>:<n>; WtlbEntryView keys it wtlb:<id>:<n>.
  const VOLUME_FILES = readdirSync(DATA).filter((f) => /^volume-[a-z]+\.js$/.test(f));
  const LETTER_FILES = [...VOLUME_FILES, 'letters-flock.js', 'letters-timothy.js', 'lords-rebuke.js'];
  const WTLB_FILES = ['wtlb-one.js', 'wtlb-two.js', 'the-blessed.js', 'answers.js'];

  function corpusKeys() {
    const keys = [];
    for (const f of LETTER_FILES) {
      for (const v of Object.values(globalsOf(f))) for (const id of idsOf(v)) keys.push(letterHlKey(id, 0));
    }
    for (const f of WTLB_FILES) {
      for (const v of Object.values(globalsOf(f))) for (const id of idsOf(v)) keys.push(wtlbHlKey(id, 0));
    }
    // A Holy Days entry is keyed the way its reader paints it (hl-keys.js).
    for (const e of globalsOf('holy-days.js').HOLY_DAYS) keys.push(entryHlBase('holy-days', e.id) + ':0');
    // The letter-format Bible Studies key their chapters through LetterView too.
    for (const s of globalsOf('bible-studies.js').BIBLE_STUDIES) {
      for (const c of s.chapters || []) keys.push(letterHlKey(c.id, 0));
    }
    return keys;
  }

  /** SharedLink.kt's PUBLIC_KEY (the installed app's reader of an incoming link), as a JS RegExp. */
  function sharedLinkKtRule() {
    const kt = readFileSync(SHARED_LINK_KT, 'utf8');
    const m = kt.match(/val PUBLIC_KEY = Regex\(([\s\S]*?)\)\s*\n/);
    if (!m) throw new Error('SharedLink.kt: PUBLIC_KEY not found');
    const literals = [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1].replace(/\\\\/g, '\\'));
    return new RegExp(literals.join(''));
  }

  describe('passage-link: every corpus passage may travel', () => {
    const keys = corpusKeys();
    const HOLY_DAYS_LONG = 'letter:i-shall-remove-my-hand-and-my-spirit-shall-be-withdrawn-and-that-purposed-from-the-beginning-shall-be-done-it-shall-be-accomplished-swiftly:0';

    it('a study’s part is told by its id: a link to one waits for the studies (use-shared-passage-link.js)', () => {
      const parts = globalsOf('bible-studies.js').BIBLE_STUDIES.flatMap((s) => idsOf(s.chapters || []));
      expect(parts.length).toBeGreaterThan(60);
      expect(parts.filter((id) => !/-ch\d+$/.test(id))).toEqual([]);
    });

    it('reads the whole corpus, the long ids included', () => {
      expect(VOLUME_FILES.length).toBe(7);
      expect(keys.length).toBeGreaterThan(800);
      expect(keys).toContain(HOLY_DAYS_LONG);
      expect(Math.max(...keys.map((k) => k.length))).toBeGreaterThan(120);
    });

    it('gives every block key of every collection a link (Share)', () => {
      expect(keys.filter((k) => publicPassageKey(k) !== k)).toEqual([]);
    });

    it('opens every such link again in the page (an incoming ?p=)', () => {
      const lost = keys.filter((k) => {
        const link = passageLinkFor(k);
        return !link || sharedPassageKey(new URL(link).search) !== k;
      });
      expect(lost).toEqual([]);
    });

    it('a link made while the three Introductions had one key opens the one that has its paragraph', () => {
      const at = (/** @type {string} */ file) => Object.values(globalsOf(file)).flat().find((/** @type {any} */ e) => e.id === 'introduction').paragraphs.length;
      const one = at('wtlb-one.js'), two = at('wtlb-two.js');
      expect(two).toBeGreaterThan(one);
      for (let n = 0; n < two; n++) expect(sharedPassageKey('?p=wtlb:introduction:' + n)).toBe((n < one ? 'wtlb:introduction:' : 'wtlb:wtlb2-introduction:') + n);
    });

    it('opens every such link in the installed app too (SharedLink.kt keeps the same rule)', () => {
      const kt = sharedLinkKtRule();
      expect(keys.filter((k) => !kt.test(k))).toEqual([]);
      // The two copies agree at the cap and past it.
      for (const k of ['letter:' + 'a'.repeat(200) + ':1', 'letter:' + 'a'.repeat(201) + ':1', 'journal:abc:0']) {
        expect(kt.test(k), k).toBe(publicPassageKey(k) === k);
      }
    });
  });
});

describe('to verses', () => {
  const JOHN15 = [
    { n: 4, text: 'Abide in Me, and I in you. As the branch cannot bear fruit of itself, unless it abides in the vine.' },
    { n: 5, text: '"I am the vine, you are the branches.' },
    { n: 6, text: 'If anyone does not abide in Me, he is cast out.' },
  ];

  describe('versePieces: a passage parted where its verses begin', () => {
    it('a pick by number, its verses a space apart', () => {
      expect(versePieces(JOHN15[0].text + ' ' + JOHN15[1].text, JOHN15)).toEqual([{ n: 4, text: JOHN15[0].text }, { n: 5, text: JOHN15[1].text }]);
    });
    it('a drag, its verses a line apart, begun and ended in mid-verse', () => {
      expect(versePieces('unless it abides in the vine.\n"I am the vine, you are the branches.\nIf anyone', JOHN15))
        .toEqual([{ n: null, text: 'unless it abides in the vine.' }, { n: 5, text: JOHN15[1].text }, { n: 6, text: 'If anyone' }]);
    });
    it('where its verses begin is kept with it: whatever Bible is read later, or none at hand', () => {
      const kjv = [{ n: 5, text: 'I am the vine, ye are the branches:' }, { n: 6, text: 'If a man abide not in me, he is cast forth.' }];
      const text = 'ye are the branches:\n' + kjv[1].text, begins = verseBegins(text, kjv);
      expect(begins).toEqual([[null, 0], [6, 17]]);
      expect(verseBegins(kjv[1].text, kjv)).toBeUndefined();   // one verse has no numbers
      for (const verses of [JOHN15, null]) expect(versePieces(text, verses, begins)).toEqual([{ n: null, text: 'ye are the branches:' }, { n: 6, text: kjv[1].text }]);
    });
  });
});

describe("a page's own name", () => {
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
    it('what is his own is not in it', () => {
      expect(pageName({ screen: 'journal-viewer', journalEntryId: 'mfx81k' })).toBe('journal');
      expect(pageName({ screen: 'journal-editor', journalEntryId: 'mfx81k' })).toBe('journal');
      expect(pageName({ screen: 'search', searchQuery: 'afraid' })).toBe('search');
      expect(pageName({ screen: 'plan-end', letterId: 'plan-end:r7:3' })).toBe('plans');
      expect(pageName({ screen: 'plan-garden', letterId: 'plan-garden:31' })).toBe('garden-31');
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
        'john-3-16': '?p=bible:john:3:16', 'john3:16': '?p=bible:john:3:16', 'John 3:16': '?p=bible:john:3:16', 'jude-3': '?p=bible:jude:1:3',
      };
      for (const [typed, asks] of Object.entries(WRITTEN)) expect(askOfPage(typed).search, typed).toBe(asks);
      expect(askOfPage('psalm-121', '7').search).toBe('?p=bible:psalms:121:7');
      expect(askOfPage('1-john')).toEqual({ nav: { screen: 'bible-idx', bookId: '1john' } });
      expect(askOfPage('song-of-solomon')).toEqual({ nav: { screen: 'bible-idx', bookId: 'songofsolomon' } });
      for (const none of ['psalm-151', 'jn-22', 'the-lords-prayer', 'wide-path-3']) expect(askOfPage(none), none).toBe(null);
    });
    it('a name no page has asks for nothing', () => {
      for (const typed of ['', 'no-such-page', 'john-22', 'garden-0', 'garden-' + (GARDEN_TOTAL + 1), 'constructor', '__proto__']) expect(askOfPage(typed)).toBe(null);
    });
  });

  describe('the place on the page', () => {
    it('is what the passage’s key ends in, and back', () => {
      expect(placeOfKeyIn('bible:john:3:16', 'bible:john:3')).toBe('16');
      expect(placeOfKeyIn('letter:more-than-a-man-ch2:2:ot:2', 'letter:more-than-a-man-ch2')).toBe('2-ot-2');
      expect(askOfPage('more-than-a-man-ch2', '2-ot-2').search).toBe('?p=letter:more-than-a-man-ch2:2:ot:2');
      expect(publicPassageKey('letter:more-than-a-man-ch2:2:ot:1')).toBe('letter:more-than-a-man-ch2:2:ot:1');
    });
  });
});

describe('found to link to', () => {
  const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const FILES = ['books', 'matthew', 'volume-one', 'volume-two', 'volume-three', 'volume-four', 'volume-five', 'volume-six', 'volume-seven', 'letters-timothy',
    'letters-flock', 'lords-rebuke', 'wtlb-one', 'wtlb-two', 'the-blessed', 'holy-days', 'answers', 'bible-studies'];
  const g = globalThis, had = {};
  /** @type {any[]} */ let docs = [];

  beforeAll(async () => {
    const corpus = {};
    for (const f of FILES) runInNewContext(readFileSync(join(DATA, f + '.js'), 'utf8') + ';' + (f === 'books' ? 'this.BOOKS = BOOKS;' : ''), corpus);
    for (const [k, v] of Object.entries({ ...corpus, ...resolution, bookCategory })) { had[k] = g[k]; g[k] = v; }
    await import('../search/search-data.js');
    docs = buildDocs({ translation: 'nkjv' });
  });
  afterAll(() => { for (const k of Object.keys(had)) if (had[k] === undefined) delete g[k]; else g[k] = had[k]; });

  describe('a search result as the place a link goes to', () => {
    it('every document of the index has its place, in its own collection', () => {
      expect(docs.length).toBeGreaterThan(30000);
      const wrong = docs.filter((d, i) => d.kind !== 'verse' || i % 10 === 0).filter((d) => {   // of the Bible's verses, one in ten
        const it = contentDocToNavItem(d), to = it && navItemToEndpoint(it);
        const col = resolution.COL_BY_SEARCH_ID.get(d.volumeId);
        return !to || (col && to.volKey !== col.volKey) || (d.kind === 'verse' && to.verse !== d.verseNum);
      }).map((d) => d.volumeId + ' ' + d.ref);
      expect(wrong).toEqual([]);
    });
  });
});
