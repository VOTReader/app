// @ts-nocheck: reads the edition files and index.html with node:fs
/* Compare editions (n166): a note card's reference in every other edition on this device.
   Editions in memory read where they are, editions on the device read from their file (never put
   on window), editions not downloaded are named and never fetched. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { editionVerse, tellShown } from '../data/translations.js';
import { editionBookId } from '../data/scripture-resolution.js';
import { passageCopy } from './passage-copy.js';
import { bibleReady, compareParts, compareText, compareEditions, readCompare, parseEditionFile, _resetCompareForTests } from './edition-compare.js';
import { OfflineEditions, editionUrl } from './offline-editions.js';
import { EditionCompare } from '../ui/components/EditionCompare.jsx';
import { booksOf } from '../../../../../../tools/translation-books.js';
import { translationLines, wholeBibles } from '../../../../../../tools/translation-lines.js';

const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OPTIONS = [
  { id: 'nkjv', label: 'NKJV', desc: 'New King James Version — default' },
  { id: 'rnkjv', label: 'NKJV-R', desc: 'NKJV Restored Name — x', base: 'nkjv' },
  { id: 'web', label: 'WEB', desc: 'World English Bible — x' },
  { id: 'hnv', label: 'HNV', desc: 'Hebrew Names Version — x' },
  { id: 'kjv', label: 'KJV', desc: 'King James Version 1769 — x' },
  { id: 'rkjv', label: 'KJV-R', desc: 'KJV Restored Name — x', base: 'kjv' },
];
const BOOKS_STUB = {
  daniel: { id: 'daniel', title: 'Daniel', chapters: [{ num: 7, sections: [{ verses: [{ n: 13, text: 'NKJV 7:13' }, { n: 14, text: 'NKJV 7:14' }] }] }] },
  romans: { id: 'romans', title: 'Romans', chapters: [{ num: 16, sections: [{ verses: [{ n: 25, text: 'NKJV 16:25' }] }] }] },
  // As on the page: 'matthew' is the study's Matthew, the NKJV's is 'matthew-plain'.
  matthew: { id: 'matthew', title: 'Matthew', votEdition: true, chapters: [{ num: 19, sections: [{ verses: [{ n: 14, text: 'VOT Matthew 19:14' }] }] }] },
  'matthew-plain': { id: 'matthew-plain', title: 'Matthew', chapters: [{ num: 19, sections: [{ verses: [{ n: 14, text: 'NKJV Matthew 19:14' }] }] }] },
};
const FILES = {
  web: 'var BIBLE_WEB = {"daniel":{"7":[{"n":13,"text":"WEB 7:13"},{"n":14,"text":"WEB 7:14"}]},"matthew-plain":{"19":[{"n":14,"text":"WEB Matthew 19:14"}]}};',
  kjv: 'var BIBLE_KJV = {"daniel":{"7":[{"n":13,"text":"KJV 7:13"},{"n":14,"text":"KJV 7:14"}]}};',
  hnv: 'var BIBLE_HNV = {"daniel":{"7":[{"n":13,"text":"HNV 7:13"}]}};',
  rkjv: '/* overlay */\nvar BIBLE_RKJV = {\n"mark":{"1":[{"n":1,"text":"RKJV Mark 1:1"}]}\n};\n',
  rnkjv: '/* overlay */\nvar BIBLE_RNKJV = {\n"mark":{"1":[{"n":1,"text":"RNKJV Mark 1:1"}]}\n};\n',
};

