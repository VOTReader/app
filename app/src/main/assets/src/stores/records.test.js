// @ts-nocheck
/* The small stores, each by what its reader would miss: marks, bookmarks, notes, links, history, counts, the order of Home, the
   listening library. That each of them survives a full disk, a reload, a second window and a damaged backup is
   store-safety-matrix.test.js. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi, beforeAll, afterAll } from 'vitest';
import { AnnotationStore } from './annotation-store.js';
import { BookmarkStore } from './bookmark-store.js';
import { _bookmarkWords } from '../utils/bookmark-source.js';
import { NoteStore } from './note-store.js';
import { NotebookStore } from './notebook-store.js';
import { LinkStore, persistLink } from './link-store.js';
import { mergeArrayStore, mergeAudioLibraryStore } from './store-merge.js';
import { keepListMembers } from './list-members.js';
import { DiagnosticLog } from '../utils/diagnostic-log.js';
import { JournalStore, JournalNotebookStore } from './journal-store.js';
import { HistoryStore } from './history-store.js';
import { RecentNavStore } from './recent-nav-store.js';
import { HomeOrderStore, DEFAULT_HOME_ORDER } from './home-order-store.js';
import { LibraryOrderStore, DEFAULT_LIBRARY_ORDER } from './library-order-store.js';
import { JournalStatsStore } from './journal-stats-store.js';
import { ReadingStreakStore } from './reading-streak-store.js';
import { ReadingStatsStore } from './reading-stats-store.js';
import { AudioLibraryStore, MAX_SAVED_AUDIO_TRACKS, normalizeAudioLibrary } from './audio-library-store.js';
import { AUDIO_RELEASE_PREFIX } from '../utils/audio-track.js';
import { IDBAdapter } from './idb-adapter.js';
import { AudioPositionsStore, MAX_AUDIO_POSITIONS, normalizeAudioPositions } from './audio-positions-store.js';
import { StateStore } from './state-store.js';

describe('marks', () => {
  beforeEach(() => {
    // Isolate each test: clear localStorage + bust the AnnotationStore
    // module cache so a fresh load() picks up the cleared storage.
    localStorage.clear();
    AnnotationStore._resetForTests({ forceLoaded: true });
  });

  describe('AnnotationStore — replaceAll drops malformed segments (ds5 s09.2)', () => {
    it('a null or shapeless segment in a backup is dropped, so removeGroup still works for that key', () => {
      AnnotationStore.replaceAll(/** @type {any} */ ({
        'b-1-1': [null, { id: 'a1', groupId: 'g1', color: 'yellow' }, 'junk', { groupId: 'g2' }],
        'b-1-2': 'not-an-array',
        'b-1-3': [null],
      }));
      expect(AnnotationStore.get('b-1-1')).toEqual([{ id: 'a1', groupId: 'g1', color: 'yellow' }, { groupId: 'g2' }]);
      expect(Object.keys(AnnotationStore._load())).toEqual(['b-1-1']);
      expect(() => AnnotationStore.removeGroup('g1')).not.toThrow();
      expect(AnnotationStore.get('b-1-1')).toEqual([{ groupId: 'g2' }]);
    });
  });

  describe('AnnotationStore — branch coverage (tests-6 item 6)', () => {
    /** @param {string} id @param {string} groupId @param {number} [start] @param {number} [end] @returns {{ id: string, groupId: string, kind: 'highlight', color: string, start: number, end: number, text: string }} */
    const ann = (id, groupId, start = 0, end = 10) => ({
      id, groupId, kind: 'highlight', color: 'yellow', start, end, text: id,
    });

    // review of 12-24: a mark over verses 7 and 8, verse 8 marked before, went out as "Isaiah 53:8-7"
    it('getByGroup gives them in the order they are read, whichever was marked first', () => {
      const mark = (/** @type {string} */ key, /** @type {string} */ groupId) => AnnotationStore.add(key, { id: key + groupId, groupId, kind: 'highlight', start: 0, end: 5, color: 'yellow', text: 'words', created: 1 });
      const order = (/** @type {string[]} */ keys) => { keys.forEach((k) => mark(k, keys[0])); return AnnotationStore.getByGroup(keys[0]).map((x) => x.key); };
      mark('bible:isaiah:53:8', 'before');
      mark('bible:isaiah:53:10', 'before');
      expect(order(['bible:isaiah:53:7', 'bible:isaiah:53:8', 'bible:isaiah:53:9', 'bible:isaiah:53:10'])).toEqual(['bible:isaiah:53:7', 'bible:isaiah:53:8', 'bible:isaiah:53:9', 'bible:isaiah:53:10']);
      // A prophecy card: the Old Testament's words stand over the New's.
      expect(order(['letter:more-than-a-man:2:ot:1', 'letter:more-than-a-man:2:nt:0', 'letter:more-than-a-man:2:vot:0'])).toEqual(['letter:more-than-a-man:2:ot:1', 'letter:more-than-a-man:2:nt:0', 'letter:more-than-a-man:2:vot:0']);
      // An answer's block ids do not always follow its page: as they were marked.
      expect(order(['wtlb:abortion:12', 'wtlb:abortion:3'])).toEqual(['wtlb:abortion:12', 'wtlb:abortion:3']);
    });

    it('recolorGroup makes an old note-kind mark a highlight, so its new color shows', () => {
      AnnotationStore.add('k:old', { ...ann('o1', 'g_old'), kind: 'note' });
      AnnotationStore.recolorGroup('g_old', 'green');
      expect(AnnotationStore.get('k:old')[0]).toMatchObject({ kind: 'highlight', color: 'green' });
    });

    it('convertGroup touches only the matching group', () => {
      AnnotationStore.add('k:cv', ann('v1', 'g1'));
      AnnotationStore.add('k:cv', ann('v2', 'g2'));
      AnnotationStore.convertGroup('g1', 'note');
      const [one, two] = AnnotationStore.get('k:cv');
      expect(one.kind).toBe('note');
      expect(two.kind).toBe('highlight');
    });
  });
});

describe('bookmarks', () => {
  beforeEach(() => {
    localStorage.clear();
    BookmarkStore._resetForTests({ forceLoaded: true });
  });

  // W10 (sweep 2026-10-13): an imported list arrived unchecked, and one null or
  // hlKey-less entry made a lookup throw while a letter, chapter, study or WTLB
  // screen rendered. replaceAll keeps only what add() would accept; the lookups
  // step over anything an earlier import already stored.
  describe('BookmarkStore — damaged imports (W10)', () => {
    const good = { id: 'b1', hlKey: 'letter:the-wide-path:2', label: 'A', created: 1, updated: 1 };

    it('the lookups step over damaged entries already in the store', () => {
      BookmarkStore._cache = /** @type {any} */ ([null, { id: 'b2' }, { id: 'b3', hlKey: 7 }, good]);
      expect(BookmarkStore.ofPage('letter:the-wide-path').id).toBe('b1');
      expect(BookmarkStore.count()).toBe(1);
      expect(BookmarkStore.get('b1').hlKey).toBe('letter:the-wide-path');
      expect(BookmarkStore.get('b2')).toBeNull();
      expect(BookmarkStore.get('nope')).toBeNull();
      BookmarkStore.update('b1', { label: 'B' });
      expect(BookmarkStore.get('b1').label).toBe('B');
      BookmarkStore.remove('b1');
      expect(BookmarkStore.get('b1')).toBeNull();
      expect(BookmarkStore.records()).toHaveLength(3);
    });
  });

  // Corbin 2026-12-26: "Bookmarks should be just a letter or a chapter, not a portion of either".
  describe('BookmarkStore — one bookmark for a page', () => {
    /* One of every kind an earlier version made, by the day it could be made. */
    const OLD = [
      { id: 'page', hlKey: 'letter:the-wide-path', label: 'The Wide Path', created: 10, updated: 10 },
      { id: 'line', hlKey: 'letter:the-wide-path:2:10-40', label: 'Broad is the way of destruction', text: 'Broad is the way of destruction', created: 20, updated: 20 },
      { id: 'named', hlKey: 'letter:the-wide-path:4', label: 'For Dad', text: 'Turn from it, and pass on', thought: 'read it to him', created: 30, updated: 30 },
      { id: 'verse', hlKey: 'bible:john:3:16', label: 'John 3', text: 'For God so loved the world', created: 40, updated: 40 },
      { id: 'verse2', hlKey: 'bible:john:3:3:0-12', label: 'Born again', thought: 'ask Him', created: 5, updated: 50 },
      { id: 'chapter', hlKey: 'bible:psalms:23', label: 'Psalms 23', created: 60, updated: 60 },
      { id: 'study', hlKey: 'study:matthew-5:12-s0', label: 'Matthew 5 (Study)', created: 70, updated: 70 },
      { id: 'study2', hlKey: 'bible:matthew:5:8', label: 'The pure in heart', created: 80, updated: 80 },
      { id: 'wtlb', hlKey: 'wtlb:matters-of-the-heart:0', label: 'Matters of The Heart', created: 90, updated: 90 },
      { id: 'intro', hlKey: 'wtlb:blessed-introduction:3', label: 'Bookmark', created: 100, updated: 100 },
      { id: 'journal', hlKey: 'journal:e1:b7', label: 'my prayer', created: 110, updated: 110 },
    ];
    const seed = () => BookmarkStore.replaceAll(JSON.parse(JSON.stringify(OLD)));
    const stored = () => JSON.parse(JSON.stringify(BookmarkStore.records()));
    beforeEach(() => { globalThis._bookmarkWords = _bookmarkWords; });
    afterEach(() => { delete globalThis._bookmarkWords; });

    it('shows every old bookmark as its letter or chapter, once', () => {
      seed();
      expect(BookmarkStore.all().map((b) => b.hlKey)).toEqual(['letter:the-wide-path', 'bible:john:3', 'bible:psalms:23',
        'study:matthew-5', 'wtlb:matters-of-the-heart', 'wtlb:blessed-introduction', 'journal:e1']);
      expect(BookmarkStore.count()).toBe(7);
      expect(stored()).toEqual(OLD);   // and nothing stored was touched
    });

    it('keeps what he typed: names and thoughts, not the words the app quoted for him', () => {
      seed();
      const letter = BookmarkStore.ofPage('letter:the-wide-path');
      expect(letter).toMatchObject({ id: 'named', label: 'For Dad', thought: 'read it to him', created: 30, updated: 30, ids: ['page', 'line', 'named'] });
      expect(BookmarkStore.ofPage('bible:john:3')).toMatchObject({ label: 'Born again', thought: 'ask Him' });
      expect(BookmarkStore.ofPage('bible:psalms:23').label).toBe('Psalm 23');
      expect(BookmarkStore.ofPage('wtlb:blessed-introduction').label).toBe('Introduction');
      BookmarkStore.update('named', { label: 'For Dad' });
      BookmarkStore.add({ id: 'more', hlKey: 'bible:john:3:30', label: 'He must increase', thought: 'and I decrease', created: 200, updated: 200 });
      expect(BookmarkStore.ofPage('bible:john:3')).toMatchObject({ label: 'He must increase\u00a0· Born again', thought: 'and I decrease\nask Him' });
    });

    it('answers for any key on the page, and for no neighbor', () => {
      seed();
      expect(BookmarkStore.ofPage('bible:john:3:99').hlKey).toBe('bible:john:3');
      expect(BookmarkStore.ofPage('bible:matthew:5').hlKey).toBe('study:matthew-5');
      for (const k of ['bible:john:30', 'bible:john:1', 'letter:the-wide', 'letter:the-wide-path-two', 'wtlb:introduction', 'study:matthew-50']) expect(BookmarkStore.ofPage(k)).toBeNull();
    });

    it('nobody loses his place: the page knows the lines it was marked at, the newest first', () => {
      seed();
      const at = (k) => BookmarkStore.ofPage(k).places.map((p) => [p.key, p.name]);
      expect(at('letter:the-wide-path')).toEqual([['letter:the-wide-path:4', '“Turn from it, and pass on”'], ['letter:the-wide-path:2:10-40', '“Broad is the way of destruction”']]);
      expect(at('bible:john:3')).toEqual([['bible:john:3:3:0-12', 'verse 3'], ['bible:john:3:16', 'verse 16']]);
      expect(at('study:matthew-5')).toEqual([['bible:matthew:5:8', 'verse 8'], ['study:matthew-5:12-s0', 'verse 12']]);
      expect(at('bible:psalms:23')).toEqual([]);
      expect(BookmarkStore.ofPage('letter:the-wide-path').places[0].text).toBe('Turn from it, and pass on');
    });

    it('two marks in one paragraph are two places, and a name given to all of them names none', () => {
      BookmarkStore.replaceAll([{ id: 'a', hlKey: 'letter:x:4:1-9', label: 'One', created: 1, updated: 1 }, { id: 'b', hlKey: 'letter:x:4', label: 'Two', created: 2, updated: 2 },
        { id: 'c', hlKey: 'letter:x:7', label: 'Three', created: 3, updated: 3 }]);
      expect(BookmarkStore.get('a').places.map((p) => p.said)).toEqual(['Three', 'Two', 'One']);
      BookmarkStore.update('a', { label: 'Hope' });
      expect(BookmarkStore.get('a').places.map((p) => p.name)).toEqual(['“Hope”', 'place 2', 'place 3']);
    });

    it('a new name goes on every record of the page, and keeps its date, its thoughts and its places', () => {
      seed();
      const before = BookmarkStore.get('line');
      BookmarkStore.update('line', { label: 'The narrow gate' });
      const but = (/** @type {any} */ b) => ({ ...b, whole: '', places: b.places.map((/** @type {any} */ p) => ({ ...p, said: '', his: '' })) });   // what he says of a place holds the name
      expect(but(BookmarkStore.get('page'))).toEqual(but({ ...before, label: 'The narrow gate', updated: 31 }));
      expect(stored().filter((b) => b.label === 'The narrow gate').map((b) => [b.id, b.updated])).toEqual([['page', 11], ['line', 21], ['named', 31]]);
      expect(BookmarkStore.ofPage('bible:john:3').label).toBe('Born again');
    });

    /* The name is written while it is typed (use-kept-name.js), so Cancel comes after a write: it gave every record the names of all. */
    it('a name taken back: each record of the page has its own again, whatever the page was called meanwhile', () => {
      const own = (recs) => recs.map((b) => ({ ...b, updated: 0 }));
      for (const id of ['line', 'verse', 'chapter']) {
        for (const name of ['Prayer', 'bookmark', 'the wide path']) {   // the last two are read as the page's own title
          seed();
          const back = BookmarkStore.update(id, { label: name });
          BookmarkStore.update(id, { label: name + ' for Anna' });
          back();
          expect(own(stored()), id + ', ' + name).toEqual(own(OLD));
        }
      }
      const kept = [{ id: 'n', hlKey: 'letter:x', label: 'Mine', named: true, created: 1, updated: 1 }, { id: 'o', hlKey: 'letter:x:4', created: 1, updated: 1 }];
      BookmarkStore.replaceAll(kept);
      BookmarkStore.update('n', { label: 'Other' })();
      expect(own(stored())).toEqual(own(kept));
      expect(BookmarkStore.update('gone', { label: 'Other' })()).toBeUndefined();
      expect(own(stored())).toEqual(own(kept));
    });

    it('a delete takes the whole page and nothing else', () => {
      seed();
      BookmarkStore.remove('line');
      expect(BookmarkStore.ofPage('letter:the-wide-path')).toBeNull();
      expect(stored()).toEqual(OLD.slice(3));
    });

    it('a quoted line that cannot be told from a name is shown under the title, never dropped', () => {
      const cut = 'w'.repeat(117) + '...', words = 'Enter through the narrow gate';
      BookmarkStore.replaceAll([
        { id: 'cut', hlKey: 'letter:x:1:0-300', label: cut, created: 1, updated: 1 },
        { id: 'maybe', hlKey: 'letter:x:2:5-' + (5 + words.length), label: words, created: 2, updated: 2 },
        { id: 'short', hlKey: 'letter:x:3:5-60', label: 'Hold on', created: 3, updated: 3 },
      ]);
      expect(BookmarkStore.ofPage('letter:x')).toMatchObject({ label: 'Hold on', thought: words });
    });
  });

  describe('BookmarkStore — restore() (0610: Undo after a delete)', () => {
    const seed = () => {
      BookmarkStore.add({ id: 'b1', hlKey: 'bible:genesis:1', label: 'One', created: 1, updated: 1 });
      BookmarkStore.add({ id: 'b2', hlKey: 'bible:genesis:2', label: 'Two', thought: 'why', created: 2, updated: 3 });
      BookmarkStore.add({ id: 'b3', hlKey: 'bible:genesis:3', label: 'Three', created: 4, updated: 4 });
    };
    it('puts the same record back at its old place in the list', () => {
      seed();
      const before = JSON.parse(JSON.stringify(BookmarkStore.all()));
      const rec = BookmarkStore.get('b2');
      BookmarkStore.remove('b2');
      BookmarkStore.restore(rec, 1);
      expect(JSON.parse(JSON.stringify(BookmarkStore.all()))).toEqual(before);
    });
  });
});

