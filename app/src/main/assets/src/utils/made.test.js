// @ts-nocheck
/* What a reader made, named and led back to: marks, notes, bookmarks, links and saved recordings, with Undo. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { snapshotGroups, offerUndoRemoved, removeGroupsWithUndo, changeMarks, removeBookmarkWithUndo, removeLinkWithUndo } from './annotation-undo.js';
import { _resetToasts } from './toast.js';
import { toggleSavedRecording, takeOffSaved, songOffSaved, SAVED_CAP_TOAST_ID, SAVED_OFF_TOAST_ID } from './saved-shelf.js';
import { AudioLibraryStore } from '../stores/audio-library-store.js';
import { _bookmarkSourceLabel, _bookmarkSourceEndpoint, _bookmarkWords } from './bookmark-source.js';
import { markSourceLabel, noteSourceLabel, noteSourceNav, noteSourceSegments } from './note-source.js';
import { refHeading, passageOf } from './note-view.js';
import { noteFace, footnoteInAppLink, inAppLinkForTitle, openInAppPage, whenKnown } from './note-links.js';
import { setReadingHost } from './reading-list.js';
import { endPlace, endWords } from './link-end.js';
import { keyOrder, madePlace, readOrder } from './made-place.js';
import { readingOrder } from './reading-order.js';
import { begunToday, entriesAt, journalRead, pageOfCard, readJournal } from './journal-here.js';
import { JournalHelpers } from '../data/journal-helpers.js';
import { openJournalLinkPicker, targetToJournalBlock } from './journal-link-picker.js';

describe('Undo', () => {
  const G = /** @type {any} */ (globalThis);

  let data;
  beforeEach(() => {
    data = { k1: [{ id: 'a', groupId: 'g', kind: 'highlight', color: 'yellow', start: 0, end: 4 }], k2: [{ id: 'b', groupId: 'g', kind: 'highlight', color: 'yellow', start: 0, end: 2 }] };
    G.AnnotationStore = {
      getByGroup: (gid) => Object.keys(data).flatMap((k) => data[k].filter((h) => h.groupId === gid).map((ann) => ({ key: k, ann }))),
      add: vi.fn((k, ann) => { (data[k] = data[k] || []).push(ann); }),
      removeGroup: vi.fn((gid) => { for (const k of Object.keys(data)) { data[k] = data[k].filter((h) => h.groupId !== gid); if (!data[k].length) delete data[k]; } }),
    };
    G.NoteStore = { get: (gid) => (gid === 'g' ? { groupId: 'g', body: 'my words' } : null), restore: vi.fn() };
  });
  afterEach(() => { _resetToasts(); delete G.AnnotationStore; delete G.NoteStore; delete G.LinkStore; delete G.StorageHealth; });

  const undo = (id) => /** @type {HTMLButtonElement} */ (document.getElementById(id).querySelector('.vot-undo-btn'));

  describe('annotation undo', () => {
    it('Undo after a removal puts every segment and the note back', () => {
      const gone = snapshotGroups(['g']);
      G.AnnotationStore.removeGroup('g');
      offerUndoRemoved(gone, 'Highlight and note removed');
      expect(document.getElementById('vot-toast-mark-removed').textContent).toMatch(/note.*Undo/i);
      undo('vot-toast-mark-removed').click();
      expect(data.k1.map((h) => h.id)).toEqual(['a']);
      expect(data.k2.map((h) => h.id)).toEqual(['b']);
      expect(G.NoteStore.restore).toHaveBeenCalledWith('g', { groupId: 'g', body: 'my words' });
    });

    it('taken off in one step, the notes with them, and Undo gives all of it back', () => {
      G.NoteStore.remove = vi.fn();
      removeGroupsWithUndo(['g'], 'Highlight and note removed');
      expect(data).toEqual({});
      expect(G.NoteStore.remove).toHaveBeenCalledWith('g');
      expect(document.getElementById('vot-toast-mark-removed').textContent).toMatch(/note.*Undo/i);
      undo('vot-toast-mark-removed').click();
      expect([data.k1, data.k2].flat().map((h) => h.id)).toEqual(['a', 'b']);
      expect(G.NoteStore.restore).toHaveBeenCalledWith('g', { groupId: 'g', body: 'my words' });
    });

    describe('a mark made, or a new color or style', () => {
      const said = () => document.getElementById('vot-toast-mark-added');
      const more = (id, groupId, color, kind = 'highlight') => ({ id, groupId, kind, color, start: 0, end: 4 });
      beforeEach(() => {
        Object.assign(G.AnnotationStore, {
          all: () => data, get: (k) => data[k] || [],
          remove: (k, id) => { data[k] = (data[k] || []).filter((h) => h.id !== id); },
          update: vi.fn((k, id, patch) => { data[k] = data[k].map((h) => (h.id === id ? { ...h, ...patch } : h)); }),
          recolorGroup: (gid, color) => Object.values(data).flat().forEach((h) => { if (h.groupId === gid) h.color = color; }),
        });
        G.NoteStore.update = vi.fn();
      });
      it('Undo after a new mark takes it off, and leaves the others alone', () => {
        changeMarks(['k3'], 'Underlined', () => { G.AnnotationStore.add('k3', more('n', 'new', 'blue')); return 'new'; });
        expect(said().textContent).toBe('UnderlinedUndo');
        undo('vot-toast-mark-added').click();
        expect(data).toEqual({ k1: [more('a', 'g', 'yellow')], k2: [{ ...more('b', 'g', 'yellow'), end: 2 }] });
      });
      it('Undo gives back the piece a new color took the place of, and only that one', () => {
        data.k1.push(more('u', 'under', 'green', 'underline'));
        changeMarks(['k1'], 'Highlighted', () => { G.AnnotationStore.remove('k1', 'a'); G.AnnotationStore.add('k1', more('n', 'new', 'red')); return 'new'; });
        undo('vot-toast-mark-added').click();
        expect(data.k1.map((h) => [h.id, h.color])).toEqual([['u', 'green'], ['a', 'yellow']]);
        expect(data.k2.map((h) => h.id)).toEqual(['b']);
        expect(G.AnnotationStore.update).not.toHaveBeenCalled();
      });
      it('the first one in a Safari tab stands while Safari’s question does, and its words come with the answer', () => {
        let answer;
        G.StorageHealth = { checkFirstDataCreation: (then) => { answer = then; return { shouldBlock: true }; } };
        changeMarks(['k3'], 'Underlined', () => { G.AnnotationStore.add('k3', more('n', 'new', 'blue')); return 'new'; });
        expect(data.k3.map((h) => h.id)).toEqual(['n']);
        expect(said()).toBe(null);
        answer();
        expect(said().textContent).toBe('UnderlinedUndo');
      });
      it('a mark colored in place, and the note on it, have their own color again', () => {
        G.NoteStore.get = (gid) => (gid === 'g' ? { groupId: 'g', body: 'my words', color: 'yellow' } : null);
        changeMarks(['k1', 'k2'], 'Color changed', () => G.AnnotationStore.recolorGroup('g', 'blue'));
        expect([data.k1[0].color, data.k2[0].color]).toEqual(['blue', 'blue']);
        undo('vot-toast-mark-added').click();
        expect([data.k1[0].color, data.k2[0].color]).toEqual(['yellow', 'yellow']);
        expect(G.NoteStore.update).toHaveBeenCalledWith('g', { color: 'yellow' });
      });
    });
  });

  describe('bookmark delete Undo (0610)', () => {
    let list;
    beforeEach(() => {
      list = [{ id: 'b1', hlKey: 'k:1', label: 'One' }, { id: 'b2', hlKey: 'k:2:4', label: 'Two', thought: 't' }, { id: 'b3', hlKey: 'k:3', label: 'Three' }, { id: 'b4', hlKey: 'k:2:9', label: 'Two again' }];
      const idsOf = (id) => (/^b[24]$/.test(id) ? ['b2', 'b4'] : [id]);   // an older version kept two on one page
      G.BookmarkStore = {
        records: () => list,
        get: (id) => (list.some((b) => b.id === id) ? { id, ids: idsOf(id) } : null),
        remove: vi.fn((id) => { list = list.filter((b) => !idsOf(id).includes(b.id)); }),
        restore: vi.fn((rec, i) => { if (!list.some((b) => b.id === rec.id)) list.splice(i, 0, rec); }),
      };
    });
    afterEach(() => { delete G.BookmarkStore; });

    it('deletes, offers "Bookmark deleted · Undo", and Undo puts the page\'s records back, each in its place', () => {
      const before = JSON.parse(JSON.stringify(list));
      removeBookmarkWithUndo('b2');
      expect(list.map((b) => b.id)).toEqual(['b1', 'b3']);
      expect(document.getElementById('vot-toast-bookmark-removed').textContent).toBe('Bookmark deletedUndo');
      undo('vot-toast-bookmark-removed').click();
      expect(list).toEqual(before);
    });
  });

  describe('link delete Undo keeps the stored order (0610)', () => {
    it('removeLinkWithUndo deletes, offers "Link deleted · Undo", and Undo restores the same record at its index', () => {
      let links = [{ id: 'l1' }, { id: 'l2', created: 5 }, { id: 'l3' }];
      G.LinkStore = {
        all: () => links,
        remove: vi.fn((id) => { links = links.filter((l) => l.id !== id); }),
        restore: vi.fn((rec, i) => { links.splice(i, 0, rec); }),
        add: vi.fn(),
      };
      removeLinkWithUndo('l2');
      expect(links.map((l) => l.id)).toEqual(['l1', 'l3']);
      expect(document.getElementById('vot-toast-link-removed').textContent).toMatch(/^Link deleted/);   // the button said Delete
      undo('vot-toast-link-removed').click();
      expect(links).toEqual([{ id: 'l1' }, { id: 'l2', created: 5 }, { id: 'l3' }]);
      expect(G.LinkStore.add).not.toHaveBeenCalled();
    });
  });
});

