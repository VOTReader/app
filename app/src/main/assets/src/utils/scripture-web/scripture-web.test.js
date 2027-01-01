// @ts-nocheck
/* The Scripture Web names, places and opens the right passages: what was typed, what the letters cite, what the reader linked himself. */
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import * as dec from './decode.js';
import { decodeGraph, fansOf } from './decode.js';
import { refOfVerse, pickArc, pickChapter, pickArcs } from './pick.js';
import { bookIndexOf, placeOfRef, goToRows } from './ref-parse.js';
import { parseReference } from '../../search/ref-parser.js';
import { verseAnchorFor } from '../../hooks/use-navigate-to-link.js';
import * as vc from './vot-citations.js';
import { citationsForVerse, windowCorpus } from './vot-citations.js';
import { citesGraph, verseIdOf, lettersCiting } from './verse-cites.js';
import { VOT_TYPES, buildVotRail, placeEndpoint, buildPersonalGraph } from './personal-graph.js';
import { buildPersonal } from './personal-build.js';
import * as pm from './panel-model.js';
import * as ds from './describe.js';
import { localizeFactor, squashFactor, arcHeightAt, arcShape, footX, createCamera, clampCamera, verseToX, xToVerse, zoomAbout } from './geometry.js';
import { prophecySet } from './frame-set.js';
import * as F from './filters.js';
import { webPlace, webLink } from './web-link.js';
import { sharedPassageKey } from '../passage-link.js';
import { describeShelf } from './shelves.js';

describe('its file', () => {
  const DATA = { nodes: [{ id: 'gen-1-1' }], edges: [] };

  async function loadModule() {
    vi.resetModules();
    return import('./web-data.js');
  }

  // Start a load and capture the script the module injects.
  async function startLoad(mod, force) {
    const appendSpy = vi.spyOn(document.head, 'appendChild').mockImplementation((el) => el);
    const promise = mod.ensureScriptureWebData(force);
    const scripts = appendSpy.mock.calls.map(([el]) => /** @type {HTMLScriptElement} */ (el));
    return { promise, scripts, appendSpy };
  }

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    delete window.SCRIPTURE_WEB_DATA;
    vi.restoreAllMocks();
  });

  describe('first load', () => {
    it('onerror rejects with the fetch error and clears the memo, so a retry appends a fresh script', async () => {
      const mod = await loadModule();
      const { promise, scripts, appendSpy } = await startLoad(mod);
      scripts[0].onerror(new Event('error'));
      await expect(promise).rejects.toThrow();
      // The memo was cleared: a retry appends a fresh script (same spy —
      // spying twice on appendChild would double-wrap it).
      appendSpy.mockClear();
      const retryPromise = mod.ensureScriptureWebData();
      expect(retryPromise).not.toBe(promise);
      expect(appendSpy.mock.calls).toHaveLength(1);
      const retryScript = /** @type {HTMLScriptElement} */ (appendSpy.mock.calls[0][0]);
      expect(retryScript).not.toBe(scripts[0]);
      window.SCRIPTURE_WEB_DATA = DATA;
      retryScript.onload(new Event('load'));
      await expect(retryPromise).resolves.toBe(DATA);
      appendSpy.mockRestore();
    });
  });
});

describe('a place typed in', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const ASSET = resolve(here, '../../data/scripture-web-data.js');
  const g = decodeGraph(runInNewContext(readFileSync(ASSET, 'utf8') + ';SCRIPTURE_WEB_DATA', {}));

  let prev;
  beforeAll(async () => {
    prev = window.VotSearchData;
    await import('../../search/search-tables.fixture.js');   // sets window.VotSearchData
  });
  afterAll(() => { window.VotSearchData = prev; });
  afterEach(() => { delete globalThis.resolveVerseText; });

  const place = (q) => placeOfRef(g, parseReference(q, { corpus: 'scriptures' }));
  const labels = (rows) => rows.map((r) => r.label + (r.sub ? ' · ' + r.sub : ''));

  describe('a reference, on the graph', () => {
    it('book names and abbreviations, Book C, Book C:V, Book C:V-W', () => {
      expect(place('John 3:16')).toMatchObject({ kind: 'verse', label: 'John 3:16' });
      expect(refOfVerse(g, place('John 3:16').verse).label).toBe('John 3:16');
      expect(place('Gen 1:1')).toMatchObject({ kind: 'verse', verse: 0, label: 'Genesis 1:1' });
      expect(place('jn 3 16')).toMatchObject({ kind: 'verse', label: 'John 3:16' });
      expect(place('Isaiah 53')).toMatchObject({ kind: 'chapter', label: 'Isaiah 53' });
      expect(place('Romans')).toMatchObject({ kind: 'book', label: 'Romans' });
      expect(place('Psalm 23:1-6')).toMatchObject({ kind: 'range', label: 'Psalm 23:1-6' });
      expect(place('1st cor 13')).toMatchObject({ kind: 'chapter', label: '1 Corinthians 13' });
    });
    it("the parser's Matthew is the web's plain-Bible Matthew", () => {
      expect(g.books[bookIndexOf(g, 'matthew')].id).toBe('matthew-plain');
      expect(bookIndexOf(g, 'matthew-plain')).toBe(bookIndexOf(g, 'matthew'));
      expect(place('Matt 5:3')).toMatchObject({ kind: 'verse', label: 'Matthew 5:3' });
    });
  });

  describe('the rows, live as you type', () => {
    it('"John 3:1": the verse itself first, then the verses it begins (most connected first), the chapter last', () => {
      const rows = goToRows(g, 'John 3:1', { density: 'famous', limit: 5 });
      expect(rows).toHaveLength(5);
      expect(labels(rows)[0]).toBe('John 3:1');
      expect(labels(rows)[1], 'the most connected verse it begins').toBe('John 3:16');
      expect(labels(rows)[4]).toBe('John 3 · whole chapter');
      expect(labels(rows).slice(1, 4).every((l) => /^John 3:1\d$/.test(l))).toBe(true);
    });
  });
});

