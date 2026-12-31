// @ts-nocheck - store globals stubbed per test
/* r10 (2026-12-25): corpus 90 set the Bible studies right by their books. 287 passages have another key now, and in many others the words stand elsewhere.
   The fixtures hold the marks of a reader who used the studies before it: "More Than a Man" one on every passage whose key is gone and one on every twelfth
   of the others, the other studies some in every chapter, each [old key, start, end, words]. Every one of them has to stand on its words in the studies as they are now,
   found again as the engine finds them after a later edit, but those whose own words the website changed since (the fixture's `since`). */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { studyPlaces, studyMarksMoved, moveStudyMarks } from './study-mark-moves.js';
import { navHandoff } from './nav-handoff.js';
import { placeTarget } from './scroll-place.js';
import { viewOf } from '../../../../../../tools/study-marks-view.mjs';
import { blockId } from './hl-keys.js';
import { refindRange, viewText } from '../renderer/anchor-view.js';

const SRC = resolve('app/src/main/assets/src'), json = (f) => JSON.parse(readFileSync(resolve(f), 'utf8'));
const box = {};
runInNewContext(readFileSync(resolve(SRC, 'data/bible-studies.js'), 'utf8'), box);
const STUDIES = box.BIBLE_STUDIES, PLACES = studyPlaces(STUDIES);
const C89 = json('tools/fixtures/study-marks-c89.json');
const MARKS = [...json('app/src/main/assets/src/utils/study-mark-moves.fixture.json').map(([k, ...m]) => ['letter:' + k, ...m]), ...C89.marks];
/** The words alone; the Name as the books have it now. */
const bare = (t) => String(t).toLowerCase().replace(/jesus/g, 'yahushua').replace(/christ/g, 'messiah').replace(/[^a-z0-9]+/g, '');

/** Every passage of these studies as a mark counts in it: key -> { text, at }. */
function passages(studies) {
  const out = new Map();
  for (const s of studies) for (const c of s.chapters) {
    const add = (list, under) => (list || []).forEach((b, i) => {
      const key = under + blockId(b, i);
      if (b.type === 'prophecy-group') for (const p of ['intro', 'ot', 'nt', 'vot']) add(p === 'intro' ? b.intro : b[p] && b[p].blocks, key + ':' + p + ':');
      else if (b.type !== 'heading') out.set(key, viewOf(b) || { text: b.text || b.caption || '', at: [...(b.text || b.caption || '')].map((_, j) => j) });
    });
    add(c.blocks, 'letter:' + c.id + ':');
  }
  return out;
}
const NOW = passages(STUDIES);
/** What characters start..end of a passage read. */
const drawn = (key, start, end) => { const p = NOW.get(key); return [...p.text].filter((_, i) => p.at[i] >= start && p.at[i] < end).join(''); };
/** What a highlight paints once the engine has found its words again (the website's later edits move them a little). */
const painted = (a) => { const p = NOW.get(a.key), at = refindRange(p, a.start, a.end, a.text); return at ? viewText(p, at.start, at.end) : drawn(a.key, a.start, a.end); };
const byId = (annotations) => { const out = {}; for (const [key, list] of Object.entries(annotations)) for (const a of list) (out[a.groupId] ||= []).push({ key, ...a }); for (const g in out) out[g].sort((a, b) => a.id.length - b.id.length || (a.id < b.id ? -1 : 1)); return out; };

/** The reader's four stores with a highlight, a note, two bookmarks and a link on each mark of the fixtures. */
function library() {
  const annotations = {}, notes = {}, bookmarks = [], links = [];
  MARKS.forEach(([key, start, end, text], i) => {
    (annotations[key] ||= []).push({ id: 'h' + i, groupId: 'g' + i, kind: 'highlight', color: 'yellow', start, end, text, created: 5, updated: 5 });
    notes['g' + i] = { groupId: 'g' + i, keys: [key], body: 'note ' + i, fullText: text, created: 5, updated: 5 };
    bookmarks.push({ id: 'b' + i, hlKey: key + ':' + start + '-' + end, label: text, text, created: 5 }, { id: 'p' + i, hlKey: key, label: 'a paragraph', created: 5 });
    links.push({ id: 'l' + i, source: { type: 'study-letter', key, studyChapterId: key.split(':')[1], start, end, text }, target: { key: 'bible:john:3:16' }, created: 5 });
  });
  return { annotations, notes, bookmarks, links };
}

