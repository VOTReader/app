// @ts-nocheck
/* Marks, notes, bookmarks and links a reader made stay on their words when a text is set right, a passage gets another id, or a key is unknown. */
import 'fake-indexeddb/auto';
import { describe, it, expect, afterEach, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { render, cleanup } from '@testing-library/react';
import React from 'react';
import { Blob as NodeBlob } from 'node:buffer';
import { studyPlaces, studyMarksMoved, moveStudyMarks } from './study-mark-moves.js';
import { navHandoff } from './nav-handoff.js';
import { placeTarget } from './scroll-place.js';
import { viewOf } from '../../../../../../tools/study-marks-view.mjs';
import { blockId, keyIdOf, sharedIdOf, entryHlBase, blockIndexOf, keyReadingPlace } from './hl-keys.js';
import { refindRange, viewText } from '../renderer/anchor-view.js';
import { COL_BY_KEY, findEntryContext } from '../data/scripture-resolution.js';
import { introductionPlaces, moveIntroductionMarks } from './introduction-marks.js';
import { formatBDomText, formatBRefScan } from './format-b-dom-text.js';
import { placeInMended } from './verse-was.js';
import { placeOnPage } from './verse-beside.js';
import { resolveAnchor } from '../renderer/anchor-resolve.js';
import { TAKEN, unmend } from '../../../../../../tools/bible-mends.mjs';
import { inTheApp, translationLines } from '../../../../../../tools/translation-lines.js';
import { marksWholeVerse } from './whole-verse.js';
import { buildV3Manifest, applyV3 } from './backup.js';
import { writeContainer, readContainer } from './backup-container.js';
import { validateStorePayload, validateImportEnvelope, validateMediaRecord } from './import-validators.js';
import { mergeBackup, backupStoresOf } from './backup-merge.js';
import { answersSaved, answersIsTopicKey } from './answers-extras.js';
import { IDBAdapter } from '../stores/idb-adapter.js';
import { hydrateAllStores } from '../stores/cached-store.js';
import { JournalMediaStore } from '../stores/journal-media-store.js';
import { AnnotationStore } from '../stores/annotation-store.js';
import { NoteStore } from '../stores/note-store.js';
import { BookmarkStore } from '../stores/bookmark-store.js';
import { LinkStore } from '../stores/link-store.js';
import { mergeAnnotationsStore, mergeMapStore, mergeArrayStore, mergeListStore } from '../stores/store-merge.js';
import { remapCorpusMarkData } from '../stores/corpus-mark-remap.js';
import { MARK_SHIFTS } from '../stores/mark-shifts.js';

describe('the Bible studies', () => {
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
});

describe('the introductions', () => {
  const g = globalThis, had = {}, BOOKS = { wtlb1: 'WTLB_ONE', wtlb2: 'WTLB_TWO', blessed: 'THE_BLESSED' };
  /** What a page of each draws. */ const drawn = {};
  const keyIn = (book, n) => 'wtlb:' + (book === 'wtlb1' ? '' : book + '-') + 'introduction:' + n;
  /** Words of paragraph n that only this book has there, as a selection takes them. */
  const pick = (book, n) => { const t = drawn[book][n], start = Math.min(3, t.length - 8); return { start, end: Math.min(t.length, start + 60), text: t.slice(start, start + 60) }; };
  const SPOTS = [...[0, 1, 2].map((n) => ['wtlb1', n]), ...[0, 1, 2, 3, 4, 5, 6, 7].map((n) => ['wtlb2', n]), ['blessed', 0]];

  beforeAll(() => {
    const box = {};
    for (const f of ['wtlb-one', 'wtlb-two', 'the-blessed']) runInNewContext(readFileSync(resolve('app/src/main/assets/src/data', f + '.js'), 'utf8'), box);
    for (const [volKey, name] of Object.entries(BOOKS)) {
      had[name] = g[name]; g[name] = box[name];
      const ps = box[name].find((e) => e.id === 'introduction').paragraphs, refs = formatBRefScan(ps, false).perParagraph;
      drawn[volKey] = ps.map((p, i) => formatBDomText(p.text, { refs: refs[i] }));
    }
  });
  afterAll(() => { for (const k in had) if (had[k] === undefined) delete g[k]; else g[k] = had[k]; });

  /** The stores as they were: everything under the one key. A highlight, a note, a bookmark on words and both kinds of link end on each paragraph of the three. */
  function library() {
    const annotations = {}, notes = {}, bookmarks = [], links = [], john = { type: 'bible', key: 'bible:john:3:16', bookId: 'john', chapter: 3, verse: 16 };
    for (const [book, n] of SPOTS) {
      const at = pick(book, n), key = 'wtlb:introduction:' + n, id = book + n, col = COL_BY_KEY.get(book);
      (annotations[key] ||= []).push({ id: 'h' + id, groupId: 'g' + id, kind: 'highlight', color: 'green', ...at, created: 5, updated: 5 });
      notes['g' + id] = { groupId: 'g' + id, keys: [key], body: 'note ' + id, fullText: at.text, created: 5, updated: 5 };
      bookmarks.push({ id: 'b' + id, hlKey: key + ':' + at.start + '-' + at.end, label: at.text, text: at.text, created: 5 });
      // the end words were selected for: always Part One's screen; the end that was gone to: its own
      links.push({ id: 'l' + id, source: { type: 'wtlb', key, letterId: 'introduction', entryId: 'introduction', screen: 'wtlb-one-entry', collection: 'Words To Live By: Part One', volKey: 'wtlb1', ...at }, target: john, created: 5 });
      links.push({ id: 't' + id, source: john, target: { type: col.kind, key, entryId: 'introduction', screen: col.letterScreen, collection: col.label, volKey: book, label: 'Introduction', preview: '' }, created: 5 });
    }
    bookmarks.push({ id: 'page', hlKey: 'wtlb:introduction', label: 'Introduction', created: 5 });
    annotations['wtlb:devotion:0'] = [{ id: 'other', groupId: 'other', kind: 'highlight', start: 0, end: 4, text: 'What', created: 5 }];
    return { annotations, notes, bookmarks, links };
  }

  describe('the marks of three Introductions go each to its own book', () => {
    it('every one stands on its words, in the book it was made in, and none is lost', () => {
      const before = library(), after = studyMarksMoved(introductionPlaces(), before);
      for (const [book, n] of SPOTS) {
        const id = book + n, key = keyIn(book, n), at = pick(book, n), col = COL_BY_KEY.get(book);
        expect(after.annotations[key].filter((a) => a.id === 'h' + id), id).toHaveLength(1);
        expect(drawn[book][n].slice(at.start, at.end)).toBe(after.annotations[key].find((a) => a.id === 'h' + id).text);
        expect((after.notes['g' + id]).keys, id).toEqual([key]);
        expect(after.bookmarks.find((b) => b.id === 'b' + id).hlKey).toBe(key + ':' + at.start + '-' + at.end);
        const says = { key, screen: col.letterScreen, volKey: book, collection: col.label, type: col.kind };
        expect(after.links.find((l) => l.id === 'l' + id).source, id).toMatchObject({ ...says, start: at.start, text: at.text });
        expect(after.links.find((l) => l.id === 't' + id).target, id).toMatchObject(says);
      }
      expect(Object.values(after.annotations).flat()).toHaveLength(SPOTS.length + 1);
      expect(after.bookmarks).toHaveLength(before.bookmarks.length);
      expect(after.links).toHaveLength(before.links.length);
    });

    it('a bookmark on the whole page has no words and stays with Part One; other keys are not touched', () => {
      const before = library(), after = studyMarksMoved(introductionPlaces(), before);
      expect(after.bookmarks.find((b) => b.id === 'page')).toBe(before.bookmarks.at(-1));
      expect(after.annotations['wtlb:devotion:0']).toBe(before.annotations['wtlb:devotion:0']);
    });

    it('a second pass, on this phone or another, moves nothing', () => {
      const before = library(), once = { ...before, ...studyMarksMoved(introductionPlaces(), before) };
      expect(studyMarksMoved(introductionPlaces(), once)).toEqual({ moved: 0 });
    });

    it('words that stand in two of them stay with Part One, unless the link says which book was opened', () => {
      const { rangesOf, endOf } = introductionPlaces(), t = 'The Lord', e = { key: 'wtlb:introduction:0', text: t };
      expect(rangesOf(e.key, t, 900, 908)).toBe(null);
      expect(endOf(e)).toBe(e);
      expect(endOf({ ...e, type: 'blessed', screen: 'blessed-entry' }).key).toBe('wtlb:blessed-introduction:0');
      expect(rangesOf('wtlb:introduction:12', 'x', 0, 1)).toBe(null);   // no book has it: as it is
      expect(rangesOf('wtlb:devotion:0', 'What', 0, 4)).toBe(null);
    });

    it('what is marked `gone` (its words left the book: study-mark-moves.js) stays where it is, on every pass', () => {
      const at = pick('wtlb2', 5), gone = (/** @type {any} */ x) => ({ ...x, gone: 1 }), key = 'wtlb:introduction:5', end = { type: 'wtlb', key, entryId: 'introduction', ...at };
      const data = { annotations: { [key]: [gone({ id: 'h', groupId: 'g', kind: 'highlight', ...at })] }, notes: {}, bookmarks: [], links: [{ id: 'l', source: gone(end), target: { type: 'bible', key: 'bible:john:3:16' } }] };
      expect(studyMarksMoved(introductionPlaces(), data)).toEqual({ moved: 0 });
      expect(introductionPlaces().endOf(end).key).toBe('wtlb:wtlb2-introduction:5');
    });

    it('a mark whose place is off goes by its words', () => {
      const at = pick('blessed', 0), { rangesOf } = introductionPlaces();
      expect(rangesOf('wtlb:introduction:0', at.text, at.start + 40, at.end + 40)[0].key).toBe('wtlb:blessed-introduction:0');
    });
  });

  describe('when it runs', () => {
    const NAMES = ['AnnotationStore', 'NoteStore', 'BookmarkStore', 'LinkStore'];
    /** The four stores over `data`, and the letters' store. */
    function phone(data, loaded) {
      const w = { data, __votCorpus: { loaded, subs: new Set(), subscribe(f) { this.subs.add(f); return () => this.subs.delete(f); }, land() { this.loaded = true; this.subs.forEach((f) => f()); } } };
      ['annotations', 'notes', 'bookmarks', 'links'].forEach((n, i) => { w[NAMES[i]] = { [n === 'bookmarks' ? 'records' : 'all']: () => w.data[n], replaceAll: vi.fn((x) => { w.data[n] = x; }) }; });
      return w;
    }
    afterEach(() => vi.restoreAllMocks());
    it('once the letters have landed, and again after a backup from before came in', () => {
      const w = phone(library(), false);
      moveIntroductionMarks(w);
      expect(w.AnnotationStore.replaceAll).not.toHaveBeenCalled();
      w.__votCorpus.land();
      expect(w.data.annotations[keyIn('blessed', 0)]).toHaveLength(1);
      w.data = library();
      w.__votCorpus.land();
      expect(w.data.annotations[keyIn('wtlb2', 7)]).toHaveLength(1);
      w.__votCorpus.land();
      expect(w.AnnotationStore.replaceAll).toHaveBeenCalledTimes(2);
    });
    it('and at once when they are there already', () => {
      const w = phone(library(), true);
      moveIntroductionMarks(w);
      expect(w.data.annotations[keyIn('wtlb2', 3)]).toHaveLength(1);
    });
  });

  describe('an Introduction’s key names its book', () => {
    it('there and back, for the one id different texts share', () => {
      expect(['wtlb1', 'wtlb2', 'blessed', undefined].map((v) => keyIdOf('introduction', v))).toEqual(['introduction', 'wtlb2-introduction', 'blessed-introduction', 'introduction']);
      expect(keyIdOf('devotion', 'wtlb2')).toBe('devotion');
      expect(sharedIdOf('wtlb2-introduction').slice(1)).toEqual(['wtlb2', 'introduction']);
      expect(sharedIdOf('introduction')).toBe(null);
    });
    it('a key opens the book it names, with the entry’s own id; the bare one opens Part One as every old link does', () => {
      const at = (id, kind) => { const c = findEntryContext(id, kind); return [c.screen, c.collection, c.id, c.entry === g[BOOKS[c.screen === 'wtlb-one-entry' ? 'wtlb1' : c.screen === 'wtlb-two-entry' ? 'wtlb2' : 'blessed']].find((e) => e.id === 'introduction')]; };
      expect(at('introduction', 'wtlb')).toEqual(['wtlb-one-entry', 'Words To Live By: Part One', 'introduction', true]);
      expect(at('wtlb2-introduction', 'wtlb')).toEqual(['wtlb-two-entry', 'Words To Live By: Part Two', 'introduction', true]);
      expect(at('blessed-introduction', 'wtlb')).toEqual(['blessed-entry', 'The Blessed', 'introduction', true]);
      expect(at('introduction', 'blessed')).toEqual(['blessed-entry', 'The Blessed', 'introduction', true]);
    });
  });
});

describe('verses whose words were mended', () => {
  const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '../data');
  const CODES = ['nkjv', 'kjv', 'asv', 'ebr', 'ylt', 'lsv', 'web', 'bsb', 'hnv', 'rvr', 'net', 'gnv', 'orig'].filter((code) => inTheApp(code));
  /** code -> [key 'genesis:4:17', the words before, the words now][] */
  const mended = {};
  /** code -> the words of a verse now, by its key */
  const verse = {};

  beforeAll(() => {
    window.TRANSLATION_OPTIONS = translationLines();
    for (const code of CODES) {
      const name = 'BIBLE_' + code.toUpperCase(), box = {};
      for (const file of code === 'nkjv' ? ['books.js', 'matthew-plain.js'] : ['bible-' + code + '.js']) runInNewContext(readFileSync(DATA + '/' + file, 'utf8'), box);
      const was = window[name + '_WAS'] = box[name + '_WAS'];
      const nkjv = code === 'nkjv' && Object.fromEntries([...Object.values(box.BOOKS), box.MATTHEW_PLAIN].map((b) => [b.id, Object.fromEntries(b.chapters.map((c) => [c.num, c.sections.flatMap((s) => s.verses)]))]));
      verse[code] = (key) => { const [b, c, n] = key.split(':'); return (nkjv || box[name])[b][c].find((v) => v.n === +n).text; };
      mended[code] = Object.keys(was).filter((key) => !key.endsWith('~')).map((key) => { const now = verse[code](key); return [key, unmend(now, was[key]), now]; });
    }
  }, 60_000);
  afterAll(() => { delete window.TRANSLATION_OPTIONS; for (const code of CODES) delete window['BIBLE_' + code.toUpperCase() + '_WAS']; });

  describe('marks on a verse whose words were mended', () => {
    it.skipIf(!inTheApp('asv'))('stands where its words stand now, the mended word in it', () => {
      const [key, before, now] = mended.asv.find(([k]) => k === 'genesis:12:2');
      expect(before).toContain('make they name great');
      const start = before.indexOf('make they name great');
      const at = placeInMended(now, { start, end: start + 20, text: 'make they name great' }, 'bible:' + key);
      expect(now.slice(at.start, at.end)).toBe('make thy name great');
    });

    it.skipIf(!inTheApp('ebr'))('takes the whole of a mended word, not the half that is spelled as before', () => {
      const [key, before, now] = mended.ebr.find(([k]) => k === 'colossians:4:8');
      const start = before.indexOf('encourage you'), at = placeInMended(now, { start, end: start + 13, text: 'encourage you' }, 'bible:' + key);
      expect(now.slice(at.start, at.end)).toBe('encourage your');
    });

    it('every mark of five words, in each mended verse of every Bible, keeps every word that is still there', () => {
      let marks = 0;
      const lost = [], other = [], anew = [];
      const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
      for (const code of CODES) {
        for (const [key, before, now] of mended[code]) {
          const spots = [...before.matchAll(/[^\s]+/g)].map((m) => [m.index, m.index + m[0].length]);
          for (let i = 0; i < spots.length; i += 5) {
            const start = spots[i][0], end = spots[Math.min(i + 4, spots.length - 1)][1], text = before.slice(start, end);
            if (now.slice(start, end) === text) continue;
            marks++;
            const at = placeInMended(now, { start, end, text }, 'bible:' + key, code);
            const gone = window['BIBLE_' + code.toUpperCase() + '_WAS'][key].flatMap((w) => words(w[1]));
            if (!at) { if (TAKEN.includes(code)) anew.push(!!resolveAnchor(now, { start, end, text })); else lost.push([code + ' ' + key + ' ' + text, words(text).every((w) => gone.includes(w))]); continue; }
            const here = words(now.slice(at.start, at.end));
            if (words(text).some((w) => !here.includes(w) && !gone.includes(w))) other.push(code + ' ' + key + ' ' + text + ' -> ' + now.slice(at.start, at.end));
          }
        }
      }
      expect(marks).toBeGreaterThan(400 * CODES.length);
      expect(other).toEqual([]);
      // Only a mark on nothing but words that left the verse: a letter of Psalm 119 that went to its own, half a sentence
      // that went to the verse before, an "Amen" the print has not, a Greek article
      // of the older manuscripts. Nothing stored is lost by it: its note stays on the verse.
      expect(lost.filter(([, left]) => !left)).toEqual([]);
      // The Bibles taken anew say much in other words; there too hardly a mark has nothing left to stand on.
      expect(marks / (lost.length + anew.filter((here) => !here).length)).toBeGreaterThan(300);
    }, 60_000);

    /** A mark on `words` as the verse had them: the words it stands on now. */
    const nowOn = (code, key, words, before = mended[code].find(([k]) => k === key)[1]) => {
      const now = verse[code](key), start = before.indexOf(words), at = placeInMended(now, { start, end: start + words.length, text: words }, 'bible:' + key, code);
      expect(start).toBeGreaterThan(-1);
      return at && now.slice(at.start, at.end);
    };

    it('goes with a phrase that stands elsewhere in its verse now, and not on what took its place', () => {
      expect(nowOn('web', 'genesis:25:6', 'Abraham gave')).toBe('Abraham gave');
    });

    it('finds a mark made on the wording before the last one too', () => {
      const key = '1thessalonians:5:20', was = window.BIBLE_WEB_WAS, first = unmend(verse.web(key), was[key + '~'] || was[key]);
      expect(first).toContain('prophesies');
      expect(nowOn('web', key, 'prophesies', first)).toBe('prophecies');
    });

    it('asks the Bible on the page, not every Bible: a mend that only took words out would fit them all', () => {
      // the Restored Name King James is the King James but for the Name
      const [kjv, was, is] = mended.kjv[0], at = [...was.matchAll(/[^\s]+/g)].map((m) => ({ start: m.index, end: m.index + m[0].length, text: m[0] })).find((m) => is.slice(m.start, m.end) !== m.text);
      expect(placeInMended(is, at, 'bible:' + kjv, 'kjv')).not.toBe(null);
      expect(placeInMended(is, at, 'bible:' + kjv, 'nkjv')).toBe(null);
      if (inTheApp('rkjv')) expect(placeInMended(is, at, 'bible:' + kjv, 'rkjv')).toEqual(placeInMended(is, at, 'bible:' + kjv, 'kjv'));
    });

    it('leaves alone a mark made on the words as they are now, a verse never mended, and another Bible', () => {
      const [key, , now] = mended.kjv.find(([, before, now]) => before.slice(0, 30) === now.slice(0, 30));
      const end = now.indexOf(' ', 9);
      expect(placeInMended(now, { start: 0, end, text: now.slice(0, end) }, 'bible:' + key)).toBe(null);
      expect(placeInMended('In the beginning', { start: 3, end: 7, text: 'zzz' }, 'bible:genesis:1:1')).toBe(null);
      expect(placeInMended('Other words entirely', { start: 0, end: 4, text: 'make they' }, 'bible:' + key)).toBe(null);
      expect(placeInMended(now, { start: 0, end: 9 }, 'bible:' + key)).toBe(null);
    });
  });

  describe('on the page', () => {
    it('the engine paints it there', async () => {
      window.React = React;
      window.placeOnPage = placeOnPage;
      const { HighlightableText } = await import('../renderer/annotation-engine.jsx');
      const [key, before, now] = mended.nkjv.find(([k]) => k === 'genesis:4:17');
      const start = before.indexOf('bore'), text = before.slice(start, before.indexOf('.', start));
      expect(text).toBe('bore Ē´noch');
      const list = [{ id: 'a', groupId: 'g', start, end: start + text.length, text, color: 'gold', kind: 'highlight' }];
      window.AnnotationStore = { get: () => list, subscribe: () => () => {}, getVersionForKey: () => 1 };
      window.NoteStore = { get: () => null, subscribe: () => () => {}, getVersionForKey: () => 1 };
      const { container } = render(React.createElement(HighlightableText, { text: now, hlKey: 'bible:' + key }));
      expect([...container.querySelectorAll('mark')].map((m) => m.textContent).join('')).toBe('bore Enoch');
      expect(container.textContent).toBe(now);
      cleanup();
      delete window.placeOnPage; delete window.AnnotationStore; delete window.NoteStore;
    });
  });
});