describe('saved recordings', () => {
  const toastEl = () => document.getElementById(SAVED_CAP_TOAST_ID);
  const shown = () => { const el = toastEl(); return el && el.classList.contains('show') ? el : null; };
  const lib = ({ pushed = null, after = true } = {}) => ({
    maxSaved: 100,
    wouldEvict: vi.fn(() => pushed),
    toggleSaved: vi.fn(() => after),
    undoEviction: vi.fn(),
  });
  const NEW = { title: 'Letter 500', url: 'u500' };
  const OLD = { title: 'Chosen by God', url: 'u1', savedAt: 1 };

  afterEach(() => { const el = toastEl(); if (el) el.remove(); vi.useRealTimers(); });

  describe('toggleSavedRecording (s09.3)', () => {
    it('a save that pushes the oldest off says which, with Undo', () => {
      const library = lib({ pushed: OLD });
      expect(toggleSavedRecording(library, NEW)).toBe(true);
      const el = shown();
      expect(el).not.toBeNull();
      expect(el.textContent).toMatch(/100.*Chosen by God.*Undo/);
      /** @type {HTMLButtonElement} */ (el.querySelector('button.vot-undo-btn')).click();
      expect(library.undoEviction).toHaveBeenCalledWith(NEW, OLD);
      expect(shown()).toBeNull();
    });
  });

  describe('a row taken off the list of what is saved', () => {
    const undo = () => /** @type {HTMLButtonElement} */ (document.getElementById(SAVED_OFF_TOAST_ID).querySelector('.vot-undo-btn')).click();
    beforeEach(() => { AudioLibraryStore._resetForTests({ forceLoaded: true }); });

    it('a recording comes back with Undo, where it stood', () => {
      vi.useFakeTimers();
      for (const n of ['a', 'b', 'c']) { vi.setSystemTime(1e12 + n.charCodeAt(0)); AudioLibraryStore.setSaved({ key: 'one:' + n, title: n, sub: 'Volume One', url: 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + n + '.mp3' }, true); }
      const before = AudioLibraryStore.saved();
      takeOffSaved(AudioLibraryStore, before[1]);
      expect(AudioLibraryStore.saved().map((t) => t.title)).toEqual(['c', 'a']);
      undo();
      expect(AudioLibraryStore.saved()).toEqual(before);
    });

    it('a song too', () => {
      const ids = ['0000000000a1', '0000000000a2', '0000000000a3'];
      ids.forEach((id) => AudioLibraryStore.setSongSaved(id, true));
      const before = AudioLibraryStore.songSaved();
      songOffSaved(AudioLibraryStore, ids[1]);
      expect(AudioLibraryStore.songSaved()).toEqual([ids[2], ids[0]]);
      undo();
      expect(AudioLibraryStore.songSaved()).toEqual(before);
    });
  });
});

