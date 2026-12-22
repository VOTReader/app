// @ts-nocheck -- classic-script chrome globals are stubbed per test, as in WtlbEntryView.peek.test.jsx
/* format-b-dom-text — the projection that lets WTLB paint clauses.
 *
 * Format B read-along painted whole paragraphs because nothing could say where
 * a corpus offset lands in the DOM: the renderer strips emphasis markers, drops
 * every soft line break, and rewrites each scripture reference into a footnote
 * number or a parenthesised cite depending on the route. This module replays
 * those rules — and, exactly like segment-dom-text.test.js, the contract is
 * asserted against a REAL render rather than a second copy of the rules.
 *
 * The corpus sweep at the bottom is the one that decides whether this ships.
 * 365 entries would go out on this projection in a single batch; a rule that is
 * right on hand-picked cases and wrong on a paragraph nobody thought of would
 * paint 365 items of confidently wrong highlight. So it runs every Format B
 * paragraph in the corpus through a live render, in BOTH footnote modes, and
 * demands exact equality. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as ReactDOM from 'react-dom';
import { render, cleanup } from '@testing-library/react';
import { readFileSync } from 'fs';
import { runInNewContext } from 'vm';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

import { formatBDomText, formatBOffsetMap, formatBDomPieces, formatBRefScan } from './format-b-dom-text.js';
import { formatBFragments } from '../../../../../../tools/audio-fragments-lib.mjs';
import { WtlbEntryView } from '../ui/screens/WtlbEntryView.jsx';
import { wtlbHlKey } from './hl-keys.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_KEY() { return /** @type {any} */ (globalThis).COL_BY_KEY; } }; });

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = resolve(HERE, '..', 'data');

afterEach(cleanup);

/** The pre-scan WtlbEntryView does before rendering: which refs get numbers. */
function refAnalysis(paragraphs, footnotesMode) {
  const perParagraph = [];
  const refNumMap = {};
  let num = 0;
  paragraphs.forEach((p) => {
    const arr = [];
    const re = /\{\{ref:([^}]+)\}\}/g;
    let m;
    while ((m = re.exec(p.text)) !== null) {
      const ref = m[1].trim();
      const after = p.text.slice(m.index + m[0].length);
      const stripped = after.replace(/\{\{(?:ref|nav):[^}]+\}\}/g, '');
      const trailing = !/\w/.test(stripped) && !/\{\{(?:ref|nav):/.test(after);
      let n = null;
      if (footnotesMode && !trailing) {
        if (!(ref in refNumMap)) { num++; refNumMap[ref] = num; }
        n = refNumMap[ref];
      }
      arr.push({ ref, trailing, num: n });
    }
    perParagraph.push(arr);
  });
  return perParagraph;
}

/* WtlbEntryView reads its chrome as classic-script globals (ui/_entry-d.js
   publishes them), so the harness installs them the way WtlbEntryView.peek's
   does -- except ScreenLayout renders its CHILDREN here, because the paragraph
   markup is the entire point. */
beforeEach(() => {
  globalThis.ReactDOM = ReactDOM;
  globalThis.ScreenLayout = ({ children }) => React.createElement('div', null, children);
  globalThis.StickyChapterNav = () => null;
  globalThis.HomeBtn = () => null;
  globalThis.NavButtons = () => null;
  globalThis.LibraryNav = () => null;
  globalThis.useMarkAsRead = () => {};
  globalThis.useModalRegistry = () => {};
  globalThis.WTLB_PART_LABELS = {};
  globalThis.WTLB_SCRIPTURES = {};
  globalThis.COL_BY_KEY = new Map();
  globalThis.colPreface = () => null;
  globalThis.wtlbHlKey = wtlbHlKey;
  globalThis.lookupVersesFromBooks = () => null;
  globalThis.StaticSubtree = ({ children }) => React.createElement(React.Fragment, null, children);
  globalThis.AudioPlayer = { hasAudio: () => false, prewarm() {}, subscribe: () => () => {}, getVersion: () => 0, getState: () => ({ queue: [], qi: 0, status: 'idle', time: 0 }) };
  window.navHandoff = { peek: () => null, clear: () => {} };
});

