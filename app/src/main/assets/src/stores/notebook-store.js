/* ══════════════════════════════════════════════════════════════════════
   NotebookStore — named buckets for grouping notes
   ══════════════════════════════════════════════════════════════════════
   Bundled into bundle-b via _entry-b.js.
   Depends on: CachedStore (loaded first), NoteStore (used at CALL
   time only — remove() cascades via NoteStore.pruneNotebook).
   ═══════════════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';
import { mergeListStore } from './store-merge.js';
import { NoteStore } from './note-store.js';
import { keepListMembers } from './list-members.js';

/**
 * A notebook record. Notebooks have no color (the color belongs to the
 * member notes); they're a pure tag-bucket. `sortIndex` controls display
 * order in the Notes hub.
 *
 * @typedef {{
 *   id: string,
 *   name: string,
 *   sortIndex: number,
 *   created: number,
 *   updated: number,
 *   color?: string
 * }} Notebook
 */
/* [11] `color` is an optional HL_COLORS name (color tag); absent = the
   default gold treatment everywhere it renders. */

/**
 * On-disk shape: { list: Notebook[] } (wrapped so future fields can be
 * added at the top level without migration).
 *
 * @typedef {{ list: Notebook[] }} NotebookStoreData
 */

/* NotebookStore — named buckets for grouping notes. Notebooks have
   no color (kept simple by user direction); the color belongs to the
   note. A note can live in 0, 1, or many notebooks (multi-membership
   via NoteStore.notebookIds[]). */
export const NotebookStore = extendStore(
  CachedStore('vot-notebooks', /** @type {NotebookStoreData} */ ({ list: [] }), { idb: true, crossTabMerge: mergeListStore }),
  {
    /**
     * All notebooks sorted by sortIndex, then created. Returns a copy
     * (callers can mutate without affecting the cache).
     * @returns {Notebook[]}
     */
    list() {
      const data = this._load();
      return (data.list || []).slice().sort((a, b) => (a.sortIndex || 0) - (b.sortIndex || 0) || (a.created || 0) - (b.created || 0));
    },

    /**
     * Look up a notebook by id.
     * @param {string} id
     * @returns {Notebook | null}
     */
    get(id) { return (this._load().list || []).find(n => n.id === id) || null; },

    /**
     * The notebook that has a name already, in capitals or not. `but` is the one being renamed.
     * @param {string} name @param {string} [but] its id
     * @returns {Notebook | null}
     */
    named(name, but) {
      const as = (/** @type {string} */ s) => (s || '').trim().toLowerCase();
      return (this._load().list || []).find(n => n.id !== but && as(n.name) === as(name)) || null;
    },

    /**
     * Create (or return existing dup) a notebook by name. Case-insensitive
     * dedup means tapping "Create" twice on "Devotional" returns the same
     * notebook both times. Returns null when name is blank.
     * @param {string | null | undefined} name
     * @returns {Notebook | null}
     */
    add(name) {
      const trimmed = (name || '').trim();
      if (!trimmed) return null;
      if (this._shouldDefer('add', name)) return null;
      const data = this._load();
      if (!data.list) data.list = [];
      // Dedup by case-insensitive name — return the existing notebook so
      // tapping "Create" twice (or re-creating "Devotional") never spawns
      // indistinguishable duplicate cards/tags.
      const existing = this.named(trimmed);
      if (existing) return existing;
      const id = 'nb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      const ts = Date.now();
      /** @type {Notebook} */
      const nb = { id, name: trimmed, sortIndex: data.list.length, created: ts, updated: ts };
      data.list.push(nb);
      this._save();
      this._bump();
      return nb;
    },

    /**
     * Rename a notebook in place. No-op when name is blank or id is unknown.
     * ds5 s11.3: refuses (false) a name another notebook already has,
     * case-insensitively, the duplicate add() was written to prevent.
     * @param {string} id
     * @param {string | null | undefined} name
     * @returns {boolean} false when nothing was renamed
     */
    rename(id, name) {
      const trimmed = (name || '').trim();
      if (!trimmed) return false;
      // Judged on what the reader sees (the pending overlay while loading) BEFORE a
      // deferral, so a queued duplicate is refused here, not dropped later (refuter r1).
      if (this.named(trimmed, id)) return false;
      if (this._shouldDefer('rename', id, name)) return true;
      const nb = this.get(id);
      if (!nb) return false;
      nb.name = trimmed; nb.updated = Date.now(); this._save(); this._bump();
      return true;
    },

    /**
     * [11] Set (or clear) a notebook's color tag. `color` is an HL_COLORS
     * name; null/'' clears it. Migration-safe: records without a `color`
     * field render as the default gold everywhere.
     * @param {string} id
     * @param {string | null} color
     * @returns {void}
     */
    setColor(id, color) {
      if (this._shouldDefer('setColor', id, color)) return;
      const data = this._load();
      const nb = (data.list || []).find(n => n.id === id);
      if (!nb) return;
      if (color) nb.color = color; else delete nb.color;
      nb.updated = Date.now();
      this._save();
      this._bump();
    },

    /**
     * Delete a notebook AND strip its id from every note that referenced
     * it (cascading via NoteStore.pruneNotebook). Notes themselves are
     * preserved — they just lose this notebook tag.
     * @param {string} id
     * @returns {void}
     */
    remove(id) {
      if (this._shouldDefer('remove', id)) return;
      const data = this._load();
      data.list = (data.list || []).filter(n => n.id !== id);
      this._save();
      this._bump();
      // Cascade: strip the deleted notebook from every note that referenced it
      if (!this._applyingPending) NoteStore.pruneNotebook(id);
    },

    /**
     * Replace the entire notebook list (W2.6 import path). Coerces to
     * the wrapped `{ list: [] }` shape; non-object input → empty.
     * @param {NotebookStoreData | null | undefined} data
     * @returns {void}
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      // data-6: a notebook with no id is kept under a new one; a member that is no record is dropped and reported
      const list = keepListMembers((data && typeof data === 'object') ? data.list : null,
        () => 'nb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), 'vot-notebooks').list;
      this._cache = /** @type {any} */ ({ list: list });
      this._save();
      this._bump();
    }
  }
);