describe('a whole verse', () => {
  const NKJV = '“For God so loved the world that He gave His only begotten Son, that whoever believes in Him should not perish but have everlasting life.';
  const KEY = 'bible:john:3:16';
  const g = /** @type {any} */ (globalThis);
  let had = /** @type {any} */ (undefined);
  beforeEach(() => { had = g.BOOKS; g.BOOKS = { john: { id: 'john', title: 'John', chapters: [{ num: 3, sections: [{ verses: [{ n: 16, text: NKJV }, { n: 17, text: 'Now Jesus Himself, the Christ, wept.' }] }] }] } }; });
  afterEach(() => { g.BOOKS = had; });
  const mark = (/** @type {string} */ text, more = {}) => ({ start: 0, text, ...more });

  describe('whether a mark was made on a whole verse', () => {
    it('a mark that says so', () => {
      expect(marksWholeVerse(KEY, mark('Car Dios amó', { whole: 1 }))).toBe(true);
      expect(marksWholeVerse('study:matthew-5:3', mark('Blessed', { whole: 1 }))).toBe(true);
    });

    it('an older one, by the verse in the NKJV: with its full stop or without, and with the names restored', () => {
      expect(marksWholeVerse(KEY, mark(NKJV))).toBe(true);
      expect(marksWholeVerse(KEY, mark(NKJV.slice(1, -1), { start: 1 }))).toBe(true);
      expect(marksWholeVerse('bible:john:3:17', mark('Now YahuShua Himself, HaMashiach, wept.'))).toBe(true);
    });

    it('one made on the whole of an NKJV verse before its words were mended, in every Bible; not one on a part of it', () => {
      const now = 'For He is coming to judge the earth. With righteousness He shall judge the world.';
      g.BOOKS.psalms = { id: 'psalms', title: 'Psalms', chapters: [{ num: 98, sections: [{ verses: [{ n: 9, text: now }] }] }] };
      const key = 'bible:psalms:98:9', at = now.indexOf('With'), then = 'For He comes to judge the earth. With righteousness He shall judge the world.';
      expect(marksWholeVerse(key, mark(then), 'kjv')).toBe(false);
      g.BIBLE_NKJV_WAS = { 'psalms:98:9': [[7, 'comes', 'is coming']] };   // and words that came to it from its neighbor:
      g.BOOKS.psalms.chapters[0].sections[0].verses.push({ n: 8, text: 'before the LORD, ' + now });
      g.BIBLE_NKJV_WAS['psalms:98:8'] = [[0, '', 'before the LORD, ']];
      try {
        expect(marksWholeVerse(key, mark(then), 'kjv')).toBe(true);
        expect(marksWholeVerse('bible:psalms:98:8', mark(now), 'kjv')).toBe(true);
        expect(marksWholeVerse(key, mark(then.slice(0, at - 5), { end: at - 5 }), 'kjv')).toBe(false);
      } finally { delete g.BIBLE_NKJV_WAS; }
    });

    it('not one on some of the words, wherever they stand', () => {
      expect(marksWholeVerse(KEY, mark(NKJV.slice(0, 60)))).toBe(false);
      expect(marksWholeVerse(KEY, mark('should not perish but have everlasting life'))).toBe(false);
      expect(marksWholeVerse(KEY, mark(NKJV.replace(' everlasting life.', '')))).toBe(false);
      expect(marksWholeVerse(KEY, mark(NKJV.replace('“For ', '')))).toBe(false);
      expect(marksWholeVerse('bible:john:3:17', mark('Now Jesus Himself, the Christ'))).toBe(false);
      expect(marksWholeVerse(KEY, mark(NKJV, { start: 4 }))).toBe(false);   // in a Bible that has an “And” before the same words
      expect(marksWholeVerse(KEY, { start: 0 })).toBe(false);
    });

    it('nor where nobody can tell: a verse that is not there, a letter’s paragraph', () => {
      expect(marksWholeVerse('bible:john:3:99', mark(NKJV))).toBe(false);
      expect(marksWholeVerse('letter:a:1', mark(NKJV))).toBe(false);
    });

    // [verse, the Bible it was marked in, the Bible on the page, whole there]
    it('a verse whose number holds other words in another Bible is whole only where it is the same verse', () => { for (const [verse, made, page, whole] of /** @type {[string, string, string, boolean][]} */ ([
      ['hebrews:13:8', 'nkjv', 'kjv', true], ['hebrews:13:8', 'nkjv', 'gnv', false], ['hebrews:13:8', 'gnv', 'web', false], ['hebrews:13:8', 'gnv', 'gnv', true],
      ['hosea:13:9', 'ylt', 'nkjv', false], ['hosea:13:9', 'ylt', 'lsv', false], ['hosea:13:9', 'nkjv', 'lsv', true], ['hosea:13:9', 'nkjv', 'ylt', false],
      ['songofsolomon:2:1', 'ylt', 'lsv', true], ['songofsolomon:2:1', 'web', 'ylt', false],
      ['philippians:1:16', 'nkjv', 'asv', false], ['philippians:1:16', 'asv', 'bsb', true], ['philippians:1:17', 'bsb', 'kjv', false], ['philippians:1:16', 'nkjv', 'kjv', true],
      ['matthew-plain:23:13', 'nkjv', 'web', false], ['matthew-plain:23:14', 'web', 'nkjv', false], ['matthew-plain:23:13', 'web', 'hnv', true], ['matthew-plain:23:13', 'nkjv', 'asv', true],
      ['1kings:18:33', 'bsb', 'rvr', true], ['1kings:18:33', 'nkjv', 'rvr', false], ['1kings:18:34', 'rvr', 'gnv', true], ['luke:7:18', 'net', 'rvr', true], ['luke:7:18', 'rvr', 'kjv', false],
      ['1kings:16:30', 'nkjv', 'rvr', false], ['1kings:16:30', 'rvr', 'rvr', true], ['1kings:16:31', 'nkjv', 'rvr', true], ['acts:11:25', 'rvr', 'bsb', false],
      ['romans:9:12', 'bsb', 'ylt', false], ['acts:3:19', 'kjv', 'web', true], ['acts:3:19', 'kjv', 'net', false],
    ])) expect(marksWholeVerse('bible:' + verse, mark('The words there', { whole: made }), page), `${verse}, ${made} on ${page}`).toBe(whole); });

    it('a mark that names no Bible was made where the numbers are the NKJV’s, and a page that names none has them', () => {
      expect(marksWholeVerse('bible:hosea:13:9', mark('O Israel', { whole: 1 }), 'ylt')).toBe(false);
      expect(marksWholeVerse('bible:hosea:13:9', mark('O Israel', { whole: 1 }), 'kjv')).toBe(true);
      expect(marksWholeVerse('bible:hosea:13:9', mark('O Israel', { whole: 1 }))).toBe(true);
      g.BOOKS.hosea = { id: 'hosea', title: 'Hosea', chapters: [{ num: 13, sections: [{ verses: [{ n: 9, text: 'O Israel, you are destroyed, But your help is from Me.' }] }] }] };
      const old = mark('O Israel, you are destroyed, But your help is from Me');
      expect([marksWholeVerse('bible:hosea:13:9', old, 'web'), marksWholeVerse('bible:hosea:13:9', old, 'ylt')]).toEqual([true, false]);
    });

    it('in the Spanish Bible, whose own verses hold a neighbor’s words in some places, it is that verse only where they do not', () => {
      const whole = (/** @type {string} */ verse, /** @type {string} */ made, /** @type {string} */ page) => marksWholeVerse('bible:' + verse, mark('its words', { whole: made }), page);
      expect(whole('1kings:18:32', 'nkjv', 'rvr')).toBe(true);
      for (const verse of ['1kings:18:33', '1kings:16:30', 'luke:7:18', 'acts:11:25', 'judges:11:40']) {
        expect(whole(verse, 'nkjv', 'rvr'), verse).toBe(false);
        expect(whole(verse, 'rvr', 'kjv'), verse + ', the other way').toBe(false);
        expect(whole(verse, 'rvr', 'rvr'), verse + ', in the Spanish itself').toBe(true);
      }
      expect(whole('1kings:18:33', 'gnv', 'rvr'), 'the Geneva divides it as the Spanish does').toBe(true);
    });
  });
});

