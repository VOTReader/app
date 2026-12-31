// @ts-nocheck
/**
 * panel-model + describe's words — what the docked panel lists, pinned on the
 * shipped asset and the whole public corpus (no mount): connection mode for
 * Isaiah 7:14 ↔ Matthew 1:23 (arc 43830, cited by the Volumes), John 3:16 in
 * verse mode, a chapter in group mode, a letter in letter mode, and the words
 * digest item 22 fixed (votes not "weight", "1 verse apart", the two-way
 * arrow, the prophecy line).
 *
 * The verse text comes from the app's free-global resolver (resolveVerseText)
 * at render time; it is stubbed per test so the "fills in when the Bible
 * lands" contract (digest B5) is visible: '' before, the words after.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { decodeGraph } from './decode.js';
import { nearbyThreads, threadsTouching, threadsKept, chapterRange } from './pick.js';
import { windowCorpus, endpointFor, letterKeyOf } from './vot-citations.js';
import { rowOf, placeOfRef } from './ref-parse.js';
import * as pm from './panel-model.js';
import * as ds from './describe.js';
import { verseToX, fitPPV, maxZoomFor, END_GUTTER } from './geometry.js';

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
const ISA_7_14 = vid('isaiah', 7, 14);
const MATT_1_23 = vid('matthew-plain', 1, 23);
const JOHN_3_16 = vid('john', 3, 16);
const ARC = 43830;

const arcInfo = () => ds.describeFound(
  { kind: 'arc', hit: { index: ARC, from: g.from[ARC], to: g.to[ARC], votes: g.votes[ARC] } },
  { g, density: 'famous', v: {}, viewFor: () => null },
);

let saved;
beforeEach(() => {
  saved = { r: globalThis.resolveVerseText };
  globalThis.resolveVerseText = (ep) => 'TEXT ' + ep.bookId + ' ' + ep.chapter + ':' + ep.verse;
});
afterEach(() => {
  globalThis.resolveVerseText = saved.r;
});

describe('the words (digest item 22)', () => {
  it('counts in the singular at exactly one', () => {
    expect(ds.plural(1, 'verse apart', 'verses apart')).toBe('1 verse apart');
    expect(ds.plural(5371, 'verse apart', 'verses apart')).toBe('5,371 verses apart');
    expect([1, 2, 3].map(ds.timesWord)).toEqual(['once', 'twice', '3 times']);
  });

  it('a connection reads "A ↔ B", and never its votes or its length in verses', () => {
    const info = arcInfo();
    expect(ARC >= 0 && [g.from[ARC], g.to[ARC]].sort((a, b) => a - b)).toEqual([ISA_7_14, MATT_1_23]);
    expect(ds.connectionTitle(info)).toBe('Isaiah 7:14 ↔ Matthew 1:23');
    expect(ds.connectionMeta(info)).toBe('');
    expect(ds.connectionMeta(info)).not.toMatch(/weight|votes?|↕/);
  });

  it('a prophecy pair opens as a connection with the prophecy line, votes or none', () => {
    const k = g.prophecy.findIndex((p) => Math.min(p.a, p.b) === ISA_7_14);
    expect(k).toBeGreaterThanOrEqual(0);
    const info = ds.describeFound({ kind: 'prophecy', prophecy: k }, { g, density: 'famous' });
    expect(info.kind).toBe('arc');
    expect(info.prophecy).toBe(true);
    expect(info.prophecyIndex).toBe(k);
    expect(ds.connectionTitle(info)).toBe('Isaiah 7:14 ↔ Matthew 1:22-23');
    // Isaiah 7:14 → Matthew 1:22 is not an OpenBible pair: no votes to quote, no arc index
    expect(info.index).toBe(-1);
    expect(ds.connectionMeta(info)).toBe('Prophecy fulfilled');
    expect(ds.summaryOf(info)).toBe('Isaiah 7:14 and Matthew 1:22-23, a prophecy fulfilled.');
  });

  // The data joins each passage's first verse; the study cites passages. Of 133 prophecies 95 lost an end: Micah 5:2 led
  // to "Now after Jesus was born in Bethlehem ..." and not on to "But you, Bethlehem ..." (Matthew 2:1-6).
  it('a prophecy is the passages its study cites, whole: named, read, listed and followed', () => {
    let longer = 0;
    g.prophecy.forEach((p, k) => {
      const info = ds.describeFound({ kind: 'prophecy', prophecy: k }, { g, density: 'famous' });
      const { ends } = pm.connectionModel(g, info, { corpus });
      expect(ends.map((e) => [e.verse, e.ref.label]), 'in canon order, named as the title names them')
        .toEqual(ds.endsOf(info).map((r, i) => [i ? Math.max(p.a, p.b) : Math.min(p.a, p.b), r.label]));
      for (const e of ends) {
        const last = e.ref.end || e.verse;
        expect(e.ref.label).toBe(pm.passageLabel(g, e.verse, last));
        expect(e.text).toBe(pm.passageText(g, e.verse, last));
        expect(last - e.verse, e.ref.label).toBeLessThan(60);
        expect(e.endpoint.verseEnd, 'and opened whole in the reader').toBe(last > e.verse ? e.endpoint.verse + last - e.verse : undefined);
        // each is a passage the study cites, in the prophecy's own part of its chapter
        const cited = pm.letterPassages(g, letterKeyOf(p));
        expect(cited.some((c) => c.verse === e.verse && c.verseEnd === last), e.ref.label).toBe(true);
        if (last > e.verse) longer++;
      }
    });
    expect(longer, 'passages of more than one verse').toBe(131);
    const row = pm.threadsFrom(g, ISA_7_14, ISA_7_14).rows.find((r) => r.other.label === 'Matthew 1:22-23');
    expect(row).toMatchObject({ prophecy: true, otherVerse: MATT_1_23 - 1, other: { verse: 22, end: MATT_1_23 }, here: { label: 'Isaiah 7:14' } });
    // the thread beside it (Matthew 1:23) is no prophecy's own, and names its verse
    expect(ds.connectionTitle(arcInfo())).toBe('Isaiah 7:14 ↔ Matthew 1:23');
  });

  it('a letter opens as its own mode: its title, its collection, the verses it cites', () => {
    const info = ds.describeFound({ kind: 'letter', letterKey: 'two/the-lord-comes-nigh' }, { g, density: 'famous' });
    expect(info.kind).toBe('letter');
    expect(ds.sheetEyebrow(info)).toBe('In the Volumes');
    expect(info.collectionName).toBe('Volume Two');
    expect(info.verses.length).toBeGreaterThan(0);
    expect(info.endpoint && info.endpoint.type).toBeTruthy();
  });

  it('says one count of what a letter cites: the live region and the list header agree (w3 review)', () => {
    const keys = [...new Set(g.votEdges.map((e) => e.key || letterKeyOf(e)))];
    let differed = 0, noted = 0;
    for (const key of keys) {
      const info = ds.describeFound({ kind: 'letter', letterKey: key }, { g, density: 'famous' });
      if (!info) continue;
      const rows = pm.letterRows(g, key), n = rows.length, note = rows.some((r) => r.note);
      if (note) noted++;
      if (info.verses.length !== n) differed++;
      expect(ds.summaryOf(info), key).toBe(info.title + ', ' + ds.plural(n, 'verse', 'verses') + (note ? '.' : ' it cites.'));
    }
    // the review's case is real: counting distinct first verses undercounts the passages listed
    expect(differed).toBeGreaterThan(0);
    expect(noted, 'the Matthew study sets letters beside verses they do not cite (matthew-10)').toBeGreaterThan(20);
  });
});

describe('connection mode: Isaiah 7:14 ↔ Matthew 1:23', () => {
  it('both ends in canon order with their full text, read when asked', () => {
    globalThis.resolveVerseText = undefined;
    const before = pm.connectionModel(g, arcInfo(), { density: 'famous', corpus });
    expect(before.ends.map((e) => e.text)).toEqual(['', '']);
    globalThis.resolveVerseText = (ep) => 'TEXT ' + ep.bookId + ' ' + ep.chapter + ':' + ep.verse;
    const m = pm.connectionModel(g, arcInfo(), { density: 'famous', corpus });
    expect(m.ends.map((e) => e.ref.label)).toEqual(['Isaiah 7:14', 'Matthew 1:23']);
    expect(m.ends[0].text).toBe('TEXT isaiah 7:14');
    expect(m.ends[1].endpoint).toMatchObject({ type: 'bible', chapter: 1, verse: 23 });
  });

  it('CITED IN THE VOLUMES: one entry per place and per excerpt, each opening its letter', () => {
    const { cited } = pm.connectionModel(g, arcInfo(), { density: 'famous', corpus });
    expect(cited.length).toBe(12);
    const keys = cited.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    const words = cited.filter((c) => c.excerpt).map((c) => c.letterKey + '|' + c.excerpt);
    expect(new Set(words).size).toBe(words.length);
    for (const c of cited) {
      expect(c.title).toBeTruthy();
      expect(c.collectionName).toBeTruthy();
      expect(c.cites).toMatch(/^(Isaiah 7:14|Matthew 1:23|Matthew 1:2\d-\d+|Isaiah 7:\d+-\d+)/);
      expect(c.endpoint).toBeTruthy();
    }
  });

  it('frames both feet across 80 % of the canvas area', () => {
    const f = pm.connectionFrame(ISA_7_14, MATT_1_23);
    const span = MATT_1_23 + 1 - ISA_7_14;
    expect(f.x1 - f.x0).toBeCloseTo(span / 0.8, 6);
    expect((f.x0 + f.x1) / 2).toBeCloseTo((ISA_7_14 + MATT_1_23 + 1) / 2, 6);
    // neighbours keep their chapter's context instead of driving to the zoom ceiling
    const n = pm.connectionFrame(100, 101);
    expect(n.x1 - n.x0).toBeCloseTo(pm.MIN_FRAME / 0.8, 6);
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

  it('a run of verses is read whole, and lists what any of them is connected to', () => {
    const m = pm.verseModel(g, JOHN_3_16, { density: 'famous', corpus, verseEnd: JOHN_3_16 + 2 });
    expect(m.text).toBe('16 TEXT john 3:16 17 TEXT john 3:17 18 TEXT john 3:18');
    expect(m.threads.rows.length).toBeGreaterThan(48);
    expect(new Set(m.threads.rows.map((r) => r.here.label)).size).toBe(3);
  });
});

describe('the words of a verse and of the path', () => {
  it('the head over the connected verses, the ways to one, and a stop kept before 12-23', () => {
    expect(ds.connectedWords(1234)).toBe('Connected verses · 1,234');
    expect(ds.connectedWords(0)).toBe('Connected verses');
    expect(ds.connectedWords(5, 1048), 'the filters hide the rest').toBe('Connected verses · 5 of 1,048');
    expect(ds.connectedWords(0, 48)).toBe('Connected verses · 0 of 48');
    expect([ds.connectionsText(1), ds.connectionsText(1234), ds.connectionsText(0, 1), ds.connectionsText(5, 48)])
      .toEqual(['1 connection', '1,234 connections', '0 of 1 connection', '5 of 48 connections']);
    expect(ds.goToVerseLabel('Go to this verse', 'Luke 1:31')).toBe('Go to this verse: Luke 1:31');
    expect(ds.backToLabel('Isaiah 7:14')).toBe('Back to Isaiah 7:14');
    expect(ds.stopName({ label: 'Isaiah 7:14' })).toBe('Isaiah 7:14');
    expect(ds.stopName({ label: ds.WHOLE_WEB })).toBe('Whole web');
    expect(ds.stopName({})).toBe('');
  });
});

describe('group mode', () => {
  it('a chapter lists its threads, and fills about 70 % of the frame', () => {
    const ci = g.chapterOfVerse[ISA_7_14];
    const [lo, hi] = [g.chapters[ci][2], g.chapters[ci][2] + g.chapters[ci][3] - 1];
    // 65 arcs and the two prophecies fulfilled that are none (Isaiah 7:14 to Matthew 1:18 and 1:22)
    const { rows, ids } = pm.threadsFrom(g, lo, hi, 'famous');
    expect(rows).toHaveLength(67);
    expect(rows[0].other.label).toBe('Matthew 1:23');
    expect(rows.filter((r) => r.prophecy).map((r) => r.other.label).sort()).toEqual(['John 1:14', 'Matthew 1:18', 'Matthew 1:22-23']);
    expect(ids.filter((i) => i >= g.count)).toHaveLength(2);
    expect(ds.describeFound({ kind: 'chapter', chapterIndex: ci }, { g, density: 'famous', v: {}, viewFor: () => null }).connections, 'counted as listed').toBe(67);
    expect(pm.chapterName(g, ci)).toBe('Isaiah 7');
    const f = pm.chapterFrame(g, ci);
    expect((hi + 1 - lo) / (f.x1 - f.x0)).toBeCloseTo(0.7, 6);
  });

  // The List read the OpenBible threads alone: Genesis 3 said 178 where its card says 179, and in 115 chapters the
  // prophecies that are no such thread were missing, gold on the web beside it.
  it('the List of a chapter holds what its card counts, prophecies and all, at either strength', () => {
    const sorted = (/** @type {number[]} */ ids) => [...ids].sort((a, b) => a - b);
    let more = 0;
    for (let ci = 0; ci < g.chapters.length; ci += 1) {
      const [lo, hi] = chapterRange(g, ci);
      if (!g.prophecy.some((p) => [p.a, p.b].some((v) => v >= lo && v <= hi))) continue;
      const all = threadsTouching(g, lo, hi, 'famous');
      expect(sorted(nearbyThreads(g, lo, hi, 'famous')), pm.chapterName(g, ci)).toEqual(sorted(all));
      expect(sorted(nearbyThreads(g, lo, hi, 'essential')), pm.chapterName(g, ci)).toEqual(sorted(threadsKept(g, all, 'essential')));
      more += Number(all.some((i) => i >= g.count));
    }
    expect(more).toBe(115);
  });

});