const SHIPPED = { ...FILES };
let swDescriptor;
let fetched;
beforeEach(() => {
  swDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
  fetched = [];
  Object.assign(FILES, SHIPPED);
  OfflineEditions._reset();
  _resetCompareForTests();
  vi.stubGlobal('TRANSLATION_OPTIONS', OPTIONS);
  window.__ALL_BOOKS = BOOKS_STUB;
  window.BIBLE_KJV = { daniel: { 7: [{ n: 13, text: 'KJV 7:13' }, { n: 14, text: 'KJV 7:14' }] } };
  // On the device: web, kjv, rkjv, rnkjv (kjv is in memory too, hnv was never downloaded).
  const held = new Set(['web', 'kjv', 'rkjv', 'rnkjv'].map(editionUrl));
  vi.stubGlobal('caches', { match: vi.fn(async (url) => (held.has(url) ? {} : undefined)) });
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    fetched.push(url);
    const code = /bible-([a-z]+)\.js$/.exec(url)[1];
    return { ok: true, text: async () => FILES[code] };
  }));
  Object.defineProperty(navigator, 'serviceWorker', { value: { controller: {} }, configurable: true });
});
afterEach(() => {
  cleanup();
  tellShown();
  vi.unstubAllGlobals();
  if (swDescriptor) Object.defineProperty(navigator, 'serviceWorker', swDescriptor);
  else delete navigator.serviceWorker;
  delete window.__ALL_BOOKS;
  delete window.BIBLE_KJV;
  delete window.BIBLE_WEB;
  delete window.BIBLE_HNV;
  OfflineEditions._reset();
  _resetCompareForTests();
});

describe('editionVerse', () => {
  it('reads the edition, never the NKJV, for a verse it lacks', () => {
    expect(editionVerse('daniel', 7, 13, 'kjv')).toBe('KJV 7:13');
    expect(editionVerse('daniel', 7, 99, 'kjv')).toBeNull();
    expect(editionVerse('daniel', 7, 13, 'web')).toBeNull(); // not loaded, none lent
  });

  it('follows the versification alias, a blank verse counting as a miss', () => {
    const web = { romans: { 14: [{ n: 24, text: 'WEB doxology' }], 16: [{ n: 25, text: '' }] } };
    expect(editionVerse('romans', 16, 25, 'web', { web })).toBe('WEB doxology');
  });

  it('an overlay reads its base where it is silent; the NKJV overlay reads the NKJV verse', () => {
    const rkjv = { mark: { 1: [{ n: 1, text: 'RKJV' }] } };
    expect(editionVerse('mark', 1, 1, 'rkjv', { rkjv })).toBe('RKJV');
    expect(editionVerse('daniel', 7, 13, 'rkjv', { rkjv })).toBe('KJV 7:13');
    expect(editionVerse('daniel', 7, 13, 'rnkjv', { rnkjv: {} }, 'NKJV 7:13')).toBe('NKJV 7:13');
  });
});

describe('compareParts', () => {
  it('splits a compound cite into verse parts and leaves out what it cannot place', () => {
    expect(compareParts('Daniel 7:13-14; Romans 16:25')).toEqual([
      { label: 'Daniel 7:13-14', bookId: 'daniel', chapter: 7, from: 13, to: 14 },
      { label: 'Romans 16:25', bookId: 'romans', chapter: 16, from: 25, to: 25 },
    ]);
    expect(compareParts('Daniel 7:2-27'), 'a long passage whole, as the note above has it').toMatchObject([{ from: 2, to: 27 }]);
    expect(compareParts('Daniel 7')).toEqual([]);
    expect(compareParts('Hezekiah 1:1')).toEqual([]);
  });
});

describe('the Septuagint among them', () => {
  const lxx = { daniel: { 7: [{ n: 13, text: 'LXX 7:13' }] } };
  beforeEach(() => { vi.stubGlobal('TRANSLATION_OPTIONS', [...OPTIONS, { id: 'lxx', label: 'LXX', ot: true, desc: 'Septuagint — in English' }]); });

  it('says which verses it has not, a run once, and never another\u2019s words', () => {
    expect(compareText(compareParts('Daniel 7:13-16'), 'lxx', { lxx })[0].verses).toEqual([
      { n: 13, text: 'LXX 7:13' }, { n: 14, text: null, gap: { from: 14, to: 16, words: 'Not in the Septuagint' } }]);
  });

  it('has no row beside the New Testament alone, and one where a part of the cite is of the Old', () => {
    vi.stubGlobal('BIBLE_LXX', lxx);
    const rows = (cite) => compareEditions(false, compareParts(cite)).shown;
    expect(rows('Romans 16:25')).not.toContain('lxx');
    expect(rows('Daniel 7:13')).toContain('lxx');
    expect(rows('Romans 16:25; Daniel 7:13')).toContain('lxx');
  });

  it('on the page: the words it has, then its line, with the numbers it stands for', async () => {
    vi.stubGlobal('BIBLE_LXX', lxx);
    render(<EditionCompare cite="Daniel 7:13-14" />);
    await waitFor(() => expect(document.querySelector('[data-ed="lxx"] .sc-compare-text').textContent).toBe('13LXX 7:13 14Not in the Septuagint'));
    cleanup();
    render(<EditionCompare cite="Daniel 7:14" />);
    await waitFor(() => expect(document.querySelector('[data-ed="lxx"] .sc-compare-text').textContent).toBe('Not in the Septuagint'));
  });
});