describe('bookmarks', () => {
  const G = /** @type {any} */ (globalThis);

  /* The label and the endpoint read app globals as free variables
     (findEntryContext, JournalStore, JournalHelpers). Each test
     installs only what it needs and the afterEach removes them, so the "global
     missing" arms are exercised by the default state. */
  afterEach(() => {
    delete G.findEntryContext;
    delete G.JournalStore;
    delete G.JournalHelpers;
    delete G.bookCategory;
    delete G.studyShortTitle;
  });

  describe('_bookmarkSourceLabel: every key kind', () => {
    it('an entry the app does not hold is named by the words of its id, never the id', () => {
      expect(_bookmarkSourceLabel('letter:the-wide-path')).toBe('The Wide Path');
    });
  });

  describe('_bookmarkSourceEndpoint', () => {
    it('a Bible verse key opens its book, chapter and verse', () => {
      expect(_bookmarkSourceEndpoint('bible:john:3:16')).toEqual({ type: 'bible', key: 'bible:john:3:16', bookId: 'john', chapter: 3, verse: 16 });
    });

    it('a study verse key opens its chapter at the verse, and a verse note at its verse', () => {
      expect(_bookmarkSourceEndpoint('study:matthew-5:12')).toEqual({ type: 'study', key: 'study:matthew-5:12', bookId: 'matthew', chapter: 5, verse: 12 });
      expect(_bookmarkSourceEndpoint('study:matthew-5:12-s0')).toMatchObject({ type: 'study', chapter: 5, verse: 12 });
    });

    it('a study chapter-panel key opens its chapter with no verse, not verse NaN', () => {
      // My Highlights and the bookmark sheets route this through navigateToLink;
      // verseAnchorFor(NaN) built an empty verse anchor, and use-scroll-memory
      // honours ANY anchor on matthew-ch, so the chapter was neither reset nor
      // restored. buildSourceEndpoint made the same call in n6-11.
      expect(_bookmarkSourceEndpoint('study:matthew-5:panel-s0')).toMatchObject({ type: 'study', bookId: 'matthew', chapter: 5, verse: null });
      expect(_bookmarkSourceEndpoint('study:matthew-5')).toMatchObject({ chapter: 5, verse: null });
    });

    it('a passage of a Bible study opens in its study: without it the page said "This study is no longer available" (r10)', () => {
      G.findEntryContext = () => ({ kind: 'study-letter', screen: 'bible-study-chapter', studyId: 'purity', studyChapterId: 'purity-ch2', title: 'Two' });
      expect(_bookmarkSourceEndpoint('letter:purity-ch2:4:0-9')).toEqual({ type: 'study-letter', key: 'letter:purity-ch2:4:0-9', letterId: 'purity-ch2', studyId: 'purity', studyChapterId: 'purity-ch2', screen: 'bible-study-chapter' });
    });

    it('a journal key opens the journal viewer', () => {
      expect(_bookmarkSourceEndpoint('journal:e7')).toEqual({ type: 'journal', key: 'journal:e7', entryId: 'e7', screen: 'journal-viewer' });
    });
  });

  /* What a page's bookmark is called, and where on the page an older version made it (Corbin 12-26: a bookmark is a whole letter or
     chapter). More of it, through the store, in stores/records.test.js. */
  describe('_bookmarkWords', () => {
    const named = (recs, page) => _bookmarkWords(recs.map((r) => ({ thought: '', ...r })), page).places.map((p) => p.name);

    it('a label longer than the app wrote any (120) is a name he gave in an older version', () => {
      const said = (label) => { const w = _bookmarkWords([{ hlKey: 'letter:x:4', label, thought: '' }], 'letter:x'); return [w.label === label, w.thought === label]; };
      const words = 'The letter my mother read to me in the kitchen on the morning before we left the old house by the river, and that I have come back to each year since then';
      expect(said(words)).toEqual([true, false]);
      expect(said(words.slice(0, 120).trim())).toEqual([false, true]);   // it can be the line's own: beneath the title
    });

    it('a place is named by its verse, else by its first words, else by the name he gave it, else by a number', () => {
      expect(named([{ hlKey: 'bible:john:3:16', label: 'Love', text: 'For God so loved' }, { hlKey: 'bible:john:3:3', label: '' }], 'bible:john:3')).toEqual(['verse 16', 'verse 3']);
      expect(named([
        { hlKey: 'letter:x:4', label: 'X', text: 'In the beginning was the Word and the Word was with God' },
        { hlKey: 'letter:x:7', label: 'For Anna' },
        { hlKey: 'letter:x:9', label: '' },
      ], 'letter:x')).toEqual(['“In the beginning was the Word and the”', '“For Anna”', 'place 3']);
    });

    it('two on one verse are one place, two in one paragraph are two (it can be three screens long), and one name is not given twice', () => {
      expect(named([{ hlKey: 'letter:x:4:0-9', label: 'a' }, { hlKey: 'letter:x:4', label: 'b' }], 'letter:x')).toEqual(['“a”', '“b”']);
      expect(named([{ hlKey: 'bible:john:3:16:0-9', label: 'a' }, { hlKey: 'bible:john:3:16', label: 'b' }], 'bible:john:3')).toEqual(['verse 16']);
      expect(named([{ hlKey: 'letter:x:4', label: 'Mine' }, { hlKey: 'letter:x:5', label: 'Mine' }], 'letter:x')).toEqual(['“Mine”', 'place 2']);
    });

    it('a place keeps what was said there, of two on one verse both: Search opens it by that', () => {
      const { places } = _bookmarkWords([
        { hlKey: 'bible:john:3:30', label: 'Less of me', thought: '' },
        { hlKey: 'bible:john:3:3', label: 'Born again', thought: 'Read with mother' },
        { hlKey: 'bible:john:3:3', label: 'Anna', thought: '' },
      ], 'bible:john:3');
      expect(places.map((p) => [p.name, p.said])).toEqual([['verse 30', 'Less of me'], ['verse 3', 'Born again\nRead with mother\nAnna']]);
    });

    it('the words of the line it was made on are no name, and kept for finding it by them', () => {
      const line = 'For God so loved the world', w = _bookmarkWords([{ hlKey: 'bible:john:3:16:0-26', label: line, text: line, thought: '' }], 'bible:john:3');
      expect([w.label, w.thought, w.places[0].said]).toEqual(['John 3', '', line]);
    });

    it('a bookmark on the whole page has no place', () => {
      for (const k of ['letter:x', 'bible:john:3', 'study:matthew-5', 'wtlb:y', 'journal:j']) expect(named([{ hlKey: k, label: 'n' }], k)).toEqual([]);
      expect(named([{ hlKey: 'study:matthew-5:8', label: 'n' }], 'study:matthew-5')).toEqual(['verse 8']);
    });
  });
});