describe('notes', () => {
  beforeEach(() => {
    localStorage.clear();
    NoteStore._resetForTests({ forceLoaded: true });
  });

  // lw-data-24b (review LOW 6): a note whose save failed keeps its record in the draft (`lost`, lw-data-24.12), and the
  // next start puts back a lost note the database lacks. Deleted through the toolbar, a chip, a saved answer or the
  // journal (not NoteSheet), the draft stayed, and the deleted note came back.
  describe('NoteStore — remove takes the note draft too', () => {
    it('a deleted note with a lost save is not put back at the next start', async () => {
      const { NOTE_DRAFT_KEY, restoreUnsavedNotes } = await import('../utils/note-draft.js');
      NoteStore.set('g_lost', { body: 'words', color: 'yellow' });
      localStorage.setItem(NOTE_DRAFT_KEY, JSON.stringify({ v: 1, drafts: { g_lost: { body: 'words', ts: 1, lost: { note: { groupId: 'g_lost', body: 'words' }, segs: [] } } } }));
      NoteStore.remove('g_lost');
      expect(localStorage.getItem(NOTE_DRAFT_KEY)).not.toContain('g_lost');
      const put = vi.fn();
      restoreUnsavedNotes({ get: () => null, set: put, replaceAll: put }, { get: () => [], add: put, replaceAll: put });
      expect(put).not.toHaveBeenCalled();
    });
  });

  describe('NoteStore — CRUD surface', () => {
    it('set preserves existing fields when patching (silent-data-loss guard)', () => {
      // This is the critical regression for set's spread order. If the
      // implementation accidentally puts `existing` AFTER `fields`, the
      // patch would overwrite NEW data with OLD; if it puts the defaults
      // after `existing`, every set() would reset the user's color and
      // notebookIds. The current implementation:
      //   { defaults, ...(existing || {}), ...fields, updated: ts }
      // is the correct order — test that it survives.
      NoteStore.set('g_1', { body: 'Original', color: 'green', notebookIds: ['nb_a'] });

      // Patch only body — color and notebookIds must survive.
      NoteStore.set('g_1', { body: 'Updated' });

      const note = NoteStore.get('g_1');
      expect(note.body).toBe('Updated');
      expect(note.color).toBe('green');        // preserved
      expect(note.notebookIds).toEqual(['nb_a']); // preserved
    });

    it('a note put in a notebook, or brought back by Undo, keeps its own date', () => {
      NoteStore.set('g_1', { body: 'then' });
      const was = NoteStore.get('g_1').updated;
      const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(was + 86400000);   // the next day
      NoteStore.toggleNotebook('g_1', 'nb');
      const filed = NoteStore.get('g_1');
      expect(filed.notebookIds).toEqual(['nb']);
      expect(filed.updated).toBe(was + 1);
      NoteStore.remove('g_1');
      NoteStore.restore('g_1', filed);
      expect(NoteStore.get('g_1')).toEqual({ ...filed, updated: was + 2 });
      NoteStore.update('g_1', { color: 'green' });
      NoteStore.update('g_1', { body: 'then' });   // Save with the words as they were
      expect(NoteStore.get('g_1').updated).toBe(was + 4);
      NoteStore.update('g_1', { body: 'now' });
      nowSpy.mockRestore();
      expect(NoteStore.get('g_1').updated).toBe(was + 86400000);
    });
  });

  describe('NoteStore — pruneNotebook cascade (prune-one-too-many guard)', () => {
    it('does NOT touch other notebookIds on the same note (prune-one-too-many)', () => {
      // The critical regression — pruning nb_a must NOT strip nb_b or nb_c
      // even though they're on the same note's notebookIds array.
      NoteStore.set('g_1', { body: 'A', notebookIds: ['nb_a', 'nb_b', 'nb_c'] });

      NoteStore.pruneNotebook('nb_a');

      expect(NoteStore.get('g_1').notebookIds).toEqual(['nb_b', 'nb_c']);
    });

    it('W16: keeps the note\'s date - a year-old note stays a year old and below newer ones', () => {
      // The notes list and its rows sort and date by `updated`; dropping a deleted
      // notebook's id is not an edit, so the stamp moves 1 ms past the note's own
      // (enough to win the save-time merge), never to now.
      const YEAR_AGO = Date.now() - 365 * 24 * 3600 * 1000;
      const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(YEAR_AGO);
      NoteStore.set('g_old', { body: 'old', notebookIds: ['nb_a'] });
      nowSpy.mockRestore();
      NoteStore.set('g_new', { body: 'new' });

      NoteStore.pruneNotebook('nb_a');

      expect(NoteStore.get('g_old').notebookIds).toEqual([]);
      expect(NoteStore.get('g_old').updated).toBe(YEAR_AGO + 1);
      expect(NoteStore.list().map((n) => n.groupId)).toEqual(['g_new', 'g_old']);
    });
  });
});

describe('notebooks', () => {
  beforeEach(() => {
    localStorage.clear();
    NotebookStore._resetForTests({ forceLoaded: true });
    NoteStore._resetForTests({ forceLoaded: true });
  });

  describe('NotebookStore — add()', () => {
    it('case-insensitive dedup returns the existing notebook on repeat add', () => {
      const first = NotebookStore.add('Devotional');
      const second = NotebookStore.add('DEVOTIONAL');
      const third = NotebookStore.add('devotional');

      expect(NotebookStore.list().length).toBe(1);
      // All three calls return the SAME notebook reference (same id).
      expect(/** @type {any} */ (second).id).toBe(/** @type {any} */ (first).id);
      expect(/** @type {any} */ (third).id).toBe(/** @type {any} */ (first).id);
      // Name preserves the FIRST casing.
      expect(/** @type {any} */ (first).name).toBe('Devotional');
    });
  });

  describe('NotebookStore — remove()', () => {
    it('cascades to NoteStore.pruneNotebook (note keeps body but loses the membership)', () => {
      const nb = NotebookStore.add('Devotional');
      const nbId = /** @type {any} */ (nb).id;
      NoteStore.set('g_1', { body: 'My note', notebookIds: [nbId, 'nb_other'] });

      NotebookStore.remove(nbId);

      // Note itself is preserved — only the membership goes away.
      const note = NoteStore.get('g_1');
      expect(note).not.toBeNull();
      expect(/** @type {any} */ (note).body).toBe('My note');
      expect(/** @type {any} */ (note).notebookIds).not.toContain(nbId);
      expect(/** @type {any} */ (note).notebookIds).toContain('nb_other');
    });
  });

  describe('NotebookStore — rename() keeps names unique (ds5 s11.3)', () => {
    it('refuses a name another notebook already has, in any case, and reports it', () => {
      NotebookStore.add('Devotional');
      const nb = /** @type {any} */ (NotebookStore.add('Study'));
      expect(NotebookStore.rename(nb.id, '  devotional ')).toBe(false);
      expect(/** @type {any} */ (NotebookStore.get(nb.id)).name).toBe('Study');
    });
  });
});

