// @ts-nocheck — reads the window['BIBLE_<CODE>'] globals
/* The Septuagint as shipped, and whose words stand at a verse for its reader (wordsAt): its own, those of the Bible he read before it
   (it has no New Testament), or nobody's (the verses the Greek lacks). No NKJV words under its name, anywhere. */
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEPTUAGINT_LACKS } from '../../../../../../tools/validate-schemas.js';
import { bibleFor, editionVerse, gapWords, loadTranslation, pageRef, releaseTranslationsExcept, translateVerse, whoseWords, wordsAt, wordsOf, _translationLoaded, _translationPromises } from './translations.js';

const HERE = dirname(fileURLToPath(import.meta.url)), g = globalThis;
const OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'kjv', label: 'KJV' }, { id: 'rkjv', label: 'KJV-R', base: 'kjv' }, { id: 'bsb', label: 'BSB' }, { id: 'web', label: 'WEB' }, { id: 'lxx', label: 'LXX', ot: true, desc: 'Septuagint — in English (Brenton 1851), Old Testament only' }];
let lxx;
const reads = (translation, bibleBefore) => { g.StateStore = { get: () => ({ settings: { translation, bibleBefore } }) }; };
const at = (ref) => { const [, b, c, n] = /^(\S+) (\d+):(\d+)$/.exec(ref); return [b, Number(c), Number(n)]; };

beforeAll(() => { lxx = new Function(readFileSync(resolve(HERE, 'bible-lxx.js'), 'utf8') + ';return BIBLE_LXX;')(); });
beforeEach(() => {
  g.TRANSLATION_OPTIONS = OPTIONS;
  g.BIBLE_LXX = lxx;
  g.BIBLE_KJV = { john: { 3: [{ n: 16, text: 'kjv 3:16' }] }, jeremiah: { 33: [{ n: 14, text: 'kjv 33:14' }] } };
  reads('lxx', 'kjv');
});
afterEach(() => { for (const k of ['TRANSLATION_OPTIONS', 'BIBLE_LXX', 'BIBLE_KJV', 'BIBLE_BSB', 'StateStore']) delete g[k]; });
afterAll(() => { lxx = undefined; });

describe('the text as shipped', () => {
  it('has the Old Testament, on the KJV’s numbers', () => {
    expect(Object.keys(lxx)).toHaveLength(39);
    expect(Object.values(lxx).flatMap((b) => Object.values(b)).flat()).toHaveLength(22938);
    const said = (ref) => translateVerse(...at(ref).slice(0, 2), { n: at(ref)[2], text: 'nkjv' }, 'lxx');
    expect(said('psalms 23:1')).toMatch(/^A Psalm of David\. .*tends me as a shepherd/);
    expect(said('jeremiah 31:31')).toMatch(/new covenant/);
    expect(said('psalms 119:176')).toMatch(/lost sheep/);
    expect(lxx.psalms[119]).toHaveLength(176);
  });
  it('holds no mark of its source’s: no tag, no double space', () => {
    for (const book of Object.values(lxx)) for (const v of Object.values(book).flat()) expect(/[<>]| {2}|^\s|\s$/.test(v.text)).toBe(false);
  });
});