describe('notes', () => {
  const g = /** @type {any} */ (globalThis);

  afterEach(() => {
    delete g.findEntryContext;
    delete g.JournalStore;
    delete g.JournalHelpers;
  });

  describe('markSourceLabel', () => {
    it('a highlight from a verse through its study note into the next names both verses', () => {
      expect(markSourceLabel(['study:matthew-5:22', 'study:matthew-5:22-s0', 'study:matthew-5:23'])).toBe('Matthew 5:22-23 (Study Bible)');
    });
  });

  describe('noteSourceNav', () => {
    it('a study key splits the fused book-chapter back apart', () => {
      expect(noteSourceNav({ keys: ['study:matthew-22:37'] })).toEqual({
        type: 'study', key: 'study:matthew-22:37', bookId: 'matthew', chapter: 22, verse: 37,
      });
    });

    it('returns null for no keys, an unknown kind, and a malformed study key', () => {
      expect(noteSourceNav({})).toBeNull();
      expect(noteSourceNav({ keys: [] })).toBeNull();
      expect(noteSourceNav({ keys: ['garden:img-7:0'] })).toBeNull();
      // 'study:matthew:37' has no -<chapter> to split, so the guard fails and
      // the function falls through to null rather than inventing a chapter.
      expect(noteSourceNav({ keys: ['study:matthew:37'] })).toBeNull();
    });
  });

  /* noteSourceSegments — the per-segment sibling of label+nav.
     noteSourceLabel flattens a multi-chapter note into one string and
     noteSourceNav only ever resolves keys[0], so every segment past the first
     was dead text on the row. This returns one tappable entry per chapter-group
     (same grouping the label is built from) with verseEnd filled in so the whole
     span flash-highlights on arrival. Both older functions keep their exact
     signatures — the 25 assertions above must not need a single edit. */
  describe('noteSourceSegments', () => {
    it('a multi-chapter note yields ONE segment per chapter-group, each navigable', () => {
      const note = { keys: ['bible:john:3:16', 'bible:john:4:1', 'bible:john:4:2'] };
      const segs = noteSourceSegments(note);
      expect(segs.map(s => s.label)).toEqual(['John 3:16', 'John 4:1-2']);
      // Second segment was unreachable before — the row always went to keys[0].
      expect(segs[1].nav).toEqual({
        type: 'bible', key: 'bible:john:4:1', bookId: 'john', chapter: 4, verse: 1, verseEnd: 2,
      });
      expect(segs.map(s => s.label).join(' · ')).toBe(noteSourceLabel(note));
    });

    it('verseEnd is populated for a range so the WHOLE span flash-highlights', () => {
      const segs = noteSourceSegments({
        keys: ['bible:psalms:121:5', 'bible:psalms:121:6', 'bible:psalms:121:7', 'bible:psalms:121:8'],
      });
      expect(segs[0].nav).toMatchObject({ verse: 5, verseEnd: 8 });
      // A single-verse group carries no verseEnd (nothing to span).
      expect(noteSourceSegments({ keys: ['bible:psalms:23:1'] })[0].nav.verseEnd).toBeUndefined();
    });
  });
});

