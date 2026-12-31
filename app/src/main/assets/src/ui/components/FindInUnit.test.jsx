/* FindInUnit — a unit opened from search marks every place the words appear and
   steps between them (Brianna, 2026-09-26: "flood" in Vengeance Is Mine). The
   places come from the search's own findPlaces over the RENDERED text; the marks
   are CSS Custom Highlights (stubbed here the way the read-along tests stub them). */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { FindInUnit, readUnitText, rangeFor, locate, placeIn, runsOf } from './FindInUnit.jsx';
import { findPlaces } from '../../search/snippet.js';

// ReactDOM is a runtime global in the app (bundle-a UMD); the pill portals through it.
/** @type {any} */ (globalThis).ReactDOM = ReactDOM;
class FakeHighlight { constructor(...ranges) { this.ranges = ranges; } }
const REAL_CSS = globalThis.CSS;

/** The letter the way LetterView builds it: prose, a footnote number, a stanza of lines. */
function Host({ anchor, unitId = 'vengeance' }) {
  const mainRef = React.useRef(null);
  return (
    <div className="screen-scroll">
      <div className="letter-body" ref={mainRef}>
        <p data-hl-key="k0">I shall bring upon them a flooding rain<sup className="fn-ref">1</sup>, a great deluge.</p>
        <p data-hl-key="k1">{'and the word went on. '.repeat(12)}</p>
        <p data-hl-key="k2">nor shall I flood the face of the earth in My anger.</p>
        <p data-hl-key="k3">{'and the word went on. '.repeat(12)}</p>
        <div data-hl-key="k4">For that which I pour out shall not<br />Be a flood of water which covers,<br />But a flood of judgment to destroy,</div>
      </div>
      <FindInUnit anchor={anchor} unitId={unitId} mainRef={mainRef} noun="letter" />
    </div>
  );
}
const anchor = (text, extra = {}) => ({ type: 'excerpt', text, letterId: 'vengeance', find: { terms: ['flood', 'flooding'], label: 'flood' }, ...extra });
const pill = () => document.querySelector('.find-pill');
const marked = (name) => {
  const h = /** @type {any} */ (globalThis.CSS.highlights.get(name));
  return h ? h.ranges.map((r) => r.toString()) : null;
};

beforeEach(() => {
  Object.defineProperty(globalThis, 'CSS', { value: { highlights: new Map() }, writable: true, configurable: true });
  /** @type {any} */ (globalThis).Highlight = FakeHighlight;
  /** @type {any} */ (window).VotSearchMini = { findPlaces };
  // jsdom has no layout: a scroller that records the one write a step makes, and
  // ranges that stand somewhere below it
  Element.prototype.scrollTo = vi.fn();
  /** @type {any} */ (Range.prototype).getBoundingClientRect = () => ({ top: 900, bottom: 920, left: 0, right: 50, width: 50, height: 20 });
});
afterEach(() => {
  cleanup();
  Object.defineProperty(globalThis, 'CSS', { value: REAL_CSS, writable: true, configurable: true });
  delete globalThis.Highlight;
  delete /** @type {any} */ (window).VotSearchMini;
  delete Element.prototype.scrollTo;
  delete /** @type {any} */ (Range.prototype).getBoundingClientRect;
});

describe('readUnitText — the words the reader sees', () => {
  it('skips footnote numbers, reads a line break and a block as a space, and maps back to the text nodes', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>a flood<sup class="fn-ref">1</sup> came</p><div>line one<br>line two</div><p style="display:none">hidden flood</p>';
    const { flat, segs } = readUnitText(root);
    expect(flat).toBe('a flood came line one line two ');
    expect(flat).not.toContain('hidden');
    const at = flat.indexOf('flood');
    expect(rangeFor(segs, at, at + 5).toString()).toBe('flood');
  });

  it('a word split across two text nodes (an annotation mark) is one range', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>the flo<mark>od</mark> rose</p>';
    const { flat, segs } = readUnitText(root);
    const at = flat.indexOf('flood');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(rangeFor(segs, at, at + 5).toString()).toBe('flood');
  });
});