describe('letter mode', () => {
  it('lists the verses a letter cites, each with its text and reader endpoint', () => {
    const rows = pm.letterRows(g, 'two/the-lord-comes-nigh');
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.map((r) => r.label)).toContain('Matthew 1:23');
    for (const r of rows) {
      // a run of verses is read whole, each with its number
      expect(r.text).toMatch(r.verseEnd > r.verse ? /^\d+ TEXT .* \d+ TEXT / : /^TEXT /);
      expect(r.endpoint.type).toBe('bible');
      expect(r.endpoint.verseEnd).toBe(r.verseEnd > r.verse ? r.endpoint.verse + r.verseEnd - r.verse : undefined);
      expect(r.label).not.toMatch(/[–—]/);
    }
  });
});

describe('a letter on the web', () => {
  it('has a bead for each passage it cites, by its place in the list, and no thread', () => {
    const p = pm.letterPicture(g, 'two/the-lord-comes-nigh'), rows = pm.letterRows(g, 'two/the-lord-comes-nigh');
    expect(p.ids).toBeNull();
    expect(p.stops.map((s) => [s.id, s.verse, s.verseEnd, s.kind])).toEqual(rows.map((r, i) => [i, r.verse, r.verseEnd, 'cite']));
    expect(pm.letterPicture(g, 'no/such').stops).toEqual([]);
  });
});

