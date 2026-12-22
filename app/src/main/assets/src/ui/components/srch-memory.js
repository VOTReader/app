/* ═══════════════════════════════════════════════════════════════════════
   srch-memory — what the reader opened in one search's results (bundle-d)
   ═══════════════════════════════════════════════════════════════════════
   Back from a result re-mounted the search screen with every collection closed
   and every "more places" list shut, so the reader opened them again and scrolled
   for the card they had left ("flood": Volume Seven opened, a letter read, Back:
   the group closed and 920 px of scroll became 379; search audit 2026-09-27).
   Kept for one search at a time, under SearchScreen's memo of the query and its
   settings: a new search forgets the last one's.

   12-22: each tab has its own, in its record (`searchOpen`), so a reload, a page Chrome dropped and a second tab with a
   search of its own all find the list as it was. With no tab (a test) it is this module's alone.
   ═══════════════════════════════════════════════════════════════════════ */

import { readingHost } from '../../utils/reading-list.js';

/** @typedef {{ tab: string, memo: string, opened: Map<string, any> }} Kept */
/** @type {Kept | null} */
let kept = null;
let saving = false;

/** What the tab on screen has open: this page's, or the tab's own record. @returns {Kept} */
function mine() {
  const host = readingHost();
  const tab = host && host.tab();
  const id = (tab && tab.id) || '';
  if (kept && kept.tab === id) return kept;
  const was = tab && tab.searchOpen;
  const ok = was && typeof was.memo === 'string' && was.opened && typeof was.opened === 'object';
  kept = { tab: id, memo: ok ? was.memo : '', opened: new Map(ok ? Object.entries(was.opened) : []) };
  return kept;
}

/** A list draws many groups at once, and each says what it is: one write for them all. */
function save() {
  if (saving) return;
  saving = true;
  setTimeout(() => {
    saving = false;
    const host = readingHost(), now = kept;
    if (!host || !now || !host.tab() || (host.tab().id || '') !== now.tab) return;
    host.patch({ searchOpen: { memo: now.memo, opened: Object.fromEntries(now.opened) } });
  }, 0);
}

/**
 * What was kept under `key` for the search `memo`; undefined when nothing was.
 * @param {string} memo
 * @param {string} key
 * @returns {any}
 */
export function recall(memo, key) {
  const m = memo ? mine() : null;
  return m && m.memo === memo ? m.opened.get(key) : undefined;
}

/**
 * Keep `value` under `key` for the search `memo`, forgetting any other search's.
 * @param {string} memo
 * @param {string} key
 * @param {any} value
 */
export function remember(memo, key, value) {
  if (!memo) return;
  const m = mine();
  if (m.memo !== memo) { m.memo = memo; m.opened.clear(); }
  if (JSON.stringify(m.opened.get(key)) === JSON.stringify(value)) return;
  m.opened.set(key, value);
  save();
}

/**
 * One result's key: its doc, not its place in the list (the engine's dedup key
 * plus the unit ids), so Book order and a re-run keep it.
 * @param {any} d
 * @returns {string}
 */
export function docKey(d) {
  return [d.kind, d.volumeId, d.letterId, d.ref, d.title, String(d.text || '').slice(0, 60)].join('|');
}