describe('EditionCompare', () => {
  it('shows each edition on the device under its name, then the one not here by its whole name, fetching only device files', async () => {
    render(<EditionCompare cite="Daniel 7:13" />);
    await waitFor(() => expect(screen.getByText('WEB 7:13')).toBeTruthy());
    await waitFor(() => expect(document.querySelector('[data-ed="kjv"]').textContent).toContain('KJV-R')); // over the KJV, and silent here
    expect(screen.getAllByText('KJV 7:13')).toHaveLength(1);
    expect(screen.getByText('NKJV 7:13')).toBeTruthy(); // NKJV-R, silent here, reads the NKJV
    expect(document.querySelector('.sc-compare-note').textContent).toBe('Tap a translation to read it here.');
    expect(document.querySelector('.sc-compare-get').textContent).toBe('HNVHebrew Names Version');
    const labels = [...document.querySelectorAll('.sc-compare-ed')].map((n) => n.firstChild.textContent);
    expect(labels).toEqual(['NKJV-R', 'WEB', 'KJV, KJV-R', 'HNV']);
    expect(fetched.map((u) => /bible-([a-z]+)\.js$/.exec(u)[1]).sort()).toEqual(['rkjv', 'rnkjv', 'web']);
    expect(window.BIBLE_WEB).toBeUndefined(); // read and let go, never put on window
  });

  it('a tap brings the missing one, and its words stand where its name did', async () => {
    const match = caches.match;
    let kept = false;
    vi.stubGlobal('caches', { match: vi.fn(async (url) => (kept && url === editionUrl('hnv') ? {} : match(url))) });
    const get = fetch;
    vi.stubGlobal('fetch', vi.fn(async (url) => { if (url === editionUrl('hnv')) kept = true; return get(url); }));
    render(<EditionCompare cite="Daniel 7:13" />);
    await waitFor(() => expect(screen.getByText('WEB 7:13')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Hebrew Names Version/ }));
    await waitFor(() => expect(screen.getByText('HNV 7:13')).toBeTruthy());
    expect(screen.getByText('WEB 7:13')).toBeTruthy();
    expect(document.querySelector('.sc-compare-note')).toBeNull();
    expect([...document.querySelectorAll('.sc-compare-ed')].map((n) => n.firstChild.textContent)).toEqual(['NKJV-R', 'WEB', 'KJV, KJV-R', 'HNV']);
  });

  it('a voice and a keyboard stand on the words that came, or on the name again when they did not', async () => {
    const get = fetch;
    let down = true;
    vi.stubGlobal('fetch', vi.fn(async (url) => { if (down && url === editionUrl('hnv')) throw new TypeError('offline'); return get(url); }));
    render(<EditionCompare cite="Daniel 7:13" />);
    const row = () => screen.getByRole('button', { name: /Hebrew Names Version/ });
    await waitFor(() => expect(row()).toBeTruthy());
    row().focus();
    fireEvent.click(row());
    await waitFor(() => expect(document.activeElement).toBe(row()));
    down = false;
    fireEvent.click(row());
    await waitFor(() => expect(screen.getByText('HNV 7:13')).toBeTruthy());
    expect(document.activeElement).toBe(screen.getByText('HNV 7:13').closest('.sc-compare-row'));
  });

  it('a reader who went on elsewhere meanwhile is left there', async () => {
    render(<><button type="button">elsewhere</button><EditionCompare cite="Daniel 7:13" /></>);
    await waitFor(() => expect(screen.getByRole('button', { name: /Hebrew Names Version/ })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Hebrew Names Version/ }));
    screen.getByRole('button', { name: 'elsewhere' }).focus();
    await waitFor(() => expect(screen.getByText('HNV 7:13')).toBeTruthy());
    expect(document.activeElement.textContent).toBe('elsewhere');
  });

  it('one that cannot be fetched keeps its name, says so, and is brought by the next tap', async () => {
    const get = fetch;
    let down = true;
    vi.stubGlobal('fetch', vi.fn(async (url) => { if (down && url === editionUrl('hnv')) throw new TypeError('offline'); return get(url); }));
    render(<EditionCompare cite="Daniel 7:13" />);
    const row = () => screen.getByRole('button', { name: /Hebrew Names Version/ });
    await waitFor(() => expect(row()).toBeTruthy());
    fireEvent.click(row());
    await waitFor(() => expect(row().textContent).toContain('Couldn’t open it. Check your connection'));
    down = false;
    fireEvent.click(row());
    await waitFor(() => expect(screen.getByText('HNV 7:13')).toBeTruthy());
  });

  it('where the browser keeps nothing, each edition can still be read by a tap, and nothing offers to download them all', async () => {
    Object.defineProperty(navigator, 'serviceWorker', { value: { controller: null }, configurable: true });
    render(<EditionCompare cite="Daniel 7:13" />);
    await waitFor(() => expect(screen.getByRole('button', { name: /World English Bible/ })).toBeTruthy());
    expect(fetched).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Download/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /World English Bible/ }));
    await waitFor(() => expect(screen.getByText('WEB 7:13')).toBeTruthy());
  });

  it("reads Matthew from each edition's plain Matthew, not the study book id (Corbin 10-24: every edition 'Not in this translation' on Matthew 19:14)", async () => {
    render(<EditionCompare cite="Matthew 19:14" />);
    await waitFor(() => expect(screen.getByText('WEB Matthew 19:14')).toBeTruthy());
    expect(screen.getByText('NKJV Matthew 19:14')).toBeTruthy(); // NKJV-R, silent here, reads the NKJV
  });

  it('numbers the verses of a range', async () => {
    render(<EditionCompare cite="Daniel 7:13-14" />);
    const webRow = () => [...document.querySelectorAll('.sc-compare-text')].find((p) => p.textContent.includes('WEB 7:14'));
    await waitFor(() => expect(webRow()).toBeTruthy());
    expect([...webRow().querySelectorAll('sup')].map((s) => s.textContent)).toEqual(['13', '14']);
    expect(webRow().textContent).toBe('13WEB 7:13 14WEB 7:14');
  });

  it('says at its number which verse of a range a translation leaves out', async () => {
    FILES.web = FILES.web.replace(',{"n":14,"text":"WEB 7:14"}', '');
    render(<EditionCompare cite="Daniel 7:13-14" />);
    await waitFor(() => expect(document.querySelector('[data-ed="web"] .sc-compare-text')?.textContent).toBe('13WEB 7:13 14Not in this translation'));
  });

  it('a row copied is the words that translation has: "Not in this translation" and its number are the app’s', async () => {
    FILES.web = FILES.web.replace('{"n":13,"text":"WEB 7:13"},', '').replace(']},"matthew', ',{"n":15,"text":"WEB 7:15"}]},"matthew');
    render(<EditionCompare cite="Daniel 7:13-15" />);
    const row = () => document.querySelector('[data-ed="web"] .sc-compare-text');
    await waitFor(() => expect(row()?.textContent).toBe('13Not in this translation 14WEB 7:14 15WEB 7:15'));
    const all = document.createRange();
    all.selectNodeContents(row());
    expect(passageCopy(all).body).toBe('14 WEB 7:14 15 WEB 7:15');
  });
});

