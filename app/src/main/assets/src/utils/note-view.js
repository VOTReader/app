/* ═══════════════════════════════════════════════════════════════════════
   note-view: what a footnote says, read from its data
   ═══════════════════════════════════════════════════════════════════════
   The note card (NoteCard.jsx) and the list at a page's end
   (FootnoteListSection.jsx) name a note the same way:

     a verse     its reference, and the edition the words are in
                 ("John 7:37-39 (GNT)" is John 7:37-39, GNT; "John 16:13-15
                 (corrected version)" is John 16:13-15, NKJV (corrected version));
     a letter    the letter's title, and the volume it is in;
     words       nothing: the note's own text says it.

   And a note whose link names a passage of a letter (the site's text
   fragment, #:~:text=start,end, or the link's own excerpt) shows that
   passage: passageOf finds it in the letter's blocks and takes whole
   sentences, exactly as they stand there. Pure: no DOM, no globals.
   ═══════════════════════════════════════════════════════════════════════ */

import { parseFootnoteNote } from './footnote-note.js';
import { segmentsLaidText } from './segment-dom-text.js';

/** An edition tag at a reference's end: "(CJB)", "(HNV & CEB)". Anything else in brackets is part of the reference. */
const EDITION_TAG = /\s*\(([A-Z][A-Z0-9]{1,5}(?:-R)?(?: & [A-Z][A-Z0-9]{1,5})*)\)$/;
/** The NKJV's words with one of them put right, as the website names it. */
const CORRECTED = '(corrected version)';
/** Matthew in the words of the study itself: its notes quote their own book, not the NKJV (ChapterView, data/matthew-nkjv.js). */
export const STUDY_TEXT = '(The Scriptures of Truth)';

/**
 * A reference as a heading: its name, and the edition its words are from. The corpora bake NKJV verses, so a
 * reference with no tag is that; one with some other bracket ("Matthew 1:23 ("God with us")") claims no edition.
 * @param {string} ref
 * @returns {{ name: string, edition: string }}
 */
export function refHeading(ref) {
  const r = String(ref || '').trim();
  const m = EDITION_TAG.exec(r);
  if (m) return { name: r.slice(0, m.index).trim(), edition: m[1] };
  if (r.endsWith(CORRECTED)) return { name: r.slice(0, -CORRECTED.length).trim(), edition: 'NKJV ' + CORRECTED };
  if (r.endsWith(STUDY_TEXT)) return { name: r.slice(0, -STUDY_TEXT.length).trim(), edition: STUDY_TEXT.slice(1, -1) };
  return { name: r, edition: /\)$/.test(r) ? '' : 'NKJV' };
}

/**
 * The passages of a verse text. A cite of several is stored "Book X:Y — words | Book X:Y — words"; one passage
 * comes back alone, under the cite itself. Where every passage is in one book some are stored without its name
 * ("31:17 — words | 115:17 — words"): it is read from the cite. A verse range in a name takes the plain hyphen.
 * @param {string} text
 * @param {string} cite
 * @returns {{ label: string, text: string }[]}
 */
export function versePassages(text, cite) {
  const parts = String(text || '').split(' | ');
  if (parts.length < 2) return [{ label: cite, text: String(text || '') }];
  const book = (/^(.*?)\d+:\d/.exec(String(cite || '')) || ['', ''])[1];
  return parts.map((p) => {
    const at = p.indexOf(' — ');
    if (at < 0) return { label: '', text: p };
    const label = p.slice(0, at).trim().replace(/–/g, '-');
    return { label: /^\d+:/.test(label) ? book + label : label, text: p.slice(at + 3) };
  });
}

/**
 * The passages of a cite: as the dictionary keeps them (versePassages), or, where the words are the app's own Bible's, each passage by
 * itself. The Bible gives a cite of several ("Ezekiel 18:4, Ezekiel 18:20", "Mark 14:12-16; 22-26") as one run of words, in which nothing
 * says where the next begins and the verses of a range are not numbered.
 * @param {string} text what the lookup says of the whole cite
 * @param {string} cite
 * @param {{ ref: string }[]} parts splitCompoundRef(cite)
 * @param {(ref: string) => string | null} lookup
 * @returns {{ label: string, text: string }[]}
 */
export function passagesOf(text, cite, parts, lookup) {
  const kept = versePassages(text, cite);
  if (kept.length > 1 || parts.length < 2) return kept;
  const each = parts.map((p) => ({ label: p.ref, text: lookup(p.ref) || '' }));
  return each.map((p) => p.text).join(' ') === text ? each : kept;
}

/**
 * The Bible reference a note is, when it is nothing else ("Revelation 17", "Also See: John 9:6-7"), or ''.
 * @param {string | null | undefined} text
 */
export function loneReference(text) {
  const t = String(text || '').trim().replace(/^(?:see also|also see|also read|see)\s*:?\s*/i, '');
  if (!t) return '';
  const { body, notes } = parseFootnoteNote(t);
  return !notes.length && body.length === 1 && body[0].t === 'ref' ? body[0].ref : '';
}

/** A note that only points somewhere ("See: …", "Also read: …"). @param {string | null | undefined} text */
export function isPointer(text) {
  return /^\s*(?:see also|also see|also read|see)\b/i.test(String(text || ''));
}

