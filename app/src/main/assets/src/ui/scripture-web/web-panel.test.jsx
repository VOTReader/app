// @ts-nocheck
/**
 * The docked panel (web-panel.jsx), mounted on the shipped asset and the whole public corpus:
 * every mode's words and rows, the actions each row hands back, the lit set it writes through
 * lightThreads, and the focus law (digest #46: a non-modal dialog, no trap). The screen's own
 * tests cover the panel inside the web; these cover what it draws.
 *
 * The verse text comes from the app's free-global resolver, stubbed per test ('TEXT book c:v').
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { decodeGraph } from '../../utils/scripture-web/decode.js';
import * as ds from '../../utils/scripture-web/describe.js';
import * as pm from '../../utils/scripture-web/panel-model.js';
import { WebPanel, modeOfDetail, subjectKey, strongestFirst, CITED_SHOWN } from './web-panel.jsx';
import { PathPill, pathBarOver } from './path-view.jsx';
import { ORDER_FROM, ROWS_SHOWN } from './verse-rows.jsx';
import { arrive, moveTo, stopOf, chainTo, pathTree, EMPTY_TRAIL } from './use-journey.js';
import * as geo from '../../utils/scripture-web/geometry.js';
import { frameSetAt } from '../../utils/scripture-web/frame-set.js';
import { webFrame } from '../../utils/scripture-web/web-frame.js';
import { exitCensus, exitIds, fanGroups, areaLabel } from '../../utils/scripture-web/exits.js';

const here = dirname(fileURLToPath(import.meta.url));
const DATA = resolve(here, '../../data');
const data = runInNewContext(readFileSync(resolve(DATA, 'scripture-web-data.js'), 'utf8') + ';SCRIPTURE_WEB_DATA', {});
const g = decodeGraph(data);
const CORPUS_FILES = [
  'volume-one.js', 'volume-two.js', 'volume-three.js', 'volume-four.js', 'volume-five.js',
  'volume-six.js', 'volume-seven.js', 'letters-timothy.js', 'letters-flock.js', 'lords-rebuke.js',
  'wtlb-one.js', 'wtlb-two.js', 'the-blessed.js', 'holy-days.js', 'bible-studies.js',
];
const globals = {};
beforeAll(() => {
  for (const f of CORPUS_FILES) runInNewContext(readFileSync(resolve(DATA, f), 'utf8'), globals, { filename: f });
  // the panel reads the Volumes off the window, as the app's corpus loader leaves them
  Object.assign(window, globals);
});

function vid(bookId, ch, v) {
  const bi = g.books.findIndex((b) => b.id === bookId);
  const row = g.chapters.find((c) => c[0] === bi && c[1] === ch);
  return row[2] + v - 1;
}
const ISA_7_14 = vid('isaiah', 7, 14);
const JOHN_3_16 = vid('john', 3, 16);
const ARC = 43830; // Isaiah 7:14 <-> Matthew 1:23
const ctx = { g, density: 'famous', v: {}, viewFor: () => null };
const found = (f) => ds.describeFound(f, ctx);
const arcOf = (i) => found({ kind: 'arc', hit: { index: i, from: g.from[i], to: g.to[i], votes: g.votes[i] } });

let saved;
beforeEach(() => {
  saved = { r: globalThis.resolveVerseText, t: globalThis.translateVerse };
  globalThis.resolveVerseText = (ep) => 'TEXT ' + ep.bookId + ' ' + ep.chapter + ':' + ep.verse;
  delete globalThis.translateVerse;
});
afterEach(() => {
  cleanup();
  globalThis.resolveVerseText = saved.r;
  globalThis.translateVerse = saved.t;
});

/** A journey as the panel reads it (use-journey.js): a real trail, every move a spy. */
function journeyOf(t, left = -1) {
  return {
    trail: t, tree: pathTree(t), here: stopOf(t, t.at), left: stopOf(t, left), stack: chainTo(t, t.at),
    push() {}, leave: vi.fn(), clear: vi.fn(), back: vi.fn(() => null), forward: vi.fn(() => null), go: vi.fn(() => null), connect() {},
  };
}
/** A trail walked along threads: [verse, label, arc] steps, each from the one before. */
function walked(...steps) {
  const at = ([verse, label, arc]) => ({ verse, label, open: { mode: 'verse', verse }, via: arc >= 0 ? { arc } : undefined });
  let t = arrive(EMPTY_TRAIL, at(steps[1]), at(steps[0]));
  for (let k = 2; k < steps.length; k++) t = arrive(t, at(steps[k]), at(steps[k - 1]));
  return t;
}

function mount(over = {}) {
  const props = {
    graph: g, mode: 'canonical', density: 'famous', translation: undefined, compact: false,
    listOpen: false, listItems: [], lensOn: false, choices: null, detail: null,
    journey: { stack: [], push() {}, clear() {}, back: () => null },
    onClose: vi.fn(), onChoose: vi.fn(), openPanel: vi.fn(() => true), followThread: vi.fn(),
    row: -1, onRow: vi.fn(), onHint: vi.fn(), onSeen: vi.fn(), pathStop: -1, onStop: vi.fn(), onPath: vi.fn(),
    followRow: vi.fn(), zoomTo: vi.fn(), onOpen: vi.fn(), lightThreads: vi.fn(), flyTo: vi.fn(), // flyTo: not WebPanel's (a guard: Back must not fly)
    ...over,
  };
  const r = render(<WebPanel {...props} />);
  const panel = r.container.querySelector('.sw-panel');
  const byLabel = (re) => [...panel.querySelectorAll('button')].filter((b) => re.test(b.getAttribute('aria-label') || ''));
  const byText = (re) => [...panel.querySelectorAll('button')].filter((b) => re.test(b.textContent));
  return { ...r, props, panel, byLabel, byText };
}

describe('the pieces', () => {
  it('modeOfDetail: each card kind to the panel mode that draws it', () => {
    expect(modeOfDetail(null)).toBeNull();
    expect(modeOfDetail({ kind: 'arc' })).toBe('connection');
    expect(modeOfDetail({ kind: 'verse' })).toBe('verse');
    expect(modeOfDetail({ kind: 'chapter' })).toBe('group');
    expect(modeOfDetail({ kind: 'bundle' })).toBe('group');
    expect(modeOfDetail({ kind: 'letter' })).toBe('letter');
    expect(modeOfDetail({ kind: 'path' })).toBe('path');
    expect(modeOfDetail({ kind: 'link' })).toBe('myweb');
    expect(modeOfDetail({ kind: 'underlay' })).toBe('myweb');
  });

  it('subjectKey: one per subject, so a Follow along the same thread keeps its place', () => {
    const a = { kind: 'arc', index: 5, far: 'to' };
    expect(subjectKey('connection', a)).toBe(subjectKey('connection', { ...a, far: 'from' }));
    expect(subjectKey('connection', { kind: 'arc', index: -1, prophecyIndex: 3 })).toBe('arc:p3');
    expect(subjectKey('verse', { kind: 'verse', verse: 9 })).not.toBe(subjectKey('verse', { kind: 'verse', verse: 10 }));
    expect(subjectKey('list', null)).toBe('list');
    expect(subjectKey('chooser', null, [{ kind: 'arc', index: 1 }, { kind: 'arc', index: 2 }])).toBe('choose:arc1,arc2');
  });

  it('strongestFirst: votes, then the shorter thread, then the order given; My Web rows keep their place', () => {
    const rows = [
      { kind: 'arc', index: 1, votes: 4, span: 10 }, { kind: 'arc', index: 2, votes: 9, span: 50 },
      { kind: 'arc', index: 3, votes: 9, span: 20 }, { kind: 'arc', index: 4, votes: 4, span: 10 },
    ];
    expect(strongestFirst(rows).map((r) => r.index)).toEqual([3, 2, 1, 4]);
    const mine = [{ kind: 'link', index: 7 }, { kind: 'link', index: 3 }];
    expect(strongestFirst(mine).map((r) => r.index)).toEqual([7, 3]);
  });
});