describe('links', () => {
  // Build a typed endpoint for persistLink — coerces the literal so
  // `type: 'bible'` narrows to the LinkEndpoint union instead of widening to
  // string. Pure type-level coercion at the call site.
  /** @param {any} x @returns {import('./link-store.js').LinkEndpoint} */
  const ep = (x) => /** @type {any} */ (x);

  beforeEach(() => {
    localStorage.clear();
    LinkStore._resetForTests({ forceLoaded: true });
  });

  describe('LinkStore._normalize — malformed-record guard', () => {
    it('handles a mixed batch — valid kept, malformed + legacy dropped', () => {
      const mixed = [
        {
          id: 'lnk_mixed_modern',
          source: { type: 'bible', key: 'bible:psalms:1:1', label: 'Ps 1:1' },
          target: { type: 'letter', key: 'letter:a:0', label: 'A' },
          created: 1,
        },
        {
          id: 'lnk_mixed_modern2',
          source: { type: 'bible', key: 'bible:psalms:2:1', label: 'Ps 2:1' },
          target: { type: 'letter', key: 'letter:b:0', label: 'B' },
          created: 2,
        },
        // {a,b}-only → dropped (conversion retired)
        { id: 'lnk_mixed_legacy', a: { type: 'bible', key: 'bible:psalms:3:1' }, b: { type: 'letter', key: 'letter:c:0' } },
        { id: 'lnk_mixed_bad' },  // malformed → dropped
      ];
      localStorage.setItem('vot-links', JSON.stringify(mixed));

      const loaded = LinkStore.all();
      expect(loaded.length).toBe(2);
      expect(loaded.map(l => l.id).sort()).toEqual(['lnk_mixed_modern', 'lnk_mixed_modern2']);
      for (const l of loaded) {
        expect(l.source.key).toBeTruthy();
        expect(l.target.key).toBeTruthy();
      }
    });
  });

  describe('LinkStore._normalize — Holy Days links keyed where their reader paints', () => {
    // Before 2026-09-26 the picker and the Scripture Web keyed every Holy Days
    // target wtlb:<id>, but 11 of the 16 entries render in LetterView, whose
    // blocks are letter:<id>:<n>, so those links never showed a chain icon and
    // a tap could not scroll to the picked block.
    const hdLink = (id, target) => ({
      id, created: 1,
      source: { type: 'bible', key: 'bible:exodus:12:1', label: 'Ex 12:1' },
      target,
    });

    it('rekeys a stored Holy Days target in a block-shaped entry to letter:, excerpt range kept', () => {
      localStorage.setItem('vot-links', JSON.stringify([
        hdLink('lnk_hd', { type: 'holy-days', key: 'wtlb:unleavened:4:10-52', entryId: 'unleavened', screen: 'holy-days-entry', label: 'Unleavened' }),
      ]));
      const [l] = LinkStore.all();
      expect(l.target.key).toBe('letter:unleavened:4:10-52');
      expect(l.target.entryId).toBe('unleavened');
      expect(LinkStore.getForKeyPrefix('letter:unleavened:4').map((x) => x.id)).toEqual(['lnk_hd']);
      // Persisted: a reload reads the new key back.
      LinkStore._resetForTests({ forceLoaded: true });
      expect(LinkStore.all()[0].target.key).toBe('letter:unleavened:4:10-52');
    });

    it('survives the cross-tab merge its own save runs against the old copy on disk', () => {
      // IDB mode: _save merges the cache with what another tab (or the store's
      // own earlier write) left on disk; a tie goes to the disk copy.
      const old = [hdLink('lnk_hd', { type: 'holy-days', key: 'wtlb:unleavened:4:10-52', entryId: 'unleavened', label: 'Unleavened' })];
      localStorage.setItem('vot-links', JSON.stringify(old));
      const rekeyed = LinkStore.all();
      expect(rekeyed[0].updated).toBe(1.5);   // created 1, a half-step newer
      const merged = mergeArrayStore(old, rekeyed, old);
      expect(merged[0].target.key).toBe('letter:unleavened:4:10-52');
      // A real edit made after the repair, on the old key, still wins.
      const edited = [{ ...old[0], updated: 2 }];
      expect(mergeArrayStore(old, rekeyed, edited)[0].updated).toBe(2);
    });
  });

  describe('LinkStore — query + mutation API', () => {
    const mk = (/** @type {string} */ id, /** @type {string} */ srcKey, /** @type {string} */ tgtKey) => ({
      id,
      source: { type: 'bible', key: srcKey, label: srcKey },
      target: { type: 'letter', key: tgtKey, label: tgtKey },
      created: 1,
    });

    it('getTouching (mw17 s29.4): a verse finds its whole-verse, partial-verse and covering-range links, not its chapter or neighbours', () => {
      localStorage.setItem('vot-links', JSON.stringify([
        mk('exact', 'bible:john:3:16', 'letter:a:0'),
        mk('partial', 'letter:b:0', 'bible:john:3:16:12-40'),   // the verse picker's partial target
        mk('range', 'bible:john:3:15-17', 'letter:c:0'),        // a span covering 16
        mk('rangepart', 'bible:john:3:16-18:0-9', 'letter:d:0'),
        mk('chapter', 'bible:john:3', 'letter:e:0'),            // chapter-level: not a verse's link
        mk('other', 'bible:john:3:161', 'letter:f:0'),
        mk('before', 'bible:john:3:10-15', 'letter:g:0'),
      ]));
      expect(LinkStore.getTouching('bible:john:3:16').map(l => l.id).sort())
        .toEqual(['exact', 'partial', 'range', 'rangepart']);
      expect(LinkStore.getTouching('bible:john:3:17').map(l => l.id).sort()).toEqual(['range', 'rangepart']);
      // a block key keeps the prefix scan the inline icons use
      expect(LinkStore.getTouching('letter:b:0').map(l => l.id)).toEqual(['partial']);
    });

    it('getTouching: a typed range ("Romans 8:1-4") is found at each of its verses, though its key is the first one\'s', () => {
      const typed = mk('typed', 'letter:a:0', 'bible:romans:8:1');
      typed.target.verseEnd = 4;
      localStorage.setItem('vot-links', JSON.stringify([typed]));
      const at = (v) => LinkStore.getTouching('bible:romans:' + v).map((l) => l.id);
      expect([at('8:1'), at('8:2'), at('8:4')]).toEqual([['typed'], ['typed'], ['typed']]);
      expect([at('8:5'), at('9:2')]).toEqual([[], []]);
    });
  });

  describe('LinkStore — persistLink dedup contract', () => {
    it('makes no second record of a link that is there, and Undo of that leaves the first (no id to remove)', () => {
      const source = ep({ type: 'bible', key: 'bible:gen:1:1', label: 'Gen 1:1' });
      const target = ep({ type: 'letter', key: 'letter:foo:0', label: 'Foo' });

      const first = persistLink(source, target);
      const second = persistLink(source, target);

      expect(second.target.label).toBe('Foo');   // the sheet still says what is linked
      expect(LinkStore.all()).toEqual([first]);
      LinkStore.remove(second.id);
      expect(LinkStore.all()).toEqual([first]);
    });

    it('dedups bidirectionally — A→B and B→A are the same link', () => {
      const a = ep({ type: 'bible', key: 'bible:gen:1:1', label: 'Gen 1:1' });
      const b = ep({ type: 'letter', key: 'letter:foo:0', label: 'Foo' });

      const forward = persistLink(a, b);
      const reverse = persistLink(b, a);

      expect(reverse.target.label).toBe('Gen 1:1');   // the end just chosen, not the first link's
      expect(LinkStore.all()).toEqual([forward]);
    });

    it('other words of the same paragraph make a link of their own, on either end', () => {
      const verse = ep({ type: 'bible', key: 'bible:isaiah:41:10', label: 'Isaiah 41:10' });
      const words = (/** @type {number} */ start, /** @type {number} */ end) =>
        ep({ type: 'letter', key: 'letter:foo:0', start, end, text: 'words', label: 'Foo' });
      const first = persistLink(words(4, 20), verse);
      const second = persistLink(words(40, 60), verse);
      expect(LinkStore.all().map((l) => l.source.start)).toEqual([4, 40]);
      LinkStore.remove(second.id);
      expect(LinkStore.all()).toEqual([first]);
    });

    it('two verses linked from the one and then from the other are one link; some words of a verse are not the verse', () => {
      const text = 'For God so loved the world that He gave His only begotten Son';
      // chosen in the text (its number tapped, or words of it), and chosen as the other end
      const inText = (/** @type {string} */ key, /** @type {string} */ words) => ep({ type: 'bible', key, start: text.indexOf(words), end: text.indexOf(words) + words.length, text: words, label: key });
      const chosen = (/** @type {string} */ key, /** @type {any} */ more = {}) => ep({ type: 'bible', key, preview: text, label: key, ...more });
      persistLink(inText('bible:john:3:16', text), chosen('bible:romans:8:28'));
      persistLink(inText('bible:romans:8:28', text), chosen('bible:john:3:16'));
      expect(LinkStore.all().length).toBe(1);
      persistLink(inText('bible:romans:8:28', 'For God so loved'), chosen('bible:john:3:16'));
      persistLink(inText('bible:romans:8:28', 'only begotten Son'), chosen('bible:john:3:16'));
      expect(LinkStore.all().length).toBe(3);
      // three verses: the same span whichever way its key was written
      persistLink({ ...inText('bible:john:3:16-18', text), verseEnd: 18 }, chosen('bible:romans:8:28'));
      persistLink(inText('bible:romans:8:28', text), chosen('bible:john:3:16', { verseEnd: 18 }));
      expect(LinkStore.all().length).toBe(4);
    });

    it('a letter chosen by its title is not the first words of it', () => {
      const verse = ep({ type: 'bible', key: 'bible:gen:1:1', label: 'Gen 1:1' });
      persistLink(ep({ type: 'letter', key: 'letter:foo:0', start: 0, end: 5, text: 'Thus ', label: 'Foo' }), verse);
      persistLink(verse, ep({ type: 'letter', key: 'letter:foo:0', preview: '', label: 'Foo' }));
      expect(LinkStore.all().length).toBe(2);
    });

    it('a verse and a range that begins with it are two places', () => {
      const letter = ep({ type: 'letter', key: 'letter:foo:0', label: 'Foo' });
      persistLink(letter, ep({ type: 'bible', key: 'bible:romans:8:1', verse: 1, label: 'Romans 8:1' }));
      persistLink(letter, ep({ type: 'bible', key: 'bible:romans:8:1', verse: 1, verseEnd: 4, label: 'Romans 8:1-4' }));
      expect(LinkStore.all().length).toBe(2);
    });
  });

  describe('LinkStore — restore() (0610: Undo after a delete)', () => {
    it('puts the same link back at its old index; a link already there is left alone', () => {
      const mk = (id, c) => /** @type {any} */ ({ id, created: c, source: { type: 'bible', key: 'bible:genesis:1:' + c }, target: { type: 'bible', key: 'bible:exodus:1:' + c } });
      LinkStore.replaceAll([mk('l1', 1), mk('l2', 2), mk('l3', 3)]);
      const before = JSON.parse(JSON.stringify(LinkStore.all()));
      const rec = LinkStore.all()[1];
      LinkStore.remove('l2');
      LinkStore.restore(rec, 1);
      expect(JSON.parse(JSON.stringify(LinkStore.all()))).toEqual(before);
      LinkStore.restore(rec, 0);
      expect(LinkStore.all().map((l) => l.id)).toEqual(['l1', 'l2', 'l3']);
    });
  });
});

