// @ts-nocheck
/* Whose words stand at a verse in the Bible he chose, and how that Bible comes into memory and leaves it. */
import { describe, it, expect, beforeEach, afterEach, vi, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateVerse, releaseTranslationsExcept, holdTranslation, isTranslationLoaded, translationLang, tellShown, shownTranslations, saveShown, _translationLoaded, _translationPromises, numberIn, pageRef, bibleFor, editionVerse, gapWords, loadTranslation, whoseWords, wordsAt, wordsOf } from './translations.js';
import { SEPTUAGINT_LACKS } from '../../../../../../tools/validate-schemas.js';

describe('a translation', () => {
  beforeEach(() => {
    globalThis.BIBLE_KJV = {
      john: { 3: [{ n: 16, text: 'For God so loued the world' }, { n: 17, text: 'For God sent not his Son' }] },
      genesis: { 1: [{ n: 1, text: 'In the beginning God created' }] },
    };
  });
  afterEach(() => { delete globalThis.BIBLE_KJV; });

  describe('translateVerse', () => {
    it('returns the alt-translation text for a matching verse', () => {
      expect(translateVerse('john', 3, { n: 16, text: 'nkjv16' }, 'kjv')).toBe('For God so loued the world');
      expect(translateVerse('john', 3, { n: 17, text: 'nkjv17' }, 'kjv')).toBe('For God sent not his Son');
    });
    it('falls back to NKJV when the data / book / chapter / verse is missing', () => {
      expect(translateVerse('john', 3, { n: 16, text: 'nkjv16' }, 'asv')).toBe('nkjv16'); // BIBLE_ASV not set
      expect(translateVerse('mark', 1, { n: 1, text: 'nkjvM' }, 'kjv')).toBe('nkjvM');     // book absent
      expect(translateVerse('john', 99, { n: 1, text: 'nkjvC' }, 'kjv')).toBe('nkjvC');    // chapter absent
      expect(translateVerse('john', 3, { n: 999, text: 'nkjvV' }, 'kjv')).toBe('nkjvV');   // verse absent
    });
  });

  /* Sparse Restored-Name overlays: rkjv carries only changed verses and chains
     to its registry base (kjv) for the rest; rnkjv needs no chain — a miss falls
     through to verse.text, which IS the NKJV base. */
  describe('translateVerse — sparse overlay base chain', () => {
    beforeEach(() => {
      globalThis.TRANSLATION_OPTIONS = [
        { id: 'nkjv', label: 'NKJV', desc: 'x' },
        { id: 'rnkjv', label: 'NKJV-R', desc: 'x', base: 'nkjv' },
        { id: 'kjv', label: 'KJV', desc: 'x' },
        { id: 'rkjv', label: 'KJV-R', desc: 'x', base: 'kjv' },
      ];
      globalThis.BIBLE_RKJV = { john: { 3: [{ n: 16, text: 'restored kjv 16' }] } };
      globalThis.BIBLE_RNKJV = { john: { 3: [{ n: 16, text: 'restored nkjv 16' }] } };
    });
    afterEach(() => {
      delete globalThis.TRANSLATION_OPTIONS;
      delete globalThis.BIBLE_RKJV;
      delete globalThis.BIBLE_RNKJV;
    });

    it('rkjv: overlay miss falls back to the base translation (kjv), not NKJV', () => {
      expect(translateVerse('john', 3, { n: 17, text: 'nkjv17' }, 'rkjv')).toBe('For God sent not his Son');
      // whole book absent from the overlay (OT) → base translation text
      expect(translateVerse('genesis', 1, { n: 1, text: 'nkjvG' }, 'rkjv')).toBe('In the beginning God created');
    });
    it('rkjv: base not yet loaded → verse.text (NKJV) until the kjv script lands', () => {
      const savedKjv = globalThis.BIBLE_KJV;
      delete globalThis.BIBLE_KJV;
      try {
        expect(translateVerse('john', 3, { n: 17, text: 'nkjv17' }, 'rkjv')).toBe('nkjv17');
        expect(translateVerse('john', 3, { n: 16, text: 'nkjv16' }, 'rkjv')).toBe('restored kjv 16');
      } finally {
        globalThis.BIBLE_KJV = savedKjv;
      }
    });
    it('web: Romans 16:25-27 render the doxology this translation prints at 14:24-26', () => {
      const saved = globalThis.BIBLE_WEB;
      globalThis.BIBLE_WEB = { romans: { '14': [{ n: 24, text: 'web doxology a' }, { n: 25, text: 'web doxology b' }, { n: 26, text: 'web doxology c' }], '16': [{ n: 24, text: 'web 16:24' }] } };
      try {
        expect(translateVerse('romans', 16, { n: 24, text: 'nkjv24' }, 'web')).toBe('web 16:24');
        expect(translateVerse('romans', 16, { n: 25, text: 'nkjv25' }, 'web')).toBe('web doxology a');
        expect(translateVerse('romans', 16, { n: 27, text: 'nkjv27' }, 'web')).toBe('web doxology c');
        // a verse outside the alias still falls back cleanly
        expect(translateVerse('romans', 16, { n: 28, text: 'nkjv28' }, 'web')).toBe('nkjv28');
      } finally { globalThis.BIBLE_WEB = saved; }
    });

    it('a reference typed by the number the WEB and the HNV print is where the page has the verse', () => {
      const at = (/** @type {any} */ p, /** @type {string} */ code) => { const r = pageRef({ kind: 'ref-bible', bookId: 'romans', ...p }, code); return r.chapter + ':' + r.verseStart + '-' + r.verseEnd; };
      expect(at({ chapter: 14, verseStart: 24 }, 'web')).toBe('16:25-undefined');
      expect(at({ chapter: 14, verseStart: 24, verseEnd: 26 }, 'hnv')).toBe('16:25-27');
      expect(at({ chapter: 14, verseStart: 25, verseEnd: 26 }, 'web')).toBe('16:26-27');
      for (const [p, code] of [[{ chapter: 14, verseStart: 24 }, 'bsb'], [{ chapter: 14, verseStart: 24 }, 'nkjv'], [{ chapter: 14, verseStart: 23 }, 'web'], [{ chapter: 14 }, 'web'],
        [{ chapter: 16, verseStart: 25 }, 'web'], [{ chapter: 14, verseStart: 24, chapterEnd: 15, verseEnd: 2 }, 'web'], [{ bookId: 'mark', chapter: 14, verseStart: 24 }, 'web']]) {
        const r = { kind: 'ref-bible', bookId: 'romans', ...p };
        expect(pageRef(r, code), JSON.stringify(p) + ' ' + code).toBe(r);
      }
      expect(pageRef(null, 'web')).toBeNull();
    });

    it('two verses that some Bibles print the other way round: each under the number it has there, and no other verse moves', () => {
      const at = (/** @type {string} */ from, /** @type {string} */ to, book = 'philippians', ch = 1) => [15, 16, 17, 18].map((n) => numberIn(book, ch, n, from, to));
      expect(at('kjv', 'bsb')).toEqual([15, 17, 16, 18]);
      expect(at('net', 'nkjv')).toEqual([15, 17, 16, 18]);
      for (const [from, to] of [['asv', 'ebr'], ['web', 'kjv'], ['bsb', 'bsb']]) expect(at(from, to), from + ' ' + to).toEqual([15, 16, 17, 18]);
      expect(at('kjv', 'bsb', 'philippians', 2)).toEqual([15, 16, 17, 18]);
      // Matthew by either of its names: the page's, and a recording's.
      for (const book of ['matthew-plain', 'matthew']) expect([12, 13, 14, 15].map((n) => numberIn(book, 23, n, 'web', 'kjv')), book).toEqual([12, 14, 13, 15]);
      expect(numberIn('matthew', 23, 13, 'vot-matthew', '')).toBe(13);
    });

    it('a BLANK shipped verse is a miss in every shape, not this translation’s text', () => {
      // data-corpus-6, second face. `if (t !== undefined) return t` handed an
      // empty string straight back, so the reader got a numbered verse row with
      // no text at all under the translation's header and nothing saying why.
      // Route A fixed hnv romans 16:25 only, because an empty value with no
      // alias row fell through the same test. Three shapes render the same blank
      // row and each took a different path: '' fell through `t !== undefined`;
      // '   ' is TRUTHY so it was returned by the early `if (t) return t`; null
      // fell through `t !== undefined` and React renders it as nothing.
      const saved = globalThis.BIBLE_HNV;
      globalThis.BIBLE_HNV = { luke: { '17': [
        { n: 35, text: 'hnv 17:35' },
        { n: 36, text: '' },
        { n: 37, text: '   ' },
        { n: 38, text: null },
      ] } };
      try {
        expect(translateVerse('luke', 17, { n: 35, text: 'nkjv35' }, 'hnv')).toBe('hnv 17:35');
        expect(translateVerse('luke', 17, { n: 36, text: 'nkjv36' }, 'hnv')).toBe('nkjv36');
        expect(translateVerse('luke', 17, { n: 37, text: 'nkjv37' }, 'hnv')).toBe('nkjv37');
        expect(translateVerse('luke', 17, { n: 38, text: 'nkjv38' }, 'hnv')).toBe('nkjv38');
      } finally { globalThis.BIBLE_HNV = saved; }
    });

    it('a blank verse in a sparse overlay hops to its BASE instead of rendering nothing', () => {
      // The base hop had the same `t !== undefined` test, so a blank overlay
      // verse shadowed a perfectly good base verse.
      const savedR = globalThis.BIBLE_RKJV;
      const savedK = globalThis.BIBLE_KJV;
      globalThis.BIBLE_RKJV = { titus: { '1': [{ n: 2, text: '' }] } };
      globalThis.BIBLE_KJV = { titus: { '1': [{ n: 2, text: 'kjv titus 1:2' }] } };
      try {
        expect(translateVerse('titus', 1, { n: 2, text: 'nkjv-t2' }, 'rkjv')).toBe('kjv titus 1:2');
      } finally { globalThis.BIBLE_RKJV = savedR; globalThis.BIBLE_KJV = savedK; }
    });
  });

  /* boot-performance-4 — nothing has ever released a loaded translation.
     ----------------------------------------------------------------------
     Each shipped bible-<code>.js sets a ~32 MB window['BIBLE_<CODE>'] global, and
     a reader who tries several editions in one session keeps every one of them for
     the life of the page. `_translationPromises` is a code -> Promise map that is
     never cleared, `_translationLoaded` a code -> true map likewise, and the data
     itself hangs off window.

     THE TWO THINGS AN EVICTION MUST NOT TAKE, and only the first is obvious:

       1. the reader's SELECTION                       translations.js translateVerse
       2. its registry BASE                            baseOf: KJV-R falls back to KJV,
                                                       so evicting KJV while KJV-R is
                                                       selected reads undefined and every
                                                       overlay miss silently becomes NKJV

     The fourth reader, scripture-resolution.js's inline tag, needs no pin: it already
     handles an absent global by firing loadTranslation and rendering NKJV once.

     And the fifth, the search index, is NOT pinned here either — deliberately, with a
     derivation rather than a hope. buildDocs is fully synchronous (no async, await,
     yield or timer anywhere in index-builder.js) and reads the global exactly once at
     :211, so no eviction can interleave with a running build. The window that DOES
     exist is between engine.js's `await loadCached(sig)` and that call, and what makes
     it dangerous is not the eviction but dataSignature carrying nothing about whether
     the data was there. That is closed in cache.js, where it is one component, and it
     fixes a hole that predates this branch. */
  describe('releaseTranslationsExcept (boot-performance-4)', () => {
    const G = /** @type {any} */ (globalThis);
    beforeEach(() => {
      G.TRANSLATION_OPTIONS = [
        { id: 'nkjv', label: 'NKJV', desc: 'x' },
        { id: 'kjv', label: 'KJV', desc: 'x' },
        { id: 'rkjv', label: 'KJV-R', desc: 'x', base: 'kjv' },
        { id: 'web', label: 'WEB', desc: 'x' },
        { id: 'asv', label: 'ASV', desc: 'x' },
      ];
      for (const c of ['kjv', 'rkjv', 'web', 'asv']) {
        G['BIBLE_' + c.toUpperCase()] = { john: { 3: [{ n: 16, text: c + ' 16' }] } };
        _translationLoaded[c] = true;
        _translationPromises[c] = Promise.resolve();
      }
    });
    afterEach(() => {
      for (const c of ['kjv', 'rkjv', 'web', 'asv']) {
        delete G['BIBLE_' + c.toUpperCase()];
        delete _translationLoaded[c];
        delete _translationPromises[c];
      }
      delete G.TRANSLATION_OPTIONS;
    });

    const loaded = () => ['kjv', 'rkjv', 'web', 'asv'].filter((c) => G['BIBLE_' + c.toUpperCase()]);

    it('THE POINT: the editions the reader is not using are freed', () => {
      releaseTranslationsExcept('web');
      expect(loaded()).toEqual(['web']);
    });

    it('the selection\'s registry BASE survives, and the overlay chain still resolves', () => {
      /* KJV-R is a sparse overlay whose misses fall through to KJV. Evicting KJV
         while KJV-R is selected does not fail loudly - every miss just renders NKJV,
         which is a wrong verse rather than a missing one. */
      releaseTranslationsExcept('rkjv');
      expect(loaded().sort()).toEqual(['kjv', 'rkjv']);
      expect(translateVerse('john', 3, { n: 16, text: 'nkjv16' }, 'rkjv')).toBe('rkjv 16');
      expect(translateVerse('john', 3, { n: 99, text: 'nkjv99' }, 'rkjv')).toBe('nkjv99');
    });

    it('the bookkeeping goes with the data, so a re-open actually re-fetches', () => {
      /* _loadTranslationScript returns the cached promise when _translationPromises
         still holds one, so an eviction that frees the global and leaves the promise
         makes the edition permanently unloadable: the promise resolves instantly and
         the global never comes back. */
      releaseTranslationsExcept('web');
      expect(_translationLoaded.asv).toBeUndefined();
      expect(_translationPromises.asv).toBeUndefined();
    });

    /* W25: a chapter showing the RECORDING's edition (the words match the voice)
       holds it, so the sweep the reader's own switch runs cannot free it under the
       page: the chapter would read NKJV beside "KJV text, to match the recording". */
    it('W25: a held edition survives the sweep; once let go, the next sweep frees it', () => {
      const letGo = holdTranslation('asv');
      releaseTranslationsExcept('nkjv');
      expect(loaded()).toEqual(['asv']);
      letGo();
      letGo();                                                   // a second call is harmless
      releaseTranslationsExcept('nkjv');
      expect(loaded()).toEqual([]);
    });

    it('W25 refuter: an edition its file declares with a top-level var is still freed', () => {
      /* bible-web.js and the rest start `var BIBLE_WEB = {...}`: a classic script's
         global var is NON-configurable, so `delete window.BIBLE_WEB` failed quietly
         and the sweep freed nothing but the bookkeeping. */
      Object.defineProperty(G, 'BIBLE_VARX', { value: { john: {} }, writable: true, enumerable: true, configurable: false });
      _translationLoaded.varx = true;
      releaseTranslationsExcept('nkjv');
      expect(G.BIBLE_VARX).toBeFalsy();
      expect(_translationLoaded.varx).toBeUndefined();
    });

    it('W25 refuter: an overlay is loaded only when its base is too', () => {
      delete G.BIBLE_KJV;
      expect(isTranslationLoaded('rkjv')).toBe(false);      // KJV-R's misses would read NKJV
      G.BIBLE_KJV = { john: {} };
      expect(isTranslationLoaded('rkjv')).toBe(true);
      expect(isTranslationLoaded('nkjv')).toBe(true);
      expect(isTranslationLoaded('zzz')).toBe(false);
    });
  });

  /* es1 (2026-10-14): the Reina-Valera 1960 is the first edition whose verse text
     is not English. Its registry row says so (lang: 'es') and the reader puts that
     on each verse, so a screen reader speaks it in Spanish; English editions name
     no language and their verses inherit the page's lang="en". */
  describe('the translations in a reader’s lists', () => {
    const save = vi.fn();
    beforeEach(() => { save.mockClear(); vi.stubGlobal('TRANSLATION_OPTIONS', ['nkjv', 'web', 'kjv', 'ylt'].map((id) => ({ id }))); });
    afterEach(() => { tellShown(); vi.unstubAllGlobals(); });

    it('are all of them until he chose: every library from before says nothing', () => {
      for (const said of [undefined, null, 'all', 7, { web: true }]) {
        tellShown(said, 'kjv', save);
        expect(shownTranslations(), String(said)).toEqual(['nkjv', 'web', 'kjv', 'ylt']);
      }
    });

    it('are those he chose, in the list’s order, and always the one he reads; one that is in no line is passed over', () => {
      tellShown(['ylt', 'gone', 'nkjv'], 'nkjv', save);
      expect(shownTranslations()).toEqual(['nkjv', 'ylt']);
      tellShown(['ylt', 'nkjv'], 'kjv', save);
      expect(shownTranslations()).toEqual(['nkjv', 'kjv', 'ylt']);
      tellShown([], undefined, save);
      expect(shownTranslations()).toEqual(['nkjv']);
    });

    it('are saved by their ids, and all of them as “all”: one that comes later is in his list then too', () => {
      tellShown(undefined, 'nkjv', save);
      saveShown(['nkjv', 'ylt']);
      saveShown(['nkjv', 'web', 'kjv', 'ylt']);
      expect(save.mock.calls).toEqual([[['nkjv', 'ylt']], ['all']]);
    });
  });

  describe('translationLang (es1)', () => {
    afterEach(() => { delete globalThis.TRANSLATION_OPTIONS; });
    it("names a non-English edition's language from the registry, and nothing for an English one", () => {
      globalThis.TRANSLATION_OPTIONS = [
        { id: 'nkjv', label: 'NKJV', desc: 'x' },
        { id: 'kjv', label: 'KJV', desc: 'x' },
        { id: 'rvr', label: 'RVR1960', lang: 'es', desc: 'x' },
      ];
      expect(translationLang('rvr')).toBe('es');
      expect(translationLang('kjv')).toBeUndefined();
      expect(translationLang('nkjv')).toBeUndefined();
      expect(translationLang('zzz')).toBeUndefined();
      expect(translationLang(undefined)).toBeUndefined();
    });
    it('tells the Hebrew from the Greek by the verse itself', () => {
      expect(translationLang('orig', 'בְּרֵאשִׁית בָּרָא אֱלֹהִים')).toBe('he');
      expect(translationLang('orig', 'Ἐν ἀρχῇ ἦν ὁ λόγος')).toBe('el');
    });
  });

  describe('loadBibleStudies', () => {
    it('names the studies in the link table (index.html __finishVotInit) before it answers: a letter\'s "Bible Study" row went nowhere', async () => {
      vi.resetModules();
      const order = [];
      globalThis.__finishVotInit = () => order.push('named');
      const put = vi.spyOn(document.head, 'appendChild').mockImplementation((el) => { if (/bible-studies/.test(el.src || '')) queueMicrotask(() => el.onload()); return el; });
      try {
        const { loadBibleStudies } = await import('./translations.js');
        await loadBibleStudies().then((ok) => order.push(ok));
        expect(order).toEqual(['named', true]);
      } finally { put.mockRestore(); delete globalThis.__finishVotInit; }
    });
  });
});

describe('the Septuagint', () => {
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
  });

  describe('whose words stand at a verse', () => {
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
});
