// @ts-nocheck: reads the data files with node:fs
/* What stands around a verse (12-22): from the sheet a tap raises, its related verses, the letters that quote it, the
   verse in the other translations and its Hebrew or Greek word by word, one sheet with four lists. The files the app
   loads by itself are put on window. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, screen, fireEvent, within } from '@testing-library/react';
import ReactDOM from 'react-dom';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SelectionToolbar } from './SelectionToolbar.jsx';
import { OriginalText } from '../../utils/original-words.js';
import { quotesKept } from '../components/VerseLines.jsx';
import { snapSelectionRange } from '../../renderer/annotation-engine.jsx';
import { reopenFrom } from '../../hooks/use-from-letter-stack.js';
import { useNotePlace } from '../../hooks/use-note-place.js';
import { FULLSCREEN_GESTURE_EVENT } from '../../utils/fullscreen-gesture-event.js';
import { translationLines } from '../../../../../../../tools/translation-lines.js';
import { isFullscreenGestureTarget } from '../../hooks/use-fullscreen-gesture.js';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '../../data');
const fileGlobal = (/** @type {string} */ name, /** @type {string} */ id) => new Function(readFileSync(DATA + '/' + name, 'utf8') + '; return ' + id + ';')();
const RELATED = fileGlobal('verse-related.js', 'VERSE_RELATED'), CITES = fileGlobal('verse-cites.js', 'VERSE_CITES');
const book = (/** @type {string} */ id, /** @type {string} */ title, /** @type {number} */ num, /** @type {any[]} */ verses) => ({ id, title, chapters: [{ num, sections: [{ verses }] }] });
const BOOKS = {
  john: book('john', 'John', 3, [{ n: 16, text: 'For God so loved the world' }, { n: 17, text: 'For God did not send His Son' }]),
  romans: book('romans', 'Romans', 5, [{ n: 8, text: 'But God demonstrates His own love toward us' }]),
};
const w = /** @type {any} */ (window), g = /** @type {any} */ (globalThis);
/** What words-<book>.js and strongs-<tongue>.js put on window. */
const shipped = (/** @type {string[]} */ ...names) => { const on = /** @type {any} */ ({}); for (const n of names) new Function('window', readFileSync(DATA + '/' + n + '.js', 'utf8'))(on); return on; };
const NAMES = ['BIBLE_BSB', 'TRANSLATION_OPTIONS', 'snapSelectionRange', 'ORIGINAL_WORDS', 'STRONGS', 'StateStore', 'VERSE_RELATED', 'VERSE_CITES', '__ALL_BOOKS', '__openScriptureWeb', 'HL_COLORS', 'HighlightStore', 'AnnotationStore', 'NoteStore', 'SheetHandle', 'useFocusTrap', 'useModalRegistry', 'ReactDOM'];
/** @type {Record<string, PropertyDescriptor | undefined>} */
let saved = {};
/** @type {any} */
let onNavigate;

beforeEach(() => {
  vi.useFakeTimers();
  saved = Object.fromEntries(NAMES.map((n) => [n, Object.getOwnPropertyDescriptor(w, n)]));
  Object.assign(g, {
    VERSE_RELATED: RELATED, VERSE_CITES: CITES, __ALL_BOOKS: BOOKS, TRANSLATION_OPTIONS: translationLines(), ReactDOM, HL_COLORS: ['yellow'], HighlightStore: { get: () => [] },
    AnnotationStore: { get: () => [], getByGroup: () => [], subscribe: () => () => {} }, NoteStore: { get: () => null },
    SheetHandle: (/** @type {any} */ { onClose }) => <button type="button" onClick={onClose}>Close</button>,
    useFocusTrap: () => ({ current: null }), useModalRegistry: () => {},
  });
  onNavigate = vi.fn();
  vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(() => {});   // jsdom drops the selection as focus moves
});
afterEach(() => {
  cleanup();
  const s = window.getSelection(); if (s) s.removeAllRanges();
  for (const n of NAMES) { delete g[n]; const d = saved[n]; if (d) Object.defineProperty(w, n, d); }
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** A finger's tap on the verse; `between` runs after the press. */
function tap(wait = 300, between = () => {}) {
  const el = /** @type {HTMLElement} */ (document.querySelector('[data-hl-key]'));
  const send = (/** @type {string} */ type) => {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 50, clientY: 50, detail: 1 });
    Object.defineProperty(ev, 'pointerType', { value: 'touch' });
    el.dispatchEvent(ev);
  };
  act(() => { send('pointerdown'); between(); send('pointerup'); send('click'); });
  act(() => { vi.advanceTimersByTime(wait); });
}
/** The page with a verse on it, tapped. */
function tapped(/** @type {string} */ key, /** @type {string} */ text, /** @type {string} */ lang, wait = 300) {
  render(<><div className="screen-scroll"><div className="verses-block"><span className="verse" lang={lang}><span data-hl-key={key}>{text}</span></span></div></div>
    <SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} /></>);
  tap(wait);
}
const tile = (/** @type {RegExp} */ name) => within(screen.getByRole('toolbar')).getByRole('button', { name });
const sheet = () => screen.queryByRole('dialog', { name: /^John 3:16$/ });
const inSheet = () => within(/** @type {HTMLElement} */ (sheet()));
const card = () => /** @type {HTMLElement} */ (document.querySelector('.ow-card'));