describe('a list with damaged rows', () => {
  afterEach(() => vi.restoreAllMocks());

  const endpoint = (key) => ({ type: 'bible', key, label: key });

  describe('keepListMembers', () => {
    it('keeps records, mints an id where one is missing, drops what is not a record, and reports both', () => {
      const warn = vi.spyOn(DiagnosticLog, 'warn').mockImplementation(() => {});
      let n = 0;
      const r = keepListMembers([{ id: 'a', t: 1 }, null, { t: 2 }, 7, 'x', [1], { id: '', t: 3 }], () => 'new' + (++n), 'vot-test');
      expect(r.list).toEqual([{ id: 'a', t: 1 }, { id: 'new1', t: 2 }, { id: 'new2', t: 3 }]);
      expect([r.dropped, r.minted]).toEqual([4, 2]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][1]).toContain('vot-test: dropped 4');
    });
  });

  describe('the list stores keep an id-less record and drop a null (data-6)', () => {
    it('NotebookStore', () => {
      NotebookStore.replaceAll(/** @type {any} */ ({ list: [null, { name: 'Faith', sortIndex: 0 }] }));
      const list = NotebookStore.list();
      expect(list).toHaveLength(1);
      expect(list[0].name).toBe('Faith');
      expect(list[0].id).toMatch(/^nb_/);
    });

    it('JournalStore and JournalNotebookStore', () => {
      JournalStore.replaceAll(/** @type {any} */ ({ list: [null, { title: 'Morning', body: 'words', created: 1 }] }));
      const entries = /** @type {any[]} */ (JournalStore._load().list);
      expect(entries).toHaveLength(1);
      expect(entries[0].id).toMatch(/^j_/);
      expect(entries[0].body).toBe('words');
      JournalNotebookStore.replaceAll(/** @type {any} */ ({ list: [7, { name: 'Prayers' }] }));
      const nbs = JournalNotebookStore.list();
      expect(nbs).toHaveLength(1);
      expect(nbs[0].id).toMatch(/^jnb_/);
    });

    it('LinkStore', () => {
      LinkStore.replaceAll(/** @type {any} */ ([null, { source: endpoint('bible:john:3:16'), target: endpoint('bible:john:3:17'), created: 1 }]));
      const links = LinkStore._load();
      expect(links).toHaveLength(1);
      expect(links[0].id).toMatch(/^lnk_/);
    });
  });
});

describe('history', () => {
  beforeEach(() => {
    localStorage.clear();
    HistoryStore._resetForTests({ forceLoaded: true });
  });

  /** Build a timestamp for (year, monthIdx, day, hour). Default hour=0
   *  so a boundary call like `_ts(2026, 0, 15)` returns Jan 15 00:00 —
   *  matching what pruneDay's `new Date(year, month, day)` (dayStart)
   *  computes. */
  function _ts(y, m, d, h = 0) {
    return new Date(y, m, d, h).getTime();
  }

  describe('HistoryStore — add()', () => {
    it('caps at 2000 entries (oldest dropped on overflow)', () => {
      // The list is newest-first ordered (production add() prepends).
      // So position 0 = newest, position 1999 = oldest. The slice(0,2000)
      // after a 2001-element prepend drops POSITION 2000 — which means
      // the previously-oldest entry (position 1999, i.e. the i=0 chapter
      // with the lowest ts) is the one that disappears.
      /** @type {any[]} */
      const seed = [];
      for (let i = 0; i < 2000; i++) {
        // i=0 is the NEWEST (position 0, highest ts); i=1999 is OLDEST.
        const idxFromNewest = i;          // 0=newest, 1999=oldest
        const seedNum = 1999 - idxFromNewest;  // newest entry has highest seedNum
        seed.push({
          type: 'chapter', bookId: 'matthew', chapterNum: seedNum,
          key: 'ch:matthew:' + seedNum,
          ts: 1_700_000_000_000 + seedNum,
        });
      }
      HistoryStore._cache = seed;
      HistoryStore._save();
      expect(HistoryStore.list().length).toBe(2000);
      // Verify the seed orientation: index 0 has the highest ts.
      expect(HistoryStore.list()[0].key).toBe('ch:matthew:1999');
      expect(HistoryStore.list()[1999].key).toBe('ch:matthew:0');

      // The 2001st add must drop the oldest (ch:matthew:0).
      HistoryStore.add({ type: 'chapter', bookId: 'mark', chapterNum: 1 });

      const list = HistoryStore.list();
      expect(list.length).toBe(2000);                  // still capped
      expect(list[0].key).toBe('ch:mark:1');           // new entry at top
      expect(list.some(e => e.key === 'ch:matthew:0')).toBe(false);    // oldest dropped
      expect(list.some(e => e.key === 'ch:matthew:1999')).toBe(true);  // newest seed preserved
    });
  });

  describe('HistoryStore — add(), the same visit told anew', () => {
    /** @type {import('./history-store.js').HistoryEntry} */
    const john = { type: 'chapter', bookId: 'john', chapterNum: 3 };

    it('a look that became reading is one visit: its row is written over, and what it says of the end stays', () => {
      HistoryStore.add({ ...john, chapterNum: 2 }, 1);
      HistoryStore.add({ ...john, aside: true }, 2);
      HistoryStore.finish('john', 3);
      HistoryStore.add(john, 3, true);
      expect(HistoryStore.list().map((e) => [e.chapterNum, e.ts, e.aside, e.done])).toEqual([[3, 3, undefined, true], [2, 1, undefined, undefined]]);
    });
  });

  describe('HistoryStore — pruneDay() — within-day dedup', () => {
    it('dedupes duplicate keys within a calendar day (keeps the FIRST encounter)', () => {
      // 3 visits to the same chapter on Jan 15. After prune: keep just one.
      // (Production order is newest-first; the FIRST in iteration is the
      // most-recent visit.)
      /** @type {any[]} */
      const seed = [
        { type: 'chapter', key: 'ch:matthew:5', ts: _ts(2026, 0, 15, 14) },  // newest
        { type: 'chapter', key: 'ch:matthew:5', ts: _ts(2026, 0, 15, 10) },
        { type: 'chapter', key: 'ch:matthew:5', ts: _ts(2026, 0, 15, 8) },
      ];
      HistoryStore._cache = seed;
      HistoryStore._save();

      HistoryStore.pruneDay(2026, 0, 15);

      const list = HistoryStore.list();
      expect(list.length).toBe(1);
      expect(list[0].ts).toBe(_ts(2026, 0, 15, 14));   // newest preserved
    });
  });

  describe('HistoryStore — setAll()', () => {
    it('normalizes a legacy imported study key without changing its row', () => {
      HistoryStore.setAll([
        { type: 'study-chapter', studyId: 'purity', studyChapterId: 'ch1', chapterNum: 1, key: 'ch:undefined:1', ts: 1_700_000_000_000 },
      ]);
      expect(HistoryStore.list()).toEqual([
        expect.objectContaining({ type: 'study-chapter', studyId: 'purity', studyChapterId: 'ch1', key: 'st:purity:ch1' }),
      ]);
    });
  });

  describe('HistoryStore — a visit made before the store loads keeps its time (ds5 s10.5)', () => {
    it('the deferred add replays with the time of the visit, not the time of hydration', () => {
      vi.useFakeTimers();
      try {
        HistoryStore._resetForTests();          // idb-backed, no forceLoaded -> 'pending'
        expect(HistoryStore.getState()).toBe('pending');
        vi.setSystemTime(new Date(2026, 9, 22, 23, 59, 58));
        const visited = Date.now();
        HistoryStore.add({ type: 'letter', id: 'L1', title: 'One' });
        vi.setSystemTime(new Date(2026, 9, 23, 0, 0, 30));   // hydration lands past midnight
        HistoryStore._rebaseAndPromote([]);
        expect(HistoryStore.list()[0].ts).toBe(visited);
      } finally {
        vi.useRealTimers();
        HistoryStore._resetForTests({ forceLoaded: true });
      }
    });
  });

  describe('HistoryStore — removeVisits / restoreVisits (0610: remove one row)', () => {
    it('removes only that key inside the range, returns what went with its places, and restore puts it back exactly', () => {
      const D = new Date(2026, 10, 17, 12).getTime();
      HistoryStore.setAll([
        { type: 'chapter', bookId: 'psalms', chapterNum: 23, key: 'ch:psalms:23', ts: D + 3000 },
        { type: 'chapter', bookId: 'psalms', chapterNum: 1, key: 'ch:psalms:1', ts: D + 2000 },
        { type: 'chapter', bookId: 'psalms', chapterNum: 23, key: 'ch:psalms:23', ts: D + 1000 },
        { type: 'chapter', bookId: 'psalms', chapterNum: 23, key: 'ch:psalms:23', ts: D - 86400000 },
      ]);
      const before = JSON.parse(JSON.stringify(HistoryStore.list()));
      const gone = HistoryStore.removeVisits('ch:psalms:23', D - 3600000, D + 3600000);
      expect(gone.map((g) => g.index)).toEqual([0, 2]);
      expect(HistoryStore.list().map((e) => e.ts)).toEqual([D + 2000, D - 86400000]);   // the day before stays
      HistoryStore.restoreVisits(gone);
      expect(JSON.parse(JSON.stringify(HistoryStore.list()))).toEqual(before);
      HistoryStore.restoreVisits(gone);                                                 // twice: nothing doubled
      expect(HistoryStore.list().length).toBe(4);
    });
    it('the Introductions of two books on one day are two rows, each finished and removed for itself (words-3)', () => {
      const intro = (/** @type {string} */ volumeScreen) => /** @type {any} */ ({ type: 'letter', letterId: 'introduction', letterTitle: 'Introduction', volumeScreen });
      HistoryStore.setAll([]);
      HistoryStore.add(intro('wtlb-two-index'), 3000); HistoryStore.add(intro('wtlb-one-index'), 4000); HistoryStore.add(intro('blessed-index'), 5000);
      expect(HistoryStore.list().map((e) => e.key)).toEqual(['lt:blessed-introduction', 'lt:introduction', 'lt:wtlb2-introduction']);
      HistoryStore.finish('wtlb-two', 'introduction');                                  // heard to its end while another is open
      expect(HistoryStore.list().map((e) => !!e.done)).toEqual([false, false, true]);
      expect(HistoryStore.removeVisits('lt:introduction', 0, 9000).length).toBe(1);
      // a visit stored before had the shared key. A restore keeps it, so the same backup joined again finds the visit, not a second one; its row goes all the same
      HistoryStore.setAll([{ ...intro('wtlb-two-index'), key: 'lt:introduction', ts: 7000 }]);
      expect(HistoryStore.list()[0].key).toBe('lt:introduction');
      expect(HistoryStore.removeVisits('lt:introduction', 0, 9000).length).toBe(1);
    });
  });
});

