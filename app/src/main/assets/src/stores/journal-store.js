/* The journal's entries and its notebooks. In bundle-b, through _entry-b.js.

   vot-journal: { list: JournalEntry[], gone?: { [id]: ms } }. `gone`: the entries deleted here with their voice notes,
   and when; '*' is every entry.

   JournalEntry: id 'j_<ts>_<rand>'; title '' is untitled (the date and first words show); blocks in order
   (journal-helpers.js); mood null | 'silver' | 'deep' | 'quiet'; tags without their '#'; notebookIds [] is
   uncategorized; pinned; created, updated in ms.

   The notebooks are a store of their own (JournalNotebookStore), apart from the notes' notebooks, with the same
   methods. */

import { CachedStore, extendStore, isStoreWriteFenced } from './cached-store.js';
import { IDBAdapter } from './idb-adapter.js';
import { JournalMediaStore } from './journal-media-store.js';
import { mergeListStore, mergeJournalStore, mergeWords } from './store-merge.js';
import { rekeyJournalMarks, JOURNAL_REKEY_STAMP } from './journal-mark-rekey.js';
import { AnnotationStore } from './annotation-store.js';
import { BookmarkStore } from './bookmark-store.js';
import { DiagnosticLog } from '../utils/diagnostic-log.js';
import { keepListMembers } from './list-members.js';
import { JournalHelpers } from '../data/journal-helpers.js';
import { JournalStatsStore } from './journal-stats-store.js';
import { LinkStore } from './link-store.js';
import { NoteStore } from './note-store.js';

/**
 * While rekeyMarks() waits for stores that are loading: how to stop watching them.
 * @type {Array<() => void> | null}
 */
var rekeyWait = null;

/**
 * Every block has an id: marks are keyed by it (journal:<entryId>:<blockId>) and the viewer renders by it. One that
 * comes without gets one in JournalHelpers.blockId's shape.
 * @param {any[]} blocks
 * @returns {any[]}
 */