describe('the marks a reader made in the Bible studies stand on their words after corpus 90', () => {
  const before = library(), after = studyMarksMoved(PLACES, before), marks = byId(after.annotations);

  it('the fixture has a mark on every passage whose key is gone; no gone key is a passage today, and every place in the table is there', () => {
    const gone = [], lost = [];
    for (const s of STUDIES) for (const [k, to] of Object.entries(s.moved || {})) {
      if (!NOW.has('letter:' + k)) gone.push('letter:' + k);
      for (const t of [to].flat(1)) if (typeof t === 'string' && !NOW.has('letter:' + t)) lost.push(k + ' > ' + t);
    }
    expect(gone.length).toBeGreaterThan(280);
    expect(gone.filter((k) => !k.startsWith('letter:odds') && !MARKS.some((m) => m[0] === k))).toEqual([]);
    expect(lost).toEqual([]);
  });

  it('drops none; every highlight covers the words it says it covers, but one whose words left the book', () => {
    expect(Object.keys(marks).length).toBe(MARKS.length);
    const wrong = [];
    for (const list of Object.values(marks)) for (const a of list) if (!a.gone && !C89.since[a.key] && bare(painted(a)) !== bare(a.text)) wrong.push([a.key, a.text, painted(a)]);
    expect(wrong).toEqual([]);
  });

  it('they are his words, and stay his where the book never had them: the source lines and the app\'s own notes that went', () => {
    const name = (/** @type {any[]} */ m) => m[0] + ' ' + m[3], of = (/** @type {number} */ i) => marks['g' + i];
    // one stands in two parts, without "fulfilling", which was not the book's
    expect(MARKS.filter((m, i) => bare(of(i).map((a) => a.text).join('')) !== bare(m[3])).map(name)).toEqual(['letter:lamb-of-god-ch15:7 three days — in the heart of the earth, fulfilling']);
    expect(MARKS.filter((m, i) => of(i).some((a) => a.gone)).map(name)).toEqual([
      'letter:odds-chart-ch1:49 nights in the heart of the earth (Matthew 12:39-40).',
      'letter:lamb-of-god-ch0:5 Firstfruits. The standard traditional account',
      'letter:lamb-of-god-ch1:6 and The Lamb, the New Covenant With Men" - Volume',
      'letter:lamb-of-god-ch9:7 Transgression, and The Word" - Volume Two',
      'letter:lamb-of-god-ch10:7 "I AM RISEN" - Volume Three',
      'letter:lamb-of-god-ch11:16 "Unleavened" - Volume Three',
      'letter:lamb-of-god-ch13:5 Those Who Killed The Messiah, Who Is Called Christ"',
      'letter:lamb-of-god-ch14:4 the Footsteps of The Messiah\'s Passion" - Volume',
    ]);
  });

  it('a note, a bookmark on words and a link go where the highlight went; a bookmark on the paragraph goes with the paragraph', () => {
    MARKS.forEach(([key], i) => {
      const at = marks['g' + i];
      expect(after.notes['g' + i].keys.slice().sort()).toEqual([...new Set(at.map((a) => a.key))].sort());
      expect(after.bookmarks[2 * i].hlKey).toBe(at[0].key + ':' + at[0].start + '-' + at[0].end);
      expect(NOW.has(after.bookmarks[2 * i + 1].hlKey)).toBe(true);
      if (NOW.has(key)) expect(after.bookmarks[2 * i + 1].hlKey).toBe(key);
      expect(after.links[i].source).toMatchObject({ key: at[0].key, studyChapterId: at[0].key.split(':')[1], start: at[0].start, end: at[0].end });
    });
    expect([after.bookmarks.length, after.links.length]).toEqual([before.bookmarks.length, before.links.length]);
  });

  it('a second pass moves nothing', () => {
    const again = studyMarksMoved(PLACES, { ...before, ...after });
    expect([again.moved, again.annotations, again.notes, again.bookmarks, again.links]).toEqual([0, undefined, undefined, undefined, undefined]);
  });

  it('nor does a mark made today: on every passage, the whole of it and its first and last words', () => {
    const annotations = {}, bookmarks = [];
    for (const [key, { text, at }] of NOW) {
      const mark = (a, b) => ({ id: key + a, groupId: key + a, start: at[a], end: at[b - 1] + 1, text: text.slice(a, b), created: 1, updated: 1 });
      if (text.length > 60) annotations[key] = [mark(0, text.length), mark(0, 40), mark(text.length - 40, text.length)];
      bookmarks.push({ id: key, hlKey: key, text: text.slice(0, 44) });
    }
    expect(Object.keys(annotations).length).toBeGreaterThan(2000);
    expect(studyMarksMoved(PLACES, { annotations, bookmarks }).moved).toBe(0);
  });

  it('the marks the reviewers made by hand: a mended name, a passage cut in three, a sentence that went to another chapter', () => {
    const go = (key, start, text) => PLACES.rangesOf('letter:' + key, text, start, start + text.length).map((x) => [x.key.slice(7), x.text]);
    const name = (t) => t.replace('Jesus', 'YahuShua');
    for (const [key, start, text, to] of [
      ['more-than-a-man-ch30:7', 5, 'as they said these things, Jesus Himself stood in the midst of them', 'more-than-a-man-ch30:16'],
      ['more-than-a-man-ch21:16', 688, 'When Jesus had spoken these words, He went out with His disciples over the Brook Kidron', 'more-than-a-man-ch21:17'],
      ['more-than-a-man-ch25:2', 1, 'Then he delivered Him to them to be crucified', 'more-than-a-man-ch24:12'],
      ['more-than-a-man-ch24:9', 1257, 'So they took Jesus and led Him away', 'more-than-a-man-ch25:2'],
    ]) expect(go(key, start, text)).toEqual([[to, name(text)]]);
    expect(go('more-than-a-man-ch29:8', 270, 'Six days shall you labor; the seventh, rest, holy; the seventh, feast')).toEqual([['more-than-a-man-ch29:11', 'Six days shall you labor; the seventh, rest, holy. Six days shall you feast; the seventh, rest, holy']]);
    expect(PLACES.rangesOf('letter:more-than-a-man-ch30:7', 'x', 0, 1520).map((r) => r.key.slice(-5))).toEqual(['30:16', '30:17', '30:18']);
  });
});