describe('recents', () => {
  beforeEach(() => {
    localStorage.clear();
    RecentNavStore._resetForTests({ forceLoaded: true });
  });

  /** Build a nav item with sensible defaults. */
  function mkItem(kind, overrides = {}) {
    return { kind, ...overrides };
  }

  /* ═══════════════════════════════════════════════════════════════════
     add() — prepend, dedup, cap, stamping
     ═══════════════════════════════════════════════════════════════════ */

  describe('RecentNavStore — add()', () => {
    it('a null out of a damaged backup is no place he was at', () => {
      RecentNavStore.replaceAll([null, mkItem('letter', { letterId: 'the-wide-path' })]);
      expect(RecentNavStore.list().map((x) => x.letterId)).toEqual(['the-wide-path']);
      RecentNavStore.add(mkItem('letter', { letterId: 'the-wide-path' }));
      expect(RecentNavStore.list()).toHaveLength(1);
    });

    it('dedups on the 5-tuple (kind, bookId, chapter, letterId, entryId)', () => {
      RecentNavStore.add(mkItem('bible-ch', { bookId: 'genesis', chapter: 1 }));
      RecentNavStore.add(mkItem('letter', { letterId: 'the-wide-path' }));
      RecentNavStore.add(mkItem('bible-ch', { bookId: 'genesis', chapter: 1 }));
      const list = RecentNavStore.list();
      expect(list.length).toBe(2);
      expect(list[0].kind).toBe('bible-ch');
      expect(list[1].kind).toBe('letter');
    });

    it('keeps the "introduction" of two books as two items', () => {
      RecentNavStore.add(mkItem('wtlb-entry', { entryId: 'introduction', volKey: 'wtlb1' }));
      RecentNavStore.add(mkItem('wtlb-entry', { entryId: 'introduction', volKey: 'wtlb2' }));
      RecentNavStore.add(mkItem('wtlb-entry', { entryId: 'introduction', volKey: 'wtlb1' }));
      expect(RecentNavStore.list().map((/** @type {any} */ x) => x.volKey)).toEqual(['wtlb1', 'wtlb2']);
    });

    it('caps at 30 entries', () => {
      for (let i = 0; i < 35; i++) {
        RecentNavStore.add(mkItem('bible-ch', { bookId: 'b' + i, chapter: i }));
      }
      // Internal cache is capped at 30.
      expect(RecentNavStore._load().length).toBe(30);
      // list() returns top 20.
      expect(RecentNavStore.list().length).toBe(20);
    });
  });

  /* ═══════════════════════════════════════════════════════════════════
     list() — top-20 read contract
     ═══════════════════════════════════════════════════════════════════ */

  /* ═══════════════════════════════════════════════════════════════════
     replaceAll() — full replacement (W2.6 import path)
     ═══════════════════════════════════════════════════════════════════ */
});

describe('the order of Home', () => {
  beforeEach(() => {
    localStorage.clear();
    HomeOrderStore._resetForTests({ forceLoaded: true });
  });

  describe('HomeOrderStore — get() schema merge', () => {
    it('GROWS: an order made while only the four doors could move keeps every other card where it stood (12-22)', () => {
      // Corbin 12-22: "All elements should be draggable". Scripture Web, The Garden and Surprise me stood under the doors: so they
      // stand until they are carried, whatever the order of the doors, with Continue reading and the plan's row between.
      const onHome = (/** @type {string[]} */ o) => o.filter((id) => !['listening', 'songs', 'library', 'settings', 'history'].includes(id));
      /** @type {any} */ (HomeOrderStore)._cache = ['studies', 'answers', 'scriptures', 'volumes', 'listening', 'songs', 'library', 'settings', 'history'];
      expect(onHome(HomeOrderStore.get())).toEqual(['studies', 'answers', 'scriptures', 'volumes', 'resume', 'web', 'garden', 'surprise']);
      /** @type {any} */ (HomeOrderStore)._cache = ['settings', 'scriptures', 'library', 'history', 'listening', 'songs', 'volumes', 'answers', 'studies'];
      expect(onHome(HomeOrderStore.get())).toEqual(['scriptures', 'volumes', 'answers', 'studies', 'resume', 'web', 'garden', 'surprise']);
    });

    it('an order from the hours Continue reading and the plan were two cards on top: their one row goes under the doors, the rest stays (12-22)', () => {
      // Corbin: "They sit at the top and seem to detract from the volumes of truth, which we want to be front and center".
      /** @type {any} */ (HomeOrderStore)._cache = ['now', 'plan', 'volumes', 'scriptures', 'answers', 'studies', 'web', 'garden', 'surprise', 'listening', 'songs', 'library', 'settings', 'history'];
      expect(HomeOrderStore.get()).toEqual([...DEFAULT_HOME_ORDER]);
      /** @type {any} */ (HomeOrderStore)._cache = ['plan', 'garden', 'studies', 'now', 'volumes', 'scriptures', 'answers', 'web', 'surprise', 'listening', 'songs', 'library', 'settings', 'history'];
      expect(HomeOrderStore.get().slice(0, 8)).toEqual(['garden', 'studies', 'volumes', 'scriptures', 'answers', 'resume', 'web', 'surprise']);
    });

    it('GROWS: a save predating a new tile keeps its arrangement, the tile joins its neighbour', () => {
      // The shape every install has on the day a tile is ADDED: the save
      // is a custom arrangement of the ids that existed then, and knows
      // nothing about the newcomer — how every install met 'answers' on
      // 2026-09-22. It lands after 'scriptures', its default predecessor,
      // wherever the reader moved that — not below Settings and History.
      /** @type {any} */ (HomeOrderStore)._cache = [
        'settings', 'library', 'history', 'listening', 'volumes', 'scriptures', 'studies',
      ];

      expect(HomeOrderStore.get()).toEqual(
        ['settings', 'library', 'history', 'listening', 'songs', 'volumes', 'scriptures', 'answers', 'studies', 'resume', 'web', 'garden', 'surprise']);
    });

    it('SHRINKS: a retired id is dropped in place, the rest of the arrangement survives', () => {
      // The shape every install has on the day a tile is REMOVED — the
      // saved order still names it. Dropping it must not cost the user
      // the others, and must not add anything.
      /** @type {any} */ (HomeOrderStore)._cache = [
        'settings', 'retired-tile', 'library', 'history', 'listening', 'volumes', 'scriptures', 'answers', 'studies',
      ];

      expect(HomeOrderStore.get()).toEqual(
        ['settings', 'library', 'history', 'listening', 'songs', 'volumes', 'scriptures', 'answers', 'studies', 'resume', 'web', 'garden', 'surprise']);
    });

    it('dedupes a corrupted save and restores the missing ids beside their neighbours', () => {
      /** @type {any} */ (HomeOrderStore)._cache = ['volumes', 'volumes', 'history'];

      expect(HomeOrderStore.get()).toEqual([...DEFAULT_HOME_ORDER]);
    });

    it('falls back to DEFAULT when the saved array holds non-strings', () => {
      // Nothing here is a tile id, so a merge would be guesswork —
      // the whole value is untrustworthy.
      /** @type {any} */ (HomeOrderStore)._cache = ['volumes', 42, 'history'];
      expect(HomeOrderStore.get()).toEqual([...DEFAULT_HOME_ORDER]);

      /** @type {any} */ (HomeOrderStore)._cache = [{ id: 'volumes' }, null];
      expect(HomeOrderStore.get()).toEqual([...DEFAULT_HOME_ORDER]);
    });
  });
});

describe('the order of the Library', () => {
  beforeEach(() => {
    localStorage.clear();
    LibraryOrderStore._resetForTests({ forceLoaded: true });
  });

  describe('LibraryOrderStore — get() schema merge', () => {
    it('MIGRATES a pre-audio/milestones 6-tile save: order kept, new tiles appended', () => {
      // The exact shape every install from before 2026-08-09 has on disk.
      /** @type {any} */ (LibraryOrderStore)._cache =
        ['highlights', 'notes', 'links', 'journal', 'bookmarks', 'progress'];
      expect(LibraryOrderStore.get()).toEqual(
        ['highlights', 'notes', 'links', 'journal', 'bookmarks', 'progress', 'plans',
         'scripture-web']);
    });

    it('SHRINKS: a retired id is dropped in place, the rest of the arrangement survives', () => {
      // The shape every install has on the day a tile is REMOVED — the
      // saved order still names it. The others keep their custom
      // arrangement and nothing is appended.
      /** @type {any} */ (LibraryOrderStore)._cache =
        ['milestones', 'audio', 'retired-tile', 'scripture-web', 'progress', 'highlights',
         'bookmarks', 'journal', 'links', 'notes', 'plans'];
      expect(LibraryOrderStore.get()).toEqual(
        ['scripture-web', 'progress', 'highlights', 'bookmarks', 'journal',
         'links', 'notes', 'plans']);
    });

    it('falls back to DEFAULT when the saved array holds non-strings', () => {
      /** @type {any} */ (LibraryOrderStore)._cache = ['notes', 7, 'journal'];
      expect(LibraryOrderStore.get()).toEqual([...DEFAULT_LIBRARY_ORDER]);
      /** @type {any} */ (LibraryOrderStore)._cache = [{ id: 'notes' }, null];
      expect(LibraryOrderStore.get()).toEqual([...DEFAULT_LIBRARY_ORDER]);
    });
  });
});

