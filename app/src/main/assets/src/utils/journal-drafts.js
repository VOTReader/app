// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   journal-drafts — the words of journal entries, until they are known to be on the disk
   ═══════════════════════════════════════════════════════════════════════
   localStorage `vot-journal-draft`: { v: 2, drafts: { [entryId]: { title, blocks, mood, of?, was?, ts, n, durable? } } }. The editor
   writes one a quarter second after a key and says when it is on the disk (`durable`); the next start puts the others into
   their entries (JournalEditorScreen.jsx, restoreJournalDrafts). An entry that is deleted takes its draft with it: one whose
   save had failed on a full phone and landed by itself later was in the Journal again at the next start (review of batch 54).
   ═══════════════════════════════════════════════════════════════════════ */

export const JOURNAL_DRAFT_KEY = 'vot-journal-draft';
const KEY = JOURNAL_DRAFT_KEY;

/** @returns {Record<string, any>} by entry */
export function readJournalDrafts() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (o && o.drafts && typeof o.drafts === 'object' && !Array.isArray(o.drafts)) return o.drafts;
    if (o && typeof o.entryId === 'string') return { [o.entryId]: { title: o.title, blocks: o.blocks, mood: o.mood, ts: o.ts } };
  } catch (_e) { /* unreadable: no drafts */ }
  return {};
}

/** Throws when there is no room. @param {Record<string, any>} drafts */
export function storeJournalDrafts(drafts) {
  if (!Object.keys(drafts).length) { localStorage.removeItem(KEY); return; }
  localStorage.setItem(KEY, JSON.stringify({ v: 2, drafts }));
}

/** What was written down after `t`. While a restore or its Undo runs, another tab saves nothing (other-tabs.js): an entry
 *  written there, and closed, stands here alone. @param {number} t */
export function journalDraftsSince(t) {
  return Object.fromEntries(Object.entries(readJournalDrafts()).filter(([, d]) => !!d && d.ts > t));
}

/** @param {string} id the entry's */
export function clearJournalDraft(id) {
  try {
    const drafts = readJournalDrafts();
    if (!drafts[id]) return;
    delete drafts[id];
    storeJournalDrafts(drafts);
  } catch (_e) { /* unavailable */ }
}