describe('a corpus thread opens its letter AT the citing paragraph (B4, item 15)', () => {
  it('names the collection as a reader knows it and keys the paragraph of the citing site', () => {
    const edge = g.votEdges.find((e) => e.key === 'two/the-lord-comes-nigh' && e.at && e.at[0] && e.at[0].p > 0)
      || g.votEdges.find((e) => e.letterId && e.at && e.at[0] && e.at[0].p > 0);
    const cite = ds.citationOfEdge(edge, null);
    expect(cite.collectionName).not.toBe(edge.volKey);
    expect(cite.paragraph).toBe(edge.at[0].p);
    const ep = endpointFor(cite);
    expect(ep.key).toBe('letter:' + edge.letterId + ':' + edge.at[0].p);
    expect(ep.collection).toBe(cite.collectionName);
  });
});

/* 1,101 of My Web's 2,710 threads go to a passage of several verses, and each was named, read and opened by its first
   verse alone: Matthew 5:23 over a letter that "cites Matthew 5:23-24". */
describe("one of Timothy's notes on My Web goes to the whole passage its letter cites", () => {
  const note = (/** @type {any} */ e) => ds.describeFound({ kind: 'underlay', index: 0 }, { g, density: 'famous', personal: {
    underlay: { records: [e], versePos: [e.v], votPos: [0] }, votRail: { nodes: [{ title: e.title }], segments: [], total: 1 } } });
  it('its name, its words, the reader and the way to it', () => {
    const e = g.votEdges.find((/** @type {any} */ x) => x.v === vid('matthew-plain', 5, 23) && x.at[0].ve === x.v + 1);
    const d = note(e), { ends: [end], cited } = pm.myThreadModel(g, d, { corpus });
    expect([ds.connectionTitle(d), d.source.label]).toEqual(['Matthew 5:23-24 ↔ ' + e.title, 'Matthew 5:23-24']);
    expect(end).toMatchObject({ verse: e.v, verseEnd: e.v + 1, ref: { label: 'Matthew 5:23-24' }, endpoint: { verse: 23, verseEnd: 24 } });
    expect(end.text).toBe('23 TEXT matthew-plain 5:23 24 TEXT matthew-plain 5:24');
    expect(cited[0]).toMatchObject({ letterKey: letterKeyOf(e), cites: 'Matthew 5:23-24' });
  });
  // the Holy Days hold letters of the Volumes, and the verse's places name such a letter by its Volume
  it('and to its letter first, also where the thread goes to that letter among the Holy Days', () => {
    for (const [book, ch, v] of /** @type {[string, number, number][]} */ ([['isaiah', 58, 13], ['matthew-plain', 16, 6], ['romans', 6, 23]])) {
      const e = g.votEdges.find((/** @type {any} */ x) => x.v === vid(book, ch, v) && letterKeyOf(x).startsWith('holydays/'));
      expect(pm.myThreadModel(g, note(e), { corpus }).cited[0].title).toBe(e.title);
    }
  });
  it('of one verse, that verse', () => {
    const e = g.votEdges.find((/** @type {any} */ x) => x.v === JOHN_3_16 && !(x.at[0].ve > x.v));
    expect(pm.myThreadModel(g, note(e), { corpus }).ends[0]).toMatchObject({ verseEnd: undefined, text: 'TEXT john 3:16', endpoint: { verse: 16, verseEnd: undefined } });
  });
});

