// A06.6 / U06.2 (ideas audit n85, n343): a removed mark or link comes back with Undo; a new mark comes off with it.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { snapshotGroups, restoreGroups, offerUndoRemoved, removeGroupsWithUndo, changeMarks, hideMarkToasts, removeBookmarkWithUndo, removeLinkWithUndo } from './annotation-undo.js';
import { _resetToasts } from './toast.js';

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
afterEach(() => { _resetToasts(); delete G.AnnotationStore; delete G.NoteStore; delete G.LinkStore; });

const undo = (id) => /** @type {HTMLButtonElement} */ (document.getElementById(id).querySelector('.vot-undo-btn'));

describe('annotation undo', () => {
  it('Undo after a removal puts every segment and the note back', () => {
    const gone = snapshotGroups(['g']);
    G.AnnotationStore.removeGroup('g');
    offerUndoRemoved(gone, 'Highlight and note removed');
    expect(document.getElementById('vot-toast-mark-removed').textContent).toBe('Highlight and note removedUndo');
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
    expect(document.getElementById('vot-toast-mark-removed').textContent).toBe('Highlight and note removedUndo');
    undo('vot-toast-mark-removed').click();
    expect([data.k1, data.k2].flat().map((h) => h.id)).toEqual(['a', 'b']);
    expect(G.NoteStore.restore).toHaveBeenCalledWith('g', { groupId: 'g', body: 'my words' });
  });

  it('nothing was there: no toast', () => {
    offerUndoRemoved(snapshotGroups(['none']));
    expect(document.getElementById('vot-toast-mark-removed')).toBeNull();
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
    it('a mark colored in place, and the note on it, have their own color again', () => {
      G.NoteStore.get = (gid) => (gid === 'g' ? { groupId: 'g', body: 'my words', color: 'yellow' } : null);
      changeMarks(['k1', 'k2'], 'Color changed', () => G.AnnotationStore.recolorGroup('g', 'blue'));
      expect([data.k1[0].color, data.k2[0].color]).toEqual(['blue', 'blue']);
      undo('vot-toast-mark-added').click();
      expect([data.k1[0].color, data.k2[0].color]).toEqual(['yellow', 'yellow']);
      expect(G.NoteStore.update).toHaveBeenCalledWith('g', { color: 'yellow' });
    });
    it('the color it has already: nothing to undo, nothing said', () => {
      changeMarks(['k1', 'k2'], 'Color changed', () => G.AnnotationStore.recolorGroup('g', 'yellow'));
      expect(said()).toBeNull();
    });
    it('the first mark ever says where they are found; the next ones, and another color on it, do not say it again', () => {
      data = {};
      const mark = (id) => changeMarks(['k1'], 'Highlighted', () => { G.AnnotationStore.add('k1', more(id, id, 'yellow')); return id; });
      mark('n1');
      expect(said().textContent).toBe('Highlighted. In Yours, under Highlights.Undo');
      changeMarks(['k1'], 'Highlighted', () => { data.k1 = [more('n2', 'n2', 'red')]; return 'n2'; });
      expect(said().textContent).toBe('HighlightedUndo');
      mark('n3');
      expect(said().textContent).toBe('HighlightedUndo');
    });
  });

  it('goes when other words are chosen: it stood on them and on their handles', () => {
    offerUndoRemoved(snapshotGroups(['g']));
    const said = document.getElementById('vot-toast-mark-removed');
    expect(said.classList.contains('show')).toBe(true);
    hideMarkToasts();
    expect(said.classList.contains('show')).toBe(false);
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

  it('an unknown id deletes nothing and offers nothing', () => {
    removeBookmarkWithUndo('nope');
    expect(G.BookmarkStore.remove).not.toHaveBeenCalled();
    expect(document.getElementById('vot-toast-bookmark-removed')).toBeNull();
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

describe('annotation undo — branch coverage (tests-6 item 6)', () => {
  it('snapshotGroups with no NoteStore records a null note', () => {
    delete G.NoteStore;
    const snaps = snapshotGroups(['g']);
    expect(snaps).toEqual([
      { gid: 'g', segs: [{ key: 'k1', ann: data.k1[0] }, { key: 'k2', ann: data.k2[0] }], note: null },
    ]);
  });

  it('snapshotGroups falls back to [] when getByGroup returns nothing', () => {
    G.AnnotationStore.getByGroup = () => null;
    const snaps = snapshotGroups(['g']);
    expect(snaps[0].segs).toEqual([]);
  });

  it('restoreGroups with a note-less snap skips the note write', () => {
    const snap = [{ gid: 'g', segs: [{ key: 'k1', ann: data.k1[0] }], note: null }];
    restoreGroups(snap);
    expect(data.k1.map((h) => h.id)).toEqual(['a', 'a']);
    expect(G.NoteStore.restore).not.toHaveBeenCalled();
  });

  it('offerUndoRemoved without text uses the default label', () => {
    const gone = snapshotGroups(['g']);
    G.AnnotationStore.removeGroup('g');
    offerUndoRemoved(gone);
    expect(document.getElementById('vot-toast-mark-removed').textContent).toBe('Highlight removedUndo');
  });

  it('removeBookmarkWithUndo with no BookmarkStore returns quietly', () => {
    delete G.BookmarkStore;
    expect(() => removeBookmarkWithUndo('b1')).not.toThrow();
    expect(document.getElementById('vot-toast-bookmark-removed')).toBeNull();
  });

  it('removeBookmarkWithUndo with an empty store returns quietly', () => {
    G.BookmarkStore = { records: () => [], get: () => null, remove: vi.fn(), restore: vi.fn() };
    removeBookmarkWithUndo('b1');
    expect(G.BookmarkStore.remove).not.toHaveBeenCalled();
    expect(document.getElementById('vot-toast-bookmark-removed')).toBeNull();
  });

  it('removeLinkWithUndo with no LinkStore returns quietly', () => {
    delete G.LinkStore;
    expect(() => removeLinkWithUndo('l1')).not.toThrow();
    expect(document.getElementById('vot-toast-link-removed')).toBeNull();
  });

  it('removeLinkWithUndo with an empty store returns quietly', () => {
    G.LinkStore = { all: () => null, remove: vi.fn(), restore: vi.fn(), add: vi.fn() };
    removeLinkWithUndo('l1');
    expect(G.LinkStore.remove).not.toHaveBeenCalled();
    expect(document.getElementById('vot-toast-link-removed')).toBeNull();
  });

  it('removeLinkWithUndo with an unknown id offers nothing', () => {
    let links = [{ id: 'l1' }];
    G.LinkStore = {
      all: () => links,
      remove: vi.fn((id) => { links = links.filter((l) => l.id !== id); }),
      restore: vi.fn(),
      add: vi.fn(),
    };
    removeLinkWithUndo('nope');
    expect(G.LinkStore.remove).not.toHaveBeenCalled();
    expect(document.getElementById('vot-toast-link-removed')).toBeNull();
  });

  it('Undo without a restore function falls back to add', () => {
    let links = [{ id: 'l1' }, { id: 'l2' }];
    G.LinkStore = {
      all: () => links,
      remove: vi.fn((id) => { links = links.filter((l) => l.id !== id); }),
      add: vi.fn((rec) => { links.push(rec); }),
    };
    removeLinkWithUndo('l2');
    expect(links.map((l) => l.id)).toEqual(['l1']);
    undo('vot-toast-link-removed').click();
    expect(G.LinkStore.add).toHaveBeenCalledWith({ id: 'l2' });
    expect(links.map((l) => l.id)).toEqual(['l1', 'l2']);
  });

});