/** Render a real entry and hand back each paragraph's live textContent. */
function renderedParagraphs(entry, footnotesMode) {
  const { container } = render(
    React.createElement(WtlbEntryView, {
      entry,
      volKey: 'wtlb1',
      footnotesMode,
      onInAppLink() {},
      onNavToChapter() {},
      onBack() {},
      onIndex() {},
      onSearch() {},
      onSettings() {},
      onHistory() {},
      onThemeChange() {},
      theme: 'dark',
    }),
  );
  return [...container.querySelectorAll('p[data-hl-key]')].map((el) => el.textContent);
}

describe('formatBDomText — the renderer\'s four rules', () => {
  it('drops a soft line break, which is the corpus-wide dominant shift', () => {
    expect(formatBDomText('Two lines\nin one paragraph')).toBe('Two linesin one paragraph');
  });

  it('strips emphasis markers', () => {
    expect(formatBDomText('a **bold** and _quiet_ word')).toBe('a bold and quiet word');
  });

  it('renders a numbered footnote reference as its number', () => {
    const refs = [{ ref: 'Matthew 4:4', trailing: false, num: 7 }];
    expect(formatBDomText('It is written {{ref:Matthew 4:4}} plainly.', { refs, footnotesMode: true }))
      .toBe('It is written 7 plainly.');
  });

  it('renders the same reference as a cite when footnotes are off', () => {
    const refs = [{ ref: 'Matthew 4:4', trailing: false, num: 7 }];
    expect(formatBDomText('It is written {{ref:Matthew 4:4}} plainly.', { refs, footnotesMode: false }))
      .toBe('It is written (Matthew 4:4) plainly.');
  });

  it('renders a trailing reference as a cite even in footnotes mode', () => {
    const refs = [{ ref: 'Matthew 4:4', trailing: true, num: null }];
    expect(formatBDomText('So it is said. {{ref:Matthew 4:4}}', { refs, footnotesMode: true }))
      .toBe('So it is said. (Matthew 4:4)');
  });

  it('renders a footnote of the entry\'s own as its star, footnotes on or off', () => {
    expect(formatBDomText('I AM COME!{{nav:note:*}} THE TIME', { footnotesMode: true })).toBe('I AM COME!* THE TIME');
    expect(formatBDomText('I AM COME!{{nav:note:*}} THE TIME', { footnotesMode: false })).toBe('I AM COME!* THE TIME');
  });

  it('renders a nav link as the book title, which depends on load order', () => {
    const raw = 'see {{nav:songofsolomon:3}} for this';
    expect(formatBDomText(raw, { bookTitle: () => 'Songofsolomon' })).toBe('see [Songofsolomon 3] for this');
    expect(formatBDomText(raw, { bookTitle: () => 'Song of Solomon' })).toBe('see [Song of Solomon 3] for this');
  });

  it('copies an attribution verbatim', () => {
    const raw = 'A line.\n[From "The Wide Path" ~ Volume One]';
    expect(formatBDomText(raw)).toBe('A line.[From "The Wide Path" ~ Volume One]');
  });
});

describe('formatBOffsetMap — a corpus span lands on the same words in the DOM', () => {
  const check = (raw, opts, phrase) => {
    const { text, toDom } = formatBOffsetMap(raw, opts);
    const cs = raw.indexOf(phrase);
    expect(cs).toBeGreaterThanOrEqual(0);
    return text.slice(toDom(cs), toDom(cs + phrase.length, true));
  };

  it('carries a span across a dropped line break', () => {
    expect(check('First line\nsecond line here.', {}, 'second line here.')).toBe('second line here.');
  });

  it('carries a span across stripped emphasis markers', () => {
    expect(check('Hear **this** and live well.', {}, 'and live well.')).toBe('and live well.');
  });

  it('carries a span that CONTAINS emphasis', () => {
    expect(check('Hear **this** and live.', {}, '**this** and live.')).toBe('this and live.');
  });

  it('carries a span across a reference rewritten to a number', () => {
    const refs = [{ ref: 'Matthew 4:4', trailing: false, num: 3 }];
    const raw = 'As written {{ref:Matthew 4:4}} so it stands.';
    expect(check(raw, { refs, footnotesMode: true }, 'so it stands.')).toBe('so it stands.');
  });

  it('carries a span across a reference rewritten to a longer cite', () => {
    const refs = [{ ref: 'Matthew 4:4', trailing: false, num: 3 }];
    const raw = 'As written {{ref:Matthew 4:4}} so it stands.';
    expect(check(raw, { refs, footnotesMode: false }, 'so it stands.')).toBe('so it stands.');
  });

  it('holds for a span in a paragraph with several breaks and markers', () => {
    const raw = 'One line\n**two** words\nand _three_ more here.\nThe end.';
    expect(check(raw, {}, 'The end.')).toBe('The end.');
    expect(check(raw, {}, 'and _three_ more here.')).toBe('and three more here.');
  });
});