describe('the lists around a verse', () => {
  it('Related verses: each written out, and one opens with the verse it was opened from', () => {
    tapped('bible:john:3:16', 'For God so loved the world');
    fireEvent.click(tile(/^Related verses$/));
    expect(screen.queryByRole('toolbar'), 'one sheet at a time').toBeNull();
    const row = inSheet().getByRole('button', { name: /^Romans 5:8/ });
    expect(row.textContent).toContain('But God demonstrates His own love toward us');
    expect(sheet().textContent).toContain('OpenBible.info');
    fireEvent.click(row);
    expect(onNavigate).toHaveBeenCalledWith({ type: 'bible', bookId: 'romans', chapter: 5, verse: 8, verseEnd: 8 }, expect.objectContaining({ sourceLetterTitle: 'John 3:16' }));
    expect(sheet()).toBeNull();
  });

  it('a related passage says at its number which verse his Bible leaves out', () => {
    const mark = [43, 44, 45, 46].map((n) => ({ n, text: 'NKJV ' + n }));
    w.__ALL_BOOKS = { ...BOOKS, isaiah: book('isaiah', 'Isaiah', 66, [{ n: 24, text: 'For their worm does not die' }]), mark: book('mark', 'Mark', 9, mark) };
    w.BIBLE_BSB = { isaiah: { 66: [{ n: 24, text: 'for their worm will never die' }] }, mark: { 9: [{ n: 43, text: 'BSB 43' }, { n: 45, text: 'BSB 45' }] } };
    g.StateStore = { get: () => ({ settings: { translation: 'bsb' } }) };
    tapped('bible:isaiah:66:24', 'For their worm will not die');
    fireEvent.click(tile(/^Related verses$/));
    const row = within(screen.getByRole('dialog', { name: /^Isaiah 66:24$/ })).getByRole('button', { name: /^Mark 9:4/ });
    expect(row.querySelector('.ui-row-meta').textContent).toBe('43BSB 43 44Not in this translation 45BSB 45 46Not in this translation …');
  });

  it.each([
    ['the Study Bible’s page', () => tapped('study:matthew-5:3', 'Blessed are the poor in spirit')],
    ['a passage that begins with a verse his Bible leaves out', () => {
      render(<><div className="screen-scroll"><div className="verses-block">{[44, 45].map((n) => <span key={n} className="verse"><span data-hl-key={'bible:mark:9:' + n}>verse {n}</span></span>)}</div></div>
        <SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} /></>);
      const [from, to] = [...document.querySelectorAll('[data-hl-key]')].map((e) => /** @type {Text} */ (e.firstChild)), r = document.createRange();
      r.setStart(from, 0); r.setEnd(to, 5);
      act(() => { const s = /** @type {Selection} */ (window.getSelection()); s.removeAllRanges(); s.addRange(r); document.querySelector('.verses-block').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); vi.advanceTimersByTime(600); });
    }],
  ])('from %s they are in his own Bible', (_where, choose) => {
    w.BIBLE_BSB = { mark: { 9: [{ n: 45, text: 'BSB 45' }] } };
    Object.assign(g, { snapSelectionRange, TRANSLATION_OPTIONS: [{ id: 'nkjv', label: 'NKJV' }, { id: 'bsb', label: 'BSB' }], StateStore: { get: () => ({ settings: { translation: 'bsb' } }) } });
    choose();
    fireEvent.click(tile(/^Related verses$/));
    expect(screen.getByRole('dialog').querySelector('.sc-compare-note').textContent).toMatch(/^BSB · /);
  });

  it.each([
    ['a verse of the Septuagint', 'bible:genesis:1:1', /^John 1:1-3/, /kjv 3 \(KJV\)$/, /^Isaiah 45:18/, /lxx 18$/],
    ['his New Testament, which is another Bible', 'bible:john:1:1', /^John 1:14/, /kjv 14 \(KJV\)$/, /^Genesis 1:1/, /lxx 1$/],
  ])('beside %s, one of the New Testament says whose words it is in, and one of the Old is the Septuagint’s', (_beside, key, inNew, newWords, inOld, oldWords) => {
    vi.stubGlobal('TRANSLATION_OPTIONS', [{ id: 'nkjv', label: 'NKJV', desc: 'x' }, { id: 'kjv', label: 'KJV', desc: 'x' }, { id: 'lxx', label: 'LXX', ot: true, desc: 'Septuagint — in English' }]);
    vi.stubGlobal('StateStore', { get: () => ({ settings: { translation: 'lxx', bibleBefore: 'kjv' } }), subscribe: () => () => {} });
    vi.stubGlobal('BIBLE_KJV', { john: { 1: [{ n: 1, text: 'kjv 1' }, { n: 2, text: 'kjv 2' }, { n: 3, text: 'kjv 3' }, { n: 14, text: 'kjv 14' }] } });
    vi.stubGlobal('BIBLE_LXX', { genesis: { 1: [{ n: 1, text: 'lxx 1' }] }, isaiah: { 45: [{ n: 18, text: 'lxx 18' }] } });
    tapped(key, 'words');
    fireEvent.click(tile(/^Related verses$/));
    const words = (/** @type {RegExp} */ name) => screen.getByRole('button', { name }).textContent;
    expect(words(inNew)).toMatch(newWords);
    expect(words(inOld)).toMatch(oldWords);
    expect(screen.getByRole('dialog').querySelector('.sc-compare-note:last-child').textContent).toMatch(/^LXX · /);
    vi.unstubAllGlobals();
  });

  it('Back from it opens the sheet again: the same list, as far down as it was', () => {
    tapped('bible:john:3:16', 'For God so loved the world');
    fireEvent.click(tile(/^Related verses$/));
    /** @type {HTMLElement} */ (sheet().querySelector('.verse-sheet-list')).scrollTop = 400;
    fireEvent.click(inSheet().getByRole('button', { name: /^Romans 5:8/ }));
    expect(sheet()).toBeNull();
    const { sourceSheet } = onNavigate.mock.calls[0][1];
    act(() => { reopenFrom({ sourceSheet: JSON.parse(JSON.stringify(sourceSheet)) }); vi.advanceTimersByTime(1); });   // a tab is kept as JSON
    expect(inSheet().getByRole('button', { name: /^Romans 5:8/ })).toBeTruthy();
    expect(/** @type {HTMLElement} */ (sheet().querySelector('.verse-sheet-list')).scrollTop).toBe(400);
    fireEvent.click(inSheet().getByRole('radio', { name: 'Compare' }));
    expect(/** @type {HTMLElement} */ (sheet().querySelector('.verse-sheet-list')).scrollTop, 'another list starts at its top').toBe(0);
  });

  it('the Scripture Web opens on the verse from the foot of that list, where the page has a door', () => {
    const open = vi.fn(() => true);
    w.__openScriptureWeb = open;
    tapped('bible:john:3:16', 'For God so loved the world');
    fireEvent.click(tile(/^Related verses$/));
    fireEvent.click(inSheet().getByRole('button', { name: 'See it in the Scripture Web' }));
    expect(open).toHaveBeenCalledWith({ verse: { bookId: 'john', chapter: 3, verse: 16, verseEnd: 16 } });   // to go there: no check
    expect(sheet()).toBeNull();
  });

  it('the tile says how many letters and studies quote it, and the list has them apart; with none it cannot be pressed', () => {
    tapped('bible:john:3:16', 'For God so loved the world');
    const said = tile(/letters?, /).textContent || '', [, letters, studies] = /^(\d+ letters?), (\d+ stud(?:y|ies))$/.exec(said) || [];
    fireEvent.click(tile(/letters?, /));
    const labels = [...sheet().querySelectorAll('.verse-sheet-list > .ui-label')];
    expect(labels.map((l) => l.textContent)).toEqual([letters, studies]);
    const rows = [...sheet().querySelectorAll('.verse-sheet-list > *')], second = rows.indexOf(labels[1]);
    expect(second - 1).toBe(Number.parseInt(letters, 10));
    // a study once, however many of its pages: they are named over their rows
    expect(new Set(rows.slice(second + 1).map((r) => (r.querySelector('.ui-row-over')?.textContent || '').split(' · ')[0])).size).toBe(Number.parseInt(studies, 10));
    cleanup();
    tapped('bible:genesis:22:8', 'And Abraham said');
    expect(tile(/^1 study$/)).toBeTruthy();   // "1 letter" stood here for a page of More Than a Man (12-25)
    cleanup();
    tapped('bible:1-chronicles:1:2', 'Cainan, Mahalalel, Jared');
    expect(/** @type {HTMLButtonElement} */ (tile(/^No letters$/)).disabled).toBe(true);
  });

  it('the letters did not come: it says so and asks again, instead of "Loading…" for good', async () => {
    delete g.VERSE_CITES;
    render(<SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} />);
    act(() => { window.dispatchEvent(new CustomEvent('vot:verse-sheet', { detail: { tab: 'letters', label: 'John 3:16', parts: [{ bookId: 'john', chapter: 3, verse: 16, verseEnd: 16 }] } })); });
    const list = /** @type {HTMLElement} */ (document.querySelector('.verse-sheet-list'));
    const script = () => /** @type {HTMLElement} */ ([...document.querySelectorAll('script[src*="verse-cites"]')].pop());
    await act(async () => { script().dispatchEvent(new Event('error')); });
    expect(list.textContent).toContain('Couldn’t load the letters');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(list.textContent).toBe('Loading…');
    await act(async () => { script().dispatchEvent(new Event('error')); });
    expect(list.textContent, 'and says it again').toContain('Couldn’t load the letters');
  });

  it('Back to them after the app was opened again, the file still on its way: as far down as it was once they come', async () => {
    delete g.VERSE_CITES;
    render(<SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} />);
    act(() => { window.dispatchEvent(new CustomEvent('vot:verse-sheet', { detail: { tab: 'letters', label: 'Matthew 24', parts: [{ bookId: 'matthew-plain', chapter: 24 }], but: '', top: 4000 } })); });
    const list = /** @type {HTMLElement} */ (document.querySelector('.verse-sheet-list'));
    expect(list.textContent).toBe('Loading…');
    list.scrollTop = 0;   // where a browser keeps a list with one line in it
    g.VERSE_CITES = CITES;
    await act(async () => { /** @type {HTMLElement} */ ([...document.querySelectorAll('script[src*="verse-cites"]')].pop()).dispatchEvent(new Event('load')); });
    expect(list.querySelectorAll('.verse-sheet-row').length).toBeGreaterThan(20);
    expect(list.scrollTop).toBe(4000);
    expect(screen.getByRole('dialog', { name: 'Letters and studies for Matthew 24' }), 'the Study Bible’s choice for a verse is no quote of it').toBeTruthy();
  });

  it('from a chapter’s end or a footnote: the letters alone, without the one he is in, and Back opens them again', () => {
    render(<SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} />);
    const ask = (/** @type {any} */ detail) => act(() => { window.dispatchEvent(new CustomEvent('vot:verse-sheet', { detail })); });
    const at = { tab: 'letters', label: 'John 3', parts: [{ bookId: 'john', chapter: 3 }] }, rows = () => document.querySelectorAll('.verse-sheet-row').length;
    ask({ ...at, but: '' });
    expect(screen.getByRole('dialog', { name: 'Letters and studies that quote John 3' })).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    const n = rows();
    expect(n).toBeGreaterThan(5);
    ask({ ...at, but: 'three/born-again' });
    expect(screen.getByRole('dialog', { name: 'Other letters and studies that quote John 3' })).toBeTruthy();
    expect(rows()).toBe(n - 1);
    fireEvent.click(/** @type {HTMLElement} */ (document.querySelector('.verse-sheet-row')));
    expect(screen.queryByRole('dialog')).toBeNull();
    const { sourceSheet } = onNavigate.mock.calls[0][1];
    act(() => { reopenFrom({ sourceSheet: JSON.parse(JSON.stringify(sourceSheet)) }); vi.advanceTimersByTime(1); });
    expect(rows()).toBe(n - 1);
  });

  it('Compare: the NKJV first, and from one list to another in the same sheet', async () => {
    tapped('bible:john:3:16', 'For God so loved the world');
    fireEvent.click(tile(/^Compare translations$/));
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    const first = /** @type {HTMLElement} */ (sheet().querySelector('.sc-compare-row'));
    expect(first.textContent).toContain('NKJV');
    expect(first.textContent).toContain('For God so loved the world');
    fireEvent.click(inSheet().getByRole('radio', { name: 'Related verses' }));
    expect(inSheet().getByRole('button', { name: /^Romans 5:8/ })).toBeTruthy();
    fireEvent.click(inSheet().getByRole('button', { name: 'Close' }));
    expect(sheet()).toBeNull();
  });

  it('Greek: each word over its English, the first one’s card open, and a tap on another shows that one’s', async () => {
    Object.assign(g, shipped('words-john', 'strongs-greek'));
    tapped('bible:john:3:16', 'For God so loved the world');
    fireEvent.click(tile(/Greek$/));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    const words = [...sheet().querySelectorAll('.ow-word')];
    expect(words).toHaveLength(26);
    expect(words[0].getAttribute('aria-checked')).toBe('true');
    expect(card().textContent).toContain('houtōs');
    // the Greek inside Strong's English is marked as Greek, so it is said as Greek and drawn to the size of the words round it
    expect([...card().querySelectorAll('span[lang="el"]')].map((e) => e.textContent)).toEqual(['οὕτως', 'οὗτος', 'οὕτω']);
    fireEvent.click(inSheet().getByRole('radio', { name: 'ἠγάπησεν loved' }));
    expect(card().textContent).toContain('to love (in a social or moral sense)');
    expect(card().textContent).toContain('Strong’s G25, ἀγαπάω');
    expect(words[2].querySelector('span').getAttribute('lang')).toBe('el');
    expect(sheet().textContent).toContain('STEPBible.org (CC BY)');
  });

  it.each([['bsb', 'ἀγάπης', /^Philippians 2:3/], ['kjv', 'ἐριθείας', /^2 Corinthians 2:17/]])('the Greek and the related verses of the words on the page: Philippians 1:16 of the %s, whose 16 and 17 may change places', async (translation, word, related) => {
    Object.assign(g, shipped('words-philippians', 'strongs-greek'));
    w.__ALL_BOOKS = { ...BOOKS, philippians: book('philippians', 'Philippians', 1, [{ n: 16, text: 'The former' }, { n: 17, text: 'but the latter' }]) };
    g.StateStore = { get: () => ({ settings: { translation } }) };
    tapped('bible:philippians:1:16', 'The latter do so in love');
    fireEvent.click(tile(/Greek$/));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    const list = within(screen.getByRole('dialog', { name: /^Philippians 1:16$/ }));
    expect(list.getAllByRole('radio', { name: /^(ἀγάπης|ἐριθείας) / }).map((e) => e.querySelector('span').textContent)).toEqual([word]);
    fireEvent.click(list.getByRole('radio', { name: 'Related verses' }));
    expect(document.querySelector('.verse-sheet-row').textContent).toMatch(related);
  });

  it('Hebrew: from the right, and a word Strong gives no number has only its grammar', async () => {
    Object.assign(g, shipped('words-genesis', 'strongs-hebrew'));
    tapped('bible:genesis:4:15', 'And the LORD said to him');
    fireEvent.click(tile(/Hebrew$/));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    const box = /** @type {HTMLElement} */ (document.querySelector('.ow-words'));
    expect(box.getAttribute('dir')).toBe('rtl');
    fireEvent.click([...box.querySelectorAll('.ow-word')].find((b) => /to him$/.test(b.textContent || '')));
    expect(card().textContent).toContain('with “him, his”');
    expect(card().textContent).not.toContain('Strong');
  });

  it('Aramaic is called so, and lies from the right like the Hebrew', async () => {
    Object.assign(g, shipped('words-daniel', 'strongs-hebrew'));
    tapped('bible:daniel:2:31', 'You, O king, were watching');
    fireEvent.click(tile(/(Hebrew|Aramaic)$/));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    const list = within(screen.getByRole('dialog', { name: /^Daniel 2:31$/i }));
    expect(list.getByRole('radio', { name: 'Aramaic' }).getAttribute('aria-checked')).toBe('true');
    expect(list.getByRole('radiogroup', { name: 'Aramaic' }).querySelector('.ow-words').getAttribute('dir')).toBe('rtl');
    fireEvent.click(list.getByRole('radio', { name: /O king$/ }));
    expect(card().textContent).toContain('(Aramaic) corresponding to H4428');
    expect(card().querySelector('.ow-entry span[lang="he"][dir="rtl"]')).toBeTruthy();
    expect(card().textContent).toContain('times in the Old Testament');
  });

  it('with the Hebrew and Greek on the page, a tap opens the word under the finger, and no menu', async () => {
    Object.assign(g, shipped('words-john', 'strongs-greek'));
    const text = OriginalText.verses({ bookId: 'john', chapter: 3, verse: 16, verseEnd: 16 })[0].words.map((x) => x.text).join(' ');
    /** @type {any} */ (document).caretPositionFromPoint = () => ({ offsetNode: document.querySelector('[data-hl-key]')?.firstChild, offset: text.indexOf('κόσμον') + 3 });
    tapped('bible:john:3:16', text, 'el');
    delete (/** @type {any} */ (document)).caretPositionFromPoint;
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(sheet().querySelector('.ow-word[aria-checked="true"]').textContent).toBe('κόσμον, world,');
    fireEvent.click(inSheet().getByRole('radio', { name: 'Related verses' }));
    expect(inSheet().getByRole('button', { name: /^Romans 5:8/ }).textContent, 'the verses around it are in English').toContain('But God demonstrates His own love toward us');
  });

  describe('the same words where they stand elsewhere', () => {
    const john = () => OriginalText.verses({ bookId: 'john', chapter: 3, verse: 16, verseEnd: 16 })[0].words.map((x) => x.text).join(' ');
    const settled = () => act(async () => { await vi.advanceTimersByTimeAsync(10); });
    const onWord = () => document.querySelector('.ow-word[aria-checked="true"]').textContent;
    /** A row whose own tap is `row`, with the verse in Greek; the caret under the finger is on `word`. */
    const elsewhere = (/** @type {string} */ word, row = vi.fn()) => {
      Object.assign(g, shipped('words-john', 'strongs-greek'));
      const text = john();
      render(<><div className="there" onClick={row} onKeyDown={row}>John 3:16 {quotesKept(text, 'bible:john:3:16')}</div>
        <SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} /></>);
      const run = /** @type {HTMLElement} */ (document.querySelector('[data-ow]'));
      /** @type {any} */ (document).caretPositionFromPoint = () => ({ offsetNode: run.firstChild, offset: text.indexOf(word) + 1 });
      return { row, run };
    };
    afterEach(() => { delete (/** @type {any} */ (document)).caretPositionFromPoint; });

    it('a tap opens the card of the word, and the row under it keeps still; a tap beside it is the row’s', async () => {
      const { row, run } = elsewhere('μονογενῆ');
      fireEvent.pointerDown(run); fireEvent.click(run);
      await settled();
      expect(onWord()).toBe('μονογενῆ only begotten');
      expect(row).not.toHaveBeenCalled();
      fireEvent.click(document.querySelector('.there'));
      expect(row).toHaveBeenCalledTimes(1);
    });

    it('a mark on the second of two words written alike opens that one, not the first', async () => {
      Object.assign(g, shipped('words-genesis', 'strongs-hebrew'));
      const words = OriginalText.verses({ bookId: 'genesis', chapter: 4, verse: 1, verseEnd: 1 })[0].words.map((x) => x.text);
      const last = words.lastIndexOf('אֶת־'), before = words.slice(0, last).join(' ').replace(/־ /g, '־'), at = before.length + (before.endsWith('־') ? 0 : 1);
      expect(words.indexOf('אֶת־')).toBeLessThan(last);
      render(<><p data-hl-key="bible:genesis:4:1">{words.join(' ').replace(/־ /g, '־')}</p><div>{quotesKept('אֶת־', 'bible:genesis:4:1', at)}</div>
        <SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} /></>);
      const run = /** @type {HTMLElement} */ (document.querySelector('[data-ow]'));
      /** @type {any} */ (document).caretPositionFromPoint = () => ({ offsetNode: run.firstChild, offset: 1 });
      fireEvent.pointerDown(run); fireEvent.click(run);
      await settled();
      expect([...document.querySelectorAll('.ow-word')].findIndex((e) => e.getAttribute('aria-checked') === 'true')).toBe(last);
    });

    it('on the card of a link of several verses it opens the word in its own verse', async () => {
      Object.assign(g, shipped('words-john', 'strongs-greek'));
      const text = OriginalText.verses({ bookId: 'john', chapter: 3, verse: 16, verseEnd: 18 }).flatMap((v) => v.words).map((x) => x.text).join(' ');
      render(<><div>{quotesKept(text, 'bible:john:3:16 bible:john:3:18')}</div><SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} /></>);
      const run = /** @type {HTMLElement} */ (document.querySelector('[data-ow]'));
      /** @type {any} */ (document).caretPositionFromPoint = () => ({ offsetNode: run.firstChild, offset: text.indexOf('πιστεύων εἰς αὐτὸν οὐ') + 1 });
      fireEvent.pointerDown(run); fireEvent.click(run);
      await settled();
      expect(document.querySelector('.verse-sheet h2')?.textContent).toBe('John 3:16-18');
      expect(onWord()).toMatch(/^πιστεύων/);
      expect([...document.querySelectorAll('.sc-compare-vn')].map((n) => n.textContent)).toEqual(['16', '17', '18']);
      cleanup();
      render(<><div>{quotesKept(text, 'bible:john:3')}</div><SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} /></>);
      expect(document.querySelector('[data-ow]'), 'words that name no verse open nothing').toBeNull();
    });

    it('in a footnote’s card: a page opened from it puts the footnote away, and Back has both again', async () => {
      const text = 'μονογενῆ', put = vi.fn();
      const Page = () => {
        const [item, setItem] = React.useState(/** @type {any} */ ({ ref: 'John 3:16' })), cardRef = React.useRef(null);
        useNotePlace({ item, cardRef, rail: false, onClose: () => { put(); setItem(null); } });
        return <div ref={cardRef}>{quotesKept(text, 'bible:john:3:16')}</div>;
      };
      render(<><Page /><SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} /></>);
      fireEvent.click(/** @type {HTMLElement} */ (document.querySelector('[data-ow]')));
      await settled();
      expect(put).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('radio', { name: 'Related verses' }));
      fireEvent.click(/** @type {HTMLElement} */ (document.querySelector('.verse-sheet-row')));
      expect(put).toHaveBeenCalledTimes(1);
      expect(onNavigate.mock.calls[0][1]).toMatchObject({ sourceNote: { ref: 'John 3:16' }, sourceSheet: { tab: 'related' } });
    });

    it('Enter and Space open its first word; another key is not taken', async () => {
      const { row, run } = elsewhere('οὕτως');
      expect([run.getAttribute('role'), run.tabIndex, run.lang]).toEqual(['button', 0, 'el']);
      fireEvent.keyDown(run, { key: 'j' });
      expect(document.querySelector('.verse-sheet')).toBeNull();
      expect(row).toHaveBeenCalledTimes(1);
      fireEvent.keyDown(run, { key: 'Enter' });
      await settled();
      expect(onWord()).toBe('οὕτως Thus');
    });

    it('while words are chosen a tap lets them go, and opens nothing', async () => {
      const { run } = elsewhere('κόσμον');
      window.getSelection().selectAllChildren(run);
      fireEvent.pointerDown(run);
      window.getSelection().removeAllRanges();
      fireEvent.click(run);
      await settled();
      expect(document.querySelector('.verse-sheet')).toBeNull();
      fireEvent.pointerDown(run); fireEvent.click(run);
      await settled();
      expect(onWord()).toBe('κόσμον, world,');
    });

    it('a word far down a long passage stands under the whole of it, which its words are', async () => {
      Object.assign(g, shipped('words-john', 'strongs-greek'));
      const text = OriginalText.verses({ bookId: 'john', chapter: 3, verse: 1, verseEnd: 36 }).flatMap((v) => v.words).map((x) => x.text).join(' ');
      render(<><div>{quotesKept(text, 'bible:john:3:1 bible:john:3:36')}</div><SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} /></>);
      const run = /** @type {HTMLElement} */ (document.querySelector('[data-ow]')), title = () => document.querySelector('.verse-sheet h2')?.textContent;
      /** @type {any} */ (document).caretPositionFromPoint = () => ({ offsetNode: run.firstChild, offset: text.lastIndexOf('ζωήν') + 1 });
      fireEvent.click(run);
      await settled();
      expect(onWord()).toMatch(/^ζωήν/);
      expect(title()).toBe('John 3:1-36');
      fireEvent.click(screen.getByRole('radio', { name: 'Compare' }));
      expect(title(), 'the first twelve are compared').toBe('John 3:1-12');
    });

    it('a finger that stops a rolling page, or rests on it, opens nothing, as in a chapter; the next tap does', async () => {
      const { run } = elsewhere('κόσμον');
      const press = (rest = 60) => {
        const send = (/** @type {string} */ type) => run.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true }), { pointerType: 'touch' }));
        act(() => { send('pointerdown'); vi.advanceTimersByTime(rest); send('pointerup'); send('click'); });
        return settled();
      };
      fireEvent.scroll(document.querySelector('.there'));
      await press();
      expect(document.querySelector('.verse-sheet'), 'it stopped the page').toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      await press(420);
      expect(document.querySelector('.verse-sheet'), 'it rested').toBeNull();
      await press();
      expect(onWord()).toBe('κόσμον, world,');
    });

    it('a screen reader’s click, which no finger comes before, opens the word though words were chosen a while ago', async () => {
      const { run } = elsewhere('κόσμον');
      window.getSelection().selectAllChildren(run);
      fireEvent.pointerDown(run);
      window.getSelection().removeAllRanges();
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      fireEvent.click(run);
      await settled();
      expect(onWord()).toBe('κόσμον, world,');
    });

    it('on a page of its own (a journal entry) two taps are full screen, and open nothing', async () => {
      Object.assign(g, shipped('words-john', 'strongs-greek'));
      render(<><div className="screen-scroll">{quotesKept(john(), 'bible:john:3:16')}</div><SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} /></>);
      const run = document.querySelector('[data-ow]'), wait = (/** @type {number} */ ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
      expect(isFullscreenGestureTarget(run)).toBe(true);
      fireEvent.pointerDown(run); fireEvent.click(run);
      await wait(150);
      fireEvent.pointerDown(run);
      document.dispatchEvent(new CustomEvent(FULLSCREEN_GESTURE_EVENT, { detail: { x: 0, y: 0 } }));
      fireEvent.click(run);
      await wait(1000);
      expect(document.querySelector('.verse-sheet')).toBeNull();
      fireEvent.pointerDown(run); fireEvent.click(run);
      await wait(300);
      expect(onWord()).toBe('οὕτως Thus');
    });

    it('in its chapter a verse opens with Enter; Space goes on paging', async () => {
      Object.assign(g, shipped('words-john', 'strongs-greek'));
      render(<><span className="verse" lang="el" tabIndex={0}><sup>16</sup><span data-hl-key="bible:john:3:16">{john()}</span></span>
        <SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} /></>);
      const verse = document.querySelector('.verse');
      expect(fireEvent.keyDown(verse, { key: ' ' }), 'not taken').toBe(true);
      expect(document.querySelector('.verse-sheet')).toBeNull();
      fireEvent.keyDown(verse, { key: 'Enter' });
      await settled();
      expect(onWord()).toBe('οὕτως Thus');
    });

    it('a number in Strong’s entry opens that entry in the card, with a way back', async () => {
      const { run } = elsewhere('ἠγάπησεν');
      fireEvent.pointerDown(run); fireEvent.click(run);
      await settled();
      const link = () => within(card()).getByRole('button', { name: /^G5368/ });
      expect(link().textContent).toBe('G5368 (φιλέω)');
      fireEvent.click(link());
      await settled();
      expect(card().textContent).toContain('to be a friend to');
      expect(onWord(), 'the word of the verse stays the one chosen').toBe('ἠγάπησεν loved');
      fireEvent.click(within(card()).getByRole('button', { name: 'Back to ἠγάπησεν' }));
      expect(card().textContent).toContain('Strong’s G25, ἀγαπάω');
      expect(within(card()).queryByRole('button', { name: /^Back to/ })).toBeNull();
    });
  });

  it('a tap on the verse’s number opens its first word', async () => {
    Object.assign(g, shipped('words-john', 'strongs-greek'));
    render(<><div className="screen-scroll"><div className="verses-block"><span className="verse" lang="el"><sup className="verse-num">16</sup><span data-hl-key="bible:john:3:16">οὕτως γὰρ ἠγάπησεν ὁ θεὸς τὸν κόσμον</span></span></div></div>
      <SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} /></>);
    /** @type {any} */ (document).caretPositionFromPoint = () => ({ offsetNode: document.querySelector('sup')?.firstChild, offset: 1 });
    fireEvent.click(document.querySelector('sup'));
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    delete (/** @type {any} */ (document)).caretPositionFromPoint;
    expect(document.querySelector('.ow-word[aria-checked="true"]')?.textContent).toBe('οὕτως Thus');
  });

  it('words still in English under that setting (the Study Bible, an edition on its way) have the menu', () => {
    g.StateStore = { get: () => ({ settings: { translation: 'orig' } }) };
    tapped('study:matthew-5:3', 'Blessed are the poor in spirit');
    expect(tile(/Greek$/)).toBeTruthy();
    expect(document.querySelector('.verse-sheet')).toBeNull();
  });

  it('two taps on such a word are full screen, as anywhere, and open nothing', () => {
    Object.assign(g, shipped('words-john', 'strongs-greek'));
    tapped('bible:john:3:16', 'οὕτως γὰρ ἠγάπησεν', 'el', 150);
    expect(sheet()).toBeNull();
    tap(1000, () => { document.dispatchEvent(new CustomEvent(FULLSCREEN_GESTURE_EVENT, { detail: { x: 50, y: 50 } })); });
    expect(sheet()).toBeNull();
    tap();
    expect(sheet()).not.toBeNull();
  });

  it('says when the words could not come, and tries again', async () => {
    let there = false;
    vi.spyOn(OriginalText, 'load').mockImplementation(() => (there ? Promise.resolve() : Promise.reject(new Error('offline'))));
    tapped('bible:john:3:16', 'For God so loved the world');
    fireEvent.click(tile(/Greek$/));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(sheet().textContent).toContain('Couldn’t load the Greek');
    there = true;
    Object.assign(g, shipped('words-john', 'strongs-greek'));
    fireEvent.click(inSheet().getByRole('button', { name: 'Try again' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(sheet().querySelectorAll('.ow-word')).toHaveLength(26);
  });
});
