// @ts-nocheck — reads the shipped texts as the app loads them (classic scripts), and stubs the screens' chrome
/* The words on the page are the words of the file, letter for letter: marks, links, excerpts and the line lit while
   listening are all kept as places in that text. One letter off, and each of them slides onto other words.
   Held to real renders of the real letters, a sample of them that has every kind of block and sign. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { LetterView } from '../ui/screens/LetterView.jsx';
import { WtlbEntryView } from '../ui/screens/WtlbEntryView.jsx';
import { LibraryNav } from '../ui/components/LibraryNav.jsx';
import { Segments } from '../ui/components/Segments.jsx';
import { ProphecyGroup } from '../ui/components/ProphecyGroup.jsx';
import { ProphecyCard } from '../ui/components/ProphecyCard.jsx';
import { renderTextWithScripRefs } from './render-text.jsx';
import { segmentRenderText, segmentsReadText } from './segment-dom-text.js';
import { blockId, wtlbHlKey } from './hl-keys.js';
import { chapterTitleParts, headingRepeatsName } from './study-titles.js';
import { formatBDomText, formatBOffsetMap, formatBRefScan } from './format-b-dom-text.js';
import { excerptBlocks, letterBlockPieces, piecesDomText, piecesQuote } from './excerpt-pieces.js';
import { formatBFragments } from '../../../../../../tools/audio-fragments-lib.mjs';

vi.mock('../ui/components/ReadAlongHighlight.jsx', () => ({ ReadAlongHighlight: () => null }));

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '../data');
/** The globals of corpus files. */
function load(...files) {
  const ctx = { window: {} };
  for (const file of files) runInNewContext(readFileSync(resolve(DATA, file), 'utf8'), ctx, { filename: file });
  return ctx;
}
/** Every n-th of these, and the first two that have each kind of thing. */
function sample(list, n, kindsOf) {
  const seen = new Map();
  return list.filter((x, i) => {
    const fresh = kindsOf(x).filter((k) => (seen.get(k) || 0) < 2);
    fresh.forEach((k) => seen.set(k, (seen.get(k) || 0) + 1));
    return fresh.length > 0 || i % n === 0;
  });
}

const STUBS = {
  ReactDOM, LibraryNav, Segments, renderTextWithScripRefs, segmentRenderText, ProphecyGroup, ProphecyCard, wtlbHlKey, _extends: Object.assign,
  ScreenLayout: ({ children, navChildren }) => <div>{navChildren}{children}</div>,
  StaticSubtree: ({ children }) => <>{children}</>,
  StickyChapterNav: () => null, HomeBtn: () => null, NavButtons: () => null, FootnoteListSection: () => null, ProphecyExpandToggle: () => null,
  useMarkAsRead: () => {}, useModalRegistry: () => {}, colPreface: () => null, lookupVersesFromBooks: () => null,
  WTLB_PART_LABELS: {}, WTLB_SCRIPTURES: {},
  AudioPlayer: { hasAudio: () => false, playLetter() {}, prewarm() {}, subscribe: () => () => {}, getVersion: () => 0, getState: () => ({ queue: [], qi: 0, status: 'idle', time: 0 }) },
};
beforeEach(() => {
  Object.assign(globalThis, STUBS);
  window.navHandoff = { peek: () => null, clear: () => {} };
});
afterEach(() => {
  cleanup();
  Object.keys(STUBS).forEach((k) => { delete globalThis[k]; });
});