/* ─────────────────────────────────────────────────────────────────────────
   THE SWEEP. Every Format B paragraph, both modes, against a live render.
   ───────────────────────────────────────────────────────────────────────── */
describe('THE CONTRACT — the projection equals what WtlbEntryView renders', () => {
  const ctx = {};
  for (const f of ['wtlb-one.js', 'wtlb-two.js', 'the-blessed.js']) {
    runInNewContext(readFileSync(resolve(DATA, f), 'utf8'), ctx, { filename: f });
  }
  const entries = [...(ctx.WTLB_ONE || []), ...(ctx.WTLB_TWO || []), ...(ctx.THE_BLESSED || [])].filter(Boolean);

  it.each([true, false])('matches every paragraph with footnotesMode=%s', (footnotesMode) => {
    const bad = [];
    let paragraphs = 0;
    for (const entry of entries) {
      const refs = refAnalysis(entry.paragraphs || [], footnotesMode);
      let live;
      try { live = renderedParagraphs(entry, footnotesMode); } catch (e) {
        bad.push(`${entry.id}: render threw ${String(e).slice(0, 80)}`);
        cleanup();
        continue;
      }
      (entry.paragraphs || []).forEach((p, pi) => {
        if (live[pi] == null) return;                 // paragraph rendered no anchor
        paragraphs++;
        const want = formatBDomText(p.text, { refs: refs[pi], footnotesMode });
        if (live[pi] !== want) {
          bad.push(`${entry.id} p${pi}\n    rendered: ${JSON.stringify(live[pi].slice(0, 90))}\n    projected: ${JSON.stringify(want.slice(0, 90))}`);
        }
      });
      cleanup();
    }
    expect(paragraphs).toBeGreaterThan(1200);         // the corpus really loaded
    expect(bad.slice(0, 6)).toEqual([]);
    expect(bad.length).toBe(0);
  }, 120000);
});

/* The pre-scan and the pieces view are what the link excerpt picker draws a
   Format B paragraph from, so its offsets are the reader's. formatBRefScan is
   WtlbEntryView's own pre-scan, lifted out (the component now calls it), and
   must number exactly as the copy above does; formatBDomPieces must join to
   formatBDomText, which THE CONTRACT pins to a real render. Answers, which
   carries most of the corpus's references, runs through both. */
