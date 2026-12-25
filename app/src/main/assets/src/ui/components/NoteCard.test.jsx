// @ts-nocheck: globals stubbed per test (bundle-d contract)
/* NoteCard.test.jsx: the card every number and reference opens, and how it lives with the page behind it
   (hooks/use-note-place.js). jsdom has no layout: the glide and the look are walked on a screen. */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NoteCard } from './NoteCard.jsx';
import { setReadingHost } from '../../utils/reading-list.js';
import { modalRegistry, useModalRegistry } from '../../hooks/use-modal-registry.js';
import { splitCompoundRef } from '../../data/scripture-resolution.js';

const VERSES = {
  'John 14:15-17': '15. If you love Me, 16. keep 17. it.',
  'Joel 2:28, Acts 2:17': 'Joel 2:28 — And it shall come. | Acts 2:17 — In the last days.',
  'Acts 17:30': 'Truly, these times of ignorance God overlooked.',
  'Matthew 24:30': 'Then the sign of the Son of Man will appear in heaven.',
  'Genesis 5:12': 'Cainan lived seventy years.',
};
const NOTES = {
  1: { type: 'scripture', ref: 'John 14:15-17' },
  2: { type: 'scripture', ref: 'Joel 2:28, Acts 2:17' },
  3: { type: 'note', text: 'I have overlooked the ignorance.[A] A. Acts 17:30' },
  4: { type: 'link', text: 'See: "A Bruised Reed"', link: { collection: 'Volume Five', letterTitle: 'A Bruised Reed' } },
  5: { type: 'link', text: 'A page of the web.', url: 'https://example.org/x' },
  6: { type: 'scripture', ref: 'Jude 1:3' },
  7: { type: 'scripture', ref: 'Matthew 24:30' },
  8: { type: 'scripture', ref: 'Genesis 5:12' },
  9: { type: 'note', text: 'See: "Volume Five"', link: { collection: 'Volume Five' } },
};
const CITES = new Function(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../data/verse-cites.js'), 'utf8') + ';return VERSE_CITES;')();
const STUBS = { ReactDOM, useModalRegistry, splitCompoundRef, COLLECTIONS: [{ key: 'five', kind: 'letter', label: 'Volume Five', registryLabel: 'Volume Five' }], findBook: (b) => String(b).toLowerCase() };
let before, prevData;
beforeAll(async () => { prevData = window.VotSearchData; await import('../../../search-data.js'); });   // a classic script: the reference parser's book names
afterAll(() => { window.VotSearchData = prevData; });
beforeEach(() => {
  modalRegistry._reset();
  before = Object.fromEntries(Object.keys(STUBS).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  Object.assign(globalThis, STUBS);
  Element.prototype.scrollBy = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  for (const [k, d] of Object.entries(before)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  delete Element.prototype.scrollBy;
  delete window.__openScriptureWeb;
});

/** A page with two numbers, a link, plain words and a list row, and its card. */
function Page({ onInAppLink = () => {}, onGoToRef = () => {}, start = null, onLink = () => {}, onWords = () => {}, seen = () => {} }) {
  const [item, setItem] = React.useState(start);
  seen(item);
  const close = () => setItem(null);
  return (
    <div className="screen-scroll">
      <p onClick={onWords}>Words
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <span key={n} className="fn-ref" data-fn-num={n} role="button" tabIndex={0} onClick={() => setItem({ num: String(n) })}>{n}</span>)}
        <a href="#x" className="a-link" onClick={(e) => { e.preventDefault(); onLink(); }}>a link</a>
        <span className="inline-scrip-ref" onClick={() => setItem({ ref: 'Acts 17:30' })}>Acts 17:30</span>
      </p>
      <div className="footnote-list-item" data-fn-row="1"><button onClick={() => setItem({ num: '1', from: 'list' })}>In the text</button></div>
      <NoteCard id="t-note" item={item} footnotes={NOTES} lookup={(r) => VERSES[r] || null} onClose={close} onInAppLink={onInAppLink} onGoToRef={onGoToRef} />
    </div>
  );
}
const $ = (sel) => document.querySelector(sel);
const num = (n) => $('.fn-ref[data-fn-num="' + n + '"]');
const card = () => $('.note-card.open');
const acts = () => [...document.querySelectorAll('.note-card .note-act')].map((b) => b.textContent);
const press = (label) => fireEvent.click([...document.querySelectorAll('.note-card .note-act')].find((b) => b.textContent === label));
const open = (n, props) => { const r = render(<Page {...props} />); fireEvent.click(num(n)); return r; };

describe('what the card shows', () => {
  it('a verse: its number, reference and edition, the words, and what can be done with it', () => {
    window.__openScriptureWeb = vi.fn(() => true);
    open(1);
    expect(card().parentElement).toBe(document.body);   // not in the strip the pages turn on
    expect(card().getAttribute('aria-label')).toBe('Footnote 1');
    expect($('.note-card-head').textContent).toBe('1John 14:15-17 NKJV');
    expect([...document.querySelectorAll('.note-card .verse-sup')].map((s) => s.textContent)).toEqual(['15', '16', '17']);
    expect(acts()).toEqual(['Read chapter', 'Compare', 'Scripture Web']);
    press('Scripture Web');
    expect(window.__openScriptureWeb.mock.calls.filter((c) => c.length === 1)).toEqual([[{ verse: { bookId: 'john', chapter: 14, verse: 15 } }]]);   // the others only asked
    expect(card()).toBeNull();
  });
  it('several passages: each under its own name, which opens its chapter', () => {
    const onGoToRef = vi.fn();
    open(2, { onGoToRef });
    expect($('.note-card-title').textContent).toBe('2 passages NKJV');
    const doors = [...document.querySelectorAll('button.note-card-passage')];
    expect(doors.map((d) => d.textContent)).toEqual(['Joel 2:28', 'Acts 2:17']);
    expect(acts()).toEqual(['Compare']);
    fireEvent.click(doors[1]);
    expect(onGoToRef).toHaveBeenCalledWith({ type: 'bible', bookId: 'acts', chapter: 2, verse: 17 });
  });
  it('the other letters that quote the verse, where the file is here as the card opens', async () => {
    const asked = vi.fn();
    window.addEventListener('vot:verse-sheet', asked);
    setReadingHost({ tab: () => ({ screen: 'vot-letter', letterId: 'it-is-time' }), patch: () => {} });
    try {
      open(7);
      expect(acts()).toEqual(['Read chapter', 'Compare']);
      window.VERSE_CITES = CITES;
      Element.prototype.scrollTo = vi.fn();
      press('Compare');   // drawn again: nothing comes under the finger
      expect(acts()).toEqual(['Read chapter', 'Compare']);
      cleanup();
      open(7);
      expect(acts()).toEqual(['Read chapter', 'Compare', '12 letters']);
      press('12 letters');
      expect(card()).toBeNull();
      expect(asked.mock.calls[0][0].detail).toEqual({ tab: 'letters', label: 'Matthew 24:30', but: 'two/it-is-time', parts: [{ bookId: 'matthew', chapter: 24, verse: 30, verseEnd: null }] });
      cleanup();
      open(8);   // no letter quotes it
      expect(acts()).toEqual(['Read chapter', 'Compare']);
    } finally { delete window.VERSE_CITES; delete Element.prototype.scrollTo; setReadingHost(null); window.removeEventListener('vot:verse-sheet', asked); }
  });
  it('several doors to the Scripture Web: the button asks which', () => {
    window.__openScriptureWeb = vi.fn(() => true);
    open(2);
    press('Scripture Web');
    const chips = [...document.querySelectorAll('.note-card-picks button')];
    expect(chips.map((b) => b.textContent)).toEqual(['Joel 2:28', 'Acts 2:17']);
    expect(card()).not.toBeNull();
    fireEvent.click(chips[0]);
    expect(card()).toBeNull();
  });
  it('a prose note: every word of it; a reference in it opens over it, and Back returns', () => {
    open(3);
    expect($('.note-card-title').textContent).toBe('Footnote');
    expect($('.note-card-body').textContent).toContain('I have overlooked the ignorance.[A]');
    fireEvent.click($('.note-card .inline-scrip-ref'));
    expect($('.note-card-title').textContent).toBe('Acts 17:30 NKJV');
    expect(document.activeElement).toBe(card());
    act(() => modalRegistry.peek().dismiss());   // Escape and Android Back take the topmost
    expect($('.note-card-title').textContent).toBe('Footnote');
    fireEvent.click($('.note-card .inline-scrip-ref'));
    fireEvent.click($('.note-card-back'));
    expect($('.note-card-num').textContent).toBe('3');
  });
  it('a letter: its title once (a pointer that only repeats it is not said again), and the door to it', () => {
    const onInAppLink = vi.fn();
    globalThis.VOT_LETTER_REGISTRY = undefined;
    open(4, { onInAppLink });
    expect($('.note-card-title').textContent).toBe('A Bruised Reed Volume Five');
    expect($('.note-card-body').textContent).toBe('');
    expect(acts()).toEqual(['Read letter']);
    press('Read letter');
    expect(onInAppLink.mock.calls[0][0]).toMatchObject({ letterTitle: 'A Bruised Reed' });
    delete globalThis.VOT_LETTER_REGISTRY;
  });
  it('a whole collection: its name once, and the door to its list', () => {
    const onInAppLink = vi.fn();
    open(9, { onInAppLink });
    expect($('.note-card-title').textContent).toBe('Volume Five');
    expect($('.note-card-body').textContent).toBe('');
    expect(acts()).toEqual(['Open the list']);
    press('Open the list');
    expect(onInAppLink.mock.calls[0][0]).toMatchObject({ collection: 'Volume Five' });
  });
  it('a web page is a link out', () => {
    open(5);
    const a = $('.note-act');
    expect([a.tagName, a.getAttribute('href'), a.target]).toEqual(['A', 'https://example.org/x', '_blank']);
  });
  it('a verse not on this device says so, and fills in when the Bible lands', async () => {
    window.__loadBibleCorpus = vi.fn(async () => { VERSES['Jude 1:3'] = 'Beloved.'; });
    vi.useFakeTimers();
    open(6);
    expect($('.note-card-none').textContent).toBe('Loading the Bible…');
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    expect($('.note-card-none')).toBeNull();
    expect($('.note-card-body').textContent).toBe('Beloved.');
    delete VERSES['Jude 1:3']; delete window.__loadBibleCorpus;
  });
  it('and says when the Bible did not load, or has no such passage', async () => {
    vi.useFakeTimers();
    window.__loadBibleCorpus = vi.fn(async () => { throw new Error('offline'); });
    open(6);
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    expect($('.note-card-none').textContent).toContain('Couldn’t load the Bible');
    cleanup();
    globalThis.BOOKS = {};
    open(6);
    expect($('.note-card-none').textContent).toContain('aren’t in the app');
    delete globalThis.BOOKS; delete window.__loadBibleCorpus;
  });
});

describe('the card and the page', () => {
  it('lights the number it came from, takes focus, and gives both back', () => {
    render(<Page />);
    num(1).focus();
    fireEvent.click(num(1));
    expect(num(1).hasAttribute('data-note-open')).toBe(true);
    expect(document.activeElement).toBe(card());
    expect(modalRegistry.openIds()).toEqual(['t-note']);
    act(() => modalRegistry.peek().dismiss());
    expect(card()).toBeNull();
    expect($('[data-note-open]')).toBeNull();
    expect(document.activeElement).toBe(num(1));
  });

  it('Tab past its last button, and Shift+Tab before its first, go to the number: the card stands after the whole page', () => {
    render(<Page />);
    num(1).focus();
    fireEvent.click(num(1));
    const stops = [...card().querySelectorAll('button')];
    stops[0].focus();
    expect(fireEvent.keyDown(stops[0], { key: 'Tab', shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(num(1));
    stops[stops.length - 1].focus();
    expect(fireEvent.keyDown(stops[stops.length - 1], { key: 'Tab' })).toBe(true);   // the browser goes on from the number to what follows it
    expect(document.activeElement).toBe(num(1));
    expect(card()).toBeTruthy();
  });
  it('opened again without a tap (Back from a letter), it lights the number by its name', () => {
    render(<Page start={{ num: '2' }} />);
    expect(num(2).hasAttribute('data-note-open')).toBe(true);
  });
  it('a number whose note is missing opens nothing, for Escape and Back too', () => {
    render(<Page start={{ num: '99' }} />);
    expect($('.note-card')).toBeNull();
    expect(modalRegistry.isAnyOpen()).toBe(false);
  });
  it("a tap on the page's words puts it away and does nothing else", () => {
    const onWords = vi.fn();
    open(1, { onWords });
    onWords.mockClear();
    fireEvent.click($('p'));
    expect(card()).toBeNull();
    expect(onWords).not.toHaveBeenCalled();
  });
  it('a tap on another number shows that one; on the same number, nothing', () => {
    open(1);
    fireEvent.click(num(2));
    expect($('.note-card-num').textContent).toBe('2');
    expect([num(1), num(2)].map((e) => e.hasAttribute('data-note-open'))).toEqual([false, true]);
    fireEvent.click(num(2));
    expect(card()).toBeNull();
  });
  it('a link in the page does its own work, and the card goes', () => {
    const onLink = vi.fn();
    open(1, { onLink });
    fireEvent.click($('.a-link'));
    expect(onLink).toHaveBeenCalledTimes(1);
    expect(card()).toBeNull();
  });
  it('a tap that only lifted the page changes nothing', () => {
    open(1);
    window.__scrollLiftPending = true;
    fireEvent.click($('p'));
    expect(card()).not.toBeNull();
    delete window.__scrollLiftPending;
  });
  it('"In the text", from the list, brings the number into view with its note, and "Back to the list" returns', () => {
    render(<Page />);
    const page = $('.screen-scroll');
    page.scrollBy = vi.fn();
    fireEvent.click($('.footnote-list-item button'));
    expect(num(1).hasAttribute('data-note-open')).toBe(true);
    expect(page.scrollBy).toHaveBeenCalledTimes(1);
    press('Back to the list');
    expect(card()).toBeNull();
    expect(page.scrollBy).toHaveBeenCalledTimes(2);
    cleanup();
    open(1);
    expect(acts()).not.toContain('Back to the list');
  });
  it('its words stay on it while it slides away, then it is out of the page', () => {
    vi.useFakeTimers();
    open(1);
    fireEvent.click($('.note-card-x'));
    const leaving = $('.note-card');
    expect(leaving.textContent).toContain('John 14:15-17');
    expect(leaving.getAttribute('aria-hidden')).toBe('true');
    expect(leaving.hasAttribute('inert')).toBe(true);
    act(() => { vi.advanceTimersByTime(400); });
    expect($('.note-card')).toBeNull();
  });
});

describe('in the companion rail', () => {
  beforeEach(() => { window.matchMedia = vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} })); });
  afterEach(() => { delete window.matchMedia; });
  it('stands beside the page: announced, not entered, and a tap on the page leaves it open', () => {
    render(<Page />);
    expect($('.note-card').getAttribute('aria-live')).toBe('polite');   // there before its words are
    num(1).focus();
    fireEvent.click(num(1));
    expect(card().getAttribute('role')).toBe('complementary');
    expect(document.activeElement).toBe(num(1));
    fireEvent.click($('p'));
    expect(card()).not.toBeNull();
    fireEvent.click(num(1));
    expect(card()).toBeNull();
  });
  it('stands level with the number it was opened from, higher only where it would run off the foot', () => {
    render(<Page />);
    const levelAt = (/** @type {number} */ top, /** @type {number} */ height) => {
      Object.defineProperty($('.note-card'), 'offsetHeight', { configurable: true, value: height });
      num(1).getBoundingClientRect = () => ({ top, bottom: top + 14, left: 0, right: 9, width: 9, height: 14 });
      fireEvent.click(num(1));
      const at = $('.note-card').style.getPropertyValue('--note-top');
      fireEvent.click(num(1));
      return at;
    };
    window.innerHeight = 900;
    expect(levelAt(400, 200)).toBe('382px');
    expect(levelAt(800, 200)).toBe('636px');   // 900 - 64 - 200
    expect(levelAt(80, 200)).toBe('76px');     // never over the bar
  });
});