describe('readUnitText with a key prefix — the unit’s own blocks only', () => {
  it('reads the keyed blocks and never the footnote list, links or cards the body also holds (review of b3841d3e)', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p data-hl-key="letter:v:0">a flood came</p>'
      + '<ol class="footnotes"><li>Genesis 7:17 the flood was forty days</li></ol>'
      + '<div data-hl-key="letter:v:g1:0"><p>a flood of judgment</p></div>'
      + '<div class="related"><a>God Speaks About the Flood</a></div>'
      + '<p data-hl-key="letter:vv:0">another letter’s flood</p>'
      + '<p data-hl-key="letter:v:9" style="display:none">a hidden flood</p>';
    const { flat } = readUnitText(root, 'letter:v:');
    expect(flat.trim().replace(/\s+/g, ' ')).toBe('a flood came a flood of judgment');
    // ...and what stands before the letter, read first
    const before = document.createElement('div');
    before.innerHTML = '<h3>A Dream</h3><p>I saw a flood</p>';
    expect(readUnitText(root, 'letter:v:', before).flat.trim().replace(/\s+/g, ' ')).toBe('A Dream I saw a flood a flood came a flood of judgment');
  });
});

describe('a study\u2019s headings and its cards\u2019 names (12-25)', () => {
  const page = () => { const root = document.createElement('div');
    root.innerHTML = '<h2 class="study-heading">The Sign of Jonah</h2><div class="prophecy-group-label">Silent Before His Accusers</div><button>14 of 25</button><p data-hl-key="s:1">He opened not His mouth.</p>';
    return root; };
  it('are read with the keyed blocks, so a result for one is found on the page', () => {
    const { flat } = readUnitText(page(), 's:');
    expect(flat.trim()).toBe('The Sign of Jonah Silent Before His Accusers He opened not His mouth.');
    expect(locate(flat, 'Silent Before His Accusers. The Messiah Would Be')).toBe(flat.indexOf('Silent'));
  });
});

describe('placeIn — the place the landing\u2019s own words hold', () => {
  it('the place whose span holds the landing, even when it does not start there (review of b3841d3e)', () => {
    // a card grouped its places around its snippet: the tapped one starts at 100, inside this list's first place (0-105)
    expect(placeIn([{ start: 0, span: 105 }, { start: 130, span: 5 }], 100, 48)).toBe(0);
  });
  it('the place the excerpt overlaps, the one holding its start first; -1 when it holds none', () => {
    const places = [{ start: 0, span: 5 }, { start: 130, span: 5 }, { start: 170, span: 5 }];
    expect(placeIn(places, 100, 48)).toBe(1);
    expect(placeIn(places, 131, 48)).toBe(1);
    expect(placeIn(places, 171, 48)).toBe(2);
    expect(placeIn(places, 40, 48)).toBe(-1);
    expect(placeIn(places, -1, 48)).toBe(-1);
  });
});