describe('a passage opened from it', () => {
  /** The shapes ScriptureWebScreen builds. Kept in step by the tests below. */
  const verseEndpoint = (bookId, chapter, verse, label) => ({
    type: 'bible', key: 'bible:' + bookId + ':' + chapter + ':' + verse,
    bookId, chapter, verse, label,
  });
  const chapterEndpoint = (bookId, chapter, verses, label) => ({
    type: 'bible', key: 'bible:' + bookId + ':' + chapter + ':1',
    bookId, chapter, verse: 1, verseEnd: verses, label,
  });

  describe('a single-verse card', () => {
    it('flashes exactly that verse', () => {
      const ep = verseEndpoint('john', 3, 16, 'John 3:16');
      expect(verseAnchorFor(ep)).toEqual({ type: 'verse', verses: [16] });
    });
  });

  describe('a whole-chapter card', () => {
    it('flashes EVERY verse of the chapter, not just the first', () => {
      // Tapping a chapter tick and landing on a single flashed line would read
      // as the wrong thing being highlighted.
      const ep = chapterEndpoint('psalms', 117, 2, 'Psalms 117');
      expect(verseAnchorFor(ep)).toEqual({ type: 'verse', verses: [1, 2] });
    });
  });

  describe('a card for a link the reader made', () => {
    it('flashes the whole range when the link was made over one', () => {
      // The user's stored endpoint is passed through untouched, so a link made
      // across John 3:16-18 highlights all three verses on arrival.
      const stored = {
        type: 'bible', key: 'bible:john:3:16-18', bookId: 'john',
        chapter: 3, verse: 16, verseEnd: 18, label: 'John 3:16-18',
      };
      expect(verseAnchorFor(stored)).toEqual({ type: 'verse', verses: [16, 17, 18] });
    });
  });
});

describe('where the letters cite a verse', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const DATA = resolve(here, '../../data');
  const data = runInNewContext(readFileSync(resolve(DATA, 'scripture-web-data.js'), 'utf8') + ';SCRIPTURE_WEB_DATA', {});
  const graph = decodeGraph(data);

  /** The public corpus in one global object, as the reader's bundles leave it. */
  const CORPUS_FILES = [
    'volume-one.js', 'volume-two.js', 'volume-three.js', 'volume-four.js', 'volume-five.js',
    'volume-six.js', 'volume-seven.js', 'letters-timothy.js', 'letters-flock.js', 'lords-rebuke.js',
    'wtlb-one.js', 'wtlb-two.js', 'the-blessed.js', 'holy-days.js', 'bible-studies.js',
  ];
  const globals = {};
  for (const f of CORPUS_FILES) runInNewContext(readFileSync(resolve(DATA, f), 'utf8'), globals, { filename: f });
  const corpus = vc.windowCorpus(globals);

  /** Verse id of book / chapter / verse in the asset's own canon. */
  function vid(bookId, ch, v) {
    const bi = graph.books.findIndex((b) => b.id === bookId);
    const row = graph.chapters.find((c) => c[0] === bi && c[1] === ch);
    return row[2] + v - 1;
  }

  /* ── the text domain ──────────────────────────────────────────────────── */

  /* ── excerpts ─────────────────────────────────────────────────────────── */

  describe('excerptFor: the words around one shipped anchor (real letters)', () => {
    it('a footnote: Psalm 2:12 in The Wide Path', () => {
      expect(vc.excerptFor(corpus, 'two/the-wide-path', 3, { fn: '2' })).toMatch(/kiss The Son, That you may live and not die!/);
    });
  });

  /* ── keys ─────────────────────────────────────────────────────────────── */

  /* ── citations for a verse ────────────────────────────────────────────── */

  describe('citationsForVerse (the shipped asset + the real corpus)', () => {
    it('Psalm 2:12 is cited by The Wide Path at its third block: kiss The Son', () => {
      const cs = vc.citationsForVerse(graph, vid('psalms', 2, 12), corpus);
      const wide = cs.find((c) => c.letterKey === 'two/the-wide-path');
      expect(wide).toMatchObject({
        title: 'The Wide Path', collection: 'two', collectionName: 'Volume Two', paragraph: 3, sub: null,
        kind: 'footnote', kinds: ['footnote'], volKey: 'two', letterId: 'the-wide-path', cite: { fn: '2' },
      });
      expect(wide.excerpt).toMatch(/kiss The Son/);
      expect(cs.map((c) => c.collection)).toContain('rebuke');
      expect(cs.map((c) => c.collection)).toContain('studies');
    });

    it('a verse only a study note names is none the filter "Cited in the Volumes" keeps', () => {
      const cited = F.citedVerses(graph);
      expect([cited[vid('psalms', 2, 12)], cited[vid('matthew-plain', 1, 19)]]).toEqual([1, 0]);
    });

    it('a range counts for every verse it covers', () => {
      const e = graph.votEdges.find((x) => x.ve > x.v && x.at.some((a) => a.ve > x.v));
      expect(e).toBeTruthy();
      const last = Math.max(...e.at.map((a) => a.ve));
      const keys = (v) => vc.citationsForVerse(graph, v).map((c) => c.letterKey);
      expect(keys(e.v)).toContain(e.key);
      expect(keys(last)).toContain(e.key);
      const c = vc.citationsForVerse(graph, last).find((x) => x.letterKey === e.key);
      expect(c.verse).toBe(e.v);
      expect(c.verseEnd).toBeGreaterThanOrEqual(last);
    });
  });

  /* ── citations of a letter ────────────────────────────────────────────── */

  /* ── opening a citation ───────────────────────────────────────────────── */

  describe('endpointFor: the navigateToLink endpoint that opens the paragraph', () => {
    it('a letter: its block key, its screen, its collection by name', () => {
      const [c] = vc.citationsForVerse(graph, vid('psalms', 2, 12), corpus).filter((x) => x.letterKey === 'two/the-wide-path');
      expect(vc.endpointFor(c)).toEqual({
        type: 'letter', key: 'letter:the-wide-path:3', letterId: 'the-wide-path', screen: 'vot-letter',
        volKey: 'two', collection: 'Volume Two', label: 'The Wide Path',
        surpriseAnchor: { type: 'excerpt', text: c.excerpt.replace(/^…|…$/g, ''), letterId: 'the-wide-path', para: 3 },
      });
      expect(c.excerpt.length, 'the citing sentence rides along').toBeGreaterThan(20);
    });

    it('a Bible Study chapter, inside a prophecy group', () => {
      const c = vc.citationsForVerse(graph, vid('john', 3, 16), corpus).find((x) => x.studyId === 'more-than-a-man' && x.sub);
      // the key names the blocks by their own ids, where they carry one
      const cards = globals.BIBLE_STUDIES.find((s) => s.id === 'more-than-a-man').chapters.find((x) => x.id === c.chapterId).blocks[c.paragraph];
      const block = cards[c.sub[0]].blocks[c.sub[1]];
      expect(vc.endpointFor(c)).toEqual({
        type: 'study-letter', key: `letter:${c.chapterId}:${cards.bid ?? c.paragraph}:${c.sub[0]}:${block.bid ?? c.sub[1]}`,
        studyId: 'more-than-a-man', studyChapterId: c.chapterId, screen: 'bible-study-chapter',
        label: c.title, collection: 'YAHUSHUA More Than a Man',
      });
      expect(vc.endpointFor({ studyId: 's', chapterId: 'c', paragraph: 2 })).toMatchObject({ key: 'letter:c:2', collection: 'Bible Studies' });
    });
  });

  /* ── the reader's corpus ──────────────────────────────────────────────── */

  /* ── the shipped asset ────────────────────────────────────────────────── */

  describe('the shipped asset, decoded', () => {
    const sites = data.votCites.reduce((n, r) => n + r.s.length, 0);

    it('never names Hidden Manna', () => {
      expect(data.votCites.some((r) => r.c === 'hm')).toBe(false);
      expect(graph.votLinks.some((l) => l.volKey === 'hm')).toBe(false);
      expect(Object.values(graph.mirrors).some((to) => to.startsWith('hm/'))).toBe(false);
    });

    it('every anchor opens on words, at most EXCERPT_MAX of them', () => {
      let n = 0;
      for (const e of graph.votEdges) {
        for (const at of e.at) {
          const ex = vc.excerptFor(corpus, e.key, at.p, at);
          if (!ex || ex.length > vc.EXCERPT_MAX) expect.fail(`${e.key} ${JSON.stringify(at)} -> ${JSON.stringify(ex)}`);
          n++;
        }
      }
      expect(n).toBe(sites);
    });
  });

  /* ── address stage: the graph names blocks by place, the key by id ─────── */
});