describe('the keys', () => {
  const HERE = dirname(fileURLToPath(import.meta.url));

  describe('entryHlBase', () => {
    it('keys a block-shaped Holy Days entry letter:, as LetterView paints it', () => {
      expect(entryHlBase('holy-days', 'unleavened')).toBe('letter:unleavened');
      expect(entryHlBase('holy-days', 'atonement')).toBe('letter:atonement');
    });

    it('keys a paragraph-shaped Holy Days entry wtlb:, as WtlbEntryView paints it', () => {
      expect(entryHlBase('holy-days', 'the-holy-days')).toBe('wtlb:the-holy-days');
    });

    it('keeps WTLB, Blessed and Answers on wtlb:, even for an id Holy Days also uses', () => {
      // "devotion" is a block-shaped Holy Days entry AND a WTLB One entry.
      expect(entryHlBase('wtlb', 'devotion')).toBe('wtlb:devotion');
      expect(entryHlBase('holy-days', 'devotion')).toBe('letter:devotion');
      expect(entryHlBase('blessed', 'unleavened')).toBe('wtlb:unleavened');
    });
  });

  /* words-3: Words To Live By: Part One, Part Two and The Blessed all open with an "introduction". */
  describe('an id that three texts share', () => {
    const load = (file) => { const c = {}; runInNewContext(readFileSync(resolve(HERE, '..', 'data', file), 'utf8'), c); return c; };
    const books = { wtlb1: ['WTLB_ONE', 'wtlb-one.js'], wtlb2: ['WTLB_TWO', 'wtlb-two.js'], blessed: ['THE_BLESSED', 'the-blessed.js'] };
    it('has a key of its own in each book but the first, and the key leads back to the book', () => {
      const g = globalThis;
      try {
        for (const [name, file] of Object.values(books)) g[name] = load(file)[name];
        const keys = Object.keys(books).map((k) => entryHlBase(k === 'blessed' ? 'blessed' : 'wtlb', 'introduction', k));
        expect(keys).toEqual(['wtlb:introduction', 'wtlb:wtlb2-introduction', 'wtlb:blessed-introduction']);
        Object.entries(books).forEach(([k, [name]], i) => {
          const [kind, id] = keys[i].split(':'), at = findEntryContext(id, kind);
          expect([at.id, at.entry], k).toEqual(['introduction', g[name].find((e) => e.id === 'introduction')]);
        });
      } finally { for (const [name] of Object.values(books)) delete g[name]; }
    });
    it('no other id is touched, and no other two texts of these books share one', () => {
      expect([keyIdOf('introduction', 'wtlb1'), keyIdOf('the-voice-of-the-lord', 'wtlb2'), sharedIdOf('the-voice-of-the-lord'), sharedIdOf('introduction')]).toEqual(['introduction', 'the-voice-of-the-lord', null, null]);
      const ids = Object.entries(books).flatMap(([k, [name, file]]) => load(file)[name].map((e) => keyIdOf(e.id, k)));
      expect(ids.length).toBeGreaterThan(300);
      expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    });
  });

  describe('keyTouchesVerse (mw17 s29.4)', () => {
    it('the verse, part of it, and a span covering it; never a neighbour, the chapter or another chapter', async () => {
      const { keyTouchesVerse } = await import('./hl-keys.js');
      const v = 'bible:john:3:16';
      expect(keyTouchesVerse('bible:john:3:16', v)).toBe(true);
      expect(keyTouchesVerse('bible:john:3:16:12-40', v)).toBe(true);
      expect(keyTouchesVerse('bible:john:3:14-16', v)).toBe(true);
      expect(keyTouchesVerse('bible:john:3:16-18:0-9', v)).toBe(true);
      expect(keyTouchesVerse('bible:john:3:17-18', v)).toBe(false);
      expect(keyTouchesVerse('bible:john:3:161', v)).toBe(false);
      expect(keyTouchesVerse('bible:john:3', v)).toBe(false);
      expect(keyTouchesVerse('bible:john:4:16', v)).toBe(false);
      expect(keyTouchesVerse('study:matthew-5:3-5', 'study:matthew-5:4')).toBe(true);
    });
  });

  describe('blockId / blockIndexOf (address stage)', () => {
    const list = [{ v: 'new', bid: 7 }, { v: 'a' }, { v: 'b', bid: 0 }, { v: 'c' }];
    it('a block with no id is keyed by its index; one with an id by its id', () => {
      expect(list.map(blockId)).toEqual([7, 1, 0, 3]);
      expect(blockId(null, 4)).toBe(4);
      expect(blockId({ bid: -1 }, 2)).toBe(2);
      expect(blockId({ bid: '3' }, 2)).toBe(2);
    });
    it('an id finds its block wherever it sits; an id no block holds finds nothing', () => {
      expect(blockIndexOf(list, 7)).toBe(0);
      expect(blockIndexOf(list, 0)).toBe(2);
      expect(blockIndexOf(list, 3)).toBe(3);
      expect(blockIndexOf(list, 2)).toBe(-1);
      expect(blockIndexOf(list, 99)).toBe(-1);
      expect(blockIndexOf(null, 0)).toBe(-1);
    });
  });

  describe('keyReadingPlace (address stage)', () => {
    const entries = { l: { blocks: [{ v: 'a' }, { v: 'new', bid: 9 }, { v: 'b', bid: 1 }] }, w: { paragraphs: [{ text: 'x', bid: 2 }, { text: 'y', bid: 0 }] } };
    const of = (id) => entries[id] || null;
    it('names where the block sits, not its id', () => {
      expect(keyReadingPlace('letter:l:9', of)).toEqual([1]);
      expect(keyReadingPlace('letter:l:1', of)).toEqual([2]);
      expect(keyReadingPlace('wtlb:w:0', of)).toEqual([1]);
    });
    it('a journal page: where the paragraph stands now, not when it was written', () => {
      const page = { blocks: [{ id: 'b_100_a', type: 'heading' }, { id: 'b_300_c', type: 'text' }, { id: 'b_200_b', type: 'text' }] };
      expect(['b_100_a', 'b_200_b', 'b_300_c'].map((b) => keyReadingPlace('journal:j_1:' + b, () => page))).toEqual([[0], [2], [1]]);
      expect(keyReadingPlace('journal:j_1:b_gone', () => page)).toBeNull();
      expect(keyReadingPlace('journal:j_2:b_100_a', () => null)).toBeNull();
    });
  });
});

