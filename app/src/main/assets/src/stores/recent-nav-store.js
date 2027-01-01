/* ══════════════════════════════════════════════════════════════════════
   RecentNavStore — LinkPicker history
   ══════════════════════════════════════════════════════════════════════
   Bundled into bundle-b via _entry-b.js.
   Depends on: CachedStore (loaded before this).
   ═══════════════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';
import { mergeRecentNavStore, recentNavSig } from './store-merge.js';

/**
 * A nav-item record persisted in the recent-nav cache. Shape mirrors
 * NavItem from utils/nav-index.js but is wider to accept all the kinds
 * the LinkPicker can record. `ts` is set on add().
 *
 * @typedef {{
 *   kind: string,
 *   bookId?: string,
 *   chapter?: number,
 *   letterId?: string,
 *   entryId?: string,
 *   ts?: number,
 *   [k: string]: any
 * }} NavItemRecord
 */

/* ── Recent navigations (LinkPicker history) ──
   Persists up to 30 entries; surfaces the last 20 to the UI. Dedups on
   the (kind, bookId, chapter, letterId, entryId) tuple so re-opening the
   same destination doesn't push older items off the list.

   W2.3 Tier 1 migration: opted into IDB backing via `{ idb: true }`.
   On first hydration, the legacy LS key `vot-recent-nav` is read as
   fallback and seeded into IDB transparently — no data loss across
   the migration boundary. `add()` gates with `_shouldDefer` so writes
   during the hydration window queue + rebase per the W2.2 state
   machine. */
export const RecentNavStore = extendStore(
  // lw-data-8: two windows each rewrote the whole list from their own copy and dropped each other's recents.
  CachedStore('vot-recent-nav', /** @type {NavItemRecord[]} */ ([]), { idb: true, crossTabMerge: mergeRecentNavStore }),
  {
    /**
     * Top-20 of the recent list (newest first). Reads are synchronous
     * via `_load()` — during pending/degraded states the W2.2 overlay
     * returns the queue-applied snapshot, so the user always sees
     * their most recent writes.
     * @returns {NavItemRecord[]}
     */
    list() { return this._load().filter(Boolean).slice(0, 20); },   // a damaged backup may have brought a null: the link picker stood on it

    /**
     * Insert a nav item at the top of the list. No-op when item is null
     * or has no `kind`. Dedups against the (kind/bookId/chapter/letterId/
     * entryId) tuple and trims the list to 30 entries.
     *
     * During W2.2 pending/degraded states, `_shouldDefer` queues the
     * op and applies it to the overlay so the UI reflects the user's
     * action immediately; on rebase the op replays against the
     * IDB-loaded base.
     *
     * @param {NavItemRecord | null | undefined} item
     * @returns {void}
     */
    add(item) {
      if (!item || !item.kind) return;
      if (this._shouldDefer('add', item)) return;
      let data = this._load();
      const sig = recentNavSig(item);
      data = data.filter((x) => x && recentNavSig(x) !== sig);
      data.unshift({ ...item, ts: Date.now() });
      data = data.slice(0, 30);
      this._cache = data;
      this._save();
      this._bump();
    },

    /**
     * Replace the entire recent-nav list (W2.6 import path). Trims
     * to the 30-entry cap that add() enforces.
     * @param {NavItemRecord[] | null | undefined} data
     * @returns {void}
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      this._cache = Array.isArray(data) ? data.slice(0, 30) : [];
      this._save();
      this._bump();
    }
  }
);