/**
 * The words a web link points at (#:~:text=[prefix-,]start[,end][,-suffix]), or null.
 * @param {string | null | undefined} url
 * @returns {{ start: string, end: string } | null}
 */
export function textFragment(url) {
  const src = String(url || '');
  const at = src.indexOf(':~:text=');
  if (at < 0) return null;
  const parts = src.slice(at + 8).split('&')[0].split(',').filter((p, i, all) => !(i === 0 && all.length > 1 && /-$/.test(p)) && !/^-/.test(p));
  /** @param {string} s */
  const words = (s) => { try { return decodeURIComponent(s); } catch (_e) { return s; } };
  const start = words(parts[0] || '').trim();
  return start ? { start, end: words(parts[1] || '').trim() } : null;
}

/** Letters and digits only, a space between words, each kept with its place in `text`: quotes and dashes differ between
 *  the site and the app. @param {string} text @param {boolean} [cased] */
function plain(text, cased = false) {
  let s = ' ';
  const at = [0];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (/[\p{L}\p{N}]/u.test(c)) { for (const l of cased ? c : c.toLowerCase()) { s += l; at.push(i); } }
    else if (!/['’‘]/.test(c) && s[s.length - 1] !== ' ') { s += ' '; at.push(i); }
  }
  return { s, at, cased };
}

/** Where `words` stand in a flattened text, from a word's start, as places in the original, or null.
 *  @param {{ s: string, at: number[], cased: boolean }} flat @param {string} words @param {number} [from] */
function find(flat, words, from = 0) {
  const w = plain(words, flat.cased).s.trim();
  const i = w ? flat.s.indexOf(' ' + w, from) + 1 : 0;
  if (!i) return null;
  return { from: flat.at[i], to: flat.at[i + w.length - 1] + 1, next: i + w.length };
}

/** Sentence starts back from `i`, and its end on from `i`, closing quotes and brackets with it.
 *  @param {string} t @param {number} i */
function sentenceStart(t, i) {
  let start = 0;
  for (const m of t.slice(0, i).matchAll(/[.!?…]["”’)\]]*\s+/g)) start = m.index + m[0].length;
  const line = t.lastIndexOf('\n', i - 1);
  return line > start && !t.slice(start, line).trim() ? line + 1 : start;
}
/** @param {string} t @param {number} i */
function sentenceEnd(t, i) {
  const m = /[.!?…]+["”’)\]]*(?=\s|$)/.exec(t.slice(Math.max(0, i - 1)));
  return m ? Math.max(0, i - 1) + m.index + m[0].length : t.length;
}

/** A block's words as they are laid out: a poem and a paragraph keep their lines. @param {any} b */
function blockText(b) {
  if (!b) return '';
  if (b.segments) return segmentsLaidText(b.segments);
  if (b.lines) return b.lines.map((/** @type {any} */ ln) => (Array.isArray(ln) ? segmentsLaidText(ln) : '')).join('\n');
  return b.type === 'closing' && typeof b.text === 'string' ? b.text : '';
}

/** A passage longer than this many blocks is a reading, not a quotation: the letter itself is one tap away. */
const MAX_BLOCKS = 4;

/**
 * The passage of a letter that a note's link names, in whole sentences, a paragraph an entry (a `tight` one is the
 * next line of the paragraph before it); [] when the letter does not hold the words.
 * @param {any[] | null | undefined} blocks
 * @param {{ start?: string, end?: string, excerpt?: string }} want
 * @returns {string[]}
 */
export function passageOf(blocks, { start = '', end = '', excerpt = '' }) {
  const list = Array.isArray(blocks) ? blocks : [];
  const texts = list.map(blockText), tight = list.map((b) => !!(b && b.tight));
  const words = start.split(/\s+/);
  const tries = [[start, end], [excerpt, '']];
  // the link's words may run over a paragraph's end, where no one block holds them all: its first few and its last few
  if (!end && words.length > 14) tries.push([words.slice(0, 7).join(' '), words.slice(-7).join(' ')]);
  for (const cased of [true, false]) {
    const flats = texts.map((t) => plain(t, cased));
    for (const [first, last] of tries) {
      const hit = first ? passageAt(texts, tight, flats, first, last) : null;
      if (hit) return hit;
    }
  }
  return [];
}

/** @param {string[]} texts @param {boolean[]} tight @param {ReturnType<typeof plain>[]} flats @param {string} first @param {string} last
 *  @returns {string[] | null} */
function passageAt(texts, tight, flats, first, last) {
  for (let b = 0; b < texts.length; b++) {
    const hit = find(flats[b], first);
    if (!hit) continue;
    const from = sentenceStart(texts[b], hit.from);
    for (let e = b; last && e < texts.length && e < b + MAX_BLOCKS; e++) {
      const close = find(flats[e], last, e === b ? Math.max(0, hit.next - 1) : 0);
      if (!close) continue;
      const to = sentenceEnd(texts[e], close.to);
      if (e === b) return [texts[b].slice(from, to).trim()];
      /** @type {string[]} */
      const out = [];
      [texts[b].slice(from), ...texts.slice(b + 1, e), texts[e].slice(0, to)].forEach((t, i) => {
        if (!t.trim()) return;
        if (tight[b + i] && out.length) out[out.length - 1] += '\n' + t.trim(); else out.push(t.trim());
      });
      return out;
    }
    return [texts[b].slice(from, sentenceEnd(texts[b], hit.to)).trim()];
  }
  return null;
}