describe('formatBRefScan and formatBDomPieces — the excerpt picker\'s view of a paragraph', () => {
  const ctx = {};
  for (const f of ['wtlb-one.js', 'wtlb-two.js', 'the-blessed.js', 'holy-days.js', 'answers.js']) {
    runInNewContext(readFileSync(resolve(DATA, f), 'utf8'), ctx, { filename: f });
  }
  const entries = [...(ctx.WTLB_ONE || []), ...(ctx.WTLB_TWO || []), ...(ctx.THE_BLESSED || []),
    ...(ctx.HOLY_DAYS || []), ...(ctx.ANSWERS || [])].filter((e) => e && Array.isArray(e.paragraphs));

  it.each([true, false])('numbers every reference as the renderer does, footnotesMode=%s', (footnotesMode) => {
    expect(entries.length).toBeGreaterThan(400);
    for (const entry of entries) {
      expect(formatBRefScan(entry.paragraphs, footnotesMode).perParagraph).toEqual(refAnalysis(entry.paragraphs, footnotesMode));
    }
  });

  it.each([true, false])('joins to the rendered text, a number piece only in footnotesMode and a star in both, footnotesMode=%s', (footnotesMode) => {
    const bad = [];
    let fnPieces = 0, stars = 0;
    for (const entry of entries) {
      const scan = formatBRefScan(entry.paragraphs, footnotesMode);
      entry.paragraphs.forEach((p, pi) => {
        const opts = { refs: scan.perParagraph[pi], footnotesMode };
        const pieces = formatBDomPieces(p.text, opts);
        const joined = pieces.map((x) => x.text).join('');
        if (joined !== formatBDomText(p.text, opts)) bad.push(entry.id + ' p' + pi);
        const marks = pieces.filter((x) => x.fn).map((x) => x.text), numbers = marks.filter((x) => x !== '*');
        stars += marks.length - numbers.length;
        fnPieces += numbers.length;
        const want = scan.perParagraph[pi].filter((r) => footnotesMode && !r.trailing).map((r) => String(r.num));
        if (numbers.join(',') !== want.join(',')) bad.push(entry.id + ' p' + pi + ' numbers ' + numbers + ' != ' + want);
      });
    }
    expect(bad.slice(0, 5)).toEqual([]);
    if (footnotesMode) expect(fnPieces).toBeGreaterThan(500);
    else expect(fnPieces).toBe(0);
    expect(stars).toBeGreaterThan(10);                          // the letters Words To Live By links to
  });
});

/* THE END-TO-END SWEEP. The previous contract proves the projection reproduces
   the rendered TEXT. This one proves the thing that actually ships: every
   fragment the aligner will be given, projected onto the live DOM, selects a
   whole-word run of exactly the words that fragment covers.
   
   It is the difference between "the map is accurate" and "the map is accurate
   AND the route drawn on it goes where it says". 365 entries and ~4,700
   fragments go out on this in one batch, so both have to hold before a single
   GPU-hour is spent. */