describe('the count on a verse', () => {
  const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '../../data');
  const raw = runInNewContext(readFileSync(resolve(DATA, 'scripture-web-data.js'), 'utf8') + ';SCRIPTURE_WEB_DATA', {});
  const cites = runInNewContext(readFileSync(resolve(DATA, 'verse-cites.js'), 'utf8') + ';VERSE_CITES', {});
  const graph = decodeGraph(raw);

  describe('verse-cites.js agrees with the Scripture Web graph', () => {
    it('answers citationsForVerse exactly as the graph does, for every verse', () => {
      const small = citesGraph(cites);
      let cited = 0;
      for (let v = 0; v < raw.total; v++) {
        const a = citationsForVerse(graph, v, null);
        const b = citationsForVerse(small, v, null);
        if (a.length !== b.length || JSON.stringify(a) !== JSON.stringify(b)) {
          expect(JSON.stringify(b), 'verse ' + v).toBe(JSON.stringify(a));
        }
        if (a.length) cited++;
      }
      expect(cited).toBeGreaterThan(1000);
    });
  });

  describe('lettersCiting: one row per letter', () => {
    it('a verse counts the distinct letters citationsForVerse lists', () => {
      const v = verseIdOf(cites, 'john', 3, 16);
      const all = citationsForVerse(graph, v, null);
      const rows = lettersCiting(cites, { bookId: 'john', chapter: 3, verse: 16 });
      expect(rows.length).toBe(new Set(all.map((c) => c.letterKey)).size);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.reduce((n, r) => n + r.places, 0)).toBe(all.length);
    });
  });

  describe('ensureVerseCites: the one-time script load', () => {
    let origAppend;
    let scripts;
    beforeEach(() => {
      scripts = [];
      origAppend = document.head.appendChild;
      document.head.appendChild = (el) => { scripts.push(el); return el; };
      delete window.VERSE_CITES;
    });
    afterEach(() => {
      document.head.appendChild = origAppend;
      delete window.VERSE_CITES;
      vi.resetModules();
    });
    // A fresh module per case: _loading is module state, and one case's load
    // must not answer the next case's call.
    const fresh = async () => (await import('./verse-cites.js')).ensureVerseCites;

    it('a failed load resolves null and the next call tries again', async () => {
      const ensure = await fresh();
      const p = ensure();
      scripts[0].onerror();
      await expect(p).resolves.toBeNull();
      const p2 = ensure();
      expect(scripts.length).toBe(2);
      window.VERSE_CITES = { ok: true };
      scripts[1].onload();
      await expect(p2).resolves.toEqual({ ok: true });
    });
  });
});