describe('connection mode: Isaiah 7:14 <-> Matthew 1:23', () => {
  const detail = () => ({ ...arcOf(ARC), far: 'to' });

  it('is a non-modal dialog that says what it is in words: two connected verses, no votes, no distance', () => {
    const { panel } = mount({ detail: detail() });
    expect(panel.classList.contains('sw-sheet')).toBe(true);
    expect(panel.getAttribute('role')).toBe('dialog');
    expect(panel.getAttribute('aria-modal')).toBe('false');
    expect(panel.getAttribute('data-mode')).toBe('connection');
    expect(panel.querySelector('.sw-panel-over')).toBeNull();
    expect(panel.querySelector('.sw-panel-title').textContent).toBe('Two connected verses');
    expect(panel.textContent).not.toMatch(/votes?\b|verses apart/);
    cleanup();
    expect(mount({ detail: { ...detail(), prophecy: true } }).panel.querySelector('.sw-panel-title').textContent).toBe('Prophecy fulfilled');
  });

  /* w4 quality hunt: the screen's root is role="application" (the web's own keys), and in it
     NVDA and JAWS stop the virtual cursor, so the verse text the panel exists to show could not
     be read without forcing browse mode. The panel's body is a document: it reads as one. */
  it('its body is a document, so a screen reader reads the verses in browse mode', () => {
    const { panel } = mount({ detail: detail() });
    const body = panel.querySelector('.sw-panel-body');
    expect(body.getAttribute('role')).toBe('document');
    expect(body.textContent).toContain('TEXT isaiah 7:14');
  });

  /* w4 (the phone): a 24 px title in a 333 px panel read "Isaiah 11:1 ↔ Revelation" / "22:16".
     Each end is its own box, so the line breaks at the arrow and a reference stays whole (a
     reference wider than the line still wraps in its own box). The text reads as before. */
  it('the title of a link of the reader\'s own breaks at the arrow, never inside a reference; its text reads as before', () => {
    const end = (bookId, chapter, verse, label) => ({ type: 'bible', key: 'bible:' + bookId + ':' + chapter + ':' + verse, bookId, chapter, verse, label });
    const link = { kind: 'link', index: 0, source: end('isaiah', 7, 14, 'Isaiah 7:14'), target: end('matthew-plain', 1, 23, 'Matthew 1:23'), cards: [] };
    const { panel } = mount({ detail: link, mode: 'personal', compact: true });
    const title = panel.querySelector('.sw-panel-title');
    expect([...title.querySelectorAll('.sw-title-end')].map((e) => e.textContent)).toEqual(['Isaiah 7:14 ↔', 'Matthew 1:23']);
    expect(title.textContent).toBe('Isaiah 7:14 ↔ Matthew 1:23');
  });

  it('shows both verses in full, each with the way there and "Open in reader"', () => {
    for (const compact of [false, true]) {
      const { panel, byLabel, props } = mount({ detail: detail(), compact });
      expect([...panel.querySelectorAll('.sw-verse-ref')].map((e) => e.textContent)).toEqual(['Isaiah 7:14', 'Matthew 1:23']);
      expect([...panel.querySelectorAll('.sw-verse-text')].map((e) => e.textContent))
        .toEqual(['TEXT isaiah 7:14', 'TEXT matthew-plain 1:23']);
      fireEvent.click(byLabel(/^Open in reader: Isaiah 7:14$/)[0]);
      expect(props.onOpen).toHaveBeenCalledWith(expect.objectContaining({ type: 'bible', bookId: 'isaiah', chapter: 7, verse: 14 }));
      // the button says one thing on every verse; its name says which
      const go = byLabel(/^Go to this verse: /);
      expect(go.map((b) => b.getAttribute('aria-label'))).toEqual(['Go to this verse: Isaiah 7:14', 'Go to this verse: Matthew 1:23']);
      for (const b of go) expect(b.textContent).toBe('Go to this verse');
      fireEvent.click(go[1]);
      expect(props.followThread).toHaveBeenLastCalledWith(expect.objectContaining({ index: ARC, far: 'to' }));
      fireEvent.click(go[0]);
      const asked = props.followThread.mock.calls.at(-1)[0];
      expect(asked.far === 'to' ? asked.to : asked.from, 'the end the button names').toBe(ISA_7_14);
      cleanup();
    }
  });

  it('two citations show before "Show n more", so what is under them begins on the first screen (w4)', () => {
    expect(CITED_SHOWN).toBe(2);
    const { panel } = mount({ detail: detail() });
    // WA5 (w-cited): the head reads "Cited in the Volumes" and "n places"; its name keeps "· n"
    const n = Number(/· (\d+)$/.exec(panel.querySelector('.sw-sec-cited .sw-sec-toggle').getAttribute('aria-label'))[1]);
    expect(n).toBeGreaterThan(2);
    expect(panel.querySelector('.sw-sec-cited .sw-more').textContent).toBe('Show ' + (n - 2) + ' more');
  });

  /* w4: the quote clamps at two lines (r2-02), and "more" asked the text's length (180), not the
     clamp: on a phone two lines hold about 100 characters, so a 150-character quote was cut with
     no way to read the rest. Where there is layout, "more" is offered when the clamp cuts. */
  it('a quote the clamp cuts offers "more", and one it does not cut does not', () => {
    const dims = { client: 44, scroll: 88 };
    const own = (k) => Object.getOwnPropertyDescriptor(HTMLElement.prototype, k);
    const saved = { c: own('clientHeight'), s: own('scrollHeight') };
    const quoteOnly = (v) => function () { return this.classList && this.classList.contains('sw-cite-quote') ? v() : 0; };
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: quoteOnly(() => dims.client) });
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: quoteOnly(() => dims.scroll) });
    try {
      let { panel } = mount({ detail: detail() });
      const quotes = panel.querySelectorAll('.sw-cite-quote');
      expect(quotes.length).toBeGreaterThan(0);
      for (const q of quotes) expect(q.classList.contains('is-clamped')).toBe(true);
      expect(panel.querySelectorAll('.sw-quote-more').length, 'cut: more').toBe(quotes.length);
      // the row's quiet link, as "Verses it cites" is (w4 review: an underlined grey third look)
      for (const b of panel.querySelectorAll('.sw-quote-more')) expect(b.className).toMatch(/\bsw-link\b.*\bsw-link-quiet\b/);
      // each more names its passage, and flips with it (s27.1)
      const more = panel.querySelector('.sw-quote-more');
      expect(more.getAttribute('aria-label')).toMatch(/^more of \S/);
      fireEvent.click(more);
      expect(more.getAttribute('aria-label')).toMatch(/^less of \S/);
      cleanup();
      dims.scroll = 44;
      ({ panel } = mount({ detail: detail() }));
      expect(panel.querySelectorAll('.sw-quote-more').length, 'not cut: no more').toBe(0);
    } finally {
      for (const [k, d] of [['clientHeight', saved.c], ['scrollHeight', saved.s]]) {
        if (d) Object.defineProperty(HTMLElement.prototype, k, d); else delete HTMLElement.prototype[k];
      }
    }
  });

  it('CITED IN THE VOLUMES: each entry with its letter, collection and "Open letter" at the citing place', () => {
    const { panel, byLabel, props } = mount({ detail: detail() });
    const head = panel.querySelector('.sw-sec-cited .sw-sec-toggle').getAttribute('aria-label');
    const n = Number(/· (\d+)$/.exec(head)[1]);
    expect(panel.querySelector('.sw-sec-cited .sw-sec-title').textContent).toBe('Cited in the Volumes' + n + (n === 1 ? ' place' : ' places'));
    expect(n).toBeGreaterThan(0);
    const cites = panel.querySelectorAll('.sw-cite');
    expect(cites.length).toBe(Math.min(n, CITED_SHOWN));
    for (const c of cites) {
      expect(c.querySelector('.sw-cite-title').textContent.length).toBeGreaterThan(0);
      expect(c.querySelector('.sw-cite-source').textContent).toMatch(/ · cites (Isaiah 7:14|Matthew 1:23)/);
    }
    const letters = byLabel(/ where it cites /);
    expect(letters.length).toBe(cites.length);
    fireEvent.click(letters[0]);
    expect(props.onOpen).toHaveBeenCalledTimes(1);
    expect(props.onOpen.mock.calls[0][0]).toBeTruthy();
  });

  // where lines crowd, the tap reads the nearest and says what else it could have been
  it('the other threads as near the tap are listed under the verses, each lighting its own; choosing one keeps the rest at hand', () => {
    const also = [...pm.threadsFrom(g, ISA_7_14, ISA_7_14, 'famous').ids].filter((i) => i !== ARC).slice(0, 2).map(arcOf);
    const { panel, props } = mount({ detail: { ...detail(), also } });
    expect(panel.querySelector('.sw-sec-plain .sw-sec-title').textContent).toBe('2 more threads here');
    const rows = [...panel.querySelectorAll('.sw-sec-plain .sw-choice-row')];
    expect(rows).toHaveLength(2);
    fireEvent.focus(rows[0]);
    expect(props.lightThreads).toHaveBeenLastCalledWith([also[0].index]);
    fireEvent.click(rows[0]);
    const chosen = props.onChoose.mock.calls[0][0];
    expect(chosen.index).toBe(also[0].index);
    expect(chosen.also.map((c) => c.index)).toEqual([ARC, also[1].index]);
    cleanup();
    expect(mount({ detail: detail() }).panel.querySelector('.sw-sec-plain'), 'alone: nothing said').toBeNull();
  });

  // Corbin, 2026-10-22: a section opened with its rows under the panel's edge, so the toggle seemed to do nothing
  it('a section opened by its toggle brings itself into view; mounting open or closing does not', () => {
    const seen = [];
    const was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (o) { seen.push([this.className, o && o.block]); };
    try {
      const { panel } = mount({ detail: found({ kind: 'verse', verse: JOHN_3_16 }) });
      expect(seen).toEqual([]);
      const toggle = panel.querySelector('.sw-sec-cited .sw-sec-toggle');
      expect(toggle.getAttribute('aria-expanded'), 'on a verse the citations wait closed').toBe('false');
      fireEvent.click(toggle);
      expect(seen).toEqual([['sw-sec sw-sec-cited sw-sec-books', 'nearest']]);
      fireEvent.click(toggle);
      expect(seen, 'closing moves nothing').toHaveLength(1);
    } finally {
      Element.prototype.scrollIntoView = was;
    }
  });

  // Corbin, 2026-10-29: "We don't need huge credit lines about OpenBible really anywhere except for
  // a small spot in sweb": the legend's tail is that spot, so the panel carries none
  it('carries no credit line: the legend\'s small one is the web\'s', () => {
    for (const compact of [false, true]) {
      const { panel } = mount({ detail: detail(), compact });
      expect(panel.querySelector('.sw-panel-credit')).toBeNull();
      expect(panel.textContent).not.toContain(g.attribution);
      cleanup();
    }
  });

  /* w4 review (s04b phone): scrolled, the pinned close X sat over the Cited head's chevron and left
     a sliver of it showing under its box. Once the body is scrolled the panel says so, and app.css
     lays a full-width band under the X, so what scrolls up passes under one clean edge. */
  it('the panel says when its body is scrolled, and says so no more back at the top or on a new card', () => {
    const { panel, rerender, props } = mount({ detail: detail(), compact: true });
    const body = panel.querySelector('.sw-panel-body');
    const scrollTo = (y) => {
      Object.defineProperty(body, 'scrollTop', { configurable: true, writable: true, value: y });
      fireEvent.scroll(body);
    };
    expect(panel.hasAttribute('data-scrolled')).toBe(false);
    scrollTo(120);
    expect(panel.getAttribute('data-scrolled')).toBe('1');
    scrollTo(0);
    expect(panel.hasAttribute('data-scrolled')).toBe(false);
    scrollTo(120);
    // a new card starts at its top
    rerender(<WebPanel {...props} detail={found({ kind: 'verse', verse: JOHN_3_16 })} />);
    expect(panel.hasAttribute('data-scrolled')).toBe(false);
  });

  /* w4 review round 2 (major): the band came on whole at 2 px of scroll, and its solid top (about
     50 px) is where the trail stands, so a 3 px nudge hid "Whole web › Isa 7:14" and its Back at
     once, still live under it. The band comes in with the scroll (--sw-scrolled, 0 to 1, for
     app.css's opacity): next to nothing while the head is still there, whole once the head has
     scrolled the band's own height (60 px on PC, 54 compact), back to nothing at the top. */
  it('the band comes in with the scroll: next to nothing at 3 px, whole at the band\'s height, gone at the top or on a new card', () => {
    for (const [compact, h] of /** @type {[boolean, number][]} */ ([[false, 60], [true, 54]])) {
      const { panel, rerender, props } = mount({ detail: detail(), compact });
      const body = panel.querySelector('.sw-panel-body');
      const scrollTo = (y) => {
        Object.defineProperty(body, 'scrollTop', { configurable: true, writable: true, value: y });
        fireEvent.scroll(body);
      };
      const band = () => Number(panel.style.getPropertyValue('--sw-scrolled') || 0);
      scrollTo(3);
      expect(band(), (compact ? 'compact' : 'PC') + ': a 3 px nudge leaves the trail in view').toBeLessThanOrEqual(0.06);
      scrollTo(h / 2);
      expect(band()).toBeCloseTo(0.5, 6);
      scrollTo(h);
      expect(band(), 'the head scrolled the band\'s height: whole').toBe(1);
      scrollTo(400);
      expect(band()).toBe(1);
      scrollTo(0);
      expect(band(), 'back at the top').toBe(0);
      scrollTo(400);
      rerender(<WebPanel {...props} detail={found({ kind: 'verse', verse: JOHN_3_16 })} />);
      expect(band(), 'a new card starts at its top').toBe(0);
      cleanup();
    }
  });

  it('a card opened from another card shows its Back link', () => {
    const { panel } = mount({ detail: Object.assign(detail(), { parent: found({ kind: 'verse', verse: ISA_7_14 }) }) });
    expect(panel.querySelector('.sw-back-link').textContent).toMatch(/Back to Isaiah 7:14/);
  });

});

