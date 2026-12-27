/* ═══════════════════════════════════════════════════════════════════════
   search-yours — the reader's own words that match a search (feat-audit 5, hub ruling 11-28)
   ═══════════════════════════════════════════════════════════════════════
   Search ("Search everything") found none of what the reader made: each list in Library had its own field. The
   Yours card, first under All, surfaces what is already kept on this device: bookmarks by their names and by the
   words beneath them (a thought, or a name an older version may have given), notes by their own words, journal
   entries by what was typed into them. Highlights stay out (their words are the text's, which Search already
   finds), and so do links (no words of the reader's own) and the letter text inside a journal excerpt. Matched
   here from the stores, the way each list's own field matches (the whole query, accents and case folded, spaces
   collapsed): nothing is indexed, stored or sent. Pure; the stores are handed in.
   ═══════════════════════════════════════════════════════════════════════ */

import { foldLower } from '../../utils/fold-accents.js';
import { typedWords } from '../../utils/list-find.js';
import { psalmName } from '../../utils/chapter-name.js';
import { _bookmarkSourceLabel, _bookmarkSourcePlace, _bookmarkSourceNumber, _bookmarkSourceEndpoint, bookmarkEndpoint, studyTag } from '../../utils/bookmark-source.js';

/** Rows the card shows before "Show all N". */
export const YOURS_SHOWN = 2;
/** About how many characters a row's line carries. */
const LINE_CHARS = 90;
/** Journal blocks whose words are the text's, not the reader's. */
const TEXT_BLOCKS = { 'journal-excerpt': 1, 'verse-block': 1, 'letter-card': 1, 'chapter-card': 1, 'bookmark-card': 1, 'note-card': 1, 'journal-card': 1, 'notebook-card': 1 };

/** @param {any} s @returns {string} */
const fold = (s) => foldLower(String(s == null ? '' : s)).replace(/\s+/g, ' ').trim();
/** A journal block's typed words without their marks ({{ref:..}}, [[..]], **bold**, _italic_). @param {any} s */
const plain = (s) => String(s || '').replace(/\{\{ref:([^}]+)\}\}/g, '$1').replace(/\[\[[a-z]+:[^\]]+\]\]/g, '')
  .replace(/\*\*(.+?)\*\*/g, '$1').replace(/_(.+?)_/g, '$1');

/**
 * The line of `text` that holds the query, about LINE_CHARS long: from the line's start when the hit is near it,
 * else from a few words before the hit ("…"), cut at a word with "…" when longer. '' when the text lacks it.
 * @param {string} text @param {string} q folded query @returns {string}
 */
export function matchedLine(text, q) {
  const lines = String(text || '').split(/\n+/);
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    const at = fold(line).indexOf(q);
    if (at < 0) continue;
    let from = 0;
    if (at > LINE_CHARS / 2) { from = line.lastIndexOf(' ', at - 20); from = from < 0 ? 0 : from + 1; }
    let out = line.slice(from);
    let cut = false;
    if (out.length > LINE_CHARS) { const sp = out.lastIndexOf(' ', LINE_CHARS); out = out.slice(0, sp > LINE_CHARS / 2 ? sp : LINE_CHARS); cut = true; }
    return (from > 0 ? '…' : '') + out + (cut ? '…' : '');
  }
  return '';
}

/** Where a key is: a verse by its reference, a letter as the Bookmarks list says it ("Volume Two · Letter 29"). @param {string} key */
export function placeOf(key) {
  if (!key) return '';
  if (/^(?:bible|study):/.test(key)) return _bookmarkSourceLabel(key) + studyTag(key);
  const p = [_bookmarkSourcePlace(key), _bookmarkSourceNumber(key)].filter(Boolean).join(' · ');
  return p || _bookmarkSourceLabel(key) || '';
}

/** A record's place with its marked words, so a long entry opens at them. @param {any} endpoint @param {string | undefined} text */
const at = (endpoint, text) => (endpoint && text ? Object.assign({}, endpoint, { text }) : endpoint);

/**
 * @typedef {{ kind: 'bookmark' | 'note' | 'journal', id: string, title: string, where: string, ts: number,
 *   endpoint?: any, entryId?: string }} YoursRow
 */

/**
 * The reader's own records that hold the query, newest first.
 * @param {string} query
 * @param {{ bookmarks?: any[], notes?: any[], journal?: any[], entryTitle?: (e: any) => string }} kept
 * @returns {YoursRow[]}
 */
export function findYours(query, kept) {
  const q = fold(query).replace(/^["“”]+|["“”]+$/g, '');
  if (q.length < 2 || !kept) return [];
  /** @type {YoursRow[]} */
  const rows = [];
  const has = (/** @type {string} */ s) => typedWords(s || '').includes(typedWords(q));
  for (const b of kept.bookmarks || []) {
    if (!b || !b.hlKey) continue;
    const label = has(b.label) ? psalmName(b.label).trim() : matchedLine(b.thought, q) || matchedLine((b.places || []).map((/** @type {any} */ p) => p.said).join('\n'), q);
    if (!label) continue;
    const src = (_bookmarkSourceLabel(b.hlKey) || '') + studyTag(b.hlKey);
    const place = placeOf(b.hlKey);
    const where = [src && fold(src) !== fold(label) ? src : '', place === src ? '' : place].filter(Boolean).join(' · ');
    rows.push({ kind: 'bookmark', id: b.id, title: label, where: 'Bookmark' + (where ? ' · ' + where : ''), ts: b.updated || b.created || 0, endpoint: bookmarkEndpoint(b, (b.places || []).find((/** @type {any} */ p) => has(p.said))) });
  }
  for (const n of kept.notes || []) {
    if (!n || !n.body) continue;
    const line = matchedLine(n.body, q);
    if (!line) continue;
    const key = (n.keys && n.keys[0]) || '';
    rows.push({ kind: 'note', id: n.groupId, title: line, where: 'Note' + (key ? ' · ' + placeOf(key) : ''), ts: n.updated || n.created || 0, endpoint: key ? at(_bookmarkSourceEndpoint(key), n.fullText) : null });
  }
  for (const e of kept.journal || []) {
    if (!e) continue;
    const name = (kept.entryTitle ? kept.entryTitle(e) : e.title) || 'Untitled entry';
    const typed = [];
    for (const b of e.blocks || []) {
      if (!b || TEXT_BLOCKS[b.type]) continue;
      if (typeof b.text === 'string') typed.push(plain(b.text));
      if (typeof b.caption === 'string') typed.push(plain(b.caption));
    }
    if (e.tags && e.tags.length) typed.push(e.tags.join(' '));
    const line = matchedLine(typed.join('\n'), q);
    const inTitle = fold(e.title).indexOf(q) >= 0;
    if (!line && !inTitle) continue;
    rows.push({ kind: 'journal', id: e.id, title: line || String(e.title).trim(), where: 'Journal' + (line ? ' · ' + name : ''), ts: e.updated || e.created || 0, entryId: e.id });
  }
  return rows.sort((a, b) => b.ts - a.ts);
}