describe("the reader's own links", () => {
  // Bottom rail: 2 books x 2 chapters x 10 verses, matching the geometry tests.
  const CHAPTER_START = {
    'alpha:1': 0, 'alpha:2': 10, 'beta:1': 20, 'beta:2': 30,
    'matthew-plain:1': 40, 'matthew-plain:4': 50, 'matthew-plain:22': 60,
  };
  const verseIdOf = (bookId, chapter, verse) => {
    const start = CHAPTER_START[bookId + ':' + chapter];
    return start === undefined ? -1 : start + (verse - 1);
  };

  const votRail = buildVotRail([
    { volKey: 'one', label: 'Volume One', items: [{ id: 'the-wide-path', title: 'The Wide Path' }, { id: 'duty', title: 'Duty' }] },
    { volKey: 'wtlb1', label: 'Words To Live By', items: [{ id: 'matters-of-the-heart', title: 'Matters of the Heart' }] },
    { volKey: 'blessed', label: 'The Blessed', items: [{ id: 'blessed-are-those-who-seek-me', title: 'Blessed Are Those Who Seek Me' }] },
  ]);
  const ctx = { verseIdOf, votRail };

  describe('placeEndpoint — all endpoint types', () => {
    it('places every VOT type on the top rail', () => {
      const cases = [
        ['letter', { type: 'letter', key: 'letter:the-wide-path:2', letterId: 'the-wide-path' }, 0],
        ['wtlb', { type: 'wtlb', key: 'wtlb:matters-of-the-heart:0', entryId: 'matters-of-the-heart' }, 2],
        ['blessed', { type: 'blessed', key: 'wtlb:blessed-are-those-who-seek-me:0', entryId: 'blessed-are-those-who-seek-me' }, 3],
        ['holy-days', { type: 'holy-days', key: 'wtlb:duty:0', entryId: 'duty', volKey: 'one' }, 1],
        ['study-letter', { type: 'study-letter', key: 'letter:duty:0', letterId: 'duty' }, 1],
        ['journal', { type: 'journal', key: 'journal:the-wide-path:0', entryId: 'the-wide-path' }, 0],
      ];
      for (const row of cases) {
        const name = /** @type {string} */ (row[0]);
        const ep = /** @type {any} */ (row[1]);
        const pos = /** @type {number} */ (row[2]);
        expect(placeEndpoint(ep, ctx), name).toMatchObject({ rail: 'vot', pos });
      }
      expect(VOT_TYPES.size).toBe(6);
    });

    it('returns null — never throws — on malformed or unresolvable endpoints', () => {
      expect(placeEndpoint(null, ctx)).toBeNull();
      expect(placeEndpoint({}, ctx)).toBeNull();
      expect(placeEndpoint({ type: 'bible' }, ctx)).toBeNull();               // no book
      expect(placeEndpoint({ type: 'bible', bookId: 'alpha' }, ctx)).toBeNull(); // no chapter
      expect(placeEndpoint({ type: 'bible', bookId: 'nope', chapter: 1, verse: 1 }, ctx)).toBeNull();
      expect(placeEndpoint({ type: 'letter', letterId: 'deleted-letter' }, ctx)).toBeNull();
      expect(placeEndpoint({ type: 'nonsense', key: 'x:y' }, ctx)).toBeNull();
    });
  });

  describe('buildPersonalGraph', () => {
    const links = [
      { id: 'l1', source: { type: 'bible', key: 'bible:alpha:1:1', bookId: 'alpha', chapter: 1, verse: 1 },
        target: { type: 'letter', key: 'letter:duty:2:10-40', letterId: 'duty' } },
      { id: 'l2', source: { type: 'bible', key: 'bible:alpha:1:1', bookId: 'alpha', chapter: 1, verse: 1 },
        target: { type: 'bible', key: 'bible:beta:2:5', bookId: 'beta', chapter: 2, verse: 5 } },
      { id: 'l3', source: { type: 'letter', key: 'letter:the-wide-path:0', letterId: 'the-wide-path' },
        target: { type: 'wtlb', key: 'wtlb:matters-of-the-heart:0', entryId: 'matters-of-the-heart' } },
      { id: 'l4', source: { type: 'letter', letterId: 'a-letter-that-no-longer-exists' },
        target: { type: 'bible', bookId: 'alpha', chapter: 1, verse: 2 } },
    ];

    it('classifies each link as scripture, volumes, or a bridge between them', () => {
      const g = buildPersonalGraph(links, ctx);
      expect(g.count).toBe(3);
      expect(Array.from(g.kind)).toEqual([2, 0, 1]);   // bridge, scripture, volumes
      expect(Array.from(g.aRail)).toEqual([0, 0, 1]);
      expect(Array.from(g.bRail)).toEqual([1, 0, 1]);
    });

    it('skips unresolvable links and counts them instead of throwing', () => {
      const g = buildPersonalGraph(links, ctx);
      expect(g.skipped).toBe(1);
      expect(g.records.map((r) => /** @type {any} */ (r).id)).toEqual(['l1', 'l2', 'l3']);
    });
  });

  /* ── w3 My Web stream: the correctness pack (REDs first, 2026-10-18) ────────
     Item 25: 23 letter ids are shared between collections (Holy Days carries
     letters from the Volumes; WTLB and The Blessed share entry ids), and the
     bare-id lookup is first-writer-wins, so a link into the later collection
     landed on the earlier one's letter. The endpoint names its collection
     (nav-index writes `collection`, and now `volKey`); the rail resolves that
     scope before the bare id. Item 26: the Study Bible's key fuses
     "<book>-<chapter>" and puts the verse THIRD ("study:matthew-22:11"), and
     the key-only path read the verse slot as the chapter. */
  describe('w3 placement: every endpoint lands on its own letter and verse', () => {
    const shared = buildVotRail([
      { volKey: 'one', label: 'Volume One', items: [{ id: 'intro', title: 'Intro' }, { id: 'duty', title: 'Duty' }] },
      { volKey: 'two', label: 'Volume Two', items: [{ id: 'intro', title: 'Intro (II)' }] },
      { volKey: 'wtlb1', label: 'Words To Live By: Part One', items: [{ id: 'introduction', title: 'Introduction' }] },
      { volKey: 'blessed', label: 'The Blessed', items: [{ id: 'introduction', title: 'Introduction (Blessed)' }] },
      { volKey: 'holydays', label: 'Holy Days', items: [{ id: 'duty', title: 'Duty (Holy Days)' }] },
      { volKey: 'study-lamb-of-god', label: 'The Lamb of God', items: [{ id: 'intro', title: 'Lamb ch1' }] },
    ]);
    const sctx = { verseIdOf, votRail: shared };
    const at = (ep) => { const p = placeEndpoint(ep, sctx); return p && p.pos; };

    it('item 25: a shared id resolves through the collection the endpoint names, not the first writer', () => {
      // nav-index endpoints carry the collection LABEL (and, from w3, its volKey)
      expect(at({ type: 'letter', key: 'letter:intro:0', letterId: 'intro', collection: 'Volume Two' })).toBe(2);
      expect(at({ type: 'letter', key: 'letter:intro:0', letterId: 'intro', volKey: 'two' })).toBe(2);
      expect(at({ type: 'blessed', key: 'wtlb:introduction:0', entryId: 'introduction', collection: 'The Blessed' })).toBe(4);
      // the endpoint's own type names the collection when nothing else does
      expect(at({ type: 'holy-days', key: 'wtlb:duty:0', entryId: 'duty' })).toBe(5);
      expect(at({ type: 'blessed', key: 'wtlb:introduction:0', entryId: 'introduction' })).toBe(4);
      // a study chapter rides its study's segment
      expect(at({ type: 'study-letter', key: 'letter:intro:0', letterId: 'intro', studyId: 'lamb-of-god' })).toBe(6);
      // the first writer still answers an endpoint that names nothing
      expect(at({ type: 'letter', key: 'letter:intro:0', letterId: 'intro' })).toBe(0);
      // a named collection the rail does not hold falls back to the bare id rather than losing the link
      expect(at({ type: 'letter', key: 'letter:duty:0', letterId: 'duty', collection: 'Gone Volume' })).toBe(1);
    });
  });
});