describe('whose words stand at a verse', () => {
  it('the Septuagint’s, where it has the verse', () => {
    expect(wordsAt('genesis', 1, 1, 'lxx', 'nkjv')).toEqual({ code: 'lxx', text: expect.stringMatching(/God made the heaven/) });
  });
  it('nobody’s at every verse it lacks, never the NKJV’s nor the KJV’s', () => {
    const lacks = Object.entries(SEPTUAGINT_LACKS).flatMap(([b, runs]) => runs.split(' ').flatMap((run) => {
      const [c, from, to = from] = run.split(/[:-]/).map(Number);
      return Array.from({ length: to - from + 1 }, (_, i) => [b, c, from + i]);
    }));
    expect(lacks).toHaveLength(207);
    for (const [b, c, n] of lacks) {
      expect(wordsAt(b, c, n, 'lxx', 'nkjv')).toEqual({ code: null, text: '' });
      expect(editionVerse(b, c, n, 'lxx', undefined, 'nkjv')).toBe(null);
    }
    expect(lacks.filter(([b, c, n]) => gapWords(b, c, n, 'lxx') !== 'Not in the Septuagint')).toHaveLength(33);
    expect(['jeremiah 33:14', 'exodus 35:15', 'exodus 37:21', '1kings 14:20'].map((r) => gapWords(...at(r), 'lxx'))).toEqual(['Not in the Septuagint', 'With verse 17', 'With verse 19', 'With 12:24']);
  });
  it('those of the Bible he read before, in the New Testament, under its name', () => {
    expect(wordsAt('john', 3, 16, 'lxx', 'nkjv')).toEqual({ code: 'kjv', text: 'kjv 3:16' });
    expect(wordsAt('john', 3, 17, 'lxx', 'nkjv')).toEqual({ code: 'nkjv', text: 'nkjv' });
    expect(editionVerse('john', 3, 16, 'lxx')).toBe(null);   // and Compare has no row for it
    expect(wordsOf('LXX', 'john', 3, 16, 16, 'lxx')).toBe('KJV');
    expect(wordsOf('LXX', 'john', 3, 16, 17, 'lxx')).toBe('KJV; 17 NKJV');
    expect(wordsOf('LXX', 'jeremiah', 33, 13, 14, 'lxx')).toBe('LXX');
  });
  it('that Bible is his own, else the one before it, else the NKJV; never the Septuagint itself', () => {
    const nt = (own, before) => { reads(own, before); return bibleFor('lxx', 'matthew-plain'); };
    expect([nt('lxx', 'bsb'), nt('kjv', 'bsb'), nt('lxx'), nt('lxx', 'lxx'), nt('lxx', 'gone'), nt('nkjv', 'bsb')]).toEqual(['bsb', 'kjv', 'nkjv', 'nkjv', 'nkjv', 'nkjv']);
    delete g.StateStore;
    expect(bibleFor('lxx', 'john')).toBe('nkjv');
    expect([bibleFor('lxx', 'malachi'), bibleFor('kjv', 'john')]).toEqual(['lxx', 'kjv']);
  });
  it('until its file is in memory: the NKJV’s, and whoseWords claims no more than the page will show', () => {
    delete g.BIBLE_LXX;
    expect(wordsAt('genesis', 1, 1, 'lxx', 'nkjv')).toEqual({ code: 'nkjv', text: 'nkjv' });
    expect(whoseWords('genesis', 1, 1, 'lxx')).toBe('lxx');
    expect(whoseWords('john', 3, 16, 'lxx')).toBe('kjv');   // known without it
  });
  it('an edition that lacks a few verses still has the NKJV’s there', () => {
    g.BIBLE_BSB = { mark: { 9: [{ n: 43, text: 'bsb 9:43' }] } };
    expect([wordsAt('mark', 9, 43, 'bsb', 'nkjv').code, wordsAt('mark', 9, 44, 'bsb', 'nkjv').code]).toEqual(['bsb', 'nkjv']);
  });
});

it('a place typed in its New Testament goes by the numbers of the Bible read there', () => {
  const typed = { kind: 'ref-bible', bookId: 'romans', chapter: 14, verseStart: 24, verseEnd: 24 };
  reads('lxx', 'web');
  expect(pageRef(typed, 'lxx')).toMatchObject({ chapter: 16, verseStart: 25, verseEnd: 25 });
  reads('lxx', 'kjv');
  expect(pageRef(typed, 'lxx')).toBe(typed);
});

describe('the Bible beside it is loaded and kept with it', () => {
  it('KJV-R, read before, brings the KJV along; a sweep frees none of the three', async () => {
    for (const c of ['lxx', 'kjv', 'rkjv']) { delete g['BIBLE_' + c.toUpperCase()]; delete _translationPromises[c]; delete _translationLoaded[c]; }
    reads('lxx', 'rkjv');
    const asked = [];
    const add = vi.spyOn(document.head, 'appendChild').mockImplementation((el) => {
      const code = /bible-(\w+)\.js/.exec(el.src)[1];
      asked.push(code);
      g['BIBLE_' + code.toUpperCase()] = {};
      queueMicrotask(() => el.onload());
      return el;
    });
    try {
      await loadTranslation('lxx');
      expect(asked.sort()).toEqual(['kjv', 'lxx', 'rkjv']);
      expect(releaseTranslationsExcept('lxx')).toEqual([]);
      expect(releaseTranslationsExcept('kjv').sort()).toEqual(['lxx', 'rkjv']);
    } finally {
      add.mockRestore();
      for (const c of ['lxx', 'kjv', 'rkjv']) { delete g['BIBLE_' + c.toUpperCase()]; delete _translationPromises[c]; delete _translationLoaded[c]; }
    }
  });
});