/* ── the rules, on a small study: 1:1 was joined to 1:0, 2:0 went to the first chapter, 2:2 was cut in two and a name in it mended, 2:3 held words that are gone ── */
const para = (v, bid) => ({ ...(bid == null ? {} : { bid }), type: 'para', segments: [{ t: 'text', v }] });
const SMALL = () => [{
  id: 's',
  moved: { 's-1:1': ['s-1:0', [0, 40, 21]], 's-2:0': 's-1:5', 's-2:2': ['s-2:7', [0, 11, 0], [12, 5, 12, 8], [17, 20, 20], 's-2:8', [38, 18, 0]], 's-2:3': ['s-2:7', [0, 30, 12, 8, 1]] },
  chapters: [
    { id: 's-1', title: 'One', blocks: [para('The first words, and the words that were a passage of their own.', 0), para('Moved here from the second chapter, as it stands in the book.', 5)] },
    { id: 's-2', title: 'Two', blocks: [para('What the second chapter has left is this one passage.', 1), para('In that day YahuShua stood in the midst.', 7), para('Then He said peace be with you.', 8)] },
  ],
}];
const CUT = 'In that day Jesus stood in the midst. Then He said peace';
const mark = (start, text, id = 'a') => ({ id, groupId: 'g' + id, start, end: start + text.length, text, created: 1, updated: 1 });
const go = (data) => studyMarksMoved(studyPlaces(SMALL()), data);