describe('shared pieces', () => {
  it('passage labels take an ASCII hyphen', () => {
    expect(pm.passageLabel(g, JOHN_3_16, JOHN_3_16 + 2)).toBe('John 3:16-18');
    expect(pm.passageLabel(g, JOHN_3_16)).toBe('John 3:16');
  });

  // Go to said "Matthew 5-7" and the card it opened "Matthew 5:1-7:29"
  it('whole chapters are named by their numbers, as the go-to names them', () => {
    for (const [title, chapter, chapterEnd, name] of /** @type {[string, number, number, string][]} */ ([['Matthew', 5, 7, 'Matthew 5-7'], ['Psalms', 120, 134, 'Psalms 120-134']])) {
      const at = placeOfRef(g, { kind: 'ref-bible', bookId: g.books.find((/** @type {any} */ b) => b.title === title).id, chapter, chapterEnd });
      expect(at.label).toBe(name);
      expect(pm.passageLabel(g, at.lo, at.hi)).toBe(at.label);
      expect(pm.passageLabel(g, at.lo, at.hi - 1), 'all but a verse').toMatch(/:1-\d+:\d+$/);
    }
  });

  it('the panel credits the cross-reference data (CC-BY)', () => {
    expect(g.attribution).toMatch(/OpenBible\.info/);
    expect(g.attribution).toMatch(/CC-BY/);
  });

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

  it('the Septuagint\u2019s reader: another Bible\u2019s words by its name, and what stands for a verse that is nobody\u2019s', () => {
    vi.stubGlobal('TRANSLATION_OPTIONS', [{ id: 'nkjv', label: 'NKJV' }, { id: 'kjv', label: 'KJV' }, { id: 'lxx', label: 'LXX', ot: true, desc: 'Septuagint — in English' }]);
    vi.stubGlobal('StateStore', { get: () => ({ settings: { translation: 'lxx', bibleBefore: 'kjv' } }) });
    vi.stubGlobal('BIBLE_KJV', { john: { 3: [{ n: 16, text: 'kjv 16' }, { n: 17, text: 'kjv 17' }] } });
    vi.stubGlobal('BIBLE_LXX', { jeremiah: { 33: [{ n: 13, text: 'lxx 13' }] } });
    const JER = vid('jeremiah', 33, 13), text = (from, to) => pm.passageText(g, from, to, 'lxx');
    expect([text(JOHN_3_16, JOHN_3_16), text(JOHN_3_16, JOHN_3_16 + 1)]).toEqual(['(KJV) kjv 16', '(KJV) 16 kjv 16 17 kjv 17']);
    expect(pm.passageText(g, JOHN_3_16, undefined, 'lxx', true), 'for what names them itself').toBe('kjv 16');
    expect([text(JER, JER), text(JER, JER + 1), text(JER + 1, JER + 1), text(JER + 1, JER + 3)]).toEqual(['lxx 13', '13 lxx 13', 'Not in the Septuagint', 'Not in the Septuagint']);
    expect(pm.verseText({ bookId: 'jeremiah', chapter: 33, verse: 14 }, 'lxx'), 'no words, and never the NKJV\u2019s').toBe('');
    vi.unstubAllGlobals();
  });

  it('a verse his Bible leaves out says whose words it has, on the card and in Go to; what is sent has the words alone', () => {
    globalThis.BIBLE_BSB = { mark: { 9: [43, 45].map((n) => ({ n, text: 'BSB ' + n })) } };
    const at = vid('mark', 9, 43);
    try {
      expect(pm.passageText(g, at + 1, undefined, 'bsb')).toBe('(NKJV) TEXT mark 9:44');
      expect(pm.passageText(g, at, at + 2, 'bsb')).toBe('43 BSB 43 44 (NKJV) TEXT mark 9:44 45 BSB 45');
      expect(rowOf(g, { kind: 'verse', lo: at + 1, hi: at + 1, label: 'Mark 9:44' }, 'bsb').text).toBe('(NKJV) TEXT mark 9:44');
      expect(pm.passageText(g, at, at + 2, 'bsb', true)).toBe('43 BSB 43 44 TEXT mark 9:44 45 BSB 45');
      expect(pm.passageText(g, at + 1), 'no Bible chosen').toBe('TEXT mark 9:44');
    } finally { delete globalThis.BIBLE_BSB; }
  });
});

