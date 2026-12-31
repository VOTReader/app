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
import { NO_FILTERS, filterMasks, newTestamentStart } from '../../utils/scripture-web/filters.js';
import { prophecySet } from '../../utils/scripture-web/frame-set.js';
import { WebPanel, cardOnWay, modeOfDetail, subjectKey, CITED_SHOWN } from './web-panel.jsx';
import { PathPill, pathBarOver, pathText } from './path-view.jsx';
import { ORDER_FROM, ROWS_SHOWN } from './verse-rows.jsx';
import { arrive, moveTo, stopOf, chainTo, pathTree, EMPTY_TRAIL } from './use-journey.js';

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
const ctx = { g, density: 'famous' };
const found = (f) => ds.describeFound(f, ctx);
const arcOf = (i) => found({ kind: 'arc', hit: { index: i, from: g.from[i], to: g.to[i], votes: g.votes[i] } });

let saved;
beforeEach(() => {
  saved = { r: globalThis.resolveVerseText };
  globalThis.resolveVerseText = (ep) => 'TEXT ' + ep.bookId + ' ' + ep.chapter + ':' + ep.verse;
});
afterEach(() => {
  cleanup();
  globalThis.resolveVerseText = saved.r;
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
    listOpen: false, listItems: [], lensOn: false, detail: null, way: [],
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
    const shelf = (rail, lo, hi) => ({ kind: 'shelf', shelf: { rail, lo, hi }, rows: [] });
    expect(subjectKey('shelf', shelf(0, 0, 30))).not.toBe(subjectKey('shelf', shelf(1, 0, 30)));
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
      expect(more.getAttribute('aria-label')).toMatch(/^More of \S/);
      fireEvent.click(more);
      expect(more.getAttribute('aria-label')).toMatch(/^Less of \S/);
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

  // they were named "Open <title> where it cites …" and "The verses of <title>": "tap Open letter" found nothing for a voice
  it('each button of a letter is named beginning with the words it shows', () => {
    const { panel, rerender, props } = mount({ detail: detail() });
    const check = () => [...panel.querySelectorAll('.sw-act[aria-label]')].map((b) => {
      expect(b.getAttribute('aria-label').startsWith(b.textContent), b.getAttribute('aria-label') + ' / ' + b.textContent).toBe(true);
      return b.textContent;
    });
    expect(new Set(check())).toEqual(new Set(['Open in reader', 'Go to this verse', 'Open letter', 'Open study', 'Verses it cites', 'Its verses']));
    rerender(<WebPanel {...props} detail={found({ kind: 'letter', letterKey: 'two/the-lord-comes-nigh' })} />);
    expect(check()).toContain('Open letter');
  });

  // On the card of John 3:16-18 a letter that cites verse 16 alone said nothing, and the one that cites all three said so
  it('on a passage a letter says what it cites, unless it is that very passage', () => {
    const { panel } = mount({ detail: found({ kind: 'verse', verse: JOHN_3_16, verseEnd: JOHN_3_16 + 2 }) });
    fireEvent.click(panel.querySelector('.sw-sec-cited .sw-sec-toggle'));
    const more = panel.querySelector('.sw-sec-cited .sw-more');
    if (more) fireEvent.click(more);
    const cites = pm.verseModel(g, JOHN_3_16, { verseEnd: JOHN_3_16 + 2 }).cited.map((c) => c.cites);
    expect(cites).toContain('John 3:16');
    expect([...panel.querySelectorAll('.sw-cite-source')].map((x) => (/cites (.*)$/.exec(x.textContent) || ['', 'John 3:16-18'])[1])).toEqual(cites);
  });

  // matthew-10: the Matthew study sets letters beside a verse they do not cite, and the panel said "cites" of them
  it('a letter the study set beside the verse is its study note, never "cites"', () => {
    const { panel } = mount({ detail: found({ kind: 'verse', verse: vid('matthew-plain', 24, 30) }) });
    const toggle = panel.querySelector('.sw-sec-cited .sw-sec-toggle');
    expect(toggle.getAttribute('aria-label')).toMatch(/^In the Volumes · \d+$/);
    fireEvent.click(toggle);
    const more = panel.querySelector('.sw-sec-cited .sw-more');
    if (more) fireEvent.click(more);
    const notes = [...panel.querySelectorAll('.sw-cite')].map((c) => c.querySelector('.sw-cite-source').textContent).filter((t) => /study note/.test(t));
    expect(notes.length).toBeGreaterThan(3);
    expect(notes.filter((t) => /cites/.test(t))).toEqual([]);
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

  it('the way back finds a card where it was left, with what was open in it; a card gone on to starts at its top', () => {
    const from = found({ kind: 'verse', verse: ISA_7_14 }), to = found({ kind: 'verse', verse: JOHN_3_16 });
    const { panel, rerender, props } = mount({ detail: from });
    const body = panel.querySelector('.sw-panel-body');
    let y = 0;
    Object.defineProperty(body, 'scrollTop', { configurable: true, get: () => y, set: (v) => { y = v; } });
    const cited = () => panel.querySelector('.sw-sec-toggle').getAttribute('aria-expanded');
    expect(cited()).toBe('false');
    fireEvent.click(panel.querySelector('.sw-sec-toggle'));
    y = 400;
    fireEvent.scroll(body);
    rerender(<WebPanel {...props} detail={to} />);
    expect(y, 'the next verse').toBe(0);
    rerender(<WebPanel {...props} detail={from} />);
    expect(y, 'back').toBe(400);
    expect(cited()).toBe('true');
    expect(panel.getAttribute('data-scrolled')).toBe('1');
  });

  it('the way back to a card with a row open leaves the reader where they read, or shows the row if they were at it', () => {
    const first = pm.threadsFrom(g, JOHN_3_16, JOHN_3_16, 'famous').rows[0], shown = vi.fn(), was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () { shown(this.className); };
    try {
      for (const [past, want] of /** @type {[boolean, number][]} */ ([[true, 0], [false, 1]])) {
        cleanup();
        const way = [], at = { detail: found({ kind: 'verse', verse: JOHN_3_16 }), row: first.index, way };
        const left = mount(at), body = left.panel.querySelector('.sw-panel-body'), open = left.panel.querySelector('.sw-vr.is-open');
        body.getBoundingClientRect = () => new DOMRect(0, 100, 300, 500);
        open.getBoundingClientRect = () => new DOMRect(0, past ? -900 : 150, 300, 200);
        fireEvent.scroll(body);
        left.unmount();
        shown.mockClear();
        mount(at);
        expect(shown.mock.calls.filter(([c]) => /is-open/.test(c)).length > 0, past ? 'left past it' : 'left at it').toBe(want > 0);
      }
    } finally { Element.prototype.scrollIntoView = was; }
  });

  it('the way: one step back is a way back, over a line looked at in between too; any other card is new', () => {
    /** @type {any[]} */
    const way = [];
    const at = (key, top) => { const c = cardOnWay(way, key); const was = c.top; if (top) c.top = top; return was; };
    at('l:one', 300);
    expect(at('l:one'), 'the same card, drawn again').toBe(300);
    expect(at('verse:1', 90)).toBe(0);
    expect(at('arc:7')).toBe(0);
    expect(at('verse:1'), 'over a line').toBe(90);
    expect(at('l:one')).toBe(300);
    expect(at('verse:1'), 'gone on to again: from its top').toBe(0);
    at('verse:2');
    expect(at('l:one'), 'not a step back').toBe(0);
  });

  it('a card opened from another card shows its Back link', () => {
    const { panel } = mount({ detail: Object.assign(detail(), { parent: found({ kind: 'verse', verse: ISA_7_14 }) }) });
    const back = panel.querySelector('.sw-back-link');
    expect(back.getAttribute('aria-label')).toBe('Back to Isaiah 7:14');
    expect(back.textContent, 'as the bar says it').toBe('Isaiah 7:14');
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
    expect(panel.querySelector('.sw-vlist-title').textContent).toBe('Connected verses · 48');
    expect([...panel.querySelectorAll('.sw-vlist-title .sw-dot-item')].map((el) => el.lastChild.textContent), 'it breaks between the two alone').toEqual(['Connected verses', '48']);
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
  // the app draws again as the chosen Bible lands: the list turned to it, and the verse over it stayed the NKJV's as long as the card was up
  it('when the chosen Bible lands, the verse turns to it with its list', () => {
    const W = /** @type {any} */ (window);
    const { props, panel, rerender } = mount({ detail: found({ kind: 'verse', verse: JOHN_3_16 }), translation: 'kjv' });
    const words = () => [panel.querySelector('.sw-verse-text').textContent, panel.querySelector('.sw-vr-text').textContent.slice(0, 4)];
    expect(words(), 'PRECONDITION: its file is on the way').toEqual(['TEXT john 3:16', 'TEXT']);
    try {
      const verses = Array.from({ length: 180 }, (_, i) => ({ n: i + 1, text: 'KJV ' + (i + 1) }));   // the whole of it: every verse of every chapter
      W.BIBLE_KJV = new Proxy({}, { get: () => new Proxy({}, { get: () => verses }) });
      rerender(<WebPanel {...props} />);
      expect(words()).toEqual(['KJV 16', 'KJV ']);
    } finally { delete W.BIBLE_KJV; }
  });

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

  // it said "with these filters" to a reader who had set none: 4 verses in 10 have no thread at all
  it('a verse with no threads says so; filters are named only where the strength leaves some out', () => {
    const threads = (v, density) => pm.threadsFrom(g, v, v, density).ids.length;
    const bare = vid('1chronicles', 1, 22);
    expect(threads(bare, 'famous')).toBe(0);
    const all = mount({ detail: { kind: 'verse', verse: bare } });
    expect(all.panel.textContent).toContain('No connections here.');
    expect(all.panel.textContent).not.toContain('filters');
    cleanup();
    let weak = 0;
    while (!threads(weak, 'famous') || threads(weak, 'essential')) weak++;
    const cut = mount({ detail: { kind: 'verse', verse: weak }, density: 'essential' });
    expect(cut.panel.textContent).toContain('No connections here with these filters.');
  });

  /* With Old to Old on, John 3:16's card listed its 48 verses beside a web that lit none of them. */
  describe('with filters on', () => {
    const masksOf = (/** @type {any} */ f) => filterMasks(g, { ...NO_FILTERS, ...f }, prophecySet(g));
    const count = (panel) => panel.querySelector('.sw-vlist-title').textContent.split(' · ')[1];
    const rows = pm.threadsFrom(g, JOHN_3_16, JOHN_3_16).rows;
    const button = (panel) => [...panel.querySelectorAll('.sw-vlist > .sw-more')].map((b) => b.textContent);

    it('it lists what they leave, says of how many, lights those, and shows the rest at a tap', () => {
      const masks = masksOf({ testament: 'on' }), nt = newTestamentStart(g);
      const old = rows.filter((r) => r.otherVerse < nt);
      const { panel, props } = verses({ masks });
      expect(old.length).toBeGreaterThan(0);
      expect(old.length).toBeLessThan(48);
      expect(count(panel)).toBe(old.length + ' of 48');
      expect(heads(panel).map((h) => h.querySelector('.sw-vr-ref').textContent)).toEqual(old.map((r) => r.other.label));
      expect(props.lightThreads.mock.calls.at(-1)[0]).toEqual(old.map((r) => r.index));
      expect(button(panel)).toEqual(['Show all']);
      fireEvent.click(panel.querySelector('.sw-vlist > .sw-more'));
      expect(count(panel)).toBe('48');
      expect(heads(panel)).toHaveLength(48);
      expect(props.lightThreads.mock.calls.at(-1)[0]).toHaveLength(48);
      expect(button(panel)).toEqual(['Show fewer']);
      fireEvent.click(panel.querySelector('.sw-vlist > .sw-more'));
      expect(count(panel)).toBe(old.length + ' of 48');
    });

    it('"Show all" stands when more of its citations are shown too', () => {
      const masks = masksOf({ testament: 'on' }), weak = rows.find((r) => r.otherVerse >= newTestamentStart(g));
      const { panel, props, rerender } = verses({ masks });
      fireEvent.click(panel.querySelector('.sw-vlist > .sw-more'));
      expect(count(panel)).toBe('48');
      if (!panel.querySelector('.sw-sec-cited .sw-more')) fireEvent.click(panel.querySelector('.sw-sec-cited .sw-sec-toggle'));
      fireEvent.click(panel.querySelector('.sw-sec-cited .sw-more'));
      rerender(<WebPanel {...props} row={weak.index} />);   // a row the filter hides is opened
      expect(count(panel)).toBe('48');
      expect(props.onRow).not.toHaveBeenCalled();
    });

    it('none left: it says so, with the way to them; a new filter is followed, "Show all" or not', () => {
      const { panel, props, rerender } = verses({ masks: masksOf({ testament: 'oo' }) });
      expect(count(panel)).toBe('0 of 48');
      expect(panel.textContent).toContain('No connections here with these filters.');
      fireEvent.click(panel.querySelector('.sw-vlist > .sw-more'));
      expect(heads(panel)).toHaveLength(48);
      rerender(<WebPanel {...props} masks={masksOf({ testament: 'nn' })} />);
      expect(count(panel)).toMatch(/^\d+ of 48$/);
      rerender(<WebPanel {...props} masks={null} />);
      expect(count(panel)).toBe('48');
      expect(button(panel), 'nothing hidden: nothing to show').toEqual([]);
    });

    it('the Filters sheet\'s Strength hides as its filters do', () => {
      const { panel } = verses({ density: 'essential' });
      expect(count(panel)).toBe(pm.threadsFrom(g, JOHN_3_16, JOHN_3_16, 'essential').rows.length + ' of 48');
      expect(button(panel)).toEqual(['Show all']);
    });

    it('come from a passage, a line of any of its verses says so, filtered or not', () => {
      const rows = pm.threadsFrom(g, JOHN_3_16, JOHN_3_16, 'famous').rows, from = rows[1].otherVerse;
      const t = arrive(arrive(EMPTY_TRAIL, { verse: from - 1, label: 'a passage', open: { mode: 'verse', verse: from - 1, verseEnd: from + 1 } }),
        { verse: JOHN_3_16, label: 'John 3:16', open: { mode: 'verse', verse: JOHN_3_16 }, via: { arc: rows[1].index } }, { verse: from, label: '' });
      const notes = (/** @type {any} */ p) => heads(p).map((h) => (h.querySelector('.sw-vr-note') || { textContent: '' }).textContent);
      expect(notes(verses({ journey: journeyOf(t) }).panel)[1]).toBe('you came from here');
      cleanup();
      const { panel } = verses({ masks: masksOf({ testament: 'oo' }), journey: journeyOf(t) });
      expect(heads(panel).map((h) => h.querySelector('.sw-vr-ref').textContent)).toContain(rows[1].other.label);
      expect(new Set(notes(panel))).toEqual(new Set(['you came from here']));
    });

    it('the verse the reader came from is listed whatever they hide', () => {
      const from = rows[1];
      const t = walked([from.otherVerse, from.other.label], [JOHN_3_16, 'John 3:16', from.index]);
      const { panel, props } = verses({ masks: masksOf({ testament: 'oo' }), journey: journeyOf(t) });
      expect(count(panel)).toBe('1 of 48');
      expect(heads(panel)[0].querySelector('.sw-vr-note').textContent).toBe('you came from here');
      expect(props.lightThreads.mock.calls.at(-1)[0]).toEqual([from.index]);
    });

    it('a filter closes the row it hides, and leaves one it keeps', () => {
      const nt = newTestamentStart(g), weak = rows.find((r) => r.otherVerse < nt), near = rows.find((r) => r.otherVerse >= nt);
      const masks = masksOf({ testament: 'on' });
      const { props, rerender } = verses({ row: weak.index });
      rerender(<WebPanel {...props} row={weak.index} masks={masks} />);
      expect(props.onRow).not.toHaveBeenCalled();
      cleanup();
      const two = verses({ row: near.index });
      two.rerender(<WebPanel {...two.props} row={near.index} masks={masks} />);
      expect(two.props.onRow).toHaveBeenLastCalledWith(-1);
    });

    it('a prophecy that is a thread too is listed under "Prophecy fulfilled", which keeps no thread', () => {
      const { panel } = mount({ detail: found({ kind: 'verse', verse: ISA_7_14 }), masks: masksOf({ prophecy: true }) });
      // Isaiah 7:14's three prophecies: two are no thread, John 1:14 is one
      expect(heads(panel).map((h) => h.querySelector('.sw-vr-ref').textContent).sort()).toEqual(['John 1:14', 'Matthew 1:18', 'Matthew 1:22-23']);
    });
  });

  it('on My Web a change of density lights nothing (no lit set there)', () => {
    const { props, rerender } = mount({ detail: detail(), mode: 'personal' });
    rerender(<WebPanel {...props} density="essential" />);
    expect(props.lightThreads).not.toHaveBeenCalled();
  });

  // 1 Corinthians 13:1-13, opened first thing: five of its verses said "on your path"
  it('a passage says nothing of its own verses: nobody has walked to them', () => {
    const first = g.chapters.find((c) => g.books[c[0]].id === '1corinthians' && c[1] === 13)[2], last = first + 12;
    const stop = { verse: first, label: '1 Corinthians 13:1-13', open: { mode: 'verse', verse: first, verseEnd: last } };
    const notes = (/** @type {any} */ t) => { const { panel } = mount({ detail: found({ kind: 'verse', verse: first, verseEnd: last }), journey: journeyOf(t) }); const all = heads(panel).map((h) => (h.querySelector('.sw-vr-note') || { textContent: '' }).textContent); cleanup(); return all; };
    expect(notes(arrive(EMPTY_TRAIL, stop)).filter((n) => n.includes('on your path'))).toEqual([]);
    // a verse walked to before is still one of the path
    const far = pm.threadsFrom(g, first, last, 'famous').rows.find((r) => r.otherVerse < first || r.otherVerse > last);
    expect(notes(arrive(arrive(arrive(EMPTY_TRAIL, { verse: far.otherVerse, label: '', open: { mode: 'verse', verse: far.otherVerse } }), { verse: 5, label: '', open: { mode: 'verse', verse: 5 } }), stop)).join()).toContain('on your path');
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

  it('Share this path sends each verse on it with its words, and says when it could only copy', async () => {
    const t = forked(), verses = 'Isaiah 7:14\nTEXT isaiah 7:14\n\nLuke 1:31\nTEXT luke 1:31';
    const text = verses + '\n\nhttps://votreader.github.io/app/scripture-web?p=bible:isaiah:7:14&web=verse';
    expect(pathText(g, pathTree(t), 'nkjv', 'share'), 'the side path stays out; one link, to where it begins').toBe(text);
    expect(pathText(g, pathTree(t), 'nkjv', 'copy')).toBe(verses);
    const share = vi.fn(() => Promise.resolve()), was = navigator.share;
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    try {
      const { byText } = mount({ detail: { kind: 'path' }, journey: journeyOf(t) });
      await act(async () => { fireEvent.click(byText(/^Share this path$/)[0]); });
      expect(share).toHaveBeenCalledWith({ text });
    } finally { Object.defineProperty(navigator, 'share', { value: was, configurable: true }); }
    cleanup();
    const plain = mount({ detail: { kind: 'path' }, journey: journeyOf(t) });
    expect(plain.byText(/^Copy this path$/), 'no share sheet here').toHaveLength(1);
  });

  // an in-app browser can hold the clipboard's promise for good: the button said nothing at all (copy-share.js copyNow)
  it('Copy this path says so when the browser never answers', async () => {
    const was = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => new Promise(() => {}) }, configurable: true });
    vi.useFakeTimers();
    try {
      const { byText } = mount({ detail: { kind: 'path' }, journey: journeyOf(forked()) });
      const copy = byText(/^Copy this path$/)[0];
      await act(async () => { fireEvent.click(copy); await vi.advanceTimersByTimeAsync(2100); });
      expect(copy.textContent).toBe('Couldn\u2019t copy it');
    } finally { vi.useRealTimers(); Object.defineProperty(navigator, 'clipboard', { value: was, configurable: true }); }
  });

  it('a stop that is a passage is read whole in the path, and sent whole', () => {
    let t = arrive(EMPTY_TRAIL, { verse: ISA_7_14, label: 'Isaiah 7:14-15', open: { mode: 'verse', verse: ISA_7_14, verseEnd: ISA_7_14 + 1 } });
    t = arrive(t, { verse: MATT, label: 'Matthew 1:23', open: { mode: 'verse', verse: MATT }, via: { arc: ARC } });
    const whole = '14 TEXT isaiah 7:14 15 TEXT isaiah 7:15';
    const { panel } = mount({ detail: { kind: 'path' }, journey: journeyOf(t), pathStop: pathTree(t).rows[0].stop.id });
    expect(panel.querySelector('.sw-vr.is-open .sw-vr-full').textContent).toBe(whole);
    const sent = pathText(g, pathTree(t), 'nkjv', 'share').split('\n\n');
    expect([sent[0], sent.pop()]).toEqual(['Isaiah 7:14-15\n' + whole, 'https://votreader.github.io/app/scripture-web?p=bible:isaiah:7:14&web=verses:2']);
  });

  // The web reads the Hebrew and Greek's readers the NKJV (panel-model.js verseText): a path came out as "John 3:16 (Greek)" over English
  it('a path is sent under the name of the words it holds', () => {
    const said = (/** @type {string} */ translation) => {
      globalThis.StateStore = { get: () => ({ settings: { copyScripture: 'translation', shareScripture: 'translation', translation } }) };
      return pathText(g, pathTree(walked([ISA_7_14, 'Isaiah 7:14'], [JOHN_3_16, 'John 3:16', ARC])), translation, 'copy').split('\n').filter((l) => /\(/.test(l));
    };
    globalThis.BIBLE_BSB = { isaiah: { 7: [{ n: 14, text: 'BSB' }] } };   // no John 3:16 in it, say
    globalThis.BIBLE_KJV = { isaiah: { 7: [{ n: 14, text: 'KJV' }] }, john: { 3: [{ n: 16, text: 'KJV' }] } };
    globalThis._bookTitle = (/** @type {string} */ id) => g.books.find((b) => b.id === id).title;
    globalThis.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'kjv', label: 'KJV' }, { id: 'bsb', label: 'BSB' }, { id: 'orig', label: 'Hebrew & Greek' }];
    try {
      expect(said('orig')).toEqual(['Isaiah 7:14 (NKJV)', 'John 3:16 (NKJV)']);
      expect(said('kjv')).toEqual(['Isaiah 7:14 (KJV)', 'John 3:16 (KJV)']);
      expect(said('bsb'), 'the name once, over the words').toEqual(['Isaiah 7:14 (BSB)', 'John 3:16 (NKJV)']);
      delete globalThis.BIBLE_KJV;
      expect(said('kjv'), 'his Bible could not be loaded: the web reads him the NKJV').toEqual(['Isaiah 7:14 (NKJV)', 'John 3:16 (NKJV)']);
    } finally { delete globalThis.StateStore; delete globalThis._bookTitle; delete globalThis.TRANSLATION_OPTIONS; delete globalThis.BIBLE_BSB; }
  });

  // "Song of Solomon 2:10-" stood over "13" in a narrow card at a large text size
  it('a passage breaks before its verses and not at their hyphen, on the card and in a row', () => {
    const { panel } = mount({ detail: { kind: 'verse', verse: ISA_7_14, verseEnd: ISA_7_14 + 1, label: 'Isaiah 7:14-15' } });
    const kept = (/** @type {string} */ s) => [...panel.querySelectorAll(s)].filter((el) => /\d-\d/.test(el.textContent)).map((el) => (el.querySelector('.ui-nowrap') || {}).textContent);
    expect(kept('.sw-panel-title')).toEqual(['7:14-15']);
    const rows = kept('.sw-vr-ref');
    expect(rows.length, 'PRECONDITION: a passage among the rows').toBeGreaterThan(0);
    expect(rows.every((t) => /^\d+:\d+-[\d:]+$/.test(t))).toBe(true);
  });

  // a screen reader spoke the Reina-Valera with an English voice
  it('the words of a Spanish Bible say they are Spanish, and only those', () => {
    globalThis.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'rvr', label: 'RVR1960', lang: 'es' }, { id: 'orig', label: 'Hebrew & Greek' }];
    const first = pm.threadsFrom(g, JOHN_3_16, JOHN_3_16, 'famous').rows[0];
    const langs = (/** @type {string} */ translation) => {
      cleanup();
      const { panel } = mount({ detail: { kind: 'verse', verse: JOHN_3_16 }, translation, row: first.index });
      return ['.sw-verses .sw-verse-text', '.sw-vr-full'].map((s) => panel.querySelector(s).lang)
        .concat([...panel.querySelectorAll('.sw-vr-ref, .sw-vr-head, .sw-act')].map((el) => el.lang).filter(Boolean));
    };
    try {
      expect(langs('rvr'), 'the Bible is still on its way: the NKJV stands').toEqual(['', '']);
      globalThis.BIBLE_RVR = { john: { 3: [{ n: 16, text: 'Porque de tal manera' }] } };
      expect(langs('rvr'), 'the verse it lacks is lent by the NKJV').toEqual(['es', '']);
      globalThis.BIBLE_RVR[first.other.bookId] = { [first.other.chapter]: [{ n: first.other.verse, text: 'Mas Dios' }] };
      expect(langs('rvr')).toEqual(['es', 'es']);
      expect(langs('nkjv')).toEqual(['', '']);
      expect(langs('orig'), 'the web reads him the NKJV').toEqual(['', '']);
    } finally { delete globalThis.TRANSLATION_OPTIONS; delete globalThis.BIBLE_RVR; }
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

  // a study quotes a verse in several of its sections, one place for the same words: how many places is known only
  // with its text, and the card said 5 at Isaiah 7:14, then 3 (123 verses more did so)
  it('the places are not counted until the study is there, or has failed to come', async () => {
    let done;
    window.loadBibleStudies = vi.fn(() => new Promise((r) => { done = r; }));
    const head = (panel) => { const b = panel.querySelector('.sw-sec-cited .sw-sec-toggle'); return [b.textContent, b.getAttribute('aria-label')]; };
    const card = mount({ detail: found({ kind: 'verse', verse: ISA_7_14 }) });
    expect(head(card.panel)).toEqual(['Cited in the Volumes', 'Cited in the Volumes']);
    await act(async () => { window.BIBLE_STUDIES = savedStudies; done(true); });
    expect(head(card.panel)).toEqual(['Cited in the Volumes3 places', 'Cited in the Volumes · 3']);
    cleanup();
    delete window.BIBLE_STUDIES;
    const cut = mount({ detail: found({ kind: 'verse', verse: ISA_7_14 }) });
    await act(async () => { done(false); });
    expect(head(cut.panel)).toEqual(['Cited in the Volumes5 places', 'Cited in the Volumes · 5']);
  });
});

describe('"Open in reader" on a passage', () => {
  /* It named and marked the first verse alone: from the card of John 3:16-18 the reader lit verse 16. */
  it('opens the whole of it: from its card, a prophecy among the rows, a stop of the path', () => {
    const all = (/** @type {number} */ chapter, /** @type {number} */ verse, /** @type {number} */ verseEnd) => expect.objectContaining({ type: 'bible', chapter, verse, verseEnd });
    const card = mount({ detail: found({ kind: 'verse', verse: JOHN_3_16, verseEnd: JOHN_3_16 + 2 }) });
    fireEvent.click(card.byLabel(/^Open in reader: John 3:16-18$/)[0]);
    expect(card.props.onOpen).toHaveBeenCalledWith(all(3, 16, 18));
    cleanup();
    const birth = pm.threadsFrom(g, ISA_7_14, ISA_7_14, 'famous').rows.find((r) => r.other.label === 'Matthew 1:22-23');
    const row = mount({ detail: found({ kind: 'verse', verse: ISA_7_14 }), row: birth.index });
    fireEvent.click(row.byLabel(/^Open in reader: Matthew 1:22-23$/)[0]);
    expect(row.props.onOpen).toHaveBeenCalledWith(all(1, 22, 23));
    cleanup();
    const matt = { verse: g.to[ARC], label: 'Matthew 1:23', open: { mode: 'verse', verse: g.to[ARC] }, via: { arc: ARC } };
    const t = arrive(arrive(EMPTY_TRAIL, { verse: ISA_7_14, label: 'Isaiah 7:14-15', open: { mode: 'verse', verse: ISA_7_14, verseEnd: ISA_7_14 + 1 } }), matt);
    const path = mount({ detail: { kind: 'path' }, journey: journeyOf(t), pathStop: pathTree(t).rows[0].stop.id });
    fireEvent.click(path.byLabel(/^Open in reader: Isaiah 7:14-15$/)[0]);
    expect(path.props.onOpen).toHaveBeenCalledWith(all(7, 14, 15));
  });
});

describe('group mode: a chapter', () => {
  it('the verses its threads go to, strongest first, each saying where it leaves from; an open one reads both, and all of them lit', () => {
    const ci = g.chapterOfVerse[ISA_7_14];
    const { panel, byText, props, rerender } = mount({ detail: found({ kind: 'chapter', chapterIndex: ci }) });
    expect(panel.getAttribute('data-mode')).toBe('group');
    expect(panel.querySelector('.sw-panel-title').textContent).toBe('Isaiah 7');
    const d = found({ kind: 'chapter', chapterIndex: ci });
    const all = pm.threadsFrom(g, d.lo, d.hi, 'famous').rows;
    expect(props.lightThreads.mock.calls.at(-1)[0]).toHaveLength(all.length);
    expect(panel.querySelector('.sw-vlist-title').textContent).toBe('Connected verses · ' + all.length);
    const li = [...panel.querySelectorAll('.sw-vlist .sw-vr')];
    expect(li).toHaveLength(Math.min(all.length, ROWS_SHOWN));
    expect(li[0].querySelector('.sw-vr-ref').textContent).toBe('Matthew 1:23');
    for (const x of li) expect(x.querySelector('.sw-vr-note').textContent).toMatch(/^from 7:\d+( · prophecy fulfilled)?$/);
    rerender(<WebPanel {...props} row={all[0].index} />);
    expect(panel.querySelector('.sw-vr.is-open .sw-vr-from').textContent).toBe('Isaiah 7:14 TEXT isaiah 7:14');
    fireEvent.click(byText(/^Open in reader$/)[0]);
    expect(props.onOpen).toHaveBeenCalledWith(d.endpoint);
    fireEvent.click(byText(/^Zoom in$/)[0]);
    expect(props.zoomTo).toHaveBeenCalledWith(ci);
    rerender(<WebPanel {...props} lensOn />);
    expect(byText(/^Zoom in$/), 'close in already').toHaveLength(0);
  });

  // "isaiah 53" was silent on the Volumes, where the same verses typed as "isaiah 53:1-12" had their 30 places
  it('and where the Volumes cite it, closed until it is asked for, as on a verse; nothing where they do not', () => {
    const { panel } = mount({ detail: found({ kind: 'chapter', chapterIndex: g.chapterOfVerse[vid('isaiah', 53, 1)] }) });
    const cited = () => [...panel.querySelectorAll('.sw-sec-cited .sw-cite')];
    expect(panel.querySelector('.sw-sec-cited').textContent).toMatch(/^Cited in the Volumes\d\d places$/);
    expect(cited()).toHaveLength(0);
    fireEvent.click(panel.querySelector('.sw-sec-cited button'));
    expect(cited().length).toBeGreaterThan(0);
    for (const x of cited()) expect(x.querySelector('.sw-cite-source').textContent).toMatch(/(cites|study note on) Isaiah 53:\d+/);
    cleanup();
    const none = g.chapters.findIndex((c) => !pm.chapterCited(g, { lo: c[2], hi: c[2] + c[3] - 1 }, undefined).length);
    expect(mount({ detail: found({ kind: 'chapter', chapterIndex: none }) }).panel.querySelector('.sw-sec-cited')).toBeNull();
  });

  it('a long list is drawn sixty at a time, and always as far as the row that is open', () => {
    const ci = g.chapterOfVerse[vid('isaiah', 53, 1)];
    const d = found({ kind: 'chapter', chapterIndex: ci });
    const rows = pm.threadsFrom(g, d.lo, d.hi, 'famous').rows;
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

describe("My Web's cards: a shelf, one of Timothy's threads, the reader's own link", () => {
  const at = (rail, lo, hi, what) => ({ kind: 'shelf', shelf: { rail, lo, hi }, rows: [], links: [], ...what });
  const end = (bookId, chapter, verse, label) => ({ type: 'bible', key: 'bible:' + bookId + ':' + chapter + ':' + verse, bookId, chapter, verse, label });
  const link = () => ({ kind: 'link', index: 0, source: end('isaiah', 7, 14, 'Isaiah 7:14'),
    target: { type: 'letter', key: 'letter:two:x', label: 'The Lord Comes Nigh', collection: 'Volume Two', preview: 'Thus says The Lord' }, verses: [ISA_7_14, -1] });

  it('a book lists the chapters the letters cite, each opening its own card with the way back', () => {
    const d = at(0, 0, 10, { title: 'Psalms', rows: [{ title: 'Psalms 2', text: 'The Wide Path', to: { kind: 'shelf', chapterIndex: 7 } }] });
    const { panel, props } = mount({ detail: d, mode: 'personal' });
    expect(panel.querySelector('.sw-panel-title').textContent).toBe('Psalms');
    const row = panel.querySelector('.sw-choice-row');
    expect(row.textContent).toBe('Psalm 2The Wide Path');
    fireEvent.click(row);
    expect(props.openPanel).toHaveBeenCalledWith({ mode: 'mine', found: { kind: 'shelf', chapterIndex: 7 } }, { back: true });
    expect(panel.textContent).not.toMatch(/No threads here/);
  });

  it('a chapter lists every place that cites it; one nothing cites says so', () => {
    const ci = g.chapterOfVerse[JOHN_3_16], c = g.chapters[ci];
    const d = at(0, c[2], c[2] + c[3] - 1, { title: 'John 3', chapterIndex: ci, endpoint: end('john', 3, 1, 'John 3') });
    const { panel, byText, props } = mount({ detail: d, mode: 'personal' });
    expect(panel.querySelectorAll('.sw-sec-cited .sw-cite').length).toBeGreaterThan(0);
    fireEvent.click(byText(/^Open in reader$/)[0]);
    expect(props.onOpen).toHaveBeenCalledWith(d.endpoint);
    cleanup();
    const none = mount({ detail: at(1, 5, 5, { title: 'A Letter' }), mode: 'personal' });
    expect(none.panel.querySelector('.sw-list-empty').textContent).toBe('No threads here.');
  });

  it("a thread of Timothy's: its verse whole, the way to it, then where he cites it, that letter first", () => {
    const e = g.votEdges.find((x) => x.v === JOHN_3_16);
    const letterKey = pm.citedRows(g, [JOHN_3_16], undefined).at(-1).letterKey;
    const d = { kind: 'underlay', index: 0, verse: JOHN_3_16, cite: { letterKey }, source: { label: 'John 3:16' }, target: { label: e.title } };
    const { panel, byText, props } = mount({ detail: d, mode: 'personal' });
    expect(panel.querySelector('.sw-panel-title').textContent).toBe('John 3:16');
    expect(panel.querySelector('.sw-verse-text').textContent).toBe('TEXT john 3:16');
    fireEvent.click(byText(/^Go to this verse$/)[0]);
    expect(props.openPanel).toHaveBeenCalledWith({ mode: 'verse', verse: JOHN_3_16, verseEnd: undefined }, { back: true });
    const cited = pm.myThreadModel(g, d, {}).cited;
    expect(cited.length).toBeGreaterThan(1);
    expect(cited[0].letterKey).toBe(letterKey);
  });

  // 1 Kings 22:1-53: "Go to this verse" and the letter that cites it stood ten screens down the card
  it('a passage of seven verses or more is cut, with its own "More"; a shorter one is whole', () => {
    const e = g.votEdges.find((x) => x.v === JOHN_3_16), letterKey = pm.citedRows(g, [JOHN_3_16], undefined).at(-1).letterKey;
    const card = (/** @type {number} */ verses) => mount({ mode: 'personal', detail: { kind: 'underlay', index: 0, verse: JOHN_3_16, cite: { letterKey },
      source: { label: 'x', end: JOHN_3_16 + verses - 1 }, target: { label: e.title } } });
    const short = card(6);
    expect(short.panel.querySelector('.sw-verse .is-clamped')).toBeNull();
    expect(short.byLabel(/^More of John/)).toEqual([]);
    cleanup();
    const { panel, byLabel, byText } = card(20);
    const text = panel.querySelector('.sw-verse-text'), more = byLabel(/^More of John 3:16-35$/)[0];
    expect(text.classList.contains('is-clamped')).toBe(true);
    expect(more.closest('.sw-vr-acts').contains(byText(/^Go to this verse$/)[0]), 'on the row of its buttons').toBe(true);
    fireEvent.click(more);
    expect(text.classList.contains('is-clamped')).toBe(false);
    expect(byLabel(/^Less of John 3:16-35$/)).toHaveLength(1);
  });

  it("the reader's own link: both ends by name; the end in the Volumes is read, not gone to", () => {
    const { panel, byText, byLabel, props } = mount({ detail: link(), mode: 'personal' });
    expect(panel.querySelector('.sw-panel-title').textContent).toBe('Your link');
    expect([...panel.querySelectorAll('.sw-verse-ref')].map((x) => x.textContent)).toEqual(['Isaiah 7:14', 'The Lord Comes Nigh']);
    expect([...panel.querySelectorAll('.sw-verse-text')].map((x) => x.textContent)).toEqual(['TEXT isaiah 7:14', 'Thus says The Lord']);
    expect(byText(/^Go to this verse$/)).toHaveLength(1);
    fireEvent.click(byLabel(/^Open in reader: The Lord Comes Nigh$/)[0]);
    expect(props.onOpen).toHaveBeenCalledWith(link().target);
    cleanup();
    const psalm = mount({ detail: { ...link(), source: end('psalms', 23, 1, 'Psalms 23:1') }, mode: 'personal' });
    expect(psalm.panel.querySelector('.sw-verse-ref').textContent, 'one of the Psalms, as everywhere').toBe('Psalm 23:1');
  });

  it('the threads as near the tap are listed under the one it opened', () => {
    const { panel, props } = mount({ detail: { ...link(), also: [{ ...link(), index: 4 }] }, mode: 'personal' });
    expect(panel.querySelector('.sw-sec-plain').textContent).toContain('1 more thread here');
    fireEvent.click(panel.querySelector('.sw-sec-plain .sw-choice-row'));
    expect(props.onChoose.mock.calls[0][0]).toMatchObject({ kind: 'link', index: 4 });
  });

  // three of them read "Matthew 5:1 ↔ Introduction" and nothing more: the study's or Volume's name is what tells them apart
  it('and each says whose it is, or which Volume or study it is from, as the list does', () => {
    const note = (index, joins) => ({ kind: 'underlay', index, joins, volume: joins, source: { label: 'Matthew 5:1' }, target: { label: 'Introduction' } });
    const also = [note(1, 'The Holy Days'), note(2, 'Matthew'), { ...link(), index: 4 }];
    const words = (sel) => [...document.querySelectorAll(sel)].map((r) => (r.querySelector('.sw-row-text') || r).textContent);
    mount({ detail: { ...note(0, 'Volume One'), verse: JOHN_3_16, cite: {}, also }, mode: 'personal' });
    expect(words('.sw-sec-plain .sw-choice-row')).toEqual(['The Holy Days', 'Matthew', 'Your link']);
    cleanup();
    mount({ detail: null, listOpen: true, listItems: also.slice(0, 2), mode: 'personal' });
    expect(words('.sw-list .sw-choice-row')).toEqual(['The Holy Days', 'Matthew']);
  });

  it('the list counts them as the line over the web does', () => {
    const { panel } = mount({ detail: null, listOpen: true, listItems: Array.from({ length: 1000 }, (_, index) => ({ ...link(), index })), mode: 'personal' });
    expect(panel.querySelector('.sw-list-tabs').textContent).toBe('Yours · 1,000');
  });

  it("a letter or a chapter names the reader's own links on it", () => {
    const { panel, props } = mount({ detail: at(1, 5, 5, { title: 'A Letter', links: [link()] }), mode: 'personal' });
    const sec = panel.querySelector('.sw-sec-plain');
    expect(sec.textContent).toMatch(/^Your link/);
    fireEvent.click(sec.querySelector('.sw-choice-row'));
    expect(props.onChoose.mock.calls[0][0]).toMatchObject({ kind: 'link', index: 0 });
  });
});

describe('letter mode', () => {
  it('the verses a letter cites, each read in place, with the way to it and to the reader', () => {
    const d = found({ kind: 'letter', letterKey: 'two/the-lord-comes-nigh' });
    const at = pm.letterRows(g, 'two/the-lord-comes-nigh').findIndex((r) => r.label === 'Matthew 1:23');
    const { panel, byLabel, props } = mount({ detail: d, pathStop: at });
    expect(panel.getAttribute('data-mode')).toBe('letter');
    expect(panel.querySelector('.sw-panel-over').textContent).toBe('In the Volumes');
    expect(panel.querySelector('.sw-panel-title').textContent).toBe(d.title);
    const rows = [...panel.querySelectorAll('.sw-vr')];
    expect(rows.length).toBe(pm.letterRows(g, 'two/the-lord-comes-nigh').length);
    const matt = rows[at];
    expect(matt.querySelector('.sw-vr-full').textContent).toBe('TEXT matthew-plain 1:23');
    fireEvent.click(rows[at ? 0 : 1].querySelector('.sw-vr-head'));
    expect(props.onStop, 'another opens in its place').toHaveBeenLastCalledWith(at ? 0 : 1);
    fireEvent.click(matt.querySelector('.sw-vr-head'));
    expect(props.onStop, 'and a tap on the open one closes it').toHaveBeenLastCalledWith(-1);
    fireEvent.click(byLabel(/^Go to this verse: Matthew 1:23$/)[0]);
    expect(props.openPanel).toHaveBeenCalledWith({ mode: 'verse', verse: expect.any(Number), verseEnd: expect.any(Number) }, { back: true });
    fireEvent.click(byLabel(/^Open in reader: Matthew 1:23$/)[0]);
    expect(props.onOpen).toHaveBeenCalledWith(expect.objectContaining({ bookId: 'matthew-plain', chapter: 1, verse: 23 }));
  });

  it('a chapter of a Bible Study is opened as a study, as it is where it is cited', () => {
    const study = g.votEdges.find((e) => e.studyId).key;
    const open = (/** @type {string} */ letterKey) => { cleanup(); return mount({ detail: found({ kind: 'letter', letterKey }) }).panel.querySelector('.sw-verses .sw-act').textContent; };
    expect([open(study), open('two/the-lord-comes-nigh')]).toEqual(['Open study', 'Open letter']);
  });

  it('a card opened from another offers the way back to it, without moving the camera', () => {
    const parent = { ...arcOf(ARC), far: 'to' };
    const d = { ...found({ kind: 'letter', letterKey: 'two/the-lord-comes-nigh' }), parent };
    const { byLabel, props } = mount({ detail: d });
    const back = byLabel(/^Back to Isaiah 7:14 ↔ Matthew 1:23$/);
    expect(back).toHaveLength(1);
    fireEvent.click(back[0]);
    expect(props.onChoose).toHaveBeenCalledWith(parent, { frame: false });
  });
});

describe('Nearby (list mode) and the focus law', () => {
  // A link's card came up while the opening page still lay over the app, which is inert under it: the focus was refused, and the web's keys answered nobody.
  it('a card a link opened takes the focus once the opening page has gone, unless the reader has put it elsewhere', () => {
    const opening = /** @type {any} */ (window).__votOpening = { el: document.body, after: /** @type {(() => void)[]} */ ([]) };
    const { panel, unmount } = mount({ detail: found({ kind: 'verse', verse: JOHN_3_16 }) });
    expect(document.activeElement).toBe(document.body);
    opening.after.forEach((f) => f());
    expect(document.activeElement).toBe(panel);
    unmount();
    const own = document.body.appendChild(document.createElement('button'));
    mount({ detail: found({ kind: 'verse', verse: JOHN_3_16 }) });
    own.focus();
    opening.after.slice(1).forEach((f) => f());
    expect(document.activeElement).toBe(own);
    own.remove();
    delete (/** @type {any} */ (window).__votOpening);
  });

  it('the list keeps its hooks, and the panel takes focus without trapping it', () => {
    const before = document.createElement('button');
    document.body.appendChild(before);
    before.focus();
    const items = [Object.assign(found({ kind: 'chapter', chapterIndex: g.chapterOfVerse[ISA_7_14] }), { listed: 2 }), arcOf(ARC), arcOf(ARC + 1)];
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