describe('bibleReady', () => {
  it('is true while the NKJV Bible is on the page', () => {
    expect(bibleReady()).toBe(true);
  });

  it('reads the BOOKS global when __ALL_BOOKS is absent, and is false with neither', () => {
    delete window.__ALL_BOOKS;
    vi.stubGlobal('BOOKS', BOOKS_STUB);
    expect(bibleReady()).toBe(true);
    vi.unstubAllGlobals();
    expect(bibleReady()).toBe(false);
  });

  it('is false while App has only hung up its shelf: empty, or with the study\'s Matthew alone', () => {
    window.__ALL_BOOKS = {};
    expect(bibleReady()).toBe(false);
    window.__ALL_BOOKS = { matthew: BOOKS_STUB.matthew };
    expect(bibleReady()).toBe(false);
  });

  it('Compare pressed before the Bible has landed waits for it, and does not say that the verse can\'t be compared', async () => {
    window.__ALL_BOOKS = {};
    /** @type {() => void} */ let landed = () => {};
    window.__loadBibleCorpus = vi.fn(() => new Promise((done) => { landed = () => { window.__ALL_BOOKS = BOOKS_STUB; done(); }; }));
    render(<EditionCompare cite="Daniel 7:13" />);
    await waitFor(() => expect(window.__loadBibleCorpus).toHaveBeenCalled());
    expect(screen.getByText('Loading…')).toBeTruthy();
    landed();
    await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());
    expect(screen.queryByText(/can.t be compared/)).toBeNull();
    delete window.__loadBibleCorpus;
  });

  it('the Bible\'s file refused, then here after all: the verse is compared where it said that it can\'t be', async () => {
    window.__ALL_BOOKS = {};
    /** @type {Set<() => void>} */ const told = new Set();
    let v = 0;
    window.__bibleCorpus = { subscribe: (cb) => { told.add(cb); return () => told.delete(cb); }, getVersion: () => v };
    window.__loadBibleCorpus = vi.fn(() => Promise.reject(new Error('Failed to load')));
    try {
      render(<EditionCompare cite="Daniel 7:13" />);
      await waitFor(() => expect(screen.getByText(/can.t be compared/)).toBeTruthy());
      act(() => { window.__ALL_BOOKS = BOOKS_STUB; v++; for (const cb of told) cb(); });
      await waitFor(() => expect(screen.getByText('WEB 7:13')).toBeTruthy());
      expect(screen.queryByText(/can.t be compared/)).toBeNull();
    } finally { delete window.__bibleCorpus; delete window.__loadBibleCorpus; }
  });
});