describe('his links, built', () => {
  const g = /** @type {any} */ (globalThis);
  const STUBS = ['LinkStore', 'COLLECTIONS', 'READING_CHAIN', 'colLetterArr', 'colPreface', 'BIBLE_STUDIES'];

  const GRAPH = {
    books: [{ id: 'genesis' }, { id: 'john' }],
    chapters: [[0, 1, 0, 31], [1, 3, 31, 36]],
    votEdges: [{ v: 2, kind: 'footnote', volKey: 'one', letterId: 'one-preface' }],
  };

  beforeEach(() => {
    g.READING_CHAIN = ['one', 'two'];
    g.COLLECTIONS = [
      { volKey: 'one', label: 'Volume One', prefaceGlobal: 'V1_PREFACE' },
      { volKey: 'two', label: 'Volume Two' },
    ];
    g.colLetterArr = (col) => (col.volKey === 'one'
      ? [{ id: 'a-word', title: 'A Word' }, { id: 'shared', title: 'Shared (I)' }]
      : [{ id: 'shared', title: 'Shared (II)' }]);
    g.colPreface = (col) => (col.volKey === 'one' ? { id: 'one-preface', title: 'Preface to Volume One' } : null);
    g.LinkStore = { all: () => [] };
  });
  afterEach(() => { STUBS.forEach((k) => delete g[k]); });

  describe('buildPersonal', () => {
    it('places a shared id in the collection the link names (item 25, end to end)', () => {
      g.LinkStore = { all: () => [{
        id: 's', source: { type: 'bible', bookId: 'genesis', chapter: 1, verse: 1 },
        target: { type: 'letter', key: 'letter:shared:0', letterId: 'shared', collection: 'Volume Two' },
      }] };
      const built = buildPersonal(GRAPH);
      expect(built.graph.bPos[0]).toBe(3);
    });
  });
});