describe('refHeading', () => {
  it('takes the edition off the reference; one with no tag is the NKJV the corpora hold', () => {
    expect(refHeading('John 7:37-39 (GNT)')).toEqual({ name: 'John 7:37-39', edition: 'GNT' });
    expect(refHeading('Isaiah 9:6 (HNV & CEB)')).toEqual({ name: 'Isaiah 9:6', edition: 'HNV & CEB' });
    expect(refHeading('John 14:15-17')).toEqual({ name: 'John 14:15-17', edition: 'NKJV' });
  });
});

describe('passageOf', () => {
  const para = (v) => ({ type: 'para', segments: [{ t: 'text', v }] });
  const blocks = [
    para('An opening. Thus says The Lord: Hear Me. Follow Me and live. Another word.'),
    { type: 'poetry', lines: [[{ t: 'text', v: 'How long, O people?' }], [{ t: 'text', v: 'How long shall it be?' }]] },
    para('The end of it.'),
  ];
  it('takes whole sentences round the words, exactly as they stand', () => {
    expect(passageOf(blocks, { start: 'says The Lord', end: 'Follow Me' })).toEqual(['Thus says The Lord: Hear Me. Follow Me and live.']);
  });
  it('finds nothing rather than guess', () => {
    expect(passageOf(blocks, { start: 'words that are not here', end: '' })).toEqual([]);
    expect(passageOf(null, { start: 'x', end: '' })).toEqual([]);
  });
});

describe('where a footnote leads', () => {
  const g = globalThis;
  const STUDY = 'The State of the Dead';
  const SITE = 'https://www.thevolumesoftruth.com/';
  const PART = SITE + 'The_State_of_the_Dead#PART_2_-_Q_.26_A:_What_is_the_Fate_of_the_Wicked.3F';
  beforeEach(() => {
    g.VOT_LETTER_REGISTRY = new Map([
      [STUDY + '::' + STUDY, { id: 'sotd-1', screen: 'bible-study-chapter', studyId: 'sotd', studyChapterId: 'sotd-1', isStudy: true }],
      ['Answers Only God Can Give::Regarding True Repentance', {}],
      ['Volume Three::Death and Deliverance', { id: 'death', volKey: 'three' }],
    ]);
    g.BIBLE_STUDIES = [{ id: 'sotd', slug: 'sotd', title: STUDY, chapters: [
      { id: 'sotd-1', title: 'Introduction' }, { id: 'sotd-2', title: 'Q & A: What is the State of the Dead?' }, { id: 'sotd-3', title: 'Q & A: What is the Fate of the Wicked?',
        blocks: [{ type: 'para', segments: [] }, { type: 'heading', text: '(*Verses Often Stumbled Over)' }] }] }];
    g.COLLECTIONS = [{ key: 'three', label: 'Volume Three', registryLabel: 'Volume Three' }];
  });
  afterEach(() => { for (const k of ['VOT_LETTER_REGISTRY', 'BIBLE_STUDIES', 'COLLECTIONS']) delete g[k]; delete window.__loadAnswersCorpus; vi.restoreAllMocks(); });

  /* reader-behaviour-n1: a footnote naming one part of a study opened it at its first chapter; the registry keys a study
     by its first chapter only. */
  describe('a footnote naming one part of a study lands on that part', () => {
    it('with its own in-app link, the corpus object untouched', () => {
      const fn = { type: 'note', text: 'See: "PART 2"', url: PART, link: { collection: STUDY, letterTitle: STUDY } };
      expect(footnoteInAppLink(fn)).toMatchObject({ study: true, studyChapterId: 'sotd-3', partTitle: 'Q & A: What is the Fate of the Wicked?' });
      expect(fn.link).toEqual({ collection: STUDY, letterTitle: STUDY });
      expect(noteFace(fn).tag).toBe('Q & A: What is the Fate of the Wicked?');
    });
  });

  describe('openInAppPage', () => {
    const page = { title: 'Regarding True Repentance', answers: true };
    it('fetches the topics first when they are not on the page, and falls back to the web', async () => {
      const web = vi.spyOn(window, 'open').mockImplementation(() => null);
      const go = vi.fn();
      const all = g.VOT_LETTER_REGISTRY;
      g.VOT_LETTER_REGISTRY = new Map();
      window.__loadAnswersCorpus = vi.fn(async () => { g.VOT_LETTER_REGISTRY = all; });
      openInAppPage(page, 'https://a.test/x', go);
      expect(go).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(go).toHaveBeenCalledWith(inAppLinkForTitle(page.title, true)));
      expect(web).not.toHaveBeenCalled();
      window.__loadAnswersCorpus = vi.fn(async () => { throw new Error('offline'); });
      g.VOT_LETTER_REGISTRY = new Map();
      openInAppPage(page, 'https://a.test/x', go);
      await vi.waitFor(() => expect(web).toHaveBeenCalledWith('https://a.test/x', '_blank', 'noopener'));
      expect(go).toHaveBeenCalledTimes(1);
    });
  });

  describe('a study before its file is on the page', () => {
    const NOTE = { type: 'note', text: 'See the study', link: { collection: STUDY, letterTitle: STUDY }, url: PART };
    const known = g.VOT_LETTER_REGISTRY;
    let studies, table;
    beforeEach(() => { studies = g.BIBLE_STUDIES; table = g.VOT_LETTER_REGISTRY; delete g.BIBLE_STUDIES; g.VOT_LETTER_REGISTRY = new Map(); document.body.innerHTML = ''; });
    afterEach(() => { delete g.loadBibleStudies; setReadingHost(null); g.VOT_LETTER_REGISTRY = known; });
    const lands = (ok = true) => { g.loadBibleStudies = vi.fn(async () => { if (ok) { g.BIBLE_STUDIES = studies; g.VOT_LETTER_REGISTRY = table; } return ok; }); };
    const said = () => document.body.textContent;

    it('a tap waits for the file, then opens the part the note names', async () => {
      lands();
      const go = vi.fn();
      whenKnown(footnoteInAppLink(NOTE), go);
      expect(go).not.toHaveBeenCalled();
      expect(said()).toContain('Loading the study…');
      await vi.waitFor(() => expect(go).toHaveBeenCalledTimes(1));
      expect(go.mock.calls[0][0]).toMatchObject({ study: true, studyChapterId: 'sotd-3' });
    });
    it('says so when the file does not come', async () => {
      lands(false);
      const go = vi.fn();
      whenKnown(footnoteInAppLink(NOTE), go);
      await vi.waitFor(() => expect(said()).toContain('Couldn’t load the study.'));
      expect(go).not.toHaveBeenCalled();
    });
    it('a reader who has gone on is left where he is', async () => {
      lands();
      let tab = { screen: 'vot-three-letter', letterId: 'death' };
      setReadingHost({ tab: () => tab, patch: () => {} });
      const go = vi.fn();
      whenKnown(footnoteInAppLink(NOTE), go);
      tab = { screen: 'bible-ch', bookId: 'john', chapterNum: 3 };
      await g.loadBibleStudies.mock.results[0].value;
      await Promise.resolve();
      expect(go).not.toHaveBeenCalled();
    });
  });
});