describe('a key no text holds', () => {
  /** @type {any} */ (globalThis).Blob = NodeBlob;




  /* ── the four stores that hold a block key, through the backup's own paths ── */
  const storesMap = () => ({
    'vot-annotations': { store: AnnotationStore, method: 'replaceAll' },
    'vot-notes':       { store: NoteStore,       method: 'replaceAll' },
    'vot-bookmarks':   { store: BookmarkStore,   method: 'replaceAll' },
    'vot-links':       { store: LinkStore,       method: 'replaceAll' },
  });
  const NAMES = Object.keys(storesMap());
  const ALL = Object.values(storesMap()).map((e) => e.store);
  const importCtx = () => ({ storesMap: storesMap(), flagMap: {}, mediaStore: JournalMediaStore, validateStorePayload, validateMediaRecord, idbAdapter: IDBAdapter });
  const exportCtx = () => ({
    storesMap: storesMap(), flagMap: {}, idbAdapter: IDBAdapter, mediaStore: JournalMediaStore,
    diagnosticLog: [], nowIso: () => '2026-12-15T08:00:00.000Z', storageEstimate: async () => ({ quota: null, usage: null }),
  });
  const CLEAN = { importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] };

  const deleteDb = (name) => new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = req.onerror = req.onblocked = () => resolve(undefined);
  });
  const flush = () => Promise.all(ALL.map((s) => s.whenSaved()));
  async function relaunch() {
    await flush();
    ALL.forEach((s) => s._resetForTests());
    IDBAdapter._resetForTests();
    await hydrateAllStores();
    await flush();
  }
  async function wipeDevice() {
    await flush();
    IDBAdapter._resetForTests();
    await deleteDb('votreader');
    await JournalMediaStore.pruneOrphans([]);
    localStorage.clear();
    ALL.forEach((s) => s._resetForTests());
    await hydrateAllStores();
    await flush();
  }
  async function disk() {
    const out = {};
    for (const name of NAMES) out[name] = await IDBAdapter.get(name, 'v');
    return out;
  }

  /* ── a library holding keys no block of today's corpus carries, beside ones it does ── */
  const T = Date.UTC(2026, 11, 15, 12, 0, 0);
  const LETTER = 'letter:the-wide-path:';
  const WTLB = 'wtlb:the-narrow-gate:';
  const ANSWERS = 'wtlb:regarding-spiritual-gifts:';
  const seg = (id, groupId, kind, text, start = 0) => ({ id, groupId, kind, color: 'yellow', start, end: start + text.length, text, created: T, updated: T });
  const RECORDS = {
    'vot-annotations': {
      [LETTER + '1']:   [seg('a_known', 'a_known', 'highlight', 'the narrow way')],
      [LETTER + '999']: [seg('a_letter', 'a_letter', 'highlight', 'a block a newer corpus added'), seg('n_span_2', 'n_span', 'note', 'and its end')],
      [LETTER + '2']:   [seg('n_span_1', 'n_span', 'note', 'a note that starts here')],
      [WTLB + '999']:   [seg('a_wtlb', 'a_wtlb', 'underline', 'words to live by')],
      [ANSWERS + '999']: [seg('a_ans', 'a_ans', 'highlight', 'an answer not here yet')],
      [ANSWERS + '0']:  [seg('a_ans0', 'a_ans0', 'highlight', 'Thus says The Lord')],
    },
    'vot-notes': {
      n_span: { groupId: 'n_span', notebookIds: [], body: 'kept across blocks', color: 'yellow', fullText: 'a note that starts here and its end',
        keys: [LETTER + '2', LETTER + '999'], created: T, updated: T },
    },
    'vot-bookmarks': [
      { id: 'bkm_999', hlKey: LETTER + '999', label: 'The Wide Path ¶1000', created: T, updated: T },
      { id: 'bkm_ans', hlKey: ANSWERS + '999', label: 'Regarding Spiritual Gifts', created: T, updated: T },
    ],
    'vot-links': [
      { id: 'lnk_999', source: { type: 'letter', key: LETTER + '999', label: 'The Wide Path' },
        target: { type: 'wtlb', key: WTLB + '999:3-12', label: 'The Narrow Gate', excerpt: 'to live by' }, created: T },
    ],
  };
  const UNKNOWN = [LETTER + '999', WTLB + '999', ANSWERS + '999'];

  async function fill() {
    for (const name of NAMES) await IDBAdapter.put(name, 'v', RECORDS[name]);
    await relaunch();
    expect(await disk()).toEqual(RECORDS);           // the app loads them as written: nothing dropped on load
  }

  beforeEach(async () => { await wipeDevice(); });

  describe('a key whose block id no block holds is kept (address 2b)', () => {
    it('load: every store keeps it, and the link store\'s normalize leaves the link as it is', async () => {
      await fill();
      for (const k of UNKNOWN) expect(Object.keys(AnnotationStore.all())).toContain(k);
      expect(LinkStore.all()).toEqual(RECORDS['vot-links']);
      expect(BookmarkStore.records()).toEqual(RECORDS['vot-bookmarks']);
      expect(BookmarkStore.all().map((b) => b.hlKey)).toEqual([LETTER.slice(0, -1), ANSWERS.slice(0, -1)]);
    });

    it('Restore from v3, then the next export: on disk and in the file, byte for byte', async () => {
      await fill();
      const first = await buildV3Manifest(exportCtx());
      expect(first.ok).toBe(true);
      for (const name of NAMES) expect(first.manifest.stores[name]).toEqual(RECORDS[name]);
      const chunks = [];
      await writeContainer(first.manifest, first.mediaEntries, (u8) => chunks.push(u8.slice()));
      await wipeDevice();
      const read = await readContainer(new NodeBlob(chunks));
      expect(validateImportEnvelope(read.manifest)).toEqual([]);
      expect(await applyV3(read.manifest, read.entries, importCtx())).toEqual(CLEAN);
      await relaunch();
      expect(await disk()).toEqual(RECORDS);
      const next = await buildV3Manifest(exportCtx());
      for (const name of NAMES) expect(next.manifest.stores[name]).toEqual(RECORDS[name]);
    }, 30000);

    it('Merge a backup: the file\'s unknown keys are added, the phone\'s stay', () => {
      const empty = { 'vot-annotations': {}, 'vot-notes': {}, 'vot-bookmarks': [], 'vot-links': [] };
      const into = mergeBackup(empty, backupStoresOf({ exportVersion: 3, stores: RECORDS }, NAMES), { validate: validateStorePayload });
      expect(into.skipped).toEqual([]);
      for (const name of NAMES) expect({ name, v: into.stores[name] }).toEqual({ name, v: RECORDS[name] });
      const keep = mergeBackup(RECORDS, backupStoresOf({ exportVersion: 3, stores: empty }, NAMES), { validate: validateStorePayload });
      expect(keep.stores).toEqual({});                // nothing to change: the phone's records stand
    });

    it('the cross-tab merges keep it whichever tab holds it', () => {
      const A = RECORDS['vot-annotations'];
      expect(mergeAnnotationsStore({}, A, {})).toEqual(A);
      expect(mergeAnnotationsStore({}, {}, A)).toEqual(A);
      expect(mergeMapStore({}, {}, RECORDS['vot-notes'])).toEqual(RECORDS['vot-notes']);
      expect(mergeArrayStore([], [], RECORDS['vot-bookmarks'])).toEqual(RECORDS['vot-bookmarks']);
      expect(mergeArrayStore([], RECORDS['vot-links'], [])).toEqual(RECORDS['vot-links']);
      expect(mergeListStore({ list: [] }, { list: [] }, { list: RECORDS['vot-bookmarks'] })).toEqual({ list: RECORDS['vot-bookmarks'] });
    });

    it('the corpus-mark remap moves none of it: unlisted, or listed with no block holding its words', () => {
      const view = (texts) => (n) => (texts[n] == null ? null : { text: texts[n], at: [...texts[n]].map((_, i) => i).concat(texts[n].length) });
      const entries = [
        { prefix: LETTER, count: 3, view: view(['Enter by the narrow gate.', 'the narrow way', 'a note that starts here']) },
        { prefix: ANSWERS, count: 1, view: view(['Thus says The Lord']) },
      ];
      const data = { annotations: RECORDS['vot-annotations'], notes: RECORDS['vot-notes'], bookmarks: RECORDS['vot-bookmarks'], links: RECORDS['vot-links'] };
      const same = (next) => {
        expect(next.moved).toBe(0);
        for (const f of ['annotations', 'notes', 'bookmarks', 'links']) if (next[f]) expect(next[f]).toEqual(data[f]);
      };
      same(remapCorpusMarkData(entries, data, { [LETTER]: [0, 1] }));          // 999 not listed
      same(remapCorpusMarkData(entries, data, { [LETTER]: [999, 0, 999, 1] }));  // listed, but no target holds its words
      expect(MARK_SHIFTS[ANSWERS].filter((_, i) => i % 2 === 0)).not.toContain(999);
      same(remapCorpusMarkData(entries, data));                                 // the shipped list
    });

    it('Saved answers lists it after the topic\'s paragraphs, by its words, and changes nothing; a later corpus that holds the id places it (REFUTE 3)', () => {
      const topic = (n) => ({ id: 'regarding-spiritual-gifts', title: 'Regarding Spiritual Gifts', paragraphs: Array.from({ length: n }, (_, i) => ({ text: 'p' + i })) });
      const all = JSON.parse(JSON.stringify(RECORDS['vot-annotations']));
      const today = answersSaved([topic(3)], all);
      expect(today.topics[0].items.map((x) => [x.gid, x.index])).toEqual([['a_ans0', 0], ['a_ans', 3 + 999]]);   // the live build listed it too (ruling 2026-12-15)
      expect(all).toEqual(RECORDS['vot-annotations']);
      expect(answersIsTopicKey([topic(3)], ANSWERS + '999')).toBeNull();
      const later = [{ ...topic(3), paragraphs: [...topic(3).paragraphs, { text: 'added', bid: 999 }] }];
      expect(answersSaved(later, all).topics[0].items.map((x) => x.gid)).toEqual(['a_ans0', 'a_ans']);
    });
  });
});