describe('the letters and the studies', () => {
  /** What a letter is made of: its blocks' kinds, and its segments' beside each other. */
  const kinds = (letter) => letter.blocks.flatMap((b) => {
    const runs = [b.segments || [], ...(b.lines || []).filter(Array.isArray)];
    return [b.type, ...runs.flatMap((run) => run.map((s, i) => (run[i - 1] ? run[i - 1].t : '') + '>' + s.t)),
      ...(JSON.stringify(b).includes('{{ref:') ? ['ref'] : []), ...(JSON.stringify(b).includes('\\n') ? ['line'] : [])];
  });
  const all = (() => {
    const v1 = load('volume-one.js'), v2 = load('volume-two.js'), flock = load('letters-flock.js'), studies = load('bible-studies.js'), holyDays = load('holy-days.js');
    return [[v1.LETTERS_V1_PREFACE, ...v1.LETTERS_V1, ...v2.LETTERS, flock.LETTERS_FLOCK_PREFACE, ...flock.LETTERS_FLOCK, ...holyDays.HOLY_DAYS], studies.BIBLE_STUDIES.flatMap((s) => s.chapters)]
      .map((l) => l.filter((x) => x && x.blocks));
  })();

  it.each([['the letters', 0, 12], ['the Bible studies', 1, 12]])('%s: each block the link picker offers is the block on the page, and none is left out', (_name, which, n) => {
    expect(all[which].length).toBeGreaterThan(40);
    const bad = [];
    for (const letter of sample(all[which], n, kinds)) {
      const { container } = render(
        <LetterView letter={{ footnotes: {}, nkjv: {}, prevLetter: null, nextLetter: null, ...letter }} volKey="one" theme="dark" markAsReadEnabled={false} studyMode={which === 1} onNavigate={() => {}} onHome={() => {}} />,
      );
      const mine = 'letter:' + letter.id + ':', live = new Map();
      container.querySelectorAll('.letter-body [data-hl-key][data-hl-dom]').forEach((el) => {
        const key = el.getAttribute('data-hl-key');
        if (key.startsWith(mine)) live.set(key.slice(mine.length), el.textContent);
      });
      const heads = [...container.querySelectorAll('.study-heading, .letter-heading, .prophecy-group-label, .prophecy-card-sublabel, .prophecy-card-tag')].map((el) => el.textContent);
      heads.push(...letter.blocks.filter((b) => b.type === 'heading' && headingRepeatsName(b.text, chapterTitleParts(letter.title, '').name)).map((b) => b.text));   // the page's own title said it
      cleanup();
      const offered = new Set();
      for (const b of excerptBlocks(letter)) {
        const got = piecesDomText(b.pieces), want = b.head ? heads.find((h) => h === got) : live.get(b.key);
        offered.add(b.key);
        if (want !== got) bad.push([letter.id + ' #' + b.key, want, got]);
      }
      const pictures = new Set(letter.blocks.flatMap((b, i) => (b.type === 'study-image' ? [String(blockId(b, i))] : [])));
      live.forEach((text, key) => { if (text.trim() && !pictures.has(key) && !offered.has(key)) bad.push([letter.id + ' #' + key, 'not offered']); });
    }
    expect(bad).toEqual([]);
  });

  it('a quote across a footnote leaves its number out, and a search reads the words on both sides of it apart', () => {
    const run = [{ t: 'text', v: 'by their fruits you shall know them.' }, { t: 'fn', v: '2' }, { t: 'text', v: 'And was I speaking only of the prophets?' }];
    const pieces = letterBlockPieces({ type: 'para', segments: run }), dom = piecesDomText(pieces);
    expect(dom).toBe('by their fruits you shall know them.2 And was I speaking only of the prophets?');
    expect(piecesQuote(pieces, dom.indexOf('know them'), dom.indexOf(' of the'))).toBe('know them. And was I speaking only');
    expect(segmentsReadText(run)).toBe('by their fruits you shall know them. And was I speaking only of the prophets?');
    expect(segmentsReadText([{ t: 'text', v: 'by their fruits' }, { t: 'fn', v: '1' }, { t: 'text', v: ', by the darkness' }])).toBe('by their fruits, by the darkness');
  });
});

