/* A psalm's title ("A Psalm of David.") opens the box of its first verse in most Bibles and stands over the verse (VerseLines.jsx). A tap
   chose, marked and copied it with the verse; the verse begins at its number (12-25). A mark made before took the title in: it is a mark
   on the whole verse still, with its color lit, its Remove, and one mark when it is given another color. */

import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent, screen, within } from '@testing-library/react';
import { SelectionToolbar } from './SelectionToolbar.jsx';
import { linesFrom } from '../components/VerseLines.jsx';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { HighlightableText, snapSelectionRange } from '../../renderer/annotation-engine.jsx';
import { marksWholeVerse } from '../../utils/whole-verse.js';
import { fromFirstWord } from '../../utils/reading-range.js';
import { allWords } from './verse-tap.js';

const TITLE = 'A Psalm of David.', VERSE = 'The LORD is my shepherd; I shall not want.', ONE = TITLE + ' ' + VERSE, TWO = 'He makes me to lie down in green pastures;';
const KEY = 'bible:psalms:23:1';
const g = /** @type {any} */ (globalThis);
const NAMES = ['HL_COLORS', 'HighlightStore', 'AnnotationStore', 'NoteStore', 'hlId', 'snapSelectionRange', 'marksWholeVerse', 'ConfirmStrip', 'StateStore'];

const Page = ({ poem = true, code = 'TA18A25', text = ONE }) => (
  <>
    <div className="screen-scroll" data-translation="nkjv"><div className="verses-block">
      <span className="verse"><span className="verse-num">1 </span><HighlightableText text={text} hlKey={KEY} lines={linesFrom(code, 1, text, poem)} /> </span>
      <span className="verse"><span className="verse-num">2 </span><HighlightableText text={TWO} hlKey="bible:psalms:23:2" /> </span>
    </div></div>
    <SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} />
  </>
);
const block = () => /** @type {HTMLElement} */ (document.querySelector('[data-hl-key="' + KEY + '"]'));
const sheet = () => /** @type {HTMLElement} */ (screen.getByRole('toolbar'));
const kept = () => AnnotationStore.get(KEY).map((a) => [a.color, a.start, a.end, a.text]);
const press = (/** @type {string} */ role, /** @type {string} */ n) => act(() => { fireEvent.click(within(sheet()).getByRole(role, { name: n })); vi.advanceTimersByTime(400); });
function tap() {
  const el = /** @type {Element} */ (block().lastElementChild || block());
  act(() => {
    for (const type of ['pointerdown', 'pointerup']) {
      const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 50, clientY: 50 });
      Object.defineProperty(ev, 'pointerType', { value: 'touch' }); Object.defineProperty(ev, 'isPrimary', { value: true });
      el.dispatchEvent(ev);
    }
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: 50, clientY: 50 }));
  });
  act(() => { vi.advanceTimersByTime(600); });
}