describe('the NKJV beside the others', () => {
  const parts = [{ label: 'Matthew 19:14', bookId: 'matthew', chapter: 19, from: 14, to: 14 }];

  it('is the NKJV of Matthew, never the study’s words, by itself and where an edition is silent', () => {
    const nkjv = [{ label: 'Matthew 19:14', verses: [{ n: 14, text: 'NKJV Matthew 19:14' }] }];
    expect(compareText(parts, 'nkjv')).toEqual(nkjv);
    expect(compareText(parts, 'rnkjv', { rnkjv: {} })).toEqual(nkjv);
  });

  const names = () => [...document.querySelectorAll('.sc-compare-ed')].map((n) => n.firstChild.textContent);

  it('stands there where asked for, and nowhere else (a note that already gives the verse)', async () => {
    const { unmount } = render(<EditionCompare cite="Daniel 7:13" nkjv />);
    await waitFor(() => expect(screen.getByText('WEB 7:13')).toBeTruthy());
    await waitFor(() => expect(names()).toEqual(['NKJV, NKJV-R', 'WEB', 'KJV, KJV-R', 'HNV']));
    unmount();
    render(<EditionCompare cite="Daniel 7:13" />);
    await waitFor(() => expect(screen.getByText('WEB 7:13')).toBeTruthy());
    await waitFor(() => expect(names()).toEqual(['NKJV-R', 'WEB', 'KJV, KJV-R', 'HNV']));
  });

  it('gives way to the reader’s own Bible, which stands on top wherever its words are shown', async () => {
    vi.stubGlobal('StateStore', { get: () => ({ settings: { translation: 'kjv' } }) });
    const { unmount } = render(<EditionCompare cite="Daniel 7:13" nkjv />);
    await waitFor(() => expect(names()).toEqual(['KJV, KJV-R', 'NKJV, NKJV-R', 'WEB', 'HNV']));
    unmount();
    render(<EditionCompare cite="Daniel 7:13" />);
    await waitFor(() => expect(names()).toEqual(['KJV, KJV-R', 'NKJV-R', 'WEB', 'HNV']));
    expect(document.querySelector('[data-ed="kjv"] .sr-only').textContent).toBe(', King James Version 1769, KJV Restored Name');
  });

  it('three names and more stand over the words, two beside them', async () => {
    window.BIBLE_KJV.daniel[7][0].text = 'WEB 7:13';
    render(<EditionCompare cite="Daniel 7:13" nkjv />);
    await waitFor(() => expect(names()).toEqual(['NKJV, NKJV-R', 'WEB, KJV, KJV-R', 'HNV']));
    expect([...document.querySelectorAll('.sc-compare-row')].map((r) => r.classList.contains('is-many'))).toEqual([false, true, false]);
  });

  it('one letter apart is a row of its own, and so is a Bible that lacks the verse', async () => {
    FILES.rkjv = FILES.rkjv.replace('"mark"', '"daniel":{"7":[{"n":13,"text":"KJV 7:13."}]},"mark"');
    render(<EditionCompare cite="Daniel 7:13" nkjv />);
    await waitFor(() => expect(screen.getByText('KJV 7:13.')).toBeTruthy());
    expect(names()).toEqual(['NKJV, NKJV-R', 'WEB', 'KJV', 'KJV-R', 'HNV']);
    cleanup();
    window.__ALL_BOOKS = { ...BOOKS_STUB, daniel: { id: 'daniel', title: 'Daniel', chapters: [] } };
    render(<EditionCompare cite="Daniel 7:15" nkjv />);
    await waitFor(() => expect(screen.getAllByText('Not in this translation')).toHaveLength(5));
    expect(names()).toEqual(['NKJV', 'NKJV-R', 'WEB', 'KJV', 'KJV-R', 'HNV']);
  });

  it('one brought by a tap stays where it was tapped, and shares a row the next time', async () => {
    const match = caches.match;
    let kept = false;
    FILES.hnv = FILES.web.replace('BIBLE_WEB', 'BIBLE_HNV');
    vi.stubGlobal('caches', { match: vi.fn(async (url) => (kept && url === editionUrl('hnv') ? {} : match(url))) });
    const { unmount } = render(<EditionCompare cite="Daniel 7:13" nkjv />);
    await waitFor(() => expect(screen.getByRole('button', { name: /Hebrew Names Version/ })).toBeTruthy());
    kept = true;
    fireEvent.click(screen.getByRole('button', { name: /Hebrew Names Version/ }));
    await waitFor(() => expect(screen.getAllByText('WEB 7:13')).toHaveLength(2));
    expect(names()).toEqual(['NKJV, NKJV-R', 'WEB', 'KJV, KJV-R', 'HNV']);
    unmount();
    render(<EditionCompare cite="Daniel 7:13" nkjv />);
    await waitFor(() => expect(names()).toEqual(['NKJV, NKJV-R', 'WEB, HNV', 'KJV, KJV-R']));
  });
});

