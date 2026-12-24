/* A verse marked in one Bible and read in another (2026-12-24). The page keeps the mark on the verse: whole where the whole verse
   was marked, else a dotted line under it (annotation-engine.jsx). The sheet goes by where the mark stands on this page: a tap opens
   the verse with the mark's color lit and Remove, and another color goes to the mark itself. What was kept is never made anew:
   the words stay those of the Bible they were marked in. */

import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent, screen, within } from '@testing-library/react';
import { SelectionToolbar } from './SelectionToolbar.jsx';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { HighlightableText, snapSelectionRange } from '../../renderer/annotation-engine.jsx';
import { marksWholeVerse } from '../../utils/whole-verse.js';

const KJV = 'For God so loved the world, that he gave his only begotten Son.';
const KEY = 'bible:john:3:16';
const g = /** @type {any} */ (globalThis);
const NAMES = ['HL_COLORS', 'HighlightStore', 'AnnotationStore', 'NoteStore', 'hlId', 'snapSelectionRange', 'marksWholeVerse', 'ConfirmStrip', 'modalRegistry', 'StateStore'];

const Page = () => (
  <>
    <div className="screen-scroll"><div className="verses-block"><span className="verse"><span className="verse-num">16 </span><HighlightableText text={KJV} hlKey={KEY} /> </span></div></div>
    <SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} />
  </>
);
const block = () => /** @type {HTMLElement} */ (document.querySelector('[data-hl-key="' + KEY + '"]'));
const sheet = () => /** @type {HTMLElement} */ (screen.getByRole('toolbar'));
const kept = () => AnnotationStore.get(KEY).map((a) => [a.id, a.kind, a.color, a.start, a.end, a.text]);
const lit = () => within(sheet()).getAllByRole('radio', { checked: true }).map((e) => e.getAttribute('aria-label'));
const press = (/** @type {string} */ role, /** @type {string} */ n) => act(() => { fireEvent.click(within(sheet()).getByRole(role, { name: n })); vi.advanceTimersByTime(400); });

function tap(/** @type {Element} */ el) {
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
const hold = (/** @type {string} */ word) => {
  const walk = document.createTreeWalker(block(), NodeFilter.SHOW_TEXT), r = document.createRange();
  let t; while ((t = /** @type {Text} */ (walk.nextNode())) && !t.data.includes(word)) { /* on */ }
  r.setStart(/** @type {Text} */ (t), /** @type {Text} */ (t).data.indexOf(word)); r.setEnd(/** @type {Text} */ (t), /** @type {Text} */ (t).data.indexOf(word) + word.length);
  act(() => { const s = /** @type {Selection} */ (window.getSelection()); s.removeAllRanges(); s.addRange(r); block().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); vi.advanceTimersByTime(600); });
};
const add = (/** @type {any} */ a) => act(() => { AnnotationStore.add(KEY, { groupId: a.id, kind: 'highlight', created: 1, ...a }); });
const SOME = { id: 'some', color: 'green', start: 90, end: 107, text: 'should not perish' };
const WHOLE = { id: 'whole', color: 'green', start: 0, end: 41, text: 'For God loved the world so that He gave..', whole: 1 };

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
  document.querySelectorAll('.vot-toast').forEach((t) => t.remove());
  for (const k of NAMES) delete g[k];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a verse with a mark from another Bible', () => {
  it('some of its words marked: a tap opens the verse, says which words, and has the mark’s color and Remove', () => {
    add(SOME);
    render(<Page />);
    tap(/** @type {Element} */ (block().querySelector('mark')));
    expect(/** @type {Element} */ (sheet().querySelector('.sel-head-ref')).textContent).toBe('John 3:16“should not perish”');
    expect(lit()).toEqual(['Highlight', 'green highlight']);
    press('button', 'Remove highlight');
    press('button', 'Remove this highlight?');
    expect(kept()).toEqual([]);
  });

  it.each([['some of its words', SOME], ['the whole verse', WHOLE]])('%s marked: another color goes to the mark, whose words stay as they were kept, and Undo gives the old one back', (_what, mark) => {
    add(mark);
    render(<Page />);
    tap(/** @type {Element} */ (block().querySelector('mark')));
    expect(lit()).toEqual(['Highlight', 'green highlight']);
    press('radio', 'pink highlight');
    expect(kept()).toEqual([[mark.id, 'highlight', 'pink', mark.start, mark.end, mark.text]]);
    act(() => { fireEvent.click(/** @type {Element} */ (document.querySelector('.vot-undo-btn'))); });
    expect(kept()).toEqual([[mark.id, 'highlight', 'green', mark.start, mark.end, mark.text]]);
  });

  it('a word held in it is not that mark’s: no Remove, and a color marks the word beside it', () => {
    add(SOME);
    render(<Page />);
    hold('world');
    expect(within(sheet()).queryByRole('button', { name: 'Remove highlight' })).toBeNull();
    press('radio', 'yellow highlight');
    expect(kept()).toEqual([['some', 'highlight', 'green', 90, 107, 'should not perish'], ['new1', 'highlight', 'yellow', 21, 26, 'world']]);
  });

  it('several under one verse: the last one made shows, and only that one goes', () => {
    add(SOME);
    add({ ...SOME, id: 'later', color: 'yellow', text: 'everlasting life', created: 2 });
    render(<Page />);
    tap(/** @type {Element} */ ([...block().querySelectorAll('mark')].pop()));   // the innermost, as under a finger
    expect(lit()).toEqual(['Highlight', 'yellow highlight']);
    press('button', 'Remove highlight');
    press('button', 'Remove this highlight? The green under it shows again.');
    expect(kept().map((a) => a[0])).toEqual(['some']);
    expect([...block().querySelectorAll('mark')].map((m) => m.getAttribute('data-hl-id'))).toEqual(['some']);
  });

  it('a verse marked whole says so in what is kept; some of its words do not', () => {
    render(<Page />);
    tap(block());
    press('radio', 'yellow highlight');
    hold('world');
    press('radio', 'green highlight');
    expect(AnnotationStore.get(KEY).map((a) => [a.color, a.whole])).toEqual([['yellow', 1], ['green', undefined]]);
  });
});