describe("a link's ends", () => {
  const V28 = 'And we know that all things work together for good to those who love God';
  const K28 = 'And we know that all things work together for good to them that love God';
  const reads = (translation) => { globalThis.StateStore = { get: () => ({ settings: { translation } }) }; };
  const end = (over) => ({ type: 'bible', key: 'bible:romans:8:28', bookId: 'romans', chapter: 8, verse: 28, label: 'Romans 8:28', ...over });

  beforeEach(() => {
    window.__ALL_BOOKS = { romans: { id: 'romans', title: 'Romans', chapters: [{ num: 8, sections: [{ verses: [{ n: 28, text: V28 }, { n: 29, text: 'For whom He foreknew' }] }] }] } };
    window.BIBLE_KJV = { romans: { 8: [{ n: 28, text: K28 }, { n: 29, text: 'For whom he did foreknow' }] } };
    window.BIBLE_ORIG = { romans: { 8: [{ n: 28, text: 'οἴδαμεν δὲ' }] } };
    window.MATTHEW = { chapters: [{ num: 5, verses: [{ n: 3, text: 'Blessed are the poor in spirit' }] }] };
  });
  afterEach(() => { for (const k of ['StateStore', '__ALL_BOOKS', 'BIBLE_KJV', 'BIBLE_ORIG', 'MATTHEW']) delete globalThis[k]; });

  describe('the words of an end', () => {
    it('a verse is in the reader\u2019s own Bible, however it was chosen and whatever was kept of it', () => {
      reads('kjv');
      expect(endWords(end({ preview: V28 }))).toBe(K28);                       // typed: "Romans 8:28"
      expect(endWords(end({ text: V28, preview: V28 }))).toBe(K28);            // the whole verse, in the verse picker
      expect(endWords(end({ verseEnd: 29 }))).toBe(K28 + ' For whom he did foreknow');
      reads('nkjv');
      expect(endWords(end({ preview: K28 }))).toBe(V28);
    });
    it('words chosen in a text stay the words that were chosen', () => {
      reads('kjv');
      expect(endWords(end({ start: 12, end: 23, text: 'all things work' }))).toBe('all things work');
      expect(endWords(end({ key: 'bible:romans:8:28:17-38', partial: true, text: 'all things work', preview: 'all things work' }))).toBe('all things work');
    });
  });

  it('a verse the reader\u2019s Bible leaves out is in the NKJV\u2019s words, and the card says so', () => {
    reads('bsb');
    window.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'bsb', label: 'BSB' }];
    window.BIBLE_BSB = { romans: { 8: [{ n: 28, text: 'And we know that God works all things together' }] } };
    try {
      expect([endWords(end({ verse: 29 })), endPlace(end({ verse: 29 }))]).toEqual(['For whom He foreknew', 'New Testament \u00b7 NKJV']);
      expect(endPlace(end({ verseEnd: 29 }))).toBe('New Testament \u00b7 BSB; 29 NKJV');
      expect(endPlace(end())).toBe('New Testament');
      expect(endPlace(end({ verse: 29, start: 9, end: 20, text: 'He foreknew' })), 'chosen words are whose they were').toBe('New Testament');
    } finally { delete window.BIBLE_BSB; delete window.TRANSLATION_OPTIONS; }
  });
});