describe('the list of a verse', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const DATA = resolve(here, '../../data');
  const data = runInNewContext(readFileSync(resolve(DATA, 'scripture-web-data.js'), 'utf8') + ';SCRIPTURE_WEB_DATA', {});
  const g = decodeGraph(data);
  const CORPUS_FILES = [
    'volume-one.js', 'volume-two.js', 'volume-three.js', 'volume-four.js', 'volume-five.js',
    'volume-six.js', 'volume-seven.js', 'letters-timothy.js', 'letters-flock.js', 'lords-rebuke.js',
    'wtlb-one.js', 'wtlb-two.js', 'the-blessed.js', 'holy-days.js', 'bible-studies.js',
  ];
  const globals = {};
  for (const f of CORPUS_FILES) runInNewContext(readFileSync(resolve(DATA, f), 'utf8'), globals, { filename: f });
  const corpus = windowCorpus(globals);

  function vid(bookId, ch, v) {
    const bi = g.books.findIndex((b) => b.id === bookId);
    const row = g.chapters.find((c) => c[0] === bi && c[1] === ch);
    return row[2] + v - 1;
  }
  const JOHN_3_16 = vid('john', 3, 16);

  let saved;
  beforeEach(() => {
    saved = { r: globalThis.resolveVerseText };
    globalThis.resolveVerseText = (ep) => 'TEXT ' + ep.bookId + ' ' + ep.chapter + ':' + ep.verse;
  });
  afterEach(() => {
    globalThis.resolveVerseText = saved.r;
  });

  describe('the words (digest item 22)', () => {
    it('a letter opens as its own mode: its title, its collection, the verses it cites', () => {
      const info = ds.describeFound({ kind: 'letter', letterKey: 'two/the-lord-comes-nigh' }, { g, density: 'famous' });
      expect(info.kind).toBe('letter');
      expect(ds.sheetEyebrow(info)).toMatch(/Volumes/);
      expect(info.collectionName).toBe('Volume Two');
      expect(info.verses.length).toBeGreaterThan(0);
      expect(info.endpoint && info.endpoint.type).toBeTruthy();
    });
  });

  describe('verse mode: John 3:16', () => {
    it('lists every verse it is connected to, strongest first, and the Volumes that cite it', () => {
      const m = pm.verseModel(g, JOHN_3_16, { density: 'famous', corpus });
      expect(m.ref.label).toBe('John 3:16');
      expect(m.text).toBe('TEXT john 3:16');
      expect(m.cited.length).toBe(5);
      const { rows, ids } = m.threads;
      expect(rows).toHaveLength(48);
      expect(new Set(ids).size, 'each thread once').toBe(48);
      for (let k = 1; k < rows.length; k++) {
        const a = rows[k - 1], b = rows[k];
        expect(a.votes > b.votes || (a.votes === b.votes && Math.abs(a.otherVerse - a.hereVerse) <= Math.abs(b.otherVerse - b.hereVerse)),
          a.other.label + ' before ' + b.other.label).toBe(true);
      }
      for (const r of rows) expect(r.here.label).toBe('John 3:16');
    });
  });

  describe('shared pieces', () => {
    it('reads the chosen translation when it has the verse, the base when it does not', () => {
      vi.stubGlobal('BIBLE_KJV', { john: { 3: [{ n: 16, text: 'KJV TEXT john 3:16' }] } });
      const ref = { bookId: 'john', chapter: 3, verse: 16 };
      expect(pm.verseText(ref, 'kjv')).toBe('KJV TEXT john 3:16');
      expect(pm.verseText(ref, 'web')).toBe('TEXT john 3:16');
      expect(pm.verseText(ref, 'nkjv')).toBe('TEXT john 3:16');
      vi.stubGlobal('BIBLE_ORIG', { john: { 3: [{ n: 16, text: 'οὕτως γὰρ ἠγάπησεν' }] } });
      expect(pm.verseText(ref, 'orig'), 'beside the Hebrew and Greek the web stays in English').toBe('TEXT john 3:16');
      vi.unstubAllGlobals();
    });
  });
});