function withBlockIds(blocks) {
  var n = 0;
  return blocks.map(function(b) {
    if (!b || typeof b !== 'object' || b.id) return b;
    n++;
    return Object.assign({ id: 'b_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6) + n }, b);
  });
}

/**
 * An entry. Its blocks are of many kinds: journal-helpers.js.
 * @typedef {{
 * id: string,
 * title: string,
 * blocks: any[],
 * mood: null | 'silver' | 'deep' | 'quiet',
 * tags: string[],
 * notebookIds: string[],
 * pinned: boolean,
 * created: number,
 * updated: number
 * }} JournalEntry
 */

/**
 * @typedef {{ list: JournalEntry[], gone?: Record<string, number> }} JournalStoreData
 */

/**
 * A notebook of the journal, in the shape of the notes' own.
 * @typedef {{
 * id: string,
 * name: string,
 * sortIndex: number,
 * created: number,
 * updated: number
 * }} JournalNotebook
 */

/**
 * @typedef {{ list: JournalNotebook[] }} JournalNotebookStoreData
 */

/**
 * What _scanAssociated finds: the targets of a delete, and the counts its question names.
 * @typedef {{
 * annKeys: string[],
 * noteGroupIds: string[],
 * noteTrims: Array<{ groupId: string, keys: string[] }>,
 * bookmarkIds: string[],
 * linkIds: string[],
 * highlights: number,
 * underlines: number,
 * squiggles: number,
 * notes: number,
 * bookmarks: number,
 * links: number
 * }} AssociatedScan
 */

/**
 * Generate a fresh journal-entry id.
 * @returns {string}
 */
export function jrnId() {
  return 'j_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
}

export var JournalStore = extendStore(
  CachedStore('vot-journal', /** @type {JournalStoreData} */ ({ list: [] }), { idb: true, crossTabMerge: mergeJournalStore }),
  {
    /**
     * Newest first, by `updated`, else `created`.
     * @returns {JournalEntry[]}
     */
    all() {
      var data = this._load();
      return (data.list || []).slice().sort(function(a, b) {
        return (b.updated || b.created || 0) - (a.updated || a.created || 0);
      });
    },

    /**
     * @param {string | null | undefined} id
     * @returns {JournalEntry | null}
     */
    get(id) {
      if (!id) return null;
      var data = this._load();
      return (data.list || []).find(function(e) { return e.id === id; }) || null;
    },

    /**
     * Total entry count.
     * @returns {number}
     */
    count() {
      return (this._load().list || []).length;
    },

    /**
     * A new entry from `seed` (blocks, title, notebookIds, mood); returns it.
     * An `id`, `created` or `updated` in the seed is kept: while the store is loading add() runs again with the entry
     * it made, and a fresh id would leave the caller with one that exists nowhere.
     * @param {Partial<JournalEntry> | null | undefined} [seed]
     * @returns {JournalEntry}
     */
    add(seed) {
      seed = seed || {};
      var ts = Date.now();
      /** @type {JournalEntry} */
      var entry = {
        id: seed.id || jrnId(),
        title: seed.title || '',
        blocks: Array.isArray(seed.blocks) ? withBlockIds(seed.blocks) : JournalHelpers.defaultBlocks(),
        mood: seed.mood || null,
        tags: Array.isArray(seed.tags) ? seed.tags.slice() : [],
        notebookIds: Array.isArray(seed.notebookIds) ? seed.notebookIds.slice() : [],
        pinned: !!seed.pinned,
        created: seed.created || ts,
        updated: seed.updated || ts
      };
      if (this._shouldDefer('add', entry)) return entry;
      var data = this._load();
      if (!data.list) data.list = [];
      data.list.push(entry);
      this._save();
      this._bump();
      return entry;
    },

    /**
     * Change an entry; null when the id is unknown. New `blocks` rebuild the index of links.
     * `keepDate` is for what is no edit (a pin): `updated` both dates the card and decides the merge between tabs, so
     * it moves by 1 ms, enough to win and not enough to show.
     * @param {string} id
     * @param {Partial<JournalEntry>} patch
     * @param {{ keepDate?: boolean }} [opts]
     * @returns {JournalEntry | null}
     */
    update(id, patch, opts) {
      if (!id || !patch) return null;
      // Before _shouldDefer, as in add(): the overlay and the replay must use the same ids.
      if (Array.isArray(patch.blocks)) patch = Object.assign({}, patch, { blocks: withBlockIds(patch.blocks) });
      if (this._shouldDefer('update', id, patch, opts)) return null;
      var data = this._load();
      var list = data.list || [];
      var idx = list.findIndex(function(e) { return e.id === id; });
      if (idx < 0) return null;
      var cur = list[idx];
      var stamp = (opts && opts.keepDate) ? (cur.updated || cur.created || 0) + 1 : Date.now();
      list[idx] = Object.assign({}, cur, patch, { updated: stamp });
      this._save();
      this._bump();
      return list[idx];
    },

    /**
     * What an open page would save, with what another window wrote into the entry since the page last saw it.
     * @param {string} id @param {{ title: string, blocks: any[] }} had as the page last saw it here
     * @returns {((words: { title: string, blocks: any[] }) => { title: string, blocks: any[] }) | null} null: nothing came in
     */
    cameIn(id, had) {
      var is = this.get(id);
      if (!is || !had || ((is.title || '') === (had.title || '') && JSON.stringify(is.blocks) === JSON.stringify(had.blocks))) return null;
      return function(words) { return mergeWords(had, words, is); };
    },

    /**
     * Everything marked on an entry (keys `journal:<id>:`): for the delete's question and the delete itself. A mark
     * over several blocks counts once. Never throws.
     * With `blockId` only that block's. A note that also stands on other blocks is in `noteTrims`: it keeps its other
     * keys. Links of the whole entry are no block's.
     * @param {string} id
     * @param {string} [blockId]
     * @returns {AssociatedScan}
     */
    _scanAssociated(id, blockId) {
      var prefix = 'journal:' + id + ':';
      var blockKey = blockId != null ? prefix + blockId : null;
      /** @param {any} k */
      var mine = function(k) {
        var s = String(k);
        if (blockKey === null) return s.indexOf(prefix) === 0;
        return s === blockKey || (s.indexOf(blockKey) === 0 && /^:\d+-\d+$/.test(s.slice(blockKey.length)));
      };
      /** @type {Record<string, 1>} */ var hlG = {};
      /** @type {Record<string, 1>} */ var ulG = {};
      /** @type {Record<string, 1>} */ var sqG = {};
      /** @type {Record<string, 1>} */ var noteG = {};
      /** @type {Record<string, 1>} */ var noteShown = {};
      /** @type {Array<{ groupId: string, keys: string[] }>} */ var noteTrims = [];
      /** @type {string[]} */ var annKeys = [];
      /** @type {string[]} */ var bkmIds = [];
      /** @type {string[]} */ var linkIds = [];
      try {
        var all = AnnotationStore.all() || {};
        Object.keys(all).forEach(function(k) {
          if (!mine(k)) return;
          annKeys.push(k);
          (all[k] || []).forEach(function(a) {
            var gid = a.groupId || a.id;
            // a legacy note segment: a whole-entry scan purges its group; one block's only its segments
            if (a.kind === 'note') { if (blockKey === null) noteG[gid] = 1; else noteShown[gid] = 1; }
            else if (a.kind === 'underline') ulG[gid] = 1;
            // ds5 s35.1: a squiggle is its own mark kind (mark-kinds.js), not a highlight
            else if (a.kind === 'squiggle') sqG[gid] = 1;
            else hlG[gid] = 1;
          });
        });
        var nraw = NoteStore._load() || {};
        Object.keys(nraw).forEach(function(gid) {
          var keys = (nraw[gid] && nraw[gid].keys) || [];
          var on = keys.filter(mine);
          if (!on.length) return;
          if (on.length === keys.length) noteG[gid] = 1;
          else noteTrims.push({ groupId: gid, keys: keys.filter(function(k) { return !mine(k); }) });
        });
        // A bookmark is the whole entry's; a block goes without it.
        if (blockKey === null) { var bkm = BookmarkStore.ofPage('journal:' + id); if (bkm) bkmIds.push(bkm.id); }
        (LinkStore.all() || []).forEach(function(ln) {
          /** @type {Partial<import('./link-store.js').LinkEndpoint>} */
          var s = ln.source || {};
          /** @type {Partial<import('./link-store.js').LinkEndpoint>} */
          var t = ln.target || {};
          var hit =
            (s.key && mine(s.key)) ||
            (t.key && mine(t.key)) ||
            (blockKey === null && s.type === 'journal' && s.entryId === id) ||
            (blockKey === null && t.type === 'journal' && t.entryId === id);
          if (hit) linkIds.push(ln.id);
        });
      } catch (_e) { /* counting must never block deletion */ }
      return {
        annKeys: annKeys, noteGroupIds: Object.keys(noteG), noteTrims: noteTrims,
        bookmarkIds: bkmIds, linkIds: linkIds,
        highlights: Object.keys(hlG).length, underlines: Object.keys(ulG).length, squiggles: Object.keys(sqG).length,
        // a note that spans other blocks survives the block's delete: not counted (refuter F3)
        notes: Object.keys(Object.assign({}, noteG, noteShown)).length,
        bookmarks: bkmIds.length, links: linkIds.length
      };
    },

    /**
     * Move the journal marks still keyed by a block's position (journal:<id>:<n>) onto its id, by
     * journal-mark-rekey.js. HydrationGate runs it at every start before a journal is drawn, so a restored old backup
     * is moved too. Writes nothing when there is nothing to move. Never throws.
     * It waits until all five stores have loaded: on a stand-in it would move a note without its segments.
     * It runs once more after its writes have landed: another tab's older copy may have come back through the merge.
     * Then the newer of two stays.
     * The first full pass stamps localStorage: later ones move a mark only onto its own words.
     * @param {boolean} [again] - this is that one settling pass
     * @param {boolean} [firstRules] - the settling pass of the stamping pass
     * @returns {{ moved: number, left: number, waiting?: number }}
     */
    rekeyMarks(again, firstRules) {
      try {
        var self = this;
        /** @type {Array<{ isReady: () => boolean, subscribe: (cb: () => void) => () => void }>} */
        var loading = /** @type {any} */ ([this,
          AnnotationStore,
          NoteStore,
          BookmarkStore,
          LinkStore
        ].filter(function(s) { return s && typeof s.isReady === 'function' && !s.isReady(); }));
        if (loading.length) {
          if (!rekeyWait && !again) {
            rekeyWait = loading.map(function(s) {
              return s.subscribe(function() {
                if (!rekeyWait || !loading.every(function(l) { return l.isReady(); })) return;
                rekeyWait.forEach(function(off) { off(); });
                rekeyWait = null;
                // after the load that woke this has finished its own save and notify
                Promise.resolve().then(function() { self.rekeyMarks(); });
              });
            });
          }
          return { moved: 0, left: 0, waiting: loading.length };
        }
        // n4-03: after the first finished pass only a mark's own words move it
        var stamped = false;
        if (!firstRules) {
          try { stamped = !!localStorage.getItem(JOURNAL_REKEY_STAMP); } catch (_e) { /* no storage: every pass is a first */ }
        }
        var next = rekeyJournalMarks(this._load().list || [], {
          annotations: AnnotationStore.all(),
          notes: NoteStore.all(),
          bookmarks: BookmarkStore.records(),
          links: LinkStore.all(),
          noPosition: stamped
        });
        /** @type {any[]} */ var written = [];
        if (next.annotations) { AnnotationStore.replaceAll(next.annotations); written.push(AnnotationStore); }
        if (next.notes) { NoteStore.replaceAll(next.notes); written.push(NoteStore); }
        if (next.bookmarks) { BookmarkStore.replaceAll(next.bookmarks); written.push(BookmarkStore); }
        if (next.links) { LinkStore.replaceAll(next.links); written.push(LinkStore); }
        // Not before this pass's moves are on disk, or a tab closed in between would leave marks that no later pass can
        // place.
        var stamp = function() {
          try { localStorage.setItem(JOURNAL_REKEY_STAMP, 'v1'); } catch (_e) { /* best-effort */ }
          // n4-04: the one trace this migration leaves; it rides the next backup's diagnostics
          if (next.moved + next.left > 0) {
            try { DiagnosticLog.warn('journal-rekey', 'moved ' + next.moved + ', left ' + next.left); } catch (_e) { /* logging must never break the pass */ }
          }
        };
        if (written.length && !again) {
          Promise.all(written.map(function(s) { return s.whenSaved(); }))
            .then(function(saved) {
              if (!stamped && saved.every(Boolean)) stamp();
              self.rekeyMarks(true, !stamped);
            });
        } else if (!stamped && !again) {
          stamp();
        }
        return { moved: next.moved, left: next.left };
      } catch (_e) {
        return { moved: 0, left: 0 };
      }
    },

    /**
     * The counts for the delete's question; with `blockId`, one block's.
     * @param {string} id
     * @param {string} [blockId]
     * @returns {{ highlights: number, underlines: number, squiggles: number, notes: number, bookmarks: number, links: number, total: number }}
     */
    associatedDataCounts(id, blockId) {
      var s = this._scanAssociated(id, blockId);
      return {
        highlights: s.highlights, underlines: s.underlines, squiggles: s.squiggles, notes: s.notes,
        bookmarks: s.bookmarks, links: s.links,
        total: s.highlights + s.underlines + s.squiggles + s.notes + s.bookmarks + s.links
      };
    },

    /**
     * The same as words ("2 highlights, 1 bookmark and 1 link"), or null.
     * @param {string} id
     * @param {string} [blockId] - one block's marks (n4-06)
     * @returns {string | null}
     */
    associatedDataSummary(id, blockId) {
      var c = this.associatedDataCounts(id, blockId);
      if (!c.total) return null;
      /** @type {string[]} */
      var parts = [];
      function p(/** @type {number} */ n, /** @type {string} */ s) { if (n > 0) parts.push(n + ' ' + s + (n === 1 ? '' : 's')); }
      p(c.highlights, 'highlight'); p(c.underlines, 'underline'); p(c.squiggles, 'squiggle'); p(c.notes, 'note');
      p(c.bookmarks, 'bookmark'); p(c.links, 'link');
      var last = parts.pop();
      return parts.length ? parts.join(', ') + ' and ' + last : (last || null);
    },

    /**
     * The marks of a deleted block go once its Undo has passed; not while the entry holds a block of that id. `blocks`:
     * the open editor's, newer than its save.
     * @param {string} id @param {string} blockId @param {any[]} [blocks]
     * @returns {number} how many marks went (0 when the block is back)
     */
    purgeBlockMarks(id, blockId, blocks) {
      try {
        if (!id || !blockId) return 0;
        var e = this.get(id);
        var now = Array.isArray(blocks) ? blocks : (e && e.blocks) || [];
        if (now.some(function(/** @type {any} */ b) { return b && b.id === blockId; })) return 0;
        var c = this.associatedDataCounts(id, blockId);
        if (c.total) this._purgeAssociated(id, blockId);
        return c.total;
      } catch (_e) { return 0; }
    },

    /**
     * Delete the marks tied to an entry, or to one block. One store that fails does not stop the others.
     * @param {string} id
     * @param {string} [blockId]
     * @returns {void}
     */
    _purgeAssociated(id, blockId) {
      var s = this._scanAssociated(id, blockId);
      try {
        s.noteTrims.forEach(function(n) { NoteStore.update(n.groupId, { keys: n.keys }); });
      } catch (e) { console.warn('_purgeAssociated: note trim failed for', id, e); }
      try {
        s.noteGroupIds.forEach(function(gid) {
          NoteStore.remove(gid);
          // One block: only its own segments, for a note with outdated keys may still stand on another.
          if (blockId == null) AnnotationStore.removeGroup(gid);
        });
        s.annKeys.forEach(function(k) { AnnotationStore.removeAllForKey(k); });
        s.bookmarkIds.forEach(function(bid) { BookmarkStore.remove(bid); });
        s.linkIds.forEach(function(lid) { LinkStore.remove(lid); });
      } catch (e) { console.warn('_purgeAssociated: cascade step failed for', id, e); }
    },

    /**
     * Delete an entry, its marks first. Every way of deleting goes through here.
     * @param {string} id
     * @param {{ skipStats?: boolean, keepMarks?: boolean }} [opts]
     * skipStats: omit the JournalStatsStore.recordDeletion() cascade.
     * Used by the editor's blank-entry prune-on-exit — that entry's
     * stats were never recorded (recording happens at the first
     * non-empty save), so a decrement would under-count real entries.
     * keepMarks (W16): leave the entry's marks for now. The same prune
     * while a block delete's Undo is still on screen: an Undo re-adds the
     * entry, and purgeOrphanMarks takes them once the window has closed.
     * @returns {void}
     */
    remove(id, opts) {
      if (!id) return;
      if (this._shouldDefer('remove', id, opts)) return;
      // Not while the change only shows from the overlay: the marks would go for good at once, though the entry's own
      // delete is still waiting, and again at the replay.
      if (!this._applyingPending && !(opts && opts.keepMarks)) this._purgeAssociated(id);
      var data = this._load(), now = Date.now(), gone = Object.assign({}, data.gone, { [id]: now });
      (data.list || []).forEach(function(e) { if (e.id === id) (e.blocks || []).forEach(function(b) { if (b && b.type === 'audio' && b.mediaId) gone[b.mediaId] = now; }); });
      data.list = (data.list || []).filter(function(e) { return e.id !== id; });
      // In the same write: a draft of its words may outlive it (deletedAt).
      data.gone = gone;
      this._save();
      this._bump();
      if (!this._applyingPending) {
        if (!(opts && opts.skipStats)) JournalStatsStore.recordDeletion();
      }
    },

    /**
     * When this entry was deleted, or 0. Chrome writes localStorage seconds late, so after a sudden end a draft of its
     * words may still be there.
     * @param {string} id
     * @returns {number}
     */
    deletedAt(id) { var gone = this._load().gone || {}; return Math.max(gone[id] || 0, gone['*'] || 0); },

    /** Every entry there was is deleted ("Delete all my data"). @returns {void} */
    allGone() {
      if (this._shouldDefer('allGone')) return;
      this._load().gone = { '*': Date.now() };
      this._save();
    },

    /**
     * This voice note went with a deleted entry: the sweep does not offer it back (use-journal-media-sweep.js). @param
     * {string} mediaId
     */
    letGo(mediaId) { return !!(this._load().gone || {})[mediaId]; },

    /**
     * The marks a remove(id, { keepMarks: true }) left, unless the entry is back. Waits like remove().
     * @param {string} id
     * @returns {void}
     */
    purgeOrphanMarks(id) {
      if (!id) return;
      if (this._shouldDefer('purgeOrphanMarks', id)) return;
      if (this._applyingPending || this.get(id)) return;
      this._purgeAssociated(id);
    },

    /**
     * Keeps the entry's date.
     * @param {string} id
     * @param {boolean} pinned
     * @returns {JournalEntry | null}
     */
    setPinned(id, pinned) { return this.update(id, { pinned: !!pinned }, { keepDate: true }); },

    /**
     * Keeps the entry's date.
     * @param {string} id
     * @returns {JournalEntry | null}
     */
    togglePin(id) {
      var e = this.get(id);
      if (!e) return null;
      return this.update(id, { pinned: !e.pinned }, { keepDate: true });
    },

    /**
     * @param {string} id
     * @param {string} notebookId
     * @returns {JournalEntry | null}
     */
    toggleNotebook(id, notebookId) {
      var e = this.get(id);
      if (!e || !notebookId) return null;
      var ids = (e.notebookIds || []).slice();
      var i = ids.indexOf(notebookId);
      if (i >= 0) ids.splice(i, 1); else ids.push(notebookId);
      return this.update(id, { notebookIds: ids });
    },

    /**
     * Take a deleted notebook off every entry; the entries keep their dates (keepDate above).
     * @param {string} notebookId
     * @returns {void}
     */
    pruneNotebook(notebookId) {
      if (!notebookId) return;
      if (this._shouldDefer('pruneNotebook', notebookId)) return;
      var data = this._load();
      var list = data.list || [];
      var changed = false;
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (!e.notebookIds || !e.notebookIds.length) continue;
        var before = e.notebookIds.length;
        e.notebookIds = e.notebookIds.filter(function(n) { return n !== notebookId; });
        if (e.notebookIds.length !== before) { e.updated = (e.updated || e.created || 0) + 1; changed = true; }
      }
      if (changed) { this._save(); this._bump(); }
    },

    /**
     * Every photo and voice note any entry holds.
     * @returns {string[]}
     */
    collectAllMediaIds() {
      /** @type {string[]} */
      var ids = [];
      var list = (this._load().list || []);
      for (var i = 0; i < list.length; i++) {
        var blocks = list[i].blocks || [];
        for (var j = 0; j < blocks.length; j++) {
          var b = blocks[j];
          if ((b.type === 'image' || b.type === 'audio') && b.mediaId) ids.push(b.mediaId);
        }
      }
      return ids;
    },

    /**
     * The same, from the journal as stored: another tab's saves are not in this tab's memory. Rejects when it cannot
     * read, and the sweep then deletes nothing.
     * @returns {Promise<string[]>}
     */
    mediaIdsOnDisk() {
      if (isStoreWriteFenced()) return Promise.reject(new Error('journal: store fenced (Clear All or import)'));
      return IDBAdapter.get('vot-journal', 'v').then(function(data) {
        /** @type {string[]} */
        var ids = [];
        var list = (data && Array.isArray(data.list)) ? data.list : [];
        for (var i = 0; i < list.length; i++) {
          var blocks = (list[i] && list[i].blocks) || [];
          for (var j = 0; j < blocks.length; j++) {
            var b = blocks[j];
            if (b && (b.type === 'image' || b.type === 'audio') && b.mediaId) ids.push(b.mediaId);
          }
        }
        return ids;
      });
    },

    /**
     * Take the `unlinked` mark off new media once the journal that holds them is on the disk, and only those it really
     * names: sooner, another tab's sweep could take them. Resolves with the ids done; the others keep their mark for a
     * later call. Never rejects.
     * @param {string[]} ids @returns {Promise<string[]>}
     */
    linkMediaWhenSaved(ids) {
      var want = (ids || []).filter(Boolean);
      if (!want.length) return Promise.resolve([]);
      var self = this;
      return self.whenSaved()
        .then(function(ok) { return ok ? IDBAdapter.settle().then(function() { return self.mediaIdsOnDisk(); }) : []; })
        .then(function(onDisk) {
          /** @type {Record<string, boolean>} */ var set = {};
          onDisk.forEach(function(id) { set[id] = true; });
          var linked = want.filter(function(id) { return set[id]; });
          return Promise.all(linked.map(function(id) { return JournalMediaStore.markLinked(id).catch(function() { /* stays marked: safe */ }); }))
            .then(function() { return linked; });
        })
        .catch(function() { return []; });
    },

    /**
     * Run `fn` while no tab can save the journal (cached-store _saveMerged's lock), ten seconds at most. Without
     * navigator.locks it runs unlocked.
     * @template T @param {() => Promise<T>} fn @returns {Promise<T>}
     */
    withSavesHeld(fn) {
      if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
        /** @type {any} */ var out;
        return navigator.locks.request('vot-store:vot-journal', function() {
          out = fn();
          return Promise.race([out, new Promise(function(ok) { setTimeout(ok, 10000); })]);
        }).then(function() { return out; });
      }
      return fn();
    },

    /**
     * Is it in another entry too? An entry put into another shares its media, so the file must stay.
     * @param {string | null | undefined} mediaId
     * @param {string} exceptEntryId
     * @returns {boolean}
     */
    isMediaReferencedElsewhere(mediaId, exceptEntryId) {
      if (!mediaId) return false;
      var list = (this._load().list || []);
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === exceptEntryId) continue;
        var blocks = list[i].blocks || [];
        for (var j = 0; j < blocks.length; j++) {
          var b = blocks[j];
          if ((b.type === 'image' || b.type === 'audio') && b.mediaId === mediaId) return true;
        }
      }
      return false;
    },

    /**
     * Everything goes ("Clear All").
     * @returns {void}
     */
    clear() {
      if (this._shouldDefer('clear')) return;
      this._cache = { list: [] };
      this._save();
      this._bump();
    },

    /**
     * For an import.
     * @param {JournalStoreData | null | undefined} data
     * @returns {void}
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      // data-6: an entry with no id is kept under a new one; a member that is no record is dropped and reported
      var list = keepListMembers((data && typeof data === 'object') ? data.list : null, jrnId, 'vot-journal').list;
      this._cache = /** @type {any} */ ({ list: list });
      this._save();
      this._bump();
    }
  }
);