describe('compareText', () => {
  const parts = [{ label: 'Daniel 7:13-14', bookId: 'daniel', chapter: 7, from: 13, to: 14 }];

  it('reads the NKJV verse where the overlay is silent', () => {
    expect(compareText(parts, 'rnkjv', { rnkjv: {} })).toEqual([
      { label: 'Daniel 7:13-14', verses: [{ n: 13, text: 'NKJV 7:13' }, { n: 14, text: 'NKJV 7:14' }] },
    ]);
  });

  it('is silent where the NKJV book has no chapters, or no such chapter', () => {
    window.__ALL_BOOKS = { daniel: { id: 'daniel', title: 'Daniel' } };
    expect(compareText(parts, 'rnkjv', { rnkjv: {} })[0].verses).toEqual([
      { n: 13, text: null }, { n: 14, text: null },
    ]);
    window.__ALL_BOOKS = { daniel: { id: 'daniel', title: 'Daniel', chapters: [{ num: 8, sections: [{ verses: [{ n: 13, text: 'NKJV 8:13' }] }] }] } };
    expect(compareText(parts, 'rnkjv', { rnkjv: {} })[0].verses).toEqual([
      { n: 13, text: null }, { n: 14, text: null },
    ]);
  });

  it('reads a chapter kept as verses, not sections, and a chapter with neither', () => {
    window.__ALL_BOOKS = { daniel: { id: 'daniel', title: 'Daniel', chapters: [{ num: 7, verses: [{ n: 13, text: 'NKJV 7:13' }, { n: 14, text: 'NKJV 7:14' }] }] } };
    expect(compareText(parts, 'rnkjv', { rnkjv: {} })[0].verses).toEqual([
      { n: 13, text: 'NKJV 7:13' }, { n: 14, text: 'NKJV 7:14' },
    ]);
    window.__ALL_BOOKS = { daniel: { id: 'daniel', title: 'Daniel', chapters: [{ num: 7 }] } };
    expect(compareText(parts, 'rnkjv', { rnkjv: {} })[0].verses).toEqual([
      { n: 13, text: null }, { n: 14, text: null },
    ]);
  });

  it('reads across a section with no verses, and counts a blank or untexted verse as a miss', () => {
    window.__ALL_BOOKS = { daniel: { id: 'daniel', title: 'Daniel', chapters: [{ num: 7, sections: [{}, { verses: [{ n: 13, text: ' ' }, { n: 14, text: 42 }] }] }] } };
    expect(compareText(parts, 'rnkjv', { rnkjv: {} })[0].verses).toEqual([
      { n: 13, text: null }, { n: 14, text: null },
    ]);
  });
});