describe('Words To Live By, The Blessed, The Holy Days and Answers', () => {
  const ctx = load('wtlb-one.js', 'wtlb-two.js', 'the-blessed.js', 'holy-days.js', 'answers.js');
  const some = (list, n) => sample(list.filter((e) => e && Array.isArray(e.paragraphs)), n,
    (e) => e.paragraphs.flatMap((p) => ['\n', '\n\n', '**', '_', '{{ref', '{{nav:note', '{{nav', '[From', '}}{{'].filter((k) => p.text.includes(k))));
  const wordsOf = (t) => (t.match(/[A-Za-z']+/g) || []).join(' ').toLowerCase();

  it.each([true, false])('the page shows the file’s words, and each spoken line lights its own, footnotes %s', (footnotesMode) => {
    const bad = [];
    let lines = 0;
    for (const entry of some([...ctx.WTLB_ONE, ...ctx.WTLB_TWO, ...ctx.THE_BLESSED], 40)) {
      const { container } = render(<WtlbEntryView entry={entry} volKey="wtlb1" footnotesMode={footnotesMode} theme="dark"
        onInAppLink={() => {}} onNavToChapter={() => {}} onBack={() => {}} onIndex={() => {}} onSearch={() => {}} onSettings={() => {}} onHistory={() => {}} onThemeChange={() => {}} />);
      const live = [...container.querySelectorAll('p[data-hl-key]')].map((el) => el.textContent);
      cleanup();
      expect(live.length, entry.id).toBe(entry.paragraphs.length);
      const scan = formatBRefScan(entry.paragraphs, footnotesMode).perParagraph;
      const maps = entry.paragraphs.map((p, i) => formatBOffsetMap(p.text, { refs: scan[i], footnotesMode }));
      maps.forEach((m, i) => { if (m.text !== live[i]) bad.push([entry.id + ' p' + i, live[i], m.text]); });
      for (const f of formatBFragments(entry)) {
        const raw = entry.paragraphs[f.pi].text.slice(f.cs, f.ce);
        if (raw.includes('{{')) continue;   // a reference is drawn as its number: not its own words
        lines++;
        const lit = live[f.pi].slice(maps[f.pi].toDom(f.cs), maps[f.pi].toDom(f.ce, true));
        if (wordsOf(f.text) !== wordsOf(lit)) bad.push([entry.id + ' p' + f.pi, f.text, lit]);
      }
    }
    expect(lines).toBeGreaterThan(150);
    expect(bad).toEqual([]);
  });

  it('the link picker draws them as their page does: numbers in The Holy Days, the passage itself in the others', () => {
    for (const [list, footnotesMode] of [[ctx.HOLY_DAYS, true], [ctx.ANSWERS, false], [ctx.THE_BLESSED, false]]) {
      for (const entry of some(list, 40)) {
        const scan = formatBRefScan(entry.paragraphs, footnotesMode).perParagraph;
        expect(excerptBlocks(entry, footnotesMode).map((b) => piecesDomText(b.pieces)), entry.id)
          .toEqual(entry.paragraphs.map((p, i) => formatBDomText(p.text, { refs: scan[i], footnotesMode })));
      }
    }
    const letter = { paragraphs: [{ text: 'It is written: _Man shall not live by bread alone_ {{ref:Matthew 4:4}} says The Lord.' }, { text: '**Blessed** are those {{ref:Matthew 5:8}}' }] };
    const texts = (on) => excerptBlocks(letter, on).map((b) => piecesDomText(b.pieces));
    expect(texts(true)).toEqual(['It is written: Man shall not live by bread alone 1 says The Lord.', 'Blessed are those (Matthew 5:8)']);
    expect(texts(false)).toEqual(['It is written: Man shall not live by bread alone (Matthew 4:4) says The Lord.', 'Blessed are those (Matthew 5:8)']);
  });
});

it('a block is known by its id, so a paragraph put in before it moves no link', () => {
  const para = (v, bid) => ({ type: 'para', segments: [{ t: 'text', v }], ...(bid == null ? {} : { bid }) });
  expect(excerptBlocks({ id: 'l', blocks: [para('first'), para('put in', 7), para('second', 1)] }).map((b) => b.key)).toEqual(['0', '7', '1']);
  expect(excerptBlocks({ id: 'w', paragraphs: [{ text: 'new', bid: 4 }, { text: 'old', bid: 0 }] }).map((b) => b.key)).toEqual(['4', '0']);
});