describe('studyMarksMoved', () => {
  it('goes along with a passage into another chapter', () => {
    const r = go({ annotations: { 'letter:s-2:0': [mark(11, 'from the second chapter')] } });
    expect(r.annotations).toEqual({ 'letter:s-1:5': [{ ...mark(11, 'from the second chapter'), updated: 1.5 }] });
  });
  it('a passage that is the later part of a longer one: the place goes along', () => {
    const r = go({ annotations: { 'letter:s-1:1': [mark(4, 'words that')] } });
    expect(r.annotations['letter:s-1:0'][0]).toMatchObject({ start: 25, end: 35, text: 'words that' });
  });
  it('a mark over a passage that was cut covers each part, in one group, with its note', () => {
    const r = go({ annotations: { 'letter:s-2:2': [mark(0, CUT)] }, notes: { ga: { groupId: 'ga', keys: ['letter:s-2:2'], body: 'n' } } });
    expect(Object.entries(r.annotations).map(([k, l]) => [k, l.map((a) => [a.id, a.groupId, a.text])])).toEqual([
      ['letter:s-2:7', [['a', 'ga', 'In that day YahuShua stood in the midst.']]], ['letter:s-2:8', [['a-2', 'ga', 'Then He said peace']]]]);
    expect(r.notes.ga).toMatchObject({ body: 'n', keys: ['letter:s-2:7', 'letter:s-2:8'] });
  });
  it('words that are gone: to whole words beside them, and the mark keeps his own; no later start moves it again', () => {
    const once = go({ annotations: { 'letter:s-2:3': [mark(3, 'some words')] } }).annotations, [m] = once['letter:s-2:7'];
    expect('In that day YahuShua stood in the midst.'.slice(m.start, m.end)).toBe('YahuShua');
    expect(m).toMatchObject({ text: 'some words', gone: 1 });
    expect(go({ annotations: once }).annotations).toBeUndefined();
  });
  it('a passage known by its words alone opens where they stand now, though its old key is still there', () => {
    const { endOf } = studyPlaces([{ ...SMALL()[0], moved: { 's-2:7': ['s-2:7', [0, 40, 0], 's-2:8', [41, 18, 0]] } }]), at = (/** @type {string} */ text) => endOf({ key: 'letter:s-2:7', text }).key;
    expect(['He said “peace', 'YahuShua stood', 'words mended since', ''].map(at)).toEqual(['letter:s-2:8', 'letter:s-2:7', 'letter:s-2:7', 'letter:s-2:7']);
  });
  it('a link\'s end has its range beside the key, a bookmark in it: both go to the words, and the link to their chapter', () => {
    const r = go({ links: [{ id: 'l', source: { key: 'letter:s-2:0', letterId: 's-2', studyChapterId: 's-2', label: 'Two', start: 11, end: 15, text: 'from' }, target: { key: 'letter:s-1:1', start: 4, end: 9, text: 'words' } }], bookmarks: [{ id: 'b', hlKey: 'letter:s-1:1:4-9', text: 'words' }] });
    expect(r.links[0]).toMatchObject({ source: { key: 'letter:s-1:5', letterId: 's-1', studyChapterId: 's-1', label: 'One', start: 11, end: 15 }, target: { key: 'letter:s-1:0', start: 25, end: 30, text: 'words' } });
    expect(r.bookmarks[0].hlKey).toBe('letter:s-1:0:25-30');
  });
  it('a mark that came in twice (a backup): the newer stays', () => {
    const r = go({ annotations: { 'letter:s-2:0': [mark(11, 'from')], 'letter:s-1:5': [{ ...mark(11, 'from'), color: 'green', updated: 9 }] } });
    expect(r.annotations).toEqual({ 'letter:s-1:5': [{ ...mark(11, 'from'), color: 'green', updated: 9 }] });
  });
  it('a link and a bookmark on words that are gone keep them too, and stay where they were put', () => {
    const e = { key: 'letter:s-2:3', letterId: 's-2', start: 3, end: 13, text: 'some words' };
    const r = go({ links: [{ id: 'l', source: e, target: { key: 'bible:john:3:16' } }], bookmarks: [{ id: 'b', hlKey: 'letter:s-2:3:3-13', text: 'some words' }] });
    expect(r.links[0].source).toMatchObject({ key: 'letter:s-2:7', text: 'some words', gone: 1 });
    expect(r.bookmarks[0]).toMatchObject({ hlKey: 'letter:s-2:7:12-20', text: 'some words', gone: 1 });
    expect(go(r)).toEqual({ moved: 0 });
  });
  it('a whole chapter linked by its first block, which can hold no words, is kept by its first words; a second pass moves nothing', () => {
    const chapters = STUDIES.flatMap((st) => st.chapters), key = (c) => 'letter:' + c.id + ':' + blockId(c.blocks[0], 0);
    const links = chapters.map((c) => ({ id: c.id, source: { key: 'bible:john:3:16' }, target: { type: 'study-letter', key: key(c), studyChapterId: c.id }, created: 5 }));
    const out = studyMarksMoved(PLACES, { links }).links;
    expect(out.filter((l) => !NOW.has(l.target.key)).map((l) => l.target.key)).toEqual([]);
    expect(out.filter((l, i) => l.target.key !== links[i].target.key).length).toBe(49);
    expect(studyMarksMoved(PLACES, { links: out }).links).toBeUndefined();
    const gone = studyMarksMoved(PLACES, { links: [{ ...links[0], target: { key: 'letter:more-than-a-man-ch1:0' } }] }).links;
    expect(gone[0].target.key, 'its first heading is no block of today').toBe(out.find((l) => l.id === 'more-than-a-man-ch1').target.key);
    const picture = chapters.find((c) => !NOW.has(key(c)));
    expect(studyMarksMoved(PLACES, { links: [{ ...links[0], target: { key: key(picture), start: 0, end: 5, text: 'Words' } }] }).links, 'words chosen there stay').toBeUndefined();
  });
  it('leaves a chapter\'s own bookmark, a letter and a verse alone', () => {
    const bookmarks = [{ id: '1', hlKey: 'letter:s-1' }, { id: '2', hlKey: 'letter:unleavened:1' }, { id: '3', hlKey: 'bible:john:3:16' }];
    expect(go({ bookmarks }).bookmarks).toBeUndefined();
  });
});