/* ── Notebook store: parallel to NotebookStore, separate localStorage key. ── */
export var JournalNotebookStore = extendStore(
  CachedStore('vot-journal-notebooks', /** @type {JournalNotebookStoreData} */ ({ list: [] }), { idb: true, crossTabMerge: mergeListStore }),
  {
    /**
     * By sortIndex, then created.
     * @returns {JournalNotebook[]}
     */
    list() {
      var data = this._load();
      return (data.list || []).slice().sort(function(a, b) {
        return (a.sortIndex || 0) - (b.sortIndex || 0) || (a.created || 0) - (b.created || 0);
      });
    },

    /**
     * @param {string} id
     * @returns {JournalNotebook | null}
     */
    get(id) { return (this._load().list || []).find(function(n) { return n.id === id; }) || null; },

    /**
     * Null for a blank name. Two may have the same name.
     * @param {string | null | undefined} name
     * @returns {JournalNotebook | null}
     */
    add(name) {
      var trimmed = (name || '').trim();
      if (!trimmed) return null;
      if (this._shouldDefer('add', name)) return null;
      var data = this._load();
      if (!data.list) data.list = [];
      var id = 'jnb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      var ts = Date.now();
      /** @type {JournalNotebook} */
      var nb = { id: id, name: trimmed, sortIndex: data.list.length, created: ts, updated: ts };
      data.list.push(nb);
      this._save();
      this._bump();
      return nb;
    },

    /**
     * Nothing for a blank name or an unknown id.
     * @param {string} id
     * @param {string | null | undefined} name
     * @returns {void}
     */
    rename(id, name) {
      var trimmed = (name || '').trim();
      if (!trimmed) return;
      if (this._shouldDefer('rename', id, name)) return;
      var data = this._load();
      var nb = (data.list || []).find(function(n) { return n.id === id; });
      if (nb) { nb.name = trimmed; nb.updated = Date.now(); this._save(); this._bump(); }
    },

    /**
     * And off every entry that was in it.
     * @param {string} id
     * @returns {void}
     */
    remove(id) {
      if (this._shouldDefer('remove', id)) return;
      var data = this._load();
      data.list = (data.list || []).filter(function(n) { return n.id !== id; });
      this._save();
      this._bump();
      if (!this._applyingPending) JournalStore.pruneNotebook(id);
    },

    /**
     * For an import.
     * @param {JournalNotebookStoreData | null | undefined} data
     * @returns {void}
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      // data-6: as JournalStore.replaceAll
      var list = keepListMembers((data && typeof data === 'object') ? data.list : null,
        function () { return 'jnb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6); }, 'vot-journal-notebooks').list;
      this._cache = /** @type {any} */ ({ list: list });
      this._save();
      this._bump();
    }
  }
);