describe('journal counts', () => {
  // tests-4 item 6: pin the clock for the whole file. The streak tests anchor
  // to "today" via _tsRelative (new Date() + day offsets) and get() compares
  // lastEntryDate against today's date, so the suite runs against one fixed day, not the real
  // clock. Sunday 2026-11-22, noon local, the same pin item 2 uses. Only
  // Date is faked; IDB and timers keep the real clock.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-22T12:00:00') });
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    localStorage.clear();
    JournalStatsStore._resetForTests({ forceLoaded: true });
  });

  /** Build a timestamp `dayOffset` days from today, at local noon. Used
   *  to anchor streak tests to "today": get() answers 0 for a streak whose
   *  last day is ancient history. dayOffset=0 → today,
   *  dayOffset=-1 → yesterday, dayOffset=-3 → three days ago, etc. */
  function _tsRelative(dayOffset = 0) {
    const d = new Date();
    d.setDate(d.getDate() + dayOffset);
    d.setHours(12, 0, 0, 0);
    return d.getTime();
  }

  describe('JournalStatsStore — recordNewEntry (streak math)', () => {
    it('consecutive day increments streak (delta=1 path)', () => {
      // Yesterday → today: delta=1, streak advances.
      JournalStatsStore.recordNewEntry(_tsRelative(-1));
      JournalStatsStore.recordNewEntry(_tsRelative(0));

      const stats = JournalStatsStore.get();
      expect(stats.totalEntries).toBe(2);
      expect(stats.currentStreak).toBe(2);
      expect(stats.longestStreak).toBe(2);
    });

    it('gap of 2+ days resets streak to 1, total still increments', () => {
      // -3 then 0 = 3-day gap (skipped -2 and -1) → reset to 1.
      JournalStatsStore.recordNewEntry(_tsRelative(-3));
      // The second sees lastEntryDate=-3, delta=3 → currentStreak=1. Total=2.
      JournalStatsStore.recordNewEntry(_tsRelative(0));

      const stats = JournalStatsStore.get();
      expect(stats.totalEntries).toBe(2);
      expect(stats.currentStreak).toBe(1);   // reset
      expect(stats.longestStreak).toBe(1);   // never went higher
    });
  });

  describe('JournalStatsStore — recordDeletion', () => {
    it('clears currentStreak when the LAST entry is deleted — J5', () => {
      JournalStatsStore.recordNewEntry(_tsRelative(0));
      expect(JournalStatsStore.get().currentStreak).toBe(1);
      expect(JournalStatsStore.get().totalEntries).toBe(1);

      JournalStatsStore.recordDeletion(); // totalEntries → 0

      const after = JournalStatsStore.get();
      expect(after.totalEntries).toBe(0);
      expect(after.currentStreak).toBe(0);  // J5: no phantom live streak with 0 entries
      expect(after.longestStreak).toBe(1);  // history is kept
    });
  });

  describe('JournalStatsStore — streak edge days (sweep mw13)', () => {
    it('a local date that went BACK a day (clock or time-zone change) keeps the streak and the later date', () => {
      JournalStatsStore.recordNewEntry(_tsRelative(-1));
      JournalStatsStore.recordNewEntry(_tsRelative(0));
      const today = JournalStatsStore.get().lastEntryDate;
      expect(JournalStatsStore.get().currentStreak).toBe(2);
      JournalStatsStore.recordNewEntry(_tsRelative(-1)); // the device now says yesterday
      const s = JournalStatsStore.get();
      expect(s.totalEntries).toBe(3);
      expect(s.currentStreak).toBe(2);
      expect(s.lastEntryDate).toBe(today);
    });
  });

  // keep (2026-12-23): one open of the app while the phone's clock was days ahead ended a streak for good,
  // and an entry written then held every later day off until that date.
  describe('JournalStatsStore — a clock that was wrong', () => {
    const at = (/** @type {number} */ d, y = 2026, m = 11) => new Date(y, m - 1, d, 12).getTime();
    /** @type {{ created: number }[]} */ let entries;
    const write = (/** @type {number} */ ms) => { vi.setSystemTime(ms); JournalStatsStore.recordNewEntry(ms); entries.push({ created: ms }); };
    beforeEach(() => { entries = []; /** @type {any} */ (globalThis).JournalStore = { all: () => entries }; });
    afterEach(() => { delete /** @type {any} */ (globalThis).JournalStore; vi.setSystemTime(at(22)); });

    it('REPRO: opened at 2030 and right again, the streak stands', () => {
      for (const d of [18, 19, 20]) write(at(d));
      vi.setSystemTime(at(1, 2030, 3));
      expect(JournalStatsStore.get().currentStreak).toBe(0);
      vi.setSystemTime(at(21));
      expect(JournalStatsStore.get().currentStreak).toBe(3);
      write(at(21));
      expect(JournalStatsStore.get().currentStreak).toBe(4);
    });

    it('REPRO: an entry written at 2030 does not hold the days after it off: they are counted from the entries', () => {
      for (const d of [18, 19, 20]) write(at(d));
      write(at(1, 2030, 3));
      vi.setSystemTime(at(20) + 3600000);
      expect(JournalStatsStore.get().currentStreak).toBe(3);
      write(at(21));
      expect(JournalStatsStore.get()).toMatchObject({ currentStreak: 4, longestStreak: 4, lastEntryDate: '2026-11-21', totalEntries: 5 });
    });

    it('a streak the app of before stored as 0 is counted again', () => {
      for (const d of [18, 19, 20]) write(at(d));
      JournalStatsStore._load().currentStreak = 0;
      expect(JournalStatsStore.get().currentStreak).toBe(3);
      write(at(21));
      expect(JournalStatsStore.get().currentStreak).toBe(4);
    });

    it('a clock that is behind (2015) moves nothing back', () => {
      for (const d of [18, 19, 20]) write(at(d));
      write(at(1, 2015, 1));
      write(at(21));
      expect(JournalStatsStore.get()).toMatchObject({ currentStreak: 4, lastEntryDate: '2026-11-21' });
    });

    it('an entry given an earlier date by its writer changes nothing', () => {
      for (const d of [18, 19, 20]) write(at(d));
      JournalStatsStore.recordNewEntry(at(2));
      expect(JournalStatsStore.get()).toMatchObject({ currentStreak: 3, lastEntryDate: '2026-11-20' });
    });
  });
});

describe('the reading streak', () => {
  // tests-4 item 5: pin the clock for the whole file. Every test seeds days
  // relative to "today" (_tsRelative) and get() compares against "today"
  // too, so the suite must run against one fixed day, not the
  // real clock — otherwise the file is weekday-sensitive (the sweep's Sunday
  // shape). Sunday 2026-11-22, noon local, the same pin item 2 uses. Only
  // Date is faked; IDB and timers keep the real clock.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-22T12:00:00') });
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    localStorage.clear();
    ReadingStreakStore._resetForTests({ forceLoaded: true });
  });

  /** Timestamp `dayOffset` days from today, local noon. */
  function _tsRelative(dayOffset = 0) {
    const d = new Date();
    d.setDate(d.getDate() + dayOffset);
    d.setHours(12, 0, 0, 0);
    return d.getTime();
  }

  describe('ReadingStreakStore — recordReadingDay', () => {
    it('consecutive day advances the streak', () => {
      ReadingStreakStore.recordReadingDay(_tsRelative(-1));
      ReadingStreakStore.recordReadingDay(_tsRelative(0));
      const s = ReadingStreakStore.get();
      expect(s.currentStreak).toBe(2);
      expect(s.longestStreak).toBe(2);
      expect(s.totalDays).toBe(2);
    });

    it('a skipped day resets the streak to 1', () => {
      // -3 then 0 = 3-day gap.
      ReadingStreakStore.recordReadingDay(_tsRelative(-3));
      ReadingStreakStore.recordReadingDay(_tsRelative(0));
      const s = ReadingStreakStore.get();
      expect(s.currentStreak).toBe(1);
      expect(s.totalDays).toBe(2);
    });
  });

  describe('ReadingStreakStore — a local date that went back (sweep mw13)', () => {
    it('a reading day on an earlier date (clock or time-zone change) keeps the streak, total and the later date', () => {
      ReadingStreakStore.recordReadingDay(_tsRelative(-1));
      ReadingStreakStore.recordReadingDay(_tsRelative(0));
      const before = { ...ReadingStreakStore.get() };
      expect(before.currentStreak).toBe(2);
      ReadingStreakStore.recordReadingDay(_tsRelative(-1)); // the device now says yesterday
      const s = ReadingStreakStore.get();
      expect(s.currentStreak).toBe(2);
      expect(s.totalDays).toBe(before.totalDays);
      expect(s.lastReadDate).toBe(before.lastReadDate);
    });
  });

  // keep (2026-12-23): one open of the app while the phone's clock was days ahead ended a streak for good, and
  // reading then held every later day off until that date.
  describe('ReadingStreakStore — a clock that was wrong', () => {
    const at = (/** @type {number} */ d, y = 2026, m = 11) => new Date(y, m - 1, d, 12).getTime();
    const read = (/** @type {number} */ ms) => {
      vi.setSystemTime(ms);
      ReadingStatsStore.recordCompletion({ key: 'k' + ms, words: 100, activeMs: 1000 });
      ReadingStreakStore.recordReadingDay(ms);
    };
    beforeEach(() => { ReadingStatsStore._resetForTests({ forceLoaded: true }); for (const d of [18, 19, 20]) read(at(d)); });
    afterEach(() => { vi.setSystemTime(at(22)); });

    it('REPRO: opened at 2030 and right again, the streak stands', () => {
      vi.setSystemTime(at(1, 2030, 3));
      expect(ReadingStreakStore.get().currentStreak).toBe(0);
      read(at(21));
      expect(ReadingStreakStore.get().currentStreak).toBe(4);
    });

    it('REPRO: read at 2030, the days after it count again, from the words read each day', () => {
      read(at(1, 2030, 3));
      vi.setSystemTime(at(20) + 3600000);
      expect(ReadingStreakStore.get().currentStreak).toBe(3);
      read(at(21));
      expect(ReadingStreakStore.get()).toMatchObject({ currentStreak: 4, longestStreak: 4, lastReadDate: '2026-11-21' });
      read(at(22));
      expect(ReadingStreakStore.get().currentStreak).toBe(5);
    });

    it('a streak the app of before stored as 0 is counted again', () => {
      ReadingStreakStore._load().currentStreak = 0;
      expect(ReadingStreakStore.get().currentStreak).toBe(3);
      read(at(21));
      expect(ReadingStreakStore.get().currentStreak).toBe(4);
    });

    it('a clock that is behind (2015) moves nothing back', () => {
      read(at(1, 2015, 1));
      expect(ReadingStreakStore.get().lastReadDate).toBe('2026-11-20');
      read(at(21));
      expect(ReadingStreakStore.get().currentStreak).toBe(4);
    });
  });
});

describe('words read and pace', () => {
  // tests-4 item 5: pin the clock for the whole file. Only one test asserts
  // actual calendar dates (the DST-safe wordsForDays test, computed from
  // "today" on both sides), but the store stamps "today" into wordsByDay on
  // every completion, so the suite runs against one fixed day, not the real
  // clock. Sunday 2026-11-22, noon local, the same pin item 2 uses. Only
  // Date is faked; IDB and timers keep the real clock.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-22T12:00:00') });
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    localStorage.clear();
    ReadingStatsStore._resetForTests({ forceLoaded: true });
  });

  describe('recordCompletion', () => {
    it('accumulates words, time, completions, and the day bucket', () => {
      ReadingStatsStore.recordCompletion({ key: 'k1', words: 900, activeMs: 240000 });
      ReadingStatsStore.recordCompletion({ key: 'k2', words: 100, activeMs: 30000 });
      const s = ReadingStatsStore.get();
      expect(s.totalWordsRead).toBe(1000);
      expect(s.totalActiveMs).toBe(270000);
      expect(s.totalCompletions).toBe(2);
      const days = ReadingStatsStore.wordsForDays(1);
      expect(days).toHaveLength(1);
      expect(days[0].words).toBe(1000);
    });

    it('clears the item frontier on completion', () => {
      ReadingStatsStore.recordProgress('k', 10, [0, 1, 2]);
      expect(ReadingStatsStore.getProgress('k')).not.toBeNull();
      ReadingStatsStore.recordCompletion({ key: 'k', words: 500, activeMs: 120000 });
      expect(ReadingStatsStore.getProgress('k')).toBeNull();
    });
  });

  describe('pace samples (recordPaceSample) + measuredWpm', () => {
    // Visit-end sampling (review 2026-08-03): completion-time sampling was
    // biased toward exactly 600 wpm on every fits-viewport page, because
    // completion fires the instant activeMs crosses the required floor.
    const sample = (words, activeMs, requiredMs = 0) =>
      ReadingStatsStore.recordPaceSample({ words, activeMs, requiredMs });

    it('BOUNDARY GUARD: a session that ended at the required minimum is walk-away noise, not pace', () => {
      // 90 words, required 9000ms, ended at 9400ms — exactly the fits-viewport
      // walk-away signature (would read as ~600 wpm). Must not sample.
      sample(90, 9400, 9000);
      expect(ReadingStatsStore.get().wpmSamples || []).toHaveLength(0);
      // The same words with genuine continued reading DOES sample.
      sample(90, 24000, 9000);
      expect(ReadingStatsStore.get().wpmSamples).toHaveLength(1);
    });

    it('is a median — one weird-but-plausible sample cannot drag the pace', () => {
      for (let i = 0; i < 6; i++) sample(230, 60000);
      sample(1400, 60000);
      expect(ReadingStatsStore.measuredWpm()).toBe(230);
    });
  });

  describe('replaceAll (backup restore path)', () => {
    it('fills defaults from a partial payload so old backups cannot break readers', () => {
      ReadingStatsStore.replaceAll({ totalWordsRead: 1234 });
      const s = ReadingStatsStore.get();
      expect(s.totalWordsRead).toBe(1234);
      expect(s.totalActiveMs).toBe(0);
      expect(s.wordsByDay).toEqual({});
      expect(s.wpmSamples).toEqual([]);
      expect(s.progress).toEqual({});
      expect(ReadingStatsStore.measuredWpm()).toBeNull();   // readers all survive
      expect(ReadingStatsStore.wordsForDays(3)).toHaveLength(3);
    });

    it('survives garbage payloads (null, arrays, wrong types)', () => {
      ReadingStatsStore.replaceAll(null);
      expect(ReadingStatsStore.get().totalWordsRead).toBe(0);
      ReadingStatsStore.replaceAll(/** @type {any} */ ([1, 2, 3]));
      expect(ReadingStatsStore.get().progress).toEqual({});
    });
  });

  describe('progress frontiers', () => {
    it('unions credited indices across sessions of the same render shape', () => {
      ReadingStatsStore.recordProgress('k', 10, [0, 1, 4]);
      ReadingStatsStore.recordProgress('k', 10, [2, 4, 5]);
      expect(ReadingStatsStore.getProgress('k').c).toEqual([0, 1, 2, 4, 5]);
    });

    it('resets credits when the segment count changes (stale indices are useless)', () => {
      ReadingStatsStore.recordProgress('k', 10, [0, 1, 2]);
      ReadingStatsStore.recordProgress('k', 12, [3]);
      expect(ReadingStatsStore.getProgress('k')).toMatchObject({ b: 12, c: [3] });
    });
  });

  /* ── The retired milestone ledger (Milestones removed 2026-10-05) ─────────
     recordCompletion no longer unlocks anything. `milestonesUnlocked` stays in
     the shape so old backups import and export unchanged. */
  describe('the retired milestone ledger', () => {
    it('survives a backup restore: replaceAll carries milestonesUnlocked', () => {
      ReadingStatsStore.replaceAll({ totalWordsRead: 50, milestonesUnlocked: ['read-first', 'words-10k'] });
      const saved = ReadingStatsStore.get();
      ReadingStatsStore.replaceAll(saved);
      expect(ReadingStatsStore.get().milestonesUnlocked).toEqual(['read-first', 'words-10k']);
    });
  });

  // v062 (sweep 2026-10-14): replaceAll normalized progress and wpmSamples but
  // copied the totals and the wordsByDay values straight through, and never
  // pruned wordsByDay. A backup carrying `totalWordsRead: "100"` (hand-edited or
  // corrupt) made the next completion compute "100" + 300 = "100300", and My
  // Progress showed and saved that number.
  describe('imported totals and day buckets from a damaged backup (v062)', () => {
    it('a string total from the backup adds as a number on the next completion', () => {
      const today = ReadingStatsStore.wordsForDays(1)[0].date;
      ReadingStatsStore.replaceAll(/** @type {any} */ ({
        totalWordsRead: '100', totalActiveMs: '6000', totalCompletions: '2', rereads: '1',
        wordsByDay: { [today]: '50' },
      }));
      ReadingStatsStore.recordCompletion({ key: 'k', words: 300, activeMs: 60000, wasReadBefore: true });
      const s = ReadingStatsStore.get();
      expect(s.totalWordsRead).toBe(400);
      expect(s.totalActiveMs).toBe(66000);
      expect(s.totalCompletions).toBe(3);
      expect(s.rereads).toBe(2);
      expect(s.wordsByDay[today]).toBe(350);
      expect(ReadingStatsStore.wordsForDays(1)[0].words).toBe(350);
    });
  });
});