describe('what a tap hits', () => {
  // ── a small synthetic graph: 2 books, 4 chapters, 40 verses ─────────────────
  function makeGraph(pairs) {
    const chapters = [[0, 1, 0, 10], [0, 2, 10, 10], [1, 1, 20, 10], [1, 2, 30, 10]];
    const total = 40;
    const chapterOfVerse = new Uint16Array(total);
    for (let ci = 0; ci < chapters.length; ci++) {
      for (let v = 0; v < chapters[ci][3]; v++) chapterOfVerse[chapters[ci][2] + v] = ci;
    }
    const n = pairs.length;
    const from = new Uint16Array(n), to = new Uint16Array(n), votes = new Int16Array(n);
    pairs.forEach((p, i) => { from[i] = p[0]; to[i] = p[1]; votes[i] = p[2] == null ? 30 : p[2]; });
    // one bucket holding everything; tier offsets follow the votes given
    const off20 = pairs.filter((p) => (p[2] == null ? 30 : p[2]) >= 20).length;
    const off10 = pairs.filter((p) => (p[2] == null ? 30 : p[2]) >= 7).length;
    return {
      total, count: n, from, to, votes,
      buckets: [{ off: 0, len: n, off20, off10, segments: 32, chunks: [] }],
      books: [{ id: 'alpha', title: 'Alpha', abbr: 'Alp', start: 0 },
              { id: 'beta', title: 'Beta', abbr: 'Bet', start: 20 }],
    chapters, chapterOfVerse, densityTiers: [20, 7],
      attribution: 'OpenBible.info (CC-BY)', votEdges: [], prophecy: [], votLinks: [], chunkSize: 256,
    };
  }

  const VIEW = (over) => Object.assign({
    width: 1000, height: 600, base: 520, ceil: 480, localize: 0,
    squash: squashFactor(480, 1000), density: 'famous', rulerDepth: 40,
  }, over);

  /**
   * A point exactly ON an arc, at fraction t across the piece of it that is on
   * screen (0 = left edge of that piece, 1 = right edge). Reads the SAME two
   * exports the shader and the picker do — a third copy of the curve here would
   * let pick and draw drift apart while every test stayed green, which is the
   * one thing this file exists to stop.
   *
   * t runs across the VISIBLE piece, not the whole span, because zoomed deep a
   * long arc is hundreds of screens wide and every fraction of its full span but
   * the first fraction of a percent is off screen — sampling the span would test
   * points nobody can tap.
   */
  function pointOnArc(g, cam, view, index, t) {
    // the feet as drawn (each in its verse's cell, by rank) and the curve as
    // drawn (the half-ellipse of the span): exactly the shader's and the picker's
    const { fanA, fanB } = fansOf(g);
    const x0 = footX(cam, view.width, g.from[index], fanA[index]);
    const x1 = footX(cam, view.width, g.to[index], fanB[index]);
    const left = Math.min(x0, x1), right = Math.max(x0, x1);
    const { A } = arcShape((right - left) / 2, view.squash);
    const lo = Math.max(left, 0), hi = Math.min(right, view.width);
    if (!(hi > lo)) return [NaN, NaN];              // nothing of it on screen
    const x = lo + (hi - lo) * t;
    return [x, view.base + (cam.y || 0) - arcHeightAt(x, left, right, A)];
  }

  describe('camera', () => {
    it('round-trips verse <-> x at any zoom', () => {
      const cam = createCamera(31102);
      clampCamera(cam, 1000, 5000);
      zoomAbout(cam, 1000, 500, 200, 5000);
      for (const v of [0, 1234, 20000, 31101]) {
        expect(xToVerse(cam, 1000, verseToX(cam, 1000, v))).toBeCloseTo(v, 6);
      }
    });
  });

  describe('pickArc agrees with the drawn curve', () => {
    const g = makeGraph([[2, 8], [5, 35], [12, 18], [0, 39], [21, 29]]);

    it('finds every arc at every point along it, at overview', () => {
      const cam = createCamera(g.total);
      clampCamera(cam, 1000, 5000);
      const view = VIEW({ localize: localizeFactor(1) });
      for (let i = 0; i < g.count; i++) {
        for (const t of [0.02, 0.15, 0.35, 0.5, 0.65, 0.85, 0.98]) {
          const [px, py] = pointOnArc(g, cam, view, i, t);
          const hit = pickArc(g, cam, view, px, py, 6);
          expect(hit, `arc ${i} at t=${t}`).not.toBeNull();
          expect(hit.distance).toBeLessThan(6);
        }
      }
    });
  });

  describe('focus + ruler picking', () => {
    const g = makeGraph([[2, 8], [5, 35], [12, 18], [0, 39], [21, 29]]);

    it('reads a chapter off the ruler strip and rejects the sky', () => {
      const cam = createCamera(g.total);
      clampCamera(cam, 1000, 5000);
      const view = VIEW();
      const x = verseToX(cam, view.width, 25);
      expect(pickChapter(g, cam, view, x, view.base + 10)).toBe(2);
      expect(pickChapter(g, cam, view, x, 100)).toBe(-1);
    });
  });

  describe('decode', () => {
    it('reconstructs pairs across a tier boundary and builds the verse index', () => {
      // from restarts at the tier boundary — the wrap bug the schema gate caught
      const enc = (nums, Ctor) => {
        const t = new Ctor(nums.length);
        nums.forEach((n, i) => { t[i] = n; });
        const bytes = new Uint8Array(t.buffer);
        let bin = '';
        for (const b of bytes) bin += String.fromCharCode(b);
        return btoa(bin);
      };
      const data = {
        total: 40, count: 4,
        // tier0: from 30, 35 | tier1: from 2, 6  (accumulator resets)
        dfrom64: enc([30, 5, 2, 4], Uint16Array),
        span64: enc([5, 4, 3, 2], Uint16Array),
        votes64: enc([50, 25, 12, 11], Int16Array),
        buckets: [{ off: 0, len: 4, off20: 2, off10: 4, segments: 8, chunks: [] }],
        books: [{ id: 'alpha', title: 'Alpha', abbr: 'Alp', start: 0 }],
        chapters: [[0, 1, 0, 40]],
        densityTiers: [20, 7],
        attribution: 'OpenBible.info (CC-BY)',
      };
      const g = decodeGraph(data);
      expect(Array.from(g.from)).toEqual([30, 35, 2, 6]);
      expect(Array.from(g.to)).toEqual([35, 39, 5, 8]);
      expect(g.chapterOfVerse[39]).toBe(0);
      expect(g.attribution).toContain('OpenBible');
    });

    it('throws on missing data rather than rendering nothing silently', () => {
      expect(() => decodeGraph(null)).toThrow(/missing/);
      expect(() => decodeGraph({ count: 0 })).toThrow(/missing/);
    });
  });
});

describe('a tap on a chosen thread', () => {
  /** Two books, four chapters, 40 verses; one bucket with every pair given. */
  function makeGraph(pairs) {
    const chapters = [[0, 1, 0, 10], [0, 2, 10, 10], [1, 1, 20, 10], [1, 2, 30, 10]];
    const total = 40;
    const chapterOfVerse = new Uint16Array(total);
    for (let ci = 0; ci < chapters.length; ci++) {
      for (let v = 0; v < chapters[ci][3]; v++) chapterOfVerse[chapters[ci][2] + v] = ci;
    }
    const n = pairs.length;
    const from = new Uint16Array(n), to = new Uint16Array(n), votes = new Int16Array(n);
    pairs.forEach((p, i) => { from[i] = p[0]; to[i] = p[1]; votes[i] = 30; });
    return {
      total, count: n, from, to, votes,
      buckets: [{ off: 0, len: n, off20: n, off10: n, segments: 32, chunks: [] }],
      books: [{ id: 'alpha', title: 'Alpha', abbr: 'Alp', start: 0 }, { id: 'beta', title: 'Beta', abbr: 'Bet', start: 20 }],
      chapters, chapterOfVerse, densityTiers: [20, 7], attribution: '', votEdges: [], prophecy: [], votLinks: [], chunkSize: 256,
    };
  }
  const VIEW = (over) => Object.assign({
    width: 1000, height: 600, base: 520, ceil: 480, localize: 0,
    squash: squashFactor(480, 1000), density: 'famous', rulerDepth: 40,
  }, over);
  /** A point on thread `index`, at fraction t of its span (the picker's own curve). */
  function pointOn(g, cam, view, index, t) {
    const { fanA, fanB } = fansOf(g);
    const x0 = footX(cam, view.width, g.from[index], fanA[index]);
    const x1 = footX(cam, view.width, g.to[index], fanB[index]);
    const { A } = arcShape((x1 - x0) / 2, view.squash);
    const x = x0 + (x1 - x0) * t;
    return [x, view.base - arcHeightAt(x, x0, x1, A)];
  }

  // thread 0 runs 2-38 (the wide one), thread 1 runs 5-15 (inside chapter 1 and 2), thread 2 runs 22-28
  const g = makeGraph([[2, 38], [5, 15], [22, 28]]);
  const cam = createCamera(g.total);
  clampCamera(cam, 1000, 5000);

  describe('pickArcs while a line is chosen (A1)', () => {
    it('the chosen thread itself and a lit one stay targets', () => {
      const view = VIEW({ focusArc: 2, focusRange: null, lit: Int32Array.from([0]) });
      const [px, py] = pointOn(g, cam, view, 0, 0.5);
      expect(pickArcs(g, cam, view, px, py, 6, 4).map((h) => h.index)).toEqual([0]);
      const [qx, qy] = pointOn(g, cam, view, 2, 0.5);
      expect(pickArcs(g, cam, view, qx, qy, 6, 4).map((h) => h.index)).toEqual([2]);
    });
  });
});