describe('verse mode: John 3:16', () => {
  const detail = () => found({ kind: 'verse', verse: JOHN_3_16 });

  const verses = (over = {}) => mount({ detail: detail(), ...over });
  const heads = (panel) => [...panel.querySelectorAll('.sw-vlist .sw-vr-head')];

  it('its text whole, its citations closed under one line, and every connected verse, strongest first, all of them lit', () => {
    const { panel, props } = verses();
    expect(panel.getAttribute('data-mode')).toBe('verse');
    expect(panel.querySelector('.sw-panel-title').textContent).toBe('John 3:16');
    expect(panel.querySelector('.sw-verse-text').textContent).toBe('TEXT john 3:16');
    expect(panel.querySelector('.sw-sec-cited .sw-sec-toggle').getAttribute('aria-label')).toBe('Cited in the Volumes · 5');
    expect(panel.querySelector('.sw-cite'), 'closed').toBeNull();
    expect(panel.querySelector('.sw-vlist-title').textContent).toBe('Connected verses, 48');
    const rows = pm.threadsFrom(g, JOHN_3_16, JOHN_3_16, 'famous').rows;
    expect(heads(panel).map((h) => h.querySelector('.sw-vr-ref').textContent)).toEqual(rows.map((r) => r.other.label));
    expect(rows.map((r) => r.votes)).toEqual(rows.map((r) => r.votes).sort((a, b) => b - a));
    expect(heads(panel)[0].querySelector('.sw-vr-text').textContent, 'a closed row begins its verse').toMatch(/^TEXT /);
    for (const h of heads(panel)) expect(h.getAttribute('aria-expanded')).toBe('false');
    expect(panel.textContent, 'no votes in a reader\'s way').not.toMatch(/\bvotes?\b/);
    expect(props.lightThreads.mock.calls.at(-1)[0]).toHaveLength(48);
  });

  /* Corbin, 2026-12-23: "read the verses that are connected to it by hitting a collapsible, expandable
     thing and reading the entire verse (if I want to), without actually having to navigate to that verse" */
  it('a connected verse is read in place: a tap opens it, another closes it, and only its button goes there', () => {
    const { panel, props, rerender } = verses();
    const first = pm.threadsFrom(g, JOHN_3_16, JOHN_3_16, 'famous').rows[0];
    fireEvent.click(heads(panel)[0]);
    expect(props.onRow).toHaveBeenLastCalledWith(first.index);
    expect(props.followRow, 'reading is not going').not.toHaveBeenCalled();
    rerender(<WebPanel {...props} row={first.index} />);
    const open = panel.querySelector('.sw-vr.is-open');
    expect(open.querySelector('.sw-vr-head').getAttribute('aria-expanded')).toBe('true');
    expect(open.querySelector('.sw-vr-full').textContent).toBe('TEXT ' + first.other.bookId + ' ' + first.other.chapter + ':' + first.other.verse);
    expect(open.querySelector('.sw-vr-text'), 'its first words are not said twice').toBeNull();
    expect(panel.querySelectorAll('.sw-vr.is-open')).toHaveLength(1);
    const read = [...open.querySelectorAll('.sw-vr-acts button')];
    expect(read.map((b) => b.getAttribute('aria-label'))).toEqual(['Go to this verse: ' + first.other.label, 'Open in reader: ' + first.other.label]);
    fireEvent.click(read[1]);
    expect(props.onOpen).toHaveBeenCalledWith(expect.objectContaining({ bookId: first.other.bookId, chapter: first.other.chapter, verse: first.other.verse }));
    fireEvent.click(open.querySelector('.sw-vr-head'));
    expect(props.onRow).toHaveBeenLastCalledWith(-1);
    fireEvent.click(read[0]);
    expect(props.followRow).toHaveBeenCalledWith(expect.objectContaining({ index: first.index, hereVerse: JOHN_3_16, otherVerse: first.otherVerse }));
  });

  it('a mouse on a row marks its thread on the web and lets go of it; a finger does not', () => {
    const { panel, props } = verses();
    const li = panel.querySelector('.sw-vlist .sw-vr');
    const first = pm.threadsFrom(g, JOHN_3_16, JOHN_3_16, 'famous').rows[0];
    fireEvent.pointerEnter(li, { pointerType: 'touch' });
    expect(props.onHint).not.toHaveBeenCalled();
    fireEvent.pointerEnter(li, { pointerType: 'mouse' });
    expect(props.onHint).toHaveBeenLastCalledWith(first.index);
    fireEvent.pointerLeave(li, { pointerType: 'mouse' });
    expect(props.onHint).toHaveBeenLastCalledWith(-1);
  });

  it('the list can be put in the Bible\'s order, and says which order it is in; a short one has no order to choose', () => {
    const { panel } = verses();
    const order = () => panel.querySelector('.sw-vlist-order');
    expect(order().textContent).toBe('Strongest first');
    fireEvent.click(order());
    expect(order().textContent).toBe('Bible order');
    const want = pm.threadsFrom(g, JOHN_3_16, JOHN_3_16, 'famous').rows.sort((a, b) => a.otherVerse - b.otherVerse).map((r) => r.other.label);
    expect(heads(panel).map((h) => h.querySelector('.sw-vr-ref').textContent)).toEqual(want);
    cleanup();
    let few = 0;
    while (pm.threadsFrom(g, few, few, 'famous').rows.length >= ORDER_FROM || !pm.threadsFrom(g, few, few, 'famous').rows.length) few++;
    expect(mount({ detail: found({ kind: 'verse', verse: few }) }).panel.querySelector('.sw-vlist-order')).toBeNull();
  });

  it('tells the web which rows are in view as the list scrolls, by their threads', () => {
    let tell = () => {}, opts = null;
    const watched = [];
    vi.stubGlobal('IntersectionObserver', class { constructor(cb, o) { tell = cb; opts = o; } observe(el) { watched.push(el); } disconnect() {} });
    try {
      const { panel, props } = verses();
      const li = [...panel.querySelectorAll('.sw-vlist .sw-vr')];
      expect(watched).toEqual(li);
      expect(opts.root, 'in view in the panel, not in the page').toBe(panel.querySelector('.sw-panel-body'));
      const seen = (el, ratio) => ({ target: el, isIntersecting: ratio > 0, intersectionRatio: ratio });
      act(() => tell([seen(li[0], 1), seen(li[1], 0.9), seen(li[2], 0.2)]));
      const rows = pm.threadsFrom(g, JOHN_3_16, JOHN_3_16, 'famous').rows;
      expect(props.onSeen).toHaveBeenLastCalledWith([rows[0].index, rows[1].index]);
      act(() => tell([seen(li[0], 0), seen(li[2], 1)]));
      expect(props.onSeen).toHaveBeenLastCalledWith([rows[1].index, rows[2].index]);
    } finally { vi.unstubAllGlobals(); }
  });

  it('a change of density lights the threads it now lists, never the stale set (w3 review)', () => {
    const { panel, props, rerender } = verses();
    rerender(<WebPanel {...props} density="essential" />);
    const n = heads(panel).length;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(48);
    const lit = props.lightThreads.mock.calls.at(-1)[0];
    expect([...lit].sort((a, b) => a - b)).toEqual([...pm.threadsFrom(g, JOHN_3_16, JOHN_3_16, 'essential').ids].sort((a, b) => a - b));
    expect(lit.length).toBe(n);
  });

  it('on My Web a change of density lights nothing (no lit set there)', () => {
    const { props, rerender } = mount({ detail: detail(), mode: 'personal' });
    rerender(<WebPanel {...props} density="essential" />);
    expect(props.lightThreads).not.toHaveBeenCalled();
  });

  it('the list says which verse the reader came from, and which are on their path', () => {
    const rows = pm.threadsFrom(g, JOHN_3_16, JOHN_3_16, 'famous').rows;
    const at = (r, arc) => [r.otherVerse, r.other.label, arc];
    const t = walked(at(rows[3]), at(rows[1], 5), [JOHN_3_16, 'John 3:16', rows[1].index]);
    const { panel } = verses({ journey: journeyOf(t) });
    const note = (k) => { const n = heads(panel)[k].querySelector('.sw-vr-note'); return n && n.textContent; };
    expect(note(1)).toBe('you came from here');
    expect(note(3)).toBe('on your path');
    expect(note(0)).toBeNull();
  });
});