describe('the listening library', () => {
  /** @param {number} id */
  function track(id) {
    return {
      key: 'one:letter-' + id,
      title: 'Letter ' + id,
      sub: 'Volume One',
      url: AUDIO_RELEASE_PREFIX + 'track_' + id + '.mp3',
      readerCode: 'B',
      partLabel: null,
    };
  }

  beforeEach(() => {
    localStorage.clear();
    AudioLibraryStore._resetForTests({ forceLoaded: true });
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-08T12:00:00Z'));
  });

  // h1104-16: the store merges across tabs, so each save re-reads IndexedDB under the store's lock, and
  // fake-indexeddb answers on the faked timers. Let a case's saves finish before the real clock returns,
  // or the next case's save waits forever behind a lock nothing will release.
  afterEach(async () => { if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(100); vi.useRealTimers(); });

  describe('AudioLibraryStore — normalized metadata', () => {
    /* 12-22: a volume's Listen page goes on where the listening in it has come to. */
    it('each volume keeps its own place, and says once that it was heard to its end', () => {
      const inVol = (vol, n) => ({ ...track(n), key: vol + ':letter-' + n });
      AudioLibraryStore.recordPlayed(inVol('one', 1));
      AudioLibraryStore.recordPlace(inVol('one', 2), null);
      AudioLibraryStore.recordPlayed(inVol('two', 9));
      expect(AudioLibraryStore.place('one')).toMatchObject({ key: 'one:letter-2', url: track(2).url, heard: false });
      expect(AudioLibraryStore.place('two')).toMatchObject({ key: 'two:letter-9' });
      expect(AudioLibraryStore.place('three')).toBeNull();
      AudioLibraryStore.recordHeard(inVol('one', 1));   // left long ago: not the place
      expect(AudioLibraryStore.place('one').heard).toBe(false);
      AudioLibraryStore.recordHeard(inVol('one', 2));
      expect(AudioLibraryStore.place('one').heard).toBe(true);
      AudioLibraryStore.recordPlace(inVol('one', 2), null);   // played again
      expect(AudioLibraryStore.place('one').heard).toBe(false);
      AudioLibraryStore.clearRecent();
      expect(AudioLibraryStore.place('one'), 'the list is cleared, not where the listener is').toMatchObject({ key: 'one:letter-2' });
    });

    it('recordPlace puts where a run has come to on top, in place of the row it leaves', () => {
      AudioLibraryStore.recordPlayed(track(1));
      AudioLibraryStore.recordPlace(track(2), null);
      AudioLibraryStore.recordPlace(track(3), track(2).url);
      expect(AudioLibraryStore.recent().map((t) => t.url)).toEqual([track(3).url, track(1).url]);
      expect(AudioLibraryStore.getPlays()).toBe(0);   // a place reached is no play
      AudioLibraryStore.recordPlace({ url: 'https://example.test/x.mp3' }, track(3).url);
      expect(AudioLibraryStore.recent()).toHaveLength(2);
    });

    // s18.8: Clear history gets an Undo, which puts the rows back beside anything played since.
    it('clearRecent hands back what it cleared, and restoreRecent puts it back', () => {
      AudioLibraryStore.recordPlayed(track(1));
      AudioLibraryStore.recordPlayed(track(2));
      const gone = AudioLibraryStore.clearRecent();
      expect(gone).toHaveLength(2);
      AudioLibraryStore.recordPlayed(track(3));
      AudioLibraryStore.restoreRecent(gone);
      expect(AudioLibraryStore.recent().map((t) => t.url)).toEqual([track(3).url, track(2).url, track(1).url]);
      expect(AudioLibraryStore.clearRecent()).toHaveLength(3);
      expect(AudioLibraryStore.clearRecent()).toEqual([]);
    });
  });

  describe('normalizeAudioLibrary — import boundary', () => {
    it('drops arbitrary remote URLs before they reach the player', () => {
      const data = normalizeAudioLibrary({
        saved: [{ ...track(1), url: 'https://example.test/untrusted.mp3', savedAt: 20 }],
        recent: [{ ...track(2), url: 'javascript:alert(1)', playedAt: 30 }],
        rate: 2,
      });
      expect(data).toEqual({ v: 1, saved: [], recent: [], rate: 2, plays: 0, completions: 0, songSaved: [], songRecent: [], songKept: [], songSets: [], places: {} });
    });
  });

  describe('AudioLibraryStore — Songs of the Letters shelves (2026-09-24)', () => {
    const sid = (n) => n.toString(16).padStart(12, '0');

    it('a song TRACK stars and plays onto the songs shelves, never the recordings ones', () => {
      const song = { key: 'song:' + sid(7), title: 'A Song', sub: null, url: 'https://votreader.github.io/songs-1/' + sid(7) + '.mp3', readerCode: '', partLabel: 'Pop' };
      expect(AudioLibraryStore.toggleSaved(song)).toBe(true);
      expect(AudioLibraryStore.isSaved(song)).toBe(true);
      expect(AudioLibraryStore.songSaved()).toEqual([sid(7)]);
      expect(AudioLibraryStore.saved()).toEqual([]);
      AudioLibraryStore.recordPlayed(song);
      expect(AudioLibraryStore.songRecent()).toEqual([sid(7)]);
      expect(AudioLibraryStore.recent()).toEqual([]);
      expect(AudioLibraryStore.toggleSaved(song)).toBe(false);
      expect(AudioLibraryStore.songSaved()).toEqual([]);
    });
  });

  /* sweep v018: before the library has loaded (IndexedDB slow, store 'degraded'),
     every star reads empty, because the overlay starts from defaults. A tap there
     means "save this", and it must still mean that once the real library lands:
     the queued op has to SET the starred state, not flip it again on real data,
     where it would take a recording or song the reader had already saved OFF. */
  describe('AudioLibraryStore — a star tapped before the library has loaded (sweep v018)', () => {
    const sid = (n) => n.toString(16).padStart(12, '0');
    const song = (n) => ({ key: 'song:' + sid(n), title: 'Song ' + n, sub: null, url: 'https://votreader.github.io/songs-1/' + sid(n) + '.mp3', readerCode: '', partLabel: 'Pop' });

    /** @type {any} */ let putSpy;

    /** Boot the store into 'degraded' with IndexedDB's answer held back.
     *  @returns {Promise<(data: any) => Promise<void>>} lands the given record */
    async function degradedBoot() {
      /** @type {(v: any) => void} */ let answer = () => {};
      const getSpy = vi.spyOn(IDBAdapter, 'get').mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
      putSpy = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      AudioLibraryStore._resetForTests();
      const hydrated = AudioLibraryStore._hydrate();
      await vi.advanceTimersByTimeAsync(3000);
      await hydrated;
      expect(AudioLibraryStore.getState()).toBe('degraded');
      return async (data) => {
        // h1104-16: the store merges across tabs, so its save re-reads the stored copy first: that is this record
        getSpy.mockResolvedValue(data);
        answer(data);
        await vi.advanceTimersByTimeAsync(0);
      };
    }

    /** h1104-16: a merged save re-reads the stored copy under the store's lock before it
     *  writes, and fake-indexeddb answers on the (faked) timers: step them until it has. */
    const written = async () => {
      for (let i = 0; i < 50 && !putSpy.mock.calls.some((c) => c[0] === 'vot-audio-library'); i++) await vi.advanceTimersByTimeAsync(10);
    };

    /** The record the rebase wrote to IndexedDB. */
    const persisted = () => putSpy.mock.calls.filter((c) => c[0] === 'vot-audio-library').pop()[2];

    afterEach(() => vi.restoreAllMocks());

    it('a saved recording starred again while degraded stays saved', async () => {
      const land = await degradedBoot();
      expect(AudioLibraryStore.isSaved(track(1))).toBe(false);   // the empty star the reader sees
      expect(AudioLibraryStore.toggleSaved(track(1))).toBe(true);
      await land({ v: 1, saved: [{ ...track(1), savedAt: 111 }], recent: [], rate: 1, plays: 0, completions: 0 });
      expect(AudioLibraryStore.getState()).toBe('loaded');
      expect(AudioLibraryStore.isSaved(track(1))).toBe(true);
      expect(AudioLibraryStore.saved().map((t) => [t.url, t.savedAt])).toEqual([[track(1).url, 111]]);
      await written();
      expect(persisted().saved.map((t) => t.url)).toEqual([track(1).url]);
    });

    it('a saved song starred again while degraded stays saved (song id and song track)', async () => {
      const land = await degradedBoot();
      expect(AudioLibraryStore.isSongSaved(sid(5))).toBe(false);
      expect(AudioLibraryStore.toggleSongSaved(sid(5))).toBe(true);
      expect(AudioLibraryStore.isSaved(song(6))).toBe(false);
      expect(AudioLibraryStore.toggleSaved(song(6))).toBe(true);
      await land({ v: 1, saved: [], recent: [], songSaved: [sid(6), sid(5)] });
      expect(AudioLibraryStore.songSaved()).toEqual([sid(6), sid(5)]);
      await written();
      expect(persisted().songSaved).toEqual([sid(6), sid(5)]);
    });

    it('the last state the reader saw is the one that lands', async () => {
      const land = await degradedBoot();
      AudioLibraryStore.toggleSaved(track(2));   // starred ...
      AudioLibraryStore.toggleSaved(track(2));   // ... and un-starred again
      AudioLibraryStore.toggleSaved(track(3));   // starred, and not saved before
      AudioLibraryStore.toggleSongSaved(sid(7));
      AudioLibraryStore.toggleSongSaved(sid(7));
      await land({ v: 1, saved: [{ ...track(2), savedAt: 5 }], recent: [], songSaved: [sid(7)] });
      expect(AudioLibraryStore.saved().map((t) => t.url)).toEqual([track(3).url]);
      expect(AudioLibraryStore.songSaved()).toEqual([]);
    });
  });

  /* s09.3 (idea sweep 2026-10-22): the saved shelf holds 100 recordings, and the 101st pushed the oldest off with no
     word. The store says which one a save would push off, and puts it back on Undo. */
  describe('AudioLibraryStore — a full saved shelf (s09.3)', () => {
    const full = () => AudioLibraryStore.replaceAll({
      saved: Array.from({ length: MAX_SAVED_AUDIO_TRACKS }, (_u, i) => ({ ...track(i + 1), savedAt: i + 1 })),
    });

    it('undoEviction takes the new one off and puts the pushed one back, last, with its own date', () => {
      full();
      const pushed = AudioLibraryStore.wouldEvict(track(500));
      AudioLibraryStore.toggleSaved(track(500));
      expect(AudioLibraryStore.isSaved(track(1))).toBe(false);
      AudioLibraryStore.undoEviction(track(500), pushed);
      expect(AudioLibraryStore.isSaved(track(500))).toBe(false);
      expect(AudioLibraryStore.isSaved(track(1))).toBe(true);
      const saved = AudioLibraryStore.saved();
      expect(saved).toHaveLength(MAX_SAVED_AUDIO_TRACKS);
      expect(saved[saved.length - 1]).toMatchObject({ url: track(1).url, savedAt: 1 });
    });
  });

  /* lw-data-19: Saved songs stopped at 500 (MAX_SAVED_SONGS, songs landing A 09-24) against a catalog of ~1,082. The
     501st save showed on screen and the OLDEST saved song left the shelf without a word (memory and disk alike), and a
     cross-tab merge or a Merge restore trimmed the same way. Every song the catalog holds can now be saved, with room
     to grow: the kept-songs bound, the same in the store, the tab merge and the backup merge. */
  describe('lw-data-19: Saved songs hold every song the catalog has', () => {
    const sid = (n) => n.toString(16).padStart(12, '0');
    const ids = (from, n) => Array.from({ length: n }, (_u, i) => sid(from + i));

    it('the 501st save keeps the first one (nothing leaves the shelf quietly)', () => {
      AudioLibraryStore.replaceAll({ songSaved: ids(1, 500) });
      expect(AudioLibraryStore.toggleSongSaved(sid(501))).toBe(true);
      const saved = AudioLibraryStore.songSaved();
      expect(saved).toHaveLength(501);
      expect(saved[0]).toBe(sid(501));
      expect(saved).toContain(sid(1));
    });

    it('a whole catalog of saves (1,082) survives the load normalizer', () => {
      expect(normalizeAudioLibrary({ songSaved: ids(1, 1082) }).songSaved).toHaveLength(1082);
    });

    it('a Merge restore keeps every saved song from the phone and the file past 500', async () => {
      const { mergeBackup } = await import('../utils/backup-merge.js');
      const res = mergeBackup({ 'vot-audio-library': { songSaved: ids(1, 450) } }, { 'vot-audio-library': { songSaved: ids(451, 450) } });
      expect(res.stores['vot-audio-library'].songSaved).toHaveLength(900);
    });
  });
});

