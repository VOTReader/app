// @ts-nocheck: globals stubbed per test (bundle-d contract)
/* NoteCard.test.jsx: the card every number and reference opens, and how it lives with the page behind it
   (hooks/use-note-place.js). jsdom has no layout: the glide and the look are walked on a screen. */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NoteCard } from './NoteCard.jsx';
import { setReadingHost } from '../../utils/reading-list.js';
import { pageLifted, leaveNote, useNoteReopen } from '../../hooks/use-note-place.js';
import { reopenFrom } from '../../hooks/use-from-letter-stack.js';
import { navHandoff } from '../../utils/nav-handoff.js';
import { modalRegistry, useModalRegistry } from '../../hooks/use-modal-registry.js';
import { splitCompoundRef } from '../../data/scripture-resolution.js';
import { tellShown } from '../../data/translations.js';
import { translationLines } from '../../../../../../../tools/translation-lines.js';

const VERSES = {
  'John 14:15-17': '15. If you love Me, 16. keep 17. it.',
  'Joel 2:28, Acts 2:17': 'Joel 2:28 — And it shall come. | Acts 2:17 — In the last days.',
  'Acts 17:30': 'Truly, these times of ignorance God overlooked.',
  'Matthew 24:30': 'Then the sign of the Son of Man will appear in heaven.',
  'Genesis 5:12': 'Cainan lived seventy years.',
  'Matthew 6:12 (The Scriptures of Truth)': 'And forgive us our trespasses.',
  'Matthew 25:41; Jude 1:7': 'Matthew 25:41 (The Scriptures of Truth) — Depart from Me. | Jude 1:7 — as Sodom.',
  'Revelation 1:18': 'NKJV — I am He who lives. | HNV — and the Living one.',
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
  9: { type: 'scripture', ref: 'Matthew 6:12 (The Scriptures of Truth)' },
  10: { type: 'scripture', ref: 'Matthew 25:41; Jude 1:7' },
  11: { type: 'note', text: 'See: "Volume Five"', link: { collection: 'Volume Five' } },
  12: { type: 'scripture', ref: 'Revelation 1:18' },
  13: { type: 'link', text: 'See: "A Bruised Reed"', link: { collection: 'Volume Five', letterTitle: 'A Bruised Reed', excerpt: 'I shall not break it' } },
};
const CITES = new Function(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../data/verse-cites.js'), 'utf8') + ';return VERSE_CITES;')();
const STUBS = { ReactDOM, useModalRegistry, splitCompoundRef, TRANSLATION_OPTIONS: translationLines(), COLLECTIONS: [{ key: 'five', kind: 'letter', label: 'Volume Five', registryLabel: 'Volume Five' }], findBook: (b) => String(b).toLowerCase() };
let before, prevData;
beforeAll(async () => { prevData = window.VotSearchData; await import('../../../search-data.js'); });   // a classic script: the reference parser's book names
afterAll(() => { window.VotSearchData = prevData; });
beforeEach(() => {
  modalRegistry._reset();
  tellShown();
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
        {Object.keys(NOTES).map(Number).map((n) => <span key={n} className="fn-ref" data-fn-num={n} role="button" tabIndex={0} onClick={() => setItem({ num: String(n) })}>{n}</span>)}
        <a href="#x" className="a-link" onClick={(e) => { e.preventDefault(); onLink(); }}>a link</a>
        <span className="inline-scrip-ref" onClick={() => setItem({ ref: 'Acts 17:30' })}>Acts 17:30</span>
      </p>
      <div className="footnote-list-item" data-fn-row="1"><button onClick={() => setItem({ num: '1', from: 'list' })}>In the text</button></div>
      <NoteCard id="t-note" item={item} footnotes={NOTES} lookup={(r) => VERSES[r] || null} onClose={close} onInAppLink={onInAppLink} onGoToRef={onGoToRef} />
    </div>
  );
}

/** A letter whose note was left for a page: its card is open again on Back. */
function Letter({ seen }) {
  const [item, setItem] = React.useState({ num: '1' });
  useNoteReopen('a-letter', false, setItem);
  seen(item);
  return <div className="screen-scroll"><p><span className="fn-ref" data-fn-num="1">1</span></p><NoteCard id="t-note" item={item} footnotes={NOTES} lookup={(r) => VERSES[r] || null} onClose={() => setItem(null)} /></div>;
}

describe('a page opened from a sheet over the card (a word in it, tapped)', () => {
  afterEach(() => { vi.useRealTimers(); navHandoff.clear('reopenFootnote'); });

  // "Letters" of the word's verse led to the letter he was in: the footnote stood on top of the passage he had chosen.
  it('puts the card away and is told what it showed; with no card open there is nothing to tell', () => {
    const seen = vi.fn();
    render(<Letter seen={seen} />);
    let was;
    act(() => { was = leaveNote(); });
    expect(was).toEqual({ num: '1' });
    expect(card()).toBeNull();
    expect(leaveNote()).toBeFalsy();
  });

  // No page changed, so the letter never looked: the card stayed shut, and opened by itself the next time the letter was read.
  it('a link inside one page: Back opens the card again, and leaves nothing behind for later', () => {
    vi.useFakeTimers();
    window.navHandoff = navHandoff;
    render(<Letter seen={() => {}} />);
    act(() => { leaveNote(); });
    act(() => { reopenFrom({ sourceScreen: 'vot-one-letter', sourceLetterId: 'a-letter', sourceNote: { num: '1' } }); vi.advanceTimersByTime(1); });
    expect(card()).not.toBeNull();
    expect(navHandoff.peek('reopenFootnote')).toBeNull();
  });
});

const $ = (sel) => document.querySelector(sel);
const num = (n) => $('.fn-ref[data-fn-num="' + n + '"]');
const card = () => $('.note-card.open');
const acts = () => [...document.querySelectorAll('.note-card .note-act')].map((b) => b.textContent);
const press = (label) => fireEvent.click([...document.querySelectorAll('.note-card .note-act')].find((b) => b.textContent === label));
/** A tap made a while after the last one: not the second of a double tap (use-note-place.js DOUBLE_TAP_MS). */
const later = (tap) => { const now = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 600); tap(); now.mockRestore(); };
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
    expect(window.__openScriptureWeb.mock.calls.filter((c) => c.length === 1)).toEqual([[{ verse: { bookId: 'john', chapter: 14, verse: 15, verseEnd: 17 } }]]);   // the others only asked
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
  it('Matthew in the study\'s own words is named so, alone or beside another book (notes-15)', () => {
    open(9);
    expect($('.note-card-title').textContent).toBe('Matthew 6:12 The Scriptures of Truth');
    cleanup();
    open(10);
    expect([...document.querySelectorAll('.note-card-passage')].map((d) => d.textContent)).toEqual(['Matthew 25:41The Scriptures of Truth', 'Jude 1:7']);
    expect([...document.querySelectorAll('.note-card-words')].map((d) => d.getAttribute('data-copy-ref'))).toEqual(['Matthew 25:41 (The Scriptures of Truth)', 'Jude 1:7 (NKJV)']);
  });
  it('one verse in two editions: each copied with the verse, not as "HNV" alone', () => {
    open(12);
    expect([...document.querySelectorAll('.note-card-words')].map((d) => d.getAttribute('data-copy-ref'))).toEqual(['Revelation 1:18 (NKJV)', 'Revelation 1:18 (HNV)']);
  });
  it('the words of the letter a note points at say whose they are, for whoever copies them', () => {
    const five = { volKey: 'five', kind: 'letter', label: 'Volume Five', registryLabel: 'Volume Five' };
    vi.stubGlobal('VOT_LETTER_REGISTRY', new Map([['Volume Five::A Bruised Reed', { id: 'a-bruised-reed', volKey: 'five' }]]));
    vi.stubGlobal('COL_BY_KEY', new Map([['five', five]]));
    vi.stubGlobal('colLetterArr', () => [{ id: 'a-bruised-reed', title: 'A Bruised Reed', blocks: [{ type: 'para', segments: [{ t: 'text', v: 'A bruised reed I shall not break it.' }] }] }]);
    vi.stubGlobal('colPreface', () => null);
    try {
      open(13);
      expect($('.note-card-words.is-quote').textContent).toBe('A bruised reed I shall not break it.');
      expect($('.note-card-words.is-quote').getAttribute('data-copy-key')).toBe('letter:a-bruised-reed');
    } finally { vi.unstubAllGlobals(); }
  });
  it('its Compare has the NKJV too, which the card itself does not show; a card in the NKJV does not repeat it (notes-15)', async () => {
    window.__ALL_BOOKS = { 'matthew-plain': { id: 'matthew-plain', title: 'Matthew', chapters: [
      { num: 6, sections: [{ verses: [{ n: 12, text: 'And forgive us our debts.' }] }] }, { num: 24, sections: [{ verses: [{ n: 30, text: 'The NKJV again.' }] }] }] } };
    Element.prototype.scrollTo = vi.fn();
    try {
      open(9); press('Compare');
      await waitFor(() => expect(card().textContent).toContain('And forgive us our debts.'));
      expect(card().textContent).toContain('And forgive us our trespasses.');
      cleanup();
      open(7); press('Compare');
      await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
      expect(card().textContent).not.toContain('The NKJV again.');
    } finally { delete window.__ALL_BOOKS; delete Element.prototype.scrollTo; }
  });
  it('a reader whose list is the NKJV alone finds nothing to compare it with, but what is in the study\'s own words', () => {
    tellShown(['nkjv'], 'nkjv');
    open(7);
    expect(acts()).toEqual(['Read chapter']);
    cleanup();
    open(9);
    expect(acts()).toEqual(['Read chapter', 'Compare']);
    cleanup();
    tellShown(['nkjv', 'kjv'], 'nkjv');
    open(7);
    expect(acts()).toEqual(['Read chapter', 'Compare']);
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
      expect(acts()).toEqual(['Read chapter', 'Compare', '11 letters, 1 study']);
      press('11 letters, 1 study');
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
    open(11, { onInAppLink });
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
  /* The card had the focus and gave it back to its number as it went: Safari lets go of chosen words then, and a mouse's drag
     lost all but its last letters (both engines, 2026-12-27). */
  it('words chosen in the page put it away and stay chosen', () => {
    render(<Page />);
    num(1).focus();
    fireEvent.click(num(1));
    expect(document.activeElement).toBe(card());
    window.getSelection().selectAllChildren($('.a-link'));
    act(() => { document.dispatchEvent(new Event('selectionchange')); });
    expect(card()).toBeNull();
    expect(String(window.getSelection())).toBe('a link');
    window.getSelection().removeAllRanges();
  });

  it('words longer than the card are a stop for Tab, so the arrow keys reach their end; short ones are none', () => {
    const tall = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(900);
    open(1);
    expect(document.querySelector('.note-card-body').tabIndex).toBe(0);
    tall.mockRestore();
    cleanup();
    open(1);
    expect(document.querySelector('.note-card-body').hasAttribute('tabindex')).toBe(false);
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
  it('opened again without a tap, it lights the study\'s row by its words, whatever stands before them or names the edition on the card', () => {
    const lit = (ref) => {
      const { unmount } = render(<div className="screen-scroll">
        {['Matthew 6:12', 'wedding garment: Colossians\u00a03:9-10', '1 John 3:16'].map((t) => <button key={t} className="scripture-ref"><span>18:35</span><span>{t}</span></button>)}
        <NoteCard id="t-note" item={{ ref }} footnotes={{}} lookup={() => '1. Words'} onClose={() => {}} />
      </div>);
      const rows = [...document.querySelectorAll('[data-note-open]')].map((e) => e.lastChild.textContent.replace(/\u00a0/g, ' '));
      unmount();
      return rows;
    };
    expect(lit('Matthew 6:12 (The Scriptures of Truth)')).toEqual(['Matthew 6:12']);
    expect(lit('Colossians 3:9-10')).toEqual(['wedding garment: Colossians 3:9-10']);
    expect(lit('1 John 3:16')).toEqual(['1 John 3:16']);
    expect(lit('John 3:16')).toEqual([]);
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
    later(() => fireEvent.click(num(2)));
    expect(card()).toBeNull();
  });
  /* A number high on the screen does not move when its card opens, so the second tap of a double tap landed on the lit
     number and shut the card again: the reader saw nothing open (both engines, 2026-12-27). */
  it('a double tap on a number leaves its card open, and its own click is not run twice', () => {
    const seen = vi.fn();
    render(<Page seen={seen} />);
    fireEvent.click(num(2));
    const shown = seen.mock.calls.length;
    fireEvent.click(num(2));
    expect($('.note-card-num').textContent).toBe('2');
    expect(card()).not.toBeNull();
    expect(seen.mock.calls.length).toBe(shown);
  });
  it('a link in the page does its own work, and the card goes', () => {
    const onLink = vi.fn();
    open(1, { onLink });
    fireEvent.click($('.a-link'));
    expect(onLink).toHaveBeenCalledTimes(1);
    expect(card()).toBeNull();
  });
  it('a tap or chosen words in a sheet over it (a word in Hebrew or Greek) leave it open', () => {
    open(1);
    const over = document.body.appendChild(document.createElement('div'));
    over.className = 'select-sheet verse-sheet';
    over.innerHTML = '<p>only begotten</p>';
    fireEvent.click(over.firstChild);
    window.getSelection().selectAllChildren(over.firstChild);
    act(() => { document.dispatchEvent(new Event('selectionchange')); });
    expect(card()).not.toBeNull();
    window.getSelection().removeAllRanges();
    over.remove();
  });
  it('a number the card would cover is lifted clear of it, and pageLifted() says how far (autoscroll asks)', () => {
    const rest = vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(600);   // the card's resting place
    let up = 0, grown = () => {};
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      return /** @type {any} */ (this.className === 'fn-ref' ? { top: 690 - up, bottom: 710 - up } : { top: 0, bottom: 800 });
    });
    vi.stubGlobal('ResizeObserver', class { constructor(f) { grown = f; } observe() { grown(); } disconnect() {} });   // as a browser's: heard once at once
    const before = pageLifted();
    render(<Page />);
    const page = $('.screen-scroll');
    page.scrollBy = vi.fn();
    fireEvent.click(num(1));
    expect(page.scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 128 }));
    expect(pageLifted() - before).toBe(128);                                                  // asked twice before the glide began: one lift
    page.scrollTop = up = 100; rest.mockReturnValue(560);                                     // "Compare" opens in it while the page still glides
    grown();
    expect(pageLifted() - before).toBe(168);
    page.scrollTop = up = 168; rest.mockReturnValue(540);
    grown();
    expect(pageLifted() - before).toBe(188);
    page.scrollTop = up = 0; rest.mockReturnValue(600);                                       // back up, and the next number: a lift of its own
    fireEvent.click(num(2));
    expect(pageLifted() - before).toBe(188 + 128);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  it('a tap that only lifted the page changes nothing', () => {
    open(1);
    window.__scrollLiftPending = true;
    fireEvent.click($('p'));
    expect(card()).not.toBeNull();
    delete window.__scrollLiftPending;
  });
  /* A phone on its side: the bar ends at 66, the card begins at 135, and a number could not rise above 138: it lay under its own
     card, at 180 % nearly every one (both engines, 2026-12-27). */
  it('little room between the bar and the card: the number stands in it, under the "Back to" row where one hangs there', () => {
    const box = (top, bottom) => () => ({ top, bottom, left: 0, right: 9, width: 9, height: bottom - top });
    const lift = (row, tapped) => {
      const { unmount } = render(<Page />);
      const page = $('.screen-scroll');
      page.scrollBy = vi.fn();
      page.getBoundingClientRect = box(66, 340);
      const hung = document.createElement('div');
      hung.className = row;
      hung.getBoundingClientRect = box(66, 110);
      page.prepend(hung);
      const rest = vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(135);
      num(1).getBoundingClientRect = box(200, 218);
      fireEvent.click(tapped());
      const by = page.scrollBy.mock.calls.map(([c]) => c.top);
      unmount();
      rest.mockRestore();
      return by;
    };
    const number = () => num(1), inTheText = () => $('.footnote-list-item button');
    expect(lift('', number)).toEqual([101]);                          // to 99-117: its usual air over the card
    expect(lift('back-hint-row at-head', number)).toEqual([101]);     // that row goes up with the page
    expect(lift('back-hint-row', number)).toEqual([86.5]);            // to 113.5-131.5, in the middle of 110 to 135
    expect(lift('', inTheText)).toEqual([108.5]);                     // its middle, 209, to that of 66 to 135
    expect(lift('mini-title', inTheText)).toEqual([86.5]);            // going up, the page's small title comes back
  });
  /* Safari's engine gives the card its new size first and says "resize" after, in which the page goes back to its place: the
     number was under the card there at every place tried (2026-12-27). */
  it('the phone turned: once the page is at its place again, the number is lifted clear of the card', () => {
    open(1);
    const page = $('.screen-scroll');
    page.scrollBy = vi.fn();
    Object.defineProperty($('.note-card'), 'offsetTop', { configurable: true, value: 186 });
    num(1).getBoundingClientRect = () => ({ top: 186, bottom: 204, left: 0, right: 9, width: 9, height: 18 });
    fireEvent(window, new Event('resize'));
    expect(page.scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 36 }));   // 204 + 18 - 186
    fireEvent.click($('.note-card-x'));
    page.scrollBy.mockClear();
    fireEvent(window, new Event('resize'));
    expect(page.scrollBy).not.toHaveBeenCalled();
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
    later(() => fireEvent.click(num(1)));
    expect(card()).toBeNull();
  });
  /* It stands at the end of the document: "Read chapter" was 44 Tabs from its number, the page carried along (2026-12-27). */
  it('Tab from its number goes into it, and past its last button on in the page', () => {
    render(<Page />);
    num(1).focus();
    fireEvent.click(num(1));
    const stops = [...card().querySelectorAll('button')];
    expect(fireEvent.keyDown(num(2), { key: 'Tab' })).toBe(true);                      // from anywhere else the page's own way
    expect(fireEvent.keyDown(num(1), { key: 'Tab', shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(num(1), { key: 'Tab' })).toBe(false);
    expect(document.activeElement).toBe(stops[0]);
    stops[stops.length - 1].focus();
    expect(fireEvent.keyDown(stops[stops.length - 1], { key: 'Tab' })).toBe(true);
    expect(document.activeElement).toBe(num(1));
  });
  it('stands level with the number it was opened from, higher only where it would run off the foot', () => {
    render(<Page />);
    const levelAt = (/** @type {number} */ top, /** @type {number} */ height) => {
      Object.defineProperty($('.note-card'), 'offsetHeight', { configurable: true, value: height });
      num(1).getBoundingClientRect = () => ({ top, bottom: top + 14, left: 0, right: 9, width: 9, height: 14 });
      fireEvent.click(num(1));
      const at = $('.note-card').style.getPropertyValue('--note-top');
      later(() => fireEvent.click(num(1)));
      return at;
    };
    window.innerHeight = 900;
    expect(levelAt(400, 200)).toBe('382px');
    expect(levelAt(800, 200)).toBe('636px');   // 900 - 64 - 200
    expect(levelAt(80, 200)).toBe('76px');     // never over the bar
  });
});