describe('THE ROUTE — every extractor fragment paints its own words', () => {
  const ctx2 = {};
  for (const f of ['wtlb-one.js', 'wtlb-two.js', 'the-blessed.js']) {
    runInNewContext(readFileSync(resolve(DATA, f), 'utf8'), ctx2, { filename: f });
  }
  const all = [...(ctx2.WTLB_ONE || []), ...(ctx2.WTLB_TWO || []), ...(ctx2.THE_BLESSED || [])].filter(Boolean);

  it.each([true, false])('holds for every fragment with footnotesMode=%s', (footnotesMode) => {
    const bad = [];
    let checked = 0;
    for (const entry of all) {
      const refsPer = refAnalysis(entry.paragraphs || [], footnotesMode);
      let live;
      try { live = renderedParagraphs(entry, footnotesMode); } catch (_e) {
        bad.push(`${entry.id}: render threw`); cleanup(); continue;
      }
      const maps = (entry.paragraphs || []).map((p, pi) => formatBOffsetMap(p.text, { refs: refsPer[pi], footnotesMode }));
      for (const f of formatBFragments(entry)) {
        const dom = live[f.pi];
        const m = maps[f.pi];
        if (dom == null || !m) continue;
        checked++;
        const a = m.toDom(f.cs);
        const b = m.toDom(f.ce, true);
        const span = dom.slice(a, b);
        // "Does not split a WORD", which is the right rule in the DOM domain.
        // The gate uses the stricter after-whitespace form, but it checks the
        // SPOKEN domain where an unspoken bracket is already a space; here the
        // bracket is really on screen, so `[The Lord answered]` legitimately
        // washes its words and not its brackets.
        const W = /[A-Za-z0-9’']/;
        const edgeOk = (off) => off <= 0 || off >= dom.length || m.lineBounds.has(off)
          || !W.test(dom.charAt(off - 1)) || !W.test(dom.charAt(off));
        if (!edgeOk(a) || !edgeOk(b)) {
          bad.push(`${entry.id} p${f.pi} [${f.cs},${f.ce}) -> [${a},${b}) cuts a word: ${JSON.stringify(span.slice(0, 50))}`);
          continue;
        }
        // The words the fragment covers must be the words that get painted --
        // except where the renderer SUBSTITUTED something, since a reference
        // shown as a footnote number cannot contain its own words. Those spans
        // still have their boundaries checked above.
        const rawSpan = (entry.paragraphs[f.pi].text || '').slice(f.cs, f.ce);
        if (rawSpan.includes('{{')) continue;
        const wordsOf = (t) => (t.match(/[A-Za-z']+/g) || []).join(' ').toLowerCase();
        const want = wordsOf(f.text);
        const got = wordsOf(span);
        if (want && got !== want) {
          bad.push(`${entry.id} p${f.pi} words differ
    fragment: ${JSON.stringify(want.slice(0, 70))}
    painted:  ${JSON.stringify(got.slice(0, 70))}`);
        }
      }
      cleanup();
    }
    expect(checked).toBeGreaterThan(4000);
    expect(bad.slice(0, 5)).toEqual([]);
    expect(bad.length).toBe(0);
  }, 120000);
});

/* tests-9 item 16: the claim-time re-check left format-b-dom-text at 80/93 —
   the gaps are the edges the corpus sweeps never hit: null text, no opts,
   a missing refs list, a missing paragraph, and the corpus title behind a
   nav link. */
describe('tests-9 item 16 — the edges the sweeps never hit', () => {
  it('a paragraph with two soft breaks in a row drops both, with no empty run', () => {
    expect(formatBDomText('a\n\nb')).toBe('ab');
  });

  it('a reference with no refs list renders as a cite, even in footnotes mode', () => {
    expect(formatBDomText('It is written {{ref:Matthew 4:4}} plainly.', { footnotesMode: true }))
      .toBe('It is written (Matthew 4:4) plainly.');
  });

  it('a nav link without a bookTitle falls back to the title-cased id', () => {
    expect(formatBDomText('see {{nav:song-of-solomon:3}} for this'))
      .toBe('see [Song Of Solomon 3] for this');
  });

  it('a nav link reads the corpus title when the Bible corpus has landed', () => {
    globalThis.BOOKS = { 'song-of-solomon': { title: 'Song of Solomon' } };
    try {
      expect(formatBDomText('see {{nav:song-of-solomon:3}} for this'))
        .toBe('see [Song of Solomon 3] for this');
    } finally {
      delete globalThis.BOOKS;
    }
  });

  it('a nav link still title-cases when the corpus is loaded but lacks the book', () => {
    globalThis.BOOKS = {};
    try {
      expect(formatBDomText('see {{nav:song-of-solomon:3}} for this'))
        .toBe('see [Song Of Solomon 3] for this');
    } finally {
      delete globalThis.BOOKS;
    }
  });

  it('null text renders as nothing, in every entry point', () => {
    expect(formatBDomText(null)).toBe('');
    expect(formatBDomPieces(null)).toEqual([]);
    expect(formatBOffsetMap(null).text).toBe('');
  });

  it('the pieces and offset views work with no opts at all', () => {
    expect(formatBDomPieces('plain words')).toEqual([{ text: 'plain words' }]);
    expect(formatBOffsetMap('plain words').text).toBe('plain words');
  });

  it('an offset map over empty text maps every offset to 0', () => {
    const { toDom } = formatBOffsetMap('');
    expect(toDom(0)).toBe(0);
    expect(toDom(5, true)).toBe(0);
  });

  it('the ref scan tolerates a missing paragraph list and a missing paragraph', () => {
    expect(formatBRefScan(null)).toEqual({ perParagraph: [], refNumMap: {}, orderedRefs: [] });
    expect(formatBRefScan(undefined)).toEqual({ perParagraph: [], refNumMap: {}, orderedRefs: [] });
    const scan = formatBRefScan([null, { text: 'see {{ref:John 3:16}}' }]);
    expect(scan.perParagraph[0]).toEqual([]);
    expect(scan.perParagraph[1]).toEqual([{ ref: 'John 3:16', trailing: true, num: null }]);
  });
});