describe('locate — where the landing excerpt starts', () => {
  it('finds the excerpt whatever the whitespace, by its head', () => {
    const flat = 'x  Be a flood\n of water which covers, But a flood of judgment';
    expect(locate(flat, 'Be a flood of water which covers, But a flood of judgment to destroy')).toBe(flat.indexOf('Be a'));
    expect(locate(flat, '')).toBe(-1);
    expect(locate(flat, 'not in this text at all, anywhere, ever')).toBe(-1);
  });

  it('a prophecy looked up by its name opens at its own card, not at another whose name begins alike', () => {
    // the index closes each name with a period and runs them together (index-builder.js); on the page the card's verses follow its names
    const cards = [['YahuShua Is a Descendant of Isaac', 'The Messiah Would Be a Descendant of Isaac'], ['YahuShua Is a Descendant of Jacob', 'The Messiah Would Be a Descendant of Jacob'],
      ['YahuShua Was Born of a Virgin', 'The Messiah Would Be Born of a Virgin'], ['YahuShua Was Born', 'The Messiah Would Be Born']];
    const flat = cards.map((c) => c.join(' ') + ' And I will bless. - Genesis 12:3').join(' '), text = cards.flat().map((n) => n + '.').join(' ');
    for (const [name, card] of cards) {
      const said = text.indexOf(name + '. ' + card + '.'), stands = flat.indexOf(name + ' ' + card + ' And');
      expect(locate(flat, text.slice(said, said + 48)), name).toBe(stands);
      const last = name.lastIndexOf(' ') + 1;   // found by its last word, the excerpt begins there
      expect(locate(flat, text.slice(said + last, said + last + 48)), name.slice(last)).toBe(stands + last);
    }
  });
});