/* THE PATH (Corbin, 2026-12-23): "I want to be able to trace my path back and all the forks. I want it
   to be clear without just having all of it lit up." */
describe('the path: its bar, its list, the way back to it', () => {
  const MATT = g.to[ARC];
  const LUKE = vid('luke', 1, 31), GEN = vid('genesis', 1, 1);
  const verse = (v) => found({ kind: 'verse', verse: v });
  /** Isaiah 7:14 › Matthew 1:23 › John 3:16, back to Isaiah, then on to Luke 1:31. */
  const forked = () => {
    let t = walked([ISA_7_14, 'Isaiah 7:14'], [MATT, 'Matthew 1:23', ARC], [JOHN_3_16, 'John 3:16', 7]);
    t = moveTo(t, chainTo(t, t.at)[0].id);
    return arrive(t, { verse: LUKE, label: 'Luke 1:31', open: { mode: 'verse', verse: LUKE }, via: { arc: 9 } },
      { verse: ISA_7_14, label: 'Isaiah 7:14' });
  };
  const refs = (el, sel) => [...el.querySelectorAll(sel)].map((x) => x.textContent);

  it('the bar stands over the scroll from the second verse on: the verse before, and the path with its count', () => {
    const journey = journeyOf(walked([ISA_7_14, 'Isaiah 7:14'], [MATT, 'Matthew 1:23', ARC]));
    const { panel, byLabel, props } = mount({ detail: verse(MATT), journey });
    const bar = panel.querySelector('.sw-pbar');
    expect(bar.parentElement, 'outside the scroll: pinned').toBe(panel);
    expect(panel.getAttribute('data-trail')).toBe('1');
    const back = byLabel(/^Back to Isaiah 7:14$/)[0];
    expect(back.textContent).toBe('Isaiah 7:14');
    fireEvent.click(back);
    expect(journey.back).toHaveBeenCalledTimes(1);
    const path = byLabel(/^Your path, 2 verses$/)[0];
    expect(path.textContent).toBe('Your path · 2');
    fireEvent.click(path);
    expect(props.openPanel).toHaveBeenCalledWith({ mode: 'path' });
  });

  it('no bar at the first verse, nor on My Web, nor over the List; over another card it is the way back to the verse', () => {
    const one = journeyOf(arrive(EMPTY_TRAIL, { verse: ISA_7_14, label: 'Isaiah 7:14', open: { mode: 'verse', verse: ISA_7_14 } }));
    expect(mount({ detail: verse(ISA_7_14), journey: one }).panel.querySelector('.sw-pbar')).toBeNull();
    cleanup();
    const two = journeyOf(walked([ISA_7_14, 'Isaiah 7:14'], [MATT, 'Matthew 1:23', ARC]));
    expect(mount({ detail: verse(MATT), journey: two, mode: 'personal' }).panel.querySelector('.sw-pbar')).toBeNull();
    expect(pathBarOver(two, 'canonical', null, null, true)).toBeNull();
    cleanup();
    // a line tapped on the way: even one verse is somewhere to go back to
    const { byLabel } = mount({ detail: { ...arcOf(ARC), far: 'to' }, journey: one });
    fireEvent.click(byLabel(/^Back to Isaiah 7:14$/)[0]);
    expect(one.back).toHaveBeenCalledTimes(1);
  });

  it('the list: numbered from the start, where the reader is said in words, a fork closed at the verse it left', () => {
    const t = forked(), journey = journeyOf(t);
    const { panel, props, rerender } = mount({ detail: { kind: 'path' }, journey });
    expect(panel.getAttribute('data-mode')).toBe('path');
    expect(panel.querySelector('.sw-pbar-title').textContent).toBe('Your path');
    expect(refs(panel, '.sw-stops > li > .sw-stop-n')).toEqual(['1', '2']);
    expect(refs(panel, '.sw-stops > li > .sw-vr-box > .sw-vr-head .sw-vr-ref')).toEqual(['Isaiah 7:14', 'Luke 1:31']);
    expect(refs(panel, '.sw-vr.is-here .sw-vr-note')).toEqual(['You are here']);
    // the way taken and left: one line where it left, its verses behind it
    const side = panel.querySelector('.sw-stops > li .sw-side');
    expect(side.closest('.sw-stops > li').querySelector('.sw-vr-ref').textContent).toBe('Isaiah 7:14');
    const toggle = side.querySelector('.sw-side-head');
    expect(toggle.textContent).toBe('Side path: Matthew 1:23 › John 3:16');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(side.querySelector('.sw-vr')).toBeNull();
    fireEvent.click(toggle);
    expect(refs(side, '.sw-vr-ref')).toEqual(['Matthew 1:23', 'John 3:16']);
    // a stop is read in place as every verse is, and its button goes back there
    fireEvent.click(side.querySelectorAll('.sw-vr-head')[1]);
    const john = t.stops.find((s) => s.verse === JOHN_3_16);
    expect(props.onStop).toHaveBeenLastCalledWith(john.id);
    expect(journey.go).not.toHaveBeenCalled();
    rerender(<WebPanel {...props} pathStop={john.id} />);
    const open = panel.querySelector('.sw-side .sw-vr.is-open');
    expect(open.querySelector('.sw-vr-full').textContent).toBe('TEXT john 3:16');
    fireEvent.click(open.querySelector('.sw-vr-go'));
    expect(open.querySelector('.sw-vr-go').textContent).toBe('Go back here');
    expect(journey.go).toHaveBeenCalledWith(john.id);
  });

  it('a stop opened from the web opens the side path that holds it', () => {
    const t = forked(), john = t.stops.find((s) => s.verse === JOHN_3_16);
    const { panel } = mount({ detail: { kind: 'path' }, journey: journeyOf(t), pathStop: john.id });
    expect(panel.querySelector('.sw-side-head').getAttribute('aria-expanded')).toBe('true');
    expect(panel.querySelector('.sw-side .sw-vr.is-open .sw-vr-ref').textContent).toBe('John 3:16');
    // closing the side path closes the stop with it
    fireEvent.click(panel.querySelector('.sw-side-head'));
  });

  it('what lies past where the reader is stays on the list, after "You are here"', () => {
    let t = walked([ISA_7_14, 'Isaiah 7:14'], [MATT, 'Matthew 1:23', ARC], [JOHN_3_16, 'John 3:16', 7]);
    t = moveTo(t, chainTo(t, t.at)[1].id);
    const { panel } = mount({ detail: { kind: 'path' }, journey: journeyOf(t) });
    expect([...panel.querySelectorAll('.sw-stops > li')].map((li) => /is-(way|here|ahead)/.exec(li.className)[1])).toEqual(['way', 'here', 'ahead']);
  });

  it('earlier paths are listed at the foot, each from its first verse to its last, and taken up again by it', () => {
    let t = walked([ISA_7_14, 'Isaiah 7:14'], [MATT, 'Matthew 1:23', ARC]);
    const end = t.at;
    t = arrive({ ...t, at: -1 }, { verse: GEN, label: 'Genesis 1:1', open: { mode: 'verse', verse: GEN } });
    const { panel, props } = mount({ detail: { kind: 'path' }, journey: journeyOf(t) });
    const row = panel.querySelector('.sw-earlier .sw-vr-head');
    expect(row.querySelector('.sw-vr-ref').textContent).toBe('Isaiah 7:14 to Matthew 1:23');
    expect(row.querySelector('.sw-vr-text').textContent).toBe('2 verses');
    fireEvent.click(row);
    expect(props.onPath).toHaveBeenCalledWith(end);
  });

  it('Start a new path keeps this one; Clear asks a second tap', () => {
    const journey = journeyOf(forked());
    const { byText, props } = mount({ detail: { kind: 'path' }, journey });
    fireEvent.click(byText(/^Start a new path$/)[0]);
    expect(journey.leave).toHaveBeenCalledTimes(1);
    expect(journey.clear).not.toHaveBeenCalled();
    const clear = byText(/^Clear every path$/)[0];
    fireEvent.click(clear);
    expect(journey.clear).not.toHaveBeenCalled();
    expect(clear.textContent).toBe('Tap again to clear');
    fireEvent.click(clear);
    expect(journey.clear).toHaveBeenCalledTimes(1);
    expect(props.onClose).toHaveBeenCalledTimes(2);
    cleanup();
    const plain = mount({ detail: { kind: 'path' }, journey: journeyOf(walked([ISA_7_14, 'Isaiah 7:14'], [MATT, 'Matthew 1:23', ARC])) });
    expect(plain.byText(/^Clear this path$/)).toHaveLength(1);
  });

  it('a path kept by an earlier version, a book and the whole web among its stops, is listed as it was', () => {
    let t = arrive(EMPTY_TRAIL, { verse: 0, label: 'Romans', open: null, span: [0, 100] }, { verse: 15551, label: 'the whole web', open: null, span: [0, g.total] });
    t = arrive(t, { verse: ISA_7_14, label: 'Isaiah 7:14', open: { mode: 'verse', verse: ISA_7_14 } });
    const { panel } = mount({ detail: { kind: 'path' }, journey: journeyOf(t) });
    const names = refs(panel, '.sw-stops > li .sw-vr-ref');
    expect(names).toHaveLength(3);
    expect(names.slice(1)).toEqual(['Romans', 'Isaiah 7:14']);
    expect(panel.querySelectorAll('.sw-stops > li')[1].querySelector('.sw-vr-text'), 'no verse is quoted for a book').toBeNull();
  });

  it('with the panel closed, one button is the way back to the path; another day it says where they left off', () => {
    const t = forked(), journey = journeyOf(t), onPath = vi.fn(), onPut = vi.fn();
    const first = render(<PathPill journey={journey} put={-1} onPut={onPut} onPath={onPath} />);
    expect(first.container.textContent).toBe('Your path · 2');
    fireEvent.click(first.container.querySelector('button'));
    expect(onPath).toHaveBeenCalledTimes(1);
    cleanup();
    const later = journeyOf({ ...t, at: -1 }, t.at);
    const { container, rerender } = render(<PathPill journey={later} put={-1} onPut={onPut} onPath={onPath} />);
    expect(container.textContent).toBe('Where you left off: Luke 1:31');
    fireEvent.click(container.querySelector('button'));
    expect(later.go).toHaveBeenCalledWith(t.at, { mode: 'path' });
    fireEvent.click(container.querySelector('[aria-label="Put this away"]'));
    expect(onPut).toHaveBeenCalledWith(t.at);
    rerender(<PathPill journey={later} put={t.at} onPut={onPut} onPath={onPath} />);
    expect(container.textContent).toBe('');
    rerender(<PathPill journey={journeyOf(EMPTY_TRAIL)} put={-1} onPut={onPut} onPath={onPath} />);
    expect(container.textContent, 'no path yet: nothing said').toBe('');
  });
});

