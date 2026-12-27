/* ═══════════════════════════════════════════════════════════════════════
   excerpt-choice — the sentence of a letter chosen for a reader, before he
   touches it, and the places Find goes to. Cluster D (bundle-d), imported by
   ui/sheets/LetterExcerptPickerScreen.jsx. Pure.
   ═══════════════════════════════════════════════════════════════════════

   Two ways to say where words stand in a paragraph meet here. Search and Find speak of the words a reader reads: no
   footnote numbers, a line break a space. A link is stored by the letters of the paragraph's own textContent, footnote
   numbers counted, the lines of a poem side by side (utils/excerpt-pieces.js). `readPlaces` holds both. */

import { excerptLanding, termsIn } from './excerpt-landing.js';
import { foldLower } from './fold-accents.js';

/** @typedef {{ text: string, flat: string, to: number[] }} ReadPlaces  `flat`: the text in one line; `to[i]`: where the letter text[i] stands in the textContent */
/** @typedef {{ i: number, from: number, to: number }} Place  words of the letter's block i, in its read text */

/**
 * A paragraph as it is read, a run of white space one space; a blank line in it, "\n".
 * @param {Array<{text: string, fn?: boolean, seam?: boolean}>} pieces
 * @returns {ReadPlaces}
 */
export function readPlaces(pieces) {
  let text = '', at = 0, lines = 0;
  /** @type {number[]} */
  const to = [];
  const put = (/** @type {string} */ c, /** @type {number} */ i) => {
    if (/\s/.test(c)) {
      if (c === '\n') lines++;
      if (text && !/\s$/.test(text)) { text += ' '; to.push(i); }
      if (text && lines === 2) text = text.slice(0, -1) + '\n';
    } else {
      lines = 0;
      text += c;
      to.push(i);
    }
  };
  for (const p of pieces) {
    if (p.seam) put('\n', at);
    else if (!p.fn) for (let i = 0; i < p.text.length; i++) put(p.text[i], at + i);
    at += p.text.length;
  }
  return { text, flat: text.replace(/\n/g, ' '), to };
}

/* A sentence ends at its stop, with the quotation mark or bracket that closes there, unless it goes on in a small letter
   ("I AM... and shall be"), and at a blank line. The reference of a verse stands against the stop, "to be.(John 1:3)",
   and is no part of the sentence. */
const END = /\n|[.!?…]+["”’)\]]*(\([^()]*\d:\d[^()]*\))?(?=\s|$)(?!\s+\p{Ll})/gu;

/**
 * The sentences of a text as it is read.
 * @param {string} text
 * @returns {Array<[number, number]>}
 */
export function sentencesOf(text) {
  /** @type {Array<[number, number]>} */
  const out = [];
  let from = 0;
  const add = (/** @type {number} */ to) => {
    while (from < to && /\s/.test(text[from])) from++;
    while (from < to && /\s/.test(text[to - 1])) to--;
    if (from < to) out.push([from, to]);
  };
  for (const m of text.matchAll(END)) {
    const end = m.index + m[0].length;
    add(end - (m[1] || '').length);
    from = end;
  }
  add(text.length);
  return out;
}

/**
 * The sentence meant by a stretch of the text: of those it touches, the one that says most of the words looked for, the
 * first of equals.
 * @param {string} text @param {number} from @param {number} to @param {string[]} terms
 * @returns {[number, number] | null}
 */
export function sentenceMeant(text, from, to, terms) {
  let best = null, most = -1;
  for (const s of sentencesOf(text)) {
    if (s[1] <= from || s[0] >= to) continue;
    const n = termsIn(text.slice(s[0], s[1]), terms);
    if (n > most) { best = s; most = n; }
  }
  return best;
}

/** Every place in a letter that says a text as it is typed. @param {ReadPlaces[]} reads @param {string} typed @returns {Place[]} */
export function placesOf(reads, typed) {
  const q = foldLower(typed.trim()).replace(/\s+/g, ' ');
  /** @type {Place[]} */
  const out = [];
  if (q.length < 2) return out;
  reads.forEach((r, i) => {
    const text = foldLower(r.flat);
    for (let at = text.indexOf(q); at >= 0; at = text.indexOf(q, at + q.length)) out.push({ i, from: at, to: at + q.length });
  });
  return out;
}

/** The place in a letter a search came to, or null. @param {ReadPlaces[]} reads @param {{ text: string, terms: string[] } | null | undefined} place @returns {Place | null} */
export function landingOf(reads, place) {
  if (!place) return null;
  const text = place.text.replace(/\s+/g, ' ').trim();
  const { index: i, off } = excerptLanding(text, reads.map((r) => r.flat), place.terms);
  return i < 0 ? null : { i, from: off, to: Math.min(off + text.length, reads[i].flat.length) };
}