describe('FindInUnit', () => {
  it('marks every place, the landing one as current, and the pill counts them', () => {
    render(<Host anchor={anchor('flooding rain, a great deluge.')} />);
    expect(pill().textContent).toBe('flood1 of 3Done');
    expect(pill().getAttribute('aria-label')).toBe('Search words in this letter');
    expect(marked('vot-find-current')).toEqual(['flooding']);
    expect(marked('vot-find')).toEqual(['flood', 'flood', 'flood']);
  });

  it('words the text says as they were typed are one run, the small ones between them too; others stand alone', () => {
    const flat = 'The Holidays of Men; men, and holidays "of men" again. ';
    const at = (/** @type {RegExp} */ re) => [...flat.matchAll(re)].map((m) => ({ idx: m.index, len: m[0].length }));
    const hits = at(/holidays|men/gi);
    expect(runsOf(flat, hits, 'the holidays of men').map((r) => flat.slice(r.from, r.to))).toEqual(['The Holidays of Men', 'men', 'holidays "of men']);
    expect(runsOf(flat, hits, 'men holidays').map((r) => flat.slice(r.from, r.to))).toEqual(['Holidays', 'Men', 'men', 'holidays', 'men']);
    expect(runsOf(flat, hits.map((h) => ({ ...h, rel: true })), 'the holidays of men').length).toBe(5);   // related words: each apart
    const god = 'For I am The Lord, I do not change. Be still, and know that I am God! Change.';
    const line = (/** @type {string} */ typed, /** @type {RegExp} */ re) => runsOf(god, [...god.matchAll(re)].map((m) => ({ idx: m.index, len: m[0].length })), typed).map((r) => god.slice(r.from, r.to));
    expect(line('i do not change', /change/gi)).toEqual(['I do not change', 'Change']);
    expect(line('be still and know that i am god', /still|know|god/gi)).toEqual(['Be still, and know that I am God']);
    expect(line('know that he is god', /know|god/gi)).toEqual(['know', 'God']);   // not the line: no small word is lit
  });

  it('Done holds when the page comes back: a link followed from it, then Back', () => {
    const a = anchor('flooding rain, a great deluge.');
    const { unmount } = render(<Host anchor={a} />);
    fireEvent.click([...pill().querySelectorAll('button')].find((b) => b.textContent === 'Done'));
    expect(pill()).toBe(null);
    unmount();
    render(<Host anchor={{ ...a, landed: true }} />);   // as the page's scroll memory keeps it
    expect(pill()).toBe(null);
    cleanup();
    render(<Host anchor={anchor('flooding rain, a great deluge.')} />);   // the result tapped again
    expect(pill().textContent).toBe('flood1 of 3Done');
  });

  it('a landing on a later place starts there', () => {
    render(<Host anchor={anchor('flood of water which covers, But a flood of judgment')} />);
    expect(pill().textContent).toContain('3 of 3');
    expect(marked('vot-find-current')).toEqual(['flood', 'flood']);
  });

  /* A title named opens at the title (search200 B5, the S22 look): the landing is the unit's top, so no place is the
     one landed on and none is scrolled to once the page settles; the first › goes to the first place. Until then the
     pill counts the places ("3 places"): "0 of 3" read as none found (search200 UX B6). */
  it('a landing at the top marks every place, none current, scrolls to none; › starts at the first', () => {
    vi.useFakeTimers();
    try {
      render(<Host anchor={anchor('I shall bring upon them a flooding rain, a great', { top: true })} />);
      act(() => { vi.advanceTimersByTime(1500); });
      expect(pill().textContent).toBe('flood3 placesDone');
      expect(marked('vot-find-current')).toEqual([]);
      expect(marked('vot-find')).toEqual(['flooding', 'flood', 'flood', 'flood']);
      expect(Element.prototype.scrollTo).not.toHaveBeenCalled();
      fireEvent.click(pill().querySelector('[aria-label="Next place"]'));
      expect(pill().textContent).toContain('1 of 3');
      expect(marked('vot-find-current')).toEqual(['flooding']);
      fireEvent.click(pill().querySelector('[aria-label="Previous place"]'));
      expect(pill().textContent).toContain('3 of 3');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a landing at the top with one place says "1 place", and › still goes to it (search200 UX B6)', () => {
    function One() {
      const mainRef = React.useRef(null);
      return (
        <div className="screen-scroll">
          <div className="letter-body" ref={mainRef}><p>The Dam. as a flood overflowing the dam</p></div>
          <FindInUnit anchor={anchor('The Dam.', { top: true })} unitId="vengeance" mainRef={mainRef} />
        </div>
      );
    }
    render(<One />);
    expect(pill().querySelector('.find-pill-count').textContent).toBe('1 place');
    const next = /** @type {HTMLButtonElement} */ (pill().querySelector('[aria-label="Next place"]'));
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(pill().querySelector('.find-pill-count').textContent).toBe('1 of 1');
  });

  /* THE TAP STAYS WHERE THE CARD SAID (2026-12-23). A passage found by its meaning may hold none of the typed words. The pill
     took the nearest place that does as the one landed on and scrolled there: "what happens when we die" opened Death and
     Awakening at the right sentence, and a second later the page went 1,900 px down to the word "when". */
  it('a landing on a passage holding none of the words: no place is current, the passage is marked, and brought into view where the page is elsewhere', () => {
    vi.useFakeTimers();
    try {
      // (the page is on it already: nothing moves)
      /** @type {any} */ (Range.prototype).getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 50, width: 50, height: 0 });
      const there = render(<Host anchor={anchor('and the word went on. and the word went on. and')} />);
      act(() => { vi.advanceTimersByTime(3000); });
      expect(Element.prototype.scrollTo).not.toHaveBeenCalled();
      there.unmount();
      /** @type {any} */ (Range.prototype).getBoundingClientRect = () => ({ top: 900, bottom: 920, left: 0, right: 50, width: 50, height: 20 });
      render(<Host anchor={anchor('and the word went on. and the word went on. and')} />);
      act(() => { vi.advanceTimersByTime(3000); });
      expect(Element.prototype.scrollTo).toHaveBeenCalledTimes(1);
      expect(pill().textContent).toBe('flood3 placesDone');
      expect(marked('vot-find-current')).toEqual([]);
      expect(marked('vot-find-passage')).toEqual(['and the word went on.']);
      // a step leaves the passage for a place, and its mark with it
      fireEvent.click(pill().querySelector('[aria-label="Next place"]'));
      expect(pill().textContent).toContain('1 of 3');
      expect(marked('vot-find-passage')).toBeNull();
    } finally { vi.useRealTimers(); }
  });

  /* "I do not change" ends its paragraph: the landing centred the paragraph and left the words under "Back to results" and the
     title, which let a tap through beside their own words, so the page was asked and said nothing covered it (2026-12-27). */
  it('words left under the bars at the top of the page are brought into view', () => {
    vi.useFakeTimers();
    const real = Element.prototype.getBoundingClientRect;
    const box = (/** @type {number} */ top, /** @type {number} */ bottom) => /** @type {any} */ ({ top, bottom, left: 0, right: 412, width: 412, height: bottom - top });
    try {
      Element.prototype.getBoundingClientRect = function () {
        return this.matches('.screen-scroll') ? box(66, 860) : this.matches('.back-hint-row') ? box(66, 111) : this.matches('.mini-title') ? box(111, 164) : this.matches('.letter-body') ? box(-500, 3000) : box(0, 0);
      };
      /** @type {any} */ (document).elementFromPoint = () => document.querySelector('.letter-body p');
      /** @type {any} */ (Range.prototype).getBoundingClientRect = () => box(73, 104);
      const { container } = render(<Host anchor={anchor('nor shall I flood the face of the earth')} />);
      container.querySelector('.screen-scroll').insertAdjacentHTML('afterbegin', '<div class="back-hint-row"><div class="mini-title shown">Vengeance Is Mine</div></div>');
      act(() => { vi.advanceTimersByTime(3000); });
      expect(Element.prototype.scrollTo).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      Element.prototype.getBoundingClientRect = real;
      delete /** @type {any} */ (document).elementFromPoint;
    }
  });

  it('a landing that holds the words a little further on is on that place', () => {
    render(<Host anchor={anchor('For that which I pour out shall not Be a flood of')} />);
    expect(pill().textContent).toContain('3 of 3');
    expect(marked('vot-find-passage')).toBeNull();
  });

  /* The excerpt is not in the page as the pill reads it, but the page landed (excerptLanding also reads its tail): the pill
     takes the place in view, or none, and never moves the page. */
  it('a landing the pill cannot place, on a page that moved: the page stays', () => {
    vi.useFakeTimers();
    try {
      render(<Host anchor={anchor('words the page does not hold anywhere at all, not one')} />);
      act(() => { vi.advanceTimersByTime(150); });
      document.querySelector('.screen-scroll').scrollTop = 1200;
      act(() => { vi.advanceTimersByTime(3000); });
      expect(Element.prototype.scrollTo).not.toHaveBeenCalled();
      expect(pill().textContent).toBe('flood3 placesDone');
    } finally { vi.useRealTimers(); }
  });

  it('...and on one that stands where it was last left, the first place', () => {
    vi.useFakeTimers();
    try {
      render(<Host anchor={anchor('words the page does not hold anywhere at all, not one')} />);
      document.querySelector('.screen-scroll').scrollTop = 1200;   // the place kept, put back before the first look
      act(() => { vi.advanceTimersByTime(3000); });
      expect(Element.prototype.scrollTo).toHaveBeenCalledTimes(1);
      expect(pill().textContent).toBe('flood1 of 3Done');
    } finally { vi.useRealTimers(); }
  });

  // Opened at the third place, stepped to the first, then Settings and Back: the page stood at the first and the pill said "3 of 3".
  it('a page come back to is at the place in view, else at none, and never moves', () => {
    vi.useFakeTimers();
    try {
      const at = (/** @type {number} */ top) => ({ top, bottom: top, left: 0, right: 50, width: 50, height: 0 });
      const landed = anchor('flood of water which covers, But a flood of judgment', { landed: true });
      /** @type {any} */ (Range.prototype).getBoundingClientRect = function () { return at(this.toString() === 'flooding' ? 0 : 900); };
      const page = render(<Host anchor={landed} />);
      act(() => { vi.advanceTimersByTime(3000); });
      expect(pill().textContent).toContain('1 of 3');
      expect(marked('vot-find-current')).toEqual(['flooding']);
      page.unmount();
      /** @type {any} */ (Range.prototype).getBoundingClientRect = () => at(900);
      render(<Host anchor={landed} />);
      act(() => { vi.advanceTimersByTime(3000); });
      expect(pill().textContent).toBe('flood3 placesDone');
      expect(marked('vot-find-current')).toEqual([]);
      expect(marked('vot-find-passage')).toBeNull();
      expect(Element.prototype.scrollTo).not.toHaveBeenCalled();
      fireEvent.click(pill().querySelector('[aria-label="Next place"]'));
      expect(pill().textContent).toContain('1 of 3');
    } finally { vi.useRealTimers(); }
  });

  // Several places on the screen: the pill took the first of them, "2 of 6" when he was on the third, and › moved nothing.
  it.each([
    ['stepped to', 'flooding rain, a great deluge.', {}, 2, '3 of 3'],
    ['stepped to in a page opened at its title', 'I shall bring upon them a flooding rain, a great', { top: true }, 2, '2 of 3'],
    ['opened at', 'words the page does not hold anywhere at all, not one', {}, 0, '1 of 3'],
  ])('of several in view it is on the one he %s', (_, text, more, steps, says) => {
    vi.useFakeTimers();
    try {
      /** @type {any} */ (Range.prototype).getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 50, width: 50, height: 0 });
      const opened = /** @type {any} */ (anchor(text, more));
      const page = render(<Host anchor={opened} />);
      act(() => { vi.advanceTimersByTime(3000); });
      for (let i = 0; i < steps; i++) fireEvent.click(pill().querySelector('[aria-label="Next place"]'));
      page.unmount();
      render(<Host anchor={{ ...opened, landed: true }} />);
      act(() => { vi.advanceTimersByTime(3000); });
      expect(pill().textContent).toContain(says);
    } finally { vi.useRealTimers(); }
  });

  // Read on past the second place, then Settings and Back: › threw him up to the first one.
  it.each([['Next place', '3 of 3'], ['Previous place', '2 of 3']])('"%s" on a page come back to goes on from what he is reading', (step, says) => {
    vi.useFakeTimers();
    const blocks = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      const k = /^k(\d)$/.exec(this.closest('[data-hl-key]')?.getAttribute('data-hl-key') || '');
      const top = k ? (Number(k[1]) - 3) * 100 : 0;   // k3, between the second place and the third, is at the top of the screen
      return /** @type {any} */ ({ top, bottom: top + 100, left: 0, right: 300, width: 300, height: 100 });
    });
    try {
      render(<Host anchor={anchor('flood of water which covers, But a flood of judgment', { landed: true })} />);
      act(() => { vi.advanceTimersByTime(3000); });
      expect(pill().textContent).toBe('flood3 placesDone');
      fireEvent.click(pill().querySelector('[aria-label="' + step + '"]'));
      expect(pill().textContent).toContain(says);
    } finally { blocks.mockRestore(); vi.useRealTimers(); }
  });

  it('...and from the top, ‹ goes to the last place', () => {
    render(<Host anchor={anchor('I shall bring upon them a flooding rain, a great', { top: true })} />);
    fireEvent.click(pill().querySelector('[aria-label="Previous place"]'));
    expect(pill().textContent).toContain('3 of 3');
  });

  it('› and ‹ step through the places, wrapping, each step one scroll write', () => {
    render(<Host anchor={anchor('flooding rain, a great deluge.')} />);
    const next = pill().querySelector('[aria-label="Next place"]');
    const prev = pill().querySelector('[aria-label="Previous place"]');
    fireEvent.click(next);
    expect(pill().textContent).toContain('2 of 3');
    expect(marked('vot-find-current')).toEqual(['flood']);
    expect(Element.prototype.scrollTo).toHaveBeenCalledTimes(1);
    fireEvent.click(next);
    fireEvent.click(next);
    expect(pill().textContent).toContain('1 of 3');
    fireEvent.click(prev);
    expect(pill().textContent).toContain('3 of 3');
    expect(Element.prototype.scrollTo).toHaveBeenCalledTimes(4);
  });

  it('every step says the page is at words he looks for, so that a voice reading there does not take it on', () => {
    render(<Host anchor={anchor('flooding rain, a great deluge.')} />);
    const found = vi.fn();
    document.addEventListener('vot:found', found, true);
    try {
      fireEvent.click(pill().querySelector('[aria-label="Next place"]'));
      fireEvent.click(pill().querySelector('[aria-label="Previous place"]'));
    } finally { document.removeEventListener('vot:found', found, true); }
    expect(found.mock.calls.map(([e]) => e.target.className)).toEqual(['screen-scroll', 'screen-scroll']);
  });

  it('× closes it: no pill, no marks', () => {
    render(<Host anchor={anchor('flooding rain')} />);
    fireEvent.click(pill().querySelector('.find-pill-done'));
    expect(pill()).toBeNull();
    expect(globalThis.CSS.highlights.has('vot-find')).toBe(false);
    expect(globalThis.CSS.highlights.has('vot-find-current')).toBe(false);
  });

  it('leaving the unit (unmount) clears the marks', () => {
    const { unmount } = render(<Host anchor={anchor('flooding rain')} />);
    expect(globalThis.CSS.highlights.has('vot-find')).toBe(true);
    unmount();
    expect(globalThis.CSS.highlights.has('vot-find')).toBe(false);
  });

  it('nothing for an anchor made for another unit, one with no words to find, or no engine', () => {
    const { unmount } = render(<Host anchor={anchor('flooding rain')} unitId="another-letter" />);
    expect(pill()).toBeNull();
    unmount();
    const { unmount: u2 } = render(<Host anchor={{ type: 'excerpt', text: 'flooding rain', letterId: 'vengeance' }} />);
    expect(pill()).toBeNull();
    u2();
    delete /** @type {any} */ (window).VotSearchMini;
    render(<Host anchor={anchor('flooding rain')} />);
    expect(pill()).toBeNull();
  });

  it('one place: the pill says 1 of 1, and either arrow brings the page back to it', () => {
    function One() {
      const mainRef = React.useRef(null);
      return (
        <div className="screen-scroll">
          <div className="letter-body" ref={mainRef}><p>as a flood overflowing the dam</p></div>
          <FindInUnit anchor={anchor('flood overflowing the dam')} unitId="vengeance" mainRef={mainRef} />
        </div>
      );
    }
    render(<One />);
    expect(pill().textContent).toContain('1 of 1');
    for (const [i, name] of ['Next place', 'Previous place'].entries()) {
      fireEvent.click(pill().querySelector('[aria-label="' + name + '"]'));
      expect(Element.prototype.scrollTo, name).toHaveBeenCalledTimes(i + 1);
      expect(pill().textContent).toContain('1 of 1');
      expect(marked('vot-find-current')).toEqual(['flood']);
    }
  });

  it('without the Highlight API it still counts and steps, unmarked', () => {
    Object.defineProperty(globalThis, 'CSS', { value: undefined, writable: true, configurable: true });
    render(<Host anchor={anchor('flooding rain')} />);
    expect(pill().textContent).toContain('1 of 3');
    fireEvent.click(pill().querySelector('[aria-label="Next place"]'));
    expect(pill().textContent).toContain('2 of 3');
  });

  it('a DOM change under the body (the annotation paint) rebuilds the marks', async () => {
    vi.useFakeTimers();
    render(<Host anchor={anchor('flooding rain')} />);
    const p = document.querySelector('[data-hl-key="k2"]');
    // the paint wraps a word: the old ranges' text node is split
    await act(async () => {
      p.innerHTML = 'nor shall I <mark class="hl">flood</mark> the face of the earth in My anger.';
      await Promise.resolve();
    });
    act(() => { vi.advanceTimersByTime(200); });
    expect(marked('vot-find')).toEqual(['flood', 'flood', 'flood']);
    vi.useRealTimers();
  });
});