/* s27.2 (idea sweep 2026-10-22): a study citation on show loads the Bible Studies for its quote; a
   failed load (loadBibleStudies resolves false) left the quote missing for good, with no way to ask
   again. It now says so and offers Try again, which loads them again and clears the note. */
describe('a study citation whose Bible Studies fail to load', () => {
  let savedStudies;
  beforeEach(() => { savedStudies = window.BIBLE_STUDIES; delete window.BIBLE_STUDIES; });
  afterEach(() => { window.BIBLE_STUDIES = savedStudies; delete window.loadBibleStudies; });

  it('says the study text did not load, and Try again loads it again', async () => {
    const edge = g.votEdges.find((e) => e.studyId);
    expect(edge, 'the graph carries a study citation').toBeTruthy();
    const load = vi.fn(async () => false);
    window.loadBibleStudies = load;
    const { panel } = mount({ detail: found({ kind: 'verse', verse: edge.v }) });
    await act(async () => {});
    expect(load).toHaveBeenCalledTimes(1);
    fireEvent.click(panel.querySelector('.sw-sec-cited .sw-sec-toggle'));
    const retry = [...panel.querySelectorAll('.sw-cite-failed button')];
    expect(retry.map((b) => b.textContent)).toEqual(['Try again']);
    load.mockImplementation(async () => { window.BIBLE_STUDIES = savedStudies; return true; });
    await act(async () => { fireEvent.click(retry[0]); });
    expect(load).toHaveBeenCalledTimes(2);
    expect(panel.querySelector('.sw-cite-failed')).toBeNull();
  });
});