/* What the panel opens, framed in the view it leaves (web-frame areaOf): no slack, no dive, the
   view is all there is. PC 1600x900 with a 640 px panel, and a phone on its side. */
describe('framing under the camera clamp: landingOf and frameHolds', () => {
  const T = g.total, W = 960;
  const fit = fitPPV({ total: T }, W);
  const cap = maxZoomFor(T, W);
  const land = (cam, target, w = W) => pm.landingOf(cam, w, target, maxZoomFor(T, w));
  const at = (cam, target, x) => verseToX(land(cam, target), W, x);

  it('landingOf is flyTo\'s maths: the view\'s centre, the zoom held to [fit, cap], then the clamp', () => {
    const cam = { x: 15000, ppv: 1, total: T };
    expect(at(cam, { x: 15000 }, 15000)).toBeCloseTo(W / 2, 6);
    expect(land(cam, { x: 15000, zoom: 0.5 }).ppv).toBeCloseTo(fit, 9);
    expect(land(cam, { x: 15000, zoom: cap * 2 }).ppv).toBeCloseTo(fit * cap, 6);
    expect(cam).toEqual({ x: 15000, ppv: 1, total: T }); // a copy: the camera is not moved
  });

  it('at either end of the canon its first or last verse stops at the gutter, at the reader\'s zoom', () => {
    const cam = { x: 15000, ppv: 1, total: T };
    expect(at(cam, { x: T - 0.5 }, T)).toBeCloseTo(W * (1 - END_GUTTER), 6);
    expect(at(cam, { x: 0.5 }, 0)).toBeCloseTo(W * END_GUTTER, 6);
    expect(land(cam, { x: T - 0.5 }).ppv).toBe(1);
  });

  it('what the panel opens from the overview keeps the overview\'s zoom and stands in the view', () => {
    const over = { x: T / 2, ppv: fit, total: T };
    for (const v of [JOHN_3_16, vid('revelation', 21, 4), T - 1]) {
      const c = land(over, { x: v + 0.5 });
      expect(c.ppv).toBeCloseTo(fit, 12);
      expect(verseToX(c, W, v + 0.5)).toBeGreaterThan(0);
      expect(verseToX(c, W, v + 0.5)).toBeLessThan(W);
    }
    const deep = { x: JOHN_3_16, ppv: 0.286, total: T };
    expect(at(deep, { x: JOHN_3_16 + 0.5 }, JOHN_3_16 + 0.5)).toBeCloseTo(W / 2, 6);
  });

  it('frameHolds: every thread frames whole, Genesis to Revelation too', () => {
    const cam = { x: T / 2, ppv: fit, total: T };
    for (const [a, b] of [[ISA_7_14, MATT_1_23], [ISA_7_14, T - 30], [60, T - 200], [0, T - 1]]) {
      expect(pm.frameHolds(cam, W, pm.connectionFrame(a, b), a, b, cap), a + ' to ' + b).toBe(true);
    }
  });

  it('a thread inside the canon frames with both feet a tenth of the view in, PC and phone', () => {
    for (const [a, b] of [[vid('ruth', 1, 1), vid('john', 3, 16)], [ISA_7_14, MATT_1_23]]) {
      for (const w of [960, 511 * 2.6]) {
        const c = land({ x: T / 2, ppv: fitPPV({ total: T }, w), total: T }, pm.connectionFrame(a, b), w);
        for (const v of [a, b]) {
          const f = verseToX(c, w, v + 0.5) / w;
          expect(f, w + ': verse ' + v).toBeGreaterThanOrEqual(0.09);
          expect(f, w + ': verse ' + v).toBeLessThanOrEqual(0.91);
        }
      }
    }
  });
});