describe('shelves', () => {
  /** The first letter of a volume, by the index the build writes. @param {string} col */
  const firstOf = (col) => /** @type {any} */ (readingOrder().find((p) => p.kind === 'letter' && p.col === col)).id;
  /** @param {string} key */
  const shelf = (key) => madePlace(key).shelf.label;

  describe('madePlace', () => {
    it('names the shelf of every kind of key, before any text file is loaded', () => {
      expect(shelf('bible:isaiah:40:31')).toBe('Isaiah');
      expect(shelf('bible:matthew-plain:5:3')).toBe('Matthew');
      expect(shelf('study:matthew-5:12-s0')).toBe('Matthew Study Bible');
      expect(shelf('bible:matthew:5')).toBe('Matthew Study Bible');   // a bookmark on its chapter
      expect(shelf('letter:' + firstOf('two') + ':4')).toBe('Volume Two');
      expect(shelf('letter:' + firstOf('two') + ':4:ot:1')).toBe('Volume Two');
      expect(shelf('wtlb:' + firstOf('wtlb1') + ':0')).toBe('Words To Live By: Part One');
      expect(shelf('blessed:' + firstOf('blessed') + ':0')).toBe('The Blessed');
      expect(shelf('wtlb:' + firstOf('answers') + ':0')).toBe('Answers Only God Can Give');
      expect(shelf('journal:e1:b1')).toBe('Your journal');
      expect(['introduction', 'wtlb2-introduction', 'blessed-introduction'].map((id) => shelf('wtlb:' + id + ':0'))).toEqual(['Words To Live By: Part One', 'Words To Live By: Part Two', 'The Blessed']);
    });
    it('orders as it is read: the Bible, the Volumes, the studies, Answers', () => {
      const keys = ['wtlb:' + firstOf('answers') + ':0', 'study:matthew-5:3', 'letter:' + firstOf('two') + ':0', 'letter:' + firstOf('one') + ':0', 'bible:acts:2:1', 'bible:isaiah:40:31', 'bible:isaiah:40:4', 'bible:isaiah:9:6'];
      expect([...keys].sort(readOrder)).toEqual([...keys].reverse());
    });
  });

  describe('keyOrder', () => {
    // lane marks 12-27: a highlight over a page he had added a paragraph to read in the order the paragraphs were written
    it('his journal page in the order it stands, a paragraph written later between two others', () => {
      /** @type {any} */ (globalThis).JournalStore = { get: (/** @type {string} */ id) => (id === 'j_1' ? { blocks: [{ id: 'b_100_a' }, { id: 'b_300_c' }, { id: 'b_200_b' }] } : null) };
      try {
        expect(['journal:j_1:b_100_a', 'journal:j_1:b_200_b', 'journal:j_1:b_300_c'].sort(keyOrder)).toEqual(['journal:j_1:b_100_a', 'journal:j_1:b_300_c', 'journal:j_1:b_200_b']);
        expect(['journal:gone:b_2', 'journal:gone:b_1'].sort(keyOrder)).toEqual(['journal:gone:b_1', 'journal:gone:b_2']);
      } finally { delete /** @type {any} */ (globalThis).JournalStore; }
    });
  });
});

describe('journal entries about a page', () => {
  const g = globalThis;
  let list, ready;
  const e = (id, blocks, more = {}) => ({ id, title: '', blocks, created: 1000 + list.length, updated: 9000 - list.length, ...more });
  const at = (page) => entriesAt(page).map((x) => x.id);
  beforeEach(() => {
    list = []; ready = true;
    g.JournalHelpers = JournalHelpers;
    g.JournalStore = { all: () => list.slice(), isReady: () => ready };
    g.COL_BY_LETTER_SC = new Map([['vot-one-letter', { volKey: 'one' }]]);
  });
  afterEach(() => { delete g.JournalStore; delete g.JournalHelpers; delete g.COL_BY_LETTER_SC; });

  describe('journal-here', () => {
    it('waits for the journal to be on the page before it is read through', () => {
      ready = false; readJournal(); expect(journalRead()).toBe(false);
      ready = true; readJournal(); expect(journalRead()).toBe(true);
    });
    it('a card, a passage, a marked reference, and one written plainly, in the title or a caption too; newest first', () => {
      list.push(e('card', [{ type: 'chapter-card', bookId: 'john', chapter: 15 }]));
      list.push(e('passage', [{ type: 'verse-block', ref: 'John 15:4-7', bookId: 'john', chapter: 15, verse: 4 }]));
      list.push(e('oldPassage', [{ type: 'verse-block', ref: 'John 15:4-7' }]));
      list.push(e('marked', [{ type: 'p', text: 'Stay. {{ref:John 15:4}}' }]));
      list.push(e('plain', [{ type: 'p', text: 'I read John 15 again.' }]));
      list.push(e('title', [], { title: 'John 15' }));
      list.push(e('caption', [{ type: 'image', mediaId: 'm', caption: 'The vine, John 15:1' }]));
      list.push(e('other', [{ type: 'p', text: '1 John 5:15 and John 16' }]));
      expect(at('chapter:john:15')).toEqual(['caption', 'title', 'plain', 'marked', 'oldPassage', 'passage', 'card']);
    });
    it('Matthew in the Bible and in the study is one chapter', () => {
      list.push(e('study', [{ type: 'chapter-card', bookId: 'matthew', chapter: 11, isStudy: true }]));
      list.push(e('bible', [{ type: 'chapter-card', bookId: 'matthew-plain', chapter: 11 }]));
      for (const bookId of ['matthew', 'matthew-plain']) expect(at(pageOfCard({ type: 'chapter-card', bookId, chapter: 11 }))).toEqual(['bible', 'study']);
    });
    it('a letter by its volume and its id: a card, a link in the words, and a note or bookmark made there', () => {
      JournalHelpers.refKeyToEndpoint = ((was) => (key) => (/^(note|bookmark):/.test(key) ? { type: 'letter', letterId: 'christmas', screen: 'vot-one-letter' } : was(key)))(JournalHelpers.refKeyToEndpoint);
      list.push(e('card', [{ type: 'letter-card', volKey: 'one', letterId: 'christmas' }]));
      list.push(e('link', [{ type: 'p', text: 'see [[letter:one/christmas]]' }]));
      list.push(e('note', [{ type: 'note-card', noteGroupId: 'n1' }]));
      list.push(e('elsewhere', [{ type: 'letter-card', volKey: 'two', letterId: 'christmas' }]));
      expect(at(pageOfCard({ type: 'letter-card', volKey: 'one', letterId: 'christmas' }))).toEqual(['note', 'link', 'card']);
    });
    it('the entry begun on a page today: the newest whose first card is that page; not one from another day, nor one that only names it', () => {
      const card = { type: 'chapter-card', bookId: 'john', chapter: 15 }, now = Date.now(), midnight = new Date().setHours(0, 0, 0, 0);
      expect(begunToday(card)).toBeUndefined();
      list.push(e('yesterday', [card], { created: midnight - 1 }));
      list.push(e('named', [{ type: 'p', text: 'John 15 again.' }], { created: now }));
      list.push(e('another', [{ type: 'letter-card', volKey: 'one', letterId: 'christmas' }, card], { created: now }));
      expect(begunToday(card)).toBeUndefined();
      list.push(e('first', [card, { type: 'p', text: 'Abide.' }], { created: midnight }));
      expect(begunToday(card)).toBe('first');
      list.push(e('second', [{ type: 'p', text: 'Above the card.' }, card], { created: Math.max(now, midnight + 1) }));
      expect(begunToday(card)).toBe('second');
      expect(begunToday({ type: 'letter-card', volKey: 'one', letterId: 'christmas' })).toBe('another');
    });
    it('an entry rewritten is read again', () => {
      list.push(e('a', [{ type: 'p', text: 'Psalm 23' }]));
      expect(at('chapter:psalms:23')).toEqual(['a']);
      list[0] = { ...list[0], blocks: [{ type: 'p', text: 'Psalm 24' }] };
      expect(at('chapter:psalms:23')).toEqual([]);
      expect(at('chapter:psalms:24')).toEqual(['a']);
    });
  });
});