describe('the filters', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const g = dec.decodeGraph(runInNewContext(readFileSync(resolve(here, '../../data/scripture-web-data.js'), 'utf8') + ';SCRIPTURE_WEB_DATA', {}));
  const pairs = prophecySet(g);
  const masks = (over) => F.filterMasks(g, { ...F.NO_FILTERS, ...over }, pairs);

  afterEach(() => F.setFilterMasks(g, null));

  describe('filters: what each keeps', () => {
    it('nothing on keeps everything and makes no masks', () => {
      expect(F.filtersOn(F.NO_FILTERS)).toBe(false);
      expect(F.filterMasks(g, F.NO_FILTERS, pairs)).toBeNull();
      expect(F.kept(g, 0)).toBe(true);
    });

    it('filters combine: each one narrows', () => {
      const a = masks({ testament: 'on' }).kept, b = masks({ testament: 'on', strength: 'strong' }).kept;
      expect(b).toBeLessThan(a);
      expect(b).toBeGreaterThan(0);
    });
  });
});

describe('a shared place', () => {
  const john = { bookId: 'john', bookTitle: 'John', chapter: 3, verse: 14, label: 'John 3:14' };
  const num = { bookId: 'numbers', bookTitle: 'Numbers', chapter: 21, verse: 9, label: 'Numbers 21:9' };
  /** Two books of one chapter each: Psalms 23 (6 verses), John 3 (36). */
  const g = { books: [{ id: 'psalms', title: 'Psalms', abbr: 'PS' }, { id: 'john', title: 'John', abbr: 'JOHN' }], chapters: [[0, 23, 0], [1, 3, 6]],
    chapterOfVerse: Array.from({ length: 42 }, (_, v) => (v < 6 ? 0 : 1)) };

  describe('a place on the web', () => {
    it('a verse, a chapter and a thread have a name and a link; an app that does not know web= opens the verse', () => {
      const verse = webPlace(g, { kind: 'verse', verse: 6 + 15 }), chapter = webPlace(g, { kind: 'chapter', chapterIndex: 0 });
      expect([verse.name, chapter.name]).toEqual(['John 3:16', 'Psalm 23']);
      expect(webLink(verse)).toBe('https://votreader.github.io/app/scripture-web?p=bible:john:3:16&web=verse');
      expect(webLink(chapter)).toBe('https://votreader.github.io/app/scripture-web?p=bible:psalms:23:1&web=chapter');
      expect(sharedPassageKey(new URL(webLink(verse)).search)).toBe('bible:john:3:16');
      const thread = webPlace(g, { kind: 'arc', from: 9, to: 2, a: john, b: num });   // in the Bible's order, as its card says it
      expect(thread.name).toBe('Numbers 21:9 ↔ John 3:14');
      expect(webLink(thread)).toContain('?p=bible:numbers:21:9&web=verse');
    });
  });
});

describe('the shelves', () => {
  // Genesis of 2 chapters (10 and 5 verses), Obadiah of one (5)
  const BOOKS = [{ id: 'genesis', title: 'Genesis' }, { id: 'obadiah', title: 'Obadiah' }];
  const CHAPTERS = [[0, 1, 0, 10], [0, 2, 10, 5], [1, 1, 15, 5]];
  const cite = (v, letterId) => ({ v, volKey: 'one', letterId, key: 'one/' + letterId, title: letterId.toUpperCase(), at: [{ p: 1 }] });
  const votEdges = [cite(3, 'a'), cite(12, 'a'), cite(12, 'b'), cite(16, 'c'), cite(3, 'd'), cite(3, 'b')].sort((x, y) => x.v - y.v);
  const g = /** @type {any} */ ({
    total: 20, books: BOOKS, chapters: CHAPTERS, votEdges,
    chapterOfVerse: Uint16Array.from({ length: 20 }, (_, v) => (v < 10 ? 0 : v < 15 ? 1 : 2)),
  });
  const votRail = buildVotRail([
    { volKey: 'one', label: 'Volume One', items: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, title: 'Letter ' + id })) },
    { volKey: 'two', label: 'Volume Two', items: [{ id: 'z', title: 'Letter z' }] },
  ]);
  const nodeOf = (id) => votRail.nodes.findIndex((n) => n.title === 'Letter ' + id);
  const underlay = { count: votEdges.length, versePos: Float32Array.from(votEdges, (e) => e.v), votPos: Float32Array.from(votEdges, (e) => nodeOf(e.letterId)), records: votEdges };
  const personal = /** @type {any} */ ({ votRail, underlay, graph: null });

  describe('what a tap on one opens', () => {
    it('a chapter: its stretch and the way into the reader; a book of one chapter is that chapter', () => {
      expect(describeShelf({ chapterIndex: 1 }, g, personal)).toMatchObject({ title: 'Genesis 2', shelf: { rail: 0, lo: 10, hi: 14 }, chapterIndex: 1, rows: [] });
      const one = describeShelf({ book: 1 }, g, personal);
      expect(one).toMatchObject({ chapterIndex: 2, shelf: { rail: 0, lo: 15, hi: 19 } });
      expect(one.endpoint).toMatchObject({ type: 'bible', bookId: 'obadiah', chapter: 1 });
    });
  });
});