describe('compareEditions', () => {
  it('names only the editions in memory before any check', () => {
    expect(compareEditions()).toEqual({ shown: ['kjv'], missing: [] });
  });

  it('shows every edition on the device and names the missing one, after a check', async () => {
    await OfflineEditions.check();
    expect(compareEditions()).toEqual({ shown: ['rnkjv', 'web', 'kjv', 'rkjv'], missing: ['hnv'] });
  });

  it('is of the translations in the reader’s list, and one written over another he put away still reads it', async () => {
    await OfflineEditions.check();
    tellShown(['nkjv', 'web', 'hnv', 'rkjv'], 'nkjv');
    await OfflineEditions.check();
    expect(compareEditions(true)).toEqual({ shown: ['nkjv', 'web', 'rkjv'], missing: ['hnv'] });
    tellShown(['web'], 'web');
    expect(compareEditions(true), 'the NKJV can be put away as any other').toEqual({ shown: ['web'], missing: [] });
  });

  it('an open comparison follows the list', async () => {
    await OfflineEditions.check();
    render(<EditionCompare cite="Daniel 7:13" />);
    await waitFor(() => expect(document.querySelector('[data-ed="web"] .sc-compare-text')).not.toBeNull());
    tellShown(['nkjv', 'kjv'], 'nkjv');
    await act(async () => { await OfflineEditions.check(); });
    await waitFor(() => expect([...document.querySelectorAll('[data-ed]')].map((r) => /** @type {any} */ (r).dataset.ed)).toEqual(['kjv']));
  });

  it('shows everything on Android, where every edition is packaged', async () => {
    await OfflineEditions.check();
    vi.stubGlobal('PlatformBridge', { isAndroid: true });
    expect(compareEditions()).toEqual({ shown: ['rnkjv', 'web', 'hnv', 'kjv', 'rkjv'], missing: [] });
  });

  it('treats a null or bridgeless PlatformBridge as not Android', async () => {
    await OfflineEditions.check();
    vi.stubGlobal('PlatformBridge', null);
    expect(compareEditions().shown).toEqual(['rnkjv', 'web', 'kjv', 'rkjv']);
    vi.stubGlobal('PlatformBridge', {});
    expect(compareEditions().shown).toEqual(['rnkjv', 'web', 'kjv', 'rkjv']);
  });

  it('one written over another is missing while either of them is, and one there is no record of is not named', async () => {
    vi.stubGlobal('TRANSLATION_OPTIONS', [...OPTIONS, { id: 'zzmb', label: 'ZZ-MB', desc: 'x', base: 'web' }, { id: 'zzhb', label: 'ZZ-HB', desc: 'x', base: 'hnv' }]);
    const match = caches.match;
    vi.stubGlobal('caches', { match: async (url) => (/bible-zz/.test(url) ? {} : match(url)) });
    await OfflineEditions.check();
    vi.stubGlobal('TRANSLATION_OPTIONS', [...TRANSLATION_OPTIONS, { id: 'zzno', label: 'ZZ-NO', desc: 'x' }]);
    expect(compareEditions()).toEqual({ shown: ['rnkjv', 'web', 'kjv', 'rkjv', 'zzmb'], missing: ['hnv', 'zzhb'] });
  });
});