describe('kept playlists', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-28T10:00:00Z'));
    AudioLibraryStore.replaceAll({});
  });
  afterEach(() => { vi.useRealTimers(); });

  describe('songSets in the audio library record', () => {
    it('keeps a set by its key with its two choices, newest first; keeping again updates it in place at the top', () => {
      AudioLibraryStore.setSongSet('words', { all: false, grow: true });
      vi.setSystemTime(new Date('2026-11-28T10:05:00Z'));
      AudioLibraryStore.setSongSet('maker:Sariah & Eliana', { all: true, grow: false });
      expect(AudioLibraryStore.songSets()).toEqual([
        { k: 'maker:Sariah & Eliana', all: true, grow: false, at: Date.parse('2026-11-28T10:05:00Z') },
        { k: 'words', all: false, grow: true, at: Date.parse('2026-11-28T10:00:00Z') },
      ]);
      vi.setSystemTime(new Date('2026-11-28T10:09:00Z'));
      AudioLibraryStore.setSongSet('words', { all: true, grow: false });
      expect(AudioLibraryStore.songSets().map((x) => [x.k, x.all, x.grow])).toEqual([['words', true, false], ['maker:Sariah & Eliana', true, false]]);
    });
  });

  describe('two tabs merge their kept playlists (mergeAudioLibraryStore)', () => {
    const lib = (o) => ({ v: 1, saved: [], recent: [], rate: 1, plays: 0, completions: 0, songSaved: [], songRecent: [], songKept: [], songSets: [], ...o });
    const set = (k, at, more) => ({ k, all: false, grow: true, at, ...more });

    it('a set kept in either tab stays; one taken off in either tab goes; a set both changed takes the later', () => {
      const base = lib({ songSets: [set('words', 1), set('spoken', 1), set('bible', 1)] });
      const ours = lib({ songSets: [set('inspired', 5), set('words', 4, { grow: false }), set('bible', 1)] });    // kept inspired, changed words, dropped spoken
      const theirs = lib({ songSets: [set('maker:Ana', 6), set('words', 3, { all: true }), set('spoken', 1)] });   // kept Ana, changed words, dropped bible
      const out = mergeAudioLibraryStore(base, ours, theirs);
      expect(out.songSets.map((x) => x.k)).toEqual(['maker:Ana', 'inspired', 'words']);
      expect(out.songSets.find((x) => x.k === 'words')).toEqual(set('words', 4, { grow: false }));
    });
  });
});

describe('places in recordings', () => {
  /** @param {number} id */
  function url(id) { return AUDIO_RELEASE_PREFIX + 'track_' + id + '.mp3'; }

  /** A Track-shaped value, the way the player passes one in. */
  function track(id) {
    return { key: 'one:letter-' + id, title: 'Letter ' + id, sub: 'Volume One', url: url(id), readerCode: 'B', partLabel: null };
  }

  const keysOf = () => Object.keys(AudioPositionsStore.get().positions);

  beforeEach(() => {
    localStorage.clear();
    AudioPositionsStore._resetForTests({ forceLoaded: true });
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-09T12:00:00Z'));
  });

  afterEach(() => vi.useRealTimers());

  describe('AudioPositionsStore — per-recording resume points', () => {
    it('remembers where a recording was left, by track object or by URL', () => {
      AudioPositionsStore.setPosition(track(1), 612.34, 3600);
      expect(AudioPositionsStore.getPosition(url(1))).toEqual({ t: 612.3, d: 3600 });
      expect(AudioPositionsStore.getPosition(track(1))).toEqual({ t: 612.3, d: 3600 });
      expect(AudioPositionsStore.get().positions[url(1)].at).toBe(Date.now());
    });

    it('a write with an UNKNOWN duration (0) keeps the remembered one — a 0 must not impersonate a length', () => {
      /* The player writes a position before the element has metadata: since the refused update
         resume records the seek's intent as the clock (audio-player _seekOnMetadata), a
         _persist() in that window arrives here as (t = 41.37, d = 0). Storing that 0 over a known
         3600 blanks the library row's "59:18 left" until the next real tick — and for good, if the
         app is closed before the tap. 0 means "never known" (the typedef says so); it is not a
         length, so it cannot replace one. A first write with no duration still stores 0. */
      AudioPositionsStore.setPosition(track(1), 300, 3600);
      AudioPositionsStore.setPosition(track(1), 41.37, 0);
      expect(AudioPositionsStore.getPosition(url(1)), 'the clock moves, the length stays').toEqual({ t: 41.4, d: 3600 });
      AudioPositionsStore.setPosition(track(2), 90, 0);
      expect(AudioPositionsStore.getPosition(url(2)), 'nothing known before: 0 is the honest length').toEqual({ t: 90, d: 0 });
      AudioPositionsStore.setPosition(track(1), 50, 3601);
      expect(AudioPositionsStore.getPosition(url(1)), 'a known length still replaces the old one').toEqual({ t: 50, d: 3601 });
    });

    it('forgets a recording rather than storing a position that means "the start"', () => {
      AudioPositionsStore.setPosition(track(1), 300, 900);
      expect(AudioPositionsStore.getPosition(url(1))).toBeTruthy();

      AudioPositionsStore.setPosition(track(1), 0, 900);
      expect(AudioPositionsStore.getPosition(url(1))).toBe(null);
      expect(keysOf()).toEqual([]);
    });

    it('prunes the least recently touched once the map is full', () => {
      for (let i = 0; i < MAX_AUDIO_POSITIONS + 5; i++) {
        AudioPositionsStore.setPosition(track(i), 60, 600);
        vi.advanceTimersByTime(10);
      }
      expect(keysOf()).toHaveLength(MAX_AUDIO_POSITIONS);
      expect(AudioPositionsStore.getPosition(url(0))).toBe(null);   // the five oldest…
      expect(AudioPositionsStore.getPosition(url(4))).toBe(null);
      expect(AudioPositionsStore.getPosition(url(5))).toBeTruthy(); // …and nothing else
      expect(AudioPositionsStore.getPosition(url(MAX_AUDIO_POSITIONS + 4))).toBeTruthy();
    });
  });

  describe('normalizeAudioPositions — import boundary', () => {
    it('drops arbitrary remote URLs before one can become a resume target', () => {
      const data = normalizeAudioPositions({
        positions: {
          'https://example.test/untrusted.mp3': { t: 90, d: 600, at: 5 },
          'javascript:alert(1)': { t: 90, d: 600, at: 5 },
          [AUDIO_RELEASE_PREFIX + '../escape.mp3']: { t: 90, d: 600, at: 5 },
          [url(1)]: { t: 90, d: 600, at: 5 },
        },
      });
      expect(Object.keys(data.positions)).toEqual([url(1)]);
    });
  });
});

describe('the copy the first paint reads', () => {
  beforeEach(() => {
    localStorage.clear();
    StateStore._resetForTests({ forceLoaded: true });
  });

  /* ═══════════════════════════════════════════════════════════════════
     get() — read contract
     ═══════════════════════════════════════════════════════════════════ */

  /* ═══════════════════════════════════════════════════════════════════
     set() — mutation + version
     ═══════════════════════════════════════════════════════════════════ */

  /* ═══════════════════════════════════════════════════════════════════
     lsShim — the boot-script shim path
     ═══════════════════════════════════════════════════════════════════ */

  describe('StateStore — lsShim', () => {
    it('writes reduced {theme, settings.fontStyle} to localStorage', () => {
      StateStore.set({ theme: 'light', tabs: [1], settings: { fontStyle: 'modern', showSurpriseButton: true } });
      const raw = localStorage.getItem('vot-state');
      expect(raw).not.toBeNull();
      const shim = JSON.parse(raw);
      expect(shim.theme).toBe('light');
      expect(shim.settings.fontStyle).toBe('modern');
      // Full-state fields are NOT in the shim.
      expect(shim.tabs).toBeUndefined();
      expect(shim.settings.showSurpriseButton).toBeUndefined();
    });
  });

  /* ═══════════════════════════════════════════════════════════════════
     Deferred-write (pending state)
     ═══════════════════════════════════════════════════════════════════ */
});