describe('group mode: a chapter', () => {
  it('the verses its threads go to, strongest first, each saying where it leaves from; an open one reads both; then "Zoom to <chapter>"', () => {
    const ci = g.chapterOfVerse[ISA_7_14];
    const { panel, byText, props, rerender } = mount({ detail: found({ kind: 'chapter', chapterIndex: ci }) });
    expect(panel.getAttribute('data-mode')).toBe('group');
    expect(panel.querySelector('.sw-panel-over').textContent).toBe('Chapter');
    expect(panel.querySelector('.sw-panel-title').textContent).toBe('Isaiah 7');
    const all = pm.rangeModel(g, found({ kind: 'chapter', chapterIndex: ci }).lo, found({ kind: 'chapter', chapterIndex: ci }).hi, 'famous').threads.rows;
    expect(panel.querySelector('.sw-vlist-title').textContent).toBe('Connected verses, ' + all.length);
    const li = [...panel.querySelectorAll('.sw-vlist .sw-vr')];
    expect(li).toHaveLength(Math.min(all.length, ROWS_SHOWN));
    expect(li[0].querySelector('.sw-vr-ref').textContent).toBe('Matthew 1:23');
    for (const x of li) expect(x.querySelector('.sw-vr-note').textContent).toMatch(/^from 7:\d+$/);
    rerender(<WebPanel {...props} row={all[0].index} />);
    expect(panel.querySelector('.sw-vr.is-open .sw-vr-from').textContent).toBe('Isaiah 7:14 TEXT isaiah 7:14');
    expect(panel.querySelector('.sw-open-gold').textContent).toBe('Open Isaiah 7');
    const zoom = byText(/^Zoom to Isaiah 7$/);
    expect(zoom).toHaveLength(1);
    fireEvent.click(zoom[0]);
    expect(props.zoomTo).toHaveBeenCalledWith(ci);
  });

  it('a long list is drawn sixty at a time, and always as far as the row that is open', () => {
    const ci = g.chapterOfVerse[vid('isaiah', 53, 1)];
    const d = found({ kind: 'chapter', chapterIndex: ci });
    const rows = pm.rangeModel(g, d.lo, d.hi, 'famous').threads.rows;
    expect(rows.length).toBeGreaterThan(2 * ROWS_SHOWN);
    const { panel, props, rerender, byText } = mount({ detail: d });
    const drawn = () => panel.querySelectorAll('.sw-vlist .sw-vr').length;
    expect(drawn()).toBe(ROWS_SHOWN);
    fireEvent.click(byText(/^Show 60 more$/)[0]);
    expect(drawn()).toBe(2 * ROWS_SHOWN);
    rerender(<WebPanel {...props} row={rows[2 * ROWS_SHOWN + 4].index} />);
    expect(drawn()).toBe(2 * ROWS_SHOWN + 5);
  });
});

