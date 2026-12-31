// @ts-nocheck — free-var globals stubbed per test; only render-affecting props passed
/* BibleChapterView in the Septuagint (Corbin, 2026-12-27: "We also need the septuagint"). It has no New Testament, and some two
   hundred verses of the Old are not in the Greek it was made from. The page says so: a line for a run of verses, outside
   everything a finger can mark, copy or link; and a New Testament chapter is wholly the Bible he read before, named over it. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { LibraryNav } from '../components/LibraryNav.jsx';

let playing = null;
vi.mock('../../utils/audio-text-edition.js', async (importOriginal) => {
  const real = /** @type {any} */ (await importOriginal());
  return { ...real, recordingTranslationFor: () => playing };
});

import { BibleChapterView } from './BibleChapterView.jsx';

const g = globalThis, NAMES = ['ReactDOM', 'ScreenLayout', 'StickyChapterNav', 'HomeBtn', 'NavButtons', 'LibraryNav', 'useMarkAsRead', 'useModalRegistry', 'OT_BOOK_IDS', 'HighlightableText', 'bibleHlKey', 'LinkIcon', 'TRANSLATION_OPTIONS', 'BIBLE_LXX', 'BIBLE_KJV', 'StateStore'];
const verses = (...ns) => ns.map((n) => ({ n, text: 'nkjv ' + n }));
const chapter = (id, title, num, sections) => ({ id, title, chapters: [{ num, title: 'Ch', sections }] });
const JEREMIAH = chapter('jeremiah', 'Jeremiah', 33, [{ heading: 'First', verses: verses(12, 13, 14) }, { heading: 'Second', verses: verses(15, 16) }, { heading: 'Third', verses: verses(17, 18, 19) }]);
const JOHN = chapter('john', 'John', 3, [{ heading: 'First', verses: verses(16, 17) }]);
let before, priorScrollIntoView;

beforeEach(() => {
  before = NAMES.map((n) => Object.getOwnPropertyDescriptor(g, n));
  playing = null;
  Object.assign(g, {
    ReactDOM, LibraryNav, ScreenLayout: ({ children }) => <div>{children}</div>, StickyChapterNav: () => null, HomeBtn: () => null, NavButtons: () => null,
    useMarkAsRead: () => {}, useModalRegistry: () => {}, OT_BOOK_IDS: new Set(), LinkIcon: () => null,
    HighlightableText: ({ text, hlKey }) => <span data-hl-key={hlKey}>{text}</span>, bibleHlKey: (b, c, n) => `bible:${b}:${c}:${n}`,
    TRANSLATION_OPTIONS: [{ id: 'nkjv', label: 'NKJV', desc: 'x' }, { id: 'kjv', label: 'KJV', desc: 'x' }, { id: 'lxx', label: 'LXX', ot: true, desc: 'Septuagint — in English' }],
    BIBLE_LXX: { jeremiah: { 33: [{ n: 12, text: 'lxx 12' }, { n: 13, text: 'lxx 13' }, { n: 19, text: 'lxx 19', has: ['33:18'] }] } },
    BIBLE_KJV: { john: { 3: [{ n: 16, text: 'kjv 16' }, { n: 17, text: 'kjv 17' }] }, jeremiah: { 33: verses(12, 13, 14, 15, 16, 17, 18, 19).map((v) => ({ n: v.n, text: 'kjv ' + v.n })) } },
    StateStore: { get: () => ({ settings: { translation: 'lxx', bibleBefore: 'kjv' } }) },
  });
  priorScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  NAMES.forEach((n, i) => { if (before[i]) Object.defineProperty(g, n, before[i]); else delete g[n]; });
  if (priorScrollIntoView === undefined) delete Element.prototype.scrollIntoView; else Element.prototype.scrollIntoView = priorScrollIntoView;
});