describe('readCompare', () => {
  const parts = () => compareParts('Daniel 7:13');

  it('reads without a liveness check and without TRANSLATION_OPTIONS', async () => {
    const p = parts();
    vi.stubGlobal('TRANSLATION_OPTIONS', undefined);
    const rows = [];
    await readCompare('Daniel 7:13', p, ['web'], (code, text) => rows.push([code, text]));
    expect(rows).toEqual([['web', [{ label: 'Daniel 7:13', verses: [{ n: 13, text: 'WEB 7:13' }] }]]]);
  });

  it('stops before the first edition when told it is no longer live', async () => {
    const onRow = vi.fn();
    await readCompare('Daniel 7:13', parts(), ['web', 'kjv'], onRow, () => false);
    expect(onRow).not.toHaveBeenCalled();
    expect(fetched).toEqual([]);
  });

  it('stops between editions when told it is no longer live', async () => {
    let calls = 0;
    const isLive = () => ++calls <= 2;
    const rows = [];
    await readCompare('Daniel 7:13', parts(), ['web', 'kjv'], (code, _text) => rows.push(code), isLive);
    expect(rows).toEqual(['web']);
  });

  it('stops after an edition, before its row, when told it is no longer live', async () => {
    let calls = 0;
    const isLive = () => ++calls <= 1;
    const rows = [];
    await readCompare('Daniel 7:13', parts(), ['web', 'kjv'], (code, _text) => rows.push(code), isLive);
    expect(rows).toEqual([]);
  });

  it('names the edition it could not read, null, when its file will not answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => { fetched.push(url); return { ok: false, status: 404, text: async () => '' }; }));
    const rows = [];
    await readCompare('Daniel 7:13', parts(), ['web'], (code, text) => rows.push([code, text]));
    expect(rows).toEqual([['web', null]]);
  });

  it('reads a cite once and answers the second look from memory', async () => {
    const rows = [];
    const run = async () => { await readCompare('Daniel 7:13', parts(), ['web'], (code, text) => rows.push([code, text])); };
    await run();
    await run();
    expect(fetched).toHaveLength(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(rows[1]);
  });

  it('keeps a borrowed base file while a later edition still needs it, and fetches it once', async () => {
    delete window.BIBLE_KJV;
    const rows = [];
    await readCompare('Daniel 7:13', parts(), ['kjv', 'rkjv'], (code, text) => rows.push([code, text]));
    expect(fetched.map((u) => /bible-([a-z]+)\.js$/.exec(u)[1])).toEqual(['kjv', 'rkjv']);
    expect(rows).toEqual([
      ['kjv', [{ label: 'Daniel 7:13', verses: [{ n: 13, text: 'KJV 7:13' }] }]],
      ['rkjv', [{ label: 'Daniel 7:13', verses: [{ n: 13, text: 'KJV 7:13' }] }]],
    ]);
  });
});

describe('parseEditionFile', () => {
  it('refuses a file that defines no edition object', () => {
    expect(() => parseEditionFile('nothing here')).toThrow('not an edition file');
  });

  it('reads every shipped edition file to the object its script defines', () => {
    for (const { id } of translationLines().filter((o) => o.id !== 'nkjv')) {
      const data = parseEditionFile(readFileSync(resolve(ASSETS, 'src/data/bible-' + id + '.js'), 'utf8'));
      const first = data.genesis || data['matthew-plain'];
      expect(first, id).toBeTruthy();
      expect(typeof Object.values(first)[0][0].text, id).toBe('string');
    }
  });

  it('every book a cite can name is a book of every shipped full edition', () => {
    const books = readFileSync(resolve(ASSETS, 'src/data/books.js'), 'utf8');
    const ids = ['matthew', ...[...books.matchAll(/^ {2}"?([a-z0-9]+)"?: \{$/gm)].map((m) => m[1])];
    expect(ids.length).toBe(66);
    for (const line of translationLines().filter((o) => wholeBibles().includes(o.id))) {
      const data = parseEditionFile(readFileSync(resolve(ASSETS, 'src/data/bible-' + line.id + '.js'), 'utf8')), books = booksOf(line);
      expect(ids.map(editionBookId).filter((b) => books.includes(b) !== !!data[b]), line.id).toEqual([]);
    }
  });
});