describe('the chooser at overview', () => {
  it('rows strongest first, each lighting its thread, then the zoom row', () => {
    const ids = [ARC, ...pm.threadsFrom(g, ISA_7_14, ISA_7_14, 'famous').ids.slice(0, 4)];
    const choices = ids.map(arcOf).reverse();
    const { panel, byText, props } = mount({ choices });
    expect(panel.classList.contains('sw-choice')).toBe(true);
    expect(panel.querySelector('.sw-panel-title').textContent).toBe('5 threads meet here') // WA5 (w-pick);
    expect(panel.querySelector('.sw-panel-meta').textContent).toBe('In gold on the web.');
    const rows = [...panel.querySelectorAll('.sw-choice-row')];
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => r.querySelector('.sw-row-ref').textContent)).toEqual(strongestFirst(choices).map((c) => ds.connectionTitle(c)));
    fireEvent.focus(rows[0]);
    const strongest = strongestFirst(choices)[0];
    expect(props.lightThreads).toHaveBeenLastCalledWith([strongest.index]);
    fireEvent.click(rows[0]);
    expect(props.onChoose).toHaveBeenCalledWith(strongest);
    expect(byText(/^Zoom to Isaiah 7$/)).toHaveLength(1);
  });

  // ideas audit A10.6: close threads tell apart by their far end's words, not a reference alone
  it('each row quotes its far end: the end away from the tapped chapter, else the later end', () => {
    const ids = [ARC, ...pm.threadsFrom(g, ISA_7_14, ISA_7_14, 'famous').ids.slice(0, 4)];
    const choices = ids.map(arcOf);
    const quotes = (p) => [...p.querySelectorAll('.sw-choice-row .sw-row-quote')].map((q) => q.textContent);
    const isaiah7 = g.chapterOfVerse[ISA_7_14];
    const tapped = mount({ choices, choiceChapter: isaiah7 });
    expect(quotes(tapped.panel)).toHaveLength(5);
    // WA5 (w-pick): the words alone (the row's title names both ends)
    for (const q of quotes(tapped.panel)) expect(q, 'the end away from Isaiah 7').not.toMatch(/^TEXT isaiah 7:/);
    for (const q of quotes(tapped.panel)) expect(q).toMatch(/^TEXT \S+ \d+:\d+$/);
    cleanup();
    const untapped = mount({ choices });
    const later = strongestFirst(choices).map((c) => (c.from <= c.to ? c.b : c.a).label);
    expect(quotes(untapped.panel).map((q) => q.replace(/^TEXT \S+ /, ''))).toEqual(later.map((l) => l.replace(/^.* /, '')));
  });

  it('"Zoom to" names the chapter the reader tapped when the tap is known (w3 review)', () => {
    const ids = [ARC, ...pm.threadsFrom(g, ISA_7_14, ISA_7_14, 'famous').ids.slice(0, 4)];
    const { byText, props } = mount({ choices: ids.map(arcOf), choiceChapter: g.chapterOfVerse[JOHN_3_16] });
    expect(byText(/^Zoom to Isaiah 7$/)).toHaveLength(0);
    const zoom = byText(/^Zoom to John 3$/);
    expect(zoom).toHaveLength(1);
    fireEvent.click(zoom[0]);
    expect(props.zoomTo).toHaveBeenCalledWith(g.chapterOfVerse[JOHN_3_16]);
  });

  // w3 review, round 2: a dense crossing listed 4 and read "4 threads close together"
  it('a tap that found more threads than it lists says these are the nearest', () => {
    const ids = [ARC, ...pm.threadsFrom(g, ISA_7_14, ISA_7_14, 'famous').ids.slice(0, 7)];
    const { panel } = mount({ choices: ids.map(arcOf), choiceCut: true });
    expect(panel.querySelectorAll('.sw-choice-row')).toHaveLength(8);
    // WA5 (w-pick): the picture's head; the meta still says these are the nearest
    expect(panel.querySelector('.sw-panel-title').textContent).toBe('8 threads meet here');
    expect(panel.querySelector('.sw-panel-meta').textContent).toBe('The nearest 8, in gold on the web.');
  });

  it('lights nothing on My Web (the reader\'s own links have no lit set)', () => {
    const choices = [arcOf(ARC), arcOf(ARC + 1)];
    const { panel, props } = mount({ choices, mode: 'personal' });
    fireEvent.mouseEnter(panel.querySelector('.sw-row'));
    expect(props.lightThreads).not.toHaveBeenCalled();
    expect(panel.querySelector('.sw-zoom-row')).toBeNull();
  });

  /* My Web's legend ends on the credit as the canon's does (w4); its panel, like the canon's,
     carries none since 2026-10-29 (one small spot, the legend's). */
  it('My Web\'s panel carries no credit line either', () => {
    const choices = [arcOf(ARC), arcOf(ARC + 1)];
    const { panel } = mount({ choices, mode: 'personal' });
    expect(panel.querySelector('.sw-panel-credit')).toBeNull();
  });
});

describe('letter mode', () => {
  it('the verses a letter cites, each with its text, opening its verse in the panel and the reader', () => {
    const d = found({ kind: 'letter', letterKey: 'two/the-lord-comes-nigh' });
    const { panel, byLabel, props } = mount({ detail: d });
    expect(panel.getAttribute('data-mode')).toBe('letter');
    expect(panel.querySelector('.sw-panel-over').textContent).toBe('In the Volumes');
    expect(panel.querySelector('.sw-panel-title').textContent).toBe(d.title);
    const rows = [...panel.querySelectorAll('.sw-row')];
    expect(rows.length).toBe(pm.letterRows(g, 'two/the-lord-comes-nigh').length);
    const matt = rows.find((r) => r.querySelector('.sw-row-ref').textContent === 'Matthew 1:23');
    expect(matt.querySelector('.sw-row-text').textContent).toBe('TEXT matthew-plain 1:23');
    fireEvent.click(matt.querySelector('.sw-row-main'));
    expect(props.openPanel).toHaveBeenCalledWith({ mode: 'verse', verse: expect.any(Number) }, { back: true });
    fireEvent.click(byLabel(/^Open in reader: Matthew 1:23$/)[0]);
    expect(props.onOpen).toHaveBeenCalledWith(expect.objectContaining({ bookId: 'matthew-plain', chapter: 1, verse: 23 }));
  });

  it('a card opened from another offers the way back to it, without moving the camera', () => {
    const parent = { ...arcOf(ARC), far: 'to' };
    const d = { ...found({ kind: 'letter', letterKey: 'two/the-lord-comes-nigh' }), parent };
    const { byText, props } = mount({ detail: d });
    const back = byText(/Back to Isaiah 7:14 ↔ Matthew 1:23/);
    expect(back).toHaveLength(1);
    fireEvent.click(back[0]);
    expect(props.onChoose).toHaveBeenCalledWith(parent, { frame: false });
  });
});