const page = (book, more) => render(<BibleChapterView book={book} chapter={book.chapters[0]} translation="lxx" theme="dark" markAsReadEnabled={false} onNavigate={() => {}} {...more} />).container;
const lines = (c) => [...c.querySelectorAll('.verse')].map((v) => v.textContent.trim().replace(/\s+/g, ' '));
const over = (c) => (c.querySelector('.hero-audio-text') || {}).textContent;

describe('a verse the Septuagint has not', () => {
  it('is its number and why; a run is one line, across the headings that would stand over nothing', () => {
    const c = page(JEREMIAH, { showSectionHeadings: true });
    expect(lines(c)).toEqual(['12 lxx 12', '13 lxx 13', '14-17 Not in the Septuagint', '18 With verse 19', '19 lxx 19']);
    expect([...c.querySelectorAll('.section-heading')].map((h) => h.textContent)).toEqual(['First', 'Third']);
    expect(c.textContent).not.toContain('nkjv');
    expect(lines(page(JEREMIAH, { showSectionHeadings: false }))).toEqual(lines(c));
  });

  it('is nothing a finger can mark, copy or link, and a link to it finds the line', () => {
    const c = page(JEREMIAH);
    expect([...c.querySelectorAll('[data-hl-key]')].map((e) => e.dataset.hlKey.split(':')[3])).toEqual(['12', '13', '19']);
    for (const n of [14, 15, 16, 17]) expect(c.querySelector('#v-' + n).closest('.is-gap').textContent).toContain('14-17');
    expect(c.querySelectorAll('[id="v-15"]')).toHaveLength(1);
  });

  it('leaves the chapter as many verses as another edition has, by which its reading record is kept', () => {
    const kept = (c) => [...c.querySelectorAll('[data-hl-key],[data-read-seg]')].map((e) => +(e.dataset.readSeg || e.dataset.hlKey.split(':')[3]));
    expect(kept(page(JEREMIAH))).toEqual([12, 13, 14, 15, 16, 17, 18, 19]);
    expect(kept(page(JEREMIAH, { translation: 'nkjv' }))).toEqual([12, 13, 14, 15, 16, 17, 18, 19]);
  });

  it('while the file is on its way the page is the NKJV\u2019s and says nothing of a gap', () => {
    delete g.BIBLE_LXX;
    const c = page(JEREMIAH);
    expect(lines(c)[2]).toBe('14 nkjv 14');
    expect(c.querySelector('.is-gap')).toBeNull();
    expect(c.querySelector('.chapter-body').dataset.translation).toBe('nkjv');
  });

  it('beside a recording it is that Bible\u2019s words, wholly', () => {
    playing = 'kjv';
    const c = page(JEREMIAH);
    expect(lines(c)[2]).toBe('14 kjv 14');
    expect(over(c)).toBe('KJV text, to match the recording');
  });
});

describe('the New Testament for its reader', () => {
  it('is the Bible he read before, and one line says so', () => {
    const c = page(JOHN);
    expect(lines(c)).toEqual(['16 kjv 16', '17 kjv 17']);
    expect(over(c)).toBe('KJV text: the Septuagint has no New Testament');
    expect(c.querySelector('.chapter-body').dataset.translation).toBe('kjv');
    expect(over(page(JEREMIAH))).toBeUndefined();
  });

  it('names the Bible that is on the page: the NKJV until the other one has come', () => {
    delete g.BIBLE_KJV;
    const c = page(JOHN);
    expect(lines(c)[0]).toBe('16 nkjv 16');
    expect(over(c)).toBe('NKJV text: the Septuagint has no New Testament');
  });

  it('a recording of that Bible changes nothing; the line stays', () => {
    playing = 'kjv';
    expect(over(page(JOHN))).toBe('KJV text: the Septuagint has no New Testament');
  });

  it('no other edition has the line', () => {
    const c = page(JOHN, { translation: 'kjv' });
    expect([lines(c)[0], over(c)]).toEqual(['16 kjv 16', undefined]);
  });
});