describe('moveStudyMarks, as the studies land', () => {
  afterEach(() => { delete window.__studyMoved; delete Range.prototype.getClientRects; navHandoff._resetForTests(); document.body.innerHTML = ''; });
  const store = (data, ready = true) => { const s = { data, ready, subs: new Set(), all: () => s.data, records: () => s.data, isReady: () => s.ready, subscribe: (cb) => { s.subs.add(cb); return () => s.subs.delete(cb); }, replaceAll: vi.fn((d) => { s.data = d; }) }; return s; };
  const world = (ann) => ({ BIBLE_STUDIES: SMALL(), AnnotationStore: ann, NoteStore: store({}), BookmarkStore: store([]), LinkStore: store([]) });

  it('writes only the store that changed, once, and notes it in the log: it is no problem to count (Settings)', () => {
    const g = world(store({ 'letter:s-2:0': [mark(11, 'from the second chapter')] }));
    g.DiagnosticLog = { note: vi.fn(), warn: vi.fn() };
    moveStudyMarks(g);
    expect(g.AnnotationStore.replaceAll).toHaveBeenCalledTimes(1);
    expect(g.NoteStore.replaceAll).not.toHaveBeenCalled();
    expect(g.DiagnosticLog.note).toHaveBeenCalledWith('study-marks', 'moved 1');
    expect(g.DiagnosticLog.warn).not.toHaveBeenCalled();
    moveStudyMarks(g);
    expect(g.AnnotationStore.replaceAll).toHaveBeenCalledTimes(1);
  });
  it('waits for a store that is still loading', async () => {
    const late = store(null, false), g = world(late);
    moveStudyMarks(g);
    expect(late.replaceAll).not.toHaveBeenCalled();
    late.data = { 'letter:s-1:1': [mark(4, 'words that')] }; late.ready = true;
    [...late.subs].forEach((cb) => cb());
    await Promise.resolve();
    expect(Object.keys(late.data)).toEqual(['letter:s-1:0']);
    expect(late.subs.size).toBe(0);
  });
  it('a mark or a shared link opened under its old key lands on the passage it has now', () => {
    navHandoff.set('pendingScrollHlKey', 'letter:s-2:0:4-20'); navHandoff.set('pendingScrollFlash', 'letter:s-2:0');
    moveStudyMarks(world(store({})));
    expect([navHandoff.peek('pendingScrollHlKey'), navHandoff.peek('pendingScrollFlash')]).toEqual(['letter:s-1:5', 'letter:s-1:5']);
  });
  it('and one opened after they landed: the passage and its chapter, or the part with the words of a journal\'s passage; the flash goes along', () => {
    const g = world(store({}));
    moveStudyMarks(g);
    navHandoff.set('pendingScrollFlash', 'letter:s-2:0');
    expect(g.__studyPlace({ type: 'study-letter', key: 'letter:s-2:0', letterId: 's-2', studyId: 's', studyChapterId: 's-2' })).toMatchObject({ key: 'letter:s-1:5', letterId: 's-1', studyId: 's', studyChapterId: 's-1' });
    expect(navHandoff.peek('pendingScrollFlash')).toBe('letter:s-1:5');
    expect(g.__studyPlace({ key: 'letter:s-2:2', text: 'He said peace' }).key).toBe('letter:s-2:8');
    expect(g.__studyPlace({ key: 'letter:s-2:2' }).key).toBe('letter:s-2:7');
    for (const e of [{ type: 'bible', bookId: 'john', chapter: 3 }, { key: 'letter:s-1:0' }, null]) expect(g.__studyPlace(e)).toBe(e);
  });
  it('a reading place kept by an old key finds the passage, and the line in it that he left', () => {
    document.body.innerHTML = '<div id="col"><p data-hl-key="letter:s-1:5">Moved here</p></div>';
    const col = document.getElementById('col'), p = col.firstChild;
    p.getBoundingClientRect = () => ({ top: 700, bottom: 760, left: 0, right: 300, width: 300, height: 60 });
    col.getBoundingClientRect = () => ({ top: 0, bottom: 800, left: 0, right: 300, width: 300, height: 800 });
    Range.prototype.getClientRects = () => [{ top: 700, height: 20 }];   // jsdom draws no lines
    const place = { y: 5000, anchorKey: 'letter:s-2:0', anchorOff: 0 };
    expect(placeTarget(col, place).anchored).toBeFalsy();
    const g = world(store({}));
    moveStudyMarks(g);
    window.__studyMoved = g.__studyMoved;
    expect(placeTarget(col, place)).toMatchObject({ y: 700, anchored: true });
    expect([g.__studyMoved('letter:s-1:1', 10), g.__studyMoved('letter:s-1:0', 10)]).toEqual([['letter:s-1:0', 31], ['letter:s-1:0', 10]]);
  });
  // Of 6,067 places in the studies 197 opened more than four lines off: the old key was still there, on other words.
  it('a place kept before the studies were set right follows its words, though its key now holds others; one kept since stays', () => {
    document.body.innerHTML = '<div id="col"><p data-hl-key="k">Other words stand here now</p><p data-hl-key="k2">His line is in this one</p></div>';
    const col = document.getElementById('col'), box = (top, height) => ({ top, bottom: top + height, left: 0, right: 300, width: 300, height });
    col.getBoundingClientRect = () => box(0, 800);
    [...col.children].forEach((p, i) => { p.getBoundingClientRect = () => box([100, 900][i], 200); });
    Range.prototype.getClientRects = function () { return [box(this.startContainer.data.startsWith('His') ? 940 : 120, 20)]; };
    window.__studyMoved = (key, at) => (key === 'k' ? ['k2', at - 30] : [key, at]);
    const place = (line, anchorH = 640) => placeTarget(col, { y: 500, anchorKey: 'k', anchorOff: 60, anchorH, line }).y;
    expect(place(['k', 34, 0])).toBe(940);
    expect(place(['k', 4, 0, 1])).toBe(120);
    expect(place(['k', 34, 0], 200)).toBe(160);   // the paragraph is as it was: so is the place
  });
  it('without the studies it does nothing', () => { expect(() => moveStudyMarks({})).not.toThrow(); });
});