describe('Nearby (list mode) and the focus law', () => {
  it('the list keeps its hooks, and the panel takes focus without trapping it', () => {
    const before = document.createElement('button');
    document.body.appendChild(before);
    before.focus();
    const items = [arcOf(ARC), arcOf(ARC + 1)];
    const r = mount({ listOpen: true, listItems: items, lensOn: true });
    const { panel } = r;
    expect(panel.classList.contains('sw-list')).toBe(true);
    expect(panel.getAttribute('data-lens-on')).toBe('1');
    expect(panel.querySelectorAll('.sw-choice-row')).toHaveLength(2);
    expect(document.activeElement).toBe(panel);
    const last = [...panel.querySelectorAll('button')].at(-1);
    last.focus();
    expect(fireEvent.keyDown(last, { key: 'Tab' }), 'no trap: Tab is not cancelled').toBe(true);
    r.unmount();
    expect(document.activeElement, 'closing hands focus back').toBe(before);
    before.remove();
  });

  it('an empty My Web list says so', () => {
    const { panel } = mount({ listOpen: true, listItems: [], mode: 'personal' });
    expect(panel.querySelector('.sw-list-empty').textContent).toBe('You have no links on the web yet.');
  });
});

/* Exits mode: a chip of a "+n" pill's fan (exits.js), on the Isaiah 53 deep frame (s06b, PC), its cell
   the first twelve verses of Isaiah 54. */
describe("exits mode: a fan chip's lines, by the book they go to", () => {
  const V = { W: 1600, H: 900, DPR: 1 };
  const F = webFrame(V, false);
  const camX = vid('isaiah', 53, 1) + 13.3, ppv = (V.W / g.total) * 208.8;
  const set = frameSetAt(g, 'famous', V.W, F.base, geo.squashFactor(F.ceil, V.W), camX, 0, ppv, 1);
  const cell = { lo: vid('isaiah', 54, 1), hi: vid('isaiah', 54, 12) };
  const fan = fanGroups(g, exitCensus(g, set, V.W, cell), 5);
  const grp = fan.right.concat(fan.left).sort((a, b) => b.count - a.count)[0];
  const ids = exitIds(g, set, V.W, grp.side, grp.lo, grp.hi, cell);
  const detail = { kind: 'exits', key: 'c' + cell.lo + '-' + cell.hi + ':' + grp.side[0] + ':' + grp.lo + '-' + grp.hi,
    label: grp.title, side: grp.side, books: [grp.lo, grp.hi], cell, area: { label: areaLabel(g, cell.lo, cell.hi), ...cell }, ids };

  it("the words: 'Leaving the view', the books with the side's arrow, the count from the cell", () => {
    expect(grp.count).toBeGreaterThan(1);
    const w = ds.exitsWords(detail);
    expect(w.over).toBe('Leaving the view');
    expect(w.title).toBe(grp.side === 'left' ? '\u2039 ' + grp.title : grp.title + ' \u203a');
    expect(w.meta).toBe(ids.length + ' connections from Isaiah 54:1-12');
    expect(w.summary).toBe(ids.length + ' connections from Isaiah 54:1-12 go to ' + grp.title + '.');
    expect(w.title + w.meta, 'ASCII hyphens').not.toMatch(/[\u2013\u2014]/);
    expect(ds.sheetEyebrow(detail)).toBe('Leaving the view');
    expect(ds.summaryOf(detail)).toBe(w.summary);
    expect(ds.exitsWords({ ...detail, ids: [ids[0]] }).summary).toMatch(/^1 connection from .* goes to /);
  });

  it('exitsModel: strongest first, the near end the one in the cell, the far end in the chip\'s books', () => {
    const m = pm.exitsModel(g, detail);
    expect(m.threads.rows.length, "the chip's count is the panel's").toBe(grp.count);
    expect(m.zoom).toBe(g.chapterOfVerse[cell.lo]);
    const votes = m.threads.rows.map((r) => r.votes);
    expect(votes).toEqual([...votes].sort((a, b) => b - a));
    for (const r of m.threads.rows) {
      const book = g.chapters[g.chapterOfVerse[r.otherVerse]][0];
      expect(book >= grp.lo && book <= grp.hi, r.other.label + ' in the chip').toBe(true);
      expect(r.hereVerse >= cell.lo && r.hereVerse <= cell.hi).toBe(true);
    }
  });

  it('the panel: its head, the chip\'s count over its verses, each read in place and gone to by its button', () => {
    const first = pm.exitsModel(g, detail).threads.rows[0];
    const { panel, props } = mount({ detail, row: first.index });
    expect(modeOfDetail(detail)).toBe('exits');
    expect(subjectKey('exits', detail, null)).toBe('x:' + detail.key);
    expect(panel.getAttribute('data-mode')).toBe('exits');
    expect(panel.querySelector('.sw-panel-over').textContent).toBe('Leaving the view');
    expect(panel.querySelector('.sw-panel-title').textContent).toBe(ds.exitsWords(detail).title);
    expect(panel.querySelector('.sw-vlist-title').textContent).toBe('Connected verses, ' + grp.count);
    expect(panel.querySelectorAll('.sw-vlist .sw-vr')).toHaveLength(Math.min(grp.count, ROWS_SHOWN));
    fireEvent.click(panel.querySelector('.sw-vr.is-open .sw-vr-go'));
    expect(props.followRow).toHaveBeenCalledWith(expect.objectContaining({ index: first.index, hereVerse: first.hereVerse }));
  });

  // the curtain round's held pill tap (built 2026-10-29): a column's pill is "Where its lines go"
  it("a pill's column: 'Where its threads go', its label, its count, every line in the cell", () => {
    const all = Int32Array.from(fan.right.concat(fan.left).flatMap((x) => Array.from(exitIds(g, set, V.W, x.side, x.lo, x.hi, cell))));
    const col = { kind: 'exits', key: 'cell:' + cell.lo + '-' + cell.hi, label: 'Isaiah 54:1-12', side: null, books: null,
      cell, area: { label: 'Isaiah 54:1-12', ...cell }, ids: all };
    const w = ds.exitsWords(col);
    expect(w).toEqual({ over: 'Where its threads go', title: 'Isaiah 54:1-12', meta: all.length + ' connections',
      summary: 'Isaiah 54:1-12, ' + all.length + ' connections, by where they go.' });
    const { panel } = mount({ detail: col });
    expect(panel.querySelector('.sw-panel-over').textContent).toBe('Where its threads go');
    expect(panel.querySelector('.sw-vlist-title').textContent).toBe('Connected verses, ' + all.length.toLocaleString());
  });
});