describe('cards put into a journal entry', () => {
  const BLOCK = { kind: 'made-block' };

  let newBlockMock;

  beforeEach(() => {
    newBlockMock = vi.fn(() => BLOCK);
    vi.stubGlobal('JournalHelpers', { newBlock: newBlockMock });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function newBlockArgs(i = 0) {
    return newBlockMock.mock.calls[i];
  }

  describe('targetToJournalBlock', () => {
    it('bible excerpt with a label uses the label as the ref', () => {
      const out = targetToJournalBlock(
        { type: 'bible', text: 'In the beginning', label: 'Gen 1:1', partial: true, bookId: 'gen', chapter: 1, verse: 1 },
        null, true,
      );
      expect(out).toBe(BLOCK);
      expect(newBlockArgs()).toEqual(['verse-block', {
        ref: 'Gen 1:1', text: 'In the beginning', partial: true,
        bookId: 'gen', chapter: 1, verse: 1, verseEnd: null, isStudy: false,
      }]);
    });

    it('letter with volKey and letterId is a letter card', () => {
      const out = targetToJournalBlock(
        { type: 'letter', volKey: 'v1', letterId: 'L12' }, null, false,
      );
      expect(out).toBe(BLOCK);
      expect(newBlockArgs()).toEqual(['letter-card', { volKey: 'v1', letterId: 'L12' }]);
    });

    // ov3-write: a study is no collection, so its chapters came with no volKey, and picking one put nothing in the entry.
    it('a Bible study\'s chapter goes by "study", with studyId and studyChapterId', () => {
      targetToJournalBlock(
        { type: 'study-letter', collection: 'YAHUSHUA More Than a Man', letterId: 'L1', studyId: 'st1', studyChapterId: 'SC9' },
        null, false,
      );
      expect(newBlockArgs()[1]).toEqual({
        volKey: 'study', letterId: 'L1', studyId: 'st1', studyChapterId: 'SC9',
      });
    });

    it('letter excerpt adds excerpt, blockKey, start and end', () => {
      targetToJournalBlock(
        { type: 'letter', volKey: 'v1', letterId: 'L1', text: 'excerpt text', blockKey: 'bk', start: 4, end: 9 },
        null, true,
      );
      expect(newBlockArgs()[1]).toEqual({
        volKey: 'v1', letterId: 'L1', excerpt: 'excerpt text', blockKey: 'bk', start: 4, end: 9,
      });
    });
  });

  describe('openJournalLinkPicker', () => {
    afterEach(() => { delete window.__openLinkPickerForTarget; });

    it('opens the bridge with the kind and hands the made block to onInsertBlock', () => {
      const bridge = vi.fn();
      window.__openLinkPickerForTarget = bridge;
      const onInsertBlock = vi.fn();
      openJournalLinkPicker('card', onInsertBlock);
      expect(bridge).toHaveBeenCalledTimes(1);
      expect(bridge.mock.calls[0][0]).toBe('card');
      const cb = bridge.mock.calls[0][1];
      cb({ type: 'bible', text: 't', label: 'L', bookId: 'gen', chapter: 1 }, null);
      expect(onInsertBlock).toHaveBeenCalledWith(BLOCK);
    });
  });
});