beforeEach(() => {
  localStorage.clear();
  AnnotationStore.replaceAll({}); NoteStore.replaceAll({});
  let n = 0;
  Object.assign(g, { HL_COLORS: ['yellow', 'green', 'pink'], HighlightStore: AnnotationStore, AnnotationStore, NoteStore, hlId: () => 'new' + n++, snapSelectionRange, marksWholeVerse,
    ConfirmStrip: (/** @type {any} */ { question, onConfirm }) => <button type="button" onClick={onConfirm}>{question}</button> });
  Range.prototype.getBoundingClientRect = () => /** @type {any} */ ({ left: 10, top: 100, right: 60, bottom: 120, width: 50, height: 20 });
  vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(() => {});
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  const s = window.getSelection(); if (s) s.removeAllRanges();
  for (const k of NAMES) delete g[k];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a psalm\u2019s first verse under its title', () => {
  it.each([['in lines', true], ['run on', false]])('a tap chooses and marks the verse, not its title (%s)', (_n, poem) => {
    render(<Page poem={poem} />);
    tap();
    expect(String(window.getSelection()).trim()).toBe(VERSE);
    press('radio', 'green highlight');
    expect(kept()).toEqual([['green', TITLE.length + 1, ONE.length, VERSE]]);
    expect(block().textContent, 'the characters every mark counts by are the same').toBe(ONE);
  });

  it('a mark from before, with the title in it, is on the whole verse: lit, recolored in its place, removed', () => {
    act(() => { AnnotationStore.add(KEY, { id: 'old', groupId: 'old', kind: 'highlight', created: 1, color: 'yellow', start: 0, end: ONE.length, text: ONE }); });
    render(<Page />);
    expect([...block().querySelectorAll('mark')].map((m) => m.textContent).join('')).toContain('The LORD is my shepherd;');
    tap();
    expect(within(sheet()).getAllByRole('radio', { checked: true }).map((e) => e.getAttribute('aria-label'))).toEqual(['Highlight', 'yellow highlight']);
    press('radio', 'pink highlight');
    expect(AnnotationStore.get(KEY)).toHaveLength(1);
    expect(kept()[0][0]).toBe('pink');
  });

  it('one mark too where the title ends in no stop ("Alef"): the verse keeps its own', () => {
    const text = 'Alef Bienaventurados los perfectos de camino.';
    act(() => { AnnotationStore.add(KEY, { id: 'old', groupId: 'old', kind: 'highlight', created: 1, color: 'yellow', start: 0, end: text.length, text }); });
    render(<Page code="TP5" text={text} />);
    tap();
    press('radio', 'green highlight');
    expect(kept()).toEqual([['green', 5, text.length, text.slice(5)]]);
  });

  it('a note on such a mark stays with it when the color changes', () => {
    act(() => {
      AnnotationStore.add(KEY, { id: 'n', groupId: 'n', kind: 'highlight', created: 1, color: 'yellow', start: 0, end: ONE.length, text: ONE });
      NoteStore.set('n', { color: 'yellow', body: 'David was a shepherd.', fullText: ONE, keys: [KEY] });
    });
    render(<Page />);
    tap();
    press('radio', 'pink highlight');
    expect(AnnotationStore.get(KEY).map((a) => [a.groupId, a.color])).toEqual([['n', 'pink']]);
    expect(NoteStore.get('n')).toMatchObject({ body: 'David was a shepherd.', color: 'pink' });
  });

  it('all the words of a verse are its own, whatever a title over them says', () => {
    render(<Page />);
    expect(allWords(block(), ONE, TITLE.length + 1, ONE.length)).toBe(true);
    expect(allWords(block(), ONE, 0, ONE.length)).toBe(true);
    expect(allWords(block(), ONE, TITLE.length + 5, ONE.length)).toBe(false);
    expect(allWords(block(), ONE, 0, TITLE.length)).toBe(false);
    expect(allWords(null, 'One two.', 0, 7)).toBe(true);
    expect(allWords(null, 'One two.', 4, 7)).toBe(false);
  });

  it('only a psalm\u2019s title: the words that open Zechariah 12 stay the verse\u2019s, and so does the letter over Psalm 119:9', () => {
    const from = (/** @type {string} */ key, /** @type {number} */ n) => {
      document.body.innerHTML = '<span data-hl-key="' + key + '"><span class="verse-title">Title.</span><span class="verse-num-at" data-n="' + n + '"></span>Words.</span>';
      const el = /** @type {Element} */ (document.body.firstElementChild), r = document.createRange();
      r.selectNodeContents(el); fromFirstWord(r, el);
      return r.toString();
    };
    expect(from('bible:psalms:3:1', 1)).toBe('Words.');
    expect(from('bible:zechariah:12:1', 1)).toBe('Title.Words.');
    expect(from('bible:psalms:119:9', 9)).toBe('Title.Words.');
  });
});
